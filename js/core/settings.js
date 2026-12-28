/**
 * キーの名前（画面に出す字）。キーボードの code と、マウスのボタン（Mouse0 など）
 */
const KeyNames = {
    // 割り当ては e.code（キーの場所）で持つので、配列（US・日本語）が違っても同じ場所のキーが効く。
    // 名前だけは配列に合わせる：ブラウザが教えてくれれば（navigator.keyboard.getLayoutMap）その字、無ければ言語で日本語配列か決める
    SPECIAL: {
        ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Space', Enter: 'Enter', NumpadEnter: 'テンキーEnter',
        ShiftLeft: '左Shift', ShiftRight: '右Shift', ControlLeft: '左Ctrl', ControlRight: '右Ctrl', AltLeft: '左Alt', AltRight: '右Alt',
        Tab: 'Tab', Backspace: 'BS', CapsLock: 'Caps', Comma: ',', Period: '.', Slash: '/',
        Mouse0: '左クリック', Mouse1: 'ホイール押し', Mouse2: '右クリック', Mouse3: 'マウス戻る', Mouse4: 'マウス進む'
    },
    // 記号のキー（配列で字が違う）
    US: { Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Backquote: '`', IntlYen: '¥', IntlRo: '\\' },
    JIS: { Minus: '-', Equal: '^', IntlYen: '¥', BracketLeft: '@', BracketRight: '[', Backslash: ']', Semicolon: ';', Quote: ':', Backquote: '半角', IntlRo: '\\' },
    map: null,       // getLayoutMap の結果（使えるブラウザだけ）
    jis: typeof navigator !== 'undefined' && /^ja/i.test(navigator.language || ''),
    /** 配列を調べる（起動時に1回。使えないブラウザでは言語で決めたまま） */
    detect() {
        try {
            if (!navigator.keyboard || !navigator.keyboard.getLayoutMap) return Promise.resolve();
            return navigator.keyboard.getLayoutMap().then(m => {
                this.map = m;
                this.jis = m.get('Quote') === ':' || m.get('BracketLeft') === '@';
            }).catch(() => {});
        } catch (e) { return Promise.resolve(); }
    },
    layoutName() { return this.jis ? '日本語配列' : 'US配列'; },
    label(code) {
        if (!code) return '';
        if (this.SPECIAL[code]) return this.SPECIAL[code];
        const sym = (this.jis ? this.JIS : this.US)[code];
        if (sym) {
            const c = this.map && this.map.get(code);
            return (c && c.length === 1 && code !== 'Backquote') ? c : sym;
        }
        if (code.startsWith('Key')) return code.slice(3);
        if (code.startsWith('Digit')) return code.slice(5);
        if (code.startsWith('Numpad')) return 'テンキー' + code.slice(6).replace('Add', '+').replace('Subtract', '-').replace('Multiply', '*').replace('Divide', '/').replace('Decimal', '.');
        return code;
    },
    isMouse(code) { return /^Mouse\d$/.test(code || ''); }
};
KeyNames.detect();
window.KeyNames = KeyNames;

/**
 * settings.js
 * 環境設定（音量・キーコンフィグ等）の保存・読込・適用を担当するクラス
 */
