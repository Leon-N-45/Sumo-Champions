/**
 * スモチャン管理部屋（kanri/）の裏方：スプシに入れる Google Apps Script
 *
 *   入れ方は server/kanri/README.md を見ること。
 *
 *   スクリプトのプロパティ（プロジェクトの設定 → スクリプト プロパティ）
 *     ADMIN_KEY        … 野口さんの鍵（自由に編集・承認できる）
 *     MEMBER_KEY       … 仲間の合言葉（申請だけできる）
 *     LINE_TOKEN       … 申請が来た時に知らせる LINE ボットの「チャンネルアクセストークン（長期）」（無ければ知らせない）
 *     LINE_TO          … 知らせる先（グループのID）。ボットを入れたグループで「通知登録 （仲間の合言葉）」と送ると自動で入る
 *     APP_URL          … 管理部屋のURL（通知の文に付ける。無くてもよい）
 *
 *   できること（アプリから呼ぶ）
 *     POST {action:'data', key}      … 表のデータ（見出し・値・数式の列）。合言葉が要る
 *     POST {action:'whoami', key}    … 鍵の確かめ（admin / member）
 *     POST {action:'requests', key}  … 申請の一覧
 *     POST {action:'submit', key, name, title, changes, memo} … 仲間の申請（LINE のグループに通知）
 *     POST {action:'apply', key, changes}                     … 野口さんが直接書き込む
 *     POST {action:'approve', key, id, force} / {action:'reject', key, id, reason}
 *     POST {action:'withdraw', key, name, id} … 出した人が申請を取り消す（申請中の間だけ）
 *     POST {action:'calc', key, sheet, row, values} … 直している途中の行の数式の結果（隠しシートで計算してみる）
 *     POST {action:'tasks', key}                         … 作業依頼の一覧
 *     POST {action:'task', key, name, title, text, who} … 野口さんが作業を頼む（LINE のグループに知らせる）
 *     POST {action:'taskdone', key, name, id, note}     … 頼まれた作業が済んだ（LINE のグループに知らせる）
 *     POST {action:'taskdel', key, id}                  … 作業依頼を消す（野口さんだけ）
 *
 *   changes の1つ：
 *     { op:'set', sheet:'CHARS', row:5, col:'チカラ', before:'6', after:'7', label:'悟りの王' }
 *       row はシートの行番号（見出しが1行目）。before が今の値と違えば「食い違い」として止める
 *     { op:'add', sheet:'CHARS', values:{ 名前:'…', チカラ:'5', … }, label:'新しい力士' }
 */

// 管理部屋で扱う表（スプシのシートの gid。js/core/config.js の SHEET_GID と同じ）
const SHEETS = {
    CHARS:  { gid: 1541301449, title: '力士' },
    GOODS:  { gid: 672717964,  title: '景品' },
    STAGES: { gid: 612947285,  title: '土俵' },
    BGM:    { gid: 1627618732, title: '曲' },
    ALBUMS: { gid: 848223505,  title: 'アルバム' },
    MAIL:   { gid: 1000001,    title: 'お手紙' }
};
const REQ_SHEET = '管理部屋_申請';
const CALC_SHEET = '管理部屋_計算';   // 数式の結果を試しに出す隠しシート（中身は毎回消す）
const REQ_HEAD = ['ID', '日時', '申請者', '状態', '題', '内容', 'メモ', '処理日時', '処理メモ'];
const TASK_SHEET = '管理部屋_作業依頼';
const TASK_HEAD = ['ID', '日時', '依頼者', '状態', '題', '内容', '担当', '完了者', '完了日時', '完了メモ'];

function prop(k) { return PropertiesService.getScriptProperties().getProperty(k) || ''; }

function roleOf(key) {
    if (!key) return null;
    if (prop('ADMIN_KEY') && key === prop('ADMIN_KEY')) return 'admin';
    if (prop('MEMBER_KEY') && key === prop('MEMBER_KEY')) return 'member';
    return null;
}

