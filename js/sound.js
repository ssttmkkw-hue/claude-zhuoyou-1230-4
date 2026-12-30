/* 轻量音效：现场合成短音，没有音频文件。浏览器不支持或玩家关掉时安静跳过，不影响游戏。
   声音只对应公开的动静（落笔、谁交了猜词、收笔、揭晓），不会透露词语。 */
(function (root) {
  'use strict';
  const KEY = 'quhua.sound';
  // 每个音：[频率, 开始秒, 时长, 音量]
  const TUNES = {
    drop: [[330, 0, .07, .5]],
    guess: [[523, 0, .08, .5], [659, .07, .1, .5]],
    rival: [[294, 0, .09, .4], [294, .12, .09, .4]],
    finish: [[392, 0, .1, .5], [523, .1, .16, .5]],
    late: [[880, 0, .06, .35], [880, .16, .06, .35]],
    good: [[523, 0, .12, .5], [659, .11, .12, .5], [784, .22, .24, .5]],
    bad: [[330, 0, .16, .45], [247, .15, .26, .45]]
  };
  let on = true, ctx = null;
  try { on = localStorage.getItem(KEY) !== 'off'; } catch { /* 读不到就按默认开 */ }
  /* 手机浏览器要在触摸里先唤醒一次，之后定时触发的声音才放得出来。 */
  function wake() {
    if (!on) return;
    try {
      if (!ctx) { const C = root.AudioContext || root.webkitAudioContext; if (!C) return; ctx = new C(); }
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
    } catch { ctx = null; }
  }
  function play(name) {
    if (!on || !ctx || ctx.state !== 'running' || document.hidden) return false;
    for (const [f, at, len, vol] of TUNES[name]) {
      const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at;
      o.type = 'triangle'; o.frequency.value = f;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * .3, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + len);
      o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + len + .02);
    }
    return true;
  }
  function set(v) { on = v; try { localStorage.setItem(KEY, v ? 'on' : 'off'); } catch { /* 只在本页有效 */ } wake(); }
  for (const t of ['pointerup', 'touchend', 'keydown', 'click']) document.addEventListener(t, wake, { capture: true, passive: true });
  root.QH = Object.assign(root.QH || {}, { sound: { play, set, get on() { return on; } } });
})(window);
