/**
 * ui.js
 * 個人戦の画面表示（選択画面・戦闘HUD・演出・BGMモーダル）を担当するクラス
 */
class UIManager {
    constructor(game) {
        this.game = game;
        this.els = {
            start: document.getElementById('start-screen'),
            select: document.getElementById('char-select-screen'),
            wrapper: document.getElementById('game-wrapper'),
            stage: document.getElementById('stage-container'),
            ui: document.getElementById('ui-layer'),
            call: document.getElementById('call-display'),
            res: document.getElementById('result-overlay'),
            grappleInd: document.getElementById('grapple-indicator'),
            dayOverlay: document.getElementById('day-overlay'),
            gyoji: document.getElementById('gyoji-img'),
            p1Name: document.getElementById('p1-name-disp'),
            p2Name: document.getElementById('p2-name-disp'),
            p1Wins: document.getElementById('p1-wins'),
            p2Wins: document.getElementById('p2-wins')
        };
        this.gyojiTimer = null;
        this.animTimer = null;
        this.bgmToastTimer = null; // BGMトースト用タイマー

        this.initSelectScreen();

        document.addEventListener('keydown', (e) => this.highlightKey(e.code, true));
        document.addEventListener('keyup', (e) => this.highlightKey(e.code, false));
        this.resize();
    }

    showGameScreen() {
        // 引数に頼らず、game本体にセットされた「団体戦フラグ」を直接確認する！
        const isTeamMode = !!(this.game.state && this.game.state.isTeamMode);

        // 団体戦の場合は、team_game.js からラウンド名を取得、個人戦は game.js から
        let roundNameStr = "";
        if (isTeamMode && typeof window.teamGame !== 'undefined') {
            if (window.teamGame.state.rule === 'kachinuki') {
                roundNameStr = "";
            } else {
                const roundNames = ["", "先鋒戦", "中堅戦", "大将戦", "延長戦"];
                roundNameStr = roundNames[window.teamGame.state.round] || "延長戦";
            }
        } else {
            roundNameStr = this.game.getRoundName();
        }

        // ベースのテキスト（〇日目など）をセット
        if (isTeamMode) {
            const p1Data = RIKISHI_DATA.find(d => d.id === this.game.state.chars.p1);
            const p2Data = RIKISHI_DATA.find(d => d.id === this.game.state.chars.p2);

            if (p1Data && p2Data) {
                const img1 = IconFace.path(p1Data.img);
                const img2 = IconFace.path(p2Data.img);

                // ⑥「○○戦」を上段、その下に「○○ VS ○○」を縦に並べる
                // ②顔は丸枠で切らず全体を表示（object-fit:contain）。1P→2P の順に出すため初期は非表示。
                this.els.dayOverlay.innerHTML = `
                    <img id="team-face-p1" src="${img1}" style="position:absolute; left:0; top:50%; height:115%; transform:translate(-50%, -50%); opacity:0; transition:opacity 0.5s ease; pointer-events:none; z-index:1;">
                    <img id="team-face-p2" src="${img2}" style="position:absolute; right:0; top:50%; height:115%; transform:translate(50%, -50%); opacity:0; transition:opacity 0.5s ease; pointer-events:none; z-index:1;">
                    <div style="position:relative; z-index:2; display:flex; flex-direction:column; align-items:center; gap:55px;">
                        <div>${roundNameStr}</div>
                        <div style="display:flex; align-items:flex-end; justify-content:center; gap:120px;">
                            <div id="team-intro-p1" style="display:flex; flex-direction:column; align-items:center; opacity:0; transition:opacity 0.4s ease;">
                                ${this.teamIntroNameHtml(p1Data)}
                            </div>
                            <div id="team-intro-vs" style="font-size:5.5rem; color:#745399; text-shadow:4px 4px 0 #000; font-style:italic; opacity:0; transition:opacity 0.4s ease;">VS</div>
                            <div id="team-intro-p2" style="display:flex; flex-direction:column; align-items:center; opacity:0; transition:opacity 0.4s ease;">
                                ${this.teamIntroNameHtml(p2Data)}
                            </div>
                        </div>
                    </div>
                `;
            } else {
                this.els.dayOverlay.innerHTML = `<div>${roundNameStr}</div>`;
            }
        } else {
            this.els.dayOverlay.innerHTML = `<div>${roundNameStr}</div>`;
        }

        this.els.dayOverlay.classList.add('visible', 'instant');
        this.els.select.classList.remove('active');
        this.els.start.classList.remove('active');
        this.els.wrapper.style.display = 'flex';

        const p1 = this.game.p1 ? this.game.p1.baseStats : null;
        const p2 = this.game.p2 ? this.game.p2.baseStats : null;

        this.setHudName('p1', p1, "P1");
        this.setHudName('p2', p2, "P2");

        const p1CtrlName = document.getElementById('p1-control-name');
        if (p1CtrlName) p1CtrlName.textContent = p1 ? p1.name : "P1";

        const p2CtrlName = document.getElementById('p2-control-name');
        if (p2CtrlName) p2CtrlName.textContent = p2 ? p2.name : "P2";

        this.resize();
        requestAnimationFrame(() => { this.els.dayOverlay.classList.remove('instant'); });
    }

    // 団体戦の開始前演出：1P→2P の順に顔・名前を表示し、各力士のボイスを鳴らしてから戦闘へ
    async playTeamIntro() {
        const reveal = (id, op = '1') => { const el = document.getElementById(id); if (el) el.style.opacity = op; };
        const sleep = (ms) => new Promise(r => setTimeout(r, ms));
        const playVoice = (v) => (v && typeof SoundFX !== 'undefined' && SoundFX.playVoice) ? SoundFX.playVoice(v) : sleep(700);

        const p1 = this.game.p1 ? this.game.p1.baseStats : null;
        const p2 = this.game.p2 ? this.game.p2.baseStats : null;

        // ③「先鋒戦」表示と同時に拍子木を鳴らす（1戦目のみ）。鳴り終わりは待たずに紹介へ進む。
        const round = (typeof window.teamGame !== 'undefined') ? window.teamGame.state.round : 1;
        if (round === 1) {
            try {
                const hyoshigi = new Audio('assets/se/hyoshigi.mp3');
                if (typeof SoundFX !== 'undefined' && SoundFX.seVolume !== undefined) hyoshigi.volume = SoundFX.seVolume;
                if (typeof SoundFX !== 'undefined') SoundFX._hyoshigi = hyoshigi;
                hyoshigi.play().catch(() => {});
            } catch (e) {}
        }

        // 1P → VS → 2P の順に1つずつ表示する
        const aborted = () => (this.game && this.game.state && this.game.state.aborted);
        await sleep(700);
        if (aborted()) return;
        reveal('team-face-p1', '0.22');
        reveal('team-intro-p1');
        await sleep(300);
        if (aborted()) return;
        await playVoice(p1 ? p1.voice : null);
        if (aborted()) return;

        // VS を単独で表示
        reveal('team-intro-vs');
        await sleep(500);
        if (aborted()) return;

        // 2P を表示し、その力士のボイスを再生
        reveal('team-face-p2', '0.22');
        reveal('team-intro-p2');
        await sleep(300);
        if (aborted()) return;
        await playVoice(p2 ? p2.voice : null);

        await sleep(200);
    }

    // 勝ち抜きの開始前演出：先鋒→中堅→大将を順に、各組1P→2Pで顔・名前・ボイスを発表（「戦」は付けない）
    async playKachinukiIntro() {
        const reveal = (id, op = '1') => { const el = document.getElementById(id); if (el) el.style.opacity = op; };
        const isAborted = () => (this.game && this.game.state && this.game.state.aborted);

        // スキップ制御：Space（1Pがコントローラの時はSELECT）で紹介を飛ばして開始前状態へ
        const p1Pad = typeof GamepadInput !== 'undefined' && typeof settings !== 'undefined'
            && settings.inputModeOf('p1') === 'gamepad';
        const skipCode = p1Pad ? GamepadInput.SELECT_CODE : 'Space';
        const skipLabel = p1Pad ? 'SELECT' : 'Space';
        this._introSkip = false;
        let skipWaiters = [];
        const onSkip = () => { const w = skipWaiters; skipWaiters = []; w.forEach(fn => { try { fn(); } catch (e) {} }); };
        const skipHandler = (e) => {
            if (e.code === skipCode) {
                e.preventDefault();
                this._introSkip = true;
                if (typeof SoundFX !== 'undefined' && SoundFX.stopVoices) SoundFX.stopVoices();
                onSkip();
            }
        };
        document.addEventListener('keydown', skipHandler);
        // Space／中断(aborted)で即解除されるsleep・playVoice
        const sleep = (ms) => new Promise(r => {
                if (this._introSkip || isAborted()) { r(); return; }
                let done = false;
                const finish = () => { if (done) return; done = true; clearTimeout(t); clearInterval(iv); r(); };
                const t = setTimeout(finish, ms);
                const iv = setInterval(() => { if (this._introSkip || isAborted()) finish(); }, 50);
                skipWaiters.push(finish);
            });
        const playVoice = (v) => {
                if (!v || this._introSkip || isAborted() || typeof SoundFX === 'undefined' || !SoundFX.playVoice) return Promise.resolve();
                return new Promise(r => {
                        let done = false;
                        const fin = () => { if (done) return; done = true; clearInterval(iv); r(); };
                        const iv = setInterval(() => { if (this._introSkip || isAborted()) fin(); }, 50);
                        skipWaiters.push(fin);
                        SoundFX.playVoice(v).then(fin);
                    });
            };

        const tg = (typeof window.teamGame !== 'undefined') ? window.teamGame : null;
        if (!tg) { document.removeEventListener('keydown', skipHandler); return; }
        const lp1 = tg.state.kachinuki.lineup.p1;
        const lp2 = tg.state.kachinuki.lineup.p2;
        const labels = ['先鋒', '中堅', '大将'];
        const skipHintHtml = `<div style="position:absolute; top:34px; right:50px; color:#fff; font-size:1.5rem; z-index:6; opacity:0.9;">${skipLabel}：スキップ</div>`;

        // ステージへ切替（裏が覗かないよう day-overlay は不透明のまま）
        this.els.select.classList.remove('active');
        this.els.start.classList.remove('active');
        this.els.wrapper.style.display = 'flex';
        this.els.dayOverlay.classList.add('visible', 'instant');

        // 拍子木（冒頭1回。中断時に止められるよう登録）
        try {
            const hyoshigi = new Audio('assets/se/hyoshigi.mp3');
            if (typeof SoundFX !== 'undefined' && SoundFX.seVolume !== undefined) hyoshigi.volume = SoundFX.seVolume;
            if (typeof SoundFX !== 'undefined') SoundFX._hyoshigi = hyoshigi;
            hyoshigi.play().catch(() => {});
        } catch (e) {}

        for (let i = 0; i < 3; i++) {
            if (this._introSkip || isAborted()) break;
            const p1Data = RIKISHI_DATA.find(d => d.id === lp1[i]);
            const p2Data = RIKISHI_DATA.find(d => d.id === lp2[i]);
            if (!p1Data || !p2Data) continue;
            const img1 = IconFace.path(p1Data.img);
            const img2 = IconFace.path(p2Data.img);

            this.els.dayOverlay.innerHTML = `
                ${skipHintHtml}
                <img id="team-face-p1" src="${img1}" style="position:absolute; left:0; top:50%; height:115%; transform:translate(-50%, -50%); opacity:0; transition:opacity 0.5s ease; pointer-events:none; z-index:1;">
                <img id="team-face-p2" src="${img2}" style="position:absolute; right:0; top:50%; height:115%; transform:translate(50%, -50%); opacity:0; transition:opacity 0.5s ease; pointer-events:none; z-index:1;">
                <div style="position:relative; z-index:2; display:flex; flex-direction:column; align-items:center; gap:55px;">
                    <div>${labels[i]}</div>
                    <div style="display:flex; align-items:flex-end; justify-content:center; gap:120px;">
                        <div id="team-intro-p1" style="display:flex; flex-direction:column; align-items:center; opacity:0; transition:opacity 0.4s ease;">
                            ${this.teamIntroNameHtml(p1Data)}
                        </div>
                        <div id="team-intro-vs" style="font-size:5.5rem; color:#745399; text-shadow:4px 4px 0 #000; font-style:italic; opacity:0; transition:opacity 0.4s ease;">VS</div>
                        <div id="team-intro-p2" style="display:flex; flex-direction:column; align-items:center; opacity:0; transition:opacity 0.4s ease;">
                            ${this.teamIntroNameHtml(p2Data)}
                        </div>
                    </div>
                </div>
            `;
            requestAnimationFrame(() => { this.els.dayOverlay.classList.remove('instant'); });

            await sleep(450);
            if (this._introSkip || isAborted()) break;
            reveal('team-face-p1', '0.22');
            reveal('team-intro-p1');
            await sleep(250);
            if (this._introSkip || isAborted()) break;
            await playVoice(p1Data.voice);
            reveal('team-intro-vs');
            await sleep(350);
            if (this._introSkip || isAborted()) break;
            reveal('team-face-p2', '0.22');
            reveal('team-intro-p2');
            await sleep(250);
            if (this._introSkip || isAborted()) break;
            await playVoice(p2Data.voice);
            await sleep(450);
        }
        document.removeEventListener('keydown', skipHandler);
        // 中断（休場など）で抜けた場合は発表オーバーレイを消す（裏の選択画面に演出が残らないように）
        if (isAborted()) {
            if (typeof SoundFX !== 'undefined' && SoundFX.stopVoices) SoundFX.stopVoices();
            this.els.dayOverlay.classList.remove('visible', 'instant');
            this.els.dayOverlay.innerHTML = '';
        }
    }

    /**
     * 団体戦の順番発表で出す「名前・二つ名・コスト」の並びを作る。
     * 二つ名は名前の下の行に、やや小さく添える。
     */
    teamIntroNameHtml(charData) {
        const nick = (charData.nickname || '').trim();
        return `
            <span style="font-size:2.8rem; color:#fff;">${charData.name}</span>
            ${nick ? `<span style="font-size:1.7rem; color:#fff; margin-top:8px;">${nick}</span>` : ''}
            <span style="font-size:1.8rem; color:#fff; margin-top:14px;">コスト：${charData['コスト'] || 0}</span>`;
    }

    /** 立ち姿の体の縦横の倍率と、顔の高さ・大きさ（戦闘と同じ）。出世街道の場面でも使う（js/room/shusse_stage.js） */
    standLook(c) {
        const h = c.height || 3, s = bodyScale(c.weight || 3, h);   // 体重→横幅・身長→縦幅
        const top = { 1: -8, 2: -25, 3: -38, 4: -60, 5: -75 }[h] ?? -35;
        // headTop：縦に大きく見せた分だけ上げる
        return { scaleX: s.x, scaleY: s.y, headTop: Math.round(top - bodyHeadLift(h, 146.5)), headScale: (BATTLE_HEAD_SCALE * headSizeMul(h)).toFixed(3) };
    }

    // 戦闘画面と同じ見た目（顔＋体・同サイズ）の力士スプライトHTMLを生成（結果画面コーナー用）
    buildBattleSprite(charId, side, isCPU = false) {
        const c = (typeof RIKISHI_DATA !== 'undefined') ? RIKISHI_DATA.find(d => d.id === charId) : null;
        if (!c) return '';
        const bodyImg = Dressing.bodySrc(bodyImageFile(side === 'p1' ? 'p1' : 'p2', isCPU, c), c.id, side === 'p1' ? 'p1' : 'p2');
        const faceSrc = this.getImagePath(c.img);
        const { scaleX, scaleY, headTop, headScale } = this.standLook(c);
        const breathDur = (typeof speedAnimDuration === 'function') ? speedAnimDuration(c.speed) : 1.2;
        return `<div class="rikishi" style="position:relative; bottom:auto; left:auto; width:130px; height:160px;">
            <div class="rikishi-body" style="animation: idleBreath ${breathDur}s infinite ease-in-out;">
                <img src="${bodyImg}" class="body-img" style="transform: scale(${scaleX}, ${scaleY}); transform-origin: bottom center;">
                <div class="head" style="background-image:url('${faceSrc}'); top:${headTop}px; transform:translateX(-50%) scale(${headScale}); transform-origin:center bottom;">${typeof Dressing !== 'undefined' ? Dressing.headInner(c.id, faceSrc, side === 'p1' ? 'p1' : 'p2') : ''}</div>
            </div>
        </div>`;
    }

    showCharSelect(mode, skipAnim = false) {
        if (typeof settings !== 'undefined') {
            settings.current.bgmFile = 'random';
            settings.save();
        }
        if (typeof SoundFX !== 'undefined') {
            SoundFX.selectedBgmFile = 'random';
        }

        if (mode === 'init') {
            this.game.state.wins = { p1: 0, p2: 0 };
            this.game.state.current = 1;
        }

        // 取組後に戻ってきた場合、直前に使っていた力士を選んだ状態で見せる。
        // そのまま決定すれば同じ顔ぶれで続けられ、変えたい人だけ選び直せばよい。
        ['p1', 'p2'].forEach(pid => {
                // ランダムで選んでいた人は、次の取組もランダムのままにする
                const picked = this.game.state.randomPicked || {};
                const charId = picked[pid] ? RANDOM_CHAR_ID : this.game.state.chars[pid];
                // 選び直しではなく表示の復元なので、四股名の呼び上げは鳴らさない
                if (charId !== null && charId !== undefined) this.game.selectChar(pid, charId, { silent: true });
            });
        this.els.res.classList.remove('visible');
        this.els.wrapper.style.display = 'none';
        this.els.start.classList.remove('active');

        // 追加：力士選択画面に戻る際、設定モーダル類が開いていれば強制的に閉じる
        const matchSelect = document.getElementById('match-count-select');
        if (matchSelect) {
            const modal = matchSelect.closest('.modal-overlay, .modal-window, [id*="modal"], [class*="modal"]');
            if (modal) {
                modal.classList.remove('active');
                if (modal.style.display === 'flex' || modal.style.display === 'block') {
                    modal.style.display = 'none';
                }
            }
        }
        this.els.select.classList.add('active');

        // 究極の解決策：Web Animations API を使って一瞬でアニメを完了させる
        if (skipAnim) {
            const fastForward = () => {
                if (!this.els.select) return;
                // 画面内のすべてのアニメーションを検知
                const anims = this.els.select.getAnimations({ subtree: true });
                anims.forEach(anim => {
                        // 呼吸(idleBreath)のような「無限ループ」のものはスキップしない
                        if (anim.effect && anim.effect.getTiming().iterations === Infinity) return;

                        // 登場アニメーション（1回限りのもの）を一瞬で100%の状態まで終わらせる
                        try { anim.finish(); } catch(e) {}
                    });
            };

            // 画面が描画された直後に発動
            requestAnimationFrame(() => {
                    fastForward();
                    // 念のため、少し遅れて生成された要素も確実に仕留める
                    setTimeout(fastForward, 50);
                    setTimeout(fastForward, 150);
                });
        }
    }

    resize() {
        // スマホ・タブレットでは下の操作説明（キーの絵）を出さず、代わりに土俵の下へ指で押すボタンの帯（200）を置く。
        // 体力の欄は土俵の上の観客の所に重ねるので、高さは 8＋土俵600＋帯200＋8（css/touch.css）
        const touch = document.body.classList.contains('touch-mode');
        const baseW = 1260; const baseH = touch ? 816 : 900;
        const margin = touch ? 28 : 60;
        const winW = window.innerWidth - margin;
        const winH = window.innerHeight - margin;
        let scale = Math.min(winW / baseW, winH / baseH);
        const uiScale = Math.min(scale, 1.0);

        // スマホ：取組の画面は外枠の内側の高さいっぱいに拡大し、横は画面の端まで広げる。
        // 土俵（1200 幅。力士の位置の計算はこの幅のまま）は真ん中に置き、左右には同じ国技館の背景を続ける（css/touch.css の --stage-side）
        const tf = touch && typeof touchFit === 'function' ? touchFit() : null;
        if (tf) {
            scale = Math.min(tf.box.height / baseH, tf.box.width / 1240);
            const w = Math.max(1240, Math.floor(tf.box.width / scale));
            this.els.wrapper.style.width = w + 'px';
            this.els.wrapper.style.setProperty('--stage-side', ((w - 40 - 1200) / 2) + 'px');
            const dx = tf.cx - window.innerWidth / 2, dy = tf.cy - window.innerHeight / 2;
            this.els.wrapper.style.transform = `translate(${dx}px, ${dy}px) scale(${scale})`;
            // 指で押すボタンの大きさ：土俵の下の帯（200）に収まる大きさ（js/ui/touch.js・css/touch.css）
            document.documentElement.style.setProperty('--tp-size', Math.max(44, Math.round(200 * scale - 14)) + 'px');
        } else {
            this.els.wrapper.style.width = '';
            this.els.wrapper.style.removeProperty('--stage-side');
            this.els.wrapper.style.transform = `scale(${scale})`;
        }

        const startWrapper = document.getElementById('start-content-wrapper');
        if (startWrapper) startWrapper.style.transform = `translate(-50%, -50%) scale(${scale})`;

        const selectWrapper = document.getElementById('select-scaling-wrapper');
        if (selectWrapper) layoutSelectScreen(selectWrapper);   // 外枠の内側に合わせて、余白をそろえて並べる（js/core/config.js）

        document.querySelectorAll('.pause-box, .settings-scale-wrapper, .modal-window').forEach(box => {
                // スマホでは、設定などの箱を横幅いっぱいまで大きくして文字を読める大きさに（高さは css/touch.css で収める）
                // 中断メニュー・選曲は、横と高さの両方に収まる大きさ（箱の元の大きさ：中断 600×500・選曲 760×500）
                const size = box.classList.contains('pause-box') ? [600, 500]
                    : box.classList.contains('modal-window') ? [760, 500] : [1000, 0];
                const s = !touch ? uiScale
                    : Math.min(1, (window.innerWidth - 40) / size[0], size[1] ? (window.innerHeight - 24) / size[1] : 1);
                box.style.transform = `scale(${s})`;
                box.style.setProperty('--box-scale', s);
            });

        if (this.els.dayOverlay) this.els.dayOverlay.style.fontSize = `calc(8rem * ${scale})`;

        const footer = document.querySelector('.version-info');
        if (footer) {
            footer.style.transform = `scale(${uiScale})`;
            footer.style.transformOrigin = 'bottom center';
        }
        // ほかの画面の枠も合わせ直す（スマホの表示に切り替えた時など。index.html の initFastScale）
        if (typeof window.initFastScale === 'function') window.initFastScale();
    }

    /** 力士の顔画像の場所（assets/img/faces の中） */
    getImagePath(filename) {
        return faceImagePath(filename);
    }

