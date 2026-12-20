/**
 * synctest_page.js — 遠隔のずれ探し（ページの中で動かす部分）
 *
 * 遠隔の対戦は、相手の入力が遅れて届くと「少し前の状態に戻して計算し直す（ロールバック）」。
 * 戻した状態から同じ入力で計算し直して、元と一字一句同じにならない所があると、二人の画面がずれる。
 * ここでは CPU 同士の取組を、毎刻み「ROLL 刻み前に戻して計算し直す」ことを繰り返し、
 * 元の計算と食い違った刻みと、食い違った項目を返す（GGPO の SyncTest と同じ考え方）。
 *
 * 使い方：tools/synctest.js（ヘッドレスの Edge で index.html を開き、これを読み込んで回す）
 */
window.SyncTest = {
    ROLL: 7,   // 何刻み前に戻すか（遠隔の MAX_PREDICT 8 に近い値）

    sleep(ms) { return new Promise(r => setTimeout(r, ms)); },

    /** 二つの写しの違う所（項目の道筋）を並べる */
    diff(a, b, path = '', out = []) {
        if (out.length > 12) return out;
        if (a === b) return out;
        if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) {
            if (!(typeof a === 'number' && typeof b === 'number' && Number.isNaN(a) && Number.isNaN(b))) out.push(path + ': ' + JSON.stringify(a) + ' → ' + JSON.stringify(b));
            return out;
        }
        const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
        for (const k of keys) this.diff(a[k], b[k], path ? path + '.' + k : k, out);
        return out;
    },

    /**
     * 1番の取組を CPU 同士で取り、毎刻み巻き戻して確かめる。
     *   id1, id2 : 力士の ID
     *   opts.stage : 土俵（Stages.CARD_ORDER の名前。無ければ文化的土俵）
     *   opts.maxFrames : 長すぎる取組は途中で切る
     */
    async bout(id1, id2, opts = {}) {
        const ROLL = opts.roll || this.ROLL;
        const maxFrames = opts.maxFrames || 3600;
        // 取組を始める（CPU 同士）
        game.goToCharSelect('none');
        await this.sleep(600);
        game.selectChar('p1', id1); game.selectChar('p2', id2);
        // 土俵は opts.stage の物に決める（選ぶ画面は出さない）
        const openPicker = Stages.openPicker;
        Stages.openPicker = onPick => { game.state.stagePick = opts.stage || 'normal'; onPick(); };
        const oh = document.getElementById('onehit-check'); if (oh) oh.checked = false;
        await this.sleep(200);
        try { game.startGame(); } finally { Stages.openPicker = openPicker; }
        for (let i = 0; i < 100 && !game.state.tachiai; i++) await this.sleep(100);
        if (!game.state.tachiai) return { error: '立ち合いにならない' };

        // ここからは自分で刻みを進める（画面の書き換えの方の計算は止める）
        const origUpdate = game.updatePhysics;
        game.updatePhysics = () => {};
        NetSim.install && NetSim.install(game);
        NetSim.online = true; NetSim.bout = 7; NetSim.frame = 0; NetSim.resim = false;
        const p1cpu = game.p1.isCPU, p2cpu = game.p2.isCPU;

        const snaps = [], inputs = [], sums = [], full = [];
        const errors = [];
        let f = 0;
        try {
            while (f < maxFrames) {
                // 1. この刻みの入力を CPU に考えさせる（読み直しでは考えさせない。入力は記録したものを使う）
                const codes = [];
                for (const p of [game.p1, game.p2]) {
                    if (!game.state.active) continue;   // 立ち合いの手は計算の中で CPU が決める
                    const ai = p.id === 'p1' ? game.aiP1 : game.aiP2;
                    let keys = null;
                    // 遠隔と同じく、考えた後に印を戻す（NetSim.readLocalButtons）
                    const keep = [game.p1, game.p2].map(q => [q.spiritActive, q.reversalActive]);
                    try { keys = ai.think(p, p.id === 'p1' ? game.p2 : game.p1, game.grapple); } catch (e) { keys = null; }
                    finally { [game.p1, game.p2].forEach((q, i) => { q.spiritActive = keep[i][0]; q.reversalActive = keep[i][1]; }); }
                    if (keys) for (const c of Object.values(p.controls)) if (c && keys.has(c)) codes.push(c);
                }
                inputs[f] = codes;
                // 2. 進める
                NetSim.frame = f;
                snaps[f] = NetSim.snapshot(game);
                // 刻みと刻みの間に、計算の外（時計の仕掛けなど）で状態が変わっていないか
                if (f > 0 && NetSim.hashSnap(snaps[f]) !== sums[f]) {
                    errors.push({ frame: f, outside: true, diff: this.diff(full[f], snaps[f]) });
                    break;
                }
                NetSim.stepWith(game, codes, { resim: false, decide: true });
                full[f + 1] = NetSim.snapshot(game);
                sums[f + 1] = NetSim.hashSnap(full[f + 1]);
                f++;
                // 勝負ありが出た刻みは、遠隔では両者の入力が確かな時にしか決めない（その手前へは巻き戻らない）ので、ここで終わる
                if (game.state.processingEnd || (!game.state.active && !game.state.tachiai)) break;
                // 3. ROLL 刻み前に戻して、同じ入力で計算し直す
                if (f >= ROLL) {
                    const from = f - ROLL;
                    NetSim.restore(game, snaps[from]);
                    for (let j = from; j < f; j++) {
                        NetSim.frame = j;
                        NetSim.stepWith(game, inputs[j], { resim: true, decide: true });
                        const s = NetSim.snapshot(game), h = NetSim.hashSnap(s);
                        if (h !== sums[j + 1]) {
                            errors.push({ frame: j + 1, from, diff: this.diff(full[j + 1], s) });
                            // 元の計算に合わせ直して続ける（同じ所で何度も数えない）
                            NetSim.restore(game, full[f]);
                            break;
                        }
                    }
                    if (errors.length >= 5) break;
                }
                if (f % 120 === 0) await this.sleep(0);
            }
        } finally {
            NetSim.online = false;
            game.updatePhysics = origUpdate;
            game.p1.isCPU = p1cpu; game.p2.isCPU = p2cpu;
        }
        return {
            frames: f,
            winner: game.state.active ? null : (game.p1.stamina > game.p2.stamina ? 'p1' : 'p2'),
            stage: game.stageId || (game.stageFx && game.stageFx.kind) || null,
            errors
        };
    }
};
