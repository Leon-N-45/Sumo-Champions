/**
 * netlogs.js — 遠隔の記録を読む（js/online/netlog.js がサーバーへ送った物）
 *
 *   node tools/netlogs.js [件数] [この番号より後だけ]
 *
 * 新しい順に、理由・版・遠隔の様子・直前のやり取りを出す。
 */
const N = +(process.argv[2] || 10), SINCE = +(process.argv[3] || 0);
const URL = 'https://sumocham-signal.leon-noguchi.workers.dev/rank/netlogs?limit=' + N + '&since=' + SINCE;

(async () => {
    const r = await (await fetch(URL)).json();
    if (!r.ok) { console.log('読めませんでした', r); return; }
    if (!r.logs.length) { console.log('記録はありません'); return; }
    for (const l of r.logs) {
        const b = l.body || {};
        const at = new Date(l.at).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' });
        console.log(`\n#${l.id} ${at} 【${l.reason}】 ${b.ver || ''} 遠隔の版${b.net ?? '?'} ${b.ua || ''}${b.touch ? ' 指' : ''} 読み込みから${Math.round((b.age || 0) / 1000)}秒 印${b.sid || ''}`);
        if (b.extra !== null && b.extra !== undefined) console.log('  中身:', JSON.stringify(b.extra));
        console.log('  様子:', JSON.stringify(b.state));
        const log = b.log || [];
        log.slice(-40).forEach(e => console.log(`   ${String((e.t / 1000).toFixed(2)).padStart(8)}s ${e.k}${e.d !== undefined ? ' ' + JSON.stringify(e.d) : ''}`));
    }
})();
