/**
 * config.js
 * ゲームの設定値、定数、参照URLを管理するファイル
 */

// ============================================================
// ■ 参照スプレッドシート
// ------------------------------------------------------------
// 公開URLに含まれる "2PACX-..." の部分。
// 編集はこちら: https://docs.google.com/spreadsheets/d/1jyNjo6whQ_zzEDlIpVFNHb2nKfjZgUejTztTYF89puI/edit
// ============================================================
const SHEET_ID = '2PACX-1vSvQvaLULzjaLu5XmU5BrsGiuKVjW2I4Gz6M-16NUYVaxsX1V2vrRQWnk6pBdwZy1Sl1N2YMTeyD9q-';

const SHEET_GID = {
    CONFIG: '1162573541',
    CHARS:  '1541301449',
    BGM:    '1627618732',
    ALBUMS: '848223505',
    STAGES: '612947285',
    GOODS:  '672717964',   // ガチャんこの景品（装飾・まわし・特殊スキン）
    MAIL:   '1000001',     // お手紙（お知らせ・プレゼント。js/room/mail.js。tools/build_data.js が写す）
    SHOGO:  '1587044283',  // 称号（名声の画面。tools/build_data.js が写す）
    BANZUKE: '2126163947', // 出世街道の初期番付とモブ力士（tools/build_data.js が写す）
    KEIKO:  '81993549'           // 稽古の文（js/room/keiko.js の applySheet）。シートを作ったら、その gid の数字を入れる（空の間は写さない）
};

const sheetCsvUrl = (gid) =>
    `https://docs.google.com/spreadsheets/d/e/${SHEET_ID}/pub?gid=${gid}&single=true&output=csv`;

const DATA_URLS = {
    CONFIG: sheetCsvUrl(SHEET_GID.CONFIG),
    CHARS:  sheetCsvUrl(SHEET_GID.CHARS),
    BGM:    sheetCsvUrl(SHEET_GID.BGM),
    ALBUMS: sheetCsvUrl(SHEET_GID.ALBUMS),
    STAGES: sheetCsvUrl(SHEET_GID.STAGES),
    GOODS:  sheetCsvUrl(SHEET_GID.GOODS)
    // お手紙（MAIL）はここに無い：スプシを直接読まず、公開した時の写し（data_local.js）だけを読む。送信にチェックを付けても公開するまで届かない
};

// ============================================================
// ■ 無操作時の自動復帰
// ------------------------------------------------------------
// タイトル以外の画面で、この秒数だけ操作がなければタイトルへ戻す。
// 遊んでいる人が途中で離れても、次の人がタイトルから始められるようにする。
// 0 にすると無効。
// ============================================================
const IDLE_RETURN_SECONDS = 0;   // 0 = 無操作でタイトルへ戻す仕組みを使わない

// 遠征（オンライン対戦）の仲介サーバー（Cloudflare Workers）。中身は server/signaling
const ONLINE_SIGNAL_URL = 'https://sumocham-signal.leon-noguchi.workers.dev';
// 端末同士の直接通信で、自分の住所（通信先）を調べるための公開サーバー（無料）
const ONLINE_STUN_SERVERS = ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'];

// ============================================================
// ■ 個人戦の取組数
// ------------------------------------------------------------
// null なら相撲形式の画面から選べる。3 なら3番勝負の二本先取、1 なら1番勝負に固定する。
// ============================================================
const FIXED_MATCH_COUNT = null;

// ============================================================
// ■ 取組中のBGM
// ------------------------------------------------------------
// 空文字なら選曲できる。ファイル名を入れるとその1曲に固定する。
// ============================================================
const FIXED_BATTLE_BGM = '';

// ============================================================
// ■ オフラインモード
// ------------------------------------------------------------
// true  … スプシを毎回読みに行かず、js/core/data_local.js のデータだけで動く（起動が速く、通信の影響を受けない）
// false … 起動のたびにスプシを参照する。失敗・遅延した場合は data_local.js へ自動的に退避する
//
// スプシを編集したら、tools/update_data.bat（中身は node tools/build_data.js）を実行して
// data_local.js を焼き直し、公開すること
// ============================================================
const OFFLINE_MODE = true;

// スプシ参照時の打ち切り時間（ミリ秒）。応答が返らないまま起動が止まるのを防ぐ。
const FETCH_TIMEOUT_MS = 5000;

