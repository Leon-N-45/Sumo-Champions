/**
 * mail.js
 * お手紙：お知らせとプレゼントの箱（タイトルの右上の「お手紙」）。
 *
 *   中身はスプシの Mail シートに書く（js/core/config.js の SHEET_GID.MAIL）。
 *   ゲームを公開し直さなくても届くよう、起動のたびにスプシを読みに行く（つながらなければ data_local.js の分）。
 *
 *   Mail シートの列（1行目が見出し）
 *     ID           … 手紙ごとに違う番号（読んだ・受け取ったの記録に使う。後から変えないこと）
 *     送信         … TRUE（チェック）の行だけ届く
 *     件名・本文   … 本文の改行はそのまま出る
 *     ドスコイン・ちゃんこの素 … プレゼントの数（空なら無し）
 *     景品ID       … Goods シートの ID（装飾・まわし・特殊スキン。空なら無し）
 *     開始日・終了日 … この間だけ届く（例：2026/12/10。空なら いつでも）
 *
 *   読んだ・受け取ったは、この端末に保存する（KEY）。読んでいない手紙の数を、ボタンの右上の紫の丸に出す。
 *
 *   ゲームが自分で届ける手紙（addLocal。引継ぎコードのお知らせなど）は、スプシの手紙と一緒に並べる（KEY の local に覚える）。
 *     引継ぎコードのお知らせの文は、Mail シートの ID が keep-code の行（送信のチェックは要らない。みんなには配らない）の件名・本文を使う。
 *     その行が無ければ js/core/cloud_save.js の KEEP_MAIL の文。
 *     本文の {引継ぎコード} は、出す時に今の引継ぎコード（js/core/cloud_save.js）に置き換える（端末を移るとコードが変わるので、手紙には書き込まない）
 */
