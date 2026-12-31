/* 打开过一次以后，没有网络也能再打开。有网时总是先取最新的，取到就顺手换掉旧的一份；取不到才用存着的。
   只管自己目录下列出的文件，只存在本机。增减文件时改这份名单（测试会核对），改了缓存的用法才换 CACHE 的名字。 */
'use strict';
const CACHE = 'quhua-1', WAIT = 5000;
const FILES = ['./', 'css/style.css', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png',
  ...['shapes', 'words', 'ai', 'looks', 'alike', 'clock', 'score', 'game', 'duo', 'party', 'match', 'diary', 'teach', 'album', 'riddle', 'dash', 'golf', 'morph', 'stroke', 'spark', 'pact', 'crowd', 'mimic', 'tale', 'table', 'wall', 'qr', 'scan', 'keep', 'facing', 'backup', 'recap', 'film', 'poster', 'sound', 'guide', 'main'].map(n => `js/${n}.js`)];
const urls = FILES.map(f => new URL(f, self.registration.scope).href), weak = new Set(); // weak：网太慢、整页已改用存着的那些页面，后面的文件也用存着的，免得新旧混用

self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(urls.map(u => new Request(u, { cache: 'reload' }))))); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('quhua-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); u.search = u.hash = ''; if (u.href.endsWith('/index.html')) u.pathname = u.pathname.slice(0, -10);
  if (e.request.method !== 'GET' || !urls.includes(u.href)) return;
  const page = e.request.mode === 'navigate', kept = () => caches.open(CACHE).then(c => c.match(u.href));
  const net = fetch(e.request).then(r => { if (r.ok && !r.redirected) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(u.href, copy)).catch(() => {})); } return r; });
  const old = async () => { const r = await kept(); if (r && page) weak.add(e.resultingClientId); return r; };
  e.respondWith((async () => {
    if (!page && weak.has(e.clientId)) { const r = await kept(); if (r) { net.catch(() => {}); return r; } }
    try {
      if (!page) return await net;
      const first = await Promise.race([net, new Promise(done => setTimeout(done, WAIT))]);
      return first || await old() || await net;
    } catch (err) { const r = await old(); if (r) return r; throw err; }
  })());
});
