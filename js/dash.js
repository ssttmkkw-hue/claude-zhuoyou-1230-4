/* 看图连猜：一个人随时能玩的快局。题库里的画一件件出现，点一下就交，猜错或超时三次结束，越往后越快。
   纯函数，不碰界面和存储；时刻由外面传进来，t 是这一题开始后过了多少毫秒。
   同一个种子出的题完全一样，链接 #s=版本.种子.得分 就靠它来比。所以 ask 的算法和 SIZES 发布后不能改，要改就把版本加一。
   版本 1 只用前十六组词，版本 2 用前二十组，版本 3 用撞脸词；新开的是版本 2 或 3，朋友发来的旧链接照它自己的版本出题。 */
(function (root) {
  'use strict';
  const G = root.QH && root.QH.game || require('./game.js');
  const W = root.QH && root.QH.words || require('./words.js');
  const A = root.QH && root.QH.ai || require('./ai.js');
  const L = root.QH && root.QH.looks || require('./looks.js');
  const S = root.QH && root.QH.shapes || require('./shapes.js');
  const LIVES = 3, SIZES = { 1: 16, 2: 20, 3: 12 }, WORDS = 6, VERSION = 2, TWIN = 3, EARLY = 2, LATE = 1, CALM = 12;
  const upTo = n => Array.from({ length: n }, (_, i) => i);
  const orderOf = (seed, lap, size) => G.shuffled(upTo(size), G.rng((seed ^ 0x2545f491) + lap * 7919));
  const flip = ps => ps.map(p => S.clamp({ ...p, x: S.GRID - p.x, rot: (360 - p.rot) % 360 }));
  /* 第 k 题，从 0 起。所有的词轮完才重复；八题以后混进只有两三件的简笔画法，十六题以后有的先出细节。 */
  function ask(seed, k, version = VERSION) {
    const size = SIZES[version], lap = Math.floor(k / size), order = orderOf(seed, lap, size), last = lap && orderOf(seed, lap - 1, size)[size - 1];
    if (lap && order[0] === last) [order[0], order[1]] = [order[1], order[0]]; // 不连着两题出同一组
    const group = order[k % size], g = W.at(version === TWIN ? W.BASE + group : group), answer = G.shuffled(upTo(WORDS), G.rng((seed ^ 0x6a09e667) + group * 7919))[lap % WORDS];
    const r = G.rng((seed ^ 0x3c6ef372) + k * 104729), of = list => list[Math.floor(r() * list.length)];
    const brief = r() < (k < 8 ? 0 : Math.min(.7, (k - 4) * .06)), drawn = brief ? of(L.of(g.name)[answer]) : A.toPieces(of(g.words[answer].protos)), turned = r() < .5 ? flip(drawn) : drawn, back = r() < .5 && k >= 16;
    const pieces = back ? turned.slice().reverse() : turned, gap = Math.max(600, 1500 - 40 * k), rest = Math.max(2500, 7000 - 200 * k);
    return { group, groupName: g.name, words: g.words.map(w => w.name), answer, pieces, gap, limit: gap * (pieces.length - 1) + rest };
  }
  /* calm 为真是练习：不限时，也不丢心，看满 CALM 幅结束，不算成绩。 */
  function create(seed, calm, version = VERSION) {
    const pose = i => ({ ...ask(seed, i, version), ...calm && { limit: Infinity } });
    let k = 0, q = pose(0), told = null, lives = LIVES, score = 0, hits = 0, chain = 0, top = 0; const missed = [];
    const seen = t => Math.min(q.pieces.length, 1 + Math.floor(Math.max(0, t) / q.gap));
    /* word 为 null 表示时间到。没看全就猜中多得一分。 */
    function settle(word, t) {
      const hit = word === q.answer, n = seen(t), early = hit && n < q.pieces.length, gain = hit ? early ? EARLY : LATE : 0;
      if (hit) { hits++; score += gain; top = Math.max(top, ++chain); } else { chain = 0; if (!calm) lives--; missed.push({ words: q.words, answer: q.answer, said: word, pieces: q.pieces }); }
      told = { hit, early, gain, word, seen: n, answer: q.answer }; return told;
    }
    const over = () => !!told && (calm ? k >= CALM - 1 : !lives);
    return {
      seed, version, calm: !!calm, view: t => ({ k, groupName: q.groupName, words: q.words, pieces: q.pieces.slice(0, told ? undefined : seen(t)), all: q.pieces.length, left: Math.max(0, 1 - t / q.limit), told, lives, score, hits, chain, top, over: over(), missed: missed.slice() }),
      /* 到了时限返回结果，没到返回 null。 */
      tick: t => told || t < q.limit ? null : settle(null, q.limit),
      guess: (w, t) => told || !Number.isInteger(w) || w < 0 || w >= WORDS || t >= q.limit ? null : settle(w, t),
      next() { if (!told || over()) return false; q = pose(++k); told = null; return true; }
    };
  }
  const pack = (seed, score, version = VERSION) => `#s=${version}.${(seed >>> 0).toString(36)}.${score}`;
  /* 不是连猜链接返回 null；坏了的带 error。 */
  function unpack(hash) {
    if (!/^#s=/.test(hash)) return null;
    const m = /^(\d+)\.([0-9a-z]{1,7})\.(\d{1,4})$/.exec(hash.slice(3)); if (!m) return { error: '链接不完整' };
    if (!SIZES[+m[1]]) return { error: '两边的游戏版本不同，请都刷新一下再发' };
    const seed = parseInt(m[2], 36); return seed > 0xffffffff ? { error: '链接不完整' } : { seed, version: +m[1], score: +m[3], error: '' };
  }
  const RANKS = [[60, '一眼看穿'], [35, '火眼金睛'], [18, '眼尖'], [8, '看出门道了'], [0, '热热身']];
  const rank = score => RANKS.find(([n]) => score >= n)[1];
  /* 最好成绩。坏的当没有。 */
  const tidy = b => b && Number.isInteger(b.score) && b.score > 0 && b.score < 10000 && Number.isInteger(b.hits) && b.hits > 0 && b.hits <= b.score ? { score: b.score, hits: b.hits } : null;
  const api = { TWIN, LIVES, EARLY, LATE, CALM, ask, create, pack, unpack, rank, tidy };
  root.QH = Object.assign(root.QH || {}, { dash: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
