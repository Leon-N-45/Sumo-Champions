/**
 * cloud_save.js
 * セーブの写しを仲介サーバー（server/signaling の /rank/sync）へ送り、スモチャン管理部屋（kanri/）からの頼みを受け取る。
 *
 *   送る物：ドスコイン・ちゃんこの素・持ち物（ガチャんこの景品）・入門した力士（顔の絵ごと。変わった時だけ）
 *     ゲームを開いた時・セーブが変わった時（30秒まとめて）・画面を閉じる時 に送る（人が増えても無料の枠に収まるよう、回数は少なく）
 *   受け取る物：管理部屋で野口さんが決めた「ドスコインを足す」「持ち物を渡す・取り上げる」など。
 *     受け取ったらこの端末のセーブに当て、次に送る時に「済んだ」と知らせる（同じ頼みを2回当てないよう番号を覚えておく）
 *   アカウント停止（管理部屋の論理削除）：止められていたら覚えておき、遠隔に入れない（js/online/online.js）
 *
 *   遠征ID（Online の sumochamp_player）を使う。まだ無ければここで作る（部屋名は遠隔に入った時に決める）
 *   引継ぎ：コードを出すと、この端末のセーブ（TRANSFER_KEYS）を全部預ける。新しい端末でコードを入れると受け取り、
 *     前の端末は次につながった時に「引き継がれた」と分かって、自分のデータを消す（同じ物が2つにならないように）
 *
 *   ずっと使える引継ぎコード（keep）：部屋名を登録した人に、サーバーが1人1つ出す（期限なし。受け取る時に、サーバーにある最後のセーブを渡す）。
 *     お手紙（KEEP_MAIL）で届け、設定の「データの引継ぎ」でも見られる。一度使うと、新しい端末で新しいコードに変わる
 *
 *   手元で試す時（localhost）は送らない（本物の名簿に試しの人を作らないように）。
 *   ?cloudtest=http://localhost:8787 を付けると、その試しのサーバー（wrangler dev）へ送る
 */
