// 运行：node tests/ui.test.mjs   需要本机 Chrome（可用 CHROME=路径 指定）。截图写入系统临时目录。
// 默认同时开几个浏览器分着跑；JOBS=1 改为一个接一个，ONLY=关键字 只跑部分用例。
import { fork, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, mkdtemp, rm, mkdir } from 'node:fs/promises';
import { mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert';
import { createRequire } from 'node:module';
const need = createRequire(import.meta.url), G = need('../js/game.js'), M = need('../js/match.js'), A = need('../js/ai.js'), W = need('../js/words.js');

/* 分着跑：各进程按顺序往下走，用建目录抢占用例，谁先建成归谁，所以快的会自动多做。 */
const JOBS = +process.env.JOBS || Math.max(1, Math.min(4, availableParallelism() >> 1));
if (JOBS > 1 && !process.env.ONLY && !process.env.QUHUA_CLAIMS) {
  const dir = await mkdtemp(path.join(tmpdir(), 'quhua-claims-')), t0 = Date.now();
  const runs = await Promise.all(Array.from({ length: JOBS }, () => new Promise(done => { let passed = 0; const c = fork(import.meta.filename, { env: { ...process.env, QUHUA_CLAIMS: dir } }); c.on('message', m => { passed = m.passed; }); c.on('exit', code => done({ code, passed })); })));
  await rm(dir, { recursive: true, force: true }); const bad = runs.filter(r => r.code !== 0).length, n = runs.reduce((a, r) => a + r.passed, 0);
  console.log(`\n${bad ? `有 ${bad} 个进程没跑完，它们后面的用例可能没有执行；` : ''}${n} 项通过，另有每个进程各查一次控制台与请求。${JOBS} 个浏览器，共 ${((Date.now() - t0) / 1000).toFixed(0)} 秒`);
  process.exit(bad ? 1 : 0);
}

const ROOT = path.resolve(import.meta.dirname, '..'), SUB = '/sub/quhua/';
const SHOTS = path.join(tmpdir(), 'quhua-shots'); await mkdir(SHOTS, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
let down = false; // 装作整个网断了：连后台脚本也连不上
const server = createServer(async (q, r) => {
  if (down) return q.socket.destroy();
  const p = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  try {
    if (!p.startsWith(SUB)) throw 0;
    const f = path.join(ROOT, p.slice(SUB.length) || 'index.html');
    const data = await readFile(f); r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(data);
  } catch { r.writeHead(404); r.end(); }
}).listen(0, '127.0.0.1');
await new Promise(r => server.once('listening', r));
const BASE = `http://127.0.0.1:${server.address().port}${SUB}`;

const prof = await mkdtemp(path.join(tmpdir(), 'quhua-'));
const chrome = spawn(process.env.CHROME || 'google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--remote-debugging-port=0', '--user-data-dir=' + prof, 'about:blank']);
const wsUrl = await new Promise((ok, bad) => { let s = ''; chrome.stderr.on('data', d => { s += d; const m = s.match(/ws:\/\/\S+/); if (m) ok(m[0]); }); chrome.on('exit', () => bad(new Error(s))); });
const ws = new WebSocket(wsUrl); await new Promise(r => ws.onopen = r);
let n = 0; const wait = new Map(), errors = [], requests = [];
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id) { const w = wait.get(m.id); if (!w) return; wait.delete(m.id); m.error ? w[1](new Error(m.error.message)) : w[0](m.result); }
  else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push(m.params.entry.text);
  else if (m.method === 'Network.requestWillBeSent') requests.push(m.params.request.url);
};
let session;
let gone = ''; chrome.on('exit', (code, sig) => { gone = `（退出码 ${code}，信号 ${sig}）`; });
const lost = () => new Error('浏览器已退出' + gone + '，测试中断，不是用例失败');
ws.onclose = async () => { await new Promise(r => setTimeout(r, 200)); for (const [, bad] of wait.values()) bad(lost()); wait.clear(); };
const cdp = (method, params = {}) => new Promise((a, b) => { if (ws.readyState !== 1) return b(lost()); const id = ++n, late = setTimeout(() => { wait.delete(id); b(new Error(`浏览器 60 秒没有回应 ${method}，可能是它自己停住了`)); }, 60000), end = f => x => { clearTimeout(late); f(x); }; wait.set(id, [end(a), end(b)]); ws.send(JSON.stringify({ id, method, params, sessionId: session })); });
const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' });
session = (await cdp('Target.attachToTarget', { targetId, flatten: true })).sessionId;
for (const d of ['Page', 'Runtime', 'Log', 'Network']) await cdp(d + '.enable');
await cdp('Emulation.setTouchEmulationEnabled', { enabled: true });
// 测试用：可把页面的单调时钟往前拨。每步半秒，给卡顿留余量；仍超过 1 秒时与逻辑钟一样只计 1 秒。
await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `{const p=performance.now.bind(performance);window.__skew=0;window.__fix=null;performance.now=()=>window.__fix??p()+window.__skew}` });

