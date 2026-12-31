// 运行：node --test tests/core.test.js
const test = require('node:test'), assert = require('node:assert');
const S = require('../js/shapes.js'), W = require('../js/words.js'), G = require('../js/game.js'), C = require('../js/score.js'), K = require('../js/clock.js'), A = require('../js/ai.js'), D = require('../js/duo.js'), M = require('../js/match.js'), { CASES } = require('./drawings.js');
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
  assert.equal(states[1][0].rot, 45); assert.equal(states[2][0].size, 2.5); assert.equal(states[4].length, 0);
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
  assert.deepEqual(Object.keys(v).sort(), ['answers', 'boards', 'bonus', 'canUndo', 'cap', 'countdown', 'groupName', 'guesses', 'head', 'kit', 'lag', 'limit', 'locked', 'looks', 'now', 'order', 'phase', 'reasons', 'round', 'score', 'seat', 'seq', 'still', 'styles', 'target', 'taught', 'timeUp', 'words']);
  assert.equal(v.answers, null); assert.equal(v.score, null); assert.equal(v.reasons, null); assert.deepEqual(v.guesses, {});
  for (const b of v.boards) assert.deepEqual(Object.keys(b).sort(), ['guessed', 'locked', 'pieces']); assert.deepEqual(v.boards.map(b => b.guessed), [[], [2], []], '猜过谁公开，猜了什么不公开');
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
test('机器每 4 秒一件，画完但没猜完不收笔；推进步长不影响结果', () => {
  const run = step => { const g = started({ seed: 42 }); for (let t = step; t < 46000; t += step) g.advanceTo(t); g.advanceTo(46000); return JSON.stringify([g.view(0), g.log()]); };
  assert.equal(run(100), run(46000)); assert.equal(run(100), run(1700));
  const g = started(); const c = () => g.view(0).boards[1].pieces.length;
  g.advanceTo(3999); assert.equal(c(), 0); g.advanceTo(4000); assert.equal(c(), 1); g.advanceTo(12000); assert.equal(c(), 3);
  g.advanceTo(44999); const v = g.view(0); assert.ok(!v.boards[1].locked && !v.boards[2].locked, '你的画板是空的，机器没猜完就不收笔'); assert.equal(v.bonus, null);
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

/* ---- 第 3 轮：识图与机器猜词 ---- */
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);
const each = f => W.GROUPS.forEach(g => g.words.forEach((w, i) => w.protos.forEach((p, k) => f(g, w, i, A.toPieces(p), k))));
const drawing = (g, seat, ps, at, gap = 0) => ps.forEach((p, i) => assert.ok(g.act(seat, { type: 'add', ...p, id: undefined }, at + i * gap).ok));

test('对位比较：整幅平移、放大、左右翻转都算一样；多画细节轻扣，缺主体重扣；大小、角度、位置都影响', () => {
  const f = ps => A.features(ps.map(p => S.clamp({ rot: 0, ...p }))), base = [{ shape: 'rect', x: 2.5, y: 4, size: 2 }, { shape: 'tri', x: 2.5, y: 2.6, size: 2 }, { shape: 'circle', x: 3.6, y: 2, size: 1 }], score = (a, b = base) => A.compare(f(a), f(b)).score;
  near(score(base), 1); near(score(base.map(p => ({ ...p, x: p.x + 1 }))), 1); near(score(base.map(p => ({ ...p, x: 6 - p.x }))), 1); assert.ok(score(base.map(p => ({ ...p, x: (p.x - 2.5) * 1.5 + 3, y: (p.y - 3.3) * 1.5 + 3.2, size: p.size * 1.5 }))) > .97);
  const extra = score([...base, { shape: 'line', x: .5, y: 5.5, size: 1 }]), lack = score(base.slice(1)); assert.ok(extra > .9 && extra < 1, '多一件 ' + extra); assert.ok(lack < .7, '缺主体 ' + lack);
  const but = (i, o) => score(base.map((p, k) => k === i ? { ...p, ...o } : p)); for (const o of [{ size: 4 }, { rot: 180 }, { x: 5 }]) assert.ok(but(1, o) < .95, JSON.stringify(o));
  assert.equal(A.compare(f([]), f(base)).score, 0); const c = A.compare(f([...base, { shape: 'line', x: .5, y: 5.5, size: 1 }]), f(base)); assert.deepEqual([c.pairs, c.extra, c.missing], [3, 1, 0]);
});
test('常见画法：至少 95% 认对，没有一幅让机器有把握却认错；评审里的眼镜认得出', () => {
  let n = 0, right = 0; const judge = (g, ps) => { const [a, b] = A.rank(g.name, ps.map(p => S.clamp(p))); return { word: a.word, sure: Object.values(A.STYLES).map(t => a.score >= t.min && a.score - b.score >= t.lead) }; };
  for (const g of W.GROUPS) g.words.forEach((w, i) => { assert.ok(CASES[w.name].length >= 2, w.name); for (const c of CASES[w.name]) { const r = judge(g, c); n++; right += r.word === i; assert.ok(r.word === i || !r.sure.includes(true), w.name + ' 被有把握地认成 ' + g.words[r.word].name); } });
  assert.ok(right / n >= .95, `${right}/${n}`);
  const desk = W.GROUPS.find(g => g.id === 'desk'); for (const c of CASES.眼镜) assert.deepEqual(judge(desk, c), { word: 2, sure: [true, true] });
  // 每件随手偏半格、大小差一档、另加一件无关小图元
  const r = G.rng(3); let m = 0, ok = 0; for (let k = 0; k < 4; k++) each((g, w, i, ps) => { const c = ps.slice(0, 7).map(p => ({ ...p, x: p.x + (r() - .5), y: p.y + (r() - .5), size: Math.min(5, Math.max(1, p.size + Math.round(r() * 2 - 1) / 2)) })); c.push({ shape: 'circle', x: r() * 6, y: r() * 6, size: 1, rot: 0 }); m++; ok += judge(g, c).word === i; });
  assert.ok(ok / m >= .95, `抖动后 ${ok}/${m}`);
});
test('连着调同一件的大小算一步：撤销一次回到调之前，双人回放只算一帧', () => {
  const g = started(), { id } = g.act(0, { type: 'add', shape: 'tri', x: 3, y: 3 }), a = mine(g); for (const by of [1, 1, 1, -1]) assert.ok(g.act(0, { type: 'resize', id, by }).ok);
  assert.equal(mine(g)[0].size, 3); assert.equal(g.frames(0).length, 2); g.act(0, { type: 'undo' }); assert.deepEqual(mine(g), a); assert.equal(g.act(0, { type: 'resize', id, by: 1 }).ok, true); g.act(0, { type: 'rotate', id }); g.act(0, { type: 'resize', id, by: 1 }); g.act(0, { type: 'undo' }); assert.deepEqual([mine(g)[0].size, mine(g)[0].rot], [2.5, 45]);
});
test('默契称号：六次、八次、十次各升一级', () => { assert.deepEqual([0, 5, 6, 7, 8, 9, 10].map(n => M.bond(n).name), ['默契养成中', '默契养成中', '默契搭档', '默契搭档', '心有灵犀', '心有灵犀', '最佳拍档']); assert.equal(M.bond(7).next.min, 8); assert.equal(M.bond(10).next, null); });
test('每词至少三套不同原型；画完后两档门槛都能认对，镜像后分数不变', () => {
  each((g, w, i, ps) => {
    assert.ok(w.protos.length >= 3, w.name); const f = w.protos.map(p => A.features(A.toPieces(p))); f.forEach((a, x) => f.slice(0, x).forEach(b => assert.ok(A.compare(a, b).score < .95, w.name + ' 有两套几乎一样')));
    const [a, b] = A.rank(g.name, ps); assert.equal(a.word, i); near(a.score, 1); assert.ok(a.score - b.score >= .2, w.name + ' 与 ' + g.words[b.word].name);
    const flip = ps.map(p => S.clamp({ ...p, x: 6 - p.x, rot: (360 - p.rot) % 360 })); near(A.rank(g.name, flip)[0].score, 1);
  });
});
const look = (pieces, now, o = {}) => ({ phase: 'play', seat: 1, target: 5, locked: false, guesses: {}, limit: 45000, now, groupName: '院子内外', boards: [{ pieces }, { pieces: [] }, { pieces: [] }], ...o });
const house = A.toPieces(W.GROUPS[0].words[0].protos[0]);
test('门槛：墙和屋顶两件甲就猜，乙等到第三件；最后 6 秒取最高非零分；空画不猜', () => {
  const two = house.slice(0, 2), three = house.slice(0, 3), one = house.slice(0, 1);
  assert.equal(A.decide(look(two, 12000), A.STYLES[1])[0].word, 0); assert.equal(A.decide(look(two, 12000), A.STYLES[2]).length, 0); assert.equal(A.decide(look(three, 12000), A.STYLES[2])[0].word, 0);
  assert.equal(A.decide(look(one, 38999), A.STYLES[1]).length, 0); const g = A.decide(look(one, 39000), A.STYLES[1])[0]; assert.equal(g.why.sure, false); assert.ok(g.why.top.score > 0);
  assert.equal(A.decide(look([], 42000), A.STYLES[1]).length, 0);
  assert.equal(A.decide(look(one, 77999, { limit: 90000 }), A.STYLES[1]).length, 0); assert.equal(A.decide(look(one, 78000, { limit: 90000 }), A.STYLES[1]).length, 1, '慢速局同比放大');
});
test('猜词排除自己与已用编号；同次扫描两幅不会用同一编号', () => {
  assert.ok(A.decide(look(house, 42000, { target: 0 }), A.STYLES[1]).every(g => g.word !== 0));
  assert.ok(A.decide(look(house, 42000, { guesses: { 2: 0 } }), A.STYLES[1]).every(g => g.word !== 0 && g.to === 0));
  const two = A.decide(look(house, 42000, { boards: [{ pieces: house.slice(0, 3) }, { pieces: [] }, { pieces: house }] }), A.STYLES[1]);
  assert.equal(two.length, 2); assert.deepEqual([two[0].to, two[0].word], [2, 0]); assert.notEqual(two[1].word, 0);
});
test('保密：对调不可见的词号、换掉别人的暗猜，机器动作不变', () => {
  for (let seed = 0; seed < 40; seed++) {
    const run = (targets, secret) => {
      const g = G.createGame({ seed, group: seed % 2, machines: [1], targets }); g.act(0, { type: 'start' }); g.advanceTo(0);
      const art = W.GROUPS[seed % 2].words;
      if (secret) { g.act(0, { type: 'guess', to: 1, word: 4 }, 100); g.act(2, { type: 'guess', to: 0, word: 5 }, 200); }
      for (let i = 0; i < 4; i++) [[0, 0], [2, 2]].forEach(([seat, w]) => { const p = A.toPieces(art[w].protos[seed % 2])[i]; if (p) g.act(seat, { type: 'add', ...p }, 3500 + i * 5000); });
      g.advanceTo(45000); return g.log().filter(l => l.seat === 1).map(({ seq, ...l }) => l);
    };
    const base = run([0, 1, 2], false); assert.equal(base.filter(l => l.action.type === 'guess').length, 2);
    assert.deepEqual(run([2, 1, 0], false), base); assert.deepEqual(run([3, 1, 2], true), base);
  }
});
test('可解释的误判：热气球先画弧顶和横线，甲当成帐篷；画完其实认得出', () => {
  const trip = W.GROUPS.findIndex(g => g.id === 'trip'), g = started({ seed: 3, group: trip, machines: [1], targets: [1, 0, 2] }), ps = A.toPieces(W.GROUPS[trip].words[1].protos[1]);
  drawing(g, 0, ps.slice(0, 2), 2000, 1000); drawing(g, 0, ps.slice(2), 9500, 1000); g.advanceTo(45000);
  const v = g.view(0), r = v.reasons.find(q => q.to === 0); assert.deepEqual([r.word, v.answers[0], r.why.pieces.length, r.why.sure], [3, 1, 2, true]);
  assert.equal(A.rank(v.groupName, v.boards[0].pieces)[0].word, 1); assert.equal(item(v.score, 1, 'miss').to, 0);
});
test('机器猜完且画完即收笔；同种子重复一致；依据与结算对得上', () => {
  for (let seed = 0; seed < 60; seed++) {
    const run = step => { const g = started({ seed, machines: [0, 1, 2] }); if (step) for (let t = step; t < 45000; t += step) g.advanceTo(t); g.advanceTo(45000); return g; };
    const g = run(0), v = g.view(0), log = g.log(); assert.deepEqual(run(700).log(), log); assert.equal(v.timeUp, false); assert.equal(v.reasons.length, 6);
    for (const s of [0, 1, 2]) { const m = log.filter(l => l.seat === s && l.action.type !== 'start'); assert.equal(m.at(-1).action.type, 'finish'); assert.equal(m.at(-1).t, m.at(-2).t); assert.equal(v.score.seats[s].wrong, v.reasons.filter(r => r.seat === s && r.word !== v.answers[r.to]).length); }
  }
});

/* ---- 第 4 轮：题库、五轮、慢速、存档、双人 ---- */
/* 随手乱画的真人：画几件、改几下、猜两次，有时收笔。 */
function scribble(g, seed, until) {
  const r = G.rng(seed), pick = a => a[Math.floor(r() * a.length)], v = g.view(0), cap = Math.min(until, v.limit); let t = 0;
  g.act(0, { type: 'start' });
  while ((t += 200 + r() * 5000) < cap) {
    const ps = g.view(0).boards[0].pieces, id = ps.length ? pick(ps).id : 0;
    g.act(0, pick([{ type: 'add', shape: pick(S.SHAPE_IDS), x: r() * 6, y: r() * 6 }, { type: 'add', shape: 'line', x: 3, y: 3 }, { type: 'rotate', id }, { type: 'resize', id, by: 1 }, { type: 'move', id, x: r() * 6, y: 3 }, { type: 'undo' }, { type: 'remove', id }, { type: 'guess', to: 1 + Math.floor(r() * 2), word: Math.floor(r() * 6) }]), t);
  }
  if (cap < v.limit) g.advanceTo(cap); else { if (r() < .5) g.act(0, { type: 'finish' }, v.limit - 1); g.advanceTo(v.limit); }
}
const wire = x => JSON.parse(JSON.stringify(x));

test('题库至少六组六词，全库词名、组名不重复', () => {
  assert.ok(W.GROUPS.length >= 6); const all = W.GROUPS.flatMap(g => g.words.map(w => w.name));
  assert.equal(new Set(all).size, W.GROUPS.length * 6); assert.equal(new Set(W.GROUPS.map(g => g.name)).size, W.GROUPS.length);
});
test('慢速局：倒数、限时、落笔、看图、最后几秒都放大一倍，机器动作逐条对应', () => {
  for (let seed = 0; seed < 30; seed++) {
    const run = pace => { const g = G.createGame({ seed, pace }); g.act(0, { type: 'start' }); g.act(0, { type: 'add', shape: 'circle', x: 3, y: 3 }, 1000 * pace); g.advanceTo(1e6); return g; };
    const a = run(1), b = run(2); assert.equal(b.view(0).limit, 90000); assert.equal(b.view(0).countdown, 6000); assert.equal(b.view(0).now, a.view(0).now * 2);
    assert.deepEqual(b.log().map(l => [l.seat, l.action, l.t]), a.log().map(l => [l.seat, l.action, l.t * 2])); assert.deepEqual(b.view(0).score.seats.map(s => s.total), a.view(0).score.seats.map(s => s.total));
  }
  const g = G.createGame({ seed: 1, pace: 2 }); g.act(0, { type: 'start' }); assert.ok(g.act(0, { type: 'add', shape: 'circle', x: 1, y: 1 }, 89999).ok); assert.equal(g.act(0, { type: 'undo' }, 90000).ok, false);
});
test('存档：任意时刻存下再重放，局面、记录与后续结果完全一致；机器动作不入档', () => {
  for (let seed = 0; seed < 60; seed++) {
    const o = { seed, group: seed % W.GROUPS.length, pace: 1 + seed % 2, round: seed % 5 }, g = G.createGame(o); scribble(g, seed, seed % 4 ? 3000 + seed * 700 : 1e6);
    const saved = wire(g.save()), h = G.restore(o, saved); assert.deepEqual(h.view(0), g.view(0)); assert.deepEqual(h.log(), g.log()); assert.deepEqual(h.save(), g.save());
    assert.equal(saved.acts.length, g.log().filter(l => l.seat === 0).length);
    g.advanceTo(1e6); h.advanceTo(1e6); assert.deepEqual(h.view(0), g.view(0));
  }
  const g = G.createGame({ seed: 5 }); assert.deepEqual(G.restore({ seed: 5 }, wire(g.save())).view(0), g.view(0), '未开画也能存');
  assert.equal(G.restore({ seed: 5 }, { acts: [[1, { type: 'undo' }]], t: 1 }), null);
});
const fullSolo = (seed, pace = 1) => { const m = M.create({ mode: 'solo', seed, pace }); for (let k = 0; k < 5; k++) { const g = M.open(m, k); scribble(g, seed * 9 + k, 1e6); m.rounds[k] = g.save(); } return wire(m); };
test('整局：五轮词组不重复，席位顺序轮转，合计等于各轮之和，重复打开不重复计分', () => {
  for (let seed = 1; seed < 25; seed++) {
    const m = fullSolo(seed), st = M.standings(m); assert.equal(new Set(m.groups).size, 5); assert.ok(st.done && M.valid(m));
    st.totals.forEach((t, i) => assert.equal(t, st.rows.reduce((n, r) => n + r.scores[i], 0))); assert.ok(st.winners.length && st.winners.every(i => st.totals[i] === Math.max(...st.totals)));
    assert.deepEqual(m.rounds.map((_, k) => M.open(m, k).view(0).order[0]), [0, 1, 2, 0, 1]); assert.deepEqual(M.standings(m), st);
    assert.equal(new Set(m.rounds.map((_, k) => M.optsOf(m, k).seed)).size, 5);
  }
  const a = M.create({ mode: 'solo', seed: 3 }), b = M.create({ mode: 'solo', seed: 4, avoid: a.groups }), fresh = W.GROUPS.map((_, i) => i).filter(i => !a.groups.includes(i));
  assert.ok(b.groups.every(i => fresh.includes(i)), '换题先用没玩过的词组');
  const most = W.GROUPS.map((_, i) => i).slice(2).reverse(), c = M.create({ mode: 'solo', seed: 5, avoid: most }); assert.deepEqual(new Set(c.groups.slice(0, 2)), new Set([0, 1])); assert.deepEqual(c.groups.slice(2), most.slice(0, 3), '不够时从最久没玩的补');
  assert.equal(M.create({ mode: 'solo', seed: 4, first: 6 }).groups[0], 6);
});
test('续玩存储：坏档、旧版、篡改都当作没有；存储被禁时标记且内存可续', () => {
  const box = new Map(), fake = { getItem: k => box.has(k) ? box.get(k) : null, setItem: (k, v) => box.set(k, v), removeItem: k => box.delete(k) };
  const m = fullSolo(8), s = M.createStore(() => fake); assert.equal(s.load(), null); s.save(m); assert.ok(s.ok); assert.deepEqual(M.createStore(() => fake).load(), m);
  const bad = f => { const x = wire(m); f(x); box.set(M.KEY, JSON.stringify(x)); assert.equal(M.createStore(() => fake).load(), null); };
  bad(x => { x.v = 0; }); bad(x => { x.rounds[1].acts.push([1, { type: 'finish' }]); }); bad(x => { x.rounds = []; }); bad(x => { x.groups[0] = 99; }); bad(x => { x.rounds[0] = null; }); bad(x => { x.rounds[1] = { acts: [], t: 0 }; });
  box.set(M.KEY, '{乱'); assert.equal(M.createStore(() => fake).load(), null);
  for (const f of [() => { throw new Error('禁用'); }, () => null, () => ({ getItem: () => null, setItem() { throw new Error('满了'); }, removeItem() {} })]) { const n = M.createStore(f); assert.equal(n.ok, false); assert.equal(n.load(), null); n.save(m); assert.equal(n.ok, false); assert.deepEqual(n.load(), m); }
});
const record = (d, seat, n = 3) => { const g = d.recorder(seat); g.act(0, { type: 'start' }); for (let i = 0; i < n; i++) assert.ok(g.act(0, { type: 'add', shape: 'circle', x: 1 + i, y: 1 }, 1000 + i * 900).ok); g.act(0, { type: 'undo' }, 9000); g.act(0, { type: 'finish' }, 10000); };
test('双人：画画猜猜的顺序与轮换，没轮到不能动，猜中两人各得 1 分', () => {
  for (const round of [0, 1]) for (const [ga, gb] of [[1, 1], [1, 0], [0, 0]]) {
    const d = D.createDuo({ seed: 4, group: 2, round, targets: [1, 4] }), a = round, b = 1 - round, t = [1, 4], miss = 0;
    assert.deepEqual(d.turn(), { stage: 'draw', seat: a }); assert.equal(d.recorder(b), null); assert.equal(d.guess(a, 0).ok, false); record(d, a);
    assert.deepEqual(d.turn(), { stage: 'draw', seat: b }); record(d, b); assert.deepEqual(d.turn(), { stage: 'guess', seat: b });
    assert.equal(d.guess(a, 0).ok, false); assert.equal(d.guess(b, t[b]).ok, false, '不能猜自己的编号'); assert.equal(d.guess(b, 6).ok, false);
    assert.ok(d.guess(b, gb ? t[a] : miss).ok); assert.equal(d.guess(b, miss).ok, false); assert.ok(d.guess(a, ga ? t[b] : miss).ok);
    const v = d.view(0); assert.equal(v.stage, 'reveal'); assert.equal(v.hits, ga + gb); assert.deepEqual(v.answers, t); assert.equal(v.boards[0].length, 2);
  }
});
test('双人保密：没轮到的人拿不到词和画；回放逐步给出，含撤销；答案揭晓才公开', () => {
  const d = D.createDuo({ seed: 9, group: 3 }), shut = (v, k) => { for (const x of k) assert.equal(v[x], null, x); };
  shut(d.view(1), ['target', 'frames', 'answers', 'guesses', 'boards']); shut(d.view(0), ['frames', 'answers', 'boards']); assert.notEqual(d.view(0).target, null);
  record(d, 0); shut(d.view(0), ['target', 'frames', 'answers', 'boards']); record(d, 1);
  shut(d.view(0), ['target', 'frames']); const v = d.view(1); shut(v, ['answers', 'guesses', 'boards', 'hits']); assert.deepEqual(v.frames.map(f => f.length), [1, 2, 3, 2]);
});
test('双人存档：每个阶段都能重放；录制超时也算画完；整局合计', () => {
  const o = { seed: 21, group: 1, round: 1, pace: 2 }, d = D.createDuo(o), same = () => { const e = D.createDuo({ ...o, saved: wire(d.save()) }); assert.deepEqual(e.turn(), d.turn()); for (const s of [0, 1]) assert.deepEqual(e.view(s), d.view(s)); assert.deepEqual(e.save(), d.save()); };
  same(); const g = d.recorder(1); g.act(0, { type: 'start' }); g.act(0, { type: 'add', shape: 'arc', x: 1, y: 1 }, 5000); g.advanceTo(8000); same();
  assert.equal(d.recorder(1).view(0).now, 8000); g.advanceTo(90000); assert.equal(d.turn().seat, 0); same(); record(d, 0); same(); assert.ok(d.guess(0, [0, 1, 2, 3, 4, 5].find(w => w !== d.view(0).target)).ok); same();
  const m = M.create({ mode: 'duo', seed: 77 }); let hits = 0;
  for (let k = 0; k < 5; k++) { const x = M.open(m, k); for (const s of [k % 2, 1 - k % 2]) record(x, s); for (const s of [1 - k % 2, k % 2]) assert.ok(x.guess(s, [k, 5 - k, 1].find(w => w !== x.view(s).target)).ok); hits += x.view(0).hits; m.rounds[k] = x.save(); assert.ok(M.valid(wire(m))); }
  assert.deepEqual(M.standings(wire(m)).totals, [hits, hits]);
});

/* ---- 第 5 轮：真人与机器争抢、让时、多标签页 ---- */
/* 你和甲在同一看图时刻猜乙；返回两人这一项的得分。 */
test('真人与机器同刻猜中：按本轮席位顺序分 2 和 1，早 1 毫秒则真人先得', () => {
  for (const [round, mine] of [[0, 2], [1, 1], [2, 2]]) for (const early of [0, 1]) {
    const o = { seed: 7, group: 0, round, machines: [1], targets: [5, 3, 0] }, probe = started(o);
    drawing(probe, 2, house, 500, 100); probe.advanceTo(20000); const at = probe.log().find(l => l.seat === 1 && l.action.type === 'guess').t; assert.equal(at % 3000, 0);
    const g = started(o); drawing(g, 2, house, 500, 100); guess(g, 0, 2, at - early); g.advanceTo(at);
    const s = end(g), pts = i => s.seats[i].items.find(x => x.to === 2).delta; assert.deepEqual([pts(0), pts(1)], early ? [2, 1] : [mine, 3 - mine], `第 ${round} 轮，早 ${early}`);
  }
});
test('让时：之前机器只画不猜，之后照常；画的节奏不变，慢速局加倍，存档能重放', () => {
  for (const head of [24, 33]) for (const pace of [1, 2]) for (let seed = 0; seed < 20; seed++) {
    const o = { seed, head, pace }, run = x => { const g = started(x); drawing(g, 0, house, 1000, 500); return g; }, g = run(o), plain = run({ seed, pace });
    g.advanceTo(head * 1000 * pace - 1); assert.ok(g.log().every(l => l.seat === 0 || l.action.type === 'add')); assert.deepEqual(G.restore(o, wire(g.save())).view(0), g.view(0));
    g.advanceTo(1e6); plain.advanceTo(1e6); const adds = x => x.log().filter(l => l.seat && l.action.type === 'add').map(({ seq, ...l }) => l); assert.deepEqual(adds(g), adds(plain));
    assert.ok(g.view(0).reasons.every(r => r.t >= head * 1000 * pace)); assert.ok(g.view(0).reasons.some(r => r.t === head * 1000 * pace));
  }
  const m = fullSolo(6); delete m.head; assert.ok(M.valid(m), '旧档没有让时字段，仍可续玩'); assert.ok(!M.valid({ ...m, head: 7 }));
});
test('多标签页：后写入的一页接手，先前那页拒绝覆盖；重新读取后可以抢回', () => {
  const box = new Map(), fake = { getItem: k => box.has(k) ? box.get(k) : null, setItem: (k, v) => box.set(k, v), removeItem: k => box.delete(k) };
  const m = fullSolo(8), a = M.createStore(() => fake), b = M.createStore(() => fake); assert.ok(a.save(m)); assert.ok(a.fresh()); assert.equal(b.fresh(), false);
  assert.equal(b.save(m), false, '没读过别人的档就不能盖掉'); assert.deepEqual(b.load(), m); assert.ok(b.save(m), '内容相同也算接手'); assert.equal(a.fresh(), false);
  const kept = box.get(M.KEY); assert.equal(a.save({ ...m, seed: 1 }), false); assert.equal(box.get(M.KEY), kept);
  assert.deepEqual(a.load(), m); assert.ok(a.save(m)); assert.equal(b.fresh(), false); box.clear(); assert.ok(b.save(m), '存储被清空不算别人接手');
});

test('图元的文字说明：大小、朝向、位置都对得上几何，且不含任何词语', () => {
  const t = (shape, x, y, size, rot) => S.tell(S.clamp({ shape, x, y, size, rot }));
  assert.equal(t('circle', .5, .5, 1, 0), '左上小圆'); assert.equal(t('rect', 3, 4.5, 4, 0), '下方大横矩形'); assert.equal(t('line', 5.5, 3, 2, 90), '右侧竖线'); assert.equal(t('line', 3, 3, 2, 45), '正中斜线'); assert.equal(t('arc', 3, 5, 2, 180), '下方拱向下的弧');
  // 朝向的说法与真实顶点一致：三角的尖是离中心最远的那一侧
  const dirs = { 0: [0, -1, '上'], 90: [1, 0, '右'], 180: [0, 1, '下'], 270: [-1, 0, '左'] };
  for (const [rot, [dx, dy, word]] of Object.entries(dirs)) { const p = { shape: 'tri', x: 3, y: 3, size: 3, rot: +rot }, [x, y] = S.outline(p)[0]; assert.ok(Math.sign(Math.round(x - 3)) === dx && Math.sign(Math.round(y - 3)) === dy); assert.ok(S.tell(p).includes(`尖朝${word}的`)); }
  const names = W.GROUPS.flatMap(g => g.words.map(w => w.name)); for (const g of W.GROUPS) for (const w of g.words) for (const ps of w.protos) for (const p of A.toPieces(ps)) assert.ok(!names.some(n => S.tell(p).includes(n)));
});
test('上手练习：五步按做到的程度推进，只进不退，甲乙的画已成形', () => {
  const U = require('../js/guide.js'), g = U.create(), at = U.AT, v = () => g.view(0); let i = U.step(v(), 0);
  assert.equal(g.phase, 'play'); assert.ok(v().boards[1].pieces.length >= 3 && v().boards[2].pieces.length >= 3); assert.deepEqual([v().words[0], v().words[1]], ['房子', '大树']); assert.equal(v().target, 0);
  assert.equal(i, 0); const { id } = g.act(0, { type: 'add', shape: 'rect', x: 2.5, y: 4.5 }, at); assert.equal(i = U.step(v(), i), 1);
  g.act(0, { type: 'resize', id, by: 1 }, at); assert.equal(i = U.step(v(), i), 2); g.act(0, { type: 'add', shape: 'tri', x: 2.5, y: 1.5 }, at); assert.equal(i = U.step(v(), i), 3);
  g.act(0, { type: 'remove', id }, at); assert.equal(i = U.step(v(), i), 3, '删掉图元不倒退'); assert.ok(g.act(0, { type: 'guess', to: 1, word: 1 }, at).ok); assert.equal(U.step(v(), i), 4); assert.equal(U.STEPS, 5);
  assert.equal(U.advise(2, { folded: true }).cue, '[data-do=cancel]'); assert.equal(U.advise(2, {}).cue, '[data-tool=tri]'); assert.deepEqual(U.advise(0, { tool: 'rect' }).spot, [2, 4]);
});

test('极简三件：双人每幅最多三件，删掉还能再放；存档重放后仍是三件', () => {
  const m = M.create({ mode: 'duo', seed: 11, cap: M.FEW }), g = M.open(m, 0), r = g.recorder(0), at = 1000; assert.ok(M.valid({ ...m, rounds: [g.save()] }));
  r.act(0, { type: 'start' }); for (let i = 0; i < 3; i++) assert.ok(r.act(0, { type: 'add', shape: 'line', x: 1 + i, y: 2 }, at).ok);
  assert.match(r.act(0, { type: 'add', shape: 'line', x: 3, y: 3 }, at).reason, /最多放 3 件/); assert.equal(r.view(0).cap, 3); assert.ok(r.act(0, { type: 'remove', id: 1 }, at).ok); assert.ok(r.act(0, { type: 'add', shape: 'circle', x: 3, y: 3 }, at).ok);
  m.rounds = [g.save()]; assert.ok(M.valid(m)); assert.equal(M.open(m, 0).recorder(0).view(0).cap, 3);
  assert.equal(M.valid({ ...m, cap: 99 }), false); assert.equal(M.valid({ ...M.create({ mode: 'solo', seed: 1, cap: 3 }), rounds: [{ acts: [], t: -3000 }] }), false, '单人局不能带极简');
  assert.equal(M.create({ mode: 'duo', seed: 1 }).cap, undefined); assert.equal(S.MAX_PIECES, G.createGame({ seed: 1 }).view(0).cap);
});
test('自己出词：分隔、去重、数量和长度检查；五轮用词与要画的词尽量不重复', () => {
  const p = M.parseBank(' 甲一，乙二、丙三\n丁四;戊五 己六 甲一 '); assert.deepEqual(p, { words: ['甲一', '乙二', '丙三', '丁四', '戊五', '己六'], error: '' });
  assert.match(M.parseBank('').error, /还差 6 个/); assert.match(M.parseBank('一 二 三 四 五 五').error, /还差 1 个/); assert.match(M.parseBank('一 二 三 四 五 六七八九十一二三四').error, /太长/); assert.match(M.parseBank(Array.from({ length: 61 }, (_, i) => 'w' + i).join(' ')).error, /多了 1 个/);
  for (const n of [6, 10, 13, 30, 60]) for (let seed = 1; seed < 20; seed++) {
    const bank = Array.from({ length: n }, (_, i) => '词' + i), m = M.create({ mode: 'duo', seed, bank }), hs = M.hands(m), drawn = hs.flatMap(h => h.targets.map(t => h.words[t])); assert.deepEqual(M.hands(m), hs);
    for (const h of hs) { assert.equal(new Set(h.words).size, 6); assert.equal(new Set(h.targets).size, 2); assert.ok(h.targets.every(t => t >= 0 && t < 6)); }
    if (n >= 10) assert.equal(new Set(drawn).size, 10, `${n} 个词时十幅画应各不相同`); if (n >= 30) assert.equal(new Set(hs.flatMap(h => h.words)).size, 30);
  }
});
test('自己出词的双人局：整局可存可续，猜中照算；词被改坏的存档作废', () => {
  const bank = Array.from({ length: 12 }, (_, i) => '<b>' + i), m = M.create({ mode: 'duo', seed: 3, bank, cap: 3 }), g = M.open(m, 0), v = g.view(0), h = M.hands(m)[0]; assert.deepEqual(v.words, h.words); assert.equal(v.groupName, G.OWN);
  for (const seat of [0, 1]) { const r = g.recorder(seat); r.act(0, { type: 'start' }); r.act(0, { type: 'add', shape: 'arc', x: 3, y: 3 }, 100); r.act(0, { type: 'finish' }, 200); }
  assert.ok(g.guess(1, h.targets[0]).ok); assert.ok(g.guess(0, h.targets[1]).ok); m.rounds = [g.save()]; const back = JSON.parse(JSON.stringify(m)); assert.ok(M.valid(back)); assert.deepEqual(M.standings(back).totals, [2, 2]);
  assert.equal(M.valid({ ...back, bank: bank.slice(0, 5) }), false); assert.equal(M.valid({ ...back, bank: [...bank.slice(0, 11), 7] }), true, '数字按文字处理'); assert.equal(M.valid({ ...back, bank: 'x' }), false);
});
test('趣味回顾：选出当时最像答案却被猜错的画、没人猜中的最抽象一幅、最快或最省的一次', () => {
  const R = require('../js/recap.js'), i = 0, name = W.GROUPS[i].name, words = W.GROUPS[i].words.map(w => w.name), art = w => A.toPieces(W.GROUPS[i].words[w].protos[0]), blob = [{ id: 1, shape: 'arc', x: 1, y: 1, size: 1, rot: 90 }];
  const duo = (k, b0, b1, a, g) => ({ k, view: { words, groupName: name, answers: a, guesses: g, boards: [b0, b1] } });
  const cards = R.pick([duo(0, blob, art(1), [0, 1], [1, 2]), duo(1, art(0), art(1), [0, 1], [2, 0]), duo(2, art(2), blob, [2, 3], [3, 2])], true);
  assert.deepEqual(cards.map(c => [c.kind, c.k, c.to]), [['miss', 1, 1], ['odd', 0, 0], ['lean', 2, 1]]);
  assert.deepEqual(R.pick([duo(0, [], [], [0, 1], [2, 3])], true), [], '空画不上榜'); assert.equal(R.pick([{ k: 0, view: { words, groupName: G.OWN, answers: [0, 1], guesses: [2, 0], boards: [blob, blob] } }], true)[0].kind, 'miss');
  const m = fullSolo(8), rounds = M.standings(m).rows.map(r => ({ k: r.k, view: M.open(m, r.k).view(0) })), solo = R.pick(rounds, false); assert.deepEqual(R.pick(rounds, false), solo); for (const c of solo) assert.ok(c.pieces.length && (c.kind !== 'miss' || c.word !== c.answer) && (c.kind !== 'quick' || c.by === 0));
});
test('键盘细移：连着移同一件只算一步，普通移动各算一步', () => {
  const g = started(), { id } = g.act(0, { type: 'add', shape: 'rect', x: 3, y: 3 }, 10), at = () => mine(g)[0].x;
  for (const x of [3.25, 3.5, 3.75]) assert.ok(g.act(0, { type: 'move', id, x, y: 3, fine: true }, 20).ok); assert.equal(at(), 3.75); g.act(0, { type: 'undo' }, 30); assert.equal(at(), 3);
  g.act(0, { type: 'move', id, x: 3.5, y: 3 }, 40); g.act(0, { type: 'move', id, x: 4, y: 3 }, 50); g.act(0, { type: 'undo' }, 60); assert.equal(at(), 3.5);
});

/* 开一局聚会，返回第 k 幅的裁判，已经开画。 */
const partyMatch = (n = 4, o = {}) => M.create({ mode: 'party', seed: 9, names: M.NICK.slice(0, n), laps: 1, ...o });
const partyAt = (m, k = 0) => { const g = M.open(m, k); g.recorder.act(0, { type: 'start' }); return g; };
test('聚会抢答：前半 2 分、后半 1 分，猜错扣 1 分并排除，画的人同得，一人一次', () => {
  const m = partyMatch(), P = require('../js/party.js'), g = partyAt(m), a = g.secret(), [x, y, z] = [1, 2, 3].map(i => (a + i) % 6);
  assert.match(g.guess(1, a, -1).reason, /还没有开画/); assert.match(g.guess(0, a, 10).reason, /画的人不能猜/); assert.match(g.guess(4, a, 10).reason, /没有这个席位/); assert.match(g.guess(1, 6, 10).reason, /编号/);
  assert.deepEqual(g.guess(1, x, 5000), { ok: true, hit: false }); assert.match(g.guess(1, a, 5001).reason, /已经猜过/); assert.match(g.guess(2, x, 5001).reason, /已经排除/); assert.equal(g.view().answer, null); assert.equal(g.view().scores, null);
  assert.ok(g.guess(2, a, 22499).hit); assert.equal(g.phase, 'reveal'); assert.deepEqual(g.view().scores, [2, -1, 2, 0]); assert.match(g.guess(3, y, 22500).reason, /已经揭晓/);
  assert.deepEqual([g.worth(22499), g.worth(22500)], [P.EARLY, P.LATE]); const h = partyAt(m); h.guess(3, h.secret(), 22500); assert.deepEqual(h.view().scores, [1, 0, 0, 1]);
  const w = partyAt(m); [x, y, z].forEach((q, i) => w.guess(i + 1, q, 1000 + i)); assert.equal(w.phase, 'reveal'); assert.deepEqual(w.view().scores, [0, -1, -1, -1]);
  const t = partyAt(m); assert.equal(t.guess(1, a, 44999).hit, true); const late = partyAt(m); assert.match(late.guess(1, a, 45000).reason, /已经揭晓/); assert.equal(late.view().timeUp, true); assert.deepEqual(late.view().scores, [0, 0, 0, 0]);
  assert.ok(!JSON.stringify(partyAt(m).view()).includes('target'), '公开视图不带词号');
});
test('聚会存档：抢答与作画交错也能原样重放，改坏的作废，总分由重放得出', () => {
  const m = partyMatch(3), g = partyAt(m), a = g.secret(), r = g.recorder, copy = o => JSON.parse(JSON.stringify(o));
  r.act(0, { type: 'add', shape: 'rect', x: 3, y: 3 }, 1000); g.guess(1, (a + 1) % 6, 1000); r.act(0, { type: 'add', shape: 'tri', x: 3, y: 1 }, 1000); m.rounds = [g.save()]; assert.ok(M.valid(copy(m)));
  const mid = M.open(copy(m), 0); assert.deepEqual(mid.view(), g.view()); assert.equal(mid.view().guesses[0].pieces.length, 1, '记的是抢答那一刻的画'); assert.equal(mid.phase, 'play');
  mid.guess(2, a, 30000); m.rounds = [mid.save()]; const back = copy(m); assert.ok(M.valid(back)); assert.deepEqual(M.open(back, 0).view(), mid.view()); assert.deepEqual(M.standings(back).totals, [1, -1, 1]); assert.equal(M.standings(back).done, false);
  const early = partyAt(m); early.recorder.act(0, { type: 'finish' }, 500); assert.equal(M.valid({ ...m, rounds: [early.save()] }), true); assert.equal(M.open({ ...m, rounds: [early.save()] }, 0).phase, 'reveal');
  const bad = f => { const q = copy(m); f(q); return M.valid(q); }; assert.equal(bad(q => { q.rounds[0].guesses[1].seat = 0; }), false); assert.equal(bad(q => { q.rounds[0].guesses[0].after = 9; }), false); assert.equal(bad(q => { q.names[1] = q.names[0]; }), false); assert.equal(bad(q => { q.names.length = 2; }), false); assert.equal(bad(q => { q.laps = 3; }), false); assert.equal(bad(q => { delete q.names; }), false); assert.equal(bad(q => { q.mode = 'duo'; }), false);
});
test('聚会整局：3 到 6 人各画一两幅，轮流画，题不重复，自己出词也行，名场面取自当时的画', () => {
  const R = require('../js/recap.js');
  for (const n of [3, 4, 5, 6]) for (const laps of [1, 2]) for (const bank of [undefined, Array.from({ length: n * laps }, (_, i) => '词' + i)]) for (let seed = 1; seed < 6; seed++) {
    if (bank && bank.length < 6) continue; const m = partyMatch(n, { laps, seed, bank }), words = []; assert.equal(M.total(m), n * laps);
    for (let k = 0; k < n * laps; k++) { const g = partyAt(m, k), a = g.secret(); assert.equal(g.drawer, k % n); words.push(g.view().words[a]); g.recorder.act(0, { type: 'add', shape: 'arc', x: 1, y: 1 }, 100); g.guess((k + 1) % n, (a + 1) % 6, 2000); g.guess((k + 2) % n, a, 3000 + k); m.rounds[k] = g.save(); }
    assert.equal(new Set(words).size, n * laps); assert.ok(M.valid(m)); const st = M.standings(m); assert.ok(st.done); assert.equal(st.totals.reduce((a, b) => a + b), n * laps * 3);
    const cards = R.pick(st.rows.map(r => ({ k: r.k, view: M.open(m, r.k).view() })), false); assert.deepEqual(cards.map(c => c.kind), ['miss', 'quick']); assert.equal(cards[1].k, 0); assert.equal(cards[1].to, 0);
  }
});
test('名字与词库链接：补空、截短、查重；链接往返不变，坏链接报错', () => {
  assert.deepEqual(M.parseNames(['', ' 小 美 ', '一二三四五']), { names: ['玩家一', '小美', '一二三四'], error: '' }); assert.match(M.parseNames(['玩家二', '', 'x']).error, /玩家二/);
  const words = ['老王的茶杯', '<b>', '50%', 'a&b#c', '雨伞', '😀猫']; assert.deepEqual(M.unpackBank(M.packBank(words)), { words, error: '' }); assert.equal(M.unpackBank('#other'), null); assert.equal(M.unpackBank(''), null); assert.match(M.unpackBank('#w=%E0%A4').error, /不完整/); assert.match(M.unpackBank('#w=a').error, /还差 5 个/);
});
test('旧存档：八组题时存下的六人两幅局仍能续玩，重复太多的仍作废', () => {
  const m = partyMatch(6, { laps: 2 }); m.groups = Array.from({ length: 12 }, (_, i) => i % 8); const words = [];
  for (let k = 0; k < 12; k++) { const g = partyAt(m, k); words.push(g.view().words[g.secret()]); g.recorder.act(0, { type: 'finish' }, 100); m.rounds[k] = g.save(); }
  assert.ok(M.valid(JSON.parse(JSON.stringify(m)))); assert.equal(new Set(words).size, 12); assert.equal(M.valid({ ...m, groups: m.groups.map(i => i % 7) }), false);
  assert.equal(new Set(partyMatch(6, { laps: 2 }).groups).size, 12, '新开的长局不再重复用词组');
});
test('战绩图排版：每格不重叠、不出界', () => {
  const I = require('../js/poster.js'); for (const cols of [2, 3]) for (const n of [3, 5, 10, 12]) { const L = I.layout({ lines: [[], []], cols, cells: Array(n).fill({}) }); assert.equal(new Set(L.at.map(p => p.x + ',' + p.y)).size, n); for (const p of L.at) assert.ok(p.x >= 0 && p.x + L.side <= L.w && p.y >= L.top && p.y + L.side < L.h - 80); }
});
test('作画过程：每步带时刻，猜词插在当时；揭晓前拿不到；续玩后不变，三种玩法都能放', () => {
  const F = require('../js/film.js'), g = started({ seed: 7, group: 0, targets: [0, 1, 2] }), copy = o => JSON.parse(JSON.stringify(o));
  g.act(0, { type: 'add', shape: 'rect', x: 3, y: 4 }, 1000); g.act(0, { type: 'resize', id: 1, by: 1 }, 1500); g.act(0, { type: 'resize', id: 1, by: 1 }, 2000); g.act(0, { type: 'add', shape: 'tri', x: 3, y: 1 }, 3000); g.act(0, { type: 'undo' }, 4000); g.act(0, { type: 'guess', to: 1, word: 3 }, 13000);
  assert.equal(g.film(0), null); assert.equal(g.film(1), null); assert.equal(F.build(g, 1), null, '揭晓前不给'); g.advanceTo(45000);
  const own = F.build(g, 0); assert.deepEqual(own.filter(s => !s.guess).map(s => [s.t, s.act, s.shape, s.pieces.length]), [[0, 'blank', null, 0], [1000, 'add', 'rect', 1], [2000, 'change', 'rect', 1], [3000, 'add', 'tri', 2], [4000, 'remove', 'tri', 1]], '连着放大只算一步');
  const v = g.view(0), his = F.build(g, 1), i = his.findIndex(s => s.guess && s.guess.by === 0); assert.deepEqual(his[i].guess, { by: 0, word: 3, hit: false, t: 13000 }); assert.equal(his[i].pieces.length, 3, '13 秒时甲画了三件'); assert.deepEqual(his[his.length - 1].pieces, v.boards[1].pieces);
  for (const seat of [0, 1, 2]) { const st = F.build(g, seat); assert.ok(st.every((s, k) => !k || s.t >= st[k - 1].t)); for (const s of st.filter(s => s.guess && s.guess.by)) assert.deepEqual(s.pieces, v.reasons.find(r => r.seat === s.guess.by && r.to === seat).why.pieces, '放到猜词那步，就是机器当时看到的画'); }
  assert.deepEqual(F.build(G.restore({ seed: 7, group: 0, targets: [0, 1, 2] }, copy(g.save())), 0), own);
  const d = D.createDuo({ seed: 3, group: 0 }); for (let k = 0; k < 2; k++) { const r = d.recorder(d.turn().seat); r.act(0, { type: 'start' }); r.act(0, { type: 'add', shape: 'arc', x: 2, y: 2 }, 900); r.act(0, { type: 'finish' }, 1000); assert.equal(d.film(0), null, '两人都猜完才给'); } while (d.turn().stage === 'guess') { const { seat } = d.turn(); d.guess(seat, [0, 1, 2].find(w => w !== d.view(seat).target)); }
  assert.deepEqual(F.build(d, 0).map(s => [s.t, !!s.guess]), [[0, false], [900, false], [null, true]]);
  const p = partyAt(partyMatch(3)), a = p.secret(); p.recorder.act(0, { type: 'add', shape: 'rect', x: 3, y: 3 }, 1000); p.guess(1, (a + 1) % 6, 2000); assert.equal(p.film(), null); p.recorder.act(0, { type: 'add', shape: 'tri', x: 3, y: 1 }, 3000); p.guess(2, a, 4000); assert.deepEqual(F.build(p, 0).map(s => [s.t, s.pieces.length, s.guess ? s.guess.hit : null]), [[0, 0, null], [1000, 1, null], [2000, 1, false], [3000, 2, null], [4000, 2, true]]);
});
test('同题挑战：链接往返后题目和甲乙的词、画都相同；改坏的、版本不同的报错；重玩不带对手', () => {
  const m = M.create({ mode: 'solo', seed: 4294967295, pace: 2, head: 24, avoid: [1, 2, 3] }), scores = [-4, 5, 0, 1, -2], url = M.packDare(m, scores), d = M.unpackDare(url), n = M.accept(d); assert.equal(d.error, ''); assert.deepEqual(d.scores, scores);
  for (let k = 0; k < 5; k++) { const [a, b] = [m, n].map(q => { const g = M.open(q, k); g.act(0, { type: 'start' }); g.advanceTo(90000); return g; }); assert.deepEqual(a.view(0), b.view(0)); n.rounds[k] = b.save(); }
  assert.ok(M.valid(JSON.parse(JSON.stringify(n)))); assert.equal(M.valid({ ...n, rival: [1, 2] }), false); assert.equal(M.valid({ ...n, rival: [9, 0, 0, 0, 0] }), false);
  const r = M.redo(n); assert.equal(r.rival, undefined); assert.equal(r.redo, true); assert.deepEqual(r.groups, n.groups); r.rounds = [M.open(r, 0).save()]; assert.ok(M.valid(r)); assert.equal(M.valid({ ...r, rival: scores }), false);
  assert.equal(M.unpackDare('#w=a'), null); assert.equal(M.unpackDare(''), null); assert.match(M.unpackDare(url.replace('#c=2', '#c=1')).error, /版本/);
  for (const bad of ['#c=', '#c=2', url + '.1', url.slice(0, -3), url.replace('-4', '-5'), url.replace('.224.', '.225.'), '#c=2.zzzzzzz.1.0.0_1_2_3_4.0_0_0_0_0', '#c=2.a.1.0.0_0_2_3_4.0_0_0_0_0', '#c=2.a.1.0.0_1_2_3_99.0_0_0_0_0', '#c=2.a.1.0.0_1_2_3_4.0_0_0_0_<b>']) assert.match(M.unpackDare(bad).error, /不完整/, bad);
});

test('难度：反应慢的机器只看得到 lag 之前的画，最后 6 秒才看清；对调看不见的内容不改决策，存档能重放', () => {
  for (const head of [12, 21]) for (const pace of [1, 2]) for (let seed = 0; seed < 15; seed++) {
    const o = { seed, head, pace }, g = started(o); drawing(g, 0, house, 1000, 500); g.advanceTo(45000 * pace); const v = g.view(0), late = 39000 * pace; assert.equal(v.lag, head * 1000 * pace); assert.ok(v.reasons.length);
    for (const r of v.reasons) { const seen = g.film(r.to).filter(f => f.t <= (r.t < late ? r.t - v.lag : r.t)); assert.deepEqual(r.why.pieces, seen[seen.length - 1].pieces); assert.ok(r.t >= head * 1000 * pace); }
    assert.deepEqual(G.restore(o, wire(g.save())).view(0), v);
  }
  const m = M.create({ mode: 'solo', seed: 9, head: 21 }); m.rounds = [M.open(m, 0).save()]; assert.ok(M.valid(m)); assert.deepEqual(M.unpackDare(M.packDare(m, [0, 0, 0, 0, 0])).head, 21);
});
test('控制点：拖远变大、绕着转就转，一次只算一步；圆不转，线转半圈复原，越界拒收', () => {
  const p = { id: 1, shape: 'tri', x: 3, y: 3, size: 2, rot: 0 }, at = S.grip(p), c = { x: 3, y: 3 }, far = k => ({ x: c.x + (at.x - c.x) * k, y: c.y + (at.y - c.y) * k }); assert.deepEqual(S.twist(p, at, at), { size: 2, rot: 0 }); assert.deepEqual(S.twist(p, at, far(1.5)), { size: 3, rot: 0 }); assert.equal(S.twist(p, at, far(9)).size, 5); assert.equal(S.twist(p, at, far(.01)).size, 1);
  const turn = { x: 3 - (at.y - 3), y: 3 + (at.x - 3) }; assert.deepEqual(S.twist(p, at, turn), { size: 2, rot: 90 }); assert.deepEqual(S.twist({ ...p, shape: 'circle' }, at, turn), { size: 2, rot: 0 }); assert.equal(S.twist({ ...p, shape: 'line', rot: 135 }, at, turn).rot, 45);
  for (const shape of S.SHAPE_IDS) for (const x of [.5, 3, 5.5]) for (const y of [.5, 3, 5.5]) { const q = S.grip(S.clamp({ ...p, shape, x, y })); assert.ok(q.x >= .25 && q.x <= 5.75 && q.y >= .25 && q.y <= 5.75); }
  const g = started(); g.act(0, { type: 'add', shape: 'tri', x: 3, y: 3 }, 100); assert.ok(g.act(0, { type: 'adjust', id: 1, size: 3.5, rot: 90 }, 200).ok); assert.deepEqual([mine(g)[0].size, mine(g)[0].rot], [3.5, 90]); g.act(0, { type: 'undo' }, 300); assert.deepEqual([mine(g)[0].size, mine(g)[0].rot], [2, 0]);
  for (const bad of [{ size: 9, rot: 0 }, { size: 2.2, rot: 0 }, { size: 2, rot: 30 }, { size: NaN, rot: 0 }, { size: 2, rot: 0 }]) assert.equal(g.act(0, { type: 'adjust', id: 1, ...bad }, 400).ok, false);
});
test('双人：记下看到第几步猜的，没看完就猜中才算，旧存档没有步数也能续', () => {
  const o = { seed: 3, group: 0 }, d = D.createDuo(o); for (let k = 0; k < 2; k++) { const r = d.recorder(d.turn().seat); r.act(0, { type: 'start' }); for (const x of [1, 3, 5]) r.act(0, { type: 'add', shape: 'arc', x, y: 2 }, x * 100); r.act(0, { type: 'finish' }, 1000); }
  const own = {}; let t = d.turn(); const other = 1 - t.seat, mineWord = d.view(t.seat).target; const probe = D.createDuo({ ...o, saved: wire(d.save()) }); probe.guess(t.seat, (mineWord + 1) % 6); own[other] = probe.view(other).target;
  assert.equal(d.guess(t.seat, own[other], 9).ok, false); assert.ok(d.guess(t.seat, own[other], 2).ok); assert.equal(d.view(t.seat).saw, null); assert.ok(d.guess(other, mineWord, 3).ok); const v = d.view(0); assert.deepEqual(v.saw[t.seat], { step: 2, of: 3, early: true }); assert.deepEqual(v.saw[other], { step: 3, of: 3, early: false });
  assert.deepEqual(D.createDuo({ ...o, saved: wire(d.save()) }).view(0), v); const old = wire(d.save()); delete old.steps; const back = D.createDuo({ ...o, saved: old }).view(0); assert.equal(back.hits, 2); assert.equal(back.saw[0].early, false);
});
test('挑战链接带画：画原样往返，揭晓后按席位取；双人也能挑战；旧链接照认，坏的报错', () => {
  const wild = [], r = G.rng(5); for (let i = 0; i < 10; i++) wild.push(Array.from({ length: i % 4 }, (_, k) => S.clamp({ id: k + 1, shape: S.SHAPE_IDS[Math.floor(r() * 5)], x: Math.round(r() * 24) / 4, y: Math.round(r() * 24) / 4, size: 1 + Math.floor(r() * 9) / 2, rot: 45 * Math.floor(r() * 8) })));
  const near = (a, b) => { assert.equal(a.length, b.length); a.forEach((p, i) => { const q = b[i]; assert.deepEqual([p.shape, p.size, p.rot], [q.shape, q.size, q.rot]); assert.ok(Math.abs(p.x - q.x) < .03 && Math.abs(p.y - q.y) < .03); }); };
  const solo = M.create({ mode: 'solo', seed: 77, head: 12 }), url = M.packDare(solo, [1, 2, 3, 4, 5], wild.slice(0, 5)), n = M.accept(M.unpackDare(url)); for (let k = 0; k < 5; k++) { assert.equal(M.theirs(n, k).length, 1); near(M.theirs(n, k)[0], wild[k]); }
  assert.equal(M.theirs(solo, 0), null); assert.equal(M.theirs(M.accept(M.unpackDare(M.packDare(solo, [1, 2, 3, 4, 5]))), 0), null, '早先不带画的链接'); assert.equal(M.redo(n).pics, undefined);
  n.rounds = [M.open(n, 0).save()]; assert.ok(M.valid(wire(n))); assert.equal(M.valid({ ...n, pics: 'x' }), false); assert.equal(M.valid({ ...n, rival: undefined }), false); assert.ok(!JSON.stringify(M.open(n, 0).view(0)).includes('pics'), '机器和界面视图里没有朋友的画');
  const duo = M.create({ mode: 'duo', seed: 78, pace: 2, cap: 3 }), link = M.packDare(duo, [0, 1, 2, 2, 1], wild), d = M.unpackDare(link), q = M.accept(d); assert.equal(d.error, ''); assert.deepEqual([q.mode, q.cap, q.pace, q.groups, q.seed], ['duo', 3, 2, duo.groups, 78]); near(M.theirs(q, 1)[1], wild[3]); assert.equal(M.theirs(q, 4).length, 2);
  for (let k = 0; k < 5; k++) { const seat = M.open(duo, k).turn().seat; assert.equal(M.open(q, k).turn().seat, seat); assert.equal(M.open(q, k).view(seat).target, M.open(duo, k).view(seat).target); } q.rounds = [M.open(q, 0).save()]; assert.ok(M.valid(wire(q))); assert.equal(M.valid({ ...q, rival: [3, 0, 0, 0, 0] }), false);
  const over = M.packDare(duo, [0, 0, 0, 0, 0], [Array(4).fill(S.clamp({ shape: 'circle', x: 3, y: 3, size: 1, rot: 0 })), ...wild.slice(1)]); for (const bad of [link.slice(0, -1), link + '_', link.replace('#d', '#c'), url.replace('#c', '#d'), over, link.replace('.3.', '.4.'), M.packDare(duo, [0, 0, 0, 0, 3]), url + '.1', link.replace(/_[^_]*$/, '_0zzzz20')]) assert.match(M.unpackDare(bad).error, /不完整/, bad);
  assert.match(M.packDare(solo, [0, 0, 0, 0, 0], [[], [], [], [], []]), /\.0_0_0_0_0$/, '不以下划线收尾');
  const full = M.packDare(M.create({ mode: 'duo', seed: 4294967295 }), [2, 2, 2, 2, 2], Array(10).fill(Array(8).fill({ shape: 'arc', x: 3, y: 3, size: 2, rot: 45 }))); assert.ok(full.length < 650, '画满的双人链接也不太长：' + full.length);
});
test('脑洞词：能凑成双人和聚会整局，词不重复、都合规，认得出是自带的', () => {
  assert.equal(M.parseBank(W.WILD.join(' ')).error, ''); assert.equal(new Set(W.WILD).size, W.WILD.length); assert.ok(M.isWild(W.WILD.slice())); assert.equal(M.isWild(undefined), false); assert.equal(M.isWild(W.WILD.slice(1)), false);
  const m = partyMatch(6, { laps: 2, bank: W.WILD.slice() }), drawn = []; for (let k = 0; k < 12; k++) { const g = partyAt(m, k); assert.equal(g.view().groupName, '脑洞词'); drawn.push(g.view().words[g.secret()]); } assert.equal(new Set(drawn).size, 12);
  const d = M.create({ mode: 'duo', seed: 3, bank: W.WILD.slice() }); assert.equal(M.open(d, 0).view(0).groupName, '脑洞词'); d.rounds = [M.open(d, 0).save()]; assert.ok(M.valid(wire(d))); assert.equal(M.valid({ ...d, rival: [0, 0, 0, 0, 0] }), false);
});

/* ---- 第 13 轮：限定图元、两人接力、最妙的一幅 ---- */
test('限定图元：每轮两种，九轮内不重复，双方一样，别的放不下；能存档、能发挑战，不能和极简叠加', () => {
  assert.equal(M.PAIRS.length, 9); assert.ok(!M.PAIRS.some(p => p.join() === 'circle,arc'));
  const m = M.create({ mode: 'duo', seed: 21, kit: true }); assert.equal(new Set([...Array(9).keys()].map(k => M.kitOf(m, k).join())).size, 9);
  const g = M.open(m, 0), kit = g.view(0).kit, not = S.SHAPE_IDS.find(s => !kit.includes(s)); assert.deepEqual(kit, M.kitOf(m, 0));
  for (let i = 0; i < 2; i++) { const r = g.recorder(g.turn().seat); assert.deepEqual(r.view(0).kit, kit); r.act(0, { type: 'start' }); assert.match(r.act(0, { type: 'add', shape: not, x: 3, y: 3 }, 100).reason, /这一幅只给/); assert.ok(r.act(0, { type: 'add', shape: kit[i], x: 3, y: 3 }, 100).ok); r.act(0, { type: 'finish' }, 900); }
  m.rounds = [g.save()]; assert.ok(M.valid(wire(m))); const forged = wire(m); forged.rounds[0].draws[0].acts.find(a => a[1].type === 'add')[1].shape = not; assert.equal(M.valid(forged), false, '存档里混进别的图元就作废');
  const d = M.unpackDare(M.packDare(m, [0, 1, 2, 1, 0])), n = M.accept(d); assert.equal(d.error, ''); assert.equal(n.kit, true); assert.equal(n.cap, undefined); assert.deepEqual(M.open(n, 3).view(0).kit, M.kitOf(m, 3)); assert.equal(M.redo(m).kit, true);
  assert.equal(M.valid({ ...m, cap: 3 }), false); assert.equal(M.valid({ ...m, kit: 1 }), false); const s = M.create({ mode: 'solo', seed: 1 }); s.rounds = [M.open(s, 0).save()]; assert.ok(M.valid(s)); assert.equal(M.valid({ ...s, kit: true, cap: 3 }), false);
  for (const o of [{ kit: true }, { cap: 3 }]) { const p = partyMatch(3, o), h = partyAt(p); assert.equal(h.view().cap, o.cap || 8); assert.equal(!!h.view().kit, !!o.kit); p.rounds = [h.save()]; assert.ok(M.valid(wire(p))); }
});
test('两人接力：轮流各放一件，改动不换人，撤销和拿掉最后一件就轮回来；两人都不能猜、都得分，存档重放相同', () => {
  const m = partyMatch(4, { relay: true }), g = partyAt(m), r = g.recorder, put = (shape, t) => r.act(0, { type: 'add', shape, x: 3, y: 3 }, t).id, by = () => g.view().pieces.map(p => p.by), F = require('../js/film.js');
  assert.deepEqual(g.drawers, [0, 1]); assert.equal(g.turn(), 0); const a = put('rect', 100); assert.equal(g.turn(), 1); r.act(0, { type: 'rotate', id: a }, 200); r.act(0, { type: 'resize', id: a, by: 1 }, 300); assert.equal(g.turn(), 1);
  const b = put('tri', 400); assert.equal(g.turn(), 0); r.act(0, { type: 'undo' }, 500); assert.equal(g.turn(), 1); const c = put('arc', 600); assert.notEqual(c, b); assert.deepEqual(by(), [0, 1]); put('line', 700); assert.deepEqual(by(), [0, 1, 0]); r.act(0, { type: 'remove', id: c }, 800); assert.deepEqual(by(), [0, 0]); assert.equal(g.turn(), 1, '拿掉中间的不影响轮次');
  assert.match(g.barred(0), /画的人/); assert.match(g.barred(1), /画的人/); assert.equal(g.barred(2), ''); assert.ok(!('answer' in g.view()) || g.view().answer === null); assert.equal(g.film(), null);
  assert.equal(g.guess(2, (g.secret() + 1) % 6, 1000).hit, false); assert.equal(g.guess(3, g.secret(), 2000).hit, true); assert.equal(g.phase, 'reveal'); assert.deepEqual(g.view().scores, [2, 2, -1, 2]); assert.deepEqual(g.view().guesses[0].pieces.map(p => p.by), [0, 0]);
  assert.deepEqual(F.build(g, 0).filter(s => s.act === 'add').map(s => s.by), [0, 1, 1, 0]); m.rounds = [g.save()]; assert.ok(M.valid(wire(m))); assert.deepEqual(M.open(wire(m), 0).view(), g.view());
  const all = partyAt(m); [2, 3].forEach((s, i) => all.guess(s, (all.secret() + 1 + i) % 6, 100 + i)); assert.equal(all.phase, 'reveal', '两人都猜错就结束'); assert.deepEqual(M.open({ ...m, rounds: [] }, 3).drawers, [3, 0]);
  const three = partyMatch(3, { relay: true }); three.rounds = [partyAt(three).save()]; assert.equal(M.valid(three), false, '三个人不能接力'); const plain = partyAt(partyMatch(4)); plain.recorder.act(0, { type: 'add', shape: 'arc', x: 1, y: 1 }, 100); assert.ok(!('by' in plain.view().pieces[0]));
  const d = M.create({ mode: 'duo', seed: 1 }); d.rounds = [M.open(d, 0).save()]; assert.equal(M.valid({ ...d, relay: true }), false);
});
test('最妙的一幅：只认双人和聚会里真有的席位和轮次，重玩时清掉', () => {
  const m = partyMatch(3); m.rounds = [partyAt(m).save()]; assert.ok(M.valid({ ...m, star: { k: 2, seat: 2 } })); for (const star of [{ k: 3, seat: 0 }, { k: 0, seat: 3 }, { k: -1, seat: 0 }, {}, null, 1]) assert.equal(M.valid({ ...m, star }), false, JSON.stringify(star));
  const s = M.create({ mode: 'solo', seed: 1 }); s.rounds = [M.open(s, 0).save()]; assert.equal(M.valid({ ...s, star: { k: 0, seat: 0 } }), false); assert.equal(M.redo({ ...m, star: { k: 0, seat: 0 } }).star, undefined);
});

/* ---- 第 14 轮：每日一题、教机器认画法、单人限定图元 ---- */
const T = require('../js/teach.js'), C14 = require('./drawings.js');
test('每日一题：只由日期定，词组轮完一遍才重复且相邻不重复，只有一轮；坏日期不认', () => {
  const keys = [], d = new Date(2026, 11, 20); for (let i = 0; i < 60; i++) { keys.push(M.dayKey(d)); d.setDate(d.getDate() + 1); }
  assert.equal(keys[0], '20261220'); assert.equal(keys[12], '20270101'); assert.equal(M.dayName('20270101'), '1月1日');
  const all = keys.map(M.daily); assert.deepEqual(M.daily(keys[3]), all[3]); all.forEach((m, i) => { assert.equal(M.total(m), 1); if (i) { assert.notEqual(m.groups[0], all[i - 1].groups[0]); assert.notEqual(m.seed, all[i - 1].seed); } });
  const run = (from, n) => { const i = keys.indexOf(from); return new Set(all.slice(i, i + n).map(m => m.groups[0])).size; }; assert.equal(run('20270102', 12), 12); assert.equal(run('20270114', 16), 16); assert.equal(run('20270130', 16), 16);
  for (const k of ['20260230', '20261301', '2026123', 'x', '', '20260000']) assert.equal(M.daily(k), null, k);
  const m = wire(all[0]), g = M.open(m, 0); g.act(0, { type: 'start' }); g.advanceTo(G.LIMIT); m.rounds = [g.save()]; assert.ok(M.valid(m)); assert.equal(M.standings(m).done, true);
  for (const bad of [{ seed: 1 }, { head: 0 }, { pace: 2 }, { daily: keys[1] }, { daily: 'x' }, { groups: [(m.groups[0] + 1) % 12] }, { kit: true }, { mode: 'duo' }]) assert.equal(M.valid({ ...m, ...bad }), false, JSON.stringify(bad));
  assert.ok(M.valid(M.redo(m)) === false, '还没开画不算存档'); assert.equal(M.redo(m).daily, keys[0]);
});
test('每日一题的连续天数：今天没玩从昨天数，断了就重来，跨月跨年照样连', () => {
  const days = { 20261229: 1, 20261230: -2, 20261231: 0, 20270101: 3 }; assert.equal(M.streak(days, '20270101'), 4); assert.equal(M.streak(days, '20270102'), 4); assert.equal(M.streak(days, '20270103'), 0); assert.equal(M.streak({}, '20270101'), 0); assert.equal(M.streak({ 20261228: 1, 20261230: 1 }, '20261230'), 1);
});
test('每日一题的链接：带日期、得分和画，应战是同一道题；改坏了或题库不同都报错', () => {
  const m = M.daily('20261230'), pic = [{ id: 1, shape: 'circle', x: 3, y: 3, size: 3, rot: 0 }], link = M.packDare(m, [-2], [pic]), d = M.unpackDare(link); assert.equal(d.error, ''); assert.deepEqual([d.daily, d.scores, d.groups, d.seed], ['20261230', [-2], m.groups, m.seed]);
  const n = M.accept(d), g = M.open(n, 0); assert.deepEqual(g.view(0).words, M.open(m, 0).view(0).words); assert.equal(g.view(0).target, M.open(m, 0).view(0).target); n.rounds = [g.save()]; assert.ok(M.valid(wire(n))); assert.deepEqual(M.theirs(n, 0).map(p => p.length), [1]);
  for (const bad of ['#t=', '#t=2.20261230', link.replace('.-2.', '.9.'), link.replace('20261230', '20260230'), link + 'x', link + '.1']) assert.match(M.unpackDare(bad).error, /不完整/, bad);
  assert.match(M.unpackDare(link.replace('#t=2', '#t=1')).error, /版本/); assert.match(M.unpackDare(link.replace(`.${m.groups[0]}.`, `.${(m.groups[0] + 1) % 12}.`)).error, /版本/);
});
test('单人限定图元：三种图元，三席的词都有现成画法，机器只用这三种，照样认得出；能存档、能发挑战', () => {
  for (let seed = 0; seed < 60; seed++) {
    const m = M.create({ mode: 'solo', seed, kit: true });
    for (let k = 0; k < 5; k++) {
      const g = M.open(m, k), v = g.view(0), words = W.GROUPS[m.groups[k]].words, fit = p => p.every(q => v.kit.includes(q[0])); assert.equal(v.kit.length, 3); assert.equal(v.taught, null);
      const t = [0, 1, 2].map(s => g.view(s).target); assert.equal(new Set(t).size, 3); t.forEach(w => assert.ok(words[w].protos.some(fit), words[w].name));
      g.act(0, { type: 'start' }); g.advanceTo(0); const not = S.SHAPE_IDS.find(s => !v.kit.includes(s)); assert.match(g.act(0, { type: 'add', shape: not, x: 3, y: 3 }).reason, /只给.+、.+和.+/);
      for (const p of A.toPieces(words[t[0]].protos.find(fit))) assert.ok(g.act(0, { type: 'add', ...p }).ok);
      g.advanceTo(G.LIMIT); const end = g.view(0); [1, 2].forEach(s => { assert.ok(end.boards[s].pieces.length >= 3); assert.ok(end.boards[s].pieces.every(p => v.kit.includes(p.shape))); });
      assert.equal(end.score.seats[0].items.find(i => i.kind === 'left').caught, 2, '照现成画法画，两台机器都认得');
    }
  }
  const m = M.create({ mode: 'solo', seed: 9, head: 12, kit: true }); m.rounds = [M.open(m, 0).save()]; assert.ok(M.valid(wire(m)));
  const d = M.unpackDare(M.packDare(m, [1, 2, 3, 4, 5])); assert.deepEqual([d.error, d.kit, d.head], ['', true, 12]); assert.deepEqual(M.optsOf(M.accept(d), 2), M.optsOf(m, 2)); assert.equal(M.unpackDare(M.packDare(M.create({ mode: 'solo', seed: 9, head: 12 }), [1, 2, 3, 4, 5])).kit, undefined);
});
/* 一轮单人局：给定词和画，走到揭晓。 */
function drew(group, word, pieces, taught, seed = 4) { const g = G.createGame({ seed, group, targets: [word, (word + 1) % 6, (word + 2) % 6], taught }); g.act(0, { type: 'start' }); g.advanceTo(0); for (const p of pieces) assert.ok(g.act(0, { type: 'add', ...p }).ok); g.advanceTo(G.LIMIT); return g.view(0); }
const spots = W.GROUPS.flatMap((g, gi) => g.words.map((w, wi) => ({ gi, wi, g, w })));
test('教机器认画法：教过之后甲和乙都有把握认出，挪一点也行；不影响别的词', () => {
  let taught = 0, refused = 0;
  for (const { gi, wi, g, w } of spots) for (const ps of C14.CASES[w.name] || []) {
    const pieces = ps.map(p => S.clamp({ ...p, size: Math.min(S.MAX_SIZE, Math.round(p.size * 2) / 2) })), v = drew(gi, wi, pieces), c = T.check([], v); if (!c.ok) { refused++; assert.ok(['few', 'known', 'alike'].includes(c.why)); continue; }
    taught++; const book = T.add([], v), m = M.create({ mode: 'solo', seed: 1, first: gi, book }), list = M.optsOf(m, 0).taught; assert.equal(list[wi].length, 1);
    for (const alter of [p => p, p => ({ ...p, x: p.x + .25, y: p.y - .25 })]) { const [a, b] = A.rank(g.name, pieces.map(p => S.clamp(alter(p))), list); assert.equal(a.word, wi, w.name); assert.ok(a.score >= .75 && a.score - b.score >= .2 - 1e-9, `${w.name} ${a.score} ${b.score}`); }
    assert.equal(drew(gi, wi, pieces, list).score.seats[0].items.find(i => i.kind === 'left').caught, 2);
    g.words.forEach((x, i) => { if (i !== wi) for (const p of x.protos) { const [a, b] = A.rank(g.name, A.toPieces(p), list); assert.ok(a.word === i && a.score - b.score >= .2 - 1e-9, `教了${w.name}后，${x.name}仍认得出`); } });
    assert.equal(T.check(book, v).why, 'known');
  }
  assert.ok(taught >= 50, `教成 ${taught}，不必或不能教 ${refused}`);
});
test('教画法的把关：太少、太像别的词都不收；画法本理掉坏记录，每词留最近两幅', () => {
  const house = A.toPieces(W.GROUPS[0].words[0].protos[0]), tree = A.toPieces(W.GROUPS[0].words[1].protos[0]);
  assert.equal(T.check([], drew(0, 0, house.slice(0, 1))).why, 'few'); assert.equal(T.check([], drew(0, 0, house)).why, 'known'); const c = T.check([], drew(0, 0, tree)); assert.deepEqual([c.ok, c.why, c.other], [false, 'alike', 1]);
  const good = { g: 'yard', w: '房子', p: M.packPics([house]) }, tag = i => ({ ...good, p: M.packPics([house.slice(0, 3).map(p => ({ ...p, size: 1 + i / 2 }))]) });
  assert.deepEqual(T.tidy([null, {}, { ...good, w: '飞船' }, { ...good, g: 'x' }, { ...good, p: '000' }, { ...good, p: 5 }, good]), [good]); assert.deepEqual(T.tidy([tag(0), tag(1), tag(2)]), [tag(1), tag(2)]); assert.deepEqual(T.tidy('坏'), []);
});
test('教过的画法随局存档：重放相同，之后再教不影响；双人、每日一题、应战都不用；重玩换上最新的', () => {
  const p = M.packPics([A.toPieces(W.GROUPS[0].words[0].protos[0])]), book = [{ g: 'yard', w: '房子', p }], m = M.create({ mode: 'solo', seed: 3, first: 0, book }); assert.deepEqual(m.taught, [[0, 0, p]]); const g = M.open(m, 0); assert.equal(g.view(1).taught[0].length, 1); m.rounds = [g.save()]; assert.ok(M.valid(wire(m)));
  for (const taught of [[], [[0, 6, p]], [[0, 0, 'x']], [[0, 0, p], [0, 0, p], [0, 0, p]], [[W.GROUPS.findIndex((_, i) => !m.groups.includes(i)), 0, p]], 1]) assert.equal(M.valid({ ...m, taught }), false, JSON.stringify(taught)); assert.equal(M.valid({ ...m, rival: [0, 0, 0, 0, 0] }), false);
  assert.equal(M.create({ mode: 'duo', seed: 3, first: 0, book }).taught, undefined); assert.equal(M.create({ mode: 'solo', seed: 3, first: 0 }).taught, undefined); assert.equal(M.redo(m).taught, undefined); assert.deepEqual(M.redo({ ...m, taught: undefined }, book).taught, [[0, 0, p]]); assert.equal(M.redo(M.daily('20261230'), book).taught, undefined);
});

/* ---- 第 15 轮：每日一题的日记和月历 ---- */
const Y = require('../js/diary.js');
const playDay = (key, more) => { const m = { ...M.daily(key), ...more }, g = M.open(m, 0); g.act(0, { type: 'start' }); g.advanceTo(G.LIMIT); m.rounds = [g.save()]; return m; };
test('日记：当天玩的和补做的分开记，每天只记第一次，重画不记，只有当天的算连续', () => {
  let d = Y.tidy(null); assert.deepEqual(d, { days: {}, late: {}, games: {} });
  d = Y.log(d, playDay('20261229')); d = Y.log(d, playDay('20261228', { late: true })); const n = M.standings(playDay('20261229')).totals[0];
  assert.deepEqual(Object.keys(d.days), ['20261229']); assert.deepEqual(Object.keys(d.late), ['20261228']); assert.equal(Y.scoreOf(d, '20261229'), n); assert.equal(Y.scoreOf(d, '20261227'), undefined); assert.equal(M.streak(d.days, '20261230'), 1);
  assert.equal(Y.log(d, playDay('20261229', { late: true })), null); assert.equal(Y.log(d, playDay('20261228')), null); assert.equal(Y.log(d, { ...playDay('20261227'), redo: true }), null);
  const back = Y.tidy(wire(d)); assert.deepEqual(back, wire(d)); assert.ok(M.valid(Y.gameOf(back, '20261228'))); assert.equal(Y.gameOf(back, '20261227'), null);
  const dare = Y.log(d, { ...playDay('20261227', { late: true }), rival: [1], pics: '0' }); assert.equal('rival' in dare.games['20261227'], false);
});
test('日记：认得早先的写法，坏条目丢掉，整局只留最近四十天，分数照留', () => {
  const old = playDay('20261229'), d = Y.tidy({ days: { 20261229: 2, 20261230: 1, x: 1, 20260231: 4, 20261225: 'a' }, last: old }); assert.deepEqual(d.days, { 20261229: 2, 20261230: 1 }); assert.ok(Y.gameOf(d, '20261229')); assert.equal(Y.gameOf(d, '20261230'), null);
  assert.equal(Y.gameOf(Y.tidy({ days: { 20261229: 2 }, games: { 20261229: { ...old, seed: 1 } } }), '20261229'), null); for (const bad of [1, 'x', [], { days: 3, late: null, games: 'x', last: 4 }]) assert.deepEqual(Y.tidy(bad), { days: {}, late: {}, games: {} });
  let e = Y.tidy(null); const t = new Date(2026, 9, 1); for (let i = 0; i < 45; i++) { e = Y.log(e, playDay(M.dayKey(t))); t.setDate(t.getDate() + 1); } assert.equal(Object.keys(e.days).length, 45); assert.equal(Object.keys(e.games).length, 40); assert.equal(Y.gameOf(e, '20261001'), null); assert.ok(Y.gameOf(e, '20261114')); assert.ok(JSON.stringify(e).length < 200000);
  assert.equal(M.valid(playDay('20261228', { late: true })), true); assert.equal(M.valid(playDay('20261228', { late: 1 })), false); assert.equal(M.valid({ ...playDay('20261228'), daily: undefined, late: true }), false);
});
test('月历：周一在前，闰年、跨年都对；只能补最近三十天，不能提前玩', () => {
  assert.deepEqual([Y.month(202612).title, Y.month(202612).lead, Y.month(202612).keys.length], ['2026年12月', 1, 31]); assert.equal(Y.month(202802).keys.length, 29); assert.equal(Y.month(202702).lead, 0); assert.equal(Y.month(202611).lead, 6);
  assert.equal(Y.step(202612, 1), 202701); assert.equal(Y.step(202701, -1), 202612); assert.equal(Y.open('20261231', '20261230'), false); assert.equal(Y.open('20261230', '20261230'), true); assert.equal(Y.open('20261130', '20261230'), true); assert.equal(Y.open('20261129', '20261230'), false);
  assert.equal(Y.first(Y.tidy(null), '20270110'), 202612); assert.equal(Y.first(Y.tidy({ days: { 20261005: 1 } }), '20270110'), 202610); assert.equal(Y.longest({ 20261230: 0, 20261231: 0, 20270101: 0, 20270103: 0 }), 3); assert.equal(Y.longest({}), 0);
});

/* ---- 第 16 轮：新词组、每日一题的抽题范围、画册 ---- */
const B = require('../js/album.js');
test('加了词组，往日和已排好的每日一题都不变；新词组从写定的那天才进来', () => {
  for (const [k, g, s] of [['20261201', 5, 3698350604], ['20261230', 9, 250098762], ['20261231', 11, 1061119216], ['20270101', 10, 135217271], ['20270107', 9, 2821170704], ['20270113', 4, 243738862]]) assert.deepEqual([M.daily(k).groups[0], M.daily(k).seed], [g, s], k);
  assert.deepEqual(W.GROUPS.slice(0, 12).map(g => g.id), ['yard', 'shore', 'kitchen', 'animals', 'desk', 'trip', 'home', 'park', 'sky', 'fruit', 'wear', 'play'], '存档和链接里记的是序号，次序不能动');
  const last = M.ERAS[M.ERAS.length - 1]; assert.ok(M.ERAS.every((e, i) => e.size <= W.GROUPS.length && (!i || M.dayNo(e.from) > M.dayNo(M.ERAS[i - 1].from)))); assert.ok(last.size === W.GROUPS.length, '新词组要排进每日一题');
  const d = new Date(2027, 0, 14); let seen = 0, prev = M.daily('20270113').groups[0]; for (let i = 0; i < 32; i++) { const g = M.daily(M.dayKey(d)).groups[0]; assert.notEqual(g, prev); assert.ok(g < 16); prev = g; seen += g >= 12; d.setDate(d.getDate() + 1); } assert.equal(seen, 8);
  assert.equal(M.dayKey(d), '20270215'); seen = 0; for (let i = 0; i < 400; i++) { const g = M.daily(M.dayKey(d)).groups[0]; assert.notEqual(g, prev); prev = g; seen += g >= 16; d.setDate(d.getDate() + 1); } assert.equal(seen, 80);
});
test('画册：只收被认出来的题库词；没人认错的不会被有人认错的换掉；坏记录丢掉', () => {
  const art = w => A.toPieces(W.GROUPS[0].words[w].protos[0]), v = (a, b) => ({ groupName: '院子内外', answers: [0, 1, 2], boards: [{ pieces: art(0) }], score: { seats: [{ items: [] }, { items: [{ kind: a === 0 ? 'hit' : 'miss', to: 0, word: a }] }, { items: b === undefined ? [] : [{ kind: b === 0 ? 'hit' : 'miss', to: 0, word: b }, { kind: 'hit', to: 1 }] }] } });
  const [both] = B.found('solo', v(0, 0)), [one] = B.found('solo', v(0, 3)); assert.deepEqual([both.g, both.w, both.s, one.s], ['yard', '房子', 1, 0]); assert.deepEqual(B.found('solo', v(2, 3)), []); assert.deepEqual(B.found('solo', { ...v(0, 0), groupName: G.OWN }), []);
  const duo = { groupName: '院子内外', answers: [0, 1], boards: [art(0), art(1)], guesses: [1, 4] }; assert.deepEqual(B.found('duo', duo).map(f => f.w), ['大树'], '玩家一猜中的是玩家二的画');
  const party = said => B.found('party', { groupName: '院子内外', answer: 1, pieces: art(1).map(p => ({ ...p, by: 2 })), guesses: said.map(word => ({ word })) }); assert.deepEqual(party([]), []); assert.deepEqual(party([3]), []); assert.equal(party([1])[0].s, 1); assert.equal(party([3, 1])[0].s, 0);
  let r = B.add([], [one]); assert.deepEqual(r.fresh, ['房子']); r = B.add(r.list, [{ ...both, p: 'new' }]); assert.deepEqual([r.fresh, r.list.length, r.list[0].p], [[], 1, 'new']); r = B.add(r.list, [one]); assert.equal(r.list[0].p, 'new');
  const keep = [both, ...party([1])]; assert.deepEqual(B.tidy(JSON.parse(JSON.stringify([...keep, both, null, 1, { ...both, w: '没有' }, { ...both, g: 'x' }, { g: 'yard', w: '雪人', p: '0' }, { g: 'yard', w: '雪人', p: '??' }]))), keep); assert.deepEqual(B.tidy({}), []); assert.equal(B.drawn(both).length, art(0).length);
  assert.equal(B.TOTAL, W.GROUPS.length * 6); const pages = B.pages(keep); assert.deepEqual([pages.length, pages[0].n, pages[1].n], [W.GROUPS.length, 2, 0]);
});
test('画册：去画还缺的词，第一轮就抽到没收过的', () => {
  const r = G.rng(8), next = () => Math.floor(r() * 4294967296); for (const group of [0, 13, 15]) for (let lack = 0; lack < 6; lack++) {
    const g = W.GROUPS[group], list = g.words.filter((_, i) => i !== lack).map(w => ({ g: g.id, w: w.name, p: '0', s: 0 })), seed = B.seedFor(list, group, next, { head: 12, pace: 1 });
    const v = M.open(M.create({ mode: 'solo', seed, first: group, head: 12, avoid: [group, 1, 2] }), 0).view(0); assert.deepEqual([v.groupName, v.target], [g.name, lack]);
  }
});

/* ---- 第 17 轮：简笔画法、画册图、断网也能打开 ---- */
const L = require('../js/looks.js'), { FRESH } = require('./fresh.js'), I17 = require('../js/poster.js');
test('简笔画法：每个词都有，都画得出来；同组任意两词的画法，分差不低于 0.2', () => {
  assert.deepEqual(Object.keys(L.LOOKS).sort(), W.GROUPS.flatMap(g => g.words.map(w => w.name)).sort()); assert.equal(L.of(G.OWN), null);
  for (const g of W.GROUPS) {
    const looks = L.of(g.name), all = g.words.map((_, w) => [...A.book(g.name)[w], ...looks[w].map(A.features)]);
    looks.forEach((list, w) => { assert.ok(list.length); for (const ps of list) {
      assert.ok(ps.length >= 2 && ps.length <= S.MAX_PIECES); for (const p of ps) { assert.ok(S.SHAPES[p.shape] && p.size >= S.MIN_SIZE && p.size <= S.MAX_SIZE && p.size % S.SIZE_STEP === 0 && p.rot % 45 === 0, g.words[w].name); }
      const f = A.features(ps); all.forEach((other, i) => { if (i !== w) for (const q of other) assert.ok(Math.max(A.compare(f, q).score, A.compare(q, f).score) <= .8 + 1e-9, `${g.words[w].name} 和 ${g.words[i].name}`); });
    } });
  }
});
test('简笔画法：没用来补画法的对照画，乙有把握的远多于从前，没有认错的', () => {
  const count = (use, groups = W.GROUPS.slice(0, 16)) => { let sure = 0, wrong = 0; for (const g of groups) g.words.forEach((w, i) => { const [a, b] = A.rank(g.name, FRESH[w.name].map((p, k) => S.clamp({ id: k + 1, ...p })), use ? L.of(g.name) : undefined); if (a.word !== i) wrong++; else if (a.score >= .75 && a.score - b.score >= .2) sure++; }); return { sure, wrong }; };
  const before = count(false), after = count(true); assert.ok(before.sure < 45 && after.sure >= 90, JSON.stringify({ before, after })); assert.equal(after.wrong, 0); assert.equal(count(true, W.GROUPS).wrong, 0);
});
test('简笔画法：性子急的甲照题库画法出手，两样对不上就等；最后几秒才全用上', () => {
  const g = W.GROUPS.findIndex(x => x.id === 'tools'), glass = CASES.放大镜[1], view = (now, looks) => ({ phase: 'play', locked: false, seat: 1, target: 0, guesses: {}, now, limit: 45000, groupName: W.GROUPS[g].name, taught: null, looks, boards: [{ pieces: glass.map((p, i) => S.clamp({ id: i + 1, ...p })) }, { pieces: [] }, { pieces: [] }] }), looks = L.of(W.GROUPS[g].name);
  assert.deepEqual(A.decide(view(20000, looks), A.STYLES[1]), []); assert.deepEqual(A.decide(view(20000, null), A.STYLES[2]), []); assert.equal(A.decide(view(20000, looks), A.STYLES[2])[0].word, 2); const late = A.decide(view(40000, looks), A.STYLES[1])[0]; assert.deepEqual([late.word, late.why.sure], [2, true]);
});
test('简笔画法：早先的局和往日的题重放结果一点不变；新开的单人局才用，链接也带着', () => {
  const out = [], play = m => { m = { ...m }; delete m.look; for (let k = 0; k < M.total(m); k++) { const g = M.open(m, k), v = g.view(0); g.act(0, { type: 'start' }); CASES[v.words[v.target]][0].forEach((p, i) => g.act(0, { type: 'add', ...p }, 3000 * (i + 1))); g.advanceTo(99999); const r = g.view(0); assert.equal(r.looks, null); out.push([r.score.seats.map(s => s.total), r.reasons.map(x => [x.seat, x.to, x.word, x.t])]); } };
  const drew = [[9,13,12,14,7],[5,12,7,0,14],[0,8,9,11,10],[13,3,5,2,10],[15,11,4,5,8],[4,9,11,1,7],[0,6,11,8,15],[13,0,4,1,10],[7,5,0,10,1],[0,4,14,11,7],[15,11,12,5,4],[0,4,2,7,12]]; // 存档和链接里记的是抽到的词组，所以照当时抽到的来
  for (let s = 1; s <= 12; s++) play({ ...M.create({ mode: 'solo', seed: s * 7717, head: [0, 12, 21, 24, 33][s % 5], pace: s % 2 + 1, kit: s % 4 === 0 || undefined }), groups: drew[s - 1] }); for (const d of ['20261220', '20261230', '20261231', '20270101']) { assert.equal(M.daily(d).look, undefined); play(M.daily(d)); }
  assert.equal(require('crypto').createHash('sha1').update(JSON.stringify(out)).digest('hex'), 'a3618867584b99ce9bb0bff4c808ca2c9507a425', '这串是改动前的代码算出来的，不能跟着改');
  const daily = M.daily(M.LOOK_FROM); assert.equal(daily.look, 1); assert.equal(M.create({ mode: 'duo', seed: 1 }).look, undefined);
  for (const kit of [undefined, true]) { const m = M.create({ mode: 'solo', seed: 5, head: 12, kit }), old = { ...m }; delete old.look; for (const x of [m, old]) { const d = M.unpackDare(M.packDare(x, [0, 0, 0, 0, 0])), n = M.accept(d); assert.equal(d.error, ''); assert.deepEqual([n.look, n.kit, n.head], [x.look, kit, 12]); const g = M.open(n, 0); assert.equal(!!g.view(1).looks, !!x.look); n.rounds = [g.save()]; assert.ok(M.valid(wire(n))); assert.equal(M.valid({ ...n, look: 2 }), false); } assert.equal(M.redo(old).look, 1); }
  assert.equal(M.redo(M.daily('20261230')).look, undefined); const d = { ...daily }, g = M.open(d, 0); d.rounds = [g.save()]; assert.ok(M.valid(wire(d))); delete d.look; assert.equal(M.valid(d), false);
});
test('画册图：不写说明时每格矮一些，收满 120 幅也排得下', () => {
  const cells = Array(120).fill({}), a = I17.layout({ lines: [[]], cols: 6, cells, cap: 48 }), b = I17.layout({ lines: [[]], cols: 6, cells }); assert.ok(a.h < b.h && a.h < 4096, a.h); const z = a.at[119]; assert.ok(z.y + a.side + 48 < a.h && z.x + a.side <= a.w);
});
test('离线名单：和页面实际用到的文件一致，都在仓库里', () => {
  const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8'), src = read('sw.js'), listed = new Function(src.match(/const FILES = [^;]+;/)[0] + 'return FILES')();
  const used = [...read('index.html').matchAll(/(?:src|href)="([^"]+)"/g)].map(m => m[1]), icons = JSON.parse(read('manifest.webmanifest')).icons.map(i => i.src); assert.deepEqual([...listed].sort(), [...new Set(['./', ...used, ...icons])].sort()); listed.filter(f => f !== './').forEach(f => assert.ok(fs.existsSync(path.join(root, f)), f));
});

/* ---- 第 18 轮：画谜、备份与搬家 ---- */
const Q = require('../js/riddle.js'), P18 = require('../js/backup.js'), Y18 = require('../js/diary.js');
test('画谜：每个词的链接都能原样读回；坏链接、空画、没见过的词组都不收', () => {
  const codes = new Set(); W.GROUPS.forEach((g, i) => g.words.forEach((w, k) => { const ps = A.toPieces(w.protos[0]), h = Q.pack([{ group: i, word: k, pieces: ps }]), u = Q.unpack(h), r = u.list[0]; assert.deepEqual([u.error, u.list.length], ['', 1]); assert.deepEqual([r.group, r.answer, r.words[k]], [i, k, w.name]); assert.equal(M.packPics([r.pieces]), M.packPics([ps])); codes.add((+h.split('.')[2] - k + 6) % 6); assert.equal(M.unpackDare(h), null); assert.equal(M.unpackBank(h), null); }));
  assert.ok(codes.size > 3, '答案不能直接写在链接里'); const ok = Q.pack([{ group: 0, word: 1, pieces: A.toPieces(W.GROUPS[0].words[1].protos[0]) }]);
  for (const bad of ['#g=', '#g=1', '#g=1.yard.0.0', '#g=1.yard.6.' + ok.split('.')[3], '#g=1.yard.0.??', ok + '.x', ok.slice(0, -1), ok + '_0']) assert.equal(Q.unpack(bad).error, '链接不完整', bad);
  assert.match(Q.unpack(ok.replace('#g=1', '#g=9')).error, /版本不同/); assert.match(Q.unpack(ok.replace('yard', 'moon')).error, /新出的词组/); assert.equal(Q.unpack('#c=1'), null);
});
test('画谜：先看一件，猜错多露一件；第三次猜错揭晓；没揭晓前视图里没有答案和没露的画', () => {
  const r = Q.unpack(Q.pack([{ group: 0, word: 2, pieces: A.toPieces(W.GROUPS[0].words[2].protos[0]) }])).list[0], n = r.pieces.length, g = Q.create(r); assert.deepEqual([g.view().pieces.length, g.view().all, g.view().answer], [1, n, null]);
  assert.equal(g.guess(0).hit, false); assert.equal(g.view().pieces.length, 2); assert.equal(g.guess(0).ok, false); for (const w of [6, -1, .5, null]) assert.equal(g.guess(w).ok, false); assert.equal(g.view().left, 2); while (g.more()); assert.equal(g.view().seen, n); assert.equal(g.guess(2).hit, true); assert.equal(g.guess(1).ok, false); assert.deepEqual([g.view().done, g.view().hit, g.view().answer, g.view().seen], [true, true, 2, n]);
  const b = Q.create(r); [0, 1, 3].forEach(w => b.guess(w)); assert.deepEqual([b.view().done, b.view().hit, b.view().seen, b.view().pieces.length], [true, false, 3, n]); assert.equal(b.more(), false);
});
test('备份：原样带走、只增不减、坏的丢开；同一份合两次没有新东西', () => {
  const pic = (i, k = 0) => M.packPics([A.toPieces(W.GROUPS[0].words[i].protos[k])]), at = (i, s, k) => ({ g: 'yard', w: W.GROUPS[0].words[i].name, p: pic(i, k), s }), lesson = (i, k) => ({ g: 'yard', w: W.GROUPS[0].words[i].name, p: pic(i, k) });
  const day = key => { const m = M.daily(key), g = M.open(m, 0); g.act(0, { type: 'start' }); g.advanceTo(45000); m.rounds = [g.save()]; return m; }, d1 = day('20261230'), d2 = day('20261231'), s1 = M.standings(d1).totals[0], s2 = M.standings(d2).totals[0];
  const mine = { album: [at(0, 1), at(1, 0)], daily: { days: { 20261229: 1 }, late: { 20261230: 5 }, games: {} }, best: { '0x1': { score: 4, seed: 1 }, '12x1': { score: 8, seed: 2 } }, book: [lesson(3, 0), lesson(3, 1)], bank: '', names: ['', ''], match: null };
  const more = { album: [at(0, 0, 1), at(1, 1, 1), at(2, 0)], daily: { days: { 20261229: 3, 20261230: s1, 20261231: s2 }, late: {}, games: { 20261230: d1, 20261231: d2 } }, best: { '0x1': { score: 6, seed: 3 }, '12x1': { score: 7, seed: 4 }, '21x2k': { score: -3, seed: 5 } }, book: [lesson(3, 0), lesson(4, 0)], bank: '一 二', names: ['小明'], match: d2 };
  const r = P18.read('看这个 ' + P18.pack(more, '20261231') + ' 完'); assert.deepEqual([r.error, r.day], ['', '20261231']); assert.deepEqual(r.data, P18.clean(more));
  const { data, news } = P18.merge(mine, r.data); assert.deepEqual(data.album, [at(0, 1), at(1, 1, 1), at(2, 0)]); assert.deepEqual(data.daily.days, { 20261229: 1, 20261230: s1, 20261231: s2 }); assert.deepEqual(data.daily.late, {}); assert.ok(Y18.gameOf(data.daily, '20261230'));
  assert.deepEqual([data.best['0x1'].score, data.best['12x1'].score, data.best['21x2k'].score], [6, 8, -3]); assert.deepEqual(data.book, [lesson(4, 0), lesson(3, 0), lesson(3, 1)]); assert.deepEqual([data.bank, data.names[0]], ['一 二', '小明']); assert.ok(data.match);
  assert.deepEqual(news, { album: 1, better: 1, best: 2, book: 1, days: 2, games: 2, bank: 1, names: 1, match: 1, dash: 0, dashtwin: 0, golf: 0, golfhard: 0, morph: 0, stroke: 0, mates: 0, crowds: 0, tales: 0, pair: 0, desks: 0, deskart: 0, touches: 0 }); assert.equal(P18.tell(news).length, 8); assert.deepEqual(P18.tell(P18.merge(data, more).news), []); assert.deepEqual(P18.merge(data, more).data, data);
  const brief = P18.read(P18.pack(more, '20261231', true)).data; assert.deepEqual(brief.daily.games, {}); const later = P18.merge(P18.merge(mine, brief).data, more); assert.ok(Y18.gameOf(later.data.daily, '20261231'), '先合文字版，再合文件能补回画'); assert.match(P18.tell(later.news).join(), /补回 2 天的画/);
  const kept = P18.merge(data, { ...more, bank: '别的', names: ['小红'], match: d1 }).data; assert.deepEqual([kept.bank, kept.names[0], kept.match.daily], ['一 二', '小明', '20261231']);
  for (const [t, why] of [['', /不是/], ['{"a":1}', /不是/], ['null', /不是/], [P18.pack(more, '20261231').slice(0, -9), /不完整/], ['{"app":"quhua","v":9}', /版本/]]) assert.match(P18.read(t).error, why, t);
  const junk = P18.read(JSON.stringify({ app: 'quhua', v: 1, day: '<b>', album: [{ g: 'yard', w: '<img>', p: pic(0) }], daily: { days: { x: 1, 20261230: '9' } }, best: { '0x1': { score: 999 }, '<b>': { score: 1 }, '5x1': { score: 1 } }, book: 3, bank: {}, names: [{}, 'a b c d e'], match: { v: 2 } })); assert.deepEqual(junk, { data: { album: [], daily: { days: {}, late: {}, games: {} }, best: {}, book: [], bank: '', names: ['', 'abcd'], match: null, dash: null, dashtwin: null, golf: null, golfhard: null, morph: null, stroke: {}, mates: [], crowds: [], tales: [], pair: [], desks: [], touches: [] }, day: '', error: '' });
});

/* ---- 第 19 轮：一条链接几幅画谜、接着猜 ---- */
const piece19 = (group, word) => ({ group, word, pieces: A.toPieces(W.GROUPS[group].words[word].protos[0]) });
test('画谜：几幅装进一条链接能原样读回；第 18 轮发出的单幅旧链接照样能开；超过五幅、缺一段的不收', () => {
  const all = [[0, 1], [3, 5], [0, 1], [15, 0], [7, 2]].map(([g, w]) => piece19(g, w));
  for (const n of [2, 3, 5]) { const h = Q.pack(all.slice(0, n)), u = Q.unpack(h); assert.match(h, /^#g=2\./); assert.equal(u.error, ''); assert.deepEqual(u.list.map(r => [r.group, r.answer]), all.slice(0, n).map(r => [r.group, r.word])); assert.deepEqual(u.list.map(r => M.packPics([r.pieces])), all.slice(0, n).map(r => M.packPics([r.pieces]))); }
  const two = Q.pack(all.slice(0, 2)), one = Q.pack(all.slice(0, 1));
  for (const bad of [Q.pack([...all, all[0]]), two.slice(0, two.lastIndexOf('.')), two + '.yard', two.replace('#g=2', '#g=1'), one.replace('#g=1', '#g=2'), two.slice(0, -1)]) assert.equal(Q.unpack(bad).error, '链接不完整', bad);
  const old = '#g=1.desk.3.01o1w8011o1m2211y1w2040q0o4742m0o4110w322312g3221', u = Q.unpack(old); assert.equal(u.error, ''); assert.deepEqual([u.list[0].group, u.list[0].answer], [4, 3]);
  assert.ok(Q.pack(all).length < 400, '链接不能太长');
});
test('画谜：照留下的步子能接着猜，结果一样；乱写的步子不会出错', () => {
  const list = Q.unpack(Q.pack([piece19(0, 2), piece19(1, 4)])).list, a = Q.resume(list, []); a[0].more(); a[0].guess(0); a[0].guess(0); a[0].guess(2); a[1].guess(5);
  const logs = a.map(g => g.log()); assert.deepEqual(logs, ['m02', '5']); assert.deepEqual(Q.resume(list, logs).map(g => g.view()), a.map(g => g.view())); assert.deepEqual(Q.resume(list, logs).map(g => g.log()), logs);
  for (const bad of [null, 'm', [null, 7], ['zz9x-', 'm'.repeat(999)]]) { const g = Q.resume(list, bad); assert.equal(g.length, 2); assert.equal(g[0].view().done, false); assert.ok(g[1].view().seen <= g[1].view().all); }
});
test('画谜：准备发的画，坏的和重复的丢开，最多五幅', () => {
  const x = (g, w, m) => ({ g: W.GROUPS[g].id, w: W.GROUPS[g].words[w].name, p: M.packPics([piece19(g, w).pieces]), m }), ok = [x(0, 0, 1), x(0, 1), x(1, 0), x(1, 1), x(2, 0), x(2, 1)];
  assert.deepEqual(Q.tidy([null, 3, { g: 'yard' }, { ...ok[0], p: '0' }, { ...ok[0], w: '没有' }, ok[0], { ...ok[0], m: 0 }, ok[1]]), [ok[0], { ...ok[1], m: 0 }]); assert.equal(Q.tidy(ok).length, Q.MAX); assert.deepEqual(Q.tidy('x'), []);
  const o = Q.open(ok[3]); assert.deepEqual([o.group, o.word, M.packPics([o.pieces])], [1, 1, ok[3].p]);
});

/* 第 19 轮 */
const H19 = require('../js/spark.js'), D19 = require('../js/duo.js');
test('复制和对齐：复制点和控制点分得开；复制品在画板内、不压在一模一样的上面；拖近了贴齐，远了不动', () => {
  for (const shape of S.SHAPE_IDS) for (const size of [1, 2, 3.5, 5]) for (let rot = 0; rot < 360; rot += 45) for (const x of [0, 1.5, 3, 6]) for (const y of [0, 3, 6]) {
    const p = S.clamp({ id: 1, shape, x, y, size, rot: shape === 'circle' ? 0 : rot }), g = S.grip(p), c = S.copyAt(p), all = [p];
    assert.ok(Math.hypot(g.x - c.x, g.y - c.y) >= 1, `两点太近 ${JSON.stringify(p)}`); assert.ok([c.x, c.y].every(v => v >= .25 && v <= 5.75));
    for (let i = 0; i < 2; i++) { const q = S.clamp({ ...p, id: i + 2, ...S.beside(p, all) }), b = S.bbox(q); assert.ok(b.x0 > -1e-3 && b.y0 > -1e-3 && b.x1 < 6.001 && b.y1 < 6.001); assert.ok(size === 5 || !all.some(o => o.x === q.x && o.y === q.y), '压住了 ' + JSON.stringify([p, q])); all.push(q); }
  }
  const wall = S.clamp({ id: 1, shape: 'rect', x: 2, y: 4.5, size: 3, rot: 0 }), roof = { id: 2, shape: 'tri', x: 2.15, y: 2.7, size: 2, rot: 0 }, a = S.align(roof, [wall]);
  assert.equal(a.x, 2); assert.ok(Math.abs(S.bbox({ ...roof, ...a }).y1 - S.bbox(wall).y0) < 1e-3, '屋顶底边贴上墙顶'); assert.equal(a.guides.length, 2);
  const far = S.align({ id: 2, shape: 'circle', x: 4.6, y: 1.1, size: 1, rot: 0 }, [wall]); assert.deepEqual(far, { x: 4.6, y: 1.1, guides: [] });
});
test('不许旋转：转、拖控制点转、放斜的都不收；改大小照常；只用圆的局只收圆', () => {
  const g = G.createGame({ seed: 1, alone: true, still: true }); g.act(0, { type: 'start' }); g.advanceTo(0);
  const { id } = g.act(0, { type: 'add', shape: 'line', x: 3, y: 3 }); for (const a of [{ type: 'rotate', id }, { type: 'adjust', id, size: 2, rot: 90 }, { type: 'add', shape: 'line', x: 3, y: 3, rot: 45 }]) assert.match(g.act(0, a).reason, /不许旋转/);
  assert.ok(g.act(0, { type: 'adjust', id, size: 3, rot: 0 }).ok); assert.equal(g.view(0).still, true); assert.equal(S.kitName(['circle']), '圆');
});
test('极限两件、每轮一变：五轮正好五种限制，存档、挑战链接、聚会都带着；乱写的不收', () => {
  const lean = M.create({ mode: 'duo', seed: 4, cap: 2 }); lean.rounds = [M.open(lean, 0).save()]; assert.ok(M.valid(wire(lean))); assert.equal(M.unpackDare(M.packDare(lean, [0, 1, 2, 1, 0])).cap, 2);
  for (const seed of [1, 77, 4000000000]) {
    const m = M.create({ mode: 'duo', seed, mix: true }), kinds = [0, 1, 2, 3, 4].map(k => { const v = M.open(m, k).view(0); return v.still ? '不转' : v.kit ? v.kit.length === 1 ? '圆' : '两种' : v.cap; });
    assert.deepEqual(kinds.map(String).sort(), ['2', '3', '不转', '两种', '圆'].sort()); m.rounds = [M.open(m, 0).save()]; assert.ok(M.valid(wire(m)));
    const d = M.unpackDare(M.packDare(m, [0, 1, 2, 1, 0])), n = M.accept(d); assert.equal(d.error, ''); assert.equal(n.mix, true); for (let k = 0; k < 5; k++) assert.deepEqual(M.optsOf(n, k), M.optsOf(m, k)); assert.equal(M.redo({ ...m, rival: [1, 1, 1, 1, 1] }).mix, true);
    for (const bad of [{ kit: true }, { cap: 3 }, { mix: 1 }]) assert.equal(M.valid({ ...m, ...bad }), false);
  }
  const s = M.create({ mode: 'solo', seed: 1 }); s.rounds = [M.open(s, 0).save()]; assert.equal(M.valid({ ...s, mix: true }), false);
  const p = M.create({ mode: 'party', seed: 5, mix: true, names: ['一', '二', '三'], laps: 2, bank: W.ODD.slice() }); assert.equal(M.open(p, 0).view().groupName, '神奇组合'); assert.ok([0, 1, 2, 3, 4].some(k => M.open(p, k).view().still)); p.rounds = [M.open(p, 0).save()]; assert.ok(M.valid(wire(p)));
  assert.equal(M.parseBank(W.ODD.join(' ')).error, ''); assert.equal(new Set([...W.ODD, ...W.WILD]).size, W.ODD.length + W.WILD.length); assert.equal(M.packName(W.WILD.slice()), '脑洞词');
});
/* 打一轮双人：draws 为两席各自的画，right 为两席猜没猜中，step 为看到第几步。 */
function duo19(round, draws, right, step, extra) {
  const o = { seed: 9 + round, group: 0, round, ...extra }, d = D19.createDuo(o), own = [];
  while (d.turn().stage === 'draw') { const { seat } = d.turn(), r = d.recorder(seat); own[seat] = r.view(0).target; r.act(0, { type: 'start' }); draws[seat].forEach((p, i) => r.act(0, { type: 'add', ...p }, 100 + i * 100)); r.act(0, { type: 'finish' }, 5000); }
  while (d.turn().stage === 'guess') { const { seat } = d.turn(), n = draws[1 - seat].length; assert.ok(d.guess(seat, right[seat] ? own[1 - seat] : [0, 1, 2, 3, 4, 5].find(w => !own.includes(w)), Math.min(step, n)).ok); }
  return { o, d, v: d.view(0) };
}
test('默契徽章：没过半是秒懂，两件以内是最简，机器看不懂而搭档猜中是灵魂画手；猜错没有；连中跨轮数', () => {
  const dots = n => Array.from({ length: n }, (_, i) => ({ shape: 'arc', x: i % 2 ? .5 : 5.5, y: .5 + i, size: 1, rot: 90 }));
  const a = duo19(0, [dots(4), dots(2)], [true, true], 2).v; assert.deepEqual(H19.badges(a, 1), ['quick', 'soul']); assert.deepEqual(H19.badges(a, 0), ['lean'], '两件看到第二步，已过半');
  const b = duo19(1, [dots(4), dots(4)], [false, true], 3).v; assert.deepEqual(H19.badges(b, 0), []); assert.deepEqual(H19.badges(b, 1), ['soul']);
  const c = duo19(0, [dots(2), dots(1)], [true, true], 9, { cap: 2 }).v; assert.deepEqual([H19.badges(c, 1), H19.badges(c, 0)], [[], ['lean']], '只许两件的局，一件才算最简');
  const house = A.toPieces(W.GROUPS[0].words[a.answers[0]].protos[0]); assert.deepEqual(H19.badges(duo19(0, [house, dots(3)], [false, true], 9).v, 1), [], '画得像的不算灵魂画手');
  assert.deepEqual(H19.chain([a, a]), { now: 4, best: 4 }); assert.deepEqual(H19.chain([a, b]), { now: 1, best: 2 }, '第二轮先由玩家一猜，猜错就断了'); assert.deepEqual(H19.tally([a, b]).map(x => [x.id, x.n]), [['quick', 1], ['lean', 1], ['soul', 2]]);
});
test('秒懂不能靠刷新：回放看到过第几步，存档带着，退回去猜也按看到过的算', () => {
  const o = { seed: 3, group: 0 }, d = D19.createDuo(o); while (d.turn().stage === 'draw') { const r = d.recorder(d.turn().seat); r.act(0, { type: 'start' }); for (const x of [1, 2, 3, 5]) r.act(0, { type: 'add', shape: 'circle', x, y: 2 }, x * 100); r.act(0, { type: 'finish' }, 900); }
  const { seat } = d.turn(); assert.equal(d.seen(1 - seat, 2), false); assert.equal(d.seen(seat, 9), false); assert.equal(d.seen(seat, 4), true); assert.equal(d.seen(seat, 2), false); assert.equal(d.view(1 - seat).peeked, null);
  const e = D19.createDuo({ ...o, saved: wire(d.save()) }); assert.equal(e.view(seat).peeked, 4); e.guess(seat, [0, 1, 2, 3, 4, 5].find(w => w !== e.view(seat).target), 1); assert.equal(e.save().steps[seat], 4); assert.ok(D19.createDuo({ ...o, saved: wire(e.save()) }));
});
test('甲和乙的话：猜中、猜错、没猜、白纸各说各的，同一局面说的一样', () => {
  const g = G.createGame({ seed: 7, group: 0 }); g.act(0, { type: 'start' }); g.advanceTo(G.LIMIT); const t = H19.talk(g.view(0)); assert.deepEqual(t.map(x => [x.seat, x.mood]), [[1, 'calm'], [2, 'calm']]); assert.deepEqual(t, H19.talk(g.view(0)));
  const h = G.createGame({ seed: 7, group: 0 }); h.act(0, { type: 'start' }); h.advanceTo(0); for (const p of A.toPieces(W.GROUPS[0].words[h.view(0).target].protos[0])) h.act(0, { type: 'add', shape: p.shape, x: p.x, y: p.y, size: p.size, rot: p.rot }, 1000); h.advanceTo(G.LIMIT); assert.deepEqual(H19.talk(h.view(0)).map(x => x.mood), ['good', 'good']);
});

/* ---- 第 20 轮：看图连猜、画册收藏和之最 ---- */
const X20 = require('../js/dash.js');
test('看图连猜：同种子的题一样；九十六题不重复，不连出同一组；越往后越快；画都在画板内，机器也认得', () => {
  for (const seed of [0, 1, 77, 4294967295]) {
    const qs = Array.from({ length: 200 }, (_, k) => X20.ask(seed, k)), name = q => q.words[q.answer]; assert.deepEqual(X20.ask(seed, 50), qs[50]);
    assert.equal(new Set(qs.slice(0, 96).map(name)).size, 96); qs.forEach((q, i) => {
      if (i) { assert.notEqual(q.group, qs[i - 1].group); assert.ok(q.gap <= qs[i - 1].gap); } assert.ok(q.pieces.length >= 2 && q.limit >= 3000 && q.words.length === 6);
      for (const p of q.pieces) { const b = S.bbox(p); assert.ok(b.x0 >= -.01 && b.x1 <= 6.01 && b.y0 >= -.01 && b.y1 <= 6.01); }
      const [a] = A.rank(q.groupName, q.pieces, L.of(q.groupName)); assert.equal(a.word, q.answer); assert.ok(a.score > .85, name(q) + a.score);
    });
    assert.ok(qs.slice(0, 8).every(q => q.pieces.length >= 3), '开头不出简笔');
  }
  // 发布时的样子：改了出题算法，旧链接就会对不上，要把版本加一
  assert.deepEqual([0, 1, 9, 20, 40].map(k => { const q = X20.ask(12345, k, 1); return q.words[q.answer] + q.pieces.length; }), ['风筝5', '蜗牛4', '樱桃4', '小猫3', '苹果4']);
});
test('看图连猜：没看全猜中两分，看全一分；三次错或超时就结束；到时限的那一刻不算数', () => {
  const g = X20.create(5), q = k => X20.ask(5, k); assert.equal(g.view(0).pieces.length, 1); assert.equal(g.view(q(0).gap).pieces.length, 2); assert.equal(g.view(0).told, null); assert.ok(!('answer' in g.view(0)));
  assert.deepEqual([g.guess(9, 0), g.guess(null, 0), g.next()], [null, null, false]); assert.equal(g.guess(q(0).answer, 100).gain, 2); assert.equal(g.view(0).pieces.length, q(0).pieces.length, '答完看全图'); assert.equal(g.guess(0, 200), null); assert.ok(g.next());
  assert.equal(g.guess(q(1).answer, q(1).limit - 1).gain, 1); g.next(); assert.equal(g.guess(q(2).answer, q(2).limit), null); assert.equal(g.tick(q(2).limit - 1), null); assert.equal(g.tick(q(2).limit).hit, false); assert.deepEqual([g.view(0).lives, g.view(0).chain, g.view(0).top, g.view(0).score], [2, 0, 2, 3]); g.next();
  for (const k of [3, 4]) { assert.equal(g.guess((q(k).answer + 1) % 6, 9).hit, false); assert.equal(g.view(0).over, k === 4); assert.equal(g.next(), k === 3); }
  assert.deepEqual(g.view(0).missed.map(m => m.said === null), [true, false, false]); assert.equal(g.view(0).hits, 2);
});
test('看图连猜：链接原样读回，坏的不收；最好成绩能随备份搬走，取高的', () => {
  for (const [s, n] of [[0, 0], [4294967295, 88]]) { assert.deepEqual(X20.unpack(X20.pack(s, n)), { seed: s, version: 2, score: n, error: '' }); assert.deepEqual(X20.unpack(X20.pack(s, n, 1)), { seed: s, version: 1, score: n, error: '' }); }
  assert.equal(X20.unpack('#g=1'), null); for (const h of ['#s=', '#s=1.a', '#s=1.zzzzzzz.3', '#s=1.A.3', '#s=1.a.-3', '#s=1.a.3.4']) assert.match(X20.unpack(h).error, /不完整/); assert.match(X20.unpack('#s=4.a.3').error, /版本/);
  for (const b of [null, {}, { score: 3 }, { score: 3, hits: 9 }, { score: '9', hits: 5 }]) assert.equal(X20.tidy(b), null);
  const of = (score, hits) => ({ dash: { score, hits } }), m = (a, b) => { const r = P18.merge(a, P18.read(P18.pack(b, '20261231')).data); return [r.data.dash && r.data.dash.score, r.news.dash]; };
  assert.deepEqual([m({}, of(9, 5)), m(of(9, 5), of(12, 6)), m(of(12, 6), of(9, 5)), m(of(9, 5), {}), m({}, {})], [[9, 1], [12, 1], [12, 0], [9, 0], [null, 0]]);
});
test('画册：收藏了的不会被换掉，记下多快被认出，之最不重复', () => {
  const pic = (w, k = 0) => M.packPics([A.toPieces(W.GROUPS[0].words[w].protos[k])]), at = (w, o) => ({ g: 'yard', w: W.GROUPS[0].words[w].name, p: pic(w), s: 1, ...o }), one = at(0);
  const pinned = B.pin([one, at(1)], one); assert.deepEqual(pinned, [{ ...one, f: 1 }, at(1)]); assert.deepEqual(B.pin(pinned, one)[0], one); assert.equal(B.add(pinned, [at(0, { p: pic(0, 1) })]).list[0].p, pic(0)); assert.deepEqual(B.tidy(pinned), pinned); assert.deepEqual(B.tidy([at(0, { q: 400, f: 0 })]), [one]);
  assert.deepEqual(P18.merge({ album: [at(0, { s: 0, f: 1 })] }, { album: [at(0, { p: pic(0, 1) })] }).data.album, [at(0, { s: 0, f: 1 })]);
  const art = [0, 1, 2].map(w => ({ pieces: A.toPieces(W.GROUPS[0].words[w].protos[0]) })), seat = items => ({ items }), hit = t => ({ kind: 'hit', to: 0, t });
  assert.equal(B.found('solo', { groupName: '院子内外', limit: 45000, answers: [0, 1, 2], boards: art, score: { seats: [seat([]), seat([hit(18000)]), seat([hit(9000)])] } })[0].q, 20);
  assert.equal(B.found('party', { groupName: '院子内外', limit: 45000, answer: 1, pieces: art[1].pieces, guesses: [{ word: 0, t: 1 }, { word: 1, t: 45000 / 2 }] })[0].q, 50);
  const duo = B.found('duo', { groupName: '院子内外', answers: [0, 1], boards: art.slice(0, 2).map(b => b.pieces), guesses: [1, 0], saw: [{ step: 3, of: 4 }, { step: null, of: 4 }] }); assert.deepEqual(duo.map(d => d.q), [undefined, 75]);
  const odd = M.packPics([[{ id: 1, shape: 'arc', x: 3, y: 3, size: 1, rot: 0 }, ...A.toPieces([['line', 1, 1, 1, 0], ['line', 5, 5, 1, 0], ['line', 1, 5, 1, 0]])].map((p, i) => ({ ...p, id: i + 1 }))]);
  assert.deepEqual(B.tops([at(0, { q: 30 }), at(1, { q: 10 }), at(2, { p: odd })]).map(t => [t.kind, t.b.w]), [['quick', '大树'], ['odd', '太阳']]); assert.deepEqual(B.tops([at(0, { q: 30 })]), []);
});

/* ---- 第 21 轮：省着画、连猜的练习 ---- */
const O21 = require('../js/golf.js'), Party21 = require('../js/party.js'), art21 = (h, k = 0) => A.toPieces(W.GROUPS[h.group].words[h.word].protos[k]);
test('省着画：同种子同题、五题不同组；题库每个词都有甲认得的参考画法，最多五件', () => {
  for (const seed of [0, 5, 4294967295]) { const hs = O21.holes(seed); assert.deepEqual(O21.holes(seed), hs); assert.equal(new Set(hs.map(h => h.group)).size, 5); }
  // 发布时的样子：改了出题算法，旧链接就会对不上，要把版本加一
  assert.deepEqual(O21.holes(12345).map(h => h.group * 10 + h.word), [5, 41, 105, 74, 133]);
  W.GROUPS.slice(0, 16).forEach((g, group) => g.words.forEach((w, word) => { const ps = O21.thrifty(group, word); assert.ok(ps.length >= 2 && ps.length <= 5, w.name + ps.length); assert.ok(O21.passed(O21.judge(group, word, ps)), w.name); }));
});
test('省着画：没画、没改都不算一次；没认出来多记一件；过关和跳过各记各的，最多十件', () => {
  const s = O21.create(5, false), hs = O21.holes(5), wrong = h => art21({ ...h, word: (h.word + 1) % 6 });
  assert.equal(O21.show(s, []).ok, false); let r = O21.show(s, wrong(hs[0])); assert.deepEqual([r.ok, r.hit, s.miss, s.done.length], [true, false, 1, 0]); assert.match(O21.show(s, wrong(hs[0])).reason, /一样/); assert.equal(s.miss, 1);
  r = O21.show(s, art21(hs[0])); assert.equal(r.hit, true); assert.deepEqual([s.done[0].n, s.done[0].miss, s.miss, s.p], [art21(hs[0]).length, 1, 0, '0']); assert.equal(O21.costOf(s.done[0]), art21(hs[0]).length + 1);
  O21.skip(s, []); assert.equal(O21.costOf(s.done[1]), 10); assert.equal(O21.costOf({ n: 6, miss: 7, ok: 1 }), 10);
  for (const h of hs.slice(2)) { assert.equal(O21.show(s, O21.thrifty(h.group, h.word)).hit, true); } assert.ok(O21.over(s)); assert.equal(O21.show(s, art21(hs[0])).ok, false); assert.equal(O21.skip(s, []), false);
  assert.equal(O21.total(s.done), art21(hs[0]).length + 11 + hs.slice(2).reduce((n, h) => n + O21.thrifty(h.group, h.word).length, 0));
  const u = O21.unpack(O21.pack(s)); assert.deepEqual([u.error, u.seed, u.total, u.done.map(d => d.ok)], ['', 5, O21.total(s.done), [1, 0, 1, 1, 1]]); assert.deepEqual(u.pics.map(p => M.packPics([p])), s.done.map(d => d.p));
  for (const other of [M.unpackDare, M.unpackBank, X20.unpack, Q.unpack]) assert.equal(other(O21.pack(s)), null); assert.equal(O21.unpack('#s=1'), null);
  for (const bad of ['#m=', '#m=1.5', O21.pack(s).slice(0, -1), O21.pack(s) + '_0', O21.pack(s).replace(/\.1x/, '.11'), '#m=1.5.00000.0_0_0_0_0']) assert.match(O21.unpack(bad).error, /不完整/, bad); assert.match(O21.unpack(O21.pack(s).replace('#m=1', '#m=3')).error, /版本/);
});
test('省着画：进度能原样读回，坏的不要；最好成绩越小越好，能随备份搬走', () => {
  const s = O21.create(5, true), h = O21.holes(5)[0]; O21.show(s, art21(h)); s.p = M.packPics([art21(h)]); assert.deepEqual(O21.tidy(JSON.parse(JSON.stringify(s))), s); assert.equal(O21.tidy({ ...s, foe: '#m=x' }).foe, ''); assert.equal(O21.tidy({ ...s, foe: 'http://x' }).foe, '');
  for (const bad of [null, {}, { ...s, seed: -1 }, { ...s, p: '?' }, { ...s, miss: 'a' }, { ...s, done: Array(6).fill(s.done[0]) }, { ...s, done: [{ ...s.done[0], n: 1 }] }, { ...s, done: [{ n: 0, miss: 0, p: '0', ok: 1 }] }]) assert.equal(O21.tidy(bad), null);
  assert.deepEqual([null, NaN, 4, 5.5, 51, 12].map(O21.best), [null, null, null, null, null, 12]); assert.deepEqual([12, 14, 16, 26, 40].map(n => O21.rank(n, 14)), ['一笔千金', '惜墨如金', '会过日子', '有点铺张', '挥金如土']);
  const m = (a, b) => { const r = P18.merge({ golf: a }, P18.read(P18.pack({ golf: b }, '20261231')).data); return [r.data.golf, r.news.golf]; }; assert.deepEqual([m(null, 14), m(14, 12), m(12, 14), m(14, null), m(null, 3)], [[14, 1], [12, 1], [12, 0], [14, 0], [null, 0]]);
});
test('省着画：两人轮流，删掉最后一件又轮到放它的人', () => {
  const g = G.createGame({ seed: 1, group: 0, targets: [0], alone: true }), turn = () => Party21.creditsOf(g, [0, 1]).turn, add = x => g.act(0, { type: 'add', shape: 'circle', x, y: 2 }, 0); g.act(0, { type: 'start' }); g.advanceTo(0);
  assert.equal(turn(), 0); add(1); assert.equal(turn(), 1); g.act(0, { type: 'move', id: 1, x: 2, y: 3 }, 0); assert.equal(turn(), 1); add(3); assert.equal(turn(), 0); g.act(0, { type: 'undo' }, 0); assert.equal(turn(), 1);
});
test('看图连猜的练习：不限时、不丢心，看满十二幅结束；题目和限时的一样', () => {
  const g = X20.create(5, true), q = k => X20.ask(5, k); assert.equal(g.tick(1e9), null); assert.equal(g.view(1e9).left, 1); assert.equal(g.guess(q(0).answer, 1e9).gain, 1);
  for (let k = 1; k < X20.CALM; k++) { assert.ok(g.next()); assert.deepEqual(g.view(0).words, q(k).words); g.guess((q(k).answer + 1) % 6, 9); assert.equal(g.view(0).lives, 3); assert.equal(g.view(0).over, k === X20.CALM - 1); }
  assert.equal(g.next(), false); assert.equal(g.view(0).missed.length, 11);
});

/* ---- 第 22 轮：四组新词、省着画的挑剔档、连猜用上新词 ---- */
test('省着画的挑剔档：两个都认出来才过；题目自成一套，能抽到新词；没有一件就能过的词', () => {
  assert.deepEqual(O21.holes(12345, 1).map(h => h.group * 10 + h.word), [3, 171, 183, 10, 90]);
  const late = new Set(); for (let s = 0; s < 60; s++) { const hs = O21.holes(s, 1); assert.equal(new Set(hs.map(h => h.group)).size, 5); hs.forEach(h => late.add(h.group)); } assert.equal(late.size, 20);
  W.GROUPS.slice(0, 20).forEach((g, group) => g.words.forEach((w, word) => { const ps = O21.thrifty(group, word, 1); assert.ok(ps.length >= 2 && ps.length <= 5, w.name); assert.ok(O21.passed(O21.judge(group, word, ps), 1), w.name); ps.forEach(p => assert.equal(O21.passed(O21.judge(group, word, [p]), 1), false, w.name + '一件就过了')); }));
  // 找一幅甲认得、乙拿不准的：平常过关，挑剔要多记一件
  let seed = 0, half = null; for (; !half; seed++) { const h = O21.holes(seed, 1)[0], all = O21.thrifty(h.group, h.word, 1); half = all.map((_, i) => all.filter((__, j) => j !== i)).find(ps => { const j = O21.judge(h.group, h.word, ps); return ps.length && j[0].hit && !j[1].hit; }); if (half) break; }
  const h = O21.holes(seed, 1)[0], s = O21.create(seed, false, '', 1), r = O21.show(s, half); assert.deepEqual([r.ok, r.hit, r.says.map(x => x.hit), s.miss], [true, false, [true, false], 1]); assert.equal(O21.passed(r.says), true);
  assert.equal(O21.show(s, O21.thrifty(h.group, h.word, 1)).hit, true); while (!O21.over(s)) O21.skip(s, []);
  const link = O21.pack(s), u = O21.unpack(link); assert.match(link, /^#m=2\./); assert.deepEqual([u.error, u.tough, u.total], ['', 1, O21.total(s.done)]);
  assert.equal(O21.tidy({ ...s, foe: link }).foe, link); assert.equal(O21.tidy({ ...s, tough: 0, foe: link }).foe, '', '两档不能混着比'); const { tough, ...old } = O21.create(3, true); assert.equal(O21.tidy(old).tough, 0, '上一版存下的进度算平常档');
  const d = P18.merge({ golf: 14, golfhard: 15 }, P18.read(P18.pack({ golf: 16, golfhard: 13 }, '20261231')).data); assert.deepEqual([d.data.golf, d.data.golfhard, P18.tell(d.news)], [14, 13, ['省着画挑剔档的最好成绩']]);
});
test('看图连猜：新开的会抽到新词，旧链接的题不变', () => {
  const groups = v => new Set(Array.from({ length: 40 }, (_, k) => X20.ask(7, k, v).group)); assert.equal(groups(1).size, 16); assert.equal(groups(2).size, 20); assert.equal(X20.create(7).version, 2); assert.deepEqual(X20.create(7, false, 1).view(0).words, X20.ask(7, 0, 1).words);
});
test('加词组后，已有词组的次序和内容不变', () => {
  assert.deepEqual(W.GROUPS.slice(12, 20).map(g => g.id), ['zoo', 'tools', 'feast', 'street', 'cook', 'beach', 'snack', 'gear']);
  assert.equal(require('crypto').createHash('sha1').update(JSON.stringify([W.GROUPS.slice(0, 16), W.GROUPS.slice(0, 16).map(g => g.words.map(w => L.LOOKS[w.name]))])).digest('hex'), '1f79c8709e845c6f3da3185d0389a8b66cdb5ff6', '这串是加词前算出来的，不能跟着改');
});

/* ---- 第 23 轮：双人的名字、默契册、还记得吗 ---- */
const E23 = require('../js/pact.js');
/* 打完一局双人：第 k 轮每幅画 k 加席位加一件，miss 里的那几幅猜错。 */
const pairGame = (o = {}, miss = [3, 8]) => {
  const m = M.create({ mode: 'duo', seed: 77, ...o });
  for (let k = 0; k < 5; k++) {
    const g = M.open(m, k), own = [];
    while (g.turn().stage === 'draw') { const { seat } = g.turn(), r = g.recorder(seat); own[seat] = r.view(0).target; r.act(0, { type: 'start' }); for (let i = 0; i <= k + seat; i++) assert.ok(r.act(0, { type: 'add', shape: S.SHAPE_IDS[i % 5], x: 1 + i % 4, y: 2 + seat }, 500 + i).ok); r.act(0, { type: 'finish' }, 900); }
    while (g.turn().stage === 'guess') { const { seat } = g.turn(), to = 1 - seat; g.guess(seat, miss.includes(k * 2 + to) ? [0, 1, 2].find(w => !own.includes(w)) : own[to], k + to); }
    m.rounds[k] = g.save();
  }
  return m;
};
test('双人的名字：能写进存档，重名、太长、只有一个都不认；没写的旧存档照旧', () => {
  const m = pairGame({ names: ['小明', '阿花'] }); assert.ok(M.valid(m)); assert.equal(M.standings(m).totals[0], 8); assert.ok(M.valid(pairGame())); assert.equal('names' in pairGame(), false);
  for (const names of [['小明', '小明'], ['小明'], ['小明', '一二三四五'], ['小 明', '阿花'], '小明', ['', '阿花'], [1, 2]]) assert.equal(M.valid({ ...m, names }), false, JSON.stringify(names));
  assert.deepEqual(M.redo(m).names, ['小明', '阿花']); const solo = M.create({ mode: 'solo', seed: 1 }); solo.rounds = [M.open(solo, 0).save()]; assert.ok(M.valid(solo)); assert.equal(M.valid({ ...solo, names: ['小明', '阿花'] }), false);
  const party = partyMatch(); assert.deepEqual([party.names.length, party.laps], [4, 1]);
});
test('默契册：一局记一页，刷新不重复，数得对，坏的丢开，合并只增不减', () => {
  const m = pairGame({ names: ['小明', '阿花'] }), r = E23.of(m, '20261231'); assert.equal(E23.of({ ...m, rounds: m.rounds.slice(0, 4) }, '20261231'), null);
  assert.deepEqual([E23.hits(r), E23.art(r).map(p => p.length), r.n, 's' in r], [8, [1, 2, 2, 3, 3, 4, 4, 5, 5, 6], ['小明', '阿花'], false]); assert.equal(E23.run(r), H19.chain(m.rounds.map((_, k) => M.open(m, k).view(0))).best);
  assert.deepEqual(E23.tidy(JSON.parse(JSON.stringify([r, r]))), [r]); assert.equal(E23.put([r], E23.of(m, '20270101')).length, 1); const starred = E23.of({ ...m, star: { k: 1, seat: 1 } }, '20261231'); assert.equal(starred.id, r.id); assert.equal(starred.s, 3); assert.equal(E23.star([r], r.id, 3)[0].s, 3);
  for (const bad of [{ id: '<b>' }, { d: '20261399' }, { n: ['一', '一'] }, { n: ['<img src=x>', '二'] }, { w: r.w.slice(1) }, { a: [...r.a.slice(1), 3] }, { p: 'x' }, { p: '0' }]) assert.deepEqual(E23.tidy([{ ...r, ...bad }]), [], JSON.stringify(bad)); assert.deepEqual(E23.tidy([{ ...r, b: { quick: 99, x: 1 }, s: 10 }])[0].b, {}); assert.deepEqual(E23.tidy('x'), []);
  const b = E23.of(pairGame({ seed: 78, names: ['阿花', '小明'] }, [0]), '20270102'), c = E23.of(pairGame({ seed: 79 }, []), '20270101'), all = [r, b, c]; // 换了座位还是同一对
  assert.deepEqual(E23.crews(all).map(x => x.list.map(y => y.id)), [[c.id], [r.id, b.id]]); const s = E23.stats([r, b]); assert.deepEqual([s.games, s.hits, s.of, s.best], [2, 17, 20, 9]); assert.equal(E23.stats([c]).run, 10);
  assert.deepEqual([E23.news(all, r.id), E23.news(all, b.id), E23.news(all, 'zz')], [{ nth: 1, gap: null, top: false }, { nth: 2, gap: 1, top: true }, null]);
  const { data, news } = P18.merge({ mates: [b], pair: ['', ''] }, P18.read(P18.pack({ mates: [r, b], pair: ['小明', '阿花'] }, '20270103')).data); assert.deepEqual(data.mates, [r, b]); assert.deepEqual(P18.tell(news), ['默契册多 1 局', '双人局的名字']); assert.deepEqual(P18.tell(P18.merge(data, { mates: [r] }).news), []);
  const many = Array.from({ length: E23.MAX + 5 }, (_, i) => ({ ...r, id: i.toString(36) })); assert.equal(E23.tidy(many).length, E23.MAX); assert.equal(E23.tidy(many).at(-1).id, many.at(-1).id); assert.equal(JSON.parse(P18.pack({ mates: many }, '20270103', true)).mates.length, 5);
});
test('还记得吗：每题只有一个答案，不提前露底，同一局问的不变；什么都没画就不问', () => {
  const sure = (q, r) => {
    assert.equal(new Set(q.options).size, q.options.length); assert.ok(q.answer >= 0 && q.answer < q.options.length); const right = q.options[q.answer], i = q.i, pics = E23.art(r); assert.deepEqual(q.all, pics[i]);
    if (q.kind === 'who') assert.deepEqual([right, q.options, q.pieces], [r.n[i % 2], r.n, []]); else assert.equal(q.options.length, 4);
    if (q.kind === 'said') { assert.equal(right, r.a[i]); assert.notEqual(r.a[i], r.w[i]); assert.ok(!q.options.includes(r.w[i])); } else if (q.kind !== 'who') { assert.equal(right, r.w[i]); assert.ok(!q.ask.includes(right)); }
    if (q.kind === 'most') { assert.deepEqual(q.pieces, []); for (const w of q.options) if (w !== right) assert.ok(pics[r.w.indexOf(w)].length < pics[i].length); }
    if (q.kind === 'first') assert.ok(q.pieces.length === 1 && q.all.length > 1);
  };
  const kinds = new Set(); for (let seed = 1; seed <= 25; seed++) { const r = E23.of(pairGame({ seed }, seed % 3 ? [seed % 10] : []), '20261231'), qs = E23.quiz(r); assert.equal(qs.length, 5); assert.equal(new Set(qs.map(q => q.i)).size, 5); assert.deepEqual(E23.quiz(r), qs); qs.forEach(q => { kinds.add(q.kind); sure(q, r); }); }
  assert.deepEqual([...kinds].sort(), ['first', 'flip', 'most', 'said', 'who']);
  const bank = ['甲虫', '乙方', '丙烯', '丁香', '戊戌', '己亥'], few = E23.of(pairGame({ bank }), '20261231'); E23.quiz(few).forEach(q => sure(q, few)); // 只有六个词，会重画
  const list = [E23.of(pairGame({ seed: 1 }), '20261230'), E23.of(pairGame({ seed: 2 }), '20261231')], old = E23.revisit(list, 9); assert.equal(old.length, 5); assert.equal(new Set(old.map(q => q.d)).size, 2); assert.equal(new Set(old.map(q => q.d + q.i)).size, 5); old.forEach(q => sure(q, list.find(r => r.d === q.d)));
  const none = { ...list[0], p: Array(10).fill('0').join('_') }; assert.deepEqual([E23.quiz(none), E23.revisit([none], 1), E23.revisit([], 1)], [[], [], []]);
});

/* ---- 第 24 轮：聚会册、称号、考考大家、几种画法 ---- */
const C24 = require('../js/crowd.js');
/* 打完一局聚会。plan(k) 为第 k 幅的抢答 [[第几个猜的人, 对不对, 毫秒]]，画 k % 3 + 1 件，blank 里的那几幅不画。 */
const crowdGame = (o = {}, plan = k => [[0, k % 3 === 0, 3000 + k * 1000], [1, k % 3 !== 2, 25000]], blank = []) => {
  const m = partyMatch(o.names ? o.names.length : 4, o);
  for (let k = 0; k < M.total(m); k++) {
    const g = M.open(m, k), r = g.recorder; r.act(0, { type: 'start' }); if (!blank.includes(k)) for (let i = 0; i <= k % 3; i++) assert.ok(r.act(0, { type: 'add', shape: S.SHAPE_IDS[i % 5], x: 1 + i, y: 2 + k % 3 }, 500 + i).ok);
    const free = m.names.map((_, i) => i).filter(i => !g.drawers.includes(i)), wrong = [0, 1, 2, 3, 4, 5].filter(w => w !== g.secret());
    for (const [i, ok, t] of plan(k)) if (g.phase !== 'reveal') assert.ok(g.guess(free[i], ok ? g.secret() : wrong.shift(), t).ok); if (g.phase !== 'reveal') r.act(0, { type: 'finish' }, 30000); m.rounds[k] = g.save();
  }
  assert.ok(M.valid(m)); return m;
};
test('聚会册：一局记一页，得分和总榜一样，刷新不重复，坏的丢开，合并只增不减', () => {
  for (const o of [{}, { pace: 2 }, { laps: 2 }, { relay: true }, { relay: true, laps: 2, names: ['一', '二', '三', '四', '五', '六'] }, { names: ['小明', '阿花', '老王'] }]) {
    const m = crowdGame(o), r = C24.of(m, '20261231'), st = M.standings(m); assert.deepEqual(C24.scores(r), st.totals); assert.deepEqual(C24.winners(r), st.winners); assert.deepEqual(C24.tidy(JSON.parse(JSON.stringify([r, r]))), [r]);
    assert.deepEqual(C24.art(r), m.rounds.map((_, k) => M.open(m, k).view().pieces), '接力的画记得每件是谁放的'); assert.equal(C24.put([r], C24.of(m, '20270101')).length, 1);
  }
  /* 一半时间上下，得分要和裁判一致 */
  for (const pace of [1, 2]) for (const t of [22499 * pace, 22500 * pace]) { const m = crowdGame({ pace }, () => [[0, true, t]]); assert.deepEqual(C24.scores(C24.of(m, '20261231')), M.standings(m).totals); }
  const m = crowdGame(), r = C24.of(m, '20261231'); assert.equal(C24.of({ ...m, rounds: m.rounds.slice(0, 3) }, '20261231'), null); assert.equal(C24.of(pairGame(), '20261231'), null); assert.equal(E23.of(m, '20261231'), null);
  const starred = C24.of({ ...m, star: { k: 2, seat: 2 } }, '20261231'); assert.deepEqual([starred.id, starred.s], [r.id, 2]);
  const g0 = f => ({ g: [f(r.g[0].map(x => x.slice())), ...r.g.slice(1)] }), drawer = [[0, (r.a[0] + 1) % 6, 9]];
  for (const bad of [{ id: '<b>' }, { d: '2026' }, { z: 3 }, { n: r.n.slice(1) }, { n: ['<img src=x>', '二', '三', '四'] }, { w: r.w.slice(1) }, { w: ['一 二 三', ...r.w.slice(1)] }, { a: [6, ...r.a.slice(1)] }, { p: 'x' }, { r: 2 }, { r: 1 }, { r: 1, b: ['9', '9', '9', '9'] }, g0(() => drawer), g0(() => [[1, 9, 9]]), g0(() => [[1, 0, 450]]), g0(() => 3), g0(l => [...l, [2, (r.a[0] + 1) % 6, 440]])]) assert.deepEqual(C24.tidy([{ ...r, ...bad }]), [], JSON.stringify(bad));
  assert.equal('s' in C24.tidy([{ ...r, s: 9 }])[0], false); assert.deepEqual(C24.tidy('x'), []);
  const b = C24.of(crowdGame({ seed: 10 }), '20270101'), { data, news } = P18.merge({ crowds: [b] }, P18.read(P18.pack({ crowds: [r, b] }, '20270103')).data); assert.deepEqual(data.crowds, [r, b]); assert.deepEqual(P18.tell(news), ['聚会册多 1 局']); assert.deepEqual(P18.tell(P18.merge(data, { crowds: [r] }).news), []);
  const many = Array.from({ length: C24.MAX + 5 }, (_, i) => ({ ...r, id: i.toString(36) })); assert.equal(C24.tidy(many).length, C24.MAX); assert.equal(P18.merge({ crowds: many }, { crowds: [b] }).data.crowds.length, C24.MAX); assert.equal(JSON.parse(P18.pack({ crowds: many }, '20270103', true)).crowds.length, 5);
  const moved = { ...r, id: 'zz', n: [r.n[1], r.n[0], r.n[2], r.n[3]] }, s = C24.stats([r, moved]); assert.equal(C24.crews([r, moved]).length, 1); assert.deepEqual([s.games, s.drawings, C24.news([r, moved], 'zz')], [2, 8, { nth: 2 }]); assert.equal(s.who.reduce((n, x) => n + x.won, 0), C24.winners(r).length * 2);
});
test('称号：每人一个，不重样（气氛担当除外），说的都是真的', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const rnd = G.rng(seed), m = crowdGame({ seed, relay: seed % 4 === 0, names: M.NICK.slice(0, seed % 4 === 0 ? 5 : 3 + seed % 4) }, () => [0, 1, 2].slice(0, seed % 4 === 0 ? 3 : 2).map((i, _, l) => [i, rnd() < .4, Math.floor(1000 + i * 40000 / l.length + rnd() * 9000)]), seed % 5 ? [] : [1]), r = C24.of(m, '20261231'), t = C24.tally(r), f = C24.titles(r), real = f.map(x => x.name).filter(x => x !== '气氛担当');
    assert.equal(f.length, r.n.length); assert.equal(new Set(real).size, real.length); const max = k => Math.max(...t.map(x => x[k]));
    f.forEach((x, i) => { const num = parseFloat((x.tip.match(/[\d.]+/) || [])[0]); if (x.name === '火眼金睛') assert.ok(t[i].hit === max('hit') && num === t[i].hit); if (x.name === '敢猜敢错') assert.ok(t[i].miss === max('miss') && num === t[i].miss); if (x.name === '抽象大师') assert.ok(t[i].lost === max('lost') && num > 0); if (x.name === '精雕细琢') assert.equal(t[i].pieces, max('pieces')); if (x.name === '百发百中') assert.ok(!t[i].miss && num === t[i].hit); if (x.name === '人见人懂') assert.equal(t[i].known, t[i].drawn); if (x.name === '按兵不动') assert.equal(t[i].hit + t[i].miss, 0); if (x.name === '一画就懂') assert.ok(t.every(y => y.wait >= t[i].wait)); });
  }
});
test('考考大家：每题只有一个答案，不提前露底，同一局问的不变；什么都没画就不问', () => {
  const kinds = new Set(), sure = (q, r) => {
    assert.equal(new Set(q.options).size, q.options.length); assert.ok(q.answer >= 0 && q.options.length >= 2 && q.options.length <= 4); const right = q.options[q.answer], k = q.i, word = C24.wordOf(r, k), hit = C24.solve(r, k), [a, b] = C24.drawersOf(r, k); assert.deepEqual(q.all, C24.art(r)[k]); kinds.add(q.kind + (r.r ? '接' : ''));
    if (q.kind === 'who') assert.deepEqual([right, q.pieces], [r.n[r.r ? b : a], []]); else if (q.kind === 'solver') { assert.equal(right, r.n[hit[0]]); for (const i of [a, b]) assert.ok(!q.options.includes(r.n[i])); }
    else if (q.kind === 'said') { assert.notEqual(right, word); assert.ok(!q.options.includes(word)); assert.ok(r.g[k].some(g => r.w[k].split(' ')[g[1]] === right && q.ask.includes(r.n[g[0]]))); }
    else { assert.equal(right, word); assert.ok(!q.ask.includes(word)); }
    if (q.kind === 'fast') for (const w of q.options) if (w !== right) assert.ok(C24.solve(r, r.w.findIndex((_, j) => C24.wordOf(r, j) === w))[2] > hit[2]);
  };
  for (let seed = 1; seed <= 40; seed++) { const relay = seed % 3 === 0, r = C24.of(crowdGame({ seed, relay, laps: 1 + seed % 2, names: M.NICK.slice(0, 4 + seed % 3) }), '20261231'), qs = C24.quiz(r); assert.ok(qs.length >= 4); assert.equal(new Set(qs.map(q => q.i)).size, qs.length); assert.deepEqual(C24.quiz(r), qs); qs.forEach(q => sure(q, r)); }
  for (const k of ['said', 'solver', 'who', 'who接', 'fast', 'first', 'flip']) assert.ok(kinds.has(k), k);
  const three = C24.of(crowdGame({ names: ['一', '二', '三'] }), '20261230'); assert.equal(C24.quiz(three).length, 3); const few = C24.of(crowdGame({ bank: ['甲虫', '乙方', '丙烯', '丁香', '戊戌', '己亥'], laps: 2 }), '20261231'); C24.quiz(few).forEach(q => sure(q, few));
  const old = C24.revisit([three, few], 9); assert.equal(old.length, 5); assert.equal(new Set(old.map(q => q.d)).size, 2); old.forEach(q => sure(q, q.d === three.d ? three : few)); assert.deepEqual(C24.revisit([], 1), []); const none = C24.of(crowdGame({}, () => [], [0, 1, 2, 3]), '20261231'); assert.deepEqual([C24.quiz(none), C24.revisit([none], 1)], [[], []]);
});
test('同一个词，几种画法：三本册子合着找，一模一样的只摆一幅，空画不摆', () => {
  const bank = ['甲虫', '乙方', '丙烯', '丁香', '戊戌', '己亥'], duo = E23.of(pairGame({ bank, names: ['小明', '阿花'] }), '20261230'), crowd = C24.of(crowdGame({ bank }), '20261231'), all = C24.kinds([duo], [crowd], []);
  assert.ok(all.length > 0); for (const x of all) { assert.ok(x.arts.length > 1); assert.equal(new Set(x.arts.map(a => M.packPics([a.pieces]))).size, x.arts.length); assert.ok(x.arts.every((a, i) => a.pieces.length && a.who && (!i || a.d <= x.arts[i - 1].d))); }
  assert.deepEqual(C24.kinds([duo], [crowd], []).map(x => x.arts.length), all.map(x => x.arts.length).sort((a, b) => b - a));
  const mine = M.packPics([[{ shape: 'circle', x: 3, y: 3, size: 2, rot: 0 }]]), tree = { g: W.GROUPS[0].id, w: W.GROUPS[0].words[0].name, p: mine, s: 1 }, named = { ...duo, w: duo.w.map((w, i) => i ? '别的' + i : tree.w) }, two = C24.kinds([named], [], [tree]); assert.deepEqual(two.map(x => [x.word, x.arts.map(a => a.who)]), [[tree.w, ['小明', '']]]);
  assert.deepEqual(C24.kinds([named], [], [{ ...tree, p: named.p.split('_')[0] }]), [], '画册里收的就是同一幅'); assert.deepEqual(C24.kinds([{ ...named, p: ['0', ...named.p.split('_').slice(1)].join('_') }], [], [tree]), []);
});

/* ---- 第 25 轮：越传越歪 ---- */
const N25 = require('../js/tale.js'), dot = (x, shape = 'circle') => [{ shape, x, y: 3, size: 2, rot: 0 }];
const talk = (texts, o = {}) => { const c = N25.create({ total: 4, ...o }); assert.ok(N25.begin(c, texts[0])); for (let i = 1; N25.turn(c).stage !== 'done'; i++) { assert.ok(N25.add(c, dot(i % 5 + 1), '甲' + i)); assert.ok(N25.add(c, texts[i] || '不知道', '乙' + i)); } return c; };
test('越传越歪：画和写轮着来，只看得到上一手，不合规矩的不收，能退回重做', () => {
  const c = N25.create({ total: 4, names: ['一', '二', '三', '四'] }); assert.deepEqual(N25.turn(c), { stage: 'word', k: 0, who: 0, cue: null });
  assert.equal(N25.add(c, dot(1)), false, '还没起头'); assert.equal(N25.begin(c, ' ​\n '), false); assert.ok(N25.begin(c, '  打瞌睡\n的猫  ')); assert.equal(c.w, '打瞌睡 的猫'); assert.equal(N25.begin(c, '改一个'), false);
  assert.deepEqual([N25.turn(c).stage, N25.turn(c).cue], ['draw', '打瞌睡 的猫']); assert.equal(N25.add(c, []), false, '空画不收'); assert.equal(N25.add(c, Array(N25.CAP + 1).fill(dot(1)[0])), false, '超过件数不收'); assert.ok(N25.add(c, dot(2)));
  const t = N25.turn(c); assert.deepEqual([t.stage, t.who, t.cue.length, JSON.stringify(t).includes('猫')], ['write', 1, 1, false]); assert.equal(N25.add(c, '   '), false); assert.ok(N25.add(c, '一二三四五六七八九十十一')); assert.equal(c.s[1].t, '一二三四五六七八九十');
  assert.deepEqual([N25.turn(c).stage, N25.turn(c).cue, c.s.map(h => h.n).join('')], ['draw', '一二三四五六七八九十', '一二']); assert.deepEqual(N25.resume(JSON.parse(JSON.stringify(c))), c);
  assert.ok(N25.back(c)); assert.equal(N25.turn(c).stage, 'write'); assert.ok(N25.add(c, '猫')); assert.ok(N25.add(c, dot(3))); assert.equal(N25.of(c, '20261231'), null, '没传完不收'); assert.ok(N25.add(c, '狗')); assert.equal(N25.turn(c).stage, 'done'); assert.equal(N25.add(c, dot(1)), false);
  for (const bad of [{ total: 5 }, { pace: 3 }, { w: '' }, { s: [{ n: '一', t: '画的位置写了字' }] }, { names: ['一', '一', '三', '四'] }, { names: ['一', '二', '三'] }, { names: ['二', '一', '三', '四'] }]) assert.equal(N25.resume({ ...c, ...bad }), null, JSON.stringify(bad));
  assert.ok(N25.STARTS.every(w => N25.tidyText(w) === w), '抽到的词都不会被截短');
});
test('越传越歪：几个人传几手，人人轮得到，最后写字的不是起头的人', () => {
  assert.deepEqual([2, 3, 4, 5, 6].map(N25.lengths), [[4, 6, 8], [6, 8], [4, 6, 8], [8], [6, 8]]);
  for (let n = N25.CROWD.min; n <= N25.CROWD.max; n++) for (const h of N25.lengths(n)) { const who = Array.from({ length: h }, (_, i) => i % n); assert.equal(new Set(who).size, n); assert.notEqual(who[h - 1], 0); for (let i = 1; i < h; i++) assert.notEqual(who[i], who[i - 1]); }
});
test('越传越歪：每一手的链接都能原样读回，看不出里面的字，坏的不收，最长也不过分', () => {
  const c = talk(['打瞌睡的猫', '生气的📺', '电视 <b>']); for (let k = 1; k <= 4; k++) { const part = { ...c, s: c.s.slice(0, k) }, link = N25.pack(part), r = N25.unpack(link); assert.match(link, /^#p=[0-9a-z.]+$/); assert.deepEqual([r.error, r.w, r.total, r.done, r.s], ['', c.w, 4, k === 4, part.s]); assert.ok(!decodeURIComponent(link).includes('猫')); }
  const link = N25.pack(c), p = link.slice(3).split('.'), swap = (i, v) => '#p=' + p.map((x, j) => j === i ? v : x).join('.');
  for (const bad of ['#p=', '#p=1', '#p=1.4', '#p=1.4.' + p[2], link.slice(0, -1), link + '.0.0', swap(1, '5'), swap(1, '04'), swap(2, '0'), swap(2, 'zz'), swap(4, '0'), swap(4, p[4].repeat(7)), swap(5, 'zzz'), swap(6, '0')]) assert.equal(N25.unpack(bad).error, '链接不完整', bad); assert.match(N25.unpack(swap(0, '3')).error, /版本不同/); assert.equal(N25.unpack('#g=1.x'), null);
  const full = N25.create({ total: 8 }); N25.begin(full, '十'.repeat(10)); while (N25.turn(full).stage !== 'done') N25.add(full, N25.turn(full).stage === 'draw' ? Array(N25.CAP).fill(dot(5)[0]) : '字'.repeat(10), '四个字名'); assert.ok(N25.pack(full).length < 550, String(N25.pack(full).length));
});
test('越传越歪：歪成什么样说的是真的；传画册不重复、坏的丢开、能随备份搬走', () => {
  assert.equal(N25.verdict(talk(['猫', '狗', '猫'])).name, '一点没歪'); assert.equal(N25.verdict(talk(['黑猫', '白猫', '猫头鹰'])).name, '还沾点边'); assert.equal(N25.verdict(talk(['黑猫', '白猫', '猫头鹰'])).bend, null);
  assert.deepEqual(N25.verdict(talk(['生气的猫', '猫睡了', '大饼'])), { name: '歪到天边', bend: ['猫睡了', '大饼', 3, 4] }); assert.equal(N25.verdict(talk(['我的猫', '你的狗', '他的鱼'])).name, '歪到天边', '光一个“的”不算沾边');
  const c = talk(['黑猫', '白猫', '猫头鹰']), r = N25.of(c, '20261231'), q = N25.of(talk(['加班', '睡觉', '床'], { total: 6 }), '20270101'); assert.deepEqual(N25.put([r], N25.of(N25.unpack(N25.pack(c)), '20270105')), [r], '同一条从链接再打开，还是同一页');
  assert.deepEqual(N25.tidy([r, r, q]), [r, q]); for (const bad of [{ id: '<b>' }, { d: 'x' }, { w: '' }, { w: ' 猫' }, { s: r.s.slice(1) }, { s: r.s.slice(0, 2) }, { s: [{ n: '甲', p: '0' }, ...r.s.slice(1)] }, { s: [...r.s.slice(0, 3), { n: '名字太长了', t: '猫' }] }]) assert.deepEqual(N25.tidy([{ ...r, ...bad }]), [], JSON.stringify(bad));
  assert.equal(N25.blame([r, q], r.id, 2)[0].x, 2); assert.equal('x' in N25.tidy([{ ...r, x: 4 }])[0], false); assert.equal(N25.tidy(Array.from({ length: 70 }, (_, i) => ({ ...r, id: i.toString(36) }))).length, N25.MAX);
  const { data, news } = P18.merge({ tales: [q] }, P18.read(P18.pack({ tales: [r, q] }, '20270103')).data); assert.deepEqual(data.tales, [r, q]); assert.deepEqual(P18.tell(news), ['传画册多 1 条']); assert.deepEqual(P18.tell(P18.merge(data, { tales: [r] }).news), []);
  const same = talk(['猫'], { names: undefined }); same.s.forEach((h, i) => { h.n = i % 2 ? '小明' : ''; }); assert.deepEqual([0, 1, 2, 3].map(i => [N25.whoOf(same, i), N25.seatOf(same, i)]), [['第 1 手', 0], ['小明', 1], ['第 3 手', 2], ['小明', 1]]);
});

/* ---- 第 26 轮：甲和乙也来接手 ---- */
const X26 = require('../js/mimic.js'), roll26 = seed => { let s = seed; return n => (s = s * 48271 % 2147483647) % n; };
const scrawl = r => Array.from({ length: 1 + r(N25.CAP) }, (_, i) => S.clamp({ id: i + 1, shape: S.SHAPE_IDS[r(5)], x: r(13) / 2, y: r(13) / 2, size: 1 + r(9) / 2, rot: 45 * r(8) }));
test('甲和乙接手：想得到的东西都会画，起头的词都认得几个字，什么画什么字都交得出合规矩的一手', () => {
  for (const [k, l] of X26.hints()) { assert.ok(l.length >= 1 && l.length <= 2, k); for (const n of l) assert.ok(X26.things().has(n), k + '=' + n); }
  for (const w of N25.STARTS) for (const who of [0, 1]) { const { pieces, why } = X26.sketch(w, who); assert.doesNotMatch(why, /没有一个字会画/, w); const p = require('../js/match.js').packPics([pieces]); assert.deepEqual(N25.ink(p), pieces, w + '：存进链接再读回来要原样'); }
  const r = roll26(26), chars = [...'猫狗的倒立会飞胖三两个圆线<&>📺呵哈 躺月亮小人 abc。']; for (let i = 0; i < 40; i++) {
    const text = N25.tidyText(Array.from({ length: 1 + r(10) }, () => chars[r(chars.length)]).join('')) || '猫', d = X26.sketch(text, i % 2); assert.deepEqual(N25.ink(require('../js/match.js').packPics([d.pieces])), d.pieces, text);
    const ps = scrawl(r), s = X26.see(ps, i % 2); assert.ok(s.text && s.text === N25.tidyText(s.text), s.text); assert.ok(s.why);
  }
});
test('甲和乙接手：只看眼前这一手，起头的词和更早的手换掉也一样；同一手做几遍都一样', () => {
  const mk = (w, t) => { const c = N25.lone({ total: 8, pace: 1, first: true }); assert.ok(N25.begin(c, w)); assert.ok(N25.add(c, dot(2, 'rect'))); return { c, t }; };
  const a = mk('加班').c, b = mk('外星人来了').c; assert.ok(N25.botHand(a)); assert.ok(N25.botHand(b)); assert.equal(a.s[1].t, b.s[1].t); a.s[1].t = b.s[1].t = '倒立的小猫'; b.s[0].p = require('../js/match.js').packPics([dot(4)]);
  assert.ok(N25.botHand(a)); assert.ok(N25.botHand(b)); assert.equal(a.s[2].p, b.s[2].p); assert.equal(N25.isBot(a), false); assert.equal(N25.botHand(a), false, '轮到人时机器不插手');
  const ps = scrawl(roll26(5)); assert.deepEqual(X26.see(ps, 0), X26.see(ps.map(p => ({ ...p })), 0)); assert.deepEqual(X26.act('write', ps, 1), X26.see(ps, 1));
});
test('甲和乙接手：乙画的乙都认得回来，摆歪摆倒也看得出；甲只瞄三件；看不懂就照直说', () => {
  for (const n of X26.things().keys()) assert.equal(X26.see(X26.sketch(n, 1).pieces, 1).text.includes(n), true, n);
  assert.equal(X26.see(X26.sketch('打瞌睡的猫', 1).pieces, 1).text, '歪倒的小猫'); assert.equal(X26.see(X26.sketch('倒立的冰淇淋', 1).pieces, 1).text, '倒立的冰淇淋'); assert.equal(X26.see(X26.sketch('会飞的房子', 1).pieces, 1).text, '会飞的房子'); assert.equal(X26.see(X26.sketch('戴帽子的鱼', 1).pieces, 1).text, '帽子和小鱼');
  const five = X26.sketch('大象', 1).pieces, big = five.slice().sort((a, b) => b.size - a.size || a.id - b.id); assert.ok(five.length > 3); assert.match(X26.see(five, 0).why, /只瞄了最大的三件/); assert.doesNotMatch(X26.see(five, 1).why, /只瞄/); assert.ok(big.length);
  assert.equal(X26.see([{ id: 1, shape: 'arc', x: 1, y: 1, size: 1, rot: 0 }], 1).text, '一条弧'); const q = X26.sketch('两个圆三条线', 1).pieces; assert.deepEqual(['circle', 'line'].map(s => q.filter(p => p.shape === s).length), [2, 3]);
  const f = X26.sketch('呵呵', 0); assert.match(f.why, /没有一个字会画/); assert.ok(f.pieces.length); assert.equal(X26.sketch('胖成球的小鸟', 1).pieces[0].size, 5); assert.doesNotMatch(X26.sketch('胖猫和胖狗', 1).why, /大圆/, '没画的不能说画了');
});
test('一个人玩越传越歪：两种起头都传得完，自己从不连着做，最后一手不是起头的人；理由对得上才说；存档核对机器座位', () => {
  for (const total of [6, 8]) for (const first of [true, false]) {
    const c = N25.lone({ total, pace: 1, me: '小明', first }); assert.ok(N25.alone(c)); assert.equal(N25.isBot(c), !first); const mine = []; if (first) N25.begin(c, '打瞌睡的猫');
    while (N25.turn(c).stage !== 'done') { const k = c.s.length; assert.deepEqual(N25.resume(JSON.parse(JSON.stringify(c))), c); if (N25.isBot(c)) assert.ok(N25.botHand(c, '加班')); else { mine.push(k); assert.ok(N25.add(c, N25.turn(c).stage === 'draw' ? dot(3) : '皇冠')); } }
    assert.equal(c.w, first ? '打瞌睡的猫' : '加班'); assert.ok(mine.length >= 2 && mine.every((k, i) => !i || k - mine[i - 1] === 3)); assert.deepEqual(new Set(mine.map(N25.drawn)).size, 2, '画和写都轮得到'); assert.notEqual(c.s[total - 1].n, c.s[0].n);
    const r = N25.of(c, '20261231'), back = N25.unpack(N25.pack(c)); r.s.forEach((h, i) => { assert.equal(!!N25.whyOf(r, i), h.n !== '小明'); assert.equal(N25.whyOf(back, i), N25.whyOf(r, i)); }); assert.equal(N25.whyOf({ ...r, s: r.s.map(h => h.t ? { ...h, t: '随便写的' } : h) }, first ? 1 : 3), '');
    const next = N25.anew(c); assert.equal(N25.isBot(next), first); assert.deepEqual([next.total, next.s.length, next.names.includes('小明')], [total, 0, true]);
  }
  assert.equal(N25.lone({ total: 6, pace: 1, me: '甲' }).names[0], '我', '不和机器重名'); const t = N25.create({ total: 4, names: ['一', '二', '三', '甲'], bots: [3] }), u = N25.anew(t); assert.deepEqual([u.names, u.bots], [['二', '三', '甲', '一'], [2]]); assert.equal(N25.alone(t), false);
  for (const bots of [[], [4], [0], [3, 3], 'x', [0, 1, 2, 3]]) assert.equal(N25.resume({ ...t, bots }), null, JSON.stringify(bots)); assert.equal('bots' in N25.create({ total: 4, names: ['一', '二'] }), false);
});

/* ---- 第 27 轮：每幅三件、没人接时机器补位、常用字 ---- */
test('越传越歪每幅三件：多了不收，机器也守规矩、只画一样并照实说；链接、存档、传画册都记得，老链接照旧', () => {
  const c = N25.create({ total: 4, few: true }); N25.begin(c, '戴帽子的鱼'); assert.equal(N25.add(c, Array(N25.FEW + 1).fill(dot(1)[0])), false); assert.ok(N25.add(c, Array(N25.FEW).fill(dot(1)[0]))); N25.add(c, '加班'); assert.deepEqual(N25.resume(JSON.parse(JSON.stringify(c))), c);
  const link = N25.pack(c), u = N25.unpack(link); assert.match(link, /^#p=2\./); assert.deepEqual([u.few, u.error, u.s], [1, '', c.s]); assert.match(N25.pack({ ...c, few: 0 }), /^#p=1\./); assert.equal('few' in N25.unpack(N25.pack({ ...c, few: 0 })), false);
  const six = N25.create({ total: 4 }); N25.begin(six, '猫'); N25.add(six, Array(N25.CAP).fill(dot(1)[0])); assert.equal(N25.unpack(N25.pack(six).replace('#p=1', '#p=2')).error, '链接不完整', '说好三件却有六件'); assert.equal(N25.resume({ ...six, few: 1 }), null);
  for (const w of [...N25.STARTS, ...X26.things().keys(), '两个圆三条线', '呵呵', '胖成球的小鸟']) for (const who of [0, 1]) { const { pieces } = X26.sketch(w, who, N25.FEW); assert.ok(pieces.length && pieces.length <= N25.FEW, w); }
  assert.match(X26.sketch('加班', 1, N25.FEW).why, /画了电脑；只许 3 件，月亮就没画/); assert.doesNotMatch(X26.sketch('加班', 1).why, /只许/);
  for (const first of [true, false]) { const l = N25.lone({ total: 6, pace: 1, few: true, first }); if (first) N25.begin(l, '加班'); while (N25.turn(l).stage !== 'done') N25.isBot(l) ? assert.ok(N25.botHand(l, '断网')) : assert.ok(N25.add(l, N25.turn(l).stage === 'draw' ? dot(3) : '皇冠')); const r = N25.of(l, '20261231'); assert.equal(r.few, 1); assert.deepEqual(N25.tidy([r]), [r]); r.s.forEach((h, i) => assert.equal(!!N25.whyOf(r, i), h.n !== '我')); assert.equal(N25.anew(l).few, 1); }
});
test('链接接龙没人接：甲或乙能补一手也能退掉，真人做的退不掉；补的只看眼前那一手，理由说得出', () => {
  const c = N25.create({ total: 4 }); assert.equal(N25.aid(c, 0), false); N25.begin(c, '加班'); assert.equal(N25.aid(c, 0), false, '起头的画要人来'); N25.add(c, X26.sketch('小猫', 1).pieces, '老王'); c.sent = 1; const before = JSON.stringify(c.s);
  assert.equal(N25.aid(c, 2), false); assert.ok(N25.aid(c, 1)); assert.deepEqual([c.aid, 'sent' in c, c.s[1].n, c.s[1].t], [1, false, '乙', '小猫']); assert.ok(N25.aid(c, 0)); assert.equal(c.aid, 2); assert.deepEqual(N25.resume(JSON.parse(JSON.stringify(c))), c);
  assert.ok(N25.unaid(c)); assert.ok(N25.unaid(c)); assert.equal(N25.unaid(c), false); assert.equal(JSON.stringify(c.s), before); for (const aid of [9, -1, 1.5, 'x', 1]) assert.equal('aid' in N25.resume({ ...c, aid }), false, String(aid));
  for (const i of [1, 0, 1]) assert.ok(N25.aid(c, i)); assert.equal(N25.aid(c, 0), false, '传完了'); const r = N25.of(c, '20261231'); assert.deepEqual([0, 1, 2, 3].map(i => !!N25.whyOf(r, i)), [false, true, true, true]); assert.equal(N25.aid(N25.lone({ total: 6, pace: 1 }), 0), false);
});
test('甲和乙看字：平常说的词多半认得，不把“被”“打”当东西；甲手滑时说的是真话', () => {
  const daily = '刷牙 感冒 超市 快递 医生 妈妈 朋友 自拍 麻将 口红 望远镜 沙漠 青蛙 忍者 火锅 春天 生气 毕业 中奖 阴天 洗碗 剪指甲'.split(' '); for (const w of daily) assert.ok(X26.readWords(w).length, w); assert.equal(X26.readWords('被打').length, 0);
  let n = 0; for (const w of X26.things().keys()) { const { pieces, why } = X26.sketch(w, 0), m = why.match(/要画(.+)，手太快，画成了差不多样子的(.+)$/); assert.doesNotMatch(X26.sketch(w, 1).why, /手太快/); if (!m) continue; n++; assert.equal(m[1], w); assert.notEqual(m[2], w); assert.ok(X26.see(pieces, 1).text, w); } assert.ok(n > 20 && n < 70, String(n));
});

/* ---- 第 28 轮：变一变 ---- */
const V28 = require('../js/morph.js');
test('变一变：每题原来都不像、甲的改法两个都认；同种子同题，一把里东西不重复', () => {
  for (const h of [...V28.known, V28.demo]) { const t = h.from.name + h.to.name; assert.equal(V28.judge(h, h.start).some(x => x.hit), false, t); assert.ok(V28.passed(V28.judge(h, h.best)), t); assert.ok(h.par >= 1 && h.par <= 3 && h.start.length <= 8 && h.best.length <= 8, t); }
  for (let s = 0; s < 200; s++) { const hs = V28.holes(s); assert.equal(hs.length, 5); assert.equal(new Set(hs.flatMap(h => [h.from.name, h.to.name])).size, 10); assert.ok(!hs.includes(V28.demo)); }
  assert.equal(require('crypto').createHash('sha1').update(JSON.stringify([V28.PUZZLES, V28.holes(12345).map(h => h.from.name)])).digest('hex'), '427c46dc6679508f886d12702cb5b96283d6011a', '发布后题目不能变，要变就把链接的版本加一');
});
test('变一变：只比前后差几处，挪动算一处、换图元算两处、改回原样不算；原样或只加一件乱的都不过关', () => {
  const [a, b, c] = A.toPieces([['rect', 2, 2, 2, 0], ['circle', 4, 4, 2, 0], ['line', 3, 1, 2, 45]]), ch = V28.changes;
  assert.deepEqual([ch([a, b, c], [c, a, b]), ch([a, b], [{ ...a, x: 3, size: 3 }, b]), ch([a, b], [a]), ch([a], [a, b]), ch([a, b], [a, c]), ch([a, b], []), ch([c, b], [{ ...c, rot: 225 }, { ...b, rot: 90 }])], [0, 1, 1, 1, 2, 2, 0]);
  const s = V28.create(5), h = V28.now(s); assert.match(V28.show(s, h.start).reason, /还是原来的/); assert.match(V28.show(s, []).reason, /空了/); assert.equal(s.miss, 0);
  const odd = [...h.start.slice(1), { ...h.start[0], x: h.start[0].x === 3 ? 3.25 : 3 }]; let r = V28.show(s, odd); assert.deepEqual([r.ok, r.hit, s.miss], [true, false, 1]); assert.match(V28.show(s, odd).reason, /一样/);
  assert.equal(V28.show(s, h.best).hit, true); assert.equal(V28.costOf(s.done[0]), h.par + 1); assert.equal(s.p, V28.pen(V28.now(s).start), '下一题的画已经摆好');
});
test('变一变：链接和存档原样读回，谎报的、坏的不要；最好成绩越小越好，随备份搬走', () => {
  const s = V28.create(5), hs = V28.holes(5); V28.show(s, hs[0].best); assert.deepEqual(V28.tidy(JSON.parse(JSON.stringify(s))), s); V28.skip(s, hs[1].start); hs.slice(2).forEach(h => V28.show(s, h.best)); assert.ok(V28.over(s));
  const link = V28.pack(s), u = V28.unpack(link); assert.deepEqual([u.error, u.total, u.total], ['', V28.total(s.done), 8 + [0, 2, 3, 4].reduce((n, i) => n + hs[i].par, 0)]); assert.deepEqual(V28.tidy({ ...s, foe: link }).foe, link); assert.equal(V28.tidy({ ...s, foe: V28.pack({ ...s, seed: 6 }) }).foe, '');
  for (const bad of ['#v=', '#v=1.5', link.slice(0, -1), link + '_0', link.replace('x', '0'), link.replace('#v=1.5.', '#v=1.6.')]) assert.match(V28.unpack(bad).error, /不完整/, bad); assert.match(V28.unpack(link.replace('#v=1', '#v=2')).error, /版本/); for (const o of [O21.unpack, X20.unpack, Q.unpack, M.unpackDare, M.unpackBank]) assert.equal(o(link), null); assert.equal(V28.unpack(O21.pack(O21.create(1))), null);
  for (const bad of [null, {}, { ...s, seed: -1 }, { ...s, p: '?' }, { ...s, done: [{ ...s.done[0], n: 1 + s.done[0].n }] }, { ...s, done: [{ ...s.done[1], ok: 1 }] }]) assert.equal(V28.tidy(bad), null);
  assert.deepEqual([null, 4, 5, 39, 40].map(V28.best), [null, null, 5, 39, null]); const d = P18.merge({ morph: 14 }, P18.read(P18.pack({ morph: 12 }, '20261231')).data); assert.equal(d.data.morph, 12); assert.deepEqual(P18.tell(d.news), ['变一变的最好成绩']);
});

/* ---- 第 29 轮：撞脸词 ---- */
const K29 = require('../js/alike.js');
test('撞脸词：十二组七十二个词不重复，都借用题库的画法；比主题词组像得多，但画完整了仍分得清', () => {
  assert.deepEqual(W.ALIKE.map(g => g.id), ['xcap', 'xbar', 'xbowl', 'xlegs', 'xtop', 'xpole', 'xbox', 'xtall', 'xdisc', 'xpair', 'xtip', 'xpile'], '存档和链接里记的是序号，只能在末尾加');
  assert.equal(require('crypto').createHash('sha1').update(JSON.stringify(W.ALIKE.map(g => g.words.map(w => w.name)))).digest('hex'), 'c1f74c61101072a833d9b6026244f37c9f447e3a', '组和次序发布后不能改');
  const names = W.ALIKE.flatMap(g => g.words.map(w => w.name)); assert.equal(new Set(names).size, 72); assert.equal(new Set([...W.GROUPS, ...W.ALIKE].map(g => g.name)).size, W.GROUPS.length + W.ALIKE.length);
  const art = g => g.words.map((w, i) => [w.protos.map(A.toPieces), L.of(g.name)[i]].map(l => l.map(A.features)));
  const like = g => { const all = art(g); let sum = 0, top = 0; all.forEach(([a, x], i) => all.forEach(([b, y], j) => { if (i === j) return; sum += Math.max(...a.flatMap(p => b.map(q => A.compare(p, q).score))) / 30; top = Math.max(top, ...[...a, ...x].flatMap(p => [...b, ...y].map(q => A.compare(p, q).score))); })); return { sum, top }; };
  for (const g of W.ALIKE) { const { sum, top } = like(g); assert.ok(sum > .45 && top <= .8, g.name + sum + ' ' + top); g.words.forEach((w, i) => { const h = W.home(w.name); assert.equal(W.GROUPS[h.group].words[h.word], w); for (const p of w.protos) assert.equal(A.rank(g.name, A.toPieces(p), L.of(g.name))[0].word, i); }); }
  assert.ok(Math.max(...W.GROUPS.map(g => like(g).sum)) < .45); W.ALIKE.forEach((g, i) => { assert.equal(W.at(W.BASE + i), g); assert.equal(W.byId(g.id), W.BASE + i); assert.equal(W.indexOf(g), W.BASE + i); }); assert.equal(W.at(W.BASE + 12), undefined); assert.equal(W.byId('nope'), -1);
});
test('撞脸词：单人、双人、聚会都能开局，存档和挑战链接原样读回；两种词组不能混在一局里', () => {
  for (const o of [{ mode: 'solo' }, { mode: 'solo', kit: true }, { mode: 'duo', cap: 3 }, { mode: 'party', names: M.NICK.slice(), laps: 2 }]) for (let seed = 0; seed < 12; seed++) {
    const m = M.create({ ...o, seed, alike: true, avoid: [0, 1, W.BASE + 3] }), n = M.total(m); assert.ok(M.isAlike(m) && m.groups.every(W.isAlike)); assert.equal(new Set(m.groups).size, Math.min(n, 12)); if (n < 12) assert.ok(!m.groups.includes(W.BASE + 3), '近来玩过的往后放');
    for (let k = 0; k < n; k++) { const g = M.open(m, k), v = g.view(0); assert.equal(v.words.length, 6); assert.equal(v.groupName, W.at(m.groups[k]).name); }
    m.rounds.push(M.open(m, 0).save ? M.open(m, 0).save() : {}); assert.ok(M.valid(m), o.mode); assert.equal(M.valid({ ...m, groups: [0, ...m.groups.slice(1)] }), false); assert.equal(M.valid({ ...m, groups: [W.BASE + 12, ...m.groups.slice(1)] }), false);
  }
  assert.ok(!M.isAlike(M.create({ mode: 'solo', seed: 1, avoid: [W.BASE] })));
  const m = M.create({ mode: 'solo', seed: 9, head: 12, alike: true }), u = M.unpackDare(M.packDare(m, [1, 2, 3, 0, -1])); assert.equal(u.error, ''); assert.deepEqual(u.groups, m.groups); assert.deepEqual(M.optsOf(M.accept(u), 2), M.optsOf(m, 2));
  assert.match(M.unpackDare(M.packDare({ ...m, groups: [0, ...m.groups.slice(1)] }, [1, 2, 3, 0, -1])).error, /不完整/);
});
test('撞脸词：画进画册、教机器、发画谜，都记在词原来的那一组；对手看不见的信息换掉，动作不变', () => {
  const m = M.create({ mode: 'solo', seed: 4, head: 0, alike: true, first: W.BASE }), g = M.open(m, 0), t = g.view(0).target, w = W.ALIKE[0].words[t], home = W.GROUPS[W.home(w.name).group].id;
  g.act(0, { type: 'start' }); g.advanceTo(0); for (const p of A.toPieces(w.protos[0])) g.act(0, { type: 'add', ...p }, 100); g.advanceTo(45000); const v = g.view(0), got = B.found('solo', v); assert.deepEqual([got[0].g, got[0].w, B.tidy(got).length], [home, w.name, 1]); assert.equal(g.groupIndex, W.BASE);
  const r = Q.unpack(Q.pack([{ group: g.groupIndex, word: t, pieces: v.boards[0].pieces }])); assert.equal(r.error, ''); assert.deepEqual([r.list[0].words, r.list[0].answer], [W.ALIKE[0].words.map(x => x.name), t]);
  const T29 = require('../js/teach.js'), blob = [{ id: 1, shape: 'line', x: 1, y: 1, size: 1, rot: 0 }, { id: 2, shape: 'line', x: 5, y: 1, size: 1, rot: 45 }, { id: 3, shape: 'tri', x: 1, y: 5, size: 1, rot: 90 }], taught = T29.add([], { ...v, boards: v.boards.map((b, i) => i ? b : { ...b, pieces: blob }) }); assert.equal(taught[0].g, home);
  const next = M.create({ mode: 'solo', seed: 5, alike: true, first: W.BASE, book: taught }); assert.deepEqual(next.taught, [[W.BASE, t, taught[0].p]]); next.rounds.push(M.open(next, 0).save()); assert.ok(M.valid(next)); assert.equal(M.open(next, 0).view(0).taught[t].length, 1);
  const see = targets => { const x = G.createGame({ seed: 8, group: W.BASE, machines: [1], targets, looks: L.of(W.ALIKE[0].name) }); x.act(0, { type: 'start' }); x.advanceTo(0); for (const p of A.toPieces(W.ALIKE[0].words[1].protos[0])) x.act(0, { type: 'add', ...p }, 50); x.advanceTo(44999); return x.log().filter(l => l.seat === 1 && l.action.type === 'guess').map(l => [l.t, l.action.to, l.action.word]); };
  assert.deepEqual(see([1, 0, 2]), see([3, 0, 4]));
});
test('撞脸词：每个词都指得出靠哪一笔分清；连猜的撞脸题固定、不碰旧题，最好成绩另记', () => {
  for (const g of W.ALIKE) { const l = K29.lineup(g.name); assert.equal(l.length, 6); for (const x of l) { assert.ok(x.key >= 0 && x.key < x.pieces.length); assert.ok(K29.lead(g.name, x.pieces, x.word) > .15, g.words[x.word].name); } }
  const g = W.ALIKE[0], cap = K29.lineup(g.name); assert.equal(cap[1].pieces[cap[1].key].shape, 'arc', '雨伞靠伞把'); assert.equal(cap[3].pieces[cap[3].key].shape, 'rect', '蘑菇靠柄');
  const X = X20, qs = Array.from({ length: 24 }, (_, k) => X.ask(5, k, X.TWIN)); assert.ok(qs.every(q => W.ALIKE.some(g => g.name === q.groupName))); assert.equal(new Set(qs.map(q => q.words[q.answer])).size, 24); assert.ok(W.GROUPS.some(g => g.name === X.ask(5, 0).groupName));
  assert.deepEqual(X.unpack(X.pack(5, 7, X.TWIN)), { seed: 5, version: 3, score: 7, error: '' });
  const d = P18.merge({ dashtwin: { score: 4, hits: 3 }, best: { '0x1s': { score: 3, seed: 1 } } }, P18.read(P18.pack({ dashtwin: { score: 9, hits: 5 }, best: { '0x1s': { score: 8, seed: 2 }, '0x1x': { score: 9, seed: 1 } } }, '20261231')).data); assert.equal(d.data.dashtwin.score, 9); assert.deepEqual(d.data.best, { '0x1s': { score: 8, seed: 2 } }); assert.deepEqual(P18.tell(d.news), ['1 档最好成绩更高', '撞脸连猜的最好成绩']);
});

/* ---- 第 30 轮：只添一笔 ---- */
const D30 = require('../js/stroke.js'), S30 = require('../js/shapes.js'), P30 = require('../js/backup.js');
const playOut = (s, draw, guess) => { let i = 0; while (!D30.over(s)) { assert.ok(i++ < 60); const human = D30.artist(s) === 0 === (D30.waiting(s) === 'draw'); if (!human) D30.auto(s); else if (D30.waiting(s) === 'draw') assert.ok(D30.add(s, draw(s)).ok); else assert.ok(D30.guess(s, guess(s)).ok); assert.deepEqual(D30.tidy(JSON.parse(JSON.stringify(s))), s); } return s; };
const sensible = s => D30.drawBy(2, D30.now(s).body, D30.now(s).word, D30.strokes(s), s.g, D30.hand(s)), knows = s => D30.now(s).word;

test('只添一笔：十二种底图七十二个词不重复，常见添法都在画板里，头一笔甲乙都认得，而且不靠底图以外的东西', () => {
  assert.equal(D30.BODIES.length, 12); const names = D30.BODIES.flatMap(b => b.words.map(w => w.name)); assert.equal(new Set(names).size, 72);
  D30.BODIES.forEach((b, body) => b.words.forEach((w, word) => w.ways.forEach(way => { assert.ok(way.length >= 1 && way.length <= 3); for (const p of way) assert.deepEqual(S30.clamp(p), p); for (const who of [1, 2]) assert.equal(D30.guessBy(who, body, way.slice(0, 1), []), word, w.name); assert.equal(D30.guessBy(2, body, way, []), word, w.name + '添满'); })));
  assert.equal(D30.guessBy(2, 0, D30.BODIES[0].words[0].ways[0].slice(0, 1), [0]) === 0, false, '猜错过的不再猜');
  let h = 0; for (const ch of JSON.stringify(D30.BODIES.map(b => [b.name, b.base, b.words.map(w => w.name)])) + JSON.stringify(D30.deal(5))) h = Math.imul(h, 31) + ch.charCodeAt(0) | 0; assert.equal(h, -363270795, '底图、词和发题发布后不能改');
});
test('只添一笔：每题三笔的图元五种都轮到；手里没有的不收；猜中按笔数给分，三次不中、跳过不得分', () => {
  for (let i = 0; i < 200; i++) { const d = D30.deal(i); assert.equal(new Set(d.map(x => x.body)).size, 6); for (const x of d) { assert.equal(new Set(x.hands.flat()).size, 5); assert.ok(x.hands.every(q => q[0] !== q[1])); assert.equal(new Set(x.hands.map(q => q[0])).size, 3); } }
  for (const lot of [5, 2, 1]) assert.equal(D30.hand(D30.create(1, 'duo', lot)).length, lot);
  const s = D30.create(3, 'duo', 1), p = shape => ({ id: 1, shape, x: 3, y: 3, size: 2, rot: 0 }), other = S30.SHAPE_IDS.find(x => !D30.hand(s).includes(x)); assert.equal(D30.add(s, p(other)).ok, false); assert.equal(D30.add(s, undefined).ok, false); assert.equal(D30.guess(s, 0).ok, false);
  const w = D30.now(s).word, bad = [0, 1, 2, 3, 4, 5].filter(x => x !== w); for (let i = 0; i < 3; i++) { assert.ok(D30.add(s, p(D30.hand(s)[0])).ok); assert.equal(D30.add(s, p(D30.hand(s)[0])).ok, false); if (i) assert.equal(D30.guess(s, bad[0]).ok, false); assert.equal(D30.guess(s, bad[i]).end, i === 2); }
  assert.equal(D30.total(s), 0); assert.equal(s.done.length, 1); D30.skip(s); assert.equal(D30.total(s), 0); D30.add(s, p(D30.hand(s)[0])); D30.guess(s, D30.now(s).word); assert.equal(D30.total(s), 3); assert.equal(D30.artist(s), 1);
});
test('只添一笔：甲乙搭档都能走完，每步存得下读得回；机器添的只用手里的；机器猜时换掉答案，猜法不变', () => {
  for (const who of ['1', '2']) for (const lot of [5, 2, 1]) for (let seed = 0; seed < 20; seed++) { const s = playOut(D30.create(seed, who, lot), sensible, knows), again = playOut(D30.create(seed, who, lot), sensible, knows); assert.deepEqual(s, again); s.done.forEach((d, k) => D30.ink(d.p).forEach((q, i) => assert.ok(lot === 5 || D30.holes(s)[k].hands[i].slice(0, lot).includes(q.shape)))); if (lot === 5) assert.ok(D30.total(s) >= 16); }
  for (let seed = 0; seed < 40; seed++) { const guesses = [0, 1, 2, 3, 4, 5].map(word => { const s = D30.create(seed, '1', 2), h = D30.now(s), keep = h.word; D30.add(s, { id: 1, shape: D30.hand(s)[0], x: 4, y: 4, size: 2, rot: 0 }); h.word = word; try { D30.auto(s); } finally { h.word = keep; } return (s.done[0] || s).g[0]; }); assert.equal(new Set(guesses).size, 1); }
});
test('只添一笔：链接只带真人添的，原样读回，朋友能一笔笔猜；坏的链接、存档不要；最好成绩各记各的，随备份搬走', () => {
  const s = playOut(D30.create(5, '1', 1), sensible, knows), g = D30.unpack(D30.pack(s)); assert.equal(g.list.length, 3); assert.equal(g.total, [0, 2, 4].reduce((n, k) => n + D30.points(D30.holes(s)[k], s.done[k]), 0));
  const f = D30.accept(g); let n = 0; while (!D30.over(f)) { assert.ok(n++ < 30); if (D30.waiting(f) === 'draw') D30.auto(f); else D30.guess(f, [0, 1, 2, 3, 4, 5].find(w => !f.g.includes(w))); assert.deepEqual(D30.tidy(JSON.parse(JSON.stringify(f))), f); } f.done.forEach((d, i) => assert.ok(d.g.length <= D30.ink(g.list[i].p).length));
  for (const bad of ['#o=', '#o=1.', '#o=1.zz', '#o=2.x', D30.pack(s).slice(0, -1), D30.pack(s) + '.1', '#o=1.z0301o1o30']) assert.ok(D30.unpack(bad).error, bad); assert.equal(D30.unpack('#p=1'), null);
  for (const bad of [null, {}, { ...s, who: '3' }, { ...s, lot: 3 }, { ...s, done: [{ p: 'x', g: [] }] }, { ...D30.create(5, '1'), g: [1] }, { ...D30.create(5, 'gift'), gift: '1.zz' }]) assert.equal(D30.tidy(bad), null);
  assert.deepEqual(D30.best({ '1x2': 9, '2x1': 19, '3x1': 4, '2x5': '7' }), { '1x2': 9 }); const m = P30.merge({ stroke: { '1x2': 9 } }, P30.read(P30.pack({ stroke: { '1x2': 7, '2x1': 11 } }, '20261231')).data); assert.deepEqual(m.data.stroke, { '1x2': 9, '2x1': 11 }); assert.match(P30.tell(m.news).join(), /只添一笔/);
});

/* ---- 第 31 轮：人手一台 ---- */
const T31 = require('../js/table.js'), Q31 = require('../js/qr.js'), W31 = require('../js/words.js');
/* 一桌人从头打到尾，手机按顺时针递。say(画的人, 猜的人, 轮) 返回猜什么，不给就都猜中。 */
function table31(code, say = (a, b, k) => T31.deal(code)[k].targets[a]) {
  const { n, rounds } = T31.about(code), phones = Array.from({ length: n }, (_, i) => T31.create(code, i));
  for (let k = 0; k < rounds; k++) for (const s of phones) {
    assert.deepEqual(T31.turn(s), { stage: 'draw', seat: s.seat }); assert.equal(T31.guess(s, 1), false); assert.equal(T31.next(s), false);
    const g = T31.board(s); g.act(0, { type: 'start' }); g.act(0, { type: 'add', shape: 'rect', x: 2, y: 3 }, 500); g.act(0, { type: 'finish' }, 900); s.draw = g.save();
    for (let j = 1; j < n; j++) { const t = T31.turn(s); assert.deepEqual(t, { stage: 'guess', seat: (s.seat + j) % n }); assert.equal(T31.guess(s, 6), false); assert.ok(T31.guess(s, say(s.seat, t.seat, k))); assert.deepEqual(T31.tidy(JSON.parse(JSON.stringify(s))), s); }
    assert.equal(T31.turn(s).stage, 'reveal'); assert.equal(T31.guess(s, 1), false); assert.ok(T31.next(s));
  }
  return phones;
}
test('人手一台：桌号说明人数和词；同一桌号每台手机算出一样的主题；一个词最多两人领到；发题和新桌号发布后不能改', () => {
  for (let n = 2; n <= 6; n++) for (const alike of [false, true]) for (const seed of [0, 1, 899, 900, 4294967295]) { const c = T31.make(n, alike, seed), a = T31.about(c); assert.ok(T31.isCode(c)); assert.deepEqual([a.n, a.alike, a.rounds], [n, alike, n === 2 ? 5 : 3]); }
  let h = 0; for (let c = 1000; c <= 9999; c++) {
    const d = T31.deal(c), { n, alike, rounds } = T31.about(c); assert.equal(new Set(d.map(x => x.group)).size, rounds); for (const x of d) { assert.equal(W31.isAlike(x.group), alike); assert.equal(x.targets.length, n); for (const w of x.targets) assert.ok(x.targets.filter(y => y === w).length <= 2); }
    const next = T31.again(c); assert.ok(T31.isCode(next) && next !== c && next % 10 === c % 10); h = Math.imul(h, 31) + JSON.stringify([d, next]).split('').reduce((a, ch) => a * 31 + ch.charCodeAt(0) | 0, 0) | 0;
  }
  assert.equal(h, -1108374621); const seen = new Set(); let c = 1234; while (!seen.has(c)) { seen.add(c); c = T31.again(c); } assert.equal(seen.size, 900, '接连再来，900 桌以内不重样');
});
test('人手一台：各台手机走完，报数互相收齐，每一台算出的总分都一样；念错、念重、念成别桌的都不收', () => {
  for (const code of [1230, 1232, 4565, 7778, 9999 - 1]) {
    const { n, rounds } = T31.about(code), say = (a, b, k) => (a * 3 + b * 5 + k) % 3 ? T31.deal(code)[k].targets[a] : (a + b + k) % 2 ? T31.PASS : (T31.deal(code)[k].targets[a] + 1) % 6, phones = table31(code, say), nums = phones.map(s => T31.seal(code, s.seat, T31.hits(s)));
    const drew = phones.map(s => T31.hits(s).reduce((x, y) => x + y, 0)), saw = phones.map((_, b) => phones.reduce((sum, p, a) => sum + (a === b ? 0 : Array.from({ length: rounds }, (_, k) => say(a, b, k) === T31.deal(code)[k].targets[a]).filter(Boolean).length), 0));
    const totals = phones.map(s => { assert.equal(T31.total(s), null); assert.match(T31.take(s, nums[s.seat]).reason, /同一个座位/); nums.forEach((x, i) => { if (i !== s.seat) { assert.deepEqual(T31.take(s, ` ${x.slice(0, 3)} ${x.slice(3)}`), { ok: true, seat: i }); assert.match(T31.take(s, x).reason, /同一个座位|已经收过/); } }); assert.deepEqual(T31.tidy(JSON.parse(JSON.stringify(s))), s); return T31.total(s); });
    totals.forEach(t => assert.deepEqual(t, totals[0])); for (const r of totals[0].rows) assert.deepEqual([r.drew, r.saw, r.sum], [drew[r.seat], saw[r.seat], drew[r.seat] + saw[r.seat]]); assert.equal(totals[0].hits, drew.reduce((x, y) => x + y)); assert.equal(totals[0].of, n * (n - 1) * rounds);
    for (const x of nums) for (let i = 0; i < 6; i++) for (let d = 0; d < 10; d++) if (+x[i] !== d) assert.equal(T31.unseal(code, x.slice(0, i) + d + x.slice(i + 1)), null, '错一位就认得出');
    assert.equal(T31.unseal(code, '１２'), null); assert.ok(nums.filter(x => T31.unseal(code + 10, x)).length === 0, '别桌的不收');
  }
  for (const code of [1238, 1230]) { const { n, rounds } = T31.about(code), most = T31.seal(code, n - 1, Array(n - 1).fill(rounds)); assert.equal(most.length, 6); assert.deepEqual(T31.unseal(code, most).hits, Array(n - 1).fill(rounds)); }
});
test('人手一台：链接只有桌号；画到一半读得回；坏的链接和存档不要', () => {
  assert.deepEqual(T31.unpack(T31.pack(1234)), { code: 1234, error: '' }); for (const bad of ['#j=', '#j=1.', '#j=1.123', '#j=1.0123', '#j=2.1234']) assert.ok(T31.unpack(bad).error, bad); assert.equal(T31.unpack('#o=1'), null);
  const s = T31.create(1234, 2), g = T31.board(s); g.act(0, { type: 'start' }); g.act(0, { type: 'add', shape: 'arc', x: 2, y: 3 }, 500); s.draw = g.save(); const back = T31.tidy(JSON.parse(JSON.stringify(s))); assert.deepEqual(back, s); assert.equal(T31.board(back).view(0).boards[0].pieces.length, 1); assert.equal(T31.turn(back).stage, 'draw');
  assert.deepEqual(T31.tidy({ ...s, g: [1] }).g, [], '还没画完就不会有人猜过'); for (const bad of [null, {}, { ...s, v: 2 }, { ...s, code: 12 }, { ...s, seat: 4 }, { ...s, seat: '1' }, { ...s, done: [{ p: 'x', g: [1, 1, 1] }] }, { ...s, done: [{ p: '0', g: [1] }] }, { ...s, g: [9] }]) assert.equal(T31.tidy(bad), null);
});
test('二维码：大小、定位角、格式码都对，太长不画；用一种固定内容核对（内容已用别的软件扫过）', () => {
  assert.equal(Q31.make('x'.repeat(272)), null); assert.equal(Q31.make('字'.repeat(91)), null); for (const [len, n] of [[17, 21], [18, 25], [32, 25], [53, 29], [78, 33], [106, 37], [107, 41], [134, 41], [154, 45], [192, 49], [193, 53], [230, 53], [231, 57], [271, 57]]) assert.equal(Q31.make('a'.repeat(len)).length, n);
  const m = Q31.make('https://example.com/quhua/#j=1.1234'), n = m.length; for (const [r, c] of [[0, 0], [0, n - 7], [n - 7, 0]]) assert.deepEqual([0, 1, 2, 3].map(i => m[r + i].slice(c, c + 7).join('')), ['1111111', '1000001', '1011101', '1011101']);
  assert.equal(require('crypto').createHash('sha1').update(m.map(r => r.join('')).join('\n')).digest('hex').slice(0, 12), '1e76f38bb223');
});

/* ---- 第 32 轮：座位的名字、桌上册、添笔册 ---- */
const K32 = require('../js/keep.js'), C32 = require('../js/crowd.js'), E32 = require('../js/pact.js'), P32 = require('../js/backup.js');
test('人手一台：名字跟着链接走，原样读回；空着的叫几号；重名、改坏、人数不对的不要；六个最长的名字二维码也装得下', () => {
  assert.deepEqual(T31.call(['', '  '], 2), { names: null, error: '' }); assert.deepEqual(T31.call(['小 明', '', '一二三四五六'], 3).names, ['小明', '2号', '一二三四']); assert.match(T31.call(['小明', '小明'], 2).error, /都叫“小明”/); assert.match(T31.call(['2号', ''], 2).error, /都叫“2号”/); assert.equal(T31.call(['小明', '阿花', '小明'], 2).error, '');
  for (const list of [['小明', '阿花'], ['a', '', '<b>'], ['😀😁', '', '', '&"'], ['一二三四', '五六七八', '九十甲乙', '丙丁戊己', '庚辛壬癸', '子丑寅卯']]) {
    const { names } = T31.call(list, list.length), code = T31.make(list.length, false, 7), hash = T31.pack(code, names); assert.match(hash, /^#j=1\.\d{4}\.[\w-]+$/); assert.deepEqual(T31.unpack(hash), { code, names, error: '' }); assert.ok(Q31.make('https://ssttmkkw-hue.github.io/claude-zhuoyou-1230-4/' + hash));
    const other = T31.make(list.length === 6 ? 5 : list.length + 1, false, 7); assert.match(T31.unpack(hash.replace(String(code), String(other))).error, /不完整/); assert.match(T31.unpack(hash + '!').error, /不完整/);
    const st = T31.create(code, 1, names); assert.deepEqual(T31.tidy(JSON.parse(JSON.stringify(st))), st); assert.equal(T31.tidy({ ...st, names: names.slice(1) }), null); assert.equal(T31.tidy({ ...st, names: names.map(() => 'x') }), null);
  }
  assert.ok(T31.unpack('#j=1.1232.' + 'A'.repeat(141)).error); assert.equal('names' in T31.unpack('#j=1.1232'), false);
});
test('桌上册：打完一桌记一页，收齐报数后补上总分，还是那一页；数得对；坏的丢开；随备份搬走', () => {
  const code = 1232, names = ['小明', '阿花', '3号'], ans = (a, k) => T31.deal(code)[k].targets[a], phones = table31(code, (a, b, k) => b === 1 || k === 0 ? ans(a, k) : k === 1 ? T31.PASS : (ans(a, k) + 1) % 6), s = { ...phones[0], names };
  assert.equal(K32.ofDesk(T31.create(code, 0), '20270101'), null); const r = K32.ofDesk(s, '20270101'); assert.deepEqual(K32.desks.tidy(JSON.parse(JSON.stringify([r, r, null, {}]))), [r]); let o = K32.openDesk(r); assert.deepEqual([o.n, o.hits, o.of, o.total], [3, 4, 6, null]);
  assert.deepEqual(o.rounds[1].said.map(x => [x.seat, x.ok, x.word]), [[1, true, o.rounds[1].word], [2, false, '']]); assert.equal(o.rounds[2].said[1].word, o.rounds[2].words[(ans(0, 2) + 1) % 6]);
  phones.slice(1).forEach(p => assert.ok(T31.take(s, T31.seal(code, p.seat, T31.hits(p))).ok)); const full = K32.ofDesk(s, '20270102'), list = K32.desks.put(K32.desks.put([], r), full); assert.equal(full.id, r.id); assert.deepEqual(list, [{ ...full, d: '20270101' }]); o = K32.openDesk(list[0]); assert.deepEqual(o.total, T31.total(s));
  assert.deepEqual(K32.deskStats(list), { games: 1, drawings: 3, hits: 4, of: 6, fans: [{ name: '阿花', hit: 3, of: 3 }] }, '没写名字的不算进最懂你的人');
  for (const bad of [{ c: 99 }, { t: 3 }, { n: ['小明'] }, { g: full.g.slice(1) }, { g: [[9, 9], [0, 0], [0, 0]] }, { p: 'zz' }, { s: ['000000'] }, { d: 'x' }, { id: '' }]) assert.deepEqual(K32.desks.tidy([{ ...full, ...bad }]), [], JSON.stringify(bad));
  const qs = K32.deskQuiz(list, 3); assert.equal(qs.length, 3); assert.deepEqual(K32.deskQuiz(list, 3), qs); for (const q of qs) { assert.equal(q.options.length, 4); assert.equal(new Set(q.options).size, 4); assert.ok(o.rounds.some(x => x.word === q.options[q.answer] && q.tell.includes(x.word))); assert.ok(!q.ask.includes(q.options[q.answer])); }
  const arts = K32.arts(list); assert.deepEqual(arts.map(a => a.who), ['小明', '小明', '小明']); const twin = C32.kinds([], [], [], [...arts, { ...arts[0], p: arts[0].p + 'x' }]); assert.deepEqual(twin.map(x => [x.word, x.arts.length]), [[arts[0].word, 2]]);
  const { data, news } = P32.merge({}, P32.read(P32.pack({ desks: list }, '20270103')).data); assert.deepEqual(data.desks, list); assert.deepEqual(P32.tell(news), ['桌上册多 1 桌']); assert.deepEqual(P32.tell(P32.merge(data, data).news), []);
  assert.equal(K32.desks.tidy(Array.from({ length: 70 }, (_, i) => ({ ...full, id: 'a' + i }))).length, K32.desks.MAX);
});
test('添笔册：两个人打完才记，和机器打的不记；先猜成什么、得分都对；坏的丢开；重猜先只给看第一笔', () => {
  const seed = 9, s = D30.create(seed, 'duo', 5); while (!D30.over(s)) { const h = D30.now(s), k = s.done.length; if (k === 5) { D30.skip(s); continue; } if (D30.waiting(s) === 'draw') assert.ok(D30.add(s, { id: 1, shape: 'line', x: 2 + s.g.length, y: 3, size: 1, rot: 0 }).ok); else D30.guess(s, k === 1 && !s.g.length ? (h.word + 1) % 6 : h.word); }
  assert.equal(K32.ofTouch({ ...s, who: '1' }, ['小明', '阿花'], '20270101'), null); assert.equal(K32.ofTouch(D30.create(seed, 'duo'), ['小明', '阿花'], '20270101'), null); const r = K32.ofTouch(s, ['小明', '阿花'], '20270101'), o = K32.openTouch(r);
  assert.deepEqual(K32.touches.tidy(JSON.parse(JSON.stringify([r, r, 1]))), [r]); assert.deepEqual([o.total, o.full], [D30.total(s), 18]); assert.deepEqual(o.holes.map(h => h.points), [3, 2, 3, 3, 3, 0]); assert.equal(o.holes[1].wrong.length, 1); assert.deepEqual(o.holes.map(h => h.by), [0, 1, 0, 1, 0, 1]); assert.deepEqual(K32.touchStats([r]), { games: 1, best: 14, one: 4, of: 5 });
  for (const bad of [{ n: ['小明', '小明'] }, { n: ['小明'] }, { e: -1 }, { l: 3 }, { p: r.p.slice(1) }, { g: r.g.map(() => []), p: r.p.map(() => '0') }, { p: r.p.map(() => 'zz') }]) assert.deepEqual(K32.touches.tidy([{ ...r, ...bad }]), [], JSON.stringify(bad));
  const qs = K32.touchQuiz([r], 4); assert.equal(qs.length, 5); for (const q of qs) { assert.equal(new Set(q.options).size, 4); assert.equal(q.pieces.filter(p => p.by !== 5).length, 1); assert.ok(q.all.length >= q.pieces.length); assert.ok(!q.ask.includes(q.options[q.answer])); }
  assert.equal(E32.crews([r, { ...r, id: 'b', n: ['阿花', '小明'] }]).length, 1); const { data, news } = P32.merge({}, P32.read(P32.pack({ touches: [r] }, '20270103')).data); assert.deepEqual(data.touches, [r]); assert.deepEqual(P32.tell(news), ['添笔册多 1 局']);
});

/* ---- 第 33 轮：一桌的画凑到一起、人手一台限怎么画 ---- */
const L33 = require('../js/wall.js'), S33 = require('../js/shapes.js'), G33 = require('../js/game.js'), M33 = require('../js/match.js');
/* 一桌人打完，每人每轮画 many 件，随手放、随手转，猜得有对有错。 */
function party33(code, many, seed = 1) {
  const { n, rounds } = T31.about(code), rnd = G33.rng(seed), pick = k => Math.floor(rnd() * k);
  return Array.from({ length: n }, (_, i) => { const s = T31.create(code, i); for (let k = 0; k < rounds; k++) { const g = T31.board(s), kit = T31.limit(code, k).kit || S33.SHAPE_IDS; g.act(0, { type: 'start' }); for (let j = 0; j < many; j++) { g.act(0, { type: 'add', shape: kit[pick(kit.length)], x: pick(6), y: pick(6) }, 500 + j * 9); const id = (g.view(0).boards[0].pieces.at(-1) || {}).id; for (let r = pick(4); r--;) g.act(0, { type: 'rotate', id }, 503 + j * 9); } g.act(0, { type: 'finish' }, 9000); s.draw = g.save(); for (let j = 1; j < n; j++) T31.guess(s, pick(3) ? T31.deal(code)[k].targets[i] : pick(7) - 1); T31.next(s); } return s; });
}
test('人手一台：五位桌号说明怎么限，全桌一样；四位的照旧；链接和报数也认；限制发布后不能改', () => {
  assert.deepEqual(T31.limit(1234, 0), {}); let h = 0;
  for (let rule = 1; rule < T31.RULES.length; rule++) for (const n of [2, 6]) { const c = T31.make(n, false, 77, rule), a = T31.about(c); assert.deepEqual([T31.isCode(c), a.n, a.rule, String(c).length], [true, n, rule, 5]); assert.equal(T31.about(T31.again(c)).rule, rule); assert.deepEqual(T31.unpack(T31.pack(c)), { code: c, error: '' }); assert.deepEqual(T31.unseal(c, T31.seal(c, 1, Array(n - 1).fill(1))).hits, Array(n - 1).fill(1)); for (let k = 0; k < a.rounds; k++) h = Math.imul(h, 31) + [...JSON.stringify([T31.limit(c, k), T31.deal(c)[k]])].reduce((x, ch) => Math.imul(x, 31) + ch.charCodeAt(0) | 0, 0) | 0; }
  assert.equal(h, 1002411568); for (const bad of [10000, 10999, 61234, 999, 1234.5]) assert.equal(T31.isCode(bad), false, bad);
  const at = rule => { const s = T31.create(T31.make(3, false, 7, rule), 0), g = T31.board(s); g.act(0, { type: 'start' }); return g; }, add = (g, n) => Array.from({ length: n }, (_, i) => g.act(0, { type: 'add', shape: 'line', x: i, y: 2 }, 100 + i).ok).filter(Boolean).length;
  assert.equal(at(1).view(0).limit, 90000); assert.equal(add(at(2), 5), 3); assert.equal(add(at(3), 5), 2); assert.equal(at(4).view(0).kit.length, 2);
});
test('全桌的画：每份压成链接再读回，一件不差；最满的也放得进二维码；改坏一个字、换桌号的不要', () => {
  for (const [n, rule] of [[2, 0], [2, 1], [3, 2], [4, 3], [6, 0], [6, 4], [5, 5]]) { const code = T31.make(n, n === 4, 77, rule); for (const s of party33(code, 8, n)) { const x = L33.mine(s), h = L33.pack(code, x); assert.deepEqual(L33.unpack(h), { code, part: x, error: '' }); assert.ok(Q31.make('https://ssttmkkw-hue.github.io/claude-zhuoyou-1230-4/' + h), '放得下'); assert.equal(L33.number(code, x), T31.seal(code, s.seat, T31.hits(s))); assert.ok(!/[-_.]$/.test(h)); } }
  const code = 1232, x = L33.mine(party33(code, 0)[1]), h = L33.pack(code, x); assert.deepEqual(L33.unpack(h).part.p, '0_0_0'); assert.equal(L33.unpack('#j=1.1234'), null); assert.equal(L33.mine(T31.create(code, 0)), null); assert.match(L33.unpack('#k=2.x').error, /版本不同/);
  const full = L33.pack(code, L33.mine(party33(code, 5)[1])); for (let i = 5; i < full.length; i++) for (const c of ['0', '3', 'Q', '.']) if (full[i] !== c) assert.ok(L33.unpack(full.slice(0, i) + c + full.slice(i + 1)).error, i + c); for (const bad of ['#k=', '#k=1', full.slice(0, -1), full + '1', full.replace('1232', '1234')]) assert.ok(L33.unpack(bad).error, bad);
});
test('全桌的画：扫齐了，每台手机算出的总分和念六位数一样；挑出来说的几幅属实；没有自己那桌时先收着，隔夜和别桌的不算', () => {
  for (const code of [1230, 1232, 1239, 21234]) for (const seed of [1, 2, 3]) {
    const { n, rounds } = T31.about(code), all = party33(code, 3, seed), parts = all.map(L33.mine), o = L33.open(code, parts), me = all[0]; for (const s of all.slice(1)) T31.take(me, T31.seal(code, s.seat, T31.hits(s))); assert.deepEqual(o.total, T31.total(me)); assert.deepEqual(o.lack, []); assert.equal(o.rounds.length, rounds); o.rounds.forEach((r, k) => assert.deepEqual(r.pics.map(p => p.word), T31.deal(code)[k].targets.map(w => W31.at(T31.deal(code)[k].group).words[w].name)));
    const half = L33.open(code, parts.slice(1)); assert.deepEqual([half.total, half.lack], [null, [0]]);
    for (const p of o.prizes) { const a = p.pics[0]; if (p.kind === 'fooled') assert.equal(a.said.filter(y => !y.ok && y.word === p.word).length, p.m); if (p.kind === 'twin') assert.ok(p.pics.length === 2 && p.pics[1].word === a.word && p.pics[1].k === a.k); if (p.kind === 'clear') assert.equal(a.ok, n - 1); if (p.kind === 'lost') assert.equal(a.ok, 0); } const ids = o.prizes.flatMap(p => p.pics.map(x => x.k + '.' + x.seat)); assert.equal(new Set(ids).size, ids.length);
  }
  const [a, b] = party33(1232, 2).map(L33.mine), now = 1e12; let box = L33.hold(null, 1232, b, now); box = L33.hold(box, 1232, a, now + 5); box = L33.hold(JSON.parse(JSON.stringify(box)), 1232, b, now + 9); assert.deepEqual(L33.held(box, 1232, now + 9), [a, b]); assert.deepEqual(L33.held(box, 1242, now + 9), []); assert.deepEqual(L33.held(box, 1232, now + 13 * 3600e3), []); assert.equal(L33.hold(box, 1242, a, now + 9).l.length, 1); assert.deepEqual(L33.held({ c: 1232, at: now, l: [{ t: 9 }, null, a] }, 1232, now), [a]);
});
test('桌上册：扫到别人的画就记进那一页，再记一次也不丢；重猜和几种画法用得上；坏的丢开；从备份能补全', () => {
  const code = 1232, all = party33(code, 3, 5), [a, b, c] = all.map(L33.mine), r = K32.ofDesk({ ...all[0], names: ['小明', '阿花', '老王'] }, '20270101'); assert.equal(K32.join(r, a), r, '自己座位的不收');
  const half = K32.join(r, b), full = K32.join(half, c); assert.deepEqual(K32.wall(full), [a, b, c]); assert.deepEqual(K32.openDesk(full).total, L33.open(code, [a, b, c]).total); assert.equal(K32.openDesk(half).total, null); assert.deepEqual(K32.desks.tidy(JSON.parse(JSON.stringify([full]))), [full]); assert.deepEqual(K32.join(full, b).s.slice().sort(), full.s.slice().sort());
  assert.deepEqual(K32.wall(K32.desks.put([full], r)[0]), [a, b, c], '只补总分时，扫到的画还在'); for (const bad of [{ o: [] }, { o: [a] }, { o: [b, b] }, { o: [{ ...b, p: 'zz' }] }, { o: 'x' }]) assert.deepEqual(K32.desks.tidy([{ ...full, ...bad }]), [], JSON.stringify(bad));
  assert.equal(K32.arts([full]).length, 9); assert.ok(K32.arts([full]).some(x => x.who === '老王')); const asks = [1, 2, 3, 4, 5].flatMap(s => K32.deskQuiz([full], s)); assert.ok(asks.some(q => /阿花|老王/.test(q.ask))); for (const q of asks) { assert.equal(new Set(q.options).size, 4); assert.ok(q.tell.includes(q.options[q.answer])); }
  const { data, news } = P32.merge({ desks: [half] }, P32.read(P32.pack({ desks: [full] }, '20270103')).data); assert.deepEqual(K32.wall(data.desks[0]), [a, b, c]); assert.deepEqual(P32.tell(news), ['桌上册有 1 桌补上了别人的画']); assert.deepEqual(P32.tell(P32.merge(data, data).news), []);
});

/* ---- 第 34 轮：认二维码、最妙的一幅 ---- */
const X34 = require('../js/scan.js');
/* 把码画成一张照片：转个角度、近大远小、糊一点、有噪点、一边亮一边暗，背景有杂色。 */
function snap34(m, rnd, { rot = 0, yaw = 0, pitch = 0, fill = .75, noise = 0, grad = 0, blur = 0 } = {}) {
  const W = 480, n = m.length, s = fill * W / 2, c = Math.cos(rot), d = Math.sin(rot), out = new Uint8ClampedArray(W * W * 4); let g = new Float32Array(W * W);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { let v = 0; for (const o of [.25, .75]) { const X = (x + o - W / 2) / s, Y = (y + o - W / 2) / s, z = 1 + yaw * X + pitch * Y, u = Math.floor(((X * c + Y * d) / z + 1) * n / 2), w = Math.floor(((Y * c - X * d) / z + 1) * n / 2); v += u >= -4 && w >= -4 && u < n + 4 && w < n + 4 ? m[w] && m[w][u] ? 45 : 215 : (x >> 5) + (y >> 5) & 1 ? 120 : 70; } g[y * W + x] = v / 2 * (1 - grad * x / W); }
  while (blur--) for (const st of [1, W]) { const h = g.slice(); for (let i = W; i < g.length - W; i++) g[i] = (h[i - st] + 2 * h[i] + h[i + st]) / 4; }
  g.forEach((v, i) => { out.fill(v + (rnd() + rnd() - 1) * noise, i * 4, i * 4 + 3); out[i * 4 + 3] = 255; }); return X34.read(out, W, W);
}
test('认二维码：自己画的每一型都读得回；转着、斜着、糊的、有噪点的也行；污了一角能补；不是码的不乱认', () => {
  const rnd = G.rng(34), text = n => Array.from({ length: n }, () => 'ABCxyz019-_.#/'[Math.floor(rnd() * 14)]).join(''), sizes = [17, 32, 53, 78, 106, 134, 154, 192, 230, 271];
  for (const n of sizes) { const t = text(n), m = Q31.make(t); assert.equal(snap34(m, rnd), t, n + ' 字节'); for (const k of [1, 2, 3]) assert.equal(snap34(m, rnd, { rot: k * Math.PI / 2 }), t, n + ' 转 ' + k); }
  let ok = 0, all = 0; for (const n of sizes) for (let i = 0; i < 8; i++) { const t = text(n), r = snap34(Q31.make(t), rnd, { rot: rnd() - .5, yaw: (rnd() - .5) * .16, pitch: (rnd() - .5) * .16, fill: .6 + rnd() * .1, noise: 24, grad: .35, blur: 1 }); all++; ok += r === t; assert.ok(r === null || r === t, '宁可认不出，也不认错'); } assert.ok(ok / all > .9, `${ok}/${all}`);
  const t = '小明画的 ' + text(60), m = Q31.make(t), dirty = m.map(r => r.slice()); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) dirty[14 + i][18 + j] ^= 1; assert.equal(snap34(dirty, rnd), t); for (let i = 9; i < 28; i++) for (let j = 9; j < 28; j++) dirty[i][j] ^= rnd() > .5; assert.equal(snap34(dirty, rnd), null);
  for (let i = 0; i < 6; i++) assert.equal(snap34(Array.from({ length: 29 }, () => Array.from({ length: 29 }, () => rnd() > .5 ? 1 : 0)), rnd), null); assert.equal(X34.read(new Uint8ClampedArray(20 * 20 * 4), 20, 20), null);
});
test('最妙的一幅：只能选手上有、落过笔的；再记一次、搬家都留着；坏的丢开', () => {
  const all = party33(1232, 3, 5), [, b, c] = all.map(L33.mine), r = K32.ofDesk(all[0], '20270101'), full = K32.join(K32.join(r, b), c), k = c.p.split('_').findIndex(p => p !== '0'), s = K32.star(full, k, 2); assert.deepEqual(s.b, [k, 2]); assert.equal(K32.starOf(s).word, L33.open(1232, [c]).rounds[k].pics[0].word); assert.equal(K32.starOf(full), null);
  assert.equal(K32.star(r, k, 2), r, '没扫到的不能选'); assert.equal(K32.star(full, 9, 0), full); assert.deepEqual(K32.desks.tidy(JSON.parse(JSON.stringify([s]))), [s]); assert.deepEqual(K32.desks.put([s], r)[0].b, [k, 2]); for (const bad of [[k], [k, 7], 'x', [9, 0], null]) assert.deepEqual(K32.desks.tidy([{ ...full, b: bad }]), [], JSON.stringify(bad));
  const { data, news } = P32.merge({ desks: [full] }, P32.read(P32.pack({ desks: [s] }, '20270103')).data); assert.deepEqual(data.desks[0].b, [k, 2]); assert.deepEqual(P32.tell(news), []); assert.deepEqual(P32.merge({ desks: [r] }, { desks: [s] }).data.desks[0].b, [k, 2]);
});

/* ---- 第 35 轮：面对面、拆开的二维码 ---- */
const F35 = require('../js/facing.js'), E35 = require('../js/pact.js');
/* 打完一局：两个人各放几件。plan(k, i, 对面的词) 返回 [猜第几个词, 第几毫秒]，null 是不猜。 */
function play35(code, plan, names) {
  const s = F35.create(code, names);
  for (let k = 0; k < F35.ROUNDS; k++) {
    const r = F35.round(s), kit = r.view(0).kit || S33.SHAPE_IDS, w = [0, 1].map(i => r.view(i).target); assert.ok(r.start(-3000).ok);
    for (const i of [0, 1]) for (let j = 0; j < 2; j++) assert.ok(r.act(i, { type: 'add', shape: kit[j % kit.length], x: 1 + j * 3, y: 2 + i }, 500 + j).ok);
    [0, 1].map(i => [i, plan(k, i, w[1 - i])]).filter(x => x[1]).sort((a, b) => a[1][1] - b[1][1]).forEach(([i, [g, t]]) => assert.ok(r.guess(i, g, t).ok)); r.advanceTo(90000); assert.ok(F35.next(s, r));
  }
  return s;
}
test('面对面：两块画板互不相干；猜一次就定；都猜过就收盘；前 20 秒 2 分，之后 1 分；到点拒收', () => {
  const s = F35.create(F35.make(false, 77)), r = F35.round(s), [a, b] = [r.view(0).target, r.view(1).target]; assert.equal(r.guess(0, b, 0).ok, false, '还没开画'); assert.ok(r.start(-3000).ok); assert.equal(r.start(-3000).ok, false); assert.equal(r.act(0, { type: 'add', shape: 'circle', x: 2, y: 2 }, -1).ok, false, '倒数时不能画');
  assert.ok(r.act(0, { type: 'add', shape: 'circle', x: 2, y: 2 }, 10).ok); assert.ok(r.act(1, { type: 'add', shape: 'tri', x: 4, y: 4 }, 10).ok); assert.equal(r.view(0).pieces[0].shape, 'circle'); assert.equal(r.view(0).theirs[0].shape, 'tri'); assert.equal(r.view(1).theirs[0].shape, 'circle'); assert.equal(r.act(0, { type: 'finish' }, 11).ok, false);
  assert.ok(r.guess(0, b, 19999).ok); assert.equal(r.guess(0, b, 20000).ok, false); assert.ok(!JSON.stringify(r.view(1)).includes('"guess":')); assert.deepEqual(r.view(1).guessed, [true, false]); assert.equal(r.view(1).mine, null); assert.ok(r.act(0, { type: 'add', shape: 'line', x: 1, y: 1 }, 20100).ok, '猜过还能画'); assert.equal(r.guess(1, 6, 20200).ok, false);
  assert.ok(r.guess(1, a, 20000 + 300).ok); assert.equal(r.phase, 'reveal'); assert.deepEqual(r.view(0).result.map(x => x.points), [2, 1]); assert.equal(r.act(0, { type: 'undo' }, 20400).ok, false);
  const late = F35.round(F35.create(F35.make(false, 77))); late.start(-3000); assert.ok(late.guess(0, b, 44999).ok); assert.equal(late.guess(1, a, 45000).ok, false); assert.equal(late.phase, 'reveal'); assert.deepEqual(late.view(0).result.map(x => [x.guess, x.points]), [[b, 1], [F35.NONE, 0]]);
  const slow = F35.round(F35.create(F35.make(false, 77, 1))); slow.start(-6000); slow.guess(0, slow.view(1).target, 39999); slow.guess(1, slow.view(0).target, 40000); assert.deepEqual(slow.view(0).result.map(x => x.points), [2, 1], '慢慢画同比放大');
});
test('面对面：揭晓前看不出对面的词；换掉对面的词和猜的，自己这边看到的不变', () => {
  const code = F35.make(false, 5), s = F35.create(code), r = F35.round(s); r.start(-3000); r.act(1, { type: 'add', shape: 'arc', x: 3, y: 3 }, 100); const before = JSON.stringify(r.view(0)); r.guess(1, 2, 200); const x = r.view(0); assert.deepEqual(x.guessed, [false, true]); assert.equal(x.result, null);
  const y = F35.round(s); y.start(-3000); y.act(1, { type: 'add', shape: 'arc', x: 3, y: 3 }, 100); assert.equal(JSON.stringify(y.view(0)), before); y.guess(1, 4, 200); assert.equal(JSON.stringify(y.view(0)), JSON.stringify(x)); assert.ok(!('target' in x.words)); assert.ok(!Object.keys(x).some(k => /answer|secret/.test(k)));
});
test('面对面：存到一半能接上，两边的画、猜的和时间都在；坏档不要；六种限制都走得完', () => {
  for (let rule = 0; rule < 6; rule++) { const s = play35(F35.make(rule === 2, 77, rule), (k, i, w) => k === 1 ? null : [i ? w : (w + k % 2) % 6, 3000 + i], ['小明', '阿花']); assert.ok(F35.over(s)); assert.deepEqual(F35.tidy(JSON.parse(JSON.stringify(s))), s, rule); const t = F35.total(s), all = F35.rounds(s).flatMap(r => r.each); assert.equal(t.hits, all.filter(x => x.ok).length); assert.equal(t.points, t.hits * 2); assert.equal(all.filter(x => !x.said).length, 2); assert.ok(t.points <= F35.FULL); }
  const s = F35.create(F35.make(true, 9)), r = F35.round(s); r.start(-3000); r.act(0, { type: 'add', shape: 'rect', x: 2, y: 2 }, 50); r.act(1, { type: 'add', shape: 'line', x: 4, y: 2 }, 60); r.guess(1, 3, 900); r.advanceTo(1500); s.draw = r.save(); const back = F35.tidy(JSON.parse(JSON.stringify(s))), z = F35.round(back); assert.deepEqual(z.view(0), r.view(0)); assert.deepEqual(z.view(1), r.view(1)); assert.equal(z.guess(1, 2, 1600).ok, false); assert.ok(z.guess(0, 2, 1600).ok); assert.equal(z.phase, 'reveal');
  back.draw = z.save(); assert.deepEqual(F35.round(F35.tidy(JSON.parse(JSON.stringify(back)))).view(0).result, z.view(0).result, '停在揭晓页也接得上');
  assert.equal(F35.tidy(null), null); assert.equal(F35.tidy({ ...s, code: 1232 }), null, '三个人的桌号不行'); assert.equal(F35.tidy({ ...s, names: ['甲甲', '甲甲'] }), null); assert.equal(F35.tidy({ ...s, done: [{ p: '0_0', g: [1, 9], t: [1, 1] }] }), null); assert.equal(F35.tidy({ ...s, draw: { d: [{ acts: [[0, { type: 'x' }]], t: 1 }, { acts: [], t: 1 }], g: [null, null], t: [null, null] } }).draw, null, '坏的一轮重画');
});
test('面对面：打完收进默契册，没猜的写明白，也不拿来当选项；搬家还在', () => {
  const s = play35(F35.make(false, 31), (k, i, w) => i && k < 2 ? null : [k === 3 ? (w + 1) % 6 : w, 5000 + i], ['小明', '阿花']), p = F35.page(s, '20270101'), t = F35.total(s); assert.equal(F35.page(F35.create(s.code), '20270101'), null);
  assert.deepEqual(E35.tidy(JSON.parse(JSON.stringify([p]))), [p]); assert.equal(E35.hits(p), t.hits); assert.equal(p.a.filter(x => x === E35.NONE).length, 2); const i = p.a.indexOf(E35.NONE); assert.equal(i % 2, 0, '第 1 席没猜，记在第 0 席的画上'); assert.match(E35.tellOf(p, i), /小明画的.+，阿花没来得及猜/);
  for (const q of [...E35.quiz(p), ...[1, 2, 3, 4].flatMap(x => E35.revisit([p], x))]) assert.ok(!q.options.includes(E35.NONE)); assert.equal(E35.put([p], F35.page(s, '20270102')).length, 1); assert.equal(P32.merge({ mates: [] }, P32.read(P32.pack({ mates: [p] }, '20270103')).data).data.mates[0].f, 1);
  const rs = F35.rounds(s); rs.forEach((r, k) => assert.deepEqual([p.w[k * 2], p.w[k * 2 + 1]], r.words));
});
test('拆开的二维码：每张 33 格以内；先后打乱、重复都凑得齐；两个人的混着扫也分得清；坏一张就重来', () => {
  const rnd = G.rng(35); for (const code of [1230, 1232, 1238]) for (const many of [0, 4, 8]) {
    const [a, b] = party33(code, many, 3).map(L33.mine).map(x => L33.pack(code, x)), pa = L33.split(a), pb = L33.split(b), bag = {}; for (const t of [...pa, ...pb]) assert.ok(Q31.make(t).length <= 33, t.length + ' 字节'); const got = []; for (const t of G.shuffled([...pa, ...pb, ...pa, ...pb], rnd)) { const x = L33.gather(bag, t); if (x.hash) got.push(x.hash); } assert.deepEqual(got.sort(), [a, b].sort()); assert.deepEqual(L33.gather(bag, pa[0]), { done: true });
  }
  const h = L33.pack(1230, L33.mine(party33(1230, 6)[0])), l = L33.split(h), bag = {}; assert.equal(L33.gather(bag, h), null); assert.equal(L33.gather(bag, '#h=1234567.3.2.abc'), null); L33.gather(bag, l[0].slice(0, -1) + (l[0].endsWith('0') ? '1' : '0')); let last; for (const t of l.slice(1)) last = L33.gather(bag, t); assert.equal(last.have, 0); for (const t of l) last = L33.gather(bag, t); assert.equal(last.hash, h);
  assert.equal(snap34(Q31.make(l[0]), rnd, { yaw: .1, noise: 20 }), l[0]);
});
