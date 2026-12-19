/**
 * face_parts.js
 * 入門（キャラクリエイト）の「パーツで作る」。輪郭・髪・眉・目・鼻・口などを選んで顔を組み立てる。
 *
 * 絵柄は、いまの力士たちの顔画像（assets/img/faces/onosato.png など）に合わせている。
 *   - 輪郭線：細め（元の絵で4〜5px ＝ この320pxの絵で約3.5px）の濃い線
 *   - 色：元の絵から拾った色（肌 #fbc5a6・#fdac75・#e6a273、髪 #31322b に明るい筋 #4a4944、
 *         唇 #d49581、眉の下の影 #d2a081）
 *   - 髪：黒に近い灰色に細い筋がたくさん。こめかみの横が張り出し、上に丸いまげ。生え際は中央が少し下がる
 *   - 顔：縦長の大きな卵形。目は小さめの切れ長で茶色い瞳。鼻は小鼻と穴の線だけ。唇は線で囲まず色の濃淡
 *   - 影：眉の下・ほお・あごにやわらかい影
 *
 * 顔は「レシピ」（どのパーツを・何色で・どこに）として持ち、render でキャンバスに描く。
 * 出来上がるのは「自分で描く」と同じ顔の画像なので、カード・戦闘・遠征はそのまま使える。
 * renderPart は1つのパーツだけを描く（パーツを選ぶボタンの見本に使う）。
 *
 * 座標は 320×320 のキャンバス（円の中が顔になる）を基準にしている。顔の中心の横位置は 160。
 */
