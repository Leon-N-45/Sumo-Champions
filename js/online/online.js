/**
 * online.js
 * 遠征（オンライン対戦）の画面の流れと、相手とのつながり。
 *
 *   タイトル「遠征」 → 遠征の画面「フレンドマッチ」 → マッチングの画面（部屋を作る／部屋に入る）
 *   → つながったら、個人戦と同じ力士選択へ（自分の側だけ選べる） → 取組
 *
 * 取組中の刻みの進め方（ロールバック）は netplay.js の NetSim が行う。
 * ここは「つながる・力士を選び合う・開始をそろえる」を受け持つ。
 *
 * 【つながり方】
 *   インターネット（ふだん使う）：
 *     1. Cloudflare の仲介サーバー（server/signaling）の部屋に2人が入る
 *     2. 仲介サーバー経由で情報を受け渡し、端末同士の直接通信（WebRTC）を作る
 *     3. 直接つながったら、取組の入力は直接送る（一番速い）。
 *        直接つながらない回線の人どうしでも、仲介サーバー経由のまま遊べる（少し遅くなる）
 *   同じパソコン（試験用）：2つの画面を BroadcastChannel でつなぐ。わざと遅らせて試せる。
 */
const Online = {
    active: false,      // つながっていて、遠征の対戦の流れの中にいるか
    prepick: false,     // 誰かと・公式戦（先に力士を選んでから相手を探す）か
    isHost: false,      // 部屋を作った側（1P・左）か
    side: 'p1',
    room: '',
    link: null,
    connected: false,
    started: false,     // 取組を始めたか（開始の二重押し防止）
    remoteCustomSeq: 0,

    // ---------------------------------------------------------------
    // 画面の切り替え
    // ---------------------------------------------------------------
    show(id, onSwap) {
        return Curtain.run(() => {
            document.querySelectorAll('.screen.active').forEach(s => s.classList.remove('active'));
            document.getElementById(id).classList.add('active');
            if (typeof initFastScale === 'function') initFastScale();
            if (onSwap) onSwap();
        });
    },

    EXPEDITION_BGM: 'bgm12.mp3',   // 遠征の画面で流す曲

    /** 遠征の中にいる間は、選ぶ画面に移っても遠征の曲のまま（取組の曲は取組で流れる） */
    useExpeditionBgm() {
        if (typeof SoundFX !== 'undefined') SoundFX.menuTrack = this.EXPEDITION_BGM;
    },

    /** 公式戦の見出しの右：「S-0 11月場所　期間：2026/11/1～2026/11/30」 */
    paintSeason() {
        const el = document.getElementById('net-season');
        if (el && typeof RANK_SEASON !== 'undefined') el.textContent = `${RANK_SEASON.name} ${RANK_SEASON.basho}　期間：${RANK_SEASON.start}～${RANK_SEASON.end}`;
        // 取組要綱の見出し：「12月オープニング場所の取組要綱」
        // 見出し「公式戦」の下に小さく：場所の名前と期間
        const sub = document.getElementById('net-subtitle');
        if (sub && typeof RANK_SEASON !== 'undefined' && this.lobbyMode === 'official') sub.textContent = `${RANK_SEASON.name} ${RANK_SEASON.basho}　期間：${RANK_SEASON.start}～${RANK_SEASON.end}`;
        const head = document.getElementById('net-rules-title');
        if (head && typeof RANK_SEASON !== 'undefined') head.textContent = `${RANK_SEASON.basho}の取組要綱`;
    },

    /**
     * 遠隔の画面を開く。mode：'free'（非公式戦：友人と・誰かと）／'official'（公式戦：個人・団体と取組要項）。
     * タイトルの「遠隔」から選んだ方だけを出す（取組から戻った時は、前に選んだ方のまま）
     */
    openExpedition(mode) {
        // 管理部屋でアカウントを止められた人は、遠隔に入れない（js/core/cloud_save.js）
        if (typeof CloudSave !== 'undefined' && CloudSave.banned) { CloudSave.notice(); return; }
        this.setLobbyMode(mode || this.lobbyMode || 'free');
        this.useExpeditionBgm();
        this.paintSeason();
        // タイトルの個人戦・団体戦と同じく、押した時に掛け声を鳴らす
        if (typeof SoundFX !== 'undefined') {
            const voice = new Audio(`assets/se/${SoundFX.pickTitleVoice()}.mp3`);
            voice.volume = SoundFX.voiceVolume;
            voice.play().catch(() => {});
        }
        this.show('expedition-screen').then(() => this.playExpeditionBgm());   // 幕が開ききったら遠隔の曲
        this.ensurePlayer();   // 部屋名・番付・レートを出す（初めてなら部屋名の登録を促す）
    },

    /** 取組の曲を止め、幕が開ききってから遠隔の曲を流す（ほかのモードと同じ1.5秒） */
    /** 遠征の画面の曲（同じ曲が流れていれば、そのまま続ける） */
    playExpeditionBgm() {
        if (typeof SoundFX !== 'undefined') SoundFX.playLoopBGM(this.EXPEDITION_BGM);
    },

    /** 友人戦：部屋を作る／部屋に入るのポップアップ */
    openFriendPop(kind) {
        const pop = document.getElementById('friend-pop');
        if (!pop) return;
        pop.classList.remove('create', 'join', 'watch');
        pop.classList.add('active', kind);
        this.setStatus('');
        if (kind === 'create') this.createRoom();
        else {
            const input = document.getElementById('net-join-code');
            if (input) { input.value = ''; setTimeout(() => input.focus(), 50); }
        }
    },

    /** 部屋番号の欄：4けた目を入れたら、そのまま入室する */
    onJoinCodeInput(input) {
        const v = (input.value || '').replace(/\D/g, '').slice(0, 4);
        if (input.value !== v) input.value = v;
        if (input.dataset.pad === '1') { input.dataset.pad = ''; return; }   // コントローラ：決定で入室する
        if (v.length === 4 && v !== this.lastJoinTry) {
            this.lastJoinTry = v;
            // 「観戦する」から開いた時は観戦で入る
            if (document.getElementById('friend-pop')?.classList.contains('watch')) this.watchRoom();
            else this.joinRoom();
        }
        if (v.length < 4) this.lastJoinTry = null;
    },

    /** はい／いいえを聞くポップアップ（はい なら true） */
    ask(text, yes = 'はい', no = 'いいえ') {
        return new Promise(resolve => {
            const pop = document.getElementById('net-ask-pop');
            if (!pop) { resolve(window.confirm(text)); return; }
            pop.querySelector('.net-ask-text').textContent = text;
            const y = pop.querySelector('.net-ask-yes'), n = pop.querySelector('.net-ask-no');
            y.textContent = yes; n.textContent = no;
            const done = (v) => { pop.classList.remove('active'); y.onclick = n.onclick = null; resolve(v); };
            y.onclick = () => done(true);
            n.onclick = () => done(false);
            pop.classList.add('active');
        });
    },

    /** 友人戦：相撲形式を選ぶ画面の「戻る」。部屋を作った人は、通信を切ってよいか確かめてから */
    async backFromFriendMode() {
        if (this.connected && this.isHost) {
            const ok = await this.ask('通信を終了します。\nよろしいですか？', 'はい', 'いいえ');
            if (!ok) return;
        }
        this.backToTitle();
    },

    closeFriendPop() {
        this.lastJoinTry = null;
        this.leave();
        document.getElementById('net-room-code').textContent = '----';
        document.getElementById('friend-pop')?.classList.remove('active', 'create', 'join', 'watch');
    },

    openFriendMatch() {
        this.mode = 'friend';
        this.prepick = false;
        this.setStatus('');
        document.getElementById('net-room-code').textContent = '----';
        document.getElementById('net-create-box').classList.remove('waiting');
        this.show('friend-screen');
    },

    backToTitle() {
        this.closeLobby();
        this.leave();
        Curtain.reloadToMenu();   // 幕を閉じている間に読み込み、終わったらメニューを見せる
    },

    setStatus(text) {
        if (typeof NetLog !== 'undefined' && text) NetLog.note('status', String(text).slice(0, 60));
        const el = document.getElementById('net-status');
        if (el) el.textContent = text;
    },

    // ---------------------------------------------------------------
    // 部屋を作る・入る
    // ---------------------------------------------------------------
    createRoom(tries = 0) {
        this.leave();
        this.rulesReceived = false;
        this.pendingStartMsg = null;
        this.isHost = true;
        this.side = 'p1';
        this.room = String(Math.floor(1000 + Math.random() * 9000));
        this.roomTries = tries;
        document.getElementById('net-room-code').textContent = this.room;
        document.getElementById('net-create-box').classList.add('waiting');
        this.setStatus(this.isLocalMode() ? '相手が部屋に入るのを待っています…' : '部屋を用意しています…');
        this.link = this.createLink(this.room, 'host');
    },

    /** つなぎ方が「同じパソコン（試験用）」か */
    isLocalMode() {
        return (document.getElementById('net-mode')?.value || 'net') === 'local';
    },

    joinRoom() {
        const code = (document.getElementById('net-join-code').value || '').replace(/\D/g, '');
        if (code.length !== 4) { this.setStatus('4けたの部屋番号を入れてください'); return; }
        // 同じ部屋に入っている途中・つながった後に、もう一度入ろうとした時（決定の二度押しなど）は何もしない。
        //   入り直すと、前のつなぎを閉じる時の「抜けます」が相手に届き、つながった直後に切れてしまう
        if (this.link && !this.isHost && !this.spectator && this.room === code && (this.connected || this.knocking)) return;
        this.leave();
        this.rulesReceived = false;
        this.pendingStartMsg = null;
        this.isHost = false;
        this.side = 'p2';
        this.room = code;
        this.link = this.createLink(code, 'guest');
        this.setStatus(`部屋 ${code} に入っています…`);
        this.knock();
    },

    /** 部屋に入った側から、部屋を作った人に「入りました」と知らせる（届くまで何度か送る） */
    knock() {
        let tries = 0;
        const link = this.link;
        this.knocking = true;
        const step = () => {
            if (this.connected || !this.link || this.link !== link) { if (this.link === link) this.knocking = false; return; }
            if (tries++ > 20) { this.knocking = false; this.setStatus('部屋が見つかりません。番号を確かめてください'); return; }
            this.link.send({ t: 'hello' });
            setTimeout(step, 500);
        };
        step();
    },

    // ---------------------------------------------------------------
    // ランダムマッチ・公式戦（仲介サーバーの待合室で相手を探す）
    //   free     : ランダムマッチ（どの力士でも）
    //   official : 公式戦（強さ50以下の力士だけ）
    // ---------------------------------------------------------------
    mode: 'friend',
    OFFICIAL_LIMIT: 50,

    // 公式戦（個人戦 'official'・団体戦 'official-team'）
    get official() { return this.mode === 'official' || this.mode === 'official-team'; },
    get officialTeam() { return this.mode === 'official-team'; },
    /** 画面に出す名前 */
    modeName(mode = this.mode) {
        return { friend: '友人戦', free: '誰でも戦', official: '公式戦・個人戦', 'official-team': '公式戦・団体戦' }[mode] || '';
    },
    /** 公式戦・団体戦のルール（固定）：勝ち抜き・力士の重複なし・コスト9 */
    OFFICIAL_TEAM_RULES: { rule: 'kachinuki', cost: '9', dup: 'off' },

    // ---------------------------------------------------------------
    // 遠征の名簿（公式戦のレート・番付）
    //   この端末で遠征IDと合言葉を作って保存し、仲介サーバーの名簿に登録する（ログイン不要）
    // ---------------------------------------------------------------
    PLAYER_KEY: 'sumochamp_player',
    profile: null,

    loadPlayer() {
        try { return JSON.parse(localStorage.getItem(this.PLAYER_KEY) || 'null'); } catch (e) { return null; }
    },

    randomHex(bytes) {
        return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), b => b.toString(16).padStart(2, '0')).join('');
    },

    /** 遠征IDが無ければ作って名簿に登録する。あれば名簿から最新のレート・番付をもらう */
    async ensurePlayer() {
        let p = this.loadPlayer();
        if (!p || !p.id || !p.secret) {
            p = { id: this.randomHex(16), secret: this.randomHex(16), name: '' };
            localStorage.setItem(this.PLAYER_KEY, JSON.stringify(p));
        }
        this.player = p;
        // まだ部屋名を登録していなければ、登録してもらう（登録すると名簿に載る）
        // はじめての時は、暗い画面に案内の文を浮かび上がらせてから、部屋名を登録してもらう
        if (!p.registered) {
            this.paintProfile();
            this.playIntro();
            return p;
        }
        try {
            const res = await fetch(ONLINE_SIGNAL_URL + '/rank/player', {
                method: 'POST', headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ id: p.id, secret: p.secret, name: p.name })
            });
            if (res.ok) this.profile = await res.json();
        } catch (e) { console.warn('名簿につながりません', e); }
        this.paintProfile();
        return p;
    },

    cleanName(name) {
        return String(name || '').replace(/[<>&"'`\\]/g, '').trim().slice(0, 10);
    },

    /** 入力された部屋名から、後ろの「部屋」を外す（全員が「〇〇部屋」になるよう、「部屋」は後から付ける） */
    baseName(name) {
        return this.cleanName(name).replace(/部屋$/, '').trim().slice(0, 8);
    },

    /** 画面に出す部屋名（〇〇部屋） */
    roomName(name) {
        const b = this.baseName(name);
        return (b || '名無し') + '部屋';
    },

    /**
     * 部屋名を名簿に送る。ほかの人と同じ名前なら 'taken'、つながらなければ 'offline'、うまくいけば 'ok'
     */
    async saveName(name) {
        const p = this.player;
        try {
            const res = await fetch(ONLINE_SIGNAL_URL + '/rank/player', {
                method: 'POST', headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ id: p.id, secret: p.secret, name })
            });
            if (res.status === 409) return 'taken';
            if (!res.ok) return 'offline';
            this.profile = await res.json();
            p.name = name;
            p.registered = true;
            localStorage.setItem(this.PLAYER_KEY, JSON.stringify(p));
            this.paintProfile();
            if (typeof AppHeader !== 'undefined') AppHeader.refresh();   // 上の帯の部屋名も
            if (typeof CloudSave !== 'undefined') CloudSave.keepMail();   // 引継ぎコードをお手紙で届ける
            return 'ok';
        } catch (e) { return 'offline'; }
    },

    // ---------------------------------------------------------------
    // はじめて遠隔に入った時の案内（暗い画面に文が浮かび上がって消える）
    // ---------------------------------------------------------------
    INTRO_LINES: [
        '遠隔モードにようこそ！',
        'ここでは遠隔（オンライン）を利用して<br>世界中の力士と遊ぶことができます。'
    ],
    // 最後の文：消さずに残し、その下で部屋名を入れてもらう
    INTRO_ASK: 'まずはあなたのユーザー名となる<br>「部屋名」を登録しましょう。',
    // 登録した後の文（1つめは消え、2つめの後で暗闇ごと消える）
    INTRO_BYE: ['素敵なお部屋ですね！', 'それでは世界のスモチャンを目指して、<br>行ってらっしゃい！'],
    INTRO_DARK_MS: 1800,     // はじめの暗闇の長さ
    INTRO_FADE_MS: 900,      // 浮かび上がる・消える速さ
    INTRO_HOLD_MS: 2200,     // 出ている長さ

    /**
     * はじめて遠隔に入った時の案内。暗い画面に文が浮かび上がっては消え、
     * 最後に暗闇の中で部屋名を登録してもらう。登録が済んで暗闇が消えたら解決する。
     * 画面を押す・決定で、次の文へ進む（入力の間は進まない）
     */
    playIntro() {
        if (this._introPlaying) return this._introPlaying;
        let ov = document.getElementById('net-intro');
        if (!ov) {
            ov = document.createElement('div');
            ov.id = 'net-intro';
            ov.innerHTML = '<div class="net-intro-stage">'
                + '<div class="net-intro-line"></div>'
                + '<div class="net-intro-form">'
                + '<div class="net-intro-field"><input id="net-intro-name" type="text" maxlength="8" autocomplete="off" placeholder="例：野口"><span class="net-intro-heya">部屋</span></div>'
                + '<button class="net-intro-btn">登録</button>'
                + '<div class="net-intro-error"></div>'
                + '</div></div>';
            const wrap = document.querySelector('#expedition-screen .net-scaling-wrapper') || document.body;
            wrap.appendChild(ov);
        }
        const line = ov.querySelector('.net-intro-line');
        const form = ov.querySelector('.net-intro-form');
        const input = ov.querySelector('#net-intro-name');
        const btn = ov.querySelector('.net-intro-btn');
        const err = ov.querySelector('.net-intro-error');
        line.innerHTML = ''; line.classList.remove('show', 'ask');
        form.classList.remove('show'); err.textContent = ''; input.value = '';
        // 暗い幕も、何も無い所から浮かび上がる
        ov.classList.remove('active', 'leaving'); void ov.offsetWidth;
        ov.classList.add('active');
        const stillHere = () => document.getElementById('expedition-screen')?.classList.contains('active');

        let skip = null;
        this.introSkip = () => { if (skip) skip(); };
        // 文の間は、画面を押すと次へ（入力欄・ボタンを押した時は進めない）
        ov.onclick = (e) => { if (!e.target.closest('.net-intro-form')) this.introSkip(); };
        const wait = ms => new Promise(r => { const t = setTimeout(r, ms); skip = () => { clearTimeout(t); r(); }; });
        const say = async (html, hold = this.INTRO_HOLD_MS) => {
            line.innerHTML = html;
            line.classList.remove('show'); void line.offsetWidth;
            line.classList.add('show');
            await wait(this.INTRO_FADE_MS + hold);
            line.classList.remove('show');
            await wait(this.INTRO_FADE_MS * 0.7);
        };

        this._introPlaying = (async () => {
            await wait(this.INTRO_DARK_MS);              // はじめはしばらく暗闇だけ
            for (const l of this.INTRO_LINES) { if (!stillHere()) break; await say(l); }
            if (stillHere()) {
                // 最後の文は真ん中より少し上に残し、その下に入力欄を出す
                line.innerHTML = this.INTRO_ASK;
                line.classList.add('ask'); void line.offsetWidth;
                line.classList.add('show');
                skip = null;
                await new Promise(r => setTimeout(r, this.INTRO_FADE_MS * 0.6));
                form.classList.add('show');
                this.introFormAt = performance.now();
                if (typeof MenuNav !== 'undefined' && MenuNav.currentScreen() === 'netIntro') MenuNav.resetFor('netIntro');   // 入力欄を選んだ状態にする
                setTimeout(() => input.focus(), 200);
                // 登録が済むまで待つ（文はそのまま残す）
                const ok = await new Promise(resolve => {
                    this._introDone = resolve;
                    const submit = async () => {
                        const name = this.baseName(input.value);
                        if (!name) { err.textContent = '部屋名を入れてください'; return; }
                        btn.disabled = true; err.textContent = '登録しています…';
                        const r = await this.saveName(name);
                        btn.disabled = false;
                        if (r === 'taken') { err.textContent = 'その部屋名はもう使われています。別の名前にしてください'; return; }
                        if (r === 'offline') { err.textContent = 'サーバーにつながりません。少し待ってからもう一度お試しください'; return; }
                        resolve(true);
                    };
                    btn.onclick = submit;
                    input.onkeydown = (e) => { if (e.key === 'Enter') submit(); };
                });
                this._introDone = null;
                if (ok && stillHere()) {
                    // 登録の後：入力欄と文を消して、ひとこと言ってから暗闇ごと消える
                    form.classList.remove('show');
                    line.classList.remove('show');
                    await wait(this.INTRO_FADE_MS);
                    line.classList.remove('ask');
                    await say(this.INTRO_BYE[0], 1400);
                    await say(this.INTRO_BYE[1], 2000);
                }
            }
            ov.classList.add('leaving');
            await new Promise(r => setTimeout(r, 800));
            ov.classList.remove('active', 'leaving');
            this.introSkip = null;
            this._introPlaying = null;
            // 部屋名を登録したら、初めてのログインボーナス（js/core/coin.js の checkLogin。登録するまでは渡さない）
            if (this.player && this.player.registered && typeof DosuCoin !== 'undefined') DosuCoin.checkLogin();
        })();
        return this._introPlaying;
    },

    /** intro: 案内の後に出す時は、後ろを暗いままにして入力の画面だけを浮かび上がらせる */
    showRegister(intro = false) {
        const ov = document.getElementById('net-register');
        if (!ov) return;
        ov.classList.toggle('from-intro', !!intro);
        ov.classList.add('active');
        document.getElementById('net-register-error').textContent = '';
        const input = document.getElementById('net-register-name');
        input.value = this.baseName(this.player && this.player.name);
        setTimeout(() => input.focus(), 300);
    },

    async registerName() {
        const input = document.getElementById('net-register-name');
        const err = document.getElementById('net-register-error');
        const name = this.baseName(input.value);
        if (!name) { err.textContent = '部屋名を入れてください'; return; }
        err.textContent = '登録しています…';
        const r = await this.saveName(name);
        if (r === 'taken') { err.textContent = 'その部屋名はもう使われています。別の名前にしてください'; return; }
        if (r === 'offline') { err.textContent = 'サーバーにつながりません。少し待ってからもう一度お試しください'; return; }
        document.getElementById('net-register').classList.remove('active', 'from-intro');
        settings.showToast(`「${this.roomName(name)}」を登録しました`);
    },

    /** 部屋名の「編集」：押すと書き換えられるようになり、もう一度押す（決定）と保存する */
    async toggleNameEdit() {
        const input = document.getElementById('net-player-name');
        const btn = document.getElementById('net-name-edit');
        if (!input || !btn || !this.player) return;
        if (!this.player.registered) { this.showRegister(); return; }
        if (input.readOnly) {
            input.readOnly = false;
            btn.innerHTML = this.ICON_CHECK;
            input.focus(); input.select();
            return;
        }
        const name = this.baseName(input.value);
        if (!name || name === this.baseName(this.player.name)) { this.endNameEdit(); return; }
        btn.disabled = true;
        const r = await this.saveName(name);
        btn.disabled = false;
        if (r === 'taken') { settings.showToast('その部屋名はもう使われています'); input.focus(); return; }
        if (r === 'offline') { settings.showToast('サーバーにつながりません'); input.focus(); return; }
        this.endNameEdit();
        settings.showToast('部屋名を変えました');
    },

    endNameEdit() {
        const input = document.getElementById('net-player-name');
        const btn = document.getElementById('net-name-edit');
        if (input) { input.readOnly = true; input.value = this.baseName(this.player && this.player.name); }
        if (btn) btn.innerHTML = this.ICON_PENCIL;
    },

    ICON_PENCIL: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zm17.71-10.21a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" fill="currentColor"/></svg>',
    ICON_CHECK: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" fill="currentColor"/></svg>',

    lobbyMode: 'free',
    setLobbyMode(mode) {
        this.lobbyMode = mode === 'official' ? 'official' : 'free';
        const scr = document.getElementById('expedition-screen');
        if (!scr) return;
        scr.classList.toggle('net-official', this.lobbyMode === 'official');
        scr.classList.toggle('net-free', this.lobbyMode === 'free');
        // 見出しを「公式戦」「非公式戦」に。その下の小さな文（公式戦は paintSeason で場所の名前と期間）
        const title = scr.querySelector('.net-title');
        if (title) title.textContent = this.lobbyMode === 'official' ? '公式戦' : '非公式戦';
        const sub = document.getElementById('net-subtitle');
        if (sub) sub.textContent = this.lobbyMode === 'official' ? '' : '離れた知人や見知らぬ人と';
        if (this.lobbyMode === 'official') this.paintSeason();
    },

    /** 公式戦（レート戦）の取組要項 */
    showRules() {
        document.getElementById('net-rules').classList.add('active');
    },

    /** 右上に「〇〇部屋」と書く（登録前は出さない） */
    paintSign() {
        const sign = document.getElementById('net-sign');
        if (!sign) return;
        const name = this.player && this.player.registered ? this.baseName(this.player.name) : '';
        sign.classList.toggle('show', !!name);
        if (!name) { sign.textContent = ''; return; }
        const text = name + '部屋';
        sign.textContent = text;
    },

    /** 遠征の画面に、部屋名と、公式戦の個人戦・団体戦それぞれのレート・番付（各ボタンの下）を出す */
    paintProfile() {
        const p = this.profile;
        const nameEl = document.getElementById('net-player-name');
        if (nameEl && this.player && nameEl.readOnly) nameEl.value = this.baseName(this.player.name);
        this.paintSign();
        const editBtn = document.getElementById('net-name-edit');
        if (editBtn) editBtn.style.display = (this.player && this.player.registered) ? '' : 'none';
        // まだ団体戦を一度もしていない（または名簿が古い）時は、始めの値を出す
        const fresh = { rating: 1500, rank: '前相撲' };
        const paint = (id, r) => {
            const el = document.getElementById(id);
            if (!el) return;
            el.innerHTML = r ? `レート：${r.rating}<br>番付：${r.rank}` : 'レート：－<br>番付：－';
        };
        paint('net-rate-single', p ? (p.single || p) : null);
        paint('net-rate-team', p ? (p.team || fresh) : null);
        this.paintBanzuke();
        if (typeof AppHeader !== 'undefined') AppHeader.saveRanks(p);   // 上の帯の番付も（次に起動した時のために覚えておく）
    },

    // ---------------------------------------------------------------
    // 公式戦：相手を探す前に、番付の表と自分の位置を出す（相手の「？」の場所）
    // ---------------------------------------------------------------
    BANZUKE_ORDER: ['横綱', '大関', '関脇', '小結', '前頭', '十両', '幕下', '三段目', '序二段', '序ノ口', '前相撲'],
    // それぞれの番付に入る人の割合（％）。サーバーの番付の決め方（上位何％まで）と同じ
    BANZUKE_SHARE: { 横綱: 1, 大関: 2, 関脇: 3, 小結: 4, 前頭: 25, 十両: 10, 幕下: 15, 三段目: 15, 序二段: 15, 序ノ口: 10 },

    paintBanzuke() {
        if (!this.prepick || !this.official || this.connected) return;
        const host = this.teamMode
            ? document.querySelector('#team-select-screen .p2-team-panel')
            : document.querySelector('#char-select-screen .prepick-hidden-card');
        if (!host) return;
        let el = host.querySelector('.net-banzuke');
        if (!el) { el = document.createElement('div'); el.className = 'net-banzuke'; host.appendChild(el); }
        const r = this.rateOf(this.profile);
        const rank = (r && this.BANZUKE_ORDER.includes(r.rank)) ? r.rank : '前相撲';
        const rows = this.BANZUKE_ORDER.map(name => {
            const pct = this.BANZUKE_SHARE[name];
            return `<div class="nb-box${name === rank ? ' me' : ''}">${name}${pct ? `<span class="nb-pct">${pct}%</span>` : ''}</div>`;
        }).join('');
        el.innerHTML = `<div class="nb-tree">${rows}</div><div class="nb-rate">レート：${r ? r.rating : 1500}</div>`;
    },

    /** この勝負がどちらのレートに入るか */
    rateKind() { return this.officialTeam ? 'team' : 'single'; },
    rateOf(profile) {
        if (!profile) return null;
        const r = profile[this.rateKind()] || (this.rateKind() === 'single' ? profile : null);
        return r ? r : null;
    },

    // ---------------------------------------------------------------
    // ランダムマッチ・公式戦
    //   先に自分の力士を選んでから相手を探す。相手の力士は取組が始まるまで分からない。
    //   公式戦は先に二勝した方の勝ち（三番勝負）。終わるとレートと番付が動く。
    // ---------------------------------------------------------------
    BEST_OF: 3,   // 公式戦の取組数（過半数＝2勝で決着）
    NET_VERSION: 34,   // 遠征のやり取りの版。相手と違う時は対戦しない（古い版どうしだと途中で止まるため）
    START_TIMEOUT_MS: 25000,   // 相手が見つかってから、これだけ待っても取組が始まらなければ取りやめる
    RANDOM_RULES: { matches: 2, deuce: true },   // ランダムマッチ：二番勝負・優勝決定戦あり（固定）

    /** ランダムマッチ・公式戦の取組数と優勝決定戦の有無 */
    prepickRules() {
        return this.official ? { matches: this.BEST_OF, deuce: false } : this.RANDOM_RULES;
    },

    /** 力士を選ぶ画面へ（相手を探す前） */
    startRandom(mode) {
        // 公式戦は名簿（部屋名）に登録してから
        if ((mode === 'official' || mode === 'official-team') && !(this.player && this.player.registered)) {
            this.ensurePlayer();
            return;
        }
        this.closeLobby();
        this.leave();
        this.mode = mode;
        this.prepick = true;
        this.active = true;
        this.side = 'p1';          // 選ぶ間は左のカード（1P組）を使う（つながった後に本来の側へ移す）
        this.myPick = null;
        this.myTeam = null;
        this.theirPick = null;
        this.matchOver = false;
        this.teamMode = (mode === 'official-team');
        this.syncBodyClasses();
        game.state.chars.p1 = null; game.state.chars.p2 = null;
        if (this.official) this.ensurePlayer();
        document.getElementById('expedition-screen').classList.remove('active');
        if (this.teamMode) {
            // 公式戦・団体戦：3人を決めてから相手を探す。ルール（勝ち抜き・重複なし・コスト9）は固定
            const opened = startTeamMode();
            const tg = window.teamGame;
            tg.state.teams = { p1: [null, null, null], p2: [null, null, null] };
            tg.state.slotCPU = { p1: [false, false, false], p2: [false, false, false] };
            this.applyTeamRules(this.OFFICIAL_TEAM_RULES);
            this.paintBanzuke();
            return opened.then(() => this.updateTeamGuide());
        }
        return game.goToCharSelect('2P').then(() => this.updateSelectGuide());
    },

    /** 団体戦のルール（取り組み形式・コスト・重複）を設定の欄に入れて、編成の画面に反映する */
    applyTeamRules(r) {
        const set = (id, v) => {
            const el = document.getElementById(id);
            if (el && v != null) { el.value = v; el.dispatchEvent(new Event('change')); }
        };
        set('team-rule-select', r.rule);
        set('team-cost-limit-select', r.cost);
        set('team-dup-select', r.dup);
        const adj = document.getElementById('team-adjust-check');
        if (adj) adj.checked = false;   // 公式戦は「ちからを50に統一」なし
        this.setChecks({ 'team-onehit-check': false, 'team-skill-check': true, 'team-janken-check': true });   // ゲキセンモードなし・ギノウあり・じゃんけんあり
        if (window.teamGame && window.teamGame.ui) {
            window.teamGame.ui.updateTeamDisplay();
            window.teamGame.ui.checkStartCondition();
        }
    },

    /** 力士を決めて「相手を探す」 */
    beginSearch() {
        if (this.teamMode) {
            // 公式戦・団体戦：自分の3人（ランダムの枠はここで抽選）を決める
            const tg = window.teamGame;
            const team = tg.state.teams.p1;
            if (!team.every(id => id !== null)) { settings.showToast('先に3人を選んでください'); return; }
            if (tg.ui.teamCost(team) > tg.ui.MAX_COST) { settings.showToast(`コストの合計を${tg.ui.MAX_COST}以下にしてください`); return; }
            this.chosenTeam = [...team];
            tg.ui.resolveRandomSlots('p1');
            this.myTeam = [...tg.state.teams.p1];
        } else {
            let pick = game.state.chars.p1;
            if (pick === null || pick === undefined) { settings.showToast('先に力士を選んでください'); return; }
            this.chosenPick = pick;
            // ランダムを選んでいたら、ここで抽選する（公式戦は強さの上限を守る力士から）
            if (pick === RANDOM_CHAR_ID) {
                pick = pickRandomCharId(d => this.mode !== 'official' || this.officialOk(d));
                if (pick === null) { settings.showToast('選べる力士がいません'); return; }
            }
            this.myPick = pick;
        }
        const mode = this.mode;
        document.getElementById('net-search-pop')?.classList.add('active');
        this.searchStart = Date.now();
        this.setRandomStatus('相手を探しています…');

        let q = `mode=${mode}`;
        if (this.official && this.player) q += `&pid=${this.player.id}&secret=${this.player.secret}`;
        const ws = new WebSocket(ONLINE_SIGNAL_URL.replace(/^http/, 'ws') + `/lobby?${q}`);
        this.lobby = ws;
        ws.onmessage = (e) => {
            let msg; try { msg = JSON.parse(e.data); } catch (err) { return; }
            if (msg.t === 'need-login') {
                this.setRandomStatus('名簿に登録できませんでした。少し待ってからもう一度お試しください');
                this.ensurePlayer();
                return;
            }
            if (msg.t === 'match') {
                // 相手が見つかった：決まった部屋に入り、あとはフレンドマッチと同じ流れ
                this.closeLobby();
                this.isHost = msg.role === 'host';
                this.side = this.isHost ? 'p1' : 'p2';
                this.room = msg.room;
                this.setRandomStatus('相手が見つかりました！ 相手とつないでいます…', true);
                this.watchStart();
                this.rulesReceived = false;
                this.pendingStartMsg = null;
                this.roomRetries = 0;
                this.link = this.createNetLink(msg.room, msg.role);
                if (!this.isHost) this.knock();
            }
        };
        ws.onerror = () => this.setRandomStatus('サーバーにつながりません。インターネットの接続を確かめてください');
        // 待っている間の経過時間と、接続を保つための合図
        // 待っている間、接続を保つための合図
        this.searchTimer = setInterval(() => {
            if (this.connected || !this.lobby) return;
            if (ws.readyState === WebSocket.OPEN) ws.send('ping');
        }, 20000);
    },

    /** 相手が見つかったのに取組が始まらない時は、知らせて遠征の画面へ戻る（止まったままにしない） */
    watchStart() {
        clearTimeout(this.startWatch);
        const at = Date.now();
        this.startWatch = setTimeout(() => {
            if (this.started || !this.prepick) return;
            const why = !this.connected ? '相手とつながりませんでした'
                : !this.theirPickMsg && this.isHost ? '相手の力士が届きませんでした'
                : '取組を始める合図が届きませんでした';
            console.warn('遠征：取組が始まりませんでした', { why, connected: this.connected, host: this.isHost, direct: this.link && this.link.direct, sec: (Date.now() - at) / 1000 });
            this.abortMatch(`${why}。相手のスモチャンが古い版かもしれません`);
        }, this.START_TIMEOUT_MS);
    },

    closeLobby() {
        clearInterval(this.searchTimer);
        if (this.lobby) { try { this.lobby.close(); } catch (e) {} }
        this.lobby = null;
    },

    /** 探すのをやめて、力士を選ぶ画面に戻る */
    cancelRandom() {
        this.closeLobby();
        this.leave();
        this.active = true;          // 力士を選ぶ画面はまだ遠征の中
        this.hideSearchPop();
    },

    /** 力士を選ぶ画面の「戻る」。遠征の中なら遠征の画面へ、そうでなければタイトルへ */
    backFromSelect() {
        if (this.active && this.mode === 'friend' && this.connected && !this.isHost) return;
        // 友人戦：つないだまま、相撲形式（個人戦・団体戦）を選ぶ画面へ
        if (this.active && this.mode === 'friend' && this.connected && !this.started) { this.returnToFriendMode(); return; }
        // 誰かと・公式戦：遠隔の画面へ（同じ力士で次を探す、は取組を終えた時だけ）
        if (this.active) { this.returnToExpeditionScreen(); return; }
        Curtain.reloadToMenu();
    },

    /** 読み込み直さずに、遠隔の画面へ戻る（幕で切り替える。タイトルの読み込み中の画面を出さない） */
    returnToExpeditionScreen() {
        this.closeLobby();
        this.leave();
        this.hideSearchPop();
        // 遠征の印（体の class）と団体戦の印は、幕が閉じてから外す（先に外すと、幕が閉じるまでの間に
        //   ふつうの個人戦・団体戦の選ぶ画面が一瞬見える）
        this.show('expedition-screen', () => {
            this.prepick = false;
            this.active = false;
            this.started = false;
            this.teamMode = false;
            this.matchOver = false;
            this.syncBodyClasses();
            if (typeof game !== 'undefined' && game.state) {
                game.state.isTeamMode = false;
                game.state.teamCPUOverride = null;
            }
            // 選ぶ画面を「選んでいない」状態に戻しておく（次に入った時に前の選択が残らないように）
            try { game.selectChar('p1', null, { silent: true }); game.selectChar('p2', null, { silent: true }); } catch (e) {}
            this.paintSeason();
            this.ensurePlayer();
        });
    },

    hideSearchPop() {
        document.getElementById('net-search-pop')?.classList.remove('active');
    },

    /** 相手が見つかったことを少し見せてから、取組へ進む */
    FOUND_SHOW_MS: 4000,

    /** 相手が見つかった知らせ：相手の力士の顔（団体戦は3人）と、部屋名・レート */
    showFound(theirIds) {
        const el = document.getElementById('net-search-status');
        if (!el) return;
        const faces = (theirIds || []).map(id => {
            const d = RIKISHI_DATA.find(x => x.id === id);
            return d ? `<div class="nf-face" style="background-image:url('${IconFace.path(d.img)}')"></div>` : '';
        }).join('');
        const o = this.opponent || {};
        const rate = this.official ? this.rateBrief(this.officialTeam ? o.team : o.single) : null;
        const rating = rate ? rate.rating : (this.official && o.rating !== null && o.rating !== undefined ? o.rating : null);
        el.innerHTML = '<div class="nf-line1">相手が見つかりました！</div>'
            + `<div class="nf-line2"><div class="nf-faces">${faces}</div><span class="nf-name">${this.roomName(o.name || '')}</span>`
            + (rating !== null ? `<span class="nf-rate">レート：${rating}</span>` : '') + '</div>';
        document.getElementById('net-search-pop')?.classList.add('found');
    },

    // --- つながった後：お互いの力士を（相手には見せずに）知らせ合い、すぐ取組へ ---
    /** 団体戦：自分の3人を送る（自作の力士は中身ごと） */
    teamPickMessage(ids) {
        return { t: 'pick', team: ids.map(id => this.pickMessage(id)) };
    },

    /** 団体戦：相手の3人を、この端末で使える力士にする。ルールに合わなければ null */
    adoptRemoteTeam(msg) {
        if (!msg || !Array.isArray(msg.team) || msg.team.length !== 3) return null;
        const ids = msg.team.map(p => this.adoptRemotePick(p));
        if (ids.some(id => id === null)) return null;
        if (this.officialTeam) {
            const r = this.OFFICIAL_TEAM_RULES;
            const cost = ids.reduce((s, id) => s + (parseInt(RIKISHI_DATA.find(d => d.id === id)?.['コスト']) || 0), 0);
            if (cost > parseInt(r.cost, 10)) return null;
            // 重複なし（自作の力士は相手の端末で別の番号になるので、名前でも確かめる）
            const keys = ids.map(id => { const d = RIKISHI_DATA.find(x => x.id === id); return d.remoteCustom ? 'c:' + d.name : 'id:' + id; });
            if (new Set(keys).size !== keys.length) return null;
        }
        return ids;
    },

    /**
     * 相手の新弟子を、この遠隔の間だけ使える力士として加える（保存はしない）。
     * 同じ中身が届いた時は前に加えたものを使う（選び直すたびに増えていかないように）
     */
    adoptCustom(rec) {
        if (!this.remoteCustoms) this.remoteCustoms = new Map();
        const key = `${rec.id}|${rec.updated || ''}|${rec.name || ''}`;
        const known = this.remoteCustoms.get(key);
        if (known !== undefined && RIKISHI_DATA.some(d => d.id === known)) return known;
        const d = CustomRikishi.toCharData({ ...rec, id: 50000 + (++this.remoteCustomSeq) });
        d.custom = false;       // 自分の新弟子の段には並べない
        d.draft = true;         // 力士選択のマスにも並べない
        d.remoteCustom = true;
        IconFace.make(d.img);
        d.remoteRec = rec;      // 届いた中身（途中から観戦する人へ、そのまま渡すため）
        RIKISHI_DATA.push(d);
        this.remoteCustoms.set(key, d.id);
        if (rec.yomi && typeof YomiVoice !== 'undefined') YomiVoice.prepare(rec.yomi);   // 呼び上げの声を先に用意
        return d.id;
    },

    /** 選んだ力士の身支度（装飾・まわし・スキン）。相手の画面でも同じ姿に見せるため */
    equipOfPick(charId) {
        if (charId === null || charId === undefined || charId === RANDOM_CHAR_ID || typeof Dressing === 'undefined') return null;
        return Dressing.shareEquip(charId);
    },

    pickMessage(id) {
        const msg = { t: 'pick', id, equip: this.equipOfPick(id) };
        const d = RIKISHI_DATA.find(x => x.id === id);
        if (d && d.custom) {
            const rec = CustomRikishi.load().find(r => r.id === id);
            if (rec) msg.custom = rec;
        }
        return msg;
    },

    /** 相手から届いた力士を、この端末で使える力士にする（自作の力士は中身から作る） */
    adoptRemotePick(p) {
        if (!p) return null;
        // 友人戦のランダム（部屋を作った側が開始の時に抽選する）。誰かと・公式戦では受け付けない
        if (p.id === RANDOM_CHAR_ID) return (this.mode === 'friend' && !this.prepick) ? RANDOM_CHAR_ID : null;
        const id = p.custom ? this.adoptCustom(p.custom) : p.id;
        const d = RIKISHI_DATA.find(x => x.id === id);
        if (!d) return null;
        if (typeof Dressing !== 'undefined') Dressing.setRemoteEquip(id, p.equip);   // 相手の身支度
        if (this.mode === 'official' && !this.officialOk(d)) return null;   // 公式戦・個人戦は強さの上限あり
        return id;
    },

    onRemotePick(msg) {
        if (!this.prepick || this.theirPickMsg) return;
        this.theirPickMsg = msg;
        this.tryStartPrepicked();
    },

    /** 部屋を作った側：両者の力士がそろったら、三番勝負の設定で取組を始める */
    tryStartPrepicked() {
        if (!this.isHost || this.started || !this.theirPickMsg) return;
        if (this.teamMode) {
            const theirs = this.adoptRemoteTeam(this.theirPickMsg);
            if (theirs === null) { this.abortMatch('相手の組がルールに合わないため、対戦を取りやめました'); return; }
            this.started = true;
            const other = this.side === 'p1' ? 'p2' : 'p1';
            const picks = { [this.side]: this.teamPickMessage(this.myTeam), [other]: this.theirPickMsg };
            const bgm = this.chooseMatchBgm();
            this.link.send({ t: 'start', team: true, picks, bgm });
            this.launchPrepickedTeam(this.myTeam, theirs);
            return;
        }
        const theirs = this.adoptRemotePick(this.theirPickMsg);
        if (theirs === null) { this.abortMatch('相手の力士がルールに合わないため、対戦を取りやめました'); return; }
        this.started = true;
        const mine = this.myPick;
        const other = this.side === 'p1' ? 'p2' : 'p1';
        const picks = { [this.side]: this.pickMessage(mine), [other]: this.theirPickMsg };
        const rules = this.prepickRules();
        const bgm = this.chooseMatchBgm();
        this.link.send({ t: 'start', matches: rules.matches, deuce: rules.deuce, picks, bgm });
        this.launchPrepicked(mine, theirs);
    },

    /** 団体戦：両者の3人をそれぞれの側に置き、出場順を決める画面へ（相手探しの画面から直接） */
    launchPrepickedTeam(mine, theirs) {
        this.showFound(theirs);
        setTimeout(() => { this.hideSearchPop(); this.doLaunchPrepickedTeam(mine, theirs); }, this.FOUND_SHOW_MS);
    },

    doLaunchPrepickedTeam(mine, theirs) {
        const tg = window.teamGame;
        const other = this.side === 'p1' ? 'p2' : 'p1';
        tg.state.teams = { p1: [null, null, null], p2: [null, null, null] };
        tg.state.teams[this.side] = [...mine];
        tg.state.teams[other] = [...theirs];
        tg.state.slotCPU = { p1: [false, false, false], p2: [false, false, false] };
        this.applyTeamRules(this.OFFICIAL_TEAM_RULES);
        tg.startTeamMatch();
    },

    /** 力士をそれぞれの側に置いて取組を始める（相手探しの画面から直接） */
    launchPrepicked(mine, theirs) {
        this.showFound([theirs]);
        setTimeout(() => { this.hideSearchPop(); this.doLaunchPrepicked(mine, theirs); }, this.FOUND_SHOW_MS);
    },

    doLaunchPrepicked(mine, theirs) {
        const other = this.side === 'p1' ? 'p2' : 'p1';
        game.state.chars.p1 = null; game.state.chars.p2 = null;
        game.state.chars[this.side] = mine;
        game.state.chars[other] = theirs;
        const rules = this.prepickRules();
        const sel = document.getElementById('match-count-select');
        if (sel) sel.value = String(rules.matches);
        const deuce = document.getElementById('deuce-check');
        if (deuce) deuce.checked = rules.deuce;
        const adjust = document.getElementById('adjust-check');
        if (adjust) adjust.checked = false;   // ランダムマッチ・公式戦は能力調整なし
        this.setChecks({ 'onehit-check': false, 'skill-check': true, 'janken-check': true });   // ゲキセンモードなし・ギノウあり・じゃんけんあり
        document.getElementById('char-select-screen').classList.remove('active');
        game.startGame();
    },

    /** チェックボックスをまとめてそろえる（相撲形式の設定を、部屋を作った側・公式戦のルールに合わせる） */
    setChecks(map) {
        Object.entries(map).forEach(([id, v]) => { const el = document.getElementById(id); if (el) el.checked = v; });
    },

    /** 対戦を取りやめて遠征の画面へ */
    abortMatch(message) {
        if (typeof NetLog !== 'undefined') NetLog.report('abort', message);
        settings.showToast(message);
        this.leave();
        setTimeout(() => this.reloadTo('expedition'), 1500);
    },

    /** 読み込み直して、指定の画面を開く（遠征の画面へ戻る時など） */
    reloadTo(screen) {
        try { sessionStorage.setItem('sumocham-open', screen); } catch (e) {}
        Curtain.cover().then(() => location.reload());
    },

    /** 読み込み直した後、遠征の画面を開く必要があれば開く */
    resumeAfterReload() {
        let target = null;
        try { target = sessionStorage.getItem('sumocham-open'); sessionStorage.removeItem('sumocham-open'); } catch (e) {}
        // メニューへ戻る（Curtain.reloadToMenu）：準備（ネットワーク巡業中…）が終わってから幕を開ける
        if (target === 'menu') {
            const ready = () => {
                const sc = document.getElementById('start-screen');
                if (!(sc && sc.classList.contains('title-ready'))) { setTimeout(ready, 100); return; }
                Curtain.reveal();
            };
            ready();
            return;
        }
        if (target !== 'expedition') return;
        let again = null;
        try { again = JSON.parse(sessionStorage.getItem('sumocham-again') || 'null'); sessionStorage.removeItem('sumocham-again'); } catch (e) {}
        const wait = async () => {
            if (typeof RIKISHI_DATA === 'undefined' || !RIKISHI_DATA.length) { setTimeout(wait, 300); return; }
            document.getElementById('start-screen').classList.remove('active');
            document.getElementById('expedition-screen').classList.add('active');
            if (typeof initFastScale === 'function') initFastScale();
            // 続けて次の相手を探す時は、幕を閉じたまま選ぶ画面へ進み、そこで一度だけ開ける
            if (!(again && again.mode)) Curtain.reveal();
            this.useExpeditionBgm();
            this.playExpeditionBgm();
            this.paintSeason();
            await this.ensurePlayer();
            if (again && again.mode) this.resumeAgain(again);
        };
        wait();
    },

    /** 取組の後：前と同じ形式の選ぶ画面に、前と同じ力士を選んだ状態で戻る（取組開始を押せば相手を探す） */
    resumeAgain(again, tries = 0) {
        if ((again.mode === 'official' || again.mode === 'official-team') && !(this.player && this.player.registered)) { Curtain.reveal(); return; }
        // 読み込み直した直後は、ゲームの準備（ネットワーク巡業中…）が終わるのを待ってから進む
        const group = document.getElementById('start-btn-group');
        if (group && group.style.display === 'none' && tries < 60) { setTimeout(() => this.resumeAgain(again, tries + 1), 250); return; }
        const opened = this.startRandom(again.mode);
        if (!opened) { Curtain.reveal(); return; }
        const has = id => id !== null && id !== undefined && (id === RANDOM_CHAR_ID || RIKISHI_DATA.some(d => d.id === id));
        opened.then(() => {
            if (again.mode === 'official-team') {
                const tg = window.teamGame;
                if (!tg || !Array.isArray(again.team)) return;
                again.team.forEach((id, i) => { if (has(id)) tg.selectTeamChar('p1', i, id); });
            } else if (has(again.pick)) {
                game.selectChar('p1', again.pick, { silent: true });
            }
        });
    },

    // --- 三番勝負が終わった時（ランダムマッチ・公式戦） ---
    /** 優勝の画面が出た時に呼ばれる。公式戦なら結果を名簿に報告し、レートの変化を出す */
    async onMatchFinished(winnerSide) {
        if (!this.active || this.mode === 'friend' || this.matchOver) return;
        this.matchOver = true;
        if (!this.official) return;
        await this.reportResult(winnerSide === this.side ? 'win' : 'lose');
    },

    /** レートの変化が出るか、あきらめるまで待つ（優勝の画面の「戻る」の秒読みは、その後に始める） */
    waitRatingShown(maxMs = 15000) {
        const p = this.ratingShown || Promise.resolve();
        return Promise.race([p, new Promise(r => setTimeout(r, maxMs))]);
    },

    async reportResult(result) {
        if (!this.player || this.reported) return;
        this.reported = true;
        if (typeof DosuCoin !== 'undefined') DosuCoin.onOfficialResult(result);   // ドスコイン：勝ち 10・負け 1
        let done;
        this.ratingShown = new Promise(r => { done = r; });
        this._ratingDone = done;
        const beforeR = this.rateOf(this.profile);
        const before = beforeR ? beforeR.rating : null;
        try {
            const res = await fetch(ONLINE_SIGNAL_URL + '/rank/report', {
                method: 'POST', headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ id: this.player.id, secret: this.player.secret, room: this.room, result })
            });
            const out = await res.json();
            if (out.me) this.profile = out.me;
            const el = document.getElementById('net-rate-result');
            if (el) {
                const now = this.rateOf(out.me);
                if (out.settled && now && before !== null) {
                    el.innerHTML = this.rateChangeHtml(beforeR, now);
                } else if (out.voided) {
                    el.textContent = '結果が食い違ったため、この勝負はレートに入りません';
                } else {
                    el.textContent = '';
                    this.pollRating(beforeR, el, 0);
                    return;   // 決まるまで待つ（決まったら pollRating が知らせる）
                }
            }
        } catch (e) { console.warn('結果を報告できませんでした', e); }
        if (this._ratingDone) this._ratingDone();
    },

    /** 先に報告した側は、相手の報告で結果が決まるのを少し待って、レートの変化を出す */
    /** 「レート：1500→1516」と、番付が変われば「番付：前相撲→序ノ口に昇進！」（下がれば「降格…」） */
    rateChangeHtml(before, now) {
        const lines = [`レート：${before.rating}→${now.rating}`];
        if (before.rank && now.rank && before.rank !== now.rank) {
            const a = this.BANZUKE_ORDER.indexOf(before.rank), b = this.BANZUKE_ORDER.indexOf(now.rank);
            lines.push(a >= 0 && b >= 0 ? `番付：${before.rank}→${now.rank}に${b < a ? '昇進！' : '降格…'}` : `番付：${now.rank}`);
            // ドスコイン：そのシーズンで初めて上がった番付なら 100DC
            if (a >= 0 && b >= 0 && b < a && typeof DosuCoin !== 'undefined' && typeof RANK_SEASON !== 'undefined') {
                DosuCoin.onRankUp(`${RANK_SEASON.name} ${RANK_SEASON.basho}`, now.rank);
            }
        } else if (now.rank) {
            lines.push(`番付：${now.rank}`);
        }
        return lines.map(l => `<div>${l}</div>`).join('');
    },

    /** 勝った側の部屋名（自分の側なら自分の部屋名） */
    sideRoomName(side) {
        if (this.spectator) return this.roomName(this.specWho && this.specWho[side] ? this.specWho[side].name : '');
        if (side === this.side) return this.roomName(this.myName());
        return this.roomName(this.opponent ? this.opponent.name : '');
    },

    async pollRating(beforeR, el, tries) {
        const before = beforeR ? beforeR.rating : null;
        if (tries > 8) { el.textContent = '結果はあとで反映されます（遠征の画面でレートを確かめられます）'; if (this._ratingDone) this._ratingDone(); return; }
        await new Promise(r => setTimeout(r, 3000));
        try {
            const res = await fetch(`${ONLINE_SIGNAL_URL}/rank/me?id=${this.player.id}`);
            const me = await res.json();
            const was = this.rateOf(this.profile), now = this.rateOf(me);
            if (was && now && now.games > was.games) {
                this.profile = me;
                el.innerHTML = before !== null ? this.rateChangeHtml(beforeR, now) : '';
                if (this._ratingDone) this._ratingDone();
                return;
            }
        } catch (e) {}
        this.pollRating(beforeR, el, tries + 1);
    },

    /** 優勝の画面の「遠征へ戻る」 */
    finishAndReturn() {
        // 同じ形式・同じ力士で、すぐ次の相手を探せるようにしておく
        if (this.prepick && this.mode !== 'friend' && this.matchOver) {
            const again = { mode: this.mode, pick: this.chosenPick ?? null, team: this.chosenTeam || null };
            try { sessionStorage.setItem('sumocham-again', JSON.stringify(again)); } catch (e) {}
        }
        this.leave();
        this.reloadTo('expedition');
    },

    setRandomStatus(text, found = false) {
        const el = document.getElementById('net-search-status');
        if (el) el.textContent = text;
        // 見つかった後は「探しています」の動きを止め、「中断」を消す
        document.getElementById('net-search-pop')?.classList.toggle('found', found);
    },

    /** 公式戦で使える力士か（強さが上限以下か）。自作の力士は能力から計算し直して確かめる */
    officialOk(d) {
        if (!d) return false;
        const str = (d.custom || d.remoteCustom) ? calcStrength(d) : (parseInt(d.total, 10) || calcStrength(d));
        return str <= this.OFFICIAL_LIMIT;
    },

    /** 部屋から出る（相手に知らせる） */
    leave() {
        clearTimeout(this.startWatch);
        if (typeof Stages !== "undefined") Stages.closePicker();   // 土俵選択の途中で通信が切れたら閉じる
        this.stopPing();
        if (this.statsTimer) { clearInterval(this.statsTimer); this.statsTimer = null; }
        document.getElementById('net-stats')?.classList.remove('show');
        if (typeof SoundFX !== 'undefined') SoundFX.onlineBgmFile = null;
        this.restoreRules();
        if (this.link) {
            try { this.link.send({ t: 'bye' }); } catch (e) {}
            this.link.close();
        }
        this.link = null;
        this.connected = false;
        this.knocking = false;
        this.parts = {};
        // 観戦（観戦する側・部屋を作った側の観戦する人の一覧）も終える
        clearTimeout(this.specFindTimer);
        this.spectator = false;
        this.specs = null;
        this.specCount = 0;
        this.specQueue = [];
        this.specParts = {};
        this.syncBodyClasses();
        if (typeof NetSim !== 'undefined') NetSim.end();
    },

    /** 小分けにして届いた通信を集め、そろったら元の1通として処理する */
    onPart(msg) {
        if (!this.parts) this.parts = {};
        const id = msg.id;
        const p = this.parts[id] || (this.parts[id] = { n: msg.n, got: 0, s: [] });
        if (p.s[msg.i] !== undefined) return;
        p.s[msg.i] = msg.s;
        if (++p.got < p.n) return;
        delete this.parts[id];
        let whole; try { whole = JSON.parse(p.s.join('')); } catch (e) { console.warn('遠征：小分けの通信を戻せませんでした', e); return; }
        this.onMessage(whole);
    },

    /**
     * 必ず届けたい知らせ（力士の選択・開始・形式など。取組の入力のように速さ優先の物は除く）を、確かに・順番どおりに届ける。
     *   送る側：番号を付けて送り、受け取りの返事（ack）が来るまで、間をおいて送り直す（1回おきに、もう一方の道＝仲介サーバー経由で）。
     *   受ける側：返事をし、番号順に並べ直して、同じ物は1回だけ使う（onMessage の 'rel'）。
     * 回線が悪くなって片方の道が詰まったり、道が切り替わって順番が入れ替わったりしても、知らせが消えて両者が待ち続ける（固まる）ことがないように。
     * 入ってきた時の合図（hello・welcome・who）と bye は包まない（版の違う相手とも、版の確かめができるように）
     */
    REL_PLAIN: new Set(['in', 'ready', 'sum', 'png', 'pong', 'ack', 'hello', 'welcome', 'who', 'bye', 'part']),
    makeReliable(link) {
        const raw = link.send, alt = link.sendAlt || raw;
        const out = new Map();
        let seq = 0;
        link._in = { want: 1, hold: new Map() };
        link.send = (msg) => {
            if (!msg || this.REL_PLAIN.has(msg.t)) { raw(msg); return; }
            const env = { t: 'rel', s: ++seq, m: msg };
            out.set(env.s, { env, at: performance.now(), n: 0 });
            raw(env);
        };
        link.onAck = (s) => out.delete(s);
        // 返事。同じ物がまた届いた時（返事が届いていない）は、もう一方の道でも返す
        link.ackSend = (s, again) => { raw({ t: 'ack', s }); if (again) alt({ t: 'ack', s }); };
        const timer = setInterval(() => {
            const now = performance.now();
            out.forEach(o => {
                if (now - o.at < Math.min(2000, 700 * (o.n + 1))) return;
                o.n++; o.at = now;
                (o.n % 2 ? alt : raw)(o.env);
            });
        }, 250);
        const close = link.close;
        link.close = () => { clearInterval(timer); out.clear(); close(); };
        return link;
    },

    /** 番号付きの知らせ（makeReliable）を受けた時：返事をして、番号順に1回だけ使う */
    onRel(msg) {
        const L = this.link;
        if (!L || !L._in) { this.onMessage(msg.m); return; }
        const I = L._in, again = msg.s < I.want || I.hold.has(msg.s);
        L.ackSend(msg.s, again);
        if (again) return;
        I.hold.set(msg.s, msg.m);
        while (I.hold.has(I.want)) {
            const m = I.hold.get(I.want);
            I.hold.delete(I.want);
            I.want++;
            this.onMessage(m);
        }
    },

    createLink(room, role) {
        const link = this.isLocalMode() ? this.createLocalLink(room, role) : this.createNetLink(room, role);
        // 部屋を作った側：相手に送る通信のうち、観戦する人にも要るものは、観戦する人へも送る
        if (role === 'host') {
            const raw = link.send;
            link.send = (msg) => { raw(msg); if (msg && this.HOST_FWD.has(msg.t)) this.specForward(msg, this.side); };
        }
        return link;
    },

    /**
     * インターネットでのつながり。
     * 仲介サーバーの部屋に入り、まずはサーバー経由でやり取りしながら、端末同士の直接通信を作る。
     * 直接通信ができたら、そちらに切り替える（送る側を見て自動で選ぶ）。
     *   fast : 取組の入力など。届かなくても次の送信で補うので、待たずにすぐ送る（順番・再送なし）
     *   safe : 力士の選択・開始など。必ず順番どおりに届ける
     */
    createNetLink(room, role) {
        const wsUrl = ONLINE_SIGNAL_URL.replace(/^http/, 'ws') + `/room/${room}?role=${role}`;
        const ws = new WebSocket(wsUrl);
        const FAST_TYPES = new Set(['in', 'ready', 'sum', 'png', 'pong', 'ack']);
        let pc = null, fast = null, safe = null, closed = false, pingTimer = null;
        const pendingCands = [];
        const pendingSignals = [];   // 中継の情報を待っている間に届いた、直接通信の受け渡し
        const turnReady = this.fetchTurn();
        const sendWs = (o) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(o)); };
        // 1通をそのまま送る（直接つながっていれば直接、まだなら仲介サーバー経由）
        const sendOne = (msg, str) => {
            const ch = FAST_TYPES.has(msg.t) ? fast : safe;
            if (ch && ch.readyState === 'open') ch.send(str || JSON.stringify(msg));
            else sendWs({ t: 'relay', m: msg });   // 直接つながるまでは仲介サーバー経由
        };
        // 新弟子の顔の絵などで大きくなった通信は、小分けにして送る
        // （仲介サーバーも直接通信も、1通の大きさに上限があり、超えると届かずに止まってしまうため）
        let partSeq = 0;
        const PART = 16000;

        const link = {
            direct: false,
            send: (msg) => {
                if (typeof NetLog !== 'undefined') NetLog.msg('tx', msg);
                if (FAST_TYPES.has(msg.t)) { sendOne(msg); return; }
                const str = JSON.stringify(msg);
                if (str.length <= PART) { sendOne(msg, str); return; }
                const id = ++partSeq, n = Math.ceil(str.length / PART);
                for (let i = 0; i < n; i++) sendOne({ t: 'part', id, i, n, s: str.slice(i * PART, (i + 1) * PART) });
            },
            // 部屋を作った側：観戦する人へ送る（仲介サーバー経由。to が無ければ観戦する人全員へ）
            specSend: (msg, to = null) => {
                const str = JSON.stringify(msg);
                if (str.length <= PART) { sendWs({ t: 'spec', to, m: msg }); return; }
                const id = ++partSeq, n = Math.ceil(str.length / PART);
                for (let i = 0; i < n; i++) sendWs({ t: 'spec', to, m: { t: 'part', id, i, n, s: str.slice(i * PART, (i + 1) * PART) } });
            },
            close: () => {
                closed = true;
                clearInterval(pingTimer);
                try { pc && pc.close(); } catch (e) {}
                try { ws.close(); } catch (e) {}
            }
        };

        const onChannel = (ch) => {
            ch.onmessage = (e) => { try { this.onMessage(JSON.parse(e.data)); } catch (err) {} };
            ch.onopen = () => {
                if (fast && safe && fast.readyState === 'open' && safe.readyState === 'open' && !link.direct) {
                    link.direct = true;
                    this.setConnType('direct');
                    // 実際に使っている道が中継（TURN）かどうかを調べて表示する
                    pc.getStats().then(stats => {
                        let pair = null;
                        stats.forEach(s => { if (s.type === 'transport' && s.selectedCandidatePairId) pair = stats.get(s.selectedCandidatePairId); });
                        if (!pair) stats.forEach(s => { if (s.type === 'candidate-pair' && s.nominated && s.state === 'succeeded') pair = s; });
                        const local = pair && stats.get(pair.localCandidateId);
                        if (local && local.candidateType === 'relay') this.setConnType('turn');
                    }).catch(() => {});
                }
            };
        };
        const startPeer = async (offerer) => {
            const turn = await turnReady;
            if (closed || pc) return;
            // まず直接（STUN）を試し、無理な時だけ中継（TURN）を使う（どちらを使うかはブラウザが速い方を選ぶ）
            pc = new RTCPeerConnection({ iceServers: ONLINE_STUN_SERVERS.map(urls => ({ urls })).concat(turn) });
            pc.onicecandidate = (e) => { if (e.candidate) sendWs({ t: 'sig', d: { cand: e.candidate } }); };
            if (offerer) {
                fast = pc.createDataChannel('fast', { ordered: false, maxRetransmits: 0 });
                safe = pc.createDataChannel('safe');
                onChannel(fast); onChannel(safe);
                pc.createOffer()
                    .then(o => pc.setLocalDescription(o))
                    .then(() => sendWs({ t: 'sig', d: { sdp: pc.localDescription } }))
                    .catch(err => console.warn('直接通信の準備に失敗（サーバー経由で続けます）', err));
            } else {
                pc.ondatachannel = (e) => {
                    if (e.channel.label === 'fast') fast = e.channel; else safe = e.channel;
                    onChannel(e.channel);
                };
            }
            while (pendingSignals.length) await onSignal(pendingSignals.shift());
        };
        const onSignal = async (d) => {
            if (!pc) { pendingSignals.push(d); return; }
            try {
                if (d.sdp) {
                    await pc.setRemoteDescription(d.sdp);
                    if (d.sdp.type === 'offer') {
                        const ans = await pc.createAnswer();
                        await pc.setLocalDescription(ans);
                        sendWs({ t: 'sig', d: { sdp: pc.localDescription } });
                    }
                    while (pendingCands.length) await pc.addIceCandidate(pendingCands.shift());
                } else if (d.cand) {
                    if (pc.remoteDescription) await pc.addIceCandidate(d.cand);
                    else pendingCands.push(d.cand);
                }
            } catch (err) { console.warn('直接通信の受け渡しに失敗（サーバー経由で続けます）', err); }
        };

        ws.onmessage = (e) => {
            let msg; try { msg = JSON.parse(e.data); } catch (err) { return; }
            switch (msg.t) {
                case 'entered':
                    if (role === 'spec') {
                        // 古い仲介サーバーは観戦を知らない（入った側として入ってしまう）→ すぐ出る
                        if (msg.role !== 'spec') { this.setStatus('サーバーが観戦に対応していません'); link.close(); this.link = null; }
                        else this.setStatus('部屋を作った人の様子を受け取っています…');
                        break;
                    }
                    if (role === 'host') this.setStatus('相手が部屋に入るのを待っています…');
                    else startPeer(false);
                    break;
                case 'spec-in': if (role === 'host') this.onSpecIn(msg.sid); break;     // 観戦する人が入ってきた
                case 'spec-out': if (role === 'host') this.onSpecOut(msg.sid); break;   // 観戦する人が帰った
                case 'spec': if (role === 'spec') this.onSpecMessage(msg.m); break;    // 観戦する側：部屋を作った側から
                case 'spec-full': this.setStatus('その部屋の観戦の席（2人）はうまっています'); break;
                case 'joined': startPeer(true); break;                 // 部屋を作った側：相手が来た
                case 'taken':                                          // その番号は使用中 → 別の番号で作り直す
                    if ((this.roomTries || 0) < 5) setTimeout(() => this.createRoom((this.roomTries || 0) + 1), 100);
                    else this.setStatus('部屋を作れませんでした。もう一度押してください');
                    break;
                case 'no-host':
                    // 相手探しで決まった部屋は、部屋を作る側より先に着くことがある → 少し待って入り直す
                    if (this.prepick && role === 'guest' && this.link === link && (this.roomRetries || 0) < 20) {
                        this.roomRetries = (this.roomRetries || 0) + 1;
                        link.close();
                        setTimeout(() => {
                            if (this.link !== link || this.connected) return;
                            this.link = this.createNetLink(room, 'guest');
                            this.knock();
                        }, 400);
                        break;
                    }
                    this.setStatus('その番号の部屋がありません。番号を確かめてください');
                    break;
                case 'full': this.setStatus('その部屋はもう2人そろっています'); break;
                case 'left': if (role === 'spec') this.onSpecEnd(); else this.onPeerLeft(); break;
                case 'sig': onSignal(msg.d); break;
                case 'relay': this.onMessage(msg.m); break;
            }
        };
        ws.onerror = () => { if (!closed && !this.connected) this.setStatus('サーバーにつながりません。インターネットの接続を確かめてください'); };
        ws.onclose = () => {
            if (closed) return;
            if (role === 'spec') { this.onSpecEnd(); return; }
            if (this.connected && !link.direct) this.onPeerLeft();
        };
        // 長く何も送らないとサーバーとの接続が切れることがあるので、ときどき合図を送る
        pingTimer = setInterval(() => sendWs({ t: 'relay', m: { t: 'ping' } }), 25000);
        // もう一方の道（仲介サーバー経由）で送る。送り直しの時に、直接の道が詰まっていても届くように
        link.sendAlt = (msg) => {
            const str = JSON.stringify(msg);
            if (str.length <= PART) { sendWs({ t: 'relay', m: msg }); return; }
            const id = ++partSeq, n = Math.ceil(str.length / PART);
            for (let i = 0; i < n; i++) sendWs({ t: 'relay', m: { t: 'part', id, i, n, s: str.slice(i * PART, (i + 1) * PART) } });
        };
        if (role !== 'spec') this.makeReliable(link);
        return link;
    },

    /**
     * 取組中に相手の入力が届かない時間（ミリ秒）。0 なら届いている。
     *   2秒以上：画面に「相手の通信を待っています…」
     *   15秒以上：接続が切れたとみなしてタイトルへ戻る
     */
    STALL_SHOW_MS: 2000,
    STALL_GIVEUP_MS: 15000,
    onStall(ms) {
        // 遠隔の記録：5秒以上止まったら、その時の様子を送る（止まるたびに1回）
        if (typeof NetLog !== 'undefined') {
            if (ms === 0) this._stallRep = false;
            else if (ms >= 5000 && !this._stallRep) { this._stallRep = true; NetLog.report('stall', Math.round(ms)); }
        }
        const el = document.getElementById('net-wait-overlay');
        if (el) {
            const show = ms >= this.STALL_SHOW_MS;
            el.classList.toggle('active', show);
            if (show) {
                const left = Math.max(0, Math.ceil((this.STALL_GIVEUP_MS - ms) / 1000));
                document.getElementById('net-wait-sec').textContent = `あと${left}秒待って届かなければ終了します`;
            }
        }
        if (ms >= this.STALL_GIVEUP_MS && this.connected) {
            if (typeof NetLog !== 'undefined') NetLog.report('stall-giveup', Math.round(ms));
            if (el) el.classList.remove('active');
            this.onPeerLeft();
        }
    },

    /** 相手がいなくなった時 */
    onPeerLeft() {
        if (typeof NetLog !== 'undefined') { if (this.connected && !this.matchOver) NetLog.report('peer-left', { started: !!this.started }); else NetLog.note('peer-left'); }
        // 三番勝負が終わった後に相手が帰っただけなら、何もしない（結果の画面に残る）
        if (this.matchOver) { this.connected = false; return; }
        // 公式戦の途中で相手が抜けたら、こちらの勝ちとして名簿に報告する
        if (this.connected && this.official && this.started) {
            this.connected = false;
            this.matchOver = true;
            this.reportResult('win');
            settings.showToast('相手が抜けたため、あなたの勝ちです');
            setTimeout(() => this.reloadTo('expedition'), 2500);
            return;
        }
        if (this.connected) {
            settings.showToast('相手との接続が切れました');
            setTimeout(() => { this.leave(); this.reloadTo('expedition'); }, 1500);   // タイトルではなく遠隔の画面へ
        } else {
            this.setStatus('相手が部屋から出ました');
        }
        this.connected = false;
    },

    /** つながり方の表示（直接 or サーバー経由） */
    setConnType(type) {
        this.connType = type;
        this.paintConnBadge();
    },

    /** ③ 中継（TURN）の情報をサーバーからもらう（用意されていなければ空。1.5秒で諦める） */
    fetchTurn() {
        const timeout = new Promise(res => setTimeout(() => res([]), 1500));
        const req = fetch(ONLINE_SIGNAL_URL + '/turn')
            .then(r => r.ok ? r.json() : { iceServers: [] })
            .then(o => Array.isArray(o.iceServers) ? o.iceServers : [])
            .catch(() => []);
        return Promise.race([req, timeout]);
    },

    /** 遠征中の帯：つながり方と、相手の部屋名（公式戦はレートも） */
    paintConnBadge() {
        const el = document.getElementById('net-conn-badge');
        if (!el) return;
        const conn = { direct: '遠隔中：直接つながっています', turn: '遠隔中：中継（TURN）でつながっています', relay: '遠隔中：サーバー経由', local: '遠隔中：試験（同じパソコン）' }[this.connType] || '';
        const opp = this.opponentText();
        // 観戦している人がいれば、その人数も
        const watch = this.specCount > 0 ? `　／　観戦 ${this.specCount}人` : '';
        if (this.spectator) {
            el.textContent = `観戦中：${this.sideRoomName('p1') || '－'} 対 ${this.sideRoomName('p2') || '－'}${watch}`;
            // 上の帯（ヘッダー）にも「観戦中　〇〇部屋 対 〇〇部屋　退出」
            const base = side => (this.specWho && this.specWho[side] && this.specWho[side].name) ? this.baseName(this.specWho[side].name) : '';
            if (typeof AppHeader !== 'undefined') AppHeader.setSpec(base('p1'), base('p2'));
            return;
        }
        el.textContent = (opp ? `${conn}　／　${opp}` : conn) + watch;
    },

    // ---------------------------------------------------------------
    // 相手の部屋名（公式戦はレート・番付も）
    // ---------------------------------------------------------------
    myName() {
        const p = this.player || this.loadPlayer();
        return (p && p.name) ? this.baseName(p.name) : '名無し';
    },

    /** 名簿の値から、相手に見せる番付とレートだけを取り出す */
    rateBrief(x) {
        if (!x || !Number.isFinite(+x.rating)) return null;
        const n = v => (v !== null && v !== undefined && Number.isFinite(+v)) ? Math.max(0, Math.round(+v)) : null;
        // 勝敗：名簿の値は 勝ち数と取組数（games）、相手から届いた値は 勝ち数と負け数（losses）
        const wins = n(x.wins), games = n(x.games);
        const losses = (wins !== null && games !== null) ? Math.max(0, games - wins) : n(x.losses);
        return { rating: Math.round(+x.rating), rank: this.cleanName(x.rank) || '前相撲', place: n(x.place) || null, wins, losses };
    },

    /** つながった時に、自分の部屋名（公式戦ならこの種類のレート・番付も）を相手に知らせる */
    sendWho() {
        if (!this.link) return;
        const msg = { t: 'who', v: this.NET_VERSION, name: this.myName(), delayPref: this.myDelayPref() };
        // 称号（名声で選んだ物。js/room/shogo.js）。前の版の相手は読まない
        if (typeof Shogo !== 'undefined') { const w = Shogo.wire(); if (w) msg.shogo = w; }
        // 取組の画面の相手の欄に出す、個人戦・団体戦の番付とレート（名簿に登録していれば）
        if (this.profile && this.player && this.player.registered) {
            msg.single = this.rateBrief(this.profile.single || this.profile);
            msg.team = this.rateBrief(this.profile.team);
        }
        if (this.official) {
            const r = this.rateOf(this.profile);
            if (r) { msg.rating = r.rating; msg.rank = r.rank; }
        }
        this.link.send(msg);
    },

    onWho(msg) {
        if (msg.v !== this.NET_VERSION) {
            this.abortMatch('相手のスモチャンの版が違うため対戦できません。二人とも最新の版にしてください');
            return;
        }
        this.theirDelayPref = msg.delayPref === 'smooth' ? 'smooth' : 'reaction';
        const name = this.cleanName(msg.name) || '名無し';
        this.opponent = { name, rating: Number.isFinite(msg.rating) ? Math.round(msg.rating) : null, rank: this.cleanName(msg.rank) || null,
            single: this.rateBrief(msg.single), team: this.rateBrief(msg.team),
            shogo: typeof Shogo !== 'undefined' ? Shogo.cleanWire(msg.shogo) : null };
        this.paintMatchPanels();
        const text = this.opponentText();
        // 相手が見つかった／入ってきた画面にも出す
        if (this.prepick && !this.started) this.setRandomStatus('相手が見つかりました！', true);
        if (this.mode === 'friend') this.paintFriendMode();
        settings.showToast(`${text}　／　あなたは${this.sideText()}`);
        this.paintConnBadge();
    },

    /** 自分の側を言葉で（左・1P／右・2P） */
    sideText() {
        return this.side === 'p1' ? '左（1P）' : '右（2P）';
    },

    /** 「相手：〇〇部屋」（公式戦は「（レート 1532・前頭）」も） */
    opponentText() {
        const o = this.opponent;
        if (!o) return '';
        const sg = o.shogo ? `「${o.shogo.n}」` : '';
        if (this.official && o.rating !== null) return `相手：${sg}${this.roomName(o.name)}（レート ${o.rating}${o.rank ? '・' + o.rank : ''}）`;
        return `相手：${sg}${this.roomName(o.name)}`;
    },

    /**
     * 取組の画面の下の欄：自分の欄は部屋名と操作方法、相手の欄は部屋名と「セイセキ｜パラメータ」
     * （相手の操作方法は出さない。観戦中は両方とも相手の欄と同じ見せ方）
     */
    paintMatchPanels() {
        if (!this.active || !this.connected) return;
        // 左右それぞれの部屋名と成績（自分の側は mine。観戦中は両方とも「相手」と同じ見せ方）
        const info = {};
        if (this.spectator) {
            ['p1', 'p2'].forEach(s => { info[s] = (this.specWho && this.specWho[s]) || {}; });
        } else {
            const other = this.side === 'p1' ? 'p2' : 'p1';
            const o = this.opponent;
            info[this.side] = { name: this.myName(), mine: true, shogo: typeof Shogo !== 'undefined' ? Shogo.wire() : null };
            info[other] = o ? { name: o.name, single: o.single, team: o.team, shogo: o.shogo } : {};
        }
        ['p1', 'p2'].forEach(side => {
            const w = info[side];
            const nameEl = document.getElementById(`${side}-control-name`);
            if (nameEl) {
                nameEl.textContent = w.name ? this.roomName(w.name) : '相手';
                // 部屋名の横に称号の名札（js/room/shogo.js）
                const sg = typeof Shogo !== 'undefined' ? Shogo.cleanWire(w.shogo) : null;
                if (sg) nameEl.insertAdjacentHTML('beforeend', Shogo.plateHtml(sg));
            }
            const label = nameEl?.parentElement?.querySelector('.control-label');
            if (label) label.style.display = w.mine ? '' : 'none';
            // 相手の欄：操作の説明の代わりに「セイセキ｜パラメータ」（はじめはパラメータ。js/ui/ui.js の setRecordView）
            if (typeof game !== 'undefined' && game.ui && game.ui.setRecordView) game.ui.setRecordView(side, w.mine ? null : this.recordHtml(w));
            // 取組中の力士の頭の上に、部屋名（〇〇部屋の〇〇）を小さく出す
            const el = document.getElementById(side);
            if (el) {
                let plate = el.querySelector('.net-plate');
                if (!plate) { plate = document.createElement('div'); plate.className = 'net-plate'; el.appendChild(plate); }
                plate.textContent = w.name ? this.baseName(w.name) : '';
            }
        });
    },

    /**
     * 相手の欄の「セイセキ」：公式戦の個人戦・団体戦の 番付・順位・レート・勝敗。
     * 力士カードの能力の欄と同じく、黒い札の見出しに白い数字（黒ふち）
     */
    recordHtml(w) {
        const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
        const cell = (label, value, cls = '') => `<span class="rec-cell${cls}"><i>${label}</i><b>${esc(value)}</b></span>`;
        const row = (kind, icon, x) => {
            const rec = x && Number.isFinite(x.wins) && Number.isFinite(x.losses) ? `${x.wins}勝${x.losses}敗` : '－';
            return `<div class="rec-row"><span class="rec-kind">${icon}<em>${kind}</em></span>`
                + cell('番付', x ? x.rank : '－', ' rec-rank')
                + cell('順位', x && x.place ? `${x.place}位` : '－')
                + cell('レート', x ? x.rating : '－')
                + cell('勝敗', rec, ' rec-wl') + '</div>';
        };
        // 一人の絵（個人戦）・三人の絵（団体戦）は上の帯の番付と同じ
        const one = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7.5" r="4"/><path d="M4 21c0-4.6 3.6-8 8-8s8 3.4 8 8z"/></svg>';
        const three = '<svg viewBox="0 0 36 24" aria-hidden="true"><circle cx="7" cy="9" r="3.2"/><path d="M1 21c0-3.6 2.7-6.4 6-6.4s6 2.8 6 6.4z"/><circle cx="29" cy="9" r="3.2"/><path d="M23 21c0-3.6 2.7-6.4 6-6.4s6 2.8 6 6.4z"/><circle cx="18" cy="7" r="3.8"/><path d="M10.5 21.5c0-4.3 3.3-7.6 7.5-7.6s7.5 3.3 7.5 7.6z"/></svg>';
        return `<div class="rec-board">${row('個人戦', one, w.single)}${row('団体戦', three, w.team)}</div>`;
    },

    /**
     * 同じパソコンの別の画面と BroadcastChannel でつなぐ（試験用）。
     * 選んだ時間だけわざと遅らせて届ける（遠くの相手との対戦を試せる）。
     */
    createLocalLink(room, role = 'guest') {
        const ch = new BroadcastChannel('sumocham-room-' + room);
        const delayMs = () => parseInt(document.getElementById('net-delay')?.value || '0', 10);
        const lossRate = () => parseFloat(document.getElementById('net-loss')?.value || '0');
        const FAST = new Set(['in', 'ready', 'sum', 'png', 'pong', 'ack']);
        // 観戦する人もいるので、誰から誰への通信かを添えて流す（r：送った人。spec：観戦する人向け。to：その観戦する人だけ）
        const sid = role === 'spec' ? 's' + Math.random().toString(36).slice(2, 8) : null;
        // 試験用：ときどき数秒まとめて途切れる回線（window.NET_OUTAGE = { period: ミリ秒, len: ミリ秒 } をこの画面に置いた時だけ）。
        //   途切れている間は、入力など（FAST）は捨て、それ以外は途切れが終わるまで待ってから届ける（行きも帰りも）
        const outageLeft = () => {
            const o = window.NET_OUTAGE;
            if (!o || !o.period || !o.len) return 0;
            const ph = performance.now() % o.period;
            return ph < o.len ? o.len - ph : 0;
        };
        const post = (env) => {
            const out = outageLeft();
            if (out > 0) {
                if (!env.spec && env.m && FAST.has(env.m.t)) return;
                setTimeout(() => post(env), out + 1);
                return;
            }
            // 試験用：取組中の入力など（順番・再送なしで送るもの）は、選んだ割合で届かないことにする
            if (!env.spec && env.m && FAST.has(env.m.t) && Math.random() < lossRate()) return;
            const d = delayMs();
            const jitter = d > 0 ? Math.random() * d * 0.2 : 0;   // 届く時間のばらつき
            // 遅らせて届ける間に閉じていたら捨てる
            const put = () => { try { ch.postMessage(env); } catch (e) {} };
            if (d > 0) setTimeout(put, d + jitter);
            else put();
        };
        const link = {
            send: (msg) => post({ r: role, m: msg }),
            specSend: (msg, to = null) => post({ r: role, spec: true, to, m: msg }),
            close: () => {
                if (role === 'spec') { try { ch.postMessage({ r: 'spec', ctl: 'out', sid }); } catch (e) {} }
                ch.close();
            }
        };
        const recv = (e) => {
            const env = e.data;
            if (!env || !env.r) return;
            const out = outageLeft();
            if (out > 0 && env.r !== role) {   // 途切れている間に届いた物（試験用）
                if (!env.spec && env.m && FAST.has(env.m.t)) return;
                setTimeout(() => recv(e), out + 1);
                return;
            }
            if (role === 'spec') {
                if (env.r === 'host' && env.spec && (!env.to || env.to === sid)) this.onSpecMessage(env.m);
                else if (!env.spec && env.r !== 'spec' && env.m && env.m.t === 'bye') this.onSpecEnd();   // どちらかが帰った
                return;
            }
            if (env.spec) return;
            if (env.r === 'spec') {
                if (role === 'host' && env.ctl === 'in') this.onSpecIn(env.sid);
                if (role === 'host' && env.ctl === 'out') this.onSpecOut(env.sid);
                return;
            }
            if (env.r === role) return;
            this.onMessage(env.m);
        };
        ch.onmessage = recv;
        if (role === 'spec') ch.postMessage({ r: 'spec', ctl: 'in', sid });
        else this.makeReliable(link);
        return link;
    },

    // ---------------------------------------------------------------
    // 相手からの通信
    // ---------------------------------------------------------------
    onMessage(msg) {
        if (!msg || !msg.t) return;
        if (typeof NetLog !== 'undefined') NetLog.msg('rx', msg);
        if (msg.t === 'rel') { this.onRel(msg); return; }
        if (msg.t === 'ack') { if (this.link && this.link.onAck) this.link.onAck(msg.s); return; }
        // 部屋を作った側：入った側から届いた通信のうち、観戦する人にも要るものは、観戦する人へも送る
        if (this.isHost && this.GUEST_FWD.has(msg.t)) this.specForward(msg, this.side === 'p1' ? 'p2' : 'p1');
        switch (msg.t) {
            case 'specn':           // 観戦している人の数（部屋を作った側から）
                this.specCount = msg.n || 0;
                this.paintConnBadge();
                return;
            case 'part':            // 小分けにして届いた通信：そろったら元の1通に戻す
                this.onPart(msg);
                return;
            case 'cpu':             // 友人戦：相手が自分の側を CPU にした・段位を変えた
                this.applyRemoteCpu(msg);
                return;
            case 'tcpu':            // 友人戦・団体戦：相手の枠の CPU 設定
                this.applyRemoteSlotCpu(msg);
                return;
            case 'fback':           // 友人戦：相手が「戻る」を押した → 2人とも形式を選ぶ画面へ
                this.returnToFriendMode(true);
                return;
            case 'hello':           // 部屋を作った側：相手が入ってきた
                if (!this.isHost) return;
                this.link.send({ t: 'welcome' });
                if (!this.connected) this.onConnected();
                return;
            case 'welcome':         // 入った側：部屋を作った人に受け入れられた
                if (this.isHost || this.connected) return;
                this.onConnected();
                return;
            case 'sel':
                this.applyRemoteSelect(msg);
                return;
            case 'startReq':        // 入った側が「開始」を押した → 部屋を作った側が土俵を選んで始める
                if (this.isHost && !this.started && !Stages.isPickerOpen()) Stages.openPicker(() => this.startMatch());
                return;
            case 'start':
                if (this.isHost) return;
                if (!this.rulesReceived) { this.waitRules(msg); return; }   // 数値をそろえてから始める
                this.applyStart(msg);
                return;
            case 'rules':           // 入った側：部屋を作った側のゲームの数値に合わせる
                if (!this.isHost) this.applyRules(msg);
                return;
            case 'who':             // 相手の部屋名（公式戦はレートも）
                this.onWho(msg);
                return;
            case 'bgm': {           // 相手が選んだ曲（部屋を作った側が、どちらの曲を流すか決める）
                this.theirBgm = msg.file || 'random';
                return;
            }
            case 'mirror':          // 友人戦：部屋を作った側の相撲形式の窓・選曲の画面を、そのまま映す
                if (!this.isHost) this.applyMirror(msg);
                return;
            case 'fmt':             // 友人戦：部屋を作った側の相撲形式（入った側は見るだけ）
                if (!this.isHost) this.applyFormat(msg);
                return;
            case 'stageView':       // 友人戦：部屋を作った側の土俵選択の画面（入った側は見るだけ）
                if (!this.isHost) Stages.showView(!!msg.open, msg.v);
                return;
            case 'rulesReq':        // 部屋を作った側：数値が届いていないと言われたら送り直す
                if (this.isHost) this.link.send(this.rulesMessage());
                return;
            case 'png':             // 通信の速さを測る：届いたらすぐ返す
                this.link.send({ t: 'pong', at: msg.at });
                return;
            case 'where':           // 見張り：相手が今いる所
                this.onWhere(String(msg.w || ''));
                return;
            case 'pong':
                this.recordRtt(performance.now() - msg.at);
                return;
            case 'pick':            // ランダムマッチ・公式戦：相手が先に選んでいた力士
                this.onRemotePick(msg);
                return;
            case 'fmode':           // フレンドマッチ：相手が個人戦／団体戦を選んだ
                this.chooseFriendMode(msg.kind, true);
                return;
            case 'tsel':            // 団体戦：相手の編成
                this.applyRemoteTeamSelect(msg);
                return;
            case 'tstartReq':
                if (this.isHost && !this.started && !Stages.isPickerOpen()) Stages.openPicker(() => this.startTeamMatchOnline());
                return;
            case 'tstart':
                if (this.isHost) return;
                if (!this.rulesReceived) { this.waitRules(msg); return; }
                this.applyTeamStart(msg);
                return;
            case 'tsecret':         // 団体戦：相手の選出
                this.onRemoteTeamSecret(msg);
                return;
            case 'final':
                this.finalAction(msg.kind, true);
                return;
            case 'bye':
                this.onPeerLeft();
                return;
            default:
                // 取組中の入力などは NetSim へ
                if (typeof NetSim !== 'undefined') NetSim.receive(msg);
        }
    },

    // ---------------------------------------------------------------
    // ずれ・遅れを防ぐ仕組み
    // ---------------------------------------------------------------
    /**
     * ゲームの数値（設定・力士の能力）。二人の数値が少しでも違うと計算がずれるので、
     * 部屋を作った側の数値に合わせる（スプシの読み込みに失敗した・古いページを開いたまま等で違うことがある）
     */
    rulesPayload() {
        const chars = (RIKISHI_DATA || []).filter(d => d && !d.custom && !d.random).map(d => {
            const o = {};
            for (const k of Object.keys(d)) {
                const v = d[k];
                if (k !== 'img' && (v === null || typeof v !== 'object') && typeof v !== 'function') o[k] = v;
            }
            return o;
        });
        return { config: JSON.parse(JSON.stringify(CONFIG)), chars };
    },

    /** 並び順に左右されない文字列にして要約する（両者で同じ数値なら同じ値になる） */
    hashRules(payload) {
        const stable = (v) => {
            if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
            if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
            return JSON.stringify(v);
        };
        const str = stable(payload);
        let h = 2166136261;
        for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
        return (h >>> 0).toString(16);
    },

    rulesMessage() {
        const payload = this.rulesPayload();
        return { t: 'rules', hash: this.hashRules(payload), ...payload };
    },

    // ---------------------------------------------------------------
    // 選曲：二人が選んだ曲のどちらかを流す（部屋を作った側が決めて、開始の合図で知らせる）
    // ---------------------------------------------------------------
    myBgmChoice() {
        const s = (typeof settings !== 'undefined' && settings.current) ? settings.current.bgmFile : null;
        const f = s || (typeof SoundFX !== 'undefined' ? SoundFX.selectedBgmFile : null);
        return f || 'random';
    },

    /** 自分の選んだ曲を相手に知らせる（つながった時・選び直した時） */
    sendBgmChoice(changed = false) {
        if (this.link && this.connected) this.link.send({ t: 'bgm', file: this.myBgmChoice(), changed });
    },

    /** 曲のファイル名 → 曲名（ランダムは「ランダム」） */
    bgmTitle(file) {
        if (!file || file === 'random') return 'ランダム';
        const b = (typeof BGM_DATA !== 'undefined' ? BGM_DATA : []).find(x => x.file === file);
        return b ? b.name : file;
    },

    /** 部屋を作った人の呼び名（入った側の画面に出す） */
    hostLabel() {
        if (this.spectator) return this.sideRoomName('p1') || '部屋を作った人';
        return this.roomName(this.opponent ? this.opponent.name : '') || '部屋を作った人';
    },


    // ---------------------------------------------------------------
    // 友人戦：相撲形式は部屋を作った人が決める。入った側には同じ値を見せる（変えられない）
    // ---------------------------------------------------------------
    FMT_IDS: ['match-count-select', 'deuce-check', 'adjust-check', 'onehit-check', 'janken-check', 'skill-check', 'random-stage-check', 'fixed-stage-check',
        'team-cost-limit-select', 'team-rule-select', 'team-dup-select', 'team-adjust-check', 'team-onehit-check', 'team-janken-check', 'team-skill-check',
        'team-random-stage-check', 'team-fixed-stage-check'],

    formatValues() {
        const vals = {};
        this.FMT_IDS.forEach(id => {
            const el = document.getElementById(id);
            if (el) vals[id] = el.type === 'checkbox' ? el.checked : el.value;
        });
        return vals;
    },

    /** 部屋を作った側：相撲形式の今の値を送る（changed：変えた欄。つながった時は無し） */
    sendFormat(changed = null) {
        if (!this.link || !this.connected || !this.isHost || this.mode !== 'friend') return;
        // 続けて変えた時に知らせが前後して届いても、古い値で上書きしないよう番号を付ける（sid：この端末の印）
        this._fmtSid = this._fmtSid || Math.random().toString(36).slice(2, 10);
        this._fmtSeq = (this._fmtSeq || 0) + 1;
        this.link.send({ t: 'fmt', vals: this.formatValues(), changed, sid: this._fmtSid, seq: this._fmtSeq });
    },

    /** 入った側：届いた相撲形式を欄に入れる。変わった欄があれば知らせる */
    applyFormat(msg) {
        if (msg.sid && msg.seq) {
            if (msg.sid === this._fmtGotSid && msg.seq <= this._fmtGotSeq) return;   // 後から届いた古い知らせ
            this._fmtGotSid = msg.sid; this._fmtGotSeq = msg.seq;
        }
        const vals = msg.vals || {};
        this._applyingFmt = true;
        try {
            Object.entries(vals).forEach(([id, v]) => {
                const el = document.getElementById(id);
                if (!el) return;
                const now = el.type === 'checkbox' ? el.checked : el.value;
                if (now === v) return;
                if (el.type === 'checkbox') el.checked = !!v; else el.value = v;
                el.dispatchEvent(new Event('change'));   // 画面の表示（コストの上限など）も合わせる
            });
        } finally { this._applyingFmt = false; }
        this.lockFormat();
    },

    // ---------------------------------------------------------------
    // 友人戦：部屋を作った側の画面（相撲形式の窓・選曲の画面）を、入った側にそのまま映す
    // ---------------------------------------------------------------
    /** 今の画面の様子（開いている窓・選曲の画面のどこを見ているか・選んでいる曲） */
    mirrorState() {
        const u = game.ui;
        const on = id => !!document.getElementById(id)?.classList.contains('active');
        const bgm = on('bgm-modal') && !u.playerMode;
        return {
            fmt: on('format-popover'), tfmt: on('team-format-popover'), bgm,
            view: document.getElementById('track-view')?.style.display === 'block' ? 'track' : 'album',
            album: u.currentAlbumId || null, temp: u.tempSelectedFile || 'random', tname: u.tempSelectedName || ''
        };
    },

    /** 部屋を作った側：窓や画面が変わるたびに、様子を送る（同じなら送らない） */
    watchMirror() {
        if (this._mirrorObs) return;
        const send = () => {
            if (!this.netFriend() || !this.isHost) return;
            const st = this.mirrorState();
            const key = JSON.stringify(st);
            if (key === this._mirrorKey) return;
            this._mirrorKey = key;
            this.link.send(Object.assign({ t: 'mirror' }, st));
        };
        this._mirrorObs = new MutationObserver(() => { clearTimeout(this._mirrorT); this._mirrorT = setTimeout(send, 30); });
        ['format-popover', 'team-format-popover', 'bgm-modal'].forEach(id => {
            const el = document.getElementById(id);
            if (el) this._mirrorObs.observe(el, { attributes: true, attributeFilter: ['class', 'style'], subtree: true, childList: true });
        });
        this.sendMirrorNow = () => { this._mirrorKey = null; send(); };
    },

    /** 入った側：届いた様子のとおりに、窓・選曲の画面を開け閉めする（見るだけ） */
    applyMirror(st) {
        const set = (id, open) => document.getElementById(id)?.classList.toggle('active', !!open);
        set('format-popover', st.fmt);
        set('team-format-popover', st.tfmt);
        const modal = document.getElementById('bgm-modal');
        const u = game.ui;
        if (!modal) return;
        if (!st.bgm) { modal.classList.remove('active', 'view-only'); return; }
        modal.classList.add('active', 'view-only');
        u.tempSelectedFile = st.temp; u.tempSelectedName = st.tname;
        if (st.view === 'track' && st.album) u.renderTracks(st.album);
        else { u.showAlbumView(); if (u.renderAlbums) u.renderAlbums(); }
    },

    /** 入った側は、相撲形式の欄を見るだけにする（部屋を作った側・友人戦以外では元に戻す） */
    lockFormat() {
        const lock = this.active && this.connected && this.mode === 'friend' && !this.isHost;
        this.FMT_IDS.forEach(id => { const el = document.getElementById(id); if (el) el.disabled = lock; });
        // 見るだけで映していた選曲の画面は、友人戦を抜けたら閉じる
        const modal = document.getElementById('bgm-modal');
        if (!lock && modal && modal.classList.contains('view-only')) modal.classList.remove('active', 'view-only');
    },

    /** 部屋を作った側：二人の選んだ曲から1曲を決める（「ランダム」なら、ここで曲を引いて二人で同じ曲にする） */
    chooseMatchBgm() {
        // 友人戦は部屋を作った人（この関数を呼ぶ側）の曲。誰でも戦・公式戦は二人の曲のどちらか
        const picks = this.mode === 'friend' ? [this.myBgmChoice()] : [this.myBgmChoice(), this.theirBgm || 'random'];
        let file = picks[Math.floor(Math.random() * picks.length)];
        if (!file || file === 'random') {
            const list = (typeof BGM_DATA !== 'undefined' ? BGM_DATA : []).filter(b => b.file && b.file !== 'opening.mp3');
            file = list.length ? list[Math.floor(Math.random() * list.length)].file : null;
        }
        this.setMatchBgm(file);
        return file;
    },

    setMatchBgm(file) {
        if (typeof SoundFX !== 'undefined') SoundFX.onlineBgmFile = file || null;
    },

    /** 開始の合図が来たのに数値がまだ届いていない：取っておいて、送り直してもらう */
    waitRules(msg) {
        this.pendingStartMsg = msg;
        if (this.link) this.link.send({ t: 'rulesReq' });
    },

    applyRules(msg) {
        const mine = this.rulesPayload();
        if (this.hashRules(mine) !== msg.hash) {
            // 遠征が終わったら元に戻せるように、今の数値を取っておく
            if (!this.rulesBackup) this.rulesBackup = mine;
            this.mergeRules(msg.config, msg.chars);
            console.warn('遠征：相手（部屋を作った側）とゲームの数値が違ったため、相手の数値に合わせました');
        }
        this.rulesReceived = true;
        const pending = this.pendingStartMsg;
        this.pendingStartMsg = null;
        if (pending) this.onMessage(pending);
    },

    /** 数値だけを上書きする（設定の入れ物や、画像などは残す） */
    mergeRules(config, chars) {
        const merge = (dst, src) => {
            for (const k of Object.keys(src)) {
                const v = src[k];
                if (v && typeof v === 'object' && !Array.isArray(v)) {
                    if (!dst[k] || typeof dst[k] !== 'object') dst[k] = {};
                    merge(dst[k], v);
                } else dst[k] = v;
            }
        };
        merge(CONFIG, config);
        (chars || []).forEach(c => {
            const d = RIKISHI_DATA.find(x => x && x.id === c.id && !x.custom);
            if (d) Object.assign(d, c);
        });
    },

    /** 遠征を終える時、合わせる前の自分の数値に戻す */
    restoreRules() {
        if (!this.rulesBackup) return;
        this.mergeRules(this.rulesBackup.config, this.rulesBackup.chars);
        this.rulesBackup = null;
    },

    /** 部屋を作った側：1秒ごとに通信の往復時間を測る */
    startPing() {
        this.stopPing();
        let n = 0;
        const ping = () => {
            if (!this.link || !this.connected) return;
            this.link.send({ t: 'png', at: performance.now() });
            if (++n % 2 === 0 && !this.spectator) this.link.send({ t: 'where', w: this.whereNow() });   // 見張り：2秒ごとに今いる所を知らせる
        };
        ping();
        this.pingTimer = setInterval(ping, 1000);
    },

    // ---------------------------------------------------------------
    // 見張り：二人の画面が食い違ったまま止まっていないか
    //   2秒ごとに「今どの画面・何番目の取組か」を送り合い、続けて食い違ったら遠隔の記録に残す（直すのはまだ）。
    //   画面の切り替わりの途中は少しずれるのが普通なので、同じ食い違いが 4 回（約8秒）続いた時だけ
    // ---------------------------------------------------------------
    whereNow() {
        const sc = [...document.querySelectorAll('.screen.active')].map(e => e.id).filter(Boolean).join('+') || 'game';
        const st = (typeof game !== 'undefined' && game.state) || {};
        const ph = st.active ? 'act' : st.tachiai ? 'tachi' : st.processingEnd ? 'end' : '-';
        return sc + '|' + ((typeof NetSim !== 'undefined' && NetSim.bout) || 0) + '|' + ph;
    },
    onWhere(theirs) {
        const mine = this.whereNow();
        if (mine === theirs) { this._whereBad = 0; this._whereKey = ''; return; }
        const key = mine + ' / ' + theirs;
        this._whereBad = key === this._whereKey ? (this._whereBad || 0) + 1 : 1;
        this._whereKey = key;
        if (this._whereBad > (this.whereWorst || 0)) { this.whereWorst = this._whereBad; this.whereWorstKey = key; }   // 試しで見る用：一番長く続いた食い違い
        if (this._whereBad === 4 && typeof NetLog !== 'undefined') NetLog.report('mismatch', { mine, theirs, host: !!this.isHost });
    },

    stopPing() {
        this._whereBad = 0; this._whereKey = '';
        if (this.pingTimer) { clearInterval(this.pingTimer); this.pingTimer = null; }
    },

    recordRtt(ms) {
        if (!(ms >= 0) || ms > 5000) return;
        this.rtts = (this.rtts || []).concat(ms).slice(-15);
    },

    /**
     * 取組ごとの「入力の遅らせ方」（刻み）を、測った往復時間から決める。
     * 遅らせるほど巻き戻し（画面のカクつき）が減るが、操作の反応は遅くなる。
     * 近い相手は2刻み（約33ミリ秒）のまま、遠い相手ほど少しずつ増やす（最大5刻み）
     */
    chooseDelay() {
        const reaction = this.myDelayPref() === 'reaction' && this.theirDelayPref !== 'smooth';
        const r = (this.rtts || []).slice().sort((a, b) => a - b);
        if (!r.length) return reaction ? 1 : 2;
        const rtt = r[Math.min(r.length - 1, Math.floor(r.length * 0.75))];   // たまに遅い時も考えて、遅めの値を使う
        const oneWayFrames = rtt / 2 / (1000 / 60);
        // 反応優先：遅らせ幅を小さく（1〜3フレーム）。相手の入力は予想で進め、違えば巻き戻す
        // 見た目優先：遅らせ幅を大きめに（2〜5フレーム）。巻き戻し（補正）が減る
        return reaction
            ? Math.max(1, Math.min(3, Math.ceil(oneWayFrames * 0.3)))
            : Math.max(2, Math.min(5, Math.ceil(oneWayFrames * 0.6)));
    },

    /** 自分の設定：遠征の操作（反応優先・見た目優先） */
    myDelayPref() {
        return (typeof settings !== 'undefined' && settings.current && settings.current.netDelay === 'smooth') ? 'smooth' : 'reaction';
    },

    /** ① 通信の状態を画面の隅に出す（0.5秒ごと） */
    startStats() {
        if (this.statsTimer) clearInterval(this.statsTimer);
        const el = document.getElementById('net-stats');
        this.statsTimer = setInterval(() => {
            if (!el) return;
            if (!this.connected || !this.link) { el.classList.remove('show'); return; }
            el.classList.add('show');
            const r = (this.rtts || []).slice(-5).sort((a, b) => a - b);
            const rtt = r.length ? Math.round(r[Math.floor(r.length / 2)]) : null;
            const s = NetSim.takeStats();
            const conn = { direct: '直接', turn: '中継(TURN)', relay: 'サーバー経由', local: '試験' }[this.connType] || '－';
            const cls = (bad) => bad ? 'bad' : 'ok';
            el.innerHTML = `往復 <span class="${cls(rtt === null || rtt > 120)}">${rtt === null ? '－' : rtt + 'ms'}</span>`
                + `　遅らせ ${NetSim.INPUT_DELAY}F`
                + `　巻き戻し <span class="${cls(s.maxDepth > 6)}">${s.rollbacks}回/最大${s.maxDepth}F</span>`
                + (s.stalls ? `　<span class="bad">待ち${s.stalls}F</span>` : '')
                + `　${conn}`;
        }, 500);
    },

    onConnected() {
        this.connected = true;
        this.active = true;
        this.started = false;
        this.setStatus('つながりました！');
        this.syncBodyClasses();
        this.parts = {};
        if (this.mode === 'friend' && this.isLocalMode()) this.setConnType('local');
        else this.setConnType(this.link && this.link.direct ? 'direct' : 'relay');
        NetSim.begin(game, this.side, this.link);
        NetSim.onStall = (ms) => this.onStall(ms);
        NetSim.isHost = !!this.isHost;
        NetSim.delayChooser = () => this.chooseDelay();
        this.updateSpecFeed();
        if (this.isHost && this.specCount) this.link.send({ t: 'specn', n: this.specCount });
        this.rtts = [];
        // 「数値を受け取ったか」は部屋に入る時に戻してある（つながる前に届くこともあるので、ここでは戻さない）
        if (this.isHost) this.rulesReceived = true;
        // 部屋を作った側：ゲームの数値（設定・力士の能力）を相手に送ってそろえ、通信の速さを測り始める
        if (this.isHost) this.link.send(this.rulesMessage());
        if (this.isHost) this.sendFormat();   // 友人戦：相撲形式の今の値を、入った側にも見せる
        if (this.isHost) { this.watchMirror(); this.sendMirrorNow(); }   // 相撲形式の窓・選曲の画面も映す
        this.startPing();          // 往復時間は両方で測る（入力の遅らせ方は部屋を作った側が決める）
        this.startStats();
        this.theirDelayPref = null;
        this.theirBgm = 'random';
        this.sendBgmChoice();
        this.opponent = null;
        this.sendWho();
        // ランダムマッチ・公式戦：力士は選び済み。相手には見せずに知らせ合い、そのまま取組へ
        if (this.prepick) {
            this.setRandomStatus('つながりました！ 力士を知らせ合っています…', true);
            this.theirPickMsg = null;
            this.reported = false;
            this.link.send(this.teamMode ? this.teamPickMessage(this.myTeam) : this.pickMessage(this.myPick));
            this.tryStartPrepicked();
            return;
        }
        // 友人戦：個人戦か団体戦かを選ぶ画面へ（選ぶのは部屋を作った人だけ）
        this.modeChosen = false;
        setTimeout(() => {
            document.getElementById('friend-pop')?.classList.remove('active', 'create', 'join');
            this.show('friendmode-screen', () => this.paintFriendMode());
        }, 600);
    },

    /** 友人戦の形式を選ぶ画面の文言（部屋を作った人と入った人で違う） */
    paintFriendMode() {
        if (this.spectator) { this.specPaintFriendMode(); return; }
        const opp = this.roomName(this.opponent ? this.opponent.name : '');
        const st = document.getElementById('friendmode-status');
        const note = document.getElementById('friendmode-note');
        if (st) st.textContent = this.isHost ? `${opp}が入室しました。` : `${opp}に入室しました。`;
        if (note) note.textContent = this.isHost ? '相撲形式を選んでください。' : `${opp}がルール設定中…`;
    },

    // ---------------------------------------------------------------
    // フレンドマッチ：個人戦・団体戦を選ぶ
    // ---------------------------------------------------------------
    teamMode: false,

    chooseFriendMode(kind, fromNet = false) {
        if (!fromNet && !this.isHost) return;   // 形式を選ぶのは部屋を作った人だけ
        if (this.modeChosen) return;
        this.modeChosen = true;
        if (!fromNet && this.link) this.link.send({ t: 'fmode', kind });
        this.teamMode = (kind === 'team');
        if (!this.teamMode && typeof game !== 'undefined') { game.state.isTeamMode = false; game.state.teamCPUOverride = null; }
        document.getElementById('friendmode-screen').classList.remove('active');
        if (this.teamMode) return startTeamMode().then(() => this.updateTeamGuide());
        return game.goToCharSelect('2P').then(() => this.updateSelectGuide());
    },

    /** 友人戦：つないだまま、個人戦・団体戦を切り替える（どちらが押しても2人とも切り替わる） */
    returnToFriendMode(fromNet = false) {
        if (!this.connected || this.mode !== 'friend' || this.started) return;
        if (!fromNet && this.link) this.link.send({ t: 'fback' });
        this.modeChosen = false;
        this.teamMode = false;
        game.state.isTeamMode = false;
        game.state.teamCPUOverride = null;
        game.state.chars.p1 = null; game.state.chars.p2 = null;
        const tg = window.teamGame;
        if (tg) {
            tg.state.teams = { p1: [null, null, null], p2: [null, null, null] };
            tg.state.slotCPU = { p1: [false, false, false], p2: [false, false, false] };
            tg.state.slotLevel = { p1: [3, 3, 3], p2: [3, 3, 3] };
            try { tg.ui.updateTeamDisplay(); } catch (e) {}
        }
        ['p1', 'p2'].forEach(p => {
            const t = document.getElementById(`cpu-toggle-${p}`);
            if (t) t.checked = false;
            try { game.ui.updatePreview(p, null); } catch (e) {}
        });
        this.show('friendmode-screen', () => this.paintFriendMode());
    },

    // ---------------------------------------------------------------
    // 友人戦の CPU
    //   自分の側を CPU にすると、CPU の操作をこの端末で考えて、人の操作と同じように相手へ送る
    //   （相手の端末は届いた操作で動かすだけなので、二人の計算がずれない）
    // ---------------------------------------------------------------
    netFriend() {
        return this.active && this.connected && this.mode === 'friend' && !!this.link;
    },

    /** 個人戦：両方の側の CPU 設定（画面のスイッチから読む） */
    cpuState() {
        const read = (p) => ({
            on: !!document.getElementById(`cpu-toggle-${p}`)?.checked,
            level: parseInt(document.getElementById(`cpu-level-${p}`)?.value || '3', 10)
        });
        return { p1: read('p1'), p2: read('p2') };
    },

    /** 個人戦：CPU 設定を画面のスイッチに入れる（カードも描き直す） */
    setCpu(side, on, level) {
        const t = document.getElementById(`cpu-toggle-${side}`);
        const l = document.getElementById(`cpu-level-${side}`);
        if (l && level) l.value = String(level);
        if (t && t.checked !== !!on) { t.checked = !!on; game.toggleCPU(side, !!on); }
    },

    /** 自分の側の CPU スイッチ・段位を変えた時 */
    onCpuChanged() {
        if (!this.netFriend()) return;
        const s = this.cpuState()[this.side];
        this.link.send({ t: 'cpu', on: s.on, level: s.level });
    },

    applyRemoteCpu(msg) {
        if (this.mode !== 'friend') return;
        this.setCpu(this.remoteSide(), !!msg.on, parseInt(msg.level, 10) || 3);
    },

    /**
     * 届いた通信が、どちらの側の物か。
     * 対戦する2人は「相手の側」。観戦する側は、部屋を作った側が添えた側（specIncoming の msgFrom）
     */
    remoteSide() {
        if (this.spectator) return this.msgFrom || 'p1';
        return this.side === 'p1' ? 'p2' : 'p1';
    },

    /** 団体戦：自分の側の枠の CPU 設定を変えた時（team_ui から呼ばれる） */
    onSlotCpuChanged(player, index) {
        if (!this.netFriend() || player !== this.side) return;
        const st = window.teamGame.state;
        this.link.send({ t: 'tcpu', index, on: !!st.slotCPU[player][index], level: st.slotLevel[player][index] || 3 });
    },

    applyRemoteSlotCpu(msg) {
        if (this.mode !== 'friend' || !window.teamGame) return;
        this.applySlotCpu(this.remoteSide(), msg.index, !!msg.on, parseInt(msg.level, 10) || 3);
    },

    /** 団体戦：枠の CPU 設定を入れる（スイッチ・段位の表示も） */
    applySlotCpu(other, index, on, level) {
        const ui = window.teamGame.ui;
        ui.setSlotLevel(other, index, level, true);
        ui.toggleSlotCPU(other, index, !!on, true);
        const slot = document.getElementById(`${other}-slot-${index}`);
        if (slot) {
            const cb = slot.querySelector('.slot-cpu-switch input');
            if (cb) cb.checked = !!on;
            const sel = slot.querySelector('.slot-cpu-level');
            if (sel) sel.value = String(level);
        }
    },

    // ---------------------------------------------------------------
    // 団体戦（フレンドマッチ）
    // ---------------------------------------------------------------
    /** 自分の側の編成を変えた時（teamGame.selectTeamChar から呼ばれる） */
    sendTeamSelect(index, charId) {
        if (this.prepick) setTimeout(() => this.paintBanzuke(), 0);
        if (!this.connected) return;
        const msg = { t: 'tsel', index, id: charId, equip: this.equipOfPick(charId) };
        const d = (charId !== null) ? RIKISHI_DATA.find(x => x.id === charId) : null;
        if (d && d.custom) {
            const rec = CustomRikishi.load().find(r => r.id === charId);
            if (rec) msg.custom = rec;
        }
        this.link.send(msg);
    },

    applyRemoteTeamSelect(msg) {
        const other = this.remoteSide();
        const id = (msg.id === null) ? null : this.adoptRemotePick(msg);
        window.teamGame.selectTeamChar(other, msg.index, id, { fromNet: true });
    },

    updateTeamGuide() {
        const el = document.getElementById('team-select-instruction-text');
        if (el && this.active && this.teamMode && this.prepick) {
            el.textContent = 'コスト9以下の3人を選べ！';
            return;
        }
    },

    /** 団体戦を始める（部屋を作った側の取り組み形式・コスト・重複の設定で、両者同時に） */
    requestTeamStart() {
        if (this.isHost) Stages.openPicker(() => this.startTeamMatchOnline());   // 土俵は部屋を作った側が選ぶ
        else { this.link.send({ t: 'tstartReq' }); settings.showToast('開始を相手に知らせました'); }
    },

    startTeamMatchOnline() {
        if (this.started) return;
        this.started = true;
        const val = id => document.getElementById(id)?.value;
        const tg = window.teamGame, tst = tg.state;
        // ランダムの枠は部屋を作った側がここで抽選し、2人とも同じ顔ぶれにする
        const before = { p1: [...tst.teams.p1], p2: [...tst.teams.p2] };
        tg.ui.resolveRandomSlots('p1');
        tg.ui.resolveRandomSlots('p2');
        const teams = { p1: [...tst.teams.p1], p2: [...tst.teams.p2] };
        tst.teams = before;
        // ランダムの枠の抽選結果（どの枠が・どの力士に）。抽選に入るのは元からいる力士だけなので、番号は2人で同じ
        const rand = { p1: {}, p2: {} };
        ['p1', 'p2'].forEach(p => before[p].forEach((id, i) => { if (id === RANDOM_CHAR_ID) rand[p][i] = teams[p][i]; }));
        this.link.send({ t: 'tstart', rule: val('team-rule-select'), cost: val('team-cost-limit-select'), dup: val('team-dup-select'), bgm: this.chooseMatchBgm(),
            adjust: !!document.getElementById('team-adjust-check')?.checked,
            onehit: !!document.getElementById('team-onehit-check')?.checked,
            janken: document.getElementById('team-janken-check')?.checked !== false,
            skills: document.getElementById('team-skill-check')?.checked !== false,
            stage: Stages.valid(game.state.stagePick),
            slotCPU: tst.slotCPU, slotLevel: tst.slotLevel, rand });
        tg.startTeamMatch(teams);
    },

    applyTeamStart(msg) {
        if (typeof Stages !== 'undefined') Stages.showView(false);   // 見ていた土俵選択の画面を閉じる
        if (this.started) return;
        this.started = true;
        this.setMatchBgm(msg.bgm);
        const set = (id, v) => { const el = document.getElementById(id); if (el && v != null) el.value = v; };
        set('team-rule-select', msg.rule);
        set('team-cost-limit-select', msg.cost);
        set('team-dup-select', msg.dup);
        const adj = document.getElementById('team-adjust-check');
        if (adj) adj.checked = !!msg.adjust;
        this.setChecks({ 'team-onehit-check': !!msg.onehit, 'team-skill-check': msg.skills !== false, 'team-janken-check': msg.janken !== false });
        game.state.stagePick = Stages.valid(msg.stage);   // 土俵も部屋を作った側の選んだものにそろえる
        // CPU の枠は部屋を作った側の記録にそろえる（途中の知らせが前後して届いても同じになるように）
        const tst = window.teamGame.state;
        if (msg.slotCPU && msg.slotLevel) {
            tst.slotCPU = { p1: [...msg.slotCPU.p1], p2: [...msg.slotCPU.p2] };
            tst.slotLevel = { p1: [...msg.slotLevel.p1], p2: [...msg.slotLevel.p2] };
        }
        // ランダムの枠だけ、部屋を作った側の抽選結果に置きかえる（ほかの枠はこの端末の番号のまま）
        let resolved = null;
        if (msg.rand && msg.rand.p1 && msg.rand.p2) {
            resolved = { p1: [...tst.teams.p1], p2: [...tst.teams.p2] };
            ['p1', 'p2'].forEach(p => Object.entries(msg.rand[p]).forEach(([i, id]) => {
                if (RIKISHI_DATA.some(d => d.id === id)) resolved[p][+i] = id;
            }));
        }
        window.teamGame.startTeamMatch(resolved);
    },

    /** 出場する力士（勝ち抜きは出場順）を決めた時。中身は送るが、相手の画面には「選出済」だけ出る */
    sendTeamSecret(round, sel, order) {
        if (this.link) this.link.send({ t: 'tsecret', round, sel, order });
    },

    onRemoteTeamSecret(msg) {
        // 観戦する側には両方の側の選出が届くので、側ごとに取っておく
        const side = this.remoteSide();
        this.pendingTeamSecrets = (this.pendingTeamSecrets || []).filter(x => x.side !== side).concat({ side, msg });
        this.applyPendingTeamSecret();
    },

    /** 相手の選出が先に届いていた時、自分が同じ回の選出画面に来たら受け取る */
    applyPendingTeamSecret() {
        const tg = window.teamGame;
        if (!tg || !tg.state.isSecretPhase || !this.pendingTeamSecrets || !this.pendingTeamSecrets.length) return;
        const now = this.pendingTeamSecrets.filter(x => x.msg.round === tg.state.round);
        this.pendingTeamSecrets = this.pendingTeamSecrets.filter(x => x.msg.round > tg.state.round);
        now.forEach(x => tg.applyRemoteSecret(x.side, x.msg.sel, x.msg.order));
    },

    // ---------------------------------------------------------------
    // 力士選択を送り合う
    // ---------------------------------------------------------------
    /** 自分の側の力士を選んだ時（game.selectChar から呼ばれる） */
    sendSelect(charId, silent = false) {
        if (this.prepick) { this.updateSelectGuide(); return; }   // 相手を探す前の選択は送らない
        if (!this.connected) return;
        const msg = { t: 'sel', id: charId, silent: !!silent, equip: this.equipOfPick(charId) };
        const d = (charId !== null) ? RIKISHI_DATA.find(x => x.id === charId) : null;
        // 自作の力士は相手の端末に無いので、中身ごと送る
        if (d && d.custom) {
            const rec = CustomRikishi.load().find(r => r.id === charId);
            if (rec) msg.custom = rec;
        }
        this.link.send(msg);
        this.updateSelectGuide();
    },

    applyRemoteSelect(msg) {
        const otherSide = this.remoteSide();
        let id = msg.custom ? this.adoptCustom(msg.custom) : msg.id;
        if (typeof Dressing !== 'undefined') Dressing.setRemoteEquip(id, msg.equip);   // 相手の身支度
        // 公式戦：相手の力士がルール（強さ50以下）に合うか、こちらでも計算して確かめる
        if (this.official && id !== null && !this.officialOk(RIKISHI_DATA.find(x => x.id === id))) {
            settings.showToast('相手の力士が公式戦のルールに合わないため、選び直しを待っています');
            id = null;
        }
        // すでに同じ力士なら呼び上げない（取組の後に戻った時の出し直しなど）
        const same = game.state.chars[otherSide] === id;
        game.selectChar(otherSide, id, { fromNet: true, silent: !!msg.silent || same });
        this.updateSelectGuide();
    },

    /** 力士選択の案内（どちらが開始を押すか・待っているか） */
    updateSelectGuide() {
        if (!this.active) return;
        const text = document.getElementById('select-instruction-text');
        if (!text) return;
        const st = game.state.chars;
        // ランダムマッチ・公式戦：選んでから相手を探す
        if (this.prepick) {
            // 選ぶ前は何も出さない。選んだら、ふだんの「取組開始」の時と同じ案内
            text.textContent = (st.p1 === null) ? ''
                : (typeof MenuNav !== 'undefined' && MenuNav.readyText) ? MenuNav.readyText() : '↑ をクリックしてゲーム開始だ！';
            this.paintBanzuke();
            return;
        }
        // 友人戦は対面と同じ説明文のまま（ここでは書き換えない）
    },

    // ---------------------------------------------------------------
    // 取組を始める（部屋を作った側の設定で、両者同時に始める）
    // ---------------------------------------------------------------
    requestStart() {
        if (this.isHost) Stages.openPicker(() => this.startMatch());   // 土俵は部屋を作った側が選ぶ
        else { this.link.send({ t: 'startReq' }); settings.showToast('開始を相手に知らせました'); }
    },

    startMatch() {
        if (this.started) return;
        const st = game.state.chars;
        if (st.p1 === null || st.p2 === null) return;
        this.started = true;
        const matches = parseInt(document.getElementById('match-count-select').value, 10);
        const deuce = document.getElementById('deuce-check').checked;
        const adjust = !!document.getElementById('adjust-check')?.checked;
        // ランダムは部屋を作った側がここで抽選し、2人とも同じ力士にする（自作の力士は抽選に入らない）
        const rand = {};
        ['p1', 'p2'].forEach(p => { if (st[p] === RANDOM_CHAR_ID) { rand[p] = pickRandomCharId(); st[p] = rand[p]; } });
        const stage = Stages.valid(game.state.stagePick);
        const onehit = !!document.getElementById('onehit-check')?.checked;
        const skills = document.getElementById('skill-check')?.checked !== false;
        const janken = document.getElementById('janken-check')?.checked !== false;
        this.link.send({ t: 'start', matches, deuce, adjust, onehit, janken, skills, stage, bgm: this.chooseMatchBgm(), cpu: this.cpuState(), rand });
        game.startGame();
    },

    applyStart(msg) {
        if (typeof Stages !== 'undefined') Stages.showView(false);   // 見ていた土俵選択の画面を閉じる
        this.setMatchBgm(msg.bgm);   // 部屋を作った側が決めた曲（二人のどちらかが選んだ曲）
        if (this.started) return;
        // ランダムマッチ・公式戦：届いた両者の力士で、そのまま取組へ
        if (this.prepick && msg.picks && msg.team) {
            const other = this.side === 'p1' ? 'p2' : 'p1';
            const theirs = this.adoptRemoteTeam(msg.picks[other]);
            if (theirs === null) { this.abortMatch('相手の組がルールに合わないため、対戦を取りやめました'); return; }
            this.started = true;
            this.launchPrepickedTeam(this.myTeam, theirs);
            return;
        }
        if (this.prepick && msg.picks) {
            const other = this.side === 'p1' ? 'p2' : 'p1';
            const theirs = this.adoptRemotePick(msg.picks[other]);
            if (theirs === null) { this.abortMatch('相手の力士がルールに合わないため、対戦を取りやめました'); return; }
            this.started = true;
            this.launchPrepicked(this.myPick, theirs);
            return;
        }
        this.started = true;
        const sel = document.getElementById('match-count-select');
        if (sel) sel.value = String(msg.matches);
        const deuce = document.getElementById('deuce-check');
        if (deuce) deuce.checked = !!msg.deuce;
        const adjust = document.getElementById('adjust-check');
        if (adjust) adjust.checked = !!msg.adjust;   // 能力調整も部屋を作った側の設定にそろえる
        this.setChecks({ 'onehit-check': !!msg.onehit, 'skill-check': msg.skills !== false, 'janken-check': msg.janken !== false });   // ゲキセンモード・ギノウ・じゃんけんも
        game.state.stagePick = Stages.valid(msg.stage);   // 土俵も部屋を作った側の選んだものにそろえる
        if (msg.cpu) ['p1', 'p2'].forEach(p => msg.cpu[p] && this.setCpu(p, msg.cpu[p].on, msg.cpu[p].level));
        if (msg.rand) ['p1', 'p2'].forEach(p => { if (msg.rand[p] !== undefined && msg.rand[p] !== null) game.state.chars[p] = msg.rand[p]; });
        game.startGame();
    },

    /**
     * 優勝の画面のボタン（再戦・力士選択へ）。どちらかが押したら、両者で同じことをする。
     *   kind : 'rematch' | 'select'
     */
    /** 友人戦の優勝の画面：部屋に入った人は、部屋を作った人が決めるのを待つ */
    showFinalWait(container) {
        if (container) container.innerHTML = `<div class="net-final-wait">${this.spectator ? this.hostLabel() : this.roomName(this.opponent ? this.opponent.name : '')}が決めています…</div>`;
    },

    finalDone: false,
    finalAction(kind, fromNet = false) {
        if (this.finalDone) return;   // 2人がほぼ同時に押しても1回だけ
        this.finalDone = true;
        this.specAtFinal = false;
        // 部屋を作った側：取組の途中から観戦を待っていた人は、選ぶ画面に戻ったら今の様子を送って一緒に見せる
        if (this.isHost && (kind === 'select' || kind === 'team-select')) setTimeout(() => this.specResumeWaiting(), 0);
        if (!fromNet && this.link) this.link.send({ t: 'final', kind });
        if (kind === 'rematch') {
            game.rematch();
        } else if (kind === 'team-rematch') {
            window.teamGame.teamRematch();
        } else if (kind === 'team-select') {
            if (window.teamGame.finalAdvanceTimer) clearInterval(window.teamGame.finalAdvanceTimer);
            this.started = false;
            window.teamGame.goToTeamSelect('random').then(() => this.updateTeamGuide());
        } else {
            if (game.finalAdvanceTimer) clearInterval(game.finalAdvanceTimer);
            this.started = false;
            game.goToCharSelect('init', 'none').then(() => this.updateSelectGuide());
        }
    },

    // ---------------------------------------------------------------
    // 観戦（友人戦。2人まで）
    //   観戦する人は部屋番号で入り、何も操作できないが、2人の取組を見られる。
    //   部屋を作った側（host）が、観戦する人へ次のものを送る（仲介サーバー経由。js/online/netplay.js も）
    //     ・入ってきた時の今の様子（選ぶ画面にいれば spinit、取組の途中なら swait → 次の取組の始めに sbout）
    //     ・2人のやり取りのうち、画面を同じに進めるのに要るもの（fwd。どちらの側の物かを添える）
    //     ・取組の確定した入力（sin）と、ときどき状態（ssnap）
    //   観戦する側は、入った側（guest）と同じ見え方で、両方の側を「相手」として受け取って進める。
    // ---------------------------------------------------------------
    spectator: false,   // 観戦している側か
    specs: null,        // 部屋を作った側：観戦する人の一覧（印 → { phase: 'follow' | 'wait' }）
    specCount: 0,       // 観戦している人の数（画面の帯に出す）
    // 部屋を作った側から入った側へ送る通信のうち、観戦する人にも送るもの
    HOST_FWD: new Set(['sel', 'cpu', 'tsel', 'tcpu', 'fmode', 'fback', 'start', 'tstart', 'tsecret', 'final',
        'fmt', 'mirror', 'stageView', 'rules', 'who', 'resync']),
    // 入った側から届く通信のうち、観戦する人にも送るもの
    GUEST_FWD: new Set(['sel', 'cpu', 'tsel', 'tcpu', 'tsecret', 'who', 'fback', 'final']),

    /** 観戦で部屋に入る（部屋番号の欄の4けた目を入れた時） */
    watchRoom() {
        const code = (document.getElementById('net-join-code').value || '').replace(/\D/g, '');
        if (code.length !== 4) { this.setStatus('4けたの部屋番号を入れてください'); return; }
        this.leave();
        this.rulesReceived = false;
        this.pendingStartMsg = null;
        this.isHost = false;
        this.spectator = true;
        this.side = 'spec';
        this.room = code;
        this.specPhase = 'init';
        this.specWho = {};
        this.link = this.createLink(code, 'spec');
        this.setStatus(`部屋 ${code} に観戦で入っています…`);
        // 同じパソコンの試験では「部屋が無い」と教えてもらえないので、待っても様子が届かなければ知らせる
        const link = this.link;
        this.specFindTimer = setTimeout(() => {
            if (this.link === link && !this.connected) this.setStatus('部屋が見つかりません。番号を確かめてください');
        }, 6000);
    },

    // --- 部屋を作った側 ---

    /** 観戦する人が入ってきた */
    onSpecIn(sid) {
        if (!this.isHost || this.mode !== 'friend' || !this.link) return;
        if (!this.specs) this.specs = new Map();
        this.specs.set(sid, { phase: 'follow' });
        this.specCatchUp(sid);
        this.updateSpecFeed();
        this.sendSpecCount();
        settings.showToast(`観戦する人が入りました（観戦 ${this.specs.size}人）`);
    },

    onSpecOut(sid) {
        if (!this.specs || !this.specs.delete(sid)) return;
        this.updateSpecFeed();
        this.sendSpecCount();
    },

    /** 観戦する人の数を、入った側と観戦する人に知らせる */
    sendSpecCount() {
        this.specCount = this.specs ? this.specs.size : 0;
        this.paintConnBadge();
        if (!this.link) return;
        if (this.connected) this.link.send({ t: 'specn', n: this.specCount });
        if (this.specCount) this.link.specSend({ t: 'specn', n: this.specCount });
    },

    /** 取組の確定した入力を観戦する人へ送る仕組みを、観戦する人がいる時だけ動かす */
    updateSpecFeed() {
        if (typeof NetSim === 'undefined') return;
        const on = this.isHost && this.specs && this.specs.size > 0;
        NetSim.specFeed = on ? (m) => { if (this.link) this.link.specSend(m); } : null;
        NetSim.onBout = on ? (b) => this.onHostBout(b) : null;
    },

    /** 2人のやり取りを観戦する人へ（from：どちらの側の物か） */
    specForward(msg, from) {
        if (!this.isHost || !this.specs || !this.specs.size || !this.link || !this.link.specSend) return;
        this.link.specSend({ t: 'fwd', from, m: msg });
    },

    /** 入ってきた観戦する人へ、今の様子を送る（取組の途中なら、次の取組の始めに送る） */
    specCatchUp(sid) {
        const s = this.specs && this.specs.get(sid);
        if (!s) return;
        if (this.started) {
            s.phase = 'wait';
            this.link.specSend({ t: 'swait', v: this.NET_VERSION, names: this.specNames(), n: this.specs.size }, sid);
            return;
        }
        s.phase = 'follow';
        this.link.specSend(this.specInitMessage(), sid);
    },

    /** 取組の途中から待っていた観戦する人へ、選ぶ画面に戻った今の様子を送る */
    specResumeWaiting() {
        if (!this.specs || this.started) return;
        for (const [sid, s] of this.specs) if (s.phase === 'wait') this.specCatchUp(sid);
    },

    /** 取組が始まる時（NetSim.nextBout）：途中から待っていた観戦する人へ、この取組の様子を送る */
    onHostBout(bout) {
        if (!this.specs) return;
        let msg = null;
        for (const [sid, s] of this.specs) {
            if (s.phase !== 'wait') continue;
            if (!msg) msg = this.specBoutMessage(bout);
            this.link.specSend(msg, sid);
            s.phase = 'follow';
        }
    },

    /** 部屋名と番付・レート（左＝部屋を作った側、右＝入った側） */
    specNames() {
        const me = { name: this.myName() };
        if (typeof Shogo !== 'undefined') { const w = Shogo.wire(); if (w) me.shogo = w; }
        if (this.profile && this.player && this.player.registered) {
            me.single = this.rateBrief(this.profile.single || this.profile);
            me.team = this.rateBrief(this.profile.team);
        }
        const o = this.opponent;
        const them = o ? { name: o.name, single: o.single, team: o.team, shogo: o.shogo || undefined } : null;
        return this.side === 'p1' ? { p1: me, p2: them } : { p1: them, p2: me };
    },

    /** 力士を観戦する人へ渡す形に（自作の力士は中身ごと。身支度も） */
    specPick(id, side) {
        if (id === null || id === undefined) return null;
        if (id === RANDOM_CHAR_ID) return { id };
        const d = RIKISHI_DATA.find(x => x.id === id);
        if (!d) return null;
        const p = { id };
        if (typeof Dressing !== 'undefined') p.equip = side === this.side ? this.equipOfPick(id) : (Dressing.remoteEquip.get(id) || null);
        if (d.custom) {
            const rec = CustomRikishi.load().find(r => r.id === id);
            if (rec) p.custom = rec;
        } else if (d.remoteCustom && d.remoteRec) p.custom = d.remoteRec;
        return p;
    },

    /** 選ぶ画面にいる時の様子 */
    specInitMessage() {
        const st = game.state, tg = window.teamGame;
        return {
            t: 'spinit', v: this.NET_VERSION, bout: NetSim.bout, names: this.specNames(), n: this.specs ? this.specs.size : 0,
            rules: this.rulesMessage(), fmt: this.formatValues(), mirror: this.connected ? this.mirrorState() : null,
            modeChosen: !!this.modeChosen, teamMode: !!this.teamMode,
            chars: { p1: this.specPick(st.chars.p1, 'p1'), p2: this.specPick(st.chars.p2, 'p2') }, cpu: this.cpuState(),
            team: tg ? {
                p1: tg.state.teams.p1.map(id => this.specPick(id, 'p1')), p2: tg.state.teams.p2.map(id => this.specPick(id, 'p2')),
                slotCPU: tg.state.slotCPU, slotLevel: tg.state.slotLevel
            } : null
        };
    },

    /** 取組の始めの様子（途中から観戦する人が、この取組から一緒に見られるように） */
    specBoutMessage(bout) {
        const st = game.state, tg = window.teamGame;
        const team = !!(st.isTeamMode && tg);
        const ids = { p1: new Set([st.chars.p1]), p2: new Set([st.chars.p2]) };
        if (team) {
            const t = tg.state;
            ['p1', 'p2'].forEach(p => {
                [t.teams[p], t.teamSelection && t.teamSelection[p], t.kachinuki && t.kachinuki.lineup[p]]
                    .forEach(list => (list || []).forEach(id => ids[p].add(id)));
            });
            (t.boutHistory || []).forEach(h => { ids.p1.add(h.p1Id); ids.p2.add(h.p2Id); });
        }
        const picks = {};
        ['p1', 'p2'].forEach(p => { picks[p] = [...ids[p]].map(id => this.specPick(id, p)).filter(Boolean); });
        return {
            t: 'sbout', v: this.NET_VERSION, bout, names: this.specNames(), n: this.specs ? this.specs.size : 0,
            rules: this.rulesMessage(), fmt: this.formatValues(),
            bgm: (typeof SoundFX !== 'undefined' && SoundFX.onlineBgmFile) || null,
            stagePick: st.stagePick, chars: { p1: st.chars.p1, p2: st.chars.p2 }, cpu: this.cpuState(), picks,
            series: { current: st.current, wins: { ...st.wins }, inDecider: !!st.inDecider, deciderRound: st.deciderRound || 0 },
            lastRandom: (typeof Stages !== 'undefined' && Stages._lastRandom) || null,
            team: team ? JSON.parse(JSON.stringify(tg.state)) : null,
            cpuOverride: st.teamCPUOverride || null, teamRound: game.teamRound || 1
        };
    },

    // --- 観戦する側 ---

    /** 部屋を作った側から届いた通信 */
    onSpecMessage(m) {
        if (!m || !m.t || !this.spectator) return;
        if (m.t === 'part') {   // 小分けにして届いた通信：そろったら元の1通に戻す
            const p = this.specParts[m.id] || (this.specParts[m.id] = { n: m.n, got: 0, s: [] });
            if (p.s[m.i] !== undefined) return;
            p.s[m.i] = m.s;
            if (++p.got < p.n) return;
            delete this.specParts[m.id];
            let whole; try { whole = JSON.parse(p.s.join('')); } catch (e) { return; }
            this.onSpecMessage(whole);
            return;
        }
        if (typeof m.n === 'number') { this.specCount = m.n; this.paintConnBadge(); }
        switch (m.t) {
            case 'spinit':      // 選ぶ画面にいる：今の様子に合わせて、ここから一緒に見る
                if (!this.specJoin(m)) return;
                this.specApplyInit(m);
                return;
            case 'swait':       // 取組の途中：次の取組の始めまで待つ
                if (!this.specJoin(m)) return;
                this.specPhase = 'wait';
                this.specWho = m.names || {};
                this.paintConnBadge();
                this.specShowWait(true);
                return;
            case 'sbout':       // 取組の始め：途中から入った時は、ここから一緒に見る
                if (this.specPhase === 'wait') this.specLaunch(m);
                return;
            case 'specn':
                return;
            case 'sin':
            case 'ssnap':
                if (this.specPhase === 'follow') NetSim.receive(m);
                return;
            case 'fwd':
                this.specIncoming(m.from, m.m);
                return;
        }
    },

    /** はじめて様子が届いた時：版を確かめて、観戦を始める（版が違えば false） */
    specJoin(m) {
        if (this.connected) return true;
        clearTimeout(this.specFindTimer);
        if (m.v !== this.NET_VERSION) {
            this.setStatus('部屋を作った人とスモチャンの版が違うため観戦できません。最新の版にしてください');
            this.leave();
            return false;
        }
        this.connected = true;
        this.active = true;
        this.mode = 'friend';
        this.prepick = false;
        this.official = false;
        this.started = false;
        this.specQueue = [];
        this.specParts = this.specParts || {};
        this.specAtFinal = false;
        this.pendingTeamSecrets = [];
        this.setConnType(this.isLocalMode() ? 'local' : 'relay');
        NetSim.begin(game, 'spec', null);
        NetSim.spectate = true;
        NetSim.isHost = false;
        this.ensureSpecShield();
        this.syncBodyClasses();
        this.setStatus('');
        document.getElementById('friend-pop')?.classList.remove('active', 'create', 'join', 'watch');
        settings.showToast('観戦を始めました（操作はできません）');
        return true;
    },

    /** 選ぶ画面の様子に合わせる */
    specApplyInit(m) {
        this.specPhase = 'follow';
        this.specShowWait(false);
        this.specWho = m.names || {};
        NetSim.bout = m.bout || 0;
        if (m.rules) this.applyRules(m.rules);
        if (m.fmt) this.applyFormat({ vals: m.fmt });
        this.modeChosen = false;
        this.started = false;
        this.paintConnBadge();
        if (!m.modeChosen) {
            this.show('friendmode-screen', () => this.paintFriendMode());
            return;
        }
        this.teamMode = !!m.teamMode;
        document.getElementById('friend-screen')?.classList.remove('active');
        const done = this.chooseFriendMode(m.teamMode ? 'team' : 'single', true);
        const apply = () => {
            if (m.teamMode && m.team && window.teamGame) {
                ['p1', 'p2'].forEach(side => (m.team[side] || []).forEach((p, i) => {
                    const id = p ? this.adoptRemotePick(p) : null;
                    window.teamGame.selectTeamChar(side, i, id, { fromNet: true });
                    this.applySlotCpu(side, i, !!(m.team.slotCPU && m.team.slotCPU[side][i]), (m.team.slotLevel && m.team.slotLevel[side][i]) || 3);
                }));
            } else {
                ['p1', 'p2'].forEach(side => {
                    const p = m.chars && m.chars[side];
                    if (p) { const id = this.adoptRemotePick(p); if (id !== null) game.selectChar(side, id, { fromNet: true, silent: true }); }
                    if (m.cpu && m.cpu[side]) this.setCpu(side, m.cpu[side].on, m.cpu[side].level);
                });
            }
            if (m.mirror) this.applyMirror(m.mirror);
        };
        if (done && done.then) done.then(apply); else apply();
    },

    /** 取組の途中から入った人：届いた取組の始めの様子で、この取組から見始める */
    specLaunch(m) {
        this.specPhase = 'follow';
        this.specQueue = [];
        this.specAtFinal = false;
        this.specWho = m.names || this.specWho || {};
        if (m.rules) this.applyRules(m.rules);
        if (m.fmt) this.applyFormat({ vals: m.fmt });
        this.setMatchBgm(m.bgm);
        // 自作の力士は、この端末で使える番号に置きかえる
        const map = new Map();
        ['p1', 'p2'].forEach(side => (m.picks && m.picks[side] || []).forEach(p => {
            const id = this.adoptRemotePick(p);
            if (id !== null && id !== p.id) map.set(p.id, id);
        }));
        const R = id => map.has(id) ? map.get(id) : id;
        game.state.stagePick = m.stagePick;
        this.modeChosen = true;
        this.started = true;
        this.teamMode = !!m.team;
        if (m.team && window.teamGame) {
            const t = m.team;
            ['p1', 'p2'].forEach(p => {
                t.teams[p] = t.teams[p].map(R);
                if (t.teamSelection && t.teamSelection[p]) t.teamSelection[p] = t.teamSelection[p].map(R);
                if (t.kachinuki && t.kachinuki.lineup[p]) t.kachinuki.lineup[p] = t.kachinuki.lineup[p].map(R);
            });
            (t.boutHistory || []).forEach(h => { h.p1Id = R(h.p1Id); h.p2Id = R(h.p2Id); });
            t.isSecretPhase = false;
            Object.assign(window.teamGame.state, t);
            game.state.isTeamMode = true;
            game.state.teamCPUOverride = m.cpuOverride;
            game.teamRound = m.teamRound || 1;
        } else {
            game.state.isTeamMode = false;
            game.state.teamCPUOverride = null;
            if (m.cpu) ['p1', 'p2'].forEach(p => m.cpu[p] && this.setCpu(p, m.cpu[p].on, m.cpu[p].level));
        }
        game.state.chars.p1 = R(m.chars.p1);
        game.state.chars.p2 = R(m.chars.p2);
        // 勝ち数・優勝決定戦・ランダムの土俵の「前の一番」は、部屋を作った側の今の値（game.startGame で入れる）
        game.seriesOverride = { ...m.series, lastRandom: m.lastRandom };
        NetSim.bout = m.bout - 1;   // startMatch で1つ進んで、部屋を作った側と同じ番号になる
        this.specShowWait(false);
        Curtain.run(() => {
            document.querySelectorAll('.screen.active').forEach(s => s.classList.remove('active'));
            game.startGame();
        });
    },

    /** 2人のやり取りを受け取る（順番どおりに。優勝の画面より先に「再戦」などが届いたら、画面が出るまで待つ） */
    specIncoming(from, msg) {
        if (!msg || !msg.t) return;
        if (msg.t === 'who') { this.specOnWho(from, msg); return; }
        if (this.specPhase === 'wait') {
            if (msg.t === 'rules') this.applyRules(msg);
            return;
        }
        if (this.specPhase !== 'follow') return;
        this.specQueue.push([from, msg]);
        this.specDrain();
    },

    specDrain() {
        while (this.specQueue.length) {
            const [from, msg] = this.specQueue[0];
            if (msg.t === 'final' && !this.specAtFinal) {
                // 見ている取組がまだ終わっていない（少し遅れて見ている）。優勝の画面が出たら進める
                if (!this.specGateTimer) this.specGateTimer = setTimeout(() => { this.specGateTimer = null; this.specAtFinal = true; this.specDrain(); }, 30000);
                return;
            }
            this.specQueue.shift();
            this.msgFrom = from;
            try {
                if (msg.t === 'resync') NetSim.receive(msg);
                else this.onMessage(msg);
            } catch (e) { console.warn('観戦：届いた通信の処理に失敗', msg.t, e); }
            finally { this.msgFrom = null; }
        }
    },

    /** 優勝の画面が出た時（game.js・team_game.js から） */
    onFinalShown() {
        this.finalDone = false;
        if (!this.spectator) return;
        this.specAtFinal = true;
        clearTimeout(this.specGateTimer);
        this.specGateTimer = null;
        this.specDrain();
    },

    specOnWho(from, msg) {
        if (from !== 'p1' && from !== 'p2') return;
        this.specWho = this.specWho || {};
        this.specWho[from] = { name: this.cleanName(msg.name) || '名無し', single: this.rateBrief(msg.single), team: this.rateBrief(msg.team) };
        this.paintConnBadge();
        this.paintMatchPanels();
        if (document.getElementById('friendmode-screen')?.classList.contains('active')) this.paintFriendMode();
    },

    specPaintFriendMode() {
        const st = document.getElementById('friendmode-status');
        const note = document.getElementById('friendmode-note');
        const p2 = this.sideRoomName('p2');
        if (st) st.textContent = `観戦中：${this.sideRoomName('p1')} 対 ${p2 || '（相手を待っています）'}`;
        if (note) note.textContent = `${this.hostLabel()}がルール設定中…`;
    },

    /** 観戦中の覆い（画面を押しても何も起きない。取組の途中から入った時は「次の取組から」の知らせ） */
    ensureSpecShield() {
        if (document.getElementById('spec-shield')) return;
        const el = document.createElement('div');
        el.id = 'spec-shield';
        // 「観戦中　〇〇部屋 対 〇〇部屋　退出」は上の帯（js/ui/header.js）に出す
        el.innerHTML = `<div class="spec-wait"><div class="spec-wait-box">対戦の途中です。<br>次の取組から観戦できます。</div></div>`;
        document.body.appendChild(el);
    },

    specShowWait(on) {
        document.getElementById('spec-shield')?.classList.toggle('waiting', !!on);
    },

    /** 観戦をやめて遠隔の画面へ */
    specExit() {
        this.leave();
        this.reloadTo('expedition');
    },

    /** 対戦する2人のどちらかが帰った（部屋が閉じた） */
    onSpecEnd() {
        if (!this.spectator) return;
        if (!this.connected) { this.setStatus('部屋が閉じられました'); this.leave(); return; }
        settings.showToast('対戦が終わったため、観戦を終わります');
        this.leave();
        setTimeout(() => this.reloadTo('expedition'), 1500);
    },

    /** ページを閉じる・読み込み直す時は、相手に「出ました」と知らせる */
    initTestMode() {
        try { if (/[?&]nettest/.test(location.search)) document.body.classList.add('net-testmode'); } catch (e) {}
    },

    initPageHide() {
        window.addEventListener('pagehide', () => { this.closeLobby(); if (this.link) this.leave(); });
        // 観戦中はキー（コントローラも、キーとして届く）を受け付けない（Ctrl・F キーなどブラウザの操作は通す）
        const block = (e) => {
            if (!this.spectator || !this.connected) return;
            if (e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.key || '')) return;
            e.stopImmediatePropagation();
            if (e.cancelable) e.preventDefault();
        };
        window.addEventListener('keydown', block, true);
        window.addEventListener('keyup', block, true);
        // 友人戦：自分の側の CPU スイッチ・段位を変えたら相手に知らせる
        document.addEventListener('change', (e) => {
            const id = e.target && e.target.id;
            if (!id || !this.netFriend()) return;
            if (id === `cpu-toggle-${this.side}` || id === `cpu-level-${this.side}`) this.onCpuChanged();
            // 部屋を作った側が相撲形式を変えたら、入った側にも同じ値を見せる
            if (this.isHost && this.FMT_IDS.includes(id) && !this._applyingFmt) this.sendFormat(id);
        });
    },

    /** 遠隔の状態から、<body> の印をまとめて付け外しする（css はこの印で見た目を切り替える） */
    syncBodyClasses() {
        // toggle に undefined を渡すと「付け外しを入れ替える」動きになるので、必ず true / false にする
        const b = document.body.classList;
        const on = !!this.active;
        const conn = on && !!this.connected;
        b.toggle('online-mode', on);
        b.toggle('prepick-mode', on && !!this.prepick);
        b.toggle('official-mode', on && this.mode === 'official');   // 強さ50の制限は個人戦だけ
        b.toggle('net-official', on && !!this.official);
        // 自分がどちらの側か（左＝1P・右＝2P）。友人戦の相撲形式・曲は部屋を作った人だけが決める
        b.toggle('net-side-p1', conn && this.side === 'p1');
        b.toggle('net-side-p2', conn && this.side === 'p2');
        b.toggle('net-guest', conn && !this.isHost);
        b.toggle('net-friend', conn && this.mode === 'friend');
        b.toggle('net-spectator', conn && !!this.spectator);   // 観戦中（操作はできない）
        if (typeof AppHeader !== 'undefined') AppHeader.place();   // 観戦中は上の帯を出す
        this.lockFormat();
    }
};

Online.initPageHide();
Online.initTestMode();
Online.resumeAfterReload();
