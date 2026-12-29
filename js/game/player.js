/**
 * Player Class
 * 力士のデータ、ステータス、状態管理を行うクラス
 */
class Player {
    constructor(id, x, keys) {
        this.id = id;
        this.baseX = x;        // 一番大きい体格（横幅 1.2 倍）の時の立ち位置。体格に合わせて initialX を決める（updateSize）
        this.initialX = x;
        this.controls = keys;
        this.x = x;
        this.baseStats = {};

        // --- 1. ステータスとスタミナ管理 ---
        this.stamina = cfg('STAMINA.INIT', 100);
        this.maxStamina = this.stamina;          // 現在の回復上限（かち合いで減る）
        this.initialMaxStamina = this.stamina;     // 試合開始時の最大値（リセット用）
        this.recoveryDelay = 0;                 // 回復が始まるまでの待ち時間

        // --- 2. アクション状態 ---
        this.charge = 0;
        this.chargeLock = 0;   // スタミナ切れ時のチャージ禁止タイマー
        this.stun = 0;         // スタン（硬直）時間
        this.lastParry = 0;    // パリィ成功フラグ等
        this.miss = 0;         // 空振りペナルティ

        // --- 3. 物理・移動 ---
        this.rebound = 0;      // はじき飛ばされる速度
        this.knocked = false;  // 弾き合い・ぶちかまし同士で弾かれている間（出たら勇み足ではなく突き出し）
        this.cooldown = 0;     // 再衝突・操作不能時間
        this.clashBounce = false;   // ぶつかり合って弾かれている（張り手の体。cooldown が切れたら false）
        this.wantsFwd = false; // 前進しようとしている意志（いなし判定に使用）

        // --- 4. フラグ管理 ---
        this.isDefeated = false;
        this.isThrown = false;
        this.isPushing = false;
        this.isCharging = false;
        this.isCPU = false;    // CPUかどうか
        this.cpuLevel = 3;     // CPUの強さ

        // --- 5. いなし・特殊行動 ---
        this.inashiTimer = 0;    // いなし受付時間
        this.inashiStumble = 0;  // いなされた時のよろけ時間
        this.stumbleDir = 0;     // よろける方向

        // --- 7. 組む・寄りの中・立ち合いのじゃんけん（js/game/game.js） ---
        this.clearGrabState();

        // --- 6. 表示 ---
        // DOM要素の生成
        this.el = document.createElement('div');
        this.el.className = 'rikishi';
        this.el.id = id;

        this.elBody = document.createElement('div');
        this.elBody.className = 'rikishi-body';

        this.imgBody = document.createElement('img');
        this.imgBody.src = `assets/img/body/${id}.png`;
        this.imgBody.className = 'body-img';

        this.elHead = document.createElement('div');
        this.elHead.className = 'head';

        this.elBody.appendChild(this.imgBody);
        this.elBody.appendChild(this.elHead);
        this.el.appendChild(this.elBody);

        const stage = document.getElementById('stage');
        if(stage) stage.appendChild(this.el);

        // DOM要素の紐付け
        this.initDOM();
    }

    // UI要素を探してキャッシュする
    initDOM() {
        const id = this.id;
        const getEl = (ids) => {
            for (const i of ids) {
                const el = document.getElementById(i);
                if (el) return el;
            }
            return null;
        };

        this.dom = {
            bar: getEl([`${id}-hp-bar`, `${id}-bar`, `${id}_hp`]),
            charge: getEl([`${id}-charge-bar`, `${id}-charge`]),
            chargeOuter: getEl([`${id}-charge-container`, `${id}-charge-outer`]),
            stunMark: getEl([`${id}-stun-mark`])
        };
    }

    get name() {
        return this.baseStats.name || "Unknown";
    }

    setData(data) {
        this.baseStats = data;
        // カードの「つよさ」（スプシの値。手で決めた物もある）と、能力から計算した強さの差。下の欄のつよさに足して、カードと同じ数字にする（js/ui/ui.js）
        const total = (data.custom || data.remoteCustom) ? 0 : parseInt(data.total, 10);
        this.strengthGap = total ? total - calcStrength(data) : 0;
        if(this.elHead) {
            this.elHead.style.backgroundImage = `url('${data.img}')`;
            // 身支度（飾り・肌）を重ねる
            if (typeof Dressing !== 'undefined') Dressing.applyTo(this.elHead, data.id, data.img, this.id);
            this.faceBg = this.elHead.style.backgroundImage;   // いつもの顔（取組の中で顔を変えた後に戻す。game.boutFace）
        }
        this.updateSize();
    }

    /**
     * 体の中心から足先までの横の長さ（見た目どおり）。
     * 体の絵（横幅 130 を体重で拡大）の足先は、横幅の約 84%（片側 65 のうち 54.4）まで届いている。
     * 土俵を割る判定・立ち合いの立ち位置に使う
     */
    toeReach() {
        const s = this.getPhysiqueScale();
        return 54.4 * (s.x || 1);
    }