class SettingsManager {
    constructor() {
        this.defaultSettings = {
            volume: { bgm: 80, se: 100, voice: 100 },
            bgmDefault80: true,
            p2GrabEnter: true,    // 2P の「掴む」のはじめのキーを 右Shift → Enter にした印（前に保存した人も、右Shift のままなら一度だけ Enter に）   // 曲の音量のはじめの値を 80 にした印（前に保存した人も一度だけ 80 にそろえる）
            display: { screenSize: 'responsive' },
            // 操作方法。'kbmouse'=キーボードとマウス / 'keyboard'=キーボードのみ / 'gamepad'=コントローラ
            inputMode: { p1: 'kbmouse', p2: 'kbmouse' },
            // 遠征（オンライン）の入力の遅らせ方。'reaction'=反応優先 / 'smooth'=見た目優先
            netDelay: 'reaction',
            controls: {
                p1: { l: 'KeyA', r: 'KeyD', u: 'KeyW', d: 'KeyS', g: 'KeyE' },
                p2: { l: 'ArrowLeft', r: 'ArrowRight', u: 'ArrowUp', d: 'ArrowDown', g: 'Enter' }
            },
            // 操作方法ごとの割り当て（操作設定の画面 js/ui/keyconfig.js で変える）。1つの操作に1つ。
            //   keyboard … キーボードのみ（キーの code）
            //   kbmouse  … キーボード＋マウス（キーの code か、マウスのボタン Mouse0=左・Mouse1=真ん中・Mouse2=右）
            //   gamepad  … コントローラ（u・d・g にボタンの番号。null は「標準」＝パッドの配置に合わせた今までの割り当て）
            //   取組で使う controls は、その人の操作方法の割り当てから作る（syncControls）
            binds: {
                keyboard: {
                    p1: { l: 'KeyA', r: 'KeyD', u: 'KeyW', d: 'KeyS', g: 'KeyE' },
                    p2: { l: 'ArrowLeft', r: 'ArrowRight', u: 'ArrowUp', d: 'ArrowDown', g: 'Enter' }
                },
                kbmouse: {
                    p1: { l: 'KeyA', r: 'KeyD', u: 'KeyW', d: 'KeyS', g: 'Mouse0' },
                    p2: { l: 'ArrowLeft', r: 'ArrowRight', u: 'ArrowUp', d: 'ArrowDown', g: 'Mouse0' }
                },
                gamepad: { p1: null, p2: null },
                // どのプリセットを選んでいるか（番号。'custom' は「自分で決める」）と、「自分で決める」の割り当て（無ければ null）
                //   上の keyboard・kbmouse・gamepad は、選んでいる物の割り当て（取組はこちらを使う）
                choice: { keyboard: { p1: 0, p2: 0 }, kbmouse: { p1: 0, p2: 0 }, gamepad: { p1: 0, p2: 0 } },
                custom: { keyboard: { p1: null, p2: null }, kbmouse: { p1: null, p2: null }, gamepad: { p1: null, p2: null } }
            }
        };
        this.current = JSON.parse(JSON.stringify(this.defaultSettings));
        this.waitingForKey = null;
        this.saveKey = 'sumo_cham_settings_v2';
        this.load();
        this.backup = null;
    }

    load() {
        const saved = localStorage.getItem(this.saveKey);
        if (saved) {
            try {
                const parsed = JSON.parse(saved);
                this.current = { ...this.defaultSettings, ...parsed,
                    volume: { ...this.defaultSettings.volume, ...parsed.volume },
                    display: { ...this.defaultSettings.display, ...parsed.display },
                    inputMode: { ...this.defaultSettings.inputMode, ...parsed.inputMode },
                    controls: {
                        p1: { ...this.defaultSettings.controls.p1, ...parsed.controls?.p1 },
                        p2: { ...this.defaultSettings.controls.p2, ...parsed.controls?.p2 }
                    }
                };
                // 曲がうるさいとの声を受けて、はじめの値を 100 → 80 に。前の値のままの人も一度だけ 80 にする
                if (!parsed.bgmDefault80) {
                    if (this.current.volume.bgm === 100) this.current.volume.bgm = 80;
                    this.current.bgmDefault80 = true;
                    try { localStorage.setItem(this.saveKey, JSON.stringify(this.current)); } catch (e) {}
                }
                const db = this.defaultSettings.binds, pb = parsed.binds;
                if (pb && pb.keyboard) {
                    this.current.binds = {
                        keyboard: { p1: { ...db.keyboard.p1, ...pb.keyboard.p1 }, p2: { ...db.keyboard.p2, ...pb.keyboard.p2 } },
                        kbmouse: { p1: { ...db.kbmouse.p1, ...(pb.kbmouse || {}).p1 }, p2: { ...db.kbmouse.p2, ...(pb.kbmouse || {}).p2 } },
                        gamepad: { p1: (pb.gamepad || {}).p1 || null, p2: (pb.gamepad || {}).p2 || null },
                        choice: pb.choice || null,    // 無い時は KeyConfig.ensureChoice が、プリセットと見比べて決める
                        custom: pb.custom || JSON.parse(JSON.stringify(db.custom))
                    };
                } else {
                    // 操作設定ができる前に保存した人：キーボードは今までのキー、マウスは今までどおり（左右だけ今までのキー）
                    const c = this.current.controls;
                    this.current.binds = JSON.parse(JSON.stringify(db));
                    this.current.binds.choice = null;
                    ['p1', 'p2'].forEach(p => {
                        Object.assign(this.current.binds.keyboard[p], c[p]);
                        Object.assign(this.current.binds.kbmouse[p], { l: c[p].l, r: c[p].r });
                    });
                }
                if (!parsed.p2GrabEnter) {
                    if (this.current.controls.p2.g === 'ShiftRight') this.current.controls.p2.g = 'Enter';
                    if (this.current.binds.keyboard.p2.g === 'ShiftRight') this.current.binds.keyboard.p2.g = 'Enter';
                    this.current.p2GrabEnter = true;
                    try { localStorage.setItem(this.saveKey, JSON.stringify(this.current)); } catch (e) {}
                }
            } catch(e) { console.error(e); }
        }

        this.syncControls();
        // 読み込んだ音量データを設定画面のスライダーへ反映してから適用する
        this.syncVolumeUI();
        this.apply();
    }

