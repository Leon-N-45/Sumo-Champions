/**
 * coin.js
 * ドスコイン（DC）：スモチャンの中のお金。
 *
 *   稼ぎ方
 *     対面        … 1取組ごとに 1DC（勝っても負けても。片方でも人が操作している取組だけ。CPUどうしは数えない）
 *     遠隔・友人戦 … 1取組ごとに 2DC（誰でも戦も同じ。1日 100DC まで）
 *     遠隔・公式戦 … 試合（三番勝負・団体戦）の結果で、勝ち 10DC／負け 1DC
 *                   そのシーズンで初めてその番付に上がったら 100DC
 *     ログイン     … 1日1回。星取表（15日で1場所）に白星を押し、来た日ごとに HOSHI.DAILY。
 *                   8勝で勝ち越しボーナス、15日すべて来ると全勝優勝ボーナス。来なかった日は「■」（休み）
 *                   日付は端末の時計ではなく、仲介サーバ（無ければこのページのサーバ）の時刻で決める
 *                   （端末の時計を進めても受け取れないように）
 *   使い道
 *     新弟子の枠を増やす（js/room/custom_rikishi.js）… 2枠目 100 → 3枠目 300 → 4枠目 500 → 5枠目 700
 *
 *   残高などは、この端末に保存する（KEY）。
 */
