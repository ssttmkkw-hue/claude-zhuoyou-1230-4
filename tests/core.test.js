// 运行：node --test tests/core.test.js
const test = require('node:test'), assert = require('node:assert');
const S = require('../js/shapes.js'), W = require('../js/words.js'), G = require('../js/game.js'), C = require('../js/score.js'), K = require('../js/clock.js');
const started = (o = { seed: 7, group: 0 }) => { const g = G.createGame(o); g.act(0, { type: 'start' }); g.advanceTo(0); return g; };
const mine = g => g.view(0).boards[0].pieces;

test('题库：每组六词，每个原型 3–8 件、都在画板内、玩家可复现', () => {
  for (const g of W.GROUPS) {
    assert.equal(new Set(g.words.map(w => w.name)).size, 6);
    for (const w of g.words) for (const ps of w.protos) {
      assert.ok(ps.length >= 3 && ps.length <= S.MAX_PIECES, w.name);
      for (const [shape, x, y, size, rot] of ps) {
        assert.ok(S.SHAPES[shape] && size >= S.MIN_SIZE && size <= S.MAX_SIZE && rot % 45 === 0, w.name);
        const b = S.bbox(S.clamp({ shape, x, y, size, rot }));
        assert.ok(b.x0 >= -.002 && b.y0 >= -.002 && b.x1 <= 6.002 && b.y1 <= 6.002, w.name);
      }
    }
  }
});
test('任意形状、大小、角度放在角落都不会越界', () => {
  for (const shape of S.SHAPE_IDS) for (let size = 1; size <= 5; size++) for (let rot = 0; rot < 360; rot += 45)
    for (const x of [0, 6]) for (const y of [0, 6]) {
      const b = S.bbox(S.clamp({ shape, x, y, size, rot }));
      assert.ok(b.x0 >= -.002 && b.y0 >= -.002 && b.x1 <= 6.002 && b.y1 <= 6.002);
    }
});
test('放置、旋转、缩放、移动、删除、逐步撤销', () => {
  const g = started();
  const { id } = g.act(0, { type: 'add', shape: 'rect', x: 2.5, y: 2.5 });
  const states = [mine(g)];
  for (const a of [{ type: 'rotate' }, { type: 'resize', by: 1 }, { type: 'move', x: 4.5, y: 4.5 }, { type: 'remove' }]) {
    assert.ok(g.act(0, { ...a, id }).ok); states.push(mine(g));
  }
  assert.equal(states[1][0].rot, 45); assert.equal(states[2][0].size, 3); assert.equal(states[4].length, 0);
  for (let i = 3; i >= 0; i--) { g.act(0, { type: 'undo' }); assert.deepEqual(mine(g), states[i]); }
  g.act(0, { type: 'undo' }); assert.equal(mine(g).length, 0);
  assert.equal(g.act(0, { type: 'undo' }).ok, false);
});
test('非法编辑被拒且局面与序号不变', () => {
  const g = started();
  for (let i = 0; i < 8; i++) assert.ok(g.act(0, { type: 'add', shape: 'circle', x: 1, y: 1, size: 1 }).ok);
  const before = JSON.stringify(g.view(0));
  for (const a of [{ type: 'add', shape: 'circle', x: 1, y: 1 }, { type: 'add', shape: '猫', x: 1, y: 1 }, { type: 'move', id: 1, x: 9, y: 1 }, { type: 'move', id: 1, x: NaN, y: 1 },
    { type: 'rotate', id: 1 }, { type: 'resize', id: 1, by: -1 }, { type: 'remove', id: 99 }, { type: '乱来', id: 1 }]) assert.equal(g.act(0, a).ok, false, JSON.stringify(a));
  assert.equal(JSON.stringify(g.view(0)), before);
});
test('猜词：自己、自己的编号、重复对象、重复编号、越界都拒绝', () => {
  const g = started(), t = g.view(0).target, free = [0, 1, 2, 3, 4, 5].filter(i => i !== t);
  const guess = (to, word) => g.act(0, { type: 'guess', to, word }).ok;
  assert.equal(guess(0, free[0]), false); assert.equal(guess(1, t), false); assert.equal(guess(1, 6), false);
  assert.equal(guess(1, free[0]), true); assert.equal(guess(1, free[1]), false);
  assert.equal(guess(2, free[0]), false); assert.equal(guess(2, free[1]), true);
});
test('收笔后锁定编辑、撤销与猜词；开画前也不能操作', () => {
  const g = G.createGame({ seed: 1, group: 0 });
  assert.equal(g.act(0, { type: 'add', shape: 'circle', x: 1, y: 1 }).ok, false);
  g.act(0, { type: 'start' }); assert.equal(g.act(0, { type: 'start' }).ok, false);
  assert.equal(g.act(0, { type: 'add', shape: 'circle', x: 1, y: 1 }, -1).ok, false, '倒数中不能落笔');
  g.advanceTo(0);
  g.act(0, { type: 'add', shape: 'circle', x: 1, y: 1 }); g.act(0, { type: 'finish' });
  for (const a of [{ type: 'undo' }, { type: 'remove', id: 1 }, { type: 'guess', to: 1, word: 0 }, { type: 'finish' }]) assert.equal(g.act(0, a).ok, false);
});
test('揭晓前视图不含他人词号与暗猜，揭晓后才公开', () => {
  const g = started(); const o = g.view(1).target;
  g.act(1, { type: 'guess', to: 2, word: [0, 1, 2, 3, 4, 5].find(i => i !== o) });
  const v = g.view(0);
  assert.deepEqual(Object.keys(v).sort(), ['answers', 'boards', 'bonus', 'canUndo', 'groupName', 'guesses', 'limit', 'locked', 'now', 'order', 'phase', 'round', 'score', 'seat', 'seq', 'target', 'timeUp', 'words']);
  assert.equal(v.answers, null); assert.equal(v.score, null); assert.deepEqual(v.guesses, {});
  for (const b of v.boards) assert.deepEqual(Object.keys(b).sort(), ['locked', 'pieces']);
  g.advanceTo(G.LIMIT); assert.equal(new Set(g.view(0).answers).size, 3);
});

