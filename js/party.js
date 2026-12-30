/* 聚会抢答一幅画的裁判：三到六人围着一台手机，一人当众作画，其余人随时抢答，每人每幅只有一次机会。
   作画沿用 game.js 的单席局，限时、撤销的规则相同；抢答时由界面停表，所以选词不占时间。
   前一半时间猜中，猜的人和画的人各得 2 分，之后各得 1 分；猜错扣 1 分，猜错的词随即排除。
   接力（opts.relay）：每幅由画的人和下一位搭档合画，两人都知道词，轮流各放一件；两人都不能猜，猜中时都得分。
   有人猜中、人人都猜过、时间到或画的人提前揭晓，这一幅就结束。 */
(function (root) {
  'use strict';
  const G = root.QH && root.QH.game || require('./game.js');
  const EARLY = 2, LATE = 1, WRONG = -1;

  /* 接力时每件图元是谁放的：看上一件是谁放的，下一件就归另一位；拿掉或撤销最后一件，便又轮到放它的人。返回 { by: 图元号 → 席位, turn: 现在轮到谁 }。 */
  function creditsOf(rec, drawers) {
    const by = {}, next = ps => ps.length ? drawers.find(s => s !== by[ps[ps.length - 1].id]) : drawers[0];
    let before = [];
    for (const ps of rec.frames(0)) { for (const p of ps) if (!(p.id in by)) by[p.id] = next(before); before = ps; }
    return { by, turn: next(before) };
  }

  /* opts.people 为人数，opts.round 为第几幅，画的人按座次轮流；opts.targets 为 [要画的词号]。 */
  function createParty(opts) {
    const { people, round = 0, targets, saved, relay } = opts, drawer = round % people, answer = targets[0];
    const drawers = relay ? [drawer, (drawer + 1) % people] : [drawer];
    const rec = G.createGame({ ...opts, alone: true, targets }), guesses = [];
    const limit = rec.view(0).limit, no = reason => ({ ok: false, reason });
    const worth = t => t < limit / 2 ? EARLY : LATE;
    const solved = () => guesses.some(g => g.word === answer), closed = () => solved() || guesses.length === people - drawers.length;

    const credits = () => relay ? creditsOf(rec, drawers) : { by: {}, turn: drawer };
    /* 给图元标上是谁放的；一个人画时原样返回。 */
    const tag = (ps, by = credits().by) => relay ? ps.map(p => ({ ...p, by: by[p.id] })) : ps;

    /* 这一席现在能不能抢答，能则返回空串。 */
    function barred(seat) {
      if (rec.phase === 'reveal') return '这幅画已经揭晓';
      if (rec.phase !== 'play') return '还没有开画';
      if (!Number.isInteger(seat) || seat < 0 || seat >= people) return '没有这个席位';
      if (drawers.includes(seat)) return '画的人不能猜';
      return guesses.some(g => g.seat === seat) ? '这幅画你已经猜过' : '';
    }
    function guess(seat, word, at) {
      rec.advanceTo(at);
      const bad = barred(seat); if (bad) return no(bad);
      if (!Number.isInteger(word) || word < 0 || word > 5) return no('没有这个编号');
      if (guesses.some(g => g.word === word)) return no('这个词已经排除');
      const v = rec.view(0);
      guesses.push({ seat, word, t: v.now, after: rec.save().acts.length, pieces: v.boards[0].pieces });
      if (closed()) rec.act(0, { type: 'finish' }, v.now);
      return { ok: true, hit: word === answer };
    }
    function scores() {
      const s = Array(people).fill(0);
      for (const g of guesses) if (g.word === answer) { for (const i of [g.seat, ...drawers]) s[i] += worth(g.t); } else s[g.seat] += WRONG;
      return s;
    }
    /* 桌上所有人都能看的内容。揭晓前没有答案。 */
    function view() {
      const v = rec.view(0), open = v.phase === 'reveal', { by, turn } = credits();
      return JSON.parse(JSON.stringify({ party: true, phase: v.phase, now: v.now, limit, countdown: v.countdown, round, drawer, drawers, turn, kit: v.kit, cap: v.cap, still: v.still, people, groupName: v.groupName, words: v.words, pieces: tag(v.boards[0].pieces, by), timeUp: v.timeUp, guesses: guesses.map(g => ({ ...g, pieces: tag(g.pieces, by) })), answer: open ? answer : null, scores: open ? scores() : null }));
    }
    /* 存档：作画动作，加上每次抢答排在第几个动作之后。因抢答而结束时的收笔由重放得出，不存。 */
    function save() {
      const s = rec.save();
      return { acts: closed() ? s.acts.slice(0, -1) : s.acts, t: s.t, guesses: guesses.map(g => ({ seat: g.seat, word: g.word, t: g.t, after: g.after })) };
    }
    if (saved) {
      let i = 0; const run = n => { for (; i < n; i++) { const a = saved.acts[i]; if (!a || !rec.act(0, a[1], a[0]).ok) return false; } return true; };
      for (const g of saved.guesses) if (!run(g.after) || !guess(g.seat, g.word, g.t).ok) return null;
      if (!run(saved.acts.length)) return null;
      rec.advanceTo(saved.t);
    }
    return { recorder: rec, secret: () => answer, barred, guess, worth, view, save, film: () => { const f = rec.film(0), { by } = credits(); return f && f.map(x => ({ ...x, pieces: tag(x.pieces, by) })); }, tag, turn: () => credits().turn, drawer, drawers, round, get phase() { return rec.phase; } };
  }
  const api = { createParty, creditsOf, EARLY, LATE, WRONG };
  root.QH = Object.assign(root.QH || {}, { party: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
