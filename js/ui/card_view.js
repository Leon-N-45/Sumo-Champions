/**
 * card_view.js
 * カードだけを見せる形（card.html か index.html?cardview）。スモチャン管理部屋（kanri/）が中に埋め込んで、
 * 編集中のスプシの値で、ゲームと同じカード（力士・景品・土俵）を描くのに使う。
 *
 *   管理部屋から postMessage で受け取る：
 *     { type:'cardview', sheet:'CHARS', csv:'…（その表のCSV全部）…', id:3 }
 *       sheet … CHARS（力士）・GOODS（景品）・STAGES（土俵）
 *       id    … 見せる行の ID（力士・景品・土俵の ID 列）
 *   描けたら親へ { type:'cardview-ready' }（最初に読み込みが済んだ時も送る）
 *
 *   カードの中身は、ゲームのデータの読み込み（loadExternalData）をそのまま使って作る
 *   （LOCAL_CSV の中身を差し替えてから読み直す）。ゲームの画面そのものは出さない。
 */
const CardView = {
    // card.html（カードだけの軽い画面）か、index.html?cardview
    on: !!window.CARD_ONLY || /[?&]cardview\b/.test(location.search),

    start() {
        document.documentElement.classList.add('cardview-mode');
        const box = document.createElement('div');
        box.id = 'cardview-root';
        document.body.appendChild(box);
        window.addEventListener('message', e => {
            // 同じサイト（管理部屋）から来た知らせだけ。ほかのサイトが埋め込んで名前などに HTML を入れても、ここで描かない
            if (e.origin !== location.origin) return;
            const m = e.data;
            // 管理部屋の参加者の画面：ガチャんこで出る物の一覧（渡す・取り上げる物を選ぶため。ゲームと同じ作り方）
            if (m && m.type === 'catalog') {
                Gachanko._items = null;
                const items = Gachanko.items().map(i => ({ id: i.id, name: i.name, kind: i.kind, tier: i.tier }));
                this.post({ type: 'catalog', items, tiers: Gachanko.TIERS.map(t => ({ id: t.id, name: t.name })), kinds: Gachanko.KIND_LABEL });
                return;
            }
            if (!m || m.type !== 'cardview') return;
            this.show(m).catch(err => { box.innerHTML = '<div class="cv-error"></div>'; box.firstChild.textContent = 'カードを描けませんでした：' + String(err && err.message || err); });
        });
        this.post({ type: 'cardview-ready' });
    },

    post(m) { try { (window.parent || window).postMessage(m, '*'); } catch (e) { /* 親がいない */ } },

    async show(m) {
        const box = document.getElementById('cardview-root');
        // all：管理部屋が読んだ表（力士・景品・土俵・曲…）をまとめて差し替える。無い表（設定値）は焼き込んだ物のまま
        if (typeof LOCAL_CSV !== 'undefined' && (m.csv || m.all)) {
            if (m.all) Object.assign(LOCAL_CSV, m.all);
            if (m.csv) LOCAL_CSV[m.sheet] = m.csv;
            await loadExternalData();
        }
        const id = parseInt(m.id, 10);
        box.innerHTML = '';
        box.className = 'cv-' + String(m.sheet || '').toLowerCase();
        if (m.sheet === 'CHARS') {
            box.innerHTML = '<div class="char-detail-card"><div class="preview-box" id="preview-cardview"></div></div>';
            if (!RIKISHI_DATA.find(d => d.id === id)) throw new Error('その力士がいません（名前が空だとカードになりません）');
            game.ui.updatePreview('cardview', id);
            // 操作の欄（P1/P2/CPU）は見せない
            box.querySelectorAll('.cpu-switch-container').forEach(el => el.remove());
        } else if (m.sheet === 'GOODS') {
            const g = GOODS_DATA.find(d => d.id === id);
            // ガチャんこの一覧（絵の場所などを入れた物）から探す。読み直したので覚えている一覧は捨てる
            Gachanko._items = null;
            const it = g && Gachanko.items().find(i => [ 'acc_', 'maw_', 'kesho_' ].some(p => i.id === p + g.key) || (i.kind === 'skin' && i.name === g.name));
            if (!it) throw new Error('その景品はカードになりません（レアリティ・装飾タイプを確かめてください）');
            box.innerHTML = `<div class="cv-goods">${Gachanko.cardHtml(it)}</div>`;
            Gachanko.paintBodies(box);   // まわし・化粧まわしの絵を差しかえる
            if (Gachanko.fitArt) requestAnimationFrame(() => Gachanko.fitArt(box));
        } else if (m.sheet === 'STAGES') {
            const kind = Stages.CARD_ORDER[id];
            if (!kind) throw new Error('この ID の土俵はゲームにありません');
            const wrap = document.createElement('div');
            wrap.id = 'stage-pick';
            wrap.className = 'cv-stage';
            const card = Stages.makeCard(kind);
            card.classList.add('is-center');
            wrap.appendChild(card);
            box.appendChild(wrap);
        } else {
            throw new Error('この表にはカードがありません');
        }
        this.fit();
        this.post({ type: 'cardview-shown', sheet: m.sheet, id });
    },

    /** カードを窓いっぱいに（縦横の比はそのまま）。窓の大きさが変わった時も合わせ直す */
    fit() {
        const el = document.getElementById('cardview-root')?.firstElementChild;
        if (!el) return;
        el.style.zoom = '';
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) return;
        const k = Math.min(innerWidth * 0.94 / r.width, innerHeight * 0.94 / r.height);
        el.style.zoom = k.toFixed(3);
        if (!this._fitBound) { this._fitBound = true; addEventListener('resize', () => this.fit()); }
    }
};
window.CardView = CardView;

// カードだけの形は、ゲームの絵や音が全部読み込まれる（window.onload）のを待たずに、
// 中身（スクリプト）がそろったらすぐ始める（js/game/game.js の window.onload は、この形の時は何もしない）
if (CardView.on) {
    document.addEventListener('DOMContentLoaded', async () => {
        try {
            await loadExternalData();
            if (typeof GameManager !== 'undefined') game = new GameManager();
            else {
                // card.html：ゲーム本体は読まないので、カードを描く部分（UIManager の updatePreview）だけを使う
                const ui = Object.create(UIManager.prototype);
                ui.game = null;
                window.game = { ui };
            }
        } catch (e) { console.error('cardview init', e); }
        CardView.start();
    });
}
