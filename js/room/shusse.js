/**
 * shusse.js
 * 一人用モード「出世街道」。入門で作った新弟子を、16歳の幕下の一番下から30歳まで（15場所）育てる。
 *
 *   1場所＝1年：行動1回（稽古・巡業・休養）→ 本場所（15番。前半8番はオート・後半7番は操作）→ 番付発表。
 *   設計のまとめ：Claude Docs「スモチャン 出世街道モード 設計まとめ」。
 *
 *   ここまでに作った物（土台）：
 *     ・はじめの画面（セーブ3つ。続きから・消す・新しく始める）
 *     ・新しく始める：新弟子を選ぶ → 難易度を選ぶ（かんたん・ふつう・むずかしい）
 *     ・番付の画面（幕内・十両・幕下を並べ、自分の段を光らせる）
 *
 *   顔ぶれと初期番付はスプシの BANZUKE シート（tools/build_data.js が data_local.js に写す）。
 *     名簿の行は力士IDだけで、能力・顔はいつもの力士のデータ（RIKISHI_DATA）を使う。
 *     モブの行は、能力・思考・体格・肌の色・顔の絵（assets/img/faces/mob/）を自分で持つ。
 *
 *   セーブはこの端末に3つ（KEY。引継ぎでも運ぶ：js/core/cloud_save.js の TRANSFER_KEYS）。
 *     新弟子の能力などは始めた時に写して持つ（入門で直しても、出世街道の力士は変わらない）。
 *     顔の絵だけは大きいので写さず、入門の新弟子の顔を見に行く（消された時は顔なし）。
 */
