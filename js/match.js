/* 五轮整局：选题、累计、总榜和续玩存档。
   存档只有种子、选题和每轮的动作，分数一律由重放得出。规则或题库改动后要把 VERSION 加一，旧档随即作废。 */
(function (root) {
  'use strict';
  const G = root.QH && root.QH.game || require('./game.js');
  const D = root.QH && root.QH.duo || require('./duo.js');
  const P = root.QH && root.QH.party || require('./party.js');
  const W = root.QH && root.QH.words || require('./words.js');
  const S = root.QH && root.QH.shapes || require('./shapes.js');
  const L = root.QH && root.QH.looks || require('./looks.js');
  const LEAST = 8; // 早先只有八组题，那时存下的长局会重复用词组，仍要认
  const ROUNDS = 5, VERSION = 2, KEY = 'quhua.match';

  const FEW = 3, LEAN = 2; // 极简、极限玩法每幅只能用几件
  const KIT = 9; // 挑战链接里“限定图元”占用件数那一段，记作 9
  const MIX = 8; // “每轮一变”记作 8
  /* 限定图元：每轮只给两种，双方一样。圆配弧什么直边都没有，太难，不出；九种搭配轮完才重复。 */
  const PAIRS = S.SHAPE_IDS.flatMap((a, i) => S.SHAPE_IDS.slice(i + 1).map(b => [a, b])).filter(p => p.join() !== 'circle,arc');
  const kitOf = (m, k) => G.shuffled(PAIRS, G.rng(m.seed ^ 0x3c6ef372))[k % PAIRS.length];
  /* 每轮一变：五种限制打乱了轮着来，五轮正好各一次。双方一样。发布后不能改，否则已有的局会变。 */
  const TWISTS = [{ cap: LEAN }, { cap: FEW }, { pair: true }, { still: true }, { kit: ['circle'] }];
  const twistOf = (m, k) => { const { pair, ...t } = G.shuffled(TWISTS, G.rng(m.seed ^ 0x1b873593))[k % TWISTS.length]; return pair ? { kit: kitOf(m, k) } : t; };
  /* 单人局的限定图元：每轮给三种。两种太少，多数词组里凑不出三个画得成的词。
     只用“至少三个词有现成画法”的搭配，三席的词也从这几个里抽，所以谁都画得出来，机器也认得。 */
  const TRIOS = S.SHAPE_IDS.flatMap((a, i, all) => all.slice(i + 1).flatMap((b, j) => all.slice(i + j + 2).map(c => [a, b, c])));
  const fits = (group, kit) => W.at(group).words.flatMap((w, i) => w.protos.some(p => p.every(q => kit.includes(q[0]))) ? [i] : []);
  function soloKit(m, k) {
    const r = G.rng((m.seed ^ 0x51ed270b) + k * 7919), able = TRIOS.filter(t => fits(m.groups[k], t).length >= 3), kit = able[Math.floor(r() * able.length)];
    return { kit, targets: G.shuffled(fits(m.groups[k], kit), r).slice(0, 3) };
  }
  const BANK = { min: 6, max: 60, len: 8 }; // 自己出题：至少几个词、最多几个词、每个词最长几个字

  const CROWD = { min: 3, max: 6, len: 4, relay: 4 }; // 聚会局：几个人，名字最长几个字，接力至少几个人（两人画，至少两人猜）
  const NICK = ['玩家一', '玩家二', '玩家三', '玩家四', '玩家五', '玩家六'];
  /* 整理聚会局的名字：没填的按座次补上，太长的截短；重名时 error 不为空。 */
  function parseNames(list) {
    const names = list.map((s, i) => [...String(s).replace(/\s+/g, '')].slice(0, CROWD.len).join('') || NICK[i]), twin = names.find((s, i) => names.indexOf(s) < i);
    return { names, error: twin ? `有两个人都叫“${twin}”，请改一个` : '' };
  }
  /* 一局里的词组要么都是主题词，要么都是撞脸词。 */
  const kindred = groups => groups.every(i => W.at(i) && W.isAlike(i) === W.isAlike(groups[0])), isAlike = m => W.isAlike(m.groups[0]);
  /* 一局共几轮；聚会局按幅数算，每人画 laps 幅；每日一题只有一轮。 */
  const total = m => m.daily ? 1 : m.mode === 'party' ? m.names.length * m.laps : ROUNDS;

  /* 每日一题：题目只由日期定，所以不用联网，同一天谁打开都一样。日期按本机当地的算，写成 20261230 这样。
     现有的词组轮完一遍才重复，不会连着几天出同一组。难度固定为普通、45 秒，也不用教过的画法，这样才好比。 */
  const DAILY = { head: 12, pace: 1 };
  /* 从哪天起、从前几组词里抽。以后加词组时在末尾添一段，日期要晚于上线那天，已有的段不能改，否则往日的题会变。
     新词组只能接在 GROUPS 末尾。 */
  const ERAS = [{ from: '20000101', size: 12 }, { from: '20270114', size: 16 }, { from: '20270215', size: 20 }];
  const LOOK_FROM = '20270102'; // 每日一题从这天起用简笔画法认；更早的照旧，往日的成绩才不会变
  const dayKey = d => String(d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate());
  const dayNo = key => { if (!/^20\d{6}$/.test(key)) return NaN; const p = [+key.slice(0, 4), +key.slice(4, 6) - 1, +key.slice(6)], d = new Date(Date.UTC(...p)); return d.getUTCMonth() === p[1] && d.getUTCDate() === p[2] ? d.getTime() / 864e5 : NaN; };
  const dayName = key => `${+key.slice(4, 6)}月${+key.slice(6)}日`;
  function daily(key) {
    const n = dayNo(key); if (Number.isNaN(n)) return null;
    const e = Math.max(0, ERAS.filter(x => n >= dayNo(x.from)).length - 1), { size } = ERAS[e], start = e ? dayNo(ERAS[e].from) : 0; // 头一段照最早的算法，从 1970 年起数
    const deck = c => G.shuffled(Array.from({ length: size }, (_, i) => i), G.rng(c + 977 * (e + 1))), at = (n - start) % size, cycle = Math.floor((n - start) / size), today = deck(cycle);
    const last = cycle || !e ? deck(cycle - 1)[size - 1] : daily(dayKey(new Date(+ERAS[e].from.slice(0, 4), +ERAS[e].from.slice(4, 6) - 1, +ERAS[e].from.slice(6) - 1))).groups[0];
    if (today[0] === last) [today[0], today[1]] = [today[1], today[0]]; // 两遍、两段相接处也不重复
    return { v: VERSION, mode: 'solo', seed: Math.floor(G.rng(n)() * 4294967296), ...DAILY, groups: [today[at]], rounds: [], daily: key, ...n >= dayNo(LOOK_FROM) && { look: 1 } };
  }
  /* 连着玩了几天。days 为 { 日期: 得分 }；今天还没玩时，从昨天往回数。 */
  function streak(days, today) {
    const got = new Set(Object.keys(days).map(dayNo)); let n = dayNo(today), c = 0; if (!got.has(n)) n--;
    while (got.has(n)) { c++; n--; } return c;
  }

  /* 把词库变成可以发给朋友的链接。词放在 # 后面，浏览器不会把这一段发给服务器。 */
  const packBank = words => '#w=' + encodeURIComponent(words.join(' '));
  function unpackBank(hash) {
    if (!/^#w=/.test(hash)) return null;
    try { return parseBank(decodeURIComponent(hash.slice(3))); } catch { return { words: [], error: '链接不完整' }; }
  }

  /* 是不是自带的脑洞词。 */
  const isWild = bank => !!bank && bank.join(' ') === W.WILD.join(' ');
  /* 自带的几包没有画法的词，不是自带的返回空串。 */
  const packName = bank => isWild(bank) ? '脑洞词' : bank && bank.join(' ') === W.ODD.join(' ') ? '神奇组合' : '';

  /* 把几幅画压成一段短文字，放进挑战链接。每件七个字：形状、横、纵（二十分之一格）、大小、角度；画与画之间用下划线，没落笔的记作 0（链接若以下划线收尾，有的聊天软件会截掉）。 */
  const packPics = pics => pics.map(ps => ps.map(p => S.SHAPE_IDS.indexOf(p.shape) + [p.x, p.y].map(v => Math.round(v * 20).toString(36).padStart(2, '0')).join('') + (p.size * 2).toString(36) + p.rot / 45).join('') || '0').join('_');
  /* 读回 n 幅画，有一处不对就返回 null。 */
  function unpackPics(text, n, cap = S.MAX_PIECES) {
    const parts = String(text).split('_').map(s => s === '0' ? '' : s || '?'); if (parts.length !== n || !parts.every(s => /^([0-4][0-9a-z]{5}[0-7])*$/.test(s) && s.length <= cap * 7)) return null;
    const pics = parts.map(s => (s.match(/.{7}/g) || []).map((c, i) => ({ id: i + 1, shape: S.SHAPE_IDS[c[0]], x: parseInt(c.slice(1, 3), 36) / 20, y: parseInt(c.slice(3, 5), 36) / 20, size: parseInt(c[5], 36) / 2, rot: c[6] * 45 })));
    return pics.flat().every(p => p.x <= S.GRID && p.y <= S.GRID && p.size >= S.MIN_SIZE && p.size <= S.MAX_SIZE) ? pics.map(ps => ps.map(S.clamp)) : null;
  }
  const picsOf = m => total(m) * (m.mode === 'duo' ? 2 : 1); // 链接里带几幅画：单人每轮一幅，双人每轮两幅

  /* 同题挑战：把一局的题目、设置、各轮得分和画变成链接。改了规则或识图（VERSION 变了）的旧链接不能比，会报错。
     单人为 #c=版本.种子.快慢.难度.词组.得分.画，双人为 #d=，第四段改成每幅限几件（不限为 0，限定图元为 9，每轮一变为 8）；单人的限定图元在难度上加 100，用简笔画法认的再加 200。最后一段可以没有，早先的链接就不带画。
     每日一题为 #t=版本.日期.词组.得分.画，题目由日期算出，词组只用来核对两边题库一样。
     得分是对方浏览器自己写的，只图好玩，不能防改。 */
  const packDare = (m, scores, pics) => m.daily ? '#t=' + [VERSION, m.daily, m.groups[0], scores[0], packPics(pics)].join('.') : (m.mode === 'duo' ? '#d=' : '#c=') + [VERSION, m.seed.toString(36), m.pace, (m.mode === 'duo' ? m.mix ? MIX : m.kit ? KIT : m.cap : (m.head || 0) + (m.kit ? 100 : 0) + (m.look ? 200 : 0)) || 0, m.groups.join('_'), scores.join('_'), ...pics ? [packPics(pics)] : []].join('.');
  const fair = (list, mode, n = ROUNDS) => Array.isArray(list) && list.length === n && list.every(x => Number.isInteger(x) && (mode === 'duo' ? x >= 0 && x <= 2 : x >= -4 && x <= 5)); // 单人一轮最少 −4，最多 +5；双人是猜中几次
  function unpackDare(hash) {
    if (!/^#[cdt]=/.test(hash)) return null;
    const mode = hash[1] === 'd' ? 'duo' : 'solo';
    const p = hash.slice(3).split('.'), ints = s => s.split('_').map(x => /^-?\d{1,3}$/.test(x) ? +x : NaN);
    if (/^\d+$/.test(p[0]) && +p[0] !== VERSION) return { error: '两边的游戏版本不同，请都刷新一下再发' };
    if (hash[1] === 't') {
      const m = daily(p[1] || ''); if (!m || p.length !== 5 || !/^\d+$/.test(p[2]) || !fair(ints(p[3]), 'solo', 1) || !unpackPics(p[4], 1)) return { error: '链接不完整' };
      return m.groups[0] !== +p[2] ? { error: '两边的游戏版本不同，请都刷新一下再发' } : { ...m, scores: ints(p[3]), pics: p[4], error: '' };
    }
    if (![6, 7].includes(p.length) || !/^[0-9a-z]{1,7}$/.test(p[1])) return { error: '链接不完整' };
    const seed = parseInt(p[1], 36), pace = +p[2], look = mode === 'solo' && +p[3] >= 200, rest = +p[3] - (look ? 200 : 0), trio = mode === 'solo' && rest >= 100, knob = rest - (trio ? 100 : 0), groups = ints(p[4]), scores = ints(p[5]);
    if (seed > 4294967295 || ![1, 2].includes(pace) || !/^\d+$/.test(p[3]) || !(mode === 'duo' ? [0, LEAN, FEW, MIX, KIT] : G.HEADS).includes(knob) || groups.length !== ROUNDS || new Set(groups).size !== ROUNDS || !kindred(groups) || !fair(scores, mode)) return { error: '链接不完整' };
    const head = mode === 'duo' ? 0 : knob, kit = trio || mode === 'duo' && knob === KIT, mix = mode === 'duo' && knob === MIX, cap = mode === 'duo' && !kit && !mix && knob || undefined; if (p.length === 7 && !unpackPics(p[6], picsOf({ mode }), cap)) return { error: '链接不完整' };
    return { mode, seed, pace, head, ...cap && { cap }, ...kit && { kit }, ...mix && { mix }, ...look && { look: 1 }, groups, scores, ...p.length === 7 && { pics: p[6] }, error: '' };
  }
  /* 应战：题目、设置都照对方的来，rival 记下对方各轮的得分，pics 是对方的画（压缩后的文字），揭晓后才拿出来比。 */
  const accept = d => ({ v: VERSION, mode: d.mode, seed: d.seed, pace: d.pace, head: d.head, ...d.cap && { cap: d.cap }, ...d.kit && { kit: true }, ...d.mix && { mix: true }, ...d.look && { look: 1 }, ...d.daily && { daily: d.daily }, groups: d.groups.slice(), rounds: [], rival: d.scores.slice(), ...d.pics !== undefined && { pics: d.pics } });
  /* 朋友第 k 轮的画，按席位排；没有就返回 null。 */
  const theirs = (m, k) => { if (m.pics === undefined) return null; const n = picsOf(m) / total(m); return unpackPics(m.pics, picsOf(m), m.cap).slice(k * n, k * n + n); };
  /* 同一批题重玩：已经看过答案，所以记上 redo，不再和朋友比，也不算最好成绩。给了 book 就换上最新教过的画法，好马上验证机器学会了没有；早先的单人局也改用简笔画法认。 */
  const redo = (m, book) => { const { rival, pics, star, taught, ...rest } = m, now = book && !m.daily && m.mode === 'solo' ? lessons(book, m.groups) : []; return { ...rest, rounds: [], redo: true, ...m.mode === 'solo' && !m.daily && { look: 1 }, ...now.length && { taught: now } }; };

  /* 教过的画法。book 为全部记录 [{ g: 词组 id, w: 词, p: 压缩后的画 }]，由远到近；开局时把这一局用得上的抄进存档，记作 [词组序号, 词号, 画]，之后再教也不影响这一局的重放。 */
  const LESSONS = 2, LEARN_MIN = 2; // 每个词最多记几幅，每幅至少几件
  const lessons = (book, groups) => book.flatMap(b => groups.flatMap(i => { const w = W.at(i).words.findIndex(x => x.name === b.w); return w >= 0 ? [[i, w, b.p]] : []; })); // 词不重名，撞脸词组里也按词找
  const learnt = (m, group) => { const mine = (m.taught || []).filter(t => t[0] === group); return mine.length ? W.at(group).words.map((_, w) => mine.filter(t => t[1] === w).map(t => unpackPics(t[2], 1)[0])) : undefined; };
  const lawful = m => Array.isArray(m.taught) && m.taught.length > 0 && m.mode === 'solo' && !m.rival && !m.daily && m.taught.every(t => Array.isArray(t) && t.length === 3 && m.groups.includes(t[0]) && Number.isInteger(t[1]) && t[1] >= 0 && t[1] < 6 && (unpackPics(t[2], 1) || [[]])[0].length >= LEARN_MIN && m.taught.filter(x => x[0] === t[0] && x[1] === t[1]).length <= LESSONS);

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
     双人和聚会局另可给 cap（每幅最多几件）、kit（每轮只给两种图元）或 mix（每轮换一种限制），以及 bank（玩家自己写的词）；双人局写了名字就给 names；聚会局要给 names（按座次）和 laps（每人画几幅），也可给 relay（两人接力）。alike 为真时出撞脸词。单人局可给 kit（每轮只给三种图元）和 book（教过机器的画法）。 */
  function create({ mode, seed, pace = 1, head = 0, first, avoid = [], cap, kit, mix, bank, names, laps, relay, book, alike }) {
    const all = G.shuffled(alike ? W.ALIKE.map((_, i) => W.BASE + i) : W.GROUPS.map((_, i) => i), G.rng(seed ^ 0x5bd1e995));
    let order = [...all.filter(i => !avoid.includes(i)), ...new Set(avoid.filter(i => all.includes(i)))];
    if (first !== undefined) order = [first, ...order.filter(i => i !== first)];
    const m = { v: VERSION, mode, seed: seed >>> 0, pace, head, groups: [], rounds: [], ...cap && { cap }, ...bank && { bank }, ...kit && { kit: true }, ...mix && { mix: true }, ...names && { names }, ...laps && { laps }, ...relay && { relay: true }, ...mode === 'solo' && { look: 1 } };
    m.groups = Array.from({ length: total(m) }, (_, i) => order[i % order.length]); // 题库若比一局的幅数少，才会重复用词组
    const taught = book && mode === 'solo' ? lessons(book, m.groups) : []; if (taught.length) m.taught = taught;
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
    return { seed, group: m.groups[k], round: k, pace: m.pace, head: m.head || 0, ...m.cap && { cap: m.cap }, ...m.kit && (m.mode === 'solo' ? soloKit(m, k) : { kit: kitOf(m, k) }), ...m.mix && twistOf(m, k), ...m.taught && { taught: learnt(m, m.groups[k]) }, ...m.look && { looks: L.of(W.at(m.groups[k]).name) }, ...m.relay && { relay: true }, ...m.mode === 'party' && { people: m.names.length, targets: [partyTarget(m, k)] }, ...m.bank && hands(m)[k], ...packName(m.bank) && { title: packName(m.bank) } }; // 旧档没有 head，按不让时算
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
        if (!Array.isArray(m.names) || m.names.length < CROWD.min || m.names.length > CROWD.max || ![1, 2].includes(m.laps) || m.head || m.relay && m.names.length < CROWD.relay) return false;
        const p = parseNames(m.names); if (p.error || p.names.some((s, i) => s !== m.names[i])) return false;
      } else if (m.laps !== undefined || m.relay !== undefined) return false;
      else if (m.names !== undefined && !(m.mode === 'duo' && Array.isArray(m.names) && m.names.length === 2 && (p => !p.error && p.names.every((s, i) => s === m.names[i]))(parseNames(m.names)))) return false; // 双人局写了名字才有
      if (m.daily !== undefined && !((d, s) => d && m.mode === 'solo' && !m.kit && m.head === d.head && m.pace === d.pace && m.seed === d.seed && m.look === d.look && s(m.groups) === s(d.groups))(daily(String(m.daily)), String)) return false;
      if (m.late !== undefined && !(m.late === true && m.daily)) return false; // 过后补做的每日一题
      if (m.look !== undefined && !(m.look === 1 && m.mode === 'solo')) return false; // 用哪一份简笔画法认；早先的局没有
      if (m.taught !== undefined && !lawful(m)) return false;
      if (m.rival !== undefined && (m.mode === 'party' || m.bank || m.redo || !fair(m.rival, m.mode, total(m))) || m.redo !== undefined && m.redo !== true) return false;
      if (m.pics !== undefined && (!m.rival || !unpackPics(m.pics, picsOf(m), m.cap))) return false;
      const n = total(m);
      if (m.groups.length !== n || new Set(m.groups).size < Math.min(n, LEAST) || !kindred(m.groups) || m.bank !== undefined && isAlike(m)) return false;
      if ([m.kit, m.relay, m.mix].some(x => x !== undefined && x !== true) || m.kit && m.cap !== undefined || m.mix && (m.kit || m.cap !== undefined || m.mode === 'solo')) return false;
      if (m.star !== undefined && !(m.mode !== 'solo' && Number.isInteger(m.star.k) && m.star.k >= 0 && m.star.k < n && Number.isInteger(m.star.seat) && m.star.seat >= 0 && m.star.seat < (m.mode === 'duo' ? 2 : m.names.length))) return false; // 大家选出的最妙一幅
      if ((m.cap || m.bank) && m.mode === 'solo' || m.cap !== undefined && ![LEAN, FEW].includes(m.cap)) return false;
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
  const api = { isAlike, ERAS, LOOK_FROM, soloKit, dayKey, dayNo, dayName, daily, streak, packPics, unpackPics, LESSONS, LEARN_MIN, kitOf, PAIRS, FEW, LEAN, TWISTS, twistOf, packName, BANK, CROWD, NICK, total, parseNames, packBank, unpackBank, isWild, theirs, packDare, unpackDare, accept, redo, parseBank, hands, bond, ROUNDS, KEY, create, optsOf, open, standings, valid, createStore };
  root.QH = Object.assign(root.QH || {}, { match: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
