/* 省着画：不限时，用尽量少的图元让甲乙认出来。一个人玩，或两个人轮流各放一件。
   五题一把。每题记“用了几件 + 给他们看了却没认出来的次数”，最多记十件，合计越少越好。
   分两档：平常甲或乙有一个认得出就算过；挑剔档（tough）要两个都认出来，也就是过得了乙的门槛。
   门槛和单人挑战局一样；不用玩家教过的画法，免得两台手机判得不同。
   纯函数，不碰界面和存储。同一个种子出的题完全一样，链接 #m=版本.种子.五题的失误.五幅画 靠它来比，
   版本号兼记是哪一档：1 是平常，只用前十六组；2 是挑剔，用前二十组。holes 的算法和 SIZES 发布后不能改，要改就用新的版本号。 */
(function (root) {
  'use strict';
  const QH = root.QH || {}, G = QH.game || require('./game.js'), W = QH.words || require('./words.js'), A = QH.ai || require('./ai.js'), L = QH.looks || require('./looks.js'), M = QH.match || require('./match.js');
  const HOLES = 5, MOST = 10, SIZES = [16, 20], WORDS = 6; // SIZES 和版本号都按档排：平常、挑剔
  const upTo = n => Array.from({ length: n }, (_, i) => i), sum = list => list.reduce((a, b) => a + b, 0);
  /* 五题，词组不重复。 */
  function holes(seed, tough) {
    const r = G.rng(seed ^ 0x1f83d9ab), groups = G.shuffled(upTo(SIZES[tough ? 1 : 0]), r).slice(0, HOLES);
    return groups.map(group => ({ group, word: Math.floor(r() * WORDS) }));
  }
  /* 甲、乙各看成什么。sure 是有把握，hit 是有把握而且说对了。 */
  function judge(group, word, pieces) {
    const name = W.GROUPS[group].name, [top, next] = A.rank(name, pieces, L.of(name));
    return [1, 2].map(seat => { const s = A.STYLES[seat], sure = top.score >= s.min - 1e-9 && top.score - next.score >= s.lead - 1e-9; return { seat, word: top.word, next: next.word, score: top.score, sure, hit: sure && top.word === word }; });
  }
  const passed = (says, tough) => tough ? says.every(s => s.hit) : says.some(s => s.hit);
  /* 甲记得的画法里最省的一幅，拿来作参考。 */
  function thrifty(group, word, tough) {
    const g = W.GROUPS[group], all = [...g.words[word].protos.map(A.toPieces), ...L.of(g.name)[word]];
    return all.filter(ps => passed(judge(group, word, ps), tough)).reduce((a, b) => b.length < a.length ? b : a);
  }
  const costOf = d => Math.min(MOST, d.n + d.miss), total = done => sum(done.map(costOf)), parOf = (seed, tough) => sum(holes(seed, tough).map(h => thrifty(h.group, h.word, tough).length));
  /* 一把的进度，能直接存成文字：
     { seed, tough: 1 为挑剔, two, foe: 朋友的链接或空, done: [{ n, miss, p, ok }], p: 正在画的, miss: 这题失误几次, last: 上次给他们看的画 }。
     ok 为 0 是跳过，记十件。 */
  const create = (seed, two, foe = '', tough = 0) => ({ seed: seed >>> 0, tough: tough ? 1 : 0, two: two ? 1 : 0, foe, done: [], p: '0', miss: 0, last: '' });
  const over = s => s.done.length >= HOLES;
  const pen = pieces => M.packPics([pieces]), ink = p => (M.unpackPics(p, 1) || [[]])[0];
  /* 给甲乙看。没画、和上次一样，都不算一次。 */
  function show(s, pieces) {
    if (over(s)) return { ok: false, reason: '这一把已经画完' };
    const p = pen(pieces), h = holes(s.seed, s.tough)[s.done.length];
    if (!pieces.length) return { ok: false, reason: '先放一件再给他们看' };
    if (p === s.last) return { ok: false, reason: '和刚才那幅一样，改一改再给他们看' };
    const says = judge(h.group, h.word, pieces), hit = passed(says, s.tough); s.last = p; s.p = p;
    if (hit) close(s, { n: pieces.length, miss: s.miss, p, ok: 1 }); else s.miss++;
    return { ok: true, hit, says };
  }
  function close(s, d) { s.done.push(d); s.p = '0'; s.miss = 0; s.last = ''; }
  const skip = (s, pieces) => { if (over(s)) return false; close(s, { n: pieces.length, miss: MOST, p: pen(pieces), ok: 0 }); return true; };
  /* 读回存着的进度；坏了返回 null。 */
  function tidy(s) {
    const pic = p => typeof p === 'string' && !!M.unpackPics(p, 1), few = n => Number.isInteger(n) && n >= 0 && n < 1000;
    if (!s || !Number.isInteger(s.seed) || s.seed < 0 || s.seed > 0xffffffff || !Array.isArray(s.done) || s.done.length > HOLES || !pic(s.p) || !few(s.miss)) return null;
    if (!s.done.every(d => d && pic(d.p) && d.n === ink(d.p).length && few(d.miss) && (d.ok ? d.n > 0 : d.miss === MOST))) return null;
    const tough = s.tough ? 1 : 0, from = typeof s.foe === 'string' && unpack(s.foe), foe = from && !from.error && from.tough === tough ? s.foe : '';
    return { seed: s.seed, tough, two: s.two ? 1 : 0, foe, done: s.done.map(d => ({ n: d.n, miss: d.miss, p: d.p, ok: d.ok ? 1 : 0 })), p: s.p, miss: s.miss, last: typeof s.last === 'string' ? s.last : '' };
  }
  const pack = s => `#m=${s.tough ? 2 : 1}.${s.seed.toString(36)}.${s.done.map(d => d.ok ? Math.min(MOST - 1, d.miss) : 'x').join('')}.${s.done.map(d => d.p).join('_')}`;
  /* 不是省着画的链接返回 null；坏了的带 error。 */
  function unpack(hash) {
    if (!/^#m=/.test(hash)) return null;
    const bad = { error: '链接不完整' }, m = /^(\d+)\.([0-9a-z]{1,7})\.([0-9x]+)\.([0-9a-z_]+)$/.exec(hash.slice(3)); if (!m) return bad;
    if (+m[1] !== 1 && +m[1] !== 2) return { error: '两边的游戏版本不同，请都刷新一下再发' };
    const seed = parseInt(m[2], 36), pics = M.unpackPics(m[4], HOLES); if (seed > 0xffffffff || m[3].length !== HOLES || !pics) return bad;
    const done = pics.map((ps, i) => ({ n: ps.length, miss: m[3][i] === 'x' ? MOST : +m[3][i], p: pen(ps), ok: m[3][i] === 'x' ? 0 : 1 }));
    return done.some(d => d.ok && !d.n) ? bad : { seed, tough: +m[1] - 1, done, pics, total: total(done), hash, error: '' };
  }
  /* 和参考的件数比，得个称号。 */
  const rank = (n, par) => n < par ? '一笔千金' : n === par ? '惜墨如金' : n <= par + 4 ? '会过日子' : n <= par + 12 ? '有点铺张' : '挥金如土';
  /* 最好成绩，越小越好。坏的当没有。 */
  const best = b => Number.isInteger(b) && b >= HOLES && b <= HOLES * MOST ? b : null;
  const api = { HOLES, MOST, holes, judge, passed, thrifty, costOf, total, parOf, create, over, ink, pen, show, skip, tidy, pack, unpack, rank, best };
  root.QH = Object.assign(root.QH || {}, { golf: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
