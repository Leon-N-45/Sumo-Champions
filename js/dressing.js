/**
 * dressing.js
 * 身支度：既存の力士の見た目を変える。
 *   装飾   … 飾りを1つだけつけられる。カードの力士の上でドラッグして好きな所に置ける
 *   まわし … 色を選ぶ（場所は動かせない）。体の画像の紫のまわしを、選んだ色に塗り替える
 *   スキン … スプシ（Characters の「特殊スキンファイル」）に顔画像がある力士だけ、通常と特殊を選べる
 *
 *   ・選べるのは「持っている物」だけ。今は全部はじめから持っている扱い。
 *     将来ガチャや大会の報酬で手に入れる時は Dressing.grant('acc_crown') のように渡す。
 *   ・何をつけているかは力士ごとに、この端末に保存する（localStorage）。
 *   ・遠隔（オンライン対戦）では、自分の側の力士にだけつける（相手の身支度はまだ送っていない）。
 */
const Dressing = {
    STORE_KEY: 'sumocham_dressing_v2',

    // ---------------------------------------------------------------
    // 装飾：顔の箱（100×100。顔は下ぞろえ）に重ねる絵（SVG）。anchor は絵の真ん中（ドラッグで置く時の基準）
    // ---------------------------------------------------------------
    ACCESSORIES: [
        { id: 'acc_sunglasses', name: 'サングラス', anchor: [50, 54],
          svg: '<rect x="29" y="48" width="19" height="12" rx="4" fill="#111"/><rect x="52" y="48" width="19" height="12" rx="4" fill="#111"/>'
             + '<rect x="47" y="51" width="6" height="2.4" fill="#111"/><path d="M29 51 L17 48 M71 51 L83 48" stroke="#111" stroke-width="2.2"/>'
             + '<rect x="32" y="50" width="6" height="2.6" rx="1.2" fill="#fff" opacity=".55"/><rect x="55" y="50" width="6" height="2.6" rx="1.2" fill="#fff" opacity=".55"/>' },
        { id: 'acc_hachimaki', name: 'はちまき', anchor: [50, 41],
          svg: '<path d="M16 41 Q50 30 84 41 L84 48 Q50 37 16 48 Z" fill="#fff" stroke="#b91c1c" stroke-width="1.2"/>'
             + '<circle cx="50" cy="39.5" r="3.6" fill="#dc2626"/>'
             + '<path d="M83 43 L95 35 L96 41 Z M83 46 L96 49 L92 54 Z" fill="#fff" stroke="#b91c1c" stroke-width="1"/>' },
        { id: 'acc_crown', name: '王冠', anchor: [50, 5],
          svg: '<path d="M32 15 L35 -3 L43 7 L50 -8 L57 7 L65 -3 L68 15 Z" fill="#facc15" stroke="#92400e" stroke-width="1.4" stroke-linejoin="round"/>'
             + '<rect x="32" y="12" width="36" height="5" fill="#eab308" stroke="#92400e" stroke-width="1.2"/>'
             + '<circle cx="50" cy="5" r="2.6" fill="#dc2626"/><circle cx="39" cy="9" r="1.8" fill="#2563eb"/><circle cx="61" cy="9" r="1.8" fill="#16a34a"/>' },
        { id: 'acc_mustache', name: 'ひげ', anchor: [50, 71],
          svg: '<path d="M50 70 C44 65 35 67 31 75 C37 72 44 74 50 72 C56 74 63 72 69 75 C65 67 56 65 50 70 Z" fill="#2b1a10"/>' },
        { id: 'acc_flower', name: '花', anchor: [83, 30],
          svg: '<g transform="translate(83 30)"><circle cx="0" cy="-6" r="5" fill="#f472b6"/><circle cx="5.7" cy="-1.9" r="5" fill="#f472b6"/>'
             + '<circle cx="3.5" cy="4.9" r="5" fill="#f472b6"/><circle cx="-3.5" cy="4.9" r="5" fill="#f472b6"/><circle cx="-5.7" cy="-1.9" r="5" fill="#f472b6"/>'
             + '<circle cx="0" cy="0" r="3.6" fill="#fde047"/></g>' },
        { id: 'acc_mask', name: 'マスク', anchor: [50, 75],
          svg: '<path d="M33 66 Q50 62 67 66 L65 82 Q50 88 35 82 Z" fill="#f8fafc" stroke="#94a3b8" stroke-width="1"/>'
             + '<path d="M36 71 Q50 68 64 71 M36 76 Q50 73 64 76" stroke="#cbd5e1" stroke-width="1" fill="none"/>'
             + '<path d="M33 67 L18 60 M67 67 L82 60" stroke="#e2e8f0" stroke-width="1.4"/>' }
    ],

    // ---------------------------------------------------------------
    // まわし：体の画像の紫のまわしを塗り替える色（null は元の紫）
    // ---------------------------------------------------------------
    MAWASHI: [
        { id: 'maw_purple', name: '紫', color: null },
        { id: 'maw_black', name: '黒', color: [34, 34, 38] },
        { id: 'maw_gold', name: '金', color: [222, 172, 30] },
        { id: 'maw_white', name: '白', color: [240, 240, 236] },
        { id: 'maw_red', name: '赤', color: [200, 34, 40] },
        { id: 'maw_green', name: '緑', color: [40, 140, 80] },
        { id: 'maw_pink', name: '桃', color: [240, 110, 160] },
        { id: 'maw_navy', name: '紺', color: [36, 52, 120] }
    ],
    MAWASHI_BASE: [119, 85, 154],   // 体の画像のまわしの紫

    // ---------------------------------------------------------------
    // 保存
    // ---------------------------------------------------------------
    _state: null,

    state() {
        if (this._state) return this._state;
        let s = null;
        try { s = JSON.parse(localStorage.getItem(this.STORE_KEY) || 'null'); } catch (e) { s = null; }
        if (!s || typeof s !== 'object') s = {};
        // 持っている物：今は全部はじめから持っている（将来はガチャ・報酬で増やす）
        if (!Array.isArray(s.owned)) s.owned = [...this.ACCESSORIES, ...this.MAWASHI].map(i => i.id).concat(['skin_special']);
        if (!s.equip || typeof s.equip !== 'object') s.equip = {};
        this._state = s;
        return s;
    },

    save() {
        try { localStorage.setItem(this.STORE_KEY, JSON.stringify(this.state())); } catch (e) { /* 保存できなくても遊べる */ }
    },

    acc(id) { return this.ACCESSORIES.find(i => i.id === id) || null; },
    maw(id) { return this.MAWASHI.find(i => i.id === id) || null; },

    isOwned(id) { return id === 'maw_purple' || this.state().owned.includes(id); },

    /** 装飾・まわし・特殊スキンを手に入れる（ガチャ・大会報酬などから呼ぶ） */
    grant(id) {
        if (this.isOwned(id)) return false;
        this.state().owned.push(id);
        this.save();
        return true;
    },

    /** その力士の身支度 { acc, pos:{x,y}, maw, skin }（つけていない物は null / false） */
    equipOf(charId) {
        const e = this.state().equip[String(charId)] || {};
        return {
            acc: e.acc && this.acc(e.acc) && this.isOwned(e.acc) ? e.acc : null,
            pos: e.pos && typeof e.pos.x === 'number' ? { x: e.pos.x, y: e.pos.y } : { x: 0, y: 0 },
            size: typeof e.size === 'number' ? e.size : 1,
            rot: typeof e.rot === 'number' ? e.rot : 0,   // 装飾の傾き（度。右回りが＋）
            maw: e.maw && this.maw(e.maw) && this.isOwned(e.maw) && e.maw !== 'maw_purple' ? e.maw : null,
            skin: !!e.skin && this.isOwned('skin_special')
        };
    },

    /** 身支度を書きかえる（part の項目だけ） */
    setEquip(charId, part) {
        const key = String(charId);
        const e = { ...(this.state().equip[key] || {}), ...part };
        if (!e.acc) { delete e.pos; delete e.size; delete e.rot; }
        if (!e.acc && !e.maw && !e.skin) delete this.state().equip[key];
        else this.state().equip[key] = e;
        this.save();
    },

    /** 画面に出す時の身支度。遠隔では相手の側の力士にはつけない（side: 'p1' | 'p2'） */
    equipFor(charId, side) {
        const none = { acc: null, pos: { x: 0, y: 0 }, size: 1, rot: 0, maw: null, skin: false };
        if (charId === null || charId === undefined) return none;
        // 遠隔の相手の側：相手が力士を選んだ時に送ってきた身支度（無ければ何もつけない）
        if (this.onlineOther(side)) return this.remoteEquip.get(charId) || none;
        return this.equipOf(charId);
    },

    // --- 遠隔：相手の身支度（相手の力士の番号 → 身支度）。自分の持ち物かどうかは問わない ---
    remoteEquip: new Map(),

    /** 相手に送る身支度（その力士の今の身支度） */
    shareEquip(charId) {
        const e = this.equipOf(charId);
        return { acc: e.acc, pos: e.pos, size: e.size, rot: e.rot, maw: e.maw, skin: e.skin };
    },

    /** 相手から届いた身支度を、確かめてから覚える（知らない装飾・まわしは付けない） */
    setRemoteEquip(charId, e) {
        if (charId === null || charId === undefined) return;
        if (!e || typeof e !== 'object') { this.remoteEquip.delete(charId); return; }
        const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);
        const acc = e.acc && this.acc(e.acc) ? e.acc : null;
        const pos = e.pos && typeof e.pos === 'object' ? this.clampPos({ x: num(e.pos.x, 0), y: num(e.pos.y, 0) }) : { x: 0, y: 0 };
        this.remoteEquip.set(charId, {
            acc, pos: acc ? pos : { x: 0, y: 0 },
            size: Math.max(this.SIZE_MIN, Math.min(this.SIZE_MAX, num(e.size, 1))),
            rot: Math.max(-180, Math.min(180, num(e.rot, 0))),
            maw: e.maw && this.maw(e.maw) && e.maw !== 'maw_purple' ? e.maw : null,
            skin: !!e.skin
        });
    },

    onlineOther(side) {
        return !!(side && typeof Online !== 'undefined' && Online.active && Online.side && side !== Online.side);
    },

    charById(id) { return (typeof RIKISHI_DATA !== 'undefined' ? RIKISHI_DATA : []).find(d => d.id === id) || null; },

    // ---------------------------------------------------------------
    // スキン：顔画像の差しかえ
    // ---------------------------------------------------------------
    /**
     * 顔画像のファイル名を、特殊スキンを選んでいればそのファイル名にする（config.js の faceImagePath から呼ぶ）。
     * 遠隔ではどちらの側の顔か分からないので変えない（自分の取組の顔は applyTo で変える）
     */
    mapFace(img) {
        if (!img || img.includes('/') || (typeof Online !== 'undefined' && Online.active)) return img;
        const c = (typeof RIKISHI_DATA !== 'undefined' ? RIKISHI_DATA : []).find(d => d.img === img && d.skin && !d.custom);
        return c && this.equipOf(c.id).skin ? c.skin : img;
    },

    // ---------------------------------------------------------------
    // 顔に重ねる（装飾）
    // ---------------------------------------------------------------
    /** 装飾の置き方（動かした分と、絵の真ん中を中心にした傾き・大きさ） */
    accTransform(a, p, size, rot) {
        const [ax, ay] = a.anchor, s = size || 1, r = rot || 0;
        return `translate(${(p.x + ax).toFixed(1)} ${(p.y + ay).toFixed(1)}) rotate(${r}) scale(${s.toFixed(2)}) translate(${-ax} ${-ay})`;
    },

    accSvg(eq, cls = 'dress-acc') {
        const a = eq.acc && this.acc(eq.acc);
        if (!a) return '';
        const p = eq.pos || { x: 0, y: 0 };
        return `<svg class="${cls}" viewBox="0 0 100 100" overflow="visible" aria-hidden="true">`
            + `<g class="acc-g" transform="${this.accTransform(a, p, eq.size, eq.rot)}">${a.svg}</g></svg>`;
    },

    /** 力士アイコン（選ぶ画面の顔のマス）に重ねる装飾 */
    iconAccHtml(charId) {
        return this.accSvg(this.equipOf(charId), 'icon-acc');
    },

    /** 顔（.head）の中に入れる HTML（装飾） */
    headInner(charId, faceSrc, side) {
        return this.accSvg(this.equipFor(charId, side));
    },

    /** すでにある顔の要素に重ねる（取組の力士など）。遠隔の自分の側は、ここで特殊スキンにする */
    applyTo(headEl, charId, faceSrc, side) {
        if (!headEl) return;
        headEl.querySelectorAll('.dress-acc').forEach(n => n.remove());
        const eq = this.equipFor(charId, side);
        const c = this.charById(charId);
        if (eq.skin && c && c.skin && typeof Online !== 'undefined' && Online.active) {
            headEl.style.backgroundImage = `url('${faceImagePath(c.skin)}')`;
        }
        const html = this.accSvg(eq);
        if (html) headEl.insertAdjacentHTML('beforeend', html);
    },

    // ---------------------------------------------------------------
    // まわし：体の画像を塗り替えたもの（作ったものは取っておく）
    // ---------------------------------------------------------------
    _bodies: new Map(),      // 'body/p1.png|maw_gold' → data URL
    _making: new Map(),      // 作っている途中（Promise）

    /** 体の画像の場所。まわしの色を変えていれば塗り替えた画像（まだ作れていなければ元の画像） */
    bodySrc(file, charId, side) {
        const eq = this.equipFor(charId, side);
        if (!eq.maw) return `assets/img/${file}`;
        const key = file + '|' + eq.maw;
        if (this._bodies.has(key)) return this._bodies.get(key);
        this.makeBody(file, eq.maw);
        return `assets/img/${file}`;
    },

    /** まわしを塗り替えた体の画像を作る */
    makeBody(file, mawId) {
        const key = file + '|' + mawId;
        if (this._bodies.has(key)) return Promise.resolve(this._bodies.get(key));
        if (this._making.has(key)) return this._making.get(key);
        const m = this.maw(mawId);
        if (!m || !m.color) return Promise.resolve(`assets/img/${file}`);
        const p = new Promise(resolve => {
            const img = new Image();
            img.onload = () => {
                try {
                    const cv = document.createElement('canvas');
                    cv.width = img.naturalWidth; cv.height = img.naturalHeight;
                    const ctx = cv.getContext('2d');
                    ctx.drawImage(img, 0, 0);
                    const d = ctx.getImageData(0, 0, cv.width, cv.height), px = d.data;
                    const [br, bg, bb] = this.MAWASHI_BASE, baseSum = br + bg + bb;
                    for (let i = 0; i < px.length; i += 4) {
                        if (px[i + 3] < 8) continue;
                        const r = px[i], g = px[i + 1], b = px[i + 2];
                        // 紫（青が強く、赤が緑より強い）の所だけ。青い体・赤い体・白い字・黒いふちは変えない
                        if (!(b > g + 35 && r > g + 12 && b >= r)) continue;
                        const l = (r + g + b) / baseSum;
                        px[i] = Math.min(255, Math.round(m.color[0] * l));
                        px[i + 1] = Math.min(255, Math.round(m.color[1] * l));
                        px[i + 2] = Math.min(255, Math.round(m.color[2] * l));
                    }
                    ctx.putImageData(d, 0, 0);
                    const url = cv.toDataURL('image/png');
                    this._bodies.set(key, url);
                    resolve(url);
                } catch (e) { resolve(`assets/img/${file}`); }
                this._making.delete(key);
            };
            img.onerror = () => { this._making.delete(key); resolve(`assets/img/${file}`); };
            img.src = `assets/img/${file}`;
        });
        this._making.set(key, p);
        return p;
    },

    /** 使っているまわしの体の画像を先に作っておく（取組が始まる時に元の紫が一瞬出ないように） */
    prewarm() {
        const used = new Set(Object.values(this.state().equip).map(e => e && e.maw).filter(Boolean));
        const files = ['body/p1.png', 'body/p2.png', 'body/p1_dress.png', 'body/p2_dress.png', 'body/cpu.png'];
        used.forEach(maw => files.forEach(f => this.makeBody(f, maw)));
    },

    // ---------------------------------------------------------------
    // 身支度の画面（左にカード・真ん中に力士の一覧・右に部品）
    // ---------------------------------------------------------------
    current: null,
    tab: 'acc',
    _built: false,

    /** 身支度できる力士（スプシの力士。ランダムと新弟子は除く） */
    roster() {
        return (typeof RIKISHI_DATA !== 'undefined' ? RIKISHI_DATA : [])
            .filter(d => d && d.id !== RANDOM_CHAR_ID && d.category !== '空きスロット');
    },

    open() {
        const list = this.roster();
        if (!list.length) return;
        if (!this._built) this.build();
        if (this.current === null || !list.some(d => d.id === this.current)) this.current = list[0].id;
        this.renderGrid();
        this.renderCard();
        this.renderParts();
        const swap = () => {
            document.getElementById('start-screen').classList.remove('active');
            document.getElementById('dressing-screen').classList.add('active');
            if (typeof initFastScale === 'function') initFastScale();
            // 画面を切り替えた後にカードを描く（切り替えの時にカードの欄が空に戻されるため）
            this.renderCard();
            // 装飾の見本の大きさは、見えている時でないと計れないので描き直す
            this.renderParts();
        };
        if (typeof Curtain !== 'undefined') Curtain.run(swap); else swap();
    },

    close() {
        this.setMoveMode(false);
        const swap = () => {
            document.getElementById('dressing-screen').classList.remove('active');
            document.getElementById('start-screen').classList.add('active');
            // 個人戦・団体戦の力士アイコンにも、変えた装飾をすぐ反映する
            if (game && game.ui && game.ui.renderCharGrid) game.ui.renderCharGrid();
            if (window.teamGame && window.teamGame.ui && window.teamGame.ui.renderCharGrid) window.teamGame.ui.renderCharGrid();
        };
        if (typeof Curtain !== 'undefined') Curtain.run(swap); else swap();
    },

    build() {
        this._built = true;
        const screen = document.getElementById('dressing-screen');
        screen.querySelector('.dr-back').addEventListener('click', () => this.close());
        // 力士選択の画面のドラッグ（顔を体にくっつける）が、この画面で動かないようにする
        screen.addEventListener('mousedown', e => e.stopPropagation());
        screen.addEventListener('pointerdown', e => e.stopPropagation());
        // カードの力士の上の装飾をドラッグして動かす
        screen.addEventListener('pointerdown', e => {
            const g = e.target.closest && e.target.closest('#preview-dress .acc-g');
            if (g) this.startMove(e, g);
        });
        // カードを押すと、カードを大きく見せる（装飾を動かした後の「押した」は除く）
        document.getElementById('preview-dress').addEventListener('click', () => {
            if (this._skipClick) return;
            this.showBigCard();
        });
    },

    /** カードを画面の真ん中に大きく出す（背景を押すと閉じる） */
    showBigCard() {
        const existing = document.getElementById('char-detail-overlay');
        if (existing) existing.remove();
        const ov = document.createElement('div');
        ov.id = 'char-detail-overlay';
        ov.className = 'char-detail-overlay dress-detail';
        ov.innerHTML = '<div class="char-detail-card"><div class="preview-box" id="preview-dressbig"></div></div>';
        document.body.appendChild(ov);
        if (game && game.ui && game.ui.updatePreview) game.ui.updatePreview('dressbig', this.current);
        // 背景を押すと閉じる（大きなカードの上の装飾を動かした後の「押した」では閉じない）
        ov.addEventListener('click', e => { if (e.target === ov && !this._skipClick) ov.remove(); });
        ov.addEventListener('pointerdown', e => {
            const g = e.target.closest && e.target.closest('#preview-dressbig .acc-g');
            if (g) { e.stopPropagation(); this.startMove(e, g); }
        });
    },

    /** 真ん中：力士の一覧（個人戦の力士選択とまったく同じもの。選んでいる力士に 1P の印） */
    renderGrid() {
        const box = document.getElementById('dress-icon-grid');
        if (!box || !game || !game.ui) return;
        game.ui.renderCharGrid(box, { selected: this.current, noRandom: true });
        box.querySelectorAll('.char-select-icon[data-id]:not(.inactive)').forEach(icon => {
            const d = this.charById(parseInt(icon.dataset.id));
            if (d) icon.addEventListener('pointerdown', e => this.startFaceDrag(e, d));
        });
    },

    /** 力士の顔をドラッグしてカードへ（動かさずに離したら、押したのと同じ） */
    startFaceDrag(e, d) {
        e.preventDefault();
        const sx = e.clientX, sy = e.clientY;
        const ghost = document.getElementById('drag-ghost');
        const card = document.getElementById('preview-dress');
        let dragging = false;
        const over = ev => {
            const r = card.getBoundingClientRect();
            return ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom;
        };
        const move = ev => {
            if (!dragging && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
            if (!dragging && ghost) {
                dragging = true;
                ghost.style.backgroundImage = `url('${faceImagePath(d.img)}')`;
                ghost.innerHTML = this.iconAccHtml(d.id);
                ghost.style.display = 'block';
            }
            if (ghost && game.ui.moveGhost) game.ui.moveGhost(ghost, ev.clientX, ev.clientY);
            card.classList.toggle('drag-hover', over(ev));
        };
        const up = ev => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
            if (ghost) ghost.style.display = 'none';
            card.classList.remove('drag-hover');
            // カードの上まで持っていって離した時だけ替える（押しただけでは替えない）
            if (dragging && over(ev)) this.selectChar(d.id, true);
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
    },

    /** 力士を選ぶ。voice なら名前を呼ぶ（個人戦で選んだ時と同じ） */
    selectChar(id, voice = false) {
        if (this.moveMode) this.setMoveMode(false);
        if (voice) {
            const data = this.charById(id);
            if (data && data.voice && typeof SoundFX !== 'undefined') SoundFX.playVoice(data.voice);
        }
        this.current = id;
        this.renderGrid();
        this.renderCard();
        this.renderParts();
        this.repaintNav();
    },

    /** 左：力士カード（個人戦の 1P のカードと同じもの） */
    renderCard() {
        if (game && game.ui && game.ui.updatePreview) game.ui.updatePreview('dress', this.current);
    },

    /** カードの力士だけを描き直す（カード全体を作り直すと登場の動きがやり直しになるため） */
    refreshCardChar() {
        this.refreshCardIn('preview-dress');
        this.refreshCardIn('preview-dressbig');
        this.refreshIcon(this.current);
    },

    /** そのカード（小さいカード・大きく出したカード）の力士だけを描き直す */
    refreshCardIn(cardId) {
        const d = this.charById(this.current);
        const box = document.getElementById(cardId);
        if (!d || !box) return;
        const head = box.querySelector('.preview-char-img .head');
        const body = box.querySelector('.preview-char-img .body-img');
        const face = faceImagePath(d.img);
        if (head) {
            head.style.backgroundImage = `url('${face}')`;
            head.querySelectorAll('.dress-acc').forEach(n => n.remove());
            head.insertAdjacentHTML('beforeend', this.headInner(d.id, face));
        }
        if (body) body.src = this.bodySrc(bodyImageFile('dress', false, d), d.id);
    },

    /** 右：部品（装飾・まわし・スキン） */
    renderParts() {
        const d = this.charById(this.current);
        const eq = this.equipOf(this.current);
        const tabs = document.querySelector('#dressing-screen .dr-tabs');
        const list = document.querySelector('#dressing-screen .dr-list');
        const note = document.querySelector('#dressing-screen .dr-note');
        const tools = document.querySelector('#dressing-screen .dr-tools');
        tabs.innerHTML = '';
        [['acc', '装飾'], ['maw', 'まわし'], ['skin', 'スキン']].forEach(([id, label]) => {
            const b = document.createElement('button');
            b.className = 'parts-cat' + (this.tab === id ? ' active' : '');
            b.textContent = label;
            b.addEventListener('click', () => { this.tab = id; this.renderParts(); this.repaintNav(); });
            tabs.appendChild(b);
        });
        list.innerHTML = '';
        tools.innerHTML = '';
        note.textContent = '';
        if (!d) return;
        const face = faceImagePath(d.img);
        const add = (on, owned, inner, label, onClick) => {
            const b = document.createElement('button');
            b.className = 'parts-type dr-part' + (on ? ' active' : '') + (owned ? '' : ' locked');
            b.disabled = !owned;
            b.innerHTML = inner + `<span class="dr-part-name">${owned ? label : '未入手'}</span>`;
            if (owned) b.addEventListener('click', () => { if (!this._skipClick) onClick(); });
            list.appendChild(b);
            return b;
        };
        const faceBox = (src, accHtml = '') => `<div class="head dr-face" style="background-image:url('${src}')">${accHtml}</div>`;

        if (this.tab === 'acc') {
            this.ACCESSORIES.forEach(a => {
                // ほかの力士がつけている装飾は使えない（その力士から外すと、また使える）
                // つけている装飾は（今の力士がつけている物も）使用中。外すとまた使える
                const user = this.usedBy(a.id, null);
                const b = add(eq.acc === a.id, this.isOwned(a.id),
                    `<svg class="dr-acc-icon" viewBox="0 0 100 100" overflow="visible" aria-hidden="true">${a.svg}</svg>`, a.name, () => {});
                b.classList.add('dr-acc-part');
                b.dataset.acc = a.id;
                if (user) {
                    b.classList.add('in-use');
                    b.querySelector('.dr-part-name').textContent = '使用中';
                    return;
                }
                // 部品の欄からカードの力士の上へドラッグして置く（押しただけではつけない）
                if (this.isOwned(a.id)) b.addEventListener('pointerdown', e => this.startDragFromList(e, a.id));
            });
            this.fitAccIcons(list);
            note.textContent = '好きな装飾をドラッグして力士に装着してください。';
            if (eq.acc) {
                // ＋ − で装飾の大きさを変える
                [['－', -1], ['＋', 1]].forEach(([label, dir]) => {
                    const z = document.createElement('button');
                    z.className = 'create-tool-btn dr-reset dr-zoom';
                    z.textContent = label;
                    z.addEventListener('click', () => this.resizeAcc(dir));
                    tools.appendChild(z);
                });
                // ⟲ ⟳ で装飾を10度ずつ回す（左回り・右回り）
                [['⟲', -1, '左に回す'], ['⟳', 1, '右に回す']].forEach(([label, dir, name]) => {
                    const r = document.createElement('button');
                    r.className = 'create-tool-btn dr-reset dr-zoom dr-rot';
                    r.textContent = label;
                    r.title = name; r.setAttribute('aria-label', name);
                    r.addEventListener('click', () => this.rotateAcc(dir));
                    tools.appendChild(r);
                });
                const off = document.createElement('button');
                off.className = 'create-tool-btn dr-reset';
                off.textContent = '外す';
                off.addEventListener('click', () => this.equipAcc(null));
                tools.appendChild(off);
            }
        } else if (this.tab === 'maw') {
            const file = bodyImageFile('dress', false, d);
            this.MAWASHI.forEach(m => {
                const on = (eq.maw || 'maw_purple') === m.id;
                const key = file + '|' + m.id;
                const src = !m.color ? `assets/img/${file}` : (this._bodies.get(key) || `assets/img/${file}`);
                const b = add(on, this.isOwned(m.id), `<img class="dr-body" src="${src}" alt="">`, m.name, () => {
                    this.setEquip(this.current, { maw: m.id === 'maw_purple' ? null : m.id });
                    this.makeBody(file, m.id).then(() => this.afterChange());
                });
                // まだ塗り替えた絵が無ければ作ってから見本を差しかえる
                if (m.color && !this._bodies.has(key)) this.makeBody(file, m.id).then(url => { const im = b.querySelector('img'); if (im) im.src = url; });
            });
        } else {
            if (!d.skin) {
                add(true, true, faceBox(faceImagePath(d.img)), '通常', () => {});
            } else {
                add(!eq.skin, true, faceBox(`assets/img/faces/${d.img}`), '通常', () => { this.setEquip(this.current, { skin: false }); this.afterChange(true); });
                add(eq.skin, this.isOwned('skin_special'), faceBox(`assets/img/faces/${d.skin}`), '特殊', () => { this.setEquip(this.current, { skin: true }); this.afterChange(true); });
            }
        }
    },

    // ---------------------------------------------------------------
    // コントローラ・キーボード（ドラッグの代わり）
    // ---------------------------------------------------------------
    moveMode: false,
    MOVE_STEP: 3,       // 方向キー1回で装飾が動く量（顔の箱の 100 分の 3）

    /** 身支度の画面での決定・方向（navigation.js から）。処理したら true */
    navHandle(action) {
        // 装飾を動かしている間：方向キーで動かし、決定・取消で終わる
        if (this.moveMode) {
            const d = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[action];
            if (d) {
                const eq = this.equipOf(this.current);
                this.setEquip(this.current, { pos: this.clampPos({ x: eq.pos.x + d[0] * this.MOVE_STEP, y: eq.pos.y + d[1] * this.MOVE_STEP }) });
                this.refreshCardChar();
                return true;
            }
            if (action === 'confirm' || action === 'cancel') { this.setMoveMode(false); return true; }
            return true;
        }
        if (action !== 'confirm' || typeof MenuNav === 'undefined' || !MenuNav.showsButtonFocus()) return false;
        const el = MenuNav.buttonsOf('dressing')[MenuNav.focus];
        if (!el) return false;
        // 力士の顔：カードへ（ドラッグして置いたのと同じ。名前が呼ばれる）
        if (el.matches('#dress-icon-grid .char-select-icon')) { this.selectChar(parseInt(el.dataset.id), true); return true; }
        // 装飾：その力士につける（ほかの力士が使っている装飾は使えない）
        if (el.matches('.dr-acc-part')) {
            if (!el.classList.contains('in-use') && this.isOwned(el.dataset.acc)) this.equipAcc(el.dataset.acc);
            return true;
        }
        // カード：装飾をつけていれば方向キーで動かす。つけていなければカードを大きく見せる
        if (el.id === 'preview-dress') {
            if (this.equipOf(this.current).acc) this.setMoveMode(true);
            else this.showBigCard();
            return true;
        }
        return false;
    },

    setMoveMode(on) {
        this.moveMode = on;
        document.getElementById('preview-dress')?.classList.toggle('acc-moving', on);
        if (!on) this.afterChange();
    },

    SIZE_STEP: 0.1, SIZE_MIN: 0.5, SIZE_MAX: 2.0,

    /** 装飾の大きさを1段変える */
    resizeAcc(dir) {
        const eq = this.equipOf(this.current);
        if (!eq.acc) return;
        const size = Math.round(Math.max(this.SIZE_MIN, Math.min(this.SIZE_MAX, (eq.size || 1) + dir * this.SIZE_STEP)) * 100) / 100;
        this.setEquip(this.current, { size });
        this.afterChange();
    },

    /** 装飾を10度ずつ回す（dir：-1 左回り／1 右回り）。-180〜180 度におさめる */
    ROT_STEP: 10,
    rotateAcc(dir) {
        const eq = this.equipOf(this.current);
        if (!eq.acc) return;
        let rot = (eq.rot || 0) + dir * this.ROT_STEP;
        if (rot > 180) rot -= 360;
        if (rot <= -180) rot += 360;
        this.setEquip(this.current, { rot });
        this.afterChange();
    },

    equipAcc(id) {
        const cur = this.equipOf(this.current);
        // 別の装飾に替えた時は、置いた場所も元に戻す（つけられるのは1つだけ）
        this.setEquip(this.current, { acc: id, pos: id && id === cur.acc ? cur.pos : { x: 0, y: 0 }, size: id && id === cur.acc ? cur.size : 1, rot: id && id === cur.acc ? cur.rot : 0 });
        this.afterChange();
    },

    /** 何かを変えた後の描き直し（顔が変わる時は一覧も） */
    /** 一覧のその力士のアイコンの装飾を描き直す（一覧を作り直さずに） */
    refreshIcon(id) {
        const icon = document.querySelector(`#dress-icon-grid .char-select-icon[data-id="${id}"]`);
        if (!icon) return;
        icon.querySelectorAll('.icon-acc').forEach(n => n.remove());
        icon.insertAdjacentHTML('beforeend', this.iconAccHtml(id));
    },

    afterChange(faceChanged = false) {
        if (faceChanged) this.renderGrid();
        this.refreshCardChar();
        this.renderParts();
        this.repaintNav();
    },

    repaintNav() {
        if (typeof MenuNav !== 'undefined' && MenuNav.paintButtons && MenuNav.currentScreen() === 'dressing') {
            MenuNav.paintButtons(MenuNav.buttonsOf('dressing'));
        }
    },

    /** 画面の位置 → カードの力士の顔の箱（100×100）の中の位置 */
    toHead(clientX, clientY, cardId = 'preview-dress') {
        const head = document.querySelector(`#${cardId} .preview-char-img .head`);
        if (!head) return null;
        const r = head.getBoundingClientRect();
        if (!r.width) return null;
        return { x: (clientX - r.left) / r.width * 100, y: (clientY - r.top) / r.height * 100, unit: r.width / 100 };
    },

    /** カードの上の装飾をドラッグして動かす */
    startMove(e, g) {
        e.preventDefault();
        const eq = this.equipOf(this.current);
        const a = this.acc(eq.acc);
        if (!a) return;
        // どちらのカード（小さいカード・大きく出したカード）の上の装飾か
        const cardEl = g.closest('.preview-box');
        const cardId = cardEl ? cardEl.id : 'preview-dress';
        const start = { x: e.clientX, y: e.clientY, pos: { ...eq.pos } };
        const h = this.toHead(e.clientX, e.clientY, cardId);
        if (!h) return;
        g.classList.add('dragging');
        const move = ev => {
            const p = { x: start.pos.x + (ev.clientX - start.x) / h.unit, y: start.pos.y + (ev.clientY - start.y) / h.unit };
            const tf = this.accTransform(a, p, eq.size, eq.rot);
            g.setAttribute('transform', tf);
            document.querySelectorAll(`#dress-icon-grid .char-select-icon[data-id="${this.current}"] .acc-g, #preview-dress .acc-g, #preview-dressbig .acc-g`)
                .forEach(n => { if (n !== g) n.setAttribute('transform', tf); });
            start.last = p; start.lastX = ev.clientX; start.lastY = ev.clientY;
            // 顔から離れすぎた所では薄くして、離すと外れることを見せる
            g.classList.toggle('will-remove', this.farFromFace(a, p));
        };
        const up = () => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
            g.classList.remove('dragging');
            if (start.last) {
                // 動かした後の「押した」でカードが大きくならないように
                this._skipClick = true;
                setTimeout(() => { this._skipClick = false; }, 0);
                const r = (cardEl || document.getElementById('preview-dress')).getBoundingClientRect();
                const out = start.lastX < r.left || start.lastX > r.right || start.lastY < r.top || start.lastY > r.bottom;
                // カードの外へ持っていって離したら外す
                // 顔から離れすぎた所で離しても外す
                if (out || this.farFromFace(a, start.last)) this.setEquip(this.current, { acc: null });
                else this.setEquip(this.current, { pos: this.clampPos(start.last) });
                this.afterChange();
                // 大きく出したカードも描き直す
                // 大きく出したカードも afterChange でその場で描き直す（登場の動きはやり直さない）
            }
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
    },

    /** 部品の欄の装飾を、カードの力士の上へドラッグして置く（動かさずに離せば、ふつうに選んだのと同じ） */
    startDragFromList(e, accId) {
        const a = this.acc(accId);
        const sx = e.clientX, sy = e.clientY;
        let ghost = null;
        const move = ev => {
            if (!ghost && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
            if (!ghost) {
                ghost = document.createElement('div');
                ghost.className = 'dr-ghost';
                ghost.innerHTML = `<svg viewBox="0 0 100 100" overflow="visible">${a.svg}</svg>`;
                document.body.appendChild(ghost);
            }
            const h = this.toHead(ev.clientX, ev.clientY);
            const size = h ? h.unit * 100 : 120;
            ghost.style.width = ghost.style.height = size + 'px';
            // 絵の真ん中（anchor）が指の所に来るように
            ghost.style.left = (ev.clientX - a.anchor[0] / 100 * size) + 'px';
            ghost.style.top = (ev.clientY - a.anchor[1] / 100 * size) + 'px';
        };
        const up = ev => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
            if (!ghost) return;   // 動かしていない：クリックとして選ぶ（click の方で処理）
            ghost.remove();
            this._skipClick = true;
            const card = document.getElementById('preview-dress').getBoundingClientRect();
            const inCard = ev.clientX >= card.left && ev.clientX <= card.right && ev.clientY >= card.top && ev.clientY <= card.bottom;
            const h = this.toHead(ev.clientX, ev.clientY);
            if (inCard && h) {
                this.setEquip(this.current, { acc: accId, pos: this.clampPos({ x: h.x - a.anchor[0], y: h.y - a.anchor[1] }), size: 1, rot: 0 });
                this.afterChange();
            }
            setTimeout(() => { this._skipClick = false; }, 0);
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
    },

    /** その装飾をつけている、ほかの力士（いなければ null）。装飾は1つにつき1人だけつけられる */
    usedBy(accId, exceptId) {
        const eqs = this.state().equip;
        for (const k of Object.keys(eqs)) {
            if (String(k) !== String(exceptId) && eqs[k] && eqs[k].acc === accId) return this.charById(isNaN(+k) ? k : +k) || { name: '' };
        }
        return null;
    },

    /** 装飾の欄の見本：絵のある範囲だけを枠いっぱいに大きく見せる */
    fitAccIcons(list) {
        list.querySelectorAll('.dr-acc-icon').forEach(svg => {
            try {
                const bb = svg.getBBox();
                if (!bb.width || !bb.height) return;
                const pad = Math.max(bb.width, bb.height) * 0.12;
                svg.setAttribute('viewBox', `${bb.x - pad} ${bb.y - pad} ${bb.width + pad * 2} ${bb.height + pad * 2}`);
            } catch (e) { /* 見えていない時は元のまま */ }
        });
    },

    /** 置ける範囲（顔の箱から大きく離れて見えなくならないように） */
    /**
     * 装飾が顔から離れすぎているか（離すと外す）。
     * 装飾の真ん中が、顔の箱（0〜100）から顔の3割より外に出ていたら離れすぎ
     */
    FAR_MARGIN: 30,
    farFromFace(a, p) {
        if (!a || !p) return false;
        const cx = a.anchor[0] + p.x, cy = a.anchor[1] + p.y, m = this.FAR_MARGIN;
        return cx < -m || cx > 100 + m || cy < -m || cy > 100 + m;
    },

    clampPos(p) {
        const c = v => Math.max(-90, Math.min(160, Math.round(v * 10) / 10));
        return { x: c(p.x), y: c(p.y) };
    }
};
window.Dressing = Dressing;

// 使っているまわしの絵を先に作っておく
window.addEventListener('load', () => setTimeout(() => { try { Dressing.prewarm(); } catch (e) { /* 無くても遊べる */ } }, 1200));
