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
    /**
     * 体が斜めのポーズの、柄のまわしの塗り分け（絵の上の位置。design/suriashi/4_sagari.js が出す）。
     *   belt … 帯の下の線（左→右）。これより上は帯　sagari … 下がり1本ずつの通り道 [x, y, x, y, …]（左から。[] は隠れていて見えない）　w … 通り道からの幅の半分
     */
    MAW_TILT: {
        walk1: { w: 5.8, belt: [[183,200],[195,221],[219,234],[243,259],[255,275.5],[267,282.5],[279,287],[291,290],[303,293],[315,295],[327,296.5],[339,297.5],[351,297.5],[363,297],[375,295],[387,291.5],[399,287],[411,279],[420,276],[430,262]],
            sagari: [[259,280,260,288,260,299,258,312,254,325,250,340,247,355,245,374,247,392,250,399],[272,288,271,300,269,317,268,332,265,344,266,356,266,369,268,384,270,397,274,402],[285,292,287,302,289,317,291,332,291,346,293,360,294,374,297,390,299,404,301,409],[312,300,313,308,315,321,316,335,317,350,319,367,321,386,324,404,326,416,326,416],[337,300,338,308,339,320,342,334,341,350,344,368,346,390,347,409,349,423,349,423],[364,297,365,306,365,319,367,334,366,350,368,368,369,389,372,409,372,422,372,422],[383,294,384,304,386,318,387,334,387,350,389,367,390,385,392,401,393,412,393,412],[391,291,393,302,397,317,402,334,405,349,407,363,409,376,411,388,412,396,412,396]] },
        walk2: { w: 5.8, belt: [[183,200],[195,221],[219,234],[243,259],[255,275.5],[267,282.5],[279,287],[291,290],[303,293],[315,295],[327,296.5],[339,297.5],[351,297.5],[363,297],[375,295],[387,291.5],[399,287],[411,279],[420,276],[430,262]],
            sagari: [[254,280,253,295,249,315,244,332,241,343,239,353,238,363,239,374,240,384,241,388],[267,288,265,302,262,321,260,337,259,346,258,354,259,363,261,375,263,387,265,391],[283,290,283,296,283,306,284,317,285,330,285,347,287,367,290,386,292,399,292,399],[304,295,305,300,307,308,309,317,310,330,312,348,314,371,316,392,317,407,317,407],[330,297,331,302,332,308,334,317,335,330,336,349,338,374,339,398,340,414,340,414],[358,298,359,302,359,309,360,317,360,330,360,349,361,373,363,396,363,412,363,412],[378,294,379,301,380,310,380,322,381,335,381,352,382,372,384,390,383,403,383,403],[386,292,388,299,390,310,393,323,396,335,399,349,402,365,404,380,405,390,405,390]] },
        walk3: { w: 5.8, belt: [[183,200],[195,221],[219,234],[243,259],[255,275.5],[267,282.5],[279,287],[291,290],[303,293],[315,295],[327,296.5],[339,297.5],[351,297.5],[363,297],[375,295],[387,291.5],[399,287],[411,279],[420,276],[430,262]],
            sagari: [[],[],[316,397,316,398,316,399,316,400,316,402,317,403,317,404,317,406,317,407,317,408,317,409,317,409],[321,297,322,304,324,314,327,326,329,340,330,358,334,379,337,399,340,413,340,413],[349,298,350,307,351,319,352,334,353,350,356,368,359,388,361,407,363,420,363,420],[373,296,374,305,376,319,378,334,378,350,379,367,383,387,385,405,386,417,386,417],[388,291,394,301,397,317,398,334,399,350,401,366,403,382,405,397,407,407,407,407],[400,290,403,301,408,317,414,335,418,350,421,363,423,375,425,385,426,392,426,392]] },
        walk4: { w: 5.8, belt: [[183,200],[195,221],[219,234],[243,259],[255,275.5],[267,282.5],[279,287],[291,290],[303,293],[315,295],[327,296.5],[339,297.5],[351,297.5],[363,297],[375,295],[387,291.5],[399,287],[411,279],[420,276],[430,262]],
            sagari: [[],[274,381,274,382,274,383,274,384,273,386,273,387,273,389,274,390,274,392,274,393,276,394,276,394],[297,293,296,299,295,307,294,315,293,322,293,331,294,345,297,369,301,392,303,401],[322,297,321,302,320,309,319,317,319,323,319,331,320,345,323,371,327,398,328,408],[343,298,342,304,342,312,342,321,342,330,344,340,345,355,348,380,351,406,351,415],[364,297,365,303,366,312,367,321,368,330,368,340,369,355,371,379,374,403,374,412],[384,293,385,299,386,308,387,317,388,324,388,331,389,345,391,369,394,394,395,403],[392,291,393,299,396,308,399,318,402,327,405,338,408,350,411,367,414,383,414,389]] },
        yori: { w: 6.8, belt: [[143,217],[159,233],[171,246],[183,256],[195,266],[207,274],[219,281],[231,286.5],[243,290],[255,293.5],[267,295.5],[279,297.5],[291,298.5],[303,298],[315,296.5],[327,294.5],[339,292],[351,287],[363,280.5],[378,271]],
            sagari: [[194,263,191,277,183,295,176,311,170,325,166,340,164,354,165,371,168,386,170,391],[217,280,215,294,209,314,206,332,203,347,203,360,205,374,208,391,211,407,215,412],[242,290,239,302,237,320,235,337,237,353,238,369,241,385,245,403,248,420,252,426],[269,296,269,308,268,325,267,342,269,360,271,378,273,395,277,414,279,430,282,436],[297,298,297,311,296,329,297,347,298,365,301,382,304,400,307,421,308,439,310,446],[321,298,323,310,325,329,327,347,328,365,330,383,332,400,336,419,338,436,336,443],[345,292,345,304,348,320,351,337,352,355,354,373,356,390,359,409,363,425,363,431],[349,289,352,298,356,312,362,326,368,339,372,354,377,369,382,388,385,405,385,412],[361,285,366,295,377,306,387,317,397,326,406,336,414,348,421,362,425,376,429,381]] },
        harite: { w: 6.3, belt: [[147,251],[159,264.5],[171,276.5],[183,286],[195,294.5],[207,301.5],[219,307],[231,311.5],[243,314.5],[255,316.5],[267,318],[279,318],[291,317],[303,315.5],[315,312.5],[327,309],[339,303],[352,297],[360,280]],
            sagari: [[184,287,181,303,173,322,165,338,162,349,160,358,158,368,160,383,162,396,165,401],[206,304,204,318,199,336,196,352,195,363,194,372,196,383,198,399,201,414,206,419],[228,312,226,326,224,345,224,362,225,377,227,391,229,403,232,417,234,428,237,432],[254,318,253,329,252,346,252,362,253,378,256,394,258,409,260,424,263,437,266,441],[278,319,278,332,278,350,278,367,280,381,282,395,285,409,287,427,289,444,290,450],[300,318,302,329,304,346,305,362,306,378,308,394,310,410,313,427,315,442,315,448],[321,312,322,324,325,341,327,357,327,371,329,385,331,400,334,416,337,431,338,437],[321,311,329,323,336,341,342,355,346,366,349,377,353,388,356,402,358,415,360,420],[335,306,342,316,353,329,364,338,372,346,377,354,384,363,390,376,393,389,395,394]] },
        buchikamashi: { w: 5.8, belt: [[214,125],[214,150],[217,176],[223,200],[232,223],[244.5,241.5],[262,259.5],[282.5,273],[297.5,279],[315,284],[330,282],[341,276]],
            sagari: [[216,179,210,186,198,191,186,197,173,202,161,209,150,216,139,228,131,240,129,245],[224,203,215,210,202,217,190,226,181,233,172,240,164,250,154,263,146,276,145,282],[232,223,222,231,208,242,197,253,189,263,181,274,174,285,166,296,160,306,159,310],[247,243,237,251,223,261,214,274,206,283,199,293,192,303,183,316,175,327,172,332],[261,258,253,268,240,280,230,293,222,303,215,312,207,323,197,336,188,348,184,353],[277,272,270,282,260,295,249,307,241,317,233,328,226,339,216,351,208,362,204,366],[296,280,290,288,281,300,272,312,263,322,256,332,247,343,238,356,230,367,226,371],[296,280,295,291,288,305,284,318,279,328,275,338,270,347,262,358,256,368,253,372],[310,284,308,291,307,303,308,314,309,325,309,337,307,348,303,361,297,373,295,377]] },
    },
    /** 神の手の体は、張り手の体の左右に 120 ずつ余白を足した絵（tools/make_kaminote.js） */
    mawTilt(pose) {
        if (pose !== 'kaminote') return this.MAW_TILT[pose];
        const T = this.MAW_TILT.harite;
        return { w: T.w, belt: T.belt.map(([x, y]) => [x + 120, y]), sagari: T.sagari.map(l => l.map((v, i) => i % 2 ? v : v + 120)) };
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
    // 化粧まわし：スプシの Goods シートの「化粧まわし」（まわしで画像ファイル名のある物も）。
    //   絵（assets/img/goods）は前垂れのベース（design/kesho_maedare_base.png）に描いた前垂れ。
    //   体は白い化粧まわしを付けたポーズの絵（assets/img/body/kesho/）にして、前垂れの絵を写し、
    //   帯・三日月の布は前垂れの地の色、帯の上下の端は前垂れの目立つ色、縄・房は KESHO_ROPE の色にする（js/room/kesho_paint.js）
    // ---------------------------------------------------------------
    get KESHO() {
        const rows = (typeof GOODS_DATA !== 'undefined' ? GOODS_DATA : []);
        if (this._keshoList && this._keshoSrc === rows) return this._keshoList;
        this._keshoSrc = rows;
        this._keshoList = rows.filter(g => g.kind === 'kesho' && g.img)
            // art：化粧まわし全体の絵（tools/make_kesho_art.js が前もって作る）
            .map(g => ({ id: 'kesho_' + g.key, name: g.name, desc: g.desc, img: this.goodsImg(g.img), art: this.goodsImg('kesho/' + g.img.replace(/\.(jpe?g|webp)$/i, '.png')) }));
        return this._keshoList;
    },
    kesho(id) { return this.KESHO.find(i => i.id === id) || null; },
    /**
     * 体の絵ごとの、白い化粧まわしの体：[assets/img/body/kesho/ の絵, 傾き（度）の見当, 前と奥のどちらだけ残すか, 前垂れの隠れた左の端]。
     * 1P・2P は同じ形。無いポーズ（win3・身支度の dress など）には付けない。
     * 寄りの前・奥は、寄りの絵を tools/make_yori_body.ps1 と同じ線（YORI_CUT）で分けた物
     */
    KESHO_POSE: {
        '': ['base', 0], _sit: ['sit', 0], _ready: ['ready', 0], _win1: ['win1', 0], _win2: ['win2', 0],
        _inashi2: ['inashi2', 0], _harite: ['harite', 18], _kaminote: ['kaminote', 18], _buchikamashi: ['buchikamashi', 55],
        // 歩き：前垂れの左は手前の足で隠れているので、隠れた左の端の線（絵の中の [上の x, y], [下の x, y]）も書いておく（柄が縮まないように）
        _walk1: ['walk1', 0, null, [[268, 275], [225, 412]]], _walk2: ['walk2', 0, null, [[260, 275], [221, 406]]],
        _walk3: ['walk3', 0, null, [[274, 274], [265, 422]]], _walk4: ['walk4', 0, null, [[268, 274], [252, 411]]],
        _shiko: ['shiko', -25],
        _yori: ['yori', 20], _yori_front: ['yori', 20, 'front'], _yori_back: ['yori', 20, 'back']
    },
    YORI_CUT: 459,
    /** 化粧まわしを付けられる体の絵なら、その白い化粧まわしの体（ふつうの 1P・2P の体だけ） */
    keshoPose(file) {
        const m = /^body\/(p1|p2|f)(_[a-z0-9_]+)?\.png$/.exec(file || '');
        const kp = m ? (this.KESHO_POSE[m[2] || ''] || null) : null;
        return kp && m[1] === 'f' ? ['f/' + kp[0], ...kp.slice(1)] : kp;   // 女性の体は kesho/f/ の絵
    },
    /** 化粧まわしの写す元（前垂れの絵を白い化粧まわしに合わせ、色を拾った物）。景品ごとに一度だけ作る */
    keshoSrc(id) {
        this._keshoSrcs = this._keshoSrcs || new Map();
        if (this._keshoSrcs.has(id)) return this._keshoSrcs.get(id);
        const ks = this.kesho(id);
        const p = (!ks || typeof KeshoPaint === 'undefined') ? Promise.resolve(null)
            : Promise.all([this._loadImg(ks.img), this.keshoBlank()]).then(([pic, blank]) => {
                if (!pic || !blank) return null;
                return KeshoPaint.sourceFromApron(pic, blank);
            }).catch(e => { console.warn('化粧まわしの絵を作れません:', id, e); return null; });
        this._keshoSrcs.set(id, p);
        return p;
    },
    /** 白い化粧まわし（体なし）を 1000px までに縮めた canvas */
    keshoBlank() {
        if (!this._keshoBlank) this._keshoBlank = this._loadImg('assets/img/body/kesho/mawashi.png').then(img => {
            if (!img) return null;
            const f = Math.min(1, 1000 / Math.max(img.naturalWidth, img.naturalHeight));
            const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * f); c.height = Math.round(img.naturalHeight * f);
            c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
            return c;
        });
        return this._keshoBlank;
    },
    /** 景品の絵：化粧まわし全体（体なし）に色を付けた絵。ふつうは前もって作った絵（KESHO の art）、無ければ keshoArt でその場で作る */
    keshoArtUrl(id) { return (this._keshoArts && this._keshoArts.get(id)) || null; },
    keshoArt(id) {
        this._keshoArtP = this._keshoArtP || new Map();
        if (this._keshoArtP.has(id)) return this._keshoArtP.get(id);
        const p = Promise.all([this.keshoSrc(id), this.keshoBlank()]).then(([src, blank]) => new Promise(resolve => {
            const o = src && blank ? KeshoPaint.art(blank, src) : null;
            if (!o) { resolve(null); return; }
            o.toBlob(b => {
                const url = b ? URL.createObjectURL(b) : null;
                if (url) { this._keshoArts = this._keshoArts || new Map(); this._keshoArts.set(id, url); }
                resolve(url);
            }, 'image/png');
        })).catch(() => null);
        this._keshoArtP.set(id, p);
        return p;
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

    charById(id) { return (typeof RIKISHI_DATA !== 'undefined' ? RIKISHI_DATA : []).find(d => d.id === id) || (typeof Shusse !== 'undefined' ? Shusse.mobById(id) : null); },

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
    accSvg(eq, cls = 'dress-acc', view = '0 0 100 100') {
        const gs = (eq.accs || []).map((x, i) => {
            const a = this.acc(x.id);
            return a ? `<g class="acc-g" data-i="${i}" transform="${this.accTransform(a, x.pos || { x: 0, y: 0 }, x.size, x.rot)}">${a.svg}</g>` : '';
        }).join('');
        if (!gs) return '';
        return `<svg class="${cls}" viewBox="${view}" overflow="visible" aria-hidden="true">${gs}</svg>`;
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
        // 作った顔のアイコンは余白を除いた絵なので（IconFace）、装飾も同じ所を切り出して重ねる
        const d = RIKISHI_DATA.find(x => x.id === charId), b = d && IconFace.box(d.img);
        return this.accSvg({ ...eq, accs }, 'icon-acc', b ? `${b.x} ${b.y} ${b.s} ${b.s}` : undefined);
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
    SKIN_FILES: /^body\/(p1|p2|cpu|f)(_sit|_ready|_win1|_win2|_win3|_yori|_yori_front|_yori_back|_inashi2|_harite|_kaminote|_buchikamashi|_walk[1-4]|_shiko|_fall[1-4])?\.png$/,   // ポーズの体（_sit・_ready・_win1〜_win3・倒れなど）も

    /** その力士の肌の色の元：スプシの「肌の色」（#rrggbb）か、顔の絵の場所（特殊スキンを選んでいればその顔） */
    faceSrcOf(charId, side) {
        const c = this.charById(charId);
        if (c && c.skinColor) return c.skinColor;
        if (!c || !c.img) return null;
        const eq = this.equipFor(charId, side);
        return faceImagePath(eq.skin && c.skin ? c.skin : c.img);
    },

    /** その力士の体に要る塗り替え（まわし・肌・化粧まわしと、覚えておく名前）。塗り替えが要らなければ null */
    bodyJob(file, charId, side, faceOverride = null) {
        const eq = this.equipFor(charId, side);
        // faceOverride：取組の中で顔を変えた時（鬼の形相の takanohana2 など）に、肌をその顔の色にする
        const face = (charId !== null && charId !== undefined && this.SKIN_FILES.test(file)) ? (faceOverride || this.faceSrcOf(charId, side)) : null;
        const kesho = eq.kesho && this.keshoPose(file) ? eq.kesho : null;
        if (!eq.maw && !face && !kesho) return null;
        const key = this.bodyKey(file, eq.maw, face, kesho);
        return { eq, face, kesho, key };
    },
    /** 塗り替えがもう済んでいるか（要らない時も true） */
    bodyIsReady(file, charId, side) {
        const job = this.bodyJob(file, charId, side);
        return !job || this._bodies.has(job.key);
    },

    /**
     * 体の画像の場所。まわしの色・肌の色を変える時は塗り替えた画像。
     * まだ作れていなければ元の画像を返し（印つき）、できたらその img を差しかえる
     */
    bodySrc(file, charId, side, faceOverride = null) {
        // CPU の体（body/cpu.png）は、肌はグレー・まわしは濃いグレーの絵のまま（塗り替えない）
        if (/^body\/fcpu(_|\.)/.test(file)) return `assets/img/${file}`;   // 女性の CPU の体も同じ
        if (file === 'body/cpu.png' || /^body\/cpu_(yori(_front|_back)?|inashi2|harite|kaminote|buchikamashi|walk[1-4]|shiko)\.png$/.test(file)) return `assets/img/${file}`;
        const job = this.bodyJob(file, charId, side, faceOverride);
        if (!job) return `assets/img/${file}`;
        const { eq, face, kesho, key } = job;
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

    /** bodySrc が返した場所の絵が、塗り替えまで済んだら、その場所を返す Promise（済んでいればすぐ） */
    bodyWhenReady(src) {
        const i = (src || '').indexOf('#');
        if (i < 0) return Promise.resolve(src);
        const mark = src.slice(i + 1);
        for (const [key, m] of this._waitIds) if (m === mark) return Promise.resolve(this._bodies.get(key) || this._making.get(key) || src);
        return Promise.resolve(src);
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
        // 1P・2P の体は同じ絵なので、塗り替えた絵も共有する（衣装の体は別の絵。片方だけ描き直す時は、ここを直す）
        if (keshoId || this.SKIN_FILES.test(file)) file = file.replace(/^body\/p2/, 'body/p1');
        return file + '|' + (mawId || '') + '|' + (faceSrc || '') + (keshoId ? '|' + keshoId : '');
    },

    makeBody(file, mawId, faceSrc = null, keshoId = null) {
        // 化粧まわし：白い化粧まわしを付けた体の絵（assets/img/body/kesho/）に、前垂れの絵と色を付ける
        const kp = keshoId ? this.keshoPose(file) : null, ks = kp ? this.kesho(keshoId) : null;
        if (!ks) keshoId = null;
        const key = this.bodyKey(file, mawId, faceSrc, keshoId);
        if (this._bodies.has(key)) return Promise.resolve(this._bodies.get(key));
        if (this._making.has(key)) return this._making.get(key);
        const m = mawId && !ks && this.maw(mawId);
        let mawColor = m && m.color ? m.color : null;
        const finish = m && m.finish;
        // win1・win2 は win3 と腕だけ違う絵。肌の色の基準を win3 の絵からとって、腕以外がぴったり同じ色になるように
        // （取組で見せるのは win1 → win2 だけ。win3 の絵は、この色の基準にだけ使う）
        // （化粧まわしの体は win3 の絵が無いので、その絵の肌で合わせる）
        const baseFile = !ks && /_win[12]\.png$/.test(file) ? file.replace(/_win[12]\.png$/, '_win3.png') : null;
        const p = Promise.all([this._loadImg(ks ? `assets/img/body/kesho/${kp[0]}.png` : `assets/img/${file}`), faceSrc ? this.faceSkin(faceSrc) : null,
            (baseFile && faceSrc) ? this._loadImg(`assets/img/${baseFile}`) : null,
            ks ? this.keshoSrc(keshoId) : null]).then(([img, skin, baseImg, kSrc]) => new Promise(resolve => {
            const fallback = `assets/img/${file}`;
            if (!img || (ks && !kSrc) || (!mawColor && !skin && !kSrc)) { this._making.delete(key); resolve(fallback); return; }
            try {
                const cv = document.createElement('canvas');
                cv.width = img.naturalWidth; cv.height = img.naturalHeight;
                const ctx = cv.getContext('2d');
                // 化粧まわしは先に色を付ける（kMask：色を付けた所。肌の色を変える時に、ここは変えない）
                let kMask = null;
                if (kSrc) { const kc = KeshoPaint.paint(img, kSrc, kp[1], kp[3]); ctx.drawImage(kc, 0, 0); kMask = kc._mask; }
                else ctx.drawImage(img, 0, 0);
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
                const sagari = sgCols ? this.sagariMap(px, W, H, this.mawTilt((file.match(/_(yori|harite|kaminote|buchikamashi|walk[1-4])(_front|_back)?\.png$/) || [])[1])) : null;
                let sgN = 0; if (sagari) for (let q = 0; q < sagari.length; q++) if (sagari[q] + 1 > sgN) sgN = sagari[q] + 1;
                // 金・銀などの光は、化粧まわしを付けた時は流さない（前垂れの上に光が乗るので）
                const mawMask = !kSrc && (finish === 'metal' || finish === 'platinum' || finish === 'rainbow') ? new Uint8Array(W * H) : null;
                for (let i = 0; i < px.length; i += 4) {
                    if (px[i + 3] < 8 || (kMask && kMask[i / 4])) continue;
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
                // 寄りの前・奥の絵：寄りの絵を YORI_CUT の線で分けて、片方だけ残す
                if (kp && kp[2]) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if ((x < this.YORI_CUT) !== (kp[2] === 'front')) px[(y * W + x) * 4 + 3] = 0;
                ctx.putImageData(d, 0, 0);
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

    /**
     * 下がり（まわしから下がる細いひも）の見分け。
     * 行ごとに、まわしの色の細い切れ目（幅 SAGARI_W 以下）を拾い、上の行の近い所（4px 以内）につなげて1本ずつ追いかける。
     * 長さ SAGARI_LEN 行以上つながったものを下がりとし、左から 0・1・2… の番号をつける（それ以外は -1）。
     * 帯・前垂れのような幅の広い所は下がりにならない
     */
    SAGARI_W: 10, SAGARI_LEN: 30, BELT_W: 0.3,
    sagariMap(px, W, H, tilt = null) {
        const out = new Int16Array(W * H).fill(-1);
        const isM = i => px[i * 4 + 3] >= 8 && this.isMawPx(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]);
        if (tilt) return this.sagariTilt(out, W, H, isM, tilt);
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

    /** 体が斜めのポーズ：帯の下の線より下で、いちばん近い下がりの通り道の番号をつける（MAW_TILT） */
    sagariTilt(out, W, H, isM, { w, belt, sagari }) {
        const beltY = x => {   // その x での帯の下の線の高さ
            const n = belt.length;
            if (x <= belt[0][0]) return belt[0][1];
            for (let i = 1; i < n; i++) if (x <= belt[i][0]) {
                const [a, b] = belt[i - 1], [c, d] = belt[i];
                return c === a ? d : b + (d - b) * (x - a) / (c - a);
            }
            return belt[n - 1][1];
        };
        const dist = new Float32Array(W * H).fill(w);
        sagari.forEach((s, k) => {
            for (let i = 0; i + 3 < s.length; i += 2) {
                const [a, b, c, d] = [s[i], s[i + 1], s[i + 2], s[i + 3]], L = (c - a) ** 2 + (d - b) ** 2 || 1;
                for (let y = Math.max(0, Math.floor(Math.min(b, d) - w)); y <= Math.min(H - 1, Math.ceil(Math.max(b, d) + w)); y++) {
                    for (let x = Math.max(0, Math.floor(Math.min(a, c) - w)); x <= Math.min(W - 1, Math.ceil(Math.max(a, c) + w)); x++) {
                        const q = y * W + x;
                        if (!isM(q) || y < beltY(x)) continue;
                        const t = Math.max(0, Math.min(1, ((x - a) * (c - a) + (y - b) * (d - b)) / L));
                        const r = Math.hypot(x - a - t * (c - a), y - b - t * (d - b));
                        if (r < dist[q]) { dist[q] = r; out[q] = k; }
                    }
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
        const files = ['body/p1.png', 'body/p2.png', 'body/p1_dress.png', 'body/p2_dress.png', 'body/cpu.png', 'body/f.png'];
        used.forEach(maw => files.forEach(f => this.makeBody(f, maw)));
        // 化粧まわしを付けている力士の体も、取組のポーズごとに（肌の色は顔に合わせるので、力士ごとに bodySrc で作る。1P・2P は同じ絵）
        Object.keys(this.state().equip).forEach(id => {
            const e = this.state().equip[id];
            if (e && e.kesho) Object.keys(this.KESHO_POSE).forEach(sfx => {
                const cid = isNaN(id) ? id : Number(id);
                this.bodySrc(bodyImageFile('p1', false, this.charById(cid)).replace('.png', `${sfx}.png`), cid, null);
            });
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
        const swap = () => {
            document.getElementById('start-screen').classList.remove('active');
            document.getElementById('dressing-screen').classList.add('active');
            if (typeof initFastScale === 'function') initFastScale();
            // はじめは力士を選ぶ段（カードの扇）。前に選んでいた力士を真ん中に
            this.showPick();
        };
        if (typeof Curtain !== 'undefined') Curtain.run(swap); else swap();
    },

    // ---------------------------------------------------------------
    // 力士を選ぶ段：土俵選択（js/game/stages.js）と同じように、カードを扇に並べて左右に流す。
    // 真ん中のカードを押すと、その力士で留めて直す段（カード・所持品）へ。横のカードを押すとそのカードが真ん中へ
    // ---------------------------------------------------------------
    phase: 'pick',
    fanAt: 0,            // 真ん中の場所の番号（回した分だけ増え減りする。力士は人数で割った余り）
    FAN_SHOW: 3,         // 左右に見せる枚数
    FAN_STEP_MS: 80,     // 2枚以上回す時、1枚ずつ回す間隔
    FAN_SCALES: [1.05, 0.7, 0.6, 0.5, 0.45],
    FAN_DARKS: [1, 0.62, 0.45, 0.32, 0.25],
    FAN_X: [0, 300, 455, 575, 660],
    FAN_Y: [0, 46, 118, 200, 285],
    FAN_DEG: [0, 13, 24, 35, 45],

    setPhase(p) {
        this.phase = p;
        const el = document.getElementById('dressing-screen');
        el.classList.toggle('dr-picking', p === 'pick');
        el.classList.toggle('dr-edit', p === 'edit');
    },

    showPick() {
        this.setMoveMode(false);
        document.getElementById('char-detail-overlay')?.remove();
        this.setPhase('pick');
        const list = this.roster(), i = list.findIndex(d => d.id === this.current);
        this.fanAt = i >= 0 ? i : 0;
        this.layoutFan(true);
        if (typeof MenuNav !== 'undefined' && MenuNav.paintButtons) MenuNav.paintButtons(MenuNav.buttonsOf('dressing'));
    },

    /** 真ん中の力士で留めて、直す段へ */
    pickCenter() {
        const list = this.roster();
        const d = list[((this.fanAt % list.length) + list.length) % list.length];
        if (!d) return;
        if (d.voice && typeof SoundFX !== 'undefined') SoundFX.playVoice(d.voice);
        this.current = d.id;
        this.sel = 0;
        this.setPhase('edit');
        this.renderGrid();
        this.renderCard();
        this.renderParts();
        this.repaintNav();
    },

    fanSlot(d) {
        const a = Math.min(Math.abs(d), 4), sg = Math.sign(d);
        return {
            transform: `translate(${sg * this.FAN_X[a]}px, ${this.FAN_Y[a]}px) rotate(${sg * this.FAN_DEG[a]}deg) scale(${this.FAN_SCALES[a]})`,
            z: String(10 - a), opacity: Math.abs(d) > this.FAN_SHOW ? '0' : '1', dark: this.FAN_DARKS[a]
        };
    },

    /** 扇のカードを並べる。回す時はどのカードも1つとなりの場所へ動き、外へ出たカードは片付ける */
    layoutFan(instant = false) {
        const fan = document.querySelector('#dressing-screen .dr-fan');
        const list = this.roster();
        if (!fan || !list.length) return;
        if (instant || !this._fan) { fan.innerHTML = ''; this._fan = new Map(); }
        const n = list.length, R = this.FAN_SHOW + 1;
        this._fan.forEach((el, k) => { if (Math.abs(k - this.fanAt) > R) { el.remove(); this._fan.delete(k); } });
        for (let k = this.fanAt - R; k <= this.fanAt + R; k++) {
            const d = k - this.fanAt, st = this.fanSlot(d);
            let el = this._fan.get(k);
            const apply = () => { el.style.transform = st.transform; el.style.zIndex = st.z; el.style.opacity = st.opacity; el.style.setProperty('--dark', String(st.dark)); };
            if (!el) {
                const c = list[((k % n) + n) % n];
                el = document.createElement('div');
                el.className = 'dr-fcard';
                el._k = k;
                const pid = 'drf' + (this._fid = (this._fid || 0) + 1);
                el.innerHTML = `<div class="preview-box no-dock" id="preview-${pid}"></div>`;   // 扇のカードは登場の動きなし
                el.style.transition = 'none';
                fan.appendChild(el);
                this._fan.set(k, el);
                apply();
                if (game && game.ui && game.ui.updatePreview) game.ui.updatePreview(pid, c.id);
                void el.offsetWidth;
                el.style.transition = '';
                el.addEventListener('click', () => {
                    if (this._swiped) return;
                    const dd = el._k - this.fanAt;
                    if (dd === 0) this.pickCenter(); else this.rotateFan(dd);
                });
            } else apply();
            el.style.pointerEvents = Math.abs(d) > this.FAN_SHOW ? 'none' : '';
            el.classList.toggle('is-center', d === 0);
            el.classList.toggle('is-side', d !== 0);
        }
    },

    rotateFan(step) {
        if (!step || this.phase !== 'pick') return;
        const dir = Math.sign(step);
        const fan = document.querySelector('#dressing-screen .dr-fan');
        const one = () => {
            this.fanAt += dir;
            this.layoutFan();
            if (typeof MenuNav !== 'undefined' && MenuNav.paintButtons) MenuNav.paintButtons(MenuNav.buttonsOf('dressing'));
        };
        clearTimeout(this._fanTimer);
        if (fan) fan.classList.toggle('fast', Math.abs(step) > 1);
        one();
        let left = Math.abs(step) - 1;
        const next = () => { if (left-- > 0) { one(); this._fanTimer = setTimeout(next, this.FAN_STEP_MS); } };
        if (left > 0) this._fanTimer = setTimeout(next, this.FAN_STEP_MS);
    },

    /** 戻る：直す段なら選ぶ段へ、選ぶ段ならタイトルへ */
    back() {
        if (this.phase === 'edit') this.showPick();
        else this.close();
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
        screen.querySelector('.dr-back').addEventListener('click', () => this.back());
        // 選ぶ段：ホイール・左右になぞるとカードを回す（なぞった後の「押した」ではカードを選ばない）
        screen.addEventListener('wheel', e => {
            if (this.phase !== 'pick') return;
            e.preventDefault();
            const now = performance.now();
            if (now - (this._wheelAt || 0) < 160 || Math.abs(e.deltaY) + Math.abs(e.deltaX) < 4) return;
            this._wheelAt = now;
            this.rotateFan((Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX) > 0 ? 1 : -1);
        }, { passive: false });
        screen.addEventListener('pointerdown', e => { this._swipe = this.phase === 'pick' ? { x: e.clientX, y: e.clientY } : null; this._swiped = false; });
        screen.addEventListener('pointerup', e => {
            const s = this._swipe; this._swipe = null;
            if (!s) return;
            const dx = e.clientX - s.x, dy = e.clientY - s.y;
            if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) {
                this._swiped = true;
                this.rotateFan(dx < 0 ? 1 : -1);
                setTimeout(() => { this._swiped = false; }, 0);
            }
        });
        // 力士選択の画面のドラッグ（顔を体にくっつける）が、この画面で動かないようにする
        screen.addEventListener('mousedown', e => e.stopPropagation());
        screen.addEventListener('pointerdown', e => e.stopPropagation());
        // カードの力士の上の装飾をドラッグして動かす
        screen.addEventListener('pointerdown', e => {
            const g = e.target.closest && e.target.closest('#preview-dress .acc-g');
            if (g) this.startMove(e, g);
        });
        // カードを押すと、カードを大きく見せる（装飾を動かした後の「押した」は除く）
        document.getElementById('preview-dress').addEventListener('click', e => {
            if (this._skipClick) return;
            // 顔を大きく出している間（装飾のタブ）は、背景の四角の中を押しても大きく見せない（装飾を置く所なので）
            const bg = this.tab === 'acc' && document.querySelector('#preview-dress .char-background');
            if (bg) { const r = bg.getBoundingClientRect(); if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) return; }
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
                ghost.style.backgroundImage = `url('${IconFace.path(d.img)}')`;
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
        // 登場の動き（カードに入ってくる動き：js/ui/card_dock.js）の途中だと位置がずれるので、終わってから測る
        if (aw._dock) {
            if (head.dataset.zoomWait) return;
            head.dataset.zoomWait = '1';
            aw._dock.then(() => { aw._dock = null; delete head.dataset.zoomWait; this.applyCardZoom(); });
            return;
        }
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
                add(true, true, faceBox(IconFace.path(d.img)), '通常', () => {});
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
        // 選ぶ段：左右で回し、決定で真ん中の力士に決める（戻るボタンを選んでいる時は戻る）
        if (this.phase === 'pick') {
            if (action === 'left' || action === 'right') { this.rotateFan(action === 'right' ? 1 : -1); return true; }
            if (action === 'confirm' && !document.querySelector('#dressing-screen .dr-back.nav-focus')) { this.pickCenter(); return true; }
            return false;
        }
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
