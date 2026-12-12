/**
 * tools/make_kesho_art.js
 *
 * 化粧まわしの景品の絵（化粧まわし全体）を、前もって 1 枚の絵にしておく。
 *   スプシの Goods シートで、装飾タイプが「まわし」（か「化粧まわし」）で画像ファイル名がある物が化粧まわし。
 *   前垂れの絵 assets/img/goods/<名前> から、assets/img/goods/kesho/<名前>.png を作る。
 *   ゲームのガチャ・カードと管理部屋は、この絵を出す（無ければゲームはその場で作る）。
 *
 *   実行:  node tools/make_kesho_art.js      （tools/stamp_version.js が公開の前に呼ぶ）
 *   絵は Edge を画面に出さずに開いて作る（tools/kesho_art.html。作り方はゲームと同じ js/room/kesho_paint.js）。
 *   画面は作った絵をこのスクリプトの小さなサーバーへ送り返す（/result）。
 *   前垂れの絵・白い化粧まわし・kesho_paint.js より新しい絵があれば作り直さない。
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const os = require('os');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'assets/img/goods/kesho');

// data_local.js（スプシの写し）から Goods の CSV を読む
function goodsRows() {
    const s = fs.readFileSync(path.join(ROOT, 'js/core/data_local.js'), 'utf8');
    const i = s.indexOf('const LOCAL_CSV');
    const csv = new Function('return ' + s.slice(s.indexOf('{', i), s.lastIndexOf('}') + 1))().GOODS || '';
    const rows = []; let row = [], cell = '', q = false;
    for (let k = 0; k < csv.length; k++) {
        const c = csv[k];
        if (q) { if (c === '"') { if (csv[k + 1] === '"') { cell += '"'; k++; } else q = false; } else cell += c; }
        else if (c === '"') q = true;
        else if (c === ',') { row.push(cell); cell = ''; }
        else if (c === '\n' || c === '\r') { if (c === '\r' && csv[k + 1] === '\n') k++; row.push(cell); rows.push(row); row = []; cell = ''; }
        else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    const head = rows.shift() || [];
    return rows.map(r => Object.fromEntries(head.map((h, j) => [h, (r[j] || '').trim()])));
}

function findEdge() {
    const c = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA]
        .filter(Boolean).flatMap(d => [path.join(d, 'Microsoft/Edge/Application/msedge.exe'), path.join(d, 'Google/Chrome/Application/chrome.exe')]);
    return c.find(p => fs.existsSync(p)) || null;
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };

async function main() {
    const files = [...new Set(goodsRows()
        .filter(r => /^(化粧)?まわし$/.test(r['装飾タイプ']) && r['画像ファイル名'])
        .map(r => r['画像ファイル名']))];
    const outOf = f => path.join(OUT_DIR, f.replace(/\.(jpe?g|webp)$/i, '.png').replace(/\.png$/i, '.png'));
    const base = Math.max(...['js/room/kesho_paint.js', 'assets/img/body/kesho/mawashi.png'].map(f => fs.statSync(path.join(ROOT, f)).mtimeMs));
    const todo = files.filter(f => {
        const src = path.join(ROOT, 'assets/img/goods', f);
        if (!fs.existsSync(src)) { console.log(`化粧まわし：前垂れの絵がありません：${f}`); return false; }
        const o = outOf(f);
        return !fs.existsSync(o) || fs.statSync(o).mtimeMs < Math.max(base, fs.statSync(src).mtimeMs);
    });
    if (!todo.length) { console.log(`化粧まわしの景品の絵：${files.length} 枚（新しく作ったのは 0 枚）`); return; }
    const edge = findEdge();
    if (!edge) { console.log('化粧まわしの景品の絵を作れません：Edge（か Chrome）が見つかりません'); return; }

    // 絵を読めるように、このフォルダを見せる小さなサーバーを立てる（file:// では canvas の中身を読めないため）
    let gotResult;
    const result = new Promise(r => { gotResult = r; });
    const server = http.createServer((req, res) => {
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
    const url = `http://127.0.0.1:${server.address().port}/tools/kesho_art.html?files=${encodeURIComponent(todo.join(','))}`;
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'kesho-art-'));
    try {
        const edgeProc = spawn(edge, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', `--user-data-dir=${profile}`, url], { stdio: 'ignore' });
        const res = await Promise.race([result, new Promise(r => setTimeout(() => r(null), 180000))]);
        // Edge を子のプロセスごと閉じる（kill だけでは中の Edge が残る）
        if (process.platform === 'win32') await new Promise(r => spawn('taskkill', ['/PID', String(edgeProc.pid), '/T', '/F'], { stdio: 'ignore' }).on('exit', r).on('error', r));
        else try { edgeProc.kill(); } catch (e) { /* もう終わっている */ }
        await new Promise(r => setTimeout(r, 800));   // Edge が終わってから一時フォルダを消す
        if (!res) { console.log('化粧まわしの景品の絵を作れませんでした（3分待っても画面から答えが返りません）'); return; }
        fs.mkdirSync(OUT_DIR, { recursive: true });
        let made = 0;
        for (const f of todo) {
            const r = res[f];
            if (!r || !r.png) { console.log(`化粧まわし：${f} を作れませんでした：${r && r.error || '答えがありません'}`); continue; }
            fs.writeFileSync(outOf(f), Buffer.from(r.png, 'base64')); made++;
        }
        console.log(`化粧まわしの景品の絵：${files.length} 枚（新しく作ったのは ${made} 枚）`);
    } finally {
        server.closeAllConnections(); server.close();
        try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* 消せなくてもよい */ }
    }
}

main().catch(e => { console.log('化粧まわしの景品の絵を作れませんでした：' + e.message); }).finally(() => process.exit(0));
