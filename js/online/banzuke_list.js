/**
 * banzuke_list.js
 * 番付表：タイトルの「遠隔」→「番付」で開く。公式戦に参加している全員の 番付・部屋名・レート を、
 * 上から 横綱 → 大関 → … → 前相撲 の順に並べる。個人戦と団体戦はタブで切り替える。
 *
 *   サーバーの /rank/list（server/signaling/src/index.js）から読む。
 *   サーバーがまだ古い時は /rank/top（一度でも戦った上位30人）で代わりに出す。
 *   並びは 番付・順位・部屋名・勝敗（この場所の〇勝〇敗）・レート。
 *   自分の行は紫で目立たせ、開いた時にその行まで送る。いちばん下にも自分の行をいつも出しておく。
 */
const BanzukeList = {
    kind: 'single',
    cache: {},

    esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
    base(name) {
        const n = String(name || '');
        return typeof Online !== 'undefined' && Online.baseName ? Online.baseName(n) : n.replace(/部屋$/, '');
    },

    open(kind) {
        let el = document.getElementById('banzuke-box');
        if (!el) el = this.build();
        this.cache = {};   // 開くたびに新しく読む
        el.classList.add('active');
        this.show(kind || this.kind);
    },

    close() { document.getElementById('banzuke-box')?.classList.remove('active'); },

    build() {
        const el = document.createElement('div');
        el.id = 'banzuke-box';
        el.className = 'banzuke-box';
        // 外の太い線（.banzuke-panel）と内の細い線（.banzuke-inner）の二重線。中身は内の線の内側に
        el.innerHTML = `<div class="banzuke-panel"><div class="banzuke-inner">
            <div class="banzuke-head">
              <div class="banzuke-title">番付</div>
              <div class="banzuke-season"></div>
              <button class="btn banzuke-close" type="button">閉じる</button>
            </div>
            <div class="banzuke-tabs">
              <button class="banzuke-tab" type="button" data-kind="single">個人戦</button>
              <button class="banzuke-tab" type="button" data-kind="team">団体戦</button>
            </div>
            <div class="banzuke-cols"><span>番付</span><span>順位</span><span>部屋名</span><span>勝敗</span><span>レート</span></div>
            <div class="banzuke-body"></div>
            <div class="banzuke-mine"><div class="banzuke-mine-head">自分の番付</div><div class="banzuke-mine-row"></div></div>
        </div></div>`;
        el.querySelector('.banzuke-close').onclick = () => this.close();
        el.querySelectorAll('.banzuke-tab').forEach(b => { b.onclick = () => this.show(b.dataset.kind); });
        el.addEventListener('click', e => { if (e.target === el) this.close(); });
        document.body.appendChild(el);
        return el;
    },

    async load(kind) {
        if (this.cache[kind]) return this.cache[kind];
        const base = typeof ONLINE_SIGNAL_URL !== 'undefined' ? ONLINE_SIGNAL_URL : '';
        let list = null;
        try {
            const res = await fetch(`${base}/rank/list?kind=${kind}`, { cache: 'no-store' });
            if (res.ok) list = (await res.json()).list;
        } catch (e) { /* 下で代わりを読む */ }
        if (!Array.isArray(list)) {
            // サーバーがまだ古い時：上位30人だけ
            const res = await fetch(`${base}/rank/top?kind=${kind}`, { cache: 'no-store' });
            if (!res.ok) throw new Error('rank/top ' + res.status);
            list = (await res.json()).map(p => {
                const r = kind === 'team' ? (p.team || p) : (p.single || p);
                return { name: p.name, rating: r.rating, rank: r.rank, place: null, wins: r.wins, losses: Number.isFinite(r.games) ? r.games - r.wins : null };
            });
        }
        this.cache[kind] = list;
        return list;
    },

    async show(kind) {
        this.kind = kind === 'team' ? 'team' : 'single';
        const el = document.getElementById('banzuke-box');
        if (!el) return;
        el.querySelectorAll('.banzuke-tab').forEach(b => b.classList.toggle('active', b.dataset.kind === this.kind));
        const season = el.querySelector('.banzuke-season');
        if (season && typeof RANK_SEASON !== 'undefined') season.textContent = `${RANK_SEASON.basho}　${RANK_SEASON.start}～${RANK_SEASON.end}`;
        const body = el.querySelector('.banzuke-body');
        const mineRow = el.querySelector('.banzuke-mine-row');
        body.innerHTML = '<div class="banzuke-msg">読み込み中…</div>';
        mineRow.innerHTML = '';
        const want = this.kind;
        let list;
        try { list = await this.load(want); } catch (e) {
            if (this.kind === want) body.innerHTML = '<div class="banzuke-msg">番付を読み込めませんでした。<br>通信できる所で、もう一度開いてください。</div>';
            return;
        }
        if (this.kind !== want) return;   // 読んでいる間にタブを替えた
        const me = typeof Online !== 'undefined' && Online.player && Online.player.registered ? this.base(Online.player.name) : null;
        const row = (p, extra = '') => {
            const rec = Number.isFinite(p.wins) && Number.isFinite(p.losses) ? `${p.wins}勝${p.losses}敗` : '－';
            return `<div class="banzuke-row${extra}" data-rank="${this.esc(p.rank)}">
                <span class="bz-rank">${this.esc(p.rank)}</span><span class="bz-place">${p.place ? this.esc(p.place) + '位' : '－'}</span>
                <span class="bz-name">${this.esc(this.base(p.name))}部屋</span><span class="bz-rec">${rec}</span><span class="bz-rate">${this.esc(p.rating)}</span></div>`;
        };
        // いちばん下の「自分の番付」
        const mine = me ? list.find(p => this.base(p.name) === me) : null;
        mineRow.innerHTML = mine ? row(mine, ' me')
            : `<div class="banzuke-mine-none">${me ? 'まだ番付に載っていません' : '遠隔で部屋名を登録すると、番付に載ります'}</div>`;
        if (!list.length) { body.innerHTML = '<div class="banzuke-msg">まだ誰もいません</div>'; return; }
        let prev = null;
        body.innerHTML = list.map(p => {
            const first = p.rank !== prev;   // 番付が変わる所に区切りの線
            prev = p.rank;
            return row(p, `${first ? ' first' : ''}${me && this.base(p.name) === me ? ' me' : ''}`);
        }).join('');
        const meRow = body.querySelector('.banzuke-row.me');
        body.scrollTop = 0;
        if (meRow) body.scrollTop = Math.max(0, meRow.offsetTop - body.clientHeight / 2);
    }
};
window.BanzukeList = BanzukeList;
