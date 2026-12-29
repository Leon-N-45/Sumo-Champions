/**
 * tools/make_kaminote.js
 *
 * 永安（神の手）のぶちかましの体（assets/img/body/p1_kaminote.png など）を作る。
 * 張り手の体（p1_harite.png など）の前に出した手を、なぞって大きく描き直した手に替えた物。
 *   実行:  node tools/make_kaminote.js（ヘッドレスの Edge を使う）
 * 手が右にはみ出すので、絵は左右に 120 ずつ広い（780×489。config.js の POSE_FRAME_W）。張り手の体を作り直したら、これも作り直す
 */
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const DIR = path.join(__dirname, '..', 'assets', 'img', 'body');
const PORT = 9347;
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

async function draw(src) {
    const K = 2.8, PAD = 120, FROM = [478, 183], TO = [474, 180];   // 倍率・左右の余白・手首の場所（元の手 → 大きい手）
    const im = new Image(); im.src = src; await im.decode();
    const c = document.createElement('canvas'); c.width = im.width + PAD * 2; c.height = im.height;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(im, PAD, 0);
    const pick = (px, py) => `rgb(${[...x.getImageData(px + PAD, py, 1, 1).data].slice(0, 3).join()})`;
    const base = pick(510, 165), shade = pick(512, 177), light = pick(495, 137), line = pick(530, 171);
    // 元の手を消す（親指の付け根の線から先）
    x.save(); x.globalCompositeOperation = 'destination-out'; x.beginPath();
    [[480, 100], [541, 100], [541, 215], [492, 215], [482, 200], [480, 180]].forEach(([a, b], i) => x[i ? 'lineTo' : 'moveTo'](a + PAD, b)); x.fill(); x.restore();
    x.translate(TO[0] + PAD, TO[1]); x.scale(K, K); x.translate(-FROM[0], -FROM[1]);
    x.lineCap = x.lineJoin = 'round';
    // 点をなめらかにつなぐ。曲がり角（指のまた）は線を分ける
    const curve = (p, pts, move) => {
        if (move) p.moveTo(...pts[0]);
        for (let i = 0; i < pts.length - 1; i++) {
            const a = pts[i - 1] || pts[i], b = pts[i], d = pts[i + 1], e = pts[i + 2] || d;
            p.bezierCurveTo(b[0] + (d[0] - a[0]) / 6, b[1] + (d[1] - a[1]) / 6, d[0] - (e[0] - b[0]) / 6, d[1] - (e[1] - b[1]) / 6, d[0], d[1]);
        }
    };
    const EDGE_PTS = [
        [[474, 157.5], [476.5, 154], [480.5, 152.6], [485, 153.6], [489.5, 157]],                                                      // 親指
        [[489.5, 157], [491.2, 148], [492.8, 138], [493.6, 130], [495.8, 125.8], [500, 124.2], [504.6, 126], [507.4, 131]],            // 人さし指
        [[507.4, 131], [508.4, 124.6], [511, 121], [514.4, 120.2], [518, 122.4], [520.4, 127], [521.2, 132]],                          // 中指
        [[521.2, 129.4], [524.4, 128.8], [527.4, 131.4], [529.3, 136], [529.8, 140.5], [529.4, 145]],                                  // 薬指
        [[529.4, 145], [532, 143.9], [534.8, 146.4], [536, 151], [534.8, 157.4], [531.4, 164], [529, 171], [527.4, 180], [525.4, 188], [523.6, 194], [519.4, 200], [513.4, 204.4], [507, 205.8], [500, 205], [493, 205.2], [487, 203.6], [481.6, 198.4], [478.4, 191], [476.8, 183.5], [477.5, 176], [477.8, 170], [476, 163.6], [474, 157.5]]
    ];
    const hand = new Path2D();
    EDGE_PTS.forEach((pts, i) => { if (i) hand.lineTo(...pts[0]); curve(hand, pts, !i); });
    hand.closePath();
    const stroke = (pts, w, col) => { const p = new Path2D(); curve(p, pts, true); x.lineWidth = w; x.strokeStyle = col; x.stroke(p); };
    const fill = (pts, col) => { const p = new Path2D(); curve(p, [...pts, pts[0]], true); x.fillStyle = col; x.fill(p); };
    x.fillStyle = base; x.fill(hand);
    x.save(); x.clip(hand);
    // 影：指の右側・小指から手のひらの下・手のひらのくぼみ
    stroke([[506.4, 131], [506.6, 139], [504.6, 148], [503, 157]], 4.4, shade);
    stroke([[520, 131], [519.4, 140], [516.8, 150], [514.4, 159]], 4.4, shade);
    stroke([[528.8, 137], [527.6, 146], [524.6, 154], [521.6, 163]], 3.6, shade);
    stroke([[535.6, 150], [534, 158], [530.4, 165], [528, 172], [526.6, 180], [524.4, 188], [522.4, 195], [518, 200.6], [512, 204], [506, 205], [498, 204.6], [490, 204], [483, 199]], 6.4, shade);
    stroke([[488.4, 158], [490, 165], [491.6, 172]], 4, shade);
    fill([[503, 172], [510.5, 174.6], [518.6, 180], [513, 183], [509, 188], [506, 192.5], [505.4, 185], [502.6, 178]], shade);
    // 光：指の左側
    stroke([[494.2, 146], [495.4, 137], [496, 130.4], [498, 127]], 1.7, light);
    stroke([[510, 137], [510.2, 129], [511.8, 124.4]], 1.7, light);
    stroke([[479.6, 166], [478, 160], [479.6, 156]], 1.7, light);
    x.restore();
    // 線：体の線より少しだけ太く
    const W = 4.6 / K;
    [[[507.4, 130.4], [507.9, 137], [506.2, 147], [504.4, 157]], [[521.2, 129.4], [520.8, 139], [518.2, 149.5], [515.4, 159.4]], [[529.4, 145], [526.6, 152], [524, 159], [522.4, 165]],
        [[489.5, 157], [491.8, 163], [493.4, 169], [494.2, 174.4]], [[493.8, 171.4], [499, 173.6], [503, 178.6], [505.4, 185], [505.6, 191]]].forEach(p => stroke(p, W, line));
    [[[499, 158.6], [505, 158.2], [511.6, 159.4], [517.6, 162.4], [523, 166.6]], [[503.4, 172], [509.6, 174], [515, 177.4]]].forEach(p => stroke(p, W * 0.7, line));
    x.lineWidth = W * 1.15; x.strokeStyle = line; x.stroke(hand);
    return c.toDataURL('image/png');
}

