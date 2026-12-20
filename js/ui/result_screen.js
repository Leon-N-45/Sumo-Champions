/**
 * result_screen.js
 * 試合が終わった時のリザルト画面（個人戦）。game.js の endRound の「優勝」の分かれ道から呼ぶ。
 *   左：勝った方の色（1P は紺・2P は臙脂）で斜めに割った地に、縦書きの「優勝」と名前、登場の動きをする勝った力士、
 *       その左下に小さく暗く負けた力士
 *   右：順位の札（成績つき）・星取表（取組ごとの白星黒星・決まり手の木札・かかった時間。大きさは決まっていて、多い時はスクロール）
 *   右下：ボタン（game.js が作る #final-btn-container をそのまま入れる）
 *   もらったドスコインは、上の帯（ヘッダー）を出して、数字を回して見せる（試合の始めの数から回す）
 * 画面いっぱいに地を敷き（body の直下・position:fixed）、中身は外枠（#game-wrapper）と同じ大きさ・同じ場所に重ねる（.rs-stage）
 * 色は相撲の色：墨・金・紺・臙脂・江戸紫・檜（木札）・和紙
 * 記録は game.state.history（取組ごと。endRound で積む）
 */
const ResultScreen = {
    COLORS: {
        p1: { a: '#1b2d5a', b: '#2b4a8a', name: '1P' },   // 紺
        p2: { a: '#6e1a1f', b: '#a2302e', name: '2P' }    // 臙脂
    },

    esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
    kan(n) {
        const d = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
        if (n < 10) return d[n];
        return (n >= 20 ? d[Math.floor(n / 10)] : '') + '十' + d[n % 10];
    },
    time(frames) { const s = Math.max(0, Math.round(frames / 60)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; },

    /** 縦書きの名前：短い英数字（1P など）は横に並べる（縦中横） */
    tcy(t) { return this.esc(t).replace(/[A-Za-z0-9]{1,3}(?![A-Za-z0-9])/g, m => `<span class="tcy">${m}</span>`); },

    /** 力士のアイコン：力士選択の升目と同じ物（顔・背景・身支度の飾り）を写す。コストの印は外す */
    iconHtml(id) {
        if (id == null) return '<span class="rs-face char-select-icon"></span>';
        const src = [...document.querySelectorAll('.char-select-icon')].find(e => e.dataset.id === String(id));
        if (src) {
            const c = src.cloneNode(true);
            c.querySelectorAll('.cost-badge').forEach(e => e.remove());
            c.className = 'rs-face char-select-icon' + [...src.classList].filter(k => /^cat-/.test(k) && k !== 'cat-empty').map(k => ' ' + k).join('');
            c.removeAttribute('id');
            return c.outerHTML;
        }
        const d = this.data(id), bg = d && typeof charBgCss === 'function' ? charBgCss(d) : '';
        const face = d && d.img ? IconFace.path(d.img) : '';
        return `<span class="rs-face char-select-icon" style="background-image:url('${this.esc(face)}')${bg ? ', ' + bg : ''}; background-size:contain, cover; background-position:center; background-repeat:no-repeat;"></span>`;
    },

    data(id) { return (typeof RIKISHI_DATA !== 'undefined' && id != null) ? RIKISHI_DATA.find(d => d.id === id) : null; },

    /** 一人分の成績（星取表から数える） */
    statsOf(hist, id) {
        const wins = hist.filter(h => h.winner === id), loses = hist.length - wins.length;
        const sum = k => hist.reduce((a, h) => a + ((h[id] || {})[k] || 0), 0);
        const charge = hist.reduce((a, h) => Math.max(a, (h[id] || {}).charge || 0), 0);
        // 得意技：勝った取組でいちばん多かった決まり手（同じ数なら先に出た方）。
        // 勇み足は相手の自滅なので、勝った方の得意技には数えない。
        // 逆に、負けた取組でいちばん多かった負け方が勇み足なら、その人の得意技は「勇み足」（皮肉）
        const SELF = '勇み足';
        const top = list => {
            const count = {};
            list.forEach(h => { if (h.kimarite) count[h.kimarite] = (count[h.kimarite] || 0) + 1; });
            const keys = Object.keys(count), max = Math.max(0, ...keys.map(k => count[k]));
            return { first: keys.sort((a, b) => count[b] - count[a])[0], max, count };
        };
        const lost = top(hist.filter(h => h.winner && h.winner !== id));
        const won = top(wins.filter(h => h.kimarite !== SELF));
        const best = (lost.count[SELF] && lost.count[SELF] === lost.max) ? SELF : (won.first || '－');
        // 決まり手の種類（勝ち方の引き出しの数。勇み足は除く）
        const kinds = Object.keys(won.count).length;
        return { w: wins.length, l: loses, inashi: sum('inashi'), grab: sum('grab'), charge: Math.min(100, charge), best, kinds };
    },

    /**
     * 画面の HTML。o = { winnerId, title, names: {p1,p2}, datas: {p1,p2}, history, dc, extraHtml（レートの欄など）, btnsHtml }
     *   団体戦は o.team = { p1: [力士の id ×3], p2: [...] }。札には3人の顔、星取表には取組ごとの力士の名前も出す
     */
    html(o) {
        const w = o.winnerId, l = w === 'p1' ? 'p2' : 'p1', C = this.COLORS[w];
        const hist = o.history || [];
        const card = (id, rank) => {
            const s = this.statsOf(hist, id), d = o.datas[id];
            const faces = o.team
                ? `<span class="rs-faces">${(o.team[id] || []).map(cid => this.iconHtml(cid)).join('')}</span>`
                : this.iconHtml(d && d.id);
            return `<div class="rs-card ${rank === 1 ? 'first' : 'second'} ${id}" style="--d:${rank}">
                <div class="rs-card-in">
                    <div class="rs-card-top">
                        <span class="rs-rank">${rank}</span>
                        ${faces}
                        <span class="rs-cname">${this.esc(o.names[id])}${o.team ? '' : `<small>${this.COLORS[id].name}</small>`}</span>
                        <span class="rs-rec">${s.w}勝${s.l}敗</span>
                    </div>
                    <div class="rs-stats">
                        <span><i>いなし成功</i><b>${s.inashi}</b></span>
                        <span><i>最大の溜め</i><b>${s.charge}%</b></span>
                        <span><i>組んだ数</i><b>${s.grab}</b></span>
                        <span><i>得意技</i><b>${this.esc(s.best)}</b></span>
                        ${rank === 1 ? `<span><i>${this.esc(o.title || '優勝')}までの時間</i><b>${this.time(hist.reduce((a, h) => a + (h.frames || 0), 0))}</b></span>` : '<span></span>'}
                        <span><i>決まり手の種類</i><b>${s.kinds}</b></span>
                    </div>
                </div>
            </div>`;
        };
        const mark = (h, id) => `<span class="rs-star ${h.winner === id ? 'white' : 'black'}" aria-label="${h.winner === id ? '白星' : '黒星'}"></span>`;
        const rows = hist.map((h, i) => `<div class="rs-hrow" style="--d:${Math.min(i, 8)}">
                <span class="rs-hno">${this.kan(i + 1)}番</span>
                ${o.team ? `<span class="rs-hwho p1">${this.esc((this.data(h.p1Id) || {}).name || '')}</span>` : ''}
                ${mark(h, 'p1')}
                <span class="rs-fuda"><span>${this.esc(h.kimarite || '－')}</span></span>
                ${mark(h, 'p2')}
                ${o.team ? `<span class="rs-hwho p2">${this.esc((this.data(h.p2Id) || {}).name || '')}</span>` : ''}
                <span class="rs-htime">${this.time(h.frames || 0)}</span>
            </div>`).join('');
        return `<div class="rs rs-${w}${o.team ? ' rs-team' : ''}" style="--wa:${C.a}; --wb:${C.b}">
            <div class="rs-clip">
            <div class="rs-bg"></div>
            <div class="rs-stage">
            <div class="rs-band"></div><div class="rs-band2"></div><div class="rs-gold"></div>
            <div class="rs-lose"></div>
            <div class="rs-fig"></div>
            <div class="rs-head">
                <div class="rs-nobori"><span class="rs-title">${this.esc(o.title || '優勝')}</span></div>
                <div class="rs-namecol">
                    <span class="rs-wname">${this.tcy(o.names[w])}</span>
                </div>
            </div>
            <div class="rs-right">
                <div class="rs-cards">${card(w, 1)}${card(l, 2)}</div>
                <div class="rs-hoshi${o.team ? ' team' : ''}">
                    ${o.team
                        ? `<div class="rs-hhead"><span></span><span>${this.COLORS.p1.name}</span><span></span><span>決まり手</span><span></span><span>${this.COLORS.p2.name}</span><span>時間</span></div>`
                        : `<div class="rs-hhead"><span></span><span>${this.COLORS.p1.name}</span><span>決まり手</span><span>${this.COLORS.p2.name}</span><span>時間</span></div>`}
                    <div class="rs-hbody">${rows}</div>
                </div>
                ${o.extraHtml ? `<div class="rs-extra">${o.extraHtml}</div>` : ''}
            </div>
            <div class="rs-btns">${o.btnsHtml || ''}</div>
            <div class="rs-flash"></div>
            </div>
            </div>
        </div>`;
    },

    /**
     * 中身を入れた後に呼ぶ：勝った力士の絵（力士選択のカードの絵を写して大きくする）と、勝ち名乗りの動き
     *   wSide：勝った力士の側（p1/p2）　d：力士のデータ　isCPU：CPU の色の体か
     */
    /**
     * opt = { dcStart：試合の始めのドスコイン（帯の数字をここから回す）, lose: { side, d, isCPU }：負けた力士（個人戦） }
     */
    mount(root, wSide, d, isCPU, opt = {}) {
        // 土俵の箱の中だと、下の欄（能力の表など）が上に重なり、地も外枠の中で切れるので、body の直下へ移す。
        // 元の場所には印（.rs-anchor）を残し、リザルトが閉じたら（印が消える・幕が下りる）一緒に消す
        const rs = root.querySelector('.rs');
        if (rs) {
            this.close();
            const anchor = document.createElement('div');
            anchor.className = 'rs-anchor';
            rs.replaceWith(anchor);
            document.body.appendChild(rs);
            this.el = rs;
            const ov = document.getElementById('result-overlay');
            this._obs = new MutationObserver(() => { if (!ov.classList.contains('visible') || !ov.querySelector('.rs-anchor')) this.close(); });
            this._obs.observe(ov, { attributes: true, attributeFilter: ['class'], childList: true, subtree: true });
            this.fit();
            this.showHeader(opt.dcStart);
            root = rs;
        }
        const fig = root.querySelector('.rs-fig');
        if (fig && d) {
            const box = this.copyFig(wSide);
            if (box) {
                fig.appendChild(box);
                // 動きは、その力士の登場の動き（カード選出と同じ。js/ui/card_dock.js）
                if (typeof CardDock !== 'undefined') CardDock.play(box, bodyImageFile(wSide, !!isCPU, d), d, wSide, bodyScale(d.weight || 3, d.height || 3));
            }
        }
        // 負けた力士：取組の時の見た目（体と顔の大きさの釣り合いも取組と同じ）で、小さく暗く
        const lo = opt.lose, lb = root.querySelector('.rs-lose');
        if (lo && lo.d && lb && typeof game !== 'undefined' && game.ui && game.ui.buildBattleSprite) {
            lb.innerHTML = `<div class="rs-lose-in">${game.ui.buildBattleSprite(lo.d.id, lo.side, !!lo.isCPU)}</div>`;
        }
    },

    /** 力士選択のカードの絵（体と顔）を写す */
    copyFig(side) {
        const src = document.querySelector(`#preview-${side} .preview-char-img`);
        if (!src) return null;
        const copy = src.cloneNode(true);
        // カードの背景・タイプの印・残像などは写さない（力士の体と顔だけ）
        copy.querySelectorAll('.dock-ghost, .dock-dust, .dock-foe, .char-background, .type-kanji-icon, .icon-detail-btn').forEach(e => e.remove());
        copy.querySelectorAll('img.body-img[data-pose]').forEach(e => e.remove());   // 前の登場の途中の絵
        const box = document.createElement('div');
        box.className = 'rs-fig-box';
        box.appendChild(copy);
        return box;
    },

    /**
     * 地（.rs-clip）は外枠の細い線の内側だけに出す（太い線と細い線の間は、.rs の無地の色で埋める：裏の取組の画面を見せない）。
     * 中身（.rs-stage 1240×900）は、その内側にまるごと入る大きさにして真ん中に置く。帯が出て外枠が動いても追う
     */
    fit() {
        const st = this.el && this.el.querySelector('.rs-stage'), clip = this.el && this.el.querySelector('.rs-clip');
        if (!st || !clip) return;
        const frame = document.getElementById('sumo-frame');
        const W = 1240, H = 900;
        const step = () => {
            if (!this.el) return;
            const fr = frame ? frame.getBoundingClientRect() : { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
            const key = [fr.left, fr.top, fr.right, fr.bottom, innerWidth, innerHeight].map(v => v.toFixed(1)).join();
            if (key !== this._fitKey) {
                this._fitKey = key;
                let pad = 0;
                if (frame) {
                    const cs = getComputedStyle(frame), ca = getComputedStyle(frame, '::after');
                    pad = (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(ca.left) || 0) + (parseFloat(ca.borderLeftWidth) || 0);
                }
                const L = fr.left + pad, T = fr.top + pad, cw = fr.right - pad - L, ch = fr.bottom - pad - T;
                Object.assign(clip.style, { left: L + 'px', top: T + 'px', width: cw + 'px', height: ch + 'px' });
                const k = Math.min(cw / W, ch / H);
                st.style.left = ((cw - W * k) / 2) + 'px';
                st.style.top = ((ch - H * k) / 2) + 'px';
                st.style.transform = `scale(${k})`;
            }
            this._raf = requestAnimationFrame(step);
        };
        this._fitKey = '';
        step();
    },

    /** 上の帯を出し、ドスコインの数字を試合の始めの数から回す（js/ui/header.js の NumRoll） */
    showHeader(dcStart) {
        if (typeof DosuCoin === 'undefined') return;
        const now = DosuCoin.state().balance;
        if (Number.isFinite(dcStart) && dcStart < now) {
            document.querySelectorAll('.app-header .dc-balance-val').forEach(el => {
                if (el._nrRolling) return;
                el._nrV = dcStart;
                el.textContent = dcStart.toLocaleString('ja-JP');
            });
        }
        document.body.classList.add('rs-open');
        if (typeof AppHeader !== 'undefined' && AppHeader.place) {
            // 帯が出てから回す（出る前に回すと見えない）
            AppHeader.place();
            setTimeout(() => DosuCoin.paint(), 900);
        }
    }
};
/** 団体戦：勝った組の3人（金星の力士を前に大きく、二人を後ろに暗めに）。取組の絵（buildBattleSprite）を大きくして使う */
ResultScreen.mountTeam = function (root, wSide, roster, mvpId, isCPU) {
    this.mount(root, wSide, null, isCPU, { dcStart: arguments[5] });   // 画面へ移すだけ（d が無いので絵は作らない）
    const fig = (this.el || root).querySelector('.rs-fig');
    if (!fig || typeof game === 'undefined' || !game.ui || !game.ui.buildBattleSprite) return;
    const i = roster.indexOf(mvpId), others = roster.filter((_, k) => k !== i).slice(0, 2);
    const one = (id, cls) => `<div class="rs-tm ${cls}">${game.ui.buildBattleSprite(id, wSide, isCPU)}</div>`;
    fig.innerHTML = `<div class="rs-fig-box rs-team-fig">${others[0] != null ? one(others[0], 'back l') : ''}${others[1] != null ? one(others[1], 'back r') : ''}${mvpId != null ? one(mvpId, 'mvp') : ''}</div>`;
};

ResultScreen.close = function () {
    if (this._obs) { this._obs.disconnect(); this._obs = null; }
    if (this._raf) { cancelAnimationFrame(this._raf); this._raf = null; }
    const had = !!this.el;
    if (this.el) { this.el.remove(); this.el = null; }
    if (had) {
        document.body.classList.remove('rs-open');
        if (typeof AppHeader !== 'undefined' && AppHeader.place) AppHeader.place();
    }
};
window.ResultScreen = ResultScreen;