const CONFIG = {
    DEBUG: 0,

    // ■ システム定数 (SYSTEM_...)
    SYSTEM: {
        STAGE_WIDTH: 1200,      // ステージ全幅
        CENTER_X: 600,          // ステージ中心X
        RIKISHI_WIDTH: 130,     // 力士画像の幅
        START_OFFSET: 200       // 初期配置オフセット (SYSTEM_START_OFFSET)
    },

    // ■ ゲームルール (GAME_RULES_...)
    GAME_RULES: {
        RING_EDGE_RIGHT: 1085,
        RING_EDGE_LEFT: 115,
        EDGE_ZONE_WIDTH: 120,
        REV_ZONE_RATE: 0.25,   // ギャクテンが発動する所：土俵の左右の端からこの割合（js/game/player.js の getStats）
        HIT_DIST: 100,
        THROW_RANGE: 120
    },

    // ■ ダメージ・判定 (DAMAGE_...)
    DAMAGE: {
        RINGOUT_PENALTY: 999,
        BASE_PUSH: 5,
        BASE_THROW: 15,
        BASE_THRUST: 8,
        CLASH_POWER_RATE: 0.5   // シートでは CLASH_POWER_RATE（data.js で読み替える）
    },

    // ■ 物理演算 (PHYSICS_...)
    PHYSICS: {
        GRAVITY: 0.8,
        // 速度を上げたので、滑りすぎないよう摩擦を強く(値を小さく)する
        FRICTION: 0.75,         // 元 0.85
        // 押し合う力を強くする
        PUSH_POWER_BASE: 3.5,   // 元 2
        SCALE_1: 0.75,
        SCALE_2: 0.85,
        SCALE_3: 1.0,
        SCALE_4: 1.15,
        SCALE_5: 1.3
    },

    // ■ アクション (ACTION_...)
    ACTION: {
        // 基本スピードを大幅アップ（ここがキビキビ感の命）
        SPEED_BASE: 8,        // 元 5 (2.8から倍増以上)

        MOVE_BACK_RATE: 0.6,
        SPEED_CHARGING_MOD: 0.3,
        CHARGE_BACK_RATE: 0.1,

        // 衝突時の弾かれ速度を上げ、重さを消す
        REBOUND_VELOCITY: 15,   // 元 8

        // 硬直時間を短くして、サクサク動けるようにする
        COOLDOWN_TIME: 40,      // 元 60
        INASHI_DURATION_BASE: 20, // 元 30
        INASHI_TECH_MOD: 2,
        STUMBLE_DURATION: 30,   // 元 45
        STUN_TIME_PUSH: 15,     // 元 20
        STUN_TIME_THROW: 30,    // 元 40

        // ぶちかまし後のダウンタイム（攻撃側が動き出せるまでの操作不能フレーム）。
        // ハヤサに反比例して決まる: cooldown = BASE * REF_SPEED / speed
        // ハヤサ=REF_SPEED のとき BASE フレーム。ハヤサが下がるほど長くなる。
        BUCHI_DOWNTIME_BASE: 20,        // 通常ぶちかましの基準フレーム（30 → 20：撃った後の隙を短く）
        THROW_COOLDOWN: 30,             // 掴み投げを投げた側の動けない時間（20 → 30）
        THROW_WHIFF_COOLDOWN: 50,       // 掴み投げが届かなかった時（40 → 50）
        BUCHI_CLASH_DOWNTIME_BASE: 40,  // 相打ち（大激突）の基準フレーム（現状の値）
        BUCHI_DOWNTIME_REF_SPEED: 10,   // 基準となるハヤサ
        BUCHI_DOWNTIME_MAX: 80,         // ダウンタイム上限（低ハヤサ時の暴走防止。120 → 80。相打ちもこの上限）

        // 溜めながら横に動いている間のゲージの増え方（1で減速なし、0.5で半分）
        CHARGE_MOVE_GAIN_RATE: 0.5,

        SWAP_DIST_NORMAL: 120,
        SWAP_DIST_SUPER: 250   // ACTION_SWAP_DIST_SUPER
    },

    // ■ ステータス補正・押し合い (STATUS_...)
    STATUS: {
        PWR_DMG_RATE: 0.1,      // 1.0 + (power-5) * rate の計算に使用
        PUSH_BASE_RATE: 0.8,
        PUSH_DIST_CONVERT: 0.4,
        PUSH_VS_CHARGE: 1.5,    // チャージ中の踏ん張り倍率（割り算に使用）
        GRAPPLE_SPD_RATE: 0.5,
        GRAPPLE_COST_RATE: 0.2,
        SP_PUSH_BASE: 50,
        SP_PUSH_RATE: 20,
        SP_SELF_BACK_RATE: 0.2,
        TECH_CHARGE_RATE: 0.25,
        SPD_MOVE_RATE: 0.15,
        SPD_BRAKE_RATE: 0.02,
        HP_PER_STAMINA: 20,
        SPIRIT_BUFF_RATE: 0.05,
        REV_BUFF_RATE: 0.06
    },

    // ■ スタミナ消費 (STAMINA_...)
    STAMINA: {
        INIT: 100,
        MAX_DECAY: 0.05,
        CHARGE_COST: 0.2,

        // 待機時間を短縮 (約3.3秒)
        RECOVERY_DELAY: 200,

        // PARRY_COST: 10,
        SWAP_COST_NORMAL: 15,
        MISS_PENALTY: 20,

        // 回復スピードを遅くする
        RECOVER_IDLE: 0.05,  // 元は 0.1
        RECOVER_MOVE: 0.02,  // 元は 0.05

        PUSH_COST: 0.3,
        MOVE_COST: 0.15,
        SUPER_PUSH_COST: 40,
        SUPER_SWAP_COST: 50
    },

    // ■ チャージ設定 (CHARGE_...)
    CHARGE: {
        // シートの CHARGE_THRESHOLDS_SUPER_PUSH / _SUPER_SWAP がここへ入る
        THRESHOLDS: { SUPER_PUSH: 50, SUPER_SWAP: 75 },
        TRICK_SWAP: 50,            // 変幻自在（雷雨）は、掴み投げをこの量で出せる
        BASE_GAIN: 0.5,            // CHARGE_BASE_GAIN
        // 溜めていない間に、ゲージが毎フレーム減る量（0.2で、満タンから約8秒で空になる）。
        // 逃げながら溜めておく戦い方が強くなりすぎないように（寄られた時の半減はやめた）
        DECAY: 0.2
    },

    // ■ AIパラメータ (LV1=幕下 〜 LV7=横綱)
    //   REACTION:思考間隔(小さいほど速い) / MISTAKE:無駄行動率 / ACCURACY:判断の正確さ / INASHIRATE:いなし精度
    AI: {
        LV1_REACTION: 64, LV1_MISTAKE: 0.55, LV1_ACCURACY: 0.22, LV1_INASHIRATE: 0.03,
        LV2_REACTION: 52, LV2_MISTAKE: 0.42, LV2_ACCURACY: 0.35, LV2_INASHIRATE: 0.06,
        LV3_REACTION: 42, LV3_MISTAKE: 0.32, LV3_ACCURACY: 0.48, LV3_INASHIRATE: 0.11,
        LV4_REACTION: 32, LV4_MISTAKE: 0.22, LV4_ACCURACY: 0.62, LV4_INASHIRATE: 0.18,
        LV5_REACTION: 25, LV5_MISTAKE: 0.15, LV5_ACCURACY: 0.74, LV5_INASHIRATE: 0.26,
        LV6_REACTION: 18, LV6_MISTAKE: 0.09, LV6_ACCURACY: 0.86, LV6_INASHIRATE: 0.34,
        LV7_REACTION: 9,  LV7_MISTAKE: 0.02, LV7_ACCURACY: 0.97, LV7_INASHIRATE: 0.45
    },

    // ■ UI設定 (UI_...)
    UI: {
        DMG_DURATION: 60,
        GYOJI_INTERVAL_MAX: 2500,
        GYOJI_INTERVAL_MIN: 800,
        // 必殺技の見た目の動き（ミリ秒）。見た目だけを動かし、勝敗や操作のタイミングは変えない
        THROW_FLIGHT_MS: 600,   // 掴み投げで相手が一回転しながら背後へ飛ばされ、着地するまでの時間（元 約765）
        THROW_STUN_MS: 650,     // 着地した後にふらつく時間（とどめの時はふらつかない）
        THRUST_SPIN_MS: 300,    // ぶちかましで相手が左右に回りながら飛ばされる時間
        THRUST_SPIN_TURNS: 2,   // その間に回る回数
        THRUST_STUN_MS: 530,    // 止まった後にふらつく時間（とどめの時はふらつかない）
        FINISH_SLOW_RATE: 2.5,  // 必殺技がとどめになった時、動きを何倍ゆっくりにするか
        FINISH_VOICE_RATE: 0.7, // その時の「どすこい」の再生速度（1で通常、小さいほどゆっくり。声の高さは変わらない）
        FINISH_ZOOM_MAX: 2.2,   // その時にカメラを寄せる最大倍率
        SPECIAL_POSE_MS: 600    // ぶちかまし・掴み投げの技を出した側の構えを見せる時間
    }
};

/* =========================================================
   共通ユーティリティ（全スクリプトから利用）
   ========================================================= */

// CONFIG の値をドット区切りパスで安全に取得する。
// 指定パスが未定義/null の場合のみ fallback を返す（0 や false はそのまま採用）。
// 例: cfg('GAME_RULES.HIT_DIST', 100) === (CONFIG.GAME_RULES && CONFIG.GAME_RULES.HIT_DIST) ? ... : 100
function cfg(path, fallback) {
    let v = CONFIG;
    const parts = path.split('.');
    for (let i = 0; i < parts.length; i++) {
        if (v == null || v[parts[i]] === undefined || v[parts[i]] === null) return fallback;
        v = v[parts[i]];
    }
    return v;
}