(async () => {
    const W = ms => new Promise(r => setTimeout(r, ms));
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sumo-kaminote-'));
    const edge = spawn(EDGE, ['--headless=new', '--remote-debugging-port=' + PORT, '--user-data-dir=' + profile, 'about:blank'], { stdio: 'ignore' });
    let t;
    for (let i = 0; i < 50 && !t; i++) { await W(300); try { t = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find(x => x.type === 'page'); } catch (e) { /* まだ */ } }
    if (!t) throw new Error('Edge が開けない');
    const ws = new WebSocket(t.webSocketDebuggerUrl);
    await new Promise(r => ws.onopen = r);
    let id = 0; const wait = {};
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) wait[m.id](m.result || m.error); };
    const ev = expression => new Promise(r => { wait[++id] = r; ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } })); });
    // kesho/harite.png：白い化粧まわしの体
    for (const who of ['p1_', 'p2_', 'cpu_', 'kesho/']) {
        const src = 'data:image/png;base64,' + fs.readFileSync(path.join(DIR, who + 'harite.png')).toString('base64');
        const r = await ev(`(${draw})(${JSON.stringify(src)})`);
        if (!r.result || typeof r.result.value !== 'string') throw new Error(JSON.stringify(r));
        fs.writeFileSync(path.join(DIR, who + 'kaminote.png'), Buffer.from(r.result.value.split(',')[1], 'base64'));
        console.log('書き出しました:', who + 'kaminote.png');
    }
    edge.kill(); await W(500);
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* 消せなくても良い */ }
    process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
