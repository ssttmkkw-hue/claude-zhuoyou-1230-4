/* 逻辑钟：只累计前台时间。取时函数由外部注入，便于固定时间测试。 */
(function (root) {
  'use strict';
  const MAX_GAP = 1000; // 两次读数间隔更长，视为设备休眠或页面冻结，只计 1 秒
  function createClock(now, from) {
    let t = from || 0, last = now(), paused = false;
    function read() {
      const n = now();
      if (!paused) t += Math.min(Math.max(n - last, 0), MAX_GAP);
      last = n;
      return t;
    }
    return {
      read,
      pause() { read(); paused = true; },
      resume() { read(); paused = false; },
      get paused() { return paused; }
    };
  }
  const api = { createClock, MAX_GAP };
  root.QH = Object.assign(root.QH || {}, { clock: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