// スピード(1〜10)に応じたプレビューアニメの再生秒数（力士選択・編成プレビュー共通）
const SPEED_ANIM_DURATIONS = [1.75, 1.50, 1.35, 1.20, 1.05, 0.90, 0.75, 0.60, 0.45, 0.30];
function speedAnimDuration(speed) {
    const idx = Math.max(0, Math.min((speed || 5) - 1, 9));
    return SPEED_ANIM_DURATIONS[idx];
}

// ============================================================
// ■ 体画像（衣装）の出し分け
// ------------------------------------------------------------
// スプレッドシートの「衣装」列で、力士ごとの体画像を切り替える。
//
// 下の対応表にある値を書くと assets/img/body/<p1|p2>_<接尾辞>.png が使われる。
//   例) 衣装列に「ドレス」→ body/p1_dress.png / body/p2_dress.png
// 空欄なら通常のまわし姿 body/p1.png / body/p2.png になる。
//
// 衣装を増やすときは、画像を assets/img/body に置いてこの表へ1行足すだけでよい。
//   例) '紋付': 'montsuki' → body/p1_montsuki.png / body/p2_montsuki.png を用意する
// ============================================================
const COSTUME_BODY_SUFFIX = {
    'まわし': '',        // 通常のまわし姿（body/p1.png / body/p2.png）
    'ドレス': 'dress'
};
/**
 * 「衣装」列に「女性」と書いた力士の体：黒いタンクトップとスパッツを着けた体（body/f.png・f_sit.png … / CPU は fcpu.png …）。
 * ふつうの体と形は同じなので、ポーズ・まわしの色・化粧まわし・肌の色も全部そのまま使える。1P・2P は同じ絵。
 * 絵は design/josei/make_josei.js が作る
 */
const FEMALE_COSTUME = '女性';

// 「衣装」列がまだ無いスプレッドシート向けの予備判定。
// 衣装列に値が入っている力士では、こちらは参照されない。
const DRESS_NAME_PREFIXES = ['北居の星'];

// その力士が使う体画像の接尾辞を返す（通常のまわし姿なら空文字）
function costumeSuffix(charData) {
    if (!charData) return '';

    const costume = (charData.costume || '').trim();
    if (costume) return COSTUME_BODY_SUFFIX[costume] || '';

    // 衣装列が未設定の場合のみ、名前の先頭一致で判定する
    const name = charData.name || '';
    return DRESS_NAME_PREFIXES.some(prefix => name.startsWith(prefix))
        ? COSTUME_BODY_SUFFIX['ドレス']
        : '';
}

function usesDressBody(charData) {
    return costumeSuffix(charData) === COSTUME_BODY_SUFFIX['ドレス'];
}

/**
 * 力士の体画像のファイル名を決める（assets/img から見た場所。例: 'body/p1.png'）。
 *   playerId : 'p1' | 'p2'（詳細表示など、それ以外の値は p2 の見た目を使う）
 *   isCPU    : CPU操作なら true（CPU専用のグレーの体を使うため衣装は反映しない）。出世街道の相手は CPU でもふつうの体（肌は顔の色）
 *   charData : RIKISHI_DATA の1件
 */
function bodyImageFile(playerId, isCPU, charData) {
    const female = !!charData && (charData.costume || '').trim() === FEMALE_COSTUME;
    if (isCPU && !(typeof Shusse !== 'undefined' && Shusse.active)) return female ? 'body/fcpu.png' : 'body/cpu.png';
    if (female) return 'body/f.png';
    // updatePreview は 'detailview' のようなプレイヤー以外の識別子でも呼ばれる。
    // 存在しないファイル名を組み立てないよう、p1以外はすべてp2の体に寄せる。
    // 身支度の画面（'dress'）は 1P と同じ青い体で見せる
    const side = (playerId === 'p1' || String(playerId).startsWith('dress')) ? 'p1' : 'p2';
    const suffix = costumeSuffix(charData);
    return `body/${side}${suffix ? '_' + suffix : ''}.png`;
}

/**
 * 体のポーズ（取組の画面だけ）
 *   stand … ふだん（body/p1.png など）
 *   sit   … 仕切り（掛け声から、キーを押していない間）・勝って相手が倒れた後（body/p1_sit.png など）
 *   ready … 仕切りでキーを押している間（手をついた形。body/p1_ready.png など）。二人ともこれになった時に立ち合い
 * ふつうの体（p1・p2・cpu と、女性の f・fcpu）だけ。衣装の体はポーズの絵が無いので stand のまま
 */
function bodyPoseFile(file, pose) {
    if (!pose || pose === 'stand') return file;
    const m = /^body\/(p1|p2|cpu|f|fcpu)\.png$/.exec(file);
    if (m && /^(fall|kaminote)/.test(pose) && /^f/.test(m[1])) return file;   // 女性の倒れの絵はまだ無い（横に倒す）。神の手も無い
    return m ? `body/${m[1]}_${pose}.png` : file;
}
/** 神の手（永安）のぶちかましの体：張り手の体の手を大きくした絵（body/p1_kaminote.png など。tools/make_kaminote.js）。顔の位置・体の大きさは張り手と同じ */
const KAMINOTE_CHARS = [26];
/** ポーズで顔を下げる量（体の絵 478×489 の中の画素。ready は絵の上の端が 101 下がる） */
/** すり足（歩き）の体：body/p1_walk1.png〜p1_walk4.png など（640×489・右向き）。1 足を開く・2 前の足に体重を乗せる・3 後ろの足を寄せる・4 前の足を踏み出す。
 *  WALK_STEP：それぞれの絵でいる間に進む距離（絵の画素）。この通りなら床についた足がすべらないが、取組の歩きは速くて足がばたつくので、WALK_STRIDE 倍にして少しすべらせる（すり足）。後ろへは逆の順に替える（前を向いたまま下がる） */
const WALK_POSES = ['walk1', 'walk2', 'walk3', 'walk4'];
const WALK_STRIDE = 1.9;
const WALK_STEP = [69, 84, 82, 108].map(v => v * WALK_STRIDE);
/** 歩きをやめてから立ち姿勢に戻すまで（ミリ秒。キーを押し直す間に立ち姿勢がちらつかないように） */
const WALK_HOLD_MS = 90;
/** 後ろへ下がる速さ（前へ歩く速さに対して） */
const BACK_SPEED_RATE = 0.5;   // 2026-12-19：2/3 → 前へ歩く速さの半分
/** 倒れ（負けた時。design/taore/5_make_fall.js で作る。右向き）
 *   fall1 つんのめる → fall2 手・膝をつく：前に落ちる負け（突き落とし・勇み足）
 *   fall3 仰け反る → fall4 崩れ落ちる：後ろへ倒れる負け（寄り切り・押し出しなど）。投げられた時・二人とも倒れた時は今までどおり横に倒す
 *   1枚目を FALL_FIRST_MS 見せてから2枚目。顔の位置・傾きは下の表（5_make_fall.js が出した値）。顔の大きさは立ち姿と同じ */