const CloudSave = {
    KEY: 'sumocham-cloud',             // { applied:[済んだ頼みの番号], ack:[まだ知らせていない番号], banned, charsHash }
    DELAY_MS: 30000,                   // セーブが変わってから送るまで（続けて変わっても1回にまとめる）
    // 引継ぎで運ぶ物（この端末の遊んだ記録。音量・キーの設定など端末ごとの物は運ばない）
    TRANSFER_KEYS: ['sumocham-dosucoin', 'sumocham-gachanko', 'sumocham_dressing_v2', 'sumochamp_custom_rikishi',
        'sumocham-keiko', 'sumocham-mail', 'sumocham-header-ranks', 'sumocham-terms', 'sumocham-shogo', 'sumocham-shusse', 'sumocham-shusse-meikan'],

    // 引継ぎコードのお知らせ（js/room/mail.js の addLocal で届ける。{引継ぎコード} は出す時に今のコードに置き換わる）
    KEEP_MAIL: {
        id: 'local:keep-code',
        title: '引継ぎコードのお知らせ',
        body: '部屋名の登録ありがとうございます。\n'
            + '機種を変える時などに、ドスコイン・ちゃんこの素・持ち物・入門した力士・部屋名・番付を別の端末へ移すための「引継ぎコード」をお送りします。\n\n'
            + '引継ぎコード\n{引継ぎコード}\n\n'
            + '新しい端末で「設定 → データの引継ぎ → この端末へ受け取る」から入れてください。\n'
            + 'このコードは、設定の「データの引継ぎ」からもいつでも確かめられます。\n\n'
            + 'コードを知っている人は、あなたのデータを持って行けてしまいます。人には教えないでください。\n'
            + '一度使うと、新しいコードに変わります。'
    },

    get on() {
        if (typeof ONLINE_SIGNAL_URL === 'undefined' || window.CARD_ONLY) return false;
        if (/[?&]cardview\b/.test(location.search)) return false;
        return !this.local || !!this.testUrl;
    },
    get local() { return ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname); },
    get testUrl() { const m = location.search.match(/[?&]cloudtest=(http:\/\/(?:localhost|127\.0\.0\.1):\d+)/); return this.local && m ? m[1] : ''; },
    /** 送り先（手元の試しの時は試しのサーバー） */
    get url() { return this.testUrl || ONLINE_SIGNAL_URL; },

    st() {
        let s = null;
        try { s = JSON.parse(localStorage.getItem(this.KEY) || 'null'); } catch (e) { s = null; }
        if (!s || typeof s !== 'object') s = {};
        if (!Array.isArray(s.applied)) s.applied = [];
        if (!Array.isArray(s.ack)) s.ack = [];
        return s;
    },
    put(s) { try { localStorage.setItem(this.KEY, JSON.stringify(s)); } catch (e) { /* 覚えられなくても遊べる */ } },

    /** 止められているか（最後に聞いた時の答え） */
    get banned() { return !!this.st().banned; },

    /** 遠征ID（無ければ作る。Online.ensurePlayer と同じ形） */
    player() {
        let p = null;
        try { p = JSON.parse(localStorage.getItem('sumochamp_player') || 'null'); } catch (e) { p = null; }
        if (!p || !p.id || !p.secret) {
            const hex = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, '0')).join('');
            p = Object.assign(p || {}, { id: hex(16), secret: hex(16), name: (p && p.name) || '' });
            try { localStorage.setItem('sumochamp_player', JSON.stringify(p)); } catch (e) { /* 次に作る */ }
            if (typeof Online !== 'undefined') Online.player = p;
        }
        return p;
    },

    /** 送るセーブ（入門した力士は別） */
    snapshot() {
        const dc = typeof DosuCoin !== 'undefined' ? DosuCoin.state() : {};
        const gc = typeof Gachanko !== 'undefined' ? Gachanko.state() : {};
        const dr = typeof Dressing !== 'undefined' ? Dressing.state() : {};
        const chars = typeof CustomRikishi !== 'undefined' ? CustomRikishi.load() : [];
        return {
            v: 1,
            dc: Number(dc.balance) || 0, moto: Number(gc.moto) || 0, pulls: Number(gc.pulls) || 0,
            owned: Array.isArray(dr.owned) ? dr.owned.slice() : [],
            slots: Number.isFinite(dc.slots) ? dc.slots : null,
            charCount: chars.length,
            login: dc.login ? { day: dc.login.day, streak: dc.login.streak } : null
        };
    },

    hash(text) { let h = 0; for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0; return String(h); },

    soon() {
        if (!this.on) return;
        clearTimeout(this._t);
        this._t = setTimeout(() => this.sync(), this.DELAY_MS);
    },

    async sync(opts = {}) {
        if (this._frozen) return;
        if (!this.on || this._busy) { if (this._busy) this._again = true; return; }
        this._busy = true;
        try {
            const p = this.player(), s = this.st();
            const body = { id: p.id, secret: p.secret, save: this.snapshot(), ack: s.ack.slice() };
            // 入門した力士は、変わった時か、サーバーがまだ持っていない時だけ送る（顔の絵が大きいので）
            const chars = typeof CustomRikishi !== 'undefined' ? CustomRikishi.load() : [];
            const ch = this.hash(JSON.stringify(chars));
            if (ch !== s.charsHash || this._needChars) body.chars = chars;
            // 復旧用のセーブそのもの（入門した力士・遠征の合言葉は除く）。変わった時か、サーバーがまだ持っていない時だけ送る
            const raw = this.rawSave();
            const rh = this.hash(JSON.stringify(raw));
            if (rh !== s.rawHash || this._needRaw) body.raw = raw;
            const res = await fetch(this.url + '/rank/sync', {
                method: 'POST', body: JSON.stringify(body), keepalive: !!opts.leaving && JSON.stringify(body).length < 60000
            });
            if (res.status === 410) { this.moved(); return; }
            if (!res.ok) return;
            const r = await res.json();
            const s2 = this.st();
            s2.ack = s2.ack.filter(c => !body.ack.includes(c));   // 知らせた分は消す
            if (body.chars) s2.charsHash = ch;
            if (body.raw) s2.rawHash = rh;
            this._needChars = !r.hasChars;
            this._needRaw = !r.hasRaw;
            s2.banned = !!r.banned;
            this.put(s2);
            if (Array.isArray(r.cmds) && r.cmds.length) this.apply(r.cmds);
        } catch (e) { /* つながらない時は次に送る */ }
        finally {
            this._busy = false;
            if (this._again) { this._again = false; this.soon(); }
        }
    },

    /** 管理部屋からの頼みを、この端末のセーブに当てる */
    apply(cmds) {
        const s = this.st();
        let changed = false;
        cmds.forEach(({ cid, op }) => {
            if (s.applied.includes(cid)) { if (!s.ack.includes(cid)) s.ack.push(cid); return; }   // 当て済み（知らせ損ねた）
            try {
                if (op.t === 'dc' && typeof DosuCoin !== 'undefined') {
                    const d = DosuCoin.state(); d.balance = Math.max(0, (Number(d.balance) || 0) + op.add); DosuCoin.save();
                } else if (op.t === 'moto' && typeof Gachanko !== 'undefined') {
                    const g = Gachanko.state(); g.moto = Math.max(0, (Number(g.moto) || 0) + op.add); Gachanko.save();
                } else if (op.t === 'item' && typeof Dressing !== 'undefined') {
                    if (op.on) Dressing.grant(op.item);
                    else { const d = Dressing.state(); d.owned = d.owned.filter(x => x !== op.item); Dressing.save(); }
                }
            } catch (e) { console.warn('管理部屋からの頼みを当てられませんでした', op, e); }
            s.applied.push(cid); s.ack.push(cid); changed = true;
        });
        s.applied = s.applied.slice(-500);
        this.put(s);
        if (changed) {
            try { if (typeof Gachanko !== 'undefined' && Gachanko.refresh) Gachanko.refresh(); } catch (e) { /* 開いていない */ }
            try { if (typeof AppHeader !== 'undefined') AppHeader.refresh(); } catch (e) { /* 無い */ }
            this.soon();   // 当てた後のセーブと「済んだ」を送る
        }
    },

    /** 止められている時の知らせ（遠隔に入ろうとした時） */
    notice() {
        let el = document.getElementById('cloud-banned');
        if (!el) {
            el = document.createElement('div');
            el.id = 'cloud-banned';
            el.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:99999;max-width:80vw;padding:18px 24px;'
                + 'background:#fff;color:#2b1d0e;border:4px solid #2b1d0e;border-radius:12px;font-weight:800;text-align:center;line-height:1.6;';
            document.body.appendChild(el);
        }
        el.textContent = 'このアカウントは止められているため、遠隔は使えません。';
        el.style.display = 'block';
        clearTimeout(this._nt);
        this._nt = setTimeout(() => { el.style.display = 'none'; }, 3500);
    },

    start() {
        if (!this.on) return;
        // セーブが変わったら送る（それぞれの save の後に）
        const hook = (obj, fn) => { if (obj && typeof obj[fn] === 'function') { const f = obj[fn]; obj[fn] = function (...a) { const r = f.apply(this, a); CloudSave.soon(); return r; }; } };
        if (typeof DosuCoin !== 'undefined') hook(DosuCoin, 'save');
        if (typeof Gachanko !== 'undefined') hook(Gachanko, 'save');
        if (typeof Dressing !== 'undefined') hook(Dressing, 'save');
        if (typeof CustomRikishi !== 'undefined') hook(CustomRikishi, 'saveAll');
        setTimeout(() => this.sync().then(() => this.keepMail()), 3000);
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) { if (this._t) { clearTimeout(this._t); this._t = null; this.sync({ leaving: true }); } }
            else this.sync();
        });
    },

    // ---------------------------------------------------------------
    // 引継ぎ
    // ---------------------------------------------------------------
    /** 復旧用に預けるセーブ（引継ぎで運ぶ物のうち、入門した力士は chars で別に送るので除く） */
    rawSave() {
        const out = {};
        this.TRANSFER_KEYS.forEach(k => { if (k === 'sumochamp_custom_rikishi') return; const v = localStorage.getItem(k); if (v !== null) out[k] = v; });
        return out;
    },

    // ---------------------------------------------------------------
    // ずっと使える引継ぎコード
    // ---------------------------------------------------------------
    get registered() { const p = this.player(); return !!(p.registered && p.name); },
    /** 覚えている引継ぎコード（つながらない時もこれを出す） */
    get keepCode() { return this.st().keep || ''; },
    fmtCode(c) { return String(c || '').replace(/(.{4})(?=.)/g, '$1-'); },

    /** サーバーから引継ぎコードをもらって覚える（部屋名を登録していなければ出さない） */
    async fetchKeep() {
        if (!this.on || this._frozen || !this.registered) return this.keepCode;
        try {
            const p = this.player();
            const res = await fetch(this.url + '/rank/transfer/keep', { method: 'POST', body: JSON.stringify({ id: p.id, secret: p.secret }) });
            const r = await res.json().catch(() => ({}));
            if (res.ok && r.code) { const s = this.st(); if (s.keep !== r.code) { s.keep = r.code; this.put(s); } }
        } catch (e) { /* つながらない時は覚えている物 */ }
        return this.keepCode;
    },

    /** 引継ぎコードをもらい、まだならお手紙で届ける（開いた時・部屋名を登録した時） */
    async keepMail() {
        const c = await this.fetchKeep();
        if (!c || typeof Mail === 'undefined' || !Mail.addLocal) return;
        if (!Mail.addLocal(this.KEEP_MAIL) && Mail.isOpen()) Mail.render();   // 届いている時は、コードが変わった分を描き直す
    },

    /** 運営に伝える番号（遠征IDの頭8文字。データが消えた時に、これで本人を探す） */
    get shortId() { return this.player().id.slice(0, 8).toUpperCase(); },

    bundle() {
        const out = {};
        this.TRANSFER_KEYS.forEach(k => { const v = localStorage.getItem(k); if (v !== null) out[k] = v; });
        const p = this.player();
        out.sumochamp_player = JSON.stringify({ name: p.name || '', registered: !!p.registered });
        return out;
    },

    /** ほかの端末へ引き継がれた後の、前の端末：遊んだ記録を消して、初めから */
    moved() {
        [...this.TRANSFER_KEYS, 'sumochamp_player', this.KEY].forEach(k => { try { localStorage.removeItem(k); } catch (e) { /* 消せなくても次に */ } });
        this.freeze();
        this.dialog(`<div class="cs-title">データの引継ぎ</div>
            <p>この端末のデータは、ほかの端末へ引き継がれました。<br>この端末は初めからになります。</p>
            <div class="cs-row"><button class="btn cs-close">わかった</button></div>`);
        this._dlg.querySelector('.cs-close').onclick = () => (window.Curtain && Curtain.reloadToMenu ? Curtain.reloadToMenu() : location.reload());   // 幕を閉じたまま読み込んでメニューへ
    },

    /** 引継ぎの窓（設定から開く） */
    openTransfer() {
        if (!this.on) {
            this.dialog('<div class="cs-title">データの引継ぎ</div><p>手元で試している時は使えません。</p><div class="cs-row"><button class="btn cs-close">閉じる</button></div>');
            this._dlg.querySelector('.cs-close').onclick = () => this.closeDialog();
            return;
        }
        // 部屋名を登録した人は、ずっと使える引継ぎコードを見せる（まだの人は、今までどおりその場でコードを出す）
        const reg = this.registered;
        const keepHtml = c => `<div class="cs-keep"><div class="cs-keep-cap">あなたの引継ぎコード</div>
            <div class="cs-code">${c ? this.fmtCode(c) : '…'}</div>
            <small>新しい端末で「この端末へ受け取る」から入れてください。人には教えないでください。一度使うと新しいコードに変わります。</small></div>`;
        this.dialog(`<div class="cs-title">データの引継ぎ</div>
            <p>機種を変える時などに、ドスコイン・ちゃんこの素・持ち物・入門した力士・部屋名・番付を、別の端末へ移せます。</p>
            ${reg ? keepHtml(this.keepCode) : ''}
            <div class="cs-row">${reg ? '' : '<button class="btn cs-issue">この端末から移す<br><small>コードを出す</small></button>'}
            <button class="btn cs-claim">この端末へ受け取る<br><small>コードを入れる</small></button></div>
            ${reg ? '' : '<p class="cs-note"><small>遠征で部屋名を登録すると、いつでも使える引継ぎコードがお手紙で届きます。</small></p>'}
            <div class="cs-row"><button class="btn cs-close">閉じる</button></div>
            <p class="cs-id">あなたの番号：<b>${this.shortId}</b><br><small>データが消えてしまった時は、この番号を運営に伝えると戻せることがあります。控えておいてください。</small></p>`);
        const d = this._dlg;
        d.querySelector('.cs-close').onclick = () => this.closeDialog();
        const iss = d.querySelector('.cs-issue');
        if (iss) iss.onclick = () => this.issue();
        d.querySelector('.cs-claim').onclick = () => this.claimForm();
        if (reg) this.fetchKeep().then(c => {
            const el = this._dlg === d && d.querySelector('.cs-keep .cs-code');
            if (el) el.textContent = c ? this.fmtCode(c) : 'つながった時に出します';
        });
    },

    async issue() {
        this.dialog('<div class="cs-title">データの引継ぎ</div><p>コードを出しています…</p>');
        try {
            await this.sync();   // 先に今のセーブを送っておく
            const p = this.player();
            const res = await fetch(this.url + '/rank/transfer/issue', { method: 'POST', body: JSON.stringify({ id: p.id, secret: p.secret, bundle: this.bundle() }) });
            const r = await res.json().catch(() => ({}));
            if (!res.ok || !r.code) throw new Error(r.error === 'banned' ? 'このアカウントは止められているため、引き継げません' : 'コードを出せませんでした。電波の良い所でもう一度試してください');
            const code = r.code.replace(/(.{4})(?=.)/g, '$1-');
            const until = new Date(r.expires);
            this.dialog(`<div class="cs-title">引継ぎのコード</div>
                <div class="cs-code">${code}</div>
                <p>新しい端末で「設定 → データの引継ぎ → この端末へ受け取る」から入れてください。<br>
                使えるのは1回だけ、${until.getMonth() + 1}月${until.getDate()}日 ${until.getHours()}:${String(until.getMinutes()).padStart(2, '0')} までです。</p>
                <p class="cs-warn">受け取ると、この端末のデータは消えます。<br>コードを出した後にこの端末で遊んだ分は移りません。</p>
                <div class="cs-row"><button class="btn cs-close">閉じる</button></div>`);
            this._dlg.querySelector('.cs-close').onclick = () => this.closeDialog();
        } catch (e) {
            this.dialog(`<div class="cs-title">データの引継ぎ</div><p class="cs-warn"></p><div class="cs-row"><button class="btn cs-close">閉じる</button></div>`);
            this._dlg.querySelector('.cs-warn').textContent = e.message;
            this._dlg.querySelector('.cs-close').onclick = () => this.closeDialog();
        }
    },

    claimForm() {
        this.dialog(`<div class="cs-title">この端末へ受け取る</div>
            <p>前の端末で出したコード、または運営から届いた復旧コード（12文字）を入れてください。</p>
            <input class="cs-in" maxlength="16" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX">
            <p class="cs-warn">受け取ると、この端末で今遊んでいるデータは消え、前の端末のデータに入れ替わります。</p>
            <div class="cs-row"><button class="btn cs-go">受け取る</button><button class="btn cs-close">やめる</button></div>`);
        const d = this._dlg;
        d.querySelector('.cs-close').onclick = () => this.closeDialog();
        d.querySelector('.cs-go').onclick = async () => {
            const code = d.querySelector('.cs-in').value;
            const btn = d.querySelector('.cs-go');
            btn.disabled = true;
            try {
                const res = await fetch(this.url + '/rank/transfer/claim', { method: 'POST', body: JSON.stringify({ code, old: (({ id, secret }) => ({ id, secret }))(this.player()) }) });
                const r = await res.json().catch(() => ({}));
                if (!res.ok || !r.ok) throw new Error(r.error || '受け取れませんでした');
                // この端末の遊んだ記録を、受け取った物に入れ替える（入れ替えた後は、開き直すまで保存させない）
                [...this.TRANSFER_KEYS, this.KEY].forEach(k => localStorage.removeItem(k));
                Object.entries(r.bundle || {}).forEach(([k, v]) => {
                    if (k === 'sumochamp_player' || !this.TRANSFER_KEYS.includes(k) || typeof v !== 'string') return;
                    localStorage.setItem(k, v);
                });
                let pv = {};
                try { pv = JSON.parse((r.bundle || {}).sumochamp_player || '{}'); } catch (e) { pv = {}; }
                localStorage.setItem('sumochamp_player', JSON.stringify({ id: r.id, secret: r.secret, name: r.name || pv.name || '', registered: !!(r.name || pv.registered) }));
                this.freeze();
                this.dialog('<div class="cs-title">受け取りました</div><p>前の端末のデータを受け取りました。<br>ゲームを開き直します。</p><div class="cs-row"><button class="btn cs-close">わかった</button></div>');
                this._dlg.querySelector('.cs-close').onclick = () => (window.Curtain && Curtain.reloadToMenu ? Curtain.reloadToMenu() : location.reload());   // 幕を閉じたまま読み込んでメニューへ
            } catch (e) {
                btn.disabled = false;
                let w = d.querySelector('.cs-err');
                if (!w) { w = document.createElement('p'); w.className = 'cs-warn cs-err'; d.querySelector('.cs-in').after(w); }
                w.textContent = e.message;
            }
        };
    },

    /**
     * 開き直すまで、ゲームに保存させない・送らせない
     *   （ゲームは前のデータを覚えたままなので、何かの拍子に保存すると、消した・入れ替えたデータを書き戻してしまう）
     */
    freeze() {
        this._frozen = true;
        clearTimeout(this._t);
        const keys = [...this.TRANSFER_KEYS, 'sumochamp_player', this.KEY];
        const set = Storage.prototype.setItem;
        Storage.prototype.setItem = function (k, v) { if (this === localStorage && keys.includes(k)) return; return set.call(this, k, v); };
    },

    /** 小さな窓（引継ぎ用） */
    dialog(html) {
        if (!this._dlg) {
            const o = document.createElement('div');
            o.id = 'cloud-dialog';
            o.innerHTML = '<div class="cs-box"></div>';
            document.body.appendChild(o);
            this._dlgWrap = o;
            this._dlg = o.firstChild;
        }
        this._dlg.innerHTML = html;
        this._dlgWrap.style.display = 'flex';
        this._dlgWrap.classList.add('active');
        if (typeof MenuNav !== 'undefined' && MenuNav._navScreen === 'cloudDialog') MenuNav.resetFor('cloudDialog');
    },
    closeDialog() { if (this._dlgWrap) { this._dlgWrap.style.display = 'none'; this._dlgWrap.classList.remove('active'); } }
};
window.CloudSave = CloudSave;
window.addEventListener('load', () => CloudSave.start());
