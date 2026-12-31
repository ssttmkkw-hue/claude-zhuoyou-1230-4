/* 人手一台：二到六个人各拿自己的手机，输同一个桌号。手机之间不传任何东西，题目全由桌号算出，所以大家看到的主题一样，词各不相干。
   一起画，画完把手机顺时针递一圈，每个人在别人的手机上猜；转回来揭晓。最后各报六位数，合成总分。纯函数，不碰页面和存储。
   开桌的人可以写上各座的名字，跟着链接和二维码走；只输桌号上桌的看不到，就用几号称呼。
   桌号的后四位里，末位说明几个人、画什么词：(人数 − 2) × 2，撞脸词再加 1。限了怎么画的桌号是五位，最前面多的一位说明限什么，见 RULES。
   deal、again、seal、RULES、limit 的算法和题库里词组的次序发布后不能改，否则两台手机版本不同时题目会对不上。 */
(function (root) {
  'use strict';
  const QH = root.QH || {}, W = QH.words || require('./words.js'), G = QH.game || require('./game.js'), M = QH.match || require('./match.js');
  const MIN = 2, MAX = 6, VERSION = 1, PASS = -1; // PASS 是看不出来、跳过
  const RULES = [{ name: '不限制', tip: '最多 8 件' }, { name: '慢慢画', tip: '每幅 90 秒', pace: 2 }, { name: '极简', tip: '只用 3 件', cap: M.FEW }, { name: '极限', tip: '只用 2 件', cap: M.LEAN }, { name: '限定图元', tip: '每轮只给两种' }, { name: '每轮一变', tip: '每轮换个限制' }];
  const isCode = c => Number.isInteger(c) && c % 10000 >= 1000 && c >= 1000 && c < RULES.length * 10000;
  const make = (n, alike, seed, rule = 0) => rule * 10000 + (100 + seed % 900) * 10 + (n - MIN) * 2 + (alike ? 1 : 0);
  /* 两个人画五轮，三个人以上画三轮，免得太久。 */
  const about = code => { const last = code % 10, n = (last >> 1) + MIN; return { code, n, alike: last % 2 === 1, rounds: n === 2 ? 5 : 3, rule: Math.floor(code / 10000) }; };
  /* 第 k 轮怎么限，全桌一样。 */
  const limit = (code, k) => { const r = Math.floor(code / 10000); return r === 4 ? { kit: M.kitOf({ seed: code }, k) } : r === 5 ? M.twistOf({ seed: code }, k) : { ...RULES[r].pace && { pace: RULES[r].pace }, ...RULES[r].cap && { cap: RULES[r].cap } }; };
  /* 每一轮的词组和各人的词。一个词最多两个人领到：谁都不能靠排除来猜。 */
  function deal(code) {
    const { n, alike, rounds } = about(code), rnd = G.rng(Math.imul(code, 2654435761) >>> 0), list = (alike ? W.ALIKE : W.GROUPS).slice(0, alike ? 12 : 20).map((_, i) => i + (alike ? W.BASE : 0));
    return G.shuffled(list, rnd).slice(0, rounds).map(group => ({ group, targets: G.shuffled([0, 1, 2, 3, 4, 5, 0, 1, 2, 3, 4, 5], rnd).slice(0, n) }));
  }
  /* 原班人马再来一桌：各自算出同一个新桌号，不用再报一遍。 */
  const again = code => { const c = code % 10000; return code - c + (100 + (Math.floor(c / 10) - 100 + 379) % 900) * 10 + c % 10; };

  /* ---- 一台手机上的状态。seat 从 0 数，names 为各座的名字，没写就没有。draw 为手上这一轮的作画存档，g 为别人在这台手机上的猜，done 为揭晓过的各轮 { p 画, g } ---- */
  const create = (code, seat, names) => ({ v: VERSION, code, seat, ...names && { names: names.slice() }, done: [], draw: null, g: [], sheets: [] });
  /* 各座的名字：空着的叫几号；一个都没写，names 就是 null；重名带 error。 */
  function call(list, n) {
    const raw = Array.from({ length: n }, (_, i) => [...String(list[i] || '').replace(/\s+/g, '')].slice(0, M.CROWD.len).join('')), names = raw.map((s, i) => s || `${i + 1}号`), twin = names.find((s, i) => names.indexOf(s) < i);
    return { names: raw.some(Boolean) ? names : null, error: twin ? `有两个人都叫“${twin}”，请改一个` : '' };
  }
  const isCall = (names, n) => Array.isArray(names) && names.length === n && names.every(s => typeof s === 'string') && (c => !c.error && !!c.names && c.names.every((s, i) => s === names[i]))(call(names, n));
  const optsOf = s => { const d = deal(s.code)[s.done.length]; return { seed: s.code, group: d.group, targets: [d.targets[s.seat]], alone: true, ...limit(s.code, s.done.length) }; };
  /* 手上这一轮的画板；还没开画就是新的。存档坏了从头画。 */
  function board(s) { let g = null; if (s.draw) { try { g = G.restore(optsOf(s), s.draw); } catch { /* 重画 */ } } return g || G.createGame(optsOf(s)); }
  /* 现在该做什么：draw 画，guess 轮到 seat 猜，reveal 回到主人手里看结果，over 打完了。 */
  function turn(s) {
    const { n, rounds } = about(s.code); if (s.done.length >= rounds) return { stage: 'over', seat: s.seat };
    if (board(s).phase !== 'reveal') return { stage: 'draw', seat: s.seat };
    return s.g.length < n - 1 ? { stage: 'guess', seat: (s.seat + 1 + s.g.length) % n } : { stage: 'reveal', seat: s.seat };
  }
  function guess(s, word) { if (turn(s).stage !== 'guess' || !Number.isInteger(word) || word < PASS || word > 5) return false; s.g.push(word); return true; }
  /* 主人看完这一轮，收好，进下一轮。 */
  function next(s) { if (turn(s).stage !== 'reveal') return false; s.done.push({ p: M.packPics([board(s).view(0).boards[0].pieces]), g: s.g }); s.draw = null; s.g = []; return true; }
  const answer = (s, k) => deal(s.code)[k].targets[s.seat];
  const pieces = d => M.unpackPics(d.p, 1)[0];
  /* 坐在后面第 j + 1 位的人，一共猜中几次。 */
  const hits = s => Array.from({ length: about(s.code).n - 1 }, (_, j) => s.done.filter((d, k) => d.g[j] === answer(s, k)).length);

  /* ---- 报数：这台手机上谁猜中几次，压成六位数，带校验，念错、念成别桌的都认得出 ---- */
  const check = (code, v) => (v * 31 + code * 7 + 5) % 97;
  function seal(code, seat, list) { const { n, rounds } = about(code), v = list.reduceRight((a, h) => a * (rounds + 1) + h, 0) * n + seat; return String(v * 97 + check(code, v)).padStart(6, '0'); }
  function unseal(code, text) {
    const t = String(text).replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 65248)).replace(/\s/g, ''); if (!/^\d{6}$/.test(t)) return null;
    const { n, rounds } = about(code), num = +t, v = Math.floor(num / 97); if (num % 97 !== check(code, v)) return null;
    let rest = Math.floor(v / n); const list = Array.from({ length: n - 1 }, () => { const h = rest % (rounds + 1); rest = Math.floor(rest / (rounds + 1)); return h; }); return rest ? null : { seat: v % n, hits: list, text: t };
  }
  /* 收一个别人报的数。 */
  function take(s, text) {
    const x = unseal(s.code, text); if (!x) return { ok: false, reason: '这个数对不上，请再念一遍' };
    if (x.seat === s.seat) return { ok: false, reason: `这是 ${x.seat + 1} 号的数，和你同一个座位` };
    if (s.sheets.some(y => unseal(s.code, y).seat === x.seat)) return { ok: false, reason: `${x.seat + 1} 号的已经收过了` };
    s.sheets.push(x.text); return { ok: true, seat: x.seat };
  }
  /* 都收齐后的总分：自己的画每被一个人猜中得 1 分，猜中别人的画一次也得 1 分。没收齐返回 null。 */
  function total(s) {
    const { n, rounds } = about(s.code); if (turn(s).stage !== 'over' || s.sheets.length !== n - 1) return null;
    const m = Array.from({ length: n }, () => Array(n).fill(0)); // m[甲][乙]：甲的画被乙猜中几次
    for (const x of [{ seat: s.seat, hits: hits(s) }, ...s.sheets.map(t => unseal(s.code, t))]) x.hits.forEach((h, j) => { m[x.seat][(x.seat + 1 + j) % n] = h; });
    const rows = m.map((row, i) => ({ seat: i, drew: row.reduce((a, b) => a + b, 0), saw: m.reduce((a, r) => a + r[i], 0) })).map(r => ({ ...r, sum: r.drew + r.saw })), pairs = [];
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) pairs.push({ a, b, n: m[a][b] + m[b][a] }); const most = Math.max(...pairs.map(p => p.n)), top = pairs.filter(p => p.n === most);
    return { rows: rows.slice().sort((x, y) => y.sum - x.sum || x.seat - y.seat), hits: rows.reduce((a, r) => a + r.drew, 0), of: n * (n - 1) * rounds, close: most && n > 2 && top.length <= 2 ? top : [] };
  }

  /* 邀请链接 #j=版本.桌号，写了名字再接一段：各座的名字用空格连起来，空着的留空，按 UTF-8 转成网址里能用的字符。 */
  const wrap = names => btoa(String.fromCharCode(...new TextEncoder().encode(names.map((s, i) => s === `${i + 1}号` ? '' : s).join(' ')))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  function unwrap(text, n) { try { const l = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))).split(' '), names = l.map((s, i) => s || `${i + 1}号`); return l.length === n && isCall(names, n) ? names : null; } catch { return null; } }
  const pack = (code, names) => `#j=${VERSION}.${code}${names ? '.' + wrap(names) : ''}`;
  function unpack(hash) {
    if (!/^#j=/.test(hash)) return null; const m = /^(\d+)\.(\d{4,5})(?:\.([\w-]{1,140}))?$/.exec(hash.slice(3)), ok = m && +m[1] === VERSION && isCode(+m[2]), names = ok && m[3] ? unwrap(m[3], about(+m[2]).n) : null;
    return m && +m[1] !== VERSION ? { error: '两边的游戏版本不同，请都刷新一下再试' } : ok && (names || !m[3]) ? { code: +m[2], ...names && { names }, error: '' } : { error: '链接不完整' };
  }
  /* 读回存着的；坏了返回 null。 */
  function tidy(s) {
    try {
      if (!s || s.v !== VERSION || !isCode(s.code)) return null; const { n, rounds } = about(s.code), ok = w => Number.isInteger(w) && w >= PASS && w <= 5;
      if (!Number.isInteger(s.seat) || s.seat < 0 || s.seat >= n || s.names !== undefined && !isCall(s.names, n) || !Array.isArray(s.done) || s.done.length > rounds || !s.done.every(d => d && typeof d.p === 'string' && M.unpackPics(d.p, 1) && Array.isArray(d.g) && d.g.length === n - 1 && d.g.every(ok))) return null;
      if (!Array.isArray(s.g) || s.g.length > n - 1 || !s.g.every(ok) || !Array.isArray(s.sheets)) return null;
      const out = { ...create(s.code, s.seat, s.names), done: s.done.map(d => ({ p: d.p, g: d.g.slice() })) }; if (out.done.length < rounds && s.draw) { out.draw = s.draw; if (board(out).phase === 'preview') out.draw = null; if (board(out).phase === 'reveal') out.g = s.g.slice(); }
      if (out.done.length === rounds) for (const t of s.sheets) take(out, t); return out;
    } catch { return null; }
  }
  const api = { MIN, MAX, PASS, RULES, limit, isCode, make, about, call, deal, again, create, board, turn, guess, next, answer, pieces, hits, seal, unseal, take, total, pack, unpack, tidy };
  root.QH = Object.assign(root.QH || {}, { table: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
