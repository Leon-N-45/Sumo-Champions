/**
 * custom_rikishi.js
 * 新力士入門（キャラクリエイト）。
 *
 * 自分で顔を描き、能力を「強さ50以内」で割り振って力士を作る。
 * 作った力士はこの端末（localStorage）に保存し、読み込み時に RIKISHI_DATA の後ろへ加える。
 * 力士選択画面ではアイコンの一番下の段（新弟子の段）に並ぶ。
 *
 * 強さ・タイプ・コストの計算は config.js（calcStrength / calcPlayType / costFromStrength）。
 * スプレッドシートの式と同じなので、将来の通信対戦でも同じ計算で確かめられる。
 */

// ============================================================
// ■ 保存と読み込み
// ============================================================
const CustomRikishi = {
    STORAGE_KEY: 'sumochamp_custom_rikishi',
    VERSION: 1,             // データの形を変える時に上げる（通信対戦で互換を確かめるため）
    ID_BASE: 1000,          // 自作力士のID（スプシの力士と重ならないように1000番台）
    MAX_COUNT: CHAR_GRID.CUSTOM_COUNT,   // 新弟子の段に並べられる数（1段＝5人）

    // --- 新弟子の枠：はじめは1枠。2枠目から、ドスコインで開ける（100 → 300 → 500 → 700） ---
    /** 開いている枠の数。初めての時は、すでに作ってある新弟子の数（少なくとも1） */
    slotCount() {
        if (typeof DosuCoin === 'undefined') return this.MAX_COUNT;
        const s = DosuCoin.state();
        if (!Number.isFinite(s.slots)) { s.slots = Math.max(1, Math.min(this.MAX_COUNT, this.load().length)); DosuCoin.save(); }
        return Math.max(1, Math.min(this.MAX_COUNT, s.slots));
    },
    /** n 枠目（2〜）を開けるのに要るドスコイン */
    slotCost(n) { return 100 + 200 * (n - 2); },
    STRENGTH_LIMIT: 50,     // 強さの上限
    NAME_MAX: 8,            // しこ名の最大文字数
    AI_TYPES: ['力押し', '技狙い', '素直', '変則'],
    SEXES: ['男性', '女性'],   // セイベツ（画面ではオトコ・オンナ）。女性は服を着た体になる（config.js の FEMALE_COSTUME）
    BG_COLORS: ['#ffffff', '#9e9e9e', '#222222'],   // カード背景に選べる単色（白・グレー・黒）

    load() {
        try {
            const raw = localStorage.getItem(this.STORAGE_KEY);
            const list = raw ? JSON.parse(raw) : [];
            return Array.isArray(list) ? list.filter(r => r && r.id && r.face) : [];
        } catch (e) { return []; }
    },

    saveAll(list) {
        try {
            localStorage.setItem(this.STORAGE_KEY, JSON.stringify(list));
            return true;
        } catch (e) {
            console.warn('新弟子を保存できませんでした', e);
            return false;
        }
    },

    nextId(list) {
        return list.reduce((m, r) => Math.max(m, r.id), this.ID_BASE - 1) + 1;
    },

    /** 保存データ1件を、ゲームで使う力士データ（RIKISHI_DATA の1件と同じ形）にする */
    /** パーツで作った顔の肌の色（輪郭の色）から、体の肌の色（#rrggbb）。顔の絵から取る時（js/room/dressing.js の faceSkin）と同じ直し方 */
    skinOfColor(hex) {
        if (!/^#[0-9a-f]{6}$/i.test(hex || '') || typeof Dressing === 'undefined') return '';
        const m = Dressing.MEAN_TO_MID || [1, 1, 1];
        return '#' + [1, 3, 5].map((i, j) => Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * m[j]))).toString(16).padStart(2, '0')).join('');
    },

    toCharData(r) {
        const stats = {};
        STAT_KEYS.forEach(k => { stats[k] = clampInt(r[k], 1, 10, 3); });
        const type = calcPlayType(stats);
        const total = calcStrength(stats);
        return {
            id: r.id,
            custom: true,
            draft: false,
            name: String(r.name || '新弟子').replace(/[<>&"'`\\]/g, ''),
            nickname: '',
            img: r.face,
            desc: type + 'タイプ',
            playType: type,
            aiType: this.AI_TYPES.includes(r.aiType) ? r.aiType : '素直',
            ...stats,
            voice: (r.yomi && typeof YomiVoice !== 'undefined') ? YomiVoice.encode(r.yomi, r.accent) : '',
            slot: NaN,
            total,
            height: clampInt(r.height, 1, 5, 3),
            weight: clampInt(r.weight, 1, 5, 3),
            category: '新弟子',
            costume: r.sex === '女性' ? FEMALE_COSTUME : '',
            bgImage: '',
            // パーツで作った顔（描き足していない）は、体の肌を輪郭の色にそろえる
            ...((r.parts && !r.drawnOver && r.parts.face && this.skinOfColor(r.parts.face.color)) ? { skinColor: this.skinOfColor(r.parts.face.color) } : {}),
            bgColor: CustomRikishi.BG_COLORS.includes(r.bgColor) ? r.bgColor : '',   // カード背景の単色（空ならタイプ別の模様）
            'コスト': costFromStrength(total),
            // 出世力士は、出世街道で付けていた仲間のギノウ（レジェンドの技能も）。入門で別の技能を選んだらそちら
            ...((r.skillFrom === null || r.skillFrom === undefined) && r.shusse && r.shusseSkill != null ? this.anySkill(r.shusseSkill) : this.inheritedSkill(r.skillFrom))
        };
    },

    /** ギノウ継承できる力士（現役で、スプシの力士。技能が「なし」の力士は除く） */
    skillSources() {
        return (typeof RIKISHI_DATA !== 'undefined' ? RIKISHI_DATA : [])
            .filter(d => !d.custom && !d.remoteCustom && !d.draft && d.category === '現役'
                && !!(typeof Skills !== 'undefined' ? Skills.name(d) : (d.skillName && d.skillName !== 'なし')));
    },

    /** 受け継いだ技能（技能名・説明・ルビ）。受け継いでいない・元の力士がいない時は技能なし */
    inheritedSkill(fromId) {
        const src = fromId === null || fromId === undefined ? null : this.skillSources().find(d => d.id === fromId);
        return { skillFrom: src ? src.id : null, skillName: src ? src.skillName || '' : '', skillDesc: src ? src.skillDesc || '' : '', skillRuby: src ? src.skillRuby || '' : '' };
    },

    /** その新弟子の強さの上限（ふつうは50。出世力士は出世街道で上げた強さ） */
    limitOf(r) { return r && r.shusse ? Math.max(this.STRENGTH_LIMIT, r.shusseMax || 0) : this.STRENGTH_LIMIT; },

    /** どの力士の技能でも（出世力士の仲間のギノウ） */
    anySkill(id) {
        const src = (typeof RIKISHI_DATA !== 'undefined' ? RIKISHI_DATA : []).find(d => d.id === id && !d.custom);
        return src && src.skillName && src.skillName !== 'なし' ? { skillFrom: null, skillName: src.skillName, skillDesc: src.skillDesc || '', skillRuby: src.skillRuby || '' } : this.inheritedSkill(null);
    },

    /** 保存されている新弟子を RIKISHI_DATA に入れ直す */
    injectAll() {
        if (typeof RIKISHI_DATA === 'undefined' || !Array.isArray(RIKISHI_DATA)) return;
        for (let i = RIKISHI_DATA.length - 1; i >= 0; i--) {
            if (RIKISHI_DATA[i].custom) RIKISHI_DATA.splice(i, 1);
        }
        this.load().forEach(r => {
            const d = this.toCharData(r);
            // 強さの上限を超えるデータ（手で書き換えた等）は並べない
            // 出世力士（js/room/shusse_meikan.js で登録）は、出世街道で上げた強さ（shusseMax）まで使える
            if (d.total <= this.limitOf(r)) RIKISHI_DATA.push(d);
            IconFace.make(d.img);   // アイコン用の顔を先に作っておく
        });
    }
};

function clampInt(v, min, max, def) {
    const n = parseInt(v, 10);
    if (!Number.isFinite(n)) return def;
    return Math.max(min, Math.min(max, n));
}

// ============================================================
// ■ 新力士入門の画面
// ============================================================
const CreateScreen = {
    CANVAS_W: 320,          // キャンバスは真円（顔の形）。描く時の座標はこの大きさで数える
    CANVAS_H: 320,
    RES: 2,                 // 絵そのものはこの倍の細かさで持つ（640×640 で保存。カードを大きくしてもぼやけないように）
    // 10色×4段。1段目は肌・髪など顔によく使う色。
    // 2〜4段目は同じ並び（赤・橙・黄・黄緑・緑・水色・青・藍・紫・桃）で、白に近い明るい色 → 鮮やかな色 → 濃い色
    COLORS: ['#111111', '#4a4a4a', '#9e9e9e', '#ffffff', '#fff1e0', '#fde3c8', '#f6d2b0', '#e8b08a', '#c47f55', '#8a5a3c',
             '#ffcdd2', '#ffe0b2', '#fff9c4', '#f0f4c3', '#c8e6c9', '#b2ebf2', '#bbdefb', '#c5cae9', '#e1bee7', '#f8bbd0',
             '#e53935', '#fb8c00', '#fdd835', '#c0ca33', '#43a047', '#00acc1', '#1e88e5', '#3949ab', '#8e24aa', '#f48fb1',
             '#8e1b1b', '#a0522d', '#9e7e00', '#827717', '#1b5e20', '#006064', '#0d47a1', '#1a237e', '#4a148c', '#ad1457'],

    editingId: null,
    // 保存していない変更があるか（「保存」のボタンの色はいつも白。.is-dirty は印だけ）
    _dirty: false,
    get dirty() { return this._dirty; },
    set dirty(v) {
        this._dirty = !!v;
        const b = document.getElementById('create-save');
        if (b) b.classList.toggle('is-dirty', this._dirty);
    },
    form: null,
    tool: 'pen',
    color: '#111111',
    size: 3.5,        // 自分で描く時のペンの太さ（はじめ）
    history: [],
    drawing: false,

    // ---------------------------------------------------------------
    // 画面の出し入れ
    // ---------------------------------------------------------------
    async open() {
        if (this._opening) return;
        this._opening = Curtain.hold = true;
        // パーツの髪と目の絵を先に読んでおく（読めなかった時も画面は開く）
        try { await FaceParts.loadArt(); } catch (e) { console.warn('入門の絵を読めませんでした', e); }
        this._opening = Curtain.hold = false;
        if (!this._built) this.build();
        if (typeof YomiVoice !== 'undefined') YomiVoice.load().catch(() => {});   // 呼び上げの声を先に読んでおく
        // まずは選ぶ画面から。作った力士がいれば1人目、いなければ空きの枠を選んでおく
        const list = CustomRikishi.load();
        if (list.length) this.edit(list[0].id);
        else this.newRikishi();
        this.setMode('pick');
        Curtain.run(() => {
            document.getElementById('start-screen').classList.remove('active');
            document.getElementById('create-screen').classList.add('active');
            if (typeof initFastScale === 'function') initFastScale();
        });
    },

    async close() {
        if (this.dirty && !await this.ask('編集内容を破棄してタイトルに戻ります。\nよろしいですか？', 'はい', { cancelLabel: 'いいえ' })) return;
        // 他の画面と同じく、読み込み直してタイトルへ戻る（作った力士も選択画面に反映される）。幕を閉じている間に読み込んでメニューへ
        Curtain.reloadToMenu();
    },

    /** 保存していない変更があれば、捨ててよいか聞く。進んでよければ true */
    async confirmDiscard() {
        if (!this.dirty) return true;
        // 「やめる」だと、移るのをやめるのか編集をやめるのか分からないので、戻る先をはっきり書く
        return this.ask('保存していない変更があります。\n保存せずに移ると、変更は消えます。', '保存せずに移る', { cancelLabel: '編集にもどる' });
    },

    markDirty() { this.dirty = true; },

    /**
     * 画面の切り替え：'pick' は新弟子を選ぶ画面（一覧＋カード）、'edit' は選んだ新弟子を作る画面（カード＋顔＋能力）。
     * 選んだ時点で中身は読み込んであるので、見せる部品を入れ替えるだけ
     */
    /** 編集画面の右の欄のタブ（param：パラメータ／prof：プロフ） */
    setTab(tab) {
        this.tab = tab;
        const w = document.getElementById('create-scaling-wrapper');
        ['param', 'prof'].forEach(t => w.classList.toggle('tab-' + t, t === tab));
        document.querySelectorAll('.create-tab').forEach(b => {
            b.classList.toggle('active', b.dataset.tab === tab);
            if (!b.dataset.ready) { b.dataset.ready = '1'; b.onclick = () => this.setTab(b.dataset.tab); }
        });
    },

    setMode(mode) {
        this.mode = mode;
        const w = document.getElementById('create-scaling-wrapper');
        // 編集画面に入る時は、いつもパラメータのタブから
        if (mode === 'edit') this.setTab('param');
        w.classList.toggle('pick-mode', mode === 'pick');
        w.classList.toggle('edit-mode', mode === 'edit');
        this.renderList();
        this.updatePreview();   // 何も選んでいない時の空のカード（create-empty）の出し入れ
    },

    /** 編集画面の「戻る」：保存していない変更は捨てて（確かめてから）、選ぶ画面へ */
    async backToPick() {
        if (this.dirty && !await this.confirmDiscard()) return;
        if (this.editingId && CustomRikishi.load().some(r => r.id === this.editingId)) this.edit(this.editingId);
        else this.newRikishi();
        this.setMode('pick');
    },

    // ---------------------------------------------------------------
    // 画面の部品を作る（最初の1回だけ）
    // ---------------------------------------------------------------
    build() {
        this._built = true;

        // 色
        const colorBox = document.getElementById('create-colors');
        this.COLORS.forEach(c => {
            const b = document.createElement('button');
            b.className = 'create-color';
            b.style.background = c;
            b.dataset.color = c;
            b.onclick = () => {
                this.color = c;
                // 色を選んだら描く道具に戻す（消しゴム・移動・ズーム中ならペンへ）
                if (!['pen', 'fill'].includes(this.tool)) this.setTool('pen');
                this.paintTools();
            };
            colorBox.appendChild(b);
        });

        // 太さ（スライダー）。ズームの時は縮尺のスライダーになる
        const sizeEl = document.getElementById('create-size');
        sizeEl.value = this.size;
        sizeEl.oninput = () => {
            if (this.tool === 'zoom') { this.applyZoom(parseInt(sizeEl.value, 10)); return; }
            this.size = parseFloat(sizeEl.value);
            this.paintTools();
        };

        // 道具
        document.querySelectorAll('#create-tools [data-tool]').forEach(b => {
            b.onclick = () => this.setTool(b.dataset.tool);
        });
        document.getElementById('create-undo').onclick = () => this.undo();
        document.getElementById('create-clear').onclick = async () => {
            if (this.isCanvasEmpty()) return;
            if (!await this.ask('顔を全部消しますか？', '全部消す')) return;
            this.pushHistory();
            this.ctx.clearRect(0, 0, this.CANVAS_W, this.CANVAS_H);
            this.resetWorld();
            if (this.tool === 'zoom') this.setTool('zoom');   // 消した絵をズームの基準にし直す
            this.updatePreview();
        };
        document.getElementById('create-guide-toggle').onchange = (e) => {
            document.getElementById('create-guide').style.display = e.target.checked ? 'block' : 'none';
        };

        // 能力
        const statBox = document.getElementById('create-stats');
        const statLabels = { power: 'チカラ', tech: 'ギジュツ', speed: 'ハヤサ', stamina: 'タイリョク', spirit: 'キモチ', reversal: 'ギャクテン' };
        // 能力も身長・体重と同じスライダー（1〜10）
        STAT_KEYS.forEach(k => {
            const row = document.createElement('div');
            row.className = 'create-field create-stat-field';
            row.innerHTML = `
                <span class="create-label">${statLabels[k]}</span>
                <input type="range" id="create-stat-${k}" class="create-range" min="1" max="10" step="1" value="3">
                <span class="create-range-val create-stat-val" id="create-val-${k}">3</span>`;
            statBox.appendChild(row);
            const el = row.querySelector('input');
            el.oninput = () => this.setStat(k, parseInt(el.value, 10));
        });
        document.getElementById('create-stats-random').onclick = () => this.randomStats();

        // 身長・体重・思考
        ['height', 'weight'].forEach(k => {
            const el = document.getElementById(`create-${k}`);
            el.oninput = () => { this.form[k] = parseInt(el.value, 10); this.markDirty(); this.refresh(); };
        });
        // シコウは画面ではカタカナ（中の値は スプシと同じ 力押し など）
        this.buildChoice('create-ai', CustomRikishi.AI_TYPES, v => { this.form.aiType = v; this.markDirty(); this.refresh(); },
            { '力押し': 'チカラオシ', '技狙い': 'ワザネライ', '素直': 'スナオ', '変則': 'ヘンソク' });
        this.buildChoice('create-sex', CustomRikishi.SEXES, v => { this.form.sex = v; this.markDirty(); this.refresh(); },
            { '男性': 'オトコ', '女性': 'オンナ' });
        // ギノウ継承
        const skillPop = document.getElementById('create-skill-pop');
        document.getElementById('create-skill').onclick = () => this.openSkillPick();
        document.getElementById('create-skill-close').onclick = () => skillPop.classList.remove('active');
        // 継承：窓の中で選んだ力士の技能にする（選んでいなければ、受け継がない）
        document.getElementById('create-skill-ok').onclick = () => this.setSkillFrom(this._skillPick ?? null);
        // 窓の外を押しても閉じない（閉じるのは「閉じる」か「継承」だけ）

        document.getElementById('create-name').addEventListener('input', (e) => {
            this.form.name = e.target.value;
            this.markDirty();
            this.refresh();
        });
        // よみがな：入れるたびに、アクセントの数を音の数に合わせる（前に決めた分は残す）
        document.getElementById('create-yomi').addEventListener('input', (e) => {
            this.form.yomi = e.target.value;
            this.fitAccent();
            this.markDirty();
        });
        // 入れ終わった時（確定して欄を離れた時）に、ひらがな以外・長すぎを注意して、使える分だけ残す
        document.getElementById('create-yomi').addEventListener('change', (e) => {
            const v = e.target.value;
            if (this.yomiOk(v)) return;
            const fixed = v.replace(/[^ぁ-んゔヴー]/g, '').slice(0, this.YOMI_MAX);
            e.target.value = fixed;
            this.form.yomi = fixed;
            this.fitAccent();
            this.markDirty();
            this.notice(`ヨミは${this.YOMI_MAX}文字以内のひらがなで入力してください。`);
        });
        // 左のカードを押すと、よみがなを読み上げる
        const card = document.getElementById('preview-create');
        if (card) { card.style.cursor = 'pointer'; card.addEventListener('click', () => this.playYomi()); }
        document.getElementById('create-yomi-accent').onclick = () => this.openAccent();
        document.getElementById('create-accent-play').onclick = () => this.playYomi();
        // 更新：今の抑揚のまま閉じる／キャンセル（窓の外を押した時も）：開いた時の抑揚に戻して閉じる
        document.getElementById('create-accent-close').onclick = () => document.getElementById('create-accent').classList.remove('active');
        document.getElementById('create-accent-cancel').onclick = () => this.cancelAccent();
        document.getElementById('create-accent').onclick = (e) => { if (e.target.id === 'create-accent') this.cancelAccent(); };
        this.setupAccentGraph();
        document.getElementById('create-save').onclick = () => this.save();
        // 新弟子一覧の下：選んでいる力士を直す（読み上げはしない）／消す
        document.getElementById('create-pick-edit').onclick = () => this.setMode('edit');
        document.getElementById('create-pick-delete').onclick = () => this.remove();
        document.getElementById('create-back').onclick = () => (this.mode === 'edit' ? this.backToPick() : this.close());

        // カード背景の単色パレット（もう一度押すと元の模様に戻る）
        const palette = document.getElementById('create-bg-palette');
        CustomRikishi.BG_COLORS.forEach(c => {
            const b = document.createElement('button');
            b.className = 'create-bg-swatch';
            b.style.background = c;
            b.dataset.color = c;
            b.onclick = (e) => {
                e.stopPropagation();
                this.form.bgColor = (this.form.bgColor === c) ? '' : c;
                this.markDirty();
                this.refresh();
            };
            palette.appendChild(b);
        });

        // カードを押すと大きく見せる（団体戦の詳細と同じ）
        document.getElementById('create-card-wrap').onclick = () => this.showBigCard();

        // 顔の作り方の切り替え（パーツで作る／自分で描く）
        document.getElementById('create-mode-parts').onclick = () => this.setFaceMode('parts');
        document.getElementById('create-mode-draw').onclick = () => this.setFaceMode('draw');
        document.getElementById('parts-random').onclick = () => {
            this.parts = FaceParts.randomRecipe();
            this.partsChanged();
        };
        document.getElementById('parts-reset').onclick = () => {
            this.parts = FaceParts.defaultRecipe();
            this.partsChanged();
        };

        this.setupCanvas();
        this.drawGuide();
    },

    buildChoice(id, values, onPick, labels = null) {
        const box = document.getElementById(id);
        values.forEach(v => {
            const b = document.createElement('button');
            b.className = 'create-choice';
            b.dataset.v = v;
            b.textContent = (labels && labels[v]) || v;
            b.onclick = () => onPick(v);
            box.appendChild(b);
        });
    },

    // ---------------------------------------------------------------
    // パーツで作る
    // ---------------------------------------------------------------
    faceMode: 'parts',      // 'parts'（パーツで作る）か 'draw'（自分で描く）
    parts: null,            // パーツのレシピ（FaceParts）
    partsCat: 'face',       // いま選んでいるパーツの分類
    drawnOver: false,       // パーツの顔に、自分で描き足したか

    /** 顔の作り方を切り替える */
    async setFaceMode(mode) {
        if (mode === this.faceMode) return;
        if (mode === 'parts') {
            // 描いた絵はパーツでは表せないので、パーツに戻すと消える
            const hasDrawing = this.drawnOver || (!this.parts && !this.isCanvasEmpty());
            if (hasDrawing && !await this.ask('パーツ編集に移行します。\n描いた内容を破棄してよろしいですか？', 'はい', { cancelLabel: 'いいえ' })) return;
            if (this.tool === 'zoom') this.setTool('pen');
            // 初めてパーツにした時だけ、おまかせのパーツで始める（描く→パーツと戻った時は、前と同じ顔）
            if (!this.parts) this.parts = FaceParts.randomRecipe();
            this.drawnOver = false;
            this.faceMode = 'parts';
            // パーツに切り替えただけ（おまかせの顔が入っただけ）では「保存していない変更」にしない。描いた物を消した時だけ
            const was = this.dirty;
            this.renderParts();
            this.dirty = was || hasDrawing;
        } else {
            // パーツで作った顔はそのまま残り、その上から描き足せる
            this.faceMode = 'draw';
            this.history = [];
        }
        this.paintFaceMode();
    },

    paintFaceMode() {
        const center = document.getElementById('create-center');
        center.classList.toggle('parts-mode', this.faceMode === 'parts');
        center.classList.toggle('draw-mode', this.faceMode === 'draw');
        center.classList.toggle('square-face', !!this.parts);   // パーツの顔は四角い枠（maskPath と同じ形）
        document.getElementById('create-mode-parts').classList.toggle('active', this.faceMode === 'parts');
        document.getElementById('create-mode-draw').classList.toggle('active', this.faceMode === 'draw');
    },

    /** パーツを変えた時：顔を描き直し、選択の表示も更新する */
    partsChanged({ ui = true } = {}) {
        this.markDirty();
        this.renderParts({ ui });
    },

    renderParts({ ui = true } = {}) {
        this.resetWorld();
        FaceParts.render(this.ctx, this.parts, this.CANVAS_W);
        this.applyMask();
        this.updatePreview();
        if (ui) this.renderPartsUI();
    },

    /** パーツを選ぶ所（分類・種類・色・スライダー）を作り直す */
    renderPartsUI() {
        const cat = this.partsCat;
        const r = this.parts;

        const cats = document.getElementById('parts-cats');
        cats.innerHTML = '';
        FaceParts.CATS.forEach(c => {
            const b = document.createElement('button');
            b.className = 'parts-cat' + (c.id === cat ? ' active' : '');
            b.textContent = c.label;
            b.onclick = () => { this.partsCat = c.id; this.renderPartsUI(); };
            cats.appendChild(b);
        });

        // 種類：そのパーツだけを、小さな見本で見せる（名前は出さない）
        const types = document.getElementById('parts-types');
        const keepScroll = types.dataset.cat === cat ? types.scrollTop : null;   // 選ぶたびに一番上へ戻らないように
        types.dataset.cat = cat;
        types.innerHTML = '';
        const area = FaceParts.PART_AREA[cat];
        const off = document.createElement('canvas');
        off.width = off.height = FaceParts.SIZE;
        const octx = off.getContext('2d');
        FaceParts.TYPES[cat].forEach(([id]) => {
            const b = document.createElement('button');
            b.className = 'parts-type' + (r[cat].type === id ? ' active' : '');
            const cv = document.createElement('canvas');
            cv.width = cv.height = 96;   // どのパーツも輪郭と同じ大きさの四角い枠
            const trial = FaceParts.normalize(r);
            trial[cat] = { ...trial[cat], type: id };
            FaceParts.renderPart(octx, trial, cat);
            // パーツのある範囲を、見本の枠いっぱいに（縦横の比は保つ）
            // （範囲がキャンバスの外にはみ出しても、ブラウザがはみ出た分だけ切って縮尺は保つ）
            const s = Math.max(area[2], area[3] * 96 / cv.height), sh = s * cv.height / 96;
            cv.getContext('2d').drawImage(off, area[0] + (area[2] - s) / 2, area[1] + (area[3] - sh) / 2, s, sh, 0, 0, 96, cv.height);
            b.appendChild(cv);
            b.onclick = () => { r[cat].type = id; this.partsChanged(); };
            types.appendChild(b);
        });

        // 色
        const colors = document.getElementById('parts-colors');
        colors.innerHTML = '';
        (FaceParts.COLORS[cat] || []).forEach(c => {
            const b = document.createElement('button');
            b.className = 'parts-color' + (r[cat].color === c ? ' active' : '');
            b.style.background = c;
            b.onclick = () => { r[cat].color = c; this.partsChanged(); };
            colors.appendChild(b);
        });
        colors.style.display = FaceParts.COLORS[cat] ? '' : 'none';

        // 位置・大きさなどのスライダー（動かしている間は顔だけ描き直し、選ぶ所は作り直さない）
        const sliders = document.getElementById('parts-sliders');
        sliders.innerHTML = '';
        (FaceParts.SLIDERS[cat] || []).forEach(([key, label, min, max, step]) => {
            const row = document.createElement('label');
            row.className = 'parts-slider';
            row.innerHTML = `<span>${label}</span><input type="range" class="create-range" min="${min}" max="${max}" step="${step}">`;
            const input = row.querySelector('input');
            input.value = r[cat][key];
            input.oninput = () => { r[cat][key] = parseFloat(input.value); this.partsChanged({ ui: false }); };
            input.onchange = () => this.renderPartsUI();
            sliders.appendChild(row);
        });
        // 選んでいる物が見える所まで動かす（色とスライダーを並べて、欄の高さが決まってから）
        if (keepScroll !== null) types.scrollTop = keepScroll;
        else {
            const a = types.querySelector('.active');
            types.scrollTop = a ? Math.max(0, a.offsetTop - types.offsetTop - types.clientHeight + a.offsetHeight + 4) : 0;
        }
    },

    // ---------------------------------------------------------------
    // 道具の切り替え・移動・ズーム
    // ---------------------------------------------------------------
    setTool(tool) {
        if (this.tool === 'zoom' && tool !== 'zoom') this.endZoom();
        this.tool = tool;
        const sizeEl = document.getElementById('create-size');
        const label = document.getElementById('create-size-label');
        if (tool === 'zoom') {
            this.startZoom();
            // 真ん中が今の大きさ。右へ動かすと大きく、左へ動かすと小さく
            sizeEl.min = -50; sizeEl.max = 50; sizeEl.step = 1; sizeEl.value = 0;
            label.textContent = '縮尺';
        } else {
            sizeEl.min = 1; sizeEl.max = 30; sizeEl.step = 0.5; sizeEl.value = this.size;
            label.textContent = '太さ';
        }
        this.paintTools();
    },

    /** スライダーの値(-50〜50)を倍率にする：0で等倍、右端で2倍、左端で半分 */
    zoomScale(v) { return Math.pow(2, v / 50); },

    // ---------------------------------------------------------------
    // 見切れた部分も残す仕組み
    //   キャンバスの3倍の広さの絵（world）に、ズーム・移動で外へ出た部分も取っておく。
    //   ズーム・移動は world から描き直すので、外へ出した部分を戻すと元どおり見える。
    //   描く道具はキャンバスに直接描き、次にズーム・移動する時に world へ書き写す。
    //   保存されるのは、キャンバスに見えている部分（これまでどおり）
    // ---------------------------------------------------------------
    WORLD_K: 2,                       // world の細かさ（キャンバスの1点を何点で持つか。RES と同じにして細かさを落とさない）
    WORLD_KEEP: 4,                    // 元に戻すの記録のうち、見切れ分まで持つ回数
    world: null,
    view: { s: 1, x: 0, y: 0 },       // world をキャンバスへ出す時の倍率とずらし

    resetWorld() {
        this.world = null;
        this.worldFresh = false;
        this.view = { s: 1, x: 0, y: 0 };
    },

    /** 今のキャンバス（楕円の中）を world に書き写す。world は毎回新しく作る（元に戻すで前のものを使えるように） */
    bakeWorld() {
        // 前に書き写してから絵が変わっていなければ、作り直さない
        if (this.world && this.worldFresh) return;
        const W = this.CANVAS_W, H = this.CANVAS_H, k = this.WORLD_K;
        const nw = document.createElement('canvas');
        nw.width = Math.round(3 * W * k); nw.height = Math.round(3 * H * k);
        const c = nw.getContext('2d');
        const had = !!this.world;
        if (had) c.drawImage(this.world, 0, 0);
        else this.view = { s: 1, x: 0, y: 0 };
        // キャンバスの楕円のふちは、切り抜きでぼかしてあり半透明。そこまで書き写すと、
        // 前の絵が薄く抜けて白い輪が残るので、ふちの少し内側までだけ書き写す（最初の1回は全部）
        const inset = had ? 2.5 : 0;
        const { s, x, y } = this.view, cx = W / 2, cy = H / 2;
        const toWorld = (g) => g.setTransform(k / s, 0, 0, k / s, k * (-(cx + x) / s + cx + W), k * (-(cy + y) / s + cy + H));
        const ellipse = (g) => { this.maskPath(g, inset); g.fill(); };
        // 楕円の内側は今のキャンバス、外側は前の絵。ふちのぼかしで二重に薄くならないよう、
        //   前の絵 ×（1 − 楕円）＋ キャンバス × 楕円 を足し合わせて作る
        c.save(); toWorld(c); c.globalCompositeOperation = 'destination-out'; ellipse(c); c.restore();
        // 作業用の絵は1枚を使い回す（書き写すたびに大きな絵を作らない）
        if (!this._lay) { this._lay = document.createElement('canvas'); this._lay.width = nw.width; this._lay.height = nw.height; }
        const lay = this._lay;
        const l = lay.getContext('2d');
        l.setTransform(1, 0, 0, 1, 0, 0);
        l.globalCompositeOperation = 'source-over';
        l.clearRect(0, 0, lay.width, lay.height);
        l.imageSmoothingQuality = 'high';
        toWorld(l);
        l.drawImage(this.canvas, 0, 0, W, H);
        l.globalCompositeOperation = 'destination-in';
        ellipse(l);
        c.globalCompositeOperation = 'lighter';
        c.drawImage(lay, 0, 0);
        c.globalCompositeOperation = 'source-over';
        this.world = nw;
        this.worldFresh = true;
    },

    /** world を今の倍率・ずらしでキャンバスに描き直す */
    renderWorld() {
        if (!this.world) return;
        const W = this.CANVAS_W, H = this.CANVAS_H, k = this.WORLD_K;
        const { s, x, y } = this.view, cx = W / 2, cy = H / 2;
        const ctx = this.ctx;
        ctx.save();
        const P = this.RES;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, W * P, H * P);
        ctx.imageSmoothingQuality = 'high';
        ctx.setTransform(P * s / k, 0, 0, P * s / k, P * (cx + x - (cx + W) * s), P * (cy + y - (cy + H) * s));
        ctx.drawImage(this.world, 0, 0);
        ctx.restore();
        this.applyMask();
        this.worldFresh = true;   // 今のキャンバスは world そのもの
    },

    /** ズームを始める：今の絵を world に書き写し、ここを真ん中（スライダー0）にする */
    startZoom() {
        this.bakeWorld();
        this.zoomStart = { ...this.view };
        this.zoomPushed = false;
    },

    applyZoom(v) {
        if (!this.zoomStart) this.startZoom();
        if (!this.zoomPushed) { this.pushHistory(); this.zoomPushed = true; }
        // キャンバスの真ん中を中心に拡大・縮小する（ずらした分も同じ割合で伸び縮みさせる）
        const r = this.zoomScale(v);
        const z = this.zoomStart;
        this.view = { s: z.s * r, x: z.x * r, y: z.y * r };
        this.renderWorld();
        this.paintTools();
        this.updatePreview();
    },

    endZoom() {
        this.zoomStart = null;
        this.zoomPushed = false;
    },

    // ---------------------------------------------------------------
    // お絵かき
    // ---------------------------------------------------------------
    setupCanvas() {
        const cv = document.getElementById('create-canvas');
        cv.width = this.CANVAS_W * this.RES; cv.height = this.CANVAS_H * this.RES;
        this.canvas = cv;
        this.ctx = cv.getContext('2d');
        this.ctx.setTransform(this.RES, 0, 0, this.RES, 0, 0);   // 描く時は CANVAS_W×CANVAS_H の座標のまま

        // 画面の拡縮に関係なく、キャンバス上の座標へ直す
        const pos = (e) => {
            const r = cv.getBoundingClientRect();
            return { x: (e.clientX - r.left) * this.CANVAS_W / r.width, y: (e.clientY - r.top) * this.CANVAS_H / r.height };
        };
        cv.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            const p = pos(e);
            if (this.faceMode === 'parts') return;   // パーツで作っている間は描けない（「自分で描く」で描き足す）
            if (this.tool === 'zoom') return;   // ズームは下のスライダーで行う
            this.pushHistory();
            if (this.tool === 'move') {
                // 今の絵を world に書き写し、ドラッグした分だけ world をずらして描き直す（外へ出た部分も残る）
                this.bakeWorld();
                this.moveView = { ...this.view };
                this.moveStart = p;
                this.drawing = true;
                cv.setPointerCapture(e.pointerId);
                return;
            }
            if (this.tool === 'fill') {
                this.floodFill(p.x, p.y, this.color);
                this.applyMask();
                this.updatePreview();
                return;
            }
            this.drawing = true;
            cv.setPointerCapture(e.pointerId);
            this.last = p;
            this.stroke(p, p);
        });
        cv.addEventListener('pointermove', (e) => {
            if (!this.drawing) return;
            const p = pos(e);
            if (this.tool === 'move') {
                const v = this.moveView;
                this.view = { s: v.s, x: v.x + p.x - this.moveStart.x, y: v.y + p.y - this.moveStart.y };
                this.renderWorld();
                return;
            }
            this.stroke(this.last, p);
            this.last = p;
        });
        const end = () => {
            if (!this.drawing) return;
            this.drawing = false;
            this.moveView = null;
            this.applyMask();
            this.updatePreview();
        };
        cv.addEventListener('pointerup', end);
        cv.addEventListener('pointercancel', end);
    },

    /**
     * キャンバスの形。ふつうは円（顔の形）。パーツの顔は、大きな髪が円の形に切れないよう四角（角は少し丸く）。
     * パーツの顔に描き足す時も四角のまま
     */
    maskPath(g, inset = 0) {
        const W = this.CANVAS_W, H = this.CANVAS_H;
        g.beginPath();
        if (this.parts) g.roundRect(inset, inset, W - inset * 2, H - inset * 2, 24);
        else g.ellipse(W / 2, H / 2, W / 2 - inset, H / 2 - inset, 0, 0, Math.PI * 2);
    },

    /** キャンバスの形の外にはみ出した部分は消す（見えている絵＝保存される絵にする） */
    applyMask() {
        const ctx = this.ctx;
        ctx.save();
        ctx.globalCompositeOperation = 'destination-in';
        this.maskPath(ctx);
        ctx.fill();
        ctx.restore();
    },

    stroke(a, b) {
        const ctx = this.ctx;
        ctx.save();
        ctx.globalCompositeOperation = (this.tool === 'eraser') ? 'destination-out' : 'source-over';
        ctx.strokeStyle = this.color;
        ctx.lineWidth = (this.tool === 'eraser') ? this.size * 2 : this.size;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x + 0.01, b.y);
        ctx.stroke();
        ctx.restore();
    },

    /** 塗りつぶし：押した所とつながっている同じ色の範囲を塗る（線のふちのにじみも少し許す） */
    floodFill(x, y, hex) {
        const W = this.CANVAS_W * this.RES, H = this.CANVAS_H * this.RES;
        x = Math.floor(x * this.RES); y = Math.floor(y * this.RES);
        if (x < 0 || y < 0 || x >= W || y >= H) return;
        const img = this.ctx.getImageData(0, 0, W, H);
        const d = img.data;
        const at = (i) => [d[i], d[i + 1], d[i + 2], d[i + 3]];
        const start = at((y * W + x) * 4);
        const fill = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16), 255];
        const TOL = 60;
        const same = (i) => {
            // 透明どうしは色に関係なく同じとみなす
            if (start[3] < 30 && d[i + 3] < 30) return true;
            return Math.abs(d[i] - start[0]) + Math.abs(d[i + 1] - start[1])
                 + Math.abs(d[i + 2] - start[2]) + Math.abs(d[i + 3] - start[3]) <= TOL;
        };
        if (Math.abs(start[0] - fill[0]) + Math.abs(start[1] - fill[1]) + Math.abs(start[2] - fill[2]) < 4 && start[3] === 255) return;

        const seen = new Uint8Array(W * H);
        const stack = [y * W + x];
        while (stack.length) {
            const p = stack.pop();
            if (seen[p]) continue;
            seen[p] = 1;
            const i = p * 4;
            if (!same(i)) continue;
            d[i] = fill[0]; d[i + 1] = fill[1]; d[i + 2] = fill[2]; d[i + 3] = 255;
            const px = p % W;
            if (px > 0) stack.push(p - 1);
            if (px < W - 1) stack.push(p + 1);
            if (p >= W) stack.push(p - W);
            if (p < W * (H - 1)) stack.push(p + W);
        }
        this.ctx.putImageData(img, 0, 0);
    },

    pushHistory() {
        this.markDirty();   // 絵を変える操作の直前に必ず呼ばれる
        // パーツで作った顔に描き足した印（パーツに戻る時は、描き足した分が消えると知らせる）
        if (this.faceMode === 'draw') this.drawnOver = true;
        this.worldFresh = false;   // この後キャンバスが変わる
        this.history.push({ img: this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height), world: this.world, view: { ...this.view } });
        if (this.history.length > 30) this.history.shift();
        // 大きな絵をたくさん持ちすぎないよう、直近 WORLD_KEEP 回より前は見切れ分の記録を手放す（そこまで戻すと見切れ分は消える）
        const old = this.history.length - 1 - this.WORLD_KEEP;
        if (old >= 0) this.history[old].world = undefined;
    },

    undo() {
        const prev = this.history.pop();
        if (!prev) return;
        this.ctx.putImageData(prev.img, 0, 0);
        if (prev.world === undefined) this.resetWorld();
        else { this.world = prev.world; this.view = { ...prev.view }; this.worldFresh = false; }
        this.markDirty();
        // ズーム中に戻したら、戻した絵を新しい基準にしてスライダーを真ん中へ
        if (this.tool === 'zoom') this.setTool('zoom');
        this.updatePreview();
    },

    /** 下書き線：目・口の高さと顔の中心の目安（保存される絵には入らない）。顔の形はキャンバスの円そのもの */
    drawGuide() {
        const g = document.getElementById('create-guide');
        g.width = this.CANVAS_W; g.height = this.CANVAS_H;
        const c = g.getContext('2d');
        const W = this.CANVAS_W, H = this.CANVAS_H;
        c.clearRect(0, 0, W, H);
        c.strokeStyle = 'rgba(80, 60, 40, 0.35)';
        c.lineWidth = 3;
        c.setLineDash([6, 8]);
        c.beginPath(); c.moveTo(W / 2, H * 0.1); c.lineTo(W / 2, H * 0.9); c.stroke();        // 顔の中心
        c.beginPath(); c.moveTo(W * 0.14, H * 0.46); c.lineTo(W * 0.86, H * 0.46); c.stroke(); // 目の高さ
        c.beginPath(); c.moveTo(W * 0.32, H * 0.72); c.lineTo(W * 0.68, H * 0.72); c.stroke(); // 口の高さ
    },

    isCanvasEmpty() {
        const d = this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height).data;
        for (let i = 3; i < d.length; i += 4) if (d[i] > 20) return false;
        return true;
    },

    /** 描いた顔を、他の力士と同じように「下の端に合わせて」使う画像にする */
    exportFace() {
        // 640×640 を WebP で（PNG だと 1枚 300KB 近くになり、クラウド保存・対戦の送り合いが重くなる。WebP なら 40KB ほど）
        const webp = this.canvas.toDataURL('image/webp', 0.9);
        if (webp.startsWith('data:image/webp')) return webp;
        // WebP で書き出せない端末（古い Safari など）は PNG。大きすぎる時は前と同じ 320×320 に縮める
        const png = this.canvas.toDataURL('image/png');
        if (png.length <= 160000) return png;
        const c = document.createElement('canvas'); c.width = this.CANVAS_W; c.height = this.CANVAS_H;
        const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(this.canvas, 0, 0, c.width, c.height);
        return c.toDataURL('image/png');
    },

    loadFace(dataUrl) {
        // 別の力士に切り替える時、ズームの途中なら終えておく（前の絵を基準に拡大しないように）
        if (this.tool === 'zoom') this.setTool('pen');
        this.ctx.clearRect(0, 0, this.CANVAS_W, this.CANVAS_H);
        this.history = [];
        this.resetWorld();
        if (!dataUrl) { this.updatePreview(); return; }
        const img = new Image();
        img.onload = () => {
            this.ctx.clearRect(0, 0, this.CANVAS_W, this.CANVAS_H);
            this.ctx.drawImage(img, 0, 0, this.CANVAS_W, this.CANVAS_H);
            this.updatePreview();
        };
        img.src = dataUrl;
    },

    // ---------------------------------------------------------------
    // 能力・入力
    // ---------------------------------------------------------------
    // ---------------------------------------------------------------
    // よみがな・アクセント
    // ---------------------------------------------------------------
    /** アクセントの数を、よみがなの音の数に合わせる（足りない分は「1音目は低く、あとは高く」） */
    fitAccent() {
        if (typeof YomiVoice === 'undefined') return;
        const n = YomiVoice.morae(this.form.yomi || '').length;
        const a = (this.form.accent || []).slice(0, n);
        for (let i = a.length; i < n; i++) a.push(i === 0 ? 0 : 1);
        this.form.accent = a;
        if (document.getElementById('create-accent').classList.contains('active')) this.drawAccent();
    },

    playYomi() {
        if (typeof YomiVoice === 'undefined' || !this.form.yomi) return;
        const vol = (typeof SoundFX !== 'undefined' && SoundFX.voiceVolume !== undefined) ? SoundFX.voiceVolume : 1;
        YomiVoice.speak(this.form.yomi, vol, this.form.accent);
    },

    openAccent() {
        if (!YomiVoice.morae(this.form.yomi || '').length) { this.notice('先によみがなを入れてください'); return; }
        this.fitAccent();
        this._accentBack = { accent: this.form.accent.slice(), dirty: this.dirty };   // キャンセルで戻す所
        document.getElementById('create-accent').classList.add('active');
        this.drawAccent();
    },

    /** 抑揚の窓のキャンセル：開いた時の抑揚に戻して閉じる */
    cancelAccent() {
        const back = this._accentBack;
        if (back) { this.form.accent = back.accent.slice(); this.dirty = back.dirty; }
        document.getElementById('create-accent').classList.remove('active');
    },

    ACC_COL: 64, ACC_ROW: 34, ACC_TOP: 16, ACC_BOTTOM: 40,

    /** グラフを描く：横が音（よみがな）、縦が高さ（5段）。点を上下にドラッグして決める */
    drawAccent() {
        const svg = document.getElementById('create-accent-graph');
        const morae = YomiVoice.morae(this.form.yomi || '');
        const C = this.ACC_COL, R = this.ACC_ROW, T = this.ACC_TOP;
        const W = Math.max(1, morae.length) * C, H = T + R * 4 + this.ACC_BOTTOM;
        svg.setAttribute('width', W); svg.setAttribute('height', H);
        svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
        const y = (lvl) => T + (2 - lvl) * R;
        let html = '';
        for (let l = -2; l <= 2; l++) html += `<line class="acc-grid${l === 0 ? ' mid' : ''}" x1="0" x2="${W}" y1="${y(l)}" y2="${y(l)}"/>`;
        const pts = morae.map((m, i) => `${i * C + C / 2},${y(this.form.accent[i] ?? 0)}`).join(' ');
        html += `<polyline class="acc-line" points="${pts}"/>`;
        morae.forEach((m, i) => {
            const cx = i * C + C / 2, cy = y(this.form.accent[i] ?? 0);
            const rest = m.kana === 'っ';
            html += `<circle class="acc-dot${rest ? ' rest' : ''}" cx="${cx}" cy="${cy}" r="10"/>`;
            html += `<text class="acc-kana" x="${cx}" y="${H - 12}">${m.kana}</text>`;
        });
        svg.innerHTML = html;
    },

    setupAccentGraph() {
        const svg = document.getElementById('create-accent-graph');
        let dragging = false;
        const setAt = (e) => {
            const r = svg.getBoundingClientRect();
            const scale = r.width / (parseFloat(svg.getAttribute('width')) || r.width);
            const x = (e.clientX - r.left) / scale, yy = (e.clientY - r.top) / scale;
            const n = this.form.accent.length;
            const col = Math.max(0, Math.min(n - 1, Math.floor(x / this.ACC_COL)));
            const lvl = Math.max(-2, Math.min(2, Math.round(2 - (yy - this.ACC_TOP) / this.ACC_ROW)));
            if (this.form.accent[col] !== lvl) {
                this.form.accent[col] = lvl;
                this.markDirty();
                this.drawAccent();
            }
        };
        svg.addEventListener('pointerdown', (e) => { if (!this.form.accent.length) return; dragging = true; try { svg.setPointerCapture(e.pointerId); } catch (err) {} setAt(e); });
        svg.addEventListener('pointermove', (e) => { if (dragging) setAt(e); });
        // 点を動かして離すたびに、今のハツオンで読み上げる
        const stop = (e) => { const was = dragging; dragging = false; if (was && e.type === 'pointerup') this.playYomi(); };
        svg.addEventListener('pointerup', stop);
        svg.addEventListener('pointercancel', stop);
    },

    /** ギノウ継承の窓を開く：現役の力士の顔を並べ、押した力士の技能を受け継ぐ */
    openSkillPick() {
        const grid = document.getElementById('create-skill-grid');
        const esc = s => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
        grid.innerHTML = '';
        this._skillPick = this.form.skillFrom;   // 窓の中で選んでいる力士（「継承」を押すまでは決まらない）
        const lens = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6.5" fill="none" stroke="#fff" stroke-width="2.6"/><line x1="15" y1="15" x2="21" y2="21" stroke="#fff" stroke-width="3" stroke-linecap="round"/></svg>';
        CustomRikishi.skillSources().forEach(d => {
            const b = document.createElement('div');
            b.className = 'create-skill-icon' + (this.form.skillFrom === d.id ? ' active' : '');
            b.dataset.id = d.id;
            const skill = (typeof Skills !== 'undefined' && Skills.name(d)) || '';
            // 説明の <br> は改行として出す
            const desc = esc(d.skillDesc && d.skillDesc !== 'なし' ? d.skillDesc : '').replace(/&lt;br\s*\/?&gt;/gi, '<br>');
            b.innerHTML = `<span class="csk-face" style="background-image:${charBgCss(d) ? charBgCss(d) + ', ' : ''}none"><span class="csk-head" style="background-image:url('${faceImagePath(d.img)}')"></span></span>`
                // 気にするのは技能なので、技能名を上に大きく、四股名はその下に小さく
                + `<span class="csk-skill">${esc(skill)}</span><span class="csk-name">${esc(d.name)}</span>`
                + `<span class="csk-desc"><span class="csk-desc-name">「${esc(skill)}」</span>${desc}</span>`
                + `<button type="button" class="csk-lens" aria-label="ギノウの説明">${lens}</button>`;
            // 押すとその力士を選ぶ（もう一度押すと選ぶのをやめる）。「継承」で決まる。右下の虫眼鏡は、技能の説明を出す（出せるのは一度に1つ）
            b.onclick = () => {
                this._skillPick = this._skillPick === d.id ? null : d.id;
                grid.querySelectorAll('.create-skill-icon').forEach(x => x.classList.toggle('active', Number(x.dataset.id) === this._skillPick));
            };
            b.querySelector('.csk-lens').onclick = (e) => { e.stopPropagation(); b.classList.add('show-desc'); };
            grid.appendChild(b);
        });
        const pop = document.getElementById('create-skill-pop');
        // 説明が出ている間は、どこを押しても説明を閉じるだけ（力士を選んだり、ほかの説明を開いたりしない）
        if (!pop._descCloser) {
            pop._descCloser = true;
            document.addEventListener('click', (e) => {
                const open = pop.querySelectorAll('.create-skill-icon.show-desc');
                if (!open.length) return;
                open.forEach(el => el.classList.remove('show-desc'));
                e.stopPropagation(); e.preventDefault();
            }, true);
        }
        pop.classList.add('active');
    },

    setSkillFrom(id) {
        this.form.skillFrom = id;
        document.getElementById('create-skill-pop').classList.remove('active');
        this.markDirty();
        this.refresh();
    },

    newRikishi() {
        this.editingId = null;
        this.form = { name: '', yomi: '', accent: [], power: 3, tech: 3, speed: 3, stamina: 3, spirit: 3, reversal: 3, height: 3, weight: 3, sex: '男性', aiType: '素直', bgColor: '', skillFrom: null };
        document.getElementById('create-name').value = '';
        document.getElementById('create-yomi').value = '';
        this.loadFace(null);
        // 新しく作る時は、まず「自分で描く」から。パーツのタブを押すと、おまかせのパーツで始まる
        this.parts = null;
        this.partsCat = 'face';
        this.faceMode = 'draw';
        this.drawnOver = false;
        this.history = [];
        this.paintFaceMode();
        this.refresh();
        this.dirty = false;
    },

    edit(id) {
        const r = CustomRikishi.load().find(x => x.id === id);
        if (!r) return;
        this.editingId = id;
        this.form = {
            name: r.name || '',
            yomi: r.yomi || '',
            accent: Array.isArray(r.accent) ? r.accent.slice() : [],
            height: clampInt(r.height, 1, 5, 3), weight: clampInt(r.weight, 1, 5, 3),
            sex: r.sex === '女性' ? '女性' : '男性',   // 前に作った新弟子は男性
            aiType: CustomRikishi.AI_TYPES.includes(r.aiType) ? r.aiType : '素直',
            bgColor: CustomRikishi.BG_COLORS.includes(r.bgColor) ? r.bgColor : '',
            skillFrom: typeof r.skillFrom === 'number' ? r.skillFrom : null
        };
        STAT_KEYS.forEach(k => { this.form[k] = clampInt(r[k], 1, 10, 3); });
        document.getElementById('create-name').value = this.form.name;
        document.getElementById('create-yomi').value = this.form.yomi;
        this.fitAccent();
        this.parts = r.parts ? FaceParts.normalize(r.parts) : null;
        this.partsCat = 'face';
        this.drawnOver = !!r.drawnOver;
        // 開いた時はいつも「自分で描く」（パーツの顔は、その上から描き足せる形で開く。パーツのタブでパーツのまま直せる）
        if (this.parts && !r.drawnOver) {
            this.loadFace(null);
            this.faceMode = 'parts';
            this.renderParts();
            this.faceMode = 'draw';
            this.history = [];
        } else {
            this.faceMode = 'draw';
            this.loadFace(r.face);
        }
        this.paintFaceMode();
        this.refresh();
        this.renderList();
        this.dirty = false;
    },

    strength() { return calcStrength(this.form); },
    /** 今直している力士の強さの上限（出世力士は上げた強さまで） */
    limit() {
        if (!this.editingId) return CustomRikishi.STRENGTH_LIMIT;
        if (this._limitId !== this.editingId) { this._limitId = this.editingId; this._limit = CustomRikishi.limitOf(CustomRikishi.load().find(x => x.id === this.editingId)); }
        return this._limit;
    },

    /**
     * 能力のスライダーを動かした時。強さの上限を超える所までは上げられないので、
     * 超える時は上げられる一番上で止めて、強さのゲージを光らせる
     */
    setStat(k, want) {
        const limit = this.limit();
        let v = Math.max(1, Math.min(10, want));
        if (v > this.form[k]) {
            while (v > this.form[k] && calcStrength({ ...this.form, [k]: v }) > limit) v--;
            if (v < want) this.flashLimit();
        }
        if (v !== this.form[k]) { this.form[k] = v; this.markDirty(); }
        this.refresh();
    },

    /**
     * 能力おまかせ：強さ50を使い切るように、6つの能力をランダムに割り振る。
     * 毎回「得意な能力」を1〜2つ決めて上がりやすくし、似たような平均型ばかりにならないようにする。
     */
    randomStats() {
        const limit = this.limit();
        const f = this.form;
        STAT_KEYS.forEach(k => { f[k] = 1; });
        const weight = {};
        STAT_KEYS.forEach(k => { weight[k] = 1; });
        const favorites = [...STAT_KEYS].sort(() => Math.random() - 0.5).slice(0, 1 + Math.floor(Math.random() * 2));
        favorites.forEach(k => { weight[k] = 4; });
        for (let guard = 0; guard < 200; guard++) {
            // もう1上げても強さ50以内に収まる能力だけが候補
            const cands = STAT_KEYS.filter(k => f[k] < 10 && calcStrength({ ...f, [k]: f[k] + 1 }) <= limit);
            if (!cands.length) break;
            const total = cands.reduce((s, k) => s + weight[k], 0);
            let r = Math.random() * total;
            const pick = cands.find(k => (r -= weight[k]) < 0) || cands[cands.length - 1];
            f[pick]++;
        }
        this.markDirty();
        this.refresh();
    },

    flashLimit() {
        const el = document.getElementById('create-strength');
        el.classList.remove('over'); void el.offsetWidth; el.classList.add('over');
    },

    refresh() {
        const f = this.form;
        const str = this.strength();
        const limit = this.limit();

        STAT_KEYS.forEach(k => {
            const valEl = document.getElementById(`create-val-${k}`);
            valEl.textContent = f[k];
            // カードと同じく、3以下は赤・8以上は青
            valEl.classList.toggle('stat-low', f[k] <= 3);
            valEl.classList.toggle('stat-high', f[k] >= 8);
            const slider = document.getElementById(`create-stat-${k}`);
            if (slider && parseInt(slider.value, 10) !== f[k]) slider.value = f[k];
        });

        document.getElementById('create-strength-val').textContent = str;
        document.getElementById('create-strength-fill').style.width = `${Math.min(100, str / limit * 100)}%`;
        const type = calcPlayType(f);
        document.getElementById('create-type').textContent = type + 'タイプ';
        document.getElementById('create-cost').textContent = costFromStrength(str);

        const paint = (id, v) => document.querySelectorAll(`#${id} .create-choice`)
            .forEach(b => b.classList.toggle('active', String(b.dataset.v) === String(v)));
        ['height', 'weight'].forEach(k => {
            document.getElementById(`create-${k}`).value = f[k];
            document.getElementById(`create-${k}-val`).textContent = f[k];
        });
        paint('create-sex', f.sex);
        paint('create-ai', f.aiType);
        // ギノウ継承：受け継いだ技能の名前
        const sk = CustomRikishi.inheritedSkill(f.skillFrom);
        const cur = document.getElementById('create-skill-cur');
        if (cur) {
            const esc = s => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
            // カタカナの読み（小さく）と技能名を2段で（行の中に収める）
            cur.innerHTML = sk.skillName && sk.skillName !== 'なし'
                ? `<span class="sk-ruby">${esc(sk.skillRuby)}</span><span class="sk-name">${esc(sk.skillName)}</span>`
                : `<span class="sk-name sk-none">まだ受け継いでいない</span>`;
        }
        document.querySelectorAll('.create-bg-swatch')
            .forEach(b => b.classList.toggle('active', b.dataset.color === f.bgColor));

        // 削除は、選ぶ画面（新弟子一覧の下）だけに置く。作る画面は「保存」だけ（右上）
        document.getElementById('create-pick-delete').disabled = !this.editingId;
        document.getElementById('create-pick-edit').textContent = this.editingId ? '編集' : '作成';   // まだ作っていない番号を選んだ時は「作成」
        this.updatePreview();
    },

    paintTools() {
        document.querySelectorAll('#create-tools [data-tool]').forEach(b => b.classList.toggle('active', b.dataset.tool === this.tool));
        document.querySelectorAll('.create-color').forEach(b => b.classList.toggle('active', b.dataset.color === this.color && this.tool !== 'eraser'));
        // キャンバスのカーソル：移動は手のひら、ズームは何もしない
        if (this.canvas) {
            this.canvas.style.cursor = { move: 'grab', zoom: 'default' }[this.tool] || 'crosshair';
        }
        // ズーム中は丸の代わりに倍率（％）を出す
        const zoomVal = document.getElementById('create-zoom-val');
        const dot = document.getElementById('create-size-dot');
        if (this.tool === 'zoom') {
            const v = parseInt(document.getElementById('create-size').value, 10) || 0;
            if (zoomVal) { zoomVal.textContent = `${Math.round(this.zoomScale(v) * 100)}%`; zoomVal.style.display = ''; }
            if (dot) dot.style.display = 'none';
            return;
        }
        if (zoomVal) zoomVal.style.display = 'none';
        if (dot) dot.style.display = '';
        // 太さの見本の丸（消しゴムは実際に2倍の太さで消える）
        if (dot) {
            const px = (this.tool === 'eraser') ? this.size * 2 : this.size;
            dot.style.width = dot.style.height = `${Math.min(px, 40)}px`;
            dot.style.background = (this.tool === 'eraser') ? '#fff' : this.color;
        }
    },

    /**
     * 左の見本：力士選択画面と同じ力士カードで見せる。能力や顔を変えるとその場で書き換わる。
     * カードの描画は ui.updatePreview をそのまま使う（見た目を揃えるため）。
     * そのために作りかけの力士を一瞬だけ RIKISHI_DATA に入れ、描いたらすぐ取り除く。
     */
    updatePreview() {
        this.paintTools();
        if (this._previewQueued) return;
        this._previewQueued = true;
        requestAnimationFrame(() => {
            this._previewQueued = false;
            const box = document.getElementById('preview-create');
            if (!box || !this.form) return;
            // 登場の動きは画面を開いた最初の1回だけ（数値を変えるたびに飛び込んでくると見づらい。描く前に付ける：js/ui/card_dock.js）
            // 選ぶ画面で、まだ誰も選んでいない（新しく作る枠）時は、顔の無い体を出さず、動かさない
            const empty = this.mode === 'pick' && !this.editingId;
            // 新しく作り始めたばかりで、顔がまだ何も無い時は、顔の無い体に登場の動きをさせない（この後も新弟子では動かさない）
            const blankNew = !this.editingId && !this.drawnOver && !this.parts;
            if (blankNew && !empty) this._cardShown = true;
            box.classList.toggle('create-empty', empty);
            box.classList.toggle('no-dock', !!this._cardShown || empty);
            this.renderCard('create', box);
            if (empty) return;   // 次に誰かを選んだ時に一度だけ登場の動きを見せる
            this._cardShown = true;
        });
    },

    /** 作っている顔の肌の色（#rrggbb）。取組の体と同じ求め方（js/room/dressing.js の faceSkin）。取れなければ null */
    previewSkin() {
        // パーツで作っている間は輪郭の色から（目や口を変えても体の色は変わらない）
        if (this.faceMode === 'parts' && this.parts && this.parts.face && !this.drawnOver) return CustomRikishi.skinOfColor(this.parts.face.color) || null;
        if (!this.canvas || typeof Dressing === 'undefined' || !Dressing.midSkin) return null;
        try {
            const src = this.canvas, W = 100, H = Math.max(1, Math.round(100 * src.height / src.width));
            const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
            const ctx = cv.getContext('2d'); ctx.drawImage(src, 0, 0, W, H);
            const c = Dressing.midSkin(ctx.getImageData(0, 0, W, H).data, W, 20, Math.round(H * 0.5), 80, Math.round(H * 0.85));
            if (!c) return null;
            return '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
        } catch (e) { return null; }
    },

    /** 作りかけの力士のカードを、指定した枠（preview-<playerId>）に描く */
    renderCard(playerId, box) {
        if (typeof game === 'undefined' || !game.ui) return;
        const PREVIEW_ID = -100;
        const f = this.form;
        const d = CustomRikishi.toCharData({
            ...f, id: PREVIEW_ID,
            name: (f.name || '').trim() || ' ',
            face: this.canvas ? this.exportFace() : ''
        });
        // 体の肌の色は、顔の絵から今ここで決めて渡す（顔の絵は変えるたびに別物になるので、そのままだと
        // 体を塗り直す間だけ元の色の体が出て、パーツを変えるたびに体の色がちらついていた。色が同じなら塗り直さない）
        const skin = this.previewSkin();
        if (skin) d.skinColor = skin;
        RIKISHI_DATA.push(d);
        try { game.ui.updatePreview(playerId, PREVIEW_ID); }
        finally {
            const i = RIKISHI_DATA.indexOf(d);
            if (i >= 0) RIKISHI_DATA.splice(i, 1);
        }
        // 操作の欄（P1/P2/CPU）は、作る画面では1Pとして見せる
        const ctrl = box.querySelector('.preview-badge-control');
        if (ctrl) ctrl.textContent = 'P1';
        // 四股名が未記入の間は、カードの名前の欄に何も書かない
        if (!(f.name || '').trim()) {
            const nameEl = box.querySelector('.preview-name');
            if (nameEl) nameEl.textContent = '';
        }
    },

    /** カードを押した時：団体戦の詳細と同じく、画面の真ん中に大きく出す（背景を押すと閉じる） */
    showBigCard() {
        const existing = document.getElementById('char-detail-overlay');
        if (existing) existing.remove();
        const ov = document.createElement('div');
        ov.id = 'char-detail-overlay';
        ov.className = 'char-detail-overlay create-detail';
        ov.innerHTML = `<div class="char-detail-card"><div class="preview-box" id="preview-detailview"></div></div>`;
        document.body.appendChild(ov);
        this.renderCard('detailview', document.getElementById('preview-detailview'));
        ov.addEventListener('click', () => ov.remove());
    },

    /** ヨミは8文字以内のひらがな */
    YOMI_MAX: 8,
    yomiOk(v) { v = String(v || ''); return v.length <= this.YOMI_MAX && /^[ぁ-んゔヴー]*$/.test(v); },

    /** お知らせだけの小さな画面（ボタンは「OK」だけ） */
    notice(message) {
        return this.ask(message, 'OK', { single: true });
    },

    /** はい／いいえを選ぶ小さな画面を出す。はいなら true（single なら「OK」だけ） */
    ask(message, okLabel = 'はい', { single = false, cancelLabel = 'キャンセル' } = {}) {
        return new Promise(resolve => {
            const wrap = document.getElementById('create-confirm');
            document.getElementById('create-confirm-msg').textContent = message;
            const ok = document.getElementById('create-confirm-ok');
            const cancel = document.getElementById('create-confirm-cancel');
            ok.textContent = okLabel;
            cancel.textContent = cancelLabel;
            // 「はい／いいえ」の時は、はい を左に
            wrap.classList.toggle('yes-first', cancelLabel === 'いいえ');
            cancel.style.display = single ? 'none' : '';
            const done = (v) => { wrap.classList.remove('active'); ok.onclick = cancel.onclick = null; resolve(v); };
            ok.onclick = () => done(true);
            cancel.onclick = () => done(false);
            wrap.onclick = (e) => { if (e.target === wrap) done(false); };
            wrap.classList.add('active');
        });
    },

    // ---------------------------------------------------------------
    // 保存・削除・一覧
    // ---------------------------------------------------------------
    async save() {
        // 記号の一部は画面の表示を壊すことがあるので使えないようにする
        const name = (this.form.name || '').replace(/[<>&"'`\\]/g, '').trim();
        const list = CustomRikishi.load();

        // 登録できない理由があれば、まとめて知らせる
        const errors = [];
        if (!name) errors.push('ナマエを入れてください');
        else if (name.length > CustomRikishi.NAME_MAX) errors.push(`四股名は${CustomRikishi.NAME_MAX}文字までです`);
        if (!this.yomiOk(this.form.yomi)) errors.push(`ヨミは${this.YOMI_MAX}文字以内のひらがなで入力してください`);
        if (this.isCanvasEmpty()) errors.push('顔を描いてください');
        if (this.strength() > this.limit()) errors.push(`強さが${this.limit()}を超えています`);
        if (!this.editingId && list.length >= CustomRikishi.slotCount()) {
            errors.push(`新弟子の枠がいっぱいです（${CustomRikishi.slotCount()}枠）。枠を開けるか、誰かを削除してください`);
        }
        if (errors.length) {
            await this.notice('保存できません\n\n' + errors.map(e => '・' + e).join('\n'));
            if (!name) document.getElementById('create-name').focus();
            return;
        }

        // 登録できる時は、保存してよいか確かめる
        const question = this.editingId
            ? `${name} の変更を保存しますか？`
            : `${name} を入門させますか？`;
        if (!await this.ask(question, '保存する')) return;
        const rec = {
            v: CustomRikishi.VERSION,
            id: this.editingId || CustomRikishi.nextId(list),
            name,
            // よみがなとアクセント（呼び上げの声で読む）
            yomi: (typeof YomiVoice !== 'undefined') ? YomiVoice.normalize(this.form.yomi) : '',
            accent: (this.form.accent || []).slice(),
            face: this.exportFace(),
            height: this.form.height, weight: this.form.weight,
            sex: this.form.sex,
            aiType: this.form.aiType,
            bgColor: this.form.bgColor || '',
            skillFrom: CustomRikishi.inheritedSkill(this.form.skillFrom).skillFrom,   // ギノウ継承（元の力士の番号）
            // パーツで作った時のレシピ（あとでパーツのまま直せるように）。描き足したかどうかも残す
            parts: this.parts || null,
            drawnOver: this.faceMode === 'draw' && this.drawnOver,
            updated: new Date().toISOString()
        };
        STAT_KEYS.forEach(k => { rec[k] = this.form[k]; });
        // 出世力士の印と記録は、直しても残す
        const prev = list.find(r => r.id === rec.id);
        if (prev && prev.shusse) { rec.shusse = true; rec.shusseMax = prev.shusseMax; rec.shusseInfo = prev.shusseInfo; rec.shusseSkill = prev.shusseSkill; }

        const idx = list.findIndex(r => r.id === rec.id);
        if (idx >= 0) list[idx] = rec; else list.push(rec);
        if (!CustomRikishi.saveAll(list)) { await this.notice('保存できませんでした\n（端末の空き容量が足りない可能性があります）'); return; }
        CustomRikishi.injectAll();

        const wasNew = !this.editingId;
        this.editingId = rec.id;
        this.toast(wasNew ? `${name} が入門しました！` : `${name} を保存しました`);
        if (wasNew && typeof SoundFX !== 'undefined') SoundFX.playVoice('dosukoi');
        this.refresh();
        this.renderList();
        this.dirty = false;
        // 保存したら新弟子一覧へ（保存した力士を選んだまま）
        this.setMode('pick');
    },

    async remove() {
        if (!this.editingId) return;
        const list = CustomRikishi.load();
        const r = list.find(x => x.id === this.editingId);
        if (!r || !await this.ask(`${r.name} を削除しますか？（元に戻せません）`, '削除する')) return;
        CustomRikishi.saveAll(list.filter(x => x.id !== this.editingId));
        CustomRikishi.injectAll();
        this.toast(`${r.name} を削除しました`);
        const rest = CustomRikishi.load();
        if (rest.length) this.edit(rest[0].id); else this.newRikishi();
        this.setMode('pick');
    },

    /**
     * 新弟子一覧：作れる数（5人）のマスを最初から並べる。
     * 作った力士のマスを押すとその力士を直せる。空きマスを押すと新しく作る。
     */
    renderList() {
        const box = document.getElementById('create-list');
        if (!box) return;
        const list = CustomRikishi.load();
        box.innerHTML = '';
        // 新しく作っている間は、最初の空きマスを「いま作っているマス」として光らせる
        let newMarked = false;
        const addNo = (b, i) => b.insertAdjacentHTML('beforeend', `<span class="create-list-no">${i + 1}</span>`);   // 枠の左上の番号
        const open = CustomRikishi.slotCount();
        for (let i = 0; i < CustomRikishi.MAX_COUNT; i++) {
            const r = list[i];
            const b = document.createElement('button');
            if (i >= open && !r) {
                // まだ開いていない枠：ドスコインで開ける（次の1枠だけ）
                const n = i + 1, cost = CustomRikishi.slotCost(n);
                b.className = 'create-list-item create-list-locked' + (i === open ? ' next' : '');
                b.innerHTML = `<span class="create-lock">🔒</span><span class="create-lock-cost"><span class="dc-mark" aria-label="DC"></span>${cost}</span>`;
                b.onclick = () => this.buySlot(n);
                addNo(b, i);
                box.appendChild(b);
                continue;
            }
            if (r) {
                // 力士選択画面のアイコンと同じ見た目：顔＋タイプ別の背景、右下にコスト
                const d = CustomRikishi.toCharData(r);
                b.className = 'create-list-item create-list-char' + (r.id === this.editingId ? ' active' : '');
                const bgCss = charBgCss(d);
                b.style.backgroundImage = bgCss ? `url('${IconFace.path(r.face)}'), ${bgCss}` : `url('${IconFace.path(r.face)}')`;
                b.innerHTML = costBadgeHtml(d['コスト'], false) + `<span class="create-list-name">${escapeHtml(r.name || '')}</span>`;
                b.onclick = () => this.switchTo(r.id);
            } else {
                const active = !this.editingId && !newMarked;
                if (active) newMarked = true;
                b.className = 'create-list-item create-list-empty' + (active ? ' active' : '');
                b.innerHTML = '<span class="create-list-plus">＋</span>';
                b.onclick = () => this.switchTo(null);
            }
            addNo(b, i);
            box.appendChild(b);
        }
        document.getElementById('create-count').textContent = `${list.length} / ${open}`;
        if (typeof DosuCoin !== 'undefined') DosuCoin.paint();
    },

    /** 新弟子の n 枠目を、ドスコインで開ける */
    async buySlot(n) {
        const open = CustomRikishi.slotCount();
        if (n !== open + 1) { await this.notice(`先に${open + 1}枠目を開けてください`); return; }
        const cost = CustomRikishi.slotCost(n), have = DosuCoin.balance();
        if (have < cost) { await this.notice(`ドスコインが足りません\n\n${n}枠目：${cost}DC（持っている数：${have}DC）`); return; }
        // 枠を開ける時は、いつも確かめる（デバッグルームの DC無限の時も）
        const after = have === Infinity ? '（DC無限）' : `（持っている数：${have}DC → ${have - cost}DC）`;
        if (!await this.ask(`${cost}DC で${n}枠目を開けますか？\n${after}`, '開ける')) return;
        if (!DosuCoin.spend(cost)) return;
        DosuCoin.state().slots = n;
        DosuCoin.save();
        this.renderList();
    },

    /** 一覧のマスを押した時：保存していない変更があれば確認してから切り替える */
    async switchTo(id) {
        // 選ぶ画面で、選んでいる枠をもう一度押したら編集画面へ
        // 選んでいる力士をもう一度押しても何もしない（編集画面へは「編集」ボタンで）
        if (id === this.editingId) return;
        if (!await this.confirmDiscard()) return;
        if (id) {
            this.edit(id);
            // 新弟子一覧で選ぶ力士を変えたら、シコナを呼び上げる（ヨミがあれば）
            if (this.mode === 'pick') this.playYomi();
        }
        else { this.newRikishi(); this.renderList(); }
    },

    toast(msg) {
        if (typeof settings !== 'undefined' && settings.showToast) settings.showToast(msg);
        else alert(msg);
    }
};

function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
