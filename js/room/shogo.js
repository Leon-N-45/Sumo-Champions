/**
 * shogo.js
 * 名声（称号を集める）。部屋の6つ目の札から開く。
 *
 *   称号の一覧はスプシの SHOGO シート（tools/build_data.js が data_local.js に写す）。
 *     列：称号ID・称号名・格（並・上・特上）・条件・対象・数・ドスコイン・説明
 *     条件の種類（COND）に無い物は、取れない称号として並べるだけ。
 *   条件を満たしたら、その場で取れる（ドスコインももらえる）。知らせは取組の画面を出た後に出す。
 *   取った称号のうち1つを、帯の部屋名の左に見せられる。遠隔の相手にも見える（Online.sendWho の shogo）。
 *
 *   数える取組：自分が操作した取組だけ（稽古・CPUどうし・観戦は数えない）。
 *     対面は 1P の側だけ（2人で遊ぶ時も 1P の人の記録）。遠隔は自分の側。
 *   連勝はオンラインの取組だけで数える（対面ではずるができるので）。
 *
 *   記録はこの端末に保存する（KEY。引継ぎでも運ぶ：js/core/cloud_save.js の TRANSFER_KEYS）。
 */
const Shogo = {
    KEY: 'sumocham-shogo',
    TIERS: ['並', '上', '特上'],
    // 決まり手全部の8つ（不戦勝・不明は入れない）
    KIMARITE: ['押し倒し', '突き倒し', '突き出し', '寄り切り', '上手投げ', '上手出し投げ', '突き落とし', '勇み足'],

    _s: null,
    state() {
        if (this._s) return this._s;
        let s = null;
        try { s = JSON.parse(localStorage.getItem(this.KEY) || 'null'); } catch (e) { s = null; }
        if (!s || typeof s !== 'object') s = {};
        if (!s.got || typeof s.got !== 'object') s.got = {};          // 取った称号ID → 取った時刻
        if (typeof s.show !== 'string') s.show = '';                    // 部屋名の横に出す称号ID
        if (!s.st || typeof s.st !== 'object') s.st = {};
        const st = s.st, n = k => { if (!Number.isFinite(st[k])) st[k] = 0; }, o = k => { if (!st[k] || typeof st[k] !== 'object') st[k] = {}; };
        ['wins', 'bouts', 'streak', 'bestStreak', 'loseRun', 'comeback', 'fastest', 'longest', 'dressBouts', 'free', 'official', 'bestRank'].forEach(n);
        ['kim', 'lossKim', 'rivals', 'charsWon'].forEach(o);
        if (!st.fastest) st.fastest = 0;     // 勝った取組の一番短い秒（0：まだ無い）
        if (!st.bestRank) st.bestRank = 99;  // 一番上の番付（BANZUKE_ORDER の番号。小さいほど上）
        this._s = s;
        return s;
    },
    save() { try { localStorage.setItem(this.KEY, JSON.stringify(this.state())); } catch (e) { /* 保存できなくても遊べる */ } },

    // ---------------------------------------------------------------
    // 一覧（スプシ）
    // ---------------------------------------------------------------
    _list: null,
    list() {
        if (this._list) return this._list;
        const text = (typeof LOCAL_CSV !== 'undefined' && LOCAL_CSV.SHOGO) ? LOCAL_CSV.SHOGO : null;
        if (!text || typeof parseCSV !== 'function') return [];
        const seen = new Set();
        this._list = parseCSV(text).map(r => {
            const id = String(r['称号ID'] || '').trim();
            const name = String(r['称号名'] || '').trim();
            if (!id || !name || seen.has(id)) return null;
            seen.add(id);
            const tier = this.TIERS.includes(String(r['格'] || '').trim()) ? String(r['格']).trim() : '並';
            const descKey = Object.keys(r).find(k => k.startsWith('説明')) || '説明';
            return {
                id, name: name.slice(0, 12), tier,
                cond: String(r['条件'] || '').trim(),
                target: String(r['対象'] || '').trim(),
                num: parseFloat(r['数']) || 0,
                dc: Math.max(0, Math.floor(parseFloat(r['ドスコイン']) || 0)),
                desc: String(r[descKey] || '').trim(),
                genre: String(r['ジャンル'] || '').trim()   // 空なら条件から決める（GENRE_OF）
            };
        }).filter(Boolean);
        return this._list;
    },
    item(id) { return this.list().find(t => t.id === id) || null; },
    has(id) { return !!this.state().got[id]; },
    targets(t) { return t.target ? t.target.split(/[|｜]/).map(x => x.trim()).filter(Boolean) : []; },

    // ---------------------------------------------------------------
    // 条件：progress(t) → { cur, max, ok }。cur/max は名声の画面の「12/30」に出す（max 0 は出さない）
    // ---------------------------------------------------------------
    rankOrder() { return (typeof Online !== 'undefined' && Online.BANZUKE_ORDER) || ['横綱', '大関', '関脇', '小結', '前頭', '十両', '幕下', '三段目', '序二段', '序ノ口', '前相撲']; },
    /** 全力士（選ぶ画面に並ぶ、元からいる力士。準備中・新弟子・遠隔の相手の新弟子は入れない） */
    roster() {
        return (typeof RIKISHI_DATA !== 'undefined' ? RIKISHI_DATA : []).filter(d => d && !d.draft && !d.custom && !d.remoteCustom && Number.isFinite(d.slot));
    },
    lessons() {
        return (typeof Keiko !== 'undefined' && Array.isArray(Keiko.LESSONS)) ? Keiko.LESSONS.filter(L => !L.link) : [];
    },
    COND: {
        '勝ち': (t, st) => ({ cur: st.wins, max: t.num }),
        '連勝': (t, st) => ({ cur: st.bestStreak, max: t.num }),
        '決まり手': (t, st, me) => ({ cur: me.targets(t).reduce((a, k) => a + (st.kim[k] || 0), 0), max: t.num }),
        '決まり手全部': (t, st, me) => ({ cur: me.KIMARITE.filter(k => st.kim[k] > 0).length, max: t.num || me.KIMARITE.length }),
        '負け決まり手': (t, st, me) => ({ cur: me.targets(t).reduce((a, k) => a + (st.lossKim[k] || 0), 0), max: t.num }),
        '速勝ち': (t, st) => ({ ok: st.fastest > 0 && st.fastest <= t.num }),
        '長勝ち': (t, st) => ({ ok: st.longest >= t.num }),
        '連敗後の勝ち': (t, st) => ({ ok: st.comeback >= t.num }),
        'オンライン': (t, st) => ({ cur: t.target === '公式戦' ? st.official : t.target === '非公式戦' ? st.free : st.official + st.free, max: t.num }),
        '番付': (t, st, me) => { const i = me.rankOrder().indexOf(t.target); return { ok: i >= 0 && st.bestRank <= i }; },
        '同じ相手': (t, st) => ({ cur: Math.max(0, ...Object.values(st.rivals)), max: t.num }),
        '稽古': (t, st, me) => ({ cur: me.lessons().filter(L => Keiko.isDone(L.id)).length, max: t.num }),
        '稽古全部': (t, st, me) => { const ls = me.lessons(); return { cur: ls.filter(L => Keiko.isDone(L.id)).length, max: ls.length }; },
        '入門': (t) => ({ cur: typeof CustomRikishi !== 'undefined' ? CustomRikishi.load().length : 0, max: t.num || 1 }),
        '景品の割合': (t) => {
            if (typeof Gachanko === 'undefined' || typeof Dressing === 'undefined') return { cur: 0, max: 0 };
            const all = Gachanko.items();
            if (!all.length) return { cur: 0, max: 0 };
            const n = all.filter(i => Dressing.isOwned(i.id)).length;
            return { cur: n, max: Math.ceil(all.length * Math.min(100, t.num || 100) / 100) };
        },
        '装飾': (t, st) => ({ cur: st.dressBouts, max: t.num }),
        '全力士で勝ち': (t, st, me) => { const r = me.roster(); return { cur: r.filter(d => st.charsWon[d.id]).length, max: r.length }; }
    },
    progress(t) {
        const f = this.COND[t.cond];
        if (!f) return { cur: 0, max: 0, ok: false, unknown: true };
        let p = { cur: 0, max: 0 };
        try { p = f(t, this.state().st, this) || p; } catch (e) { p = { cur: 0, max: 0 }; }
        if (typeof p.ok !== 'boolean') p.ok = p.max > 0 && p.cur >= p.max;
        if (p.max > 0) p.cur = Math.min(p.cur, p.max);
        return p;
    },

    /** 条件を満たした称号を取る（ドスコインもここで）。新しく取った物を返す */
    _pending: [],
    check() {
        const s = this.state();
        const fresh = [];
        this.list().forEach(t => {
            if (s.got[t.id]) return;
            if (!this.progress(t).ok) return;
            s.got[t.id] = Date.now();
            fresh.push(t);
        });
        if (!fresh.length) return fresh;
        this.save();
        fresh.forEach(t => { if (t.dc && typeof DosuCoin !== 'undefined') DosuCoin.add(t.dc, `称号「${t.name}」`, true); });
        this._pending.push(...fresh);
        this.flush();
        if (this.isOpen()) this.render();
        return fresh;
    },
    /** 取った知らせ（取組の画面の間は待って、画面を出てから） */
    flush() {
        if (!this._pending.length) return;
        if (!document.body.classList.contains('has-header')) return;   // 取組の最中（帯が出ていない間）は待つ
        const list = this._pending.splice(0);
        const dc = list.reduce((a, t) => a + t.dc, 0);
        if (typeof settings !== 'undefined' && settings.showToast) {
            settings.showToast(`称号「${list.map(t => t.name).join('」「')}」を手に入れた！${dc ? `（${dc.toLocaleString('ja-JP')}DC）` : ''}`);
        }
        if (dc && typeof DosuCoin !== 'undefined' && DosuCoin.popGain) DosuCoin.popGain(dc, '称号');
        this.paintBadge();
    },

    // ---------------------------------------------------------------
    // 記録（取組・遠隔・番付）
    // ---------------------------------------------------------------
    /** 取組が1つ終わった時（game.endRound から） */
    onBoutEnd(game, wId, kimarite) {
        try {
            if (!game || game.sandbox) return;
            const online = typeof Online !== 'undefined' && Online.active && Online.connected;
            if (online && Online.spectator) return;
            const side = online ? Online.side : 'p1';
            const me = game[side];
            if (!me || (!online && me.isCPU)) return;
            const st = this.state().st;
            const win = wId === side;
            st.bouts++;
            if (win) {
                st.wins++;
                if (kimarite) st.kim[kimarite] = (st.kim[kimarite] || 0) + 1;
                const sec = Math.round(((game.p1 && game.p1.stT) || 0) / 60 * 10) / 10;
                if (sec > 0) {
                    if (!st.fastest || sec < st.fastest) st.fastest = sec;
                    if (sec > st.longest) st.longest = sec;
                }
                if (st.loseRun > st.comeback) st.comeback = st.loseRun;
                st.loseRun = 0;
                const cid = game.state && game.state.chars ? game.state.chars[side] : null;
                if (cid !== null && cid !== undefined) st.charsWon[cid] = 1;
            } else {
                if (kimarite) st.lossKim[kimarite] = (st.lossKim[kimarite] || 0) + 1;
                st.loseRun++;
            }
            // 連勝：オンラインだけ
            if (online) {
                if (win) { st.streak++; if (st.streak > st.bestStreak) st.bestStreak = st.streak; } else st.streak = 0;
                if (Online.official) st.official++; else st.free++;
                const o = Online.opponent && Online.opponent.name ? Online.baseName(Online.opponent.name) : '';
                if (o) {
                    st.rivals[o] = (st.rivals[o] || 0) + 1;
                    const keys = Object.keys(st.rivals);
                    if (keys.length > 300) { keys.sort((a, b) => st.rivals[a] - st.rivals[b]).slice(0, keys.length - 300).forEach(k => delete st.rivals[k]); }
                }
            }
            // 装飾をつけて取った取組
            if (typeof Dressing !== 'undefined' && game.state && game.state.chars) {
                const e = Dressing.equipOf(game.state.chars[side]);
                if (e && (e.accs.length || e.maw || e.kesho)) st.dressBouts++;
            }
            this.save();
            this.check();
        } catch (e) { console.warn('称号の記録に失敗', e); }
    },

    /** 名簿から番付が届いた時（js/ui/header.js の saveRanks から） */
    onProfile(profile) {
        if (!profile) return;
        const order = this.rankOrder();
        const st = this.state().st;
        let best = st.bestRank;
        [profile.single || profile, profile.team].forEach(r => {
            const i = r && r.rank ? order.indexOf(r.rank) : -1;
            if (i >= 0 && i < best) best = i;
        });
        if (best !== st.bestRank) { st.bestRank = best; this.save(); }
        this.check();
    },

    // ---------------------------------------------------------------
    // 部屋名の横に出す称号
    // ---------------------------------------------------------------
    shown() {
        const s = this.state();
        return s.show && s.got[s.show] ? this.item(s.show) : null;
    },
    setShow(id) {
        this.state().show = id && this.has(id) ? id : '';
        this.save();
        if (typeof AppHeader !== 'undefined') AppHeader.refresh();
        // 遠隔でつながっていれば、相手にも知らせ直す
        try { if (typeof Online !== 'undefined' && Online.active && Online.connected && Online.sendWho) Online.sendWho(); } catch (e) { /* 次につないだ時に */ }
    },
    /** 遠隔で相手に送る形 { n: 称号名, g: 格 } */
    wire() { const t = this.shown(); return t ? { n: t.name, g: t.tier } : null; },
    /** 届いた称号を確かめる（名前は短く、記号を取る） */
    cleanWire(w) {
        if (!w || typeof w !== 'object') return null;
        const n = String(w.n || '').replace(/[<>&"'`\\]/g, '').trim().slice(0, 12);
        if (!n) return null;
        return { n, g: this.TIERS.includes(w.g) ? w.g : '並' };
    },
    esc(s) { return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
    tierClass(g) { return g === '特上' ? 'sg-toku' : g === '上' ? 'sg-jo' : 'sg-nami'; },
    /** 名札の HTML（帯・取組の画面の部屋名の横） */
    plateHtml(w) {
        if (!w) return '';
        return `<span class="sg-plate ${this.tierClass(w.g)}">${this.esc(w.n)}</span>`;
    },

    // ---------------------------------------------------------------
    // 名声の画面：相撲部屋の名札掛けのように、ジャンルごとの段に木の札を並べる。段の頭に集めた割合
    // ---------------------------------------------------------------
    // ジャンル（スプシの「ジャンル」列。空なら条件から決める）
    GENRES: ['勝ち星', '決まり手', '遠隔', '遊び込み'],
    GENRE_OF: {
        '勝ち': '勝ち星', '速勝ち': '勝ち星', '長勝ち': '勝ち星', '連敗後の勝ち': '勝ち星', '全力士で勝ち': '勝ち星',
        '決まり手': '決まり手', '決まり手全部': '決まり手', '負け決まり手': '決まり手',
        '連勝': '遠隔', 'オンライン': '遠隔', '番付': '遠隔', '同じ相手': '遠隔',
        '稽古': '遊び込み', '稽古全部': '遊び込み', '入門': '遊び込み', '景品の割合': '遊び込み', '装飾': '遊び込み'
    },
    genreOf(t) { return t.genre || this.GENRE_OF[t.cond] || 'その他'; },
    /** ジャンルの並び（決まった順のあとに、スプシで足したジャンル） */
    genres() {
        const used = [...new Set(this.list().map(t => this.genreOf(t)))];
        return [...this.GENRES.filter(g => used.includes(g)), ...used.filter(g => !this.GENRES.includes(g))];
    },
    pct(list) {
        if (!list.length) return 0;
        const s = this.state();
        return Math.floor(100 * list.filter(t => s.got[t.id]).length / list.length);
    },

    current: null,
    genre: null,
    isOpen() { return !!document.getElementById('shogo-screen')?.classList.contains('active'); },
    /** そのジャンルで並べた時の先頭（左上。格の低い順・同じ格はスプシの順）の称号ID */
    firstOf(g) {
        const all = this.list();
        const t = this.TIERS.map(tier => all.find(x => this.genreOf(x) === g && x.tier === tier)).find(Boolean);
        return t ? t.id : null;
    },
    open() {
        this.check();
        if (!document.getElementById('shogo-screen')) this.build();
        // 開いた時は、はじめのジャンルの左上の札を選ぶ
        this.genre = this.genres()[0] || null;
        this.current = this.firstOf(this.genre);
        this.render();
        Curtain.run(() => {
            document.querySelectorAll('.screen.active').forEach(s => s.classList.remove('active'));
            document.getElementById('shogo-screen').classList.add('active');
            if (typeof initFastScale === 'function') initFastScale();
        });
    },
    close() {
        Curtain.run(() => {
            document.getElementById('shogo-screen').classList.remove('active');
            document.getElementById('start-screen').classList.add('active');
            if (typeof initFastScale === 'function') initFastScale();
        });
    },
    /** 画面：入門・メニューと同じ作り（左にジャンルの色帯、右に二重枠の箱） */
    build() {
        const scr = document.createElement('div');
        scr.id = 'shogo-screen';
        scr.className = 'screen';
        scr.innerHTML = `
            <div class="net-scaling-wrapper sg-wrap">
                <button class="back-to-top-btn sg-back">戻る</button>
                <div class="sg-title">名声</div>
                <div class="sg-total"></div>
                <div class="sg-genres"></div>
                <div class="sg-panel">
                    <div class="sg-heading"><span class="sg-heading-name"></span><span class="sg-heading-count"></span></div>
                    <div class="sg-list"></div>
                    <div class="sg-detail"></div>
                </div>
            </div>`;
        document.body.appendChild(scr);
        scr.querySelector('.sg-back').onclick = () => this.close();
        if (typeof initFastScale === 'function') initFastScale();
    },
    GENRE_CLASS: { '勝ち星': 'sg-g-red', '決まり手': 'sg-g-purple', '遠隔': 'sg-g-black', '遊び込み': 'sg-g-white' },
    render() {
        const scr = document.getElementById('shogo-screen');
        if (!scr) return;
        const all = this.list();
        const s = this.state();
        const gotOf = list => list.filter(t => s.got[t.id]).length;
        scr.querySelector('.sg-total').innerHTML = all.length ? `すべての称号　<b>${gotOf(all)}</b> / ${all.length}　<b>${this.pct(all)}%</b>` : '';
        // 左：ジャンルの色帯（押すとそのジャンルを右に出す）
        const gs = this.genres();
        scr.querySelector('.sg-genres').innerHTML = gs.map((g, i) => {
            const list = all.filter(t => this.genreOf(t) === g);
            return `<button class="sg-genre ${this.GENRE_CLASS[g] || ['sg-g-red', 'sg-g-purple', 'sg-g-black', 'sg-g-white'][i % 4]}${g === this.genre ? ' active' : ''}" data-g="${this.esc(g)}" type="button">`
                + `<span class="sg-genre-name">${this.esc(g)}</span>`
                + `<span class="sg-genre-pct">${this.pct(list)}<small>%</small></span>`
                + `<span class="sg-genre-cap">${gotOf(list)} / ${list.length}</span></button>`;
        }).join('');
        scr.querySelectorAll('.sg-genre').forEach(b => {
            b.onclick = () => {
                this.genre = b.dataset.g;
                this.current = this.firstOf(this.genre);   // ジャンルを替えたら左上の札
                this.render();
            };
        });
        // 右：そのジャンルの称号
        // 格の低い順（並→上→特上）。同じ格の中はスプシの順
        const list = all.filter(t => this.genreOf(t) === this.genre).map((t, i) => [t, i])
            .sort((a, b) => this.TIERS.indexOf(a[0].tier) - this.TIERS.indexOf(b[0].tier) || a[1] - b[1]).map(x => x[0]);
        scr.querySelector('.sg-heading-name').textContent = this.genre ? `${this.genre}の称号` : '称号';
        scr.querySelector('.sg-heading-count').textContent = `${gotOf(list)} / ${list.length}`;
        const box = scr.querySelector('.sg-list');
        const detail = scr.querySelector('.sg-detail');
        if (!list.length) { box.innerHTML = '<div class="sg-empty">称号はまだありません</div>'; detail.innerHTML = ''; return; }
        box.innerHTML = list.map(t => {
            const got = !!s.got[t.id];
            return `<button class="sg-item ${this.tierClass(t.tier)}${got ? ' got' : ' locked'}${t.id === this.current ? ' active' : ''}${t.id === s.show ? ' worn' : ''}" data-id="${this.esc(t.id)}" type="button">`
                + `<span class="sg-item-tier">${t.tier}</span><span class="sg-item-name${t.name.length >= 6 ? ' long' : ''}">${this.esc(t.name)}</span><span class="sg-item-seal">飾</span></button>`;
        }).join('');
        box.querySelectorAll('.sg-item').forEach(b => { b.onclick = () => { this.current = b.dataset.id; this.render(); }; });
        // 下：選んだ称号の中身
        const t = list.find(x => x.id === this.current) || list[0];
        this.current = t.id;
        const got = !!s.got[t.id];
        const p = this.progress(t);
        const when = got ? new Date(s.got[t.id]) : null;
        const worn = s.show === t.id;
        const state = got
            ? `${when.getFullYear()}年${when.getMonth() + 1}月${when.getDate()}日に取った`
            : (() => {
                // 数で測れない条件（速勝ち・番付など）は「0 / 1」（取ったら 1 / 1）として出す
                const max = p.max > 0 ? p.max : 1, cur = p.max > 0 ? p.cur : 0;
                return `<span class="sg-bar"><i style="width:${Math.round(100 * cur / max)}%"></i></span><b class="sg-count">${cur} / ${max}</b>`;
            })();
        detail.innerHTML = `
            <div class="sg-d-desc">${this.esc(t.desc) || '（説明なし）'}</div>
            <div class="sg-d-state">${state}</div>
            <div class="sg-d-foot">
              <div class="sg-d-dc${got ? ' done' : ''}"><span class="dc-mark" aria-label="DC"></span><span class="sg-dc-num">${t.dc.toLocaleString('ja-JP')}</span>${got ? '<small>受け取り済み</small>' : ''}</div>
              <div class="sg-wear-slot">${got ? `<button class="btn sg-wear" type="button">${worn ? '外す' : '飾る'}</button>` : ''}</div>
            </div>`;
        const wear = detail.querySelector('.sg-wear');
        if (wear) wear.onclick = () => { this.setShow(worn ? '' : t.id); this.render(); };
    },
    paintBadge() { /* 今は印を出さない（取った時は知らせだけ） */ },

    init() {
        this.check();
        // 取組の画面から戻った時に、待っていた知らせを出す
        const obs = new MutationObserver(() => this.flush());
        obs.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    }
};
window.Shogo = Shogo;
window.addEventListener('load', () => { try { Shogo.init(); } catch (e) { console.warn('称号を読めませんでした', e); } });