/**
 * アプリから来た文字を、セルに入れる値に（TRUE/FALSE はチェックボックス用に真偽にする）
 *   = から始まる文字は、数式にならないよう前に ' を付けて文字として入れる
 *   （申請の値に IMPORTXML などの数式を入れて、承認した時や計算した時に外へ読みに行かせる、ということをさせない）
 */
function cellValue(v) {
    if (v === 'TRUE') return true;
    if (v === 'FALSE') return false;
    if (typeof v === 'string' && /^\s*=/.test(v)) return "'" + v;
    return v;
}

/**
 * 書き込む値を確かめる。ゲームは名前や説明を HTML のまま描くので、< > は改行の <br> だけ許す
 *   （<img onerror=…> などを入れられると、ゲームや管理部屋を開いた人の端末で好きな事をされてしまう）
 */
function badValue(changes) {
    for (const c of changes) {
        const vals = c.op === 'add' ? Object.values(c.values || {}) : [c.after];
        for (const v of vals) {
            if (/[<>]/.test(String(v ?? '').replace(/<br\s*\/?>/gi, ''))) return (c.label || '') + ' の ' + (c.col || '値') + '：< と > は使えません（改行は <br> だけ使えます）';
        }
    }
    return '';
}

function json(o) {
    return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function sheetOf(name) {
    const s = SHEETS[name];
    if (!s) throw new Error('知らない表です: ' + name);
    const sh = SpreadsheetApp.getActiveSpreadsheet().getSheets().find(x => x.getSheetId() === s.gid);
    if (!sh) throw new Error('シートが見つかりません: ' + s.title);
    return sh;
}

function reqSheet() {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sh = ss.getSheetByName(REQ_SHEET);
    if (!sh) {
        sh = ss.insertSheet(REQ_SHEET);
        sh.getRange(1, 1, 1, REQ_HEAD.length).setValues([REQ_HEAD]).setFontWeight('bold');
        sh.setFrozenRows(1);
    }
    return sh;
}

// ------------------------------------------------------------------
// 読み出し
// ------------------------------------------------------------------
/** 表の中身は合言葉を付けた POST {action:'data'} でだけ渡す（URL を知っているだけでは読めない） */
function doGet() {
    return json({ ok: false, error: '知らない操作です' });
}

const CACHE_SEC = 300;
function readAllCached(fresh) {
    const cache = CacheService.getScriptCache();
    if (!fresh) {
        const n = Number(cache.get('all_n') || 0);
        if (n) {
            const parts = cache.getAll(Array.from({ length: n }, (_, i) => 'all_' + i));
            const joined = Array.from({ length: n }, (_, i) => parts['all_' + i]);
            if (joined.every(x => x)) { try { return JSON.parse(joined.join('')); } catch (x) { /* 読み直す */ } }
        }
    }
    const data = readAll();
    const text = JSON.stringify(data), size = 90000, put = {};
    let n = 0;
    for (let i = 0; i < text.length; i += size) put['all_' + (n++)] = text.slice(i, i + size);
    put.all_n = String(n);
    try { cache.putAll(put, CACHE_SEC); } catch (x) { /* 覚えられなくても読める */ }
    return data;
}
function forgetCache() { try { CacheService.getScriptCache().removeAll(['all_n', 'req_n']); } catch (x) { /* 無ければ何もしない */ } }

/**
 * 申請の一覧も覚えておく（毎回シートを全部読むと遅い）。書き込む操作をした時・スプシを手で直した時に捨てる
 *   大きい時は 90000 文字ずつに分けて覚える（キャッシュの1つの値は 100KB まで）
 */
function listRequestsCached() {
    const cache = CacheService.getScriptCache();
    const n = Number(cache.get('req_n') || 0);
    if (n) {
        const parts = cache.getAll(Array.from({ length: n }, (_, i) => 'req_' + i));
        const joined = Array.from({ length: n }, (_, i) => parts['req_' + i]);
        if (joined.every(x => x)) { try { return JSON.parse(joined.join('')); } catch (x) { /* 読み直す */ } }
    }
    const list = listRequests();
    const text = JSON.stringify(list), size = 90000, put = {};
    let k = 0;
    for (let i = 0; i < text.length; i += size) put['req_' + (k++)] = text.slice(i, i + size);
    put.req_n = String(k);
    try { cache.putAll(put, CACHE_SEC); } catch (x) { /* 覚えられなくても読める */ }
    return list;
}
function forgetRequests() { try { CacheService.getScriptCache().remove('req_n'); } catch (x) { /* 無ければ何もしない */ } }

/** スプシを手で直した時は、覚えておいた表を捨てる（シンプルトリガー：入れるだけで動く） */
function onEdit(e) {
    forgetCache();
    // 手で直した時も、最終更新日の列がある表なら、直した行にきょうの日付を入れる（最終更新日そのものを直した時・見出しの行は除く）
    try {
        if (!e || !e.range) return;
        const sh = e.range.getSheet();
        const gid = sh.getSheetId();
        if (!Object.keys(SHEETS).some(k => SHEETS[k].gid === gid)) return;
        const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0];
        const c = head.indexOf('最終更新日') + 1;
        if (!c) return;
        const r0 = Math.max(2, e.range.getRow()), r1 = e.range.getLastRow();
        if (r1 < r0) return;
        if (e.range.getColumn() === c && e.range.getLastColumn() === c) return;
        const today = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy/MM/dd');
        for (let r = r0; r <= r1; r++) {
            const cell = sh.getRange(r, c);
            if (!cell.getFormula()) cell.setValue(today);
        }
    } catch (x) { /* 日付を入れられなくても、直した中身はそのまま */ }
}

