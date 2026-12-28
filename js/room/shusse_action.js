/**
 * shusse_action.js
 * 出世街道の行動（1年に1回）・成長・仲間とギノウ・疲労とケガ（js/room/shusse.js の続き。Shusse に足す）。
 *
 *   行動：稽古6種（四股・申し合い・すり足・ぶつかり稽古・座禅・土俵際の稽古）・休養・巡業 から1つ
 *     稽古1回で2〜3つの能力に合わせて経験値30くらい（年齢・季節・仲間・道具で増える。疲労50未満なら2割で会心の稽古＝1.5倍）。画面には数を出さず ＋ の数で見せる。能力が1上がるのに要る経験値は 強さの重み×10
 *     （チカラ55・ギジュツ35・ハヤサ20・タイリョク20・キモチ10・ギャクテン10）。上限は10
 *   年齢：16〜20歳 ×1.3、21〜26歳 ×1.0、27〜30歳 ×0.7（休養の回復も同じ）
 *   季節（年ごとに替わる）：春・秋＝普通／夏＝稽古の経験値 ×1.2・疲労+10／冬＝寒稽古でキモチ・タイリョク ×1.5
 *   仲間：名簿の力士（自分の段とその1つ上。レジェンドは自分が幕内に上がってから）。
 *     仲間1人につき、その力士の一番高い能力の稽古が+20%（同じ能力は+60%まで）。仲間になった時にもその能力が伸びる。ギノウは仲間の中から1つ付けられる
 *   ボーナス（好きな能力に振れる経験値）：勝ち越し+5、優勝でさらに+5（ほかに道具がもらえる：shusse_menu.js）
 *
 *   疲労（0〜100）：稽古+25（ぶつかり稽古+40・座禅+12）、取組1番ごと+2（投げられて負けると+5）、休養−80、場所と場所の間−30。タイリョクで増え方が変わる
 *   ケガ：稽古のたびに、疲労0〜49で2%、50〜79で6%、80以上で15%。取組は疲労50未満ならケガをしない。50〜79で0.5%、80以上で2%。うち3割が重いケガ
 *     軽いケガ：全能力−1。次の場所が終わるか、休養すると治る
 *     重いケガ：休場（1〜3場所）・強行出場（オートの強さ−8・全能力−1、取組ごとに5%で悪化。休場と同じ場所数を終えると治る。休養1回で2場所縮む）・引退 から選ぶ
 *   横綱は場所の始めに休場を選べる
 */