    updateSize() {
        const scale = this.getPhysiqueScale();
        // 立ち合いの立ち位置：体格によらず、前の足先がちょうど仕切り線に乗るように（一番大きい体格の位置が基準）
        const shift = 54.4 * 1.2 - this.toeReach();
        this.initialX = this.id === 'p1' ? this.baseX + shift : this.baseX - shift;
        let scaleY = 1.0;
        if (scale <= 0.75) scaleY = 0.8;
        else if (scale <= 0.88) scaleY = 0.85;
        else if (scale <= 1.0) scaleY = 0.9;
        else if (scale <= 1.2) scaleY = 0.95;
        else scaleY = 1.0;

        this.imgBody.style.transform = `scale(${scale}, ${scaleY})`;
        this.imgBody.style.transformOrigin = "bottom center";
        // 倒れた時に横たわる体の厚み（体の絵の横幅の半分）。この分だけ持ち上げて、土俵にめり込まないように（css/battle.css）
        if (this.el) this.el.style.setProperty('--lie', (65 * (this.visualScale().x || 1)).toFixed(1) + 'px');

        // 顔の高さ：取組の画面（js/ui/ui.js の updateRikishi）と同じ表を使う。
        // 別の値にしていると、画面を描き直すまでの間（仕切りの前など）だけ顔がずれて見える
        this.elHead.style.top = this.headTop() + 'px';
    }

    // 現在の状況補正（キモチ・ギャクテン）を反映したステータスを返す
    getStats(opponent) {
        // 技能による能力の上下（js/game/skills.js の setupBout で取組の始めに決まる）
        // 押しの専門家：寄りの間は −2、それ以外は ＋1（js/game/skills.js の dynMod）
        const dyn = typeof Skills !== 'undefined' ? Skills.dynMod(this, opponent) : 0;
        // 巨神の抱擁：相手が持っていれば、寄り・寄られ・がっぷり四つの間はチカラ・ギジュツ −1（Skills.dynStat）
        const sk = k => (this["sk_" + k] || 0) + dyn + (typeof Skills !== 'undefined' ? Skills.dynStat(this, opponent, k) : 0);
        let pwr = (this.baseStats.power || 5) + sk("power");
        let tech = (this.baseStats.tech || 5) + sk("tech");
        let spd = (this.baseStats.speed || 5) + sk("speed");

        const spirit = (this.baseStats.spirit || 5) + sk("spirit");
        const rev = (this.baseStats.reversal || 5) + sk("reversal");

        // --- 1. キモチ：回復不可HP(maxStamina)が 33% 以下で発動 ---
        this.spiritActive = this.maxStamina / this.initialMaxStamina <= 0.33;

        // --- 2. ギャクテン：土俵の左右の端から GAME_RULES.REV_ZONE_RATE（25%）の所に体の真ん中があれば発動（相手の位置は見ない）
        //   5より低い力士も同じ所で発動して下がる（弱い力士はギャクテンされやすい）
        const leftLimit = cfg('GAME_RULES.RING_EDGE_LEFT', 115);
        const rightLimit = cfg('GAME_RULES.RING_EDGE_RIGHT', 1085);
        const rikishiW = cfg('SYSTEM.RIKISHI_WIDTH', 130);
        const zone = (rightLimit - leftLimit) * cfg('GAME_RULES.REV_ZONE_RATE', 0.25);
        const center = this.x + rikishiW / 2;
        this.reversalActive = center < leftLimit + zone || center > rightLimit - zone;

        // --- 3. 上がる能力（5より高いほどプラス、低いほどマイナス）---
        //   キモチはチカラ・ハヤサ、ギャクテンはギジュツだけ
        const sBuff = this.spiritActive ? (spirit - 5) * cfg('STATUS.SPIRIT_BUFF_RATE', 1.0) : 0;
        const rBuff = this.reversalActive ? (rev - 5) * cfg('STATUS.REV_BUFF_RATE', 1.0) : 0;
        pwr += sBuff;
        spd += sBuff;
        tech += rBuff;

        // 下限ガード（ステータスが1未満にならないように）
        pwr = Math.max(1, pwr);
        tech = Math.max(1, tech);
        spd = Math.max(1, spd);

        return { power: pwr, tech: tech, speed: spd };
    }
    /** ぶちかまし・掴み投げに要る溜めの量（技能「変幻自在」は逆になる） */
    buchiNeed() { return typeof Skills !== 'undefined' ? Skills.buchiNeed(this) : 50; }
    nageNeed() { return typeof Skills !== 'undefined' ? Skills.nageNeed(this) : 75; }

