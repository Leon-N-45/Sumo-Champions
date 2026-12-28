/**
 * tools/make_mobs.js
 *
 * 出世街道のモブ力士（名無し力士）の顔と体格を作る。
 *   名前は design/mob_shikona.csv（モブID・名前・ヨミ・元の四股名・元のヨミ）。
 *   顔のレシピと体格は design/mob_faces.json に残し、次に動かした時も同じ顔にする（無い人だけ新しく作る）。
 *   顔の絵は assets/img/faces/mob/m<ID>.webp（入門の「パーツで作る」と同じ描き方。まわりの余白は切り落とす）。
 *   確かめる用の一覧を design/mob_faces_sheet.png に出す。
 *
 *   実行:              node tools/make_mobs.js
 *   気に入らない顔を作り直す: node tools/make_mobs.js --reroll 012,035
 *
 *   顔は Edge を画面に出さずに tools/mob_faces.html を開いて描く（描き方は入門と同じ js/room/face_parts.js）。
 *   画面は描いた絵をこのスクリプトの小さなサーバーへ送り返す（/result）。
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const os = require('os');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const NAMES = path.join(ROOT, 'design/mob_shikona.csv');
const STORE = path.join(ROOT, 'design/mob_faces.json');
const SHEET = path.join(ROOT, 'design/mob_faces_sheet.png');
const OUT_DIR = path.join(ROOT, 'assets/img/faces/mob');

// 身長・体重（cm・kg）→ スコア。スプシの力士の付け方に合わせた区切り
const heightScore = cm => cm <= 170 ? 1 : cm <= 179 ? 2 : cm <= 186 ? 3 : cm <= 190 ? 4 : 5;
const weightScore = kg => kg <= 130 ? 1 : kg <= 152 ? 2 : kg <= 170 ? 3 : kg <= 182 ? 4 : 5;

/** 決まった種から体格を決める（身長 172〜195cm、体重 115〜200kg。背が高いほど重くなりやすい） */
function bodyOf(seed) {
    let a = seed * 2654435761 >>> 0;
    const rnd = () => { a = (a * 1103515245 + 12345) >>> 0; return a / 4294967296; };
    const height = Math.round(172 + rnd() * 23);
    const weight = Math.round(115 + (height - 172) * 1.6 + rnd() * 50);
    return { height, weight, heightScore: heightScore(height), weightScore: weightScore(weight) };
}

function readNames() {
    const lines = fs.readFileSync(NAMES, 'utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/).slice(1);
    return lines.map(l => { const [id, name, yomi] = l.split(','); return { id, name, yomi }; });
}

function findEdge() {
    const c = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA]
        .filter(Boolean).flatMap(d => [path.join(d, 'Microsoft/Edge/Application/msedge.exe'), path.join(d, 'Google/Chrome/Application/chrome.exe')]);
    return c.find(p => fs.existsSync(p)) || null;
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp' };

async function main() {
    const i = process.argv.indexOf('--reroll');
    const reroll = new Set(i >= 0 ? (process.argv[i + 1] || '').split(',').map(s => s.trim().padStart(3, '0')).filter(Boolean) : []);
    const store = fs.existsSync(STORE) ? JSON.parse(fs.readFileSync(STORE, 'utf8')) : {};
    const names = readNames();

    // 作り直す人は、前と違う種にしてレシピを消す（体格はそのまま）
    const job = names.map(n => {
        const old = store[n.id];
        const seed = old ? (reroll.has(n.id) ? old.seed + 7919 : old.seed) : Number(n.id) * 101 + 20261221;
        const recipe = old && !reroll.has(n.id) ? old.recipe : null;
        return { id: n.id, name: n.name, seed, recipe };
    });

    const edge = findEdge();
    if (!edge) { console.log('モブの顔を作れません：Edge（か Chrome）が見つかりません'); return; }

    let gotResult;
    const result = new Promise(r => { gotResult = r; });
    const server = http.createServer((req, res) => {
        if (req.url === '/job') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ mobs: job })); return; }
        if (req.method === 'POST' && req.url === '/result') {
            const chunks = []; req.on('data', c => chunks.push(c));
            req.on('end', () => { res.end('ok'); try { gotResult(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { gotResult(null); } });
            return;
        }
        const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
        if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
        res.writeHead(200, { 'Content-Type': TYPES[path.extname(p).toLowerCase()] || 'application/octet-stream' });
        fs.createReadStream(p).pipe(res);
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const url = `http://127.0.0.1:${server.address().port}/tools/mob_faces.html`;
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'mob-faces-'));
    try {
        const edgeProc = spawn(edge, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', `--user-data-dir=${profile}`, url], { stdio: 'ignore' });
        const res = await Promise.race([result, new Promise(r => setTimeout(() => r(null), 180000))]);
        if (process.platform === 'win32') await new Promise(r => spawn('taskkill', ['/PID', String(edgeProc.pid), '/T', '/F'], { stdio: 'ignore' }).on('exit', r).on('error', r));
        else try { edgeProc.kill(); } catch (e) { /* もう終わっている */ }
        await new Promise(r => setTimeout(r, 800));
        if (!res) { console.log('モブの顔を作れませんでした（3分待っても画面から答えが返りません）'); return; }
        if (res.error) { console.log('モブの顔を作れませんでした：' + res.error); return; }

        fs.mkdirSync(OUT_DIR, { recursive: true });
        const next = {};
        for (const m of job) {
            const f = res.faces[m.id];
            if (!f) { console.log(`${m.id} ${m.name}：顔が返ってきませんでした`); continue; }
            fs.writeFileSync(path.join(OUT_DIR, `m${m.id}.webp`), Buffer.from(f.webp, 'base64'));
            const body = store[m.id] ? { height: store[m.id].height, weight: store[m.id].weight, heightScore: store[m.id].heightScore, weightScore: store[m.id].weightScore } : bodyOf(m.seed);
            next[m.id] = { name: m.name, img: `assets/img/faces/mob/m${m.id}.webp`, seed: m.seed, ...body, recipe: f.recipe };
        }
        fs.writeFileSync(STORE, JSON.stringify(next, null, 1));
        fs.writeFileSync(SHEET, Buffer.from(res.sheet, 'base64'));
        console.log(`モブの顔：${Object.keys(next).length} 人（作り直し ${reroll.size} 人）→ assets/img/faces/mob/、一覧 design/mob_faces_sheet.png`);
    } finally {
        server.closeAllConnections(); server.close();
        try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* 消せなくてもよい */ }
    }
}

main().catch(e => { console.log('モブの顔を作れませんでした：' + e.message); }).finally(() => process.exit(0));
