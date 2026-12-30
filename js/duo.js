/* 同机双人一轮的裁判：两人先后私下录制一幅画，再互看回放各猜一次。没有速度奖励，每次猜中两人各得 1 分。
   录制沿用 game.js 的单席局，所以限时、撤销、收笔的规则完全相同。
   顺序：先画者画 → 后画者画 → 后画者猜（手机不用换手）→ 先画者猜 → 揭晓。先画者每轮轮换。 */
(function (root) {
  'use strict';
  const G = root.QH && root.QH.game || require('./game.js');

  function createDuo(opts) {
    const { seed, group, round = 0, pace = 1, cap, kit, still, words, title } = opts, order = round % 2 ? [1, 0] : [0, 1];
    const targets = opts.targets || G.shuffled([0, 1, 2, 3, 4, 5], G.rng(seed)).slice(0, 2);
    const optsOf = seat => ({ seed, group, round, pace, cap, kit, still, words, title, alone: true, targets: [targets[seat]] });
    const draws = [0, 1].map(seat => opts.saved ? G.restore(optsOf(seat), opts.saved.draws[seat]) : G.createGame(optsOf(seat)));
    const guesses = [null, null], steps = [null, null]; // steps 为回放看到过第几步，边看边记，刷新或重看都不会变回去；早先的存档没有
    const no = reason => ({ ok: false, reason });

    function turn() {
      for (const seat of order) if (draws[seat].phase !== 'reveal') return { stage: 'draw', seat };
      for (const seat of [order[1], order[0]]) if (guesses[seat] === null) return { stage: 'guess', seat };
      return { stage: 'reveal', seat: null };
    }
    const length = seat => draws[1 - seat].frames(0).length;
    function guess(seat, word, step = null) {
      const t = turn();
      if (t.stage !== 'guess' || t.seat !== seat) return no('现在不能猜');
      if (!Number.isInteger(word) || word < 0 || word > 5) return no('没有这个编号');
      if (word === targets[seat]) return no('这是你自己的编号');
      if (step !== null && !(Number.isInteger(step) && step >= 0 && step <= length(seat))) return no('没有这一步');
      guesses[seat] = word; steps[seat] = step === null ? steps[seat] : Math.max(step, steps[seat] || 0); return { ok: true };
    }
    /* 记下回放看到了第几步。有新进展才返回真。 */
    function seen(seat, step) {
      const t = turn(); if (t.stage !== 'guess' || t.seat !== seat || !Number.isInteger(step) || step <= (steps[seat] || 0) || step > length(seat)) return false;
      steps[seat] = step; return true;
    }
    /* 某一席能看到的内容。没轮到时只有公开信息；轮到猜时才给对方的回放。 */
    function view(seat) {
      const t = turn(), open = t.stage === 'reveal', base = draws[0].view(0), mine = open || t.seat === seat;
      return {
        ...t, round, pace, cap: base.cap, kit: base.kit, still: base.still, groupName: base.groupName, words: base.words,
        target: mine && seat !== undefined && !open ? targets[seat] : null,
        frames: t.stage === 'guess' && mine ? draws[1 - seat].frames(0) : null,
        peeked: t.stage === 'guess' && mine ? steps[seat] || 0 : null,
        answers: open ? targets.slice() : null, guesses: open ? guesses.slice() : null,
        saw: open ? steps.map((step, i) => ({ step, of: length(i), early: step !== null && step < length(i) && guesses[i] === targets[1 - i] })) : null, // early 为没看完回放就猜中
        boards: open ? draws.map(d => d.view(0).boards[0].pieces) : null,
        hits: open ? guesses.filter((w, i) => w === targets[1 - i]).length : null
      };
    }
    if (draws.includes(null)) return null;
    for (const seat of opts.saved ? [order[1], order[0]] : []) {
      const w = opts.saved.guesses[seat], step = opts.saved.steps ? opts.saved.steps[seat] : null; if (w === null) seen(seat, step); else if (!guess(seat, w, step).ok) return null;
    }
    return {
      turn, guess, seen, view, round, get phase() { return turn().stage; },
      recorder: seat => { const t = turn(); return t.stage === 'draw' && t.seat === seat ? draws[seat] : null; },
      film: seat => turn().stage === 'reveal' ? draws[seat].film(0) : null,
      save: () => ({ draws: draws.map(d => d.save()), guesses: guesses.slice(), steps: steps.slice() })
    };
  }
  const api = { createDuo };
  root.QH = Object.assign(root.QH || {}, { duo: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
