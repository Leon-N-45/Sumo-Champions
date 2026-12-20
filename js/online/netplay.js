/**
 * netplay.js
 * オンライン対戦（ロールバック方式）のゲーム側の土台。
 *
 * 【ロールバックとは】
 * 相手の入力が届くのを待たずに「相手は直前と同じボタンを押し続けている」と予想して先へ進め、
 * 実際の入力が届いて予想と違っていたら、その刻みまで巻き戻して計算し直す。
 * こうすると、通信に時間がかかっても自分の操作はすぐ画面に出る（ラグを感じにくい）。
 *
 * 【この部品がやること】
 *   - 取組の状態を丸ごと保存・復元する（snapshot / restore）
 *   - 計算し直しの間は、音・演出を出さない。計算し直しで初めて起きたこと（予想が外れて
 *     実際は技が出ていた等）は、計算し直しが終わってから1回だけ見せる（defer / flush）
 *   - 勝負ありは、両者の入力が確定した刻みでだけ決める（canDecide）
 *
 * 通信（相手とのやり取り）は別の部品で行い、ここには入力だけを渡す。
 * オフライン（online = false）の時は何もしない。
 */
const NetSim = {
    online: false,      // オンライン対戦中か
    frame: 0,           // いま計算している刻みの番号
    resim: false,       // 巻き戻して計算し直している最中か
    replaying: false,   // 後回しにした演出を見せている最中か
    decideOk: true,     // この刻みで勝負ありを決めてよいか（両者の入力が確定しているか）

    // 一度だけ見せる演出の記録： 刻みの番号 → その刻みで見せた演出の目印
    emitted: new Map(),
    // 計算し直しで初めて起きた演出（終わってから見せる）
    pending: [],

    // 計算し直しの間は止めるだけの、毎刻み呼ばれる表示・音（後で見せ直す必要がない）
    CONTINUOUS: {
        ui: ['draw'],
        sound: ['updateCharge', 'updateInashi']
    },
    // 一度きりの表示・音（計算し直しで初めて起きた時は、後で1回見せる）
    ONE_SHOT: {
        ui: ['showDamage', 'msg', 'fx', 'setGyojiImage', 'startGyojiCalls', 'startGyojiConfusion'],
        sound: ['playHit', 'playVoice', 'playShout', 'playTone', 'playThud', 'playGrip', 'playReveal']
    },

    _installed: false,

    // ---------------------------------------------------------------
    // 表示・音の関数に「計算し直し中は止める」仕掛けを付ける（最初の1回だけ）
    // ---------------------------------------------------------------
    install(game) {
        if (this._installed) return;
        this._installed = true;
        const wrap = (obj, names, group, oneShot) => {
            names.forEach(name => {
                const orig = obj[name];
                if (typeof orig !== 'function') return;
                obj[name] = function (...args) {
                    if (NetSim.online && !NetSim.replaying) {
                        if (oneShot) {
                            if (NetSim.defer(obj, name, args, orig)) {
                                return name === 'playVoice' ? Promise.resolve() : undefined;
                            }
                        } else if (NetSim.resim) {
                            return undefined;
                        }
                    }
                    return orig.apply(obj, args);
                };
            });
        };
        wrap(game.ui, this.CONTINUOUS.ui, 'ui', false);
        wrap(game.ui, this.ONE_SHOT.ui, 'ui', true);
        if (typeof SoundFX !== 'undefined') {
            wrap(SoundFX, this.CONTINUOUS.sound, 'sound', false);
            wrap(SoundFX, this.ONE_SHOT.sound, 'sound', true);
        }
    },

    /**
     * 一度きりの演出を出してよいか決める。出さずに済ませた（後回し・二重）なら true を返す。
     *   普通の計算中   : 目印を記録して、そのまま出す（false）
     *   計算し直し中   : 同じ刻みですでに出していれば出さない。初めてなら後回しにする（true）
     */
    defer(target, name, args, orig) {
        if (!this.online || this.replaying) return false;
        const key = this.effectKey(name, args);
        let set = this.emitted.get(this.frame);
        if (!set) { set = new Set(); this.emitted.set(this.frame, set); }
        if (!this.resim) { set.add(key); return false; }
        if (set.has(key)) return true;
        set.add(key);
        this.pending.push({ target, name, args: Array.from(args), orig });
        return true;
    },

    /** 演出の目印：関数の名前＋引数（力士は p1/p2、数値は丸める） */
    effectKey(name, args) {
        const parts = Array.from(args).map(a => {
            if (a && typeof a === 'object' && a.id) return a.id;
            if (typeof a === 'number') return Math.round(a);
            if (typeof a === 'string' || typeof a === 'boolean') return a;
            return '';
        });
        return name + '|' + parts.join(',');
    },

    /** 計算し直しで初めて起きた演出を、まとめて1回ずつ見せる */
    flush() {
        const list = this.pending;
        this.pending = [];
        this.replaying = true;
        try {
            list.forEach(e => {
                const fn = e.orig || e.target[e.name];
                try { fn.apply(e.target, e.args); } catch (err) { console.warn('演出の再生に失敗', e.name, err); }
            });
        } finally { this.replaying = false; }
    },

    /** 古い刻みの演出の記録を捨てる（もう巻き戻さない刻み） */
    forgetBefore(frame) {
        for (const f of this.emitted.keys()) if (f < frame) this.emitted.delete(f);
    },

    canDecide() { return !this.online || this.decideOk; },

    /**
     * 勝負ありを決めてよいか。予想の入力で計算している刻みなら止めて、その刻みを覚えておく。
     * 後でその刻みの入力が確定した時、予想が当たっていても必ずそこから計算し直して勝負ありを決める
     * （計算し直さないと、勝負ありがどこにも記録されないまま進んでしまうため）。
     */
    allowDecision() {
        if (this.canDecide()) {
            // 勝負ありを決めた刻みを覚える（両者の入力が確定した刻みなので、両者とも同じ刻みになる）
            if (this.online && this.decidedAt === null) this.decidedAt = this.frame;
            return true;
        }
        if (this.blockedFrame === null || this.frame < this.blockedFrame) this.blockedFrame = this.frame;
        return false;
    },
    blockedFrame: null,   // 勝負ありを止めた一番早い刻み（無ければ null）
    // 勝負ありを決めた刻み（無ければ null）。勝負ありの後は、倒れる動き・勝った方が座るなど見た目だけで、
    // 画面の時計で進む所もあるので、両者の計算は比べない・ずれも直さない
    // （直すと、勝負ありより前の状態に戻ってしまい、勝負ありがやり直されずに片方だけ取組が続いてしまう）
    decidedAt: null,

    // ---------------------------------------------------------------
    // 取組の状態の保存と復元
    // ---------------------------------------------------------------
    // 力士の中で、保存しない項目（見た目だけ・操作の割り当て・試合中に変わらない物）
    //   sonkyo：勝った方が座る（勝負ありの後、画面の時計で決まる）・flightAnim：飛ばされる動き（画面の部品）。どちらも見た目だけ
    //   faceBg：いつもの顔の絵。写すと、巻き戻しで前の取組の力士の顔が戻り、片方の画面だけ違う顔になる（団体戦）
    SKIP_KEYS: new Set(['id', 'controls', 'poseTimer', 'flightKind', 'flightLandAt', 'fallDir', 'animClass', 'sonkyo', 'flightAnim', 'faceBg']),

    /** 力士の「数値・文字・真偽」の項目だけを写し取る（画面の部品や能力表は写さない） */
    snapPlayer(p) {
        const o = {};
        // 項目の並びは名前順にそろえる（力士を入れ替えた団体戦などで、項目の増えた順が端末ごとに違うと、
        // 中身が同じでも要約 checksum が食い違い「ずれた」と見なされるため）
        for (const k of Object.keys(p).sort()) {
            if (this.SKIP_KEYS.has(k) || k[0] === '_') continue;
            const v = p[k];
            if (v === null || v === undefined || (typeof v !== 'object' && typeof v !== 'function')) o[k] = v;
        }
        return o;
    },

    restorePlayer(p, o) {
        // 保存した後に新しく増えた項目は「無かった」状態に戻す
        for (const k of Object.keys(p)) {
            if (this.SKIP_KEYS.has(k) || k[0] === '_') continue;
            const v = p[k];
            const prim = v === null || v === undefined || (typeof v !== 'object' && typeof v !== 'function');
            if (prim && !(k in o)) p[k] = undefined;
        }
        Object.assign(p, o);
    },

    snapshot(game) {
        const g = game.grapple;
        return {
            p1: this.snapPlayer(game.p1),
            p2: this.snapPlayer(game.p2),
            grapple: { active: !!g.active, master: g.master ? g.master.id : null, slave: g.slave ? g.slave.id : null, mutual: !!g.mutual },
            state: { active: game.state.active, tachiai: game.state.tachiai },
            lastHit: game.lastHit || null,
            // ステージの仕掛け（座布団の位置・シーソーの傾きなど。数値と配列だけ）
            stage: game.stageFx ? JSON.parse(JSON.stringify(game.stageFx)) : null,
            frameKeys: [...game.frameKeys],
            prevFrameKeys: [...game.prevFrameKeys]
        };
    },

    restore(game, s) {
        this.restorePlayer(game.p1, s.p1);
        this.restorePlayer(game.p2, s.p2);
        const byId = id => id === 'p1' ? game.p1 : id === 'p2' ? game.p2 : null;
        game.grapple.active = s.grapple.active;
        game.grapple.master = byId(s.grapple.master);
        game.grapple.slave = byId(s.grapple.slave);
        game.grapple.mutual = !!s.grapple.mutual;
        game.state.active = s.state.active;
        game.state.tachiai = s.state.tachiai;
        if ('lastHit' in s) game.lastHit = s.lastHit;
        if ('stage' in s) game.stageFx = s.stage ? JSON.parse(JSON.stringify(s.stage)) : null;
        game.frameKeys = new Set(s.frameKeys);
        game.prevFrameKeys = new Set(s.prevFrameKeys);
    },

    /** 状態の要約（両者の計算がずれていないかを確かめるのに使う） */
    checksum(game) {
        const json = JSON.stringify(this.snapshot(game));
        let h = 2166136261;
        for (let i = 0; i < json.length; i++) { h ^= json.charCodeAt(i); h = Math.imul(h, 16777619); }
        return (h >>> 0).toString(16);
    },

    // ---------------------------------------------------------------
    // オンライン対戦の刻みの進め方（ロールバック）
    // ---------------------------------------------------------------
    INPUT_DELAY: 2,       // 自分の入力を何刻み遅らせて使うか（相手に届く時間を稼ぎ、巻き戻しを減らす）
                          // 取組ごとに、部屋を作った側が通信の速さから決めて相手に知らせる（両者で必ず同じ値）
    isHost: false,        // 部屋を作った側か（入力の遅らせ方・ずれの直しを決める側）
    delayChooser: null,   // 部屋を作った側が、取組の始めに入力の遅らせ方を決める関数（Online が渡す）
    MAX_RESYNC: 5,        // 1番の取組でずれを直してよい回数
    SMOOTH_MAX: 140,      // 巻き戻しの位置のずれを、なめらかに寄せる上限（これより大きい時はそのまま切り替える）
    SMOOTH_DECAY: 0.65,   // 寄せる速さ（1フレームごとに残すずれの割合。小さいほど早く寄る）

    /** 画面に出す時の位置のずれ（見た目だけ。計算には使わない） */
    drawOffset(id) {
        return (this.online && this.started && this.visOff) ? (this.visOff[id] || 0) : 0;
    },

    /** 計測した値を返して、次の区切りのために数え直す */
    takeStats() {
        const s = this.stats || { rollbacks: 0, rolledFrames: 0, maxDepth: 0, stalls: 0 };
        this.stats = { rollbacks: 0, rolledFrames: 0, maxDepth: 0, stalls: 0 };
        return s;
    },
    MAX_PREDICT: 8,       // 相手の入力を予想で進めてよい最大の刻み数。これを超えたら届くまで待つ
    SNAP_KEEP: 20,        // 保存しておく状態の数（巻き戻せる範囲）
    CHECK_EVERY: 60,      // 何刻みごとに状態の要約を送り合ってずれを確かめるか

    side: 'p1',           // 自分が操作する側
    link: null,           // 相手とのやり取り（Online が渡す。send(msg) を持つ）
    bout: 0,              // 何番目の取組か（取組をまたいだ古い通信を捨てるため）

    /** 取組ごとの入れ物を空にする */
    resetBout() {
        this.frame = 0;
        this.started = false;
        this.readySent = false;
        this.remoteReady = false;
        this.local = [];            // 自分の入力（ボタンの4ビット）。添字は刻み
        this.remote = [];           // 相手の確定した入力
        this.usedRemote = [];       // その刻みの計算に使った相手の入力（予想を含む）
        this.remoteConfirmed = -1;  // 相手の入力が切れ目なく届いている最後の刻み
        this.remoteFrameSeen = -1;  // 相手が送ってきた一番先の刻み（どれだけ先行しているかの目安）
        this.remoteAcked = -1;      // 相手が受け取ったと言ってきた自分の入力の最後の刻み
        this.snaps = new Map();
        this.emitted.clear();
        this.pending = [];
        this.blockedFrame = null;
        this.decidedAt = null;
        this.checks = new Map();    // 刻み → 自分の状態の要約
        this.desync = false;
        this.resyncCount = 0;
        // ① 通信の状態（画面の隅に出す）：巻き戻しの回数・深さ、相手待ち
        this.stats = { rollbacks: 0, rolledFrames: 0, maxDepth: 0, stalls: 0 };
        // ④ 巻き戻しで力士の位置が急に変わった時、見た目だけ数フレームかけて寄せるためのずれ
        this.visOff = { p1: 0, p2: 0 };
        this.epoch = 0;            // ずれを直した回数（要約の比べ合わせに使う）
        this.pendingResync = null; // 相手から届いた「正しい状態」（まだその刻みまで進んでいない時に取っておく）
        this.stallCount = 0;
        this.remoteAdv = null;      // 相手から見た「こちらの入力の遅れ」
        this.lastRemoteAt = performance.now();   // 相手の入力が最後に届いた時刻（通信が止まったかの判定用）
        // 観戦：部屋を作った側が、観戦する人へ送り終えた確定入力の最後の刻み・次に状態を送る刻み
        this.specSent = -1;
        this.specSnapNext = 0;
        // 観戦する側：届いた入力が足りずに待っている（ある程度たまるまで再開しない）
        this.specHold = true;
        this.specHoldSince = performance.now();
    },

    /** 自分から見た「相手の入力がどれだけ遅れて見えるか」（刻み） */
    myAdv() {
        return this.remoteFrameSeen >= 0 ? this.frame - this.remoteFrameSeen : 0;
    },

    /** オンライン対戦を始める（Online から呼ぶ） */
    begin(game, side, link) {
        this.install(game);
        this.game = game;
        this.online = true;
        if (game.setOnlineWatchdog) game.setOnlineWatchdog(true);
        this.side = side;
        this.link = link;
        this.bout = 0;
        this.resetBout();
    },

    end() {
        this.online = false;
        this.link = null;
        this.spectate = false;
        this.specFeed = null;
        this.onBout = null;
        this.specBufs = new Map();
        if (this.game && this.game.setOnlineWatchdog) this.game.setOnlineWatchdog(false);
    },

    // ---------------------------------------------------------------
    // 観戦
    //   部屋を作った側（host）は、両者の入力が確定した刻みの分を、まとめて観戦する人へ送る（specFeed）。
    //   ときどき確定した刻みの状態（snapshot）も送り、観戦する側の計算がずれていたら合わせてもらう。
    //   観戦する側は、届いた確定入力だけで計算する（予想・巻き戻しはしない）。
    //   少し（SPEC_CUSHION 刻み）ためてから映すので、相手より少し遅れて見える。
    // ---------------------------------------------------------------
    spectate: false,      // 観戦している（自分では操作しない）
    specFeed: null,       // 部屋を作った側：観戦する人へ送る関数（Online が渡す。観戦する人がいない時は null）
    specBufs: new Map(),  // 観戦する側：取組の番号 → { a: 1Pの入力, b: 2Pの入力, known: 切れ目なく届いた最後の刻み, snaps }
    SPEC_BATCH: 6,        // 何刻み分ずつまとめて送るか（1秒に10回ほど）
    SPEC_SNAP_EVERY: 120, // 何刻みごとに状態を送るか（2秒ごと）
    SPEC_CUSHION: 9,      // 観戦する側：これだけたまってから映し始める（通信のばらつきでカクつかないように）

    /** 部屋を作った側：確定した入力（と、ときどき状態）を観戦する人へ送る */
    feedSpectators() {
        if (!this.specFeed || !this.started) return;
        const upto = Math.min(this.remoteConfirmed, this.local.length - 1);
        if (upto > this.specSent && (upto - this.specSent >= this.SPEC_BATCH || this.frame % this.SPEC_BATCH === 0)) {
            const from = this.specSent + 1;
            const mine = this.local.slice(from, upto + 1).map(b => b || 0);
            const theirs = this.remote.slice(from, upto + 1).map(b => b || 0);
            const p1 = this.side === 'p1' ? mine : theirs, p2 = this.side === 'p1' ? theirs : mine;
            this.specFeed({ t: 'sin', bout: this.bout, from, p1, p2 });
            this.specSent = upto;
        }
        // 確定した刻みの状態（その刻みの計算前の状態）。両者の入力が確定した所までの計算結果なので、正しい
        const sf = Math.min(this.remoteConfirmed + 1, this.frame);
        if (sf >= this.specSnapNext && this.snaps.has(sf)) {
            this.specFeed({ t: 'ssnap', bout: this.bout, f: sf, snap: this.snaps.get(sf) });
            this.specSnapNext = sf + this.SPEC_SNAP_EVERY;
        }
    },

    /** 観戦する側：取組ごとの入れ物 */
    specBuf(bout) {
        let b = this.specBufs.get(bout);
        if (!b) { b = { p1: [], p2: [], known: -1, snaps: new Map() }; this.specBufs.set(bout, b); }
        return b;
    },

    /** 観戦する側：部屋を作った側から届いた入力・状態をためる */
    specReceive(msg) {
        if (typeof msg.bout !== 'number' || msg.bout < this.bout) return;   // もう終わった取組の分
        const b = this.specBuf(msg.bout);
        if (msg.t === 'sin') {
            msg.p1.forEach((v, i) => { b.p1[msg.from + i] = v; });
            msg.p2.forEach((v, i) => { b.p2[msg.from + i] = v; });
            while (b.p1[b.known + 1] !== undefined && b.p2[b.known + 1] !== undefined) b.known++;
        } else if (msg.t === 'ssnap' || msg.t === 'resync') {
            b.snaps.set(msg.f, msg.snap);
        }
    },

    /** 観戦する側の1刻み分（ゲームのループから呼ばれる）。届いた確定入力のぶんだけ進める */
    tickSpectator(game) {
        if (!this.started) {
            if (!game.state.tachiai) return;
            this.started = true;
            this.specHold = true;
            this.specHoldSince = performance.now();
        }
        const b = this.specBuf(this.bout);
        const ahead = b.known - this.frame + 1;   // 映せる刻みの数
        if (this.specHold) {
            // ある程度たまるまで待つ（たまらなくても少し待ったら、ある分で始める）
            if (ahead < this.SPEC_CUSHION && !(ahead > 0 && performance.now() - this.specHoldSince > 600)) return;
            this.specHold = false;
        }
        if (ahead <= 0) { this.specHold = true; this.specHoldSince = performance.now(); return; }
        // 遅れがたまっていたら、少し速めに進めて追いつく
        const steps = ahead > 90 ? 3 : ahead > 30 ? 2 : 1;
        for (let i = 0; i < steps; i++) {
            const f = this.frame;
            const snap = b.snaps.get(f);
            if (snap) {
                b.snaps.delete(f);
                // 計算がずれていたら、部屋を作った側の状態に合わせる
                if (this.hashSnap(this.snapshot(game)) !== this.hashSnap(snap)) {
                    this.restore(game, snap);
                    console.warn(`観戦：刻み${f}で計算がずれていたので、部屋を作った側の状態に合わせました`);
                }
            }
            const codes = this.toCodes(game, 'p1', b.p1[f]).concat(this.toCodes(game, 'p2', b.p2[f]));
            this.stepWith(game, codes, { resim: false, decide: true });
            this.forgetBefore(this.frame - this.SNAP_KEEP);
        }
        // 通り過ぎた刻みの状態は捨てる
        for (const k of b.snaps.keys()) if (k < this.frame) b.snaps.delete(k);
    },

    // ボタンの5ビット： 上=1 下=2 左=4 右=8 組む=16
    BTN: { u: 1, d: 2, l: 4, r: 8, g: 16 },

    /** 自分のキーボード・コントローラの入力をボタンの4ビットにする（1P用・2P用どちらのキーでも操作できる） */
    readLocalButtons(game) {
        // 友人戦で自分の側を CPU にしている時は、CPU が考えた操作を自分の入力として送る
        const me = game[this.side];
        if (me && me.isCPU) {
            game.tapped.clear();
            if (!game.state.active) return 0;
            const ai = this.side === 'p1' ? game.aiP1 : game.aiP2;
            let keys = null;
            // CPU が考える時に能力を見ると、キモチ・ギャクテンの印（spiritActive・reversalActive）が書き換わる。
            // 考えるのはこの端末だけなので、計算の外で状態を変えないよう元に戻す（相手の端末とずれないように）
            const ps = [game.p1, game.p2], keep = ps.map(p => [p.spiritActive, p.reversalActive]);
            try { keys = ai.think(me, game[this.otherSide()], game.grapple); } catch (e) { keys = null; }
            finally { ps.forEach((p, i) => { p.spiritActive = keep[i][0]; p.reversalActive = keep[i][1]; }); }
            let cb = 0;
            if (keys) for (const [name, bit] of Object.entries(this.BTN)) if (keys.has(me.controls[name])) cb |= bit;
            return cb;
        }
        // スマホの指のボタンを、この刻みのキーにする（js/ui/touch.js）
        if (typeof TouchPad !== 'undefined') TouchPad.beforeSample(game);
        const keys = game.keys, tapped = game.tapped;
        const sets = [settings.current.controls.p1, settings.current.controls.p2];
        let b = 0;
        for (const [name, bit] of Object.entries(this.BTN)) {
            if (sets.some(c => keys.has(c[name]) || tapped.has(c[name]))) b |= bit;
        }
        tapped.clear();
        return b;
    },

    /** ボタンの4ビットを、その側の力士の操作キーの一覧にする（ゲームの計算はキーで判定しているため） */
    toCodes(game, side, b) {
        const c = game[side].controls;
        const out = [];
        for (const [name, bit] of Object.entries(this.BTN)) if (b & bit) out.push(c[name]);
        return out;
    },

    otherSide() { return this.side === 'p1' ? 'p2' : 'p1'; },

    /** 二人の端末で同じ値になる乱数（0〜1）。刻みの番号と取組の番号から作る */
    detRandom(salt = 0) {
        let h = (Math.imul(this.frame + 1, 2654435761) ^ Math.imul(this.bout + 1, 40503) ^ Math.imul(salt + 1, 2246822519)) >>> 0;
        h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0;
        h ^= h >>> 13; h = Math.imul(h, 3266489917) >>> 0;
        h ^= h >>> 16;
        return (h >>> 0) / 4294967296;
    },

    /** 相手からの通信を受け取る（Online が呼ぶ） */
    receive(msg) {
        if (this.online && this.spectate) { this.specReceive(msg); return; }
        if (!this.online || msg.bout !== this.bout) return;
        // 入力の遅らせ方は、部屋を作った側の値に合わせる（取組が始まる前だけ）
        if (!this.isHost && !this.started && typeof msg.d === 'number') this.INPUT_DELAY = msg.d;
        if (msg.t === 'ready') { this.remoteReady = true; return; }
        if (msg.t === 'resync') { this.applyResync(msg); return; }
        if (msg.t === 'in') {
            this.remoteReady = true;   // 入力が届くのは、相手が仕切りに入って始めている証拠
            this.lastRemoteAt = performance.now();
            // msg.from から順に、相手の入力が並んでいる
            msg.inputs.forEach((b, i) => {
                const f = msg.from + i;
                if (this.remote[f] === undefined) this.remote[f] = b;
            });
            this.remoteFrameSeen = Math.max(this.remoteFrameSeen, msg.from + msg.inputs.length - 1);
            if (typeof msg.ack === 'number') this.remoteAcked = Math.max(this.remoteAcked, msg.ack);
            if (typeof msg.adv === 'number') this.remoteAdv = msg.adv;
            while (this.remote[this.remoteConfirmed + 1] !== undefined) this.remoteConfirmed++;
            return;
        }
        if (msg.t === 'sum') {
            // ずれを直す前に計算した要約は比べない（直した回数＝epoch が同じものだけ比べる）
            if ((msg.e || 0) !== this.epoch) return;
            // 勝負ありの後の刻みは比べない（見た目だけで、画面の時計で進む所もあるため）
            if (this.decidedAt !== null && msg.f >= this.decidedAt) return;
            const mine = this.checks.get(msg.f);
            if (mine && mine !== msg.sum && !this.desync) {
                this.desync = true;
                console.warn(`オンライン対戦：刻み${msg.f}で両者の計算がずれました`, mine, msg.sum);
                if (typeof NetLog !== 'undefined') NetLog.report('desync', { f: msg.f, bout: this.bout });
                if (this.onDesync) this.onDesync(msg.f);
                // 部屋を作った側の状態を正しいものとして、相手に送って合わせてもらう
                if (this.isHost) this.sendResync();
            }
        }
    },

    send(msg) { if (this.link) this.link.send({ ...msg, bout: this.bout }); },

    /** 1刻み分（1/60秒）の処理。ゲームのループから呼ばれる */
    tick(game) {
        if (this.spectate) { this.tickSpectator(game); return; }
        // --- 立ち合いの待ち合わせ：両者が仕切りに入ったら、同時に刻み0から始める ---
        if (!this.started) {
            if (!game.state.tachiai) return;
            if (!this.readySent) {
                // 部屋を作った側は、この取組の入力の遅らせ方を通信の速さから決めて知らせる
                if (this.isHost && this.delayChooser) this.INPUT_DELAY = this.delayChooser();
                this.readySent = true;
                this.send(this.withDelay({ t: 'ready' }));
            }
            // 相手からの ready が先に届いていても、自分が仕切りに入るまでは始めない
            if (!this.remoteReady) { this.send(this.withDelay({ t: 'ready' })); return; }
            this.started = true;
            // 最初の INPUT_DELAY 刻みは、どちらも「何も押していない」ことにする
            for (let f = 0; f < this.INPUT_DELAY; f++) { this.local[f] = 0; this.remote[f] = 0; }
            this.remoteConfirmed = this.INPUT_DELAY - 1;
            while (this.remote[this.remoteConfirmed + 1] !== undefined) this.remoteConfirmed++;
        }

        // --- 1. 自分の入力を INPUT_DELAY 刻み先の分として記録し、まだ届いていない分をまとめて送る ---
        const target = this.frame + this.INPUT_DELAY;
        if (this.local[target] === undefined) this.local[target] = this.readLocalButtons(game);
        const from = Math.max(this.INPUT_DELAY, this.remoteAcked + 1, target - 30);
        this.send(this.withDelay({ t: 'in', from, inputs: this.local.slice(from, target + 1), ack: this.remoteConfirmed, adv: this.myAdv() }));

        // --- 2. 届いた相手の入力が予想と違えば、その刻みまで巻き戻して計算し直す ---
        let rollFrom = null;
        for (let f = Math.max(0, this.frame - this.SNAP_KEEP); f < this.frame; f++) {
            if (this.remote[f] !== undefined && this.usedRemote[f] !== this.remote[f]) { rollFrom = f; break; }
        }
        // 予想で計算した刻みで勝負ありを止めていて、その刻みの入力が確定したら、必ずそこから計算し直す
        if (this.blockedFrame !== null && this.blockedFrame <= this.remoteConfirmed) {
            if (rollFrom === null || this.blockedFrame < rollFrom) rollFrom = this.blockedFrame;
        }
        if (rollFrom !== null && this.snaps.has(rollFrom)) {
            this.blockedFrame = null;
            const shownX = { p1: game.p1.x, p2: game.p2.x };   // 巻き戻す前に画面に出ていた位置
            this.restore(game, this.snaps.get(rollFrom));
            const now = this.frame;
            for (let f = rollFrom; f < now; f++) this.simulate(game, f, true);
            this.flush();
            // 計測
            const depth = now - rollFrom;
            this.stats.rollbacks++;
            this.stats.rolledFrames += depth;
            this.stats.maxDepth = Math.max(this.stats.maxDepth, depth);
            // 見た目のなめらかさ：小さなずれは、パッと飛ばさず少しずつ正しい位置へ寄せる（大きく変わった時はそのまま）
            for (const id of ['p1', 'p2']) {
                const d = shownX[id] - game[id].x + (this.visOff[id] || 0);
                this.visOff[id] = Math.abs(d) < this.SMOOTH_MAX ? d : 0;
            }
        }
        // 観戦する人がいれば、確定した入力を送る（巻き戻しの後なので、送る状態は確定した入力で計算し直したもの）
        if (this.specFeed) this.feedSpectators();
        // 寄せる分は毎フレーム減らしていく
        for (const id of ['p1', 'p2']) {
            const v = (this.visOff[id] || 0) * this.SMOOTH_DECAY;
            this.visOff[id] = Math.abs(v) < 0.3 ? 0 : v;
        }

        // --- 3. 相手の入力が届かず予想しすぎている時は、この刻みは進めずに待つ ---
        //        しばらく届かなければ「相手を待っています」を出し、もっと続けば接続が切れたとみなす
        if (this.frame - this.remoteConfirmed > this.MAX_PREDICT) {
            this.stallCount++;
            this.stats.stalls++;
            if (this.onStall) this.onStall(performance.now() - this.lastRemoteAt);
            return;
        }
        if (this.onStall) this.onStall(0);
        // 自分だけ先に進みすぎている時は、時々1刻み休んで相手と歩調を合わせる。
        // 「相手の入力がどれだけ遅れて見えるか」は通信の時間も含むので、相手側から見た遅れと比べる
        // （通信の時間は両方に同じだけ含まれるので、差を取ると本当の先行分だけが残る）
        if (this.remoteFrameSeen >= 0 && this.remoteAdv !== null
            && (this.myAdv() - this.remoteAdv) > 2 && this.frame % 3 === 0) {
            this.stallCount++;
            return;
        }

        // --- 4. この刻みを計算する ---
        // 相手から届いた「正しい状態」がちょうどこの刻みのものなら、差し替えてから計算する
        if (this.pendingResync && this.decidedAt !== null) this.pendingResync = null;   // 勝負ありの後は合わせない
        if (this.pendingResync && this.pendingResync.f === this.frame) {
            this.restore(game, this.pendingResync.snap);
            this.pendingResync = null;
        }
        this.simulate(game, this.frame, false);
        this.forgetBefore(this.frame - this.SNAP_KEEP);
        for (const f of this.snaps.keys()) if (f < this.frame - this.SNAP_KEEP) this.snaps.delete(f);

        // --- 5. 確定した刻みの状態の要約を、ときどき送り合ってずれを確かめる ---
        const cf = this.remoteConfirmed - (this.remoteConfirmed % this.CHECK_EVERY);
        if (cf > 0 && cf < this.frame && !this.checks.has(cf) && this.snaps.has(cf + 1) && (this.decidedAt === null || cf < this.decidedAt)) {
            // cf+1 の計算前の状態 ＝ cf を計算し終えた状態
            const sum = this.hashSnap(this.snaps.get(cf + 1));
            this.checks.set(cf, sum);
            this.send({ t: 'sum', f: cf, sum, e: this.epoch });
        }
    },

    /** 刻み f を計算する（resim なら巻き戻しの計算し直し） */
    simulate(game, f, resim) {
        this.frame = f;
        this.snaps.set(f, this.snapshot(game));
        const known = this.remote[f] !== undefined;
        // 相手の入力が届いていなければ、最後に届いた入力のまま押し続けていると予想する
        const remoteB = known ? this.remote[f] : (this.remote[this.remoteConfirmed] ?? 0);
        this.usedRemote[f] = remoteB;
        const localB = this.local[f] ?? 0;
        // 両者の端末で同じ順に処理されるよう、必ず 1P → 2P の順に並べる
        // （同じ刻みに2人がいなしを押した時など、処理の順で結果が変わることがあるため）
        const bySide = { [this.side]: localB, [this.otherSide()]: remoteB };
        const codes = this.toCodes(game, 'p1', bySide.p1).concat(this.toCodes(game, 'p2', bySide.p2));
        this.stepWith(game, codes, { resim, decide: known });
    },

    /** 部屋を作った側だけ、送る通信に入力の遅らせ方を書き添える */
    withDelay(msg) {
        if (this.isHost) msg.d = this.INPUT_DELAY;
        return msg;
    },

    /**
     * ずれの直し（部屋を作った側）：両者の入力が確定している一番新しい刻みの状態を送る。
     * その刻みより前は、両者とも同じ入力で計算しているので、この状態に合わせれば以後は一致する
     */
    sendResync() {
        if (this.resyncCount >= this.MAX_RESYNC) return;
        if (this.decidedAt !== null) return;   // 勝負ありの後は直さない（decidedAt）
        let f = Math.min(this.frame, this.remoteConfirmed + 1);
        while (f > 0 && !this.snaps.has(f)) f--;
        if (!this.snaps.has(f)) return;
        this.resyncCount++;
        this.epoch++;
        this.send({ t: 'resync', f, snap: this.snaps.get(f), e: this.epoch });
        this.clearChecksFrom(f);
        this.desync = false;
        console.warn(`オンライン対戦：刻み${f}の状態を相手に送って、ずれを直します`);
    },

    /** ずれの直し（入った側）：届いた状態に合わせ、そこから今の刻みまで計算し直す */
    applyResync(msg) {
        if (this.isHost || !this.game) return;
        // 勝負ありの後に届いた時は合わせない。勝負ありより前の状態に戻すと、勝負ありがやり直されず片方だけ取組が続くため
        if (this.decidedAt !== null) { console.warn(`オンライン対戦：勝負ありの後なので、刻み${msg.f}の状態には合わせません`); return; }
        const game = this.game;
        this.epoch = msg.e || (this.epoch + 1);
        this.clearChecksFrom(msg.f);
        this.desync = false;
        if (msg.f >= this.frame) {          // まだその刻みまで進んでいない → 着いた時に差し替える
            this.pendingResync = { f: msg.f, snap: msg.snap };
            return;
        }
        this.restore(game, msg.snap);
        const now = this.frame;
        for (let f = msg.f; f < now; f++) this.simulate(game, f, true);
        this.flush();
        console.warn(`オンライン対戦：刻み${msg.f}の状態に合わせて、ずれを直しました`);
    },

    clearChecksFrom(f) {
        for (const k of [...this.checks.keys()]) if (k >= f - 1) this.checks.delete(k);
    },

    hashSnap(s) {
        const json = JSON.stringify(s);
        let h = 2166136261;
        for (let i = 0; i < json.length; i++) { h ^= json.charCodeAt(i); h = Math.imul(h, 16777619); }
        return (h >>> 0).toString(16);
    },

    /** 次の取組へ（取組が終わった後、両者が次の仕切りに入る前に呼ぶ） */
    nextBout() {
        this.bout++;
        this.resetBout();
        // 観戦する側：終わった取組の入れ物を捨てる
        for (const k of this.specBufs.keys()) if (k < this.bout) this.specBufs.delete(k);
        if (this.onBout) this.onBout(this.bout);   // 部屋を作った側：途中から観戦する人に、この取組の様子を送る
    },

    /**
     * 1刻み分を、指定の入力で計算する（巻き戻しの計算し直しでも使う）
     *   codes : この刻みに押されているキーの一覧
     */
    stepWith(game, codes, { resim = false, decide = true } = {}) {
        this.resim = resim;
        this.decideOk = decide;
        try {
            game.setFrameInput(new Set(codes));
            game.simStep();
        } finally {
            this.resim = false;
            this.decideOk = true;
        }
        this.frame++;
    }
};
