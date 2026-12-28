/**
 * shusse_meikan.js
 * 出世街道の引退の後：力士名鑑と出世力士の登録（js/room/shusse.js の続き。Shusse に足す）。
 *
 *   力士名鑑：引退した力士の記録（この端末に保存。KEY。引継ぎでも運ぶ）
 *     四股名・最高位・通算成績・優勝（段ごと）・最後の能力とギノウ・仲間・引退の理由と年齢・難易度・呼び名
 *     顔は名鑑に写さず、入門の新弟子の顔を見に行く（出世力士として登録すれば、その顔が残る）
 *   呼び名：横綱は「第○代横綱」（名鑑の中で何人目か）、大関は幕内優勝ありで「名大関」・なしで「大関」、
 *     関脇・小結は「三役力士」、前頭は「幕内力士」、十両は「関取」、幕下は「幕下の星」
 *   出世力士：新弟子の空き枠か、今いる新弟子に上書きして登録する。強さ50の上限から外れ、
 *     出世街道で上げた強さまで使える（js/room/custom_rikishi.js の limitOf）。ギノウは付けていた仲間の物
 */
Object.assign(Shusse, {
    MEIKAN_KEY: 'sumocham-shusse-meikan',

    meikan() {
        try { const l = JSON.parse(localStorage.getItem(this.MEIKAN_KEY) || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; }
    },
    saveMeikan(list) { try { localStorage.setItem(this.MEIKAN_KEY, JSON.stringify(list)); } catch (e) { console.warn('力士名鑑を保存できませんでした', e); } },

    /** 呼び名 */
    titleOf(best, yushoMakuuchi, yokozunaNo) {
        const r = String(best);
        if (r.startsWith('横綱')) return `第${yokozunaNo}代横綱`;
        if (r.startsWith('大関')) return yushoMakuuchi ? '名大関' : '大関';
        if (/^(関脇|小結)/.test(r)) return '三役力士';
        if (r.startsWith('前頭')) return '幕内力士';
        if (r.startsWith('十両')) return '関取';
        return '幕下の星';
    },
    /** 引退した力士を名鑑に残す（一度だけ） */
    recordMeikan(sv = this.cur) {
        if (!sv || !sv.retired || sv.meikanId) return;
        const list = this.meikan();
        const ranks = sv.history.map(h => h.rank).concat([this.myRank(sv)]);
        const best = ranks.reduce((m, r) => this.rankValue(r) < this.rankValue(m) ? r : m, ranks[0]);
        const yusho = { 幕内: 0, 十両: 0, 幕下: 0 };
        sv.history.forEach(h => { if (h.yusho) yusho[this.divOf(h.rank)]++; });
        const yokoNo = list.filter(e => String(e.best).startsWith('横綱')).length + 1;
        const e = {
            id: 'm' + Date.now().toString(36),
            at: Date.now(),
            name: sv.deshi.name, src: sv.deshi.src, level: sv.level,
            best, title: this.titleOf(best, yusho['幕内'], yokoNo),
            w: sv.history.reduce((s, h) => s + h.w, 0), l: sv.history.reduce((s, h) => s + h.l, 0),
            basho: sv.history.length, yusho,
            stats: { ...sv.deshi.stats }, strength: calcStrength(sv.deshi.stats),
            skill: sv.skill ? this.skillName(sv.skill) : '', skillId: sv.skill ? this.charData(sv.skill)?.id ?? null : null,
            mates: (sv.mates || []).map(k => this.nameOf(k)),
            reason: sv.retired, age: this.ageOf(sv)
        };
        list.push(e);
        this.saveMeikan(list);
        sv.meikanId = e.id;
        this.saveCur();
    },

    // ---------------------------------------------------------------
    // 出世力士の登録
    // ---------------------------------------------------------------
    regTarget: null,      // 上書きする新弟子のID（'new'＝空き枠）
    registerTo(target) {
        const sv = this.cur;
        const e = this.meikan().find(x => x.id === sv.meikanId);
        const list = CustomRikishi.load();
        const src = list.find(r => r.id === sv.deshi.src);
        if (!e || !src) { this.msg = '元の新弟子（顔）が見つからないので登録できない'; this.render(); return; }
        const mate = e.skillId != null ? (RIKISHI_DATA.find(d => d.id === e.skillId) || null) : null;
        const genekiSkill = mate && mate.category === '現役' && CustomRikishi.skillSources().some(d => d.id === mate.id);
        const rec = {
            ...src,
            v: CustomRikishi.VERSION,
            id: target === 'new' ? CustomRikishi.nextId(list) : target,
            name: sv.deshi.name,
            skillFrom: genekiSkill ? mate.id : null,
            shusse: true, shusseMax: e.strength,
            shusseSkill: mate && !genekiSkill ? mate.id : null,
            shusseInfo: { title: e.title, best: e.best, meikanId: e.id },
            updated: new Date().toISOString()
        };
        STAT_KEYS.forEach(k => { rec[k] = (e.stats && e.stats[k]) || sv.deshi.stats[k]; });   // 名鑑に残した最後の能力
        const i = list.findIndex(r => r.id === rec.id);
        if (i >= 0) list[i] = rec; else list.push(rec);
        if (!CustomRikishi.saveAll(list)) { this.msg = '保存できませんでした'; this.render(); return; }
        CustomRikishi.injectAll();
        sv.registered = rec.id;
        // 名鑑にも、どの枠に入れたかを残す
        const ml = this.meikan(); const me = ml.find(x => x.id === e.id); if (me) { me.registered = rec.id; this.saveMeikan(ml); }
        this.saveCur();
        this.regTarget = null;
        this.msg = `${rec.name}を出世力士として登録した`;
        this.go('retired');
    },

    // ---------------------------------------------------------------
    // 画面
    // ---------------------------------------------------------------
    html_retired() {
        const sv = this.cur;
        this.recordMeikan(sv);
        const e = this.meikan().find(x => x.id === sv.meikanId) || {};
        const ys = Object.entries(e.yusho || {}).filter(([, n]) => n).map(([d, n]) => `${d}優勝${n}回`).join('・') || '優勝なし';
        return `<div class="ss-hp">
            <div class="ss-hp-me">
                ${this.faceHtml(this.faceOf('player'), 'ss-hp-face')}
                <div class="ss-hp-title">${this.esc(e.title || '')}</div>
                <div class="ss-hp-name">${this.esc(sv.deshi.name)}</div>
                <div class="ss-hp-dir down">引退</div>
                <div class="ss-hp-rec">${this.esc(sv.retired)}（${e.age}歳）</div>
                <div class="ss-hp-move"><span>最高位</span><b>${this.esc(e.best || '')}</b></div>
                <div class="ss-hp-rec">通算 ${e.w}勝${e.l}敗・${ys}・${e.basho}場所・強さ ${e.strength}</div>
                <div class="ss-msg">${this.esc(this.msg)}</div>
                <div class="ss-ret-btns">
                    ${sv.registered ? '<span class="ss-ret-done">出世力士に登録済み</span>' : '<button class="btn ss-act ss-reg" type="button">出世力士として登録</button>'}
                    <button class="btn ss-act ss-to-meikan" type="button">力士名鑑</button>
                </div>
            </div>
            ${this.lastHtml(sv)}
        </div>`;
    },
    wire_retired(body) {
        const q = s => body.querySelector(s);
        if (q('.ss-reg')) q('.ss-reg').onclick = () => { this.msg = ''; this.regTarget = null; this.go('register'); };
        q('.ss-to-meikan').onclick = () => { this.msg = ''; this.meikanFrom = 'retired'; this.go('meikan'); };
    },

    html_register() {
        const sv = this.cur;
        const list = CustomRikishi.load();
        const free = CustomRikishi.slotCount() - list.length;
        const cards = list.map(r => {
            const st = {}; STAT_KEYS.forEach(k => { st[k] = clampInt(r[k], 1, 10, 3); });
            return { id: r.id, face: IconFace.path(r.face), name: r.name, str: calcStrength(st), shusse: !!r.shusse, self: r.id === sv.deshi.src };
        });
        return `<div class="ss-note-top">${this.regTarget !== null && this.regTarget !== 'new' ? '上書きすると元に戻せない' : ''}&nbsp;</div>
            <div class="ss-deshi">${free > 0 ? `<button class="ss-dcard ss-reg-slot${this.regTarget === 'new' ? ' active' : ''}" data-id="new" type="button"><span class="ss-face ss-face-none ss-dcard-face"></span><span class="ss-dcard-name">空き枠</span><span class="ss-dcard-type">新しく足す</span></button>` : ''}
            ${cards.map(c => `<button class="ss-dcard ss-reg-slot${String(this.regTarget) === String(c.id) ? ' active' : ''}" data-id="${c.id}" type="button">
                ${this.faceHtml(c.face, 'ss-dcard-face')}<span class="ss-dcard-name">${this.esc(c.name)}</span>
                <span class="ss-dcard-type">${c.self ? '入門の時の姿' : c.shusse ? '出世力士' : '新弟子'}</span><span class="ss-dcard-str">強さ <b>${c.str}</b></span></button>`).join('')}</div>
            ${free <= 0 && !cards.length ? '<div class="ss-none">新弟子の枠がない</div>' : ''}
            <div class="ss-msg">${this.esc(this.msg)}</div>
            <div class="ss-foot"><button class="btn ss-reg-go" type="button"${this.regTarget === null ? ' disabled' : ''}>${this.regTarget === null ? '枠を選ぶ' : this.regTarget === 'new' ? '空き枠に登録する' : '上書きして登録する'}</button></div>`;
    },
    wire_register(body) {
        body.querySelectorAll('.ss-reg-slot').forEach(b => {
            b.onclick = () => { const id = b.dataset.id === 'new' ? 'new' : +b.dataset.id; this.regTarget = id; this.render(); };
        });
        body.querySelector('.ss-reg-go').onclick = () => { if (this.regTarget !== null) this.registerTo(this.regTarget); };
    },

    meikanFrom: 'top',
    html_meikan() {
        const list = this.meikan().slice().reverse();
        if (!list.length) return '<div class="ss-none">まだ誰もいない</div>';
        const deshi = this.deshiList();
        return `<div class="ss-meikan">${list.map(e => {
            const r = deshi.find(x => x.id === (e.registered || e.src));
            const ys = Object.entries(e.yusho || {}).filter(([, n]) => n).map(([d, n]) => `${d}優勝${n}`).join('・');
            return `<div class="ss-mk">
                ${this.faceHtml(r && r.face ? IconFace.path(r.face) : '', 'ss-mk-face')}
                <div class="ss-mk-text">
                    <div class="ss-mk-title">${this.esc(e.title)}${e.registered ? '<span class="ss-mk-reg">出世力士</span>' : ''}</div>
                    <div class="ss-mk-name">${this.esc(e.name)}</div>
                    <div class="ss-mk-line">最高位 ${this.esc(e.best)}・${e.w}勝${e.l}敗${ys ? '・' + ys : ''}</div>
                    <div class="ss-mk-line">強さ ${e.strength}・${STAT_KEYS.map(k => e.stats[k]).join('/')}${e.skill ? '・ギノウ「' + this.esc(e.skill) + '」' : ''}</div>
                    <div class="ss-mk-line small">${this.esc(e.reason)}（${e.age}歳）・${this.esc(e.level)}・仲間 ${this.esc((e.mates || []).join('、') || 'なし')}</div>
                </div></div>`;
        }).join('')}</div>`;
    },
    wire_meikan() {}
});
