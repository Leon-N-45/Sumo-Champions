/**
 * dressing.js
 * 身支度：既存の力士の見た目を変える。
 *   装飾   … 飾りを2つまでつけられる。カードの力士の上でドラッグして好きな所に置ける
 *   まわし … 色を選ぶ（場所は動かせない）。体の画像の紫のまわしを、選んだ色に塗り替える
 *   装飾・まわしの一覧は、スプシの Goods シート（GOODS_DATA。js/core/data.js）から作る。
 *   持ち物の名前は 装飾 'acc_<ID>'・まわし 'maw_<ID>'（ID はスプシの ID。ID が空の時は装飾名）
 *   スキン … スプシ（Characters の「特殊スキンファイル」）に顔画像がある力士だけ、通常と特殊を選べる
 *
 *   ・選べるのは「持っている物」だけ。はじめは何も持っていない（まわしの紫だけ）。
 *     ガチャんこ・交換所（js/room/gachanko.js）や大会の報酬で、Dressing.grant('acc_0') のように渡す。
 *   ・何をつけているかは力士ごとに、この端末に保存する（localStorage）。
 *   ・遠隔（オンライン対戦）では、自分の側の力士にだけつける（相手の身支度はまだ送っていない）。
 */
const Dressing = {
    STORE_KEY: 'sumocham_dressing_v2',

    // ---------------------------------------------------------------
    // 装飾：顔の箱（100×100。顔は下ぞろえ）に重ねる絵（assets/img/goods の画像）。
    //   はじめに置く場所と大きさは ACC_PLACE（装飾名ごと）：
    //     at   … 絵の真ん中（顔の箱の中の位置。ドラッグで置く時の基準）
    //     size … 絵が収まる四角の一辺（顔の箱の幅を 100 として）。横長の絵は横幅、縦長の絵は高さがこの大きさ
    //   表に無い装飾は、顔の真ん中に 40 の大きさで置く（身支度で動かせる）
    // ---------------------------------------------------------------
    ACC_PLACE: {
        'サングラスA': { at: [50, 53], size: 62 },
        'サングラスB': { at: [50, 53], size: 60 },
        'サイバーグラス': { at: [50, 52], size: 68 },
        '眼鏡A': { at: [50, 53], size: 60 },
        'おめめ': { at: [50, 53], size: 58 },
        '眼帯': { at: [53, 50], size: 50 },     // 絵の右寄りの当て布が、右目（見て右）に来るように
        '猫ひげ': { at: [50, 68], size: 84 },
        'マスク': { at: [50, 75], size: 52 },
        'ちょび髭A': { at: [50, 70], size: 34 },
        'ちょび髭B': { at: [50, 70], size: 30 },
        '狐面': { at: [50, 55], size: 70 },
        '猫耳': { at: [50, 10], size: 76 },
        'シルクハット': { at: [50, 0], size: 52 },
        'ねじり鉢巻き': { at: [50, 30], size: 78 },
        '葉っぱ': { at: [50, 6], size: 26 },
        '椿': { at: [83, 28], size: 28 },
        '薔薇': { at: [83, 28], size: 28 }
    },
    ACC_PLACE_DEFAULT: { at: [50, 50], size: 40 },

    /** 景品の画像の場所（assets/img/goods） */
    goodsImg(file) { return file ? `assets/img/goods/${file}` : ''; },

    /** 装飾の一覧（Goods シートの「装飾」）。{ id, name, anchor, svg, desc } */
    get ACCESSORIES() {
        const rows = (typeof GOODS_DATA !== 'undefined' ? GOODS_DATA : []);
        if (this._accList && this._accSrc === rows) return this._accList;
        this._accSrc = rows;
        this._accList = rows.filter(g => g.kind === 'acc' && g.img).map(g => {
            const p = this.ACC_PLACE[g.name] || this.ACC_PLACE_DEFAULT, [x, y] = p.at, s = p.size;
            return {
                id: 'acc_' + g.key, name: g.name, desc: g.desc, anchor: [x, y],
                svg: `<image href="${this.goodsImg(g.img)}" x="${x - s / 2}" y="${y - s / 2}" width="${s}" height="${s}" preserveAspectRatio="xMidYMid meet"/>`
            };
        });
        return this._accList;
    },

    // ---------------------------------------------------------------
    // まわし：体の画像の紫のまわしを塗り替える。色は名前（「まわし（赤）」のかっこの中）で決める（MAW_COLORS）
    //   finish … 'metal' 金・銀のような光沢（明暗を強くして、ななめの光の筋を入れる）／ 'zebra' 白黒のしま
    //   はじめから持っている紫（maw_purple）は元の絵のまま
    // ---------------------------------------------------------------
    MAW_COLORS: {
        '赤': { color: [200, 34, 40] }, '橙': { color: [236, 120, 30] }, '黄': { color: [240, 196, 40] },
        '緑': { color: [40, 140, 80] }, '水': { color: [86, 178, 228] }, '青': { color: [40, 90, 200] },
        '紺': { color: [36, 52, 120] }, '桃': { color: [240, 110, 160] }, '黒': { color: [34, 34, 38] },
        '白': { color: [240, 240, 236] }, '茶': { color: [112, 70, 40] }, '朱': { color: [228, 80, 40] },
        '藍': { color: [34, 76, 116] }, '若草': { color: [150, 192, 70] }, '山吹': { color: [246, 170, 20] },
        '灰': { color: [128, 128, 132] },
        // 光沢
        '金': { color: [226, 172, 36], finish: 'metal' }, '銀': { color: [150, 160, 176], finish: 'metal' },
        '銅': { color: [184, 104, 56], finish: 'metal' }, 'プラチナ': { color: [238, 232, 220], finish: 'platinum' },
        '虹': { color: [240, 120, 160], finish: 'rainbow' },
        // 柄（mawFinish。下がりの色は MAW_SAGARI）
        'ゼブラ': { color: [244, 244, 240], finish: 'zebra' }, '市松': { color: [36, 48, 110], finish: 'checker' },
        '豹': { color: [226, 176, 90], finish: 'leopard' }, '迷彩': { color: [92, 110, 62], finish: 'camo' },
        '水玉': { color: [30, 62, 140], finish: 'dots' }, '桜': { color: [36, 44, 96], finish: 'sakura' },
        '青海波': { color: [24, 70, 150], finish: 'seigaiha' }, '炎': { color: [28, 22, 24], finish: 'flame' },
        '稲妻': { color: [34, 30, 70], finish: 'thunder' }, '唐草': { color: [36, 120, 80], finish: 'karakusa' },
        '星': { color: [28, 36, 96], finish: 'star' }
    },
    /** 柄のまわしの下がりの色（左から順にくり返す）。'rainbow' は1本ずつ虹の色 */
    MAW_SAGARI: {
        zebra: [[244, 244, 240], [28, 28, 30]], checker: [[36, 48, 110], [236, 236, 228]],
        leopard: [[226, 176, 90], [64, 38, 22]], camo: [[92, 110, 62], [56, 72, 42]],
        dots: [[30, 62, 140], [240, 240, 236]], sakura: [[36, 44, 96], [236, 120, 160]],
        seigaiha: [[24, 70, 150], [220, 235, 250]], flame: [[28, 22, 24], [245, 140, 30]],
        thunder: [[34, 30, 70], [255, 214, 40]], karakusa: [[36, 120, 80], [236, 240, 230]],
        star: [[28, 36, 96], [255, 220, 60]], rainbow: 'rainbow'
    },
    /** まわしの景品の絵のファイル名（goods_maw_<これ>.png） */
    MAW_FILE: { '赤': 'red', '橙': 'orange', '黄': 'yellow', '緑': 'green', '水': 'aqua', '青': 'blue', '紺': 'navy', '桃': 'pink',
        '黒': 'black', '白': 'white', '金': 'gold', '銀': 'silver', 'ゼブラ': 'zebra',
        '茶': 'brown', '朱': 'vermilion', '藍': 'indigo', '若草': 'wakakusa', '山吹': 'yamabuki', '灰': 'gray',
        '銅': 'copper', 'プラチナ': 'platinum', '虹': 'rainbow', '市松': 'checker', '豹': 'leopard', '迷彩': 'camo',
        '水玉': 'dots', '桜': 'sakura', '青海波': 'seigaiha', '炎': 'flame', '稲妻': 'thunder', '唐草': 'karakusa', '星': 'star' },
    get MAWASHI() {
        const rows = (typeof GOODS_DATA !== 'undefined' ? GOODS_DATA : []);
        if (this._mawList && this._mawSrc === rows) return this._mawList;
        this._mawSrc = rows;
        const list = [{ id: 'maw_purple', name: '紫', color: null }];
        rows.filter(g => g.kind === 'maw').forEach(g => {
            const m = g.name.match(/[（(]([^）)]+)[）)]/);
            const short = m ? m[1].trim() : g.name;
            const c = this.MAW_COLORS[short];
            if (!c) { console.warn('まわしの色が決まっていません:', g.name); return; }
            // 景品の絵：スプシの画像ファイル名。空なら作っておいた goods_maw_<色の名前>.png（MAW_FILE）
            list.push({ id: 'maw_' + g.key, name: short, color: c.color, finish: c.finish || null, desc: g.desc, img: this.goodsImg(g.img || `goods_maw_${this.MAW_FILE[short] || g.key}.png`) });
        });
        this._mawList = list;
        return list;
    },
    MAWASHI_BASE: [119, 85, 154],   // 体の画像のまわしの紫

    // ---------------------------------------------------------------
    // 化粧まわし：スプシの Goods シートの「化粧まわし」。体の絵（ポーズごと）に重ねて焼き込む（makeBody）。
    //   絵（assets/img/goods）は背景を透明にした前垂れ。上の帯の真ん中が、絵の 横 50%・縦 KESHO_ANCHOR_Y の所、
    //   絵の横幅が帯の長さになるように、帯の傾きに合わせて置く。
    //   下がりは先に消し、残った帯の色は化粧まわしの帯の色に塗る（はみ出しても紫が見えないように）
    // ---------------------------------------------------------------
    get KESHO() {
        const rows = (typeof GOODS_DATA !== 'undefined' ? GOODS_DATA : []);
        if (this._keshoList && this._keshoSrc === rows) return this._keshoList;
        this._keshoSrc = rows;
        this._keshoList = rows.filter(g => g.kind === 'kesho' && g.img)
            .map(g => ({ id: 'kesho_' + g.key, name: g.name, desc: g.desc, img: this.goodsImg(g.img) }));
        return this._keshoList;
    },
    kesho(id) { return this.KESHO.find(i => i.id === id) || null; },
    KESHO_ANCHOR_Y: 0.2,
    /** ポーズの絵ごとの帯：[真ん中 x, 真ん中 y, 傾き（度）, 帯の長さ]（絵の画素。p1・p2 は同じ形）。無いポーズには付けない */
    KESHO_PLACE: {
        '': [239, 251, 0, 269], _ready: [236, 343, 0, 200], _sit: [238, 251, 0, 269],
        _win1: [235, 250, 0, 268], _win2: [236, 250, 0, 264], _win3: [236, 250, 0, 264],
        _yori: [251, 261, 19.6, 238], _yori_front: [251, 261, 19.6, 238],
        _inashi2: [239, 387, 0, 289], _harite: [239, 285, 18.4, 217], _buchikamashi: [262, 218, 55, 215]
    },
    /** 化粧まわしを付けられる体の絵なら、その帯の場所（ふつうの 1P・2P の体だけ） */
    keshoPlace(file) {
        const m = /^body\/(p1|p2)(_[a-z0-9_]+)?\.png$/.exec(file || '');
        return m ? (this.KESHO_PLACE[m[2] || ''] || null) : null;
    },

    // ---------------------------------------------------------------
    // 保存
    // ---------------------------------------------------------------
    _state: null,

    state() {
        if (this._state) return this._state;
        let s = null;
        try { s = JSON.parse(localStorage.getItem(this.STORE_KEY) || 'null'); } catch (e) { s = null; }
        if (!s || typeof s !== 'object') s = {};
        // 持っている物：はじめは何も持っていない（まわしの紫だけ）。ガチャんこ・交換所で手に入れる（js/room/gachanko.js）。
        // 前の版（全部持っている扱い）の保存は、ガチャんこを入れた版（ownedV 2）で一度だけ0に戻す
        if (!Array.isArray(s.owned) || (s.ownedV || 0) < 2) { s.owned = []; s.ownedV = 2; }
        if (!s.equip || typeof s.equip !== 'object') s.equip = {};
        this._state = s;
        return s;
    },

    save() {
        try { localStorage.setItem(this.STORE_KEY, JSON.stringify(this.state())); } catch (e) { /* 保存できなくても遊べる */ }
    },

    acc(id) { return this.ACCESSORIES.find(i => i.id === id) || null; },
    maw(id) { return this.MAWASHI.find(i => i.id === id) || null; },

    /** 特殊スキン（スプシの「特殊スキンファイル」）がある力士か */
    hasSkin(d) { return !!(d && !d.custom && d.skin); },

    /** 特殊スキンの持ち物の名前（力士ごと） */
    skinId(charId) { return 'skin_' + charId; },
    skinOwned(charId) { return this.isOwned(this.skinId(charId)) || this.isOwned('skin_special'); },

    isOwned(id) { return id === 'maw_purple' || this.state().owned.includes(id); },

    /** 装飾・まわし・特殊スキンを手に入れる（ガチャ・大会報酬などから呼ぶ） */
    grant(id) {
        if (this.isOwned(id)) return false;
        this.state().owned.push(id);
        this.save();
        return true;
    },

    /** 装飾は2つまでつけられる */
    MAX_ACC: 2,

    /** 保存してある装飾の並び（前の版の「1つだけ」の保存 acc / pos / size / rot も読む） */
    rawAccs(e) {
        if (!e) return [];
        const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);
        const one = x => x && typeof x === 'object' && x.id && this.acc(x.id) ? {
            id: x.id,
            pos: x.pos && typeof x.pos.x === 'number' ? this.clampPos({ x: num(x.pos.x, 0), y: num(x.pos.y, 0) }) : { x: 0, y: 0 },
            size: Math.max(this.SIZE_MIN, Math.min(this.SIZE_MAX, num(x.size, 1))),
            rot: Math.max(-180, Math.min(180, num(x.rot, 0)))   // 装飾の傾き（度。右回りが＋）
        } : null;
        let list = Array.isArray(e.accs) ? e.accs.map(one) : (e.acc ? [one({ id: e.acc, pos: e.pos, size: e.size, rot: e.rot })] : []);
        list = list.filter(Boolean);
        // 同じ装飾は1つだけ
        return list.filter((x, i) => list.findIndex(y => y.id === x.id) === i).slice(0, this.MAX_ACC);
    },

    /** その力士の身支度 { accs:[{id,pos,size,rot}], maw, skin }（つけていない物は [] / null / false） */
    equipOf(charId) {
        const e = this.state().equip[String(charId)] || {};
        return {
            accs: this.rawAccs(e).filter(x => this.isOwned(x.id)),
            maw: e.maw && this.maw(e.maw) && this.isOwned(e.maw) && e.maw !== 'maw_purple' ? e.maw : null,
            kesho: e.kesho && this.kesho(e.kesho) && this.isOwned(e.kesho) ? e.kesho : null,
            skin: !!e.skin && this.skinOwned(charId)
        };
    },

    /** 身支度を書きかえる（part の項目だけ。装飾は accs でまとめて） */
    setEquip(charId, part) {
        const key = String(charId);
        const old = this.state().equip[key] || {};
        const e = { ...old, ...part };
        if (!('accs' in part)) e.accs = this.rawAccs(old);
        delete e.acc; delete e.pos; delete e.size; delete e.rot;   // 前の版の書き方は消す
        if (!e.accs || !e.accs.length) delete e.accs;
        if (!e.kesho) delete e.kesho;
        if (!e.accs && !e.maw && !e.kesho && !e.skin) delete this.state().equip[key];
        else this.state().equip[key] = e;
        this.save();
    },

    /** 画面に出す時の身支度。遠隔では相手の側の力士にはつけない（side: 'p1' | 'p2'） */
    equipFor(charId, side) {
        const none = { accs: [], maw: null, kesho: null, skin: false };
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
        return { accs: e.accs, maw: e.maw, kesho: e.kesho, skin: e.skin };
    },

    /** 相手から届いた身支度を、確かめてから覚える（知らない装飾・まわしは付けない） */
    setRemoteEquip(charId, e) {
        if (charId === null || charId === undefined) return;
        if (!e || typeof e !== 'object') { this.remoteEquip.delete(charId); return; }
        this.remoteEquip.set(charId, {
            accs: this.rawAccs(e),
            maw: e.maw && this.maw(e.maw) && e.maw !== 'maw_purple' ? e.maw : null,
            kesho: e.kesho && this.kesho(e.kesho) ? e.kesho : null,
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

    /** 装飾の絵（つけている数だけ重ねる。後につけた物が手前） */
    accSvg(eq, cls = 'dress-acc') {
        const gs = (eq.accs || []).map((x, i) => {
            const a = this.acc(x.id);
            return a ? `<g class="acc-g" data-i="${i}" transform="${this.accTransform(a, x.pos || { x: 0, y: 0 }, x.size, x.rot)}">${a.svg}</g>` : '';
        }).join('');
        if (!gs) return '';
        return `<svg class="${cls}" viewBox="0 0 100 100" overflow="visible" aria-hidden="true">${gs}</svg>`;
    },

    /**
     * 力士アイコン（選ぶ画面の顔のマス）に重ねる装飾。
     * 真ん中がアイコンの外へ出すぎている装飾は、アイコンには出さない（カード・取組では出る）。
     * 少しはみ出すのはよい（はみ出せる幅は css/dressing.css の .icon-acc の clip-path）
     */
    ICON_OUT: 12,   // 装飾の真ん中が、顔の箱（0〜100）からこれより外なら出さない
    iconAccHtml(charId) {
        const eq = this.equipOf(charId), m = this.ICON_OUT;
        const accs = eq.accs.filter(x => {
            const a = this.acc(x.id);
            const cx = a.anchor[0] + x.pos.x, cy = a.anchor[1] + x.pos.y;
            return cx >= -m && cx <= 100 + m && cy >= -m && cy <= 100 + m;
        });
        return this.accSvg({ ...eq, accs }, 'icon-acc');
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
    // まわし・肌の色：体の画像を塗り替えたもの（作ったものは取っておく）
    //   まわし … 体の画像の紫のまわしを、選んだ色に
    //   肌     … 体の肌を、スプシの「肌の色」に。空なら顔の絵の肌色に（ふつうの体 body/p1.png・p2.png・cpu.png だけ。衣装の体は変えない）
    // ---------------------------------------------------------------
    _bodies: new Map(),      // 'body/p1.png|maw_gold|顔の場所' → 塗り替えた画像の場所（blob URL）
    _making: new Map(),      // 作っている途中（Promise）
    _waitIds: new Map(),     // 作っている途中の印（画面の img に付けておき、できたら差しかえる）
    SKIN_FILES: /^body\/(p1|p2|cpu)(_sit|_ready|_win1|_win2|_win3|_yori|_yori_front|_yori_back|_inashi2|_harite|_buchikamashi)?\.png$/,   // ポーズの体（_sit・_ready・_win1〜_win3）も

    /** その力士の肌の色の元：スプシの「肌の色」（#rrggbb）か、顔の絵の場所（特殊スキンを選んでいればその顔） */
    faceSrcOf(charId, side) {
        const c = this.charById(charId);
        if (c && c.skinColor) return c.skinColor;
        if (!c || !c.img) return null;
        const eq = this.equipFor(charId, side);
        return faceImagePath(eq.skin && c.skin ? c.skin : c.img);
    },

    /**
     * 体の画像の場所。まわしの色・肌の色を変える時は塗り替えた画像。
     * まだ作れていなければ元の画像を返し（印つき）、できたらその img を差しかえる
     */
    bodySrc(file, charId, side, faceOverride = null) {
        // CPU の体（body/cpu.png）は、肌はグレー・まわしは濃いグレーの絵のまま（塗り替えない）
        if (file === 'body/cpu.png' || /^body\/cpu_(yori(_front|_back)?|inashi2|harite|buchikamashi)\.png$/.test(file)) return `assets/img/${file}`;
        const eq = this.equipFor(charId, side);
        // faceOverride：取組の中で顔を変えた時（鬼の形相の takanohana2 など）に、肌をその顔の色にする
        const face = (charId !== null && charId !== undefined && this.SKIN_FILES.test(file)) ? (faceOverride || this.faceSrcOf(charId, side)) : null;
        const kesho = eq.kesho && this.keshoPlace(file) ? eq.kesho : null;
        if (!eq.maw && !face && !kesho) return `assets/img/${file}`;
        const key = this.bodyKey(file, eq.maw, face, kesho);
        if (this._bodies.has(key)) return this._bodies.get(key);
        if (!this._waitIds.has(key)) this._waitIds.set(key, 'b' + this._waitIds.size);
        const mark = this._waitIds.get(key);
        this.makeBody(file, eq.maw, face, kesho).then(url => {
            if (!url) return;
            document.querySelectorAll('img.body-img').forEach(im => {
                if ((im.getAttribute('src') || '').endsWith('#' + mark) || im.dataset.bodyWait === mark) { im.src = url; delete im.dataset.bodyWait; }
            });
        });
        return `assets/img/${file}#${mark}`;
    },

    /**
     * 体の絵を替える。塗り替えがまだできていない時は、元の絵（紫のまわし・元の肌）を一瞬出さないよう、
     * できるまで今の絵のままにしておき、できたら差しかえる
     */
    setBodySmooth(img, file, charId, side, faceOverride = null) {
        const src = this.bodySrc(file, charId, side, faceOverride);
        const i = src.indexOf('#');
        if (i < 0) { delete img.dataset.bodyWait; if (img.getAttribute('src') !== src) img.src = src; return; }
        img.dataset.bodyWait = src.slice(i + 1);
    },

    /**
     * 光るまわし（金・銀・銅・プラチナ・虹）：体の絵（img.body-img）のすぐ後ろに、まわしの形に切り抜いた光の層（.maw-fx）を重ねる。
     * 体の絵が替わったり動いたりしたら、位置・大きさ・変形を合わせ直す（watchMawFx が見張る）
     */
    _mawMask: new Map(),     // 塗り替えた体の画像の場所 → { mask: まわしの形の型, kind: 'metal' | 'rainbow' }
    syncMawFx(img) {
        const info = this._mawMask.get(img.getAttribute('src'));
        let fx = img.nextElementSibling;
        if (!fx || !fx.classList.contains('maw-fx')) fx = null;
        if (!info) { if (fx) fx.remove(); return; }
        if (!fx) { fx = document.createElement('div'); fx.className = 'maw-fx'; img.after(fx); }
        if (!img.complete) img.addEventListener('load', () => this.syncMawFx(img), { once: true });
        const cs = getComputedStyle(img), st = fx.style;
        fx.dataset.kind = info.kind;
        const m = `url("${info.mask}")`;
        if (st.webkitMaskImage !== m) { st.webkitMaskImage = m; st.maskImage = m; }
        const fit = cs.objectFit === 'contain' ? 'contain' : '100% 100%';
        st.webkitMaskSize = st.maskSize = fit;
        st.webkitMaskPosition = st.maskPosition = cs.objectPosition || 'center';
        st.left = img.offsetLeft + 'px'; st.top = img.offsetTop + 'px';
        st.width = img.offsetWidth + 'px'; st.height = img.offsetHeight + 'px';
        st.transform = cs.transform === 'none' ? '' : cs.transform;
        st.transformOrigin = cs.transformOrigin;
        st.zIndex = cs.zIndex === 'auto' ? '' : cs.zIndex;
        st.display = (cs.display === 'none' || cs.visibility === 'hidden' || !img.offsetWidth) ? 'none' : '';
        st.opacity = cs.opacity;
    },
    watchMawFx() {
        if (this._mawObs || typeof MutationObserver === 'undefined') return;
        const isBody = n => n && n.nodeType === 1 && n.tagName === 'IMG' && n.classList.contains('body-img');
        this._mawObs = new MutationObserver(list => {
            const todo = new Set();
            for (const r of list) {
                if (r.type === 'attributes') { if (isBody(r.target)) todo.add(r.target); continue; }
                r.addedNodes.forEach(n => {
                    if (isBody(n)) todo.add(n);
                    else if (n.nodeType === 1 && n.querySelectorAll) n.querySelectorAll('img.body-img').forEach(im => todo.add(im));
                });
            }
            todo.forEach(im => this.syncMawFx(im));
        });
        this._mawObs.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'style', 'class'] });
        document.querySelectorAll('img.body-img').forEach(im => this.syncMawFx(im));
    },

    _loadImg(src) {
        return new Promise(resolve => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = () => resolve(null);
            img.src = src;
        });
    },

    isMawPx(r, g, b) { return b > g + 35 && r > g + 12 && b >= r; },          // まわしの紫（青が強く、赤が緑より強い）
    isSkinPx(r, g, b) { return r > b + 25 && r >= g && r + g + b > 180; },   // 肌（赤みがあって、暗すぎない。黒い線・まわしは除く）

    /** 肌の色の真ん中（明るさの順に並べて、真ん中の色）。取れなければ null */
    midSkin(px, w, x0, y0, x1, y1) {
        const list = [];
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
            const i = (y * w + x) * 4;
            if (px[i + 3] < 200) continue;
            const r = px[i], g = px[i + 1], b = px[i + 2];
            if (r + g + b > 735 || !this.isSkinPx(r, g, b)) continue;   // 光っている所は除く
            list.push([r, g, b]);
        }
        if (list.length < 30) return null;
        list.sort((a, b) => (a[0] + a[1] + a[2]) - (b[0] + b[1] + b[2]));
        return list[Math.floor(list.length / 2)];
    },

    /** 体の絵の肌の平均の色 × MEAN_TO_MID（平らな所の色くらいになる）。ポーズの絵どうしで全体の色みがそろう */
    MEAN_TO_MID: [1.04, 1.055, 1.044],
    meanSkin(px, w, h) {
        let R = 0, G = 0, B = 0, n = 0;
        for (let i = 0; i < w * h * 4; i += 4) {
            if (px[i + 3] < 200) continue;
            const r = px[i], g = px[i + 1], b = px[i + 2];
            if (r + g + b > 735 || !this.isSkinPx(r, g, b)) continue;
            R += r; G += g; B += b; n++;
        }
        if (n < 30) return null;
        return [R, G, B].map((v, j) => v / n * this.MEAN_TO_MID[j]);
    },

    /** 顔の絵の肌色（ほおからあごのあたり）。取っておく */
    _faceSkins: new Map(),
    faceSkin(src) {
        if (!src) return Promise.resolve(null);
        // スプシで決めた色（#rrggbb）はそのまま使う
        if (/^#[0-9a-f]{6}$/.test(src)) return Promise.resolve([1, 3, 5].map(i => parseInt(src.slice(i, i + 2), 16)));
        if (this._faceSkins.has(src)) return this._faceSkins.get(src);
        const p = this._loadImg(src).then(img => {
            if (!img) return null;
            try {
                const W = 100, H = Math.max(1, Math.round(100 * img.naturalHeight / img.naturalWidth));
                const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
                const ctx = cv.getContext('2d'); ctx.drawImage(img, 0, 0, W, H);
                const px = ctx.getImageData(0, 0, W, H).data;
                return this.midSkin(px, W, 20, Math.round(H * 0.5), 80, Math.round(H * 0.85));
            } catch (e) { return null; }
        });
        this._faceSkins.set(src, p);
        return p;
    },

    /** 体の画像を塗り替える（まわしの色 mawId・肌を顔 faceSrc の色に）。できた画像の場所を返す */
    /** 塗り替えた体の絵を覚えておく名前（化粧まわしが無い時は前の版と同じ） */
    bodyKey(file, mawId, faceSrc, keshoId) {
        return file + '|' + (mawId || '') + '|' + (faceSrc || '') + (keshoId ? '|' + keshoId : '');
    },

    makeBody(file, mawId, faceSrc = null, keshoId = null) {
        const place = keshoId ? this.keshoPlace(file) : null, ks = place ? this.kesho(keshoId) : null;
        if (!ks) keshoId = null;
        const key = this.bodyKey(file, mawId, faceSrc, keshoId);
        if (this._bodies.has(key)) return Promise.resolve(this._bodies.get(key));
        if (this._making.has(key)) return this._making.get(key);
        const m = mawId && !ks && this.maw(mawId);
        let mawColor = m && m.color ? m.color : null;
        const finish = m && m.finish;
        // win1・win2 は win3 と腕だけ違う絵。肌の色の基準を win3 の絵からとって、腕以外がぴったり同じ色になるように
        // （取組で見せるのは win1 → win2 だけ。win3 の絵は、この色の基準にだけ使う）
        const baseFile = /_win[12]\.png$/.test(file) ? file.replace(/_win[12]\.png$/, '_win3.png') : null;
        const p = Promise.all([this._loadImg(`assets/img/${file}`), faceSrc ? this.faceSkin(faceSrc) : null,
            (baseFile && faceSrc) ? this._loadImg(`assets/img/${baseFile}`) : null,
            ks ? this._loadImg(ks.img) : null]).then(([img, skin, baseImg, kImg]) => new Promise(resolve => {
            const fallback = `assets/img/${file}`;
            if (!img || (!mawColor && !skin && !kImg)) { this._making.delete(key); resolve(fallback); return; }
            try {
                const cv = document.createElement('canvas');
                cv.width = img.naturalWidth; cv.height = img.naturalHeight;
                const ctx = cv.getContext('2d');
                ctx.drawImage(img, 0, 0);
                const d = ctx.getImageData(0, 0, cv.width, cv.height), px = d.data;
                // 体の肌の色の真ん中（絵全体の肌）。顔の肌色との比で、影・つやを残したまま塗る。
                // ポーズの絵（立つ・座る・手をつく）は元の肌の色が少しずつ違うので、それぞれの絵の肌の色を顔の肌色に合わせる
                // 真ん中の色だと、影の多い絵（win2 など）が少し暗く見えるので、肌全体の平均に合わせる（MEAN_TO_MID で平らな所の色に直す）
                let base = skin ? this.meanSkin(px, cv.width, cv.height) : null;
                if (skin && baseImg && baseImg.naturalWidth === cv.width && baseImg.naturalHeight === cv.height) {
                    const bc = document.createElement('canvas'); bc.width = cv.width; bc.height = cv.height;
                    const bx = bc.getContext('2d'); bx.drawImage(baseImg, 0, 0);
                    base = this.meanSkin(bx.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height) || base;
                }
                const k = base ? [skin[0] / base[0], skin[1] / base[1], skin[2] / base[2]] : null;
                const [br, bg, bb] = this.MAWASHI_BASE, mawSum = br + bg + bb;
                const W = cv.width, H = cv.height;
                // 柄のまわし：下がりは1本ずつ MAW_SAGARI の色の交互（柄は帯と前垂れだけ）
                const sgCols = finish && this.MAW_SAGARI[finish];
                const sagari = sgCols ? this.sagariMap(px, W, H) : null;
                let sgN = 0; if (sagari) for (let q = 0; q < sagari.length; q++) if (sagari[q] + 1 > sgN) sgN = sagari[q] + 1;
                // 化粧まわしを付ける時：下がりの所を先に覚えておく（塗り替えた後は色で見分けられないので）
                const keshoHole = kImg ? this.keshoStrands(px, W, H) : null;
                // 化粧まわしの時は、残る帯を化粧まわしの帯の色に塗る（選んだまわしの色より先）
                if (kImg) mawColor = this.keshoBandColor(kImg);
                // 金・銀などの光は、化粧まわしを付けた時は流さない（前垂れの上に光が乗るので）
                const mawMask = !kImg && (finish === 'metal' || finish === 'platinum' || finish === 'rainbow') ? new Uint8Array(W * H) : null;
                for (let i = 0; i < px.length; i += 4) {
                    if (px[i + 3] < 8) continue;
                    const r = px[i], g = px[i + 1], b = px[i + 2];
                    if (this.isMawPx(r, g, b)) {
                        if (!mawColor) continue;
                        if (mawMask) mawMask[i / 4] = px[i + 3];
                        const l = (r + g + b) / mawSum;
                        const sg = sagari ? sagari[i / 4] : -1;
                        const X = (i / 4) % W, Y = Math.floor(i / 4 / W);
                        const c = sg >= 0 ? this.sagariColor(sgCols, sg, sgN, l, X / W, Y / H)
                            : finish ? this.mawFinish(mawColor, finish, l, X / W, Y / H, X, Y) : mawColor.map(v => v * l);
                        px[i] = Math.min(255, Math.round(c[0]));
                        px[i + 1] = Math.min(255, Math.round(c[1]));
                        px[i + 2] = Math.min(255, Math.round(c[2]));
                    } else if (k && r > b && r >= g) {
                        // 肌（線のふちのまじった色も、赤みがあれば同じ比で塗る）
                        px[i] = Math.min(255, Math.round(r * k[0]));
                        px[i + 1] = Math.min(255, Math.round(g * k[1]));
                        px[i + 2] = Math.min(255, Math.round(b * k[2]));
                    }
                }
                if (keshoHole) this.fillHole(px, W, H, keshoHole);
                ctx.putImageData(d, 0, 0);
                if (kImg) {
                    // 帯の前に、帯の向きに合わせて前垂れを重ねる
                    const [cx, cy, deg, len] = place, sc = len / kImg.naturalWidth;
                    ctx.save(); ctx.translate(cx, cy); ctx.rotate(deg * Math.PI / 180); ctx.scale(sc, sc);
                    ctx.drawImage(kImg, -kImg.naturalWidth / 2, -this.KESHO_ANCHOR_Y * kImg.naturalHeight);
                    ctx.restore();
                }
                cv.toBlob(blob => {
                    const url = blob ? URL.createObjectURL(blob) : fallback;
                    const done = () => { this._bodies.set(key, url); this._making.delete(key); resolve(url); };
                    // 金・銀・銅・プラチナ・虹のまわしは、まわしの形の型も作っておき、その上だけに光を流す（syncMawFx）
                    if (!mawMask || !blob) { done(); return; }
                    const mc = document.createElement('canvas'); mc.width = W; mc.height = H;
                    const mx = mc.getContext('2d'), md = mx.createImageData(W, H);
                    for (let q = 0; q < mawMask.length; q++) if (mawMask[q]) { md.data[q * 4] = md.data[q * 4 + 1] = md.data[q * 4 + 2] = 255; md.data[q * 4 + 3] = mawMask[q]; }
                    mx.putImageData(md, 0, 0);
                    mc.toBlob(mb => {
                        if (mb) this._mawMask.set(url, { mask: URL.createObjectURL(mb), kind: finish === 'rainbow' ? 'rainbow' : 'metal' });
                        done();
                    }, 'image/png');
                }, 'image/png');
            } catch (e) { this._making.delete(key); resolve(fallback); }
        }));
        this._making.set(key, p);
        return p;
    },

    /** 化粧まわしの帯の色（絵の上の帯の真ん中あたりの平均）。0〜255 の [r, g, b] */
    keshoBandColor(kImg) {
        if (kImg._band) return kImg._band;
        const w = 64, hh = Math.round(64 * kImg.naturalHeight / kImg.naturalWidth);
        const c = document.createElement('canvas'); c.width = w; c.height = hh;
        const x = c.getContext('2d'); x.drawImage(kImg, 0, 0, w, hh);
        const d = x.getImageData(Math.round(w * 0.3), Math.round(hh * 0.2), Math.round(w * 0.4), Math.max(1, Math.round(hh * 0.08))).data;
        let r = 0, g = 0, bl = 0, n = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { r += d[i]; g += d[i + 1]; bl += d[i + 2]; n++; }
        // まわしの塗り替えは明るさ（紫の基準の比）を掛けるので、基準の明るさの色にしておく
        kImg._band = n ? [r / n, g / n, bl / n] : [40, 50, 110];
        return kImg._band;
    },

    /** 化粧まわしの下になる下がり（横幅 14px 以下のまわしの色の切れ）と、そのふちの線（4px）。消す所の印 */
    keshoStrands(px, W, H) {
        const isM = i => px[i * 4 + 3] >= 8 && this.isMawPx(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]);
        let m = new Uint8Array(W * H);
        for (let y = 0; y < H; y++) {
            let x = 0;
            while (x < W) {
                if (!isM(y * W + x)) { x++; continue; }
                const x0 = x; while (x < W && isM(y * W + x)) x++;
                if (x - x0 <= 14) for (let k = x0; k < x; k++) m[y * W + k] = 1;
            }
        }
        for (let r = 0; r < 4; r++) {
            const n = m.slice();
            for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
                const i = y * W + x;
                if (!m[i] && (m[i - 1] || m[i + 1] || m[i - W] || m[i + W])) n[i] = 1;
            }
            m = n;
        }
        // 印の中でも、肌の色に近い所は残す（まわしの色・ふちの線・まじった色は消す）
        const sk = this.meanSkin(px, W, H) || [240, 180, 150];
        for (let i = 0; i < W * H; i++) {
            if (!m[i]) continue;
            const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2];
            if (px[i * 4 + 3] === 0 || (this.isSkinPx(r, g, b) && Math.abs(r - sk[0]) + Math.abs(g - sk[1]) + Math.abs(b - sk[2]) < 70)) m[i] = 0;
        }
        return m;
    },

    /** 印の所を、外側から内へ、まわりの色（透明も）の平均でうめる */
    fillHole(px, W, H, hole) {
        let x0 = W, y0 = H, x1 = -1, y1 = -1, left = 0;
        for (let i = 0; i < W * H; i++) if (hole[i]) { left++; const x = i % W, y = (i - x) / W; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        if (!left) return;
        x0 = Math.max(1, x0); y0 = Math.max(1, y0); x1 = Math.min(W - 2, x1); y1 = Math.min(H - 2, y1);
        const pm = new Float32Array(W * H * 4);
        for (let i = 0; i < W * H; i++) { const a = px[i * 4 + 3] / 255; pm[i * 4] = px[i * 4] * a; pm[i * 4 + 1] = px[i * 4 + 1] * a; pm[i * 4 + 2] = px[i * 4 + 2] * a; pm[i * 4 + 3] = a; }
        const m = hole.slice(), nb = [-1, 1, -W, W, -W - 1, -W + 1, W - 1, W + 1];
        for (let guard = 0; left > 0 && guard < 200; guard++) {
            const add = [];
            for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
                const i = y * W + x;
                if (!m[i]) continue;
                let n = 0, s0 = 0, s1 = 0, s2 = 0, s3 = 0;
                for (const o of nb) { const j = i + o; if (m[j]) continue; n++; s0 += pm[j * 4]; s1 += pm[j * 4 + 1]; s2 += pm[j * 4 + 2]; s3 += pm[j * 4 + 3]; }
                if (n >= 2) add.push(i, s0 / n, s1 / n, s2 / n, s3 / n);
            }
            if (!add.length) break;
            for (let k = 0; k < add.length; k += 5) { const i = add[k]; pm[i * 4] = add[k + 1]; pm[i * 4 + 1] = add[k + 2]; pm[i * 4 + 2] = add[k + 3]; pm[i * 4 + 3] = add[k + 4]; m[i] = 0; left--; }
        }
        for (let i = 0; i < W * H; i++) {
            if (!hole[i]) continue;
            const a = pm[i * 4 + 3];
            px[i * 4 + 3] = Math.round(a * 255);
            if (a > 0.001) { px[i * 4] = Math.round(pm[i * 4] / a); px[i * 4 + 1] = Math.round(pm[i * 4 + 1] / a); px[i * 4 + 2] = Math.round(pm[i * 4 + 2] / a); }
        }
    },

    /**
     * 下がり（まわしから下がる細いひも）の見分け。
     * 行ごとに、まわしの色の細い切れ目（幅 SAGARI_W 以下）を拾い、上の行の近い所（4px 以内）につなげて1本ずつ追いかける。
     * 長さ SAGARI_LEN 行以上つながったものを下がりとし、左から 0・1・2… の番号をつける（それ以外は -1）。
     * 帯・前垂れのような幅の広い所は下がりにならない
     */
    SAGARI_W: 10, SAGARI_LEN: 30, BELT_W: 0.3,
    sagariMap(px, W, H) {
        const out = new Int16Array(W * H).fill(-1);
        const isM = i => px[i * 4 + 3] >= 8 && this.isMawPx(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]);
        const belt = this.beltMask(px, W, H, isM);
        const strands = [];   // { x: 最後の行の真ん中, y: 最後の行, runs: [[y, x0, x1]], sx, n }
        for (let y = 0; y < H; y++) {
            let x = 0;
            while (x < W) {
                if (!isM(y * W + x)) { x++; continue; }
                const x0 = x; while (x < W && isM(y * W + x)) x++;
                const x1 = x - 1;
                if (x1 - x0 + 1 > this.SAGARI_W || belt[y * W + x0] || belt[y * W + x1]) continue;
                const cx = (x0 + x1) / 2;
                let best = null, bd = 4.01;
                for (const s of strands) { if (s.y < y - 2) continue; const d = Math.abs(s.x - cx); if (d < bd) { bd = d; best = s; } }
                if (!best) { best = { runs: [], sx: 0, n: 0, y0: y }; strands.push(best); }
                best.x = cx; best.y = y; best.runs.push([y, x0, x1]); best.sx += cx; best.n++;
            }
        }
        // 前垂れに重なって途切れた所でも1本として扱えるように、まっすぐな線に合わせてつなぐ
        const fit = g => {   // 真ん中の x = a・y + b（最小二乗）と、平均の幅
            let n = 0, sy = 0, sx = 0, syy = 0, sxy = 0, sw = 0;
            g.runs.forEach(([y, x0, x1]) => { const cx = (x0 + x1) / 2; n++; sy += y; sx += cx; syy += y * y; sxy += y * cx; sw += x1 - x0 + 1; });
            const den = n * syy - sy * sy;
            g.a = den > 1e-6 ? (n * sxy - sy * sx) / den : 0; g.b = (sx - g.a * sy) / n; g.w = sw / n;
            g.ymin = Math.min(...g.runs.map(r => r[0])); g.ymax = Math.max(...g.runs.map(r => r[0])); g.mx = sx / n;
        };
        const pieces = strands.filter(t => t.n >= 4).map(t => ({ runs: t.runs }));
        pieces.forEach(fit);
        pieces.sort((p, q) => (q.ymax - q.ymin) - (p.ymax - p.ymin));
        const groups = [];
        pieces.forEach(pc => {
            const my = (pc.ymin + pc.ymax) / 2, cx = pc.a * my + pc.b;
            const g = groups.find(g => Math.abs(g.a * my + g.b - cx) < 3.5);
            if (g) { g.runs.push(...pc.runs); fit(g); } else groups.push(pc);
        });
        const kept = groups.filter(g => g.ymax - g.ymin + 1 >= this.SAGARI_LEN).sort((p, q) => p.mx - q.mx);
        // 下がりの上の端（帯のすぐ下）：一番上から始まる下がりにそろえて、ほかの下がりも上へのばす
        const top = kept.length ? Math.min(...kept.map(g => g.ymin)) : 0;
        kept.forEach((g, k) => {
            g.runs.forEach(([y, x0, x1]) => { for (let x = x0; x <= x1; x++) if (!belt[y * W + x]) out[y * W + x] = k; });
            const hw = g.w / 2;
            // 途中で途切れた所（前垂れに重なった所）も埋めながら、上へのばす
            for (let y = g.ymax; y >= top; y--) {
                const cx = g.a * y + g.b;
                // 帯に届いたら止める（下がりは帯の裏から下がっているので、帯の上には塗らない）
                const xc = Math.round(cx);
                if (xc >= 0 && xc < W && belt[y * W + xc]) { if (y < g.ymin) break; continue; }
                for (let x = Math.round(cx - hw); x <= Math.round(cx + hw); x++) {
                    if (x >= 0 && x < W && isM(y * W + x) && !belt[y * W + x] && out[y * W + x] < 0) out[y * W + x] = k;
                }
            }
        });
        return out;
    },

    /**
     * 帯の所（1）。まわしの色が横に長く（絵の幅の BELT_W 以上）続く行を芯にして、
     * そこから列ごとに、まわしの色が途切れる（帯の下の線）まで下へのばす。
     * 帯の下の縁は前垂れ・下がりとつながって横に短くなるので、芯だけでは届かない。
     * 線の細い切れ目から下へもれないよう、左右と真上の3つが帯の所だけのばす
     */
    beltMask(px, W, H, isM) {
        const belt = new Uint8Array(W * H);
        for (let y = 0; y < H; y++) {
            let x = 0;
            while (x < W) {
                if (!isM(y * W + x)) { x++; continue; }
                const x0 = x; while (x < W && isM(y * W + x)) x++;
                if (x - x0 >= W * this.BELT_W) for (let i = x0; i < x; i++) belt[y * W + i] = 1;
            }
        }
        for (let y = 1; y < H; y++) {
            const add = [];
            for (let x = 1; x < W - 1; x++) {
                const i = y * W + x, u = i - W;
                if (!belt[i] && belt[u - 1] && belt[u] && belt[u + 1] && isM(i - 1) && isM(i) && isM(i + 1)) add.push(i);
            }
            add.forEach(i => { belt[i] = 1; });
        }
        return belt;
    },

    /** 下がりの色（k：左から何本目、n：本数）。虹は1本ずつ色を変えて光沢をつける */
    sagariColor(cols, k, n, l, u, v) {
        if (cols === 'rainbow') return this.mawFinish(this.hsv(k / Math.max(1, n), 0.7, 0.95), 'metal', l, u, v);
        return cols[k % cols.length].map(x => x * Math.max(0.5, Math.min(1.1, l)));
    },
    hsv(h, s, v) {
        const f = n => { const k = (n + h * 6) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
        return [f(5) * 255, f(3) * 255, f(1) * 255];
    },
    /** 点（x, y）が入るます目の、決まった乱数（0〜1） */
    hash2(x, y, k = 0) {
        const s = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453;
        return s - Math.floor(s);
    },

    /**
     * 光沢・柄の色（l：元の紫の明るさの比、u・v：絵の中の位置 0〜1、X・Y：絵の中の画素の位置）
     *   metal   … 暗い所はより暗く・明るい所は白っぽく。ななめの光の筋（金・銀・銅）
     *   platinum … metal を白く温かくして、真珠のような淡い虹色の照り
     *   rainbow … 虹色に光沢
     *   柄       … zebra しま／checker 市松／leopard 豹／camo 迷彩／dots 水玉／sakura 桜／
     *              seigaiha 青海波／flame 炎／thunder 稲妻／karakusa 唐草／star 星
     *   柄は元の明るさ（l）をかけて、影・つやを残す
     */
    mawFinish(col, finish, l, u, v, X = u * 478, Y = v * 489) {
        const mix = (a, b, t) => a.map((x, n) => x + (b[n] - x) * t);
        const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
        const frac = x => x - Math.floor(x);
        if (finish === 'metal' || finish === 'rainbow' || finish === 'platinum') {
            if (finish === 'rainbow') col = this.hsv(frac(u * 2.2 + v * 0.8), 0.65, 0.95);
            const t = smooth(0.5, 1.25, l);
            let c = t < 0.55 ? mix(col.map(x => x * 0.3), col, t / 0.55) : mix(col, [255, 255, 250], (t - 0.55) / 0.45 * 0.9);
            // 映り込み：明るい筋と暗い筋がななめに交互に（金属らしく）
            const w = Math.sin((u * 1.0 + v * 0.6) * Math.PI * 9.0);
            c = mix(c, col.map(x => x * 0.45), Math.pow(Math.max(0, -w), 5) * 0.45);
            c = mix(c, [255, 255, 248], Math.pow(Math.max(0, w), 10) * 0.85 * Math.min(1, l));
            // プラチナ：銀より白く温かい地に、真珠のような淡い虹色の照り
            if (finish === 'platinum') c = mix(c, this.hsv(frac(u * 3 + v * 2), 0.35, 1).map(x => x * Math.min(1.1, l)), 0.24);
            return c;
        }
        const L = Math.max(0.5, Math.min(1.1, l));
        let c = col;
        switch (finish) {
            case 'zebra': {
                const s = Math.sin(u * 70 + 2.2 * Math.sin(v * 22 + u * 6) + 1.2 * Math.sin(v * 47));
                c = mix(col, [28, 28, 30], smooth(0.15, 0.35, s));
                break;
            }
            case 'checker': {   // 紺と白の市松
                const S = 22;
                c = (Math.floor(X / S) + Math.floor(Y / S)) % 2 ? [236, 236, 228] : col;
                break;
            }
            case 'dots': {      // 紺に白の水玉（段ごとに半分ずらす）
                const S = 20, row = Math.floor(Y / S), ox = (row % 2) * S / 2;
                const dx = frac((X - ox) / S) - 0.5, dy = frac(Y / S) - 0.5;
                c = Math.hypot(dx, dy) * S < 5.5 ? [240, 240, 236] : col;
                break;
            }
            case 'leopard': {   // 黄土色の地に、切れ目のある黒い輪と、少し濃い中
                const S = 28, gx = Math.floor(X / S), gy = Math.floor(Y / S);
                let best = 1e9, bi = 0, bj = 0, bx = 0, by = 0;
                for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
                    const cx = (gx + i + 0.2 + 0.6 * this.hash2(gx + i, gy + j)) * S, cy = (gy + j + 0.2 + 0.6 * this.hash2(gx + i, gy + j, 1)) * S;
                    const d = Math.hypot(X - cx, Y - cy);
                    if (d < best) { best = d; bi = gx + i; bj = gy + j; bx = cx; by = cy; }
                }
                const r = 7 + 3 * this.hash2(bi, bj, 2);
                const open = Math.sin(Math.atan2(Y - by, X - bx) * 3 + this.hash2(bi, bj, 3) * 6) > -0.4;
                if (best < r * 0.6) c = [200, 128, 48];
                else if (best < r && open) c = [64, 38, 22];
                break;
            }
            case 'camo': {      // 4色の迷彩
                const n = Math.sin(X * 0.05 + 2 * Math.sin(Y * 0.07)) + Math.sin(Y * 0.045 + X * 0.02) + 0.6 * Math.sin((X + Y) * 0.09);
                c = n > 1.0 ? [146, 134, 92] : n > 0.2 ? col : n > -0.7 ? [56, 72, 42] : [38, 42, 32];
                break;
            }
            case 'sakura': {    // 紺に桜の花（5枚の花びら）
                const S = 34, row = Math.floor(Y / S), ox = (row % 2) * S / 2, cell = Math.floor((X - ox) / S);
                const dx = (frac((X - ox) / S) - 0.5) * S, dy = (frac(Y / S) - 0.5) * S;
                const rot = this.hash2(cell, row) * 6.283, r = Math.hypot(dx, dy), a = Math.atan2(dy, dx) + rot;
                const R = 11 * (0.6 + 0.4 * Math.abs(Math.cos(2.5 * a)));
                if (r < 2.6) c = [250, 222, 120];
                else if (r < R) c = mix([255, 214, 228], [236, 120, 160], r / R);
                break;
            }
            case 'seigaiha': {  // 青海波：重なる半円の波（下の段が手前）
                const R = 16, H2 = R / 2;
                let d = -1;
                for (let j = Math.ceil(Y / H2) + 2; j >= Math.floor(Y / H2) - 1 && d < 0; j--) {
                    const cy = j * H2, ox = (j % 2 ? R : 0);
                    const cx = Math.round((X - ox) / (2 * R)) * 2 * R + ox;
                    const dd = Math.hypot(X - cx, Y - cy);
                    if (dd < R && cy >= Y - 1) d = dd;
                }
                if (d >= 0 && frac(d / (R / 4)) < 0.28) c = [220, 235, 250];
                break;
            }
            case 'flame': {     // 黒地に、下から立ち上がる炎
                // 段（高さ P）ごとに、幅 Wd の先のとがった炎を並べる。炎はゆらゆら横にゆれ、高さはまちまち
                const P = 34, Wd = 15, band = Math.floor(Y / P), yy = frac(Y / P);
                const Xs = X + 3.5 * Math.sin(Y * 0.32 + band) + (band % 2) * Wd / 2, cell = Math.floor(Xs / Wd);
                const xx = Math.abs(frac(Xs / Wd) - 0.5) * 2;               // 炎の真ん中 0 〜 端 1
                const h = 0.55 + 0.4 * this.hash2(cell, band);              // 炎の高さ（段の何割）
                const up = 1 - yy;                                          // 段の下から 0 〜 上 1
                const edge = h * Math.pow(Math.max(0, 1 - xx), 0.8);        // その横の位置での炎の上の端
                if (up < edge) {
                    const t = up / Math.max(0.01, edge);                    // 炎の中の高さ 0 〜 1
                    c = t < 0.55 ? mix([200, 30, 16], [246, 130, 28], t / 0.55) : mix([246, 130, 28], [255, 228, 100], (t - 0.55) / 0.45);
                }
                break;
            }
            case 'thunder': {   // 濃い紫に、黄色のギザギザの稲妻
                const P = 40, tri = Math.abs(frac(X / 24) * 2 - 1);
                const cy = Math.floor(Y / P) * P + P / 2 + (tri - 0.5) * 14, d = Math.abs(Y - cy);
                if (d < 3) c = [255, 214, 40]; else if (d < 4.5) c = [240, 140, 30];
                break;
            }
            case 'karakusa': {  // 緑に白のうず巻き
                const T = 44, dx = (frac(X / T) - 0.5) * T, dy = (frac(Y / T) - 0.5) * T;
                const r = Math.hypot(dx, dy), a = Math.atan2(dy, dx), A = 3.4;
                const f = frac((r / A - a) / 6.283);
                if (r < 20 && r > 1.5 && f < 0.2) c = [236, 240, 230];
                else if (Math.abs(dy - 7 * Math.sin(X * 6.283 / T)) < 1.4 && Math.abs(dx) > 14) c = [236, 240, 230];
                break;
            }
            case 'star': {      // 紺に黄色の星
                const S = 26, row = Math.floor(Y / S), ox = (row % 2) * S / 2, cell = Math.floor((X - ox) / S);
                const dx = (frac((X - ox) / S) - 0.5) * S, dy = (frac(Y / S) - 0.5) * S;
                const a = Math.atan2(dy, dx) + this.hash2(cell, row) * 6.283;
                const R = 4 + 6 * Math.pow(0.5 + 0.5 * Math.cos(5 * a), 2.5);
                if (Math.hypot(dx, dy) < R) c = [255, 220, 60];
                break;
            }
        }
        return c.map(x => x * L);
    },

    /** 使っているまわしの体の画像を先に作っておく（取組が始まる時に元の紫が一瞬出ないように） */
    prewarm() {
        const used = new Set(Object.values(this.state().equip).map(e => e && e.maw).filter(Boolean));
        const files = ['body/p1.png', 'body/p2.png', 'body/p1_dress.png', 'body/p2_dress.png', 'body/cpu.png'];
        used.forEach(maw => files.forEach(f => this.makeBody(f, maw)));
        // 化粧まわしを付けている力士のふつうの体も（肌の色は顔に合わせるので、力士ごとに bodySrc で作る）
        Object.keys(this.state().equip).forEach(id => {
            const e = this.state().equip[id];
            if (e && e.kesho) ['body/p1.png', 'body/p2.png'].forEach(f => this.bodySrc(f, isNaN(id) ? id : Number(id), null));
        });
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
        this.markSel();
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
        this.sel = 0;
        this.renderGrid();
        this.renderCard();
        this.renderParts();
        this.repaintNav();
    },

    /** 左：力士カード（個人戦の 1P のカードと同じもの） */
    renderCard() {
        if (game && game.ui && game.ui.updatePreview) game.ui.updatePreview('dress', this.current);
        this.markSel();
        this.applyCardZoom();
    },

    /**
     * 所持品で「装飾」を選んでいる間は、カードの体を消して、顔だけを大きく（CARD_ZOOM 倍）絵の枠の中ほどに出す。
     * 顔は本物の顔の箱をそのまま動かすので、装飾のドラッグなどはそのまま使える。ほかのタブでは元に戻す
     */
    CARD_ZOOM: 2.4,
    applyCardZoom() {
        const pc = document.querySelector('#preview-dress .preview-char-img');
        if (!pc) return;
        const aw = pc.querySelector('.anim-wrapper'), head = pc.querySelector('.head'), bg = pc.querySelector('.char-background');
        const body = pc.querySelector('.body-img');
        if (!aw || !head || !bg || this.tab !== 'acc') {
            if (head) { head.style.scale = ''; head.style.translate = ''; delete head.dataset.zoomed; }
            if (body) body.style.opacity = '';
            return;
        }
        if (head.dataset.zoomed) return;   // もう出してある（測り直すと動きがやり直しになる）
        // 登場の動き（カードに入ってくる動き）の途中だと位置がずれるので、終わってから測る
        const moving = aw.getAnimations().filter(a => a.playState === 'running' && isFinite(a.effect.getComputedTiming().endTime));
        if (moving.length) {
            if (head.dataset.zoomWait) return;
            head.dataset.zoomWait = '1';
            Promise.all(moving.map(a => a.finished.catch(() => {}))).then(() => { delete head.dataset.zoomWait; this.applyCardZoom(); });
            return;
        }
        const Z = this.CARD_ZOOM;
        // いったん大きくだけして、顔の真ん中が枠の中ほど（上から 45%）に来るまでの差を測る（画面の上の位置で）
        head.style.transition = 'none';
        head.style.translate = '';
        head.style.scale = String(Z);
        const hr = head.getBoundingClientRect(), br = bg.getBoundingClientRect(), pr = pc.getBoundingClientRect();
        const k = pr.width / pc.offsetWidth || 1;   // カード全体を縮めて出している倍率
        const dx = (br.left + br.width / 2) - (hr.left + hr.width / 2);
        const dy = (br.top + br.height * 0.45) - (hr.top + hr.height / 2);
        // 元に戻してから、動きをつけて大きく・移動する。体は消す
        head.style.scale = '';
        void head.offsetWidth;
        head.style.transition = 'scale 0.3s ease, translate 0.3s ease';
        head.style.scale = String(Z);
        head.style.translate = `${Math.round(dx / k)}px ${Math.round(dy / k)}px`;
        head.dataset.zoomed = '1';
        if (body) { body.style.transition = 'opacity 0.2s ease'; body.style.opacity = '0'; }
    },

    /** 2つつけている時、カードの上の「選んでいる方」の装飾に印をつける */
    markSel() {
        const eq = this.equipOf(this.current), i = this.selIndex(eq);
        document.querySelectorAll('#preview-dress .acc-g, #preview-dressbig .acc-g').forEach(g => {
            g.classList.toggle('acc-sel', eq.accs.length > 1 && parseInt(g.dataset.i) === i);
        });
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
        if (body) this.setBodySmooth(body, bodyImageFile('dress', false, d), d.id);
        this.markSel();
        if (cardId === 'preview-dress') this.applyCardZoom();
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
            b.addEventListener('click', () => { this.tab = id; this.renderParts(); this.repaintNav(); this.applyCardZoom(); });
            tabs.appendChild(b);
        });
        list.innerHTML = '';
        tools.innerHTML = '';
        note.textContent = '';
        if (!d) return;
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
            // まだ持っていない装飾は並べない（ガチャんこ・交換所で手に入れると出てくる）
            const ownedAcc = this.ACCESSORIES.filter(a => this.isOwned(a.id));
            ownedAcc.forEach(a => {
                // ほかの力士がつけている装飾は使えない（その力士から外すと、また使える）
                // つけている装飾は（今の力士がつけている物も）使用中。外すとまた使える
                const user = this.usedBy(a.id, null);
                const b = add(eq.accs.some(x => x.id === a.id), this.isOwned(a.id),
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
            note.textContent = !ownedAcc.length ? '装飾をまだ持っていません。'
                : eq.accs.length >= this.MAX_ACC ? '装飾は2つまでです。ドラッグして置くと、選んでいる装飾と入れ替わります。'
                : '好きな装飾をドラッグして力士に装着してください（2つまで）。';
            if (eq.accs.length) {
                // ＋ − で装飾の大きさを変える（2つつけている時は、カードで選んだ方）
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
            this.MAWASHI.filter(m => this.isOwned(m.id)).forEach(m => {   // まだ持っていないまわしは並べない
                const on = !eq.kesho && (eq.maw || 'maw_purple') === m.id;
                const key = this.bodyKey(file, m.id, null, null);
                const src = !m.color ? `assets/img/${file}` : (this._bodies.get(key) || `assets/img/${file}`);
                const b = add(on, this.isOwned(m.id), `<img class="dr-body" src="${src}" alt="">`, m.name, () => {
                    this.setEquip(this.current, { maw: m.id === 'maw_purple' ? null : m.id, kesho: null });
                    this.makeBody(file, m.id).then(() => this.afterChange());
                });
                // まだ塗り替えた絵が無ければ作ってから見本を差しかえる
                if (m.color && !this._bodies.has(key)) this.makeBody(file, m.id).then(url => { const im = b.querySelector('img'); if (im) im.src = url; });
            });
            // 化粧まわしも同じ「まわし」の枠に並べる（どちらか1つだけ付けられる）。見本は付けた体の絵
            this.KESHO.filter(k => this.isOwned(k.id)).forEach(k => {
                const key = this.bodyKey(file, null, null, k.id);
                const b = add(eq.kesho === k.id, true, `<img class="dr-body" src="${this._bodies.get(key) || `assets/img/${file}`}" alt="">`, k.name, () => {
                    this.setEquip(this.current, { maw: null, kesho: k.id });
                    this.makeBody(file, null, null, k.id).then(() => this.afterChange());
                });
                if (!this._bodies.has(key)) this.makeBody(file, null, null, k.id).then(url => { const im = b.querySelector('img'); if (im) im.src = url; });
            });
        } else {
            if (!this.hasSkin(d)) {
                add(true, true, faceBox(faceImagePath(d.img)), '通常', () => {});
            } else {
                add(!eq.skin, true, faceBox(`assets/img/faces/${d.img}`), '通常', () => { this.setEquip(this.current, { skin: false }); this.afterChange(true); });
                // 特殊スキンは、持っている時だけ並べる
                if (this.skinOwned(d.id)) add(eq.skin, true, faceBox(`assets/img/faces/${d.skin}`), '特殊', () => { this.setEquip(this.current, { skin: true }); this.afterChange(true); });
            }
        }
    },

    // ---------------------------------------------------------------
    // 2つの装飾のうち、大きさ・傾き・外す・方向キーで動かすのは「選んでいる方」（カードの上で押すと選べる）
    // ---------------------------------------------------------------
    sel: 0,
    selIndex(eq) { return Math.max(0, Math.min(this.sel, (eq || this.equipOf(this.current)).accs.length - 1)); },

    /** 選んでいる装飾の値を書きかえる */
    patchSel(patch) {
        const eq = this.equipOf(this.current);
        if (!eq.accs.length) return false;
        const i = this.selIndex(eq);
        const accs = eq.accs.map((x, k) => (k === i ? { ...x, ...patch } : x));
        this.setEquip(this.current, { accs });
        return true;
    },

    /** 装飾をつける。2つつけている時は、選んでいる方と入れ替える（at：置く場所。無ければ元の場所） */
    putAcc(id, at = null) {
        const eq = this.equipOf(this.current);
        const accs = eq.accs.slice();
        const have = accs.findIndex(x => x.id === id);
        if (have >= 0) {   // もうつけている：その装飾を動かすだけ
            if (at) accs[have] = { ...accs[have], pos: at };
            this.sel = have;
        } else {
            const item = { id, pos: at || { x: 0, y: 0 }, size: this.SIZE_DEFAULT, rot: 0 };
            if (accs.length < this.MAX_ACC) { accs.push(item); this.sel = accs.length - 1; }
            else { const i = this.selIndex(eq); accs[i] = item; this.sel = i; }
        }
        this.setEquip(this.current, { accs });
    },

    /** 装飾を外す（i：何番目。無ければ選んでいる方） */
    removeAcc(i = null) {
        const eq = this.equipOf(this.current);
        if (!eq.accs.length) return;
        const k = i === null ? this.selIndex(eq) : i;
        this.setEquip(this.current, { accs: eq.accs.filter((x, n) => n !== k) });
        this.sel = 0;
    },

    // ---------------------------------------------------------------
    // コントローラ・キーボード（ドラッグの代わり）
    // ---------------------------------------------------------------
    moveMode: false,
    MOVE_STEP: 3,       // 方向キー1回で装飾が動く量（顔の箱の 100 分の 3）

    /** 身支度の画面での決定・方向（navigation.js から）。処理したら true */
    navHandle(action) {
        // 装飾を動かしている間：方向キーで動かし、決定で次の装飾へ（最後の装飾なら終わる）、取消で終わる
        if (this.moveMode) {
            const d = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[action];
            if (d) {
                const eq = this.equipOf(this.current);
                const x = eq.accs[this.selIndex(eq)];
                if (x) this.patchSel({ pos: this.clampPos({ x: x.pos.x + d[0] * this.MOVE_STEP, y: x.pos.y + d[1] * this.MOVE_STEP }) });
                this.refreshCardChar();
                return true;
            }
            if (action === 'confirm') {
                const eq = this.equipOf(this.current);
                if (this.selIndex(eq) < eq.accs.length - 1) { this.sel = this.selIndex(eq) + 1; this.refreshCardChar(); }
                else this.setMoveMode(false);
                return true;
            }
            if (action === 'cancel') { this.setMoveMode(false); return true; }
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
        // カード：装飾をつけていれば方向キーで動かす（1つ目から）。つけていなければカードを大きく見せる
        if (el.id === 'preview-dress') {
            if (this.equipOf(this.current).accs.length) { this.sel = 0; this.setMoveMode(true); this.refreshCardChar(); }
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

    SIZE_STEP: 0.1, SIZE_MIN: 0.5, SIZE_MAX: 2.0, SIZE_DEFAULT: 1.0,   // 新しく付けた時の大きさ（どの装飾も同じ）

    /** 選んでいる装飾の大きさを1段変える */
    resizeAcc(dir) {
        const eq = this.equipOf(this.current);
        const x = eq.accs[this.selIndex(eq)];
        if (!x) return;
        const size = Math.round(Math.max(this.SIZE_MIN, Math.min(this.SIZE_MAX, (x.size || 1) + dir * this.SIZE_STEP)) * 100) / 100;
        this.patchSel({ size });
        this.afterChange();
    },

    /** 選んでいる装飾を5度ずつ回す（dir：-1 左回り／1 右回り）。-180〜180 度におさめる */
    ROT_STEP: 5,
    rotateAcc(dir) {
        const eq = this.equipOf(this.current);
        const x = eq.accs[this.selIndex(eq)];
        if (!x) return;
        let rot = (x.rot || 0) + dir * this.ROT_STEP;
        if (rot > 180) rot -= 360;
        if (rot <= -180) rot += 360;
        this.patchSel({ rot });
        this.afterChange();
    },

    /** 装飾をつける（id）・選んでいる装飾を外す（null） */
    equipAcc(id) {
        if (id) this.putAcc(id); else this.removeAcc();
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

    /** カードの上の装飾をドラッグして動かす（押した装飾が「選んでいる方」になる） */
    startMove(e, g) {
        e.preventDefault();
        const i = parseInt(g.dataset.i) || 0;
        const eq = this.equipOf(this.current);
        const x = eq.accs[i];
        const a = x && this.acc(x.id);
        if (!a) return;
        // 押しただけでもカードが大きくならないように（装飾を選んだだけ）
        this._skipClick = true;
        setTimeout(() => { this._skipClick = false; }, 0);
        const selChanged = this.sel !== i;
        this.sel = i;
        // どちらのカード（小さいカード・大きく出したカード）の上の装飾か
        const cardEl = g.closest('.preview-box');
        const cardId = cardEl ? cardEl.id : 'preview-dress';
        const start = { x: e.clientX, y: e.clientY, pos: { ...x.pos } };
        const h = this.toHead(e.clientX, e.clientY, cardId);
        if (!h) return;
        g.classList.add('dragging');
        const sameG = `[data-i="${i}"]`;
        const move = ev => {
            const p = { x: start.pos.x + (ev.clientX - start.x) / h.unit, y: start.pos.y + (ev.clientY - start.y) / h.unit };
            const tf = this.accTransform(a, p, x.size, x.rot);
            g.setAttribute('transform', tf);
            document.querySelectorAll(`#dress-icon-grid .char-select-icon[data-id="${this.current}"] .acc-g${sameG}, #preview-dress .acc-g${sameG}, #preview-dressbig .acc-g${sameG}`)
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
                // カードの外へ持っていって離したら外す。顔から離れすぎた所で離しても外す
                if (out || this.farFromFace(a, start.last)) this.removeAcc(i);
                else this.patchSel({ pos: this.clampPos(start.last) });
                this.afterChange();
            } else if (selChanged) this.afterChange();   // 選んだ方の印を描き直す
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
            const size = (h ? h.unit * 100 : 120) * this.SIZE_DEFAULT;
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
                this.putAcc(accId, this.clampPos({ x: h.x - a.anchor[0], y: h.y - a.anchor[1] }));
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
            if (String(k) !== String(exceptId) && this.rawAccs(eqs[k]).some(x => x.id === accId)) return this.charById(isNaN(+k) ? k : +k) || { name: '' };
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
window.addEventListener('load', () => { try { Dressing.watchMawFx(); } catch (e) { /* 光らなくても遊べる */ } setTimeout(() => { try { Dressing.prewarm(); } catch (e) { /* 無くても遊べる */ } }, 1200); });