const DosuCoin = {
    KEY: 'sumocham-dosucoin',
    // 手元で試す時（localhost）だけ、はじめから DC 無限（ちゃんこの素も。js/room/gachanko.js）。
    // 公開しているゲーム（localhost 以外）では、デバッグルームで切り替えても必ず無限にならない
    DEV_INFINITE: ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname),
    // ログインボーナスの星取表（15日で1場所）
    HOSHI: {
        DAYS: 15,
        DAILY: 20,                                        // 来た日ごとの DC
        KACHIKOSHI: { wins: 8, dc: 100, moto: 10 },       // 勝ち越し（8勝目）
        ZENSHO: { dc: 200, moto: 20 }                      // 全勝優勝（15日すべて来た）
    },
    FRIEND_DAILY_CAP: 100,               // 友人戦・誰でも戦で1日に稼げる上限
    OFFICIAL_WIN: 10, OFFICIAL_LOSE: 1,
    RANK_UP_BONUS: 100,
    DAY_MS: 24 * 60 * 60 * 1000,
    JST_MS: 9 * 60 * 60 * 1000,          // 日付の切り替わりは日本時間の0時

    _s: null,
    state() {
        if (this._s) return this._s;
        let s = null;
        try { s = JSON.parse(localStorage.getItem(this.KEY) || 'null'); } catch (e) { s = null; }
        if (!s || typeof s !== 'object') s = {};
        if (!Number.isFinite(s.balance)) s.balance = 0;
        if (!s.login || typeof s.login !== 'object') s.login = { day: null, streak: 0, lastNow: 0 };
        if (!s.daily || typeof s.daily !== 'object') s.daily = { day: null, friend: 0 };
        if (!s.ranks || typeof s.ranks !== 'object') s.ranks = {};
        if (!Number.isFinite(s.slots)) s.slots = null;
        // 手元では、はじめから「DC無限」（デバッグルームで切り替えられる）。公開しているゲームでは必ず OFF
        if (!this.DEV_INFINITE) s.infinite = false;
        else if (typeof s.infinite !== 'boolean') s.infinite = true;   // 新弟子の枠（null：まだ決めていない。CustomRikishi が初めて使う時に決める）
        this._s = s;
        return s;
    },
    save() {
        try { localStorage.setItem(this.KEY, JSON.stringify(this.state())); } catch (e) { /* 保存できなくても遊べる */ }
        this.paint();
    },

    /** 残高。デバッグルームの「DC無限」の間は、いくらでも使える */
    balance() { return this.state().infinite ? Infinity : this.state().balance; },

    /** 増やす。reason は画面に出す理由（「取組」など） */
    add(n, reason = '', quiet = false) {
        n = Math.floor(n);
        if (!(n > 0)) return 0;
        this.state().balance += n;
        this.save();
        if (!quiet) this.popGain(n, reason);   // quiet：取組ごとの分は出さず、試合のリザルトでまとめて出す
        return n;
    },

    /** 使う。足りなければ使わずに false */
    spend(n) {
        const s = this.state();
        if (!(n > 0)) return false;
        if (s.infinite) return true;   // デバッグルームの「DC無限」
        if (s.balance < n) return false;
        s.balance -= n;
        this.save();
        return true;
    },

    // ---------------------------------------------------------------
    // 稼ぐ
    // ---------------------------------------------------------------
    /** 取組が1つ終わった時（game.endRound から）。対面と遠隔の友人戦・誰でも戦 */
    onBoutEnd(game) {
        if (!game || game.sandbox) return;
        const online = typeof Online !== 'undefined' && Online.active && Online.connected;
        if (online) {
            if (Online.official) return;   // 公式戦は試合の結果で数える（onOfficialResult）
            this.addFriend(2);
            return;
        }
        // 対面：CPUどうしの取組は数えない
        if (game.p1 && game.p2 && game.p1.isCPU && game.p2.isCPU) return;
        this.add(1, '取組', true);
    },

    /** 友人戦・誰でも戦：1日の上限まで */
    addFriend(n) {
        const s = this.state();
        const day = this.localDay();
        if (s.daily.day !== day) { s.daily.day = day; s.daily.friend = 0; }
        const room = Math.max(0, this.FRIEND_DAILY_CAP - s.daily.friend);
        const got = Math.min(n, room);
        if (got <= 0) return;
        s.daily.friend += got;
        this.add(got, '遠隔の取組', true);
    },

    /** 公式戦の試合の結果（Online.reportResult から1試合1回） */
    onOfficialResult(result) {
        if (result === 'win') this.add(this.OFFICIAL_WIN, '公式戦の勝ち');
        else if (result === 'lose') this.add(this.OFFICIAL_LOSE, '公式戦');
    },

    /** 公式戦で番付が上がった時：そのシーズンで初めて上がった番付なら 100DC */
    onRankUp(season, rank) {
        if (!season || !rank) return;
        const s = this.state();
        const got = s.ranks[season] || (s.ranks[season] = []);
        if (got.includes(rank)) return;
        got.push(rank);
        this.save();
        this.add(this.RANK_UP_BONUS, `${rank}に初昇進`);
    },

    // ---------------------------------------------------------------
    // ログインボーナス
    // ---------------------------------------------------------------
    /** 端末の時計での日付（友人戦の1日の上限に使う。ずらしても稼げるのは上限の分だけ） */
    localDay() { return Math.floor((Date.now() + this.JST_MS) / this.DAY_MS); },

    /**
     * 信用できる今の時刻（ミリ秒）。端末の時計は使わない。
     *   1. 仲介サーバの /time
     *   2. このページのサーバの時刻（応答の Date。https の時だけ）
     * どちらも取れなければ null（その時はログインボーナスを後回しにする）
     */
    async trustedNow() {
        try {
            if (typeof ONLINE_SIGNAL_URL !== 'undefined') {
                const res = await fetch(ONLINE_SIGNAL_URL + '/time', { cache: 'no-store' });
                if (res.ok) {
                    const j = await res.json();
                    if (Number.isFinite(j.now)) return j.now;
                }
            }
        } catch (e) { /* 次を試す */ }
        try {
            if (location.protocol === 'https:') {
                const res = await fetch(location.href.split('#')[0], { method: 'HEAD', cache: 'no-store' });
                const d = Date.parse(res.headers.get('Date') || '');
                if (Number.isFinite(d)) return d;
            }
        } catch (e) { /* 取れない */ }
        // 手元で試す時（localhost）だけは、端末の時計でよい（仲介サーバに断られ、http なのでページの時刻も取れないため）
        if (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) return Date.now();
        return null;
    },

    /**
     * タイトルに来た時：今日まだ受け取っていなければ、ログインボーナスを渡して知らせる。
     * 部屋名を登録するまでは渡さない（はじめは 遠隔へ行く → 部屋名を登録 → その場でログインボーナス。
     * 2日目からは起動してタイトルに来た時）。登録した直後は js/online/online.js の playIntro から呼ぶ
     */
    async checkLogin(force = false) {
        if (this._checking) return;
        // force：デバッグルームの「ログインボーナスをもう一度」。部屋名を登録していなくても出す
        if (!force) {
            try {
                const p = typeof Online !== 'undefined' ? Online.loadPlayer() : null;
                if (!p || !p.registered) return;
            } catch (e) { return; }
        }
        this._checking = true;
        try {
            const now = await this.trustedNow();
            if (now === null) return;
            const s = this.state();
            // 前に見た時刻より前に戻っていたらおかしいので受け取らない
            if (s.login.lastNow && now < s.login.lastNow - 10 * 60 * 1000) return;
            s.login.lastNow = Math.max(s.login.lastNow || 0, now);
            const day = Math.floor((now + this.JST_MS) / this.DAY_MS);
            if (s.login.day === day) { this.save(); return; }
            s.login.day = day;
            // 星取表：15日で1場所。場所が終わっていたら（または初めてなら）今日から新しい場所
            const H = this.HOSHI;
            if (!s.basho || !Number.isFinite(s.basho.start) || day >= s.basho.start + H.DAYS || day < s.basho.start) {
                s.basho = { start: day, marks: {}, kachikoshi: false, zensho: false };
            }
            const b = s.basho, idx = day - b.start;
            if (b.marks[idx] === 'o') { this.save(); return; }
            // 累計で何日来たか（前の版から続けている人は、今の場所の白星の数から数え始める）
            if (!Number.isFinite(s.login.total)) s.login.total = Object.values(b.marks).filter(m => m === 'o').length;
            s.login.total += 1;
            b.marks[idx] = 'o';
            const wins = Object.values(b.marks).filter(m => m === 'o').length;
            const got = { dc: H.DAILY, moto: 0, kachikoshi: false, zensho: false };
            // 勝ち越し（8勝目）
            if (wins >= H.KACHIKOSHI.wins && !b.kachikoshi) {
                b.kachikoshi = true; got.kachikoshi = true;
                got.dc += H.KACHIKOSHI.dc; got.moto += H.KACHIKOSHI.moto;
            }
            // 全勝優勝（15日すべて来た）
            if (wins >= H.DAYS && !b.zensho) {
                b.zensho = true; got.zensho = true;
                got.dc += H.ZENSHO.dc; got.moto += H.ZENSHO.moto;
            }
            s.balance += got.dc;
            this.save();
            if (got.moto && typeof Gachanko !== 'undefined') { Gachanko.state().moto += got.moto; Gachanko.save(); }
            if (typeof AppHeader !== 'undefined') AppHeader.refresh();
            this.showLoginBonus(b, idx, got);
        } finally { this._checking = false; }
    },

    // ---------------------------------------------------------------
    // 表示
    // ---------------------------------------------------------------
    /** 残高の表示（タイトルの右上・入門の画面） */
    paint() {
        const b = this.balance();
        const v = b === Infinity ? '∞' : b.toLocaleString('ja-JP');
        // 上の帯の数字は回す（js/ui/header.js の NumRoll）。ほかはそのまま
        document.querySelectorAll('.dc-balance-val').forEach(el => {
            if (typeof NumRoll !== 'undefined' && el.closest('.ah-chip')) NumRoll.set(el, b, x => x === Infinity ? '∞' : x.toLocaleString('ja-JP'));
            else el.textContent = v;
        });
    },

    /** 増えた時に、右上へ「+1 DC」を少し出す */
    popGain(n, reason) {
        const el = document.createElement('div');
        el.className = 'dc-gain';
        el.innerHTML = `+${n}<span class="dc-mark" aria-label="DC"></span>${reason ? '　' + String(reason).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])) : ''}`;
        document.body.appendChild(el);
        setTimeout(() => el.remove(), 2200);
    },

    /** 場所の日の呼び名（初日・中日・千秋楽。ほかは漢数字） */
    DAY_NAMES: ['初日', '二日目', '三日目', '四日目', '五日目', '六日目', '七日目', '中日', '九日目', '十日目', '十一日目', '十二日目', '十三日目', '十四日目', '千秋楽'],

    /** ログインボーナスの窓：星取表（今日の白星を押す）・もらった物 */
    showLoginBonus(b, today, got) {
        const H = this.HOSHI;
        // 来なかった日（今日より前で印の無い日）は「■」（休み）
        const cells = Array.from({ length: H.DAYS }, (_, i) => {
            const m = b.marks[i] === 'o' ? 'o' : (i < today ? 'x' : '');
            const mark = m === 'o' ? '<span class="hs-mark hs-win"></span>' : m === 'x' ? '<span class="hs-mark hs-rest"></span>' : '<span class="hs-mark"></span>';
            const name = this.DAY_NAMES[i].replace('日目', '日');   // 二日・三日…（初日・中日・千秋楽はそのまま）
            return `<div class="hs-day${i === today ? ' today' : ''}"><span class="hs-name">${name}</span>${mark}</div>`;
        }).join('');
        const wins = Object.values(b.marks).filter(m => m === 'o').length;
        const rests = Array.from({ length: today }, (_, i) => b.marks[i] === 'o' ? 0 : 1).reduce((a, c) => a + c, 0);
        const lines = [];
        if (got.zensho) lines.push(`<div class="hs-prize zensho"><b>全勝優勝！</b>+${H.ZENSHO.dc}DC・ちゃんこの素 ${H.ZENSHO.moto}</div>`);
        if (got.kachikoshi) lines.push(`<div class="hs-prize"><b>勝ち越し！</b>+${H.KACHIKOSHI.dc}DC・ちゃんこの素 ${H.KACHIKOSHI.moto}</div>`);
        let pop = document.getElementById('dc-login');
        if (!pop) {
            pop = document.createElement('div');
            pop.id = 'dc-login';
            document.body.appendChild(pop);
        }
        const total = this.state().login.total || 1;
        pop.innerHTML = `<div class="dc-login-box hs-box">
            <div class="hs-total">累計：${total}日目</div>
            <div class="dc-login-title">ログインボーナス</div>
            <div class="hs-record">${wins}勝${rests ? ` ${rests}休` : ''}</div>
            <div class="hs-table">${cells}</div>
            <div class="dc-login-get">+${got.dc}<span class="dc-mark" aria-label="DC"></span></div>
            ${lines.join('')}
            <div class="hs-hint">ヒント：勝ち越し(8勝)を決めたり、全勝で終えることができたりすると大量のボーナスがもらえます！</div>
            <button class="btn dc-login-ok" type="button">受け取る</button>
        </div>`;
        // 閉じるのは「受け取る」だけ（窓の外や中を押しても閉じない）
        pop.querySelector('.dc-login-ok').onclick = () => pop.classList.remove('active');
        pop.classList.add('active');
    },

    init() {
        this.state();
        this.paint();
    }
};
window.DosuCoin = DosuCoin;
