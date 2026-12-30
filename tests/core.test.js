// 运行：node --test tests/core.test.js
const test = require('node:test'), assert = require('node:assert');
const S = require('../js/shapes.js'), W = require('../js/words.js'), G = require('../js/game.js');
const started = (o = { seed: 7, group: 0 }) => { const g = G.createGame(o); g.act(0, { type: 'start' }); return g; };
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
  g.act(0, { type: 'add', shape: 'circle', x: 1, y: 1 }); g.act(0, { type: 'finish' });
  for (const a of [{ type: 'undo' }, { type: 'remove', id: 1 }, { type: 'guess', to: 1, word: 0 }, { type: 'finish' }]) assert.equal(g.act(0, a).ok, false);
});
test('揭晓前视图不含他人词号与暗猜，揭晓后才公开', () => {
  const g = started(); const o = g.view(1).target;
  g.act(1, { type: 'guess', to: 2, word: [0, 1, 2, 3, 4, 5].find(i => i !== o) });
  const v = g.view(0);
  assert.deepEqual(Object.keys(v).sort(), ['answers', 'boards', 'canUndo', 'groupName', 'guesses', 'locked', 'phase', 'seat', 'seq', 'target', 'words']);
  assert.equal(v.answers, null); assert.deepEqual(v.guesses, {});
  for (const b of v.boards) assert.deepEqual(Object.keys(b).sort(), ['locked', 'pieces']);
  g.reveal(); assert.equal(new Set(g.view(0).answers).size, 3);
});
test('同种子同局面；机器画完即停', () => {
  const run = () => { const g = started({ seed: 42 }); while (g.drawStep(1)); while (g.drawStep(2)); assert.equal(g.drawStep(1), false); return JSON.stringify(g.view(1)); };
  assert.equal(run(), run());
});
