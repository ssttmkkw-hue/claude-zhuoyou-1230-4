/* 另外两本册子。桌上册：人手一台每打完一桌，这台手机上画的、别人猜成什么、收齐了的总分，记一页。添笔册：两个人打完只添一笔，记一页。
   题目都能由桌号或种子算出，所以页里只记画和猜的。纯函数，不碰存储。
   桌上册一页为 { id, d: 日期, c: 桌号, t: 座位, n: [各座的名字]，没写就没有, p: 压缩后的画, g: [每轮各人猜的], s: [收到的报数], o: [扫码收到的别人的画，见 wall.js]，没有就不写, b: [第几轮, 座位] 大家选出的最妙一幅，没选就不写 }。
   添笔册一页为 { id, d, n: [两人的名字], e: 种子, l: 给几种图元, p: [每题添的几笔], g: [每题猜过的词] }。 */
(function (root) {
  'use strict';
  const QH = root.QH || {}, M = QH.match || require('./match.js'), G = QH.game || require('./game.js'), W = QH.words || require('./words.js'), E = QH.pact || require('./pact.js'), T = QH.table || require('./table.js'), L = QH.wall || require('./wall.js'), D = QH.stroke || require('./stroke.js');
  const MAX = 60, ASK = 5, FEWEST = 3, BASE = 5; // 最多留几页；一次问几题，少于几题就不问；底图用第几席的颜色（灰）
  const day = r => r && typeof r === 'object' && typeof r.id === 'string' && /^[0-9a-z]{1,8}$/.test(r.id) && typeof r.d === 'string' && !Number.isNaN(M.dayNo(r.d));
  const book = (sound, slim) => ({
    MAX,
    /* 读回，坏掉的、重复的都丢开，只留最近的。 */
    tidy: list => (Array.isArray(list) ? list : []).filter(sound).filter((r, i, all) => all.findIndex(x => x.id === r.id) === i).slice(-MAX).map(slim),
    /* 同一页再记一次就换掉，日期仍用头一次的：先记下，收齐报数以后再补上总分。 */
    put: (list, r) => list.some(x => x.id === r.id) ? list.map(x => x.id === r.id ? { ...r, d: x.d } : x) : [...list, r].slice(-MAX),
    merge: (a, b) => E.merge(a, b, MAX)
  });

  /* ---- 桌上册 ---- */
  const table = r => T.tidy({ ...T.create(r.c, r.t, r.n), done: r.p.split('_').map((p, k) => ({ p, g: r.g[k] })), sheets: r.s });
  /* 选得上最妙的，得是手上有的、落过笔的一幅。 */
  const canStar = (r, b) => Array.isArray(b) && b.length === 2 && b.every(Number.isInteger) && (x => !!x && !!x.p.split('_')[b[0]] && x.p.split('_')[b[0]] !== '0')([{ t: r.t, p: r.p }, ...r.o || []].find(x => x.t === b[1]));
  const star = (r, k, seat) => canStar(r, [k, seat]) ? { ...r, b: [k, seat] } : r;
  const starOf = r => r.b ? { k: r.b[0], seat: r.b[1], word: W.at(T.deal(r.c)[r.b[0]].group).words[T.deal(r.c)[r.b[0]].targets[r.b[1]]].name } : null;
  const pages = book(r => { if (!day(r) || typeof r.p !== 'string' || !Array.isArray(r.g) || !Array.isArray(r.s) || r.p.split('_').length !== r.g.length) return false; const s = table(r); return !!s && T.turn(s).stage === 'over' && s.sheets.length === r.s.length && (r.o === undefined || Array.isArray(r.o) && r.o.length > 0 && r.o.every(x => L.sound(r.c, x) && x.t !== r.t) && L.tidy(r.c, r.o).length === r.o.length) && (r.b === undefined || canStar(r, r.b)); },
    ({ id, d, c, t, n, p, g, s, o, b }) => ({ id, d, c, t, ...n && { n: n.slice() }, p, g: g.map(l => l.slice()), s: s.slice(), ...o && { o: L.tidy(c, o) }, ...b && { b: b.slice() } }));
  /* 扫到一份别人的画，记进这一页；他的得分也一起补上，念过的数就换成算出来的。自己座位的不收。 */
  function join(r, x) {
    if (!L.sound(r.c, x) || x.t === r.t) return r; const num = L.number(r.c, x);
    return { ...r, s: [...r.s.filter(t => T.unseal(r.c, t).seat !== x.t), num], o: L.put(r.o || [], x) };
  }
  const wall = r => L.put(r.o || [], { t: r.t, p: r.p, g: r.g }); // 手上凑到的全部，连自己的
  /* 再记一次同一页时，扫到的画要留着；从备份合进来时，那边多凑到几份也收下，full 是这样补全的页数。 */
  const fill = (a, b) => (b.o || []).reduce((r, x) => (r.o || []).some(y => y.t === x.t) ? r : join(r, x), a), chosen = (a, b) => a.b || !b.b ? a : star(a, ...b.b); // 选过的最妙一幅也一样留着
  const desks = { ...pages, put: (list, r) => { const old = list.find(x => x.id === r.id); return pages.put(list, old ? chosen(fill(r, old), old) : r); },
    merge: (a, b) => { let full = 0; const m = pages.merge(a.map(r => { const twin = b.find(x => x.id === r.id), f = twin ? fill(r, twin) : r; if (f !== r) full++; return twin ? chosen(f, twin) : f; }), b); return { ...m, full }; } };
  /* 打完的一桌变成一页。没打完返回 null。 */
  function ofDesk(s, d) {
    if (T.turn(s).stage !== 'over') return null; const p = s.done.map(x => x.p).join('_'), g = s.done.map(x => x.g.slice());
    return { id: E.mark([s.code, s.seat, JSON.stringify(g), p].join('|')), d, c: s.code, t: s.seat, ...s.names && { n: s.names.slice() }, p, g, s: s.sheets.slice() };
  }
  const nameOf = (r, i) => r.n ? r.n[i] : `${i + 1} 号`, isNamed = (r, i) => !!r.n && r.n[i] !== `${i + 1}号`;
  /* 摊开一页。rounds 每轮为 { word, words, pieces, said: [{ seat, word: 猜成的词，看不出来为空, ok }] }，total 为收齐后的总分。 */
  function openDesk(r) {
    const s = table(r), { n } = T.about(r.c), rounds = T.deal(r.c).map((d, k) => { const words = W.at(d.group).words.map(w => w.name), a = d.targets[r.t]; return { word: words[a], words, pieces: T.pieces(s.done[k]), said: r.g[k].map((w, j) => ({ seat: (r.t + 1 + j) % n, word: w === T.PASS ? '' : words[w], ok: w === a })) }; });
    return { n, rounds, hits: rounds.reduce((a, x) => a + x.said.filter(y => y.ok).length, 0), of: rounds.length * (n - 1), total: T.total(s) };
  }
  /* 这台手机的累计；fans 为写过名字的人各猜中我几次，多的在前。 */
  function deskStats(list) {
    const by = new Map(), out = { games: list.length, drawings: 0, hits: 0, of: 0 };
    for (const r of list) { const o = openDesk(r); out.drawings += o.rounds.length; out.hits += o.hits; out.of += o.of; for (const x of o.rounds) for (const y of x.said) if (isNamed(r, y.seat)) { const name = r.n[y.seat], f = by.get(name) || { name, hit: 0, of: 0 }; f.hit += y.ok; f.of++; by.set(name, f); } }
    return { ...out, fans: [...by.values()].sort((a, b) => b.hit - a.hit || a.of - b.of) };
  }

  /* ---- 添笔册 ---- */
  const strokes = r => D.tidy({ ...D.create(r.e, 'duo', r.l), done: r.p.map((p, k) => ({ p, g: r.g[k] })) });
  const touches = book(r => { if (!day(r) || r.e >>> 0 !== r.e || !Array.isArray(r.p) || !Array.isArray(r.g) || r.p.length !== r.g.length || !Array.isArray(r.n) || r.n.length !== 2 || !r.n.every(x => typeof x === 'string')) return false; const q = M.parseNames(r.n), s = strokes(r); return !q.error && q.names.every((x, i) => x === r.n[i]) && !!s && D.over(s) && r.p.some(p => D.ink(p).length); },
    ({ id, d, n, e, l, p, g }) => ({ id, d, n: n.slice(), e, l, p: p.slice(), g: g.map(x => x.slice()) }));
  /* 两个人打完的一把变成一页。没打完、不是两个人、一笔都没添的返回 null。 */
  function ofTouch(s, names, d) {
    if (s.who !== 'duo' || !D.over(s) || !s.done.some(x => D.ink(x.p).length)) return null; const p = s.done.map(x => x.p), g = s.done.map(x => x.g.slice());
    return { id: E.mark([s.seed, s.lot, JSON.stringify(g), p].join('|')), d, n: names.slice(), e: s.seed, l: s.lot, p, g };
  }
  /* 摊开一页。每题为 { body, word, words, ps: 添的几笔, by: 谁添的, points, wrong: 先猜成的 }。 */
  function openTouch(r) {
    const s = strokes(r), holes = D.holes(s).map((h, k) => { const words = D.BODIES[h.body].words.map(w => w.name), d = s.done[k]; return { body: h.body, word: words[h.word], words, ps: D.ink(d.p), by: D.artist(s, k), points: D.points(h, d), wrong: d.g.filter(w => w !== h.word).map(w => words[w]) }; });
    return { holes, total: D.total(s), full: D.full(s), title: D.title(D.total(s), D.full(s)) };
  }
  const whole = (h, ps = h.ps) => [...D.BODIES[h.body].base.map(p => ({ ...p, by: BASE })), ...ps.map(p => ({ ...p, by: h.by }))]; // 底图和添的画在一起，各用各的颜色
  /* 同一对搭档的累计，用在 E.crews 分好的一叠上。 */
  function touchStats(list) { const all = list.map(openTouch), hs = all.flatMap(o => o.holes); return { games: all.length, best: Math.max(0, ...all.map(o => o.total)), one: hs.filter(h => h.points === D.TRIES).length, of: hs.filter(h => h.ps.length).length }; }

  /* ---- 旧画重猜：每题的样子同 pact.js。先从不同的页里抽；猜错过的词先放进选项。凑不够几题就返回空表。 ---- */
  function quiz(decks, seed) {
    const rnd = G.rng(seed), out = [], piles = G.shuffled(decks, rnd).map(l => G.shuffled(l, rnd));
    for (let i = 0; i < 6 && out.length < ASK; i++) for (const p of piles) if (p[i] && out.length < ASK) out.push(p[i]);
    return out.length < FEWEST ? [] : out.map(({ word, words, wrong, ...q }) => { const options = G.shuffled([...new Set([word, ...wrong, ...G.shuffled(words, rnd)])].slice(0, 4), rnd); return { kind: 'old', options, answer: options.indexOf(word), ...q }; });
  }
  const deskQuiz = (list, seed) => quiz(list.map(r => [...openDesk(r).rounds, ...others(r)].filter(x => x.pieces.length).map(x => { const no = x.said.filter(y => !y.ok), yes = x.said.filter(y => y.ok), who = l => l.map(y => nameOf(r, y.seat)).join('、');
    return { word: x.word, words: x.words, wrong: no.map(y => y.word).filter(Boolean), ask: `${x.seat === undefined ? '你在自己手机上' : nameOf(r, x.seat) + '在那一桌'}画的，这是什么？`, seat: x.seat === undefined ? r.t : x.seat, pieces: x.pieces, all: x.pieces, d: r.d, tell: `${x.seat === undefined ? '你' : nameOf(r, x.seat)}画的${x.word}，${yes.length ? `${who(yes)}猜中了` : '没有人猜中'}` }; })), seed);
  const touchQuiz = (list, seed) => quiz(list.map(r => openTouch(r).holes.filter(h => h.ps.length).map(h => ({ word: h.word, words: h.words, wrong: h.wrong, ask: `这是${r.n[h.by]}添的第一笔，想画什么？`, seat: h.by, pieces: whole(h, h.ps.slice(0, 1)), all: whole(h), d: r.d, tell: `${r.n[h.by]}添的${h.word}，${h.points ? `${r.n[1 - h.by]}第 ${h.wrong.length + 1} 笔猜中了` : `${r.n[1 - h.by]}没猜出来`}` }))), seed);

  const others = r => (r.o || []).length ? L.open(r.c, r.o).rounds.flatMap((x, k) => x.pics.map(p => ({ ...p, words: W.at(T.deal(r.c)[k].group).words.map(w => w.name), p: r.o.find(y => y.t === p.seat).p.split('_')[k] }))) : [];
  /* 桌上册里的画，交给 crowd.js 的 kinds 摆进“同一个词，几种画法”。 */
  const arts = list => list.flatMap(r => { const p = r.p.split('_'); return [...openDesk(r).rounds.map((x, k) => ({ word: x.word, pieces: x.pieces, p: p[k], seat: r.t, who: isNamed(r, r.t) ? r.n[r.t] : '你', d: r.d, ok: x.said.some(y => y.ok) })), ...others(r).map(x => ({ word: x.word, pieces: x.pieces, p: x.p, seat: x.seat, who: nameOf(r, x.seat), d: r.d, ok: x.ok > 0 }))]; });
  const api = { desks, touches, join, wall, star, starOf, ofDesk, openDesk, deskStats, deskQuiz, nameOf, ofTouch, openTouch, touchStats, touchQuiz, whole, arts };
  root.QH = Object.assign(root.QH || {}, { keep: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
