/* 面对面：手机平放在两个人中间，上下各半屏，两个人同时画、同时猜，看着对方的半成品抢时间。
   题目和限制都由桌号算出，同人手一台（table.js）的两人桌：五轮，两个人可能领到同一个词，所以不能靠排除来猜。
   是合作：猜中对方的画，两个人一起得分，前 20 秒猜中 2 分，之后 1 分；每轮每人只能猜一次，猜了不能改。两个人都猜过，这一轮就结束。
   纯函数，不碰页面和存储，也不读系统时钟。 */
(function (root) {
  'use strict';
  const QH = root.QH || {}, G = QH.game || require('./game.js'), M = QH.match || require('./match.js'), W = QH.words || require('./words.js'), T = QH.table || require('./table.js'), E = QH.pact || require('./pact.js');
  const VERSION = 1, FAST = 20000, ROUNDS = M.ROUNDS, FULL = ROUNDS * 4, NONE = -1; // NONE：到时间也没猜
  const make = (alike, seed, rule = 0) => T.make(2, alike, seed, rule);
  const isCode = c => T.isCode(c) && T.about(c).n === 2;

  /* 存着的一局：names 为两人的名字，没写就没有；done 为打完的各轮 { p: 压缩后的两幅画, g: [两人各猜第几个词], t: [各在第几毫秒猜的] }，draw 为正在画的这一轮。
     第 0 席坐在下半屏，第 1 席坐在上半屏。g[i] 是第 i 席猜对面那幅画。 */
  const create = (code, names) => ({ v: VERSION, code, ...names && { names: names.slice() }, done: [], draw: null });
  const over = s => s.done.length >= ROUNDS;
  const ok = (guess, i, targets) => guess[i] === targets[1 - i];
  const worth = (t, pace) => t < FAST * pace ? 2 : 1;

  /* 手上这一轮的裁判。两块画板各是一局单席局，共用一只钟。存档坏了返回 null。 */
  function round(s) {
    const k = s.done.length, d = T.deal(s.code)[k], limits = T.limit(s.code, k), pace = limits.pace || 1, saved = s.draw;
    const opts = i => ({ seed: s.code, group: d.group, targets: [d.targets[i]], alone: true, ...limits });
    const boards = [0, 1].map(i => saved ? G.restore(opts(i), saved.d[i]) : G.createGame(opts(i))); if (boards.includes(null)) return null;
    const guesses = [null, null], times = [null, null], no = reason => ({ ok: false, reason });
    const phase = () => boards[0].phase;
    const advanceTo = t => boards.forEach(b => b.advanceTo(t));
    /* 两个人都猜过就收盘。 */
    const settle = t => { if (guesses.every(g => g !== null)) boards.forEach(b => b.act(0, { type: 'finish' }, t)); };
    function start(t) { if (phase() !== 'preview') return no('已经开画'); boards.forEach(b => b.act(0, { type: 'start' }, t)); return { ok: true }; }
    function act(i, a, t) { advanceTo(t); return a.type === 'start' || a.type === 'finish' || a.type === 'guess' ? no('不认识的操作') : boards[i].act(0, a, t); }
    function guess(i, word, t) {
      advanceTo(t); if (phase() !== 'play') return no(phase() === 'reveal' ? '时间到' : '还没有开画');
      if (guesses[i] !== null) return no('这一轮已经猜过'); if (!Number.isInteger(word) || word < 0 || word > 5) return no('没有这个编号');
      guesses[i] = word; times[i] = t; settle(t); return { ok: true };
    }
    /* 第 i 席能看到的：自己的词、两块画板、谁猜过。揭晓前不含对方的词，也不含对方猜了什么。 */
    function view(i) {
      const v = boards[i].view(0), open = v.phase === 'reveal';
      return { phase: v.phase, now: v.now, limit: v.limit, countdown: v.countdown, fast: FAST * pace, cap: v.cap, kit: v.kit, still: v.still, groupName: v.groupName, words: v.words, target: v.target, canUndo: v.canUndo,
        pieces: v.boards[0].pieces, theirs: boards[1 - i].view(0).boards[0].pieces, mine: guesses[i], guessed: guesses.map(g => g !== null),
        result: open ? [0, 1].map(j => ({ word: d.targets[1 - j], guess: guesses[j] === null ? NONE : guesses[j], t: times[j], points: guesses[j] !== null && ok(guesses, j, d.targets) ? worth(times[j], pace) : 0 })) : null };
    }
    const save = () => ({ d: boards.map(b => b.save()), g: guesses.slice(), t: times.slice() });
    if (saved) for (const i of [0, 1].filter(j => saved.g[j] !== null).sort((a, b) => saved.t[a] - saved.t[b])) { if (!Number.isInteger(saved.g[i]) || saved.g[i] < 0 || saved.g[i] > 5 || !(saved.t[i] >= 0 && saved.t[i] < boards[i].view(0).limit)) return null; guesses[i] = saved.g[i]; times[i] = saved.t[i]; }
    if (saved && phase() === 'play') settle(boards[0].view(0).now);
    return { start, act, guess, advanceTo, view, save, get phase() { return phase(); }, get seq() { return boards[0].seq + boards[1].seq + guesses.filter(g => g !== null).length; } };
  }
  /* 揭晓后收好这一轮，进下一轮。 */
  function next(s, r) {
    if (r.phase !== 'reveal') return false; const v = r.view(0);
    s.done.push({ p: M.packPics([v.pieces, v.theirs]), g: v.result.map(x => x.guess), t: v.result.map(x => x.t) }); s.draw = null; return true;
  }
  /* 打完的各轮，摊开看。each 为 [第几席猜的]：{ word 该猜的词, said 猜成的词，没猜为空, ok, t, points }。 */
  const rounds = s => s.done.map((x, k) => {
    const d = T.deal(s.code)[k], words = W.at(d.group).words.map(w => w.name), pace = T.limit(s.code, k).pace || 1;
    return { name: W.at(d.group).name, pics: M.unpackPics(x.p, 2), words: d.targets.map(w => words[w]), each: [0, 1].map(i => ({ word: words[d.targets[1 - i]], said: x.g[i] === NONE ? '' : words[x.g[i]], ok: ok(x.g, i, d.targets), t: x.t[i], points: ok(x.g, i, d.targets) ? worth(x.t[i], pace) : 0 })) };
  });
  function total(s) {
    const all = rounds(s).flatMap(r => r.each), hit = all.filter(x => x.ok), quick = hit.length ? Math.min(...hit.map(x => x.t)) : null;
    return { points: all.reduce((a, x) => a + x.points, 0), hits: hit.length, fast: hit.filter(x => x.points === 2).length, quick };
  }
  /* 打完的一局，变成默契册的一页，样子同 pact.js；f 为 1 说明是面对面玩的。没打完返回 null。 */
  function page(s, day) {
    if (!over(s)) return null; const rs = rounds(s), a = rs.flatMap(r => [r.each[1], r.each[0]].map(x => x.said || E.NONE)), p = M.packPics(rs.flatMap(r => r.pics));
    return { id: E.mark(['f', s.code, a.join(), p].join('|')), d: day, n: s.names ? s.names.slice() : M.NICK.slice(0, 2), w: rs.flatMap(r => r.words), a, p, b: {}, f: 1 };
  }
  /* 读回存着的；坏了返回 null。 */
  function tidy(s) {
    try {
      if (!s || s.v !== VERSION || !isCode(s.code) || !Array.isArray(s.done) || s.done.length > ROUNDS) return null;
      if (s.names !== undefined && !(Array.isArray(s.names) && s.names.length === 2 && s.names.every(x => typeof x === 'string') && (p => !p.error && p.names.every((x, i) => x === s.names[i]))(M.parseNames(s.names)))) return null;
      if (!s.done.every((x, k) => { const most = G.LIMIT * (T.limit(s.code, k).pace || 1); return x && typeof x.p === 'string' && M.unpackPics(x.p, 2) && [x.g, x.t].every(l => Array.isArray(l) && l.length === 2) && x.g.every((g, i) => g === NONE ? x.t[i] === null : Number.isInteger(g) && g >= 0 && g <= 5 && x.t[i] >= 0 && x.t[i] < most); })) return null;
      const out = { ...create(s.code, s.names), done: s.done.map(x => ({ p: x.p, g: x.g.slice(), t: x.t.slice() })) };
      if (!over(out) && s.draw) { out.draw = s.draw; const r = round(out); if (!r || r.phase === 'preview') out.draw = null; } return out;
    } catch { return null; }
  }
  const api = { FAST, ROUNDS, FULL, NONE, make, create, over, round, next, rounds, total, page, tidy };
  root.QH = Object.assign(root.QH || {}, { facing: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