    updateControlsDisplay() {
        if (typeof settings === 'undefined') return;
        const p1 = settings.current.controls.p1;
        const p2 = settings.current.controls.p2;
        // マウスのボタンは小さなマウスの絵（押す側を塗る）、長い名前（Space・テンキー8 など）は小さな字で、キーの枠に収める
        const fmt = k => {
            if (KeyNames.isMouse(k)) {
                const n = +k.slice(5);
                const fill = n === 0 ? '<path d="M10 2 C5 2 2 6 2 12 L10 12 Z" fill="currentColor"/>'
                    : n === 2 ? '<path d="M10 2 C15 2 18 6 18 12 L10 12 Z" fill="currentColor"/>'
                    : '<rect x="8" y="5" width="4" height="6" rx="2" fill="currentColor"/>';
                return `<svg class="key-mouse" viewBox="0 0 20 28" aria-label="${KeyNames.label(k)}">${fill}<path d="M10 2 C4 2 2 6 2 12 L2 18 C2 23 5 26 10 26 C15 26 18 23 18 18 L18 12 C18 6 16 2 10 2 Z M2 12 L18 12 M10 2 L10 12" fill="none" stroke="currentColor" stroke-width="2"/></svg>`;
            }
            const t = KeyNames.label(k);
            return t.length >= 3 ? `<small class="key-long">${t}</small>` : t;
        };
        const p1Container = document.getElementById('p1-controls');
        const p2Container = document.getElementById('p2-controls');

        // コントローラで遊ぶプレイヤーは、キーボードの代わりにコントローラのボタンで説明する
        const usesPad = pid => settings.inputModeOf(pid) === 'gamepad' && typeof GamepadInput !== 'undefined';
        if (p1Container && usesPad('p1')) p1Container.innerHTML = this.padControlsHtml('p1', p1);
        if (p2Container && usesPad('p2')) p2Container.innerHTML = this.padControlsHtml('p2', p2);

        if (p1Container && !usesPad('p1')) p1Container.innerHTML = `
            <div class="control-layout p1-layout">
                <div class="key-visual-grid">
                    <div class="key-row-top"><span class="key-gap"></span><span class="key block-key" data-code="${p1.u}">${fmt(p1.u)}</span>${p1.g ? `<span class="key block-key" data-code="${p1.g}">${fmt(p1.g)}</span>` : '<span class="key-gap"></span>'}</div>
                    <div class="key-row-bottom">
                        <span class="key block-key" data-code="${p1.l}">${fmt(p1.l)}</span>
                        <span class="key block-key" data-code="${p1.d}">${fmt(p1.d)}</span>
                        <span class="key block-key" data-code="${p1.r}">${fmt(p1.r)}</span>
                    </div>
                </div>
                <div class="key-desc-list">
                    <div><span class="key-area"><span class="key mini-key" data-code="${p1.d}">${fmt(p1.d)}</span></span> 溜め</div>
                    <div><span class="key-area"><span class="key mini-key" data-code="${p1.u}">${fmt(p1.u)}</span></span> いなし</div>
                    ${p1.g ? `<div><span class="key-area"><span class="key mini-key" data-code="${p1.g}">${fmt(p1.g)}</span></span> 掴む</div>` : ''}
                    <div><span class="key-area"><span class="key mini-key" data-code="${p1.l}">${fmt(p1.l)}</span><span class="key mini-key" data-code="${p1.r}">${fmt(p1.r)}</span></span> 移動</div>
                </div>
            </div>
        `;

        if (p2Container && !usesPad('p2')) p2Container.innerHTML = `
            <div class="control-layout p2-layout">
                <div class="key-desc-list">
                    <div><span class="key-area"><span class="key mini-key" data-code="${p2.d}">${fmt(p2.d)}</span></span> 溜め</div>
                    <div><span class="key-area"><span class="key mini-key" data-code="${p2.u}">${fmt(p2.u)}</span></span> いなし</div>
                    ${p2.g ? `<div><span class="key-area"><span class="key mini-key" data-code="${p2.g}">${fmt(p2.g)}</span></span> 掴む</div>` : ''}
                    <div><span class="key-area"><span class="key mini-key" data-code="${p2.l}">${fmt(p2.l)}</span><span class="key mini-key" data-code="${p2.r}">${fmt(p2.r)}</span></span> 移動</div>
                </div>
                <div class="key-visual-grid">
                    <div class="key-row-top"><span class="key-gap"></span><span class="key block-key" data-code="${p2.u}">${fmt(p2.u)}</span>${p2.g ? `<span class="key block-key" data-code="${p2.g}">${fmt(p2.g)}</span>` : '<span class="key-gap"></span>'}</div>
                    <div class="key-row-bottom">
                        <span class="key block-key" data-code="${p2.l}">${fmt(p2.l)}</span>
                        <span class="key block-key" data-code="${p2.d}">${fmt(p2.d)}</span>
                        <span class="key block-key" data-code="${p2.r}">${fmt(p2.r)}</span>
                    </div>
                </div>
            </div>
        `;
        // 能力のドラムロール（操作の説明と、下の欄を押して切り替える：toggleControlsView）
        [['p1', p1Container], ['p2', p2Container]].forEach(([pid, box]) => { if (box) box.insertAdjacentHTML('beforeend', this.statRollHtml(pid)); });
        // 遠隔の相手の欄の成績（作り直した欄にも入れ直す）
        ['p1', 'p2'].forEach(pid => { if (this._recHtml && this._recHtml[pid]) this.setRecordView(pid, this._recHtml[pid]); });
        this.applyControlsView();
    }

    /**
     * 遠隔の相手の欄（観戦中は両方）：操作の説明の代わりに成績（公式戦の番付・順位・レート・勝敗。js/online/online.js の recordHtml）。
     * 切り替えは「セイセキ｜パラメータ」で、はじめはパラメータ（能力のドラムロール）。html が null なら、ふだんの欄に戻す
     */
    setRecordView(pid, html) {
        if (!this._recHtml) { this._recHtml = {}; this._recView = {}; }
        const ctrl = document.getElementById(pid + '-controls');
        const box = ctrl && ctrl.closest('.control-box');
        const was = !!this._recHtml[pid];
        this._recHtml[pid] = html || null;
        if (html && !was) this._recView[pid] = 'stats';   // 相手が決まった時はパラメータから
        if (!box) return;
        box.classList.toggle('rec-mode', !!html);
        let rec = ctrl.querySelector('.ctrl-record');
        if (html) {
            if (!rec) { rec = document.createElement('div'); rec.className = 'ctrl-record'; ctrl.appendChild(rec); }
            if (rec.innerHTML !== html) rec.innerHTML = html;
        } else if (rec) rec.remove();
        const keysLabel = box.querySelector('.ctrl-switch .cs-keys');
        if (keysLabel) keysLabel.textContent = html ? 'セイセキ' : 'コマンド';
        this.applyControlsView();
    }

    /**
     * 下の欄：操作の説明（keys）と能力の数字（stats）を、プレイヤーごとに切り替える。
     * その人の側（顔・欄のどこでも）を押すたびに入れ替わる。名前の場所に「コマンド｜パラメータ」の切り替え。
     * どの取組も、はじめはパラメータ（game.startGame で resetControlsView）
     */
    controlsView(pid) {
        if (this._recHtml && this._recHtml[pid]) return this._recView[pid] === 'keys' ? 'keys' : 'stats';   // 遠隔の相手の欄（覚えない）
        return (this._view && this._view[pid]) === 'keys' ? 'keys' : 'stats';
    }
    resetControlsView() { this._view = {}; this.applyControlsView(); }
    toggleControlsView(pid) {
        // 人形で稽古は、下の欄はいつもパラメータ（能力を押して値を選ぶ。js/room/keiko.js）
        if (typeof Keiko !== 'undefined' && Keiko.active && Keiko.lesson && Keiko.lesson.free) return;
        const next = this.controlsView(pid) === 'stats' ? 'keys' : 'stats';
        if (this._recHtml && this._recHtml[pid]) { this._recView[pid] = next; this.applyControlsView(); return; }
        this._view = Object.assign({}, this._view, { [pid]: next });
        this.applyControlsView();
    }
    applyControlsView() {
        ['p1', 'p2'].forEach(pid => {
            const ctrl = document.getElementById(pid + '-controls');
            const box = ctrl && ctrl.closest('.control-box');
            if (!box) return;
            box.classList.toggle('view-stats', this.controlsView(pid) === 'stats');
            if (box.dataset.toggleReady) return;
            box.dataset.toggleReady = '1';
            const name = document.getElementById(pid + '-control-name');
            const sw = `<span class="ctrl-switch"><span class="cs-keys">${this._recHtml && this._recHtml[pid] ? 'セイセキ' : 'コマンド'}</span><span class="cs-stats">パラメータ</span></span>`;
            if (name) {
                // 名前（下の欄では出さない）の場所に置く：P1 は左端、P2 は右端（CPU の印の外側）
                if (pid === 'p1') name.insertAdjacentHTML('beforebegin', sw);
                else (document.getElementById('p2-cpu-badge') || name).insertAdjacentHTML('afterend', sw);
            }
            // 技能のバッジの入れ物を最初から置いておく。後から置くと行の並べ方が変わって欄の高さが縮み、取組の画面が少し動くため
            if (typeof Skills !== 'undefined' && Skills.badgeBox) Skills.badgeBox(pid);
            // 切り替えは上の札（コマンド／パラメータ）を押した時だけ。欄のほかの所を押しても変わらない
            box.addEventListener('click', e => { if (e.target.closest('.ctrl-switch')) this.toggleControlsView(pid); });
        });
    }

    /**
     * 下の欄の能力の数字（ドラムロール）。つよさ（どすこいパワー。大きく）と6つの能力。
     * 取組中の本当の値（技能・キモチ・ギャクテンの上下を入れた値）を毎フレーム見て、変わった桁だけ回す（updateStatRoll）
     */
    statRollHtml(pid) {
        const strip = '<span class="sr-strip"><span>&nbsp;</span>' + [0,1,2,3,4,5,6,7,8,9].map(n => `<span>${n}</span>`).join('') + '</span>';
        const num = (k, digits) => `<span class="sr-num" data-k="${k}">${Array(digits).fill(`<span class="sr-digit">${strip}</span>`).join('')}</span>`;
        const stats = (typeof Skills !== 'undefined' ? Skills.STATS : []).map(([k, label]) =>
            `<div class="sr-stat" data-k="${k}"><span class="sr-label">${label}</span><span class="sr-val">${num(k, 2)}<i class="sr-delta"></i></span></div>`).join('');
        // 左右対称：P1 はどすこいパワーが左端、P2 は右端
        const total = `<div class="sr-total" data-k="total"><span class="sr-label">つよさ</span><span class="sr-val">${num('total', 3)}</span></div>`;
        const grid = `<div class="sr-grid">${stats}</div>`;
        return `<div class="stat-roll ${pid}-roll" id="${pid}-stat-roll">
                    ${pid === 'p2' ? grid + total : total + grid}
                </div>`;
    }

    /** 取組中の能力の値（画面に出す用）。getStats が立てる印（キモチ・ギャクテンが効いているか）は元に戻す */
    liveStats(p, opp) {
        const b = p.baseStats || {};
        const keep = [p.spiritActive, p.reversalActive];
        const s = p.getStats(opp);
        p.spiritActive = keep[0]; p.reversalActive = keep[1];
        const dyn = typeof Skills !== 'undefined' ? Skills.dynMod(p, opp) : 0;
        const v = {
            power: s.power, tech: s.tech, speed: s.speed,
            stamina: (b.stamina || 5) + (p.sk_stamina || 0),
            spirit: (b.spirit || 5) + (p.sk_spirit || 0) + dyn,
            reversal: (b.reversal || 5) + (p.sk_reversal || 0) + dyn
        };
        if (!this._srHidShown && typeof Skills !== 'undefined' && Skills.hiddenMod) STAT_KEYS.forEach(k => { v[k] -= Skills.hiddenMod(p, k); });
        STAT_KEYS.forEach(k => { v[k] = Math.max(0, Math.min(99, Math.round(v[k]))); });
        v.total = Math.max(0, Math.min(999, calcStrength(v) + (p.strengthGap || 0)));
        return v;
    }

    /**
     * 取組の始め（技能の上下を決めた時）は元の値を出しておき、「手を着いて」で技能のバッジが出たら少し後に
     * 技能を入れた値へ回す（revealStatRoll）。変わった能力の欄は光って、数字が跳ねる（sr-pop-up / sr-pop-down）
     */
    holdStatRoll() { this._srHold = true; this._srHidShown = false; clearTimeout(this._srRevealT); }
    revealStatRoll(delay = 500) {
        clearTimeout(this._srRevealT);
        this._srRevealT = setTimeout(() => { this._srHold = false; }, delay);
    }

    updateStatRoll(p1, p2, revealHidden) {
        // 暴走列車（隠す技能）の上下は、じゃんけんが終わってから入れる（一度出したら取組の終わりまで出したまま）
        if (revealHidden) this._srHidShown = true;
        [[p1, p2], [p2, p1]].forEach(([p, opp]) => {
            const box = document.getElementById(p.id + '-stat-roll');
            if (!box || !p.baseStats || !opp) return;
            const b = p.baseStats;
            const base = {};
            STAT_KEYS.forEach(k => { base[k] = Number(b[k]) || 5; });
            base.total = calcStrength(base) + (p.strengthGap || 0);
            const v = this._srHold ? base : this.liveStats(p, opp);
            const sig = Object.values(v).join(',');
            if (box.dataset.sig === sig) return;
            const prev = box.dataset.sig ? box.dataset.sig.split(',').map(Number) : null;
            box.dataset.sig = sig;
            Object.keys(v).forEach((k, ki) => {
                const numEl = box.querySelector(`.sr-num[data-k="${k}"]`);
                if (!numEl) return;
                // 前に出していた値から変わった欄は光らせる（はじめて出す時は光らせない）
                if (prev && prev[ki] !== v[k]) {
                    const cell = numEl.parentElement.closest('[data-k]');
                    cell.classList.remove('sr-pop-up', 'sr-pop-down');
                    void cell.offsetWidth;
                    cell.classList.add(v[k] > prev[ki] ? 'sr-pop-up' : 'sr-pop-down');
                }
                const digits = numEl.children, s = String(v[k]);
                for (let i = 0; i < digits.length; i++) {
                    const ch = s[s.length - digits.length + i];
                    const idx = ch === undefined ? 0 : (+ch + 1);   // 0 は空白（上の桁が無い時）
                    digits[i].firstElementChild.style.transform = `translateY(${-idx * 1.25}em)`;   // 1段 1.25em（.sr-strip > span）
                    digits[i].classList.toggle('sr-blank', idx === 0);   // 上の桁が無い時は幅を詰めて真ん中に
                }
                // 色はカードと同じ決まり（8以上は水色・3以下は赤。つよさはカードと同じ黄色）。能力が元の値から上下した時は小さな▲▼
                const row = numEl.parentElement.closest('[data-k]');
                if (k !== 'total') { numEl.classList.toggle('stat-high', v[k] >= 8); numEl.classList.toggle('stat-low', v[k] <= 3); }
                if (k !== 'total') { row.classList.toggle('sr-up', v[k] > base[k]); row.classList.toggle('sr-down', v[k] < base[k]); }
            });
        });
    }

    /**
     * 取組画面の操作説明（コントローラ版）。
     *   ボタン欄 … 十字キーの←→と、4つのボタン（パッドと同じ並び）
     *   説明欄   … 溜め A／いなし X／移動 ←→
     * 実際には溜めは A・Y、いなしは X・B のどちらでも出るが、説明は分かりやすく1つだけ書く。
     * 押したボタンが光る（←→はキーイベント経由、face ボタンは GamepadInput が直接光らせる）。
     */
    padControlsHtml(playerId, c) {
        const pad = GamepadInput.padFor(playerId);
        const labels = GamepadInput.faceLabels(pad);
        const roles = GamepadInput.actionButtons(pad, playerId);   // 操作設定の割り当て（無ければ配置に合わせた標準）
        // 任天堂配置はSFCと同じ色（A赤・B黄・X青・Y緑）で塗る
        const color = i => i <= 3 && GamepadInput.isNintendo(pad) ? ` sfc-${labels[i].toLowerCase()}` : '';
        const attrs = i => `data-pad="${playerId}" data-btn="${i}"`;
        // ボタン番号は位置で決まる（0=下、1=右、2=左、3=上）
        const face = (i, pos) => `<span class="key block-key pad-face pad-${pos}${color(i)}" ${attrs(i)}>${labels[i]}</span>`;
        const mini = i => `<span class="key mini-key pad-mini${color(i)}${i > 3 ? ' pad-wide' : ''}" ${attrs(i)}>${GamepadInput.buttonName(pad, i)}</span>`;

        const visual = `
            <div class="pad-visual">
                <div class="pad-dpad">
                    <span class="key block-key" data-code="${c.l}">←</span>
                    <span class="key block-key" data-code="${c.r}">→</span>
                </div>
                <div class="pad-diamond">${face(3, 't')}${face(2, 'l')}${face(1, 'r')}${face(0, 'b')}</div>
            </div>`;

        const desc = `
            <div class="key-desc-list">
                <div><span class="key-area">${mini(roles.down[0])}</span> 溜め</div>
                <div><span class="key-area">${mini(roles.up[0])}</span> いなし</div>
                <div><span class="key-area">${roles.g.slice(0, 2).map(mini).join('')}</span> 掴む</div>
                <div><span class="key-area"><span class="key mini-key" data-code="${c.l}">←</span><span class="key mini-key" data-code="${c.r}">→</span></span> 移動</div>
            </div>`;

        return (playerId === 'p1')
            ? `<div class="control-layout p1-layout pad-layout">${visual}${desc}</div>`
            : `<div class="control-layout p2-layout pad-layout">${desc}${visual}</div>`;
    }

    resetVisuals(p1, p2) {
        if (this.animTimer) { clearTimeout(this.animTimer); this.animTimer = null; }
        document.querySelectorAll('.damage-popup').forEach(e => e.remove());

        [p1, p2].forEach(p => {
                p.el.className = 'rikishi'; p.fallDir = null; p._fallKind = null; p._fallDirAt = 0; p._fallRollAt = 0;
                p.el.style.left = `${p.initialX}px`; p.el.style.transform = '';
                p.el.classList.remove('reversal-glow', 'stunned', 'stunned-plain');
                // 本体の回転（転倒ポーズ等）はトランジション無しで即リセットし、起き上がりアニメを起こさない
                const bodyEl = p.el.querySelector('.rikishi-body');
                if (bodyEl) { bodyEl.style.transition = 'none'; bodyEl.style.transform = 'rotate(0deg)'; }
                if (p.dom && p.dom.bar) {
                    const hpFrame = p.dom.bar.parentElement;
                    if (hpFrame) {
                        hpFrame.classList.remove('spirit-burning', 'spirit-depressed');
                    }
                }
                const bodyImg = p.el.querySelector('.body-img');
                if (bodyImg) bodyImg.style.transform = '';
                if (p.initDOM) p.initDOM();
                if (p.updateSize) p.updateSize();
            });

        this.setGyojiImage('hakkeyoi');
        this.els.gyoji.classList.remove('flipped', 'gyoji-confused');
        this.els.gyoji.style.transform = 'scaleX(1)';
        this.resetGyojiPos();
        this.els.call.style.display = 'none';
        this.els.grappleInd.style.display = 'none';
        void this.els.stage.offsetWidth;
        // 即リセットを確定させたのちトランジションを元に戻す（取組中の転倒アニメは通常通り効かせる）
        [p1, p2].forEach(p => {
                const bodyEl = p.el.querySelector('.rikishi-body');
                if (bodyEl) bodyEl.style.transition = '';
            });
    }

    draw(p1, p2) {
        this.updateBar(p1, 'p1');
        this.updateBar(p2, 'p2');
        this.updateRikishi(p1);
        this.updateRikishi(p2);
        this.drawGappuri(p1, p2);
        this.followGyoji(p1, p2);
        this.setHudName('p1', p1);
        this.setHudName('p2', p2);

        const p1HpText = document.getElementById('p1-hp-text');
        const p2HpText = document.getElementById('p2-hp-text');

        if (p1HpText) {
            const cur = Math.max(0, Math.ceil(p1.stamina));
            const max = Math.ceil(p1.initialMaxStamina);
            p1HpText.textContent = `${cur} / ${max}`;
        }
        if (p2HpText) {
            const cur = Math.max(0, Math.ceil(p2.stamina));
            const max = Math.ceil(p2.initialMaxStamina);
            p2HpText.textContent = `${cur} / ${max}`;
        }
    }

    /**
     * がっぷり四つの目押し（game.updateGappuri）。二人の外側に、上へ反った弓なりのゲージ。P1 は青・P2 は赤が下から塗られて上下する。
     * 下から上へ塗られて、上まで行くと下に戻る。上の端が 100％。3秒たつまで％は見せず、たったら「デデン！」の音と一緒に出して、勝った方を金に光らせる。残りの秒は二人のゲージの真ん中
     */
    /**
     * 電脳世界の力士：形の内側を体の色一色で塗る（SVG のフィルター #gp-sil-p1 / -p2）。
     *   縁の光は css（#stage.gp-cyber）で行司と同じ光り方。色は 1P 青・2P 赤・CPU 緑（--gp-edge）
     *   体の色は、体の絵の胸のあたりで一番多い色（絵が変わった時だけ数え直す）
     */
    cyberSilhouette(ps) {
        if (!this._gpSilSvg) {
            const NS = 'http://www.w3.org/2000/svg';
            const svg = document.createElementNS(NS, 'svg');
            svg.setAttribute('width', '0'); svg.setAttribute('height', '0');
            svg.style.position = 'absolute';
            svg.innerHTML = ['p1', 'p2'].map(id => `<filter id="gp-sil-${id}" x="-20%" y="-20%" width="140%" height="140%" color-interpolation-filters="sRGB">
                <feFlood class="gp-sil-color" flood-color="#f2b48a" result="c"/>
                <feComposite in="c" in2="SourceAlpha" operator="in"/>
            </filter>
            <filter id="gp-edge-${id}" x="-20%" y="-20%" width="140%" height="140%" color-interpolation-filters="sRGB">
                <feFlood class="gp-edge-color" flood-color="#39ff88" result="c"/>
                <feComposite in="c" in2="SourceAlpha" operator="in"/>
            </filter>`).join('');
            document.body.appendChild(svg);
            this._gpSilSvg = svg;
            this._gpSkin = {};
        }
        ps.forEach(p => {
            const img = p.el && p.el.querySelector('.body-img');
            const flood = this._gpSilSvg.querySelector(`#gp-sil-${p.id} .gp-sil-color`);
            if (!img || !flood) return;
            const key = img.currentSrc || img.src;
            if (!this._gpSkin[key]) this._gpSkin[key] = this.skinColorOf(img) || '#f2b48a';
            flood.setAttribute('flood-color', this._gpSkin[key]);
            // 縁の色：1P 青・2P 赤・CPU 緑
            const edge = p.isCPU ? '#39ff88' : p.id === 'p1' ? '#4da3ff' : '#ff4d5e';
            const body = p.el.querySelector('.rikishi-body');
            if (body) body.style.setProperty('--gp-edge', edge);
            const ef = this._gpSilSvg.querySelector(`#gp-edge-${p.id} .gp-edge-color`);
            if (ef) ef.setAttribute('flood-color', edge);
        });
    }

    /**
     * 電脳世界の縁の光：二人の力士の写しを、本物の力士の後ろの層（.gp-glow-layer）に縁の色一色で置いて光らせる。
     *   本物の力士は体の色で塗るだけなので、光は二人の外側にだけ見える（組んだ腕が相手に重なる所に線が出ない）。
     *   写しは毎刻み、本物の位置・向き・絵に合わせる
     */
    syncCyberGlow(on, ps) {
        const stage = this._gpCyber && this._gpCyber.parentNode;
        if (!stage) return;
        if (!this._gpGlow) {
            this._gpGlow = document.createElement('div');
            this._gpGlow.className = 'gp-glow-layer';
            stage.appendChild(this._gpGlow);
            this._gpGlowClones = {};
        }
        this._gpGlow.classList.toggle('on', on);
        if (!on) return;
        ps.forEach(p => {
            const srcBody = p.el && p.el.querySelector('.rikishi-body');
            if (!srcBody) return;
            let c = this._gpGlowClones[p.id];
            if (!c) {
                c = document.createElement('div');
                c.className = 'rikishi gp-glow-clone gp-glow-' + p.id;
                this._gpGlow.appendChild(c);
                this._gpGlowClones[p.id] = c;
            }
            // 体の形（絵や顔が変わった時だけ写し直す）
            const sig = srcBody.innerHTML.length + '|' + [...srcBody.querySelectorAll('img')].map(i => i.src).join('|');
            if (c.dataset.sig !== sig) {
                c.dataset.sig = sig;
                c.innerHTML = '';
                const b = srcBody.cloneNode(true);
                b.querySelectorAll('[id]').forEach(e => e.removeAttribute('id'));
                c.appendChild(b);
            }
            // 位置・向き・ポーズ（style）を合わせる
            c.style.cssText = p.el.style.cssText;
            const a = [srcBody, ...srcBody.querySelectorAll('*')], d = [c.firstChild, ...c.firstChild.querySelectorAll('*')];
            for (let i = 0; i < a.length && i < d.length; i++) {
                if (d[i].style.cssText !== a[i].style.cssText) d[i].style.cssText = a[i].style.cssText;
                if (a[i].className !== d[i].className && typeof a[i].className === 'string') d[i].className = a[i].className;
            }
        });
    }