    save() {
        localStorage.setItem(this.saveKey, JSON.stringify(this.current));
        this.showToast("設定を保存しました");
    }

    // 設定をデフォルトへ戻し、反映のためにページをリロードする
    async resetDefaults() {
        const q = "設定を初期化しますか？\n※ページが再読み込みされます";
        if (!(typeof Online !== 'undefined' && Online.ask ? await Online.ask(q, 'はい', 'いいえ') : confirm(q))) return;
        this.current = JSON.parse(JSON.stringify(this.defaultSettings));
        this.save();
        if (window.Curtain && Curtain.reloadToMenu) Curtain.reloadToMenu(); else location.reload();   // 幕を閉じたまま読み込んでメニューへ
    }

    // 現在の設定値を実環境（SoundFXの音量等）へ反映する
    apply() {
        if (typeof SoundFX !== 'undefined') {
            // 3つの音量をそれぞれ 0.0〜1.0 に変換して audio.js に渡す
            SoundFX.bgmVolume = this.current.volume.bgm / 100;
            SoundFX.seVolume = this.current.volume.se / 100;
            SoundFX.voiceVolume = this.current.volume.voice / 100;

            // BGMがすでに鳴っている場合は即座に音量を更新
            if (typeof SoundFX.updateBGMVolume === 'function') {
                SoundFX.updateBGMVolume();
            }
        }
    }

    // 設定モーダルを開く（開いた瞬間の状態をバックアップし、キャンセル時に復元できるようにする）
    openMenu() {
        const s = document.getElementById('settings-modal');
        if(s) {
            this.backup = JSON.parse(JSON.stringify(this.current));
            s.classList.add('active');
            this.updateUI();
        }
    }

    // 設定モーダルを閉じる（保存はしない）
    closeMenu() {
        const s = document.getElementById('settings-modal');
        if(s) s.classList.remove('active');
    }

    // キャンセル：バックアップから元の値を復元して閉じる
    cancelMenu() {
        if (this.backup) {
            this.current = JSON.parse(JSON.stringify(this.backup));
            this.syncControls();
            this.apply();
            this.updateUI();
        }
        this.closeMenu();
    }
    // ---------------------------------------------------------------
    // 操作方法
    // ---------------------------------------------------------------
    /** そのプレイヤーの操作方法を返す */
    inputModeOf(playerId) {
        const mode = (this.current.inputMode || {})[playerId] || 'kbmouse';
        // コントローラが外れている場合はキーボードへ退避する
        if (mode === 'gamepad' && !this.isGamepadAvailable()) return 'keyboard';
        return mode;
    }

    /** 選択画面のカーソルを出すか（マウスで選ぶ場合は不要） */
    usesCursor(playerId) {
        return this.inputModeOf(playerId) !== 'kbmouse';
    }

    /** その人が取組で使う割り当ての組（キーボード＋マウスは、マウスが1つなので先の人だけ。二人ともならP2はキーボードのみの割り当て） */
    bindSetOf(playerId, p1Cpu = false) {
        const m = this.current.inputMode || {};
        const mode = m[playerId] || 'kbmouse';
        if (mode === 'kbmouse' && !(playerId === 'p2' && !p1Cpu && (m.p1 || 'kbmouse') === 'kbmouse')) return 'kbmouse';
        return 'keyboard';
    }

    /** 割り当てから、取組で使うキー（controls）を作る。コントローラの人もキーボードの割り当てを使う（パッドの入力はそのキーとして流す） */
    syncControls(p1Cpu = false) {
        const b = this.current.binds || (this.current.binds = JSON.parse(JSON.stringify(this.defaultSettings.binds)));
        ['p1', 'p2'].forEach(p => { const { l, r, u, d, g } = b[this.bindSetOf(p, p1Cpu)][p]; this.current.controls[p] = { l, r, u, d, g }; });
    }

    /** 画面を動かすキー：マウスのボタンが入っている時は、キーボードのみの割り当て（選出の画面などはキーで選ぶため） */
    menuKeys(playerId) {
        // 団体戦の選出などで使う ←・まん中・→ のキー。今の割り当ての中のキーを使う（使っていないキーを出さない）。
        //   マウスのボタン（キーボード＋マウス）はキーの代わりにならないので、まん中はほかの操作のキー（溜めなど）にする
        const c = this.current.controls[playerId];
        if (!c || !Object.values(c).some(k => KeyNames.isMouse(k))) return c;
        const key = k => k && !KeyNames.isMouse(k);
        const kb = (this.current.binds && this.current.binds.keyboard[playerId]) || {};
        const mid = ['u', 'd', 'g'].map(a => c[a]).find(key) || kb.u;
        return { ...c, l: key(c.l) ? c.l : kb.l, r: key(c.r) ? c.r : kb.r, u: mid };
    }

