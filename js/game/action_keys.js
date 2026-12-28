/**
 * action_keys.js
 * その人が押しているキー・ボタンを、取組の5つの操作（左 l・右 r・いなし u・溜め d・掴む g）として読む。
 *   振りほどき：組まれている間は、どのキー・ボタンを押しても連打の1回に数える（十字キー・スティックを入れ直すのも1回）。
 *     数え方は「後ろを押し直した」と同じ形にして渡すので、連打の上限・遠隔のやり取り・計算はそのまま。
 *   がっぷり四つの勝負：掴む・溜めのどちらを押しても、掴むを1回押したことにする（二つを交互に連打しても、1回ずつ数える）
 *   押したボタンのふだんの働き（溜め・掴む・溜め＋いなし）も、同時にそのまま効く。
 *   直すのは入力を読む時だけ（game.sampleInput・NetSim.readLocalButtons）
 */
const ActionKeys = {
    OPS: ['l', 'r', 'u', 'd', 'g'],
    QUIET: 14,          // 振りほどいた後、連打が止まってからこの刻みの間は、いなし・溜め・掴むを出さない（連打の余りで技が出ないように）
    QUIET_MAX: 45,      // 連打を続けていても、これより長くは止めない
    _st: { p1: {}, p2: {} },

    /** コントローラのどれかのボタンを新しく押した。grips：そのうち掴む・溜めのボタンの数（js/ui/gamepad.js から） */
    padPress(pid, grips) { const st = this._st[pid]; st.pad = true; st.padGrip = (st.padGrip || 0) + grips; },

    /**
     * その人が今押している操作の名前の集まり。
     * has：そのキーが押されているか（前の刻みから今までの短い押しも含む）
     */
    names(gm, pid, me, opp, has) {
        const c = settings.current.controls[pid], out = new Set(), st = this._st[pid];
        this.OPS.forEach(n => { if (c[n] && has(c[n])) out.add(n); });
        const down = new Set(out), fresh = [...down].filter(n => !(st.down && st.down.has(n)));
        const isPad = settings.inputModeOf(pid) === 'gamepad' && !document.body.classList.contains('touch-mode');
        const press = isPad ? !!st.pad : fresh.length > 0;
        const grips = isPad ? st.padGrip || 0 : fresh.filter(n => n === 'd' || n === 'g').length;
        st.down = down; st.pad = false; st.padGrip = 0;
        if (!me || !opp || me.isCPU || !gm.state.active) { this._st[pid] = { down }; return out; }

        // がっぷり四つの勝負：新しく押した分だけ、掴むを1刻みずつ入れる（組む前から押しっぱなしの物は数えない）
        if (gm.grapple.active && gm.grapple.mutual) {
            st.grip = Math.min(3, (st.grip || 0) + grips);
            out.delete('d'); out.delete('g');
            if (st.grip > 0 && !st.gOn) { out.add('g'); st.grip--; }
            st.gOn = out.has('g');
            st.held = st.want = false; st.quiet = 0;
            return out;
        }
        st.grip = 0; st.gOn = out.has('g');
        if (document.body.classList.contains('touch-mode')) return out;

        // 続けて押している回数（30刻みあいたら数え直し）
        if (press) { st.count = (st.count || 0) + 1; st.idle = 0; } else if ((st.idle = (st.idle || 0) + 1) > 30) st.count = 0;

        const g = gm.grapple, held = g.active && !g.mutual && g.slave === me;
        if (held) {
            if (press) st.want = true;
            // 押し直しに見えるように、前の刻みに左右が入っていたら一度放してから入れる
            if (st.want) {
                if (st.on) { out.delete('l'); out.delete('r'); }
                else { st.want = false; if (!out.has('l') && !out.has('r')) out.add(me.x < opp.x ? 'l' : 'r'); }
            }
        } else {
            st.want = false;
            if (st.held && !g.active && st.count >= 3) { st.quiet = this.QUIET; st.left = this.QUIET_MAX; }
            if (g.active) st.quiet = 0;
            if (st.quiet > 0) {
                st.quiet = press ? this.QUIET : st.quiet - 1;
                if (--st.left <= 0) st.quiet = 0;
                ['u', 'd', 'g'].forEach(n => out.delete(n));
            }
        }
        st.held = held;
        st.on = out.has('l') || out.has('r');
        return out;
    }
};
window.ActionKeys = ActionKeys;
