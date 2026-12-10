/**
 * ステージ（土俵の仕掛け）
 *   normal  : ふつう
 *   ice     : 氷。止まろうとしても滑り、弾かれると遠くまで飛ぶ
 *   zabuton : 座布団。客席から座布団が飛んできて、当たるとよろける
 *   trampoline : トランポリン。土俵の左右に一つずつ置いてあり、踏むと大ジャンプする（寄りの最中も）。
 *             踏み切った時の勢いのまま空中を進み、相手の上に着地すると踏みつけてダメージ。
 *             土俵の外に着地すれば勇み足で負け
 *   seesaw  : シーソー。土俵が左右に傾き、重い方（力士がいる方）へ滑る。体が大きい（体重×2＋身長）ほどよく傾ける
 *
 * 遠征（オンライン対戦）の巻き戻しでも同じ結果になるよう、取組中に変わる値は
 * game.stageFx（数値と配列だけ）と力士の数値の項目に置く。乱数は Stages.rand を使う。
 */
const Stages = {
    KINDS: ['ice', 'zabuton', 'trampoline', 'seesaw'],
    NAMES: { normal: 'ふつう', ice: '氷', zabuton: '座布団', trampoline: 'トランポリン', seesaw: 'シーソー' },

    // --- 調整用の値 ---
    ICE_CARRY: 0.97,        // 氷：滑りの残り方（1に近いほど止まらない）。歩くのをやめても、しばらく滑って進む
    ICE_GAIN: 0.045,        // 氷：動いた分が滑りに乗る割合
    ICE_SLIDE: 0.6,         // 氷：滑りで余分に進む割合
    ICE_FRICTION: 0.9,      // 氷：弾かれた時の止まりにくさ（ふつうは 0.85）
    ZABUTON_GRAVITY: 0.35,
    ZABUTON_SLOW: 1.35,         // 座布団の飛ぶ遅さ（届くまでの時間を何倍にするか。軌道の形は同じ）
    ZABUTON_EVERY: [53, 113],   // 座布団が飛んでくる間隔（刻み）。前の1.5倍くらいの量
    ZABUTON_MAX: 4,             // 同時に飛んでいる座布団の数の上限
    ZABUTON_DMG: 4,
    ZABUTON_PUSH: 7,
    ZABUTON_STAGGER: 14,
    PAD_OFFSET: 260,        // トランポリン：土俵の真ん中から左右それぞれの台までの距離
    PAD_WIDTH: 90,          // トランポリン：台の幅
    PAD_PRESS_FRAMES: 8,    // トランポリン：踏み切った台がへこんだ絵（gimic_2）のままでいる長さ（フレーム）
    JUMP_POWER: 9,          // トランポリン：大ジャンプの強さ（上向きの速さ）
    JUMP_GRAVITY: 0.3,      // トランポリン：落ちる強さ（9 / 0.3 で約60刻み・高さ約135）
    JUMP_CARRY_MAX: 3.5,    // トランポリン：踏み切った勢いで空中を進む速さの上限（1刻み）
    FALL_CARRY_DECAY: 0.85, // トランポリン：頂点を過ぎてから、踏み切った勢いが1刻みごとに残る割合
    JUMP_SPEED_RATE: 0.1,   // トランポリン：ハヤサ1あたりの高さの増え方（ハヤサ10で1.5倍）
    STOMP_RANGE: 110,       // トランポリン：着地で相手を巻き込む距離
    STOMP_DMG: 6,           // トランポリン：踏みつけのダメージ（＋チカラ×0.5）
    STOMP_PUSH: 8,
    STOMP_STAGGER: 20,
    BUMP_AIR_MULT: 1.8,     // トランポリン：空中でぶつかった時、地上の正面衝突の何倍はじかれるか
    BUMP_COOLDOWN: 14,      // トランポリン：一度ぶつかってから、またぶつかるまでの刻み
    NO_CONTACT_HEIGHT: 70,  // トランポリン：高さがこれ以上違うと、ぶつからずに飛び越える
    SEESAW_MAX: 7,          // シーソー：最大の傾き（度）
    SEESAW_GAIN: 6,
    SEESAW_SWAY: 2.5,       // シーソー：誰もいなくても揺れる幅（度）
    SEESAW_SLIDE: 0.16,     // シーソー：1度あたりに滑る速さ

    /** 二人の端末で同じになる乱数（遠征中）／ふつうの乱数（それ以外） */
    rand(salt) {
        if (typeof NetSim !== 'undefined' && NetSim.online) return NetSim.detRandom(salt);
        return Math.random();
    },

    /** 土俵選択で選んだ土俵（'normal' / 各ステージ / 'random'） */
    readChoice(game) {
        // 遠征のランダムマッチ・公式戦は、いつもの土俵だけ
        if (typeof Online !== 'undefined' && Online.active && Online.mode !== 'friend') return 'normal';
        return this.valid(game.state.stagePick);
    },

    valid(v) { return (v === 'random' || this.NAMES[v]) ? v : 'normal'; },

    // ---------------------------------------------------------------
    // 土俵選択の画面（取組開始を押した後に出す）
    // ---------------------------------------------------------------
    pickDone: null,

    // スプシ（Stages シート）の ID と、ゲームの中の土俵の対応。カードの絵は assets/img/card の中
    CARD_ORDER: ['normal', 'ice', 'zabuton', 'trampoline', 'seesaw', 'random'],
    CARD_IMAGES: {
        normal: 'stagefutsu.png', ice: 'stagekori.png', zabuton: 'stagezabuton.png',
        trampoline: 'stagetramp.png', seesaw: 'stageseesaw.png', random: '../ui/random.png'
    },
    // スプシが読めない時のカードの中身
    CARD_DEFAULTS: {
        normal: { name: 'ふつう', type: 'マジメ', desc: '' },
        ice: { name: '氷', type: 'バラエティ', desc: '' },
        zabuton: { name: '座布団', type: 'バラエティ', desc: '' },
        trampoline: { name: 'トランポリン', type: 'バラエティ', desc: '' },
        seesaw: { name: 'シーソー', type: 'バラエティ', desc: '' },
        random: { name: 'ランダム', type: '', desc: '' }
    },

    /** 土俵カード1枚分の中身（スプシの行があればそれを使う） */
    cardInfo(kind) {
        const id = this.CARD_ORDER.indexOf(kind);
        const row = (typeof STAGE_DATA !== 'undefined' ? STAGE_DATA : []).find(d => d.id === id);
        const def = this.CARD_DEFAULTS[kind];
        return {
            name: (row && row.name) || def.name,
            type: row ? row.type : def.type,
            desc: row ? row.desc : def.desc,
            // スプシの画像欄に assets/img/card のファイル名があればそれを使い、無ければ決まった絵
            img: row && row.img ? row.img : this.CARD_IMAGES[kind]
        };
    },

    /** 説明文：スプシの <br> だけを改行にし、ほかは文字のまま出す */
    descHtml(text) {
        const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
        return String(text || '').split(/<br\s*\/?>/i).map(esc).join('<br>');
    },

    /** 土俵カード1枚を作る（同じ土俵のカードが2枚並ぶこともある） */
    makeCard(kind) {
        const c = this.cardInfo(kind);
        const fallback = 'assets/img/card/' + this.CARD_IMAGES[kind];
        const b = document.createElement('button');
        b.className = 'stage-card';
        b.dataset.stage = kind;
        b.innerHTML =
            `<div class="sc-mark"><span>陸</span></div>`
            + `<div class="sc-img"><img src="assets/img/card/${c.img}" alt=""></div>`
            + `<div class="sc-name"></div><div class="sc-type"></div>`
            + `<div class="sc-desc">${this.descHtml(c.desc)}</div>`;
        b.querySelector('.sc-name').textContent = c.name;
        b.querySelector('.sc-type').textContent = c.type;
        const img = b.querySelector('img');
        img.onerror = () => { img.onerror = null; img.src = fallback; };
        // 真ん中のカードを押すと決定、横のカードを押すとそのカードが真ん中に来る
        b.addEventListener('click', () => {
            if (this._swiped) return;
            const d = b._k - this.vcenter;
            if (d === 0) this.choose(kind);
            else this.rotate(d);
        });
        return b;
    },

    // ---------------------------------------------------------------
    // 手札のような並び：真ん中に1枚を大きく、左右に3枚ずつ暗く傾いたカード。
    // 6種類のカードを輪にして回すので、左右の端には同じカードが出ることもある。
    // 左右・ホイールで回すと、扇を回すように真ん中のカードが入れ替わる
    // ---------------------------------------------------------------
    vcenter: 0,           // 真ん中の場所の番号（回した分だけ増え減りする。カードの種類は 6 で割った余り）
    FAN_SHOW: 3,          // 左右に見せる枚数
    STEP_MS: 80,          // 2枚以上回す時、1枚ずつ回す間隔（端のカードを押した時、早く真ん中へ来るように短く）
    SCALES: [1.18, 0.74, 0.62, 0.52, 0.46],    // 真ん中から 0・1・2・3・4(見えない) 枚目の大きさ
    DARKS: [1, 0.62, 0.45, 0.32, 0.25],        // 明るさ
    // 真ん中から 0・1・2・3・4(見えない) 枚目の場所（横・下へのずれ）と傾き。となりのカードがよく見え、外ほど詰まる
    SLOT_X: [0, 310, 470, 590, 680],
    SLOT_Y: [0, 46, 120, 205, 290],
    SLOT_DEG: [0, 13, 24, 35, 45],
    CENTER_BOTTOM: 885,   // 真ん中のカードの下の端（1260×900 の枠の中の高さ）
    FRAME_INNER: 24,      // 画面の外枠の内側の線までの幅（css/base.css の #sumo-frame。スマホは外枠の位置が端末で変わるので --fi-t：js/core/config.js の touchFit）

    centerKind() {
        const n = this.CARD_ORDER.length;
        return this.CARD_ORDER[((this.vcenter % n) + n) % n];
    },

    /** 真ん中から d 枚横の場所の見た目（扇の上の位置・傾き・大きさ・明るさ） */
    slotStyle(d) {
        const a = Math.min(Math.abs(d), 4), sg = Math.sign(d);
        const x = sg * this.SLOT_X[a], y = this.SLOT_Y[a], deg = sg * this.SLOT_DEG[a];
        return {
            transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${deg}deg) scale(${this.SCALES[a]})`,
            z: String(10 - a), opacity: Math.abs(d) > this.FAN_SHOW ? '0' : '1', dark: this.DARKS[a]
        };
    },

    /**
     * カードを並べる。場所ごとにカードを置き、回す時はどのカードも1つずつとなりの場所へ動く。
     * 左右の一番外（見えない所）からカードが入ってきて、反対の外へ出たカードは片付ける
     */
    layoutCards(instant = false) {
        const grid = document.querySelector('#stage-pick .stage-pick-grid');
        if (!grid) return;
        if (instant) { grid.innerHTML = ''; this._cards = new Map(); }
        this._cards = this._cards || new Map();
        const n = this.CARD_ORDER.length, R = this.FAN_SHOW + 1;
        // 見えなくなったカードを片付ける
        this._cards.forEach((el, k) => {
            if (Math.abs(k - this.vcenter) > R) { el.remove(); this._cards.delete(k); }
        });
        for (let k = this.vcenter - R; k <= this.vcenter + R; k++) {
            let el = this._cards.get(k);
            const d = k - this.vcenter;
            const st = this.slotStyle(d);
            const apply = () => {
                el.style.transform = st.transform; el.style.zIndex = st.z; el.style.opacity = st.opacity;
                el.style.setProperty('--dark', String(st.dark));
            };
            if (!el) {
                // 新しく入るカード：その場所へ一瞬で置く（入る場所は見えない外側）
                el = this.makeCard(this.CARD_ORDER[((k % n) + n) % n]);
                el._k = k;
                el.style.transition = 'none';
                grid.appendChild(el);
                this._cards.set(k, el);
                apply();
                void el.offsetWidth;
                el.style.transition = '';
            } else apply();
            el.style.pointerEvents = Math.abs(d) > this.FAN_SHOW ? 'none' : '';
            el.classList.toggle('is-center', d === 0);
            el.classList.toggle('is-side', d !== 0);
        }
    },

    /** 真ん中のカードを step 枚ぶん横へ回す（+1 で右のカードが真ん中へ）。2枚以上は1枚ずつ順に回す */
    rotate(step) {
        if (!step) return;
        const dir = Math.sign(step);
        if (this.viewOnly) return;   // 入った側は見るだけ（部屋を作った側の動きに合わせる）
        const one = () => {
            this.vcenter += dir;
            this.layoutCards();
            this.notifyView(true);
            // コントローラ・キーの選択の色も、新しい真ん中のカードへ
            if (typeof MenuNav !== 'undefined' && MenuNav.paintButtons) MenuNav.paintButtons(MenuNav.buttonsOf('stagePick'));
        };
        clearTimeout(this._rotTimer);
        // 2枚以上回す時は、1枚ぶんの動きも速くする
        const grid = document.querySelector('#stage-pick .stage-pick-grid');
        if (grid) grid.classList.toggle('fast', Math.abs(step) > 1);
        one();
        let left = Math.abs(step) - 1;
        const next = () => { if (left-- > 0) { one(); this._rotTimer = setTimeout(next, this.STEP_MS); } };
        if (left > 0) this._rotTimer = setTimeout(next, this.STEP_MS);
    },

    /** マウスのホイールでも回す（続けて回した時に飛びすぎないよう、少し間を空ける） */
    onWheel(e) {
        e.preventDefault();
        const now = performance.now();
        if (now - (this._wheelAt || 0) < 160 || Math.abs(e.deltaY) + Math.abs(e.deltaX) < 4) return;
        this._wheelAt = now;
        this.rotate((Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX) > 0 ? 1 : -1);
    },

    /**
     * 見出しと真ん中のカードの高さを決める。
     * 「土俵選択」の文字から上の枠線までと、文字からカードの上の端までの空きを同じにする
     * （枠は画面に合わせて拡大縮小されるので、開くたび・画面の大きさが変わるたびに計り直す）
     */
    placePicker() {
        const el = document.getElementById('stage-pick');
        if (!el || !el.classList.contains('active')) return;
        const wrap = el.querySelector('.net-scaling-wrapper');
        const title = el.querySelector('.stage-pick-title');
        const grid = el.querySelector('.stage-pick-grid');
        const wr = wrap.getBoundingClientRect();
        const s = wr.height / 900 || 1;
        const titleH = title.getBoundingClientRect().height / s;            // 枠の中の高さ
        const cardH = 600 * this.SCALES[0];
        const cardTop = this.CENTER_BOTTOM - cardH;                           // 真ん中のカードの上の端
        // (枠の上 + s×見出しの上 − 外枠の線) = s×(カードの上 − 見出しの下) を見出しの上について解く
        const tt = (s * (cardTop - titleH) - wr.top + (document.body.classList.contains('touch-mode') ? (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--fi-t')) || 22) : this.FRAME_INNER)) / (2 * s);
        title.style.top = Math.max(0, tt).toFixed(1) + 'px';
        grid.style.top = (cardTop + (cardH - 600) / 2).toFixed(1) + 'px';
    },

    /** 相撲形式の「ランダムステージ」「バラエティステージ」（団体戦は団体戦の相撲形式） */
    pickerFlags() {
        const team = !!document.getElementById('team-select-screen')?.classList.contains('active');
        const box = id => document.getElementById((team ? 'team-' : '') + id);
        return {
            random: !!box('random-stage-check')?.checked,
            variety: box('variety-stage-check') ? box('variety-stage-check').checked : true
        };
    },

    /** マジメなステージ（スプシのタイプが「マジメ」のもの） */
    seriousKinds() {
        const list = this.CARD_ORDER.filter(k => k !== 'random' && this.cardInfo(k).type === 'マジメ');
        return list.length ? list : ['normal'];
    },

    /**
     * 土俵選択を出す。選んだら game.state.stagePick に入れて onPick を呼ぶ。戻るなら何もしない。
     * 相撲形式で「バラエティステージ」を切っていればマジメなステージ、
     * 「ランダムステージ」を入れていればランダムで、選ぶ画面を出さずにすぐ始める
     */
    openPicker(onPick) {
        const flags = this.pickerFlags();
        if (!flags.variety) {
            const list = this.seriousKinds();
            game.state.stagePick = list[flags.random ? Math.floor(Math.random() * list.length) : 0];
            onPick(); return;
        }
        if (flags.random) { game.state.stagePick = 'random'; onPick(); return; }

        const el = document.getElementById('stage-pick');
        if (!el) { onPick(); return; }
        if (!this.pickBound) {
            this.pickBound = true;
            el.querySelector('.stage-pick-back').addEventListener('click', () => this.closePicker());
            el.addEventListener('wheel', e => this.onWheel(e), { passive: false });
            // 指（やマウス）で左右になぞると回る。なぞった後の「押した」ではカードを選ばない
            el.addEventListener('pointerdown', e => { this._swipe = { x: e.clientX, y: e.clientY }; this._swiped = false; });
            el.addEventListener('pointerup', e => {
                const s = this._swipe; this._swipe = null;
                if (!s) return;
                const dx = e.clientX - s.x, dy = e.clientY - s.y;
                if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) {
                    this._swiped = true;
                    this.rotate(dx < 0 ? 1 : -1);
                    setTimeout(() => { this._swiped = false; }, 0);
                }
            });
            window.addEventListener('resize', () => this.placePicker());
        }
        this.pickDone = onPick;
        // 前に選んだ土俵を真ん中にして開く
        const at = this.CARD_ORDER.indexOf(this.valid(game.state.stagePick));
        this.vcenter = at >= 0 ? at : 0;
        // 力士選択の画面の上に、土俵選択の画面を重ねて出す（幕で切り替える）
        this.swapScreen(() => { el.classList.add('active'); this.layoutCards(true); this.placePicker(); });
        this.notifyView(true);
    },

    // --- 友人戦：部屋を作った側の土俵選択を、入った側にも見せる ---
    viewOnly: false,
    /** 部屋を作った側：開いた・回した・閉じたを入った側へ知らせる */
    notifyView(open) {
        if (this.viewOnly || typeof Online === 'undefined' || !Online.netFriend() || !Online.isHost) return;
        Online.link.send({ t: 'stageView', open, v: this.vcenter });
    },
    /** 入った側：部屋を作った側の土俵選択を、見るだけで出す（open が false なら閉じる） */
    showView(open, v) {
        const el = document.getElementById('stage-pick');
        if (!el) return;
        if (!open) {
            if (this.viewOnly && el.classList.contains('active')) el.classList.remove('active');
            this.viewOnly = false; el.classList.remove('view-only');
            return;
        }
        if (typeof v === 'number') this.vcenter = v;
        if (!el.classList.contains('active')) {
            this.viewOnly = true; this.pickDone = null;
            el.classList.add('view-only');
            this.swapScreen(() => { el.classList.add('active'); this.layoutCards(true); this.placePicker(); });
        } else this.layoutCards();
    },

    /** 画面の切り替え（幕があれば幕を通す） */
    swapScreen(swap) {
        if (typeof Curtain !== 'undefined' && Curtain.run) Curtain.run(swap);
        else swap();
    },

    isPickerOpen() { return !!document.getElementById('stage-pick')?.classList.contains('active'); },

    /** 戻る：力士選択の画面へ（幕を通す） */
    closePicker() {
        const el = document.getElementById('stage-pick');
        this.pickDone = null;
        if (this.viewOnly) return;
        this.notifyView(false);
        if (el && el.classList.contains('active')) this.swapScreen(() => el.classList.remove('active'));
    },

    /** 真ん中のカードで決める */
    chooseCenter() { this.choose(this.centerKind()); },

    choose(kind) {
        const done = this.pickDone;
        if (!done) return;
        game.state.stagePick = this.valid(kind);
        // 選んだらそのまま取組へ（取組の画面への切り替えは取組の側が行う）
        this.pickDone = null;
        document.getElementById('stage-pick')?.classList.remove('active');
        this.notifyView(false);
        done();
    },

    /** 取組の初めに、その一番のステージを決めて仕掛けを並べる */
    setup(game) {
        const choice = game.state.stageChoice || 'normal';
        let kind = choice;
        if (choice === 'random') {
            // ランダムは一番ごとに決め直し、前の一番と同じステージにはしない（団体戦でも毎取組変わる）
            const pool = this.KINDS.filter(k => k !== this._lastRandom);
            kind = pool[Math.floor(this.rand(9001) * pool.length) % pool.length];
            this._lastRandom = kind;
        } else this._lastRandom = null;
        const fx = { kind, t: 0, tilt: 0, timer: 0, seq: 0, items: [], pads: [] };
        if (kind === 'zabuton') fx.timer = 1;   // 取組が始まったらすぐ1枚目を投げる
        if (kind === 'trampoline') {
            // 土俵の左右に一つずつ、真ん中からの距離をそろえて置く
            const c = cfg('SYSTEM.CENTER_X', 600);
            fx.pads = [{ x: c - this.PAD_OFFSET, w: this.PAD_WIDTH }, { x: c + this.PAD_OFFSET, w: this.PAD_WIDTH }];
        }
        game.stageFx = fx;
        [game.p1, game.p2].forEach(p => { p.iceV = 0; p.jz = 0; p.jv = 0; p.jvx = 0; p.bumpCd = 0; });
        this.render(game, true);
    },

    kind(game) { return game.stageFx ? game.stageFx.kind : 'normal'; },

    /** 宙に浮いているか（トランポリン）。浮いている間は土俵の外に出ても、まだ負けではない */
    airborne(game, p) { return (p.jz || 0) > 0; },   // トランポリンのほか、技能「走り幅跳び」でも跳ぶ

    /** 二人の高さが、ぶつからないほど違うか（体に触れない高さ） */
    heightApart(a, b) { return Math.abs((a.jz || 0) - (b.jz || 0)) >= this.NO_CONTACT_HEIGHT; },

    /** 二人の高さが大きく違えば、ぶつからずに飛び越える（トランポリン） */
    noContact(game) {
        // 寄りのまま二人で跳んでいる時は、ふだんどおり（組んだまま）
        if (game.grapple.active) return false;
        return (game.p1.jz || 0) > 0 || (game.p2.jz || 0) > 0;
    },

    /**
     * 二人とも土俵の外にいる時、より外側にいる方を返す（トランポリンで組んだまま場外に着地した時の判定）。
     * 同じ側の外なら真ん中から遠い方。左右別々の外に出ていたり、まったく同じ位置なら null（同体）
     */
    outerOf(game, a, b) {
        const c = cfg('SYSTEM.CENTER_X', 600);
        const da = (a.x + 65) - c, db = (b.x + 65) - c;
        if (Math.sign(da) !== Math.sign(db) || Math.abs(da) === Math.abs(db)) return null;
        return Math.abs(da) > Math.abs(db) ? a : b;
    },

    /** 弾かれた時の止まり方（氷は止まりにくい） */
    friction(game, base) { return this.kind(game) === 'ice' ? this.ICE_FRICTION : base; },

    /**
     * 1刻み分の仕掛けの計算（simStep の中、力士が動いた後に呼ぶ）
     *   x0 : この刻みで動く前の二人の位置 [p1, p2]
     */
    step(game, x0) {
        const fx = game.stageFx;
        if (!fx || game.state.processingEnd) return;
        const players = [game.p1, game.p2];
        const footX = p => p.x + 65;
        // 技能「走り幅跳び」の力士がいれば、どの土俵でも空中の計算をする（トランポリンは下でまとめて）
        const jumper = typeof Skills !== 'undefined' && players.some(p => Skills.has(p, '走り幅跳び'));
        if (fx.kind !== 'trampoline' && jumper) this.airStep(game, x0, fx, false);
        players.forEach(p => { if (fx.kind !== 'trampoline') p.jumpReq = false; });
        if (fx.kind === 'normal') return;
        fx.t++;

        if (fx.kind === 'ice') {
            players.forEach((p, i) => {
                if (game.grapple.active) { p.iceV = (p.iceV || 0) * 0.9; return; }
                // 弾かれて動いた分は滑りに乗せない（乗せると、チカラの差が大きい時に一発で土俵の外まで滑るため）。
                // 滑るのは自分で歩いた分だけ。弾かれた時の滑りやすさは ICE_FRICTION だけで出す
                const knocked = p.cooldown > 0 || p.rebound !== 0;
                const dx = knocked ? 0 : p.x - x0[i];
                p.iceV = (p.iceV || 0) * this.ICE_CARRY + dx * this.ICE_GAIN;
                p.x += p.iceV * this.ICE_SLIDE;
            });
        }

        else if (fx.kind === 'zabuton') {
            if (--fx.timer <= 0) {
                const [lo, hi] = this.ZABUTON_EVERY;
                fx.timer = lo + Math.floor(this.rand(100 + fx.seq) * (hi - lo));
                if (fx.items.length < this.ZABUTON_MAX) this.throwZabuton(game, fx, footX);
                fx.seq++;
            }
            fx.items = fx.items.filter(z => {
                z.x += z.vx; z.y += z.vy; z.vy -= (z.g || this.ZABUTON_GRAVITY);
                if (z.y < -20) return false;   // 床に落ちた
                if (z.y > 150) return true;    // 頭より高いところを飛んでいる間は当たらない
                for (const p of players) {
                    if (Math.abs(z.x - footX(p)) >= 55) continue;
                    // いなしている力士は、座布団をかわす（いなし成功の音。ダメージなし）
                    if ((p.inashiTimer || 0) > 0) {
                        if (!z.dodged && typeof SoundFX !== 'undefined') { SoundFX.updateInashi(p.id, false, true); SoundFX.playTone('parry'); }
                        z.dodged = 1;
                        continue;
                    }
                    this.hitZabuton(game, p, z); return false;
                }
                return true;
            });
        }

        else if (fx.kind === 'trampoline') {
            this.airStep(game, x0, fx, true);
        }

        else if (fx.kind === 'seesaw') {
            const c = cfg('SYSTEM.CENTER_X', 600);
            let torque = 0;
            // 体の表面積が大きいほど傾ける：体重スコア×2＋身長スコア×1（体重3・身長3の 9 で、前と同じ 0.96）
            const area = p => {
                const b = p.baseStats || {};
                return ((b.weight || 3) * 2 + (b.height || 3)) / 9 * 0.96;
            };
            players.forEach(p => { torque += area(p) * (footX(p) - c) / 485; });
            // ゆらゆら揺れる（Math.sin はブラウザで答えがわずかに違うことがあるので、足し算・掛け算だけの波にする）
            const ph = (fx.t % 360) / 90;                       // 0〜4
            const tri = ph < 1 ? ph : ph < 3 ? 2 - ph : ph - 4; // -1〜1 の三角の波
            const sway = this.SEESAW_SWAY * tri * (2 - Math.abs(tri));   // 角を丸める
            const target = Math.max(-this.SEESAW_MAX, Math.min(this.SEESAW_MAX, torque * this.SEESAW_GAIN + sway));
            fx.tilt += (target - fx.tilt) * 0.03;
            const slide = fx.tilt * this.SEESAW_SLIDE;
            players.forEach(p => { p.x += slide; });
        }
    },

    /**
     * 空中の計算（トランポリンの台・技能「走り幅跳び」）。跳ぶ・落ちる・着地で踏みつける・空中でぶつかる
     *   usePads : トランポリンの台を踏んだら跳ぶ（トランポリンの土俵の時だけ）
     */
    airStep(game, x0, fx, usePads) {
        const players = [game.p1, game.p2];
        const footX = p => p.x + 65;
        {
            const onPad = p => usePads && fx.pads.some(s => Math.abs(footX(p) - s.x) < s.w / 2);
            // ハヤサが高いほど高く跳ぶ（ハヤサ5で基準の高さ、10で1.5倍）。高さは速さの2乗に比例するので平方根をとる
            const jumpPower = spd => this.JUMP_POWER * Math.sqrt(Math.max(0.5, 1 + (spd - 5) * this.JUMP_SPEED_RATE));
            const speedOf = p => ((p.baseStats && p.baseStats.speed) || 5) + (p.sk_speed || 0);
            const launch = (p, dx, power) => {
                // 踏み切った時の動きが、そのまま空中を進む勢いになる
                p.jvx = Math.max(-this.JUMP_CARRY_MAX, Math.min(this.JUMP_CARRY_MAX, dx));
                p.jv = power;
                p.jz = p.jv;
            };
            const grounded = p => (p.jz || 0) <= 0;
            // 台のへこみ（見た目だけ）：踏み切った台は少しの間へこんだ絵（gimic_2）にする
            fx.padPress = (fx.padPress || fx.pads.map(() => 0)).map(n => Math.max(0, n - 1));
            const press = p => { if (!usePads) return; fx.pads.forEach((s, k) => { if (Math.abs(footX(p) - s.x) < s.w / 2) fx.padPress[k] = this.PAD_PRESS_FRAMES; }); };
            const landed = [];
            // 寄りの最中：二人のどちらかが台を踏んだら、組んだまま二人で大ジャンプ（高さは二人のハヤサの平均）
            if (game.grapple.active && grounded(game.p1) && grounded(game.p2) && (onPad(game.p1) || onPad(game.p2))) {
                const power = jumpPower((speedOf(game.p1) + speedOf(game.p2)) / 2);
                players.forEach((p, i) => { press(p); launch(p, p.x - x0[i], power); });
            } else {
                players.forEach((p, i) => {
                    const dx = p.x - x0[i];
                    if (!grounded(p)) {
                        // 空中：跳び始めから地上と同じように動かせる。
                        // そこへ踏み切った時の勢いが上乗せされ、頂点を過ぎたらその勢いはすぐ抜ける
                        if (p.jv <= 0) p.jvx *= this.FALL_CARRY_DECAY;
                        p.x += p.jvx;
                        p.jv -= this.JUMP_GRAVITY;
                        p.jz += p.jv;
                        // トランポリンで宙にいる時の走り幅跳び：今の上向きの勢いに、ジャンプの勢いを重ねる（宙では1回だけ）
                        if (p.jumpReq && usePads && !p.airJumped && !game.grapple.active) {
                            p.jv = Math.max(p.jv, 0) + jumpPower(speedOf(p));
                            p.jvx = Math.max(-this.JUMP_CARRY_MAX, Math.min(this.JUMP_CARRY_MAX, p.jvx + dx));
                            p.airJumped = true;
                        }
                        if (p.jz <= 0) { p.jz = 0; p.jv = 0; p.jvx = 0; p.airJumped = false; landed.push(i); }
                    } else if (!game.grapple.active && (onPad(p) || p.jumpReq)) {
                        if (onPad(p)) press(p);
                        launch(p, dx, jumpPower(speedOf(p)));
                    }
                    p.jumpReq = false;
                });
            }
            // 着地した所に相手がいれば踏みつける（組み合っている相手は踏まない）
            let stomped = false;
            if (!game.grapple.active) landed.forEach(i => {
                const p = players[i], opp = players[1 - i];
                if ((opp.jz || 0) < this.NO_CONTACT_HEIGHT / 2 && Math.abs(p.x - opp.x) < this.STOMP_RANGE) {
                    // 下の相手がいなしを構えていれば、踏まれずにいなす
                    if ((opp.inashiTimer || 0) > 0 && !((p.inashiTimer || 0) > 0) && game.triggerInashiSuccess) { game.triggerInashiSuccess(opp, p); if (game.checkWin) game.checkWin(); }
                    else this.stomp(game, p, opp);
                    stomped = true;
                }
            });
            // 空中でぶつかったら、互いにはじかれる
            players.forEach(p => { if ((p.bumpCd || 0) > 0) p.bumpCd--; });
            if (!stomped && !game.grapple.active) this.bump(game);
        }
    },


    /**
     * トランポリン：どちらかが宙にいて、横も高さも近ければ、ぶつかって互いにはじかれる。
     * 宙にいる側は反対向きへ飛ばされ、地上にいる側は押し戻されて少しよろける
     */
    bump(game) {
        const a = game.p1, b = game.p2;
        const za = a.jz || 0, zb = b.jz || 0;
        if (za <= 0 && zb <= 0) return;                                   // 二人とも地上：ふだんの押し合い
        if ((a.bumpCd || 0) > 0 || (b.bumpCd || 0) > 0) return;
        const hit = contactDist(a, b);
        if (Math.abs(a.x - b.x) >= hit || Math.abs(za - zb) >= this.NO_CONTACT_HEIGHT) return;
        // 宙でぶつかった時も、いなしを構えている側がいれば、はじき合わずにいなしが決まる（地上の game.physics と同じ）
        const inaA = (a.inashiTimer || 0) > 0, inaB = (b.inashiTimer || 0) > 0;
        if (inaA !== inaB && game.triggerInashiSuccess) {
            const [d, o] = inaA ? [a, b] : [b, a];
            a.bumpCd = b.bumpCd = this.BUMP_COOLDOWN;
            game.triggerInashiSuccess(d, o);
            if (game.checkWin) game.checkWin();
            return;
        }
        const dir = (b.x - a.x) >= 0 ? 1 : -1;                            // a から見た b の向き
        // 重なった分を離す
        const mid = (a.x + b.x) / 2;
        a.x = mid - dir * hit / 2;
        b.x = mid + dir * hit / 2;
        // 地上の正面衝突（game.physics の「両者が押した時」）と同じはじかれ方・ダメージ
        const sa = a.getStats(b), sb = b.getStats(a), k = 3;
        const rbVel = cfg('ACTION.REBOUND_VELOCITY', 8);
        const rate = cfg('DAMAGE.CLASH_POWER_RATE', 0.5);
        const wait = cfg('STAMINA.RECOVERY_DELAY', 200);
        const push = (p, away, mine, theirs) => {
            // 宙にいる側は、地上の正面衝突より大きくはじかれる
            const mult = (p.jz || 0) > 0 ? this.BUMP_AIR_MULT : 1;
            p.rebound = away * ((theirs.power + k) / (mine.power + k)) * rbVel * mult;
            p.cooldown = Math.max(p.cooldown || 0, cfg('ACTION.COOLDOWN_TIME', 10));
            p.jvx = 0;                                  // 空中の勢いは消して、はじかれた向きへ
            p.isPushing = false; p.isCharging = false;
            p.bumpCd = this.BUMP_COOLDOWN;
            const dmg = (p.stamina <= 1) ? 0 : theirs.power * rate;
            if (dmg > 0) {
                p.stamina -= dmg; p.maxStamina -= dmg; p.recoveryDelay = wait;
                game.ui.showDamage(p, dmg);
            }
        };
        push(a, -dir, sa, sb);
        push(b, dir, sb, sa);
        if (typeof SoundFX !== 'undefined') SoundFX.playHit(false);
        if (game.ui && game.ui.fx) game.ui.fx(a, b, 'col');
    },

    /** トランポリン：p が opp の上に着地した */
    stomp(game, p, opp) {
        const power = (p.baseStats && p.baseStats.power) || 5;
        const dmg = Math.round((this.STOMP_DMG + power * 0.5) * 10) / 10;
        if (opp.stamina > 1) {
            opp.stamina = Math.max(0.5, opp.stamina - dmg);
            opp.recoveryDelay = Math.max(opp.recoveryDelay || 0, cfg('STAMINA.RECOVERY_DELAY', 200));
            game.ui.showDamage(opp, dmg, 'crit');
        }
        const dir = opp.x >= p.x ? 1 : -1;
        opp.rebound = dir * this.STOMP_PUSH;
        opp.cooldown = Math.max(opp.cooldown || 0, this.STOMP_STAGGER);
        opp.isPushing = false; opp.isCharging = false;
        opp.jvx = 0;
        // 踏まれて土俵を割ったら勇み足ではなく、踏んだ側の勝ち（突き出し）
        game.lastHit = 'thrust';
        if (typeof SoundFX !== 'undefined') SoundFX.playThud();
    },

    /**
     * 座布団を投げる。投げ方はいろいろ：
     *   arc   … 客席から山なりに（ふつう）
     *   fast  … 低く速く、まっすぐ気味に
     *   lob   … 高く大きな山なりで、ゆっくり
     *   drop  … 真上から降ってくる
     *   volley… 2〜3枚をまとめて（少しずつ違う所へ）
     */
    throwZabuton(game, fx, footX) {
        const r = n => this.rand(fx.seq * 7 + n);
        const roll = r(1);
        const kind = roll < 0.34 ? 'arc' : roll < 0.52 ? 'fast' : roll < 0.68 ? 'lob' : roll < 0.84 ? 'drop' : 'volley';
        const target = r(2) < 0.5 ? game.p1 : game.p2;
        const fromLeft = r(3) < 0.5;
        const push = (tx, T, y0, yt, g, x0) => {
            if (fx.items.length >= this.ZABUTON_MAX) return;
            T = Math.round(T * this.ZABUTON_SLOW); g = g / (this.ZABUTON_SLOW * this.ZABUTON_SLOW);
            const x = x0 !== undefined ? x0 : (fromLeft ? -60 : 1260);
            const vy = (yt - y0 + 0.5 * g * T * T) / T;
            // s：回る向きと速さ（見た目だけ）
            fx.items.push({ id: fx.seq * 4 + fx.items.length, x, y: y0, vx: (tx - x) / T, vy, g, s: (r(9 + fx.items.length) < 0.5 ? -1 : 1) * (0.7 + r(11) * 0.9) });
        };
        const aim = (spread) => footX(target) + (r(4) - 0.5) * spread;
        if (kind === 'arc') push(aim(80), 45 + Math.floor(r(5) * 25), 300, 70, this.ZABUTON_GRAVITY);
        else if (kind === 'fast') push(aim(60), 26 + Math.floor(r(5) * 10), 150, 80, 0.12);
        else if (kind === 'lob') push(aim(120), 80 + Math.floor(r(5) * 25), 340, 70, 0.45);
        else if (kind === 'drop') {
            const tx = aim(70);
            push(tx, 40 + Math.floor(r(5) * 15), 560, 70, 0.4, tx + (r(6) - 0.5) * 60);
        } else {
            const n = 2 + (r(7) < 0.5 ? 1 : 0);
            for (let k = 0; k < n; k++) push(footX(target) + (k - (n - 1) / 2) * 90 + (r(20 + k) - 0.5) * 30, 48 + k * 7, 300, 70, this.ZABUTON_GRAVITY);
        }
    },

    hitZabuton(game, p, z) {
        const dmg = this.ZABUTON_DMG;
        if (p.stamina > 1) {
            p.stamina = Math.max(0.5, p.stamina - dmg);
            game.ui.showDamage(p, dmg);
        }
        // HP1 の時は、HP1 でいなしに失敗した時と同じだけひるむ（js/game/game.js の handleInashi の pendingStun）
        if (p.stamina <= 1 && !game.grapple.active) {
            if (!(p.stun > 0)) p.plainStun = true;   // いなしを外した時と同じく、色は変えずに揺らすだけ
            p.stun = Math.max(p.stun || 0, 120);
            p.isPushing = false; p.isCharging = false;
        }
        // 組み合っている間は崩れない（痛いだけ）
        if (!game.grapple.active && p.cooldown <= 0) {
            p.rebound = Math.sign(z.vx || 1) * this.ZABUTON_PUSH;
            p.cooldown = this.ZABUTON_STAGGER;
            p.isPushing = false; p.isCharging = false;
        }
        if (typeof SoundFX !== 'undefined') SoundFX.playHit(false);
    },

    // ---------------------------------------------------------------
    // 見た目（計算には関わらない）
    // ---------------------------------------------------------------
    els: null,

    ensureEls() {
        const stage = document.getElementById('stage');
        if (!stage) return null;
        if (this.els && this.els.stage === stage) return this.els;
        const ground = stage.querySelector('.ground-area');
        // 俵の輪の絵を、土俵を割る位置（シートの RING_EDGE_LEFT / RIGHT）に合わせる（css/battle.css）
        if (ground) {
            ground.style.setProperty('--ring-l', cfg('GAME_RULES.RING_EDGE_LEFT', 115) + 'px');
            ground.style.setProperty('--ring-r', cfg('GAME_RULES.RING_EDGE_RIGHT', 1085) + 'px');
        }
        // 氷の土俵のつや（css/battle.css の .ice-shine。氷の時だけ見える）
        if (ground && !ground.querySelector('.ice-shine')) { const sh = document.createElement('div'); sh.className = 'ice-shine'; ground.prepend(sh); }
        const pivot = document.createElement('div'); pivot.className = 'seesaw-pivot';
        stage.appendChild(pivot);
        this.els = { stage, ground, pivot, zabuton: new Map(), pads: [] };
        return this.els;
    },

    /** 毎フレームの描画（game の描画の後に呼ぶ） */
    render(game, reset) {
        const e = this.ensureEls();
        if (!e) return;
        const fx = game.stageFx || { kind: 'normal', items: [], pads: [], tilt: 0 };
        this.KINDS.forEach(k => e.stage.classList.toggle('stage-' + k, fx.kind === k));

        // トランポリンの台
        const pads = fx.kind === 'trampoline' ? (fx.pads || []) : [];
        const padKey = JSON.stringify(pads);
        if (reset || e.padKey !== padKey) {
            e.pads.forEach(el => el.remove());
            e.pads = pads.map(s => {
                const el = document.createElement('div');
                el.className = 'tramp-pad';
                el.style.left = `${s.x - s.w / 2}px`;
                el.style.width = `${s.w}px`;
                e.ground.appendChild(el);
                return el;
            });
            e.padKey = padKey;
        }
        // 人が乗っている（地上で台の上にいる）か、踏み切った直後はへこんだ絵、跳んだら元の絵
        e.pads.forEach((el, k) => {
            const s = pads[k];
            const on = [game.p1, game.p2].some(p => (p.jz || 0) <= 0 && Math.abs(p.x + 65 - s.x) < s.w / 2);
            el.classList.toggle('pressed', on || ((fx.padPress && fx.padPress[k]) || 0) > 0);
        });

        // 座布団
        const alive = new Set();
        // 勝負がついたら、宙に残った座布団は消す
        (fx.kind === 'zabuton' && !game.state.processingEnd ? fx.items : []).forEach(z => {
            alive.add(z.id);
            let el = e.zabuton.get(z.id);
            if (!el) {
                el = document.createElement('div');
                el.className = 'zabuton';
                e.stage.appendChild(el);
                e.zabuton.set(z.id, el);
            }
            el.style.left = `${z.x - 33}px`;
            el.style.bottom = `${35 + z.y}px`;
            el.style.rotate = `${((z.x + z.y) * (z.s || 0.9)) % 360}deg`;
        });
        e.zabuton.forEach((el, id) => { if (!alive.has(id)) { el.remove(); e.zabuton.delete(id); } });

        // シーソー：土俵を傾け、力士を土俵の上の高さに合わせる
        const tilt = fx.kind === 'seesaw' ? fx.tilt : 0;
        e.ground.style.rotate = tilt ? `${tilt}deg` : '';
        const c = cfg('SYSTEM.CENTER_X', 600);
        const tan = Math.tan(tilt * Math.PI / 180);
        // トランポリン：跳んでいる高さだけ上に描く。勝負がついた時に空中にいたら、そこから落ちていく（見た目だけ）
        // 技能「走り幅跳び」の力士がいれば、どの土俵でも跳んだ高さを描く
        const tramp = fx.kind === 'trampoline' || (typeof Skills !== 'undefined' && [game.p1, game.p2].some(p => Skills.has(p, '走り幅跳び')));
        [game.p1, game.p2].forEach(p => {
            if (!p.el) return;
            let h = 0;
            if (tramp && !game.state.processingEnd) { h = p.jz || 0; p._fallZ = undefined; }
            else if (tramp) {
                if (p._fallZ === undefined) { p._fallZ = p.jz || 0; p._fallV = Math.min(0, p.jv || 0); }
                if (p._fallZ > 0) { p._fallV -= 0.5; p._fallZ = Math.max(0, p._fallZ + p._fallV); }
                h = p._fallZ;
            }
            // シーソー：勝負がついた時に板の外（境界線の外）にいたら、下へ落ちていく（見た目だけ）
            let drop = 0;
            // 必殺技のとどめで飛ばされている間（p.flightAnim：js/ui/ui.js）は落とさず、着地して止まってから落とす
            if (fx.kind === 'seesaw' && game.state.processingEnd && game.isOutOfRing && game.isOutOfRing(p)) {
                // 投げのとどめは、着地の瞬間から止まらずにそのまま落ちる（落ちてきた勢いを引き継ぐ）
                const landed = p.flightKind === 'throw' && p.flightLandAt && performance.now() >= p.flightLandAt;
                if (!p.flightAnim || landed) {
                    if (landed && !p._dropY) p._dropV = 6;
                    p._dropV = (p._dropV || 0) + 0.6;
                    p._dropY = Math.min(800, (p._dropY || 0) + p._dropV);   // 画面の下まで落ちたら止める
                }
                drop = p._dropY || 0;
            } else { p._dropV = 0; p._dropY = 0; }
            const dy = (tilt ? ((p.x + 65) - c) * tan : 0) - h + drop;
            p.el.style.translate = dy ? `0 ${dy}px` : '';
        });
    },

};
