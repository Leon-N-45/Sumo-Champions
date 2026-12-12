/**
 * touch.js
 * スマホ・タブレット（指で触る画面）で遊べるようにする。
 *
 *   ・取組の画面にだけ、指で押すボタンを出す
 *       左手：◀ ▶（移動）／ 右手：いなし・溜め・ぶちかまし・掴み投げ
 *     スマホでは同時押しが難しいので、必殺技はそれぞれ1つのボタンで出す。
 *       ぶちかまし → 溜めを握ったまま相手の方へ（ゲージ50以上で当たると出る）
 *       掴み投げ　 → 溜めを握ったまま、いなし（ゲージ満タンの時だけ。足りない間は溜める）
 *     ボタンは、毎刻みの入力を読む直前（beforeSample）に、その力士の操作キー（設定の 1P のキーなど）を
 *     押した・放したのと同じにするので、取組の計算・遠隔（オンライン対戦）の通信は、キーボードの時と何も変わらない。
 *   ・中断メニューを開くボタン（Esc の代わり）
 *   ・縦持ちの時は「横向きにしてください」と出す
 *
 *   指で触る画面かどうかは自動で見分ける（body に touch-mode が付く）。
 */
const TouchPad = {
    BUTTONS: [
        { id: 'l', label: '◀', cls: 'tp-left', group: 'move' },
        { id: 'r', label: '▶', cls: 'tp-right', group: 'move' },
        { id: 'grab', label: '掴む', cls: 'tp-grab', group: 'act' },
        { id: 'nage', label: '掴み投げ', cls: 'tp-nage', group: 'act' },
        { id: 'buchi', label: 'ぶちかまし', cls: 'tp-buchi', group: 'act' },
        { id: 'inashi', label: 'いなし', cls: 'tp-inashi', group: 'act' },
        { id: 'charge', label: '溜め', cls: 'tp-charge', group: 'act' }
    ],
    held: {},            // 押している指：ボタン名 → 指の番号
    tapped: {},          // 1刻みより短く押して放したボタン（次の刻みで1回だけ押したことにする）
    out: new Set(),      // 前の刻みに、指のボタンから押していたキー
    combo: null,         // 押している必殺技のボタン（'buchi' / 'nage'）
    el: null,

    /** 指で触る画面か */
    isTouch() {
        return (window.matchMedia && matchMedia('(pointer: coarse)').matches) || ('ontouchstart' in window && navigator.maxTouchPoints > 0);
    },

    init() {
        // 管理部屋のカードだけの画面（?cardview）は、スマホで開いてもパソコンと同じ形で描く
        if (/[?&]cardview\b/.test(location.search)) return;
        // デバッグルームで「スマホの操作ボタンを出す」にしたタブは、読み込み直しても指の画面のまま
        let forced = false;
        try { forced = sessionStorage.getItem('sumocham-touch') === '1'; } catch (e) { forced = false; }
        if (!this.isTouch() && !forced) return;
        document.body.classList.add('touch-mode');
        this.build();
        this.watch();
        // 取組の画面の大きさを、指で触る画面用に計り直す（下の操作説明を出さない分だけ大きく）
        const fit = () => { if (typeof game !== 'undefined' && game.ui && game.ui.resize) game.ui.resize(); };
        setTimeout(fit, 0);
        window.addEventListener('load', fit);
    },

    build() {
        const pad = document.createElement('div');
        pad.id = 'touch-pad';
        pad.innerHTML = '<div class="tp-group tp-move"></div><div class="tp-group tp-act"></div>'
            + '<button class="tp-pause" aria-label="中断">Ⅱ</button>';
        this.BUTTONS.forEach(b => {
            const btn = document.createElement('button');
            btn.className = 'tp-btn ' + b.cls;
            btn.dataset.id = b.id;
            btn.textContent = b.label;
            pad.querySelector(b.group === 'move' ? '.tp-move' : '.tp-act').appendChild(btn);
            // 押した指を覚えて、離した・外れた時に放す（同時押しもできる）
            btn.addEventListener('pointerdown', e => {
                e.preventDefault();
                try { btn.setPointerCapture(e.pointerId); } catch (err) { /* 無くても動く */ }
                this.held[b.id] = e.pointerId;
                this.tapped[b.id] = true;
                btn.classList.add('on');
            });
            const up = e => { if (this.held[b.id] === e.pointerId) { delete this.held[b.id]; btn.classList.remove('on'); } };
            btn.addEventListener('pointerup', up);
            btn.addEventListener('pointercancel', up);
            btn.addEventListener('lostpointercapture', up);
            btn.addEventListener('contextmenu', e => e.preventDefault());   // 長押しで出るメニューを止める
        });
        pad.querySelector('.tp-pause').addEventListener('click', () => {
            if (typeof game !== 'undefined') game.togglePauseMenu();
        });
        document.body.appendChild(pad);
        this.el = pad;

        // 縦持ちの時の案内
        const rot = document.createElement('div');
        rot.id = 'touch-rotate';
        rot.innerHTML = '<div class="tp-rotate-icon">⟳</div><div>横向きにしてください</div>';
        document.body.appendChild(rot);
    },

    /** 操作するのはどちらの力士か（遠隔は自分の側、ひとりで CPU と戦う時は人の側） */
    side() {
        if (typeof Online !== 'undefined' && Online.active && Online.side) return Online.side;
        if (typeof game !== 'undefined' && game.p1 && game.p1.isCPU && game.p2 && !game.p2.isCPU) return 'p2';
        return 'p1';
    },

    controls() {
        return (typeof settings !== 'undefined' && settings.current && settings.current.controls[this.side()]) || {};
    },

    /** ボタンが押されているか（1刻みより短い押しも、1回は押したことにする） */
    on(id) { return this.held[id] !== undefined || !!this.tapped[id]; },

    /**
     * 毎刻み、ゲームが入力を読む直前に呼ばれる（game.sampleInput / NetSim.readLocalButtons）。
     * 指のボタンの状態から、この刻みに押しているキーを決めて game.keys に入れる。
     */
    beforeSample(gm) {
        if (!this.el || !document.body.classList.contains('touch-mode')) return;
        const c = this.controls();
        const me = gm[this.side()], opp = gm[this.side() === 'p1' ? 'p2' : 'p1'];
        const want = new Set();
        const left = this.on('l') && !this.on('r'), right = this.on('r') && !this.on('l');
        // 相手の方が前（向きは力士の位置で決まる）
        const fwdIsRight = !me || !opp || me.x <= opp.x;

        const combo = this.on('buchi') ? 'buchi' : this.on('nage') ? 'nage' : null;
        if (combo) {
            // 必殺技：溜めを握り続ける。押し始めの刻みは溜めだけにする（前・いなしを「押した瞬間」として届けるため）
            want.add(c.d);
            const fresh = combo !== this.combo;
            this.combo = combo;
            if (combo === 'buchi' && !fresh) want.add(fwdIsRight ? c.r : c.l);
            // 掴み投げはゲージ満タンの時だけ（足りない時は、いなしにならないよう溜めるだけ）
            if (combo === 'nage' && !fresh && me && me.charge >= (me.nageNeed ? me.nageNeed() : 100)) want.add(c.u);
        } else {
            this.combo = null;
            if (left) want.add(c.l);
            if (right) want.add(c.r);
            if (this.on('inashi')) want.add(c.u);
            if (this.on('charge')) want.add(c.d);
            if (this.on('grab') && c.g) want.add(c.g);
        }
        this.tapped = {};
        // 前の刻みに指で押していて、今は押していないキーを放す（キーボードで押しているキーは触らない）
        this.out.forEach(code => { if (!want.has(code)) gm.keys.delete(code); });
        want.forEach(code => { if (code) gm.keys.add(code); });
        this.out = want;
    },

    releaseAll() {
        this.held = {}; this.tapped = {}; this.combo = null;
        if (typeof game !== 'undefined') this.out.forEach(code => game.keys.delete(code));
        this.out = new Set();
        if (this.el) this.el.querySelectorAll('.tp-btn.on').forEach(b => b.classList.remove('on'));
    },

    /** 取組の画面の時だけボタンを出す（中断メニューや結果の間は出さない） */
    watch() {
        const tick = () => {
            const wrap = document.getElementById('game-wrapper');
            const inBattle = !!(wrap && wrap.style.display && wrap.style.display !== 'none');
            const paused = typeof game !== 'undefined' && game.state && game.state.paused;
            // 取組が終わって次を選ぶ画面（結果）が出ている間も出さない
            const result = document.getElementById('result-overlay');
            const show = inBattle && !paused && !(result && result.classList.contains('visible'));
            // スマホ1台では2Pを動かす人がいないので、対面の力士選択を初めて開いた時は2PをCPUにしておく（切り替えは自由）
            const select = document.getElementById('char-select-screen');
            if (!this._cpuSet && select && select.classList.contains('active')
                && !(typeof Online !== 'undefined' && Online.active)) {
                const t = document.getElementById('cpu-toggle-p2');
                if (t && typeof game !== 'undefined') {
                    this._cpuSet = true;
                    if (!t.checked) { t.checked = true; game.toggleCPU('p2', true); }
                }
            }
            if (this.el) {
                if (!show && this.el.classList.contains('show')) this.releaseAll();
                this.el.classList.toggle('show', show);
                // 遠隔の対戦は止められないので、中断のボタンは出さない
                this.el.classList.toggle('no-pause', typeof NetSim !== 'undefined' && !!NetSim.online);
            }
            requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
    }
};
window.TouchPad = TouchPad;
document.addEventListener('DOMContentLoaded', () => TouchPad.init());
