// ガチャんこの鍋・ふた・コンロの絵を、design/gachanko の元の絵から作る → assets/img/gachanko/
//   node tools/make_nabe.js   （ffmpeg が要る）
// ・背景の白を抜き、細かいざらつきをならす（力士や景品の絵に合わせて、少しアニメ寄りに）
// ・ふたは鍋より横から見た形で描かれているので、鍋の口の丸みに合わせて形を直す
// ・流れる鍋は、茶色の絵から青・紫・金を作る（中の具の色はそのまま）
const { execFileSync: x } = require('child_process'), path = require('path'), fs = require('fs');
const SRC = path.join(__dirname, '../design/gachanko/'), OUT = path.join(__dirname, '../assets/img/gachanko/');
fs.mkdirSync(OUT, { recursive: true });
const run = (a, i) => x('ffmpeg', ['-v', 'error', '-y', ...a], { input: i, maxBuffer: 1e9 });
const save = (im, f, w) => run(['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${im.w}x${im.h}`, '-i', '-', ...(w ? ['-vf', `scale=${w}:-2:flags=area`] : []), '-c:v', 'libwebp', '-quality', '88', '-frames:v', '1', OUT + f], im.d);

/** 読み込み、ざらつきをならし、外側の白を抜く。holes＝絵の中の白い穴（1 を端とした割合） */
function cut(f, w, h, eq, holes = []) {
    const d = run(['-i', SRC + f, '-vf', `bilateral=sigmaS=9:sigmaR=0.10,bilateral=sigmaS=9:sigmaR=0.08,${eq},scale=${w}:${h}:flags=area,format=rgba`, '-f', 'rawvideo', '-']);
    const seen = new Uint8Array(w * h), st = [], lo = p => Math.min(d[p * 4], d[p * 4 + 1], d[p * 4 + 2]);
    const add = p => { if (!seen[p] && lo(p) > 225) { seen[p] = 1; st.push(p); } };
    for (let i = 0; i < w; i++) { add(i); add(w * (h - 1) + i); }
    for (let i = 0; i < h; i++) { add(i * w); add(i * w + w - 1); }
    for (const [a, b] of holes) add(Math.round(b * h) * w + Math.round(a * w));
    while (st.length) { const p = st.pop(), X = p % w; if (X) add(p - 1); if (X < w - 1) add(p + 1); if (p >= w) add(p - w); if (p < w * h - w) add(p + w); }
    for (let p = 0; p < w * h; p++) {
        if (seen[p]) { d[p * 4 + 3] = 0; continue; }
        if ([p - 1, p + 1, p - w, p + w].some(q => seen[q])) { d[p * 4 + 3] = 255 - lo(p); d[p * 4] = d[p * 4 + 1] = d[p * 4 + 2] = 15; }   // ふちは黒い線の濃さだけ残す
    }
    return { w, h, d };
}
const smp = (im, u, v) => { const X = Math.floor(u), Y = Math.floor(v), f = u - X, g = v - Y, o = [0, 0, 0, 0]; for (const [a, b, w] of [[0, 0, (1 - f) * (1 - g)], [1, 0, f * (1 - g)], [0, 1, (1 - f) * g], [1, 1, f * g]]) { const i = X + a, j = Y + b; if (i < 0 || j < 0 || i >= im.w || j >= im.h) continue; const p = (j * im.w + i) * 4, al = im.d[p + 3] / 255 * w; o[0] += im.d[p] * al; o[1] += im.d[p + 1] * al; o[2] += im.d[p + 2] * al; o[3] += al; } return o[3] ? [o[0] / o[3], o[1] / o[3], o[2] / o[3], o[3]] : [0, 0, 0, 0]; };
const make = (w, h, at) => { const d = Buffer.alloc(w * h * 4); for (let y = 0; y < h; y++) for (let X = 0; X < w; X++) { const c = at(X + .5, y + .5), p = (y * w + X) * 4; d[p] = c[0]; d[p + 1] = c[1]; d[p + 2] = c[2]; d[p + 3] = c[3] * 255; } return { w, h, d }; };

// --- 鍋とふた（場所は、元の絵を 1932×1932 で見た時の数字） ---
const N = 1024, k = N / 1932, im = cut('nabe_src.jpeg', N, N, 'eq=contrast=1.08:saturation=1.22:brightness=0.045', [[248 / 1932, 1230 / 1932], [1685 / 1932, 1230 / 1932]]);
const SPLIT = 773 * k, W = 906, H = 586, PS = 0.9;                           // PS＝鍋を上下に縮める割合
const X0 = 63, Y0 = 426, TOP = 76;                                           // 鍋の絵の左上（元）と、出す絵の中の鍋の上の端
const CX = 966 * k - X0, CY = TOP + (1180 * k - Y0) * PS, A = 632 * k, B = 372 * k * PS;   // ふたが収まる口の丸（真ん中・横・縦の半径）
const pot = make(W, H, (X, y) => { const v = (y - TOP) / PS + Y0; return v < SPLIT ? [0, 0, 0, 0] : smp(im, X + X0 - .5, v - .5); });
const sx = 638 / 579, up = 1.12 * sx, lo = B / (257 * k);                    // ふた：横・上半分・下半分の伸ばし方
const inv = dy => { if (dy < 0) return dy / up; let t = dy / lo; for (let i = 0; i < 20; i++) { const q = t / (257 * k); t -= (t * up + (lo - up) * t * Math.min(1, q) - dy) / (up + 2 * (lo - up) * q); } return t; };
const lid = make(W, H, (X, y) => {
    const v = inv(y - CY) + 483 * k, c = v > SPLIT ? [0, 0, 0, 0] : smp(im, (X - CX) / sx + 966 * k - .5, v - .5);
    const r = ((X - CX) / (A + 9)) ** 2 + ((y - CY - 9) / (B + 6)) ** 2, s = r < 1 ? .62 * Math.min(1, (1 - r) * 14) : 0, a = c[3] + s * (1 - c[3]);   // まわりに落ちる影
    return a ? [c[0] * c[3] / a, c[1] * c[3] / a, c[2] * c[3] / a, a] : c;
});
save(pot, 'nabe.webp'); save(lid, 'futa.webp');

// --- 色ちがい（暗い所 → 中間 → 明るい所） ---
const RAMP = {
    nami: null,
    jo: [[6, 10, 26], [24, 70, 150], [72, 148, 226], [232, 246, 255]],
    tokujo: [[14, 6, 26], [84, 34, 142], [160, 92, 220], [248, 236, 255]],
    kiwami: [[34, 16, 2], [196, 122, 10], [255, 208, 58], [255, 252, 222]],
};
const inFood = (X, y) => ((X - CX) / (598 * k)) ** 2 + ((y - CY - 14) / (347 * k * PS)) ** 2 < 1;   // 口の内側は塗り替えない
const tint = (src, R, food) => make(W, H, (X, y) => {
    const c = smp(src, X - .5, y - .5); if (!R || !c[3] || (food && inFood(X, y))) return c;
    const l = (c[0] * .4 + c[1] * .4 + c[2] * .2) / 255, t = Math.max(0, Math.min(2.999, l < .12 ? l / .12 * .35 : l < .42 ? .35 + (l - .12) / .30 * 1.25 : 1.6 + (l - .42) / .5 * 1.4)), i = Math.floor(t);
    return [0, 1, 2].map(z => R[i][z] + (R[i + 1][z] - R[i][z]) * (t - i)).concat(c[3]);
});
for (const [t, R] of Object.entries(RAMP)) { save(tint(pot, R, true), `nabe_${t}.webp`, 560); save(tint(lid, R, false), `futa_${t}.webp`, 560); }

// --- コンロ（まわりの余白を落とす） ---
const kon = cut('konro_src.jpeg', 1360, 765, 'eq=contrast=1.12:saturation=1.25:brightness=0.04');
let a = [9e9, 9e9, 0, 0]; for (let y = 0; y < kon.h; y++) for (let X = 0; X < kon.w; X++) if (kon.d[(y * kon.w + X) * 4 + 3] > 40) a = [Math.min(a[0], X), Math.min(a[1], y), Math.max(a[2], X), Math.max(a[3], y)];
save(make(a[2] - a[0] + 1, a[3] - a[1] + 1, (X, y) => smp(kon, X + a[0] - .5, y + a[1] - .5)), 'konro.webp');
console.log('コンロの切り抜き', a, '口の真ん中', CX.toFixed(1), CY.toFixed(1));
// --- 背景（場所は 1600×900 で見た時の数字） ---
// 左の壁の道具（おたまなど）は「戻る」ボタンと重なるので、右の空いた壁へ移し、あとは無地のタイルで埋める
// スマホでは「戻る」がもっと左の端に来るので、左の棚もない絵を別に作る。換気扇は切り抜いて、画面の枠の下に付ける（css の .gc-fan）
{
    const w = 2000, h = 1125, q = w / 1600, src = run(['-i', SRC + 'haikei_src.jpeg', '-vf', `scale=${w}:${h}:flags=lanczos,format=rgb24`, '-f', 'rawvideo', '-']);
    const at = (b, X, y, z) => b[(y * w + X) * 3 + z];
    /** from の絵の (x+dx, y+dy) を、mask の中だけ to に写す。まわりの明るさの差はなめらかに足して、つぎ目を消す */
    const clone = (to, from, box, mask, dx, dy, soft = 9) => {
        const [x0, y0, x1, y1] = box.map(v => Math.round(v * q)), inn = (X, y) => X >= x0 && X < x1 && y >= Math.max(0, y0) && y < y1 && mask(X / q, y / q);
        // つぎ目のタイルの線が一番そろう、ずらし方を探す
        const med = ds => [0, 1, 2].map(z => ds.map(d => d[z]).sort((i, j) => i - j)[ds.length >> 1]);   // 物が重なる所に引っぱられないよう、真ん中の値を使う
        const ring = []; for (let y = y0 < 0 ? 0 : y0 - 1; y <= y1; y++) for (let X = x0 - 1; X <= x1; X++) if (X >= 0 && !inn(X, y) && (inn(X + 1, y) || inn(X - 1, y) || inn(X, y + 1) || (y && inn(X, y - 1)))) ring.push([X, y]);
        let best = [9e99]; for (let a = -14; a <= 14; a++) for (let b = y0 <= 0 ? 0 : -6; b <= (y0 <= 0 ? 0 : 6); b++) { const D = Math.round(dx * q) + a, E = Math.round(dy * q) + b; let v = 0; const ds = []; for (const [X, y] of ring) { if (y + E < 0) continue; const d = [0, 1, 2].map(z => at(to, X, y, z) - at(from, X + D, y + E, z)); ds.push(d); } const m = med(ds); ds.forEach(d => v += Math.min(40, Math.abs(d[0] - m[0]) + Math.abs(d[1] - m[1]) + Math.abs(d[2] - m[2]))); if (v / ds.length < best[0]) best = [v / ds.length, D, E]; }
        const [, D, E] = best, G = 10; let pts = ring.filter((_, n) => n % 3 === 0 && ring[n][1] + E >= 0).map(([X, y]) => [X, y, ...[0, 1, 2].map(z => at(to, X, y, z) - at(from, X + D, y + E, z))]);
        const M = med(pts.map(p => p.slice(2))); pts = pts.filter(p => Math.abs(p[2] - M[0]) + Math.abs(p[3] - M[1]) + Math.abs(p[4] - M[2]) < 34);   // 線や物に当たった所は数えない
        const grid = new Map(), dif = (gx, gy) => { const k = gx + ',' + gy; if (!grid.has(k)) { let s = 0, o = [0, 0, 0]; for (const p of pts) { const r = 1 / (((p[0] - gx * G) ** 2 + (p[1] - gy * G) ** 2) ** 1.5 + 60); s += r; for (let z = 0; z < 3; z++) o[z] += p[2 + z] * r; } grid.set(k, o.map(v => v / s)); } return grid.get(k); };
        const F = Math.round(soft * q), edge = (X, y) => { let m = F; for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1], [.7, .7], [-.7, .7], [.7, -.7], [-.7, -.7]]) for (let r = 1; r < m; r++) { const a = Math.round(X + i * r), b = Math.round(y + j * r); if (a < 0 || b < 0) break; if (!inn(a, b)) { m = r; break; } } return m / F; };   // ふちは元の絵と混ぜる
        const out = []; for (let y = Math.max(0, y0); y < y1; y++) for (let X = x0; X < x1; X++) if (X >= 0 && inn(X, y)) { const e = edge(X, y), gx = Math.floor(X / G), gy = Math.floor(y / G), f = X / G - gx, g = y / G - gy; for (let z = 0; z < 3; z++) { const d = (dif(gx, gy)[z] * (1 - f) + dif(gx + 1, gy)[z] * f) * (1 - g) + (dif(gx, gy + 1)[z] * (1 - f) + dif(gx + 1, gy + 1)[z] * f) * g; out.push([(y * w + X) * 3 + z, Math.max(0, Math.min(255, at(from, X + D, y + E, z) + d)) * e + at(to, X, y, z) * (1 - e)]); } }
        for (const [p, v] of out) to[p] = v;
        console.log('写した', box, 'ずらし', (D / q).toFixed(1), (E / q).toFixed(1), '線のずれ', best[0].toFixed(1));
    };
    const put = (b, f) => run(['-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${w}x${h}`, '-i', '-', '-c:v', 'libwebp', '-quality', '80', '-frames:v', '1', OUT + f], b);
    const tool = (X, y) => y < (X > 306 ? 316 : 290), bg = Buffer.from(src);
    clone(bg, src, [1112, 66, 1414, 316], (X, y) => tool(X - 906, y), -906, 0);   // 道具を右の壁へ
    clone(bg, src, [206, 66, 524, 316], (X, y) => tool(X, y) && X < (y < 205 ? 524 : y < 262 ? 517 : 508), 906, 0, 6);                             // 左は無地のタイル
    put(bg, 'haikei.webp');
    clone(bg, src, [-2, 180, 204, 425], (X, y) => y < (X < 80 ? 425 : X < 196 ? 343 : 300), 544, 0, 7);
    clone(bg, src, [-2, 0, 204, 262], () => true, 1174, 0, 7);                        // 棚もなくす
    put(bg, 'haikei_s.webp');
    // 換気扇：外側のタイルを抜く（黒い線で止まる）
    const x0 = Math.round(450 * q), W2 = Math.round(700 * q), H2 = Math.round(64 * q), o = Buffer.alloc(W2 * H2 * 4), seen = new Uint8Array(W2 * H2), st = [];
    const lum = p => { const X = p % W2 + x0, y = Math.floor(p / W2); return (at(src, X, y, 0) + at(src, X, y, 1) + at(src, X, y, 2)) / 3; }, add = p => { if (!seen[p] && lum(p) > 92) { seen[p] = 1; st.push(p); } };
    for (let i = 0; i < W2; i++) add(W2 * (H2 - 1) + i); for (let i = 0; i < H2; i++) { add(i * W2); add(i * W2 + W2 - 1); }
    while (st.length) { const p = st.pop(), X = p % W2; if (X) add(p - 1); if (X < W2 - 1) add(p + 1); if (p >= W2) add(p - W2); if (p < W2 * H2 - W2) add(p + W2); }
    for (let p = 0; p < W2 * H2; p++) { const X = p % W2 + x0, y = Math.floor(p / W2), e = [p - 1, p + 1, p - W2, p + W2].some(v => seen[v]); for (let z = 0; z < 3; z++) o[p * 4 + z] = e ? 25 : at(src, X, y, z); o[p * 4 + 3] = seen[p] ? 0 : e ? 190 : 255; }
    save({ w: W2, h: H2, d: o }, 'kankisen.webp');
}
console.log('コンロの切り抜き', a, '口の真ん中', CX.toFixed(1), CY.toFixed(1));
