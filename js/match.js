/* 五轮整局：选题、累计、总榜和续玩存档。
   存档只有种子、选题和每轮的动作，分数一律由重放得出。规则或题库改动后要把 VERSION 加一，旧档随即作废。 */
(function (root) {
  'use strict';
  const G = root.QH && root.QH.game || require('./game.js');
  const D = root.QH && root.QH.duo || require('./duo.js');
  const P = root.QH && root.QH.party || require('./party.js');
  const W = root.QH && root.QH.words || require('./words.js');
  const LEAST = 8; // 早先只有八组题，那时存下的长局会重复用词组，仍要认
  const ROUNDS = 5, VERSION = 2, KEY = 'quhua.match';

  const FEW = 3; // 极简玩法每幅只能用几件
  const BANK = { min: 6, max: 60, len: 8 }; // 自己出题：至少几个词、最多几个词、每个词最长几个字

  const CROWD = { min: 3, max: 6, len: 4 }; // 聚会局：几个人，名字最长几个字
  const NICK = ['玩家一', '玩家二', '玩家三', '玩家四', '玩家五', '玩家六'];
  /* 整理聚会局的名字：没填的按座次补上，太长的截短；重名时 error 不为空。 */
  function parseNames(list) {
    const names = list.map((s, i) => [...String(s).replace(/\s+/g, '')].slice(0, CROWD.len).join('') || NICK[i]), twin = names.find((s, i) => names.indexOf(s) < i);
    return { names, error: twin ? `有两个人都叫“${twin}”，请改一个` : '' };
  }
  /* 一局共几轮；聚会局按幅数算，每人画 laps 幅。 */
  const total = m => m.mode === 'party' ? m.names.length * m.laps : ROUNDS;

  /* 把词库变成可以发给朋友的链接。词放在 # 后面，浏览器不会把这一段发给服务器。 */
  const packBank = words => '#w=' + encodeURIComponent(words.join(' '));
  function unpackBank(hash) {
    if (!/^#w=/.test(hash)) return null;
    try { return parseBank(decodeURIComponent(hash.slice(3))); } catch { return { words: [], error: '链接不完整' }; }
  }

  /* 同题挑战：把一局单人的题目、难度和各轮得分变成链接。改了规则或识图（VERSION 变了）的旧链接不能比，会报错。
     格式为 #c=版本.种子.快慢.让时.词组.得分，后两段各五个数，用下划线隔开。得分是对方浏览器自己写的，只图好玩，不能防改。 */
  const packDare = (m, scores) => '#c=' + [VERSION, m.seed.toString(36), m.pace, m.head || 0, m.groups.join('_'), scores.join('_')].join('.');
  const fair = list => Array.isArray(list) && list.length === ROUNDS && list.every(x => Number.isInteger(x) && x >= -4 && x <= 5); // 一轮最少 −4，最多 +5
  function unpackDare(hash) {
    if (!/^#c=/.test(hash)) return null;
    const p = hash.slice(3).split('.'), ints = s => s.split('_').map(x => /^-?\d{1,3}$/.test(x) ? +x : NaN);
    if (/^\d+$/.test(p[0]) && +p[0] !== VERSION) return { error: '两边的游戏版本不同，请都刷新一下再发' };
    if (p.length !== 6 || !/^[0-9a-z]{1,7}$/.test(p[1])) return { error: '链接不完整' };
    const seed = parseInt(p[1], 36), pace = +p[2], head = +p[3], groups = ints(p[4]), scores = ints(p[5]);
    if (seed > 4294967295 || ![1, 2].includes(pace) || !G.HEADS.includes(head) || groups.length !== ROUNDS || new Set(groups).size !== ROUNDS || !groups.every(i => W.GROUPS[i]) || !fair(scores)) return { error: '链接不完整' };
    return { seed, pace, head, groups, scores, error: '' };
  }
  /* 应战：题目、难度都照对方的来，rival 记下对方各轮的得分。 */
  const accept = d => ({ v: VERSION, mode: 'solo', seed: d.seed, pace: d.pace, head: d.head, groups: d.groups.slice(), rounds: [], rival: d.scores.slice() });
  /* 同一批题重玩：已经看过答案，所以记上 redo，不再和朋友比，也不算最好成绩。 */
  const redo = m => { const { rival, ...rest } = m; return { ...rest, rounds: [], redo: true }; };

  /* 把玩家写的一段文字拆成词。空格、换行、逗号、顿号、分号都算分隔，重复的只留一个。error 为空才能用。 */
  function parseBank(text) {
    const words = [...new Set(String(text).split(/[\s,，、;；]+/).filter(Boolean))], long = words.find(w => [...w].length > BANK.len);
    const error = long ? `“${[...long].slice(0, BANK.len).join('')}…”太长了，每个词最多 ${BANK.len} 个字` : words.length < BANK.min ? `至少要 ${BANK.min} 个不同的词，还差 ${BANK.min - words.length} 个` : words.length > BANK.max ? `最多 ${BANK.max} 个词，多了 ${words.length - BANK.max} 个` : '';
    return { words, error };
  }
  /* 自己出题时各轮的六个词和要画的词号：双人每轮两个，聚会每幅一个。先定要画的（画得最少的），再用出得最少的凑满六个，所以词数够画的幅数就不会重画。 */
  function hands(m) {
    const r = G.rng(m.seed ^ 0x2f6e2b1), used = new Map(m.bank.map(w => [w, [0, 0]])), out = [], n = m.mode === 'party' ? 1 : 2;
    const least = (list, n, byDrawn) => G.shuffled(list, r).sort((a, b) => byDrawn && used.get(a)[1] - used.get(b)[1] || used.get(a)[0] - used.get(b)[0]).slice(0, n);
    for (let i = 0; i < total(m); i++) {
      const drawn = least(m.bank, n, true), words = G.shuffled([...drawn, ...least(m.bank.filter(w => !drawn.includes(w)), 6 - n)], r);
      words.forEach(w => used.get(w)[0]++); drawn.forEach(w => used.get(w)[1]++);
      out.push({ words, targets: drawn.map(w => words.indexOf(w)) });
    }
    return out;
  }

  /* first 可指定首轮词组，avoid 为近来玩过的词组，由远到近；没玩过的先出，不够再从最久没玩的补。
     双人局另可给 cap（每幅最多几件）和 bank（玩家自己写的词）；聚会局要给 names（按座次）和 laps（每人画几幅），也可给 bank。 */
  function create({ mode, seed, pace = 1, head = 0, first, avoid = [], cap, bank, names, laps }) {
    const all = G.shuffled(W.GROUPS.map((_, i) => i), G.rng(seed ^ 0x5bd1e995));
    let order = [...all.filter(i => !avoid.includes(i)), ...new Set(avoid.filter(i => W.GROUPS[i]))];
    if (first !== undefined) order = [first, ...order.filter(i => i !== first)];
    const m = { v: VERSION, mode, seed: seed >>> 0, pace, head, groups: [], rounds: [], ...cap && { cap }, ...bank && { bank }, ...names && { names, laps } };
    m.groups = Array.from({ length: total(m) }, (_, i) => order[i % order.length]); // 题库若比一局的幅数少，才会重复用词组
    return m;
  }
  /* 聚会局第 k 幅要画的词号。词组第二次出现时，换一个没画过的。 */
  function partyTarget(m, k) {
    const at = j => Math.floor(G.rng(m.seed + j * 7919)() * 6), prev = m.groups.indexOf(m.groups[k]);
    return prev === k ? at(k) : (at(prev) + 1 + at(k) % 5) % 6;
  }
  function optsOf(m, k) {
    let seed = m.seed; const r = G.rng(m.seed);
    for (let i = 0; i < k; i++) seed = Math.floor(r() * 4294967296);
    return { seed, group: m.groups[k], round: k, pace: m.pace, head: m.head || 0, ...m.cap && { cap: m.cap }, ...m.mode === 'party' && { people: m.names.length, targets: [partyTarget(m, k)] }, ...m.bank && hands(m)[k] }; // 旧档没有 head，按不让时算
  }
  /* 打开第 k 轮：有存档就重放，否则新开。重放不通过返回 null。 */
  function open(m, k) {
    const o = optsOf(m, k), saved = m.rounds[k];
    if (m.mode === 'duo') return D.createDuo({ ...o, saved });
    if (m.mode === 'party') return P.createParty({ ...o, saved });
    return saved ? G.restore(o, saved) : G.createGame(o);
  }
  /* 已揭晓各轮的逐轮得分与合计。双人两席得分总是相同。聚会局一幅算一轮。 */
  function standings(m) {
    const n = m.mode === 'party' ? m.names.length : m.mode === 'duo' ? 2 : 3, rows = [];
    m.rounds.forEach((_, k) => {
      const g = open(m, k); if (g.phase !== 'reveal') return;
      const v = g.view(0);
      rows.push({ k, groupName: v.groupName, scores: m.mode === 'party' ? v.scores : m.mode === 'duo' ? [v.hits, v.hits] : v.score.seats.map(s => s.total) });
    });
    const totals = Array.from({ length: n }, (_, i) => rows.reduce((a, r) => a + r.scores[i], 0)), best = Math.max(...totals);
    return { rows, totals, winners: totals.flatMap((t, i) => t === best ? [i] : []), done: rows.length === total(m) };
  }
  /* 双人默契挑战的称号：整局十次机会，按猜中次数评。next 为再上一级，已到顶则为空。 */
  const BONDS = [{ min: 10, name: '最佳拍档' }, { min: 8, name: '心有灵犀' }, { min: 6, name: '默契搭档' }, { min: 0, name: '默契养成中' }];
  function bond(hits) { const i = BONDS.findIndex(b => hits >= b.min); return { name: BONDS[i].name, next: BONDS[i - 1] || null }; }
  /* 存档能否完整重放。 */
  function valid(m) {
    try {
      if (!m || m.v !== VERSION || !['solo', 'duo', 'party'].includes(m.mode) || ![1, 2].includes(m.pace) || !G.HEADS.includes(m.head || 0) || !Number.isInteger(m.seed)) return false;
      if (m.mode === 'party') {
        if (!Array.isArray(m.names) || m.names.length < CROWD.min || m.names.length > CROWD.max || ![1, 2].includes(m.laps) || m.cap !== undefined || m.head) return false;
        const p = parseNames(m.names); if (p.error || p.names.some((s, i) => s !== m.names[i])) return false;
      } else if (m.names !== undefined || m.laps !== undefined) return false;
      if (m.rival !== undefined && (m.mode !== 'solo' || m.redo || !fair(m.rival)) || m.redo !== undefined && m.redo !== true) return false;
      const n = total(m);
      if (m.groups.length !== n || new Set(m.groups).size < Math.min(n, LEAST) || !m.groups.every(i => W.GROUPS[i])) return false;
      if ((m.cap || m.bank) && m.mode === 'solo' || m.cap !== undefined && m.cap !== FEW) return false;
      if (m.bank !== undefined) { const p = parseBank(m.bank.join(' ')); if (p.error || p.words.length !== m.bank.length) return false; }
      if (!m.rounds.length || m.rounds.length > n) return false;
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
  const api = { FEW, BANK, CROWD, NICK, total, parseNames, packBank, unpackBank, packDare, unpackDare, accept, redo, parseBank, hands, bond, ROUNDS, KEY, create, optsOf, open, standings, valid, createStore };
  root.QH = Object.assign(root.QH || {}, { match: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