function readAll() {
    const out = {};
    Object.keys(SHEETS).forEach(name => {
        let sh;
        try { sh = sheetOf(name); } catch (x) { return; }   // 無い表は飛ばす
        const range = sh.getDataRange();
        const values = range.getDisplayValues();
        // 数式の入っている列（2行目以降のどこかに数式がある列）は、アプリでは書き換えさせない
        const formulas = range.getFormulas();
        const formulaCols = [];
        // 数式の列の、各行の数式（R1C1 の形。行に関係なく同じ字になるので、アプリの中で計算するのに使う。kanri/formula.js）
        const r1c1 = {};
        let rc = null;
        (values[0] || []).forEach((h, c) => {
            if (!formulas.some((r, i) => i > 0 && r[c])) return;
            formulaCols.push(String(h).trim());
            if (!rc) rc = range.getFormulasR1C1();
            r1c1[String(h).trim()] = rc.map((r, i) => i > 0 ? r[c] : '');
        });
        out[name] = { title: SHEETS[name].title, values: values, formulaCols: formulaCols, r1c1: r1c1 };
    });
    return out;
}

// ------------------------------------------------------------------
// 書き込み（POST は text/plain の JSON で受ける：ブラウザの事前確認を出さないため）
// ------------------------------------------------------------------
const WRITE_ACTIONS = ['submit', 'apply', 'approve', 'reject', 'withdraw', 'purge', 'task', 'taskdone', 'taskdel'];

