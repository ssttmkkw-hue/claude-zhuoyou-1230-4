/* 教机器认你的画法：机器没认出来时，把那幅画记进“画法本”，以后的单人局里甲和乙都会拿它来比。
   纯函数，不碰存储。book 为 [{ g: 词组 id, w: 词, p: 压缩后的画 }]，由远到近。 */
(function (root) {
  'use strict';
  const A = root.QH && root.QH.ai || require('./ai.js');
  const M = root.QH && root.QH.match || require('./match.js');
  const W = root.QH && root.QH.words || require('./words.js');
  const L = root.QH && root.QH.looks || require('./looks.js');
  const KNOWN = 0.9, ALIKE = 0.8, MAX = 80; // 像到几成算已经认得；和别的词像到几成就会分不清；全本最多几幅

  const groupOf = v => W.find(v.groupName);
  const pack = pieces => M.packPics([pieces]);
  /* 把一份可能损坏的记录理干净：认不出的词、坏掉的画都丢开。 */
  function tidy(list) {
    return (Array.isArray(list) ? list : []).filter(b => { if (!b) return false; const g = W.GROUPS.find(x => x.id === b.g), ps = typeof b.p === 'string' && M.unpackPics(b.p, 1); return !!g && g.words.some(w => w.name === b.w) && !!ps && ps[0].length >= M.LEARN_MIN; }).map(({ g, w, p }) => ({ g, w, p }))
      .filter((b, i, all) => all.slice(i).filter(x => x.g === b.g && x.w === b.w).length <= M.LESSONS).slice(-MAX);
  }
  /* 能不能教。v 为揭晓后的视图，教的总是本人那幅。返回 { ok, why, other }：
     few 件数太少，known 本来就认得，alike 和 other 那个词太像，教了反而会认错。 */
  function check(book, v) {
    const g = groupOf(v), word = v.answers[v.seat], pieces = v.boards[v.seat].pieces; if (!g) return { ok: false, why: 'few' };
    if (pieces.length < M.LEARN_MIN) return { ok: false, why: 'few' };
    const mine = g.words.map(w => book.filter(b => b.w === w.name).map(b => M.unpackPics(b.p, 1)[0])).map((l, w) => [...l, ...L.of(g.name)[w]]), ranked = A.rank(g.name, pieces, mine), own = ranked.find(r => r.word === word), f = A.features(pieces);
    // 两个方向都比：这幅画像不像别的词，别的词的画法又像不像这幅画
    const near = g.words.map((_, w) => w === word ? 0 : Math.max(ranked.find(r => r.word === w).score, ...[...A.book(g.name)[w], ...mine[w].map(A.features)].map(p => A.compare(p, f).score))), top = near.indexOf(Math.max(...near));
    if (own.score >= KNOWN && own.score > near[top]) return { ok: false, why: 'known' };
    return near[top] > ALIKE ? { ok: false, why: 'alike', other: top, score: near[top] } : { ok: true };
  }
  /* 记下来，每个词只留最近几幅。 */
  const add = (book, v) => tidy([...book, { g: W.GROUPS[W.home(v.words[v.answers[v.seat]]).group].id, w: v.words[v.answers[v.seat]], p: pack(v.boards[v.seat].pieces) }]);
  const api = { tidy, check, add, MAX };
  root.QH = Object.assign(root.QH || {}, { teach: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
