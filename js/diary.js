/* 每日一题的日记：哪天得了几分、当时那一局，以及月历怎么排。不碰界面和存储。
   days 是当天开始玩的得分，算连着玩的天数；late 是过后补做的，不算。games 只留最近若干天的整局，供回看和比较。 */
(function (root) {
  'use strict';
  const M = root.QH && root.QH.match || require('./match.js');
  const BACK = 30, GAMES = 40, KEEP = 400; // 能补做几天前的题；留几局；记几天的分
  const scores = o => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k, n]) => Number.isInteger(n) && M.dayNo(k)));
  const newest = (o, n) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a < b ? -1 : 1).slice(-n));
  /* 读回日记，坏的条目丢掉。早先只留最近一局，记在 last。整局等用到时才核对，免得每次都重放几十局。 */
  function tidy(raw) {
    const d = raw && typeof raw === 'object' ? raw : {}, games = {}, days = scores(d.days), late = scores(d.late);
    for (const g of [d.last, ...Object.values(d.games && typeof d.games === 'object' ? d.games : {})]) if (g && typeof g === 'object' && M.dayNo(String(g.daily))) games[g.daily] = g;
    for (const k of Object.keys(days)) delete late[k];
    return { days, late, games };
  }
  const scoreOf = (d, key) => d.days[key] ?? d.late[key]; // 没做过是 undefined
  const gameOf = (d, key) => { const g = d.games[key]; return g && scoreOf(d, key) !== undefined && M.valid(g) && M.standings(g).done ? g : null; };
  /* 记下打完的一局。每天只记第一次；重画的不记。没有要记的就返回 null。 */
  function log(d, m) {
    const key = m.daily; if (!key || m.redo || scoreOf(d, key) !== undefined) return null;
    const { rival, pics, ...own } = m, slot = m.late ? 'late' : 'days';
    return { ...d, [slot]: newest({ ...d[slot], [key]: M.standings(m).totals[0] }, KEEP), games: newest({ ...d.games, [key]: own }, GAMES) };
  }
  /* 能不能玩那天的题：今天和之前 BACK 天。以后的不行。 */
  const open = (key, today) => { const n = M.dayNo(today) - M.dayNo(key); return n >= 0 && n <= BACK; };
  /* 一个月的月历。ym 如 202612；lead 是一号前面空几格，周一在最前。 */
  function month(ym) {
    const y = Math.floor(ym / 100), m = ym % 100, n = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return { title: `${y}年${m}月`, lead: (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7, keys: Array.from({ length: n }, (_, i) => String(ym * 100 + i + 1)) };
  }
  const step = (ym, by) => { const i = Math.floor(ym / 100) * 12 + ym % 100 - 1 + by; return Math.floor(i / 12) * 100 + i % 12 + 1; };
  const monthOf = key => Math.floor(+key / 100);
  /* 月历能翻到的最早一月：能补做的，或者记过分的。 */
  function first(d, today) {
    const back = new Date((M.dayNo(today) - BACK) * 864e5), all = [...Object.keys(d.days), ...Object.keys(d.late)].map(monthOf);
    return Math.min(back.getUTCFullYear() * 100 + back.getUTCMonth() + 1, ...all);
  }
  /* 最长连着玩过几天。 */
  function longest(days) { let best = 0, run = 0, prev = NaN; for (const n of Object.keys(days).map(M.dayNo).sort((a, b) => a - b)) { run = n === prev + 1 ? run + 1 : 1; prev = n; best = Math.max(best, run); } return best; }
  /* 合并两台手机的日记，本机 a 的优先。同一天一边是当天玩的、一边是补做的，算当天玩的。 */
  function merge(a, b) {
    const out = { days: { ...a.days }, late: { ...a.late }, games: { ...a.games } };
    for (const k of Object.keys({ ...b.days, ...b.late })) {
      const slot = k in b.days ? 'days' : 'late', n = b[slot][k], up = slot === 'days' && k in out.late, same = out[slot][k] === n && !out.games[k];
      if (scoreOf(out, k) !== undefined && !up && !same) continue;
      delete out.late[k]; out[slot][k] = n; if (up) delete out.games[k];
      if (b.games[k]) out.games[k] = b.games[k];
    }
    return { days: newest(out.days, KEEP), late: newest(out.late, KEEP), games: newest(out.games, GAMES) };
  }
  const api = { BACK, GAMES, merge, tidy, scoreOf, gameOf, log, open, month, step, monthOf, first, longest };
  root.QH = Object.assign(root.QH || {}, { diary: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
