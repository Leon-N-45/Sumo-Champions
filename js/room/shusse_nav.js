/**
 * shusse_nav.js
 * 出世街道のコントローラ・キー操作（js/ui/navigation.js の MenuNav とのつなぎ。shusse_menu.js の後に読む）。
 *
 *   出世街道は1つの画面の中身を描き直して進むので、描き直すたびに選んでいる所を合わせ直す（render から syncNav）。
 *     同じ場面なら同じボタンのまま。場面が替わったら、その場面の主なボタン（SCREEN_LAYERS の focus）。窓を閉じたら、開く前のボタン
 *   十字キー：選ぶ／決定：押す／取消：閉じる・前の画面（稽古場と本場所ではシステム）／スタート：システムの開け閉め
 */
Object.assign(Shusse, {
    _navView: '',         // 選んでいる所を合わせた場面（画面＋開いている窓）
    _navMem: {},          // 場面ごとの、最後に選んでいたボタン
    /** 描き直しても同じボタンだと分かる名前 */
    navKey(el) {
        return [...el.classList].filter(c => !['active', 'nav-focus', 'armed'].includes(c)).join('.') + JSON.stringify({ ...el.dataset });
    },
    navScene() {
        const over = this.meet ? 'meet' : this.ev ? (this.ev.open ? 'ev' : 'next') : this.matesOpen ? 'mates' : this.menu || '';
        return this.view + '|' + over;
    },
    syncNav() {
        const scene = this.navScene(), same = scene === this._navView;
        const [v0] = this._navView.split('|');
        this._navView = scene;
        if (v0 !== this.view) this._navMem = {};
        if (typeof MenuNav === 'undefined' || MenuNav._navScreen !== 'shusse' || !this.isOpen()) return;
        MenuNav.forgetScreen();
        const btns = MenuNav.buttonsOf('shusse'), key = same || scene.endsWith('|') ? this._navMem[scene] : null;   // 窓は、開くたびに一番上から
        const i = key ? btns.findIndex(b => this.navKey(b) === key) : -1;
        if (i >= 0) { MenuNav.focus = i; MenuNav.paintButtons(btns); }
        else MenuNav.resetFor('shusse');
        // 場面が替わった直後は、連打の決定を受け付けない
        if (!same || i < 0) MenuNav._navChangedAt = performance.now();
    },
    /** 選んでいるボタンが替わった時（MenuNav.paintButtons から）：覚えて、稽古の札なら伸びる能力を見せる */
    navPainted(el, btns) {
        btns.forEach(b => { if (b !== el && b._navHover) { b._navHover = false; if (b.onmouseleave) b.onmouseleave(); } });
        if (!el) return;
        this._navMem[this._navView] = this.navKey(el);
        if (el.onmouseenter) { el._navHover = true; el.onmouseenter(); }
    },
    /** メニューへ戻った時：出世街道の札を選んだ状態にする */
    navToMenu() {
        if (typeof MenuNav === 'undefined') return;
        MenuNav.forgetScreen();
        if (MenuNav.currentScreen() !== 'title') return;
        const btns = MenuNav.buttonsOf('title'), i = btns.findIndex(b => b.classList.contains('mm-shusse'));
        if (i < 0) return;
        MenuNav._navScreen = 'title';
        MenuNav.focus = i;
        MenuNav.paintButtons(btns);
    },
    /** スタート（Esc）：稽古場と本場所でシステムを開け閉めする */
    navStart() { if (this.view === 'action' || this.view === 'basho') this.menuBack(); }
});
