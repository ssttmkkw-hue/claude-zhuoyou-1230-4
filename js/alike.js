/* 撞脸词：同一组六个词画出来差不多，要靠一两笔才分得清。组在 words.js 的 ALIKE，这里只算“靠哪一笔分清”。纯函数。 */
(function (root) {
  'use strict';
  const A = root.QH && root.QH.ai || require('./ai.js');
  const W = root.QH && root.QH.words || require('./words.js');
  const L = root.QH && root.QH.looks || require('./looks.js');
  /* 一幅画最像自己、比第二像的领先多少。 */
  function lead(name, pieces, word) {
    const r = A.rank(name, pieces, L.of(name)); return r.find(x => x.word === word).score - Math.max(...r.filter(x => x.word !== word).map(x => x.score));
  }
  /* 两件差不多：形状一样，位置和大小也接近。 */
  const near = (p, q) => p.shape === q.shape && Math.hypot(p.x - q.x, p.y - q.y) <= 1.5 && Math.abs(p.size - q.size) <= 1.5;
  const made = new Map();
  /* 每个词拿一幅样图，并指出靠哪一件分清：先找别的词里最少见的，一样少见就挑去掉以后最容易弄混的。返回 [{ word, pieces, key }]，key 是那一件的序号。 */
  function lineup(name) {
    if (!made.has(name)) {
      const words = W.find(name).words, all = words.map(w => w.protos.map(A.toPieces));
      made.set(name, words.map((_, word) => {
        const pieces = all[word][0], seen = pieces.map(p => all.filter((protos, i) => i !== word && protos.some(ps => ps.some(q => near(p, q)))).length), rare = Math.min(...seen);
        const left = pieces.map((_, i) => seen[i] > rare ? Infinity : lead(name, pieces.filter((_, j) => j !== i), word));
        return { word, pieces, key: left.indexOf(Math.min(...left)) };
      }));
    }
    return made.get(name);
  }
  const api = { lead, lineup };
  root.QH = Object.assign(root.QH || {}, { alike: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