    isGamepadAvailable() {
        return (typeof GamepadInput !== 'undefined') && GamepadInput.getPads().length > 0;
    }

    setInputMode(playerId, mode) {
        if (!this.current.inputMode) this.current.inputMode = {};
        this.current.inputMode[playerId] = mode;
        this.syncControls();
        this.updateInputModeUI();
        // 選択画面を開いている場合は、カーソルの表示をすぐ切り替える
        if (typeof MenuNav !== 'undefined') MenuNav.refreshCursors();
    }

    /** 選択欄の値を現在設定に合わせ、コントローラ未接続なら選べなくする */
    updateInputModeUI() {
        const available = this.isGamepadAvailable();

        ['p1', 'p2'].forEach(p => {
                const sel = document.getElementById(`setting-input-${p}`);
                if (!sel) return;

                const padOpt = sel.querySelector('option[value="gamepad"]');
                if (padOpt) {
                    padOpt.disabled = !available;
                    padOpt.textContent = available ? 'コントローラ' : 'コントローラ（未接続）';
                }

                const mode = (this.current.inputMode || {})[p] || 'kbmouse';
                sel.value = mode;
            });

        // 設定の「操作」のカード：1P・2P の操作方法と割り当て（js/ui/keyconfig.js）
        const sum = document.getElementById('setting-input-summary');
        if (sum && typeof KeyConfig !== 'undefined') sum.innerHTML = KeyConfig.summaryHtml();
        const note = document.getElementById('input-mode-note');
        if (note) {
            note.textContent = available
                ? `コントローラ ${GamepadInput.getPads().length} 台を認識しています`
                : 'コントローラが認識されていません';
        }
    }

    // 音量スライダー3種（BGM/SE/VOICE）を現在値に同期する共通処理
    syncVolumeUI() {
        const rows = [
            ['setting-bgm', 'setting-bgm-val', 'bgm'],
            ['setting-se', 'setting-se-val', 'se'],
            ['setting-voice', 'setting-voice-val', 'voice']
        ];
        rows.forEach(([sliderId, valId, key]) => {
                const slider = document.getElementById(sliderId);
                const val = document.getElementById(valId);
                if (slider && val) {
                    slider.value = this.current.volume[key];
                    val.textContent = this.current.volume[key];
                }
            });
    }

    updateUI() {
        this.syncVolumeUI();
        const nd = document.getElementById('setting-net-delay');
        if (nd) nd.value = this.current.netDelay || 'reaction';
        this.updateInputModeUI();

        this.updateKeyBtn('p1', 'u'); this.updateKeyBtn('p1', 'd'); this.updateKeyBtn('p1', 'l'); this.updateKeyBtn('p1', 'r');
        this.updateKeyBtn('p2', 'u'); this.updateKeyBtn('p2', 'd'); this.updateKeyBtn('p2', 'l'); this.updateKeyBtn('p2', 'r');
        this.updateKeyBtn('p1', 'g'); this.updateKeyBtn('p2', 'g');

        ['p1','p2'].forEach(p => {
                ['u','d','l','r','g'].forEach(k => {
                        const btn = document.getElementById(`key-${p}-${k}`);
                        if(btn) btn.onclick = () => this.startKeyConfig(p, k, btn);
                    });
            });
    }

    updateKeyBtn(p, k) {
        const btn = document.getElementById(`key-${p}-${k}`);
        if(btn) {
            btn.textContent = KeyNames.label(this.current.controls[p][k]);
            btn.classList.remove('waiting');
        }
    }

    startKeyConfig(p, k, btnElement) {
        if(this.waitingForKey) return;
        this.waitingForKey = { p, k, btn: btnElement };
        btnElement.textContent = "押してください...";
        btnElement.classList.add('waiting');
    }

    handleKeyDown(e) {
        if (!this.waitingForKey) return false;
        if (this.waitingForKey.keyconfig) return true;   // 操作設定の画面（js/ui/keyconfig.js）が受け取る
        e.preventDefault(); e.stopPropagation();
        const { p, k } = this.waitingForKey;
        this.current.controls[p][k] = e.code;
        this.waitingForKey = null;
        this.updateUI();
        return true;
    }

    showToast(msg) {
        const t = document.getElementById('toast');
        if(t) {
            t.textContent = msg; t.classList.add('visible');
            setTimeout(()=>t.classList.remove('visible'), 2000);
        }
    }
    // HTMLの「保存して戻る」ボタン用
    saveAndClose() {
        this.save();
        this.closeMenu();
    }

    // HTMLの「設定を初期化」ボタン用
    confirmReset() {
        this.resetDefaults();
    }
}

const settings = new SettingsManager();
