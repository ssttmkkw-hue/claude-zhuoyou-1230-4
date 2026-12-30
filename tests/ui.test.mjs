// 运行：node tests/ui.test.mjs   需要本机 Chrome（可用 CHROME=路径 指定）。截图写入系统临时目录。
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, mkdtemp, rm, mkdir } from 'node:fs/promises';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert';

const ROOT = path.resolve(import.meta.dirname, '..'), SUB = '/sub/quhua/';
const SHOTS = path.join(tmpdir(), 'quhua-shots'); await mkdir(SHOTS, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = createServer(async (q, r) => {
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
const chrome = spawn(process.env.CHROME || 'google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', '--user-data-dir=' + prof, 'about:blank']);
const wsUrl = await new Promise((ok, bad) => { let s = ''; chrome.stderr.on('data', d => { s += d; const m = s.match(/ws:\/\/\S+/); if (m) ok(m[0]); }); chrome.on('exit', () => bad(new Error(s))); });
const ws = new WebSocket(wsUrl); await new Promise(r => ws.onopen = r);
let n = 0; const wait = new Map(), errors = [], requests = [];
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id) { const w = wait.get(m.id); wait.delete(m.id); m.error ? w[1](new Error(m.error.message)) : w[0](m.result); }
  else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push(m.params.entry.text);
  else if (m.method === 'Network.requestWillBeSent') requests.push(m.params.request.url);
};
let session;
const cdp = (method, params = {}) => new Promise((a, b) => { wait.set(++n, [a, b]); ws.send(JSON.stringify({ id: n, method, params, sessionId: session })); });
const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' });
session = (await cdp('Target.attachToTarget', { targetId, flatten: true })).sessionId;
for (const d of ['Page', 'Runtime', 'Log', 'Network']) await cdp(d + '.enable');
await cdp('Emulation.setTouchEmulationEnabled', { enabled: true });

