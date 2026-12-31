/* 一桌的画凑到一起：人手一台打完后，每台手机把自己画的、别人在这台上猜的压成一条链接，变成二维码；谁想看全桌的，用手机相机一个个扫。
   扫到的先按座位收着，凑齐了就能摊开看：同一轮的画摆在一起，各人猜成什么也都知道，总分也有了。手机之间仍然不联网，全靠扫。
   一份为 { t: 座位, p: 压缩后的画，同桌上册, g: [每轮各人猜的] }。纯函数，不碰存储。
   链接为 #k=版本.桌号.座位.猜的.画.校验。猜的每个一位数，看不出来为 0，第几个词为 1 到 6；画里每件四个字，每幅前面先说有几件。 */
(function (root) {
  'use strict';
  const QH = root.QH || {}, M = QH.match || require('./match.js'), W = QH.words || require('./words.js'), T = QH.table || require('./table.js'), S = QH.shapes || require('./shapes.js');
  const VERSION = 1, KEEP = 12 * 3600e3, ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'; // KEEP：没有自己那一桌的浏览器里，收到的留多久；桌号会重复，隔夜的不算数
  const side = S.GRID * 20 + 1; // 横竖各有几档，见 match.js 的 packPics
  /* 七个字的一件压成四个字。 */
  const tight = c => { let v = +c[0]; for (const [x, n] of [[parseInt(c.slice(1, 3), 36), side], [parseInt(c.slice(3, 5), 36), side], [parseInt(c[5], 36), 11], [+c[6], 8]]) v = v * n + x; return [18, 12, 6, 0].map(i => ABC[v >> i & 63]).join(''); };
  const loose = s => { let v = [...s].reduce((a, c) => a * 64 + ABC.indexOf(c), 0); const take = n => { const x = v % n; v = Math.floor(v / n); return x; }, rot = take(8), size = take(11), y = take(side), x = take(side); return v + [x, y].map(n => n.toString(36).padStart(2, '0')).join('') + size.toString(36) + rot; };
  const check = s => String([...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 997, 7)).padStart(3, '0');
  const cut = p => p.split('_').map(s => s === '0' ? [] : s.match(/.{7}/g));

  /* 打完的一桌，自己这一份。 */
  const mine = s => T.turn(s).stage === 'over' ? { t: s.seat, p: s.done.map(d => d.p).join('_'), g: s.done.map(d => d.g.slice()) } : null;
  /* 一份对不对得上这个桌号。 */
  function sound(code, x) {
    if (!T.isCode(code) || !x || typeof x !== 'object') return false; const { n, rounds } = T.about(code);
    return Number.isInteger(x.t) && x.t >= 0 && x.t < n && typeof x.p === 'string' && !!M.unpackPics(x.p, rounds) && Array.isArray(x.g) && x.g.length === rounds && x.g.every(l => Array.isArray(l) && l.length === n - 1 && l.every(w => Number.isInteger(w) && w >= T.PASS && w <= 5));
  }
  function pack(code, x) { const body = [VERSION, code, x.t, x.g.flat().map(w => w + 1).join(''), cut(x.p).map(l => l.length + l.map(tight).join('')).join('')].join('.'); return `#k=${body}.${check(body)}`; }
  /* 不是这种链接返回 null；坏了的带 error。 */
  function unpack(hash) {
    if (!/^#k=/.test(hash)) return null; const bad = { error: '链接不完整' }, all = hash.slice(3), at = all.lastIndexOf('.'), [v, c, t, g, a, ...more] = all.slice(0, at).split('.');
    if (/^\d+$/.test(v) && +v !== VERSION) return { error: '两边的游戏版本不同，请都刷新一下再试' };
    if (at < 0 || more.length || a === undefined || check(all.slice(0, at)) !== all.slice(at + 1) || !/^\d{4,5}$/.test(c) || !T.isCode(+c) || !/^\d$/.test(t) || !/^[0-6]+$/.test(g) || !/^[\w-]+$/.test(a)) return bad;
    const { n, rounds } = T.about(+c), pics = []; let i = 0; if (g.length !== rounds * (n - 1)) return bad;
    while (i < a.length) { const k = +a[i++]; if (!(k >= 0 && k <= S.MAX_PIECES) || i + k * 4 > a.length) return bad; pics.push((a.slice(i, i + k * 4).match(/.{4}/g) || []).map(loose).join('') || '0'); i += k * 4; }
    const x = { t: +t, p: pics.join('_'), g: Array.from({ length: rounds }, (_, k) => [...g.slice(k * (n - 1), (k + 1) * (n - 1))].map(w => w - 1)) };
    return sound(+c, x) ? { code: +c, part: x, error: '' } : bad;
  }
  /* 分清是谁的那几张，三位校验不够：两个人的偶尔会一样。 */
  function tag(s) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h.toString(36).padStart(7, '0'); }
  /* 码太密时拆成几张，轮流亮：#h=编号.第几张.共几张.一段。只给网页里的扫码用，不带网址，每张最多 78 字节，码只有 33 格宽。 */
  const PIECE = 62;
  function split(hash) { const all = hash.slice(3), n = Math.max(2, Math.ceil(all.length / PIECE)), size = Math.ceil(all.length / n); return Array.from({ length: n }, (_, i) => `#h=${tag(all)}.${i + 1}.${n}.${all.slice(i * size, (i + 1) * size)}`); }
  /* 收一张。bag 是一次扫码里攒着的，先后不拘。不是这种码返回 null；凑齐那一刻带 hash，之后再扫到的带 done。 */
  function gather(bag, text) {
    const m = /^#h=([0-9a-z]{7})\.([1-9])\.([2-9])\.([\w.-]+)$/.exec(text); if (!m || +m[2] > +m[3]) return null; const [, id, i, n, part] = m, key = id + n; if (bag[key] === true) return { done: true };
    const l = bag[key] = bag[key] || Array(+n).fill(null); l[i - 1] = part; const have = l.filter(x => x !== null).length; if (have < l.length) return { have, n: l.length };
    const all = l.join(''); if (tag(all) !== id) { delete bag[key]; return { have: 0, n: l.length }; } bag[key] = true; return { have, n: l.length, hash: '#k=' + all };
  }
  /* 收一份：同一座位再收就换掉，按座位排。 */
  const put = (list, x) => [...list.filter(y => y.t !== x.t), { t: x.t, p: x.p, g: x.g.map(l => l.slice()) }].sort((a, b) => a.t - b.t);
  const same = (a, b) => a.t === b.t && a.p === b.p && JSON.stringify(a.g) === JSON.stringify(b.g);
  const tidy = (code, list) => (Array.isArray(list) ? list : []).filter(x => sound(code, x)).reduce(put, []);
  /* 还没有自己那一桌的浏览器里，先这么存：{ c, at: 毫秒, l: [各份] }。别桌的、隔太久的重新开始。 */
  function hold(box, code, x, now) { const b = held(box, code, now); return { c: code, at: now, l: put(b, x) }; }
  function held(box, code, now) { return box && box.c === code && Number.isFinite(box.at) && now - box.at >= 0 && now - box.at < KEEP ? tidy(code, box.l) : []; }
  /* 这一份折成六位数，和人念的一样。 */
  const number = (code, x) => { const { n } = T.about(code), a = T.deal(code).map(d => d.targets[x.t]); return T.seal(code, x.t, Array.from({ length: n - 1 }, (_, j) => x.g.filter((l, k) => l[j] === a[k]).length)); };

  /* 摊开看。rounds 每轮为 { name: 主题, pics: [{ seat, word, pieces, said: [{ seat, word, ok }], ok: 几个人猜中, note }] }，lack 为还差的座位，total 收齐才有。 */
  function open(code, list) {
    const { n } = T.about(code), rounds = T.deal(code).map((d, k) => {
      const g = W.at(d.group), words = g.words.map(w => w.name), pics = list.map(x => { const a = d.targets[x.t], said = x.g[k].map((w, j) => ({ seat: (x.t + 1 + j) % n, word: w === T.PASS ? '' : words[w], ok: w === a })); return { seat: x.t, word: words[a], pieces: M.unpackPics(x.p, x.g.length)[k], said, ok: said.filter(y => y.ok).length }; });
      return { name: g.name, pics };
    });
    const lack = Array.from({ length: n }, (_, i) => i).filter(i => !list.some(x => x.t === i)); let total = null;
    if (!lack.length) { const [a, ...rest] = list, s = T.tidy({ ...T.create(code, a.t), done: a.p.split('_').map((p, k) => ({ p, g: a.g[k] })), sheets: rest.map(x => number(code, x)) }); total = s && T.total(s); }
    return { n, rounds, lack, total, prizes: prizes(rounds, n) };
  }
  /* 挑几幅出来说说。每幅最多说一条，先说最好笑的；画的人没落笔的不提。twin 是同一轮里领到同一个词的两幅。 */
  function prizes(rounds, n) {
    const all = rounds.flatMap((r, k) => r.pics.filter(p => p.pieces.length).map(p => ({ ...p, k }))), out = [], used = new Set(), id = p => p.k + '.' + p.seat, add = (kind, pics, more) => { if (!pics.length || pics.some(p => used.has(id(p)))) return false; pics.forEach(p => used.add(id(p))); out.push({ kind, pics, ...more }); return true; };
    const fooled = all.map(p => { const by = new Map(); for (const y of p.said) if (!y.ok && y.word) by.set(y.word, (by.get(y.word) || 0) + 1); const [word, m] = [...by].sort((a, b) => b[1] - a[1])[0] || ['', 0]; return { p, word, m }; }).filter(x => x.m > 1).sort((a, b) => b.m - a.m || a.p.ok - b.p.ok)[0];
    if (fooled) add('fooled', [fooled.p], { word: fooled.word, m: fooled.m });
    for (const r of rounds.keys()) { const l = all.filter(p => p.k === r), a = l.find(p => l.some(q => q !== p && q.word === p.word)); if (a && add('twin', l.filter(q => q.word === a.word))) break; }
    all.filter(p => p.ok === n - 1).sort((a, b) => a.pieces.length - b.pieces.length).some(p => add('clear', [p]));
    all.filter(p => !p.ok).sort((a, b) => b.pieces.length - a.pieces.length).some(p => add('lost', [p]));
    return out;
  }
  const api = { VERSION, mine, sound, pack, unpack, split, gather, put, same, tidy, hold, held, number, open };
  root.QH = Object.assign(root.QH || {}, { wall: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