Object.assign(Shusse, {
    STAT_NAMES: { power: 'チカラ', tech: 'ギジュツ', speed: 'ハヤサ', stamina: 'タイリョク', spirit: 'キモチ', reversal: 'ギャクテン' },
    NEED: { power: 55, tech: 35, speed: 20, stamina: 20, spirit: 10, reversal: 10 },
    // gain：伸びる能力と経験値（1つの稽古で2〜3つ。合わせて30くらい）
    KEIKO: [
        { id: 'shiko', name: '四股', gain: { power: 20, stamina: 10 }, fat: 25 },
        { id: 'moushiai', name: '申し合い', gain: { tech: 20, power: 7, spirit: 3 }, fat: 25 },
        { id: 'suriashi', name: 'すり足', gain: { speed: 20, tech: 7, reversal: 3 }, fat: 25 },
        { id: 'butsukari', name: 'ぶつかり稽古', gain: { stamina: 20, power: 13, spirit: 7 }, fat: 40 },
        { id: 'zazen', name: '座禅', gain: { spirit: 19, reversal: 7 }, fat: 12 },
        { id: 'dohyogiwa', name: '土俵際の稽古', gain: { reversal: 16, speed: 7, stamina: 7 }, fat: 25 }
    ],
    REST: 80,
    BIG_RATE: 0.2,            // 会心の稽古（疲労50未満の時）
    BETWEEN_BASHO: 30,
    BOUT_FATIGUE: 2,
    THROWN_FATIGUE: 5,        // 投げられて負けた時

    // ---------------------------------------------------------------
    // 計算
    // ---------------------------------------------------------------
    ageRate(sv = this.cur) { const a = this.ageOf(sv); return a <= 20 ? 1.3 : a <= 26 ? 1.0 : 0.7; },
    seasonRate(stat, sv = this.cur) {
        const s = this.season(sv);
        if (s === 1) return 1.2;
        if (s === 3 && (stat === 'spirit' || stat === 'stamina')) return 1.5;
        return 1;
    },
    /** 仲間の得意な能力の稽古が増える分（1人+20%、同じ能力は+60%まで） */
    mateRate(stat, sv = this.cur) {
        const n = (sv.mates || []).filter(k => this.bestStat(k) === stat).length;
        return 1 + Math.min(0.6, 0.2 * n);
    },
    bestStat(key) {
        const d = this.charData(key);
        if (!d) return null;
        return STAT_KEYS.reduce((b, k) => (d[k] > d[b] ? k : b), STAT_KEYS[0]);
    },
    /** その稽古で入る経験値（年齢・季節・仲間で増える） */
    keikoGain(K, sv = this.cur) {
        const out = {};
        Object.entries(K.gain).forEach(([k, n]) => { out[k] = Math.max(1, Math.round(n * this.ageRate(sv) * this.seasonRate(k, sv) * this.mateRate(k, sv) * (sv.boost || 1))); });
        return out;
    },
    /** 疲労の増え方（タイリョク10で20%少なく、1で16%多い） */
    fatRate(sv = this.cur) { return 1.16 - (sv.deshi.stats.stamina - 1) * 0.04; },
    addFatigue(n, sv = this.cur) { sv.fatigue = Math.max(0, Math.min(100, Math.round((sv.fatigue || 0) + (n > 0 ? n * this.fatRate(sv) : n)))); },
    injuryChance(sv = this.cur) { const f = sv.fatigue || 0; return f >= 80 ? 0.15 : f >= 50 ? 0.06 : 0.02; },
    /** 取組1番ごとのケガ（疲労50未満なら起きない） */
    boutInjuryChance(sv = this.cur) { const f = sv.guard ? 0 : sv.fatigue || 0; return f >= 80 ? 0.02 : f >= 50 ? 0.005 : 0; },
    /** 経験値を入れる（上がった数を返す） */
    gainExp(stat, n, sv = this.cur) {
        if (!sv.exp) sv.exp = {};
        let up = 0;
        sv.exp[stat] = (sv.exp[stat] || 0) + n;
        while (sv.exp[stat] >= this.NEED[stat] && sv.deshi.stats[stat] < 10) { sv.exp[stat] -= this.NEED[stat]; sv.deshi.stats[stat]++; up++; }
        if (sv.deshi.stats[stat] >= 10) sv.exp[stat] = 0;
        return up;
    },
    /** ケガを入れた能力（取組で使う） */
    effectiveStats(sv = this.cur) {
        const st = { ...sv.deshi.stats };
        const minus = sv.injury && (sv.injury.kind === 'light' || sv.injury.forced) ? 1 : 0;
        if (minus) STAT_KEYS.forEach(k => { st[k] = Math.max(1, st[k] - minus); });
        return st;
    },
    /** ケガが起きるか（起きたら sv.injury を入れて種類を返す） */
    rollInjury(sv = this.cur, chance = this.injuryChance(sv)) {
        if (sv.injury && sv.injury.kind === 'heavy') return null;
        if (Math.random() >= chance) return null;
        if (Math.random() < 0.3) { sv.injury = { kind: 'heavy', left: 1 + Math.floor(Math.random() * 3), forced: false }; return 'heavy'; }
        if (sv.injury) return null;   // 軽いケガの上に軽いケガは重ねない
        sv.injury = { kind: 'light', basho: sv.basho };
        return 'light';
    },

    // ---------------------------------------------------------------
    // 行動
    // ---------------------------------------------------------------
    msg: '',          // 行動の結果の知らせ
    MATE_GAIN: 10,    // 仲間になった時に伸びる分
    meet: null,       // 巡業で出会った力士（キーの配列）
    doKeiko(id) {
        const sv = this.cur, K = this.KEIKO.find(k => k.id === id);
        if (!K || this.acted(sv)) return;
        const gain = this.keikoGain(K), big = (sv.fatigue || 0) < 50 && Math.random() < this.BIG_RATE;
        if (big) Object.keys(gain).forEach(k => { gain[k] = Math.round(gain[k] * 1.5); });
        sv.boost = 0;
        const out = this.applyGain(gain);
        this.addFatigue(K.fat + (this.season(sv) === 1 ? 10 : 0));
        let m = `${big ? '会心の稽古！　' : ''}${K.name}：${out}`;
        const inj = this.rollInjury();
        if (inj === 'light') m += '　稽古で軽いケガをした';
        this.msg = m;
        this.endTurn(inj === 'heavy');
    },
    rose: [],         // 今上がった能力（能力の欄で光らせる）
    /** 経験値をまとめて入れて、知らせの文にする（数は出さず ＋ の数で） */
    applyGain(gain) {
        const ups = [];
        this.rose = [];
        const t = Object.entries(gain).map(([k, n]) => { if (this.gainExp(k, n)) { ups.push(this.STAT_NAMES[k]); this.rose.push(k); } return `${this.STAT_NAMES[k]} ${this.plus(n)}`; });
        return t.join('　') + (ups.length ? `　${ups.join('・')}が上がった！` : '');
    },
    /** 伸びの大きさの印 */
    plus(n) { return n >= 16 ? '＋＋＋' : n >= 8 ? '＋＋' : '＋'; },
    doRest() {
        const sv = this.cur;
        this.addFatigue(-Math.round(this.REST * this.ageRate(sv)));
        this.msg = '休養：疲れがとれた';
        if (sv.injury && sv.injury.kind === 'light') { sv.injury = null; this.msg += '　ケガが治った'; }
        else if (sv.injury && sv.injury.forced) {
            if ((sv.injury.left -= 2) <= 0) { sv.injury = null; this.msg += '　重いケガが治った'; }
            else this.msg += `　重いケガはあと${sv.injury.left}場所で治る`;
        }
        this.endTurn(false);
    },
    /** 巡業で仲間になれる力士（自分の段とその1つ上。レジェンドは自分が幕内に上がってから）。2人まで。いなければ空 */
    mateCands() {
        const sv = this.cur;
        const myDiv = this.divOf(this.myRank(sv)), i = this.DIVS.indexOf(myDiv);
        const okDivs = [this.DIVS[i], this.DIVS[Math.max(0, i - 1)]];
        const pool = sv.banzuke.filter(x => x.k.startsWith('c') && !(sv.mates || []).includes(x.k) && okDivs.includes(this.divOf(x.r)))
            .filter(x => { const d = this.charData(x.k); return d && (myDiv === '幕内' || d.category !== 'レジェンド'); })
            .map(x => x.k);
        const pick = [];
        while (pick.length < 2 && pool.length) pick.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
        return pick;
    },
    acceptMate(k) {
        const sv = this.cur;
        if (!sv.mates) sv.mates = [];
        if (k && !sv.mates.includes(k)) sv.mates.push(k);
        const d = k ? this.charData(k) : null;
        this.meet = null; this.noEvent = true;
        this.msg = (d ? `${d.name}が仲間になった！　${this.applyGain({ [this.bestStat(k)]: this.MATE_GAIN })}` : '巡業：今回は見送った') + this.tourItem();
        if (d && !sv.skill && this.skillName(k)) sv.skill = k;   // 初めてのギノウは自動で付ける
        this.endTurn(false);
    },
    skillName(k) { const d = this.charData(k); return d && d.skillName && d.skillName !== 'なし' ? d.skillName : ''; },
    setSkill(k) { this.cur.skill = this.cur.skill === k ? null : k; this.saveCur(); this.render(); },
    /** 好きな能力に振れる経験値を5ずつ使う */
    spendFree(stat) {
        const sv = this.cur;
        const n = Math.min(5, sv.freeExp || 0);
        if (!n || sv.deshi.stats[stat] >= 10) return;
        sv.freeExp -= n;
        this.msg = `ごほうび：${this.applyGain({ [stat]: n })}`;
        this.saveCur();
        this.render();
    },
    endTurn(heavy) {
        const sv = this.cur;
        sv.turn++;
        this.saveCur();
        if (heavy) { this.view = 'injury'; this.injuryWhere = 'action'; sv.injuryPending = 'action'; this.saveCur(); }
        this.render();
    },

    // ---------------------------------------------------------------
    // 重いケガ：休場・強行出場・引退
    // ---------------------------------------------------------------
    injuryWhere: 'action',
    chooseInjury(c) {
        const sv = this.cur;
        sv.injuryPending = null;
        if (c === 'retire') { this.retireNow('ケガで引退を選んだ'); return; }
        if (c === 'force') { sv.injury.forced = true; this.msg = ''; }
        else {
            sv.injury.forced = false;
            sv.kyujoLeft = sv.injury.left;   // この先 n 場所を休む（場所の途中なら、残りの日もこの場所の分）
            this.msg = '';
            if (this.injuryWhere === 'basho' && sv.b) this.kyujoRest();
        }
        this.saveCur();
        this.go(this.injuryWhere === 'basho' ? 'basho' : sv.phase === 'action' ? 'action' : 'banzuke');
    },
    /** 場所の途中で休場：残りの日は不戦敗 */
    kyujoRest() {
        const sv = this.cur;
        sv.b.kyujo = true;
        while (sv.b.day < this.DAYS) this.playDay(false, '不戦敗', true, true);
    },
    retireNow(reason) {
        const sv = this.cur;
        sv.retired = reason;
        sv.last = sv.last && sv.last.basho === sv.basho ? sv.last : { basho: sv.basho, yusho: null, promo: {}, retire: reason, mine: [] };
        sv.phase = 'retired';
        sv.b = null;
        this.saveCur();
        this.go('retired');
    },

    // ---------------------------------------------------------------
    // 画面：行動
    // ---------------------------------------------------------------
    matesHtml(sv) {
        const ms = sv.mates || [];
        return `<div class="ss-mates"><div class="ss-mates-head">仲間とギノウ</div>${ms.length ? ms.map(k => {
            const sk = this.skillName(k);
            return `<div class="ss-mate${sv.skill === k ? ' on' : ''}">${this.faceHtml(this.faceOf(k), 'ss-mate-face')}
                <span class="ss-mate-text"><b>${this.esc(this.nameOf(k))}</b><small>${this.STAT_NAMES[this.bestStat(k)]}が伸びやすい${sk ? '・' + this.esc(sk) : ''}</small></span>
                ${sk ? `<button class="ss-skill-btn" data-k="${k}" type="button">${sv.skill === k ? '外す' : '付ける'}</button>` : ''}</div>`;
        }).join('') : '<div class="ss-mates-none">まだ仲間がいない</div>'}</div>`;
    },
    // --- 重いケガの選択 ---
    html_injury() {
        const sv = this.cur;
        return `<div class="ss-hp"><div class="ss-hp-me">
            ${this.faceHtml(this.faceOf('player'), 'ss-hp-face')}
            <div class="ss-hp-name">${this.esc(sv.deshi.name)}</div>
            <div class="ss-hp-dir down">重いケガ</div>
            <div class="ss-inj-choices">
                <button class="ss-level ss-inj-c" data-c="kyujo" type="button"><span class="ss-level-name">休場</span><span class="ss-level-cap">${sv.injury.left}場所休む</span></button>
                <button class="ss-level ss-inj-c" data-c="force" type="button"><span class="ss-level-name">強行出場</span></button>
                <button class="ss-level ss-inj-c" data-c="retire" type="button"><span class="ss-level-name">引退</span></button>
            </div>
        </div></div>`;
    },
    wire_injury(body) {
        body.querySelectorAll('.ss-inj-c').forEach(b => { b.onclick = () => this.chooseInjury(b.dataset.c); });
    }
});
