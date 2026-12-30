/* 越传越歪：一个词照着画，画再让下一个人写成字，字又照着画……传完摊开看歪成了什么样。
   一台手机轮着传，或把整条做成链接在群里接龙；人不够就让甲和乙也接几手（见 mimic.js），一个人也能玩。没有对错也不计分，所以不用机器来判。纯函数，不碰界面和存储。
   一条为 { w: 起头的词, s: [{ n: 名字, p: 压缩后的画 } 或 { n, t: 写的字 }] }，单数手画、双数手写，总手数是双数，所以最后一定是字。
   链接为 #p=版本.总手数.词.名字.内容.名字.内容……，字打散成字母和数字，只为了不让人一眼看出来，防不了存心去拆的人。 */
(function (root) {
  'use strict';
  const QH = root.QH || {}, M = QH.match || require('./match.js'), W = QH.words || require('./words.js'), E = QH.pact || require('./pact.js'), X = QH.mimic || require('./mimic.js');
  const VERSION = 1, HANDS = [4, 6, 8], CAP = 6, LEN = 10, MAX = 60, CROWD = { min: 2, max: 6 }; // 可以传几手，每幅最多几件，一次最多写几个字，册子留几条
  const STARTS = [...W.WILD, ...W.ODD];
  /* 整理写的字：去掉看不见的字符，空白并成一个，太长截短。 */
  const tidyText = (t, len = LEN) => [...String(t).replace(/[\p{C}\s]+/gu, ' ').trim()].slice(0, len).join('').trim();
  const tidyName = n => tidyText(n, M.CROWD.len).replace(/ /g, '');
  const isText = t => typeof t === 'string' && t !== '' && t === tidyText(t), isName = n => typeof n === 'string' && n === tidyName(n);
  const ink = p => { const l = typeof p === 'string' && M.unpackPics(p, 1, CAP); return l && l[0].length ? l[0] : null; };
  const drawn = i => i % 2 === 0; // 第 i 手（从 0 起）是画还是写
  /* 第 i 手做得对不对。 */
  const isHand = (h, i) => !!h && isName(h.n) && (drawn(i) ? !!ink(h.p) : isText(h.t));
  const neat = (h, i) => drawn(i) ? { n: h.n, p: h.p } : { n: h.n, t: h.t };

  /* 几个人能传几手：人人都要轮到；最后写字的不能是起头的人，不然他早就知道那个词。 */
  const lengths = people => HANDS.filter(h => h >= people && (h - 1) % people !== 0);

  /* ---- 正在传的一条 ----
     { total, w, s, pace, names: 按座位的名字（一台手机轮着传才有）, bots: 由甲或乙接手的座位（没有就不写）, from: 从哪条链接接来的, draft: 画到一半的存档, typed: 写到一半的字 } */
  const create = ({ total, pace = 1, names, bots, w = '', s = [], from = '' }) => ({ total, pace, ...names && { names: names.slice() }, ...names && bots && bots.length && { bots: bots.slice() }, w, s: s.slice(), from, draft: null, typed: '' });
  /* 现在该做什么：word 起头，draw 画，write 写，done 传完了。who 是座位，一台手机轮着传才有意义。 */
  function turn(c) {
    const k = c.s.length, stage = k >= c.total ? 'done' : !c.w ? 'word' : drawn(k) ? 'draw' : 'write';
    return { stage, k, who: c.names ? k % c.names.length : k, cue: stage === 'draw' ? k ? c.s[k - 1].t : c.w : stage === 'write' ? ink(c.s[k - 1].p) : null };
  }
  /* 做完一步。不合规矩返回 false，什么都不改。 */
  function begin(c, w) { w = tidyText(w); if (turn(c).stage !== 'word' || !w) return false; c.w = w; c.typed = ''; return true; }
  function add(c, value, name = '') {
    const { stage, k, who } = turn(c); if (stage !== 'draw' && stage !== 'write') return false;
    const n = c.names ? c.names[who] : tidyName(name), h = stage === 'draw' ? { n, p: M.packPics([value]) } : { n, t: tidyText(value) };
    if (!isHand(h, k)) return false; c.s.push(h); c.draft = null; c.typed = ''; return true;
  }
  /* 一个人玩：甲和乙坐在两边，谁起头谁排第一，从头到尾挨着的两手都不是同一个。名字和机器重了就写“我”。 */
  function lone({ total, pace, me = '', first = true }) { me = tidyName(me); if (!me || X.NAMES.includes(me)) me = '我'; return create({ total, pace, names: first ? [me, ...X.NAMES] : [X.NAMES[0], me, X.NAMES[1]], bots: first ? [1, 2] : [0, 2] }); }
  const alone = c => !!c.names && !!c.bots && c.names.length - c.bots.length === 1;
  const isBot = c => { const { stage, who } = turn(c); return stage !== 'done' && !!c.bots && c.bots.includes(who); };
  /* 轮到机器就让它做一手，只把眼前这一手给它看。轮到它起头时，词由 w 给。 */
  function botHand(c, w) {
    if (!isBot(c)) return false; if (turn(c).stage === 'word' && !begin(c, w)) return false;
    const { stage, who, cue } = turn(c), seat = X.NAMES.indexOf(c.names[who]), r = X.act(stage, cue, seat); return add(c, stage === 'draw' ? r.pieces : r.text);
  }
  /* 再来一条：一个人玩就换另一边起头，几个人玩就往后挪一位。 */
  function anew(c) {
    if (alone(c)) { const me = c.names.findIndex((_, i) => !c.bots.includes(i)); return lone({ total: c.total, pace: c.pace, me: c.names[me], first: me !== 0 }); }
    const n = c.names.length; return create({ total: c.total, pace: c.pace, names: [...c.names.slice(1), c.names[0]], bots: c.bots && c.bots.map(i => (i + n - 1) % n) });
  }
  /* 甲或乙为什么这么画、这么写。照原样重算一遍，对得上才说；对不上（比如是真人叫这个名字）返回空串。 */
  function whyOf(r, i) {
    const h = r.s[i], seat = X.NAMES.indexOf(h.n); if (seat < 0) return '';
    const x = drawn(i) ? X.act('draw', i ? r.s[i - 1].t : r.w, seat) : X.act('write', ink(r.s[i - 1].p), seat); return (drawn(i) ? M.packPics([x.pieces]) === h.p : x.text === h.t) ? x.why : '';
  }
  /* 退回自己刚做的那一手，重做。 */
  function back(c) { if (!c.s.length) return false; c.s.pop(); c.draft = null; c.typed = ''; return true; }
  /* 读回存着的进度；坏了返回 null。 */
  function resume(c) {
    if (!c || !HANDS.includes(c.total) || ![1, 2].includes(c.pace) || !Array.isArray(c.s) || c.s.length > c.total || !c.s.every(isHand) || !(c.w === '' ? !c.s.length : isText(c.w))) return null;
    if (c.names !== undefined && !(Array.isArray(c.names) && c.names.length >= CROWD.min && c.names.length <= CROWD.max && c.names.every(n => isName(n) && n) && new Set(c.names).size === c.names.length && lengths(c.names.length).includes(c.total) && c.s.every((h, i) => h.n === c.names[i % c.names.length]))) return null;
    if (c.bots !== undefined && !(c.names && Array.isArray(c.bots) && c.bots.length && c.bots.length < c.names.length && new Set(c.bots).size === c.bots.length && c.bots.every(i => X.NAMES.includes(c.names[i])))) return null;
    const draft = c.draft && Array.isArray(c.draft.acts) && Number.isFinite(c.draft.t) ? c.draft : null;
    return { ...create({ ...c, s: c.s.map(neat), from: typeof c.from === 'string' ? c.from : '' }), draft, typed: typeof c.typed === 'string' ? c.typed.slice(0, 40) : '', ...c.sent && { sent: 1 } };
  }

  /* ---- 链接 ---- */
  const enc = t => Array.from({ length: t.length }, (_, i) => (t.charCodeAt(i) ^ (0x2a5 + i * 31)).toString(36).padStart(4, '0')).join('') || '0';
  const dec = s => s === '0' ? '' : /^([0-9a-z]{4})+$/.test(s) ? s.match(/.{4}/g).map((x, i) => String.fromCharCode(parseInt(x, 36) ^ (0x2a5 + i * 31))).join('') : null;
  const pack = c => '#p=' + [VERSION, c.total, enc(c.w), ...c.s.flatMap((h, i) => [enc(h.n), drawn(i) ? h.p : enc(h.t)])].join('.');
  /* 不是这种链接返回 null；坏了的带 error。 */
  function unpack(hash) {
    if (!/^#p=/.test(hash)) return null;
    const bad = { error: '链接不完整' }, [v, total, w, ...rest] = hash.slice(3).split('.'); if (/^\d+$/.test(v) && +v !== VERSION) return { error: '两边的游戏版本不同，请都刷新一下再发' };
    if (v !== String(VERSION) || !HANDS.map(String).includes(total) || !rest.length || rest.length % 2 || rest.length / 2 > +total) return bad;
    const s = Array.from({ length: rest.length / 2 }, (_, i) => ({ n: dec(rest[i * 2]), ...drawn(i) ? { p: rest[i * 2 + 1] } : { t: dec(rest[i * 2 + 1]) } })), word = dec(w || '');
    return isText(word) && s.every(isHand) ? { total: +total, w: word, s, hash, done: s.length === +total, error: '' } : bad;
  }

  /* ---- 传完以后 ---- */
  const THIN = new Set([...'的了在是着一个和有很']); // 光有这些字相同，不算沾边
  const same = (a, b) => a.replace(/ /g, '') === b.replace(/ /g, ''), near = (a, b) => [...a].some(x => x !== ' ' && !THIN.has(x) && b.includes(x));
  const words = r => [r.w, ...r.s.filter((_, i) => !drawn(i)).map(h => h.t)]; // 起头的词和后来每次写的字
  const last = r => r.s[r.s.length - 1].t;
  /* 歪成了什么样。bend 是头一回一个字都对不上的地方：[原来的, 变成的, 第几手画, 第几手写]，没有就是 null。 */
  function verdict(r) {
    const list = words(r), i = list.findIndex((t, k) => k && !same(t, list[k - 1]) && !near(t, list[k - 1])), end = last(r);
    return { name: same(end, r.w) ? '一点没歪' : near(end, r.w) ? '还沾点边' : '歪到天边', bend: i < 0 ? null : [list[i - 1], list[i], i * 2 - 1, i * 2] };
  }
  const whoOf = (r, i) => r.s[i].n || `第 ${i + 1} 手`;
  /* 用哪种颜色：同一个名字同一种，没写名字的按次序。 */
  const seatOf = (r, i) => (r.s[i].n ? r.s.findIndex(h => h.n === r.s[i].n) : i) % CROWD.max;

  /* ---- 传画册：{ id, d: 日期, w, s, x: 选出的最离谱的一手 } ---- */
  function of(c, day) { return c.s.length === c.total && c.w ? { id: E.mark([c.w, ...c.s.flatMap(h => [h.n, h.p || h.t])].join('|')), d: day, w: c.w, s: c.s.map(neat) } : null; }
  function tidy(list) {
    const ok = r => r && typeof r === 'object' && /^[0-9a-z]{1,8}$/.test(r.id) && typeof r.d === 'string' && !Number.isNaN(M.dayNo(r.d)) && isText(r.w) && Array.isArray(r.s) && HANDS.includes(r.s.length) && r.s.every(isHand);
    return (Array.isArray(list) ? list : []).filter(ok).filter((r, i, all) => all.findIndex(x => x.id === r.id) === i).slice(-MAX)
      .map(({ id, d, w, s, x }) => ({ id, d, w, s: s.map(neat), ...Number.isInteger(x) && x >= 0 && x < s.length && { x } }));
  }
  const put = (list, r) => list.some(x => x.id === r.id) ? list : [...list, r].slice(-MAX);
  const blame = (list, id, x) => list.map(r => r.id === id ? { ...r, x } : r);
  const merge = (a, b) => E.merge(a, b, MAX);
  const api = { HANDS, CAP, LEN, MAX, CROWD, STARTS, tidyText, tidyName, ink, drawn, lengths, create, turn, begin, add, lone, alone, isBot, botHand, anew, whyOf, back, resume, pack, unpack, verdict, last, whoOf, seatOf, of, tidy, put, blame, merge };
  root.QH = Object.assign(root.QH || {}, { tale: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
