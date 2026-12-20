/**
 * スモチャン管理部屋（kanri/）
 *   スプシのデータを、スマホで見やすく直すための画面。
 *     ・仲間：値を直して「申請」→ 野口さんに LINE のグループに知らせが行く
 *     ・野口さん：そのまま「スプシに保存」できる。届いた申請を承認するとスプシに書き込まれる
 *     ・力士・景品・土俵は、直している値のままゲームと同じカードを見られる（../card.html）
 *
 *   裏方は、スプシに入れた Google Apps Script（server/kanri/kanri.gs）。そのURLを API_URL に入れる。
 *   API_URL が空の間は「お試し」：ゲームに焼き込んだデータ（../js/core/data_local.js）を読み、
 *   申請や保存はこの端末の中だけに残す（合言葉は admin で野口さん、member で仲間として動く）。
 */
// 遠隔（オンライン対戦）の仲介サーバー（server/signaling。js/core/config.js の ONLINE_SIGNAL_URL と同じ）。参加者の画面で使う
const SIGNAL_URL = 'https://sumocham-signal.leon-noguchi.workers.dev';
const API_URL = 'https://script.google.com/macros/s/AKfycbxoiHRwHwpfkqD1GA3ScxKP3FKi8sBigrAuA4oVRN7dDhOVhhifw_w4jbpGlesjvMnf/exec';

// ---------------------------------------------------------------
// 表ごとの見せ方
// ---------------------------------------------------------------
const STAT = { kind: 'num', min: 1, max: 10 };
// 引継ぎコードのお知らせの文の初め（ゲームの js/core/cloud_save.js の KEEP_MAIL と同じ文。{引継ぎコード} はゲームがその人のコードに置き換える）
const KEEP_MAIL = {
    'ID': 'keep-code', '送信': 'FALSE', '件名': '引継ぎコードのお知らせ',
    '本文': '部屋名の登録ありがとうございます。\n'
        + '機種を変える時などに、ドスコイン・ちゃんこの素・持ち物・入門した力士・部屋名・番付を別の端末へ移すための「引継ぎコード」をお送りします。\n\n'
        + '引継ぎコード\n{引継ぎコード}\n\n'
        + '新しい端末で「設定 → データの引継ぎ → この端末へ受け取る」から入れてください。\n'
        + 'このコードは、設定の「データの引継ぎ」からもいつでも確かめられます。\n\n'
        + 'コードを知っている人は、あなたのデータを持って行けてしまいます。人には教えないでください。\n'
        + '一度使うと、新しいコードに変わります。'
};
const SHEET_UI = {
    CHARS: {
        title: '力士', icon: '力', card: true, nameCol: '名前', square: true,
        // 新しく足す時の初めの値（能力は全部5）
        defaults: () => ({ 'チカラ': '5', 'ギジュツ': '5', 'ハヤサ': '5', 'タイリョク': '5', 'キモチ': '5', 'ギャクテン': '5' }),
        sub: r => [r['タイプ'], r['カテゴリ']].filter(Boolean).join('・'),
        thumb: r => r['画像ファイル'] ? imgUrl('faces/' + r['画像ファイル']) : '',
        right: r => r['どすこいパワー'] ? `<b>${esc(r['どすこいパワー'])}</b><small>つよさ</small>` : '',
        groups: [
            ['能力', ['チカラ', 'ギジュツ', 'ハヤサ', 'タイリョク', 'キモチ', 'ギャクテン', 'どすこいパワー', 'コスト']],
            ['技能', ['技能名', 'ルビ', '技能説明', '技能ロジック']],
            ['種類', ['タイプ', '思考', 'カテゴリ']],
            ['名前・見た目', ['ID', '名前', '画像ファイル', '特殊スキンファイル', '音声ファイル', '肌の色', '衣装', '身長', '身長スコア', '体重', '体重スコア']]
        ],
        fields: {
            'チカラ': STAT, 'ギジュツ': STAT, 'ハヤサ': STAT, 'タイリョク': STAT, 'キモチ': STAT, 'ギャクテン': STAT,
            '身長スコア': { kind: 'num', min: 1, max: 5 }, '体重スコア': { kind: 'num', min: 1, max: 6 },
            'コスト': { kind: 'num', min: 0, max: 20 }, 'どすこいパワー': { kind: 'num', min: 0, max: 99 },
            'タイプ': { kind: 'select', options: ['パワー', 'テクニック', 'スピード', 'バランス'] },
            '思考': { kind: 'select', options: ['素直', '力押し', '技狙い', '変則'] },
            'カテゴリ': { kind: 'select', options: ['現役', 'レジェンド', 'ドリーム'] },
            '肌の色': { kind: 'color' },
            '衣装': { kind: 'select', options: ['', '女性'], labels: { '': 'ふつう' } },
            '技能説明': { kind: 'area' }, '技能ロジック': { kind: 'area', label: '技能ロジック（非公開情報）' }
        }
    },
    GOODS: {
        title: '景品', icon: '景', card: true, nameCol: '装飾名',
        sub: r => [r['レアリティ'], r['装飾タイプ']].filter(Boolean).join('・'),
        plain: true,   // 絵だけ（枠なし）
        thumb: r => goodsImg(r),
        fields: {
            'レアリティ': { kind: 'select', options: ['1-極', '2-特上', '3-上', '4-並'] },
            '装飾タイプ': { kind: 'select', options: ['装飾', 'まわし', '特殊スキン'] },
            '配置': { kind: 'num', min: 0, max: 99 },
            '説明': { kind: 'area' }
        }
    },
    STAGES: {
        title: '土俵', icon: '土', card: true, nameCol: 'ステージ名', square: 'jacket',
        sub: r => r['タイプ'] || '',
        thumb: r => (r['ステージ画像ファイル'] || r['ステー時画像ファイル']) ? imgUrl('card/' + (r['ステージ画像ファイル'] || r['ステー時画像ファイル'])) : '',
        fields: { 'タイプ': { kind: 'select', options: ['マジメ', 'バラエティ'] }, '説明': { kind: 'area' } }
    },
    BGM: {
        title: '曲', icon: '曲', nameCol: '曲名', square: 'jacket',
        sub: r => [albumOf(r['アルバムID'])['アルバム名'], r['ファイル名']].filter(Boolean).join('・'),
        // 曲の絵は、その曲のアルバムのジャケット
        thumb: r => jacketImg(albumOf(r['アルバムID'])),
        fields: {
            'アルバムID': { kind: 'select', label: 'アルバム', dyn: () => {
                const al = Data.sheets.ALBUMS ? Data.rows('ALBUMS').map(x => ({ id: String(Draft.value('ALBUMS', x.row, 'ID')).trim(), name: Draft.value('ALBUMS', x.row, 'アルバム名') })).filter(a => a.id) : [];
                return { options: ['', ...al.map(a => a.id)], labels: Object.assign({ '': '未定' }, ...al.map(a => ({ [a.id]: a.name || a.id }))) };
            } }
        }
    },
    ALBUMS: {
        title: 'アルバム', icon: '盤', nameCol: 'アルバム名', square: 'jacket',
        sub: r => r['カテゴリ'] || '',
        thumb: r => jacketImg(r),
        fields: {}
    },
    MAIL: {
        title: 'お手紙', icon: '手', nameCol: '件名', mark: '✉',
        // ID が keep-code の行は、引継ぎコードのお知らせの文（部屋名を登録した人に、ゲームが届ける。送信のチェックは使わない）
        sub: r => String(r['ID'] || '').trim() === 'keep-code' ? '引継ぎコードのお知らせ（部屋名を登録した人に届く）' : [r['送信'] === 'TRUE' ? '届ける' : '止めている', (r['開始日'] || r['終了日']) ? `${r['開始日'] || ''}〜${r['終了日'] || ''}` : ''].filter(Boolean).join('・'),
        defaults: () => {
            const d = new Date(), z = n => String(n).padStart(2, '0');
            return { 'ID': `mail_${String(d.getFullYear()).slice(2)}${z(d.getMonth() + 1)}${z(d.getDate())}_${z(d.getHours())}${z(d.getMinutes())}`, '送信': 'FALSE' };
        },
        // 送る・止めるは野口さんがスプシで決める（初めは止める）。景品は ID ではなく文章で書いてもらい、ID は野口さんが入れる
        hide: ['送信', '景品ID'],
        groups: [
            ['手紙', ['件名', '本文']],
            ['プレゼント', ['ドスコイン', 'ちゃんこの素', '景品内容（メモ）']],
            ['届ける期間', ['開始日', '終了日']],
            ['そのほか', ['ID']]
        ],
        fields: {
            '送信': { kind: 'select', options: ['TRUE', 'FALSE'], labels: { 'TRUE': '届ける', 'FALSE': '止める' } },
            '本文': { kind: 'area', rows: 6 }, '景品内容（メモ）': { kind: 'area' },
            'ドスコイン': { kind: 'num', min: 0, max: 999999, step: 100 }, 'ちゃんこの素': { kind: 'num', min: 0, max: 99999, step: 10 },
            '開始日': { kind: 'date' }, '終了日': { kind: 'date' }
        }
    }
};
const TABS = [
    { id: 'CHARS', label: '力士' }, { id: 'GOODS', label: '景品' }, { id: 'STAGES', label: '土俵' },
    { id: 'MUSIC', label: '曲' }, { id: 'MAIL', label: '手紙' }, { id: 'REQ', label: '申請' },
    { id: 'USERS', label: '参加者', admin: true }   // ゲームを開いた人（野口さんだけ）
];

// ---------------------------------------------------------------
// 力士の顔の背景：ゲームの力士選択のマスと同じ重ね方（js/core/config.js の charBgFiles・charTypeAssets・js/ui/ui.js の renderCharGrid）
//   上から 専用背景（faces/背景画像 か faces/bs_顔のファイル名。無ければ透ける）→ タイプ別の背景。レジェンド・ドリームは地を白に
// ---------------------------------------------------------------
function faceBgStyle(r) {
    const img = String(r['画像ファイル'] || '').trim();
    const legend = r['カテゴリ'] === 'レジェンド';
    const type = String(r['タイプ'] || '').replace('ギジュツ', 'テクニック');
    const files = [];
    const own = String(r['背景画像'] || '').trim();
    if (own) files.push(own.includes('/') ? own : 'faces/' + own);
    // 専用背景は無い力士が多い。絵の一覧（assets/img/thumbs/list.js）に無ければ読みに行かない（無い絵を毎回探さないように）
    else if (img && (!window.KANRI_THUMBS || KANRI_THUMBS.has('faces/bs_' + img.replace(/\.(jpe?g)$/i, '.png')))) files.push('faces/bs_' + img);
    const T = { 'パワー': 'power', 'スピード': 'speed', 'テクニック': 'tech', 'バランス': 'balance' };
    const t = Object.keys(T).find(k => type.includes(k));
    if (t) files.push(`card/bg_${T[t]}${legend ? '_legend' : ''}.png`);
    const white = legend || r['カテゴリ'] === 'ドリーム';
    return (files.length ? `background-image:${files.map(f => `url('${imgUrl(f)}')`).join(', ')};` : '') + (white ? 'background-color:#fff;' : '');
}

// 景品の絵：スプシの画像ファイル名。まわしで空なら、ゲームと同じく作っておいた goods_maw_<色>.png（js/room/dressing.js の MAW_FILE）
const MAW_FILE = { '赤': 'red', '橙': 'orange', '黄': 'yellow', '緑': 'green', '水': 'aqua', '青': 'blue', '紺': 'navy', '桃': 'pink',
    '黒': 'black', '白': 'white', '金': 'gold', '銀': 'silver', 'ゼブラ': 'zebra',
    '茶': 'brown', '朱': 'vermilion', '藍': 'indigo', '若草': 'wakakusa', '山吹': 'yamabuki', '灰': 'gray',
    '銅': 'copper', 'プラチナ': 'platinum', '虹': 'rainbow', '市松': 'checker', '豹': 'leopard', '迷彩': 'camo',
    '水玉': 'dots', '桜': 'sakura', '青海波': 'seigaiha', '炎': 'flame', '稲妻': 'thunder', '唐草': 'karakusa', '星': 'star' };
function goodsImg(r) {
    const file = String(r['画像ファイル名'] || '').trim();
    // 化粧まわし（まわしで画像ファイル名がある物）：化粧まわし全体の絵（tools/make_kesho_art.js が作る）があればそれ
    const kesho = 'goods/kesho/' + file.replace(/\.(jpe?g|webp)$/i, '.png');
    if (file && /^(化粧)?まわし$/.test(String(r['装飾タイプ'] || '').trim()) && window.KANRI_THUMBS && KANRI_THUMBS.has(kesho)) return imgUrl(kesho);
    if (file) return imgUrl('goods/' + file);
    if (String(r['装飾タイプ'] || '').trim() !== 'まわし') return '';
    const name = String(r['装飾名'] || '').trim();
    const m = name.match(/[（(]([^）)]+)[）)]/);
    const key = MAW_FILE[m ? m[1].trim() : name];
    return key ? imgUrl(`goods/goods_maw_${key}.png`) : '';
}