/* ---- 第 2 轮：时间、收笔、计分 ---- */
const manual = (round = 0) => started({ seed: 7, group: 0, machines: [], round }); // 三席都由测试操作
const tg = g => [0, 1, 2].map(i => g.view(i).target);
const wrong = (g, seat, to) => { const t = tg(g); return [0, 1, 2, 3, 4, 5].find(w => w !== t[seat] && w !== t[to] && !Object.values(g.view(seat).guesses).includes(w)); };
const guess = (g, seat, to, at, right = true) => assert.ok(g.act(seat, { type: 'guess', to, word: right ? tg(g)[to] : wrong(g, seat, to) }, at).ok);
const finish = (g, seat, at) => assert.ok(g.act(seat, { type: 'finish' }, at).ok);
const end = g => { g.advanceTo(G.LIMIT); const s = g.view(0).score; s.seats.forEach(x => assert.equal(x.total, x.items.reduce((n, i) => n + i.delta, 0), '总分等于流水之和')); return s; };
const totals = s => s.seats.map(x => x.total), item = (s, seat, kind) => s.seats[seat].items.find(i => i.kind === kind);

test('验收：最先收笔、一对一错、两人都猜中，且只有自己猜错，合计 1', () => {
  const g = manual();
  guess(g, 0, 1, 5000); guess(g, 0, 2, 6000, false); finish(g, 0, 7000);
  guess(g, 1, 0, 8000); guess(g, 2, 0, 9000);
  const s = end(g);
  assert.deepEqual(s.seats[0].items.map(i => [i.kind, i.delta]), [['hit', 2], ['miss', 0], ['left', 0], ['bonus', -1]]);
  assert.equal(totals(s)[0], 1); assert.deepEqual(totals(s).slice(1), [2 - 1, 1 - 3]);
});
test('验收：空画无人猜中扣 3；谁都不动时三席各扣 3，没有奖励', () => {
  const s = end(manual()); assert.deepEqual(totals(s), [-3, -3, -3]); assert.equal(s.first, null);
});
test('验收：错误数并列最多时不反扣', () => {
  const g = manual(); guess(g, 0, 1, 1000, false); finish(g, 0, 2000); guess(g, 1, 2, 3000, false); guess(g, 2, 0, 4000);
  assert.deepEqual([item(end(g), 0, 'bonus').why, item(g.view(0).score, 0, 'bonus').delta], ['paid', 1]);
});
test('奖励：无人猜中为 0；未猜不算错；独自错最多优先于无人猜中；奖励只给第一个收笔的人', () => {
  let g = manual(); finish(g, 0, 1000); finish(g, 1, 2000); let s = end(g);
  assert.deepEqual(item(s, 0, 'bonus').delta, 0); assert.equal(item(s, 1, 'bonus'), undefined);
  g = manual(); guess(g, 0, 1, 1000, false); finish(g, 0, 2000); assert.equal(item(end(g), 0, 'bonus').delta, -1);
  g = manual(); guess(g, 1, 2, 500, false); guess(g, 2, 0, 600); finish(g, 0, 1000); finish(g, 1, 1500); s = end(g);
  assert.equal(item(s, 0, 'bonus').delta, 1); assert.equal(item(s, 1, 'bonus'), undefined, '错最多但没抢到奖励，不扣');
});
test('先后猜中得 2、1；画者按发出的分值扣', () => {
  const g = manual(); guess(g, 1, 0, 9000); guess(g, 2, 0, 8000 + 2000); guess(g, 0, 2, 11000);
  const s = end(g); assert.equal(s.seats[1].items[0].delta, 2); assert.equal(s.seats[2].items[0].delta, 1);
  assert.deepEqual([0, 1, 2].map(i => item(s, i, 'left').delta), [0, -3, -1]);
});
test('猜错不占名次', () => {
  const g = manual(); guess(g, 1, 0, 1000, false); guess(g, 2, 0, 2000); assert.equal(end(g).seats[2].items[0].delta, 2);
});
test('同刻猜中与同刻收笔都按轮转席位裁决，与提交先后无关', () => {
  for (const [round, hit, bonus] of [[0, 1, 0], [1, 1, 1], [2, 2, 2]]) for (const flip of [false, true]) {
    const g = manual(round), seq = flip ? [2, 1] : [1, 2];
    seq.forEach(i => guess(g, i, 0, 5000)); (flip ? [2, 1, 0] : [0, 1, 2]).forEach(i => finish(g, i, 5000));
    const s = g.view(0).score; assert.equal(s.seats[hit].items[0].delta, 2, `第 ${round} 轮`); assert.equal(s.seats[3 - hit].items[0].delta, 1); assert.equal(s.first, bonus);
  }
});
test('截止：44.9 秒有效，45 秒起全部拒收，结算不再变化', () => {
  let g = manual(); guess(g, 0, 1, 44900); assert.equal(end(g).seats[0].items[0].delta, 2);
  for (const at of [45000, 45001, 99999]) {
    g = manual(); g.advanceTo(44900);
    for (const a of [{ type: 'guess', to: 1, word: tg(g)[1] }, { type: 'finish' }, { type: 'add', shape: 'circle', x: 1, y: 1 }]) assert.equal(g.act(0, a, at).ok, false);
    const v = g.view(0); assert.equal(v.phase, 'reveal'); assert.equal(v.timeUp, true); assert.equal(v.now, 45000); assert.deepEqual(totals(v.score), [-3, -3, -3]);
    g.advanceTo(200000); assert.deepEqual(g.view(0), v);
  }
});
test('三席都收笔立即揭晓；连点收笔只算一次；时间不倒流', () => {
  const g = manual(); finish(g, 0, 1000); assert.equal(g.act(0, { type: 'finish' }, 1000).ok, false); finish(g, 1, 2000);
  g.advanceTo(500); g.advanceTo(NaN); assert.equal(g.view(0).now, 2000); finish(g, 2, 3000);
  assert.equal(g.view(0).phase, 'reveal'); assert.equal(g.view(0).timeUp, false); assert.equal(g.log().filter(l => l.action.type === 'finish').length, 3);
});
test('机器每 4 秒一件，画完收笔；推进步长不影响结果', () => {
  const run = step => { const g = started({ seed: 42 }); for (let t = step; t < 46000; t += step) g.advanceTo(t); g.advanceTo(46000); return JSON.stringify([g.view(0), g.log()]); };
  assert.equal(run(100), run(46000)); assert.equal(run(100), run(1700));
  const g = started(); const c = () => g.view(0).boards[1].pieces.length;
  g.advanceTo(3999); assert.equal(c(), 0); g.advanceTo(4000); assert.equal(c(), 1); g.advanceTo(12000); assert.equal(c(), 3);
  g.advanceTo(44999); const v = g.view(0); assert.ok(v.boards[1].locked && v.boards[2].locked); assert.notEqual(v.bonus, null);
});
test('动作记录含局、轮、阶段、席位、序号、时刻，序号递增，按记录重放得到同一结果', () => {
  const g = manual(1); g.act(0, { type: 'add', shape: 'tri', x: 2, y: 2 }, 300); guess(g, 1, 0, 900); finish(g, 2, 1200); end(g);
  const log = g.log(); for (const l of log) assert.deepEqual(Object.keys(l).sort(), ['action', 'game', 'phase', 'round', 'seat', 'seq', 't']);
  assert.ok(log.every((l, i) => !i || l.seq > log[i - 1].seq));
  const h = G.createGame({ seed: log[0].game, group: g.groupIndex, machines: [], round: log[0].round });
  for (const l of log) assert.ok(h.act(l.seat, l.action, l.t).ok); h.advanceTo(G.LIMIT);
  assert.deepEqual(h.view(0), g.view(0));
});
test('随机合法局：分数守恒，画者与猜者对得上', () => {
  const r = G.rng(1);
  for (let k = 0; k < 300; k++) {
    const targets = [0, 1, 2], guesses = [], finishes = [];
    for (const seat of targets) { for (const to of targets) if (to !== seat && r() < .8) guesses.push({ seat, to, word: Math.floor(r() * 6), t: Math.floor(r() * 5) }); if (r() < .7) finishes.push({ seat, t: Math.floor(r() * 5) }); }
    const s = C.settle({ order: [1, 2, 0], targets, guesses, finishes });
    // 每幅画：猜者所得 − 画者所扣 = 3，故去掉奖励后总和恒为：2×发出分 − 9
    const sum = kind => s.seats.flatMap(x => x.items).filter(i => i.kind === kind).reduce((n, i) => n + i.delta, 0);
    assert.equal(sum('left'), sum('hit') - 9); assert.ok(s.seats.flatMap(x => x.items).filter(i => i.kind === 'bonus').length === (finishes.length ? 1 : 0));
    assert.ok(s.seats.every(x => !Object.is(x.total, -0)));
  }
});
test('逻辑钟：暂停十秒不走，恢复续走；长时间冻结只计 1 秒；系统时间回拨不倒流', () => {
  let n = 100; const c = K.createClock(() => n, -3000);
  n += 500; assert.equal(c.read(), -2500); c.pause(); n += 10000; assert.equal(c.read(), -2500); c.resume(); n += 100; assert.equal(c.read(), -2400);
  n += 60000; assert.equal(c.read(), -1400); n -= 5000; assert.equal(c.read(), -1400); n += 10; assert.equal(c.read(), -1390);
});
