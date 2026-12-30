/* 裁判：唯一持有完整局面。界面和机器只能拿 view(seat)，揭晓前不含他人词号与暗猜。
   时间单位为逻辑毫秒，开画为 0，倒数为负。裁判自己不读系统时钟，由外部用 advanceTo(t) 推进，
   机器落笔与截止都按应发生的时刻补算，所以结果与外部推进的快慢无关。 */
(function (root) {
  'use strict';
  const S = root.QH && root.QH.shapes || require('./shapes.js');
  const W = root.QH && root.QH.words || require('./words.js');
  const C = root.QH && root.QH.score || require('./score.js');
  const SEATS = [0, 1, 2];
  const LIMIT = 45000, COUNTDOWN = 3000, DRAW_EVERY = 4000;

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
    const round = opts.round || 0, order = SEATS.map(i => (i + round) % 3); // 同刻裁决顺序，每轮轮转
    const machines = opts.machines || [1, 2];
    let phase = 'preview', seq = 0, now = -COUNTDOWN, drawAt = DRAW_EVERY, timeUp = false, score = null;
    const guesses = [], finishes = [], log = [];
    const seats = SEATS.map(i => ({ target: targets[i], pieces: [], history: [], nextId: 1, guesses: {}, locked: false }));
    const plans = SEATS.map(i => { // 仅画者执行用，不进入任何视图
      const ps = group.words[targets[i]].protos;
      return !machines.includes(i) ? [] : ps[Math.floor(rand() * ps.length)].slice();
    });
    const no = reason => ({ ok: false, reason });

    /* 每次有效动作记一条：局号、轮号、阶段、行动席、序号、时刻。含私密内容，不进入视图。 */
    function record(seat, action) {
      seq++; log.push({ game: seed, round, phase, seat, seq, t: now, action: Object.assign({}, action) });
      return { ok: true };
    }
    function seal(byClock) {
      phase = 'reveal'; timeUp = byClock; seq++;
      score = C.settle({ order, targets, guesses, finishes });
    }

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

    /* at 为动作发生的逻辑时刻；先补算到该时刻，再判断动作是否有效。 */
    function act(seat, a, at) {
      advanceTo(at);
      if (phase === 'reveal') return no(timeUp ? '时间到，不再接受操作' : '本局已经揭晓');
      if (a.type === 'start') {
        if (phase !== 'preview') return no('已经开画');
        phase = 'count'; return record(seat, a);
      }
      const me = seats[seat];
      if (!me) return no('没有这个席位');
      if (phase !== 'play') return no('还没有开画');
      if (me.locked) return no('已经收笔');
      if (a.type === 'guess') {
        const bad = checkGuess(seat, a.to, a.word);
        if (bad) return no(bad);
        me.guesses[a.to] = a.word; guesses.push({ seat, to: a.to, word: a.word, t: now }); return record(seat, a);
      }
      if (a.type === 'finish') {
        me.locked = true; finishes.push({ seat, t: now }); record(seat, a);
        if (seats.every(s => s.locked)) seal(false);
        return { ok: true };
      }
      if (a.type === 'undo') {
        if (!me.history.length) return no('没有可撤销的步骤');
        me.pieces = me.history.pop(); return record(seat, a);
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
      me.history.push(me.pieces); me.pieces = next; record(seat, a);
      return { ok: true, id };
    }

    /* 机器画者添下一件，画完即收笔。猜词在第 3 轮接入，届时改为猜完且画完才收笔。 */
    function machineStep(seat) {
      if (seats[seat].locked) return;
      const [shape, x, y, size, rot] = plans[seat].shift();
      act(seat, { type: 'add', shape, x, y, size, rot });
      if (!plans[seat].length) act(seat, { type: 'finish' });
    }
    function advanceTo(t) {
      if (!(t > now) || phase === 'preview' || phase === 'reveal') return;
      if (phase === 'count' && t >= 0) { now = 0; phase = 'play'; seq++; }
      while (phase === 'play') {
        const next = Math.min(drawAt, LIMIT);
        if (next > t) break;
        now = next;
        if (now === LIMIT) { seal(true); break; } // 截止时刻本身已不接受任何动作
        drawAt += DRAW_EVERY;
        for (const seat of order) if (machines.includes(seat)) machineStep(seat);
      }
      if (phase !== 'reveal') now = t;
    }
    function view(seat) {
      const open = phase === 'reveal';
      return JSON.parse(JSON.stringify({
        phase, seq, seat, round, order, now, limit: LIMIT, groupName: group.name, words: group.words.map(w => w.name),
        target: seats[seat].target, guesses: seats[seat].guesses, locked: seats[seat].locked,
        canUndo: seats[seat].history.length > 0,
        boards: seats.map(s => ({ pieces: s.pieces, locked: s.locked })),
        bonus: C.firstFinisher(finishes, order), // 谁先收笔是公开信息
        answers: open ? targets : null, score, timeUp
      }));
    }
    return { act, advanceTo, view, checkGuess, log: () => JSON.parse(JSON.stringify(log)), get phase() { return phase; }, get seq() { return seq; }, seed, round, groupIndex: W.GROUPS.indexOf(group) };
  }
  const api = { createGame, rng, LIMIT, COUNTDOWN, DRAW_EVERY };
  root.QH = Object.assign(root.QH || {}, { game: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
