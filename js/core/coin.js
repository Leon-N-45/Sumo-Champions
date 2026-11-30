/**
 * coin.js
 * ドスコイン（DC）：スモチャンの中のお金。
 *
 *   稼ぎ方
 *     対面        … 1取組ごとに 1DC（勝っても負けても。片方でも人が操作している取組だけ。CPUどうしは数えない）
 *     遠隔・友人戦 … 1取組ごとに 2DC（誰でも戦も同じ。1日 100DC まで）
 *     遠隔・公式戦 … 試合（三番勝負・団体戦）の結果で、勝ち 10DC／負け 1DC
 *                   そのシーズンで初めてその番付に上がったら 100DC
 *     ログイン     … 1日1回。続けて来た日数で 10→20→30→40→50→50…（1日でも空くと 10 に戻る）
 *                   日付は端末の時計ではなく、仲介サーバ（無ければこのページのサーバ）の時刻で決める
 *                   （端末の時計を進めても受け取れないように）
 *   使い道
 *     新弟子の枠を増やす（js/room/custom_rikishi.js）… 2枠目 100 → 3枠目 300 → 4枠目 500 → 5枠目 700
 *
 *   残高などは、この端末に保存する（KEY）。
 */
const DosuCoin = {
    KEY: 'sumocham-dosucoin',
    DEV_INFINITE: true,                  // 開発中：はじめから DC 無限（ちゃんこの素も。js/room/gachanko.js）
    LOGIN_TABLE: [10, 20, 30, 40, 50],   // 続けて来た日数ごとの量（6日目からは最後の値）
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
        // 開発中は、はじめから「DC無限」（デバッグルームで切り替えられる。公開する時は DEV_INFINITE を false に）
        if (typeof s.infinite !== 'boolean') s.infinite = this.DEV_INFINITE;   // 新弟子の枠（null：まだ決めていない。CustomRikishi が初めて使う時に決める）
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
    add(n, reason = '') {
        n = Math.floor(n);
        if (!(n > 0)) return 0;
        this.state().balance += n;
        this.save();
        this.popGain(n, reason);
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
        this.add(1, '取組');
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
        this.add(got, '遠隔の取組');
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
        return null;
    },

    /** タイトルに来た時：今日まだ受け取っていなければ、ログインボーナスを渡して知らせる */
    async checkLogin() {
        if (this._checking) return;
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
            s.login.streak = (s.login.day === day - 1) ? (s.login.streak || 0) + 1 : 1;
            s.login.day = day;
            const t = this.LOGIN_TABLE;
            const amount = t[Math.min(s.login.streak, t.length) - 1];
            s.balance += amount;
            this.save();
            this.showLoginBonus(s.login.streak, amount);
        } finally { this._checking = false; }
    },

    // ---------------------------------------------------------------
    // 表示
    // ---------------------------------------------------------------
    /** 残高の表示（タイトルの右上・入門の画面） */
    paint() {
        const b = this.balance();
        const v = b === Infinity ? '∞' : b.toLocaleString('ja-JP');
        document.querySelectorAll('.dc-balance-val').forEach(el => { el.textContent = v; });
    },

    /** 増えた時に、右上へ「+1 DC」を少し出す */
    popGain(n, reason) {
        const el = document.createElement('div');
        el.className = 'dc-gain';
        el.textContent = `+${n} DC${reason ? '　' + reason : ''}`;
        document.body.appendChild(el);
        setTimeout(() => el.remove(), 2200);
    },

    /** ログインボーナスの窓：何日目か・今日の量・この先の量 */
    showLoginBonus(streak, amount) {
        const t = this.LOGIN_TABLE;
        const days = [1, 2, 3, 4, 5].map(d => {
            const on = Math.min(streak, t.length) === d;
            return `<div class="dc-day${on ? ' today' : ''}${d < Math.min(streak, t.length) ? ' done' : ''}"><span class="dc-day-n">${d === t.length ? d + '日目〜' : d + '日目'}</span><span class="dc-day-v">${t[d - 1]}</span></div>`;
        }).join('');
        let pop = document.getElementById('dc-login');
        if (!pop) {
            pop = document.createElement('div');
            pop.id = 'dc-login';
            document.body.appendChild(pop);
            pop.addEventListener('click', () => pop.classList.remove('active'));
        }
        pop.innerHTML = `<div class="dc-login-box">
            <div class="dc-login-title">ログインボーナス</div>
            <div class="dc-login-streak">${streak}日連続</div>
            <div class="dc-days">${days}</div>
            <div class="dc-login-get">+${amount} DC</div>
            <div class="dc-login-note">毎日来ると増えます（1日でも空くと最初から）</div>
            <button class="btn dc-login-ok" type="button">受け取る</button>
        </div>`;
        pop.classList.add('active');
    },

    init() {
        this.state();
        this.paint();
    }
};
window.DosuCoin = DosuCoin;
