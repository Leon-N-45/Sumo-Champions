/**
 * GameManager Class
 * ゲーム進行、物理演算、入力管理を担当
 */
class GameManager {
    constructor() {
        this.state = {
            active: false,
            matches: 2,
            current: 1,
            wins: {p1:0, p2:0},
            chars: {p1:null, p2:null},
            deuce: true,
            inDecider: false,
            deciderRound: 0,
            tachiai: false,
            processingEnd: false,
            paused: false,
            isTransitioning: false
        };
        this.transitionTimer = 0;
        this.grapple = { active: false, master: null, slave: null };
        this.lastHit = null;
        this.deciderVoicePlayed = false;

        // 重複対策
        document.querySelectorAll('.rikishi').forEach(el => el.remove());

        if (typeof Player === 'undefined' || typeof AIController === 'undefined' || typeof UIManager === 'undefined') {
            alert("エラー: 必要なファイル(player.js, ai.js, ui.js)が読み込まれていません。");
            return;
        }

        this.ui = new UIManager(this);
        const controls = settings.current.controls;

        // SYSTEM_START_POS を適用
        const centerX = cfg('SYSTEM.CENTER_X', 600);
        const offset = cfg('SYSTEM.START_OFFSET', 250);

        const startP1 = centerX - offset;
        const startP2 = centerX + (offset - 130);

        this.p1 = new Player('p1', startP1, settings.current.controls.p1);
        this.p2 = new Player('p2', startP2, settings.current.controls.p2);

        this.aiP1 = new AIController();
        this.aiP2 = new AIController();
        // 入力の持ち方（オンライン対戦のため、勝敗に関わる入力はすべて1/60秒の刻みの中で読む）
        //   keys      : いま押されているキー（キーボード・ゲームパッドのイベントで更新）
        //   tapped    : 前の刻みから今までに「押された」キー。刻みの間で押して放した短い押しも拾うため
        //   frameKeys : この刻みで使う入力（両力士の操作キーだけ）。ゲームの計算はこれだけを見る
        //   prevFrameKeys : 1つ前の刻みの入力。押した瞬間（いなし等）の判定に使う
        this.keys = new Set();
        this.tapped = new Set();
        this.frameKeys = new Set();
        this.prevFrameKeys = new Set();
        this.autoAdvanceTimer = null;
        this.finalAdvanceTimer = null;

        // フレームレート制御用変数
        this.lastTime = 0;
        this.accumulator = 0;

        this.setupInputListeners();
        this.loop = this.loop.bind(this);
        requestAnimationFrame(this.loop);
        // 遠征中に画面の書き換え（requestAnimationFrame）が止まった時の代わり。
        // ウィンドウを切り替えた・最小化した時もゲームを進めて、相手を待たせない（アプリ版で効く）
        this.lastFrameAt = 0;
        this._watchdog = null;   // setOnlineWatchdog で、遠隔の取組の間だけ動かす
    }

