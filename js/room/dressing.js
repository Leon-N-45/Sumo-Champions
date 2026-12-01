/**
 * dressing.js
 * 身支度：既存の力士の見た目を変える。
 *   装飾   … 飾りを2つまでつけられる。カードの力士の上でドラッグして好きな所に置ける
 *   まわし … 色を選ぶ（場所は動かせない）。体の画像の紫のまわしを、選んだ色に塗り替える
 *   スキン … スプシ（Characters の「特殊スキンファイル」）に顔画像がある力士だけ、通常と特殊を選べる
 *
 *   ・選べるのは「持っている物」だけ。はじめは何も持っていない（まわしの紫だけ）。
 *     ガチャんこ・交換所（js/room/gachanko.js）や大会の報酬で、Dressing.grant('acc_crown') のように渡す。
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
             + '<path d="M33 67 L18 60 M67 67 L82 60" stroke="#e2e8f0" stroke-width="1.4"/>' },
        // --- ここから、ガチャんこで出る装飾（js/room/gachanko.js で格を決めている） ---
        { id: 'acc_bandage', name: '絆創膏', anchor: [70, 63],
          svg: '<g transform="rotate(-20 70 63)"><rect x="58" y="59" width="24" height="9" rx="4.5" fill="#f2c79b" stroke="#b98552" stroke-width="1"/>'
             + '<rect x="65" y="59.5" width="10" height="8" fill="#e8b585"/><circle cx="68" cy="62" r=".8" fill="#b98552"/><circle cx="72" cy="62" r=".8" fill="#b98552"/>'
             + '<circle cx="68" cy="65" r=".8" fill="#b98552"/><circle cx="72" cy="65" r=".8" fill="#b98552"/></g>' },
        { id: 'acc_blush', name: 'ほっぺ', anchor: [50, 65],
          svg: '<ellipse cx="31" cy="65" rx="8" ry="4.6" fill="#ff6b8a" opacity=".55"/><ellipse cx="69" cy="65" rx="8" ry="4.6" fill="#ff6b8a" opacity=".55"/>'
             + '<path d="M27 64 l3 2 M32 63 l3 2 M65 64 l3 2 M70 63 l3 2" stroke="#e63e64" stroke-width="1" opacity=".7"/>' },
        { id: 'acc_sweat', name: '汗', anchor: [82, 36],
          svg: '<path d="M82 24 C79 31 76 35 76 39 A6 6 0 0 0 88 39 C88 35 85 31 82 24 Z" fill="#7cc8ff" stroke="#2a7fc4" stroke-width="1.2"/>'
             + '<ellipse cx="79.8" cy="38" rx="1.6" ry="2.6" fill="#fff" opacity=".8"/>' },
        { id: 'acc_anger', name: '怒りマーク', anchor: [78, 22],
          svg: '<g stroke="#e11d2a" stroke-width="3.4" stroke-linecap="round" fill="none"><path d="M70 16 Q74 20 74 24"/><path d="M86 16 Q82 20 82 24"/>'
             + '<path d="M70 30 Q74 26 74 22"/><path d="M86 30 Q82 26 82 22"/></g>' },
        { id: 'acc_round_glasses', name: '丸眼鏡', anchor: [50, 52],
          svg: '<circle cx="38" cy="52" r="9" fill="#fff" fill-opacity=".18" stroke="#3a2a1a" stroke-width="2"/><circle cx="62" cy="52" r="9" fill="#fff" fill-opacity=".18" stroke="#3a2a1a" stroke-width="2"/>'
             + '<path d="M47 51 Q50 48.5 53 51 M29 50 L17 47 M71 50 L83 47" stroke="#3a2a1a" stroke-width="1.8" fill="none"/>'
             + '<path d="M33 48 l3 -2 M57 48 l3 -2" stroke="#fff" stroke-width="1.6" opacity=".8"/>' },
        { id: 'acc_leaf', name: 'はっぱ', anchor: [50, 9],
          svg: '<path d="M50 18 C40 12 38 2 46 -4 C50 0 58 4 56 12 C55 16 52 18 50 18 Z" fill="#4caf50" stroke="#2e7d32" stroke-width="1.4"/>'
             + '<path d="M50 18 C49 10 48 4 46 -3" stroke="#2e7d32" stroke-width="1.2" fill="none"/><path d="M50 18 L52 23" stroke="#6d4c2a" stroke-width="2" stroke-linecap="round"/>' },
        { id: 'acc_tenugui', name: '手ぬぐい', anchor: [50, 12],
          svg: '<path d="M30 18 Q32 6 50 5 Q68 6 70 18 L66 20 Q50 14 34 20 Z" fill="#2f5fb3" stroke="#1d3d7a" stroke-width="1.2"/>'
             + '<g fill="#fff"><circle cx="40" cy="12" r="1.6"/><circle cx="50" cy="9.5" r="1.6"/><circle cx="60" cy="12" r="1.6"/><circle cx="45" cy="16" r="1.3"/><circle cx="55" cy="16" r="1.3"/></g>'
             + '<path d="M68 15 L78 20 L72 24 Z" fill="#2f5fb3" stroke="#1d3d7a" stroke-width="1"/>' },
        { id: 'acc_nose_glasses', name: '鼻メガネ', anchor: [50, 57],
          svg: '<circle cx="39" cy="51" r="7.5" fill="none" stroke="#111" stroke-width="2.4"/><circle cx="61" cy="51" r="7.5" fill="none" stroke="#111" stroke-width="2.4"/>'
             + '<path d="M46.5 50 Q50 47 53.5 50" stroke="#111" stroke-width="2.2" fill="none"/>'
             + '<path d="M50 52 C45 56 45 63 50 64 C55 63 55 56 50 52 Z" fill="#f4a988" stroke="#a65c3a" stroke-width="1.2"/>'
             + '<path d="M50 65 C44 62 36 64 33 70 C39 68 45 69 50 67 C55 69 61 68 67 70 C64 64 56 62 50 65 Z" fill="#2b1a10"/>'
             + '<path d="M31.5 46 Q39 40 46.5 46 M53.5 46 Q61 40 68.5 46" stroke="#2b1a10" stroke-width="3" fill="none" stroke-linecap="round"/>' },
        { id: 'acc_cat_ears', name: '猫耳', anchor: [50, 10],
          svg: '<path d="M22 22 L28 -2 L44 14 Z" fill="#3a3a3a" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/><path d="M27 18 L30 4 L39 13 Z" fill="#ff9fb6"/>'
             + '<path d="M78 22 L72 -2 L56 14 Z" fill="#3a3a3a" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/><path d="M73 18 L70 4 L61 13 Z" fill="#ff9fb6"/>' },
        { id: 'acc_bunny_ears', name: 'うさ耳', anchor: [50, 0],
          svg: '<g stroke="#999" stroke-width="1.4"><ellipse cx="38" cy="-6" rx="7" ry="22" transform="rotate(-12 38 -6)" fill="#fff"/><ellipse cx="62" cy="-6" rx="7" ry="22" transform="rotate(12 62 -6)" fill="#fff"/></g>'
             + '<ellipse cx="38" cy="-4" rx="3.4" ry="15" transform="rotate(-12 38 -4)" fill="#ffb6c8"/><ellipse cx="62" cy="-4" rx="3.4" ry="15" transform="rotate(12 62 -4)" fill="#ffb6c8"/>'
             + '<rect x="30" y="13" width="40" height="5" rx="2.5" fill="#f9a8d4" stroke="#db2777" stroke-width="1"/>' },
        { id: 'acc_star', name: '星', anchor: [69, 63],
          svg: '<path d="M69 54 L71.6 60.4 L78.5 60.9 L73.2 65.3 L74.9 72 L69 68.3 L63.1 72 L64.8 65.3 L59.5 60.9 L66.4 60.4 Z" fill="#ffd400" stroke="#c48a00" stroke-width="1.2" stroke-linejoin="round"/>'
             + '<path d="M67 60 l2 -2" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/>' },
        { id: 'acc_monocle', name: '片眼鏡', anchor: [62, 52],
          svg: '<circle cx="62" cy="52" r="9" fill="#cfe8ff" fill-opacity=".28" stroke="#c9a227" stroke-width="2.6"/>'
             + '<path d="M56 47 l4 -3" stroke="#fff" stroke-width="1.8" opacity=".8"/><path d="M70 58 Q78 70 72 86" stroke="#c9a227" stroke-width="1.2" fill="none"/>' },
        { id: 'acc_kumadori', name: '隈取', anchor: [50, 55],
          svg: '<g fill="none" stroke="#d4142a" stroke-width="3" stroke-linecap="round">'
             + '<path d="M27 47 Q33 40 44 45"/><path d="M73 47 Q67 40 56 45"/><path d="M30 55 Q36 60 42 56"/><path d="M70 55 Q64 60 58 56"/>'
             + '<path d="M36 70 Q31 74 26 70"/><path d="M64 70 Q69 74 74 70"/></g><path d="M44 36 L50 28 L56 36" fill="none" stroke="#d4142a" stroke-width="2.6"/>' },
        { id: 'acc_sushi', name: '寿司', anchor: [50, 6],
          svg: '<ellipse cx="50" cy="12" rx="16" ry="6" fill="#fffdf6" stroke="#cfc6b0" stroke-width="1.2"/>'
             + '<path d="M33 9 Q50 -2 67 9 Q50 6 33 9 Z" fill="#e8455a" stroke="#a52033" stroke-width="1.2"/>'
             + '<path d="M40 5 Q44 3 46 6 M52 4 Q56 2 58 5" stroke="#ff8a98" stroke-width="1.2" fill="none"/>' },
        { id: 'acc_oni_horns', name: '鬼の角', anchor: [50, 4],
          svg: '<path d="M32 16 C30 6 32 -4 38 -10 C38 -2 40 8 42 14 Z" fill="#f1e3c0" stroke="#7a5a2a" stroke-width="1.6" stroke-linejoin="round"/>'
             + '<path d="M68 16 C70 6 68 -4 62 -10 C62 -2 60 8 58 14 Z" fill="#f1e3c0" stroke="#7a5a2a" stroke-width="1.6" stroke-linejoin="round"/>'
             + '<path d="M33 10 L40 9 M34 4 L39 3.5 M67 10 L60 9 M66 4 L61 3.5" stroke="#c9a56a" stroke-width="1.2"/>' },
        { id: 'acc_fox_mask', name: '狐面', anchor: [80, 30],
          svg: '<g transform="rotate(18 80 30)"><path d="M66 22 L64 8 L74 16 L86 16 L96 8 L94 22 Q96 38 80 44 Q64 38 66 22 Z" fill="#fff" stroke="#888" stroke-width="1.2" stroke-linejoin="round"/>'
             + '<path d="M66 12 L68 20 M94 12 L92 20" stroke="#e11d2a" stroke-width="2"/><path d="M70 26 Q74 23 77 27 M90 26 Q86 23 83 27" stroke="#e11d2a" stroke-width="2.2" fill="none" stroke-linecap="round"/>'
             + '<circle cx="80" cy="38" r="1.6" fill="#111"/><path d="M78 20 Q80 17 82 20" stroke="#e11d2a" stroke-width="1.6" fill="none"/></g>' },
        { id: 'acc_silk_hat', name: 'シルクハット', anchor: [50, 0],
          svg: '<ellipse cx="50" cy="15" rx="26" ry="5" fill="#1b1b1b" stroke="#000" stroke-width="1"/>'
             + '<path d="M35 14 L37 -16 Q50 -19 63 -16 L65 14 Z" fill="#232323" stroke="#000" stroke-width="1.2"/>'
             + '<rect x="36" y="5" width="28" height="6" fill="#b3122b"/><path d="M40 -12 L41 8" stroke="#555" stroke-width="2" opacity=".7"/>' },
        { id: 'acc_heart_eyes', name: 'ハートの目', anchor: [50, 52],
          svg: '<path d="M38 59 C28 52 28 44 34 43 C37 43 38 45 38 47 C38 45 39 43 42 43 C48 44 48 52 38 59 Z" fill="#ff2d6f" stroke="#b5003a" stroke-width="1.2"/>'
             + '<path d="M62 59 C52 52 52 44 58 43 C61 43 62 45 62 47 C62 45 63 43 66 43 C72 44 72 52 62 59 Z" fill="#ff2d6f" stroke="#b5003a" stroke-width="1.2"/>'
             + '<circle cx="35" cy="47" r="1.6" fill="#fff"/><circle cx="59" cy="47" r="1.6" fill="#fff"/>' },
        { id: 'acc_lightning', name: '稲妻', anchor: [74, 6],
          svg: '<path d="M78 -14 L66 6 L74 6 L68 24 L86 0 L77 0 L84 -14 Z" fill="#ffe14a" stroke="#c78b00" stroke-width="1.6" stroke-linejoin="round"/>'
             + '<path d="M60 -6 L56 -2 M90 10 L95 8 M62 16 L57 19" stroke="#ffe14a" stroke-width="2" stroke-linecap="round"/>' },
        { id: 'acc_halo', name: '天使の輪', anchor: [50, -6],
          svg: '<ellipse cx="50" cy="-6" rx="20" ry="6" fill="none" stroke="#ffe680" stroke-width="5"/><ellipse cx="50" cy="-6" rx="20" ry="6" fill="none" stroke="#fff6c8" stroke-width="1.6"/>'
             + '<ellipse cx="50" cy="-6" rx="24" ry="9" fill="none" stroke="#fff3a0" stroke-width="1" opacity=".6"/>' },
        { id: 'acc_kabuto', name: '兜の前立て', anchor: [50, 2],
          svg: '<path d="M14 -4 Q20 22 50 22 Q80 22 86 -4 Q76 14 50 14 Q24 14 14 -4 Z" fill="#f3c11b" stroke="#8a6200" stroke-width="1.6" stroke-linejoin="round"/>'
             + '<path d="M22 4 Q36 15 50 15 Q64 15 78 4" stroke="#fff3b0" stroke-width="1.6" fill="none"/><circle cx="50" cy="20" r="4" fill="#c0392b" stroke="#7a1f14" stroke-width="1.2"/>' },
        { id: 'acc_rainbow', name: '虹', anchor: [50, 4],
          svg: '<g fill="none" stroke-width="3.4" stroke-linecap="round"><path d="M18 18 A32 32 0 0 1 82 18" stroke="#ff3b3b"/><path d="M21.5 18 A28.5 28.5 0 0 1 78.5 18" stroke="#ff9b2f"/>'
             + '<path d="M25 18 A25 25 0 0 1 75 18" stroke="#ffe23b"/><path d="M28.5 18 A21.5 21.5 0 0 1 71.5 18" stroke="#3bd45a"/><path d="M32 18 A18 18 0 0 1 68 18" stroke="#3b8bff"/>'
             + '<path d="M35.5 18 A14.5 14.5 0 0 1 64.5 18" stroke="#8a4bff"/></g><g fill="#fff"><ellipse cx="18" cy="19" rx="7" ry="4"/><ellipse cx="82" cy="19" rx="7" ry="4"/></g>' }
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
        if (!e.accs && !e.maw && !e.skin) delete this.state().equip[key];
        else this.state().equip[key] = e;
        this.save();
    },

    /** 画面に出す時の身支度。遠隔では相手の側の力士にはつけない（side: 'p1' | 'p2'） */
    equipFor(charId, side) {
        const none = { accs: [], maw: null, skin: false };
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
        return { accs: e.accs, maw: e.maw, skin: e.skin };
    },

    /** 相手から届いた身支度を、確かめてから覚える（知らない装飾・まわしは付けない） */
    setRemoteEquip(charId, e) {
        if (charId === null || charId === undefined) return;
        if (!e || typeof e !== 'object') { this.remoteEquip.delete(charId); return; }
        this.remoteEquip.set(charId, {
            accs: this.rawAccs(e),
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
        if (body) body.src = this.bodySrc(bodyImageFile('dress', false, d), d.id);
        this.markSel();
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
            const item = { id, pos: at || { x: 0, y: 0 }, size: 1, rot: 0 };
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

    SIZE_STEP: 0.1, SIZE_MIN: 0.5, SIZE_MAX: 2.0,

    /** 選んでいる装飾の大きさを1段変える */
    resizeAcc(dir) {
        const eq = this.equipOf(this.current);
        const x = eq.accs[this.selIndex(eq)];
        if (!x) return;
        const size = Math.round(Math.max(this.SIZE_MIN, Math.min(this.SIZE_MAX, (x.size || 1) + dir * this.SIZE_STEP)) * 100) / 100;
        this.patchSel({ size });
        this.afterChange();
    },

    /** 選んでいる装飾を10度ずつ回す（dir：-1 左回り／1 右回り）。-180〜180 度におさめる */
    ROT_STEP: 10,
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
window.addEventListener('load', () => setTimeout(() => { try { Dressing.prewarm(); } catch (e) { /* 無くても遊べる */ } }, 1200));