const FALL_POSES = { fwd: ['fall1', 'fall2'], back: ['fall3', 'fall4'] };
const FALL_FIRST_MS = 320;
/** 倒れの絵の顔：POSE_HEAD_DROP は「身長3の立ち姿のあご（足の裏からこの画素だけ上）」からの差。
 *  立ち姿の顔の高さの表（player.js の headTop）は背が高いほど少し高めなので、倒れの絵では表に頼らず、体の絵の上の決まった所にあごを置く（ui.js の applyPose） */
const FALL_STAND_CHIN = 406.3;
// 倒れの顔：背の低い力士（高さ1・2）は体が小さく、同じ大きさの顔だと少し浮いて見えるので、その分だけ下げる（箱の px）
const FALL_HEAD_ADJUST = { 1: 4, 2: 2 };
const POSE_HEAD_DROP = { fall1: 8, fall2: 146, fall3: -77, fall4: -8, stand: 0, sit: 0, ready: 113, win1: 0, win2: 0, win3: 0, yori: 50, yori_front: 50, inashi2: 0, harite: 63, kaminote: 63, buchikamashi: 72, walk1: 56, walk2: 56, walk3: 56, walk4: 56, shiko: -16 };
/** 寄りの体（body/p1_yori.png など。tools/make_yori_body.ps1 で yori.png から作る）は腕が長いので横に広い絵（590×489）。
 *  POSE_FRAME_W：ポーズの絵の横幅（ふつうは 478）。POSE_HEAD_SHIFT：顔を前（向いている方）へずらす量（絵の画素） */
const POSE_FRAME_W = { fall1: 698, fall2: 708, fall3: 562, fall4: 562, yori: 590, yori_front: 590, harite: 540, kaminote: 780, walk1: 640, walk2: 640, walk3: 640, walk4: 640, shiko: 680 };
/** いなしの体（body/p1_inashi2.png など。tools/make_pose_body.ps1 で inashi2.png から作る。張り手・ぶちかましも同じ）は腕を上げているので縦に高い絵（478×640）。
 *  POSE_FRAME_H：ポーズの絵の縦（ふつうは 489）。足の裏をそろえて、上に伸びた分は箱の上にはみ出して出す */
const POSE_FRAME_H = { fall3: 581, fall4: 510, inashi2: 640, shiko: 575 };
const POSE_HEAD_SHIFT = { fall1: 135, fall2: 193, fall3: -49, fall4: -162, yori: 50, yori_front: 50, harite: 36, kaminote: 36, buchikamashi: 196, walk1: 54, walk2: 54, walk3: 54, walk4: 54, shiko: -92 };
/** ポーズごとの顔の傾き（度。向いている方へ倒す） */
const POSE_HEAD_TILT = { fall1: 17.5, fall2: 16, fall3: -24, fall4: -22.5, yori: 8, yori_front: 8, buchikamashi: 55, walk1: 17, walk2: 17, walk3: 17, walk4: 17, shiko: -33 };   // shiko（四股）はカードの登場だけで使う（js/ui/card_dock.js）
/** ポーズごとの顔の大きさの倍率（あごの位置を軸に縮める）。ぶちかましは体が丸まって小さく見えるので顔も小さめに */
/** 掴み投げで、投げる側が掴みの体（寄り）でいる割合（構えの長さ UI.SPECIAL_POSE_MS に対して）。
 *  そのあとはいなしの体。投げられる側は、この間は回らずに運ばれ、手を放されてから回り始める（js/ui/ui.js の animateThrowFlight） */
const THROW_GRAB_RATIO = 0.3;
/** 初手じゃんけんで、二人とも変化（あいこ）の時にお互いが受けるダメージ */
const TACHIAI_HENKA_DRAW_DMG = 10;
/** 立ち合い（押し相撲）で片方だけ前に出てぶつかった時、ぶつかった側が張り手の体でいる長さ（ミリ秒） */
const PUSH_HARITE_MS = 500;
const POSE_HEAD_SCALE = { buchikamashi: 1 };
/** いなされた後の「おっとっと」（寄りの体で前かがみによろける）の長さ（ミリ秒。js/ui/ui.js の ottoto） */
const OTTOTO_MS = 700;
/** ポーズ・身長スコアごとの顔の位置の手直し（取組の画面の px。マイナスで上へ） */
const POSE_HEAD_ADJUST = { sit: { 3: -3 }, win1: { 3: -3 }, win2: { 3: -3 }, win3: { 3: -3 }, harite: { 1: 2, 2: 2, 4: 6, 5: 9 }, kaminote: { 1: 2, 2: 2, 4: 6, 5: 9 }, buchikamashi: { 1: 3, 2: 3, 4: 4, 5: 5 } };   // win1〜win3 は sit を元にした絵なので sit と同じ
/** ポーズ・身長スコアごとの顔の横の手直し（取組の画面の px。プラスで向いている方＝前へ、マイナスで後ろへ） */
const POSE_HEAD_ADJUST_X = { buchikamashi: { 1: -3, 2: -3, 4: -4, 5: -5 } };
/** 取組の画面でのポーズごとの体の大きさ [横, 縦]（足元を中心に縮める。当たりの判定は変えない） */
//   力士が小さいとの声で、比はそのまま 1.1 倍に（stand 0.9・sit 0.8×0.7・ready 0.8×0.85 から）
const POSE_BODY_SCALE = { fall1: [0.99, 0.99], fall2: [0.99, 0.99], fall3: [0.99, 0.99], fall4: [0.99, 0.99], stand: [0.99, 0.99], sit: [0.99, 0.88], ready: [1.04, 1.04], win1: [1.0, 0.88], win2: [1.0, 0.88], win3: [1.0, 0.88], yori: [0.99, 0.99], yori_front: [0.99, 0.99], inashi2: [0.92, 0.92], harite: [1.15, 1.15], kaminote: [1.15, 1.15], buchikamashi: [1.25, 1.25], walk1: [0.99, 0.99], walk2: [0.99, 0.99], walk3: [0.99, 0.99], walk4: [0.99, 0.99], shiko: [0.99, 0.99] };   // 張り手は腰を落として小さく見えるので大きめに
/** 仕切りで二人とも手をついてから立ち合うまでの刻み（1/60 秒）。後から手をついた方の構えも少し見せる */
const TACHIAI_GO_FRAMES = 15;
/** 寄り（組んでいる間）に、見た目だけ相手の方へ寄せる量（px・一人分）。位置・当たりの判定は変えない */
const GRAPPLE_VISUAL_PULL = 7;
/** がっぷり四つの重ね方：寄りの体（590×489）のこの行より上だけ、二人の真ん中の線で切る（腕・胸）。下（足）は切らない */
const MUTUAL_CLIP_WAIST = 330;
// 片方だけの寄りで、手前の体を切る所：相手の体の絵の幅のこの割合だけ、相手の真ん中からこちらへ（js/ui/ui.js の applyPose）
const YORI_CLIP_BODY = 0.36;

