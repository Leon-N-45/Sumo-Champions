/**
 * shusse_menu.js
 * 出世街道の稽古場のメニュー（稽古・巡業・休養・道具・システム）と、道具（js/room/shusse_stage.js の続き。最後に読む）。
 *
 *   稽古：6種の札を開く。巡業・休養：そのまま行動する。行動は1年に1回で、済むと「本場所へ」が出る
 *   道具：行動の数に入らず、いつでも使える。勝ち越し・優勝・巡業でもらう（1種類 ITEM_MAX 個まで）
 *   システム：番付・設定・記録してやめる。本場所の画面からも開ける。戻るボタンの代わり
 */
Object.assign(Shusse, {
    menu: '',            // 開いている物 ''／keiko／items／system
    ITEM_MAX: 9,
    ITEMS: {
        shippu: { name: '湿布', eff: '疲労 −−', fat: -35 },
        nuri: { name: '塗り薬', eff: '軽いケガ 回復', heal: true },
        geta: { name: '鉄下駄', eff: '次の稽古 ＋＋', boost: 1.5 },
        chanko: { name: '特製ちゃんこ', gain: { stamina: 7, power: 6 } },
        eizo: { name: '名勝負の映像', gain: { tech: 8, reversal: 3 } },
        mamori: { name: '必勝のお守り', eff: '場所中 ケガなし', guard: true }
    },
    TOUR_ITEM_RATE: 0.4,
    items(sv = this.cur) { return sv.items || (sv.items = { shippu: 1, geta: 1 }); },
    /** 道具を1つもらう（もらった道具のIDを返す） */
    addItem() {
        const its = this.items(), ids = Object.keys(this.ITEMS);
        const id = ids[Math.floor(Math.random() * ids.length)];
        its[id] = Math.min(this.ITEM_MAX, (its[id] || 0) + 1);
        return id;
    },
    /** 巡業のみやげ（知らせに足す文） */
    tourItem() { return Math.random() < this.TOUR_ITEM_RATE ? `　「${this.ITEMS[this.addItem()].name}」をもらった！` : ''; },
    canUse(id, sv = this.cur) {
        const I = this.ITEMS[id];
        if (!this.items(sv)[id]) return false;
        if (I.fat) return (sv.fatigue || 0) > 0;
        if (I.heal) return !!sv.injury && sv.injury.kind === 'light';
        if (I.boost) return !this.acted(sv) && !sv.boost;
        if (I.guard) return !sv.guard;
        return Object.keys(I.gain).some(k => sv.deshi.stats[k] < 10);
    },
    useItem(id) {
        const sv = this.cur, I = this.ITEMS[id];
        if (!this.canUse(id)) return;
        this.items()[id]--;
        let out = I.eff;
        if (I.fat) this.addFatigue(I.fat);
        if (I.heal) sv.injury = null;
        if (I.boost) sv.boost = I.boost;
        if (I.guard) sv.guard = true;
        if (I.gain) out = this.applyGain(I.gain);
        this.msg = `${I.name}：${out}`;
        this.menu = '';
        this.saveCur();
        this.render();
    },

    // ---------------------------------------------------------------
    // 画面
    // ---------------------------------------------------------------
    menuFoot(sv, off) {
        const dis = off ? ' disabled' : '';
        const tile = (id, name, cls = '') => `<button class="st-menu st-menu-${id} ${cls}" data-m="${id}" type="button"${dis}>${name}</button>`;
        if (this.menu === 'keiko' && !this.acted(sv)) {
            const hot = this.season(sv) === 1 ? 10 : 0;
            return `<div class="st-cmds">${this.KEIKO.map(K => `<button class="ss-cmd st-cmd" data-id="${K.id}" data-stat="${Object.keys(K.gain)[0]}" type="button"${dis}><b>${K.name}</b>${Object.entries(this.keikoGain(K)).map(([k, n]) => `<span>${this.STAT_NAMES[k]}<u>${this.plus(n)}</u></span>`).join('')}<em>疲労 ${K.fat + hot >= 35 ? '＋＋' : '＋'}</em></button>`).join('')}${tile('close', 'やめる')}</div>`;
        }
        if (this.acted(sv)) return `<div class="st-menus done"><button class="st-choice ss-to-basho" type="button"${dis}>本場所へ</button>${tile('items', '道具')}${tile('system', 'システム')}</div>`;
        return `<div class="st-menus">${tile('keiko', '稽古')}${tile('tour', '巡業')}${tile('rest', '休養')}${tile('items', '道具')}${tile('system', 'システム')}</div>`;
    },
    /** 場面の上に重ねる窓（道具・システム） */
    menuOver(sv) {
        if (this.menu === 'items') {
            const own = Object.keys(this.ITEMS).filter(id => this.items(sv)[id] > 0);
            return `<div class="st-over"><div class="st-win"><div class="st-win-head">道具</div>${own.length ? own.map(id => {
                const I = this.ITEMS[id];
                const eff = I.eff || Object.entries(I.gain).map(([k, n]) => `${this.STAT_NAMES[k]} ${this.plus(n)}`).join('　');
                return `<button class="st-item" data-id="${id}" type="button"${this.canUse(id) ? '' : ' disabled'}><b>${I.name}</b><span>${eff}</span><i>×${this.items(sv)[id]}</i></button>`;
            }).join('') : '<div class="st-win-none">道具がない</div>'}</div><button class="btn st-mates-close" type="button">閉じる</button></div>`;
        }
        if (this.menu === 'system') return `<div class="st-over"><div class="st-win sys"><div class="st-win-head">システム</div>
                <button class="st-sysbtn" data-s="banzuke" type="button">番付</button>
                <button class="st-sysbtn" data-s="settings" type="button">設定</button>
                <button class="st-sysbtn" data-s="quit" type="button">記録してやめる</button></div><button class="btn st-mates-close" type="button">閉じる</button></div>`;
        return '';
    },
    setMenu(m) { if (this.busy) return; this.menu = m; this.render(); },
    /** 取消：開いている物を閉じる。何も開いていなければシステムを開く */
    menuBack() {
        if (this.busy || this.meet || this.ev || this.autoRun) return;
        if (this.matesOpen) { this.matesOpen = false; this.render(); return; }
        if (this.view === 'basho' && !this.menu && !document.querySelector('#shusse-screen .st-sys')) return;
        this.setMenu(this.menu ? '' : 'system');
    },
    wireMenu(body) {
        const all = (s, fn) => body.querySelectorAll(s).forEach(fn), q = s => body.querySelector(s);
        all('.st-menu', b => {
            b.onclick = () => {
                const m = b.dataset.m;
                if (m === 'rest') this.act('rest', '疲労回復', () => this.doRest());
                else if (m === 'tour') this.act('suriashi', '巡業へ', () => this.doTour());
                else this.setMenu(m === 'close' ? '' : m);
            };
        });
        all('.st-item', b => { b.onclick = () => this.useItem(b.dataset.id); });
        all('.st-sysbtn', b => {
            b.onclick = () => {
                if (b.dataset.s === 'banzuke') this.go('banzuke');
                else if (b.dataset.s === 'settings') settings.openMenu();
                else this.quitRun();
            };
        });
        if (q('.st-sys')) q('.st-sys').onclick = () => this.setMenu('system');
        if (q('.st-mates-close')) q('.st-mates-close').onclick = () => { this.matesOpen = false; this.setMenu(''); };
        const go = q('.ss-to-basho:not(.ss-next-year)');
        if (go) go.onclick = () => { this.msg = ''; this.startBasho(); this.go('basho'); };
    }
});
// 本場所の画面にもシステムを付ける。行動が済んだら稽古の札を閉じる
{
    const wire = Shusse.wire_basho;
    Shusse.wire_basho = function (body) { wire.call(this, body); this.wireMenu(body); };
    const end = Shusse.endTurn;
    Shusse.endTurn = function (heavy) { this.menu = ''; end.call(this, heavy); };
}
