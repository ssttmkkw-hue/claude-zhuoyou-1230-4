/* 备份与搬家：把画册、成绩这些记录变成一段文字，在另一台手机上合进来。纯函数，不碰存储。
   只增不减：合并时本机已有的优先，所以同一份合两次、合错了旧的一份，都不会丢东西。
   data 为 { album, daily, best, book, bank, names, match, dash, dashtwin, golf, golfhard, morph, stroke, mates, crowds, tales, pair, desks, touches }，stroke 是只添一笔各种搭档的最好成绩，dashtwin 是撞脸连猜的最好成绩，mates 是默契册，crowds 是聚会册，tales 是传画册，pair 是双人局的名字，desks 是桌上册，touches 是添笔册；外来的一律先过 clean。 */
(function (root) {
  'use strict';
  const QH = root.QH || {}, B = QH.album || require('./album.js'), Y = QH.diary || require('./diary.js'), T = QH.teach || require('./teach.js'), M = QH.match || require('./match.js'), G = QH.game || require('./game.js'), H = QH.dash || require('./dash.js'), O = QH.golf || require('./golf.js'), V = QH.morph || require('./morph.js'), D = QH.stroke || require('./stroke.js'), E = QH.pact || require('./pact.js'), C = QH.crowd || require('./crowd.js'), N = QH.tale || require('./tale.js'), KP = QH.keep || require('./keep.js');
  const APP = 'quhua', VERSION = 1, PAGES = 5;
  const plain = o => o && typeof o === 'object' && !Array.isArray(o) ? o : {};
  function clean(d) {
    d = plain(d); const daily = Y.tidy(d.daily);
    const best = Object.fromEntries(Object.entries(plain(d.best)).filter(([k, b]) => { const p = /^(\d+)x[12]k?s?$/.exec(k); return p && G.HEADS.includes(+p[1]) && b && Number.isInteger(b.score) && b.score >= -4 * M.ROUNDS && b.score <= 5 * M.ROUNDS; }).map(([k, b]) => [k, { score: b.score, seed: b.seed >>> 0 }]));
    const called = (l, max) => (Array.isArray(l) ? l : []).slice(0, max).map(s => typeof s === 'string' ? [...s.replace(/\s+/g, '')].slice(0, M.CROWD.len).join('') : ''), names = called(d.names, M.CROWD.max), pair = called(d.pair, 2);
    const bank = typeof d.bank === 'string' ? d.bank.slice(0, M.BANK.max * (M.BANK.len + 2)) : '';
    return { album: B.tidy(d.album), daily, best, book: T.tidy(d.book), bank, names, match: M.valid(d.match) ? d.match : null, dash: H.tidy(d.dash), dashtwin: H.tidy(d.dashtwin), golf: O.best(d.golf), golfhard: O.best(d.golfhard), morph: V.best(d.morph), stroke: D.best(d.stroke), mates: E.tidy(d.mates), crowds: C.tidy(d.crowds), tales: N.tidy(d.tales), pair, desks: KP.desks.tidy(d.desks), touches: KP.touches.tidy(d.touches) };
  }
  /* brief 为真时不带往日那些局的画，各本册子也只带最近几局，短得多，适合复制成文字。 */
  function pack(data, day, brief) {
    const d = clean(data); if (brief) { d.daily = { ...d.daily, games: {} }; d.mates = d.mates.slice(-PAGES); d.crowds = d.crowds.slice(-PAGES); d.tales = d.tales.slice(-PAGES); d.desks = d.desks.slice(-PAGES); d.touches = d.touches.slice(-PAGES); }
    return JSON.stringify({ app: APP, v: VERSION, day, ...d });
  }
  /* 读一份备份。前后夹着别的字也认；不完整或不是备份，带 error。 */
  function read(text) {
    const s = String(text), a = s.indexOf('{'), b = s.lastIndexOf('}'); let d = null;
    try { d = JSON.parse(s.slice(a, b + 1)); } catch { return { error: a >= 0 && s.includes(`"${APP}"`) ? '这份备份不完整，可能没有复制全' : '这不是抢画快猜的备份' }; }
    if (!d || d.app !== APP) return { error: '这不是抢画快猜的备份' };
    if (d.v !== VERSION) return { error: '这份备份来自别的版本，请两边都刷新一下再试' };
    return { data: clean(d), day: M.dayNo(String(d.day)) ? String(d.day) : '', error: '' };
  }
  /* 把 other 合进 mine。返回合好的一份和各多了几样。 */
  function merge(mine, other) {
    const a = clean(mine), b = clean(other), key = x => x.g + '|' + x.w;
    const album = a.album.slice(), had = new Map(album.map((x, i) => [key(x), i])), n = { album: 0, better: 0 };
    for (const x of b.album) { const i = had.get(key(x)); if (i === undefined) { album.push(x); n.album++; } else if (x.s > album[i].s && !album[i].f) { album[i] = x; n.better++; } }
    const best = { ...a.best }; n.best = 0; for (const [k, x] of Object.entries(b.best)) if (!best[k] || x.score > best[k].score) { best[k] = x; n.best++; }
    const known = new Set(a.book.map(x => key(x) + x.p)), book = T.tidy([...b.book.filter(x => !known.has(key(x) + x.p)), ...a.book]); n.book = book.filter(x => !known.has(key(x) + x.p)).length;
    const daily = Y.merge(a.daily, b.daily); n.days = Object.keys({ ...daily.days, ...daily.late }).filter(k => daily.days[k] !== a.daily.days[k] || daily.late[k] !== a.daily.late[k]).length; n.games = Object.keys(daily.games).filter(k => !a.daily.games[k]).length;
    const bank = a.bank.trim() ? a.bank : b.bank, names = a.names.some(Boolean) ? a.names : b.names, match = a.match || b.match;
    n.bank = bank !== a.bank ? 1 : 0; n.names = names !== a.names && names.some(Boolean) ? 1 : 0; n.match = match && !a.match ? 1 : 0;
    const more = k => { const v = b[k] && (!a[k] || b[k].score > a[k].score) ? b[k] : a[k]; n[k] = v !== a[k] ? 1 : 0; return v; }, dash = more('dash'), dashtwin = more('dashtwin');
    const less = k => { const v = b[k] && (!a[k] || b[k] < a[k]) ? b[k] : a[k]; n[k] = v !== a[k] ? 1 : 0; return v; }, golf = less('golf'), golfhard = less('golfhard'), morph = less('morph'); // 越小越好
    const stroke = { ...a.stroke }; n.stroke = 0; for (const [k, v] of Object.entries(b.stroke)) if (v > (stroke[k] || 0)) { stroke[k] = v; n.stroke++; }
    const { list: mates, n: pages } = E.merge(a.mates, b.mates), pair = a.pair.some(Boolean) ? a.pair : b.pair; n.mates = pages; const { list: crowds, n: parties } = C.merge(a.crowds, b.crowds); n.crowds = parties; const { list: tales, n: told } = N.merge(a.tales, b.tales); n.tales = told; n.pair = pair !== a.pair && pair.some(Boolean) ? 1 : 0;
    const { list: desks, n: seated, full } = KP.desks.merge(a.desks, b.desks), { list: touches, n: touched } = KP.touches.merge(a.touches, b.touches); n.desks = seated; n.deskart = full; n.touches = touched;
    return { data: { album, daily, best, book, bank, names, match, dash, dashtwin, golf, golfhard, morph, stroke, mates, crowds, tales, pair, desks, touches }, news: n };
  }
  /* 多了什么，逐条说出来；没有新东西就是空的。 */
  const tell = n => [n.album && `画册多 ${n.album} 幅`, n.better && `画册有 ${n.better} 幅换成没有人认错的`, n.days && `每日一题多 ${n.days} 天的成绩`, !n.days && n.games && `每日一题补回 ${n.games} 天的画`, n.best && `${n.best} 档最好成绩更高`, n.dash && '看图连猜的最好成绩', n.dashtwin && '撞脸连猜的最好成绩', n.golf && '省着画的最好成绩', n.golfhard && '省着画挑剔档的最好成绩', n.morph && '变一变的最好成绩', n.stroke && '只添一笔的最好成绩', n.book && `教过机器的画法多 ${n.book} 幅`, n.bank && '自己写的词', n.names && '聚会的名字', n.mates && `默契册多 ${n.mates} 局`, n.crowds && `聚会册多 ${n.crowds} 局`, n.tales && `传画册多 ${n.tales} 条`, n.desks && `桌上册多 ${n.desks} 桌`, n.deskart && `桌上册有 ${n.deskart} 桌补上了别人的画`, n.touches && `添笔册多 ${n.touches} 局`, n.pair && '双人局的名字', n.match && '最近的一局'].filter(Boolean);
  const api = { clean, pack, read, merge, tell };
  root.QH = Object.assign(root.QH || {}, { backup: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
