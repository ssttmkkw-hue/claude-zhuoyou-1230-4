/* 本地识图与机器决策。输入只有某一席的 view 和公开题库，不接触裁判局面、答案或作画计划。
   做法是“对位”：把画挪到题库画法上，逐件配对，比形状、位置、大小和角度。
   - 主体件分量重，小件分量轻；
   - 多画的装饰只轻扣，缺主体才重扣；
   - 整幅画偏一点、大一点、左右反过来，都不影响。 */
(function (root) {
  'use strict';
  const S = root.QH && root.QH.shapes || require('./shapes.js');
  const W = root.QH && root.QH.words || require('./words.js');
  const EPS = 1e-9, EXTRA = 0.3, MISSING = 1; // 多画一件、缺一件各按几成扣
  const MAX_FIT = 1.8; // 整幅画最多放大或缩小到这个倍数再比
  const LATE_SHARE = 6 / 45; // 最后 6 秒，慢速局同比放大
  const STEADY = 0.75; // 门槛到这个数，才放心让它照简笔画法出手
  const STYLES = { 1: { min: 0.6, lead: 0.15 }, 2: { min: 0.75, lead: 0.2 } };

  /* 件与件的形状有多接近。没列出的组合算完全不像。 */
  const KIN = { 'circle-arc': 0.45, 'line-arc': 0.45, 'line-rect': 0.45, 'circle-rect': 0.3, 'tri-rect': 0.3, 'tri-arc': 0.3 };
  const kin = (a, b) => a === b ? 1 : KIN[a + '-' + b] || KIN[b + '-' + a] || 0;
  /* 角度差。线和矩形转半圈不变，圆怎么转都一样。 */
  function turn(a, b) {
    if (a.shape === 'circle' || b.shape === 'circle') return 0;
    const half = [a.shape, b.shape].some(s => s === 'line' || s === 'rect') ? 180 : 360, d = Math.abs(a.rot - b.rot) % half;
    return Math.min(d, half - d);
  }
  const weigh = size => Math.sqrt(size); // 大件是主体，小件是细节
  function features(pieces) {
    return pieces.map(p => {
      const b = S.bbox(p);
      return { shape: p.shape, x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, size: p.size, rot: p.rot, w: weigh(p.size), b };
    });
  }
  const mirror = f => f.map(p => ({ ...p, x: S.GRID - p.x, rot: (360 - p.rot) % 360, b: { ...p.b, x0: S.GRID - p.b.x1, x1: S.GRID - p.b.x0 } }));

  /* 画里的一件与画法里的一件像几成。k、tx、ty 是把整幅画缩放、平移到画法上的办法。 */
  function alike(p, q, k, tx, ty) {
    const base = kin(p.shape, q.shape); if (!base) return 0;
    const off = Math.hypot(p.x * k + tx - q.x, p.y * k + ty - q.y), size = p.size * k;
    const place = Math.max(0, 1 - Math.max(0, off - 0.3) / 2), scale = Math.min(size, q.size) / Math.max(size, q.size), angle = 1 - turn(p, q) / 90 * 0.6;
    return base * place * (0.4 + 0.6 * Math.sqrt(scale)) * Math.max(0.2, angle);
  }
  /* 按一种对位办法，把最像的两件先配成对，每件只配一次。 */
  function pairUp(f, g, k, tx, ty) {
    const all = [];
    f.forEach((p, i) => g.forEach((q, j) => { const s = alike(p, q, k, tx, ty); if (s > 0.1) all.push([s, i, j]); }));
    all.sort((a, b) => b[0] - a[0] || a[1] - b[1] || a[2] - b[2]);
    const fi = new Set(), gj = new Set(), pairs = [];
    for (const [s, i, j] of all) if (!fi.has(i) && !gj.has(j)) { fi.add(i); gj.add(j); pairs.push([s, i, j]); }
    return pairs;
  }
  const sum = (list, f) => list.reduce((n, x) => n + f(x), 0);
  /* 对得上的占多少。多画的扣得轻（EXTRA），缺的扣得重（MISSING）。 */
  function grade(f, g, pairs) {
    const good = sum(pairs, ([s, i, j]) => s * (f[i].w + g[j].w) / 2);
    const extra = sum(f, p => p.w) - sum(pairs, ([s, i]) => s * f[i].w), missing = sum(g, q => q.w) - sum(pairs, ([s, , j]) => s * g[j].w);
    return good / (good + EXTRA * extra + MISSING * missing);
  }
  const frame = f => ({ x0: Math.min(...f.map(p => p.b.x0)), x1: Math.max(...f.map(p => p.b.x1)), y0: Math.min(...f.map(p => p.b.y0)), y1: Math.max(...f.map(p => p.b.y1)) });
  const bulky = f => f.map((p, i) => i).sort((a, b) => f[b].w - f[a].w || a - b).slice(0, 3);
  /* 一幅画与一套画法的相似度。试几种对位：整体外框对齐，或让某一对主体重合；左右翻转也试，取最好的。 */
  function compare(drawn, g) {
    let best = { score: 0, pairs: 0, extra: drawn.length, missing: g.length };
    if (!drawn.length || !g.length) return best;
    for (const f of [drawn, mirror(drawn)]) {
      const a = frame(f), b = frame(g), ways = [[1, 0, 0]], span = r => Math.max(r.x1 - r.x0, r.y1 - r.y0);
      const fit = k => Math.min(MAX_FIT, Math.max(1 / MAX_FIT, k));
      const add = (k, x, y, u, v) => ways.push([k, u - k * x, v - k * y]);
      add(fit(span(b) / span(a)), (a.x0 + a.x1) / 2, (a.y0 + a.y1) / 2, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2);
      for (const i of bulky(f)) for (const j of bulky(g)) if (f[i].shape === g[j].shape) add(fit(g[j].size / f[i].size), f[i].x, f[i].y, g[j].x, g[j].y);
      for (const w of ways) {
        const pairs = pairUp(f, g, ...w), score = grade(f, g, pairs), n = pairs.filter(p => p[0] >= 0.4).length;
        if (score > best.score + EPS) best = { score, pairs: n, extra: f.length - n, missing: g.length - n };
      }
    }
    return best;
  }

  const toPieces = proto => proto.map(([shape, x, y, size, rot], i) => S.clamp({ id: i + 1, shape, x, y, size, rot }));
  const books = new Map(), ranks = new Map();
  function book(groupName) { // 公开题库里各词的画法
    if (!books.has(groupName)) books.set(groupName, W.GROUPS.find(g => g.name === groupName).words.map(w => w.protos.map(p => features(toPieces(p)))));
    return books.get(groupName);
  }
  const sign = pieces => pieces.map(p => [p.shape, p.x, p.y, p.size, p.rot].join()).join('|');
  /* 逐词打分，每词取最像的一套画法，从高到低排；同分按编号。同一幅画会被反复看，结果记下来。
     taught 为玩家教过的画法，按词号排，每词若干幅，和题库画法一样用；没有就不传。 */
  function rank(groupName, pieces, taught) {
    const key = groupName + '|' + sign(pieces) + (taught ? '#' + taught.map(l => l.map(sign).join('/')).join('#') : '');
    if (!ranks.has(key)) {
      if (ranks.size > 3000) ranks.clear();
      const f = features(pieces);
      ranks.set(key, book(groupName).map((protos, word) => [...protos, ...(taught ? taught[word].map(features) : [])].map((g, proto) => ({ word, proto, ...compare(f, g) })).reduce((a, b) => b.score > a.score ? b : a))
        .sort((a, b) => b.score - a.score || a.word - b.word));
    }
    return ranks.get(key).map(r => ({ ...r }));
  }

  /* 把教过的画法和简笔画法并在一起，都按词号排。两样都没有就返回 undefined。 */
  const both = (taught, looks) => taught && looks ? taught.map((l, i) => [...l, ...looks[i]]) : taught || looks || undefined;

  /* 一次扫描要提交的猜词。
     简笔画法件数少，半成品也容易对上。所以门槛低的机器平时只照题库画法出手，拿简笔画法核对一遍，两样说的不是同一个词就再等等；最后几秒才全用上。先猜把握大的那幅，用掉的编号随即从另一幅的候选里排除。 */
  function decide(view, style) {
    const out = [], used = [view.target, ...Object.values(view.guesses)];
    if (view.phase !== 'play' || view.locked) return out;
    const late = view.now >= view.limit * (1 - LATE_SHARE) - EPS;
    const all = both(view.taught, view.looks), eager = view.looks && style.min < STEADY && !late;
    let open = view.boards.map((b, to) => ({ to, pieces: b.pieces })).filter(b => b.to !== view.seat && !(b.to in view.guesses) && b.pieces.length)
      .map(b => ({ ...b, ranked: rank(view.groupName, b.pieces, all), strict: eager && rank(view.groupName, b.pieces, view.taught) }));
    while (open.length) {
      const ready = open.map(b => {
        const [top, next] = (b.strict || b.ranked).filter(r => !used.includes(r.word)), second = next ? next.score : 0;
        const sure = top.score >= style.min - EPS && top.score - second >= style.lead - EPS && (!b.strict || b.ranked.find(r => !used.includes(r.word)).word === top.word);
        return { ...b, top, next, sure };
      }).filter(b => b.sure || late && b.top.score > 0).sort((a, b) => b.top.score - a.top.score || a.to - b.to);
      if (!ready.length) break;
      const { to, pieces, top, next, sure } = ready[0];
      out.push({ to, word: top.word, why: { sure, top, next: next || null, pieces } });
      used.push(top.word); open = open.filter(b => b.to !== to);
    }
    return out;
  }
  const api = { STYLES, LATE_SHARE, book, features, compare, rank, both, decide, toPieces };
  root.QH = Object.assign(root.QH || {}, { ai: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