const sleep = ms => new Promise(r => setTimeout(r, ms));
const js = async x => { const r = await cdp('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description + '\n' + x); return r.result.value; };
const touch = (type, x, y) => cdp('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y }] });
const tapXY = async (x, y) => { await touch('touchStart', x, y); await touch('touchEnd'); await sleep(40); };
const mid = s => js(`(()=>{const e=document.querySelector(${JSON.stringify(s)});e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
const tap = async s => tapXY(...await mid(s));
const cell = (x, y) => js(`(()=>{const r=document.querySelector('#board').getBoundingClientRect(),k=r.width/6.2;return [r.x+(${x}+.1)*k,r.y+(${y}+.1)*k]})()`);
const tapCell = async (x, y) => tapXY(...await cell(x, y));
const count = () => js(`document.querySelectorAll('#ink path').length`);
const d0 = () => js(`document.querySelector('#ink').innerHTML`);
const hold = async (s, ms) => { await touch('touchStart', ...await mid(s)); await sleep(ms); await touch('touchEnd'); await sleep(60); };
const shot = async name => writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'));
const text = () => js(`document.querySelector('#app').innerText`);
const open = async q => { await cdp('Page.navigate', { url: BASE + q }); for (let i = 0; i < 100; i++) { await sleep(30); if (await js(`location.href.includes('/sub/')&&document.readyState==='complete'&&!!document.querySelector('#go')`)) return; } throw new Error('页面未加载'); };
const layout = async (label, scroll) => {
  const r = await js(`(()=>{const W=innerWidth,H=innerHeight,root=document.querySelector('dialog[open]')||document.querySelector('#app');
    const bad=[...root.querySelectorAll('button')].filter(b=>b.offsetParent&&!(b.closest('dialog')&&root.id==='app')).map(b=>{const r=b.getBoundingClientRect();return {t:b.innerText||b.id,w:r.width,h:r.height,out:r.left<-.5||r.right>W+.5||(!${!!scroll}&&(r.top<-.5||r.bottom>H+.5)),over:b.scrollWidth>b.clientWidth+1}}).filter(b=>b.w<44||b.h<44||b.out||b.over);
    return {bad,wide:document.documentElement.scrollWidth>W,tall:document.documentElement.scrollHeight>H}})()`);
  assert.deepEqual(r, { bad: [], wide: false, tall: false }, label);
};
let passed = 0; const step = async (name, f) => { try { await f(); passed++; console.log('✓', name); } catch (e) { await shot('失败'); console.error('✗', name); throw e; } };

try {
  for (const [w, h] of [[320, 568], [390, 844], [430, 932]]) {
    const at = `${w}×${h} `;
    await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
    await open('?seed=7&group=0');
    await step(at + '开始页、看题页布局', async () => {
      await layout('首页', true); await shot(`${w}-1首页`); await tap('#go'); await layout('看题', true); await shot(`${w}-2看题`); await tap('#draw'); await layout('作画');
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
      const k = await js(`document.querySelectorAll('.big path').length`); await sleep(4300);
      assert.ok(await js(`document.querySelectorAll('.big path').length`) > k, '面板打开时应继续进笔'); await shot(`${w}-3猜词`);
      const own = await js(`[...document.querySelectorAll('.pick')].findIndex(b=>b.innerText.includes('你在画'))`);
      await tap(`[data-word="${own}"]`); assert.equal(await js(`document.querySelector('[data-submit]').disabled`), true);
      const [p, q] = [0, 1, 2, 3, 4, 5].filter(i => i !== own);
      await tap(`[data-word="${p}"]`); await tap('[data-close]'); assert.match(await js(`document.querySelector('.rival[data-seat="1"]').innerText`), /点开猜/, '返回不应提交');
      await tap('.rival[data-seat="1"]'); await tap(`[data-word="${p}"]`); await tap('[data-submit]');
      assert.match(await js(`document.querySelector('.rival[data-seat="1"]').innerText`), new RegExp('已猜 ' + (p + 1)));
      await tap('.rival[data-seat="2"]'); assert.equal(await js(`document.querySelector('[data-word="${p}"]').getAttribute('aria-disabled')`), 'true');
      await tapXY(w / 2, 5); assert.equal(await js(`!!document.querySelector('dialog[open]')`), false, '点遮罩可关闭');
      await tap('.rival[data-seat="2"]'); await tap(`[data-word="${q}"]`); await tap('[data-submit]');
    });
    await step(at + '机器画作的可读文本不泄题', async () => {
      const t = await js(`[...document.querySelectorAll('.rival')].map(b=>b.outerHTML).join('')`);
      for (const word of ['房子', '大树', '太阳', '雪人', '汽车', '风筝']) assert.ok(!t.includes(word));
    });
    await step(at + '件数上限提示、短按不收笔、长按揭晓', async () => {
      for (const [i, s] of ['tri', 'circle', 'line', 'arc', 'rect', 'circle', 'line'].entries()) { await tap(`[data-tool=${s}]`); await tapCell(.5 + i % 6, i < 6 ? .5 : 5.5); }
      assert.equal(await count(), 8); await tap('[data-tool=arc]'); await tapCell(2.5, 2.5); assert.equal(await count(), 8);
      assert.match(await js(`document.querySelector('#hint').textContent`), /最多放 8 件/); await layout('满画'); await shot(`${w}-4作画`);
      await hold('#finish', 250); assert.equal(await js(`!!document.querySelector('#board')`), true);
      await hold('#finish', 850); assert.match(await text(), /甲画的是/); await layout('揭晓', true); await shot(`${w}-5揭晓`);
    });
    await step(at + '同题重开', async () => { await tap('#again'); assert.match(await text(), /院子内外/); await tap('#draw'); assert.equal(await count(), 0); await tap('#quit'); assert.match(await text(), /抢画快猜/); });
  }
  await step('键盘：画板落笔、选中、删除，按住回车收笔', async () => {
    await open('?seed=3&group=1'); await tap('#go'); await tap('#draw');
    const key = async (key, ms = 0) => { const o = { key, code: key, windowsVirtualKeyCode: { Enter: 13, ArrowRight: 39, Delete: 46 }[key] }; await cdp('Input.dispatchKeyEvent', { type: 'keyDown', ...o, ...(key === 'Enter' ? { text: '\r' } : {}) }); await sleep(ms); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...o }); await sleep(40); };
    await js(`document.querySelector('[data-tool=circle]').click();document.querySelector('#board').focus()`);
    await key('ArrowRight'); await key('Enter'); assert.equal(await count(), 1); await key('Delete'); assert.equal(await count(), 0);
    await js(`document.querySelector('#finish').focus()`); await key('Enter', 850); assert.match(await text(), /乙画的是/);
  });
  await step('断网后仍能换题并完成一局', async () => {
    await cdp('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    const k = requests.length; await tap('#next'); await tap('#draw'); await tap('[data-tool=tri]'); await tapCell(2.5, 2.5); await hold('#finish', 850); assert.match(await text(), /甲画的是/); assert.equal(requests.length, k);
  });
  await step('控制台无错误，只请求本站资源', async () => { assert.deepEqual(errors, []); assert.deepEqual(requests.filter(u => !u.startsWith(BASE) && !u.startsWith('data:') && u !== 'about:blank'), []); });
  // 原型一览，供人工看图
  await cdp('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await cdp('Emulation.setDeviceMetricsOverride', { width: 780, height: 330, deviceScaleFactor: 1.5, mobile: false });
  await js(`document.body.innerHTML='<div style="display:grid;grid-template-columns:repeat(6,120px);gap:8px;padding:8px">'+QH.words.GROUPS.flatMap(g=>g.words.flatMap(w=>w.protos.map(ps=>'<div><svg style="background:#fff" viewBox="0 0 6 6">'+ps.map(([shape,x,y,size,rot])=>'<path class="ink fill" style="fill-opacity:0" d="'+QH.shapes.pathOf(QH.shapes.clamp({shape,x,y,size,rot}))+'"/>').join('')+'</svg>'+w.name+'</div>'))).join('')+'</div>'`);
  await shot('原型一览');
  console.log(`\n${passed} 项通过，截图在 ${SHOTS}`);
} finally { ws.close(); chrome.kill(); server.close(); await sleep(300); await rm(prof, { recursive: true, force: true, maxRetries: 5 }).catch(() => {}); }
