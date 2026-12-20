/**
 * スモチャン 遠征（オンライン対戦）の仲介サーバー（Cloudflare Workers + Durable Objects）
 *
 * 役目
 *   1. 部屋（Room）：部屋番号ごとに、部屋を作った人（host）と入った人（guest）を引き合わせ、
 *      2人のあいだの通信をそのまま相手へ渡す
 *      - 端末同士の直接通信（WebRTC）を始めるための情報の受け渡し
 *      - 直接つながらなかった時の、取組の入力の中継（予備の道）
 *   2. 相手探し（Lobby）：誰でも戦・公式戦（個人戦・団体戦）で待っている人を2人ずつ組み合わせ、
 *      2人に同じ部屋番号を渡す（その後は 1 の部屋でつながる）
 *
 * 接続
 *   wss://<このサーバー>/room/<部屋番号>?role=host|guest|spec（spec は観戦。2人まで）
 *     部屋番号：フレンドマッチは4けたの数字、相手探しで決まる部屋は英数字10文字
 *   wss://<このサーバー>/lobby?mode=free|official|official-team
 */

// どのサイトからでも呼べるようにする（ゲームは GitHub Pages・アプリ・手元のどれからでも開かれるため）
// 公式戦の名簿の名前。変えると、まっさらな名簿（レート・番付）から始め直せる
const RANKING_TABLE = 'season1';
// 遠隔の記録（/rank/netlog）：残す件数・1件の大きさの上限・1分に受け取る件数
const NETLOG_KEEP = 3000, NETLOG_MAX = 40000, NETLOG_PER_MIN = 60;

const CORS = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'content-type'
};

