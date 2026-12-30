/* 画谜：把一到五幅画连同各自那组的六个词做成链接，朋友打开后看着图元一件件出现来猜。纯函数，不碰界面和存储。
   一幅的链接为 #g=1.词组 id.答案.画，几幅的为 #g=2.词组 id.答案.画.词组 id.答案.画……。早先只认一幅的页面打开后者，会提示去刷新。
   答案按画的内容错开几位，只为了不让人一眼从链接里看出来，防不了存心去拆的人。
   词组认 id，词在组里的次序发布后不变，所以旧链接一直能用。 */
(function (root) {
  'use strict';
  const M = root.QH && root.QH.match || require('./match.js');
  const W = root.QH && root.QH.words || require('./words.js');
  const ONE = 1, SET = 2, MAX = 5, CHANCES = 3; // 一条链接最多几幅；猜错几次就揭晓
  const shift = p => [...p].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7) % 6;
  /* list 为 [{ group, word, pieces }]，序号都从 0 起。 */
  function pack(list) { return '#g=' + [list.length > 1 ? SET : ONE, ...list.flatMap(({ group, word, pieces }) => { const p = M.packPics([pieces]); return [W.GROUPS[group].id, (word + shift(p)) % 6, p]; })].join('.'); }
  /* 不是画谜链接返回 null；坏了的带 error。 */
  function unpack(hash) {
    if (!/^#g=/.test(hash)) return null;
    const [v, ...p] = hash.slice(3).split('.'), n = p.length / 3; if (/^\d+$/.test(v) && +v !== ONE && +v !== SET) return { error: '两边的游戏版本不同，请都刷新一下再发' };
    if (v !== String(n === 1 ? ONE : SET) || !Number.isInteger(n) || n < 1 || n > MAX) return { error: '链接不完整' };
    const list = [];
    for (let i = 0; i < p.length; i += 3) {
      const [id, a, pic] = p.slice(i, i + 3), group = W.GROUPS.findIndex(g => g.id === id), pics = M.unpackPics(pic, 1);
      if (/^[a-z]+$/.test(id) && group < 0) return { error: '这里有新出的词组，请刷新一下再打开' };
      if (group < 0 || !/^[0-5]$/.test(a) || !pics || !pics[0].length) return { error: '链接不完整' };
      list.push({ group, words: W.GROUPS[group].words.map(w => w.name), answer: (+a - shift(pic) + 6) % 6, pieces: pics[0] });
    }
    return { list, error: '' };
  }
  /* 猜一幅的过程。先只看得到第一件；猜错划掉那个词，并多露一件。
     走过的每一步记成一串字：m 是再看一件，数字是猜了第几个词。log 是上次留下的，照着重走一遍，认不得的步子跳过。 */
  function create(r, log = '') {
    const all = r.pieces.length, wrong = []; let seen = 1, hit = false, past = '';
    const done = () => hit || wrong.length >= CHANCES;
    const g = {
      log: () => past,
      view: () => ({ pieces: r.pieces.slice(0, done() ? all : seen), seen, all, wrong: wrong.slice(), left: CHANCES - wrong.length, done: done(), hit, answer: done() ? r.answer : null }),
      more() { if (done() || seen >= all) return false; seen++; past += 'm'; return true; },
      guess(w) {
        if (done() || !Number.isInteger(w) || w < 0 || w > 5 || wrong.includes(w)) return { ok: false };
        past += w; if (w === r.answer) hit = true; else { wrong.push(w); if (!done() && seen < all) seen++; }
        return { ok: true, hit };
      }
    };
    for (const c of String(log).slice(0, 40)) c === 'm' ? g.more() : /\d/.test(c) && g.guess(+c);
    return g;
  }
  const resume = (list, logs) => list.map((r, i) => create(r, Array.isArray(logs) && typeof logs[i] === 'string' ? logs[i] : ''));
  /* 准备发出去的画：[{ g: 词组 id, w: 词, p: 压缩后的画, m: 1 表示刚画的，不是从画册里挑的 }]。坏的、一模一样的丢开。 */
  const same = (a, b) => a.g === b.g && a.w === b.w && a.p === b.p;
  function tidy(list) {
    return (Array.isArray(list) ? list : []).filter(x => { const g = x && typeof x.p === 'string' && W.GROUPS.find(o => o.id === x.g), ps = g && g.words.some(w => w.name === x.w) && M.unpackPics(x.p, 1); return !!ps && ps[0].length > 0; })
      .filter((x, i, all) => all.findIndex(o => same(o, x)) === i).slice(0, MAX).map(({ g, w, p, m }) => ({ g, w, p, m: m ? 1 : 0 }));
  }
  const open = x => { const group = W.GROUPS.findIndex(g => g.id === x.g); return { group, word: W.GROUPS[group].words.findIndex(w => w.name === x.w), pieces: M.unpackPics(x.p, 1)[0] }; };
  const api = { CHANCES, MAX, pack, unpack, create, resume, same, tidy, open };
  root.QH = Object.assign(root.QH || {}, { riddle: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
