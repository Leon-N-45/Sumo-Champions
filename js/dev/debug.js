/**
 * debug.js
 * デバッグルーム（タイトル画面の上の「デバッグルーム」）。
 * 部屋名の登録のリセットなど、試すための機能をまとめて置く。
 * 機能を足す時は ACTIONS に1行足す。
 *   ON／OFF の物   … toggle: true、get：今 ON か、set(on)：切り替えた時（右に切り替えスイッチが出る）
 *   押して動かす物 … confirm：動かす前に聞く文、run：「はい」の時（ボタンを押すと、まず確かめる窓が出る）
 */
const DebugRoom = {
    ACTIONS: [
        { group: '遠隔' },
        { label: '部屋名の登録をリセット', desc: '次に遠隔へ入ると、はじめての案内と部屋名の登録から始まる',
          confirm: '部屋名の登録をリセットします。\nよろしいですか？',
          run: () => DebugRoom.resetRegistration() },
        { label: 'リセットして遠隔のはじめから', desc: '登録をリセットして、そのまま遠隔の案内を流す',
          confirm: '部屋名の登録をリセットして、遠隔の案内を流します。\nよろしいですか？',
          run: () => { DebugRoom.resetRegistration(true); DebugRoom.close(); Online.openExpedition(); } },
        { label: 'プレイヤーIDを作り直す', desc: '新しい人として遠隔に入る（レート・番付もはじめから）',
          confirm: 'プレイヤーIDを作り直します。今のレートや番付には戻れません。\nよろしいですか？', danger: true,
          run: () => DebugRoom.newPlayerId() },

        { group: '身支度' },
        { label: '身支度を全部外す', desc: 'すべての力士の装飾・まわし・スキンを外す',
          confirm: 'すべての力士の身支度を外します。\nよろしいですか？',
          run: () => DebugRoom.dressing('clear') },
        { label: '所持品を全部持っている', desc: '装飾・まわし・化粧まわし・特殊スキンを全部持っている状態にする',
          confirm: '所持品を全部持っている状態にします。\nよろしいですか？',
          run: () => DebugRoom.dressing('all') },
        { label: '所持品を全部なくす', desc: 'ガチャ・報酬を試す時用。紫のまわしだけ残る',
          confirm: '所持品を全部なくします（紫のまわしだけ残ります）。\nよろしいですか？', danger: true,
          run: () => DebugRoom.dressing('none') },

        { group: 'ドスコイン' },
        { label: 'DC無限', desc: 'ドスコインが減らなくなる（ガチャんこ・新弟子の枠を試す時用）', toggle: true,
          get: () => typeof DosuCoin !== 'undefined' && !!DosuCoin.state().infinite,
          set: on => DebugRoom.coinInfinite(on) },
        { label: '素無限', desc: 'ちゃんこの素が減らなくなる（ガチャんこの交換所を試す時用）', toggle: true,
          get: () => typeof Gachanko !== 'undefined' && !!Gachanko.state().infinite,
          set: on => DebugRoom.motoInfinite(on) },
        { label: 'ログインボーナスをもう一度', desc: '今日のログインボーナスを受け取っていないことにして、もう一度出す',
          confirm: '今日のログインボーナスをもう一度出します。\nよろしいですか？',
          run: () => DebugRoom.loginAgain() },

        { label: '次の日に来たことにする', desc: '星取表を1日進めて、次の日のログインボーナスを出す（勝ち越し・全勝を試す時用）',
          confirm: '次の日に来たことにして、ログインボーナスを出します。\nよろしいですか？',
          run: () => DebugRoom.nextDay() },
        { label: '1日休んで次の日に来る', desc: '1日来なかったことにして（■）、その次の日のログインボーナスを出す',
          confirm: '1日休んだことにして、次の日のログインボーナスを出します。\nよろしいですか？',
          run: () => DebugRoom.nextDay(1) },

        { group: '表示・データ' },
        { label: 'スマホの操作ボタン', desc: 'パソコンでも、指で触る画面と同じ表示にする（このタブだけ）', toggle: true,
          get: () => document.body.classList.contains('touch-mode'),
          set: on => { if (on !== document.body.classList.contains('touch-mode')) DebugRoom.toggleTouch(); } },
        { label: 'スプシから読み込む', desc: '手元のデータの代わりに、今のスプシで起動し直す（このタブだけ。切り替えると起動し直す）', toggle: true,
          get: () => { try { return sessionStorage.getItem('sumocham-live-data') === '1'; } catch (e) { return false; } },
          set: on => DebugRoom.liveData(on) },
        { label: '利用規約をもう一度出す', desc: '利用規約に同意していないことにして起動し直す',
          confirm: '利用規約に同意していないことにして、起動し直します。\nよろしいですか？',
          run: () => DebugRoom.termsAgain() },
        { label: 'お手紙を届いたばかりに戻す', desc: 'すべてのお手紙を、読んでいない・受け取っていない状態に戻す',
          confirm: 'すべてのお手紙を、読んでいない・受け取っていない状態に戻します。\nよろしいですか？',
          run: () => DebugRoom.mailAgain() },
        { label: 'はじめて起動した状態にする', desc: 'セーブデータを全部消して起動し直す（利用規約・お手紙・ログインボーナス・部屋名・新弟子・身支度・設定など全部）',
          confirm: 'この端末のスモチャンのセーブデータを全部消して、はじめて起動した状態にします。\n元には戻せません。よろしいですか？', danger: true,
          run: () => DebugRoom.clearAll() }
    ],


    open() {
        let el = document.getElementById('debug-room');
        if (!el) el = this.build();
        this.paintSwitches();
        this.paintInfo();
        el.classList.add('active');
    },

    close() { document.getElementById('debug-room')?.classList.remove('active'); },

    build() {
        const el = document.createElement('div');
        el.id = 'debug-room';
        el.className = 'debug-room';
        el.innerHTML = '<div class="debug-box"><div class="debug-head"><div class="debug-title">デバッグルーム</div>'
            + '<button class="debug-close">閉じる</button></div><div class="debug-info"></div><div class="debug-list"></div></div>';
        const list = el.querySelector('.debug-list');
        this._switches = [];
        this.ACTIONS.forEach(a => {
            if (a.group) { const g = document.createElement('div'); g.className = 'debug-group'; g.textContent = a.group; list.appendChild(g); return; }
            const row = document.createElement('div');
            if (a.toggle) {
                // ON／OFF：名前と説明の右に切り替えスイッチ（押すとすぐ切り替わる）
                row.className = 'debug-row debug-row-toggle';
                row.innerHTML = '<div class="debug-name"></div><div class="debug-desc"></div>'
                    + '<button class="debug-switch" role="switch"><span class="debug-switch-knob"></span><span class="debug-switch-text"></span></button>';
                row.querySelector('.debug-name').textContent = a.label;
                row.querySelector('.debug-desc').textContent = a.desc;
                const sw = row.querySelector('.debug-switch');
                sw.setAttribute('aria-label', a.label);
                sw.addEventListener('click', () => {
                    a.set(!a.get());
                    this.paintSwitches();
                    this.paintInfo();
                });
                this._switches.push({ a, sw });
            } else {
                // 押して動かす：押すと、動かす前に確かめる窓が出る
                row.className = 'debug-row';
                row.innerHTML = `<div class="debug-name"></div><div class="debug-desc"></div><button class="debug-btn${a.danger ? ' danger' : ''}">${a.danger ? '削除' : '実行'}</button>`;
                row.querySelector('.debug-name').textContent = a.label;
                row.querySelector('.debug-desc').textContent = a.desc;
                row.querySelector('button').setAttribute('aria-label', a.label);
                row.querySelector('button').addEventListener('click', async () => {
                    if (!(await this.ask(a.confirm || `「${a.label}」を実行します。\nよろしいですか？`))) return;
                    a.run();
                    this.paintSwitches();
                    this.paintInfo();
                });
            }
            list.appendChild(row);
        });
        el.querySelector('.debug-close').addEventListener('click', () => this.close());
        el.addEventListener('click', e => { if (e.target === el) this.close(); });
        document.body.appendChild(el);
        return el;
    },

    /** 切り替えスイッチを今の状態に */
    paintSwitches() {
        (this._switches || []).forEach(({ a, sw }) => {
            const on = !!a.get();
            sw.classList.toggle('on', on);
            sw.setAttribute('aria-checked', on ? 'true' : 'false');
            sw.querySelector('.debug-switch-text').textContent = on ? 'ON' : 'OFF';
        });
    },

    ask(text) {
        if (typeof Online !== 'undefined' && Online.ask) return Online.ask(text, 'はい', 'いいえ');
        return Promise.resolve(window.confirm(text));
    },

    toast(text) { if (typeof settings !== 'undefined' && settings.showToast) settings.showToast(text); },

    /** 今の状態（版・部屋名・データの読み方など） */
    paintInfo() {
        const box = document.querySelector('#debug-room .debug-info');
        if (!box) return;
        let p = null;
        try { p = JSON.parse(localStorage.getItem('sumochamp_player') || 'null'); } catch (e) { p = null; }
        const touch = document.body.classList.contains('touch-mode');
        const live = sessionStorage.getItem('sumocham-live-data') === '1';
        const rows = [
            ['遠隔の版', typeof Online !== 'undefined' ? Online.NET_VERSION : '-'],
            ['ドスコイン', typeof DosuCoin !== 'undefined' ? (DosuCoin.state().infinite ? '∞（DC無限）' : DosuCoin.state().balance + ' DC') : '-'],
            ['ちゃんこの素', typeof Gachanko !== 'undefined' ? (Gachanko.state().infinite ? '∞（素無限）' : Gachanko.state().moto + ' 個') : '-'],
            ['部屋名', p && p.registered ? `${p.name}部屋（登録済み）` : '未登録'],
            ['プレイヤーID', p && p.id ? p.id.slice(0, 8) + '…' : 'まだ無い'],
            ['データ', live ? 'スプシから（このタブだけ）' : (typeof OFFLINE_MODE !== 'undefined' && OFFLINE_MODE ? '手元のデータ（data_local.js）' : 'スプシから')],
            ['表示', touch ? '指で触る画面' : 'マウス・キーボード']
        ];
        box.innerHTML = rows.map(([k, v]) => `<div><span>${k}</span><b></b></div>`).join('');
        box.querySelectorAll('b').forEach((b, i) => { b.textContent = rows[i][1]; });
    },

    // ---------------------------------------------------------------
    // それぞれの機能
    // ---------------------------------------------------------------
    resetRegistration(silent = false) {
        const key = (typeof Online !== 'undefined' && Online.PLAYER_KEY) || 'sumochamp_player';
        let p = null;
        try { p = JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { p = null; }
        if (p) { p.registered = false; p.name = ''; localStorage.setItem(key, JSON.stringify(p)); }
        if (typeof Online !== 'undefined' && Online.player) { Online.player.registered = false; Online.player.name = ''; }
        if (!silent) this.toast('部屋名の登録をリセットしました');
    },

    newPlayerId() {
        localStorage.removeItem((typeof Online !== 'undefined' && Online.PLAYER_KEY) || 'sumochamp_player');
        if (typeof Online !== 'undefined') { Online.player = null; Online.profile = null; }
        this.toast('プレイヤーIDを消しました。次に遠隔へ入ると新しく作られます');
    },

    dressing(mode) {
        if (typeof Dressing === 'undefined') return;
        const st = Dressing.state();
        if (mode === 'clear') { st.equip = {}; this.toast('身支度を全部外しました'); }
        if (mode === 'all') {
            st.owned = [...Dressing.ACCESSORIES, ...Dressing.MAWASHI, ...Dressing.KESHO].map(i => i.id)
                .concat(RIKISHI_DATA.filter(c => Dressing.hasSkin(c)).map(c => Dressing.skinId(c.id)));
            this.toast('所持品を全部持っている状態にしました');
        }
        if (mode === 'none') { st.owned = []; this.toast('所持品を全部なくしました'); }
        Dressing.save();
        if (typeof game !== 'undefined' && game.ui && game.ui.renderCharGrid) game.ui.renderCharGrid();
    },

    coinInfinite(on) {
        if (typeof DosuCoin === 'undefined') return;
        const s = DosuCoin.state();
        s.infinite = on === undefined ? !s.infinite : !!on;
        // 公開しているゲーム（localhost 以外）では無限にしない（js/core/coin.js の DEV_INFINITE）
        if (s.infinite && !DosuCoin.DEV_INFINITE) { s.infinite = false; this.toast('公開しているゲームでは DC無限 は使えません'); this.paintSwitches(); return; }
        DosuCoin.save();
        this.toast(s.infinite ? 'DC無限：ON（使っても減らない）' : 'DC無限：OFF');
        this.paintInfo();
    },

    motoInfinite(on) {
        if (typeof Gachanko === 'undefined') return;
        const s = Gachanko.state();
        s.infinite = on === undefined ? !s.infinite : !!on;
        if (s.infinite && !(typeof DosuCoin !== 'undefined' && DosuCoin.DEV_INFINITE)) { s.infinite = false; this.toast('公開しているゲームでは 素無限 は使えません'); this.paintSwitches(); return; }
        Gachanko.save();
        Gachanko.refresh && Gachanko._built && Gachanko.refresh();
        this.toast(s.infinite ? '素無限：ON（交換しても減らない）' : '素無限：OFF');
        this.paintInfo();
        if (typeof AppHeader !== 'undefined') AppHeader.refresh();   // 上の帯の数も
    },

    loginAgain() {
        if (typeof DosuCoin === 'undefined') return;
        const s = DosuCoin.state();
        // 今日の白星を消して、もう一度押す（勝ち越し・全勝のボーナスも、今日もらった分はもう一度）
        if (Number.isFinite(s.login.day)) {
            const b = s.basho;
            if (b && b.marks) {
                const idx = s.login.day - b.start;
                if (b.marks[idx] === 'o') {
                    delete b.marks[idx];
                    if (Number.isFinite(s.login.total) && s.login.total > 0) s.login.total -= 1;
                    const wins = Object.values(b.marks).filter(m => m === 'o').length;
                    if (wins < DosuCoin.HOSHI.KACHIKOSHI.wins) b.kachikoshi = false;
                    if (wins < DosuCoin.HOSHI.DAYS) b.zensho = false;
                }
            }
            s.login.day -= 1;
        }
        DosuCoin.save();
        this.close();
        DosuCoin.checkLogin(true);   // 部屋名を登録していなくても出す
    },

    /** 次の日にする：星取表の場所の始まりと、最後に来た日を1日前へずらす（次に来た時に、次の日の白星になる） */
    nextDay(skip = 0) {
        if (typeof DosuCoin === 'undefined') return;
        const s = DosuCoin.state();
        const n = 1 + skip;   // skip：来なかったことにする日数（休み）
        if (s.basho && Number.isFinite(s.basho.start)) s.basho.start -= n;
        if (Number.isFinite(s.login.day)) s.login.day -= n;
        s.login.lastNow = 0;
        DosuCoin.save();
        this.close();
        DosuCoin.checkLogin(true);
    },

    toggleTouch() {
        if (typeof TouchPad === 'undefined') return;
        if (!document.getElementById('touch-pad')) {
            document.body.classList.add('touch-mode');
            TouchPad.build(); TouchPad.watch();
        } else {
            document.body.classList.toggle('touch-mode');
        }
        if (typeof game !== 'undefined' && game.ui && game.ui.resize) game.ui.resize();
        try { sessionStorage.setItem('sumocham-touch', document.body.classList.contains('touch-mode') ? '1' : '0'); } catch (e) { /* 使えなくても無視 */ }
        this.toast(document.body.classList.contains('touch-mode') ? 'スマホの操作ボタンを出します' : 'スマホの操作ボタンを消しました');
    },

    liveData(on = true) {
        try {
            if (on) sessionStorage.setItem('sumocham-live-data', '1');
            else sessionStorage.removeItem('sumocham-live-data');
        } catch (e) { /* 使えなくても無視 */ }
        location.reload();
    },

    termsAgain() {
        try { localStorage.removeItem(Terms.KEY); } catch (e) { /* 使えなくても無視 */ }
        location.reload();
    },

    mailAgain() {
        Mail._s = { read: [], claimed: [] };
        Mail.save();
        Mail.paintBadge();
        Mail.render();
    },

    clearAll() {
        // スモチャンのセーブは名前が sumo で始まる（sumochamp_player・sumo_cham_settings_v2 など）
        Object.keys(localStorage).filter(k => /^sumo/i.test(k)).forEach(k => localStorage.removeItem(k));
        try { sessionStorage.clear(); } catch (e) { /* 使えなくても無視 */ }
        location.reload();
    }
};
window.DebugRoom = DebugRoom;

// ---------------------------------------------------------------
// 「デバッグルーム」のボタンは、キーボードで hino と打つたびに 出す／隠す が切り替わる（このタブを閉じるまで覚えておく）。
// はじめは、手元（localhost）では出し、公開しているゲームでは隠しておく
// ---------------------------------------------------------------
(() => {
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
    const SKEY = 'sumocham-debug-shown';
    let saved = null;
    try { saved = sessionStorage.getItem(SKEY); } catch (e) { /* 使えなければ、はじめの状態 */ }
    const shown = saved === '1' ? true : saved === '0' ? false : local;
    document.body.classList.toggle('debug-hidden', !shown);
    const WORD = 'hino';
    let typed = '';
    window.addEventListener('keydown', e => {
        if (e.ctrlKey || e.altKey || e.metaKey || !e.key || e.key.length !== 1) return;
        typed = (typed + e.key.toLowerCase()).slice(-WORD.length);
        if (typed !== WORD) return;
        typed = '';
        const hide = !document.body.classList.contains('debug-hidden');
        document.body.classList.toggle('debug-hidden', hide);
        try { sessionStorage.setItem(SKEY, hide ? '0' : '1'); } catch (e2) { /* 使えなくても今は切り替える */ }
        if (typeof settings !== 'undefined' && settings.showToast) settings.showToast(hide ? 'デバッグルームを隠しました' : 'デバッグルームを表示しました');
    });
})();