// ============================================================
// ■ 画像の置き場所（assets/img の中）
//   faces/  : 力士の顔（スプレッドシートの「画像」列のファイル名）
//   albums/ : 音楽プレイヤーのアルバム画像（スプレッドシートのファイル名）
//   body/   : 力士の体（衣装ごと）
//   card/   : 力士カードの枠・背景・タイプの印
//   battle/ : 取組の画面（国技館・俵・行司）
//   ui/     : タイトル・見出し・幕・軍配など
// ============================================================
/** 力士の顔画像の場所（ファイル名だけなら faces/ の中。URL・画像データ・パス付きはそのまま） */
// ============================================================
// ■ 体の大きさ（見た目だけ）
//   体重スコア → 横幅、身長スコア → 縦幅の倍率。4・5 は大きめに伸ばす。体重 6 はスプシの力士だけの特別な大きさ（勝る武者）
//   当たり・土俵を割る判定は Player.getPhysiqueScale（前のままの 0.6＋0.12×スコア）を使い、ここは変えない
// ============================================================
const BODY_SCALE = { 1: 0.72, 2: 0.84, 3: 0.96, 4: 1.14, 5: 1.32, 6: 1.56 };
/** 身長スコア → 縦幅の倍率。身長 1〜3 は体重の横幅より少し大きめに（小さく見えすぎたので。前は BODY_SCALE と同じ 0.72・0.84・0.96） */
const HEIGHT_SCALE = { 1: 0.80, 2: 0.90, 3: 1.0, 4: 1.14, 5: 1.32 };
function bodyScale(w, h) {
    return { x: BODY_SCALE[w] ?? BODY_SCALE[3], y: HEIGHT_SCALE[h] ?? HEIGHT_SCALE[3] };
}
/**
 * 縦に大きくした分だけ、顔を上げる量（px）。顔の高さの表は前の倍率（0.6＋0.12×身長）で合わせてあるので、その差の分。
 *   F：その場所の体の箱で、倍率1の時の「絵の上の端から箱の下まで」の高さ（取組 146.5・カード 212）
 */
/**
 * 二人が触れる距離（体の中心どうし）。体重の見た目の横幅（bodyScale）の平均に合わせる。
 * 体重3どうしでスプシの「接触判定距離」(HIT_DIST 100)。体重1どうしなら 75、体重5どうしなら 137.5
 */
function contactDist(a, b) {
    const base = cfg('GAME_RULES.HIT_DIST', 100);
    const sx = p => (p && p.baseStats ? (BODY_SCALE[p.baseStats.weight] ?? BODY_SCALE[3]) : BODY_SCALE[3]);
    return base * (sx(a) + sx(b)) / (2 * BODY_SCALE[3]);
}
function bodyHeadLift(h, F) {
    const hv = HEIGHT_SCALE[h] ? h : 3;
    return (HEIGHT_SCALE[hv] - (0.6 + hv * 0.12)) * F;
}

// ============================================================
// ■ 顔の大きさ（見た目だけ）
//   BATTLE_HEAD_SCALE … 取組の顔（80px の箱）の倍率。体の幅に対する顔の大きさをカードと同じにする
//                       （カード：体 207px に顔 100px ＝ 0.48。取組：体 130px に顔 80px ＝ 0.62 で頭でっかちだった）
//   headSizeMul(h)    … 身長 1〜3 の力士は顔も少しだけ小さく（1 は 0.8・2 は 0.9・3 は 0.95 倍）
// ============================================================
const BATTLE_HEAD_SCALE = 0.8;
const HEAD_SIZE_BY_HEIGHT = { 1: 0.8, 2: 0.9, 3: 0.95 };
function headSizeMul(h) { return HEAD_SIZE_BY_HEIGHT[h] ?? 1; }

function faceImagePath(img) {
    if (!img) return '';
    if (img.startsWith('http') || img.startsWith('data:') || img.includes('/')) return img;
    // 身支度で特殊スキンを選んでいれば、その顔にする（js/room/dressing.js）
    if (typeof Dressing !== 'undefined') img = Dressing.mapFace(img);
    return `assets/img/faces/${img}`;
}

/**
 * アイコン用の顔。入門で作った顔（画像データ data:〜）は、体に付ける大きさに合わせて余白があるので、
 * そのままではアイコンの中で小さくなる。余白を除いて四角く切り出した絵を作っておき、アイコンではそれを使う。
 * 体に付ける顔（.head）には使わない。ふつうの力士の顔はそのまま
 */
const IconFace = {
    FILL_W: 0.8,       // 顔の横幅を、アイコンの箱のこの割合までにする
    ZOOM: 1.1,         // そうして決めた大きさから、さらにこれだけ大きく見せる（はみ出した上下・左右は切れる）
    MIN: 150,          // これより小さくは切り出さない（小さな落書きを大きく拡大しすぎないように。元の絵は 320）
    map: new Map(),    // 元の絵 → { url, x, y, s }（x・y・s は切り出した所。元の絵を 100 とした割合）／作っている途中は null

    path(img) {
        const p = faceImagePath(img);
        if (!p.startsWith('data:')) return p;
        const e = this.map.get(p);
        if (e) return e.url;
        this.make(p);
        return p;      // できたら refresh で差しかえる
    },

    box(img) { return (img && this.map.get(img)) || null; },

    make(src) {
        if (!src || !src.startsWith('data:') || this.map.has(src)) return;
        this.map.set(src, null);
        const im = new Image();
        im.onload = () => {
            const W = im.naturalWidth, H = im.naturalHeight;
            const c = document.createElement('canvas'); c.width = W; c.height = H;
            const g = c.getContext('2d', { willReadFrequently: true });
            g.drawImage(im, 0, 0);
            const d = g.getImageData(0, 0, W, H).data;
            let l = W, r = -1, t = H, b = -1;
            for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 40) {
                if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y;
            }
            if (r < 0) return;
            // 横幅は箱の 8 割まで（ぴったり切ると、丸い顔が箱いっぱいになって大きすぎる。ほかの力士の顔も横に少しすき間がある）
            const s = Math.max((r - l + 1) / this.FILL_W, b - t + 1, this.MIN * W / 320) / this.ZOOM;
            // 左右は真ん中。上下は、切り出しが絵より高い時（横に広い顔）は真ん中に（下にそろえると、顔が箱の下に寄って見える）
            const x = (l + r + 1 - s) / 2, y = Math.max(0, Math.min(H - s, (t + b + 1 - s) / 2));
            const o = document.createElement('canvas'); o.width = o.height = Math.round(s);
            o.getContext('2d').drawImage(im, -x, -y);
            const e = { url: o.toDataURL('image/png'), x: x / W * 100, y: y / H * 100, s: s / W * 100 };
            this.map.set(src, e);
            this.refresh(src, e.url);
        };
        im.src = src;
    },

    /** もう画面に出ているアイコンを、切り出した絵に差しかえる（体に付ける顔は除く） */
    refresh(src, url) {
        document.querySelectorAll('.char-select-icon, .create-list-item, .secret-char-icon, .nf-face, .control-face-icon').forEach(el => {
            const bg = el.style.backgroundImage;
            if (bg.includes(src)) el.style.backgroundImage = bg.replace(src, url);
            if (el.dataset.faceBg && el.dataset.faceBg.includes(src)) el.dataset.faceBg = el.dataset.faceBg.replace(src, url);
        });
    }
};

