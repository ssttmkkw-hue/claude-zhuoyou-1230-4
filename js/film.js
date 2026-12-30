/* 揭晓后的作画过程：把一幅画的每一步和别人猜它的时刻排在一起，供结算页和总榜播放。只读揭晓后的内容。
   build 返回 [{ t, pieces, act, shape } 或 { t, pieces, guess }]，第一步是空画板；双人局的猜词没有时刻，t 为 null，排在最后。 */
(function (root) {
  'use strict';
  /* 和上一步相比做了什么。撤销也照画面的变化来说。 */
  function change(a, b) {
    const added = b.find(p => !a.some(q => q.id === p.id)), gone = a.find(p => !b.some(q => q.id === p.id));
    if (added) return { act: 'add', shape: added.shape, ...added.by !== undefined && { by: added.by } }; // 接力时记下是谁放的
    if (gone) return { act: 'remove', shape: gone.shape };
    const now = b.find(p => { const q = a.find(x => x.id === p.id); return ['x', 'y', 'size', 'rot'].some(k => p[k] !== q[k]); });
    return { act: 'change', shape: now ? now.shape : null };
  }
  /* game 为单人、双人或聚会一轮的裁判，seat 为画的人。没揭晓返回 null。 */
  function build(game, seat) {
    if (game.phase !== 'reveal') return null;
    const v = game.view(0), frames = game.film(seat), others = v.boards ? v.boards.map((_, i) => i).filter(i => i !== seat) : [];
    const guesses = v.party ? v.guesses.map(g => ({ by: g.seat, word: g.word, hit: g.word === v.answer, t: g.t }))
      : v.score ? others.flatMap(by => v.score.seats[by].items.filter(i => i.to === seat && (i.kind === 'hit' || i.kind === 'miss')).map(i => ({ by, word: i.kind === 'hit' ? v.answers[seat] : i.word, hit: i.kind === 'hit', t: i.t })))
        : others.map(by => ({ by, word: v.guesses[by], hit: v.guesses[by] === v.answers[seat], t: null }));
    const at = x => x.t === null ? Infinity : x.t, steps = [{ t: 0, pieces: [], act: 'blank', shape: null }];
    const queue = [...frames.map((f, i) => ({ t: f.t, pieces: f.pieces, ...change(i ? frames[i - 1].pieces : [], f.pieces) })), ...guesses.map(g => ({ t: g.t, guess: g }))];
    queue.sort((a, b) => at(a) === at(b) ? 0 : at(a) - at(b)); // 同一时刻先落笔再猜，和裁判的顺序一致
    for (const s of queue) steps.push(s.guess ? { ...s, pieces: steps[steps.length - 1].pieces } : s);
    return steps;
  }
  const api = { build };
  root.QH = Object.assign(root.QH || {}, { film: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
