/* 计分：纯函数。每席总分恒等于其流水各项之和。
   输入 { order, targets, guesses: [{ seat, to, word, t }], finishes: [{ seat, t }] }，finishes 只含主动收笔。 */
(function (root) {
  'use strict';
  const PRIZES = [2, 1];
  const POOL = PRIZES.reduce((a, b) => a + b, 0);
  const byTime = order => (a, b) => a.t - b.t || order.indexOf(a.seat) - order.indexOf(b.seat);

  /* 最先主动收笔的席位；同刻按本轮席位顺序。 */
  function firstFinisher(finishes, order) {
    const f = finishes.slice().sort(byTime(order))[0];
    return f ? f.seat : null;
  }

  function settle({ order, targets, guesses, finishes }) {
    const seats = targets.map(() => ({ total: 0, wrong: 0, items: [] }));
    const caught = targets.map(() => 0);
    const prize = new Map();
    for (const g of guesses.slice().sort(byTime(order))) {
      if (g.word === targets[g.to]) prize.set(g, caught[g.to]++);
      else seats[g.seat].wrong++;
    }
    seats.forEach((s, seat) => {
      targets.forEach((_, to) => {
        if (to === seat) return;
        const g = guesses.find(q => q.seat === seat && q.to === to);
        if (!g) s.items.push({ kind: 'none', to, delta: 0 });
        else if (prize.has(g)) s.items.push({ kind: 'hit', to, t: g.t, rank: prize.get(g) + 1, delta: PRIZES[prize.get(g)] || 0 });
        else s.items.push({ kind: 'miss', to, t: g.t, word: g.word, delta: 0 });
      });
      const given = PRIZES.slice(0, caught[seat]).reduce((a, b) => a + b, 0);
      s.items.push({ kind: 'left', caught: caught[seat], delta: given - POOL });
    });
    const first = firstFinisher(finishes, order);
    if (first !== null) {
      const w = seats[first].wrong, soleWorst = w > 0 && seats.every((s, i) => i === first || s.wrong < w);
      const why = soleWorst ? 'worst' : caught[first] ? 'paid' : 'unseen';
      seats[first].items.push({ kind: 'bonus', why, t: finishes.find(f => f.seat === first).t, delta: { worst: -1, paid: 1, unseen: 0 }[why] });
    }
    for (const s of seats) s.total = s.items.reduce((n, i) => n + i.delta, 0);
    return { seats, first };
  }
  const api = { settle, firstFinisher, POOL };
  root.QH = Object.assign(root.QH || {}, { score: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