function doPost(e) {
    // 書き込む操作だけ順番待ちの鍵をかける（読むだけ・数式の計算は待たせない。前は全部が1つの鍵を待っていて、混むと止まった）
    let lock = null;
    try {
        const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
        if (WRITE_ACTIONS.indexOf(body.action) >= 0) {
            lock = LockService.getScriptLock();
            if (!lock.tryLock(30000)) return json({ ok: false, error: 'ほかの人が書き込み中です。少し待ってからもう一度押してください' });
            forgetRequests();   // 申請のどれかが変わるので、覚えた一覧は捨てる
        }
        // LINE から届いた知らせ（ボットへの書き込み・グループへの招待など）
        if (Array.isArray(body.events)) { lineEvents(body.events); return json({ ok: true }); }
        const role = roleOf(body.key);
        if (!role) return json({ ok: false, error: '合言葉が違います' });
        switch (body.action) {
            case 'whoami': return json({ ok: true, role: role });
            case 'data': return json({ ok: true, sheets: readAllCached(!!body.fresh) });
            case 'requests': return json({ ok: true, requests: listRequestsCached() });
            case 'calc': return json(calc(body));
            case 'submit': return json(submit(body, role));
            case 'apply':
                if (role !== 'admin') return json({ ok: false, error: '直接の書き込みは野口さんだけです' });
                return json(applyAll(body.changes || [], !!body.force));
            case 'withdraw': return json(withdraw(body, role));
            case 'approve':
                if (role !== 'admin') return json({ ok: false, error: '承認は野口さんだけです' });
                return json(approve(body.id, !!body.force, body.note || ''));
            case 'reject':
                if (role !== 'admin') return json({ ok: false, error: '却下は野口さんだけです' });
                return json(setStatus(body.id, '却下', body.reason || ''));
            case 'purge':
                if (role !== 'admin') return json({ ok: false, error: '申請を消すのは野口さんだけです' });
                return json(purge(body.ids));
            case 'tasks': return json({ ok: true, tasks: listTasks() });
            case 'task':
                if (role !== 'admin') return json({ ok: false, error: '作業を頼めるのは野口さんだけです' });
                return json(addTask(body));
            case 'taskdone': return json(doneTask(body));
            case 'taskdel':
                if (role !== 'admin') return json({ ok: false, error: '作業依頼を消すのは野口さんだけです' });
                return json(delTask(body.id));
            default: return json({ ok: false, error: '知らない操作です' });
        }
    } catch (err) {
        return json({ ok: false, error: String(err.message || err) });
    } finally {
        if (lock) { try { lock.releaseLock(); } catch (x) { /* 取れていなければ何もしない */ } }
    }
}

function listRequests() {
    const sh = reqSheet();
    const v = sh.getDataRange().getDisplayValues();
    return v.slice(1).map(r => {
        let changes = [];
        try { changes = JSON.parse(r[5] || '[]'); } catch (x) { changes = []; }
        return { id: r[0], at: r[1], name: r[2], status: r[3], title: r[4], changes: changes, memo: r[6], doneAt: r[7], doneNote: r[8] };
    }).reverse();
}

function submit(body, role) {
    const changes = body.changes || [];
    if (!changes.length) return { ok: false, error: '変更がありません' };
    const bad = badValue(changes);
    if (bad) return { ok: false, error: bad };
    const name = String(body.name || '名無し').slice(0, 20);
    const title = String(body.title || '').slice(0, 60);
    const id = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyMMdd-HHmmss') + '-' + Math.floor(Math.random() * 1000);
    const at = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy/MM/dd HH:mm');
    reqSheet().appendRow([id, at, name, '申請中', title, JSON.stringify(changes), String(body.memo || '').slice(0, 500), '', '']);
    notify(name, title, changes, String(body.memo || ''), id);
    return { ok: true, id: id };
}

function findReqRow(id) {
    const sh = reqSheet();
    const ids = sh.getRange(1, 1, sh.getLastRow(), 1).getDisplayValues();
    for (let i = 1; i < ids.length; i++) if (ids[i][0] === id) return i + 1;
    return 0;
}

