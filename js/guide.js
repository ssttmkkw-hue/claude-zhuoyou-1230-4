/* 上手练习：不计时、不计分、不存档，用真正的作画台走一遍。这里只判断做到哪一步、该提示什么，不碰页面。 */
(function (root) {
  'use strict';
  const G = root.QH && root.QH.game || require('./game.js');
  const AT = 20000; // 时间停在这一刻，甲乙的画已经成形

  /* 固定局面：你画房子，甲画大树，乙画雪人。 */
  function create() {
    const g = G.createGame({ seed: 2, group: 0, targets: [0, 1, 3] });
    g.act(0, { type: 'start' }); g.advanceTo(AT);
    return g;
  }
  const DONE = [ // 依次为：放一件、放大、再放一件、猜甲
    v => v.boards[0].pieces.length > 0,
    v => v.boards[0].pieces.some(p => p.size > 2),
    v => v.boards[0].pieces.length > 1,
    v => v.guesses[1] !== undefined
  ];
  const STEPS = DONE.length + 1; // 最后一步是收笔
  /* 做到第几步。只进不退，删掉图元也不用重来。 */
  function step(view, prev) {
    let i = prev || 0; while (i < DONE.length && DONE[i](view)) i++;
    return i;
  }
  /* 当前该说的话。ui：tool 选着的工具，sel 是否选中图元，folded 图元栏是否被收起（矮屏）。
     cue 为要突出的按钮，spot 为建议落笔的格子。 */
  function advise(i, ui) {
    const say = (text, cue, spot) => ({ text: `${i + 1}/${STEPS} ${text}`, cue: cue || '', spot: spot || null });
    if (i === 0) return ui.tool === 'rect' ? say('点亮着的格子，放下墙', '', [2, 4]) : say('先画墙：点“矩形”', '[data-tool=rect]');
    if (i === 1) return ui.sel ? say('墙太小，点“放大”', '[data-do=bigger]') : say('点一下画里的墙，选中它');
    if (i === 2) return ui.tool === 'tri' ? say('点亮着的格子，放下屋顶', '', [2, 2]) : ui.folded ? say('再加屋顶：点“加图元”', '[data-do=cancel]') : say('再加屋顶：点“三角”', '[data-tool=tri]');
    if (i === 3) return say('点开甲的画，猜一个词', '.rival[data-seat="1"]');
    return say('画完了，按住右上角收笔', '#finish');
  }
  const api = { AT, STEPS, create, step, advise };
  root.QH = Object.assign(root.QH || {}, { guide: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
