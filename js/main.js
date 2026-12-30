(function () {
  'use strict';
  const { shapes: S, game: G, words: W } = window.QH;
  const app = document.getElementById('app'), live = document.getElementById('live');
  const SEAT = [{ name: '你', mark: '●' }, { name: '甲', mark: '▲' }, { name: '乙', mark: '■' }];
  const DRAW_MS = 4000, HOLD_MS = 700, TICK = 100;
  const params = new URLSearchParams(location.search);
  let stopRound = () => {};

  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const inks = ps => ps.map(p => `<path class="ink${p.shape === 'line' || p.shape === 'arc' ? '' : ' fill'}" d="${S.pathOf(p)}"/>`).join('');
  // 只描述看得见的图元，不提词语
  const describe = ps => ps.length ? ps.length + ' 件图元：' + ps.map(p => S.SHAPES[p.shape].name).join('、') : '还没有落笔';
  const picture = (ps, seat, cls) => `<svg class="${cls || ''} c${seat}" viewBox="-.15 -.15 6.3 6.3" role="img" aria-label="${SEAT[seat].name}的画，${describe(ps)}">${inks(ps)}</svg>`;
  const setHTML = (el, html) => { if (el._html !== html) { el._html = html; el.innerHTML = html; } };
  const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
  const say = t => { live.textContent = t; };

  function page(html) { stopRound(); stopRound = () => {}; app.innerHTML = html; app.firstElementChild.scrollTop = 0; }

  function home() {
    const demo = [['rect', 2.6, 4.2, 4, 0], ['tri', 2.6, 1.8, 4, 0], ['circle', 5, 1, 1, 0]].map(([shape, x, y, size, rot]) => ({ shape, x, y, size, rot }));
    page(`<section class="page"><h1>抢画快猜</h1>
      <svg class="hero c0" viewBox="0 0 6 6" aria-hidden="true">${inks(demo)}</svg>
      <ol class="rules"><li>从六个词里领一个，用圆、线、三角、矩形和弧拼出来。</li><li>甲和乙也在画。随时点开他们的画，猜是哪个词。</li><li>每幅画只能猜一次，每个编号只能用一次。画好就长按收笔。</li></ol>
      <div class="foot"><p class="note">目前是练习局：甲乙只画不猜，不限时，不计分。</p><button class="main" id="go">开始练习</button></div></section>`);
    document.getElementById('go').onclick = () => {
      const s = params.get('seed'), g = params.get('group');
      deal(s !== null && /^\d+$/.test(s) ? +s : newSeed(), g !== null && W.GROUPS[g] ? +g : undefined);
    };
  }

  function deal(seed, group) {
    const game = G.createGame({ seed, group }), v = game.view(0);
    page(`<section class="page"><h2>这一轮：${esc(v.groupName)}</h2><p>你要画的是 <b class="c0">${v.target + 1} ${esc(v.words[v.target])}</b>，别人不知道。</p>
      <ol class="words">${v.words.map((w, i) => `<li class="word${i === v.target ? ' mine' : ''}"><b>${i + 1}</b>${esc(w)}${i === v.target ? '<small>你画</small>' : ''}</li>`).join('')}</ol>
      <p class="note">甲和乙各领了另外两个词。先记一记，猜的时候还能再看。</p>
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
      <div class="top"><button id="quit" aria-label="退出本局">退出</button><div class="goal"><small>你画</small>${v0.target + 1} ${esc(v0.words[v0.target])}</div><button class="finish" id="finish" aria-label="长按收笔" aria-describedby="hint"><i></i>长按收笔</button></div>
      <div class="rivals">${[1, 2].map(s => `<button class="rival c${s}" data-seat="${s}"></button>`).join('')}</div>
      <p class="hint" id="hint"></p>
      <div class="boardbox"><svg class="board" id="board" viewBox="-.1 -.1 6.2 6.2" tabindex="0" role="application"><path class="grid" d="${grid}"/><rect class="cursor" width="1" height="1"/><g id="ink"></g><g id="mark"></g></svg></div>
      <div class="tools" role="group" aria-label="图元">${S.SHAPE_IDS.map(s => `<button data-tool="${s}" aria-pressed="false">${icon(s)}${S.SHAPES[s].name}</button>`).join('')}<button data-do="undo">撤销</button></div>
      <div class="tools" role="group" aria-label="修改选中的图元"><button data-tool="move" aria-pressed="false">移动</button><button data-do="rotate">旋转</button><button data-do="smaller">缩小</button><button data-do="bigger">放大</button><button data-do="remove">删除</button><button data-do="cancel">取消</button></div>
      </section><dialog id="sheet" aria-labelledby="sheet-title"></dialog>`);
    const $ = s => app.querySelector(s);
    const board = $('#board'), ink = $('#ink'), mark = $('#mark'), hint = $('#hint'), sheet = $('#sheet'), finish = $('#finish');
    let tool = null, sel = null, drag = null, warn = '', warnTimer = 0, over = false;
    const cursor = { x: 2, y: 2 };

    const me = v => v.boards[0].pieces;
    function hintText() {
      if (warn) return warn;
      if (tool === 'move') return '点一格，把选中的图元移过去';
      if (tool) return `点一格放下${S.SHAPES[tool].name}，再点一次工具可取消`;
      if (sel !== null) return '已选中，可拖动或用下排按钮修改';
      return me(game.view(0)).length ? '选图元继续画，或点画里的图元来修改' : '先选一个图元，再点格子';
    }
    function complain(t) { warn = t; clearTimeout(warnTimer); warnTimer = setTimeout(() => { warn = ''; render(); }, 2200); render(); }

    function render() {
      if (over) return;
      const v = game.view(0), ps = me(v);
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
        setHTML(b, picture(bd.pieces, seat) + `<span><span class="who">${SEAT[seat].mark} ${SEAT[seat].name}</span><span class="st">${st}</span></span>`);
      });
      renderSheet(v);
    }

    function run(a) {
      const r = game.act(0, a);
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
      if (!e.isPrimary || e.button || drag) return;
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
      if (d.at) game.act(0, { type: 'move', id: d.p.id, ...d.at });
      else if (inside(q) && !d.moved) return tapAt(q.x, q.y);
      else if (inside(q) && tool) return tapAt(q.x, q.y); // 放置以抬手处为准，滑出画板则不放
      render();
    });
    const dropDrag = () => { if (drag) { drag = null; render(); } };
    board.addEventListener('pointercancel', dropDrag);
    board.addEventListener('lostpointercapture', dropDrag);
    board.addEventListener('contextmenu', e => e.preventDefault());
    board.addEventListener('keydown', e => {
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
      guessing = seat; pick = null;
      const v = game.view(0);
      sheet.innerHTML = `<div class="sheet"><header><h2 id="sheet-title" class="c${seat}">${SEAT[seat].mark} ${SEAT[seat].name}画的是什么？</h2><button data-close>返回</button></header>
        <div class="bigbox" style="display:grid"></div>
        <div class="picks">${v.words.map((w, i) => `<button class="pick" data-word="${i}"><b>${i + 1}</b>${esc(w)}<small></small></button>`).join('')}</div>
        <button class="main" data-submit></button></div>`;
      sheet.querySelector('[data-close]').onclick = () => sheet.close();
      sheet.querySelectorAll('[data-word]').forEach(b => {
        b.onclick = () => { if (b.getAttribute('aria-disabled') === 'true') return; const w = +b.dataset.word; pick = pick === w ? null : w; render(); };
      });
      sheet.querySelector('[data-submit]').onclick = () => {
        if (pick === null || guessing === null) return;
        const r = game.act(0, { type: 'guess', to: guessing, word: pick });
        if (r.ok) say(`已猜${SEAT[guessing].name}画的是 ${pick + 1} ${v.words[pick]}`); else complain(r.reason);
        sheet.close();
      };
      render(); sheet.showModal();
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
      sub.disabled = done || pick === null;
      const label = done ? `已猜 ${v.guesses[guessing] + 1}，不能更改` : pick === null ? '先选一个词' : `确定猜 ${pick + 1} ${v.words[pick]}`;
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
    const onHide = () => { if (document.hidden) { holdStop(false); dropDrag(); } };
    document.addEventListener('visibilitychange', onHide);

    let quitArmed = 0;
    $('#quit').onclick = () => {
      if (Date.now() < quitArmed || !me(game.view(0)).length) return home();
      quitArmed = Date.now() + 2200; complain('再点一次“退出”，放弃这幅画');
    };

    function end() {
      if (over || !game.act(0, { type: 'finish' }).ok || !game.reveal().ok) return;
      over = true; result(game);
    }

    /* 练习用节拍：只累计前台时间。正式逻辑钟在第 2 轮实现。 */
    let last = performance.now(), acc = 0;
    const timer = setInterval(() => {
      const now = performance.now(), dt = Math.min(now - last, 250); last = now;
      if (document.hidden) return;
      acc += dt;
      while (acc >= DRAW_MS) { acc -= DRAW_MS; game.drawStep(1); game.drawStep(2); render(); }
    }, TICK);
    stopRound = () => { over = true; clearInterval(timer); clearTimeout(holdTimer); clearTimeout(warnTimer); document.removeEventListener('visibilitychange', onHide); };
    render();
  }

  function result(game) {
    const v = game.view(0), hit = [1, 2].filter(s => v.guesses[s] === v.answers[s]).length;
    const line = s => {
      if (s === 0) return '甲乙要到后续版本才会猜你的画';
      const g = v.guesses[s];
      return g === undefined ? '— 你没有猜' : g === v.answers[s] ? '✓ 你猜中了' : `✗ 你猜的是 ${g + 1} ${esc(v.words[g])}`;
    };
    page(`<section class="page"><h2 tabindex="-1">${hit === 2 ? '两幅都猜中了' : hit ? '猜中一幅' : '这次没有猜中'}</h2>
      <div class="results">${[1, 2, 0].map(s => `<article class="result c${s}">${picture(v.boards[s].pieces, s)}<div>${SEAT[s].mark} ${SEAT[s].name}画的是<strong>${v.answers[s] + 1} ${esc(v.words[v.answers[s]])}</strong><p>${line(s)}</p></div></article>`).join('')}</div>
      <div class="foot"><button class="main" id="next">换一组词</button><button id="again">同一题再画一次</button></div></section>`);
    app.querySelector('h2').focus({ preventScroll: true });
    document.getElementById('next').onclick = () => deal(newSeed(), (game.groupIndex + 1) % W.GROUPS.length);
    document.getElementById('again').onclick = () => deal(game.seed, game.groupIndex);
  }

  home();
})();
