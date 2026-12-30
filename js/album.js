/* 画册：画被人认出来，就按词收进来，每个词留一幅。纯函数，不碰存储。
   list 为 [{ g: 词组 id, w: 词, p: 压缩后的画, s: 1 表示没有一个人认错, f: 1 表示玩家收藏了, q: 进度到百分之几就被认出 }]，f、q 没有就不写。只收题库里的词，脑洞词和自己出的词不收。 */
(function (root) {
  'use strict';
  const M = root.QH && root.QH.match || require('./match.js');
  const W = root.QH && root.QH.words || require('./words.js');
  const A = root.QH && root.QH.ai || require('./ai.js');
  const L = root.QH && root.QH.looks || require('./looks.js');
  const TOTAL = W.GROUPS.reduce((n, g) => n + g.words.length, 0);
  const same = (a, b) => a.g === b.g && a.w === b.w;
  const drawn = b => (M.unpackPics(b.p, 1) || [[]])[0];
  /* 读回画册，认不出的词、坏掉的画、重复的都丢开。 */
  function tidy(list) {
    return (Array.isArray(list) ? list : []).filter(b => { if (!b || typeof b.p !== 'string') return false; const g = W.GROUPS.find(x => x.id === b.g); return !!g && g.words.some(w => w.name === b.w) && drawn(b).length > 0; })
      .filter((b, i, all) => all.findIndex(x => same(x, b)) === i).map(({ g, w, p, s, f, q }) => ({ g, w, p, s: s ? 1 : 0, ...f && { f: 1 }, ...Number.isInteger(q) && q > 0 && q <= 100 && { q } }));
  }
  /* 揭晓后的一轮里有哪些画能收。单人只收自己那幅，双人收两幅，聚会收当众画的那幅。 */
  function found(mode, v) {
    const g = W.find(v.groupName); if (!g) return [];
    /* at、of：第一个认出来的人，在多久（或回放第几步）时认出来，全程多长。早先的记录没有。 */
    const art = (pieces, answer, said, at, of) => pieces.length && said.includes(answer) ? [{ g: W.GROUPS[W.home(g.words[answer].name).group].id, w: g.words[answer].name, p: M.packPics([pieces]), s: said.every(w => w === answer) ? 1 : 0, ...at >= 0 && of > 0 && { q: Math.min(100, Math.max(1, Math.ceil(at / of * 100))) } }] : [];
    if (mode === 'party') return art(v.pieces, v.answer, v.guesses.map(x => x.word), (v.guesses.find(x => x.word === v.answer) || {}).t, v.limit);
    if (mode === 'duo') return [0, 1].flatMap(s => { const saw = v.saw && v.saw[1 - s] || {}; return art(v.boards[s], v.answers[s], [v.guesses[1 - s]], saw.step === null ? undefined : saw.step, saw.of); });
    const first = Math.min(...[1, 2].flatMap(s => v.score.seats[s].items.filter(i => i.to === 0 && i.kind === 'hit').map(i => i.t)));
    const said = [1, 2].flatMap(s => v.score.seats[s].items.filter(i => i.to === 0 && (i.kind === 'hit' || i.kind === 'miss')).map(i => i.kind === 'hit' ? v.answers[0] : i.word));
    return art(v.boards[0].pieces, v.answers[0], said, first, v.limit);
  }
  /* 收进来。同一个词换成新画的，除非旧的没人认错而新的有人认错，或旧的收藏了。fresh 是头一回收到的词。 */
  function add(list, finds) {
    const out = list.slice(), fresh = [];
    for (const f of finds) { const i = out.findIndex(b => same(b, f)); if (i < 0) { out.push(f); fresh.push(f.w); } else if (!out[i].f && f.s >= out[i].s) out[i] = f; }
    return { list: out, fresh };
  }
  /* 按词组排好，没收到的词 got 为 undefined。 */
  const pages = list => W.GROUPS.map((g, i) => { const words = g.words.map(w => ({ name: w.name, got: list.find(b => b.g === g.id && b.w === w.name) })); return { i, name: g.name, words, n: words.filter(w => w.got).length }; });
  const pin = (list, x) => list.map(b => { if (!same(b, x)) return b; const { f, ...rest } = b; return f ? rest : { ...rest, f: 1 }; });
  /* 机器照这幅画看，它有多像自己那个词。 */
  const likeness = b => { const g = W.GROUPS.find(x => x.id === b.g), word = g.words.findIndex(w => w.name === b.w); return A.rank(g.name, drawn(b), L.of(g.name)).find(r => r.word === word).score; };
  /* 画册之最：最快被认出、用得最省、机器最看不懂。不够格的不列，同一幅不重复上榜。 */
  function tops(list) {
    const out = [], best = (kind, able, of) => { const c = list.filter(b => able(b) && !out.some(o => o.b === b)); if (c.length) out.push({ kind, b: c.reduce((a, b) => of(b) < of(a) ? b : a) }); };
    if (list.length < 3) return out;
    best('quick', b => b.q && b.q <= 60, b => b.q); best('lean', b => drawn(b).length <= 3, b => drawn(b).length); best('odd', b => likeness(b) < .6, likeness);
    return out;
  }
  /* 找一个种子，让第一轮就在第 group 组里抽到还没收的词。next 每次给一个新种子。 */
  function seedFor(list, group, next, o) {
    const lack = pages(list)[group].words.map(w => !w.got); let seed = next();
    for (let i = 0; i < 300 && !lack[M.open(M.create({ ...o, mode: 'solo', seed, first: group }), 0).view(0).target]; i++) seed = next();
    return seed;
  }
  const api = { TOTAL, tidy, drawn, found, add, pin, likeness, tops, pages, seedFor };
  root.QH = Object.assign(root.QH || {}, { album: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
