/* 总榜上的趣味回顾：从已揭晓的各轮里挑几幅值得再看一眼的画。只读揭晓后的视图，不影响计分。
   rounds 为 [{ k, view }]，返回最多三张卡片：
   miss  最意外的猜错：当时那幅画明明更像答案，却被猜成别的；
   odd   最抽象的一幅：真人画的，没有人猜中，离题库画法也最远；
   quick 最快认出来的一次（单人），或 lean 用得最少就被猜中的一幅（双人）；聚会局取全场最快的一次。 */
(function (root) {
  'use strict';
  const A = root.QH && root.QH.ai || require('./ai.js');
  const W = root.QH && root.QH.words || require('./words.js');

  /* 把单人、双人、聚会三种视图摊成同一种猜词记录。 */
  function guessesOf({ k, view: v }, duo) {
    const base = (by, to, word) => ({ k, by, to, word, answer: v.answers[to], hit: word === v.answers[to], words: v.words, group: v.groupName, taught: v.taught });
    if (v.party) return v.guesses.map(g => ({ k, by: g.seat, to: v.drawer, word: g.word, answer: v.answer, hit: g.word === v.answer, words: v.words, group: v.groupName, t: g.t, pieces: g.pieces, team: v.drawers }));
    if (duo) return [0, 1].map(by => ({ ...base(by, 1 - by, v.guesses[by]), t: null, pieces: v.boards[1 - by] }));
    return v.score.seats.flatMap((s, by) => s.items.filter(i => i.kind === 'hit' || i.kind === 'miss').map(i => {
      const saw = v.reasons.find(r => r.seat === by && r.to === i.to); // 机器留有当时看到的画，真人只有最后的样子
      return { ...base(by, i.to, i.kind === 'hit' ? v.answers[i.to] : i.word), t: i.t, pieces: saw ? saw.why.pieces : v.boards[i.to].pieces };
    }));
  }
  /* 一幅画像某个词几成；自己出的词没有画法可比，返回 null。 */
  function like(group, pieces, word, taught) {
    if (!pieces.length || !W.GROUPS.some(g => g.name === group)) return null;
    return A.rank(group, pieces, taught).find(r => r.word === word).score;
  }
  const best = (list, f) => list.reduce((a, x) => a === null || f(x) > f(a) ? x : a, null);

  function pick(rounds, duo) {
    const all = rounds.flatMap(r => guessesOf(r, duo)).filter(g => g.pieces.length), cards = [], same = (a, b) => a && b && a.k === b.k && a.to === b.to;
    const gap = g => { const a = like(g.group, g.pieces, g.answer, g.taught); return a === null ? 0 : a - like(g.group, g.pieces, g.word, g.taught); };
    const miss = best(all.filter(g => !g.hit), gap); if (miss) cards.push({ kind: 'miss', ...miss });
    const drawn = rounds.flatMap(({ k, view: v }) => v.party ? [{ k, to: v.drawer, answer: v.answer, words: v.words, group: v.groupName, pieces: v.pieces, team: v.drawers }] : (duo ? [0, 1] : [0]).map(to => ({ k, to, answer: v.answers[to], words: v.words, group: v.groupName, taught: v.taught, pieces: duo ? v.boards[to] : v.boards[to].pieces })));
    const lost = drawn.filter(d => d.pieces.length && !all.some(g => same(g, d) && g.hit) && !same(d, miss));
    const odd = best(lost, d => -(like(d.group, d.pieces, d.answer, d.taught) || 0)); if (odd) cards.push({ kind: 'odd', ...odd });
    const hits = all.filter(g => g.hit && (duo || g.by === 0 || rounds[0].view.party)), top = duo ? best(hits, g => -g.pieces.length) : best(hits, g => -g.t);
    if (top) cards.push({ kind: duo ? 'lean' : 'quick', ...top });
    return cards;
  }
  const api = { pick };
  root.QH = Object.assign(root.QH || {}, { recap: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
