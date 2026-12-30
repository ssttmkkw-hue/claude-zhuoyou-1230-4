/* 裁判：唯一持有完整局面。界面和机器只能拿 view(seat)，揭晓前不含他人词号与暗猜。
   时间单位为逻辑毫秒，开画为 0，倒数为负。裁判自己不读系统时钟，由外部用 advanceTo(t) 推进，
   机器落笔与截止都按应发生的时刻补算，所以结果与外部推进的快慢无关。 */
(function (root) {
  'use strict';
  const S = root.QH && root.QH.shapes || require('./shapes.js');
  const W = root.QH && root.QH.words || require('./words.js');
  const C = root.QH && root.QH.score || require('./score.js');
  const AI = root.QH && root.QH.ai || require('./ai.js');
  const LIMIT = 45000, COUNTDOWN = 3000, DRAW_EVERY = 4000, SCAN_EVERY = 3000, OWN = '自己出的词', STILL = '这一幅不许旋转';

  /* 难度。键是机器从第几秒起看图（存档和链接里的 head）。0 为挑战；24、33 是早先的让时难度，只为旧存档保留。
     lag 为反应慢几秒：看到的是那么久以前的画，最后 6 秒才看清当前的画；draw 为几秒落一笔；styles 为甲乙出手的门槛，越低越急、越容易看走眼。
     参数由模拟定出，见 docs/进度.md 第 12 轮。改动已有的键会让旧存档重放出不同结果，要调就换个新键。 */
  const MOODS = { 0: {}, 24: {}, 33: {}, 12: { lag: 12, draw: 4.5, styles: { 1: { min: 0.5, lead: 0.08 } } }, 21: { lag: 21, draw: 5, styles: { 1: { min: 0.4, lead: 0.03 }, 2: { min: 0.8, lead: 0.3 } } } };
  const HEADS = Object.keys(MOODS).map(Number);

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

  /* opts.pace 为 2 时是慢速局，倒数、限时、机器落笔和看图都同比放大。
     opts.head 为机器让时的秒数：这之前只画不看，之后照常。慢速局同比放大。
     opts.alone 为真时只有一席，用来给同机双人录制一幅画。
     opts.taught 为玩家教过机器的画法，按词号排；它是公开的，随视图交给机器。
     opts.looks 为简笔画法（js/looks.js），也按词号排；早先的局没有，照旧重放。
     opts.kit 为这一幅只许用的几种图元，机器也只挑用得上的画法来画；opts.cap 为每幅最多几件；opts.still 为真时不许旋转；opts.words 为玩家自己写的六个词，没有画法，所以只能用于没有机器的双人局。 */
  function createGame(opts) {
    const SEATS = opts.alone ? [0] : [0, 1, 2], pace = opts.pace || 1;
    const cap = opts.cap || S.MAX_PIECES, limit = LIMIT * pace, countdown = COUNTDOWN * pace, mood = opts.mood || MOODS[opts.head || 0] || {}, drawEvery = (mood.draw ? mood.draw * 1000 : DRAW_EVERY) * pace, lag = (mood.lag || 0) * 1000 * pace, scanEvery = SCAN_EVERY * pace, head = (opts.head || 0) * 1000 * pace;
    const seed = opts.seed >>> 0, rand = rng(seed);
    const group = opts.words ? { name: opts.title || OWN, words: opts.words.map(name => ({ name, protos: [] })) } : W.GROUPS[opts.group === undefined ? Math.floor(rand() * W.GROUPS.length) : opts.group];
    const dealt = shuffled([0, 1, 2, 3, 4, 5], rand).slice(0, 3), targets = opts.targets || dealt; // 指定词号只用于固定局面
    const round = opts.round || 0, order = SEATS.map(i => (i + round) % SEATS.length); // 同刻裁决顺序，每轮轮转
    const machines = opts.alone ? [] : opts.machines || [1, 2];
    let phase = 'preview', seq = 0, now = -countdown, drawAt = drawEvery, scanAt = head || scanEvery, timeUp = false, score = null;
    const guesses = [], finishes = [], log = [];
    const seats = SEATS.map(i => ({ target: targets[i], pieces: [], history: [], frames: [], times: [], nextId: 1, last: null, guesses: {}, locked: false }));
    const plans = SEATS.map(i => { // 仅画者执行用，不进入任何视图
      const ps = group.words[targets[i]].protos.filter(p => !opts.kit || p.every(q => opts.kit.includes(q[0])));
      return !machines.includes(i) || !ps.length ? [] : ps[Math.floor(rand() * ps.length)].slice();
    });
    const no = reason => ({ ok: false, reason });

    /* 每次有效动作记一条：局号、轮号、阶段、行动席、序号、时刻。含私密内容，不进入视图。 */
    function record(seat, action) {
      seq++; log.push({ game: seed, round, phase, seat, seq, t: now, action: Object.assign({}, action) });
      return { ok: true };
    }
    function seal(byClock) {
      phase = 'reveal'; timeUp = byClock; seq++;
      if (!opts.alone) score = C.settle({ order, targets, guesses, finishes });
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
        me.guesses[a.to] = a.word; guesses.push({ seat, to: a.to, word: a.word, t: now, why: a.why }); return record(seat, a);
      }
      if (a.type === 'finish') {
        me.locked = true; finishes.push({ seat, t: now }); record(seat, a);
        if (seats.every(s => s.locked)) seal(false);
        return { ok: true };
      }
      if (a.type === 'undo') {
        if (!me.history.length) return no('没有可撤销的步骤');
        me.pieces = me.history.pop(); me.last = null; me.frames.push(me.pieces); me.times.push(now); return record(seat, a);
      }
      const i = me.pieces.findIndex(p => p.id === a.id), cur = me.pieces[i];
      let next = me.pieces.slice(), id = a.id;
      if (a.type === 'add') {
        if (!S.SHAPES[a.shape]) return no('没有这种图元');
        if (opts.kit && !opts.kit.includes(a.shape)) return no('这一幅只给' + S.kitName(opts.kit));
        if (next.length >= cap) return no('最多放 ' + cap + ' 件，请先删除一件');
        if (![a.x, a.y].every(v => v >= 0 && v <= S.GRID)) return no('要放在画板里');
        if (opts.still && a.rot) return no(STILL);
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
          if (opts.still) return no(STILL);
          if (cur.shape === 'circle') return no('圆转了也一样');
          next[i] = S.clamp(Object.assign({}, cur, { rot: (cur.rot + 45) % (cur.shape === 'line' ? 180 : 360) }));
        } else if (a.type === 'resize') {
          const size = cur.size + Math.sign(a.by) * S.SIZE_STEP;
          if (size < S.MIN_SIZE) return no('已经最小');
          if (size > S.MAX_SIZE) return no('已经最大');
          next[i] = S.clamp(Object.assign({}, cur, { size }));
        } else if (a.type === 'adjust') { // 拖控制点：大小和角度一次改好，只算一步
          if (!(a.size >= S.MIN_SIZE && a.size <= S.MAX_SIZE) || a.size % S.SIZE_STEP || !Number.isInteger(a.rot / 45) || a.rot < 0) return no('不认识的操作');
          const rot = cur.shape === 'circle' ? cur.rot : a.rot % (cur.shape === 'line' ? 180 : 360);
          if (opts.still && rot !== cur.rot) return no(STILL);
          if (a.size === cur.size && rot === cur.rot) return no('大小和角度都没变');
          next[i] = S.clamp(Object.assign({}, cur, { size: a.size, rot }));
        } else return no('不认识的操作');
      }
      if (a.type === 'add') me.nextId++;
      // 连着给同一件调大小、或用键盘细移（fine）算一步：撤销一次就回到调之前，双人回放也只算一帧
      const run = a.type === 'resize' || a.type === 'move' && a.fine ? a.type + id : null, same = run && me.last === run; me.last = run;
      if (same) { me.frames.pop(); me.times.pop(); } else me.history.push(me.pieces);
      me.pieces = next; me.frames.push(next); me.times.push(now); record(seat, a);
      return { ok: true, id };
    }

    /* 机器添下一件。 */
    function machineDraw(seat) {
      if (!plans[seat].length) return;
      const [shape, x, y, size, rot] = plans[seat].shift();
      act(seat, { type: 'add', shape, x, y, size, rot });
    }
    const styleOf = seat => mood.styles && mood.styles[seat] || AI.STYLES[seat] || AI.STYLES[1];
    /* 某席在时刻 t 的画面。 */
    function seenAt(seat, t) { const me = seats[seat]; let i = me.times.length - 1; while (i >= 0 && me.times[i] > t) i--; return i < 0 ? [] : JSON.parse(JSON.stringify(me.frames[i])); }
    /* 机器看图猜词，只交给它本席的视图；反应慢时，视图里的画换成 lag 之前的样子。 */
    function machineScan(seat) {
      const v = view(seat);
      if (lag && now < limit * (1 - AI.LATE_SHARE)) v.boards.forEach((b, i) => { if (i !== seat) b.pieces = seenAt(i, now - lag); });
      for (const g of AI.decide(v, styleOf(seat))) act(seat, { type: 'guess', ...g });
    }
    const machineDone = seat => !seats[seat].locked && !plans[seat].length && Object.keys(seats[seat].guesses).length === 2;
    function advanceTo(t) {
      if (!(t > now) || phase === 'preview' || phase === 'reveal') return;
      if (phase === 'count' && t >= 0) { now = 0; phase = 'play'; seq++; }
      while (phase === 'play') {
        const next = Math.min(drawAt, scanAt, limit);
        if (next > t) break;
        now = next;
        if (now === limit) { seal(true); break; } // 截止时刻本身已不接受任何动作
        const bots = order.filter(seat => machines.includes(seat)); // 同一时刻先都落笔，再都看图，最后收笔
        if (now === drawAt) { drawAt += drawEvery; bots.forEach(machineDraw); }
        if (now === scanAt) { scanAt += scanEvery; bots.forEach(machineScan); }
        for (const seat of bots) if (machineDone(seat)) act(seat, { type: 'finish' });
      }
      if (phase !== 'reveal') now = t;
    }
    function view(seat) {
      const open = phase === 'reveal';
      return JSON.parse(JSON.stringify({
        phase, seq, seat, round, order, now, limit, countdown, head, lag, styles: machines.map(i => ({ seat: i, ...styleOf(i) })), cap, kit: opts.kit || null, still: !!opts.still, taught: opts.taught || null, looks: opts.looks || null, groupName: group.name, words: group.words.map(w => w.name),
        target: seats[seat].target, guesses: seats[seat].guesses, locked: seats[seat].locked,
        canUndo: seats[seat].history.length > 0,
        boards: seats.map(s => ({ pieces: s.pieces, locked: s.locked, guessed: Object.keys(s.guesses).map(Number) })), // 猜过谁是公开的，猜了什么不公开
        bonus: C.firstFinisher(finishes, order), // 谁先收笔是公开信息
        answers: open ? targets : null, score, timeUp,
        reasons: open ? guesses.filter(g => g.why) : null // 机器每次猜词的依据
      }));
    }
    /* 存档：只存真人的有效动作和当前时刻，机器的部分重算即可，分数也由重放得出，不会重复结算。 */
    const save = () => ({ acts: log.filter(l => l.seat === 0).map(l => [l.t, l.action]), t: now });
    /* 每次有效编辑后的画面，按先后排列，供双人回放。 */
    const frames = seat => JSON.parse(JSON.stringify(seats[seat].frames));
    /* 揭晓后才给的作画过程，带每一步的时刻；揭晓前返回 null，机器和别席都拿不到。 */
    const film = seat => phase === 'reveal' ? frames(seat).map((pieces, i) => ({ t: seats[seat].times[i], pieces })) : null;
    return { act, advanceTo, view, checkGuess, save, frames, film, log: () => JSON.parse(JSON.stringify(log)), get phase() { return phase; }, get seq() { return seq; }, seed, round, groupIndex: W.GROUPS.indexOf(group) };
  }
  /* 由存档重建；存档里若有不合法的动作，返回 null。 */
  function restore(opts, saved) {
    const g = createGame(opts);
    for (const [t, action] of saved.acts) if (!g.act(0, action, t).ok) return null;
    g.advanceTo(saved.t);
    return g;
  }
  const api = { createGame, restore, shuffled, rng, MOODS, LIMIT, COUNTDOWN, DRAW_EVERY, SCAN_EVERY, HEADS, OWN };
  root.QH = Object.assign(root.QH || {}, { game: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
