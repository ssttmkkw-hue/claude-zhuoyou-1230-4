/* 五轮整局：选题、累计、总榜和续玩存档。
   存档只有种子、选题和每轮的动作，分数一律由重放得出。规则或题库改动后要把 VERSION 加一，旧档随即作废。 */
(function (root) {
  'use strict';
  const G = root.QH && root.QH.game || require('./game.js');
  const D = root.QH && root.QH.duo || require('./duo.js');
  const W = root.QH && root.QH.words || require('./words.js');
  const ROUNDS = 5, VERSION = 2, KEY = 'quhua.match';

  const FEW = 3; // 极简玩法每幅只能用几件
  const BANK = { min: 6, max: 60, len: 8 }; // 自己出题：至少几个词、最多几个词、每个词最长几个字

  /* 把玩家写的一段文字拆成词。空格、换行、逗号、顿号、分号都算分隔，重复的只留一个。error 为空才能用。 */
  function parseBank(text) {
    const words = [...new Set(String(text).split(/[\s,，、;；]+/).filter(Boolean))], long = words.find(w => [...w].length > BANK.len);
    const error = long ? `“${[...long].slice(0, BANK.len).join('')}…”太长了，每个词最多 ${BANK.len} 个字` : words.length < BANK.min ? `至少要 ${BANK.min} 个不同的词，还差 ${BANK.min - words.length} 个` : words.length > BANK.max ? `最多 ${BANK.max} 个词，多了 ${words.length - BANK.max} 个` : '';
    return { words, error };
  }
  /* 自己出题时各轮的六个词和两人的词号。先定要画的两个（画得最少的），再用出得最少的凑满六个，所以有十个词就不会重画。 */
  function hands(m) {
    const r = G.rng(m.seed ^ 0x2f6e2b1), used = new Map(m.bank.map(w => [w, [0, 0]])), out = [];
    const least = (list, n, byDrawn) => G.shuffled(list, r).sort((a, b) => byDrawn && used.get(a)[1] - used.get(b)[1] || used.get(a)[0] - used.get(b)[0]).slice(0, n);
    for (let i = 0; i < ROUNDS; i++) {
      const drawn = least(m.bank, 2, true), words = G.shuffled([...drawn, ...least(m.bank.filter(w => !drawn.includes(w)), 4)], r);
      words.forEach(w => used.get(w)[0]++); drawn.forEach(w => used.get(w)[1]++);
      out.push({ words, targets: drawn.map(w => words.indexOf(w)) });
    }
    return out;
  }

  /* first 可指定首轮词组，avoid 为上一局用过的词组，尽量排到后面。
     双人局另可给 cap（每幅最多几件）和 bank（玩家自己写的词）。 */
  function create({ mode, seed, pace = 1, head = 0, first, avoid = [], cap, bank }) {
    const all = G.shuffled(W.GROUPS.map((_, i) => i), G.rng(seed ^ 0x5bd1e995));
    let order = [...all.filter(i => !avoid.includes(i)), ...all.filter(i => avoid.includes(i))];
    if (first !== undefined) order = [first, ...order.filter(i => i !== first)];
    return { v: VERSION, mode, seed: seed >>> 0, pace, head, groups: order.slice(0, ROUNDS), rounds: [], ...cap && { cap }, ...bank && { bank } };
  }
  function optsOf(m, k) {
    let seed = m.seed; const r = G.rng(m.seed);
    for (let i = 0; i < k; i++) seed = Math.floor(r() * 4294967296);
    return { seed, group: m.groups[k], round: k, pace: m.pace, head: m.head || 0, ...m.cap && { cap: m.cap }, ...m.bank && hands(m)[k] }; // 旧档没有 head，按不让时算
  }
  /* 打开第 k 轮：有存档就重放，否则新开。重放不通过返回 null。 */
  function open(m, k) {
    const o = optsOf(m, k), saved = m.rounds[k];
    if (m.mode === 'duo') return D.createDuo({ ...o, saved });
    return saved ? G.restore(o, saved) : G.createGame(o);
  }
  /* 已揭晓各轮的逐轮得分与合计。双人两席得分总是相同。 */
  function standings(m) {
    const n = m.mode === 'duo' ? 2 : 3, rows = [];
    m.rounds.forEach((_, k) => {
      const g = open(m, k); if (g.phase !== 'reveal') return;
      const v = g.view(0);
      rows.push({ k, groupName: v.groupName, scores: m.mode === 'duo' ? [v.hits, v.hits] : v.score.seats.map(s => s.total) });
    });
    const totals = Array.from({ length: n }, (_, i) => rows.reduce((a, r) => a + r.scores[i], 0)), best = Math.max(...totals);
    return { rows, totals, winners: totals.flatMap((t, i) => t === best ? [i] : []), done: rows.length === ROUNDS };
  }
  /* 双人默契挑战的称号：整局十次机会，按猜中次数评。next 为再上一级，已到顶则为空。 */
  const BONDS = [{ min: 10, name: '最佳拍档' }, { min: 8, name: '心有灵犀' }, { min: 6, name: '默契搭档' }, { min: 0, name: '默契养成中' }];
  function bond(hits) { const i = BONDS.findIndex(b => hits >= b.min); return { name: BONDS[i].name, next: BONDS[i - 1] || null }; }
  /* 存档能否完整重放。 */
  function valid(m) {
    try {
      if (!m || m.v !== VERSION || !['solo', 'duo'].includes(m.mode) || ![1, 2].includes(m.pace) || !G.HEADS.includes(m.head || 0) || !Number.isInteger(m.seed)) return false;
      if (m.groups.length !== ROUNDS || new Set(m.groups).size !== ROUNDS || !m.groups.every(i => W.GROUPS[i])) return false;
      if ((m.cap || m.bank) && m.mode !== 'duo' || m.cap !== undefined && m.cap !== FEW) return false;
      if (m.bank !== undefined) { const p = parseBank(m.bank.join(' ')); if (p.error || p.words.length !== m.bank.length) return false; }
      if (!m.rounds.length || m.rounds.length > ROUNDS) return false;
      return m.rounds.every((_, k) => { const g = open(m, k); return g && (k === m.rounds.length - 1 || g.phase === 'reveal'); });
    } catch { return false; }
  }
  /* 存取。浏览器不让存时 ok 为假，内存里仍留一份，所以不刷新就能续玩。
     多个标签页共用一份存档，最后写入的那页算数：known 是本页最近读到或写下的内容，
     和存储里的对不上，说明别的页接手了，fresh() 为假，save() 拒绝覆盖并返回 false。 */
  function createStore(getStorage) {
    let memory = null, box = null, ok = true, known = null;
    const tab = Math.random().toString(36).slice(2); // 让各页写下的内容必不相同
    try { box = getStorage(); box.setItem(KEY + '.test', '1'); box.removeItem(KEY + '.test'); } catch { ok = false; }
    const stored = () => { try { return box.getItem(KEY); } catch { return null; } };
    const fresh = () => { const s = stored(); return s === null || s === known; }; // 被清空不算别人接手
    return {
      get ok() { return ok; }, fresh,
      save(m) {
        if (!fresh()) return false;
        memory = JSON.stringify({ ...m, tab }); try { box.setItem(KEY, memory); known = memory; ok = true; } catch { ok = false; }
        return true;
      },
      load() {
        let m = null; const s = stored(), mine = s === known && memory; // 存不进时内存里的更新
        known = s;
        memory = mine || s || memory;
        try { m = JSON.parse(memory); if (m) delete m.tab; } catch { /* 读不出就当没有 */ }
        return valid(m) ? m : null;
      }
    };
  }
  const api = { FEW, BANK, parseBank, hands, bond, ROUNDS, KEY, create, optsOf, open, standings, valid, createStore };
  root.QH = Object.assign(root.QH || {}, { match: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