    /** 体の絵の胸のあたり（横 30〜70％・縦 15〜45％）の、色の付いた所で一番多い色。読めなければ null */
    skinColorOf(img) {
        try {
            if (!img.complete || !img.naturalWidth) return null;
            const w = img.naturalWidth, h = img.naturalHeight;
            const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
            const cx = cv.getContext('2d'); cx.drawImage(img, 0, 0);
            const x0 = Math.floor(w * 0.3), y0 = Math.floor(h * 0.15), x1 = Math.floor(w * 0.7), y1 = Math.floor(h * 0.45);
            const d = cx.getImageData(x0, y0, x1 - x0, y1 - y0).data;
            const count = {};
            for (let i = 0; i < d.length; i += 4) {
                if (d[i + 3] < 200) continue;
                const r = d[i], g = d[i + 1], b = d[i + 2];
                if (r + g + b < 120) continue;   // 線（黒）は数えない
                const k = (r >> 4) + ',' + (g >> 4) + ',' + (b >> 4);
                const c = count[k] || (count[k] = [0, 0, 0, 0]);
                c[0]++; c[1] += r; c[2] += g; c[3] += b;
            }
            let best = null;
            for (const k in count) if (!best || count[k][0] > best[0]) best = count[k];
            if (!best) return null;
            const hex = v => Math.round(v / best[0]).toString(16).padStart(2, '0');
            return '#' + hex(best[1]) + hex(best[2]) + hex(best[3]);
        } catch (e) { return null; }
    }

    /**
     * ハンノウのゲージ：合図の瞬間（0 秒）が満タンで、時間がたつほど下がる（合図から GAPPURI 終わりまでの 60 刻みで空）。
     *   押したら、押した時の所（ハヤサの分を引いた刻み）で止まる。合図の前・お手つき・押さなかった時は空
     */
    hannouFill(gm, p, sigOn) {
        const SPAN = 60;
        if (p.gpFoul) return 0;
        if ((p.gpReact ?? -1) >= 0) return Math.max(0, 1 - gm.gappuriReact(p) / SPAN);
        if (!sigOn) return 0;
        return Math.max(0, 1 - Math.max(0, (p.gpT || 0) - (p.gpSig || 0)) / SPAN);
    }

