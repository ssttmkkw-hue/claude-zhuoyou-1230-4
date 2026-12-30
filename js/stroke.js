/* 只添一笔：底图已经画好，六个词都从它变出来。画的人看着词添一笔，搭档从六个词里猜；没猜中就再添一笔，最多三笔。
   两人合作，也可以找甲或乙搭档。这里是题目、状态和甲乙的画法猜法，都是纯函数，不碰页面和存储。
   BODIES 的次序和内容、deal 的算法发布后不能改，否则已发出的链接会对不上；要加就在末尾加，并给链接换版本。 */
(function (root) {
  'use strict';
  const QH = root.QH || {}, S = QH.shapes || require('./shapes.js'), G = QH.game || require('./game.js'), A = QH.ai || require('./ai.js'), M = QH.match || require('./match.js');
  const HOLES = 6, TRIES = 3, VERSION = 1, WAYS = ['1', '2', 'duo', 'gift']; // 甲、乙、两个人、猜朋友发来的
  const c = 'circle', l = 'line', t = 'tri', r = 'rect', a = 'arc';
  /* 每题：底图，六个词，和每个词常见的几种添法（一种一到三笔，最要紧的在前）。 */
  const BODIES = [
    { name: '半个圆', base: [[a, 3, 2.4, 4, 0]], words: [
      ['雨伞', [[l, 3, 4.4, 2, 90], [a, 3.5, 5.4, 1, 180], [l, 3, 1, 1, 90]]], ['蘑菇', [[r, 3, 4.4, 2, 90], [c, 2.3, 2.6, 1, 0], [c, 3.7, 2.6, 1, 0]]], ['乌龟', [[c, 5.4, 3, 1, 0], [l, 2, 3.9, 1, 90], [l, 4, 3.9, 1, 90]]],
      ['日出', [[l, 3, 3.5, 5, 0], [l, 3, .8, 1, 90], [l, 1, 1.3, 1, 45]]], ['帐篷', [[t, 3, 2.8, 1.5, 0], [l, 3, .9, 1, 90]]], ['彩虹', [[a, 3, 2.8, 2.5, 0], [a, 3, 3.1, 1.5, 0]]]] },
    { name: '一个大圆', base: [[c, 3, 3, 3.5, 0]], words: [
      ['太阳', [[l, 4.7, 1.3, 1, 135], [l, 5.3, 3, 1, 0], [l, 3, .7, 1, 90]], [[l, 5.3, 3, 1, 0], [l, .7, 3, 1, 0], [l, 1.3, 1.3, 1, 45]]], ['气球', [[l, 3, 5.4, 1, 90], [t, 3, 4.9, 1, 0]]], ['钟表', [[l, 3, 2.4, 1.5, 90], [l, 3.5, 3, 1, 0]]],
      ['煎蛋', [[c, 3, 3, 1.5, 0], [a, 4.6, 4.5, 2, 135]]], ['笑脸', [[a, 3, 3.8, 2, 180], [c, 2.2, 2.4, 1, 0], [c, 3.8, 2.4, 1, 0]]], ['小猫', [[t, 1.9, 1.2, 1.5, 315], [t, 4.1, 1.2, 1.5, 45], [l, 1.2, 3.4, 1.5, 0]]]] },
    { name: '一个大方块', base: [[r, 3, 4, 4, 0]], words: [
      ['房子', [[t, 3, 1.6, 3.5, 0], [r, 3, 4.7, 1, 90]]], ['信封', [[t, 3, 3.6, 2.5, 180]]], ['电视', [[l, 3.7, 2.2, 1.5, 135], [l, 2.3, 2.2, 1.5, 45], [r, 3, 4, 3, 0]]],
      ['汽车', [[c, 2, 5.2, 1, 0], [c, 4, 5.2, 1, 0], [r, 3, 2.3, 2, 0]]], ['相机', [[c, 3, 4, 2, 0], [r, 3, 2.5, 1.5, 0]]], ['手提包', [[a, 3, 2.3, 2, 0], [l, 3, 3.5, 4, 0]]]] },
    { name: '一根竖杆', base: [[l, 3, 3.5, 4, 90]], words: [
      ['旗子', [[r, 4, 2.1, 2, 0], [t, 4, 2.2, 2, 90]]], ['棒棒糖', [[c, 3, 1.2, 2, 0], [a, 3, 1.2, 1, 0]]], ['拐杖', [[a, 3.5, 1.3, 1, 0]]],
      ['箭', [[t, 3, 1, 1, 0], [l, 2.7, 5.2, 1, 135], [l, 3.3, 5.2, 1, 45]]], ['扫把', [[t, 3, 5.1, 2, 0], [l, 3, 5.6, 2, 0]]], ['宝剑', [[l, 3, 4.5, 1.5, 0], [c, 3, 5.5, 1, 0]]]] },
    { name: '一条横线', base: [[l, 3, 3.6, 5, 0]], words: [
      ['跷跷板', [[t, 3, 4.3, 1.5, 0], [c, 1, 3, 1, 0], [c, 5, 3, 1, 0]]], ['桌子', [[l, 1.1, 4.6, 2, 90], [l, 4.9, 4.6, 2, 90]]], ['滑板', [[c, 1.5, 4.2, 1, 0], [c, 4.5, 4.2, 1, 0]]],
      ['大山', [[t, 2.8, 2.2, 3.5, 0], [t, 4.4, 2.8, 2, 0]]], ['大桥', [[a, 3, 2.6, 4, 0], [l, 3, 2.6, 2, 90], [a, 3, 4.6, 4, 0]]], ['蜡烛', [[r, 3, 2.6, 2, 90], [c, 3, 1.1, 1, 0]]]] },
    { name: '一个大三角', base: [[t, 3, 3.2, 4, 0]], words: [
      ['松树', [[r, 3, 5.3, 1, 90], [t, 3, 2, 2.5, 0]], [[l, 3, 5.3, 1, 90]]], ['披萨', [[c, 3, 3.6, 1, 0], [c, 2.2, 4.3, 1, 0], [c, 3.9, 4.3, 1, 0]]], ['帆船', [[a, 3, 5.4, 4, 180], [l, 3, 5, 5, 0]]],
      ['衣架', [[a, 3.2, 1.2, 1, 45], [c, 3, 1.1, 1, 0]]], ['生日帽', [[c, 3, 1.1, 1, 0], [l, 3, 3.6, 2, 0], [l, 3, 4.4, 3, 0]]], ['警告牌', [[l, 3, 3.3, 1.5, 90], [c, 3, 4.4, 1, 0]]]] },
    { name: '一只碗', base: [[a, 3, 4.1, 4, 180]], words: [
      ['小船', [[t, 3.2, 2, 2.5, 0], [l, 3, 2.2, 2, 90]]], ['茶杯', [[a, 5.2, 3.8, 1.5, 90], [l, 3, 2.3, 1, 90]]], ['米饭', [[a, 3, 2.4, 3, 0], [c, 3, 2.5, 1, 0]]],
      ['酒杯', [[l, 3, 5.5, 1, 90], [l, 3, 5.9, 2, 0]]], ['面条', [[l, 4, 2.2, 2.5, 135], [l, 4.5, 2.4, 2.5, 135], [a, 2.2, 3, 1.5, 0]]], ['西瓜', [[l, 3, 3.2, 4, 0], [l, 3, 4, 1, 90], [c, 2.2, 3.9, 1, 0]]]] },
    { name: '左右两个圆', base: [[c, 1.6, 3.6, 2, 0], [c, 4.4, 3.6, 2, 0]], words: [
      ['眼镜', [[l, 3, 3.6, 1, 0], [l, .5, 3, 1, 45]]], ['自行车', [[t, 3, 2.8, 2, 0], [l, 4.2, 2.4, 1, 0]]], ['樱桃', [[l, 2.3, 1.9, 2, 135], [l, 3.7, 1.9, 2, 45], [a, 3.6, .9, 1, 0]]],
      ['耳机', [[a, 3, 1.8, 3.5, 0]]], ['猫头鹰', [[t, 3, 4.6, 1, 180], [c, 1.6, 3.6, 1, 0], [c, 4.4, 3.6, 1, 0]]], ['公交车', [[r, 3, 2, 4.5, 0], [r, 2, 1.8, 1, 0]]]] },
    { name: '圆上叠圆', base: [[c, 3, 4.5, 2.5, 0], [c, 3, 2.5, 1.5, 0]], words: [
      ['雪人', [[l, 4.8, 3.8, 1.5, 135], [l, 1.2, 3.8, 1.5, 45], [r, 3, 1.5, 1.5, 0]]], ['兔子', [[r, 2.6, 1.2, 1.5, 90], [r, 3.4, 1.2, 1.5, 90]], [[a, 2.6, 1.3, 1, 0], [a, 3.4, 1.3, 1, 0]]], ['小熊', [[c, 2.2, 1.7, 1, 0], [c, 3.8, 1.7, 1, 0]]],
      ['葫芦', [[l, 3, 1.3, 1, 90], [l, 3, 3.3, 1, 0]]], ['小鸡', [[t, 4.2, 2.5, 1, 90], [l, 2.6, 5.7, 1, 90], [l, 3.4, 5.7, 1, 90]]], ['圣诞老人', [[t, 3, 1.3, 1.5, 0], [c, 3, .7, 1, 0], [a, 3, 3, 1.5, 180]]]] },
    { name: '一条斜线', base: [[l, 3, 3, 4, 135]], words: [
      ['鱼竿', [[l, 4.4, 3.1, 3, 90], [a, 4.1, 4.8, 1, 180]]], ['球拍', [[c, 5, 1.1, 2, 0], [l, 5, 1.1, 1.5, 45]]], ['剪刀', [[l, 3, 3, 4, 45], [c, 1.3, 4.7, 1, 0], [c, 4.7, 4.7, 1, 0]]],
      ['飞镖', [[t, 4.6, 1.4, 1, 45], [l, 1.5, 4, 1, 90], [l, 2, 4.5, 1, 0]]], ['锤子', [[r, 4.4, 1.6, 2, 45]]], ['镰刀', [[a, 3.4, 1.6, 2, 0], [a, 3.2, 1.9, 2.5, 315]]]] },
    { name: '竖着一块', base: [[r, 3, 3.2, 4, 90]], words: [
      ['门', [[c, 3.7, 3.3, 1, 0], [r, 3, 2.2, 1.5, 0]]], ['冰箱', [[l, 3, 2.6, 2.5, 0], [l, 2.2, 3.5, 1, 90], [l, 2.2, 1.9, 1, 90]]], ['红绿灯', [[c, 3, 1.9, 1, 0], [c, 3, 3.2, 1, 0], [c, 3, 4.5, 1, 0]]],
      ['火箭', [[t, 3, .6, 1.5, 0], [t, 1.4, 4.8, 1, 0], [t, 4.6, 4.8, 1, 0]]], ['红包', [[a, 3, 1.9, 2.5, 180], [c, 3, 2.5, 1, 0]]], ['电池', [[r, 3, .9, 1, 0], [l, 3, 2.2, 1, 0], [l, 3, 2.2, 1, 90]]]] },
    { name: '两道拱', base: [[a, 2, 2.5, 2, 0], [a, 4, 2.5, 2, 0]], words: [
      ['骆驼', [[l, 1.4, 4, 2, 90], [l, 4.6, 4, 2, 90], [a, 5.3, 2.4, 1, 180]]], ['爱心', [[t, 3, 4.4, 3.5, 180], [l, 2, 4.2, 3, 45]]], ['蝴蝶', [[l, 3, 3, 2.5, 90], [a, 2, 3.5, 2, 180], [a, 4, 3.5, 2, 180]]],
      ['云朵', [[l, 3, 3, 4, 0], [a, 3, 1.9, 2, 0]]], ['毛毛虫', [[c, 5.4, 2.5, 1, 0], [l, 5.5, 1.6, 1, 90]]], ['眼睛', [[c, 2, 2.9, 1, 0], [c, 4, 2.9, 1, 0]]]] }
  ].map(b => ({ name: b.name, base: A.toPieces(b.base), words: b.words.map(([name, ...ways]) => ({ name, ways: ways.map(A.toPieces) })) }));

  const pen = ps => ps.length ? M.packPics([ps]) : '0', ink = p => { const v = M.unpackPics(p, 1); return v && v[0]; };
  const made = new Map();
  /* 一把六题：六种底图各出一个词，每题三笔，各给两种图元，三笔合起来五种都轮到过；只给一种时用每笔的头一种。 */
  function deal(seed) {
    if (!made.has(seed)) {
      const rand = G.rng(seed ^ 0x6a09e667);
      made.set(seed, G.shuffled(BODIES.map((_, i) => i), rand).slice(0, HOLES).map(body => { const word = Math.floor(rand() * 6), s = G.shuffled(S.SHAPE_IDS, rand); return { body, word, hands: [[s[0], s[3]], [s[1], s[4]], [s[2], s[0]]] }; }));
      if (made.size > 50) made.delete(made.keys().next().value);
    }
    return made.get(seed);
  }

  /* ---- 甲和乙怎么看、怎么添。只收到底图、已添的几笔和猜错的词 ---- */
  /* 添的一笔和常见添法里的一笔像几成。底图是固定的，所以直接比位置。形状不同也算一点，因为手里不一定有合适的。 */
  function like(p, q) {
    const f = [p, q].map(x => { const b = S.bbox(x); return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]; }), off = Math.hypot(f[0][0] - f[1][0], f[0][1] - f[1][1]);
    const round = [p, q].some(x => x.shape === 'circle'), half = [p, q].some(x => x.shape === 'line' || x.shape === 'rect') ? 180 : 360, d = Math.abs(p.rot - q.rot) % half, turn = round ? 0 : Math.min(d, half - d);
    return Math.max(.2, A.kin(p.shape, q.shape)) * Math.max(0, 1 - Math.max(0, off - .2) / 2.5) * (.5 + .5 * Math.min(p.size, q.size) / Math.max(p.size, q.size)) * Math.max(.3, 1 - turn / 90 * .6);
  }
  const flip = p => ({ ...p, x: S.GRID - p.x, rot: (360 - p.rot) % 360 });
  const even = b => BODIES[b].name !== '一条斜线'; // 底图左右对称，添在哪边都一样
  /* 添的几笔合起来像这个词几成：每一笔找没配过的最像的一笔，取平均；试各种添法和左右翻转。 */
  function fit(body, word, strokes) {
    let best = 0;
    for (const ps of even(body) ? [strokes, strokes.map(flip)] : [strokes]) for (const way of BODIES[body].words[word].ways) {
      const left = way.slice(); let sum = 0;
      for (const p of ps) { let at = -1, top = 0; left.forEach((q, i) => { const s = like(p, q) * (i || left.length < way.length ? .92 : 1); if (s > top) { top = s; at = i; } }); if (at >= 0) left.splice(at, 1); sum += top; } // 头一笔最要紧，对上它的占先
      best = Math.max(best, sum / ps.length);
    }
    return best;
  }
  /* 六个词从像到不像。甲只看新添的那一笔，乙把添过的都看一遍。猜错过的不再猜。 */
  function rank(who, body, strokes, wrong) {
    const seen = who === 1 ? strokes.slice(-1) : strokes;
    return BODIES[body].words.map((_, word) => ({ word, score: fit(body, word, seen) })).filter(x => !wrong.includes(x.word)).sort((x, y) => y.score - x.score || x.word - y.word);
  }
  const guessBy = (who, body, strokes, wrong) => rank(who, body, strokes, wrong)[0].word;
  /* 机器添一笔：把常见添法里还没添的，拿手里的图元来凑。甲只想着像不像自己的词，乙还会想会不会看成别的。 */
  function drawBy(who, body, word, strokes, wrong, hand) {
    const others = BODIES[body].words.map((_, i) => i).filter(i => i !== word && !wrong.includes(i)); let best = null;
    BODIES[body].words[word].ways.forEach(way => way.forEach((q, i) => hand.forEach(shape => {
      const p = S.clamp({ ...q, id: strokes.length + 1, shape, rot: shape === 'circle' ? 0 : shape === 'line' ? q.rot % 180 : q.rot });
      if (strokes.some(x => like(x, p) > .8)) return;
      const all = [...strokes, p], mine = fit(body, word, all) - i * .03, score = who === 1 ? mine : mine - Math.max(...others.map(o => fit(body, o, all)));
      if (!best || score > best.score + 1e-9) best = { score, p };
    })));
    if (best) return best.p;
    return S.clamp({ id: strokes.length + 1, shape: hand[0], x: 3, y: 5.5, size: 1, rot: 0 }); // 几种添法都用尽了，随手点一下
  }

  /* ---- 一把的状态：done 为做完的题 { p 添的几笔, g 猜过的词 }，p、g 为手上这一题的 ---- */
  /* lot 为手里给几种图元：5 随便用，2，或 1。 */
  const LOTS = [5, 2, 1];
  const create = (seed, who, lot = 2) => ({ v: VERSION, seed: seed >>> 0, who: String(who), lot, done: [], p: '0', g: [] });
  const accept = gift => ({ ...create(0, 'gift'), gift: gift.text });
  const lists = new Map(), given = s => { if (!lists.has(s.gift)) lists.set(s.gift, unpack('#o=' + s.gift)); return lists.get(s.gift).list; };
  const holes = s => s.who === 'gift' ? given(s) : deal(s.seed), over = s => s.done.length >= holes(s).length, now = s => holes(s)[s.done.length];
  const solo = s => s.who === '1' || s.who === '2';
  /* 第 k 题谁来添：0 是第一个人（或你），1 是第二个人（或机器）；猜朋友发来的，都是朋友添的。 */
  const artist = (s, k = s.done.length) => s.who === 'gift' ? 1 : k % 2;
  const strokes = s => ink(s.p), hand = s => s.lot === 5 ? S.SHAPE_IDS.slice() : now(s).hands[Math.min(TRIES - 1, s.g.length)].slice(0, s.lot);
  const waiting = s => strokes(s).length === s.g.length ? 'draw' : 'guess';
  const won = (h, d) => d.g[d.g.length - 1] === h.word, points = (h, d) => won(h, d) ? TRIES + 1 - d.g.length : 0;
  const total = s => s.done.reduce((n, d, i) => n + points(holes(s)[i], d), 0), full = s => holes(s).length * TRIES;
  function add(s, p) {
    if (over(s) || waiting(s) !== 'draw') return { ok: false, reason: '现在轮到猜' };
    if (!p || !hand(s).includes(p.shape)) return { ok: false, reason: '先添上一笔' };
    s.p = pen([...strokes(s), p]); return { ok: true };
  }
  const settle = s => { s.done.push({ p: s.p, g: s.g }); s.p = '0'; s.g = []; };
  function guess(s, word) {
    if (over(s) || waiting(s) !== 'guess') return { ok: false, reason: '还没添好' };
    if (!Number.isInteger(word) || word < 0 || word > 5 || s.g.includes(word)) return { ok: false, reason: '这个已经猜过' };
    const h = now(s), hit = word === h.word; s.g.push(word); const spent = s.who === 'gift' ? strokes(s).length >= ink(h.p).length : s.g.length >= TRIES, end = hit || spent;
    if (end) settle(s); return { ok: true, hit, end };
  }
  const skip = s => { if (over(s)) return false; settle(s); return true; };
  /* 机器或朋友该做的一步。 */
  function auto(s) {
    const h = now(s), ps = strokes(s);
    if (s.who === 'gift') { s.p = pen(ink(h.p).slice(0, ps.length + 1)); return; }
    if (artist(s) === 1) add(s, drawBy(+s.who, h.body, h.word, ps, s.g, hand(s))); else return guess(s, guessBy(+s.who, h.body, ps, s.g));
  }
  const RANKS = [[.9, '一笔点透'], [.65, '点到就懂'], [.4, '有点默契'], [0, '还得多添几笔']], title = (n, all) => RANKS.find(x => n >= x[0] * all)[1];

  /* 链接 #o=版本.题_题……，一题是底图、词、对方搭档得了几分，再接几笔画。只装真人添的。 */
  const mine = s => s.done.flatMap((d, k) => ink(d.p).length && (s.who === 'duo' || solo(s) && artist(s, k) === 0) ? [{ ...holes(s)[k], p: d.p, n: points(holes(s)[k], d) }] : []);
  const pack = s => '#o=' + VERSION + '.' + mine(s).map(x => x.body.toString(36) + x.word + x.n + x.p).join('_');
  function unpack(hash) {
    if (!/^#o=/.test(hash)) return null;
    const text = hash.slice(3), [v, body, ...more] = text.split('.');
    if (/^\d+$/.test(v) && +v !== VERSION) return { error: '两边的游戏版本不同，请都刷新一下再发' };
    const list = (body || '').split('_').map(x => { const m = /^([0-9a-z])([0-5])([0-3])([0-9a-z]+)$/.exec(x), ps = m && ink(m[4]); return ps && ps.length && ps.length <= TRIES && BODIES[parseInt(m[1], 36)] ? { body: parseInt(m[1], 36), word: +m[2], n: +m[3], p: m[4] } : null; });
    return more.length || !list.length || list.length > HOLES || list.includes(null) ? { error: '链接不完整' } : { list, text, total: list.reduce((n, x) => n + x.n, 0), error: '' };
  }
  /* 读回存着的进度；坏了返回 null。 */
  function tidy(s) {
    try {
      if (!s || s.v !== VERSION || !WAYS.includes(s.who) || !LOTS.includes(s.lot) || !Number.isInteger(s.seed) || s.seed < 0 || s.seed > 0xffffffff || !Array.isArray(s.done)) return null;
      if (s.who === 'gift' && (typeof s.gift !== 'string' || (g => !g || g.error)(unpack('#o=' + s.gift)))) return null;
      const out = { ...create(s.seed, s.who, s.lot), ...s.who === 'gift' && { gift: s.gift } }, hs = holes(out); if (s.done.length > hs.length) return null;
      const good = (h, d, live) => { const ps = d && typeof d.p === 'string' && ink(d.p); if (!ps || ps.length > TRIES || !Array.isArray(d.g) || new Set(d.g).size !== d.g.length || !d.g.every(w => Number.isInteger(w) && w >= 0 && w < 6) || d.g.length > ps.length) return false; const at = d.g.indexOf(h.word); return at < 0 || !live && at === d.g.length - 1; };
      if (!s.done.every((d, i) => good(hs[i], d)) || s.done.length < hs.length && (!good(hs[s.done.length], s, true) || s.g.length >= TRIES || ink(s.p).length - s.g.length > 1)) return null;
      out.done = s.done.map(d => ({ p: d.p, g: d.g.slice() })); out.p = s.p; out.g = s.g.slice(); return out;
    } catch { return null; }
  }
  /* 最好成绩：找甲、找乙，手里给几种图元，各记各的。 */
  const BEST_KEYS = ['1', '2'].flatMap(w => LOTS.map(n => w + 'x' + n)), keyOf = s => s.who + 'x' + s.lot, most = HOLES * TRIES;
  const best = b => Object.fromEntries(BEST_KEYS.filter(k => b && Number.isInteger(b[k]) && b[k] > 0 && b[k] <= most).map(k => [k, b[k]]));
  const api = { BODIES, HOLES, TRIES, BEST_KEYS, keyOf, best, deal, like, fit, rank, guessBy, drawBy, create, accept, holes, over, now, solo, artist, strokes, ink, pen, hand, waiting, won, points, total, full, add, guess, skip, auto, title, mine, pack, unpack, tidy };
  root.QH = Object.assign(root.QH || {}, { stroke: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
