/* 变一变：给一幅现成的画，改动最少的几处，让甲和乙都认成另一样东西。不限时，五题一把。
   “改了几处”只拿现在的画和原来的比：挪动、旋转、缩放过的一件算一处，去掉一件、添上一件各算一处；中间怎么折腾、撤销都不算。
   给他们看了没认出来，多记一处；每题最多记八处，跳过也记八处。合计越少越好。
   两人都有把握说对，而且不觉得更像原来那样东西，才算变成了。门槛和单人挑战局一样，不用玩家教过的画法。
   纯函数，不碰界面和存储。同一个种子出的题完全一样，链接 #v=版本.种子.五题的失误.五幅画 靠它来比。
   PUZZLES 的次序和内容、holes 的算法发布后不能改；要加题、改题就把版本号加一。 */
(function (root) {
  'use strict';
  const QH = root.QH || {}, G = QH.game || require('./game.js'), W = QH.words || require('./words.js'), A = QH.ai || require('./ai.js'), L = QH.looks || require('./looks.js'), O = QH.golf || require('./golf.js');
  const HOLES = 5, MOST = 8, VERSION = 1;
  /* [原来是什么, 用题库里的第几套画法, 要变成什么, 甲想到的改法画成什么样] */
  const PUZZLES = [
    ['热气球', 1, '蘑菇', '41o0o8011o188031o1o42'], ['帆船', 2, '铅笔', '31o2o8022w2n4210u2n22'],
    ['茶杯', 2, '水壶', '31g1s8041e0p6012x1j43'], ['飞机', 3, '蝴蝶', '11o1oa220w1j8222g1j86'], ['糖葫芦', 0, '红绿灯', '01o0k3001o1a3001o203031o1ea2'],
    ['小花', 0, '米饭', '01o142001o0k20028142041o28a411o1ja001o1o200141420'], ['相机', 1, '汽车', '31o1ya000u2s4002i2s4010s1020'], ['轮船', 0, '公交车', '31o106000u2c2002i2c2031y19a0330194201o2c20'],
    ['猫头鹰', 2, '企鹅', '01o2c6001o105022814222193420223342001c0y200200y20'], ['滑板', 3, '西瓜', '11o1oa000y202002e202041o2da401o2d20'], ['皇冠', 1, '大树', '00s1e2001o14203192s420191j80'],
    ['放大镜', 1, '煎蛋', '01o147001o1420'], ['小花', 2, '气球', '01o106011o2g62'], ['裤子', 0, '靴子', '316246231j2u60'],
    ['大树', 1, '风筝', '21o1c6011o322221o2d44'], ['苹果', 0, '平底锅', '01o228012r0p634240k20'], ['梯子', 2, '高楼', '11o0u4011o1o4011o2i4031o1oa211o2i4011o0a22'],
    ['书本', 1, '高楼', '31o1oa211w102011w1k2030o238210a1y20'], ['帽子', 2, '台灯', '21o1g8011o288211o3c8001o0c20'], ['手机', 2, '洗衣机', '31o1oa201o236011o14600160m20'],
    ['小鼓', 1, '灯笼', '01o268011o0u2211o3222'], ['跷跷板', 1, '轮船', '11o1wa041o2ia431o1e6031o0k42'], ['西瓜', 0, '茶杯', '41o1ya411o19a00321o2002c1o20'],
    ['房子', 2, '信封', '31o2g801142841128284331o2s22'], ['苹果', 1, '蜗牛', '01820600191y2011e2xa02240q22'], ['雨伞', 2, '粽子', '21o14a011o1e8041y3424'],
    ['救生圈', 1, '螃蟹', '01o1o4010w2g2312g2g2100u0z2002i0z2010w0w2112g0w23'], ['蛋糕', 0, '裤子', '31o16603142i623282i6211o0c22'], ['旗子', 0, '电视', '31q0w6011j072111y0723'],
    ['气球', 1, '剪刀', '0120u400142s4012d1ta112d1ta3'], ['相机', 1, '礼物', '31o1ya011o1y620190u200230u20'], ['剪刀', 1, '气球', '00m0y3001j0z4010k1y4211j1y42'],
    ['灯塔', 2, '薯条', '31o26821190k4211o0k421230k4241o0s40'], ['放大镜', 0, '灯笼', '01c1c7011e0a2211e2i224141037'], ['洗衣机', 2, '手机', '31o1oa201o2n200280o20'],
    ['船锚', 0, '椰子树', '11o1s8240z0p6042d0p6001o0g2011o1450'], ['飞机', 3, '星星', '21o1i8021o1y84'], ['电风扇', 0, '太阳', '01o188011o2q3211o0a2210a19201321920'],
    ['茶杯', 2, '靴子', '11g2qa030u148241y2860'], ['哑铃', 1, '蜗牛', '11o1o6001t144001t1420'], ['蜗牛', 2, '小鼓', '0241o800241o4011e0e4112s0e43'],
    ['闹钟', 1, '小鼓', '01o1u8010z0e4112d0e4301o1t4000q0m20'], ['帐篷', 1, '米饭', '41o20a041o2na4'], ['灯笼', 0, '相机', '01o1o7031o0k3031o1oa011o0a22'],
    ['房子', 0, '糖果', '31o2i8020g2i4222w2i4631o2w22'], ['礼物', 1, '风车', '11o2c4221g1e2221w1e2621o1424'], ['苹果', 0, '樱桃', '11o0o2200z284002d284041o1960'],
    ['哑铃', 1, '糖葫芦', '00m1o4010k1ya200k0p40'], ['礼物', 0, '汽车', '01c1e200201e2031t0u60'], ['钥匙', 2, '椅子', '1261o6011e1ea212x284200u1o40'],
    ['水壶', 1, '菜刀', '31i2a7012s1y4001i1i20'], ['糖果', 2, '小猫', '01o1o602140u202280u2041o1o22'], ['胡萝卜', 0, '热气球', '21o268441o0p8011o198031o362011o0s421140w41'],
    ['大象', 2, '长颈鹿', '3221s8011e2u3212q2u3210z196200p0f20'], ['雨伞', 2, '鲸鱼', '41o1t6011o286022n1t24'],
  ];
  const DEMO = ['台灯', 2, '乌龟', '41o0w8003214201141o221281o22']; // 说明页的例子，不出成题
  const { ink, pen } = O, sum = list => list.reduce((a, b) => a + b, 0);
  const find = name => { for (let group = 0; group < W.GROUPS.length; group++) { const word = W.GROUPS[group].words.findIndex(w => w.name === name); if (word >= 0) return { group, word, name }; } return null; };
  const lay = ([from, way, to, best]) => { const a = find(from), start = ink(pen(A.toPieces(W.GROUPS[a.group].words[a.word].protos[way]))); return { from: a, to: find(to), start, best: ink(best), par: changes(start, ink(best)) }; }, known = PUZZLES.map(lay), demo = lay(DEMO);

  /* 现在这幅和原来那幅差几处。线和矩形转半圈、圆怎么转，样子都不变。 */
  function changes(before, after) {
    const look = p => [p.shape, p.x, p.y, p.size, p.shape === 'circle' ? 0 : p.shape === 'line' || p.shape === 'rect' ? p.rot % 180 : p.rot].join();
    const rest = after.slice(), take = f => { const i = rest.findIndex(f); if (i >= 0) rest.splice(i, 1); return i >= 0; };
    const moved = before.filter(p => !take(q => look(q) === look(p))); // 没原样留下的：要么改过，要么去掉了
    moved.forEach(p => take(q => q.shape === p.shape)); // 同样的图元还在，就当是挪过去的
    return moved.length + rest.length;
  }
  /* 五题，出现过的东西不重复，从改得少的排到改得多的。 */
  function holes(seed) {
    const r = G.rng(seed ^ 0x3c6ef372), used = new Set(), out = [];
    for (const i of G.shuffled(known.map((_, i) => i), r)) { const { from, to } = known[i]; if (out.length < HOLES && !used.has(from.name) && !used.has(to.name)) { used.add(from.name).add(to.name); out.push(i); } }
    return out.sort((a, b) => known[a].par - known[b].par || a - b).map(i => known[i]);
  }
  /* 甲、乙各看成什么。still 是觉得更像原来那样东西。 */
  function judge(h, pieces) {
    const name = W.GROUPS[h.from.group].name, was = A.rank(name, pieces, L.of(name)).find(r => r.word === h.from.word).score;
    return O.judge(h.to.group, h.to.word, pieces).map(s => { const still = was >= Math.max(s.score, .5); return { ...s, still, hit: s.hit && !still }; });
  }
  const passed = says => says.every(s => s.hit);

  /* 一把的进度，能直接存成文字：{ seed, foe: 朋友的链接或空, done: [{ n: 改了几处, miss, p, ok }], p: 正在改的, miss, last }。ok 为 0 是跳过。 */
  const begin = s => { s.p = over(s) ? '0' : pen(holes(s.seed)[s.done.length].start); s.miss = 0; s.last = ''; return s; };
  const over = s => s.done.length >= HOLES;
  const create = (seed, foe = '') => begin({ seed: seed >>> 0, foe, done: [], p: '0', miss: 0, last: '' });
  const costOf = d => d.ok ? Math.min(MOST, d.n + d.miss) : MOST, total = done => sum(done.map(costOf)), parOf = seed => sum(holes(seed).map(h => h.par));
  const now = s => holes(s.seed)[s.done.length];
  /* 给甲乙看。没改过、和上次一样，都不算一次。 */
  function show(s, pieces) {
    if (over(s)) return { ok: false, reason: '这一把已经改完' };
    const h = now(s), p = pen(pieces), n = changes(h.start, ink(p));
    if (!pieces.length) return { ok: false, reason: '画板空了，放一件再给他们看' };
    if (!n) return { ok: false, reason: `还是原来的${h.from.name}，先改一处` };
    if (p === s.last) return { ok: false, reason: '和刚才那幅一样，改一改再给他们看' };
    const says = judge(h, ink(p)), hit = passed(says); s.last = p; s.p = p;
    if (hit) { s.done.push({ n, miss: s.miss, p, ok: 1 }); begin(s); } else s.miss++;
    return { ok: true, hit, says };
  }
  const skip = (s, pieces) => { if (over(s)) return false; const p = pen(pieces); s.done.push({ n: changes(now(s).start, ink(p)), miss: s.miss, p, ok: 0 }); begin(s); return true; };
  /* 一幅交出去的画是不是真的过关，链接和存档里的都要核对。 */
  const honest = (h, d) => { const ps = ink(d.p); return d.n === changes(h.start, ps) && (!d.ok || d.n > 0 && ps.length > 0 && passed(judge(h, ps))); };
  const pic = p => typeof p === 'string' && /^[0-9a-z]+$/.test(p) && (p === '0' || ink(p).length > 0), few = n => Number.isInteger(n) && n >= 0 && n < 1000;
  /* 读回存着的进度；坏了返回 null。 */
  function tidy(s) {
    if (!s || !Number.isInteger(s.seed) || s.seed < 0 || s.seed > 0xffffffff || !Array.isArray(s.done) || s.done.length > HOLES || !pic(s.p) || !few(s.miss)) return null;
    const hs = holes(s.seed); if (!s.done.every((d, i) => d && pic(d.p) && few(d.miss) && honest(hs[i], d))) return null;
    const from = typeof s.foe === 'string' && unpack(s.foe), foe = from && !from.error && from.seed === s.seed ? s.foe : '';
    return { seed: s.seed, foe, done: s.done.map(d => ({ n: d.n, miss: d.miss, p: d.p, ok: d.ok ? 1 : 0 })), p: s.p, miss: s.miss, last: typeof s.last === 'string' ? s.last : '' };
  }
  const pack = s => `#v=${VERSION}.${s.seed.toString(36)}.${s.done.map(d => d.ok ? Math.min(MOST, d.miss) : 'x').join('')}.${s.done.map(d => d.p).join('_')}`;
  /* 不是变一变的链接返回 null；坏了的带 error。 */
  function unpack(hash) {
    if (!/^#v=/.test(hash)) return null;
    const bad = { error: '链接不完整' }, v = /^(\d+)\./.exec(hash.slice(3)), m = /^\d+\.([0-9a-z]{1,7})\.([0-8x]{5})\.([0-9a-z_]+)$/.exec(hash.slice(3));
    if (v && +v[1] !== VERSION) return { error: '两边的游戏版本不同，请都刷新一下再发' }; if (!m) return bad;
    const seed = parseInt(m[1], 36), ps = m[3].split('_'); if (seed > 0xffffffff || ps.length !== HOLES || !ps.every(pic)) return bad;
    const hs = holes(seed), done = ps.map((p, i) => ({ n: changes(hs[i].start, ink(p)), miss: m[2][i] === 'x' ? 0 : +m[2][i], p, ok: m[2][i] === 'x' ? 0 : 1 }));
    return done.every((d, i) => honest(hs[i], d)) ? { seed, done, total: total(done), hash, error: '' } : bad;
  }
  /* 和甲的改法比，得个称号。 */
  const rank = (n, par) => n < par ? '点石成金' : n === par ? '手到擒来' : n <= par + 4 ? '有模有样' : n <= par + 12 ? '大动干戈' : '面目全非';
  /* 最好成绩，越小越好。坏的当没有。 */
  const best = b => Number.isInteger(b) && b >= HOLES && b < HOLES * MOST ? b : null;
  const api = { ink, pen, HOLES, MOST, PUZZLES, known, demo, changes, holes, judge, passed, create, over, now, costOf, total, parOf, show, skip, tidy, pack, unpack, rank, best };
  root.QH = Object.assign(root.QH || {}, { morph: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