/** アルバム画像の場所（ファイル名だけなら albums/ の中） */
function albumImagePath(img) {
    if (!img) return '';
    if (img.startsWith('http') || img.startsWith('data:') || img.includes('/')) return img;
    return `assets/img/albums/${img}`;
}

// ============================================================
// ■ 力士ごとの専用背景
// ------------------------------------------------------------
// 顔画像の名前に「bs_」を付けた画像を assets/img/faces に置くと、
// その力士の背景として自動で使われる（コードの変更は不要）。
//   例) 顔が hino2.png なら、背景は bs_hino2.png
// 置いていない力士は、従来どおりタイプ別（パワー・スピード等）の背景になる。
// アイコン・力士カード・団体戦の枠のすべてに反映される。
//
// 仕組み: 専用背景とタイプ別背景を重ねて指定し、専用背景が無ければ
// その層が空になって下のタイプ別背景が見える。ブラウザはフォルダの中身を
// 調べられないため、この方法で「置いたら反映」を実現している。
// ============================================================
const CUSTOM_BG_PREFIX = 'bs_';

// 命名規則に合わない背景を使いたい時だけ、ここに書く（キーは顔画像のファイル名）。
// スプレッドシートに「背景画像」列があれば、そちらが最優先になる。
const CUSTOM_BACKGROUNDS = {
    // 'hino1.png': 'special_bg.png'   （assets/img/faces から見た場所）
};

/**
 * その力士の背景画像を、上に重ねる順で返す。
 * [専用背景, タイプ別背景]。専用背景が実在しなければ下の層が見える。
 */
function charBgFiles(charData) {
    const files = [];
    // 自作力士の顔は画像データそのもの（data:〜）なので、ファイル名から専用背景は探さない
    const isDataImg = (charData.img || '').startsWith('data:');
    const imgName = isDataImg ? '' : (charData.img || '').split('/').pop();   // パス付きで渡る場合もある
    const explicit = (charData.bgImage || '').trim() || CUSTOM_BACKGROUNDS[imgName];
    // 専用背景は顔画像と同じ faces/ に置く
    if (explicit) files.push(explicit.includes('/') ? explicit : 'faces/' + explicit);
    else if (imgName && CUSTOM_BG_PREFIX) files.push('faces/' + CUSTOM_BG_PREFIX + imgName);

    const typeBg = charTypeAssets(charData).bg;
    if (typeBg) files.push(typeBg);
    return files;
}

/** background-image にそのまま入れられる形で返す */
function charBgCss(charData) {
    // 入門で背景を単色にした新弟子は、その色だけにする（模様の画像は使わない）
    if (charData && charData.bgColor) return `linear-gradient(${charData.bgColor}, ${charData.bgColor})`;
    return charBgFiles(charData).map(f => `url('assets/img/${f}')`).join(', ');
}

// タイプ(desc)＋カテゴリから、背景画像ファイル名とタイプアイコン名を決定する。
// いずれのタイプにも一致しない場合は bg:'' を返す（呼び出し側で必要に応じてフォールバック）。
function charTypeAssets(charData) {
    const isLegend = (charData.category === "レジェンド");
    const desc = charData.desc || "";

    let typed;
    if (desc.includes('パワー'))          typed = { bg: isLegend ? 'card/bg_power_legend.png' : 'card/bg_power.png', typeImg: 'card/type_power.png' };
    else if (desc.includes('スピード'))   typed = { bg: isLegend ? 'card/bg_speed_legend.png' : 'card/bg_speed.png', typeImg: 'card/type_speed.png' };
    else if (desc.includes('テクニック')) typed = { bg: isLegend ? 'card/bg_tech_legend.png' : 'card/bg_tech.png', typeImg: 'card/type_tech.png' };
    else if (desc.includes('バランス'))   typed = { bg: isLegend ? 'card/bg_balance_legend.png' : 'card/bg_balance.png', typeImg: 'card/type_balance.png' };
    else                                  typed = { bg: '', typeImg: 'card/type_balance.png' };

    // 専用背景の重ね合わせは charBgFiles / charBgCss で行う
    return typed;
}

// ============================================================
// ■ 強さ・タイプ・コストの計算（スプレッドシートの式と同じ）
// ------------------------------------------------------------
// 新力士入門（自作力士）で使う。スプシの既存力士もこの式で強さが決まっている。
//   強さ = (チカラ×5.5 + ギジュツ×3.5 + ハヤサ×2 + タイリョク×2 + キモチ + ギャクテン) ÷ 150 × 100
//   タイプ = チカラ・ギジュツ・ハヤサのうち、他の2つより1以上高いものがあればそのタイプ、無ければバランス
// ============================================================
const STRENGTH_WEIGHTS = { power: 5.5, tech: 3.5, speed: 2, stamina: 2, spirit: 1, reversal: 1 };
const STAT_KEYS = ['power', 'tech', 'speed', 'stamina', 'spirit', 'reversal'];

function calcStrength(s) {
    const sum = STAT_KEYS.reduce((t, k) => t + (Number(s[k]) || 0) * STRENGTH_WEIGHTS[k], 0);
    return Math.round(sum / 150 * 100);
}

function calcPlayType(s) {
    const p = Number(s.power) || 0, t = Number(s.tech) || 0, sp = Number(s.speed) || 0;
    if (p >= t + 1 && p >= sp + 1) return 'パワー';
    if (t >= p + 1 && t >= sp + 1) return 'テクニック';
    if (sp >= p + 1 && sp >= t + 1) return 'スピード';
    return 'バランス';
}

/**
 * 能力調整（個人戦の試験的なルール）：力士の特徴を残したまま、強さを 49〜51 にそろえる（表示は50）。
 *   1. 6つの能力に同じ数を足す・引く（能力どうしの差がそのまま残るので、得意・不得意も型も変わらない）
 *      強い力士は全体に下がり、弱い力士は全体に上がる
 *   2. それでも 49〜51 に入らない分は、能力を1〜数個だけ ±1 して合わせる。
 *      その時は「タイプが変わらない」「能力の高い低いの順番がなるべく崩れない」組み合わせを選ぶ
 * 返り値は能力6つ（power〜reversal）の入ったオブジェクト。強さは必ず 49〜51（51 を超えない）。
 */
const ADJUST_MIN = 49, ADJUST_MAX = 51;