    /**
     * 7セグメントのデジタル数字（SVG）。数字・「.」・「-」・「%」。消えている線もうっすら出す（電光表示らしく）
     */
    segHtml(text) {
        const SEG = { a: '2,1 10,1 8.5,2.8 3.5,2.8', b: '10.4,1.5 10.4,9.3 9.2,9.8 8.4,8.8 8.4,3.3', c: '10.4,10.7 10.4,18.5 8.4,16.7 8.4,11.2 9.2,10.2',
            d: '2,19 10,19 8.5,17.2 3.5,17.2', e: '1.6,10.7 1.6,18.5 3.6,16.7 3.6,11.2 2.8,10.2', f: '1.6,1.5 1.6,9.3 2.8,9.8 3.6,8.8 3.6,3.3',
            g: '2.6,10 3.8,9 8.2,9 9.4,10 8.2,11 3.8,11' };
        const ON = { 0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', '-': 'g', ' ': '' };
        return String(text).split('').map(ch => {
            if (ch === '.') return '<svg class="seg seg-dot" viewBox="0 0 4 20"><circle class="on" cx="2" cy="18" r="1.4"/></svg>';
            if (ch === '%') return '<span class="seg-unit">%</span>';
            const on = ON[ch] || '';
            return '<svg class="seg" viewBox="0 0 12 20">' + Object.keys(SEG).map(k => `<polygon points="${SEG[k]}" class="${on.includes(k) ? 'on' : 'off'}"/>`).join('') + '</svg>';
        }).join('');
    }

    drawGappuri(p1, p2) {
        const gm = this.game;
        const on = !!(gm && gm.grapple && gm.grapple.active && gm.grapple.mutual && gm.gappuriPos && !gm.sandbox);
        if (!this._gp) {
            if (!on) return;
            const stage = document.getElementById('stage');
            if (!stage) return;
            this._gp = {};
            // ゲージ：細い四角（GP_SEGS 個）を縦にまっすぐ並べ、下から光らせる電光メーター。色は 1P 青・2P 赤
            const N = this.GP_SEGS = 20;
            ['p1', 'p2'].forEach(id => {
                const el = document.createElement('div');
                el.className = 'gappuri-gauge gappuri-' + id;
                const segs = Array.from({ length: N }, (_, i) => `<rect class="gp-seg" x="26" y="${183 - i * 9}" width="28" height="7" rx="1"/>`).join('');
                el.innerHTML = `<div class="gp-pct"></div>
                <svg viewBox="0 0 80 200" width="80" height="200">
                    ${segs}
                </svg>`;
                stage.appendChild(el);
                const q = c => el.querySelector(c);
                this._gp[id] = { el, segs: [...el.querySelectorAll('.gp-seg')], pct: q('.gp-pct'), lit: -1 };
            });
            const clock = document.createElement('div');
            clock.className = 'gappuri-clock';
            stage.appendChild(clock);
            this._gpClock = clock;
            // ミニゲームの間だけの背景：黒と蛍光緑の格子の「電脳世界」（行司の上、力士の下）
            const cyber = document.createElement('div');
            cyber.className = 'gp-cyber-bg';
            stage.insertBefore(cyber, stage.firstChild);
            this._gpCyber = cyber;
            // 電脳土俵：土俵の上の面・前の面・俵の輪・仕切り線を蛍光緑の線で（力士の足元。力士の下）
            const dohyo = document.createElement('div');
            dohyo.className = 'gp-cyber-dohyo';
            // 上の面だけに、奥へすぼまる格子（遠近で立体に見せる）。前の面は格子を入れず、上から下へ暗くなる面に
            const VX = 600, top = 30, front = 80;
            const persp = Array.from({ length: 21 }, (_, i) => { const xf = 25 + i * 57.5; const xb = VX + (xf - VX) * (1060 / 1150); return `<line x1="${xb}" y1="${top}" x2="${xf}" y2="${front}"/>`; }).join('')
                + [0.18, 0.4, 0.68].map(t => { const y = top + (front - top) * t; const half = 530 + 45 * t; return `<line x1="${VX - half}" y1="${y}" x2="${VX + half}" y2="${y}"/>`; }).join('');
            dohyo.innerHTML = `<svg viewBox="0 0 1200 107" preserveAspectRatio="none">
                <defs><linearGradient id="gd-front-fill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stop-color="#0b3d1e"/><stop offset="1" stop-color="#010603"/>
                </linearGradient></defs>
                <polygon class="gd-top" points="70,30 1130,30 1175,80 25,80"/>
                <g class="gd-grid">${persp}</g>
                <polygon class="gd-front" points="25,80 1175,80 1200,107 0,107" fill="url(#gd-front-fill)"/>
                <line class="gd-edge" x1="25" y1="80" x2="1175" y2="80"/>
                <ellipse class="gd-ring" cx="600" cy="56" rx="492" ry="16"/>
                <line class="gd-shikiri" x1="532" y1="50" x2="532" y2="63"/><line class="gd-shikiri" x1="668" y1="50" x2="668" y2="63"/>
            </svg>`;
            stage.insertBefore(dohyo, cyber.nextSibling);
            this._gpDohyo = dohyo;
            // 中央上部の電光掲示板「ガップリヨッツ」
            const title = document.createElement('div');
            title.className = 'gp-cyber-title';
            title.innerHTML = '<span>ガップリヨッツ</span>';
            stage.appendChild(title);
            this._gpTitle = title;
            // 残りの秒の左右の言葉（電光掲示板ふう）
            const kind = document.createElement('div');
            kind.className = 'gappuri-kind';
            stage.appendChild(kind);
            this._gpKind = kind;
            const hint = document.createElement('div');
            hint.className = 'gappuri-hint';
            stage.appendChild(hint);
            this._gpHint = hint;
        }
        this._gpClock.style.display = on ? 'block' : 'none';
        // ミニゲームの間は「がっぷり四つ！」の文字は出さない（その場所にデジタルの表示を大きく出す）
        if (this.els.grappleInd) this.els.grappleInd.style.visibility = on ? 'hidden' : '';
        // 電脳世界の背景（#stage に gp-cyber を付けると、土俵の床なども黒と緑になる）
        // 入った瞬間に、力士を「体の色で一色に塗って緑の縁」にする色を決める（cyberSilhouette）
        if (on && !this._gpCyber.classList.contains('on')) this.cyberSilhouette([p1, p2]);
        this._gpCyber.classList.toggle('on', on);
        this.syncCyberGlow(on, [p1, p2]);
        this._gpDohyo.classList.toggle('on', on);
        this._gpTitle.classList.toggle('on', on);
        const stageEl = this._gpCyber.parentNode;
        if (stageEl && stageEl.classList.contains('gp-cyber') !== on) {
            stageEl.classList.toggle('gp-cyber', on);
            // 出ている途中の行司の掛け声も、切り替わった瞬間に文字と見た目を替える
            document.querySelectorAll('.gyoji-shout').forEach(el => this.styleGyojiCall(el, on));
        }
        this._gpKind.style.display = this._gpHint.style.display = on ? 'block' : 'none';
        const kind = on ? (p1.gpKind || 0) : 0;
        const sigOn = on && kind === 2 && gm.gappuriSignal(p1);
        const leftP = p1.x <= p2.x ? p1 : p2;
        const showing = on && (p1.gpShow || 0) > 0;
        const sc = on ? [gm.gappuriScore(p1), gm.gappuriScore(p2)] : [0, 0];
        const gx = {};
        [p1, p2].forEach((p, i) => {
            const G = this._gp[p.id];
            if (!on) { G.el.style.display = 'none'; G.el.classList.remove('gp-show', 'gp-win', 'gp-lose'); return; }
            G.el.style.display = 'block';
            const isLeft = p === leftP;
            // 左の力士は左に、右の力士は右に（右のゲージは左右を反転。数字は反転しない）
            gx[p.id] = isLeft ? p.x - 60 : p.x + 110;
            G.el.style.left = `${gx[p.id]}px`;
            G.el.classList.toggle('gp-right', !isLeft);
            // ゲージ：目押しは上下する所／連打は押した回数（その力士の回数 gpGoal で満タン＝勝ち）／ハンノウは合図で満タン（ランプ）
            const fill = kind === 1 ? Math.min(1, (p.gpCount || 0) / (p.gpGoal || 10))
                : kind === 2 ? this.hannouFill(gm, p, sigOn)
                : ((p.gpClock || 0) <= 0 && (p.gpStop ?? -1) < 0) ? 0 : gm.gappuriPos(p);   // 目押しで押さずに時間切れは 0％（空）
            // 光らせる個数
            const lit = Math.round(fill * this.GP_SEGS);
            if (G.lit !== lit) {
                G.lit = lit;
                G.segs.forEach((s, j) => s.classList.toggle('on', j < lit));
            }
            G.el.classList.toggle('gp-stopped', kind !== 1 && (p.gpStop ?? -1) >= 0);
            G.el.classList.toggle('gp-foul', kind === 2 && !!p.gpFoul);
            G.el.classList.toggle('gp-live', kind === 1);   // 連打は回数をずっと見せる
            // 数字：目押しは ％／連打は回数（押すたびに変わる）／ハンノウは合図から押すまでの秒（お手つき・押さないは「--.--」）
            // 連打は残りの回数（チカラで人ごとに違う）／ハンノウはハヤサの分を引いた秒
            const numTxt = kind === 1 ? String(Math.max(0, (p.gpGoal || 10) - (p.gpCount || 0))).padStart(3, ' ')
                : kind === 2 ? ((p.gpReact ?? -1) >= 0 && !p.gpFoul ? (gm.gappuriReact(p) / 60).toFixed(2) : '--.--')
                : sc[i].toFixed(1).padStart(5, ' ') + '%';
            // 目押し・ハンノウは時間までは見せない。たったら飛び出す（gp-show の付いた瞬間）。連打はずっと
            if (kind === 1 ? G.pct.dataset.t !== numTxt : (showing && !G.el.classList.contains('gp-show'))) { G.pct.dataset.t = numTxt; G.pct.innerHTML = this.segHtml(numTxt); }
            if (!showing && kind !== 1) G.pct.dataset.t = '';
            G.el.classList.toggle('gp-show', showing);
            G.el.classList.toggle('gp-win', showing && sc[i] > sc[1 - i]);
            G.el.classList.toggle('gp-lose', showing && sc[i] < sc[1 - i]);
        });
        if (on) {
            // 残りの秒：二人のゲージの真ん中（ゲージの幅は 80px）
            this._gpClock.style.left = `${(gx.p1 + gx.p2) / 2 + 40}px`;
            // ハンノウは残りの秒を見せない（合図が読めてしまうので）。合図までは「--.--」、合図からは数え上げる
            let txt;
            if (kind === 2) txt = sigOn ? (Math.max(0, (p1.gpT || 0) - (p1.gpSig || 0)) / 60).toFixed(2) : '--.--';
            else txt = (Math.max(0, p1.gpClock || 0) / 60).toFixed(2);
            if (this._gpClock.dataset.t !== txt) { this._gpClock.dataset.t = txt; this._gpClock.innerHTML = this.segHtml(txt); }
            this._gpClock.classList.toggle('gp-end', (p1.gpClock || 0) <= 0);
            this._gpClock.classList.toggle('gp-go', sigOn && (p1.gpClock || 0) > 0);
            // 残りの秒の箱の左右にくっつけて、三つで一つの四角に見せる
            const cx = (gx.p1 + gx.p2) / 2 + 40, half = this._gpClock.offsetWidth / 2;
            this._gpKind.style.left = `${cx - half}px`;
            this._gpHint.style.left = `${cx + half}px`;
            // 電光表示の言葉は、みなカタカナ
            //   勝負名は出さず、左右にそれぞれの言葉（メオシ：ウエデ｜トメロ／レンダ：レンダ｜レンダ／ハンノウ：マテ｜マテ → オセ｜オセ）
            const [lw, rw] = kind === 2 ? (sigOn ? ['オセ', 'オセ'] : ['マテ', 'マテ']) : kind === 1 ? ['レンダ', 'レンダ'] : ['ウエデ', 'トメロ'];
            if (this._gpKind.textContent !== lw) this._gpKind.textContent = lw;
            if (this._gpHint.textContent !== rw) this._gpHint.textContent = rw;
            const go = sigOn;   // 「オセ」は、終わって結果が出ている間も緑のまま
            this._gpKind.classList.toggle('gp-go', go);
            this._gpHint.classList.toggle('gp-go', go);
        }
    }

    updateBar(p, id) {
        const hpBar = (p.dom && p.dom.bar) ? p.dom.bar : document.getElementById(`${id}-hp-bar`);
        const chBar = (p.dom && p.dom.charge) ? p.dom.charge : document.getElementById(`${id}-charge-bar`);
        if (!hpBar || !chBar) return;

        const hpFrame = hpBar.parentElement;
        if (hpFrame && p.initialMaxStamina) {
            const MAX_POSSIBLE_HP = 200;
            const widthPct = Math.min(100, (p.initialMaxStamina / MAX_POSSIBLE_HP) * 100);
            hpFrame.style.width = `${widthPct}%`;
            hpFrame.style.maxWidth = '100%';
            hpFrame.style.display = 'flex';
            hpFrame.style.justifyContent = 'flex-start';
            hpFrame.style.backgroundColor = '#3f3f46';

            if (id === 'p2') {
                hpFrame.style.transform = 'scaleX(-1)';
                hpFrame.style.marginLeft = 'auto';
            } else {
                hpFrame.style.transform = 'none';
                hpFrame.style.marginLeft = '0';
            }

            hpFrame.classList.remove('spirit-burning', 'spirit-depressed', 'spirit-burning-p2', 'spirit-depressed-p2');

            if (p.spiritActive) {
                const spiritVal = p.baseStats.spirit || 5;
                let baseClass = null;

                if (spiritVal >= 8) baseClass = 'spirit-burning';
                else if (spiritVal <= 3) baseClass = 'spirit-depressed';

                if (baseClass) {
                    const finalClass = (id === 'p2') ? `${baseClass}-p2` : baseClass;
                    hpFrame.classList.add(finalClass);
                }
            }
        }

        const hpPct = (p.stamina / p.initialMaxStamina) * 100;
        const chPct = p.charge;
        const maxPct = (p.maxStamina / p.initialMaxStamina) * 100;

        hpBar.style.width = `${Math.max(0, hpPct)}%`;

        if (hpPct < 30) hpBar.style.background = '#ef4444';
        else hpBar.style.background = (id === 'p1' ? '#3b82f6' : '#ef4444');

        if (hpFrame) {
            const colorRecoverable = '#e4e4e7';
            hpFrame.style.backgroundImage = `linear-gradient(to right, ${colorRecoverable} ${maxPct.toFixed(1)}%, transparent ${maxPct.toFixed(1)}%)`;
        }

        const chFrame = chBar.parentElement;
        if (chFrame) {
            chFrame.style.display = 'flex';
            chFrame.style.justifyContent = 'flex-start';
            if (id === 'p2') chFrame.style.transform = 'scaleX(-1)';
            else chFrame.style.transform = 'none';
        }

        chBar.style.width = `${Math.max(0, chPct)}%`;
        // 色の帯（0〜50 黄・50〜75 橙・75〜100 赤）はゲージ全体の位置で決まる。溜まった部分の幅に合わせて帯を広げる（css/ui.css）
        chBar.style.backgroundSize = chPct > 0.5 ? `${(10000 / chPct).toFixed(1)}% 100%` : '';

        const setClass = (el, cls, on) => { if (el) on ? el.classList.add(cls) : el.classList.remove(cls); };
        const isMax = chPct >= p.nageNeed();                 // 掴み投げが出せる（ふつう75）
        const isBuchi = !isMax && chPct >= p.buchiNeed();    // ぶちかましが出せる（50）
        const isLock = p.chargeLock > 0;
        const outer = p.dom && p.dom.chargeOuter;

        setClass(chBar, 'max-charge', isMax);
        setClass(chBar, 'buchi-charge', isBuchi);
        setClass(outer, 'max-charge', isMax);
        setClass(chBar, 'locked', isLock);
        setClass(outer, 'locked', isLock);
    }

    updateRikishi(p) {
        // 遠征：巻き戻しで位置が変わった時は、見た目だけ少しずつ寄せる（NetSim.drawOffset）
        const off = (typeof NetSim !== 'undefined' && NetSim.drawOffset) ? NetSim.drawOffset(p.id) : 0;
        // 寄りの間は、見た目だけ相手の方へ少し寄せてくっつける（GRAPPLE_VISUAL_PULL。組む・離れる時は少しずつ）
        const gm = this.game;
        const opp = gm && gm.p1 && gm.p2 ? (p === gm.p1 ? gm.p2 : gm.p1) : null;
        const want = (gm && gm.grapple && gm.grapple.active && opp) ? Math.sign(opp.x - p.x) * GRAPPLE_VISUAL_PULL : 0;
        p._pull = (p._pull || 0) + (want - (p._pull || 0)) * 0.35;
        if (Math.abs(p._pull) < 0.05) p._pull = 0;
        // がっぷり四つ：競り合っている感じに、二人そろって左右に揺れる（見た目だけ）
        const sway = (gm && gm.grapple && gm.grapple.active && gm.grapple.mutual)
            ? Math.sin(performance.now() / 170) * 5 + Math.sin(performance.now() / 61) * 1.5 : 0;
        p.el.style.left = `${p.x + off + p._pull + sway}px`;

        const s = p.visualScale ? p.visualScale() : {x: 1.0, y: 1.0};   // 見た目の大きさ（判定は getPhysiqueScale）

        // 実際の身長の数値(1〜5)を取得する
        const hVal = p.baseStats ? (p.baseStats.height || 3) : 3;

        const b = p.el.querySelector('.body-img');
        const h = p.el.querySelector('.head');

        if (b) this.applyPose(p);
        if (h) {
            // 顔の大きさ（あごの位置は変えずに縮める：config.js の BATTLE_HEAD_SCALE・headSizeMul）
            const hs = BATTLE_HEAD_SCALE * headSizeMul((p.baseStats && p.baseStats.height) || 3) * (POSE_HEAD_SCALE[p._pose] || 1);
            const tilt = (POSE_HEAD_TILT[p._pose] || 0) * (p._face === -1 ? -1 : 1);   // 寄りの体では顔を前へ少し倒す
            h.style.transform = `translateX(-50%) scale(${hs.toFixed(3)})${tilt ? ` rotate(${tilt}deg)` : ""}`;
            h.style.transformOrigin = 'center bottom';

            // 修正: 試合画面もプレビューと全く同じ数値を直接指定する
            const headTop = p.headTop ? p.headTop() : -35;   // 身長ごとの顔の高さ（js/game/player.js の headTop）

            h.style.top = `${headTop}px`;
            // 遠隔：頭の上の部屋名
            const plate = p.el.querySelector('.net-plate');
            const shrink = Math.round(80 * (1 - hs));   // 顔を縮めた分、頭のてっぺんが下がる
            if (plate) plate.style.top = `${headTop + shrink - 32}px`;
            // 頭の上の印（P1・P2・CPU）。体が同じ絵なので、どちらの力士か分かるように。遠隔では部屋名のさらに上
            let tag = p.el.querySelector('.player-tag');
            if (!tag) { tag = document.createElement('div'); p.el.appendChild(tag); }
            const label = p.isCPU ? 'CPU' : (p.id === 'p1' ? 'P1' : 'P2');
            const cls = 'player-tag tag-' + (p.isCPU ? 'cpu' : p.id);
            if (tag.textContent !== label) tag.textContent = label;
            const want = cls + (tag.classList.contains('tag-gone') ? ' tag-gone' : '');   // 立ち合い後に消す印（game.js）は残す
            if (tag.className !== want) tag.className = want;
            tag.style.top = `${headTop + shrink - (plate ? 66 : 36)}px`;
        }

        let classStr = 'rikishi';

        if (p.isDefeated) {
            classStr += ' is-defeated';
            if (/^fall/.test(p._pose || '')) {
                // 倒れの絵：1枚目の間に、足元を軸に倒れる方へ傾けていく。
                //   前に落ちる時の2枚目（手・膝をつく）は床に着いた絵なのでまっすぐ。後ろへ倒れる時の2枚目（崩れ落ちる）は宙にいる絵なので、そのまま回し続けて寝かせる
                classStr += ' fall-art pose-' + p._pose;
                // 回した時に土俵へ沈む・浮く量（css/battle.css）は体の大きさに比例するので、その倍率を渡す
                //   回す軸は足の裏（箱の上から 160 − 13.5×縦の倍率）なので、縦の倍率も渡す
                const vs = p.visualScale ? p.visualScale() : { x: 1, y: 1 };
                const fs = ((Math.abs(vs.x) + Math.abs(vs.y)) / 2).toFixed(3);
                const fsy = (Math.abs(vs.y) * (POSE_BODY_SCALE[p._pose] || [1, 1])[1]).toFixed(3);
                if (p.el.style.getPropertyValue('--fall-s') !== fs) p.el.style.setProperty('--fall-s', fs);
                if (p.el.style.getPropertyValue('--fall-sy') !== fsy) p.el.style.setProperty('--fall-sy', fsy);
                const fp = FALL_POSES[p._fallKind];
                const dir = (p._fallKind === 'fwd' ? 1 : -1) * (p._face === -1 ? -1 : 1);   // 右へ倒れるなら +
                if (fp && p._pose === fp[0] && p._fallDirAt) classStr += dir > 0 ? ' fall-tip-r' : ' fall-tip-l';
                else if (fp && p._pose === fp[1] && p._fallKind === 'back' && !(p._fallRollAt > performance.now())) classStr += dir > 0 ? ' fall-roll-r' : ' fall-roll-l';
            }
            else if (p.fallDir === 'left') classStr += ' fall-left';
            else if (p.fallDir === 'right') classStr += ' fall-right';
        } else {
            if (p.charge >= p.nageNeed()) classStr += ' charge-max';
            else if (p.charge >= 50) classStr += ' charge-mid';
            else if (p.isCharging) classStr += ' charge-active';

            if (p.inashiTimer > 0) classStr += ' inashi-active';
            if (p.miss > 0) classStr += ' miss-active';

            if (p.reversalActive && p.inashiTimer <= 0 && p.miss <= 0 && p.stun <= 0) {
                const revVal = p.baseStats.reversal || 5;
                if (revVal >= 8) classStr += ' aura-yellow';
                else if (revVal <= 3) classStr += ' aura-blue';
            }
        }

        // 何もしていない時は、カード画面と同じように呼吸で上下に揺れる（スピードが高いほど速い）
        //   動いている・溜めている・技や状態の見た目が付いている時は揺らさない（それらの動きを優先）
        // 画面の書き換えが 1/60 秒より多い時は、動いていても位置が変わらない回があるので、少しの間は「動いている」とみなす
        //   （そうしないと歩いている間に呼吸の揺れが付いたり消えたりして、体がぶれて見える）
        const now = performance.now();
        if (Math.abs(p.x - (p._lastDrawX ?? p.x)) > 0.2) p._movedAt = now;
        p._lastDrawX = p.x;
        const moved = now - (p._movedAt || -1e9) < 120;
        const grappled = this.game && this.game.grapple && this.game.grapple.active;
        // 溜め終わって光っているだけ（charge-mid / charge-max）なら揺らしてよい
        const calm = classStr.replace(/ charge-(mid|max)/, '') === 'rikishi' && !p.isCharging;
        if (calm && !moved && !grappled && !p.animClass && !p.isPushing
            && !(p.stun > 0) && !(p.cooldown > 0) && !(p.inashiStumble > 0) && !(p.grabT > 0)) {   // おっとっと・掴みの最中は揺らさない（体を傾ける動きが消えてぶれるため）
            classStr += ' idle-breath';
            if (p._breathSpeed !== p.baseStats?.speed) {
                p._breathSpeed = p.baseStats?.speed;
                p.el.style.setProperty('--breath-dur', `${speedAnimDuration(p.baseStats?.speed)}s`);
            }
        }

        p.el.className = classStr;

        if (p.stun > 0 && !p.isDefeated) {
            p.el.classList.add(p.plainStun ? 'stunned-plain' : 'stunned');
            if (p.dom && p.dom.stunMark) p.dom.stunMark.style.display = 'block';
        } else {
            p.el.classList.remove('stunned', 'stunned-plain');
            if (p.dom && p.dom.stunMark) p.dom.stunMark.style.display = 'none';
        }
    }

    /**
     * 体のポーズを変える（config.js の bodyPoseFile）。顔・部屋名・P1/P2 の印も、ポーズの分だけ下げる。
     * 仕切りの間は画面を描き直さないので、ここで直接変える
     */
    setPose(p, pose) {
        if (!p || !p.el || p._pose === pose) return;
        // ポーズの絵が無い体（衣装）は stand のまま
        if (pose !== 'stand' && !p.el.querySelector(`img.body-img[data-pose="${pose}"]`)) pose = 'stand';
        if (p._pose === pose) return;
        p._pose = pose;
        this.applyPose(p);
    }

    /**
     * 取組の始めに、ポーズの体（sit・ready）を立った体の上に重ねて置いておく（見えない時は透明）。
     * 絵を差しかえると、読み込み・描き直しの間に前の絵が別の大きさで一瞬見えるので、重ねておいて見せる方を切りかえる
     */
    preparePoses(p, file, charId) {
        const box = p.el.querySelector('.rikishi-body');
        if (!box) return;
        p._bodyFile = file; p._bodyChar = charId; p._bodyFace = null;   // recolorBody で使う
        ['sit', 'ready', 'win1', 'win2', 'yori', 'yori_front', 'inashi2', 'harite', 'buchikamashi', 'kaminote', ...WALK_POSES, ...FALL_POSES.fwd, ...FALL_POSES.back].forEach(pose => {
            let img = box.querySelector(`img.body-img[data-pose="${pose}"]`);
            const pf = (pose === 'kaminote' && !KAMINOTE_CHARS.includes(charId)) ? file : bodyPoseFile(file, pose);   // 神の手の絵は、その力士だけ
            if (pf === file) { if (img) img.remove(); return; }
            if (!img) {
                img = document.createElement('img');
                img.className = 'body-img';
                img.dataset.pose = pose;
                img.style.cssText = 'position:absolute; left:0; top:0; opacity:0;';
                // 横に広い絵（寄り）は、同じ縮め方になるよう箱より広く置き、真ん中をそろえる（POSE_FRAME_W）
                const fw = POSE_FRAME_W[pose];
                if (fw) { const w = 100 * fw / 478; img.style.width = w + '%'; img.style.left = (-(w - 100) / 2) + '%'; }
                // 縦に高い絵（いなし）は、同じ縮め方で足の裏の高さをそろえ、上に伸びた分を箱の上にはみ出させる（POSE_FRAME_H）。
                //   ふつうの絵（478×489）は箱（130×160）の中で横いっぱい・上下まん中なので、足の裏は箱の下から (160 − 130×489/478)/2 の所
                const fh = POSE_FRAME_H[pose];
                if (fh) {
                    const k = 130 / 478, pad = (160 - 489 * k) / 2, h = fh * k;
                    img.style.height = (100 * h / 160) + '%';
                    img.style.top = (100 * (160 - pad - h) / 160) + '%';
                }
                box.insertBefore(img, box.querySelector('.head'));
            }
            const src = Dressing.bodySrc(pf, charId, p.id);
            if (img.getAttribute('src') !== src) img.src = src;
        });
        // 片方だけの寄りで、相手の後ろに回す所（向こうの腕・前の足。body/p1_yori_back.png など）。
        //   力士の箱の外に、相手より奥（z-index 9）の層として置き、位置・大きさは applyPose で力士に合わせる
        const backFile = bodyPoseFile(file, 'yori_back');
        if (backFile !== file) {
            if (!p._backEl) {
                const el = document.createElement('div');
                el.className = 'rikishi-yori-back';
                el.style.cssText = 'position:absolute; width:130px; height:160px; left:0; bottom:35px; z-index:9; pointer-events:none; display:none;';
                const img = document.createElement('img');
                img.className = 'body-img'; img.dataset.pose = 'yori_back';
                const w = 100 * POSE_FRAME_W.yori / 478;
                img.style.cssText = `position:absolute; top:0; width:${w}%; left:${-(w - 100) / 2}%; height:100%; transform-origin:bottom center;`;
                el.appendChild(img);
                // がっぷり四つの時は、寄りの体まるごとを奥の層にも出す（手前は真ん中の線で切る：applyPose）
                const full = img.cloneNode(); full.dataset.pose = 'yori';
                el.appendChild(full);
                p.el.parentNode.insertBefore(el, p.el);
                p._backEl = el; p._backImg = img; p._backFull = full;
            }
            const src = Dressing.bodySrc(backFile, charId, p.id);
            if (p._backImg.getAttribute('src') !== src) p._backImg.src = src;
            const fsrc = Dressing.bodySrc(bodyPoseFile(file, 'yori'), charId, p.id);
            if (p._backFull.getAttribute('src') !== fsrc) p._backFull.src = fsrc;
        } else if (p._backEl) { p._backEl.remove(); p._backEl = p._backImg = p._backFull = null; }
        p._pose = null;
    }

    /**
     * 取組の中で、体（立つ・座る・手をつく・勝ち）の肌を顔 faceSrc の色に塗り直す。null でいつもの色に戻す。
     * 塗り直しができるまでは今の絵のまま（setBodySmooth）
     */
    recolorBody(p, faceSrc) {
        const box = p.el && p.el.querySelector('.rikishi-body');
        if (!box || !p._bodyFile || (p._bodyFace || null) === (faceSrc || null)) return;
        p._bodyFace = faceSrc || null;
        box.querySelectorAll('img.body-img').forEach(img => {
            const pose = img.dataset.pose;
            const file = pose ? bodyPoseFile(p._bodyFile, pose) : p._bodyFile;
            Dressing.setBodySmooth(img, file, p._bodyChar, p.id, faceSrc || null);
        });
        if (p._backImg) Dressing.setBodySmooth(p._backImg, bodyPoseFile(p._bodyFile, 'yori_back'), p._bodyChar, p.id, faceSrc || null);
        if (p._backFull) Dressing.setBodySmooth(p._backFull, bodyPoseFile(p._bodyFile, 'yori'), p._bodyChar, p.id, faceSrc || null);
    }

    /** 体の色を変える絵を、先に作っておく（取組の準備の時に） */
    warmBody(p, faceSrc) {
        if (!p._bodyFile) return;
        ['stand', 'sit', 'ready', 'win1', 'win2', 'yori', 'yori_front', 'yori_back', 'inashi2', 'harite', 'buchikamashi', ...(KAMINOTE_CHARS.includes(p._bodyChar) ? ['kaminote'] : []), ...WALK_POSES, ...FALL_POSES.fwd, ...FALL_POSES.back].forEach(pose => {
            const file = pose === 'stand' ? p._bodyFile : bodyPoseFile(p._bodyFile, pose);
            Dressing.bodySrc(file, p._bodyChar, p.id, faceSrc);
        });
    }

    /**
     * 体の大きさ（体重・身長の見た目 × ポーズごとの POSE_BODY_SCALE）と、顔などをポーズの分だけ下げる量
     */
    applyPose(p) {
        const imgs = p.el.querySelectorAll('img.body-img');
        if (!imgs.length) return;
        const s = p.visualScale ? p.visualScale() : { x: 1, y: 1 };
        const pose = p._pose || 'stand';
        // 重ねた体の絵：それぞれのポーズの大きさにしておき、今のポーズだけ見せる（data-pose が無いのが stand）
        imgs.forEach(img => {
            const ip = img.dataset.pose || 'stand';
            const [ix, iy] = POSE_BODY_SCALE[ip] || [1, 1];
            // 寄りの体は向きのある絵（右向き）。左を向く時は左右を返す（p._face：updatePoses）
            const fl = (POSE_HEAD_SHIFT[ip] && p._face === -1) ? -1 : 1;
            const t = `scale(${s.x * ix * fl}, ${s.y * iy})`;
            if (img.style.transform !== t) img.style.transform = t;
            // 縮める軸は箱の下の端（ふつうの絵は箱いっぱいで、絵の下に 13.5 の余白）。縦に高い絵（POSE_FRAME_H）は足の裏が絵の下の端なので、
            //   軸を 13.5 下にずらしてそろえる（そうしないと、大きい力士ほど足が土俵に沈み、小さい力士ほど浮く）
            img.style.transformOrigin = POSE_FRAME_H[ip] ? 'center calc(100% + 13.5px)' : 'bottom center';
            const o = ip === pose ? '1' : '0';
            if (img.style.opacity !== o) img.style.opacity = o;
        });
        const py = (POSE_BODY_SCALE[pose] || [1, 1])[1];
        const sy = s.y * py;
        // 体の絵は箱（130×160）の上下まん中に置かれ、絵の下に 13.5 の余白がある。余白は縦の倍率で伸び縮みするので、
        // 背の高さで足の高さがずれる。その分だけ力士ごと下げて、足の裏が誰でも同じ高さ（土俵の下から 47）に乗るように
        p.el.style.bottom = `${(47 - 13.5 * sy).toFixed(1)}px`;
        // 顔などを下げる量：縮めた分（絵の上の端は箱の下から 146.5）＋ポーズの絵の上の空き（478×489 → 幅 130 に縮めて出している）
        //   （箱の中で絵の上の端が 133×(1-py) 下がり、力士ごと 13.5×(1-py) 上がるので、合わせて 146.5×(1-py)）
        const hv = (p.baseStats && p.baseStats.height) || 3;
        const adj = (POSE_HEAD_ADJUST[pose] && POSE_HEAD_ADJUST[pose][hv]) || 0;   // ポーズ・身長ごとの手直し
        let drop = Math.round(s.y * (146.5 * (1 - py) + (POSE_HEAD_DROP[pose] || 0) * (130 / 478) * py)) + adj;
        if (/^fall/.test(pose)) {
            // 倒れの絵：あご（顔の箱の下の端）を、体の絵の上の決まった所へ（足の裏は箱の上から 146.5）。身長で顔の高さがずれないように
            const ht = p.headTop ? p.headTop() : -35;
            drop = Math.round(146.5 - s.y * py * (130 / 478) * (FALL_STAND_CHIN - (POSE_HEAD_DROP[pose] || 0)) - ht - 80) + (FALL_HEAD_ADJUST[hv] || 0);
        }
        const m = drop ? drop + 'px' : '';
        // 顔を前へずらす（寄りの体は前かがみで、頭が向いている方に出る）
        const adjX = (POSE_HEAD_ADJUST_X[pose] && POSE_HEAD_ADJUST_X[pose][hv]) || 0;   // ポーズ・身長ごとの横の手直し
        const shift = (Math.round(s.x * (POSE_HEAD_SHIFT[pose] || 0) * (130 / 478)) + adjX) * (p._face === -1 ? -1 : 1);
        const ml = shift ? shift + 'px' : '';
        ['.head', '.net-plate', '.player-tag'].forEach(q => { const e = p.el.querySelector(q); if (e && e.style.marginTop !== m) e.style.marginTop = m; if (e && e.style.marginLeft !== ml) e.style.marginLeft = ml; });
        // がっぷり四つ：二人とも寄りの体。手前の体は二人の真ん中の線で切って自分の側だけ出し、
        //   まるごとの体は相手より奥の層に出す → 胸は真ん中で合わさり、相手の側へ伸びた腕は相手の体の後ろに回る
        const gm = this.game, opp = gm && gm.p1 && gm.p2 ? (p === gm.p1 ? gm.p2 : gm.p1) : null;
        const mutual = pose === 'yori' && !p.isDefeated && !!(gm && gm.grapple && gm.grapple.active && gm.grapple.mutual) && !!(opp && opp.el);
        // 片方だけの寄り（yori_front）：相手の体の手前の端で切り、その先（相手の体に重なる手など）は相手の後ろの層に回す。
        //   端の位置は相手の体の幅（体重の見た目・ポーズ）で変わる
        const half = pose === 'yori_front' && !p.isDefeated && !!(opp && opp.el);
        const frontImg = p.el.querySelector(`img.body-img[data-pose="${half ? 'yori_front' : 'yori'}"]`);
        const other = p.el.querySelector(`img.body-img[data-pose="${half ? 'yori' : 'yori_front'}"]`);
        if (other && other.style.clipPath) other.style.clipPath = '';
        if (frontImg) {
            let clip = '';
            if ((mutual || half) && p._backFull) {
                const myL = parseFloat(p.el.style.left) || 0, opL = parseFloat(opp.el.style.left) || 0;
                let mb = (opL - myL) / 2 + 65;                           // 真ん中の線（自分の箱の中の x）
                if (half) {
                    // 相手の体の手前の端：相手の真ん中から、体の半分の幅（絵の余白の分だけ狭く）だけこちらへ
                    const os = opp.visualScale ? opp.visualScale() : { x: 1, y: 1 };
                    const op = opp._pose || 'stand', [ox] = POSE_BODY_SCALE[op] || [1, 1];
                    const ow = 130 * (POSE_FRAME_W[op] || 478) / 478 * Math.abs(os.x * ox);
                    const toMe = opL >= myL ? -1 : 1;
                    mb = (opL - myL) + 65 + toMe * ow * YORI_CLIP_BODY;
                }
                const [ix] = POSE_BODY_SCALE.yori;
                const sxf = s.x * ix * (p._face === -1 ? -1 : 1);
                const iw = 130 * POSE_FRAME_W.yori / 478;
                const L = (iw / 2 + (mb - 65) / sxf).toFixed(1);         // その線の、絵の中の x（縮め・左右返しの前）
                const low = (opL >= myL) === (sxf > 0);
                // 足は切らない（真ん中で切ると、前に出した足どうしがくっついて見える）。腰（MUTUAL_CLIP_WAIST）より下はまるごと出す
                //   片方だけの寄りは、前の足も相手の後ろに回すので、下まで切る
                const Y = half ? '999' : (13.5 + MUTUAL_CLIP_WAIST * 130 / 478).toFixed(1);   // 絵の中の y（絵は箱の中で上下に 13.5 ずつ空く）
                clip = low ? `polygon(-999px -999px, ${L}px -999px, ${L}px ${Y}px, 999px ${Y}px, 999px 999px, -999px 999px)`
                           : `polygon(${L}px -999px, 999px -999px, 999px 999px, -999px 999px, -999px ${Y}px, ${L}px ${Y}px)`;
            }
            if (frontImg.style.clipPath !== clip) frontImg.style.clipPath = clip;
        }
        // 相手の後ろに回す所（片方だけの寄り：腕・前の足／がっぷり四つ：体まるごと）：力士と同じ位置・大きさ・向きにそろえる
        if (p._backEl) {
            const on = half || (mutual && !!p._backFull);
            const d = on ? '' : 'none';
            if (p._backEl.style.display !== d) p._backEl.style.display = d;
            if (on) {
                p._backEl.style.left = p.el.style.left;
                p._backEl.style.bottom = p.el.style.bottom;
                const [ix, iy] = POSE_BODY_SCALE.yori;
                const t = `scale(${s.x * ix * (p._face === -1 ? -1 : 1)}, ${s.y * iy})`;
                // 奥の層には体まるごと（手前の絵で切った先が、相手の後ろから見える）
                const shown = p._backFull, hidden = p._backImg;
                if (shown.style.transform !== t) shown.style.transform = t;
                if (shown.style.display !== '') shown.style.display = '';
                if (hidden && hidden.style.display !== 'none') hidden.style.display = 'none';
            }
        }
        this.yoriArmFront(p, opp, half);
    }

    /**
     * 片方だけの寄り：相手の胴より外に出ている所（腕）を、寄っている側の体より手前に出す。
     *   寄っている側の体は相手の胴の端の縦の線で切っているので、そのままだと相手の腕が体の下に隠れ、腕がまっすぐ切れて見える。
     *   相手の体の絵をもう1枚、寄っている側より手前の層（z-index 13）に重ね、胴の端より外・寄っている側の顔より下だけを見せる。
     *   位置・大きさ・呼吸の動きは毎回相手の体から写す
     */
    yoriArmFront(p, opp, on) {
        if (!on || !opp || !opp.el) { if (p._armEl && p._armEl.style.display !== 'none') p._armEl.style.display = 'none'; return; }
        const src = [...opp.el.querySelectorAll('.rikishi-body img.body-img')].find(im => im.style.opacity !== '0' && im.getAttribute('src'));
        const oBody = opp.el.querySelector('.rikishi-body');
        if (!src || !oBody) { if (p._armEl) p._armEl.style.display = 'none'; return; }
        if (p._armEl && !p._armEl.isConnected) p._armEl = null;   // 取組を作り直した時
        if (!p._armEl) {
            const el = document.createElement('div');
            el.className = 'rikishi-yori-arm';
            el.style.cssText = 'position:absolute; width:130px; height:160px; left:0; bottom:35px; z-index:13; pointer-events:none;';
            const body = document.createElement('div');
            body.style.cssText = 'position:relative; width:100%; height:100%; transform-origin:bottom center;';
            const img = document.createElement('img');
            img.className = 'body-img';
            body.appendChild(img); el.appendChild(body);
            opp.el.parentNode.appendChild(el);
            p._armEl = el; p._armBody = body; p._armImg = img;
        }
        const el = p._armEl, img = p._armImg;
        if (el.style.display !== '') el.style.display = '';
        el.style.left = opp.el.style.left; el.style.bottom = opp.el.style.bottom;
        const ot = getComputedStyle(opp.el).transform, bt = getComputedStyle(oBody).transform;
        el.style.transform = ot === 'none' ? '' : ot;
        p._armBody.style.transform = bt === 'none' ? '' : bt;
        if (img.getAttribute('src') !== src.getAttribute('src')) img.src = src.getAttribute('src');
        for (const k of ['position', 'top', 'bottom', 'left', 'width', 'height', 'maxWidth', 'transform', 'transformOrigin']) if (img.style[k] !== src.style[k]) img.style[k] = src.style[k];
        // 見せる所（相手の箱の中の座標）：胴の端より寄っている側。寄っている側の顔の所だけは丸く抜く（顔はいつも手前）
        const myL = parseFloat(p.el.style.left) || 0, opL = parseFloat(opp.el.style.left) || 0;
        const os = opp.visualScale ? opp.visualScale() : { x: 1, y: 1 };
        const op = opp._pose || 'stand', [ox] = POSE_BODY_SCALE[op] || [1, 1];
        const ow = 130 * (POSE_FRAME_W[op] || 478) / 478 * Math.abs(os.x * ox);
        const toMe = myL >= opL ? 1 : -1;
        const edge = 65 + toMe * ow * YORI_CLIP_BODY;
        const x = edge.toFixed(1);
        const clip = toMe > 0 ? `polygon(${x}px -999px, 999px -999px, 999px 999px, ${x}px 999px)`
                              : `polygon(-999px -999px, ${x}px -999px, ${x}px 999px, -999px 999px)`;
        if (el.style.clipPath !== clip) el.style.clipPath = clip;
        const head = p.el.querySelector('.head'), br = opp.el.getBoundingClientRect();
        let mask = '';
        if (head && br.height) {
            const hr = head.getBoundingClientRect(), k = 160 / br.height;
            const cx = ((hr.left + hr.right) / 2 - br.left) * k, cy = ((hr.top + hr.bottom) / 2 - br.top) * k;
            const rx = hr.width * k * 0.46, ry = hr.height * k * 0.5;
            mask = `radial-gradient(${rx.toFixed(1)}px ${ry.toFixed(1)}px at ${cx.toFixed(1)}px ${cy.toFixed(1)}px, transparent 96%, #000 100%)`;
        }
        if (el.style.maskImage !== mask) { el.style.maskImage = mask; el.style.webkitMaskImage = mask; }
    }

    /**
     * いなされた後の「おっとっと」：寄りの体で、流された向き（dir：1 右・-1 左）へ前かがみになり、つんのめってから戻る。
     * 見た目だけ（向き・時刻は game.js の updatePoses が使う）
     */
    ottoto(p, dir, moveMs = OTTOTO_MS * 0.6, totalMs = OTTOTO_MS) {
        if (!p || !p.el) return;
        // 流れている間（moveMs）につんのめり、そのあと体を起こして戻る。動けるようになる時（totalMs）にちょうど起き終わる
        //   （起き終わる前に歩き出すと、前かがみのまま後ろへ動いてぶれて見えるため）
        const dur = Math.max(moveMs + 120, totalMs);
        p._ottoAt = performance.now(); p._ottoDir = dir; p._ottoMs = dur;
        const body = p.el.querySelector('.rikishi-body');
        if (!body || !body.animate) return;
        if (p._ottoAnim) p._ottoAnim.cancel();
        // つんのめる（ぐっと前へ傾く）→ 2歩よろけて（小さく揺れながら傾きが戻っていく）→ 体を起こす。足元を軸に回す
        const a = dir, end = Math.min(0.85, moveMs / dur);
        const k = (o, x, r, y, e) => ({ transform: `translateX(${a * x}px) translateY(${y}px) rotate(${a * r}deg)`, offset: o, easing: e });
        p._ottoAnim = body.animate([
            k(0, 0, 0, 0, 'cubic-bezier(.2,.8,.3,1)'),
            k(end * 0.28, 10, 18, 0, 'ease-in-out'),
            k(end * 0.55, 13, 12, -5, 'ease-in-out'),
            k(end * 0.78, 15, 15, 0, 'ease-in-out'),
            k(end, 14, 9, -3, 'cubic-bezier(.3,0,.2,1)'),
            k(1, 0, 0, 0, 'linear')
        ], { duration: dur, fill: 'none' });
    }

    /** おっとっとを途中でやめる（勝負がついた時。倒れる動きを邪魔しないように） */
    stopOttoto(p) {
        if (!p) return;
        if (p._ottoAnim) { p._ottoAnim.cancel(); p._ottoAnim = null; }
        p._ottoAt = 0;
    }

    triggerSlowMotion(loser, winner) {
        if (this.animTimer) clearTimeout(this.animTimer);
        loser.el.classList.remove('charge-active', 'charge-mid', 'charge-max', 'parry-active', 'miss-active', 'stunned', 'stunned-plain');
        loser.isDefeated = true;
        loser.fallDir = null;
        this.draw(this.game.p1, this.game.p2);
        void loser.el.offsetWidth;
        const flying = (loser.flightAnim && loser.flightAnim.playState === 'running') ? loser.flightAnim : null;
        const dur = flying ? flying.effect.getTiming().duration : 0;
        const elapsed = flying ? (flying.currentTime || 0) : 0;
        let delay = 50;
        if (flying && loser.flightKind === 'throw') {
            // 掴み投げ：空中で回りながら、着地の瞬間に横倒しになるよう倒れる動きを同じ速さで重ねる
            // （一度足から着地してから倒れると、ぎこちなく見えるため）
            const body = loser.el.querySelector('.rikishi-body');
            const landMs = Math.max(200, dur * 0.85 - elapsed);
            // 倒れの絵がある時：宙では崩れ落ちる絵のまま回り、着地の少し前から背中が着くまで転がす（css/battle.css の fall-roll）
            const art = loser._fallKind && loser.el.querySelector('img.body-img[data-pose="fall1"]');
            if (art) loser._fallRollAt = performance.now() + Math.max(0, landMs - 120);
            else if (body) {
                body.style.setProperty('transition', `transform ${landMs}ms linear`, 'important');
                setTimeout(() => body.style.removeProperty('transition'), landMs + 100);
            }
            delay = 0;
        } else if (flying) {
            // ぶちかまし：飛ばされる勢いが落ちてきた所（全体の8割）から倒れ始め、止まらずにそのまま倒れる
            delay = Math.max(0, dur * 0.8 - elapsed);
        }
        this.animTimer = setTimeout(() => {
                if (loser.x < winner.x) loser.fallDir = 'left';
                else loser.fallDir = 'right';
                loser._fallDirAt = performance.now();   // 倒れの絵の2枚目はここから FALL_FIRST_MS 後（game.js の updatePoses）
                this.draw(this.game.p1, this.game.p2);
                this.animTimer = null;
            }, delay);
    }

    triggerDoubleSlowMotion(p1, p2) {
        if (this.animTimer) clearTimeout(this.animTimer);

        [p1, p2].forEach(p => {
                p.el.classList.remove('charge-active', 'charge-mid', 'charge-max', 'parry-active', 'miss-active', 'stunned', 'stunned-plain');
                p.isDefeated = true;
                p.fallDir = null;
            });

        this.draw(this.game.p1, this.game.p2);
        void p1.el.offsetWidth;

        this.animTimer = setTimeout(() => {
                if (p1.x < p2.x) {
                    p1.fallDir = 'left';
                    p2.fallDir = 'right';
                } else {
                    p1.fallDir = 'right';
                    p2.fallDir = 'left';
                }
                this.draw(this.game.p1, this.game.p2);
                this.animTimer = null;
            }, 50);
    }

    // ---------------------------------------------------------------
    // 必殺技の見た目の動き
    // 位置そのもの（p.x）は技の瞬間に移動を終えているので、ここでは見た目だけを
    // 元の場所から新しい場所へゆっくり動かす。勝敗・操作・当たり判定には影響しない。
    // 力士の外枠(.rikishi)に Web Animations で重ねるため、毎フレームのクラス付け替えにも消されない。
    // ---------------------------------------------------------------

    /** 掴み投げ：投げられた側が、相手の頭上で上下さかさまになりながら背後へ飛ばされる */
    //   slow : 何倍ゆっくりにするか（とどめの時など）。戻り値は動きの長さ(ms)
    //   finisher : とどめの時は着地後にふらつかず、そのまま倒れる（倒れる動きは triggerSlowMotion が重ねる）
    animateThrowFlight(victim, fromX, slow = 1, finisher = false) {
        const dx = fromX - victim.x;                 // 元の場所までの見た目のずれ
        if (!victim.el || Math.abs(dx) < 1) return 0;
        const turns = cfg('UI.THROW_SPIN_TURNS', 1);    // コマのような横回転の回数（ぶちかましと同じ回り方）
        const flip = dx > 0 ? -1 : 1;                   // とどめの縦回転の向き（飛んでいく向きに回る）
        const flightMs = cfg('UI.THROW_FLIGHT_MS', 600) * slow;   // 投げ始めから着地まで
        // とどめ：着地後の残りは全体の15%（triggerSlowMotion・カメラが LAND=0.85 を前提にしている）
        // 通常：着地の踏ん張り(120ms) ＋ スタンでふらつく時間
        const ms = finisher
            ? flightMs / 0.85
            : flightMs + (120 + cfg('UI.THROW_STUN_MS', 650)) * slow;
        const LAND = flightMs / ms;   // 着地するまでの割合
        const HEIGHT = cfg('UI.THROW_HEIGHT', 190);    // 山なりの高さ(px)
        const STEPS = 16;
        const u0 = Math.min(0.8, cfg('UI.SPECIAL_POSE_MS', 600) * slow * THROW_GRAB_RATIO / flightMs);   // 手を放すまでの、飛ぶ動きの中の割合

        // 投げ始めから着地まで、ぶちかましと同じくコマのように横回転しながら、山なりに背後へ飛ばす。
        // 回転と横移動は時間に比例させ、高さだけ放物線にする（全体の easing は linear）。
        // ※ 全部のキーフレームで変形の並び（translate, rotateY, rotateZ, scale）をそろえる。
        //   そろえないと回転がまとめて計算され、2回転が0回転に見えてしまう
        const frames = [];
        for (let i = 0; i <= STEPS; i++) {
            const u = i / STEPS;
            const x = dx * (1 - u);
            const y = -HEIGHT * 4 * u * (1 - u);
            // とどめの時だけは、前の回り方（頭が下になるように縦に一回転＝でんぐり返し）
            // 投げる側が掴んでいる間（THROW_GRAB_RATIO。そのあと手を放していなしの体になる）は回らず、離れてから着地までに回り切る
            const v = Math.max(0, (u - u0) / (1 - u0));
            const spin = finisher ? `rotateY(0deg) rotateZ(${flip * 360 * v}deg)` : `rotateY(${360 * turns * v}deg) rotateZ(0deg)`;
            frames.push({ transform: `translate(${x}px, ${y}px) ${spin} scale(1, 1)`, offset: LAND * u });
        }
        if (finisher) {
            // 着地で少し沈んでから元に戻る（倒れる動きと重なるので見た目にはほぼ出ない）
            frames.push({ transform: `translate(0, 0) rotateY(0deg) rotateZ(${flip * 360}deg) scale(1.08, 0.88)`, offset: LAND + (1 - LAND) * 0.47 });
            frames.push({ transform: `translate(0, 0) rotateY(0deg) rotateZ(${flip * 360}deg) scale(1, 1)`, offset: 1 });
        } else {
            // 着地で沈んで戻り、その場で左右にふらふら揺れて収まる（スタン）
            const squashEnd = LAND + 120 * slow / ms;
            frames.push({ transform: `translate(0, 0) rotateY(${360 * turns}deg) rotateZ(0deg) scale(1.08, 0.88)`, offset: (LAND + squashEnd) / 2 });
            frames.push({ transform: `translate(0, 0) rotateY(${360 * turns}deg) rotateZ(0deg) scale(1, 1)`, offset: squashEnd });
            const WOBBLE = [-7, 6, -4, 2, 0];
            WOBBLE.forEach((deg, i) => {
                frames.push({ transform: `translate(0, 0) rotateY(${360 * turns}deg) rotateZ(${deg}deg) scale(1, 1)`, offset: squashEnd + (1 - squashEnd) * (i + 1) / WOBBLE.length });
            });
        }

        if (victim.flightAnim) victim.flightAnim.cancel();
        victim.flightAnim = victim.el.animate(frames, { duration: ms, easing: 'linear' });
        victim.flightKind = 'throw';
        victim.flightLandAt = performance.now() + flightMs;   // 着地する時刻（シーソーでは着地からそのまま落ちる：js/game/stages.js）
        const anim = victim.flightAnim;
        anim.onfinish = () => { if (victim.flightAnim === anim) victim.flightAnim = null; };
        return ms;
    }

    /**
     * 必殺技がとどめになった時、カメラを力士二人が映るくらいまで寄せる。
     * 土俵(#stage)を scale / translate で拡大する（揺れ演出の transform とは別のプロパティなので重ならない）。
     *   kind : 'throw' なら、投げられて高く上がる相手を追ってカメラも少し上がる
     *   ms   : 飛ばされる動きの長さ
     */
    zoomOnFinisher(a, b, kind, ms) {
        const stage = document.getElementById('stage');
        if (!stage) return;
        const W = stage.offsetWidth || 1200, H = stage.offsetHeight || 525;
        const RIKISHI_W = 130, MARGIN = 40;
        // 映したい縦の範囲（土俵の上からの位置）。頭（髷や構えで大きくなった分も含む）から足元の少し下まで
        const VIEW_TOP = 170, VIEW_BOTTOM = H - 22;

        // 技が当たった時の画面の揺れは、拡大すると大きなぶれに見えるので止める
        stage.classList.remove('shake');

        // 二人（飛ばされた側は着地点）が収まる横幅と、頭から足元までが収まる高さから倍率を決める
        const left = Math.min(a.x, b.x) - MARGIN;
        const right = Math.max(a.x, b.x) + RIKISHI_W + MARGIN;
        let Z = Math.min(W / Math.max(1, right - left), H / (VIEW_BOTTOM - VIEW_TOP));
        Z = Math.max(1, Math.min(Z, cfg('UI.FINISH_ZOOM_MAX', 2.2)));

        // 二人の真ん中を画面の真ん中に置く。
        // 土俵の端で決まって、真ん中にそろえると画面の外側が映ってしまう時は、
        // 外側が映らないところまで倍率を下げ、その分だけ中心を内側へ寄せる。
        const cx0 = (a.x + b.x) / 2 + RIKISHI_W / 2;
        if (cx0 - W / (2 * Z) < 0) Z = Math.max(1, Math.min(Z, W / Math.min(W, right)));
        if (cx0 + W / (2 * Z) > W) Z = Math.max(1, Math.min(Z, W / (W - Math.max(0, left))));
        const halfW = W / (2 * Z), halfH = H / (2 * Z);
        const cx = Math.min(Math.max(cx0, halfW), W - halfW);
        const cy = Math.min(Math.max((VIEW_TOP + VIEW_BOTTOM) / 2, halfH), H - halfH);
        const tx = W / 2 - Z * cx;
        const ty = H / 2 - Z * cy;

        // 投げは相手が高く上がるので、その間だけカメラも上へついていく（掴み投げの山なりに合わせる）。
        // ただし土俵の上端より上（外側）は映さない
        const maxLift = Z * (cy - halfH);
        const liftAt = (u) => (kind === 'throw')
            ? Math.min(maxLift, cfg('UI.THROW_HEIGHT', 190) * 4 * u * (1 - u) * 0.7 * Z) : 0;

        // 寄せる・ついていく・止まるを1本の動きにまとめる（別々に動かすと途中で一瞬ずれてぶれて見える）
        const total = Math.max(ms || 0, 600);
        const ZOOM_IN = Math.min(1, 450 / total);   // 最初の0.45秒で寄り切る
        const LAND = 0.85, STEPS = 24;
        const frames = [];
        for (let i = 0; i <= STEPS; i++) {
            const t = i / STEPS;
            const e = 1 - Math.pow(1 - Math.min(1, t / ZOOM_IN), 3);   // 寄りの進み具合（なめらかに止まる）
            const u = Math.min(1, (t * total) / (ms || total) / LAND);  // 投げの山なりの進み具合
            const s = 1 + (Z - 1) * e;
            frames.push({ scale: String(s), translate: `${tx * e}px ${ty * e + liftAt(u) * e}px`, offset: t });
        }

        if (this.cameraAnim) { this.cameraAnim.cancel(); this.cameraAnim = null; }
        stage.style.transition = 'none';
        stage.style.transformOrigin = '0 0';
        stage.style.scale = String(Z);
        stage.style.translate = `${tx}px ${ty}px`;
        this.cameraAnim = stage.animate(frames, { duration: total, easing: 'linear' });
        const cam = this.cameraAnim;
        cam.onfinish = () => { if (this.cameraAnim === cam) this.cameraAnim = null; };
    }

    /**
     * とどめのスローモーションの見た目：
     *   - 画面のふちをぼかし、色を少し落として、周りを暗くする（真ん中の二人はくっきり）
     *   - 飛ばされる力士に、うすくぼけた残像を何枚も残す
     * resetCameraZoom（「勝負あり」の後）で消える。
     */
    startSlowmoFx(victim, ms) {
        this.stopSlowmoFx(true);
        const box = document.getElementById('stage-container');
        const stage = document.getElementById('stage');
        if (!box || !stage) return;
        const fx = document.createElement('div');
        fx.id = 'slowmo-fx';
        fx.innerHTML = '<div class="sm-grade"></div><div class="sm-edge"></div><div class="sm-vignette"></div>';
        stage.after(fx);
        void fx.offsetWidth;
        fx.classList.add('on');

        // 残像：動きの間、少しずつ今の姿を写し取って、ゆっくり消す
        const el = victim && victim.el;
        if (!el) return;
        const until = performance.now() + Math.max(300, (ms || 0) * 0.9);
        this.slowmoTimer = setInterval(() => {
            if (performance.now() > until || !el.isConnected) { clearInterval(this.slowmoTimer); this.slowmoTimer = null; return; }
            const ghost = el.cloneNode(true);
            ghost.removeAttribute('id');
            ghost.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
            ghost.classList.add('slowmo-ghost');
            ghost.style.transform = getComputedStyle(el).transform;
            el.before(ghost);
            const a = ghost.animate([{ opacity: 0.45 }, { opacity: 0 }], { duration: 520, easing: 'ease-out' });
            a.onfinish = () => ghost.remove();
        }, 70);
    }

    /** スローモーションの見た目を消す（instant なら、すぐに） */
    stopSlowmoFx(instant = false) {
        if (this.slowmoTimer) { clearInterval(this.slowmoTimer); this.slowmoTimer = null; }
        document.querySelectorAll('.slowmo-ghost').forEach(g => g.remove());
        const fx = document.getElementById('slowmo-fx');
        if (!fx) return;
        if (instant) { fx.remove(); return; }
        fx.classList.remove('on');
        setTimeout(() => fx.remove(), 600);
    }

    // ---------------------------------------------------------------
    // 行司の立ち位置（見た目だけ。勝敗・判定には関わらない）
    //   取組中：取組ごとに決めた一人を、ほんの少しだけ追いかける
    //   勝負あり：力士と重なっていたら、力士のいない方へ動きながら「勝負あり」
    // ---------------------------------------------------------------
    GYOJI_FOLLOW = 0.12;     // 追いかける強さ（力士が真ん中からずれた分の何割だけ寄るか）
    GYOJI_FOLLOW_MAX = 60;   // 真ん中から寄る一番遠い所
    GYOJI_HALF = 96;         // 行司の絵の横幅の半分＋少しの余白（重なりの判定用）。「勝負あり」の絵は軍配の腕が絵の端（片側 90）まで伸びている

    /** 取組の始まり：行司を真ん中に戻し、今度の取組で追いかける力士を決める */
    resetGyojiPos() {
        const box = document.getElementById('gyoji-container');
        this.gyojiX = 0;
        this.gyojiHold = false;
        this.gyojiFollowId = Math.random() < 0.5 ? 'p1' : 'p2';
        if (box) { box.style.transition = 'none'; box.style.translate = ''; }
    }

    /** 取組中：追いかける力士の方へ、ほんの少しだけ寄る（ゆっくり近づける）。がっぷり四つの間は、二人から離れる */
    followGyoji(p1, p2) {
        const box = document.getElementById('gyoji-container');
        if (!box || this.gyojiHold || typeof game === 'undefined') return;
        if (!game.state.active || game.state.tachiai) return;
        let target, rate = 0.04;
        if (game.grapple && game.grapple.active && game.grapple.mutual) {
            // がっぷり四つ：二人から離れる（二人が真ん中より右なら左へ、左なら右へ）
            const l = Math.min(p1.x, p2.x), r = Math.max(p1.x, p2.x) + 130, mid = (l + r) / 2;
            const MIN = 170, MAX = 1030, GAP = 40;
            let x = mid >= 600 ? l - this.GYOJI_HALF - GAP : r + this.GYOJI_HALF + GAP;
            if (x < MIN || x > MAX) x = mid >= 600 ? r + this.GYOJI_HALF + GAP : l - this.GYOJI_HALF - GAP;   // 行けなければ反対側へ
            target = Math.max(MIN, Math.min(MAX, x)) - 600;
            rate = 0.1;
        } else {
            const p = this.gyojiFollowId === 'p2' ? p2 : p1;
            target = Math.max(-this.GYOJI_FOLLOW_MAX, Math.min(this.GYOJI_FOLLOW_MAX, (p.x + 65 - 600) * this.GYOJI_FOLLOW));
        }
        this.gyojiX = (this.gyojiX || 0) + (target - (this.gyojiX || 0)) * rate;
        box.style.transition = 'none';
        box.style.translate = `${this.gyojiX.toFixed(1)}px 0`;
    }

    /**
     * 勝負あり：行司が力士と重なっていたら、力士のいない方へ動く。
     *   力士が「中央と右」「右と右」→ 左へ ／「中央と左」「左と左」→ 右へ ／「左と右」→ 真ん中のまま
     *   「中央と中央」→ 勝った力士と反対の方へ
     * 力士の位置は、技の演出で絵が動いている途中でもずれないよう、計算上の位置（x）と体格で見る。
     * 倒れた力士は、倒れた向きへ体が伸びている分も含める。
     */
    clearGyoji(winner, loser) {
        const box = document.getElementById('gyoji-container');
        if (!box || typeof game === 'undefined') return;
        this.gyojiHold = true;
        const span = p => {
            const c = p.x + 65;
            const half = 65 * ((p.getPhysiqueScale && p.getPhysiqueScale().x) || 1);   // 腕の先まで
            if (p.isDefeated && p.fallDir === 'left') return [c - 175, c + half * 0.5];
            if (p.isDefeated && p.fallDir === 'right') return [c - half * 0.5, c + 175];
            return [c - half, c + half];
        };
        const ps = [game.p1, game.p2];
        const spans = ps.map(span);
        const H = this.GYOJI_HALF;
        const cur = 600 + (this.gyojiX || 0);
        const overlaps = x => spans.some(([l, r]) => x + H > l && x - H < r);
        if (!overlaps(cur)) return;
        const zone = p => { const c = p.x + 65; return c < 520 ? 'L' : c > 680 ? 'R' : 'C'; };
        const zs = ps.map(zone);
        // 動ける所：二人の左の外・右の外（土俵の上に収まる所だけ）、二人の間（すき間が足りる時だけ）
        const MIN = 170, MAX = 1030, GAP = 8;
        const sorted = spans.slice().sort((p, q) => p[0] - q[0]);
        const leftX = sorted[0][0] - H - GAP, rightX = Math.max(sorted[0][1], sorted[1][1]) + H + GAP;
        const okLeft = leftX >= MIN, okRight = rightX <= MAX;
        const midL = sorted[0][1] + H + GAP, midR = sorted[1][0] - H - GAP;
        const okMid = midL <= midR;
        let x = null;
        if (zs.includes('R') && !zs.includes('L') && okLeft) x = leftX;            // 中央と右・右と右 → 左へ
        else if (zs.includes('L') && !zs.includes('R') && okRight) x = rightX;     // 中央と左・左と左 → 右へ
        else if (!zs.includes('L') && !zs.includes('R')) {                          // 中央と中央 → 勝った力士と反対へ
            const toRight = winner && (winner.x + 65) < 600;
            if (toRight && okRight) x = rightX; else if (!toRight && okLeft) x = leftX;
        }
        if (x === null) {
            // 左と右（またはルールの方へ行けない時）：二人の間に入れれば間へ。入れなければ、外側の近い方へ
            if (okMid) x = Math.max(midL, Math.min(midR, cur));
            else if (okLeft && okRight) x = Math.abs(leftX - cur) <= Math.abs(rightX - cur) ? leftX : rightX;
            else if (okLeft) x = leftX;
            else if (okRight) x = rightX;
            else x = Math.max(MIN, Math.min(MAX, (leftX - MIN) > (MAX - rightX) ? leftX : rightX));
        }
        x = Math.max(MIN, Math.min(MAX, x));
        this.gyojiX = x - 600;
        box.style.transition = 'translate 0.6s cubic-bezier(0.3, 0.7, 0.4, 1)';
        box.style.translate = `${this.gyojiX.toFixed(1)}px 0`;
    }

    /** とどめのズームを元に戻す */
    resetCameraZoom(instant = false) {
        this.stopSlowmoFx(instant);
        const stage = document.getElementById('stage');
        if (!stage) return;
        if (this.cameraAnim) {
            // 動きの途中で戻す時は、今見えている位置から戻し始める
            try { this.cameraAnim.commitStyles(); } catch (e) {}
            this.cameraAnim.cancel(); this.cameraAnim = null;
        }
        if (!stage.style.scale && !stage.style.translate) return;
        void stage.offsetWidth;
        stage.style.transition = instant ? 'none' : 'scale 0.8s ease-in-out, translate 0.8s ease-in-out';
        stage.style.scale = '';
        stage.style.translate = '';
    }

    /** ぶちかまし：当てられた側が、こまのように素早く回りながら飛ばされ、止まった所で少しふらつく（スタン） */
    //   finisher : とどめの時はふらつかず、止まったらそのまま倒れる
    animateThrustKnockback(victim, fromX, slow = 1, finisher = false) {
        const dx = fromX - victim.x;
        if (!victim.el || Math.abs(dx) < 1) return 0;
        const spinMs = cfg('UI.THRUST_SPIN_MS', 300) * slow;
        const stunMs = finisher ? 0 : cfg('UI.THRUST_STUN_MS', 530) * slow;
        const ms = spinMs + stunMs;
        const turns = cfg('UI.THRUST_SPIN_TURNS', 2);
        const spinEnd = spinMs / ms;
        const STEPS = 16;

        // とどめでない時は回らずに、押されて後ろへ流れながら「おっとっと」とよろけて踏みとどまる
        if (!finisher) {
            const slide = [];
            for (let i = 0; i <= STEPS; i++) {
                const u = i / STEPS;
                slide.push({ transform: `translateX(${dx * Math.pow(1 - u, 2)}px)`, offset: u });
            }
            if (victim.flightAnim) victim.flightAnim.cancel();
            victim.flightAnim = victim.el.animate(slide, { duration: spinMs * 1.6, easing: 'linear' });
            victim.flightKind = 'thrust';
            const anim = victim.flightAnim;
            anim.onfinish = () => { if (victim.flightAnim === anim) victim.flightAnim = null; };
            this.ottoto(victim, dx < 0 ? 1 : -1, spinMs * 1.6, ms);   // 流れる向き（相手から離れる方）へよろける
            return ms;
        }

        // ① 飛ばされる：横移動と回転を一緒に、勢いよく出て止まる
        const frames = [];
        for (let i = 0; i <= STEPS; i++) {
            const u = i / STEPS;
            // だんだん遅くなるが、最後まで少し勢いを残す（止まりきってから次の動きに移ると一瞬止まって見えるため）
            const slide = 0.6 * (1 - Math.pow(1 - u, 2)) + 0.4 * u;
            frames.push({ transform: `translateX(${dx * (1 - slide)}px) rotateY(${360 * turns * slide}deg) rotateZ(0deg)`, offset: u * spinEnd });
        }
        // ② スタン：その場で左右にふらふら揺れて収まる
        const WOBBLE = finisher ? [] : [-7, 6, -4, 2, 0];
        WOBBLE.forEach((deg, i) => {
            const t = spinEnd + (1 - spinEnd) * (i + 1) / WOBBLE.length;
            frames.push({ transform: `translateX(0px) rotateY(${360 * turns}deg) rotateZ(${deg}deg)`, offset: t });
        });

        if (victim.flightAnim) victim.flightAnim.cancel();
        victim.flightAnim = victim.el.animate(frames, { duration: ms, easing: 'linear' });
        victim.flightKind = 'thrust';
        const anim = victim.flightAnim;
        anim.onfinish = () => { if (victim.flightAnim === anim) victim.flightAnim = null; };
        return ms;
    }

    fx(a, b, type) {
        const cx = (a.x + b.x) / 2 + 55;
        const y = 300;
        if (type !== 'parry') {
            const st = document.getElementById('stage');
            st.classList.remove('shake');
            void st.offsetWidth;
            st.classList.add('shake');

            const toast = document.getElementById('bgm-toast');
            if (toast && toast.classList.contains('show')) {
                toast.classList.remove('shake');
                void toast.offsetWidth;
                toast.classList.add('shake');
            }
        }
        for (let i = 0; i < (type === 'super' ? 40 : 15); i++) {
            const p = document.createElement('div'); p.style.position = 'absolute'; p.style.width = (Math.random() * 8 + 2) + 'px'; p.style.height = p.style.width; p.style.borderRadius = '50%';
            p.style.background = type === 'parry' ? '#22d3ee' : (type === 'super' ? '#ff4500' : 'gold');
            p.style.left = cx + 'px'; p.style.top = (y - 50) + 'px';
            p.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${(Math.random() - 0.5) * 300}px, ${(Math.random() - 0.5) * 300}px) scale(0)`, opacity: 0 }], { duration: 600, easing: 'ease-out' }).onfinish = () => p.remove();
            document.getElementById('stage').appendChild(p);
        }
    }

    startGyojiConfusion() {
        this.stopGyojiCalls();
        if (this.els.gyoji) {
            this.els.gyoji.classList.add('gyoji-confused');
        }
    }

    showDamage(target, amount, type = 'normal') {
        if (amount <= 0) return;

        const el = document.createElement('div');
        el.className = `damage-popup ${type}`;

        el.textContent = amount < 1 ? amount.toFixed(1) : Math.floor(amount);

        // 数字は力士の外側（相手の左にいれば左、右にいれば右）に出す。体の幅（見た目の倍率）の分だけ外へ
        const gm = this.game, opp = gm && gm.p1 && gm.p2 ? (target === gm.p1 ? gm.p2 : gm.p1) : null;
        const out = opp ? (target.x <= opp.x ? -1 : 1) : 0;
        const vs = target.visualScale ? Math.abs(target.visualScale().x) : 1;
        const randX = (Math.random() * 16) - 8;
        const randY = (Math.random() * 20) - 10;
        const x = target.x + 65 + out * 62 * vs + randX;
        const y = 200 + randY;
        el.style.left = `${x}px`;
        el.style.translate = "-50% 0";   // x は数字の真ん中
        el.style.top = `${y}px`;
        this.els.stage.appendChild(el);

        const durationFrames = cfg('UI.DMG_DURATION', 60);
        const durationMs = durationFrames * 16.6;

        setTimeout(() => {
                el.style.opacity = '0';
                el.style.transform = 'translateY(-20px)';
                setTimeout(() => el.remove(), 300);
            }, durationMs);
    }

    showBGMToast(trackName) {
        const toast = document.getElementById('bgm-toast');
        const nameSpan = document.getElementById('bgm-name');
        if (!toast || !nameSpan) return;

        nameSpan.textContent = trackName;
        if (this.bgmToastTimer) clearTimeout(this.bgmToastTimer);

        // 1) トランジション無効で右外(translateX(100%))へ瞬時リセット（表示中でも確実に戻す）
        toast.style.transition = 'none';
        toast.classList.remove('show');
        void toast.offsetWidth; // リフローで即反映
        // 2) トランジションをCSS(1.5s)に戻し、次フレームでスライドイン
        toast.style.transition = '';
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                toast.classList.add('show');
            });
        });

        this.bgmToastTimer = setTimeout(() => {
                toast.classList.remove('show'); // 右へスライドアウト
                this.bgmToastTimer = null;
            }, 5000);
    }

    msg(p, txt, miss, parry, reversal) {
        const d = document.createElement('div'); d.className = 'combo-call'; d.textContent = txt;
        if (miss) d.classList.add('miss-call'); if (parry) d.classList.add('parry-call'); if (reversal) d.classList.add('reversal-call');
        p.el.appendChild(d); setTimeout(() => d.remove(), 800);
    }

    startGyojiCalls(activeStateChecker) {
        this.stopGyojiCalls();
        const randInterval = () => {
            const minInt = cfg('UI.GYOJI_INTERVAL_MIN', 800);
            const maxInt = cfg('UI.GYOJI_INTERVAL_MAX', 2500);
            return Math.floor(Math.random() * (maxInt - minInt + 1)) + minInt;
        };
        let lastType = 'nokotta';
        let sideToggle = false;
        const runLoop = () => {
            if (!activeStateChecker()) return;
            let type;
            if (lastType === 'hakkeyoi') { type = 'nokotta'; }
            else { type = Math.random() < 0.5 ? 'hakkeyoi' : 'nokotta'; }
            lastType = type;
            const text = type === 'hakkeyoi' ? 'はっけよい！' : 'のこった！';
            SoundFX.playVoice(type, 0.66);
            this.showGyojiCall(text, sideToggle ? 'right' : 'left');
            if (this.els.gyoji) {
                this.els.gyoji.style.transform = sideToggle ? 'scaleX(-1)' : 'scaleX(1)';
            }
            sideToggle = !sideToggle;
            this.gyojiTimer = setTimeout(runLoop, randInterval());
        };
        this.gyojiTimer = setTimeout(runLoop, randInterval());
    }

    stopGyojiCalls() {
        if (this.gyojiTimer) { clearTimeout(this.gyojiTimer); this.gyojiTimer = null; }
        document.querySelectorAll('.gyoji-shout').forEach(el => el.remove());
        if (this.els.gyoji) {
            this.els.gyoji.style.transform = 'scaleX(1)';
        }
    }

    /** 行司の掛け声の文字：電脳世界（がっぷり四つのミニゲーム）の間は半角カナの電光文字、それ以外はいつもの文字 */
    styleGyojiCall(el, cyber) {
        const text = el.dataset.text || el.textContent;
        el.textContent = !cyber ? text : text === 'はっけよい！' ? 'ﾊｯｹﾖｲ!' : text === 'のこった！' ? 'ﾉｺｯﾀ!' : text;
        el.classList.toggle('gyoji-shout-cyber', cyber);
    }

    showGyojiCall(text, side) {
        if (!this.els.gyoji) return;
        const el = document.createElement('div');
        el.className = `gyoji-shout shout-${side}`;
        el.dataset.text = text;
        const st = document.getElementById('stage');
        this.styleGyojiCall(el, !!(st && st.classList.contains('gp-cyber')));
        this.els.gyoji.parentElement.appendChild(el);
        setTimeout(() => el.remove(), 1200);
    }

    setGyojiImage(type) {
        if (!this.els.gyoji) return;
        if (type === 'hakkeyoi') this.els.gyoji.src = 'assets/img/battle/gyoji_hakkeyoi.png';
        if (type === 'nokotta') this.els.gyoji.src = 'assets/img/battle/gyoji_nokotta.png';
        if (type === 'syoubuari') this.els.gyoji.src = 'assets/img/battle/gyoji_shoubuari.png';
    }

    /**
     * 戦闘画面上部の力士名を設定する。
     * 二つ名がある場合は小さく添える。左右で対称になるよう内側へ置き、
     * 力士名そのものは画面の外端に残るようにする。
     *   side     : 'p1' | 'p2'
     *   charData : Player でも baseStats でも可（未選択時は null）
     *   fallback : 力士が未設定のときに出す文字列
     */
    setHudName(side, charData, fallback = '') {
        const el = (side === 'p1') ? this.els.p1Name : this.els.p2Name;
        if (!el) return;

        if (!charData) { el.textContent = fallback; return; }

        // 呼び出し元によって Player と baseStats のどちらも渡ってくる。
        // 二つ名は baseStats 側にしか無いため、Player なら中身を取り出す。
        const data = charData.baseStats || charData;

        const name = data.name || charData.name || fallback;
        const nick = (data.nickname || '').trim();
        if (!nick) { el.textContent = name; return; }

        el.textContent = '';
        const nameNode = document.createTextNode(name);
        const nickEl = document.createElement('span');
        nickEl.className = 'hud-nickname';
        nickEl.textContent = nick;

        // P2は右揃えのため、二つ名を名前の手前（内側）に置く
        if (side === 'p2') el.append(nickEl, nameNode);
        else el.append(nameNode, nickEl);
    }

    initSelectScreen() {
        if (typeof RIKISHI_DATA === 'undefined' || RIKISHI_DATA.length === 0) {
            setTimeout(() => this.initSelectScreen(), 500);
            return;
        }
        const sel = document.getElementById('match-count-select');
        if (sel) {
            // 取組数を固定している場合は、その値を初期選択にして表示を合わせる
            const fixed = (typeof FIXED_MATCH_COUNT === 'number' && FIXED_MATCH_COUNT > 0)
                ? FIXED_MATCH_COUNT : 2;
            sel.innerHTML = '';
            for (let i = 1; i <= 15; i++) { const o = document.createElement('option'); o.text = i; if (i === fixed) o.selected = true; sel.add(o); }
            MatchCountGauge.init();
            MatchCountGauge.refresh();
        }

        this.renderCharGrid();
        this.updatePreview('p1', null); this.updatePreview('p2', null);
        this.initDraggableIcons();
    }

    /**
     * 力士アイコンのグリッドを描く（一番下の段は新弟子）
     *   target : 描く場所（省略時は力士選択の画面）。身支度の画面も同じものを使う
     *   opts.selected : 身支度で選んでいる力士（1P と同じ印を付ける）
     *   opts.noRandom : ランダムのマスを選べないようにする（身支度）
     */
    renderCharGrid(target = null, opts = {}) {
        const iconGrid = target || document.querySelector('#char-select-screen #icon-grid') || document.getElementById('icon-grid');
        if (!iconGrid) return;
        iconGrid.innerHTML = '';
        const gridSlots = buildCharGridSlots();
        for (let i = 0; i < CHAR_GRID.SIZE; i++) {
            const icon = document.createElement('div');
            const charData = gridSlots[i];
            let classes = ['char-select-icon'];
            if (charData && charData.random) {
                icon.dataset.id = RANDOM_CHAR_ID;
                icon.style.backgroundImage = `url('${RANDOM_CHAR_IMG}')`;
                classes.push('char-random');
                if (opts.noRandom) classes.push('inactive');
            }
            else if (charData) {
                icon.dataset.id = charData.id;
                const bgCss = charBgCss(charData);

                if (bgCss) {
                    // 顔 → 専用背景 → タイプ別背景 の順に重ねる
                    const faceImg = IconFace.path(charData.img);
                    icon.style.backgroundImage = `url('${faceImg}'), ${bgCss}`;
                    icon.style.backgroundPosition = 'center';
                    icon.style.backgroundSize = 'contain, cover';   // 2つ目以降は cover が繰り返し適用される
                    icon.style.backgroundRepeat = 'no-repeat';
                } else {
                    icon.style.backgroundImage = `url('${IconFace.path(charData.img)}')`;
                }

                if (charData.category === "レジェンド") {
                    classes.push('cat-legend');
                    icon.style.backgroundColor = '#ffffff';
                }
                else if (charData.category === "ドリーム") {
                    // 隠し力士の仕組みはやめ、常に表示する（カテゴリはオーラの見た目に使う）
                    classes.push('cat-dream');
                    icon.style.backgroundColor = '#ffffff';
                }
                else if (charData.category === "空きスロット") {
                    classes.push('cat-empty', 'inactive');
                }
                if (charData.custom) classes.push('cat-custom');
                // 公式戦（強さ50以下）で選べない力士の印。公式戦の時だけ薄く表示する（css/online.css）
                if ((parseInt(charData.total, 10) || 0) > 50) classes.push('over-official');
                // 団体戦と同じく、右下にコストを出す
                if (charData.category !== "空きスロット") {
                    // 能力調整を使う時は全員コスト2
                    const adjOn = this.game && this.game.statAdjustOn && this.game.statAdjustOn();
                    icon.innerHTML = costBadgeHtml(adjOn ? 2 : (parseInt(charData['コスト']) || 0), false)
                        + (typeof Dressing !== 'undefined' ? Dressing.iconAccHtml(charData.id) : '');   // 身支度の装飾
                }

            } else {
                classes.push('inactive');
            }
            if (isCustomRowIndex(i)) {
                classes.push('custom-row');
                if (!charData) icon.innerHTML = '';   // 空きマスは文字を出さない
            }
            icon.className = classes.join(' ');
            iconGrid.appendChild(icon);
        }
        // 選び中の力士の印を付け直す
        if (target) {
            iconGrid.querySelectorAll('.char-select-icon').forEach(icon => {
                if (parseInt(icon.dataset.id) === opts.selected) icon.classList.add('p1-active');
            });
            return;
        }
        const chars = (this.game && this.game.state && this.game.state.chars) || {};
        iconGrid.querySelectorAll('.char-select-icon').forEach(icon => {
            const id = parseInt(icon.dataset.id);
            if (chars.p1 === id) icon.classList.add('p1-active');
            if (chars.p2 === id) icon.classList.add('p2-active');
        });
    }

    /** 技能の説明を開く・閉じる（説明の無いカードなら何もしない） */
    toggleSkill(box, open) {
        if (!box || !box.querySelector('.skill-detail')) return false;
        box.classList.toggle('show-skill', open);
        return true;
    }

    /** その場所にあるカード（力士選択のカードと、団体戦の詳細カード）。カードは押しても素通りする作り（pointer-events: none）なので、場所で調べる。el はその場所の一番手前の物 */
    cardAt(el, x, y) {
        return [...document.querySelectorAll('#preview-p1, #preview-p2, #preview-detailview')].find(box => {
            const r = box.getBoundingClientRect(), root = box.closest('.screen, .char-detail-overlay');
            return r.width && this.isHit(x, y, r) && root && root.contains(el);
        }) || null;
    }
    /** その場所がカードの絵の窓の中なら、そのカード。窓は 400×600 のカードの 56,137 から 288×299（css/ui.css の .skill-detail と同じ） */
    cardArtBox(el, x, y) {
        const box = el && !el.closest('button, a, input, select, .switch-wrapper') && this.cardAt(el, x, y);
        if (!box) return null;
        const r = box.getBoundingClientRect(), k = r.width / box.offsetWidth, u = (x - r.left) / k, v = (y - r.top) / k;
        return u >= 56 && u <= 344 && v >= 137 && v <= 436 ? box : null;
    }

    initDraggableIcons() {
        // カードの力士を押すと、技能の説明を出す（虫眼鏡と同じ）。顔をドラッグして置いた時は出さない（押し始めも同じカードの時だけ）
        let downBox = null;
        const artAt = e => this.cardArtBox(e.target, e.clientX, e.clientY);
        document.addEventListener('pointerdown', e => { downBox = artAt(e); }, true);
        document.addEventListener('click', e => { const box = artAt(e); if (box && box === downBox) this.toggleSkill(box); });
        const ghost = document.getElementById('drag-ghost');
        let isDragging = false; let dragId = null; let dragSource = null;

        document.addEventListener('pointerdown', (e) => {
                const icon = e.target.closest('.char-select-icon');
                if (icon) {
                    if (icon.classList.contains('inactive') || icon.classList.contains('secret-hidden') || !icon.hasAttribute('data-id')) return;
                    e.preventDefault(); isDragging = true; dragId = parseInt(icon.dataset.id); dragSource = 'icon';
                    const charData = RIKISHI_DATA.find(d => d.id === dragId);
                    const ghostImg = (dragId === RANDOM_CHAR_ID) ? RANDOM_CHAR_IMG
                                   : charData ? IconFace.path(charData.img) : '';
                    ghost.style.backgroundImage = `url('${ghostImg}')`;
                    ghost.innerHTML = (typeof Dressing !== 'undefined' ? Dressing.iconAccHtml(dragId) : '');   // 身支度の装飾も一緒に
                    ghost.style.display = 'block';
                    this.moveGhost(ghost, e.clientX, e.clientY); return;
                }
                const head = e.target.closest('.preview-char-img .head');
                if (head) {
                    const box = head.closest('.preview-box'); if (!box) return;
                    const pId = box.id === 'preview-p1' ? 'p1' : 'p2';
                    const charId = this.game.state.chars[pId]; if (charId === null) return;
                    e.preventDefault(); isDragging = true; dragId = charId; dragSource = pId;
                    const charData = RIKISHI_DATA.find(d => d.id === charId);
                    ghost.style.backgroundImage = `url('${charData ? IconFace.path(charData.img) : ""}')`;
                    ghost.innerHTML = (typeof Dressing !== 'undefined' ? Dressing.iconAccHtml(charId) : '');   // 身支度の装飾も一緒に
                    ghost.style.display = 'block';
                    head.classList.add('dragging-source'); this.moveGhost(ghost, e.clientX, e.clientY);
                }
            });
        document.addEventListener('pointermove', (e) => {
                if (!isDragging) return;
                e.preventDefault(); this.moveGhost(ghost, e.clientX, e.clientY);
                const p1Box = document.getElementById('preview-p1'); const p2Box = document.getElementById('preview-p2');
                const rect1 = p1Box.getBoundingClientRect(); const rect2 = p2Box.getBoundingClientRect();
                p1Box.classList.remove('drag-hover'); p2Box.classList.remove('drag-hover');
                if (this.isHit(e.clientX, e.clientY, rect1)) p1Box.classList.add('drag-hover');
                else if (this.isHit(e.clientX, e.clientY, rect2)) p2Box.classList.add('drag-hover');
            });
        document.addEventListener('pointerup', (e) => {
                if (!isDragging) return;
                isDragging = false; ghost.style.display = 'none';
                document.querySelectorAll('.preview-char-img .head').forEach(el => el.classList.remove('dragging-source'));
                const p1Box = document.getElementById('preview-p1'); const p2Box = document.getElementById('preview-p2');
                p1Box.classList.remove('drag-hover'); p2Box.classList.remove('drag-hover');
                const rect1 = p1Box.getBoundingClientRect(); const rect2 = p2Box.getBoundingClientRect();
                const hitP1 = this.isHit(e.clientX, e.clientY, rect1); const hitP2 = this.isHit(e.clientX, e.clientY, rect2);
                let hitIconID = null;
                const icons = document.querySelectorAll('.char-select-icon:not(.inactive):not(.secret-hidden)');

                for (let ic of icons) { const r = ic.getBoundingClientRect(); if (this.isHit(e.clientX, e.clientY, r)) { hitIconID = parseInt(ic.dataset.id); break; } }
                // カードの顔を押して同じカードの上で離した（＝ただ押しただけ）、またはもう選んでいる力士を同じカードへ置いた時は何もしない
                //   （選び直しにすると、押すたびに名前の読み上げと登場の動きが出てしまう）
                const chars = this.game.state.chars;
                if ((hitP1 && (dragSource === 'p1' || chars.p1 === dragId)) || (hitP2 && (dragSource === 'p2' || chars.p2 === dragId))) return;
                if (hitP1) {
                    this.game.selectChar('p1', dragId);
                    if (dragSource === 'p2') this.game.selectChar('p2', null);
                }
                else if (hitP2) {
                    this.game.selectChar('p2', dragId);
                    if (dragSource === 'p1') this.game.selectChar('p1', null);
                }
                else if (hitIconID !== null && (dragSource === 'p1' || dragSource === 'p2')) {
                    this.game.selectChar(dragSource, hitIconID);
                }
                else if (dragSource === 'p1' || dragSource === 'p2') {
                    this.game.selectChar(dragSource, null);
                }
            });
    }
    moveGhost(ghost, x, y) { ghost.style.left = x + 'px'; ghost.style.top = y + 'px'; }
    isHit(x, y, rect) { return (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom); }

    /** opts.noDock：登場の動きをしない（キーでカーソルを動かした時の下見。動くのは決めた時だけ） */
    updatePreview(playerId, charId, opts = {}) {
        const container = document.getElementById(`preview-${playerId}`);
        if (!container) return;

        container.classList.remove('cat-legend', 'cat-dream', 'show-skill');

        let isCPU = false;
        let cpuLevel = 3;
        const toggleEl = document.getElementById(`cpu-toggle-${playerId}`);
        const levelEl = document.getElementById(`cpu-level-${playerId}`);
        if (toggleEl) isCPU = toggleEl.checked;
        if (levelEl) cpuLevel = parseInt(levelEl.value);

        const previewChar = (charId !== null && typeof RIKISHI_DATA !== 'undefined')
            ? RIKISHI_DATA.find(d => d.id === charId) : null;
        const imgName = Dressing.bodySrc(bodyImageFile(playerId, isCPU, previewChar), previewChar ? previewChar.id : null, playerId);

        const checked = isCPU ? 'checked' : '';
        const levelStyle = isCPU ? 'display:block;' : 'display:none;';

        const levels = [
            { v: 7, l: "横綱" }, { v: 6, l: "大関" }, { v: 5, l: "関脇" },
            { v: 4, l: "小結" }, { v: 3, l: "前頭" }, { v: 2, l: "十両" }, { v: 1, l: "幕下" }
        ];
        let options = levels.map(L => `<option value="${L.v}" ${L.v === cpuLevel ? 'selected' : ''}>${L.l}</option>`).join('');

        let switchHtml = `
            <div class="cpu-switch-container ${playerId}-switch">
                <div class="switch-wrapper" onclick="if (!event.target.closest('.switch')) this.querySelector('input').click()">
                    <span class="player-label-text">${(typeof Online !== 'undefined' && Online.active && Online.connected && Online.mode === 'friend') ? (playerId === Online.side ? (playerId === 'p1' ? 'Player1' : 'Player2') : 'Friend') : (playerId === 'p1' ? 'Player1' : 'Player2')}</span>
                    <label class="switch">
                        <input type="checkbox" id="cpu-toggle-${playerId}" onchange="game.toggleCPU('${playerId}', this.checked)" ${checked}>
                        <span class="slider round"></span>
                    </label>
                    <span class="cpu-label-text">CPU</span>
                </div>
                <select id="cpu-level-${playerId}" class="custom-select" style="${levelStyle}">
                    ${options}
                </select>
            </div>`;

        const controlText = isCPU ? 'CPU' : playerId.toUpperCase();

        // ランダムを選んだ時は、取組が始まるまで誰になるか分からないようにする
        if (charId === RANDOM_CHAR_ID) {
            const q = '<span>？</span>';
            // チャートは六角形の目盛り線だけ残し、能力値の多角形（紫）は出さない
            const size = 100, center = size / 2, maxR = 40;
            const radarGuideHtml = `
            <div class="radar-chart-container">
                <svg viewBox="0 0 ${size} ${size}" class="radar-svg">
                    <polygon points="${this._getHexPoints(center, maxR)}" class="radar-guide" />
                    ${[0, 1, 2, 3, 4, 5].map(i => {
                        const angle = (Math.PI * 2 / 6) * i - (Math.PI / 2);
                        return `<line x1="${center}" y1="${center}" x2="${center + maxR * Math.cos(angle)}" y2="${center + maxR * Math.sin(angle)}" class="radar-axis" />`;
                    }).join('')}
                    <polygon points="${this._getHexPoints(center, maxR * 0.5)}" class="radar-guide-mid" />
                </svg>
            </div>`;
            container.innerHTML = `${switchHtml}
            <div class="random-card-fill" style="background-image:url('${RANDOM_CHAR_IMG}');"></div>
            <div class="preview-char-img is-selected">
                <img src="assets/img/card/type_unknown.png" class="type-kanji-icon" alt="謎">
            </div>
            <div class="preview-info">
                ${radarGuideHtml}
                <div class="preview-name">ランダム</div>
                <div class="preview-ai-label preview-type-label">タイプ：</div>
                <div class="preview-ai-label">シコウ：</div>
                <div class="preview-badge-type">ランダム</div>
                <div class="preview-badge-ai">ランダム</div>
                <div class="preview-stat-grid">
                    ${`<div class="stat-row"><span></span>${q}</div>`.repeat(6)}
                </div>
                <div class="preview-badge-control">${controlText}</div>
                <div class="dosukoi-power-container">
                    <span class="dosukoi-value">？</span>
                </div>
            </div>`;
            return;
        }

        let charData = null;
        let bgHtml = '';
        let typeIconHtml = '';
        let dockFaceHtml = '';

        if (charId !== null) {
            charData = RIKISHI_DATA.find(d => d.id === charId);
            // 個人戦で能力調整を使う時は、カードにも調整後の能力・強さを出す
            if ((playerId === 'p1' || playerId === 'p2') && this.game && this.game.adjustedChar) charData = this.game.adjustedChar(charData);
            if (charData) {
                if (charData.category === "レジェンド") container.classList.add('cat-legend');
                else if (charData.category === "ドリーム") container.classList.add('cat-dream');

                const type = charData.desc;

                const assets = charTypeAssets(charData);
                const typeImgFile = assets.typeImg;

                typeIconHtml = `<img src="assets/img/${typeImgFile}" class="type-kanji-icon" alt="${type}">`;
                // 専用背景（bs_〇〇.png）があれば上に重なり、無ければタイプ別背景が見える
                const bgCss = charBgCss(charData);
                if (bgCss) bgHtml = `<div class="char-background" style="background-image: ${bgCss.replace(/"/g, '&quot;')};"></div>`;
            }
        } else {
            const syncOffset = (performance.now() % 2000) / 1000;
            dockFaceHtml = `<div class="empty-dock-face" style="animation: dock-blink 2s ease-in-out -${syncOffset}s infinite;"></div>`;
        }

        const selectedClass = (charId !== null) ? 'is-selected' : '';

        let headStyle = 'display:none;';
        let headInner = '';
        if (charId !== null && charData) {
            const src = this.getImagePath(charData.img);
            headStyle = `background-image:url('${src}');`;
            // 身支度（飾り・肌）
            if (typeof Dressing !== 'undefined') headInner = Dressing.headInner(charData.id, src, playerId);
        }

        let bodyAnimStyle = '';
        let bodyImgStyle = '';
        if (charId !== null && charData) {
            bodyAnimStyle = `style="animation-duration: ${speedAnimDuration(charData.speed)}s;"`;
            let scaleX = 1.0; let scaleY = 1.0;
            const wVal = charData.weight || 3;
            const hVal = charData.height || 3;

            // 身長(height)→縦幅、体重(weight)→横幅（config.js の bodyScale。4・5 は大きめ）
            ({ x: scaleX, y: scaleY } = bodyScale(wVal, hVal));

            let headTop = -30;
            if (hVal === 1) headTop = 21;   // 首が詰まりすぎたので上に（マイナス寄りに）逃がす
            if (hVal === 2) headTop = -5;
            if (hVal === 3) headTop = -31;  // 平均身長
            if (hVal === 4) headTop = -55;
            if (hVal === 5) headTop = -75;  // 先ほど良い感じだった高身長の位置
            headTop = Math.round(headTop - bodyHeadLift(hVal, 212));   // 縦に大きく見せた分だけ上げる（カードの体の箱 207×212）

            bodyImgStyle = `style="transform: scale(${scaleX}, ${scaleY}); transform-origin: bottom center;"`;
            headStyle += `top: ${headTop}px;`;
            // 背の低い力士は顔を少しだけ小さく（あごの位置はそのまま）
            if (headSizeMul(hVal) !== 1) headStyle += `transform: translateX(-50%) translateY(-33px) scale(${headSizeMul(hVal)}); transform-origin: center bottom;`;
        }
        const size = 100; const center = size / 2; const maxR = 40;
        let points = [0, 1, 2, 3, 4, 5].map(() => `${center},${center}`).join(' ');

        if (charData) {
            const stats = [charData.power, charData.tech, charData.speed, charData.stamina, charData.spirit, charData.reversal];
            points = stats.map((val, i) => {
                    const angle = (Math.PI * 2 / 6) * i - (Math.PI / 2);
                    const r = (val / 10) * maxR;
                    const x = center + r * Math.cos(angle);
                    const y = center + r * Math.sin(angle);
                    return `${x},${y}`;
                }).join(' ');
        }

        let radarHtml = `
            <div class="radar-chart-container">
                <svg viewBox="0 0 ${size} ${size}" class="radar-svg">
                    <polygon points="${this._getHexPoints(center, maxR)}" class="radar-guide" />
                    ${[0, 1, 2, 3, 4, 5].map(i => {
            const angle = (Math.PI * 2 / 6) * i - (Math.PI / 2);
            return `<line x1="${center}" y1="${center}" x2="${center + maxR * Math.cos(angle)}" y2="${center + maxR * Math.sin(angle)}" class="radar-axis" />`;
        }).join('')}
                    <polygon points="${points}" class="radar-poly" />
                    <polygon points="${this._getHexPoints(center, maxR * 0.5)}" class="radar-guide-mid" />
                </svg>
            </div>`;

        let html = `${switchHtml}
        ${dockFaceHtml}
        <div class="preview-char-img ${selectedClass}">
            ${typeIconHtml}
            ${bgHtml}
            <div class="anim-wrapper">
                <div class="rikishi-body" ${bodyAnimStyle}>
                    <img src="${imgName}" class="body-img" ${bodyImgStyle}>
                    <div class="head" style="${headStyle}">${headInner}</div>
                </div>
            </div>
        </div>`;

        if (charData) {
            const d = charData;
            const colorVal = (v) => {
                if (v >= 8) return `<span class="stat-high">${v}</span>`;
                if (v <= 3) return `<span class="stat-low">${v}</span>`;
                return `<span>${v}</span>`;
            };
            const typeName = d.desc.replace('タイプ', '');
            // 思考はカタカナで出す（中の値は漢字のまま）
            const AI_KANA = { '変則': 'ヘンソク', '力押し': 'チカラオシ', '技狙い': 'ワザネライ', '素直': 'スナオ' };
            const aiName = AI_KANA[d.aiType || '素直'] || d.aiType;

            html += `
            <div class="preview-info">
                ${radarHtml} 
                <div class="preview-name">${d.name}${d.nickname ? `<span class="preview-nickname">${d.nickname}</span>` : ''}</div>
                <div class="preview-badge-type">${typeName}</div>
                <div class="preview-ai-label preview-type-label">タイプ：</div>
                <div class="preview-ai-label">シコウ：</div>
                <div class="preview-badge-ai">${aiName}</div>
                <div class="preview-stat-grid">
                    <div class="stat-row"><span></span>${colorVal(d.power)}</div>
                    <div class="stat-row"><span></span>${colorVal(d.tech)}</div>
                    <div class="stat-row"><span></span>${colorVal(d.speed)}</div>
                    <div class="stat-row"><span></span>${colorVal(d.stamina)}</div>
                    <div class="stat-row"><span></span>${colorVal(d.spirit)}</div>
                    <div class="stat-row"><span></span>${colorVal(d.reversal)}</div>
                </div>
                <div class="preview-badge-control">${controlText}</div>
                <div class="dosukoi-power-container">
                    <span class="dosukoi-value">${d.total || 0}</span>
                </div>
            </div>
            ${this.skillCardHtml(d)}`;
        } else {
            html += `
            <div class="preview-info">
                ${radarHtml}
                <div class="preview-ai-label preview-type-label">タイプ：</div>
                <div class="preview-ai-label">シコウ：</div>
                <div class="preview-badge-control">${controlText}</div>
            </div>`;
        }
        container.innerHTML = html;
        // 登場：タイプごとにポーズを切り替えて入ってくる（js/ui/card_dock.js）
        if (charData && !opts.noDock) CardDock.play(container, bodyImageFile(playerId, isCPU, previewChar), charData, playerId, bodyScale(charData.weight || 3, charData.height || 3));
    }

    /**
     * カードの絵の下に重ねる「技能」の帯と、虫眼鏡で開く説明。
     * 技能が無い力士は「なし」、説明は空欄。
     */
    skillCardHtml(d) {
        const esc = s => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
        const name = (typeof Skills !== 'undefined' && Skills.name(d)) || 'なし';
        // 説明の <br> は改行として出す（それ以外の文字はそのまま）
        const desc = name === 'なし' ? '' : (d.skillDesc && d.skillDesc !== 'なし' ? esc(d.skillDesc).replace(/&lt;br\s*\/?&gt;/gi, '<br>') : '');
        // 技能名の上にカタカナのルビ（スプシの「ルビ」。技能なしの時は出さない）
        const ruby = name === 'なし' ? '' : (d.skillRuby || '');
        // <ruby> は iPhone の Safari でルビの位置が変わるので、ふつうの span で上に置く（css/ui.css の .sk-rb・.sk-rt）
        const nameHtml = ruby ? `「<span class="sk-rb">${esc(name)}<span class="sk-rt">${esc(ruby)}</span></span>」` : `「${esc(name)}」`;
        const lens = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6.5" fill="none" stroke="#fff" stroke-width="2.6"/><line x1="15" y1="15" x2="21" y2="21" stroke="#fff" stroke-width="3" stroke-linecap="round"/></svg>';
        return `
            <div class="skill-bar">
                <span class="skill-label">ギノウ</span>
                <span class="skill-name">${nameHtml}</span>
                <button type="button" class="skill-zoom" aria-label="技能の説明" onclick="event.stopPropagation(); this.closest('.preview-box').classList.toggle('show-skill')">${lens}</button>
            </div>
            <div class="skill-detail" onclick="event.stopPropagation(); this.closest('.preview-box').classList.remove('show-skill')">
                <span class="skill-label">ギノウ</span>
                <div class="skill-detail-name">${nameHtml}</div>
                <div class="skill-detail-desc">${desc}</div>
            </div>`;
    }

    _getHexPoints(center, r) {
        let p = [];
        for (let i = 0; i < 6; i++) {
            const angle = (Math.PI * 2 / 6) * i - (Math.PI / 2);
            p.push(`${center + r * Math.cos(angle)},${center + r * Math.sin(angle)}`);
        }
        return p.join(' ');
    }

    highlightKey(code, isPressed) {
        if (isPressed && this.game && (!this.game.state.active || this.game.state.paused)) {
            return;
        }
        // 左右のキーの図と、説明欄の小さなキーの両方を光らせる
        const keyEls = document.querySelectorAll(`.block-key[data-code="${code}"], .mini-key[data-code="${code}"]`);
        keyEls.forEach(el => {
                if (isPressed) el.classList.add('key-pressed');
                else el.classList.remove('key-pressed');
            });
    }

    // BGMモーダル (無音維持 & フェードイン復帰 対応版)

    openBgmModal() {
        // 友人戦の入った側は、部屋を作った人の画面が映るだけ（自分では開かない）
        if (typeof Online !== 'undefined' && Online.netFriend() && !Online.isHost) return;
        const modal = document.getElementById('bgm-modal');
        if (modal) {
            modal.classList.add('active');

            this.savedBgmFile = (typeof settings !== 'undefined' && settings.current && settings.current.bgmFile) ? settings.current.bgmFile : 'random';
            this.tempSelectedFile = this.savedBgmFile;
            this.tempSelectedName = this.getBgmName(this.tempSelectedFile);

            this.isPreviewing = false;
            this.isMutedForPreview = false; // メインテーマをミュートしたかどうかのフラグ

            if (this.previewAudio) {
                this.previewAudio.pause();
                this.previewAudio = null;
            }

            this.showAlbumView();
            this.updateFixedControls();
        }
    }

    getBgmName(file) {
        if (!file || file === 'random') return 'ランダム (試合ごとにランダム再生)';
        if (typeof BGM_DATA !== 'undefined') {
            const track = BGM_DATA.find(b => b.file === file);
            if (track) return track.name;
        }
        return '未設定';
    }

    closeBgmModal() {
        const modal = document.getElementById('bgm-modal');
        if (modal) modal.classList.remove('active');

        // 音楽プレイヤーを閉じたら、見出しを選曲用に戻す
        if (this.playerMode) {
            this.playerMode = false;
            const h2 = document.querySelector('#bgm-modal .modal-header h2');
            if (h2 && h2.firstChild) h2.firstChild.textContent = 'BGM SELECT ';
        }

        // 視聴中だった場合は視聴音声を止める
        if (this.previewAudio) {
            this.previewAudio.pause();
            this.previewAudio = null;
        }
        this.isPreviewing = false;

        // 視聴のためにメインテーマをミュートしていた場合、フェードインで復帰させる
        if (this.isMutedForPreview && typeof SoundFX !== 'undefined') {
            this.fadeInMainTheme();
            this.isMutedForPreview = false;
        }
    }

    // メインテーマを徐々にフェードインさせる処理
    fadeInMainTheme() {
        // 元の再生時と同じく bgmVolume * BGM_GAIN を上限（ターゲット）にする
        const targetVol = SoundFX.bgmVolume * SoundFX.BGM_GAIN;
        const fadeStep = targetVol / 20; // 20段階で音量を上げる

        const doFade = (audio) => {
            if (!audio || audio.paused) return;
            let currentVol = audio.volume;

            const interval = setInterval(() => {
                    currentVol += fadeStep;
                    if (currentVol >= targetVol) {
                        audio.volume = targetVol;
                        clearInterval(interval);
                    } else {
                        audio.volume = currentVol;
                    }
                }, 50); // 50msごとに音量を上げる (約1秒で元の音量に)
        };

        if (SoundFX.openingAudio) doFade(SoundFX.openingAudio);
        if (SoundFX.charSelectAudio) doFade(SoundFX.charSelectAudio);
        // 遠隔の曲など（上の2つと同じ物でなければ）
        const b = SoundFX.bgmAudio;
        if (b && b !== SoundFX.openingAudio && b !== SoundFX.charSelectAudio) doFade(b);
    }
    showAlbumView() {
        const albumView = document.getElementById('album-view');
        const trackView = document.getElementById('track-view');
        const subtitle = document.getElementById('bgm-modal-subtitle');

        if (!albumView || !trackView) return;

        albumView.style.display = 'block';
        trackView.style.display = 'none';

        if (subtitle) subtitle.textContent = '-ALBUM-';

        this.renderAlbums();
    }

    renderAlbums() {
        const albumContainer = document.getElementById('album-grid');
        if (!albumContainer) return;

        albumContainer.classList.remove('album-grid');

        let activeAlbumId = 'random';
        if (this.tempSelectedFile && this.tempSelectedFile !== 'random' && typeof BGM_DATA !== 'undefined') {
            const track = BGM_DATA.find(b => b.file === this.tempSelectedFile);
            if (track) activeAlbumId = track.albumId;
        }

        // 1. 特別なアルバム（ランダム、曲一覧）ボーダー・見出しなし
        const isRandomSelected = (activeAlbumId === 'random');
        let html = `
            <div class="album-grid">
                <div class="album-item ${isRandomSelected ? 'selected-album' : ''}" onclick="game.ui.selectRandomAlbum()">
                    <img src="assets/img/ui/random.webp" onerror="this.src='assets/img/card/frame_back.png'">
                    <div>ランダム</div>
                </div>
                <div class="album-item" onclick="game.ui.renderTracks('all')">
                    <img src="assets/img/albums/all_songs.png" onerror="this.src='assets/img/card/frame_back.png'">
                    <div>曲一覧</div>
                </div>
            </div>
        `;

        if (typeof ALBUM_DATA !== 'undefined' && ALBUM_DATA.length > 0) {
            const categoriesMap = new Map();

            ALBUM_DATA.forEach(alb => {
                    const catName = alb.category || 'その他';
                    if (!categoriesMap.has(catName)) {
                        categoriesMap.set(catName, { id: alb.categoryId, name: catName, albums: [] });
                    }
                    categoriesMap.get(catName).albums.push(alb);
                });

            const sortedCategories = Array.from(categoriesMap.values()).sort((a, b) => a.id - b.id);

            sortedCategories.forEach(cat => {
                    html += `<div class="album-category-title">${cat.name}</div>`;
                    html += `<div class="album-grid">`;

                    cat.albums.forEach(alb => {
                            const isSelected = (alb.id === activeAlbumId);
                            const highlightClass = isSelected ? 'selected-album' : '';
                            const imgSrc = albumImagePath(alb.img);

                            html += `
                    <div class="album-item ${highlightClass}" onclick="game.ui.renderTracks('${alb.id}')">
                        <img src="${imgSrc}" onerror="this.src='assets/img/card/frame_back.png'">
                        <div>${alb.name}</div>
                    </div>`;
                        });
                    html += `</div>`;
                });
        }

        albumContainer.innerHTML = html;
    }

    selectRandomAlbum() {
        // 音楽プレイヤーでは、すべての曲からおまかせで流す
        if (this.playerMode) {
            // ランダムを選ぶだけ。▶ で、すべての曲からおまかせで流す
            this.playerShuffle = true;
            this.playerList = this.playerTracksOf('all');
            this.tempSelectedFile = 'random';
            this.tempSelectedName = 'ランダム';
            this.renderAlbums();
            this.updateFixedControls();
            return;
        }
        // ランダム選択時は視聴を止めるが、メインテーマの復帰は行わない
        if (this.tempSelectedFile !== 'random' && this.isPreviewing) {
            if (this.previewAudio) {
                this.previewAudio.pause();
                this.previewAudio = null;
            }
            this.isPreviewing = false;
        }

        this.tempSelectedFile = 'random';
        this.tempSelectedName = 'ランダム (試合ごとにランダム再生)';

        this.renderAlbums();
        this.updateFixedControls();
    }

    renderTracks(albumId) {
        this.currentAlbumId = albumId;
        const albumView = document.getElementById('album-view');
        const trackView = document.getElementById('track-view');
        const trackList = document.getElementById('track-list');
        const titleDisplay = document.getElementById('current-album-title');
        const subtitle = document.getElementById('bgm-modal-subtitle');

        if (!albumView || !trackView || !trackList) return;

        albumView.style.display = 'none';
        trackView.style.display = 'block';

        if (subtitle) subtitle.textContent = '-MUSIC-';

        let albumName = "曲一覧";
        if (albumId !== 'all' && typeof ALBUM_DATA !== 'undefined') {
            const target = ALBUM_DATA.find(a => a.id === albumId);
            if (target) albumName = target.name;
        }

        if (titleDisplay) {
            // アルバムタイトルに「」を付ける
            titleDisplay.textContent = `「${albumName}」`;
        }

        let tracks = [];
        if (albumId === 'all') {
            tracks = BGM_DATA || [];
        } else {
            tracks = (BGM_DATA || []).filter(bgm => bgm.albumId === albumId);
        }

        if (tracks.length === 0) {
            trackList.innerHTML = '<li class="track-item">曲がありません</li>';
        } else {
            // 音楽プレイヤー：いま流れている曲の行の右端に「再生中」
            const nowPlaying = (this.playerMode && this.previewAudio && !this.playerPaused) ? this.playingFile : null;
            trackList.innerHTML = tracks.map(bgm => {
                    const isSelected = (this.tempSelectedFile === bgm.file);
                    const playing = nowPlaying === bgm.file;
                    return `
                <li class="track-item ${isSelected ? 'selected' : ''} ${playing ? 'is-now' : ''}" onclick="game.ui.selectTempTrack('${bgm.file}', '${bgm.name}')">
                    <span class="track-name">${bgm.name}</span>${playing ? '<span class="track-now">再生中</span>' : ''}
                </li>
                `;
                }).join('');
        }

        this.updateFixedControls();
    }

    // ---------------------------------------------------------------
    // 音楽プレイヤー（タイトルの「音楽」）
    // 選曲の画面をそのまま使い、曲を押すとすぐ流れる。前・次・一時停止ができ、
    // 曲が終わるとアルバムの次の曲へ進む。「ランダム」はすべての曲からおまかせで流す。
    // ---------------------------------------------------------------
    openMusicPlayer() {
        this.playerMode = true;
        this.playerShuffle = false;
        this.playerList = [];
        this.playerIndex = -1;
        this.openBgmModal();
        this.tempSelectedFile = null;
        this.tempSelectedName = '';
        const h2 = document.querySelector('#bgm-modal .modal-header h2');
        if (h2 && h2.firstChild) h2.firstChild.textContent = 'MUSIC PLAYER ';
        this.renderAlbums();
        this.updateFixedControls();
    }

    /** いま表示している一覧（アルバム／曲一覧）を再生の順番にする */
    playerTracksOf(albumId) {
        const all = (typeof BGM_DATA !== 'undefined') ? BGM_DATA : [];
        return (!albumId || albumId === 'all') ? all : all.filter(b => b.albumId === albumId);
    }

    playerPlayFile(file) {
        if (!this.playerShuffle) this.playerList = this.playerTracksOf(this.currentAlbumId);
        this.playerIndex = this.playerList.findIndex(b => b.file === file);
        const track = this.playerList[this.playerIndex];
        if (!track) return;

        if (this.previewAudio) { this.previewAudio.pause(); this.previewAudio = null; }
        // タイトルの曲は、プレイヤーを閉じるまで消しておく（閉じるとフェードインで戻る）
        if (typeof SoundFX !== 'undefined') {
            if (SoundFX.openingAudio) SoundFX.openingAudio.volume = 0;
            if (SoundFX.charSelectAudio) SoundFX.charSelectAudio.volume = 0;
            this.isMutedForPreview = true;
        }
        // 曲は一度まるごと読み込んでから流す（置き場所によっては途中から流せない＝スライダーが効かないため）
        const audio = new Audio();
        const src = `assets/bgm/${track.file}`;
        fetch(src).then(r => r.blob()).then(b => {
            if (this.previewAudio !== audio) return;
            if (this.playerBlobUrl) URL.revokeObjectURL(this.playerBlobUrl);   // 前の曲の分は片付ける
            this.playerBlobUrl = URL.createObjectURL(b);
            audio.src = this.playerBlobUrl;
            audio.play().catch(e => console.warn(e));
        }).catch(() => { audio.src = src; audio.play().catch(() => {}); });
        audio.volume = (typeof SoundFX !== 'undefined' ? SoundFX.bgmVolume : 1) * (typeof SoundFX !== 'undefined' ? SoundFX.BGM_GAIN : 0.46);
        audio.onended = () => { if (this.previewAudio === audio) this.playerStep(1); };
        // 曲の位置のスライダーと時間の表示を、流れに合わせて動かす
        audio.ontimeupdate = () => { if (this.previewAudio === audio) this.paintPlayerTime(); };
        audio.onloadedmetadata = () => { if (this.previewAudio === audio) this.paintPlayerTime(); };
        this.previewAudio = audio;
        this.playingFile = track.file;   // いま読み込んでいる曲（選んだ曲と違えば ▶ でそちらに替える）
        this.isPreviewing = true;
        this.playerPaused = false;
        this.tempSelectedFile = track.file;
        this.tempSelectedName = track.name;
        if (document.getElementById('track-view')?.style.display === 'block') this.renderTracks(this.currentAlbumId);
        this.updateFixedControls();
    }

    /** 前の曲(-1)・次の曲(+1)。ランダムの時は次も おまかせ */
    playerStep(dir) {
        if (!this.playerList.length) return;
        if (this.playerShuffle) {
            const next = this.playerList[Math.floor(Math.random() * this.playerList.length)];
            this.playerPlayFile(next.file);
            return;
        }
        const i = (this.playerIndex + dir + this.playerList.length) % this.playerList.length;
        this.playerPlayFile(this.playerList[i].file);
    }

    /** 曲の位置のスライダーと「今の時間／曲の長さ」を更新する（スライダーを触っている間は動かさない） */
    paintPlayerTime() {
        const a = this.previewAudio;
        const seek = document.getElementById('player-seek');
        const t = document.getElementById('player-time');
        const d = document.getElementById('player-dur');
        if (!seek || !t || !d) return;
        const fmt = s => (!isFinite(s) || s < 0) ? '0:00' : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
        // 別の曲を選んでいる間は、まだ流れていないので 0 にしておく
        const same = this.tempSelectedFile === this.playingFile;
        const cur = (a && same) ? a.currentTime : 0, dur = (a && same) ? a.duration : 0;
        t.textContent = fmt(cur);
        d.textContent = fmt(dur);
        if (!this.playerSeeking && dur) seek.value = Math.round(cur / dur * 1000);
    }

    playerTogglePause() {
        // 選んだ曲がまだ流れていなければ、その曲を最初から流す
        if (this.tempSelectedFile === 'random') { this.playerStep(1); return; }
        if (this.tempSelectedFile && this.tempSelectedFile !== 'random' && this.tempSelectedFile !== this.playingFile) {
            this.playerPlayFile(this.tempSelectedFile); return;
        }
        const a = this.previewAudio;
        if (!a) return;
        if (a.paused) { a.play().catch(() => {}); this.playerPaused = false; }
        else { a.pause(); this.playerPaused = true; }
        if (document.getElementById('track-view')?.style.display === 'block') this.renderTracks(this.currentAlbumId);
        else this.updateFixedControls();
    }

    selectTempTrack(file, name) {
        // 音楽プレイヤーでは、行を押すと選ぶだけ（流すのは ▶ を押した時）
        if (this.playerMode) {
            this.playerShuffle = false;
            this.tempSelectedFile = file;
            this.tempSelectedName = name;
            this.renderTracks(this.currentAlbumId);
            return;
        }
        // 曲名を押しただけでは、視聴中の曲は止めない（替わるのは「▶ 視聴」を押した時だけ）
        this.tempSelectedFile = file;
        this.tempSelectedName = name;
        this.renderTracks(this.currentAlbumId);
    }

    updateFixedControls() {
        const footer = document.querySelector('#bgm-modal .modal-footer');
        if (!footer) return;

        // 音楽プレイヤーの操作：曲名・再生／停止・曲の位置のスライダー・閉じる
        // （曲は一覧の行を押して選ぶ。前の曲・次の曲のボタンは置かない）
        if (this.playerMode) {
            // 選んでいる曲が流れている時だけ「止める」の印。別の曲を選んだら ▶ でその曲に替わる
            const playing = this.previewAudio && !this.playerPaused && this.tempSelectedFile === this.playingFile;
            const all = (typeof BGM_DATA !== 'undefined') ? BGM_DATA : [];
            const playingTrack = this.previewAudio ? all.find(b => b.file === this.playingFile) : null;
            const now = playingTrack ? `♪ ${playingTrack.name}` : '';
            const dis = this.tempSelectedFile ? '' : 'disabled';
            footer.innerHTML = `
                <div id="bgm-status-text" class="player-title"><span class="player-title-inner">${now}</span></div>
                <div class="player-seek">
                    <button class="btn preview-btn player-play ${playing ? 'is-playing' : ''}" ${dis} onclick="game.ui.playerTogglePause()">${playing ? '❚❚' : '▶'}</button>
                    <span id="player-time" class="player-time">0:00</span>
                    <input id="player-seek" class="player-seek-bar" type="range" min="0" max="1000" value="0" step="1" ${dis}>
                    <span id="player-dur" class="player-time">0:00</span>
                </div>
            `;
            // スライダーを動かすと、その位置から流す
            const seek = document.getElementById('player-seek');
            seek.onpointerdown = () => { this.playerSeeking = true; };
            seek.onpointerup = seek.onchange = () => { this.playerSeeking = false; };
            seek.oninput = () => {
                const a = this.previewAudio;
                if (a && a.duration) a.currentTime = a.duration * seek.value / 1000;
                this.paintPlayerTime();
            };
            this.paintPlayerTime();
            // 曲名が欄に入りきらない時は、電光掲示板のように左へ流して全部見せる
            requestAnimationFrame(() => {
                const box = footer.querySelector('.player-title');
                const inner = footer.querySelector('.player-title-inner');
                if (!box || !inner) return;
                const over = inner.scrollWidth - box.clientWidth;
                if (over > 2) {
                    // 同じ曲名を2つ並べて左へ流し続ける（1つ分進んだら最初に戻るので、つなぎ目が見えない）
                    const text = inner.textContent;
                    inner.innerHTML = `<span class="mq-text">${text}</span><span class="mq-text">${text}</span>`;
                    const one = inner.querySelector('.mq-text').offsetWidth;
                    inner.style.setProperty('--shift', `-${one}px`);
                    inner.style.setProperty('--dur', `${Math.max(5, one / 40)}s`);
                    inner.classList.add('marquee');
                }
            });
            return;
        }

        const isRandom = this.tempSelectedFile === 'random';
        // 選んでいる曲を視聴している時だけ「停止」。別の曲を選んでいる時は「視聴」（押すとその曲に替わる）
        const playingThis = this.isPreviewing && this.previewFile === this.tempSelectedFile;
        const previewText = playingThis ? '■ 停止' : '▶ 視聴';
        const previewClass = playingThis ? 'is-playing' : '';
        const displayName = this.tempSelectedName ? this.tempSelectedName.replace(' (試合ごとにランダム再生)', '') : '未設定';

        // ランダムが選ばれている時は、視聴ボタンのHTML自体を出力しない
        const previewBtnHtml = isRandom ? '' : `<button class="btn preview-btn ${previewClass}" onclick="game.ui.togglePreview()">${previewText}</button>`;

        footer.innerHTML = `
            <div id="bgm-status-text">選択中：${displayName}</div>
            <div class="track-btn-group">
                ${previewBtnHtml}
                <button class="btn confirm-btn" onclick="game.ui.confirmBgm()">決定</button>
            </div>
        `;
    }

    togglePreview() {
        if (this.tempSelectedFile === 'random') return;

        // 視聴中の曲を止める（メインテーマの音量は0のまま）
        const stop = () => {
            if (this.previewAudio) { this.previewAudio.pause(); this.previewAudio = null; }
            this.isPreviewing = false;
            this.previewFile = null;
        };
        if (this.isPreviewing && this.previewFile === this.tempSelectedFile) {
            // ■ 停止：選んでいる曲を視聴している時
            stop();
        } else {
            // ▶ 視聴：別の曲を視聴していれば、選んでいる曲に替える
            if (this.isPreviewing) stop();
            // ▶ 視聴開始処理
            if (typeof SoundFX !== 'undefined') {
                if (SoundFX.openingAudio) SoundFX.openingAudio.volume = 0;
                if (SoundFX.charSelectAudio) SoundFX.charSelectAudio.volume = 0;
                // 遠隔の曲など、ほかに流れている曲も消す（視聴の曲と二重に鳴らないように）
                if (SoundFX.bgmAudio) SoundFX.bgmAudio.volume = 0;
                this.isMutedForPreview = true; // ミュートフラグをONにする

                this.previewFile = this.tempSelectedFile;
                this.previewAudio = new Audio(`assets/bgm/${this.tempSelectedFile}`);
                this.previewAudio.volume = SoundFX.bgmVolume * SoundFX.BGM_GAIN;
                this.previewAudio.loop = true;
                this.previewAudio.play().catch(e => console.warn(e));
            }
            this.isPreviewing = true;
        }
        this.updateFixedControls();
    }
    confirmBgm() {
        if (typeof settings !== 'undefined') {
            settings.current.bgmFile = this.tempSelectedFile;
            settings.save();
        }

        this.savedBgmFile = this.tempSelectedFile;

        if (typeof SoundFX !== 'undefined') {
            SoundFX.selectedBgmFile = this.tempSelectedFile;
        }

        this.showBGMToast(`${this.tempSelectedName.replace(' (試合ごとにランダム再生)', '')} をセットしました`);
        // 遠征：選んだ曲を相手にも知らせる（二人の選んだ曲のどちらかが流れる）
        if (typeof Online !== 'undefined' && Online.connected) Online.sendBgmChoice(true);

        this.closeBgmModal();
        this.renderAlbums();
    }
}
/**
 * 幕（画面の切り替え）。幕を閉じ、閉じきった所で swap を呼び、幕が開ききったら解決する Promise を返す。
 * 幕の動き（css の curtainAnim・1.5秒）に合わせた時間は、ここだけに書く。
 * 幕が開ききってからする事（曲を流す・案内を出す）は .then() に書く
 */