const sleep = ms => new Promise(r => setTimeout(r, ms));
const js = async x => { const r = await cdp('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description + '\n' + x); return r.result.value; };
const touch = (type, x, y) => cdp('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y }] });
const tapXY = async (x, y) => { await touch('touchStart', x, y); await touch('touchEnd'); await sleep(40); };
const mid = s => js(`(()=>{const e=document.querySelector(${JSON.stringify(s)});if(e.closest('#extra[hidden]'))document.querySelector('#more').click();e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
const tap = async s => tapXY(...await mid(s));
const cell = (x, y) => js(`(()=>{const r=document.querySelector('#board').getBoundingClientRect(),k=r.width/6.2;return [r.x+(${x}+.1)*k,r.y+(${y}+.1)*k]})()`);
const tapCell = async (x, y) => tapXY(...await cell(x, y));
const count = () => js(`document.querySelectorAll('#ink path').length`);
const d0 = () => js(`document.querySelector('#ink').innerHTML`);
const hold = async (s, ms) => { await touch('touchStart', ...await mid(s)); await sleep(ms); await touch('touchEnd'); await sleep(60); };
const skip = ms => js(`(async()=>{let left=${ms};while(left>0&&document.querySelector('#board')){const t=performance.now();__skew+=Math.max(0,Math.min(left,500)-115);await new Promise(r=>setTimeout(r,115));left-=Math.min(performance.now()-t,1000)}})()`);
const draw = async () => { await tap('#draw'); await skip(3000); };
const time = () => js(`+document.querySelector('.time').textContent`);
const setHidden = v => js(`Object.defineProperty(document,'hidden',{configurable:true,value:${v}});document.dispatchEvent(new Event('visibilitychange'))`);
const toResult = async () => { await hold('#finish', 850); assert.match(await js(`document.querySelector('#wait').innerText`), /已收笔/); await tap('#skip'); await sleep(550); };
const shot = async name => writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'));
const text = () => js(`document.querySelector('#app').innerText`);
const open = async (q, keep) => { if (!/head=/.test(q)) q += (q.includes('?') ? '&' : '?') + 'head=0'; const wipe = keep ? null : (await cdp('Page.addScriptToEvaluateOnNewDocument', { source: 'try{localStorage.clear()}catch{}' })).identifier; try { await cdp('Page.navigate', { url: BASE + q }); for (let i = 0; i < 100; i++) { await sleep(30); if (await js(`location.href.includes('/sub/')&&document.readyState==='complete'&&!!document.querySelector('#go')`)) return; } throw new Error('页面未加载'); } finally { if (wipe) await cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier: wipe }); } };
const layout = async (label, scroll) => {
  const r = await js(`(()=>{const W=innerWidth,H=innerHeight,root=document.querySelector('dialog[open]')||document.querySelector('#app');
    const bad=[...root.querySelectorAll('button')].filter(b=>b.offsetParent&&!(b.closest('dialog')&&root.id==='app')).map(b=>{const r=b.getBoundingClientRect();return {t:b.innerText||b.id,w:r.width,h:r.height,out:r.left<-.5||r.right>W+.5||(!${!!scroll}&&(r.top<-.5||r.bottom>H+.5)),over:b.scrollWidth>b.clientWidth+1}}).filter(b=>b.w<44||b.h<44||b.out||b.over);
    return {bad,wide:document.documentElement.scrollWidth>W,tall:document.documentElement.scrollHeight>H}})()`);
  assert.deepEqual(r, { bad: [], wide: false, tall: false }, label);
};
/* 双人打一轮。shots 有值时顺便检查布局并截图。返回猜中次数。 */
const WORDS = `QH.words.GROUPS.flatMap(g=>g.words.map(w=>w.name))`;
const sealed = async label => { assert.equal(await js(`!!document.querySelector('#take')`), true, label + '：应在交接页'); assert.equal(await js(`(()=>{const h=document.querySelector('#app').innerHTML;return ${WORDS}.some(w=>h.includes(w))||!!document.querySelector('#app svg')})()`), false, label + '：交接页不应留有词或画'); };
const goDuo = async () => { await tap('[name=mode][value=duo]'); await tap('#go'); };
async function duoRound(k, shots) {
  const look = async n => { if (shots) { await layout(n, n !== '录制'); await shot(shots + n); } };
  if (k === 0) await goDuo();
  const first = k % 2, own = [];
  for (const seat of [first, 1 - first]) {
    await sealed('画前'); assert.match(await text(), seat ? /请交给\s*▲ 玩家二/ : /请交给\s*● 玩家一/); await look('交接'); await sleep(520); await tap('#take');
    own[seat] = await js(`[...document.querySelectorAll('.word')].findIndex(e=>e.classList.contains('mine'))`); await look('看词'); await draw();
    for (const [s, x, y] of [['rect', 2.5, 4.5], ['circle', 2.5, 1.5]]) { await tap(`[data-tool=${s}]`); await tapCell(x, y); } await tap('[data-do=rotate]'); await look('录制'); await hold('#finish', 850);
  }
  assert.match(await text(), first ? /玩家一，猜猜玩家二画的/ : /玩家二，猜猜玩家一画的/); let n = 0;
  for (const seat of [1 - first, first]) {
    if (seat === first) { await sealed('猜前'); await sleep(520); await tap('#take'); }
    assert.match(await js(`document.querySelector('#step').textContent`), /第 0 步，共 2 步/); await sleep(850); assert.match(await js(`document.querySelector('#step').textContent`), /第 1 步/); await tap('#replay'); assert.equal(await js(`document.querySelectorAll('#film path').length`), 2);
    await tap(`[data-word="${own[seat]}"]`); assert.equal(await js(`document.querySelector('#submit').disabled`), true); const right = k % 2 === 0 || seat === 0, w = right ? own[1 - seat] : [0, 1, 2].find(i => !own.includes(i)); n += right;
    await tap(`[data-word="${w}"]`); await look('回放'); await sleep(300); await tap('#submit');
  }
  assert.match(await text(), new RegExp(`这一轮猜中 ${n}/2`)); await look('揭晓'); await sleep(520); return n;
}
// 只跑部分用例：ONLY=关键字 node tests/ui.test.mjs（后几项彼此独立，可单独跑）
const ONLY = process.env.ONLY && new RegExp(process.env.ONLY), CLAIMS = process.env.QUHUA_CLAIMS, LAST = '控制台无错误';
/* 接着上一项的页面往下做的用例，要和上一项归同一个进程。同一视口的头几项也是连着的。 */
const FOLLOWS = { 时间到自动揭晓: '切后台十秒', 断网后仍能换题: '两个标签页' }, claimed = new Map();
const unitOf = name => name.match(/^\d+×\d+(?= )/)?.[0] || FOLLOWS[name.slice(0, 7)] || FOLLOWS[name.slice(0, 6)] || name.split('：')[0] + (/^(战绩图|作画过程|界面案例)/.test(name) ? name : '');
const mine = unit => { if (!CLAIMS) return true; if (!claimed.has(unit)) { let got = true; try { mkdirSync(path.join(CLAIMS, Buffer.from(unit).toString('hex').slice(0, 200))); } catch { got = false; } claimed.set(unit, got); } return claimed.get(unit); };
let passed = 0, unit0 = null; const step = async (name, f) => {
  const unit = unitOf(name); if (ONLY && !ONLY.test(name) || !name.startsWith(LAST) && !mine(unit)) return;
  if (unit !== unit0 && !/^\d+×/.test(name) && !name.startsWith(LAST)) await cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 568, deviceScaleFactor: 2, mobile: true }); // 每项都从小屏开始，与先后无关
  unit0 = unit; const t0 = Date.now(); try { await f(); passed++; console.log('✓', name, ((Date.now() - t0) / 1000).toFixed(1) + 's'); } catch (e) { await shot('失败-' + name.slice(0, 12).replace(/\W+/g, m => m.replace(/[\\/ ]/g, ''))).catch(() => {}); console.error('✗', name); throw e; } };

try {
  for (const [w, h] of [[320, 568], [390, 844], [430, 932]]) {
    const at = `${w}×${h} `; if (!mine(`${w}×${h}`)) continue;
    await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
    await open('?seed=7&group=0');
    await step(at + '开始页、看题页布局', async () => {
      await layout('首页', true); await shot(`${w}-1首页`); await tap('#go'); await layout('看题', true); await shot(`${w}-2看题`); await tap('#draw'); await layout('倒数'); assert.ok(await js(`+document.querySelector('#count').textContent`) >= 2); await shot(`${w}-2b倒数`); await tap('[data-tool=circle]'); await tapCell(2.5, 2.5); assert.equal(await count(), 0, '倒数中不落笔'); await tap('[data-do=cancel]'); await skip(3000); assert.equal(await js(`document.querySelector('#count').textContent`), ''); await layout('作画');
      assert.ok(await js(`document.querySelector('#board').getBoundingClientRect().width/6.2`) >= 44, '格子不足 44px');
    });
    await step(at + '工具一次一件；再点工具、滑出画板都能取消', async () => {
      await tapCell(2.5, 2.5); assert.equal(await count(), 0, '未选工具不应落笔');
      await tap('[data-tool=circle]'); await tap('[data-tool=circle]'); await tapCell(2.5, 2.5); assert.equal(await count(), 0, '工具已取消');
      await tap('[data-tool=rect]'); await touch('touchStart', ...await cell(3, 1)); await touch('touchMove', ...(await cell(3, -1.5))); await touch('touchEnd'); await sleep(40); assert.equal(await count(), 0, '滑出不放');
      await tapCell(2.5, 4.5); assert.equal(await count(), 1); await tapCell(5.5, .5); assert.equal(await count(), 1, '放完工具自动收起');
    });
    await step(at + '选中、旋转、缩放、移动、拖动、撤销、删除', async () => {
      await tapCell(2.5, 4.5); const a = await d0();
      await tap('[data-do=rotate]'); const b = await d0(); assert.notEqual(a, b);
      await tap('[data-do=bigger]'); assert.notEqual(await d0(), b); await tap('[data-do=undo]'); assert.equal(await d0(), b);
      await tap('[data-do=smaller]'); await tap('[data-do=undo]'); await tap('[data-tool=move]'); await tapCell(4.5, 1.5); const c = await d0(); assert.notEqual(c, b);
      await touch('touchStart', ...await cell(4.5, 1.5)); await touch('touchMove', ...await cell(3, 3)); await touch('touchEnd'); await sleep(40); const d = await d0(); assert.notEqual(d, c);
      await touch('touchStart', ...await cell(3, 3)); await touch('touchMove', ...await cell(2, 2)); await touch('touchCancel'); await sleep(40); assert.equal(await d0(), d, '系统取消手势应复原');
      await tap('[data-do=remove]'); assert.equal(await count(), 0); await tap('[data-do=undo]'); assert.equal(await count(), 1);
    });
    await step(at + '猜词面板：两步提交、取消、禁用项，画面持续更新', async () => {
      await tap('.rival[data-seat="1"]'); await layout('猜词面板');
      const k = await js(`document.querySelectorAll('.big path').length`); const t0 = await js(`+document.querySelector('.sheet .time').textContent`); await skip(4300); assert.ok(await js(`+document.querySelector('.sheet .time').textContent`) <= t0 - 4, '面板里仍走表');
      assert.ok(await js(`document.querySelectorAll('.big path').length`) > k, '面板打开时应继续进笔'); await shot(`${w}-3猜词`);
      const own = await js(`[...document.querySelectorAll('.pick')].findIndex(b=>b.innerText.includes('你在画'))`);
      await tap(`[data-word="${own}"]`); assert.equal(await js(`document.querySelector('[data-submit]').disabled`), true);
      const [p, q] = [0, 1, 2, 3, 4, 5].filter(i => i !== own);
      await tap(`[data-word="${p}"]`); await tap('[data-close]'); assert.match(await js(`document.querySelector('.rival[data-seat="1"]').innerText`), /点开猜/, '返回不应提交');
      await tap('.rival[data-seat="1"]'); await tap(`[data-word="${p}"]`); await tap('[data-submit]');
      assert.match(await js(`document.querySelector('.rival[data-seat="1"]').innerText`), new RegExp('已猜\\s*' + await js(`QH.words.GROUPS[0].words[${p}].name`)));
      await tap('.rival[data-seat="2"]'); assert.equal(await js(`document.querySelector('[data-word="${p}"]').getAttribute('aria-disabled')`), 'true');
      await tapXY(w / 2, 5); assert.equal(await js(`!!document.querySelector('dialog[open]')`), false, '点遮罩可关闭');
      await tap('.rival[data-seat="2"]'); await tap(`[data-word="${q}"]`); await tap('[data-submit]');
    });
    await step(at + '机器画作的可读文本不泄题', async () => {
      const t = await js(`[...document.querySelectorAll('.rival')].map(b=>{const c=b.cloneNode(true);c.querySelector('.my').remove();return c.outerHTML}).join('')`);
      for (const word of ['房子', '大树', '太阳', '雪人', '汽车', '风筝']) assert.ok(!t.includes(word));
    });
    await step(at + '件数上限提示、短按不收笔、长按揭晓', async () => {
      for (const [i, s] of ['tri', 'circle', 'line', 'arc', 'rect', 'circle', 'line'].entries()) { await tap(`[data-tool=${s}]`); await tapCell(.5 + i % 6, i < 6 ? .5 : 5.5); }
      assert.equal(await count(), 8); await tap('[data-tool=arc]'); await tapCell(2.5, 2.5); assert.equal(await count(), 8);
      assert.match(await js(`document.querySelector('#hint').textContent`), /8 件用满了/); assert.equal(await js(`document.querySelector('#used').textContent`), '8/8'); await layout('满画'); await shot(`${w}-4作画`);
      await hold('#finish', 250); assert.equal(await js(`document.querySelector('#ask').open`), true, '短按先询问'); await layout('收笔确认'); await shot(`${w}-4c收笔确认`); await tap('#ask-no'); assert.equal(await js(`!!document.querySelector('#board')&&!document.querySelector('dialog[open]')&&!document.querySelector('#finish').disabled`), true);
      { const [fx, fy] = await mid('#finish'); await touch('touchStart', fx, fy); await touch('touchMove', fx, fy + 120); await sleep(800); await touch('touchEnd'); await sleep(80); assert.equal(await js(`!document.querySelector('dialog[open]')&&!document.querySelector('#finish').disabled`), true, '移出即取消，不询问也不收笔'); }
      await hold('#finish', 850); assert.equal(await js(`document.querySelector('#finish').disabled`), true); await layout('收笔后等待'); await shot(`${w}-4b等待`);
      const before = await d0(); await tapCell(2.5, 2.5); await tap('.rival[data-seat="1"]'); assert.equal(await d0(), before); assert.equal(await js(`!!document.querySelector('dialog[open]')`), false, '收笔后不能再猜');
      await tap('#skip'); await sleep(550); assert.match(await text(), /甲画的是/); await layout('揭晓', true); await shot(`${w}-5揭晓`); assert.equal(await js(`document.querySelectorAll('.verdicts li').length`), 6); assert.match(await js(`document.querySelector('#gist').textContent`), /(没人|只有.|甲和乙都)猜中你的画/); await tap('[data-ledger="0"]'); assert.equal(await js(`document.querySelector('#ledger-0').offsetHeight>0`), true); await layout('明细', true); await shot(`${w}-5b明细`);
      const cards = await js(`[...document.querySelectorAll('.result')].map(c=>({t:c.querySelector('.total').textContent,i:[...c.querySelectorAll('.ledger b')].map(b=>b.textContent)}))`), num = x => +x.replace('−', '-');
      assert.equal(cards.length, 3); for (const c of cards) assert.equal(num(c.t), c.i.reduce((n, x) => n + num(x), 0), '界面总分等于流水之和');
    });
    await step(at + '机器依据面板：两台机器的说法、画法对照，可关闭', async () => {
      for (const s of [0, 1]) {
        await tap(`[data-why="${s}"]`); const t = await js(`document.querySelector('#why').innerText`);
        assert.match(t, s ? /机器怎么看甲的画/ : /机器怎么看你的画/); assert.match(t, /乙.*猜/); assert.equal(await js(`document.querySelectorAll('#why .because').length`), s ? 1 : 2); assert.ok(await js(`document.querySelectorAll('#why .proto').length`) >= 3);
        await layout('依据', true); if (!s) await shot(`${w}-6依据`); await tap('#why [data-close]'); assert.equal(await js(`!!document.querySelector('dialog[open]')`), false);
      }
    });
    await step(at + '下一轮、退出续玩、放弃要点两次', async () => { await tap('#next'); assert.match(await text(), /第 2 轮/); await draw(); assert.equal(await count(), 0); await tap('[data-tool=arc]'); await tapCell(2.5, 2.5); await tap('#quit'); assert.match(await js(`document.querySelector('#pause').innerText`), /已暂停/); await tap('#leave'); assert.match(await text(), /继续单人局第 2 轮/); await layout('有存档的首页', true); await shot(`${w}-1b首页续玩`);
      await tap('#go'); assert.match(await text(), /再点一次，放弃单人局第 2 轮/); await tap('#resume-match'); assert.match(await js(`document.querySelector('#pause').innerText`), /接着玩第 2 轮/); await tap('#resume'); assert.equal(await count(), 1); });
    await step(at + '双人：交接页不留词和画，录制、回放、揭晓布局', async () => { await open('?seed=5&group=2'); await duoRound(0, `${w}-9双人`); });
  }
  await step('误判可解释：热气球只画了弧顶和横线，甲猜成帐篷并说明', async () => {
    await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    const trip = W.GROUPS.findIndex(g => g.id === 'trip'); let seed = 0; for (;; seed++) { const m = M.create({ mode: 'solo', seed, first: trip }); if (M.open(m, 0).view(0).target === 1) break; }
    await open(`?seed=${seed}&group=${trip}`); await tap('#go'); assert.match(await text(), /热气球/); await draw();
    for (const [s, y] of [['arc', 1.5], ['line', 2.5]]) { await tap(`[data-tool=${s}]`); await tapCell(2.5, y); }
    await toResult(); assert.match(await js(`document.querySelector('.verdicts').innerText`), /甲\s*✗ 猜成帐篷/); await tap('[data-why="0"]');
    const t = await js(`document.querySelector('#why').innerText`); assert.match(t, /甲\s*猜 4 帐篷，猜错/); assert.match(t, /看到 2 件图元/); assert.match(t, /对得上 2 件，还缺 \d 件/); assert.match(t, /机器认识的热气球/); await shot('390-8误判依据'); await tap('#why [data-close]');
  });
  await step('首次打开默认新手难度，看题页写明反应慢多少', async () => { await open('?head=x'); assert.equal(await js(`document.querySelector('[name=head]:checked').value`), '21'); await tap('#go'); assert.match(await text(), /看到的是 21 秒前的画，最后 6 秒才看清/); });
  await step('评审的眼镜：两个圆、横梁、两条镜腿，甲乙都猜中', async () => {
    const desk = W.GROUPS.findIndex(g => g.id === 'desk'); let seed = 0; for (;; seed++) { const m = M.create({ mode: 'solo', seed, first: desk }); if (M.open(m, 0).view(0).target === 2) break; }
    await open(`?seed=${seed}&group=${desk}`); await tap('#go'); await draw(); for (const [s, x] of [['circle', 1.5], ['circle', 4.5], ['line', 2.5], ['line', .5], ['line', 5.5]]) { await tap(`[data-tool=${s}]`); await tapCell(x, 2.5); if (s === 'line') { await tap('[data-do=smaller]'); await tap('[data-do=smaller]'); } if (x === .5 || x === 5.5) { await tap('[data-do=rotate]'); if (x > 1) { await tap('[data-do=rotate]'); await tap('[data-do=rotate]'); } } }
    await toResult(); assert.match(await js(`document.querySelector('#gist').textContent`), /甲和乙都猜中你的画/); await shot('390-25眼镜');
  });
  await step('按住直接猜、松早了不算；没选中也能拖；按住放大连续变大且一次撤回；对手动静有提示', async () => {
    await open('?seed=7&group=0'); await tap('#go'); await draw(); await tap('[data-tool=rect]'); await tapCell(2.5, 2.5); await tap('[data-do=cancel]'); const a = await d0();
    await touch('touchStart', ...await cell(2.5, 2.5)); await touch('touchMove', ...await cell(3.75, 4)); await touch('touchEnd'); await sleep(40); const b = await d0(); assert.notEqual(b, a, '直接拖动'); await hold('[data-do=bigger]', 700); const wide = () => js(`document.querySelector('#ink path').getBBox().width`); assert.ok(await wide() >= 3, '连续放大 ' + await wide()); const c = await d0(); await sleep(300); assert.equal(await d0(), c, '松手即停'); await tap('[data-do=undo]'); assert.equal(await d0(), b);
    const own = await js(`QH.words.GROUPS[0].words.findIndex(w=>document.querySelector('.goal').textContent.includes(w.name))`), pick = [0, 1, 2, 3, 4, 5].find(i => i !== own), rival = () => js(`document.querySelector('.rival[data-seat="1"]').innerText`);
    await tap('.rival[data-seat="1"]'); await hold(`[data-word="${pick}"]`, 200); assert.match(await rival(), /点开猜/); assert.equal(await js(`document.querySelector('[data-word="${pick}"]').getAttribute('aria-pressed')`), 'true', '轻点只选中'); { const [x, y] = await mid(`[data-word="${pick}"]`); await touch('touchStart', x, y); await touch('touchMove', x, y - 40); await sleep(650); await touch('touchEnd'); assert.match(await rival(), /点开猜/, '滑走不算'); }
    await hold(`[data-word="${own}"]`, 650); assert.match(await rival(), /点开猜/, '自己的词按住也没用'); await hold(`[data-word="${pick}"]`, 650); assert.equal(await js(`!!document.querySelector('dialog[open]')`), false); assert.match(await rival(), /已猜/);
    let heard = ''; for (let i = 0; i < 38 && !/猜了/.test(heard); i++) { await skip(1000); heard = await js(`(document.querySelector('#hint')||{}).textContent||''`); } assert.match(heard, /(甲|乙)猜了(你|甲|乙)/); for (const w of ['大树', '太阳', '雪人', '汽车', '风筝', '房子']) assert.ok(!heard.includes(w)); await layout('对手猜过'); await shot('390-26对手动静');
  });
  await step('键盘：画板落笔、选中、删除，按住回车收笔', async () => {
    await open('?seed=3&group=1'); await tap('#go'); await draw();
    const key = async (key, ms = 0) => { const o = { key, code: key, windowsVirtualKeyCode: { Enter: 13, ArrowRight: 39, Delete: 46 }[key] }; await cdp('Input.dispatchKeyEvent', { type: 'keyDown', ...o, ...(key === 'Enter' ? { text: '\r' } : {}) }); await sleep(ms); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...o }); await sleep(40); };
    await js(`document.querySelector('[data-tool=circle]').click();document.querySelector('#board').focus()`);
    await key('ArrowRight'); await key('Enter'); assert.equal(await count(), 1); await key('Delete'); assert.equal(await count(), 0);
    await js(`document.querySelector('#finish').focus()`); await key('Enter', 850); await js(`document.querySelector('#skip').click()`); await sleep(550); assert.match(await text(), /乙画的是/);
  });
  await step('切后台十秒：不走表、甲乙不画、遮屏，点继续才走', async () => {
    await cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 568, deviceScaleFactor: 2, mobile: true });
    await open('?seed=7&group=0'); await tap('#go'); await draw(); await skip(5000); await tap('.rival[data-seat="1"]');
    const snap = () => js(`[...document.querySelectorAll('.time')].map(e=>e.textContent)+'|'+document.querySelectorAll('.rival path').length`);
    await setHidden(true); const a = await snap(); // 先隐藏再读数，避免两步之间恰好跨秒
    await skip(10000); assert.equal(await snap(), a); await setHidden(false); await skip(3000); assert.equal(await snap(), a, '回到前台但未点继续');
    assert.ok(await js(`(()=>{const p=document.querySelector('#pause'),r=p.getBoundingClientRect();return p.open&&r.width>=innerWidth&&r.height>=innerHeight&&document.elementFromPoint(20,20)&&p.contains(document.elementFromPoint(20,20))})()`), '遮屏应盖满');
    await shot('320-6暂停'); await tap('#resume'); assert.equal(await js(`!!document.querySelector('#sheet[open]')`), true, '回到原来的猜词面板'); const t = await time(); await skip(2000); assert.ok(await time() < t);
    await tap('[data-close]');
  });
  await step('时间到自动揭晓，拖动中的修改作废，紧接着的误点不翻页', async () => {
    await tap('[data-tool=rect]'); await tapCell(2.5, 2.5);
    await skip(1000 * (await time() - 5)); assert.ok(await js(`document.querySelector('.time').classList.contains('late')`)); await shot('320-7最后几秒');
    await touch('touchStart', ...await cell(2.5, 2.5)); await touch('touchMove', ...await cell(4.5, 4.5)); await skip(6000); await touch('touchEnd');
    assert.match(await text(), /时间到，你这轮 .+ 分/); await js(`document.querySelector('#next').click()`); assert.match(await text(), /时间到/);
    await sleep(550); await tap('#next'); assert.match(await text(), /你要画的是/);
  });
  await step('真实走满一局 45 秒（不拨钟），误差在 1 秒内', async () => {
    await open('?seed=7&group=0'); await tap('#go'); await tap('#draw'); const t0 = Date.now();
    // 独立采样页面的停顿：运行环境整体卡住时，逻辑钟每次只计 1 秒，其余应当扣除
    await js(`(()=>{window.__gaps=[];let p=performance.now(),q=Date.now();setInterval(()=>{const n=performance.now(),m=Date.now();if(m-q>1000)__gaps.push([m-q,n-p]);p=n;q=m},50)})()`);
    while (await js(`!!document.querySelector('#board')`)) { await sleep(50); assert.ok(Date.now() - t0 < 300000); }
    const wall = (Date.now() - t0) / 1000, gaps = await js(`__gaps`), lost = gaps.reduce((n, [w, m]) => n + w - Math.min(m, 1000), 0) / 1000;
    console.log('  实测', wall.toFixed(2), '秒，含倒数 3 秒；环境停顿', JSON.stringify(gaps), '应扣', lost.toFixed(2), '秒');
    assert.ok(Math.abs(wall - lost - 48) < 1 + gaps.length * .2);
  });
  await step('刷新续玩：画、猜词、时间都在，先遮住再继续；甲乙的画也一致', async () => {
    await open('?seed=7&group=0'); await tap('#go'); await draw(); await tap('[data-tool=rect]'); await tapCell(2.5, 4.5); await tap('[data-tool=tri]'); await tapCell(2.5, 1.5); await tap('.rival[data-seat="1"]');
    await js(`[...document.querySelectorAll('.pick')].find(b=>b.getAttribute('aria-disabled')==='false').click()`); await tap('[data-submit]'); await skip(9000);
    const snap = () => js(`document.querySelector('#ink').innerHTML+[...document.querySelectorAll('.rival')].map(b=>b.innerHTML).join('')`), a = await snap(), t = await time();
    await open('?seed=7&group=0', true); assert.match(await text(), /继续单人局第 1 轮/); await tap('#resume-match'); assert.ok(await js(`document.querySelector('#pause').open`)); await skip(3000); assert.ok(Math.abs(await time() - t) <= 1, '没点继续不走表'); assert.equal(await snap(), a); await shot('390-10续玩遮屏');
    await tap('#resume'); await skip(2000); assert.ok(await time() < t);
  });
  await step('慢速单人完整五轮：总榜合计对得上，可回看，刷新后还在，同题重玩', async () => {
    await cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 568, deviceScaleFactor: 2, mobile: true });
    await open('?seed=7&group=0'); await tap('[name=pace][value="2"]'); await tap('#go'); assert.match(await text(), /倒数 6 秒，然后走 90 秒/); const sum = [0, 0, 0], num = x => +x.replace('−', '-'); let word;
    for (let k = 0; k < 5; k++) {
      assert.match(await text(), new RegExp(`第 ${k + 1} 轮，共 5 轮`)); if (!k) word = await js(`document.querySelector('.mine').textContent`); await tap('#draw'); await skip(6000); if (!k) assert.ok(await time() > 80);
      await tap('[data-tool=circle]'); await tapCell(2.5, 2.5); await toResult(); (await js(`[...document.querySelectorAll('.total')].map(e=>e.textContent)`)).forEach((x, i) => { sum[i] += num(x); });
      assert.deepEqual((await js(`[...document.querySelectorAll('.sum b')].map(e=>e.textContent.split(' ')[2])`)).map(num), sum); if (k === 1) { await layout('轮间', true); await js(`document.querySelector('.sum').scrollIntoView()`); await shot('320-11轮间'); } await tap('#next');
    }
    const table = () => js(`[...document.querySelectorAll('.sumrow b')].map(e=>e.textContent)`); assert.deepEqual((await table()).map(num), sum); await layout('总榜', true); await shot('320-12总榜');
    await sleep(520); await tap('[data-round="2"]'); assert.match(await text(), /第 3 轮，共 5 轮/); await sleep(520); await tap('[data-why="0"]'); await tap('#why [data-close]'); await tap('#next'); assert.deepEqual((await table()).map(num), sum);
    await open('?seed=7&group=0', true); assert.match(await text(), /看上一局的总榜/); await tap('#resume-match'); assert.deepEqual((await table()).map(num), sum, '刷新后不重复结算'); await sleep(520); await tap('#again-same'); assert.equal(await js(`document.querySelector('.mine').textContent`), word);
  });
  await step('双人完整五轮；切后台与刷新都先回交接页', async () => {
    await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await open('?seed=5&group=2'); await goDuo(); await sleep(520); await tap('#take'); const flick = async l => { await setHidden(true); await sealed(l); await setHidden(false); await sealed(l); await sleep(520); await tap('#take'); };
    await flick('看词时切走'); await draw(); await tap('[data-tool=arc]'); await tapCell(2.5, 2.5); await skip(4000); const t = await time(); await setHidden(true); await sealed('录制时切走'); await skip(8000); await setHidden(false); await sleep(520); await tap('#take'); assert.equal(await count(), 1); assert.ok(Math.abs(await time() - t) <= 1);
    await open('?seed=5&group=2', true); await tap('#resume-match'); await sealed('刷新后'); assert.match(await text(), /接着画/); await sleep(520); await tap('#take'); assert.equal(await count(), 1); await skip(50000); assert.match(await text(), /请交给\s*▲ 玩家二/, '录制超时即交接');
    await open('?seed=5&group=2'); let n = 0; for (let k = 0; k < 5; k++) { n += await duoRound(k); await tap('#next'); } assert.equal(n, 8);
    assert.match(await text(), /心有灵犀\s+十次里猜中 8 次。再多中 2 次，就是“最佳拍档”/); await layout('双人总榜', true); await shot('390-13双人总榜'); await sleep(520); await tap('[data-round="1"]'); assert.match(await text(), /这一轮猜中 1\/2/);
  });
  await step('存储被禁：提示无法续玩，仍可玩，不刷新能续', async () => {
    const { identifier } = await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(window,'localStorage',{get(){throw new Error('禁用')}})` });
    await open('?seed=7&group=0'); assert.match(await text(), /本局无法续玩/); await tap('#go'); assert.match(await text(), /本局无法续玩/); await draw(); await tap('[data-tool=arc]'); await tapCell(2.5, 2.5); await tap('#quit'); assert.match(await js(`document.querySelector('#pause').innerText`), /已暂停/); await tap('#leave'); await tap('#resume-match'); await tap('#resume'); assert.equal(await count(), 1); await toResult(); assert.match(await text(), /甲画的是/);
    await cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  });
  /* 固定局面：在 Node 里用同一套裁判造出存档，写进浏览器再续玩。 */
  const seedMatch = async m => { await open('?', false); await js(`localStorage.setItem('${M.KEY}',${JSON.stringify(JSON.stringify(m))})`); await open('?', true); await tap('#resume-match'); };
  const ledger = seat => js(`[...document.querySelectorAll('.result')[${seat}].querySelectorAll('.ledger li')].map(e=>e.textContent)`);
  const setup = (seed, wrongs) => { // 照原型画完自己的词，再猜错 wrongs 次，停在 8 秒
    const m = M.create({ mode: 'solo', seed }), g = M.open(m, 0), v = g.view(0), t = G.createGame(M.optsOf(m, 0)); t.act(0, { type: 'start' }); t.advanceTo(45000); const ans = t.view(0).answers;
    g.act(0, { type: 'start' }); A.toPieces(W.GROUPS.find(x => x.name === v.groupName).words[ans[0]].protos[0]).forEach((p, i) => assert.ok(g.act(0, { type: 'add', ...p, id: undefined }, 500 + i * 100).ok));
    const bad = [0, 1, 2, 3, 4, 5].filter(w => !ans.includes(w)); for (let i = 0; i < wrongs; i++) assert.ok(g.act(0, { type: 'guess', to: i + 1, word: bad[i] }, 5000 + i).ok);
    g.advanceTo(8000); m.rounds[0] = g.save(); return m;
  };
  await step('界面案例：最先收笔且画被猜中加 1；独自错得最多反扣 1', async () => {
    await seedMatch(setup(11, 0)); await tap('#resume'); await toResult(); let l = await ledger(0); assert.match(l.at(-1), /最先收笔\+1$/, l.join('|')); assert.match(await js(`document.querySelector('h2').textContent`), /你这轮 \+1 分/); await shot('390-14奖励');
    await seedMatch(setup(11, 2)); await tap('#resume'); await toResult(); l = await ledger(0); assert.match(l.at(-1), /猜错比别人都多.*−1$/, l.join('|')); assert.match(await js(`document.querySelector('h2').textContent`), /你这轮 −1 分/); await shot('390-15反扣');
  });
  await step('界面案例：整局负分与并列第一的总榜', async () => {
    let m; for (let seed = 1; ; seed++) { assert.ok(seed < 3000); m = M.create({ mode: 'solo', seed }); for (let k = 0; k < 5; k++) { const g = M.open(m, k); g.act(0, { type: 'start' }); g.advanceTo(45000); m.rounds[k] = g.save(); } if (M.standings(m).winners.length === 2) break; }
    await seedMatch(m); assert.match(await text(), /甲和乙并列第一/); assert.equal(await js(`document.querySelector('.sumrow b').textContent`), '−15'); await layout('并列总榜', true); await shot('390-16负分并列');
  });
  const fixClock = async () => js(`window.__fix=performance.now()`), step_ = async ms => { while (ms > 0) { const d = Math.min(ms, 500); await js(`window.__fix+=${d}`); await sleep(130); ms -= d; } };
  await step('界面截止：44.9 秒按下猜词有效，45.0 秒按下无效', async () => {
    for (const late of [false, true]) {
      await open('?seed=7&group=0'); await tap('#go'); await fixClock(); await tap('#draw'); await step_(3000 + 44800); await tap('.rival[data-seat="1"]'); await js(`[...document.querySelectorAll('.pick')].find(b=>b.getAttribute('aria-disabled')==='false').click()`);
      await js(`window.__fix+=${late ? 200 : 100};document.querySelector('[data-submit]').click()`); // 同一任务内拨钟并提交，定时器插不进来
      await sleep(60); if (!late) { assert.match(await js(`document.querySelector('.rival[data-seat="1"]').innerText`), /已猜/); await step_(100); } await sleep(150);
      const l = await ledger(0); assert.match(l[0], late ? /没有猜甲/ : /44\.9 秒猜/); assert.match(await text(), /时间到/);
    }
  });
  await step('普通难度：看题页说明、甲乙迟些才收笔，重玩时沿用；读屏式点击可收笔', async () => {
    await open('?seed=7&group=0'); await tap('[name=head][value="12"]'); await tap('#go'); assert.match(await text(), /看到的是 12 秒前的画/);  await draw(); for (const [s, y] of [['tri', 1.5], ['rect', 4.5]]) { await tap(`[data-tool=${s}]`); await tapCell(2.5, y); }
    await skip(11000); assert.ok(!/收笔/.test(await js(`document.querySelector('.rivals').innerText`))); await js(`document.querySelector('#finish').click()`); assert.equal(await js(`document.querySelector('#ask').open`), true, '没有按压、只有点击事件时也能走到确认');
    await tap('#ask-yes'); assert.match(await js(`document.querySelector('#wait').innerText`), /已收笔/); await tap('#skip'); await sleep(550); await tap('[data-why="1"]'); assert.ok((await js(`document.querySelector('#why').innerText`)).match(/门槛：要有 \d+\.\d% 像，(不够|够了)；要领先 \d+\.\d%，实际 \d+\.\d%/)); await tap('#why [data-close]'); await tap('#next'); assert.match(await text(), /12 秒前的画/);
  });
  for (const [w, h] of [[320, 454], [320, 504], [360, 540], [375, 553]]) await step(`矮屏 ${w}×${h}：格子仍有 44，按钮齐全可达，两排合一排时能来回切换`, async () => {
    const at = `矮${h}-`, size = () => js(`document.querySelector('#board').getBoundingClientRect().width/6.2`), seenBtn = s => js(`!!document.querySelector('${s}').offsetParent`);
    await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true }); await open('?seed=7&group=0'); await tap('#go'); await draw(); await layout('作画'); assert.ok(await size() >= 44, '格子 ' + await size());
    await tap('[data-tool=circle]'); await tapCell(2.5, 2.5); await layout('选中'); assert.ok(await size() >= 44); assert.equal(await seenBtn('[data-do=bigger]'), true); const fold = h < 520; assert.equal(await seenBtn('[data-tool=tri]'), !fold);
    const a = await d0(); await tap('[data-do=bigger]'); assert.notEqual(await d0(), a); await shot(at + '选中'); await tap('[data-do=cancel]'); assert.equal(await seenBtn('[data-tool=tri]'), true); assert.equal(await seenBtn('[data-do=bigger]'), !fold); await tap('[data-do=undo]'); assert.equal(await d0(), a);
    if (fold) { await tapCell(2.5, 2.5); await js(`document.querySelector('[data-do=cancel]').focus();document.querySelector('[data-do=cancel]').click()`); assert.equal(await js(`!!document.activeElement.closest('.shapes')`), true, '按钮收起后焦点不丢'); }
    await tap('.rival[data-seat="1"]'); await layout('猜词'); assert.ok(await js(`document.querySelector('.big').getBoundingClientRect().width`) >= 170); await js(`[...document.querySelectorAll('.pick')].find(b=>b.getAttribute('aria-disabled')==='false').click()`); await shot(at + '猜词'); await tap('[data-submit]'); await skip(16000); await layout('甲乙收笔'); await shot(at + '作画');
    await hold('#finish', 850); await layout('等待'); assert.ok(await size() >= 44); await shot(at + '等待'); await tap('#skip'); await sleep(550); assert.match(await text(), /甲画的是/);
    await open('?seed=5&group=2'); await goDuo(); await sleep(520); await tap('#take'); await draw(); await layout('双人录制'); assert.ok(await size() >= 44); await shot(at + '双人');
  });
  for (const [w, h] of [[320, 454], [390, 844]]) await step(`上手练习 ${w}×${h}：照提示走完五步，不走表、不动存档，之后不再摆在前面`, async () => {
    await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true }); await open('?seed=7&group=0'); assert.match(await js(`document.querySelector('#practice').textContent`), /第一次玩/); await shot(`${h}-20首次首页`); await tap('#practice');
    const hint = () => js(`document.querySelector('#hint').textContent`), cue = () => js(`(document.querySelector('.cue')||{}).textContent||''`), spot = async () => tapCell(...(await js(`(()=>{const s=document.querySelector('#spot');return s.hasAttribute('hidden')?null:[+s.getAttribute('x')+.5,+s.getAttribute('y')+.5]})()`)));
    assert.match(await hint(), /^1\/5/); await layout('练习'); await shot(`${h}-21练习`); await tap('.cue'); await shot(`${h}-21b练习落点`); await spot(); assert.match(await hint(), /^2\/5/); await tapCell(5.5, .5); assert.match(await hint(), /选中它/); await tapCell(2.5, 4.5); await tap('.cue'); assert.match(await hint(), /^3\/5/); if (h < 520) { assert.match(await cue(), /加图元/); await tap('.cue'); } assert.match(await cue(), /三角/); await tap('.cue'); await spot();
    assert.match(await hint(), /^4\/5/); await skip(5000); await setHidden(true); await setHidden(false); assert.equal(await js(`document.querySelector('.time').textContent`), '练习'); await tap('.cue'); await layout('练习猜词'); await tap('[data-word="1"]'); await tap('[data-submit]'); assert.match(await hint(), /^5\/5/); await layout('练习收笔'); await shot(`${h}-22练习收笔`); await hold('#finish', 850); assert.match(await text(), /练完了[\s\S]*你猜中了/); await layout('练完', true); await shot(`${h}-23练完`);
    assert.equal(await js(`localStorage.getItem('${M.KEY}')`), null, '练习不写存档'); await sleep(520); await tap('#home'); assert.doesNotMatch(await text(), /第一次玩/); assert.equal(await js(`!!document.querySelector('#practice')`), true);
  });
  await step('读屏描述带位置；输了可直接改玩容易一档', async () => {
    await cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 568, deviceScaleFactor: 2, mobile: true }); await open('?seed=7&group=0'); await tap('#go'); await draw(); await tap('[data-tool=tri]'); await tapCell(.5, .5);
    assert.match(await js(`document.querySelector('#board').getAttribute('aria-label')`), /1 件图元：左上尖朝上的三角。选中左上尖朝上的三角。/); assert.equal(await js(`document.querySelector('#live').textContent`), '放下左上尖朝上的三角'); await tap('[data-do=rotate]'); assert.match(await js(`document.querySelector('#live').textContent`), /尖朝右上/); await tap('[data-do=undo]'); await skip(5000); assert.match(await js(`document.querySelector('.rival svg').getAttribute('aria-label')`), /甲的画，\d 件图元：(左|右|上|下|正)/);
    const lose = head => { const m = M.create({ mode: 'solo', seed: 5, head }); for (let k = 0; k < 5; k++) { const g = M.open(m, k); g.act(0, { type: 'start' }); g.advanceTo(45000); m.rounds[k] = g.save(); } return m; };
    await seedMatch(lose(0)); await layout('可让时的总榜', true); await shot('320-24让时再来'); await sleep(520); assert.match(await js(`document.querySelector('#again-level').textContent`), /改玩普通难度/); await tap('#again-level'); assert.match(await text(), /12 秒前的画/);
    await seedMatch(lose(33)); assert.equal(await js(`!!document.querySelector('#again-level')`), false, '已让到最多就不再给');
  });
  for (const [w, h] of [[320, 568], [390, 844]]) await step(`双人换个玩法 ${w}×${h}：自己出词加极简三件，长词不撑破，写的词刷新后还在`, async () => {
    await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true }); await open('?'); await tap('[name=mode][value=duo]'); await tap('[name=cap][value="3"]'); await layout('换玩法', true); await shot(`${w}-30换玩法`); await sleep(520);
    await tap('[name=bank][value="1"]'); assert.equal(await js(`document.querySelector('#go').disabled`), true); assert.match(await text(), /至少要 6 个不同的词，还差 6 个/); await tap('#words'); const list = ['隔壁老王的茶杯子', '加班到天亮的猫咪', '<b>x</b>', '楼下那家煎饼摊儿', '永远修不好的打印', 'wifi又断了啊', '二姨的广场舞音响', '丢了三次的雨伞呀'];
    await cdp('Input.insertText', { text: list.slice(0, 5).join('、') }); assert.match(await text(), /还差 1 个/); await cdp('Input.insertText', { text: '\n' + list.slice(5).join(' ') }); assert.match(await text(), /已有 8 个词/); await layout('写词', true); await shot(`${w}-31写词`);
    await tap('#go'); await sleep(520); await tap('#take'); const mine = await js(`document.querySelector('.mine').innerText`); assert.ok(list.some(x => mine.includes(x)), mine); assert.match(await text(), /只能用 3 件/); await layout('自出词看词', true); await shot(`${w}-32看词`); await draw(); await layout('自出词录制'); await shot(`${w}-33录制`);
    for (let i = 0; i < 4; i++) { await tap('[data-tool=line]'); await tapCell(1.5 + i, 1.5 + i); } assert.equal(await count(), 3); assert.match(await js(`document.querySelector('#hint').textContent`), /3 件用满了/); await hold('#finish', 850);
    await sleep(520); await tap('#take'); await draw(); await tap('[data-tool=circle]'); await tapCell(2.5, 2.5); await tap('[data-do=cancel]'); await sleep(2300); assert.match(await js(`document.querySelector('#hint').textContent`), /还能放 2 件/); await hold('#finish', 850); await layout('自出词猜', true); await shot(`${w}-34猜`);
    assert.equal(await js(`document.querySelectorAll('.picks b').length`), 6, '玩家写的标签只当文字'); await open('?', true); await tap('#resume-match'); assert.match(await text(), /请交给/); await open('?', true); assert.equal(await js(`document.querySelector('#words').value.includes('隔壁老王')&&!document.querySelector('#own').hidden`), true);
  });
  await step('总榜的名场面：单人、双人都有，图文对得上', async () => {
    const solo = M.create({ mode: 'solo', seed: 21, head: 33 }); for (let k = 0; k < 5; k++) { const g = M.open(solo, k), v = g.view(0), other = [0, 1, 2, 3, 4, 5].filter(i => i !== v.target); g.act(0, { type: 'start' }); g.act(0, { type: 'add', shape: 'arc', x: 1, y: 1 }, 1000); g.act(0, { type: 'guess', to: 1, word: other[0] }, 20000 + k); g.act(0, { type: 'guess', to: 2, word: other[1] }, 21000); g.advanceTo(45000); solo.rounds[k] = g.save(); }
    await seedMatch(solo); assert.match(await text(), /这一局的名场面[\s\S]*最意外的猜错/); assert.equal(await js(`[...document.querySelectorAll('.memory svg')].every(s=>s.querySelector('path'))`), true); await layout('名场面', true); await js(`document.querySelector('.memories').scrollIntoView()`); await shot('390-35名场面');
  });
  await step('音效：默认开，首次触摸后可放；关掉后不出声，刷新仍是关', async () => {
    await open('?'); assert.match(await js(`document.querySelector('#sound').textContent`), /开/); await tap('#sound'); assert.match(await js(`document.querySelector('#sound').textContent`), /关/); assert.equal(await js(`QH.sound.play('drop')`), false); await open('?', true); assert.match(await js(`document.querySelector('#sound').textContent`), /关/); await tap('#sound'); await sleep(200); assert.equal(await js(`Object.keys({drop:1,guess:1,rival:1,finish:1,late:1,good:1,bad:1}).every(k=>QH.sound.play(k))`), true);
  });
  for (const [w, h, n] of [[320, 454, 6], [320, 568, 6], [390, 844, 4], [430, 932, 3]]) await step(`聚会抢答 ${w}×${h}，${n} 人：偷看词、当众画、抢答停表、猜错划掉、猜中得分、下一幅`, async () => {
    await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true }); await open('?'); await tap('[name=mode][value=party]'); await tap(`[name=heads][value="${n}"]`); await tap('#name-1'); await cdp('Input.insertText', { text: '玩家一' }); assert.match(await text(), /两个人都叫/); assert.equal(await js(`document.querySelector('#go').disabled`), true); await js(`document.querySelector('#name-1').value=''`); await cdp('Input.insertText', { text: '欧阳小美' });
    await layout('聚会设置', true); await shot(`${w}-${h}-40聚会设置`); await tap('#go'); await sealed('聚会交接'); await layout('聚会交接'); await sleep(520); await tap('#take'); const word = await js(`[...document.querySelectorAll('.word')].findIndex(e=>e.classList.contains('mine'))`), name = await js(`${WORDS} && document.querySelector('.goal,h2+p b').textContent`); await layout('偷看词', true); await shot(`${w}-${h}-41偷看词`);
    await setHidden(true); await sealed('切后台'); await setHidden(false); await sleep(520); await tap('#take'); await sleep(520); await tap('#draw'); assert.doesNotMatch(await js(`document.querySelector('.top').innerText`), new RegExp(name.replace(/^\d /, ''))); await js(`document.querySelector('[data-buzz="1"]').click()`); assert.match(await js(`document.querySelector('#hint').textContent`), /还没有开画/); await skip(3000);
    await tap('[data-tool=rect]'); await tapCell(2.5, 4.5); await tap('[data-do=bigger]'); await tap('[data-do=cancel]'); await layout('当众画'); assert.ok(await js(`document.querySelector('#board').getBoundingClientRect().width/6.2`) >= 44, '格子不足 44px ' + await js(`JSON.stringify([...document.querySelector('.play').children].map(e=>[e.className,e.getBoundingClientRect().height]))`)); await sleep(2300); await shot(`${w}-${h}-42当众画`);
    await touch('touchStart', ...await cell(2.5, 4.5)); const [bx, by] = await js(`(()=>{const r=document.querySelector('[data-buzz="1"]').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`), [cx, cy] = await cell(2.5, 4.5); await cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy, id: 0 }, { x: bx, y: by, id: 1 }] }); await touch('touchEnd'); await sleep(60); assert.equal(await js(`document.querySelector('#buzz').open`), true, '画的人按着画板时也能抢答');
    await layout('抢答面板'); await shot(`${w}-${h}-43抢答`); const t = await time(); await skip(3000); assert.equal(await time(), t, '抢答时停表'); await tap('#unbuzz'); await skip(2000); assert.ok(await time() < t); assert.equal(await js(`document.querySelector('[data-buzz="1"]').getAttribute('aria-disabled')`), 'false', '按错了不算猜过');
    await tap('[data-buzz="1"]'); await sleep(400); const wrong = (word + 1) % 6; await tap(`[data-choice="${wrong}"]`); await setHidden(true); await setHidden(false); await tap('#resume'); await skip(2000); assert.equal(await js(`document.querySelector('#buzz').open`), true); const still = await time(); await skip(2000); assert.equal(await time(), still, '从后台回来，抢答仍停着表'); await tap('#answer'); assert.match(await js(`document.querySelector('#hint').textContent`), /不是.+欧阳小美扣 1 分/); assert.equal(await js(`document.querySelectorAll('.peek .out').length`), 1); assert.equal(await js(`document.querySelector('[data-buzz="1"]').getAttribute('aria-disabled')`), 'true'); await layout('猜错后');
    await open('?', true); assert.match(await text(), /继续聚会局第 1 幅/); await tap('#resume-match'); await tap('#resume'); assert.equal(await js(`document.querySelectorAll('.peek .out').length`), 1, '刷新后仍记得'); await tap('[data-buzz="2"]'); await sleep(400); await tap(`[data-choice="${wrong}"]`); assert.equal(await js(`document.querySelector('#answer').disabled`), true); await tap(`[data-choice="${word}"]`); await tap('#answer'); await sleep(200);
    assert.match(await text(), /玩家三猜中了，和玩家一各得 2 分/); await layout('聚会揭晓', true); await shot(`${w}-${h}-44聚会揭晓`); await sleep(520); await tap('#next'); assert.match(await text(), /请交给\s*▲ 欧阳小美/);
  });
  await step('聚会局打完：满时长、提前揭晓、总榜、回看、原班人马再来', async () => {
    await cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 568, deviceScaleFactor: 2, mobile: true }); await open('?'); await tap('[name=mode][value=party]'); await tap('#go');
    for (let k = 0; k < 3; k++) {
      await sleep(520); await tap('#take'); const word = await js(`[...document.querySelectorAll('.word')].findIndex(e=>e.classList.contains('mine'))`); await sleep(520); await tap('#draw'); await skip(3000); await tap('[data-tool=circle]'); await tapCell(2.5, 2.5);
      if (k === 0) { await skip(23000); assert.match(await js(`document.querySelector('[data-buzz="1"]').innerText`), /1 分/); await skip(23000); assert.match(await text(), /时间到，没有人猜中/); } else if (k === 1) { await hold('#finish', 850); assert.match(await text(), /提前揭晓/); }
      else { await tap('[data-buzz="0"]'); await sleep(400); await tap(`[data-choice="${word}"]`); await tap('#answer'); await sleep(200); } await sleep(520); await tap('#next');
    }
    assert.match(await text(), /玩家一、玩家三并列第一/); await layout('聚会总榜', true); await shot('320-45聚会总榜'); assert.equal(await js(`document.querySelectorAll('.gallery button').length`), 3); await sleep(520); await tap('[data-round="1"]'); assert.match(await text(), /第 2 幅/); await sleep(520); await tap('#next'); await sleep(520); await tap('#again-new'); assert.match(await text(), /请交给/);
  });
  for (const [w, h] of [[320, 568], [390, 664]]) await step(`转给对面 ${w}×${h}：画和词倒过来，点哪里还是落在哪里，拖动跟手，转回来不变`, async () => {
    await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true }); await open('?'); await tap('[name=mode][value=party]'); await tap('[name=heads][value="6"]'); await tap('#go'); await sleep(520); await tap('#take'); await sleep(520); await tap('#draw'); await skip(3000);
    await tap('#across'); await layout('转过去'); assert.ok(await js(`document.querySelector('#board').getBoundingClientRect().width/6.2`) >= 44); const box = () => js(`(()=>{const r=document.querySelector('#ink path').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`), close = (a, b, m) => assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 3, m + a + ' / ' + b);
    await tap('[data-tool=circle]'); const p = await cell(1.5, 4.5); await tapXY(...p); close(await box(), p, '落点'); const q = await cell(3.5, 2.5); await touch('touchStart', ...p); await touch('touchMove', (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); await touch('touchMove', ...q); await touch('touchEnd'); await sleep(50); close(await box(), q, '拖动');
    await js(`document.querySelector('#board').focus()`); const x0 = (await box())[0]; await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39, modifiers: 8 }); await sleep(40); assert.ok((await box())[0] > x0, '方向键按看到的方向走'); await tap('[data-tool=tri]'); await tapXY(...await cell(3.5, 4.5)); await shot(`${w}-48转给对面`);
    const ink = await d0(); await tap('#across'); assert.equal(await d0(), ink); assert.equal(await js(`getComputedStyle(document.querySelector('#board')).transform`), 'none'); await tap('#across'); await tap('[data-buzz="3"]'); await sleep(400); assert.equal(await js(`document.querySelector('#buzz').open`), true); await layout('转过去后抢答');
  });
  for (const mode of ['solo', 'duo', 'party']) await step('战绩图：' + mode, async () => {
    const m = M.create({ mode, seed: 12, ...mode === 'party' && { names: ['欧阳小美', '老王', '阿珍', '小李', '大强', '玩家六'], laps: 2 } });
    for (let k = 0; k < M.total(m); k++) { const g = M.open(m, k), put = (r, w) => { r.act(0, { type: 'start' }); A.toPieces(W.GROUPS[m.groups[k]].words[w].protos[0]).forEach((p, i) => r.act(0, { type: 'add', ...p, id: undefined }, 500 + i * 100)); };
      if (mode === 'party') { put(g.recorder, g.secret()); g.guess((k + 1) % 6, g.secret(), 5000); } else if (mode === 'solo') { put(g, g.view(0).target); g.advanceTo(45000); } else { while (g.turn().stage !== 'reveal') { const t = g.turn(); if (t.stage === 'draw') { const r = g.recorder(t.seat); put(r, r.view(0).target); r.act(0, { type: 'finish' }, 9000); } else g.guess(t.seat, [0, 1, 2, 3, 4, 5].find(i => i !== g.view(t.seat).target)); } } m.rounds[k] = g.save(); }
    await cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 568, deviceScaleFactor: 2, mobile: true }); await seedMatch(m); await sleep(520); await tap('#poster'); await sleep(200); await layout('战绩图', true); const r = await js(`(()=>{const i=document.querySelector('.poster');return [i.naturalWidth,i.naturalHeight,i.alt.split('；').length,i.src]})()`); assert.equal(r[0], 750); assert.equal(r[2], { solo: 5, duo: 10, party: 12 }[mode]); writeFileSync(path.join(SHOTS, `战绩图-${mode}.png`), Buffer.from(r[3].split(',')[1], 'base64')); await shot(`320-49战绩图${mode}`); await tap('[data-close]'); assert.equal(await js(`document.querySelector('#posterbox').open`), false);
  });
  await step('换题避开近来玩过的词组：连开四局开头都不重复', async () => {
    await open('?'); const got = []; for (let i = 0; i < 4; i++) { await tap('#go'); if (i) await tap('#go'); await sleep(60); got.push(await js(`JSON.parse(localStorage.getItem('${M.KEY}')).groups[0]`)); await open('?', true); } assert.equal(new Set(got).size, 4); assert.deepEqual(JSON.parse(await js(`localStorage.getItem('quhua.recent')`)), got.map(i => W.GROUPS[i].id));
  });
  await step('词库链接：复制出去，别人打开就填好，不盖掉自己写的；坏链接只提示', async () => {
    await cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 568, deviceScaleFactor: 2, mobile: true }); await open('?'); const list = ['老王的茶杯', '加班', '<b>猫</b>', '雨伞', '煎饼', '50%'];
    await tap('[name=mode][value=duo]'); await tap('[name=bank][value="1"]'); assert.equal(await js(`document.querySelector('#share').disabled`), true); await tap('#words'); await cdp('Input.insertText', { text: list.join(' ') }); await js(`window.__c='';Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>{__c=t}}})`); await tap('#share'); assert.match(await js(`document.querySelector('#share').textContent`), /已复制/); const url = await js('__c'); assert.ok(url.startsWith(BASE) && url.includes('#w='));
    await js(`Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined});document.execCommand=()=>false`); await tap('#share'); assert.equal(await js(`document.querySelector('#link').value`), url); await layout('手动复制', true); await shot('320-46词库链接');
    await js(`localStorage.setItem('quhua.bank','我 自己 写的 六个 词 呀')`); const hash = url.slice(url.indexOf('#')); await open('?a=1&head=0' + hash, true); assert.match(await text(), /朋友发来 6 个词/); assert.equal(await js(`document.querySelector('#words').value`), list.join(' ')); assert.equal(await js('location.hash'), ''); assert.equal(await js(`localStorage.getItem('quhua.bank')`), '我 自己 写的 六个 词 呀'); await layout('收到词库', true); await shot('320-47收到词库'); await tap('#mine'); assert.equal(await js(`document.querySelector('#words').value`), '我 自己 写的 六个 词 呀');
    await open('?a=2&head=0#w=%E0', true); assert.match(await text(), /用不了：链接不完整/);
  });
  for (const mode of ['solo', 'duo', 'party']) await step('作画过程：' + mode, async () => {
    const m = M.create({ mode, seed: 12, ...mode === 'party' && { names: ['欧阳小美', '老王', '阿珍', '小李', '大强', '玩家六'], laps: 1 } });
    for (let k = 0; k < M.total(m); k++) { const g = M.open(m, k), put = (r, w) => { r.act(0, { type: 'start' }); A.toPieces(W.GROUPS[m.groups[k]].words[w].protos[0]).forEach((p, i) => r.act(0, { type: 'add', ...p, id: undefined }, 500 + i * 100)); };
      if (mode === 'party') { put(g.recorder, g.secret()); for (let i = 1; i < 6; i++) g.guess((k + i) % 6, (g.secret() + i) % 6, 5000 + i * 1000); } else if (mode === 'solo') { put(g, g.view(0).target); g.act(0, { type: 'guess', to: 1, word: (g.view(0).target + 1) % 6 }, 15000); g.advanceTo(45000); } else { while (g.turn().stage !== 'reveal') { const t = g.turn(); if (t.stage === 'draw') { const r = g.recorder(t.seat); put(r, r.view(0).target); r.act(0, { type: 'finish' }, 9000); } else g.guess(t.seat, [0, 1, 2, 3, 4, 5].find(i => i !== g.view(t.seat).target)); } } m.rounds[k] = g.save(); }
    await cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 568, deviceScaleFactor: 2, mobile: true }); await seedMatch(m); await sleep(520); await layout('总榜', true); assert.ok(await js(`document.querySelectorAll('.memory [data-film]').length`) >= 1); await tap('.memory [data-film]'); await sleep(100); assert.equal(await js(`document.querySelector('#filmbox').open`), true); await tap('#filmbox [data-close]'); await sleep(50); assert.equal(await js(`!!document.querySelector('#filmbox')`), false);
    await tap('[data-round="1"]'); await sleep(520); await layout('揭晓', true); await shot(`320-50揭晓${mode}`); const seat = await js(`+document.querySelector('[data-film]').dataset.film`); await tap('[data-film]'); await sleep(60); const n = () => js(`document.querySelectorAll('#filmbox .screen path').length`), at = () => js(`+document.querySelector('.scrub').value`), cap = () => js(`document.querySelector('.caption').textContent`);
    assert.equal(await n(), 0); assert.equal(await cap(), '开画'); await sleep(900); assert.ok(await at() >= 1); assert.match(await cap(), /秒，放上/); await tap('#roll'); const stay = await at(); await sleep(900); assert.equal(await at(), stay, '停一下就不走'); await layout('作画过程', true); await tap('.marks button:last-child'); assert.match(await cap(), /猜/); await shot(`320-51作画过程${mode}`);
    const last = await js(`+document.querySelector('.scrub').max`); await js(`(()=>{const b=document.querySelector('.scrub');b.value=${last};b.dispatchEvent(new Event('input'))})()`); assert.equal(await js(`document.querySelector('#roll').textContent`), '重放一遍'); const page = `document.querySelectorAll('#app .page .c${seat} > svg path').length`; assert.equal(await n(), await js(page), '最后一步就是成图');
    await cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 454, deviceScaleFactor: 2, mobile: true }); await sleep(60); await layout('矮屏作画过程', true); await tap('#filmbox [data-close]'); await cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 568, deviceScaleFactor: 2, mobile: true });
  });
  await step('同题挑战：发出链接，朋友打开就是同一批题，逐轮比分；重玩不算；坏链接只提示', async () => {
    const m = M.create({ mode: 'solo', seed: 31, head: 21 }); for (let k = 0; k < 5; k++) { const g = M.open(m, k); g.act(0, { type: 'start' }); g.advanceTo(45000); m.rounds[k] = g.save(); }
    await seedMatch(m); assert.match(await text(), /这一档的最好成绩/); await sleep(520); await js(`Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined});document.execCommand=()=>false`); await tap('#dare'); const sent = await js(`document.querySelector('#link').value`), hash = sent.slice(sent.indexOf('#')); assert.equal(hash, M.packDare(m, [-3, -3, -3, -3, -3], [[], [], [], [], []])); assert.match(sent, /我拿了 −15 分.* http/); await layout('发挑战', true); await shot('320-52发挑战');
    await open('?b=1&head=0' + hash); assert.match(await text(), /朋友拿了 −15 分[^]*新手难度，每轮 45 秒/); await layout('收到挑战', true); await shot('320-53收到挑战'); assert.ok(await js('location.hash')); await tap('#accept'); assert.equal(await js('location.hash'), '');
    const got = JSON.parse(await js(`localStorage.getItem('${M.KEY}')`)); assert.deepEqual([got.seed, got.head, got.groups, got.rival], [m.seed, 21, m.groups, [-3, -3, -3, -3, -3]]); await draw(); await toResult(); assert.match(await js(`document.querySelector('#versus').textContent`), /这一轮你 −3，朋友 −3；1 轮合计你 −3，朋友 −3/); await layout('应战揭晓', true);
    await open('?b=2&head=0' + hash, true); await tap('#accept'); assert.match(await js(`document.querySelector('#accept').textContent`), /再点一次，放弃单人局/);
    const mine = M.accept(M.unpackDare(hash)); mine.rival = [-3, -3, -3, -3, -4]; mine.rounds = m.rounds; await seedMatch(mine); assert.match(await js(`document.querySelector('#versus').textContent`), /你 −15 分，朋友 −16 分，你赢了 1 分/); await layout('应战总榜', true); await shot('320-54应战总榜'); await sleep(520); await tap('#again-same'); assert.equal(await js(`JSON.parse(localStorage.getItem('${M.KEY}')).rival`), undefined);
    const again = M.redo(m); again.rounds = m.rounds; await seedMatch(again); assert.equal(await js(`!!document.querySelector('#dare')`), false); assert.equal(await js(`localStorage.getItem('quhua.best')`), null); await open('?b=3&head=0#c=2.zz', true); assert.match(await text(), /挑战用不了：链接不完整/);
  });
  await step('拖入、控制点、预览：从工具栏拖进画板，拖圆点改大小和角度，松手前能看到落点，滑出不放', async () => {
    await cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 568, deviceScaleFactor: 2, mobile: true }); await open('?seed=7&group=0'); await tap('#go'); await draw(); const ghost = () => js(`document.querySelectorAll('.ghost').length`), go = async (a, b, up = true) => { await touch('touchStart', ...a); for (const k of [.3, .7, 1]) await touch('touchMove', a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k); if (up) await touch('touchEnd'); await sleep(500); };
    const rect = await mid('[data-tool=rect]'); await go(rect, await cell(3, 3), false); assert.equal(await ghost(), 1); assert.equal(await count(), 0); assert.match(await js(`document.querySelector('#hint').textContent`), /松手就放/); await shot('320-60拖入预览'); await touch('touchEnd'); await sleep(90); assert.equal(await count(), 1); assert.equal(await ghost(), 0); assert.equal(await js(`document.querySelector('#used').textContent`), '1/8'); assert.equal(await js(`document.querySelector('[data-tool=rect]').getAttribute('aria-pressed')`), 'false');
    const a = await d0(), grip = await mid('.grip'); await shot('320-61控制点'); const r = await js(`(()=>{const e=document.querySelector('.grip').getBoundingClientRect(),b=document.querySelector('#ink path').getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]})()`); await go(grip, [r[0] + (grip[0] - r[0]) * 1.8, r[1] + (grip[1] - r[1]) * 1.8]); assert.notEqual(await d0(), a); assert.match(await js(`document.querySelector('#live').textContent`), /横矩形/); await tap('[data-do=undo]'); assert.equal(await d0(), a, '一次撤销就回去'); await tapCell(2.5, 2.5); const g2 = await mid('.grip'); await go(g2, [r[0] - (g2[1] - r[1]), r[1] + (g2[0] - r[0])]); assert.match(await js(`document.querySelector('#live').textContent`), /竖矩形/);
    await go(await mid('[data-tool=circle]'), [160, 60]); assert.equal(await count(), 1, '拖到画板外不放'); await tap('[data-tool=circle]'); await go(await cell(.5, .5), await cell(4.5, 4.5), false); assert.equal(await ghost(), 1); await touch('touchEnd'); await sleep(60); assert.equal(await count(), 2); await layout('拖入后');
  });
  await step('抬手前晃了一下，仍算点按；快速甩动后紧接着的点按不会丢', async () => {
    await open('?seed=7&group=0'); await tap('#go'); await draw(); const on = t => js(`document.querySelector('[data-tool=${t}]').getAttribute('aria-pressed')`), [x, y] = await mid('[data-tool=arc]');
    await touch('touchStart', x - 8, y); await touch('touchMove', x + 6, y); await touch('touchEnd'); await sleep(40); assert.equal(await on('arc'), 'true'); await tap('[data-tool=arc]'); assert.equal(await on('arc'), 'false');
    const c = await mid('[data-tool=circle]'), to = await cell(3, 1); await touch('touchStart', ...c); for (const k of [.3, .7, 1]) await touch('touchMove', c[0] + (to[0] - c[0]) * k, c[1] + (to[1] - c[1]) * k); await touch('touchEnd'); await sleep(80); assert.equal(await count(), 1); await tap('[data-tool=tri]'); assert.equal(await on('tri'), 'true');
  });
  await step('同词不同画：单人、双人应战，揭晓前看不到朋友的画，揭晓后和总榜并排；双人也能发挑战', async () => {
    const pic = [{ shape: 'circle', x: 3, y: 3, size: 3, rot: 0 }, { shape: 'tri', x: 3, y: 1, size: 2, rot: 0 }], twin = () => js(`document.querySelectorAll('.twin').length`), theirs = () => js(`[...document.querySelectorAll('.twin div:last-child path')].length`);
    const m = M.create({ mode: 'solo', seed: 31, head: 21 }); await open('?c=1&head=0' + M.packDare(m, [1, 1, 1, 1, 1], [pic, [], pic, pic, pic]), false); assert.match(await text(), /朋友怎么画同一个词/); await tap('#accept'); assert.doesNotMatch(await text(), /朋友/); await draw(); await tap('[data-tool=rect]'); await tapCell(2.5, 2.5); assert.equal(await js(`document.querySelectorAll('.twins').length`), 0); await toResult();
    assert.equal(await twin(), 1); assert.equal(await theirs(), 2); await layout('应战揭晓', true); await js(`document.querySelector('.twins').scrollIntoView({block:'center'})`); await shot('320-65同词不同画');
    const d = M.create({ mode: 'duo', seed: 8, cap: 3 }); for (let k = 0; k < 5; k++) { const g = M.open(d, k), own = {}; while (g.turn().stage === 'draw') { const { seat } = g.turn(), r = g.recorder(seat); own[seat] = r.view(0).target; r.act(0, { type: 'start' }); for (const p of pic) r.act(0, { type: 'add', ...p }, 500); r.act(0, { type: 'finish' }, 900); } while (g.turn().stage === 'guess') { const { seat } = g.turn(); g.guess(seat, own[1 - seat]); } d.rounds[k] = g.save(); }
    await seedMatch(d); await sleep(520); await js(`Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined});document.execCommand=()=>false`); await tap('#dare'); const sent = await js(`document.querySelector('#link').value`); assert.match(sent, /我们俩猜中 10\/10/); await layout('双人发挑战', true);
    await open('?c=2&head=0' + sent.slice(sent.indexOf('#')), false); assert.match(await text(), /找个搭档一起来[^]*猜中了 10\/10[^]*只用 3 件/); await layout('收到双人挑战', true); await shot('320-66双人挑战'); await tap('#accept'); assert.match(await text(), /请交给/); const got = JSON.parse(await js(`localStorage.getItem('${M.KEY}')`)); assert.deepEqual([got.mode, got.seed, got.cap, got.groups, got.rival], ['duo', 8, 3, d.groups, [2, 2, 2, 2, 2]]);
    const mine = M.accept(M.unpackDare(sent.slice(sent.indexOf('#')))); mine.rounds = d.rounds; await seedMatch(mine); assert.match(await text(), /你们猜中 10 次，朋友 10 次，打成平手/); assert.equal(await twin(), 10); assert.equal(await theirs(), 20); await layout('双人应战总榜', true); await js(`document.querySelector('.twins').scrollIntoView({block:'start'})`); await shot('320-67双人对照'); await sleep(520); await tap('[data-round="2"]'); assert.equal(await twin(), 2); assert.match(await text(), /这一轮你们猜中 2\/2，朋友 2\/2/); await layout('双人应战揭晓', true);
  });
  await step('脑洞词：双人和聚会能选，不盖掉自己写的词，不能发挑战', async () => {
    await open('?d=1', false); await js(`localStorage.setItem('quhua.bank','甲 乙 丙')`); await open('?d=2', true); await tap('[name=mode][value=party]'); await tap('[name=bank][value="2"]'); assert.equal(await js(`document.querySelector('#own').hidden&&!document.querySelector('#wild').hidden`), true); await layout('脑洞词设置', true); await js(`document.querySelector('#wild').scrollIntoView({block:'center'})`); await shot('320-68脑洞词'); await tap('#go'); await sleep(520); await tap('#take'); assert.match(await text(), /只给你看/); await layout('脑洞看词', true); await shot('320-69脑洞看词');
    const got = JSON.parse(await js(`localStorage.getItem('${M.KEY}')`)); assert.deepEqual(got.bank, W.WILD); assert.equal(await js(`localStorage.getItem('quhua.bank')`), '甲 乙 丙'); await draw(); await layout('脑洞作画'); await open('?d=3', true); assert.equal(await js(`document.querySelector('[name=bank]:checked').value`), '2');
  });
  for (const [w, h] of [[320, 568], [320, 480], [390, 844]]) await step(`快速编辑 ${w}×${h}：点黄点转 90°，点 ＋ 复制，拖近了贴齐；键盘 R、C 也行`, async () => {
    await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true }); await open('?seed=7&group=0'); await tap('#go'); await draw(); await tap('[data-tool=rect]'); await tapCell(1.5, 4.5); await sleep(260); const a = await d0();
    await layout('选中有两个点'); await shot(`${w}x${h}-80快速编辑`); await tap('.grip'); const b = await d0(); assert.notEqual(b, a); assert.match(await js(`document.querySelector('#live').textContent`), /竖矩形/); await tap('.grip'); await tap('.grip'); await tap('.grip'); assert.equal(await d0(), a, '转四次回到原样');
    await tap('.copy'); assert.equal(await count(), 2); await sleep(260); assert.equal(new Set(await js(`[...document.querySelectorAll('#ink path')].map(p=>p.getAttribute('d'))`)).size, 2); if (h < 520) await tap('[data-do=cancel]'); await tap('[data-do=undo]'); assert.equal(await count(), 1);
    await tapCell(1.5, 4.5); await js(`document.querySelector('#board').focus()`); const key = k => cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: 'Key' + k.toUpperCase(), text: k }); await key('r'); await sleep(40); assert.notEqual(await d0(), a); await key('c'); await sleep(260); assert.equal(await count(), 2);
    await tapCell(5.5, .5); await tap('[data-tool=circle]'); await tapCell(4.5, 1.5); await touch('touchStart', ...await cell(4.5, 1.5)); await touch('touchMove', ...await cell(3.6, 1.6)); await touch('touchMove', ...await cell(3.1, 1.6)); await sleep(80); assert.ok(await js(`document.querySelectorAll('.rail').length`) >= 1); await shot(`${w}x${h}-81对齐线`); await touch('touchEnd'); await sleep(40); assert.equal(await js(`document.querySelectorAll('.rail').length`), 0);
    for (let i = 0; i < 5; i++) { await js(`document.querySelector('#board').focus()`); await key('c'); await sleep(30); } assert.equal(await count(), 8); assert.equal(await js(`document.querySelectorAll('.copy').length`), 0, '满了就不给复制点'); await key('c'); await sleep(30); assert.match(await js(`document.querySelector('#hint').textContent`), /8 件用满了/);
  });
  await step('回放刚放完时的点击不会从头重放；徽章提示随步数变；看过的步数刷新不清零', async () => {
    await open('?seed=7&group=0'); await tap('[name=mode][value=duo]'); await tap('#go'); for (let k = 0; k < 2; k++) { await sleep(520); await tap('#take'); await draw(); for (const x of [1, 2, 3, 5]) { await tap('[data-tool=circle]'); await tapCell(x + .5 > 5.5 ? 5.5 : x + .5, 2.5); await sleep(230); } await hold('#finish', 850); }
    const step = () => js(`document.querySelector('#step').textContent`), race = () => js(`document.querySelector('#race').textContent`); assert.match(await race(), /第 2 步以前猜中，是秒懂搭档/); await layout('回放', true); await shot('320-82秒懂提示');
    await js(`new Promise(done=>{const f=()=>{if(/第 4 步/.test(document.querySelector('#step').textContent)){document.querySelector('#replay').click();done()}else setTimeout(f,5)};f()})`); assert.match(await step(), /第 4 步，共 4 步/); assert.match(await race(), /不必等放完/); await sleep(900); assert.match(await step(), /第 4 步/); await tap('#replay'); assert.match(await step(), /第 0 步/, '过一会儿再点才重放');
    await open('?x=9', true); await tap('#resume-match'); await sleep(520); await tap('#take'); assert.match(await race(), /不必等放完/, '看过全图，再进来不能算秒懂'); const w = await js(`[...document.querySelectorAll('[data-word]')].findIndex(b=>b.getAttribute('aria-disabled')==='false')`); await tap(`[data-word="${w}"]`); await sleep(600); await tap('#submit'); assert.match(await text(), /请交给/); assert.equal(JSON.parse(await js(`localStorage.getItem('${M.KEY}')`)).rounds[0].steps.includes(4), true);
  });
  await step('收笔确认框开着时到点：自动揭晓一次，确认键不再起作用；揭晓后刷新不重复计分', async () => {
    await open('?seed=7&group=0'); await tap('#go'); await draw(); await tap('[data-tool=rect]'); await tapCell(2.5, 2.5); await skip(40000); await hold('#finish', 250); assert.equal(await js(`document.querySelector('#ask').open`), true); await js(`window.__yes=document.querySelector('#ask-yes')`); await skip(6000); await sleep(200);
    assert.match(await text(), /时间到，你这轮/); assert.equal(await js(`document.querySelectorAll('dialog[open]').length`), 0); const before = await js(`localStorage.getItem('${M.KEY}')`); await js(`window.__yes.click()`); assert.match(await text(), /第 1 轮/); assert.equal(await js(`localStorage.getItem('${M.KEY}')`), before); const got = await js(`document.querySelector('.sum').innerText`);
    assert.equal(await js(`document.querySelectorAll('.talk .face').length`), 2); await layout('甲乙说话', true); await shot('320-83甲乙说话'); await open('?y=1', true); await tap('#resume-match'); assert.equal(await js(`document.querySelector('.sum').innerText`), got);
  });
  await step('每轮一变和神奇组合：首页说明，看词写明限制，不许旋转时转不动，挑战链接带着', async () => {
    const seed = [...Array(200).keys()].find(s => M.twistOf({ seed: s }, 0).still), circ = [...Array(200).keys()].find(s => (M.twistOf({ seed: s }, 0).kit || []).length === 1);
    await open(`?seed=${seed}&group=0`); await tap('[name=mode][value=duo]'); await tap('[name=cap][value=mix]'); await tap('[name=bank][value="3"]'); assert.match(await js(`document.querySelector('#picked').textContent`), /每轮一变、神奇组合/); await layout('每轮一变设置', true); await js(`document.querySelector('#cap-title').scrollIntoView({block:'start'})`); await shot('320-84每轮一变'); await tap('#go'); await sleep(520); await tap('#take'); assert.match(await text(), /神奇组合[^]*不许旋转/); await layout('神奇看词', true); await draw(); await tap('[data-tool=tri]'); await tapCell(2.5, 2.5); await sleep(260); const a = await d0(); await tap('.grip'); assert.equal(await d0(), a); assert.match(await js(`document.querySelector('#hint').textContent`), /不许旋转/); await tap('[data-do=rotate]'); assert.equal(await d0(), a); await layout('不许旋转');
    await open(`?seed=${circ}&group=0`); await tap('[name=mode][value=duo]'); await tap('[name=cap][value=mix]'); await tap('#go'); await sleep(520); await tap('#take'); assert.match(await text(), /只给圆一种图元/); await draw(); await tap('[data-tool=tri]'); assert.match(await js(`document.querySelector('#hint').textContent`), /只给圆/);
    const m = M.create({ mode: 'duo', seed: 6, mix: true }); await open('?z=1&head=0' + M.packDare(m, [1, 1, 1, 1, 1]), false); assert.match(await text(), /每轮换一个限制/);
  });
  await step('点一下就交：猜词不用确认，刚打开时的连点不算；收笔前说明得失', async () => {
    await open('?seed=7&group=0'); await tap('[name=quick][value="1"]'); await layout('首页选项', true); await tap('#go'); await draw(); await hold('#finish', 250); assert.match(await js(`document.querySelector('#stakes').innerText`), /猜了 0\/2 幅，还没猜甲和乙[^]*第一个收笔[^]*一幅都没猜，不会倒扣/); await layout('收笔得失'); await shot('320-62收笔得失'); await tap('#ask-no');
    const first = `[data-seat="1"].rival`, free = `[...document.querySelectorAll('.pick')].find(b=>b.getAttribute('aria-disabled')==='false')`; await js(`document.querySelector('${first}').click();${free}.click()`); assert.equal(await js(`document.querySelector('#sheet').open`), true); await sleep(400); await js(`${free}.click()`); assert.equal(await js(`document.querySelector('#sheet').open`), false); assert.match(await js(`document.querySelector('${first}').innerText`), /已猜/);
  });
  await step('极简局：角上写着用了几件，用满后不能再加，仍能改', async () => {
    await open('?seed=5&group=2'); await tap('[name=mode][value=duo]'); await tap('[name=cap][value="3"]'); await tap('#go'); await sleep(520); await tap('#take'); await draw(); for (const x of [1.5, 3.5, 5.5]) { await tap('[data-tool=circle]'); await tapCell(x, 2.5); } assert.equal(await js(`document.querySelector('#used').textContent`), '3/3'); assert.equal(await js(`[...document.querySelectorAll('.shapes [data-tool]')].every(b=>b.getAttribute('aria-disabled')==='true')`), true); await tap('[data-tool=tri]'); assert.match(await js(`document.querySelector('#hint').textContent`), /3 件用满了/); const a = await d0(); await tap('[data-do=bigger]'); assert.notEqual(await d0(), a); await shot('320-63极简满'); await tap('[data-do=remove]'); assert.equal(await js(`document.querySelector('[data-tool=tri]').getAttribute('aria-disabled')`), 'false');
  });
  for (const [w, h] of [[900, 600], [1280, 800]]) await step(`宽屏 ${w}×${h}：对手的画在左边放大，都在一屏内`, async () => {
    await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }); await open('?seed=7&group=0'); await tap('#go'); await draw(); await tap('[data-tool=tri]'); await tapCell(2.5, 2.5); await skip(9000); await layout('宽屏'); const b = await js(`(()=>{const f=s=>document.querySelector(s).getBoundingClientRect();return [f('.rival svg').width,f('.rivals').right,f('#board').left,f('#board').width]})()`); assert.ok(b[0] >= 130 && b[1] <= b[2] && b[3] >= 270, b.join()); await shot(`${w}-64宽屏`); await cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 568, deviceScaleFactor: 2, mobile: true });
  });
  /* 打完一局双人（每幅画两件，全猜中），返回存档。 */
  const wholeDuo = (o, pic) => { const d = M.create({ mode: 'duo', seed: 8, ...o }); for (let k = 0; k < 5; k++) { const g = M.open(d, k), own = {}; while (g.turn().stage === 'draw') { const { seat } = g.turn(), r = g.recorder(seat), v = r.view(0); own[seat] = v.target; r.act(0, { type: 'start' }); for (const [i, p] of pic.entries()) r.act(0, { type: 'add', ...p, ...v.kit && { shape: v.kit[i] } }, 500 + i); r.act(0, { type: 'finish' }, 900); } while (g.turn().stage === 'guess') { const { seat } = g.turn(); g.guess(seat, own[1 - seat]); } d.rounds[k] = g.save(); } return d; };
  const PIC = [{ shape: 'circle', x: 3, y: 3, size: 3, rot: 0 }, { shape: 'tri', x: 3, y: 1, size: 2, rot: 0 }];
  /* 打完一局聚会（每幅画两三件，第一个人猜错、第二个人猜中，第三幅没人猜中），返回存档。 */
  const wholeParty = o => { const m = M.create({ mode: 'party', seed: 8, names: ['小明', '欧阳阿花', '老王', '小丽'], laps: 1, ...o }); for (let k = 0; k < M.total(m); k++) { const g = M.open(m, k), r = g.recorder; r.act(0, { type: 'start' }); for (let i = 0; i < 2 + k % 2; i++) r.act(0, { type: 'add', shape: ['circle', 'tri', 'rect'][(i + k) % 3], x: 2 + i, y: 2 + k % 3 }, 500 + i); const free = m.names.map((_, i) => i).filter(i => !g.drawers.includes(i)), a = g.secret(); g.guess(free[0], (a + 1) % 6, 4000 + k * 1000); if (k !== 2) g.guess(free[1], a, 9000 + k * 1000); if (g.phase !== 'reveal') r.act(0, { type: 'finish' }, 30000); m.rounds[k] = g.save(); } return m; };
  await step('聚会册：打完收进来，每人一个称号，考考大家，换着看两本，几种画法，存图，删掉', async () => {
    const size = (w, h) => cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true }), C = need('../js/crowd.js'), E = need('../js/pact.js'), leaves = () => js(`JSON.parse(localStorage.getItem('quhua.crowds')||'[]').length`), press = async s => { await sleep(520); await tap(s); };
    /* 最后一幅只差一次抢答，猜完要自动收进来 */
    const m = wholeParty(), last = m.rounds[3], hit = last.guesses[1], half = { ...m, rounds: [...m.rounds.slice(0, 3), { ...last, t: last.guesses[0].t, guesses: last.guesses.slice(0, 1) }] }; assert.ok(M.valid(half));
    await open('?'); await tap('[name=mode][value=party]'); assert.equal(await js(`!!document.querySelector('#crowds')`), false); await js(`localStorage.setItem('${M.KEY}',${JSON.stringify(JSON.stringify(half))})`); await open('?', true); await tap('#resume-match'); await tap('#resume'); assert.equal(await leaves(), 0);
    await tap(`[data-buzz="${hit.seat}"]`); await sleep(400); await tap(`[data-choice="${hit.word}"]`); await tap('#answer'); await sleep(200); assert.match(await text(), /猜中了/); assert.equal(await leaves(), 1); await open('?', true); await tap('#resume-match'); assert.equal(await leaves(), 1, '刷新不重复收');
    const done = JSON.parse(await js(`localStorage.getItem('${M.KEY}')`)), kept = JSON.parse(await js(`localStorage.getItem('quhua.crowds')`))[0], fame = C.titles(kept); assert.deepEqual(await js(`[...document.querySelectorAll('.fame .spark')].map(e=>e.textContent).sort()`), fame.map(f => f.name).sort()); assert.match(await text(), /你们几个一起玩的第 1 局/); assert.deepEqual(C.scores(kept), M.standings(done).totals);
    await layout('聚会总榜有称号', true); await shot('320-100聚会总榜'); await press('#vote'); await press('[data-star="1"]'); assert.equal(await js(`JSON.parse(localStorage.getItem('quhua.crowds'))[0].s`), 1);
    const qs = C.quiz(kept); assert.ok(qs.length >= 3);
    for (const [w, h] of [[320, 454], [320, 568], [390, 844], [1280, 800]]) {
      await size(w, h); await press('#recall');
      for (const [k, q] of qs.entries()) { assert.ok((await text()).includes(q.ask)); assert.equal(await js(`document.querySelectorAll('#film path').length`), q.pieces.length); await layout(`考考大家 ${w}×${h} ${q.kind}`); await shot(`${w}x${h}-101考-${q.kind}`); await sleep(320); await tap(`[data-option="${k ? q.answer : (q.answer + 1) % q.options.length}"]`); assert.match(await js(`document.querySelector('#ask').textContent`), k ? /^✓ 对了/ : /^✗ 不对/); await layout(`答完 ${w}×${h}`); await tap('#submit'); }
      assert.match(await text(), new RegExp(`记得 ${qs.length - 1}/${qs.length}`)); await layout('考完', true); await press('#back'); assert.match(await text(), /每一幅/);
    }
    /* 再放进一局接力的六人局、一局双人的，还有画册，三本合着找几种画法 */
    await size(320, 568); const words = kept.w[0].split(' '), relay = C.of(wholeParty({ seed: 12, relay: true, laps: 2, names: ['一一', '二二二二', '三三', '四四', '五五五五', '六六'] }), '20251224'), duo = E.of(wholeDuo({ seed: 9 }, PIC), '20261230'); duo.w[0] = words[kept.a[0]];
    await js(`localStorage.setItem('quhua.crowds',JSON.stringify([${JSON.stringify(relay)},...JSON.parse(localStorage.getItem('quhua.crowds'))]));localStorage.setItem('quhua.mates',${JSON.stringify(JSON.stringify([duo]))})`);
    await press('#crowds'); assert.match(await text(), /哪一班人[^]*一起玩了 1 局，画了 4 幅，认出 3 幅/); await layout('聚会册', true); await shot('320-102聚会册'); await js(`document.querySelectorAll('[name=crew]')[1].click()`); assert.match(await text(), /2025年12月24日/); await press('[data-leaf]'); assert.equal(await js(`document.querySelectorAll('.gallery svg').length`), 12); assert.match(await text(), /一一和二二二二画/); assert.ok(await js(`document.querySelectorAll('.gallery path.c1').length`) > 0, '接力的颜色分得开'); await layout('翻看接力局', true); await shot('320-103翻看接力局');
    await press('#poster'); await sleep(200); await layout('旧局战绩图', true); const r = await js(`(()=>{const i=document.querySelector('.poster');return [i.alt,i.src]})()`); assert.match(r[0], /一一和二二二二画/); writeFileSync(path.join(SHOTS, '战绩图-聚会册.png'), Buffer.from(r[1].split(',')[1], 'base64')); await tap('#posterbox [data-close]'); await press('#back');
    await press('#revisit'); assert.match(await text(), /旧画重猜 1\/5/); await layout('聚会旧画重猜'); for (let k = 0; k < 5; k++) { await sleep(320); await tap('[data-option="0"]'); await tap('#submit'); } await press('#back');
    await js(`document.querySelector('[name=shelf][value=duo]').click()`); assert.match(await text(), /默契册[^]*10 次里猜中/); await layout('换到默契册', true); await press('#kinds'); assert.match(await text(), /同一个词，几种画法/); assert.ok(await js(`document.querySelectorAll('.kind')[0].querySelectorAll('svg').length`) >= 2); assert.ok((await text()).includes(words[kept.a[0]])); await layout('几种画法', true); await shot('320-104几种画法');
    await press('[data-kind]'); await sleep(200); await layout('几种画法的图', true); const p = await js(`(()=>{const i=document.querySelector('.poster');return [i.alt,i.src]})()`); assert.match(p[0], /几种画法/); writeFileSync(path.join(SHOTS, '几种画法.png'), Buffer.from(p[1].split(',')[1], 'base64')); await tap('#posterbox [data-close]'); await press('#back'); assert.match(await text(), /^默契册/);
    await js(`document.querySelector('[name=shelf][value=party]').click()`); await press('[data-leaf]'); await press('#drop'); assert.equal(await leaves(), 2, '删掉要点两次'); await tap('#drop'); assert.equal(await leaves(), 1); await open('?', true); await tap('#move'); assert.match(await text(), /聚会册 1 局/);
  });
  await step('默契册：双人写名字，打完收进来，考考我们，翻旧画，存图，删掉', async () => {
    const size = (w, h) => cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true }), E = need('../js/pact.js'), leaves = () => js(`JSON.parse(localStorage.getItem('quhua.mates')||'[]').length`), press = async s => { await sleep(520); await tap(s); };
    await open('?seed=5&group=2'); await tap('[name=mode][value=duo]'); assert.equal(await js(`!!document.querySelector('#mates')`), false); for (const [i, t] of [[0, '小明'], [1, '小明']]) { await tap('#pair-' + i); await cdp('Input.insertText', { text: t }); }
    assert.match(await text(), /有两个人都叫“小明”/); assert.equal(await js(`document.querySelector('#go').disabled`), true); await layout('双人名字', true); await js(`document.querySelector('#pair-1').select()`); await cdp('Input.insertText', { text: '欧阳阿花' }); await shot('320-90双人名字');
    await tap('#go'); assert.match(await text(), /请交给\s*● 小明/); assert.deepEqual(JSON.parse(await js(`localStorage.getItem('${M.KEY}')`)).names, ['小明', '欧阳阿花']);
    /* 最后一轮只差一次猜词，猜完要自动收进来 */
    const d = wholeDuo({ names: ['小明', '欧阳阿花'], bank: undefined }, PIC), last = d.rounds[4].guesses[1], half = { ...d, rounds: [...d.rounds.slice(0, 4), { ...d.rounds[4], guesses: d.rounds[4].guesses.map((g, i) => i === 0 ? null : g) }] }; assert.ok(M.valid(half));
    await js(`localStorage.setItem('${M.KEY}',${JSON.stringify(JSON.stringify(half))})`); await open('?', true); assert.deepEqual(await js(`[0,1].map(i=>document.querySelector('#pair-'+i).value)`), ['小明', '欧阳阿花']); await tap('#resume-match'); await press('#take'); assert.equal(await leaves(), 0); await tap(`[data-word="${d.rounds[4].guesses[0]}"]`); await press('#submit'); assert.match(await text(), /这一轮猜中 2\/2/); assert.equal(await leaves(), 1);
    await open('?', true); await tap('#resume-match'); assert.equal(await leaves(), 1, '刷新不重复收'); assert.match(await text(), /你们一起玩的第 1 局/); await layout('总榜有考考我们', true); await shot('320-91总榜');
    await press('#vote'); await press('[data-star="2"]'); assert.equal(await js(`JSON.parse(localStorage.getItem('quhua.mates'))[0].s`), 2);
    const rec = E.of({ ...d, star: { k: 1, seat: 0 } }, '20261231'), qs = E.quiz(rec); assert.equal(qs.length, 5);
    for (const [w, h] of [[320, 454], [320, 568], [390, 844], [1280, 800]]) {
      await size(w, h); await press('#recall');
      for (const [k, q] of qs.entries()) {
        assert.ok((await text()).includes(q.ask)); assert.equal(await js(`document.querySelectorAll('#film path').length`), q.pieces.length); await layout(`考考我们 ${w}×${h} ${q.kind}`); if (w !== 1280 || !k) await shot(`${w}x${h}-92考-${q.kind}`); await tap('#submit'); assert.ok((await text()).includes(q.ask), '没答不能走'); await sleep(320);
        const i = k ? q.answer : (q.answer + 1) % q.options.length; await tap(`[data-option="${i}"]`); await tap(`[data-option="${q.answer}"]`); assert.match(await js(`document.querySelector('#ask').textContent`), k ? /^✓ 对了/ : /^✗ 不对/); assert.equal(await js(`document.querySelectorAll('#film path').length`), q.all.length); await layout(`答完 ${w}×${h}`); if (!k) await shot(`${w}x${h}-93答错`); await tap('#submit');
      }
      assert.match(await text(), /记得 4\/5/); await layout('考完', true); if (w < 400) await shot(`${w}x${h}-94考完`); await press('#back'); assert.match(await text(), /最佳拍档/);
    }
    await size(320, 568); const more = E.of(wholeDuo({ seed: 9 }, PIC), '20251224'); await js(`localStorage.setItem('quhua.mates',JSON.stringify([${JSON.stringify(more)},...JSON.parse(localStorage.getItem('quhua.mates'))]))`);
    await press('#mates'); assert.match(await text(), /和谁一起[^]*一起玩了 1 局，10 次里猜中 10 次/); await layout('默契册', true); await shot('320-95默契册'); await js(`document.querySelectorAll('[name=crew]')[1].click()`); assert.match(await text(), /2025年12月24日/); await js(`document.querySelectorAll('[name=crew]')[0].click()`);
    await press('[data-leaf]'); assert.equal(await js(`document.querySelectorAll('.gallery svg').length`), 10); assert.match(await text(), /★ /); await layout('翻看一局', true); await shot('320-96翻看一局'); await press('#poster'); await sleep(200); await layout('旧局战绩图', true); const r = await js(`(()=>{const i=document.querySelector('.poster');return [i.alt,i.src]})()`); assert.match(r[0], /小明画，猜中了/); writeFileSync(path.join(SHOTS, '战绩图-默契册.png'), Buffer.from(r[1].split(',')[1], 'base64')); await tap('#posterbox [data-close]');
    await tap('#back'); await press('#revisit'); assert.match(await text(), /旧画重猜 1\/5/); await layout('旧画重猜'); for (let k = 0; k < 5; k++) { await sleep(320); await tap('[data-option="0"]'); await tap('#submit'); } await layout('重猜完', true); await press('#again'); assert.match(await text(), /旧画重猜 1\/5/);
    await open('?', true); await tap('#mates'); await press('[data-leaf]'); await press('#drop'); assert.equal(await leaves(), 2, '删掉要点两次'); await tap('#drop'); assert.equal(await leaves(), 1); assert.match(await text(), /玩家一和玩家二/); await press('[data-leaf]'); await press('#drop'); await tap('#drop'); assert.equal(await js(`!!document.querySelector('#go')&&!document.querySelector('#mates')`), true, '删光回首页');
    await js(`localStorage.setItem('quhua.pair','["<b>x","y"]')`); await open('?', true); assert.equal(await js(`document.querySelector('#pair-0').value`), '<b>x'); await tap('[name=mode][value=duo]'); await tap('#go'); if (await js(`!!document.querySelector('#go')`)) await tap('#go'); assert.match(await text(), /请交给\s*● <b>x/);
  });
  await step('限定图元：双人选了以后，看词页写明给哪两种，别的点不动也拖不动，刷新后选项还在', async () => {
    await cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 568, deviceScaleFactor: 2, mobile: true }); await open('?seed=5&group=2'); await tap('[name=mode][value=duo]'); await tap('[name=cap][value=kit]'); await layout('限定图元设置', true); await js(`document.querySelector('#cap-title').scrollIntoView({block:'start'})`); await shot('320-70限定图元设置'); await tap('#go'); await sleep(520); await tap('#take');
    const kit = M.kitOf({ seed: 5 }, 0), name = s => need('../js/shapes.js').SHAPES[s].name; assert.match(await text(), new RegExp(`只给${kit.map(name).join('和')}两种图元`)); await layout('限定看词', true); await draw();
    assert.deepEqual(await js(`[...document.querySelectorAll('.shapes [data-tool]')].filter(b=>b.getAttribute('aria-disabled')==='false').map(b=>b.dataset.tool)`), kit); const no = ['circle', 'line', 'tri', 'rect', 'arc'].find(s => !kit.includes(s)); await tap(`[data-tool=${no}]`); await tapCell(2.5, 2.5); assert.equal(await count(), 0); assert.match(await js(`document.querySelector('#hint').textContent`), /这一幅只给/);
    const a = await mid(`[data-tool=${no}]`), b = await cell(3, 3); await touch('touchStart', ...a); for (const k of [.4, .8, 1]) await touch('touchMove', a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k); await touch('touchEnd'); await sleep(90); assert.equal(await count(), 0, '拖也放不下'); await tap(`[data-tool=${kit[0]}]`); await tapCell(2.5, 2.5); assert.equal(await count(), 1); await layout('限定作画'); await shot('320-71限定作画');
    await open('?', true); assert.equal(await js(`document.querySelector('[name=cap]:checked').value`), 'kit');
  });
  for (const [w, h, n] of [[320, 568, 4], [390, 844, 6]]) await step(`两人接力 ${w}×${h}，${n} 人：两人先后看词，轮流各放一件，颜色分得清，画的两人没有抢答键，都得分`, async () => {
    await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true }); await open('?'); await tap('[name=mode][value=party]'); await tap('#more'); await tap('[name=heads][value="3"]'); assert.equal(await js(`document.querySelector('[name=relay][value="1"]').disabled`), true); assert.match(await text(), /满 4 个人才能接力/); await tap(`[name=heads][value="${n}"]`); await js(`(()=>{const i=document.querySelector('#name-1');i.value='欧阳小美';i.dispatchEvent(new Event('input'))})()`); await tap('[name=relay][value="1"]'); await layout('接力设置', true); await js(`document.querySelector('#relay-title').scrollIntoView({block:'center'})`); await shot(`${w}-72接力设置`); await tap('#go');
    await sealed('接力交接一'); assert.match(await text(), /玩家一和欧阳小美接力来画/); await sleep(520); await tap('#take'); const word = await js(`[...document.querySelectorAll('.word')].findIndex(e=>e.classList.contains('mine'))`); assert.match(await text(), /你和欧阳小美要画的是[^]*玩家一先放/); await layout('接力看词一', true); await shot(`${w}-73接力看词`); await sleep(520); await tap('#draw');
    await sealed('接力交接二'); assert.match(await text(), /请交给\s*▲ 欧阳小美/); await sleep(520); await tap('#take'); assert.equal(await js(`[...document.querySelectorAll('.word')].findIndex(e=>e.classList.contains('mine'))`), word); await setHidden(true); await setHidden(false); await sealed('离开后从头看'); assert.match(await text(), /请交给\s*● 玩家一/); await sleep(520); await tap('#take'); await sleep(520); await tap('#draw'); await sleep(520); await tap('#take'); await sleep(520); await tap('#draw'); await skip(3000);
    const turn = () => js(`document.querySelector('#turn').textContent`), inkOf = i => js(`getComputedStyle(document.querySelectorAll('#ink path')[${i}]).stroke`); assert.equal(await turn(), '● 玩家一'); assert.deepEqual(await js(`[...document.querySelectorAll('[data-buzz]')].map(b=>+b.dataset.buzz)`), [...Array(n).keys()].slice(2)); await tap('[data-tool=rect]'); await tapCell(2.5, 4.5); assert.equal(await turn(), '▲ 欧阳小美'); assert.match(await js(`document.querySelector('#hint').textContent`), /轮到欧阳小美放/); await tap('[data-do=bigger]'); assert.equal(await turn(), '▲ 欧阳小美'); await tap('[data-do=cancel]'); assert.match(await js(`document.querySelector('#hint').textContent`), /轮到欧阳小美放一件/); await layout('接力作画'); assert.ok(await js(`document.querySelector('#board').getBoundingClientRect().width/6.2`) >= 44);
    await tap('[data-tool=tri]'); await tapCell(2.5, 1.5); assert.equal(await turn(), '● 玩家一'); assert.notEqual(await inkOf(0), await inkOf(1)); await shot(`${w}-74接力作画`); await open('?', true); await tap('#resume-match'); await tap('#resume'); assert.equal(await turn(), '● 玩家一', '刷新后轮次不变');
    await tap('[data-buzz="3"]'); await sleep(400); assert.match(await js(`document.querySelector('#buzz').innerText`), /你、玩家一和欧阳小美各得 2 分/); await tap(`[data-choice="${word}"]`); await layout('接力抢答'); await tap('#answer'); await sleep(200); assert.match(await text(), /玩家四猜中了，和玩家一、欧阳小美各得 2 分[^]*玩家一放了 1 件，欧阳小美放了 1 件/); await layout('接力揭晓', true); await shot(`${w}-75接力揭晓`);
    await sleep(520); await tap('[data-film]'); await tap('#roll'); await js(`(()=>{const b=document.querySelector('.scrub');b.value=1;b.oninput()})()`); assert.match(await js(`document.querySelector('.caption').textContent`), /玩家一放上矩形/); await layout('接力过程', true); await tap('#filmbox [data-close]'); await tap('#next'); assert.match(await text(), /请交给\s*▲ 欧阳小美[^]*和玩家三接力/);
  });
  await step('最妙的一幅：双人和接力局打完能选，能换，刷新还在，战绩图上标出来；单人没有', async () => {
    await cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 568, deviceScaleFactor: 2, mobile: true }); const p = M.create({ mode: 'party', seed: 12, names: ['欧阳小美', '老王', '阿珍', '小李'], laps: 1, relay: true });
    for (let k = 0; k < 4; k++) { const g = M.open(p, k), r = g.recorder; r.act(0, { type: 'start' }); if (k) PIC.forEach((x, i) => r.act(0, { type: 'add', ...x }, 500 + i)); g.guess((k + 2) % 4, g.secret(), 5000); p.rounds[k] = g.save(); }
    for (const [m, n] of [[p, 3], [wholeDuo({ kit: true }, PIC), 10]]) {
      await seedMatch(m); await sleep(520); await tap('#vote'); assert.equal(await js(`document.querySelectorAll('[data-star]').length`), n, '没落笔的不列'); await layout('选最妙', true); await shot(`320-76选最妙${m.mode}`); await sleep(520); await tap('[data-star="1"]'); assert.match(await text(), /大家选的最妙一幅/); await layout('选好了', true); await js(`document.querySelector('#star').scrollIntoView({block:'start'})`); await shot(`320-77最妙${m.mode}`);
      await sleep(520); await tap('#vote'); await sleep(520); await tap('[data-star="2"]'); const star = JSON.parse(await js(`localStorage.getItem('${M.KEY}')`)).star; assert.deepEqual(star, m.mode === 'duo' ? { k: 1, seat: 0 } : { k: 3, seat: 3 }); await open('?', true); await tap('#resume-match'); assert.equal(await js(`document.querySelectorAll('.memory.star').length`), 1);
      await sleep(520); await tap('#poster'); await sleep(200); const r = await js(`(()=>{const i=document.querySelector('.poster');return [i.alt,i.src]})()`); assert.equal(r[0].match(/★ /g).length, 1); writeFileSync(path.join(SHOTS, `战绩图-最妙-${m.mode}.png`), Buffer.from(r[1].split(',')[1], 'base64')); await tap('#posterbox [data-close]');
    }
    const s = M.create({ mode: 'solo', seed: 3 }); for (let k = 0; k < 5; k++) { const g = M.open(s, k); g.act(0, { type: 'start' }); g.advanceTo(45000); s.rounds[k] = g.save(); } await seedMatch(s); assert.equal(await js(`!!document.querySelector('#vote')`), false);
    const mine = M.accept(M.unpackDare(M.packDare(s, [1, 1, 1, 1, 1], Array(5).fill(PIC)))); mine.rounds = s.rounds; const two = wholeDuo({}, PIC), pair = M.accept(M.unpackDare(M.packDare(two, [1, 1, 1, 1, 1], Array(10).fill(PIC)))); pair.rounds = two.rounds;
    for (const [m, n] of [[mine, 10], [pair, 20]]) { await seedMatch(m); await sleep(520); await tap('#poster'); await sleep(200); await layout('对照战绩图', true); const r = await js(`(()=>{const i=document.querySelector('.poster');return [i.alt,i.src]})()`); assert.equal(r[0].split('；').length, n); assert.equal(r[0].match(/朋友画的/g).length, n / 2); writeFileSync(path.join(SHOTS, `战绩图-对照-${m.mode}.png`), Buffer.from(r[1].split(',')[1], 'base64')); await tap('#posterbox [data-close]'); }
  });
  for (const [w, h] of [[900, 600], [1280, 800]]) await step(`宽屏 ${w}×${h}：聚会的词和抢答键在左，双人画板放大，回放和词并排`, async () => {
    await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }); const at = s => js(`(()=>{const r=document.querySelector('${s}').getBoundingClientRect();return [r.left,r.right,r.width,r.height]})()`);
    await open('?seed=7&group=0'); await tap('[name=mode][value=party]'); await tap('[name=heads][value="6"]'); await tap('#go'); await sleep(520); await tap('#take'); await sleep(520); await tap('#draw'); await skip(3000); await tap('[data-tool=tri]'); await tapCell(2.5, 2.5); await layout('宽屏聚会'); const b = await at('#board'); assert.ok((await at('.buzzers'))[1] <= b[0] && (await at('.peek'))[1] <= b[0] && b[2] >= h * .55, b.join()); await shot(`${w}-78宽屏聚会`); await tap('#across'); await layout('宽屏转过去');
    await open('?seed=7&group=0'); await tap('[name=mode][value=duo]'); await tap('#go'); for (let i = 0; i < 2; i++) { await sleep(520); await tap('#take'); await draw(); await tap('[data-tool=tri]'); await tapCell(2.5, 2.5); if (!i) { await layout('宽屏双人'); assert.ok((await at('#board'))[2] >= 290); await shot(`${w}-79宽屏双人`); } await hold('#finish', 850); }
    await sleep(900); await layout('宽屏回放'); assert.ok((await at('#film .big'))[1] <= (await at('.picks'))[0]); await shot(`${w}-80宽屏回放`); await cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 568, deviceScaleFactor: 2, mobile: true });
  });
  await step('每日一题：首页能进，只有一轮，成绩只记一次，能发给朋友；重画不记', async () => {
    const day = M.dayKey(new Date()), d = M.daily(day), saved = () => js(`localStorage.getItem('quhua.daily')`); await open('?'); await layout('每日首页', true); await shot('320-90每日首页'); await tap('#today'); assert.match(await text(), /每日一题，\d+月\d+日/); assert.match(await text(), new RegExp(W.GROUPS[d.groups[0]].name)); await layout('每日看题', true);
    await draw(); await tap('[data-tool=circle]'); await tapCell(2.5, 2.5); await open('?e=1', true); assert.match(await js(`document.querySelector('#today').textContent`), /接着玩今天的题/); await tap('#today'); assert.match(await js(`document.querySelector('#pause').innerText`), /已暂停|接着玩/); await tap('#resume'); assert.equal(await count(), 1); await toResult();
    const log = JSON.parse(await saved()), n = log.days[day]; assert.equal(typeof n, 'number'); await layout('每日揭晓', true); await tap('#next'); assert.match(await text(), /这道题你得了/); assert.match(await js(`document.querySelector('#streak').textContent`), /今天的题做完了/); await layout('每日成绩', true); await shot('320-91每日成绩'); await sleep(520);
    await js(`Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined});document.execCommand=()=>false`); await tap('#dare'); const sent = await js(`document.querySelector('#link').value`); assert.match(sent, /#t=2\.\d{8}\./); await tap('[data-round="0"]'); assert.match(await text(), /甲画的是/); await sleep(520); await tap('#next'); await sleep(520); await tap('#poster'); assert.equal(await js(`document.querySelector('#posterbox').open`), true); await shot('320-92每日战绩图'); await js(`document.querySelector('#posterbox').close()`);
    const before = await saved(); await tap('#again-same'); await draw(); await toResult(); await tap('#next'); assert.match(await text(), /重画得了[^]*不记成绩/); assert.equal(await js(`!!document.querySelector('#dare')`), false); assert.equal(await saved(), before); await layout('每日重画', true);
    await open('?e=2', true); assert.match(await text(), /今天得了 [^]*连着玩了 1 天/); await tap('#today'); assert.match(await text(), /这道题你得了/);
    const hash = sent.slice(sent.indexOf('#')); await open('?e=3&head=0' + hash, true); assert.match(await text(), /每日一题，朋友拿了[^]*你拿了/); await layout('都玩过的挑战', true); await tap('#accept'); assert.match(await text(), /和朋友打成平手/); assert.equal(await js(`document.querySelectorAll('.twin').length`), 1); await layout('每日对照', true); await shot('320-93每日对照');
    await open('?e=4&head=0' + hash, false); assert.match(await text(), /同一道题，只玩一轮/); assert.equal(await js(`!!document.querySelector('#today')`), false); await tap('#accept'); assert.doesNotMatch(await text(), /朋友/); await draw(); await toResult(); assert.match(await js(`document.querySelector('#versus').textContent`), /你 .+，朋友 /); assert.equal(await js(`document.querySelectorAll('.twin').length`), 1); assert.ok(day in JSON.parse(await saved()).days, '应战也算今天的成绩');
    await open('?e=5', false); await js(`{const d=n=>{const t=new Date();t.setDate(t.getDate()-n);return QH.match.dayKey(t)};localStorage.setItem('quhua.daily',JSON.stringify({days:{[d(1)]:2,[d(2)]:-1,[d(4)]:0,x:1}}))}`); await open('?e=6', true); assert.match(await text(), /你已经连着玩了 2 天/);
  });
  await step('往日的题：月历能翻，补做不算连续，看得到当时的画；零点前开始的仍算当天；朋友发来往日的题能对照', async () => {
    const ago = n => { const t = new Date(); t.setDate(t.getDate() - n); return M.dayKey(t); }, log = () => js(`JSON.parse(localStorage.getItem('quhua.daily'))`), y = ago(1), pick = async k => { for (let i = 0; i < 3 && !await js(`!!document.querySelector('[data-day="${k}"]')`); i++) await tap('[data-turn="-1"]'); await tap(`[data-day="${k}"]`); };
    await open('?'); await js(`localStorage.setItem('quhua.daily',JSON.stringify({days:{${ago(2)}:3,${ago(3)}:-1}}))`); await open('?k=1', true); await tap('#days'); await layout('月历', true); await shot('320-100月历'); assert.match(await js(`document.querySelector('#daysbox').innerText`), /当天玩过 2 天，最长连着 2 天/);
    await pick(ago(2)); assert.match(await js(`document.querySelector('#day').innerText`), /得了 \+3 分[^]*没有留下来/); await pick(y); assert.match(await js(`document.querySelector('#day').innerText`), /还没玩，可以补做/); await layout('月历选中', true); await shot('320-101补做');
    await tap('#dayplay'); assert.match(await text(), new RegExp('每日一题，' + M.dayName(y))); await draw(); await tap('[data-tool=circle]'); await tapCell(2.5, 2.5); await open('?k=2', true); await tap('#days'); await pick(y); assert.match(await js(`document.querySelector('#dayplay').textContent`), /接着玩/); await tap('#dayplay'); await tap('#resume'); assert.equal(await count(), 1); await toResult(); await tap('#next');
    assert.match(await text(), /这是补做的，不算/); await layout('补做成绩', true); const d = await log(); assert.ok(y in d.late); assert.equal(y in d.days, false); assert.ok(d.games[y].late);
    await sleep(520); await js(`Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined});document.execCommand=()=>false`); await tap('#dare'); const sent = await js(`document.querySelector('#link').value`), hash = sent.slice(sent.indexOf('#')); await tap('#days'); await pick(y); assert.match(await js(`document.querySelector('#day').innerText`), /补做的/); assert.equal(await js(`document.querySelectorAll('#day svg path').length`), 1); await layout('月历里的画', true); await shot('320-102月历里的画'); await tap('#dayview'); assert.match(await text(), /这道题你得了/);
    await open('?k=3&head=0' + hash, true); assert.match(await text(), /你拿了/); await tap('#accept'); assert.equal(await js(`document.querySelectorAll('.twin').length`), 1);
    await open('?k=4&head=0' + hash, false); await tap('#accept'); await draw(); await toResult(); assert.ok(y in (await log()).late, '应战往日的题也记成补做');
    const m = M.daily(y), g = M.open(m, 0); g.act(0, { type: 'start' }); g.advanceTo(1000); m.rounds = [g.save()]; await open('?k=5', false); await js(`localStorage.setItem('${M.KEY}',${JSON.stringify(JSON.stringify(m))})`); await open('?k=6', true); await tap('#resume-match'); await tap('#resume'); await toResult(); assert.ok(y in (await log()).days, '零点前开始的算当天');
    const solo = M.create({ mode: 'solo', seed: 7, head: 0 }), h = M.open(solo, 0); h.act(0, { type: 'start' }); solo.rounds = [h.save()]; await js(`localStorage.setItem('${M.KEY}',${JSON.stringify(JSON.stringify(solo))})`); await open('?k=7', true); await tap('#days'); await pick(ago(4)); await tap('#dayplay'); assert.match(await js(`document.querySelector('#dayplay').textContent`), /再点一次，放弃单人局/); await layout('放弃确认', true); await tap('#dayplay'); assert.match(await text(), /每日一题/);
  });
  await step('首页收起：默认只留要紧的，写明选了什么；收着时缺词也有提示，收到词库自动展开', async () => {
    for (const [w, h] of [[320, 568], [390, 844]]) { await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true }); await open('?'); assert.equal(await js(`document.querySelector('#extra').hidden`), true); await layout('收起', true); await shot(`${w}-103首页收起`); }
    assert.match(await js(`document.querySelector('#picked').textContent`), /限时、猜词方式、限定图元/); await tap('[name=pace][value="2"]'); await tap('[name=trio][value="1"]'); await tap('#more'); assert.equal(await js(`document.querySelector('#picked').textContent`), '已选：慢速 90 秒、限定图元'); assert.equal(await js(`document.querySelector('#more').getAttribute('aria-expanded')`), 'false');
    await tap('[name=mode][value=duo]'); await tap('[name=bank][value="1"]'); await tap('#more'); assert.match(await js(`document.querySelector('#names-note').textContent`), /自己出词：至少要/); assert.equal(await js(`document.querySelector('#go').disabled`), true); await layout('收起缺词', true); await tap('#more'); assert.equal(await js(`document.querySelector('#names-note').textContent`), ''); await tap('[name=mode][value=party]'); await layout('聚会展开', true); await tap('[name=bank][value=""]'); await tap('#more'); await layout('聚会收起', true); await shot('390-104聚会收起');
    await open('?m=1&head=0' + M.packBank(['一', '二', '三', '四', '五', '六']), false); assert.equal(await js(`document.querySelector('#extra').hidden`), false); assert.equal(await js(`document.querySelector('#words').value`), '一 二 三 四 五 六');
  });
  await step('教机器认画法：没猜中时能教，下一局带上；太像别的词不收；能翻看和忘掉', async () => {
    const m = M.create({ mode: 'solo', seed: 7, head: 0, first: 0 }), g = M.open(m, 0), w = g.view(0).target, name = W.GROUPS[0].words[w].name, odd = [['tri', 1, 1, 2, 180], ['circle', 5, 1, 1.5, 0], ['arc', 1, 5, 2, 90], ['rect', 4.5, 4.5, 2.5, 45]], put = (game, list, t) => { game.act(0, { type: 'start' }); game.advanceTo(0); for (const [shape, x, y, size, rot] of list) game.act(0, { type: 'add', shape, x, y, size, rot }, t); game.advanceTo(game.view(0).limit); };
    put(g, odd, 42000); m.rounds = [g.save()]; await open('?', false); await js(`localStorage.setItem('${M.KEY}',${JSON.stringify(JSON.stringify(m))})`); await open('?f=1', true); assert.equal(await js(`document.querySelector('#book').hidden`), true); await tap('#resume-match'); await layout('可以教', true); await sleep(520); await tap('#teach'); assert.match(await js(`document.querySelector('#taught').textContent`), new RegExp('记住了[^]*' + name)); await layout('教过', true); await js(`document.querySelector('#taught').scrollIntoView({block:'center'})`); await shot('320-94教过');
    const kept = JSON.parse(await js(`localStorage.getItem('quhua.book')`)); assert.deepEqual(kept.map(b => [b.g, b.w]), [['yard', name]]); await open('?f=2&seed=7&group=0', true); assert.match(await js(`document.querySelector('#book').textContent`), /（1）/); await layout('有画法本的首页', true); await tap('#book'); await layout('画法本', true); await shot('320-95画法本'); await tap('[data-close]'); await tap('#go'); await tap('#go');
    assert.deepEqual(JSON.parse(await js(`localStorage.getItem('${M.KEY}')`)).taught, [[0, w, kept[0].p]]); await draw(); await js(`document.querySelector('#quit').click()`); await tap('#leave');
    const again = M.create({ mode: 'solo', seed: 7, head: 0, first: 0, book: kept }), h = M.open(again, 0); put(h, odd, 5000); assert.equal(h.view(0).score.seats[0].items.find(i => i.kind === 'left').caught, 2); again.rounds = [h.save()]; await js(`localStorage.setItem('${M.KEY}',${JSON.stringify(JSON.stringify(again))})`); await open('?f=3', true); await tap('#resume-match'); assert.equal(await js(`!!document.querySelector('#teach')`), false); await sleep(520); await tap('[data-why="0"]'); assert.match(await js(`document.querySelector('#why').innerText`), /你教的/); await layout('依据里有教过的', true); await js(`document.querySelector('.looks').scrollIntoView({block:'end'})`); await shot('320-96你教的');
    await open('?f=4', true); await tap('#book'); await tap('[data-forget]'); assert.match(await js(`document.querySelector('#bookbox').innerText`), /都忘掉了/); await tap('[data-close]'); assert.equal(await js(`document.querySelector('#book').hidden`), true);
    const bad = M.create({ mode: 'solo', seed: 7, head: 0, first: 0 }), b = M.open(bad, 0), other = (w + 1) % 6; put(b, W.GROUPS[0].words[other].protos[0], 1000); bad.rounds = [b.save()]; await js(`localStorage.setItem('${M.KEY}',${JSON.stringify(JSON.stringify(bad))})`); await open('?f=5', true); await tap('#resume-match'); await sleep(520); await tap('#teach'); assert.match(await js(`document.querySelector('#taught').textContent`), new RegExp('机器认识的' + W.GROUPS[0].words[other].name + '有.*反而会认错')); assert.equal(await js(`localStorage.getItem('quhua.book')||'[]'`), '[]');
  });
  await step('单人限定图元：看题页写明三种，别的点不动，最好成绩另记，刷新后选项还在', async () => {
    await open('?seed=7'); await tap('[name=trio][value="1"]'); await layout('单人限定首页', true); await tap('#go'); const m = M.create({ mode: 'solo', seed: 7, head: 0, kit: true }), { kit } = M.soloKit(m, 0), not = ['circle', 'line', 'tri', 'rect', 'arc'].filter(s => !kit.includes(s)); assert.match(await text(), /只给.+三种图元/); await layout('单人限定看题', true); await shot('320-97限定看题'); await draw();
    assert.deepEqual(await js(`[...document.querySelectorAll('.shapes [data-tool][aria-disabled=true]')].map(b=>b.dataset.tool)`), not); await tap(`[data-tool=${not[0]}]`); await tapCell(2.5, 2.5); assert.equal(await count(), 0); await tap(`[data-tool=${kit[0]}]`); await tapCell(2.5, 2.5); assert.equal(await count(), 1); await layout('单人限定作画'); await shot('320-98限定作画'); await toResult(); await tap('[data-why="0"]'); assert.match(await js(`document.querySelector('#why').innerText`), /只用.+，机器认识的/);
    for (let k = 0; k < 5; k++) { const g = M.open(m, k); g.act(0, { type: 'start' }); g.advanceTo(G.LIMIT); m.rounds[k] = g.save(); } await open('?h=1', false); await js(`localStorage.setItem('${M.KEY}',${JSON.stringify(JSON.stringify(m))})`); await open('?h=2', true); assert.equal(await js(`document.querySelector('[name=trio]:checked').value`), '1'); await tap('#resume-match'); assert.match(await text(), /挑战难度，每轮只给三种图元/); assert.deepEqual(Object.keys(JSON.parse(await js(`localStorage.getItem('quhua.best')`))), ['0x1k']); await sleep(520); await tap('#again-new'); assert.match(await text(), /只给.+三种图元/);
  });
  await step('画册：猜中的画收进来，首页能翻看，能直接去画还缺的词；没人猜中不收', async () => {
    const m = M.create({ mode: 'solo', seed: 7, head: 0, first: 0 }), g = M.open(m, 0), w = g.view(0).target, name = W.GROUPS[0].words[w].name; g.act(0, { type: 'start' }); g.advanceTo(0); for (const p of A.toPieces(W.GROUPS[0].words[w].protos[0])) g.act(0, { type: 'add', ...p, id: undefined }, 500); g.advanceTo(30000); m.rounds = [g.save()];
    await open('?', false); assert.equal(await js(`!!document.querySelector('#album')`), false, '没玩过时不摆画册'); await js(`localStorage.setItem('${M.KEY}',${JSON.stringify(JSON.stringify(m))})`); await open('?g=1', true); assert.match(await js(`document.querySelector('#album').textContent`), /0\/120/); await tap('#resume-match'); await tap('#resume'); await hold('#finish', 850); await sleep(550); assert.match(await js(`document.querySelector('#collected').textContent`), new RegExp('新收进画册：' + name + '，已有 1/120')); await layout('收进画册', true); await shot('320-110收进画册');
    await tap('#quit'); await layout('有画册的首页', true); await js(`document.querySelector('#album').scrollIntoView({block:'center'})`); await shot('320-111画册入口'); await tap('#album'); await layout('画册', true); await shot('320-112画册'); assert.equal(await js(`document.querySelectorAll('.stamp').length`), 6); assert.equal(await js(`document.querySelectorAll('.stamp:not(.lack)').length`), 1); assert.match(await js(`document.querySelector('.stamp:not(.lack)').textContent`), new RegExp('★ ' + name));
    assert.equal(await js(`document.querySelectorAll('.shelf').length`), 20); await tap('[data-shelf="13"]'); assert.match(await js(`document.querySelector('[data-shelf="13"]').textContent`), /再点一次，放弃单人局/); await layout('画册里确认放弃', true); await tap('[data-shelf="13"]'); assert.match(await text(), /这一轮：工具箱/); await layout('去画缺的', true);
    await draw(); await toResult(); assert.equal(await js(`!!document.querySelector('#collected')`), false, '空画不收'); assert.equal(JSON.parse(await js(`localStorage.getItem('quhua.album')`)).length, 1);
    for (const [w, h] of [[390, 844], [430, 932]]) { await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true }); await open('?g=' + w, true); await tap('#album'); await layout(w + '画册', true); await shot(w + '-113画册'); }
  });
  await step('画册图：存成一张，按词组排好，写明收了几个', async () => {
    const list = W.GROUPS.flatMap((g, i) => g.words.map((w, j) => ({ g: g.id, w: w.name, p: M.packPics([A.toPieces(w.protos[0])]), s: (i + j) % 3 ? 1 : 0 })));
    for (const [n, all] of [[1, list.slice(0, 1)], [120, list]]) {
      await open('?', false); await js(`localStorage.setItem('quhua.album',${JSON.stringify(JSON.stringify(all))})`); await js(`localStorage.setItem('quhua.seen','1')`); await open('?p=' + n, true); await tap('#album'); await layout('画册' + n, true); await tap('#album-poster'); await sleep(200); await layout('画册图', true);
      const r = await js(`(()=>{const i=document.querySelector('.poster');return [i.naturalWidth,i.alt,i.src]})()`); assert.equal(r[0], 750); assert.match(r[1], new RegExp(`^画册图：我的画册 ${n}/120。`)); assert.equal(r[1].split('；').length, n); writeFileSync(path.join(SHOTS, `画册图-${n}.png`), Buffer.from(r[2].split(',')[1], 'base64')); await shot(`320-114画册图${n}`);
      await tap('#posterbox [data-close]'); assert.equal(await js(`document.querySelector('#posterbox').open`), false); assert.equal(await js(`document.querySelector('#albumbox').open`), true);
    }
  });
  await step('简笔画法：机器怎么看里标明哪些是简笔', async () => {
    await open('?seed=7&group=0'); await tap('#go'); await draw(); await tap('[data-tool=rect]'); await tapCell(2.5, 2.5); await toResult(); await tap('[data-why="0"]'); await layout('简笔依据', true); const r = await js(`[document.querySelector('#why').innerText,[...document.querySelectorAll('#why figcaption')].filter(f=>f.textContent==='简笔').length]`); assert.match(r[0], /标着“简笔”的/); assert.ok(r[1] >= 1); await js(`document.querySelector('#why figcaption').scrollIntoView({block:'center'})`); await shot('320-115简笔画法');
  });
  await step('画谜：挑词、画、复制链接；朋友打开后一件件看，猜错多给一件，猜完能说结果、能回一幅', async () => {
    const noClip = `Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined});document.execCommand=()=>false`, box = await js(`[innerWidth,innerHeight]`); let hash = '';
    for (const [w, h] of [[320, 568], [320, 480], [390, 844], [430, 932]]) {
      const tag = `${w}x${h}`; await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
      await open('?', false); await js(`localStorage.setItem('quhua.seen','1')`); await open('?r=1', true); await layout(tag + '首页', true); await tap('#compose'); await layout(tag + '挑词', true); await shot(tag + '-120挑词'); await tap('#other'); assert.equal(await js(`document.querySelectorAll('.pick').length`), 6);
      await sleep(520); const name = await js(`document.querySelector('[data-word="2"]').lastChild.textContent`); await tap('[data-word="2"]'); await skip(6000); assert.match(await js(`document.querySelector('.goal').textContent`), new RegExp('3 ' + name)); await layout(tag + '画谜作画');
      if (w === 320) { await tap('#quit'); assert.match(await js(`document.querySelector('#leave').textContent`), /不留这幅画/); await tap('#resume'); }
      for (const [t, x, y] of [['circle', 2.5, 1.5], ['rect', 2.5, 4.5], ['line', 4.5, 2.5]]) { await js(`document.querySelector('[data-do=cancel]').click()`); await tap(`[data-tool=${t}]`); await tapCell(x, y); }
      await js(`document.querySelector('#finish').click()`); assert.doesNotMatch(await js(`document.querySelector('#ask').innerText`), /再猜/); await tap('#ask-yes'); await layout(tag + '画好', true); await shot(tag + '-121画好'); assert.match(await text(), /机器(拿不准，觉得最像.+只有 [1-5]?\d(\.\d)?%|(也觉得这是|看着更像).+[6-9]\d(\.\d)?%|.+100(\.0)?%)/); assert.equal(await js(`document.querySelectorAll('.page>.big path').length`), 3);
      await sleep(520); await js(noClip); await tap('#copy'); const sent = await js(`document.querySelector('#link').value`); assert.match(sent, /3 件图元/); assert.doesNotMatch(sent, new RegExp(name)); hash = sent.slice(sent.indexOf('#'));
      assert.equal(await js(`localStorage.getItem('${M.KEY}')`), null, '不碰存档');
      await open('?r=2&head=0&k=' + w + h + hash, false); assert.match(await text(), /朋友画了一幅，请你猜/); assert.doesNotMatch(await text(), new RegExp(name)); await layout(tag + '收到', true); await shot(tag + '-122收到'); await tap('#solve'); await sleep(520); await tap('#later'); assert.match(await text(), /请你猜/); await tap('#solve'); await layout(tag + '猜', h < 568); await shot(tag + '-123猜');
      const seen = () => js(`document.querySelectorAll('#film path').length`); assert.equal(await seen(), 1); await sleep(520); await tap('[data-word="0"]'); await tap('#submit'); assert.equal(await seen(), 2); assert.match(await js(`document.querySelector('#tip').textContent`), /多给你看一件，还能猜错 1 次/); await tap('[data-word="0"]'); assert.equal(await js(`document.querySelector('#submit').disabled`), true); await layout(tag + '猜错', h < 568); await tap('#more'); assert.equal(await seen(), 3); assert.equal(await js(`document.querySelector('#more').disabled`), true);
      await tap('[data-word="2"]'); await tap('#submit'); assert.match(await text(), new RegExp(`猜中了，是${name}[^]*看到第 3 件才猜中，一共 3 件，之前猜错 1 次`)); assert.equal(await js('location.hash'), ''); await layout(tag + '猜完', true); await shot(tag + '-124猜完');
      await sleep(520); await js(noClip); await tap('#tell'); assert.match(await js(`document.querySelector('#link').value`), new RegExp('你画的' + name)); await tap('#reply'); assert.match(await text(), /挑一个词/);
    }
    await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }); await open('?r=9&head=0' + hash, false); await tap('#solve'); await layout('宽屏猜'); await shot('1280-123猜'); assert.equal(await js(`(()=>{const q=s=>document.querySelector(s).getBoundingClientRect();return q('#film').right<=q('.picks').left&&q('#later').bottom<=q('#film').top})()`), true);
    await open('?r=3&head=0' + hash, false); await tap('#solve'); await sleep(520); for (const w of [0, 1, 3]) { await tap(`[data-word="${w}"]`); await tap('#submit'); } assert.match(await text(), /没猜出来/); await open('?r=4&head=0#g=1.yard.0.xx', false); assert.match(await text(), /打不开：链接不完整/);
    await cdp('Emulation.setDeviceMetricsOverride', { width: box[0], height: box[1], deviceScaleFactor: 2, mobile: true });
    await open('?r=5', false); const p = M.packPics([A.toPieces(W.GROUPS[0].words[1].protos[0])]); await js(`localStorage.setItem('quhua.album',${JSON.stringify(JSON.stringify([{ g: 'yard', w: W.GROUPS[0].words[1].name, p, s: 1 }]))});localStorage.setItem('quhua.seen','1')`); await open('?r=6', true); await tap('#album'); await tap('[data-open]'); await layout('单幅大图', true); await tap('[data-send]'); assert.match(await text(), new RegExp('你画的' + W.GROUPS[0].words[1].name)); await layout('画册里发', true);
    await open('?seed=7&group=0', false); await tap('#go'); await draw(); await tap('[data-tool=tri]'); await tapCell(2.5, 2.5); await toResult(); await js(noClip); await tap('#riddle'); assert.match(await js(`document.querySelector('#riddle-link').value`), /#g=1\.yard\.\d\./); await layout('揭晓页里发', true); await shot('320-125揭晓页里发');
  });
  await step('一串画谜：几幅装一条链接，画好没发的留着，画册里能挑；猜到一半刷新能接着猜，猜完看总数', async () => {
    const noClip = `Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined});document.execCommand=()=>false`, word = (g, w) => W.GROUPS[g].words[w].name, pic = (g, w) => M.packPics([A.toPieces(W.GROUPS[g].words[w].protos[0])]);
    const shelf = [[0, 0], [0, 1], [1, 0], [2, 3], [3, 4], [4, 5]].map(([g, w]) => ({ g: W.GROUPS[g].id, w: word(g, w), p: pic(g, w), s: 1 })), seenN = () => js(`document.querySelectorAll('#film path').length`), sack = () => js(`JSON.parse(localStorage.getItem('quhua.sack')||'[]').length`);
    const sketchOne = async (k, blank) => { await sleep(520); await tap(`[data-word="${k}"]`); await skip(6000); if (!blank) { await tap('[data-tool=circle]'); await tapCell(2.5, 2.5); await js(`document.querySelector('[data-do=cancel]').click()`); await tap('[data-tool=rect]'); await tapCell(2.5, 4.5); } await js(`document.querySelector('#finish').click()`); await tap('#ask-yes'); await sleep(520); };
    for (const [w, h] of [[320, 568], [320, 480], [390, 844], [430, 932]]) {
      const tag = `${w}x${h}`; await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
      await open('?', false); await js(`localStorage.setItem('quhua.seen','1');localStorage.setItem('quhua.album',${JSON.stringify(JSON.stringify(shelf))})`); await open('?s=1', true);
      await tap('#compose'); await sketchOne(2); assert.equal(await sack(), 1); await layout(tag + '一幅', true); await shot(tag + '-140一幅');
      await open('?s=2', true); await tap('#compose'); assert.match(await text(), /画好还没发的有 1 幅/); await layout(tag + '还没发', true); await shot(tag + '-141还没发');
      await sketchOne(1); assert.match(await text(), /准备发 2 幅/); await tap('#stock'); await layout(tag + '画册里挑', true); await sleep(520);
      for (const i of [0, 2, 4]) await tap(`[data-pick="${i}"]`); assert.match(await js(`document.querySelector('#done').textContent`), /就这 5 幅，已经满了/); await tap('[data-pick="1"]'); assert.equal(await js(`document.querySelectorAll('[data-pick][aria-pressed=true]').length`), 3); await tap('[data-pick="4"]'); await shot(tag + '-142画册里挑'); await tap('#done');
      assert.match(await text(), /准备发 4 幅/); await layout(tag + '准备发', true); await shot(tag + '-143准备发'); await sleep(520); await tap('[data-drop="0"]'); await sleep(520); await tap('[data-drop="0"]'); assert.match(await text(), /准备发 2 幅/); await sleep(520); await js(noClip); await tap('#copy'); const sent = await js(`document.querySelector('#link').value`), hash = sent.slice(sent.indexOf('#'));
      assert.match(sent, /我拼了 2 样东西/); assert.equal(hash, '#g=2.' + hash.slice(5)); for (const x of [shelf[0], shelf[2]]) assert.ok(!sent.includes(x.w)); await tap('#home'); assert.equal(await sack(), 0); await sleep(520); await tap('#compose'); assert.doesNotMatch(await text(), /还没发|刚才发过/);

      await open('?s=3&head=0&k=' + w + h + hash, false); assert.match(await text(), /朋友画了 2 幅，请你猜/); await layout(tag + '收到几幅', true); await tap('#solve'); await sleep(520); assert.match(await text(), /第 1\/2 幅/); await tap('[data-word="3"]'); await tap('#submit'); await tap('#more'); assert.equal(await seenN(), 3); await layout(tag + '猜几幅', h < 568);
      await open('?s=4&head=0&k=' + w + h + hash, true); assert.match(await text(), /接着猜/); await layout(tag + '接着猜首页', true); await tap('#solve'); assert.equal(await seenN(), 3); assert.equal(await js(`document.querySelector('[data-word="3"]').getAttribute('aria-disabled')`), 'true'); assert.match(await js(`document.querySelector('#tip').textContent`), /接着刚才的猜。还能猜错 1 次/); await sleep(520);
      await tap('[data-word="0"]'); await tap('#submit'); assert.match(await text(), new RegExp(`第 1 幅，共 2 幅；到现在猜中 1 幅[^]*猜中了，是${shelf[0].w}`)); await layout(tag + '猜完一幅', true); await shot(tag + '-144猜完一幅'); await sleep(520); await tap('#later'); assert.match(await text(), /已经猜完 1 幅/); await sleep(520); await tap('#solve'); await sleep(520);
      for (const i of [1, 2, 3]) { await tap(`[data-word="${i}"]`); await tap('#submit'); } assert.match(await text(), /没猜出来/);
      await open('?s=5&head=0&k=' + w + h + hash, true); assert.match(await js(`document.querySelector('#solve').textContent`), /看总数/); await tap('#solve'); assert.match(await text(), /2 幅猜中 1 幅/); await layout(tag + '总数', true); await shot(tag + '-145总数'); assert.equal(await js('location.hash'), ''); await sleep(520); await js(noClip); await tap('#tell'); assert.match(await js(`document.querySelector('#link').value`), new RegExp(`你画的 2 幅，我猜中 1 幅：${shelf[0].w}看到第 3 件猜中；${shelf[2].w}没猜出`));
      assert.equal(await js(`localStorage.getItem('${M.KEY}')`), null, '不碰存档');
    }
    // 空画不收；重画替换原来那幅；丢掉要点两次；画册满五幅时说清
    await cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 568, deviceScaleFactor: 2, mobile: true });
    await open('?s=6', false); await js(`localStorage.setItem('quhua.seen','1');localStorage.setItem('quhua.album',${JSON.stringify(JSON.stringify(shelf))})`); await open('?s=7', true); await tap('#compose'); await sketchOne(0, true); assert.match(await text(), /还是空的/); assert.equal(await sack(), 0); await layout('空画', true);
    await tap('#back'); await sketchOne(0); const before = await js(`localStorage.getItem('quhua.sack')`); await tap('#again'); await skip(6000); await tap('[data-tool=tri]'); await tapCell(2.5, 2.5); await js(`document.querySelector('#finish').click()`); await tap('#ask-yes'); await sleep(520); assert.equal(await sack(), 1); assert.notEqual(await js(`localStorage.getItem('quhua.sack')`), before);
    await tap('#home'); await sleep(520); await tap('#compose'); await sleep(520); await tap('#dump'); assert.equal(await sack(), 1); await tap('#dump'); assert.equal(await sack(), 0);
    await js(`localStorage.setItem('quhua.sack',${JSON.stringify(JSON.stringify(shelf.slice(0, 5)))})`); await open('?s=8', true); await tap('#album'); await tap('.shelf [data-open="5"]'); await tap('[data-send]'); assert.match(await text(), /已经有 5 幅/); assert.equal(await js(`!!document.querySelector('#add')`), false); await layout('满五幅', true); await shot('320-146满五幅'); await sleep(520); await tap('#home'); await sleep(520); await tap('#compose'); assert.match(await text(), /准备发 5 幅/);
  });
  await step('备份与搬家：文件和文字都能搬到空的手机上；先说会多什么；坏的不收；再合一次没有新东西', async () => {
    const stock = async () => { const [w, h] = await js(`[innerWidth,innerHeight]`); return `${w}x${h}`; }, size = await stock(), key = M.dayKey(new Date()), m = M.daily(key), g = M.open(m, 0); g.act(0, { type: 'start' }); g.advanceTo(45000); m.rounds = [g.save()];
    const set = o => js(`Object.entries(${JSON.stringify(o)}).forEach(([k,v])=>localStorage.setItem('quhua.'+k,v))`), get = k => js(`localStorage.getItem('quhua.${k}')`), pics = i => M.packPics([A.toPieces(W.GROUPS[0].words[i].protos[0])]), stamp = (i, s) => ({ g: 'yard', w: W.GROUPS[0].words[i].name, p: pics(i), s });
    await open('?', false); await set({ seen: '1', album: JSON.stringify([stamp(0, 1), stamp(1, 0)]), daily: JSON.stringify({ days: { [key]: 2 }, late: {}, games: { [key]: m } }), best: JSON.stringify({ '0x1': { score: 9, seed: 3 } }), bank: '一 二 三', names: JSON.stringify(['小明']), match: JSON.stringify(m) }); await open('?v=1', true);
    await tap('#move'); await layout('备份', true); await shot(size + '-126备份'); const file = await js(`fetch(document.querySelector('#save').href).then(r=>r.text())`); assert.match(await js(`document.querySelector('#save').download`), /备份-\d{8}\.json/); await js(`Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined});document.execCommand=()=>false`); await tap('#copyall'); const words = await js(`document.querySelector('#movetext').value`); assert.ok(words.length < file.length && JSON.parse(words).album.length === 2);
    const paste = t => js(`(()=>{const e=document.querySelector('#paste');e.value=${JSON.stringify(t)};e.dispatchEvent(new Event('input'))})()`), found = () => js(`document.querySelector('#found').textContent`);
    await open('?v=2', false); await tap('#move'); await paste('你好'); assert.match(await found(), /这不是抢画快猜的备份/); await paste(words.slice(0, 200)); assert.match(await found(), /不完整/); assert.equal(await js(`document.querySelector('#merge').hidden`), true);
    await js(`(()=>{const d=new DataTransfer();d.items.add(new File([${JSON.stringify(file)}],'a.json'));const i=document.querySelector('#pickfile');i.files=d.files;i.dispatchEvent(new Event('change'))})()`); await sleep(100); assert.match(await found(), /画册多 2 幅；每日一题多 1 天的成绩；1 档最好成绩更高；自己写的词；聚会的名字；最近的一局/); assert.equal(await get('album'), null, '没点之前不动'); await layout('要合的', true); await shot(size + '-127要合的'); await tap('#merge'); assert.match(await found(), /合好了/);
    await tap('#movebox [data-close]'); assert.match(await js(`document.querySelector('#album').textContent`), /2\/120/); assert.match(await js(`document.querySelector('.daily').textContent`), /今天得了 \+2 分/); assert.equal(await js(`!!document.querySelector('#resume-match')`), true); assert.equal(JSON.parse(await get('names'))[0], '小明');
    await tap('#move'); await paste('发给你：' + words + ' 收好'); assert.match(await found(), /这里都有了/); assert.equal(await js(`document.querySelector('#merge').hidden`), true);
    await open('?v=3', false); await tap('#move'); await paste(words); await js(`{const s=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='quhua.daily')throw new Error('满了');s.call(this,k,v)}}`); await tap('#merge'); assert.match(await found(), /存不下/); assert.equal(await get('album'), null, '存不全就整个退回');
  });
  await step('看图连猜：一件件出现，点一下就交；三颗心、时限、切后台、最好成绩、同题链接', async () => {
    const X = need('../js/dash.js'), noClip = `Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined});document.execCommand=()=>false`, seen = () => js(`document.querySelectorAll('#film path').length`), tip = () => js(`document.querySelector('#tip').textContent`), q = k => X.ask(5, k), pass = async ms => { for (let left = ms; left > 0; left -= 800) { await js(`__skew+=${Math.min(left, 800)}`); await sleep(70); } }, best = () => js(`localStorage.getItem('quhua.dash')`); let hash = '';
    for (const [w, h] of [[320, 568], [320, 480], [390, 844], [430, 932]]) {
      const tag = `${w}x${h}`; await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
      await open('?seed=5', false); await js(`document.querySelector('#dash').scrollIntoView({block:'center'})`); await layout(tag + '首页', true); await shot(tag + '-160首页'); await tap('#dash'); await layout(tag + '连猜说明'); await shot(tag + '-161连猜说明'); await sleep(520); await tap('#start'); await layout(tag + '连猜'); assert.equal(await seen(), 1);
      await tap(`[data-word="${q(0).answer}"]`); assert.equal(await js(`document.querySelector('.right')`), null, '刚出题时的误点不算'); await pass(q(0).gap); assert.equal(await seen(), 2); await shot(tag + '-162连猜'); await tap(`[data-word="${q(0).answer}"]`); assert.match(await tip(), /猜中 \+2，没看全/); assert.equal(await seen(), q(0).pieces.length); await layout(tag + '猜中'); await shot(tag + '-163猜中'); assert.equal(JSON.parse(await best()).score, 2);
      await sleep(1000); assert.match(await tip(), new RegExp('第 2 幅，' + q(1).groupName)); await pass(400); await setHidden(true); await setHidden(false); assert.match(await js(`document.querySelector('#film').textContent`), /停住了/); assert.equal(await seen(), 0); const fuse = await js(`document.querySelector('.fuse i').style.transform`); await pass(3000); assert.equal(await js(`document.querySelector('.fuse i').style.transform`), fuse, '停着时不走表'); await layout(tag + '停住'); await tap('#on');
      await pass(q(1).limit); assert.match(await tip(), new RegExp('时间到，是' + q(1).words[q(1).answer])); await layout(tag + '超时'); await shot(tag + '-164超时'); await tap('#on');
      for (const k of [2, 3]) { await pass(400); await tap(`[data-word="${(q(k).answer + 1) % 6}"]`); assert.match(await tip(), new RegExp('是' + q(k).words[q(k).answer])); await tap('#on'); }
      assert.match(await text(), /热热身[^]*猜中 1 幅。新的最好成绩[^]*超时/); assert.equal(await js(`document.querySelectorAll('.stamp').length`), 3); await layout(tag + '连猜成绩', true); await shot(tag + '-165连猜成绩'); await sleep(520); await js(noClip); await tap('#copy'); const sent = await js(`document.querySelector('#link').value`); hash = sent.slice(sent.indexOf('#')); assert.equal(hash, '#s=2.5.2');
      assert.equal(await js(`localStorage.getItem('${M.KEY}')`), null, '不碰存档'); await tap('#home'); assert.match(await js(`document.querySelector('#dash').textContent`), /最好 2 分/);
    }
    await open('?k=1&head=0' + hash, true); assert.match(await text(), /朋友得了 2 分/); await layout('收到连猜', true); await tap('#racego'); await sleep(520); await tap('#start'); for (const k of [0, 1]) { await pass(400); await tap(`[data-word="${q(k).answer}"]`); await sleep(1000); } await tap('#stop'); assert.match(await text(), /赢了，比朋友多 2 分[^]*这批题你玩过/); assert.equal(JSON.parse(await best()).score, 2); assert.equal(await js('location.hash'), '');
    await open('?k=2&head=0#s=1.x', true); assert.match(await text(), /连猜打不开：链接不完整/);
    await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }); await open('?seed=5', false); await tap('#dash'); await sleep(520); await tap('#start'); await pass(400); await layout('宽屏连猜'); await shot('1280-162连猜'); await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: String(q(0).answer + 1) }); await sleep(60); assert.match(await tip(), /猜中/);
  });
  await step('省着画：不限时、没认出来多记一件、刷新接着画、两人轮流、跳过、总数、同题链接', async () => {
    const O = need('../js/golf.js'), hs = O.holes(5), noClip = `Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined});document.execCommand=()=>false`, cost = () => js(`document.querySelector('.time').textContent`), state = () => js(`JSON.parse(localStorage.getItem('quhua.golf'))`), put = async (s, x, y) => { await tap('#board'); if (await js(`document.querySelector('.play').dataset.mode==='edit'&&!document.querySelector('.shapes').offsetParent`)) await tap('[data-do=cancel]'); await tap(`[data-tool=${s}]`); await tapCell(x, y); };
    const jump = async ps => { await open('?j=0', true); await js(`(()=>{const s=JSON.parse(localStorage.getItem('quhua.golf'));s.p=${JSON.stringify(M.packPics([ps]))};localStorage.setItem('quhua.golf',JSON.stringify(s))})()`); await open('?seed=5&j=' + Math.random(), true); await tap('#golf'); await sleep(520); await tap('#on'); }; // 直接摆好一幅画，再从“接着画”进去
    const wrong = (k, d = 1) => A.toPieces(W.GROUPS[hs[k].group].words[(hs[k].word + d) % 6].protos[0]), good = k => O.thrifty(hs[k].group, hs[k].word), name = k => W.GROUPS[hs[k].group].words[hs[k].word].name; let hash = '';
    for (const [w, h] of [[320, 568], [320, 454], [390, 844], [430, 932]]) {
      const tag = `${w}x${h}`; await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true }); await open('?seed=5', false); await js(`localStorage.setItem('quhua.seen','1')`); await open('?seed=5&a=1', true); await layout(tag + '首页', true); await shot(tag + '-180首页');
      await tap('#golf'); await layout(tag + '说明', true); await shot(tag + '-181省着画说明'); await sleep(520); await tap('#one'); await layout(tag + '空画板'); assert.equal(await cost(), '记 0 件'); assert.ok(await js(`document.querySelector('#board').getBoundingClientRect().width/6.2>=44`), tag + '格子够大');
      await tap('#finish'); assert.match(await js(`document.querySelector('#hint').textContent`), /先放一件/); await put('line', .5, .5); assert.equal(await cost(), '记 1 件'); await skip(60000); assert.equal(await count(), 1, '不限时');
      await jump(wrong(0)); const n = wrong(0).length; assert.equal(await count(), n); await tap('#finish'); assert.equal(await cost(), `记 ${n + 1} 件`); assert.match(await js(`document.querySelector('#jury').textContent`), new RegExp(W.GROUPS[hs[0].group].words[(hs[0].word + 1) % 6].name)); await layout(tag + '没认出来'); await shot(tag + '-182没认出来'); await tap('#finish'); assert.equal(await cost(), `记 ${n + 1} 件`, '没改过不重复记');
      await jump(good(0)); assert.equal(await cost(), `记 ${good(0).length + 1} 件`, '刷新后失误还在'); await tap('#finish'); assert.match(await text(), new RegExp(`${name(0)}过关，记 ${good(0).length + 1} 件[^]*新收进画册：${name(0)}`)); await layout(tag + '过关', true); await shot(tag + '-183过关'); await sleep(520); await tap('#next');
      await tap('#quit'); assert.match(await js(`document.querySelector('#pause').innerText`), /第 2 题，共 5 题/); await layout(tag + '菜单'); await sleep(520); await tap('#skiphole'); assert.match(await text(), /跳过[^]*记 10 件/); await layout(tag + '跳过', true); await sleep(520); await tap('#next');
      for (const k of [2, 3, 4]) { await jump(good(k)); await tap('#finish'); assert.match(await text(), new RegExp(name(k) + '过关')); await sleep(520); if (k < 4) await tap('#home'); }
      const total = good(0).length + 11 + [2, 3, 4].reduce((a, k) => a + good(k).length, 0); assert.equal(await js(`localStorage.getItem('quhua.golfbest')`), String(total)); await tap('#next'); assert.match(await text(), new RegExp(`${total} 件[^]*新的最好成绩`)); await layout(tag + '总数', true); await shot(tag + '-184总数'); assert.equal(await state(), null);
      await sleep(520); await js(noClip); await tap('#copy'); const sent = await js(`document.querySelector('#link').value`); hash = sent.slice(sent.indexOf('#')); assert.equal(O.unpack(hash).total, total); assert.equal(await js(`localStorage.getItem('${M.KEY}')`), null, '不碰存档'); await tap('#home'); assert.match(await js(`document.querySelector('#golf').textContent`), new RegExp(`最好 ${total} 件`));
    }
    await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await open('?k=1&head=0' + hash, true); assert.match(await text(), /朋友找你比谁省/); await layout('收到省着画', true); await shot('390-185收到'); await tap('#boutgo'); await sleep(520); await tap('#pair'); assert.equal(await js('location.hash'), '');
    assert.match(await js(`document.querySelector('#hint').textContent`), /轮到玩家一/); await tap('[data-tool=circle]'); await tapCell(2.5, 2.5); await tap('[data-do=cancel]'); assert.match(await js(`document.querySelector('#hint').textContent`), /轮到玩家二放一件，或给他们看/); await tap('[data-tool=rect]'); await tapCell(2.5, 4.5); assert.equal(await js(`[...document.querySelectorAll('#ink path')].map(p=>/c1/.test(p.getAttribute('class'))?1:0).join('')`), '01'); await shot('390-186两人轮流');
    await jump(good(0)); await tap('#finish'); assert.match(await text(), /你们画的[^]*朋友画的[^]*甲记得的[^]*朋友这时是/); await layout('和朋友比', true); await shot('390-187和朋友比'); await sleep(520); await tap('#next');
    for (const k of [1, 2, 3, 4]) { if (k > 1) await tap('#next'); await jump(good(k)); await tap('#finish'); await sleep(520); } await tap('#next'); assert.match(await text(), /赢了，比朋友省[^]*这批题你画过/); assert.equal(await js(`document.querySelectorAll('.twin').length`), 5); await layout('和朋友比总数', true); await shot('390-188和朋友比总数');
    await open('?k=2&head=0#m=1.x', true); assert.match(await text(), /省着画打不开：链接不完整/);
    await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }); await open('?seed=5', false); await tap('#golf'); await sleep(520); await tap('#one'); await layout('宽屏省着画'); await shot('1280-182省着画');
  });
  await step('省着画的挑剔档：选了记得住、只有甲认出来要多记一件、成绩另记、链接带着档', async () => {
    const O = need('../js/golf.js'), hs = O.holes(5, 1), good = k => O.thrifty(hs[k].group, hs[k].word, 1), noClip = `Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined});document.execCommand=()=>false`;
    const jump = async ps => { await open('?j=0', true); await js(`(()=>{const s=JSON.parse(localStorage.getItem('quhua.golf'));s.p=${JSON.stringify(M.packPics([ps]))};localStorage.setItem('quhua.golf',JSON.stringify(s))})()`); await open('?seed=5&j=' + Math.random(), true); await tap('#golf'); await sleep(520); await tap('#on'); };
    let half = null, hk = 0; for (; hk < 5 && !half; hk++) { const all = W.GROUPS[hs[hk].group].words[hs[hk].word].protos.map(A.toPieces); for (const ps of all) for (let b = 1; b < 1 << ps.length && !half; b++) { const sub = ps.filter((_, i) => b >> i & 1), j = O.judge(hs[hk].group, hs[hk].word, sub); if (j[0].hit && !j[1].hit) half = sub; } } hk--; assert.ok(half);
    let hash = ''; for (const [w, h] of [[320, 568], [320, 454], [390, 844], [1280, 800]]) {
      const tag = w + 'x' + h; await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: w < 1000 }); await open('?seed=5', false); await tap('#golf'); await sleep(520); await js(`document.querySelector('[name=tough][value="1"]').click()`); assert.match(await js(`document.querySelector('#golftop').textContent`), /乙看得细/); await layout(tag + '挑剔说明', true); await shot(tag + '-190挑剔说明'); await tap('#one'); await layout(tag + '挑剔画板');
      for (let k = 0; k < 5; k++) {
        if (k === hk) { await jump(half); await tap('#finish'); assert.match(await js(`document.querySelector('#jury').innerText`), /是.+！[^]*(不敢认|拿不准)/); assert.match(await js(`document.querySelector('#hint').textContent`), /乙还没认出来，多记 1 件/); await layout(tag + '乙没认出来'); await shot(tag + '-191乙没认出来'); }
        await jump(good(k)); await tap('#finish'); assert.match(await text(), /过关/); await layout(tag + '挑剔过关', true); await sleep(520); if (k < 4) await tap('#home');
      }
      const total = [0, 1, 2, 3, 4].reduce((a, k) => a + good(k).length, 1); await tap('#next'); assert.match(await text(), /挑剔档。甲记得的画法合计/); await layout(tag + '挑剔总数', true); await shot(tag + '-192挑剔总数'); assert.deepEqual(await js(`[localStorage.getItem('quhua.golfhard'),localStorage.getItem('quhua.golfbest')]`), [String(total), null]);
      await sleep(520); await js(noClip); await tap('#copy'); const sent = await js(`document.querySelector('#link').value`); hash = sent.slice(sent.indexOf('#')); assert.match(hash, /^#m=2\./); await js(`localStorage.setItem('quhua.golfbest','14')`); await tap('#home'); await layout(tag + '两档成绩的首页', true); assert.match(await js(`document.querySelector('#golf').textContent`), new RegExp(`最好 14、挑剔 ${total}`)); await shot(tag + '-193首页');
    }
    await cdp('Emulation.setDeviceMetricsOverride', { width: 320, height: 568, deviceScaleFactor: 2, mobile: true }); await open('?k=9&head=0' + hash, true); assert.match(await text(), /挑剔档，甲和乙都要认出来/); await layout('收到挑剔档', true); await tap('#boutgo'); assert.equal(await js(`!!document.querySelector('[name=tough]')`), false, '应战不能改档'); assert.match(await text(), /两个都要认出来才过关/); await layout('应战挑剔档', true); await shot('320-194应战'); await sleep(520); await tap('#one'); assert.equal(await js(`JSON.parse(localStorage.getItem('quhua.golf')).tough`), 1);
  });
  await step('看图连猜的练习：不限时、不丢心、不算成绩', async () => {
    const X = need('../js/dash.js'); for (const [w, h] of [[320, 480], [390, 844]]) { await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
      await open('?seed=5', false); await tap('#dash'); await sleep(520); await tap('#calm'); await layout(w + '练习'); await sleep(400); for (let i = 0; i < 40; i++) { await js('__skew+=900'); await sleep(12); } assert.equal(await js(`!!document.querySelector('.right')`), false, '不会超时'); await shot(w + '-189练习');
      await tap(`[data-word="${(X.ask(5, 0).answer + 1) % 6}"]`); assert.match(await js(`document.querySelector('#lives').textContent`), /1\/12/); await tap('#on'); await sleep(400); await tap(`[data-word="${X.ask(5, 1).answer}"]`); await tap('#stop'); assert.match(await text(), /练完了[^]*练习不算最好成绩/); assert.equal(await js(`localStorage.getItem('quhua.dash')`), null); await layout(w + '练完', true); assert.equal(await js(`!!document.querySelector('#copy')`), false); }
  });
  await step('画册升级：之最、看大图、收藏后不会被换掉，收藏的单独存图', async () => {
    const at = (g, w, o) => ({ g: W.GROUPS[g].id, w: W.GROUPS[g].words[w].name, p: M.packPics([A.toPieces(W.GROUPS[g].words[w].protos[0])]), s: 1, ...o }), list = [at(0, 0, { q: 22 }), at(0, 1, { s: 0 }), at(1, 0), at(8, 2, { q: 70 })], flag = () => js(`JSON.parse(localStorage.getItem('quhua.album')).map(b=>b.f||0).join('')`);
    for (const [w, h] of [[320, 568], [390, 844]]) {
      await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true }); await open('?', false); await js(`localStorage.setItem('quhua.seen','1');localStorage.setItem('quhua.album',${JSON.stringify(JSON.stringify(list))})`); await open('?a=1', true); await tap('#album'); await layout(w + '画册之最', true); await shot(w + '-170画册之最'); assert.match(await js(`document.querySelector('.tops').textContent`), /最快被认出房子进度到 22%/); assert.equal(await js(`!!document.querySelector('#kept-poster')`), false);
      await tap('.shelf [data-open="2"]'); await layout(w + '大图', true); await shot(w + '-171大图'); await tap('#pin'); assert.equal(await flag(), '0010'); assert.match(await js(`document.querySelector('#pin').textContent`), /已收藏/); await tap('#tolist'); assert.match(await js(`document.querySelector('.shelf [data-open="2"]').textContent`), /♥ ★/); await layout(w + '有收藏', true); await tap('#kept-poster'); await sleep(200); assert.match(await js(`document.querySelector('#posterbox img').alt`), /我收藏的 1 幅/); await tap('#posterbox [data-close]');
      await tap('.shelf [data-open="2"]'); await tap('#pin'); assert.equal(await flag(), '0000'); await tap('[data-send]'); assert.match(await text(), new RegExp('你画的' + list[2].w));
    }
  });
  await step('整个网断了：打开过一次就能再打开，能玩完一轮；有网时拿的是最新的', async () => {
    await open('?seed=7&group=0'); await js(`navigator.serviceWorker.ready.then(()=>1)`); for (let i = 0; i < 100 && !await js(`!!navigator.serviceWorker.controller`); i++) await sleep(50);
    const kept = await js(`caches.open('quhua-1').then(c=>c.keys()).then(k=>k.length)`); assert.equal(kept, 31);
    down = true; server.closeAllConnections(); try { await cdp('Network.clearBrowserCache'); await open('?seed=8&group=0', true); await tap('#go'); await draw(); await tap('[data-tool=tri]'); await tapCell(2.5, 2.5); await toResult(); assert.match(await text(), /甲画的是/); } finally { down = false; }
    await js(`caches.open('quhua-1').then(c=>c.put(new URL('css/style.css',location.href).href,new Response('旧的',{headers:{'content-type':'text/css'}})))`); await open('?seed=9&group=0', true); assert.ok(await js(`document.styleSheets[0].cssRules.length`) > 50, '不该拿存着的旧文件'); await sleep(200); assert.notEqual(await js(`caches.open('quhua-1').then(c=>c.match(new URL('css/style.css',location.href).href)).then(r=>r.text())`), '旧的');
  });
  await step('横屏：停表并请人竖过来，竖回来点继续才走；键盘 Shift 加方向键细移', async () => {
    const size = (w, h) => cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
    await size(390, 844); await open('?seed=7&group=0'); await tap('#go'); await draw(); await tap('[data-tool=rect]'); await tapCell(2.5, 2.5); const a = await d0();
    await js(`document.querySelector('#board').focus()`); const right = () => cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39, modifiers: 8 }); await right(); await right(); await sleep(40); assert.notEqual(await d0(), a); await tap('[data-do=undo]'); assert.equal(await d0(), a, '连着细移一次撤回');
    await size(844, 390); await sleep(150); assert.match(await js(`document.querySelector('#pause').innerText`), /请把手机竖过来/); assert.equal(await js(`document.querySelector('#pause').open&&document.querySelector('#resume').disabled`), true); await layout('横屏'); await shot('横屏'); const t = await time(); await skip(3000); assert.equal(await time(), t);
    await size(390, 844); await sleep(150); assert.match(await js(`document.querySelector('#pause').innerText`), /已暂停/); await skip(2000); assert.equal(await time(), t); await tap('#resume'); await skip(2000); assert.ok(await time() < t); assert.equal(await d0(), a);
  });
  await step('两个标签页：后开的接手，先开的停下且不覆盖；可以抢回', async () => {
    await open('?seed=7&group=0'); await tap('#go'); await draw(); await tap('[data-tool=arc]'); await tapCell(2.5, 2.5); const one = session;
    const id = (await cdp('Target.createTarget', { url: 'about:blank' })).targetId; const two = (await (async () => { const s = session; session = undefined; try { return await cdp('Target.attachToTarget', { targetId: id, flatten: true }); } finally { session = s; } })()).sessionId;
    session = two; for (const d of ['Page', 'Runtime']) await cdp(d + '.enable'); await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }); await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `{const p=performance.now.bind(performance);window.__skew=0;performance.now=()=>p()+window.__skew}` });
    await open('?', true); await js(`document.querySelector('#resume-match').click()`); await js(`document.querySelector('#resume').click()`); assert.equal(await count(), 1); await sleep(300);
    session = one; assert.match(await text(), /另一个页面\s*接着玩了/); await layout('已被接手'); const raw = () => js(`localStorage.getItem('${M.KEY}')`);
    session = two; await js(`document.querySelector('[data-tool=circle]').click()`); await js(`document.querySelector('#board').focus()`); await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' }); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }); await sleep(100); assert.equal(await count(), 2); assert.equal(JSON.parse(await raw()).rounds[0].acts.length, 3);
    session = one; await cdp('Page.bringToFront'); await shot('390-17被接手'); await sleep(550); await js(`document.querySelector('#here').click()`); await js(`document.querySelector('#resume').click()`); assert.equal(await count(), 2, '抢回时带着那边的新进度'); await sleep(300);
    session = two; assert.match(await text(), /另一个页面/); session = one; await cdp('Target.closeTarget', { targetId: id }); await toResult();
  });
  await step('断网后仍能换题并完成一局', async () => {
    await cdp('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    const k = requests.length; await sleep(550); await tap('#next'); await draw(); await tap('[data-tool=tri]'); await tapCell(2.5, 2.5); await toResult(); assert.match(await text(), /甲画的是/); assert.equal(requests.length, k);
  });
  await step('控制台无错误，只请求本站资源', async () => { assert.deepEqual(errors, []); assert.deepEqual(requests.filter(u => !u.startsWith(BASE) && !u.startsWith('data:') && !u.startsWith('blob:' + new URL(BASE).origin) && u !== 'about:blank'), []); });
  if (process.send) process.send({ passed: passed - 1 });
  // 原型一览，供人工看图
  await cdp('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1560, height: 4300, deviceScaleFactor: 1.5, mobile: false });
  await js(`document.body.innerHTML='<div style="display:grid;grid-template-columns:repeat(12,120px);gap:8px;padding:8px">'+QH.words.GROUPS.flatMap(g=>g.words.flatMap(w=>w.protos.map(ps=>'<div><svg style="background:#fff" viewBox="0 0 6 6">'+ps.map(([shape,x,y,size,rot])=>'<path class="ink fill" style="fill-opacity:0" d="'+QH.shapes.pathOf(QH.shapes.clamp({shape,x,y,size,rot}))+'"/>').join('')+'</svg>'+w.name+'</div>'))).join('')+'</div>'`);
  await shot('原型一览');
  if (!CLAIMS) console.log(`\n${passed} 项通过，截图在 ${SHOTS}`);
} finally { ws.close(); chrome.kill(); server.close(); await sleep(300); await rm(prof, { recursive: true, force: true, maxRetries: 5 }).catch(() => {}); }
