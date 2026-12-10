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
const AppHeader = {
    el: null,

    init() {
        const h = document.createElement('div');
        h.id = 'app-header';
        h.className = 'app-header';
        h.innerHTML = `
            <div class="ah-inner">
              <div class="ah-left">
                <div class="ah-room"><span class="ah-room-name">-</span><span class="ah-room-suf">部屋</span></div>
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
              </div>
            </div>`;
        document.body.appendChild(h);
        this.el = h;
        h.querySelector('.ah-spec-exit').onclick = () => { if (typeof Online !== 'undefined') Online.specExit(); };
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
        const on = spec || (!inBout && !!document.querySelector('.screen.active'));
        this.el.classList.toggle('ah-spec-on', spec);
        if (body.classList.contains('has-header') !== on) {
            body.classList.toggle('has-header', on);
            // 外枠の位置が変わるので、画面の大きさを測り直す
            if (typeof window.initFastScale === 'function') window.initFastScale();
        }
        // ガチャんこで引いている間は帯を隠す（外枠の位置はそのまま）
        this.el.classList.toggle('ah-hidden', !!document.getElementById('gacha-screen')?.classList.contains('gc-focus'));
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
        // 番付（部屋名を登録していなければ「－」）
        let ranks = null;
        try { ranks = JSON.parse(localStorage.getItem(this.RANK_KEY) || 'null'); } catch (e) { ranks = null; }
        // 前の形（番付だけ）で覚えていた時は、レートを 1500 として出す
        const clean = s => { s = String(s || '').replace(/[<>&"'`]/g, '').slice(0, 12); return s.includes('：') ? s : `${s || '前相撲'}：1500`; };
        h.querySelector('.ah-rank-single').textContent = name && ranks ? clean(ranks.single) : (name ? '前相撲：1500' : '－');
        h.querySelector('.ah-rank-team').textContent = name && ranks ? clean(ranks.team) : (name ? '前相撲：1500' : '－');
        if (typeof DosuCoin !== 'undefined') DosuCoin.paint();
        if (typeof Gachanko !== 'undefined') {
            try { h.querySelector('.gc-moto-val').textContent = Gachanko.motoText(Gachanko.motoCount()); } catch (e) { /* まだ読めない時は 0 のまま */ }
        }
    }
};
// 画像を全部読み込む（load）まで待つと、起動した時にまず帯なしで並べてから帯の分ずれて見えるので、HTML ができたらすぐに出す
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => AppHeader.init());
else AppHeader.init();
