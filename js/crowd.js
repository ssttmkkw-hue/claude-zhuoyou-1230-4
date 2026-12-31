/* 聚会册：聚会局每打完一局记一页，每幅画、谁在什么时候猜了什么都留着；能出题考大家，也能给每个人评个称号。
   另有“同一个词，几种画法”，把默契册、聚会册和画册里画过同一个词的画找到一起。纯函数，不碰存储。
   一页为 { id, d: 日期, n: [按座次的名字], z: 快慢 1 或 2, w: [每幅的六个词，用空格连着], a: [每幅的词号], g: [每幅的抢答 [席位, 词号, 十分之几秒]], p: 压缩后的画, r: 1 表示两人接力, b: 接力时每件是谁放的, s: 选出的最妙一幅是第几幅 }，r、b、s 没有就不写。
   第 k 幅由第 k % 人数 席画，接力时下一席是搭档。得分由 g 算出，不另存。 */
(function (root) {
  'use strict';
  const QH = root.QH || {}, M = QH.match || require('./match.js'), G = QH.game || require('./game.js'), C = QH.party || require('./party.js'), E = QH.pact || require('./pact.js'), B = QH.album || require('./album.js');
  const MAX = 60, ASK = 5, FEWEST = 3, SHOW = 12; // 最多留几页，一次问几题，少于几题就不问，同一个词最多摆几幅
  const HALF = 225; // 标准局一半时间，单位十分之一秒
  const sum = l => l.reduce((a, b) => a + b, 0);

  /* 打完的一局变成一页。没打完返回 null。 */
  function of(m, day) {
    if (m.mode !== 'party' || !M.standings(m).done) return null;
    const vs = m.rounds.map((_, k) => M.open(m, k).view());
    const r = { d: day, n: m.names.slice(), z: m.pace, w: vs.map(v => v.words.join(' ')), a: vs.map(v => v.answer), g: vs.map(v => v.guesses.map(g => [g.seat, g.word, Math.floor(g.t / 100)])), p: M.packPics(vs.map(v => v.pieces)), ...m.relay && { r: 1, b: vs.map(v => v.pieces.map(p => p.by).join('')) } };
    return { id: E.mark([m.seed, JSON.stringify(r.g), r.p].join('|')), ...r, ...m.star && { s: m.star.k } };
  }
  const drawersOf = (r, k) => r.r ? [k % r.n.length, (k + 1) % r.n.length] : [k % r.n.length];
  const words = (r, k) => r.w[k].split(' '), wordOf = (r, k) => words(r, k)[r.a[k]];
  const solve = (r, k) => r.g[k].find(g => g[1] === r.a[k]); // 猜中的那一次，没人猜中就没有
  const art = r => { const pics = M.unpackPics(r.p, r.w.length); return pics && r.r ? pics.map((ps, k) => ps.map((p, i) => ({ ...p, by: +r.b[k][i] }))) : pics; };
  function sound(r) {
    if (!r || typeof r !== 'object' || !/^[0-9a-z]{1,8}$/.test(r.id) || typeof r.d !== 'string' || Number.isNaN(M.dayNo(r.d)) || ![1, 2].includes(r.z)) return false;
    if (!Array.isArray(r.n) || r.n.length < M.CROWD.min || r.n.length > M.CROWD.max || !r.n.every(s => typeof s === 'string')) return false;
    const p = M.parseNames(r.n), n = r.n.length, N = Array.isArray(r.w) ? r.w.length : 0; if (p.error || p.names.some((s, i) => s !== r.n[i]) || N !== n && N !== n * 2) return false;
    if (![r.a, r.g].every(l => Array.isArray(l) && l.length === N) || !r.w.every(w => typeof w === 'string' && (l => l.length === 6 && new Set(l).size === 6 && l.every(E.isWord))(w.split(' '))) || !r.a.every(a => Number.isInteger(a) && a >= 0 && a < 6)) return false;
    if (r.r !== undefined && (r.r !== 1 || n < M.CROWD.relay)) return false;
    const okay = (l, k) => Array.isArray(l) && l.every((g, i) => Array.isArray(g) && g.length === 3 && g.every(Number.isInteger) && g[0] >= 0 && g[0] < n && !drawersOf(r, k).includes(g[0]) && g[1] >= 0 && g[1] < 6 && g[2] >= (i ? l[i - 1][2] : 0) && g[2] < HALF * 2 * r.z && l.findIndex(x => x[0] === g[0]) === i && l.findIndex(x => x[1] === g[1]) === i && (g[1] !== r.a[k] || i === l.length - 1));
    if (!r.g.every(okay) || typeof r.p !== 'string') return false;
    const pics = M.unpackPics(r.p, N); return !!pics && (!r.r || Array.isArray(r.b) && r.b.length === N && r.b.every((b, k) => typeof b === 'string' && b.length === pics[k].length && [...b].every(c => drawersOf(r, k).includes(+c))));
  }
  /* 读回，坏掉的、重复的都丢开，只留最近的。 */
  const tidy = list => (Array.isArray(list) ? list : []).filter(sound).filter((r, i, all) => all.findIndex(x => x.id === r.id) === i).slice(-MAX)
    .map(({ id, d, n, z, w, a, g, p, r, b, s }) => ({ id, d, n: n.slice(), z, w: w.slice(), a: a.slice(), g: g.map(l => l.map(x => x.slice())), p, ...r && { r: 1, b: b.slice() }, ...Number.isInteger(s) && s >= 0 && s < w.length && { s } }));
  const put = (list, r) => list.some(x => x.id === r.id) ? list : [...list, r].slice(-MAX);
  const merge = (a, b) => E.merge(a, b, MAX);

  /* 每个人的得分，规则同 party.js。 */
  function scores(r) {
    const s = r.n.map(() => 0);
    r.g.forEach((l, k) => { for (const [seat, word, t] of l) if (word === r.a[k]) { const n = t < HALF * r.z ? C.EARLY : C.LATE; for (const i of [seat, ...drawersOf(r, k)]) s[i] += n; } else s[seat] += C.WRONG; });
    return s;
  }
  const winners = r => { const s = scores(r), top = Math.max(...s); return s.flatMap((x, i) => x === top ? [i] : []); };
  /* 一局里每个人猜中、猜错几次，画了几幅、几幅被认出，画用了几件。 */
  const tally = r => { const pics = M.unpackPics(r.p, r.w.length); return r.n.map((_, i) => { const mine = r.w.flatMap((_, k) => drawersOf(r, k).includes(i) ? [k] : []), known = mine.filter(k => solve(r, k)); return { hit: r.g.filter((l, k) => (solve(r, k) || [])[0] === i).length, miss: r.g.filter((l, k) => l.some(g => g[0] === i && g[1] !== r.a[k])).length, drawn: mine.length, known: known.length, lost: mine.filter(k => pics[k].length && !solve(r, k)).length, blank: mine.some(k => !pics[k].length), pieces: sum(mine.map(k => pics[k].length)), wait: known.length ? sum(known.map(k => solve(r, k)[2])) / known.length : Infinity }; }); };

  /* 每人一个称号，只看这一局。每个称号只给一个人，而且这个人确实做到了；轮不上的给最后一个。 */
  const TITLES = [
    { name: '火眼金睛', able: t => t.hit > 0, by: t => t.hit, tell: t => `猜中 ${t.hit} 次，全场最多` },
    { name: '一画就懂', able: t => t.known > 0, by: t => -t.wait, tell: t => `画的平均 ${(Math.floor(t.wait) / 10).toFixed(1)} 秒就被认出` },
    { name: '抽象大师', able: t => t.lost > 0, by: t => t.lost, tell: t => `有 ${t.lost} 幅谁也没看懂` },
    { name: '敢猜敢错', able: t => t.miss > 0, by: t => t.miss, tell: t => `猜错 ${t.miss} 次，全场最多` },
    { name: '惜墨如金', able: t => t.known > 0 && !t.blank, by: t => -t.pieces / t.drawn, tell: t => `总共只用 ${t.pieces} 件` },
    { name: '精雕细琢', able: t => t.pieces > 0, by: t => t.pieces, tell: t => `用了 ${t.pieces} 件，全场最多` },
    /* 下面三个只要做到就行，不必是全场之最 */
    { name: '百发百中', able: t => t.hit > 0 && !t.miss, by: () => 0, tell: t => `抢答 ${t.hit} 次，全都猜中` },
    { name: '人见人懂', able: t => t.known === t.drawn, by: () => 0, tell: () => '画的每一幅都被认出' },
    { name: '按兵不动', able: t => !t.hit && !t.miss, by: () => 0, tell: () => '一次也没抢答' }
  ];
  function titles(r) {
    const t = tally(r), out = r.n.map(() => null);
    for (const x of TITLES) { if (x.name === '惜墨如金' && t.every(y => y.pieces === t[0].pieces) || x.name === '精雕细琢' && t.every(y => y.pieces === t[0].pieces)) continue; const top = Math.max(...t.filter(x.able).map(x.by)), i = t.findIndex((y, i) => !out[i] && x.able(y) && x.by(y) === top); if (i >= 0) out[i] = { name: x.name, tip: x.tell(t[i]) }; }
    return out.map(x => x || { name: '气氛担当', tip: '少一个人就不热闹' });
  }

  const crews = E.crews, crewOf = E.crewOf;
  /* 同一班人的累计。换了座位也按名字算。 */
  function stats(list) {
    const names = list[list.length - 1].n, who = names.map(name => ({ name, won: 0, hit: 0, known: 0, drawn: 0 }));
    for (const r of list) { const t = tally(r), w = winners(r); r.n.forEach((name, i) => { const x = who.find(y => y.name === name); x.won += w.includes(i); for (const k of ['hit', 'known', 'drawn']) x[k] += t[i][k]; }); }
    return { games: list.length, drawings: sum(list.map(r => r.w.length)), known: sum(list.map(r => r.w.filter((_, k) => solve(r, k)).length)), who: who.sort((a, b) => b.won - a.won || b.hit - a.hit) };
  }
  /* 刚打完的这一局，是这班人的第几局。 */
  const news = (list, id) => { const me = list.find(r => r.id === id); return me ? { nth: list.filter(r => crewOf(r) === crewOf(me)).indexOf(me) + 1 } : null; };

  /* ---- 出题，每题的样子同 pact.js ---- */
  const team = (r, k) => drawersOf(r, k).map(i => r.n[i]).join('和');
  const tellOf = (r, k) => { const s = solve(r, k); return `${team(r, k)}画的${wordOf(r, k)}，${s ? `${r.n[s[0]]}猜中了` : '没有人猜中'}`; };
  const once = (r, k) => r.w.filter((_, j) => wordOf(r, j) === wordOf(r, k)).length === 1;
  function make(r, pics, k, kind, options, right, rnd, ask, pieces, tell = tellOf(r, k)) { const l = G.shuffled(options, rnd); return { kind, ask, options: l, answer: l.indexOf(right), i: k, seat: k % r.n.length, pieces, all: pics[k], tell }; }
  /* 认画题的选项都出自当时那六个词，被猜错过的先放进来。 */
  const wordsFor = (r, k, rnd) => { const ws = words(r, k), wrong = r.g[k].filter(g => g[1] !== r.a[k]).map(g => ws[g[1]]); return [...new Set([wordOf(r, k), ...wrong, ...G.shuffled(ws, rnd)])].slice(0, 4); };
  /* 拿一局的画考大家。同一局每次问的都一样；凑不够几题就返回空表。 */
  function quiz(r) {
    const rnd = G.rng(parseInt(r.id, 36) >>> 0), pics = art(r), used = new Set(), out = [], all = G.shuffled(pics.map((_, i) => i), rnd), n = r.n.length;
    const pick = f => { const k = all.find(x => !used.has(x) && pics[x].length > 0 && f(x)); if (k !== undefined) used.add(k); return k; };
    const some = (seats, right) => [right, ...G.shuffled(seats.filter(i => i !== right), rnd)].slice(0, 4).map(i => r.n[i]), seats = r.n.map((_, i) => i);
    const ASKS = {
      said: k => { const ws = words(r, k), [seat, word] = r.g[k].find(g => g[1] !== r.a[k]), right = ws[word]; return make(r, pics, k, 'said', [right, ...G.shuffled(ws.filter((_, i) => i !== word && i !== r.a[k]), rnd).slice(0, 3)], right, rnd, `这幅画的是${wordOf(r, k)}，${r.n[seat]}当时猜成了什么？`, pics[k], `${r.n[seat]}把${team(r, k)}画的${wordOf(r, k)}猜成了${right}`); },
      solver: k => { const right = solve(r, k)[0]; return make(r, pics, k, 'solver', some(seats.filter(i => !drawersOf(r, k).includes(i)), right), r.n[right], rnd, `这幅${wordOf(r, k)}，当时是谁猜中的？`, pics[k]); },
      who: k => { const [a, b] = drawersOf(r, k), right = r.r ? b : a; return make(r, pics, k, 'who', some(r.r ? seats.filter(i => i !== a) : seats, right), r.n[right], rnd, r.r ? `“${wordOf(r, k)}”是谁和${r.n[a]}一起画的？` : `“${wordOf(r, k)}”是谁画的？`, []); },
      fast: k => make(r, pics, k, 'fast', [wordOf(r, k), ...all.filter(j => slower(j, k)).slice(0, 3).map(j => wordOf(r, j))], wordOf(r, k), rnd, '这几幅里，哪一幅最快被认出来？', [], `${tellOf(r, k)}，只用了 ${(solve(r, k)[2] / 10).toFixed(1)} 秒`),
      first: k => make(r, pics, k, 'first', wordsFor(r, k, rnd), wordOf(r, k), rnd, '只露出一件，这是哪幅画？', pics[k].slice(0, 1)),
      flip: k => make(r, pics, k, 'flip', wordsFor(r, k, rnd), wordOf(r, k), rnd, '倒过来看，这画的是什么？', pics[k])
    };
    const slower = (j, k) => j !== k && once(r, j) && solve(r, j) && solve(r, j)[2] > solve(r, k)[2];
    const FIT = { said: k => r.g[k].some(g => g[1] !== r.a[k]), solver: k => !!solve(r, k), who: k => once(r, k), fast: k => once(r, k) && solve(r, k) && all.filter(j => slower(j, k)).length >= 2, first: k => pics[k].length > 1, flip: () => true };
    for (const kind of ['said', 'fast', 'solver', 'who', 'first', 'flip', 'solver', 'first', 'flip']) { if (out.length === ASK) break; const k = pick(FIT[kind]); if (k !== undefined) out.push(ASKS[kind](k)); }
    return out.length < FEWEST ? [] : G.shuffled(out, rnd);
  }
  /* 旧画重猜：先从不同的局里抽。 */
  function revisit(list, seed) {
    const rnd = G.rng(seed), out = [], decks = G.shuffled(list, rnd).map(r => { const pics = art(r); return G.shuffled(pics.map((_, k) => k).filter(k => pics[k].length), rnd).map(k => ({ r, pics, k })); });
    for (let i = 0; i < M.CROWD.max * 2 && out.length < ASK; i++) for (const d of decks) if (d[i] && out.length < ASK) out.push(d[i]);
    return out.map(({ r, pics, k }) => ({ ...make(r, pics, k, 'old', wordsFor(r, k, rnd), wordOf(r, k), rnd, `${team(r, k)}画的，这是什么？`, pics[k]), d: r.d }));
  }

  /* 同一个词，几种画法。只列有两幅以上不同画的词，画得多的在前；每个词里新画的在前，一模一样的只摆一幅。
     返回 [{ word, arts: [{ pieces, seat, who, d, ok }] }]，画册里的画不知道是谁、哪天画的，who、d 为空。more 是别的册子里的画，样子同下面拼出来的（见 keep.js 的 arts）。 */
  function kinds(mates, crowds, album, more = []) {
    const all = [
      ...mates.flatMap(r => { const p = r.p.split('_'); return E.art(r).map((pieces, i) => ({ word: r.w[i], pieces, p: p[i], seat: i % 2, who: r.n[i % 2], d: r.d, ok: r.a[i] === r.w[i] })); }),
      ...crowds.flatMap(r => { const p = r.p.split('_'); return art(r).map((pieces, k) => ({ word: wordOf(r, k), pieces, p: p[k], seat: k % r.n.length, who: team(r, k), d: r.d, ok: !!solve(r, k) })); }),
      ...more
    ].sort((a, b) => a.d < b.d ? 1 : a.d > b.d ? -1 : 0).concat(album.map(b => ({ word: b.w, pieces: B.drawn(b), p: b.p, seat: 0, who: '', d: '', ok: true })));
    const by = new Map(); for (const { p, ...x } of all) { if (!x.pieces.length) continue; if (!by.has(x.word)) by.set(x.word, new Map()); const l = by.get(x.word); if (!l.has(p)) l.set(p, x); }
    return [...by].filter(([, l]) => l.size > 1).map(([word, l]) => ({ word, arts: [...l.values()].map(({ word: _, ...x }) => x).slice(0, SHOW) })).sort((a, b) => b.arts.length - a.arts.length);
  }
  const api = { MAX, of, tidy, put, merge, art, drawersOf, wordOf, solve, scores, winners, tally, titles, crews, stats, news, quiz, revisit, tellOf, team, kinds };
  root.QH = Object.assign(root.QH || {}, { crowd: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