const Curtain = {
    SWAP_MS: 400,     // 幕が閉じきるまで
    OPEN_MS: 1500,    // 幕が開ききるまで
    run(swap) {
        const el = document.getElementById('transition-curtain');
        if (!el) { if (swap) swap(); return Promise.resolve(); }
        // 読み込み直した直後で幕がまだ閉じている時（遠隔の試合の後）は、閉じ直さずにその場で替えて開けるだけ
        // （閉じる→開く→また閉じる…と、何度も幕が動いて見えないように）
        if (document.documentElement.classList.contains('net-resume')) {
            if (swap) swap();
            Curtain.reveal();
            return new Promise(r => setTimeout(r, 900));
        }
        // 前の幕がまだ動いていても、最初から動かし直す
        el.classList.remove('active');
        void el.offsetWidth;
        el.classList.add('active');
        const n = this._n = (this._n || 0) + 1;
        return new Promise(resolve => {
            setTimeout(() => { if (swap) swap(); }, this.SWAP_MS);
            setTimeout(() => { if (n === this._n) el.classList.remove('active'); resolve(); }, this.OPEN_MS);   // 後から動かし直した幕は、前の分では外さない
        });
    }
};
/** 読み込み直す前に幕を閉じる（閉じきったら解決する） */
Curtain.cover = function () {
    const el = document.getElementById('transition-curtain');
    if (!el) return Promise.resolve();
    el.classList.remove('active', 'reveal');
    el.classList.add('cover');
    return new Promise(r => setTimeout(r, 520));
};
/** 読み込み直した後、閉じたままの幕を開ける（index.html の net-resume の印で閉じた状態から始まる） */
Curtain.reveal = function () {
    const el = document.getElementById('transition-curtain');
    if (el) {
        el.classList.add('reveal');
        setTimeout(() => el.classList.remove('reveal'), 1000);
    }
    document.documentElement.classList.remove('net-resume');
};
/**
 * 幕を閉じて読み込み直し、読み込みが終わってからメニュー画面（PRESS START の後）を見せる。
 * 個人戦・遠隔・入門などからタイトルへ戻る時に使う（読み込み中の画面を見せない。js/online/online.js の resumeAfterReload で開ける）
 */
