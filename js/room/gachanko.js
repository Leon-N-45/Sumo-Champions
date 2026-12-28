/**
 * gachanko.js
 * ガチャんこ：ちゃんこ鍋から、身支度の装飾・まわし・特殊スキンが出るガチャ。
 *
 *   引く   … 1回 100DC（ドスコイン。js/core/coin.js）。10回まとめて 1000DC
 *   格     … 並・上・特上・極（出る割合は TIERS の rate）。格を決めてから、その格の中で同じ割合で1つ
 *   ダブり … もう持っている物が出たら「ちゃんこの素」になる（格ごとの数 dupe）
 *   交換所 … ちゃんこの素を集めると、まだ持っていない好きな物と交換できる（格ごとの数 trade）
 *
 *   手に入れた物は Dressing.grant で身支度に入る（js/room/dressing.js）。
 *   ちゃんこの素などは、この端末に保存する（KEY）。
 *
 *   演出：格の色のちゃんこ鍋が左から右へ流れる → 押すとだんだんゆっくりになり、真ん中で止まる
 *         （特上・極は、はずれの色で止まってから、ぬるりと隣の当たりへ動くことがある。押した時の音が違う・雷が落ちる時も）
 *         → 止まった鍋が真ん中の大きな鍋になり、火が強くなってふたがカタカタ → ふたが飛び、光の中から椀が上がってくる。
 */
