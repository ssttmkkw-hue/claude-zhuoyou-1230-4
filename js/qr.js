/* 二维码：把一条短链接变成黑白格，给旁边的人扫。只做用得上的一小部分：字节模式、纠错 L 级、1 到 10 型（最长 271 字节）；6 型起数据分成几块，交错着放，10 型的几块不一样长。
   make 返回 [[0|1]]，1 为黑；太长返回 null。全在本机算，不请求任何服务。 */
(function (root) {
  'use strict';
  const DATA = [19, 34, 55, 80, 108, 136, 156, 194, 232, 274], ECC = [7, 10, 15, 20, 26, 18, 20, 24, 30, 18], BLOCKS = [1, 1, 1, 1, 1, 2, 2, 2, 2, 4], MAX = 271; // ECC 是每一块的
  const EXP = [], LOG = []; for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 285; }
  const mul = (a, b) => a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0;
  /* 里德-所罗门校验码。 */
  function check(data, n) {
    let gen = [1]; for (let i = 0; i < n; i++) { const next = [...gen, 0]; gen.forEach((g, j) => { next[j + 1] ^= mul(g, EXP[i]); }); gen = next; }
    const left = [...data, ...Array(n).fill(0)]; for (let i = 0; i < data.length; i++) { const k = left[i]; if (k) gen.forEach((g, j) => { left[i + j] ^= mul(g, k); }); }
    return left.slice(data.length);
  }
  const MASKS = [(r, c) => (r + c) % 2, r => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2, (r, c) => r * c % 2 + r * c % 3, (r, c) => (r * c % 2 + r * c % 3) % 2, (r, c) => ((r + c) % 2 + r * c % 3) % 2];
  /* 有多难扫：同色连成一长条、一大块、像定位角的花纹、黑白不匀，都要扣分。 */
  function cost(m) {
    const n = m.length; let sum = 0, dark = 0;
    for (const at of [(i, j) => m[i][j], (i, j) => m[j][i]]) for (let i = 0; i < n; i++) {
      let run = 1, line = ''; for (let j = 0; j < n; j++) { line += at(i, j); if (j && at(i, j) === at(i, j - 1)) { run++; if (run === 5) sum += 3; else if (run > 5) sum++; } else run = 1; }
      for (const pat of ['10111010000', '00001011101']) for (let j = line.indexOf(pat); j >= 0; j = line.indexOf(pat, j + 1)) sum += 40;
    }
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { dark += m[r][c]; if (r && c && m[r][c] === m[r - 1][c] && m[r][c] === m[r][c - 1] && m[r][c] === m[r - 1][c - 1]) sum += 3; }
    return sum + Math.floor(Math.abs(dark / n / n * 100 - 50) / 5) * 10;
  }
  /* 第 v+1 型里固定不变的格子：定位角、校正图形、标尺、型号。写格式的格子先占着位子，fixed 里记为 2。scan.js 认码时也用。 */
  function frame(v) {
    const n = 21 + v * 4, m = Array.from({ length: n }, () => Array(n).fill(0)), fixed = m.map(r => r.map(() => 0));
    const set = (r, c, x) => { if (r >= 0 && c >= 0 && r < n && c < n) { m[r][c] = x ? 1 : 0; fixed[r][c] = 1; } };
    for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    for (const [r, c] of [[3, 3], [3, n - 4], [n - 4, 3]]) for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) { const d = Math.max(Math.abs(i), Math.abs(j)); set(r + i, c + j, d !== 2 && d !== 4); }
    const far = n - 7, half = (far + 6) / 2, spots = !v ? [] : v < 6 ? [[far, far]] : [[far, far], [half, half], [half, far], [far, half], [6, half], [half, 6]]; // 校正图形；7 型起中间多一排
    for (const [r, c] of spots) for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) set(r + i, c + j, Math.max(Math.abs(i), Math.abs(j)) !== 1);
    if (v >= 6) { let x = v + 1 << 12; for (let i = 17; i >= 12; i--) if (x >> i & 1) x ^= 0x1f25 << i - 12; const f = v + 1 << 12 | x; for (let i = 0; i < 18; i++) { const a = Math.floor(i / 3), b = n - 11 + i % 3; set(a, b, f >> i & 1); set(b, a, f >> i & 1); } } // 7 型起要写明是几型
    formatAt(n).forEach(l => l.forEach(([r, c]) => { fixed[r][c] = 2; })); set(n - 8, 8, 1);
    return { n, m, fixed };
  }
  /* 格式写两遍，各 15 格，从低位起。 */
  const formatAt = n => [Array.from({ length: 15 }, (_, i) => i < 6 ? [i, 8] : i < 8 ? [i + 1, 8] : i === 8 ? [8, 7] : [8, 14 - i]), Array.from({ length: 15 }, (_, i) => i < 8 ? [8, n - 1 - i] : [n - 15 + i, 8])];
  function formatOf(mask) { const d = 8 | mask; let x = d << 10; for (let i = 14; i >= 10; i--) if (x >> i & 1) x ^= 0x537 << i - 10; return (d << 10 | x) ^ 0x5412; }
  /* 放数据的格子，按先后。 */
  function order(n, fixed) { const out = []; for (let right = n - 1; right > 0; right -= 2) { if (right === 6) right = 5; for (let k = 0; k < n; k++) for (const c of [right, right - 1]) { const r = (right + 1 & 2) === 0 ? n - 1 - k : k; if (!fixed[r][c]) out.push([r, c]); } } return out; }
  function make(text) {
    const bytes = [...new TextEncoder().encode(text)], v = DATA.findIndex((n, i) => bytes.length + (i < 9 ? 2 : 3) <= n); if (v < 0) return null;
    const bits = [], push = (x, n) => { for (let i = n - 1; i >= 0; i--) bits.push(x >> i & 1); }; push(4, 4); push(bytes.length, v < 9 ? 8 : 16); bytes.forEach(b => push(b, 8)); push(0, Math.min(4, DATA[v] * 8 - bits.length)); while (bits.length % 8) bits.push(0);
    const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2)); for (let i = 0; data.length < DATA[v]; i++) data.push(i % 2 ? 17 : 236);
    const size = Math.floor(DATA[v] / BLOCKS[v]), long = DATA[v] % BLOCKS[v], from = i => i * size + Math.max(0, i - BLOCKS[v] + long); // 分不匀时，多出来的一个字节给后面几块
    const parts = Array.from({ length: BLOCKS[v] }, (_, i) => data.slice(from(i), from(i + 1))), codes = parts.map(p => check(p, ECC[v])), weave = l => l[l.length - 1].flatMap((_, i) => l.filter(p => i < p.length).map(p => p[i]));
    const all = [...weave(parts), ...weave(codes)], { n, m, fixed } = frame(v), slots = formatAt(n);
    const format = mask => { const f = formatOf(mask); slots.forEach(l => l.forEach(([r, c], i) => { m[r][c] = f >> i & 1; })); };
    format(0); order(n, fixed).forEach(([r, c], at) => { m[r][c] = at < all.length * 8 ? all[at >> 3] >> 7 - (at & 7) & 1 : 0; });
    let best = null; const flip = f => m.forEach((row, r) => row.forEach((_, c) => { if (!fixed[r][c] && !f(r, c)) row[c] ^= 1; }));
    MASKS.forEach((f, i) => { format(i); flip(f); const s = cost(m); if (!best || s < best.s) best = { s, m: m.map(r => r.slice()) }; flip(f); });
    return best.m;
  }
  const api = { MAX, DATA, ECC, BLOCKS, EXP, LOG, MASKS, mul, frame, formatAt, formatOf, order, make };
  root.QH = Object.assign(root.QH || {}, { qr: api });
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