function setStatus(id, status, note) {
    const row = findReqRow(id);
    if (!row) return { ok: false, error: '申請が見つかりません' };
    const sh = reqSheet();
    sh.getRange(row, 4).setValue(status);
    sh.getRange(row, 8).setValue(Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy/MM/dd HH:mm'));
    sh.getRange(row, 9).setValue(note);
    return { ok: true };
}

function withdraw(body, role) {
    const row = findReqRow(body.id);
    if (!row) return { ok: false, error: '申請が見つかりません' };
    const sh = reqSheet();
    const status = sh.getRange(row, 4).getDisplayValue();
    if (status !== '申請中') return { ok: false, error: 'この申請はもう「' + status + '」です' };
    if (role !== 'admin' && sh.getRange(row, 3).getDisplayValue() !== String(body.name || '')) return { ok: false, error: '取り消せるのは出した人だけです' };
    return setStatus(body.id, '取り消し', '');
}

/**
 * 取り消した申請を、申請のシートから行ごと消す（野口さんだけ）。ids は消す申請のIDの並び
 *   取り消し以外（申請中・承認・却下）は記録として残すので消さない
 */
function purge(ids) {
    ids = Array.isArray(ids) ? ids.map(String) : [];
    if (!ids.length) return { ok: false, error: '消す申請がありません' };
    const sh = reqSheet();
    const v = sh.getRange(1, 1, sh.getLastRow(), 4).getDisplayValues();
    let n = 0;
    for (let i = v.length - 1; i >= 1; i--) {   // 下から消す（上から消すと行の番号がずれる）
        if (ids.indexOf(v[i][0]) >= 0 && v[i][3] === '取り消し') { sh.deleteRow(i + 1); n++; }
    }
    return { ok: true, deleted: n };
}

function approve(id, force, note) {
    const row = findReqRow(id);
    if (!row) return { ok: false, error: '申請が見つかりません' };
    const sh = reqSheet();
    const status = sh.getRange(row, 4).getDisplayValue();
    if (status !== '申請中') return { ok: false, error: 'この申請はもう「' + status + '」です' };
    const changes = JSON.parse(sh.getRange(row, 6).getValue() || '[]');
    const res = applyAll(changes, force);
    if (!res.ok) return res;
    setStatus(id, '承認', note);
    return res;
}

/** 変更をまとめて書き込む。食い違い（今の値が before と違う）があれば、force でない限り何も書かずに返す */
function applyAll(changes, force) {
    const bad = badValue(changes);
    if (bad) return { ok: false, error: bad };
    const conflicts = [];
    const plan = [];
    changes.forEach((c, i) => {
        const sh = sheetOf(c.sheet);
        const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0].map(h => String(h).trim());
        if (c.op === 'add') { plan.push({ c: c, sh: sh, head: head }); return; }
        const col = head.indexOf(c.col) + 1;
        if (!col) throw new Error('列が見つかりません: ' + c.col);
        if (!(Number(c.row) >= 2)) throw new Error('行の番号がおかしいです: ' + c.row);   // 見出しの行は書き換えさせない
        const cell = sh.getRange(c.row, col);
        if (cell.getFormula()) throw new Error('数式の欄は書き換えられません: ' + c.col);
        const now = cell.getDisplayValue();
        if (String(now) !== String(c.before ?? '')) conflicts.push({ i: i, label: c.label, col: c.col, before: c.before, now: now, after: c.after });
        plan.push({ c: c, cell: cell, sh: sh, head: head });
    });
    if (conflicts.length && !force) return { ok: false, conflict: true, conflicts: conflicts, error: '申請の後にスプシが変わっています' };
    // 最終更新日の列がある表は、書いた行にきょうの日付を入れる
    const today = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy/MM/dd');
    const stamp = (sh, head, row) => {
        const c = head.indexOf('最終更新日') + 1;
        if (c && row >= 2 && !sh.getRange(row, c).getFormula()) sh.getRange(row, c).setValue(today);
    };
    plan.forEach(p => {
        if (p.c.op === 'add') {
            // 空いている行（数式とチェックの外れた箱しか無い行）があれば、そこを使う
            const all = p.sh.getDataRange();
            const dv = all.getDisplayValues(), fm = all.getFormulas();
            let blank = 0;
            for (let r = 1; r < dv.length; r++) {
                if (dv[r].every((v, c) => fm[r][c] || v === '' || v === 'FALSE')) { blank = r + 1; break; }
            }
            if (blank) {
                p.head.forEach((h, c) => {
                    if (fm[blank - 1][c] || !p.c.values || p.c.values[h] === undefined || p.c.values[h] === '') return;
                    p.sh.getRange(blank, c + 1).setValue(cellValue(p.c.values[h]));
                });
                fillFormulas(p.sh, blank);
                stamp(p.sh, p.head, blank);
                return;
            }
            const row = p.head.map(h => (p.c.values && p.c.values[h] !== undefined) ? cellValue(p.c.values[h]) : '');
            const prev = p.sh.getLastRow();
            p.sh.appendRow(row);
            // 数式の列（どすこいパワーなど）は、数式のそろった行から写す
            fillFormulas(p.sh, prev + 1);
            stamp(p.sh, p.head, prev + 1);
        } else {
            p.cell.setValue(cellValue(p.c.after));
            stamp(p.sh, p.head, p.c.row);
        }
    });
    forgetCache();
    return { ok: true, applied: plan.length };
}