const Mail = {
    KEY: 'sumocham-mail',
    list: [],
    current: null,

    _s: null,
    state() {
        if (this._s) return this._s;
        let s = null;
        try { s = JSON.parse(localStorage.getItem(this.KEY) || 'null'); } catch (e) { s = null; }
        if (!s || typeof s !== 'object') s = {};
        if (!Array.isArray(s.read)) s.read = [];
        if (!Array.isArray(s.claimed)) s.claimed = [];
        this._s = s;
        return s;
    },
    save() { try { localStorage.setItem(this.KEY, JSON.stringify(this.state())); } catch (e) { /* 保存できなくても読める */ } },

    isRead(m) { return this.state().read.includes(m.id); },
    isClaimed(m) { return this.state().claimed.includes(m.id); },
    hasGift(m) { return m.dc > 0 || m.moto > 0 || !!m.goods; },
    unreadCount() { return this.list.filter(m => !this.isRead(m)).length; },

    // ---------------------------------------------------------------
    // 読み込み
    // ---------------------------------------------------------------
    async load() {
        // 公開した時の写し（js/core/data_local.js。tools/build_data.js がスプシから作る）だけを読む。
        //   前はゲームを開くたびにスプシを直接読んでいたので、送信にチェックを付けた瞬間に届いてしまった。今は公開するまで届かない
        const text = (typeof LOCAL_CSV !== 'undefined' && LOCAL_CSV.MAIL) ? LOCAL_CSV.MAIL : null;
        this.sheet = text ? this.parse(text) : [];
        this.merge();
        this.paintBadge();
        if (this.isOpen()) this.render();
    },

    /** スプシの手紙と、ゲームが届けた手紙を、新しい順に並べる */
    merge() {
        const local = (this.state().local || []).map(m => {
            const t = m.id === 'local:keep-code' && this.keepTpl;   // スプシの文があればそちら
            return { ...m, title: (t && t.title) || m.title, body: (t && t.body.trim()) ? t.body : m.body, dc: 0, moto: 0, goods: '', date: m.at ? new Date(m.at) : null };
        });
        this.list = [...(this.sheet || []), ...local].sort((a, b) => (b.date ? b.date.getTime() : 0) - (a.date ? a.date.getTime() : 0));
    },

    /** ゲームが手紙を届ける（同じ id の手紙は1回だけ）。m = { id, title, body } */
    addLocal(m) {
        const s = this.state();
        if (!Array.isArray(s.local)) s.local = [];
        if (s.local.some(x => x.id === m.id)) return false;
        s.local.push({ id: m.id, title: m.title, body: m.body, at: Date.now() });
        this.save();
        this.merge();
        this.paintBadge();
        if (this.isOpen()) this.render();
        return true;
    },

    /** 本文の差し込み（エスケープした後に置き換える） */
    fill(html) {
        if (!html.includes('{引継ぎコード}')) return html;
        const c = typeof CloudSave !== 'undefined' ? CloudSave.keepCode : '';
        return html.split('{引継ぎコード}').join(`<span class="mail-code">${c ? CloudSave.fmtCode(c) : '（つながった時に出します）'}</span>`);
    },

    parse(text) {
        const day = s => {
            const m = String(s || '').trim().match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})/);
            return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
        };
        const num = s => { const n = parseInt(String(s || '').replace(/[,，]/g, ''), 10); return Number.isFinite(n) && n > 0 ? n : 0; };
        const now = new Date();
        return parseCSV(text).map(r => {
            const id = String(r['ID'] || '').trim();
            // 引継ぎコードのお知らせの文（配る手紙ではない）
            if (id === 'keep-code') { this.keepTpl = { title: String(r['件名'] || '').trim(), body: String(r['本文'] || '') }; return null; }
            const sent = /^(true|1|○|〇|済|はい)$/i.test(String(r['送信'] || '').trim());
            if (!id || !sent) return null;
            const from = day(r['開始日']), to = day(r['終了日']);
            if (from && now < from) return null;
            if (to && now >= new Date(to.getFullYear(), to.getMonth(), to.getDate() + 1)) return null;
            return {
                id, title: String(r['件名'] || '').trim() || '（件名なし）', body: String(r['本文'] || ''),
                dc: num(r['ドスコイン']), moto: num(r['ちゃんこの素']), goods: String(r['景品ID'] || '').trim(),
                date: from
            };
        }).filter(Boolean).reverse();   // 下の行ほど新しい → 新しい順に
    },

    /** 景品ID（Goods シートの ID）から、ガチャんこの物を探す */
    goodsItem(gid) {
        if (!gid || typeof GOODS_DATA === 'undefined' || typeof Gachanko === 'undefined') return null;
        const g = GOODS_DATA.find(x => String(x.id) === gid || x.key === gid);
        if (!g) return null;
        return Gachanko.items().find(i => i.kind === g.kind && i.name === g.name) || null;
    },

    // ---------------------------------------------------------------
    // 画面
    // ---------------------------------------------------------------
    esc(s) { return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },

    /** ボタンの右上の紫の丸（読んでいない数） */
    paintBadge() {
        const n = this.unreadCount();
        document.querySelectorAll('.mail-badge').forEach(b => {
            b.textContent = n > 99 ? '99+' : String(n);
            b.style.display = n > 0 ? '' : 'none';
        });
    },

    isOpen() { return !!document.getElementById('mail-box')?.classList.contains('active'); },

    open() {
        let el = document.getElementById('mail-box');
        if (!el) el = this.build();
        this.current = this.list[0] ? this.list[0].id : null;
        if (this.current) this.markRead(this.current);
        this.render();
        el.classList.add('active');
        this.markLong();
    },

    /** 本文が欄に収まらない手紙か（コントローラで本文を選べるように） */
    markLong() {
        const d = document.querySelector('#mail-box .mail-detail');
        if (d) d.classList.toggle('long', d.scrollHeight > d.clientHeight + 4);
    },

    close() { document.getElementById('mail-box')?.classList.remove('active'); },

    build() {
        const el = document.createElement('div');
        el.id = 'mail-box';
        el.className = 'mail-box';
        el.innerHTML = `<div class="mail-panel">
            <div class="mail-head"><div class="mail-title">お手紙</div>
              <div class="mail-head-btns"><button class="btn mail-close" type="button">閉じる</button></div></div>
            <div class="mail-body"><div class="mail-list"></div><div class="mail-detail"></div></div>
        </div>`;
        el.querySelector('.mail-close').onclick = () => this.close();
        document.body.appendChild(el);
        return el;
    },

    /**
     * コントローラ・キー：長い手紙は、本文を選んで上下で読む。
     *   一覧で右（または決定で開いた時）→ 本文へ。上下で送り、下まで読んだら「受け取る」へ。左・取消で一覧へ戻る
     */
    navHandle(action) {
        const btns = MenuNav.buttonsOf('mailBox'), cur = btns[MenuNav.focus], detail = document.querySelector('#mail-box .mail-detail');
        if (!cur || !detail) return false;
        const go = el => { const i = MenuNav.buttonsOf('mailBox').indexOf(el); if (i < 0) return false; MenuNav.focus = i; MenuNav.paintButtons(MenuNav.buttonsOf('mailBox')); return true; };
        const long = () => detail.classList.contains('long'), claim = () => detail.querySelector('.mail-claim:not(:disabled)');
        if (cur === detail) {
            if (action === 'left' || action === 'cancel') return go(document.querySelector('#mail-box .mail-item.active'));
            if (MenuNav.scrollBox('#mail-box .mail-detail', action)) return true;
            if (action === 'down' && claim()) return go(claim());
            if (action === 'up') return go(document.querySelector('#mail-box .mail-close'));
            return true;
        }
        if (!MenuNav.showsButtonFocus()) return MenuNav.scrollBox('#mail-box .mail-detail', action);
        if (cur.classList.contains('mail-item')) {
            if (action === 'right' && long()) return go(detail);
            if (action === 'confirm') { cur.click(); if (!(long() && go(detail))) go(document.querySelector('#mail-box .mail-item.active')); return true; }
        }
        if (cur.classList.contains('mail-claim')) {
            if (action === 'up' && long()) return go(detail);
            if (action === 'left') return go(document.querySelector('#mail-box .mail-item.active'));
            if (action === 'confirm') { cur.click(); if (!(long() && go(detail))) go(document.querySelector('#mail-box .mail-item.active')); return true; }
        }
        return false;
    },

    markRead(id) {
        const s = this.state();
        if (!s.read.includes(id)) { s.read.push(id); this.save(); }
        this.paintBadge();
    },

    render() {
        const el = document.getElementById('mail-box');
        if (!el) return;
        const list = el.querySelector('.mail-list');
        const detail = el.querySelector('.mail-detail');
        const fmt = d => d ? `${d.getMonth() + 1}/${d.getDate()}` : '';
        if (!this.list.length) {
            list.innerHTML = '';
            detail.innerHTML = '<div class="mail-empty">お手紙はまだありません</div>';
        } else {
            list.innerHTML = this.list.map(m => {
                const gift = this.hasGift(m) ? `<span class="mail-gift${this.isClaimed(m) ? ' done' : ''}" title="プレゼント"></span>` : '';
                return `<button class="mail-item${m.id === this.current ? ' active' : ''}${this.isRead(m) ? '' : ' unread'}${this.hasGift(m) && this.isClaimed(m) ? ' claimed' : ''}" data-id="${this.esc(m.id)}">
                    ${gift}<span class="mail-item-title">${this.esc(m.title)}</span><span class="mail-item-date">${fmt(m.date)}</span></button>`;
            }).join('');
            list.querySelectorAll('.mail-item').forEach(b => {
                b.onclick = () => { this.current = b.dataset.id; this.markRead(this.current); this.render(); detail.scrollTop = 0; };
            });
            const m = this.list.find(x => x.id === this.current) || this.list[0];
            const gifts = [];
            if (m.dc) gifts.push(`<div class="mail-gift-row"><span class="dc-mark" aria-label="DC"></span><span class="mail-gift-name">ドスコイン</span>×${m.dc.toLocaleString('ja-JP')}</div>`);
            if (m.moto) gifts.push(`<div class="mail-gift-row"><span class="gc-moto-icon"></span><span class="mail-gift-name">ちゃんこの素</span>×${m.moto.toLocaleString('ja-JP')}</div>`);
            if (m.goods) {
                const it = this.goodsItem(m.goods);
                gifts.push(`<div class="mail-gift-row">${it && it.img ? `<img class="mail-goods-img" src="${this.esc(it.img)}" alt="">` : ''}${it ? this.esc(it.name) : '景品'}</div>`);
            }
            const claimed = this.isClaimed(m);
            detail.innerHTML = `<div class="mail-d-title">${this.esc(m.title)}</div>
                <div class="mail-d-date">${m.date ? `${m.date.getFullYear()}年${m.date.getMonth() + 1}月${m.date.getDate()}日` : ''}</div>
                <div class="mail-d-text">${this.fill(this.esc(m.body).replace(/\n/g, '<br>'))}</div>
                ${gifts.length ? `<div class="mail-gifts"><div class="mail-gifts-head">プレゼント</div>${gifts.join('')}
                  <button class="btn mail-claim" type="button"${claimed ? ' disabled' : ''}>${claimed ? '受け取り済み' : '受け取る'}</button></div>` : ''}`;
            const claimBtn = detail.querySelector('.mail-claim');
            if (claimBtn && !claimed) claimBtn.onclick = () => { this.claim(m); this.render(); };
        }
        this.markLong();
    },

    /** プレゼントを受け取る（1通ごとに1回だけ） */
    claim(m, quiet = false) {
        if (!this.hasGift(m) || this.isClaimed(m)) return false;
        const s = this.state();
        s.claimed.push(m.id);
        if (!s.read.includes(m.id)) s.read.push(m.id);
        this.save();
        if (m.dc && typeof DosuCoin !== 'undefined') {
            if (quiet) { DosuCoin.state().balance += m.dc; DosuCoin.save(); } else DosuCoin.add(m.dc, 'お手紙');
        }
        if (m.moto && typeof Gachanko !== 'undefined') { Gachanko.state().moto += m.moto; Gachanko.save(); }
        const it = this.goodsItem(m.goods);
        if (it && typeof Dressing !== 'undefined') Dressing.grant(it.id);
        if (typeof AppHeader !== 'undefined') AppHeader.refresh();
        this.paintBadge();
        return true;
    }
};
window.Mail = Mail;
window.addEventListener('load', () => { Mail.paintBadge(); Mail.load(); });