/**
 * 一覧に出す絵の場所（assets/img/ から）。小さい絵（サムネ）があればそちらを読む（元の絵は1枚数百KB・一覧では40ほどの大きさ）
 *   サムネは tools/make_thumbs.ps1 が作り、作った絵の一覧を assets/img/thumbs/list.js に書く。無い絵は元の絵
 */
function imgUrl(sub) {
    const t = String(sub).replace(/\.(jpe?g)$/i, '.png');
    return (!imgUrl.full && window.KANRI_THUMBS && KANRI_THUMBS.has(t)) ? '../assets/img/thumbs/' + t : '../assets/img/' + sub;
}
/** 小さい絵ではなく元の大きさの絵の場所を返す（直す画面の「画像」で大きく見せる時） */
function fullImg(fn) {
    imgUrl.full = true;
    try { return fn(); } finally { imgUrl.full = false; }
}

// 管理者がスプシで決める欄（ID・画像や音のファイル・サンプル・配置・最終更新日）。管理部屋では直せない（最終更新日だけは画面の下に見るだけで出す）
function adminOnly(col) {
    return ['ID', 'サンプル', '配置', '特殊スキンファイル', '音声ファイル', '最終更新日'].includes(col) || /画像ファイル|ファイル名/.test(col);
}

// ---------------------------------------------------------------
// スプシの数式を、アプリの中で計算する（式の読み方は kanri/formula.js）
//   読み込んだ時に、今ある行を全部計算してスプシの表示と比べ、全部合った列だけを使う（違えばスプシに計算を頼む）
// ---------------------------------------------------------------
const Calc = {
    m: {},
    reset() { this.m = {}; },
    /** 表の中の値を、計算に使う形に（数・真偽・文字） */
    val(s) {
        s = String(s ?? '');
        if (s === '') return '';
        if (/^(TRUE|FALSE)$/.test(s)) return s === 'TRUE';
        const n = Number(s.replace(/,/g, ''));
        return Number.isFinite(n) && /^[-+\d.,eE%]+$/.test(s) ? n : s;
    },
    build(sheet) {
        if (this.m[sheet]) return this.m[sheet];
        const sh = Data.sheets[sheet], out = { cols: {} };
        this.m[sheet] = out;
        if (typeof Formula === 'undefined' || !sh || !sh.r1c1) return out;
        const head = Data.head(sheet), V = sh.values;
        const asts = {};
        const compile = f => { if (!(f in asts)) { try { asts[f] = Formula.compile(f); } catch (e) { asts[f] = null; } } return asts[f]; };
        Object.entries(sh.r1c1).forEach(([col, list]) => {
            const c = head.indexOf(col) + 1;
            if (!c) return;
            // 新しい行に使う式：いちばん多い式
            const count = {};
            list.forEach(f => { if (f) count[f] = (count[f] || 0) + 1; });
            const tpl = Object.keys(count).sort((a, b) => count[b] - count[a])[0] || '';
            // スプシの表示の小数の桁（数の書式で丸めて見せている時、例：69.28… → 69）。今ある行の表示から読む
            let dec = null;
            for (let i = 1; i < V.length; i++) {
                if (!list[i]) continue;
                const w = String(V[i][c - 1] ?? '');
                if (!/^-?\d+(\.\d+)?$/.test(w)) continue;
                dec = Math.max(dec ?? 0, (w.split('.')[1] || '').length);
            }
            out.cols[col] = { c, list, tpl, dec, ok: !!tpl && !!compile(tpl) };
        });
        // 確かめ：今ある行を全部計算して、スプシの表示と比べる
        Object.entries(out.cols).forEach(([col, info]) => {
            if (!info.ok) return;
            for (let i = 1; i < V.length; i++) {
                const f = info.list[i];
                if (!f) continue;
                const ast = compile(f);
                if (!ast) { info.ok = false; break; }
                let got;
                try { got = this.show(info, Formula.evaluate(ast, i + 1, info.c, (r, cc) => this.val((V[r - 1] || [])[cc - 1]), V.length, head.length)); }
                catch (e) { got = e instanceof Formula.Unsupported ? null : '#'; }
                const want = String(V[i][info.c - 1] ?? '');
                if (got === null || (got === '#' ? !want.startsWith('#') : got !== want)) { info.ok = false; info.miss = { row: i + 1, got, want }; break; }
            }
        });
        out.compile = compile;
        return out;
    },
    /** 結果を、その列のスプシの表示と同じ桁に */
    show(info, v) {
        if (typeof v === 'number' && info.dec !== null) {
            const f = Math.pow(10, info.dec);
            v = Math.sign(v) * Math.round(Math.abs(v) * f + 1e-9) / f;
        }
        return Formula.show(v);
    },
    /** 直している行の数式の結果 { values:{列:値}, all:全部アプリで出せたか }。数式の列が無ければ null */
    row(sheet, row, isAdd) {
        const b = this.build(sheet);
        const cols = Object.keys(b.cols);
        if (!cols.length) return null;
        const sh = Data.sheets[sheet], V = sh.values, head = Data.head(sheet);
        const at = isAdd ? V.length + 1 : row;   // 足した行は、表の一番下の次の行として計算する
        const formulaOf = col => { const info = b.cols[col]; return info ? (isAdd ? info.tpl : info.list[row - 1]) : ''; };
        const memo = {}, busy = {};
        const get = (r, c) => {
            if (r !== at) return this.val((V[r - 1] || [])[c - 1]);
            const col = head[c - 1];
            const f = formulaOf(col);
            if (!f) return this.val(Draft.value(sheet, row, col));
            if (col in memo) return memo[col];
            if (busy[col]) throw new Formula.Unsupported('ぐるぐる回る式');
            busy[col] = true;
            const ast = b.compile(f);
            if (!ast) throw new Formula.Unsupported('使えない式');
            memo[col] = Formula.evaluate(ast, at, c, get, V.length + (isAdd ? 1 : 0), head.length);
            busy[col] = false;
            return memo[col];
        };
        const values = {};
        let all = true;
        cols.forEach(col => {
            const info = b.cols[col], f = formulaOf(col);
            if (!f) return;   // この行は数式でない（値を手で入れてある）
            if (!info.ok) { all = false; return; }
            try { values[col] = this.show(info, get(at, info.c)); }
            catch (e) { if (e instanceof Formula.Unsupported) all = false; else values[col] = '#ERROR!'; }
        });
        return { values, all };
    }
};

/** 探す時の比べ方：カタカナはひらがなに、英字は小文字に、空白は無視 */
function norm(v) {
    return String(v ?? '').toLowerCase().replace(/[\u30a1-\u30f6]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0x60)).replace(/\s+/g, '');
}

// アルバムのジャケット（曲はアルバムID でアルバムを引く。直している途中の値も見る）
function jacketImg(a) { const f = String((a && a['ジャケット画像ファイル名']) || '').trim(); return f ? imgUrl('albums/' + f) : ''; }
function albumOf(id) {
    id = String(id || '').trim();
    if (!id || !Data.sheets || !Data.sheets.ALBUMS) return {};
    const hit = Data.rows('ALBUMS').find(x => String(Draft.value('ALBUMS', x.row, 'ID')).trim() === id);
    return hit ? Object.fromEntries(Object.keys(hit.obj).map(k => [k, Draft.value('ALBUMS', hit.row, k)])) : {};
}

// ---------------------------------------------------------------
// 小物
// ---------------------------------------------------------------
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

function splitCSV(text) {
    const rows = []; let row = [], cell = '', q = false;
    const s = String(text).replace(/\r\n?/g, '\n').trim();
    for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (q) {
            if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; }
            else cell += c;
        } else if (c === '"') q = true;
        else if (c === ',') { row.push(cell); cell = ''; }
        else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
        else cell += c;
    }
    row.push(cell); rows.push(row);
    return rows;
}
function toCSV(values) {
    return values.map(r => r.map(v => {
        v = String(v ?? '');
        return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    }).join(',')).join('\n');
}

function toast(msg, bad = false) {
    const t = $('#k-toast');
    t.textContent = msg;
    t.classList.toggle('bad', bad);
    t.classList.remove('show'); void t.offsetWidth; t.classList.add('show');
}

// ---------------------------------------------------------------
// 自分（名前・合言葉・役割）と、直している途中の下書き
// ---------------------------------------------------------------
const Me = {
    KEY: 'sumocham-kanri-me',
    get() { try { return JSON.parse(localStorage.getItem(this.KEY)) || {}; } catch (e) { return {}; } },
    set(v) { localStorage.setItem(this.KEY, JSON.stringify(Object.assign(this.get(), v))); },
    get isAdmin() { return this.get().role === 'admin'; }
};

const Draft = {
    KEY: 'sumocham-kanri-draft',
    // { cells: { 'CHARS|5|チカラ': { sheet, row, col, before, after, label } }, adds: [ { sheet, values, label } ],
    //   calc: { 'CHARS|5': { どすこいパワー: '70', … } } … 直した行の数式の結果（スプシで計算させた物） }
    d: null,
    load() { try { this.d = JSON.parse(localStorage.getItem(this.KEY)) || null; } catch (e) { this.d = null; } if (!this.d) this.d = { cells: {}, adds: [] }; if (!this.d.calc) this.d.calc = {};
        // 管理部屋で扱わなくなった表（設定値など）の下書きは捨てる
        Object.keys(this.d.cells).forEach(k => { if (!SHEET_UI[this.d.cells[k].sheet]) delete this.d.cells[k]; });
        this.d.adds = this.d.adds.filter(a => SHEET_UI[a.sheet]);
    },
    save() { localStorage.setItem(this.KEY, JSON.stringify(this.d)); App.paintDraftBar(); },
    clear() { this.d = { cells: {}, adds: [], calc: {} }; this.save(); },
    count() { return Object.keys(this.d.cells).length + this.d.adds.length; },
    key(sheet, row, col) { return `${sheet}|${row}|${col}`; },
    /** 値を直す（元の値に戻したら下書きから消す） */
    setCell(sheet, row, col, after) {
        const add = this.addOf(sheet, row);
        if (add) { add.values[col] = after; add.label = add.values[SHEET_UI[sheet].nameCol] || add.label; this.save(); return; }
        const before = Data.raw(sheet, row, col);
        const k = this.key(sheet, row, col);
        if (String(after) === String(before)) delete this.d.cells[k];
        else this.d.cells[k] = { op: 'set', sheet, row, col, before, after: String(after), label: Data.label(sheet, row) };
        this.save();
    },
    /** 直した後の値（下書きがあればそれ） */
    value(sheet, row, col) {
        const calc = this.d.calc[sheet + '|' + row];
        if (calc && calc[col] !== undefined && Data.isFormula(sheet, col)) return calc[col];
        const add = this.addOf(sheet, row);
        if (add) return add.values[col] ?? '';
        const c = this.d.cells[this.key(sheet, row, col)];
        return c ? c.after : Data.raw(sheet, row, col);
    },
    /** 足した行（tempRow はアプリの中だけの仮の行番号） */
    addOf(sheet, row) { return this.d.adds.find(a => a.sheet === sheet && a.tempRow === row) || null; },
    newTempRow() { return Math.max(100000, ...this.d.adds.map(a => a.tempRow)) + 1; },
    /** 足した行をやめる（その行の計算の結果も捨てる） */
    dropAdds(test) {
        this.d.adds = this.d.adds.filter(a => { if (!test(a)) return true; delete this.d.calc[a.sheet + '|' + a.tempRow]; return false; });
        this.save();
    },
    changed(sheet, row, col) { return !!this.d.cells[this.key(sheet, row, col)]; },
    rowChanged(sheet, row) { return Object.values(this.d.cells).some(c => c.sheet === sheet && c.row === row); },
    changes() {
        return [...Object.values(this.d.cells), ...this.d.adds.map(a => ({ op: 'add', sheet: a.sheet, values: a.values, label: a.values[SHEET_UI[a.sheet].nameCol] || '（新しい行）' }))];
    }
};