export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        const isWs = request.headers.get('Upgrade') === 'websocket';

        // 今の時刻（ゲームのログインボーナスの日付に使う。端末の時計を進めても受け取れないように）
        if (url.pathname === '/time') {
            if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });
            return new Response(JSON.stringify({ now: Date.now() }), {
                headers: { ...CORS, 'content-type': 'application/json', 'cache-control': 'no-store' }
            });
        }

        // 公式戦のレート・番付（Ranking）
        if (url.pathname.startsWith('/rank/')) {
            if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });
            const res = await env.RANKING.get(env.RANKING.idFromName(RANKING_TABLE)).fetch(request);
            const out = new Response(res.body, res);
            for (const [k, v] of Object.entries(CORS)) out.headers.set(k, v);
            return out;
        }

        // 直接つながりにくい回線のための中継（Cloudflare の TURN）。
        // 使うには Cloudflare のダッシュボードで TURN のキーを作り、次の2つを登録しておく：
        //   npx wrangler secret put TURN_KEY_ID
        //   npx wrangler secret put TURN_KEY_API_TOKEN
        // 登録していなければ空の一覧を返す（その時は今まで通り、直接 or このサーバー経由でつなぐ）
        if (url.pathname === '/turn') {
            if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });
            let iceServers = [];
            if (env.TURN_KEY_ID && env.TURN_KEY_API_TOKEN) {
                try {
                    const res = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`, {
                        method: 'POST',
                        headers: { authorization: `Bearer ${env.TURN_KEY_API_TOKEN}`, 'content-type': 'application/json' },
                        body: JSON.stringify({ ttl: 6 * 60 * 60 })
                    });
                    if (res.ok) {
                        const out = await res.json();
                        const list = Array.isArray(out.iceServers) ? out.iceServers : (out.iceServers ? [out.iceServers] : []);
                        // TURN だけを使う（STUN はゲーム側で持っている）。ブラウザが嫌う 53 番ポートの道は外す
                        iceServers = list.map(s => ({ ...s, urls: [].concat(s.urls || []).filter(u => /^turns?:/.test(u) && !/:53(\?|$)/.test(u)) }))
                            .filter(s => s.urls.length);
                    }
                } catch (e) { /* 取れなければ中継なし */ }
            }
            return new Response(JSON.stringify({ iceServers }), { headers: { ...CORS, 'content-type': 'application/json' } });
        }

        const room = url.pathname.match(/^\/room\/([0-9a-z]{4,12})$/);
        if (room) {
            if (!isWs) return new Response('WebSocket で接続してください', { status: 426 });
            return env.ROOMS.get(env.ROOMS.idFromName(room[1])).fetch(request);
        }
        if (url.pathname === '/lobby') {
            if (!isWs) return new Response('WebSocket で接続してください', { status: 426 });
            // 相手探しは1か所に集める（全員が同じ待合室に入る）
            return env.LOBBY.get(env.LOBBY.idFromName('main')).fetch(request);
        }
        return new Response('sumocham signaling', { status: 200, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }
};

// ============================================================
// 部屋：対戦する2人（host・guest）と、観戦する人（spec。SPEC_MAX 人まで）
//   host と guest の通信はそのまま相手へ渡す。観戦する人には、host が観戦向けに送った通信だけ
// ============================================================
const SPEC_MAX = 2;

export class Room {
    constructor(state) {
        this.state = state;
    }

    /**
     * 部屋にいる人の一覧（休止から戻っても分かるよう、接続に付けた印から数える）。
     * 入れなかった人（満員などで断った接続）は数えない
     */
    members() {
        return this.state.getWebSockets().map(ws => {
            const a = ws.deserializeAttachment() || {};
            return { ws, role: a.role, sid: a.sid, refused: !!a.refused };
        }).filter(o => !o.refused);
    }

    async fetch(request) {
        const url = new URL(request.url);
        const r = url.searchParams.get('role');
        const role = r === 'host' ? 'host' : r === 'spec' ? 'spec' : 'guest';
        const pair = new WebSocketPair();
        const [client, server] = Object.values(pair);

        const others = this.members();
        const hasHost = others.some(o => o.role === 'host');
        const hasGuest = others.some(o => o.role === 'guest');
        const specs = others.filter(o => o.role === 'spec').length;
        // 観戦する人の印（部屋を作った人が、誰に今の様子を送るかを決めるのに使う）
        const sid = role === 'spec' ? 's' + Math.random().toString(36).slice(2, 8) : null;

        this.state.acceptWebSocket(server);

        // 部屋に入れない場合は、理由を伝えて閉じる
        let refuse = null;
        if (role === 'host' && hasHost) refuse = 'taken';       // その番号の部屋はもう使われている
        if (role !== 'host' && !hasHost) refuse = 'no-host';    // その番号の部屋は無い
        if (role === 'guest' && hasGuest) refuse = 'full';      // もう2人いる
        if (role === 'spec' && specs >= SPEC_MAX) refuse = 'spec-full';   // 観戦の席がうまっている
        // 断った接続は、閉じた時に部屋の人へ「出ました」と知らせない（対戦中の2人が切れないように）
        server.serializeAttachment({ role, sid, refused: !!refuse });
        if (refuse) {
            server.send(JSON.stringify({ t: refuse }));
            server.close(4000, refuse);
            return new Response(null, { status: 101, webSocket: client });
        }

        server.send(JSON.stringify({ t: 'entered', role, sid }));
        const toHost = (o) => others.forEach(x => { if (x.role === 'host') { try { x.ws.send(JSON.stringify(o)); } catch (e) {} } });
        if (role === 'guest') toHost({ t: 'joined' });          // 部屋を作った人に「相手が入ってきた」と知らせる
        if (role === 'spec') toHost({ t: 'spec-in', sid });     // 「観戦する人が入ってきた」（今の様子を送ってもらう）
        return new Response(null, { status: 101, webSocket: client });
    }

    /**
     * 受け取った通信を渡す。
     *   host ⇔ guest：そのまま相手へ
     *   host の {"t":"spec",...}：観戦する人へ（to があればその人だけ）
     *   観戦する人から：誰にも渡さない（見るだけ）
     */
    async webSocketMessage(ws, message) {
        if (typeof message !== 'string' || message.length > 200000) return;
        const me = ws.deserializeAttachment() || {};
        if (me.refused || me.role === 'spec') return;
        if (me.role === 'host' && message.startsWith('{"t":"spec"')) {
            let to = null;
            try { to = JSON.parse(message).to || null; } catch (e) { return; }
            for (const o of this.members()) {
                if (o.role === 'spec' && (!to || o.sid === to)) { try { o.ws.send(message); } catch (e) {} }
            }
            return;
        }
        const target = me.role === 'host' ? 'guest' : 'host';
        for (const o of this.members()) {
            if (o.ws !== ws && o.role === target) { try { o.ws.send(message); } catch (e) {} }
        }
    }

    async webSocketClose(ws) {
        const me = ws.deserializeAttachment() || {};
        if (me.refused) return;
        for (const o of this.members()) {
            if (o.ws === ws) continue;
            if (me.role === 'spec') {
                // 観戦する人が帰った：部屋を作った人にだけ知らせる
                if (o.role === 'host') { try { o.ws.send(JSON.stringify({ t: 'spec-out', sid: me.sid })); } catch (e) {} }
            } else {
                try { o.ws.send(JSON.stringify({ t: 'left', who: me.role })); } catch (e) {}
            }
        }
    }

    async webSocketError(ws) {
        await this.webSocketClose(ws);
    }
}

// ============================================================
// 相手探し：同じ種類（自由／公式戦）で待っている人を2人ずつ組み合わせる
// ============================================================
export class Lobby {
    waiting(mode, except) {
        return this.state.getWebSockets().filter(ws => {
            const a = ws.deserializeAttachment();
            return ws !== except && a && a.mode === mode && !a.matched;
        });
    }

    constructor(state, env) {
        this.state = state;
        this.env = env;
    }

    async fetch(request) {
        const url = new URL(request.url);
        const m = url.searchParams.get('mode');
        const mode = (m === 'official' || m === 'official-team') ? m : 'free';
        const official = mode !== 'free';
        const kind = mode === 'official-team' ? 'team' : 'single';
        const pid = url.searchParams.get('pid') || '';
        const secret = url.searchParams.get('secret') || '';
        const pair = new WebSocketPair();
        const [client, server] = Object.values(pair);
        this.state.acceptWebSocket(server);

        // 公式戦は、登録した力士名簿（レート）の本人であることを確かめてから待合室に入れる
        let ok = null;
        if (official) {
            ok = await this.ranking('/rank/verify', { id: pid, secret, kind });
            if (!ok || !ok.ok) {
                server.send(JSON.stringify({ t: 'need-login' }));
                server.close(4001, 'need-login');
                return new Response(null, { status: 101, webSocket: client });
            }
        }
        // 公式戦はレートも覚えておく（番付の近い相手と組みやすくするため）
        const rating = official && ok && Number.isFinite(ok.rating) ? ok.rating : null;
        server.serializeAttachment({ mode, pid, rating, matched: false, since: Date.now() });

        // 先に待っている人がいれば組む（公式戦は自分自身とは組まない）。
        // 公式戦は、待っている人の中でレートが一番近い人と（同じくらいなら長く待っている人）。非公式戦は一番長く待っている人と
        const gap = ws => {
            const r = ws.deserializeAttachment().rating;
            return official && rating !== null && Number.isFinite(r) ? Math.abs(r - rating) : 0;
        };
        const others = this.waiting(mode, server)
            .filter(ws => !official || ws.deserializeAttachment().pid !== pid)
            .sort((a, b) => (gap(a) - gap(b)) || (a.deserializeAttachment().since - b.deserializeAttachment().since));
        if (others.length) {
            const host = others[0];
            const room = this.newRoomCode();
            const hostPid = host.deserializeAttachment().pid;
            host.serializeAttachment({ ...host.deserializeAttachment(), matched: true });
            server.serializeAttachment({ mode, pid, rating, matched: true, since: Date.now() });
            // 公式戦は、どの2人がこの部屋で戦うかを名簿に記録する（結果の報告を確かめるため）
            if (official) await this.ranking('/rank/room', { room, a: hostPid, b: pid, kind });
            try { host.send(JSON.stringify({ t: 'match', room, role: 'host' })); } catch (e) {}
            server.send(JSON.stringify({ t: 'match', room, role: 'guest' }));
        } else {
            server.send(JSON.stringify({ t: 'waiting' }));
        }
        return new Response(null, { status: 101, webSocket: client });
    }

    /** 名簿（Ranking）へ問い合わせる */
    async ranking(path, body) {
        try {
            const stub = this.env.RANKING.get(this.env.RANKING.idFromName(RANKING_TABLE));
            const res = await stub.fetch('https://rank.internal' + path, { method: 'POST', body: JSON.stringify(body) });
            return await res.json();
        } catch (e) { return null; }
    }

    /** 相手探しで使う部屋番号（英小文字と数字10文字。フレンドマッチの4けたとは重ならない） */
    newRoomCode() {
        const chars = 'abcdefghijkmnpqrstuvwxyz23456789';
        let s = '';
        const bytes = crypto.getRandomValues(new Uint8Array(10));
        for (const b of bytes) s += chars[b % chars.length];
        return s;
    }

    async webSocketMessage(ws, message) {
        // 待っている間の合図（接続を保つため）。中身は使わない
    }

    async webSocketClose(ws) {}
    async webSocketError(ws) {}
}

// ============================================================
// 名簿（公式戦のレート・番付）
//   力士名簿は端末ごとに作る「遠征ID＋合言葉」で本人を見分ける（ログイン不要）。
//   公式戦の結果は、同じ部屋の2人の報告が食い違わない時だけレートに反映する。
//   片方しか報告しない時（相手が途中で抜けた等）は、3分待ってからその報告を反映する。
//   番付は、対戦したことのある人の中で、レートが上から何パーセントにいるかで決める。
// ============================================================
const START_RATING = 1500;
const ELO_K = 32;
const LONE_REPORT_WAIT_MS = 3 * 60 * 1000;
const TRANSFER_MS = 24 * 60 * 60 * 1000;   // 引継ぎのコードが使える間
// [番付名, 上位何パーセントまで]
const BANZUKE = [
    ['横綱', 1], ['大関', 3], ['関脇', 6], ['小結', 10], ['前頭', 35],
    ['十両', 45], ['幕下', 60], ['三段目', 75], ['序二段', 90], ['序ノ口', 100]
];

export class Ranking {
    constructor(state, env) {
        this.state = state;
        this.env = env;
        this.sql = state.storage.sql;
        this.sql.exec(`CREATE TABLE IF NOT EXISTS players (
            id TEXT PRIMARY KEY, secret TEXT NOT NULL, name TEXT NOT NULL,
            rating REAL NOT NULL, games INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0,
            updated INTEGER NOT NULL)`);
        this.sql.exec(`CREATE TABLE IF NOT EXISTS rooms (
            room TEXT PRIMARY KEY, a TEXT NOT NULL, b TEXT NOT NULL, created INTEGER NOT NULL,
            ra TEXT, rb TEXT, reported INTEGER, done INTEGER NOT NULL DEFAULT 0)`);
        // 団体戦のレートを足す（前からある名簿にも列を足す。すでにあれば何もしない）
        const addCol = (table, def) => { try { this.sql.exec(`ALTER TABLE ${table} ADD COLUMN ${def}`); } catch (e) { /* 追加済み */ } };
        addCol('players', `rating_team REAL NOT NULL DEFAULT ${START_RATING}`);
        addCol('players', 'games_team INTEGER NOT NULL DEFAULT 0');
        addCol('players', 'wins_team INTEGER NOT NULL DEFAULT 0');
        addCol('rooms', "kind TEXT NOT NULL DEFAULT 'single'");
        // 止めた人（論理削除。管理部屋の「アカウント停止」）。遠隔で戦えない・番付に出ない
        addCol('players', 'banned INTEGER NOT NULL DEFAULT 0');
        // ゲームのセーブの写し（ドスコイン・ちゃんこの素・持ち物・入門した力士）。管理部屋で見るため。ゲームが /rank/sync で送る
        this.sql.exec(`CREATE TABLE IF NOT EXISTS saves (
            id TEXT PRIMARY KEY, data TEXT NOT NULL, chars TEXT, updated INTEGER NOT NULL)`);
        // 管理部屋からの頼み（ドスコインを足す・持ち物を渡す など）。その人のゲームが次につながった時に受け取り、済んだら知らせる
        this.sql.exec(`CREATE TABLE IF NOT EXISTS cmds (
            cid INTEGER PRIMARY KEY AUTOINCREMENT, player TEXT NOT NULL, op TEXT NOT NULL,
            created INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0, doneAt INTEGER)`);
        // 引継ぎ：前の端末がコードを出す時にセーブを全部預け、新しい端末がコードを入れると受け取る（24時間まで・1回だけ）
        //   受け取ると遠征の合言葉を変える。前の端末は old_secret で「引き継がれた」と分かり、自分のデータを消す
        this.sql.exec(`CREATE TABLE IF NOT EXISTS transfers (
            code TEXT PRIMARY KEY, player TEXT NOT NULL, bundle TEXT NOT NULL, created INTEGER NOT NULL,
            used INTEGER, old_secret TEXT)`);
        // 復旧用：ゲームのセーブそのもの（localStorage の値。入門した力士は chars）。データが消えた人に、管理部屋から復旧コードを出して戻す
        addCol('saves', 'raw TEXT');
        // 引継ぎのコードの種類：'move'（本人が出した引継ぎ）・'restore'（管理部屋が出した復旧）
        //   ・'keep'（部屋名を登録した人の、ずっと使える引継ぎコード。お手紙と設定に出す。期限なし・受け取る時にサーバーにある最後のセーブを渡す）
        addCol('transfers', "kind TEXT NOT NULL DEFAULT 'move'");
        // 遠隔の記録：固まった・始まらなかった・ずれた時に、ゲームが直前のやり取りを送ってくる（名前など人の分かる物は入れない）
        //   直すために読む物なので、新しい方から NETLOG_KEEP 件だけ残す
        this.sql.exec(`CREATE TABLE IF NOT EXISTS netlog (
            id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, reason TEXT NOT NULL, ver TEXT, body TEXT NOT NULL)`);
        this.netlogRate = { min: 0, n: 0 };
    }

    /**
     * 引継ぎ・復旧のコードを作って預ける（その人の前のコードで、まだ使われていない物は使えなくする）。
     *   ずっと使えるコード（keep）と、ほかの物（move・restore）は別に数える（片方を出しても、もう片方は消さない）
     */
    newTransfer(player, bundle, kind) {
        const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // 見間違えやすい 0 O 1 I は使わない
        const code = Array.from(crypto.getRandomValues(new Uint8Array(12)), b => A[b % A.length]).join('');
        if (kind === 'keep') this.sql.exec("DELETE FROM transfers WHERE player = ? AND used IS NULL AND kind = 'keep'", player);
        else this.sql.exec("DELETE FROM transfers WHERE player = ? AND used IS NULL AND kind != 'keep'", player);
        this.sql.exec('INSERT INTO transfers (code, player, bundle, created, kind) VALUES (?, ?, ?, ?, ?)', code, player, bundle, Date.now(), kind);
        return { ok: true, code, expires: kind === 'keep' ? null : Date.now() + TRANSFER_MS };
    }

    /** サーバーにある最後のセーブを、引継ぎと同じ形にする（無ければ null） */
    savedBundle(p) {
        const sv = this.sql.exec('SELECT raw, chars FROM saves WHERE id = ?', p.id).toArray()[0];
        if (!sv || !sv.raw) return null;
        let bundle = {};
        try { bundle = JSON.parse(sv.raw); } catch (e) { bundle = {}; }
        if (sv.chars) bundle.sumochamp_custom_rikishi = sv.chars;
        bundle.sumochamp_player = JSON.stringify({ name: p.name || '', registered: !!p.name });
        return bundle;
    }

    json(obj, status = 200) {
        return new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });
    }

    player(id) {
        return this.sql.exec('SELECT * FROM players WHERE id = ?', id).toArray()[0] || null;
    }

    /** 本人確認：遠征IDと合言葉が合っているか */
    auth(id, secret) {
        const p = id ? this.player(id) : null;
        return (p && p.secret === secret) ? p : null;
    }

    /** 個人戦・団体戦それぞれの列の名前 */
    cols(kind) {
        return kind === 'team'
            ? { rating: 'rating_team', games: 'games_team', wins: 'wins_team' }
            : { rating: 'rating', games: 'games', wins: 'wins' };
    }

    /** 1種類（個人戦 or 団体戦）のレートと番付（まだ一度も戦っていなければ「前相撲」） */
    rankOf(p, kind) {
        const c = this.cols(kind);
        const rating = p[c.rating], games = p[c.games], wins = p[c.wins];
        let rank = '前相撲', top = null, place = null;
        if (games > 0) {
            const total = this.sql.exec(`SELECT COUNT(*) AS n FROM players WHERE ${c.games} > 0 AND banned = 0`).one().n;
            const above = this.sql.exec(`SELECT COUNT(*) AS n FROM players WHERE ${c.games} > 0 AND banned = 0 AND ${c.rating} > ?`, rating).one().n;
            top = Math.max(0.1, Math.round((above + 1) / total * 1000) / 10);   // 上位何％か
            rank = (BANZUKE.find(([, pct]) => top <= pct) || BANZUKE[BANZUKE.length - 1])[0];
            place = above + 1;   // 順位（番付表 /rank/list と同じ数え方。同じレートの人は同じ順位）
        }
        return { rating: Math.round(rating), games, wins, rank, top, place };
    }

    /** 名簿の1人分。個人戦（single）と団体戦（team）を別々に持つ。古い画面のため個人戦の値を上にも置く */
    profile(p) {
        if (!p) return null;
        const single = this.rankOf(p, 'single'), team = this.rankOf(p, 'team');
        return { id: p.id, name: p.name, ...single, single, team };
    }

    async fetch(request) {
        const url = new URL(request.url);
        const body = request.method === 'POST' ? await request.json().catch(() => ({})) : {};
        this.finalizeLoneReports();
        if (url.pathname.startsWith('/rank/admin/')) return this.admin(url.pathname, body);

        switch (url.pathname) {
            // 遠隔の記録を受け取る（ゲームから。1分に NETLOG_PER_MIN 件まで・1件 NETLOG_MAX 文字まで）
            case '/rank/netlog': {
                const min = Math.floor(Date.now() / 60000);
                if (this.netlogRate.min !== min) this.netlogRate = { min, n: 0 };
                if (++this.netlogRate.n > NETLOG_PER_MIN) return this.json({ ok: false, error: 'busy' }, 429);
                const text = JSON.stringify(body);
                if (text.length > NETLOG_MAX) return this.json({ ok: false, error: 'too big' }, 413);
                const reason = String(body.reason || '?').slice(0, 40), ver = String(body.ver || '').slice(0, 40);
                this.sql.exec('INSERT INTO netlog (at, reason, ver, body) VALUES (?, ?, ?, ?)', Date.now(), reason, ver, text);
                this.sql.exec('DELETE FROM netlog WHERE id <= (SELECT MAX(id) FROM netlog) - ?', NETLOG_KEEP);
                return this.json({ ok: true });
            }
            // 遠隔の記録を読む（新しい順。since より後の物だけ）。人の分かる物は入っていないので、合言葉は要らない
            case '/rank/netlogs': {
                const since = +(url.searchParams.get('since') || 0), limit = Math.min(200, +(url.searchParams.get('limit') || 50));
                const rows = this.sql.exec('SELECT id, at, reason, ver, body FROM netlog WHERE id > ? ORDER BY id DESC LIMIT ?', since, limit).toArray();
                return this.json({ ok: true, logs: rows.map(r => ({ id: r.id, at: r.at, reason: r.reason, ver: r.ver, body: JSON.parse(r.body) })) });
            }
            // 名簿に登録する（初めての人）・名前を変える
            case '/rank/player': {
                const id = String(body.id || ''), secret = String(body.secret || '');
                const name = String(body.name || '').replace(/[<>&"'`\\]/g, '').slice(0, 10) || '名無し';
                if (!/^[0-9a-f]{32}$/.test(id) || secret.length < 16) return this.json({ error: 'bad id' }, 400);
                const p = this.player(id);
                if (p && p.secret !== secret) return this.json({ error: 'forbidden' }, 403);
                if (p && p.banned) return this.json({ error: 'banned', banned: true }, 403);
                // 部屋名は、ほかの人と同じ名前にはできない（新しく登録する時・名前を変える時だけ確かめる）
                if (!p || p.name !== name) {
                    // 画面では誰でも「〇〇部屋」と出るので、後ろの「部屋」を外した名前どうしで比べる
                    const base = name.replace(/部屋$/, '');
                    const taken = this.sql.exec('SELECT id FROM players WHERE (name = ? OR name = ?) AND id != ?', base, base + '部屋', id).toArray().length > 0;
                    if (taken) return this.json({ error: 'name-taken' }, 409);
                }
                if (p) this.sql.exec('UPDATE players SET name = ?, updated = ? WHERE id = ?', name, Date.now(), id);
                else this.sql.exec('INSERT INTO players (id, secret, name, rating, updated) VALUES (?, ?, ?, ?, ?)', id, secret, name, START_RATING, Date.now());
                return this.json(this.profile(this.player(id)));
            }
            // ゲームのセーブの写しを受け取り、管理部屋からの頼みを返す（js/core/cloud_save.js）
            //   初めての人（遠隔をしたことが無い人）は、名前の無いまま名簿に入れる（番付には出ない）
            //   ack：前に返した頼みのうち、ゲームで済ませた物の番号
            case '/rank/sync': {
                const id = String(body.id || ''), secret = String(body.secret || '');
                if (!/^[0-9a-f]{32}$/.test(id) || secret.length < 16) return this.json({ error: 'bad id' }, 400);
                let p = this.player(id);
                if (p && p.secret !== secret) {
                    // ほかの端末へ引き継いだ後の、前の端末
                    const moved = this.sql.exec('SELECT code FROM transfers WHERE player = ? AND used IS NOT NULL AND old_secret = ?', id, secret).toArray().length > 0;
                    return moved ? this.json({ error: 'moved', moved: true }, 410) : this.json({ error: 'forbidden' }, 403);
                }
                const now = Date.now();
                if (!p) {
                    this.sql.exec('INSERT INTO players (id, secret, name, rating, updated) VALUES (?, ?, ?, ?, ?)', id, secret, '', START_RATING, now);
                    p = this.player(id);
                }
                (Array.isArray(body.ack) ? body.ack : []).slice(0, 200).forEach(cid => {
                    this.sql.exec('UPDATE cmds SET done = 1, doneAt = ? WHERE cid = ? AND player = ? AND done = 0', now, Number(cid) || 0, id);
                });
                const data = JSON.stringify(body.save && typeof body.save === 'object' ? body.save : {});
                if (data.length > 100000) return this.json({ error: 'too big' }, 413);
                // 入門した力士は変わった時だけ届く（顔の絵が大きいので）。届かなければ前の物のまま
                const chars = Array.isArray(body.chars) ? JSON.stringify(body.chars) : null;
                if (chars && chars.length > 1500000) return this.json({ error: 'too big' }, 413);
                // 復旧用のセーブそのもの（変わった時だけ届く）。決まった名前の文字だけ受け取る
                if (body.raw && typeof body.raw === 'object') {
                    const raw = {};
                    Object.entries(body.raw).forEach(([k, v]) => { if (/^sumocham[\w\-]{0,40}$/.test(k) && !/^sumochamp_(custom_rikishi|player)$/.test(k) && typeof v === 'string') raw[k] = v; });
                    const rawText = JSON.stringify(raw);
                    if (rawText.length > 300000) return this.json({ error: 'too big' }, 413);
                    this.sql.exec('INSERT INTO saves (id, data, raw, updated) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET raw = excluded.raw', id, data, rawText, now);
                }
                if (chars !== null) this.sql.exec('INSERT INTO saves (id, data, chars, updated) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, chars = excluded.chars, updated = excluded.updated', id, data, chars, now);
                else this.sql.exec('INSERT INTO saves (id, data, updated) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated = excluded.updated', id, data, now);
                const cmds = this.sql.exec('SELECT cid, op FROM cmds WHERE player = ? AND done = 0 ORDER BY cid', id).toArray()
                    .map(c => ({ cid: c.cid, op: JSON.parse(c.op) }));
                const has = this.sql.exec('SELECT chars IS NOT NULL AS c, raw IS NOT NULL AS r FROM saves WHERE id = ?', id).one();
                return this.json({ ok: true, banned: !!p.banned, cmds, hasChars: has.c === 1, hasRaw: has.r === 1 });
            }
            // 引継ぎのコードを出す（この端末のセーブを全部預ける）
            case '/rank/transfer/issue': {
                const me = this.auth(body.id, body.secret);
                if (!me) return this.json({ error: 'forbidden' }, 403);
                if (me.banned) return this.json({ error: 'banned' }, 403);
                const bundle = JSON.stringify(body.bundle && typeof body.bundle === 'object' ? body.bundle : {});
                if (bundle.length > 1800000) return this.json({ error: 'too big' }, 413);
                return this.json(this.newTransfer(me.id, bundle, 'move'));
            }
            // ずっと使える引継ぎコード（部屋名を登録した人だけ。まだ使っていない物があればそれ、無ければ作る）
            case '/rank/transfer/keep': {
                const me = this.auth(body.id, body.secret);
                if (!me) return this.json({ error: 'forbidden' }, 403);
                if (me.banned) return this.json({ error: 'banned' }, 403);
                if (!me.name) return this.json({ error: 'no name' }, 400);
                const t = this.sql.exec("SELECT code FROM transfers WHERE player = ? AND used IS NULL AND kind = 'keep'", me.id).toArray()[0];
                return this.json(t ? { ok: true, code: t.code, expires: null } : this.newTransfer(me.id, '{}', 'keep'));
            }
            // 引継ぎのコードを入れて受け取る（新しい合言葉とセーブを返す）
            case '/rank/transfer/claim': {
                const code = String(body.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
                const t = this.sql.exec('SELECT * FROM transfers WHERE code = ?', code).toArray()[0];
                const keep = t && t.kind === 'keep';
                if (!t || t.used || (!keep && Date.now() - t.created > TRANSFER_MS)) return this.json({ ok: false, error: 'コードが違うか、使えなくなっています' }, 404);
                const p = this.player(t.player);
                if (!p) return this.json({ ok: false, error: 'このデータはもうありません' }, 404);
                if (p.banned) return this.json({ ok: false, error: 'このアカウントは止められています' }, 403);
                // ずっと使えるコードは、受け取る時にサーバーにある最後のセーブを渡す
                const kept = keep ? this.savedBundle(p) : null;
                if (keep && !kept) return this.json({ ok: false, error: 'まだデータを預かっていません。前の端末でゲームを開いてから、もう一度試してください' }, 404);
                const hex = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, '0')).join('');
                const secret = hex(16);
                this.sql.exec('UPDATE players SET secret = ? WHERE id = ?', secret, p.id);
                this.sql.exec('UPDATE transfers SET used = ?, old_secret = ?, bundle = ? WHERE code = ?', Date.now(), p.secret, '{}', code);
                // 合言葉が変わるので、この人のほかのまだ使っていないコードも使えなくする（ずっと使えるコードは、新しい端末で出し直す）
                this.sql.exec('DELETE FROM transfers WHERE player = ? AND used IS NULL', p.id);
                // 受け取る端末が先に作っていた、まだ何もしていない名簿（名前も成績も無い）は消す
                const old = body.old && this.auth(body.old.id, body.old.secret);
                if (old && old.id !== p.id && !old.name && !old.games && !old.games_team) {
                    ['players WHERE id', 'saves WHERE id', 'cmds WHERE player'].forEach(w => this.sql.exec('DELETE FROM ' + w + ' = ?', old.id));
                }
                let bundle = kept || {};
                if (!kept) { try { bundle = JSON.parse(t.bundle); } catch (e) { bundle = {}; } }
                return this.json({ ok: true, id: p.id, secret, name: p.name, bundle });
            }
            // 自分のレート・番付を見る
            case '/rank/me': {
                const p = this.player(url.searchParams.get('id') || '');
                return p ? this.json(this.profile(p)) : this.json({ error: 'not found' }, 404);
            }
            // 番付表（上位）
            case '/rank/top': {
                const c = this.cols(url.searchParams.get('kind') === 'team' ? 'team' : 'single');
                const rows = this.sql.exec(`SELECT * FROM players WHERE ${c.games} > 0 AND banned = 0 ORDER BY ${c.rating} DESC LIMIT 30`).toArray();
                return this.json(rows.map(p => this.profile(p)));
            }
            // 番付表（参加している全員。上から横綱→…→前相撲。遠隔の「番付」の画面）
            //   一度でも戦った人はレートの高い順に、まだ戦っていない人（前相撲）はその後ろに部屋名の順で。
            //   番付の決め方は rankOf と同じ（自分より上の人数で上位何％かを出す）。多すぎないよう 1000 人まで
            case '/rank/list': {
                const kind = url.searchParams.get('kind') === 'team' ? 'team' : 'single';
                const c = this.cols(kind);
                const played = this.sql.exec(`SELECT id, name, ${c.rating} AS rating, ${c.games} AS games, ${c.wins} AS wins FROM players WHERE ${c.games} > 0 AND banned = 0 ORDER BY ${c.rating} DESC LIMIT 1000`).toArray();
                const total = this.sql.exec(`SELECT COUNT(*) AS n FROM players WHERE ${c.games} > 0 AND banned = 0`).one().n;
                const rest = this.sql.exec(`SELECT id, name, ${c.rating} AS rating FROM players WHERE ${c.games} = 0 AND banned = 0 AND name != '' ORDER BY name LIMIT ?`, Math.max(0, 1000 - played.length)).toArray();
                let above = 0;
                const list = played.map((p, i) => {
                    if (i > 0 && p.rating < played[i - 1].rating) above = i;   // 同じレートの人は同じ順位
                    const top = Math.max(0.1, Math.round((above + 1) / total * 1000) / 10);
                    const rank = (BANZUKE.find(([, pct]) => top <= pct) || BANZUKE[BANZUKE.length - 1])[0];
                    return { name: p.name, rating: Math.round(p.rating), rank, place: above + 1, wins: p.wins, losses: p.games - p.wins };   // id は合言葉の代わりにもなるので出さない（自分の行は部屋名で見分ける）
                }).concat(rest.map(p => ({ name: p.name, rating: Math.round(p.rating), rank: '前相撲', place: null, wins: 0, losses: 0 })));
                return this.json({ kind, total, list });
            }
            // 待合室から：本人確認
            case '/rank/verify': {
                const me = this.auth(body.id, body.secret);
                if (!me || me.banned) return this.json({ ok: false, banned: !!(me && me.banned) });
                return this.json({ ok: true, rating: Math.round(me[this.cols(body.kind === 'team' ? 'team' : 'single').rating]) });
            }
            // 待合室から：この部屋で戦う2人を記録
            case '/rank/room':
                this.sql.exec('INSERT OR REPLACE INTO rooms (room, a, b, created, kind) VALUES (?, ?, ?, ?, ?)',
                    String(body.room), String(body.a), String(body.b), Date.now(), body.kind === 'team' ? 'team' : 'single');
                return this.json({ ok: true });
            // 試合の結果の報告（result: 'win' | 'lose'）
            case '/rank/report': {
                const me = this.auth(body.id, body.secret);
                if (!me || me.banned) return this.json({ error: 'forbidden' }, 403);
                const room = this.sql.exec('SELECT * FROM rooms WHERE room = ?', String(body.room)).toArray()[0];
                if (!room) return this.json({ error: 'no room' }, 404);
                const side = room.a === me.id ? 'ra' : room.b === me.id ? 'rb' : null;
                if (!side) return this.json({ error: 'not in room' }, 403);
                const result = body.result === 'win' ? 'win' : 'lose';
                if (!room.done && !room[side]) {
                    this.sql.exec(`UPDATE rooms SET ${side} = ?, reported = ? WHERE room = ?`, result, Date.now(), room.room);
                    this.settle(room.room);
                }
                const after = this.sql.exec('SELECT * FROM rooms WHERE room = ?', room.room).one();
                return this.json({ settled: after.done === 1, voided: after.done === 2, kind: after.kind || 'single', me: this.profile(this.player(me.id)) });
            }
        }
        return this.json({ error: 'not found' }, 404);
    }

    /**
     * スモチャン管理部屋（kanri/）から：参加している人を見る・持ち物などを足し引きする・止める・消す
     *   野口さんの鍵（Cloudflare の秘密の値 KANRI_ADMIN_KEY。管理部屋の野口さんの合言葉と同じにする）が要る
     *     npx wrangler secret put KANRI_ADMIN_KEY
     *   登録していなければ、誰も使えない
     */
    admin(pathname, body) {
        const key = this.env && this.env.KANRI_ADMIN_KEY;
        if (!key || String(body.key || '') !== key) return this.json({ ok: false, error: '野口さんの合言葉が違います（サーバーの KANRI_ADMIN_KEY）' }, 403);
        const target = () => this.player(String(body.id || ''));
        switch (pathname) {
            // 全員（最後に動いた順）。遠征IDは頭の8文字も付ける（全部は合言葉の代わりにもなるので、画面では頭だけ見せる）
            case '/rank/admin/players': {
                const rows = this.sql.exec(`SELECT p.*, s.data AS sdata, s.updated AS supdated,
                        (SELECT COUNT(*) FROM cmds c WHERE c.player = p.id AND c.done = 0) AS pending
                    FROM players p LEFT JOIN saves s ON s.id = p.id
                    ORDER BY MAX(p.updated, IFNULL(s.updated, 0)) DESC LIMIT 5000`).toArray();
                return this.json({ ok: true, players: rows.map(p => {
                    let d = {};
                    try { d = JSON.parse(p.sdata || '{}'); } catch (e) { d = {}; }
                    return {
                        id: p.id, short: p.id.slice(0, 8), name: p.name, banned: !!p.banned, pending: p.pending,
                        updated: Math.max(p.updated, p.supdated || 0),
                        single: this.rankOf(p, 'single'), team: this.rankOf(p, 'team'),
                        save: p.sdata ? { dc: d.dc, moto: d.moto, items: (d.owned || []).length, chars: d.charCount || 0 } : null
                    };
                }) });
            }
            // 1人分：セーブの写し（入門した力士も）と、まだ届いていない頼み
            case '/rank/admin/player': {
                const p = target();
                if (!p) return this.json({ ok: false, error: 'その人はいません' }, 404);
                const sv = this.sql.exec('SELECT * FROM saves WHERE id = ?', p.id).toArray()[0];
                const parse = (t, d) => { try { return t ? JSON.parse(t) : d; } catch (e) { return d; } };
                const cmds = this.sql.exec('SELECT * FROM cmds WHERE player = ? ORDER BY cid DESC LIMIT 50', p.id).toArray()
                    .map(c => ({ cid: c.cid, op: parse(c.op, {}), created: c.created, done: !!c.done, doneAt: c.doneAt }));
                const transfers = this.sql.exec('SELECT created, used, kind FROM transfers WHERE player = ? ORDER BY created DESC LIMIT 10', p.id).toArray();
                return this.json({ ok: true, save: sv ? parse(sv.data, {}) : null, chars: sv ? parse(sv.chars, []) : [], saved: sv ? sv.updated : null, canRestore: !!(sv && sv.raw), cmds, transfers });
            }
            // 復旧コードを出す（データが消えた人へ。サーバーにある最後のセーブを、引継ぎと同じ形で渡す）
            case '/rank/admin/restore': {
                const p = target();
                if (!p) return this.json({ ok: false, error: 'その人はいません' }, 404);
                const bundle = this.savedBundle(p);
                if (!bundle) return this.json({ ok: false, error: 'この人のセーブはまだ預かっていません（ゲームを新しくしてから開いていない）' }, 404);
                return this.json(this.newTransfer(p.id, JSON.stringify(bundle), 'restore'));
            }
            // 頼む：{ t:'dc'|'moto', add:数（引くならマイナス）} ／ { t:'item', item:'acc_3', on:true（渡す）|false（取り上げる）}
            case '/rank/admin/cmd': {
                const p = target();
                if (!p) return this.json({ ok: false, error: 'その人はいません' }, 404);
                const o = body.op || {};
                let op = null;
                if ((o.t === 'dc' || o.t === 'moto') && Number.isInteger(o.add) && o.add !== 0 && Math.abs(o.add) <= 10000000) op = { t: o.t, add: o.add };
                if (o.t === 'item' && /^[a-z]+_[\w\-]{1,40}$/.test(String(o.item || '')) && typeof o.on === 'boolean') op = { t: 'item', item: o.item, on: o.on, name: String(o.name || '').slice(0, 40) };
                if (!op) return this.json({ ok: false, error: '頼みの形がおかしいです' }, 400);
                this.sql.exec('INSERT INTO cmds (player, op, created) VALUES (?, ?, ?)', p.id, JSON.stringify(op), Date.now());
                return this.json({ ok: true });
            }
            // まだ届いていない頼みをやめる
            case '/rank/admin/cancel': {
                this.sql.exec('DELETE FROM cmds WHERE cid = ? AND done = 0', Number(body.cid) || 0);
                return this.json({ ok: true });
            }
            // 論理削除（アカウント停止）：on で止める・false で戻す。名簿・成績・セーブは残す
            case '/rank/admin/ban': {
                const p = target();
                if (!p) return this.json({ ok: false, error: 'その人はいません' }, 404);
                this.sql.exec('UPDATE players SET banned = ? WHERE id = ?', body.on ? 1 : 0, p.id);
                return this.json({ ok: true });
            }
            // 物理削除：名簿・成績・セーブの写し・頼みを全部消す（その人の端末は、次に開いた時に新しい人として入り直す）
            //   まだ決まっていない公式戦の部屋は、その人の分は無かったことにする
            case '/rank/admin/delete': {
                const p = target();
                if (!p) return this.json({ ok: false, error: 'その人はいません' }, 404);
                this.sql.exec('DELETE FROM players WHERE id = ?', p.id);
                this.sql.exec('DELETE FROM saves WHERE id = ?', p.id);
                this.sql.exec('DELETE FROM cmds WHERE player = ?', p.id);
                this.sql.exec('DELETE FROM transfers WHERE player = ?', p.id);
                this.sql.exec('UPDATE rooms SET done = 2 WHERE done = 0 AND (a = ? OR b = ?)', p.id, p.id);
                return this.json({ ok: true });
            }
        }
        return this.json({ ok: false, error: 'not found' }, 404);
    }

    /** 2人の報告がそろったら、食い違いが無ければレートを動かす */
    settle(roomCode) {
        const room = this.sql.exec('SELECT * FROM rooms WHERE room = ?', roomCode).one();
        if (room.done || !room.ra || !room.rb) return;
        if (room.ra === room.rb) {   // 両方が勝った（負けた）と言っている → 無効
            this.sql.exec('UPDATE rooms SET done = 2 WHERE room = ?', roomCode);
            return;
        }
        this.apply(room, room.ra === 'win' ? room.a : room.b);
    }

    /** 片方しか報告していない部屋は、3分たったらその報告どおりにする（途中で抜けた人の負け） */
    finalizeLoneReports() {
        const old = Date.now() - LONE_REPORT_WAIT_MS;
        const rows = this.sql.exec('SELECT * FROM rooms WHERE done = 0 AND reported IS NOT NULL AND reported < ?', old).toArray();
        for (const room of rows) {
            if (room.ra && room.rb) continue;
            const r = room.ra || room.rb;
            const reporter = room.ra ? room.a : room.b;
            const other = room.ra ? room.b : room.a;
            this.apply(room, r === 'win' ? reporter : other);
        }
    }

    /** イロレーティングで、勝った人を上げ・負けた人を下げる */
    apply(room, winnerId) {
        const loserId = winnerId === room.a ? room.b : room.a;
        const w = this.player(winnerId), l = this.player(loserId);
        if (!w || !l) { this.sql.exec('UPDATE rooms SET done = 2 WHERE room = ?', room.room); return; }
        // 個人戦・団体戦は別々のレート
        const c = this.cols(room.kind);
        const expected = 1 / (1 + Math.pow(10, (l[c.rating] - w[c.rating]) / 400));
        const delta = ELO_K * (1 - expected);
        const now = Date.now();
        this.sql.exec(`UPDATE players SET ${c.rating} = ${c.rating} + ?, ${c.games} = ${c.games} + 1, ${c.wins} = ${c.wins} + 1, updated = ? WHERE id = ?`, delta, now, w.id);
        this.sql.exec(`UPDATE players SET ${c.rating} = ${c.rating} - ?, ${c.games} = ${c.games} + 1, updated = ? WHERE id = ?`, delta, now, l.id);
        this.sql.exec('UPDATE rooms SET done = 1 WHERE room = ?', room.room);
    }
}
