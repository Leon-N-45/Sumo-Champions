/**
 * data.js
 * 外部データ（CSV）の読み込みと適用を担当するファイル
 */

let RIKISHI_DATA = [];
let BGM_DATA = [];
let ALBUM_DATA = [];
let STAGE_DATA = [];   // 土俵（ステージ）のカード：スプシの Stages シート
let GOODS_DATA = [];   // ガチャんこの景品：スプシの Goods シート（js/room/dressing.js・js/room/gachanko.js）

// ユーティリティ: 待機関数
const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// CSVを行・列に分ける。"…" で囲まれた欄の中のカンマ・改行・""（"そのもの）もそのまま読む
// （例：技能の説明「相手のチカラが8,9,10の時…」がカンマで分かれて列がずれないように）
function splitCSV(text) {
    const rows = []; let row = [], cell = '', q = false;
    const s = text.replace(/\r\n?/g, '\n').trim();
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

// CSVパース関数
function parseCSV(text) {
    const lines = splitCSV(text);
    const headers = lines[0].map(h => h.trim());
    return lines.slice(1).map(values => {
            return headers.reduce((obj, header, index) => {
                    obj[header] = values[index] ? values[index].trim() : "";
                    return obj;
                }, {});
        });
}

/**
 * スプシのキー（例: "ACTION_SPEED_BASE"）を
 * CONFIGオブジェクト（例: CONFIG.ACTION.SPEED_BASE）にマッピングして適用する
 */
// シートのキー名とプログラム側の置き場所がずれているものの読み替え
const CONFIG_KEY_ALIASES = {
    CLASH_POWER_RATE: 'DAMAGE_CLASH_POWER_RATE'
};

function applyConfigValue(key, value) {
    if (!key || value === "" || isNaN(value)) return;
    const numVal = parseFloat(value);
    key = CONFIG_KEY_ALIASES[key] || key;

    // AIパラメータの特別処理 (AI_LV1_REACTION -> CONFIG.AI.LV1_REACTION)
    if (key.startsWith("AI_LV")) {
        const prop = key.replace("AI_", "");
        if (CONFIG.AI) CONFIG.AI[prop] = numVal;
        return;
    }

    // カテゴリマッチング
    for (const cat in CONFIG) {
        if (key.startsWith(cat + '_')) {
            const propName = key.replace(cat + '_', '');

            if (typeof CONFIG[cat] === 'object') {
                // 3階層目チェック (例: CHARGE_THRESHOLDS_SUPER_PUSH)
                for (const subCat in CONFIG[cat]) {
                    if (propName.startsWith(subCat + '_')) {
                        const subProp = propName.replace(subCat + '_', '');
                        if (CONFIG[cat][subCat] !== undefined) {
                            CONFIG[cat][subCat][subProp] = numVal;
                            return;
                        }
                    }
                }
                // 2階層目 (通常)
                CONFIG[cat][propName] = numVal;
                return;
            }
        }
    }
}

/**
 * シート1枚分のCSVを取得する。
 *
 * OFFLINE_MODE が true のときは通信せず data_local.js の内容だけを使う。
 * false のときはスプシを取りに行き、失敗・遅延した場合は data_local.js へ退避する。
 * いずれの場合も戻り値はCSVのテキスト（取得できなければ null）。
 */
async function getSheetCsv(key) {
    const local = (typeof LOCAL_CSV !== 'undefined') ? LOCAL_CSV[key] : null;

    // デバッグルームの「スプシから読み込み直す」を押したタブだけは、スプシを読む
    let liveData = false;
    try { liveData = sessionStorage.getItem('sumocham-live-data') === '1'; } catch (e) { liveData = false; }
    if (typeof OFFLINE_MODE !== 'undefined' && OFFLINE_MODE && !liveData) {
        if (!local) console.warn(`[offline] ${key} がdata_local.jsにありません。`);
        return local || null;
    }

    const url = DATA_URLS[key];
    if (!url) return local || null;

    // 応答が返らないまま起動が止まるのを防ぐため、必ず時間で打ち切る
    const limitMs = (typeof FETCH_TIMEOUT_MS !== 'undefined') ? FETCH_TIMEOUT_MS : 5000;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), limitMs);
    try {
        const res = await fetch(url + `&_t=${Date.now()}`, { signal: ctrl.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return await res.text();
    } catch (e) {
        console.warn(`[${key}] 取得に失敗したためローカルデータを使用します:`, e.message);
        return local || null;
    } finally {
        clearTimeout(timer);
    }
}

async function loadExternalData() {
    try {
        console.log(
            (typeof OFFLINE_MODE !== 'undefined' && OFFLINE_MODE)
                ? "データの読み込みを開始します...(オフライン)"
                : "データの読み込みを開始します...(スプシ参照)"
        );

        // 1. Configデータの取得
        {
            const text = await getSheetCsv('CONFIG');
            if (text) {
                // ヘッダーなし、D列(idx 3)がKey, G列(idx 6)がValue
                splitCSV(text).forEach(cols => {
                        if (cols.length >= 6) {
                            applyConfigValue(cols[3]?.trim(), cols[6]?.trim());
                        }
                    });
                console.log("Configデータを適用しました。");
            }
        }

        // 2. キャラクターデータの取得
        {
            const text = await getSheetCsv('CHARS');
            if (text) {
                const rows = parseCSV(text);

                // 身長スコア／体重スコアは1〜5を想定している（体重だけは 6 まで。勝る武者の専用の大きさ）。
                // 実寸(184cmなど)が入ると体が十数倍に引き伸ばされて表示が壊れるため、
                // 範囲内へ収めたうえで、どの力士が範囲外だったかを記録する。
                const outOfRange = [];
                const toScore = (raw, label, charName, max = 5) => {
                    const n = parseInt(raw);
                    if (!Number.isFinite(n)) return 3;
                    if (n < 1 || n > max) {
                        outOfRange.push(`${charName}の${label}=${n}`);
                        return Math.min(max, Math.max(1, n));
                    }
                    return n;
                };

                RIKISHI_DATA = rows.map((row, i) => {
                        if (!row['名前'] && !row['Name']) return null;
                        return {
                            id: parseInt(row['ID'] || i),
                            draft: !String(row['ID'] ?? '').trim(),   // ID が空欄の行は準備中

                            name: row['名前'] || "Unknown",
                            nickname: (row['二つ名'] || row['通り名'] || "").trim(), // 名前に添える二つ名
                            img: row['画像ファイル'] || "",
                            skin: (row['特殊スキンファイル'] || '').trim(),   // 身支度で選べる特殊スキン（顔画像。無ければ空）
                            desc: (row['タイプ'] || "バランス").replace("ギジュツ", "テクニック") + "タイプ",
                            playType: (row['タイプ'] || "バランス").replace("ギジュツ", "テクニック"),
                            aiType: row['思考'] || "素直",
                            power: parseInt(row['チカラ'] || 5),
                            tech: parseInt(row['ギジュツ'] || row['テクニック'] || 5),
                            speed: parseInt(row['ハヤサ'] || 5),
                            stamina: parseInt(row['タイリョク'] || 5),
                            spirit: parseInt(row['キモチ'] || 5),
                            reversal: parseInt(row['ギャクテン'] || 5),
                            voice: row['音声ファイル'] || "",
                            slot: parseInt(row['Slot'] || row['配置']),
                            total: parseInt(row['どすこいパワー'] || 0),
                            // 技能（「なし」・空欄は技能なし。中身は js/game/skills.js）
                            skillName: (row['技能名'] || '').trim(),
                            skillDesc: (row['技能説明'] || '').trim(),
                            skillRuby: (row['ルビ'] || '').trim(),   // 技能名のカタカナのルビ
                            height: toScore(row['身長スコア'], '身長スコア', row['名前']),
                            weight: toScore(row['体重スコア'], '体重スコア', row['名前'], 6),
                            category: row['カテゴリ'] || "現役",
                            costume: (row['衣装'] || "").trim(), // 体画像の出し分け（例: ドレス）
                            // 体の肌の色（#e0a07a のような色の番号）。空なら顔の絵の肌色に合わせる（js/room/dressing.js）
                            skinColor: /^#?[0-9a-f]{6}$/i.test((row['肌の色'] || '').trim()) ? '#' + (row['肌の色'] || '').trim().replace('#', '').toLowerCase() : '',
                            bgImage: (row['背景画像'] || "").trim(), // 専用背景（空ならタイプ別の背景）
                            'コスト': parseInt(row['コスト'] || 0) // 団体戦の編成コスト
                        };
                    }).filter(d => d !== null);

                // 並び順はIDで決まる。未設定(NaN)は末尾へ。
                // 0は有効な値なので || で弾かないこと
                const orderOf = (d) => Number.isFinite(d.id) ? d.id : 999;
                RIKISHI_DATA.sort((a, b) => orderOf(a) - orderOf(b));
                // 新力士入門で作った力士（この端末に保存）を後ろに加える
                if (typeof CustomRikishi !== 'undefined') CustomRikishi.injectAll();
                console.log("キャラクターデータを読み込みました:", RIKISHI_DATA.length + "件");

                if (outOfRange.length) {
                    console.warn(
                        '身長スコア／体重スコアが想定範囲(1〜5。体重は6まで)を外れています。\n'
                        + '  実寸(cm/kg)が入っていると体が極端に伸びるため、1〜5へ丸めて表示しています。\n'
                        + '  該当: ' + outOfRange.join(' / ') + '\n'
                        + '  Charactersシートの「身長スコア」「体重スコア」列を見直してください。'
                    );
                }
            }
        }
        // 3. アルバムデータの取得
        {
            const text = await getSheetCsv('ALBUMS');
            if (text) {
                const rows = parseCSV(text);

                ALBUM_DATA = rows.map(row => {
                        if (!row['ID']) return null;
                        return {
                            id: row['ID'],
                            name: row['アルバム名'] || "Unknown Album",
                            img: row['ジャケット画像ファイル名'] || "",
                            category: row['カテゴリ'] || "その他",
                            categoryId: parseInt(row['カテゴリID'], 10) || 999
                        };
                    }).filter(d => d !== null);

                console.log("アルバムデータを読み込みました:", ALBUM_DATA.length + "件");
            }
        }

        // 4. BGMデータの取得
        {
            const text = await getSheetCsv('BGM');
            if (text) {
                const rows = parseCSV(text);

                BGM_DATA = rows.map(row => {
                        return {
                            file: row['ファイル名'],
                            name: row['曲名'] || "Unknown Track",
                            albumId: row['アルバムID'] || "" // アルバム別フィルタリングに使用
                        };
                    }).filter(data => data.file);

                console.log("BGMデータを読み込みました:", BGM_DATA.length + "件");
            }
        }

        // 5. 土俵（ステージ）データの取得
        {
            const text = await getSheetCsv('STAGES');
            if (text) {
                const rows = parseCSV(text);
                STAGE_DATA = rows.map(row => {
                        const id = parseInt(row['ID'], 10);
                        if (isNaN(id)) return null;
                        return {
                            id,
                            name: row['ステージ名'] || '',
                            img: (row['ステー時画像ファイル'] || row['ステージ画像ファイル'] || '').trim(),
                            type: row['タイプ'] || '',
                            desc: row['説明'] || ''
                        };
                    }).filter(d => d !== null);
                console.log("土俵データを読み込みました:", STAGE_DATA.length + "件");
            }
        }

        // 6. ガチャんこの景品（Goods シート）
        //    ID・レアリティ（1-極／2-特上／3-上／4-並）・配置（同じ格の中の並び順）・装飾名・装飾タイプ（装飾／まわし（画像ファイルがあれば化粧まわし）／特殊スキン）・画像ファイル名・説明
        {
            const text = await getSheetCsv('GOODS');
            if (text) {
                const TIER = { '極': 'kiwami', '特上': 'tokujo', '上': 'jo', '並': 'nami' };
                const KIND = { '装飾': 'acc', 'まわし': 'maw', '化粧まわし': 'kesho', '特殊スキン': 'skin' };
                GOODS_DATA = parseCSV(text).map(row => {
                        const id = parseInt(row['ID'], 10);
                        const tier = TIER[String(row['レアリティ'] || '').replace(/^\s*\d+\s*-\s*/, '').trim()];
                        let kind = KIND[String(row['装飾タイプ'] || '').trim()];
                        // 化粧まわしも装飾タイプは「まわし」。画像ファイルがあるまわしは化粧まわしとして扱う（無いのは色だけのまわし）
                        if (kind === 'maw' && String(row['画像ファイル名'] || '').trim()) kind = 'kesho';
                        const name = String(row['装飾名'] || '').trim();
                        if (!tier || !kind || (isNaN(id) && !name)) return null;
                        return {
                            // key：持ち物の名前に使う。ID があれば ID、空なら装飾名（後で ID を入れると別の物として扱われる）
                            id, key: isNaN(id) ? name : String(id), tier, kind,
                            order: parseInt(String(row['配置'] || '').replace(/^\s*\d+\s*-\s*/, ''), 10) || 0,   // 「1-3」（格-順番）でも「3」でも、順番の数を読む
                            name,
                            img: String(row['画像ファイル名'] || '').trim(),   // assets/img/goods の中
                            desc: String(row['説明'] || '').trim()
                        };
                    }).filter(d => d !== null);
                console.log("景品データを読み込みました:", GOODS_DATA.length + "件");
            }
        }

    } catch (e) {
        console.error("データ読み込みエラー:", e);
    }
}