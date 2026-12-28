/**
 * keyconfig.js
 * 操作設定の画面（設定 → 操作設定 → キーの割り当て）。
 *   上：1P・2P の切り替えと、操作方法のタブ（キーボードのみ・キーボード＋マウス・コントローラ）
 *   左：プリセット（すぐ遊べる決まった割り当て。変えられない）と「自分で決める」、その下にこの操作方法で遊ぶかどうか
 *   右：図（キーボード・マウス・コントローラ。割り当てた所に操作の色と名前）と、割り当ての表
 *       表で変えられるのは「自分で決める」を選んでいる時だけ。札を押してから使いたいキー・ボタンを押す（Esc で取りやめ）
 * 割り当ては settings.current.binds に入れる（保存は設定の「保存して戻る」、取りやめは「キャンセル」で、ほかの設定と同じ）
 *   binds[tab][p] … 今使う割り当て（取組はこれ）　choice[tab][p] … 選んでいるプリセットの番号か 'custom'　custom[tab][p] … 自分で決めた割り当て
 */
const KeyConfig = {
    player: 'p1',
    tab: 'keyboard',
    waiting: null,      // { act, fresh } 入力待ちの操作

    ACTS: [
        { k: 'l', name: '左へ動く', short: '左', color: '#3f8a3c' },
        { k: 'r', name: '右へ動く', short: '右', color: '#3f8a3c' },
        { k: 'u', name: 'いなし', color: '#2f6fb3' },
        { k: 'd', name: '溜め', color: '#d9822b' },
        { k: 'g', name: '掴む', color: '#8a3fd0' }
    ],
    /** 前に行動ごとに足していたボタン（x）をのぞく */
    baseOnly(b) { const { x, ...o } = b; return o; },
    TABS: [
        { id: 'keyboard', name: 'キーボードのみ' },
        { id: 'kbmouse', name: 'キーボード＋マウス' },
        { id: 'gamepad', name: 'コントローラ' }
    ],
    short(a) { return a.short || a.name; },

    /** すぐ遊べる決まった割り当て。sub は短い説明（コントローラは、つないでいるパッドのボタンの名前で作る） */
    presets(tab, p) {
        if (tab === 'keyboard') return p === 'p1' ? [
            { name: '標準', sub: 'W A S D と E', b: { l: 'KeyA', r: 'KeyD', u: 'KeyW', d: 'KeyS', g: 'KeyE' } },
            { name: '右手で技', sub: 'A D で動き、J K L で技', b: { l: 'KeyA', r: 'KeyD', u: 'KeyJ', d: 'KeyK', g: 'KeyL' } }
        ] : [
            { name: '標準', sub: '矢印キーと Enter', b: { l: 'ArrowLeft', r: 'ArrowRight', u: 'ArrowUp', d: 'ArrowDown', g: 'Enter' } },
            { name: 'テンキー', sub: 'テンキーの 4 6 で動き、8 5 0 で技', b: { l: 'Numpad4', r: 'Numpad6', u: 'Numpad8', d: 'Numpad5', g: 'Numpad0' } }
        ];
        if (tab === 'kbmouse') {
            const L = p === 'p1' ? 'KeyA' : 'ArrowLeft', R = p === 'p1' ? 'KeyD' : 'ArrowRight', mv = p === 'p1' ? 'A D' : '← →';
            return [
                { name: '標準', sub: `${mv} で動き、${p === 'p1' ? 'W' : '↑'} でいなし、${p === 'p1' ? 'S' : '↓'} で溜め、左クリックで掴む`, b: { l: L, r: R, u: p === 'p1' ? 'KeyW' : 'ArrowUp', d: p === 'p1' ? 'KeyS' : 'ArrowDown', g: 'Mouse0' } },
                { name: 'クリックでいなし', sub: '右クリックでいなし、Space で溜め、左クリックで掴む', b: { l: L, r: R, u: 'Mouse2', d: 'Space', g: 'Mouse0' } },
                { name: 'クリック入れ替え', sub: '左クリックでいなし、右クリックで掴む', b: { l: L, r: R, u: 'Mouse0', d: 'Space', g: 'Mouse2' } },
                { name: 'キーで溜め', sub: `${mv} で動き、${p === 'p1' ? 'S' : '↓'} で溜め`, b: { l: L, r: R, u: 'Mouse2', d: p === 'p1' ? 'KeyS' : 'ArrowDown', g: 'Mouse0' } }
            ];
        }
        const pad = this.pad(), N = i => GamepadInput.buttonName(pad, i);
        const std = GamepadInput.actionButtons(pad, null);
        return [
            { name: '標準', sub: `${std.up.map(N).join('・')} でいなし、${std.down.map(N).join('・')} で溜め、肩のボタンで掴む`, b: null },
            { name: '肩で技', sub: `${N(4)} でいなし、${N(7)} で溜め、${N(5)} で掴む`, b: { u: 4, d: 7, g: 5 } }
        ];
    },

    /** 図・名前に使うパッド。つないでいない時は、よくある配置（Xbox の A B X Y・LB RB LT RT）で出す */
    realPad(p = this.player) { return (typeof GamepadInput === 'undefined') ? null : (GamepadInput.padFor(p) || GamepadInput.getPads()[0] || null); },
    pad(p = this.player) { return this.realPad(p) || { id: 'xinput (つないでいない時の見本)', mapping: 'standard', buttons: [], axes: [] }; },
    B() { return settings.current.binds; },
    choice() { return this.B().choice[this.tab][this.player]; },
    isCustom() { return this.choice() === 'custom'; },

    /** 前に保存した割り当て（選んだ物の印が無い）：プリセットと同じならその番号、違えば「自分で決める」 */
    ensureChoice() {
        const b = this.B();
        if (b.choice) {
            // プリセットの中身を変えた時（キーマウの標準を W・S に）：選んでいた番号の中身と今の割り当てが違えば、合う物を選び直す（無ければ「自分で決める」）
            this.TABS.forEach(({ id }) => ['p1', 'p2'].forEach(p => {
                const ch = (b.choice[id] || {})[p], list = this.presets(id, p), now = b[id][p];
                if (typeof ch !== 'number' || !list[ch] || this.same(id, list[ch].b, now)) return;
                const i = list.findIndex(x => this.same(id, x.b, now));
                b.choice[id][p] = i >= 0 ? i : 'custom';
                if (i < 0) { if (!b.custom) b.custom = { keyboard: {}, kbmouse: {}, gamepad: {} }; b.custom[id][p] = now ? { ...now } : null; }
            }));
            return;
        }
        b.choice = { keyboard: {}, kbmouse: {}, gamepad: {} };
        if (!b.custom) b.custom = { keyboard: {}, kbmouse: {}, gamepad: {} };
        this.TABS.forEach(({ id }) => ['p1', 'p2'].forEach(p => {
            const now = b[id][p];
            const i = this.presets(id, p).findIndex(x => this.same(id, x.b, now));
            b.choice[id][p] = i >= 0 ? i : 'custom';
            if (i < 0) b.custom[id][p] = now ? { ...now } : null;
        }));
    },
    same(tab, a, b) {
        if (tab === 'gamepad') return JSON.stringify(a || null) === JSON.stringify(b || null);
        return !!a && !!b && ['l', 'r', 'u', 'd', 'g'].every(k => a[k] === b[k]);
    },

    /**
     * 今のタブ・人の割り当て（どの操作に何が付いているか）。値は配列（コントローラの「標準」は1つの操作に2つ以上）
     */
    cur(tab = this.tab, p = this.player) {
        const b = this.B()[tab][p];
        if (tab !== 'gamepad') return { l: [b.l], r: [b.r], u: [b.u], d: [b.d], g: [b.g] };
        const a = GamepadInput.actionButtons(this.pad(p), b ? p : null);
        return { u: a.up, d: a.down, g: a.g };
    },

    // ---------------------------------------------------------------
    // 開く・閉じる
    //   一覧（view 'list'）：1P・2P がどの操作方法で、どの割り当てを使っているか。操作方法はここで選ぶ
    //   割り当て（view 'edit'）：一人の、一つの操作方法の割り当てを選ぶ・決める
    // ---------------------------------------------------------------
    view: 'list',

    open() {
        this.build();
        this.ensureChoice();
        // はじめは二人とも「キーボード＋マウス」で入っている。マウスは 1P、2P は見えているとおり「キーボードのみ」にそろえる
        //   （そのままだと、1P がキーボードにした時に 2P が勝手にマウスへ移る）
        const m = settings.current.inputMode || {};
        if ((m.p1 || 'kbmouse') === 'kbmouse' && (m.p2 || 'kbmouse') === 'kbmouse') settings.setInputMode('p2', 'keyboard');
        this.view = 'list';
        this.el.classList.add('active');
        this.fit();
        this.paint();
    },
    close() {
        this.stopWait();
        if (this.el) this.el.classList.remove('active');
        settings.syncControls();
        settings.updateUI();
        if (typeof game !== 'undefined' && game && game.ui && game.ui.updateControlsDisplay) game.ui.updateControlsDisplay();
    },
    isOpen() { return !!(this.el && this.el.classList.contains('active')); },
    edit(p, tab) { this.stopWait(); this.player = p; this.tab = tab; this.view = 'edit'; this.paint(); },
    back() { this.stopWait(); if (this.view === 'edit') { this.view = 'list'; this.paint(); } else this.close(); },

    build() {
        if (this.el) return;
        const el = this.el = document.createElement('div');
        el.id = 'keyconfig-modal';
        el.innerHTML = `
            <div class="kc-box">
                <div class="kc-head"><div class="kc-title">操作設定</div><div class="kc-sub"></div></div>
                <div class="kc-content"></div>
                <div class="kc-foot"><button class="btn kc-close">戻る</button></div>
            </div>`;
        document.body.appendChild(el);
        el.querySelector('.kc-close').onclick = () => this.back();
        el.addEventListener('click', e => { if (e.target === el) this.close(); });
        el.addEventListener('contextmenu', e => e.preventDefault());
        // マウスのボタンの入力待ち（キーボード＋マウスだけ）。札を押した click の後の、次の押下から
        el.addEventListener('mousedown', e => {
            if (!this.waiting || this.tab !== 'kbmouse' || this.waiting.fresh) return;
            if (e.target.closest('.kc-bind.wait')) return;   // 待っている札をもう一度押したら取りやめ（click で）
            e.preventDefault(); e.stopPropagation();
            this.assign('Mouse' + e.button);
        }, true);
        window.addEventListener('resize', () => { if (this.isOpen()) { this.fit(); this.fitFigure(); } });
        // キーは一番先に受け取る（後ろの画面のカーソルや取組の入力に流さない）
        window.addEventListener('keydown', e => {
            if (!this.isOpen()) return;
            if (this.onKey(e)) { e.stopImmediatePropagation(); return; }
            if (e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); this.back(); }
        }, true);
    },

    /** 画面に収まる大きさに（設計は 1180×780） */
    fit() {
        const box = this.el.querySelector('.kc-box');
        const k = Math.min(1, (window.innerWidth - 24) / 1180, (window.innerHeight - 24) / 780);
        box.style.transform = `scale(${k})`;
    },

    pname(p = this.player) { return p === 'p1' ? '1P' : '2P'; },
    /** 実際に遊ぶ操作方法。マウスは1つなので、キーボード＋マウスは一人だけ（二人ともなら 1P。2P はキーボードのみ） */
    modeOf(p) {
        const m = settings.current.inputMode || {}, me = m[p] || 'kbmouse';
        if (p === 'p2' && me === 'kbmouse' && (m.p1 || 'kbmouse') === 'kbmouse') return 'keyboard';
        return me;
    },
    other(p = this.player) { return p === 'p1' ? 'p2' : 'p1'; },
    /** 操作方法を選ぶ。マウスはもう一人が使っている間は選べない（一覧の札が押せない）ので、そのまま入れる */
    setMode(p, t) {
        if (t === 'kbmouse' && this.modeOf(this.other(p)) === 'kbmouse') return;
        settings.setInputMode(p, t);
    },
    /** もう一人が取組で使うキー（コントローラの人は無し） */
    otherKeys(p = this.player) {
        const o = this.other(p), mo = this.modeOf(o);
        if (mo === 'gamepad') return [];
        const b = this.B()[mo][o];
        return b ? Object.values(b) : [];
    },
    choiceName(tab, p) {
        const ch = this.B().choice[tab][p];
        return ch === 'custom' ? '自分で決める' : (this.presets(tab, p)[ch] || {}).name || '標準';
    },

    /** 設定の窓の「操作」のカードに出す、1P・2P の操作方法と割り当て */
    summaryHtml() {
        if (!settings.current.binds) return '';
        this.ensureChoice();
        return ['p1', 'p2'].map(p => {
            const m = this.modeOf(p);
            return `<div class="set-input-row"><span class="set-input-p ${p}">${this.pname(p)}</span><b>${this.TABS.find(t => t.id === m).name}</b><small>${this.choiceName(m, p)}</small></div>`;
        }).join('');
    },

    paint() {
        this.el.classList.toggle('kc-edit-view', this.view === 'edit');
        if (this.view === 'list') this.paintList(); else this.paintEdit();
    },

    // ---------------------------------------------------------------
    // 一覧
    // ---------------------------------------------------------------
    paintList() {
        this.el.querySelector('.kc-sub').textContent = '';
        this.el.querySelector('.kc-close').textContent = '戻る';
        const padOk = settings.isGamepadAvailable();
        const card = p => {
            const mode = this.modeOf(p), tabName = this.TABS.find(t => t.id === mode).name;
            const modes = this.TABS.map(t => {
                const off = (t.id === 'gamepad' && !padOk && mode !== 'gamepad') || (t.id === 'kbmouse' && mode !== 'kbmouse' && this.modeOf(this.other(p)) === 'kbmouse');
                return `<button class="kc-mode${t.id === mode ? ' on' : ''}" data-p="${p}" data-t="${t.id}"${off ? ' disabled' : ''}>${t.name}</button>`;
            }).join('');
            const useTab = mode;
            const c = this.cur(useTab, p), pad = this.pad(p);
            const val = a => (useTab === 'gamepad' && (a.k === 'l' || a.k === 'r')) ? '十字キー・左スティック'
                : useTab === 'gamepad' ? c[a.k].map(i => GamepadInput.buttonName(pad, i)).join('・') : KeyNames.label(c[a.k][0]);
            const acts = useTab === 'gamepad' ? this.ACTS.filter(a => a.k !== 'r').map(a => a.k === 'l' ? { ...a, name: '左右に動く' } : a) : this.ACTS;
            const row = (a, v) => `<div class="kc-sum-row"><span class="kc-act"><i style="background:${a.color}"></i>${a.name}</span><span class="kc-sum-key">${v}</span></div>`;
            const rows = acts.map(a => row(a, val(a))).join('');
            return `<div class="kc-card ${p}">
                <div class="kc-card-head">${this.pname(p)}</div>
                <div class="kc-cap">操作方法</div>
                <div class="kc-modes">${modes}</div>
                <div class="kc-cap">割り当て</div>
                <div class="kc-assign">
                    <div class="kc-assign-name"><small>${tabName}</small><b>${this.choiceName(useTab, p)}</b></div>
                    <button class="btn kc-edit" data-p="${p}" data-t="${useTab}">割り当てを変える</button>
                </div>
                <div class="kc-sum">${rows}</div>
            </div>`;
        };
        const ct = this.el.querySelector('.kc-content');
        ct.className = 'kc-content kc-list';
        ct.innerHTML = card('p1') + card('p2');
        ct.querySelectorAll('.kc-mode').forEach(b => b.onclick = () => { this.setMode(b.dataset.p, b.dataset.t); this.paint(); });
        ct.querySelectorAll('.kc-edit').forEach(b => b.onclick = () => this.edit(b.dataset.p, b.dataset.t));
        this.syncNav();
    },

    // ---------------------------------------------------------------
    // 割り当て
    // ---------------------------------------------------------------
    paintEdit() {
        const name = this.TABS.find(t => t.id === this.tab).name;
        this.el.querySelector('.kc-sub').innerHTML = `<span class="kc-sub-p ${this.player}">${this.pname()}</span>「${name}」の割り当て`;
        this.el.querySelector('.kc-close').textContent = '一覧へ戻る';
        const ct = this.el.querySelector('.kc-content');
        ct.className = 'kc-content kc-body';
        ct.innerHTML = `
            <div class="kc-side"><div class="kc-cap">割り当て方</div><div class="kc-presets"></div></div>
            <div class="kc-main">
                <div class="kc-figure"></div>
                <div class="kc-cap kc-table-cap"></div>
                <div class="kc-table"></div>
            </div>`;
        const ch = this.choice();
        const ok = this.otherKeys(), on = this.pname(this.other());
        const list = this.presets(this.tab, this.player).map((x, i) => {
            const hit = this.tab !== 'gamepad' && x.b && ch !== i && Object.values(x.b).some(k => ok.includes(k));
            return `<button class="kc-preset${ch === i ? ' on' : ''}" data-i="${i}"${hit ? ' disabled' : ''}><b>${x.name}</b><small>${hit ? `${on}の割り当てとキーが重なるので選べません` : x.sub}</small></button>`;
        });
        list.push(`<button class="kc-preset kc-custom${ch === 'custom' ? ' on' : ''}" data-i="custom"><b>自分で決める</b><small>操作ごとに、好きなキーを割り当てる</small></button>`);
        ct.querySelector('.kc-presets').innerHTML = list.join('');
        ct.querySelectorAll('.kc-preset').forEach(b => b.onclick = () => { this.stopWait(); this.choose(b.dataset.i === 'custom' ? 'custom' : +b.dataset.i); });
        this.paintFigure();
        this.paintTable();
    },

    /** 割り当て方を選ぶ。「自分で決める」を初めて選んだ時は、今の割り当てから始める */
    choose(i) {
        const B = this.B(), t = this.tab, p = this.player;
        B.choice[t][p] = i;
        if (i === 'custom') {
            if (!B.custom[t][p]) {
                const c = this.cur();
                B.custom[t][p] = t === 'gamepad' ? { u: c.u[0], d: c.d[0], g: c.g[0] } : { ...B[t][p] };
            }
            B[t][p] = this.baseOnly(B.custom[t][p]);
        } else {
            const x = this.presets(t, p)[i];
            B[t][p] = x.b ? { ...x.b } : null;
        }
        this.changed();
    },

    /** 割り当てを変えた後 */
    changed() {
        settings.syncControls();
        this.paint();
    },

    /** そのキー・ボタンに付いている操作（無ければ undefined） */
    actOf(code) { return this.actsOf(code)[0]; },
    actsOf(code) { const c = this.cur(); return this.ACTS.filter(a => c[a.k] && c[a.k].includes(code)); },
    namesOf(code) { return this.actsOf(code).map(a => this.short(a)).join('・'); },

    paintTable() {
        const custom = this.isCustom(), c = this.cur(), pad = this.pad();
        this.el.querySelector('.kc-table-cap').innerHTML = custom
            ? '割り当て<span class="kc-cap-note">札を押してから、使いたい' + (this.tab === 'gamepad' ? 'ボタンを押してください（START で取りやめ）' : 'キーを押してください（Esc で取りやめ）') + '</span>'
            : '割り当て<span class="kc-cap-note">変えたい時は、左の「自分で決める」を選んでください</span>';
        if (this.tab !== 'gamepad') this.el.querySelector('.kc-table-cap').insertAdjacentHTML('beforeend', `<span class="kc-layout">キーの名前は${KeyNames.layoutName()}で出しています</span>`);
        const rows = this.ACTS.map(a => {
            let val, fixed = !custom, warn = '';
            if (this.tab === 'gamepad' && (a.k === 'l' || a.k === 'r')) {
                val = `十字キー${a.k === 'l' ? '左' : '右'}・左スティック`; fixed = true;
            } else if (this.tab === 'gamepad') {
                val = c[a.k].map(i => GamepadInput.buttonName(pad, i)).join('・');
            } else {
                val = KeyNames.label(c[a.k][0]);
                warn = this.clash(c[a.k][0]);
            }
            const wait = this.waiting && this.waiting.act === a.k;
            return `<div class="kc-row">
                <span class="kc-act"><i style="background:${a.color}"></i>${a.name}</span>
                ${fixed ? `<span class="kc-fixed">${val}</span>`
                    : `<button class="kc-bind${wait ? ' wait' : ''}" data-k="${a.k}">${wait ? '押してください…' : val}</button>`}
                <span class="kc-row-note">${warn}</span>
            </div>`;
        }).join('');
        const t = this.el.querySelector('.kc-table');
        t.classList.toggle('locked', !custom);
        t.innerHTML = rows;
        t.querySelectorAll('.kc-bind').forEach(b => b.onclick = e => {
            e.stopPropagation();
            if (this.waiting && this.waiting.act === b.dataset.k) { this.stopWait(); this.paintTable(); return; }
            this.startWait(b.dataset.k);
        });
        this.syncNav();
    },

    /** 描き直した後も、同じボタンを選んだままにする（コントローラ・キーで選ぶ人） */
    navKey(el) { return el && ['kc-mode', 'kc-edit', 'kc-preset', 'kc-bind', 'kc-close'].filter(c => el.classList.contains(c)).concat(el.dataset.p || '', el.dataset.t || '', el.dataset.i || '', el.dataset.k || '').join('|'); },
    /** 左の割り当て方と右の表は高さがそろわないので、左右で行き来する所だけ決めておく */
    navHandle(action) {
        if (this.view !== 'edit') return false;
        const btns = MenuNav.buttonsOf('keyconfig'), cur = btns[MenuNav.focus];
        const go = i => { if (i < 0) return false; MenuNav.focus = i; MenuNav.paintButtons(btns); return true; };
        if (!cur) return false;
        const first = btns.findIndex(b => b.classList.contains('kc-bind'));
        if (action === 'right' && cur.classList.contains('kc-preset')) return go(first);
        if (action === 'up' && cur.classList.contains('kc-close')) return go(first >= 0 ? btns.map(b => b.classList.contains('kc-bind')).lastIndexOf(true) : btns.findIndex(b => b.matches('.kc-preset.on')));
        if (action === 'left' && MenuNav.neighborButton(btns, MenuNav.focus, 'left') < 0) return go(btns.findIndex(b => b.matches('.kc-preset.on')));
        return false;
    },
    syncNav() {
        if (typeof MenuNav === 'undefined' || !this.isOpen()) return;
        MenuNav.forgetScreen();
        if (MenuNav.currentScreen() !== 'keyconfig' || MenuNav._navScreen !== 'keyconfig') return;
        const btns = MenuNav.buttonsOf('keyconfig');
        let i = btns.findIndex(b => this.navKey(b) === this._navKey);
        if (i < 0) i = btns.findIndex(b => b.matches('.kc-preset.on, .kc-mode.on'));
        MenuNav.focus = Math.max(0, i);
        MenuNav.paintButtons(btns);
    },

    /** もう一人と同じキーか（もう一人がキーボードを使う時だけ） */
    clash(code) {
        const o = this.player === 'p1' ? 'p2' : 'p1';
        const oc = settings.current.controls[o];
        const mo = (settings.current.inputMode || {})[o] || 'kbmouse';
        if (mo === 'gamepad' || !oc) return '';
        const a = this.ACTS.find(x => oc[x.k] === code);
        return a ? `${this.pname(o)}の「${this.short(a)}」と同じです` : '';
    },

    // ---------------------------------------------------------------
    // 図
    // ---------------------------------------------------------------
    /** キーボードの並び（US配列と日本語配列で、記号のキーの数と場所が少し違う） */
    kbRows() {
        const J = KeyNames.jis;
        return [
            ['Backquote', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal', ...(J ? ['IntlYen'] : []), 'Backspace:1.6'],
            ['Tab:1.5', 'KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP', 'BracketLeft', 'BracketRight', ...(J ? ['Enter:1.5'] : ['Backslash:1.5'])],
            ['CapsLock:1.8', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote', ...(J ? ['Backslash:1.2'] : ['Enter:2.2'])],
            ['ShiftLeft:2.3', 'KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM', 'Comma', 'Period', 'Slash', ...(J ? ['IntlRo', 'ShiftRight:1.8'] : ['ShiftRight:2.8'])],
            ['ControlLeft:1.5', 'AltLeft:1.3', 'Space:6', 'AltRight:1.3', 'ControlRight:1.5']
        ];
    },
    NUM_ROWS: [['Numpad7', 'Numpad8', 'Numpad9'], ['Numpad4', 'Numpad5', 'Numpad6'], ['Numpad1', 'Numpad2', 'Numpad3'], ['Numpad0:2', 'NumpadDecimal']],

    keyHtml(spec) {
        const [code, w] = spec.split(':');
        const a = this.actOf(code);
        const name = KeyNames.label(code).replace('テンキー', '');
        return `<span class="kc-key${a ? ' on' : ''}" style="flex:${w || 1};${a ? `--c:${a.color}` : ''}">${name}${a ? `<em>${this.namesOf(code)}</em>` : ''}</span>`;
    },

    /** キーボード（キーボードのみ・キーボード＋マウスで同じ絵） */
    keyboardHtml() {
        const rows = this.kbRows().map(r => `<div class="kc-krow">${r.map(s => this.keyHtml(s)).join('')}</div>`).join('');
        const arrows = `<div class="kc-arrows"><div class="kc-krow"><span class="kc-gap"></span>${this.keyHtml('ArrowUp')}<span class="kc-gap"></span></div>`
            + `<div class="kc-krow">${['ArrowLeft', 'ArrowDown', 'ArrowRight'].map(s => this.keyHtml(s)).join('')}</div></div>`;
        const num = `<div class="kc-num">${this.NUM_ROWS.map(r => `<div class="kc-krow">${r.map(s => this.keyHtml(s)).join('')}</div>`).join('')}</div>`;
        return `<div class="kc-kb"><div class="kc-main-keys">${rows}</div><div class="kc-right-keys">${arrows}</div>${num}</div>`;
    },

    /** マウス：左右のボタンとホイール。割り当てた所は操作の色で塗り、横に名前の札 */
    mouseHtml() {
        const col = code => { const a = this.actOf(code); return a ? a.color : null; };
        const fill = code => col(code) ? `fill:${col(code)}` : '';
        const tag = (code, x, y, anchor) => {
            const a = this.actOf(code);
            if (!a) return '';
            const nm = this.namesOf(code), w = 14 * nm.length + 20, x0 = anchor === 'end' ? x - w : x;
            return `<rect x="${x0}" y="${y - 13}" width="${w}" height="26" rx="13" style="fill:${a.color}"/><text x="${x0 + w / 2}" y="${y + 5}" class="kc-tagtext">${nm}</text>`;
        };
        return `<svg class="kc-mouse" viewBox="-40 0 310 200">
            <path d="M115 18 C80 20 62 44 61 86 L115 86 Z" class="kc-mpart" style="${fill('Mouse0')}"/>
            <path d="M115 18 C150 20 168 44 169 86 L115 86 Z" class="kc-mpart" style="${fill('Mouse2')}"/>
            <path d="M61 86 L169 86 C169 150 152 188 115 188 C78 188 61 150 61 86 Z" class="kc-mbody"/>
            <rect x="106" y="34" width="18" height="36" rx="9" class="kc-mwheel" style="${fill('Mouse1')}"/>
            <line x1="61" y1="55" x2="44" y2="55" class="kc-lead"/><line x1="169" y1="55" x2="186" y2="55" class="kc-lead"/>
            ${tag('Mouse0', 44, 55, 'end')}${tag('Mouse2', 186, 55, 'start')}
            ${this.actOf('Mouse1') ? `<line x1="115" y1="34" x2="115" y2="12" class="kc-lead"/>${tag('Mouse1', 115 - (14 * this.namesOf('Mouse1').length + 20) / 2, 12, 'start')}` : ''}
            <text x="115" y="140" class="kc-mname">マウス</text>
        </svg>`;
    },

    /**
     * コントローラ：本体の形は描かず、ボタンを手に持った時の並びで大きく出す。
     *   左の肩・十字キー ／ START ／ 右の肩・4つのボタン（ひし形）。割り当てたボタンは操作の色で塗り、すぐ横に名前
     */
    padHtml() {
        const pad = this.pad(), N = i => GamepadInput.buttonName(pad, i);
        const names = i => this.actsOf(i).map(a => `<span style="color:${a.color}">${a.name}</span>`).join('');
        const btn = (i, cls) => { const a = this.actOf(i); return `<b class="kp-btn ${cls}${a ? ' on' : ''}"${a ? ` style="--c:${a.color}"` : ''}>${N(i)}</b>`; };
        const cell = (i, cls, area) => `<div class="kp-cell ${area}">${btn(i, cls)}<div class="kp-names">${names(i)}</div></div>`;
        const move = '#3f8a3c';
        return `<div class="kp">
            <div class="kp-side l">
                <div class="kp-shoulders">${cell(6, 'bar', '')}${cell(4, 'bar', '')}</div>
                <div class="kp-move"><b class="kp-btn round on" style="--c:${move}">←</b><b class="kp-btn round on" style="--c:${move}">→</b><div class="kp-names"><span style="color:${move}">左右に動く</span><small>十字キー・左スティック</small></div></div>
            </div>
            <div class="kp-mid"><b class="kp-btn bar">START</b><div class="kp-names"><span>中断</span></div></div>
            <div class="kp-side r">
                <div class="kp-shoulders">${cell(5, 'bar', '')}${cell(7, 'bar', '')}</div>
                <div class="kp-faces">${cell(3, 'round', 't')}${cell(2, 'round', 'l')}${cell(1, 'round', 'r')}${cell(0, 'round', 'b')}</div>
            </div>
            ${this.realPad() ? '' : '<div class="kp-warn">コントローラがつながっていません</div>'}
        </div>`;
    },

    paintFigure() {
        const f = this.el.querySelector('.kc-figure');
        f.className = 'kc-figure kc-fig-' + this.tab;
        f.innerHTML = this.tab === 'gamepad' ? this.padHtml()
            : `<div class="kc-fig-in">${this.keyboardHtml()}${this.tab === 'kbmouse' ? this.mouseHtml() : ''}</div>`;
        this.fitFigure();
    },

    /** キーボード（とマウス）の絵を、枠の中に収まる大きさに縮める（キーボードのみ・キーボード＋マウスで同じ絵のまま） */
    fitFigure() {
        const f = this.el && this.el.querySelector('.kc-figure'), inn = f && f.querySelector('.kc-fig-in');
        if (!inn) return;
        inn.style.transform = '';
        const k = Math.min(1, (f.clientWidth - 40) / inn.offsetWidth, (f.clientHeight - 30) / inn.offsetHeight);
        inn.style.transform = `scale(${k})`;
    },

    // ---------------------------------------------------------------
    // 入力待ち（「自分で決める」の時だけ）
    // ---------------------------------------------------------------
    startWait(act) {
        if (!this.isCustom()) return;
        this.stopWait();
        // fresh：札を押したマウスのボタンを、割り当てとして拾わないように（その押下が終わるまで）
        this.waiting = { act, fresh: true };
        settings.waitingForKey = { keyconfig: true };
        setTimeout(() => { if (this.waiting) this.waiting.fresh = false; }, 0);
        this.watchPad();
        this.paintTable();
    },
    stopWait() {
        this.waiting = null;
        if (settings.waitingForKey && settings.waitingForKey.keyconfig) settings.waitingForKey = null;
        cancelAnimationFrame(this._raf);
    },

    /** キーが押された。入力待ちでなければ false */
    onKey(e) {
        if (!this.waiting) return false;
        e.preventDefault(); e.stopPropagation();
        if (e.code === 'Escape') { this.stopWait(); this.paintTable(); return true; }
        if (this.tab === 'gamepad') return true;   // コントローラのタブでは、キーは使わない
        this.assign(e.code);
        return true;
    },

    /** コントローラのボタンの入力待ち：今押していないボタンが新しく押されたら割り当てる */
    watchPad() {
        const held = new Set();
        GamepadInput.getPads().forEach(pd => pd.buttons.forEach((b, i) => { if (b.pressed) held.add(pd.index + ':' + i); }));
        const tick = () => {
            if (!this.waiting) return;
            for (const pd of GamepadInput.getPads()) {
                for (let i = 0; i < pd.buttons.length; i++) {
                    const key = pd.index + ':' + i;
                    if (!pd.buttons[i].pressed) { held.delete(key); continue; }
                    if (held.has(key)) continue;
                    if (i === 9) { this.stopWait(); this.paintTable(); return; }   // START で取りやめ
                    if (this.tab !== 'gamepad') continue;
                    if (i === 8 || (i >= 12 && i <= 15)) continue;   // START・SELECT・十字キーは使わない
                    this.assign(i);
                    return;
                }
            }
            this._raf = requestAnimationFrame(tick);
        };
        this._raf = requestAnimationFrame(tick);
    },

    /** 入力待ちの操作に code（コントローラはボタン番号）を割り当てる。同じ人のほかの操作と同じなら入れ替える */
    assign(code) {
        if (!this.waiting) return;
        const act = this.waiting.act, B = this.B(), t = this.tab, p = this.player;
        const b = this.baseOnly(B.custom[t][p]), keys = t === 'gamepad' ? ['u', 'd', 'g'] : ['l', 'r', 'u', 'd', 'g'];
        // もう一人が使っているキーは使えない（押し直してもらう）
        if (t !== 'gamepad' && this.otherKeys().includes(code)) {
            if (typeof settings.showToast === 'function') settings.showToast(`${KeyNames.label(code)} は${this.pname(this.other())}が使っています`);
            return;
        }
        const other = keys.find(k => k !== act && b[k] === code);
        if (other) b[other] = b[act];
        b[act] = code;
        B[t][p] = { ...b };
        B.custom[t][p] = { ...b };
        this.stopWait();
        const nameOf = k => this.short(this.ACTS.find(a => a.k === k));
        if (other && typeof settings.showToast === 'function') {
            settings.showToast(`「${nameOf(act)}」と「${nameOf(other)}」を入れ替えました`);
        }
        this.changed();
    }
};
window.KeyConfig = KeyConfig;
