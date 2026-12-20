/**
 * audio.js
 * BGM・効果音・ボイスの再生と3系統（BGM/SE/VOICE）の音量管理を担当
 */
const SoundFX = {
    openingAudio: null,
    charSelectAudio: null, // キャラ選択用Audio
    ctx: null,
    noiseBuffer: null,
    activeOsc: {},
    activeInashi: {},
    selectedBgmFile: 'random', // 初期値

    // 各音量を 0.0 〜 1.0 で管理（初期値は最大）
    bgmVolume: 1.0,
    BGM_GAIN: 0.46,   // 曲の音量の倍率（設定の100%でこの大きさ。2026-12-19：0.66 → その7割）
    seVolume: 1.0,
    voiceVolume: 1.0,
    bgmAudio: null,
    testAudio: null,

    // 選曲画面用の2曲（オープニング・キャラ選択）を事前読み込みする
    preloadSelectBGMs() {
        if (!this.openingAudio) {
            this.openingAudio = new Audio('assets/bgm/opening.mp3');
            this.openingAudio.preload = 'auto';
            this.openingAudio.loop = true;
            this.openingAudio.load();
        }
        if (!this.charSelectAudio) {
            this.charSelectAudio = new Audio('assets/bgm/charaselect.mp3');
            this.charSelectAudio.preload = 'auto';
            this.charSelectAudio.loop = true;
            this.charSelectAudio.load();
        }
    },

    // 遠隔の中など、選ぶ画面でも流し続ける決まった曲（null なら、ふだんどおり選ぶ画面の曲）
    //   ふだんはメニューの曲。個人戦・団体戦の選ぶ画面もしばらくはメニューと同じ曲のまま（2026-12-20）。遠隔の中では遠隔の曲（js/online/online.js）
    menuTrack: 'opening.mp3',
    MENU_BGM: 'opening.mp3',   // メニュー（PRESS START の後）の曲

    /**
     * メニューの曲を流す（PRESS START を押した時・メニューへ戻った時。index.html の TitleMenu）。
     * 流れていればそのまま。読み込み直してメニューへ戻った時は、前に流れていた所から続ける。
     * ブラウザが勝手に鳴らすのを止めた時は、次にどこかを押した時に流す
     */
    playMenuBgm() {
        this.menuTrack = this.MENU_BGM;
        if (this.playingMenuTrack() && !this.bgmAudio.paused) return;
        this.stopBGM();
        const a = new Audio('assets/bgm/' + this.MENU_BGM);
        a.loop = true; a.dataset.file = this.MENU_BGM;
        // 読み込み直しで止まっていた間も流れていたことにして、その分だけ先から（曲の長さが分かってから合わせる）
        try {
            const s = JSON.parse(sessionStorage.getItem('menuBgmAt') || 'null');
            if (s && s.t > 0) {
                const seek = () => {
                    const d = a.duration;
                    const t = s.t + Math.max(0, Math.min(30, (Date.now() - s.at) / 1000));
                    a.currentTime = Number.isFinite(d) && d > 0 ? t % d : t;
                };
                if (a.readyState >= 1) seek(); else a.addEventListener('loadedmetadata', seek, { once: true });
            }
        } catch (e) {}
        // 流れている所を1秒ごとに覚えておく（メニューへ戻る時は読み込み直すので、その後に続きから流すため）
        let saved = 0;
        a.addEventListener('timeupdate', () => {
            const now = Date.now();
            if (now - saved < 1000 || this.bgmAudio !== a) return;
            saved = now;
            try { sessionStorage.setItem('menuBgmAt', JSON.stringify({ t: a.currentTime, at: now })); } catch (e) {}
        });
        this.bgmAudio = a;
        this.updateBGMVolume();
        a.play().catch(() => {
            const retry = () => {
                window.removeEventListener('pointerdown', retry, true); window.removeEventListener('keydown', retry, true);
                if (this.bgmAudio === a && a.paused) a.play().catch(() => {});
            };
            window.addEventListener('pointerdown', retry, true); window.addEventListener('keydown', retry, true);
        });
    },
    /** メニューの曲が流れていたら止める（PRESS START の画面へ戻った時） */
    stopMenuBgm() {
        try { sessionStorage.removeItem('menuBgmAt'); } catch (e) {}
        if (this.playingMenuTrack()) this.stopBGM();
    },

    /** 今その決まった曲が流れているか */
    playingMenuTrack() {
        return !!(this.menuTrack && this.bgmAudio && this.bgmAudio.dataset && this.bgmAudio.dataset.file === this.menuTrack);
    },

    // 選曲BGMを停止しつつ、ブラウザの自動再生制限を解除（無音で一瞬再生→即停止）する前処理。
    // 個人戦(goToCharSelect)・団体戦(goToTeamSelect)から共通利用。

    unlockSelectBGM() {
        // 決まった曲がある時は、それ以外（取組の曲など）だけ止める
        if (this.menuTrack) { if (!this.playingMenuTrack()) this.stopBGM(); return; }
        this.stopBGM();
        this.currentRandomBgm = null;
        this.preloadSelectBGMs();
        const unlock = (audioObj) => {
            if (!audioObj) return;
            // ミュートせずに再生すると、止めるまでの一瞬だけ曲の頭が鳴ってしまう
            audioObj.muted = true;
            const playPromise = audioObj.play();
            if (playPromise !== undefined) {
                playPromise.then(() => {
                    // 既に本番のBGMとして鳴らし始めていたら止めない
                    if (this.bgmAudio === audioObj) return;
                    audioObj.pause();
                    audioObj.currentTime = 0;
                    audioObj.muted = false;
                }).catch(() => { audioObj.muted = false; });
            } else {
                audioObj.pause();
                audioObj.muted = false;
            }
        };
        unlock(this.openingAudio);
        unlock(this.charSelectAudio);
    },

    // 試合用BGMの再生（設定・選択・ランダム抽選の優先順で曲を決める）
    playRandomBGM() {
        // フリーズ防止：既に再生中なら何もしない
        if (this.bgmAudio && !this.bgmAudio.paused) {
            return;
        }

        this.stopBGM();

        let targetFile = 'random';

        // config.js で取組中のBGMを1曲に固定している場合は、選曲より優先する
        if (typeof FIXED_BATTLE_BGM !== 'undefined' && FIXED_BATTLE_BGM) {
            targetFile = FIXED_BATTLE_BGM;
        }
        // 遠征：二人の選んだ曲から、部屋を作った側が決めた曲（二人とも同じ曲になる）
        else if (this.onlineBgmFile && typeof Online !== 'undefined' && Online.active) {
            targetFile = this.onlineBgmFile;
        }
        // 優先順位1: セーブデータ (settings)
        else if (typeof settings !== 'undefined' && settings.current && settings.current.bgmFile) {
            targetFile = settings.current.bgmFile;
        }
        // 優先順位2: 一時的な選択 (selectedBgmFile)
        else if (this.selectedBgmFile && this.selectedBgmFile !== 'random') {
            targetFile = this.selectedBgmFile;
        }

        // 「random」または未設定なら、リストから抽選
        if (!targetFile || targetFile === 'random') {
            if (typeof BGM_DATA !== 'undefined' && BGM_DATA.length > 0) {
                // opening.mp3 を除外してランダムに選ぶ
                const battleBgms = BGM_DATA.filter(b => b.file !== 'opening.mp3');
                if (battleBgms.length > 0) {
                    const r = battleBgms[Math.floor(Math.random() * battleBgms.length)];
                    targetFile = r.file;
                }
            }
        }

        // ファイル名がなければ終了
        if (!targetFile) return;

        // 再生実行
        this.bgmAudio = new Audio(`assets/bgm/${targetFile}`);
        this.bgmAudio.volume = this.bgmVolume * this.BGM_GAIN;
        this.bgmAudio.loop = true;
        this.bgmAudio.play().catch(e => console.warn("BGM Play Error:", e));

        // 画面に曲名を表示 (トースト)
        if (typeof BGM_DATA !== 'undefined') {
            const track = BGM_DATA.find(b => b.file === targetFile);
            if (track) {
                this.currentTrackName = track.name;
                // game.ui がある場合
                if (typeof game !== 'undefined' && game.ui && game.ui.showBGMToast) {
                    game.ui.showBGMToast(track.name);
                }
                // グローバル ui がある場合
                else if (typeof ui !== 'undefined' && ui.showBgmToast) {
                    ui.showBgmToast(track.name);
                }
            }
        }
    },

    // タイトルでボタンを押した時のボイス。満員御礼は少し出にくくする（どすこい40%・ごっちゃん40%・満員御礼20%）
    pickTitleVoice() {
        const voices = [ { id: 'dosukoi', weight: 40 }, { id: 'gottyan', weight: 40 }, { id: 'maninonrei', weight: 20 } ];
        let pick = Math.random() * voices.reduce((sum, v) => sum + v.weight, 0);
        for (const v of voices) {
            if ((pick -= v.weight) < 0) return v.id;
        }
        return voices[0].id;
    },

    // 選曲画面BGMのランダム再生（オープニング曲かキャラ選択曲を50%で選ぶ）
    playRandomSelectBGM() {
        if (this.menuTrack) { this.playLoopBGM(this.menuTrack); return; }   // 決まった曲のまま
        this.stopBGM();
        this.preloadSelectBGMs();

        const isOpening = Math.random() < 0.5;
        this.bgmAudio = isOpening ? this.openingAudio : this.charSelectAudio;

        this.bgmAudio.currentTime = 0;
        this.bgmAudio.muted = false;   // 自動再生制限の解除で付けたミュートが残らないようにする
        this.updateBGMVolume();
        this.bgmAudio.play().catch(e => console.warn("選曲BGM再生エラー:", e));
    },

    /** 決まった1曲をくり返し流す（遠征の画面など）。同じ曲が流れていれば何もしない */
    playLoopBGM(file) {
        if (this.bgmAudio && !this.bgmAudio.paused && this.bgmAudio.dataset && this.bgmAudio.dataset.file === file) return;
        this.stopBGM();
        const a = new Audio(`assets/bgm/${file}`);
        a.dataset.file = file;
        a.loop = true;
        this.bgmAudio = a;
        this.updateBGMVolume();
        a.play().catch(e => console.warn('BGM再生エラー:', e));
    },

    /** 団体戦の編成画面の曲（決まった曲があればそちら） */
    playTeamSelectBGM() {
        if (this.menuTrack) { this.playLoopBGM(this.menuTrack); return; }
        if (!this.charSelectAudio) return;
        this.stopBGM();
        this.bgmAudio = this.charSelectAudio;
        this.bgmAudio.currentTime = 0;
        this.bgmAudio.muted = false;
        this.updateBGMVolume();
        this.bgmAudio.play().catch(e => console.warn('BGM再生エラー:', e));
    },

    updateBGMVolume() {
        if (this.bgmAudio) {
            this.bgmAudio.volume = this.bgmVolume * this.BGM_GAIN;
        }
    },

    stopBGM() {
        if (this.bgmAudio) {
            this.bgmAudio.pause();
            this.bgmAudio.currentTime = 0;
            this.bgmAudio = null;
        }
    },

    init() {
        if(!this.ctx) {
            this.ctx = new (window.AudioContext||window.webkitAudioContext)();
            this.createNoise();
            this.loadHitSound();
        }
        if(this.ctx.state==='suspended') this.ctx.resume();
    },

    createNoise() {
        if(!this.ctx) return;
        const b = this.ctx.createBuffer(1, this.ctx.sampleRate*2, this.ctx.sampleRate);
        const d = b.getChannelData(0);
        for(let i=0;i<d.length;i++) d[i]=Math.random()*2-1;
        this.noiseBuffer = b;
    },

    // ボイス再生（前の音が鳴っていれば止めて重ならないように管理する）
    playVoice(name, volume = 1.0) {
        // 新弟子：よみがなを UTAU 音源の声で読み上げる（'yomi:ひのくに'）
        if (typeof name === 'string' && name.startsWith('yomi:') && typeof YomiVoice !== 'undefined') {
            const d = YomiVoice.decode(name.slice(5));
            return YomiVoice.speak(d.yomi, this.voiceVolume * volume, d.accent);
        }
        return new Promise((resolve) => {
                if(!name) { resolve(); return; }

                // 重要：前のテスト音が鳴っていたら、即座に止める
                if (this.testAudio) {
                    this.testAudio.pause();
                    this.testAudio = null;
                }

                let src = name;
                if (!src.includes('/')) src = 'assets/se/' + src;
                if (!src.toLowerCase().endsWith('.mp3')) src = src + '.mp3';

                try {
                    const audio = new Audio(src);
                    this.testAudio = audio; // 今回の音を記録
                    // とどめの演出中は、行司の声などもゆっくりにする（声の高さは変えない）
                    if (this.voiceSlowRate && this.voiceSlowRate !== 1) {
                        audio.preservesPitch = true;
                        audio.playbackRate = this.voiceSlowRate;
                    }
                    audio.volume = Math.max(0, Math.min(1, volume * this.voiceVolume));
                    audio.onended = () => { this.testAudio = null; resolve(); };
                    audio.onerror = () => { resolve(); };
                    audio.play().catch(e => { resolve(); });
                } catch(e) { resolve(); }
            });
    },

    /**
     * 掛け声（必殺技の「どすこい」など）を、ほかのボイスと別に最後まで鳴らす。
     * playVoice は新しいボイスで前のボイスを止めるため、取組中に行司の「のこった」が
     * 鳴ると掛け声が途中で切れてしまう。こちらは止めず、止められもしない。
     */
    playShout(name, volume = 1.0) {
        if (!name) return;
        let src = name;
        if (!src.includes('/')) src = 'assets/se/' + src;
        if (!src.toLowerCase().endsWith('.mp3')) src = src + '.mp3';
        try {
            const audio = new Audio(src);
            audio.volume = Math.max(0, Math.min(1, volume * this.voiceVolume));
            audio.play().catch(() => {});
        } catch (e) {}
    },

    /**
     * とどめの演出用：ボイスをゆっくり（低く）再生し、エコーをかける。
     *   rate : 再生速度（0.6 なら6割の速さ。声の高さは変えない）
     * Web Audio を使えない環境では、ゆっくり再生だけ行う。
     */
    async playVoiceDramatic(name, rate = 0.6) {
        if (!name) return;
        let src = name;
        if (!src.includes('/')) src = 'assets/se/' + src;
        if (!src.toLowerCase().endsWith('.mp3')) src = src + '.mp3';

        if (!this.ctx) { try { this.init(); } catch (e) {} }

        // 声の高さを保ったまま、速さだけ遅くする（ブラウザの再生機能を使う）
        const audio = new Audio(src);
        audio.preservesPitch = true;
        audio.playbackRate = rate;

        try {
            if (!this.ctx) throw new Error('no audio context');
            if (this.ctx.state === 'suspended') this.ctx.resume();
            const ctx = this.ctx;
            // 声の長さ（やまびこの間隔に使う）
            if (!(audio.duration > 0)) {
                await new Promise((res) => { audio.onloadedmetadata = res; audio.onerror = res; setTimeout(res, 1500); });
            }
            const source = ctx.createMediaElementSource(audio);

            const vol = Math.max(0, Math.min(1, this.voiceVolume));
            const dry = ctx.createGain(); dry.gain.value = vol;
            // やまびこ：声を言い終わってから、同じ声が遠くからだんだん小さく返ってくる。
            // 返ってくる間隔は声の長さ＋少しの間。返るたびに小さく、少しこもった音にする
            const voiceSec = (audio.duration > 0 ? audio.duration : 1) / rate;
            const gap = Math.min(4.5, voiceSec + 0.12);
            const delay = ctx.createDelay(5.0); delay.delayTime.value = gap;
            const feedback = ctx.createGain(); feedback.gain.value = 0.5;     // 2回目は半分の大きさで返る
            const muffle = ctx.createBiquadFilter(); muffle.type = 'lowpass'; muffle.frequency.value = 2200;
            const wet = ctx.createGain(); wet.gain.value = vol * 0.35;

            // スローモーションらしさ：高い音を少し丸め、低い音を太くして、広い場所で鳴るような長い響きを足す
            const low = ctx.createBiquadFilter(); low.type = 'lowshelf'; low.frequency.value = 220; low.gain.value = 6;
            const soft = ctx.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = 3400;
            const reverb = ctx.createConvolver(); reverb.buffer = this.slowmoImpulse(ctx, 2.6);
            const revGain = ctx.createGain(); revGain.gain.value = vol * 0.6;

            source.connect(low); low.connect(soft);
            soft.connect(dry); dry.connect(ctx.destination);
            soft.connect(reverb); reverb.connect(revGain); revGain.connect(ctx.destination);
            soft.connect(delay); delay.connect(muffle); muffle.connect(feedback); feedback.connect(delay);
            muffle.connect(wet); wet.connect(ctx.destination);
            audio.play().catch(() => {});
            // やまびこは2回。2回目が返り終わったら、3回目が鳴る前に繰り返しの経路を消す
            audio.onended = () => {
                const endAt = ctx.currentTime + gap * 2;
                wet.gain.setValueAtTime(wet.gain.value, endAt - 0.15);
                wet.gain.linearRampToValueAtTime(0, endAt);
            };
            setTimeout(() => {
                try {
                    source.disconnect(); low.disconnect(); soft.disconnect(); reverb.disconnect(); revGain.disconnect();
                    feedback.disconnect(); muffle.disconnect(); delay.disconnect(); wet.disconnect(); dry.disconnect();
                } catch (e) {}
            }, (voiceSec + gap * 2 + 2.6) * 1000 + 400);
        } catch (e) {
            audio.volume = Math.max(0, Math.min(1, this.voiceVolume));
            audio.play().catch(() => {});
        }
    },

    /** 長い響き（広いホールのような残響）の元になる音。左右で少しずらした、だんだん消える雑音 */
    slowmoImpulse(ctx, sec) {
        const key = 'imp' + sec;
        if (this._impulses && this._impulses[key]) return this._impulses[key];
        const len = Math.floor(ctx.sampleRate * sec);
        const buf = ctx.createBuffer(2, len, ctx.sampleRate);
        for (let ch = 0; ch < 2; ch++) {
            const d = buf.getChannelData(ch);
            for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.5);
        }
        (this._impulses = this._impulses || {})[key] = buf;
        return buf;
    },

    // ---------------------------------------------------------------
    // とどめの演出：曲と行司の声を、とどめの間だけゆっくりにする
    // ---------------------------------------------------------------

    /**
     * とどめの演出を始める。曲と行司の声を、音の高さはそのままで遅くする。
     *   rate : 速さ（0.7 なら7割）
     */
    startFinisherAudio(rate = 0.7, bgmRatio = 0.3) {
        this.voiceSlowRate = rate;
        const bgm = this.bgmAudio;
        if (!bgm) return;
        bgm.preservesPitch = true;
        bgm.playbackRate = rate;
        // 曲の音量も下げて、とどめの声を目立たせる（0.3秒かけて下げる）
        this.fadeBgmTo(this.bgmVolume * this.BGM_GAIN * bgmRatio, 300);
    },

    /** 曲の音量を ms かけて target へ動かす */
    fadeBgmTo(target, ms) {
        const bgm = this.bgmAudio;
        if (this._bgmFade) { clearInterval(this._bgmFade); this._bgmFade = null; }
        if (!bgm) return;
        target = Math.max(0, Math.min(1, target));
        const from = bgm.volume, t0 = performance.now();
        this._bgmFade = setInterval(() => {
            const u = Math.min(1, (performance.now() - t0) / ms);
            try { bgm.volume = from + (target - from) * u; } catch (e) {}
            if (u >= 1) { clearInterval(this._bgmFade); this._bgmFade = null; }
        }, 30);
    },

    /** とどめの演出を終え、曲と声を元の速さに戻す */
    endFinisherAudio() {
        const wasSlow = this.voiceSlowRate !== undefined && this.voiceSlowRate !== 1;
        this.voiceSlowRate = 1;
        if (this.bgmAudio) {
            this.bgmAudio.playbackRate = 1;
            if (wasSlow || this._bgmFade) this.fadeBgmTo(this.bgmVolume * this.BGM_GAIN, 600);   // 音量を元に戻す
        }
    },

    // 再生中のボイス（四股名・開始コール・紹介ボイス等）を止める
    stopVoices() {
        if (this.testAudio) {
            try { this.testAudio.pause(); } catch (e) {}
            this.testAudio = null;
        }
        if (this._hyoshigi) {
            try { this._hyoshigi.pause(); } catch (e) {}
            this._hyoshigi = null;
        }
    },

    playTone(type) {
        // 初戦の選出などまだ ctx 未生成のことがあるため、ここで生成する（キー入力＝ユーザー操作中なので可）
        if(!this.ctx){ try { this.init(); } catch(e) {} }
        if(!this.ctx)return;
        // 稀に AudioContext が suspended のままになり無音化するため、鳴らす直前に再開する
        if(this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') this.ctx.resume();
        const t=this.ctx.currentTime;
        const o=this.ctx.createOscillator();
        const g=this.ctx.createGain();
        // seVolume を参照するように変更
        const vol = (type==='parry' ? 0.4 : 0.3) * this.seVolume;
        let isValid = true;
        if(type==='parry'){
            o.frequency.setValueAtTime(1200,t); o.frequency.exponentialRampToValueAtTime(2000,t+0.1);
            g.gain.setValueAtTime(vol, t);
            g.gain.linearRampToValueAtTime(0.01,t+0.4);
        } else if(type==='reversal'){
            o.type='triangle'; o.frequency.setValueAtTime(400,t); o.frequency.linearRampToValueAtTime(800,t+0.5);
            g.gain.setValueAtTime(vol, t);
            g.gain.linearRampToValueAtTime(0.01,t+0.3);
        } else if(type==='beep') {
            // デジタルの「ピッ」（がっぷり四つのミニゲームで押した時）
            o.type='square'; o.frequency.setValueAtTime(1760,t);
            g.gain.setValueAtTime(vol*0.5, t); g.gain.setValueAtTime(0.0001, t+0.05);
        } else if(type==='signal') {
            // ハンノウの合図「ピピッ」
            o.type='square'; o.frequency.setValueAtTime(2093,t); o.frequency.setValueAtTime(2637,t+0.08);
            g.gain.setValueAtTime(vol*0.6, t); g.gain.setValueAtTime(0.0001, t+0.18);
        } else if(type==='buzz') {
            // お手つきの「ブッ」
            o.type='square'; o.frequency.setValueAtTime(110,t);
            g.gain.setValueAtTime(vol*0.6, t); g.gain.setValueAtTime(0.0001, t+0.3);
        } else if(type==='miss') {
            o.type='sawtooth'; o.frequency.setValueAtTime(200,t); o.frequency.linearRampToValueAtTime(50,t+0.3);
            g.gain.setValueAtTime(vol, t);
            g.gain.linearRampToValueAtTime(0.01,t+0.3);
        } else { isValid = false; }
        if(isValid) {
            o.connect(g); g.connect(this.ctx.destination);
            o.start(t); o.stop(t+0.5);
        }
    },

    /** クイズの出題のような「デデン！」（がっぷり四つの目押しの％を見せる時。assets/se/quiz_reveal.mp3。効果音の音量） */
    playReveal() {
        try {
            const audio = new Audio('assets/se/quiz_reveal.mp3');
            audio.volume = Math.max(0, Math.min(1, this.seVolume));
            audio.play().catch(() => {});
        } catch (e) {}
    },

    /** 雑音を1つ鳴らす（フィルタの種類・高さ・Q、音量、長さ）。立ち上がりは鋭く */
    _noiseHit(type, freq, q, v, len, t0 = 0) {
        const t=this.ctx.currentTime+t0;
        const src=this.ctx.createBufferSource();
        src.buffer=this.noiseBuffer;
        const f=this.ctx.createBiquadFilter();
        f.type=type; f.frequency.value=freq; f.Q.value=q;
        const g=this.ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(v, t+0.001);
        g.gain.exponentialRampToValueAtTime(0.0005, t+len);
        src.connect(f); f.connect(g); g.connect(this.ctx.destination);
        src.start(t, Math.random()*1.5); src.stop(t+len+0.05);   // 毎回少し違う音に
        return f;
    },

    /** ぶつかった音の録音（assets/se/slast.mp3）を読んでおく。すぐ鳴らせるように Web Audio の形にしておく */
    loadHitSound() {
        if (!this.ctx || this.hitBuffer || this._hitLoading) return;
        this._hitLoading = true;
        fetch('assets/se/slast.mp3').then(r => r.arrayBuffer())
            .then(b => new Promise((ok, ng) => this.ctx.decodeAudioData(b, ok, ng)))
            .then(buf => { this.hitBuffer = buf; })
            .catch(() => { this._hitLoading = false; });
    },

    /**
     * ぶつかった音（ふつうの当たり・押し）：ビンタの「パチン」（assets/se/slast.mp3）。
     * 毎回ほんの少し高さを変える。強い当たりは少し大きく。読めていない時は作った音で代わりに鳴らす
     */
    playHit(isHeavy) {
        if(!this.ctx)return;
        if (this.hitBuffer) {
            const src=this.ctx.createBufferSource(), g=this.ctx.createGain();
            src.buffer=this.hitBuffer;
            src.playbackRate.value = 0.95 + Math.random()*0.1;
            // 乾いた音に：低い響き（胴鳴り）を削り、高いところを少し持ち上げ、余韻を短く切る
            const hp=this.ctx.createBiquadFilter(); hp.type='highpass'; hp.frequency.value=450; hp.Q.value=0.7;
            const hs=this.ctx.createBiquadFilter(); hs.type='highshelf'; hs.frequency.value=3000; hs.gain.value=4;
            const t=this.ctx.currentTime, v=(isHeavy?1.0:0.8) * this.seVolume * 1.3;   // 低い所を削った分だけ少し大きく
            g.gain.setValueAtTime(v, t);
            g.gain.setValueAtTime(v, t+0.03);
            g.gain.exponentialRampToValueAtTime(0.0005, t+(isHeavy?0.14:0.1));
            src.connect(hp); hp.connect(hs); hs.connect(g); g.connect(this.ctx.destination);
            src.start(t); src.stop(t+0.2);
            return;
        }
        this.loadHitSound();
        if(!this.noiseBuffer)return;
        const t=this.ctx.currentTime;
        const vol = (isHeavy?0.8:0.6) * this.seVolume;   // seVolume を参照
        this._noiseHit('highpass', 2200, 0.7, vol*1.1, isHeavy?0.06:0.045);      // パチン（高く短く）
        this._noiseHit('bandpass', 3800, 1.2, vol*0.6, 0.025);                    // はじける頭
        // ポッ：一瞬で下がる音の高さ（肌が当たった芯）
        const o=this.ctx.createOscillator(), g=this.ctx.createGain();
        o.type='sine'; o.frequency.setValueAtTime(1100, t); o.frequency.exponentialRampToValueAtTime(380, t+0.03);
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol*0.45, t+0.001); g.gain.exponentialRampToValueAtTime(0.0005, t+0.04);
        o.connect(g); g.connect(this.ctx.destination); o.start(t); o.stop(t+0.06);
    },

    /** ぶちかまし・踏みつけなどの重い当たり：前のままの低い「ドッ」 */
    playThud(isHeavy = true) {
        if(!this.ctx||!this.noiseBuffer)return;
        const t=this.ctx.currentTime;
        const src=this.ctx.createBufferSource();
        src.buffer=this.noiseBuffer;
        const f=this.ctx.createBiquadFilter();
        f.type='lowpass'; f.frequency.value=isHeavy?300:800;
        const g=this.ctx.createGain();
        const vol = (isHeavy?0.8:0.5) * this.seVolume;
        g.gain.setValueAtTime(vol, t);
        g.gain.exponentialRampToValueAtTime(0.01, t+(isHeavy?0.4:0.2));
        src.connect(f); f.connect(g); g.connect(this.ctx.destination);
        src.start(t);
    },

    /**
     * 寄り（組んだ時）：まわしをつかんで握る「ギュギュ」。こすれて引っかかる低めの音（ぎざぎざの音を細かく途切れさせる）を2回
     */
    playGrip() {
        if(!this.ctx)return;
        const vol=0.55*this.seVolume;
        const squeeze = (t0, len, f0, f1, v) => {
            const t=this.ctx.currentTime+t0;
            const o=this.ctx.createOscillator(); o.type='sawtooth';
            o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f1, t+len);
            const bp=this.ctx.createBiquadFilter(); bp.type='bandpass'; bp.frequency.value=750; bp.Q.value=1.5;
            const lp=this.ctx.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=1800;
            // 引っかかっては滑る感じ：音量を細かく（約40回/秒）ゆらす
            const am=this.ctx.createGain(); am.gain.value=0.55;
            const lfo=this.ctx.createOscillator(); lfo.type='square'; lfo.frequency.value=38;
            const lfoG=this.ctx.createGain(); lfoG.gain.value=0.45;
            lfo.connect(lfoG); lfoG.connect(am.gain);
            const g=this.ctx.createGain();
            g.gain.setValueAtTime(0.0001, t);
            g.gain.linearRampToValueAtTime(v, t+0.015);
            g.gain.setValueAtTime(v, t+len*0.7);
            g.gain.exponentialRampToValueAtTime(0.0005, t+len);
            o.connect(bp); bp.connect(lp); lp.connect(am); am.connect(g); g.connect(this.ctx.destination);
            o.start(t); lfo.start(t); o.stop(t+len+0.02); lfo.stop(t+len+0.02);
        };
        squeeze(0, 0.09, 150, 185, vol);          // ギュ
        squeeze(0.12, 0.12, 160, 210, vol*1.1);   // ギュ（2回目は少し強く長く）
    },

    updateCharge(id, active, level) {
        if(!this.ctx)return;
        if(active){
            if(!this.activeOsc[id]){
                const o=this.ctx.createOscillator(); o.type='sawtooth'; const g=this.ctx.createGain(); const f=this.ctx.createBiquadFilter(); f.type='lowpass';
                o.connect(f); f.connect(g); g.connect(this.ctx.destination); o.start();
                this.activeOsc[id]={o,g,f};
            }
            const obj=this.activeOsc[id];
            const freq = 50 + (level*2);
            obj.o.frequency.setTargetAtTime(freq, this.ctx.currentTime, 0.1);
            obj.f.frequency.setTargetAtTime(freq*2, this.ctx.currentTime, 0.1);
            // seVolume を参照
            const vol = 0.1 * this.seVolume;
            obj.g.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.1);
        } else {
            if(this.activeOsc[id]){
                const obj=this.activeOsc[id];
                obj.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
                setTimeout(()=>{ if(obj.o) obj.o.stop(); }, 200);
                delete this.activeOsc[id];
            }
        }
    },

    // いなし音の開始・停止（immediate=true なら即時停止）
    updateInashi(id, active, immediate = false) {
        if(!this.ctx) return;
        if(active) {
            if(!this.activeInashi[id]) {
                const t = this.ctx.currentTime;
                const o = this.ctx.createOscillator();
                const g = this.ctx.createGain();
                o.type = 'sine';
                o.frequency.setValueAtTime(800, t);
                o.frequency.linearRampToValueAtTime(1200, t + 1.0);
                // seVolume を参照
                const vol = 0.3 * this.seVolume;
                g.gain.setValueAtTime(0, t);
                g.gain.linearRampToValueAtTime(vol, t + 0.05);
                o.connect(g);
                g.connect(this.ctx.destination);
                o.start(t);
                this.activeInashi[id] = { o, g };
            }
        } else {
            if(this.activeInashi[id]) {
                const t = this.ctx.currentTime;
                const { o, g } = this.activeInashi[id];
                const timeConst = immediate ? 0.005 : 0.05;
                g.gain.cancelScheduledValues(t);
                g.gain.setTargetAtTime(0, t, timeConst);
                const stopDelay = immediate ? 0.05 : 0.25;
                setTimeout(()=>{ if(o) o.stop(); }, stopDelay * 1000);
                delete this.activeInashi[id];
            }
        }
    }

};