/** 数式が一番そろっている行（同じ数なら下の方）。行を足す時のひな形。except の行は除く */
function templateRow(sh, except) {
    const fm = sh.getDataRange().getFormulas();
    let best = 0, n = 0;
    for (let r = 1; r < fm.length; r++) {
        if (r + 1 === except) continue;
        const k = fm[r].filter(f => f).length;
        if (k && k >= n) { n = k; best = r + 1; }
    }
    return best;
}

/** 足した行の、数式の無い欄に、ひな形の行の数式を写す（行の番号は写した先に合わせて変わる） */
function fillFormulas(sh, row) {
    const tpl = templateRow(sh, row);
    if (!tpl) return;
    const lastCol = sh.getLastColumn();
    const tf = sh.getRange(tpl, 1, 1, lastCol).getFormulas()[0];
    const rf = sh.getRange(row, 1, 1, lastCol).getFormulas()[0];
    tf.forEach((f, c) => { if (f && !rf[c]) sh.getRange(tpl, c + 1).copyTo(sh.getRange(row, c + 1)); });
}

/**
 * 数式の結果を試しに出す。行（追加なら一番下の数式のある行）を隠しシートの同じ行番号に写し、
 * 直している値を入れて計算させ、数式の列の表示を返す。元のシートには何も書かない
 */
function calc(body) {
    const sh = sheetOf(body.sheet);
    const lastCol = sh.getLastColumn();
    const head = sh.getRange(1, 1, 1, lastCol).getDisplayValues()[0].map(h => String(h).trim());
    let src = Number(body.row) || 0;
    if (src < 2 || src > sh.getLastRow()) {
        src = templateRow(sh, 0);
        if (!src) return { ok: true, values: {} };
    }
    const lock = LockService.getDocumentLock();
    if (!lock.tryLock(20000)) return { ok: false, error: '計算が混んでいます' };
    try { return calcOn(sh, head, lastCol, src, body.values || {}); }
    finally { lock.releaseLock(); }
}

function calcOn(sh, head, lastCol, src, vals) {
    const ss = sh.getParent();
    let tmp = ss.getSheetByName(CALC_SHEET);
    if (!tmp) { tmp = ss.insertSheet(CALC_SHEET); tmp.hideSheet(); }
    tmp.clear();
    if (tmp.getMaxRows() < src) tmp.insertRowsAfter(tmp.getMaxRows(), src - tmp.getMaxRows());
    if (tmp.getMaxColumns() < lastCol) tmp.insertColumnsAfter(tmp.getMaxColumns(), lastCol - tmp.getMaxColumns());
    sh.getRange(1, 1, 1, lastCol).copyTo(tmp.getRange(1, 1));
    const srcRange = sh.getRange(src, 1, 1, lastCol);
    srcRange.copyTo(tmp.getRange(src, 1));   // 表示の形（数の桁など）も写す
    const fm = srcRange.getFormulas()[0], sv = srcRange.getValues()[0];
    // 数式はそのまま、ほかは直している値で、1行まとめて入れる（同じ行の番号なので数式の指す所は変わらない）
    tmp.getRange(src, 1, 1, lastCol).setValues([head.map((h, c) => fm[c] ? fm[c] : (vals[h] !== undefined ? cellValue(vals[h]) : sv[c]))]);
    SpreadsheetApp.flush();
    const shown = tmp.getRange(src, 1, 1, lastCol).getDisplayValues()[0];
    const out = {};
    head.forEach((h, c) => { if (fm[c]) out[h] = shown[c]; });
    tmp.clear();
    return { ok: true, values: out };
}

