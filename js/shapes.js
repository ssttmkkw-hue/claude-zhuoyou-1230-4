/* 图元几何：只含规则与形状参数，不接触词语或局面。坐标为 6×6 网格，y 向下。 */
(function (root) {
  'use strict';
  const GRID = 6, MAX_PIECES = 8, MIN_SIZE = 1, MAX_SIZE = 5, SIZE_STEP = 0.5;
  const SHAPES = {
    circle: { name: '圆', w: 1, h: 1 },
    line: { name: '线', w: 1, h: 0 },
    tri: { name: '三角', w: 1, h: 0.8 },
    rect: { name: '矩形', w: 1, h: 0.6 },
    arc: { name: '弧', w: 1, h: 0.5 }
  };
  const SHAPE_IDS = Object.keys(SHAPES);

  /* 未平移的轮廓点；绘制、边界和后续识别共用同一份几何。 */
  function localPoints(p) {
    const s = p.size, d = SHAPES[p.shape], w = s * d.w / 2, h = s * d.h / 2;
    let pts;
    if (p.shape === 'line') pts = [[-w, 0], [w, 0]];
    else if (p.shape === 'rect') pts = [[-w, -h], [w, -h], [w, h], [-w, h]];
    else if (p.shape === 'tri') pts = [[0, -h], [w, h], [-w, h]];
    else {
      pts = [];
      const from = p.shape === 'arc' ? Math.PI : 0, span = p.shape === 'arc' ? Math.PI : Math.PI * 2;
      const dy = p.shape === 'arc' ? h : 0;
      for (let i = 0; i <= 48; i++) {
        const a = from + span * i / 48;
        pts.push([Math.cos(a) * w, Math.sin(a) * w + dy]);
      }
    }
    if (p.shape === 'circle') return pts;
    const r = p.rot * Math.PI / 180, c = Math.cos(r), n = Math.sin(r);
    return pts.map(([x, y]) => [x * c - y * n, x * n + y * c]);
  }
  function outline(p) { return localPoints(p).map(([x, y]) => [x + p.x, y + p.y]); }
  function bbox(p) {
    const o = outline(p), xs = o.map(q => q[0]), ys = o.map(q => q[1]);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  }
  const tidy = v => Math.round(v * 1000) / 1000;
  /* 推回画板内，保证所有几何都看得见。 */
  function clamp(p) {
    const b = bbox(p), q = Object.assign({}, p);
    if (b.x0 < 0) q.x -= b.x0; else if (b.x1 > GRID) q.x -= b.x1 - GRID;
    if (b.y0 < 0) q.y -= b.y0; else if (b.y1 > GRID) q.y -= b.y1 - GRID;
    q.x = tidy(q.x); q.y = tidy(q.y);
    return q;
  }
  function pathOf(p) {
    const f = v => +v.toFixed(3);
    const d = 'M' + outline(p).map(q => f(q[0]) + ' ' + f(q[1])).join('L');
    return p.shape === 'line' || p.shape === 'arc' ? d : d + 'Z';
  }
  /* 命中的图元，最上层在前。pad 为触控外扩（格）。 */
  function hits(pieces, x, y, pad) {
    return pieces.filter(p => {
      const b = bbox(p), mx = Math.max(pad - (b.x1 - b.x0) / 2, 0.1), my = Math.max(pad - (b.y1 - b.y0) / 2, 0.1);
      return x >= b.x0 - mx && x <= b.x1 + mx && y >= b.y0 - my && y <= b.y1 + my;
    }).reverse();
  }
  /* 一件图元的文字说明：大小、朝向、位置。只说看得见的几何，供读屏使用。 */
  function tell(p) {
    const b = bbox(p), x = (b.x0 + b.x1) / 2, y = (b.y0 + b.y1) / 2, col = x < 2 ? 0 : x > 4 ? 2 : 1, row = y < 2 ? 0 : y > 4 ? 2 : 1;
    const where = ['左上', '上方', '右上', '左侧', '正中', '右侧', '左下', '下方', '右下'][row * 3 + col];
    const big = p.size === 1 ? '小' : p.size >= 4 ? '大' : '', name = SHAPES[p.shape].name;
    const turn = p.shape === 'circle' ? '' : p.shape === 'line' || p.shape === 'rect' ? (p.rot % 90 ? '斜' : p.rot % 180 ? '竖' : '横')
      : (p.shape === 'tri' ? '尖朝' : '拱向') + ['上', '右上', '右', '右下', '下', '左下', '左', '左上'][p.rot / 45] + '的';
    return where + (p.shape === 'tri' || p.shape === 'arc' ? turn + big : big + turn) + name;
  }
  /* 选中图元的控制点放在外框哪个角：优先右上，靠边放不下就换别的角。 */
  function grip(p) {
    const b = bbox(p), m = 0.35, fit = v => Math.min(GRID - 0.25, Math.max(0.25, v));
    return [[b.x1 + m, b.y0 - m], [b.x1 + m, b.y1 + m], [b.x0 - m, b.y0 - m], [b.x0 - m, b.y1 + m]]
      .map(([x, y]) => ({ x: fit(x), y: fit(y), off: Math.abs(x - fit(x)) + Math.abs(y - fit(y)) })).reduce((a, q) => q.off < a.off - 1e-6 ? q : a);
  }
  /* 把控制点从 from 拖到 to：离中心越远越大，绕着中心转就跟着转。大小按半格、角度按 45 度取整。 */
  function twist(p, from, to) {
    const b = bbox(p), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, far = q => Math.max(0.2, Math.hypot(q.x - cx, q.y - cy)), turn = q => Math.atan2(q.y - cy, q.x - cx);
    const size = Math.min(MAX_SIZE, Math.max(MIN_SIZE, Math.round(p.size * far(to) / far(from) / SIZE_STEP) * SIZE_STEP)), full = p.shape === 'line' ? 180 : 360;
    const rot = p.shape === 'circle' ? p.rot : ((p.rot + Math.round((turn(to) - turn(from)) / Math.PI * 4) * 45) % full + full) % full;
    return { size, rot };
  }
  /* 限定图元：几种图元连起来怎么说。 */
  const kitName = kit => { const n = kit.map(s => SHAPES[s].name); return n.slice(0, -1).join('、') + '和' + n[n.length - 1]; };
  const api = { kitName, grip, twist, tell, GRID, MAX_PIECES, MIN_SIZE, MAX_SIZE, SIZE_STEP, SHAPES, SHAPE_IDS, outline, bbox, clamp, pathOf, hits };
  root.QH = Object.assign(root.QH || {}, { shapes: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
