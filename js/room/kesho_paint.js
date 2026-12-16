/**
 * 化粧まわし：白い化粧まわしの絵に、前垂れの絵と色を付ける（js/room/dressing.js が使う）。
 * - 白い化粧まわし（体なし）：assets/img/body/kesho/mawashi.png。前垂れの絵の大きさ・位置はこれの前垂れに合わせる
 *   （景品の絵は、前垂れのベース design/kesho_maedare_base.png に描いた物。大きさ・背景はちがっても合わせる）
 * - 体：assets/img/body/kesho/*.png（白い化粧まわしを付けたポーズの絵）
 * 白い所を「帯・前垂れ・三日月の布・縦の綱・横の綱・房」に分け、前垂れには絵を写し（ポーズの傾きに合わせた向きの囲みの割合で）、
 * ほかは白の明るさ（しわ・影）を残して色だけ変える。試しのページ：tools/kesho_paint_test.html
 */
const KeshoPaint = {
    /** 白い所（色みが少なく明るい） */
    isWhite(r, g, b, a) { const mx = Math.max(r, g, b), mn = Math.min(r, g, b); return a > 128 && mx - mn < 30 && mn > 95; },

    /** 絵の白い所を分ける。hint：ポーズの傾き（度）の見当。left：前垂れの左が足で隠れている絵の、本当の左の端の線 [[上の x, y], [下の x, y]] */
    segments(px, W, H, hint = 0, left = null) {
        const m = new Uint8Array(W * H);
        for (let i = 0; i < W * H; i++) if (this.isWhite(px[i * 4], px[i * 4 + 1], px[i * 4 + 2], px[i * 4 + 3])) m[i] = 1;
        const lab = new Int32Array(W * H), comps = [];
        for (let s = 0; s < W * H; s++) {
            if (!m[s] || lab[s]) continue;
            const id = comps.length + 1, list = [s]; lab[s] = id;
            for (let q = 0; q < list.length; q++) {
                const k = list[q], X = k % W, Y = (k - X) / W;
                if (X > 0 && m[k - 1] && !lab[k - 1]) { lab[k - 1] = id; list.push(k - 1); }
                if (X < W - 1 && m[k + 1] && !lab[k + 1]) { lab[k + 1] = id; list.push(k + 1); }
                if (Y > 0 && m[k - W] && !lab[k - W]) { lab[k - W] = id; list.push(k - W); }
                if (Y < H - 1 && m[k + W] && !lab[k + W]) { lab[k + W] = id; list.push(k + W); }
            }
            comps.push({ id, list });
        }
        comps.sort((a, b) => b.list.length - a.list.length);
        const apron = comps[0];
        if (!apron) return null;
        // 向き：前垂れを一番小さく囲む向き（見当 ±25°）
        const step = Math.max(1, Math.floor(apron.list.length / 4000));
        let best = hint, bestArea = Infinity;
        for (let deg = hint - 25; deg <= hint + 25; deg++) {
            const t = deg * Math.PI / 180, co = Math.cos(t), si = Math.sin(t);
            let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
            for (let q = 0; q < apron.list.length; q += step) {
                const k = apron.list[q], X = k % W, Y = (k - X) / W, u = X * co + Y * si, v = -X * si + Y * co;
                if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
            }
            const area = (u1 - u0) * (v1 - v0) * (1 + Math.abs(deg - hint) / 400);
            if (area < bestArea) { bestArea = area; best = deg; }
        }
        const t = best * Math.PI / 180, co = Math.cos(t), si = Math.sin(t);
        const UV = k => { const X = k % W, Y = (k - X) / W; return [X * co + Y * si, -X * si + Y * co]; };
        const rng = list => { let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (const k of list) { const [u, v] = UV(k); if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; } return { u0, u1, v0, v1 }; };
        const A = rng(apron.list), sc = (A.u1 - A.u0) / 227;   // 大きさの目安（ふつうの体の前垂れの幅が 227）
        // 残りの白は、どんなに小さくても、場所で 帯・房・横の綱 のどれかに入れる（塗り残しが出ないように）
        // 前垂れの横に少し広げた範囲の中だけ（体のほかの所の白っぽい所は入れない）
        const Ah = A.v1 - A.v0, Aw = A.u1 - A.u0;
        const rest = comps.slice(1).map(c => ({ c, r: rng(c.list) }))
            .filter(o => o.r.u1 > A.u0 - 0.35 * Aw && o.r.u0 < A.u1 + 0.35 * Aw && o.r.v1 > A.v0 - 1.2 * Ah && o.r.v0 < A.v1 + 1.0 * Ah);
        const band = [], fr = [], side = [], apronMore = [];
        for (const o of rest) {
            // 前垂れの下の端の、線で区切られた三日月形の布（横に長い一つの切れ）は前垂れ。綱・房は細かい切れの集まり
            // （中身の詰まった形：まわり4つも同じ切れの画素が多い。綱・房は細い線なので少ない。高さも低い）
            if ((o.r.u1 - o.r.u0) > 0.5 * Aw && o.r.v0 < A.v1 + 0.05 * Ah && o.r.v0 > A.v0 + 0.5 * Ah && (o.r.v1 - o.r.v0) < 0.35 * Ah
                && o.c.list.length > 0.01 * apron.list.length && this.solid(o.c, lab, W, H) > 0.7) { apronMore.push(o); continue; }
            const cv = (o.r.v0 + o.r.v1) / 2, cu = (o.r.u0 + o.r.u1) / 2;
            const oh = o.r.v1 - o.r.v0, ow = o.r.u1 - o.r.u0;
            // 前垂れの横で、前垂れの高い所から始まる縦に長い細い切れ：縦の綱（体が傾いていても）
            if ((cu < A.u0 + 0.2 * Aw || cu > A.u1 - 0.2 * Aw) && oh > 0.3 * Ah && oh > 2 * ow && o.r.v0 < A.v1 - 0.3 * Ah && o.r.v1 > A.v0 + 0.2 * Ah) side.push(o);
            // 前垂れの上の角のそばの小さい切れ：縦の綱の一番上のねじれ（帯に近いが帯ではない）
            else if ((cu < A.u0 + 0.2 * Aw || cu > A.u1 - 0.2 * Aw) && ow < 0.15 * Aw && oh < 0.6 * Ah && cv > A.v0 - 0.18 * Ah && cv < A.v0 + 0.3 * Ah) side.push(o);
            else if (cv < A.v0 + 0.08 * Ah) band.push(o);                                 // 前垂れの上の端より上：帯
            else if (cv > A.v1 - 0.12 * Ah) fr.push(o);                                // 前垂れの下の端あたりより下：房（綱の段も）
            else if (cu < A.u0 + 0.2 * Aw || cu > A.u1 - 0.2 * Aw) side.push(o);       // 前垂れの横：横の綱
            else fr.push(o);                                                           // 前垂れの中の白い切れ：房の色
        }
        // 帯は、まとまった大きい物の囲みで写す（小さい切れも同じ囲みの割合で塗る）
        const join = arr => [].concat(...arr.map(o => o.c.list));
        const seg = (arr, main) => {
            if (!arr.length) return null;
            const list = join(arr);
            const big = main ? arr.filter(o => o.c.list.length >= 0.1 * Math.max(...arr.map(a => a.c.list.length))) : arr;
            return { list, r: rng(join(big)) };
        };
        // 縦の綱は、前垂れの下の端（列ごと）より下を房に回す（下の横の綱と角でつながっているので）
        // 前垂れは本体だけ。三日月の布（前垂れの下、縄の間）は別にして、色だけ変える
        const apronSeg = seg([{ c: apron }], false);
        const bot = new Float32Array(Math.ceil(Aw) + 1).fill(-1e9);
        // 下の端は前垂れの本体で測る（三日月の布の上に横の綱があるので、三日月は入れない）
        for (const k of apron.list) { const [u, v] = UV(k), i = Math.round(u - A.u0); if (i >= 0 && i < bot.length && v > bot[i]) bot[i] = v; }
        const bR = Math.max(2, Math.round(Aw * 0.03)), botAt = u => {
            // 一番端の列は短いことがあるので、少し内側の列で測る
            const i = Math.min(bot.length - 1 - 2 * bR, Math.max(2 * bR, Math.round(u - A.u0)));
            let b = -1e9; for (let q = Math.max(0, i - bR); q <= Math.min(bot.length - 1, i + bR); q++) if (bot[q] > b) b = bot[q];
            return b > -1e8 ? b : A.v1;
        };
        // 縦の綱と房・横の綱は角でつながって一つの切れになることがあるので、形で分け直す
        //  1) 横に長く続く所（横の綱）は房
        //  2) それを除いて残った物をつなぎ直し、前垂れの横で縦に長い物だけ縦の綱。ほかは房
        const sideList = [], frList = [], hropeList = [];
        {
            const all = join(side).concat(join(fr)), inC = new Uint8Array(W * H);
            for (const k of all) inC[k] = 1;
            // ねじれた綱は黒い線で細かい切れに分かれているので、横の続きを測る時だけ、線のすき間を埋めた形で測る
            const gap = Math.max(2, Math.round(1.5 * sc)), filled = new Uint8Array(W * H);
            for (const k of all) {
                const X0 = k % W, Y0 = (k - X0) / W;
                for (let dy = -gap; dy <= gap; dy++) for (let dx = -gap; dx <= gap; dx++) {
                    const X = X0 + dx, Y = Y0 + dy; if (X >= 0 && Y >= 0 && X < W && Y < H) filled[Y * W + X] = 1;
                }
            }
            // 横の続き：絵の横の行で数える（前垂れの傾きが小さい時）。傾きが大きい時は傾きに沿って数える
            const runLong = new Uint8Array(W * H), minRun = 0.12 * Aw;
            // 横の綱は端で曲がって上がるので、傾きの向きと、そこから ±15° の向きでも測る（斜めは長さの基準を厳しく）
            for (const off of [0, 15, -15]) {
                const need = off ? minRun * 1.5 : minRun;
                const t2 = (best + off) * Math.PI / 180, dx = Math.cos(t2), dy = Math.sin(t2);
                for (const k of all) {
                    if (runLong[k]) continue;
                    // その向きに沿って前後にたどる
                    const X0 = k % W, Y0 = (k - X0) / W, line = [k];
                    for (const s of [1, -1]) for (let d = 1; d < W; d++) {
                        const X = Math.round(X0 + s * d * dx), Y = Math.round(Y0 + s * d * dy);
                        if (X < 0 || Y < 0 || X >= W || Y >= H) break;
                        const j = Y * W + X; if (!filled[j]) break; line.push(j);
                    }
                    // 埋めた分だけ長く出るので、その分を引いて比べる
                    if (line.length - 2 * gap > need) for (const j of line) if (inC[j]) runLong[j] = 1;
                }
            }
            // 2) 残りをつなぎ直す
            const lab2 = new Int32Array(W * H); let id = 0;
            for (const s of all) {
                if (runLong[s] || lab2[s]) continue;
                id++; const list = [s]; lab2[s] = id;
                for (let q = 0; q < list.length; q++) {
                    const k = list[q], X = k % W;
                    for (const j of [X > 0 ? k - 1 : -1, X < W - 1 ? k + 1 : -1, k - W, k + W])
                        if (j >= 0 && j < W * H && inC[j] && !runLong[j] && !lab2[j]) { lab2[j] = id; list.push(j); }
                }
                const r = rng(list), cu = (r.u0 + r.u1) / 2, oh = r.v1 - r.v0, ow = r.u1 - r.u0;
                // 縦の綱：前垂れの左右の端のそばで、縦に長い物。編んだ綱は細かい切れに分かれるので、
                // 前垂れの横（前垂れの上の端と、その列の下の端の間）にある切れも縦の綱
                const cv = (r.v0 + r.v1) / 2, edge = cu < A.u0 + 0.2 * Aw || cu > A.u1 - 0.2 * Aw;
                const isRope = edge && ((oh > 0.3 * Ah && oh > 2 * ow && r.v0 < A.v1 - 0.3 * Ah) || (cv > A.v0 - 0.05 * Ah && cv < botAt(cu)));
                for (const k of list) (isRope ? sideList : frList).push(k);
            }
            for (const k of all) if (runLong[k]) hropeList.push(k);
        }
        const frBig = fr.filter(o => o.c.list.length >= 0.1 * Math.max(...fr.map(a => a.c.list.length)));
        const out = { deg: best, UV, band: seg(band, true), apron: apronSeg,
            fringe: frList.length ? { list: frList, r: rng(frBig.length ? join(frBig) : frList) } : null,
            side: sideList.length ? { list: sideList, r: rng(sideList) } : null,
            // 横の綱（前垂れの下の、ねじれた綱の段）。房とは別に色を付ける
            hrope: hropeList.length ? { list: hropeList, r: rng(hropeList) } : null,
            bandOpen: !!left,   // 帯が手で隠れていない絵（歩き）
            crescent: apronMore.length ? join(apronMore) : [], apronMain: apron.list, lab, botAt, A };
        for (const n of ['band', 'apron', 'fringe', 'side']) if (out[n]) out[n].map = this.frame(out[n].list, UV, n === 'side' ? 0.5 : 0.06, n === 'apron', n === 'apron' && left ? left.map(([X, Y]) => UV(Y * W + X)) : null);
        return out;
    },

    /** 切れの中で、まわり4つも同じ切れの画素の割合（詰まった形ほど 1 に近い） */
    solid(comp, lab, W, H) {
        let n = 0;
        for (const k of comp.list) {
            const X = k % W;
            if (X > 0 && X < W - 1 && k >= W && k < W * (H - 1) && lab[k - 1] === comp.id && lab[k + 1] === comp.id && lab[k - W] === comp.id && lab[k + W] === comp.id) n++;
        }
        return n / Math.max(1, comp.list.length);
    },

    /**
     * 形に沿った割合 [fx, fy]：縦の列ごとの上と下の端、横の行ごとの左と右の端の間の割合。
     * 端が丸い・斜めでも、端どうしがそろう（横の行ごとは rows の時だけ）。win：端を測る時にならす幅（形の幅・高さの割合。房のすき間をうめる）
     */
    frame(list, UV, win, rows = false, left = null) {
        let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
        const uv = list.map(k => { const p = UV(k); if (p[0] < u0) u0 = p[0]; if (p[0] > u1) u1 = p[0]; if (p[1] < v0) v0 = p[1]; if (p[1] > v1) v1 = p[1]; return p; });
        const nu = Math.max(1, Math.ceil(u1 - u0) + 1), nv = Math.max(1, Math.ceil(v1 - v0) + 1);
        const top = new Float32Array(nu).fill(1e9), bot = new Float32Array(nu).fill(-1e9), lef = new Float32Array(nv).fill(1e9), rig = new Float32Array(nv).fill(-1e9);
        for (const [u, v] of uv) {
            const i = Math.round(u - u0), j = Math.round(v - v0);
            if (v < top[i]) top[i] = v; if (v > bot[i]) bot[i] = v; if (u < lef[j]) lef[j] = u; if (u > rig[j]) rig[j] = u;
        }
        // ならす：まわり（win の幅）の中の一番外の端
        const smooth = (lo, hi, n, w) => {
            const r = Math.max(1, Math.round(n * w)), L = new Float32Array(n), H = new Float32Array(n);
            for (let i = 0; i < n; i++) {
                let a = 1e9, b = -1e9;
                for (let q = Math.max(0, i - r); q <= Math.min(n - 1, i + r); q++) { if (lo[q] < a) a = lo[q]; if (hi[q] > b) b = hi[q]; }
                L[i] = a; H[i] = b;
            }
            // 段にならないように、もう一度平均でならす（無い所は飛ばす）
            const avg = A => {
                const o = new Float32Array(n), R = r * 3;
                for (let i = 0; i < n; i++) {
                    let s = 0, c = 0;
                    for (let q = Math.max(0, i - R); q <= Math.min(n - 1, i + R); q++) if (Math.abs(A[q]) < 1e8) { s += A[q]; c++; }
                    o[i] = c ? s / c : A[i];
                }
                return o;
            };
            return [avg(L), avg(H)];
        };
        const [T, B] = smooth(top, bot, nu, win), [Le, Ri] = smooth(lef, rig, nv, win);
        if (left) for (let j = 0; j < nv; j++) Le[j] = left[0][0] + (left[1][0] - left[0][0]) * (v0 + j - left[0][1]) / (left[1][1] - left[0][1]);
        const fb = { u0, u1, v0, v1 };
        return ([u, v]) => {
            const i = Math.min(nu - 1, Math.max(0, Math.round(u - u0))), j = Math.min(nv - 1, Math.max(0, Math.round(v - v0)));
            const t = T[i] < 1e8 ? T[i] : fb.v0, b = B[i] > -1e8 ? B[i] : fb.v1;
            // 横は、前垂れだけ行ごとの端に合わせる（帯は手で隠れて端が変わるので、全体の幅で）
            const l = rows && Le[j] < 1e8 ? Le[j] : fb.u0, r = rows && Ri[j] > -1e8 ? Ri[j] : fb.u1;
            const fx = (u - l) / Math.max(1, r - l), fy = (v - t) / Math.max(1, b - t);
            return [Math.min(1, Math.max(0, fx)), Math.min(1, Math.max(0, fy))];
        };
    },

    /**
     * ぬりえ（塗った絵）と、塗る前の白い絵から、写すための元を作る。
     * 白い所の外（線・肌）は、近くの塗った色で埋めておく（写す時に端が線の色にならないように）
     */
    /**
     * 塗った絵を、白い絵と同じ大きさ・位置にそろえる（大きさの違う絵や、背景が黒・白で塗りつぶされた絵でも使えるように）。
     * 化粧まわしの囲みどうしを合わせる。白い絵で透明な所は透明に
     */
    fit(paintImg, blankImg, part = 'all') {
        const rd = img => { const c = document.createElement('canvas'); c.width = img.naturalWidth || img.width; c.height = img.naturalHeight || img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0); return x.getImageData(0, 0, c.width, c.height); };
        const B = rd(blankImg), P = rd(paintImg);
        // 塗った絵の背景の色：四隅の平均。背景と違う色の所が化粧まわし
        const cs = [0, P.width - 1, (P.height - 1) * P.width, P.height * P.width - 1].map(i => P.data.slice(i * 4, i * 4 + 4));
        const bg = [0, 1, 2, 3].map(q => cs.reduce((s, c) => s + c[q], 0) / 4);
        const box = (D, f) => { let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1; for (let y = 0; y < D.height; y++) for (let x = 0; x < D.width; x++) if (f(D.data, (y * D.width + x) * 4)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return [x0, x1, y0, y1]; };
        let bb = box(B, (d, i) => d[i + 3] > 128 && Math.max(d[i], d[i + 1], d[i + 2]) > 150);
        // 前垂れだけの絵：白い絵の前垂れの本体の囲みに合わせる
        if (part === 'apron') {
            const sg = this.segments(B.data, B.width, B.height, 0), xs = [], ys = [];
            let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
            for (const k of sg.apronMain) { const X = k % B.width, Y = (k - X) / B.width; if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y; }
            bb = [x0, x1, y0, y1];
        }
        const pb = box(P, (d, i) => bg[3] < 128 ? d[i + 3] > 128 : Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) > 60);
        const sx = (bb[1] - bb[0]) / Math.max(1, pb[1] - pb[0]), sy = (bb[3] - bb[2]) / Math.max(1, pb[3] - pb[2]);
        const c = document.createElement('canvas'); c.width = B.width; c.height = B.height;
        const x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
        x.drawImage(paintImg, bb[0] - pb[0] * sx, bb[2] - pb[2] * sy, P.width * sx, P.height * sy);
        const d = x.getImageData(0, 0, c.width, c.height);
        for (let i = 3; i < d.data.length; i += 4) d.data[i] = B.data[i];
        x.putImageData(d, 0, 0);
        c._fit = { sx, sy, bb, pb };
        return c;
    },

    /**
     * 写す元を作る。paintImg は fit でそろえた絵。
     * opt：{ ropeCol, fringeCol, bandCol（帯）, bandEdgeCol（帯の上下の端。'auto' で絵から）, crescentCol（三日月の布） } で色を決められる。無ければ絵から拾う
     */
    source(paintImg, blankImg, opt = {}) {
        // 大きい絵は 1000px までに縮める（柄を写すには十分）
        const BW = blankImg.naturalWidth || blankImg.width, BH = blankImg.naturalHeight || blankImg.height;
        const f = Math.min(1, 1000 / Math.max(BW, BH));
        const W = Math.round(BW * f), H = Math.round(BH * f);
        const rd = img => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.drawImage(img, 0, 0, W, H); return x.getImageData(0, 0, W, H).data; };
        const bp = rd(blankImg), pp = rd(paintImg);
        const sg = this.segments(bp, W, H, 0);
        const part = s => {
            if (!s) return null;
            const r = s.r, w = Math.max(2, Math.round(r.u1 - r.u0 + 1)), h = Math.max(2, Math.round(r.v1 - r.v0 + 1));
            const out = new Float32Array(w * h * 3), has = new Uint8Array(w * h);
            for (const k of s.list) {
                const [fx, fy] = s.map(sg.UV(k)), x = Math.round(fx * (w - 1)), y = Math.round(fy * (h - 1)), j = y * w + x;
                if (x < 0 || y < 0 || x >= w || y >= h) continue;
                // 塗った色。塗る前の白の明るさ（しわ・影）で割って、平らな色にする
                const L = Math.max(0.35, (bp[k * 4] + bp[k * 4 + 1] + bp[k * 4 + 2]) / 3 / 232);
                out[j * 3] = Math.min(255, pp[k * 4] / L); out[j * 3 + 1] = Math.min(255, pp[k * 4 + 1] / L); out[j * 3 + 2] = Math.min(255, pp[k * 4 + 2] / L);
                has[j] = 1;
            }
            this.spread(out, has, w, h);
            return { w, h, px: out };
        };
        // 帯・前垂れは柄を写す。縄・房は細い線の集まりで、絵とポーズで線の位置が合わないので、色だけ拾う
        const pick = list => {
            const out = [];
            if (list) for (let q = 0; q < list.length; q++) {
                const k = list[q], r = pp[k * 4], g = pp[k * 4 + 1], b = pp[k * 4 + 2];
                if (pp[k * 4 + 3] > 128 && Math.max(r, g, b) > 70) out.push([r, g, b]);   // 黒い線・すき間は入れない
            }
            return out;
        };
        const med = arr => arr.length ? [0, 1, 2].map(q => arr.map(c => c[q]).sort((a, b) => a - b)[arr.length >> 1]) : null;
        const avoid = [med(pick(sg.apron && sg.apron.list)), med(pick(sg.band && sg.band.list))].filter(Boolean);
        // 縄（縦・横とも）：いちばん多い色合いの1色。房：1色。帯の太い所：前垂れの地の色（いちばん多い色合い）
        const rg = this.ropeParts(sg);
        const ropeCol = this.colors(pick(rg.side.flatMap(p => p.ks).concat(rg.hrope.flatMap(p => p.ks))), 1, avoid)[0] || [200, 160, 60];
        const fringeCol = this.colors(pick(rg.fringe), 1, avoid)[0] || ropeCol;
        // 地の色：前垂れでいちばん多い色（暗い色も入れて、色を 16 段に分けて数える）
        let bandCol = [40, 50, 90];
        if (sg.apron) {
            const h = new Map();
            for (const k of sg.apron.list) { const key = (pp[k * 4] >> 4) * 256 + (pp[k * 4 + 1] >> 4) * 16 + (pp[k * 4 + 2] >> 4); let e = h.get(key); if (!e) h.set(key, e = [0, 0, 0, 0]); e[0]++; e[1] += pp[k * 4]; e[2] += pp[k * 4 + 1]; e[3] += pp[k * 4 + 2]; }
            let best = null; for (const e of h.values()) if (!best || e[0] > best[0]) best = e;
            if (best) bandCol = [best[1] / best[0], best[2] / best[0], best[3] / best[0]].map(Math.round);
        }
        // bandEdgeCol が 'auto'：帯の上下の端は、前垂れの絵で目立つ色（地の色ではない、鮮やかな色でいちばん多い物）
        let edgeCol = opt.bandEdgeCol || null;
        if (edgeCol === 'auto') {
            const vivid = pick(sg.apron && sg.apron.list).filter(c => { const mx = Math.max(...c), mn = Math.min(...c); return mx > 120 && mx - mn > 70; });
            edgeCol = this.colors(vivid, 1, [opt.bandCol || bandCol], 0.05)[0] || null;
            if (edgeCol) edgeCol = edgeCol.slice(0, 3);
        }
        return { apron: part(sg.apron), ropeCol: opt.ropeCol || ropeCol, fringeCol: opt.fringeCol || opt.ropeCol || fringeCol, bandCol: opt.bandCol || bandCol, bandEdgeCol: edgeCol, crescentCol: opt.crescentCol || bandCol };
    },

    /**
     * 縄と房を、線で区切られた白い切れ（ねじれ1つ・房1本）に分ける。
     * 横の縄と房はつながって測られることがあるので、形で分け直す：縦に細長い切れ・縄の段より下の切れは房。
     * 横の縄の切れには、前垂れの下の端からの深さ t（0=前垂れの下の端、1=房の上の端）を付ける
     */
    ropeParts(sg) {
        const A = sg.A, Ah = A.v1 - A.v0, pieces = new Map();
        const add = (list, t) => { if (list) for (const k of list) {
            const id = sg.lab[k] * 4 + t, [u, v] = sg.UV(k);
            let p = pieces.get(id); if (!p) pieces.set(id, p = { t0: t, ks: [], u0: 1e9, u1: -1e9, v0: 1e9, v1: -1e9, su: 0, sv: 0 });
            p.ks.push(k); p.su += u; p.sv += v; if (u < p.u0) p.u0 = u; if (u > p.u1) p.u1 = u; if (v < p.v0) p.v0 = v; if (v > p.v1) p.v1 = v;
        } };
        add(sg.side && sg.side.list, 0); add(sg.hrope && sg.hrope.list, 1); add(sg.fringe && sg.fringe.list, 2);
        const ps = [...pieces.values()].map(p => ({ ...p, u: p.su / p.ks.length, v: p.sv / p.ks.length, h: p.v1 - p.v0, w: p.u1 - p.u0 }));
        const side = ps.filter(p => p.t0 === 0);
        const rest = ps.filter(p => p.t0 !== 0).map(p => ({ ...p, dv: p.v - sg.botAt(p.u) }));
        // 房の1本：縦に細長い
        const strand = p => p.h > 0.05 * Ah && p.h > 1.8 * p.w;
        const strands = rest.filter(strand);
        // 房の上の端の深さ（房の1本の上の端の、深さの中央値）
        const tops = strands.map(p => p.v0 - sg.botAt(p.u)).sort((a, b) => a - b);
        const ftop = tops.length ? tops[tops.length >> 1] : 0.25 * Ah;
        const fringe = [], hrope = [];
        for (const p of rest) {
            if (strand(p) || p.dv > ftop) { for (const k of p.ks) fringe.push(k); continue; }
            hrope.push({ ...p, t: Math.max(0, Math.min(0.999, p.dv / Math.max(1, ftop))) });
        }
        return { side, hrope, fringe };
    },

    /**
     * よく使われている色合いを n 色まで。明るさではなく色合い（赤・金・青…）で分けるので、影は別の色にならない。
     * avoid の色（前垂れ・帯の地の色）に近い色合いは外す（位置のずれで混ざるので）。
     * それぞれの色は、そのまとまりの中で明るい方から 1 割強の所の色（影を除いた、その糸の色）
     */
    colors(px, n, avoid = [], share = 0.12) {
        const ch = c => { const s = c[0] + c[1] + c[2] + 1; return [c[0] / s * 300, c[1] / s * 300, c[2] / s * 300]; };
        const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
        const pts = px.filter((c, i) => i % Math.max(1, Math.floor(px.length / 6000)) === 0 && Math.max(c[0], c[1], c[2]) > 80);
        if (!pts.length) return [];
        const cp = pts.map(ch), K = Math.min(5, pts.length);
        let cs = Array.from({ length: K }, (_, i) => cp[Math.floor((i + 0.5) * cp.length / K)].slice());
        const asg = new Int32Array(pts.length);
        for (let it = 0; it < 20; it++) {
            cp.forEach((p, i) => { let b = 0; for (let c = 1; c < K; c++) if (d2(p, cs[c]) < d2(p, cs[b])) b = c; asg[i] = b; });
            cs = cs.map((c, ci) => { const m = cp.filter((_, i) => asg[i] === ci); return m.length ? [0, 1, 2].map(q => m.reduce((s, p) => s + p[q], 0) / m.length) : c; });
        }
        // 近い色合いはまとめる
        let groups = cs.map((c, ci) => ({ ch: c, m: pts.filter((_, i) => asg[i] === ci) })).filter(g => g.m.length);
        groups.sort((a, b) => b.m.length - a.m.length);
        const merged = [];
        for (const g of groups) { const o = merged.find(o => d2(o.ch, g.ch) < 28 * 28); if (o) o.m = o.m.concat(g.m); else merged.push(g); }
        const av = avoid.map(ch);
        const out = merged.filter(g => g.m.length > pts.length * share && !av.some(a => d2(g.ch, a) < 14 * 14))
            .sort((a, b) => b.m.length - a.m.length).slice(0, n)
            .map(g => { const m = g.m.sort((a, b) => (b[0] + b[1] + b[2]) - (a[0] + a[1] + a[2])); return { ch: g.ch, c: m[Math.floor(m.length * 0.12)].slice(), share: g.m.length / pts.length }; });
        return out.map(g => Object.assign(g.c, { ch: g.ch, share: g.share }));
    },

    /**
     * 帯の上の端・下の端の細い所。画素 → 端の色の割合（0〜1）の Map。幅は帯の高さの BAND_EDGE 倍。
     * 端は列ごとに測り、両隣の数列だけでならす（1画素ずつの凸凹を消す）。境目は 1〜2 画素で色を混ぜて、ギザギザにしない
     */
    BAND_EDGE: 0.14,
    bandEdges(sg) {
        const list = sg.band.list, uv = list.map(k => sg.UV(k));
        let c0 = 1e9, c1 = -1e9; for (const [u] of uv) { const c = Math.round(u); if (c < c0) c0 = c; if (c > c1) c1 = c; }
        const n = c1 - c0 + 1, top = new Float32Array(n).fill(NaN), bot = new Float32Array(n).fill(NaN);
        for (const [u, v] of uv) { const i = Math.round(u) - c0; if (!(v >= top[i])) top[i] = Math.min(isNaN(top[i]) ? v : top[i], v); if (!(v <= bot[i])) bot[i] = Math.max(isNaN(bot[i]) ? v : bot[i], v); }
        const hs = []; for (let i = 0; i < n; i++) if (!isNaN(top[i])) hs.push(bot[i] - top[i]);
        hs.sort((p, q) => p - q); const bh = hs[Math.floor(hs.length * 0.6)] || 0;
        // 両隣 R 列の中央値でならす（腕で隠れて短い列は入れない）
        const R = 3, sm = (arr, keep) => { const o = new Float32Array(n).fill(NaN); for (let i = 0; i < n; i++) { if (isNaN(arr[i])) continue; const w = []; for (let j = Math.max(0, i - R); j <= Math.min(n - 1, i + R); j++) if (!isNaN(arr[j]) && keep(j)) w.push(arr[j]); if (!w.length) { o[i] = arr[i]; continue; } w.sort((p, q) => p - q); o[i] = w[w.length >> 1]; } return o; };
        const full = j => sg.bandOpen || bot[j] - top[j] > bh * 0.8;   // 帯が隠れていない絵は、短い列もそのまま測る（帯が斜めで列の高さが変わるため）
        const T = sm(top, full), B = sm(bot, full);
        const t = Math.max(1.5, bh * this.BAND_EDGE), out = new Map();
        list.forEach((k, idx) => {
            const [u, v] = uv[idx], i = Math.round(u) - c0, h = bot[i] - top[i];
            // 隠れて短い列は、残っている方の端だけで決める
            const dTop = (sg.bandOpen || h > bh * 0.8 || v - top[i] < bh * 0.5) ? v - T[i] : 1e9;
            const dBot = (sg.bandOpen || h > bh * 0.8 || bot[i] - v < bh * 0.5) ? B[i] - v : 1e9;
            const d = Math.min(dTop, dBot);
            const w = Math.max(0, Math.min(1, (t - d) / 1.5 + 0.5));   // 境目の 1.5 画素で混ぜる
            if (w > 0) out.set(k, w);
        });
        return out;
    },

    /** 色の無い所を、まわりの色で埋める */
    spread(px, has, w, h) {
        let left = 0; for (let i = 0; i < w * h; i++) if (!has[i]) left++;
        for (let guard = 0; left > 0 && guard < 400; guard++) {
            const add = [];
            for (let i = 0; i < w * h; i++) {
                if (has[i]) continue;
                const x = i % w; let n = 0, r = 0, g = 0, b = 0;
                for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && has[j]) { n++; r += px[j * 3]; g += px[j * 3 + 1]; b += px[j * 3 + 2]; }
                if (n) add.push([i, r / n, g / n, b / n]);
            }
            if (!add.length) break;
            for (const [i, r, g, b] of add) { px[i * 3] = r; px[i * 3 + 1] = g; px[i * 3 + 2] = b; has[i] = 1; left--; }
        }
    },

    ROPE: [212, 168, 72],   // 縄・房の金
    /** 前垂れの絵から、写す元を作る（縄・房は金、帯の上下の端は絵の目立つ色）。blank：白い化粧まわし（体なし） */
    sourceFromApron(apronImg, blankImg) {
        return this.source(this.fit(apronImg, blankImg, 'apron'), blankImg, { ropeCol: this.ROPE, bandEdgeCol: 'auto' });
    },
    /**
     * 景品の絵：化粧まわし全体（体なし）に色を付け、まわりの透明な所を切った canvas。
     * 前もって tools/make_kesho_art.js が assets/img/goods/kesho/ に作っておく（無い時はゲームがその場で作る）
     */
    art(blankImg, src) {
        const c = this.paint(blankImg, src, 0);
        const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
        for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 16) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        if (x1 < 0) return null;
        const pad = 4, o = document.createElement('canvas'); o.width = x1 - x0 + 1 + pad * 2; o.height = y1 - y0 + 1 + pad * 2;
        o.getContext('2d').drawImage(c, x0 - pad, y0 - pad, o.width, o.height, 0, 0, o.width, o.height);
        return o;
    },

    /**
     * 白い化粧まわしの体に、写す元の柄を付けた canvas を返す。
     * canvas._mask：色を付けた所（とそのまわり 2px）の印。肌の色を変える時に、ここは変えない
     */
    paint(bodyImg, src, hint = 0, left = null) {
        const W = bodyImg.naturalWidth || bodyImg.width, H = bodyImg.naturalHeight || bodyImg.height;
        const c = document.createElement('canvas'); c.width = W; c.height = H;
        const x = c.getContext('2d'); x.drawImage(bodyImg, 0, 0);
        const d = x.getImageData(0, 0, W, H), px = d.data;
        const sg = this.segments(px, W, H, hint, left);
        if (!sg) return c;
        // 白の明るさ（しわ・影）を残して色を付ける
        const tint = (k, col, gain = 1.2) => {   // 白の絵は影で全体に少し暗いので、少し明るく
            const L = Math.min(1.08, (px[k * 4] + px[k * 4 + 1] + px[k * 4 + 2]) / 3 / 232) * gain;
            px[k * 4] = Math.min(255, col[0] * L); px[k * 4 + 1] = Math.min(255, col[1] * L); px[k * 4 + 2] = Math.min(255, col[2] * L);
        };
        // 房・縄：1色ずつ
        const rg = this.ropeParts(sg);
        for (const k of rg.fringe) tint(k, src.fringeCol);
        for (const p of rg.side.concat(rg.hrope)) for (const k of p.ks) tint(k, src.ropeCol);
        // 帯：前垂れの地の色（白の明るさを残して色だけ変える）。
        // bandEdgeCol があれば、上の端・下の端の細い所をその色に。列ごとに帯の白の上下の端を測り、そこからの近さで決める
        if (sg.band) {
            const edge = src.bandEdgeCol ? this.bandEdges(sg) : null;
            for (const k of sg.band.list) {
                const w = edge ? edge.get(k) || 0 : 0;
                tint(k, w ? src.bandCol.map((c, q) => c + (src.bandEdgeCol[q] - c) * w) : src.bandCol);
            }
        }
        // 三日月の布：前垂れの地の色
        for (const k of sg.crescent) tint(k, src.crescentCol || src.bandCol);
        for (const name of ['apron']) {
            const s = sg[name], p = src[name];
            if (!s || !p) continue;
            for (const k of s.list) {
                const [fx, fy] = s.map(sg.UV(k));
                const sx = Math.min(p.w - 1, Math.max(0, Math.round(fx * (p.w - 1)))), sy = Math.min(p.h - 1, Math.max(0, Math.round(fy * (p.h - 1))));
                const j = (sy * p.w + sx) * 3;
                const L = Math.min(1.08, (px[k * 4] + px[k * 4 + 1] + px[k * 4 + 2]) / 3 / 232);
                px[k * 4] = Math.min(255, p.px[j] * L); px[k * 4 + 1] = Math.min(255, p.px[j + 1] * L); px[k * 4 + 2] = Math.min(255, p.px[j + 2] * L);
            }
        }
        x.putImageData(d, 0, 0);
        c._deg = sg.deg;
        // 色を付けた所の印（白い所すべて）を 2px 広げる
        let m = new Uint8Array(W * H);
        for (const n of ['band', 'apron']) if (sg[n]) for (const k of sg[n].list) m[k] = 1;
        for (const k of sg.crescent) m[k] = 1;
        for (const k of rg.fringe) m[k] = 1;
        for (const p of rg.side.concat(rg.hrope)) for (const k of p.ks) m[k] = 1;
        for (let r = 0; r < 2; r++) {
            const o = m.slice();
            for (let i = 0; i < W * H; i++) if (!m[i]) { const X = i % W; if ((X > 0 && m[i - 1]) || (X < W - 1 && m[i + 1]) || (i >= W && m[i - W]) || (i < W * H - W && m[i + W])) o[i] = 1; }
            m = o;
        }
        c._mask = m;
        return c;
    }
};
if (typeof window !== 'undefined') window.KeshoPaint = KeshoPaint;
