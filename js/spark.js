/* 揭晓后的趣味反馈：双人局的默契徽章和连中，单人局里甲和乙对你那幅画说的话。只读揭晓后的视图，不影响计分。 */
(function (root) {
  'use strict';
  const A = root.QH && root.QH.ai || require('./ai.js');
  const W = root.QH && root.QH.words || require('./words.js');
  const L = root.QH && root.QH.looks || require('./looks.js');

  const BADGES = {
    quick: { name: '秒懂搭档', tip: '回放没过半就猜中' },
    lean: { name: '最简表达', tip: '最多两件就被猜中' },
    soul: { name: '灵魂画手', tip: '机器看不懂，搭档看得懂' }
  };
  const VAGUE = 0.4; // 机器觉得还不到四成像，才算抽象
  /* 回放看到第几步以内算没过半。 */
  const half = of => Math.floor(of / 2);
  /* 双人一轮里，by 这一席猜中时得的徽章。只许用两件的局，要一件就猜中才算最简。 */
  function badges(v, by) {
    const to = 1 - by, ps = v.boards[to], saw = v.saw[by]; if (v.guesses[by] !== v.answers[to] || !ps.length) return [];
    const known = W.GROUPS.some(g => g.name === v.groupName), out = [];
    if (saw.step !== null && saw.step >= 1 && saw.step <= half(saw.of)) out.push('quick');
    if (ps.length <= (v.cap === 2 ? 1 : 2)) out.push('lean');
    else if (ps.length > 2 && known && A.rank(v.groupName, ps, L.of(v.groupName)).find(r => r.word === v.answers[to]).score < VAGUE) out.push('soul');
    return out;
  }
  /* 按先后把各轮的猜词连起来数：now 为到最后一轮为止连中几次，best 为最长一串。views 从第一轮起，不能缺。 */
  function chain(views) {
    let now = 0, best = 0;
    for (const v of views) for (const by of v.round % 2 ? [0, 1] : [1, 0]) { now = v.guesses[by] === v.answers[1 - by] ? now + 1 : 0; best = Math.max(best, now); }
    return { now, best };
  }
  /* 整局各徽章得了几次。 */
  function tally(views) {
    const n = {}; for (const v of views) for (const by of [0, 1]) for (const b of badges(v, by)) n[b] = (n[b] || 0) + 1;
    return Object.keys(BADGES).filter(b => n[b]).map(b => ({ id: b, ...BADGES[b], n: n[b] }));
  }

  /* 甲急，乙稳：对真人那幅画各说一句。同一局面说的话固定。返回 [{ seat, mood, text }]，mood 为 good、bad 或 calm。 */
  const LINES = {
    1: {
      empty: ['画呢？我眼睛都瞪酸了！', '你是在考我读心吗？'], none: ['等等，我还没看完！', '手慢了，下次我抢着猜！'], miss: w => [`这不就是${w}吗！`, `我一看就觉得是${w}！`],
      fast: ['哈，一眼就认出来了！', '还没画完我就知道了！'], slow: ['差点没赶上，还好猜中了！', '终于看出来了，急死我了！']
    },
    2: {
      empty: ['白纸一张，我不乱猜。', '没有线索，只好算了。'], none: ['拿不准，我就不猜。', '还差一点把握，可惜。'], miss: w => [`想了很久，还是像${w}。`, `我比来比去，选了${w}。`],
      fast: ['主体很清楚，不用再等。', '这幅画得明白，好认。'], slow: ['看准了才出手，果然是它。', '多等一会儿，值得。']
    }
  };
  function talk(v) {
    const empty = !v.boards[0].pieces.length;
    return [1, 2].map(seat => {
      const it = v.score.seats[seat].items.find(i => i.to === 0), l = LINES[seat], pick = a => a[(v.round + v.answers[0] + seat) % a.length];
      if (it.kind === 'hit') return { seat, mood: 'good', text: pick(it.t < v.limit * .6 ? l.fast : l.slow) };
      if (empty) return { seat, mood: 'calm', text: pick(l.empty) };
      return it.kind === 'miss' ? { seat, mood: 'bad', text: pick(l.miss(v.words[it.word])) } : { seat, mood: 'calm', text: pick(l.none) };
    });
  }
  const api = { BADGES, half, badges, chain, tally, talk };
  root.QH = Object.assign(root.QH || {}, { spark: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
