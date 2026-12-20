/**
 * header.js
 * メニューの画面の上の帯（ヘッダー）：部屋名・ドスコイン・ちゃんこの素。
 *   取組の画面以外のすべての画面に出す（.screen が開いている間）。
 *   帯は外枠の外、画面の一番上に置き、外枠（二重線）は帯の下から始まる（body.has-header。css/ui.css）。
 *   帯の高さ・中身の大きさは index.html の initFastScale が決める（--ah-h・--ah-s）。
 *   部屋名は遠隔で登録した名前（まだなら「-部屋」）。
 *   観戦中（body.net-spectator）は、取組の画面でも出し、中身を「観戦中　〇〇部屋 対 〇〇部屋　退出」にする
 *   （名前は js/online/online.js の paintConnBadge が setSpec で入れる）。
 */
/**
 * 上の帯のドスコイン・ちゃんこの素の数字：増えた時は左に「＋」、減った時は「−」を出し、数字をドラムロールのように回す
 *   NumRoll.set(要素, 新しい値, 字にする関数)。はじめて出す時・∞ の時は、そのまま字を出すだけ
 */
const NumRoll = {
    MS: 900,
    set(el, v, fmt) {
        if (!el) return;
        const prev = el._nrV;
        el._nrV = v;
        if (prev === undefined || prev === v || !Number.isFinite(prev) || !Number.isFinite(v) || !el.isConnected || !el.offsetParent) {
            if (!el._nrRolling) el.textContent = fmt(v);
            return;
        }
        this.delta(el, v - prev);
        this.roll(el, prev, v, fmt);
    },
    /** 数字の左の「＋12」「−10」 */
    delta(el, d) {
        const old = el.parentNode.querySelector('.nr-delta');
        // 続けて同じ向きに増えた（減った）時は足す。向きが変わったら出し直す
        const od = old ? Number(old.dataset.d) || 0 : 0;
        const total = d + (od && Math.sign(od) === Math.sign(d) ? od : 0);
        if (old) old.remove();
        const s = document.createElement('span');
        s.className = 'nr-delta ' + (total >= 0 ? 'up' : 'down');
        s.dataset.d = total;
        s.textContent = (total >= 0 ? '＋' : '−') + Math.abs(total).toLocaleString('ja-JP');
        el.before(s);   // 数字のすぐ左（出ている間は、その分だけ札が広がる）
        clearTimeout(el._nrDeltaT);
        el._nrDeltaT = setTimeout(() => { s.classList.add('out'); setTimeout(() => s.remove(), 400); }, this.MS + 900);
    },
    /** けたごとに 0〜9 の帯を縦に並べ、新しい数のけたまで回す（増える時は上へ、減る時は下へ） */
    roll(el, from, to, fmt) {
        const a = fmt(from), b = fmt(to), n = Math.max(a.length, b.length);
        const A = a.padStart(n, ' '), Bs = b.padStart(n, ' ');
        const up = to > from;
        const strip = '<span class="nr-strip">' + [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(x => `<span>${x}</span>`).join('') + '</span>';
        el._nrRolling = true;
        el.innerHTML = [...Bs].map((c, i) => /\d/.test(c) ? `<span class="nr-col" data-i="${i}">${strip}</span>` : `<span class="nr-sep">${c === ' ' ? '' : c}</span>`).join('');
        const cols = [...el.querySelectorAll('.nr-col')];
        cols.forEach(col => {
            const i = +col.dataset.i, f = /\d/.test(A[i]) ? +A[i] : 0, t = +Bs[i];
            // 増える時は下の帯から上へ（9→0 でも上へ回る）、減る時は上の帯から下へ
            const s0 = up ? f : f + 10;
            const s1 = up ? (t >= f ? t : t + 10) : (t <= f ? t + 10 : t);
            const st = col.firstChild;
            st.style.transition = 'none';
            st.style.transform = `translateY(${-s0 * 1.15}em)`;
            col._to = s1;
        });
        void el.offsetWidth;
        cols.forEach((col, k) => {
            const st = col.firstChild;
            st.style.transition = `transform ${this.MS}ms cubic-bezier(.2,.75,.25,1) ${(cols.length - 1 - k) * 40}ms`;
            st.style.transform = `translateY(${-col._to * 1.15}em)`;
        });
        clearTimeout(el._nrT);
        el._nrT = setTimeout(() => { el._nrRolling = false; el.textContent = fmt(el._nrV); }, this.MS + cols.length * 40 + 60);
    }
};
window.NumRoll = NumRoll;

const AppHeader = {
    el: null,

    init() {
        const h = document.createElement('div');
        h.id = 'app-header';
        h.className = 'app-header';
        h.innerHTML = `
            <div class="ah-inner">
              <div class="ah-left">
                <div class="ah-room"><span class="ah-shogo" title="称号（名声で飾る）" style="display:none"></span><span class="ah-room-name">-</span><span class="ah-room-suf">部屋</span></div>
                <div class="ah-rank" title="公式戦・個人戦の番付"><svg class="ah-rank-ico" viewBox="0 0 24 24" aria-label="個人戦"><circle cx="12" cy="7.5" r="4"/><path d="M4 21c0-4.6 3.6-8 8-8s8 3.4 8 8z"/></svg><span class="ah-rank-single">－</span></div>
                <div class="ah-rank" title="公式戦・団体戦の番付"><svg class="ah-rank-ico ah-rank-ico3" viewBox="0 0 36 24" aria-label="団体戦"><circle cx="7" cy="9" r="3.2"/><path d="M1 21c0-3.6 2.7-6.4 6-6.4s6 2.8 6 6.4z"/><circle cx="29" cy="9" r="3.2"/><path d="M23 21c0-3.6 2.7-6.4 6-6.4s6 2.8 6 6.4z"/><circle cx="18" cy="7" r="3.8"/><path d="M10.5 21.5c0-4.3 3.3-7.6 7.5-7.6s7.5 3.3 7.5 7.6z"/></svg><span class="ah-rank-team">－</span></div>
              </div>
              <div class="ah-spec">
                <span class="ah-spec-label">観戦中</span>
                <div class="ah-room ah-spec-p1"><span class="ah-room-name">-</span><span class="ah-room-suf">部屋</span></div>
                <span class="ah-spec-vs">対</span>
                <div class="ah-room ah-spec-p2"><span class="ah-room-name">-</span><span class="ah-room-suf">部屋</span></div>
                <button class="ah-spec-exit" type="button">退出</button>
              </div>
              <div class="ah-right">
                <div class="ah-chip ah-dc" title="ドスコイン"><span class="dc-mark" aria-label="DC"></span><span class="dc-balance-val">0</span></div>
                <div class="ah-chip ah-moto" title="ちゃんこの素"><span class="ah-moto-icon" aria-label="ちゃんこの素"></span><b class="gc-moto-val">0</b></div>
                <!-- お手紙（右上の紫の丸は読んでいない数。js/room/mail.js）・設定 -->
                <button class="ah-icon ah-mail" type="button" title="お手紙" aria-label="お手紙"><svg viewBox="0 0 24 24" aria-hidden="true"><rect class="ah-ico-fill" x="2.5" y="5.5" width="19" height="13" rx="1.8"/><path class="ah-ico-line" d="M3.6 7.2l8.4 6.2 8.4-6.2"/></svg><span class="mail-badge" style="display:none">0</span></button>
                <button class="ah-icon ah-gear" type="button" title="設定" aria-label="設定"><svg viewBox="0 0 24 24" aria-hidden="true"><defs><mask id="ah-gear-hole"><rect width="24" height="24" fill="#fff"/><circle cx="12" cy="12" r="3.3" fill="#000"/></mask></defs><g class="ah-ico-fill" mask="url(#ah-gear-hole)"><circle cx="12" cy="12" r="7.6"/><rect x="10.1" y="1.2" width="3.8" height="5" rx="0.9" transform="rotate(0 12 12)"/><rect x="10.1" y="1.2" width="3.8" height="5" rx="0.9" transform="rotate(45 12 12)"/><rect x="10.1" y="1.2" width="3.8" height="5" rx="0.9" transform="rotate(90 12 12)"/><rect x="10.1" y="1.2" width="3.8" height="5" rx="0.9" transform="rotate(135 12 12)"/><rect x="10.1" y="1.2" width="3.8" height="5" rx="0.9" transform="rotate(180 12 12)"/><rect x="10.1" y="1.2" width="3.8" height="5" rx="0.9" transform="rotate(225 12 12)"/><rect x="10.1" y="1.2" width="3.8" height="5" rx="0.9" transform="rotate(270 12 12)"/><rect x="10.1" y="1.2" width="3.8" height="5" rx="0.9" transform="rotate(315 12 12)"/></g></svg></button>
              </div>
            </div>`;
        document.body.appendChild(h);
        this.el = h;
        h.querySelector('.ah-spec-exit').onclick = () => { if (typeof Online !== 'undefined') Online.specExit(); };
        h.querySelector('.ah-mail').onclick = () => { if (typeof Mail !== 'undefined') Mail.open(); };
        h.querySelector('.ah-gear').onclick = () => { if (typeof settings !== 'undefined') settings.openMenu(); };
        if (typeof Mail !== 'undefined' && Mail.paintBadge) try { Mail.paintBadge(); } catch (e) {}
        // 部屋名を登録済みなら、名簿から最新の番付をもらっておく（遠隔を開かなくても帯に出せるように）
        try {
            const p = typeof Online !== 'undefined' ? Online.loadPlayer() : null;
            if (p && p.registered) Online.ensurePlayer().catch(() => {});
        } catch (e) { /* つながらなければ、前に覚えた番付のまま */ }
        // 画面の切り替え（.screen の active）を見張って、帯を出し入れする
        const obs = new MutationObserver(() => this.place());
        document.querySelectorAll('.screen').forEach(s => obs.observe(s, { attributes: true, attributeFilter: ['class'] }));
        // 取組の画面（#game-wrapper）が出た・消えた時も
        const gw = document.getElementById('game-wrapper');
        if (gw) obs.observe(gw, { attributes: true, attributeFilter: ['style', 'class'] });
        this.place();
    },

    place() {
        if (!this.el) return;
        // 取組（.screen が1つも開いていない時）以外は、どの画面でも出す
        const gw = document.getElementById('game-wrapper');
        const inBout = !!gw && gw.style.display !== 'none' && getComputedStyle(gw).display !== 'none';
        const body = document.body;
        // 観戦中は取組の画面でも出す（観戦中・対戦する2人の部屋名・退出）
        const spec = body.classList.contains('net-spectator');
        // 試合のリザルト（js/ui/result_screen.js）の間も出す（もらったドスコインを数字を回して見せる）
        const on = spec || body.classList.contains('rs-open') || (!inBout && !!document.querySelector('.screen.active'));
        this.el.classList.toggle('ah-spec-on', spec);
        if (body.classList.contains('has-header') !== on) {
            body.classList.toggle('has-header', on);
            // 外枠の位置が変わるので、画面の大きさを測り直す
            if (typeof window.initFastScale === 'function') window.initFastScale();
        }
        if (on) this.refresh();
    },

    /** 観戦中：対戦する2人の部屋名（基の名前。「部屋」は帯の札で付ける） */
    setSpec(p1, p2) {
        if (!this.el) return;
        [['.ah-spec-p1', p1], ['.ah-spec-p2', p2]].forEach(([sel, name]) => {
            const box = this.el.querySelector(sel);
            if (!box) return;
            box.querySelector('.ah-room-name').textContent = name || '-';
            box.classList.toggle('none', !name);
        });
    },

    RANK_KEY: 'sumocham-header-ranks',

    /** 名簿から届いた番付を覚えて、帯に出す（js/online/online.js の paintProfile から） */
    saveRanks(profile) {
        if (!profile) return;
        // 番付とレートを「前相撲：1500」の形で出す（団体戦をまだしていない時は 前相撲・1500）
        const fmt = r => `${(r && r.rank) || '前相撲'}：${r && Number.isFinite(+r.rating) ? Math.round(+r.rating) : 1500}`;
        const single = fmt(profile.single || profile), team = fmt(profile.team);
        try { localStorage.setItem(this.RANK_KEY, JSON.stringify({ single, team })); } catch (e) { /* 覚えられなくても出せる */ }
        if (typeof Shogo !== 'undefined') try { Shogo.onProfile(profile); } catch (e) { /* 称号は次の機会に */ }
        this.refresh();
    },

    /** 部屋名・番付・残高を描き直す */
    refresh() {
        const h = this.el;
        if (!h) return;
        let name = '';
        try {
            if (typeof Online !== 'undefined') {
                const p = Online.player || Online.loadPlayer();
                if (p && p.name) name = Online.baseName(p.name);
            }
        } catch (e) { name = ''; }
        h.querySelector('.ah-room-name').textContent = name || '-';
        h.querySelector('.ah-room').classList.toggle('none', !name);
        h.querySelector('.ah-room-suf').style.display = name ? '' : 'none';   // 未登録の時は「-」だけ
        // 称号（名声で飾った物。部屋名の上に小さく乗せる二段の札。力士カードの二つ名と同じ形。js/room/shogo.js）
        {
            const sg = h.querySelector('.ah-shogo');
            const w = typeof Shogo !== 'undefined' ? Shogo.wire() : null;
            sg.textContent = w ? w.n + 'の' : '';   // 「天下無双の」＋下の段に部屋名
            sg.className = 'ah-shogo' + (w ? ' ' + Shogo.tierClass(w.g) : '');
            sg.style.display = w ? '' : 'none';
            h.querySelector('.ah-room').classList.toggle('has-shogo', !!w);
        }
        // 番付（部屋名を登録していなければ「－」）
        let ranks = null;
        try { ranks = JSON.parse(localStorage.getItem(this.RANK_KEY) || 'null'); } catch (e) { ranks = null; }
        // 前の形（番付だけ）で覚えていた時は、レートを 1500 として出す
        const clean = s => { s = String(s || '').replace(/[<>&"'`]/g, '').slice(0, 12); return s.includes('：') ? s : `${s || '前相撲'}：1500`; };
        h.querySelector('.ah-rank-single').textContent = name && ranks ? clean(ranks.single) : (name ? '前相撲：1500' : '－');
        h.querySelector('.ah-rank-team').textContent = name && ranks ? clean(ranks.team) : (name ? '前相撲：1500' : '－');
        if (typeof DosuCoin !== 'undefined') DosuCoin.paint();
        if (typeof Gachanko !== 'undefined') {
            try { NumRoll.set(h.querySelector('.gc-moto-val'), Gachanko.motoCount(), n => Gachanko.motoText(n)); } catch (e) { /* まだ読めない時は 0 のまま */ }
        }
    }
};
// 画像を全部読み込む（load）まで待つと、起動した時にまず帯なしで並べてから帯の分ずれて見えるので、HTML ができたらすぐに出す
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => AppHeader.init());
else AppHeader.init();