function adjustToStrength(src) {
    const base = {};
    STAT_KEYS.forEach(k => { base[k] = Math.max(1, Math.min(10, Number(src[k]) || 1)); });
    const clamp = v => Math.max(1, Math.min(10, v));
    const typeOf = s => calcPlayType(s);
    const baseType = typeOf(base);

    // 能力の高い低いの順番が、元とどれだけ食い違っているか（同点になる・入れ替わる組の数）
    const inversions = (t) => {
        let n = 0;
        for (let i = 0; i < STAT_KEYS.length; i++) {
            for (let j = i + 1; j < STAT_KEYS.length; j++) {
                const a = STAT_KEYS[i], b = STAT_KEYS[j];
                if (Math.sign(base[a] - base[b]) !== Math.sign(t[a] - t[b])) n++;
            }
        }
        return n;
    };

    // 1. 全体を同じ数だけずらす：強さが 50 に一番近くなるずらし方
    let shifted = null, shiftedGap = Infinity;
    for (let c = -9; c <= 9; c++) {
        const t = {};
        STAT_KEYS.forEach(k => { t[k] = clamp(base[k] + c); });
        const gap = Math.abs(calcStrength(t) - 50) + (calcStrength(t) > ADJUST_MAX ? 0.5 : 0);
        if (gap < shiftedGap) { shifted = t; shiftedGap = gap; }
    }

    // 2. 49〜51 に入るまで、能力を ±1 する組み合わせを探す（変える数が少なく、特徴を崩さないものほど良い）
    let best = null, bestCost = Infinity;
    const score = (t, steps) => {
        const s = calcStrength(t);
        if (s < ADJUST_MIN || s > ADJUST_MAX) return Infinity;
        if (typeOf(t) !== baseType) return Infinity;   // タイプは変えない
        // 1つの能力を大きく動かすほど特徴が崩れるので、動かした量の2乗で数える（少しずつ散らす方が良い）
        let moved = 0;
        STAT_KEYS.forEach(k => { const d = t[k] - shifted[k]; moved += d * d; });
        return moved + inversions(t) * 3 + Math.abs(s - 50) * 0.5;
    };
    const search = (t, steps, from) => {
        const c = score(t, steps);
        if (c < bestCost) { bestCost = c; best = { ...t }; }
        if (steps >= 4) return;
        for (let i = from; i < STAT_KEYS.length * 2; i++) {
            const k = STAT_KEYS[i >> 1], d = (i & 1) ? -1 : 1;
            const v = t[k] + d;
            if (v < 1 || v > 10) continue;
            t[k] = v;
            search(t, steps + 1, i);
            t[k] -= d;
        }
    };
    search({ ...shifted }, 0, 0);

    // 念のため：見つからない時（ほぼ無いはず）は、タイプを問わず 49〜51 に入る一番近い形にする
    if (!best) {
        best = { ...shifted };
        for (let guard = 0; guard < 60 && calcStrength(best) > ADJUST_MAX; guard++) {
            const k = STAT_KEYS.filter(x => best[x] > 1).sort((a, b) => best[a] - best[b])[0];
            if (!k) break; best[k]--;
        }
        for (let guard = 0; guard < 60 && calcStrength(best) < ADJUST_MIN; guard++) {
            const k = STAT_KEYS.filter(x => best[x] < 10 && calcStrength({ ...best, [x]: best[x] + 1 }) <= ADJUST_MAX)
                .sort((a, b) => best[b] - best[a])[0];
            if (!k) break; best[k]++;
        }
    }
    return best;
}

// 団体戦のコスト（既存力士の強さとコストの対応に合わせた段階）
function costFromStrength(str) {
    if (str >= 85) return 6;
    if (str >= 75) return 5;
    if (str >= 65) return 4;
    if (str >= 60) return 3;
    if (str >= 50) return 2;
    if (str >= 40) return 1;
    return 0;
}

/**
 * コストの八角形バッジのHTML（団体戦・個人戦の力士アイコン、入門の新弟子一覧で共通）。
 *   isLarge : 団体戦の編成枠に出す大きいバッジなら true
 */
function costBadgeHtml(cost, isLarge = false) {
    let bg = '';
    if (cost === '?') bg = '#3f3f46';   // ランダム枠（中身が分からない）
    else if (cost <= 0) bg = '#8b5a2b';   // コスト0：茶
    else if (cost === 1) bg = '#a1a1aa';   // コスト1：灰
    else if (cost === 2) bg = '#4ade80';
    else if (cost === 3) bg = '#ec4899';
    else if (cost === 4) bg = '#3b82f6';
    else if (cost === 5) bg = '#eab308';
    else if (cost === 6) bg = '#ef4444';   // コスト6：赤
    else bg = '#745399';

    const size = isLarge ? 36 : 28;
    const fontSize = isLarge ? 18 : 14;
    // 編成枠の大きいバッジと、力士一覧の小さいバッジで位置を分ける
    const bottomPos = isLarge ? "13px" : "0px";
    const rightPos  = isLarge ? "13px" : "0px";

    return `
    <div class="cost-badge" style="position:absolute; bottom:${bottomPos}; right:${rightPos}; width:${size}px; height:${size}px; z-index:5; display:flex; align-items:center; justify-content:center; pointer-events:none;">
        <svg width="${size}" height="${size}" viewBox="0 0 100 100" style="position:absolute; top:0; left:0; z-index:-1;">
            <polygon points="30,4 70,4 96,30 96,70 70,96 30,96 4,70 4,30" fill="${bg}" stroke="#000000" stroke-width="8" stroke-linejoin="round" />
        </svg>
        <span style="color:#ffffff; font-size:${fontSize}px; font-weight:900; font-family:'M PLUS Rounded 1c', sans-serif; -webkit-text-stroke:1px #000;">${cost}</span>
    </div>
    `;
}

// 力士のマスは全部で36。並びは「スプシの力士30人 → 新弟子5人 → ランダム（いつも一番右下）」。
// 力士選択（個人戦・団体戦）は横12列×3段（css/ui.css）、身支度は横6列×6段。
// 列の数は画面の CSS で決まり、カーソルの上下は js/ui/navigation.js が CSS から列の数を読む
const CHAR_GRID = { SIZE: 36, CUSTOM_COUNT: 5, COLS: 12 };
CHAR_GRID.CUSTOM_START = CHAR_GRID.SIZE - 1 - CHAR_GRID.CUSTOM_COUNT;   // 新弟子の最初のマス（＝スプシの力士のマスの数）

/**
 * 力士選択画面（個人戦・団体戦）の並び（css/ui.css の「力士選択の並び」が使う値を入れる）。
 *   どの画面でも同じ釣り合いになるよう、基準の大きさ（SELECT_W×SELECT_H）で並べてから、外枠の内側に収まるように拡大縮小する
 *   （画面の縦横比が違う時は、余った分は外側の余白になる）。
 *   ・外枠の内側の線〜中身、アイコン欄〜カード、カード〜相撲形式の欄、の余白はすべて GAP
 *   ・見出し（力士選択と説明文）は、外枠の内側の線〜アイコン欄の真ん中
 *   ・アイコン欄の左右の端は、カードの外側の端とそろえる
 */
