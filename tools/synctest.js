/**
 * synctest.js — 遠隔のずれ探し（ロールバックで計算し直すと結果が変わる所を探す）
 *
 *   node tools/synctest.js [取組の数] [巻き戻す刻み]
 *
 * 前もって http://localhost:8765/ でゲームを開けるようにしておく（プレビューのサーバー）。
 * ヘッドレスの Edge で index.html を開き、tools/synctest_page.js を読み込んで、
 * スプシの力士を順に組み合わせた CPU 同士の取組を取らせる（土俵は全部を順に）。
 * どの取組でも食い違いが無ければ「ずれ 0」。新しい技能・仕掛けを足したら必ず回す。
 */
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');

const BOUTS = +(process.argv[2] || 30);
const ROLL = +(process.argv[3] || 7);
const PORT = 9341;
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sumo-synctest-'));
const W = ms => new Promise(r => setTimeout(r, ms));

const edge = spawn(EDGE, ['--headless=new', '--remote-debugging-port=' + PORT, '--mute-audio', '--user-data-dir=' + profile, '--window-size=1280,720', 'about:blank'], { stdio: 'ignore' });

(async () => {
    let t;
    for (let i = 0; i < 50 && !t; i++) { await W(300); try { t = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find(x => x.type === 'page'); } catch (e) { /* まだ */ } }
    if (!t) throw new Error('Edge が開けない');
    const ws = new WebSocket(t.webSocketDebuggerUrl);
    await new Promise(r => ws.onopen = r);
    let id = 0; const wait = {};
    ws.onmessage = e => {
        const m = JSON.parse(e.data);
        if (m.method === 'Runtime.exceptionThrown') console.log('ページのエラー:', (m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text);
        if (m.id && wait[m.id]) wait[m.id](m.result || m.error);
    };
    const send = (method, params = {}) => new Promise(r => { const i = ++id; wait[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
    const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); return r.result ? r.result.value : r; };

    await send('Runtime.enable'); await send('Page.enable');
    await send('Page.navigate', { url: 'http://localhost:8765/index.html' }); await W(3000);
    await ev("localStorage.setItem('sumocham-terms',JSON.stringify({version:1,at:Date.now()}))");
    await send('Page.navigate', { url: 'http://localhost:8765/index.html' }); await W(5000);
    await ev(fs.readFileSync(path.join(__dirname, 'synctest_page.js'), 'utf8') + ';1');

    const ids = await ev('JSON.stringify(RIKISHI_DATA.filter(d=>!d.draft&&!d.custom).map(d=>[d.id,d.name,d.skillName||""]))');
    const list = JSON.parse(ids);
    const stages = JSON.parse(await ev('JSON.stringify(Stages.CARD_ORDER.filter(k=>k!=="random"))'));
    let bad = 0, total = 0;
    for (let n = 0; n < BOUTS; n++) {
        const a = list[n % list.length], b = list[(n * 7 + 3) % list.length];
        // 前の取組の後片付け（次の取組へ進む時計の仕掛け）が残らないように、毎回読み込み直す
        if (n > 0) { await send('Page.navigate', { url: 'http://localhost:8765/index.html' }); await W(4500); await ev(fs.readFileSync(path.join(__dirname, 'synctest_page.js'), 'utf8') + ';1'); }
        const r = await ev(`SyncTest.bout(${a[0]},${b[0]},{stage:${JSON.stringify(stages[n % stages.length])},roll:${ROLL}}).then(r=>JSON.stringify(r))`);
        let o; try { o = JSON.parse(r); } catch (e) { console.log(n, a[1], 'vs', b[1], '読めない結果', r); continue; }
        total++;
        const tag = `${String(n + 1).padStart(2)} ${a[1]}(${a[2] || '-'}) vs ${b[1]}(${b[2] || '-'}) ${o.frames}刻み 土俵:${stages[n % stages.length]}`;
        if (o.error) { console.log(tag, '→', o.error); continue; }
        if (o.errors.length) {
            bad++;
            console.log(tag, '→ ずれ', o.errors.length);
            o.errors.slice(0, 2).forEach(e => console.log('   刻み', e.frame, e.outside ? '（計算の外で変わった）' : '', '：', e.diff.slice(0, 6).join(' / ')));
        } else console.log(tag, '→ ok');
    }
    console.log(`\n結果：${total} 番中 ずれ ${bad} 番`);
    edge.kill();
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* 消せなくても良い */ }
    process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); edge.kill(); process.exit(2); });