const FaceParts = {
    SIZE: 320,
    LINE: '#1f1a17',
    LW: 3.5,
    FACE_LW: 3.4,     // 顔の輪郭の線（体の絵の線の太さに合わせる。design/parts/make_face.js の LT と同じ）

    // 顔の各部の基準の位置（スライダーでここから動かす）
    // （いまの力士の絵を測った割合：生え際33%・眉48%・目55%・鼻の下65%・口77%・あご95%）
    POS: { hairline: 106, brow: 154, eye: 177, nose: 210, mouth: 248 },

    CATS: [
        { id: 'face', label: '輪郭' },
        { id: 'hair', label: '髪' },
        { id: 'brow', label: '眉' },
        { id: 'eye', label: '目' },
        { id: 'nose', label: '鼻' },
        { id: 'mouth', label: '口' },
        { id: 'cheek', label: 'ほお' }
        // 「装飾」（中身の名前は beard）はやめた。飾りは身支度でつける（js/room/dressing.js）
    ],

    // 各パーツ10種類（[記号, 名前]。名前は画面には出さず、説明用）
    TYPES: {
        // 輪郭は絵（js/room/face_data.js）。幅の違いだけのものはスライダーで作れるので種類にしない
        face: [['egg', 'たまご'], ['round', '丸'], ['square', '四角'], ['pear', '下ぶくれ'], ['chubby', '二重あご'],
            ['slim', 'ほっそり'], ['base', '骨太']],
        // 髪：坊主と「なし」のほかは絵（js/room/hair_data.js）
        hair: [['oicho', '大銀杏'], ['chonmage', 'ちょんまげ'], ['sakayaki', '月代'], ['allback', 'オールバック'], ['short', '短髪'],
            ['maegami', '前髪'], ['shichisan', '七三'], ['center', 'まん中分け'], ['pompadour', 'リーゼント'], ['zanbara', 'ざんばら'],
            ['afro', 'もじゃ'], ['curly', 'くせ毛'], ['nihongami', '日本髪'], ['odango', 'おだんご'], ['shaggy', 'シャギー'],
            ['long', '長髪'], ['ponytail', 'ポニーテール'], ['longcurly', '長いくせ毛'], ['bozu', '坊主'], ['none', 'なし']],
        // 眉は絵（js/room/brow_data.js）。少しの傾きは角度のスライダーで変えられる
        brow: [['thick', '太い'], ['agari', 'つり上がり'], ['thin', '細い'], ['arch', '弓なり'], ['peak', '山形'],
            ['komari', '困り'], ['fude', '筆'], ['short', '短い'], ['bushy', 'げじげじ'], ['unibrow', 'つながり'],
            ['maro', 'まろ'], ['ikari', '怒り']],
        // 目は絵（js/room/eye_data.js）。大きさはスライダーで変えられるので、形で分ける
        eye: [['normal', '切れ長'], ['futae', '二重'], ['round', 'どんぐり'], ['big', 'ぱっちり'], ['narrow', '細目'],
            ['tsuri', 'つり目'], ['tare', 'たれ目'], ['sanpaku', 'にらみ'], ['sleepy', '半目'], ['warai', '笑い目'],
            ['smile', 'にっこり'], ['closed', '閉じ'], ['odoroki', 'おどろき'], ['itai', 'ぎゅっ'], ['wink', 'ウインク'],
            ['uwame', '上目'], ['shiwa', '目尻のしわ'], ['bassari', 'ばっさり'], ['uruuru', 'うるうる'], ['kesho', '化粧']],
        // 鼻は絵（js/room/nose_data.js）
        nose: [['standard', 'ふつう'], ['big', 'どっしり'], ['round', 'だんご'], ['hook', 'わし鼻'], ['hirata', '平たい'],
            ['up', '上向き'], ['nagai', '細長い'], ['el', 'L字'], ['ku', 'くの字'], ['tiny', '小さい']],
        // 口は絵（js/room/mouth_data.js）。後ろの3つは唇のない線だけの口
        mouth: [['neutral', 'ふつう'], ['smile', 'ほほえみ'], ['teeth', '歯'], ['warai', '大笑い'], ['frown', 'への字'],
            ['smirk', 'にやり'], ['thick', '厚い唇'], ['kuishibari', '食いしばり'], ['open', 'お'], ['pout', 'とがり'],
            ['tongue', 'べー'], ['ichi', '線・まっすぐ'], ['nikkori', '線・にっこり'], ['heno', '線・への字']],
        cheek: [['none', 'なし'], ['blush', 'うすピンク'], ['red', '赤'], ['lines', '笑いじわ'], ['puffy', 'ふっくら'], ['dimple', 'えくぼ'], ['freckles', 'そばかす'], ['mole', 'ほくろ'], ['scar', '傷'], ['sweat', '汗']],
        beard: [['none', 'なし'], ['stubble', '無精ひげ'], ['shadow', 'ひげ剃りあと'], ['glasses', '眼鏡'], ['sunglasses', 'サングラス'], ['hachimaki', 'はちまき'], ['bandage', 'ばんそうこう'], ['kumadori', '隈取'], ['eyepatch', '眼帯'], ['mask', 'マスク']]
    },

    // パーツごとに選べる色（1つ目が初期の色。肌と髪は元の絵から拾った色を先頭に置く）
    COLORS: {
        face: ['#f6d4c4', '#f2c9b8', '#fbc5a6', '#fdac75', '#e6a273', '#d99a6c', '#b87a52', '#8a5a3a'],   // 左が一番明るく、右へいくほど暗く
        hair: ['#31322b', '#232323', '#474745', '#3d2b20', '#6a4a32', '#9e9e9e', '#e2e2e2', '#7a2a24'],
        brow: ['#2e2a26', '#232323', '#4a3a2e', '#7a6a5a', '#d8d8d8'],
        eye: ['#6b4430', '#4a2e1e', '#2a1a12', '#4f7fa8', '#4f7f4f', '#7a4f9a'],
        // 唇の色（1つ目はいまの力士の絵の色）
        mouth: ['#c98375', '#d99a8c', '#e07a7a', '#c45a6a', '#e3a3a8', '#b0605a', '#a87060', '#8a4a40']
    },

    // スライダー：[項目, 名前, 最小, 最大, 刻み]
    SLIDERS: {
        face: [['w', '横幅', 0.88, 1.12, 0.01], ['h', '縦幅', 0.88, 1.12, 0.01]],
        brow: [['y', '高さ', -12, 12, 1], ['angle', '角度', -18, 18, 1]],
        eye: [['y', '高さ', -12, 12, 1], ['gap', '間隔', -12, 12, 1], ['size', '大きさ', 0.8, 1.3, 0.05]],
        nose: [['y', '高さ', -12, 12, 1], ['size', '大きさ', 0.8, 1.35, 0.05]],
        mouth: [['y', '高さ', -12, 12, 1], ['size', '大きさ', 0.8, 1.35, 0.05]]
    },

    defaultRecipe() {
        return {
            face: { type: 'egg', color: '#fbc5a6', w: 1, h: 1 },
            hair: { type: 'chonmage', color: '#31322b' },
            brow: { type: 'thick', color: '#2e2a26', y: 0, angle: 0 },
            eye: { type: 'normal', color: '#6b4430', y: 0, gap: 0, size: 1 },
            nose: { type: 'standard', y: 0, size: 1 },
            mouth: { type: 'neutral', color: '#c98375', y: 0, size: 1 },
            cheek: { type: 'none' },
            beard: { type: 'none' }
        };
    },

    /** おまかせ：パーツをランダムに組み合わせる（力士らしい顔になりやすいよう、髪と色は控えめに選ぶ） */
    randomRecipe() {
        const pick = a => a[Math.floor(Math.random() * a.length)];
        const typeOf = cat => pick(this.TYPES[cat])[0];
        const between = (a, b) => a + Math.random() * (b - a);
        const hairColor = pick(this.COLORS.hair.slice(0, 3));
        return {
            face: { type: typeOf('face'), color: pick(this.COLORS.face.slice(0, 6)), w: +between(0.94, 1.08).toFixed(2), h: +between(0.96, 1.05).toFixed(2) },
            hair: { type: pick(['chonmage', 'chonmage', 'chonmage', 'chonmage', 'oicho', 'oicho', 'bozu', 'short', 'zanbara', 'shichisan', 'allback', 'maegami']), color: hairColor },
            brow: { type: pick(['thick', 'thick', 'thick', 'thin', 'arch', 'peak', 'fude', 'short', 'bushy', 'agari']), color: '#2e2a26', y: Math.round(between(-3, 3)), angle: Math.round(between(-8, 8)) },
            eye: { type: pick(['normal', 'normal', 'normal', 'round', 'big', 'narrow', 'tsuri', 'tare', 'sanpaku', 'sleepy', 'futae', 'futae', 'smile', 'closed']), color: pick(this.COLORS.eye.slice(0, 3)), y: Math.round(between(-3, 3)), gap: Math.round(between(-3, 3)), size: +between(0.95, 1.1).toFixed(2) },
            nose: { type: pick(['standard', 'standard', 'standard', 'big', 'big', 'round', 'hook', 'hirata', 'up', 'nagai', 'el', 'ku', 'tiny']), y: Math.round(between(-3, 3)), size: +between(0.95, 1.12).toFixed(2) },
            mouth: { type: pick(['neutral', 'neutral', 'neutral', 'smile', 'teeth', 'frown', 'thick', 'smirk', 'pout', 'ichi', 'heno', 'kuishibari']), color: pick(this.COLORS.mouth.slice(0, 3)), y: Math.round(between(-3, 3)), size: +between(0.95, 1.1).toFixed(2) },
            cheek: { type: pick(['none', 'none', 'none', 'blush', 'blush', 'lines', 'puffy', 'dimple', 'mole']) },
            beard: { type: 'none' }   // 装飾はやめたので、おまかせでも付けない
        };
    },

    // 前にあった種類 → 今のいちばん近い種類
    OLD_TYPES: { face: { onigiri: 'pear', long: 'egg', wide: 'round' }, brow: { straight: 'thick' }, nose: { shadow: 'el', dot: 'tiny' }, mouth: { small: 'neutral' } },

    /** 保存されていたレシピの欠けた所を初期値で補う（パーツの種類が変わっても古いデータを開けるように） */
    normalize(r) {
        const d = this.defaultRecipe();
        const out = {};
        for (const k of Object.keys(d)) {
            out[k] = { ...d[k], ...((r && r[k]) || {}) };
            const old = this.OLD_TYPES[k];
            if (old && old[out[k].type]) out[k].type = old[out[k].type];
            if (!this.TYPES[k].some(([id]) => id === out[k].type)) out[k].type = d[k].type;
        }
        // 装飾（beard）はやめたので、前に付けていても外す（飾りは身支度でつける）
        out.beard = { ...out.beard, type: 'none' };
        return out;
    },

    // ---------------------------------------------------------------
    // 描く
    // ---------------------------------------------------------------
    begin(ctx, size) {
        ctx.save();
        ctx.clearRect(0, 0, size, size);
        // 絵の点の細かさ（入門の顔は 320 の座標を 640 の点で描く）。ぼかしの幅はこれに合わせる
        this._px = ctx.canvas && size ? Math.max(1, ctx.canvas.width / size) : 1;
        ctx.scale(size / this.SIZE, size / this.SIZE);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.imageSmoothingQuality = 'high';
    },

    FIT: 0.8,        // 顔の大きさ（普通の力士の顔と同じくらいになる値。大きいと、いなしで上げた腕に顔がかぶさる）
    BASE_Y: 304,     // 大きさを変えた後の、あご先の高さ（下に残すすき間は、肩に落ちる長い髪の分）
    /** 顔の倍率。横に大きな髪は、キャンバスからはみ出さない所まで少しだけ小さくする */
    fitScale(r) {
        const e = this.HAIR_IMG(r) ? this.hairExtent(r.hair.type) : 0;
        return Math.min(this.FIT, e ? 158 / (e * this.faceGeom(r.face).hairW / 103) : 1);
    },

    /** 髪の絵が真ん中から左右にどれだけ広がっているか（種類ごとに1回だけ測る） */
    hairExtent(type) {
        this._hairExt = this._hairExt || {};
        if (this._hairExt[type]) return this._hairExt[type];
        const d = this.hairImage(type, '#111111');
        if (!d) return 0;
        const c = document.createElement('canvas'); c.width = c.height = 180;
        const g = c.getContext('2d'); g.drawImage(d, 0, 0, 180, 180);
        const p = g.getImageData(0, 0, 180, 180).data;
        let m = 0;
        for (let y = 0; y < 180; y++) for (let x = 0; x < 180; x++) if (p[(y * 180 + x) * 4 + 3] > 60) m = Math.max(m, Math.abs(x + 0.5 - 90) * 2);
        return (this._hairExt[type] = m);
    },


    render(ctx, recipe, size = this.SIZE) {
        const r = this.normalize(recipe);
        if (this.HAIR_IMG(r)) r.face.full = true;          // 髪の絵の生え際とのすき間が出ないように、額の横までいっぱいの肌
        this.begin(ctx, size);
        const k = this.fitScale(r);
        ctx.translate(160, this.BASE_Y); ctx.scale(k, k); ctx.translate(-160, -312);   // 312：あご先

        // 縦幅（face.h）：輪郭・髪・影はあご先を中心に縦に伸び縮みさせる。目・眉・鼻・口などは形を変えず、位置だけ同じ割合で動かす
        const h = r.face.h || 1;
        const tall = fn => { ctx.save(); ctx.translate(0, 312); ctx.scale(1, h); ctx.translate(0, -312); fn(); ctx.restore(); };
        const at = (y, fn) => { ctx.save(); ctx.translate(0, (312 - y) * (1 - h)); fn(); ctx.restore(); };
        const P = this.POS;
        tall(() => { this.drawHairBack(ctx, r); this.drawFace(ctx, r); this.drawFaceShading(ctx, r); });
        at(P.nose, () => this.drawCheeks(ctx, r));
        at(P.mouth, () => this.drawBeardArea(ctx, r));
        tall(() => this.drawHair(ctx, r));
        at(P.brow, () => this.drawSweat(ctx, r));
        at(P.eye, () => this.drawEyes(ctx, r));
        at(P.brow, () => this.drawBrows(ctx, r));
        at(P.nose, () => this.drawNose(ctx, r));
        at(P.mouth, () => this.drawMouth(ctx, r));
        at(P.eye, () => this.drawAccessory(ctx, r));
        ctx.restore();
    },

    /** 1つのパーツだけを描く（選ぶボタンの見本用）。「なし」は斜線の入った丸 */
    renderPart(ctx, recipe, cat, size = this.SIZE) {
        const r = this.normalize(recipe);
        this.begin(ctx, size);
        const type = r[cat].type;
        if (type === 'none') { this.drawNoneMark(ctx, cat); ctx.restore(); return; }
        const skin = () => { ctx.fillStyle = r.face.color; ctx.fillRect(0, 0, this.SIZE, this.SIZE); };   // 見本の肌は枠いっぱい
        switch (cat) {
            case 'face': this.drawFace(ctx, r); break;
            case 'hair': this.drawHairBack(ctx, r); this.drawHair(ctx, r, true); break;
            case 'brow': skin(); this.drawBrows(ctx, r); break;
            case 'eye': skin(); this.drawEyes(ctx, r); break;
            case 'nose': skin(); this.drawNose(ctx, r); break;
            case 'mouth': skin(); this.drawMouth(ctx, r); break;
            case 'cheek': skin(); this.drawCheeks(ctx, r); this.drawSweat(ctx, r); break;
            case 'beard': skin(); this.drawBeardArea(ctx, r); this.drawAccessory(ctx, r); break;
        }
        ctx.restore();
    },

    /** パーツの見本で大きく見せる範囲（分類ごと）：[左, 上, 幅, 高さ] */
    PART_AREA: {
        face: [12, 56, 296, 272], hair: [0, 0, 320, 320],
        brow: [75, 124, 170, 54], eye: [90, 150, 140, 54],
        nose: [105, 140, 110, 100], mouth: [106, 220, 108, 62],
        cheek: [24, 118, 272, 182], beard: [16, 70, 288, 250]
    },

    drawNoneMark(ctx, cat) {
        const a = this.PART_AREA[cat];
        const cx = a[0] + a[2] / 2, cy = a[1] + a[3] / 2, rad = Math.min(a[2], a[3]) * 0.3;
        ctx.strokeStyle = '#b9ab88'; ctx.lineWidth = Math.max(3, rad * 0.14);
        ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(cx - rad * 0.7, cy + rad * 0.7); ctx.lineTo(cx + rad * 0.7, cy - rad * 0.7); ctx.stroke();
    },

    // --- 輪郭 -------------------------------------------------------
    FACE_TOP: 74, FACE_CHIN: 312,   // 頭のてっぺんとあご先の y（どの輪郭も同じ。絵を作る時にそろえてある）
    EGG_HW: null,                   // 絵を読む前に使う、たまご形のおおよその幅

    /**
     * 輪郭の寸法：hw は横幅の半分を、頭のてっぺん top からあご先 chinY まで 2 ごとに並べたもの（耳は入らない）。
     * cheekW は耳の高さの幅、topW は額の幅、jawW はあごの幅。
     * f.full（髪の絵がある時）は、額が細い輪郭でも生え際との間があかないように、額の横をたまご形の幅まで広げる
     */
    faceGeom(f) {
        const w = f.w || 1, imgs = this.faceImgs;
        if (!this.EGG_HW) this.EGG_HW = Array.from({ length: 120 }, (_, i) => 103 * Math.sqrt(1 - Math.pow((i - 60) / 60, 2)));
        const egg = imgs ? imgs.egg.hw : this.EGG_HW, src = (imgs && imgs[f.type]) ? imgs[f.type].hw : egg;
        const at = (a, y) => a[Math.round((y - this.FACE_TOP) / 2)];
        const hairW = Math.max(at(src, 154), at(src, 200));
        const stretch = src.map((v, i) => {
            const y = this.FACE_TOP + i * 2;
            if (!f.full || !v || y > 214) return 1;
            const k = Math.max(1, egg[i] * hairW / 103 / v);
            return y <= 180 ? k : 1 + (k - 1) * (214 - y) / 34;
        });
        const hw = src.map((v, i) => v * stretch[i] * w);
        return { top: this.FACE_TOP, chinY: this.FACE_CHIN, hw, stretch, hairW: hairW * w,
            topW: at(hw, 134), cheekW: at(hw, 200), cheekY: 210, jawW: at(hw, 282), jawY: 282 };
    },

    facePath(ctx, f) {
        const g = this.faceGeom(f), n = g.hw.length;
        ctx.beginPath();
        ctx.moveTo(160, g.top);
        for (let i = 1; i < n; i++) ctx.lineTo(160 + g.hw[i], g.top + i * 2);
        for (let i = n - 2; i > 0; i--) ctx.lineTo(160 - g.hw[i], g.top + i * 2);
        ctx.closePath();
    },

    halfWidth(f) { return this.faceGeom(f).cheekW; },

    /** 選んだ肌の色の、顔の土台の絵（耳と影つき。線は黒いまま） */
    faceImage(f) {
        const d = this.faceImgs && this.faceImgs[f.type];
        if (!d) return null;
        const key = f.type + f.color + (f.full ? 'F' : '');
        if (this.faceCache[key]) return this.faceCache[key];
        const cv = document.createElement('canvas');
        cv.width = d.im.width; cv.height = d.im.height;
        const c = cv.getContext('2d');
        // 額の横を広げる所は、1行ずつ横に伸ばして写す
        const st = this.faceGeom({ ...f, w: 1 }).stretch, W = cv.width;
        for (let y = 0; y < cv.height; y++) {
            const i = (y / 2 - 20 - this.FACE_TOP) / 2, i0 = Math.floor(i), v = j => st[Math.max(0, Math.min(st.length - 1, j))];
            const k = v(i0) + (v(i0 + 1) - v(i0)) * (i - i0);
            c.drawImage(d.im, 0, y, W, 1, W / 2 - W * k / 2, y, W * k, 1);
        }
        const g = c.getImageData(0, 0, W, cv.height), p = g.data;
        const n = parseInt(f.color.slice(1), 16), to = [n >> 16, (n >> 8) & 255, n & 255], BASE = [252, 199, 169];   // BASE：元の絵の肌の色
        const table = to.map((t, z) => Array.from({ length: 256 }, (_, l) => Math.min(255, t * l / BASE[z])));
        for (let i = 0; i < p.length; i += 4) if (p[i + 3]) for (let z = 0; z < 3; z++) p[i + z] = table[z][p[i + z]];
        c.putImageData(g, 0, 0);
        return (this.faceCache[key] = cv);
    },

    drawFace(ctx, r) {
        const im = this.faceImage(r.face), w = r.face.w || 1;
        if (im) ctx.drawImage(im, 160 - 180 * w, -20, 360 * w, 360);
    },

    /** やわらかい影：眉の下・目の周り（いまの力士の絵の、茶色がかった影） */
    drawFaceShading(ctx, r) {
        const skin = r.face.color;
        const shadow = this.mix(skin, '#9a6a4a', 0.32);
        ctx.save();
        this.facePath(ctx, r.face); ctx.clip();
        // 眉の下〜目頭の影（元の絵の #d2a081 のような色）
        const p = this.eyePos(r);
        [-1, 1].forEach(s => {
            const gr = ctx.createRadialGradient(160 + s * (p.dx + 6), p.y - 9, 2, 160 + s * (p.dx + 6), p.y - 9, 30);
            gr.addColorStop(0, this.withAlpha(shadow, 0.55)); gr.addColorStop(1, this.withAlpha(shadow, 0));
            ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(160 + s * (p.dx + 6), p.y - 9, 32, 15, 0, 0, Math.PI * 2); ctx.fill();
        });
        ctx.restore();
    },

    // --- 髪 -------------------------------------------------------
    HAIR_IMG(r) { return r.hair.type !== 'bozu' && r.hair.type !== 'none'; },
    hairImgs: null,     // 髪の絵（名前 → Image）
    eyeImgs: null,      // 目の絵（名前 → { im, iris }）
    faceImgs: null,     // 輪郭の絵（名前 → { im, hw }）
    faceCache: {},      // 肌に色を付けた輪郭
    mouthImgs: null,    // 口の絵（名前 → Image）
    mouthCache: {},     // 唇に色を付けた口（名前＋色 → canvas）
    noseImgs: null,     // 鼻の絵（名前 → Image）
    browImgs: null,     // 眉の絵（名前 → Image）
    browCache: {},      // 色を付けた眉（名前＋色 → canvas）
    eyeCache: {},       // 瞳に色を付けた目（名前＋色 → canvas）
    hairCache: {},      // 色を付けた髪（名前＋色 → canvas）

    /** 輪郭・髪・目・眉・鼻・口の絵を読む（入門を開いた時に 1 回だけ。場所は index.html の link[data-face-art]。?v= の印を付けるため） */
    loadArt() {
        if (this.artLoading) return this.artLoading;
        const image = async src => { const im = new Image(); im.src = src; await im.decode(); return im; };
        this.artLoading = Promise.all([...document.querySelectorAll('link[data-face-art]')].map(l => new Promise((ok, ng) => {
            const s = document.createElement('script');
            s.src = l.href; s.onload = ok; s.onerror = ng;
            document.head.appendChild(s);
        }))).then(async () => {
            const hair = {}, eye = {}, brow = {}, nose = {}, mouth = {}, face = {};
            await Promise.all([
                ...Object.entries(window.HAIR_DATA).map(async ([id, src]) => { hair[id] = await image(src); }),
                ...Object.entries(window.BROW_DATA).map(async ([id, src]) => { brow[id] = await image(src); }),
                ...Object.entries(window.NOSE_DATA).map(async ([id, src]) => { nose[id] = await image(src); }),
                ...Object.entries(window.MOUTH_DATA).map(async ([id, src]) => { mouth[id] = await image(src); }),
                ...Object.entries(window.FACE_DATA).map(async ([id, d]) => { face[id] = { im: await image(d.src), hw: d.hw }; }),
                ...Object.entries(window.EYE_DATA).map(async ([id, d]) => { eye[id] = { im: await image(d.src), iris: d.iris, cy: d.cy }; })
            ]);
            this.hairImgs = hair; this.eyeImgs = eye; this.browImgs = brow; this.noseImgs = nose; this.mouthImgs = mouth; this.faceImgs = face;
        }).catch(e => { this.artLoading = null; throw e; });
        return this.artLoading;
    },

    /** 選んだ色の髪の絵（白黒の絵の、線は黒いまま・地は選んだ色・つやは明るく） */
    /** 絵の下の端で切れている長い髪は、毛先を外側ほど短く丸くして、輪郭の線を付ける */
    roundHairEnds(c, W, H, p) {
        let n = 0;
        for (let i = (H - 3) * W * 4 + 3; i < (H - 2) * W * 4; i += 4) if (p[i] > 60) n++;
        if (n < W * 0.03) return;
        const u = W / 360;   // 絵は顔の座標で 360 の幅
        const curve = () => { c.moveTo(0, 296 * u); c.quadraticCurveTo(44 * u, 350 * u, 180 * u, 354 * u); c.quadraticCurveTo(W - 44 * u, 350 * u, W, 296 * u); };
        c.save();
        c.globalCompositeOperation = 'destination-in';
        c.beginPath(); curve(); c.lineTo(W, 0); c.lineTo(0, 0); c.closePath(); c.fill();
        c.globalCompositeOperation = 'source-atop';
        c.beginPath(); curve(); c.strokeStyle = this.LINE; c.lineWidth = 5 * u; c.stroke();
        c.restore();
    },

    hairImage(type, color) {
        const im = this.hairImgs && this.hairImgs[type];
        if (!im) return null;
        const key = type + color;
        if (this.hairCache[key]) return this.hairCache[key];
        const cv = document.createElement('canvas');
        cv.width = im.width; cv.height = im.height;
        const c = cv.getContext('2d');
        c.drawImage(im, 0, 0);
        const d = c.getImageData(0, 0, cv.width, cv.height), p = d.data;
        const n = parseInt(color.slice(1), 16), base = [n >> 16, (n >> 8) & 255, n & 255], BASE = 46;
        const table = base.map(b => Array.from({ length: 256 }, (_, l) =>
            l < BASE ? 14 + (b - 14) * Math.pow(l / BASE, 1.3) : b + (255 - b) * Math.min(1, (l - BASE) / 209) * 0.9));
        for (let i = 0; i < p.length; i += 4) {
            if (!p[i + 3]) continue;
            const l = p[i];
            p[i] = table[0][l]; p[i + 1] = table[1][l]; p[i + 2] = table[2][l];
        }
        c.putImageData(d, 0, 0);
        this.roundHairEnds(c, cv.width, cv.height, p);
        return (this.hairCache[key] = cv);
    },

    /** 髪の絵を置く（絵はたまご形の顔に合わせてあるので、輪郭の幅に合わせて横だけ伸び縮みさせる） */
    putHair(ctx, r) {
        const im = this.hairImage(r.hair.type, r.hair.color);
        if (!im) return;
        const k = this.faceGeom(r.face).hairW / 103;
        ctx.drawImage(im, 160 - 180 * k, -20, 360 * k, 360);
    },

    /** 顔の後ろに見える髪 */
    drawHairBack(ctx, r) { this.putHair(ctx, r); },

    /** 顔の手前の髪：耳の真ん中より上と、顔の輪郭の外側（耳にかかる髪） */
    drawHair(ctx, r, alone = false) {
        const t = r.hair.type, c = r.hair.color;
        if (t !== 'bozu' && t !== 'none') {
            if (alone) return;
            const ear = 204;
            // 顔の中に下りる髪は、耳から下で輪郭に向かって細くなるように（まっすぐ切れて見えないように）
            const g = this.faceGeom(r.face), e = g.cheekW + 2;
            ctx.save(); ctx.beginPath();
            ctx.moveTo(-40, -40); ctx.lineTo(360, -40); ctx.lineTo(360, ear);
            ctx.lineTo(160 + e, ear + 11); ctx.quadraticCurveTo(160 + e - 12, ear + 2, 160 + e - 46, ear - 14);
            ctx.lineTo(160 - e + 46, ear - 14); ctx.quadraticCurveTo(160 - e + 12, ear + 2, 160 - e, ear + 11);
            ctx.lineTo(-40, ear); ctx.closePath(); ctx.clip(); this.putHair(ctx, r); ctx.restore();
            ctx.save();
            ctx.beginPath(); ctx.rect(-40, ear, 400, 200); ctx.clip();
            ctx.save(); this.facePath(ctx, r.face); ctx.rect(-40, -40, 400, 400); ctx.clip('evenodd'); this.putHair(ctx, r); ctx.restore();
            this.facePath(ctx, r.face); ctx.strokeStyle = this.LINE; ctx.lineWidth = this.FACE_LW; ctx.stroke();
            ctx.restore();
        } else if (t === 'bozu') {
            // 坊主：頭の上をうすく塗り、細かい点
            ctx.save(); this.facePath(ctx, r.face); ctx.clip();
            ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(320, 0); ctx.lineTo(320, 150);
            ctx.quadraticCurveTo(160, this.POS.hairline - 6, 0, 150); ctx.closePath();
            ctx.fillStyle = this.withAlpha(c, alone ? 0.7 : 0.42); ctx.fill();
            ctx.restore();
        } else if (t === 'none' && !alone) {
            // つるつる頭の光り
            ctx.beginPath(); ctx.ellipse(126, 116, 26, 10, -0.4, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.fill();
        }
    },

    // --- 目・眉 ---------------------------------------------------
    eyePos(r) {
        const e = r.eye;
        return { y: this.POS.eye + (e.y || 0), dx: 44 + (e.gap || 0), k: (e.size || 1) * 1.3 };
    },

    /** 選んだ色の瞳の目の絵（瞳の丸の中の、茶色い所だけ色を替える） */
    eyeImage(type, color) {
        const d = this.eyeImgs && this.eyeImgs[type];
        if (!d) return null;
        const key = type + color;
        if (this.eyeCache[key]) return this.eyeCache[key];
        const cv = document.createElement('canvas');
        cv.width = d.im.width; cv.height = d.im.height;
        const c = cv.getContext('2d');
        c.drawImage(d.im, 0, 0);
        const n = parseInt(color.slice(1), 16), to = [n >> 16, (n >> 8) & 255, n & 255];
        d.iris.forEach(i => {
            if (!i) return;
            const [cx, cy, R] = i, x0 = cx - R, y0 = Math.max(0, cy - R), g = c.getImageData(x0, y0, R * 2, R * 2), p = g.data;
            for (let k = 0; k < p.length; k += 4) {
                const x = (k / 4) % (R * 2) - R, y = Math.floor(k / 4 / (R * 2)) + y0 - cy;
                if (x * x + y * y > R * R) continue;
                const l = (p[k] + p[k + 1] + p[k + 2]) / 3, w = Math.max(0, Math.min(1, (p[k] - p[k + 2] - 5) / 20));
                for (let z = 0; z < 3; z++) p[k + z] += (Math.min(255, to[z] * l / 62) - p[k + z]) * w;
            }
            c.putImageData(g, x0, y0);
        });
        return (this.eyeCache[key] = cv);
    },

    /** 目：両目の絵を左右に分けて置く（絵の中の目の真ん中は x=152・432、y=cy） */
    drawEyes(ctx, r) {
        const p = this.eyePos(r), im = this.eyeImage(r.eye.type, r.eye.color);
        if (!im) return;
        const k = 0.31 * (r.eye.size || 1), half = im.width / 2, cy = this.eyeImgs[r.eye.type].cy;
        ctx.drawImage(im, 0, 0, half, im.height, 160 - p.dx - 152 * k, p.y - cy * k, half * k, im.height * k);
        ctx.drawImage(im, half, 0, half, im.height, 160 + p.dx - (432 - half) * k, p.y - cy * k, half * k, im.height * k);
    },

    /** 選んだ色の眉の絵 */
    browImage(type, color) {
        const im = this.browImgs && this.browImgs[type];
        if (!im) return null;
        const key = type + color;
        if (this.browCache[key]) return this.browCache[key];
        const cv = document.createElement('canvas');
        cv.width = im.width; cv.height = im.height;
        const c = cv.getContext('2d');
        c.drawImage(im, 0, 0);
        c.globalCompositeOperation = 'source-in';
        c.fillStyle = color; c.fillRect(0, 0, cv.width, cv.height);
        return (this.browCache[key] = cv);
    },

    /** 眉：両眉の絵を左右に分けて置く（絵の中の眉の真ん中は x=147・437、y=115） */
    drawBrows(ctx, r) {
        const b = r.brow, im = this.browImage(b.type, b.color);
        if (!im) return;
        const p = this.eyePos(r), k = 0.3, half = im.width / 2;
        const y = this.POS.brow + (b.y || 0) + Math.min(0, (r.eye.y || 0));
        const rad = (b.angle || 0) * Math.PI / 180;         // プラスで外側が上がる
        // 眉間でつながっている眉は、離れないように真ん中を軸に傾け、目の間隔にも合わせない
        const joined = b.type === 'unibrow' || b.type === 'ikari';
        [-1, 1].forEach(s => {
            const px = joined ? half : (s < 0 ? 147 : 437);   // 傾ける軸（絵の中の x）
            ctx.save();
            ctx.translate(joined ? 160 : 160 + s * p.dx, y);
            ctx.rotate(-s * rad);
            ctx.drawImage(im, s < 0 ? 0 : half, 0, half, im.height, ((s < 0 ? 0 : half) - px) * k, -115 * k, half * k, im.height * k);
            ctx.restore();
        });
    },

    // --- 鼻 -------------------------------------------------------
    /** 鼻の絵を置く（絵の中の鼻の真ん中は x=220、下の端は y=280） */
    drawNose(ctx, r) {
        const n = r.nose, im = this.noseImgs && this.noseImgs[n.type];
        if (!im) return;
        const k = 0.285 * (n.size || 1);
        ctx.drawImage(im, 160 - 220 * k, this.POS.nose + 16 + (n.y || 0) - 280 * k, im.width * k, im.height * k);
    },

    // --- 口 -------------------------------------------------------
    /** 選んだ色の唇の口の絵（赤みのある所だけ色を替える。線と歯はそのまま） */
    mouthImage(type, color) {
        const im = this.mouthImgs && this.mouthImgs[type];
        if (!im) return null;
        const key = type + color;
        if (this.mouthCache[key]) return this.mouthCache[key];
        const cv = document.createElement('canvas');
        cv.width = im.width; cv.height = im.height;
        const c = cv.getContext('2d');
        c.drawImage(im, 0, 0);
        const d = c.getImageData(0, 0, cv.width, cv.height), p = d.data;
        const n = parseInt(color.slice(1), 16), to = [n >> 16, (n >> 8) & 255, n & 255], BASE = 150;   // BASE：元の絵の唇の明るさ
        for (let i = 0; i < p.length; i += 4) {
            if (!p[i + 3] || p[i] < 12) continue;
            const w = Math.max(0, Math.min(1, ((p[i] - p[i + 2]) / p[i] - 0.06) / 0.14));
            if (!w) continue;
            const t = (p[i] + p[i + 1] + p[i + 2]) / 3 / BASE;
            for (let z = 0; z < 3; z++) {
                const v = t <= 1 ? to[z] * t : to[z] + (255 - to[z]) * Math.min(1, (t - 1) / 0.7);
                p[i + z] += (v - p[i + z]) * w;
            }
        }
        c.putImageData(d, 0, 0);
        return (this.mouthCache[key] = cv);
    },

    drawMouth(ctx, r) {
        const m = r.mouth, im = this.mouthImage(m.type, m.color || '#c98375');
        if (!im) return;
        const k = 0.24 * (m.size || 1);
        ctx.drawImage(im, 160 - 200 * k, this.POS.mouth + 1 + (m.y || 0) - 130 * k, im.width * k, im.height * k);
    },

    // --- ほお -----------------------------------------------------
    drawCheeks(ctx, r) {
        const t = r.cheek.type;
        if (t === 'none') return;
        const p = this.eyePos(r), g = this.faceGeom(r.face), skin = r.face.color;
        const y = this.POS.nose + 6;
        const line = this.withAlpha(this.shade(skin, -0.38), 0.7);
        [-1, 1].forEach(s => {
            const x = 160 + s * (p.dx + 26);
            if (t === 'blush' || t === 'red') {
                // いまの絵のような、ぼかした赤み
                const gr = ctx.createRadialGradient(x, y, 4, x, y, 40);
                gr.addColorStop(0, t === 'red' ? 'rgba(228,80,80,0.5)' : 'rgba(236,120,120,0.38)');
                gr.addColorStop(1, 'rgba(236,120,120,0)');
                ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(x, y, 42, 32, 0, 0, Math.PI * 2); ctx.fill();
            } else if (t === 'lines') {
                // 笑いじわ（小鼻の横から口の横へ）
                ctx.beginPath(); ctx.moveTo(160 + s * 28, this.POS.nose - 2); ctx.quadraticCurveTo(160 + s * 44, this.POS.nose + 24, 160 + s * 40, this.POS.mouth + 10);
                ctx.strokeStyle = line; ctx.lineWidth = 1.8; ctx.stroke();
            } else if (t === 'puffy') {
                ctx.beginPath(); ctx.moveTo(160 + s * 34, this.POS.nose + 6); ctx.quadraticCurveTo(160 + s * 46, this.POS.nose + 26, 160 + s * 42, this.POS.mouth + 4);
                ctx.strokeStyle = line; ctx.lineWidth = 1.6; ctx.stroke();
                ctx.beginPath(); ctx.moveTo(160 + s * (g.jawW - 26), g.jawY - 6); ctx.quadraticCurveTo(160 + s * (g.jawW - 10), g.jawY + 8, 160 + s * (g.jawW - 22), g.jawY + 18);
                ctx.stroke();
            } else if (t === 'dimple') {
                // えくぼ：口の両横に小さな三日月
                ctx.beginPath(); ctx.arc(160 + s * 40, this.POS.mouth + 2, 5, s > 0 ? Math.PI * 0.6 : -Math.PI * 0.35, s > 0 ? Math.PI * 1.35 : Math.PI * 0.4);
                ctx.strokeStyle = line; ctx.lineWidth = 1.8; ctx.stroke();
            } else if (t === 'freckles') {
                ctx.fillStyle = 'rgba(150,90,60,0.55)';
                [[-10, -6], [0, 0], [10, -5], [-5, 7], [7, 7], [14, 2]].forEach(([dx, dy]) => {
                    ctx.beginPath(); ctx.arc(x + dx, y + dy - 8, 1.9, 0, Math.PI * 2); ctx.fill();
                });
            }
        });
        if (t === 'mole') {
            ctx.fillStyle = '#3a2418';
            ctx.beginPath(); ctx.arc(160 + 36, this.POS.mouth + 12, 3, 0, Math.PI * 2); ctx.fill();
        } else if (t === 'scar') {
            const x = 160 + p.dx + 24;
            ctx.strokeStyle = this.withAlpha(this.shade(skin, -0.45), 0.9); ctx.lineWidth = 2.6;
            ctx.beginPath(); ctx.moveTo(x - 12, y - 16); ctx.lineTo(x + 10, y + 8); ctx.stroke();
            ctx.lineWidth = 1.5;
            for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(x - 9 + i * 7, y - 12 + i * 7); ctx.lineTo(x - 3 + i * 7, y - 17 + i * 7); ctx.stroke(); }
        }
    },

    /** 汗（ほおの「汗」）：髪より手前に描く */
    drawSweat(ctx, r) {
        if (r.cheek.type !== 'sweat') return;
        const g = this.faceGeom(r.face);
        // 汗：こめかみに水のしずく
        const drop = (dx, dy, sz) => {
            const sx = 160 + dx, sy = dy;
            ctx.beginPath(); ctx.moveTo(sx, sy - sz * 1.6);
            ctx.bezierCurveTo(sx + sz * 1.1, sy - sz * 0.2, sx + sz, sy + sz, sx, sy + sz);
            ctx.bezierCurveTo(sx - sz, sy + sz, sx - sz * 1.1, sy - sz * 0.2, sx, sy - sz * 1.6);
            ctx.fillStyle = '#bfe4f7'; ctx.fill();
            ctx.strokeStyle = '#4a8ab8'; ctx.lineWidth = 2; ctx.stroke();
            ctx.beginPath(); ctx.arc(sx - sz * 0.3, sy + sz * 0.1, sz * 0.25, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
        };
        drop(g.topW - 12, this.POS.brow - 12, 8);
        drop(g.topW - 2, this.POS.brow + 18, 5.5);
    },

    // --- 装飾（無精ひげ・ひげ剃りあと・眼鏡など） -------------------
    beardColor(r) { return r.hair.type === 'none' ? '#2a2a2a' : r.hair.color; },

    /** あごの周りのひげ（無精ひげ・ひげ剃りあと）と、顔に描く隈取。目や口はこの上に描く */
    drawBeardArea(ctx, r) {
        const t = r.beard.type;
        const g = this.faceGeom(r.face);
        if (t === 'kumadori') { this.drawKumadori(ctx, r); return; }
        if (t !== 'stubble' && t !== 'shadow') return;
        const color = this.beardColor(r);
        const top = this.POS.nose + 14;
        const jawArea = () => {
            ctx.beginPath();
            ctx.moveTo(0, 320); ctx.lineTo(0, top + 6);
            ctx.quadraticCurveTo(100, top - 6, 132, top + 4);
            ctx.quadraticCurveTo(160, top + 12, 188, top + 4);
            ctx.quadraticCurveTo(220, top - 6, 320, top + 6);
            ctx.lineTo(320, 320); ctx.closePath();
        };
        ctx.save();
        this.facePath(ctx, r.face); ctx.clip();
        if (t === 'stubble') {
            // 無精ひげ：あご周りの細かく短い毛
            ctx.save(); jawArea(); ctx.clip();
            ctx.strokeStyle = this.withAlpha(color, 0.55); ctx.lineWidth = 1;
            let seed = 11;
            const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
            for (let i = 0; i < 520; i++) {
                const px = 20 + rnd() * 280, py = top + rnd() * (g.chinY - top);
                ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + 0.8, py + 2.4); ctx.stroke();
            }
            ctx.restore();
        } else {
            // ひげ剃りあと：あご周りがうっすら暗い
            // ひげ剃りあと：口のまわりからあごへ、ふちをぼかした青っぽい影
            ctx.filter = `blur(${7 * (this._px || 1)}px)`;
            ctx.beginPath();
            ctx.moveTo(160 - g.jawW - 14, g.jawY - 30);
            ctx.quadraticCurveTo(160 - 46, top + 8, 160, top + 10);
            ctx.quadraticCurveTo(160 + 46, top + 8, 160 + g.jawW + 14, g.jawY - 30);
            ctx.lineTo(160 + g.jawW + 20, 330); ctx.lineTo(160 - g.jawW - 20, 330); ctx.closePath();
            ctx.fillStyle = this.withAlpha(this.mix(r.face.color, '#4a5260', 0.55), 0.42); ctx.fill();
            ctx.filter = 'none';
        }
        ctx.restore();
    },

    /** 隈取（歌舞伎の化粧）：目尻から上へはねる赤い線と、ほおの赤い線 */
    drawKumadori(ctx, r) {
        const p = this.eyePos(r);
        ctx.save();
        this.facePath(ctx, r.face); ctx.clip();
        ctx.strokeStyle = '#c8202a'; ctx.lineCap = 'round';
        [-1, 1].forEach(s => {
            // 目の周りから、こめかみへはね上がる太い線
            ctx.beginPath();
            ctx.moveTo(160 + s * (p.dx - 16), p.y + 10);
            ctx.quadraticCurveTo(160 + s * (p.dx + 22), p.y + 4, 160 + s * (p.dx + 40), p.y - 34);
            ctx.lineWidth = 6; ctx.stroke();
            // 眉の上の線
            ctx.beginPath();
            ctx.moveTo(160 + s * 18, this.POS.brow - 14);
            ctx.quadraticCurveTo(160 + s * 50, this.POS.brow - 34, 160 + s * 76, this.POS.brow - 44);
            ctx.lineWidth = 4.5; ctx.stroke();
            // ほおの線
            ctx.beginPath();
            ctx.moveTo(160 + s * 34, this.POS.nose + 8);
            ctx.quadraticCurveTo(160 + s * 62, this.POS.nose + 4, 160 + s * 84, this.POS.nose - 24);
            ctx.lineWidth = 4; ctx.stroke();
        });
        ctx.restore();
    },

    /** 顔の上に重ねる飾り（眼鏡・サングラス・はちまき・ばんそうこう）。一番最後に描く */
    drawAccessory(ctx, r) {
        const t = r.beard.type, p = this.eyePos(r), g = this.faceGeom(r.face);
        const line = this.LINE;
        if (t === 'glasses' || t === 'sunglasses') {
            const ey = p.y, rx = 24, ry = (t === 'sunglasses') ? 17 : 19;
            [-1, 1].forEach(s => {
                ctx.beginPath();
                if (t === 'sunglasses') this.roundRect(ctx, 160 + s * p.dx - rx, ey - ry + 2, rx * 2, ry * 2, 12);
                else ctx.ellipse(160 + s * p.dx, ey, rx, ry, 0, 0, Math.PI * 2);
                if (t === 'sunglasses') { ctx.fillStyle = 'rgba(20,20,26,0.88)'; ctx.fill(); }
                else { ctx.fillStyle = 'rgba(210,230,245,0.18)'; ctx.fill(); }
                ctx.strokeStyle = line; ctx.lineWidth = 3.2; ctx.stroke();
                // つる（耳へ）
                ctx.beginPath(); ctx.moveTo(160 + s * (p.dx + rx), ey - 4); ctx.lineTo(160 + s * (g.cheekW - 4), ey - 8);
                ctx.lineWidth = 3; ctx.stroke();
                if (t === 'sunglasses') {
                    ctx.beginPath(); ctx.moveTo(160 + s * p.dx - rx * 0.5, ey - ry * 0.4); ctx.lineTo(160 + s * p.dx - rx * 0.1, ey - ry * 0.75);
                    ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 2.5; ctx.stroke(); ctx.strokeStyle = line;
                }
            });
            // ブリッジ（眼鏡の真ん中）
            ctx.beginPath(); ctx.moveTo(160 - p.dx + rx, ey - 4); ctx.quadraticCurveTo(160, ey - 12, 160 + p.dx - rx, ey - 4);
            ctx.lineWidth = 3; ctx.stroke();
        } else if (t === 'hachimaki') {
            // はちまき：額に白い布、横で結んだ端
            const hy = this.POS.hairline + 8;
            ctx.save();
            const band = () => {
                ctx.beginPath();
                ctx.moveTo(160 - g.cheekW - 14, hy + 4);
                ctx.quadraticCurveTo(160, hy - 12, 160 + g.cheekW + 14, hy + 4);
                ctx.lineTo(160 + g.cheekW + 14, hy + 22);
                ctx.quadraticCurveTo(160, hy + 6, 160 - g.cheekW - 14, hy + 22);
                ctx.closePath();
            };
            band(); ctx.fillStyle = '#fbfbf8'; ctx.fill();
            ctx.strokeStyle = line; ctx.lineWidth = 3; ctx.stroke();
            // 日の丸
            ctx.beginPath(); ctx.arc(160, hy + 5, 6.5, 0, Math.PI * 2); ctx.fillStyle = '#d42a2a'; ctx.fill();
            // 結び目の端
            ctx.fillStyle = '#fbfbf8';
            [[18, -6], [26, 14]].forEach(([dx, dy]) => {
                ctx.beginPath();
                ctx.moveTo(160 + g.cheekW + 8, hy + 10);
                ctx.lineTo(160 + g.cheekW + 8 + dx, hy + 10 + dy);
                ctx.lineTo(160 + g.cheekW + 8 + dx - 4, hy + 10 + dy + 9);
                ctx.closePath(); ctx.fill(); ctx.stroke();
            });
            ctx.restore();
        } else if (t === 'eyepatch') {
            // 眼帯：向かって右の目に黒い当て布、ひもは斜めに頭へ
            const ex = 160 + p.dx, ey = p.y;
            ctx.beginPath();
            ctx.moveTo(160 - g.topW + 4, this.POS.hairline + 14); ctx.lineTo(ex, ey - 6); ctx.lineTo(160 + g.cheekW - 2, ey + 18);
            ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 3.5; ctx.stroke();
            ctx.beginPath(); ctx.ellipse(ex, ey + 1, 25, 19, 0.1, 0, Math.PI * 2);
            ctx.fillStyle = '#26262a'; ctx.fill();
            ctx.strokeStyle = line; ctx.lineWidth = 3; ctx.stroke();
            ctx.beginPath(); ctx.ellipse(ex - 7, ey - 6, 8, 4, -0.4, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.fill();
        } else if (t === 'mask') {
            // マスク：鼻から下を白い布で覆う。耳へかけるひも
            const top = this.POS.nose - 22, bot = Math.min(g.chinY - 14, this.POS.mouth + 40);
            const half = g.cheekW - 18;
            const path = () => {
                ctx.beginPath();
                ctx.moveTo(160 - half, top + 12);
                ctx.quadraticCurveTo(160, top - 10, 160 + half, top + 12);
                ctx.quadraticCurveTo(160 + half + 4, (top + bot) / 2, 160 + half - 10, bot - 8);
                ctx.quadraticCurveTo(160, bot + 12, 160 - half + 10, bot - 8);
                ctx.quadraticCurveTo(160 - half - 4, (top + bot) / 2, 160 - half, top + 12);
                ctx.closePath();
            };
            [-1, 1].forEach(s => {
                ctx.beginPath(); ctx.moveTo(160 + s * half, top + 16); ctx.lineTo(160 + s * (g.cheekW - 2), g.cheekY - 18);
                ctx.moveTo(160 + s * (half - 6), bot - 12); ctx.lineTo(160 + s * (g.cheekW - 2), g.cheekY - 6);
                ctx.strokeStyle = '#d8d8d4'; ctx.lineWidth = 2.5; ctx.stroke();
            });
            path(); ctx.fillStyle = '#fbfbf8'; ctx.fill();
            ctx.strokeStyle = line; ctx.lineWidth = 3; ctx.stroke();
            // ひだ
            ctx.strokeStyle = 'rgba(120,120,120,0.45)'; ctx.lineWidth = 1.6;
            [0.32, 0.55, 0.78].forEach(f => {
                const yy = top + (bot - top) * f;
                ctx.beginPath(); ctx.moveTo(160 - half + 8, yy); ctx.quadraticCurveTo(160, yy + 6, 160 + half - 8, yy); ctx.stroke();
            });
        } else if (t === 'bandage') {
            // ばんそうこう：鼻の上に斜めに
            ctx.save();
            ctx.translate(160 + 4, this.POS.nose - 26);
            ctx.rotate(-0.35);
            ctx.beginPath(); this.roundRect(ctx, -26, -8, 52, 16, 7);
            ctx.fillStyle = '#f2c49a'; ctx.fill(); ctx.strokeStyle = this.shade('#f2c49a', -0.35); ctx.lineWidth = 2; ctx.stroke();
            ctx.beginPath(); this.roundRect(ctx, -9, -6, 18, 12, 3); ctx.fillStyle = '#fbe6d2'; ctx.fill();
            ctx.fillStyle = this.shade('#f2c49a', -0.25);
            for (const dx of [-18, -14, 14, 18]) for (const dy of [-3, 3]) { ctx.beginPath(); ctx.arc(dx, dy, 0.9, 0, Math.PI * 2); ctx.fill(); }
            ctx.restore();
        }
    },

    roundRect(ctx, x, y, w, h, r) {
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
    },

    // --- 色の道具 -------------------------------------------------
    /** 色を明るく(+)・暗く(-)する */
    shade(hex, amt) {
        const n = parseInt(hex.slice(1), 16);
        const f = c => Math.max(0, Math.min(255, Math.round(c + (amt < 0 ? c : 255 - c) * amt)));
        const rr = f(n >> 16), gg = f((n >> 8) & 255), bb = f(n & 255);
        return '#' + ((1 << 24) + (rr << 16) + (gg << 8) + bb).toString(16).slice(1);
    },
    /** 2つの色を混ぜる（t=0 で a、1 で b） */
    mix(a, b, t) {
        const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
        const ch = (n, sh) => (n >> sh) & 255;
        const m = sh => Math.round(ch(pa, sh) * (1 - t) + ch(pb, sh) * t);
        return '#' + ((1 << 24) + (m(16) << 16) + (m(8) << 8) + m(0)).toString(16).slice(1);
    },
    /** 色に透明度を付ける */
    withAlpha(hex, a) {
        const n = parseInt(hex.slice(1), 16);
        return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
    }
};
