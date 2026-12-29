/**
 * navigation.js
 * 方向キー＋決定ボタンによる画面操作を担当する。
 *
 * 【なぜ必要か】
 * タイトル画面はクリック、力士選択はマウスのドラッグでしか操作できず、
 * コントローラだけではゲームを始めることができなかった。
 * コントローラだけで遊ぶ人もいるため、
 * 選択から開始まで一通りをコントローラで行えるようにする。
 *
 * 【設計】
 * キーボードもゲームパッドも、いったん「上下左右・決定」という
 * 抽象的な操作へ変換してから画面へ渡す。
 * こうすることで、キーボードとコントローラのどちらでも同じように動く。
 */
const MenuNav = {
    // 決定・取消に使うキー（設定画面のキーコンフィグとは別枠）。
    // P1は移動キー(WASD)の近くに、P2はEnter/Backspaceに合わせている。
    confirmKeys: {
        p1: ['KeyE'],
        p2: ['Enter', 'NumpadEnter']
    },
    cancelKeys: {
        p1: ['KeyR'],
        p2: ['Backspace']
    },
    // キーボードのスタート（力士選択で取組開始。コントローラの START に当たる）。操作に割り当てているキーは避けて、先の物から使う
    startKeys: ['Space', 'KeyP', 'KeyT'],

    // 力士選択グリッドのマスの数（config.js の CHAR_GRID）。列の数は画面ごとに CSS で違うので gridColCount() で読む
    gridSize: CHAR_GRID.SIZE,

    cursor: { p1: 0, p2: CHAR_GRID.COLS - 1 },   // 力士選択グリッド上の位置（1Pは左上、2Pは右上から）
    focus: 0,                   // ボタンが並ぶ画面での選択位置
    _navScreen: null,           // 選択位置を合わせ終えた画面
    _navChangedAt: 0,           // 画面が替わった時刻
    CONFIRM_GUARD_MS: 350,      // 画面が替わってから、この間は決定を受け付けない（連打の押し過ぎ防止）

    // ---------------------------------------------------------------
    // 画面の判定
    // ---------------------------------------------------------------
    isActive(id) {
        const el = document.getElementById(id);
        return !!(el && el.classList.contains('active'));
    },

    // ---------------------------------------------------------------
    // ボタンが並ぶ画面・ポップアップ（共通の仕組み）
    //   上下左右で見えているボタンの間を動き、決定で押す。取消は cancel（閉じる・戻る）。
    //   選ぶ箱（select）は左右で値を変え、スライダーは左右で動かし、チェックは決定で入れ切りする。
    //   上にあるもの（ポップアップ）ほど前に並べる
    // ---------------------------------------------------------------
    // 設定の窓より手前に出る物（先にここを見る）
    OVER_LAYERS: ['netAsk', 'terms', 'dcLogin', 'cloudDialog', 'keyconfig'],
    /** 長い文の欄を上下で送る。まだ動く間は true */
    scrollBox(sel, action) {
        const el = document.querySelector(sel);
        if (!el || (action !== 'up' && action !== 'down')) return false;
        const y = el.scrollTop;
        el.scrollTop += (action === 'down' ? 1 : -1) * el.clientHeight * 0.6;
        return Math.abs(el.scrollTop - y) > 1;
    },
    LAYERS: [
        // 操作設定（js/ui/keyconfig.js）
        { name: 'keyconfig', root: '#keyconfig-modal', items: '.kc-mode, .kc-edit, .kc-preset, button.kc-bind, .kc-close', focus: '.kc-mode.on, .kc-preset.on',
          handle: a => KeyConfig.navHandle(a),
          painted: el => { if (el) KeyConfig._navKey = KeyConfig.navKey(el); },
          cancel: () => KeyConfig.back() },
        // 利用規約：上下で読み進め、下まで読むと「同意する」を選べる
        { name: 'terms', root: '#terms-box', items: '.terms-btns button', handle: a => MenuNav.scrollBox('#terms-box .terms-body', a), cancel: null },
        // ログインボーナス
        { name: 'dcLogin', root: '#dc-login', items: '.dc-login-ok', cancel: null },
        // データの引継ぎ
        { name: 'cloudDialog', root: '#cloud-dialog', items: 'input, button', cancel: () => document.querySelector('#cloud-dialog .cs-close')?.click() },
        // デバッグルーム：取消・Esc で閉じる
        { name: 'debugRoom', root: '#debug-room', items: 'button', esc: true, cancel: () => DebugRoom.close() },
        // 稽古の図・あっぱれ！の窓（js/room/keiko.js）。取消は一番後ろのボタン（一覧へ・閉じる）
        { name: 'keikoPop', root: '#keiko-pop', items: 'button', esc: true, focus: '.kk-pop-btn.main', handle: a => MenuNav.scrollBox('#keiko-pop .kk-pop-box', a),
          cancel: () => { const b = [...document.querySelectorAll('#keiko-pop .kk-pop-btn')].pop(); if (b) b.click(); } },
        // 稽古の説明の暗転：押すと進むのは keiko.js が見る。ほかの操作は下の画面へ通さない
        { name: 'keikoSay', root: '#keiko-say', items: 'button', handle: () => true },
        { name: 'banzukeBox', root: '#banzuke-box', items: 'button', esc: true, handle: a => MenuNav.scrollBox('#banzuke-box .banzuke-body', a), cancel: () => BanzukeList.close() },
        { name: 'mailBox', root: '#mail-box', items: 'button:not(:disabled), .mail-detail.long', focus: '.mail-item.active', esc: true, handle: a => Mail.navHandle(a), cancel: () => Mail.close() },
        // 遠隔のはじめての案内：決定・取消で次の文へ。ほかの操作は下の画面へ通さない。部屋名を入れる所では、取消か「戻る」（窓の外にある）でメニューへ
        { name: 'netIntro', root: '#net-intro', items: '.net-intro-form.show input, .net-intro-form.show button',
          more: () => document.querySelector('#net-intro .net-intro-form.show') ? '#expedition-screen .net-back' : null,
          handle: (action) => {
              // 入力の間はふつうの操作（入力欄・登録ボタン）。文の間は決定・取消で次の文へ、ほかは下の画面へ通さない
              if (document.querySelector('#net-intro .net-intro-form.show')) return false;
              if ((action === 'confirm' || action === 'cancel') && Online.introSkip) Online.introSkip();
              return true;
          },
          // 文を送っていた取消の連打で、そのまま戻ってしまわないように、少しだけ待つ
          cancel: () => { if (performance.now() - (Online.introFormAt || 0) > 800) Online.backToTitle(); } },
        // 土俵選択：前に選んだ土俵を選んだ状態で開く
        { name: 'stagePick', root: '#stage-pick', items: '.stage-card.is-center, .stage-pick-back', esc: true,
          focus: '.stage-card.is-center',
          // 左右は手札を回す（選んでいるのが戻るボタンでも回す）
          handle: (action) => {
              if (action === 'left' || action === 'right') { Stages.rotate(action === 'right' ? 1 : -1); return true; }
              // 決定は真ん中のカード（戻るボタンを選んでいる時だけは戻る）
              if (action === 'confirm' && !document.querySelector('#stage-pick .stage-pick-back.nav-focus')) { Stages.chooseCenter(); return true; }
              return false;
          },
          cancel: () => Stages.closePicker() },
        { name: 'titlePop', root: '#title-pop', items: '.pop-item', esc: true, cancel: () => TitleMenu.close() },
        { name: 'netAsk', root: '#net-ask-pop', items: 'button',
          focus: '.net-ask-no', cancel: () => document.querySelector('#net-ask-pop .net-ask-no')?.click() },
        { name: 'createConfirm', root: '#create-confirm', items: 'button',
          focus: '#create-confirm-cancel',
          cancel: () => {
              const c = document.getElementById('create-confirm-cancel');
              (c && c.getClientRects().length ? c : document.getElementById('create-confirm-ok'))?.click();
          } },
        { name: 'createAccent', root: '#create-accent', items: 'button',
          cancel: () => document.getElementById('create-accent').classList.remove('active') },
        { name: 'netRegister', root: '#net-register', items: 'input, button', cancel: null },
        { name: 'netRules', root: '#net-rules', items: '.popover-close-btn',
          cancel: () => document.getElementById('net-rules').classList.remove('active') },
        { name: 'netSearch', root: '#net-search-pop', items: 'button',
          cancel: () => { if (!document.getElementById('net-search-pop').classList.contains('found')) Online.cancelRandom(); } },
        { name: 'friendPop', root: '#friend-pop', items: 'input, button', cancel: () => Online.closeFriendPop() },
        { name: 'bgmModal', root: '#bgm-modal', items: '.album-item, .track-item, button, input[type="range"]',
          cancel: () => {
              const tv = document.getElementById('track-view');
              if (tv && tv.style.display === 'block' && game.ui.showAlbumView) game.ui.showAlbumView();
              else game.ui.closeBgmModal();
          } },
        { name: 'formatPop', root: '#format-popover', items: 'select, input[type="checkbox"], .popover-close-btn', focus: 'select',
          cancel: () => document.getElementById('format-popover').classList.remove('active') },
        { name: 'teamFormatPop', root: '#team-format-popover', items: 'select, input[type="checkbox"], .popover-close-btn', focus: 'select',
          cancel: () => document.getElementById('team-format-popover').classList.remove('active') }
    ],
    // 画面そのもの（力士選択・タイトルより後に判定する）
    SCREEN_LAYERS: [
        // ガチャんこ（js/room/gachanko.js）：確かめる窓・出た物・交換所・確率、の順に手前
        { name: 'gachaConfirm', root: '#gc-confirm', items: '.gc-cbtn', focus: '.gc-confirm-no', cancel: () => document.querySelector('#gc-confirm .gc-confirm-no')?.click() },
        { name: 'gachaResult', root: '#gc-result', items: '.gc-none', handle: a => { if (a === 'confirm') Gachanko.closeResult(); return a !== 'cancel'; }, cancel: () => Gachanko.closeResult() },
        { name: 'gachaTrade', root: '#gc-trade', items: '.gc-trade-go, .gc-panel-close', cancel: () => Gachanko.closePanels() },
        { name: 'gachaRates', root: '#gc-rates', items: '.gc-panel-close', handle: a => MenuNav.scrollBox('#gc-rate-list', a), cancel: () => Gachanko.closePanels() },
        { name: 'gacha', root: '#gacha-screen', items: '.gc-back, .gc-controls button', get focus() { return Gachanko._last > 1 ? '.gc-pull-10' : '.gc-pull-1'; },
          // 鍋が流れている間は、決定で止める
          handle: a => { if (!Gachanko.busy) return false; if (a === 'confirm' && Gachanko._reelStop) Gachanko._reelStop(); return true; },
          cancel: () => Gachanko.close() },
        // 身支度：ドラッグの代わりに決定で選ぶ（顔＝カードへ・装飾＝つける・カード＝装飾を方向キーで動かす）
        // 選ぶ段（カードの扇）は真ん中のカード、直す段はカード・所持品
        { name: 'dressing', root: '#dressing-screen', items: '.dr-back, .dr-fcard.is-center, #preview-dress, .dr-tabs .parts-cat, .dr-part, .dr-reset', focus: '.dr-fcard.is-center, #preview-dress',
          handle: (action) => Dressing.navHandle(action),
          cancel: () => Dressing.back() },
        // 稽古の一覧（js/room/keiko.js）
        { name: 'keiko', root: '#keiko-screen', items: '.kk-back, .kk-ch-fig, .kk-item', focus: '.kk-item:not(.done), .kk-item',
          cancel: () => Keiko.close() },
        // 名声（js/room/shogo.js）
        { name: 'shogo', root: '#shogo-screen', items: '.sg-back, .sg-genre, .sg-item, .sg-wear', focus: '.sg-item.active, .sg-item',
          cancel: () => Shogo.close() },
        // 出世街道（js/room/shusse.js）
        { name: 'shusse', root: '#shusse-screen', items: '.ss-back, .ss-slot, .ss-del, .ss-dcard, .ss-level, .ss-wrap .ss-foot .btn, .ss-to-nyumon, .ss-go, .ss-act, .ss-cmd, .ss-meet-card, .ss-free-btn, .ss-skill-btn, .ss-inj-c, .ss-yoko-kyujo, .ss-reg, .ss-to-meikan, .ss-meikan-btn, .st-next, .st-choice, .st-mates-btn, .st-mates-close, .ss-meet-no, .st-menu, .st-item, .st-sysbtn, .st-sys, .ss-mk',
          scope: '.st-over',
          focus: '.st-item, .st-sysbtn, .ss-skill-btn, .ss-mk, .ss-reg-slot, .ss-dcard.active, .ss-level.active, .ss-slot, .ss-go, .st-next, .st-menu, .st-choice, .ss-meet-card, .st-mates-close, .ss-cmd, .ss-inj-c, .ss-act, .ss-next-year, .ss-to-nyumon',
          start: () => Shusse.navStart(), painted: (el, btns) => Shusse.navPainted(el, btns),
          cancel: () => Shusse.back() },
        { name: 'create', root: '#create-screen', items: 'button, input[type="range"], input[type="checkbox"]', focus: '.create-list-item',
          cancel: () => CreateScreen.close() },
        { name: 'friendmode', root: '#friendmode-screen', items: 'button', focus: '.net-menu button',
          cancel: () => { if (Online.isHost || !Online.connected) Online.backFromFriendMode(); } },
        { name: 'friend', root: '#friend-screen', items: 'button', focus: '.net-menu button', cancel: () => Online.backToTitle() },
        { name: 'expedition', root: '#expedition-screen', items: '.net-back, .net-menu button, a.net-rules-link', focus: '.net-group-btns button',
          cancel: () => Online.backToTitle() }
    ],

    /** その名前の共通の画面・ポップアップ（無ければ null） */
    layerOf(name) {
        return this.LAYERS.find(l => l.name === name) || this.SCREEN_LAYERS.find(l => l.name === name) || null;
    },

    /** ポップアップが出ているか（出ていればその名前） */
    openLayer(list) {
        for (const l of list) {
            const el = l._el && l._el.isConnected ? l._el : (l._el = document.querySelector(l.root));
            if (!el) continue;
            const shown = el.classList.contains('active') && el.getClientRects().length > 0;
            if (shown) return l.name;
        }
        return null;
    },

    /** いま操作対象になっている画面を返す（同じフレームの中では前の答えを使う） */
    currentScreen() {
        const now = performance.now();
        if (this._screenAt && now - this._screenAt < 4) return this._screen;
        this._screen = this.computeScreen();
        this._screenAt = now;
        return this._screen;
    },
    /** 画面が変わったかもしれない時（キーを押した時など）は、覚えた答えを捨てる */
    forgetScreen() { this._screenAt = 0; },

    computeScreen() {
        const over = this.openLayer(this.LAYERS.filter(l => this.OVER_LAYERS.includes(l.name)).sort((a, b) => this.OVER_LAYERS.indexOf(a.name) - this.OVER_LAYERS.indexOf(b.name)));
        if (over) return over;
        if (this.isActive('settings-modal')) return 'settings';
        if (document.getElementById('char-detail-overlay')) return 'modal';
        if (this.isActive('pause-menu')) return 'pause';
        const pop = this.openLayer(this.LAYERS);
        if (pop) return pop;

        // 力士選択へ戻っても結果画面のボタンは要素として残るため、
        // style だけでなく実際に画面に出ているかで判定する。
        // （offsetParent は非表示の親の中にあると null になる）
        const finalBtns = document.getElementById('final-btn-container');
        if (finalBtns && finalBtns.style.display === 'flex' && finalBtns.offsetParent !== null) return 'result';

        if (this.isActive('char-select-screen')) return 'charSelect';
        if (this.isActive('team-select-screen')) return 'teamSelect';
        if (this.isActive('start-screen')) return 'title';
        return this.openLayer(this.SCREEN_LAYERS);
    },

    /** グリッドを持つ画面かどうか（個人戦・団体戦の力士選択） */
    isGridScreen(screen) {
        return screen === 'charSelect' || screen === 'teamSelect';
    },

    /** 画面上で押せるボタンを順番に並べて返す */
    buttonsOf(screen) {
        if (screen === 'title') {
            if (typeof TitleMenu !== 'undefined' && TitleMenu.isAttract()) return [];   // PRESS START の間は選ぶ物なし
            // 押せないボタン（座学など）はカーソルで止まらないよう飛ばす
            // 対面・遠隔・部屋・他 を先に（はじめは対面を選んだ状態）、設定は他の中（index.html の TitleMenu）
            return [...document.querySelectorAll('#main-menu button:not(.title-back-btn)'), ...document.querySelectorAll('#start-screen .title-back-btn, #start-screen .title-debug-btn, #app-header .ah-mail, #app-header .ah-gear')]
                .filter(b => b.offsetParent !== null && !b.disabled);
        }
        if (screen === 'pause') {
            return [...document.querySelectorAll('#pause-menu .pause-btn-list button')]
                .filter(b => b.offsetParent !== null && !b.disabled);
        }
        if (screen === 'settings') {
            // 設定画面はカードのボタン（操作設定・引継ぎ・初期化）と、下の「保存して戻る」「キャンセル」
            return [...document.querySelectorAll('#settings-modal .set-card :is(input, select, button), #settings-modal .settings-actions button')]
                .filter(b => b.offsetParent !== null && !b.disabled);
        }
        if (screen === 'result') {
            return [...document.querySelectorAll('#final-btn-container button')]
                .filter(b => b.offsetParent !== null);
        }
        const layer = this.layerOf(screen);
        if (layer) {
            const root = document.querySelector(layer.root);
            if (!root) return [];
            // scope：窓が重なっている時は、その中の物だけを選べる
            const area = (layer.scope && root.querySelector(layer.scope)) || root;
            // more：窓の外にある物も選べるようにする
            const more = layer.more && layer.more();
            return [...area.querySelectorAll(layer.items), ...(more ? document.querySelectorAll(more) : [])]
                .filter(b => b.getClientRects().length > 0 && !b.disabled && getComputedStyle(b).visibility !== 'hidden');
        }
        return [];
    },

    // ---------------------------------------------------------------
    // 操作の受け口
    // ---------------------------------------------------------------
    /**
     * action: 'up' | 'down' | 'left' | 'right' | 'confirm'
     * playerId: 'p1' | 'p2'
     */
    handle(playerId, action) {
        const screen = this.currentScreen();
        if (!screen || screen === 'modal') return false;
        if ((action === 'confirm' || action === 'cancel') && Curtain.moving()) return true;   // 幕が開ききるまで受け付けない
        // 画面が変わった直後の操作でも、選択位置を先に新しい画面の始めに合わせる
        // （画面の見張りは毎フレームだが、裏に回った時などは遅れることがあるため）
        if (screen !== this._navScreen && screen !== 'settings') { this._navScreen = screen; this._navChangedAt = performance.now(); this.resetFor(screen); }
        if (action === 'confirm' && performance.now() - (this._navChangedAt || 0) < this.CONFIRM_GUARD_MS) return true;
        // PRESS START の画面：どのボタンでもメニューへ
        if (screen === 'title' && typeof TitleMenu !== 'undefined' && TitleMenu.isAttract()) { if (action !== 'cancel') TitleMenu.enterMenu(); return true; }

        // 遠隔：この端末で操作するのは自分の側だけ（1P のコントローラ・キーで自分の側を動かす）
        if (this.isGridScreen(screen) && this.onlineSide()) {
            if (playerId !== 'p1') return false;
            playerId = this.onlineSide();
        }
        // 力士選択：動かすのは js/ui/free_cursor.js（押している間、滑らかに動く）。決定は軍配の先の物、取消はまず開いている小さな窓を閉じる
        if (this.isGridScreen(screen)) {
            if (['up', 'down', 'left', 'right'].includes(action)) return this.showsCursorOf(playerId);
            if (action === 'confirm' ? FreeCursor.confirm(playerId) : FreeCursor.closePops()) return true;
        }

        // 抑揚のグラフ：左右で音を選び、上下で高さ。決定で試す、取消で閉じる
        if (screen === 'createAccent') return this.handleAccent(action);

        const layer = this.layerOf(screen);
        if (layer) {
            if (layer.handle && layer.handle(action)) return true;
            if (action === 'cancel') { if (layer.cancel) layer.cancel(); return true; }
            if (!this.showsButtonFocus()) return false;
            return this.handleButtons(screen, action);
        }

        if (screen === 'charSelect') return this.handleCharSelect(playerId, action);
        if (screen === 'teamSelect') return this.handleTeamSelect(playerId, action);
        // 中断メニューは取消でも取組に戻る。設定画面は取消でキャンセルと同じ
        if (screen === 'pause' && action === 'cancel') { game.togglePauseMenu(); return true; }
        if (screen === 'settings' && action === 'cancel') { settings.cancelMenu(); return true; }
        // 1Pがキーボード・マウスの時は選択中のボタンを出さないので、見えない選択を動かさない
        if (!this.showsButtonFocus()) return false;
        return this.handleButtons(screen, action);
    },

    /**
     * 団体戦の選択画面。
     * 決定で空いている枠へ先鋒から順に入れ、3人揃うと取組開始できる。
     * 取消で最後に入れた1人を外す（枠を個別に選ばせると操作が複雑になるため）。
     */
    handleTeamSelect(playerId, action) {
        const team = teamGame.state.teams[playerId];

        if (action === 'cancel') {
            for (let i = team.length - 1; i >= 0; i--) {
                if (team[i] !== null) { teamGame.selectTeamChar(playerId, i, null); return true; }
            }
            return false;
        }

        if (action === 'confirm') {
            const empty = team.indexOf(null);

            if (empty < 0) return true;   // もう3人いる（取組開始は、見出しの上の決定かスタート）

            const cell = this.gridCells()[FreeCursor.cellOf(playerId)];
            if (!this.isSelectable(cell)) return false;
            const charId = parseInt(cell.dataset.id);
            // ランダムはそのまま枠に置き、取組開始時に抽選する（team_ui の resolveRandomSlots）
            teamGame.selectTeamChar(playerId, empty, charId);
            this.paintCursors();
            // マウスで枠へ入れた時と同じく、力士名を読み上げる
            const charData = RIKISHI_DATA.find(d => d.id === charId);
            if (charData && charData.voice && typeof SoundFX !== 'undefined') SoundFX.playVoice(charData.voice);
            return true;
        }

        return false;
    },

    // --- ボタンが並ぶ画面（タイトル・結果） ---
    handleButtons(screen, action) {
        return this.handleButtonsOn(this.buttonsOf(screen), action);
    },

    handleButtonsOn(btns, action) {
        if (!btns.length) return false;

        if (this.focus >= btns.length) this.focus = 0;
        const el = btns[this.focus];

        // 選ぶ箱：左右で値を変える（決定でも次へ）
        if (el.tagName === 'SELECT' && (action === 'left' || action === 'right' || action === 'confirm')) {
            const n = el.options.length;
            if (!n) return true;
            const d = action === 'left' ? -1 : 1;
            el.selectedIndex = action === 'confirm' ? (el.selectedIndex + 1) % n : Math.max(0, Math.min(n - 1, el.selectedIndex + d));
            el.dispatchEvent(new Event('change', { bubbles: true }));
            return true;
        }
        // スライダー：左右で動かす
        if (el.tagName === 'INPUT' && el.type === 'range' && (action === 'left' || action === 'right')) {
            const step = parseFloat(el.step) || 1;
            const span = (parseFloat(el.max) - parseFloat(el.min)) || 1;
            const by = Math.max(step, span >= 50 ? span / 20 : step) * (action === 'left' ? -1 : 1);
            el.value = Math.max(parseFloat(el.min), Math.min(parseFloat(el.max), parseFloat(el.value) + by));
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
            return true;
        }
        // 番号の欄（部屋番号）：上下で数字を変え、右で次のけた、左で1けた消す。決定で入室
        if (el.tagName === 'INPUT' && el.inputMode === 'numeric') {
            let v = el.value.replace(/\D/g, '');
            const max = parseInt(el.maxLength, 10) > 0 ? parseInt(el.maxLength, 10) : 4;
            if (action === 'up' || action === 'down') {
                if (!v) v = '0';
                const last = (parseInt(v.slice(-1), 10) + (action === 'up' ? 1 : 9)) % 10;
                v = v.slice(0, -1) + last;
            } else if (action === 'right') {
                if (v.length >= max) return this.moveFocus(btns, action);
                v = v + '0';
            } else if (action === 'left') {
                if (!v) return this.moveFocus(btns, action);
                v = v.slice(0, -1);
            } else if (action === 'confirm') {
                if (v.length === max && el.id === 'net-join-code' && typeof Online !== 'undefined') {
                    // 「観戦する」から開いた時は観戦で入る（数字を打った時の Online.onJoinCodeInput と同じ）
                    if (document.getElementById('friend-pop')?.classList.contains('watch')) Online.watchRoom(); else Online.joinRoom();
                }
                return true;
            }
            el.dataset.pad = '1';   // コントローラで入れている間は、4けたそろっても自動では入室しない（決定で入室）
            el.value = v;
            el.dispatchEvent(new Event('input', { bubbles: true }));
            return true;
        }
        // 文字の欄：決定で入力できるようにする（キーボードで入れる）
        if (el.tagName === 'INPUT' && (el.type === 'text' || !el.type) && action === 'confirm') {
            el.focus();
            return true;
        }

        if (action === 'confirm') {
            el.click();
            return true;
        }
        return this.moveFocus(btns, action);
    },

    /** 上下左右で、となりのボタンへ選択を動かす */
    moveFocus(btns, action) {
        const next = this.neighborButton(btns, this.focus, action);
        if (next < 0) return false;

        this.focus = next;
        this.paintButtons(btns);
        return true;
    },

    /** 選んでいる所の色を消す（keep に入っている物は残す） */
    clearFocus(keep = []) {
        document.querySelectorAll('.nav-focus').forEach(b => { if (!keep.includes(b)) b.classList.remove('nav-focus'); });
    },

    /** 文字の欄に入力中か（チェック・スライダーなどは除く） */
    isTyping() {
        const el = document.activeElement;
        if (!el) return false;
        if (el.isContentEditable || el.tagName === 'TEXTAREA') return true;
        if (el.tagName !== 'INPUT') return false;
        return !['checkbox', 'radio', 'range', 'button', 'submit'].includes((el.type || 'text').toLowerCase()) && !el.readOnly;
    },

    /** 遠隔の対戦で、この端末の側（遠隔でなければ null） */
    onlineSide() {
        return (typeof Online !== 'undefined' && Online.active) ? Online.side : null;
    },

    /** そのプレイヤーの枠（カーソル）を出すか。遠隔は自分の側だけ（1P の操作方法で決める） */
    showsCursorOf(pid) {
        const side = this.onlineSide();
        if (side) return pid === side && settings.usesCursor('p1');
        return settings.usesCursor(pid);
    },

    // --- 抑揚のグラフ ---
    accentCol: 0,
    handleAccent(action) {
        const C = (typeof CreateScreen !== 'undefined') ? CreateScreen : null;
        if (!C) return false;
        const acc = C.form.accent || [];
        if (action === 'cancel') { document.getElementById('create-accent').classList.remove('active'); return true; }
        if (action === 'confirm') { C.playYomi(); return true; }
        if (!acc.length) return true;
        this.accentCol = Math.max(0, Math.min(acc.length - 1, this.accentCol));
        if (action === 'left') this.accentCol = Math.max(0, this.accentCol - 1);
        if (action === 'right') this.accentCol = Math.min(acc.length - 1, this.accentCol + 1);
        if (action === 'up') acc[this.accentCol] = Math.min(2, (acc[this.accentCol] ?? 0) + 1);
        if (action === 'down') acc[this.accentCol] = Math.max(-2, (acc[this.accentCol] ?? 0) - 1);
        if (action === 'up' || action === 'down') C.markDirty();
        C.drawAccent();
        this.paintAccentCol();
        return true;
    },
    paintAccentCol() {
        const dots = document.querySelectorAll('#create-accent-graph .acc-dot');
        dots.forEach((d, i) => d.classList.toggle('nav-sel', this.showsButtonFocus() && i === this.accentCol));
    },

    /**
     * 画面上の並びどおりに、押した方向にある一番近いボタンを返す（無ければ -1。端で折り返さない）。
     * 例：タイトルは 個人戦 → 右で団体戦、下で設定。団体戦 → 下で設定（真下の座学は押せないため）。
     *   左右 … 同じ段のボタンだけ
     *   上下 … 真上・真下を優先し、無ければ隣の段の一番近いボタン
     */
    neighborButton(btns, from, action) {
        const dir = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[action];
        if (!dir) return -1;
        // 行き先を決めてあるボタン（data-nav-right=".mm-official" など。タイトルのメニュー）
        const want = btns[from] && btns[from].getAttribute('data-nav-' + action);
        if (want) { const i = btns.findIndex(b => b.matches(want)); if (i >= 0) return i; }
        const horizontal = dir[0] !== 0;
        const rects = btns.map(b => b.getBoundingClientRect());
        const center = r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
        const cur = rects[from], c = center(cur);
        // 押した方向と直角の向きに、2つのボタンが重なっているか（同じ段・同じ列か）
        const lined = r => horizontal
            ? (r.top < cur.bottom && r.bottom > cur.top)
            : (r.left < cur.right && r.right > cur.left);

        const pick = (onlyLined) => {
            let best = -1, bestScore = Infinity;
            rects.forEach((r, i) => {
                if (i === from || (onlyLined && !lined(r))) return;
                const p = center(r);
                const dx = p.x - c.x, dy = p.y - c.y;
                const along = dx * dir[0] + dy * dir[1];      // 押した方向へどれだけ進むか
                const across = Math.abs(horizontal ? dy : dx); // 押した方向からのずれ
                // 反対側は対象外。上下は、別の段（半段以上ずれている）ボタンだけを対象にする
                if (along <= (horizontal ? 1 : cur.height / 2)) return;
                const score = along + across * 2;
                if (score < bestScore) { bestScore = score; best = i; }
            });
            return best;
        };

        const lineBest = pick(true);
        if (lineBest >= 0 || horizontal) return lineBest;
        return pick(false);
    },

    /** キーやコントローラで画面を操作するプレイヤーがいるか */
    anyCursorPlayer() {
        return ['p1', 'p2'].some(p => settings.usesCursor(p));
    },

    /** タイトルや中断メニューで選択中のボタンを示すか（1Pの操作方法で決める） */
    showsButtonFocus() {
        return settings.usesCursor('p1');
    },

    paintButtons(btns) {
        // 1Pがキーボード・マウスの場合、選択中のボタンの色付けは不要
        const show = this.showsButtonFocus();
        this.clearFocus(btns);
        // 色を付けるのは、選んでいる部品そのものだけ（見た目は css/nav_focus.css）
        btns.forEach((b, i) => b.classList.toggle('nav-focus', show && i === this.focus));
        const cur = btns[this.focus];
        if (show && cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest' });
        const layer = this.layerOf(this._navScreen);
        if (layer && layer.painted) layer.painted(show ? cur : null, btns);
    },

    // --- 力士選択画面 ---
    /** いま操作している画面のアイコングリッドを返す（個人戦と団体戦で別物） */
    gridEl() {
        const screenId = (this.currentScreen() === 'teamSelect')
            ? '#team-select-screen' : '#char-select-screen';
        return document.querySelector(`${screenId} #icon-grid`);
    },

    /** 今の画面のアイコン欄の列の数（力士選択は12・身支度は6。css の grid-template-columns から） */
    gridColCount() {
        const grid = this.gridEl();
        const cols = grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length : 0;
        return cols || CHAR_GRID.COLS;
    },

    gridCells() {
        const grid = this.gridEl();
        if (!grid) return [];
        // カーソル自身もグリッドの子になるため、マスの数え上げからは除く
        return [...grid.children].filter(c => !c.classList.contains('nav-cursor'));
    },

    /** その位置の力士が選べるか（空きマスや非表示は飛ばす） */
    isSelectable(cell) {
        return !!(cell && cell.hasAttribute('data-id')
            && !cell.classList.contains('inactive')
            && !cell.classList.contains('secret-hidden'));
    },

    handleCharSelect(playerId, action) {
        const cells = this.gridCells();
        if (!cells.length) return false;

        if (action === 'cancel') {
            if (game.state.chars[playerId] === null) return false;
            game.selectChar(playerId, null);
            this.paintCursors();
            if (FreeCursor.cellOf(playerId) >= 0) this.previewUnderCursor(playerId);
            return true;
        }

        if (action === 'confirm') {
            // 力士の上なら選ぶ（選んだ後に別の力士を押したら選び直し）
            const cell = cells[FreeCursor.cellOf(playerId)], id = this.isSelectable(cell) ? parseInt(cell.dataset.id) : null;
            if (id !== null && id !== game.state.chars[playerId]) {
                game.selectChar(playerId, id);
                this.paintCursors();
                return true;
            }
            // 取組開始は、見出しの「取組開始」の上で決定（FreeCursor.confirm）か、スタート（handleStart）だけ
            return true;
        }

        return false;
    },

    /** キーボードのスタートのキー。キーボードのみで操作する人がいなければ null（遠隔では、この端末で操作する 1P だけ） */
    startKey() {
        const ps = (this.onlineSide() ? ['p1'] : ['p1', 'p2']).filter(p => settings.inputModeOf(p) === 'keyboard');
        if (!ps.length) return null;
        const used = ps.flatMap(p => Object.values(settings.current.controls[p]));
        return this.startKeys.find(k => !used.includes(k));
    },

    /** スタート（コントローラの START・キーボードの startKey）：力士選択の画面で、準備ができていれば「取組開始」を押したのと同じ。処理した場合は true */
    handleStart(e) {
        const screen = this.currentScreen();
        if (!this.isGridScreen(screen)) return false;
        if (e.padPlayer ? e.code !== 'Escape' : e.code !== this.startKey()) return false;
        if (this.onlineSide() && e.padPlayer && e.padPlayer !== 'p1') return true;
        // 見出しの onclick は、始められる時だけ付く（遠隔の誰かと・公式戦は相手を探す、友人戦は開始を知らせる）
        const head = document.getElementById(screen === 'charSelect' ? 'select-header-img' : 'team-select-header-img');
        if (head && typeof head.onclick === 'function') head.onclick();
        return true;
    },

    /** 1P・2P が選んでいるマスの枠を用意する（軍配は js/ui/free_cursor.js） */
    ensureCursorEls() {
        const grid = this.gridEl();
        if (!grid) return null;

        ['p1', 'p2'].forEach(pid => {
                if (grid.querySelector(`.nav-cursor.${pid}`)) return;
                const el = document.createElement('div');
                el.className = `nav-cursor ${pid}`;
                el.innerHTML =
                    `<span class="nav-cursor-tag">${pid === 'p1' ? '1P' : '2P'}</span>`
                    + '<i class="corner tl"></i><i class="corner tr"></i>'
                    + '<i class="corner bl"></i><i class="corner br"></i>';
                grid.appendChild(el);
            });
        return grid;
    },

    // ---------------------------------------------------------------
    // 力士選択画面の操作案内
    // ---------------------------------------------------------------
    /** キーコードを画面表示用の名前にする（KeyE → E など） */
    keyLabel(code) {
        if (typeof KeyNames !== 'undefined') return KeyNames.label(code);
        if (!code) return '';
        const arrows = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };
        if (arrows[code]) return arrows[code];
        if (code.startsWith('Key')) return code.slice(3);
        if (code.startsWith('Digit')) return code.slice(5);
        return code;
    },

    /** そのプレイヤーの決定・キャンセルの表示名（マウス操作の人は null） */
    keysOf(playerId) {
        if (!settings.usesCursor(playerId)) return null;
        if (settings.inputModeOf(playerId) === 'gamepad' && typeof GamepadInput !== 'undefined') {
            return GamepadInput.buttonLabels(GamepadInput.padFor(playerId));
        }
        return {
            confirm: this.keyLabel(this.confirmKeys[playerId][0]),
            cancel:  this.keyLabel(this.cancelKeys[playerId][0])
        };
    },

    /** そのプレイヤーの移動方法の案内（マウス操作の人は空文字） */
    moveGuideFor(playerId) {
        if (!settings.usesCursor(playerId)) return '';
        // コントローラはキー割り当てではなく十字キー・スティックで動かす
        if (settings.inputModeOf(playerId) === 'gamepad') return '移動：十字キー';
        const c = settings.current.controls[playerId];
        // 上下左右の順に並べる（例：W S A D、↑ ↓ ← →）
        return `移動：${[c.u, c.d, c.l, c.r].map(k => this.keyLabel(k)).join(' ')}`;
    },

    /** 1人分の案内文（1P/2Pの表記は付けない）。移動・決定の2行 */
    guideFor(playerId) {
        const k = this.keysOf(playerId);
        if (!k) return '顔をドラッグして体にドッキングさせろ！';
        return `${this.moveGuideFor(playerId)}\n決定：${k.confirm}　キャンセル：${k.cancel}`;
    },

    /** 両者が選び終えた後の案内（1P側の操作で案内する。2P側でも始められる） */
    readyText() {
        const mode = settings.inputModeOf('p1');
        if (mode === 'kbmouse') return '↑ をクリックしてゲーム開始だ！';
        return `${mode === 'gamepad' ? 'START' : this.keyLabel(this.startKey())}を押してゲーム開始だ！`;
    },

    /**
     * 操作の案内を出す。
     *   2人の案内が同じ … 「顔をドラッグして〜」の位置に1行
     *   2人の案内が違う … 1Pの案内は1Pカードの上、2Pの案内は2Pカードの上
     *   両者が選び終えた … 「STARTを押してゲーム開始だ！」など（readyText）
     */
    updateSelectGuide() {
        const el = document.getElementById('select-instruction-text');
        if (!el || typeof game === 'undefined' || !game) return;
        const st = game.state.chars;
        const cardGuide = {
            p1: document.getElementById('select-guide-p1'),
            p2: document.getElementById('select-guide-p2')
        };
        const setCards = (t1, t2) => {
            if (cardGuide.p1) cardGuide.p1.textContent = t1;
            if (cardGuide.p2) cardGuide.p2.textContent = t2;
        };

        el.classList.remove('key-guide');
        if (st.p1 !== null && st.p2 !== null) {
            el.textContent = this.readyText();
            setCards('', '');
            return;
        }

        const g1 = this.guideFor('p1');
        const g2 = this.guideFor('p2');
        if (g1 === g2) {
            el.textContent = g1;
            // キー・ボタンの案内は小さめの2行で出す（ドラッグの説明は元の大きさ）
            el.classList.toggle('key-guide', !!this.keysOf('p1'));
            setCards('', '');
        } else {
            el.textContent = '';
            setCards(g1, g2);
        }
    },

    /** 設定変更時など、カーソルや枠の表示を今の操作方法に合わせ直す */
    refreshCursors() {
        const screen = this.currentScreen();
        if (this.isGridScreen(screen)) {
            this.paintCursors();
            if (screen === 'charSelect') {
                ['p1', 'p2'].forEach(pid => {
                        if (game.state.chars[pid] !== null) return;   // 選出済みのカードは触らない
                        if (this.showsCursorOf(pid)) this.previewUnderCursor(pid);
                        else game.ui.updatePreview(pid, null);        // マウス操作に切り替えたら空に戻す
                    });
                this.updateSelectGuide();
            }
            if (screen === 'teamSelect') this.updateDetailHint();
        } else {
            this.hideCursors();
            if (screen) this.paintButtons(this.buttonsOf(screen));
        }
    },

    /** 枠を出すマスの番号：個人戦で選び終えた人はその力士、ほかは軍配の先のマス（無ければ -1） */
    boxCell(pid, cells) {
        const id = this.currentScreen() === 'charSelect' ? game.state.chars[pid] : null;
        return id !== null && id !== undefined ? cells.findIndex(c => c.hasAttribute('data-id') && parseInt(c.dataset.id) === id) : FreeCursor.cellOf(pid);
    },

    /** 1P・2P の枠を、選んでいるマスに合わせる */
    paintCursors() {
        const grid = this.ensureCursorEls();
        if (!grid) return;

        const cells = this.gridCells(), at = { p1: this.boxCell('p1', cells), p2: this.boxCell('p2', cells) };

        // カーソルが乗っているマスは、マウスのホバーと同じように拡大させる
        cells.forEach(c => c.classList.remove('nav-hover'));

        ['p1', 'p2'].forEach(pid => {
                const el = grid.querySelector(`.nav-cursor.${pid}`);
                const cell = cells[at[pid]];
                if (!el) return;
                // マウスで選ぶ設定のプレイヤーには枠を出さない
                if (!cell || !this.showsCursorOf(pid)) { el.style.display = 'none'; return; }

                cell.classList.add('nav-hover');

                el.style.display = 'block';
                el.style.left   = cell.offsetLeft + 'px';
                el.style.top    = cell.offsetTop + 'px';
                el.style.width  = cell.offsetWidth + 'px';
                el.style.height = cell.offsetHeight + 'px';
                el.classList.toggle('pointed', FreeCursor.cellOf(pid) === at[pid]);   // 軍配が乗っている間は、軍配に 1P・2P があるので札は出さない
            });

        // 普段はマスへぴったり重ね、同じ力士を指している時だけ左右へ振り分ける
        const same = at.p1 >= 0 && at.p1 === at.p2 && this.showsCursorOf('p1') && this.showsCursorOf('p2');
        ['p1', 'p2'].forEach(pid => {
                const el = grid.querySelector(`.nav-cursor.${pid}`);
                if (el) el.classList.toggle('same-cell', same);
            });
    },

    /**
     * カーソルを合わせている力士をカードに表示する。
     * 誰を選ぼうとしているのか分かるようにするための下見表示なので、
     * すでに選出を確定しているプレイヤーには行わない。
     */
    previewUnderCursor(playerId) {
        // 団体戦は3人分の枠に直接表示されるため、下見表示は個人戦のみ
        if (this.currentScreen() !== 'charSelect') return;
        if (game.state.chars[playerId] !== null) return;
        // マウスで選ぶ人にはカーソルが無いので、下見を出すと選び済みに見えてしまう
        if (!settings.usesCursor(playerId)) return;

        const cell = this.gridCells()[this.cursor[playerId]];
        if (!this.isSelectable(cell)) return;
        // ランダムのマスは、決めるまで誰になるか分からないので下見を出さない
        const charId = parseInt(cell.dataset.id);
        game.ui.updatePreview(playerId, charId === RANDOM_CHAR_ID ? null : charId, { noDock: true });   // 登場の動きは決めた時だけ
    },

    /**
     * 指定した力士のマスへカーソルを移動させる。
     * マウスで選出された場合にも呼ばれ、カーソルと選出先を一致させる。
     */
    syncCursorTo(playerId, charId) {
        if (charId === null || charId === undefined) return;
        if (this.currentScreen() !== 'charSelect') return;

        const idx = this.gridCells().findIndex(
            c => c.hasAttribute('data-id') && parseInt(c.dataset.id) === charId);
        if (idx < 0) return;

        this.cursor[playerId] = idx;
        this.paintCursors();
    },

    /** 力士選択画面以外ではカーソルを隠す */
    hideCursors() {
        document.querySelectorAll('.nav-cursor').forEach(el => { el.style.display = 'none'; });
        // カーソルによる拡大が残らないように消す
        document.querySelectorAll('.char-select-icon.nav-hover')
            .forEach(c => c.classList.remove('nav-hover'));
    },

    /** 画面が切り替わった時に選択位置を初期化する */
    resetFor(screen) {
        if (this.isGridScreen(screen)) {
            // ポップアップなどで選んでいた所の色は消しておく
            this.clearFocus();
            const cells = this.gridCells();
            const first = cells.findIndex(c => this.isSelectable(c));
            const last = cells.map((c, i) => this.isSelectable(c) ? i : -1)
                              .filter(i => i >= 0).pop();
            this.cursor.p1 = (first >= 0) ? first : 0;
            this.cursor.p2 = (last >= 0) ? last : 0;

            // 取組後に戻ってきた場合は、すでに選ばれている力士へカーソルを合わせる
            if (screen === 'charSelect') {
                ['p1', 'p2'].forEach(pid => {
                        const charId = game.state.chars[pid];
                        if (charId === null || charId === undefined) return;
                        const idx = cells.findIndex(
                            c => c.hasAttribute('data-id') && parseInt(c.dataset.id) === charId);
                        if (idx >= 0) this.cursor[pid] = idx;
                    });
            }

            FreeCursor.enter();
            this.paintCursors();
            this.previewUnderCursor('p1');
            this.previewUnderCursor('p2');
            if (screen === 'charSelect') this.updateSelectGuide();
            if (screen === 'teamSelect') this.updateDetailHint();
        } else {
            this.hideCursors();
            const btns = this.buttonsOf(screen);
            // 設定画面は、うっかり保存しないよう「キャンセル」を選んだ状態で開く
            this.focus = (screen === 'settings') ? Math.max(0, btns.length - 1) : 0;
            // 確かめるポップアップは「いいえ・やめる」を選んだ状態で開く
            const layer = this.layerOf(screen);
            if (layer && layer.focus) {
                const i = btns.findIndex(b => b.matches(layer.focus));
                if (i >= 0) this.focus = i;
            }
            if (screen === 'createAccent') { this.accentCol = 0; this.paintAccentCol(); }
            this.paintButtons(btns);
        }
    },

    // ---------------------------------------------------------------
    // 入力元との接続
    // ---------------------------------------------------------------
    start() {
        // キーボード：各プレイヤーの割り当て＋決定キー
        window.addEventListener('keydown', (e) => {
                if (typeof settings !== 'undefined' && settings.waitingForKey) return;
                if (e.repeat) return;
                // 文字の欄（名前・読み・部屋番号など）に打ち込んでいる時は、キーを画面の操作にしない。
                // コントローラはキーの合図を作って送る（isTrusted が false）ので、そちらはこれまでどおり動かす
                if (e.isTrusted && this.isTyping()) return;
                this.forgetScreen();
                // PRESS START の画面：どのキーでもメニューへ（Esc・F キーなどは除く）
                if (this.currentScreen() === 'title' && typeof TitleMenu !== 'undefined' && TitleMenu.isAttract()
                    && !/^(Escape|F\d+|Tab|Alt|Control|Shift|Meta)/.test(e.code)
                    && !this.cancelKeys.p1.includes(e.code) && !this.cancelKeys.p2.includes(e.code)) { e.preventDefault(); TitleMenu.enterMenu(); return; }
                // Esc で閉じられるポップアップ（タイトルの選択肢）
                if (e.code === 'Escape') {
                    const l = this.layerOf(this.currentScreen());
                    if (l && l.esc) { e.preventDefault(); l.cancel(); return; }
                    if (l && l.start) { e.preventDefault(); l.start(); return; }
                }
                if (this.handleStart(e) || this.handleDetailCard(e)) { e.preventDefault(); return; }
                if (!this.currentScreen()) return;

                for (const playerId of ['p1', 'p2']) {
                    // マウスで選ぶ設定のプレイヤーは、キーで画面を動かさない
                    // （枠を出していないため、見えないカーソルが動いてしまう）
                    if (!settings.usesCursor(playerId)) continue;

                    const c = settings.current.controls[playerId];
                    let action = null;
                    if (e.code === c.l) action = 'left';
                    else if (e.code === c.r) action = 'right';
                    else if (e.code === c.u) action = 'up';
                    else if (e.code === c.d) action = 'down';
                    else if (this.confirmKeys[playerId].includes(e.code)) action = 'confirm';
                    else if (this.cancelKeys[playerId].includes(e.code)) action = 'cancel';

                    // 力士選択画面では、選んだ力士がいなければ取消の長押しでタイトルへ戻る
                    // （選んでいる時の取消は選び直しだけにして、戻る操作と重ならないようにする）
                    // タイトルでは取消の長押しでゲームを終了する
                    if (action === 'cancel' && this.holdsToLeave(this.currentScreen())
                        && !(this.isGridScreen(this.currentScreen()) && this.hasPicked(playerId))) this.startBackHold(playerId);

                    if (action && this.handle(playerId, action)) {
                        e.preventDefault();
                        return;
                    }
                }
            });
        window.addEventListener('keyup', (e) => {
                for (const playerId of ['p1', 'p2']) {
                    if (this.cancelKeys[playerId].includes(e.code)) this.stopBackHold(playerId);
                }
            });
        window.addEventListener('blur', () => { this.stopBackHold('p1'); this.stopBackHold('p2'); });

        // 画面が変わったら選択位置を初期化する
        let lastOverlay = null;
        let focusBeforeSettings = 0, settingsFocus = null;
        const watch = () => {
            const s = this.currentScreen();
            // 詳細カード・設定は元の画面に重なるだけなので、閉じた時はカーソル位置・選択位置を元に戻す
            const overlay = (s === 'modal' || s === 'settings') ? s : null;
            if (overlay !== lastOverlay) {
                // 設定の上に別の窓（操作設定など）が開いた時は、戻ったら同じボタンを選ぶ
                if (lastOverlay === 'settings' && this.isActive('settings-modal')) { settingsFocus = this.lastSettingsFocus; }
                else if (lastOverlay === 'settings') {
                    this.focus = focusBeforeSettings;
                    if (this._navScreen && !this.isGridScreen(this._navScreen)) this.paintButtons(this.buttonsOf(this._navScreen));
                }
                if (overlay === 'settings') {
                    if (settingsFocus === null) focusBeforeSettings = this.focus;
                    this.resetFor('settings');
                    if (settingsFocus !== null) { this.focus = settingsFocus; this.paintButtons(this.buttonsOf('settings')); }
                    settingsFocus = null;
                }
                lastOverlay = overlay;
            }
            if (s === 'settings') this.lastSettingsFocus = this.focus;
            if (!overlay && s !== this._navScreen) {
                this._navScreen = s;
                this._navChangedAt = performance.now();
                if (s) this.resetFor(s);
            }
            requestAnimationFrame(watch);
        };
        requestAnimationFrame(watch);
    },

    // ゲームパッドの入力は gamepad.js がキーイベントとして発行するため、
    // 上の keydown 監視がそのまま拾う。専用の受け口は不要。

    // ---------------------------------------------------------------
    // 力士の詳細（コントローラのセレクト／キーボードの Esc で開閉）
    // ---------------------------------------------------------------
    /**
     * 団体戦のアイコン欄の上に、詳細カードを開くボタンを案内する。
     * コントローラの人がいれば SELECT、キーボードだけなら Esc。
     * マウスだけの場合は軍配ボタンが出るので案内しない。
     */
    updateDetailHint() {
        const el = document.getElementById('team-detail-hint');
        if (!el) return;
        const cursorPlayers = ['p1', 'p2'].filter(p => settings.usesCursor(p));
        if (!cursorPlayers.length) { el.textContent = ''; return; }
        const usesPad = cursorPlayers.some(p => settings.inputModeOf(p) === 'gamepad');
        el.textContent = `力士の詳細を見る：${usesPad ? 'SELECT' : 'Esc'}`;
    },

    /**
     * セレクト（キーボードは Esc）：団体戦の力士選択ではカーソルを合わせた力士の詳細カードを開き、もう一度で技能の説明、さらに押すと閉じる。
     * 決定・取消ならいつでも閉じる。個人戦ではカードの技能の説明を開く・閉じる。
     * 処理した場合は true を返す。
     */
    handleDetailCard(e) {
        const overlay = document.getElementById('char-detail-overlay');
        const isDetail = e.code === (e.padPlayer ? GamepadInput.SELECT_CODE : 'Escape');
        if (overlay) {
            const closeKeys = ['Escape', GamepadInput.SELECT_CODE, ...this.confirmKeys.p1, ...this.confirmKeys.p2,
                               ...this.cancelKeys.p1, ...this.cancelKeys.p2];
            if (!closeKeys.includes(e.code)) return false;
            // まず技能の説明を出し、もう一度で閉じる
            const box = overlay.querySelector('.preview-box');
            if (isDetail && !box.classList.contains('show-skill') && game.ui.toggleSkill(box, true)) return true;
            overlay.remove();
            return true;
        }

        const screen = this.currentScreen();
        if (!isDetail || !this.isGridScreen(screen)) return false;
        // コントローラのセレクトは押した人のカーソル、キーボードの Esc は1Pのカーソルを使う
        const playerId = e.padPlayer
            || ['p1', 'p2'].find(p => settings.usesCursor(p));
        if (!playerId || !settings.usesCursor(playerId)) return false;
        // 個人戦：軍配が乗っているカード（無ければ自分のカード）の技能の説明を開く・閉じる
        if (screen === 'charSelect') return game.ui.toggleSkill(FreeCursor.cardOf(this.onlineSide() || playerId));

        const cell = this.gridCells()[this.cursor[playerId]];
        if (!this.isSelectable(cell) || parseInt(cell.dataset.id) === RANDOM_CHAR_ID) return false;
        teamGame.ui.showCharDetail(parseInt(cell.dataset.id));
        return true;
    },

    // ---------------------------------------------------------------
    // 取消の長押しで、力士選択画面はタイトルへ戻る・タイトルはゲーム終了
    // ---------------------------------------------------------------
    backHoldMs: 1500,
    _backHold: { p1: null, p2: null },   // 押し始めた時刻
    _backHoldRaf: null,

    /** 取消の長押しで画面を抜けられる画面か */
    holdsToLeave(screen) {
        return this.isGridScreen(screen) || screen === 'title';
    },

    /** そのプレイヤーが力士を選んでいるか（団体戦は枠に1人でも入っていれば） */
    hasPicked(playerId) {
        if (this.currentScreen() === 'teamSelect') {
            return teamGame.state.teams[playerId].some(id => id !== null);
        }
        return game.state.chars[playerId] !== null;
    },

    /** いま表示中の力士選択画面の「戻る」ボタン（タイトルでは「ゲーム終了」ボタン） */
    backButton() {
        const screen = this.currentScreen();
        if (screen === 'title') return document.querySelector(typeof TitleMenu !== 'undefined' && !TitleMenu.isAttract() ? '#start-screen .title-back-btn' : '#start-screen .quit-btn');   // メニューでは「タイトルへ」
        const screenId = (screen === 'teamSelect') ? 'team-select-screen' : 'char-select-screen';
        return document.querySelector(`#${screenId} .back-to-top-btn:not(.format-btn)`);
    },

    startBackHold(playerId) {
        if (this._backHold[playerId] !== null) return;
        this._backHold[playerId] = performance.now();
        if (!this._backHoldRaf) this._backHoldRaf = requestAnimationFrame(() => this._tickBackHold());
    },

    stopBackHold(playerId) {
        this._backHold[playerId] = null;
    },

    /** 長押しの進み具合を「戻る」「ゲーム終了」ボタンに紫で塗り、満ちたら押す */
    _tickBackHold() {
        this._backHoldRaf = null;
        const starts = ['p1', 'p2'].map(p => this._backHold[p]).filter(t => t !== null);
        const btn = this.backButton();
        const holdable = this.holdsToLeave(this.currentScreen());

        // 離した・画面が変わった場合は塗りを消して終わる
        if (!starts.length || !btn || !holdable) {
            if (!holdable) { this._backHold.p1 = null; this._backHold.p2 = null; }
            document.querySelectorAll('.back-to-top-btn.holding').forEach(b => {
                b.classList.remove('holding', 'hold-dark');
                b.style.removeProperty('--hold');
            });
            return;
        }

        const ratio = Math.min(1, (performance.now() - Math.min(...starts)) / this.backHoldMs);
        btn.classList.add('holding');
        btn.classList.toggle('hold-dark', ratio >= 0.5);   // 半分を超えたら文字を白くして読めるようにする
        btn.style.setProperty('--hold', `${(ratio * 100).toFixed(1)}%`);

        if (ratio >= 1) {
            this._backHold.p1 = null; this._backHold.p2 = null;
            btn.click();
            // ブラウザではゲーム終了で閉じられないことがあるので、塗りを戻しておく
            btn.classList.remove('holding', 'hold-dark');
            btn.style.removeProperty('--hold');
            return;
        }
        this._backHoldRaf = requestAnimationFrame(() => this._tickBackHold());
    },
};
