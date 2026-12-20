/**
 * netlog.js — 遠隔の記録（実際の対戦で、固まった・始まらなかった・ずれた時に、直前の様子をサーバーへ送る）
 *
 *   ふだんは、やり取りした通信の「種類」と出来事を、新しい方から MAX 件だけ手元に覚えておく。
 *   困った事が起きた時（report）だけ、それをまとめて送る（/rank/netlog）。
 *   送るのは通信の種類・時刻・遠隔の状態だけ。部屋名・力士の中身・入力など、人や中身の分かる物は送らない。
 *
 *   読む時：ONLINE_SIGNAL_URL + '/rank/netlogs'（tools/netlogs.js で読みやすく出す）
 */
const NetLog = {
    MAX: 160,            // 覚えておく出来事の数
    REPORT_MAX: 6,       // 1回の読み込みで送る回数の上限
    SAME_GAP_MS: 60000,  // 同じ理由で続けて送らない間
    t0: Date.now(),
    sid: Math.random().toString(36).slice(2, 10),   // この読み込みの印（同じ人の続きの記録を見分けるだけ。人は分からない）
    ring: [],
    sent: 0,
    lastSent: {},
    // 数が多いので覚えない通信（取組の入力・状態の要約・速さ測り）
    QUIET: new Set(['in', 'sum', 'png', 'pong', 'where', 'ack', 'part', 'sin', 'ssnap', 'fwd']),

    /** 出来事を一つ覚える（k：種類、d：短い中身） */
    note(k, d) {
        const e = { t: Date.now() - this.t0, k };
        if (d !== undefined) e.d = d;
        this.ring.push(e);
        if (this.ring.length > this.MAX) this.ring.splice(0, this.ring.length - this.MAX);
    },

    /** 通信の種類だけを覚える（dir：'tx' 送った・'rx' 届いた） */
    msg(dir, m) {
        if (!m || !m.t || this.QUIET.has(m.t)) return;
        // 必ず届けたい知らせ（rel）は、中の種類と番号を書く
        const k = m.t === 'rel' && m.m ? 'rel:' + m.m.t : m.t;
        const d = m.t === 'rel' ? m.s : (m.t === 'ready' || m.t === 'start' || m.t === 'tstart') ? (m.b ?? m.bout ?? undefined) : undefined;
        this.note(dir + ' ' + k, d);
    },

    /** 今の遠隔の様子（送る時に一緒に付ける） */
    state() {
        const O = typeof Online !== 'undefined' ? Online : {};
        const N = typeof NetSim !== 'undefined' ? NetSim : {};
        const screen = [...document.querySelectorAll('.screen.active, [id$="-screen"].active')].map(e => e.id).filter(Boolean).slice(0, 4);
        return {
            mode: O.mode || null, host: !!O.isHost, active: !!O.active, connected: !!O.connected, started: !!O.started,
            matchOver: !!O.matchOver, official: !!O.official, conn: O.connType || null,
            netOnline: !!N.online, bout: N.bout ?? null, frame: N.frame ?? null, delay: N.INPUT_DELAY ?? null,
            resyncs: N.resyncCount ?? null, stalls: N.stallCount ?? null, screen
        };
    },

    /** 困った事が起きた：直前の様子をサーバーへ送る */
    report(reason, extra) {
        try {
            this.note('!' + reason, extra);
            const now = Date.now();
            if (this.sent >= this.REPORT_MAX) return;
            if (this.lastSent[reason] && now - this.lastSent[reason] < this.SAME_GAP_MS) return;
            if (typeof ONLINE_SIGNAL_URL === 'undefined') return;
            if (/^(localhost|127\.)/.test(location.hostname) && !window.NETLOG_LOCAL) { console.warn('[netlog] ' + reason + ' ' + JSON.stringify(extra || {})); return; }   // 手元の試しでは送らず、コンソールに出す
            this.sent++; this.lastSent[reason] = now;
            const ver = (document.title.match(/Ver\.\d+/) || [''])[0];
            const body = {
                reason, extra: extra ?? null, ver, net: typeof Online !== 'undefined' ? Online.NET_VERSION : null,
                sid: this.sid, age: now - this.t0, touch: document.body.classList.contains('touch-mode'),
                ua: (navigator.userAgent.match(/(Edg|Chrome|Firefox|Safari|CriOS)\/[\d]+/) || [''])[0] + (/Mobi|Android|iPhone|iPad/.test(navigator.userAgent) ? ' mobile' : ''),
                state: this.state(), log: this.ring.slice()
            };
            fetch(ONLINE_SIGNAL_URL + '/rank/netlog', {
                method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify(body), keepalive: true
            }).catch(() => { /* 送れなくても遊べる */ });
        } catch (e) { /* 記録の失敗で遊べなくならないように */ }
    }
};

// 遠隔の最中に起きたエラーも記録する
window.addEventListener('error', e => {
    if (typeof Online === 'undefined' || !Online.active) return;
    NetLog.report('js-error', String(e.message || '').slice(0, 200) + ' @' + String(e.filename || '').split('/').pop() + ':' + e.lineno);
});
window.addEventListener('unhandledrejection', e => {
    if (typeof Online === 'undefined' || !Online.active) return;
    const r = e.reason;
    NetLog.report('js-error', String((r && (r.stack || r.message)) || r).slice(0, 300));
});