const SELECT_W = 1260, SELECT_H = 1060;
function layoutSelectScreen(wrap) {
    const tf = touchFit();
    let box = tf && tf.box;
    if (!box) {
        const fr = document.getElementById('sumo-frame');
        const r = fr ? fr.getBoundingClientRect() : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
        const IN = 16 + 4 + 4;   // 外枠の太さ＋すき間＋内側の線（css/base.css）
        box = { left: r.left + IN, top: r.top + IN, width: r.width - IN * 2, height: r.height - IN * 2 };
    }
    const s = Math.min(box.width / SELECT_W, box.height / SELECT_H);
    const W = SELECT_W, H = SELECT_H;
    const GAP = 28, TITLE_H = 96;
    const GRID_W = 12 * 100 + 11 * 8, GRID_H = 3 * 100 + 2 * 8;   // 100px のマス・間 8px（css/ui.css）
    const gridTop = GAP + TITLE_H + GAP;
    const k = (W - GAP * 2) / GRID_W;
    const side = GAP;
    const cardTop = gridTop + GRID_H * k + GAP;
    const c = (H - GAP - cardTop) / 600;
    const v = {
        '--g': GAP, '--side': side, '--grid-top': gridTop, '--grid-k': k, '--grid-h': GRID_H * k,
        '--card-top': cardTop, '--card-c': c, '--card-w': 400 * c, '--card-h': 600 * c
    };
    Object.entries(v).forEach(([key, val]) => wrap.style.setProperty(key, key === '--grid-k' || key === '--card-c' ? val : val + 'px'));
    wrap.style.setProperty('width', W + 'px', 'important');
    wrap.style.setProperty('height', H + 'px', 'important');
    wrap.style.setProperty('left', (box.left + box.width / 2) + 'px', 'important');
    wrap.style.setProperty('top', (box.top + box.height / 2) + 'px', 'important');
    wrap.style.transform = `translate(-50%, -50%) scale(${s})`;
}

/**
 * スマホ・タブレット（body.touch-mode）の画面の合わせ方。
 * 横長の画面で左右に大きな余白が出ないよう、1260×900 の枠を高さいっぱいに拡大し、
 * 枠の横幅を画面の横長に合わせて広げる（端に置いたボタンは画面の隅へ寄り、真ん中のものは真ん中のまま）。
 * パソコンでは null（今までどおり）。
 */
function touchFit() {
    if (!document.body || !document.body.classList.contains('touch-mode')) return null;
    // 外枠（css/touch.css。丸い角・切り欠きを避けて内側に置いてある）の内側の線から、さらに少し空けた所までを使う
    const INNER = 6 + 2 + 2 + 6;   // 外枠の太さ＋すき間＋内側の線＋余白
    const fr = document.getElementById('sumo-frame');
    const r = fr ? fr.getBoundingClientRect() : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
    const box = { left: r.left + INNER, top: r.top + INNER, width: r.width - INNER * 2, height: r.height - INNER * 2 };
    // 取組の画面のボタンなど、画面に直接置く物のための外枠の内側の線の位置
    const root = document.documentElement.style;
    root.setProperty('--fi-l', (r.left + 10) + 'px');
    root.setProperty('--fi-t', (r.top + 10) + 'px');
    root.setProperty('--fi-r', (window.innerWidth - r.right + 10) + 'px');
    root.setProperty('--fi-b', (window.innerHeight - r.bottom + 10) + 'px');
    const scale = Math.min(box.width / 1260, box.height / 900);
    return {
        scale, box,
        width: Math.max(1260, Math.floor(box.width / scale)),
        cx: box.left + box.width / 2, cy: box.top + box.height / 2    // 外枠の真ん中（切り欠きで左右がずれる時のため）
    };
}

// スプシの力士の段の一番右下のマスは「ランダム」。選ぶと、スプシの力士から1人を抽選する。
const RANDOM_CHAR_ID = -1;
const RANDOM_CHAR_IMG = 'assets/img/ui/random.webp';   // 選曲画面の「ランダム」と同じ画像
const RANDOM_SLOT = { id: RANDOM_CHAR_ID, random: true };
const RANDOM_SLOT_INDEX = CHAR_GRID.SIZE - 1;   // ランダムはいつも最後のマス（一番右下）

/**
 * ランダムのマスが選ばれた時に、実際の力士を抽選して ID を返す。
 * accept で候補を絞れる（団体戦の重複・コスト上限など）。候補がいなければ null。
 * 新弟子は抽選に入れない（スプシの力士だけから選ぶ）。
 */
function pickRandomCharId(accept = () => true) {
    const pool = buildCharGridSlots({ silent: true })
        .filter(d => d && !d.random && !d.custom && d.category !== '空きスロット' && accept(d));
    return pool.length ? pool[Math.floor(Math.random() * pool.length)].id : null;
}

// 力士アイコンをグリッドへ配置する共通ロジック。
// 並び順は Characters シートの ID で決まる（ID 0 が左上、以降が右へ）。
// 空き番号をつくれば、その位置をマスごと空けられる。
// ID が空欄の行は準備中の力士として扱い、マスには出さない。
// 力士に使えるIDは 0〜CUSTOM_START-1。その後ろの5マスは新弟子（作った順に左から）、最後のマスはランダム。
function buildCharGridSlots({ silent = false } = {}) {
    const gridSlots = new Array(CHAR_GRID.SIZE).fill(null);
    gridSlots[RANDOM_SLOT_INDEX] = RANDOM_SLOT;
    const unplaced = [];
    const conflicts = [];   // IDが重複していて指定位置に置けなかった力士
    const noId = [];        // IDが範囲外の力士

    RIKISHI_DATA.forEach(d => {
            if (d.draft || d.custom) return;
            const valid = Number.isFinite(d.id) && d.id >= 0 && d.id < CHAR_GRID.CUSTOM_START;
            if (valid && gridSlots[d.id] === null) {
                gridSlots[d.id] = d;
                return;
            }
            if (valid) conflicts.push(`${d.name}(ID${d.id}は${gridSlots[d.id].name}が使用中)`);
            else noId.push(d.name);
            unplaced.push(d);
        });

    // 指定通りに置けなかった力士は空きマスへ順に流し込まれる。
    // 静かに位置がずれると気づきにくいため、原因をコンソールへ出す。
    if (!silent && (conflicts.length || noId.length)) {
        console.warn(
            'スプレッドシートのID指定に問題があります。空いているマスへ自動配置しました。\n'
            + (conflicts.length ? `  重複: ${conflicts.join(' / ')}\n` : '')
            + (noId.length ? `  範囲外: ${noId.join(' / ')}\n` : '')
            + `  Charactersシートの ID 列（0〜${CHAR_GRID.CUSTOM_START - 1}で重複なし）を見直してください。`
        );
    }

    let idx = 0;
    for (let i = 0; i < CHAR_GRID.CUSTOM_START; i++) {
        if (gridSlots[i] === null && idx < unplaced.length) gridSlots[i] = unplaced[idx++];
    }

    // 新弟子の段
    RIKISHI_DATA.filter(d => d.custom).slice(0, CHAR_GRID.CUSTOM_COUNT)
        .forEach((d, i) => { gridSlots[CHAR_GRID.CUSTOM_START + i] = d; });
    return gridSlots;
}

/** そのマスが新弟子の段（空きマス含む）かどうか */
function isCustomRowIndex(i) {
    return i >= CHAR_GRID.CUSTOM_START && i < RANDOM_SLOT_INDEX;
}

if (typeof module !== 'undefined') module.exports = CONFIG;
// 公式戦（レート戦）の場所。遠隔の画面の「公式戦」の右に出す
//   name: 場所の番号 / basho: 場所の名前（取組要綱の見出しにも「〇〇の取組要綱」と出す） / start・end: 期間
const RANK_SEASON = { name: 'S-0', basho: '12月オープニング場所', start: '2026/12/1', end: '2026/12/31' };
