/**
 * touch.js
 * スマホ・タブレット（指で触る画面）で遊べるようにする。
 *
 *   ・取組の画面にだけ、指で押すボタンを出す
 *       左手：◀ ▶（移動）／ 右手：いなし（押す）・溜め（押し続ける）
 *     ボタンは、その力士の操作キー（設定の 1P のキーなど）を押したのと同じにするので、
 *     取組の計算・遠隔（オンライン対戦）の通信は、キーボードの時と何も変わらない。
 *   ・中断メニューを開くボタン（Esc の代わり）
 *   ・縦持ちの時は「横向きにしてください」と出す
 *
 *   指で触る画面かどうかは自動で見分ける（body に touch-mode が付く）。
 */
const TouchPad = {
    BUTTONS: [
        { key: 'l', label: '◀', cls: 'tp-left' },
        { key: 'r', label: '▶', cls: 'tp-right' },
        { key: 'u', label: 'いなし', cls: 'tp-inashi' },
        { key: 'd', label: '溜め', cls: 'tp-charge' }
    ],
    held: {},            // 押している指：ボタン名 → 指の番号
    el: null,

    /** 指で触る画面か */
    isTouch() {
        return (window.matchMedia && matchMedia('(pointer: coarse)').matches) || ('ontouchstart' in window && navigator.maxTouchPoints > 0);
    },

    init() {
        if (!this.isTouch()) return;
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
            btn.dataset.key = b.key;
            btn.textContent = b.label;
            pad.querySelector(b.key === 'l' || b.key === 'r' ? '.tp-move' : '.tp-act').appendChild(btn);
            // 押した指を覚えて、離した・外れた時に放す（同時押しもできる）
            btn.addEventListener('pointerdown', e => {
                e.preventDefault();
                try { btn.setPointerCapture(e.pointerId); } catch (err) { /* 無くても動く */ }
                this.press(b.key, e.pointerId);
                btn.classList.add('on');
            });
            const up = e => { if (this.held[b.key] === e.pointerId) { this.release(b.key); btn.classList.remove('on'); } };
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

    code(key) {
        const c = (typeof settings !== 'undefined' && settings.current && settings.current.controls[this.side()]) || {};
        return c[key];
    },

    /** ボタンを押した：その力士の操作キーを押したのと同じにする */
    press(key, pointerId) {
        if (typeof game === 'undefined') return;
        const code = this.code(key);
        if (!code) return;
        this.held[key] = pointerId;
        game.keys.add(code);
        // 押した瞬間の操作（いなし など）は、キーボードと同じく次の刻みで処理される
        if (game.state.active && !game.state.paused) game.tapped.add(code);
    },

    release(key) {
        delete this.held[key];
        if (typeof game === 'undefined') return;
        const code = this.code(key);
        if (code) game.keys.delete(code);
    },

    releaseAll() {
        Object.keys(this.held).forEach(k => this.release(k));
        if (this.el) this.el.querySelectorAll('.tp-btn.on').forEach(b => b.classList.remove('on'));
    },

    /** 取組の画面の時だけボタンを出す（中断メニューや結果の間は出さない） */
    watch() {
        const tick = () => {
            const wrap = document.getElementById('game-wrapper');
            const inBattle = !!(wrap && wrap.style.display && wrap.style.display !== 'none');
            const paused = typeof game !== 'undefined' && game.state && game.state.paused;
            const show = inBattle && !paused;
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