// ------------------------------------------------------------------
// 作業依頼（野口さんが頼む → LINE のグループに知らせる → 済んだ人が「作業完了」→ また知らせる）
// ------------------------------------------------------------------
function taskSheet() {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sh = ss.getSheetByName(TASK_SHEET);
    if (!sh) {
        sh = ss.insertSheet(TASK_SHEET);
        sh.getRange(1, 1, 1, TASK_HEAD.length).setValues([TASK_HEAD]).setFontWeight('bold');
        sh.setFrozenRows(1);
    }
    return sh;
}

function listTasks() {
    const v = taskSheet().getDataRange().getDisplayValues();
    return v.slice(1).map(r => ({ id: r[0], at: r[1], name: r[2], status: r[3], title: r[4], text: r[5], who: r[6], doneBy: r[7], doneAt: r[8], doneNote: r[9] })).reverse();
}

function findTaskRow(id) {
    const sh = taskSheet();
    const ids = sh.getRange(1, 1, sh.getLastRow(), 1).getDisplayValues();
    for (let i = 1; i < ids.length; i++) if (ids[i][0] === String(id)) return i + 1;
    return 0;
}

/** 文字としてセルに入れる（= から始まる文字が数式にならないように） */
function plain(v, n) { const t = String(v || '').slice(0, n); return /^\s*=/.test(t) ? "'" + t : t; }

function addTask(body) {
    const title = String(body.title || '').trim();
    if (!title) return { ok: false, error: '作業の題を入れてください' };
    const name = String(body.name || '野口').slice(0, 20);
    const id = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyMMdd-HHmmss') + '-' + Math.floor(Math.random() * 1000);
    const at = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy/MM/dd HH:mm');
    const text = String(body.text || '').trim(), who = String(body.who || '').trim();
    taskSheet().appendRow([id, at, plain(name, 20), '依頼中', plain(title, 60), plain(text, 1000), plain(who, 40), '', '', '']);
    lineText(name + 'さんから作業依頼が届きました。\n＜作業＞\n' + title.slice(0, 60)
        + (who ? '\n＜担当＞\n' + who.slice(0, 40) : '') + (text ? '\n＜内容＞\n' + text.slice(0, 1000) : ''));
    return { ok: true, id: id };
}