    /** 体の上の顔の高さ（身長 1〜5 ごと。カードの絵と同じ。縦に大きく見せた分だけ上げる：config.js の bodyHeadLift） */
    headTop() {
        const h = (this.baseStats && this.baseStats.height) || 3;
        const base = { 1: -8, 2: -25, 3: -38, 4: -60, 5: -75 }[h] ?? -30;
        return Math.round(base - bodyHeadLift(h, 146.5));
    }

    /** 見た目の体の大きさ（体重→横幅、身長→縦幅。config.js の bodyScale）。判定には getPhysiqueScale を使う */
    visualScale() {
        return bodyScale(this.baseStats.weight || 3, this.baseStats.height || 3);
    }

    getPhysiqueScale() {
        const h = this.baseStats.height || 3;
        const w = this.baseStats.weight || 3;

        return {
            // 基準値0.6 に対して、1ポイントにつき 12%（0.12）大きくなる
            // 例: w=1 なら 0.72倍。 w=3 なら 0.96倍。 w=5 なら 1.2倍（超巨大）
            x: 0.6 + (w * 0.12),
            y: 0.6 + (h * 0.12)
        };
    }

    /** 組む・寄りの中・立ち合いのじゃんけんの状態を空にする（取組の始めごと） */
    clearGrabState() {
        this.grabT = 0;            // 組む（シュッと前に出て戻る）の経過刻み。0 は組みに行っていない
        this.grabPendingStun = 0;  // HP1 で掴みを外した時、動き終わってから入れるスキ（刻み）
        this.plainStun = false;    // 今のスタンが、HP1 で技を外したスキ（色を変えずに揺らすだけ）か
        this.grabHomeX = 0;        // 組みに出る前の位置（戻る先）
        this.gLock = false;        // 組むボタンを押しっぱなしの間は続けて出さない
        this.escape = 0;           // 寄りを振りほどくゲージ（0〜100）
        this.backLock = false;     // 後ろの連打を数えるため、押しっぱなしを1回にする
        this.tachiaiPick = null;   // 立ち合いで選んだ手：'grab' / 'inashi' / 'buchi' / 'none'（10秒何も押さなかった）
        this.tachiaiRun = null;    // 立ち合いで相手に向かって走っている間の手（当たったら null）
        this.buchiHold = false;    // ぶちかましの後、動けるようになるまでぶちかましの体のまま（game.updatePoses）
        this.lagHit = false;       // 掴み投げの後の隙の間（ぶつかられたら、はじかれてダメージ）
        this.tachiaiT = 0;         // 「手を着いて」からの刻み
        this.inashiFree = false;   // 空振りしても罰の無いいなし（立ち合いのいなし同士）
        this.gripPause = 0;        // 組んだ直後に止まる残りの刻み（game.js の startGrapple）
        this.fwdLock = false;
        this.grabMove = false;
        this.grabBan = 0;          // 振りほどかれた後、掴めるようになるまでの残り刻み
        this.tapGap = 0;           // 振りほどきの連打：次の1回を数えるまでの残り刻み（連打の上限）     // 歩きながら組みに出た（外すと前へ流れる）      // 組んだ時に押していた前を、一度放すまで数えない
    }

    resetState(){
        this.x = this.initialX;

        // スタミナ計算: 基準100 + (ステータス差分 * 係数)
        const baseS = (this.baseStats.stamina || 5) + (this.sk_stamina || 0);   // 技能の上下も入れる
        const bonus = (baseS - 5) * CONFIG.STATUS.HP_PER_STAMINA;
        this.maxStamina = CONFIG.STAMINA.INIT + bonus;

        this.initialMaxStamina = this.maxStamina;
        this.stamina = this.maxStamina;
        // 前の取組の「キモチ」「ギャクテン」の発動を持ち越さない（仕切りの間も HP の特殊演出が出ないように）
        this.spiritActive = false;
        this.reversalActive = false;

        this.charge = (typeof cfg === 'function') ? cfg('CHARGE.START', 50) : 50;   // 取組の始めは溜めが半分ある
        // リザルトに出す、この取組の成績（js/ui/result_screen.js）。数値なので遠隔の巻き戻しでも一緒に戻る
        this.stInashi = 0;   // いなしが決まった数
        this.stGrab = 0;     // 組んだ数（自分から掴んで組んだ時）
        this.stCharge = 0;   // いちばん溜まった量
        this.stT = 0;        // 取組の長さ（刻み。1P の分だけ数える）
        this.isDefeated = false; this._fallKind = null; this._fallDirAt = 0; this._fallRollAt = 0;
        this.isThrown = false;
        this.isPushing = false;
        this.isCharging = false;
        this.rebound = 0;
        this.knocked = false;
        this.cooldown = 0; this.clashBounce = false;
        this.miss = 0;
        this.stun = 0;
        this.chargeLock = 0;
        this.clearGrabState();
        this.el.classList.remove('stunned', 'stunned-plain');
        this.elBody.style.transform = 'rotate(0deg)';

        this.updateSize();
    }
}