    setupInputListeners() {
        window.addEventListener('keydown', e=>{
                if (settings.handleKeyDown(e)) return;
                if (e.code === 'Escape') { this.togglePauseMenu(); }
                if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code)) e.preventDefault();
                // 2P の「掴む」（はじめは Enter）：取組中は、選ばれているボタンを押してしまわないように
                if (this.inBoutInput() && (e.code === 'Enter' || e.code === 'NumpadEnter')) e.preventDefault();
                this.keys.add(e.code);
                (this._real || (this._real = new Set())).add(e.code);
                // 押した瞬間の操作（いなし等）は、ここでは実行せず次の刻みで処理する（sampleInput）。
                // 取組中以外（中断メニューの操作など）の押下は、取組の入力として数えない
                if (!e.repeat && this.inBoutInput()) this.tapped.add(e.code);
            });
        window.addEventListener('keyup', e=>{ this.keys.delete(e.code); if (this._real) this._real.delete(e.code); });
        // キーボード＋マウス：マウスのボタンも、キーと同じく「Mouse0（左）・Mouse1（真ん中）・Mouse2（右）」として押す。
        //   どのボタンが何の操作かは操作設定の割り当て（settings の binds.kbmouse）で決まる
        //   取組の画面が出ている間は、どこを押しても（画面の外の余白・下の欄も）。ボタンや、押して選ぶ所（下の欄の札・人形で稽古の能力）・小窓の上は除く
        const onField = e => {
            const gw = this.ui.els.wrapper;
            if (!gw || gw.style.display === 'none') return false;
            return !e.target.closest('button, a, input, select, textarea, label, .ctrl-switch, .kk-stat-pickable .sr-stat, #keiko-pop, #pause-menu, .modal, .popup');
        };
        window.addEventListener('mousedown', e => {
            if (settings.waitingForKey || !onField(e) || e.button > 4) return;
            if (e.button === 1) e.preventDefault();   // 真ん中のボタンで画面が流れないように
            const code = 'Mouse' + e.button;
            this.keys.add(code);
            (this._real || (this._real = new Set())).add(code);
            if (this.inBoutInput()) this.tapped.add(code);
        });
        window.addEventListener('mouseup', e => { const code = 'Mouse' + e.button; this.keys.delete(code); if (this._real) this._real.delete(code); });
        window.addEventListener('contextmenu', e => { if (onField(e)) e.preventDefault(); });
        window.addEventListener('blur', () => {
                this.keys.clear(); this.tapped.clear(); this._alias = {}; if (this._real) this._real.clear();
                this.p1.isCharging = false; this.p2.isCharging = false;
                SoundFX.updateCharge('p1', false, 0); SoundFX.updateCharge('p2', false, 0);
                SoundFX.updateInashi('p1', false); SoundFX.updateInashi('p2', false);
            });
        window.addEventListener('resize', ()=>this.ui.resize());
    }

    /** 取組の入力として数える時か（取組中・立ち合いの手を選ぶ間。中断メニューを開いている時は除く） */
    inBoutInput() {
        return (this.state.active || this.state.tachiai) && !this.state.paused;
    }


    /**
     * 「押した瞬間」に発生する操作（いなし・組み合い中の入力）を処理する。
     * キーボードのkeydownと、ゲームパッドのボタンが押された瞬間の
     * 両方から呼ばれるため、判定をここに集約している。
     */
    handleActionPress(code) {
        if (!this.state.active || this.state.paused) return;

        // 立ち合いで走っている間は操作できない
        if (this.p1.tachiaiRun || this.p2.tachiaiRun) return;
        if (this.grapple.active) {
            this.handleGrappleInput(code);
            return;
        }
        // CPU のいなしは updatePlayer の中で行う（遠征で CPU の操作が入力として届いた時に、二重にしない）
        if (code === this.p1.controls.u && !this.p1.isCPU) this.handleInashi(this.p1, this.p2);
        if (code === this.p2.controls.u && !this.p2.isCPU) this.handleInashi(this.p2, this.p1);
    }

    // ゲームパッドの入力は gamepad.js が実際のキーイベントとして発行するため、
    // 専用の受け口は設けていない（上の keydown / keyup がそのまま処理する）。

    /**
     * 1刻み分の入力を確定する（updatePhysics の最初に1回だけ呼ぶ）。
     * ゲームの計算は frameKeys だけを見るので、ここを差し替えればオンライン対戦の入力にもできる。
     * 前の刻みに無くて今の刻みにあるキーを「押した瞬間」として handleActionPress に渡す。
     */
    sampleInput() {
        // スマホの指のボタンを、この刻みのキーにする（js/ui/touch.js）
        if (typeof TouchPad !== 'undefined') TouchPad.beforeSample(this);
        const now = new Set(), has = c => this.keys.has(c) || this.tapped.has(c);
        // 組まれている間は、どのボタンも振りほどきの連打に数える（js/game/action_keys.js）
        [[this.p1, this.p2], [this.p2, this.p1]].forEach(([p, o]) => ActionKeys.names(this, p.id, p, o, has).forEach(n => now.add(p.controls[n])));
        this.tapped.clear();
        this.setFrameInput(now);
    }

    /** いなしをした印（決まり手「いなし」の判定用）を、決めた刻みの数だけ残して消す */
    tickActionTypes() {
        [this.p1, this.p2].forEach(p => {
            if (p.actionTypeTimer > 0 && --p.actionTypeTimer === 0) p.actionType = null;
        });
    }

    /**
     * CPUの先読み用の「お試し計算」。今の状態を保存してから fn を呼び、
     * fn の中で simStep を何刻み進めても、終わったら必ず元の状態に戻す。
     * お試し中（this.sandbox）は表示・音・勝負ありの演出を一切出さない。
     */
    runSandbox(fn) {
        if (typeof NetSim === 'undefined' || this.sandbox) return null;
        this.installSandboxGuards();
        const snap = NetSim.snapshot(this);
        const keep = {
            processingEnd: this.state.processingEnd, lastHit: this.lastHit, finisherHoldMs: this.finisherHoldMs,
            aiP1: this.aiP1, aiP2: this.aiP2,
            grappleInd: this.ui.els.grappleInd ? this.ui.els.grappleInd.style.display : null,
            cls1: this.p1.el.className, cls2: this.p2.el.className
        };
        this.sandbox = true;
        this.sandboxEnd = null;
        try { return fn(); }
        finally {
            this.sandbox = false;
            NetSim.restore(this, snap);
            this.state.processingEnd = keep.processingEnd;
            this.lastHit = keep.lastHit;
            this.finisherHoldMs = keep.finisherHoldMs;
            this.aiP1 = keep.aiP1; this.aiP2 = keep.aiP2;
            if (this.ui.els.grappleInd) this.ui.els.grappleInd.style.display = keep.grappleInd;
            this.p1.el.className = keep.cls1; this.p2.el.className = keep.cls2;
        }
    }

    /** お試し計算の間は、表示(ui)と音(SoundFX)の関数を何もしないようにする（最初の1回だけ仕掛ける） */
    installSandboxGuards() {
        if (this._sandboxGuarded) return;
        this._sandboxGuarded = true;
        const game = this;
        const guard = (obj) => {
            const names = new Set();
            for (let o = obj; o && o !== Object.prototype; o = Object.getPrototypeOf(o)) {
                Object.getOwnPropertyNames(o).forEach(n => {
                    const d = Object.getOwnPropertyDescriptor(o, n);
                    if (n !== 'constructor' && d && typeof d.value === 'function') names.add(n);
                });
            }
            names.forEach(n => {
                const f = obj[n];
                obj[n] = function (...args) {
                    if (game.sandbox) return /^play/.test(n) ? Promise.resolve() : undefined;
                    return f.apply(this, args);
                };
            });
        };
        guard(this.ui);
        if (typeof SoundFX !== 'undefined') guard(SoundFX);
    }

    /** この刻みの入力を決め、押した瞬間の操作を処理する */
    setFrameInput(now) {
        const prev = this.frameKeys;
        this.prevFrameKeys = prev;
        this.frameKeys = now;
        now.forEach(c => { if (!prev.has(c)) this.handleActionPress(c); });
    }

    togglePauseMenu() {
        // 力士選出画面〜取組結果画面の一連でのみ開ける。タイトルや各選択画面では開かない。
        const isActive = (id) => { const el = document.getElementById(id); return !!(el && el.classList.contains('active')); };
        if (isActive('start-screen') || isActive('char-select-screen') || isActive('team-select-screen') || isActive('create-screen')) return;
        // オンライン対戦では止められない（相手の画面は進み続けるため）
        if (typeof NetSim !== 'undefined' && NetSim.online) return;
        // 中断メニューから設定を開いている間は閉じない（設定が残ったまま取組が再開してしまう）
        if (isActive('settings-modal')) return;
        // 稽古の説明・できた！の窓が出ている間は、窓の方で閉じる（js/room/keiko.js）
        if (typeof Keiko !== 'undefined' && Keiko.popOpen()) return;

        const wrapper = document.getElementById('game-wrapper');
        const wrapperShown = !!(wrapper && wrapper.style.display && wrapper.style.display !== 'none');
        const secretActive = isActive('team-secret-screen');
        if (!wrapperShown && !secretActive) return;

        const menu = document.getElementById('pause-menu');
        this.state.paused = !this.state.paused;

        if(this.state.paused) {
            menu.classList.add('active');
            // 音を止める
            SoundFX.updateCharge('p1', false, 0); SoundFX.updateCharge('p2', false, 0);
            SoundFX.updateInashi('p1', false); SoundFX.updateInashi('p2', false);
        } else {
            menu.classList.remove('active');
        }
    }
    async waitForPause() {
        if (!this.state.paused) return;
        while (this.state.paused) await new Promise(r => setTimeout(r, 100));
    }

    goToCharSelect(m, seType = 'random'){
        if (typeof SoundFX !== 'undefined') SoundFX.unlockSelectBGM();

        if(this.state.isTransitioning) return Promise.resolve();
        this.state.isTransitioning = true;

        // トップ画面以外からの遷移ならアニメをオフにするフラグ（'silent' はメニューから・掛け声なし）
        const skipAnim = (seType !== 'random' && seType !== 'silent');

        if (seType !== 'none' && seType !== 'silent') {
            let soundFile = 'dosukoi';
            if (seType === 'random') {
                soundFile = SoundFX.pickTitleVoice();
            } else {
                soundFile = seType;
            }
            const audio = new Audio(`assets/se/${soundFile}.mp3`);
            if (typeof SoundFX !== 'undefined') audio.volume = SoundFX.voiceVolume;
            audio.play().catch(()=>{});
        }

        // 幕が閉じきった暗闇の中で画面を切り替え、開ききったら選ぶ画面の曲
        return Curtain.run(() => {
            this.ui.showCharSelect(m, skipAnim);
            const w = document.getElementById('select-scaling-wrapper');
            if (w) layoutSelectScreen(w);   // 外枠の位置が画面で変わることがあるので、開くたびに並べ直す
        }).then(() => {
            this.state.isTransitioning = false;
            CardDock.warmAll();
            if (typeof SoundFX !== 'undefined') SoundFX.playRandomSelectBGM();
        });
    }

    /**
     * 力士を選出する。
     *   options.silent : true なら選出ボイスを鳴らさない
     *                    （取組後に前回の力士を選び直して見せる時など）
     */
    selectChar(playerId, charId, options = {}) {
        // 遠征（オンライン対戦）：自分の側しか選べない。相手の側は相手から届いた時だけ変わる。
        // ランダムは端末ごとに抽選結果が変わってしまうので使えない
        const online = (typeof Online !== 'undefined' && Online.active);
        if (online && !options.fromNet) {
            // ランダムも使える（友人戦は部屋を作った側が開始の時に抽選、誰かと・公式戦は相手を探す時に抽選）
            if (playerId !== Online.side) return;
            // 公式戦は強さ50以下の力士だけ
            if (Online.official && charId !== null && charId !== RANDOM_CHAR_ID && !Online.officialOk(RIKISHI_DATA.find(d => d.id === charId))) {
                settings.showToast(`公式戦は強さ${Online.OFFICIAL_LIMIT}以下の力士だけ選べます`);
                return;
            }
        }
        // ランダムのマスは選んだ時点では力士を決めず、取組開始時に抽選する（startGame）。
        // 取組後に戻った時もランダムのまま見せるため、ランダムを選んだことを覚えておく
        this.state.chars[playerId] = charId;
        this.state.randomPicked = this.state.randomPicked || {};
        this.state.randomPicked[playerId] = (charId === RANDOM_CHAR_ID);

        // アイコンの選択状態更新
        document.querySelectorAll('.char-select-icon').forEach(icon => {
                if (playerId === 'p1') icon.classList.remove('p1-active');
                if (playerId === 'p2') icon.classList.remove('p2-active');
            });
        document.querySelectorAll('.char-select-icon').forEach(icon => {
                const id = parseInt(icon.dataset.id);
                if (this.state.chars.p1 === id) icon.classList.add('p1-active');
                if (this.state.chars.p2 === id) icon.classList.add('p2-active');
            });

        // 音声再生 (キャラ選択時)。ランダムは名前を明かさないので読み上げない
        if (charId !== null && charId !== RANDOM_CHAR_ID && !options.silent) {
            const data = RIKISHI_DATA.find(d => d.id === charId);
            if (data && data.voice) SoundFX.playVoice(data.voice);
        }

        this.ui.updatePreview(playerId, charId);
        // 遠征：自分で選んだ力士を相手に知らせる
        if (online && !options.fromNet) Online.sendSelect(charId, !!options.silent);

        // マウスで選んだ場合もカーソルを選出先へ合わせる。
        // 位置がずれたままだと、次にコントローラを触った時にカーソルが飛ぶ。
        if (typeof MenuNav !== 'undefined') MenuNav.syncCursorTo(playerId, charId);

        const p1Ready = this.state.chars.p1 !== null;
        const p2Ready = this.state.chars.p2 !== null;

        const container = document.getElementById('char-title-container'); // 親コンテナ
        const headerImg = document.getElementById('select-header-img');    // 画像
        const instrText = document.getElementById('select-instruction-text'); // テキスト

        // 遠征の誰でも戦・公式戦：自分の力士が決まれば準備完了（押すと相手を探す）
        const prepickNet = online && Online.prepick;
        if (prepickNet ? p1Ready : (p1Ready && p2Ready)) {
            // --- 【準備完了】 ---

            // 1. 親コンテナにクラス付与（これでCSSの黒帯などが発動）
            if (container) container.classList.add('torikumi-obi-mode');

            // 2. 画像変更 & エフェクトクラス付与 & クリックイベント
            if (headerImg) {
                headerImg.src = "assets/img/ui/heading_start.webp";
                headerImg.classList.add('ready-aura'); // CSSで定義したオーラアニメーション

                // クリックイベント（遠征では、部屋を作った側の設定で両者同時に始める）
                headerImg.onclick = () => {
                    if (prepickNet) Online.beginSearch();
                    else if (online) Online.requestStart();
                    else Stages.openPicker(() => this.startGame());   // 土俵を選んでから始める
                };
            }

            // 3. テキスト変更
            //    キーボードのみ・コントローラの人がいれば、1P側の決定で案内する
            if (instrText) {
                instrText.style = "";
                if (typeof MenuNav !== 'undefined') MenuNav.updateSelectGuide();
                else instrText.textContent = "↑ をクリックしてゲーム開始だ！";
            }

        } else {
            // --- 【選択中】 ---

            // 1. クラス削除
            if (container) container.classList.remove('torikumi-obi-mode');

            // 2. 画像リセット
            if (headerImg) {
                headerImg.src = "assets/img/ui/heading_select.webp";
                headerImg.classList.remove('ready-aura');
                headerImg.onclick = null;
            }

            // 3. テキストリセット
            //    キーボードのみ・コントローラの人がいれば、ドラッグの説明の代わりに
            //    決定・キャンセルのキー（ボタン）を案内する
            if (instrText) {
                instrText.style = "";
                if (typeof MenuNav !== 'undefined') MenuNav.updateSelectGuide();
                else instrText.textContent = "顔をドラッグして体にドッキングさせろ！";
            }

        }
        // 遠征：案内の文を「自分の力士を選べ／相手を待っています」に差し替える
        if (online) Online.updateSelectGuide();
    }

    // ---------------------------------------------------------------
    // 能力調整（個人戦の試験的なルール）
    // 全員の強さを50（コスト2）にそろえる。力士の得意・不得意（能力の高い低い）は残す。
    // ---------------------------------------------------------------
    /** 能力調整を使うか（個人戦の「相撲形式」で選ぶ。団体戦では使わない） */
    statAdjustOn() {
        if (this.keikoOn() || this.shusseOn()) return false;
        // 団体戦は団体戦の相撲形式の設定、個人戦は個人戦の設定
        if (this.state.isTeamMode) return !!document.getElementById('team-adjust-check')?.checked;
        return !!document.getElementById('adjust-check')?.checked;
    }

    /** 稽古（js/room/keiko.js）の取組の間か */
    keikoOn() { return typeof Keiko !== 'undefined' && Keiko.active; }
    /** 出世街道（js/room/shusse_basho.js）の取組の間か */
    shusseOn() { return typeof Shusse !== 'undefined' && Shusse.active; }

    /** 個人戦の勝星の字（出世街道は、その場所の○勝○敗） */
    winText(side) { return this.shusseOn() ? Shusse.boutRecord(side, this.state.wins) : this.state.wins[side] + '勝'; }

    /** 相撲形式の「ゲキセンモード」（お互いの体力を1にする） */
    oneHitOn() {
        if (this.keikoOn()) return !!(Keiko.lesson && Keiko.lesson.oneHit);   // 稽古は「ゲキセン」の時だけ
        if (this.shusseOn()) return false;
        return !!document.getElementById(this.state.isTeamMode ? 'team-onehit-check' : 'onehit-check')?.checked;
    }
    /** 相撲形式の「初手じゃんけん」（切ると立ち合いのじゃんけん無し。稽古はゲキセンの時だけ無し） */
    jankenOn() {
        if (this.keikoOn() || this.shusseOn()) return true;
        const el = document.getElementById(this.state.isTeamMode ? 'team-janken-check' : 'janken-check');
        return el ? el.checked : true;
    }
    /** 相撲形式の「ギノウ」（切ると技能が働かない） */
    skillsOn() {
        if (this.keikoOn()) return false;
        if (this.shusseOn()) return true;
        const el = document.getElementById(this.state.isTeamMode ? 'team-skill-check' : 'skill-check');
        return el ? el.checked : true;
    }

    /** 能力調整をかけた力士データ（元のデータは変えない） */
    adjustedChar(d) {
        if (!d || !this.statAdjustOn()) return d;
        // 実際の強さは 49〜51 だが、カードには 50 と出す
        const adj = adjustToStrength(d);
        return { ...d, ...adj, total: 50, 'コスト': 2 };
    }

    /** 能力調整を入れた・切った時：アイコンのコストとカードの能力を描き直す */
    onAdjustChanged() {
        this.ui.renderCharGrid();
        ['p1', 'p2'].forEach(pid => {
            if (this.state.chars[pid] !== null) this.ui.updatePreview(pid, this.state.chars[pid]);
        });
    }

    // 個人戦プレビューの CPU トグル切替（p1/p2 共通）
    toggleCPU(playerId, isCPU) {
        const container = document.getElementById(`preview-${playerId}`);
        if (isCPU) container.classList.add('cpu-active'); else container.classList.remove('cpu-active');
        this.ui.updatePreview(playerId, this.state.chars[playerId]);
    }

    kyujo() {
        if (this.keikoOn()) { Keiko.quit(); return; }   // 稽古は一覧へ戻る
        if (this.shusseOn()) { Shusse.onKyujo(); return; }   // 出世街道：その一番は不戦敗で、出世街道へ戻る
        if (typeof SoundFX !== 'undefined') { SoundFX.stopBGM(); if (SoundFX.stopVoices) SoundFX.stopVoices(); }
        if(this.autoAdvanceTimer) clearInterval(this.autoAdvanceTimer);
        if(this.finalAdvanceTimer) clearInterval(this.finalAdvanceTimer);

        if (this.currentRoundAudio) {
            this.currentRoundAudio.pause();
            this.currentRoundAudio = null;
        }

        this.state.active = false;
        this.state.tachiai = false;
        this.state.processingEnd = false;
        this.transitionTimer = 0;
        this.transitionAction = null;
        this.state.aborted = true;
        if (this.callHideTimer) clearTimeout(this.callHideTimer);
        if (this.ui) this.ui.resetCameraZoom(true);
        SoundFX.endFinisherAudio();
        this.finisherHoldUntil = 0;

        if (this.ui && this.ui.els) {
            if (this.ui.els.dayOverlay) this.ui.els.dayOverlay.classList.remove('visible', 'instant');
            if (this.ui.els.res) this.ui.els.res.classList.remove('visible');
        }

        if(this.state.paused) {
            setTimeout(() => {
                    const menu = document.getElementById('pause-menu');
                    if(menu) menu.classList.remove('active');
                    this.state.paused = false;
                }, 400);
        }

        const inTeamFlow = this.state.isTeamMode
            || (typeof window.teamGame !== 'undefined' && window.teamGame.state && window.teamGame.state.isSecretPhase);
        if (inTeamFlow) {
            // 休場を押した瞬間にボイスを鳴らす
            const audio = new Audio(`assets/se/denaoshitekoi.mp3`);
            if (typeof SoundFX !== 'undefined' && SoundFX.voiceVolume !== undefined) audio.volume = SoundFX.voiceVolume;
            audio.play().catch(()=>{});

            // 団体戦は団体戦の力士選択画面へ戻す（denaoshitekoiと重複しないよう選択音は鳴らさない）
            if (window.teamGame && typeof window.teamGame.goToTeamSelect === 'function') {
                window.teamGame.state.isTransitioning = false;
                window.teamGame.state.isSecretPhase = false;
                window.teamGame.goToTeamSelect('none');
            } else {
                console.error("teamGame.goToTeamSelectメソッドが未実装です！");
            }
        } else {
            // 個人戦の場合
            this.goToCharSelect('init', 'denaoshitekoi');
        }
    }

    rematch(){
        if(this.finalAdvanceTimer) clearInterval(this.finalAdvanceTimer);
        if(this.autoAdvanceTimer) clearInterval(this.autoAdvanceTimer);

        // 再戦時にBGMを停止し、ランダム抽選の履歴をリセットする
        if (typeof SoundFX !== 'undefined') {
            SoundFX.stopBGM();
            SoundFX.currentRandomBgm = null;
        }

        this.startGame();
    }

    startGame(){
        if (this.state.chars.p1 === null || this.state.chars.p2 === null) return;
        if (this.ui) this.ui.resetCameraZoom(true);
        if (this.ui && this.ui.resetControlsView) this.ui.resetControlsView();   // 下の欄は、どの取組もパラメータから
        // 個人戦でランダムを選んでいたら、ここで初めて力士を抽選する（団体戦は編成確定時に抽選済み）
        ['p1', 'p2'].forEach(pid => {
                if (this.state.chars[pid] === RANDOM_CHAR_ID) this.state.chars[pid] = pickRandomCharId();
            });
        // 勝ち抜きの2取組目以降（勝ち残りがいる）はBGMを止めず、1曲を流しっぱなしにする
        const isKachinukiContinue = (this.state.isTeamMode && typeof window.teamGame !== 'undefined'
            && window.teamGame.state.rule === 'kachinuki' && !!window.teamGame.state.kachinuki.carrySide);
        if (typeof SoundFX !== 'undefined' && !isKachinukiContinue) SoundFX.stopBGM();

        // 追加：最強のモーダル強制非表示ロジック
        const matchSelect = document.getElementById('match-count-select');
        if (matchSelect) {
            // パターン1: <dialog> タグなら正規の方法で閉じる
            const dialog = matchSelect.closest('dialog');
            if (dialog && typeof dialog.close === 'function') {
                dialog.close();
            } else {
                // パターン2: 右上の「×」ボタンを自動で探して疑似クリックする
                let p = matchSelect.parentElement;
                let closed = false;
                while(p && p.tagName !== 'BODY') {
                    const closeBtn = Array.from(p.querySelectorAll('button, .close-btn')).find(b => b.textContent.includes('×') || b.innerHTML.includes('×'));
                    if (closeBtn) {
                        closeBtn.click();
                        closed = true;
                        break;
                    }
                    p = p.parentElement;
                }
                // パターン3: それでもダメなら、画面に浮いている親枠を強制的に透明にする
                if (!closed) {
                    let parent = matchSelect.parentElement;
                    while (parent && parent.tagName !== 'BODY') {
                        const style = window.getComputedStyle(parent);
                        if (style.position === 'fixed' || style.position === 'absolute' || parent.classList.contains('modal-overlay')) {
                            parent.classList.remove('active', 'show', 'visible');
                            if (parent.style.display !== '') parent.style.display = 'none';
                            break;
                        }
                        parent = parent.parentElement;
                    }
                }
            }
        }
        this.p1.controls = settings.current.controls.p1;
        this.p2.controls = settings.current.controls.p2;
        this.ui.updateControlsDisplay();
        this.state.matches = parseInt(document.getElementById('match-count-select').value);
        this.state.deuce = document.getElementById('deuce-check').checked;
        this.state.stageChoice = Stages.readChoice(this);
        // 個人戦は新しい取組の始まり：ランダムの「前の一番」を忘れる（団体戦は団体戦の始まりで忘れる）
        if (!this.state.isTeamMode) Stages._lastRandom = null;

        // config.js で取組数を固定している場合は、画面の選択より優先する。過半数を先取した時点で決着するので優勝決定戦は使わない
        if (typeof FIXED_MATCH_COUNT === 'number' && FIXED_MATCH_COUNT > 0) {
            this.state.matches = FIXED_MATCH_COUNT;
            this.state.deuce = false;
        }
        // 遠征のランダムマッチ・公式戦は「先に二勝」の三番勝負
        // 公式戦は「先に二勝」。ランダムマッチは二番勝負＋優勝決定戦（取組数・決定戦の設定どおり）
        this.state.firstTo = (typeof Online !== 'undefined' && Online.active && Online.mode === 'official');

        if (this.state.isTeamMode) {
            this.state.matches = 1; // 団体戦は1取組ずつ進行する
            this.state.deuce = false;
        }
        // 遠征（オンライン対戦）で CPU を使えるのは友人戦だけ（CPU の操作は持ち主の端末が考えて送る）
        const onlineMatch = (typeof Online !== 'undefined' && Online.active);
        const cpuAllowed = !onlineMatch || Online.mode === 'friend';
        let p1IsCPU = cpuAllowed && (document.getElementById('cpu-toggle-p1')?.checked || false);
        let p2IsCPU = cpuAllowed && (document.getElementById('cpu-toggle-p2')?.checked || false);
        let p1Level = parseInt(document.getElementById('cpu-level-p1')?.value || 3);
        let p2Level = parseInt(document.getElementById('cpu-level-p2')?.value || 3);
        // 稽古：自分は人、相手は稽古相手（CPU）。取組数は決めず、土俵はふつう
        if (this.keikoOn()) {
            p1IsCPU = false; p2IsCPU = true; p2Level = Keiko.cpuLevel();
            this.state.matches = 99; this.state.deuce = false; this.state.stageChoice = 'normal';
        }
        // 出世街道：自分は人、相手は CPU（強さは難易度と相手の段）。15日のうちの1番。土俵はふつう
        if (this.shusseOn()) {
            p1IsCPU = false; p2IsCPU = true; p2Level = Shusse.applyBoutSettings(this).p2Level;
            this.state.matches = 15; this.state.deuce = false; this.state.stageChoice = 'normal';
        }
        // 団体戦：出場中の力士のスロット設定（人間/CPU・段位）で上書き
        if (this.state.isTeamMode && this.state.teamCPUOverride) {
            p1IsCPU = this.state.teamCPUOverride.p1.isCPU;
            p2IsCPU = this.state.teamCPUOverride.p2.isCPU;
            p1Level = this.state.teamCPUOverride.p1.level;
            p2Level = this.state.teamCPUOverride.p2.level;
        }
        // 能力調整（個人戦）を使う時は、強さ50にそろえた能力で戦う
        const p1Data = this.adjustedChar(RIKISHI_DATA.find(d=>d.id===this.state.chars.p1));
        const p2Data = this.adjustedChar(RIKISHI_DATA.find(d=>d.id===this.state.chars.p2));
        // 画像パスの補正
        const getImg = (img) => this.ui.getImagePath(img);
        const p1DataFixed = { ...p1Data, img: getImg(p1Data.img) };
        const p2DataFixed = { ...p2Data, img: getImg(p2Data.img) };

        this.p1.setData(p1DataFixed);
        this.p2.setData(p2DataFixed);
        this.p1.isCPU = p1IsCPU;
        this.p2.isCPU = p2IsCPU;
        // マウスは1つ：1P が CPU の時は、2P がキーボード＋マウスの割り当てを使える
        settings.syncControls(p1IsCPU);
        this.p1.controls = settings.current.controls.p1;
        this.p2.controls = settings.current.controls.p2;
        this.ui.updateControlsDisplay();
        this.p1.cpuLevel = p1Level;
        this.p2.cpuLevel = p2Level;
        this.state.current=1; this.state.wins={p1:0,p2:0}; this.state.inDecider = false;
        if (this.shusseOn() && Shusse.bout) this.state.current = Shusse.bout.day + 1;   // 出世街道：○日目の名前（初日・中日・千秋楽）
        this.state.history = [];   // 取組ごとの記録（リザルトの星取表。js/ui/result_screen.js）
        this.state.dcStart = (typeof DosuCoin !== 'undefined') ? DosuCoin.state().balance : 0;   // この試合でもらったドスコイン（リザルトでまとめて出す）
        this.state.deciderRound = 0;
        // 観戦を取組の途中から始める時：勝ち数などを、部屋を作った側の今の値にする（js/online/online.js の specLaunch）
        if (this.seriesOverride) {
            const o = this.seriesOverride;
            this.seriesOverride = null;
            this.state.current = o.current || 1;
            this.state.wins = { p1: (o.wins && o.wins.p1) || 0, p2: (o.wins && o.wins.p2) || 0 };
            this.state.inDecider = !!o.inDecider;
            this.state.deciderRound = o.deciderRound || 0;
            if (typeof Stages !== 'undefined') Stages._lastRandom = o.lastRandom || null;
        }
        this.state.aborted = false;
        this.deciderVoicePlayed = false;
        document.getElementById('p1-cpu-badge').style.display = p1IsCPU ? 'inline-block' : 'none';
        document.getElementById('p2-cpu-badge').style.display = p2IsCPU ? 'inline-block' : 'none';
        // 下の欄の顔の下の「そうさ」（カードと同じ：P1・P2・CPU）
        document.getElementById('p1-control-who').textContent = p1IsCPU ? 'CPU' : 'P1';
        document.getElementById('p2-control-who').textContent = p2IsCPU ? 'CPU' : 'P2';
        document.getElementById('p1-controls').classList.toggle('is-cpu', !!p1IsCPU);   // CPU はキーの説明だけ薄く（能力の数字はそのまま）
        document.getElementById('p2-controls').classList.toggle('is-cpu', !!p2IsCPU);
        // 体（身支度でまわしの色を変えていれば、その色の体）
        //   座った形（sit）・手をついた形（ready）の体も重ねて置いておく（ui.preparePoses）。取組の始めは sit から
        document.querySelector('#p1 .body-img').src = Dressing.bodySrc(bodyImageFile('p1', p1IsCPU, p1Data), p1Data.id, 'p1');
        document.querySelector('#p2 .body-img').src = Dressing.bodySrc(bodyImageFile('p2', p2IsCPU, p2Data), p2Data.id, 'p2');
        this.ui.preparePoses(this.p1, bodyImageFile('p1', p1IsCPU, p1Data), p1Data.id);
        this.ui.preparePoses(this.p2, bodyImageFile('p2', p2IsCPU, p2Data), p2Data.id);
        this.state.shikiri = true;
        this.updatePoses();

        // 追加：操作説明エリアに選択した顔画像を表示
        const p1FaceEl = document.getElementById('p1-control-face');
        if (p1FaceEl) { p1FaceEl.style.backgroundImage = `url('${IconFace.path(p1DataFixed.img)}')`; p1FaceEl.dataset.faceBg = p1FaceEl.style.backgroundImage; }   // faceBg：いつもの顔（boutFace で戻す）

        const p2FaceEl = document.getElementById('p2-control-face');
        if (p2FaceEl) { p2FaceEl.style.backgroundImage = `url('${IconFace.path(p2DataFixed.img)}')`; p2FaceEl.dataset.faceBg = p2FaceEl.style.backgroundImage; }

        this.ui.showGameScreen();
        // 遠征：下の欄に部屋名、相手の欄には相手の番付とレート
        if (onlineMatch) Online.paintMatchPanels();
        else if (this.ui._recHtml) ['p1', 'p2'].forEach(pid => this.ui.setRecordView(pid, null));   // 対面に戻ったら、ふだんの欄
        SoundFX.init();
        // 団体戦は「先鋒戦」画面で 1P→2P の順に顔・名前・ボイスを紹介してから開始する
        if (this.state.isTeamMode && typeof window.teamGame !== 'undefined' && window.teamGame.state.rule === 'kachinuki') {
            // 勝ち抜きは冒頭で全ポジションを発表済みのため、取組ごとの紹介は挟まずすぐ開始
            this.startMatch(true);
        } else if (this.state.isTeamMode && this.ui && typeof this.ui.playTeamIntro === 'function') {
            this.ui.playTeamIntro().then(() => this.startMatch(true));
        } else {
            this.startMatch(true);
        }
    }

    async startMatch(skipFadeIn = false){
        if(this.autoAdvanceTimer) { clearInterval(this.autoAdvanceTimer); this.autoAdvanceTimer = null; }
        // オンライン対戦：取組ごとに刻みの番号を0からやり直す（両者で同じ順に呼ばれる）
        if (typeof NetSim !== 'undefined' && NetSim.online) NetSim.nextBout();
        // 前の取組でとどめのズームが残っていれば、次の取組の前に戻す
        this.ui.resetCameraZoom(true);
        SoundFX.endFinisherAudio();
        this.finisherHoldUntil = 0;

        // エフェクト削除
        const stage = document.getElementById('stage');
        if(stage) stage.classList.remove('danger-left', 'danger-right');

        [this.p1, this.p2].forEach(p => {
                if(p.el) p.el.classList.remove('aura-yellow', 'aura-blue', 'stunned', 'stunned-plain', 'is-defeated', 'fall-left', 'fall-right');
                const body = p.el.querySelector('.rikishi-body');
                if(body) { body.style.filter = ''; body.style.transform = ''; }
            });

        this.ui.resetVisuals(this.p1, this.p2);
        // 頭の上の P1・P2・CPU の印：取組ごとに、はっきり見せてから半分の濃さへ（css/battle.css の tagFade をやり直す）
        document.querySelectorAll('.player-tag').forEach(t => { t.classList.remove('tag-gone'); t.style.animation = 'none'; void t.offsetWidth; t.style.animation = ''; });
        // 技能：この取組での能力の上下・抽選を決める（resetState の体力の計算にも入るので先に）
        if (typeof Skills !== 'undefined') { Skills.resetShown(); Skills.setupBout(this); }
        this.ui.holdStatRoll();   // 下の欄の能力は、「手を着いて」までは元の値で出しておく
        this.boutFace('reset');
        if (typeof Skills !== 'undefined') Skills.paintFaceIcons(this);   // 下の欄の顔アイコンの光り方も、暗転の間に
        this.boutFace('call');   // 顔が変わる力士は、暗転が明けて顔が見える時にはもう変えておく（技能の抽選は上の setupBout で済んでいる）
        this.p1.resetState(); this.p2.resetState();
        // 仕切りの間は画面を描き直さないので、HP のゲージ（特殊演出の光り方を含む）をここで新しくしておく
        this.ui.updateBar(this.p1, 'p1'); this.ui.updateBar(this.p2, 'p2');

        // 勝ち抜き：勝ち残った側は前の取組の「体力上限値」と「残HP」を引き継ぐ（残HPが20未満で勝った場合は20まで回復）
        if (this.state.isTeamMode && typeof window.teamGame !== 'undefined' && window.teamGame.state.rule === 'kachinuki') {
            const k = window.teamGame.state.kachinuki;
            if (k && k.carrySide) {
                const p = (k.carrySide === 'p1') ? this.p1 : this.p2;
                // 体力上限値（減った値）を引き継ぐ。initialMaxStamina（バー基準）は満タンのまま残す。
                if (k.carryMaxStamina && k.carryMaxStamina > 0) p.maxStamina = k.carryMaxStamina;
                let s = k.carryStamina;
                if (s < 20) s = 20;                       // 残HP20未満で勝ったら20まで回復
                if (p.maxStamina < s) p.maxStamina = s;    // 上限が回復値を下回らないように引き上げる
                p.stamina = s;
            }
        }

        // ゲキセンモード：お互いの体力を1に（勝ち抜きの引き継ぎより後で）
        if (this.oneHitOn()) [this.p1, this.p2].forEach(p => { p.stamina = 1; p.maxStamina = 1; p.initialMaxStamina = 1; });

        // 立ち合いの位置：体格によらず、前の足先がちょうど仕切り線に乗る所（Player.updateSize で決めた initialX）
        const centerX = cfg('SYSTEM.CENTER_X', 600);
        const offset = cfg('SYSTEM.START_OFFSET', 250);
        [this.p1, this.p2].forEach(p => { p.baseX = p === this.p1 ? centerX - offset : centerX + (offset - 130); p.updateSize(); p.x = p.initialX; });

        this.p1.reversalActive = false;
        this.p2.reversalActive = false;

        // ロックフラグのリセット
        this.p1.uLock = false;
        this.p2.uLock = false;

        this.p1.inashiStumble = 0; this.p1.stumbleDir = 0;
        this.p2.inashiStumble = 0; this.p2.stumbleDir = 0;
        this.p1.inashiTimer = 0; this.p2.inashiTimer = 0;
        this.p1.buchiHold = this.p2.buchiHold = false; this.p1.lagHit = this.p2.lagHit = false;   // ぶちかまし・投げの後の隙の印も消す
        SoundFX.updateInashi('p1', false); SoundFX.updateInashi('p2', false);

        this.grapple = { active: false, master: null, slave: null };
        // 体のポーズ（updatePoses）：取組の始めから立ち合いまでは座る（勝った後の座りはやめる）
        this.state.shikiri = true;
        [this.p1, this.p2].forEach(p => { p.sonkyo = false; p.tachiaiHeld = false; p.tachiaiGo = 0; });
        this.updatePoses();
        this.state.processingEnd = false;
        this.lastHit = null;
        this.keys.clear(); this.tapped.clear();
        // この一番のステージ（ランダムなら一番ごとに決め直す）
        Stages.setup(this);

        this.aiP1.reset(); this.aiP2.reset();
        this.aiP1.aiKeys.clear(); this.aiP2.aiKeys.clear();

        this.ui.els.grappleInd.style.display = 'none';

        // 勝星表示（団体戦はチームの勝星、個人戦は個人の勝星）
        if (this.state.isTeamMode && typeof window.teamGame !== 'undefined') {
            this.ui.els.p1Wins.textContent = window.teamGame.state.teamWins.p1 + '勝';
            this.ui.els.p2Wins.textContent = window.teamGame.state.teamWins.p2 + '勝';
        } else {
            this.ui.els.p1Wins.textContent = this.winText('p1');
            this.ui.els.p2Wins.textContent = this.winText('p2');
        }

        const resOverlay = document.getElementById('result-overlay');
        resOverlay.classList.remove('final-mode', 'visible');
        document.getElementById('match-info').innerHTML = '';
        document.getElementById('kimarite-display').textContent = '';
        document.getElementById('win-message').textContent = '';

        const nextBtn = document.getElementById('next-btn');
        nextBtn.style.display = 'inline-block'; nextBtn.disabled = false;

        this.ui.els.call.style.display='block'; this.ui.els.call.textContent = '';
        this.ui.setGyojiImage('hakkeyoi');
        this.ui.els.gyoji.classList.remove('flipped');
        this.ui.els.gyoji.style.transform = 'scaleX(1)';
        if (this.ui.resetGyojiPos) this.ui.resetGyojiPos();

        // 稽古（js/room/keiko.js）：○日目・掛け声は飛ばして、すぐ稽古の取組へ
        if (this.keikoOn()) { this.ui.els.dayOverlay.classList.remove('visible', 'instant'); Keiko.onMatchReady(this); return; }

        const roundName = this.getRoundName();
        const isKachinuki = (this.state.isTeamMode && typeof window.teamGame !== 'undefined' && window.teamGame.state.rule === 'kachinuki');
        if (isKachinuki) {
            // 勝ち抜きは発表を冒頭で済ませているため、ラウンド表示や演出待機を挟まず、暗転を解いてすぐ試合開始する
            if (this.state.aborted) return;
            this.ui.els.dayOverlay.classList.remove('visible');
            await this.waitForPause();
            if (this.state.aborted) return;
        } else {
        if (!skipFadeIn) {
            this.ui.els.dayOverlay.textContent = roundName;
            this.ui.els.dayOverlay.classList.add('visible');
        }

        // 修正: 最初の試合ならラウンド名に関わらず必ず拍子木を鳴らす
        const isFirstMatch = (roundName === "初日" || (this.state.current === 1 && !this.state.isTeamMode && !this.state.inDecider));

        if (isFirstMatch) {
            this.currentRoundAudio = new Audio('assets/se/hyoshigi.mp3');
            if (typeof SoundFX !== 'undefined') this.currentRoundAudio.volume = SoundFX.seVolume !== undefined ? SoundFX.seVolume : 1.0;
            this.currentRoundAudio.play().catch(()=>{});

            // 一戦設定（千秋楽）は拍子木の終了を待たず、表示と同時にボイスを再生（ラグ解消）
            if (roundName === "千秋楽") {
                await this.playRoundVoice('sennsyuuraku.mp3', 2000);
            } else {
                await wait(2500);
            }
        }
        else if (roundName === "中日" || roundName === "中堅戦") {
            if (roundName === "中日") await this.playRoundVoice('nakabi.mp3', 2000);
            else await wait(2000);
        }
        else if (roundName.startsWith("優勝決定戦") || roundName === "代表戦") {
            if (!this.deciderVoicePlayed && roundName.startsWith("優勝決定戦")) {
                await this.playRoundVoice('yuusyouketteisen.mp3', 2000);
                this.deciderVoicePlayed = true;
            }
            else { await wait(2000); }
        }
        else if (roundName === "千秋楽" || roundName === "大将戦") {
            if (roundName === "千秋楽") await this.playRoundVoice('sennsyuuraku.mp3', 2000);
            else await wait(2000);
        }
        else { await wait(2000); }

        // 追加: 演出待機中に休場されていたら処理を消滅
        if (this.state.aborted) return;

        await this.waitForPause();
        if (this.state.aborted) return; // 休場チェック

        this.ui.els.dayOverlay.classList.remove('visible'); await wait(500);

        await this.waitForPause();
        if (this.state.aborted) return; // 休場チェック
        }

        if (typeof SoundFX !== 'undefined') {
            SoundFX.playRandomBGM();
        }
        // 取組前の掛け声。5つから同じ確率（各20%）で選ぶ
        const startCalls = [ { id: 'mattanashi', text: '待ったなし！' }, { id: 'kamaete', text: '構えて！' }, { id: 'tewotuite', text: '手を着いて！' }, { id: 'koshiwooroshite', text: '腰を下ろして！' }, { id: 'zikanippai', text: '時間いっぱい！' } ];
        const selectedCall = startCalls[Math.floor(Math.random() * startCalls.length)];
        // 団体戦の暗幕(maku)演出中は、幕が引け切ってから開始コールを出す
        await this.waitForCurtain();
        if (this.state.aborted) return;
        // 団体戦では幕の裏でトーストが出てしまうため、幕が引けてから曲名表示を出し直す
        if (this.state.isTeamMode && typeof SoundFX !== 'undefined' && SoundFX.currentTrackName && this.ui.showBGMToast) {
            this.ui.showBGMToast(SoundFX.currentTrackName);
        }
        this.ui.els.call.innerHTML = selectedCall.text;
        if (typeof Skills !== 'undefined') Skills.announce(this);   // 技能のバッジ（「手を着いて」の時から取組の間ずっと出す）
        this.ui.revealStatRoll();   // 少し後に、下の欄の能力を技能を入れた値へ回す（変わった欄が光る）
        this.boutFace('call');
        this.keys.clear(); this.tapped.clear();
        await SoundFX.playVoice(selectedCall.id);

        // 追加: 音声再生後にも休場チェック
        if (this.state.aborted) return;

        await this.waitForPause();
        if (this.state.aborted) return;

        // 立ち合いのじゃんけん：選んだ手・経過を空にする
        this.p1.clearGrabState(); this.p2.clearGrabState();
        this.state.tachiai = true;
        this.state.active = false;
        this.ui.draw(this.p1, this.p2);
    }
    /**
     * 取組の中で顔を変える力士。取組の顔と、下の欄（操作・能力）の顔アイコンを同じに変える
     *   雑魚ら説く：仕切り（手を着いて！など）の間は kotozakura2、立ち合いからは kotozakura（身支度の特殊スキンの時も）
     *   稀勢の里：仕切りの間、今日の顔色で能力が下がっていれば kisenosato2、上がっていれば kisenosato3。立ち合いからいつもの顔
     *   高嶺の花：オーガ・モード（鬼の形相）が働いている取組は、仕切りから終わりまで takanohana2（体の色もその顔に合わせる）
     *   拓ノ海：賭け狂いの出目が全部の組み合わせの上の1/3なら nabata3、下の1/3なら nabata2（取組の終わりまで。Skills.betResult）
     * phase：'reset'＝取組の準備（いつもの顔に戻す）／'call'＝仕切りの掛け声／'start'＝立ち合い
     */
    boutFace(phase) {
        const skillOn = typeof Skills !== 'undefined' && Skills.on && !this.sandbox;
        const tone = p => skillOn ? Skills.toneOf(p, e => e.src === p) : 'neutral';   // 自分の技能で上がったか下がったか
        [this.p1, this.p2].forEach(p => {
            const base = p && p.faceBg;
            if (!p || !p.elHead || !base) return;
            const is = file => base.includes('/' + file);
            const koto = is('kotozakura.png') || is('kotozakura2.png');   // 特殊スキン（kotozakura2）の時も同じに
            let face = null;   // null はいつもの顔
            if (phase === 'call') {
                if (koto) face = 'kotozakura2.png';
                else if (is('kisenosato.png')) { const t = tone(p); face = t === 'down' ? 'kisenosato2.png' : t === 'up' ? 'kisenosato3.png' : null; }
                else if (is('takanohana.png') && tone(p) === 'up') face = 'takanohana2.png';
                else if (is('nabata.png') && skillOn) face = { hit: 'nabata3.png', miss: 'nabata2.png' }[Skills.betResult(p)] || null;
            } else if (phase === 'start') {
                if (koto) face = 'kotozakura.png';
                else if (!is('kisenosato.png')) return;   // 高嶺の花などはそのまま
            }
            const swap = (el, from) => {
                if (!el || !from) return;
                const want = face ? from.replace(/[^/'"]+\.png/, face) : from;
                if (el.style.backgroundImage !== want) el.style.backgroundImage = want;
            };
            swap(p.elHead, base);
            const icon = document.getElementById(p.id + '-control-face');
            swap(icon, icon && icon.dataset.faceBg);
            // 高嶺の花の鬼の形相：体の肌も顔（takanohana2）の色に。取組の準備で、先に塗った絵を作っておく
            if (is('takanohana.png')) {
                const ogre = 'assets/img/faces/takanohana2.png';
                if (phase === 'reset') { this.ui.recolorBody(p, null); this.ui.warmBody(p, ogre); }
                else if (phase === 'call') this.ui.recolorBody(p, face ? ogre : null);
            }
        });
    }

    /**
     * 優勝の画面の秒読み。ボタンに「label (n)」と出し、0 になった時か押した時に onDone。
     * 中断メニューを開いている間は止まる。戻り値はタイマー（呼んだ側の finalAdvanceTimer に入れる）。「力士選択へ」は 20 秒、ほかの「戻る」は 5 秒
     */
    startFinalCountdown(btn, label, onDone, seconds = (label === '力士選択へ' ? 20 : 5)) {
        let count = seconds;
        let timer = null;
        const done = () => { clearInterval(timer); onDone(); };
        if (btn) { btn.onclick = done; btn.textContent = `${label} (${count})`; }
        timer = setInterval(() => {
            if (this.state.paused) return;
            count--;
            if (count > 0) { if (btn) btn.textContent = `${label} (${count})`; }
            else done();
        }, 1000);
        return timer;
    }

    /** 遠隔の取組中だけ、画面の書き換えが止まった時の代わりにゲームを進める（ウィンドウを切り替えた・最小化した時） */
    setOnlineWatchdog(on) {
        if (on && !this._watchdog) {
            this._watchdog = setInterval(() => {
                if (performance.now() - this.lastFrameAt > 60) this.frame(performance.now());
            }, 1000 / 60);
        }
        if (!on && this._watchdog) { clearInterval(this._watchdog); this._watchdog = null; }
    }

    waitForCurtain() {
        return new Promise((resolve) => {
                const curtain = document.getElementById('transition-curtain');
                if (!curtain || !curtain.classList.contains('active')) { resolve(); return; }
                let waited = 0;
                const iv = setInterval(() => {
                        waited += 50;
                        if (!curtain.classList.contains('active') || waited > 2000) { clearInterval(iv); resolve(); }
                    }, 50);
            });
    }
    async playRoundVoice(file, waitTime) {
        // 再生するAudioを変数に保持する
        this.currentRoundAudio = new Audio(`assets/se/${file}`);
        if (typeof SoundFX !== 'undefined') this.currentRoundAudio.volume = SoundFX.voiceVolume;   // 設定の「ボイス」の音量
        try {
            await new Promise((resolve) => {
                    this.currentRoundAudio.onended = resolve;
                    this.currentRoundAudio.onerror = resolve;
                    this.currentRoundAudio.play().catch(resolve);
                });
        } catch (e) { await wait(waitTime); }
    }

    loop(timestamp){
        requestAnimationFrame(this.loop);
        this.frame(timestamp);
    }

    /** 1回分の画面の更新（計算を必要な刻みだけ進めて描く） */
    frame(timestamp){
        this.lastFrameAt = performance.now();

        // 初回呼び出し時の初期化
        if (!this.lastTime) this.lastTime = timestamp;
        const deltaTime = timestamp - this.lastTime;
        this.lastTime = timestamp;

        // ポーズ中はここでリターン（時間が進まない）
        if (this.state.paused) {
            this.accumulator = 0;
            this.ui.draw(this.p1, this.p2);
            if (this.p1.animClass) this.p1.el.classList.add(this.p1.animClass);
            if (this.p2.animClass) this.p2.el.classList.add(this.p2.animClass);
            return;
        }

        // 修正：タイマー＆アクション実行処理
        if (this.state.processingEnd && this.transitionTimer > 0) {
            // 必殺技のとどめの動きを見せている間は、待ち時間を進めない
            if (this.finisherHoldUntil && performance.now() < this.finisherHoldUntil) {
                // まだ待つ
            } else {
                this.finisherHoldUntil = 0;
                this.transitionTimer--; // 1フレーム減らす
            }

            // 時間が来たら...
            if (this.transitionTimer <= 0) {

                // 予約されたアクションがあれば実行（例：endRound）
                if (this.transitionAction) {
                    this.transitionAction();
                    this.transitionAction = null; // 実行したら空にする
                }
                // アクションがない場合はデフォルトで次へ（念のため）
                else {
                    this.nextMatch();
                }
                return;
            }
        }

        // 固定タイムステップ (150FPS = 6.66ms) 高リフレッシュレートの挙動を再現
        const FIXED_STEP = 1000 / 60;

        // 経過時間を蓄積（最大100msでキャップして、タブ切り替え復帰時などの「死の螺旋」を防ぐ）
        this.accumulator += Math.min(deltaTime, 100);

        // 蓄積した時間が固定ステップ以上ある限り、ロジックを回す
        let steps = 0;
        // 画面の書き換え（約16.7ミリ秒ごと）と計算の刻みは、わずかにずれる。
        // ずれで「このフレームは計算しない」が起きると、その分だけ操作の反応が1フレーム遅れるので、
        // 1.5ミリ秒までの不足は待たずに計算する（足りない分は次に持ち越すので、速さは変わらない）
        const STEP_SLACK = 1.5;
        while (this.accumulator >= FIXED_STEP - STEP_SLACK) {
            this.updatePhysics(); // ロジック更新メソッドを分離
            this.accumulator -= FIXED_STEP;

            steps++;
            if (steps >= 20) { // 安全装置: ステップ数が増えるため上限を緩和
                this.accumulator = 0;
                break;
            }
        }

        // 描画処理 (Render)
        // ロジックの状態に関わらず、現在の状態を描画する
        if (this.state.active) {
            this.ui.draw(this.p1, this.p2);
            this.updateVisualEffects();
            if (this.p1.animClass) this.p1.el.classList.add(this.p1.animClass);
            if (this.p2.animClass) this.p2.el.classList.add(this.p2.animClass);
        } else if (!this.state.tachiai) {
            // 試合終了後など（立ち合い待機中以外）
            SoundFX.updateCharge('p1',0); SoundFX.updateCharge('p2',0);
            this.ui.draw(this.p1, this.p2);
            this.updateVisualEffects();
            if (this.p1.animClass) this.p1.el.classList.add(this.p1.animClass);
            if (this.p2.animClass) this.p2.el.classList.add(this.p2.animClass);
        }
        // 立ち合い中(tachiai=true)は入力待ちで画面更新の必要がないため描画スキップ（元の挙動準拠）
        this.updatePoses();
        // 下の欄の能力の数字（技能・キモチ・ギャクテンで動く）。暴走列車の上下は、立ち合いのじゃんけんが終わる（当たって手が決まる）まで隠す
        this.ui.updateStatRoll(this.p1, this.p2, this.state.active && !this.p1.tachiaiRun && !this.p2.tachiaiRun);
        // ステージの仕掛け（座布団・シーソーの傾きなど）の見た目
        if (this.stageFx) Stages.render(this);
    }

    // 物理・ゲームロジックのみを行うメソッド（1フレーム分の処理）
    updatePhysics() {
        if (this.ui.els.wrapper.style.display === 'none') return;
        // オンライン対戦中は、刻みの進め方（相手の入力待ち・巻き戻し）を NetSim に任せる
        if (typeof NetSim !== 'undefined' && NetSim.online) { NetSim.tick(this); return; }
        // この刻みの入力を確定（押した瞬間の操作もここで処理される）
        this.sampleInput();
        this.simStep();
    }

    /**
     * 1刻み分のゲームの計算。入力は setFrameInput / sampleInput で先に決めておくこと。
     * オンライン対戦の巻き戻し（同じ刻みを計算し直す）でもこれを呼ぶので、
     * ここから先では時計・乱数・キーを直接読まないこと（勝敗に関わらない見た目だけは可）。
     */
    simStep() {
        // がっぷり四つの間は、タイリョク・タメはそのまま止める（目押しの勝負だけ）
        const g = this.grapple;
        const freeze = (g.active && g.mutual) ? [this.p1, this.p2].map(p => [p.stamina, p.maxStamina, p.charge]) : null;
        this.simStepInner();
        // リザルトの成績：取組の長さ・いちばん溜まった量（立ち合いの後だけ）
        if (this.state.active && !this.state.tachiai) {
            this.p1.stT = (this.p1.stT || 0) + 1;
            [this.p1, this.p2].forEach(p => { const c = Math.round(p.charge || 0); if (c > (p.stCharge || 0)) p.stCharge = c; });
        }
        // （この刻みで目押しの勝負が決まった時は戻さない：負けた方のタメを 0 にするため）
        if (freeze && g.active && g.mutual) [this.p1, this.p2].forEach((p, i) => { [p.stamina, p.maxStamina, p.charge] = freeze[i]; });
    }

    simStepInner() {
        this.tickActionTypes();
        // 技能「一つ上の次元」：二人とも体力が減らない（毎刻み、満タンに戻す）
        if (typeof Skills !== 'undefined' && Skills.immortal(this)) {
            [this.p1, this.p2].forEach(p => { p.maxStamina = p.initialMaxStamina; p.stamina = p.initialMaxStamina; });
        }
        if (this.state.tachiai) {
            // 立ち合いのじゃんけん：「手を着いて」の後、掴む（つかみ：掴むキー・クリック）・かわす（変化：↑。中では 'inashi'）・ぶつかる（ぶつかり：相手の方へ。ぶちかましの体）から1つ選ぶと手をつく。
            //   ぶつかりは中では 'buchi' のまま（CPU・遠征の記録と同じ名前）
            // 選んだ手は相手には見せない。10秒何も選ばなかった力士は 'none'（相手に向かって歩くだけで、どの手にも負ける）。
            // 選んだ手は力士に覚えておくので、遠征で入力が少し遅れて届いても同じになる
            // ゲキセンモードはじゃんけん無し：どれかの操作キーを押すと手をつき（'ready'）、二人とも手をついたら離れた所から始める（時間切れは無い）
            const noJanken = this.oneHitOn() || !this.jankenOn();
            [[this.p1, this.p2], [this.p2, this.p1]].forEach(([p, opp]) => {
                p.tachiaiT = (p.tachiaiT || 0) + 1;
                if (p.tachiaiPick) return;
                if (noJanken) {
                    if (p.isCPU ? p.tachiaiT >= (p.id === 'p1' ? 40 : 55) : Object.values(p.controls).some(c => c && this.frameKeys.has(c))) p.tachiaiPick = 'ready';
                    return;
                }
                if (p.isCPU) {
                    // CPU は少し間をおいて選ぶ（相手の選んだ手は見ない）
                    if (p.tachiaiT >= (p.id === 'p1' ? 40 : 55)) p.tachiaiPick = this.cpuTachiaiPick(p, opp);
                } else {
                    const c = p.controls, k = this.frameKeys;
                    const fwd = p.x < opp.x ? c.r : c.l;   // 相手の方へのキー
                    if (c.g && k.has(c.g)) p.tachiaiPick = 'grab';
                    else if (k.has(c.u)) p.tachiaiPick = 'inashi';
                    else if (k.has(fwd)) p.tachiaiPick = 'buchi';
                }
                if (!p.tachiaiPick && p.tachiaiT >= this.TACHIAI_PICK_FRAMES) p.tachiaiPick = 'none';
            });
            let p1Ready = !!this.p1.tachiaiPick, p2Ready = !!this.p2.tachiaiPick;
            // 体のポーズ：手を選んだら手をつく（何も選ばなかった力士は手をつかない。updatePoses）
            this.p1.tachiaiHeld = p1Ready && this.p1.tachiaiPick !== 'none';
            this.p2.tachiaiHeld = p2Ready && this.p2.tachiaiPick !== 'none';
            // 二人とも決まったら、TACHIAI_GO_FRAMES だけ構えを見せてから立ち合う
            if (this.p1.tachiaiGo > 0 || (p1Ready && p2Ready)) {
                this.p1.tachiaiGo = (this.p1.tachiaiGo || 0) + 1;
                p1Ready = p2Ready = this.p1.tachiaiGo > TACHIAI_GO_FRAMES;
            }
            if (p1Ready && p2Ready) {
                this.p1.tachiaiGo = 0;
                this.state.tachiai = false;
                this.state.shikiri = false;
                this.state.active = true;
                // お互いに向かって走っていき、当たったところで選んだ手を使う（tachiaiRunStep）
                this.p1.tachiaiRun = noJanken ? null : this.p1.tachiaiPick;
                this.p2.tachiaiRun = noJanken ? null : this.p2.tachiaiPick;
                // 手を選んだボタンを押したままでも、取組が始まってすぐ組む・いなすが出ないように（一度放してから）
                [this.p1, this.p2].forEach(p => { p.gLock = true; p.uLock = true; });
                this.boutFace('start');
                // 立ち合いが成立したら、頭の上の P1・P2・CPU の印を消す（次の取組の始めにまた出す）
                //   今の濃さから消していく（いったん濃く戻らないように）
                document.querySelectorAll('.player-tag').forEach(t => { t.style.setProperty('--tag-from', getComputedStyle(t).opacity); t.classList.add('tag-gone'); });
                this.ui.setGyojiImage('nokotta');
                this.ui.els.call.textContent = 'のこった！';
                SoundFX.playVoice('nokotta');
                this.ui.startGyojiCalls(() => this.state.active && !this.state.paused);

                // 変更: 非表示タイマーを変数に保存する
                if (this.callHideTimer) clearTimeout(this.callHideTimer);
                this.callHideTimer = setTimeout(() => this.ui.els.call.style.display = 'none', 800);
            } else return;
        }

        if(!this.state.active) return;

        const staminaMaxDecay = cfg('STAMINA.MAX_DECAY', 0.02);

        const getDecayMod = (p) => {
            if (!p.spiritActive) return 1.0;
            const spirit = p.baseStats.spirit || 5;
            return Math.max(0.1, 1.5 - (spirit * 0.1));
        };

        this.p1.maxStamina = Math.max(1, this.p1.maxStamina - (staminaMaxDecay * getDecayMod(this.p1)));
        this.p2.maxStamina = Math.max(1, this.p2.maxStamina - (staminaMaxDecay * getDecayMod(this.p2)));
        this.p1.stamina = Math.min(this.p1.stamina, this.p1.maxStamina);
        this.p2.stamina = Math.min(this.p2.stamina, this.p2.maxStamina);

        let p1AIKeys = null;
        let p2AIKeys = null;
        // 遠征（友人戦）の CPU は、その CPU の持ち主の端末が考えた操作が入力として届く
        const netCpu = typeof NetSim !== 'undefined' && NetSim.online && !this.sandbox;
        if(this.p1.isCPU) p1AIKeys = netCpu ? this.cpuKeysFromInput(this.p1) : this.aiP1.think(this.p1, this.p2, this.grapple);
        if(this.p2.isCPU) p2AIKeys = netCpu ? this.cpuKeysFromInput(this.p2) : this.aiP2.think(this.p2, this.p1, this.grapple);

        const x0 = [this.p1.x, this.p2.x];
        const c0 = [this.p1.charge, this.p2.charge];   // この刻みの始めの溜めゲージ（溜めなかった方は後で少し減らす）
        if (this.grapple.active) {
            this.updateGrappleState(p1AIKeys, p2AIKeys);
        } else if (this.p1.tachiaiRun || this.p2.tachiaiRun) {
            // 立ち合い：お互いに向かって走り、当たったら選んだ手で決める（この間は操作できない）
            this.tachiaiRunStep();
        } else {
            this.updatePlayer(this.p1, this.p2, this.p1.controls, p1AIKeys);
            this.updatePlayer(this.p2, this.p1, this.p2.controls, p2AIKeys);
            // トランポリンで高さが大きく違う時は、ぶつからずに飛び越える
            if (!Stages.noContact(this)) this.physics();
        }
        // 溜めゲージ：この刻みで溜めなかった方は、少しずつ減る（満タンで溜めボタンを握っている間は減らさない）
        const decay = cfg('CHARGE.DECAY', 0.2);
        [this.p1, this.p2].forEach((p, i) => { if (p.charge > 0 && !p.isCharging && p.charge <= c0[i]) p.charge = Math.max(0, p.charge - decay); });
        // HP が 1 になったら、溜めていた分も無くなる（タメ技で決められない。無防備の相手にぶつかる・いなす・掴むで決める）
        [this.p1, this.p2].forEach(p => { if (p.charge > 0 && this.noChargeAt1(p)) { p.charge = 0; p.isCharging = false; SoundFX.updateCharge(p.id, false, 0); } });
        // ステージの仕掛け（氷の滑り・座布団・トランポリン・シーソー）
        Stages.step(this, x0);
        if (typeof Skills !== 'undefined' && this.state.active && !this.state.processingEnd) Skills.tick(this);   // 至福の時間

        this.checkStaminaEvents();
        this.checkWin();
    }

    /** この刻みの入力のうち、その力士の操作キーだけを取り出す（遠征の CPU 用） */
    cpuKeysFromInput(p) {
        const out = new Set();
        Object.values(p.controls).forEach(c => { if (this.frameKeys.has(c)) out.add(c); });
        return out;
    }

    /**
     * HP が残り 1（回復できない HP の上限も 1）で溜められないか。一時的に 1 になって戻る時は溜められる。
     * 相撲形式のゲキセンモード（初めから HP 1）も同じく溜められない
     */
    noChargeAt1(p) { return p.maxStamina <= 1 && p.stamina <= 1; }

    checkStaminaEvents() {
        // 組まれた直後の「がっぷり四つにできる」猶予（startGrapple）
        if (this.p1.gripGrace > 0) this.p1.gripGrace--;
        if (this.p2.gripGrace > 0) this.p2.gripGrace--;
        if (this.p1.recoveryDelay > 0) this.p1.recoveryDelay--;
        if (this.p2.recoveryDelay > 0) this.p2.recoveryDelay--;
        if (this.p1.chargeLock > 0) this.p1.chargeLock--;
        if (this.p2.chargeLock > 0) this.p2.chargeLock--;
    }

    // game.js の updatePlayer メソッド

    updatePlayer(p, opp, k, aiKeys) {
        // --- 1. スタン（気絶）のカウント処理 ---
        if (p.stun > 0) {
            p.stun--;
            // HP1 で技を外した時のスキ（plainStun）は、色を変えずに揺らすだけ
            p.el.classList.add(p.plainStun ? 'stunned-plain' : 'stunned');
            SoundFX.updateCharge(p.id, 0);

            // 追加: スタン中は「いなし音」を確実に止める
            SoundFX.updateInashi(p.id, false);

            // フラグはオフにする
            p.isPushing = false;
            p.isCharging = false;
            p.wantsFwd = false;

            // 修正: ここで return せず、下の「クールタイム処理」へ進ませます！
            // これにより、気絶中もクールタイムが正しく消化されます。
        } else {
            p.el.classList.remove('stunned', 'stunned-plain');
            p.plainStun = false;
        }

        // ミス硬直（操作不能）の処理
        if (p.miss > 0) {
            p.miss--;
            // 操作不能なので、フラグ類はオフにする
            p.isPushing = false;
            p.isCharging = false;
            p.wantsFwd = false;
            SoundFX.updateCharge(p.id, false, 0);

            // ※ここではreturnせず、下の入力監視を通してから return するように変更！
        }

        const press = code => p.isCPU ? aiKeys?.has(code) : this.frameKeys.has(code);
        // 溜めボタンを押しているか。ゲージは放しても残るため、必殺技（ぶちかまし・掴み投げ）は
        // 「溜めボタンを押している間」だけ出せるようにする
        p.holdingCharge = !!press(k.d);

        const stats = p.getStats(opp);
        const hitDist = contactDist(p, opp);   // 体の横幅で決まる触れる距離（config.js）
        // 跳んでいて高さが大きく違う時は触れていない（トランポリン・走り幅跳びで相手を飛び越えられるように）
        const isTouching = Math.abs(p.x - opp.x) <= hitDist && !Stages.heightApart(p, opp);
        const facingRight = p.x < opp.x;
        const dir = facingRight ? 1 : -1;
        if (p.grabBan > 0) p.grabBan--;   // 振りほどかれた後、掴めるようになるまでの残り

        // --- 2. クールタイム・物理リバウンド処理 (気絶中も実行される必要がある) ---
        if (p.cooldown > 0) {
            p.grabT = 0;   // はじかれたら組みに出ていた動きもやめる
            const friction = Stages.friction(this, cfg('PHYSICS.FRICTION', 0.85));
            p.x += p.rebound;
            p.rebound *= friction;
            p.cooldown--;
            if (p.cooldown <= 0) { p.clashBounce = false; p.buchiHold = false; p.lagHit = false; }   // ぶちかまし・投げの後の隙も終わり
            SoundFX.updateCharge(p.id, 0);
            if (Math.abs(p.rebound) < 0.1) p.rebound = 0;
            if (p.cooldown <= 0) p.knocked = false;
            return; // 物理挙動中なので、ここで入力処理は打ち切り
        }

        // 【重要】入力状態の監視とロック更新を「硬直チェックの前」に行う
        // これにより、硬直中であっても「キーが押され続けている」状態を追跡し続けられるため、
        // 硬直明けに「新規の入力」と誤認して暴発するのを防ぐことができる。

        // 組む：押した瞬間だけ（押しっぱなしで続けて出さない）
        const rawG = !!(k.g && press(k.g));
        const triggerG = rawG && !p.gLock;
        p.gLock = rawG;

        const rawInputU = p.isCPU ? false : press(k.u);
        let triggerU = false;

        if (rawInputU) {
            if (!p.uLock) {
                triggerU = true; // 押した瞬間だけ true
                p.uLock = true;
            }
        } else {
            p.uLock = false; // 離したらロック解除
        }

        // --- 3. 気絶・ミス硬直中の入力ブロック ---
        // ここで初めてリターンする
        if (p.stun > 0 || p.miss > 0) {
            p.grabT = 0;
            return;
        }

        // いなされた後のよろけ（人も CPU も。よろけている間は動けない）
        if (p.inashiStumble > 0) {
            // 上の番付ほど、俵の手前で踏ん張ってよろけを止める（踏ん張れるかは、いなされた時に決めてある）
            if (p.stumbleBrake && this.edgeRoom(p, p.stumbleDir) < 12) {
                p.inashiStumble = 0;
                if (!this.sandbox && !(typeof NetSim !== 'undefined' && NetSim.online && NetSim.resim)) this.ui.stopOttoto(p);
                return;
            }
            // 流れる速さは、はじめ速く、だんだん止まる（最初の stumbleMoveN 刻みで stumbleDist px。残りはその場で立て直す間）
            const i = (p.stumbleLen || p.inashiStumble) - p.inashiStumble, n = p.stumbleMoveN || p.stumbleLen || 1;
            if (i < n) p.x += (2 * (p.stumbleDist || 0) / n) * (1 - (i + 0.5) / n) * p.stumbleDir;
            p.inashiStumble--;
            p.isPushing = false; p.isCharging = false; p.wantsFwd = false;
            if (p.inashiStumble === 0 && p.grabPendingStun > 0) { p.stun = p.grabPendingStun; p.plainStun = true; p.grabPendingStun = 0; }
            return;
        }

        if (p.inashiTimer > 0) {
            if (p.inashiTimer === 1 && p.inashiFree) p.inashiFree = false;   // 立ち合いのいなし同士：空振りの罰は無し
            else if (p.inashiTimer === 1) {
                const missPenalty = cfg('STAMINA.MISS_PENALTY', 20);

                // 修正: HPが1より大きい時のみダメージ計算・表示を行う
                if (p.stamina > 1) {
                    p.stamina = Math.max(1, p.stamina - missPenalty);
                    this.ui.showDamage(p, missPenalty);
                }

                const recoveryWait = cfg('STAMINA.RECOVERY_DELAY', 200);
                p.recoveryDelay = recoveryWait;

                // 修正: メッセージ削除 & スタン適用
                if (p.pendingStun > 0) {
                    p.stun = p.pendingStun; p.plainStun = true;
                    p.pendingStun = 0;
                    // メッセージ表示 (this.ui.msg) は削除
                }
            }
            p.inashiTimer--;
            SoundFX.updateInashi(p.id, true);
            return;
        } else {
            SoundFX.updateInashi(p.id, false);
        }

        // --- 組む：シュッと前に出て掴みにいき、届かなければシュッと戻る（その戻りが後隙） ---
        if (p.grabT > 0) { this.updateGrabLunge(p, opp, stats, dir); return; }
        if (triggerG && !Stages.heightApart(p, opp) && !(p.grabBan > 0) && !(p.inashiTimer > 0)) {   // いなしの間は掴めない
            // 溜め満タンで溜めボタンを押しながらなら、組まずに投げ（掴み投げ。届かなければ空振り）
            if (p.charge >= p.nageNeed() && p.holdingCharge) { this.handleInashi(p, opp); return; }
            // 歩きながら出したか（外した時：止まって出した→シュッと戻る／歩きながら→おっとっとと前へ流れる）
            p.grabMove = press(k.r) || press(k.l);
            p.grabPendingStun = 0;
            this.updateGrabLunge(p, opp, stats, dir);
            return;
        }

        let wantsFwd = false; let wantsBack = false;
        if (p.isCPU) {
            const keyFwd = facingRight ? k.r : k.l; const keyBack = facingRight ? k.l : k.r;
            wantsFwd = press(keyFwd); wantsBack = press(keyBack);
        } else {
            const inputR = press(k.r); const inputL = press(k.l);
            if (facingRight) { wantsFwd = inputR; wantsBack = inputL; } else { wantsFwd = inputL; wantsBack = inputR; }
        }
        p.wantsFwd = wantsFwd;

        // --- プレイヤーのいなし入力 (スタミナ不足ならミス) ---
        // 上キー入力があり、かつ動ける状態なら

        // 技能「走り幅跳び」：いなしの代わりにジャンプ。いなしの受付・空振りの自傷ダメージは無し
        const longJumper = Skills.has(p, '走り幅跳び');
        if (triggerU && longJumper) this.handleInashi(p, opp);
        const nageReady = p.charge >= p.nageNeed() && p.holdingCharge;   // 掴み投げを出す時は、HP が少なくてもミスにしない
        if (triggerU && !longJumper && !nageReady && p.cooldown <= 0 && !p.isPushing && !p.isCharging) {
            // ミスになるスタミナ閾値（設定値またはデフォルト15）
            const missThresh = 15;

            // スタミナ不足でミスになる場合
            if (p.stamina < missThresh) {
                const missPenalty = cfg('STAMINA.MISS_PENALTY', 20);

                p.miss = 60; // 長期間の操作不能（灰色になる）
                // 体力は1にする（0にすると、いなしただけで負けてしまうため）
                p.stamina = Math.min(p.stamina, 1);

                // いなし音を「即座に停止(true)」し、ミス音を鳴らす
                SoundFX.updateInashi(p.id, false, true);
                SoundFX.playTone('miss');

                return; // ここで処理を終わらせる（いなし状態にはならない）
            }

            // スタミナ充分で成功（いなし開始）
            p.inashiTimer = cfg('ACTION.INASHI_DURATION_BASE', 20);

            // いなし音を開始
            SoundFX.updateInashi(p.id, true);
            return;
        }

        if (p.isCPU && press(k.u)) {
            this.handleInashi(p, opp);
            if (p.inashiTimer > 0) return;
        }

        // HP が 1 の時は溜められない（noChargeAt1）
        const canCharge = p.chargeLock === 0 && !this.noChargeAt1(p);
        let charging = press(k.d) && canCharge;

        if (charging) {
            const techRate = cfg('STATUS.TECH_CHARGE_RATE', 0.25);
            let gain = (cfg('CHARGE.BASE_GAIN', 0.3)) * (1 + (stats.tech - 5) * techRate);
            // 溜めながら横に動いている間は、ゲージの増え方を遅くする（溜め移動が強すぎるため）
            const isMoving = (wantsFwd && !wantsBack && !isTouching) || wantsBack;
            if (isMoving) gain *= cfg('ACTION.CHARGE_MOVE_GAIN_RATE', 0.5);
            p.charge = Math.min(100, p.charge + gain);

            const costVal = cfg('STAMINA.CHARGE_COST', 0.5);
            if (p.stamina > 1) p.stamina = Math.max(1, p.stamina - (isTouching ? costVal : costVal * 0.5));
        }
        // 溜めボタンを放しても、ゲージは0に戻さずその量のまま残す
        // （ぶちかまし・掴み投げで使った時や、スタミナ切れの時だけ減る）
        p.isCharging = charging;
        SoundFX.updateCharge(p.id, charging, p.charge);

        const speedBase = cfg('ACTION.SPEED_BASE', 2.8);
        const recoverMove = cfg('STAMINA.RECOVER_MOVE', 0.1);
        const recoverIdle = cfg('STAMINA.RECOVER_IDLE', 0.3);

        p.isPushing = false;
        p._walkDir = wantsFwd && !wantsBack ? (isTouching ? 0 : 1) : (wantsBack ? -1 : 0);   // 見た目だけ：すり足の絵（walkPose）
        if (wantsFwd && !wantsBack) {
            p.isPushing = true;
            const spd = (charging ? speedBase * 0.3 : speedBase) * (1 + (stats.speed - 5) * 0.15);
            if (!isTouching) {
                p.x += spd * dir;
                if (!charging && p.recoveryDelay <= 0) {
                    p.stamina = Math.min(p.maxStamina, p.stamina + recoverMove);
                }
            } else {
                p.stamina = Math.max(0, p.stamina - (cfg('STAMINA.PUSH_COST', 0.3)));
            }
        } else if (wantsBack) {
            const spd = (speedBase * BACK_SPEED_RATE) * (1 + (stats.speed - 5) * 0.15);
            p.x -= spd * dir;
            if (!isTouching && !charging && p.recoveryDelay <= 0) {
                p.stamina = Math.min(p.maxStamina, p.stamina + recoverMove);
            }
        } else if (!charging && p.recoveryDelay <= 0) {
            p.stamina = Math.min(p.maxStamina, p.stamina + recoverIdle);
        }
    }

    // ---------------------------------------------------------------
    // 組む（つかみ）
    //   押すと、シュッと前に出て手を伸ばし、届けば掴んで寄りになる。届かなければシュッと戻る（戻りと少しの間が後隙）。
    //   ハヤサ：前に出るのが速い／ギジュツ：手の届く距離が長い／チカラ：掴んだ後の寄る力（掴めるかには効かない）
    //   掴み＞ぶつかり（前に出てくる相手も掴める）、掴み＞いなし（いなしを構えている相手も掴める）。
    //   ぶつかりは、組みに出た後の戻り（後隙）を狙ってはじく
    // ---------------------------------------------------------------
    /** その力士の組む動きの長さ（刻み）と距離。数値はスプレッドシートの GRAB で変えられる */
    grabSpec(p, stats) {
        // ハヤサが高いほど、出る・戻る・戻ってからの間がみな短い（1 上がるごとに GRAB.SPEED_TIME_RATE ずつ短く）
        const k = Math.max(0.35, Math.min(1.6, 1 - (stats.speed - 5) * cfg('GRAB.SPEED_TIME_RATE', 0.12)));
        const fr = (v, lo) => Math.max(lo, Math.round(v * k));
        return {
            out: fr(cfg('GRAB.OUT_BASE', 9), 3),       // 前に出る
            hold: fr(cfg('GRAB.ACTIVE', 6), 3),        // 手を伸ばしている（ここまでに届けば掴める）
            back: fr(cfg('GRAB.BACK', 10), 4),         // シュッと戻る
            // 届かなかった（空振り）時、戻ってから動けない間。大きなスキ（ハヤサが高いほど少し短い）
            rest: fr(cfg('GRAB.WHIFF_RECOVER', 32), 12),
            // 前に出る距離（px）。ギジュツが高いほど遠くまで出る
            dist: Math.max(20, cfg('GRAB.LUNGE_DIST', 45) + (stats.tech - 5) * cfg('GRAB.LUNGE_TECH_RATE', 8)),
            reach: Math.max(3, cfg('GRAB.REACH_BASE', 15) + (stats.tech - 5) * cfg('GRAB.REACH_TECH_RATE', 3))   // 体が触れる所からさらに届く距離
        };
    }

    /**
     * おっとっと（いなされた時・歩きながらつかみを外した時の共通）。dir の向きへ moveN 刻みで dist px 流れ（はじめ速く、だんだん止まる）、
     * そのあと rest 刻みその場で立て直す。その間は動けない。見た目（体を傾ける）は ui.ottoto で、流れる長さに合わせる
     */
    startStumble(p, dir, moveN, dist, rest) {
        moveN = Math.max(1, Math.round(moveN));
        p.stumbleDir = dir; p.stumbleMoveN = moveN; p.stumbleDist = dist;
        p.stumbleLen = moveN + Math.max(0, Math.round(rest || 0));
        p.inashiStumble = p.stumbleLen; p.stumbleBrake = false;
        if (!this.sandbox && !(typeof NetSim !== 'undefined' && NetSim.online && NetSim.resim)) this.ui.ottoto(p, dir, moveN * 1000 / 60, p.stumbleLen * 1000 / 60);
    }

    /** 組みに出ている（手を伸ばしている）最中か。この間に届けば掴める */
    isGrabbing(p, extra = 0) {
        if (!(p.grabT > 0)) return false;
        const L = this.grabSpec(p, p.getStats(p === this.p1 ? this.p2 : this.p1));
        return p.grabT <= L.out + L.hold + extra;
    }

    /** 組む動きを1刻み進める（押した刻みから。updatePlayer） */
    updateGrabLunge(p, opp, stats, dir) {
        const L = this.grabSpec(p, stats);
        p.grabT++;
        p.isPushing = false; p.isCharging = false; p.wantsFwd = false;
        SoundFX.updateCharge(p.id, false, p.charge);
        const t = p.grabT, reachEnd = L.out + L.hold;
        // 掴み損ねた（手を伸ばし終えても届かなかった）：自分に GRAB.WHIFF_DAMAGE のダメージ（HP は 1 より下げない）
        if (t === reachEnd + 1) {
            SoundFX.playTone('miss');   // 掴みの空振りの音
            // HP1 で外した時は、いなしを外した時と同じ大きなスキ（動き終わってから 120 刻み動けない）
            p.grabPendingStun = p.stamina <= 1 ? 120 : 0;
            const dmg = cfg('GRAB.WHIFF_DAMAGE', 10);
            if (dmg > 0 && p.stamina > 1) {
                p.stamina = Math.max(1, p.stamina - dmg);
                p.recoveryDelay = cfg('STAMINA.RECOVERY_DELAY', 200);
                if (!this.sandbox && !(typeof NetSim !== 'undefined' && NetSim.online && NetSim.resim)) this.ui.showDamage(p, dmg);
            }
        }
        if (t <= L.out) p.x += (L.dist / L.out) * dir;                         // シュッと前へ
        else if (t > reachEnd && p.grabMove) {
            // 歩きながら外した：戻らずに、いなされた時と同じ「おっとっと」で前へ流れる（GRAB.WHIFF_STUMBLE_DIST px を GRAB.WHIFF_STUMBLE_FRAMES 刻みで）。
            //   流れ終わってからも、戻る＋後隙の分だけ動けない
            p.grabT = 0;
            this.startStumble(p, dir, cfg('GRAB.WHIFF_STUMBLE_FRAMES', 30), cfg('GRAB.WHIFF_STUMBLE_DIST', 70), L.back + L.rest - cfg('GRAB.WHIFF_STUMBLE_FRAMES', 30));
            return;
        }
        else if (t > reachEnd && t <= reachEnd + L.back) p.x -= (L.dist / L.back) * dir;   // シュッと戻る
        if (t <= reachEnd) { if (this.tryGrab(p, opp, L.reach)) return; }

        if (t >= reachEnd + L.back + L.rest) {
            p.grabT = 0;
            if (p.grabPendingStun > 0) { p.stun = p.grabPendingStun; p.plainStun = true; p.grabPendingStun = 0; }
        }
    }

    /** physics の最初：組みに出ている力士が届いていれば掴む（二人同時ならがっぷり四つ） */
    checkGrabs() {
        for (const [p, o] of [[this.p1, this.p2], [this.p2, this.p1]]) {
            if (!this.isGrabbing(p)) continue;
            if (this.tryGrab(p, o, this.grabSpec(p, p.getStats(o)).reach)) return true;
        }
        return false;
    }

    /** ぶちかましの構え（physics でぶつかった時にぶちかましが出る状態）か */
    isBuchiStance(p) {
        return p.charge >= p.buchiNeed() && p.holdingCharge && p.isPushing && !(p.cooldown > 0) && !(p.stun > 0) && !(p.grabT > 0);
    }

    /** 届いていれば掴んで寄りにする。掴んだら true */
    tryGrab(p, opp, reach) {
        if (opp.isDefeated || opp.isThrown || this.state.processingEnd || Stages.heightApart(p, opp)) return false;
        if (Math.abs(p.x - opp.x) > contactDist(p, opp) + reach) return false;
        // ぶちかましを構えて（溜め十分・溜めボタンを押しながら前へ）来る相手は掴めない。そのままぶつかって、ぶちかましを受ける
        if (this.isBuchiStance(opp)) return false;
        // 歩きながらの掴みは、いなしを構えた相手にいなされる（止まって出した掴みは、いなしにも勝つ）
        if (p.grabMove && opp.inashiTimer > 0 && !opp.isDefeated) {
            p.grabT = 0;
            this.triggerInashiSuccess(opp, p);
            this.checkWin();
            return true;
        }
        // 相手も組みに出ていた（出し終わって GRAB.MUTUAL_GRACE 刻みの間も）→ がっぷり四つ
        const mutual = this.isGrabbing(opp, cfg('GRAB.MUTUAL_GRACE', 8));
        // 技能「逃げ足」の力士がいる時は組まずに、押してはじく
        if (!Skills.canGrapple(this, p, opp)) { p.grabT = 0; this.pushOpponent(p, opp); return true; }
        // 掴まれた側の構え（いなし）・よろけ・弾かれ中の動きは、ここで止める
        [p, opp].forEach(x => {
            x.grabT = 0; x.cooldown = 0; x.rebound = 0; x.knocked = false; x.stun = 0; x.miss = 0; x.inashiStumble = 0;
            x.inashiTimer = 0; x.inashiFree = false; SoundFX.updateInashi(x.id, false);
        });
        this.startGrapple(p, opp, mutual);
        return true;
    }

    // ---------------------------------------------------------------
    // 寄りの中：寄る・寄り返す・膠着・振りほどき（updateGrappleState から）
    // ---------------------------------------------------------------
    /** 前を押している力士の「寄る力」（1刻みに動かす量）。前の寄りの速さと同じ式 */
    yoriForce(p, st, other) {
        const spdBase = cfg('ACTION.SPEED_BASE', 2.8);
        const grpSpdRate = cfg('STATUS.GRAPPLE_SPD_RATE', 0.5);
        // 寄る力は、自分と相手のチカラの差で決める（同じなら 1 倍。差 1 ごとに GRAB.YORI_DIFF_RATE。GRAB.YORI_MIN〜YORI_MAX 倍）
        const oppPower = other.getStats(p).power;
        const mul = Math.max(cfg('GRAB.YORI_MIN', 0.3), Math.min(cfg('GRAB.YORI_MAX', 2.0), 1 + (st.power - oppPower) * cfg('GRAB.YORI_DIFF_RATE', 0.15)));
        let v = (p.isCharging ? spdBase * 0.3 : spdBase * grpSpdRate) * mul;
        // 相手が溜めていても、こちらの寄る力は変わらない（溜めは無防備になる代わりに、あとで強く押すのに使う：updateGrappleState）
        // 技能：低重心（寄られる側。寄り・がっぷり四つで、相手の寄る速さが75%）
        v *= Skills.yoriMul(this, other);
        if (p.maxStamina <= 20 && !p.isCharging && other.maxStamina <= 20 && !other.isCharging) v = Math.max(v * 3.0, 2.5);
        return v;
    }

    /** 膠着の間、スタミナが減るほど寄る力が落ちる（先にばてた方が寄られる） */
    yoriStaminaRate(p) {
        const r = p.initialMaxStamina > 0 ? p.stamina / p.initialMaxStamina : 1;
        return 0.6 + 0.4 * Math.max(0, Math.min(1, r));
    }

    /**
     * 上の「寄り！」の文字（画面だけ）。寄っている側 master のタイリョクのゲージの色。
     *   がっぷり四つの時は出さない（ミニゲームの表示だけ）
     */
    setYoriText(master) {
        const t = this.ui.els.grappleInd && this.ui.els.grappleInd.querySelector('.yori-text');
        if (!t) return;
        t.textContent = this.grapple.mutual ? '' : '寄り！';
        t.style.color = master ? (master.id === 'p1' ? '#3b82f6' : '#ef4444') : '';   // タイリョクのゲージと同じ色（ui.updateBar）
    }

    /**
     * 振りほどきの連打を1刻み分数える（組まれた側。がっぷり四つなら二人とも）。満タンで離れたら true。
     *   1回押すごとに GRAB.ESCAPE_TAP_BASE ＋ HP × GRAB.ESCAPE_TAP_HP_RATE たまり、毎刻み GRAB.ESCAPE_DECAY 減る。
     *   寄られている最中（相手が前を押している）は、たまる量が GRAB.ESCAPE_PUSHED_RATE 倍（寄りに来た側が有利に）。
     *   真ん中から寄られた時、HP が多ければ土俵際（約1.6秒）でぎりぎり抜けられ、ばてている（HP 40 ほど）と抜けられない
     *   組んだ直後の止まる間（pause）も数える（離れるのは止まり終わってから）
     */
    escapeTap(p, wantsBack, m, pause = false, pushed = false) {
        let tap = wantsBack && !p.backLock;
        p.backLock = wantsBack;
        if (p === m && !this.grapple.mutual) return false;
        // 連打の上限：数えた連打から GRAB.ESCAPE_TAP_GAP 刻みの間の連打は数えない（1秒に 60÷GAP 回まで。連射機能でも同じ）
        if (p.tapGap > 0) { p.tapGap--; tap = false; }
        if (tap) p.tapGap = Math.max(0, cfg('GRAB.ESCAPE_TAP_GAP', 6) - 1);
        if (tap) p.escape = (p.escape || 0) + (cfg('GRAB.ESCAPE_TAP_BASE', 6) + Math.max(0, p.stamina) * cfg('GRAB.ESCAPE_TAP_HP_RATE', 0.06)) * (pushed ? cfg('GRAB.ESCAPE_PUSHED_RATE', 0.8) : 1);
        if (pause) { p.escape = Math.min(p.escape || 0, 99); return false; }
        p.escape = Math.max(0, (p.escape || 0) - cfg('GRAB.ESCAPE_DECAY', 0.25));
        if (p.escape >= 100) { this.breakGrapple(p); return true; }
        return false;
    }

    /** 振りほどいて離れる（p が振りほどいた側） */
    breakGrapple(p) {
        const other = this.grapple.master === p ? this.grapple.slave : this.grapple.master;
        this.endGrapple();
        const away = (p.x < other.x) ? -1 : 1;
        const rb = cfg('GRAB.ESCAPE_REBOUND', 7);
        p.rebound = away * rb; other.rebound = -away * rb * 0.6;
        p.cooldown = other.cooldown = cfg('GRAB.ESCAPE_COOLDOWN', 14);
        // 振りほどかれた側は、しばらく掴みに行けない（抜けてもすぐ掴み直される繰り返しを防ぐ）
        other.grabBan = cfg('GRAB.ESCAPED_NO_GRAB', 75);
        p.escape = 0; other.escape = 0;
        SoundFX.playHit(false);
    }

    // ---------------------------------------------------------------
    // 立ち合いのじゃんけん
    //   つかみ＞いなし（構えた所を掴む）／ぶちかまし＞つかみ（掴みに来た所を弾き飛ばし、硬直させる）／いなし＞ぶちかまし（かわす）
    //   何も選ばなかった（'none'）は、どの手にも負ける。あいこ：つかみ同士＝がっぷり四つ、ぶちかまし同士＝大激突、
    //   いなし同士＝二人ともいなしの動きをしてから取組、何も選ばない同士＝ぶつかってはじき合う
    // ---------------------------------------------------------------
    /** CPU の立ち合いの手（遠征では二人の端末で同じになる乱数で選ぶ） */
    cpuTachiaiPick(p, opp) {
        const ai = p === this.p1 ? this.aiP1 : this.aiP2;
        const online = typeof NetSim !== 'undefined' && NetSim.online;
        const r = online ? NetSim.detRandom(p.id === 'p1' ? 11 : 12) : Math.random();
        if (ai && ai.pickTachiai) return ai.pickTachiai(p, opp, r, !online);
        return ['grab', 'inashi', 'buchi'][Math.min(2, Math.floor(r * 3))];
    }

    /** 立ち合い：お互いに向かって走り、当たったら選んだ手で決める */
    tachiaiRunStep() {
        const a = this.p1, b = this.p2;
        // 変化（'inashi'）を選んだ力士は走らずにその場で待ち、相手が来たところでかわす。二人とも変化なら、すぐその場でいなす
        const bothInashi = a.tachiaiRun === 'inashi' && b.tachiaiRun === 'inashi';
        if (!bothInashi && Math.abs(a.x - b.x) > contactDist(a, b) + cfg('GRAB.TACHIAI_MEET', 12)) {
            [[a, b], [b, a]].forEach(([p, o]) => {
                if (p.tachiaiRun === 'inashi') { p.isPushing = false; p.wantsFwd = false; p.isCharging = false; return; }
                const st = p.getStats(o);
                const run = cfg('ACTION.SPEED_BASE', 2.8) * (p.tachiaiRun === 'none' ? 1 : 1.5);   // 何も選ばなかった力士は歩くだけ
                p.x += run * (1 + (st.speed - 5) * 0.15) * (p.x < o.x ? 1 : -1);
                p.isPushing = false; p.wantsFwd = false; p.isCharging = false;
            });
            return;
        }
        const pa = a.tachiaiRun, pb = b.tachiaiRun;
        a.tachiaiRun = b.tachiaiRun = null;
        // 初手じゃんけんでは、選んだ手や技の名前の文字は出さない
        // 他の思考（CPU）の癖読み：相手が立ち合いで何を選んだか
        if (this.aiP1 && this.aiP1.noteTachiai) this.aiP1.noteTachiai(pb);
        if (this.aiP2 && this.aiP2.noteTachiai) this.aiP2.noteTachiai(pa);
        if (pa === pb) {
            if (pa === 'grab') { this.tachiaiWin(a, b, 'grab', true); return; }
            if (pa === 'buchi') { this.buchiClash(null, true); return; }   // ぶつかり同士：二人とも張り手で弾かれる
            if (pa === 'inashi') {
                // 二人ともいなしの動きをしてから取組（空振りの罰は無し）
                [a, b].forEach(p => { p.inashiTimer = cfg('GRAB.TACHIAI_INASHI_FRAMES', 24); p.inashiFree = true; p.wantsFwd = false; });   // 初手じゃんけんでは文字を出さない
                // 変化のあいこは、お互いに TACHIAI_HENKA_DRAW_DMG のダメージ（いなしと同じく、減った分は回復しない）
                const dd = TACHIAI_HENKA_DRAW_DMG;
                [a, b].forEach(p => {
                    if (p.stamina <= 1) return;
                    p.maxStamina = Math.max(1, p.maxStamina - dd); p.stamina = Math.max(1, Math.min(p.stamina - dd, p.maxStamina));
                    p.recoveryDelay = cfg('STAMINA.RECOVERY_DELAY', 200);
                    this.ui.showDamage(p, dd);
                });
                this.ui.fx(a, b, 'parry');
                SoundFX.playTone('parry');
                return;
            }
            // 何も選ばなかった同士：ぶつかってはじき合う
            a.isPushing = b.isPushing = true; a.wantsFwd = b.wantsFwd = true;
            this.physics();
            return;
        }
        const beats = { grab: 'inashi', buchi: 'grab', inashi: 'buchi' };
        const aWins = pb === 'none' || beats[pa] === pb;
        const [w, l, how] = aWins ? [a, b, pa] : [b, a, pb];
        this.tachiaiWin(w, l, how, false);
    }

    /** 立ち合いのじゃんけんで勝った手を出す */
    tachiaiWin(w, l, how, mutual) {
        const dir = (w.x < l.x) ? 1 : -1;
        if (how === 'grab') {
            if (!Skills.canGrapple(this, w, l)) { this.pushOpponent(w, l); return; }
            this.startGrapple(w, l, mutual);
        } else if (how === 'buchi') {
            // 王の先制（カチ・アゲ）：初手のぶつかりで勝つと、ぶちかまし2回分のダメージ
            const kachi = Skills.has(w, '王の先制');
            if (kachi) Skills.show(this, w, '王の先制');
            this.superPush(w, l, dir, true, null, kachi ? 2 : 1);   // 初手じゃんけんでは文字を出さない
            // ぶつかり（ぶちかましの体）：掴みに来た相手は弾き飛ばされて硬直（superPush のスタン）
        } else if (how === 'inashi') {
            this.triggerInashiSuccess(w, l, null);   // 初手じゃんけんでは文字を出さない
            this.checkWin();
        }
    }

    /**
     * ぶちかまし同士の大激突（二人とも弾き飛ぶ）。溜めの消費は呼ぶ側で行う
     * （取組中は physics、立ち合いのじゃんけんのあいこは tachiaiRunStep。立ち合いは溜めを使わない）
     */
    buchiClash(label = 'ぶちかまし！', tachiai = false) {
        const dir = (this.p1.x < this.p2.x) ? 1 : -1;
        Skills.takeFirst(this);   // 最初のダメージが張り合いでない（王の先制は不発）

        this.ui.fx(this.p1, this.p2, 'super'); // ド派手なエフェクト
        SoundFX.playThud();   // ぶちかましどうし：低い「ドッ」
        SoundFX.playShout('dosukoi');

        if (label) { this.ui.msg(this.p1, label); this.ui.msg(this.p2, label); }

        // ダメージ計算（superPushの計算式を流用して両者に適用）
        const s1 = this.p1.getStats(this.p2);
        const s2 = this.p2.getStats(this.p1);
        const baseDmg = cfg('DAMAGE.BASE_THRUST', 5);
        const pwrRate = cfg('DAMAGE.THRUST_PWR_RATE', 1.0);

        // 立ち合いのじゃんけんのあいこ（ぶつかり同士）は、チカラの差の分だけ低い方にダメージ（同じならお互いなし）。
        // ただし王の先制（カチ・アゲ）はぶちかまし1回分を与える
        const full = p => !tachiai || Skills.has(p, '王の先制');
        const diff = (a, b) => Math.max(0, a.power - b.power);
        const dmgToP2 = full(this.p1) ? baseDmg + (s1.power * pwrRate) : diff(s1, s2);
        const dmgToP1 = full(this.p2) ? baseDmg + (s2.power * pwrRate) : diff(s2, s1);
        if (tachiai) [this.p1, this.p2].forEach(p => { if (Skills.has(p, '王の先制')) Skills.show(this, p, '王の先制'); });

        if (dmgToP1 > 0) { this.p1.maxStamina -= dmgToP1; this.p1.stamina -= dmgToP1; this.ui.showDamage(this.p1, dmgToP1, 'crit'); }
        if (dmgToP2 > 0) { this.p2.maxStamina -= dmgToP2; this.p2.stamina -= dmgToP2; this.ui.showDamage(this.p2, dmgToP2, 'crit'); }

        // 強烈なリバウンド（相打ちなので両方弾き飛ぶ）
        const rbVel = 20; // 通常の衝突より強い
        this.p1.rebound = -dir * rbVel; // 相手と反対へ
        this.p2.rebound = dir * rbVel;
        this.lastHit = 'thrust'; this.p1.knocked = this.p2.knocked = true;   // ぶちかまし同士で弾かれて出ても勇み足にしない
        this.p1.clashBounce = this.p2.clashBounce = 2;   // 弾かれて下がる間も、ぶちかましの体のまま（2。ふつうのぶつかり合いの張り手は true）
        // 相打ちのダウンタイムも各力士のハヤサに応じて変動（基準フレームは通常より長い）
        const clashBase = cfg('ACTION.BUCHI_CLASH_DOWNTIME_BASE', 40);
        this.p1.cooldown = Math.round(this.getBuchiDowntime(s1.speed, clashBase) * Skills.stunMul(this, this.p1));
        this.p2.cooldown = Math.round(this.getBuchiDowntime(s2.speed, clashBase) * Skills.stunMul(this, this.p2));
        // ぶちかまし同士で弾き合った後の隙も、ぶちかましの後の隙と同じ（先に動けた方がぶつかれば、はじいてダメージ。physics）
        this.p1.buchiHold = this.p2.buchiHold = true;

        this.checkWin();
    }

    physics() {
        if (this.grapple.active || this.state.processingEnd) return;
        // 組みに出ている（シュッと前に出ている）力士は、届けば何より先に掴む（掴み＞ぶつかり・いなし）
        if (this.checkGrabs()) return;

        const d = Math.abs(this.p1.x - this.p2.x);
        const hitDist = contactDist(this.p1, this.p2);

        if (d <= hitDist + 30) {
            if (this.p1.inashiTimer > 0 && this.p2.wantsFwd) {
                this.triggerInashiSuccess(this.p1, this.p2);
                this.checkWin(); return;
            }
            if (this.p2.inashiTimer > 0 && this.p1.wantsFwd) {
                this.triggerInashiSuccess(this.p2, this.p1);
                this.checkWin(); return;
            }
        }

        if (d <= hitDist) {
            // 追加: 立ち合いでの「ぶちかまし」判定
            // 要る溜めの量は力士ごと（技能「変幻自在」は 100）
            const p1Need = this.p1.buchiNeed(), p2Need = this.p2.buchiNeed();

            // チャージ量に加え、溜めボタンを押しながら相手方向へ移動している場合のみ発動
            const p1Buchi = this.p1.charge >= p1Need && this.p1.holdingCharge && this.p1.isPushing && this.p1.cooldown <= 0 && this.p1.stun <= 0;
            const p2Buchi = this.p2.charge >= p2Need && this.p2.holdingCharge && this.p2.isPushing && this.p2.cooldown <= 0 && this.p2.stun <= 0;

            if (p1Buchi && p2Buchi) {
                // ■ パターン1: 両者とも条件達成 -> 相打ち（大激突）
                this.p1.charge -= p1Need;
                this.p2.charge -= p2Need;
                this.buchiClash();
                return;
            }
            else if (p1Buchi) {
                // ■ パターン2: P1だけ発動
                const dir = (this.p1.x < this.p2.x) ? 1 : -1;
                this.superPush(this.p1, this.p2, dir);
                return;
            }
            else if (p2Buchi) {
                // ■ パターン3: P2だけ発動
                const dir = (this.p2.x < this.p1.x) ? 1 : -1;
                this.superPush(this.p2, this.p1, dir);
                return;
            }

            // 【最優先】相手がスタン中なら、ぶつかった瞬間にはじく（寄りに入るのは「組む」だけ）
            // ※自分のクールタイムだけチェックし、相手のクールタイム(被弾硬直など)は無視する
            if (this.p2.stun > 0 && this.p1.isPushing && this.p1.cooldown <= 0) {
                this.pushOpponent(this.p1, this.p2);
                return;
            }
            if (this.p1.stun > 0 && this.p2.isPushing && this.p2.cooldown <= 0) {
                this.pushOpponent(this.p2, this.p1);
                return;
            }
            // ぶちかまし・掴み投げの後の隙（動けない間）にぶつかられたら、はじかれてダメージを受ける
            // （隙の間は前を押していた時の isPushing が残っているので、ぶつかり合いの判定より先に見る）
            if ((this.p2.buchiHold || this.p2.lagHit) && this.p2.cooldown > 0 && this.p1.isPushing && this.p1.cooldown <= 0) {
                this.pushOpponent(this.p1, this.p2);
                return;
            }
            if ((this.p1.buchiHold || this.p1.lagHit) && this.p1.cooldown > 0 && this.p2.isPushing && this.p2.cooldown <= 0) {
                this.pushOpponent(this.p2, this.p1);
                return;
            }

            const s1 = this.p1.getStats(this.p2);
            const s2 = this.p2.getStats(this.p1);
            const k = 3;

            const recoveryWait = cfg('STAMINA.RECOVERY_DELAY', 200);

            if (this.p1.isPushing && this.p2.isPushing && this.p1.cooldown <= 0) {
                const rbVel = cfg('ACTION.REBOUND_VELOCITY', 8);
                const dir = (this.p1.x < this.p2.x) ? 1 : -1;

                // 技能：鋼の弾丸は、弾き合いではチカラ＋2 とみなす
                const kp1 = Skills.knockPower(this, this.p1, s1.power), kp2 = Skills.knockPower(this, this.p2, s2.power);
                this.p1.rebound = -dir * ((kp2 + k) / (kp1 + k)) * rbVel;
                this.p2.rebound =  dir * ((kp1 + k) / (kp2 + k)) * rbVel;
                this.p1.clashBounce = this.p2.clashBounce = true;   // 弾かれて下がる間は張り手の体（updatePoses）
                // 弾き合いで押し出されたら、勇み足ではなく突き出し（2026-12-19：前を押し合っていて弱い方が弾かれて出ると勇み足になっていた）
                this.lastHit = 'thrust'; this.p1.knocked = this.p2.knocked = true;

                // スプシから倍率を取得（設定がない場合はデフォルト0.5）
                const rate = cfg('DAMAGE.CLASH_POWER_RATE', 0.5);

                // スプシの倍率を使って計算（10のチカラなら 10 * 0.5 = 5ダメージ）
                let p1Dmg = s2.power * rate;
                let p2Dmg = s1.power * rate;
                if (this.p1.stamina <= 1 && this.p2.stamina <= 1) {
                    p1Dmg = 0; p2Dmg = 0;
                }
                // 技能：高速張り手（50%で2回分）
                const firstHit = (p1Dmg > 0 || p2Dmg > 0) && Skills.takeFirst(this);
                p2Dmg = Skills.clashDamage(this, this.p1, p2Dmg, firstHit);
                p1Dmg = Skills.clashDamage(this, this.p2, p1Dmg, firstHit);

                if (p1Dmg > 0) {
                    this.p1.stamina -= p1Dmg;
                    this.p1.maxStamina -= p1Dmg;
                    this.p1.recoveryDelay = recoveryWait;
                }
                if (p2Dmg > 0) {
                    this.p2.stamina -= p2Dmg;
                    this.p2.maxStamina -= p2Dmg;
                    this.p2.recoveryDelay = recoveryWait;
                }

                // 高速張り手で2回分当たった時は、数字を2つに分けて出す
                if (p1Dmg > 0) this.showHits(this.p1, p1Dmg, Skills.hits.p2);
                if (p2Dmg > 0) this.showHits(this.p2, p2Dmg, Skills.hits.p1);
                // 不屈の闘志（ぶつかり合いのとどめ）
                if (p1Dmg > 0) Skills.endure(this, this.p1);
                if (p2Dmg > 0) Skills.endure(this, this.p2);

                this.p1.cooldown = Math.round(cfg('ACTION.COOLDOWN_TIME', 10) * Skills.stunMul(this, this.p1));
                this.p2.cooldown = Math.round(cfg('ACTION.COOLDOWN_TIME', 10) * Skills.stunMul(this, this.p2));

                this.ui.fx(this.p1, this.p2, 'col');
                SoundFX.playHit(false);
                // 高速張り手（ソニック・スラップ）で2回分当たった時は、音も「パンパン」と2回
                if (Skills.hits.p1 === 2 || Skills.hits.p2 === 2) setTimeout(() => SoundFX.playHit(false), 110);
                this.checkWin(); return;
            }

            // 片方だけが前に出てぶつかった時も、はじく（組むのは「組む」ボタンだけ。止まっている・組みに出た後の戻りを狙ってはじく）
            if (this.p1.isPushing && !this.p2.isPushing && this.p1.cooldown <= 0 && this.p2.cooldown <= 0) {
                this.pushOpponent(this.p1, this.p2);
                return;
            } else if (this.p2.isPushing && !this.p1.isPushing && this.p1.cooldown <= 0 && this.p2.cooldown <= 0) {
                this.pushOpponent(this.p2, this.p1);
                return;
            }

            const overlap = (hitDist - d) / 2;
            if (this.p1.x < this.p2.x) { this.p1.x -= overlap; this.p2.x += overlap; }
            else { this.p1.x += overlap; this.p2.x -= overlap; }

            const ST = CONFIG.STATUS || {};
            const pushBase = ST.PUSH_BASE_RATE || 0.1;
            const distConv = ST.PUSH_DIST_CONVERT || 1.0;

            let moveForce = (s1.power - s2.power) * pushBase * distConv;
            if (moveForce > 0 && this.p2.isCharging) moveForce /= (ST.PUSH_VS_CHARGE || 1.5);
            else if (moveForce < 0 && this.p1.isCharging) moveForce /= (ST.PUSH_VS_CHARGE || 1.5);

            this.p1.x += moveForce;
            this.p2.x += moveForce;

            const moveCost = cfg('STAMINA.MOVE_COST', 0.15);
            const pwrDmgRate = ST.PWR_DMG_RATE || 0.1;

            if (moveForce > 0) {
                // P1が押している（P2にダメージ）
                const pwrBonus = Math.max(0, (s1.power - 5) * pwrDmgRate);
                let finalDmg = moveCost + pwrBonus;

                // 修正: 相手がスタン中は、接触ダメージを 0 にする
                // これでマシンガンダメージが止まります。
                // (ダメージは入りませんが、相手は抵抗できないので一方的に土俵外へ運べます)
                if (this.p2.stun > 0) {
                    finalDmg = 0;
                }

                // 押している時だけダメージ（触れているだけ・よろけて寄りかかっているだけでは減らない）
                if (!this.p1.isPushing) finalDmg = 0;

                if (finalDmg > 0) {
                    Skills.takeFirst(this);
                    this.p2.stamina -= finalDmg;
                    this.p2.recoveryDelay = recoveryWait;
                    this.showPushDamage(this.p2, finalDmg);
                }

                this.checkWin();
            } else if (moveForce < 0) {
                // P2が押している（P1にダメージ）
                const pwrBonus = Math.max(0, (s2.power - 5) * pwrDmgRate);
                let finalDmg = moveCost + pwrBonus;

                // 修正: こちらも同様にスタン中はダメージ 0
                if (this.p1.stun > 0) {
                    finalDmg = 0;
                }

                if (!this.p2.isPushing) finalDmg = 0;

                if (finalDmg > 0) {
                    Skills.takeFirst(this);
                    this.p1.stamina -= finalDmg;
                    this.p1.recoveryDelay = recoveryWait;
                    this.showPushDamage(this.p1, finalDmg);
                }

                this.checkWin();
            }
        }
    }

    /** ダメージの数字を出す。hits が2なら、半分ずつの数字を少しずらして2つ出す（見た目だけ） */
    showHits(p, dmg, hits = 1) {
        if (hits <= 1) { this.ui.showDamage(p, dmg); return; }
        // 2つ目は少しずらした所に出す（時間差にすると、遠隔の計算し直しのたびに2つ目だけ出てしまうため、同時に出す）
        const one = dmg / hits;
        this.ui.showDamage(p, one);
        this.ui.showDamage(p, one, 'normal hit2');
    }

    triggerInashiSuccess(p, opp, label = 'いなし！') {
        p.stInashi = (p.stInashi || 0) + 1;   // リザルトの成績
        SoundFX.updateInashi(p.id, false, true);
        p.inashiTimer = 0;
        p._inashiHold = true;   // 見た目だけ：いなされた相手が動けるようになるまで、いなしの体のままにする（updatePoses）
        // 時計の時刻は端末ごとに違うため使わない（オンライン対戦で両者の計算がずれる）。どこからも読まれていない印
        p.lastParry = 1;
        this.ui.fx(p, opp, 'parry');
        SoundFX.playTone('parry');
        if (label) this.ui.msg(p, label, false, true);   // 初手じゃんけん（label なし）では出さない

        // 追加: いなされた側はチャージリセット
        opp.charge = 0;
        opp.isCharging = false;
        SoundFX.updateCharge(opp.id, false, 0);

        const swapDist = cfg('ACTION.SWAP_DIST_NORMAL', 80);

        const oppStats = opp.getStats(p);
        const rate = (CONFIG.DAMAGE && CONFIG.DAMAGE.INASHI_RATE !== undefined) ? CONFIG.DAMAGE.INASHI_RATE : 1.0;
        const inashiDamage = oppStats.power * rate;
        if (inashiDamage > 0) Skills.takeFirst(this);

        opp.maxStamina = Math.max(0, opp.maxStamina - inashiDamage);
        opp.stamina = Math.min(opp.stamina, opp.maxStamina);
        Skills.endure(this, opp);   // 不屈の闘志

        const recoveryWait = cfg('STAMINA.RECOVERY_DELAY', 200);
        opp.recoveryDelay = recoveryWait;

        this.swap(opp, p, swapDist);
        p._inashiHoldX = p.x;   // 見た目だけ：いなした側がここから動いたら、いなしの体をやめて立ち姿勢に（updatePoses）

        this.ui.showDamage(opp, inashiDamage);

        // よろけ：人も CPU も、しばらく動けずに流された向きへ進む（前は CPU だけで、人はおっとっと中も歩けていた）
        this.startStumble(opp, (opp.x < p.x) ? -1 : 1, cfg('ACTION.STUMBLE_DURATION', 40), cfg('ACTION.STUMBLE_DIST', 126), cfg('ACTION.STUMBLE_REST', 12));
        if (opp.isCPU) {
            // 俵で踏ん張れるか（判断の正確さ＝上の番付ほど踏ん張れる。横綱はほぼ必ず）
            const acc = (CONFIG.AI && CONFIG.AI['LV' + (opp.cpuLevel || 3) + '_ACCURACY']) ?? 0.5;
            // 遠征では二人の端末で同じ結果になる乱数を使う
            const roll = (typeof NetSim !== 'undefined' && NetSim.online) ? NetSim.detRandom(opp.id === 'p1' ? 1 : 2) : Math.random();
            opp.stumbleBrake = roll < acc;
        }
    }

    updateGrappleState(p1AIKeys, p2AIKeys) {
        const m = this.grapple.master; const s = this.grapple.slave;
        // 組んだ直後の、ほんの少し止まる間
        if (m.gripPause > 0) {
            // CPU も、組まれた直後に掴みを押したら、がっぷり四つ（人は handleGrappleInput）
            if (s.isCPU && (s.gripGrace || 0) > 0) { const k = s === this.p1 ? p1AIKeys : p2AIKeys; if (k && s.controls.g && k.has(s.controls.g)) { this.toMutual(s); return; } }
            m.gripPause--; s.gripPause = m.gripPause;
            // 止まっている間に前を放したら、止まり終わってすぐ押せるように。振りほどきの連打はこの間も数える
            for (const p of [m, s]) {
                const right = p.x < (p === m ? s.x : m.x);
                const keys = p.isCPU ? (p === this.p1 ? p1AIKeys : p2AIKeys) : this.frameKeys;
                const fwdKey = right ? p.controls.r : p.controls.l, backKey = right ? p.controls.l : p.controls.r;
                if (p.isCPU || !this.frameKeys.has(fwdKey)) p.fwdLock = false;
                // 振りほどきの連打は、前でも後ろでも（寄られている側・がっぷり四つの二人）
                const tapKey = !!(keys && (keys.has(backKey) || keys.has(fwdKey)));
                this.escapeTap(p, tapKey, m, true);
            }
            m.isCharging = s.isCharging = false;
            SoundFX.updateCharge(m.id, false, m.charge); SoundFX.updateCharge(s.id, false, s.charge);
            return;
        }
        // がっぷり四つ：二人とも止まって、目押しの勝負だけ（掴みボタン以外は効かない）
        if (this.grapple.mutual) { this.updateGappuri(p1AIKeys, p2AIKeys); return; }
        const mStats = m.getStats(s); const sStats = s.getStats(m);

        const moveCost = cfg('STAMINA.MOVE_COST', 0.15);
        const grappleCostRate = cfg('STATUS.GRAPPLE_COST_RATE', 0.2);

        m.stamina = Math.max(1, m.stamina - moveCost * grappleCostRate);
        s.stamina = Math.max(1, s.stamina - moveCost * grappleCostRate);

        const mFacing = (m.x < s.x) ? 1 : -1;
        const getInput = (p, keys, isAI, aiKeys) => {
            const source = isAI ? aiKeys : this.frameKeys;
            const facing = (p.x < (p===m?s.x:m.x)) ? 1 : -1;
            return {
                wantsFwd: facing===1 ? source.has(keys.r) : source.has(keys.l),
                wantsBack: facing===1 ? source.has(keys.l) : source.has(keys.r),
                wantsCharge: source.has(keys.d),
                // 投げは「溜め満タン＋組む」でも「溜め満タン＋いなし（上）」でも出る
                wantsTech: source.has(keys.u) || (!!keys.g && source.has(keys.g))
            };
        };

        const mInput = getInput(m, m.controls, m.isCPU, m === this.p1 ? p1AIKeys : p2AIKeys);
        const sInput = getInput(s, s.controls, s.isCPU, s === this.p1 ? p1AIKeys : p2AIKeys);
        // 組んだ時から押しっぱなしの前は、一度放すまで寄る・押し返すに使わない（CPU は毎刻み考え直すので除く）
        for (const [p, inp] of [[m, mInput], [s, sInput]]) {
            if (p.isCPU || !inp.wantsFwd) p.fwdLock = false;
            if (p.fwdLock) inp.wantsFwd = false;
        }

        // master/slave 共通のチャージ処理（挙動は従来と完全に同一）
        const held = p => p === s;   // 寄られている側（がっぷり四つは上で updateGappuri に回すので、ここは片側の寄りだけ）
        const applyGrappleCharge = (p, pStats, input) => {
            p.holdingCharge = input.wantsCharge;
            // 寄られている側も溜められる（押し返しは無い。溜めはタメ技や、がっぷり四つに持ち込むのに使う）
            if (input.wantsCharge && p.chargeLock === 0 && !this.noChargeAt1(p)) {
                const baseGain = cfg('CHARGE.BASE_GAIN', 0.3);
                const techRate = cfg('STATUS.TECH_CHARGE_RATE', 0.25);
                // 寄られている側は体勢が崩れているので、溜まる速さが GRAB.HELD_CHARGE_RATE 倍
                const gain = baseGain * (1 + (pStats.tech - 5) * techRate) * (held(p) ? cfg('GRAB.HELD_CHARGE_RATE', 0.7) : 1);
                p.charge = Math.min(100, p.charge + gain);
                const chgCost = cfg('STAMINA.CHARGE_COST', 0.1);

                if (p.stamina > 1) p.stamina = Math.max(1, p.stamina - chgCost);   // HP 1 からは減らさずに溜める
                p.isCharging = true;
            } else {
                // 寄り中も、溜めボタンを放したらゲージはその量のまま残す
                p.isCharging = false;
            }
        };
        applyGrappleCharge(m, mStats, mInput);
        applyGrappleCharge(s, sStats, sInput);

        SoundFX.updateCharge(m.id, m.isCharging, m.charge);
        SoundFX.updateCharge(s.id, s.isCharging, s.charge);

        // 修正: HP1ならダメージ非表示、スタン予約のみ発動
        [m, s].forEach(p => {
                if (p.inashiTimer > 0) {
                    // タイマー切れ（失敗）の瞬間にペナルティ
                    if (p.inashiTimer === 1) {
                        const missPenalty = cfg('STAMINA.MISS_PENALTY', 20);

                        // HPが残っている時だけ減算＆表示
                        if (p.stamina > 1) {
                            p.stamina = Math.max(1, p.stamina - missPenalty);
                            this.ui.showDamage(p, missPenalty);
                        }

                        const recoveryWait = cfg('STAMINA.RECOVERY_DELAY', 200);
                        p.recoveryDelay = recoveryWait;

                        // 予約されていたスタンを発動（メッセージなし）
                        if (p.pendingStun > 0) {
                            p.stun = p.pendingStun; p.plainStun = true;
                            p.pendingStun = 0;
                        }
                    }
                    p.inashiTimer--;
                    SoundFX.updateInashi(p.id, true);
                }
                else { SoundFX.updateInashi(p.id, false); }
            });

        // CPU（寄っている側）：下＋上（溜め75%）で掴み投げ、下＋前（溜め50%）でぶちかまし
        if (m.isCPU) {
            const k = m === this.p1 ? p1AIKeys : p2AIKeys;
            if (k.has(m.controls.u) && mInput.wantsCharge && m.charge >= m.nageNeed()) { this.handleGrappleCounter(m, s, 'throw'); return; }
            if (mInput.wantsFwd && mInput.wantsCharge && m.charge >= m.buchiNeed()) { this.handleGrappleCounter(m, s, 'push'); return; }
        }

        // 寄る：寄っている側が前を押すと「寄る力」がかかり、二人ごと動く。
        //   溜めている間は寄れない（立ち相撲と同じく、溜めながら前へは進めない。前＋溜めはぶちかましの構え）
        let fM = (mInput.wantsFwd && !mInput.wantsCharge) ? this.yoriForce(m, mStats, s) : 0;
        // 寄られている側（片側の寄り）は押し返せない。相手の方へ入れても何も起きない（前のブレーキはやめた）。
        //   代わりに振りほどきの連打が寄りを遅くする：振りほどきのゲージがたまっているほど、寄る力が下がる
        //   （ゲージ満タンの手前で、最大 GRAB.ESCAPE_SLOW_RATE 割まで）
        if (s.escape > 0) fM *= 1 - Math.min(1, s.escape / 100) * cfg('GRAB.ESCAPE_SLOW_RATE', 0.6);
        // 片側の寄りで前を押している間（寄りに来た側の有利）：
        //   寄っている側は、溜めを押していなくても溜めが GRAB.YORI_CHARGE_GAIN ずつたまる（投げ・ぶちかましに早く行ける）
        //   寄られている側は、HP が GRAB.HELD_DRAIN ずつ減る（1 より下げない。減っている間は回復しない）
        const yoriPushing = fM > 0;
        if (yoriPushing) {
            if (!mInput.wantsCharge && !this.noChargeAt1(m)) m.charge = Math.min(100, m.charge + cfg('GRAB.YORI_CHARGE_GAIN', 0.15));
            if (s.stamina > 1) { s.stamina = Math.max(1, s.stamina - cfg('GRAB.HELD_DRAIN', 0.1)); s.recoveryDelay = Math.max(s.recoveryDelay || 0, cfg('STAMINA.RECOVERY_DELAY', 60)); }
        }
        // 寄られている側は押し返せないので、寄る力の分だけ二人ごと動く
        const net = fM;
        if (net !== 0) {
            const hitDist = contactDist(this.p1, this.p2);
            m.x += net * mFacing; s.x = m.x + (hitDist * mFacing);
        }
        // 寄りの綱引きゲージ（showYori）は、いったん出さない

        // 振りほどき：組まれた側が移動キーを連打するとゲージがたまり、満タンで離れる。
        //   前・後ろのどちらでも連打になる（押し直すたびに1回の連打）
        //   HP が多いほど1回でたくさんたまる（タイリョクの多い力士は抜けやすい）。何もしないと少しずつ減る
        for (const [p, input] of [[s, sInput], [m, mInput]]) {
            const tapKey = input.wantsBack || input.wantsFwd;   // 前でも後ろでも（寄っている側は escapeTap の中で数えない）
            if (this.escapeTap(p, tapKey, m, false, yoriPushing)) return;
        }

        if (s.isCPU) {
            const k = s === this.p1 ? p1AIKeys : p2AIKeys;

            // 下＋上（溜め75%）で掴み投げ、掴み（溜め50%）でがっぷり四つへ（寄られている側は、ぶちかましは出せない）
            if (k.has(s.controls.u)) { if (sInput.wantsCharge && s.charge >= s.nageNeed()) this.handleGrappleCounter(s, m, 'throw'); }
            else if (s.controls.g && k.has(s.controls.g)) this.grappleGrip(s);
        }
    }
    handleGrappleInput(code) {
        const s = this.grapple.slave; const m = this.grapple.master;
        // 組まれた直後（GRAB.MUTUAL_GRACE 刻み）に掴みを押したら、ほぼ同時に組んだとして、がっぷり四つ（溜めは要らない）
        if (s && !s.isCPU && !this.grapple.mutual && (s.gripGrace || 0) > 0 && this.isPlayerControl(s, code, 'g')) { this.toMutual(s); return; }
        if (m && m.gripPause > 0) return;   // 組んだ直後の止まる間は、投げなども出ない
        // 組んでいる時の技（寄っている・寄られている・がっぷり四つ、みな同じ）
        //   下＋上（溜め75%）：掴み投げ（下を押しながら上を押した瞬間）。組んでいる間は、いなしは出せない
        //   下＋前（溜め50%）：ぶちかまし（下を押しながら前を押した瞬間）。この2つは、がっぷり四つでは出せない
        //   掴み（溜め50%）：寄られている→がっぷり四つ、がっぷり四つ→自分が寄る側に（grappleGrip）
        const holding = (p) => this.frameKeys.has(p.controls.d);
        // がっぷり四つ：掴みボタンで目押しだけ。ほかのボタンは効かない
        if (this.grapple.mutual) {
            for (const p of [m, s]) if (p && !p.isCPU && this.isPlayerControl(p, code, 'g')) this.gappuriPress(p);
            return;
        }
        for (const [p, o] of [[m, s], [s, m]]) {
            if (!p || p.isCPU || !this.grapple.active) continue;
            if (this.isPlayerControl(p, code, 'u')) {
                if (p.charge >= p.nageNeed() && holding(p)) this.handleGrappleCounter(p, o, 'throw');
                return;
            }
            // ぶちかましは寄っている側だけ（寄られている側は出せない）
            if (this.isPlayerControl(p, code, 'fwd')) { if (p === m && p.charge >= p.buchiNeed() && holding(p)) this.handleGrappleCounter(p, o, 'push'); return; }
            if (this.isPlayerControl(p, code, 'g')) { this.grappleGrip(p); return; }
        }
    }

    /**
     * 組んでいる時の「掴み（溜め GRAB.GRIP_CHARGE ＝50%）」：溜めを使って組み手を変える
     *   寄られている側 → がっぷり四つ／がっぷり四つ → 押した側が寄る側（片側の寄り）。寄っている側は何も起きない
     */
    grappleGrip(p) {
        const g = this.grapple;
        if (!g.active || (p.gripPause || 0) > 0) return false;
        const need = cfg('GRAB.GRIP_CHARGE', 50);
        if (p.charge < need) return false;
        if (g.mutual || g.slave !== p) return false;   // がっぷり四つ→寄りは、目押しの勝負で決める（updateGappuri）
        p.charge = Math.max(0, p.charge - need);
        this.toMutual(p);
        return true;
    }

    /** 寄られている側 p が組み返して、がっぷり四つにする（溜めを使った時・組まれた直後の猶予の時） */
    toMutual(p) {
        const g = this.grapple;
        const other = g.master === p ? g.slave : g.master;
        g.mutual = true; this.resetGappuri();   // 文字は出さない（ミニゲームの表示だけ）
        // 前の技の文字が残っていたら消す
        [p, other].forEach(x => { if (x.el) x.el.querySelectorAll('.combo-call').forEach(d => d.remove()); });
        [p, other].forEach(x => { x.escape = 0; x.backLock = true; x.fwdLock = true; x.gripGrace = 0; x.gripPause = 0; });
        p.isCharging = false; SoundFX.updateCharge(p.id, false, p.charge);
        this.setYoriText(null);   // 「寄り！」を残さない
        SoundFX.playGrip();
    }

    handleInashi(p, opp) {
        if(p.isDefeated || p.cooldown>0 || p.stun > 0 || p.inashiTimer > 0) return;
        if (p.grabT > 0) return;   // 掴みに出ている間（戻りの間も）は、いなしを出せない

        // 修正: スタミナ1以下の時は「後でスタン」する予約を入れる
        p.pendingStun = 0; // リセット
        if (p.stamina <= 1) {
            p.pendingStun = 120; // いなし終了後に120フレーム（約2秒）動けなくする
        }

        const superSwapThresh = p.nageNeed();   // 技能「変幻自在」は 50

        // 掴み投げは、ゲージが満タンで溜めボタンを押しながら、いなしを入れた時だけ出る
        if(p.charge >= superSwapThresh && p.holdingCharge) {
            // ... (スーパー入れ替えの処理はそのまま) ...
            // HP が少なくても出せる（溜めと同じく、HP は 1 より下には減らさない）
            const swapCost = cfg('STAMINA.SUPER_SWAP_COST', 50);
            if (p.stamina > 1) p.stamina = Math.max(1, p.stamina - swapCost);
            p.charge = Math.max(0, p.charge - superSwapThresh);   // 使うのは要る量だけ（残りは残る）
            p.swapPaid = true;   // superSwap でもう一度引かないように

            const recoveryWait = cfg('STAMINA.RECOVERY_DELAY', 200);
            p.recoveryDelay = recoveryWait;

            SoundFX.updateCharge(p.id, false, 0);
            p.chargeLock = 60;

            const throwRange = cfg('GAME_RULES.THROW_RANGE', 110);
            const currentDist = Math.abs(p.x - opp.x);

            if (currentDist <= throwRange + 30) {
                // 掛け声・構え・飛ばされる動きは superSwap の中で出す
                this.superSwap(p, opp);
                p.cooldown = cfg('ACTION.THROW_COOLDOWN', 30);
                p.lagHit = true;   // 投げた後の隙にぶつかられたら、はじかれてダメージ（physics）
                opp.cooldown = 20;
            } else {
                // 届かなかった（空振り）
                SoundFX.playShout('dosukoi');
                SoundFX.playThud();
                this.showSpecialPose(p, (p.x < opp.x) ? 'throw-posture-left' : 'throw-posture-right', 'throw-finish-motion');
                p.cooldown = cfg('ACTION.THROW_WHIFF_COOLDOWN', 50);
                p.lagHit = true;   // 空振りの隙も同じ
            }
            p.swapPaid = false;

            return;
        }

        // 技能「走り幅跳び」：いなしの代わりにジャンプ（跳び方はトランポリンと同じ。js/game/stages.js）
        // 地上で跳べるほか、トランポリンの土俵では宙にいる間に1回だけ重ねて跳べる
        if (Skills.has(p, '走り幅跳び')) {
            const inAir = (p.jz || 0) > 0;
            const airOk = inAir && this.stageFx && this.stageFx.kind === 'trampoline' && !p.airJumped;
            if ((!inAir || airOk) && !this.grapple.active && p.cooldown <= 0 && p.stun <= 0) { p.jumpReq = true; Skills.show(this, p, '走り幅跳び'); }
            return;
        }

        const stats = p.getStats(opp);
        const baseDur = cfg('ACTION.INASHI_DURATION_BASE', 15);
        const techMod = cfg('ACTION.INASHI_TECH_MOD', 3);
        p.inashiTimer = baseDur + (stats.tech * techMod);

        // 発動コスト（PARRY_COST）の消費処理は削除済み（0コスト）

        const recoveryWait = cfg('STAMINA.RECOVERY_DELAY', 200);
        p.recoveryDelay = recoveryWait;

        p.el.classList.add('inashi-active');

        p.actionType = 'inashi';
        // 決まり手の判定に使うので、時計ではなく刻み（フレーム）で数えて消す（tickActionTypes）
        p.actionTypeTimer = p.inashiTimer;
    }

    normalPush(atk, def, dir){
        const aStats = atk.getStats(def); const dStats = def.getStats(atk);
        const pushPowerBase = cfg('PHYSICS.PUSH_POWER_BASE', 2.0);
        const pushDistConv = cfg('STATUS.PUSH_DIST_CONVERT', 0.4);
        const basePwr = (aStats.power * 0.5) + pushPowerBase;
        let pwr = basePwr * pushDistConv;

        const weakPenalty = cfg('STATUS.PUSH_WEAK_PENALTY', 0.7);
        if (aStats.power < 5) pwr *= weakPenalty;

        const advBonus = cfg('STATUS.PUSH_ADV_BONUS', 0.4);
        const disadvPenalty = cfg('STATUS.PUSH_DISADV_PENALTY', 0.5);
        if (aStats.power > dStats.power) pwr *= (1 + (aStats.power - dStats.power) * advBonus);
        else pwr *= disadvPenalty;

        const vsCharge = cfg('STATUS.PUSH_VS_CHARGE', 1.5);
        if (def.isCharging) pwr *= vsCharge;

        this.p1.x += pwr * dir; this.p2.x += pwr * dir;

        const pwrDmgRate = cfg('STATUS.PWR_DMG_RATE', 0.1);
        const basePushDmg = cfg('DAMAGE.BASE_PUSH', 1.5);
        const dmgMult = 1.0 + ((aStats.power - 5) * pwrDmgRate);
        const damage = basePushDmg * dmgMult;

        def.maxStamina -= damage;
        this.ui.showDamage(def, damage);
        def.stamina = Math.min(def.stamina, def.maxStamina);
        this.lastHit = 'push';
        Skills.endure(this, def);   // 不屈の闘志
        if(def.stamina<=0) { this.resolveMatch(atk, def, 'ko_push'); }
    }

    // ぶちかまし後のダウンタイム（操作不能時間）をハヤサから算出する。
    // ハヤサに反比例し、基準ハヤサのとき基準フレーム。ハヤサが低いほど長くなる。
    getBuchiDowntime(speed, base){
        const baseFrames = (typeof base === 'number') ? base : cfg('ACTION.BUCHI_DOWNTIME_BASE', 20);
        const refSpeed = cfg('ACTION.BUCHI_DOWNTIME_REF_SPEED', 10);
        const maxFrames = cfg('ACTION.BUCHI_DOWNTIME_MAX', 120);
        const spd = Math.max(1, speed || 1);
        return Math.min(maxFrames, Math.round(baseFrames * refSpeed / spd));
    }

    superPush(atk, def, dir, free = false, label = 'ぶちかまし！', dmgMul = 1){
        const aStats = atk.getStats(def);
        this.ui.fx(atk, def, 'super');
        SoundFX.playThud();   // ぶちかまし：低い「ドッ」

        const baseDist = cfg('STATUS.SP_PUSH_BASE', 50);
        const rateDist = cfg('STATUS.SP_PUSH_RATE', 20);
        const backRate = cfg('STATUS.SP_SELF_BACK_RATE', 0.2);
        const dist = baseDist + (Skills.knockPower(this, atk, aStats.power) * rateDist);   // 技能：鋼の弾丸は飛ばす距離だけチカラ＋2（ダメージは変えない）
        const majin = Skills.buchiMul(this, atk);   // 技能：魔人の手はぶちかましのダメージと飛ばす量が2倍
        const defDist = dist * majin;
        Skills.takeFirst(this);

        const defFromX = def.x;
        def.x += defDist * dir; atk.x += (dist * backRate) * dir;

        const cost = cfg('STAMINA.SUPER_PUSH_COST', 5);
        const thresh = atk.buchiNeed();
        atk.stamina = Math.max(1, atk.stamina - cost);
        if (!free) atk.charge -= thresh;   // 立ち合いのぶちかまし（free）は溜めを使わない

        const recoveryWait = cfg('STAMINA.RECOVERY_DELAY', 200);
        atk.recoveryDelay = recoveryWait;

        // ぶちかまし後の操作不能ダウンタイムをハヤサに応じて設定（遅い力士ほど長い）
        atk.cooldown = this.getBuchiDowntime(aStats.speed);
        atk.buchiHold = true;   // 見た目：動けるようになるまでぶちかましの体のまま（updatePoses）

        if (label) this.ui.msg(atk, label);   // 初手じゃんけん（label なし）では出さない
        this.lastHit = 'thrust';

        const baseDmg = cfg('DAMAGE.BASE_THRUST', 5);
        const pwrRate = cfg('DAMAGE.THRUST_PWR_RATE', 1.0);
        const damage = (baseDmg + (aStats.power * pwrRate)) * dmgMul * majin;   // 立ち合いのぶつかりで勝った王の先制（カチ・アゲ）は2倍・魔人の手も2倍

        def.maxStamina -= damage;
        // 追加: 現在HPもしっかり減らす
        def.stamina -= damage;

        this.ui.showDamage(def, damage, 'crit');
        def.stamina = Math.min(def.stamina, def.maxStamina);
        def.stun = Math.round(cfg('ACTION.STUN_TIME_PUSH', 100) * Skills.stunMul(this, def)); def.plainStun = false;
        atk.chargeLock = def.stun;

        // 不屈の闘志：とどめの演出（スロー・勝負あり待ち）を始める前に、耐えたかを決める
        Skills.endure(this, def);

        // 見た目だけ、元の場所から左右に回りながら飛ばされる様子を見せる（位置・判定はここで確定済み）
        this.presentSpecialMove(atk, def, 'thrust', defFromX,
            (dir === 1) ? 'thrust-attack-right' : 'thrust-attack-left', 'thrust-finish-motion');

        if(def.stamina<=0) { this.resolveMatch(atk, def, 'ko_thrust'); }
    }

    swap(def, atk, dist){
        const ax=atk.x; atk.x=def.x; def.x=ax; const dir = (atk.x > def.x) ? 1 : -1;
        atk.x += dist*dir; def.x -= (dist/2)*dir;
        this.lastHit = 'throw';
        const cost = cfg('STAMINA.SWAP_COST_NORMAL', 10);
        atk.stamina = Math.max(1, atk.stamina - cost);
    }

    superSwap(thrower, victim){
        this.ui.fx(thrower, victim, 'super');   // つかみ投げ：当たりの音は鳴らさない

        const tStats = thrower.getStats(victim);
        const dir = (thrower.x < victim.x) ? 1 : -1;

        const baseDist = cfg('ACTION.SWAP_DIST_SUPER', 220);
        const distRate = cfg('ACTION.THROW_DIST_RATE', 4.0);
        const dist = baseDist + (tStats.power * distRate);
        Skills.takeFirst(this);
        Skills.noteSpecial(this, thrower, 'throw');   // 技能：変幻自在（半分の溜めで掴み投げ）

        const victimFromX = victim.x;
        // 投げる側は、相手と反対側へのけぞる（バックドロップの形）
        const throwPose = (dir === 1) ? 'throw-posture-left' : 'throw-posture-right';
        victim.x = thrower.x - (dist * dir);

        const cost = cfg('STAMINA.SUPER_SWAP_COST', 10);
        thrower.stamina = Math.max(1, thrower.stamina - cost);

        const recoveryWait = cfg('STAMINA.RECOVERY_DELAY', 200);
        thrower.recoveryDelay = recoveryWait;

        // 溜めは要る量（ふつう75・変幻自在50）だけ使う。いなしから出した時は、もう引いてある
        if (!thrower.swapPaid) thrower.charge = Math.max(0, thrower.charge - thrower.nageNeed());
        this.ui.msg(thrower,"掴み投げ！");
        this.lastHit = 'throw';

        const baseDmg = cfg('DAMAGE.BASE_THROW', 5);
        const pwrRate = cfg('DAMAGE.THROW_PWR_RATE', 2.0);
        const damage = baseDmg + (tStats.power * pwrRate);

        victim.maxStamina -= damage;
        // 追加: 現在HPもしっかり減らす
        victim.stamina -= damage;

        this.ui.showDamage(victim, damage, 'crit');
        victim.stamina = Math.min(victim.stamina, victim.maxStamina);
        victim.stun = Math.round(cfg('ACTION.STUN_TIME_THROW', 150) * Skills.stunMul(this, victim)); victim.plainStun = false;
        thrower.chargeLock = victim.stun;

        // 不屈の闘志：とどめの演出（スロー・勝負あり待ち）を始める前に、耐えたかを決める
        Skills.endure(this, victim);

        // 見た目だけ、一回転しながら背後へ飛ばされる様子を見せる（位置・判定はここで確定済み）
        this.presentSpecialMove(thrower, victim, 'throw', victimFromX, throwPose, 'throw-finish-motion');

        if(victim.stamina<=0) { this.resolveMatch(thrower, victim, 'ko_throw'); }
    }
    isPlayerControl(p, code, action) {
        if (p.isCPU) return false;
        if (action === 'u') return code === p.controls.u;
        if (action === 'g') return !!p.controls.g && code === p.controls.g;
        if (action === 'fwd') { const opp = (p === this.p1 ? this.p2 : this.p1); const facingRight = p.x < opp.x; if (facingRight) return code === p.controls.r; else return code === p.controls.l; }
        return false;
    }

    handleGrappleCounter(atk, def, type) {
        if (type === 'push' && def.inashiTimer > 0) {
            this.endGrapple();
            this.triggerInashiSuccess(def, atk);
            return;
        }

        if (type === 'throw') {
            this.endGrapple();
            // 掛け声・構え・飛ばされる動きは superSwap の中で出す
            this.superSwap(atk, def);

            atk.cooldown = cfg('ACTION.THROW_COOLDOWN', 30);
            atk.lagHit = true;   // 投げた後の隙にぶつかられたら、はじかれてダメージ（physics）
            def.cooldown = 20;
            atk.chargeLock = 60;

            return;
        }

        this.endGrapple();
        const dir = (atk.x < def.x) ? 1 : -1;
        // 突進の構えは superPush の中で見せる
        this.superPush(atk, def, dir);

        atk.x -= 20 * dir;

        // atk.cooldown は superPush 内でハヤサに応じて設定済み（ここでは上書きしない）
        def.cooldown = 20;
        atk.chargeLock = 40;
    }

    /**
     * 必殺技を出した側の構え（のけぞり・突進）を、決めた時間だけ見せてから戻す。
     * 見た目だけの動きで、操作できるようになるタイミング（cooldown）は変えない。
     */
    showSpecialPose(p, poseClass, finishClass, slow = 1) {
        if (this.sandbox) return;
        if (typeof NetSim !== 'undefined' && NetSim.defer(this, 'showSpecialPose', arguments)) return;
        p.animClass = poseClass;
        p._poseAt = performance.now(); p._poseMs = cfg('UI.SPECIAL_POSE_MS', 600) * slow;   // 見た目だけ：掴み投げの体の切り替え（updatePoses）
        if (p.poseTimer) clearTimeout(p.poseTimer);
        p.poseTimer = setTimeout(() => {
                p.poseTimer = null;
                if (p.animClass === poseClass) p.animClass = null;
                p.el.classList.remove(poseClass);
                p.el.classList.add(finishClass);
                setTimeout(() => p.el.classList.remove(finishClass), 350);
            }, cfg('UI.SPECIAL_POSE_MS', 600) * slow);
    }
    /**
     * 寄り（組み）に入る。技能「逃げ足」の力士がいる時は組まずに、押した側が一発押して相手をはじく
     * （結婚式版の「押し込み」と同じ動き）
     */
    grappleOrBounce(master, slave) {
        if (Skills.canGrapple(this, master, slave)) this.startGrapple(master, slave);
        else this.pushOpponent(master, slave);
    }

    /**
     * 組まずに押し込む（結婚式版から）。一発ごとに相手をはっきり弾き飛ばす。
     * 相手がいなしを構えていれば、押した側が返される。
     */
    pushOpponent(atk, def) {
        if (def.inashiTimer > 0) {
            this.triggerInashiSuccess(def, atk);
            return;
        }
        const dir = (atk.x < def.x) ? 1 : -1;
        atk._pushHariteAt = performance.now();   // 見た目だけ：片方だけ前に出てぶつかった側は、少しの間 張り手の体（updatePoses）
        Skills.takeFirst(this);   // 押しのダメージ（王の先制は不発）
        this.normalPush(atk, def, dir);
        // rebound は cooldown 中しか働かないため、受け側にも必ず cooldown を入れる
        const aStats = atk.getStats(def);
        const rbVel = cfg('ACTION.PUSH_REBOUND_VELOCITY', 11);
        const pwrRate = cfg('ACTION.PUSH_REBOUND_PWR_RATE', 0.06);
        const kpA = Skills.knockPower(this, atk, aStats.power);   // 技能：鋼の弾丸はチカラ＋2 とみなす
        // 前に出ていない相手は、ぶつかり合い（二人とも前に出た時）より弱く飛ばない：ぶつかり合いで相手が弾かれる勢いを下限にする
        const dPow = def.getStats(atk).power;
        const clashVel = cfg('ACTION.REBOUND_VELOCITY', 8) * ((kpA + 3) / (dPow + 3));
        def.rebound = dir * Math.max(rbVel * (1 + (kpA - 5) * pwrRate), clashVel);
        // ぶちかましの後の隙に当たった時は、残りの隙は短くしない
        def.cooldown = Math.max((def.buchiHold || def.lagHit) ? def.cooldown : 0, Math.round(cfg('ACTION.PUSH_DEF_COOLDOWN', 18) * Skills.stunMul(this, def)));
        // 押した側も間を置く（連打で一方的にならないように）
        atk.cooldown = cfg('ACTION.PUSH_COOLDOWN', 26);
        SoundFX.playHit(false);
        this.ui.fx(atk, def, 'col');
    }

    startGrapple(master, slave, mutual = false) {
        master.stGrab = (master.stGrab || 0) + 1;   // リザルトの成績
        this.grapple.active = true; this.grapple.master = master; this.grapple.slave = slave;
        // がっぷり四つ（二人同時に組んだ）：どちらも振りほどける
        this.grapple.mutual = !!mutual;
        [master, slave].forEach(p => { p.escape = 0; p.backLock = true; p.grabT = 0; p.isPushing = false; });
        if (this.grapple.mutual) this.resetGappuri();
        // 寄りで始まった時：組まれた側は GRAB.MUTUAL_GRACE 刻みの間に掴みを押せば、がっぷり四つにできる（押し合いでほぼ同時に組んだ時）
        master.gripGrace = 0; slave.gripGrace = this.grapple.mutual ? 0 : cfg('GRAB.MUTUAL_GRACE', 8);
        // 組んだ瞬間、二人ともほんの少し止まる（GRAB.CLINCH_PAUSE 刻み）。この間は寄る・振りほどく・投げるができない
        master.gripPause = slave.gripPause = cfg('GRAB.CLINCH_PAUSE', 18);
        // 歩きながら組んだら、前を押しっぱなしのまま（止まる間 CLINCH_PAUSE が過ぎたら）そのまま運べる
        master.fwdLock = slave.fwdLock = false;
        if (typeof Skills !== 'undefined') Skills.onGrapple(this);   // 押しの専門家のバッジ
        this.setYoriText(master);
        this.ui.els.grappleInd.style.display = 'block'; SoundFX.playGrip();   // 寄り：「ギュッ」

        // 組み止められても溜めゲージは減らさない（溜めていない間に少しずつ減るので）
        slave.isCharging = false;
        SoundFX.updateCharge(slave.id, false, 0);

        const dir = (master.x < slave.x) ? 1 : -1; const mid = (master.x + slave.x) / 2;
        const hitDist = contactDist(this.p1, this.p2);
        master.x = mid - (hitDist/2 * dir); slave.x = mid + (hitDist/2 * dir);
    }
    // ---------------------------------------------------------------
    // がっぷり四つのミニゲーム（掴みボタンだけで遊ぶ。毎回 目押し・連打・ハンノウ から1つ。gpKind 0/1/2）
    //   どれも5秒以内に決着。勝った方が「寄り」、負けた方はタメ 0＋しばらく溜められない（大負けは長く：gappuriBig）
    //   ・連打（1）：先に自分の回数（gpGoal：GAPPURI.RENDA_GOAL＝10 から、チカラ 5 より 3 高いごとに 1 回減る・3 低いごとに 1 回増える）
    //       押した方が勝ち。GAPPURI.TIME たっても届かなければ、残りの回数が少ない方。
    //       負けた方が半分以下なら大負け。同じ回数ならタイリョク→ランダム
    //   ・ハンノウ（2）：合図（「オセ」）が出たら先に押した方が勝ち。合図の前に押すと「お手つき」で大負け。押さなくても大負け。
    //       合図は 0.5〜2.5秒のどこか。合図から1秒たつか、二人とも押したら終わり。二人ともお手つき・押さないはタイリョク→ランダム
    //   ・目押し（0）は下のとおり。先に 100％ で止めたら、時間を待たずにその場で大勝ち。二人とも止めたら、すぐ結果
    // 目押し
    //   3秒（GAPPURI.TIME）を数える間、二人それぞれのゲージが下から上へ塗られ、上まで行くと下に戻って繰り返す。
    //   掴みボタンを1回だけ押して止める（上を狙いすぎると、戻った所で止まって 0％近くになる）。
    //   止めた所が上の端に近いほど高い「％」（上の端で 100％、下の端で 0％）。3秒たったら「デデン！」と％を見せて、
    //   ％の高かった方が「寄り」になる。
    //   押さなかった方は 0％。同じ％（二人とも押さなかった時も）は、もう一度数え直す。3回続けて同じなら、タイリョクの残りが多い方が寄り
    //   （それも同じならランダム）。
    //   速さ：ギジュツが高いほどゆっくり。負けた方のタメは 0 になる。
    //   紫の位置は刻みの数だけで決める（遠隔でも両者で同じになる）。状態は力士の gp〜 の項目（遠隔の保存に入る）
    //     gpT 往復の刻み／gpStop 止めた所（-1 はまだ）／gpClock 残りの刻み（二人とも同じ値）／gpShow 結果を見せている残りの刻み
    // ---------------------------------------------------------------
    resetGappuri(again = false) {
        const time = cfg('GAPPURI.TIME', 180);
        // 「のこった！」の掛け声が残っていれば、すぐ消す（がっぷり四つの表示と重ならないように）
        if (this.callHideTimer) { clearTimeout(this.callHideTimer); this.callHideTimer = null; }
        if (this.ui && this.ui.els.call) this.ui.els.call.style.display = 'none';
        // どのミニゲームか（数え直しの時は同じもの）。遠隔では二人で同じになる乱数。稽古の「がっぷり四つ（下）」は目押しだけ
        const rnd = salt => (typeof NetSim !== 'undefined' && NetSim.online) ? NetSim.detRandom(salt) : Math.random();
        // 稽古の「がっぷり四つ（下）」は、段ごとに決まったミニゲーム（やることの gpKind）
        const KG = this.keikoOn() && typeof Keiko !== 'undefined' && Keiko.lesson ? Keiko.lesson.goals[Keiko.currentGoal()] : null;
        const fixed = KG && KG.gpKind !== undefined ? KG.gpKind : -1;
        const kind = again ? (this.p1.gpKind || 0) : fixed >= 0 ? fixed : Math.min(2, Math.floor(rnd(78) * 3));
        // ハンノウの合図までの刻み（GAPPURI.SIG_MIN〜SIG_MAX）。合図から GAPPURI.REACT_TIME で終わり
        const sig = Math.round(cfg('GAPPURI.SIG_MIN', 30) + rnd(79) * (cfg('GAPPURI.SIG_MAX', 150) - cfg('GAPPURI.SIG_MIN', 30)));
        const clock = kind === 2 ? sig + cfg('GAPPURI.REACT_TIME', 60) : time;
        [this.p1, this.p2].forEach(p => {
            p.gpT = 0; p.gpStop = -1; p.gpClock = clock; p.gpShow = 0; p.gpCpuPrev = true; p.gpTies = again ? (p.gpTies || 0) + 1 : 0;
            p.gpKind = kind; p.gpCount = 0; p.gpSig = kind === 2 ? sig : 0; p.gpFoul = false; p.gpReact = -1;
            // 能力の効き（始めに決めておく。小数は使わない）
            //   レンダ＝チカラ：勝ちに要る回数 gpGoal ／ ハンノウ＝ハヤサ：2 高いごとに 1 刻み早く数える gpBonus
            const st = p.getStats ? p.getStats(p === this.p1 ? this.p2 : this.p1) : { power: 5, speed: 5 };
            p.gpGoal = Math.max(5, Math.min(15, cfg('GAPPURI.RENDA_GOAL', 10) - Math.trunc((Math.round(st.power) - 5) / 3)));
            p.gpBonus = Math.trunc((Math.round(st.speed) - 5) / 2);
        });
    }

    /** ハンノウ：合図から押すまでの刻み（ハヤサの分 gpBonus を引く。0 より小さくはしない） */
    gappuriReact(p) { return Math.max(0, (p.gpReact || 0) - (p.gpBonus || 0)); }

    /** ハンノウの合図が出ているか */
    gappuriSignal(p) { return (p.gpKind === 2) && (p.gpT || 0) >= (p.gpSig || 0); }

    /** 下から上まで1回にかかる刻み（ギジュツ5で GAPPURI.PERIOD。ギジュツが高いほど長く＝ゆっくり） */
    gappuriPeriod(p) {
        const other = p === this.p1 ? this.p2 : this.p1;
        const tech = p.getStats ? p.getStats(other).tech : 5;
        const base = cfg('GAPPURI.PERIOD', 24) * (1 + (tech - 5) * cfg('GAPPURI.TECH_SLOW', 0.1));
        return Math.max(10, Math.min(60, Math.round(base)));
    }

    /** ゲージの高さ（0＝下の端、1＝上の端。上まで行ったら次の刻みで 0 に戻る）。止めた後は止めた所 */
    gappuriPos(p) {
        if ((p.gpStop ?? -1) >= 0) return p.gpStop;
        const per = this.gappuriPeriod(p);
        return ((p.gpT || 0) % per) / (per - 1);
    }

    /**
     * 勝ち負けを比べる点（高い方が勝ち）。
     *   目押し：止めた所の「％」（上の端 100、下の端 0。小数1桁。押していなければ 0）／連打：押した回数／
     *   ハンノウ：合図から押すまでが速いほど高い（押さないは −1、お手つきは −2。お手つきした方が必ず負け）
     */
    gappuriScore(p) {
        if (p.gpKind === 1) return (p.gpCount || 0) - (p.gpGoal || 10);   // 残りの回数が少ないほど高い（届いたら 0）
        if (p.gpKind === 2) return p.gpFoul ? -2 : (p.gpReact ?? -1) < 0 ? -1 : 1000 - this.gappuriReact(p);
        if ((p.gpStop ?? -1) < 0) return 0;
        return Math.round(p.gpStop * 1000) / 10;
    }

    /** 勝った方 w と負けた方 l で、大負けか（目押し：100％で止めた・差が GAPPURI.BIG_LOSS 以上／連打：負けた方が勝った方の半分以下／ハンノウ：お手つき・押さない） */
    gappuriBig(w, l) {
        if (w.gpKind === 1) return (l.gpCount || 0) * 2 <= (l.gpGoal || 10);   // 負けた方が、自分の回数の半分も押せていない
        if (w.gpKind === 2) return this.gappuriScore(l) < 0;
        return this.gappuriScore(w) >= 100 || this.gappuriScore(w) - this.gappuriScore(l) >= cfg('GAPPURI.BIG_LOSS', 50);
    }

    gappuriPress(p) {
        if (!this.grapple.active || !this.grapple.mutual || (p.gpShow || 0) > 0 || (p.gpClock || 0) <= 0) return;
        if (p.gpKind === 1) { if ((p.gpCount || 0) < (p.gpGoal || 10)) { p.gpCount = (p.gpCount || 0) + 1; SoundFX.playTone('beep'); } return; }
        if ((p.gpStop ?? -1) >= 0) return;   // 目押し・ハンノウは1回だけ
        if (p.gpKind === 2) {
            p.gpStop = 1;
            if (this.gappuriSignal(p)) p.gpReact = (p.gpT || 0) - (p.gpSig || 0);
            else { p.gpFoul = true; SoundFX.playTone('buzz'); return; }
            SoundFX.playTone('beep');
            return;
        }
        p.gpStop = this.gappuriPos(p);
        SoundFX.playTone('beep');   // ハンノウ・レンダと同じ「ピッ」
    }

    updateGappuri(p1AIKeys, p2AIKeys) {
        const P = [this.p1, this.p2];
        // 結果を見せている間
        if (this.p1.gpShow > 0) {
            P.forEach(p => { p.gpShow--; });
            if (this.p1.gpShow > 0) return;
            const a = this.gappuriScore(this.p1), b = this.gappuriScore(this.p2);
            if (a !== b) { this.gappuriWin(a > b ? this.p1 : this.p2); return; }
            // 同じなら数え直し（目押しだけ）。3回目も同じ・連打とハンノウの同じは、タイリョクの残りが多い方（同じならランダム）
            if (this.p1.gpKind === 0 && (this.p1.gpTies || 0) + 1 < cfg('GAPPURI.TIE_LIMIT', 3)) { this.resetGappuri(true); return; }
            const [x, y] = [this.p1, this.p2];
            // タイリョクも同じなら、どちらが寄るかはランダム（遠隔では二人で同じになる乱数）
            const roll = (typeof NetSim !== 'undefined' && NetSim.online) ? NetSim.detRandom(77) : Math.random();
            const win = x.stamina !== y.stamina ? (x.stamina > y.stamina ? x : y) : (roll < 0.5 ? x : y);
            this.gappuriWin(win);
            return;
        }
        for (const p of P) {
            p.isPushing = false; p.isCharging = false;
            if ((p.gpStop ?? -1) < 0 || p.gpKind !== 0) p.gpT = (p.gpT || 0) + 1;
            if (p === this.p1 && p.gpKind === 2 && p.gpT === p.gpSig) SoundFX.playTone('signal');   // ハンノウの合図
            if (p.gpClock > 0) p.gpClock--;
            // CPU は掴みボタンを押した瞬間に止める（人は handleGrappleInput から）
            if (p.isCPU) {
                const k = p === this.p1 ? p1AIKeys : p2AIKeys;
                const on = !!(k && p.controls.g && k.has(p.controls.g));
                if (on && !p.gpCpuPrev) this.gappuriPress(p);
                p.gpCpuPrev = on;
            }
        }
        SoundFX.updateCharge('p1', false, this.p1.charge); SoundFX.updateCharge('p2', false, this.p2.charge);
        // メオシ：先に 100％ で止めたら（大勝ち）、または二人とも止めたら、すぐ結果
        if (this.p1.gpKind === 0 && this.p1.gpClock > 0 && (P.some(p => this.gappuriScore(p) >= 100) || P.every(p => (p.gpStop ?? -1) >= 0))) P.forEach(p => { p.gpClock = 0; });
        // 連打：どちらかが自分の回数に届いたら、すぐ結果（同じ刻みで二人とも届いたら同点）
        if (this.p1.gpKind === 1 && this.p1.gpClock > 0 && P.some(p => (p.gpCount || 0) >= (p.gpGoal || 10))) P.forEach(p => { p.gpClock = 0; });
        // ハンノウ：二人とも押した（お手つきも）か、どちらかがお手つきしたら、すぐ結果
        if (this.p1.gpKind === 2 && this.p1.gpClock > 0) {
            const done = p => (p.gpStop ?? -1) >= 0;
            if ((done(this.p1) && done(this.p2)) || this.p1.gpFoul || this.p2.gpFoul) P.forEach(p => { p.gpClock = 0; });
        }
        // 時間がたったら結果を見せる（目押しは、二人とも押していても、時間までは見せない）
        if (this.p1.gpClock <= 0) {
            P.forEach(p => { p.gpShow = cfg('GAPPURI.SHOW', 80); });
            SoundFX.playReveal();   // クイズの出題のような「デデン！」
        }
    }

    /** 目押しの勝負に勝った：その力士が寄る側になる。負けた方のタメは 0 */
    gappuriWin(p) {
        const g = this.grapple;
        const other = p === this.p1 ? this.p2 : this.p1;
        const big = this.gappuriBig(p, other);   // 止めた所を消す前に、大負けかを出しておく
        g.master = p; g.slave = other; g.mutual = false;
        [p, other].forEach(x => { x.escape = 0; x.backLock = true; x.fwdLock = true; x.gpStop = -1; x.gpShow = 0; });
        other.charge = 0; other.isCharging = false; SoundFX.updateCharge(other.id, false, 0);
        // 負けた方は GAPPURI.LOSE_LOCK 刻み溜められない（差が GAPPURI.BIG_LOSS 以上の大負けは GAPPURI.BIG_LOSE_LOCK 刻み）
        other.chargeLock = Math.max(other.chargeLock || 0, big ? cfg('GAPPURI.BIG_LOSE_LOCK', 120) : cfg('GAPPURI.LOSE_LOCK', 60));
        p.gripPause = other.gripPause = cfg('GRAB.CLINCH_PAUSE', 18);
        this.setYoriText(p);
        SoundFX.playGrip();
    }

    endGrapple() {
        const was = this.grapple.active;
        this.grapple.active = false; this.grapple.master = null; this.grapple.slave = null; this.grapple.mutual = false;
        if (was && typeof Skills !== 'undefined') Skills.onGrapple(this);   // 押しの専門家のバッジ
        this.ui.els.grappleInd.style.display = 'none';
    }

    /**
     * 押し合いの小さなダメージの数字。毎刻み出すと「ズダダダ」と連打に見えるので、
     * ためておいて約0.3秒ごとに合計を1つだけ出す（数字の表示だけ。減り方は変えない）
     */
    showPushDamage(p, dmg) {
        if (this.sandbox) return;
        // 遠隔の計算し直し（巻き戻し）の間は数えない。数えると、同じ押しの分が何度も足されて数字が続けて出る
        if (typeof NetSim !== 'undefined' && NetSim.online && NetSim.resim) return;
        const now = performance.now();
        p._pushDmg = (p._pushDmg || 0) + dmg;
        if (!p._pushDmgAt || now - p._pushDmgAt >= 300) {
            this.ui.showDamage(p, Math.round(p._pushDmg * 10) / 10);
            p._pushDmg = 0;
            p._pushDmgAt = now;
        }
    }

    checkWin(){
        if(this.state.processingEnd) return;

        // --- スタミナ判定 ---
        const p1Dead = this.p1.stamina <= 0;
        const p2Dead = this.p2.stamina <= 0;

        // 両者スタミナ切れ（同体）
        if (p1Dead && p2Dead) {
            this.p1.stamina = 0;
            this.p2.stamina = 0;
            this.resolveDraw();
            this.stopInashiSound();
            return;
        }

        if (p1Dead) {
            this.p1.stamina = 0;
            this.resolveMatch(this.p2, this.p1, 'exhaustion');
            this.stopInashiSound();
            return;
        }
        if (p2Dead) {
            this.p2.stamina = 0;
            this.resolveMatch(this.p1, this.p2, 'exhaustion');
            this.stopInashiSound();
            return;
        }

        // --- 土俵際判定 ---
        const p1Out = this.isOutOfRing(this.p1);
        const p2Out = this.isOutOfRing(this.p2);

        // トランポリン：組んだまま二人とも土俵の外に着地したら、より外側にいる方の負け
        if (p1Out && p2Out && Stages.kind(this) === 'trampoline') {
            const outer = Stages.outerOf(this, this.p1, this.p2);
            if (outer) {
                const inner = outer === this.p1 ? this.p2 : this.p1;
                this.resolveMatch(inner, outer, 'ringout');
                this.stopInashiSound();
                return;
            }
        }

        // 両者リングアウト（同体）
        if (p1Out && p2Out) {
            this.resolveDraw();
            this.stopInashiSound();
            return;
        }

        if(p1Out) {
            this.resolveMatch(this.p2, this.p1, 'ringout');
            this.stopInashiSound();
        }
        else if(p2Out) {
            this.resolveMatch(this.p1, this.p2, 'ringout');
            this.stopInashiSound();
        }
    }

    /** 土俵を割るまでの残り距離（dir: -1=左の俵 / +1=右の俵）。isOutOfRing と同じ測り方 */
    edgeRoom(p, dir) {
        const leftLimit = cfg('GAME_RULES.RING_EDGE_LEFT', 115);
        const rightLimit = cfg('GAME_RULES.RING_EDGE_RIGHT', 1085);
        const centerX = p.x + 65, footSpread = p.toeReach ? p.toeReach() : 54.4;
        return dir < 0 ? (centerX - footSpread) - leftLimit : rightLimit - (centerX + footSpread);
    }

    /** 力士の足が土俵の外に出ているか */
    isOutOfRing(p) {
        // トランポリンで宙にいる間は、まだ土俵を割っていない（土俵の外に着地したら勇み足）
        if (Stages.airborne(this, p)) return false;
        const leftLimit = cfg('GAME_RULES.RING_EDGE_LEFT', 115);
        const rightLimit = cfg('GAME_RULES.RING_EDGE_RIGHT', 1085);
        const centerX = p.x + 65;
        // 見た目の足先（体重で決まる横幅：Player.toeReach）が俵の外側の端を越えたら、土俵を割った
        const footSpread = p.toeReach ? p.toeReach() : 54.4;
        return (centerX - footSpread < leftLimit || centerX + footSpread > rightLimit);
    }

    /**
     * 必殺技（ぶちかまし・掴み投げ）の決まり方を見せる。
     * その技でとどめ（スタミナ切れ・土俵の外）になる時は、動きとボイスをさらにゆっくりにする。
     * 見た目と音だけで、位置・判定・勝敗はすでに決まっている。
     */
    presentSpecialMove(atk, def, kind, defFromX, poseClass, finishClass) {
        if (this.sandbox) return;
        // 巻き戻しの計算し直し中は見せない（NetSim が後でまとめて1回だけ見せる）
        if (typeof NetSim !== 'undefined' && NetSim.defer(this, 'presentSpecialMove', arguments)) return;
        const finisher = def.stamina <= 0 || this.isOutOfRing(def);
        const slow = finisher ? cfg('UI.FINISH_SLOW_RATE', 2.5) : 1;

        if (finisher) {
            // とどめの掛け声は、曲よりさらにゆっくり（音の高さは変えない）
            SoundFX.playVoiceDramatic('dosukoi', cfg('UI.FINISH_SHOUT_RATE', 0.5));
            // 曲と行司の声もゆっくりに（音の高さは変えない）、曲の音量は下げる。「勝負あり」で元に戻す
            SoundFX.startFinisherAudio(cfg('UI.FINISH_VOICE_RATE', 0.7), cfg('UI.FINISH_BGM_VOLUME', 0.3));
        }
        else SoundFX.playShout('dosukoi');

        const ms = (kind === 'throw')
            ? this.ui.animateThrowFlight(def, defFromX, slow, finisher)
            : this.ui.animateThrustKnockback(def, defFromX, slow, finisher);
        this.showSpecialPose(atk, poseClass, finishClass, slow);

        // とどめの時は、カメラを二人に寄せ、ゆっくりの動きを見終わるまで「勝負あり」を待たせる
        if (finisher) {
            this.ui.zoomOnFinisher(atk, def, kind, ms || 0);
            this.ui.startSlowmoFx(def, ms || 0);   // 残像・ふちのぼかしなど、スローモーションの見た目
        }
        this.finisherHoldMs = finisher ? (ms || 0) : 0;
    }

    resolveDraw() {
        if(this.state.processingEnd) return;
        if (this.sandbox) { this.sandboxEnd = 'draw'; this.state.processingEnd = true; return; }
        if (this.keikoOn()) { Keiko.onEnd(this, null, null, 'draw'); return; }   // 稽古は結果の画面を出さない
        if (typeof NetSim !== 'undefined' && !NetSim.allowDecision()) return;
        this.state.processingEnd = true;
        this.finisherHoldMs = 0;   // 同体では必殺技のとどめ待ちを使わない

        // 追加: 試合が早すぎた場合の非表示タイマーをキャンセル
        if (this.callHideTimer) clearTimeout(this.callHideTimer);

        this.p1.spiritActive = false;
        this.p2.spiritActive = false;
        this.p1.reversalActive = false;
        this.p2.reversalActive = false;

        this.stopInashiSound();
        this.state.active = false;

        this.endGrapple();

        this.ui.triggerDoubleSlowMotion(this.p1, this.p2);

        this.transitionAction = () => { this.endRoundDraw(); };
        this.transitionTimer = 90;
    }

    // 取り直し画面進行
    async endRoundDraw() {
        SoundFX.playVoice('monoii'); // ここで monoii.mp3 を再生
        SoundFX.updateCharge('p1',0); SoundFX.updateCharge('p2',0);
        // 削除: ここにあった classList.remove('gyoji-confused') を削除！
        // これにより、暗転してリセットされるまで回転し続けます
        this.ui.setGyojiImage('syoubuari');
        // ① 行司「ものいい！」
        this.ui.els.call.style.display = 'block';
        this.ui.els.call.textContent = 'ものいい！';
        // ※回転中なので反転などは気にしなくてOK
        this.ui.startGyojiConfusion();
        await wait(1800);
        if (this.state.aborted) return;
        this.ui.els.call.style.display = 'none';
        this.ui.els.res.classList.add('visible');
        document.getElementById('kimarite-display').textContent = "同体";
        document.getElementById('win-message').textContent = "取り直し";

        const btn = document.getElementById('next-btn');
        const btnText = "再戦する";
        btn.textContent = `${btnText} (3)`;
        btn.style.display = 'inline-block';
        btn.disabled = false;

        let count = 3;
        if (this.autoAdvanceTimer) clearInterval(this.autoAdvanceTimer);

        const proceed = async () => {
            if (this.state.paused) return;
            if (this.autoAdvanceTimer) { clearInterval(this.autoAdvanceTimer); this.autoAdvanceTimer = null; }
            if(btn.disabled) return;

            btn.disabled = true;

            // 暗転演出
            this.ui.els.dayOverlay.classList.add('visible', 'instant');
            this.ui.els.dayOverlay.textContent = this.getRoundName();

            await wait(100); await this.waitForPause();

            requestAnimationFrame(() => {
                    this.ui.els.dayOverlay.classList.remove('instant');
                    this.startMatch(true);
                });
        };

        btn.onclick = proceed;
        this.autoAdvanceTimer = setInterval(() => {
                if(!this.state.paused) {
                    count--;
                    if (count > 0) { btn.textContent = `${btnText} (${count})`; } else { proceed(); }
                }
            }, 1000);
    }

    updateVisualEffects() {
        // 試合中以外は完全に消す
        if (!this.state.active && !this.state.processingEnd) {
            [this.p1, this.p2].forEach(p => {
                    const targets = [p.el];
                    if (p.dom && p.dom.bar) targets.push(p.dom.bar);
                    if (p.dom && p.dom.chargeOuter) targets.push(p.dom.chargeOuter);

                    targets.forEach(t => {
                            if(t) {
                                t.classList.remove('aura-yellow', 'aura-blue', 'spirit-high', 'spirit-low');
                                // 削除: t.style.flexDirection = '';
                            }
                        });
                });
            return;
        }

        [this.p1, this.p2].forEach(p => {
                const targets = [p.el];
                if (p.dom && p.dom.bar) targets.push(p.dom.bar);
                if (p.dom && p.dom.chargeOuter) targets.push(p.dom.chargeOuter);

                if (p.isDefeated) {
                    targets.forEach(t => {
                            if(t) {
                                t.classList.remove('aura-yellow', 'aura-blue', 'spirit-high', 'spirit-low');
                                // 削除: t.style.flexDirection = '';
                            }
                        });
                    return;
                }

                // --- ギャクテン (Reversal) のエフェクト解除 ---
                if (!p.reversalActive || p.stamina <= 0 || p.miss > 0 || p.stun > 0) {
                    targets.forEach(t => { if(t) t.classList.remove('aura-yellow', 'aura-blue'); });
                }

                // --- キモチ (Spirit) ---
                if (p.spiritActive && p.stamina > 0 && p.miss <= 0 && p.stun <= 0) {
                    let spiritVal = p.baseStats.spirit || 5;
                    let baseClass = null;

                    if (spiritVal >= 8) {
                        baseClass = 'spirit-high';
                    } else if (spiritVal <= 3) {
                        baseClass = 'spirit-low';
                    }

                    if (baseClass) {
                        targets.forEach(t => {
                                if (!t) return;

                                // クラス適用
                                if (!t.classList.contains(baseClass)) {
                                    t.classList.remove('spirit-high', 'spirit-low');
                                    t.classList.add(baseClass);
                                }

                                // 修正: P2の row-reverse 強制処理を削除
                                // ui.js の scaleX(-1) と競合して表示がおかしくなるのを防ぐため
                                // if (p.id === 'p2') { t.style.flexDirection = 'row-reverse'; } ... は削除
                            });
                    } else {
                        // 4～7の範囲に入った場合はクラスを削除
                        targets.forEach(t => {
                                if(t) {
                                    t.classList.remove('spirit-high', 'spirit-low');
                                    // 削除: t.style.flexDirection = '';
                                }
                            });
                    }
                } else {
                    // 非アクティブ時
                    targets.forEach(t => {
                            if(t) {
                                t.classList.remove('spirit-high', 'spirit-low');
                                // 削除: t.style.flexDirection = '';
                            }
                        });
                }
            });
    }

    stopInashiSound() {
        SoundFX.updateInashi('p1', false);
        SoundFX.updateInashi('p2', false);
    }

    // 立ち合いで手を選ぶまでの刻み（10秒）。過ぎたら何も選ばなかったことにする（相手に向かって歩くだけ）
    get TACHIAI_PICK_FRAMES() { return cfg('GRAB.TACHIAI_PICK_FRAMES', 600); }

    resolveMatch(winner, loser, reason) {
        if(this.state.processingEnd) return;
        // CPUの先読み（お試し計算）では、勝ち負けだけ記録して演出はしない
        if (this.sandbox) { this.sandboxEnd = winner.id; this.state.processingEnd = true; return; }
        if (this.keikoOn()) { Keiko.onEnd(this, winner, loser, reason); return; }   // 稽古は結果の画面を出さない
        // オンライン対戦では、両者の入力が確定した刻みでだけ勝負ありにする（予想の入力で決着させない）
        if (typeof NetSim !== 'undefined' && !NetSim.allowDecision()) return;
        this.state.processingEnd = true;
        this.p1.spiritActive = false;
        this.p2.spiritActive = false;
        this.p1.reversalActive = false;
        this.p2.reversalActive = false;
        const kimarite = this.kimariteOf(winner, loser, reason);
        this.stopInashiSound();
        this.startSlowMotion(winner.name, loser, kimarite);
    }

    /** 決まり手（勝負ありの時の様子から。稽古でも倒れ方を決めるのに使う） */
    kimariteOf(winner, loser, reason) {
        let kimarite = "決まり手不明";

        const hitDist = contactDist(this.p1, this.p2);
        const isContact = Math.abs(this.p1.x - this.p2.x) <= (hitDist + 20);

        if (reason === 'idle') {
            kimarite = "不戦勝（時間切れ）";
        } else if (winner.actionType === 'inashi' || (reason === 'ringout' && loser.inashiStumble > 0)) {
            kimarite = "突き落とし";
        } else {
            if (reason === 'ringout') {
                // 修正: 攻撃の影響下（スタン中 or 吹っ飛び中）にあるかチェック
                // スタンが残っている、または 弾かれ速度(rebound)がまだ残っている場合は「攻撃による決着」とみなす
                const isUnderInfluence = (loser.stun > 0 || Math.abs(loser.rebound) > 0.5 || (loser.knocked && loser.cooldown > 0));

                // 接触しておらず、かつ「攻撃の影響」がもう無ければ、過去に被弾していても「勇み足」にする
                if (!isContact && (!this.lastHit || !isUnderInfluence)) {
                    kimarite = "勇み足";
                }
                else if (this.lastHit === 'throw') kimarite = "上手出し投げ";
                else if (this.lastHit === 'thrust') kimarite = "突き出し";
                else kimarite = "寄り切り";
            }
            else {
                switch(reason) {
                    case 'ko_throw':    kimarite = "上手投げ"; break;
                    case 'ko_thrust':   kimarite = "突き倒し"; break;
                    case 'ko_push':     kimarite = "押し倒し"; break;
                    default:            kimarite = "押し倒し"; break;
                }
            }
        }
        return kimarite;
    }

    /**
     * 体のポーズ（config.js の bodyPoseFile）
     *   仕切り（掛け声から立ち合いまで）… キーを押していれば ready（手をつく）、押していなければ sit
     *   勝って相手が倒れた後（勝負あり）… sit
     *   それ以外 … stand
     */
    updatePoses() {
        if (!this.p1 || !this.p2) return;
        [this.p1, this.p2].forEach(p => {
            let pose = 'stand';
            // いなしの体をやめる：相手のおっとっとが終わった時、いなした側が動いた・溜めた・組みに出た時（動けるのにいなしの体のまま歩かない）
            if (p._inashiHold && (!((p === this.p1 ? this.p2 : this.p1).inashiStumble > 0)
                    || Math.abs(p.x - (p._inashiHoldX ?? p.x)) > 0.5 || p.isCharging || p.grabT > 0 || p.cooldown > 0)) p._inashiHold = false;
            if (this.state.shikiri) pose = (this.state.tachiai && p.tachiaiHeld) ? 'ready' : 'sit';
            else if (p.sonkyo && !p.isDefeated) pose = (performance.now() - (p._winAt || 0) < 500) ? 'win1' : 'win2';   // 勝った方は win1 を 0.5 秒、そのあと win2 のまま
            else if (!p.isDefeated && this.grapple.active && (this.grapple.master === p || this.grapple.mutual)) {
                // 寄り：組んだ側（がっぷり四つなら二人とも）は寄りの体で相手の方を向く。組まれた側はそのまま
                const opp = p === this.p1 ? this.p2 : this.p1;
                // 片方だけの寄りは、向こうの腕・前の足を相手の後ろに回す（yori_front ＋ 奥の層。js/ui/ui.js の applyPose）
                pose = this.grapple.mutual ? 'yori' : 'yori_front'; p._face = opp.x >= p.x ? 1 : -1;
            }
            else if (!p.isDefeated && p.grabT > 0) {
                // 組みに出ている間（シュッと出て戻るまで）も寄りの体で相手の方を向く
                const opp = p === this.p1 ? this.p2 : this.p1;
                pose = 'yori'; p._face = opp.x >= p.x ? 1 : -1;
            }
            else if (!p.isDefeated && p.inashiStumble > 0) { pose = 'yori'; p._face = p._ottoDir || 1; }   // いなされた後のおっとっと
            else if (!p.isDefeated && (p.inashiTimer > 0 || (p._inashiHold && (p === this.p1 ? this.p2 : this.p1).inashiStumble > 0))) {
                pose = 'inashi2';   // いなしを構えている間と、いなしが決まってから相手が動けるようになるまで
            }
            else if (!p.isDefeated && p.animClass && p.animClass.indexOf('throw-posture') === 0) {
                // 掴み投げ：はじめは掴み（寄りの体で投げる前の向き。THROW_GRAB_RATIO）、そのあとはいなしの体
                const half = performance.now() - (p._poseAt || 0) < (p._poseMs || 600) * THROW_GRAB_RATIO;
                pose = half ? 'yori' : 'inashi2'; p._face = p.animClass === 'throw-posture-left' ? 1 : -1;
            }
            else if (!p.isDefeated && (((p.buchiHold && p.cooldown > 0) || (p.animClass && p.animClass.indexOf('thrust-attack') === 0 && this.state.processingEnd))
                    || p.tachiaiRun === 'buchi' || (p.clashBounce === 2 && p.cooldown > 0))) {
                // ぶちかまし：突っ込んでから動けるようになるまで（showSpecialPose。動けるようになったら、体の動きの途中でも立ち姿勢に戻す。
                // 勝負が決まった時はそのまま）、立ち合いでぶつかりを選んで相手へ向かっていく間、
                // ぶちかまし同士で弾き合って動けない間。顔は前へ傾ける（POSE_HEAD_TILT）
                const opp = p === this.p1 ? this.p2 : this.p1;
                // 神の手（永安）は、大きな手で突く
                pose = p.el && p.el.querySelector('img.body-img[data-pose="kaminote"]') ? 'kaminote' : 'buchikamashi'; p._face = opp.x >= p.x ? 1 : -1;
            }
            else if (!p.isDefeated && ((p.clashBounce && p.cooldown > 0) || performance.now() - (p._pushHariteAt || 0) < PUSH_HARITE_MS)) {
                // 張り手：ぶつかり合って弾かれ、動けない間だけ。動けるようになったら立ち姿勢に戻す。相手の方を向く
                const opp = p === this.p1 ? this.p2 : this.p1;
                pose = 'harite'; p._face = opp.x >= p.x ? 1 : -1;
            }
            if (pose === 'stand') pose = this.walkPose(p); else p._walkAt = 0;
            // 負けて倒れる：倒れの絵があれば、1枚目 → 横に倒れ始める時（ui.js の triggerSlowMotion）から FALL_FIRST_MS 後に2枚目
            if (p.isDefeated && p._fallKind && p.el && p.el.querySelector('img.body-img[data-pose="fall1"]')) {
                const fp = FALL_POSES[p._fallKind];
                pose = (p.isThrown || (p._fallDirAt && performance.now() - p._fallDirAt >= FALL_FIRST_MS)) ? fp[1] : fp[0];   // 投げられた時は始めから2枚目
            }
            this.ui.setPose(p, pose);
            // 片方だけの寄りは、寄っている側を手前（上の重なり）に出す。がっぷり四つ・寄りでない時はいつもの重なり
            const front = this.grapple.active && !this.grapple.mutual && this.grapple.master === p && !p.isDefeated;
            const z = front || pose === 'kaminote' ? '12' : '';   // 神の手も、大きな手が相手の後ろに隠れないように手前
            if (p.el && p.el.style.zIndex !== z) p.el.style.zIndex = z;
        });
    }

    /**
     * 歩いている間のすり足の絵（config.js の WALK_POSES）。見た目だけ。歩いていなければ stand。
     * 自分で歩いた距離で絵を替える。いつも相手の方を向き、下がる時は逆の順に替える
     */
    walkPose(p) {
        const opp = p === this.p1 ? this.p2 : this.p1, now = performance.now();
        const dx = p.x - (p._walkX ?? p.x); p._walkX = p.x;
        if (p.isDefeated || !this.state.active || this.grapple.active || p.cooldown > 0 || p.miss > 0) { p._walkAt = 0; return 'stand'; }
        // 歩くキーで動いた時だけ（弾かれた・押されたで動いた時は立ち姿勢のまま）
        if (p._walkDir && Math.abs(dx) > 0.05 && Math.abs(dx) < 30) {
            const face = opp.x >= p.x ? 1 : -1, sum = WALK_STEP.reduce((a, b) => a + b);
            if (!p._walkAt) p._walkD = dx * face >= 0 ? 0 : sum - 0.01;   // 歩き始め：前へは 1 枚目から、後ろへは最後の絵から
            const s = p.visualScale ? p.visualScale().x : 1;
            p._walkD = (((p._walkD + dx * face * 478 / 130 / (s * POSE_BODY_SCALE.walk1[0])) % sum) + sum) % sum;
            p._walkAt = now; p._face = face;
        }
        if (!p._walkAt || now - p._walkAt > WALK_HOLD_MS) { p._walkAt = 0; return 'stand'; }
        let d = p._walkD, i = 0;
        while (i < WALK_STEP.length - 1 && d >= WALK_STEP[i]) d -= WALK_STEP[i++];
        return WALK_POSES[i];
    }

    /** 倒れの絵の向き（前に落ちる／後ろへ倒れる）を決める。本番と稽古の両方から */
    setFallKind(loser, winner, kimarite) {
        loser._fallKind = null; loser._fallDirAt = 0; loser._fallRollAt = 0;
        if (kimarite.includes('不戦勝')) return;
        const away = loser.x >= winner.x ? 1 : -1;
        // 掴み投げ：宙で回りながら崩れ落ちる絵（後ろへ倒れる時の2枚目）になり、着地してから背中が着くまで転がる（ui.js の triggerSlowMotion）
        if (loser.isThrown) { loser._fallKind = 'back'; loser._face = -away; return; }
        // 勇み足でも、後ずさり（後ろへ歩くキー）で出た時は、相手の方を向いたまま後ろへ倒れる
        if (kimarite === '突き落とし' || (kimarite === '勇み足' && loser._walkDir !== -1)) {
            loser._fallKind = 'fwd';
            loser._face = (kimarite === '突き落とし' && loser.inashiStumble > 0 && loser._ottoDir) ? loser._ottoDir : away;
        } else { loser._fallKind = 'back'; loser._face = -away; }
    }

    startSlowMotion(wName, loser, kimarite) {
        this.state.shikiri = false;
        this.state.active = false;
        this.ui.stopGyojiCalls();
        this.endGrapple();
        // おっとっと（いなされた後のよろけ）の動きが残っていると、倒れる回転（1.5秒）を上書きして一瞬で横になるので止める
        this.ui.stopOttoto(this.p1); this.ui.stopOttoto(this.p2);
        loser.isDefeated = true;
        if(kimarite.includes('投げ')) loser.isThrown = true;
        const winner = (loser === this.p1) ? this.p2 : this.p1;
        // 倒れの絵（config.js の FALL_POSES）：前に落ちる負けは向いている方へ、後ろへ倒れる負けは相手の方を向いたまま後ろへ。
        //   投げ・不戦勝は今までどおり横に倒す。向きは見た目だけ（両方の画面で同じに決まる）
        this.setFallKind(loser, winner, kimarite);
        this.ui.triggerSlowMotion(loser, winner);
        this.transitionAction = () => { this.endRound(wName, loser, kimarite); };
        this.transitionTimer = 90; // 1.5秒 (60fps × 1.5)
        // 必殺技がとどめの時は、ゆっくりの動きを見終えてから「勝負あり」にする。
        // 画面の書き換え回数に左右されないよう、実際の時刻で待つ（loop で確認）
        this.finisherHoldUntil = this.finisherHoldMs ? performance.now() + this.finisherHoldMs + 400 : 0;
        this.finisherHoldMs = 0;

    }

    async endRound(wName, loser, kimarite){
        // 必殺技のとどめで寄せたカメラを、勝負ありで元に戻す
        this.ui.resetCameraZoom();
        SoundFX.playVoice('syoubuari');     // とどめの後なら、この「勝負あり」もゆっくり
        SoundFX.endFinisherAudio();         // 曲と声の速さを元に戻す（鳴り始めた「勝負あり」はそのまま）
        SoundFX.updateCharge('p1',0); SoundFX.updateCharge('p2',0);
        const wId = loser.id==='p1' ? 'p2' : 'p1';
        // 勝った力士は、相手が倒れたら座る（updatePoses）
        { const w = (loser === this.p1 ? this.p2 : this.p1); w.sonkyo = true; w._winAt = performance.now(); }
        this.state.wins[wId]++;
        // 星取表の記録（勝負ありの後なので、遠隔の両方で同じ値になる）
        {
            const st = p => ({ inashi: p.stInashi || 0, grab: p.stGrab || 0, charge: p.stCharge || 0, hp: Math.max(0, Math.round(p.stamina || 0)), maxHp: Math.round(p.maxStamina || 0) });
            (this.state.history || (this.state.history = [])).push({ winner: wId, kimarite, frames: this.p1.stT || 0, p1: st(this.p1), p2: st(this.p2) });
        }
        // ドスコイン：1取組ごと（対面 1DC・遠隔の友人戦 2DC。公式戦は試合の結果で別に数える）
        if (typeof DosuCoin !== 'undefined') DosuCoin.onBoutEnd(this);
        // 称号：自分の取組の記録（js/room/shogo.js。勝負ありの後なので遠隔の両方で同じ）
        if (typeof Shogo !== 'undefined') try { Shogo.onBoutEnd(this, wId, kimarite); } catch (e) { console.warn('称号の数え', e); }   // 称号で失敗しても取組は止めない

        // 修正：決着時も団体戦の勝星を参照する
        if (this.state.isTeamMode && typeof window.teamGame !== 'undefined') {
            const p1TempWin = window.teamGame.state.teamWins.p1 + (wId === 'p1' ? 1 : 0);
            const p2TempWin = window.teamGame.state.teamWins.p2 + (wId === 'p2' ? 1 : 0);
            this.ui.els.p1Wins.textContent = p1TempWin + '勝';
            this.ui.els.p2Wins.textContent = p2TempWin + '勝';
        } else {
            this.ui.els.p1Wins.textContent = this.winText('p1');
            this.ui.els.p2Wins.textContent = this.winText('p2');
        }
        this.ui.draw(this.p1, this.p2);
        this.ui.setGyojiImage('syoubuari');
        // 行司が力士と重なっていたら、力士のいない方へ動きながら「勝負あり」
        this.ui.clearGyoji(wId === 'p1' ? this.p1 : this.p2, loser);

        // 軍配は勝った力士の方へ（行司が動いて勝った力士の向こう側に回った時も、ちゃんとそちらを指す）
        const winnerP = wId === 'p1' ? this.p1 : this.p2;
        const winnerLeft = (winnerP.x + 65) < 600 + (this.ui.gyojiX || 0);
        if (winnerLeft) {
            this.ui.els.gyoji.style.transform = 'scaleX(-1)';
            this.ui.els.gyoji.classList.add('flipped');
        } else {
            this.ui.els.gyoji.style.transform = 'scaleX(1)';
            this.ui.els.gyoji.classList.remove('flipped');
        }

        const matchStatus = this.checkMatchStatus();
        await wait(1000);
        if (this.state.aborted) return;
        this.ui.els.res.classList.add('visible');
        document.getElementById('kimarite-display').textContent=`決まり手：${kimarite}`; document.getElementById('win-message').textContent=`${wName}の勝ち！`;
        // 出世街道：続けて次の一番へ（千秋楽の後に出世街道の画面へ。ボタン・優勝の画面は出さない）
        if (this.shusseOn()) { document.getElementById('next-btn').style.display = 'none'; Shusse.onBoutEnd(this, wId, kimarite); return; }

        const btn = document.getElementById('next-btn');

        // 勝ち抜き：「次の取り組みへ」ボタンは出さず、勝者の残HPを引き継いで連戦。敗者側が全滅したら結果画面へ。
        if (this.state.isTeamMode && typeof window.teamGame !== 'undefined' && window.teamGame.state.rule === 'kachinuki') {
            const winnerObj = (loser === this.p1) ? this.p2 : this.p1;
            if (btn) btn.style.display = 'none';
            await wait(1500);
            if (this.state.aborted) return;
            window.teamGame.onKachinukiBoutEnd(wId, winnerObj.stamina, winnerObj.maxStamina);
            return;
        }

        // 1. 優勝演出の分岐（団体戦のときは個別の優勝画面を出さない）
        if(matchStatus.isTournamentOver && !this.state.isTeamMode) {
            const winner = matchStatus.winnerName; const winnerObj = matchStatus.winnerObj; btn.style.display = 'none';
            await wait(1500);
            if (this.state.aborted) return;

            document.getElementById('result-overlay').classList.add('final-mode'); document.getElementById('kimarite-display').textContent = ""; document.getElementById('win-message').textContent = "";
            const btnLabel = "力士選択へ";

            let winImg = (winnerObj && winnerObj.baseStats && winnerObj.baseStats.img) ? this.ui.getImagePath(winnerObj.baseStats.img) : "";
            let html = ``; if(winImg) { html += `<div class="bg-anim" style="position:absolute; top:50%; left:50%; width:1500px; height:1500px; border-radius:50%; background:url('${winImg}') center/cover; pointer-events:none;"></div>`; }

            // 遠征（オンライン対戦）では、どちらかが押したボタンを両者で同時に行う（勝手に戻る秒読みはしない）
            const onlineFinal = (typeof Online !== 'undefined' && Online.active);
            if (onlineFinal) Online.onFinalShown();   // 押せるようにする（観戦中なら、待っていた再戦などを進める）
            const rematchCall = onlineFinal ? "Online.finalAction('rematch')" : "game.rematch()";
            const backLabel = onlineFinal ? btnLabel : `${btnLabel} (20)`;   // 力士選択へは 20 秒（startFinalCountdown）
            // ランダムマッチ・公式戦は、終わったら遠征の画面へ戻るだけ（公式戦はレートの変化も出す）
            const randomFinal = onlineFinal && Online.mode !== 'friend';
            const btnsHtml = randomFinal
                ? `<div id="final-btn-container"><button id="auto-top-btn" class="btn" onclick="Online.finishAndReturn()">戻る (5)</button></div>`
                : `<div id="final-btn-container"><button class="btn" onclick="${rematchCall}">同じ条件で再戦</button><button id="auto-top-btn" class="btn">${backLabel}</button></div>`;
            const winTitle = onlineFinal && winnerObj ? `${Online.sideRoomName(winnerObj.id)}の勝ち！` : `${winner} 優勝！`;
            // リザルト画面（js/ui/result_screen.js）。遠征は「○○部屋の勝ち」、ほかは「優勝」
            const wSide = winnerObj ? winnerObj.id : (this.state.wins.p1 >= this.state.wins.p2 ? 'p1' : 'p2');
            const pObj = { p1: this.p1, p2: this.p2 };
            const nameOf = id => pObj[id].name || (pObj[id].baseStats || {}).name || id.toUpperCase();
            html = ResultScreen.html({
                winnerId: wSide,
                title: onlineFinal ? '勝ち' : '優勝',
                names: { p1: nameOf('p1'), p2: nameOf('p2') },
                datas: { p1: this.p1.baseStats, p2: this.p2.baseStats },
                history: this.state.history || [],
                extraHtml: (onlineFinal && winnerObj ? `<div class="rs-room">${Online.sideRoomName(winnerObj.id)}</div>` : '') + (randomFinal ? '<div id="net-rate-result" class="net-rate-result"></div>' : ''),
                btnsHtml
            });
            document.getElementById('match-info').innerHTML = html;
            const lSide = wSide === 'p1' ? 'p2' : 'p1';
            ResultScreen.mount(document.getElementById('match-info'), wSide, pObj[wSide].baseStats, pObj[wSide].isCPU,
                { dcStart: this.state.dcStart, lose: { side: lSide, d: pObj[lSide].baseStats, isCPU: pObj[lSide].isCPU } });
            if (randomFinal && winnerObj) Online.onMatchFinished(winnerObj.id);

            setTimeout(() => {
                    if (this.state.aborted) return;
                    const audio = new Audio('assets/se/appare.mp3'); if (typeof SoundFX !== 'undefined') audio.volume = SoundFX.voiceVolume; audio.play().then(() => { audio.onended = () => {
                                if (this.state.aborted) return;
                                const container = document.getElementById('final-btn-container'); if(container) container.style.display = 'flex';
                                const autoBtn = document.getElementById('auto-top-btn');
                                if (randomFinal) {
                                    // 「戻る」：ほかの画面と同じく5秒で戻る（押してもすぐ戻る）。
                                    // 公式戦はレートの変化が出てから数え始める（途中で読み込み直すと出ないため）
                                    Online.waitRatingShown().then(() => {
                                        if (this.state.aborted) return;
                                        this.finalAdvanceTimer = this.startFinalCountdown(autoBtn, '戻る', () => Online.finishAndReturn());
                                    });
                                    return;
                                }
                                if (onlineFinal) {
                                    // 友人戦：再戦するかは部屋を作った人が決める。何もしなければ20秒で力士選択へ（オフラインと同じ）
                                    if (!Online.isHost) { Online.showFinalWait(container); return; }
                                    this.finalAdvanceTimer = this.startFinalCountdown(autoBtn, btnLabel, () => Online.finalAction('select'));
                                    return;
                                }
                                this.finalAdvanceTimer = this.startFinalCountdown(autoBtn, btnLabel, () => this.goToCharSelect('init', 'none'));
                            }; }).catch(e => {
                            if (this.state.aborted) return;
                            const container = document.getElementById('final-btn-container'); if(container) container.style.display = 'flex';
                        });
                }, 2000);
        } else {
            // 2. 「次の取り組みへ」の分岐（団体戦は team_game.js に戻す）
            // 団体戦は「決着済み(どちらか2勝 or 3戦目)」なら「次へ」、未決着なら「次の取り組みへ」
            let teamDecided = false;
            if (this.state.isTeamMode && typeof window.teamGame !== 'undefined') {
                const tw = window.teamGame.state.teamWins;
                const p1w = tw.p1 + (wId === 'p1' ? 1 : 0);
                const p2w = tw.p2 + (wId === 'p2' ? 1 : 0);
                teamDecided = (p1w >= 2 || p2w >= 2 || window.teamGame.state.round >= 3);
            }

            // 団体戦として決着がついたら「次へ」ボタンは出さず、自動でチーム結果画面へ進む
            if (this.state.isTeamMode && teamDecided) {
                btn.style.display = 'none';
                if (this.autoAdvanceTimer) { clearInterval(this.autoAdvanceTimer); this.autoAdvanceTimer = null; }
                await wait(1500);
                if (this.state.aborted) return;
                if (window.teamGame && typeof window.teamGame.onRoundEnd === 'function') {
                    window.teamGame.onRoundEnd(wId);
                }
                return;
            }

            const btnText = this.state.isTeamMode
                ? "次の取り組みへ"
                : (matchStatus.enteringDecider ? "優勝決定戦へ" : "次の取り組みへ");
            btn.textContent = `${btnText} (3)`;
            btn.style.display = 'inline-block';
            btn.disabled = false;
            let count = 3;

            if (this.autoAdvanceTimer) clearInterval(this.autoAdvanceTimer);

            const proceed = async () => {
                if (this.state.paused) return;
                if (this.autoAdvanceTimer) { clearInterval(this.autoAdvanceTimer); this.autoAdvanceTimer = null; }
                if(btn.disabled) return;
                btn.disabled = true;

                // 【団体戦】シークレット選出画面（team_game.js）に制御を戻す
                if (this.state.isTeamMode) {
                    if (window.teamGame && typeof window.teamGame.onRoundEnd === 'function') {
                        window.teamGame.onRoundEnd(wId);
                    }
                    return; // 団体戦の処理はここで終了
                }

                // 【個人戦】通常の次戦処理
                this.ui.els.dayOverlay.classList.add('visible', 'instant');
                if (!matchStatus.nextIsDecider && !this.state.inDecider) { this.state.current++; }
                if (matchStatus.enteringDecider) { this.state.inDecider = true; this.state.deciderRound = 1; }
                else if (this.state.inDecider) { this.state.deciderRound++; }

                this.ui.els.dayOverlay.textContent = this.getRoundName();
                await wait(100); await this.waitForPause();
                requestAnimationFrame(() => { this.ui.els.dayOverlay.classList.remove('instant'); this.startMatch(false); });
            };

            btn.onclick = proceed;
            this.autoAdvanceTimer = setInterval(() => {
                    if(!this.state.paused) {
                        count--;
                        if (count > 0) { btn.textContent = `${btnText} (${count})`; } else { proceed(); }
                    }
                }, 1000);
        }
    }
    checkMatchStatus() {
        const wins1 = this.state.wins.p1;
        const wins2 = this.state.wins.p2;
        const current = this.state.current;
        const max = this.state.matches;

        // 団体戦ルールの勝敗判定（2本先取）
        if (this.state.isTeamMode) {
            if (wins1 >= 2 || wins2 >= 2) {
                // 「1P組」「2P組」に変更
                const winnerName = wins1 > wins2 ? "1 P 組" : (wins2 > wins1 ? "2 P 組" : "引き分け");
                const winnerObj = wins1 > wins2 ? this.p1 : this.p2;
                return { isTournamentOver: true, winnerName, winnerObj };
            }
            return { isTournamentOver: false };
        }

        // ここから下は個人戦用の既存ロジック
        // 取組数を固定している場合は先取制（3番なら2勝した時点で優勝）
        if (typeof FIXED_MATCH_COUNT === 'number' && FIXED_MATCH_COUNT > 0) {
            const need = Math.floor(max / 2) + 1;
            if (wins1 >= need || wins2 >= need) {
                const winnerObj = wins1 > wins2 ? this.p1 : this.p2;
                return { isTournamentOver: true, winnerName: winnerObj.name, winnerObj };
            }
        }
        // 遠征のランダムマッチ・公式戦は「先に二勝」。同体で決まらない時は、どちらかが二勝するまで続ける
        if (this.state.firstTo) {
            const need = Math.floor(max / 2) + 1;
            if (wins1 >= need || wins2 >= need) {
                const winnerObj = wins1 > wins2 ? this.p1 : this.p2;
                return { isTournamentOver: true, winnerName: winnerObj.name, winnerObj };
            }
            return { isTournamentOver: false };
        }
        if (this.state.deuce) {
            const diff = Math.abs(wins1 - wins2);
            if (this.state.inDecider) {
                if (diff >= 2) { return { isTournamentOver: true, winnerName: wins1 > wins2 ? this.p1.name : this.p2.name, winnerObj: wins1 > wins2 ? this.p1 : this.p2 }; }
                else { return { isTournamentOver: false, nextIsDecider: true }; }
            }
            if (current === max && wins1 === wins2) { return { isTournamentOver: false, nextIsDecider: true, enteringDecider: true }; }
        }
        if (current < max) return { isTournamentOver: false };
        const winnerName = wins1 > wins2 ? this.p1.name : (wins2 > wins1 ? this.p2.name : "引き分け");
        const winnerObj = wins1 > wins2 ? this.p1 : this.p2;
        return { isTournamentOver: true, winnerName, winnerObj };
    }
    getRoundName() {
        if (this.state.inDecider) {
            if (this.state.deciderRound > 1) {
                return `優勝決定戦：${this.state.deciderRound}戦目`;
            }
            return "優勝決定戦";
        }

        // ここを修正：team_game.js が送ってくる teamRound を参照する
        if (this.state.isTeamMode) {
            if (typeof window.teamGame !== 'undefined' && window.teamGame.state.rule === 'kachinuki') return "";
            if (this.teamRound === 1) return "先鋒戦";
            if (this.teamRound === 2) return "中堅戦";
            if (this.teamRound === 3) return "大将戦";
            return "代表戦";
        }

        const cur = this.state.current;
        const max = this.state.matches;

        // 元々あった素晴らしいルールを復活
        if (max === 1) return "千秋楽";
        if (cur === max) return "千秋楽";
        if (cur === 1) return "初日";
        if (max >= 3 && max % 2 !== 0 && cur === Math.ceil(max / 2)) return "中日";

        return `${cur}日目`;
    }
}
// Global Initialization
let game;
document.fonts.ready.then(()=>document.body.classList.add('loaded'));

window.onload = async () => {
    // カードだけの形（管理部屋）は js/ui/card_view.js が先に始めている
    if (typeof CardView !== 'undefined' && CardView.on) return;
    if (typeof loadExternalData === 'undefined') {
        alert("エラー: data.js が読み込まれていません。");
        return;
    }

    await loadExternalData();
    const loadingMsg = document.getElementById('network-loading-msg');
    if(loadingMsg) loadingMsg.style.display = 'none';
    // カードだけを見せる形（スモチャン管理部屋に埋め込む。js/ui/card_view.js）：利用規約・ログインボーナス・タイトルは出さない
    const cardOnly = typeof CardView !== 'undefined' && CardView.on;

    // はじめて起動した時は、利用規約を読んで「同意する」を押してから（js/ui/terms.js）
    if (typeof Terms !== 'undefined' && !cardOnly) await Terms.ensure();

    const btnGroup = document.getElementById('start-btn-group');
    if(btnGroup) {
        btnGroup.style.display = 'flex';
        btnGroup.classList.add('fade-in-up');
        // PRESS START を出す（準備ができてから。index.html の TitleMenu.enterMenu）
        const sc = document.getElementById('start-screen');
        if (sc) {
            sc.classList.add('title-ready');
            sc.addEventListener('click', (e) => { if (TitleMenu.isAttract() && !e.target.closest('button')) TitleMenu.enterMenu(); });
        }
    }
    // ドスコイン：残高を出し、今日のログインボーナスを確かめる（日付が変わったら、画面に戻った時にもう一度）
    if (typeof DosuCoin !== 'undefined' && !cardOnly) {
        DosuCoin.init();
        DosuCoin.checkLogin();
        document.addEventListener('visibilitychange', () => { if (!document.hidden) DosuCoin.checkLogin(); });
    }

    try {
        game = new GameManager();
    } catch(e) {
        console.error("Game Init Error:", e);
        alert("ゲームの初期化に失敗しました: " + e.message);
    }
    if (cardOnly) { CardView.start(); return; }

    // 無操作が続いたらタイトルへ戻す
    if (typeof IdleReturn !== 'undefined') {
        IdleReturn.start();
    }

    // コントローラでの画面操作と、パッド入力の読み取りを開始する
    if (typeof MenuNav !== 'undefined') {
        MenuNav.start();
    }
    if (typeof GamepadInput !== 'undefined') {
        GamepadInput.start();
    }

    // 音楽の即時再生を削除し、裏読み（プリロード）だけに修正
    if (typeof SoundFX !== 'undefined') {
        SoundFX.preloadSelectBGMs();
    }
}