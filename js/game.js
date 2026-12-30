/* 裁判：唯一持有完整局面。界面和机器只能拿 view(seat)，揭晓前不含他人词号与暗猜。 */
(function (root) {
  'use strict';
  const S = root.QH && root.QH.shapes || require('./shapes.js');
  const W = root.QH && root.QH.words || require('./words.js');
  const SEATS = [0, 1, 2];

  function rng(seed) { // mulberry32
    let a = seed >>> 0;
    return function () {
      a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function shuffled(list, rand) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  function createGame(opts) {
    const seed = opts.seed >>> 0, rand = rng(seed);
    const group = W.GROUPS[opts.group === undefined ? Math.floor(rand() * W.GROUPS.length) : opts.group];
    const targets = shuffled([0, 1, 2, 3, 4, 5], rand).slice(0, 3);
    let phase = 'preview', seq = 0;
    const seats = SEATS.map(i => ({ target: targets[i], pieces: [], history: [], nextId: 1, guesses: {}, locked: false }));
    const plans = SEATS.map(i => { // 仅画者执行用，不进入任何视图
      const ps = group.words[targets[i]].protos;
      return i === 0 ? [] : ps[Math.floor(rand() * ps.length)].slice();
    });
    const no = reason => ({ ok: false, reason });

    function checkGuess(seat, to, word) {
      const me = seats[seat];
      if (phase !== 'play' || me.locked) return '已经收笔，不能再猜';
      if (!SEATS.includes(to) || to === seat) return '不能猜自己的画';
      if (to in me.guesses) return '这幅画已经猜过';
      if (!Number.isInteger(word) || word < 0 || word > 5) return '没有这个编号';
      if (word === me.target) return '这是你自己的编号';
      if (Object.values(me.guesses).includes(word)) return '这个编号已经用过';
      return '';
    }

    function act(seat, a) {
      if (phase === 'reveal') return no('本局已经揭晓');
      if (a.type === 'start') {
        if (phase !== 'preview') return no('已经开画');
        phase = 'play'; seq++; return { ok: true };
      }
      const me = seats[seat];
      if (!me) return no('没有这个席位');
      if (phase !== 'play') return no('还没有开画');
      if (me.locked) return no('已经收笔');
      if (a.type === 'guess') {
        const bad = checkGuess(seat, a.to, a.word);
        if (bad) return no(bad);
        me.guesses[a.to] = a.word; seq++; return { ok: true };
      }
      if (a.type === 'finish') {
        me.locked = true; seq++; return { ok: true };
      }
      if (a.type === 'undo') {
        if (!me.history.length) return no('没有可撤销的步骤');
        me.pieces = me.history.pop(); seq++; return { ok: true };
      }
      const i = me.pieces.findIndex(p => p.id === a.id), cur = me.pieces[i];
      let next = me.pieces.slice(), id = a.id;
      if (a.type === 'add') {
        if (!S.SHAPES[a.shape]) return no('没有这种图元');
        if (next.length >= S.MAX_PIECES) return no('最多放 ' + S.MAX_PIECES + ' 件，请先删除一件');
        if (![a.x, a.y].every(v => v >= 0 && v <= S.GRID)) return no('要放在画板里');
        id = me.nextId;
        next.push(S.clamp({ id, shape: a.shape, x: a.x, y: a.y, size: a.size || 2, rot: a.rot || 0 }));
      } else {
        if (!cur) return no('请先选中一件图元');
        if (a.type === 'remove') next.splice(i, 1);
        else if (a.type === 'move') {
          if (![a.x, a.y].every(v => v >= 0 && v <= S.GRID)) return no('要放在画板里');
          next[i] = S.clamp(Object.assign({}, cur, { x: a.x, y: a.y }));
          if (next[i].x === cur.x && next[i].y === cur.y) return no('已经在这里');
        } else if (a.type === 'rotate') {
          if (cur.shape === 'circle') return no('圆转了也一样');
          next[i] = S.clamp(Object.assign({}, cur, { rot: (cur.rot + 45) % (cur.shape === 'line' ? 180 : 360) }));
        } else if (a.type === 'resize') {
          const size = cur.size + Math.sign(a.by);
          if (size < S.MIN_SIZE) return no('已经最小');
          if (size > S.MAX_SIZE) return no('已经最大');
          next[i] = S.clamp(Object.assign({}, cur, { size }));
        } else return no('不认识的操作');
      }
      if (a.type === 'add') me.nextId++;
      me.history.push(me.pieces); me.pieces = next; seq++;
      return { ok: true, id };
    }

    /* 机器画者添下一件；画完返回 false。第 1 轮机器只画不猜。 */
    function drawStep(seat) {
      const next = plans[seat][0];
      if (phase !== 'play' || !next) return false;
      const [shape, x, y, size, rot] = next;
      if (!act(seat, { type: 'add', shape, x, y, size, rot }).ok) return false;
      plans[seat].shift();
      return true;
    }
    function reveal() {
      if (phase !== 'play') return no('还不能揭晓');
      phase = 'reveal'; seq++; return { ok: true };
    }
    function view(seat) {
      const open = phase === 'reveal';
      return JSON.parse(JSON.stringify({
        phase, seq, seat, groupName: group.name, words: group.words.map(w => w.name),
        target: seats[seat].target, guesses: seats[seat].guesses, locked: seats[seat].locked,
        canUndo: seats[seat].history.length > 0,
        boards: seats.map(s => ({ pieces: s.pieces, locked: s.locked })),
        answers: open ? seats.map(s => s.target) : null
      }));
    }
    return { act, drawStep, reveal, view, checkGuess, seed, groupIndex: W.GROUPS.indexOf(group) };
  }
  const api = { createGame, rng };
  root.QH = Object.assign(root.QH || {}, { game: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