const Gachanko = {
    KEY: 'sumocham-gachanko',
    COST: 100,
    MULTI: 10,

    TIERS: [
        { id: 'nami',   name: '並',   rate: 55, dupe: 1,  trade: 10 },
        { id: 'jo',     name: '上',   rate: 30, dupe: 5,  trade: 20 },
        { id: 'tokujo', name: '特上', rate: 12, dupe: 10, trade: 50 },
        { id: 'kiwami', name: '極',   rate: 3,  dupe: 30, trade: 100 }
    ],

    // ---------------------------------------------------------------
    // 中身（引く・交換）
    // ---------------------------------------------------------------
    tier(id) { return this.TIERS.find(t => t.id === id) || this.TIERS[0]; },

    /** 物の種類のバッジ */
    KIND_LABEL: { acc: '装飾', maw: 'まわし', kesho: '化粧まわし', skin: '特殊スキン' },

    /**
     * 出る物の一覧 { id, name, kind: 'acc'|'maw'|'kesho'|'skin', tier, order, img, desc, face? }
     * スプシの Goods シート（GOODS_DATA）にある物だけが出る。格の高い順・同じ格は「配置」の順
     *   特殊スキン … 画像ファイル名が、Characters の「特殊スキンファイル」と同じ力士のスキン（Dressing.skinId）
     */
    items() {
        if (this._items) return this._items;
        const list = [], chars = (typeof RIKISHI_DATA !== 'undefined' ? RIKISHI_DATA : []);
        (typeof GOODS_DATA !== 'undefined' ? GOODS_DATA : []).forEach(g => {
            const base = { name: g.name, kind: g.kind, tier: g.tier, order: g.order, desc: g.desc, img: Dressing.goodsImg(g.img) };
            if (g.kind === 'acc') { if (Dressing.acc('acc_' + g.key)) list.push({ ...base, id: 'acc_' + g.key }); return; }
            if (g.kind === 'maw') { const m = Dressing.maw('maw_' + g.key); if (m) list.push({ ...base, id: m.id, img: m.img }); return; }
            if (g.kind === 'kesho') { if (Dressing.kesho('kesho_' + g.key)) list.push({ ...base, id: 'kesho_' + g.key }); return; }
            const d = chars.find(c => Dressing.hasSkin(c) && !c.remoteCustom && c.skin === g.img);
            if (d) list.push({ ...base, id: Dressing.skinId(d.id), face: d.skin });
            else console.warn('特殊スキンの力士が見つかりません:', g.name, g.img);
        });
        const order = this.TIERS.map(t => t.id).reverse();
        list.sort((a, b) => order.indexOf(a.tier) - order.indexOf(b.tier) || a.order - b.order);
        if (chars.length && list.length) this._items = list;
        return list;
    },
    item(id) { return this.items().find(i => i.id === id) || null; },

    _s: null,
    state() {
        if (this._s) return this._s;
        let s = null;
        try { s = JSON.parse(localStorage.getItem(this.KEY) || 'null'); } catch (e) { s = null; }
        if (!s || typeof s !== 'object') s = {};
        if (!Number.isFinite(s.moto)) s.moto = 0;     // ちゃんこの素
        // 手元では、はじめから「素無限」（デバッグルームで切り替えられる）。公開しているゲームでは必ず OFF（DosuCoin.DEV_INFINITE）
        const dev = typeof DosuCoin !== 'undefined' && DosuCoin.DEV_INFINITE;
        if (!dev) s.infinite = false;
        else if (typeof s.infinite !== 'boolean') s.infinite = true;
        if (!Number.isFinite(s.pulls)) s.pulls = 0;   // 引いた回数
        this._s = s;
        return s;
    },
    save() { try { localStorage.setItem(this.KEY, JSON.stringify(this.state())); } catch (e) { /* 保存できなくても遊べる */ } },
    /** ちゃんこの素の数（素無限の間は Infinity） */
    motoCount() { const s = this.state(); return s.infinite ? Infinity : s.moto; },
    motoText(n) { return n === Infinity ? '∞' : Number(n).toLocaleString('ja-JP'); },   // 3けたごとにカンマ（ドスコインと同じ）

    /** 1回分：格を決めて、その格の中から1つ */
    roll() {
        let r = Math.random() * this.TIERS.reduce((t, x) => t + x.rate, 0);
        let tier = this.TIERS[this.TIERS.length - 1];
        for (const t of this.TIERS) { if (r < t.rate) { tier = t; break; } r -= t.rate; }
        const pool = this.items().filter(i => i.tier === tier.id);
        return pool[Math.floor(Math.random() * pool.length)];
    },

    /** n 回引く（DC が足りなければ null）。結果 [{ item, isNew, moto }] */
    pull(n) {
        if (!DosuCoin.spend(this.COST * n)) return null;
        const s = this.state();
        const out = [];
        for (let i = 0; i < n; i++) {
            const item = this.roll();
            if (Dressing.grant(item.id)) out.push({ item, isNew: true, moto: 0 });
            else {
                const moto = this.tier(item.tier).dupe;
                s.moto += moto;
                out.push({ item, isNew: false, moto });
            }
            s.pulls++;
        }
        this.save();
        return out;
    },

    /** 交換所：ちゃんこの素で、まだ持っていない物と交換する */
    trade(id) {
        const it = this.item(id);
        if (!it || Dressing.isOwned(id)) return false;
        const cost = this.tier(it.tier).trade, s = this.state();
        if (this.motoCount() < cost) return false;
        if (!s.infinite) s.moto -= cost;
        this.save();
        Dressing.grant(id);
        return true;
    },

    // ---------------------------------------------------------------
    // 絵
    // ---------------------------------------------------------------
    /** 装飾を見せる時の顔（どの力士でもない、まるい顔） */
    FACE_SVG: '<ellipse cx="50" cy="60" rx="35" ry="36" fill="#f6d2ad" stroke="#7a4a2a" stroke-width="2"/>'
        + '<path d="M16 50 Q19 22 50 20 Q81 22 84 50 Q74 33 50 33 Q26 33 16 50 Z" fill="#231b16"/>'
        + '<ellipse cx="50" cy="15" rx="8" ry="5.5" fill="#231b16"/><rect x="47" y="17" width="6" height="6" fill="#231b16"/>'
        + '<ellipse cx="37" cy="53" rx="3.2" ry="3.8" fill="#231b16"/><ellipse cx="63" cy="53" rx="3.2" ry="3.8" fill="#231b16"/>'
        + '<path d="M41 72 Q50 79 59 72" stroke="#7a4a2a" stroke-width="2.6" fill="none" stroke-linecap="round"/>'
        + '<ellipse cx="27" cy="64" rx="5" ry="3" fill="#f39a8c" opacity=".45"/><ellipse cx="73" cy="64" rx="5" ry="3" fill="#f39a8c" opacity=".45"/>',

    /** 物の絵（HTML）。まわしは体の絵を塗り替えた物、スキンは特殊スキンの顔 */
    artHtml(it, accOnly = false) {
        if (it.kind === 'acc' && accOnly) {
            const a = Dressing.acc(it.id);
            return `<svg class="gc-art-svg gc-acc-only" viewBox="0 0 100 100" overflow="visible" aria-hidden="true"><g>${a.svg}</g></svg>`;
        }
        if (it.kind === 'acc') {
            const a = Dressing.acc(it.id);
            return `<svg class="gc-art-svg" viewBox="2 -14 96 104" overflow="visible" aria-hidden="true">${this.FACE_SVG}`
                + `<g transform="${Dressing.accTransform(a, { x: 0, y: 0 }, 1, 0)}">${a.svg}</g></svg>`;
        }
        // 化粧まわしは、化粧まわし全体の絵（前もって作った絵。無ければ paintBodies でその場で作った絵に差しかえる）
        if (it.kind === 'kesho') { const k = Dressing.kesho(it.id); return `<img class="gc-art-maw" data-kesho="${it.id}" src="${Dressing.keshoArtUrl(it.id) || (k && k.art) || this.BLANK_IMG}" alt="">`; }
        if (it.kind === 'maw') return `<img class="gc-art-maw" src="${it.img}" alt="">`;
        return `<span class="gc-skin-face" style="background-image:url('${it.img || 'assets/img/faces/' + it.face}')"></span>`;
    },

    /** まわしの絵を、塗り替えた体の絵に差しかえる。化粧まわしは、化粧まわし全体の絵に（作れなければ前垂れの絵） */
    paintBodies(root) {
        root.querySelectorAll('img[data-maw]').forEach(img => {
            Dressing.makeBody('body/p1.png', img.dataset.maw).then(url => { if (url) img.src = url; }).catch(() => {});
        });
        root.querySelectorAll('img[data-kesho]').forEach(img => {
            if (Dressing.keshoArtUrl(img.dataset.kesho)) return;
            // 前もって作った絵が読めなかった時（まだ作っていない新しい景品など）だけ、その場で作る
            const make = () => Dressing.keshoArt(img.dataset.kesho).then(url => {
                const k = Dressing.kesho(img.dataset.kesho);
                img.src = url || (k ? k.img : img.src);
            }).catch(() => {});
            if (img.src.startsWith('data:') || (img.complete && !img.naturalWidth)) make();
            else img.addEventListener('error', make, { once: true });
        });
    },
    BLANK_IMG: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',

    /**
     * 結果・交換所のカード（どれも同じ大きさ）。絵の下に種類のバッジ。
     *   foot：カードの下の段（ちゃんこの素 +○・交換ボタン・所持）／ cls：カードに足す印（dupe など）
     */
    cardHtml(it, foot = '', cls = '') {
        const t = this.tier(it.tier);
        return `<div class="gc-card plain tier-${t.id} ${cls}">
            <div class="gc-card-tier">${t.name}</div>
            <div class="gc-card-plain">${this.artHtml(it, true)}<span class="gc-kind kind-${it.kind}">${this.KIND_LABEL[it.kind]}</span></div>
            <div class="gc-card-name">${it.name}</div>
            <div class="gc-card-foot">${foot}</div></div>`;
    },

    /** 装飾だけの絵：描いた後で、装飾の大きさに合わせて見る範囲を決める */
    fitArt(root) {
        root.querySelectorAll('svg.gc-acc-only').forEach(svg => {
            try {
                const b = svg.querySelector('g').getBBox();
                const m = Math.max(b.width, b.height) * 0.14 + 2;
                const size = Math.max(b.width, b.height) + m * 2;
                svg.setAttribute('viewBox', `${(b.x + b.width / 2 - size / 2).toFixed(1)} ${(b.y + b.height / 2 - size / 2).toFixed(1)} ${size.toFixed(1)} ${size.toFixed(1)}`);
            } catch (e) { /* 見えていない時は測れない */ }
        });
    },

    // ---------------------------------------------------------------
    // 音（効果音の音量に合わせる）
    // ---------------------------------------------------------------
    ctx() {
        if (typeof SoundFX === 'undefined') return null;
        if (!SoundFX.ctx) { try { SoundFX.init(); } catch (e) { return null; } }
        const c = SoundFX.ctx;
        if (c && c.state === 'suspended') c.resume();
        return c;
    },
    vol() { return typeof SoundFX !== 'undefined' ? SoundFX.seVolume : 1; },
    tone(freq, dur, { type = 'sine', gain = 0.2, at = 0, slide = 0 } = {}) {
        const c = this.ctx(); if (!c) return;
        const t = c.currentTime + at;
        const o = c.createOscillator(), g = c.createGain();
        o.type = type; o.frequency.setValueAtTime(freq, t);
        if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + dur);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain * this.vol()), t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + dur + 0.05);
    },
    noise(dur, { gain = 0.2, at = 0, freq = 800, q = 0.8, type = 'bandpass' } = {}) {
        const c = this.ctx(); if (!c) return;
        const t = c.currentTime + at;
        const len = Math.floor(c.sampleRate * dur), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
        const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
        src.buffer = buf; f.type = type; f.frequency.value = freq; f.Q.value = q;
        g.gain.value = gain * this.vol();
        src.connect(f); f.connect(g); g.connect(c.destination); src.start(t);
    },
    sBubble() { this.tone(280 + Math.random() * 420, 0.07, { gain: 0.12, slide: 1.8 }); },
    sCoin(i) { this.tone(1320, 0.12, { type: 'triangle', gain: 0.12, at: i * 0.07 }); this.tone(1980, 0.1, { type: 'triangle', gain: 0.08, at: i * 0.07 + 0.03 }); },
    sRattle() { this.noise(0.05, { gain: 0.25, freq: 2600, q: 4 }); this.tone(180, 0.05, { type: 'square', gain: 0.05 }); },
    sPop() { this.noise(0.45, { gain: 0.6, freq: 900, q: 0.4, type: 'lowpass' }); this.tone(90, 0.35, { type: 'sine', gain: 0.5, slide: 0.4 }); },
    sClick() { this.tone(880, 0.07, { type: 'square', gain: 0.08 }); this.tone(1320, 0.06, { type: 'square', gain: 0.05, at: 0.03 }); },
    /** 当たりが来る時の押した音（いつもと違う：太い鐘） */
    sClickHot() {
        [196, 294, 392].forEach((f, i) => this.tone(f, 1.6, { type: 'sine', gain: 0.22, at: i * 0.01 }));
        this.tone(1568, 0.5, { type: 'triangle', gain: 0.12, at: 0.05 }); this.tone(2093, 0.6, { type: 'triangle', gain: 0.08, at: 0.12 });
    },
    sTick() { this.tone(1500, 0.025, { type: 'square', gain: 0.04 }); },
    sThunder() { this.noise(1.8, { gain: 0.9, freq: 400, q: 0.3, type: 'lowpass' }); this.noise(0.25, { gain: 0.5, freq: 3000, q: 0.5, type: 'highpass' }); this.tone(60, 1.2, { type: 'sawtooth', gain: 0.2, slide: 0.5 }); },
    /** 湯気が噴き出す音 */
    sSteam() { this.noise(1.6, { gain: 0.35, freq: 5000, q: 0.4, type: 'highpass' }); this.noise(1.2, { gain: 0.2, freq: 1200, q: 0.5 }); },
    sCreep() { this.tone(220, 1.1, { type: 'sawtooth', gain: 0.05, slide: 1.6 }); },
    sFanfare(tier) {
        const seq = {
            nami: [523, 659, 784],
            jo: [523, 659, 784, 1047],
            tokujo: [587, 740, 880, 1175, 1480],
            kiwami: [523, 659, 784, 1047, 1319, 1568, 2093]
        }[tier] || [523, 659, 784];
        seq.forEach((f, i) => this.tone(f, 0.35, { type: 'triangle', gain: 0.16, at: i * 0.09 }));
        if (tier === 'kiwami' || tier === 'tokujo') {
            const end = seq.length * 0.09;
            [1047, 1319, 1568].forEach(f => this.tone(f, 1.2, { type: 'sine', gain: 0.1, at: end }));
            this.noise(1.4, { gain: 0.12, freq: 6000, q: 0.5, type: 'highpass', at: end });
        }
    },

    // ---------------------------------------------------------------
    // 画面
    // ---------------------------------------------------------------
    el(id) { return document.getElementById(id); },

    open() {
        if (!this._built) this.build();
        this.refresh();
        Curtain.run(() => {
            document.querySelectorAll('.screen.active').forEach(s => s.classList.remove('active'));
            this.el('gacha-screen').classList.add('active');
            if (typeof initFastScale === 'function') initFastScale();
            this.placeTitle();
        });
        // メニューの曲は止める（流れていた所は覚えたまま。メニューへ戻ると続きから。js/core/audio.js の playMenuBgm）
        if (typeof SoundFX !== 'undefined' && SoundFX.playingMenuTrack && SoundFX.playingMenuTrack()) SoundFX.stopBGM();
        this.startAmbient();
    },

    close() {
        if (this.busy) return;
        this.stopAmbient();
        this.closePanels();
        Curtain.run(() => {
            this.el('gacha-screen').classList.remove('active');
            this.el('start-screen').classList.add('active');
            if (typeof initFastScale === 'function') initFastScale();
        });
    },

    /** 見出しは、画面の枠の上の端と、鍋のつまみのちょうど真ん中に */
    placeTitle() {
        const t = document.querySelector('.gc-title'), wrap = document.querySelector('.gc-wrap'), lid = this.el('gc-lid'), frame = this.el('sumo-frame');
        if (!t || !lid || !frame || !lid.offsetWidth) return;
        const w = wrap.getBoundingClientRect(), s = w.height / wrap.offsetHeight, top = frame.getBoundingClientRect().top + (document.body.classList.contains('touch-mode') ? 11 : 24);   // 二重線の内側まで
        const room = document.querySelector('.gc-room'), hood = room.querySelector('.gc-fan');
        if (hood) hood.style.top = `${((top - room.getBoundingClientRect().top) / (room.getBoundingClientRect().height / room.offsetHeight) - 8).toFixed(1)}px`;   // 換気扇は枠の下に付ける
        const stage = this.el('gc-stage'), lidTop = w.top + (stage.offsetTop + lid.offsetTop * 0.94) * s;   // 0.94＝鍋まわりの縮み（css の .gc-stage）
        t.style.top = `${(((top + lidTop) / 2 - w.top) / s - t.offsetHeight / 2 + 2).toFixed(1)}px`;
    },

    build() {
        this._built = true;
        window.addEventListener('resize', () => setTimeout(() => this.placeTitle(), 60));
        const root = this.el('gacha-screen');
        root.querySelector('.gc-back').onclick = () => this.close();
        root.querySelector('.gc-pull-1').onclick = () => this.start(1);
        root.querySelector('.gc-pull-10').onclick = () => this.start(this.MULTI);
        root.querySelector('.gc-trade-btn').onclick = () => this.openTrade();
        root.querySelector('.gc-rate-btn').onclick = () => this.openRates();
        root.querySelectorAll('.gc-panel-close').forEach(b => { b.onclick = () => this.closePanels(); });
        root.querySelectorAll('.gc-panel').forEach(p => { p.onclick = e => { if (e.target === p) this.closePanels(); }; });
        // 流れている鍋は、画面のどこを押しても止め始める
        root.addEventListener('pointerdown', e => {
            if (this._reelStop && !e.target.closest('.gc-panel')) { e.preventDefault(); this._reelStop(); }
        });
        this.el('gc-result').addEventListener('click', () => this.closeResult());
        document.addEventListener('keydown', e => {
            if (!this.el('gacha-screen').classList.contains('active')) return;
            if (e.key === 'Escape') {
                if (this.el('gc-result').classList.contains('active')) this.closeResult();
                else if (root.querySelector('.gc-panel.active')) this.closePanels();
                else this.close();
            } else if ((e.key === 'Enter' || e.key === ' ') && this._reelStop) { e.preventDefault(); this._reelStop(); }
        });
        // 流れる鍋の絵を先に読んでおく（最初に引いた時に、鍋が遅れて出ないように）
        this._pre = this.TIERS.flatMap(t => ['nabe_', 'futa_'].map(f => { const im = new Image(); im.src = `assets/img/gachanko/${f}${t.id}.webp`; return im; }));
        // 湯気・泡（鍋の上に重ねる部品）
        const steam = this.el('gc-steam');
        steam.innerHTML = Array.from({ length: 7 }, (_, i) => `<span class="gc-wisp" style="--i:${i}; left:${18 + i * 10.5}%; animation-delay:${(i * 0.53).toFixed(2)}s"></span>`).join('');
    },

    /** 残高・ちゃんこの素・ボタンの押せる・押せない */
    refresh() {
        if (typeof DosuCoin !== 'undefined') DosuCoin.paint();
        const moto = this.motoCount(), bal = DosuCoin.balance();
        document.querySelectorAll('.gc-moto-val').forEach(e => {
            if (typeof NumRoll !== 'undefined' && e.closest('.ah-chip')) NumRoll.set(e, moto, n => this.motoText(n));   // 上の帯の数字は回す
            else e.textContent = this.motoText(moto);
        });
        const b1 = document.querySelector('.gc-pull-1'), b10 = document.querySelector('.gc-pull-10');
        if (b1) b1.classList.toggle('short', bal < this.COST);
        if (b10) b10.classList.toggle('short', bal < this.COST * this.MULTI);
        const owned = this.items().filter(i => Dressing.isOwned(i.id)).length;
        const c = this.el('gc-collect');
        if (c) c.textContent = `${owned} / ${this.items().length}`;
    },

    // --- コンロの火：バーナーの手前の縁に沿って立つ、根元のつながった炎。高さと傾きを少しずつ変えて揺らす ---
    /** 炎の形（コンロの絵 1360×765 の中の場所）。n＝山の数 h＝高さ ex＝外への広がり w＝傾き seed＝山ごとのばらつき */
    fireShape(t, n, h, ex, w, seed) {
        const rnd = q => { const r = Math.sin(q * 127.1 + 11.7) * 43758.5; return r - Math.floor(r); };
        const A0 = 0.14, A1 = Math.PI - A0, at = (a, up, out) => [680 - Math.cos(a) * (102 + out), 296 + Math.sin(a) * (62 + out * 0.35) - up];
        const f = v => v.map(z => z.toFixed(1)).join(' ');
        const V = Array.from({ length: n + 1 }, (_, i) => at(A0 + (A1 - A0) * i / n, i && i < n ? h * (0.16 + 0.1 * rnd(i + seed)) : 0, ex * 0.15));
        let d = 'M' + f(V[0]);
        for (let i = 0; i < n; i++) {
            const u = (i + 0.5) / n, a = A0 + (A1 - A0) * (u + (rnd(i * 3 + seed) - 0.5) * 0.35 / n);
            const up = h * (0.55 + 0.55 * rnd(i * 7 + seed)) * (0.75 + 0.25 * Math.sin(Math.PI * u)) * (1 + 0.16 * Math.sin(t * 7 + i * 2.1) + 0.08 * Math.sin(t * 13 + i * 4.7));
            const C = at(a, up, ex * (0.6 + 0.6 * rnd(i * 5 + seed))), k = (Math.sin(t * 5 + i * 1.9) - Math.cos(a)) * w * 0.5, A = V[i], B = V[i + 1], y = (A[1] + B[1]) / 2 - C[1];
            d += 'C' + f([A[0] - y * 0.05, A[1] - y * 0.45, C[0] - k * 0.9 - y * 0.1, C[1] + y * 0.42, C[0] + k * 0.35, C[1]]);
            d += 'C' + f([C[0] - k * 0.25 + y * 0.1, C[1] + y * 0.4, B[0] + y * 0.07, B[1] - y * 0.4, B[0], B[1]]);
        }
        for (let i = 12; i >= 0; i--) d += 'L' + f(at(A0 + (A1 - A0) * i / 12, -2, 0));
        return d + 'Z';
    },
    paintFire() {
        const t = performance.now() / 1000, o = document.querySelector('.gc-fire-out'), i = document.querySelector('.gc-fire-in');
        if (o) o.setAttribute('d', this.fireShape(t, 17, 52, 16, 5, 3));
        if (i) i.setAttribute('d', this.fireShape(t, 15, 26, 5, 3, 9));
    },

    // --- 鍋の上の湯気・泡（何もしていない時も少し） ---
    startAmbient() {
        this.stopAmbient();
        this.paintFire();
        this._fire = setInterval(() => { if (!document.hidden && !this.el('gacha-screen').classList.contains('gc-focus')) this.paintFire(); }, 70);
        this._amb = setInterval(() => {
            if (!this.el('gacha-screen').classList.contains('active')) return;
            if (Math.random() < (this.busy ? 0.9 : 0.25)) this.sBubble();
        }, 180);
    },
    stopAmbient() { clearInterval(this._amb); clearInterval(this._fire); this._amb = this._fire = null; },

    sleep(ms) {
        // 早送り中は短く
        return new Promise(r => {
            const t0 = performance.now();
            const tick = () => {
                const left = ms - (performance.now() - t0);
                if (left <= 0 || (this.skip && performance.now() - t0 > Math.min(ms, 60))) return r();
                setTimeout(tick, Math.min(40, left));
            };
            tick();
        });
    },

    async start(n) {
        if (this.busy) return;
        this._last = n;   // コントローラ：次も同じボタンを選んだ状態にする
        const cost = this.COST * n, bal = DosuCoin.balance();
        if (bal < cost) { this.say(`ドスコインが足りません（${n}回：${cost}DC／持っている数：${bal}DC）`); return; }
        const results = this.pull(n);
        if (!results) return;
        this.refresh();
        await this.play(results);
    },

    /** 画面の下に一言 */
    say(text) {
        const el = this.el('gc-say');
        if (!el) return;
        el.textContent = text;
        el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    },

    // ---------------------------------------------------------------
    // 流れるちゃんこ（左から右へ。押すとだんだんゆっくりになり、止まった鍋が開く）
    // ---------------------------------------------------------------
    REEL_W: 300,          // 鍋1つの幅（間を含む。css の .gc-mini の幅と同じに）
    REEL_N: 220,          // 並べる鍋の数（止めずに待つと、終わりの方で自動で止まる）
    REEL_SPEED: 1700,     // 流れる速さ（1秒あたり）
    REEL_STOP_MS: 5000,   // 押してから止まるまで
    REEL_AUTO_MS: 7000,   // 押さなくても、この時間で止め始める

    /** 小さなちゃんこ鍋（格の色） */
    miniPot(tier) {
        return `<div class="gc-mini tier-${tier}"><div class="gm"><i class="gm-body"></i><i class="gm-lid"></i></div></div>`;   // 絵は css（格の印で替わる）
    },

    /** 鍋の並び（見た目だけ。止まる所は後で決める） */
    reelTiers() {
        const pick = () => { const r = Math.random() * 100; return r < 42 ? 'nami' : r < 72 ? 'jo' : r < 92 ? 'tokujo' : 'kiwami'; };
        return Array.from({ length: this.REEL_N }, pick);
    },

    /** 演出 */
    async play(results) {
        this.busy = true; this.skip = false;
        const order = this.TIERS.map(t => t.id);
        const best = results.reduce((b, r) => order.indexOf(r.item.tier) > order.indexOf(b) ? r.item.tier : b, 'nami');
        const stage = this.el('gc-stage');
        const scr = this.el('gacha-screen');
        scr.classList.add('gc-busy', 'gc-focus');   // ボタンを消し、後ろをぼかす（景品を閉じるまで）
        // 当たりの見せ方：はずれ色で止まってから、ぬるりと隣の当たりへ（金色の極の時だけ）
        const fake = best === 'kiwami' && Math.random() < 0.6;
        const hot = best === 'kiwami' || (best === 'tokujo' && Math.random() < 0.6);   // 押した音がいつもと違う
        const thunder = best === 'kiwami' && Math.random() < 0.8;   // 雷も金色の極の時だけ

        // 1. 鍋の列を出して流す
        const reel = this.el('gc-reel'), track = reel.querySelector('.gc-reel-track');
        const tiers = this.reelTiers();
        const W = this.REEL_W, C = 630;   // 真ん中（基準の枠 1260 の半分）
        track.innerHTML = tiers.map(t => this.miniPot(t)).join('');
        const pots = track.children;
        let offset = C - (this.REEL_N - 1) * W - W / 2;   // 最後の鍋が真ん中にいる所から、右へ流れる
        const centerOf = i => C - i * W - W / 2;           // 鍋 i が真ん中に来る時の位置
        const place = () => { track.style.transform = `translateX(${offset.toFixed(1)}px)`; };
        place();
        stage.classList.add('reeling');
        reel.classList.add('active');
        this.sCoin(0); this.sCoin(1);

        let stopAt = null;     // 押した時刻
        let lastTick = -1;
        const v = this.REEL_SPEED;
        const flow = await new Promise(resolve => {
            let t0 = performance.now(), prev = t0;
            let decel = null;   // { from, to, start, dur }
            const begin = () => {
                if (decel) return;
                const now = performance.now();
                // 止まるまでの距離＝速さを保ったまま自然に止まる距離（ease-out の3乗で、初めの速さが v になる）
                const T = this.REEL_STOP_MS / 1000;
                const want = offset + v * T / 3;
                let k = Math.floor((C - W / 2 - want) / W);
                k = Math.max(1, Math.min(this.REEL_N - 3, k));
                // 止まる鍋を結果の格に、はずれで止める時はその右隣（先に真ん中へ来る）をはずれの色に
                tiers[k] = best; pots[k].className = 'gc-mini tier-' + best;
                const lower = order[Math.max(0, order.indexOf(best) - (best === 'kiwami' && Math.random() < 0.5 ? 2 : 1))];
                if (fake) { tiers[k + 1] = lower; pots[k + 1].className = 'gc-mini tier-' + lower; }
                const first = fake ? centerOf(k + 1) : centerOf(k);
                const D = first - offset;
                decel = { from: offset, to: first, start: now, dur: Math.max(600, 3 * D / v * 1000), k };
                stopAt = now;
                if (hot) this.sClickHot(); else this.sClick();
                if (thunder) this.lightning(best);
                reel.classList.add('slowing');
            };
            this._reelStop = begin;
            const auto = setTimeout(begin, this.REEL_AUTO_MS);
            const step = now => {
                const dt = (now - prev) / 1000; prev = now;
                if (!decel) offset += v * dt;
                else {
                    const u = Math.min(1, (now - decel.start) / decel.dur);
                    offset = decel.from + (decel.to - decel.from) * (1 - Math.pow(1 - u, 3));
                    if (u >= 1) { place(); clearTimeout(auto); this._reelStop = null; return resolve(decel); }
                }
                // 鍋が真ん中を通るたびにカチッ
                const idx = Math.floor((C - offset) / W);
                if (idx !== lastTick) { lastTick = idx; this.sTick(); }
                place();
                requestAnimationFrame(step);
            };
            requestAnimationFrame(step);
        });

        // 2. はずれ色で止まった時：少し待ってから、ぬるりと隣の当たりへ
        if (fake) {
            reel.classList.add('tease');
            await this.sleep(750);
            this.sCreep();
            const from = offset, to = centerOf(flow.k), dur = 1150, start = performance.now();
            await new Promise(res => {
                const step = now => {
                    const u = Math.min(1, (now - start) / dur);
                    const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;   // ゆっくり出て、ゆっくり止まる
                    offset = from + (to - from) * e; place();
                    if (u < 1) requestAnimationFrame(step); else res();
                };
                requestAnimationFrame(step);
            });
            reel.classList.remove('tease');
        }
        const won = pots[flow.k];
        won.classList.add('won');
        this.sRattle();
        await this.sleep(650);

        // 3. 止まった鍋のふたが飛び、湯気が噴き出して画面いっぱいが白くなる
        won.classList.add('popping');
        this.sPop();
        this.sSteam();
        const fog = this.el('gc-fog');
        fog.className = 'gc-fog go tier-' + best;
        await this.sleep(1150);
        // 真っ白な間に、流れる鍋を片付ける（真ん中の大きな鍋は、結果を閉じた時に戻る）
        reel.classList.remove('active', 'slowing', 'leave');
        track.innerHTML = '';
        if (best === 'kiwami' && typeof SoundFX !== 'undefined') SoundFX.playVoice('dosukoi');
        this.sFanfare(best);

        // 4. 結果：鍋の色の湯気をそのまま背景にして、景品を出す（湯気は景品を閉じた時に晴れる）
        this.showResult(results, best);
        fog.classList.add('hold');   // 白一色にせず、後ろで雲がもわもわ動く
        this.busy = false;
        scr.classList.remove('gc-busy');
    },

    /** 雷：画面が白く光り、鍋の列に稲妻が落ちる */
    lightning(tier) {
        const fx = this.el('gc-thunder');
        if (!fx) return;
        const x = 520 + Math.random() * 220;
        let d = `M${x} -10`, y = -10, cx = x;
        while (y < 470) { y += 40 + Math.random() * 50; cx += (Math.random() - 0.5) * 110; d += ` L${cx.toFixed(0)} ${y.toFixed(0)}`; }
        fx.innerHTML = `<svg viewBox="0 0 1260 900" preserveAspectRatio="none"><path d="${d}" class="gc-bolt-glow"/><path d="${d}" class="gc-bolt"/></svg>`;
        fx.className = 'gc-thunder go' + (tier === 'kiwami' ? ' gold' : '');
        this.sThunder();
        setTimeout(() => { fx.className = 'gc-thunder'; fx.innerHTML = ''; }, 1300);
    },

    /** ふたが飛んだ時の光と、飛び散る粒 */
    burst(tier) {
        const fx = this.el('gc-fx');
        fx.innerHTML = '';
        const n = { nami: 14, jo: 22, tokujo: 34, kiwami: 60 }[tier] || 14;
        for (let i = 0; i < n; i++) {
            const s = document.createElement('span');
            s.className = 'gc-spark';
            const ang = Math.random() * Math.PI * 2, dist = 180 + Math.random() * 320;
            s.style.setProperty('--dx', `${Math.cos(ang) * dist}px`);
            s.style.setProperty('--dy', `${Math.sin(ang) * dist * 0.8 - 120}px`);
            s.style.setProperty('--s', (0.5 + Math.random() * 1.2).toFixed(2));
            s.style.animationDelay = `${(Math.random() * 0.25).toFixed(2)}s`;
            fx.appendChild(s);
        }
        // 具（白菜・ねぎ・豆腐・つみれ・しいたけ）も跳ねる
        ['hakusai', 'negi', 'tofu', 'tsumire', 'shiitake', 'ninjin', 'negi', 'tofu'].forEach((k, i) => {
            const g = document.createElement('span');
            g.className = 'gc-gu gu-' + k;
            const ang = -Math.PI / 2 + (i - 3.5) * 0.34;
            g.style.setProperty('--dx', `${Math.cos(ang) * (220 + Math.random() * 80)}px`);
            g.style.setProperty('--dy', `${Math.sin(ang) * (260 + Math.random() * 90)}px`);
            g.style.setProperty('--r', `${Math.round((Math.random() * 2 - 1) * 540)}deg`);
            fx.appendChild(g);
        });
        fx.className = 'gc-fx go tier-' + tier;
    },

    showResult(results, best) {
        const box = this.el('gc-result');
        const one = results.length === 1;
        const inner = results.map((r, i) => {
            const foot = r.isNew ? '<div class="gc-new">NEW!</div>' : `<div class="gc-dupe">ちゃんこの素 +${r.moto}</div>`;
            return `<div class="gc-slot" style="--d:${(one ? 0.2 : 0.25 + i * 0.16).toFixed(2)}s">${this.cardHtml(r.item, foot, r.isNew ? 'is-new' : 'dupe')}</div>`;
        }).join('');
        box.innerHTML = `<div class="gc-result-in ${one ? 'one' : 'multi'}">${inner}</div>
            <div class="gc-tap">画面を押して戻る</div>`;
        this.paintBodies(box);
        box.classList.add('active');
        requestAnimationFrame(() => this.fitArt(box));   // 装飾だけの絵の大きさを合わせる
        // 10回の時は、1枚ずつ出るのに合わせて音
        if (!one) results.forEach((r, i) => setTimeout(() => this.tone(660 + i * 40, 0.12, { type: 'triangle', gain: 0.1 }), (250 + i * 160)));
    },

    closeResult() {
        const box = this.el('gc-result');
        if (!box.classList.contains('active')) return;
        box.classList.remove('active');
        // 背景にしていた湯気を晴らす
        const fog = this.el('gc-fog');
        if (fog.classList.contains('go')) {
            fog.classList.add('clear');
            setTimeout(() => { if (!this.busy) fog.className = 'gc-fog'; }, 900);
        }
        this.el('gc-stage').className = 'gc-stage';
        this.el('gc-fx').className = 'gc-fx';
        this.el('gc-fx').innerHTML = '';
        this.el('gacha-screen').classList.remove('gc-focus');
        this.refresh();
    },

    // ---------------------------------------------------------------
    // 交換所・確率
    // ---------------------------------------------------------------
    closePanels() { document.querySelectorAll('#gacha-screen .gc-panel').forEach(p => p.classList.remove('active')); },

    openTrade() {
        const list = this.el('gc-trade-list');
        const moto = this.motoCount();
        list.innerHTML = this.items().map(it => {
            const owned = Dressing.isOwned(it.id), cost = this.tier(it.tier).trade;
            const foot = owned ? '<div class="gc-owned">所持</div>'
                : `<button type="button" class="gc-trade-go${moto < cost ? ' short' : ''}" data-id="${it.id}"><span class="gc-moto-icon"></span>${cost}</button>`;
            return `<div class="gc-trade-item${owned ? ' is-owned' : ''}">${this.cardHtml(it, foot)}</div>`;
        }).join('');
        list.querySelectorAll('.gc-trade-go').forEach(b => {
            b.onclick = () => {
                const it = this.item(b.dataset.id), cost = this.tier(it.tier).trade;
                if (this.motoCount() < cost) { this.say(`ちゃんこの素が足りません（${cost}個必要・持っている数：${this.state().moto}個）`); return; }
                this.confirmTrade(it, cost);
            };
        });
        this.paintBodies(list);
        this.el('gc-trade-moto').textContent = this.motoText(moto);
        this.refresh();   // 右上の「集めた数」
        this.el('gc-trade').classList.add('active');
        requestAnimationFrame(() => this.fitArt(list));
    },

    /** 交換するか確かめる窓 */
    confirmTrade(it, cost) {
        const pop = this.el('gc-confirm');
        const have = this.motoCount();
        pop.innerHTML = `<div class="gc-confirm-box">
            <div class="gc-confirm-card">${this.cardHtml(it)}</div>
            <div class="gc-confirm-msg">「${it.name}」と交換しますか？</div>
            <div class="gc-confirm-cost"><span class="gc-moto-icon"></span>ちゃんこの素 ${this.motoText(have)} → ${this.motoText(have - cost)}</div>
            <div class="gc-confirm-btns"><button type="button" class="gc-cbtn gc-confirm-no">やめる</button><button type="button" class="gc-cbtn gc-confirm-yes">交換する</button></div>
        </div>`;
        this.paintBodies(pop);
        pop.classList.add('active');
        requestAnimationFrame(() => this.fitArt(pop));
        pop.querySelector('.gc-confirm-no').onclick = () => pop.classList.remove('active');
        pop.onclick = e => { if (e.target === pop) pop.classList.remove('active'); };
        pop.querySelector('.gc-confirm-yes').onclick = () => {
            pop.classList.remove('active');
            if (this.trade(it.id)) {
                this.sFanfare(it.tier);
                this.say(`「${it.name}」と交換しました`);
                this.refresh();
                this.openTrade();
            }
        };
    },

    openRates() {
        const total = this.TIERS.reduce((t, x) => t + x.rate, 0);
        const rows = this.TIERS.slice().reverse().map(t => {
            const its = this.items().filter(i => i.tier === t.id);
            const each = (t.rate / total * 100 / its.length).toFixed(2);
            const groups = ['acc', 'maw', 'kesho', 'skin'].map(k => {
                const ks = its.filter(i => i.kind === k);
                if (!ks.length) return '';
                return `<div class="gc-rate-group"><span class="gc-kind kind-${k}">${this.KIND_LABEL[k]}</span>
                    <div class="gc-rate-items">${ks.map(i => `<span class="${Dressing.isOwned(i.id) ? 'owned' : ''}">${i.name}</span>`).join('')}</div></div>`;
            }).join('');
            return `<div class="gc-rate-row tier-${t.id}">
                <div class="gc-rate-head"><span class="gc-rate-tier">${t.name}</span><span class="gc-rate-pct">${(t.rate / total * 100).toFixed(0)}%</span>
                <span class="gc-rate-note">1つあたり ${each}%　／　ダブり：素 +${t.dupe}　／　交換：素 ${t.trade}</span></div>${groups}</div>`;
        }).join('');
        this.el('gc-rate-list').innerHTML = rows;
        this.el('gc-rates').classList.add('active');
    }
};
window.Gachanko = Gachanko;
