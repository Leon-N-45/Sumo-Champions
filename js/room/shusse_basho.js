/**
 * shusse_basho.js
 * 出世街道の本場所（js/room/shusse.js の続き。Shusse に足す）。
 *
 *   ・取組表：毎日、全員が1番ずつ。同じ相手とは1場所に1度だけで、なるべく番付の近い相手（段をまたぐのは段の境目だけ）
 *   ・前半8番（初日〜中日）はオート（1番ずつ早送りで流す）、後半7番（九日目〜千秋楽）は自分で続けて取る（CPU の強さは難易度と相手の段）
 *   ・自分の取組以外は、強さの差と運で決める（P = 1/(1+10^(−差/20))、5〜95%。場所ごとの調子 ±3）
 *   ・千秋楽の後：各段の優勝（同じ勝ち数は強さ込みの抽選で決定戦）→ 番付を作り直す → 番付発表
 *
 *   番付の動き：勝ち越し1つで半枚（東西1つ）上がる。（勝−負）だけ動かしてから、並べ直す
 *     大関：三役で直近3場所33勝以上・その場所10勝以上で昇進。負け越すとかど番、かど番で負け越すと関脇へ
 *     横綱：大関で2場所連続優勝か、優勝を含む2場所で27勝以上。下がらない（自分が負け越したら引退）
 *   自分の引退：横綱でない時に3場所続けて負け越す・横綱で負け越す・15場所目（30歳）を終える
 */
