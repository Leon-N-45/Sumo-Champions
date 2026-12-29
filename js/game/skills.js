/**
 * skills.js
 * 技能（力士ごとのスキル）。スプシ Characters の「技能名」「技能説明」「技能ロジック」から。
 *
 *   技能の中身（どう効くか）は、技能名ごとにここへ書く（スプシの「技能ロジック」を元にした）。
 *   技能名が「なし」・空欄の力士は、技能なし。
 *
 *   取組の始めに決まるもの（能力の上下・抽選）は setupBout で力士に入れておく：
 *     p.sk_power … sk_reversal … 能力ごとに足す値（setupBout で、技能の効果を足し合わせて入れる）
 *     p.jumpReq … 走り幅跳び：この刻みに跳ぶ（js/game/stages.js の空中の計算で跳ぶ）
 *     p.skFirst … この取組で、最初のダメージが出たか（王の先制）
 *   力士の数値の項目なので、遠隔（オンライン対戦）の巻き戻しでも一緒に保存・復元される。
 *   抽選は遠隔では二人の端末で同じ結果になる乱数（NetSim.detRandom）を使う。
 *
 *   技能が働いた時は、力士の近くに技能名を出す（show）。
 */
const Skills = {
    /** 技能名（無ければ ''） */
    name(p) {
        const d = p && (p.baseStats || p);
        const n = d && d.skillName ? String(d.skillName).trim() : '';
        return n && n !== 'なし' ? n : '';
    },
    has(p, n) { return this.on && this.name(p) === n; },

    /** 相撲形式の「ギノウ」。切ると技能が働かない（取組の始めに game.startMatch で入れる。カードの表示は変えない） */
    on: true,

    /** 取組の中で使う乱数（遠隔では二人で同じ値） */
    rand(salt) {
        if (typeof NetSim !== 'undefined' && NetSim.online) return NetSim.detRandom(salt);
        return Math.random();
    },

    /** 強さ（カードの「つよさ」） */
    strength(p) { return (p.baseStats && p.baseStats.total) || 0; },

    /**
     * 賭け狂いの出目の良し悪し：6つの能力が 1・5・10 になる全部の組み合わせ（729通り）を強さの順に並べ、
     * 上の1/3なら 'hit'、下の1/3なら 'miss'、真ん中なら null（顔を変える。game.boutFace）。技能が働いていない（打ち消された）時も null。
     * 境目と同じ強さの組み合わせは、同じ側に入れる
     */
    betResult(p) {
        const list = ((this._bout && this._bout.fx) || []).filter(e => e.src === p && e.tgt === p);
        if (!this.has(p, '賭け狂い') || !list.length) return null;
        const keys = this.STATS.map(([k]) => k);
        const score = vals => keys.reduce((t, k) => t + vals[k] * STRENGTH_WEIGHTS[k], 0);
        if (!this._betCuts) {
            const all = [];
            for (let n = 0; n < 729; n++) all.push(score(Object.fromEntries(keys.map((k, j) => [k, [1, 5, 10][Math.floor(n / 3 ** j) % 3]]))));
            all.sort((a, b) => b - a);
            this._betCuts = [all[242], all[486]];
        }
        const now = score(Object.fromEntries(keys.map(k => [k, (p.baseStats[k] || 5) + list.filter(e => e.stat === k).reduce((t, e) => t + e.d, 0)])));
        return now >= this._betCuts[0] ? 'hit' : now <= this._betCuts[1] ? 'miss' : null;
    },

    /** オーガ・モード（鬼の形相）の時の能力 */
    OGRE: { power: 11, tech: 12, speed: 4, stamina: 4, spirit: 12, reversal: 10 },

    /** 負けているか（鬼の形相）：個人戦は勝ち星、団体戦はチームの勝ち星（勝ち抜きは倒した人数）で比べる */
    isBehind(game, p) {
        const me = p.id, opp = me === 'p1' ? 'p2' : 'p1';
        if (game.state.isTeamMode && typeof window.teamGame !== 'undefined' && window.teamGame.state && window.teamGame.state.teamWins) {
            const tw = window.teamGame.state.teamWins;
            return (tw[opp] || 0) > (tw[me] || 0);
        }
        const w = game.state.wins || {};
        return (w[opp] || 0) > (w[me] || 0);
    },

    /**
     * 接戦か（硝子の心）。
     *   個人戦 … 初戦を除き、相手と勝ち数が同じ
     *   団体戦 … チームが1勝1敗
     */
    isTieScore(game, p) {
        const me = p.id, opp = me === 'p1' ? 'p2' : 'p1';
        if (game.state.isTeamMode && typeof window.teamGame !== 'undefined' && window.teamGame.state && window.teamGame.state.teamWins) {
            const tw = window.teamGame.state.teamWins;
            return (tw[me] || 0) === 1 && (tw[opp] || 0) === 1;
        }
        const w = game.state.wins || {};
        const a = w[me] || 0, b = w[opp] || 0;
        return a + b > 0 && a === b;
    },

    /** 能力（中の名前と、画面に出す名前） */
    STATS: [['power', 'チカラ'], ['tech', 'ギジュツ'], ['speed', 'ハヤサ'], ['stamina', 'タイリョク'], ['spirit', 'キモチ'], ['reversal', 'ギャクテン']],
    /** 当たっても外れてもバッジは紫・顔も変えない（相手に分からないように） */
    HIDDEN: ['暴走列車'],
    /** 能力を上下させる技能（働かなかった時はバッジを出さない）。明鏡止水は打ち消した時だけ出す */
    STAT_SKILLS: ['弱肉強食', '大物喰い', '硝子の心', '巨漢の圧', '鬼の形相', '写し身の術', '今日の顔色', '明鏡止水', '懐の支配者', '刹那の星'],

    /**
     * 取組の始め（仕切りの前）に、その取組で決まる能力の上下・抽選をする。
     * 能力の上下は「効果」の一覧にしてから、力士ごと・能力ごとに足し合わせて
     *   p.sk_power / sk_tech / sk_speed / sk_stamina / sk_spirit / sk_reversal
     * に入れる（Player.getStats・resetState が使う。数値の項目なので遠隔の巻き戻しでも保存される）。
     *   効果 = { src: 技能の持ち主, tgt: 上下する力士, stat: 能力 or 'all'（全能力）, d: 上下の量 }
     */
    setupBout(game) {
        const ps = [game.p1, game.p2];
        this.on = game.skillsOn ? game.skillsOn() : true;
        if (!this.on) {
            ps.forEach(p => { p.skFirst = false; p.jumpReq = false; this.STATS.forEach(([k]) => { p['sk_' + k] = 0; }); });
            this._bout = { fx: [], cancelled: [false, false], sealed: [false, false], ps };
            return;
        }
        const fx = [];
        const add = (src, tgt, stat, d) => fx.push({ src, tgt, stat, d });
        ps.forEach(p => { p.skFirst = false; p.jumpReq = false; p.airJumped = false; p.skTick = 0; p.skSales = 0; p.skStar = 0; p.skStarT = 0; });

        // 1. 自分と相手だけで決まるもの
        ps.forEach((p, i) => {
            const o = ps[1 - i];
            const myS = this.strength(p), opS = this.strength(o);
            const salt = 31 + i;   // 抽選は力士ごとに別の値
            switch (this.name(p)) {
                case '暴走列車':   // 33%でハヤサ＋5
                    if (this.rand(salt) < 1 / 3) add(p, p, 'speed', 5);
                    break;
                case '今日の顔色': // 50%で全能力＋1、50%で−1
                    add(p, p, 'all', this.rand(salt) < 0.5 ? 1 : -1);
                    break;
                case '弱肉強食':   // 相手の強さが自分未満なら＋1、超えていれば−1
                    if (opS < myS) add(p, p, 'all', 1); else if (opS > myS) add(p, p, 'all', -1);
                    break;
                case '大物喰い':   // 相手の強さが自分＋4以上なら＋1、自分±3の範囲なら−1
                    if (opS >= myS + 4) add(p, p, 'all', 1); else if (Math.abs(opS - myS) <= 3) add(p, p, 'all', -1);
                    break;
                case '硝子の心':   // 接戦でキモチ−3、それ以外はキモチ＋3（接戦：Skills.isTieScore）
                    add(p, p, 'spirit', this.isTieScore(game, p) ? -3 : 3);
                    break;
                case '巨漢の圧':   // 体重スコアが自分より2以上小さい相手に＋1
                    if ((o.baseStats.weight || 3) <= (p.baseStats.weight || 3) - 2) add(p, p, 'all', 1);
                    break;
                case '懐の支配者': { // 相手のチカラが8〜10ならギジュツ＋2、5〜7なら＋1
                    const op = o.baseStats.power || 5;
                    if (op >= 8) add(p, p, 'tech', 2); else if (op >= 5) add(p, p, 'tech', 1);
                    break;
                }
                case '写し身の術': {   // カウンター・レスポンス：相手のタイプで能力に＋1（パワー→チカラ、テクニック→ギジュツ、スピード→ハヤサ、バランス→キモチ）
                    const stat = { 'パワー': 'power', 'テクニック': 'tech', 'スピード': 'speed', 'バランス': 'spirit' }[o.baseStats.playType || 'バランス'];
                    if (stat) add(p, p, stat, 1);
                    break;
                }
                case '鬼の形相':   // オーガ・モード：負けている時は、能力を OGRE の値にする（姿は game.boutFace）
                    // 上がる能力も下がる能力もあるが、技能が働いた印（バッジ・顔の光り方）は「上がった」にする（tone）
                    if (this.isBehind(game, p)) this.STATS.forEach(([k]) =>
                        fx.push({ src: p, tgt: p, stat: k, d: this.OGRE[k] - (p.baseStats[k] || 5), tone: 1 }));
                    break;
                case '闇の顔': {   // 相手の一番高い能力を−5して、自分のその能力に＋5（同じ高さなら表の順で先の能力）
                    // 一番高い能力が複数あれば、取組ごとにその中から抽選
                    const top = Math.max(...this.STATS.map(([k]) => o.baseStats[k] || 5));
                    const ties = this.STATS.map(s => s[0]).filter(k => (o.baseStats[k] || 5) === top);
                    const best = ties[Math.min(ties.length - 1, Math.floor(this.rand(61 + i) * ties.length))];
                    add(p, o, best, -5); add(p, p, best, 5);
                    break;
                }
                case '臨床検査': { // エラー・チェック：相手の一番低い能力を−2（同じ低さが複数なら抽選）
                    const low = Math.min(...this.STATS.map(([k]) => o.baseStats[k] || 5));
                    const ties = this.STATS.map(s => s[0]).filter(k => (o.baseStats[k] || 5) === low);
                    add(p, o, ties[Math.min(ties.length - 1, Math.floor(this.rand(91 + i) * ties.length))], -2);
                    break;
                }
                case '賭け狂い': { // クレイジー・ベット：全ての能力が 1（30%）・5（40%）・10（30%）のどれかになる
                    this.STATS.forEach(([k], j) => {
                        const r = this.rand(101 + i * 6 + j);
                        const v = r < 0.3 ? 1 : r < 0.7 ? 5 : 10;
                        fx.push({ src: p, tgt: p, stat: k, d: v - (p.baseStats[k] || 5) });
                    });
                    break;
                }
                case '刹那の星':   // スピード・スター：じゃんけんの間と、じゃんけんが終わってから5秒は全能力＋1（終わったら tick で戻す）
                    add(p, p, 'all', 1);
                    break;
                case '心の会話': { // 取組毎に抽選：自分と相手、それぞれの能力のどれか一つが＋5
                    const pick = n => this.STATS[Math.min(5, Math.floor(this.rand(n) * 6))][0];
                    add(p, p, pick(51 + i * 2), 5); add(p, o, pick(52 + i * 2), 5);
                    break;
                }
            }
        });

        // 2. 明鏡止水：相手の技能による能力の上下を、すべて打ち消す
        let list = fx;
        const cancelled = [false, false];
        const sealed = [false, false];   // 働くはずだった技能を、相手の明鏡止水に封じられた（バッジをグレーに）
        ps.forEach((p, i) => {
            const o = ps[1 - i];
            if (!this.has(p, '明鏡止水')) return;
            const before = list.length;
            list = list.filter(e => e.src !== o);
            // 押しの専門家・巨神の抱擁は取組の中で上下する（dynMod・dynStat）ので、ここでは「働くはずだった」として数える
            if (list.length < before || this.has(o, '押しの専門家') || this.has(o, '巨神の抱擁')) { cancelled[i] = true; sealed[1 - i] = true; }
        });

        // 力士ごと・能力ごとに足し合わせる
        ps.forEach(p => this.STATS.forEach(([k]) => {
            p['sk_' + k] = list.filter(e => e.tgt === p && (e.stat === k || e.stat === 'all')).reduce((t, e) => t + e.d, 0);
        }));
        this._bout = { fx: list, cancelled, sealed, ps };
        // 刹那の星：＋1 が働いている（明鏡止水に打ち消されていない）時だけ、後で戻す
        ps.forEach(p => { if (list.some(e => e.src === p && this.name(p) === '刹那の星')) p.skStar = 1; });
    },

    /** この力士の能力が技能で上下しているか（全部の合計の向き。隠す技能の分は数えない） */
    toneOf(p, filter) {
        const list = (this._bout && this._bout.fx) || [];
        const v = list.filter(e => e.tgt === p && !this.HIDDEN.includes(this.name(e.src)) && (!filter || filter(e)))
            .reduce((t, e) => t + (e.tone ?? e.d * (e.stat === 'all' ? 6 : 1)), 0);
        return v > 0 ? 'up' : v < 0 ? 'down' : 'neutral';
    },

    /**
     * 仕切り（手を着いて）の時に、技能のバッジを出す（取組の間ずっと）。
     *   能力が上がっている：水色／下がっている：赤／それ以外（行動が変わる技能・条件に当たらない時）：紫
     *   闇の顔・心の会話も技能名を出す（どの能力が上下したかは、下の欄の能力の数字で分かる）。
     *   暴走列車は、当たっても外れても紫のまま（顔も変えない）。
     * 能力が上下している間は、下の欄の顔アイコンも変える（上：赤く燃える／下：青ざめる）
     */
    announce(game) {
        if (game && game.sandbox) return;
        if (!this.on) {
            document.querySelectorAll('.control-face-icon').forEach(f => f.classList.remove('sk-up', 'sk-down'));
            return;
        }
        const list = (this._bout && this._bout.fx) || [];
        [game.p1, game.p2].forEach(p => {
            const name = this.name(p);
            if (name) {
                // 技能名のバッジ：その技能が自分に与えた上下で色を決める
                const o = p === game.p1 ? game.p2 : game.p1;
                const sealed = !!(this._bout && this._bout.sealed && this._bout.sealed[p === game.p1 ? 0 : 1]);
                const tone = sealed ? 'sealed'   // 相手の明鏡止水に封じられた：グレー
                    : this.HIDDEN.includes(name) ? 'neutral'
                    : name === '押しの専門家' ? 'up'
                    : this.toneOf(p, e => e.src === p);
                // 能力が上下する技能は、条件に当たらず働かなかった（打ち消された）時は出さない（暴走列車は当たり外れを隠すので出す）
                const idle = this.STAT_SKILLS.includes(name) && tone === 'neutral'
                    && !(name === '明鏡止水' && this._bout && this._bout.cancelled[p === game.p1 ? 0 : 1]);
                if (!idle) this.show(game, p, name, tone);
            }
        });
        this.paintFaceIcons(game);
    },

    /**
     * 下の欄の顔アイコン：技能で能力が上がっていれば赤く燃える（sk-up）、下がっていれば青ざめる（sk-down）。
     * 取組の準備（暗転の間）に塗っておき、暗転が明けた時にはもう変わっているように（game.startMatch）
     */
    paintFaceIcons(game) {
        if (!game || game.sandbox) return;
        [game.p1, game.p2].forEach(p => {
            const v = this.on ? this.toneOf(p) : 'neutral';
            const face = document.getElementById(p.id + '-control-face');
            if (face) { face.classList.toggle('sk-up', v === 'up'); face.classList.toggle('sk-down', v === 'down'); }
        });
    },

    /** 一つ上の次元：どちらかが持っていれば、二人とも体力が減らない */
    immortal(game) { return this.has(game.p1, '一つ上の次元') || this.has(game.p2, '一つ上の次元'); },

    // ---- 取組の中で働く技能 ----

    /**
     * 弾く力を測る時のチカラ（鋼の弾丸：チカラ＋2 とみなす）。
     *   使うのは、押し相撲でぶつかって弾き合う時・押して弾き飛ばす時・ぶちかましで飛ばす距離だけ。
     *   ダメージや寄りの速さには使わない
     */
    knockPower(game, p, power) {
        if (!this.has(p, '鋼の弾丸')) return power;
        this.show(game, p, '鋼の弾丸');
        return power + 2;
    },
    /** 寄られている時（寄り・がっぷり四つ）に、相手が寄る速さの倍率（低重心：75%）。立ち相撲の弾き・ぶちかまし・投げには効かない */
    yoriMul(game, p) {
        if (!this.has(p, '低重心')) return 1;
        const g = game && game.grapple;
        if (!g || !g.active || (!g.mutual && g.slave !== p)) return 1;   // 自分が寄っている時（相手が寄り返す時）は効かない
        this.show(game, p, '低重心');
        return 0.75;
    },
    /** 衝突・押し出し・必殺を受けた時の怯み（スタン・硬直）の倍率（疾風迅雷） */
    stunMul(game, p) {
        if (!this.has(p, '疾風迅雷')) return 1;
        this.show(game, p, '疾風迅雷');
        return 0.9;
    },

    /** 隠す技能（暴走列車）が、この力士の能力 k に足している量（下の欄の数字で、じゃんけんが終わるまで隠す） */
    hiddenMod(p, k) {
        const list = (this._bout && this._bout.fx) || [];
        return list.filter(e => e.tgt === p && (e.stat === k || e.stat === 'all') && this.HIDDEN.includes(this.name(e.src)))
            .reduce((t, e) => t + e.d, 0);
    },

    /**
     * 押しの専門家：寄り（組み）の間は全能力−2、それ以外（立ち合い・離れている時）は全能力＋1。
     * 取組の計算の中で寄りの有無が決まるので、能力を使う時に毎回決める（Player.getStats）。
     * 相手が明鏡止水なら打ち消される。
     */
    dynMod(p, opp) {
        if (!this.has(p, '押しの専門家')) return 0;
        if (opp && this.has(opp, '明鏡止水')) return 0;
        const g = typeof game !== 'undefined' ? game : null;
        return g && g.grapple && g.grapple.active ? -2 : 1;
    },

    /**
     * 巨神の抱擁（タイタン・ハグ）：持ち主と組んでいる間（寄り・寄られ・がっぷり四つ）は、相手のチカラ・ギジュツ −1。
     * 寄りの有無は取組の計算の中で決まるので、能力を使う時に毎回決める（Player.getStats）。相手が明鏡止水なら打ち消される。
     */
    dynStat(p, opp, k) {
        if (k !== 'power' && k !== 'tech') return 0;
        if (!opp || !this.has(opp, '巨神の抱擁') || this.has(p, '明鏡止水')) return 0;
        const g = typeof game !== 'undefined' ? game : null;
        return g && g.grapple && g.grapple.active ? -1 : 0;
    },

    /** 寄りが始まった・終わった時：押しの専門家のバッジ・巨神の抱擁を受けた側の顔の色を合わせる（見た目だけ） */
    onGrapple(game) {
        if (!this.on || (game && game.sandbox)) return;
        // 巨神の抱擁：組んでいる間は、受けた側の顔を青ざめさせる（離れたら取組の始めの色に戻す）
        this.paintFaceIcons(game);
        [game.p1, game.p2].forEach(p => {
            const o = p === game.p1 ? game.p2 : game.p1;
            if (!this.has(o, '巨神の抱擁') || this.has(p, '明鏡止水') || !game.grapple.active) return;
            const face = document.getElementById(p.id + '-control-face');
            if (face) { face.classList.remove('sk-up'); face.classList.add('sk-down'); }
        });
        [game.p1, game.p2].forEach(p => {
            const o = p === game.p1 ? game.p2 : game.p1;
            if (!this.has(p, '押しの専門家') || this.has(o, '明鏡止水')) return;
            const tone = game.grapple.active ? 'down' : 'up';
            this.show(game, p, '押しの専門家', tone);
            const face = document.getElementById(p.id + '-control-face');
            if (face) { face.classList.toggle('sk-up', tone === 'up'); face.classList.toggle('sk-down', tone === 'down'); }
        });
    },

    /**
     * 不屈の闘志：相手の攻撃（ぶつかり合い・押し・ぶちかまし・掴み投げ・いなし）で、とどめ（体力0）になる時、50%で体力1で耐える。
     * ダメージを入れた直後、勝負ありを決める前に呼ぶ。耐えたら true
     */
    endure(game, p) {
        if (!this.has(p, '不屈の闘志') || p.stamina > 0) return false;
        if (this.rand(p.id === 'p1' ? 71 : 72) >= 0.5) return false;
        p.stamina = 1;
        p.maxStamina = Math.max(1, p.maxStamina);
        this.show(game, p, '不屈の闘志');
        return true;
    },

    /** 至福の時間：5秒（300刻み）ごとに、体力を最大の20%回復する。取組の計算の中で毎刻み呼ぶ */
    BLISS_FRAMES: 300,
    tick(game) {
        if (!this.on) return;
        [game.p1, game.p2].forEach(p => this.salesTalk(game, p));   // 御社第一志望
        [game.p1, game.p2].forEach(p => this.starEnd(game, p));     // 刹那の星
        [game.p1, game.p2].forEach(p => {
            if (!this.has(p, '至福の時間') || p.stamina <= 0) return;
            p.skTick = (p.skTick || 0) + 1;
            if (p.skTick % this.BLISS_FRAMES) return;
            const heal = p.initialMaxStamina * 0.2;
            p.maxStamina = Math.min(p.initialMaxStamina, p.maxStamina + heal);
            p.stamina = Math.min(p.maxStamina, p.stamina + heal);
            this.show(game, p, '至福の時間');
        });
    },

    /**
     * 御社第一志望（セールス・トーク）：取組の間、2秒（120刻み）ごとに相手の能力を一つ選んで−1（1より下には下げない。タイリョクは下げない）。
     * 下げた分は相手の sk_〇〇 に足す（数値の項目なので遠隔の巻き戻しでも保存される）。取組の計算の中で毎刻み呼ぶ（tick）
     */
    SALES_FRAMES: 120,
    salesTalk(game, p) {
        if (!this.has(p, '御社第一志望') || p.stamina <= 0) return;
        const o = p === game.p1 ? game.p2 : game.p1;
        if (this.has(o, '明鏡止水')) return;   // 相手の技能による上下は、明鏡止水が打ち消す
        p.skSales = (p.skSales || 0) + 1;
        if (p.skSales % this.SALES_FRAMES) return;
        const can = this.STATS.map(s => s[0]).filter(k => k !== 'stamina' && (o.baseStats[k] || 5) + (o['sk_' + k] || 0) > 1);
        if (!can.length) return;
        const k = can[Math.min(can.length - 1, Math.floor(this.rand((p.id === 'p1' ? 111 : 112) + p.skSales) * can.length))];
        o['sk_' + k] = (o['sk_' + k] || 0) - 1;
        this.show(game, p, '御社第一志望');
        if (game.sandbox) return;
        const face = document.getElementById(o.id + '-control-face');
        if (face) { face.classList.remove('sk-up'); face.classList.add('sk-down'); }
    },

    /**
     * 刹那の星（スピード・スター）：じゃんけんが終わって（立ち合いでぶつかって）から5秒（300刻み）たったら、全能力の＋1を戻す。
     * 数えるのは p.skStarT（数値の項目なので遠隔の巻き戻しでも保存される）。じゃんけん無しの時は、取組が始まってから5秒
     */
    STAR_FRAMES: 300,
    starEnd(game, p) {
        if (p.skStar !== 1) return;
        if (game.p1.tachiaiRun || game.p2.tachiaiRun) return;   // まだ立ち合いで走っている（じゃんけんの手が出ていない）
        p.skStarT = (p.skStarT || 0) + 1;
        if (p.skStarT < this.STAR_FRAMES) return;
        p.skStar = 2;
        this.STATS.forEach(([k]) => { p['sk_' + k] = (p['sk_' + k] || 0) - 1; });
        // ここから下は見た目だけ：バッジを消し、顔の色を戻す
        if (this._bout) this._bout.fx = this._bout.fx.filter(e => !(e.src === p && this.name(p) === '刹那の星'));
        if (game.sandbox || (typeof NetSim !== 'undefined' && NetSim.online && NetSim.resim)) return;
        const box = document.getElementById(p.id + '-skill-badges');
        const b = box && [...box.children].find(el => el.dataset.name === '刹那の星');
        if (b) b.remove();
        this.paintFaceIcons(game);
    },

    /** 神の手（ゴッド・ハンド。前の名前は魔人の手）：ぶちかましのダメージと飛ばす量の倍率（2倍） */
    buchiMul(game, p) {
        const n = this.has(p, '神の手') ? '神の手' : this.has(p, '魔人の手') ? '魔人の手' : '';
        if (!n) return 1;
        this.show(game, p, n);
        return 2;
    },

    /** この取組で最初のダメージか（王の先制）。呼ぶと「最初のダメージは出た」になる */
    takeFirst(game) {
        const first = !game.p1.skFirst && !game.p2.skFirst;
        game.p1.skFirst = true; game.p2.skFirst = true;
        return first;
    },

    /**
     * 張り合い（衝突）で atk が def に与えるダメージを、技能で直す。
     *   first : この衝突がこの取組で最初のダメージか（takeFirst の結果）
     */
    clashDamage(game, atk, dmg, first) {
        this.hits[atk.id] = 1;
        if (dmg <= 0) return dmg;
        let mul = 1;
        if (this.has(atk, '高速張り手') && this.rand(atk.id === 'p1' ? 41 : 42) < 0.5) { mul *= 2; this.hits[atk.id] = 2; this.show(game, atk, '高速張り手'); }
        return dmg * mul;
    },

    /** 直前の張り合いで、その力士の張り手が何回分当たったか（高速張り手は2。ダメージの数字を分けて出すのに使う） */
    hits: { p1: 1, p2: 1 },

    /** ぶちかまし・掴み投げに要る溜めの量（変幻自在は、掴み投げを 50 で出せる。ぶちかましはいつもどおり） */
    buchiNeed(p) {
        return cfg('CHARGE.THRESHOLDS.SUPER_PUSH', 50);
    },
    nageNeed(p) {
        const v = cfg('CHARGE.THRESHOLDS.SUPER_SWAP', 75);
        return this.has(p, '変幻自在') ? cfg('CHARGE.TRICK_SWAP', 50) : v;
    },
    /** 変幻自在で、いつもなら出せない量で必殺技を出した時に名前を出す */
    noteSpecial(game, p, kind) {
        if (!this.has(p, '変幻自在')) return;
        if (kind === 'throw' && p.charge < cfg('CHARGE.THRESHOLDS.SUPER_SWAP', 75)) this.show(game, p, '変幻自在');
    },

    /** 寄り（組み）に入れるか（逃げ足：お互いに寄りができない） */
    canGrapple(game, a, b) {
        const who = this.has(a, '逃げ足') ? a : this.has(b, '逃げ足') ? b : null;
        if (!who) return true;
        this.show(game, who, '逃げ足');
        return false;
    },

    // ---- 表示 ----
    // 技能が働いた時は、取組の画面の下の操作説明の欄（力士名「〇〇 操作」の横の余白）にバッジで出す。
    //   取組の始めに決まる能力の上下（announce）は、その取組の間ずっと出しておく。
    //   取組の中で働く技能は、しばらく出して消す。
    // 指で触る画面（操作説明の欄が無い）では、力士の近くに名前を出す。
    _last: {},   // 力士ごと・技能ごとに、最後に出した時刻（続けて働く技能を何度も出さないため）
    SHOW_GAP_MS: 2500,
    BADGE_MS: 1800,

    /** 「〇〇 操作」の行に、バッジを並べる入れ物を用意する */
    badgeBox(side) {
        let box = document.getElementById(side + '-skill-badges');
        if (box) return box;
        const title = document.getElementById(side + '-control-name');
        if (!title || !title.parentElement) return null;
        box = document.createElement('span');
        box.id = side + '-skill-badges';
        box.className = 'skill-badges ' + side + '-skill-badges';
        const row = title.parentElement;
        row.classList.add('has-skill-badges');
        if (side === 'p2') row.insertBefore(box, row.firstChild); else row.appendChild(box);
        return box;
    },

    /**
     * 技能名を出す。
     *   tone を渡した時（announce）：その色のバッジを取組の間ずっと出しておく
     *   渡さない時（取組の中で働いた時）：出ているバッジを光らせる（無ければ紫のバッジを少しの間だけ）
     */
    show(game, p, name, tone = null) {
        if (!p || !p.el || !name) return;
        if (game && game.sandbox) return;
        if (typeof NetSim !== 'undefined' && NetSim.online && NetSim.resim) return;
        const key = p.id + ':' + name;
        const now = performance.now();
        if (!tone && this._last[key] && now - this._last[key] < this.SHOW_GAP_MS) return;
        this._last[key] = now;

        const touch = document.body.classList.contains('touch-mode');
        const box = touch ? null : this.badgeBox(p.id);
        if (!box) {
            // 操作説明の欄が無い時（スマホ）：働いた時だけ、力士の近くに名前
            if (tone && (tone === 'neutral' || tone === 'sealed' || this.HIDDEN.includes(name))) return;
            p.el.querySelectorAll('.skill-call').forEach(el => el.remove());
            const el = document.createElement('div');
            el.className = 'skill-call';
            el.textContent = name;
            p.el.appendChild(el);
            setTimeout(() => el.remove(), 1400);
            return;
        }
        let badge = [...box.children].find(el => el.dataset.name === name);
        if (!badge) {
            badge = document.createElement('span');
            badge.className = 'skill-badge tone-' + (tone || 'neutral');
            badge.dataset.name = name;
            badge.textContent = name;
            box.appendChild(badge);
            if (!tone) { badge._t = setTimeout(() => badge.remove(), this.BADGE_MS); }
        } else if (tone) {
            badge.className = 'skill-badge tone-' + tone;
        }
        badge.classList.remove('pop'); void badge.offsetWidth; badge.classList.add('pop');
    },

    /** 次の取組の前に、出ているバッジと表示の間隔の記録を消す */
    resetShown() {
        this._last = {};
        document.querySelectorAll('.skill-badges').forEach(b => { b.innerHTML = ''; });
        document.querySelectorAll('.control-face-icon').forEach(f => f.classList.remove('sk-up', 'sk-down'));
    }
};