// ---------------------------------------------------------------
// データ（スプシ）とのやり取り
// ---------------------------------------------------------------
const Data = {
    sheets: null,   // { CHARS: { title, values: [[見出し…], [行…]…], formulaCols: [] } }
    demo: !API_URL,

    CACHE_KEY: 'sumocham-kanri-cache',
    /** fresh：裏方が覚えている表を使わず、スプシから読み直す（「最新のスプシを取り込む」） */
    async load(fresh = false) {
        if (this.demo) this.sheets = await Demo.data();
        else {
            // 中身は合言葉を知っている人にだけ見せる（POST で合言葉を付けて読む）
            const j = await this.post({ action: 'data', fresh });
            if (!j.ok) throw new Error(j.error || '読み込めませんでした');
            this.sheets = j.sheets;
            Calc.reset();
            try { localStorage.setItem(this.CACHE_KEY, JSON.stringify(j.sheets)); } catch (e) { /* 覚えられなくても動く */ }
        }
    },
    /** この端末に覚えておいた前の表（開いた時にすぐ見せて、後ろで読み直す） */
    cached() {
        if (this.demo) return false;
        try { const v = JSON.parse(localStorage.getItem(this.CACHE_KEY) || 'null'); if (v && v.CHARS) { this.sheets = v; return true; } } catch (e) { /* 無ければ読む */ }
        return false;
    },
    head(sheet) { return (this.sheets[sheet].values[0] || []).map(h => String(h).trim()); },
    /** 見出しの行を除いた行（row はシートの行番号＝配列の位置+1） */
    rows(sheet) {
        const v = this.sheets[sheet].values, head = this.head(sheet);
        return v.slice(1).map((r, i) => ({ row: i + 2, obj: Object.fromEntries(head.map((h, c) => [h, r[c] ?? ''])) }))
            .filter(x => Object.entries(x.obj).some(([h, s]) => !this.isFormula(sheet, h) && !['', 'FALSE'].includes(String(s).trim())));
    },
    raw(sheet, row, col) {
        const c = this.head(sheet).indexOf(col);
        const r = this.sheets[sheet].values[row - 1];
        return c >= 0 && r ? String(r[c] ?? '') : '';
    },
    label(sheet, row) {
        const ui = SHEET_UI[sheet];
        return this.raw(sheet, row, ui.nameCol) || `${row}行目`;
    },
    isFormula(sheet, col) { return (this.sheets[sheet].formulaCols || []).includes(col); },

    async post(body) {
        const me = Me.get();
        body = Object.assign({ key: me.key, name: me.name }, body);
        if (this.demo) return Demo.post(body);
        const res = await fetch(API_URL, { method: 'POST', body: JSON.stringify(body) });   // text/plain（事前確認なし）
        return res.json();
    },

    /** 下書きを当てた表（カードを描く時に、ゲームへそのまま渡す CSV）。previewRow は見る行（足した行なら tempRow） */
    draftedCSV(sheet, previewRow) {
        const v = this.sheets[sheet].values.map(r => r.slice());
        const head = this.head(sheet);
        Object.values(Draft.d.cells).filter(c => c.sheet === sheet).forEach(c => {
            const ci = head.indexOf(c.col);
            if (ci >= 0 && v[c.row - 1]) v[c.row - 1][ci] = c.after;
        });
        Object.entries(Draft.d.calc).forEach(([k, vals]) => {
            const [sh, row] = k.split('|');
            if (sh !== sheet || !v[row - 1]) return;
            Object.entries(vals).forEach(([col, x]) => { const ci = head.indexOf(col); if (ci >= 0) v[row - 1][ci] = x; });
        });
        Draft.d.adds.filter(a => a.sheet === sheet).forEach(a => {
            v.push(head.map(h => Draft.value(sheet, a.tempRow, h)));
            if (a.tempRow === previewRow) previewRow = v.length;   // 足した行は、表の最後に付けた行
        });
        // ID が空の行（準備中・追加した行）を見る時は、仮の ID を入れてカードにする
        let id = null;
        const idc = head.indexOf('ID');
        if (idc >= 0 && previewRow && v[previewRow - 1]) {
            id = String(v[previewRow - 1][idc] ?? '').trim();
            if (id === '') { id = '9999'; v[previewRow - 1][idc] = id; }
        }
        return { csv: toCSV(v), id };
    }
};

// ---------------------------------------------------------------
// お試し（API_URL が空の時）：ゲームのデータを読み、申請・保存はこの端末に残す
// ---------------------------------------------------------------
const Demo = {
    KEY: 'sumocham-kanri-demo',
    st() { try { return JSON.parse(localStorage.getItem(this.KEY)) || { requests: [], saved: {} }; } catch (e) { return { requests: [], saved: {} }; } },
    put(s) { localStorage.setItem(this.KEY, JSON.stringify(s)); },
    async data() {
        if (typeof LOCAL_CSV === 'undefined') {
            await new Promise((ok, ng) => { const s = document.createElement('script'); s.src = '../js/core/data_local.js'; s.onload = ok; s.onerror = ng; document.head.appendChild(s); });
        }
        const titles = { CHARS: '力士', GOODS: '景品', STAGES: '土俵', BGM: '曲', ALBUMS: 'アルバム', MAIL: 'お手紙' };
        const out = {};
        const saved = this.st().saved;
        Object.keys(titles).forEach(k => {
            const values = splitCSV(LOCAL_CSV[k] || '');
            (saved[k] || []).forEach(c => {
                if (c.op === 'add') { values.push(values[0].map(h => c.values[h.trim()] ?? '')); return; }
                const ci = values[0].map(h => h.trim()).indexOf(c.col);
                if (ci >= 0 && values[c.row - 1]) values[c.row - 1][ci] = c.after;
            });
            out[k] = { title: titles[k], values, formulaCols: [] };
        });
        return out;
    },
    apply(changes) {
        const s = this.st();
        changes.forEach(c => { (s.saved[c.sheet] = s.saved[c.sheet] || []).push(c); });
        this.put(s);
    },
    async post(b) {
        const role = b.key === 'admin' ? 'admin' : b.key === 'member' ? 'member' : null;
        if (!role) return { ok: false, error: '合言葉が違います（お試しでは admin か member）' };
        const s = this.st();
        const now = new Date();
        const stamp = `${now.getFullYear()}/${now.getMonth() + 1}/${now.getDate()} ${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}`;
        switch (b.action) {
            case 'whoami': return { ok: true, role };
            case 'requests': return { ok: true, requests: s.requests.slice().reverse() };
            case 'tasks': return { ok: true, tasks: (s.tasks || []).slice().reverse() };
            case 'task':
                if (role !== 'admin') return { ok: false, error: '作業を頼めるのは野口さんだけです' };
                (s.tasks = s.tasks || []).push({ id: 'demo-t' + Date.now(), at: stamp, name: b.name || '野口', status: '依頼中', title: b.title || '', text: b.text || '', who: b.who || '' });
                this.put(s); return { ok: true };
            case 'taskdone': {
                const t = (s.tasks || []).find(x => x.id === b.id);
                if (!t) return { ok: false, error: '作業依頼が見つかりません' };
                if (t.status !== '依頼中') return { ok: false, error: 'この作業はもう「' + t.status + '」です' };
                t.status = '完了'; t.doneBy = b.name || '名無し'; t.doneAt = stamp; t.doneNote = b.note || ''; this.put(s);
                return { ok: true };
            }
            case 'taskdel':
                if (role !== 'admin') return { ok: false, error: '作業依頼を消すのは野口さんだけです' };
                s.tasks = (s.tasks || []).filter(x => x.id !== b.id); this.put(s); return { ok: true };
            case 'submit':
                s.requests.push({ id: 'demo-' + Date.now(), at: stamp, name: b.name || '名無し', status: '申請中', title: b.title || '', changes: b.changes, memo: b.memo || '' });
                this.put(s);
                return { ok: true };
            case 'apply':
                if (role !== 'admin') return { ok: false, error: '直接の書き込みは野口さんだけです' };
                this.apply(b.changes); return { ok: true };
            case 'withdraw': {
                const r = s.requests.find(x => x.id === b.id);
                if (!r) return { ok: false, error: '申請が見つかりません' };
                if (r.status !== '申請中') return { ok: false, error: 'この申請はもう「' + r.status + '」です' };
                if (role !== 'admin' && r.name !== b.name) return { ok: false, error: '取り消せるのは出した人だけです' };
                r.status = '取り消し'; r.doneAt = stamp; this.put(s);
                return { ok: true };
            }
            case 'purge': {
                if (role !== 'admin') return { ok: false, error: '申請を消すのは野口さんだけです' };
                const before = s.requests.length;
                s.requests = s.requests.filter(x => !(b.ids.includes(x.id) && x.status === '取り消し'));
                this.put(s);
                return { ok: true, deleted: before - s.requests.length };
            }
            case 'approve': case 'reject': {
                if (role !== 'admin') return { ok: false, error: '野口さんだけです' };
                const r = s.requests.find(x => x.id === b.id);
                if (!r) return { ok: false, error: '申請が見つかりません' };
                if (b.action === 'approve') {
                    const conflicts = r.changes.filter(c => c.op === 'set' && String(Data.raw(c.sheet, c.row, c.col)) !== String(c.before))
                        .map(c => ({ label: c.label, col: c.col, before: c.before, now: Data.raw(c.sheet, c.row, c.col), after: c.after }));
                    if (conflicts.length && !b.force) return { ok: false, conflict: true, conflicts, error: '申請の後にスプシが変わっています' };
                    this.st(); this.apply(r.changes);
                    const s2 = this.st(); const r2 = s2.requests.find(x => x.id === b.id);
                    r2.status = '承認'; r2.doneAt = stamp; r2.doneNote = b.note || ''; this.put(s2);
                } else {
                    r.status = '却下'; r.doneAt = stamp; r.doneNote = b.reason || ''; this.put(s);
                }
                return { ok: true };
            }
        }
        return { ok: false, error: '知らない操作です' };
    }
};