Curtain.reloadToMenu = function () {
    try { sessionStorage.setItem('sumocham-open', 'menu'); } catch (e) {}
    Curtain.cover().then(() => location.reload());
};
/** 幕が動いている間か（閉じ始めてから開ききるまで）。hold：幕を閉じる前の読み込みの間も、true にして受け付けない */
Curtain.moving = function () {
    const el = document.getElementById('transition-curtain');
    return !!Curtain.hold || !!el && (el.classList.contains('active') || el.classList.contains('cover'));
};
// 幕が動いている間は、画面のボタンを受け付けない（連打すると、幕がやり直しになり、画面の切り替えも重なるため）
//   コントローラ・キーの決定も click で届くので、ここで一緒に止まる。取消は MenuNav.handle で止める
window.addEventListener('click', e => {
    if (!Curtain.moving() || !e.target.closest || !e.target.closest('.screen, .app-header')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
}, true);
window.Curtain = Curtain;

/**
 * 相撲形式の取組数：選ぶ箱の代わりに、押すとゲージが出る札。
 * 箱（#match-count-select）は隠して値の置き場として残す（遠隔の同期・取組開始はこれまでどおり箱の値を読み書きする）。
 * 箱の値が書き換えられたら（遠隔で届いた時など）札とゲージも合わせる。
 */
const MatchCountGauge = {
    sel: null, btn: null, pop: null, range: null,

    init() {
        const sel = document.getElementById('match-count-select');
        if (!sel || this.sel === sel) return;
        this.sel = sel;
        sel.classList.add('fmt-count-hidden');
        const btn = this.btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'fmt-count-btn';
        const pop = this.pop = document.createElement('div');
        pop.className = 'fmt-gauge';
        pop.innerHTML = '<div class="fmt-gauge-val"></div>'
            + '<input type="range" class="fmt-gauge-range" min="1" step="1">'
            + '<div class="fmt-gauge-ends"><span>1</span><span></span></div>';
        sel.parentElement.append(btn, pop);
        this.range = pop.querySelector('input');

        btn.addEventListener('click', e => { e.stopPropagation(); this.toggle(); });
        pop.addEventListener('pointerdown', e => e.stopPropagation());
        btn.addEventListener('pointerdown', e => e.stopPropagation());   // 開いている時に札を押したら閉じる（外を押した扱いにしない）
        this.range.addEventListener('input', () => this.set(this.range.value));
        document.addEventListener('pointerdown', () => this.toggle(false));
        sel.addEventListener('change', () => this.refresh());
        // 箱の値をプログラムで書き換えた時も、札を合わせる
        const desc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
        const self = this;
        Object.defineProperty(sel, 'value', {
            configurable: true,
            get() { return desc.get.call(this); },
            set(v) { desc.set.call(this, v); self.refresh(); }
        });
    },

    /** 値を変える（箱に入れて change を出す） */
    set(v) {
        const max = this.sel.options.length || 15;
        const n = Math.max(1, Math.min(max, parseInt(v, 10) || 1));
        if (String(n) === this.sel.value) { this.refresh(); return; }
        this.sel.value = String(n);
        this.sel.dispatchEvent(new Event('input', { bubbles: true }));
        this.sel.dispatchEvent(new Event('change', { bubbles: true }));
    },
    step(d) { if (this.sel) this.set(parseInt(this.sel.value, 10) + d); },

    toggle(open = !this.pop?.classList.contains('open')) {
        if (!this.pop) return;
        this.pop.classList.toggle('open', open);
        this.btn.classList.toggle('open', open);
    },

    refresh() {
        if (!this.sel || !this.btn) return;
        const max = this.sel.options.length || 15;
        const v = parseInt(this.sel.value, 10) || 1;
        this.btn.textContent = v;
        this.pop.querySelector('.fmt-gauge-val').textContent = v;
        this.pop.querySelector('.fmt-gauge-ends span:last-child').textContent = max;
        this.range.max = max;
        this.range.value = v;
        this.range.style.setProperty('--p', ((v - 1) / Math.max(1, max - 1) * 100) + '%');
    }
};
window.MatchCountGauge = MatchCountGauge;

/**
 * 団体戦の相撲形式の選ぶ欄（コスト制限・取り組み形式・力士の重複）：取組数の札と同じ見た目の札にする。
 * 押すと、選べる物が並んだ白い札が下に出る。箱（select）は隠して値の置き場として残す
 * （遠隔の同期・コストの計算はこれまでどおり箱の値を読み書きする。箱の値が変わったら札も合わせる）。
 */
const FmtSelect = {
    IDS: ['team-cost-limit-select', 'team-rule-select', 'team-dup-select'],
    list: [],

    init() {
        this.IDS.forEach(id => {
            const sel = document.getElementById(id);
            if (!sel || sel.dataset.fmtSel) return;
            sel.dataset.fmtSel = '1';
            sel.classList.add('fmt-count-hidden');
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'fmt-count-btn fmt-sel-btn';
            const pop = document.createElement('div');
            pop.className = 'fmt-gauge fmt-sel-list';
            sel.parentElement.append(btn, pop);
            const it = { sel, btn, pop };
            this.list.push(it);
            btn.addEventListener('click', e => { e.stopPropagation(); this.toggle(it); });
            btn.addEventListener('pointerdown', e => e.stopPropagation());
            pop.addEventListener('pointerdown', e => e.stopPropagation());
            pop.addEventListener('click', e => {
                const b = e.target.closest('.fmt-sel-opt');
                if (!b) return;
                this.set(it, b.dataset.v);
                this.toggle(it, false);
            });
            sel.addEventListener('change', () => this.refresh(it));
            const desc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
            const self = this;
            Object.defineProperty(sel, 'value', {
                configurable: true,
                get() { return desc.get.call(this); },
                set(v) { desc.set.call(this, v); self.refresh(it); }
            });
            this.refresh(it);
        });
        if (!this._doc) { this._doc = true; document.addEventListener('pointerdown', () => this.closeAll()); }
    },

    /** 札に出す字（「9   ※推奨」は「9」だけ） */
    label(o) { return o ? o.text.replace(/\s*※.*$/, '').trim() : ''; },

    find(btn) { return this.list.find(it => it.btn === btn); },

    set(it, v) {
        if (String(v) === it.sel.value) { this.refresh(it); return; }
        it.sel.value = String(v);
        it.sel.dispatchEvent(new Event('input', { bubbles: true }));
        it.sel.dispatchEvent(new Event('change', { bubbles: true }));
    },
    /** 左右キー：となりの物へ */
    step(btn, d) {
        const it = this.find(btn);
        if (!it) return;
        const n = it.sel.options.length;
        const i = Math.max(0, Math.min(n - 1, it.sel.selectedIndex + d));
        this.set(it, it.sel.options[i].value);
    },

    toggle(it, open = !it.pop.classList.contains('open')) {
        if (open) { this.closeAll(); if (typeof RuleHelp !== 'undefined') RuleHelp.closeAll(); }
        it.pop.classList.toggle('open', open);
        it.btn.classList.toggle('open', open);
    },
    closeAll() {
        this.list.forEach(it => { it.pop.classList.remove('open'); it.btn.classList.remove('open'); });
        if (typeof StageMenu !== 'undefined') StageMenu.closeAll();
    },

    refresh(it) {
        const opts = [...it.sel.options];
        it.btn.textContent = this.label(opts[it.sel.selectedIndex]);
        it.pop.classList.toggle('many', opts.length > 6);
        it.pop.innerHTML = opts.map(o => `<button type="button" class="fmt-sel-opt${o.selected ? ' on' : ''}" data-v="${o.value}">${this.label(o)}${/※推奨/.test(o.text) ? '<small>推奨</small>' : ''}</button>`).join('');
    }
};
window.FmtSelect = FmtSelect;
document.addEventListener('DOMContentLoaded', () => FmtSelect.init());
if (document.readyState !== 'loading') FmtSelect.init();

/**
 * 相撲形式の「土俵設定」：→ の札を押すと、土俵の決め方（ランダム土俵・文化的土俵で固定）の小さなメニューが札の下に出る。
 * 中のスイッチはこれまでと同じ id なので、遠隔の同期・土俵の決め方（stages.js）はそのまま
 */
const StageMenu = {
    init() {
        document.querySelectorAll('.fmt-stage-btn').forEach(btn => {
            if (btn.dataset.stageMenu) return;
            btn.dataset.stageMenu = '1';
            const menu = btn.parentElement.querySelector('.fmt-stage-menu');
            btn.addEventListener('pointerdown', e => e.stopPropagation());
            menu.addEventListener('pointerdown', e => e.stopPropagation());
            btn.addEventListener('click', e => { e.stopPropagation(); this.toggle(btn); });
        });
        if (!this._doc) { this._doc = true; document.addEventListener('pointerdown', () => this.closeAll()); }
    },
    toggle(btn, open = !btn.classList.contains('open')) {
        const menu = btn.parentElement.querySelector('.fmt-stage-menu');
        if (open) {
            if (typeof FmtSelect !== 'undefined') FmtSelect.closeAll();
            if (typeof MatchCountGauge !== 'undefined') MatchCountGauge.toggle(false);
            if (typeof RuleHelp !== 'undefined') RuleHelp.closeAll();
        }
        btn.classList.toggle('open', open);
        if (menu) menu.classList.toggle('open', open);
    },
    closeAll() {
        document.querySelectorAll('.fmt-stage-btn.open').forEach(b => b.classList.remove('open'));
        document.querySelectorAll('.fmt-stage-menu.open').forEach(m => m.classList.remove('open'));
    }
};
window.StageMenu = StageMenu;
document.addEventListener('DOMContentLoaded', () => StageMenu.init());
if (document.readyState !== 'loading') StageMenu.init();

/**
 * 相撲形式の欄（個人戦・団体戦）：それぞれのルールの名前の横に虫眼鏡を付け、押すとそのルールの説明を出す。
 * 説明はルールの欄の入れ物（select・checkbox）の id ごと。もう一度押すか、ほかの所を押すと閉じる
 */
const RuleHelp = {
    TEXT: {
        'match-count-select': '何番取るかを決めます。勝った数が多い方が優勝です。',
        'deuce-check': '全部取り終えて勝った数が並んだ時に、優勝決定戦を行います。決定戦は2勝の差がつくまで続きます。切ると、並んだ時は引き分けで終わります。',
        'adjust-check': '全員の強さを50、コストを2にそろえます。力士ごとの得意・不得意は残ります。',
        'onehit-check': 'お互いのタイリョクを1にして、初手じゃんけん無しで始めます。',
        'janken-check': '立ち合いで、ぶつかり・掴み・いなしのじゃんけんをします。切ると、じゃんけん無しで始めます（ゲキセン形式の時はいつも無し）。',
        'skill-check': '切ると、力士のギノウが働かなくなります。',
        'stage-menu-btn': '土俵の決め方を変えます。→ を押すと、選べる物が出ます。',
        'random-stage-check': '土俵を選ばずに、ランダムな土俵で戦います。',
        'fixed-stage-check': '土俵を選ばずに、文化的土俵で戦います。ランダム土俵と両方入れた時は、こちらになります。',
        'team-cost-limit-select': '三人のコストの合計の上限です。',
        'team-rule-select': '二本先取：先鋒・中堅・大将が一番ずつ取り、先に2勝した組の勝ちです。<br>勝ち抜き：勝った力士は残りのタイリョクのまま次の相手と戦います。相手の三人を全員倒した組の勝ちです。',
        'team-dup-select': '「あり」にすると、同じ組に同じ力士を入れられます。',
        'team-adjust-check': '全員の強さを50、コストを2にそろえます。力士ごとの得意・不得意は残ります。',
        'team-onehit-check': 'お互いのタイリョクを1にして、初手じゃんけん無しで始めます。',
        'team-janken-check': '立ち合いで、ぶつかり・掴み・いなしのじゃんけんをします。切ると、じゃんけん無しで始めます（ゲキセン形式の時はいつも無し）。',
        'team-skill-check': '切ると、力士のギノウが働かなくなります。',
        'team-stage-menu-btn': '土俵の決め方を変えます。→ を押すと、選べる物が出ます。',
        'team-random-stage-check': '土俵を選ばずに、ランダムな土俵で戦います。',
        'team-fixed-stage-check': '土俵を選ばずに、文化的土俵で戦います。ランダム土俵と両方入れた時は、こちらになります。'
    },
    LENS: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6.2" fill="none" stroke="currentColor" stroke-width="2.6"/><line x1="14.8" y1="14.8" x2="20.5" y2="20.5" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>',

    init() {
        Object.entries(this.TEXT).forEach(([id, text]) => {
            const ctl = document.getElementById(id);
            const row = ctl && ctl.closest('.popover-row');
            const label = row && row.querySelector(':scope > label');
            if (!label || row.querySelector('.rule-help')) return;
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'rule-help';
            btn.setAttribute('aria-label', label.textContent + 'の説明');
            btn.innerHTML = this.LENS;
            const pop = document.createElement('div');
            pop.className = 'rule-help-pop';
            pop.innerHTML = `<div class="rule-help-name">${label.textContent}</div>${text}`;
            label.before(btn);   // 虫眼鏡は行の一番左
            row.append(pop);
            btn.addEventListener('pointerdown', e => e.stopPropagation());
            pop.addEventListener('pointerdown', e => e.stopPropagation());
            btn.addEventListener('click', e => {
                e.stopPropagation();
                const open = !row.classList.contains('help-open');
                this.closeAll();
                // 土俵設定の小さなメニューの中の虫眼鏡なら、そのメニューは閉じない（FmtSelect.closeAll は土俵設定も閉じる）
                const inStageMenu = !!row.closest('.fmt-stage-menu');
                if (typeof FmtSelect !== 'undefined') {
                    if (inStageMenu) (FmtSelect.list || []).forEach(it => { it.pop.classList.remove('open'); it.btn.classList.remove('open'); });
                    else FmtSelect.closeAll();
                }
                if (typeof MatchCountGauge !== 'undefined') MatchCountGauge.toggle(false);
                row.classList.toggle('help-open', open);
            });
            pop.addEventListener('click', () => this.closeAll());
        });
        if (!this._doc) { this._doc = true; document.addEventListener('pointerdown', () => this.closeAll()); }
    },
    closeAll() { document.querySelectorAll('.popover-row.help-open').forEach(r => r.classList.remove('help-open')); }
};
window.RuleHelp = RuleHelp;
document.addEventListener('DOMContentLoaded', () => RuleHelp.init());
if (document.readyState !== 'loading') RuleHelp.init();