const Shusse = {
    KEY: 'sumocham-shusse',
    SLOTS: 3,
    START_AGE: 16,
    LAST_BASHO: 15,          // 15場所目（30歳）を終えたら引退
    ACTIONS: 1,              // 1年の行動の数
    SEASONS: ['春', '夏', '秋', '冬'],   // 年ごとに替わる（season()）
    DIVS: ['幕内', '十両', '幕下'],
    MOB_ID_BASE: 5000,       // モブの力士ID（スプシの力士・新弟子と重ならないように）
    PLAYER_ID: 4999,         // 取組の時の自分の力士ID

    // 難易度：CPU の強さ（ai.js の cpuLevel 1=幕下〜7=横綱）を段ごとに決める。並びは 幕下・十両・幕内
    LEVELS: {
        'かんたん':   { cpu: [1, 2, 3], cap: '相撲に慣れていない人に' },
        'ふつう':     { cpu: [3, 4, 5], cap: 'ほどよい歯ごたえ' },
        'むずかしい': { cpu: [5, 6, 7], cap: 'リアルの角界くらいシビアかも' }
    },
    LEVEL_NAMES: ['かんたん', 'ふつう', 'むずかしい'],

    // ---------------------------------------------------------------
    // 保存
    // ---------------------------------------------------------------
    _s: null,
    state() {
        if (this._s) return this._s;
        let s = null;
        try { s = JSON.parse(localStorage.getItem(this.KEY) || 'null'); } catch (e) { s = null; }
        if (!s || typeof s !== 'object') s = {};
        if (!Array.isArray(s.slots)) s.slots = [];
        for (let i = 0; i < this.SLOTS; i++) if (!s.slots[i] || typeof s.slots[i] !== 'object') s.slots[i] = null;
        s.slots.length = this.SLOTS;
        this._s = s;
        return s;
    },
    save() {
        try { localStorage.setItem(this.KEY, JSON.stringify(this.state())); return true; }
        catch (e) { console.warn('出世街道を保存できませんでした', e); return false; }
    },
    slot(i) { return this.state().slots[i] || null; },
    /** 今遊んでいるセーブ */
    cur: null,
    curSlot: -1,
    saveCur() {
        if (this.curSlot < 0 || !this.cur) return;
        this.cur.updated = Date.now();
        this.state().slots[this.curSlot] = this.cur;
        this.save();
    },

    // ---------------------------------------------------------------
    // 顔ぶれ（スプシの BANZUKE シート）
    // ---------------------------------------------------------------
    _roster: null,
    /** 51人（自分を除く）。キーは 名簿＝'c<力士ID>'、モブ＝'m<モブID>' */
    roster() {
        if (this._roster) return this._roster;
        const text = (typeof LOCAL_CSV !== 'undefined' && LOCAL_CSV.BANZUKE) ? LOCAL_CSV.BANZUKE : '';
        const rows = this.parseCsv(text);
        const head = rows.shift() || [];
        const col = n => head.indexOf(n);
        const get = (r, n) => String(r[col(n)] ?? '').trim();
        const list = [];
        rows.forEach(r => {
            const kind = get(r, '区分');
            if (kind === '名簿') {
                const id = parseInt(get(r, '力士ID'), 10);
                if (!Number.isFinite(id)) return;
                list.push({ key: 'c' + id, named: true, charId: id, rank: get(r, '地位'), name: get(r, '名前') });
            } else if (kind === 'モブ') {
                // スプシは頭の0を落とすので、3桁にそろえる（021）
                const mob = get(r, 'モブID') ? String(parseInt(get(r, 'モブID'), 10)).padStart(3, '0') : '';
                if (!mob || mob === 'NaN') return;
                const stats = {};
                [['power', 'チカラ'], ['tech', 'ギジュツ'], ['speed', 'ハヤサ'], ['stamina', 'タイリョク'], ['spirit', 'キモチ'], ['reversal', 'ギャクテン']]
                    .forEach(([k, n]) => { stats[k] = clampInt(get(r, n), 1, 10, 3); });
                list.push({
                    key: 'm' + mob, named: false, mobId: mob, rank: get(r, '地位'), name: get(r, '名前'), yomi: get(r, 'ヨミ'),
                    img: get(r, '画像ファイル'), stats, aiType: get(r, '思考') || '素直',
                    height: clampInt(get(r, '身長スコア'), 1, 5, 3), weight: clampInt(get(r, '体重スコア'), 1, 6, 3),
                    skinColor: /^#[0-9a-f]{6}$/i.test(get(r, '肌の色')) ? get(r, '肌の色') : ''
                });
            }
        });
        this._roster = list;
        return list;
    },
    /** 簡単な CSV 読み（"..." の中の , と改行に対応） */
    parseCsv(text) {
        const rows = []; let row = [], cell = '', q = false;
        const s = String(text || '').replace(/^\uFEFF/, '');
        for (let i = 0; i < s.length; i++) {
            const c = s[i];
            if (q) { if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; continue; }
            if (c === '"') q = true;
            else if (c === ',') { row.push(cell); cell = ''; }
            else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
            else cell += c;
        }
        if (cell || row.length) { row.push(cell); rows.push(row); }
        return rows.filter(r => r.some(x => String(x).trim()));
    },
    entry(key) { return this.roster().find(e => e.key === key) || null; },

    /** 取組で使う力士データ（RIKISHI_DATA の1件と同じ形）。key：'player'・'c19'・'m021' */
    charData(key) {
        if (key === 'player') return this.playerData();
        const e = this.entry(key);
        if (!e) return null;
        if (e.named) return (typeof RIKISHI_DATA !== 'undefined' ? RIKISHI_DATA : []).find(d => d.id === e.charId) || null;
        const type = calcPlayType(e.stats);
        const total = calcStrength(e.stats);
        return {
            id: this.MOB_ID_BASE + parseInt(e.mobId, 10), mob: true, custom: false, draft: false,
            name: e.name, nickname: '', img: e.img, desc: type + 'タイプ', playType: type, aiType: e.aiType, ...e.stats,
            voice: (e.yomi && typeof YomiVoice !== 'undefined' && YomiVoice.encode) ? YomiVoice.encode(e.yomi) : '',
            slot: NaN, total, height: e.height, weight: e.weight, category: 'モブ', costume: '', bgImage: '',
            ...(e.skinColor ? { skinColor: e.skinColor } : {}),
            'コスト': costFromStrength(total), skillFrom: null, skillName: '', skillDesc: '', skillRuby: ''
        };
    },
    /** モブの力士IDから力士データ（取組の外では RIKISHI_DATA に居ないので、肌の色を決める時に使う：js/room/dressing.js の charById） */
    mobById(id) { return id > this.MOB_ID_BASE ? this.charData('m' + String(id - this.MOB_ID_BASE).padStart(3, '0')) : null; },
    strengthOf(key) {
        if (key === 'player') return this.cur ? calcStrength(this.effectiveStats ? this.effectiveStats(this.cur) : this.cur.deshi.stats) : 0;
        const d = this.charData(key);
        return d ? (Number.isFinite(d.total) ? d.total : calcStrength(d)) : 0;
    },
    nameOf(key) {
        if (key === 'player') return this.cur ? this.cur.deshi.name : '';
        const e = this.entry(key);
        if (!e) return '？';
        if (e.named) { const d = this.charData(key); return d ? d.name : e.name; }
        return e.name;
    },
    faceOf(key) {
        if (key === 'player') return this.deshiFace(this.cur);
        const d = this.charData(key);
        return d && d.img ? IconFace.path(d.img) : '';
    },

    // ---------------------------------------------------------------
    // 自分（新弟子）
    // ---------------------------------------------------------------
    deshiList() { return (typeof CustomRikishi !== 'undefined') ? CustomRikishi.load() : []; },
    /** 入門の新弟子を写す（顔の絵など大きい物は写さない） */
    copyDeshi(r) {
        const out = {};
        Object.keys(r).forEach(k => {
            if (k === 'face') return;
            const v = r[k];
            if (typeof v === 'string' && v.length > 2000) return;   // 絵（dataURL）は写さない
            out[k] = v;
        });
        out.src = r.id;
        out.stats = {};
        STAT_KEYS.forEach(k => { out.stats[k] = clampInt(r[k], 1, 10, 3); delete out[k]; });
        return out;
    },
    deshiFace(sv) {
        if (!sv) return '';
        const r = this.deshiList().find(x => x.id === sv.deshi.src);
        return r && r.face ? IconFace.path(r.face) : '';
    },
    playerData() {
        if (!this.cur || typeof CustomRikishi === 'undefined') return null;
        const sv = this.cur, d = sv.deshi;
        const r = this.deshiList().find(x => x.id === d.src);
        const st = this.effectiveStats ? this.effectiveStats(sv) : d.stats;
        const rec = { ...d, ...st, id: this.PLAYER_ID, face: r ? r.face : '', skillFrom: null };
        delete rec.stats;
        const out = CustomRikishi.toCharData(rec);
        out.shusse = true;
        // ギノウ：付けている仲間の物（レジェンドの技能も使えるように、ここで入れる）
        const m = sv.skill ? this.charData(sv.skill) : null;
        if (m && m.skillName && m.skillName !== 'なし') Object.assign(out, { skillFrom: m.id, skillName: m.skillName, skillDesc: m.skillDesc || '', skillRuby: m.skillRuby || '' });
        return out;
    },

    // ---------------------------------------------------------------
    // 番付
    // ---------------------------------------------------------------
    /** 初期番付（スプシの並び）＋一番下に自分 */
    initialBanzuke() {
        const list = this.roster().map(e => ({ k: e.key, r: e.rank }));
        const last = list.length ? list[list.length - 1].r : '幕下1枚目東';
        list.push({ k: 'player', r: this.nextRank(last) });
        return list;
    },
    /** その地位の次（東の次は同じ枚目の西、西の次は1枚下の東） */
    nextRank(r) {
        const m = String(r).match(/^(.+?)(\d+)枚目(東|西)$/);
        if (!m) return r;
        return m[3] === '東' ? `${m[1]}${m[2]}枚目西` : `${m[1]}${+m[2] + 1}枚目東`;
    },
    divOf(rank) {
        const r = String(rank || '');
        if (r.startsWith('十両')) return '十両';
        if (r.startsWith('幕下')) return '幕下';
        return '幕内';
    },
    /** 自分の今の地位 */
    myRank(sv = this.cur) {
        const e = sv && sv.banzuke.find(x => x.k === 'player');
        return e ? e.r : '';
    },
    /** 段のCPUの強さ（難易度と段で決める） */
    cpuLevel(div, sv = this.cur) {
        const L = this.LEVELS[sv && sv.level] || this.LEVELS['ふつう'];
        return L.cpu[div === '幕内' ? 2 : div === '十両' ? 1 : 0];
    },
    /** 表に出す短い地位（前頭1枚目東 → 前頭一 東） */
    shortRank(r) {
        const kan = n => '〇一二三四五六七八九十'[n] || String(n);
        const num = n => n <= 10 ? kan(n) : n < 20 ? '十' + kan(n - 10) : String(n);
        const m = String(r).match(/^(.+?)(\d+)枚目(東|西)$/);
        if (m) return { pos: m[1] + num(+m[2]), side: m[3] };
        const m2 = String(r).match(/^(.+?)(東|西)$/);
        if (m2) return { pos: m2[1], side: m2[2] };
        return { pos: String(r), side: '' };
    },
    season(sv = this.cur) { return (sv.basho - 1) % 4; },
    acted(sv = this.cur) { return (sv.turn || 0) >= this.ACTIONS; },
    ageOf(sv) { return this.START_AGE + (sv.basho - 1); },

    // ---------------------------------------------------------------
    // 画面
    // ---------------------------------------------------------------
    view: 'top',          // top：セーブを選ぶ／pick：新弟子を選ぶ／level：難易度／banzuke：番付
    pickSlot: -1,
    pickDeshi: null,
    pickLevel: 'ふつう',
    delArm: -1,           // 「消す」を一度押したセーブ（もう一度で消す）

    isOpen() { return !!document.getElementById('shusse-screen')?.classList.contains('active'); },
    open() {
        if (!document.getElementById('shusse-screen')) this.build();
        this.view = 'top'; this.delArm = -1;
        this.render();
        Curtain.run(() => {
            document.querySelectorAll('.screen.active').forEach(s => s.classList.remove('active'));
            document.getElementById('shusse-screen').classList.add('active');
            if (typeof initFastScale === 'function') initFastScale();
        });
    },
    close() {
        this.saveCur();
        this.cur = null; this.curSlot = -1;
        Curtain.run(() => {
            document.getElementById('shusse-screen').classList.remove('active');
            document.getElementById('start-screen').classList.add('active');
            if (typeof initFastScale === 'function') initFastScale();
            setTimeout(() => this.navToMenu(), 80);
        });
    },
    /** 戻る（取消）：画面ごとに一つ前へ */
    back() {
        if (this.view === 'pick') this.go('top');
        else if (this.view === 'level') this.go('pick');
        else if (this.view === 'injury') return;   // ケガはどれかを選ぶまで戻れない
        else if (this.view === 'register') this.go('retired');
        else if (this.view === 'meikan') this.go(this.meikanFrom === 'retired' && this.cur ? 'retired' : 'top');
        else if (this.view === 'action' || this.view === 'basho') this.menuBack();
        else if (this.view === 'banzuke' || this.view === 'happyo') return;
        else if (this.view === 'retired') this.quitRun();
        else this.close();
    },
    /** 記録して、セーブを選ぶ画面へ */
    quitRun() { this.meet = null; this.msg = ''; this.saveCur(); this.cur = null; this.curSlot = -1; this.go('top'); },
    go(view) { this.view = view; this.delArm = -1; this.render(); },

    build() {
        const scr = document.createElement('div');
        scr.id = 'shusse-screen';
        scr.className = 'screen';
        scr.innerHTML = `
            <div class="net-scaling-wrapper ss-wrap">
                <button class="back-to-top-btn ss-back">戻る</button>
                <div class="ss-title"></div>
                <div class="ss-sub"></div>
                <div class="ss-body"></div>
            </div>`;
        document.body.appendChild(scr);
        scr.querySelector('.ss-back').onclick = () => this.back();
        if (typeof initFastScale === 'function') initFastScale();
    },
    esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
    faceHtml(src, cls = '') {
        return src ? `<span class="ss-face ${cls}" style="background-image:url('${this.esc(src)}')"></span>` : `<span class="ss-face ss-face-none ${cls}"></span>`;
    },
    fmtDate(t) { const d = new Date(t); return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; },

    render() {
        const scr = document.getElementById('shusse-screen');
        if (!scr) return;
        scr.dataset.view = this.view;
        const T = { top: ['出世街道', ''], pick: ['新弟子を選ぶ', ''], level: ['難易度を選ぶ', ''], banzuke: ['番付', ''], basho: ['本場所', ''], happyo: ['番付発表', ''], retired: ['引退', ''], action: ['稽古場', ''], injury: ['ケガ', ''], register: ['出世力士の登録', ''], meikan: ['力士名鑑', ''] }[this.view];
        scr.querySelector('.ss-title').textContent = T[0];
        scr.querySelector('.ss-sub').textContent = T[1];
        const body = scr.querySelector('.ss-body');
        body.innerHTML = this['html_' + this.view]();
        this['wire_' + this.view](body);
        this.syncNav();
    },

    // --- はじめ：セーブ3つ ---
    html_top() {
        return `<div class="ss-slots">${[0, 1, 2].map(i => {
            const sv = this.slot(i);
            if (!sv) return `<button class="ss-slot ss-slot-empty" data-i="${i}" type="button"><span class="ss-slot-no">記録${i + 1}</span><span class="ss-slot-new">新しく始める</span></button>`;
            const done = sv.retired ? '<span class="ss-slot-done">引退</span>' : '';
            return `<div class="ss-slot-wrap"><button class="ss-slot" data-i="${i}" type="button">
                <span class="ss-slot-no">記録${i + 1}</span>
                ${this.faceHtml(this.deshiFace(sv), 'ss-slot-face')}
                <span class="ss-slot-name">${this.esc(sv.deshi.name)}</span>
                <span class="ss-slot-rank">${this.esc(this.myRank(sv))}</span>
                <span class="ss-slot-meta">第${sv.basho}場所・${this.ageOf(sv)}歳・${this.esc(sv.level)}</span>
                <span class="ss-slot-date">${this.fmtDate(sv.updated || sv.created)}</span>${done}
            </button><button class="ss-del${this.delArm === i ? ' armed' : ''}" data-i="${i}" type="button">${this.delArm === i ? '本当に消す' : '消す'}</button></div>`;
        }).join('')}</div>
        <div class="ss-foot"><button class="btn ss-meikan-btn" type="button">力士名鑑（${this.meikan ? this.meikan().length : 0}人）</button></div>`;
    },
    wire_top(body) {
        const mb = body.querySelector('.ss-meikan-btn');
        if (mb) mb.onclick = () => { this.meikanFrom = 'top'; this.go('meikan'); };
        body.querySelectorAll('.ss-slot').forEach(b => {
            b.onclick = () => {
                const i = +b.dataset.i;
                if (this.slot(i)) this.resume(i);
                else { this.pickSlot = i; this.pickDeshi = null; this.go('pick'); }
            };
        });
        body.querySelectorAll('.ss-del').forEach(b => {
            b.onclick = () => {
                const i = +b.dataset.i;
                if (this.delArm !== i) { this.delArm = i; this.render(); return; }
                this.state().slots[i] = null; this.save();
                this.delArm = -1; this.render();
            };
        });
    },
    resume(i) {
        this.cur = this.slot(i); this.curSlot = i;
        const ph = this.cur.phase;
        if (this.cur.injuryPending) { this.injuryWhere = this.cur.injuryPending; this.go('injury'); return; }
        this.go(this.cur.retired ? 'retired' : ph === 'basho' && this.cur.b ? 'basho' : ph === 'happyo' && this.cur.last ? 'happyo' : ph === 'action' ? 'action' : 'banzuke');
    },

    // --- 新弟子を選ぶ ---
    html_pick() {
        const list = this.deshiList();
        if (!list.length) return `<div class="ss-none">新弟子がまだいません<br><button class="btn ss-to-nyumon" type="button">入門へ</button></div>`;
        if (!list.some(r => r.id === this.pickDeshi)) this.pickDeshi = list[0].id;
        return `<div class="ss-deshi">${list.map(r => {
            const st = {}; STAT_KEYS.forEach(k => { st[k] = clampInt(r[k], 1, 10, 3); });
            const total = calcStrength(st), type = calcPlayType(st);
            return `<button class="ss-dcard${r.id === this.pickDeshi ? ' active' : ''}" data-id="${r.id}" type="button">
                ${this.faceHtml(IconFace.path(r.face), 'ss-dcard-face')}
                <span class="ss-dcard-name">${this.esc(r.name || '新弟子')}</span>
                <span class="ss-dcard-type">${this.esc(type)}タイプ</span>
                <span class="ss-dcard-str">強さ <b>${total}</b></span>
            </button>`;
        }).join('')}</div>
        <div class="ss-foot"><button class="btn ss-next" type="button">この力士で始める</button></div>`;
    },
    wire_pick(body) {
        const toNyumon = body.querySelector('.ss-to-nyumon');
        if (toNyumon) { toNyumon.onclick = () => { document.getElementById('shusse-screen').classList.remove('active'); CreateScreen.open(); }; return; }
        body.querySelectorAll('.ss-dcard').forEach(b => {
            b.onclick = () => {
                const id = +b.dataset.id;
                if (this.pickDeshi === id) { this.go('level'); return; }   // 選んでいる札をもう一度で決定
                this.pickDeshi = id; this.render();
            };
        });
        body.querySelector('.ss-next').onclick = () => this.go('level');
    },

    // --- 難易度 ---
    html_level() {
        return `<div class="ss-levels">${this.LEVEL_NAMES.map((n, i) => {
            const L = this.LEVELS[n];
            return `<button class="ss-level ss-level-${i}${n === this.pickLevel ? ' active' : ''}" data-n="${n}" type="button">
                <span class="ss-level-name">${n}</span>
                <span class="ss-level-cap">${this.esc(L.cap)}</span>
            </button>`;
        }).join('')}</div>
        <div class="ss-foot"><button class="btn ss-start" type="button">入門する</button></div>`;
    },
    wire_level(body) {
        body.querySelectorAll('.ss-level').forEach(b => {
            b.onclick = () => {
                if (this.pickLevel === b.dataset.n) { this.start(); return; }
                this.pickLevel = b.dataset.n; this.render();
            };
        });
        body.querySelector('.ss-start').onclick = () => this.start();
    },
    /** 新しく始める：セーブを作って番付へ */
    start() {
        const r = this.deshiList().find(x => x.id === this.pickDeshi);
        if (!r || this.pickSlot < 0) { this.go('pick'); return; }
        const now = Date.now();
        this.cur = {
            v: 1, created: now, updated: now,
            level: this.pickLevel,
            deshi: this.copyDeshi(r),
            basho: 1,              // 何場所目か（1〜15）。年齢は 16＋basho−1
            turn: 0,               // その年にした行動の数（ACTIONS で本場所）
            phase: 'banzuke',      // banzuke：番付を見る／action：行動／basho：本場所
            banzuke: this.initialBanzuke(),
            fatigue: 0, freeExp: 0, injury: null, kyujoLeft: 0,
            exp: {}, mates: [], skill: null,
            history: [],           // 場所ごとの成績 { basho, rank, w, l, kyujo }
            makekoshiRun: 0, retired: false
        };
        this.curSlot = this.pickSlot;
        this.msg = '';
        this.saveCur();
        this.go('banzuke');
    },

    // --- 番付 ---
    html_banzuke() {
        const sv = this.cur;
        if (!sv) return '';
        const mine = this.divOf(this.myRank(sv));
        const cols = this.DIVS.map(div => {
            const rows = sv.banzuke.filter(x => this.divOf(x.r) === div);
            return `<div class="ss-div${div === mine ? ' mine' : ''}">
                <div class="ss-div-head"><span>${div}</span></div>
                <div class="ss-div-rows">${rows.map(x => {
                    const rk = this.shortRank(x.r);
                    return `<div class="ss-row${x.k === 'player' ? ' me' : ''}"><span class="ss-row-side">${rk.side}</span><span class="ss-row-pos">${this.esc(rk.pos)}</span><span class="ss-row-name">${this.esc(this.nameOf(x.k))}</span><span class="ss-row-str">${this.strengthOf(x.k)}</span></div>`;
                }).join('')}</div>
            </div>`;
        }).join('');
        return `<div class="ss-me">
                ${this.faceHtml(this.deshiFace(sv), 'ss-me-face')}
                <div class="ss-me-text"><span class="ss-me-name">${this.esc(sv.deshi.name)}</span><span class="ss-me-rank">${this.esc(this.myRank(sv))}</span></div>
                <div class="ss-me-meta"><span>第<b>${sv.basho}</b>場所</span><span><b>${this.ageOf(sv)}</b>歳</span><span>強さ <b>${this.strengthOf('player')}</b></span><span>${this.esc(sv.level)}</span></div>
                <button class="btn ss-go" type="button">${sv.b ? '本場所へ' : !this.acted(sv) ? '稽古場へ' : '本場所へ'}</button>
            </div>
            <div class="ss-banzuke">${cols}</div>`;
    },
    wire_banzuke(body) {
        body.querySelector('.ss-go').onclick = () => {
            const sv = this.cur;
            if (sv.b) { this.go('basho'); return; }
            if (!this.acted(sv)) { sv.phase = 'action'; this.saveCur(); this.go('action'); return; }
            this.startBasho();
            this.go('basho');
        };
        // 自分の行が見えるように
        const me = body.querySelector('.ss-row.me');
        if (me) me.scrollIntoView({ block: 'center' });
    }
};
window.Shusse = Shusse;