// ---------------------------------------------------------------
// 画面
// ---------------------------------------------------------------
const App = {
    view: null,      // { tab, row? }
    stack: [],
    requests: null,

    async start() {
        // 画面の本当の高さ（iPhone のホーム画面から開いた時、CSS の 100% が短くなるのを避ける。kanri.css の --app-h）
        const setH = () => {
            const full = navigator.standalone && screen.height > window.innerHeight && Math.abs(screen.width - window.innerWidth) < 2 ? screen.height : window.innerHeight;
            document.documentElement.style.setProperty('--app-h', full + 'px');
        };
        setH();
        window.addEventListener('resize', setH);
        window.addEventListener('orientationchange', () => setTimeout(setH, 300));
        Draft.load();
        this.paintTabs();
        $('#k-back').onclick = () => this.back();
        $('#k-me').onclick = () => this.openMe();
        $('#k-draftbtn').onclick = () => this.openReview();
        $('#k-sheet .k-sheet-dim').onclick = () => this.closeSheet();
        $('#k-card .k-card-dim').onclick = $('#k-card .k-card-close').onclick = () => this.closeCard();
        window.addEventListener('message', e => this.onCardMessage(e));
        window.addEventListener('popstate', () => { if (this.stack.length) this.back(true); });
        const me = Me.get();
        if (!me.name || !me.key || !me.role) return this.showLogin();
        this.enter();
    },

    /** 入った後：スプシを読んで一覧を出す（合言葉が変わっていたら入り口に戻す） */
    async enter() {
        document.body.classList.remove('k-out');
        this.paintTabs();
        // 前の通知のリンク（…#req=）から開いた時だけ、その申請を出す。印は消す（ホーム画面に置いたアイコンに残って、毎回 申請に飛ばないように）
        const m = location.hash.match(/req=([\w-]+)/);
        if (location.hash) history.replaceState(null, '', location.pathname + location.search);
        const first = { tab: m ? 'REQ' : 'CHARS', openReq: m ? m[1] : null };
        this.stack = [];
        // 前に読んだ表があれば、すぐ見せて、後ろで読み直す
        const had = Data.cached();
        if (had) { this.paintDraftBar(); this.go(first); }
        else $('#k-main').innerHTML = '<div class="k-loading">読み込んでいます…</div>';
        this.preloadCard();
        try { await Data.load(); }
        catch (e) {
            if (/合言葉/.test(e.message)) { Me.set({ role: null }); localStorage.removeItem(Data.CACHE_KEY); Data.sheets = null; return this.showLogin(); }
            if (had) { toast('スプシを読み直せませんでした（前に読んだ値を出しています）', true); return; }
            $('#k-main').innerHTML = `<div class="k-empty">スプシを読めませんでした。<br>${esc(e.message)}</div>`; return;
        }
        // 直している途中（1行の画面）は、打っている欄が消えないよう描き直さない
        if (!had) { this.paintDraftBar(); this.go(first); }
        else if (!this.view.row && !['REQ', 'USERS'].includes(this.view.tab)) this.paintKeepFind();
    },

    /** 描き直す。探す欄に打っている途中なら、その欄と文字の位置を戻す（キーボードが閉じないように） */
    paintKeepFind() {
        const a = document.activeElement;
        const sh = a && a.classList.contains('k-find') ? a.dataset.sheet : null, pos = sh ? a.selectionStart : 0;
        this.paint();
        const n = sh && $(`#k-main .k-find[data-sheet="${sh}"]`);
        if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) { /* 位置が戻せなくても探せる */ } }
    },

    /** カードの画面（ゲーム）を先に読み込んでおく（「カードを見る」を押してから読み始めると遅いので） */
    preloadCard() {
        const f = $('#k-card-iframe');
        if (!f.src) f.src = '../card.html';
    },

    /** 入り口：名前と合言葉が合うまで、中身は何も見せない */
    showLogin() {
        document.body.classList.add('k-out');
        $('#k-main').innerHTML = '';
        let el = $('#k-login');
        if (!el) { el = document.createElement('div'); el.id = 'k-login'; document.body.appendChild(el); }
        const me = Me.get();
        el.innerHTML = `<div class="k-login-box">
            <h1 class="k-login-title">スモチャン管理部屋</h1>
            ${Data.demo ? '<div class="k-demo">お試し中：合言葉は admin（野口さん）か member（仲間）</div>' : ''}
            <label class="k-lbl">名前</label><input class="k-in k-login-name" value="${esc(me.name || '')}" maxlength="20" autocomplete="off">
            <label class="k-lbl">合言葉</label><input class="k-in k-login-key" type="text" autocomplete="off" autocapitalize="off" spellcheck="false">
            <button class="k-btn k-btn-main k-login-ok">入る</button></div>`;
        el.hidden = false;
        const go = async () => {
            const name = $('.k-login-name', el).value.trim(), key = $('.k-login-key', el).value.trim();
            if (!name || !key) { toast('名前と合言葉を入れてください', true); return; }
            const btn = $('.k-login-ok', el); btn.disabled = true;
            Me.set({ name, key, role: null });
            const r = await Data.post({ action: 'whoami' }).catch(e => ({ ok: false, error: e.message }));
            btn.disabled = false;
            if (!r.ok) { Me.set({ key: '' }); toast(r.error || '入れませんでした', true); return; }
            Me.set({ role: r.role });
            el.hidden = true;
            this.enter();
        };
        $('.k-login-ok', el).onclick = go;
        $('.k-login-key', el).onkeydown = e => { if (e.key === 'Enter') go(); };
    },

    paintTabs() {
        const icon = { REQ: '申', USERS: '人' };
        $('#k-tabs').innerHTML = TABS.filter(t => !t.admin || Me.isAdmin).map(t => `<button data-tab="${t.id}"><span class="k-tab-ic">${icon[t.id] || (SHEET_UI[t.id] || SHEET_UI.BGM).icon}</span>${t.label}<i class="k-badge" hidden></i></button>`).join('');
        $$('#k-tabs button').forEach(b => { b.onclick = () => { this.stack = []; this.go({ tab: b.dataset.tab }); }; });
    },

    go(view, push = false) {
        if (push && this.view) { this.stack.push(this.view); history.pushState({}, ''); }
        this.view = view;
        $$('#k-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === view.tab));
        $('#k-back').hidden = !this.stack.length;
        $('#k-main').scrollTop = 0;
        this.paint();
    },
    back(fromPop = false) {
        if (!this.stack.length) return;
        this.view = this.stack.pop();
        if (!fromPop) history.back();
        $('#k-back').hidden = !this.stack.length;
        this.paint();
    },

    paint() {
        const v = this.view;
        this.pruneEmptyAdds(v);
        let title = 'スモチャン管理部屋';
        if (v.row) title = (SHEET_UI[v.sheet] || {}).title + '：' + (Draft.value(v.sheet, v.row, SHEET_UI[v.sheet].nameCol) || '新しい行');
        $('#k-title').textContent = title;
        if (v.row) return this.paintEdit(v.sheet, v.row);
        if (v.tab === 'REQ') return this.paintRequests(v.openReq);
        if (v.tab === 'USERS') return v.user ? this.paintUser(v.user) : this.paintUsers();
        if (v.tab === 'MUSIC') return this.paintList('BGM', 'ALBUMS');
        return this.paintList(v.tab);
    },

    // ---------- 一覧 ----------
    paintList(sheet, sheet2) {
        const block = (sh) => {
            const ui = SHEET_UI[sh];
            if (!Data.sheets[sh]) return `<section class="k-sec"><h2 class="k-h2">${ui.title}</h2><div class="k-empty">まだ読めません。スプシの Apps Script を新しい版で入れ直してください（server/kanri/README.md の「メモ」の、kanri.gs を直した時）</div></section>`;
            const sort = (this._sort || {})[sh] || { col: '', dir: 1 };
            let rows = Data.rows(sh);
            const total = rows.length;
            // 探す：どの欄の文字にでも当たれば出す（ひらがな・カタカナ、大文字・小文字は区別しない）
            const q = norm((this._q || {})[sh] || '');
            if (q) rows = rows.filter(r => Object.keys(r.obj).some(k => norm(Draft.value(sh, r.row, k)).includes(q)));
            if (sort.col) {
                const val = r => String(Draft.value(sh, r.row, sort.col) ?? '').trim();
                const num = x => (x !== '' && !isNaN(Number(x.replace(/,/g, '')))) ? Number(x.replace(/,/g, '')) : null;
                rows = rows.slice().sort((a, b) => {
                    const x = val(a), y = val(b);
                    if (x === '' || y === '') return (x === '') - (y === '');   // 空は最後
                    const nx = num(x), ny = num(y);
                    return (nx !== null && ny !== null ? nx - ny : x.localeCompare(y, 'ja')) * sort.dir;
                });
            }
            const adds = Draft.d.adds.filter(a => a.sheet === sh);
            const items = rows.map(({ row, obj }) => {
                const cur = Object.fromEntries(Object.keys(obj).map(k => [k, Draft.value(sh, row, k)]));
                const th = ui.thumb ? ui.thumb(cur) : '';
                const draft = !String(cur['ID'] ?? 'x').trim();
                return `<button class="k-item${Draft.rowChanged(sh, row) ? ' changed' : ''}" data-sheet="${sh}" data-row="${row}">
                    ${ui.mark ? `<span class="k-plain k-mark">${ui.mark}</span>` : ui.plain
                        ? `<span class="k-plain">${th ? `<img src="${esc(th)}" alt="" loading="lazy" onerror="this.replaceWith('？')">` : '？'}</span>`
                        : ui.square
                        ? `<span class="k-face${ui.square === 'jacket' ? ' k-jacket' : ''}" style="${sh === 'CHARS' ? faceBgStyle(cur) : ''}">${th ? `<img src="${esc(th)}" alt="" loading="lazy" onerror="this.replaceWith('？')">` : '？'}</span>`
                        : `<span class="k-thumb">${th ? `<img src="${esc(th)}" alt="" loading="lazy" onerror="this.remove()">` : ''}<em>？</em></span>`}
                    <span class="k-item-main"><span class="k-item-name">${esc(cur[ui.nameCol] || '（名前なし）')}${draft ? '<i class="k-tag">準備中</i>' : ''}</span>
                    <span class="k-item-sub">${esc(ui.sub ? ui.sub(cur) : '')}</span></span>
                    <span class="k-item-right">${ui.right ? ui.right(cur) : ''}</span></button>`;
            }).join('');
            const addItems = adds.map(a => `<button class="k-item changed added" data-sheet="${sh}" data-row="${a.tempRow}">
                    ${ui.plain ? '<span class="k-plain">＋</span>' : ui.square ? '<span class="k-face k-face-new">＋</span>' : '<span class="k-thumb"><em>＋</em></span>'}<span class="k-item-main"><span class="k-item-name">${esc(a.values[ui.nameCol] || '新しい行')}<i class="k-tag new">追加</i></span>
                    <span class="k-item-sub">申請・保存すると行が足されます</span></span></button>`).join('');
            const cols = Data.head(sh).filter(Boolean);
            // 引継ぎコードのお知らせの文（ID が keep-code の行）がまだ無ければ、作るボタンを出す
            const hasKeep = sh === 'MAIL' && (Data.rows(sh).some(({ row }) => String(Draft.value(sh, row, 'ID') || '').trim() === 'keep-code') || adds.some(a => a.values['ID'] === 'keep-code'));
            return `<section class="k-sec"><h2 class="k-h2">${ui.title}<small>${q ? `${rows.length} / ${total}件` : `${total}件`}</small></h2>
                <button class="k-btn k-add" data-add="${sh}">＋ ${ui.title}を足す</button>
                ${sh === 'MAIL' && !hasKeep ? '<button class="k-btn k-add-keep">＋ 引継ぎコードのお知らせの文を作る</button>' : ''}
                <div class="k-findbar"><input type="search" class="k-in k-find" data-sheet="${sh}" value="${esc((this._q || {})[sh] || '')}" placeholder="探す" enterkeyhint="search"></div>`
                + (q && !rows.length ? '<div class="k-empty">見つかりません</div>' : '') + `
                <div class="k-sortbar"><span>並び</span><select class="k-in k-sort" data-sheet="${sh}">
                    <option value="">スプシの順</option>${cols.map(c => `<option${c === sort.col ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select>
                    <button class="k-btn k-sortdir" data-sheet="${sh}"${sort.col ? '' : ' disabled'}>${sort.dir > 0 ? '小さい順 ↑' : '大きい順 ↓'}</button></div>
                <div class="k-list">${addItems}${items}</div></section>`;
        };
        $('#k-main').innerHTML = (Data.demo ? this.demoNote() : '') + block(sheet) + (sheet2 ? block(sheet2) : '');
        $$('#k-main .k-item').forEach(b => { b.onclick = () => this.go({ tab: this.view.tab, sheet: b.dataset.sheet, row: +b.dataset.row }, true); });
        $$('#k-main .k-add').forEach(b => { b.onclick = () => this.addRow(b.dataset.add); });
        $$('#k-main .k-add-keep').forEach(b => { b.onclick = () => this.addRow('MAIL', KEEP_MAIL); });
        this._sort = this._sort || {};
        $$('#k-main .k-sort').forEach(sel => { sel.onchange = () => { const cur = this._sort[sel.dataset.sheet] || { dir: 1 }; this._sort[sel.dataset.sheet] = { col: sel.value, dir: cur.dir || 1 }; this.paint(); }; });
        this._q = this._q || {};
        $$('#k-main .k-find').forEach(inp => {
            inp.oninput = () => {
                this._q[inp.dataset.sheet] = inp.value;
                clearTimeout(this._qT);
                this._qT = setTimeout(() => this.paintKeepFind(), 200);
            };
        });
        $$('#k-main .k-sortdir').forEach(b => { b.onclick = () => { const cur = this._sort[b.dataset.sheet]; if (cur) { cur.dir = -cur.dir; this.paint(); } }; });
    },

    /**
     * 「＋ 足す」を押しただけで何も入れずに戻った行は、下書きから消す
     *   （初めの値のまま＝能力5など・お手紙の自動の ID だけの行）
     */
    pruneEmptyAdds(v) {
        const empty = a => {
            if (v && v.sheet === a.sheet && v.row === a.tempRow) return false;   // 今 直している行
            const def = SHEET_UI[a.sheet].defaults ? SHEET_UI[a.sheet].defaults() : {};
            return !Object.entries(a.values).some(([h, x]) => h !== 'ID' && String(x ?? '').trim() !== String(def[h] ?? ''));
        };
        if (Draft.d.adds.some(empty)) Draft.dropAdds(empty);
    },

    demoNote() { return '<div class="k-demo">お試し中：スプシにはつながっていません（申請・保存はこの端末の中だけ）</div>'; },

    addRow(sheet, preset = null) {
        const tempRow = Draft.newTempRow();
        const values = {};
        Data.head(sheet).forEach(h => { values[h] = ''; });
        const ui = SHEET_UI[sheet];
        if (ui.defaults) Object.assign(values, ui.defaults());
        if (preset) Object.assign(values, preset);
        Draft.d.adds.push({ sheet, tempRow, values, label: '新しい行' });
        Draft.save();
        this.go({ tab: this.view.tab, sheet, row: tempRow }, true);
    },

    // ---------- 1行を直す ----------
    paintEdit(sheet, row) {
        const ui = SHEET_UI[sheet];
        const head = Data.head(sheet).filter(h => h);
        const isAdd = !!Draft.addOf(sheet, row);
        const used = new Set();
        const groups = (ui.groups || []).map(([name, cols]) => {
            const cs = cols.filter(c => head.includes(c) && !adminOnly(c) && !(ui.hide || []).includes(c));
            cs.forEach(c => used.add(c));
            return [name, cs];
        }).filter(g => g[1].length);
        const rest = head.filter(h => !used.has(h) && !adminOnly(h) && !(ui.hide || []).includes(h));
        if (rest.length) groups.push([groups.length ? 'そのほか' : ui.title, rest]);
        // 引継ぎコードのお知らせの文（ID が keep-code）は、件名と本文だけ（プレゼント・期間は使わない。ID は変えると届かなくなる）
        const keepMail = sheet === 'MAIL' && String(Draft.value(sheet, row, 'ID') || '').trim() === 'keep-code';
        if (keepMail) groups.splice(0, groups.length, ...groups.filter(g => g[0] === '手紙'));

        let html = Data.demo ? this.demoNote() : '';
        // 一番上に、その物の絵（力士の顔・景品・土俵・曲のジャケット）
        if (['CHARS', 'GOODS', 'STAGES', 'BGM'].includes(sheet) && ui.thumb) {
            const cur = Object.fromEntries(head.map(h => [h, Draft.value(sheet, row, h)]));
            const src = fullImg(() => ui.thumb(cur));
            const style = sheet === 'CHARS' ? faceBgStyle(cur) : '';
            html += `<section class="k-sec"><h2 class="k-h2">画像</h2><div class="k-bigimg${sheet === 'CHARS' ? ' k-bigface' : ''}" style="${style}">${src ? `<img src="${esc(src)}" alt="" onerror="this.replaceWith('画像がありません')">` : '画像がありません'}</div></section>`;
        }
        if (ui.card) html += `<button class="k-btn k-btn-main k-cardbtn">カードを見る</button>`;
        if (keepMail) html += '<div class="k-demo">部屋名を登録した人に、ゲームが届けます。本文の {引継ぎコード} の所に、その人のコードが入ります</div>';
        html += groups.map(([name, cols]) => `<section class="k-sec"><h2 class="k-h2">${esc(name)}</h2><div class="k-form">${cols.map(c => this.fieldHtml(sheet, row, c, ui)).join('')}</div></section>`).join('');
        // 最終更新日は直せない（スプシに書き込んだ時に Apps Script が入れる）。見るだけ
        if (head.includes('最終更新日')) {
            const d = isAdd ? '' : Data.raw(sheet, row, '最終更新日');
            html += `<div class="k-updated">最終更新日：${esc(d || (isAdd ? '保存した日になります' : '記録なし'))}</div>`;
        }
        if (isAdd) html += `<button class="k-btn k-danger k-deladd">この追加をやめる</button>`;
        $('#k-main').innerHTML = html;

        const cb = $('#k-main .k-cardbtn');
        if (cb) cb.onclick = () => this.openCard(sheet, row);
        const da = $('#k-main .k-deladd');
        if (da) da.onclick = () => { Draft.dropAdds(a => a.sheet === sheet && a.tempRow === row); this.back(); };
        this.bindFields(sheet, row, ui);
        if (isAdd && !Draft.d.calc[sheet + '|' + row]) this.recalc(sheet, row);
    },

    fieldHtml(sheet, row, col, ui) {
        let f = (ui.fields || {})[col] || { kind: 'text' };
        const val = Draft.value(sheet, row, col);
        const changed = Draft.changed(sheet, row, col);
        const locked = Data.isFormula(sheet, col);
        const id = 'f_' + btoa(unescape(encodeURIComponent(col))).replace(/[^a-z0-9]/gi, '');
        let input;
        if (locked) {
            const isAdd = !!Draft.addOf(sheet, row);
            const orig = Data.raw(sheet, row, col);
            const busy = this._calcBusy === sheet + '|' + row;
            const shown = !isAdd && Draft.d.calc[sheet + '|' + row] && val !== orig
                ? `<s>${esc(orig || '（空）')}</s> → <b>${esc(val || '（空）')}</b>` : esc(val || (isAdd ? (this._calcFail === sheet + '|' + row ? '（保存するとスプシで決まります）' : Draft.d.calc[sheet + '|' + row] ? '（ほかの欄を入れると出ます）' : '（計算待ち）') : ''));
            input = `<div class="k-locked">${shown}${busy ? '<i class="k-tag">計算中…</i>' : ''}<i class="k-tag">数式</i></div>`;
        }
        else if (f.kind === 'num') {
            input = `<div class="k-num"><button class="k-step" data-d="-1">−</button><input id="${id}" inputmode="numeric" value="${esc(val)}"><button class="k-step" data-d="1">＋</button></div>`;
        } else if (f.kind === 'select') {
            if (f.dyn) f = Object.assign({}, f, f.dyn());
            const opts = f.options.includes(val) || val === '' ? f.options : [val, ...f.options];
            input = `<div class="k-chips">${opts.map(o => `<button class="k-chip${o === val ? ' on' : ''}" data-v="${esc(o)}">${esc((f.labels || {})[o] ?? o)}</button>`).join('')}</div><input id="${id}" type="hidden" value="${esc(val)}">`;
        } else if (f.kind === 'color') {
            const hex = /^#?[0-9a-f]{6}$/i.test(val) ? '#' + val.replace('#', '') : '#f9b07c';
            input = `<div class="k-color"><input type="color" value="${hex}"><input id="${id}" value="${esc(val)}" placeholder="空なら顔の色に合わせる"></div>`;
        } else if (f.kind === 'date') {
            const m = String(val).match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})/);
            const iso = m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : '';
            input = `<input id="${id}" type="date" value="${iso}">`;
        } else if (f.kind === 'area') {
            input = `<textarea id="${id}" rows="${f.rows || 3}">${esc(val)}</textarea>`;
        } else {
            input = `<input id="${id}" value="${esc(val)}">`;
        }
        const before = changed ? `<div class="k-before">元：${esc(Data.raw(sheet, row, col) || '（空）')}<button class="k-undo">戻す</button></div>` : '';
        return `<div class="k-field${changed ? ' changed' : ''}" data-col="${esc(col)}"><label for="${id}">${esc(f.label || col)}</label>${input}${before}</div>`;
    },

    bindFields(sheet, row, ui) {
        $$('#k-main .k-field').forEach(fe => {
            const col = fe.dataset.col;
            const f = (ui.fields || {})[col] || { kind: 'text' };
            const inp = $('input[id], textarea', fe);
            if (!inp) return;
            const commit = (v) => {
                Draft.setCell(sheet, row, col, v); this.refreshField(fe, sheet, row, col, ui); this.recalcSoon(sheet, row);
                // 曲のアルバムを選び直したら、一番上の画像（ジャケット）も替える
                if (sheet === 'BGM' && col === 'アルバムID') {
                    const img = $('#k-main .k-bigimg');
                    const cur = Object.fromEntries(Data.head(sheet).filter(h => h).map(h => [h, Draft.value(sheet, row, h)]));
                    const src = fullImg(() => ui.thumb(cur));
                    if (img) img.innerHTML = src ? `<img src="${esc(src)}" alt="" onerror="this.replaceWith('画像がありません')">` : '画像がありません';
                }
            };
            inp.addEventListener('change', () => commit(f.kind === 'date' ? inp.value.replace(/-/g, '/') : inp.value));
            if (f.kind === 'num') {
                $$('.k-step', fe).forEach(b => {
                    b.onclick = () => {
                        let n = parseInt(inp.value, 10); if (!Number.isFinite(n)) n = f.min ?? 0;
                        n = Math.max(f.min ?? -Infinity, Math.min(f.max ?? Infinity, n + +b.dataset.d * (f.step || 1)));
                        inp.value = n; commit(String(n));
                    };
                });
            }
            if (f.kind === 'select') $$('.k-chip', fe).forEach(b => { b.onclick = () => { inp.value = b.dataset.v; commit(b.dataset.v); }; });
            if (f.kind === 'color') {
                const pick = $('input[type=color]', fe);
                pick.addEventListener('input', () => { inp.value = pick.value; });
                pick.addEventListener('change', () => commit(pick.value));
            }
            const undo = $('.k-undo', fe);
            if (undo) undo.onclick = () => commit(Data.raw(sheet, row, col));
        });
    },

    /** 1つの欄だけ描き直す（打っている途中の欄が消えないように、ほかは触らない） */
    refreshField(fe, sheet, row, col, ui) {
        const tmp = document.createElement('div');
        tmp.innerHTML = this.fieldHtml(sheet, row, col, ui);
        fe.replaceWith(tmp.firstElementChild);
        this.bindFields(sheet, row, ui);
        if (col === ui.nameCol) this.paintTitleOnly();
    },
    paintTitleOnly() {
        const v = this.view;
        if (v.row) $('#k-title').textContent = SHEET_UI[v.sheet].title + '：' + (Draft.value(v.sheet, v.row, SHEET_UI[v.sheet].nameCol) || '新しい行');
    },

    /**
     * 数式の列（どすこいパワー・タイプ・コストなど）の結果を出す。
     *   アプリの中で計算できる列はすぐ（Calc）。できない列は、隠しシートで試しに計算してもらう（server/kanri/kanri.gs の calc）
     *   続けて押した時に何度も聞かないよう、少し待ってから1回だけ聞く
     */
    recalcSoon(sheet, row) {
        // アプリの中で計算できる列は、すぐ出す。できない列だけ、少し待ってからスプシに頼む
        if (this.localCalc(sheet, row)) return;
        clearTimeout(this._calcT);
        this._calcT = setTimeout(() => this.recalc(sheet, row), 700);
    },
    /** アプリの中で計算する（kanri/formula.js）。全部の数式の列を計算できたら true */
    localCalc(sheet, row) {
        if (Data.demo || !(Data.sheets[sheet].formulaCols || []).length) return true;
        const key = sheet + '|' + row;
        const isAdd = !!Draft.addOf(sheet, row);
        if (!isAdd && !Draft.rowChanged(sheet, row)) { delete Draft.d.calc[key]; Draft.save(); this.repaintLocked(sheet, row); return true; }
        const r = Calc.row(sheet, row, isAdd);
        if (!r) return false;
        Draft.d.calc[key] = Object.assign({}, Draft.d.calc[key] || {}, r.values);
        Draft.save();
        this._calcFail = null;
        this.repaintLocked(sheet, row);
        return r.all;
    },
    async recalc(sheet, row) {
        if (this.localCalc(sheet, row)) return;
        const key = sheet + '|' + row;
        const isAdd = !!Draft.addOf(sheet, row);
        const values = {};
        Data.head(sheet).forEach(h => { if (h && !Data.isFormula(sheet, h)) values[h] = Draft.value(sheet, row, h); });
        const ask = this._calcAsk = (this._calcAsk || 0) + 1;
        this._calcBusy = key; this.repaintLocked(sheet, row);
        const r = await Data.post({ action: 'calc', sheet, row: isAdd ? 0 : row, values }).catch(() => null);
        if (ask !== this._calcAsk) return;   // もっと新しい計算を頼んでいる
        this._calcBusy = null;
        this._calcFail = r && r.ok ? null : key;
        if (r && r.ok) {
            // アプリで計算できた列はそのまま、ほかの列をスプシの結果で
            const local = Calc.row(sheet, row, isAdd);
            Draft.d.calc[key] = Object.assign({}, r.values, local ? local.values : {});
            Draft.save();
        }
        this.repaintLocked(sheet, row);
    },
    repaintLocked(sheet, row) {
        const v = this.view;
        if (!v || v.sheet !== sheet || v.row !== row) return;
        const ui = SHEET_UI[sheet];
        $$('#k-main .k-field').forEach(fe => { if (Data.isFormula(sheet, fe.dataset.col)) this.refreshField(fe, sheet, row, fe.dataset.col, ui); });
    },

    // ---------- 下書きの帯・見直し ----------
    paintDraftBar() {
        const n = Draft.count();
        $('#k-draftbar').hidden = !n;
        document.body.classList.toggle('has-draft', !!n);
        $('#k-draftcount').textContent = `直した所 ${n}件`;
        $('#k-draftbtn').textContent = Me.isAdmin ? '保存' : '申請';
    },

    changeLine(c) {
        const t = (SHEET_UI[c.sheet] || {}).title || c.sheet;
        if (c.op === 'add') return `<div class="k-diff add"><b>${esc(t)}を追加</b>「${esc(c.label)}」</div>`;
        const show = v => v === '' || v == null ? '<i>（空）</i>' : esc(v);
        return `<div class="k-diff"><span class="k-diff-where">${esc(t)}「${esc(c.label)}」 ${esc(c.col)}</span>
            <span class="k-diff-val"><s>${show(c.before)}</s> → <b>${show(c.after)}</b></span></div>`;
    },

    openReview() {
        const ch = Draft.changes();
        if (!ch.length) return;
        const admin = Me.isAdmin;
        this.openSheet(`<h2 class="k-sheet-title">${admin ? 'スプシに保存' : '野口さんに申請'}</h2>
            <div class="k-diffs">${ch.map(c => this.changeLine(c)).join('')}</div>
            ${admin ? '' : `<label class="k-lbl">ひとこと（任意）</label><textarea class="k-in k-rv-memo" rows="2"></textarea>`}
            <div class="k-row">
                <button class="k-btn k-rv-clear">下書きを捨てる</button>
                <button class="k-btn k-btn-main k-rv-go">${admin ? 'スプシに保存する' : '申請する'}</button>
            </div>
            ${admin ? '<button class="k-btn k-rv-asreq">保存せず申請として残す</button>' : ''}`);
        $('.k-rv-clear').onclick = async () => {
            if (!await this.ask('直した所をすべて捨てますか？', '捨てる')) return;
            Draft.clear(); this.closeSheet(); this.paint();
        };
        $('.k-rv-go').onclick = () => admin ? this.saveDirect(ch) : this.submit(ch);
        const asreq = $('.k-rv-asreq');
        if (asreq) asreq.onclick = () => this.submit(ch);
    },

    async submit(changes) {
        const btn = $('.k-rv-go'); if (btn) btn.disabled = true;
        const r = await Data.post({ action: 'submit', changes, memo: ($('.k-rv-memo') || {}).value || '' }).catch(e => ({ ok: false, error: e.message }));
        if (!r.ok) { toast(r.error || '申請できませんでした', true); if (btn) btn.disabled = false; return; }
        Draft.clear(); this.closeSheet();
        toast('申請しました。LINE のグループに知らせが行きます');
        this.requests = null;
        this.stack = []; this.go({ tab: 'REQ' });
    },

    async saveDirect(changes, force = false) {
        const btn = $('.k-rv-go'); if (btn) btn.disabled = true;
        const r = await Data.post({ action: 'apply', changes, force }).catch(e => ({ ok: false, error: e.message }));
        if (!r.ok) {
            if (r.conflict && await this.ask(this.conflictText(r.conflicts) + '\n\nそれでも保存しますか？', '保存する')) return this.saveDirect(changes, true);
            toast(r.error || '保存できませんでした', true); if (btn) btn.disabled = false; return;
        }
        Draft.clear(); this.closeSheet();
        toast('スプシに保存しました');
        if (this.view.row) { this.stack = []; this.view = { tab: this.view.tab }; }
        await this.reload();
    },

    conflictText(list) {
        return '申請の後に、スプシの値が変わっています：\n' + (list || []).map(c => `・${c.label} ${c.col}：申請の元 ${c.before || '（空）'}／今 ${c.now || '（空）'}／申請 ${c.after || '（空）'}`).join('\n');
    },

    async reload() {
        toast('スプシを読み直しています…');
        try { await Data.load(true); toast('最新のスプシを取り込みました'); } catch (e) { toast('読み直せませんでした', true); }
        this.paint();
    },

    // ---------- 申請の一覧 ----------
    async paintRequests(openId) {
        if (!Me.get().key) { $('#k-main').innerHTML = '<div class="k-empty">右上の設定で、名前と合言葉を入れてください</div>'; return; }
        // 前に読んだ一覧があれば、まずそれを出す（読み終わったら新しい物で描き直す）
        if (!this.requests) { try { this.requests = JSON.parse(localStorage.getItem('sumocham-kanri-req') || 'null'); } catch (e) { this.requests = null; } }
        const seq = this._reqSeq = (this._reqSeq || 0) + 1;
        if (this.requests) this.paintReqList(this.requests, openId, true);
        else $('#k-main').innerHTML = (Data.demo ? this.demoNote() : '') + '<div class="k-loading">申請を読んでいます…</div>';
        if (!this.tasks) { try { this.tasks = JSON.parse(localStorage.getItem('sumocham-kanri-task') || 'null'); } catch (e) { this.tasks = null; } }
        const [r, t] = await Promise.all([
            Data.post({ action: 'requests' }).catch(e => ({ ok: false, error: e.message })),
            Data.post({ action: 'tasks' }).catch(e => ({ ok: false, error: e.message }))
        ]);
        if (this.view.tab !== 'REQ' || this.view.row || seq !== this._reqSeq) return;   // 読んでいる間にほかの画面へ移った・もう一度読み始めた
        // 作業依頼（Apps Script が古くて「知らない操作」の時は、作業依頼の欄の代わりに入れ直しのお知らせ）
        this.tasksOld = !t.ok && t.error === '知らない操作です';
        if (t.ok) { this.tasks = t.tasks; try { localStorage.setItem('sumocham-kanri-task', JSON.stringify(t.tasks)); } catch (e) { /* 覚えられなくても読める */ } }
        if (!r.ok) {
            if (!this.requests) $('#k-main').innerHTML = `<div class="k-empty">${esc(r.error || '読めませんでした')}</div>`;
            else toast(r.error || '申請を読み直せませんでした', true);
            return;
        }
        this.requests = r.requests;
        try { localStorage.setItem('sumocham-kanri-req', JSON.stringify(r.requests)); } catch (e) { /* 覚えられなくても読める */ }
        // 開いている申請・見ている位置は、描き直しても保つ
        const opened = $$('#k-main .k-req.open').map(el => el.dataset.id);
        const top = $('#k-main').scrollTop;
        this.paintReqList(r.requests, openId, false, opened);
        if (!openId) $('#k-main').scrollTop = top;
    },

    /** 申請の一覧を描く。stale は前に読んだ物（読み直している間は押せない） */
    paintReqList(list, openId, stale, opened = []) {
        const r = { requests: list };
        this.paintReqBadge();
        const admin = Me.isAdmin;
        const st = { '申請中': 'wait', '承認': 'ok', '却下': 'ng', '取り消し': 'ng' };
        const myName = Me.get().name || '';
        const gone = admin ? r.requests.filter(q => q.status === '取り消し') : [];
        $('#k-main').innerHTML = (Data.demo ? this.demoNote() : '')
            + this.taskBlock(stale)
            + '<h3 class="k-sec">データの変更申請</h3>'
            + (gone.length ? `<button class="k-btn k-danger k-req-purgeall">取り消した申請を全部消す（${gone.length}件）</button>` : '')
            + (r.requests.length ? r.requests.map(q => `
            <div class="k-req st-${st[q.status] || 'wait'}${q.id === openId || opened.includes(q.id) ? ' open' : ''}" data-id="${esc(q.id)}">
                <button class="k-req-head"${stale ? ' disabled' : ''}><span class="k-req-st">${esc(q.status)}</span>
                    <span class="k-req-title">${esc(q.title || (q.changes[0] ? q.changes[0].label + ' ほか' : '申請'))}</span>
                    <span class="k-req-meta">${esc(q.name)}・${esc(q.at)}・${q.changes.length}件</span></button>
                <div class="k-req-body">
                    ${q.memo ? `<div class="k-req-memo">ひとこと：${esc(q.memo)}</div>` : ''}
                    <div class="k-diffs">${q.changes.map(c => this.changeLine(c)).join('')}</div>
                    ${q.doneNote ? `<div class="k-req-memo">返事：${esc(q.doneNote)}</div>` : ''}
                    ${admin && q.status === '申請中' ? `<div class="k-row"><button class="k-btn k-req-ng">却下</button><button class="k-btn k-btn-main k-req-ok">承認してスプシへ</button></div>` : ''}
                    ${q.status === '申請中' && q.name === myName ? '<button class="k-btn k-req-back">申請を取り消す</button>' : ''}
                    ${admin && q.status === '取り消し' ? '<button class="k-btn k-danger k-req-purge">この申請を消す</button>' : ''}
                </div></div>`).join('') : '<div class="k-empty">申請はまだありません</div>');
        $$('#k-main .k-req').forEach(el => {
            $('.k-req-head', el).onclick = () => el.classList.toggle('open');
            const ok = $('.k-req-ok', el), ng = $('.k-req-ng', el);
            if (ok) ok.onclick = () => this.approve(el.dataset.id);
            if (ng) ng.onclick = () => this.reject(el.dataset.id);
            const bk = $('.k-req-back', el);
            if (bk) bk.onclick = () => this.withdraw(el.dataset.id);
            const pg = $('.k-req-purge', el);
            if (pg) pg.onclick = () => this.purge([el.dataset.id]);
        });
        this.bindTasks();
        const pa = $('#k-main .k-req-purgeall');
        if (pa) pa.onclick = () => this.purge(gone.map(q => q.id));
        const open = $('#k-main .k-req.open');
        if (open) open.scrollIntoView({ block: 'center' });
    },

    // ---------- 作業依頼（申請の画面の上。野口さんが頼む → LINE のグループに知らせる → 済んだら「作業完了」でまた知らせる） ----------
    taskBlock(stale) {
        if (this.tasksOld) return Me.isAdmin ? '<div class="k-empty">作業依頼を使うには、kanri.gs を Apps Script に貼り直して、新しい版で入れ直してください</div>' : '';
        const list = this.tasks || [];
        const st = { '依頼中': 'wait', '完了': 'ok' };
        const dis = stale ? ' disabled' : '';
        return '<h3 class="k-sec">作業依頼</h3>'
            + (Me.isAdmin ? '<button class="k-btn k-btn-main k-task-new">作業を頼む</button>' : '')
            + (list.length ? list.map(q => '<div class="k-req k-task st-' + (st[q.status] || 'wait') + '" data-id="' + esc(q.id) + '">'
                + '<button class="k-req-head"' + dis + '><span class="k-req-st">' + esc(q.status) + '</span>'
                + '<span class="k-req-title">' + esc(q.title) + '</span>'
                + '<span class="k-req-meta">' + esc(q.who ? '担当：' + q.who + '・' : '') + esc(q.name) + '・' + esc(q.at) + '</span></button>'
                + '<div class="k-req-body">'
                + (q.text ? '<div class="k-req-memo">' + esc(q.text).replace(/\n/g, '<br>') + '</div>' : '')
                + (q.status === '完了' ? '<div class="k-req-memo">完了：' + esc(q.doneBy) + '・' + esc(q.doneAt) + (q.doneNote ? '<br>ひとこと：' + esc(q.doneNote) : '') + '</div>' : '')
                + (q.status === '依頼中' ? '<button class="k-btn k-btn-main k-task-done"' + dis + '>作業完了</button>' : '')
                + (Me.isAdmin ? '<button class="k-btn k-danger k-task-del"' + dis + '>この作業依頼を消す</button>' : '')
                + '</div></div>').join('') : '<div class="k-empty">作業依頼はありません</div>');
    },
    bindTasks() {
        const nw = $('#k-main .k-task-new');
        if (nw) nw.onclick = () => this.openTask();
        $$('#k-main .k-task').forEach(el => {
            $('.k-req-head', el).onclick = () => el.classList.toggle('open');
            const dn = $('.k-task-done', el), dl = $('.k-task-del', el);
            if (dn) dn.onclick = () => this.doneTask(el.dataset.id);
            if (dl) dl.onclick = () => this.delTask(el.dataset.id);
        });
    },
    openTask() {
        this.openSheet('<h2 class="k-sheet-title">作業を頼む</h2>'
            + '<label class="k-lbl">作業の題</label><input class="k-in k-tk-title" maxlength="60">'
            + '<label class="k-lbl">担当（任意）</label><input class="k-in k-tk-who" maxlength="40">'
            + '<label class="k-lbl">内容（任意）</label><textarea class="k-in k-tk-text" rows="5" maxlength="1000"></textarea>'
            + '<div class="k-row"><button class="k-btn k-tk-no">やめる</button><button class="k-btn k-btn-main k-tk-go">頼む</button></div>');
        $('.k-tk-no').onclick = () => this.closeSheet();
        $('.k-tk-go').onclick = async () => {
            const title = $('.k-tk-title').value.trim();
            if (!title) { toast('作業の題を入れてください', true); return; }
            const btn = $('.k-tk-go'); btn.disabled = true;
            const r = await Data.post({ action: 'task', title, who: $('.k-tk-who').value.trim(), text: $('.k-tk-text').value.trim() }).catch(e => ({ ok: false, error: e.message }));
            if (!r.ok) { toast(r.error || '頼めませんでした', true); btn.disabled = false; return; }
            this.closeSheet();
            toast('作業を頼みました。LINE のグループに知らせが行きます');
            this.paintRequests();
        };
    },
    async doneTask(id) {
        const note = await this.ask('この作業を完了にしますか？', '作業完了', 'ひとこと（なくても良い）');
        if (note === null) return;
        const r = await Data.post({ action: 'taskdone', id, note }).catch(e => ({ ok: false, error: e.message }));
        if (!r.ok) { toast(r.error || '完了にできませんでした', true); return; }
        toast('作業完了を知らせました');
        this.paintRequests();
    },
    async delTask(id) {
        if (!await this.ask('この作業依頼を消しますか？\n作業依頼のシートからも消え、元には戻せません。', '消す')) return;
        const r = await Data.post({ action: 'taskdel', id }).catch(e => ({ ok: false, error: e.message }));
        if (!r.ok) { toast(r.error || '消せませんでした', true); return; }
        toast('作業依頼を消しました');
        this.paintRequests();
    },

    paintReqBadge() {
        const n = (this.requests || []).filter(q => q.status === '申請中').length + (this.tasks || []).filter(q => q.status === '依頼中').length;
        const b = $('#k-tabs [data-tab="REQ"] .k-badge');
        if (b) { b.hidden = !n; b.textContent = n; }
    },

    async approve(id, force = false) {
        const r = await Data.post({ action: 'approve', id, force }).catch(e => ({ ok: false, error: e.message }));
        if (!r.ok) {
            if (r.conflict && await this.ask(this.conflictText(r.conflicts) + '\n\nそれでも承認して書き込みますか？', '承認する')) return this.approve(id, true);
            toast(r.error || '承認できませんでした', true); return;
        }
        toast('承認してスプシに書き込みました');
        try { await Data.load(); } catch (e) { /* 一覧はそのまま */ }
        this.paintRequests(id);
    },
    async reject(id) {
        const reason = await this.ask('却下しますか？', '却下する', '理由（なくても良い）');
        if (reason === null) return;
        const r = await Data.post({ action: 'reject', id, reason }).catch(e => ({ ok: false, error: e.message }));
        if (!r.ok) { toast(r.error || '却下できませんでした', true); return; }
        toast('却下しました');
        this.paintRequests(id);
    },

    /** 取り消した申請を、申請のシートから消す（野口さんだけ。元には戻せない） */
    async purge(ids) {
        if (!await this.ask(`取り消した申請を${ids.length > 1 ? ids.length + '件' : ''}消しますか？\n申請のシートからも消え、元には戻せません。`, '消す')) return;
        const r = await Data.post({ action: 'purge', ids }).catch(e => ({ ok: false, error: e.message }));
        if (!r.ok) { toast(r.error === '知らない操作です' ? 'Apps Script が古いままです。kanri.gs を貼り直して更新してください' : (r.error || '消せませんでした'), true); return; }
        toast(`${r.deleted}件消しました`);
        this.paintRequests();
    },

    /** 自分の出した申請を取り消す（申請中の間だけ） */
    async withdraw(id) {
        if (!await this.ask('この申請を取り消しますか？', '取り消す')) return;
        const r = await Data.post({ action: 'withdraw', id }).catch(e => ({ ok: false, error: e.message }));
        if (!r.ok) { toast(r.error || '取り消せませんでした', true); return; }
        toast('申請を取り消しました');
        this.paintRequests(id);
    },

    // ---------- 参加者（ゲームを開いた人。野口さんだけ） ----------
    //   中身は遠隔の仲介サーバー（server/signaling の Ranking）。ゲームが送ったセーブの写し（js/core/cloud_save.js）を見る。
    //   ドスコイン・ちゃんこの素・持ち物を足し引きすると「頼み」になり、その人のゲームが次につながった時に当たる
    async userPost(path, body = {}) {
        const res = await fetch(SIGNAL_URL + '/rank/admin/' + path, { method: 'POST', body: JSON.stringify(Object.assign({ key: Me.get().key }, body)) });
        return res.json().catch(() => ({ ok: false, error: '返事を読めませんでした' }));
    },
    roomName(n) { const b = String(n || '').replace(/部屋$/, ''); return b ? esc(b) + '部屋' : '（部屋名なし）'; },
    day(t) { if (!t) return '-'; const d = new Date(t); return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; },
    rec(r) { return r && r.games ? `${esc(r.rank)}・${r.place}位・レート${r.rating}・${r.wins}勝${r.games - r.wins}敗` : '前相撲（まだ戦っていない）'; },

    /** ガチャんこで出る物の一覧（カードの画面に聞く。ゲームと同じ作り方） { items:[{id,name,kind,tier}], tiers, kinds } */
    catalog() {
        if (this._catalog) return Promise.resolve(this._catalog);
        this.preloadCard();
        return new Promise(done => {
            const ask = () => $('#k-card-iframe').contentWindow.postMessage({ type: 'catalog' }, '*');
            this._catalogWait = c => { this._catalog = c; done(c); };
            if (this._cardReady) ask(); else this._catalogAsk = ask;
            setTimeout(() => { if (!this._catalog) done({ items: [], tiers: [], kinds: {} }); }, 15000);
        });
    },

    async paintUsers(reload = true) {
        if (reload || !this.users) {
            $('#k-main').innerHTML = '<div class="k-loading">参加者を読んでいます…</div>';
            const r = await this.userPost('players').catch(e => ({ ok: false, error: e.message }));
            if (this.view.tab !== 'USERS' || this.view.user) return;   // 読んでいる間にほかの画面へ移った
            if (!r.ok) { $('#k-main').innerHTML = `<div class="k-empty">${esc(r.error || '読めませんでした')}</div>`; return; }
            this.users = r.players;
        }
        const q = norm(this._uq || '');
        const list = this.users.filter(u => !q || norm(u.name + ' ' + u.short).includes(q));
        const n = x => Number.isFinite(x) ? x.toLocaleString() : '-';
        $('#k-main').innerHTML = `<section class="k-sec"><h2 class="k-h2">参加者<small>${q ? `${list.length} / ${this.users.length}人` : `${this.users.length}人`}</small></h2>
            <div class="k-findbar"><input type="search" class="k-in k-find k-ufind" value="${esc(this._uq || '')}" placeholder="部屋名・遠征IDで探す" enterkeyhint="search"></div>
            ${q && !list.length ? '<div class="k-empty">見つかりません</div>' : ''}
            <div class="k-list">${list.map(u => `<button class="k-item k-user${u.banned ? ' banned' : ''}" data-id="${esc(u.id)}">
                <span class="k-item-main"><span class="k-item-name">${this.roomName(u.name)}${u.banned ? '<i class="k-tag k-tag-ng">停止中</i>' : ''}${u.pending ? `<i class="k-tag">頼み${u.pending}</i>` : ''}</span>
                <span class="k-item-sub">${u.save ? `DC ${n(u.save.dc)}・素 ${n(u.save.moto)}・持ち物 ${u.save.items}・入門 ${u.save.chars}` : 'セーブはまだ届いていません'}</span>
                <span class="k-item-sub">個人戦 ${u.single.games ? esc(u.single.rank) : '前相撲'}・団体戦 ${u.team.games ? esc(u.team.rank) : '前相撲'}</span></span>
                <span class="k-item-right"><small>${this.day(u.updated).split(' ')[0]}</small></span></button>`).join('')}</div></section>`;
        const f = $('#k-main .k-ufind');
        f.oninput = () => { this._uq = f.value; clearTimeout(this._qT); this._qT = setTimeout(() => { const pos = f.selectionStart; this.paintUsers(false); const el = $('#k-main .k-ufind'); el.focus(); try { el.setSelectionRange(pos, pos); } catch (e) { /* 探せる */ } }, 200); };
        $$('#k-main .k-user').forEach(b => { b.onclick = () => this.go({ tab: 'USERS', user: b.dataset.id }, true); });
    },

    /** 1人分：成績・ランキング・ドスコイン・ちゃんこの素・持ち物・入門した力士・頼み・停止・削除 */
    async paintUser(id) {
        $('#k-main').innerHTML = '<div class="k-loading">読んでいます…</div>';
        const [r, cat] = await Promise.all([this.userPost('player', { id }).catch(e => ({ ok: false, error: e.message })), this.catalog()]);
        if (this.view.user !== id) return;
        if (!r.ok) { $('#k-main').innerHTML = `<div class="k-empty">${esc(r.error || '読めませんでした')}</div>`; return; }
        const u = (this.users || []).find(x => x.id === id) || { id, short: id.slice(0, 8), name: '', single: {}, team: {} };
        $('#k-title').textContent = '参加者：' + String(u.name || '部屋名なし').replace(/部屋$/, '');
        const sv = r.save || {};
        const pend = r.cmds.filter(c => !c.done);
        const sumPend = t => pend.filter(c => c.op.t === t).reduce((a, c) => a + c.op.add, 0);
        const itemName = id2 => { const it = cat.items.find(i => i.id === id2); return it ? it.name : id2; };
        const tierName = t => ((cat.tiers || []).find(x => x.id === t) || {}).name || '';
        const owned = Array.isArray(sv.owned) ? sv.owned : [];
        const pendItem = (iid, on) => pend.some(c => c.op.t === 'item' && c.op.item === iid && c.op.on === on);
        const n = x => Number.isFinite(x) ? x.toLocaleString() : '-';
        const money = (t, label) => {
            const p = sumPend(t);
            return `<div class="k-field"><label>${label}</label>
                <div class="k-money"><b>${n(sv[t])}</b>${p ? `<span class="k-pend">（届く前の頼み ${p > 0 ? '+' : ''}${p.toLocaleString()}）</span>` : ''}</div>
                <div class="k-row k-money-row"><input class="k-in k-money-in" data-t="${t}" inputmode="numeric" placeholder="数"><button class="k-btn k-money-go" data-t="${t}" data-s="1">足す</button><button class="k-btn k-money-go" data-t="${t}" data-s="-1">引く</button></div></div>`;
        };
        const chars = (Array.isArray(r.chars) ? r.chars : []).map(c => {
            const face = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(String(c.face || '')) ? c.face : '';
            const st = ['power', 'tech', 'speed', 'stamina', 'spirit', 'reversal'].map((k, i) => `${['チカラ', 'ギジュツ', 'ハヤサ', 'タイリョク', 'キモチ', 'ギャクテン'][i]} ${esc(c[k] ?? '-')}`).join('・');
            return `<div class="k-uchar">${face ? `<img src="${face}" alt="">` : '<span class="k-uchar-noface">？</span>'}
                <div><b>${esc(c.name || '（名前なし）')}</b><div class="k-item-sub">${esc(c.desc || c.type || '')}${c.aiType ? '・' + esc(c.aiType) : ''}</div><div class="k-item-sub">${st}</div></div></div>`;
        }).join('');
        const notOwned = cat.items.filter(i => !owned.includes(i.id) && i.id !== 'maw_purple');
        $('#k-main').innerHTML = `
            <section class="k-sec"><h2 class="k-h2">${this.roomName(u.name)}${u.banned ? '<i class="k-tag k-tag-ng">停止中</i>' : ''}</h2>
                <div class="k-user-info">遠征ID：${esc(u.short)}…<br>最後に動いた日：${this.day(u.updated)}<br>セーブが届いた日：${this.day(r.saved)}</div></section>
            <section class="k-sec"><h2 class="k-h2">成績・ランキング</h2><div class="k-form">
                <div class="k-field"><label>個人戦</label><div class="k-locked">${this.rec(u.single)}</div></div>
                <div class="k-field"><label>団体戦</label><div class="k-locked">${this.rec(u.team)}</div></div></div></section>
            ${r.save ? `<section class="k-sec"><h2 class="k-h2">お金</h2><div class="k-form">${money('dc', 'ドスコイン')}${money('moto', 'ちゃんこの素')}</div>
                <div class="k-note">足す・引く・渡す・取り上げるは、その人が次にゲームを開いた時か、ゲームの中で何かをした時に届きます。</div></section>
            <section class="k-sec"><h2 class="k-h2">持ち物<small>${owned.length}個</small></h2>
                <div class="k-uitems">${owned.length ? owned.map(i => `<div class="k-uitem"><span>${esc(itemName(i))}</span>${pendItem(i, false) ? '<i class="k-tag">取り上げ待ち</i>' : `<button class="k-btn k-danger k-item-off" data-item="${esc(i)}">取り上げる</button>`}</div>`).join('') : '<div class="k-empty">まだありません</div>'}</div>
                <div class="k-row k-give"><select class="k-in k-give-sel"><option value="">渡す物を選ぶ</option>${notOwned.map(i => `<option value="${esc(i.id)}"${pendItem(i.id, true) ? ' disabled' : ''}>${esc((tierName(i.tier) ? '【' + tierName(i.tier) + '】' : '') + i.name)}${pendItem(i.id, true) ? '（渡し待ち）' : ''}</option>`).join('')}</select><button class="k-btn k-btn-main k-give-go">渡す</button></div></section>
            <section class="k-sec"><h2 class="k-h2">入門した力士<small>${(r.chars || []).length}人</small></h2>${chars || '<div class="k-empty">まだいません</div>'}</section>`
            : '<section class="k-sec"><div class="k-empty">この人のセーブはまだ届いていません（新しい版のゲームを開くと届きます）</div></section>'}
            ${r.cmds.length ? `<section class="k-sec"><h2 class="k-h2">頼み</h2>${r.cmds.map(c => `<div class="k-ucmd${c.done ? ' done' : ''}"><span>${esc(this.cmdText(c.op, itemName))}</span>
                <small>${c.done ? '届いた ' + this.day(c.doneAt) : '届くのを待っています'}</small>${c.done ? '' : `<button class="k-btn k-cmd-cancel" data-cid="${c.cid}">やめる</button>`}</div>`).join('')}</section>` : ''}
            <section class="k-sec"><h2 class="k-h2">復旧</h2>
                ${r.canRestore ? `<p class="k-note">データが消えてしまった時に、サーバーにある最後のセーブ（${this.day(r.saved)}）を戻すコードを出します。コードを本人に伝え、ゲームの「設定 → データの引継ぎ → この端末へ受け取る」で入れてもらいます（24時間・1回だけ）。本人の番号は、ゲームの引継ぎの画面に出ている「${esc(u.short.toUpperCase())}」です。</p>
                <button class="k-btn k-btn-main k-u-restore">復旧コードを出す</button><div class="k-restore-code" hidden></div>`
                : '<p class="k-note">この人のセーブはまだ預かっていません（ゲームを新しくしてから開くと届きます）。</p>'}</section>
            ${(r.transfers || []).length ? `<section class="k-sec"><h2 class="k-h2">引継ぎ・復旧の記録</h2>${r.transfers.map(t => `<div class="k-ucmd${t.used ? ' done' : ''}"><span>${t.kind === 'restore' ? '復旧コードを出した' : t.kind === 'keep' ? '引継ぎコード（お手紙）を出した' : 'コードを出した'} ${this.day(t.created)}</span><small>${t.used ? '受け取った ' + this.day(t.used) : t.kind === 'keep' ? 'まだ使っていない' : (Date.now() - t.created > 86400000 ? '使われずに切れた' : 'まだ受け取っていない')}</small></div>`).join('')}</section>` : ''}
            <section class="k-sec"><h2 class="k-h2">アカウント</h2>
                <button class="k-btn k-u-ban">${u.banned ? '停止を解く' : '論理削除（アカウント停止）'}</button>
                <div class="k-note">停止すると、遠隔（対戦・相手探し・番付）を使えなくなり、番付表からも消えます。成績やセーブは残るので、解くと元に戻ります。</div>
                <button class="k-btn k-danger k-u-del">物理削除</button>
                <div class="k-note">名簿・成績・セーブの写しを全部消します。元には戻せません。その人がまたゲームを開くと、新しい人として入り直します。</div></section>`;
        const ask = (op, msg) => this.ask(msg, 'はい').then(ok => ok && this.userPost('cmd', { id, op })).then(res => { if (res) this.userDone(res, '頼みました。その人のゲームに届くのを待ちます'); });
        $$('#k-main .k-money-go').forEach(b => {
            b.onclick = () => {
                const t = b.dataset.t, v = parseInt($(`#k-main .k-money-in[data-t="${t}"]`).value.replace(/[^\d]/g, ''), 10);
                if (!v) { toast('数を入れてください', true); return; }
                const add = v * +b.dataset.s, label = t === 'dc' ? 'ドスコイン' : 'ちゃんこの素';
                ask({ t, add }, `${label}を ${Math.abs(add).toLocaleString()} ${add > 0 ? '足し' : '引き'}ますか？（0より下にはなりません）`);
            };
        });
        $$('#k-main .k-item-off').forEach(b => { b.onclick = () => ask({ t: 'item', item: b.dataset.item, on: false, name: itemName(b.dataset.item) }, `「${itemName(b.dataset.item)}」を取り上げますか？`); });
        const gg = $('#k-main .k-give-go');
        if (gg) gg.onclick = () => { const v = $('#k-main .k-give-sel').value; if (!v) { toast('渡す物を選んでください', true); return; } ask({ t: 'item', item: v, on: true, name: itemName(v) }, `「${itemName(v)}」を渡しますか？`); };
        $$('#k-main .k-cmd-cancel').forEach(b => { b.onclick = async () => { this.userDone(await this.userPost('cancel', { cid: +b.dataset.cid }), 'やめました'); }; });
        const rs = $('#k-main .k-u-restore');
        if (rs) rs.onclick = async () => {
            if (!await this.ask('復旧コードを出しますか？\n受け取ると、今その人が使っている端末があれば、そちらのデータは消えます。', '出す')) return;
            const res = await this.userPost('restore', { id });
            if (!res.ok) { toast(res.error || 'できませんでした', true); return; }
            const box = $('#k-main .k-restore-code');
            const until = new Date(res.expires);
            box.innerHTML = `<b>${esc(res.code.replace(/(.{4})(?=.)/g, '$1-'))}</b><small>${until.getMonth() + 1}/${until.getDate()} ${until.getHours()}:${String(until.getMinutes()).padStart(2, '0')} まで・1回だけ</small>`;
            box.hidden = false;
            rs.hidden = true;
        };
        $('#k-main .k-u-ban').onclick = async () => {
            const on = !u.banned;
            if (!await this.ask(on ? `「${this.roomName(u.name)}」のアカウントを停止しますか？遠隔が使えなくなります（解くこともできます）。` : `「${this.roomName(u.name)}」の停止を解きますか？`, on ? '停止する' : '解く')) return;
            const res = await this.userPost('ban', { id, on });
            if (res.ok) u.banned = on;
            this.userDone(res, on ? '停止しました' : '停止を解きました');
        };
        $('#k-main .k-u-del').onclick = async () => {
            if (!await this.ask(`「${this.roomName(u.name)}」を物理削除しますか？\n名簿・成績・セーブの写しが全部消え、元には戻せません。`, '物理削除する')) return;
            const res = await this.userPost('delete', { id });
            if (!res.ok) { toast(res.error || 'できませんでした', true); return; }
            toast('消しました');
            this.users = (this.users || []).filter(x => x.id !== id);
            // 消した人の画面には戻らず、一覧へ（一つ前が一覧ならそこへ戻る）
            const prev = this.stack[this.stack.length - 1];
            if (prev && prev.tab === 'USERS' && !prev.user) this.back();
            else { this.stack = []; this.go({ tab: 'USERS' }); }
        };
    },
    cmdText(op, itemName) {
        if (op.t === 'dc') return `ドスコイン ${op.add > 0 ? '+' : ''}${op.add.toLocaleString()}`;
        if (op.t === 'moto') return `ちゃんこの素 ${op.add > 0 ? '+' : ''}${op.add.toLocaleString()}`;
        if (op.t === 'item') return `${op.on ? '渡す' : '取り上げる'}：${op.name || itemName(op.item)}`;
        return '？';
    },
    userDone(r, msg) {
        if (!r || !r.ok) { toast((r && r.error) || 'できませんでした', true); return; }
        toast(msg);
        this.paint();
    },

    /**
     * 確かめる窓。はい → true（input があれば打った文字）、やめる → null
     *   （confirm・prompt はアプリの中の画面では出ないことがあるので使わない）
     */
    ask(text, okLabel = 'はい', input = null) {
        return new Promise(done => {
            const el = document.createElement('div');
            el.id = 'k-ask';
            el.innerHTML = `<div class="k-ask-box"><div class="k-ask-text">${esc(text).replace(/\n/g, '<br>')}</div>`
                + (input !== null ? `<input class="k-in k-ask-in" placeholder="${esc(input)}">` : '')
                + `<div class="k-row"><button class="k-btn k-ask-no">やめる</button><button class="k-btn k-btn-main k-ask-ok">${esc(okLabel)}</button></div></div>`;
            document.body.appendChild(el);
            const end = v => { el.remove(); done(v); };
            $('.k-ask-no', el).onclick = () => end(null);
            $('.k-ask-ok', el).onclick = () => end(input !== null ? $('.k-ask-in', el).value.trim() : true);
        });
    },

    // ---------- 自分の設定 ----------
    openMe() {
        const me = Me.get();
        this.openSheet(`<h2 class="k-sheet-title">自分の設定</h2>
            ${Data.demo ? '<div class="k-demo">お試し中：合言葉は admin（野口さん）か member（仲間）</div>' : ''}
            <label class="k-lbl">名前</label><input class="k-in k-me-name" value="${esc(me.name || '')}" maxlength="20">
            <label class="k-lbl">合言葉</label><input class="k-in k-me-key" type="text" value="${esc(me.key || '')}" autocomplete="off" autocapitalize="off" spellcheck="false">
            ${me.role ? `<div class="k-me-role">今は<b>「${me.role === 'admin' ? '編集・承認' : '閲覧・申請'}」</b>権限でログインしています</div>` : ''}
            <div class="k-row"><button class="k-btn k-btn-main k-me-ok">${me.role ? '入りなおす' : '入る'}</button></div>
            <button class="k-btn k-me-reload">最新のスプシを取り込む</button>`);
        $('.k-me-ok').onclick = async () => {
            const name = $('.k-me-name').value.trim(), key = $('.k-me-key').value.trim();
            if (!name || !key) { toast('名前と合言葉を入れてください', true); return; }
            Me.set({ name, key });
            const r = await Data.post({ action: 'whoami' }).catch(e => ({ ok: false, error: e.message }));
            if (!r.ok) { Me.set({ role: null, key: '' }); this.closeSheet(); toast(r.error || '入れませんでした', true); return this.showLogin(); }
            Me.set({ role: r.role });
            this.closeSheet(); this.paintDraftBar(); this.paintTabs();
            if (this.view.tab === 'USERS' && r.role !== 'admin') { this.stack = []; this.view = { tab: 'CHARS' }; }
            toast(r.role === 'admin' ? '野口さんとして入りました' : '仲間として入りました');
            this.paint();
        };
        const rl = $('.k-me-reload');
        if (rl) rl.onclick = () => { this.closeSheet(); this.reload(); };
    },

    openSheet(html) {
        $('#k-sheet .k-sheet-box').innerHTML = html;
        $('#k-sheet').hidden = false;
        requestAnimationFrame(() => $('#k-sheet').classList.add('show'));
    },
    closeSheet() { $('#k-sheet').classList.remove('show'); setTimeout(() => { $('#k-sheet').hidden = true; }, 200); },

    // ---------- カードを見る ----------
    openCard(sheet, row) {
        const { csv, id } = Data.draftedCSV(sheet, row);
        this._cardMsg = { type: 'cardview', sheet, csv, id };
        $('#k-card').hidden = false;
        $('#k-card .k-card-note').textContent = this._cardReady ? '描いています…' : 'カードの画面を読み込んでいます…（はじめは少しかかります）';
        clearTimeout(this._cardSlow);
        this._cardSlow = setTimeout(() => {
            const n = $('#k-card .k-card-note');
            if (!$('#k-card').hidden && n.textContent !== '編集中の値で描いています') n.textContent = 'まだ読み込んでいます…電波の良い所だと早くなります';
        }, 12000);
        const f = $('#k-card-iframe');
        if (this._cardReady) this.sendCard();
        else if (!f.src) f.src = '../card.html';
    },
    sendCard() {
        // ほかの表も、管理部屋で読んだ最新の物（下書き込み）を渡す（景品のカードが力士の表を見る時など）
        const all = {};
        Object.keys(Data.sheets || {}).forEach(k => { if (k !== this._cardMsg.sheet) all[k] = Data.draftedCSV(k).csv; });
        $('#k-card-iframe').contentWindow.postMessage(Object.assign({ all }, this._cardMsg), '*');
    },
    onCardMessage(e) {
        if (e.source !== $('#k-card-iframe').contentWindow) return;
        const m = e.data;
        if (!m || typeof m !== 'object') return;
        if (m.type === 'cardview-ready') {
            this._cardReady = true;
            if (this._cardMsg && !$('#k-card').hidden) this.sendCard();
            if (this._catalogAsk) { this._catalogAsk(); this._catalogAsk = null; }
        }
        if (m.type === 'catalog' && this._catalogWait) { this._catalogWait(m); this._catalogWait = null; }
        if (m.type === 'cardview-shown') $('#k-card .k-card-note').textContent = '編集中の値で描いています';
    },
    closeCard() { $('#k-card').hidden = true; }
};

window.addEventListener('DOMContentLoaded', () => App.start());
