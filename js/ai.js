/* 本地识图与机器决策。输入只有某一席的 view 和公开题库，不接触裁判局面、答案或作画计划。
   图面量化为 6×6：每件图元记占用的格子和中心，再提取
   - 图元多重集：各形状的件数，占相似度 60%；
   - 关系集合：每两件的上下、左右错开与否、是否占到同一格，占 40%。
   左右只看“对正／错开”，所以把鱼画成朝左或朝右都一样。 */
(function (root) {
  'use strict';
  const S = root.QH && root.QH.shapes || require('./shapes.js');
  const W = root.QH && root.QH.words || require('./words.js');
  const SHAPE_PART = 0.6, REL_PART = 0.4, EPS = 1e-9;
  const NEAR = 0.99; // 中心相距满一格才算错开，留一点余量给坐标取整
  const LATE_SHARE = 6 / 45; // 最后 6 秒，慢速局同比放大
  const STYLES = { 1: { min: 0.6, lead: 0.15 }, 2: { min: 0.75, lead: 0.2 } };

  function inside(poly, x, y) {
    let hit = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [ax, ay] = poly[i], [bx, by] = poly[j];
      if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) hit = !hit;
    }
    return hit;
  }
  /* 占用的格子。闭合形按面积取样；线和弧按笔迹取样，压在格线上时两侧都算。 */
  const seen = new Map(); // 重放整局会反复看同一件图元，结果记下来
  function cells(p) {
    const key = [p.shape, p.x, p.y, p.size, p.rot].join();
    if (!seen.has(key)) { if (seen.size > 2000) seen.clear(); seen.set(key, scanCells(p)); }
    return seen.get(key);
  }
  function scanCells(p) {
    const o = S.outline(p), set = new Set(), N = S.GRID;
    const put = (x, y) => { const c = Math.floor(x), r = Math.floor(y); if (c >= 0 && r >= 0 && c < N && r < N) set.add(r * N + c); };
    if (p.shape === 'line' || p.shape === 'arc') {
      for (let i = 1; i < o.length; i++) {
        const [ax, ay] = o[i - 1], [bx, by] = o[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.1));
        for (let k = 0; k <= n; k++) for (const dx of [-0.1, 0.1]) for (const dy of [-0.1, 0.1]) put(ax + (bx - ax) * k / n + dx, ay + (by - ay) * k / n + dy);
      }
    } else for (let x = 0.125; x < N; x += 0.25) for (let y = 0.125; y < N; y += 0.25) if (inside(o, x, y)) put(x, y);
    return set;
  }

  function features(pieces) {
    const counts = {}, rels = new Set();
    const items = pieces.map(p => {
      counts[p.shape] = (counts[p.shape] || 0) + 1;
      const b = S.bbox(p);
      return { shape: p.shape, x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, cells: cells(p) };
    }).sort((a, b) => S.SHAPE_IDS.indexOf(a.shape) - S.SHAPE_IDS.indexOf(b.shape) || a.y - b.y || a.x - b.x);
    items.forEach((a, i) => items.slice(i + 1).forEach(b => {
      const pair = a.shape + '-' + b.shape, dy = b.y - a.y, dx = Math.abs(b.x - a.x);
      const v = dy >= NEAR ? 'above' : dy <= -NEAR ? 'below' : 'level'; // a 在 b 的上方、下方或齐平
      rels.add(`${pair}:${v}`); rels.add(`${pair}:${dx < NEAR ? 'aligned' : 'aside'}`);
      if ([...a.cells].some(c => b.cells.has(c))) rels.add(`${pair}:touch`);
    }));
    return { counts, rels };
  }
  function compare(f, g) {
    let both = 0, all = 0;
    for (const s of S.SHAPE_IDS) { const a = f.counts[s] || 0, b = g.counts[s] || 0; both += Math.min(a, b); all += Math.max(a, b); }
    let common = 0; for (const r of f.rels) if (g.rels.has(r)) common++;
    const union = f.rels.size + g.rels.size - common;
    const shape = all ? both / all : 0, rel = union ? common / union : 0; // 空并集计零
    return { score: SHAPE_PART * shape + REL_PART * rel, shape, rel };
  }

  const toPieces = proto => proto.map(([shape, x, y, size, rot], i) => S.clamp({ id: i + 1, shape, x, y, size, rot }));
  const cache = new Map();
  function book(groupName) { // 公开题库里各词两套原型的特征
    if (!cache.has(groupName)) cache.set(groupName, W.GROUPS.find(g => g.name === groupName).words.map(w => w.protos.map(p => features(toPieces(p)))));
    return cache.get(groupName);
  }
  /* 逐词打分，每词取较像的一套原型，从高到低排；同分按编号。 */
  function rank(groupName, pieces) {
    const f = features(pieces);
    return book(groupName).map((protos, word) => protos.map((g, proto) => ({ word, proto, ...compare(f, g) })).reduce((a, b) => b.score > a.score ? b : a))
      .sort((a, b) => b.score - a.score || a.word - b.word);
  }

  /* 一次扫描要提交的猜词。先猜把握大的那幅，用掉的编号随即从另一幅的候选里排除。 */
  function decide(view, style) {
    const out = [], used = [view.target, ...Object.values(view.guesses)];
    if (view.phase !== 'play' || view.locked) return out;
    const late = view.now >= view.limit * (1 - LATE_SHARE) - EPS;
    let open = view.boards.map((b, to) => ({ to, pieces: b.pieces })).filter(b => b.to !== view.seat && !(b.to in view.guesses) && b.pieces.length)
      .map(b => ({ ...b, ranked: rank(view.groupName, b.pieces) }));
    while (open.length) {
      const ready = open.map(b => {
        const [top, next] = b.ranked.filter(r => !used.includes(r.word)), second = next ? next.score : 0;
        const sure = top.score >= style.min - EPS && top.score - second >= style.lead - EPS;
        return { ...b, top, next, sure };
      }).filter(b => b.sure || late && b.top.score > 0).sort((a, b) => b.top.score - a.top.score || a.to - b.to);
      if (!ready.length) break;
      const { to, pieces, top, next, sure } = ready[0];
      out.push({ to, word: top.word, why: { sure, top, next: next || null, pieces } });
      used.push(top.word); open = open.filter(b => b.to !== to);
    }
    return out;
  }
  const api = { STYLES, cells, features, compare, rank, decide, toPieces };
  root.QH = Object.assign(root.QH || {}, { ai: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
