(function () {
  'use strict';
  const { shapes: S, game: G, words: W, clock: K, ai: A } = window.QH;
  const app = document.getElementById('app'), live = document.getElementById('live');
  const SEAT = [{ name: '你', mark: '●' }, { name: '甲', mark: '▲' }, { name: '乙', mark: '■' }];
  const HOLD_MS = 700, TICK = 100;
  const params = new URLSearchParams(location.search);
  let stopRound = () => {};

  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const inks = ps => ps.map(p => `<path class="ink${p.shape === 'line' || p.shape === 'arc' ? '' : ' fill'}" d="${S.pathOf(p)}"/>`).join('');
  // 只描述看得见的图元，不提词语
  const describe = ps => ps.length ? ps.length + ' 件图元：' + ps.map(p => S.SHAPES[p.shape].name).join('、') : '还没有落笔';
  const picture = (ps, seat, cls) => `<svg class="${cls || ''} c${seat}" viewBox="-.15 -.15 6.3 6.3" role="img" aria-label="${SEAT[seat].name}的画，${describe(ps)}">${inks(ps)}</svg>`;
  const setHTML = (el, html) => { if (el._html !== html) { el._html = html; el.innerHTML = html; } };
  const signed = n => n > 0 ? '+' + n : n < 0 ? '−' + -n : '0';
  const secs = ms => (Math.floor(ms / 100) / 10).toFixed(1);
  const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
  const say = t => { live.textContent = t; };

  function page(html) { stopRound(); stopRound = () => {}; app.innerHTML = html; app.firstElementChild.scrollTop = 0; }

  function home() {
    const demo = [['rect', 2.6, 4.2, 4, 0], ['tri', 2.6, 1.8, 4, 0], ['circle', 5, 1, 1, 0]].map(([shape, x, y, size, rot]) => ({ shape, x, y, size, rot }));
    page(`<section class="page"><h1>抢画快猜</h1>
      <svg class="hero c0" viewBox="0 0 6 6" aria-hidden="true">${inks(demo)}</svg>
      <ol class="rules"><li>领一个词，45 秒内用图元拼出来。甲和乙同时在画。</li><li>随时点开他们的画来猜。每幅先猜中得 2 分，后猜中得 1 分，没发出的分由画者扣。</li><li>甲急，有六成像就猜；乙稳，要七成半。最后 6 秒两人都会猜最像的。</li><li>最先收笔且画被猜中，加 1 分；独自错得最多，反扣 1 分。</li></ol>
      <div class="foot"><p class="note">目前每次玩一轮。甲乙只看得见画上的图元，和你一样要靠猜。</p><button class="main" id="go">开始</button></div></section>`);
    document.getElementById('go').onclick = () => {
      const s = params.get('seed'), g = params.get('group');
      deal(s !== null && /^\d+$/.test(s) ? +s : newSeed(), g !== null && W.GROUPS[g] ? +g : undefined);
    };
  }

  function deal(seed, group, round = 0) {
    const game = G.createGame({ seed, group, round }), v = game.view(0);
    page(`<section class="page"><h2>这一轮：${esc(v.groupName)}</h2><p>你要画的是 <b class="c0">${v.target + 1} ${esc(v.words[v.target])}</b>，别人不知道。</p>
      <ol class="words">${v.words.map((w, i) => `<li class="word${i === v.target ? ' mine' : ''}"><b>${i + 1}</b>${esc(w)}${i === v.target ? '<small>你画</small>' : ''}</li>`).join('')}</ol>
      <p class="note">甲和乙各领了另外两个词。点开画后倒数 3 秒，然后走 45 秒。</p>
      <div class="foot"><button class="main" id="draw">开画</button></div></section>`);
    document.getElementById('draw').onclick = () => { if (game.act(0, { type: 'start' }).ok) play(game); };
  }

  function play(game) {
    const icon = shape => {
      const p = S.clamp({ shape, x: 3, y: 3, size: 5, rot: shape === 'line' ? 135 : 0 });
      return `<svg viewBox="-.3 -.3 6.6 6.6" aria-hidden="true"><path class="ink" style="stroke-width:.55" d="${S.pathOf(p)}"/></svg>`;
    };
    const grid = Array.from({ length: 7 }, (_, i) => `M${i} 0V6M0 ${i}H6`).join('');
    const v0 = game.view(0);
    page(`<section class="play">
      <div class="top"><button id="quit" aria-label="退出本局">退出</button><div class="goal"><small>你画</small>${v0.target + 1} ${esc(v0.words[v0.target])}</div><div class="time" role="timer" aria-label="剩余秒数"></div><button class="finish" id="finish" aria-label="长按收笔" aria-describedby="hint"><i></i>长按收笔</button></div>
      <div class="rivals">${[1, 2].map(s => `<button class="rival c${s}" data-seat="${s}"></button>`).join('')}</div>
      <p class="hint" id="hint"></p>
      <div class="boardbox"><svg class="board" id="board" viewBox="-.1 -.1 6.2 6.2" tabindex="0" role="application"><path class="grid" d="${grid}"/><rect class="cursor" width="1" height="1"/><g id="ink"></g><g id="mark"></g><text id="count" x="3" y="3.05" aria-hidden="true"></text></svg></div>
      <div class="tools" role="group" aria-label="图元">${S.SHAPE_IDS.map(s => `<button data-tool="${s}" aria-pressed="false">${icon(s)}${S.SHAPES[s].name}</button>`).join('')}<button data-do="undo">撤销</button></div>
      <div class="tools" role="group" aria-label="修改选中的图元"><button data-tool="move" aria-pressed="false">移动</button><button data-do="rotate">旋转</button><button data-do="smaller">缩小</button><button data-do="bigger">放大</button><button data-do="remove">删除</button><button data-do="cancel">取消</button></div>
      <div class="wait" id="wait" hidden><p>已收笔，不能再画或再猜。</p><button class="main" id="skip">直接看结果</button></div>
      </section><dialog id="sheet" aria-labelledby="sheet-title"></dialog>
      <dialog id="pause" aria-labelledby="pause-title"><div class="pausebox"><h2 id="pause-title">已暂停</h2><p>你离开了页面，三个人的时间都停住了。</p><button class="main" id="resume">继续</button><button id="leave">退出本局</button></div></dialog>`);
    const $ = s => app.querySelector(s);
    const board = $('#board'), ink = $('#ink'), mark = $('#mark'), hint = $('#hint'), sheet = $('#sheet'), finish = $('#finish');
    let tool = null, sel = null, drag = null, warn = '', warnTimer = 0, over = false, locked = false, drawn = -1, called = false;
    const pauseBox = $('#pause');
    const clock = K.createClock(() => performance.now(), -G.COUNTDOWN);
    const act = a => game.act(0, a, clock.read());
    const cursor = { x: 2, y: 2 };

    const me = v => v.boards[0].pieces;
    function hintText() {
      if (warn) return warn;
      if (locked) return '等甲和乙画完、猜完，或等时间到';
      if (game.phase === 'count') return '准备开画';
      if (tool === 'move') return '点一格，把选中的图元移过去';
      if (tool) return `点一格放下${S.SHAPES[tool].name}，再点一次工具可取消`;
      if (sel !== null) return '已选中，可拖动或用下排按钮修改';
      return me(game.view(0)).length ? '选图元继续画，或点画里的图元来修改' : '先选一个图元，再点格子';
    }
    function complain(t) { warn = t; clearTimeout(warnTimer); warnTimer = setTimeout(() => { warn = ''; render(); }, 2200); render(); }

    function render() {
      if (over) return;
      const v = game.view(0), ps = me(v); drawn = v.seq;
      if (sel !== null && !ps.some(p => p.id === sel)) { sel = null; if (tool === 'move') tool = null; }
      const shown = drag && drag.at ? ps.map(p => p.id === sel ? S.clamp({ ...p, ...drag.at }) : p) : ps;
      setHTML(ink, inks(shown));
      const s = shown.find(p => p.id === sel);
      if (s) { const b = S.bbox(s), m = .14; setHTML(mark, `<rect class="sel" x="${b.x0 - m}" y="${b.y0 - m}" width="${b.x1 - b.x0 + 2 * m}" height="${b.y1 - b.y0 + 2 * m}" rx=".1"/>`); } else setHTML(mark, '');
      $('.cursor').setAttribute('x', cursor.x); $('.cursor').setAttribute('y', cursor.y);
      const text = hintText(); if (hint.textContent !== text) hint.textContent = text;
      hint.classList.toggle('bad', !!warn);
      board.setAttribute('aria-label', `你的画板，${describe(ps)}。光标在第 ${cursor.y + 1} 行第 ${cursor.x + 1} 列。方向键移动，回车放置或选中`);
      app.querySelectorAll('[data-tool]').forEach(b => { b.setAttribute('aria-pressed', b.dataset.tool === tool); });
      const off = { undo: !v.canUndo, cancel: sel === null && !tool };
      app.querySelectorAll('[data-do]').forEach(b => b.setAttribute('aria-disabled', b.dataset.do in off ? off[b.dataset.do] : sel === null));
      $('[data-tool=move]').setAttribute('aria-disabled', sel === null);
      app.querySelectorAll('.rival').forEach(b => {
        const seat = +b.dataset.seat, bd = v.boards[seat], g = v.guesses[seat];
        const st = g === undefined ? '点开猜' : `已猜 ${g + 1}`;
        setHTML(b, picture(bd.pieces, seat) + `<span><span class="who">${SEAT[seat].mark} ${SEAT[seat].name}</span><span class="st">${st}</span>${bd.locked ? `<span class="st">${v.bonus === seat ? '先收笔' : '已收笔'}</span>` : ''}</span>`);
      });
      renderSheet(v);
    }

    function run(a) {
      const r = act(a);
      if (!r.ok) { complain(r.reason); return r; }
      warn = ''; return r;
    }
    function tapAt(x, y) { // 坐标为格
      const cx = Math.min(5, Math.max(0, Math.floor(x))) + .5, cy = Math.min(5, Math.max(0, Math.floor(y))) + .5;
      if (tool === 'move') { if (run({ type: 'move', id: sel, x: cx, y: cy }).ok) tool = null; }
      else if (tool) { const r = run({ type: 'add', shape: tool, x: cx, y: cy }); if (r.ok) { sel = r.id; tool = null; } }
      else {
        const list = S.hits(me(game.view(0)), x, y, .5).map(p => p.id);
        // 叠放时反复点同一处，会轮流选中下面的图元
        sel = list.length ? list[(list.indexOf(sel) + 1) % list.length] : null;
      }
      render();
    }
    function toGrid(e) {
      const r = board.getBoundingClientRect(), k = 6.2 / r.width;
      return { x: (e.clientX - r.left) * k - .1, y: (e.clientY - r.top) * k - .1 };
    }
    const inside = q => q.x >= -.1 && q.x <= 6.1 && q.y >= -.1 && q.y <= 6.1;

    board.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button || drag || locked) return;
      const q = toGrid(e);
      const p = !tool && sel !== null && S.hits(me(game.view(0)), q.x, q.y, .5).find(h => h.id === sel);
      drag = { pid: e.pointerId, q, sx: e.clientX, sy: e.clientY, p: p || null, at: null, moved: false };
      board.setPointerCapture(e.pointerId);
    });
    board.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.pid) return;
      if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 10) drag.moved = true;
      if (!drag.moved || !drag.p) return;
      const q = toGrid(e), snap = v => Math.min(6, Math.max(0, Math.round(v * 2) / 2));
      drag.at = inside(q) ? { x: snap(drag.p.x + q.x - drag.q.x), y: snap(drag.p.y + q.y - drag.q.y) } : null; // 拖出画板即取消
      render();
    });
    board.addEventListener('pointerup', e => {
      if (!drag || e.pointerId !== drag.pid) return;
      const d = drag, q = toGrid(e); drag = null;
      if (d.at) act({ type: 'move', id: d.p.id, ...d.at });
      else if (inside(q) && !d.moved) return tapAt(q.x, q.y);
      else if (inside(q) && tool) return tapAt(q.x, q.y); // 放置以抬手处为准，滑出画板则不放
      render();
    });
    const dropDrag = () => { if (drag) { drag = null; render(); } };
    board.addEventListener('pointercancel', dropDrag);
    board.addEventListener('lostpointercapture', dropDrag);
    board.addEventListener('contextmenu', e => e.preventDefault());
    board.addEventListener('keydown', e => {
      if (locked) return;
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (d) { cursor.x = Math.min(5, Math.max(0, cursor.x + d[0])); cursor.y = Math.min(5, Math.max(0, cursor.y + d[1])); }
      else if (e.key === 'Enter' || e.key === ' ') { if (!e.repeat) tapAt(cursor.x + .5, cursor.y + .5); }
      else if (e.key === 'Delete' || e.key === 'Backspace') { if (sel !== null) command('remove'); }
      else if (e.key === 'Escape') command('cancel');
      else return;
      e.preventDefault(); render();
    });

    function command(name) {
      if (name === 'cancel') { if (tool) tool = null; else sel = null; warn = ''; }
      else if (name === 'undo') run({ type: 'undo' });
      else if (sel === null) return complain('请先点选画里的一件图元');
      else if (name === 'rotate') run({ type: 'rotate', id: sel });
      else if (name === 'smaller') run({ type: 'resize', id: sel, by: -1 });
      else if (name === 'bigger') run({ type: 'resize', id: sel, by: 1 });
      else if (name === 'remove') run({ type: 'remove', id: sel });
      render();
    }
    app.querySelectorAll('[data-do]').forEach(b => { b.onclick = () => command(b.dataset.do); });
    app.querySelectorAll('[data-tool]').forEach(b => {
      b.onclick = () => {
        const t = b.dataset.tool;
        if (t === 'move' && sel === null) return complain('请先点选画里的一件图元');
        tool = tool === t ? null : t; warn = '';
        if (tool && tool !== 'move') sel = null;
        render();
      };
    });

    /* 猜词面板：选词与提交分两步；面板打开时画面继续更新。 */
    let guessing = null, pick = null;
    function openSheet(seat) {
      if (locked) return complain('已经收笔，不能再猜');
      guessing = seat; pick = null;
      const v = game.view(0);
      sheet.innerHTML = `<div class="sheet"><header><h2 id="sheet-title" class="c${seat}">${SEAT[seat].mark} ${SEAT[seat].name}画的是什么？</h2><span class="time"></span><button data-close>返回</button></header>
        <div class="bigbox" style="display:grid"></div>
        <div class="picks">${v.words.map((w, i) => `<button class="pick" data-word="${i}"><b>${i + 1}</b>${esc(w)}<small></small></button>`).join('')}</div>
        <button class="main" data-submit></button></div>`;
      sheet.querySelector('[data-close]').onclick = () => sheet.close();
      sheet.querySelectorAll('[data-word]').forEach(b => {
        b.onclick = () => { if (b.getAttribute('aria-disabled') === 'true') return; const w = +b.dataset.word; pick = pick === w ? null : w; render(); };
      });
      sheet.querySelector('[data-submit]').onclick = () => {
        if (pick === null || guessing === null) return;
        const r = act({ type: 'guess', to: guessing, word: pick });
        if (r.ok) say(`已猜${SEAT[guessing].name}画的是 ${pick + 1} ${v.words[pick]}`); else complain(r.reason);
        sheet.close();
      };
      render(); showTime(); sheet.showModal();
    }
    function renderSheet(v) {
      if (guessing === null) return;
      setHTML(sheet.querySelector('.bigbox'), picture(v.boards[guessing].pieces, guessing, 'big'));
      const done = v.guesses[guessing] !== undefined;
      sheet.querySelectorAll('[data-word]').forEach(b => {
        const w = +b.dataset.word, used = Object.keys(v.guesses).find(k => v.guesses[k] === w);
        const why = w === v.target ? '你在画' : used !== undefined ? '猜' + SEAT[used].name : '';
        b.setAttribute('aria-disabled', !!game.checkGuess(0, guessing, w));
        b.setAttribute('aria-pressed', pick === w);
        const s = b.querySelector('small'); if (s.textContent !== why) s.textContent = why;
      });
      const sub = sheet.querySelector('[data-submit]');
      const early = v.phase === 'count';
      sub.disabled = early || done || pick === null;
      const label = early ? '倒数结束后才能猜' : done ? `已猜 ${v.guesses[guessing] + 1}，不能更改` : pick === null ? '先选一个词' : `确定猜 ${pick + 1} ${v.words[pick]}`;
      if (sub.textContent !== label) sub.textContent = label;
    }
    sheet.addEventListener('close', () => { const s = guessing; guessing = null; pick = null; render(); if (s !== null && !over) $(`.rival[data-seat="${s}"]`).focus({ preventScroll: true }); });
    let downOnBackdrop = false;
    sheet.addEventListener('pointerdown', e => { downOnBackdrop = e.target === sheet; });
    sheet.addEventListener('click', e => { if (e.target === sheet && downOnBackdrop) sheet.close(); });
    app.querySelectorAll('.rival').forEach(b => { b.onclick = () => openSheet(+b.dataset.seat); });

    /* 收笔：按满 0.7 秒生效，中途松开或移出即取消。键盘按住回车或空格同理。 */
    let holdTimer = 0;
    const holdStart = () => { if (holdTimer || over) return; finish.classList.add('hold'); holdTimer = setTimeout(() => { holdTimer = 0; end(); }, HOLD_MS); };
    const holdStop = tell => { if (!holdTimer) return; clearTimeout(holdTimer); holdTimer = 0; finish.classList.remove('hold'); if (tell) complain('要按住不放，才会收笔'); };
    finish.addEventListener('pointerdown', e => { if (e.isPrimary && !e.button) { finish.setPointerCapture(e.pointerId); holdStart(); } });
    finish.addEventListener('pointermove', e => { const r = finish.getBoundingClientRect(); if (e.clientX < r.left - 8 || e.clientX > r.right + 8 || e.clientY < r.top - 8 || e.clientY > r.bottom + 8) holdStop(false); });
    finish.addEventListener('pointerup', () => holdStop(true));
    finish.addEventListener('pointercancel', () => holdStop(false));
    finish.addEventListener('contextmenu', e => e.preventDefault());
    finish.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) holdStart(); } });
    finish.addEventListener('keyup', () => holdStop(true));
    finish.addEventListener('blur', () => holdStop(false));
    /* 切后台：先补算到离开的一刻再停表，回来时遮屏，点继续才走。 */
    const onHide = () => {
      if (!document.hidden || over) return;
      holdStop(false); dropDrag(); sync();
      if (over) return;
      clock.pause(); if (!pauseBox.open) pauseBox.showModal();
    };
    pauseBox.addEventListener('close', () => { if (!over) { clock.resume(); if (document.hidden) onHide(); } });
    $('#resume').onclick = () => pauseBox.close();
    $('#leave').onclick = home;
    document.addEventListener('visibilitychange', onHide);

    let quitArmed = 0;
    $('#quit').onclick = () => {
      if (Date.now() < quitArmed || !me(game.view(0)).length) return home();
      quitArmed = Date.now() + 2200; complain('再点一次“退出”，放弃这幅画');
    };

    function end() {
      if (over) return;
      const r = act({ type: 'finish' });
      if (!r.ok) { finish.classList.remove('hold'); complain(r.reason); return sync(); }
      if (game.phase !== 'reveal') {
        locked = true; tool = sel = null; warn = '';
        app.querySelectorAll('.tools').forEach(t => { t.hidden = true; });
        $('#wait').hidden = false; finish.classList.remove('hold'); finish.disabled = true; finish.lastChild.textContent = '已收笔';
        $('#skip').focus({ preventScroll: true }); render();
      }
      sync();
    }
    // 本人已锁定，后面没有可做的决定，直接把裁判推进到截止即可
    $('#skip').onclick = () => { game.advanceTo(G.LIMIT); sync(); };

    function showTime() {
      const t = clock.read(), left = Math.ceil((G.LIMIT - Math.max(t, 0)) / 1000);
      app.querySelectorAll('.time').forEach(e => { if (e.textContent !== String(left)) e.textContent = left; e.classList.toggle('late', left <= 10); });
      const n = t < 0 ? String(Math.ceil(-t / 1000)) : '';
      if ($('#count').textContent !== n) $('#count').textContent = n;
      if (left <= 10 && !called) { called = true; say('还剩 10 秒'); }
    }
    function sync() {
      if (over) return;
      game.advanceTo(clock.read());
      if (game.phase === 'reveal') { over = true; return result(game); }
      if (game.seq !== drawn) render();
      showTime();
    }
    const timer = setInterval(sync, TICK);
    stopRound = () => { over = true; clearInterval(timer); clearTimeout(holdTimer); clearTimeout(warnTimer); document.removeEventListener('visibilitychange', onHide); };
    render(); sync(); onHide();
  }

  /* 流水的文字说明。self 为该席，v 为揭晓后的视图。 */
  function reason(it, self, v) {
    const whose = self === 0 ? '你' : SEAT[self].name, to = it.to === undefined ? '' : SEAT[it.to].name;
    if (it.kind === 'none') return `没有猜${to}`;
    if (it.kind === 'hit') return `${secs(it.t)} 秒猜中${to}，第 ${it.rank} 个`;
    if (it.kind === 'miss') return `${secs(it.t)} 秒猜${to}，猜成 ${it.word + 1} ${esc(v.words[it.word])}`;
    if (it.kind === 'left') return ['没人猜中' + whose + '的画', '只有一人猜中' + whose + '的画', '两人都猜中' + whose + '的画'][it.caught];
    return `${secs(it.t)} 秒最先收笔` + { paid: '', unseen: '，但画没人猜中', worst: '，但独自错得最多' }[it.why];
  }
  const pct = x => Math.round(x * 100) + '%';
  /* 机器猜词的依据：当时看到的画、两个最像的词、是否够门槛，以及机器认识的画法。 */
  function explain(v, seat) {
    const box = document.getElementById('why'), whose = seat ? SEAT[seat].name : '你', answer = v.answers[seat], ps = v.boards[seat].pieces;
    const word = w => `${w + 1} ${esc(v.words[w])}`;
    const cards = [1, 2].filter(s => s !== seat).map(s => {
      const g = v.reasons.find(r => r.seat === s && r.to === seat), st = A.STYLES[s], head = `<h3 class="c${s}">${SEAT[s].mark} ${SEAT[s].name}`;
      if (!g) return `<article class="because">${head}没有猜</h3><p>${ps.length ? '收盘前没等到能猜的时机。' : '画板是空的，没有可看的图元。'}</p></article>`;
      const { top, next, sure, pieces } = g.why, need = `要够 ${pct(st.min)}，还要领先 ${Math.round(st.lead * 100)} 个百分点`;
      return `<article class="because">${head}猜 ${word(g.word)}，${g.word === answer ? '猜中' : '猜错'}</h3>
        <div class="seen">${picture(pieces, seat)}<div><p>${secs(g.t)} 秒看到 ${pieces.length} 件图元</p><p><b>${esc(v.words[top.word])} ${pct(top.score)}</b>${next ? `，其次${esc(v.words[next.word])} ${pct(next.score)}` : ''}</p><p>图元像 ${pct(top.shape)}，位置关系像 ${pct(top.rel)}</p></div></div>
        <p class="note">${sure ? `${SEAT[s].name}${need}，这时已经够了。` : `没到${SEAT[s].name}的门槛（${need}），但已是最后 6 秒，就猜最像的。`}</p></article>`;
    }).join('');
    const end = ps.length ? A.rank(v.groupName, ps) : null, own = end && end.find(r => r.word === answer);
    const verdict = !end ? '' : end[0].word === answer ? `画到最后，它最像${esc(v.words[answer])}，${pct(own.score)}。` : `画到最后，它像${esc(v.words[end[0].word])} ${pct(end[0].score)}，像${esc(v.words[answer])} ${pct(own.score)}。`;
    const protos = W.GROUPS.find(g => g.name === v.groupName).words[answer].protos;
    box.innerHTML = `<div class="sheet"><header><h2 id="why-title">机器怎么看${whose}的画</h2><button data-close>返回</button></header>${cards}
      <h3>机器认识的${esc(v.words[answer])}</h3><p>${verdict}机器只数图元、看上下、对正和重叠，不看大小、角度和左右朝向。</p>
      <div class="two">${protos.map((p, i) => `<svg class="proto" viewBox="-.15 -.15 6.3 6.3" role="img" aria-label="第 ${i + 1} 种画法，${describe(A.toPieces(p))}">${inks(A.toPieces(p))}</svg>`).join('')}</div></div>`;
    box.querySelector('[data-close]').onclick = () => box.close();
    box.onclick = e => { if (e.target === box) box.close(); };
    box.showModal(); box.scrollTop = 0;
  }
  function result(game) {
    const v = game.view(0), total = s => v.score.seats[s].total;
    page(`<section class="page"><h2 tabindex="-1">${v.timeUp ? '时间到' : '都收笔了'}，你这轮 ${signed(total(0))} 分</h2>
      <div class="results">${[0, 1, 2].map(s => `<article class="result c${s}">${picture(v.boards[s].pieces, s)}<div>${SEAT[s].mark} ${SEAT[s].name}画的是<strong>${v.answers[s] + 1} ${esc(v.words[v.answers[s]])}</strong></div><b class="total" aria-label="合计 ${signed(total(s))} 分">${signed(total(s))}</b>
        <ul class="ledger">${v.score.seats[s].items.map(i => `<li><span>${reason(i, s, v)}</span><b>${signed(i.delta)}</b></li>`).join('')}</ul><button class="why" data-why="${s}">机器怎么看${s ? SEAT[s].name : '你'}的画</button></article>`).join('')}</div>
      <p class="note">同一时刻的动作，本轮按${v.order.map(s => SEAT[s].name).join('、')}的顺序裁决。</p>
      <div class="foot"><button class="main" id="next">换一组词</button><button id="again">同一题再画一次</button></div></section><dialog id="why" aria-labelledby="why-title"></dialog>`);
    app.querySelector('h2').focus({ preventScroll: true });
    const shownAt = performance.now(); // 截止时手指可能还在点工具，先忽略片刻，免得误触翻页
    const guard = f => () => { if (performance.now() - shownAt > 500) f(); };
    app.querySelectorAll('[data-why]').forEach(b => { b.onclick = guard(() => explain(v, +b.dataset.why)); });
    document.getElementById('next').onclick = guard(() => deal(newSeed(), (game.groupIndex + 1) % W.GROUPS.length, game.round + 1));
    document.getElementById('again').onclick = guard(() => deal(game.seed, game.groupIndex, game.round));
  }

  home();
})();
