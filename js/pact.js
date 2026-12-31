/* 默契册：双人局每打完一局记一页，十幅画、当时猜成什么都留着；还能拿这些画出题，考考两个人记不记得。纯函数，不碰存储。
   一页为 { id, d: 日期, n: [两人的名字], w: 十个词, a: 当时猜成的词, p: 压缩后的十幅画, b: 徽章各几次, s: 选出的最妙一幅是第几幅, f: 1 面对面玩的 }，s 没选、不是面对面就不写。面对面到时间也没猜的，a 里记为 NONE。
   十幅按“第几轮 × 2 + 席位”排。猜中几次、连中几次都由 w 和 a 算出，不另存。 */
(function (root) {
  'use strict';
  const M = root.QH && root.QH.match || require('./match.js'), G = root.QH && root.QH.game || require('./game.js'), H = root.QH && root.QH.spark || require('./spark.js');
  const N = M.ROUNDS * 2, MAX = 100, ASK = 5, FEWEST = 3, LONG = 12, NONE = '没猜'; // 最多留几页，一次问几题，少于几题就不问，词最长几个字
  const isWord = w => typeof w === 'string' && w.length > 0 && [...w].length <= LONG;
  const art = r => M.unpackPics(r.p, N);
  function mark(s) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h.toString(36); }

  /* 打完的一局变成一页。没打完返回 null。 */
  function of(m, day) {
    if (m.mode !== 'duo' || !M.standings(m).done) return null;
    const views = m.rounds.map((_, k) => M.open(m, k).view(0)), each = f => views.flatMap(v => [0, 1].map(s => f(v, s)));
    const r = { d: day, n: m.names ? m.names.slice() : M.NICK.slice(0, 2), w: each((v, s) => v.words[v.answers[s]]), a: each((v, s) => v.words[v.guesses[1 - s]]), p: M.packPics(each((v, s) => v.boards[s])), b: Object.fromEntries(H.tally(views).map(b => [b.id, b.n])) };
    return { id: mark([m.seed, r.a.join(), r.p].join('|')), ...r, ...m.star && { s: m.star.k * 2 + m.star.seat } };
  }
  /* 读回，坏掉的、重复的都丢开，只留最近的。 */
  function tidy(list) {
    const ok = r => r && typeof r === 'object' && /^[0-9a-z]{1,8}$/.test(r.id) && typeof r.d === 'string' && !Number.isNaN(M.dayNo(r.d)) && Array.isArray(r.n) && r.n.length === 2 && r.n.every(s => typeof s === 'string') && (p => !p.error && p.names.every((s, i) => s === r.n[i]))(M.parseNames(r.n))
      && [r.w, r.a].every(l => Array.isArray(l) && l.length === N && l.every(isWord)) && typeof r.p === 'string' && !!art(r);
    return (Array.isArray(list) ? list : []).filter(ok).filter((r, i, all) => all.findIndex(x => x.id === r.id) === i).slice(-MAX)
      .map(({ id, d, n, w, a, p, b, s, f }) => ({ id, d, n: n.slice(), w: w.slice(), a: a.slice(), p, b: Object.fromEntries(Object.keys(H.BADGES).filter(k => b && Number.isInteger(b[k]) && b[k] > 0 && b[k] <= N).map(k => [k, b[k]])), ...Number.isInteger(s) && s >= 0 && s < N && { s }, ...f === 1 && { f } }));
  }
  const put = (list, r) => list.some(x => x.id === r.id) ? list : [...list, r].slice(-MAX); // 刷新后再记一次，还是同一页
  const star = (list, id, s) => list.map(r => r.id === id ? { ...r, s } : r);
  const merge = (a, b, max = MAX) => { const more = b.filter(r => !a.some(x => x.id === r.id)); return { list: [...a, ...more].sort((x, y) => x.d < y.d ? -1 : x.d > y.d ? 1 : 0).slice(-max), n: more.length }; };

  const hits = r => r.w.filter((w, i) => r.a[i] === w).length;
  /* 按猜的先后排出是第几幅：第一轮后画的人先猜，以后每轮对调。 */
  const order = Array.from({ length: M.ROUNDS }, (_, k) => k % 2 ? [k * 2 + 1, k * 2] : [k * 2, k * 2 + 1]).flat();
  function run(r) { let now = 0, best = 0; for (const i of order) { now = r.a[i] === r.w[i] ? now + 1 : 0; best = Math.max(best, now); } return best; }
  const crewOf = r => r.n.slice().sort().join(' '); // 名字里没有空格；谁坐前面都算同一对
  /* 按搭档分开，最近一起玩过的排前面。 */
  function crews(list) {
    const by = new Map(); for (const r of list.slice().reverse()) { const k = crewOf(r); if (!by.has(k)) by.set(k, []); by.get(k).unshift(r); }
    return [...by].map(([key, l]) => ({ key, names: l[l.length - 1].n, list: l }));
  }
  function stats(list) {
    const n = list.map(hits), sum = n.reduce((a, b) => a + b, 0), badges = Object.keys(H.BADGES).map(id => ({ id, ...H.BADGES[id], n: list.reduce((a, r) => a + (r.b[id] || 0), 0) })).filter(b => b.n);
    return { games: list.length, hits: sum, of: list.length * N, best: Math.max(0, ...n), run: Math.max(0, ...list.map(run)), badges };
  }
  /* 刚打完的这一局，在这一对里是第几局，和上一局比怎样。 */
  function news(list, id) {
    const me = list.find(r => r.id === id); if (!me) return null;
    const mine = list.filter(r => crewOf(r) === crewOf(me)), at = mine.indexOf(me), old = mine.slice(0, at).map(hits);
    return { nth: at + 1, gap: old.length ? hits(me) - old[old.length - 1] : null, top: old.length > 0 && hits(me) > Math.max(...old) };
  }

  /* ---- 出题。每题 { kind, ask, options, answer, i, seat, pieces: 先给看的, all: 答完给看的, tell }，pieces 为空就是不给看 ---- */
  const once = (r, i) => r.w.indexOf(r.w[i]) === r.w.lastIndexOf(r.w[i]); // 两人画过同一个词时，不拿它问“谁画的”
  const said = (r, i) => r.a[i] === r.w[i] ? '猜中了' : r.a[i] === NONE ? '没来得及猜' : `猜成了${r.a[i]}`; // 对面那个人当时怎么猜的
  const tellOf = (r, i) => `${r.n[i % 2]}画的${r.w[i]}，${r.n[1 - i % 2]}${said(r, i)}`;
  function make(r, pics, i, kind, options, right, rnd, ask, pieces) {
    const list = G.shuffled(options, rnd); return { kind, ask, options: list, answer: list.indexOf(right), i, seat: i % 2, pieces, all: pics[i], tell: tellOf(r, i) };
  }
  const others = (r, not, rnd) => G.shuffled([...new Set(r.w)].filter(w => !not.includes(w)), rnd);
  const wordsFor = (r, i, rnd) => { const near = r.a[i] !== r.w[i] && r.a[i] !== NONE ? [r.a[i]] : []; return [r.w[i], ...near, ...others(r, [r.w[i], ...near], rnd)].slice(0, 4); };
  /* 拿一局的画考记性。同一局每次问的都一样；凑不够几题就返回空表。 */
  function quiz(r) {
    const rnd = G.rng(parseInt(r.id, 36) >>> 0), pics = art(r), used = new Set(), out = [], all = G.shuffled(pics.map((_, i) => i), rnd), n = i => pics[i].length;
    const pick = f => { const i = all.find(x => !used.has(x) && n(x) > 0 && f(x)); if (i !== undefined) used.add(i); return i; };
    const ASKS = {
      said: () => { const i = pick(x => r.a[x] !== r.w[x] && r.a[x] !== NONE && others(r, [r.a[x], r.w[x]], () => 0).length >= 3); return i === undefined ? null : make(r, pics, i, 'said', [r.a[i], ...others(r, [r.a[i], r.w[i]], rnd).slice(0, 3)], r.a[i], rnd, `这幅画的是${r.w[i]}，当时猜成了什么？`, pics[i]); },
      most: () => { const less = x => all.filter(y => y !== x && once(r, y) && n(y) < n(x)); const i = pick(x => once(r, x) && less(x).length >= 3); return i === undefined ? null : make(r, pics, i, 'most', [r.w[i], ...less(i).slice(0, 3).map(y => r.w[y])], r.w[i], rnd, '这四幅里，哪一幅用的图元最多？', []); },
      who: () => { const i = pick(x => once(r, x)); return i === undefined ? null : { ...make(r, pics, i, 'who', [], null, rnd, `“${r.w[i]}”是谁画的？`, []), options: r.n.slice(), answer: i % 2 }; },
      first: () => { const i = pick(x => n(x) > 1); return i === undefined ? null : make(r, pics, i, 'first', wordsFor(r, i, rnd), r.w[i], rnd, '只露出一件，这是哪幅画？', pics[i].slice(0, 1)); },
      flip: () => { const i = pick(() => true); return i === undefined ? null : make(r, pics, i, 'flip', wordsFor(r, i, rnd), r.w[i], rnd, '倒过来看，这画的是什么？', pics[i]); }
    };
    for (const k of ['said', 'most', 'who', 'first', 'flip', 'first', 'flip', 'first']) { if (out.length === ASK) break; const q = ASKS[k](); if (q) out.push(q); }
    return out.length < FEWEST ? [] : G.shuffled(out, rnd);
  }
  /* 旧画重猜：从翻过的各页里抽几幅，先从不同的局里抽。 */
  function revisit(list, seed) {
    const rnd = G.rng(seed), decks = G.shuffled(list, rnd).map(r => { const pics = art(r); return G.shuffled(pics.map((_, i) => i).filter(i => pics[i].length), rnd).map(i => ({ r, pics, i })); }), out = [];
    for (let k = 0; k < N && out.length < ASK; k++) for (const d of decks) if (d[k] && out.length < ASK) out.push(d[k]);
    return out.map(({ r, pics, i }) => ({ ...make(r, pics, i, 'old', wordsFor(r, i, rnd), r.w[i], rnd, `${r.n[i % 2]}画的，这是什么？`, pics[i]), d: r.d }));
  }
  const api = { MAX, NONE, said, mark, isWord, crewOf, of, tidy, put, star, merge, art, hits, run, crews, stats, news, quiz, revisit, tellOf };
  root.QH = Object.assign(root.QH || {}, { pact: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
