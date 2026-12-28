/**
 * shusse_scene.js
 * 出世街道の本場所と番付発表の画面（js/room/shusse_basho.js・shusse_stage.js の続き。その後に読む）。
 * 稽古場（shusse_stage.js）と同じく、場面の中に力士が立つ。ボタンの動きは shusse_basho.js の wire_basho・wire_happyo。
 *
 *   本場所：国技館の土俵で相手と向かい合う。左上に場所と星、右に疲労と「ほかの○○の結果」、下に15日の星取
 *   番付発表：部屋に番付が張り出され、親方が声をかける。右に各段の優勝。昇進なら紙吹雪
 */
Object.assign(Shusse, {
    /** 右上の疲労とケガ（稽古場と共通の見た目） */
    sceneFat(sv) {
        const f = sv.fatigue || 0;
        const inj = !sv.injury ? '' : sv.injury.kind === 'light' ? '軽いケガ' : `重いケガ　あと${sv.kyujoLeft || sv.injury.left}場所`;
        return `<div class="st-fat ${f >= 80 ? 'danger' : f >= 50 ? 'warn' : ''}"><span>疲労</span><i><i style="width:${f}%"></i></i></div>${inj ? `<div class="st-inj">${inj}</div>` : ''}`;
    },

    // ---------------------------------------------------------------
    // 本場所
    // ---------------------------------------------------------------
    starHtml(sv) {
        const now = this.autoLast ? this.autoLast.day - 1 : sv.b.day;
        return `<div class="bs-stars">${this.DAY_NAMES.map((name, d) => {
            const m = sv.b.mine.find(x => x.day === d + 1);
            const opp = m ? m.opp : d === now ? this.myBout(d, sv).opp : null;
            return `<div class="bs-star${m ? (m.win ? ' win' : ' lose') : ''}${d === now ? ' today' : ''}"><span>${name}</span><b>${m ? (m.win ? '○' : '●') : ''}</b><small>${opp ? this.esc(this.nameOf(opp)) : ''}</small></div>`;
        }).join('')}</div>`;
    },
    leadersHtml(sv) {
        const div = this.divOf(this.myRank(sv));
        const rows = sv.banzuke.map((x, i) => ({ ...x, i })).filter(x => x.k !== 'player' && this.divOf(x.r) === div)
            .map(x => ({ ...x, w: sv.b.res[x.k][0], l: sv.b.res[x.k][1] }))
            .sort((a, c) => (c.w - c.l) - (a.w - a.l) || a.i - c.i).slice(0, 15);
        return `<div class="bs-others"><div class="bs-panel-head">ほかの${div}の結果</div>${rows.map(x => {
            const rk = this.shortRank(x.r);
            return `<div class="bs-lrow"><span>${rk.side}${this.esc(rk.pos)}</span><b>${this.esc(this.nameOf(x.k))}</b><i>${x.w}勝${x.l}敗</i></div>`;
        }).join('')}</div>`;
    },
    /** 力士の足もとの名札 */
    plateHtml(key, side) {
        const sv = this.cur, r = sv.banzuke.find(x => x.k === key).r;
        return `<div class="bs-plate ${side}"><small>${this.esc(r)}</small><b>${this.esc(this.nameOf(key))}</b><span>強さ ${this.strengthOf(key)}</span></div>`;
    },
    html_basho() {
        const sv = this.cur, b = sv.b, R = this.autoLast;
        const [w, l] = b.res.player;
        const done = b.day >= this.DAYS, rest = b.kyujo && !done;
        let day, men, btns = '';
        if (done || rest) {
            day = rest ? '休場' : '千秋楽';
            men = this.standHtml('player', 'bs-solo' + (done && w > l ? ' joy' : ' calm')) +
                `<div class="bs-final"><b>${rest ? 'ケガを治す' : `${w}勝${l}敗`}</b>${rest ? '' : `<span class="${w > l ? 'up' : ''}">${b.kyujo ? '休場' : w > l ? '勝ち越し' : '負け越し'}</span>`}</div>`;
            btns = rest ? '<button class="btn ss-act bs-go ss-kyujo-go" type="button">場所を進める</button>' : '<button class="btn ss-act bs-go ss-finish" type="button">番付発表へ</button>';
        } else {
            const opp = R ? R.opp : this.myBout(b.day).opp;
            day = this.DAY_NAMES[R ? R.day - 1 : b.day];
            men = this.standHtml('player', 'bs-east' + (R ? (R.win ? ' joy' : ' beat') : '')) + this.standHtml(opp, 'bs-west' + (R ? (R.win ? ' beat' : ' joy') : ''), 'p2') +
                this.plateHtml('player', 'east') + this.plateHtml(opp, 'west') +
                (R ? `<div class="bs-stamp ${R.win ? 'win' : 'lose'}">${R.win ? '勝ち' : '負け'}</div>` : '<div class="bs-vs">対</div>');
            if (this.waitYoko(sv)) btns = '<button class="btn ss-act bs-go ss-auto" type="button">出場する</button><button class="btn bs-go sub ss-yoko-kyujo" type="button">休場する</button>';
            else if (!R && b.day >= this.AUTO_DAYS) btns = '<button class="btn ss-act bs-go ss-fight" type="button">土俵へ</button>';
        }
        return `<div class="st-stage bs-stage">
                <svg class="bs-dohyo" viewBox="0 0 1232 250" preserveAspectRatio="none" aria-hidden="true"><path d="M70 40H844L914 176H0Z" fill="#d9b27c" stroke="#5a3b22" stroke-width="4"/><path d="M0 176H914V250H0Z" fill="#a87a48"/><path d="M0 176H914" stroke="#5a3b22" stroke-width="4"/><ellipse cx="457" cy="106" rx="352" ry="46" fill="none" stroke="#f3e4bd" stroke-width="12"/><path d="M425 94v24M489 94v24" stroke="#fff" stroke-width="7"/></svg>
                <div class="st-when bs-when"><span class="st-season">第${sv.basho}場所</span><div><b>${w}勝${l}敗</b><span>${this.esc(this.myRank(sv))}</span></div></div>
                ${this.sceneFat(sv)}${this.leadersHtml(sv)}
                <div class="bs-day">${day}</div>${men}
                ${this.msg ? `<div class="bs-msg">${this.esc(this.msg)}</div>` : ''}
                <div class="bs-btns">${btns}</div>${btns ? '<button class="btn st-sys" type="button">システム</button>' : ''}${this.menuOver(sv)}
            </div>${this.starHtml(sv)}`;
    },

    // ---------------------------------------------------------------
    // 番付発表
    // ---------------------------------------------------------------
    /** 番付発表の親方のひと言 */
    happyoWord(sv, dir) {
        const L = sv.last, p = L.promo.player;
        if (p === '横綱昇進') return 'とうとう横綱だ。よくここまで来た。もう負け越しは許されんぞ';
        if (p === '大関昇進') return '今日からお前は大関だ。胸を張れ';
        if (p === '大関陥落') return '大関から落ちたか。だが、また上がればいい';
        if (p === 'かど番') return 'かど番だ。次に負け越せば大関ではいられんぞ';
        if (sv.makekoshiRun >= 2) return `負け越しが${sv.makekoshiRun}場所続いている。次も負け越せば引退だ。覚悟して臨め`;
        if (L.kyujo) return 'まずは体を治すことだ。番付はまた取り戻せる';
        if (Object.values(L.yusho).some(y => y.k === 'player')) return '優勝だ！　部屋のみんなも鼻が高いぞ';
        if (L.w >= 10) return '見事な成績だ。この調子でいけ';
        if (dir === '昇進') return '勝ち越しだ。一つずつ上がっていこう';
        if (L.w > L.l) return '勝ち越したな。次も頼むぞ';
        return '負け越しは悔しいだろう。その分、稽古で取り返せ';
    },
    html_happyo() {
        const sv = this.cur, L = sv.last;
        const dir = L.from === L.to ? '据え置き' : this.rankValue(L.to) < this.rankValue(L.from) ? '昇進' : '陥落';
        const up = dir === '昇進', won = Object.values(L.yusho).some(y => y.k === 'player');
        const paper = up || won ? `<div class="hp-paper" aria-hidden="true">${Array.from({ length: 36 }, (_, i) => `<i style="left:${(i * 37) % 100}%;background:${['#a8322b', '#745399', '#e0a72a', '#4f8a3e', '#2f6fa8'][i % 5]};animation-delay:${((i * 53) % 30) / 10}s;animation-duration:${3 + (i % 5) * 0.4}s"></i>`).join('')}</div>` : '';
        const ys = this.DIVS.map(d => {
            const y = L.yusho[d];
            return `<div class="hp-y${y.k === 'player' ? ' me' : ''}">${this.faceHtml(this.faceOf(y.k), 'hp-y-face')}<div><small>${d}優勝${y.kettei ? '・決定戦' : ''}</small><b>${this.esc(this.nameOf(y.k))}</b></div><i>${y.w}勝</i></div>`;
        }).join('');
        const news = Object.entries(L.promo).filter(([k, v]) => v !== 'かど番' && k !== 'player').slice(0, 4)
            .map(([k, v]) => `<div class="hp-news"><b>${this.esc(this.nameOf(k))}</b><span>${v}</span></div>`).join('');
        const p = L.promo.player;
        return `<div class="st-stage hp-stage">${this.roomSvg(0)}
                <div class="st-when bs-when"><span class="st-season">第${L.basho}場所</span><div><b>${L.w}勝${L.l}敗</b><span>${L.kyujo ? '休場' : L.w > L.l ? '勝ち越し' : '負け越し'}</span></div></div>
                ${this.standHtml('player', 'hp-me' + (up || won ? ' joy' : ' calm'))}
                <div class="hp-board"><div class="hp-board-head">新番付</div>
                    <div class="hp-from">${this.esc(L.from)}</div><div class="hp-arrow">▼</div>
                    <div class="hp-to">${this.esc(L.to)}</div>
                    <div class="hp-dir ${up ? 'up' : dir === '陥落' ? 'down' : ''}">${p || dir}</div>
                    ${L.bonus ? `<div class="hp-gift">ごほうび　${'●'.repeat(Math.round(L.bonus / 5))}${(L.items || []).map(id => `　${this.ITEMS[id].name}`).join('')}</div>` : ''}</div>
                <div class="bs-others hp-side"><div class="bs-panel-head">第${L.basho}場所の優勝</div>${ys}${news}</div>
                <div class="st-talk">${this.faceHtml(`assets/img/faces/mob/m${this.TALKERS.oyakata[1]}.webp`, 'st-talk-face')}<span class="st-talk-who">親方</span><p>${this.esc(this.happyoWord(sv, dir))}</p></div>${paper}
            </div><div class="st-choices"><button class="st-choice ss-to-basho ss-next-year" type="button">新しい番付を見る</button></div>`;
    }
});
