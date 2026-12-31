/* 认二维码：给一张图（相机的一帧或一张照片），读出里面的字。只认 qr.js 画得出的那几型，正好够认自己家的码。
   先把图分成黑白，找三个定位角，推出整张码怎么斜着摆，再一格格读，最后用校验码改掉读错的。全在本机算，不碰相机，也不请求任何服务。 */
(function (root) {
  'use strict';
  const Q = root.QH && root.QH.qr || require('./qr.js'), { EXP, LOG, mul } = Q, inv = a => EXP[255 - LOG[a]];
  const frames = Q.DATA.map((_, v) => { const f = Q.frame(v), known = []; f.fixed.forEach((row, r) => row.forEach((x, c) => { if (x === 1) known.push([c + .5, r + .5, f.m[r][c]]); })); return { ...f, known, slots: Q.formatAt(f.n), order: Q.order(f.n, f.fixed) }; });

  /* 每个点和周围一圈的平均亮度比，暗一截的算黑；这样一边亮一边暗也分得清。 */
  function light(rgba, w, h) {
    const g = new Uint8Array(w * h), mean = new Float32Array(w * h), sum = new Float64Array((w + 1) * (h + 1)), R = Math.max(8, Math.min(w, h) >> 3);
    for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = rgba[j] + 2 * rgba[j + 1] + rgba[j + 2] >> 2;
    for (let y = 0; y < h; y++) for (let x = 0, line = 0; x < w; x++) { line += g[y * w + x]; sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + line; }
    for (let y = 0; y < h; y++) { const a = Math.max(0, y - R) * (w + 1), b = Math.min(h, y + R + 1) * (w + 1), tall = (b - a) / (w + 1); for (let x = 0; x < w; x++) { const l = Math.max(0, x - R), r = Math.min(w, x + R + 1); mean[y * w + x] = (sum[b + r] - sum[a + r] - sum[b + l] + sum[a + l]) / tall / (r - l); } }
    return { g, mean, w, h };
  }
  /* 定位角横着竖着穿过正中，都是黑白黑白黑，宽 1、1、3、1、1。 */
  const like = (a, b, c, d, e) => { const m = (a + b + c + d + e) / 7, t = m * .65 + .5; return m >= 1.4 && Math.abs(a - m) < t && Math.abs(b - m) < t && Math.abs(c - 3 * m) < 2 * t && Math.abs(d - m) < t && Math.abs(e - m) < t; };
  function corners({ g, mean, w, h }) {
    const dark = (x, y) => { const i = y * w + x; return g[i] < mean[i] * .93; }, found = [];
    /* 从中间往两头数，返回正中的位置和总宽。 */
    const cross = (x, y, dx, dy, max) => {
      const run = s => { const n = [0, 0, 0]; let i = s > 0 ? 1 : 0, k = 0; for (; k < 3 && i < max; i++) { const px = x + dx * s * i, py = y + dy * s * i; if (px < 0 || py < 0 || px >= w || py >= h) { if (k < 2) return null; break; } if (dark(px, py) !== (k !== 1)) { k++; if (k === 3) break; } n[k]++; } return n[2] ? n : null; };
      const a = run(-1), b = run(1); if (!a || !b || !like(a[2], a[1], a[0] + b[0], b[1], b[2])) return null;
      return { at: (dx ? x : y) + (b[0] - a[0] + 1) / 2 + .5, size: a[0] + a[1] + a[2] + b[0] + b[1] + b[2] };
    };
    for (let y = 1; y < h; y += 2) {
      const runs = [0, 0, 0, 0, 0]; let was = dark(0, y), len = 0;
      for (let x = 0; x <= w; x++) {
        const now = x < w && dark(x, y); if (x < w && now === was) { len++; continue; }
        runs.shift(); runs.push(len);
        if (was && like(...runs)) {
          const wide = runs.reduce((a, b) => a + b, 0), cx = Math.floor(x - runs[4] - runs[3] - runs[2] / 2), v = cross(cx, y, 0, 1, wide * 2), u = v && cross(cx, Math.min(h - 1, Math.floor(v.at)), 1, 0, wide * 2);
          if (u && v.size < u.size * 2 && u.size < v.size * 2) { const p = { x: u.at, y: v.at, size: (u.size + v.size) / 2, n: 1 }, near = found.find(q => Math.hypot(q.x - p.x, q.y - p.y) < q.size / 3.5 && p.size < q.size * 1.6 && q.size < p.size * 1.6); if (near) { for (const k of ['x', 'y', 'size']) near[k] = (near[k] * near.n + p[k]) / (near.n + 1); near.n++; } else found.push(p); }
        }
        was = now; len = 1;
      }
    }
    return found.sort((a, b) => b.n * b.size - a.n * a.size).slice(0, 9);
  }
  /* 三个三个地配，越像等腰直角的越先试。返回 [左上, 右上, 左下]。 */
  function triples(list) {
    const out = [], far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) for (let k = j + 1; k < list.length; k++) {
      const t = [list[i], list[j], list[k]], sizes = t.map(p => p.size), [a, b, c] = t.map((p, m) => ({ p, d: far(t[(m + 1) % 3], t[(m + 2) % 3]) })).sort((x, y) => y.d - x.d), ab = far(a.p, b.p), ac = far(a.p, c.p); if (Math.max(...sizes) > Math.min(...sizes) * 2 || Math.min(ab, ac) < Math.max(...sizes) * 1.3) continue;
      const cos = ((b.p.x - a.p.x) * (c.p.x - a.p.x) + (b.p.y - a.p.y) * (c.p.y - a.p.y)) / ab / ac, bad = Math.abs(cos) + Math.abs(ab - ac) / Math.max(ab, ac) + (Math.max(...sizes) / Math.min(...sizes) - 1) * .5; if (bad > 1.1) continue;
      const turn = (b.p.x - a.p.x) * (c.p.y - a.p.y) - (b.p.y - a.p.y) * (c.p.x - a.p.x); out.push({ bad, t: turn > 0 ? [a.p, b.p, c.p] : [a.p, c.p, b.p] });
    }
    return out.sort((a, b) => a.bad - b.bad).slice(0, 5).map(x => x.t);
  }
  /* 由四个点定下“第几格在图上哪里”。from、to 都是 [[x, y]]。 */
  function warp(from, to) {
    const m = []; from.forEach(([x, y], i) => { const [u, v] = to[i]; m.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]); });
    for (let i = 0; i < 8; i++) { let p = i; for (let r = i + 1; r < 8; r++) if (Math.abs(m[r][i]) > Math.abs(m[p][i])) p = r; if (Math.abs(m[p][i]) < 1e-9) return null; [m[i], m[p]] = [m[p], m[i]]; for (let r = 0; r < 8; r++) if (r !== i) { const f = m[r][i] / m[i][i]; if (f) for (let c = i; c < 9; c++) m[r][c] -= f * m[i][c]; } }
    return m.map((r, i) => r[8] / r[i]);
  }
  /* 某一格有多黑：1 为很黑，−1 为很白。 */
  const ink = (pic, k, x, y) => { const d = k[6] * x + k[7] * y + 1, px = Math.floor((k[0] * x + k[1] * y + k[2]) / d), py = Math.floor((k[3] * x + k[4] * y + k[5]) / d); if (!(px >= 0 && py >= 0 && px < pic.w && py < pic.h)) return 0; const i = py * pic.w + px, v = (pic.mean[i] - pic.g[i]) / 24; return v > 1 ? 1 : v < -1 ? -1 : v; };
  /* 照这样摆，固定的格子对上多少，最多为 1。 */
  function fit(pic, k, known) { let s = 0; for (const [x, y, on] of known) { const v = ink(pic, k, x, y); s += on ? v : -v; } return s / known.length; }
  /* 三个角定下大概，右下那个校正图形在附近找，然后四个点一起微调到最合。返回几种可能，最合的在前。 */
  function place(pic, [a, b, c], f, v) {
    const n = f.n, far = v ? n - 6.5 : n - 3.5, from = [[3.5, 3.5], [n - 3.5, 3.5], [3.5, n - 3.5], [far, far]], ex = [(b.x - a.x) / (n - 7), (b.y - a.y) / (n - 7)], ey = [(c.x - a.x) / (n - 7), (c.y - a.y) / (n - 7)], at = (x, y) => [a.x + ex[0] * (x - 3.5) + ey[0] * (y - 3.5), a.y + ex[1] * (x - 3.5) + ey[1] * (y - 3.5)];
    let ends = [[far, far]]; if (v) { // 校正图形：正中一格黑，外面一圈白，再一圈黑
      const flat = [ex[0], ey[0], at(0, 0)[0], ex[1], ey[1], at(0, 0)[1], 0, 0], reach = Math.min(7, 2 + n / 9), hits = [];
      for (let i = -reach; i <= reach; i += .5) for (let j = -reach; j <= reach; j += .5) { let s = 0; for (let r = -2; r <= 2; r++) for (let q = -2; q <= 2; q++) { const z = ink(pic, flat, far + i + q, far + j + r); s += Math.max(Math.abs(r), Math.abs(q)) === 1 ? -z : z; } if (s > 9) hits.push({ s: s - Math.hypot(i, j) * .3, p: [far + i, far + j] }); }
      hits.sort((x, y) => y.s - x.s); ends = []; for (const x of hits) if (ends.length < 3 && ends.every(e => Math.hypot(e[0] - x.p[0], e[1] - x.p[1]) > 1.5)) ends.push(x.p); if (!ends.length) ends = [[far, far]];
    }
    const unit = Math.hypot(...ex) / 2 + Math.hypot(...ey) / 2;
    return ends.map(e => {
      const to = [[a.x, a.y], [b.x, b.y], [c.x, c.y], at(...e)]; let k = warp(from, to), s = k ? fit(pic, k, f.known) : -1; if (s < .3) return { k, s };
      for (let step = .6; step > .08 && s < .995; step /= 2) for (let again = 0, better = true; better && again < 6; again++) { better = false; for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) for (const d of [step * unit, -step * unit]) { to[i][j] += d; const k2 = warp(from, to), s2 = k2 ? fit(pic, k2, f.known) : -1; if (s2 > s + 1e-6) { k = k2; s = s2; better = true; } else to[i][j] -= d; } }
      return { k, s };
    });
  }
  /* 里德-所罗门：把读错的字节改回来，改不了返回 null。 */
  function mend(block, e) {
    const code = block.slice(), n = code.length, odd = () => Array.from({ length: e }, (_, i) => code.reduce((s, b) => mul(s, EXP[i]) ^ b, 0)), S = odd(); if (S.every(x => !x)) return code;
    let C = [1], B = [1], L = 0, m = 1, b = 1; // 找出错误位置的多项式，低次在前
    for (let i = 0; i < e; i++) { let d = S[i]; for (let j = 1; j <= L; j++) d ^= mul(C[j] || 0, S[i - j]); if (!d) { m++; continue; } const T = C.slice(), f = mul(d, inv(b)); B.forEach((x, j) => { C[j + m] = (C[j + m] || 0) ^ mul(f, x); }); for (let j = 0; j < C.length; j++) C[j] = C[j] || 0; if (2 * L <= i) { L = i + 1 - L; B = T; b = d; m = 1; } else m++; }
    if (L * 2 > e) return null; const val = (p, x) => p.reduceRight((s, c) => mul(s, x) ^ c, 0), W = Array.from({ length: e }, (_, i) => { let s = 0; for (let j = 0; j <= i; j++) s ^= mul(C[j] || 0, S[i - j]); return s; }), D = C.map((c, j) => j % 2 ? c : 0).slice(1); let hit = 0;
    for (let i = 0; i < n; i++) { const X = EXP[(n - 1 - i) % 255], Y = inv(X); if (val(C, Y)) continue; const d = val(D, Y); if (!d) return null; code[i] ^= mul(X, mul(val(W, Y), inv(d))); hit++; }
    return hit === L && odd().every(x => !x) ? code : null;
  }
  /* 按摆好的样子把格子读出来，拆开、改错、还原成字。 */
  function decode(pic, k, f, v) {
    const bit = (r, c) => { let s = 0; for (const [x, y] of [[.5, .5], [.3, .5], [.7, .5], [.5, .3], [.5, .7]]) s += ink(pic, k, c + x, r + y); return s > 0 ? 1 : 0; };
    const seen = f.slots.map(l => l.reduce((a, [r, c], i) => a | bit(r, c) << i, 0)), off = x => { let n = 0; for (; x; x &= x - 1) n++; return n; }, [mask, wrong] = Q.MASKS.map((_, i) => [i, Math.min(...seen.map(s => off(s ^ Q.formatOf(i))))]).sort((a, b) => a[1] - b[1])[0]; if (wrong > 3) return null;
    const { DATA: { [v]: total }, ECC: { [v]: e }, BLOCKS: { [v]: n } } = Q, bytes = Array(total + e * n).fill(0); f.order.forEach(([r, c], i) => { if (i < bytes.length * 8) bytes[i >> 3] |= (bit(r, c) ^ (Q.MASKS[mask](r, c) ? 0 : 1)) << 7 - (i & 7); });
    const small = Math.floor(total / n), long = total % n, blocks = Array.from({ length: n }, () => []); let at = 0; // 分不匀时，后面几块多一个字节，见 qr.js
    for (let i = 0; i <= small; i++) for (let j = 0; j < n; j++) if (i < small || j >= n - long) blocks[j].push(bytes[at++]); for (let i = 0; i < e; i++) for (let j = 0; j < n; j++) blocks[j].push(bytes[at++]);
    const data = []; for (const b of blocks) { const good = mend(b, e); if (!good) return null; data.push(...good.slice(0, -e)); }
    let pos = 0; const take = len => { let x = 0; for (; len--; pos++) x = x << 1 | (data[pos >> 3] >> 7 - (pos & 7) & 1); return x; }; if (take(4) !== 4) return null; const len = take(v < 9 ? 8 : 16); if (pos + len * 8 > data.length * 8) return null;
    try { return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from({ length: len }, () => take(8))); } catch { return null; }
  }
  /* 给 RGBA 的点阵，读到返回文字，没有就返回 null。 */
  function read(rgba, w, h) {
    if (w < 40 || h < 40) return null; const pic = light(rgba, w, h);
    for (const t of triples(corners(pic))) {
      const leg = (Math.hypot(t[1].x - t[0].x, t[1].y - t[0].y) + Math.hypot(t[2].x - t[0].x, t[2].y - t[0].y)) / 2, guess = leg / (t.reduce((a, p) => a + p.size, 0) / 21); // 两个角隔几格；斜着放时会估少，所以往大里多试几型
      const ways = frames.flatMap((f, v) => { const n = f.n - 7; return n < guess * .75 - 3 || n > guess * 1.6 + 4 ? [] : place(pic, t, f, v).map(p => ({ ...p, f, v })); }).filter(p => p.k && p.s > .45).sort((a, b) => b.s - a.s).slice(0, 4);
      for (const p of ways) { const text = decode(pic, p.k, p.f, p.v); if (text !== null) return text; }
    }
    return null;
  }
  const api = { read };
  root.QH = Object.assign(root.QH || {}, { scan: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
