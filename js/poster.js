/* 战绩图：把总榜画成一张竖长的图，供长按保存或转发。只在本机画布上画，不上传。
   data 为 { title, lines, cols, cells: [{ pieces, color, word, note }], inks, foot }，cap 为画下面留多高写字，不写 note 时可以矮些；inks 为各席的颜色，接力画按放的人上色；lines 的每行是若干 { text, color }。 */
(function (root) {
  'use strict';
  const S = root.QH && root.QH.shapes || require('./shapes.js');
  const W = 750, PAD = 36, GAP = 18, HEAD = 150, LINE = 52, CAP = 84, FOOT = 80;

  /* 每格的位置和整张图的高度。 */
  function layout({ lines, cols, cells, cap = CAP }) {
    const side = Math.floor((W - PAD * 2 - GAP * (cols - 1)) / cols), top = HEAD + lines.length * LINE + 24;
    return { w: W, h: top + Math.ceil(cells.length / cols) * (side + cap + GAP) + FOOT, side, top, at: cells.map((_, i) => ({ x: PAD + i % cols * (side + GAP), y: top + Math.floor(i / cols) * (side + cap + GAP) })), cap };
  }
  function render(data, font) {
    const L = layout(data), c = document.createElement('canvas'), g = c.getContext('2d'); c.width = L.w; c.height = L.h;
    /* 写一行字，太长就缩小字号，不截断。 */
    const write = (text, x, y, size, color, max, bold) => {
      const set = s => { g.font = `${bold ? '700 ' : ''}${s}px ${font}`; return g.measureText(text).width; };
      const wide = set(size); if (wide > max) set(Math.floor(size * max / wide));
      g.fillStyle = color; g.fillText(text, x, y);
    };
    g.fillStyle = '#dfe8ee'; g.fillRect(0, 0, L.w, L.h); g.textBaseline = 'middle';
    write('抢画快猜', PAD, 48, 26, '#536579', W - PAD * 2); write(data.title, PAD, 104, 52, '#17263a', W - PAD * 2, true);
    data.lines.forEach((row, i) => { const part = (W - PAD * 2) / row.length; row.forEach((t, j) => write(t.text, PAD + j * part, HEAD + i * LINE + LINE / 2, 30, t.color, part - 12, true)); });
    data.cells.forEach((cell, i) => {
      const { x, y } = L.at[i], k = L.side / 6.3;
      g.fillStyle = '#fff'; g.fillRect(x, y, L.side, L.side + L.cap);
      g.save(); g.translate(x + .15 * k, y + .15 * k); g.scale(k, k); g.lineWidth = .17; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = g.fillStyle = cell.color;
      for (const p of cell.pieces) {
        const path = new Path2D(S.pathOf(p)); g.strokeStyle = g.fillStyle = p.by === undefined ? cell.color : data.inks[p.by];
        if (p.shape !== 'line' && p.shape !== 'arc') { g.globalAlpha = .1; g.fill(path); g.globalAlpha = 1; }
        g.stroke(path);
      }
      g.restore();
      write(cell.word, x + 12, y + L.side + 24, 30, '#17263a', L.side - 24, true); if (cell.note) write(cell.note, x + 12, y + L.side + 60, 22, '#536579', L.side - 24);
    });
    write(data.foot, PAD, L.h - FOOT / 2, 24, '#536579', W - PAD * 2);
    return c;
  }
  const api = { layout, render };
  root.QH = Object.assign(root.QH || {}, { poster: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