function doneTask(body) {
    const row = findTaskRow(body.id);
    if (!row) return { ok: false, error: '作業依頼が見つかりません' };
    const sh = taskSheet();
    const r = sh.getRange(row, 1, 1, TASK_HEAD.length).getDisplayValues()[0];
    if (r[3] !== '依頼中') return { ok: false, error: 'この作業はもう「' + r[3] + '」です' };
    const name = String(body.name || '名無し').slice(0, 20);
    const note = String(body.note || '').trim();
    sh.getRange(row, 4).setValue('完了');
    sh.getRange(row, 8, 1, 3).setValues([[plain(name, 20), Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy/MM/dd HH:mm'), plain(note, 500)]]);
    lineText(name + 'さんが作業を完了しました。\n＜作業＞\n' + r[4] + (note ? '\n＜ひとこと＞\n' + note.slice(0, 500) : ''));
    return { ok: true };
}

function delTask(id) {
    const row = findTaskRow(id);
    if (!row) return { ok: false, error: '作業依頼が見つかりません' };
    taskSheet().deleteRow(row);
    return { ok: true };
}

// ------------------------------------------------------------------
// LINE への知らせ（Messaging API。無料プランは月200通まで。グループへ送ると、グループの人数分を数える）
// ------------------------------------------------------------------
const LINE_API = 'https://api.line.me/v2/bot/message/';

function linePost(path, payload) {
    const token = prop('LINE_TOKEN');
    if (!token) return null;
    return UrlFetchApp.fetch(LINE_API + path, {
        method: 'post', contentType: 'application/json', muteHttpExceptions: true,
        headers: { Authorization: 'Bearer ' + token },
        payload: JSON.stringify(payload)
    });
}

/**
 * LINE から届いた出来事。グループで「通知登録 （仲間の合言葉）」と書かれたら、そのグループを知らせる先にする
 *   （LINE の署名はここでは確かめられないので、合言葉を知っている人だけが登録できるようにしている）
 *   返事（reply）は無料の数に入らない
 */
function lineEvents(events) {
    events.forEach(ev => {
        if (ev.type !== 'message' || !ev.message || ev.message.type !== 'text') return;
        const text = String(ev.message.text || '').trim();
        const m = text.match(/^通知登録\s+(.+)$/);
        if (!m) return;
        const src = ev.source || {};
        const to = src.groupId || src.roomId || src.userId;
        let reply;
        if (!roleOf(m[1].trim())) reply = '合言葉が違います';
        else if (!src.groupId && !src.roomId) reply = 'グループの中で送ってください（個人のトークには知らせません）';
        else {
            PropertiesService.getScriptProperties().setProperty('LINE_TO', to);
            reply = 'このグループに、スモチャン管理部屋の申請を知らせます';
        }
        if (ev.replyToken) linePost('reply', { replyToken: ev.replyToken, messages: [{ type: 'text', text: reply }] });
    });
}

function notify(name, title, changes, memo, id) {
    const to = prop('LINE_TO');
    if (!to || !prop('LINE_TOKEN')) return;
    const lines = changes.slice(0, 8).map(c => {
        const where = (SHEETS[c.sheet] ? SHEETS[c.sheet].title : c.sheet) + (c.label ? '「' + c.label + '」' : '');
        if (c.op === 'add') return '・' + where + ' を追加';
        return '・' + where + ' ' + c.col + '：' + (c.before === '' ? '（空）' : c.before) + ' → ' + (c.after === '' ? '（空）' : c.after);
    });
    if (changes.length > 8) lines.push('…ほか ' + (changes.length - 8) + ' 件');
    const text = name + 'さんからデータの変更申請が届きました。\n＜変更内容＞\n' + lines.join('\n')
        + (memo ? '\n＜ひとこと＞\n' + memo : '');
    try { linePost('push', { to: to, messages: [{ type: 'text', text: text.slice(0, 4900) }] }); }
    catch (x) { /* 知らせられなくても申請は残る */ }
}

/** LINE のグループに文を送る（知らせる先・トークンが無ければ何もしない。送れなくても記録は残る） */
function lineText(text) {
    const to = prop('LINE_TO');
    if (!to || !prop('LINE_TOKEN')) return;
    try { linePost('push', { to: to, messages: [{ type: 'text', text: String(text).slice(0, 4900) }] }); }
    catch (x) { /* 知らせられなくても記録は残る */ }
}

/** 入れた後に一度だけ実行：LINE のグループに試しの知らせを送る（エディタの▶で実行） */
function testNotify() {
    if (!prop('LINE_TO')) throw new Error('まだ知らせる先がありません。ボットを入れたグループで「通知登録 （仲間の合言葉）」と送ってください');
    notify('テスト', '試しの知らせ', [{ op: 'set', sheet: 'CHARS', label: 'テスター君', col: 'チカラ', before: '5', after: '6' }], 'これは試しです', 'test');
}
