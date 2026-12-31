(function () {
  'use strict';
  const { shapes: S, words: W, alike: J, clock: K, ai: A, match: M, game: G, guide: U, recap: R, film: F, poster: I, sound: Z, teach: T, diary: Y, album: B, riddle: Q, backup: P, looks: L, spark: H, dash: X, golf: O, morph: V, stroke: D, pact: E, crowd: C, tale: N, table: TB, wall: WL, qr: QR, scan: SC, keep: KP, facing: FF } = window.QH;
  const app = document.getElementById('app'), live = document.getElementById('live');
  const SEAT = [{ name: '你', mark: '●' }, { name: '甲', mark: '▲' }, { name: '乙', mark: '■' }];
  const PLAYERS = [{ name: '玩家一', mark: '●' }, { name: '玩家二', mark: '▲' }]; // 同机双人
  const MARKS = ['●', '▲', '■', '◆', '★', '✚']; // 聚会局的席位，颜色另配符号
  const peopleOf = m => m.mode === 'party' ? m.names.map((name, i) => ({ name, mark: MARKS[i] })) : m.mode === 'duo' ? PLAYERS.map((p, i) => ({ ...p, name: m.names ? m.names[i] : p.name })) : SEAT;
  const HOLD_MS = 700, PICK_MS = 500, TICK = 100;
  const LEVELS = [{ head: 21, name: '新手', tip: '慢，还会看错' }, { head: 12, name: '普通', tip: '反应慢一点' }, { head: 0, name: '挑战', tip: '画完就认得' }]; // 参数在 game.js 的 MOODS
  const level = head => LEVELS.findIndex(l => l.head === ({ 33: 21, 24: 12 }[head] ?? head)); // 33、24 是早先的让时难度，旧存档里才有
  const params = new URLSearchParams(location.search);
  let stopRound = () => {};
  const store = M.createStore(() => window.localStorage);
  let busy = false, onOther = null; // 是否正在一局中；别的标签页改了存档时，当前页面要做什么
  let match = null, roundNo = 0, current = null, people = SEAT; // 当前整局、轮次、本轮裁判、席位称呼

  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const inks = ps => ps.map(p => `<path class="ink${p.shape === 'line' || p.shape === 'arc' ? '' : ' fill'}${p.by === undefined ? '' : ' c' + p.by}" d="${S.pathOf(p)}"/>`).join('');
  // 只描述看得见的图元，不提词语
  const describe = ps => ps.length ? ps.length + ' 件图元：' + ps.map(S.tell).join('、') : '还没有落笔';
  const picture = (ps, seat, cls) => `<svg class="${cls || ''} c${seat}" viewBox="-.15 -.15 6.3 6.3" role="img" aria-label="${esc(people[seat].name)}的画，${describe(ps)}">${inks(ps)}</svg>`;
  const setHTML = (el, html) => { if (el._html !== html) { el._html = html; el.innerHTML = html; } };
  const signed = n => n > 0 ? '+' + n : n < 0 ? '−' + -n : '0';
  const secs = ms => (Math.floor(ms / 100) / 10).toFixed(1);
  const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
  const say = t => { live.textContent = t; };

  /* 是否玩过。只用来决定首页要不要把练习摆在前面，存不进也不要紧。 */
  const SEEN = 'quhua.seen';
  const seen = () => { try { return !!localStorage.getItem(SEEN); } catch { return false; } };
  const markSeen = () => { try { localStorage.setItem(SEEN, '1'); } catch { /* 下次再提示一遍 */ } };

  function page(html) { stopRound(); stopRound = () => {}; app.innerHTML = html; app.firstElementChild.scrollTop = 0; const h = app.querySelector('h2[tabindex]'); if (h) h.focus({ preventScroll: true }); }
  /* 换页后片刻内忽略点击：时间到时手指可能还在点工具，免得误触翻页。 */
  function guarded(f) { const at = performance.now(); return () => { if (performance.now() - at > 500) f(); }; }
  /* 页面上有私密内容时，一离开前台就换成交接页。 */
  function onHidden(f) { const h = () => { if (document.hidden) f(); }; document.addEventListener('visibilitychange', h); stopRound = () => document.removeEventListener('visibilitychange', h); }
  const storeNote = () => store.ok ? '' : '<p class="note">浏览器没有开放存储，刷新或关闭页面后，本局无法续玩。</p>';

  /* 同一份存档被另一个标签页接手：本页停下，不再写入，由玩家决定在哪边继续。 */
  function evict() {
    busy = false; holder = null;
    page(`<section class="page pass"><h2 tabindex="-1">这一局在<strong>另一个页面</strong>接着玩了</h2><p>为免两边互相覆盖，这里已经停下。</p>
      <div class="foot"><button class="main" id="here">改在这里接着玩</button><button id="home">回首页</button></div></section>`);
    document.getElementById('here').onclick = guarded(() => { const m = store.load(); if (!m || M.standings(m).done) return home(); match = m; enter(m.rounds.length - 1, true); });
    document.getElementById('home').onclick = guarded(home);
  }
  window.addEventListener('storage', () => { if (store.fresh()) return; if (busy) evict(); else if (onOther) onOther(); });

  const soundText = () => `音效：${Z.on ? '开' : '关'}`;
  const read = (key, or) => { try { return localStorage.getItem(key) || or; } catch { return or; } }; // 读不到就当没有
  const write = (key, v) => { try { localStorage.setItem(key, v); } catch { /* 存不进就只用这一次 */ } };
  const QUICK = 'quhua.quick'; // 单人局猜词点一下就提交，不再确认
  const BANK_KEY = 'quhua.bank', NAMES_KEY = 'quhua.names', PAIR_KEY = 'quhua.pair';
  /* 双人局写过的名字；两个都没写就是 undefined，用玩家一、玩家二。 */
  const pairRaw = () => { try { const l = JSON.parse(read(PAIR_KEY, '[]')); return [0, 1].map(i => typeof l[i] === 'string' ? l[i] : ''); } catch { return ['', '']; } };
  const pair = (raw = pairRaw()) => { const p = M.parseNames(raw); return raw.some(s => s.trim()) && !p.error ? p.names : undefined; };
  /* 近来玩过的词组，由远到近。记词组的 id，题库增补后也不会错位。 */
  const RECENT = 'quhua.recent';
  const recent = () => { try { return JSON.parse(read(RECENT, '[]')).map(W.byId).filter(i => i >= 0); } catch { return []; } };
  const remember = i => write(RECENT, JSON.stringify([...recent().filter(x => x !== i), i].map(x => W.at(x).id)));
  const KIND = { solo: '单人', duo: '双人', party: '聚会' };
  const nowAt = m => m.daily ? `每日一题（${M.dayName(m.daily)}）` : `${KIND[m.mode]}局第 ${m.rounds.length} ${m.mode === 'party' ? '幅' : '轮'}`;
  /* 朋友发来的词库链接。读过就从地址里去掉，免得刷新后又盖掉自己写的。 */
  let gift = null, dare = null, quiz = null, race = null, bout = null, shift = null, story = null, touch = null, desk = null; // desk 是朋友喊你上的那一桌；touch 是朋友添的几笔；story 是传到自己手里的“越传越歪”；bout 是朋友发来的省着画；shift 是朋友发来的变一变；race 是朋友发来的连猜成绩； quiz 是朋友发来的画谜；dare 是朋友发来的同题挑战；应战或改玩别的之前留在地址里，刷新不丢
  const clearHash = () => { try { history.replaceState(null, '', location.pathname + location.search); } catch { /* 留着也不要紧 */ } };
  const dropDare = () => { dare = quiz = race = bout = shift = story = touch = desk = null; if (/^#[cdtgsmpvojk]=/.test(location.hash)) clearHash(); };
  function takeGift() {
    const h = location.hash, j = TB.unpack(h), k = D.unpack(h), t = N.unpack(h), m = O.unpack(h), v = V.unpack(h), s = X.unpack(h), q = Q.unpack(h), d = M.unpackDare(h), g = M.unpackBank(h), got = j || k || t || m || v || s || q || d || g;
    if (!got) return false; desk = j; touch = k; story = t; bout = m; shift = v; race = s; quiz = q; dare = d; gift = g;
    if (g || got.error) clearHash();
    return true;
  }
  /* 各难度、快慢的单人最好成绩。重玩看过答案的题不算。 */
  const BEST = 'quhua.best', bests = () => { try { const b = JSON.parse(read(BEST, '{}')); return b && typeof b === 'object' ? b : {}; } catch { return {}; } };
  const bestKey = (head, pace, kit, alike) => head + 'x' + pace + (kit ? 'k' : '') + (alike ? 's' : ''); // 限定图元、撞脸词都另记
  const bestOf = (head, pace, kit, alike) => { const b = bests()[bestKey(head, pace, kit, alike)]; return b && Number.isInteger(b.score) ? b : null; };
  /* 每日一题的日记，怎么记见 diary.js。 */
  const DAYS = 'quhua.daily', today = () => M.dayKey(new Date());
  function diary() { let d = null; try { d = JSON.parse(read(DAYS, 'null')); } catch { /* 坏了就重记 */ } return Y.tidy(d); }
  function logDay() { const d = Y.log(diary(), match); if (d) write(DAYS, JSON.stringify(d)); }
  const dated = m => m.daily < today() ? { ...m, late: true } : m; // 从开始那一刻算，零点前开始、零点后打完，仍算当天的
  /* 画法本：教过机器的画法。 */
  const BOOK = 'quhua.book', book = () => { try { return T.tidy(JSON.parse(read(BOOK, '[]'))); } catch { return []; } };
  /* 画册：被人认出来的画，每个词留一幅。一轮揭晓时收，返回要告诉玩家的话。 */
  const ALBUM = 'quhua.album', album = () => { try { return B.tidy(JSON.parse(read(ALBUM, '[]'))); } catch { return []; } };
  function collect() {
    const finds = B.found(match.mode, current.view(0)); if (!finds.length) return '';
    const { list, fresh } = B.add(album(), finds); write(ALBUM, JSON.stringify(list));
    return fresh.length && album().length === list.length ? `<p class="gift" id="collected">新收进画册：<b>${fresh.map(esc).join('、')}</b>，已有 ${list.length}/${B.TOTAL}。</p>` : '';
  }
  /* 默契册：打完的双人局，每局一页，见 pact.js。 */
  const MATES = 'quhua.mates', mates = () => { try { return E.tidy(JSON.parse(read(MATES, '[]'))); } catch { return []; } };
  /* 聚会册：打完的聚会局，每局一页，见 crowd.js。 */
  const CROWDS = 'quhua.crowds', crowds = () => { try { return C.tidy(JSON.parse(read(CROWDS, '[]'))); } catch { return []; } };
  /* 桌上册、添笔册：人手一台每打完一桌、两个人打完只添一笔，各记一页，见 keep.js。 */
  const DESKS = 'quhua.desks', desks = () => { try { return KP.desks.tidy(JSON.parse(read(DESKS, '[]'))); } catch { return []; } };
  const TOUCHES = 'quhua.touches', touches = () => { try { return KP.touches.tidy(JSON.parse(read(TOUCHES, '[]'))); } catch { return []; } };
  /* 复制一段文字。有的内置浏览器不给用剪贴板，就把文字放进 link 让人长按。 */
  async function copyOut(text, b, link, byHand = '请长按下面的链接复制', done = '已复制，发给朋友吧') {
    let ok = false; try { await navigator.clipboard.writeText(text); ok = true; } catch { /* 改成手动复制 */ }
    if (!b.isConnected) return;
    if (!ok) { link.hidden = false; link.value = text; link.focus(); link.select(); try { ok = document.execCommand('copy'); } catch { /* 只能长按 */ } }
    b.textContent = ok ? done : byHand; say(b.textContent); if (ok) link.hidden = true;
  }
  const here = () => location.origin.replace(/^null$/, 'file://') + location.pathname;
  const sum = list => list.reduce((a, b) => a + b, 0);
  const options = (name, list, on, cls) => `<div class="seg ${cls || ''}" role="radiogroup" aria-labelledby="${name}-title">${list.map(([v, t, small]) => `<label><input type="radio" name="${name}" value="${v}"${String(v) === String(on) ? ' checked' : ''}><span><span>${t}${small ? `<small>${small}</small>` : ''}</span></span></label>`).join('')}</div>`;
  const TWINS = '例如雨伞、蘑菇、乌龟和飞碟，画两笔都差不多。先画最不一样的那一笔，猜的时候也别急。';
  const RULES = {
    solo: '<h2>对甲和乙</h2><ol class="rules"><li>三人同时画，各画各的词。</li><li>随时点开他们的画来猜：第一个猜中得 2 分，第二个得 1 分。</li><li>你的画也要让他们认出来：没人猜中扣 3 分，只有一人猜中扣 1 分。</li></ol><details><summary>收笔奖励、甲和乙的脾气</summary><ol class="rules"><li>第一个收笔，而且画有人猜中，加 1 分。但如果你猜错的次数比另外两人都多，就改为扣 1 分。</li><li>甲急，有六成像就猜；乙稳，要七成半。时间快到时，两人都会猜最像的。</li><li>难度看甲和乙的反应：反应慢时，他们看到的是一阵子以前的画，最后 6 秒才看清。越简单的难度，他们画得也越慢，甲还容易看走眼。</li></ol></details>',
    duo: '<h2>默契挑战</h2><p>两人轮流用这台手机，各自私下画一幅，再看对方作画的回放来猜。你们是一队：五轮共十次，猜中六次是默契搭档，八次是心有灵犀，十次全中是最佳拍档。</p><p>猜中时还可能拿到徽章，不影响得分：' + Object.values(H.BADGES).map(b => `<b>${b.name}</b>，${b.tip}`).join('；') + '。</p>',
    party: '<h2>聚会抢答</h2><ol class="rules"><li>手机放在桌子中间，大家轮流当众画。画的人先偷看自己的词，画的时候别说话。对面的人看着是倒的，就点“转给对面”。</li><li>谁看出来了，就按写着自己名字的键，时间停住，从六个词里选一个。</li><li>前一半时间猜中，猜的人和画的人各得 2 分；之后各得 1 分。</li><li>猜错扣 1 分，这幅不能再猜，猜错的词也会划掉。</li><li>两人接力：相邻两人合画一幅，都知道词，但不能商量。两人轮流各放一件，已放的谁都能改。猜中时，两个画的人都得分。</li></ol>'
  };
  const resumeText = (m, ended) => ended ? m.daily ? '看每日一题的成绩' : '看上一局的总榜' : `继续${nowAt(m)}`;
  /* 翻看教过的画法，教错了可以忘掉。 */
  function openBook(done) {
    const box = document.getElementById('bookbox');
    const show = () => {
      const list = book();
      box.innerHTML = `<div class="sheet"><header><h2 id="bookbox-title">教过机器的画法</h2><button data-close>返回</button></header><p>甲和乙在你的单人局里会照着认，每个词记最近 ${M.LESSONS} 幅。每日一题和应战时不用，免得不公平。</p>
        <div class="gallery">${list.map((b, i) => `<figure class="lesson"><svg class="c0" viewBox="-.15 -.15 6.3 6.3" role="img" aria-label="${esc(b.w)}，${describe(M.unpackPics(b.p, 1)[0])}">${inks(M.unpackPics(b.p, 1)[0])}</svg><figcaption>${esc(b.w)}</figcaption><button data-forget="${i}" aria-label="忘掉这幅${esc(b.w)}">忘掉</button></figure>`).join('') || '<p>都忘掉了。</p>'}</div></div>`;
      box.querySelector('[data-close]').onclick = () => box.close();
      box.querySelectorAll('[data-forget]').forEach(b => { b.onclick = () => { const gone = list[+b.dataset.forget]; write(BOOK, JSON.stringify(list.filter(x => x !== gone))); say(`忘掉了一幅${gone.w}`); show(); done(); box.querySelector('[data-close]').focus(); }; });
    };
    box.onclick = e => { if (e.target === box) box.close(); };
    show(); box.showModal(); box.scrollTop = 0;
  }
  /* 开新局前，若还有一局没打完，要点两次。返回真才往下走。 */
  const spare = b => { const old = store.load(); if (!old || M.standings(old).done || b.dataset.armed) return true; b.dataset.armed = 1; b.textContent = `再点一次，放弃${nowAt(old)}`; say(b.textContent); return false; };
  /* 往日的每日一题：按月翻看得分和当时的画，最近一个月没玩的可以补做。 */
  const daysBox = '<dialog id="daysbox" aria-labelledby="daysbox-title"></dialog>';
  function openDays() {
    const box = document.getElementById('daysbox'), now = today(), log = diary(), last = Y.monthOf(now), first = Y.first(log, now), best = Y.longest(log.days), total = Object.keys(log.days).length;
    let ym = last, picked = '';
    const tale = k => { const n = Y.scoreOf(log, k); return n === undefined ? Y.open(k, now) ? k === now ? '今天，还没玩' : '还没玩，可以补做' : '没有玩' : `得了 ${signed(n)} 分${k in log.late ? '，补做的' : ''}`; };
    const detail = () => {
      if (!picked) return `<p>点一天，看当时的画，或把没玩的补上。</p>`;
      const n = Y.scoreOf(log, picked), g = Y.gameOf(log, picked), old = store.load(), going = old && old.daily === picked && !old.redo && !M.standings(old).done;
      if (n === undefined) return `<p><b>${M.dayName(picked)}</b>：${tale(picked)}。</p><button class="main" id="dayplay">${going ? '接着玩这道题' : picked === now ? '玩今天的题' : '补做这天的题'}</button>`;
      if (!g) return `<p><b>${M.dayName(picked)}</b>：${tale(picked)}。当时的画没有留下来。</p>`;
      const v = M.open(g, 0).view(0);
      return `<article class="memory">${picture(v.boards[0].pieces, 0)}<div><h3>${esc(v.words[v.answers[0]])}</h3><p>${M.dayName(picked)}，${tale(picked)}</p></div></article><button class="main" id="dayview">看成绩，发给朋友</button>`;
    };
    const show = focus => {
      const { title, lead, keys } = Y.month(ym);
      box.innerHTML = `<div class="sheet"><header><h2 id="daysbox-title">往日的题</h2><button data-close>返回</button></header>
        <p>${total ? `当天玩过 <b>${total}</b> 天，最长连着 <b>${best}</b> 天。` : ''}最近 ${Y.BACK} 天的题都能补做，补做的不算连着玩。</p>
        <div class="months"><button data-turn="-1" aria-label="上个月"${ym <= first ? ' disabled' : ''}>◀</button><h3 aria-live="polite">${title}</h3><button data-turn="1" aria-label="下个月"${ym >= last ? ' disabled' : ''}>▶</button></div>
        <div class="days">${[...'一二三四五六日'].map(d => `<span aria-hidden="true">${d}</span>`).join('')}${'<i></i>'.repeat(lead)}${keys.map(k => { const n = Y.scoreOf(log, k); return `<button data-day="${k}" class="${k in log.days ? 'on' : k in log.late ? 'late' : ''}${k === now ? ' now' : ''}" aria-label="${M.dayName(k)}，${k > now ? '还没到' : tale(k)}" aria-pressed="${k === picked}"${n === undefined && !Y.open(k, now) ? ' disabled' : ''}>${+k.slice(6)}<small>${n === undefined ? k === now ? '今天' : '' : signed(n)}</small></button>`; }).join('')}</div>
        <p class="note keys"><span class="on">当天玩的</span><span class="late">补做的</span></p><div id="day" class="day" aria-live="polite">${detail()}</div></div>`;
      const $ = s => box.querySelector(s);
      $('[data-close]').onclick = () => box.close();
      box.querySelectorAll('[data-turn]').forEach(b => { b.onclick = () => { ym = Y.step(ym, +b.dataset.turn); picked = ''; show(`[data-turn="${b.dataset.turn}"]`); }; });
      box.querySelectorAll('[data-day]').forEach(b => { b.onclick = () => { picked = b.dataset.day; show(`[data-day="${picked}"]`); $('#day').scrollIntoView({ block: 'nearest' }); }; });
      if ($('#dayplay')) $('#dayplay').onclick = () => {
        const old = store.load(); if (!store.fresh()) return home(); gift = null;
        if (old && old.daily === picked && !old.redo && !M.standings(old).done) { match = old; return enter(old.rounds.length - 1, true); }
        if (spare($('#dayplay'))) { markSeen(); match = dated(M.daily(picked)); enter(0); }
      };
      if ($('#dayview')) $('#dayview').onclick = () => { match = Y.gameOf(log, picked); final(); };
      const f = focus && $(focus); if (f) (f.disabled ? $('[data-close]') : f).focus({ preventScroll: true });
    };
    box.onclick = e => { if (e.target === box) box.close(); };
    show(); box.showModal(); box.scrollTop = 0;
  }
  /* 翻看画册。一幅都没有的词组只列词名，免得太长。没收齐的词组可以直接开一局单人，第一轮就抽到还没收的词；难度和快慢照首页选的来。
     点一幅看大图，可以收藏或发给朋友。 */
  function openAlbum(pick) {
    const box = document.getElementById('albumbox'), pic = ps => `<svg class="c0" viewBox="-.15 -.15 6.3 6.3" role="img" aria-label="${describe(ps)}">${inks(ps)}</svg>`;
    const marks = b => `${b.f ? '<span aria-label="收藏了">♥</span> ' : ''}${b.s ? '<span aria-label="没有人认错">★</span> ' : ''}`;
    const TOPS = { quick: b => ['最快被认出', `进度到 ${b.q}%`], lean: b => ['用得最省', `只用 ${B.drawn(b).length} 件`], odd: b => ['机器最看不懂', `只觉得 ${pct(B.likeness(b))} 像`] };
    const shelves = focus => {
      const list = album(), kept = list.filter(b => b.f), tops = B.tops(list), at = b => list.indexOf(b);
      box.innerHTML = `<div class="sheet"><header><h2 id="albumbox-title">画册 ${list.length}/${B.TOTAL}</h2><button data-close>返回</button></header>
        <p>画被人认出来，就收进这里，每个词留最近的一幅。★ 表示没有一个人认错，这样的画只会被同样好的换掉。${list.length ? '点一幅看大图，收藏（♥）了就不会被换掉。' : ''}</p>
        ${tops.length ? `<h3>画册之最</h3><div class="stamps tops">${tops.map(({ kind, b }) => { const [t, d] = TOPS[kind](b); return `<button class="stamp" data-open="${at(b)}">${pic(B.drawn(b))}<span><b>${t}</b>${esc(b.w)}<small>${d}</small></span></button>`; }).join('')}</div>` : ''}
        ${list.length ? `<div class="${kept.length ? 'two' : 'one'}"><button id="album-poster">把画册存成一张图</button>${kept.length ? `<button id="kept-poster">只存收藏的 ${kept.length} 幅</button>` : ''}</div>` : ''}
        ${B.pages(list).map(g => `<section class="shelf"><h3>${esc(g.name)}<small>${g.n}/${g.words.length}</small></h3>${g.n ? `<div class="stamps">${g.words.map(w => w.got ? `<button class="stamp" data-open="${at(w.got)}">${pic(B.drawn(w.got))}<span>${marks(w.got)}${esc(w.name)}</span></button>` : `<figure class="stamp lack"><i aria-hidden="true">？</i><figcaption>${esc(w.name)}<span class="sr">，还没收到</span></figcaption></figure>`).join('')}</div>` : `<p class="note">${g.words.map(w => esc(w.name)).join('、')}</p>`}${g.n < g.words.length ? `<button data-shelf="${g.i}">去画还缺的词</button>` : ''}</section>`).join('')}</div>`;
      const $ = q => box.querySelector(q);
      $('[data-close]').onclick = () => box.close();
      if ($('#album-poster')) $('#album-poster').onclick = () => showPoster(albumData(list), '画册图');
      if ($('#kept-poster')) $('#kept-poster').onclick = () => showPoster(albumData(list, true), '收藏图');
      box.querySelectorAll('[data-open]').forEach(b => { b.onclick = () => one(list[+b.dataset.open], box.scrollTop); });
      box.querySelectorAll('[data-shelf]').forEach(b => { b.onclick = () => {
        if (!store.fresh()) return home(); if (!spare(b)) return;
        const first = +b.dataset.shelf, o = pick(); gift = null; dropDare(); begin({ mode: 'solo', ...o, first, seed: B.seedFor(list, first, newSeed, o) });
      }; });
      const back = focus && box.querySelector(`.shelf [data-open="${list.findIndex(b => b.g === focus.g && b.w === focus.w)}"]`); if (back) back.focus({ preventScroll: true });
    };
    /* 一幅的大图。返回时停在原来翻到的地方。 */
    const one = (x, y) => {
      const ps = B.drawn(x), like = B.likeness(x), show = note => {
        const f = album().some(b => b.g === x.g && b.w === x.w && b.f);
        box.innerHTML = `<div class="sheet"><header><h2 id="albumbox-title">${esc(x.w)}</h2><button id="tolist">回画册</button></header>
          <div class="screen"><svg class="c0 big" viewBox="-.15 -.15 6.3 6.3" role="img" aria-label="${describe(ps)}">${inks(ps)}</svg></div>
          <ul class="facts"><li>用了 ${ps.length} 件图元</li>${x.q ? `<li>进度到 ${x.q}% 就被认出来</li>` : ''}<li>${x.s ? '★ 没有一个人认错' : '有人认错过'}</li><li>机器觉得有 ${pct(like)} 像${like < .6 ? '，可还是有人懂你' : ''}</li></ul>
          <button class="main" data-send>发给朋友猜</button><button id="pin" aria-pressed="${f}">${f ? '♥ 已收藏，点一下取消' : '♡ 收藏，不被新画换掉'}</button><p class="note" aria-live="polite">${note || ''}</p></div>`;
        const $ = q => box.querySelector(q);
        $('#tolist').onclick = () => { shelves(x); box.scrollTop = y; };
        $('#pin').onclick = () => { write(ALBUM, JSON.stringify(B.pin(album(), x))); const now = album().some(b => b.g === x.g && b.w === x.w && b.f); show(now === f ? '浏览器没有开放存储，记不下来。' : now ? '收藏了，以后再画这个词也留着这一幅。' : '不收藏了，以后画得一样好就会换成新的。'); $('#pin').focus({ preventScroll: true }); };
        $('[data-send]').onclick = () => { const o = { g: x.g, w: x.w, p: x.p }, had = sack.some(b => Q.same(b, o)), full = !had && sack.length >= Q.MAX; gift = null; dropDare(); if (!had && !full) setSack([...sack, o]); outbox(full ? `已经有 ${Q.MAX} 幅，${esc(x.w)}放不下了，先拿掉一幅。` : ''); };
      };
      show(); box.scrollTop = 0; box.querySelector('#tolist').focus({ preventScroll: true });
    };
    box.onclick = e => { if (e.target === box) box.close(); };
    shelves(); box.showModal(); box.scrollTop = 0;
  }
  const bits = list => inks(list.map(([shape, x, y, size, rot = 0]) => ({ shape, x, y, size, rot })));
  const tile = (id, name, note, c, art) => `<button id="${id}" class="tile"><svg class="c${c}" viewBox="0 0 6 6" aria-hidden="true">${bits(art)}</svg><span><b>${name}</b><small>${note}</small></span></button>`;
  /* 首页的画：甲和乙站在太阳底下。 */
  const scene = () => `<div class="scene" aria-hidden="true"><svg class="sun c3" viewBox="0 0 6 6">${bits([['circle', 3, 3, 2.4], ...[0, 45, 90, 135, 180, 225, 270, 315].map(a => ['line', 3 + 2.3 * Math.cos(a * Math.PI / 180), 3 + 2.3 * Math.sin(a * Math.PI / 180), .8, a % 180])])}</svg><span class="c1">${face(1, 'good')}</span><span class="c2">${face(2, 'so')}</span></div>`;
  let unfolded = false; // 首页的“更多选项”是否展开，离开再回来时照旧
  function home() {
    if (/^#k=/.test(location.hash)) { const got = WL.unpack(location.hash); clearHash(); busy = false; return wallTake(got); }
    busy = false; if (posted) setSack([]); // 发过的就不留了
    takeGift();
    const old = store.load(), ended = old && M.standings(old).done, shared = gift && !gift.error;
    const asking = quiz && !quiz.error, racing = race && !race.error, bouting = bout && !bout.error, shifting = shift && !shift.error, telling = story && !story.error, touching = touch && !touch.error, seating = desk && !desk.error, dared = dare && !dare.error || asking || racing || bouting || shifting || telling || touching || seating, fresh = !old && !seen(), practice = `<button id="practice"${fresh && !dared ? ' class="main"' : ''}>${fresh ? '第一次玩？先学怎么拼图' : '练一遍拼图，不计时'}</button>`;
    const tracks = asking ? trail(quiz) : [], guessed = tracks.some(g => g.log()) && { done: tracks.filter(g => g.view().done).length };
    const day = today(), log = diary(), played = Y.scoreOf(log, day) !== undefined, todays = Y.gameOf(log, day), twin = dare && !dare.error && dare.daily ? Y.gameOf(log, dare.daily) : null, run = M.streak(log.days, day), onDaily = old && old.daily && !old.redo && !ended, rematch = !!twin; // 自己也玩过朋友发来的那一天，直接摆出来比
    const asked = params.get('head'), lean = old && old.mode === 'solo' && !old.daily ? LEVELS[level(old.head || 0)].head : LEVELS.some(l => asked !== null && l.head === +asked) ? +asked : LEVELS[0].head;
    const first = gift ? old && old.mode === 'duo' ? 'duo' : 'party' : old ? old.mode : 'solo', { min, max, len } = M.BANK;
    let names = []; try { names = JSON.parse(read(NAMES_KEY, '[]')).map(String); } catch { /* 坏了就重填 */ }
    const heads = old && old.mode === 'party' ? old.names.length : Math.min(M.CROWD.max, Math.max(M.CROWD.min, names.filter(Boolean).length));
    const mine = read(BANK_KEY, ''), keepMine = shared && mine.trim() && mine.trim() !== gift.words.join(' ');
    if (shared) unfolded = true;
    const dailyCard = desk || touch || story || shift || bout || race || quiz || dare ? '' : `<div class="gift daily"><h2>每日一题<small>${M.dayName(day)}</small></h2><p>${played ? `今天得了 <b>${signed(Y.scoreOf(log, day))} 分</b>，连着玩了 ${run} 天。明天换新题。` : `今天谁打开都是这道题，只玩一轮。${run ? `你已经连着玩了 ${run} 天。` : ''}`}</p><div class="${played && !todays ? '' : 'two'}">${!played ? `<button id="today">${onDaily && old.daily === day ? '接着玩今天的题' : '玩今天的题'}</button>` : todays ? '<button id="today">看今天的成绩</button>' : ''}<button id="days">往日的题</button></div></div>`;
    page(`<section class="page"><div class="title"><div><h1>抢画快猜</h1><p>领一个词，用图元拼出来，让别人猜。</p></div>${scene()}</div>
      ${gift ? `<p class="gift">${shared ? `朋友发来 ${gift.words.length} 个词，已经填在下面的“自己出词”里。` : `朋友发来的词库用不了：${esc(gift.error)}。`}</p>` : ''}
      ${desk ? seating ? `<div class="gift dare"><h2>朋友喊你上桌</h2><p>桌号 <b>${desk.code}</b>，${tableKind(TB.about(desk.code))}。${desk.names ? `有${desk.names.map(esc).join('、')}。` : ''}各用各的手机，坐到一起，同时画。</p><button class="main" id="deskgo">上桌</button></div>` : `<p class="gift">上桌的链接打不开：${esc(desk.error)}。</p>` : touch ? touching ? `<div class="gift dare"><h2>朋友只添了几笔，请你猜</h2><p>${touch.list.length} 幅画，底图都是现成的，朋友在上面一笔一笔添。搭档当时得了 <b>${touch.total}/${touch.list.length * D.TRIES} 分</b>，看你能不能猜得更快。</p><button class="main" id="touchgo">来猜</button></div>` : `<p class="gift">朋友添的画打不开：${esc(touch.error)}。</p>` : story ? taleCard(story) : shift ? shifting ? `<div class="gift dare"><h2>朋友找你比谁改得少</h2><p>变一变，不限时。五幅画，朋友一共记了 <b>${shift.total} 处</b>。同样的题，看你能不能改得更少。</p><button class="main" id="shiftgo">来比</button></div>` : `<p class="gift">朋友发来的变一变打不开：${esc(shift.error)}。</p>` : bout ? bouting ? `<div class="gift dare"><h2>朋友找你比谁省</h2><p>省着画${bout.tough ? '的挑剔档，甲和乙都要认出来' : ''}，不限时。五个词，朋友一共记了 <b>${bout.total} 件</b>。同样的题，看你能不能用得更少。</p><button class="main" id="boutgo">来比</button></div>` : `<p class="gift">朋友发来的省着画打不开：${esc(bout.error)}。</p>` : race ? racing ? `<div class="gift dare"><h2>朋友找你比眼力</h2><p>看图连猜${race.version === X.TWIN ? '，猜的是撞脸词' : ''}，朋友得了 <b>${race.score} 分</b>。你会遇到一模一样的题，看谁分高。</p><button class="main" id="racego">来比</button></div>` : `<p class="gift">朋友发来的连猜打不开：${esc(race.error)}。</p>` : quiz ? asking ? `<div class="gift dare"><h2>朋友画了${quiz.list.length > 1 ? ` ${quiz.list.length} ` : '一'}幅，请你猜</h2><p>${guessed ? guessed.done ? `已经猜完 ${guessed.done} 幅。` : '上次猜到一半，进度还在。' : quiz.list.length > 1 ? '每幅的图元一件件出现，看你能猜中几幅。' : `用 ${quiz.list[0].pieces.length} 件图元拼的。图元一件件出现，看你看到第几件能猜中。`}</p><button class="main" id="solve">${guessed ? guessed.done === quiz.list.length ? '看总数' : '接着猜' : '来猜'}</button></div>` : `<p class="gift">朋友发来的画打不开：${esc(quiz.error)}。</p>` : dare ? dare.error ? `<p class="gift">朋友发来的挑战用不了：${esc(dare.error)}。</p>` : `<div class="gift dare"><h2>朋友向你挑战</h2><p>${dare.daily ? `${M.dayName(dare.daily)}的每日一题，朋友拿了 <b>${signed(dare.scores[0])} 分</b>。${rematch ? `你拿了 <b>${signed(Y.scoreOf(log, dare.daily))} 分</b>，看看两边怎么画同一个词。` : '同一道题，只玩一轮，看你能不能超过。'}` : dare.mode === 'duo' ? `找个搭档一起来。同样的五轮题，朋友那一对猜中了 <b>${sum(dare.scores)}/${M.ROUNDS * 2}</b>。每幅 ${45 * dare.pace} 秒${dare.cap ? `，只用 ${dare.cap} 件图元` : dare.kit ? '，每轮只给两种图元' : dare.mix ? '，每轮换一个限制' : ''}，看你们能不能超过。` : `同样的五轮题，朋友拿了 <b>${signed(sum(dare.scores))} 分</b>。${LEVELS[level(dare.head)].name}难度，每轮 ${45 * dare.pace} 秒${dare.kit ? '，每轮只给三种图元' : ''}，看你能不能超过。`}${dare.pics === undefined || rematch ? '' : '每轮揭晓后，还能看到朋友怎么画同一个词。'}</p><button class="main" id="accept">${rematch ? '和朋友比一比' : '接受挑战'}</button></div>` : ''}
      <div class="foot start">${old ? `<button${dared ? '' : ' class="main"'} id="resume-match">${resumeText(old, ended)}</button>` : ''}
        <h2 id="mode-title">几个人玩</h2>${options('mode', [['solo', '一个人', '对甲和乙'], ['duo', '两个人', '默契挑战'], ['party', '三到六人', '聚会抢答']], first, 'three')}
        <div class="opt" data-for="solo"><h3 id="head-title">难度</h3>${options('head', LEVELS.map(l => [l.head, l.name, l.tip]), lean, 'three')}<p id="best" class="note"></p></div>
        <div class="opt" data-for="duo"><h3>你们叫什么，可以不写</h3><div class="names">${pairRaw().map((s, i) => `<input type="text" id="pair-${i}" maxlength="${M.CROWD.len}" autocomplete="off" aria-label="${i ? '第二' : '第一'}个人的名字" placeholder="${M.NICK[i]}" value="${esc(s)}">`).join('')}</div>${mates().length ? `<button id="mates">默契册（${mates().length} 局）</button>` : ''}</div>
        <div class="opt" data-for="party"><h3 id="heads-title">人数</h3>${options('heads', [3, 4, 5, 6].map(n => [n, n + ' 人']), heads, 'four')}
          <h3>按座位顺序写名字，可以不写</h3><div class="names">${M.NICK.map((d, i) => `<input type="text" id="name-${i}" maxlength="${M.CROWD.len}" autocomplete="off" aria-label="第 ${i + 1} 个人的名字" placeholder="${d}" value="${esc(names[i] || '')}">`).join('')}</div>${crowds().length ? `<button id="crowds">聚会册（${crowds().length} 局）</button>` : ''}</div>
        <p id="names-note" class="note bad" aria-live="polite"></p>
        <button class="${dared || old && !ended || fresh && !gift ? '' : 'main'}" id="go"></button>${fresh && !gift ? practice : ''}${storeNote()}
        <div class="opt" data-for="duo"><button id="across2">不轮流？手机放中间，两个人同时画</button></div>
        <div class="opt" data-for="duo party"><button id="each">每人都有手机？各用各的，同时画</button></div>
        <button id="more" aria-controls="extra"><span id="more-title"></span><small id="picked"></small></button>
        <div id="extra" class="extra"${unfolded ? '' : ' hidden'}>
        <div class="opt" data-for="solo"><h3 id="face-title">画什么词</h3>${options('face', [['', '普通词', '六个各不相同'], [1, '撞脸词', '六个都长得像']], old && old.mode === 'solo' && M.isAlike(old) ? 1 : '')}<p id="twin" class="note">${TWINS}</p>
          <h3 id="quick-title">猜词怎么交</h3>${options('quick', [['', '选词再确认'], [1, '点一下就交']], read(QUICK, ''))}
          <h3 id="trio-title">图元怎么给</h3>${options('trio', [['', '五种都给'], [1, '限定图元', '每轮只给三种']], old && old.mode === 'solo' && old.kit ? 1 : '')}<button id="book"></button></div>
        <div class="opt" data-for="party"><h3 id="laps-title">每人画几幅</h3>${options('laps', [[1, '一幅'], [2, '两幅']], old && old.laps || 1)}
          <h3 id="relay-title">怎么画</h3>${options('relay', [['', '一个人画'], [1, '两人接力', '轮流各放一件']], old && old.relay ? 1 : '')}<p id="relay-note" class="note">满 ${M.CROWD.relay} 个人才能接力：两人画，其余人猜。</p></div>
        <h3 id="pace-title">每幅限时</h3>${options('pace', [[1, '标准 45 秒'], [2, '慢速 90 秒']], old && old.pace || 1)}
        <div class="opt" data-for="duo party"><h3 id="cap-title">图元怎么给</h3>${options('cap', [['', '不限制', `最多 ${S.MAX_PIECES} 件`], [M.FEW, '极简', `只用 ${M.FEW} 件`], [M.LEAN, '极限', `只用 ${M.LEAN} 件`], ['kit', '限定图元', '每轮只给两种'], ['mix', '每轮一变', '每轮换个限制']], old && (old.mix ? 'mix' : old.kit ? 'kit' : old.cap) || '', 'three')}<p id="mix-note" class="note">两件、三件、两种图元、不许旋转、只用圆，打乱了轮着来，每轮开画前告诉你。</p></div>
        <div class="opt" data-for="duo party"><h3 id="bank-title">画什么词</h3>${options('bank', [['', '现成的题'], [4, '撞脸词'], [3, '神奇组合'], [2, '脑洞词'], [1, '自己出词']], shared ? 1 : old && old.mode !== 'solo' && M.isAlike(old) ? 4 : old && old.bank ? { 脑洞词: 2, 神奇组合: 3 }[M.packName(old.bank)] || 1 : '')}
          <p id="wild" class="note"></p>
          <div id="own" class="own"><label for="words">大家一起写，用空格或换行隔开</label><textarea id="words" rows="4" autocomplete="off" autocapitalize="off" spellcheck="false" aria-describedby="bank-note" placeholder="例如：老王的茶杯 加班 猫主子">${esc(shared ? gift.words.join(' ') : mine)}</textarea><p id="bank-note" class="note" aria-live="polite"></p>
            <div class="two"><button id="share">复制词库链接</button><button id="mine"${keepMine ? '' : ' hidden'}>换回我写的词</button></div><input id="link" type="text" readonly hidden aria-label="词库链接，长按可复制">
            <p class="note">${min} 到 ${max} 个词，每个最多 ${len} 个字。<span id="enough"></span>词存在这台手机上；链接里带着这些词，只发给一起玩的人。</p></div></div>
        </div>
        </div>
      ${dailyCard}
      <h2>别的玩法</h2><div class="tiles">${tile('facing', '面对面', facingNow() ? `接着第 ${facingNow().done.length + 1} 轮` : '手机放中间，两个人同时画、同时猜', 1, [['rect', 3, 1.6, 2.6], ['rect', 3, 4.4, 2.6], ['line', 3, 3, 5]])}${tile('table', '人手一台', tableNote(), 0, [['rect', 1.5, 3, 4, 90], ['rect', 4.5, 3, 4, 90], ['circle', 1.5, 2.6, .9], ['tri', 4.5, 2.6, .9]])}${tile('stroke', '只添一笔', strokeNote(), 0, [['arc', 3, 2.2, 4.6], ['line', 3, 4.4, 2, 90]])}${tile('tale', '越传越歪', taleNote(), 5, [['rect', 1.7, 1.9, 2.6], ['line', 1.7, 1.9, 1.2], ['circle', 4.4, 4.2, 2.4], ['arc', 4.3, 1.5, 1.8, 45], ['arc', 1.8, 4.5, 1.8, 225]])}${tile('dash', '看图连猜', dashBest() || dashBest(1) ? `最好 ${[dashBest() && dashBest().score, dashBest(1) && `撞脸 ${dashBest(1).score}`].filter(Boolean).join('、')} 分` : '不用画，抢着认', 1, [['circle', 2.6, 2.6, 3.4], ['line', 4.6, 4.6, 2, 45]])}${tile('golf', '省着画', golfNow() ? `接着画第 ${golfNow().done.length + 1} 题` : golfBest() || golfBest(1) ? `最好 ${[golfBest(), golfBest(1) && `挑剔 ${golfBest(1)}`].filter(Boolean).join('、')}${golfBest(1) ? '' : ' 件'}` : '不限时，比谁省', 3, [['circle', 3, 2.2, 3], ['rect', 3, 4.6, 1.6]])}${tile('morph', '变一变', morphNow() ? `接着改第 ${morphNow().done.length + 1} 题` : morphBest() ? `最好 ${morphBest()} 处` : '台灯改成乌龟', 2, [['circle', 1.6, 3, 2.4], ['line', 3.3, 3, 1.2], ['tri', 4.7, 3, 2.2]])}${fresh ? '' : tile('compose', '画给朋友猜', '发条链接就能猜', 2, [['rect', 3, 3.2, 4.8], ['line', 2, 2.9, 2.4, 45], ['line', 4, 2.9, 2.4, 135]]) + tile('album', '画册', `收了 ${album().length}/${B.TOTAL}`, 4, [['rect', 3, 3, 4.6], ['tri', 2.7, 3.7, 2.4], ['circle', 4.3, 2, 1]])}</div>
      ${Object.entries(RULES).map(([m, html]) => `<div class="opt" data-for="${m}">${html}</div>`).join('')}
      ${fresh && !gift ? '' : practice}<div class="two"><button id="sound">${soundText()}</button><button id="move">备份与搬家</button></div></section><dialog id="movebox" aria-labelledby="movebox-title"></dialog><dialog id="bookbox" aria-labelledby="bookbox-title"></dialog><dialog id="albumbox" aria-labelledby="albumbox-title"></dialog>${posterBox}${daysBox}`);
    const $ = id => document.getElementById(id), val = n => app.querySelector(`[name=${n}]:checked`).value, box = $('words'), start = $('go');
    const put = (el, t) => { if (el.textContent !== t) el.textContent = t; };
    /* 按当前选择显示对应的选项，并检查能不能开始。 */
    const check = () => {
      const mode = val('mode'), n = +val('heads'), laps = +val('laps'), own = mode !== 'solo' && val('bank') === '1', wild = mode !== 'solo' && { 2: W.WILD, 3: W.ODD }[val('bank')], p = M.parseBank(box.value);
      app.querySelectorAll('.opt').forEach(e => { e.hidden = !e.dataset.for.split(' ').includes(mode); });
      M.NICK.forEach((_, i) => { $('name-' + i).hidden = i >= n; });
      const few = n < M.CROWD.relay, relay = mode === 'party' && !few && val('relay') === '1'; $('relay-note').hidden = !few; app.querySelector('[name=relay][value="1"]').disabled = few; if (few) app.querySelector('[name=relay][value=""]').checked = true;
      const who = M.parseNames(M.NICK.slice(0, n).map((_, i) => $('name-' + i).value)), two = [0, 1].map(i => $('pair-' + i).value), twin = mode === 'party' ? who.error : mode === 'duo' ? M.parseNames(two).error : '', drawings = mode === 'party' ? n * laps : 10;
      const alike = mode === 'solo' ? !!val('face') : val('bank') === '4'; $('twin').hidden = !alike;
      $('own').hidden = !own; $('wild').hidden = !wild && !(alike && mode !== 'solo'); if (alike && mode !== 'solo') put($('wild'), TWINS); if (wild) put($('wild'), `${wild === W.ODD ? '打瞌睡的猫、迟到的外星人、失恋的机器人' : '加班、社恐、猫把杯子推下桌'}……共 ${wild.length} 个，没有标准画法，怎么画全看你。${wild === W.ODD ? '两三件图元就能拼，适合极简。' : ''}`); $('mix-note').hidden = val('cap') !== 'mix'; $('share').disabled = !!p.error;
      put($('bank-note'), p.error || `已有 ${p.words.length} 个词，可以开始`); put($('enough'), `写够 ${drawings} 个，要画的词就不会重复。`); put($('names-note'), twin || (own && p.error && !unfolded ? `自己出词：${p.error}` : ''));
      $('extra').hidden = !unfolded; $('more').setAttribute('aria-expanded', unfolded); put($('more-title'), unfolded ? '收起选项' : '更多选项');
      const odd = [mode === 'solo' && val('quick') && '点一下就交', mode === 'party' && laps === 2 && '每人两幅', relay && '两人接力', val('pace') === '2' && '慢速 90 秒', mode === 'solo' ? val('trio') && '限定图元' : { 3: '极简三件', 2: '极限两件', kit: '限定图元', mix: '每轮一变' }[val('cap')], own ? '自己出词' : wild ? M.packName(wild) : alike && '撞脸词'].filter(Boolean);
      put($('picked'), odd.length ? `已选：${odd.join('、')}` : { solo: '画什么词、限时、限定图元', duo: '限时、限定图元、画什么词', party: '幅数、接力、限时、画什么词' }[mode]);
      const top = bestOf(+val('head'), +val('pace'), !!val('trio'), alike); put($('best'), top ? `这一档的最好成绩：${signed(top.score)} 分` : '');
      start.disabled = own && !!p.error || !!twin; delete start.dataset.armed;
      put(start, { solo: '开始，对甲和乙', duo: '开始默契挑战', party: `开始，共画 ${drawings} 幅` }[mode]);
      return { mode, alike, names: mode === 'duo' ? pair(two) : who.names, laps, relay, own, bank: own ? p.words : wild ? wild.slice() : undefined };
    };
    app.querySelectorAll('[type=radio]').forEach(i => { i.onchange = () => { if (i.name === 'quick') write(QUICK, i.value); check(); }; });
    app.querySelectorAll('[id^=pair-]').forEach(i => { i.oninput = () => { write(PAIR_KEY, JSON.stringify([0, 1].map(k => $('pair-' + k).value))); check(); }; });
    if ($('mates')) $('mates').onclick = () => { gift = null; openMates(); };
    if ($('crowds')) $('crowds').onclick = () => { gift = null; openCrowds(); };
    app.querySelectorAll('[id^=name-]').forEach(i => { i.oninput = () => { write(NAMES_KEY, JSON.stringify(M.NICK.map((_, k) => $('name-' + k).value))); check(); }; });
    box.oninput = () => { gift = null; $('link').hidden = true; write(BANK_KEY, box.value); check(); };
    $('mine').onclick = () => { gift = null; box.value = mine; $('mine').hidden = true; $('link').hidden = true; check(); };
    $('share').onclick = () => copyOut(here() + M.packBank(M.parseBank(box.value).words), $('share'), $('link'));
    /* 有没打完的局时，开新局要点两次。返回真才往下走。 */
    const sure = b => { if (!old || ended || b.dataset.armed) return true; b.dataset.armed = 1; b.textContent = `再点一次，放弃${nowAt(old)}`; say(b.textContent); return false; };
    const review = (g, extra) => { match = { ...g, ...extra }; final(); }; // 只是回看，不动正在玩的那一局
    if ($('today')) $('today').onclick = () => {
      if (!store.fresh()) return home(); gift = null;
      if (played) return review(todays); if (onDaily && old.daily === day) return $('resume-match').click();
      if (sure($('today'))) { markSeen(); match = M.daily(day); enter(0); }
    };
    $('more').onclick = () => { unfolded = !unfolded; check(); };
    const shelf = () => { const n = book().length; $('book').hidden = !n; put($('book'), `教过机器的画法（${n}）`); };
    $('book').onclick = () => openBook(shelf); shelf();
    if ($('days')) $('days').onclick = openDays;
    if ($('album')) $('album').onclick = () => openAlbum(() => ({ head: +val('head'), pace: +val('pace') }));
    if ($('compose')) $('compose').onclick = () => { gift = null; dropDare(); compose(); };
    $('move').onclick = openMove;
    $('dash').onclick = () => { gift = null; dropDare(); dashIntro(); };
    $('golf').onclick = () => { gift = null; dropDare(); golfIntro(); };
    $('morph').onclick = () => { gift = null; dropDare(); morphIntro(); };
    if (shifting) $('shiftgo').onclick = () => { const o = shift; dropDare(); morphIntro(o); };
    $('facing').onclick = $('across2').onclick = () => { gift = null; dropDare(); facingIntro(); };
    $('table').onclick = $('each').onclick = () => { gift = null; dropDare(); tableIntro(); };
    if (seating) $('deskgo').onclick = () => { const { code, names } = desk, s = tableSaved(); dropDare(); if (s && s.code === code) return tableGo(s); tableSeat(code, false, names); };
    $('stroke').onclick = () => { gift = null; dropDare(); strokeIntro(); };
    if (touching) $('touchgo').onclick = () => { const o = touch; dropDare(); markSeen(); strokeGo(D.accept(o)); };
    $('tale').onclick = () => { gift = null; dropDare(); taleIntro(); };
    if (telling) $('talego').onclick = () => taleTake(story);
    if (bouting) $('boutgo').onclick = () => { const o = bout; dropDare(); golfIntro(o); };
    if (racing) $('racego').onclick = () => { const o = race; dropDare(); dashIntro(o); };
    if (asking) $('solve').onclick = () => solve(quiz);
    if ($('accept')) $('accept').onclick = () => {
      if (!store.fresh()) return home(); if (rematch) { const { scores, pics } = dare; dropDare(); return review(twin, { rival: scores, pics }); }
      if (!sure($('accept'))) return; markSeen(); match = M.accept(dare); if (match.daily) match = dated(match); if (match.mode === 'duo' && pair()) match.names = pair(); dropDare(); enter(0);
    };
    check();
    $('practice').onclick = () => { gift = null; rehearse(); };
    const label = () => { const b = $('resume-match'); return b ? b.textContent : ''; }, shown = label();
    // 别的页面玩出了新进度，首页的“继续”要跟上；只有文字会变时才重画，免得打断选择
    onOther = () => { const m = store.load(), now = !m ? '' : resumeText(m, M.standings(m).done); if (now !== shown) home(); };
    start.onclick = () => {
      if (!store.fresh()) return home();
      if (!sure(start)) return;
      const armed = start.dataset.armed, c = check(); if (start.disabled) return; if (armed) start.dataset.armed = 1;
      if (c.own) write(BANK_KEY, box.value); gift = null; dropDare();
      const s = params.get('seed'), g = params.get('group'), { mode } = c;
      begin({ mode, pace: +val('pace'), head: mode === 'solo' ? +val('head') : 0, seed: s !== null && /^\d+$/.test(s) ? +s >>> 0 : newSeed(), first: g !== null && (c.alike ? W.ALIKE[g] : W.GROUPS[g]) ? +g + (c.alike ? W.BASE : 0) : undefined, alike: c.alike,
        ...mode === 'solo' && { kit: !!val('trio') }, ...mode !== 'solo' && { cap: +val('cap') || undefined, kit: val('cap') === 'kit', mix: val('cap') === 'mix' }, bank: c.bank, ...mode === 'duo' && { names: c.names }, ...mode === 'party' && { names: c.names, laps: c.laps, relay: c.relay } });
    };
    $('sound').onclick = e => { Z.set(!Z.on); e.currentTarget.textContent = soundText(); Z.play('guess'); };
    if (old) $('resume-match').onclick = () => { const m = store.load(); if (!m) return home(); gift = null; match = m; if (M.standings(m).done) final(); else enter(m.rounds.length - 1, true); };
  }
  window.addEventListener('hashchange', () => { if (!busy && app.querySelector('#go,#again-new,[data-riddle],[data-dash],[data-golf],[data-morph],[data-mates],[data-tale],[data-stroke],[data-table],[data-rest]')) { if (/^#[wcdtgsmpvojk]=/.test(location.hash)) home(); } });

  /* ---- 上手练习：走真正的作画台，但时间停住，也不碰存档 ---- */
  function rehearse() {
    const game = U.create(); onOther = null; people = SEAT;
    play(game, { guide: true, save: () => true, hide: () => {}, end: () => {
      const v = game.view(0), g = v.guesses[1], ps = v.boards[0].pieces; markSeen();
      page(`<section class="page"><h2 tabindex="-1">练完了</h2>
        <div class="results"><article class="result c0">${picture(ps, 0)}<div>● 你画的是<strong>1 房子</strong></div></article>
        <article class="result c1">${picture(v.boards[1].pieces, 1)}<div>▲ 甲画的是<strong>2 大树</strong>${g === undefined ? '你没有猜' : g === 1 ? '你猜中了' : `你猜成 ${g + 1} ${esc(v.words[g])}`}</div></article></div>
        <p>正式的一局会走表。画得像，别人才猜得中；猜得早，分才高。点错了可以撤销，选中的图元也能拖动。</p>
        <div class="foot"><button class="main" id="home">去开一局</button><button id="again">再练一遍</button></div></section>`);
      document.getElementById('home').onclick = guarded(home); document.getElementById('again').onclick = guarded(rehearse);
    } });
  }

  /* ---- 画谜：画几幅发给朋友，朋友看着图元一件件出现来猜。不碰存档，见 riddle.js ---- */
  const riddleText = list => { const n = sum(list.map(x => x.pieces.length)); return `抢画快猜：${list.length > 1 ? `我拼了 ${list.length} 样东西，一共 ${n} 件图元，看你能猜中几样？` : `我用 ${n} 件图元拼了一样东西，你看到第几件能猜出来？`} ${here() + Q.pack(list)}`; };
  /* 准备发出去的画。存着，免得没发就离开时白画；复制过链接就不再存，回首页时清空。 */
  const SACK = 'quhua.sack'; let posted = false, sack = []; try { sack = Q.tidy(JSON.parse(read(SACK, '[]'))); } catch { /* 坏了就当没有 */ }
  const setSack = list => { sack = Q.tidy(list); posted = false; write(SACK, JSON.stringify(sack)); };
  const nameList = list => list.map(x => esc(x.w)).join('、');
  /* 先挑一个词。朋友看到的就是这六个。at 有值时，画好后换掉准备发的第 at 幅。 */
  function compose(group, at) {
    if (at === undefined && sack.length >= Q.MAX) return outbox();
    onOther = null; people = SEAT; const i = group ?? Math.floor(Math.random() * W.GROUPS.length), g = W.GROUPS[i];
    page(`<section class="page" data-riddle><h2 tabindex="-1">挑一个词，画给朋友猜</h2>${at === undefined && sack.length ? `<div class="gift sack"><p>${posted ? '刚才发过' : '画好还没发'}的有 ${sack.length} 幅：${nameList(sack)}。新画的会和${sack.length > 1 ? '它们' : '它'}一起发。</p><div class="two"><button id="sack">先看看这${sack.length > 1 ? '些' : '幅'}</button><button id="dump">${sack.length > 1 ? '这些' : '这幅'}不要了</button></div></div>` : '<p>朋友会看到这六个词，还有你的画，图元按你摆放的先后一件件出现。</p>'}
      <h3>${esc(g.name)}</h3><div class="picks">${g.words.map((w, k) => `<button class="pick" data-word="${k}"><b>${k + 1}</b>${esc(w.name)}</button>`).join('')}</div>
      <button id="other">换一组词</button><p class="note">点了词就倒数 6 秒，然后有 90 秒来画。画得不满意可以重来。</p>
      <div class="foot"><button id="home">回首页</button></div></section>`);
    const $ = id => document.getElementById(id);
    app.querySelectorAll('[data-word]').forEach(b => { b.onclick = guarded(() => sketch(i, +b.dataset.word, at)); });
    $('other').onclick = () => { compose((i + 1 + Math.floor(Math.random() * (W.GROUPS.length - 1))) % W.GROUPS.length, at); };
    $('home').onclick = guarded(home);
    if ($('sack')) $('sack').onclick = guarded(outbox);
    if ($('dump')) $('dump').onclick = guarded(() => { const b = $('dump'); if (!b.dataset.armed) { b.dataset.armed = 1; b.textContent = '再点一次就丢掉'; return say(b.textContent); } setSack([]); compose(i); });
  }
  function sketch(group, word, at) {
    markSeen(); const game = G.createGame({ seed: newSeed(), group, targets: [word], alone: true, pace: 2 }); game.act(0, { type: 'start' });
    const back = () => at === undefined ? compose(group) : outbox();
    play(game, { seat: 0, loose: true, save: () => true, leave: back, end: () => {
      const { pieces } = game.view(0).boards[0], g = W.GROUPS[group];
      if (pieces.length) { const x = { g: g.id, w: g.words[word].name, p: M.packPics([pieces]), m: 1 }; setSack(at === undefined ? [...sack, x] : sack.map((o, i) => i === at ? x : o)); return outbox(); }
      page(`<section class="page" data-riddle><h2 tabindex="-1">这幅还是空的</h2><p>一件图元都没放，朋友没法猜。再画一次吧。</p><div class="foot"><button class="main" id="again">重画这个词</button><button id="back">${sack.length ? '看看画好的' : '换个词画'}</button><button id="home">回首页</button></div></section>`);
      document.getElementById('again').onclick = guarded(() => sketch(group, word, at)); document.getElementById('back').onclick = guarded(sack.length ? outbox : back); document.getElementById('home').onclick = guarded(home);
    } });
  }
  /* 准备发的画：看一眼，可以再添几幅，然后复制链接。 */
  function outbox(note = '') {
    if (!sack.length) return compose();
    onOther = null; people = SEAT; const list = sack.map(Q.open), n = list.length, x = list[0], full = n >= Q.MAX, stock = album().length;
    const tops = list.map(o => { const g = W.GROUPS[o.group]; return { ...A.rank(g.name, o.pieces, L.of(g.name))[0], words: g.words }; });
    const remark = (o, t) => { const name = esc(t.words[o.word].name), like = esc(t.words[t.word].name); return t.score < .6 ? `机器拿不准，觉得最像${like}，也只有 ${pct(t.score)}。${t.word === o.word ? '' : '朋友也许比它懂你。'}` : t.word === o.word ? `机器也觉得这是${name}，${pct(t.score)} 像。` : `机器看着更像${like}，${pct(t.score)} 像。朋友也许比它懂你。`; };
    const brief = (o, t) => t.score < .6 ? '机器拿不准' : t.word === o.word ? `机器认得 ${pct(t.score)}` : `机器看成${esc(t.words[t.word].name)}`;
    page(`<section class="page" data-riddle><h2 tabindex="-1">${n > 1 ? `准备发 ${n} 幅` : `你画的${nameList(sack)}`}</h2>${note ? `<p class="gift">${note}</p>` : ''}
      ${n > 1 ? `<div class="gallery sending">${list.map((o, i) => `<figure class="lesson">${picture(o.pieces, 0)}<figcaption>${i + 1}　${esc(sack[i].w)}<small>${brief(o, tops[i])}</small></figcaption><button data-drop="${i}" aria-label="拿掉第 ${i + 1} 幅${esc(sack[i].w)}">拿掉</button></figure>`).join('')}</div><p class="note">朋友照这个次序一幅幅猜，每幅从它那组的六个词里选，猜完看总数。链接里带着这些画，发出去就收不回来。</p>`
        : `${picture(x.pieces, 0, 'big')}<p>${remark(x, tops[0])}</p><p class="note">朋友要从这六个词里猜：${tops[0].words.map(w => esc(w.name)).join('、')}。链接里带着这幅画，发出去就收不回来。</p>`}
      <div class="foot"><button class="main" id="copy">复制链接，发给朋友猜</button><input id="link" type="text" readonly hidden aria-label="画谜链接，长按可复制">
        ${full ? `<p class="note">一条链接最多 ${Q.MAX} 幅，已经满了。</p>` : ''}<div class="${stock && !full ? 'two' : 'one'}">${full ? '' : '<button id="add">再画一幅一起发</button>'}${stock ? '<button id="stock">从画册里挑</button>' : ''}</div>
        ${n > 1 ? '' : sack[0].m ? '<div class="two"><button id="again">重画这个词</button><button id="other">换个词画</button></div>' : '<button id="other">不发这幅，另画一幅</button>'}<button id="home">回首页</button></div></section>`);
    const $ = id => document.getElementById(id), on = (id, f) => { if ($(id)) $(id).onclick = guarded(f); };
    on('copy', () => { posted = true; write(SACK, '[]'); copyOut(riddleText(list), $('copy'), $('link')); });
    on('add', () => compose()); on('stock', fromAlbum); on('again', () => sketch(x.group, x.word, 0)); on('other', () => compose(sack[0].m ? x.group : undefined, 0)); on('home', home);
    app.querySelectorAll('[data-drop]').forEach(b => { b.onclick = guarded(() => { const o = sack[+b.dataset.drop]; setSack(sack.filter(y => y !== o)); outbox(); say(`拿掉了${o.w}，还有 ${sack.length} 幅`); }); });
  }
  /* 从画册里挑几幅，加进准备发的画里；已经在里面的先标好，点掉就是拿走。 */
  function fromAlbum() {
    onOther = null; people = SEAT; const list = album(), shelf = B.pages(list).flatMap(g => g.words.filter(w => w.got).map(w => w.got)); let want = sack.slice();
    page(`<section class="page" data-riddle><h2 tabindex="-1">从画册里挑</h2><p>一条链接最多 ${Q.MAX} 幅。朋友按你点的先后来猜。</p>
      <div class="stamps">${shelf.map((x, i) => `<button class="stamp" data-pick="${i}"><svg class="c0" viewBox="-.15 -.15 6.3 6.3" role="img" aria-label="${describe(B.drawn(x))}">${inks(B.drawn(x))}</svg><span>${esc(x.w)}</span><b></b></button>`).join('')}</div>
      <div class="foot stick"><button class="main" id="done"></button></div></section>`);
    const show = () => {
      app.querySelectorAll('[data-pick]').forEach(b => { const k = want.findIndex(y => Q.same(y, shelf[+b.dataset.pick])); b.setAttribute('aria-pressed', k >= 0); b.setAttribute('aria-disabled', k < 0 && want.length >= Q.MAX); b.querySelector('b').textContent = k < 0 ? '' : k + 1; });
      const b = document.getElementById('done'); b.disabled = !want.length; b.textContent = want.length ? `就这 ${want.length} 幅${want.length >= Q.MAX ? '，已经满了' : ''}` : '先点一幅';
    };
    app.querySelectorAll('[data-pick]').forEach(b => { b.onclick = () => { const x = shelf[+b.dataset.pick], had = want.find(y => Q.same(y, x)); if (had) want = want.filter(y => y !== had); else if (want.length < Q.MAX) want.push(x); else return say(`最多 ${Q.MAX} 幅，先点掉一幅`); show(); }; });
    document.getElementById('done').onclick = guarded(() => { if (want.length !== sack.length || want.some((y, i) => !Q.same(y, sack[i]))) setSack(want); outbox(); });
    show();
  }
  /* 猜到哪里了。只记最近一条链接的，猜完就丢；刷新或先离开，再打开同一条链接能接着猜。 */
  const TRAIL = 'quhua.trail';
  const trail = q => { let t = null; try { t = JSON.parse(read(TRAIL, 'null')); } catch { /* 坏了就从头猜 */ } return Q.resume(q.list, t && t.h === Q.pack(q.list.map(r => ({ ...r, word: r.answer }))) ? t.logs : []); };
  const mark = (q, games) => write(TRAIL, JSON.stringify({ h: Q.pack(q.list.map(r => ({ ...r, word: r.answer }))), logs: games.map(g => g.log()) }));
  const forget = () => { quiz = null; write(TRAIL, 'null'); if (/^#g=/.test(location.hash)) clearHash(); };
  /* 猜朋友的画，接着还没猜完的那幅。 */
  function solve(q, games = trail(q)) {
    const k = games.findIndex(x => !x.view().done), n = q.list.length; if (k < 0) return tally(q, games);
    onOther = null; people = SEAT; const r = q.list[k], g = games[k]; let pick = null;
    const left = v => v.wrong.length ? v.left > 1 ? `还能猜错 ${v.left - 1} 次。` : '这是最后一次机会。' : `可以猜错 ${Q.CHANCES - 1} 次。`;
    page(`<section class="page guess" data-riddle><div class="bar"><h2 tabindex="-1">${n > 1 ? `第 ${k + 1}/${n} 幅是什么？` : '朋友画的是什么？'}</h2><button id="later">先不猜</button></div><p class="note" id="tip" aria-live="polite">${g.log() ? '接着刚才的猜。' : '看得越少就猜中，越有默契。'}${left(g.view())}</p><div id="film"></div>
      <div class="reel"><span id="step"></span><button id="more">再看一件</button></div>
      <div class="picks">${r.words.map((w, i) => `<button class="pick" data-word="${i}"><b>${i + 1}</b>${esc(w)}<small></small></button>`).join('')}</div>
      <button class="main" id="submit"></button></section>`);
    const $ = id => document.getElementById(id);
    const show = () => {
      const v = g.view(); setHTML($('film'), theirPic(v.pieces, 0, 'big')); $('step').textContent = `第 ${v.seen} 件，共 ${v.all} 件`; $('more').disabled = v.seen >= v.all;
      app.querySelectorAll('[data-word]').forEach(b => { const w = +b.dataset.word, out = v.wrong.includes(w); b.setAttribute('aria-disabled', out); b.setAttribute('aria-pressed', pick === w); b.querySelector('small').textContent = out ? '不是它' : ''; });
      $('submit').disabled = pick === null; $('submit').textContent = pick === null ? '先选一个词' : `确定猜 ${pick + 1} ${r.words[pick]}`;
    };
    $('later').onclick = guarded(home); // 链接留着，首页还能再点“接着猜”
    $('more').onclick = () => { if (g.more()) { mark(q, games); Z.play('drop'); show(); } };
    app.querySelectorAll('[data-word]').forEach(b => { b.onclick = () => { const w = +b.dataset.word; if (g.view().wrong.includes(w)) return; pick = pick === w ? null : w; show(); }; });
    $('submit').onclick = guarded(() => {
      if (pick === null) return; const w = pick, before = g.view(), { hit } = g.guess(w); pick = null; mark(q, games); Z.play(hit ? 'good' : 'bad'); const v = g.view(); if (v.done) return solved(q, games, k);
      $('tip').textContent = `不是${r.words[w]}。${v.seen > before.seen ? '多给你看一件，' : ''}${left(v)}`; show();
    });
    show();
  }
  const mistaken = (r, v) => v.wrong.map(w => r.words[w]).join('、');
  const tellHow = (r, v) => { const how = v.hit ? `看到第 ${v.seen} 件就猜中了，一共 ${v.all} 件${v.wrong.length ? `，之前猜错 ${v.wrong.length} 次` : ''}` : `猜了 ${v.wrong.length} 次都没中，还以为是${mistaken(r, v)}`; return v.hit && v.seen === v.all ? how.replace('就猜中了，一共', '才猜中，一共') : how; };
  const replyKeys = '<button class="main" id="reply">我也画一幅，给朋友猜</button><button id="tell">把结果告诉朋友</button><input id="link" type="text" readonly hidden aria-label="要发的话，长按可复制"><button id="home">去首页，玩完整的一局</button>';
  function wireReply(text) { const $ = id => document.getElementById(id); $('reply').onclick = guarded(() => compose()); $('home').onclick = guarded(home); $('tell').onclick = guarded(() => copyOut(text, $('tell'), $('link'))); }
  /* 猜完一幅：看答案，再去下一幅或看总数。 */
  function solved(q, games, k) {
    const r = q.list[k], v = games[k].view(), n = q.list.length, name = r.words[r.answer], how = tellHow(r, v), last = games.every(g => g.view().done); if (n === 1) forget();
    page(`<section class="page" data-riddle>${n > 1 ? `<p class="note">第 ${k + 1} 幅，共 ${n} 幅；到现在猜中 ${games.filter(g => g.view().hit).length} 幅</p>` : ''}<h2 tabindex="-1">${v.hit ? '猜中了' : '没猜出来'}，是${esc(name)}</h2><article class="reveal">${theirPic(v.pieces, 0, 'big')}</article><p>你${esc(how)}。</p>
      <div class="foot">${n === 1 ? replyKeys : `<button class="main" id="next">${last ? '看总数' : '猜下一幅'}</button>${last ? '' : '<button id="later">先猜到这里</button>'}`}</div></section>`);
    if (v.hit) burst();
    if (n === 1) return wireReply(`你画的${name}，我${how}。`);
    document.getElementById('next').onclick = guarded(() => solve(q, games)); if (!last) document.getElementById('later').onclick = guarded(home);
  }
  /* 几幅都猜完了：看总数。 */
  function tally(q, games) {
    forget(); onOther = null; people = SEAT; const vs = games.map(g => g.view()), n = vs.length, hits = vs.filter(v => v.hit), few = sum(hits.map(v => v.seen)), all = sum(hits.map(v => v.all)), names = q.list.map(r => r.words[r.answer]);
    page(`<section class="page" data-riddle><h2 tabindex="-1">${n} 幅${hits.length === n ? '全猜中了' : hits.length ? `猜中 ${hits.length} 幅` : '都没猜中'}</h2><p>${hits.length ? `猜中的${hits.length > 1 ? '那几幅' : '那幅'}一共 ${all} 件图元，你看了 ${few} 件。` : '朋友的画法和你想的不太一样，回几幅让朋友也猜猜。'}</p>
      <div class="gallery">${q.list.map((r, i) => `<figure class="lesson">${theirPic(vs[i].pieces, 0)}<figcaption>${esc(names[i])}<small>${vs[i].hit ? `✓ 第 ${vs[i].seen}/${vs[i].all} 件猜中` : `✕ 以为是${esc(mistaken(r, vs[i]))}`}</small></figcaption></figure>`).join('')}</div>
      <div class="foot">${replyKeys}</div></section>`);
    wireReply(`你画的 ${n} 幅，我${hits.length ? `猜中 ${hits.length} 幅` : '一幅都没猜中'}：${q.list.map((r, i) => `${names[i]}${vs[i].hit ? `看到第 ${vs[i].seen} 件猜中` : `没猜出，还以为是${mistaken(r, vs[i])}`}`).join('；')}。`);
  }

  /* ---- 看图连猜：题库里的画一件件出现，点一下就交，见 dash.js。不碰存档，离开就算结束 ---- */
  const DASH = 'quhua.dash', DASHED = 'quhua.dashed', DASHTWIN = 'quhua.dashtwin', DASHSET = 'quhua.dashset'; // 最好成绩；玩过的几批题，重玩的不算最好成绩；撞脸词的最好成绩；上次选的哪种词
  function dashBest(twin) { try { return X.tidy(JSON.parse(read(twin ? DASHTWIN : DASH, 'null'))); } catch { return null; } }
  const dashed = () => { try { const l = JSON.parse(read(DASHED, '[]')); return Array.isArray(l) ? l : []; } catch { return []; } };
  const hearts = n => `<span class="hearts" role="img" aria-label="还能错 ${n} 次">${'♥'.repeat(n)}<i>${'♡'.repeat(X.LIVES - n)}</i></span>`;
  function dashIntro(foe) {
    onOther = null; people = SEAT; const twin = () => foe ? foe.version === X.TWIN : !!(app.querySelector('[name=set]:checked') || {}).value;
    page(`<section class="page" data-dash><h2 tabindex="-1">看图连猜</h2>${foe ? `<p class="gift">朋友得了 ${foe.score} 分，题目一模一样。</p>` : ''}
      <ol class="rules"><li>画会一件件出现，看出来就点那个词，点一下就交。</li><li>没看全就猜中得 ${X.EARLY} 分，看全了才猜中得 ${X.LATE} 分。</li><li>猜错或超时丢一颗心，三颗心丢完就结束。越往后越快，画也越简单。</li></ol>
      ${foe ? '' : `<h3 id="set-title">猜什么词</h3>${options('set', [['', '普通词', '六个各不相同'], [1, '撞脸词', '六个都长得像']], read(DASHSET, ''))}`}<p id="top"></p>
      <div class="foot"><button class="main" id="start">开始</button>${foe ? '' : '<div class="two"><button id="calm">先练练，不限时</button>'}<button id="home">回首页</button>${foe ? '' : '</div>'}</div></section>`);
    const tops = () => { const t = dashBest(twin()); setHTML(document.getElementById('top'), `${twin() ? '<span id="twin">撞脸的六个词，头两笔都差不多，抢早了容易错。</span>' : ''}${t ? `你的最好成绩：<b>${t.score} 分</b>，猜中 ${t.hits} 幅。` : ''}`); }; tops();
    app.querySelectorAll('[name=set]').forEach(i => { i.onchange = () => { write(DASHSET, i.value); tops(); }; });
    document.getElementById('start').onclick = guarded(() => rush(foe, false, twin())); document.getElementById('home').onclick = guarded(home);
    if (!foe) document.getElementById('calm').onclick = guarded(() => rush(null, true, twin()));
  }
  function rush(foe, calm, twin) {
    markSeen(); const fixed = params.get('seed'), seed = foe ? foe.seed : fixed !== null && /^\d+$/.test(fixed) ? +fixed >>> 0 : newSeed(), g = X.create(seed, calm, foe ? foe.version : twin ? X.TWIN : undefined), again = dashed().includes(seed), before = dashBest(twin);
    if (!calm) write(DASHED, JSON.stringify([...dashed().filter(x => x !== seed), seed].slice(-50)));
    let clock = null, halted = false, auto = 0, best = false; const now = () => clock.read(), restart = () => { clock = K.createClock(() => performance.now()); }; restart();
    page(`<section class="page guess rush" data-rush><div class="bar"><span id="lives"></span><b id="score"></b><button id="stop">不玩了</button></div><div class="fuse" aria-hidden="true"${calm ? ' hidden' : ''}><i></i></div><div id="film"></div>
      <p id="tip" aria-live="polite"></p><div class="picks">${'012345'.split('').map(i => `<button class="pick" data-word="${i}"><b>${+i + 1}</b><span></span></button>`).join('')}</div><button class="main" id="on"></button></section>`);
    const $ = q => app.querySelector(q), keys = [...app.querySelectorAll('[data-word]')], fuse = $('.fuse i'), on = $('#on');
    const show = () => {
      const v = g.view(now()), t = v.told;
      setHTML($('#lives'), calm ? `<b>${v.k + 1}/${X.CALM}</b>` : hearts(v.lives)); $('#score').textContent = v.score + ' 分'; fuse.style.transform = `scaleX(${t ? 0 : v.left})`; fuse.classList.toggle('late', v.left < .3);
      setHTML($('#film'), halted ? '<div class="big veil">停住了</div>' : `<svg class="big c0" viewBox="-.15 -.15 6.3 6.3" role="img" aria-label="${describe(v.pieces)}">${inks(v.pieces)}</svg>`);
      const tip = halted ? '画和时间都停着。' : !t ? `第 ${v.k + 1} 幅，${v.groupName}` : t.hit ? `猜中 +${t.gain}${t.early ? '，没看全就认出来了' : ''}${v.chain > 2 ? `，连中 ${v.chain} 次` : ''}` : `${t.word === null ? '时间到' : `不是${v.words[t.word]}`}，是${v.words[t.answer]}`;
      if ($('#tip').textContent !== tip) $('#tip').textContent = tip; $('#tip').className = t ? t.hit ? 'yes' : 'no' : '';
      keys.forEach((b, i) => { if (b.lastChild.textContent !== v.words[i]) b.lastChild.textContent = v.words[i]; b.classList.toggle('right', !!t && t.answer === i); b.classList.toggle('wrong', !!t && !t.hit && t.word === i); b.setAttribute('aria-disabled', halted || !!t); });
      on.classList.toggle('idle', !halted && !(t && !t.hit)); on.disabled = on.classList.contains('idle'); on.textContent = halted ? '继续' : v.over ? '看成绩' : '下一幅';
    };
    const next = () => { clearTimeout(auto); if (g.next()) { restart(); show(); } else finish(); };
    const told = r => {
      if (!r) return; const v = g.view(0); Z.play(r.hit ? 'good' : 'bad');
      if (!calm && !again && v.score && (!before || v.score > before.score)) { best = true; write(twin ? DASHTWIN : DASH, JSON.stringify({ score: v.score, hits: v.hits })); } // 随时记下，中途关掉也不丢
      if (r.hit) { if (v.chain % 5 === 0) burst(); auto = setTimeout(next, 900); } show(); if (!r.hit) on.focus({ preventScroll: true });
    };
    const finish = () => dashOver(g, foe, { again, best, before, twin });
    const answer = i => { if (halted || now() < 350) return; told(g.guess(i, now())); }; // 刚换题时手可能还在点上一题
    keys.forEach((b, i) => { b.onclick = () => answer(i); });
    on.onclick = () => { if (halted) { halted = false; clock.resume(); show(); } else if (g.view(0).told) next(); };
    $('#stop').onclick = guarded(() => g.view(0).hits || g.view(0).missed.length ? finish() : home());
    const timer = setInterval(() => { if (halted || g.view(0).told) return; const r = g.tick(now()); r ? told(r) : show(); }, 50);
    const hide = () => { if (document.hidden && !halted && !g.view(0).told) { clock.pause(); halted = true; show(); } }, press = e => { if (/^[1-6]$/.test(e.key) && !e.repeat) answer(+e.key - 1); };
    document.addEventListener('visibilitychange', hide); document.addEventListener('keydown', press);
    stopRound = () => { clearInterval(timer); clearTimeout(auto); document.removeEventListener('visibilitychange', hide); document.removeEventListener('keydown', press); };
    show();
  }
  function dashOver(g, foe, { again, best, before, twin }) {
    const v = g.view(0), diff = foe && v.score - foe.score, title = g.calm ? '练完了' : foe ? diff > 0 ? `赢了，比朋友多 ${diff} 分` : diff ? `差朋友 ${-diff} 分` : '和朋友打平' : X.rank(v.score);
    page(`<section class="page" data-dash><h2 tabindex="-1">${title}</h2><p class="tally"><b>${v.score}</b> 分</p><p>猜中 ${v.hits} 幅${v.top > 1 ? `，最长连中 ${v.top} 次` : ''}。${g.calm ? '练习不算最好成绩。' : best ? `<b>新的最好成绩</b>${before ? `，原来是 ${before.score} 分` : ''}。` : again ? '这批题你玩过，不算最好成绩。' : before ? `最好成绩是 ${before.score} 分。` : ''}</p>
      ${v.missed.length ? `<h3>没猜出来的</h3><div class="stamps">${v.missed.map(m => `<figure class="stamp"><svg class="c0" viewBox="-.15 -.15 6.3 6.3" role="img" aria-label="${describe(m.pieces)}">${inks(m.pieces)}</svg><figcaption><strong>${esc(m.words[m.answer])}</strong><small>${m.said === null ? '超时' : '猜成' + esc(m.words[m.said])}</small></figcaption></figure>`).join('')}</div>` : ''}
      <div class="foot"><button class="main" id="again">${g.calm ? '来一把限时的' : '再来一把，换新题'}</button>${g.calm ? '<button id="calm">再练一把</button>' : v.score ? '<button id="copy">叫朋友猜同样的题，比比谁高</button><input id="link" type="text" readonly hidden aria-label="连猜链接，长按可复制">' : ''}<button id="home">回首页</button></div></section>`);
    const $ = id => document.getElementById(id); $('again').onclick = guarded(() => rush(null, false, twin)); $('home').onclick = guarded(home); if (g.calm) $('calm').onclick = guarded(() => rush(null, true, twin));
    if ($('copy')) $('copy').onclick = guarded(() => copyOut(`抢画快猜的看图连猜${twin ? '（撞脸词）' : ''}，我得了 ${v.score} 分，猜中 ${v.hits} 幅。同样的题，你能超过吗？ ${here() + X.pack(g.seed, v.score, g.version)}`, $('copy'), $('link')));
    if (best || diff > 0) burst(2);
  }
  /* ---- 省着画：不限时，用尽量少的图元让甲乙认出来，见 golf.js。一个人画，或两人轮流各放一件。不碰整局的存档 ---- */
  const GOLF = 'quhua.golf', GOLFED = 'quhua.golfed', GOLFBEST = ['quhua.golfbest', 'quhua.golfhard']; // 画到哪了；画过的几批题，重画的不算最好成绩；两档的最好成绩
  const golfNow = () => { try { const s = O.tidy(JSON.parse(read(GOLF, 'null'))); return s && !O.over(s) ? s : null; } catch { return null; } };
  const golfBest = tough => O.best(+read(GOLFBEST[tough ? 1 : 0], '')), golfed = () => { try { const l = JSON.parse(read(GOLFED, '[]')); return Array.isArray(l) ? l : []; } catch { return []; } };
  const golfKeep = s => write(GOLF, JSON.stringify(O.over(s) ? null : s)), foeOf = s => s.foe ? O.unpack(s.foe) : null, holesOf = s => O.holes(s.seed, s.tough);
  const GOLF_WAYS = [['', '平常', '有一个认出来就行'], [1, '挑剔', '两个都要认出来']];
  const plain = (ps, seat = 0, cls = '') => `<svg class="${cls} c${seat}" viewBox="-.15 -.15 6.3 6.3" role="img" aria-label="${describe(ps)}">${inks(ps)}</svg>`;
  const costText = d => d.ok ? `${d.n} 件${d.miss ? `，没认出来 ${d.miss} 次` : ''}` : '没认出来';
  function golfIntro(foe) {
    onOther = null; people = SEAT; const old = golfNow(), par = foe && O.parOf(foe.seed, foe.tough), start = old ? old.tough : golfBest(1) ? 1 : '';
    page(`<section class="page" data-golf><h2 tabindex="-1">省着画</h2>${foe ? `<p class="gift">${foe.tough ? '挑剔档：甲和乙<b>两个都</b>要认出来才过关。' : ''}朋友五题一共记了 ${foe.total} 件，题目一模一样。每题过了就能看到朋友怎么画。</p>` : ''}
      <div class="talk">${[1, 2].map(s => `<p class="c${s}">${face(s, 'so')}<span><b>${SEAT[s].name}：</b>${s === 1 ? '画两下我就敢猜。' : '我得看清楚了才说。'}</span></p>`).join('')}</div>
      <ol class="rules"><li>五个词，不限时。用图元拼出来，点“给他们看”，${foe ? foe.tough ? '甲和乙都认出来才过关' : '甲或乙有一个认出来就过关' : '认出来就过关'}。</li><li>用几件就记几件。看了没认出来，多记一件，可以接着改。</li><li>合计越少越好。两个人玩就轮流各放一件，别商量。</li></ol>
      ${foe ? `<p>参考：甲记得的画法，五题合计 ${par} 件。</p>` : `<h3 id="tough-title">怎么算过关</h3>${options('tough', GOLF_WAYS, start || '')}<p class="note" id="golftop" aria-live="polite"></p>`}
      <div class="foot">${old ? `<button class="main" id="on">接着画第 ${old.done.length + 1} 题${[old.tough && '挑剔', old.two && '两人轮流'].filter(Boolean).map((t, i) => (i ? '，' : '（') + t).join('')}${old.tough || old.two ? '）' : ''}</button>${foe ? '<p class="note">开始和朋友比，没画完的这一把就不留了。</p>' : ''}` : ''}<button${old ? '' : ' class="main"'} id="one">一个人画${old ? '，重新开始' : ''}</button><button id="pair">两个人轮流放${old ? '，重新开始' : ''}</button><button id="home">回首页</button></div></section>`);
    const $ = id => document.getElementById(id), fixed = params.get('seed'), tough = () => foe ? foe.tough : app.querySelector('[name=tough]:checked').value ? 1 : 0, begin = two => { markSeen(); const s = O.create(foe ? foe.seed : fixed !== null && /^\d+$/.test(fixed) ? +fixed >>> 0 : newSeed(), two, foe ? foe.hash : '', tough()); golfKeep(s); golfPlay(s); };
    $('one').onclick = guarded(() => begin(false)); $('pair').onclick = guarded(() => begin(true)); $('home').onclick = guarded(home);
    if (old) $('on').onclick = guarded(() => golfPlay(old));
    const best = () => { const t = tough(), n = golfBest(t); $('golftop').textContent = n ? `这一档的最好成绩：${n} 件` : t ? '乙看得细，少一件都可能不认。题目也更广，有厨房、海边、小吃和电器。' : '甲性子急，画个大概他就敢猜。'; };
    if (!foe) { best(); app.querySelectorAll('[name=tough]').forEach(i => { i.onchange = best; }); }
  }
  function golfPlay(s) {
    const { group, word } = holesOf(s)[s.done.length], game = G.createGame({ seed: s.seed, group, targets: [word], alone: true });
    onOther = null; people = s.two ? peopleOf({ mode: 'duo', names: pair() }) : SEAT; game.act(0, { type: 'start' }); game.advanceTo(0); O.ink(s.p).forEach(({ shape, x, y, size, rot }) => game.act(0, { type: 'add', shape, x, y, size, rot }, 0));
    const pieces = () => game.view(0).boards[0].pieces, credits = () => window.QH.party.creditsOf(game, [0, 1]), done = says => { golfKeep(s); const d = s.done[s.done.length - 1]; if (d.ok) golfCollect(group, word, d); golfHole(s, says); };
    play(game, { seat: 0, hide: () => {}, leave: home, save: () => { s.p = O.pen(pieces()); golfKeep(s); return true; }, golf: {
      drawers: s.two ? [0, 1] : [0], turn: () => credits().turn, tag: ps => { if (!s.two) return ps; const { by } = credits(); return ps.map(p => ({ ...p, by: by[p.id] })); },
      title: `第 ${s.done.length + 1} 题，共 ${O.HOLES} 题${s.tough ? '，挑剔' : ''}`, tough: s.tough, cost: () => Math.min(O.MOST, pieces().length + s.miss), miss: () => s.miss,
      show: () => { const r = O.show(s, pieces()); if (r.ok) { golfKeep(s); if (r.hit) done(r.says); } return r; }, skip: () => { O.skip(s, pieces()); done(null); }
    } });
  }
  /* 认出来的画也进画册，只补还没有的词，不换掉原来的。 */
  let newly = '';
  function golfCollect(group, word, d) {
    const g = W.GROUPS[group], w = g.words[word].name, list = album(); newly = ''; if (list.some(b => b.g === g.id && b.w === w)) return;
    const next = B.add(list, [{ g: g.id, w, p: d.p, s: d.miss ? 0 : 1 }]).list; write(ALBUM, JSON.stringify(next)); if (album().length === next.length) newly = w;
  }
  const quote = (h, says) => says.map(x => `<p class="c${x.seat}">${face(x.seat, x.hit ? 'good' : 'bad')}<span><b>${SEAT[x.seat].name}：</b>${x.hit ? `是${esc(W.GROUPS[h.group].words[h.word].name)}！` : x.word === h.word ? '有点像，我还不敢说。' : '我没看出来。'}</span></p>`).join('');
  function golfHole(s, says) {
    const k = s.done.length - 1, h = holesOf(s)[k], d = s.done[k], name = W.GROUPS[h.group].words[h.word].name, par = O.thrifty(h.group, h.word, s.tough), foe = foeOf(s), theirs = foe && foe.done[k], last = O.over(s), diff = O.costOf(d) - par.length;
    page(`<section class="page" data-golf><p class="note">第 ${k + 1} 题，共 ${O.HOLES} 题</p><h2 tabindex="-1">${!d.ok ? `跳过${esc(name)}，记 ${O.MOST} 件` : `${esc(name)}过关，记 ${O.costOf(d)} 件`}</h2>
      ${says ? `<div class="talk">${quote(h, says)}</div>` : ''}
      <div class="looks golfed"><figure class="look">${plain(O.ink(d.p), 0, 'proto')}<figcaption><b>${s.two ? '你们画的' : '你画的'}</b><br>${costText(d)}</figcaption></figure>${foe ? `<figure class="look">${plain(foe.pics[k], 1, 'proto')}<figcaption><b>朋友画的</b><br>${costText(theirs)}</figcaption></figure>` : ''}<figure class="look">${plain(par, 5, 'proto')}<figcaption><b>甲记得的</b><br>${par.length} 件</figcaption></figure></div>
      ${d.ok && diff < 0 ? '<p><b>比甲记得的还省。</b></p>' : d.ok && !diff ? '<p>和甲记得的一样省。</p>' : ''}${newly && d.ok ? `<p class="gift">新收进画册：<b>${esc(newly)}</b></p>` : ''}
      <p>到现在一共 <b>${O.total(s.done)}</b> 件${foe ? `，朋友这时是 ${O.total(foe.done.slice(0, k + 1))} 件` : ''}。</p>
      <div class="foot"><button class="main" id="next">${last ? '看总数' : '下一题'}</button>${last ? '' : '<button id="home">先到这里，下次接着画</button>'}</div></section>`);
    newly = ''; Z.play(d.ok ? 'good' : 'bad'); if (d.ok) burst();
    document.getElementById('next').onclick = guarded(() => last ? golfOver(s) : golfPlay(s)); if (!last) document.getElementById('home').onclick = guarded(home);
    if (last) golfRecord(s);
  }
  /* 最后一题一过就记，免得没点“看总数”就丢了。 */
  function golfRecord(s) {
    const list = golfed(), before = golfBest(s.tough), n = O.total(s.done), id = s.tough ? s.seed + 'h' : s.seed; s.again = list.includes(id); s.before = before; s.best = !s.again && n < O.HOLES * O.MOST && (!before || n < before);
    write(GOLFED, JSON.stringify([...list.filter(x => x !== id), id].slice(-50))); if (s.best) write(GOLFBEST[s.tough], String(n));
  }
  function golfOver(s) {
    const n = O.total(s.done), par = O.parOf(s.seed, s.tough), foe = foeOf(s), diff = foe && foe.total - n, hs = holesOf(s), word = h => esc(W.GROUPS[h.group].words[h.word].name);
    page(`<section class="page" data-golf><h2 tabindex="-1">${foe ? diff > 0 ? `赢了，比朋友省 ${diff} 件` : diff ? `比朋友多用 ${-diff} 件` : '和朋友一样省' : O.rank(n, par)}</h2><p class="tally"><b>${n}</b> 件</p>
      <p>${s.tough ? '挑剔档。' : ''}甲记得的画法合计 ${par} 件。${s.best ? `<b>新的最好成绩</b>${s.before ? `，原来是 ${s.before} 件` : ''}。` : s.again ? '这批题你画过，不算最好成绩。' : s.before ? `最好成绩是 ${s.before} 件。` : ''}</p>
      ${foe ? `<div class="twins"><p class="note">左边是${s.two ? '你们' : '你'}画的，右边是朋友画的。</p>${hs.map((h, i) => `<figure class="twin"><figcaption>${word(h)}</figcaption><div>${plain(O.ink(s.done[i].p))}记 ${O.costOf(s.done[i])} 件</div><div>${plain(foe.pics[i], 1)}记 ${O.costOf(foe.done[i])} 件</div></figure>`).join('')}</div>` : `<div class="stamps">${hs.map((h, i) => `<figure class="stamp">${plain(O.ink(s.done[i].p))}<figcaption><strong>${word(h)}</strong><small>记 ${O.costOf(s.done[i])} 件</small></figcaption></figure>`).join('')}</div>`}
      <div class="foot"><button class="main" id="again">再来一把，换新题</button><button id="copy">叫朋友画同样的题，比比谁省</button><input id="link" type="text" readonly hidden aria-label="省着画链接，长按可复制"><button id="home">回首页</button></div></section>`);
    const $ = id => document.getElementById(id); $('again').onclick = guarded(() => golfIntro()); $('home').onclick = guarded(home);
    $('copy').onclick = guarded(() => copyOut(`抢画快猜的省着画${s.tough ? '（挑剔档）' : ''}，五个词我一共记了 ${n} 件。同样的题，你能更省吗？ ${here() + O.pack(s)}`, $('copy'), $('link')));
    if (s.best || diff > 0) burst(2);
  }

  /* ---- 变一变：把现成的画改动最少的几处，让甲乙认成另一样，见 morph.js。画板和省着画共用，不碰整局的存档 ---- */
  const MORPH = 'quhua.morph', MORPHED = 'quhua.morphed', MORPHBEST = 'quhua.morphbest'; // 改到哪了；做过的几批题；最好成绩
  const morphNow = () => { try { const s = V.tidy(JSON.parse(read(MORPH, 'null'))); return s && !V.over(s) ? s : null; } catch { return null; } };
  const morphBest = () => V.best(+read(MORPHBEST, '')), morphed = () => { try { const l = JSON.parse(read(MORPHED, '[]')); return Array.isArray(l) ? l : []; } catch { return []; } };
  const morphKeep = s => write(MORPH, JSON.stringify(V.over(s) ? null : s)), morphFoe = s => s.foe ? V.unpack(s.foe) : null;
  const fixText = d => d.ok ? `改了 ${d.n} 处${d.miss ? `，没认出来 ${d.miss} 次` : ''}` : '跳过了';
  function morphIntro(foe) {
    onOther = null; people = SEAT; const old = morphNow(), demo = V.demo;
    page(`<section class="page" data-morph><h2 tabindex="-1">变一变</h2>${foe ? `<p class="gift">朋友五题一共记了 ${foe.total} 处，题目一模一样。每题过了就能看到朋友怎么改。</p>` : ''}
      <p>画已经画好了，你来动手脚：改几处，让甲和乙都把它认成另一样东西。</p>
      <div class="looks golfed"><figure class="look">${plain(demo.start, 5, 'proto')}<figcaption>原来是<b>${esc(demo.from.name)}</b></figcaption></figure><figure class="look">${plain(demo.best, 0, 'proto')}<figcaption>改 ${demo.par} 处，成了<b>${esc(demo.to.name)}</b></figcaption></figure></div>
      <ol class="rules"><li>五题，不限时。改好了点“给他们看”，两个都认出来才过关。</li><li>一件图元挪了、转了、变大变小，都只算一处；去掉一件、添上一件，各算一处。改回原样就不算。</li><li>看了没认出来，多记一处。合计越少越好。</li></ol>
      ${!foe && morphBest() ? `<p class="note">最好成绩：${morphBest()} 处</p>` : ''}
      <div class="foot">${old ? `<button class="main" id="on">接着改第 ${old.done.length + 1} 题</button>${foe ? '<p class="note">开始和朋友比，没改完的这一把就不留了。</p>' : ''}` : ''}<button${old ? '' : ' class="main"'} id="one">${foe ? '开始和朋友比' : old ? '重新开始，换新题' : '开始'}</button><button id="home">回首页</button></div></section>`);
    const $ = id => document.getElementById(id), fixed = params.get('seed');
    $('one').onclick = guarded(() => { markSeen(); const s = V.create(foe ? foe.seed : fixed !== null && /^\d+$/.test(fixed) ? +fixed >>> 0 : newSeed(), foe ? foe.hash : ''); morphKeep(s); morphPlay(s); });
    $('home').onclick = guarded(home); if (old) $('on').onclick = guarded(() => morphPlay(old));
  }
  function morphPlay(s) {
    const h = V.now(s), game = G.createGame({ seed: s.seed, group: h.to.group, targets: [h.to.word], alone: true });
    onOther = null; people = SEAT; game.act(0, { type: 'start' }); game.advanceTo(0); V.ink(s.p).forEach(({ shape, x, y, size, rot }) => game.act(0, { type: 'add', shape, x, y, size, rot }, 0));
    const pieces = () => game.view(0).boards[0].pieces, done = says => { morphKeep(s); morphHole(s, says); };
    play(game, { seat: 0, hide: () => {}, leave: home, save: () => { s.p = V.pen(pieces()); morphKeep(s); return true; }, golf: {
      drawers: [0], turn: () => 0, tag: ps => ps, from: h.from.name, unit: '处', most: V.MOST, title: `第 ${s.done.length + 1} 题，共 ${V.HOLES} 题`,
      cost: () => Math.min(V.MOST, V.changes(h.start, V.ink(V.pen(pieces()))) + s.miss), miss: () => s.miss,
      show: () => { const r = V.show(s, pieces()); if (r.ok) { morphKeep(s); if (r.hit) done(r.says); } return r; }, skip: () => { V.skip(s, pieces()); done(null); },
      reset: () => { s.p = V.pen(h.start); morphKeep(s); morphPlay(s); }
    } });
  }
  function morphHole(s, says) {
    const k = s.done.length - 1, h = V.holes(s.seed)[k], d = s.done[k], foe = morphFoe(s), last = V.over(s), diff = V.costOf(d) - h.par, to = esc(h.to.name);
    page(`<section class="page" data-morph><p class="note">第 ${k + 1} 题，共 ${V.HOLES} 题</p><h2 tabindex="-1">${d.ok ? `${esc(h.from.name)}变成了${to}，记 ${V.costOf(d)} 处` : `跳过，记 ${V.MOST} 处`}</h2>
      ${says ? `<div class="talk">${quote(h.to, says)}</div>` : ''}
      <div class="looks golfed morphed"><figure class="look">${plain(h.start, 5, 'proto')}<figcaption><b>原来的${esc(h.from.name)}</b></figcaption></figure><figure class="look">${plain(V.ink(d.p), 0, 'proto')}<figcaption><b>你改的</b><br>${fixText(d)}</figcaption></figure>${foe ? `<figure class="look">${plain(V.ink(foe.done[k].p), 1, 'proto')}<figcaption><b>朋友改的</b><br>${fixText(foe.done[k])}</figcaption></figure>` : ''}<figure class="look">${plain(h.best, 5, 'proto')}<figcaption><b>甲会这样改</b><br>${h.par} 处</figcaption></figure></div>
      ${d.ok && diff < 0 ? '<p><b>比甲改得还少。</b></p>' : d.ok && !diff ? '<p>和甲改得一样少。</p>' : ''}
      <p>到现在一共 <b>${V.total(s.done)}</b> 处${foe ? `，朋友这时是 ${V.total(foe.done.slice(0, k + 1))} 处` : ''}。</p>
      <div class="foot"><button class="main" id="next">${last ? '看总数' : '下一题'}</button>${last ? '' : '<button id="home">先到这里，下次接着改</button>'}</div></section>`);
    Z.play(d.ok ? 'good' : 'bad'); if (d.ok) burst();
    document.getElementById('next').onclick = guarded(() => last ? morphOver(s) : morphPlay(s)); if (!last) document.getElementById('home').onclick = guarded(home);
    if (last) { // 最后一题一过就记，免得没点“看总数”就丢了
      const list = morphed(), before = morphBest(), n = V.total(s.done); s.again = list.includes(s.seed); s.before = before; s.best = !s.again && !!V.best(n) && (!before || n < before);
      write(MORPHED, JSON.stringify([...list.filter(x => x !== s.seed), s.seed].slice(-50))); if (s.best) write(MORPHBEST, String(n));
    }
  }
  function morphOver(s) {
    const n = V.total(s.done), par = V.parOf(s.seed), foe = morphFoe(s), diff = foe && foe.total - n, hs = V.holes(s.seed);
    page(`<section class="page" data-morph><h2 tabindex="-1">${foe ? diff > 0 ? `赢了，比朋友少改 ${diff} 处` : diff ? `比朋友多改 ${-diff} 处` : '和朋友改得一样少' : V.rank(n, par)}</h2><p class="tally"><b>${n}</b> 处</p>
      <p>甲的改法合计 ${par} 处。${s.best ? `<b>新的最好成绩</b>${s.before ? `，原来是 ${s.before} 处` : ''}。` : s.again ? '这批题你做过，不算最好成绩。' : s.before ? `最好成绩是 ${s.before} 处。` : ''}</p>
      <div class="twins"><p class="note">左边是${foe ? '你改的，右边是朋友改的' : '原来的，右边是你改的'}。</p>${hs.map((h, i) => { const mine = plain(V.ink(s.done[i].p)); return `<figure class="twin"><figcaption>${esc(h.from.name)}→${esc(h.to.name)}</figcaption>${foe ? `<div>${mine}记 ${V.costOf(s.done[i])} 处</div><div>${plain(V.ink(foe.done[i].p), 1)}记 ${V.costOf(foe.done[i])} 处</div>` : `<div>${plain(h.start, 5)}${esc(h.from.name)}</div><div>${mine}记 ${V.costOf(s.done[i])} 处</div>`}</figure>`; }).join('')}</div>
      <div class="foot"><button class="main" id="again">再来一把，换新题</button><button id="copy">叫朋友改同样的画，比比谁改得少</button><input id="link" type="text" readonly hidden aria-label="变一变链接，长按可复制"><button id="home">回首页</button></div></section>`);
    const $ = id => document.getElementById(id); $('again').onclick = guarded(() => morphIntro()); $('home').onclick = guarded(home);
    $('copy').onclick = guarded(() => copyOut(`抢画快猜的变一变：${hs[0].from.name}变${hs[0].to.name}、${hs[4].from.name}变${hs[4].to.name}……五幅画我一共记了 ${n} 处。你能改得更少吗？ ${here() + V.pack(s)}`, $('copy'), $('link')));
    if (s.best || diff > 0) burst(2);
  }

  /* ---- 只添一笔：底图是现成的，添一笔让搭档从六个词里猜，见 stroke.js。画板和省着画共用，不碰整局的存档 ---- */
  const STROKE = 'quhua.stroke', STROKEBEST = 'quhua.strokebest', STROKEWAY = 'quhua.strokeway'; // 添到哪了；最好成绩；上次选的搭档和图元
  const strokeNow = () => { try { const s = D.tidy(JSON.parse(read(STROKE, 'null'))); return s && !D.over(s) ? s : null; } catch { return null; } };
  const strokeBest = () => { try { return D.best(JSON.parse(read(STROKEBEST, 'null'))); } catch { return {}; } };
  const strokeKeep = s => write(STROKE, JSON.stringify(D.over(s) ? null : s));
  const strokeNote = () => { const s = strokeNow(), n = Math.max(0, ...Object.values(strokeBest())); return s ? `接着第 ${s.done.length + 1} 题` : n ? `最好 ${n} 分` : '半个圆变成雨伞'; };
  /* 底图用灰色，添的几笔用画的人的颜色，最新的一笔最醒目。 */
  const strokePic = (body, ps, seat, cls = '') => { const base = D.BODIES[body].base; return `<svg class="${cls} c${seat}" viewBox="-.15 -.15 6.3 6.3" role="img" aria-label="底图有${describe(base)}。添了${describe(ps)}"><g class="under">${inks(base)}</g>${ps.length > 1 ? `<g class="older">${inks(ps.slice(0, -1))}</g>` : ''}${inks(ps.slice(-1))}</svg>`; };
  const strokeCast = s => { if (s.who === 'duo') { const n = pair(); return PLAYERS.map((p, i) => ({ ...p, name: n ? n[i] : p.name })); } return s.who === 'gift' ? [SEAT[0], { name: '朋友', mark: '▲' }] : [SEAT[0], SEAT[+s.who]]; };
  const strokeTint = (s, i) => i && s.who === '2' ? 2 : i; // 画的颜色：乙用乙的
  const LOTS = [[5, '随便用', '五种都行'], [2, '给两种', '每笔换'], [1, '给一种', '最考想象']];
  function strokeIntro() {
    onOther = null; people = SEAT; const old = strokeNow(), [who, lot] = read(STROKEWAY, '1.2').split('.'), demo = [0, 1, 2];
    page(`<section class="page" data-stroke><h2 tabindex="-1">只添一笔</h2><p>底图已经画好，你只添一笔，让搭档从六个词里猜出你想说的那个。</p>
      <div class="looks golfed">${demo.map(w => `<figure class="look">${strokePic(0, D.BODIES[0].words[w].ways[0].slice(0, 1), 0, 'proto')}<figcaption>${D.BODIES[0].words[w].name}</figcaption></figure>`).join('')}</div>
      <ol class="rules"><li>六题，不限时，两人轮流：一个添，一个猜。</li><li>添一笔就猜中得 3 分，添到两笔 2 分，三笔 1 分。</li><li>没猜中，之前的几笔就擦不掉了，接着再添。</li></ol>
      <h3 id="who-title">和谁搭档</h3>${options('who', [['1', '甲', '只看最新一笔'], ['2', '乙', '每一笔都看'], ['duo', '身边的人', '一台手机']], who, 'three')}
      <h3 id="lot-title">手里给几种图元</h3>${options('lot', LOTS, +lot, 'three')}<p class="note" id="stroketop" aria-live="polite"></p>
      <div class="foot">${old ? `<button class="main" id="on">接着第 ${old.done.length + 1} 题${old.who === 'duo' ? '，两个人' : old.who === 'gift' ? '，猜朋友的' : `，和${SEAT[+old.who].name}`}</button>` : ''}<button${old ? '' : ' class="main"'} id="one">${old ? '重新开始，换新题' : '开始'}</button>${touches().length ? `<button id="touches">添笔册（${touches().length} 局）</button>` : ''}<button id="home">回首页</button></div></section>`);
    const $ = id => document.getElementById(id), val = n => app.querySelector(`[name=${n}]:checked`).value, fixed = params.get('seed');
    const top = () => { const n = strokeBest()[val('who') + 'x' + val('lot')]; $('stroketop').textContent = val('who') === 'duo' ? '看词的时候别让对方瞧见。' : n ? `和${SEAT[+val('who')].name}这样搭档，最好 ${n} 分，满分 ${D.HOLES * D.TRIES}。` : `满分 ${D.HOLES * D.TRIES} 分。`; };
    app.querySelectorAll('[type=radio]').forEach(i => { i.onchange = () => { write(STROKEWAY, val('who') + '.' + val('lot')); top(); }; }); top();
    if (old) $('on').onclick = guarded(() => strokeGo(old)); if ($('touches')) $('touches').onclick = guarded(() => openTouches());
    $('one').onclick = guarded(() => { markSeen(); strokeGo(D.create(fixed !== null && /^\d+$/.test(fixed) ? +fixed >>> 0 : newSeed(), val('who'), +val('lot'))); });
    $('home').onclick = guarded(home);
  }
  const strokeAt = s => `第 ${s.done.length + 1} 题，共 ${D.holes(s).length} 题`;
  const strokeWrong = (s, list = s.g) => list.map(w => esc(D.BODIES[D.now(s).body].words[w].name)).join('、');
  /* 走到下一步。机器和朋友的一步当场做完；两个人时，添的人先接手再看词。 */
  function strokeGo(s) {
    strokeKeep(s); people = strokeCast(s); onOther = null;
    if (D.over(s)) return strokeOver(s);
    const duo = s.who === 'duo', a = D.artist(s);
    if (D.waiting(s) === 'draw') { if (duo) return strokePass(s, a); if (a === 1) { D.auto(s); return strokeGo(s); } return strokeDraw(s, a); }
    if (duo || a === 1) return strokeGuess(s, 1 - a);
    const k = s.done.length, r = D.auto(s); strokeKeep(s); if (r.end) return strokeHole(s, k); Z.play('bad'); strokeGo(s);
  }
  function strokePass(s, a) {
    const name = esc(people[a].name), wrong = s.g.length;
    page(`<section class="page pass" data-stroke><p class="note">${strokeAt(s)}</p><h2 tabindex="-1">${wrong ? `不是${strokeWrong(s, s.g.slice(-1))}。` : ''}请交给<strong class="c${a}">${marked(a)}</strong></h2><p>${wrong ? `再添一笔，这是第 ${wrong + 1} 笔。` : `这一题由${name}来添。`}接手后会看到要画的词，${esc(people[1 - a].name)}先别看。</p>
      <div class="foot"><button class="main" id="take">我是${name}，接手</button><button id="quit">退出，下次接着玩</button></div></section>`);
    document.getElementById('take').onclick = guarded(() => strokeDraw(s, a)); document.getElementById('quit').onclick = guarded(home);
  }
  function strokeDraw(s, a) {
    const h = D.now(s), body = D.BODIES[h.body], before = D.strokes(s), kit = D.hand(s), n = s.g.length, duo = s.who === 'duo', mate = duo ? 1 - a : +s.who;
    const game = G.createGame({ seed: s.seed, words: body.words.map(w => w.name), title: '只添一笔', targets: [h.word], alone: true, cap: 1, ...kit.length < S.SHAPE_IDS.length && { kit } }), pieces = () => game.view(0).boards[0].pieces;
    game.act(0, { type: 'start' }); game.advanceTo(0);
    const said = n ? `${duo ? '猜的是' : '是'}${strokeWrong(s, s.g.slice(-1))}${duo ? '，不对' : '吗？……不对啊'}` : duo ? '先别看，等着猜' : s.who === '1' ? '添好叫我，只看最新一笔' : '不急，每一笔都看';
    const rest = body.words.map((w, i) => i === h.word ? '' : s.g.includes(i) ? `<s>${w.name}</s>` : w.name).filter(Boolean).join(' ');
    play(game, { seat: a, hide: () => { if (duo) strokePass(s, a); }, leave: home, save: () => true, golf: {
      drawers: [a], turn: () => a, tag: ps => ps, base: [...body.base, ...before], title: strokeAt(s), rest: '不限时。现在退出，已经交出去的都在，手上这一笔要重新添。', done: duo ? '添好了' : `给${people[1].name}看`, tally: `第 ${n + 1} 笔`,
      hint: `手里${kit.length < S.SHAPE_IDS.length ? `只有${S.kitName(kit)}` : '五种都有'}，添一笔`, cost: () => 0, miss: () => 0,
      jury: `<p class="c${duo ? 1 - a : mate} wide">${duo ? `<b class="who">${people[1 - a].mark}</b>` : face(mate, n ? 'bad' : 'so')}<span><b>${esc(people[1 - a].name)}：<i>${said}</i></b><small>别看成：${rest}</small></span></p>`,
      show: () => { const r = D.add(s, pieces()[0]); if (r.ok) strokeGo(s); return { ...r, hit: r.ok }; }, skip: () => { const k = s.done.length; D.skip(s); strokeKeep(s); strokeHole(s, k); }
    } });
  }
  function strokeGuess(s, me) {
    const h = D.now(s), body = D.BODIES[h.body], ps = D.strokes(s), a = 1 - me, k = s.done.length, last = s.who === 'gift' ? ps.length === D.ink(h.p).length : ps.length === D.TRIES, bot = D.solo(s);
    const ask = s.who === 'duo' ? `${esc(people[me].name)}，这是什么？` : `${esc(people[a].name)}添了${ps.length > 1 ? `第 ${ps.length} ` : '一'}笔，是什么？`;
    page(`<section class="page guess" data-stroke style="--me:var(--s${me})"><p class="note">${strokeAt(s)}${last ? '，最后一次机会' : ''}</p><h2 tabindex="-1">${ask}</h2>
      ${strokePic(h.body, ps, strokeTint(s, a), 'big')}<p class="note" id="tip" aria-live="polite">${s.g.length ? `不是${strokeWrong(s)}。` : `猜中得 ${D.TRIES + 1 - ps.length} 分。`}${s.who === 'duo' ? `${esc(people[a].name)}别出声。` : ''}</p>
      <div class="picks">${body.words.map((w, i) => `<button class="pick" data-word="${i}" aria-pressed="false" aria-disabled="${s.g.includes(i)}"><b>${i + 1}</b>${w.name}<small>${s.g.includes(i) ? '不是它' : ''}</small></button>`).join('')}</div>
      <button class="main" id="submit" disabled>先选一个词</button><button id="quit">退出，下次接着玩</button></section>`);
    const $ = id => document.getElementById(id); let pick = null;
    app.querySelectorAll('[data-word]').forEach(b => { b.onclick = () => {
      if (b.getAttribute('aria-disabled') === 'true') return; const w = +b.dataset.word; pick = pick === w ? null : w;
      app.querySelectorAll('[data-word]').forEach(x => x.setAttribute('aria-pressed', +x.dataset.word === pick)); $('submit').disabled = pick === null; $('submit').textContent = pick === null ? '先选一个词' : `确定猜 ${pick + 1} ${body.words[pick].name}`;
    }; });
    $('submit').onclick = guarded(() => { if (pick === null) return; const r = D.guess(s, pick); if (!r.ok) return; strokeKeep(s); if (r.end) return strokeHole(s, k); Z.play('bad'); strokeGo(s); });
    $('quit').onclick = guarded(home); if (bot && ps.length === 1) Z.play('drop');
  }
  /* 一题完了：画的是什么、怎么猜的、常见的添法。 */
  function strokeHole(s, k) {
    const h = D.holes(s)[k], d = s.done[k], body = D.BODIES[h.body], word = body.words[h.word], ok = D.won(h, d), got = D.points(h, d), a = D.artist(s, k), ps = D.ink(d.p), last = D.over(s), wrong = d.g.filter(w => w !== h.word).map(w => body.words[w].name);
    if (last && D.solo(s)) { const b = strokeBest(), n = D.total(s), key = D.keyOf(s); s.before = b[key]; s.best = n > (b[key] || 0); if (s.best) write(STROKEBEST, JSON.stringify({ ...b, [key]: n })); }
    if (last) { const r = KP.ofTouch(s, pair() || M.NICK.slice(0, 2), today()); if (r) { write(TOUCHES, JSON.stringify(KP.touches.put(touches(), r))); s.leaf = r.id; } }
    page(`<section class="page" data-stroke><p class="note">第 ${k + 1} 题，共 ${D.holes(s).length} 题</p><h2 tabindex="-1">${ok ? ['', '一笔就懂', '两笔猜中', '三笔猜中'][d.g.length] + `，+${got}` : d.g.length ? '没猜出来，不得分' : '跳过，不得分'}</h2>
      <div class="looks golfed morphed"><figure class="look">${strokePic(h.body, ps, strokeTint(s, a), 'proto')}<figcaption><b>${esc(people[a].name)}添的：${word.name}</b></figcaption></figure><figure class="look">${strokePic(h.body, word.ways[0].slice(0, 1), 5, 'proto')}<figcaption><b>常见的一笔</b></figcaption></figure></div>
      ${wrong.length ? `<p>${esc(people[1 - a].name)}先猜成了${wrong.join('、')}。</p>` : ''}<p>到现在 <b>${D.total(s)}</b> 分${last ? '' : `，下一题${D.artist(s) === 0 ? s.who === 'duo' ? `${esc(people[0].name)}来添` : '你来添' : `${esc(people[1].name)}来添`}`}。</p>
      <div class="foot"><button class="main" id="next">${last ? '看总分' : '下一题'}</button>${last ? '' : '<button id="home">先到这里，下次接着玩</button>'}</div></section>`);
    Z.play(ok ? 'good' : 'bad'); if (ok) burst(got === D.TRIES ? 1 : .5);
    document.getElementById('next').onclick = guarded(() => strokeGo(s)); if (!last) document.getElementById('home').onclick = guarded(home);
  }
  function strokeOver(s) {
    const n = D.total(s), all = D.full(s), hs = D.holes(s), gift = s.who === 'gift', was = gift ? hs.reduce((x, h) => x + h.n, 0) : 0, mine = D.mine(s), kept = s.leaf && touches().some(x => x.id === s.leaf);
    page(`<section class="page" data-stroke><h2 tabindex="-1">${gift ? n > was ? `比当时的搭档多 ${n - was} 分` : n < was ? `比当时的搭档少 ${was - n} 分` : '和当时的搭档一样多' : D.title(n, all)}</h2><p class="tally"><b>${n}</b> / ${all} 分</p>
      ${s.best ? `<p><b>新的最好成绩</b>${s.before ? `，原来是 ${s.before} 分` : ''}。</p>` : ''}
      <div class="six">${hs.map((h, k) => `<figure class="look">${strokePic(h.body, D.ink(s.done[k].p), strokeTint(s, D.artist(s, k)), 'proto')}<figcaption>${D.BODIES[h.body].words[h.word].name}<br><small>${esc(people[D.artist(s, k)].name)}添，${D.points(h, s.done[k])} 分</small></figcaption></figure>`).join('')}</div>
      <div class="foot"><button class="main" id="again">再来一把，换新题</button>${mine.length ? `<button id="copy">把${s.who === 'duo' ? '我们' : '我'}添的发给朋友猜（${mine.length} 幅）</button><input id="link" type="text" readonly hidden aria-label="只添一笔链接，长按可复制">` : ''}${kept ? '<button id="leaf">收进添笔册了，翻看这一局</button>' : ''}<button id="home">回首页</button></div></section>`);
    const $ = id => document.getElementById(id); $('again').onclick = guarded(() => gift ? strokeIntro() : strokeGo(D.create(newSeed(), s.who, s.lot))); if (kept) $('leaf').onclick = guarded(() => openTouch(s.leaf)); $('home').onclick = guarded(home);
    if (mine.length) $('copy').onclick = guarded(() => copyOut(`抢画快猜的只添一笔：同一张底图，我只添了一两笔，你看得出是什么吗？ ${here() + D.pack(s)}`, $('copy'), $('link')));
    if (s.best || gift && n > was) burst(2);
  }

  /* ---- 人手一台：各拿自己的手机，输同一个桌号，一起画，再把手机递一圈来猜，见 table.js。手机之间不传东西，不碰整局的存档 ---- */
  const TABLE = 'quhua.table', TABLEWAY = 'quhua.tableway'; // 这台手机上打到哪了；上次选的人数和词
  const tableSaved = () => { try { return TB.tidy(JSON.parse(read(TABLE, 'null'))); } catch { return null; } };
  const tableNow = () => { const s = tableSaved(); return s && TB.turn(s).stage !== 'over' ? s : null; };
  const tableKeep = s => { write(TABLE, JSON.stringify(s)); return true; };
  const tableNote = () => { const s = tableNow(); return s ? `接着第 ${s.done.length + 1} 轮` : '2 到 6 人同时画'; };
  /* 桌上各座怎么称呼：开桌的人写过就用名字，没写就叫几号。people 在每一页之前都先换成这一桌的人，seatName 已经转义过。 */
  const tableCast = (n, names) => Array.from({ length: n }, (_, i) => ({ name: names ? names[i] : `${i + 1} 号`, mark: MARKS[i] })), seatName = i => esc(people[i].name), seatAt = i => (/^\d/.test(people[i].name) ? ' ' : '') + seatName(i); // seatAt 用在汉字后面，数字前空一格
  const withAnd = l => l.join(l.some(x => /\d 号$/.test(x)) ? '和 ' : '和');
  const tableAt = s => `桌号 ${s.code}，第 ${s.done.length + 1} 轮，共 ${TB.about(s.code).rounds} 轮`;
  const ruleText = a => a.rule ? `，${TB.RULES[a.rule].name}，${TB.RULES[a.rule].tip}` : '', tableKind = a => `${a.n} 个人，${a.alike ? '撞脸词' : '普通词'}，${a.rounds} 轮${ruleText(a)}`;
  const qrOf = (text, label = '上桌的二维码') => { const m = QR.make(text); if (!m) return ''; const n = m.length; return `<svg class="qr" viewBox="-4 -4 ${n + 8} ${n + 8}" role="img" aria-label="${label}" shape-rendering="crispEdges"><rect x="-4" y="-4" width="${n + 8}" height="${n + 8}" fill="#fff"/><path fill="#000" d="${m.map((row, r) => row.map((x, c) => x ? `M${c} ${r}h1v1h-1z` : '').join('')).join('')}"/></svg>`; };
  function tableIntro() {
    onOther = null; people = SEAT; const old = tableSaved(), going = old && TB.turn(old).stage !== 'over', [n, alike, rule] = read(TABLEWAY, '4.').split('.'), fixed = params.get('seed'); let names = []; try { names = JSON.parse(read(NAMES_KEY, '[]')).map(String); } catch { /* 坏了就重填 */ }
    page(`<section class="page" data-table><h2 tabindex="-1">人手一台</h2><p>各拿自己的手机，围着坐。不用等别人画完，大家同时画。</p>
      <ol class="rules"><li>一个人开桌，其他人扫码，或者输桌号。</li><li>每人领一个词，大家同时画，每幅限时 45 秒。</li><li>画完把手机顺时针递一圈，猜别人手机上的画。</li><li>你的画被一个人猜中，你和猜中的人各得 1 分。</li></ol>
      ${old ? `<button class="main" id="on">${going ? `接着桌号 ${old.code} 的第 ${old.done.length + 1} 轮` : `看桌号 ${old.code} 的总分`}</button>` : ''}
      <h3><label for="code">别人开好了桌，输桌号</label></h3><div class="codebox"><input type="text" id="code" inputmode="numeric" maxlength="5" autocomplete="off" placeholder="桌号"><button id="join">上桌</button></div><button id="scan">扫码上桌</button><p class="note bad" id="codebad" aria-live="polite"></p>
      <h2>我来开一桌</h2><h3 id="count-title">几个人</h3>${options('count', [2, 3, 4, 5, 6].map(x => [x, x + ' 人']), n, 'five')}
      <h3 id="kind-title">画什么词</h3>${options('kind', [['', '普通词', '六个各不相同'], [1, '撞脸词', '六个都长得像']], alike || '')}
      <h3 id="rule-title">怎么画</h3>${options('rule', TB.RULES.map((r, i) => [i || '', r.name, r.tip]), rule || '', 'three')}
      <h3>按座位顺序写名字，可以不写</h3><div class="names">${M.NICK.map((_, i) => `<input type="text" id="name-${i}" maxlength="${M.CROWD.len}" autocomplete="off" aria-label="${i + 1} 号的名字" placeholder="${i + 1} 号${i ? '' : '，你自己'}" value="${esc(names[i] || '')}">`).join('')}</div><p class="note" id="names-note" aria-live="polite"></p>
      <button${old ? '' : ' class="main"'} id="host">开桌</button>
      <div class="foot">${desks().length ? `<button id="desks">桌上册（${desks().length} 桌）</button>` : ''}<button id="home">回首页</button></div></section>${scanBox}`);
    const $ = id => document.getElementById(id), val = q => app.querySelector(`[name=${q}]:checked`).value;
    /* 几个人就写几个名字；重名了先不让开。 */
    const cast = () => { const n = +val('count'), who = TB.call(M.NICK.map((_, i) => $('name-' + i).value), n); M.NICK.forEach((_, i) => { $('name-' + i).hidden = i >= n; }); $('names-note').textContent = who.error || '扫码或点链接上桌的人，会看到大家的名字。'; $('names-note').classList.toggle('bad', !!who.error); $('host').disabled = !!who.error; return who; };
    app.querySelectorAll('[type=radio]').forEach(i => { i.onchange = () => { write(TABLEWAY, [val('count'), val('kind'), val('rule')].join('.')); cast(); }; }); cast();
    app.querySelectorAll('[id^=name-]').forEach(i => { i.oninput = () => { write(NAMES_KEY, JSON.stringify(M.NICK.map((_, k) => $('name-' + k).value))); cast(); }; });
    if ($('desks')) $('desks').onclick = guarded(() => openDesks());
    /* 正打着的那桌别一碰就没了：要点两次。 */
    const sure = b => { if (!going || b.dataset.armed) return true; b.dataset.armed = 1; b.textContent = '再点一次，放弃那一桌'; say(b.textContent); return false; };
    const join = () => { const t = $('code').value.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 65248)).trim(), c = /^\d{4,5}$/.test(t) ? +t : 0; if (!TB.isCode(c)) { $('codebad').textContent = '没有这个桌号，应是四位或五位数，问问开桌的人'; $('code').focus(); return; } if (going && old.code === c) return tableGo(old); if (sure($('join'))) tableSeat(c); };
    if (old) $('on').onclick = guarded(() => tableGo(old));
    $('host').onclick = guarded(() => { if (sure($('host'))) tableSeat(TB.make(+val('count'), !!val('kind'), fixed !== null && /^\d+$/.test(fixed) ? +fixed : newSeed(), +val('rule')), true, cast().names); });
    $('scan').onclick = guarded(() => openScan({ title: '扫码上桌', tip: '对准开桌的人手机上的码。', take: t => { const m = /#j=\S+/.exec(t), x = m && TB.unpack(m[0]); return !m ? { text: /#k=/.test(t) ? '这是打完以后的画，先上桌打一局。' : '这不是上桌的码。' } : x.error ? { text: x.error + '。' } : { ok: true, end: () => going && old.code === x.code ? tableGo(old) : tableSeat(x.code, false, x.names) }; } }));
    $('join').onclick = guarded(join); $('code').onkeydown = e => { if (e.key === 'Enter') join(); }; $('code').oninput = () => { $('codebad').textContent = ''; };
    $('home').onclick = guarded(home);
  }
  /* 坐下：开桌的人是 1 号，其余人从他起顺时针报数。 */
  function tableSeat(code, host, names) {
    const a = TB.about(code), url = here() + TB.pack(code, names); people = tableCast(a.n, names); onOther = null;
    page(`<section class="page" data-table><p class="note">${tableKind(a)}</p><h2 tabindex="-1">桌号 <b class="code">${code}</b></h2>
      ${host ? `<div class="invite">${qrOf(url)}<p>让大家扫这个码，或者打开游戏，点“人手一台”，输这个桌号。</p></div><button id="copy">复制链接，发到群里</button><input id="link" type="text" readonly hidden aria-label="上桌链接，长按可复制">` : ''}
      <h3 id="seat-title">你是几号</h3>${options('seat', people.map((_, i) => names && names[i] !== `${i + 1}号` ? [i, seatName(i), `${i + 1} 号`] : [i, `${i + 1} 号`]), host ? 0 : '', 'three')}<p class="note">开桌的人是 1 号，从 1 号起顺时针数。两个人不能同号。${names || host ? '' : '想看到大家的名字，要扫码或点链接上桌。'}${tableNow() ? `坐下以后，没打完的桌号 ${tableNow().code} 就不留了。` : ''}</p>
      <div class="foot"><button class="main" id="sit"${host ? '' : ' disabled'}>${host ? '都坐好了，开始' : '先选几号'}</button><button id="home">回首页</button></div></section>`);
    const $ = id => document.getElementById(id), val = () => app.querySelector('[name=seat]:checked');
    app.querySelectorAll('[name=seat]').forEach(i => { i.onchange = () => { $('sit').disabled = false; $('sit').textContent = `我是${/^\d/.test(people[+val().value].name) ? ' ' : ''}${people[+val().value].name}，开始`; }; });
    $('sit').onclick = guarded(() => { markSeen(); clearHash(); tableGo(TB.create(code, +val().value, names)); });
    if (host) $('copy').onclick = guarded(() => copyOut(`一起玩抢画快猜，桌号 ${code}，各用各的手机： ${url}`, $('copy'), $('link'), '请长按下面的链接复制', '已复制，发到群里吧'));
    $('home').onclick = guarded(home);
  }
  function tableGo(s) {
    tableKeep(s); people = tableCast(TB.about(s.code).n, s.names); onOther = null; const t = TB.turn(s);
    if (t.stage === 'draw') return s.draw ? tableDraw(s, true) : tableDeal(s);
    if (t.stage === 'over') return tableOver(s);
    tablePass(s, t);
  }
  function tableDeal(s) {
    const v = TB.board(s).view(0), a = TB.about(s.code);
    page(`<section class="page" data-table style="--me:var(--s${s.seat})"><p class="note">${tableAt(s)}</p><h2 tabindex="-1">这一轮：${esc(v.groupName)}</h2><p>你是 <b class="c${s.seat}">${marked(s.seat)}</b>，要画 <b class="c${s.seat}">${v.target + 1} ${esc(v.words[v.target])}</b>，别说出来。</p>${wordList(v, v.target)}
      ${a.alike ? '<p><b class="spark">撞脸</b> 这六样画出来都差不多，先画最不一样的那一笔。</p>' : ''}<p class="note">对一下主题，大家应该都一样；不一样就是桌号输错了。也可能有人和你领到同一个词。</p>${limits(v) || v.limit > 45000 ? `<p>${limits(v)}${v.limit > 45000 ? `每幅画 <b>${v.limit / 1000} 秒</b>。` : ''}</p>` : ''}
      <div class="foot">${storeNote()}<p class="cheer">都看好了吗？一起数三、二、一，同时点。</p><button class="main" id="draw">开画</button><button id="home">先到这里</button></div></section>`);
    document.getElementById('draw').onclick = guarded(() => tableDraw(s)); document.getElementById('home').onclick = guarded(home);
  }
  function tableDraw(s, resumed) {
    const game = TB.board(s); if (game.phase === 'preview') game.act(0, { type: 'start' }); const save = () => { s.draw = game.save(); return tableKeep(s); }; save();
    play(game, { seat: s.seat, save, leave: home, end: () => tableGo(s), paused: resumed && [`接着画第 ${s.done.length + 1} 轮`, '画和时间都停在上次离开的时候。'] });
  }
  /* 递手机：还没转完就给下一个人猜，转完了还给主人。这一页没有词也没有画。 */
  function tablePass(s, t) {
    const back = t.stage === 'reveal', first = !s.g.length && !back;
    page(`<section class="page pass" data-table><p class="note">${tableAt(s)}</p><h2 tabindex="-1">${first ? '画好了，' : ''}${back ? '转完一圈，还给' : '顺时针递给'}<strong class="c${t.seat}">${marked(t.seat)}</strong></h2>
      <p>${back ? '看看大家把你的画猜成了什么。' : `这是${seatAt(s.seat)}的手机。等大家都画好、猜好，再一起递。`}</p>
      <div class="foot"><button class="main" id="take">我是${seatAt(t.seat)}，接手</button><button id="quit">先到这里</button></div></section>`);
    document.getElementById('take').onclick = guarded(() => back ? tableReveal(s) : tableGuess(s, t.seat)); document.getElementById('quit').onclick = guarded(home);
  }
  function tableGuess(s, seat) {
    const g = TB.board(s), v = g.view(0), frames = g.frames(0), last = frames.length;
    page(`<section class="page guess" data-table style="--me:var(--s${seat})"><h2 tabindex="-1">${seatName(seat)}，这是什么？</h2><p class="note">${seatName(s.seat)}画的。这一轮：${esc(v.groupName)}</p><div id="film"></div>
      <div class="reel"><span id="step"></span><button id="replay"></button></div>
      <div class="picks">${v.words.map((w, i) => `<button class="pick" data-word="${i}" aria-pressed="false"><b>${i + 1}</b>${esc(w)}<small></small></button>`).join('')}</div>
      <div class="two"><button id="nope">看不出来</button><button class="main" id="submit" disabled>先选一个</button></div></section>`);
    const $ = id => document.getElementById(id); let at = 0, pick = null, timer = 0, ended = 0;
    const show = () => { setHTML($('film'), picture(at ? frames[at - 1] : [], s.seat, 'big')); $('step').textContent = last ? `第 ${at} 步，共 ${last} 步` : `${people[s.seat].name}没有落笔`; $('replay').textContent = at < last ? '直接看成图' : '重看回放'; $('replay').disabled = !last; };
    const roll = () => { clearInterval(timer); at = 0; show(); timer = setInterval(() => { if (at < last) at++; if (at >= last) { clearInterval(timer); ended = performance.now(); } show(); }, Math.max(150, Math.min(600, 9000 / (last || 1)))); };
    $('replay').onclick = () => { if (at >= last && performance.now() - ended < 700) return; if (at < last) { clearInterval(timer); at = last; show(); } else roll(); };
    app.querySelectorAll('[data-word]').forEach(b => { b.onclick = () => {
      const w = +b.dataset.word; pick = pick === w ? null : w; app.querySelectorAll('[data-word]').forEach(x => x.setAttribute('aria-pressed', +x.dataset.word === pick));
      $('submit').disabled = pick === null; $('submit').textContent = pick === null ? '先选一个' : `猜 ${pick + 1} ${v.words[pick]}`;
    }; });
    const send = w => guarded(() => { const x = w === undefined ? pick : w; if (x !== null && TB.guess(s, x)) { Z.play('guess'); tableGo(s); } });
    $('submit').onclick = send(); $('nope').onclick = send(TB.PASS);
    onHidden(() => tableGo(s)); const off = stopRound; stopRound = () => { off(); clearInterval(timer); }; roll();
  }
  function tableReveal(s) {
    const g = TB.board(s), v = g.view(0), k = s.done.length, { n, rounds } = TB.about(s.code), w = TB.answer(s, k), ok = s.g.filter(x => x === w).length, ps = v.boards[0].pieces;
    const finds = B.found('party', { groupName: v.groupName, words: v.words, answer: w, pieces: ps, guesses: s.g.map(word => ({ word })), limit: v.limit }), { list, fresh } = B.add(album(), finds); if (finds.length) write(ALBUM, JSON.stringify(list));
    page(`<section class="page" data-table><p class="note">${tableAt(s)}</p><h2 tabindex="-1">${ok === n - 1 ? n > 2 ? '全都猜中了' : '猜中了' : ok ? `${ok} 个人猜中` : '没有人猜中'}</h2>
      <article class="pair wide c${s.seat}">${picture(ps, s.seat)}<div>你画的是<strong>${w + 1} ${esc(v.words[w])}</strong></div></article>
      <ul class="said">${s.g.map((x, j) => { const i = (s.seat + 1 + j) % n; return `<li><b class="c${i}">${marked(i)}</b><span>${x === w ? '✓ 猜中' : x === TB.PASS ? '看不出来' : `✗ 猜成 ${x + 1} ${esc(v.words[x])}`}</span></li>`; }).join('')}</ul>
      ${fresh.length ? `<p class="gift">新收进画册：<b>${fresh.map(esc).join('、')}</b>。</p>` : ''}
      <div class="foot"><p class="cheer">${k + 1 < rounds ? '互相看看都画了什么，再一起进下一轮。' : `${n === 2 ? '五' : '三'}轮画完了，去算总分。`}</p><button class="main" id="next">${k + 1 < rounds ? `第 ${k + 2} 轮` : '算总分'}</button></div></section>`);
    Z.play(ok ? 'good' : 'bad'); if (ok) burst(ok === n - 1 ? 1 : .5);
    document.getElementById('next').onclick = guarded(() => { TB.next(s); const r = KP.ofDesk(s, today()); if (r) { const page = WL.held(wallBox(), s.code, Date.now()).reduce(KP.join, r); page.s.forEach(t => TB.take(s, t)); deskKeep(page); } tableGo(s); }); // 打完前扫到的，这时并进来
  }
  /* 打完了：各报六位数，收齐了就排名次。只要一台手机收，想看的都可以收。 */
  function tableOver(s, fresh) {
    const a = TB.about(s.code), h = TB.hits(s), mine = h.reduce((x, y) => x + y, 0), left = a.n - 1 - s.sheets.length, t = TB.total(s), got = s.sheets.map(x => TB.unseal(s.code, x).seat), lack = people.map((_, i) => i).filter(i => i !== s.seat && !got.includes(i)), code = TB.seal(s.code, s.seat, h), leaf = KP.ofDesk(s, today()), kept = desks().some(x => x.id === leaf.id), parts = wallOf(s.code), more = parts.filter(x => x.t !== s.seat).length, lackArt = people.map((_, i) => i).filter(i => i !== s.seat && !parts.some(x => x.t === i)), withName = l => l.map((i, k) => k ? seatName(i) : seatAt(i)).join('、');
    const top = t && t.rows[0].sum, best = f => { const m = Math.max(...t.rows.map(r => r[f])), l = t.rows.filter(r => r[f] === m); return m && l.length < a.n && l.length < 3 ? withAnd(l.map(r => seatName(r.seat))) : ''; };
    const rows = t && t.rows.map(r => `<li><span>第 ${t.rows.filter(x => x.sum > r.sum).length + 1}</span><span class="fame"><b class="c${r.seat}">${marked(r.seat)}${r.seat === s.seat ? '，你' : ''}</b><small>画被猜中 ${r.drew} 次，猜中别人 ${r.saw} 次</small></span><b>${r.sum}</b></li>`).join('');
    page(`<section class="page" data-table><p class="note">桌号 ${s.code}，你是${seatAt(s.seat)}</p><h2 tabindex="-1">${t ? a.n === 2 ? `两个人猜中 ${t.hits}/${t.of}` : `${t.rows.filter(r => r.sum === top).map(r => seatName(r.seat)).join('、')}${t.rows.filter(r => r.sum === top).length > 1 ? '并列第一' : '赢了'}` : `你的画被猜中 ${mine} 次`}</h2>
      ${t ? `${a.n === 2 ? `<p class="tally"><b>${M.bond(t.hits).name}</b></p><p>${seatName(0)}的画猜中 ${t.rows.find(r => r.seat === 0).drew} 次，${seatName(1)}的画猜中 ${t.rows.find(r => r.seat === 1).drew} 次。</p>` : `<ol class="ranking">${rows}</ol><p>${[best('drew') && `画得最明白：<b>${best('drew')}</b>`, best('saw') && `眼最尖：<b>${best('saw')}</b>`, t.close.length && `最懂对方：<b>${t.close.map(p => withAnd([seatName(p.a), seatName(p.b)])).join('、')}</b>`].filter(Boolean).join('；') || '大家不相上下'}。全桌一共猜中 ${t.hits}/${t.of} 次。</p>`}` : ''}
      ${more > 0 ? `<button class="main" id="wall">${more === a.n - 1 ? '看全桌的画' : `看凑到的画（${more + 1}/${a.n} 人）`}</button>` : ''}
      ${more === a.n - 1 ? '' : `<h3>把全桌的画凑到一起</h3><p>选一台手机来收，挨个扫大家亮出来的码。${more ? `还差${withName(lackArt)}。` : '画和得分就都有了。'}</p>`}
      ${more === a.n - 1 ? '<button id="show">亮出我的码</button>' : `<div class="two"><button${more ? '' : ' class="main"'} id="scan">扫大家的码</button><button${more ? '' : ' class="main"'} id="show">亮出我的码</button></div>`}
      <div class="gift report"><p>${t ? '你的数' : '扫不了，就念这个数'}</p><b class="code" id="mynum">${code.slice(0, 3)} ${code.slice(3)}</b></div>
      ${t ? '' : `<form id="sheet-form"><h3><label for="num">${got.length ? `得分还差${withName(lack)}` : '或者收大家念的数，只算得分'}</label></h3><div class="codebox"><input type="text" id="num" autocomplete="off" placeholder="六位数"><button id="add">收下</button></div><p class="note" id="numbad" aria-live="polite">${fresh || `一台手机收就行，请大家轮流念。${left > 1 ? `一共要收 ${left} 个。` : ''}别人发来的链接也能贴在这里。`}</p></form>`}
      <h3>你画的</h3><div class="six">${s.done.map((d, k) => { const w = W.at(TB.deal(s.code)[k].group).words[TB.answer(s, k)].name; return `<figure class="look">${picture(TB.pieces(d), s.seat, 'proto')}<figcaption>${esc(w)}<br><small>${d.g.filter(x => x === TB.answer(s, k)).length}/${a.n - 1} 猜中</small></figcaption></figure>`; }).join('')}</div>
      <div class="foot"><button${t ? ' class="main"' : ''} id="again">原班人马再来一桌</button><p class="note">大家都点它，会一起换到新桌号 ${TB.again(s.code)}，座位不变。</p>${kept ? '<button id="leaf">翻看这一桌，存成图</button>' : ''}<button id="home">回首页</button></div></section>${wallDialog}${scanBox}`);
    const $ = id => document.getElementById(id); if ($('scan')) $('scan').onclick = guarded(() => scanWall(s.code, () => tableGo(tableSaved() || s))); app.firstElementChild.dataset.over = ''; if (more > 0) $('wall').onclick = guarded(() => openWall(s.code)); $('show').onclick = guarded(() => showCode(s.code, WL.mine(s)));
    $('again').onclick = guarded(() => tableGo(TB.create(TB.again(s.code), s.seat, s.names))); if (kept) $('leaf').onclick = guarded(() => openDesk(leaf.id)); $('home').onclick = guarded(home);
    if (!t) $('sheet-form').onsubmit = e => { e.preventDefault(); const link = /#k=[\w.-]+/.exec($('num').value), x = link && WL.unpack(link[0]); if (x && !x.error && x.code === s.code && x.part.t !== s.seat) return wallTake(x); const r = link ? { ok: false, reason: x.error || (x.code === s.code ? '这条和你同一个座位' : `这是桌号 ${x.code} 的`) } : TB.take(s, $('num').value); if (!r.ok) { $('numbad').textContent = r.reason; $('numbad').classList.add('bad'); $('num').select(); return; } tableKeep(s); if (kept) deskKeep(KP.ofDesk(s, today())); Z.play('guess'); tableOver(s, `收到 ${seatName(r.seat)}的数了。`); if (TB.total(s)) return burst(2); $('num').focus(); };
  }

  /* ---- 在网页里开相机扫码，认码见 scan.js。相机的画面只在本机看，不存也不传 ----
     o 为 { title, tip, take, back }：take 收到码里的字，返回 { text: 说什么, ok, end: 扫够了接着做什么 }；back 是没扫够就关掉时做的。 */
  const scanBox = '<dialog id="scanbox" aria-labelledby="scan-title"></dialog>', SCAN = 720;
  function openScan(o) {
    const box = document.getElementById('scanbox'); let stream = null, live = true, timer = 0, end = null, last = '', at = 0, turn = 0; // turn：每开一次相机加一，晚到的作废
    box.innerHTML = `<div class="sheet"><header><h2 id="scan-title">${o.title}</h2><button data-close>返回</button></header><div class="finder"><video muted playsinline aria-label="相机画面"></video></div><p id="scantip" aria-live="polite"></p><label class="button file">拍一张，或选一张图<input type="file" id="scanpic" accept="image/*"></label></div>`;
    const $ = id => document.getElementById(id), video = box.querySelector('video'), tell = (t, ok) => { $('scantip').textContent = t; $('scantip').className = ok === undefined ? '' : ok ? 'yes' : 'bad'; }, sheet = () => document.createElement('canvas').getContext('2d', { willReadFrequently: true }), g = sheet(), pad = g.canvas;
    tell(o.tip); let native = null; try { if (window.BarcodeDetector) native = new window.BarcodeDetector({ formats: ['qr_code'] }); } catch { /* 没有就用自己的 */ }
    const off = () => { turn++; clearTimeout(timer); if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null; };
    /* 手机自带的认码先试，认不出再用自己的。 */
    const look = async g => { const pad = g.canvas; if (native) try { const l = await native.detect(pad); if (l.length) return l[0].rawValue; } catch { native = null; } return SC.read(g.getImageData(0, 0, pad.width, pad.height).data, pad.width, pad.height); };
    /* 相机一直对着同一个码时只算一次。 */
    const took = text => { const now = performance.now(), same = text === last && now - at < 2500; last = text; at = now; if (same) return; const r = o.take(text); if (r.text) tell(r.text, !!r.ok); if (r.end) { end = r.end; box.close(); } };
    const tick = async mark => {
      if (!live || mark !== turn) return; const side = Math.min(video.videoWidth, video.videoHeight);
      if (side) { pad.width = pad.height = Math.min(SCAN, side); g.drawImage(video, (video.videoWidth - side) / 2, (video.videoHeight - side) / 2, side, side, 0, 0, pad.width, pad.height); const text = await look(g); if (!live || mark !== turn) return; if (text !== null) took(text); }
      if (live && mark === turn) timer = setTimeout(() => tick(mark), 100);
    };
    const on = async () => {
      off(); const mark = turn, media = navigator.mediaDevices; box.querySelector('.finder').hidden = false;
      try { if (!media || !media.getUserMedia) throw new Error('没有'); const s = await media.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 1280 } } }); if (!live || mark !== turn) return s.getTracks().forEach(t => t.stop()); stream = s; video.srcObject = s; await video.play().catch(() => {}); tick(mark); }
      catch (e) { if (!live || mark !== turn) return; off(); box.querySelector('.finder').hidden = true; tell(e && e.name === 'NotAllowedError' ? '没有相机权限。可以在浏览器设置里打开，或者拍一张对方的码来认。' : '这里打不开相机，可以拍一张对方的码来认。', false); }
    };
    const shown = () => { if (document.hidden) off(); else if (!box.querySelector('.finder').hidden) on(); }; document.addEventListener('visibilitychange', shown);
    const quit = () => { if (!live) return; live = false; off(); document.removeEventListener('visibilitychange', shown); }, before = stopRound; stopRound = () => { before(); quit(); };
    /* 照片大小不一，几种尺寸都试一遍。 */
    $('scanpic').onchange = async e => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return; let text = null; tell('正在认……');
      try { const pic = await createImageBitmap(f), g = sheet(), pad = g.canvas; for (const most of [1000, 1800, 600]) { const k = Math.min(1, most / Math.max(pic.width, pic.height)); pad.width = Math.round(pic.width * k); pad.height = Math.round(pic.height * k); g.drawImage(pic, 0, 0, pad.width, pad.height); text = await look(g); if (text !== null || k === 1) break; } } catch { /* 不是图片 */ }
      if (!live) return; if (text === null) return tell('这张图里没认出二维码。把码拍正、拍满一些再试。', false); last = ''; took(text);
    };
    box.querySelector('[data-close]').onclick = () => box.close(); box.onclick = e => { if (e.target === box) box.close(); }; box.onclose = () => { quit(); if (end) end(); else if (o.back) o.back(); };
    box.showModal(); box.scrollTop = 0; on();
  }

  /* ---- 一桌的画凑到一起，见 wall.js。每台手机亮出二维码，一台手机在总分那页开相机挨个扫，见 scanWall；用手机自带的相机扫，链接会在浏览器里打开，走 wallTake ---- */
  const WALL = 'quhua.wall'; // 还没有自己那一桌时，扫到的先放这里
  const wallBox = () => { try { return JSON.parse(read(WALL, 'null')); } catch { return null; } };
  const deskKeep = r => write(DESKS, JSON.stringify(KP.desks.put(desks(), r)));
  /* 桌号会重复，所以只认今天和昨天打的那一桌。 */
  const deskOf = code => desks().filter(r => r.c === code && Math.abs(M.dayNo(today()) - M.dayNo(r.d)) <= 1).pop();
  const wallOf = code => { const r = deskOf(code); if (r) return KP.wall(r); const s = tableSaved(), l = WL.held(wallBox(), code, Date.now()), x = s && s.code === code && WL.mine(s); return x ? WL.put(l, x) : l; }; // 打完的那一页被删了，就从手上这一桌里取自己的
  const wallDialog = '<dialog id="codebox" aria-labelledby="codebox-title"></dialog>';
  function showCode(code, part) {
    const box = document.getElementById('codebox'), url = here() + WL.pack(code, part), qr = qrOf(url, '我画的，扫了就能看'), dense = !!qr && QR.make(url).length > 41, many = WL.split(WL.pack(code, part)); let timer = 0;
    box.innerHTML = `<div class="sheet"><header><h2 id="codebox-title">${marked(part.t)}的画</h2><button data-close>返回</button></header><div id="qrbox">${qr || ''}</div>${dense || !qr ? `<button id="split" aria-pressed="false">扫不出？拆成 ${many.length} 张大格子的，轮着亮</button>` : ''}
      <p id="qrtip"></p><button id="sendwall">复制链接，发给收画的人</button><input id="walllink" type="text" readonly hidden aria-label="我画的链接，长按可复制"></div>`;
    const $ = id => document.getElementById(id), whole = () => { clearInterval(timer); timer = 0; setHTML($('qrbox'), qr); $('qrtip').textContent = qr ? `让收画的人点“扫大家的码”来扫，用手机自带的相机也行。${dense ? '码比较密，屏幕调亮些。' : ''}` : '画得多，一张码装不下，拆开来亮，或者复制链接发过去。'; };
    const parts = () => { let i = 0; const show = () => { setHTML($('qrbox'), qrOf(many[i], `第 ${i + 1} 张，共 ${many.length} 张`)); i = (i + 1) % many.length; }; show(); timer = setInterval(show, 1100); $('qrtip').textContent = '让收画的人点“扫大家的码”，一直对着，几张会自动凑齐。这种只能在游戏里扫，手机自带的相机不认。'; };
    whole(); if ($('split')) $('split').onclick = () => { const on = !timer; if (on) parts(); else whole(); $('split').setAttribute('aria-pressed', on); $('split').textContent = on ? '换回一整张' : `扫不出？拆成 ${many.length} 张大格子的，轮着亮`; };
    const quit = stopRound; stopRound = () => { quit(); clearInterval(timer); }; box.onclose = () => clearInterval(timer);
    box.querySelector('[data-close]').onclick = () => box.close(); box.onclick = e => { if (e.target === box) box.close(); };
    document.getElementById('sendwall').onclick = guarded(() => copyOut(`我在桌号 ${code} 画的： ${url}`, document.getElementById('sendwall'), document.getElementById('walllink'), '请长按下面的链接复制', '已复制，发过去吧'));
    box.showModal(); box.scrollTop = 0;
  }
  /* 记下一份别人的画，手上这一桌的得分也补上。 */
  function wallPut(code, part) {
    const r = deskOf(code), s = tableSaved(); if (r) deskKeep(KP.join(r, part)); else write(WALL, JSON.stringify(WL.hold(wallBox(), code, part, Date.now())));
    if (s && s.code === code && TB.turn(s).stage === 'over' && s.seat !== part.t) { s.sheets = s.sheets.filter(t => TB.unseal(code, t).seat !== part.t); TB.take(s, WL.number(code, part)); tableKeep(s); }
  }
  /* 开着相机挨个扫，扫到一份记一份，不用关；凑齐了自动摊开。back 是没凑齐就关掉时，回去重画的那一页。 */
  function scanWall(code, back) {
    const n = TB.about(code).n, r = deskOf(code), s = tableSaved(), own = r ? r.t : s && s.code === code && TB.turn(s).stage === 'over' ? s.seat : -1, bag = {}; let got = 0;
    const name = i => people[i].name, gap = () => { const l = wallOf(code), lack = people.map((_, i) => i).filter(i => !l.some(x => x.t === i)); return lack.length ? `还差${(l => (/^\d/.test(l[0]) ? ' ' : '') + l.join('、'))(lack.map(name))}。` : ''; };
    openScan({ title: '扫大家的码', tip: `请别人点“亮出我的码”，挨个对准。${gap()}`, back: () => got && back(), take: raw => {
      const some = WL.gather(bag, raw); if (some && some.done) return { text: '' }; if (some && !some.hash) return { ok: true, text: `扫到 ${some.have}/${some.n} 张，别动，接着对准。` };
      const t = some ? some.hash : raw, m = /#k=[\w.-]+/.exec(t), x = m && WL.unpack(m[0]); if (!m) return { text: /#j=/.test(t) ? '这是上桌的码。请对方到总分那页，点“亮出我的码”。' : '这不是抢画快猜的码。' }; if (x.error) return { text: x.error + '。' };
      if (x.code !== code) return { text: `这是桌号 ${x.code} 的，不是这一桌。` }; const { part } = x, old = wallOf(code).find(y => y.t === part.t), who = name(part.t);
      if (part.t === own) return { text: WL.same(part, old) ? '这是你自己的码。' : `你也坐在${/^\d/.test(who) ? ' ' : ''}${who}，两个人不能同号，收不下。` };
      if (old && WL.same(part, old)) return { text: `${who}的已经收过了。${gap()}` };
      wallPut(code, part); got++; const full = wallOf(code).length === n; Z.play(full ? 'good' : 'guess'); return { ok: true, text: `收到${/^\d/.test(who) ? ' ' : ''}${who}的画了。${gap()}`, end: full && (() => { openWall(code, '全桌的画都到齐了。'); burst(2); }) };
    } });
  }
  /* 扫到一份。自己还没打完那一桌时只收着，不给看，免得先看到要猜的画。 */
  function wallTake(got) {
    const s = got.error ? null : tableSaved(), here = s && s.code === got.code ? s : null, r = got.error ? null : deskOf(got.code), names = here && here.names || r && r.n;
    const stop = (title, text) => { page(`<section class="page pass" data-table><h2 tabindex="-1">${title}</h2><p>${text}</p><div class="foot"><button class="main" id="home">回首页</button></div></section>`); document.getElementById('home').onclick = guarded(home); };
    onOther = null; if (got.error) return stop('扫到的画打不开', esc(got.error) + '。');
    const { code, part } = got, a = TB.about(code); people = tableCast(a.n, names);
    if (here && TB.turn(here).stage !== 'over') {
      if (part.t === here.seat) return stop('座位重了', `你也坐在${seatAt(part.t)}，两个人不能同号，这份收不下。`);
      write(WALL, JSON.stringify(WL.hold(wallBox(), code, part, Date.now()))); return stop(`收到${seatAt(part.t)}的画了`, '你这一桌还没打完，先收着。打完再来扫一次，或者直接去总分那页看。');
    }
    const mine = r ? KP.wall(r).find(x => x.t === r.t) : here && WL.mine(here);
    if (mine && part.t === mine.t) return WL.same(part, mine) ? openWall(code, '这是你自己画的，已经在里面了。') : stop('座位重了', `你也坐在${seatAt(part.t)}，两个人不能同号，这份收不下。`);
    wallPut(code, part);
    const full = wallOf(code).length === a.n; Z.play(full ? 'good' : 'guess'); openWall(code, full ? '全桌的画都到齐了。' : `收到${seatAt(part.t)}的画了。`); if (full) burst(2);
  }
  /* 全桌的画：一轮一排，同一个主题摆在一起看。 */
  function openWall(code, news = '', id) { // id 是从桌上册里翻开的那一页
    const r = id ? desks().find(x => x.id === id) : deskOf(code), parts = r ? KP.wall(r) : wallOf(code); if (!parts.length) return home(); const saved = tableSaved(), here = !id && saved && saved.code === code && TB.turn(saved).stage === 'over' ? saved : null, a = TB.about(code), o = WL.open(code, parts), names = r && r.n || here && here.names, t = o.total, near = !id || !!r && deskOf(code)?.id === r.id; let top = r && KP.starOf(r); // near：今天昨天打的，还能接着扫
    onOther = null; busy = false; people = tableCast(a.n, names); const own = r ? r.t : here ? here.seat : -1, raw = i => people[i].name, who = x => withAnd(x.map(raw)), said = p => p.pieces.length ? p.ok === a.n - 1 ? a.n > 2 ? '都猜中了' : '猜中了' : p.said.map(y => `${raw(y.seat)}${y.ok ? '猜中' : y.word ? `猜成${y.word}` : '没看出来'}`).join('，') : '没有落笔';
    const PRIZE = { fooled: x => [`一起看走眼`, `${x.m} 个人都把${raw(x.pics[0].seat)}的${x.pics[0].word}看成${x.word}`], twin: x => ['同一个词，两种画法', `${who(x.pics.map(p => p.seat))}都领到了${x.pics[0].word}`], clear: x => ['一看就懂', `${raw(x.pics[0].seat)}只用 ${x.pics[0].pieces.length} 件画出${x.pics[0].word}，${a.n > 2 ? '大家都猜中了' : '一猜就中'}`], lost: x => ['成了谜', `${raw(x.pics[0].seat)}的${x.pics[0].word}，没有一个人认出来`] };
    const title = t ? a.n === 2 ? `两个人猜中 ${t.hits}/${t.of}` : (l => l.length === a.n ? '大家打成平手' : l.map(raw).join('、') + (l.length > 1 ? '并列第一' : '赢了'))(t.rows.filter(x => x.sum === t.rows[0].sum).map(x => x.seat)) : `凑到 ${parts.length}/${a.n} 个人的画`;
    page(`<section class="page" data-table data-wall><p class="note">桌号 ${code}${ruleText(a)}</p><h2 tabindex="-1">${esc(title)}</h2>${news ? `<p class="gift" aria-live="polite">${esc(news)}</p>` : ''}
      ${o.lack.length ? `<p>还差${seatAt(o.lack[0])}${o.lack.slice(1).map(i => '、' + seatName(i)).join('')}。请${o.lack.length > 1 ? '他们' : '对方'}亮出二维码，接着扫。${r ? '' : '你自己也在这一桌的话，换成平时玩的浏览器打开，或者把自己的码也扫进来。'}</p>${near ? '<button class="main" id="scan">接着扫</button>' : ''}` : ''}
      ${o.prizes.map(x => { const [name, text] = PRIZE[x.kind](x); return `<article class="memory prize${x.pics.length > 1 ? ' both' : ''}">${x.pics.map(p => picture(p.pieces, p.seat)).join('')}<div><h3>${name}</h3><p>${esc(text)}</p></div></article>`; }).join('')}
      ${r && parts.length > 1 ? starBox() : ''}
      ${o.rounds.map((x, k) => `<h3>第 ${k + 1} 轮：${esc(x.name)}</h3><div class="gallery">${x.pics.map(p => `<figure class="lesson">${picture(p.pieces, p.seat)}<figcaption><b data-art="${k}.${p.seat}">${esc(p.word)}</b><small class="c${p.seat}">${marked(p.seat)}${p.seat === own ? '，你' : ''}</small><small>${esc(said(p))}</small></figcaption></figure>`).join('')}</div>`).join('')}
      ${t && a.n > 2 ? `<h3>得分</h3><ol class="ranking">${t.rows.map(x => `<li><span>第 ${t.rows.filter(y => y.sum > x.sum).length + 1}</span><span class="fame"><b class="c${x.seat}">${marked(x.seat)}</b><small>画被猜中 ${x.drew} 次，猜中别人 ${x.saw} 次</small></span><b>${x.sum}</b></li>`).join('')}</ol>` : ''}
      <div class="foot"><button${near && o.lack.length ? '' : ' class="main"'} id="poster">存成一张大图</button>${r ? '<button id="show">亮出我的码</button>' : ''}${here || id ? `<button id="back">${id ? '回这一页' : '回这一桌的总分'}</button>` : ''}<button id="home">回首页</button></div></section>${wallDialog}${scanBox}${posterBox}`);
    const $ = i => document.getElementById(i), ink = colors(), lines = [[{ text: `人手一台，${a.n} 个人，桌号 ${code}`, color: '#17263a' }]];
    for (let i = 0; t && a.n > 2 && i < a.n; i += 3) lines.push([0, 1, 2].map(j => { const x = t.rows[i + j]; return x ? { text: `${MARKS[x.seat]} ${raw(x.seat)} ${x.sum}`, color: ink[x.seat] } : { text: '', color: '#000' }; }));
    if ($('scan')) $('scan').onclick = guarded(() => scanWall(code, () => openWall(code, '', id)));
    /* 大家一起选出最妙的一幅，记在桌上册那一页。 */
    const isTop = d => !!top && d.k === top.k && d.seat === top.seat, stars = () => app.querySelectorAll('[data-art]').forEach(b => { const [k, seat] = b.dataset.art.split('.').map(Number), w = o.rounds[k].pics.find(p => p.seat === seat).word; b.textContent = (isTop({ k, seat }) ? '★ ' : '') + w; }); stars();
    if (r) pickStar(o.rounds.flatMap((x, k) => x.pics.filter(p => p.pieces.length).map(p => ({ k, seat: p.seat, pieces: p.pieces, word: p.word, who: seatName(p.seat) }))), isTop, d => { const now = desks().find(x => x.id === r.id); if (!now) { openWall(code); return false; } const next = KP.star(now, d.k, d.seat); deskKeep(next); top = KP.starOf(next); stars(); return true; });
    $('poster').onclick = guarded(() => showPoster({ title, lines: top ? [...lines, [{ text: `★ 大家选的最妙一幅：${raw(top.seat)}的${top.word}`, color: '#17263a' }]] : lines, cells: o.rounds.flatMap((x, k) => x.pics.map(p => ({ pieces: p.pieces, color: ink[p.seat], word: (isTop({ k, seat: p.seat }) ? '★ ' : '') + p.word, note: `${raw(p.seat)}画，${p.ok}/${a.n - 1} 猜中` }))), inks: ink, cols: parts.length === 4 ? 4 : parts.length === 2 ? 2 : 3, foot: signoff() }, '全桌的画'));
    if (r) $('show').onclick = guarded(() => showCode(code, KP.wall(r).find(x => x.t === r.t))); if (here || id) $('back').onclick = guarded(() => id ? openDesk(id) : tableGo(here)); $('home').onclick = guarded(home);
  }
  /* 扫码会另开一个标签页；原来停在总分那页的，跟着更新。 */
  window.addEventListener('storage', e => { if (e.key !== DESKS && e.key !== TABLE || !app.querySelector('[data-over]') || document.querySelector('dialog[open]')) return; const s = tableSaved(); if (s && TB.turn(s).stage === 'over') tableOver(s, '收到新的画了。'); });

  /* ---- 面对面：手机平放在两人中间，上下各半屏，上半屏倒过来，两个人同时画、同时猜，见 facing.js ----
     两个人的手指会同时按着屏幕，这时浏览器不给 click，所以这里的按钮都直接认按下和抬手，见 tapOn。 */
  const FACING = 'quhua.facing', FACINGWAY = 'quhua.facingway';
  const facingSaved = () => { try { return FF.tidy(JSON.parse(read(FACING, 'null'))); } catch { return null; } };
  const facingNow = () => { const s = facingSaved(); return s && !FF.over(s) ? s : null; };
  const facingKeep = s => write(FACING, JSON.stringify(s));
  const facingCast = s => PLAYERS.map((p, i) => ({ ...p, name: s.names ? s.names[i] : p.name }));
  function tapOn(el, f) {
    let pid = null; const box = e => { const r = el.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; };
    el.addEventListener('pointerdown', e => { if (!e.button) pid = e.pointerId; });
    el.addEventListener('pointerup', e => { if (e.pointerId !== pid) return; pid = null; if (box(e)) f(); });
    el.addEventListener('pointercancel', () => { pid = null; });
    el.addEventListener('click', e => { if (!e.detail) f(true); }); // 键盘和读屏
  }
  function facingIntro() {
    onOther = null; const old = facingSaved(), going = old && !FF.over(old), [alike, rule] = read(FACINGWAY, '.').split('.'), raw = pairRaw(), fixed = params.get('seed');
    page(`<section class="page" data-rest><h2 tabindex="-1">面对面</h2><p>手机平放在两个人中间，一人半边屏幕，同时画、同时猜。</p>
      <ol class="rules"><li>各自领一个词。按住“看词”才显示，用手挡着点。</li><li>一起画 45 秒，边画边盯着对面的画。</li><li>看出来就点“猜对面”。每轮只能猜一次，猜了不能改。</li><li>你们是一队。前 20 秒猜中得 2 分，之后得 1 分，五轮满分 ${FF.FULL}。</li></ol>
      ${going ? `<button class="main" id="on">接着玩第 ${old.done.length + 1} 轮</button>` : ''}
      <h3>你们叫什么，可以不写</h3><div class="names">${raw.map((x, i) => `<input type="text" id="pair-${i}" maxlength="${M.CROWD.len}" autocomplete="off" aria-label="${i ? '坐在对面' : '坐在这边'}的人" placeholder="${i ? '坐对面的人' : '坐这边的人'}" value="${esc(x)}">`).join('')}</div><p class="note bad" id="names-note" aria-live="polite"></p>
      <h3 id="kind-title">画什么词</h3>${options('kind', [['', '普通词', '六个各不相同'], [1, '撞脸词', '六个都长得像']], alike || '')}
      <h3 id="rule-title">怎么画</h3>${options('rule', TB.RULES.map((r, i) => [i || '', r.name, r.tip]), rule || '', 'three')}
      <div class="foot"><button${going ? '' : ' class="main"'} id="start">放好手机，开始</button><button id="home">回首页</button></div></section>`);
    const $ = id => document.getElementById(id), val = q => app.querySelector(`[name=${q}]:checked`).value, two = () => [0, 1].map(i => $('pair-' + i).value);
    const check = () => { const e = M.parseNames(two()).error || ''; $('names-note').textContent = e; $('start').disabled = !!e; }; check();
    app.querySelectorAll('[id^=pair-]').forEach(i => { i.oninput = () => { write(PAIR_KEY, JSON.stringify(two())); check(); }; });
    app.querySelectorAll('[type=radio]').forEach(i => { i.onchange = () => write(FACINGWAY, [val('kind'), val('rule')].join('.')); });
    if (going) $('on').onclick = guarded(() => facingGo(old, true));
    $('start').onclick = guarded(() => {
      const b = $('start'); if (going && !b.dataset.armed) { b.dataset.armed = 1; b.textContent = '再点一次，放弃没打完的'; return say(b.textContent); }
      markSeen(); facingGo(FF.create(FF.make(!!val('kind'), fixed !== null && /^\d+$/.test(fixed) ? +fixed : newSeed(), +val('rule')), pair(two())));
    });
    $('home').onclick = guarded(home);
  }
  function facingGo(s, resumed) {
    onOther = null; people = facingCast(s); facingKeep(s); if (FF.over(s)) return facingOver(s);
    let r = FF.round(s); if (!r) { s.draw = null; r = FF.round(s); }
    const k = s.done.length, v0 = r.view(0), clock = K.createClock(() => performance.now(), r.phase === 'preview' ? -v0.countdown : v0.now), S6 = 6.2; if (r.phase === 'preview') clock.pause(); // 都看好词了才开始走
    page(`<section class="facing" data-facing><h2 class="sr" tabindex="-1">第 ${k + 1} 轮，共 ${FF.ROUNDS} 轮</h2>${[1, 0].map(i => `<div class="half" data-half="${i}" style="--me:var(--s${i})" role="group" aria-label="${esc(people[i].name)}这半边"></div>`).join('')}</section>
      <dialog id="pause" aria-labelledby="pause-title"><div class="pausebox"><h2 id="pause-title"></h2><p id="pause-text"></p><button class="main" id="resume">继续</button><button id="mute">${soundText()}</button><button id="leave">退出，下次接着玩</button></div></dialog>`);
    const root = app.querySelector('.facing'), pauseBox = document.getElementById('pause'); let over = false, savedAt = clock.read(), called = false, shown = false; const born = performance.now();
    root.addEventListener('touchmove', e => { if (e.cancelable) e.preventDefault(); }, { passive: false }); root.addEventListener('contextmenu', e => e.preventDefault());
    const keep = () => { if (r.phase === 'preview') return; s.draw = r.save(); facingKeep(s); };
    const running = () => r.phase === 'count' || r.phase === 'play', icon = shape => `<svg viewBox="-.3 -.3 6.6 6.6" aria-hidden="true"><path class="ink" style="stroke-width:.55" d="${S.pathOf(S.clamp({ shape, x: 3, y: 3, size: 5, rot: shape === 'line' ? 135 : 0 }))}"/></svg>`;
    const halves = [0, 1].map(i => half(i));

    /* 半边屏幕。mode：ready 看词，draw 画，guess 猜，result 揭晓。 */
    function half(i) {
      const box = root.querySelector(`[data-half="${i}"]`), flip = i === 1, q = x => box.querySelector(x), qs = x => [...box.querySelectorAll(x)], far = 1 - i;
      let mode = '', seen = false, ready = false, tool = null, sel = null, drag = null, ghost = null, rails = null, pick = null, warn = '', warnTimer = 0, peekTimer = 0;
      const complain = t => { warn = t; clearTimeout(warnTimer); warnTimer = setTimeout(() => { warn = ''; if (!over) render(); }, 2000); render(); };
      const PEEK = '<button data-peek><small>按住</small>看词</button>';
      function wirePeek() {
        const b = q('[data-peek]'), w = r.view(i), word = `${w.target + 1} ${w.words[w.target]}`; const show = on => { clearTimeout(peekTimer); b.classList.toggle('open', on); setHTML(b, on ? `<b>${esc(word)}</b>` : '<small>按住</small>看词'); if (on && !seen) { seen = true; render(); } };
        b.addEventListener('pointerdown', e => { if (!e.button) { b.setPointerCapture(e.pointerId); show(true); } });
        for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, () => show(false));
        b.addEventListener('click', e => { if (!e.detail) { show(true); peekTimer = setTimeout(() => show(false), 2000); } });
        show(false);
      }
      function to(next) {
        mode = next; drag = ghost = null; clearTimeout(peekTimer); const v = r.view(i); box.dataset.mode = mode;
        if (mode === 'ready') {
          box.innerHTML = `<p class="note">第 ${k + 1}/${FF.ROUNDS} 轮，${esc(v.groupName)}</p><ol class="faces">${v.words.map((w, j) => `<li><b>${j + 1}</b> ${esc(w)}</li>`).join('')}</ol><p class="limits">${limits(v) || (v.limit > 45000 ? `每幅画 <b>${v.limit / 1000} 秒</b>。` : '你要画其中一个，对面猜。')}</p><div class="bar">${PEEK}<button class="main" data-ready></button></div>`;
          wirePeek(); tapOn(q('[data-ready]'), () => { if (!seen) return complain('先看词'); ready = !ready; Z.play('guess'); render(); if (halves.every(h => h.ready)) begin(); });
        } else if (mode === 'draw') {
          box.innerHTML = `<div class="work"><svg class="board" viewBox="-.1 -.1 6.2 6.2" tabindex="0" role="application"><path class="grid" d="${Array.from({ length: 7 }, (_, j) => `M${j} 0V6M0 ${j}H6`).join('')}"/><text class="used" x="5.93" y="5.9" aria-hidden="true"></text><g data-ink></g><g data-mark></g><text class="count" x="3" y="3.05" aria-hidden="true"></text></svg>
            <p class="hint"></p><div class="kit"><button class="mini" data-mini></button><div class="keys6" data-row="add">${S.SHAPE_IDS.map(x => `<button data-tool="${x}" aria-pressed="false">${icon(x)}${S.SHAPES[x].name}</button>`).join('')}<button data-do="undo">撤销</button></div><div class="keys6" data-row="edit"><button data-do="turn">转 45°</button><button data-do="copy">复制</button><button data-do="bigger">放大</button><button data-do="smaller">缩小</button><button data-do="remove">删除</button><button data-do="done">好了</button></div></div></div>
            <div class="bar">${PEEK}<button class="main" data-guess></button><span class="time" role="timer" aria-label="剩余秒数"></span><button data-stop aria-label="暂停">停</button></div>`;
          wirePeek(); wireBoard(q('.board')); qs('[data-tool]').forEach(wireTool); qs('[data-do]').forEach(b => tapOn(b, () => command(b.dataset.do)));
          const ask = () => { const w = r.view(i); if (w.phase !== 'play') return complain('倒数完才能猜'); pick = null; to('guess'); }; tapOn(q('[data-guess]'), () => { if (r.view(i).mine === null) ask(); }); tapOn(q('[data-mini]'), ask); tapOn(q('[data-stop]'), () => halt());
        } else if (mode === 'guess') {
          box.innerHTML = `<div class="work"><div class="look2"><span class="time" role="timer" aria-label="剩余秒数"></span><div data-pic></div><div class="two"><button data-back>返回</button><button class="main" data-send>先选</button></div></div><div class="faces six2">${v.words.map((w, j) => `<button data-word="${j}" aria-pressed="false"><b>${j + 1}</b>${esc(w)}</button>`).join('')}</div></div>`;
          qs('[data-word]').forEach(b => tapOn(b, () => { if (r.view(i).mine !== null) return; pick = pick === +b.dataset.word ? null : +b.dataset.word; render(); })); tapOn(q('[data-back]'), () => to('draw'));
          tapOn(q('[data-send]'), () => { if (pick === null) return; const x = r.guess(i, pick, clock.read()); keep(); if (x.ok) Z.play('guess'); if (r.phase === 'reveal') return sync(); to('draw'); if (x.ok) halves[far].told(); else complain(x.reason); });
        } else {
          const [me, them] = [v.result[i], v.result[far]], n = [me, them].filter(x => x.points).length, line = (x, who) => x.points ? `<b class="yes">✓ ${who}猜中 +${x.points}</b><small>${secs(x.t)} 秒</small>` : `<b class="no">✗ ${who}${x.guess === FF.NONE ? '没来得及猜' : `猜成${esc(v.words[x.guess])}`}</b>`;
          box.innerHTML = `<p class="gain">${['一个都没猜中', '猜中一个', '两个都猜中'][n]}，得 ${me.points + them.points} 分</p><div class="show"><figure>${picture(v.theirs, far)}<figcaption>对面画的<b>${esc(v.words[me.word])}</b>${line(me, '你')}</figcaption></figure><figure>${picture(v.pieces, i)}<figcaption>你画的<b>${esc(v.words[them.word])}</b>${line(them, '对面')}</figcaption></figure></div><div class="bar"><button class="main" data-next>${k + 1 < FF.ROUNDS ? `第 ${k + 2} 轮` : '看总分'}</button></div>`;
          const shown = performance.now(); tapOn(q('[data-next]'), () => { if (over || performance.now() - shown < 800) return; over = true; if (FF.next(s, r)) facingGo(s); }); // 时间到时手指可能还在画
        }
        render(); if (mode === 'guess' || mode === 'draw') tell();
      }
      const hint = v => warn || (drag && drag.moved ? '' : tool ? `点一格放${S.SHAPES[tool].name}` : sel !== null ? '拖动，拖黄点缩放' : v.guessed[far] && v.mine === null ? '对面猜过你了' : v.kit ? `只给${S.kitName(v.kit)}` : v.still ? '这一轮不许旋转' : !v.pieces.length ? '选图元，点格子' : '');
      function render() {
        const v = r.view(i);
        if (mode === 'ready') { const b = q('[data-ready]'), t = ready ? '等对面，点一下反悔' : seen ? '看好了' : '先看词'; if (b.textContent !== t) b.textContent = t; b.setAttribute('aria-disabled', !seen); b.setAttribute('aria-pressed', ready); return; }
        if (mode === 'guess') { setHTML(q('[data-pic]'), picture(v.theirs, far)); if (v.mine !== null) { q('[data-send]').textContent = '猜过了'; q('[data-send]').disabled = true; return; } qs('[data-word]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.word === pick)); const b = q('[data-send]'); b.disabled = pick === null; b.textContent = pick === null ? '先选' : `猜 ${pick + 1}`; return; }
        if (mode !== 'draw') return;
        const ps = v.pieces, full = ps.length >= v.cap; if (!ps.some(p => p.id === sel)) sel = null;
        const shown = drag && drag.at ? ps.map(p => p.id === sel ? S.clamp({ ...p, ...drag.at }) : p) : ps, p = shown.find(x => x.id === sel), track = (rails || []).map(g => `<path class="rail" d="${g.x === undefined ? `M0 ${g.y}H6` : `M${g.x} 0V6`}"/>`).join('');
        setHTML(q('[data-ink]'), inks(shown));
        setHTML(q('[data-mark]'), p ? (b => `<rect class="sel" x="${b.x0 - .14}" y="${b.y0 - .14}" width="${b.x1 - b.x0 + .28}" height="${b.y1 - b.y0 + .28}" rx=".1"/>`)(S.bbox(p)) + (g => `<circle class="grip" cx="${g.x}" cy="${g.y}" r=".3"/>`)(S.grip(p)) + (drag && drag.at ? track : '') : ghost ? `<path class="ink ghost" d="${S.pathOf(S.clamp({ size: 2, rot: 0, ...ghost }))}"/>${track}` : '');
        setHTML(q('[data-mini]'), picture(v.theirs, far));
        const used = q('.used'), tally = `${ps.length}/${v.cap}`; if (used.textContent !== tally) used.textContent = tally; used.classList.toggle('full', full);
        const h = q('.hint'), t = hint(v); if (h.textContent !== t) h.textContent = t; h.classList.toggle('bad', !!warn);
        q('[data-row=add]').hidden = sel !== null; q('[data-row=edit]').hidden = sel === null;
        qs('[data-tool]').forEach(b => { b.setAttribute('aria-pressed', b.dataset.tool === tool); b.setAttribute('aria-disabled', full || !!v.kit && !v.kit.includes(b.dataset.tool)); });
        q('[data-do=undo]').setAttribute('aria-disabled', !v.canUndo); q('[data-do=turn]').setAttribute('aria-disabled', v.still || !!p && p.shape === 'circle'); q('[data-do=copy]').setAttribute('aria-disabled', full);
        const b = q('[data-guess]'), label = v.mine === null ? '猜对面' : '猜过了'; if (b.textContent !== label) b.textContent = label; b.disabled = v.mine !== null;
        q('.board').setAttribute('aria-label', `${people[i].name}的画板，${describe(ps)}。${p ? `选中${S.tell(p)}。` : ''}方向键细移选中的图元，R 旋转，删除键删掉`);
      }
      function run(a) {
        const x = r.act(i, a, clock.read()); if (r.phase === 'reveal') { sync(); return x; } if (!x.ok) { complain(x.reason); return x; }
        keep(); warn = ''; if (a.type === 'add') { Z.play('drop'); sel = x.id; tool = null; } render(); halves[far].render(); return x;
      }
      function command(name) {
        const v = r.view(i), p = v.pieces.find(x => x.id === sel); if (v.phase !== 'play') return complain('准备开画');
        if (name === 'done') { sel = null; warn = ''; return render(); } if (name === 'undo') return run({ type: 'undo' }); if (!p) return;
        if (name === 'turn') run({ type: 'rotate', id: sel }); else if (name === 'remove') run({ type: 'remove', id: sel });
        else if (name === 'copy') run({ type: 'add', shape: p.shape, size: p.size, rot: p.rot, ...S.beside(p, v.pieces) }); else run({ type: 'resize', id: sel, by: name === 'bigger' ? 1 : -1 });
      }
      /* 屏幕上的点换成格子；上半屏是倒过来的。 */
      const grid = e => { const b = q('.board').getBoundingClientRect(), n = S6 / b.width, x = (e.clientX - b.left) * n - .1, y = (e.clientY - b.top) * n - .1; return flip ? { x: 6 - x, y: 6 - y } : { x, y }; };
      const inside = g => g.x >= -.1 && g.x <= 6.1 && g.y >= -.1 && g.y <= 6.1, snap = x => Math.min(6, Math.max(0, Math.round(x * 4) / 4)), mid = x => Math.min(5, Math.max(0, Math.floor(x))) + .5, reach = () => 22 * S6 / q('.board').getBoundingClientRect().width; // reach：手指管得到几格
      const moved = e => Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 10;
      const drop = () => { if (drag) { drag = ghost = rails = null; if (mode === 'draw' && !over) render(); } };
      function wireBoard(board) {
        board.addEventListener('pointerdown', e => {
          if (e.button || drag) return; const g = grid(e), v = r.view(i), p = v.pieces.find(x => x.id === sel), c = p && !tool && S.grip(p), base = { pid: e.pointerId, g, sx: e.clientX, sy: e.clientY, moved: false, at: null };
          if (c && Math.hypot(g.x - c.x, g.y - c.y) <= Math.max(.5, reach())) drag = { ...base, p, grip: true };
          else { const under = tool ? [] : S.hits(v.pieces, g.x, g.y, Math.max(.5, reach())); drag = { ...base, p: under.find(h => h.id === sel) || under[0] || null }; if (tool) { ghost = { shape: tool, x: mid(g.x), y: mid(g.y) }; } }
          board.setPointerCapture(e.pointerId); render();
        });
        board.addEventListener('pointermove', e => {
          if (!drag || drag.pull || e.pointerId !== drag.pid) return; const g = grid(e); drag.moved = drag.moved || moved(e);
          if (tool) { ghost = inside(g) ? { shape: tool, x: mid(g.x), y: mid(g.y) } : null; return render(); } if (!drag.moved || !drag.p) return;
          const v = r.view(i), now = v.pieces.find(x => x.id === drag.p.id); if (!now) return drop(); sel = drag.p.id; drag.at = rails = null;
          if (drag.grip) { const t = S.twist(drag.p, drag.g, g); if (v.still) t.rot = drag.p.rot; if (t.size !== drag.p.size || t.rot !== drag.p.rot) drag.at = t; }
          else if (inside(g)) { const { guides, ...at } = S.align({ ...drag.p, x: snap(drag.p.x + g.x - drag.g.x), y: snap(drag.p.y + g.y - drag.g.y) }, v.pieces.filter(p => p.id !== sel)); drag.at = at; rails = guides; }
          render();
        });
        board.addEventListener('pointerup', e => {
          if (!drag || drag.pull || e.pointerId !== drag.pid) return; const d = drag, g = grid(e); drag = ghost = rails = null;
          if (d.at) return run({ type: d.grip ? 'adjust' : 'move', id: d.p.id, ...d.at });
          if (d.grip && !d.moved) return d.p.shape === 'circle' ? complain('圆转了也一样') : run({ type: 'adjust', id: d.p.id, size: d.p.size, rot: (d.p.rot + 90) % (d.p.shape === 'line' ? 180 : 360) });
          if (tool && inside(g)) return run({ type: 'add', shape: tool, x: mid(g.x), y: mid(g.y) });
          if (!d.moved && inside(g)) { const list = S.hits(r.view(i).pieces, g.x, g.y, Math.max(.5, reach())).map(p => p.id); sel = list.length ? list[(list.indexOf(sel) + 1) % list.length] : null; }
          render();
        });
        for (const t of ['pointercancel', 'lostpointercapture']) board.addEventListener(t, () => { if (drag && !drag.pull) drop(); });
        board.addEventListener('keydown', e => {
          const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], p = r.view(i).pieces.find(x => x.id === sel);
          if (d && p) run({ type: 'move', id: sel, x: p.x + d[0] / 4, y: p.y + d[1] / 4, fine: true }); else if (/^r$/i.test(e.key) && p) command('turn'); else if (/^(Delete|Backspace)$/.test(e.key) && p) command('remove'); else return; e.preventDefault();
        });
      }
      /* 图元：点一下拿起来，再点格子；也能直接拖进画板。 */
      function wireTool(b) {
        const shape = b.dataset.tool, may = () => { const v = r.view(i); return v.phase !== 'play' ? '准备开画' : v.kit && !v.kit.includes(shape) ? `只给${S.kitName(v.kit)}` : v.pieces.length >= v.cap ? `${v.cap} 件用满了` : ''; };
        b.addEventListener('pointerdown', e => { if (e.button || drag) return; const bad = may(); if (bad) return complain(bad); drag = { pull: true, pid: e.pointerId, sx: e.clientX, sy: e.clientY, moved: false }; b.setPointerCapture(e.pointerId); });
        b.addEventListener('pointermove', e => { if (!drag || !drag.pull || e.pointerId !== drag.pid) return; drag.moved = drag.moved || moved(e); if (!drag.moved) return; const g = grid(e); ghost = rails = null; if (inside(g)) { const { guides, ...at } = S.align({ shape, size: 2, rot: 0, x: snap(g.x), y: snap(g.y) }, r.view(i).pieces); ghost = { shape, ...at }; rails = guides; } render(); });
        b.addEventListener('pointerup', e => { if (!drag || !drag.pull || e.pointerId !== drag.pid) return; const g = ghost; drag = ghost = rails = null; if (g) return run({ type: 'add', ...g }); tool = tool === shape ? null : shape; warn = ''; render(); });
        for (const t of ['pointercancel', 'lostpointercapture']) b.addEventListener(t, () => { if (drag && drag.pull) drop(); });
        b.addEventListener('click', e => { if (e.detail) return; const bad = may(); if (bad) complain(bad); else run({ type: 'add', shape, x: 3, y: 3 }); }); // 键盘和读屏：直接放在正中
      }
      /* 剩几秒，倒数到几。换面板时也要马上写上。 */
      const tell = () => { const t = clock.read(), left = Math.ceil((v0.limit - Math.max(0, t)) / 1000); time(String(left), t < 0 ? String(Math.ceil(-t / 1000)) : '', left <= 10); };
      const time = (left, n, late) => { const e = q('.time'); if (e) { if (e.textContent !== left) e.textContent = left; e.classList.toggle('late', late); } const c = q('.count'); if (c && c.textContent !== n) c.textContent = n; };
      return { to, render, drop, tell, told: () => { if (mode === 'draw') complain('对面猜过你了'); }, get ready() { return ready; }, off: () => { clearTimeout(warnTimer); clearTimeout(peekTimer); } };
    }

    function begin() { if (!r.start(-v0.countdown).ok) return; clock.resume(); halves.forEach(h => h.to('draw')); keep(); sync(); }
    function halt(why) { if (over || pauseBox.open || !running()) return; halves.forEach(h => h.drop()); sync(); if (!running()) return; keep(); clock.pause(); const [t, d] = why || ['已暂停', '两边的时间都停住了。']; document.getElementById('pause-title').textContent = t; document.getElementById('pause-text').textContent = d; tilt(); pauseBox.showModal(); }
    const flat = matchMedia('(orientation:landscape) and (max-height:449px) and (pointer:coarse)');
    const tilt = () => { document.getElementById('resume').disabled = flat.matches; if (flat.matches) { document.getElementById('pause-title').textContent = '请把手机竖过来'; document.getElementById('pause-text').textContent = '横着放不下两块画板。可以锁定屏幕方向，免得平放时自己转。'; } };
    const onTilt = () => pauseBox.open ? tilt() : flat.matches && halt(), onHide = () => { if (document.hidden) halt(); };
    pauseBox.addEventListener('close', () => { if (over) return; if (flat.matches) return pauseBox.showModal(); clock.resume(); if (document.hidden) halt(); });
    document.getElementById('resume').onclick = () => pauseBox.close(); document.getElementById('leave').onclick = () => { keep(); home(); };
    document.getElementById('mute').onclick = e => { Z.set(!Z.on); e.currentTarget.textContent = soundText(); Z.play('guess'); };
    flat.addEventListener('change', onTilt); document.addEventListener('visibilitychange', onHide);
    function sync() {
      if (over || shown || r.phase === 'preview') return; r.advanceTo(clock.read());
      if (r.phase === 'reveal') { shown = true; clearInterval(timer); keep(); if (pauseBox.open) pauseBox.close(); const n = r.view(0).result.filter(x => x.points).length; halves.forEach(h => h.to('result')); if (performance.now() - born > 300) { Z.play(n ? 'good' : 'bad'); if (n) burst(n / 2); } return; }
      const t = clock.read(), left = Math.ceil((v0.limit - Math.max(0, t)) / 1000); halves.forEach(h => h.tell());
      if (left <= 10 && !called) { called = true; Z.play('late'); } if (t - savedAt >= 1000) { savedAt = t; keep(); }
    }
    const timer = setInterval(sync, TICK);
    stopRound = () => { over = true; clearInterval(timer); halves.forEach(h => h.off()); flat.removeEventListener('change', onTilt); document.removeEventListener('visibilitychange', onHide); };
    halves.forEach(h => h.to(r.phase === 'preview' ? 'ready' : 'draw')); sync();
    if (running() && resumed) halt([`接着第 ${k + 1} 轮`, '画和时间都停在上次离开的时候。']); onTilt();
  }
  function facingOver(s) {
    const t = FF.total(s), rs = FF.rounds(s), leaf = FF.page(s, today()), bond = M.bond(t.hits), who = [0, 1].map(i => esc(people[i].name)), had = mates().some(x => x.id === leaf.id); if (!had) write(MATES, JSON.stringify(E.put(mates(), leaf)));
    const deals = TB.deal(s.code), finds = rs.flatMap((r, k) => [0, 1].flatMap(i => B.found('party', { groupName: r.name, words: W.at(deals[k].group).words.map(w => w.name), answer: deals[k].targets[i], pieces: r.pics[i], guesses: s.done[k].g[1 - i] === FF.NONE ? [] : [{ word: s.done[k].g[1 - i], t: s.done[k].t[1 - i] }], limit: 45000 * (TB.limit(s.code, k).pace || 1) }))), { list, fresh } = B.add(album(), finds); if (finds.length) write(ALBUM, JSON.stringify(list));
    page(`<section class="page" data-rest><p class="note">面对面，五轮打完</p><h2 tabindex="-1">${t.points} 分，满分 ${FF.FULL}</h2><p class="tally"><b>${bond.name}</b></p>
      <p>10 次里猜中 ${t.hits} 次${t.fast ? `，其中 ${t.fast} 次在前${TB.about(s.code).rule === 1 ? ' 40 ' : ' 20 '}秒` : ''}。${t.quick === null ? '' : `最快一次只用了 ${secs(t.quick)} 秒。`}</p>${fresh.length ? `<p class="gift">新收进画册：<b>${fresh.map(esc).join('、')}</b>。</p>` : ''}
      ${rs.map((r, k) => `<h3>第 ${k + 1} 轮：${esc(r.name)}</h3><div class="gallery">${[0, 1].map(i => { const x = r.each[1 - i]; return `<figure class="lesson">${picture(r.pics[i], i)}<figcaption><b>${esc(r.words[i])}</b><small>${who[i]}画</small><small>${x.ok ? `✓ ${who[1 - i]} ${secs(x.t)} 秒猜中，+${x.points}` : `✗ ${who[1 - i]}${x.said ? `猜成${esc(x.said)}` : '没来得及猜'}`}</small></figcaption></figure>`; }).join('')}</div>`).join('')}
      <div class="foot"><button class="main" id="again">换一批题再来</button><button id="leaf">在默契册里看这一局，存成图</button><button id="home">回首页</button></div></section>`);
    const $ = id => document.getElementById(id), a = TB.about(s.code); if (!had && t.hits > 5) burst(2);
    $('again').onclick = guarded(() => facingGo(FF.create(FF.make(a.alike, newSeed(), a.rule), s.names))); $('leaf').onclick = guarded(() => mates().some(x => x.id === leaf.id) ? openLeaf(leaf.id, E.crewOf(leaf)) : openMates()); $('home').onclick = guarded(home);
  }

  /* ---- 越传越歪：词变成画，画变成字，字再变成画，见 tale.js。一台手机轮着传，或发链接在群里接。不碰整局的存档 ---- */
  const TALE = 'quhua.tale', HAND = 'quhua.hand', TALES = 'quhua.tales', ME_KEY = 'quhua.me'; // 一台手机上正在传的；链接接龙里自己手上的；传画册；自己的名字
  const tales = () => { try { return N.tidy(JSON.parse(read(TALES, '[]'))); } catch { return []; } };
  const taleOf = key => { try { return N.resume(JSON.parse(read(key, 'null'))); } catch { return null; } };
  const taleKeep = c => { write(c.names ? TALE : HAND, JSON.stringify(c)); return true; };
  /* 自己这一手做完了没有；手上有没有还没交出去的东西。 */
  const didIt = h => h.s.length > (h.from ? (N.unpack(h.from) || { s: [] }).s || [] : []).length, owing = h => !!h && !h.sent && h.s.length < h.total && (didIt(h) || !!h.draft || !!h.from);
  const quoted = t => `“${esc(t)}”`, handName = k => `第 ${k + 1} 手`;
  const taleNote = () => { const c = taleOf(TALE), h = taleOf(HAND); return owing(h) ? didIt(h) ? '你那一手还没传出去' : '有一手等你做' : c && N.turn(c).stage !== 'done' ? `接着传，第 ${c.s.length + 1} 手，共 ${c.total} 手` : '词变画，画变字'; };
  /* 首页上的提示：朋友传来的一手，或者传完的一整条。 */
  function taleCard(t) {
    if (t.error) return `<p class="gift">朋友传来的打不开：${esc(t.error)}。</p>`;
    const h = taleOf(HAND), mine = h && h.from === t.hash, k = t.s.length;
    if (t.done) return `<div class="gift dare"><h2>越传越歪，传完了</h2><p>一共传了 ${t.total} 手，来看看歪成了什么样。</p><button class="main" id="talego">从头看</button></div>`;
    return `<div class="gift dare"><h2>朋友传来${N.drawn(k) ? '一句话，请你画' : '一幅画，请你写'}</h2><p>${mine && h.s.length > k ? '这一手你已经接过了，可以再复制一次链接，或者重做。' : `越传越歪：${N.drawn(k) ? '照着这句话画出来' : '看着画，写出你觉得是什么'}，再传给下一个人。你是${handName(k)}，共 ${t.total} 手${t.few ? `，这一条每幅最多 ${N.FEW} 件图元` : ''}。`}</p><button class="main" id="talego">${mine ? h.s.length > k ? '看我那一手' : h.draft ? '接着画' : '来接' : '来接'}</button></div>`;
  }
  function taleTake(t) {
    if (t.done) { dropDare(); markSeen(); const r = N.of(t, today()); write(TALES, JSON.stringify(N.put(tales(), r))); return taleShow(r.id, { fresh: true }); }
    const h = taleOf(HAND), b = document.getElementById('talego');
    if (owing(h) && h.from !== t.hash && !b.dataset.armed) { b.dataset.armed = 1; b.textContent = '再点一次，放弃我手上那一手'; return say(b.textContent); }
    const c = h && h.from === t.hash ? h : N.create({ total: t.total, few: t.few, pace: 2, w: t.w, s: t.s, from: t.hash });
    taleKeep(c); if (c.s.length > t.s.length) { dropDare(); return handOver(c); } handNext(c);
  }
  let taleWay = '';
  function taleIntro() {
    onOther = null; people = SEAT; const old = taleOf(TALE), hand = taleOf(HAND), going = old && N.turn(old).stage !== 'done', held = hand && hand.s.length < hand.total && (owing(hand) || hand.sent), did = held && didIt(hand), shelf = tales(); if (!taleWay || going) taleWay = going && N.alone(old) ? 'lone' : taleWay === 'link' ? 'link' : 'table'; // 有没传完的，就先摆出那一种
    const extra = old && old.names && old.bots && !N.alone(old) ? 1 : 0;
    let names = []; try { names = JSON.parse(read(NAMES_KEY, '[]')).map(String); } catch { /* 坏了就重填 */ }
    const heads = old && old.names && !N.alone(old) ? old.names.length - extra : Math.min(N.CROWD.max, Math.max(4, names.filter(Boolean).length));
    page(`<section class="page" data-tale><h2 tabindex="-1">越传越歪</h2>
      <ol class="rules"><li>第一个人拿到一个词，用图元画出来。</li><li>下一个人只看画，写下觉得是什么。再下一个人只看字，照着画。</li><li>一手手传下去，最后从头摊开看。没有输赢，越歪越好笑。</li></ol>
      ${going ? `<button class="main" id="on">接着传第 ${old.s.length + 1} 手，共 ${old.total} 手</button>` : ''}${held ? `<button${going || hand.sent ? '' : ' class="main"'} id="held">${did ? '看我那一手，再复制链接' : '接着做我那一手'}</button>` : ''}
      <h3 id="way-title">怎么传</h3>${options('way', [['lone', '一个人', '甲和乙来接'], ['table', '一台手机', '坐一起轮着传'], ['link', '发链接', '群里一人一手']], taleWay, 'three')}
      <div class="opt" data-for="lone"><div class="talk"><p class="c1">${face(1, 'good')}<span><b>甲</b>性子急，瞄一眼就写，还爱添话</span></p><p class="c2">${face(2, 'calm')}<span><b>乙</b>一板一眼，看不懂就数图形</span></p></div>
        <h3 id="first-title">谁起头</h3>${options('first', [['me', '我起头', '传到最后看歪没歪'], ['bot', '甲起头', '词先不告诉你']], going && N.alone(old) && old.bots[0] === 0 ? 'bot' : 'me')}
        ${meField()}</div>
      <div class="opt" data-for="table"><h3 id="heads-title">几个人</h3>${options('heads', [2, 3, 4, 5, 6].map(n => [n, n + ' 人']), heads, 'five')}
        <h3>按座位顺序写名字，可以不写</h3><div class="names">${M.NICK.map((d, i) => `<input type="text" id="name-${i}" maxlength="${M.CROWD.len}" autocomplete="off" aria-label="第 ${i + 1} 个人的名字" placeholder="${d}" value="${esc(names[i] || '')}">`).join('')}</div>
        <h3 id="extra-title">要不要机器也来</h3>${options('extra', [[0, '就我们几个'], [1, '甲也来接', '坐在最后一位']], extra)}</div>
      <h3 id="hands-title">一共传几手</h3>${options('hands', N.HANDS.map(h => [h, h + ' 手', `${h / 2} 幅画`]), 6, 'three')}<p class="note" id="hands-note" aria-live="polite"></p>
      <h3 id="few-title">每幅最多几件</h3>${options('few', [['', `${N.CAP} 件`, '说得清楚些'], [1, `${N.FEW} 件`, '更容易歪']], old && going ? old.few || '' : '')}
      <div class="opt" data-for="table lone"><h3 id="pace-title">每幅限时</h3>${options('pace', [[1, '45 秒'], [2, '90 秒']], old ? old.pace : 1)}</div>
      <p class="note bad" id="names-note" aria-live="polite"></p>
      <div class="foot"><button${going || held && !hand.sent ? '' : ' class="main"'} id="go-tale"></button>${shelf.length ? `<button id="tales">传画册（${shelf.length} 条）</button>` : ''}<button id="home">回首页</button></div></section>`);
    const $ = id => document.getElementById(id), val = n => app.querySelector(`[name=${n}]:checked`).value;
    const check = () => {
      const way = taleWay = val('way'), table = way === 'table', solo = way === 'lone', n = +val('heads'), full = n === N.CROWD.max; if (full) app.querySelector('[name=extra][value="0"]').checked = true; app.querySelector('[name=extra][value="1"]').disabled = full;
      const bot = table && val('extra') === '1', seats = solo ? 3 : n + bot, can = way === 'link' ? N.HANDS : N.lengths(seats), who = M.parseNames([...M.NICK.slice(0, n).map((_, i) => $('name-' + i).value), ...bot ? ['甲'] : []]);
      app.querySelectorAll('.opt').forEach(e => { e.hidden = !e.dataset.for.split(' ').includes(way); }); M.NICK.forEach((_, i) => { $('name-' + i).hidden = i >= n; });
      N.HANDS.forEach(h => { app.querySelector(`[name=hands][value="${h}"]`).disabled = !can.includes(h); }); if (!can.includes(+val('hands'))) app.querySelector(`[name=hands][value="${can[0]}"]`).checked = true;
      const total = +val('hands'), times = Math.ceil(total / seats), mine = val('first') === 'me', turns = Array.from({ length: total }, (_, i) => i % 3).filter(i => i === (mine ? 0 : 1)).length;
      $('hands-note').textContent = solo ? `你做 ${turns} 手，其余甲和乙来。4 手轮不开，所以灰掉。` : !table ? '每人画的时候有 90 秒。最后一手做完，就能把整条发回群里。' : `${times > 1 ? seats * times === total ? `每人轮到 ${times} 次。` : `有人会轮到 ${times} 次。` : '每人一次。'}${can.length < N.HANDS.length ? '灰掉的几种，要么轮不到每个人，要么最后又回到知道词的人手里。' : ''}`;
      $('names-note').textContent = table ? who.error : ''; const b = $('go-tale'); b.disabled = table && !!who.error; b.textContent = solo ? mine ? '开始，我来起头' : '开始，让甲起头' : table ? `开始，交给${who.names[0]}起头` : '我来起头'; delete b.dataset.armed;
      return { way, names: who.names, bots: bot ? [n] : [], total, few: !!val('few'), pace: way === 'link' ? 2 : +val('pace'), first: mine };
    };
    app.querySelectorAll('[type=radio]').forEach(i => { i.onchange = check; });
    app.querySelectorAll('[id^=name-]').forEach(i => { i.oninput = () => { write(NAMES_KEY, JSON.stringify(M.NICK.map((_, k) => $('name-' + k).value))); check(); }; });
    if (going) $('on').onclick = guarded(() => tableNext(old)); if (held) $('held').onclick = guarded(() => did ? handOver(hand) : handNext(hand));
    if (shelf.length) $('tales').onclick = guarded(openTales); $('home').onclick = guarded(home); wireMe(); check();
    $('go-tale').onclick = guarded(() => {
      const b = $('go-tale'), drop = taleWay === 'link' ? owing(hand) : going;
      if (drop && !b.dataset.armed) { b.dataset.armed = 1; b.textContent = taleWay === 'link' ? '再点一次，放弃我手上那一手' : '再点一次，放弃没传完的那条'; return say(b.textContent); }
      const o = check(); if (b.disabled) return; markSeen(); const c = o.way === 'lone' ? N.lone({ ...o, me: read(ME_KEY, '') }) : N.create({ total: o.total, few: o.few, pace: o.pace, ...o.way === 'table' && { names: o.names, bots: o.bots } }); taleKeep(c); if (c.names) tableNext(c); else handNext(c);
    });
  }
  /* 起头：抽一个词，也可以自己写。 */
  const anyStart = not => { let w; do w = N.STARTS[Math.floor(Math.random() * N.STARTS.length)]; while (w === not); return w; };
  function taleWord(c, go) {
    const draw = () => anyStart(c.typed); if (!c.typed) { c.typed = draw(); taleKeep(c); }
    page(`<section class="page" data-tale><p class="note">第 1 手，共 ${c.total} 手</p><h2 tabindex="-1">你来起头：传什么？</h2><p>抽到什么画什么，也可以改成自己想的。${c.names && !N.alone(c) ? '别让旁边的人看见。' : ''}</p>
      <input type="text" id="said" maxlength="${N.LEN}" autocomplete="off" aria-label="起头的词，最多 ${N.LEN} 个字" value="${esc(c.typed)}"><button id="other">换一个</button>
      <p class="note">点了就倒数，然后有 ${45 * c.pace} 秒来画，最多 ${N.capOf(c)} 件图元。</p>
      <div class="foot"><button class="main" id="ok">就它了，开始画</button><button id="home">${c.names ? '先到这里' : '回首页'}</button></div></section>`);
    const $ = id => document.getElementById(id), box = $('said'), look = () => { c.typed = box.value; $('ok').disabled = !N.tidyText(box.value); taleKeep(c); };
    box.oninput = look; $('other').onclick = () => { box.value = draw(); look(); say(box.value); }; $('home').onclick = guarded(home);
    $('ok').onclick = guarded(() => { if (N.begin(c, box.value)) { taleKeep(c); go(); } });
  }
  /* 画一手。seat 只管颜色；画到一半的存着，刷新后接着画。o 里是离开、藏起来时去哪。 */
  function taleDraw(c, seat, o) {
    const { cue, k } = N.turn(c), opts = { seed: 1, words: [cue], targets: [0], alone: true, pace: c.pace, cap: N.capOf(c) }; let game = null, resumed = !!c.draft;
    if (c.draft) { try { game = G.restore(opts, c.draft); } catch { /* 坏了就重画 */ } }
    if (!game) { resumed = false; game = G.createGame(opts); game.act(0, { type: 'start' }); }
    const end = () => {
      const { pieces } = game.view(0).boards[0]; c.draft = null; if (N.add(c, pieces, read(ME_KEY, ''))) { taleKeep(c); return o.end(); } taleKeep(c);
      page(`<section class="page" data-tale><h2 tabindex="-1">这幅还是空的</h2><p>一件图元都没放，下一个人没法看。再画一次吧。</p><div class="foot"><button class="main" id="again">重画</button></div></section>`); if (o.hide) onHidden(o.hide);
      document.getElementById('again').onclick = guarded(() => taleDraw(c, seat, o));
    };
    if (game.phase === 'reveal') return end();
    play(game, { seat, save: () => { c.draft = game.save(); return taleKeep(c); }, leave: home, hide: o.hide, end, paused: resumed && !o.hide && [`接着画${handName(k)}`, '画和时间都停在上次离开的时候。'] });
  }
  /* 看着画写字的那一页，两种传法共用。 */
  const writeForm = (c, ask) => `<p class="note">${handName(c.s.length)}，共 ${c.total} 手</p><h2 tabindex="-1">这画的是什么？</h2>${plain(N.turn(c).cue, (c.s.length - 1) % N.CROWD.max, 'big')}
      <input type="text" id="said" maxlength="${N.LEN}" autocomplete="off" aria-label="这画的是什么，最多 ${N.LEN} 个字" placeholder="看成什么就写什么" value="${esc(c.typed)}">${ask}<p class="note">最多 ${N.LEN} 个字。下一个人只看得到你写的字。</p>`;
  /* 手机键盘弹出来会盖住半个屏幕：看得见的地方明显变矮时，把画缩小，和输入框、按钮一起摆在键盘上面，边看边写。 */
  function aboveKeys(box) {
    const v = window.visualViewport, sec = app.firstElementChild; if (!v) return; let wide = 0, tall = 0;
    const fit = () => {
      if (!sec.isConnected) { v.removeEventListener('resize', fit); v.removeEventListener('scroll', fit); return; }
      if (v.scale > 1.01) return; if (Math.abs(v.width - wide) > 1) { wide = v.width; tall = 0; } tall = Math.max(tall, innerHeight, v.height);
      const on = v.height < tall * .78 && (document.activeElement === box || sec.classList.contains('typing')); sec.classList.toggle('typing', on); // 点按钮时输入框先失去焦点，键盘收起前别挪动按钮
      sec.style.setProperty('--see', v.height + 'px'); sec.style.setProperty('--top', v.offsetTop + 'px');
    };
    v.addEventListener('resize', fit); v.addEventListener('scroll', fit); box.addEventListener('focus', fit); fit();
  }
  function wireWrite(c, go) {
    const box = document.getElementById('said'), b = document.getElementById('ok'), look = () => { b.disabled = !N.tidyText(box.value); }; look();
    box.oninput = () => { c.typed = box.value; taleKeep(c); look(); }; const send = guarded(() => { if (N.add(c, box.value, read(ME_KEY, ''))) { taleKeep(c); go(); } }); b.onclick = send; box.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) send(); }; aboveKeys(box);
  }

  /* ---- 一台手机轮着传：每一手之间都有交接页 ---- */
  function tableNext(c, took) {
    const { stage, who, k, cue } = N.turn(c), name = c.names[who]; people = c.names.map((n, i) => ({ name: n, mark: MARKS[i] })); onOther = null; const relock = () => tableNext(c), solo = N.alone(c);
    if (N.isBot(c)) return botTurn(c);
    if (stage === 'done') {
      const r = N.of(c, today()); write(TALES, JSON.stringify(N.put(tales(), r))); write(TALE, 'null'); if (solo) return taleShow(r.id, { fresh: true, crew: c });
      page(`<section class="page pass" data-tale><h2 tabindex="-1">传完了，<strong>大家一起看</strong></h2><p>把手机放到中间，从起头的词开始，一手一手翻。</p><div class="foot"><button class="main" id="look">从头看</button></div></section>`);
      document.getElementById('look').onclick = guarded(() => taleShow(r.id, { fresh: true, crew: c })); return;
    }
    if (solo) return loneNext(c);
    if (took !== k) {
      page(`<section class="page pass" data-tale><p class="note">${handName(k)}，共 ${c.total} 手</p><h2 tabindex="-1">请交给<strong class="c${who}">${MARKS[who]} ${esc(name)}</strong></h2>
        <p>${stage === 'word' ? '接手后抽一个词，画出来。' : c.draft ? '接手后马上接着画，时间会继续走。' : stage === 'draw' ? k ? '接手后会看到一句话，把它画出来。' : '接手后把刚才的词画出来。' : '接手后会看到一幅画，写下你觉得是什么。'}其他人先别看，也别提示。${k >= c.names.length ? '再轮到你时，只管眼前这一张。' : ''}</p>
        <div class="foot">${storeNote()}<button class="main" id="take">我是${esc(name)}，接手</button><button id="quit">先到这里，下次接着传</button></div></section>`);
      document.getElementById('take').onclick = guarded(() => tableNext(c, k)); document.getElementById('quit').onclick = guarded(home); return;
    }
    const drawIt = () => taleDraw(c, who, { hide: relock, end: relock });
    if (stage === 'draw' && c.draft) return drawIt();
    if (stage === 'word') { taleWord(c, drawIt); return onHidden(relock); }
    if (stage === 'draw') {
      page(`<section class="page" data-tale><p class="note">${handName(k)}，共 ${c.total} 手</p><h2 tabindex="-1">把这句话画出来</h2><p class="phrase">${esc(cue)}</p><p>最多 ${N.capOf(c)} 件图元，${45 * c.pace} 秒。画的时候别说话。</p><div class="foot"><button class="main" id="draw">开始画</button></div></section>`);
      document.getElementById('draw').onclick = guarded(drawIt); return onHidden(relock);
    }
    page(`<section class="page" data-tale>${writeForm(c, '')}<div class="foot"><button class="main" id="ok">写好了，传下去</button></div></section>`); wireWrite(c, relock); onHidden(relock);
  }

  /* 轮到甲或乙：先摆出它在忙的样子，再让它做，做完往下走。机器做的不给人看，免得漏底。 */
  function botTurn(c) {
    const { stage, k, who } = N.turn(c), s = SEAT.findIndex(p => p.name === c.names[who]), eager = s === 1, busy = stage === 'write' ? eager ? '瞄了一眼画，已经在写了……' : '把画从头看到尾，正在写……' : eager ? '三下两下，正在画……' : '一件一件摆，正在画……';
    page(`<section class="page pass" data-tale data-bot><p class="note">${handName(k)}，共 ${c.total} 手</p><div class="doing c${s}">${face(s, 'so')}<h2 tabindex="-1">${esc(c.names[who])}${busy}</h2></div></section>`); const here = app.querySelector('[data-bot]');
    setTimeout(() => { if (!here.isConnected) return; if (!N.botHand(c, anyStart())) return home(); taleKeep(c); tableNext(c); }, 900);
  }
  /* 一个人玩：没有别人要防，不用交接页，直接做自己这一手。 */
  function loneNext(c) {
    const { stage, k, who, cue } = N.turn(c), next = () => tableNext(c), drawIt = () => taleDraw(c, who, { end: next }), s = k ? SEAT.findIndex(p => p.name === c.s[k - 1].n) : 0;
    if (stage === 'word') return taleWord(c, drawIt); if (c.draft) return drawIt();
    const from = `<div class="talk"><p class="c${s}">${face(s, 'good')}<span><b>${SEAT[s].name}：</b>${stage === 'draw' ? s === 1 ? '我看明白了，就是这个！' : '我看到什么就写什么。' : s === 1 ? '画好了，一看就懂吧？' : '我照着字画的。'}</span></p></div>`;
    if (stage === 'write') { page(`<section class="page" data-tale>${writeForm(c, '')}${from}<div class="foot"><button class="main" id="ok">写好了，传下去</button><button id="home">先到这里</button></div></section>`); wireWrite(c, next); }
    else { page(`<section class="page" data-tale><p class="note">${handName(k)}，共 ${c.total} 手</p><h2 tabindex="-1">把这句话画出来</h2><p class="phrase">${esc(cue)}</p>${k ? from : ''}<p>最多 ${N.capOf(c)} 件图元，${45 * c.pace} 秒。</p><div class="foot"><button class="main" id="draw">开始画</button><button id="home">先到这里</button></div></section>`); document.getElementById('draw').onclick = guarded(drawIt); }
    document.getElementById('home').onclick = guarded(home);
  }

  /* ---- 发链接接龙：每人在自己手机上做一手，再把链接传下去 ---- */
  const meField = () => `<label for="me">你的名字，可以不写</label><input type="text" id="me" maxlength="${M.CROWD.len}" autocomplete="off" placeholder="摊开看时会写上" value="${esc(N.tidyName(read(ME_KEY, '')))}">`;
  const wireMe = () => { const b = document.getElementById('me'); if (b) b.oninput = () => write(ME_KEY, N.tidyName(b.value)); };
  function handNext(c) {
    const { stage, k, cue } = N.turn(c), seat = k % N.CROWD.max, done = () => { dropDare(); handOver(c); }, drawIt = () => taleDraw(c, seat, { end: done }); onOther = null; people = MARKS.map((mark, i) => ({ mark, name: handName(i) }));
    if (stage === 'done') return handOver(c);
    if (stage === 'word') { taleWord(c, () => handNext(c)); return; }
    if (stage === 'draw') {
      if (c.draft) return drawIt();
      page(`<section class="page" data-tale><p class="note">${handName(k)}，共 ${c.total} 手</p><h2 tabindex="-1">把${k ? '这句话' : '它'}画出来</h2><p class="phrase">${esc(cue)}</p><p>最多 ${N.capOf(c)} 件图元，90 秒。下一个人只看得到你的画。</p>${meField()}<div class="foot"><button class="main" id="draw">开始画</button><button id="home">回首页</button></div></section>`);
      document.getElementById('draw').onclick = guarded(drawIt);
    } else { page(`<section class="page" data-tale>${writeForm(c, meField())}<div class="foot"><button class="main" id="ok">写好了</button><button id="home">回首页</button></div></section>`); wireWrite(c, done); }
    wireMe(); document.getElementById('home').onclick = guarded(home);
  }
  const taleLink = c => { const k = c.s.length; return `${k === c.total ? `越传越歪，传完了！起头的词最后变成了什么？点开从头看` : `越传越歪，接第 ${k + 1} 手，共 ${c.total} 手：${N.drawn(k) ? '照着一句话画出来' : '看看这幅画的是什么'}。做完把新链接发回来，只要一个人接`} ${here() + N.pack(c)}`; };
  /* 自己这一手做完了：看一眼，把链接传下去。最后一手做完就直接看全部。 */
  function handOver(c) {
    const k = c.s.length - 1, h = c.s[k], helper = c.aid ? SEAT.findIndex(p => p.name === h.n) - 1 : -1; onOther = null; // helper：这一手是哪个机器补的
    if (k + 1 === c.total) { const r = N.of(c, today()); write(TALES, JSON.stringify(N.put(tales(), r))); write(HAND, 'null'); return taleShow(r.id, { fresh: true, last: true }); }
    page(`<section class="page" data-tale><p class="note">${handName(k)}，共 ${c.total} 手</p><h2 tabindex="-1">${helper < 0 ? '' : SEAT[helper + 1].name}${N.drawn(k) ? '画好了' : '写好了'}，传给下一个人</h2>${N.drawn(k) ? plain(N.ink(h.p), k % N.CROWD.max, 'big') : `<p class="phrase">${esc(h.t)}</p>`}
      <p>下一个人只会看到这${N.drawn(k) ? '幅画，看不到' : '句话，看不到'}前面的。还要传 ${c.total - k - 1} 手。</p>${helper < 0 ? '' : `<div class="talk"><p class="c${helper + 1}">${face(helper + 1, 'good')}<span><b>${SEAT[helper + 1].name}：</b>${helper ? '我补上了，请继续。' : '没人接？我来，快得很！'}</span></p></div>`}<p class="note">链接里带着前面每一手，发出去就收不回来。几个人都接了，就会变成几条不一样的。</p>
      <div class="foot"><button class="main" id="copy">复制链接，传下去</button><input id="link" type="text" readonly hidden aria-label="接龙链接，长按可复制"><button id="redo">${helper < 0 ? '重做这一手' : `不要${SEAT[helper + 1].name}这一手`}</button>
      <h3>一直没人接？</h3><div class="two">${[0, 1].map(i => `<button data-aid="${i}">让${SEAT[i + 1].name}接${helper < 0 ? '' : '下'}一手</button>`).join('')}</div><button id="home">回首页</button></div></section>`);
    app.querySelectorAll('[data-aid]').forEach(b => { b.onclick = guarded(() => { if (N.aid(c, +b.dataset.aid)) { taleKeep(c); handOver(c); } }); });
    const $ = id => document.getElementById(id); $('home').onclick = guarded(home);
    $('copy').onclick = guarded(() => { c.sent = 1; taleKeep(c); copyOut(taleLink(c), $('copy'), $('link')); });
    $('redo').onclick = guarded(() => { if (N.unaid(c)) { taleKeep(c); return handOver(c); } N.back(c); delete c.sent; taleKeep(c); handNext(c); });
  }

  /* ---- 摊开看：一手一手翻，翻完说歪在哪里，挑出最离谱的一手 ---- */
  function taleShow(id, { fresh, crew, last } = {}) {
    const r = tales().find(x => x.id === id); if (!r) return openTales(); onOther = null; people = SEAT; const n = r.s.length, v = N.verdict(r), end = N.last(r), who = i => `<b class="c${N.seatOf(r, i)}">${esc(N.whoOf(r, i))}</b>`, why = []; let at = fresh ? 0 : n;
    /* 机器那几手的理由要现算，翻到哪手算哪手；翻旧的就一手手补上，免得页面卡住。 */
    const tell = i => { if (why[i] === undefined && (why[i] = N.whyOf(r, i))) app.querySelector(`[data-hand="${i}"]`).insertAdjacentHTML('beforeend', `<small class="why">${esc(r.s[i].n)}怎么想的：${esc(why[i])}。</small>`); return why[i]; };
    page(`<section class="page" data-tale><p class="note">${dateOf(r.d)}，传了 ${n} 手${r.few ? `，每幅最多 ${N.FEW} 件` : ''}</p><h2 tabindex="-1">越传越歪</h2>
      <ol class="hands"><li><small>起头的词</small><p class="phrase">${esc(r.w)}</p></li>${r.s.map((h, i) => `<li data-hand="${i}" tabindex="-1"${i < at ? '' : ' hidden'}><small>第 ${i + 1} 手${h.n ? '，' + who(i) : ''}${h.p ? '画成了' : '看成了'}</small>${h.p ? plain(N.ink(h.p), N.seatOf(r, i)) : `<p class="phrase">${esc(h.t)}</p>`}</li>`).join('')}</ol>
      <div id="end"${at < n ? ' hidden' : ''}><h2 id="verdict">${v.name}</h2><p>${quoted(r.w)}传到最后，成了${quoted(end)}。${v.bend ? `从${quoted(v.bend[0])}到${quoted(v.bend[1])}这一步，一个字都对不上了：${who(v.bend[2] - 1)}画的，${who(v.bend[3] - 1)}写的。` : ''}</p>
        <h3 id="worst-title">${crew && N.alone(crew) ? '你觉得' : '商量一下，'}哪一手最离谱？</h3>${options('worst', r.s.map((h, i) => [i, `第 ${i + 1} 手`, h.n ? esc(h.n) : h.p ? '画' : '写']), r.x === undefined ? '' : r.x, 'four')}</div>
      <div class="foot stick" id="turning"${at < n ? '' : ' hidden'}><button class="main" id="unfold">看第 1 手</button></div>
      <div class="foot" id="after"${at < n ? ' hidden' : ''}>${crew ? `<button class="main" id="again">再来一条，${N.alone(crew) ? crew.bots[0] ? '换甲起头' : '换我起头' : '换个人起头'}</button>` : ''}<button${crew ? '' : ' class="main"'} id="copy">${last ? '把整条发回群里' : '复制链接，发给朋友看'}</button><input id="link" type="text" readonly hidden aria-label="整条的链接，长按可复制"><button id="poster">存成一张图</button><button id="shelf">传画册</button>${fresh ? '' : '<button id="drop">从传画册里删掉</button>'}<button id="home">回首页</button></div></section>${posterBox}`);
    const $ = i => document.getElementById(i);
    $('unfold').onclick = () => {
      const e = app.querySelector(`[data-hand="${at++}"]`), think = tell(at - 1), more = think ? `。${think}` : ''; e.hidden = false; const done = at === n; Z.play(done ? 'good' : 'drop'); $('unfold').textContent = `看第 ${at + 1} 手`;
      if (done) { $('end').hidden = $('after').hidden = false; $('turning').hidden = true; if (v.name !== '还沾点边') burst(); say(`${N.whoOf(r, n - 1)}看成了${end}${more}。${v.name}`); } else say(`${N.whoOf(r, at - 1)}${r.s[at - 1].p ? '画成了，' + describe(N.ink(r.s[at - 1].p)) : '看成了' + r.s[at - 1].t}${more}`);
      (done ? $('end') : e).scrollIntoView({ block: done ? 'start' : 'center', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
    };
    if (!fresh) { const list = app.querySelector('.hands'), fill = i => { if (i < n && list.isConnected) { tell(i); setTimeout(fill, 0, i + 1); } }; setTimeout(fill, 50, 0); }
    app.querySelectorAll('[name=worst]').forEach(i => { i.onchange = () => { r.x = +i.value; write(TALES, JSON.stringify(N.blame(tales(), id, r.x))); say(`最离谱的是第 ${r.x + 1} 手`); }; });
    if (crew) $('again').onclick = guarded(() => { const c = N.anew(crew); taleKeep(c); tableNext(c); });
    $('copy').onclick = guarded(() => copyOut(taleLink({ total: n, few: r.few, w: r.w, s: r.s }), $('copy'), $('link')));
    $('poster').onclick = guarded(() => { const css = getComputedStyle(document.documentElement), ink = MARKS.map((_, i) => css.getPropertyValue('--s' + i).trim()), star = i => r.x === i ? '★ ' : ''; showPoster({ title: `“${r.w}”传成“${end}”`, lines: [[{ text: `越传越歪，${n} 手${r.few ? `，每幅最多 ${N.FEW} 件` : ''}，${v.name}`, color: '#17263a' }]], cells: r.s.flatMap((h, i) => h.p ? [{ pieces: N.ink(h.p), color: ink[N.seatOf(r, i)], word: `${star(i)}照“${i ? r.s[i - 1].t : r.w}”画`, note: `${star(i + 1)}${N.whoOf(r, i + 1)}看成“${r.s[i + 1].t}”` }] : []), inks: ink, cols: 2, foot: signoff() }, '越传越歪'); });
    $('shelf').onclick = guarded(openTales); $('home').onclick = guarded(home); if (!fresh) wireDrop(TALES, tales, id, openTales);
  }
  function openTales() {
    onOther = null; people = SEAT; const list = tales(); if (!list.length) return taleIntro();
    page(`<section class="page" data-tale><h2 tabindex="-1">传画册</h2>${list.slice().reverse().map(r => `<button class="memory leaf" data-leaf="${r.id}">${plain(N.ink(r.s[(r.x === undefined ? 0 : r.x) & ~1].p), N.seatOf(r, (r.x === undefined ? 0 : r.x) & ~1))}<span><b>${esc(r.w)}</b><span>传成了${quoted(N.last(r))}</span><small>${dateOf(r.d)}，${r.s.length} 手，${N.verdict(r).name}</small></span></button>`).join('')}
      <p class="note">传完的会自动收进来，留最近 ${N.MAX} 条。只存在这个浏览器里，可以在首页的“备份与搬家”带走。</p><div class="foot"><button class="main" id="new">再传一条</button><button id="home">回首页</button></div></section>`);
    app.querySelectorAll('[data-leaf]').forEach(b => { b.onclick = guarded(() => taleShow(b.dataset.leaf)); }); document.getElementById('new').onclick = guarded(taleIntro); document.getElementById('home').onclick = guarded(home);
  }

  /* 撒一把图元，庆祝一下。只在画面上飘过，不挡点击；要求少动画的人看不到。 */
  function burst(n = 1) {
    if (matchMedia('(prefers-reduced-motion:reduce)').matches || document.hidden) return;
    document.querySelectorAll('.burst').forEach(e => e.remove()); const box = document.createElement('div'), R1 = (a, b) => a + Math.random() * (b - a); box.className = 'burst'; box.setAttribute('aria-hidden', 'true');
    box.innerHTML = Array.from({ length: 10 + 8 * n }, (_, i) => `<svg class="c${i % 5}" viewBox="0 0 6 6" style="--x:${R1(-46, 46).toFixed(0)}vw;--y:${R1(-44, -8).toFixed(0)}vh;--r:${R1(-400, 400).toFixed(0)}deg;--d:${R1(0, .15).toFixed(2)}s"><path class="ink fill" d="${S.pathOf({ shape: S.SHAPE_IDS[i % S.SHAPE_IDS.length], x: 3, y: 3, size: 4, rot: 0 })}"/></svg>`).join('');
    document.body.append(box); setTimeout(() => box.remove(), 1500);
  }

  /* ---- 备份与搬家：把记录变成文件或文字，在另一台手机上合进来，见 backup.js ---- */
  const rawOf = () => { let names = []; try { names = JSON.parse(read(NAMES_KEY, '[]')); } catch { /* 坏了就不带 */ } return { album: album(), daily: diary(), best: bests(), book: book(), bank: read(BANK_KEY, ''), names, match: store.load(), dash: dashBest(), dashtwin: dashBest(1), golf: golfBest(), golfhard: golfBest(1), morph: morphBest(), stroke: strokeBest(), mates: mates(), crowds: crowds(), tales: tales(), pair: pairRaw(), desks: desks(), touches: touches() }; };
  function openMove() {
    const box = document.getElementById('movebox'), mine = rawOf(), full = P.pack(mine, today()), file = new File([full], `抢画快猜备份-${today()}.json`, { type: 'application/json' }), url = URL.createObjectURL(file), n = Object.keys({ ...mine.daily.days, ...mine.daily.late }).length;
    let changed = false;
    box.innerHTML = `<div class="sheet"><header><h2 id="movebox-title">备份与搬家</h2><button data-close>返回</button></header><p>画册和成绩只存在这个浏览器里。换手机、换浏览器，或把游戏加到桌面之后，可以从这里搬过去。</p>
      <h3>从这里带走</h3><p class="note">现在有画册 ${mine.album.length} 幅、每日一题 ${n} 天的成绩、教过的画法 ${mine.book.length} 幅，另有最好成绩（包括看图连猜、省着画、变一变和只添一笔）、自己写的词、双人和聚会的名字、默契册 ${mine.mates.length} 局、聚会册 ${mine.crowds.length} 局、传画册 ${mine.tales.length} 条、桌上册 ${mine.desks.length} 桌、添笔册 ${mine.touches.length} 局和最近的一局。</p>
      <div class="two"><a class="button" id="save" download="${file.name}" href="${url}">存成文件</a><button id="copyall">复制成文字</button></div><button id="sendfile" hidden>把文件发出去</button><textarea id="movetext" rows="3" readonly hidden aria-label="备份文字，长按可复制"></textarea><p class="note">文字短一些，但不带每日一题当时的画，几本册子各只带最近五局。</p>
      <h3>搬到这里来</h3><label class="button file">选备份文件<input type="file" id="pickfile" accept=".json,.txt,application/json,text/plain"></label>
      <label for="paste">或把备份文字粘贴在这里</label><textarea id="paste" rows="3" autocomplete="off" autocapitalize="off" spellcheck="false"></textarea>
      <p id="found" aria-live="polite"></p><button class="main" id="merge" hidden>合进来</button><p class="note">只会增加，不会删掉这里已有的。</p></div>`;
    const $ = s => box.querySelector(s); let ready = null, turn = 0;
    /* 先说清会多出什么，点了才合。 */
    const look = text => {
      ready = null; $('#merge').hidden = true; if (!text.trim()) { $('#found').textContent = ''; return; }
      const r = P.read(text); if (r.error) { $('#found').textContent = r.error + '。'; return; }
      const news = P.tell(P.merge(rawOf(), r.data).news); $('#found').textContent = `${r.day ? `这是${M.dayName(r.day)}的备份，` : ''}${news.length ? `合进来以后：${news.join('；')}。` : '里面的东西这里都有了。'}`;
      if (news.length) { ready = r.data; $('#merge').hidden = false; $('#merge').scrollIntoView({ block: 'nearest' }); }
    };
    $('#paste').oninput = () => { turn++; look($('#paste').value); };
    $('#pickfile').onchange = async e => { const f = e.target.files[0], me = ++turn; e.target.value = ''; if (!f) return; let t = ''; try { t = f.size > 5e6 ? '' : await f.text(); } catch { /* 读不出就按认不得处理 */ } if (me === turn && box.open) look(t || '?'); };
    $('#merge').onclick = () => {
      if (!ready) return; const now = rawOf(), { data: d, news } = P.merge(now, ready), put = [[ALBUM, d.album], [DAYS, d.daily], [BEST, d.best], [BOOK, d.book], [NAMES_KEY, d.names], [DASH, d.dash], [DASHTWIN, d.dashtwin], [GOLFBEST[0], d.golf], [GOLFBEST[1], d.golfhard], [MORPHBEST, d.morph], [STROKEBEST, d.stroke], [MATES, d.mates], [CROWDS, d.crowds], [TALES, d.tales], [PAIR_KEY, d.pair], [DESKS, d.desks], [TOUCHES, d.touches]].map(([k, v]) => [k, JSON.stringify(v)]);
      put.push([BANK_KEY, d.bank]); const old = put.map(([k]) => read(k, null)); put.forEach(([k, v]) => write(k, v));
      ready = null; $('#merge').hidden = true;
      if (put.some(([k, v]) => read(k, '') !== v)) { put.forEach(([k], i) => { if (old[i] === null) { try { localStorage.removeItem(k); } catch { /* 本来就没有 */ } } else write(k, old[i]); }); $('#found').textContent = '浏览器存不下，或没有开放存储，这里的记录没有变。'; return; } // 只存进一部分时整个退回
      if (news.match) store.save(d.match); markSeen(); changed = true; $('#paste').value = ''; $('#found').textContent = `合好了：${P.tell(news).join('；')}。`; Z.play('good');
    };
    $('#copyall').onclick = () => copyOut(P.pack(mine, today(), true), $('#copyall'), $('#movetext'), '请长按下面的文字，全选后复制', '已复制，粘贴到另一边');
    try { if (navigator.canShare && navigator.canShare({ files: [file] })) { $('#sendfile').hidden = false; $('#sendfile').onclick = () => navigator.share({ files: [file] }).catch(() => {}); } } catch { /* 只留下载和复制 */ }
    $('[data-close]').onclick = () => box.close(); box.onclick = e => { if (e.target === box) box.close(); };
    box.onclose = () => { setTimeout(() => URL.revokeObjectURL(url), 60000); if (changed && box.isConnected) home(); };
    box.showModal(); box.scrollTop = 0;
  }

  function begin(o) { markSeen(); match = M.create({ ...o, avoid: recent(), book: book() }); enter(0); }
  /* 存档。返回假表示别的页面已接手，本页已换成提示页，调用者不要再往下走。 */
  const keep = () => { match.rounds[roundNo] = current.save(); if (store.save(match)) return true; evict(); return false; };
  function enter(k, resumed) {
    people = peopleOf(match); holder = null;
    roundNo = k; current = M.open(match, k); busy = true; onOther = null; if (!keep()) return;
    if (!match.bank) remember(match.groups[k]);
    if (match.mode === 'duo') return duoNext();
    if (match.mode === 'party') return partyNext(resumed);
    if (current.phase === 'preview') deal(current);
    else if (current.phase === 'reveal') result(current);
    else play(current, { save: keep, end: () => reveal(current), paused: resumed });
  }
  const roundName = () => match.daily ? `每日一题，${M.dayName(match.daily)}` : match.mode === 'party' ? `第 ${roundNo + 1} 幅，共 ${M.total(match)} 幅` : `第 ${roundNo + 1} 轮，共 ${M.ROUNDS} 轮`;
  const wordList = (v, target) => `<ol class="words">${v.words.map((w, i) => `<li class="word${i === target ? ' mine' : ''}"><b>${i + 1}</b>${esc(w)}${i === target ? '<small>你画</small>' : ''}</li>`).join('')}</ol>`;

  const twinTip = () => M.isAlike(match) ? '<p id="twintip"><b class="spark">撞脸</b> 这六样画出来都差不多，先画最不一样的那一笔。</p>' : '';
  /* 撞脸词揭晓后，六样摆在一起，标出靠哪一笔分清。mine 是这一轮画过的词号。 */
  function lineup(v, mine) {
    if (!M.isAlike(match)) return '';
    return `<h2>差在哪一笔</h2><p class="note">各拿一种画法来比，橙色的那一笔最能分清。名字加粗的是这一轮画过的。</p><div class="looks" id="lineup">${J.lineup(v.groupName).map(x => `<figure class="look${mine.includes(x.word) ? ' on' : ''}"><svg class="proto" viewBox="-.15 -.15 6.3 6.3" role="img" aria-label="${esc(v.words[x.word])}，${describe(x.pieces)}；最能分清的是${S.tell(x.pieces[x.key])}">${x.pieces.map((p, i) => i === x.key ? '' : inks([p])).join('')}<g class="key">${inks([x.pieces[x.key]])}</g></svg><figcaption>${esc(v.words[x.word])}</figcaption></figure>`).join('')}</div>`;
  }

  function deal(game) {
    const v = game.view(0);
    page(`<section class="page"><p class="note">${roundName()}</p><h2>这一轮：${esc(v.groupName)}</h2><p>${limits(v)}你要画的是 <b class="c0">${v.target + 1} ${esc(v.words[v.target])}</b>，别人不知道。</p>${wordList(v, v.target)}${twinTip()}
      <div class="talk"><p class="c1">${face(1, 'good')}<span><b>甲</b>性子急，有点像就抢着猜</span></p><p class="c2">${face(2, 'calm')}<span><b>乙</b>很稳，看准了才猜</span></p></div><p class="note">甲和乙各领了另外两个词。点开画后倒数 ${v.countdown / 1000} 秒，然后走 ${v.limit / 1000} 秒。${v.lag ? `甲和乙反应慢，看到的是 ${v.lag / 1000} 秒前的画，最后 ${v.limit / 7500} 秒才看清。` : v.head ? `前 ${v.head / 1000} 秒，甲和乙只画不猜。` : ''}</p>
      <div class="foot">${storeNote()}<button class="main" id="draw">开画</button></div></section>`);
    document.getElementById('draw').onclick = () => { if (game.act(0, { type: 'start' }).ok && keep()) play(game, { save: keep, end: () => reveal(game) }); };
  }

  /* ---- 同机双人 ---- */
  let holder = null; // 确认接手的人；为空时必须先过交接页
  function duoNext() {
    const t = current.turn();
    if (t.stage === 'reveal') { holder = null; logPact(); Z.play(current.view(0).hits ? 'good' : 'bad'); duoResult(false, collect()); if (current.view(0).hits) burst(current.view(0).hits); return; }
    if (holder !== t.seat) return pass(t);
    if (t.stage === 'guess') return duoGuess(t.seat);
    const g = current.recorder(t.seat);
    if (g.phase === 'preview') duoDeal(g, t.seat);
    else play(g, { save: keep, seat: t.seat, end: duoNext, hide: relock });
  }
  /* 最后一轮揭晓时记进默契册。同一批题重玩的看过答案，不记。 */
  function logPact() { const r = match.redo ? null : E.of(match, today()); if (r) write(MATES, JSON.stringify(E.put(mates(), r))); }
  function relock() { holder = null; duoNext(); }
  function pass(t) {
    holder = null;
    const p = people[t.seat], other = people[1 - t.seat], fresh = t.stage === 'draw' && current.recorder(t.seat).phase === 'preview';
    page(`<section class="page pass"><p class="note">${roundName()}</p><h2 tabindex="-1">请交给<strong class="c${t.seat}">${p.mark} ${esc(p.name)}</strong></h2>
      <p>${t.stage === 'guess' ? `接手后看${esc(other.name)}作画的回放，猜是什么。` : fresh ? `接手后会看到自己的词。${esc(other.name)}先别看。` : `接手后马上接着画，时间会继续走。${esc(other.name)}先别看。`}</p>
      <div class="foot">${storeNote()}<button class="main" id="take">我是${esc(p.name)}，接手</button><button id="quit">退出，下次接着玩</button></div></section>`);
    document.getElementById('take').onclick = guarded(() => { holder = t.seat; duoNext(); });
    document.getElementById('quit').onclick = guarded(home);
  }
  /* 看词时先说清这一幅的限制。 */
  const kitSize = v => ['一', '两', '三'][v.kit.length - 1];
  const limits = v => v.kit ? `这一轮只给<b>${S.kitName(v.kit)}</b>${kitSize(v)}种图元。` : v.cap < S.MAX_PIECES ? `这幅画只能用 <b>${v.cap} 件</b>图元。` : v.still ? '这一轮<b>不许旋转</b>，放下时是什么方向就是什么方向。' : '';
  /* 每轮一变的局，揭晓时补一句这一轮限了什么。 */
  const twistName = v => !match.mix ? '' : '，' + (v.kit ? '只给' + S.kitName(v.kit) : v.still ? '不许旋转' : `只用 ${v.cap} 件`);
  function duoDeal(g, seat) {
    const v = g.view(0);
    page(`<section class="page" style="--me:var(--s${seat})"><p class="note">${roundName()}</p><h2>${esc(people[seat].name)}，这一轮：${esc(v.groupName)}</h2><p>你要画的是 <b class="c${seat}">${v.target + 1} ${esc(v.words[v.target])}</b>，别说出来。</p>${wordList(v, v.target)}${twinTip()}
      <p class="note">点开画后倒数 ${v.countdown / 1000} 秒，然后走 ${v.limit / 1000} 秒。${limits(v)}画的每一步都会录下来，给${esc(people[1 - seat].name)}回放。</p>
      <div class="foot"><button class="main" id="draw">开画</button></div></section>`);
    onHidden(relock);
    document.getElementById('draw').onclick = () => { if (g.act(0, { type: 'start' }).ok && keep()) duoNext(); };
  }
  function duoGuess(seat) {
    const v = current.view(seat), who = 1 - seat, frames = v.frames, last = frames.length;
    page(`<section class="page guess"><h2 tabindex="-1">${esc(people[seat].name)}，猜猜${esc(people[who].name)}画的</h2><p class="note" id="race"></p><div id="film"></div>
      <div class="reel"><span id="step"></span><button id="replay"></button></div>
      <div class="picks">${v.words.map((w, i) => `<button class="pick" data-word="${i}" aria-pressed="false" aria-disabled="${i === v.target}"><b>${i + 1}</b>${esc(w)}<small>${i === v.target ? '你画的' : ''}</small></button>`).join('')}</div>
      <button class="main" id="submit" disabled>先选一个词</button></section>`);
    const film = document.getElementById('film'), stepText = document.getElementById('step'), replay = document.getElementById('replay'), submit = document.getElementById('submit');
    const race = document.getElementById('race'), half = H.half(last);
    let at = 0, most = v.peeked, pick = null, timer = 0, ended = 0; // most 为看到过的最后一步，刷新、交接回来也还记得；ended 为回放自己放完的时刻
    const show = () => {
      if (at > most) { most = at; if (current.seen(seat, most) && !keep()) return; }
      race.textContent = half && most <= half ? `看出来就交：第 ${half} 步以前猜中，是${H.BADGES.quick.name}` : '看出来就交，不必等放完'; race.classList.toggle('hot', !!half && most <= half); setHTML(film, picture(at ? frames[at - 1] : [], who, 'big'));
      stepText.textContent = last ? `第 ${at} 步，共 ${last} 步` : `${people[who].name}没有落笔`;
      replay.textContent = at < last ? '直接看成图' : '重看回放'; replay.disabled = !last;
    };
    const roll = () => { clearInterval(timer); at = 0; show(); timer = setInterval(() => { if (at < last) at++; if (at >= last) { clearInterval(timer); ended = performance.now(); } show(); }, Math.max(150, Math.min(700, 15000 / (last || 1)))); };
    replay.onclick = () => { if (at >= last && performance.now() - ended < 700) return; /* 手还在按“直接看成图”时刚好放完，别又从头放 */ if (at < last) { clearInterval(timer); at = last; show(); } else roll(); };
    app.querySelectorAll('[data-word]').forEach(b => {
      b.onclick = () => {
        const w = +b.dataset.word; if (w === v.target) return;
        pick = pick === w ? null : w;
        app.querySelectorAll('[data-word]').forEach(x => x.setAttribute('aria-pressed', +x.dataset.word === pick));
        submit.disabled = pick === null; submit.textContent = pick === null ? '先选一个词' : `确定猜 ${pick + 1} ${v.words[pick]}`;
      };
    });
    submit.onclick = guarded(() => { if (pick !== null && current.guess(seat, pick, most).ok && keep()) { Z.play('guess'); duoNext(); } });
    onHidden(relock);
    const off = stopRound; stopRound = () => { off(); clearInterval(timer); };
    roll();
  }
  const viewsTo = k => Array.from({ length: k + 1 }, (_, i) => M.open(match, i).view(0));
  const sparks = list => list.length ? `<p class="sparks">${list.map(b => `<b class="spark">${H.BADGES[b].name}</b>`).join('')}</p>` : '';
  function duoResult(back, news = '') {
    const v = current.view(0), run = H.chain(viewsTo(roundNo)).now, word = w => `${w + 1} ${esc(v.words[w])}`;
    page(`<section class="page"><p class="note">${roundName()}${twistName(v)}</p><h2 tabindex="-1">这一轮猜中 ${v.hits}/2</h2>${run > 2 ? `<p class="combo">连中 ${run} 次！</p>` : ''}
      <div class="pairs">${[0, 1].map(s => { const g = v.guesses[1 - s], ok = g === v.answers[s]; const saw = v.saw[1 - s]; return `<article class="pair c${s}">${picture(v.boards[s], s)}<div>${people[s].mark} ${esc(people[s].name)}画的是<strong>${word(v.answers[s])}</strong></div>
        <p class="call">${ok ? '✓' : '✗'} ${esc(people[1 - s].name)}${ok ? saw.early ? `看到第 ${saw.step} 步就猜中，共 ${saw.of} 步` : '猜中了' : `猜成 ${word(g)}`}</p>${sparks(H.badges(v, 1 - s))}${filmKey(s)}</article>`; }).join('')}</div>
      ${news}${lineup(v, v.answers)}${compare(roundNo)}${footer(back)}</section>`);
    wireFooter(back); wireFilms(() => current);
  }

  /* ---- 聚会抢答：一人看词 → 手机放到桌子中间，当众画，其余人抢答 → 揭晓 ---- */
  const marked = s => `${people[s].mark} ${esc(people[s].name)}`;
  const both = seats => seats.map(s => esc(people[s].name)).join('和'); // 画的人，接力时是两位
  let shown = 0; // 接力时已经看过词的人数；一离开就从头再看
  function partyNext(resumed) {
    const g = current, seat = g.drawer;
    if (g.phase === 'reveal') { holder = null; const r = C.of(match, today()); if (r) write(CROWDS, JSON.stringify(C.put(crowds(), r))); partyResult(false, collect()); if (g.view().guesses.some(x => x.word === g.view().answer)) burst(); return; }
    if (g.phase !== 'preview') return play(g.recorder, { save: keep, seat, party: g, paused: resumed, end: () => { Z.play(g.view().guesses.some(x => x.word === g.secret()) ? 'good' : 'bad'); partyNext(); } });
    if (holder === null) shown = 0;
    const who = g.drawers[shown], mate = g.drawers[1 - shown], last = shown === g.drawers.length - 1;
    if (holder !== who) return partyPass(who, mate);
    const v = g.view(), w = g.secret(), lock = () => { holder = null; partyNext(); };
    page(`<section class="page" style="--me:var(--s${who})"><p class="note">${roundName()}</p><h2>${esc(people[who].name)}，只给你看</h2><p>${mate === undefined ? '你' : `你和${esc(people[mate].name)}`}要画的是 <b class="c${who}">${w + 1} ${esc(v.words[w])}</b>。记住它，开画后不再显示。</p>${wordList(v, w)}${twinTip()}
      <p class="note">${limits(v)}${mate === undefined ? '' : `你们轮流各放一件，${esc(people[seat].name)}先放，不能商量。`}${last ? '' : `点下面的按钮盖住词，再交给${esc(people[mate].name)}看。`}</p>
      <p class="note"${last ? '' : ' hidden'}>点下面的按钮就盖住词。把手机放到桌子中间，倒数 ${v.countdown / 1000} 秒后开始画，限时 ${v.limit / 1000} 秒。画的时候别说话。</p>
      <div class="foot"><button class="main" id="draw">${last ? '记住了，当众开画' : `记住了，交给${esc(people[mate].name)}`}</button></div></section>`);
    onHidden(lock);
    document.getElementById('draw').onclick = guarded(() => {
      if (!last) { shown++; return partyNext(); }
       if (g.recorder.act(0, { type: 'start' }).ok && keep()) { holder = null; partyNext(); } });
  }
  function partyPass(seat, mate) {
    const name = esc(people[seat].name);
    page(`<section class="page pass"><p class="note">${roundName()}</p><h2 tabindex="-1">请交给<strong class="c${seat}">${marked(seat)}</strong></h2><p>这一幅由${name}${mate === undefined ? '来画' : `和${esc(people[mate].name)}接力来画`}。接手后会看到要画的词，其他人先别看。</p>
      <div class="foot">${storeNote()}<button class="main" id="take">我是${name}，接手</button><button id="quit">退出，下次接着玩</button></div></section>`);
    document.getElementById('take').onclick = guarded(() => { holder = seat; partyNext(); });
    document.getElementById('quit').onclick = guarded(home);
  }
  function partyResult(back, news = '') {
    const v = current.view(), name = s => esc(people[s].name), hit = v.guesses.find(g => g.word === v.answer), word = w => `${w + 1} ${esc(v.words[w])}`;
    const why = hit ? `${name(hit.seat)}猜中了，和${v.drawers.map(name).join('、')}各得 ${v.scores[v.drawer]} 分` : v.timeUp ? '时间到，没有人猜中' : v.guesses.length === v.people - v.drawers.length ? '每个人都猜错了' : '提前揭晓，没有人猜中';
    page(`<section class="page"><p class="note">${roundName()}${twistName(v)}</p><h2 tabindex="-1">${why}</h2>
      <article class="reveal c${v.drawer}">${picture(v.pieces, v.drawer, 'big')}<p>${v.drawers.map(s => `<b class="c${s}">${marked(s)}</b>`).join('和')}画的是<strong>${word(v.answer)}</strong></p>${v.drawers.length > 1 ? `<p class="note">${v.drawers.map(s => `${name(s)}放了 ${v.pieces.filter(p => p.by === s).length} 件`).join('，')}，颜色和名字对应。</p>` : ''}${filmKey(v.drawer)}</article>
      ${v.guesses.length ? `<ul class="tries">${v.guesses.map(g => `<li><span><b class="c${g.seat}">${marked(g.seat)}</b> ${secs(g.t)} 秒${g.word === v.answer ? '猜中' : `猜成 ${word(g.word)}`}</span><b>${signed(v.scores[g.seat])}</b></li>`).join('')}</ul>` : '<p>没有人抢答。</p>'}${news}
      ${lineup(v, [v.answer])}${footer(back)}</section>`);
    wireFooter(back); wireFilms(() => current);
  }
  function partyFinal(st) {
    const names = st.winners.map(i => esc(people[i].name)), rank = st.totals.map((t, i) => ({ t, i, place: 1 + st.totals.filter(x => x > t).length })).sort((a, b) => b.t - a.t || a.i - b.i);
    const views = st.rows.map(r => M.open(match, r.k).view()), leaf = C.of(match, today()), fame = leaf && C.titles(leaf), nth = leaf && C.news(crowds(), leaf.id), asks = leaf ? C.quiz(leaf) : [];
    page(`<section class="page"><h2 tabindex="-1">${names.length === people.length ? '大家打成平手' : names.length > 1 ? names.join('、') + '并列第一' : names[0] + '赢了'}</h2>
      <ol class="ranking">${rank.map(({ t, i, place }) => `<li><span>第 ${place}</span><span class="fame"><b class="c${i}">${marked(i)}</b>${fame ? `<small><b class="spark">${fame[i].name}</b> ${fame[i].tip}</small>` : ''}</span><b>${signed(t)}</b></li>`).join('')}</ol>
      ${nth ? `<p class="gift" id="nth">收进聚会册了，这是你们几个一起玩的第 ${nth.nth} 局。</p>` : ''}${asks.length ? `<div class="gift dare"><h2>还记得吗？</h2><p>拿刚才的画出 ${asks.length} 道题，看大家记不记得。一起商量着答，不影响得分。</p><button id="recall">考考大家</button></div>` : ''}
      ${starBox()}${memories(st, false)}
      <h2>每一幅</h2><div class="gallery">${views.map((v, k) => { const hit = v.guesses.find(g => g.word === v.answer); return `<button data-round="${k}">${picture(v.pieces, v.drawer)}<span><b>${esc(v.words[v.answer])}</b><small>${both(v.drawers)}画，${hit ? esc(people[hit.seat].name) + '猜中' : '没人猜中'}</small></span></button>`; }).join('')}</div>
      <div class="foot"><button class="main" id="again-new">原班人马，再来一局</button><button id="poster">存一张战绩图</button>${crowds().length ? '<button id="crowds">翻翻聚会册</button>' : ''}<button id="home">回首页</button></div></section>${posterBox}`);
    wirePoster(st); wireStar(st); wireFilms(k => M.open(match, k));
    if (asks.length) document.getElementById('recall').onclick = guarded(() => recall(asks, '回这一局的总榜', final));
    if (document.getElementById('crowds')) document.getElementById('crowds').onclick = guarded(() => openCrowds());
    app.querySelectorAll('[data-round]').forEach(b => { b.onclick = guarded(() => { roundNo = +b.dataset.round; current = M.open(match, roundNo); partyResult(true); }); });
    const { mode, pace, bank, cap, kit, mix, names: who, laps, relay } = match;
    document.getElementById('again-new').onclick = guarded(() => { if (!store.fresh()) return home(); begin({ mode, pace, seed: newSeed(), bank, cap, kit, mix, names: who, laps, relay, alike: M.isAlike(match) }); });
    document.getElementById('home').onclick = guarded(home);
  }

  /* ---- 同词不同画：应战时，揭晓后把朋友对同一个词的画摆在旁边 ---- */
  const theirPic = (ps, seat, cls = '') => `<svg class="${cls} c${seat}" viewBox="-.15 -.15 6.3 6.3" role="img" aria-label="朋友的画，${describe(ps)}">${inks(ps)}</svg>`;
  /* 第 k 轮的对照，每个词一行：左边是自己这边的画，右边是朋友的。 */
  function twins(k) {
    const theirs = M.theirs(match, k); if (!theirs) return '';
    const v = M.open(match, k).view(0);
    return theirs.map((ps, s) => { const own = match.mode === 'duo' ? v.boards[s] : v.boards[0].pieces; return `<figure class="twin"><figcaption>${esc(v.words[v.answers[s]])}</figcaption><div>${picture(own, s)}<span>${match.mode === 'duo' ? people[s].name : '你'}画的</span></div><div>${theirPic(ps, s)}<span>${ps.length ? '朋友画的' : '朋友没有落笔'}</span></div></figure>`; }).join('');
  }
  const compare = k => { const t = twins(k); return t && `<h2>同一个词，朋友这样画</h2><div class="twins">${t}</div>`; };

  /* ---- 轮间与总榜 ---- */
  function footer(back) {
    const st = M.standings(match), upTo = st.rows.length;
    const party = match.mode === 'party', next = roundNo + 1;
    return `${match.daily ? '' : `<p class="sum">${match.mode === 'duo' ? `默契挑战：累计猜中 <b>${st.totals[0]}/${M.ROUNDS * 2}</b>${upTo < M.ROUNDS ? `，还剩 ${(M.ROUNDS - upTo) * 2} 次` : ''}` : `${upTo === 1 ? '目前合计' : `${upTo} ${party ? '幅' : '轮'}合计`}：${st.totals.map((t, i) => `<b class="c${i}">${people[i].mark} ${esc(people[i].name)} ${signed(t)}</b>`).join(' ')}`}</p>`}
      ${match.rival ? `<p class="gift" id="versus">和朋友比：${match.daily ? `你 ${signed(st.totals[0])}，朋友 ${signed(match.rival[0])}` : match.mode === 'duo' ? `这一轮你们猜中 ${st.rows[roundNo].scores[0]}/2，朋友 ${match.rival[roundNo]}/2；${upTo} 轮合计你们 ${st.totals[0]} 次，朋友 ${sum(match.rival.slice(0, upTo))} 次` : `这一轮你 ${signed(st.rows[roundNo].scores[0])}，朋友 ${signed(match.rival[roundNo])}；${upTo} 轮合计你 ${signed(st.totals[0])}，朋友 ${signed(sum(match.rival.slice(0, upTo)))}`}。</p>` : ''}
      <div class="foot"><button class="main" id="next">${match.daily ? back ? '返回成绩' : '看成绩，发给朋友' : back ? '返回总榜' : st.done ? '看总榜' : party ? `下一幅，${both(match.relay ? [next % people.length, (next + 1) % people.length] : [next % people.length])}来画` : `开始第 ${roundNo + 2} 轮`}</button>${back ? '' : '<button id="quit">退出，下次接着玩</button>'}</div>`;
  }
  function wireFooter(back) {
    document.getElementById('next').onclick = guarded(() => back || roundNo + 1 >= M.total(match) ? final() : enter(roundNo + 1));
    if (!back) document.getElementById('quit').onclick = guarded(home);
  }
  /* ---- 作画过程：揭晓后重看一幅画是怎么画出来的，谁在哪一刻猜了什么 ---- */
  const filmKey = (seat, cls, k) => `<button class="${cls || ''}" data-film="${seat}"${k === undefined ? '' : ` data-k="${k}"`}>作画过程</button>`;
  const wireFilms = gameOf => app.querySelectorAll('[data-film]').forEach(b => { b.onclick = guarded(() => watch(gameOf(+b.dataset.k), +b.dataset.film)); });
  function watch(game, seat) {
    const steps = F.build(game, seat), v = game.view(0), last = steps.length - 1, name = i => people[i].name, answer = v.party ? v.answer : v.answers[seat];
    const said = g => `${name(g.by)}${g.hit ? '猜中了' : '猜成' + v.words[g.word]}`, when = s => s.t === null ? '看完回放，' : secs(s.t) + ' 秒，';
    const tell = s => s.guess ? when(s) + said(s.guess) : s.act === 'blank' ? last ? '开画' : '没有落笔' : when(s) + (s.by === undefined ? '' : name(s.by)) + { add: '放上', remove: '拿掉', change: '调整' }[s.act] + (s.shape ? S.SHAPES[s.shape].name : '');
    const box = document.createElement('dialog'); box.id = 'filmbox'; box.setAttribute('aria-labelledby', 'film-title');
    const marks = steps.flatMap((s, i) => s.guess ? [`<button data-at="${i}"><b class="c${s.guess.by}">${marked(s.guess.by)}</b> <span>${s.t === null ? '' : secs(s.t) + ' 秒'}</span><span>${s.guess.hit ? '猜中' : '猜成' + esc(v.words[s.guess.word])}</span></button>`] : []).join('');
    box.innerHTML = `<div class="sheet"><header><h2 id="film-title">${(v.drawers || [seat]).map(s => `<span class="c${s}">${marked(s)}</span>`).join('和')}画${esc(v.words[answer])}</h2><button data-close>返回</button></header>
      <div class="screen"></div><p class="caption"></p><input type="range" class="scrub" min="0" max="${last}" step="1" value="0" aria-label="第几步"${last ? '' : ' disabled'}>
      <button class="main" id="roll"></button>${marks ? `<p class="note">点一下，看那一刻的画：</p><div class="marks">${marks}</div>` : ''}</div>`;
    const $ = s => box.querySelector(s), bar = $('.scrub'), roll = $('#roll'); let at = 0, timer = 0, ended = 0;
    const show = () => {
      const s = steps[at]; setHTML($('.screen'), picture(s.pieces, seat, 'big')); $('.caption').textContent = tell(s); $('.caption').classList.toggle('call', !!s.guess);
      bar.value = at; bar.setAttribute('aria-valuetext', tell(s)); roll.textContent = timer ? '停一下' : at < last ? '接着放' : '重放一遍'; roll.disabled = !last;
      box.querySelectorAll('[data-at]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.at === at));
    };
    const stop = () => { clearTimeout(timer); timer = 0; };
    /* 猜词那一步多停一会儿；步数多时放快些，整段不超过二十来秒。 */
    const next = () => { timer = at < last ? setTimeout(() => { if (!box.isConnected) return; at++; next(); if (at >= last) ended = performance.now(); show(); }, steps[at].guess ? 1500 : Math.max(200, Math.min(700, 15000 / last))) : 0; };
    const go = i => { stop(); at = i; show(); };
    roll.onclick = () => { if (!timer && at >= last && performance.now() - ended < 700) return; if (timer) stop(); else { if (at >= last) at = 0; next(); } show(); };
    bar.oninput = () => go(+bar.value);
    box.querySelectorAll('[data-at]').forEach(b => { b.onclick = () => go(+b.dataset.at); });
    $('[data-close]').onclick = () => box.close(); box.onclick = e => { if (e.target === box) box.close(); };
    box.addEventListener('close', () => { stop(); box.remove(); });
    app.append(box); next(); show(); box.showModal(); box.scrollTop = 0;
  }
  /* 趣味回顾：挑几幅值得再看一眼的画。 */
  function memories(st, duo) {
    const cards = R.pick(st.rows.map(r => ({ k: r.k, view: M.open(match, r.k).view(0) })), duo); if (!cards.length) return '';
    const party = match.mode === 'party', name = s => esc(people[s].name), artist = c => both(c.team || [c.to]), word = (c, w) => `<b>${esc(c.words[w])}</b>`;
    const tell = {
      miss: c => ['最意外的猜错', `${name(c.by)}把${artist(c)}画的${word(c, c.answer)}猜成了${word(c, c.word)}`],
      odd: c => ['最抽象的一幅', `${artist(c)}画的是${word(c, c.answer)}，没有人猜中`],
      quick: c => ['最快的一眼', `${secs(c.t)} 秒，${name(c.by)}就认出${artist(c)}画的${word(c, c.answer)}`],
      lean: c => ['用得最省的一幅', `${name(c.to)}只用 ${c.pieces.length} 件画${word(c, c.answer)}，就被猜中了`]
    };
    return `<h2>这一局的名场面</h2><div class="memories">${cards.map(c => { const [t, d] = tell[c.kind](c); return `<article class="memory" data-kind="${c.kind}">${picture(c.pieces, c.to)}<div><h3>${t}</h3><p>${d}</p><p class="note">第 ${c.k + 1} ${party ? '幅' : '轮'}${c.kind === 'miss' && !duo && (c.by || party) ? `，${secs(c.t)} 秒时${name(c.by)}看到的样子` : ''}</p>${filmKey(c.to, '', c.k)}</div></article>`; }).join('')}</div>`;
  }
  /* 战绩图：每个人（单人局只有你）的画，配上词和谁猜中了。 */
  const posterBox = '<dialog id="posterbox" aria-labelledby="poster-title"></dialog>';
  const signoff = () => /^http/.test(location.protocol) ? '来玩：' + location.host + location.pathname : '用几何图元画画，抢着猜';
  function posterData(st) {
    const css = getComputedStyle(document.documentElement), ink = i => css.getPropertyValue('--s' + i).trim(), name = i => people[i].name, { mode } = match;
    const views = st.rows.map(r => M.open(match, r.k).view(0)), won = st.winners.map(name);
    const score = st.totals.map((t, i) => ({ text: `${people[i].mark} ${name(i)} ${signed(t)}`, color: ink(i) })), lines = [];
    if (mode === 'duo') lines.push([{ text: `默契挑战：${M.ROUNDS * 2} 次里猜中 ${st.totals[0]} 次`, color: '#17263a' }], ...(b => b.length ? [[{ text: b.map(x => `${x.name} × ${x.n}`).join('　'), color: '#17263a' }]] : [])(H.tally(views))); else for (let i = 0; i < score.length; i += 3) { const row = score.slice(i, i + 3); while (row.length < 3) row.push({ text: '', color: '#000' }); lines.push(row); }
    const twin = !!match.pics && st.rows.length > 0, best = (k, s) => match.star && match.star.k === k && match.star.seat === s ? '★ ' : ''; // 应战局把朋友对同一个词的画排在右边
    const own = mode === 'party' ? views.map((v, k) => { const hit = v.guesses.find(g => g.word === v.answer); return { pieces: v.pieces, color: ink(v.drawer), word: best(k, v.drawer) + v.words[v.answer], note: `${v.drawers.map(name).join('和')}画，${hit ? name(hit.seat) + '猜中' : '没人猜中'}` }; })
      : mode === 'duo' ? views.flatMap((v, k) => [0, 1].map(s => { const g = v.guesses[1 - s]; return { pieces: v.boards[s], color: ink(s), word: best(k, s) + v.words[v.answers[s]], note: `${name(s)}画，${g === v.answers[s] ? '猜中了' : '猜成' + v.words[g]}` }; }))
        : views.map(v => { const who = [1, 2].filter(s => v.score.seats[s].items.some(i => i.kind === 'hit' && i.to === 0)).map(name); return { pieces: v.boards[0].pieces, color: ink(0), word: v.words[v.answers[0]], note: who.length ? who.join('、') + '猜中' : '没人猜中' }; });
    const cells = !twin ? own : own.flatMap((c, i) => { const n = own.length / st.rows.length; return [c, { pieces: M.theirs(match, st.rows[Math.floor(i / n)].k)[i % n], color: c.color, word: c.word.replace('★ ', ''), note: '朋友画的' }]; });
    if (match.rival) { const ours = st.totals[0], they = sum(match.rival); lines.push([{ text: mode === 'duo' ? `朋友猜中 ${they} 次` : `我 ${signed(ours)}，朋友 ${signed(they)}`, color: '#17263a' }]); }
    const top = own.find(c => c.word.startsWith('★ ')); if (top) lines.push([{ text: `★ 大家选的最妙一幅：${top.word.slice(2)}`, color: '#17263a' }]);
    const title = match.daily ? `每日一题，${M.dayName(match.daily)}` : mode === 'duo' ? M.bond(st.totals[0]).name : won.length === people.length ? '大家打成平手' : won.length > 1 ? won.join('、') + '并列第一' : won[0] + '赢了';
    return { title, lines, cells, inks: people.map((_, i) => ink(i)), cols: twin ? mode === 'duo' ? 4 : 2 : mode === 'duo' || cells.length <= 4 ? 2 : 3, foot: signoff() };
  }
  /* ---- 大家选出最妙的一幅：双人和聚会打完后，全桌商量着点一幅，存进这一局，战绩图上也标出来 ---- */
  const starBox = () => '<div id="star"></div><dialog id="starbox" aria-labelledby="starbox-title"></dialog>';
  function wireStar(st) {
    if (!document.getElementById('star')) return;
    const all = st.rows.flatMap(({ k }) => { const v = M.open(match, k).view(0); return v.party ? [{ k, seat: v.drawer, pieces: v.pieces, word: v.words[v.answer], who: both(v.drawers) }] : [0, 1].map(s => ({ k, seat: s, pieces: v.boards[s], word: v.words[v.answers[s]], who: esc(people[s].name) })); }).filter(d => d.pieces.length);
    const isStar = d => !!match.star && d.k === match.star.k && d.seat === match.star.seat;
    pickStar(all, isStar, d => {
      if (!store.fresh()) { home(); return false; } // 别的页面正有新局，不覆盖它
      match.star = { k: d.k, seat: d.seat }; store.save(match);
      const r = E.of(match, today()), book = mates(); if (r && book.some(x => x.id === r.id)) write(MATES, JSON.stringify(E.star(book, r.id, r.s)));
      const c = C.of(match, today()), shelf = crowds(); if (c && shelf.some(x => x.id === c.id)) write(CROWDS, JSON.stringify(E.star(shelf, c.id, c.s))); return true;
    });
  }
  /* 一起选一幅。all 每幅为 { pieces, seat, word, who: 转义过的名字 }；save 记下选中的，换了页面就返回 false。 */
  function pickStar(all, isStar, save) {
    const slot = document.getElementById('star'), box = document.getElementById('starbox'); if (!slot) return;
    const show = () => {
      const d = all.find(isStar);
      slot.innerHTML = !all.length ? '' : d ? `<h2>大家选的最妙一幅</h2><article class="memory star">${picture(d.pieces, d.seat)}<div><h3>★ ${esc(d.word)}</h3><p>${d.who}画的</p><button id="vote">换一幅</button></div></article>` : '<button id="vote" class="wide">一起选出最妙的一幅画</button>';
      if (all.length) document.getElementById('vote').onclick = guarded(choose);
    };
    const choose = () => {
      box.innerHTML = `<div class="sheet"><header><h2 id="starbox-title">哪一幅最妙？</h2><button data-close>返回</button></header><p>一起商量，点中就算选定。不影响得分。</p>
        <div class="gallery">${all.map((d, i) => `<button data-star="${i}" aria-pressed="${isStar(d)}">${picture(d.pieces, d.seat)}<span><b>${esc(d.word)}</b><small>${d.who}画</small></span></button>`).join('')}</div></div>`;
      box.querySelector('[data-close]').onclick = () => box.close();
      box.querySelectorAll('[data-star]').forEach(b => { b.onclick = guarded(() => {
        const d = all[+b.dataset.star]; if (!save(d)) return;
        box.close(); show(); Z.play('good'); say(`选定了${d.word}`); document.getElementById('vote').focus({ preventScroll: true });
      }); });
      box.showModal(); box.scrollTop = 0;
    };
    box.onclick = e => { if (e.target === box) box.close(); };
    show();
  }
  /* 画册图：收到的画按词组排好，拼成一张。 */
  function albumData(all, kept) {
    const list = kept ? all.filter(b => b.f) : all;
    const ink = getComputedStyle(document.documentElement).getPropertyValue('--s0').trim(), got = B.pages(list).flatMap(g => g.words.map(w => w.got).filter(Boolean)), n = got.length, stars = got.filter(b => b.s).length;
    return { title: kept ? `我收藏的 ${n} 幅画` : `我的画册 ${n}/${B.TOTAL}`, lines: [[{ text: stars ? `★ 没有人认错的有 ${stars} 幅` : '画被人认出来，就收进来', color: '#17263a' }]], cells: got.map(b => ({ pieces: B.drawn(b), color: ink, word: (b.s ? '★ ' : '') + b.w })), inks: [ink], cols: n <= 4 ? 2 : n <= 12 ? 3 : n <= 30 ? 4 : n <= 100 ? 5 : 6, cap: 48, foot: signoff() };
  }
  const wirePoster = st => { document.getElementById('poster').onclick = guarded(() => showPoster(posterData(st), '战绩图')); };
  function showPoster(data, kind) {
    const box = document.getElementById('posterbox'), canvas = I.render(data, getComputedStyle(document.body).fontFamily), url = canvas.toDataURL('image/png');
    box.innerHTML = `<div class="sheet"><header><h2 id="poster-title">${kind}</h2><button data-close>返回</button></header><p>长按图片，可以存到相册或发给朋友。</p>
      <img class="poster" src="${url}" width="${canvas.width}" height="${canvas.height}" alt="${kind}：${esc(data.title)}。${esc(data.cells.map(c => c.note ? c.word + '，' + c.note : c.word).join('；'))}">
      <div class="two"><a class="button" download="抢画快猜.png" href="${url}">下载图片</a><button id="send" hidden>发给朋友</button></div></div>`;
    box.querySelector('[data-close]').onclick = () => box.close();
    // 能直接调出系统分享时才给这个按钮；取消分享也会报错，不必理会
    canvas.toBlob(b => { try { const files = [new File([b], '抢画快猜.png', { type: 'image/png' })], send = box.querySelector('#send'); if (!navigator.canShare || !navigator.canShare({ files })) return; send.hidden = false; send.onclick = () => navigator.share({ files }).catch(() => {}); } catch { /* 只留长按和下载 */ } });
    box.showModal(); box.scrollTop = 0;
  }
  function final() {
    busy = false; onOther = null;
    people = peopleOf(match);
    if (match.daily) return dailyFinal(M.standings(match));
    if (match.mode === 'party') return partyFinal(M.standings(match));
    const st = M.standings(match), duo = match.mode === 'duo', views = duo ? st.rows.map(r => M.open(match, r.k).view(0)) : [], won3 = H.tally(views), run = H.chain(views).best, names = st.winners.map(i => people[i].name);
    const bond = duo && M.bond(st.totals[0]), title = duo ? bond.name : names.length > 1 ? names.join('和') + '并列第一' : names[0] + '赢了';
    const won = st.winners.includes(0), other = !duo && LEVELS[level(match.head || 0) + (won ? 1 : -1)]; // 输了给容易一档，赢了给难一档
    const mine = st.totals[0], pace0 = match.pace, head0 = match.head || 0, alike = M.isAlike(match); let record = '';
    if (!duo && !match.redo) {
      const old = bestOf(head0, pace0, match.kit, alike); if (!old || mine > old.score) write(BEST, JSON.stringify({ ...bests(), [bestKey(head0, pace0, match.kit, alike)]: { score: mine, seed: match.seed } }));
      record = !old || mine > old.score || old.seed === match.seed && old.score === mine ? '这是你这一档的最好成绩。' : `你这一档的最好成绩是 ${signed(old.score)} 分。`;
    }
    const leaf = duo && E.of(match, today()), nth = leaf && E.news(mates(), leaf.id), asks = leaf ? E.quiz(leaf) : [];
    const gap = match.rival && mine - sum(match.rival), canDare = !match.redo && !match.bank, versus = !match.rival ? '' : duo ? `<p class="gift" id="versus">和朋友比：你们猜中 ${mine} 次，朋友 ${mine - gap} 次，${gap > 0 ? `你们多中 ${gap} 次` : gap < 0 ? `还差 ${-gap} 次` : '打成平手'}。把你们的成绩发回去吧。</p>` : `<p class="gift" id="versus">和朋友比：你 ${signed(mine)} 分，朋友 ${signed(mine - gap)} 分，${gap > 0 ? `你赢了 ${gap} 分` : gap < 0 ? `还差 ${-gap} 分` : '打成平手'}。把你的成绩发回去吧。</p>`;
    page(`<section class="page"><h2 tabindex="-1">${title}</h2>${versus}${duo ? `<p>十次里猜中 ${st.totals[0]} 次。${bond.next ? `再多中 ${bond.next.min - st.totals[0]} 次，就是“${bond.next.name}”。` : '一次都没猜错。'}</p>${won3.length || run > 2 ? `<ul class="honors">${run > 2 ? `<li><b class="spark">最长连中 ${run} 次</b></li>` : ''}${won3.map(b => `<li><b class="spark">${b.name} × ${b.n}</b><span>${b.tip}</span></li>`).join('')}</ul>` : ''}` : ''}
      ${nth ? `<p class="gift" id="nth">收进默契册了，这是你们一起玩的第 ${nth.nth} 局${nth.top ? '，也是目前猜中最多的一局' : nth.gap > 0 ? `，比上一局多中 ${nth.gap} 次` : ''}。</p>` : ''}${asks.length ? `<div class="gift dare"><h2>还记得吗？</h2><p>拿刚才的画出 ${asks.length} 道题，看你们俩记不记得。一起商量着答，不影响得分。</p><button id="recall">考考我们</button></div>` : ''}
      <div class="board-table n${duo ? 1 : 3}"><div class="row head"><span></span>${duo ? '<b>猜中</b>' : people.map((p, i) => `<b class="c${i}">${p.mark} ${p.name}</b>`).join('')}</div>
        ${st.rows.map(r => `<button class="row" data-round="${r.k}" aria-label="回看第 ${r.k + 1} 轮${esc(r.groupName)}，${duo ? `猜中 ${r.scores[0]}/2` : r.scores.map((x, i) => people[i].name + ' ' + signed(x)).join('，')}"><span>${r.k + 1} ${esc(r.groupName)}</span>${duo ? `<b>${r.scores[0]}/2</b>` : r.scores.map(x => `<b>${signed(x)}</b>`).join('')}</button>`).join('')}
        <div class="row sumrow"><span>合计</span>${duo ? `<b>${st.totals[0]}/${M.ROUNDS * 2}</b>` : st.totals.map(t => `<b>${signed(t)}</b>`).join('')}</div></div>
      <p class="note">点任意一轮，回看${duo ? '两人的画和猜词' : '当时的画、得分来源和机器的依据'}。${duo ? '' : `这一局是${LEVELS[level(match.head || 0)].name}难度，${match.kit ? '每轮只给三种图元，' : ''}${alike ? '画的是撞脸词，' : ''}${G.MOODS[match.head || 0].lag ? `甲和乙反应慢 ${match.head * match.pace} 秒` : match.head ? `甲和乙让了 ${match.head * match.pace} 秒` : '甲和乙没有放慢'}。${record}${match.redo ? '重玩的题看过答案，不记最好成绩，也不能拿来挑战。' : ''}`}</p>
      ${match.pics === undefined ? '' : `<h2>同词不同画</h2><div class="twins">${st.rows.map(r => twins(r.k)).join('')}</div>`}
      ${duo ? starBox() : ''}${memories(st, duo)}
      <div class="foot"><button class="main" id="again-new">换一批题再来</button>${other ? `<button id="again-level">换一批题，改玩${other.name}难度</button>` : ''}<button id="again-same">同一批题重玩</button>${!canDare ? '<button id="poster">存一张战绩图</button>' : `<div class="two"><button id="poster">存一张战绩图</button><button id="dare">让朋友挑战</button></div><input id="link" type="text" readonly hidden aria-label="挑战链接，长按可复制"><p class="note">朋友会玩到同一批题。每轮揭晓后，能看到${duo ? '你们' : '你'}的得分，还有${duo ? '你们' : '你'}怎么画同一个词。${match.taught ? '你教过机器的画法，在朋友那边不起作用。' : ''}</p>`}${duo && mates().length ? '<button id="mates">翻翻默契册</button>' : ''}<button id="home">回首页</button></div></section>${posterBox}`);
    wirePoster(st); wireStar(st); wireFilms(k => M.open(match, k));
    if (asks.length) document.getElementById('recall').onclick = guarded(() => recall(asks, '回这一局的总榜', final));
    if (document.getElementById('mates')) document.getElementById('mates').onclick = guarded(() => openMates());
    if (canDare) document.getElementById('dare').onclick = guarded(() => copyOut(`抢画快猜：${duo ? `这五轮题我们俩猜中 ${mine}/${M.ROUNDS * 2}，你也找个搭档来试试` : `这五轮题我拿了 ${signed(mine)} 分，你来试试`} ${here() + M.packDare(match, st.rows.map(r => r.scores[0]), st.rows.flatMap(r => { const { boards } = M.open(match, r.k).view(0); return duo ? boards : [boards[0].pieces]; }))}`, document.getElementById('dare'), document.getElementById('link')));
    app.querySelectorAll('[data-round]').forEach(b => { b.onclick = guarded(() => { roundNo = +b.dataset.round; current = M.open(match, roundNo); if (duo) duoResult(true); else result(current, true); }); });
    const { mode, pace, head, cap, kit, mix, bank } = match, unlessTaken = f => guarded(() => store.fresh() ? f() : home()); // 别的页面正有新局时，不覆盖它
    document.getElementById('again-new').onclick = unlessTaken(() => begin({ mode, pace, head, seed: newSeed(), cap, kit, mix, bank, alike, ...duo && { names: match.names } }));
    if (other) document.getElementById('again-level').onclick = unlessTaken(() => begin({ mode, pace, head: other.head, seed: newSeed(), kit, alike }));
    document.getElementById('again-same').onclick = unlessTaken(() => { match = M.redo(match, book()); enter(0); });
    document.getElementById('home').onclick = guarded(home);
  }

  /* ---- 还记得吗：拿画过的画出题，两人一起答。不碰这一局的存档，题目怎么出见 pact.js ---- */
  function recall(qs, backText, back, again) {
    let k = 0, right = 0; const log = [];
    const ask = () => {
      const q = qs[k], blank = '<div class="big veil" aria-hidden="true">？</div>', art = (ps, cls) => plain(ps, q.seat, 'big ' + cls); let done = false;
      page(`<section class="page guess" data-recall><h2 tabindex="-1">${q.kind === 'old' ? '旧画重猜' : '还记得吗'} ${k + 1}/${qs.length}</h2><p class="note" id="ask" aria-live="polite">${q.d ? dateOf(q.d) + '，' : ''}${esc(q.ask)}</p><div id="film">${q.pieces.length ? art(q.pieces, q.kind === 'flip' ? 'flip' : '') : blank}</div>
        <div class="picks rush">${q.options.map((w, i) => `<button class="pick" data-option="${i}">${esc(w)}</button>`).join('')}</div><button class="main" id="submit" disabled>先选一个</button></section>`);
      const next = document.getElementById('submit'), at = performance.now();
      app.querySelectorAll('[data-option]').forEach(b => { b.onclick = () => {
        if (done || performance.now() - at < 300) return; done = true; const i = +b.dataset.option, ok = i === q.answer; right += ok; log.push({ q, ok });
        app.querySelectorAll('[data-option]').forEach((x, j) => { x.classList.toggle('right', j === q.answer); x.classList.toggle('wrong', j === i && !ok); x.setAttribute('aria-disabled', true); });
        document.getElementById('film').innerHTML = art(q.all, ''); document.getElementById('ask').textContent = `${ok ? '✓ 对了' : '✗ 不对'}：${q.tell}`; document.getElementById('ask').classList.add('hot'); Z.play(ok ? 'good' : 'bad');
        next.disabled = false; next.textContent = k + 1 < qs.length ? '下一题' : '看结果';
      }; });
      next.onclick = () => { if (!done) return; k++; if (k < qs.length) ask(); else over(); };
    };
    const over = () => {
      const all = right === qs.length;
      page(`<section class="page" data-recall><h2 tabindex="-1">记得 ${right}/${qs.length}</h2><p>${all ? '一样都没忘，记性和默契都在。' : right * 2 >= qs.length ? '大半都记得，剩下的再看一眼。' : '忘得差不多了，正好从头回味一遍。'}</p>
        <div class="gallery">${log.map(({ q, ok }) => `<figure class="lesson">${plain(q.all, q.seat)}<figcaption>${ok ? '✓' : '✗'} ${esc(q.tell)}</figcaption></figure>`).join('')}</div>
        <div class="foot">${again ? '<button class="main" id="again">再抽几幅</button>' : ''}<button${again ? '' : ' class="main"'} id="back">${backText}</button><button id="home">回首页</button></div></section>`);
      if (all) burst(2); if (again) document.getElementById('again').onclick = guarded(again);
      document.getElementById('back').onclick = guarded(back); document.getElementById('home').onclick = guarded(home);
    };
    onOther = null; ask();
  }

  /* ---- 默契册：按搭档翻看打完的双人局 ---- */
  const dateOf = d => (d.slice(0, 4) === today().slice(0, 4) ? '' : d.slice(0, 4) + '年') + M.dayName(d);
  const thumb = r => { const pics = E.art(r), i = r.s !== undefined ? r.s : Math.max(0, pics.findIndex(p => p.length)); return plain(pics[i], i % 2); };
  function openMates(key) {
    busy = false; onOther = null; const all = E.crews(mates()), crew = all.find(c => c.key === key) || all[0]; if (!crew) return home();
    const s = E.stats(crew.list), who = c => c.names.map(esc).join('和'), again = () => recall(E.revisit(crew.list, newSeed()), '回默契册', () => openMates(crew.key), again), can = E.revisit(crew.list, 1).length > 0;
    page(`<section class="page" data-mates><h2 tabindex="-1">默契册</h2>${shelves('duo')}${all.length > 1 ? `<h3 id="crew-title">和谁一起</h3>${options('crew', all.map((c, i) => [i, who(c), c.list.length + ' 局']), all.indexOf(crew))}` : `<p><b>${who(crew)}</b></p>`}
      <p>一起玩了 <b>${s.games}</b> 局，${s.of} 次里猜中 <b>${s.hits}</b> 次。猜中最多的一局是 ${s.best}/10，最长连中 ${s.run} 次。</p>
      ${s.badges.length ? `<ul class="honors">${s.badges.map(b => `<li><b class="spark">${b.name} × ${b.n}</b><span>${b.tip}</span></li>`).join('')}</ul>` : ''}
      ${can ? '<button class="main" id="revisit">旧画重猜，看还认不认得</button>' : ''}${kindsKey()}
      ${crew.list.slice().reverse().map(r => `<button class="memory leaf" data-leaf="${r.id}">${thumb(r)}<span><b>${dateOf(r.d)}</b><span>猜中 ${E.hits(r)}/10，${M.bond(E.hits(r)).name}</span>${r.s === undefined ? '' : `<small>★ 最妙的一幅：${esc(r.w[r.s])}</small>`}</span></button>`).join('')}
      <p class="note">打完的双人局会自动收进来，留最近 ${E.MAX} 局。同一批题重玩的不收。只存在这个浏览器里，可以在首页的“备份与搬家”带走。</p>
      <div class="foot"><button id="home">回首页</button></div></section>`);
    app.querySelectorAll('[name=crew]').forEach(i => { i.onchange = () => { openMates(all[+i.value].key); app.querySelector('[name=crew]:checked').focus(); }; });
    wireShelves(() => openMates(crew.key));
    app.querySelectorAll('[data-leaf]').forEach(b => { b.onclick = guarded(() => openLeaf(b.dataset.leaf, crew.key)); });
    if (can) document.getElementById('revisit').onclick = guarded(again); document.getElementById('home').onclick = guarded(home);
  }
  function openLeaf(id, key) {
    const r = mates().find(x => x.id === id); if (!r) return openMates(key);
    const pics = E.art(r), asks = E.quiz(r), said = i => E.said(r, i), back = () => openMates(key);
    page(`<section class="page" data-mates><p class="note">${dateOf(r.d)}，${r.n.map(esc).join('和')}</p><h2 tabindex="-1">猜中 ${E.hits(r)}/10，${M.bond(E.hits(r)).name}</h2>
      <div class="gallery">${pics.map((ps, i) => `<figure class="lesson">${plain(ps, i % 2)}<figcaption><b>${r.s === i ? '★ ' : ''}${esc(r.w[i])}</b><small>${esc(r.n[i % 2])}画，${esc(said(i))}</small></figcaption></figure>`).join('')}</div>
      <div class="foot">${asks.length ? '<button class="main" id="recall">还记得吗？考考我们</button>' : ''}<button id="poster">把这一局存成图</button><button id="drop">从默契册里删掉</button><button id="back">回默契册</button></div></section>${posterBox}`);
    const $ = i => document.getElementById(i), css = getComputedStyle(document.documentElement), ink = [0, 1].map(i => css.getPropertyValue('--s' + i).trim());
    if (asks.length) $('recall').onclick = guarded(() => recall(asks, '回这一局', () => openLeaf(id, key)));
    $('poster').onclick = guarded(() => showPoster({ title: M.bond(E.hits(r)).name, lines: [[{ text: `${r.n.join('和')}，${dateOf(r.d)}`, color: '#17263a' }], [{ text: `默契挑战：10 次里猜中 ${E.hits(r)} 次`, color: '#17263a' }]], cells: pics.map((pieces, i) => ({ pieces, color: ink[i % 2], word: (r.s === i ? '★ ' : '') + r.w[i], note: `${r.n[i % 2]}画，${said(i)}` })), inks: ink, cols: 2, foot: signoff() }, '战绩图'));
    wireDrop(MATES, mates, id, back);
    $('back').onclick = guarded(back);
  }
  const wireDrop = (key, list, id, back) => { const b = document.getElementById('drop'); b.onclick = guarded(() => { if (!b.dataset.armed) { b.dataset.armed = 1; b.textContent = '再点一次就删掉，找不回来'; say(b.textContent); return; } write(key, JSON.stringify(list().filter(x => x.id !== id))); say('删掉了'); back(); }); };

  /* 不止一本册子有东西时，顶上可以换着看；画过同一个词两回以上，就多一个“几种画法”。 */
  const SHELVES = [['duo', '两个人', () => mates().length + ' 局', () => openMates()], ['party', '聚会', () => crowds().length + ' 局', () => openCrowds()], ['desk', '人手一台', () => desks().length + ' 桌', () => openDesks()], ['touch', '只添一笔', () => touches().length + ' 局', () => openTouches()]];
  const shelves = on => { const l = SHELVES.map(([id, name, n]) => [id, name, n()]).filter(x => !/^0 /.test(x[2])); return l.length > 1 ? `<h3 id="shelf-title" class="sr">看哪一本</h3>${options('shelf', l, on, l.length === 3 ? 'three' : '')}` : ''; };
  const kindsKey = () => { const n = C.kinds(mates(), crowds(), album(), KP.arts(desks())).length; return n ? `<button id="kinds">同一个词，几种画法（${n} 个词）</button>` : ''; };
  function wireShelves(back) {
    app.querySelectorAll('[name=shelf]').forEach(i => { i.onchange = () => { SHELVES.find(x => x[0] === i.value)[3](); app.querySelector('[name=shelf]:checked').focus(); }; });
    const b = document.getElementById('kinds'); if (b) b.onclick = guarded(() => openKinds(back));
  }

  /* ---- 聚会册：按同一班人翻看打完的聚会局 ---- */
  function openCrowds(key) {
    busy = false; onOther = null; const all = C.crews(crowds()), crew = all.find(c => c.key === key) || all[0]; if (!crew) return home();
    const s = C.stats(crew.list), who = c => c.names.map(esc).join('、'), again = () => recall(C.revisit(crew.list, newSeed()), '回聚会册', () => openCrowds(crew.key), again), can = C.revisit(crew.list, 1).length > 0;
    const cover = r => { const pics = C.art(r), k = r.s !== undefined ? r.s : Math.max(0, pics.findIndex(p => p.length)); return plain(pics[k], k % r.n.length); };
    page(`<section class="page" data-mates><h2 tabindex="-1">聚会册</h2>${shelves('party')}${all.length > 1 ? `<h3 id="crew-title">哪一班人</h3>${options('crew', all.map((c, i) => [i, who(c), c.list.length + ' 局']), all.indexOf(crew))}` : `<p><b>${who(crew)}</b></p>`}
      <p>一起玩了 <b>${s.games}</b> 局，画了 ${s.drawings} 幅，认出 <b>${s.known}</b> 幅。</p>
      <ul class="tries crew">${s.who.map(x => `<li><b>${esc(x.name)}</b><span>赢 ${x.won} 局，猜中 ${x.hit} 次，画的认出 ${x.known}/${x.drawn}</span></li>`).join('')}</ul>
      ${can ? '<button class="main" id="revisit">旧画重猜，看还认不认得</button>' : ''}${kindsKey()}
      ${crew.list.slice().reverse().map(r => `<button class="memory leaf" data-leaf="${r.id}">${cover(r)}<span><b>${dateOf(r.d)}</b><span>${champ(r)}</span>${r.s === undefined ? '' : `<small>★ 最妙的一幅：${esc(C.wordOf(r, r.s))}</small>`}</span></button>`).join('')}
      <p class="note">打完的聚会局会自动收进来，留最近 ${C.MAX} 局。并列第一都算赢。只存在这个浏览器里，可以在首页的“备份与搬家”带走。</p>
      <div class="foot"><button id="home">回首页</button></div></section>`);
    app.querySelectorAll('[name=crew]').forEach(i => { i.onchange = () => { openCrowds(all[+i.value].key); app.querySelector('[name=crew]:checked').focus(); }; });
    app.querySelectorAll('[data-leaf]').forEach(b => { b.onclick = guarded(() => openParty(b.dataset.leaf, crew.key)); });
    wireShelves(() => openCrowds(crew.key));
    if (can) document.getElementById('revisit').onclick = guarded(again); document.getElementById('home').onclick = guarded(home);
  }
  const champ = (r, safe = esc) => { const w = C.winners(r).map(i => safe(r.n[i])); return w.length === r.n.length ? '大家打成平手' : w.length > 1 ? w.join('、') + '并列第一' : w[0] + '赢了'; };
  function openParty(id, key) {
    const r = crowds().find(x => x.id === id); if (!r) return openCrowds(key);
    const pics = C.art(r), asks = C.quiz(r), score = C.scores(r), fame = C.titles(r), back = () => openCrowds(key), n = r.n.length, said = k => { const s = C.solve(r, k); return `${C.team(r, k)}画，${s ? r.n[s[0]] + '猜中' : '没人猜中'}`; };
    page(`<section class="page" data-mates><p class="note">${dateOf(r.d)}，${n} 个人${r.r ? '，两人接力' : ''}</p><h2 tabindex="-1">${champ(r)}</h2>
      <ol class="ranking">${r.n.map((name, i) => ({ name, i })).sort((a, b) => score[b.i] - score[a.i] || a.i - b.i).map(({ name, i }) => `<li><span aria-hidden="true" class="c${i}">${MARKS[i]}</span><span class="fame"><b class="c${i}">${esc(name)}</b><small><b class="spark">${fame[i].name}</b> ${fame[i].tip}</small></span><b>${signed(score[i])}</b></li>`).join('')}</ol>
      <div class="gallery">${pics.map((ps, k) => `<figure class="lesson">${plain(ps, k % n)}<figcaption><b>${r.s === k ? '★ ' : ''}${esc(C.wordOf(r, k))}</b><small>${esc(said(k))}</small></figcaption></figure>`).join('')}</div>
      <div class="foot">${asks.length ? '<button class="main" id="recall">还记得吗？考考大家</button>' : ''}<button id="poster">把这一局存成图</button><button id="drop">从聚会册里删掉</button><button id="back">回聚会册</button></div></section>${posterBox}`);
    const $ = i => document.getElementById(i), css = getComputedStyle(document.documentElement), ink = r.n.map((_, i) => css.getPropertyValue('--s' + i).trim()), lines = [[{ text: dateOf(r.d), color: '#17263a' }]];
    for (let i = 0; i < n; i += 3) lines.push([0, 1, 2].map(j => i + j < n ? { text: `${MARKS[i + j]} ${r.n[i + j]} ${signed(score[i + j])}`, color: ink[i + j] } : { text: '', color: '#000' }));
    if (asks.length) $('recall').onclick = guarded(() => recall(asks, '回这一局', () => openParty(id, key)));
    $('poster').onclick = guarded(() => showPoster({ title: champ(r, String), lines, cells: pics.map((pieces, k) => ({ pieces, color: ink[k % n], word: (r.s === k ? '★ ' : '') + C.wordOf(r, k), note: said(k) })), inks: ink, cols: pics.length <= 4 ? 2 : 3, foot: signoff() }, '战绩图'));
    wireDrop(CROWDS, crowds, id, back); $('back').onclick = guarded(back);
  }

  /* ---- 桌上册：人手一台打过的每一桌。这台手机上只有自己画的，和别人在这里猜的 ---- */
  const colors = () => { const css = getComputedStyle(document.documentElement); return MARKS.map((_, i) => css.getPropertyValue('--s' + i).trim()); };
  const deskTitle = (r, o) => { if (!o.total) return `你的画被猜中 ${o.hits}/${o.of} 次`; if (o.n === 2) return `两个人猜中 ${o.total.hits}/${o.total.of}`; const top = o.total.rows.filter(x => x.sum === o.total.rows[0].sum).map(x => KP.nameOf(r, x.seat)); return top.length === o.n ? '大家打成平手' : top.join('、') + (top.length > 1 ? '并列第一' : '赢了'); };
  function openDesks() {
    busy = false; onOther = null; const list = desks(); if (!list.length) return home();
    const s = KP.deskStats(list), fan = s.fans.filter(f => f.hit && f.hit === s.fans[0].hit && f.of === s.fans[0].of), again = () => recall(KP.deskQuiz(list, newSeed()), '回桌上册', openDesks, again), can = KP.deskQuiz(list, 1).length > 0;
    page(`<section class="page" data-mates><h2 tabindex="-1">桌上册</h2>${shelves('desk')}
      <p>各拿手机，一共玩了 <b>${s.games}</b> 桌。你画了 ${s.drawings} 幅，被猜中 <b>${s.hits}</b>/${s.of} 次。${fan.length && fan.length < 3 ? `最懂你的是 <b class="spark">${fan.map(f => esc(f.name)).join('和')}</b>，猜中 ${fan[0].hit}/${fan[0].of} 次。` : ''}</p>
      ${can ? '<button class="main" id="revisit">旧画重猜，看还认不认得</button>' : ''}${kindsKey()}
      ${list.slice().reverse().map(r => { const o = KP.openDesk(r), x = o.rounds.find(y => y.pieces.length && y.said.some(z => z.ok)) || o.rounds.find(y => y.pieces.length) || o.rounds[0]; return `<button class="memory leaf" data-leaf="${r.id}">${plain(x.pieces, r.t)}<span><b>${dateOf(r.d)}</b><span>${esc(deskTitle(r, o))}</span><small>${r.n ? r.n.map(esc).join('、') : `${o.n} 个人`}</small>${r.b ? `<small>★ 最妙的一幅：${esc(KP.starOf(r).word)}</small>` : ''}</span></button>`; }).join('')}
      <p class="note">每台手机各记各的：自己画的，和别人猜成了什么；扫过别人的二维码，就连别人画的也有。留最近 ${KP.desks.MAX} 桌。只存在这个浏览器里，可以在首页的“备份与搬家”带走。</p>
      <div class="foot"><button id="home">回首页</button></div></section>`);
    app.querySelectorAll('[data-leaf]').forEach(b => { b.onclick = guarded(() => openDesk(b.dataset.leaf)); }); wireShelves(openDesks);
    if (can) document.getElementById('revisit').onclick = guarded(again); document.getElementById('home').onclick = guarded(home);
  }
  function openDesk(id) {
    const r = desks().find(x => x.id === id); if (!r) return openDesks();
    const o = KP.openDesk(r), t = o.total, near = !!r.o, name = i => KP.nameOf(r, i), said = x => x.said.map(y => `${name(y.seat)}${y.ok ? '猜中' : y.word ? `猜成${y.word}` : '没看出来'}`).join('，');
    page(`<section class="page" data-mates><p class="note">${dateOf(r.d)}，人手一台，桌号 ${r.c}，你是${r.n ? '' : ' '}${esc(name(r.t))}</p><h2 tabindex="-1">${esc(deskTitle(r, o))}</h2>
      ${t ? `<ol class="ranking">${t.rows.map(x => `<li><span aria-hidden="true" class="c${x.seat}">${MARKS[x.seat]}</span><span class="fame"><b class="c${x.seat}">${esc(name(x.seat))}${x.seat === r.t ? '，你' : ''}</b><small>画被猜中 ${x.drew} 次，猜中别人 ${x.saw} 次</small></span><b>${x.sum}</b></li>`).join('')}</ol>` : '<p class="note">这台手机没有收齐大家的数，所以没有总分。</p>'}
      <div class="gallery">${o.rounds.map(x => `<figure class="lesson">${plain(x.pieces, r.t)}<figcaption><b>${esc(x.word)}</b><small>${esc(said(x))}</small></figcaption></figure>`).join('')}</div>
      <div class="foot">${near ? `<button class="main" id="wall">看全桌的画（${KP.wall(r).length}/${o.n} 人）</button>` : ''}<button${near ? '' : ' class="main"'} id="poster">把我画的存成图</button><button id="drop">从桌上册里删掉</button><button id="back">看桌上册</button></div></section>${posterBox}`);
    const $ = i => document.getElementById(i), ink = colors(), lines = [[{ text: `${dateOf(r.d)}，${name(r.t)}画的`, color: '#17263a' }]];
    for (let i = 0; t && i < o.n; i += 3) lines.push([0, 1, 2].map(j => { const x = t.rows[i + j]; return x ? { text: `${MARKS[x.seat]} ${name(x.seat)} ${x.sum}`, color: ink[x.seat] } : { text: '', color: '#000' }; }));
    $('poster').onclick = guarded(() => showPoster({ title: deskTitle(r, o), lines, cells: o.rounds.map(x => ({ pieces: x.pieces, color: ink[r.t], word: x.word, note: o.n > 3 ? `${x.said.filter(y => y.ok).length}/${o.n - 1} 人猜中` : said(x) })), inks: ink, cols: 2, foot: signoff() }, '战绩图'));
    if (near) $('wall').onclick = guarded(() => openWall(r.c, '', id));
    wireDrop(DESKS, desks, id, openDesks); $('back').onclick = guarded(openDesks);
  }

  /* ---- 添笔册：两个人打完的只添一笔，按搭档翻看 ---- */
  function openTouches(key) {
    busy = false; onOther = null; const all = E.crews(touches()), crew = all.find(c => c.key === key) || all[0]; if (!crew) return home();
    const s = KP.touchStats(crew.list), who = c => c.names.map(esc).join('和'), again = () => recall(KP.touchQuiz(crew.list, newSeed()), '回添笔册', () => openTouches(crew.key), again), can = KP.touchQuiz(crew.list, 1).length > 0;
    page(`<section class="page" data-mates><h2 tabindex="-1">添笔册</h2>${shelves('touch')}${all.length > 1 ? `<h3 id="crew-title">和谁一起</h3>${options('crew', all.map((c, i) => [i, who(c), c.list.length + ' 局']), all.indexOf(crew))}` : `<p><b>${who(crew)}</b></p>`}
      <p>一起添了 <b>${s.of}</b> 幅，其中 <b>${s.one}</b> 幅一笔就猜中。最高一局 ${s.best} 分。</p>
      ${can ? '<button class="main" id="revisit">只看第一笔，还认得出吗</button>' : ''}
      ${crew.list.slice().reverse().map(r => { const o = KP.openTouch(r), h = o.holes.find(x => x.points === D.TRIES) || o.holes.find(x => x.ps.length); return `<button class="memory leaf" data-leaf="${r.id}">${plain(KP.whole(h), h.by)}<span><b>${dateOf(r.d)}</b><span>${o.total}/${o.full} 分，${o.title}</span><small>图元${LOTS.find(l => l[0] === r.l)[1]}</small></span></button>`; }).join('')}
      <p class="note">两个人打完的只添一笔会自动收进来，留最近 ${KP.touches.MAX} 局。只存在这个浏览器里，可以在首页的“备份与搬家”带走。</p>
      <div class="foot"><button id="home">回首页</button></div></section>`);
    app.querySelectorAll('[name=crew]').forEach(i => { i.onchange = () => { openTouches(all[+i.value].key); app.querySelector('[name=crew]:checked').focus(); }; });
    app.querySelectorAll('[data-leaf]').forEach(b => { b.onclick = guarded(() => openTouch(b.dataset.leaf, crew.key)); }); wireShelves(() => openTouches(crew.key));
    if (can) document.getElementById('revisit').onclick = guarded(again); document.getElementById('home').onclick = guarded(home);
  }
  function openTouch(id, key) {
    const r = touches().find(x => x.id === id); if (!r) return openTouches(key);
    const o = KP.openTouch(r), back = () => openTouches(key || E.crewOf(r)), said = h => `${r.n[h.by]}添，${h.points ? h.wrong.length ? `先猜成${h.wrong.join('、')}` : '一笔就懂' : h.wrong.length ? `猜成${h.wrong.join('、')}` : '跳过了'}`;
    page(`<section class="page" data-mates><p class="note">${dateOf(r.d)}，${r.n.map(esc).join('和')}，只添一笔</p><h2 tabindex="-1">${o.title}，${o.total}/${o.full} 分</h2>
      <div class="gallery">${o.holes.map(h => `<figure class="lesson">${plain(KP.whole(h), h.by)}<figcaption><b>${esc(h.word)}</b><small>${esc(said(h))}</small></figcaption></figure>`).join('')}</div>
      <div class="foot"><button class="main" id="poster">把这一局存成图</button><button id="drop">从添笔册里删掉</button><button id="back">看添笔册</button></div></section>${posterBox}`);
    const $ = i => document.getElementById(i), ink = colors();
    $('poster').onclick = guarded(() => showPoster({ title: `${o.title}，${o.total}/${o.full} 分`, lines: [[{ text: `${r.n.join('和')}，${dateOf(r.d)}`, color: '#17263a' }], [{ text: '灰色是现成的底图，彩色是添上去的', color: '#17263a' }]], cells: o.holes.map(h => ({ pieces: KP.whole(h), color: ink[h.by], word: h.word, note: said(h) })), inks: ink, cols: 2, foot: signoff() }, '战绩图'));
    wireDrop(TOUCHES, touches, id, back); $('back').onclick = guarded(back);
  }

  /* ---- 同一个词，几种画法：把几本册子里画过同一个词的画摆在一起 ---- */
  const KINDS = 12; // 一次列几个词
  function openKinds(back, shown = KINDS) {
    const all = C.kinds(mates(), crowds(), album(), KP.arts(desks())), note = a => a.who ? `${a.who}，${dateOf(a.d)}${a.ok ? '' : '，没猜中'}` : '画册里的'; if (!all.length) return back();
    page(`<section class="page" data-mates><h2 tabindex="-1">同一个词，几种画法</h2><p>同一个词画过不止一回的，都摆在这里。看看谁的点子最怪。</p>
      ${all.slice(0, shown).map((x, i) => `<div class="kind"><header><h3>${esc(x.word)}</h3><button data-kind="${i}" aria-label="把${esc(x.word)}的画存成图">存成图</button></header><div class="gallery">${x.arts.map(a => `<figure class="lesson">${plain(a.pieces, a.seat)}<figcaption><small>${esc(note(a))}</small></figcaption></figure>`).join('')}</div></div>`).join('')}
      <div class="foot">${all.length > shown ? `<button id="rest">再看几个词，还有 ${all.length - shown} 个</button>` : ''}<button class="main" id="back">返回</button></div></section>${posterBox}`);
    const css = getComputedStyle(document.documentElement), ink = MARKS.map((_, i) => css.getPropertyValue('--s' + i).trim());
    app.querySelectorAll('[data-kind]').forEach(b => { b.onclick = guarded(() => { const x = all[+b.dataset.kind]; showPoster({ title: x.word, lines: [[{ text: `同一个词，${x.arts.length} 种画法`, color: '#17263a' }]], cells: x.arts.map(a => ({ pieces: a.pieces, color: ink[a.seat], word: a.who || '画册里的', note: a.who ? dateOf(a.d) + (a.ok ? '' : '，没猜中') : '' })), inks: ink, cols: x.arts.length <= 4 ? 2 : 3, foot: signoff() }, '几种画法'); }); });
    if (document.getElementById('rest')) document.getElementById('rest').onclick = guarded(() => { const y = app.firstElementChild.scrollTop; openKinds(back, shown + KINDS); app.firstElementChild.scrollTop = y; });
    document.getElementById('back').onclick = guarded(back);
  }

  /* 每日一题的成绩页：自己的画、三席得分、连着几天，和朋友比。 */
  function dailyFinal(st) {
    logDay();
    const key = match.daily, name = M.dayName(key), v = M.open(match, 0).view(0), mine = st.totals[0], { days } = diary(), run = M.streak(days, today()), counted = !match.redo && days[key] === mine && key === today();
    const who = [1, 2].filter(s => v.score.seats[s].items.some(i => i.kind === 'hit' && i.to === 0)).map(s => SEAT[s].name), gap = match.rival && mine - match.rival[0], word = esc(v.words[v.answers[0]]);
    page(`<section class="page"><p class="note">每日一题，${name}</p><h2 tabindex="-1">${match.redo ? '重画得了' : '这道题你得了'} ${signed(mine)} 分</h2>
      ${match.rival ? `<p class="gift" id="versus">${gap > 0 ? `你比朋友多 ${gap} 分` : gap < 0 ? `你比朋友少 ${-gap} 分` : '和朋友打成平手'}：你 ${signed(mine)}，朋友 ${signed(match.rival[0])}。</p>` : ''}
      ${counted ? `<p id="streak">${run > 1 ? `连着玩了 <b>${run}</b> 天。` : '今天的题做完了。'}明天换新题。</p>` : match.redo ? '<p>看过答案的重画不记成绩，也不能发给朋友比。</p>' : match.late ? '<p>这是补做的，不算连着玩的天数。</p>' : ''}
      ${twins(0) || `<article class="memory">${picture(v.boards[0].pieces, 0)}<div><h3>${word}</h3><p>${who.length ? who.join('和') + '猜中了' : '没有人猜中'}</p></div></article>`}
      <p class="sum">${st.totals.map((t, i) => `<b class="c${i}">${SEAT[i].mark} ${SEAT[i].name} ${signed(t)}</b>`).join(' ')}</p>
      <div class="foot">${match.redo ? '' : `<button class="main" id="dare">发给朋友，比同一道题</button><input id="link" type="text" readonly hidden aria-label="挑战链接，长按可复制"><p class="note">链接里带着你的得分和画，朋友玩完才看得到画。</p>`}
        <div class="two"><button data-round="0">回看这一轮</button><button id="poster">存一张战绩图</button></div><button id="again-same">不记成绩，再画一次</button><div class="two"><button id="days">往日的题</button><button id="again-new"${match.redo ? ' class="main"' : ''}>来一局五轮的</button></div><button id="home">回首页</button></div></section>${posterBox}${daysBox}`);
    const $ = id => document.getElementById(id), unlessTaken = f => guarded(() => store.fresh() ? f() : home());
    wirePoster(st);
    if (!match.redo) $('dare').onclick = guarded(() => copyOut(`抢画快猜每日一题（${name}）：我拿了 ${signed(mine)} 分，同一道题你来试试 ${here() + M.packDare(match, [mine], [v.boards[0].pieces])}`, $('dare'), $('link')));
    app.querySelector('[data-round]').onclick = guarded(() => { roundNo = 0; current = M.open(match, 0); result(current, true); });
    $('days').onclick = guarded(openDays);
    $('again-same').onclick = unlessTaken(() => { if (spare($('again-same'))) { match = M.redo(match); enter(0); } });
    $('again-new').onclick = unlessTaken(() => { if (spare($('again-new'))) begin({ mode: 'solo', pace: match.pace, head: match.head, seed: newSeed() }); });
    $('home').onclick = guarded(home);
  }

  /* 作画台。o.save 存档，o.end 揭晓后去哪，o.paused 从存档接着玩时先停住；
     双人录制另有 o.seat（谁在画）和 o.hide（离开前台时改走交接页）；
     o.golf 是省着画：时间也停住，收笔键换成“给他们看”，上方是甲乙的脸和他们说的话；
     变一变也走 o.golf，另有 from（原来是什么）、unit、most 和 reset；
     只添一笔也走 o.golf，另有 base（擦不掉的底图）、hint、jury、tally、done 和 rest；
     o.guide 为真是上手练习：时间停住，提示换成一步步的引导，收笔即结束。 */
  function play(game, o) {
    const solo = o.seat === undefined, party = o.party, golf = o.golf, base = golf && golf.base, crew = party || golf, relay = !!crew && crew.drawers.length > 1, shut = party ? '揭晓' : '收笔', unit = golf && golf.unit || '件';
    const icon = shape => {
      const p = S.clamp({ shape, x: 3, y: 3, size: 5, rot: shape === 'line' ? 135 : 0 });
      return `<svg viewBox="-.3 -.3 6.6 6.6" aria-hidden="true"><path class="ink" style="stroke-width:.55" d="${S.pathOf(p)}"/></svg>`;
    };
    const grid = Array.from({ length: 7 }, (_, i) => `M${i} 0V6M0 ${i}H6`).join('');
    const v0 = game.view(0);
    page(`<section class="play ${solo ? 'solo' : party ? 'crowd' : golf ? 'duo putt' : 'duo'}" style="--me:var(--s${solo ? 0 : o.seat})">
      <div class="top"><button id="quit">${o.guide ? '退出' : golf ? '菜单' : '暂停'}</button>${party ? `<div class="goal${party.drawers.some(s => people[s].name.length > 3) ? ' tightname' : ''}"><span id="turn">${marked(o.seat)}</span><small>${relay ? '来放' : '在画'}</small></div>` : `<div class="goal${[...v0.words[v0.target]].length > 3 ? ' long' : ''}"><small>${golf && golf.from ? '变成' : '你画'}</small>${v0.words.length > 1 && !(golf && golf.from) ? v0.target + 1 : ''} ${esc(v0.words[v0.target])}</div>`}<div class="time" role="timer" aria-label="剩余秒数"></div>${golf ? `<button class="finish" id="finish">${base ? golf.done : '给他们看'}</button>` : `<button class="finish" id="finish" aria-label="长按${shut}，点一下也可以，会先询问"><i></i>长按${shut}</button>`}</div>
      ${golf ? '<div class="jury" id="jury"></div>' : ''}
      ${solo ? `<div class="rivals">${[1, 2].map(s => `<button class="rival c${s}" data-seat="${s}"></button>`).join('')}</div>` : ''}
      ${party ? `<div class="peekrow"><ol class="peek" aria-label="六个词">${v0.words.map((w, i) => `<li data-peek="${i}">${esc(w)}</li>`).join('')}</ol><button id="across" aria-pressed="false">转给<br>对面</button></div><div class="buzzers" role="group" aria-label="抢答，按自己的名字">${people.map((p, i) => party.drawers.includes(i) ? '' : `<button class="buzzer c${i}" data-buzz="${i}"><b>${p.mark}</b><span>${esc(p.name)}</span><small></small></button>`).join('')}</div>` : ''}
      <p class="hint" id="hint"></p>
      <div class="boardbox"><svg class="board" id="board" viewBox="-.1 -.1 6.2 6.2" tabindex="0" role="application"><path class="grid" d="${grid}"/><rect class="cursor" width="1" height="1"/><rect class="spot" id="spot" width="1" height="1" hidden/>${base ? `<g class="under">${inks(base)}</g>` : ''}<text id="used" x="5.93" y="5.9" aria-hidden="true"></text><g id="ink"></g><g id="mark"></g><text id="count" x="3" y="3.05" aria-hidden="true"></text></svg></div>
      <div class="tools shapes" role="group" aria-label="图元">${S.SHAPE_IDS.map(s => `<button data-tool="${s}" aria-pressed="false">${icon(s)}${S.SHAPES[s].name}</button>`).join('')}<button data-do="undo">撤销</button></div>
      <div class="tools edits" role="group" aria-label="修改选中的图元"><button data-tool="move" aria-pressed="false">移动</button><button data-do="rotate">旋转</button><button data-do="smaller">缩小</button><button data-do="bigger">放大</button><button data-do="remove">删除</button><button data-do="cancel"><span class="roomy">取消</span><span class="tight">加图元</span></button></div>
      <div class="wait" id="wait" hidden><p>已收笔，不能再画或再猜。</p><button class="main" id="skip">直接看结果</button></div>
      </section><dialog id="sheet" aria-labelledby="sheet-title"></dialog>
      <dialog id="ask" aria-labelledby="ask-title"><div class="sheet"><h2 id="ask-title">现在${shut}？</h2><p>${party ? '还没有人猜中。揭晓后这一幅就结束。' : solo ? '收笔后不能再画，也不能再猜。' : '收笔后不能再画。'}${o.guide ? '' : '时间还在走。'}</p><div id="stakes"></div><button class="main" id="ask-yes">确定${shut}</button><button id="ask-no">继续画</button></div></dialog>
      <dialog id="pause" aria-labelledby="pause-title"><div class="pausebox"><h2 id="pause-title">已暂停</h2><p id="pause-text">离开页面或把手机横过来，时间都会停住。</p><button class="main" id="resume">继续</button><button id="mute">${soundText()}</button>${golf ? `${golf.reset ? `<button id="undoall">恢复成原来的${esc(golf.from)}</button>` : ''}<button id="skiphole">${base ? '跳过这题，不得分' : `跳过这题，记 ${golf.most || O.MOST} ${unit}`}</button>` : ''}<button id="leave">退出，下次接着玩</button></div></dialog>${party ? '<dialog id="buzz" aria-labelledby="buzz-title"></dialog>' : ''}`);
    const $ = s => app.querySelector(s);
    const board = $('#board'), ink = $('#ink'), mark = $('#mark'), hint = $('#hint'), sheet = $('#sheet'), finish = $('#finish');
    let soft = false, tool = null, sel = null, drag = null, ghost = null, pull = null, warn = '', warnTimer = 0, over = false, locked = false, drawn = -1, called = false;
    const pauseBox = $('#pause');
    const clock = o.guide || golf ? { read: () => v0.now, pause() {}, resume() {} } : K.createClock(() => performance.now(), v0.now);
    let stage = 0, advice = null, spoken = '';
    let savedAt = v0.now;
    const act = a => { const r = game.act(0, a, clock.read()); if (r.ok) o.save(); return r; };
    const news = v => [1, 2].flatMap(s => [...v.boards[s].guessed.map(to => s + '>' + to), ...(v.boards[s].locked ? [s + '!'] : [])]);
    const told = new Set(solo ? news(v0) : []); // 已经播报过的对手动静：猜了谁、收笔
    const cursor = { x: 2, y: 2 };

    let across = false; // 聚会局：画板和六个词倒过来，给坐在对面的人看
    const me = v => crew ? crew.tag(v.boards[0].pieces) : v.boards[0].pieces;
    const barred = s => !!v0.kit && !v0.kit.includes(s), kitText = () => `这一幅只给${S.kitName(v0.kit)}`;
    function hintText() {
      if (warn) return warn;
      if (advice) return advice.text;
      if (locked) return '等甲和乙画完、猜完，或等时间到';
      if (game.phase === 'count') return '准备开画';
      if (relay && tool === null && sel === null) return `轮到${people[crew.turn()].name}放一件${!me(game.view(0)).length ? '' : golf ? '，或给他们看' : '，看出来的快抢答'}`;
      if (party && tool === null && sel === null) return me(game.view(0)).length ? '看出来了就按自己的名字抢答' : `${people[o.seat].name}先选一个图元，再点格子`;
      if (tool === 'move') return '点一格，把选中的图元移过去';
      if (pull && pull.moved) return ghost ? '松手就放在这里' : '拖到画板里再松手';
      if (tool) return `点一格放下${S.SHAPES[tool].name}，再点一次工具可取消`;
      if (solo && !o.guide) { const v = game.view(0); if (v.boards[0].pieces.length && [1, 2].every(s => v.guesses[s] !== undefined) && v.bonus === null) return '都猜完了：抢先收笔，画有人猜中就 +1'; }
      if (sel !== null && base) return '拖它移动，拖黄点缩放，点黄点转 90°';
      if (sel !== null) return relay ? `轮到${people[crew.turn()].name}放；选中的还能拖动、缩放` : v0.still ? '拖图元移动，拖黄点缩放，点 ＋ 复制' : '拖黄点缩放旋转，点它转 90°，点 ＋ 复制';
      if (base) return me(game.view(0)).length ? '还能拖、能转，选别的图元就换掉' : golf.hint;
      if (golf && golf.from) return golf.cost() ? `要两个都认成${v0.words[v0.target]}，改好了给他们看` : `这是${golf.from}，改几处让它变成${v0.words[v0.target]}`;
      if (golf) return me(game.view(0)).length ? golf.tough ? '觉得乙也能认出来，就给他们看' : '觉得像了，就给他们看' : '想想最少几件能让人认出来';
      if (v0.kit) return me(game.view(0)).length ? '选图元继续画，或点画里的图元来修改' : kitText() + '，想想怎么拼';
      if (v0.still && !me(game.view(0)).length) return '这一幅不许旋转，想想怎么拼';
      if (v0.cap < S.MAX_PIECES) { const left = v0.cap - me(game.view(0)).length; return left ? `${{ [M.LEAN]: '极限：', [M.FEW]: '极简：' }[v0.cap] || ''}还能放 ${left} 件` : `${v0.cap} 件用完了，还能改，或长按收笔`; }
      return me(game.view(0)).length ? '选图元继续画，或点画里的图元来修改' : '把图元拖进画板，或先选图元再点格子';
    }
    const lines = rails => (rails || []).map(g => `<path class="rail" d="${g.x === undefined ? `M0 ${g.y}H6` : `M${g.x} 0V6`}"/>`).join('');
    const calm = matchMedia('(prefers-reduced-motion:reduce)');
    /* 刚放下的图元弹一下。 */
    const bounce = id => { const i = me(game.view(0)).findIndex(p => p.id === id), e = ink.children[i]; if (e && e.animate && !calm.matches) e.animate([{ transform: 'scale(.6)' }, { transform: 'scale(1.1)' }, { transform: 'none' }], { duration: 200 }); };
    function complain(t, mild) { warn = t; soft = !!mild; clearTimeout(warnTimer); warnTimer = setTimeout(() => { warn = ''; render(); }, 2200); render(); }

    function render() {
      if (over) return;
      const v = game.view(0), ps = me(v); drawn = v.seq;
      if (golf) renderJury();
      if (relay) { const t = crew.turn(); if (party) { setHTML($('#turn'), marked(t)); $('.goal').style.color = `var(--s${t})`; } $('.play').style.setProperty('--me', `var(--s${t})`); }
      const fresh = solo && !o.guide && !(warn && !soft) ? news(v).filter(k => !told.has(k)) : [];
      if (fresh.length) { // 自己操作的提示先留够时间，对手的消息等它过去再报
        fresh.forEach(k => told.add(k));
        const t = [1, 2].map(s => {
          const to = [0, 1, 2].filter(q => fresh.includes(s + '>' + q)).map(q => SEAT[q].name), shut = fresh.includes(s + '!') ? (v.bonus === s ? '最先收笔' : '收笔了') : '';
          return to.length || shut ? SEAT[s].name + [to.length ? `猜了${to.join('和')}的画` : '', shut].filter(Boolean).join('，') : '';
        }).filter(Boolean).join('；');
        Z.play('rival'); say(t); return complain(t, true);
      }
      if (sel !== null && !ps.some(p => p.id === sel)) { sel = null; if (tool === 'move') tool = null; }
      const shift = drag && drag.at, rails = drag && drag.at ? drag.rails : pull && ghost ? pull.rails : null, shown = shift ? ps.map(p => p.id === sel ? S.clamp({ ...p, ...shift }) : p) : ps, full = ps.length >= v.cap;
      setHTML(ink, inks(shown));
      const used = $('#used'), tally = base ? '' : `${ps.length}/${v.cap}`; if (used.textContent !== tally) used.textContent = tally; used.classList.toggle('full', full);
      const s = shown.find(p => p.id === sel);
      if (s) { const b = S.bbox(s), m = .14; setHTML(mark, `<rect class="sel" x="${b.x0 - m}" y="${b.y0 - m}" width="${b.x1 - b.x0 + 2 * m}" height="${b.y1 - b.y0 + 2 * m}" rx=".1"/>${s.id === (drag && !drag.grip && drag.at ? -1 : s.id) && tool === null ? (g => `<circle class="grip" cx="${g.x}" cy="${g.y}" r=".27"/><path class="glyph" d="M${g.x + .12} ${g.y - .07}A.14 .14 0 1 0 ${g.x + .13} ${g.y + .06}M${g.x + .14} ${g.y - .17}V${g.y - .05}H${g.x + .02}"/>`)(S.grip(s)) + (full ? '' : (g => `<circle class="copy" cx="${g.x}" cy="${g.y}" r=".27"/><path class="glyph" d="M${g.x - .14} ${g.y}H${g.x + .14}M${g.x} ${g.y - .14}V${g.y + .14}"/>`)(S.copyAt(s))) : ''}${lines(rails)}`); }
      else setHTML(mark, ghost ? `<path class="ink ghost" d="${S.pathOf(S.clamp({ size: 2, rot: 0, ...ghost }))}"/>${lines(rails)}` : '');
      $('.cursor').setAttribute('x', cursor.x); $('.cursor').setAttribute('y', cursor.y);
      // 矮屏一次只显示一排按钮：选中图元时是修改栏，否则是图元栏
      const desk = $('.play'), at = document.activeElement; desk.dataset.mode = sel !== null ? 'edit' : 'add';
      if (at && at.closest('.tools') && !at.offsetParent) { const to = [...app.querySelectorAll('.tools button')].find(b => b.offsetParent); if (to) to.focus({ preventScroll: true }); }
      if (o.guide) {
        stage = U.step(v, stage); advice = U.advise(stage, { tool, sel: sel !== null, folded: !$('[data-tool=tri]').offsetParent });
        app.querySelectorAll('.cue').forEach(b => { if (!b.matches(advice.cue || '#none')) b.classList.remove('cue'); });
        if (advice.cue) $(advice.cue).classList.add('cue');
        const spot = $('#spot'); spot.toggleAttribute('hidden', !advice.spot); if (advice.spot) { spot.setAttribute('x', advice.spot[0]); spot.setAttribute('y', advice.spot[1]); }
        if (spoken !== advice.text) say(spoken = advice.text);
      }
      const text = hintText(); if (hint.textContent !== text) hint.textContent = text;
      hint.classList.toggle('bad', !!warn && !soft);
      board.setAttribute('aria-label', `你的画板，${base ? `底图有${describe(base)}。你添了` : ''}${describe(ps)}。${s ? `选中${S.tell(s)}。` : ''}光标在第 ${cursor.y + 1} 行第 ${cursor.x + 1} 列。方向键移动，回车放置或选中，按住 Shift 再按方向键细移选中的图元，R 转 90 度，C 复制`);
      app.querySelectorAll('[data-tool]').forEach(b => { b.setAttribute('aria-pressed', b.dataset.tool === tool); });
      const off = { undo: !v.canUndo, cancel: sel === null && !tool, rotate: sel === null || v.still };
      app.querySelectorAll('[data-do]').forEach(b => b.setAttribute('aria-disabled', b.dataset.do in off ? off[b.dataset.do] : sel === null));
      $('[data-tool=move]').setAttribute('aria-disabled', sel === null);
      app.querySelectorAll('.shapes [data-tool]').forEach(b => b.setAttribute('aria-disabled', full && !base || barred(b.dataset.tool)));
      app.querySelectorAll('.rival').forEach(b => {
        const seat = +b.dataset.seat, bd = v.boards[seat], g = v.guesses[seat];
        const st = g === undefined ? '点开猜' : `已猜 <b>${esc(v.words[g])}</b>`, they = bd.locked ? (v.bonus === seat ? '先收笔' : '已收笔') : bd.guessed.includes(0) && !o.guide ? '猜过你' : '';
        setHTML(b, picture(bd.pieces, seat) + `<span><span class="who">${SEAT[seat].mark} ${SEAT[seat].name}</span>${they ? `<span class="st they">${they}</span>` : ''}<span class="st my">${st}</span></span>`);
      });
      renderSheet(v);
      if (party) renderBuzzers();
    }

    function run(a) {
      if (base && a.type === 'add' && me(game.view(0)).length) act({ type: 'remove', id: me(game.view(0))[0].id }); // 只许添一笔：再放就是换掉刚才那笔
      const r = act(a);
      if (!r.ok) { complain(r.reason); return r; }
      if (a.type === 'add') Z.play('drop');
      warn = ''; const p = me(game.view(0)).find(q => q.id === (a.id || r.id));
      if (!o.guide) say(p ? `${a.type === 'add' ? '放下' : ''}${S.tell(p)}${relay && a.type === 'add' ? `，轮到${people[crew.turn()].name}` : ''}` : a.type === 'undo' ? '已撤销' : '已删除');
      return r;
    }
    /* 照选中的那件再来一件，大小、角度都一样，放在旁边。 */
    function copy() {
      const ps = me(game.view(0)), p = ps.find(q => q.id === sel); if (!p) return complain('请先点选画里的一件图元');
      if (ps.length >= v0.cap) return complain(`${v0.cap} 件用满了，删掉一件才能再放`);
      const r = run({ type: 'add', shape: p.shape, size: p.size, rot: p.rot, ...S.beside(p, ps) }); if (r.ok) sel = r.id; render(); if (r.ok) bounce(r.id);
    }
    function quarter() {
      const p = me(game.view(0)).find(q => q.id === sel); if (!p) return complain('请先点选画里的一件图元');
      if (p.shape === 'circle' || v0.still) return complain(v0.still ? '这一幅不许旋转' : '圆转了也一样');
      run({ type: 'adjust', id: sel, size: p.size, rot: (p.rot + 90) % (p.shape === 'line' ? 180 : 360) }); render();
    }
    function tapAt(x, y) { // 坐标为格
      const cx = Math.min(5, Math.max(0, Math.floor(x))) + .5, cy = Math.min(5, Math.max(0, Math.floor(y))) + .5;
      if (tool === 'move') { if (run({ type: 'move', id: sel, x: cx, y: cy }).ok) tool = null; }
      else if (tool) { const r = run({ type: 'add', shape: tool, x: cx, y: cy }); if (r.ok) { sel = r.id; tool = null; render(); return bounce(r.id); } }
      else {
        const list = S.hits(me(game.view(0)), x, y, .5).map(p => p.id);
        // 叠放时反复点同一处，会轮流选中下面的图元
        sel = list.length ? list[(list.indexOf(sel) + 1) % list.length] : null;
        if (sel !== null && !o.guide) say('选中' + S.tell(me(game.view(0)).find(p => p.id === sel)));
      }
      render();
    }
    function toGrid(e) {
      const r = board.getBoundingClientRect(), k = 6.2 / r.width;
      const x = (e.clientX - r.left) * k - .1, y = (e.clientY - r.top) * k - .1;
      return across ? { x: 6 - x, y: 6 - y } : { x, y };
    }
    const inside = q => q.x >= -.1 && q.x <= 6.1 && q.y >= -.1 && q.y <= 6.1;

    /* 选了图元后按住画板，先显示会落在哪一格，松手才放。 */
    const aim = q => { const next = tool && tool !== 'move' && inside(q) ? { shape: tool, x: Math.min(5, Math.max(0, Math.floor(q.x))) + .5, y: Math.min(5, Math.max(0, Math.floor(q.y))) + .5 } : null; if (JSON.stringify(next) !== JSON.stringify(ghost)) { ghost = next; render(); } };
    const snap = v => Math.min(6, Math.max(0, Math.round(v * 4) / 4));
    board.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button || drag || locked) return;
      const q = toGrid(e), chosen = !tool && me(game.view(0)).find(p => p.id === sel), g = chosen && S.grip(chosen), c = chosen && me(game.view(0)).length < v0.cap && S.copyAt(chosen), far = t => Math.hypot(q.x - t.x, q.y - t.y);
      if (c && far(c) <= .5 && far(c) < far(g)) { drag = { pid: e.pointerId, q, sx: e.clientX, sy: e.clientY, p: null, at: null, moved: false, copy: true }; return board.setPointerCapture(e.pointerId); }
      if (g && Math.hypot(q.x - g.x, q.y - g.y) <= .5) { drag = { pid: e.pointerId, q, sx: e.clientX, sy: e.clientY, p: chosen, at: null, moved: false, grip: true }; return board.setPointerCapture(e.pointerId); }
      const under = tool ? [] : S.hits(me(game.view(0)), q.x, q.y, .5), p = under.find(h => h.id === sel) || under[0]; // 没选中的也能直接拖
      drag = { pid: e.pointerId, q, sx: e.clientX, sy: e.clientY, p: p || null, at: null, moved: false };
      board.setPointerCapture(e.pointerId); aim(q);
    });
    board.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.pid) return;
      if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 10) drag.moved = true;
      const q = toGrid(e); if (tool) return aim(q);
      if (!drag.moved || !drag.p) return;
      sel = drag.p.id;
      if (drag.grip) { const t = S.twist(drag.p, drag.q, q); if (v0.still) t.rot = drag.p.rot; drag.at = t.size === drag.p.size && t.rot === drag.p.rot ? null : t; return render(); }
      drag.at = null; if (inside(q)) { const { guides, ...at } = S.align({ ...drag.p, x: snap(drag.p.x + q.x - drag.q.x), y: snap(drag.p.y + q.y - drag.q.y) }, [...me(game.view(0)).filter(p => p.id !== sel), ...base || []]); drag.at = at; drag.rails = guides; } // 拖出画板即取消
      render();
    });
    board.addEventListener('pointerup', e => {
      if (!drag || e.pointerId !== drag.pid) return;
      const d = drag, q = toGrid(e); drag = ghost = null;
      if (d.copy) { if (!d.moved) return copy(); }
      else if (d.grip && !d.moved) return quarter();
      else if (d.at) run({ type: d.grip ? 'adjust' : 'move', id: d.p.id, ...d.at });
      else if (inside(q) && !d.moved) return tapAt(q.x, q.y);
      else if (inside(q) && tool) return tapAt(q.x, q.y); // 放置以抬手处为准，滑出画板则不放
      render();
    });
    /* 快速甩动后抬手，浏览器会当成惯性滚动，把紧接着的一次点按吞掉。画板和图元栏本来就不滚动，直接拦掉。 */
    for (const el of [board, $('.shapes')]) el.addEventListener('touchmove', e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    const dropDrag = () => { if (drag || pull) { drag = ghost = pull = null; render(); } };
    board.addEventListener('pointercancel', dropDrag);
    board.addEventListener('lostpointercapture', dropDrag);
    board.addEventListener('contextmenu', e => e.preventDefault());
    board.addEventListener('keydown', e => {
      if (locked) return;
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]?.map(n => across ? -n : n);
      if (d && e.shiftKey) { // 细移选中的图元，每次四分之一格
        const p = me(game.view(0)).find(q => q.id === sel); if (!p) { complain('请先点选画里的一件图元'); return e.preventDefault(); }
        run({ type: 'move', id: sel, x: p.x + d[0] / 4, y: p.y + d[1] / 4, fine: true });
      } else if (d) { cursor.x = Math.min(5, Math.max(0, cursor.x + d[0])); cursor.y = Math.min(5, Math.max(0, cursor.y + d[1])); }
      else if (e.key === 'Enter' || e.key === ' ') { if (!e.repeat) tapAt(cursor.x + .5, cursor.y + .5); }
      else if (e.key === 'Delete' || e.key === 'Backspace') { if (sel !== null) command('remove'); }
      else if (/^[rc]$/i.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); return e.key.toLowerCase() === 'r' ? quarter() : copy(); }
      else if (e.key === 'Escape') command('cancel');
      else return;
      e.preventDefault(); render();
    });

    function command(name) {
      if (name === 'cancel') { if (tool) tool = null; else sel = null; warn = ''; }
      else if (name === 'undo') run({ type: 'undo' });
      else if (sel === null) return complain('请先点选画里的一件图元');
      else if (name === 'rotate') run({ type: 'rotate', id: sel });
      else if (name === 'smaller' || name === 'bigger') { const ok = run({ type: 'resize', id: sel, by: name === 'bigger' ? 1 : -1 }).ok; render(); return ok; }
      else if (name === 'remove') run({ type: 'remove', id: sel });
      render();
    }
    let repeat = 0, repeated = false; // 放大、缩小每次半格，按住就连续调
    const stopRepeat = () => { clearTimeout(repeat); repeat = 0; };
    app.querySelectorAll('[data-do]').forEach(b => {
      b.onclick = () => { if (repeated) { repeated = false; return; } command(b.dataset.do); };
      if (!['smaller', 'bigger'].includes(b.dataset.do)) return;
      const again = () => { if (over || locked || sel === null) return stopRepeat(); repeated = true; repeat = command(b.dataset.do) ? setTimeout(again, 110) : 0; };
      b.addEventListener('pointerdown', e => { if (!e.isPrimary || e.button) return; repeated = false; stopRepeat(); repeat = setTimeout(again, 350); });
      for (const t of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(t, () => { stopRepeat(); setTimeout(() => { repeated = false; }, 60); }); // 只挡紧跟着的那次 click
      b.addEventListener('contextmenu', e => e.preventDefault());
    });
    app.querySelectorAll('[data-tool]').forEach(b => {
      b.onclick = () => {
        if (b._pulled) { b._pulled = false; return; }
        const t = b.dataset.tool;
        if (barred(t)) return complain(kitText());
        if (t !== 'move' && !base && me(game.view(0)).length >= v0.cap) return complain(`${v0.cap} 件用满了，删掉一件才能再放`);
        if (t === 'move' && sel === null) return complain('请先点选画里的一件图元');
        tool = tool === t ? null : t; warn = '';
        if (tool && tool !== 'move') sel = null;
        render();
      };
    });

    /* 从工具栏直接把图元拖进画板，松手处就是落点，按四分之一格吸附。 */
    app.querySelectorAll('.shapes [data-tool]').forEach(b => {
      b.addEventListener('pointerdown', e => { b._pulled = false; if (!e.isPrimary || e.button || drag || pull || locked) return; pull = { pid: e.pointerId, shape: b.dataset.tool, sx: e.clientX, sy: e.clientY, moved: false }; b.setPointerCapture(e.pointerId); });
      b.addEventListener('pointermove', e => {
        if (!pull || e.pointerId !== pull.pid) return;
        if (!pull.moved && Math.hypot(e.clientX - pull.sx, e.clientY - pull.sy) > 12) { if (b.getAttribute('aria-disabled') === 'true') { pull = null; b._pulled = true; return complain(barred(b.dataset.tool) ? kitText() : `${v0.cap} 件用满了，删掉一件才能再放`); } pull.moved = true; tool = sel = null; warn = ''; }
        if (!pull.moved) return;
        const q = toGrid(e); ghost = null; if (inside(q)) { const { guides, ...at } = S.align({ shape: pull.shape, size: 2, rot: 0, x: snap(q.x), y: snap(q.y) }, [...me(game.view(0)), ...base || []]); ghost = { shape: pull.shape, ...at }; pull.rails = guides; } render();
      });
      b.addEventListener('pointerup', e => {
        if (!pull || e.pointerId !== pull.pid) return; const { moved } = pull, g = ghost; pull = null; if (!moved) return;
        const box = b.getBoundingClientRect(); // 手指晃了一下又没离开按钮，仍算点按
        if (!g && e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom) { tool = b.dataset.tool; sel = null; }
        ghost = null; b._pulled = true; setTimeout(() => { b._pulled = false; }, 60);
        if (g) { const r = run({ type: 'add', ...g }); if (r.ok) { sel = r.id; render(); return bounce(r.id); } } render();
      });
      for (const t of ['pointercancel', 'lostpointercapture']) b.addEventListener(t, () => { if (pull) dropDrag(); });
      b.addEventListener('contextmenu', e => e.preventDefault());
    });

    /* 省着画：甲乙刚才看了怎么说。画改动以后，话还留着当线索。 */
    let heard = null;
    function renderJury() {
      if (base) { setHTML($('#jury'), golf.jury); if ($('.time').textContent !== golf.tally) $('.time').textContent = golf.tally; return; }
      const v = v0, mine = v.target, line = x => x.still ? `我看还是${esc(golf.from)}` : x.hit ? `是${esc(v.words[mine])}！` : x.word === mine ? `有点像${esc(v.words[mine])}，不敢认` : x.sure ? `这是${esc(v.words[x.word])}吧！` : `像${esc(v.words[x.word])}？拿不准`;
      setHTML($('#jury'), [1, 2].map(s => { const x = heard && heard.find(h => h.seat === s); return `<p class="c${s}">${face(s, x ? x.hit ? 'good' : 'bad' : 'so')}<span><b>${SEAT[s].name}</b>${x ? line(x) : s === 1 ? golf.from ? '改好了叫我' : '画好了叫我' : '我等着看'}</span></p>`; }).join(''));
      const n = `记 ${golf.cost()} ${unit}`; if ($('.time').textContent !== n) $('.time').textContent = n;
    }
    function present() {
      dropDrag(); const r = golf.show(); if (!r.ok) return complain(r.reason); if (r.hit) return;
      heard = r.says; sel = tool = null; Z.play('bad'); complain(`${r.says.some(x => x.hit) ? `${SEAT[r.says.find(x => !x.hit).seat].name}还没认出来` : '没认出来'}，多记 1 ${unit}，已经 ${golf.miss()} 次`);
      say($('#jury').innerText);
    }

    /* 猜词面板：按住一个词半秒直接猜；轻点只是选中，再点下面的按钮才提交。面板打开时画面继续更新。 */
    let guessing = null, pick = null, pressing = 0, openedAt = 0; const quick = !o.guide && !!read(QUICK, '');
    const letGo = () => { clearTimeout(pressing); pressing = 0; sheet.querySelectorAll('.hold').forEach(b => b.classList.remove('hold')); };
    function submitGuess(w) {
      const to = guessing; if (w === null || to === null) return;
      const r = act({ type: 'guess', to, word: w });
      if (over) return;
      if (r.ok) Z.play('guess');
      if (r.ok) say(`已猜${SEAT[to].name}画的是 ${w + 1} ${v0.words[w]}`); else complain(r.reason);
      sheet.close();
    }
    function openSheet(seat) {
      if (locked) return complain('已经收笔，不能再猜');
      guessing = seat; pick = null; openedAt = performance.now();
      const v = game.view(0);
      sheet.innerHTML = `<div class="sheet"><header><h2 id="sheet-title" class="c${seat}">${SEAT[seat].mark} ${SEAT[seat].name}画的是什么？</h2><span class="time"></span><button data-close>返回</button></header>
        <div class="bigbox" style="display:grid"></div>
        <div class="picks">${v.words.map((w, i) => `<button class="pick" data-word="${i}"><i></i><b>${i + 1}</b>${esc(w)}<small></small></button>`).join('')}</div>
        <button class="main" data-submit></button></div>`;
      sheet.querySelector('[data-close]').onclick = () => sheet.close();
      sheet.querySelectorAll('[data-word]').forEach(b => {
        const w = +b.dataset.word; let from = null, held = false;
        b.onclick = () => { if (held) { held = false; return; } if (b.getAttribute('aria-disabled') === 'true') return; if (quick) { if (performance.now() - openedAt > 350 && game.phase === 'play') submitGuess(w); return; } pick = pick === w ? null : w; render(); };
        b.addEventListener('pointerdown', e => {
          held = false; if (!e.isPrimary || e.button || b.getAttribute('aria-disabled') === 'true') return;
          letGo(); from = [e.clientX, e.clientY]; b.classList.add('hold');
          pressing = setTimeout(() => { held = true; letGo(); submitGuess(w); }, PICK_MS);
        });
        b.addEventListener('pointermove', e => { if (pressing && Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 12) letGo(); });
        for (const t of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(t, letGo);
        b.addEventListener('contextmenu', e => e.preventDefault());
      });
      sheet.querySelector('[data-submit]').onclick = () => submitGuess(pick);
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
      const label = early ? '倒数结束后才能猜' : done ? `已猜 ${v.words[v.guesses[guessing]]}，不能更改` : quick ? '点一下词就交，不能更改' : pick === null ? '按住一个词直接猜，或先点选' : `确定猜 ${pick + 1} ${v.words[pick]}`;
      if (sub.textContent !== label) sub.textContent = label;
    }
    sheet.addEventListener('close', () => { letGo(); const s = guessing; guessing = null; pick = null; render(); if (s !== null && !over) $(`.rival[data-seat="${s}"]`).focus({ preventScroll: true }); });
    let downOnBackdrop = false;
    sheet.addEventListener('pointerdown', e => { downOnBackdrop = e.target === sheet; });
    sheet.addEventListener('click', e => { if (e.target === sheet && downOnBackdrop) sheet.close(); });
    app.querySelectorAll('.rival').forEach(b => { b.onclick = () => openSheet(+b.dataset.seat); });

    /* 聚会抢答：按下自己的名字就停表，选好词再接着走。用按下而不是点击，因为画的人手指可能正按着画板。 */
    const buzz = $('#buzz'), buzzing = () => !!buzz && buzz.open;
    let worth = 0;
    function renderBuzzers() {
      const v = party.view(); worth = party.worth(Math.max(0, clock.read()));
      app.querySelectorAll('[data-buzz]').forEach(b => { const out = v.guesses.some(g => g.seat === +b.dataset.buzz); b.setAttribute('aria-disabled', out); setHTML(b.querySelector('small'), out ? '猜错' : `${worth} 分`); });
      app.querySelectorAll('[data-peek]').forEach(e => e.classList.toggle('out', v.guesses.some(g => g.word === +e.dataset.peek)));
    }
    function openBuzz(seat) {
      if (over || buzzing() || pauseBox.open) return;
      sync(); if (over) return;
      const bad = party.barred(seat); if (bad) return complain(bad);
      dropDrag(); stopRepeat(); holdStop(true); if (askBox.open) askBox.close();
      clock.pause(); Z.play('guess');
      const v = party.view(), at = performance.now(); let choice = null;
      buzz.innerHTML = `<div class="sheet"><header><h2 id="buzz-title" class="c${seat}">${marked(seat)}，你猜是什么？</h2></header>
        <p>时间停住了。猜中你${relay ? '、' : '和'}${both(party.drawers)}各得 ${worth} 分，猜错扣 1 分。</p>${picture(v.pieces, o.seat, 'big')}
        <div class="picks">${v.words.map((w, i) => { const out = v.guesses.some(g => g.word === i); return `<button class="pick" data-choice="${i}" aria-pressed="false" aria-disabled="${out}"><b>${i + 1}</b>${esc(w)}<small>${out ? '不是它' : ''}</small></button>`; }).join('')}</div>
        <button class="main" id="answer" disabled>先选一个词</button><button id="unbuzz">按错了，接着画</button></div>`;
      const answer = $('#answer'), early = () => performance.now() - at < 350; // 抢答的手指还没离开，免得顺手点到词
      buzz.querySelectorAll('[data-choice]').forEach(b => { b.onclick = () => {
        if (early() || b.getAttribute('aria-disabled') === 'true') return; const w = +b.dataset.choice; choice = choice === w ? null : w;
        buzz.querySelectorAll('[data-choice]').forEach(x => x.setAttribute('aria-pressed', +x.dataset.choice === choice));
        answer.disabled = choice === null; answer.textContent = choice === null ? '先选一个词' : `确定猜 ${choice + 1} ${v.words[choice]}`;
      }; });
      $('#unbuzz').onclick = () => { if (!early()) buzz.close(); };
      answer.onclick = () => {
        if (choice === null || over) return; const r = party.guess(seat, choice, clock.read()); if (!o.save()) return;
        buzz.close(); if (!r.ok) complain(r.reason);
        else if (!r.hit && game.phase !== 'reveal') { const t = `不是${v.words[choice]}，${people[seat].name}扣 1 分`; Z.play('bad'); say(t); complain(t, true); }
        sync();
      };
      buzz.showModal(); buzz.scrollTop = 0;
    }
    if (party) {
      $('#across').onclick = e => {
        dropDrag(); across = !across; $('.play').classList.toggle('across', across); e.currentTarget.setAttribute('aria-pressed', across);
        const t = across ? '画已转给对面，照样能接着画' : '画已转回来'; say(t); complain(t, true);
      };
      buzz.addEventListener('close', () => { if (!over && !pauseBox.open) clock.resume(); });
      app.querySelectorAll('[data-buzz]').forEach(b => {
        b.addEventListener('pointerdown', e => { if (!e.button) { e.preventDefault(); openBuzz(+b.dataset.buzz); } });
        b.addEventListener('contextmenu', e => e.preventDefault());
        b.onclick = e => { if (!e.detail) openBuzz(+b.dataset.buzz); }; // 键盘和读屏
      });
    }

    /* 收笔：按满 0.7 秒直接生效；短按弹出确认，读屏和按不住的人走这条路；移出即取消。键盘的回车和空格同理。 */
    const askBox = $('#ask');
    /* 收笔前把得失摆出来：还有哪幅没猜，抢先收笔能不能加分、会不会倒扣。 */
    const stakes = () => {
      if (!solo || o.guide) return; const v = game.view(0), left = [1, 2].filter(s => v.guesses[s] === undefined).map(s => SEAT[s].name), first = v.bonus === null || v.bonus === undefined;
      $('#stakes').innerHTML = `<ul class="stakes"><li>你猜了 ${2 - left.length}/2 幅${left.length ? `，还没猜${left.join('和')}的，收笔就放弃了` : ''}</li>${first ? `<li>你是第一个收笔：画有人猜中，<b>+1</b></li><li>${left.length === 2 ? '你一幅都没猜，不会倒扣' : '要是你猜错的次数比甲、乙都多，改为 <b>−1</b>'}</li>` : `<li>${SEAT[v.bonus].name}已经先收笔，你现在收笔不加也不扣</li>`}</ul>`;
    };
    const ask = () => { if (golf) return present(); if (over || locked || askBox.open) return; if (game.phase !== 'play') return complain('还没有开画'); stakes(); askBox.showModal(); };
    $('#ask-no').onclick = () => askBox.close();
    $('#ask-yes').onclick = () => { askBox.close(); end(); };
    let mute = false; // 刚取消或刚按满时，跟着来的 click 不算数
    let holdTimer = 0;
    const holdStart = () => { if (holdTimer || over || golf) return; finish.classList.add('hold'); mute = false; holdTimer = setTimeout(() => { holdTimer = 0; mute = true; end(); }, HOLD_MS); };
    const holdStop = cancel => { if (!holdTimer) return false; clearTimeout(holdTimer); holdTimer = 0; finish.classList.remove('hold'); mute = cancel; return true; };
    finish.addEventListener('pointerdown', e => { if (e.isPrimary && !e.button) { finish.setPointerCapture(e.pointerId); holdStart(); } });
    finish.addEventListener('pointermove', e => { const r = finish.getBoundingClientRect(); if (e.clientX < r.left - 8 || e.clientX > r.right + 8 || e.clientY < r.top - 8 || e.clientY > r.bottom + 8) holdStop(true); });
    finish.addEventListener('pointerup', () => { holdStop(false); setTimeout(() => { mute = false; }, 60); });
    finish.addEventListener('pointercancel', () => holdStop(false));
    finish.addEventListener('click', () => { if (!mute) ask(); });
    finish.addEventListener('contextmenu', e => e.preventDefault());
    finish.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) holdStart(); } });
    finish.addEventListener('keyup', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (holdStop(false) || golf) ask(); } });
    finish.addEventListener('blur', () => holdStop(false));
    /* 切后台：先补算到离开的一刻再停表，回来时遮屏，点继续才走。 */
    const onHide = () => {
      if (!document.hidden || over) return;
      holdStop(false); letGo(); stopRepeat(); dropDrag(); sync();
      if (over) return;
      if (!o.save()) return;
      if (o.hide) return o.hide();
      halt();
    };
    /* 手机横过来时画板放不下：停表，竖回来再点继续。 */
    const flat = matchMedia('(orientation:landscape) and (max-height:449px) and (pointer:coarse)');
    const usual = golf ? [golf.title, golf.rest || '不限时。画到一半退出也不要紧，下次能接着画。'] : ['已暂停', $('#pause-text').textContent]; let words = usual;
    const showPause = () => { const [t, d] = flat.matches ? ['请把手机竖过来', '横着放不下画板，时间已经停住。'] : words; $('#pause-title').textContent = t; $('#pause-text').textContent = d; $('#resume').disabled = flat.matches; };
    const halt = () => { clock.pause(); showPause(); if (!pauseBox.open) pauseBox.showModal(); };
    const onTilt = () => { if (over) return; if (!flat.matches) return showPause(); if (pauseBox.open) return showPause(); holdStop(false); letGo(); stopRepeat(); dropDrag(); sync(); if (!over && o.save()) halt(); };
    flat.addEventListener('change', onTilt);
    pauseBox.addEventListener('close', () => { if (over) return; if (flat.matches) return halt(); words = usual; if (!buzzing()) clock.resume(); if (document.hidden) onHide(); });
    $('#resume').onclick = () => pauseBox.close();
    if (o.guide || o.loose) $('#leave').textContent = o.guide ? '退出练习' : '退出，不留这幅画';
    $('#leave').onclick = () => { if (o.save()) (o.leave || home)(); };
    document.addEventListener('visibilitychange', onHide);

    $('#mute').onclick = e => { Z.set(!Z.on); e.currentTarget.textContent = soundText(); Z.play('guess'); };
    if (golf) $('#skiphole').onclick = () => golf.skip();
    if (golf && golf.reset) $('#undoall').onclick = () => golf.reset();
    $('#quit').onclick = () => { if (o.guide) return home(); dropDrag(); sync(); if (!over && o.save()) halt(); }; // 先停表遮屏，在那里调音效或退出

    function end() {
      if (over) return;
      if (o.guide) { over = true; return o.end(); }
      const r = act({ type: 'finish' }); if (r.ok) Z.play('finish'); if (over) return;
      if (!r.ok) { finish.classList.remove('hold'); complain(r.reason); return sync(); }
      if (game.phase !== 'reveal') {
        locked = true; tool = sel = null; warn = '';
        app.querySelectorAll('.tools').forEach(t => { t.hidden = true; });
        $('#wait').hidden = false; finish.classList.remove('hold'); finish.disabled = true; finish.lastChild.textContent = '已收笔'; finish.setAttribute('aria-label', '已收笔');
        $('#skip').focus({ preventScroll: true }); render();
      }
      sync();
    }
    // 本人已锁定，后面没有可做的决定，直接把裁判推进到截止即可
    $('#skip').onclick = () => { game.advanceTo(v0.limit); sync(); };

    function showTime() {
      if (o.guide) { app.querySelectorAll('.time').forEach(e => { e.textContent = '练习'; e.classList.add('still'); e.removeAttribute('role'); e.removeAttribute('aria-label'); }); return; }
      if (golf) return;
      const t = clock.read(), left = Math.ceil((v0.limit - Math.max(t, 0)) / 1000);
      app.querySelectorAll('.time').forEach(e => { if (e.textContent !== String(left)) e.textContent = left; e.classList.toggle('late', left <= 10); });
      const n = t < 0 ? String(Math.ceil(-t / 1000)) : '';
      if ($('#count').textContent !== n) $('#count').textContent = n;
      if (left <= 10 && !called) { called = true; Z.play('late'); say('还剩 10 秒'); }
      if (party && worth !== party.worth(Math.max(0, t))) renderBuzzers();
    }
    function sync() {
      if (over) return;
      game.advanceTo(clock.read());
      if (game.phase === 'reveal') { over = true; if (o.save()) o.end(); return; }
      if (clock.read() - savedAt >= 1000) { savedAt = clock.read(); if (!o.save()) return; } // 刷新后时间不倒退
      if (game.seq !== drawn) render();
      showTime();
    }
    const timer = setInterval(sync, TICK);
    stopRound = () => { over = true; clearInterval(timer); clearTimeout(holdTimer); clearTimeout(warnTimer); clearTimeout(pressing); stopRepeat(); flat.removeEventListener('change', onTilt); document.removeEventListener('visibilitychange', onHide); };
    if (o.paused) { words = Array.isArray(o.paused) ? o.paused : [`接着玩第 ${roundNo + 1} ${party ? '幅' : '轮'}`, '画和时间都停在上次离开的时候。']; halt(); }
    render(); sync(); onHide(); onTilt();
  }

  /* 流水的文字说明。self 为该席，v 为揭晓后的视图。 */
  function reason(it, self, v) {
    const whose = self === 0 ? '你' : SEAT[self].name, to = it.to === undefined ? '' : SEAT[it.to].name;
    if (it.kind === 'none') return `没有猜${to}`;
    if (it.kind === 'hit') return `${secs(it.t)} 秒猜中${to}，第 ${it.rank} 个`;
    if (it.kind === 'miss') return `${secs(it.t)} 秒猜${to}，猜成 ${it.word + 1} ${esc(v.words[it.word])}`;
    if (it.kind === 'left') return ['没人猜中' + whose + '的画', '只有一人猜中' + whose + '的画', '两人都猜中' + whose + '的画'][it.caught];
    return `${secs(it.t)} 秒最先收笔` + { paid: '', unseen: '，但画没人猜中', worst: '，但猜错比别人都多，奖励改为扣分' }[it.why];
  }
  const pct = x => (Math.floor(x * 1000 + 1e-6) / 10).toFixed(1) + '%'; // 只舍不入，免得没到门槛却显示成到了
  /* 机器猜词的依据：当时看到的画、两个最像的词、是否够门槛，以及机器认识的画法。 */
  function explain(v, seat) {
    const box = document.getElementById('why'), whose = seat ? SEAT[seat].name : '你', answer = v.answers[seat], ps = v.boards[seat].pieces;
    const word = w => `${w + 1} ${esc(v.words[w])}`;
    const cards = [1, 2].filter(s => s !== seat).map(s => {
      const g = v.reasons.find(r => r.seat === s && r.to === seat), st = v.styles.find(t => t.seat === s), head = `<h3 class="c${s}">${SEAT[s].mark} ${SEAT[s].name}`;
      if (!g) return `<article class="because">${head}没有猜</h3><p>${ps.length ? '收盘前没等到能猜的时机。' : '画板是空的，没有可看的图元。'}</p></article>`;
      const { top, next, sure, pieces } = g.why, ahead = top.score - (next ? next.score : 0), ok = (x, y) => x >= y - 1e-9 ? '够了' : '不够', need = `要有 ${pct(st.min)} 像，${ok(top.score, st.min)}；要领先 ${pct(st.lead)}，实际 ${pct(ahead)}，${ok(ahead, st.lead)}`;
      return `<article class="because">${head}猜 ${word(g.word)}，${g.word === answer ? '猜中' : '猜错'}</h3>
        <div class="seen">${picture(pieces, seat)}<div><p>${secs(g.t)} 秒出手，${v.lag && g.t < v.limit * (1 - A.LATE_SHARE) ? `看的是 ${v.lag / 1000} 秒前的画，` : ''}看到 ${pieces.length} 件图元</p><p><b>${esc(v.words[top.word])} ${pct(top.score)}</b>${next ? `，其次${esc(v.words[next.word])} ${pct(next.score)}` : ''}</p><p>和${esc(v.words[top.word])}对得上 ${top.pairs} 件${top.missing ? `，还缺 ${top.missing} 件` : ''}${top.extra ? `，多出 ${top.extra} 件` : ''}</p></div></div>
        <p class="note">${v.head && !v.lag ? `让时到 ${v.head / 1000} 秒为止。` : ''}${SEAT[s].name}的门槛：${need}。${sure ? '' : `没全够，但已是最后 ${v.limit / 45000 * 6} 秒，就猜最像的。`}</p></article>`;
    }).join('');
    const end = ps.length ? A.rank(v.groupName, ps, A.both(v.taught, v.looks)) : null, own = end && end.find(r => r.word === answer);
    const verdict = !end ? '' : end[0].word === answer ? `画到最后，它最像${esc(v.words[answer])}，${pct(own.score)}。` : `画到最后，它像${esc(v.words[end[0].word])} ${pct(end[0].score)}，像${esc(v.words[answer])} ${pct(own.score)}。`;
    const all = W.find(v.groupName).words[answer].protos, able = v.kit ? all.filter(p => p.every(q => v.kit.includes(q[0]))) : all, fit = p => !v.kit || p.every(q => v.kit.includes(q.shape)), taught = v.taught ? v.taught[answer] : [], brief = v.looks ? v.looks[answer].filter(fit) : [];
    const protos = [...able.map(A.toPieces), ...brief, ...taught]; // 限定图元的局，只列当时拼得出的画法
    box.innerHTML = `<div class="sheet"><header><h2 id="why-title">机器怎么看${whose}的画</h2><button data-close>返回</button></header>${cards}
      <h3>${v.kit ? `只用${S.kitName(v.kit)}，` : ''}机器认识的${esc(v.words[answer])}</h3><p>${verdict}机器把画挪到下面的画法上，逐件比形状、位置、大小和角度。整幅偏一点、左右反过来都不要紧，多画的细节只轻扣，缺了主体才重扣。${brief.length ? '标着“简笔”的件数少，乙一直会拿来比；甲性子急，平时只用来核对，最后几秒才靠它猜。' : ''}</p>
      <div class="looks">${protos.map((p, i) => `<figure class="look"><svg class="proto" viewBox="-.15 -.15 6.3 6.3" role="img" aria-label="第 ${i + 1} 种画法，${describe(p)}">${inks(p)}</svg>${i < able.length ? '' : `<figcaption>${i < able.length + brief.length ? '简笔' : '你教的'}</figcaption>`}</figure>`).join('')}</div></div>`;
    box.querySelector('[data-close]').onclick = () => box.close();
    box.onclick = e => { if (e.target === box) box.close(); };
    box.showModal(); box.scrollTop = 0;
  }
  /* 甲和乙的脸，用同样的图元拼：甲是尖脑袋、眼睛瞪得圆，乙是方脑袋、眉眼平。 */
  function face(seat, mood) {
    const p = (shape, x, y, size, rot = 0) => ({ shape, x, y, size, rot }), eager = seat === 1;
    const eyes = eager ? [p('circle', 2.3, 3.6, .7), p('circle', 3.7, 3.6, .7)] : [p('line', 2, 2.6, .9), p('line', 4, 2.6, .9)];
    const y = eager ? 4.5 : 3.8, mouth = mood === 'good' ? p('arc', 3, y, 1.3, 180) : mood === 'bad' ? p('arc', 3, y, 1.3) : p('line', 3, y, 1.2);
    return `<svg class="face ${mood}" viewBox="0 .2 6 5.8" aria-hidden="true">${inks([eager ? p('tri', 3, 3.2, 5.6) : { ...p('rect', 3, 3.2, 5.2) }, ...eyes, mouth])}</svg>`;
  }
  /* 这一轮你为什么得这些分，说成一句话。 */
  function gist(v) {
    const items = v.score.seats[0].items, got = items.filter(i => i.kind === 'hit').reduce((n, i) => n + i.delta, 0), left = items.find(i => i.kind === 'left'), bonus = items.find(i => i.kind === 'bonus');
    const who = [1, 2].filter(s => v.score.seats[s].items.some(i => i.kind === 'hit' && i.to === 0)).map(s => SEAT[s].name);
    return [got ? `猜别人得 ${got} 分` : '没有猜中别人的画', [`没人猜中你的画，扣 ${-left.delta} 分`, `只有${who[0]}猜中你的画，扣 ${-left.delta} 分`, '甲和乙都猜中你的画，不扣分'][left.caught],
      bonus && { paid: '你最先收笔，加 1 分', unseen: '你最先收笔，但画没人猜中，没有奖励', worst: '你最先收笔，但猜错比别人都多，奖励变成扣 1 分' }[bonus.why]].filter(Boolean).join('；') + '。';
  }
  /* 某幅画被别人猜成了什么。 */
  const verdicts = (v, s) => [0, 1, 2].filter(q => q !== s).map(q => {
    const it = v.score.seats[q].items.find(i => i.to === s);
    return `<li class="${it.kind}"><b class="c${q}">${SEAT[q].mark} ${SEAT[q].name}</b> ${it.kind === 'hit' ? `✓ 猜中 ${signed(it.delta)}` : it.kind === 'miss' ? `✗ 猜成${esc(v.words[it.word])}` : '没有猜'}</li>`;
  }).join('');
  /* 有机器没认出你的画时，可以教它。教的是这一幅的样子，下一局起才用。 */
  const missedMe = v => v.boards[0].pieces.length > 0 && [1, 2].some(s => !v.score.seats[s].items.some(i => i.kind === 'hit' && i.to === 0));
  function wireTeach(v) {
    const b = document.getElementById('teach'); if (!b) return;
    b.onclick = guarded(() => {
      const list = book(), c = T.check(list, v), word = v.words[v.answers[0]], note = document.getElementById('taught');
      if (c.ok) write(BOOK, JSON.stringify(T.add(list, v)));
      const kept = c.ok && book().length > 0 && T.check(book(), v).why === 'known';
      note.textContent = c.ok ? kept ? `记住了。从下一局起，甲和乙都认得你这样画${word}。每日一题和应战时不用。` : '浏览器没有开放存储，记不下来。'
        : { few: `至少要 ${M.LEARN_MIN} 件图元，太简单的画容易和别的词混在一起。`, known: `这样画${word}，机器本来就认得。多半是它出手时你还没画完，下次把主体画早一点。`, alike: `这幅画和机器认识的${v.words[c.other]}有 ${pct(c.score || 0)} 像，教了反而会认错。加一两件${word}才有的特征吧。` }[c.why];
      note.hidden = false; b.hidden = true; if (kept) Z.play('good'); say(note.textContent);
    });
  }
  function reveal(game) { logDay(); Z.play(game.view(0).score.seats[0].total > 0 ? 'good' : 'bad'); result(game, false, collect()); if (game.view(0).score.seats[0].total > 0) burst(); }
  function result(game, back, news = '') {
    const v = game.view(0), total = s => v.score.seats[s].total;
    const hits = v.score.seats.flatMap(s => s.items).filter(i => i.kind === 'hit'), tied = hits.some((a, i) => hits.some((b, j) => i < j && a.to === b.to && a.t === b.t));
    page(`<section class="page"><p class="note">${roundName()}</p><h2 tabindex="-1">${v.timeUp ? '时间到' : '都收笔了'}，你这轮 ${signed(total(0))} 分</h2><p id="gist">${gist(v)}</p>
      <div class="talk">${H.talk(v).map(t => `<p class="c${t.seat}">${face(t.seat, t.mood)}<span><b>${SEAT[t.seat].name}：</b>${esc(t.text)}</span></p>`).join('')}</div>${news}
      <div class="results">${[0, 1, 2].map(s => `<article class="result c${s}">${picture(v.boards[s].pieces, s)}<div>${SEAT[s].mark} ${SEAT[s].name}画的是<strong>${v.answers[s] + 1} ${esc(v.words[v.answers[s]])}</strong></div><b class="total" aria-label="合计 ${signed(total(s))} 分">${signed(total(s))}</b>
        <ul class="verdicts">${verdicts(v, s)}</ul>
        <div class="three"><button data-ledger="${s}" aria-expanded="false" aria-controls="ledger-${s}">得分明细</button><button data-why="${s}">机器怎么看</button>${filmKey(s)}</div>
        ${s === 0 && missedMe(v) ? '<button id="teach" class="wide">教机器认我的画法</button><p id="taught" class="wide note" hidden></p>' : ''}${s === 0 && !match.daily && v.boards[0].pieces.length ? '<button id="riddle" class="wide">把这幅画发给朋友猜</button><input id="riddle-link" class="wide" type="text" readonly hidden aria-label="画谜链接，长按可复制">' : ''}<ul class="ledger" id="ledger-${s}" hidden>${v.score.seats[s].items.map(i => `<li><span>${reason(i, s, v)}</span><b>${signed(i.delta)}</b></li>`).join('')}</ul></article>`).join('')}</div>
      ${tied ? `<p class="note">有人在同一时刻猜中，本轮按${v.order.map(s => SEAT[s].name).join('、')}的顺序分先后。</p>` : ''}
      ${lineup(v, v.answers)}${compare(roundNo)}${footer(back)}</section><dialog id="why" aria-labelledby="why-title"></dialog>`);
    app.querySelectorAll('[data-why]').forEach(b => { b.onclick = guarded(() => explain(v, +b.dataset.why)); });
    app.querySelectorAll('[data-ledger]').forEach(b => { b.onclick = guarded(() => { const l = document.getElementById('ledger-' + b.dataset.ledger); l.hidden = !l.hidden; b.setAttribute('aria-expanded', !l.hidden); }); });
    wireFooter(back); wireFilms(() => current); wireTeach(v);
    const send = document.getElementById('riddle'); if (send) send.onclick = guarded(() => copyOut(riddleText([{ group: game.groupIndex, word: v.answers[0], pieces: v.boards[0].pieces }]), send, document.getElementById('riddle-link')));
  }

  /* 存一份在本机，之后没有网络也能打开。直接打开文件时用不了，不影响玩。 */
  if ('serviceWorker' in navigator && /^http/.test(location.protocol)) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));

  home();
})();
