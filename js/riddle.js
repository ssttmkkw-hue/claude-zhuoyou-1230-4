/* 画谜：把一幅画和它那组的六个词做成链接，朋友打开后看着图元一件件出现来猜。纯函数，不碰界面和存储。
   链接为 #g=版本.词组 id.答案.画。答案按画的内容错开几位，只为了不让人一眼从链接里看出来，防不了存心去拆的人。
   词组认 id，词在组里的次序发布后不变，所以旧链接一直能用。 */
(function (root) {
  'use strict';
  const M = root.QH && root.QH.match || require('./match.js');
  const W = root.QH && root.QH.words || require('./words.js');
  const VERSION = 1, CHANCES = 3; // 猜错几次就揭晓
  const shift = p => [...p].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7) % 6;
  function pack(group, word, pieces) { const p = M.packPics([pieces]); return '#g=' + [VERSION, W.GROUPS[group].id, (word + shift(p)) % 6, p].join('.'); }
  /* 不是画谜链接返回 null；坏了的带 error。 */
  function unpack(hash) {
    if (!/^#g=/.test(hash)) return null;
    const p = hash.slice(3).split('.'); if (/^\d+$/.test(p[0]) && +p[0] !== VERSION) return { error: '两边的游戏版本不同，请都刷新一下再发' };
    const group = W.GROUPS.findIndex(g => g.id === p[1]), pics = p.length === 4 && M.unpackPics(p[3], 1);
    if (p.length === 4 && /^[a-z]+$/.test(p[1]) && group < 0) return { error: '这是新出的词组，请刷新一下再打开' };
    if (group < 0 || !/^[0-5]$/.test(p[2]) || !pics || !pics[0].length) return { error: '链接不完整' };
    return { group, words: W.GROUPS[group].words.map(w => w.name), answer: (+p[2] - shift(p[3]) + 6) % 6, pieces: pics[0], error: '' };
  }
  /* 猜的过程。先只看得到第一件；猜错划掉那个词，并多露一件。 */
  function create(r) {
    const all = r.pieces.length, wrong = []; let seen = 1, hit = false;
    const done = () => hit || wrong.length >= CHANCES;
    return {
      view: () => ({ pieces: r.pieces.slice(0, done() ? all : seen), seen, all, wrong: wrong.slice(), left: CHANCES - wrong.length, done: done(), hit, answer: done() ? r.answer : null }),
      more() { if (done() || seen >= all) return false; seen++; return true; },
      guess(w) {
        if (done() || !Number.isInteger(w) || w < 0 || w > 5 || wrong.includes(w)) return { ok: false };
        if (w === r.answer) hit = true; else { wrong.push(w); if (!done() && seen < all) seen++; }
        return { ok: true, hit };
      }
    };
  }
  const api = { CHANCES, pack, unpack, create };
  root.QH = Object.assign(root.QH || {}, { riddle: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
