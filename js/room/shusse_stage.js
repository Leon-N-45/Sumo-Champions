/**
 * shusse_stage.js
 * 出世街道の稽古場の画面と、稽古の合間のできごと（js/room/shusse.js の続き。shusse_action.js の後に読む）。
 *
 *   画面：稽古場の中に自分の力士が立つ。左上に季節・年齢・地位、右に能力・疲労、下に会話の窓とメニュー（稽古・巡業・休養・道具・システム。shusse_menu.js）。
 *     稽古の札にのせると、どの能力がどれだけ伸びるかを能力の欄に出す。選ぶと力士が動いてから結果が出る。
 *     背景は絵を使わず CSS と SVG（窓の外が季節で変わる）。仲間は後ろに並ぶ
 *   巡業：仲間との出会い・地方のできごと・伝説の力士との出会い のどれかが起きる（doTour）
 *   できごと：行動の後 EVENT_RATE で起きる。会話を読んで2つから選ぶ。同じ物は続けて出さない（sv.lastEvent）
 */
Object.assign(Shusse, {
    EVENT_RATE: 0.4,
    // 話す人（顔は、番付に出ていないモブの顔を使う）
    TALKERS: { oyakata: ['親方', '050'], ani: ['兄弟子', '053'], kisha: ['記者', '042'], toko: ['床山', '023'] },
    /** gain：能力の経験値、fat：疲労、heal：軽いケガが治る、say：選んだ後の文 */
    EVENTS: [
        { id: 'mouichiban', who: 'oyakata', text: 'まだ動けるな。もう一番、いくか？',
            a: ['お願いします', { gain: { tech: 8 }, fat: 16, say: '最後の一番で、何かをつかんだ' }], b: ['今日は上がります', { fat: -16, say: '休むのも稽古のうちだ' }] },
        { id: 'chanko', who: 'ani', text: '今日のちゃんこは俺が作った。どうだ、うまいだろう',
            a: ['おかわりする', { gain: { stamina: 7 }, fat: -8, say: '腹いっぱい食べて、体が大きくなった気がする' }], b: ['作り方を習う', { gain: { spirit: 5, reversal: 5 }, say: '味見をしながら、昔の一番の話を聞いた' }] },
        { id: 'kisha', who: 'kisha', text: 'ひと言お願いします。目標は？',
            a: ['横綱です', { gain: { spirit: 7 }, say: '言ったからには、もう引けない' }], b: ['目の前の一番です', { gain: { tech: 6 }, say: '翌朝の新聞に小さく載った' }] },
        { id: 'tokoyama', who: 'toko', text: '肩が張ってるね。無理してるだろう',
            a: ['もんでもらう', { fat: -24, say: '体がすっと軽くなった' }], b: ['髪をきつく結ってもらう', { gain: { spirit: 5 }, say: '背筋が伸びた' }] },
        { id: 'yoru', who: null, text: '夜中に目が覚めた。稽古場には誰もいない',
            a: ['四股を踏む', { gain: { power: 10 }, fat: 13, say: '静かな土俵に、足音だけが響いた' }], b: ['もうひと眠りする', { fat: -24, say: '朝までぐっすり眠った' }] },
        { id: 'sashiire', who: 'ani', text: '後援会から差し入れだ。でかい肉だぞ',
            a: ['遠慮なくいただく', { fat: -24, say: 'うまい。力がわいてきた' }], b: ['みんなで分ける', { gain: { spirit: 5, stamina: 6 }, say: '部屋がにぎやかになった' }] },
        { id: 'ame', who: null, text: '大雨で外の道がぬかるんでいる',
            a: ['走りに行く', { gain: { speed: 9 }, fat: 13, say: '泥だらけになって帰った' }], b: ['昔の取組を見て学ぶ', { gain: { tech: 6 }, say: '足の運びに気づきがあった' }] },
        { id: 'mate', who: 'mate', when: sv => (sv.mates || []).length > 0, text: '出稽古に来たぞ。胸を貸してやろうか',
            a: ['思い切りぶつかる', { mate: 11, fat: 16, say: '何度も転がされたが、手ごたえがあった' }], b: ['こつを聞く', { mate: 6, say: '惜しまず教えてくれた' }] },
        { id: 'makekoshi', who: 'oyakata', when: sv => { const h = sv.history[sv.history.length - 1]; return !!h && h.w < h.l; }, text: '前の場所のことを、まだ考えているのか',
            a: ['悔しいです', { gain: { power: 11 }, fat: 8, say: 'その気持ちを土俵にぶつけた' }], b: ['もう切り替えました', { fat: -24, say: '親方は黙ってうなずいた' }] },
        { id: 'kachikoshi', who: 'ani', when: sv => { const h = sv.history[sv.history.length - 1]; return !!h && h.w >= 10; }, text: '前の場所はよく勝ったな。祝いに行くか',
            a: ['行きましょう', { fat: -24, say: 'よく笑った夜だった' }], b: ['稽古をします', { gain: { reversal: 7, tech: 6 }, say: '勝った時ほど、足元を固める' }] },
        { id: 'chiryo', who: 'toko', when: sv => !!sv.injury && sv.injury.kind === 'light', text: '腕のいい先生を知ってるよ。みてもらうかい？',
            a: ['お願いする', { heal: true, say: 'ケガがすっかり治った' }], b: ['これくらい平気だ', { gain: { spirit: 8 }, say: '痛みをこらえて土俵に立った' }] }
    ],
    // 巡業のできごと
    TOUR_EVENTS: [
        { id: 'chibikko', who: null, text: '巡業先で、ちびっこ相撲の相手を頼まれた。子どもたちが列を作っている',
            a: ['まとめて相手をする', { gain: { stamina: 10, power: 6 }, fat: 16, say: '十人がかりで押されて、笑いながら土俵を割った' }], b: ['四股の踏み方を教える', { gain: { spirit: 10, tech: 5 }, say: '教えるうちに、自分の形も見直せた' }] },
        { id: 'shokkiri', who: 'ani', text: 'しょっきりの相方が腹をこわした。代わりに出てくれないか',
            a: ['引き受ける', { gain: { speed: 8, spirit: 6 }, fat: 10, say: '客席は大笑い。身のこなしもほめられた' }], b: ['裏で支度を手伝う', { gain: { tech: 8, stamina: 5 }, say: '相撲の見せ方を、じっくり学べた' }] },
        { id: 'akushu', who: null, text: '握手会に長い列ができた。応援の声が飛んでくる',
            a: ['最後の一人まで応える', { gain: { spirit: 14 }, fat: 10, say: '「がんばって」のひと言が、胸に残った' }], b: ['早めに切り上げて休む', { fat: -36, say: 'ぐっすり眠って、疲れがとれた' }] },
        { id: 'meibutsu', who: 'toko', text: 'この土地の名物は温泉と牛だってさ。どうする？',
            a: ['温泉につかる', { fat: -50, heal: true, say: '湯につかって、体がほぐれた' }], b: ['牛を食べる', { gain: { power: 10, stamina: 6 }, say: '山のように食べて、力がついた' }] },
        { id: 'jinja', who: null, text: '長い石段の上に、古い神社がある',
            a: ['石段を駆け上がる', { gain: { speed: 11, stamina: 5 }, fat: 16, say: '息を切らして登ると、町が一望できた' }], b: ['手を合わせる', { gain: { spirit: 8, reversal: 6 }, say: '心が静かになった' }] },
        { id: 'tobiiri', who: null, text: '飛び入りの大男が土俵に上がってきた。客席がわいている',
            a: ['受けて立つ', { gain: { reversal: 10, power: 6 }, fat: 16, say: '土俵際でうっちゃった。大きな拍手が起きた' }], b: ['技で軽くいなす', { gain: { tech: 10, speed: 5 }, say: 'ひらりとかわして、客席をうならせた' }] }
    ],
    LEGEND_EVENT: { id: 'legend', who: 'mate', text: 'ほう、いい体をしているな。ひとつ、もんでやろうか',
        a: ['胸を借りる', { mate: 29, fat: 24, say: 'まるで歯が立たない。だが、大きな物をもらった' }], b: ['話を聞く', { gain: { spirit: 10, tech: 8 }, mate: 8, say: '昔の大一番の話に、時を忘れた' }] },

    /** 巡業：仲間との出会い・地方のできごと・伝説の力士との出会い のどれか */
    doTour() {
        const sv = this.cur;
        if (this.acted(sv)) return;
        this.ev = null; this.msg = '';
        const r = Math.random();
        const legends = RIKISHI_DATA.filter(d => d.category === 'レジェンド' && !d.draft && this.entry('c' + d.id));
        if (r < 0.15 && legends.length) {
            this.ev = { e: this.LEGEND_EVENT, open: true, tour: true, mate: 'c' + legends[Math.floor(Math.random() * legends.length)].id };
        } else {
            const c = r < 0.6 ? this.mateCands() : [];
            if (c.length) this.meet = c;
            else {
                const pool = this.TOUR_EVENTS.filter(e => e.id !== sv.lastTour);
                const e = pool[Math.floor(Math.random() * pool.length)];
                sv.lastTour = e.id;
                this.ev = { e, open: true, tour: true, mate: null };
            }
        }
        this.render();
    },
    ev: null,            // 起きたできごと { e, open, mate, tour }
    busy: false,         // 力士が動いている間（続けて押せないように）
    matesOpen: false,

    /** 行動の後（shusse_action.js の endTurn に重ねる）：できごとを起こす */
    rollEvent() {
        const sv = this.cur;
        this.ev = null;
        if (this.noEvent) { this.noEvent = false; return; }
        if (!sv || sv.retired || sv.injuryPending || Math.random() >= this.EVENT_RATE) return;
        const c = this.EVENTS.filter(e => e.id !== sv.lastEvent && (!e.when || e.when(sv)));
        const e = c[Math.floor(Math.random() * c.length)];
        sv.lastEvent = e.id;
        const ms = sv.mates || [];
        this.ev = { e, open: false, mate: e.who === 'mate' ? ms[Math.floor(Math.random() * ms.length)] : null };
    },
    chooseEvent(side) {
        const { e, mate, tour } = this.ev, r = e[side][1];
        const gain = { ...(r.gain || {}) };
        if (r.mate && mate) { const k = this.bestStat(mate); gain[k] = (gain[k] || 0) + r.mate; }
        const out = this.applyGain(gain);
        if (r.fat) this.addFatigue(r.fat);
        if (r.heal && this.cur.injury && this.cur.injury.kind === 'light') this.cur.injury = null;
        this.ev = null;
        this.msg = r.say + (out ? `　${out}` : '') + (tour ? this.tourItem() : '');
        if (tour) { this.noEvent = true; this.endTurn(false); return; }   // 巡業は行動1回。続けて別のできごとは起こさない
        this.saveCur();
        this.render();
    },

    // ---------------------------------------------------------------
    // 画面
    // ---------------------------------------------------------------
    /** 稽古場の背景（板の壁・神棚・窓の外の季節・土俵） */
    roomSvg(s) {
        const sky = ['#cfe6f2', '#7cc3ea', '#f3d9a8', '#b9c7d6'][s];
        const seeded = n => { const x = Math.sin(n * 91.7) * 43758.5; return x - Math.floor(x); };
        const bits = Array.from({ length: 26 }, (_, i) => {
            const x = 90 + seeded(i + 1) * 260, y = 150 + seeded(i + 40) * 170, r = 3 + seeded(i + 80) * 4;
            return s === 0 ? `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * 0.6}" fill="#f6b8c8"/>` : s === 2 ? `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * 0.7}" fill="#c8502a"/>` : s === 3 ? `<circle cx="${x}" cy="${y}" r="${r * 0.7}" fill="#fff"/>` : '';
        }).join('');
        const leaf = ['#f3a9bd', '#3f8a4a', '#cf5a2c', '#eef3f7'][s];
        const planks = Array.from({ length: 13 }, (_, i) => `<path d="M${i * 100} 0V430" stroke="#7a5230" stroke-width="3"/>`).join('');
        return `<svg class="st-room" viewBox="0 0 1200 600" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
            <rect width="1200" height="430" fill="#a8764a"/>${planks}<rect width="1200" height="26" fill="#5d3c22"/><rect y="404" width="1200" height="26" fill="#5d3c22"/>
            <rect x="80" y="140" width="280" height="190" fill="${sky}"/>${s === 1 ? '<circle cx="300" cy="185" r="24" fill="#fff3b0"/>' : ''}
            <path d="M80 330V285Q150 250 220 280T360 268V330Z" fill="${s === 3 ? '#e4ebf0' : '#7d9a6a'}"/>
            <path d="M130 330L142 230" stroke="#5a3b22" stroke-width="10"/><circle cx="142" cy="215" r="38" fill="${leaf}"/><circle cx="112" cy="235" r="24" fill="${leaf}"/><circle cx="172" cy="238" r="26" fill="${leaf}"/>${bits}
            <path d="M80 140H360V330H80ZM220 140V330M80 235H360" fill="none" stroke="#3b2413" stroke-width="9"/>
            <rect x="500" y="92" width="200" height="12" fill="#3b2413"/><path d="M540 92V58H660V92M528 58L600 34L672 58Z" fill="#e8d3a4" stroke="#3b2413" stroke-width="4"/><path d="M510 112Q600 138 690 112" fill="none" stroke="#e9dfc4" stroke-width="9"/>
            <path d="M570 122l-8 26 12-2-6 20M630 122l-8 26 12-2-6 20" fill="none" stroke="#fff" stroke-width="5"/>
            <rect y="430" width="1200" height="170" fill="#c79a63"/><ellipse cx="600" cy="520" rx="430" ry="66" fill="#d8b07a" stroke="#f0dfb4" stroke-width="13"/><path d="M548 506v28M652 506v28" stroke="#fff" stroke-width="8"/>
        </svg>`;
    },
    /** 巡業の背景（山・のぼり・やぐら・外の土俵） */
    tourSvg() {
        const flag = (x, c) => `<path d="M${x} 430V120" stroke="#4a3320" stroke-width="7"/><path d="M${x + 4} 126h46v210h-46z" fill="${c}" stroke="#1d1a17" stroke-width="3"/><circle cx="${x + 27}" cy="165" r="13" fill="#fff"/><path d="M${x + 27} 195v110" stroke="#fff" stroke-width="9" stroke-dasharray="20 12"/>`;
        return `<svg class="st-room" viewBox="0 0 1200 600" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
            <rect width="1200" height="440" fill="#9fd3ea"/><path d="M0 400L210 210L360 330L560 150L790 350L960 230L1200 390V440H0Z" fill="#6f9fb0"/><path d="M560 150l-52 47 30-8 22 17 26-16 32 9z" fill="#fff"/>
            <path d="M0 440V375Q200 335 420 375T840 370T1200 372V440Z" fill="#6f9a56"/>
            <path d="M560 430L585 200H665L690 430M573 320H677M566 380L682 260M684 380L568 260" fill="none" stroke="#6b4627" stroke-width="10"/><path d="M560 204H690L660 160H590Z" fill="#a8322b" stroke="#1d1a17" stroke-width="4"/>
            ${flag(70, '#a8322b')}${flag(170, '#2f6fa8')}${flag(270, '#4f8a3e')}${flag(850, '#745399')}${flag(950, '#c0741c')}${flag(1050, '#a8322b')}
            <rect y="430" width="1200" height="170" fill="#cfa671"/><ellipse cx="600" cy="520" rx="430" ry="66" fill="#dfba86" stroke="#f3e4bd" stroke-width="13"/>
        </svg>`;
    },
    /** 立っている力士（体＋顔）。体の縦横・顔の高さは取組と同じ、肌は顔の色 */
    standHtml(key, cls, side = 'p1') {
        const d = this.charData(key), sv = this.cur;
        if (!d) return '';
        const file = bodyImageFile(side, false, d);
        const me = key === 'player';
        const src = typeof Dressing !== 'undefined' ? Dressing.bodySrc(file, me ? sv.deshi.src : d.id, side) : `assets/img/${file}`;
        const L = game.ui.standLook(d);
        return `<div class="st-man rikishi ${cls}" style="--bw:${L.scaleX}"><div class="rikishi-body"><img class="body-img" src="${this.esc(src.startsWith('#') ? 'assets/img/' + file : src)}" alt="" style="transform:scale(${L.scaleX}, ${L.scaleY}); transform-origin:bottom center"><div class="head" style="background-image:url('${this.esc(faceImagePath(d.img))}'); top:${L.headTop}px; transform:translateX(-50%) scale(${L.headScale}); transform-origin:center bottom"></div></div></div>`;
    },
    stageStats(sv) {
        const free = sv.freeExp || 0;
        return `<div class="st-stats"><div class="st-stats-head">強さ<b>${this.strengthOf('player')}</b></div>
            ${STAT_KEYS.map(k => {
                const v = sv.deshi.stats[k], e = (sv.exp || {})[k] || 0;
                return `<div class="st-row${this.rose.includes(k) ? ' rose' : ''}" data-k="${k}"><span>${this.STAT_NAMES[k]}</span><b>${v}</b>
                    <i class="st-bar"><i style="width:${v >= 10 ? 100 : Math.round(100 * e / this.NEED[k])}%"></i><em></em></i>
                    ${free && v < 10 ? `<button class="ss-free-btn" data-k="${k}" type="button">＋</button>` : '<small class="st-mark"></small>'}</div>`;
            }).join('')}
            ${free ? `<div class="st-free">ごほうび　${'●'.repeat(Math.ceil(free / 5))}</div>` : ''}
            <button class="st-mates-btn" type="button">仲間とギノウ<small>${sv.skill ? this.esc(this.skillName(sv.skill)) : `${(sv.mates || []).length}人`}</small></button></div>`;
    },
    stageTalk(sv) {
        let who = '', face = '', text = this.msg, btns = '';
        if (this.ev && this.ev.open) {
            const { e, mate } = this.ev;
            if (mate) { who = this.nameOf(mate); face = this.faceOf(mate); }
            else if (e.who) { const [n, id] = this.TALKERS[e.who]; who = n; face = `assets/img/faces/mob/m${id}.webp`; }
            text = e.text;
        } else if (this.ev) btns = '<button class="st-next" type="button">次へ</button>';
        else if (this.meet) text = '巡業先で、力士に声をかけられた';
        else if (!text) {
            who = '親方'; face = `assets/img/faces/mob/m${this.TALKERS.oyakata[1]}.webp`;
            const f = sv.fatigue || 0;
            text = this.acted(sv) ? `支度はいいな。第${sv.basho}場所だ` : f >= 80 ? '疲れがたまりすぎだ。休まないとケガをするぞ' : f >= 50 ? '少し疲れが見えるな。無理はするなよ'
                : ['春だ。今年はどう過ごす？', '夏は稽古がよく身につくぞ', '秋は落ち着いて鍛えられる', '寒稽古だ。気持ちと体力を鍛えろ'][this.season(sv)];
        }
        return `<div class="st-talk${who ? '' : ' plain'}">${face ? this.faceHtml(face, 'st-talk-face') : ''}${who ? `<span class="st-talk-who">${this.esc(who)}</span>` : ''}<p>${this.esc(text)}</p>${btns}</div>`;
    },
    html_action() {
        const sv = this.cur, t = this.season(sv), f = sv.fatigue || 0;
        const tour = !!this.meet || !!(this.ev && this.ev.tour), guest = tour && this.ev ? this.ev.mate : null;
        let foot;
        if (this.ev && this.ev.open) foot = `<div class="st-choices">${['a', 'b'].map(s => `<button class="st-choice" data-s="${s}" type="button">${this.esc(this.ev.e[s][0])}</button>`).join('')}</div>`;
        else foot = this.menuFoot(sv, !!(this.ev || this.meet || this.matesOpen || this.menu === 'items' || this.menu === 'system'));
        const over = this.meet ? `<div class="st-over"><div class="ss-meet-head">${this.meet.length > 1 ? 'どちらと仲間になる？' : '力士に会った'}</div>
                <div class="ss-meet-list">${this.meet.map(k => `<button class="ss-meet-card" data-k="${k}" type="button">${this.faceHtml(this.faceOf(k), 'ss-meet-face')}
                    <b>${this.esc(this.nameOf(k))}</b><small>${this.esc(sv.banzuke.find(x => x.k === k).r)}</small>
                    <span>${this.STAT_NAMES[this.bestStat(k)]}が伸びやすくなる</span><span>${this.skillName(k) ? 'ギノウ「' + this.esc(this.skillName(k)) + '」' : 'ギノウなし'}</span></button>`).join('')}</div>
                <button class="btn ss-meet-no" type="button">見送る</button></div>`
            : this.matesOpen ? `<div class="st-over">${this.matesHtml(sv)}<button class="btn st-mates-close" type="button">閉じる</button></div>` : this.menuOver(sv);
        const inj = sv.injury ? (sv.injury.kind === 'heavy' ? (sv.injury.forced ? `重いケガ　あと${sv.injury.left}場所` : `休場　あと${sv.kyujoLeft || sv.injury.left}場所`) : '軽いケガ') : '';
        return `<div class="st-stage">${tour ? this.tourSvg() : this.roomSvg(t)}
                ${guest ? this.standHtml(guest, 'st-guest') : ''}<div class="st-line">${(tour ? [] : sv.mates || []).slice(-3).map((k, i) => this.standHtml(k, 'st-mate st-mate-' + i)).join('')}</div>
                ${this.standHtml('player', 'st-me')}<div class="st-pop"></div>
                <div class="st-when s${t}"><span class="st-season">${this.SEASONS[t]}</span><div><b>${this.ageOf(sv)}歳</b><span>${this.esc(this.myRank(sv))}</span></div></div>
                <div class="st-fat ${f >= 80 ? 'danger' : f >= 50 ? 'warn' : ''}"><span>疲労</span><i><i style="width:${f}%"></i></i></div>
                ${inj ? `<div class="st-inj">${inj}</div>` : ''}
                ${this.stageStats(sv)}${this.stageTalk(sv)}${over}</div>${foot}`;
    },
    wire_action(body) {
        const q = s => body.querySelector(s), all = (s, fn) => body.querySelectorAll(s).forEach(fn);
        all('.st-cmd[data-id]', b => {
            const sv = this.cur, gain = this.keikoGain(this.KEIKO.find(K => K.id === b.dataset.id));
            // のせている間、伸びる能力の欄を光らせて、伸びる分を出す
            const show = on => Object.entries(gain).forEach(([k, n]) => {
                const row = q(`.st-row[data-k="${k}"]`), max = sv.deshi.stats[k] >= 10;
                row.classList.toggle('up', on && !max);
                const e = row.querySelector('em'), m = row.querySelector('.st-mark'), now = 100 * ((sv.exp || {})[k] || 0) / this.NEED[k];
                e.style.left = now + '%';
                e.style.width = on && !max ? Math.min(100 - now, 100 * n / this.NEED[k]) + '%' : '0';
                if (m) m.textContent = on && !max ? this.plus(n) : '';
            });
            b.onmouseenter = b.onfocus = () => show(true);
            b.onmouseleave = b.onblur = () => show(false);
            b.onclick = () => this.act(b.dataset.id, Object.entries(gain).map(([k, n]) => `${this.STAT_NAMES[k]}${this.plus(n)}`).join('　'), () => this.doKeiko(b.dataset.id));
        });
        this.wireMenu(body);
        all('.ss-meet-card', b => { b.onclick = () => this.acceptMate(b.dataset.k); });
        if (q('.ss-meet-no')) q('.ss-meet-no').onclick = () => this.acceptMate(null);
        all('.ss-free-btn', b => { b.onclick = () => { if (!this.busy) this.spendFree(b.dataset.k); }; });
        all('.ss-skill-btn', b => { b.onclick = () => this.setSkill(b.dataset.k); });
        if (q('.st-mates-btn')) q('.st-mates-btn').onclick = () => { if (this.busy || this.meet) return; this.matesOpen = true; this.render(); };
        if (q('.st-mates-close')) q('.st-mates-close').onclick = () => { this.matesOpen = false; this.render(); };
        if (q('.st-next')) q('.st-next').onclick = () => { this.ev.open = true; this.render(); };
        all('.st-choice[data-s]', b => { b.onclick = () => this.chooseEvent(b.dataset.s); });
    },
    /** 力士を動かしてから、行動の結果を出す */
    act(anim, pop, done) {
        if (this.busy) return;
        const me = document.querySelector('#shusse-screen .st-me'), p = document.querySelector('#shusse-screen .st-pop');
        const sv = this.cur;
        this.busy = true;
        if (me) me.classList.add('do-' + anim);
        if (p) { p.textContent = pop; p.classList.add('on'); }
        document.querySelectorAll('#shusse-screen .st-cmd, #shusse-screen .st-menu').forEach(b => { b.disabled = true; });
        setTimeout(() => { this.busy = false; if (this.cur === sv && this.view === 'action') done(); }, 1000);
    }
});
// 行動の終わりに、できごとの抽選を足す
{
    const end = Shusse.endTurn;
    Shusse.endTurn = function (heavy) { this.ev = null; if (!heavy) this.rollEvent(); end.call(this, heavy); };
    const go = Shusse.go;
    Shusse.go = function (view) { if (view !== 'action') { this.ev = null; this.matesOpen = false; }
        this.menu = ''; this.rose = []; go.call(this, view); };
}