Object.assign(Shusse, {
    DAYS: 15,
    AUTO_DAYS: 8,             // 前半はオート
    WIN_SCALE: 20,            // 強さの差 20 で、勝つ見込みが約 91%
    COND_RANGE: 3,            // 場所ごとの調子（強さに ±3）

    // ---------------------------------------------------------------
    // 強さと勝ち負け
    // ---------------------------------------------------------------
    winChance(a, b, sv = this.cur) {
        const c = (sv && sv.b && sv.b.cond) || {};
        const pen = k => k !== 'player' || !sv ? 0 : ((sv.fatigue || 0) >= 80 ? 3 : 0) + (sv.injury && sv.injury.forced ? 8 : 0);   // 疲れ・強行出場
        const d = (this.strengthOf(a) + (c[a] || 0) - pen(a)) - (this.strengthOf(b) + (c[b] || 0) - pen(b));
        const p = 1 / (1 + Math.pow(10, -d / this.WIN_SCALE));
        return Math.max(0.05, Math.min(0.95, p));
    },
    /** オートの勝ち負け（勝った方のキー） */
    autoBout(a, b) { return Math.random() < this.winChance(a, b) ? a : b; },

    // ---------------------------------------------------------------
    // 取組表（15日分を場所の始めに作る）
    // ---------------------------------------------------------------
    makeSchedule(keys) {
        const n = keys.length;
        const div = keys.map(k => this.divOf(this.cur.banzuke.find(x => x.k === k).r));
        const cost = (i, j) => Math.abs(i - j) + (div[i] !== div[j] ? 8 : 0);
        const pairDay = (met) => {
            for (let t = 0; t < 400; t++) {
                const used = new Array(n).fill(false), pairs = [];
                let ok = true;
                for (let k = 0; k < n / 2; k++) {
                    // 組める相手の一番少ない者から決める（離れすぎた相手は、やり直すたびに少しずつ許す）
                    let pick = -1, pc = 1e9;
                    for (let i = 0; i < n; i++) {
                        if (used[i]) continue;
                        let c = 0;
                        for (let j = 0; j < n; j++) if (j !== i && !used[j] && !met[i].has(j) && cost(i, j) <= 8 + t) c++;
                        const v = c + Math.random() * 0.01;
                        if (v < pc) { pc = v; pick = i; }
                    }
                    if (pc < 1) { ok = false; break; }
                    let best = -1, bs = 1e9;
                    for (let j = 0; j < n; j++) {
                        if (j === pick || used[j] || met[pick].has(j)) continue;
                        const c0 = cost(pick, j);
                        if (c0 > 8 + t) continue;
                        const s = c0 + Math.random() * 2;
                        if (s < bs) { bs = s; best = j; }
                    }
                    if (best < 0) { ok = false; break; }
                    used[pick] = used[best] = true;
                    pairs.push(pick < best ? [pick, best] : [best, pick]);
                }
                if (ok) return pairs.sort((a, b) => a[0] - b[0]);
            }
            return null;
        };
        for (let w = 0; w < 50; w++) {
            const met = Array.from({ length: n }, () => new Set()), out = [];
            let ok = true;
            for (let d = 0; d < this.DAYS; d++) {
                const p = pairDay(met);
                if (!p) { ok = false; break; }
                p.forEach(([a, b]) => { met[a].add(b); met[b].add(a); });
                out.push(p.map(([a, b]) => [keys[a], keys[b]]));
            }
            if (ok) return out;
        }
        return null;
    },

    // ---------------------------------------------------------------
    // 場所の進め方
    // ---------------------------------------------------------------
    /** 場所の始め：取組表・調子・星を用意する */
    startBasho() {
        const sv = this.cur;
        const keys = sv.banzuke.map(x => x.k);
        const cond = {};
        keys.forEach(k => { cond[k] = Math.round((Math.random() * 2 - 1) * this.COND_RANGE); });
        sv.b = { day: 0, sched: this.makeSchedule(keys), out: [], cond, res: {}, mine: [], kyujo: false };
        keys.forEach(k => { sv.b.res[k] = [0, 0]; });
        sv.phase = 'basho';
        // 重いケガで休場中：この場所は全部休む
        if ((sv.kyujoLeft || 0) > 0) sv.b.kyujo = true;
        this.saveCur();
    },
    /** その日の自分の取組 [相手のキー, 何番目の組か] */
    myBout(day, sv = this.cur) {
        const pairs = sv.b.sched[day];
        const i = pairs.findIndex(p => p.includes('player'));
        const p = pairs[i];
        return { opp: p[0] === 'player' ? p[1] : p[0], index: i };
    },
    /** その日の取組の結果を入れる（自分の取組は win で渡す。ほかはオート） */
    playDay(myWin, kimarite, auto, kyujo = false) {
        const sv = this.cur, b = sv.b, day = b.day;
        const pairs = b.sched[day];
        const winners = pairs.map(([a, c]) => {
            if (a === 'player' || c === 'player') {
                const opp = a === 'player' ? c : a;
                const win = myWin === null ? (this.autoBout('player', opp) === 'player') : myWin;
                b.mine.push({ day: day + 1, opp, win, kim: kimarite || '', auto: !!auto });
                return win ? 'player' : opp;
            }
            return this.autoBout(a, c);
        });
        pairs.forEach(([a, c], i) => {
            const w = winners[i], l = w === a ? c : a;
            b.res[w][0]++; b.res[l][1]++;
        });
        b.out.push(winners);
        b.day++;
        // 自分の疲れとケガ（休んだ日は無し）
        if (!kyujo) {
            const thrown = !!kimarite && !myWin && kimarite.includes('投げ');
            this.addFatigue(thrown ? this.THROWN_FATIGUE : this.BOUT_FATIGUE);
            let inj = null;
            if (sv.injury && sv.injury.forced && !sv.guard && Math.random() < 0.05) {
                sv.injury.forced = false; sv.injury.left = Math.min(3, sv.injury.left + 1);
                sv.injuryPending = 'basho'; this.msg = '強行出場でケガが悪化した';
            } else if ((inj = this.rollInjury(sv, this.boutInjuryChance(sv)))) {
                this.msg = `${this.DAY_NAMES[day]}の取組で${inj === 'heavy' ? '重いケガ' : '軽いケガ'}をした`;
                if (inj === 'heavy') sv.injuryPending = 'basho';
            }
        }
        this.saveCur();
    },
    /** 前半8番：1番ずつ、顔合わせ → 結果 を早送りで流す（画面を離れたら止まり、戻ると続きから） */
    AUTO_SHOW: 380, AUTO_RESULT: 520,
    autoRun: null,            // 流している間の印
    autoLast: null,           // 今見せている結果 { day, opp, win }
    runAuto() {
        const sv = this.cur, run = this.autoRun = {};
        const on = () => this.autoRun === run && this.cur === sv && this.view === 'basho' && this.isOpen();
        const stop = () => { if (this.autoRun === run) { this.autoRun = null; this.autoLast = null; } };
        const next = () => {
            if (!on()) { stop(); return; }
            this.autoLast = null;
            if (sv.b.day >= this.AUTO_DAYS || sv.injuryPending) { stop(); this.afterDays(); return; }
            this.render();
            setTimeout(() => {
                if (!on()) { stop(); return; }
                this.playDay(null, '', true);
                this.autoLast = sv.b.mine[sv.b.mine.length - 1];
                this.render();
                setTimeout(next, this.AUTO_RESULT);
            }, this.AUTO_SHOW);
        };
        next();
    },

    // ---------------------------------------------------------------
    // 自分の取組（後半7番）：いつもの取組の画面で、1番だけ取る
    // ---------------------------------------------------------------
    active: false,
    bout: null,               // { day, opp, div }
    _tempIds: [],
    /** 取組で使う力士（自分・モブ）を、取組の間だけ RIKISHI_DATA に入れる */
    addTemp(d) {
        if (!d || RIKISHI_DATA.some(x => x.id === d.id)) return;
        RIKISHI_DATA.push(d);
        this._tempIds.push(d.id);
        if (typeof IconFace !== 'undefined' && d.img) IconFace.make(faceImagePath(d.img));
    },
    removeTemp() {
        this._tempIds.forEach(id => { const i = RIKISHI_DATA.findIndex(x => x.id === id); if (i >= 0) RIKISHI_DATA.splice(i, 1); });
        this._tempIds = [];
    },
    enterBout() {
        if (this.active) return;   // 幕が閉じる間の二度押し
        this.msg = '';
        if (!this.setBout()) return;
        Curtain.run(() => {
            document.getElementById('shusse-screen').classList.remove('active');
            game.startGame();
        });
    },
    /** 今日の相手を用意する（取組の画面はまだ動かさない） */
    setBout() {
        const sv = this.cur, day = sv.b.day;
        const { opp } = this.myBout(day);
        this.removeTemp();       // 前の一番の相手を外し、自分もケガ・能力の変わった物にする
        const me = this.playerData(), you = this.charData(opp);
        if (!me || !you) return false;
        this.addTemp(me);
        if (you.mob) this.addTemp(you);
        const oppRank = sv.banzuke.find(x => x.k === opp).r;
        this.bout = { day, opp, div: this.divOf(oppRank), base: { p1: sv.b.res.player.slice(), p2: sv.b.res[opp].slice() }, done: false };
        this.active = true;
        const g = game;
        g.state.isTeamMode = false;
        g.state.chars.p1 = me.id;
        g.state.chars.p2 = you.id;
        return true;
    },
    /** 取組の画面の星（game.winText から）。勝負ありの直後はその一番も足して出す */
    boutRecord(side, wins) {
        const b = this.cur && this.cur.b;
        if (!b || !this.bout) return '';
        const [w, l] = this.bout.base[side];
        const o = side === 'p1' ? 'p2' : 'p1';
        return `${w + wins[side]}勝${l + wins[o]}敗`;
    },
    /** 取組の設定（game.startGame から）：自分は人、相手は CPU。15日のうちの今日 */
    applyBoutSettings(g) {
        return { p2Level: this.cpuLevel(this.bout ? this.bout.div : '幕下') };
    },
    /** 勝負あり（game.endRound から）。結果はすぐ残し、少し見せてから次の一番へ（千秋楽・重いケガの後は出世街道へ戻る） */
    onBoutEnd(g, wId, kimarite) {
        const bout = this.bout;
        if (!this.active || !bout) return;
        this.msg = '';
        this.recordBout(wId === 'p1', kimarite);
        const info = document.getElementById('match-info');
        if (info && this.msg) info.innerHTML = `<div class="ss-bout-msg">${this.esc(this.msg)}</div>`;
        setTimeout(() => {
            if (!this.active || this.bout !== bout) return;   // その間に休場で戻った
            if (this.cur.b.day < this.DAYS && !this.cur.injuryPending) this.nextBout();
            else this.leaveBout();
        }, this.msg ? 3200 : 2200);
    },
    /** 今の一番の結果を残す（一度だけ） */
    recordBout(win, kimarite) {
        const b = this.bout;
        if (!b || b.done || !this.cur || !this.cur.b || this.cur.b.day !== b.day) return;
        b.done = true;
        this.playDay(win, kimarite, false);
    },
    /** 続けて次の一番へ（出世街道の画面には戻らない） */
    nextBout() {
        const bout = this.bout;
        Curtain.run(() => {
            if (!this.active || this.bout !== bout) return;
            game.state.active = false; game.state.tachiai = false; game.state.processingEnd = false;
            if (!this.setBout()) { this.leaveBout(); return; }
            game.startGame();
        });
    },
    /** 休場（中断の「休場」）：その一番は不戦敗 */
    onKyujo() { this.recordBout(false, '不戦敗'); this.leaveBout(); },
    leaveBout() {
        if (!this.active) return;
        const g = game;
        this.active = false;
        if (typeof SoundFX !== 'undefined') { SoundFX.stopBGM(); if (SoundFX.stopVoices) SoundFX.stopVoices(); if (SoundFX.endFinisherAudio) SoundFX.endFinisherAudio(); }
        if (g.autoAdvanceTimer) { clearInterval(g.autoAdvanceTimer); g.autoAdvanceTimer = null; }
        g.state.active = false; g.state.tachiai = false; g.state.processingEnd = false;
        g.state.aborted = true; g.state.paused = false;
        document.getElementById('pause-menu')?.classList.remove('active');
        if (g.callHideTimer) clearTimeout(g.callHideTimer);
        if (g.ui) g.ui.resetCameraZoom(true);
        const injured = !!(this.cur && this.cur.injuryPending);
        this.bout = null;
        Curtain.run(() => {
            g.ui.els.res && g.ui.els.res.classList.remove('visible');
            g.ui.els.dayOverlay && g.ui.els.dayOverlay.classList.remove('visible', 'instant');
            g.ui.els.wrapper.style.display = 'none';
            document.querySelectorAll('.screen.active').forEach(s => s.classList.remove('active'));
            this.removeTemp();
            this.view = injured ? 'injury' : 'basho';
            if (injured) this.injuryWhere = 'basho';
            this.render();
            document.getElementById('shusse-screen').classList.add('active');
            if (typeof initFastScale === 'function') initFastScale();
        });
    },

    // ---------------------------------------------------------------
    // 千秋楽の後：優勝・番付を作り直す
    // ---------------------------------------------------------------
    finishBasho() {
        const sv = this.cur, b = sv.b;
        sv.guard = false;
        if (!sv.status) sv.status = this.initialStatus();
        if (!sv.wins3) sv.wins3 = {};
        if (!sv.yusho) sv.yusho = {};
        if (!sv.kadoban) sv.kadoban = {};
        const old = sv.banzuke.map(x => ({ ...x }));
        const rankOf = k => old.find(x => x.k === k).r;
        // 優勝（各段。同じ勝ち数なら決定戦：強さ込みの抽選を勝ち抜き）
        const yusho = {};
        this.DIVS.forEach(div => {
            const ks = old.filter(x => this.divOf(x.r) === div).map(x => x.k);
            const top = Math.max(...ks.map(k => b.res[k][0]));
            let alive = ks.filter(k => b.res[k][0] === top);
            const kettei = alive.length > 1;
            while (alive.length > 1) {
                const [a, c] = [alive[0], alive[1]];
                const w = this.autoBout(a, c);
                alive = [w, ...alive.slice(2)];
            }
            yusho[div] = { k: alive[0], w: top, kettei };
            (sv.yusho[alive[0]] || (sv.yusho[alive[0]] = [])).push(sv.basho);
        });
        // 直近3場所の勝ち星
        old.forEach(x => { const a = sv.wins3[x.k] || []; a.push(b.res[x.k][0]); sv.wins3[x.k] = a.slice(-3); });
        // 大関・横綱
        const promo = {};
        old.forEach(x => {
            const k = x.k, [w, l] = b.res[k], st = sv.status[k] || '';
            const r = x.r;
            if (st === 'ozeki') {
                const won = (sv.yusho[k] || []).includes(sv.basho);
                const prevWon = (sv.yusho[k] || []).includes(sv.basho - 1);
                const two = (sv.wins3[k] || []).slice(-2).reduce((s, v) => s + v, 0);
                if (won && (prevWon || two >= 27)) { sv.status[k] = 'yokozuna'; delete sv.kadoban[k]; promo[k] = '横綱昇進'; }
                else if (w < l) {
                    if (sv.kadoban[k]) { delete sv.status[k]; delete sv.kadoban[k]; promo[k] = '大関陥落'; }
                    else { sv.kadoban[k] = true; promo[k] = 'かど番'; }
                } else delete sv.kadoban[k];
            } else if (!st && /^(関脇|小結)/.test(r)) {
                const three = (sv.wins3[k] || []).reduce((s, v) => s + v, 0);
                if ((sv.wins3[k] || []).length >= 3 && three >= 33 && w >= 10) { sv.status[k] = 'ozeki'; promo[k] = '大関昇進'; }
            }
        });
        // 並べ直す：今の位置から（勝−負）だけ上へ。横綱・大関はその前に
        const score = {};
        old.forEach((x, i) => { score[x.k] = i - (b.res[x.k][0] - b.res[x.k][1]) + i * 0.001; });
        // 陥落した大関は関脇の頭に
        Object.keys(promo).forEach(k => { if (promo[k] === '大関陥落') score[k] = -1; });
        const by = (a, c) => score[a] - score[c];
        const ks = old.map(x => x.k);
        const yoko = ks.filter(k => sv.status[k] === 'yokozuna').sort(by);
        const ozeki = ks.filter(k => sv.status[k] === 'ozeki').sort(by);
        const rest = ks.filter(k => !sv.status[k]).sort(by);
        sv.banzuke = this.layout(yoko, ozeki, rest, this.divSizes(old));
        // 自分の成績・連続負け越し・引退
        const [mw, ml] = b.res.player;
        const myOld = rankOf('player');
        const wasYoko = sv.status.player === 'yokozuna' && promo.player !== '横綱昇進';
        sv.history.push({ basho: sv.basho, rank: myOld, w: mw, l: ml, yusho: Object.values(yusho).some(y => y.k === 'player'), promo: promo.player || '' });
        const kyujo = !!b.kyujo;
        if (!kyujo) sv.makekoshiRun = mw < ml ? (sv.makekoshiRun || 0) + 1 : 0;
        let retire = '';
        if (wasYoko && mw < ml && !kyujo) retire = '横綱で負け越した';
        else if (sv.makekoshiRun >= 3) retire = '3場所続けて負け越した';
        else if (sv.basho >= this.LAST_BASHO) retire = '30歳になった';
        sv.last = { basho: sv.basho, from: myOld, to: this.myRank(sv), w: mw, l: ml, yusho, promo, retire,
            mine: b.mine.map(m => ({ ...m })) };
        // ボーナス（好きな能力に振れる経験値）
        const myYusho = Object.values(yusho).some(y => y.k === 'player');
        const bonus = (mw > ml ? 5 : 0) + (myYusho ? 5 : 0);   // 勝ち越し+5・優勝+5。育ちは稽古が中心
        sv.freeExp = (sv.freeExp || 0) + bonus;
        sv.last.bonus = bonus;
        sv.last.kyujo = kyujo;
        sv.last.items = [mw > ml, myYusho].filter(Boolean).map(() => this.addItem());   // 勝ち越し・優勝で道具を1つずつ
        // 疲れ・ケガ
        this.addFatigue(-this.BETWEEN_BASHO);
        if (sv.injury && sv.injury.kind === 'light' && sv.injury.basho <= sv.basho) sv.injury = null;
        // 強行出場：休場と同じ場所数を終えると治る
        if (!kyujo && sv.injury && sv.injury.forced && --sv.injury.left <= 0) sv.injury = null;
        if (kyujo && (sv.kyujoLeft || 0) > 0) {
            sv.kyujoLeft--;
            if (sv.kyujoLeft <= 0) { sv.injury = null; sv.fatigue = 0; }
        }
        if (retire) sv.retired = retire;
        else { sv.basho++; sv.turn = 0; }
        sv.b = null;
        sv.phase = retire ? 'retired' : 'happyo';
        this.saveCur();
    },
    initialStatus() {
        const st = {};
        this.cur.banzuke.forEach(x => {
            if (x.r.startsWith('横綱')) st[x.k] = 'yokozuna';
            else if (x.r.startsWith('大関')) st[x.k] = 'ozeki';
        });
        return st;
    },
    /** 段の人数（始めの番付の数のまま） */
    divSizes(list) {
        return this.DIVS.map(d => list.filter(x => this.divOf(x.r) === d).length);
    },
    /** 並び（横綱・大関・その他）から地位の名前を付ける */
    layout(yoko, ozeki, rest, sizes) {
        const out = [];
        const side = i => (i % 2 ? '西' : '東');
        const named = (list, title) => list.forEach((k, i) => {
            const n = Math.floor(i / 2) + 1;
            out.push({ k, r: n === 1 ? `${title}${side(i)}` : `${title}${n}枚目${side(i)}` });
        });
        named(yoko, '横綱');
        named(ozeki, '大関');
        const r = rest.slice();
        named(r.splice(0, 2), '関脇');
        named(r.splice(0, 2), '小結');
        const makuLeft = Math.max(0, sizes[0] - out.length);
        const numbered = (list, title) => list.forEach((k, i) => out.push({ k, r: `${title}${Math.floor(i / 2) + 1}枚目${side(i)}` }));
        numbered(r.splice(0, makuLeft), '前頭');
        numbered(r.splice(0, sizes[1]), '十両');
        numbered(r, '幕下');
        return out;
    },

    // ---------------------------------------------------------------
    // 画面：本場所（見た目は shusse_scene.js の html_basho）
    // ---------------------------------------------------------------
    DAY_NAMES: ['初日', '二日目', '三日目', '四日目', '五日目', '六日目', '七日目', '中日', '九日目', '十日目', '十一日目', '十二日目', '十三日目', '十四日目', '千秋楽'],
    /** 自分が横綱の時は、初日の前に出るか休むかを選ぶ */
    waitYoko(sv) { return sv.b.day === 0 && !sv.b.go && !this.autoRun && (sv.status || this.initialStatus()).player === 'yokozuna'; },
    /** 日を進めた後：重いケガなら選ぶ画面へ */
    afterDays() {
        if (this.cur.injuryPending) { this.injuryWhere = 'basho'; this.go('injury'); } else this.render();
    },
    wire_basho(body) {
        const q = s => body.querySelector(s);
        const sv = this.cur;
        if (q('.ss-auto')) q('.ss-auto').onclick = () => { sv.b.go = true; this.runAuto(); };
        // 前半は、開いたら勝手に流す（幕が閉じている間は待つ）
        else if (!this.autoRun && sv.b.day < this.AUTO_DAYS && !sv.b.kyujo && !sv.injuryPending) setTimeout(() => { if (!this.autoRun && this.cur === sv && sv.b && this.view === 'basho') this.runAuto(); }, 500);
        if (q('.ss-kyujo-go')) q('.ss-kyujo-go').onclick = () => { this.kyujoRest(); this.render(); };
        if (q('.ss-yoko-kyujo')) q('.ss-yoko-kyujo').onclick = () => { this.kyujoRest(); this.render(); };
        if (q('.ss-fight')) q('.ss-fight').onclick = () => this.enterBout();
        if (q('.ss-finish')) q('.ss-finish').onclick = () => { this.finishBasho(); this.go(this.cur.retired ? 'retired' : 'happyo'); };
    },

    // ---------------------------------------------------------------
    // 画面：番付発表（見た目は shusse_scene.js の html_happyo）・引退
    // ---------------------------------------------------------------
    lastHtml(sv) {
        const L = sv.last;
        if (!L || !L.yusho) return '<div></div>';
        const ys = this.DIVS.map(d => {
            const y = L.yusho[d];
            return `<div class="ss-y${y.k === 'player' ? ' me' : ''}"><span>${d}</span><b>${this.esc(this.nameOf(y.k))}</b><small>${y.w}勝${y.kettei ? '（決定戦）' : ''}</small></div>`;
        }).join('');
        const news = Object.entries(L.promo).filter(([k, v]) => v !== 'かど番' || k === 'player')
            .map(([k, v]) => `<div class="ss-news">${this.esc(this.nameOf(k))}　${v}</div>`).join('');
        return `<div class="ss-yusho"><div class="ss-yusho-head">第${L.basho}場所の優勝</div>${ys}${news}</div>`;
    },
    wire_happyo(body) {
        body.querySelector('.ss-next-year').onclick = () => { this.cur.phase = 'banzuke'; this.saveCur(); this.go('banzuke'); };
    },
    /** 番付の高さ（小さいほど上）。地位の名前から */
    rankValue(r) {
        const order = ['横綱', '大関', '関脇', '小結', '前頭', '十両', '幕下'];
        const i = order.findIndex(t => String(r).startsWith(t));
        const m = String(r).match(/(\d+)枚目(東|西)$/);
        const n = m ? (+m[1] - 1) * 2 + (m[2] === '西' ? 1 : 0) : (String(r).endsWith('西') ? 1 : 0);
        return (i < 0 ? 9 : i) * 100 + n;
    }
});
