/**
 * free_cursor.js
 * 力士選択（個人戦・団体戦）の 1P・2P のカーソル。
 *   十字キー・スティック・移動キーで画面の上を自由に動き、軍配の棒の先にある物（力士・戻る・相撲形式・CPU など）を決定で押す。
 *   力士の下見・決定・取消のきまりは MenuNav（js/ui/navigation.js）。見た目は css/nav_focus.css
 */
const FreeCursor = {
    SPEED: 11,        // 1秒に動く、力士のマスの数
    START: 0.4,       // 動き始めの速さの割合（ちょっと押した時に細かく動かせるように）
    RAMP_MS: 260,     // いちばん速くなるまで
    SETTLE_MS: 900,   // 画面が出てからこの間は、動かすまで始めのマスに合わせ続ける（画面の動きに付いていく）
    st: { p1: {}, p2: {} },
    keys: new Set(),
    fresh: true,

    start() {
        ['p1', 'p2'].forEach(pid => {
            const el = document.createElement('div');
            el.className = `free-cursor ${pid}`;
            el.innerHTML = this.gunbai(pid);
            document.body.prepend(el);
            this.st[pid].el = el;
        });
        // コントローラの合図（isTrusted が false）は除く。コントローラは直に読む
        window.addEventListener('keydown', e => { if (e.isTrusted && !MenuNav.isTyping()) this.keys.add(e.code); }, true);
        window.addEventListener('keyup', e => this.keys.delete(e.code), true);
        window.addEventListener('blur', () => this.keys.clear());
        const loop = now => { try { this.tick(now); } catch (e) { /* 次のフレームで */ } requestAnimationFrame(loop); };
        requestAnimationFrame(loop);
    },

    /** 軍配の絵：「選出済」の軍配（assets/img/ui/gunbai.png）のふちをなぞった形。逆さに持ち、細い棒の先（絵の中の 0, 0）が指す所 */
    gunbai(pid) {
        const fan = 'M22,270Q36,261 43,257.5Q50,254 57.5,251Q65,248 77.5,245Q90,242 97.5,241Q105,240 114.5,241Q124,242 140.5,248Q157,254 166,262.5Q175,271 179,278.5Q183,286 184,301Q185,316 180.5,338.5Q176,361 173,376Q170,391 171,403.5Q172,416 175.5,431Q179,446 186,461Q193,476 200.5,491Q208,506 210,521Q212,536 210.5,543.5Q209,551 202,565.5Q195,580 184.5,591Q174,602 163.5,609Q153,616 143.5,620Q134,624 115,626.5Q96,629 77.5,626.5Q59,624 47.5,620Q36,616 22,610L-22,610Q-36,616 -47.5,620Q-59,624 -77.5,626.5Q-96,629 -115,626.5Q-134,624 -143.5,620Q-153,616 -163.5,609Q-174,602 -184.5,591Q-195,580 -202,565.5Q-209,551 -210.5,543.5Q-212,536 -210,521Q-208,506 -200.5,491Q-193,476 -186,461Q-179,446 -175.5,431Q-172,416 -171,403.5Q-170,391 -173,376Q-176,361 -180.5,338.5Q-185,316 -184,301Q-183,286 -179,278.5Q-175,271 -166,262.5Q-157,254 -140.5,248Q-124,242 -114.5,241Q-105,240 -97.5,241Q-90,242 -77.5,245Q-65,248 -57.5,251Q-50,254 -43,257.5Q-36,261 -22,270Z', stick = 'M-14 90L-20 250V640H20V250L14 90Z';
        return `<svg class="nc-ptr" viewBox="-215 0 430 670" aria-hidden="true"><defs>`
            + `<linearGradient id="gb-lac-${pid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--c1)"/><stop offset="0.45" stop-color="var(--c)"/><stop offset="1" stop-color="var(--c2)"/></linearGradient>`
            + `<linearGradient id="gb-gold-${pid}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#a87414"/><stop offset="0.45" stop-color="#ffe794"/><stop offset="1" stop-color="#b98018"/></linearGradient></defs>`
            + `<g class="gb-out"><path d="${fan}"/><path d="${stick}"/><path d="M0 0L-19 128H19Z"/></g>`
            + `<path d="${stick}" fill="#1c1917"/><path d="M0 0L-19 128H19Z" fill="url(#gb-gold-${pid})"/><rect x="-19" y="600" width="38" height="68" rx="17" fill="url(#gb-gold-${pid})"/>`
            + `<path class="gb-fan" d="${fan}" fill="url(#gb-lac-${pid})"/>`
            + `<path class="gb-cord" d="M-20 158H20M-20 192H20M-20 226H20"/>`
            + `<text x="0" y="434" dy="0.35em">${pid === 'p1' ? '1P' : '2P'}</text></svg>`;
    },

    /** 力士選択の画面に入った時。上に出た窓を閉じただけなら、元の場所のまま */
    enter() {
        if (!this.fresh) return;
        this.fresh = false;
        ['p1', 'p2'].forEach(pid => Object.assign(this.st[pid], { x: null, settle: performance.now() + this.SETTLE_MS, cell: null, ctl: null, grab: null }));
    },

    /** 動かす向き（長さは1まで） */
    vector(dev) {
        let x = 0, y = 0;
        if (settings.inputModeOf(dev) === 'gamepad') {
            const pad = GamepadInput.padFor(dev);
            if (!pad) return [0, 0];
            const h = GamepadInput.readHat(pad), b = i => GamepadInput._btn(pad, i);
            x = (b(15) || h.r ? 1 : 0) - (b(14) || h.l ? 1 : 0);
            y = (b(13) || h.d ? 1 : 0) - (b(12) || h.u ? 1 : 0);
            if (!x && !y) {
                x = pad.axes[0] || 0; y = pad.axes[1] || 0;
                const n = Math.hypot(x, y), dead = 0.25;
                if (n < dead) return [0, 0];
                const k = Math.min(1, (n - dead) / (1 - dead)) / n;
                return [x * k, y * k];
            }
        } else {
            const c = settings.current.controls[dev], b = k => this.keys.has(k);
            x = b(c.r) - b(c.l); y = b(c.d) - b(c.u);
        }
        const n = Math.hypot(x, y) || 1;
        return [x / n, y / n];
    },

    /** 決定を押し続けているか（つまみを動かす時） */
    holding(dev) {
        if (settings.inputModeOf(dev) !== 'gamepad') return MenuNav.confirmKeys[dev].some(k => this.keys.has(k));
        const pad = GamepadInput.padFor(dev);
        return !!pad && GamepadInput.isConfirm(pad);
    },

    tick(now) {
        const dt = Math.min(50, now - (this._at || now)) / 1000;
        this._at = now;
        if (!MenuNav.isActive('char-select-screen') && !MenuNav.isActive('team-select-screen')) this.fresh = true;
        const s = MenuNav.currentScreen(), on = MenuNav.isGridScreen(s) && MenuNav._navScreen === s && !this.fresh;
        ['p1', 'p2'].forEach(pid => {
            const st = this.st[pid];
            const show = on && MenuNav.showsCursorOf(pid);
            if (show !== !!st.on) { st.on = show; st.el.classList.toggle('on', show); if (!show) { this.mark(pid, null); st.grab = null; } }
            if (show) this.move(pid, dt, now);
        });
    },

    move(pid, dt, now) {
        const st = this.st[pid], dev = MenuNav.onlineSide() ? 'p1' : pid, W = innerWidth, H = innerHeight;
        const cells = MenuNav.gridCells(), size = cells.length ? cells[0].getBoundingClientRect().width : 60;
        const [vx, vy] = this.vector(dev);
        if (vx || vy) {
            st.settle = 0;
            if (!st.since) st.since = now;
            const k = this.START + (1 - this.START) * Math.min(1, (now - st.since) / this.RAMP_MS), d = this.SPEED * size * k * dt;
            if (st.x != null) { st.x += vx * d / W; st.y += vy * d / H; }
        } else st.since = 0;
        if (st.x == null || now < st.settle) {
            const c = cells[MenuNav.cursor[pid]], r = c && c.getBoundingClientRect();
            if (!r || !r.width) return;
            st.x = (r.left + r.width / 2) / W; st.y = (r.top + r.height / 2) / H;
        }
        st.x = Math.max(0, Math.min(1 - 4 / W, st.x)); st.y = Math.max(0, Math.min(1 - 4 / H, st.y));
        st.el.style.transform = `translate(${st.x * W}px, ${st.y * H}px)`;
        st.el.style.setProperty('--s', size / 62);
        if (st.grab) { if (this.holding(dev) && st.grab.isConnected) this.slide(st.grab, st.x * W); else st.grab = null; }
        this.look(pid, cells);
    },

    /** 指している物を、ほかの画面で選んでいる物と同じ見た目（nav-focus）にする */
    mark(pid, ctl) {
        const st = this.st[pid], old = st.ctl;
        st.ctl = ctl;
        if (old && old !== ctl && old !== this.st[pid === 'p1' ? 'p2' : 'p1'].ctl) old.classList.remove('nav-focus');
        if (ctl && !ctl.classList.contains('nav-focus')) ctl.classList.add('nav-focus');
    },

    /** 棒の先にある物を調べて、印を付ける */
    look(pid, cells = MenuNav.gridCells()) {
        const st = this.st[pid], x = st.x * innerWidth, y = st.y * innerHeight;
        const under = document.elementFromPoint(x, y);
        const cell = under && cells.find(c => c === under || c.contains(under)), i = cell && MenuNav.isSelectable(cell) ? cells.indexOf(cell) : -1;
        this.mark(pid, i < 0 && under ? this.controlAt(under) : null);
        if (i !== st.cell) {
            st.cell = i;
            if (i >= 0) MenuNav.cursor[pid] = i;
            MenuNav.paintCursors();
            if (i >= 0) MenuNav.previewUnderCursor(pid);
        }
    },

    /** その場所の押せる物（ボタン・スイッチ・選ぶ箱・つまみ・「取組開始」）。無ければ null */
    controlAt(el) {
        const side = MenuNav.onlineSide(), other = side && (side === 'p1' ? 'p2' : 'p1');
        if (other && el.closest(`#preview-${other}, [id^="${other}-slot-"]`)) return null;   // 遠隔：相手の側は触れない
        let c = el.closest('.fmt-sel-opt, .rule-help-pop, input, select, button, a, .back-to-top-btn, .icon-detail-btn');
        if (!c) { const sw = el.closest('label.switch'); c = sw && sw.querySelector('input'); }
        if (!c && /^(team-)?select-header-img$/.test(el.id) && typeof el.onclick === 'function') c = el;
        return c && !c.disabled ? c : null;
    },

    /** 相撲形式の欄の文章など行の余白の上はその行の物、カードの「CPU」の字の上はそのスイッチ（決定だけ効く。選んでいる見た目はスイッチの上だけ） */
    rowControl(el) {
        const sw = el && el.closest('.switch-wrapper'), side = MenuNav.onlineSide();
        if (sw) return side && !sw.closest('#preview-' + side) ? null : sw.querySelector('input');
        const row = el && el.closest('.popover-row');
        const c = row && row.querySelector(':scope > .pop-ctl > input, :scope > .pop-ctl > .fmt-count-btn, :scope > .pop-ctl > button');
        return c && !c.disabled ? c : null;
    },

    /** 開いている小さな窓を閉じる：カードの技能の説明と、相撲形式の欄の窓（外を押したのと同じ） */
    closePops() {
        const skills = document.querySelectorAll('.preview-box.show-skill'), pop = document.querySelector('.fmt-gauge.open, .popover-row.help-open');
        if (!skills.length && !pop) return false;
        skills.forEach(b => b.classList.remove('show-skill'));
        document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        return true;
    },

    /** 決定：押せる物の上ならそれを押す。小さな窓が開いていれば閉じる。力士・何も無い所なら false（MenuNav が続ける） */
    confirm(pid) {
        const st = this.st[pid];
        if (!st.on || st.x == null) return false;
        this.look(pid);
        st.el.classList.remove('press'); void st.el.offsetWidth; st.el.classList.add('press');
        let el = st.ctl;
        if (!el) {
            const x = st.x * innerWidth, y = st.y * innerHeight, under = document.elementFromPoint(x, y);
            // 開いている土俵設定のメニューの中の行なら、閉じずにその行の物を
            if (!(under && under.closest('.fmt-gauge .popover-row')) && this.closePops()) return true;
            if (game.ui.toggleSkill(game.ui.cardArtBox(under, x, y))) return true;   // カードの力士：技能の説明
            el = this.rowControl(under);
            if (!el) return false;
        }
        (el.closest('#format-popover, #team-format-popover') ? el : document.body).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        if (el.tagName === 'SELECT') {
            el.selectedIndex = (el.selectedIndex + 1) % el.options.length;
            el.dispatchEvent(new Event('change', { bubbles: true }));
        } else if (el.type === 'range') { st.grab = el; this.slide(el, st.x * innerWidth); }
        else el.click();
        return true;
    },
    slide(el, x) {
        const r = el.getBoundingClientRect(), lo = +el.min || 0, hi = +el.max || 100, step = +el.step || 1;
        const v = lo + Math.round(Math.max(0, Math.min(1, (x - r.left) / r.width)) * (hi - lo) / step) * step;
        if (+el.value === v) return;
        el.value = v;
        el.dispatchEvent(new Event('input', { bubbles: true }));
    },

    /** 軍配が乗っているカード（無ければ自分のカード） */
    cardOf(pid) {
        const st = this.st[pid], x = st.x * innerWidth, y = st.y * innerHeight;
        return (st.on && st.x != null && game.ui.cardAt(document.elementFromPoint(x, y), x, y)) || document.getElementById('preview-' + pid);
    },

    /** 軍配が乗っているマスの番号（力士の上でなければ -1） */
    cellOf(pid) { const st = this.st[pid]; return st.on && st.cell != null ? st.cell : -1; }
};
window.FreeCursor = FreeCursor;
window.addEventListener('load', () => FreeCursor.start());
