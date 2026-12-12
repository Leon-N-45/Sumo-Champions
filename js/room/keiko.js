/**
 * keiko.js
 * 部屋の「稽古」：スモチャンの操作を一つずつ覚えるための練習。
 *
 *   ・一覧（#keiko-screen）から稽古を選ぶと、本物の取組の画面で練習する（取組の計算は対戦と同じ）。
 *     相手はテスター君の「稽古相手」。稽古ごとに決まった動きをする（DUMMY）。
 *   ・取組の画面の下の欄（スマホでは土俵の上）に、やることと進み具合を出す（#keiko-hud）。
 *   ・やることを全部できたら「できた！」。できた稽古は一覧に印が付く（localStorage）。
 *   ・稽古の間は体力が減らない（総仕上げだけは本番と同じ）。勝負がついたら、その場ですぐ仕切り直す。
 *
 *   取組の画面とのつなぎ目（js/game/game.js）
 *     startGame       … 稽古の時は CPU・番付・取組数・土俵を稽古の設定にする
 *     startMatch      … 稽古の時は「○日目」や掛け声を飛ばして、すぐ onMatchReady へ
 *     resolveMatch / resolveDraw … 稽古の時は結果の画面を出さず onEnd へ
 *     kyujo           … 稽古の時は一覧へ戻る
 *     skillsOn など   … 稽古の時は技能・能力調整・ワンヒットを使わない
 *   技が出た・掴んだなどは、稽古の間だけ game のメソッドを包んで知る（hook）。
 */
const Keiko = {
    SAVE_KEY: 'sumocham-keiko',
    IMG: 'assets/img/keiko/',

    active: false,      // 稽古の取組の画面にいる間 true
    lesson: null,       // 今の稽古（LESSONS の1つ）
    counts: null,       // やることごとの、できた回数
    st: null,           // 稽古の中の覚え書き（歩いた距離・相手の待ち時間など）

    CHAPTERS: [
        { id: 'base', title: '序', sub: '取組の流れ' },
        { id: 'oshi', title: '一', sub: '押し相撲', img: 'oshi_rules.png' },
        { id: 'yotsu', title: '二', sub: '四つ相撲', img: 'yotsu_rules.png' },
        { id: 'tachiai', title: '三', sub: '立ち合い', img: 'janken_triangle.png' },
        { id: 'final', title: '四', sub: '総仕上げ' }
    ],

    /**
     * 稽古の一覧。文の中の {前} {後} {上} {下} {組} は、その人の操作（キー・コントローラ・スマホのボタン）の名前に置き換える。
     *   touch：スマホの時だけ使う文（無ければ text）
     *   dummy：稽古相手の動き（DUMMY の名前）
     *   goals：やること。ev＝その出来事が自分に起きた回数（need 回）／tick＝毎刻み確かめる条件
     *   ordered：やることを上から順に（前のができるまで次は数えない）
     */
    LESSONS: [
        { id: 'flow', ch: 'base', title: '取組の流れ', view: 'flow_chart.png',
          intro: 'スモチャンの取組は、離れて押し合う「押し相撲」と、まわしを掴んで組み合う「四つ相撲」を行き来して戦います。<br>どの状態でも、土俵の外に出るか、タイリョク（HP）が0になると負けです。' },

        // ---- 一 押し相撲 ----
        { id: 'move', ch: 'oshi', title: '歩く', dummy: 'idle',
          intro: '{前}{後}で歩きます。相手のいる方が「前」です。<br>まずは前に歩いて、後ろに下がってみよう。',
          text: '{前}で前へ、{後}で後ろへ歩こう',
          goals: [
              { label: '前へ歩く', tick: (g, s) => s.fwdDist >= 140 },
              { label: '後ろへ下がる', tick: (g, s) => s.backDist >= 140 }
          ] },
        { id: 'push', ch: 'oshi', title: 'ぶつかる', dummy: 'idle',
          intro: '前に歩いて相手に当たると、張り手で相手をはじき飛ばし、ダメージを与えます。<br>止まっている相手には、こちらだけが一方的に当てられます。',
          text: '{前}で歩いて、止まっている相手にぶつかろう',
          goals: [{ label: '相手をはじく', ev: 'push', need: 3 }] },
        { id: 'clash', ch: 'oshi', title: '張り合い', dummy: 'walker',
          intro: 'お互いに前に出てぶつかると「張り合い」。二人とも弾かれて、お互いにダメージを受けます。<br>チカラが強い方ほど、相手を大きく弾きます。',
          text: '前に出てくる相手に、{前}でぶつかり返そう',
          goals: [{ label: '張り合う', ev: 'clash', need: 3 }] },
        { id: 'charge', ch: 'oshi', title: '溜める', dummy: 'idle',
          intro: '{下}を押している間、溜めのゲージ（HPの下の細い線）がたまります。ゲージを使って大技を出します。<br>指を放してもゲージはすぐには消えません。溜めている間はタイリョクを少しずつ使います。',
          touch: '「溜め」ボタンを押している間、溜めのゲージ（HPの下の細い線）がたまります。ゲージを使って大技を出します。<br>指を放してもゲージはすぐには消えません。溜めている間はタイリョクを少しずつ使います。',
          text: '{下}を押し続けて、ゲージを満タンにしよう',
          goals: [
              { label: 'ゲージを半分', tick: g => g.p1.charge >= 50 },
              { label: 'ゲージを満タン', tick: g => g.p1.charge >= 100 }
          ] },
        { id: 'buchi', ch: 'oshi', title: 'ぶちかまし', dummy: 'idle',
          intro: 'ゲージが{buchi}%以上ある時に、{下}を押したまま{前}で相手に当たると「ぶちかまし」。相手を大きく突き飛ばします。<br>当てた後は少しの間動けないので、その隙に気をつけよう。',
          touch: 'ゲージが{buchi}%以上ある時に、「ぶちかまし」ボタンを押したまま相手に当たると「ぶちかまし」。相手を大きく突き飛ばします。<br>当てた後は少しの間動けないので、その隙に気をつけよう。',
          text: '{下}で溜めてから、{下}を押したまま{前}で当たろう',
          textTouch: '「ぶちかまし」ボタンを押したまま、相手に当たろう',
          goals: [{ label: 'ぶちかましを当てる', ev: 'buchi', need: 2 }] },
        { id: 'inashi', ch: 'oshi', title: 'いなし', dummy: 'approach',
          intro: '相手が前に出てきた所で{上}を押すと「いなし」。体をかわして後ろへ回り込み、相手をよろけさせます。<br>空振りすると大きな隙ができるので、引きつけてから出そう。',
          text: '相手が近づいてきたら{上}でいなそう',
          goals: [{ label: 'いなしを決める', ev: 'inashi', need: 2 }] },

        // ---- 二 四つ相撲 ----
        { id: 'grab', ch: 'yotsu', title: '掴む', dummy: 'idle',
          intro: '相手の近くで{組}を押すと、シュッと前に出てまわしを掴み「寄り」になります。<br>掴みはぶつかりやいなしにも勝ちますが、届かないと戻りに隙ができます。',
          text: '相手に近づいて、{組}で掴もう',
          goals: [{ label: '相手を掴む', ev: 'grab', need: 1 }] },
        { id: 'yori', ch: 'yotsu', title: '寄り切り', dummy: 'idle',
          intro: '掴んだら{前}を押し続けて、相手ごと土俵の外へ運ぼう。これが「寄り切り」。<br>寄っている間は、溜めのゲージも少しずつたまります。',
          text: '{組}で掴んで、{前}で土俵の外まで運ぼう',
          goals: [{ label: '寄り切る', ev: 'yorikiri', need: 1 }] },
        { id: 'escape', ch: 'yotsu', title: '振りほどき', dummy: 'grabber',
          intro: '掴まれて寄られている時は、{後}を連打すると振りほどけます。HPが多いほど抜けやすくなります。<br>{前}を押すと踏ん張って、寄られる速さを遅くできます。',
          text: '掴まれたら{後}を連打して振りほどこう',
          goals: [{ label: '振りほどく', ev: 'escape', need: 1 }] },
        { id: 'gappuri', ch: 'yotsu', title: 'がっぷり四つ', dummy: 'holder', ordered: true,
          intro: '組んでいる時、ゲージが50%以上あれば{組}で組み手を変えられます。<br>寄られている時は「がっぷり四つ」（お互いに組み合った形）に、がっぷり四つの時は自分が寄る側になります。',
          text: '{下}で50%溜めてから{組}。もう一度溜めて{組}で寄る側へ',
          goals: [
              { label: 'がっぷり四つに持ち込む', ev: 'gripMutual', need: 1 },
              { label: '寄る側になる', ev: 'gripYori', need: 1 }
          ] },
        { id: 'nage', ch: 'yotsu', title: '掴み投げ', dummy: 'idle',
          intro: 'ゲージが{nage}%以上ある時に、{下}を押したまま{上}で「掴み投げ」。相手を後ろへ投げ飛ばします。<br>組んでいる時も、離れている時も出せます（離れすぎていると空振り）。',
          touch: 'ゲージが{nage}%以上ある時に「掴み投げ」ボタンで、相手を後ろへ投げ飛ばします。<br>組んでいる時も、離れている時も出せます（離れすぎていると空振り）。',
          text: '相手に近づいて、{下}でゲージを{nage}%溜め、{下}を押したまま{上}',
          textTouch: '「溜め」で{nage}%以上溜めて、相手の近くで「掴み投げ」',
          goals: [{ label: '掴み投げを決める', ev: 'throw', need: 1 }] },

        // ---- 三 立ち合い ----
        { id: 'janken', ch: 'tachiai', title: '初手じゃんけん', tachiai: true, ordered: true, dummy: 'idle',
          intro: '取組のはじめは「初手じゃんけん」。「手を着いて！」の後に手を1つ選びます。<br>ぶつかり（{前}）は掴みに勝つ。掴み（{組}）は変化に勝つ。変化（{上}）はぶつかりに勝つ。<br>この稽古では、相手が出す手を教えます。勝てる手を選ぼう。',
          text: '相手は「{pick}」を出すぞ。勝てる手を選ぼう',
          goals: [
              { label: '「掴み」に勝つ', ev: 'tachiaiWin', pick: 'grab', how: 'buchi' },
              { label: '「ぶつかり」に勝つ', ev: 'tachiaiWin', pick: 'buchi', how: 'inashi' },
              { label: '「変化」に勝つ', ev: 'tachiaiWin', pick: 'inashi', how: 'grab' }
          ] },

        // ---- 四 総仕上げ ----
        { id: 'final', ch: 'final', title: '幕下と一番', tachiai: true, real: true, cpuLevel: 1,
          intro: '覚えた技を使って、幕下のCPUと本番の一番を取ろう。<br>ここからはタイリョクも本番と同じように減ります。',
          text: '幕下のCPUに勝とう',
          goals: [{ label: '幕下に勝つ', ev: 'win', need: 1 }] }
    ],

    PICK_NAME: { grab: '掴み', buchi: 'ぶつかり', inashi: '変化' },

    // ---------------------------------------------------------------
    // 稽古相手の動き。x：{ me, opp, grapple, c（操作キー）, fwd, back, dist, reach, t }、s：覚え書き。押すキーの配列を返す
    // ---------------------------------------------------------------
    DUMMY: {
        idle: () => [],
        // いつも前へ（はじかれている間は止まる）
        walker: (x) => (x.me.cooldown > 0 || x.me.stun > 0) ? [] : [x.fwd],
        // 少し間をおいては前へ出てくる（いなしの稽古）
        approach: (x, s) => {
            if (x.me.cooldown > 0 || x.me.stun > 0 || x.me.inashiStumble > 0 || x.me.miss > 0) { s.wait = 50; return []; }
            if (s.wait > 0) { s.wait--; return []; }
            return [x.fwd];
        },
        // 近づいて掴みに来る。寄っている時はゆっくり寄る（振りほどきの稽古）
        grabber: (x, s) => Keiko.grabberKeys(x, s, true),
        // 近づいて掴みに来る。組んだら何もしない（がっぷり四つの稽古）
        holder: (x, s) => Keiko.grabberKeys(x, s, false)
    },

    grabberKeys(x, s, push) {
        const g = x.grapple;
        if (g.active) {
            if (push && g.master === x.me && !g.mutual) return (x.t % 2 === 0) ? [x.fwd] : [];
            return [];
        }
        if (x.me.cooldown > 0 || x.me.stun > 0 || x.me.inashiStumble > 0 || x.me.grabT > 0) { s.wait = 40; return []; }
        if (s.wait > 0) { s.wait--; return []; }
        if (x.dist <= x.reach + 45) { s.tap = !s.tap; return s.tap ? [x.c.g] : []; }
        return [x.fwd];
    },

    // ---------------------------------------------------------------
    // 記録
    // ---------------------------------------------------------------
    saved() {
        try { return JSON.parse(localStorage.getItem(this.SAVE_KEY)) || { done: {} }; } catch (e) { return { done: {} }; }
    },
    isDone(id) { return !!this.saved().done[id]; },
    markDone(id) {
        const d = this.saved();
        d.done = d.done || {};
        d.done[id] = true;
        try { localStorage.setItem(this.SAVE_KEY, JSON.stringify(d)); } catch (e) { /* 残せなくても遊べる */ }
    },

    // ---------------------------------------------------------------
    // 操作の名前（キーボード・コントローラ・スマホで変える）
    // ---------------------------------------------------------------
    isTouch() { return document.body.classList.contains('touch-mode'); },

    keyNames() {
        // 前・後は、今いる側で変わる（いなし・投げで入れ替わると、前が左になる）
        const onLeft = this.onLeft();
        if (this.isTouch()) return { 前: onLeft ? '▶' : '◀', 後: onLeft ? '◀' : '▶', 上: 'いなし', 下: '溜め', 組: '掴む' };
        const mode = (typeof settings !== 'undefined' && settings.inputModeOf) ? settings.inputModeOf('p1') : 'keyboard';
        if (mode === 'gamepad' && typeof GamepadInput !== 'undefined') {
            const pad = GamepadInput.padFor('p1');
            const L = GamepadInput.faceLabels(pad), R = GamepadInput.buttonRoles(pad);
            return { 前: onLeft ? '十字キー右' : '十字キー左', 後: onLeft ? '十字キー左' : '十字キー右', 上: L[R.up[0]] + 'ボタン', 下: L[R.down[0]] + 'ボタン', 組: 'L・Rボタン' };
        }
        const c = settings.current.controls.p1;
        const k = code => (typeof MenuNav !== 'undefined' && MenuNav.keyLabel) ? MenuNav.keyLabel(code) : String(code || '');
        const mouse = mode === 'kbmouse';
        return {
            前: k(onLeft ? c.r : c.l), 後: k(onLeft ? c.l : c.r),
            上: k(c.u) + (mouse ? '／右クリック' : ''),
            下: k(c.d) + (mouse ? '／Space' : ''),
            組: k(c.g) + (mouse ? '／左クリック' : '')
        };
    },

    /** 自分（1P）が相手より左にいるか */
    onLeft() {
        const g = (typeof game !== 'undefined') ? game : null;
        return !(g && g.p1 && g.p2 && g.p1.x > g.p2.x);
    },

    /** 文の {前} などを、操作の名前の札にする */
    fmt(str, extra = {}) {
        const names = this.keyNames();
        const p = (typeof game !== 'undefined' && game.p1) ? game.p1 : null;
        const vals = Object.assign({
            buchi: p ? p.buchiNeed() : 50,
            nage: p ? p.nageNeed() : 75
        }, extra);
        return String(str || '')
            .replace(/\{(前|後|上|下|組)\}/g, (m, n) => `<span class="kk-key">${names[n]}</span>`)
            .replace(/\{(\w+)\}/g, (m, n) => (vals[n] !== undefined ? vals[n] : m));
    },

    lessonText(L, field) {
        if (this.isTouch() && L[field + 'Touch']) return L[field + 'Touch'];
        if (this.isTouch() && field === 'intro' && L.touch) return L.touch;
        return L[field];
    },

    // ---------------------------------------------------------------
    // 一覧の画面
    // ---------------------------------------------------------------
    open() {
        if (!this._built) this.build();
        this.paintList();
        Curtain.run(() => {
            document.querySelectorAll('.screen.active').forEach(s => s.classList.remove('active'));
            document.getElementById('keiko-screen').classList.add('active');
            if (typeof initFastScale === 'function') initFastScale();
        });
    },

    close() {
        this.closePop();
        Curtain.run(() => {
            document.getElementById('keiko-screen').classList.remove('active');
            document.getElementById('start-screen').classList.add('active');
            if (typeof initFastScale === 'function') initFastScale();
        });
    },

    build() {
        this._built = true;
        const scr = document.createElement('div');
        scr.id = 'keiko-screen';
        scr.className = 'screen';
        scr.innerHTML = `
            <div class="net-scaling-wrapper kk-wrap">
                <button class="back-to-top-btn kk-back">戻る</button>
                <div class="kk-title">稽古</div>
                <div class="kk-sub">取組の操作を一つずつ覚えよう</div>
                <div class="kk-list"></div>
                <div class="kk-progress"></div>
            </div>`;
        document.body.appendChild(scr);
        scr.querySelector('.kk-back').onclick = () => this.close();

        // 説明・できた！の窓（一覧の上にも、取組の画面の上にも出す）
        const pop = document.createElement('div');
        pop.id = 'keiko-pop';
        pop.innerHTML = '<div class="kk-pop-box"></div>';
        document.body.appendChild(pop);

        // 取組の画面の、やることの欄
        const hud = document.createElement('div');
        hud.id = 'keiko-hud';
        hud.innerHTML = `
            <div class="kk-hud-head"><span class="kk-hud-ch"></span><span class="kk-hud-title"></span></div>
            <div class="kk-hud-text"></div>
            <div class="kk-hud-goals"></div>
            <div class="kk-hud-msg"></div>
            <div class="kk-hud-btns">
                <button class="btn kk-hud-btn kk-hud-howto">説明</button>
                <button class="btn kk-hud-btn kk-hud-retry">仕切り直す</button>
                <button class="btn kk-hud-btn kk-hud-quit">やめる</button>
            </div>`;
        hud.querySelector('.kk-hud-howto').onclick = () => this.showIntro(true);
        hud.querySelector('.kk-hud-retry').onclick = () => { if (!this.popOpen()) this.restart(); };
        hud.querySelector('.kk-hud-quit').onclick = () => this.quit();
        this.hud = hud;
    },

    paintList() {
        const list = document.querySelector('#keiko-screen .kk-list');
        if (!list) return;
        let html = '';
        let n = 0;
        this.CHAPTERS.forEach(ch => {
            const items = this.LESSONS.filter(L => L.ch === ch.id);
            html += `<div class="kk-ch kk-ch-${ch.id}"><div class="kk-ch-head"><span class="kk-ch-num">${ch.title}</span>${ch.sub}`
                + (ch.img ? `<button class="kk-ch-fig" data-img="${ch.img}" title="図を見る">図</button>` : '') + '</div>';
            items.forEach(L => {
                const i = this.LESSONS.indexOf(L);
                n++;
                html += `<button class="kk-item${this.isDone(L.id) ? ' done' : ''}" data-i="${i}">`
                    + `<span class="kk-item-no">${n}</span><span class="kk-item-name">${L.title}</span>`
                    + `<span class="kk-item-seal">${this.isDone(L.id) ? '済' : ''}</span></button>`;
            });
            html += '</div>';
        });
        list.innerHTML = html;
        list.querySelectorAll('.kk-item').forEach(b => { b.onclick = () => this.enter(+b.dataset.i); });
        list.querySelectorAll('.kk-ch-fig').forEach(b => { b.onclick = () => this.showFigure(b.dataset.img); });
        const done = this.LESSONS.filter(L => this.isDone(L.id)).length;
        const pr = document.querySelector('#keiko-screen .kk-progress');
        if (pr) pr.textContent = `できた稽古　${done} / ${this.LESSONS.length}`;
    },

    // ---------------------------------------------------------------
    // 窓（説明・図・できた！）
    // ---------------------------------------------------------------
    popOpen() { const p = document.getElementById('keiko-pop'); return !!(p && p.classList.contains('active')); },

    openPop(html, buttons, wide = false) {
        const pop = document.getElementById('keiko-pop');
        const box = pop.querySelector('.kk-pop-box');
        box.classList.toggle('wide', !!wide);
        box.innerHTML = html + '<div class="kk-pop-btns">' + buttons.map((b, i) => `<button class="btn kk-pop-btn${b.main ? ' main' : ''}" data-i="${i}">${b.label}</button>`).join('') + '</div>';
        box.querySelectorAll('.kk-pop-btn').forEach(el => { el.onclick = () => buttons[+el.dataset.i].run(); });
        pop.classList.add('active');
    },

    closePop() { document.getElementById('keiko-pop')?.classList.remove('active'); },

    showFigure(img, after) {
        this.openPop(`<img class="kk-fig" src="${this.IMG}${img}" alt="">`, [{ label: '閉じる', main: true, run: () => { this.closePop(); if (after) after(); } }], true);
    },

    // ---------------------------------------------------------------
    // 稽古を始める
    // ---------------------------------------------------------------
    enter(i) {
        const L = this.LESSONS[i];
        if (!L) return;
        // 図を見るだけの稽古（取組の流れ）
        if (L.view) {
            this.openPop(`<div class="kk-pop-title">${L.title}</div><div class="kk-pop-text">${this.fmt(L.intro)}</div><img class="kk-fig" src="${this.IMG}${L.view}" alt="">`,
                [{ label: 'わかった', main: true, run: () => { this.closePop(); this.markDone(L.id); this.paintList(); } }], true);
            return;
        }
        Curtain.run(() => {
            document.getElementById('keiko-screen').classList.remove('active');
            this.begin(i);
        });
    },

    /** 取組の画面で、その稽古を始める（説明の窓から） */
    begin(i) {
        const L = this.LESSONS[i];
        if (!L || L.view) return;
        const g = game;
        this.lesson = L;
        this.index = i;
        this.counts = L.goals.map(() => 0);
        this.cleared = false;
        this.st = { fwdDist: 0, backDist: 0, wait: 30, tap: false, t: 0 };
        this.active = true;
        this.hook(g);
        // 力士：自分も相手もテスター君（いなければ最初の力士）
        const tester = (RIKISHI_DATA.find(d => d.name === 'テスター君' && !d.custom) || RIKISHI_DATA.find(d => !d.custom) || RIKISHI_DATA[0]);
        g.state.isTeamMode = false;
        g.state.chars.p1 = tester.id;
        g.state.chars.p2 = tester.id;
        this.introPending = true;
        g.startGame();
    },

    /** 稽古の設定（game.startGame から） */
    cpuLevel() { return (this.lesson && this.lesson.cpuLevel) || 1; },

    /** startMatch の始めの片付けが済んだ所（game.startMatch から）。仕切りを飛ばして、すぐ取組か立ち合いへ */
    onMatchReady(g) {
        const L = this.lesson;
        if (!L) return;
        this.endPending = false;
        this.tachiaiSeen = false;
        this.tachiaiAfter = 0;
        this.st.prevX = null;
        this.st.wait = 30;
        if (!this.bgmOn && typeof SoundFX !== 'undefined' && SoundFX.playRandomBGM) { SoundFX.playRandomBGM(); this.bgmOn = true; }
        g.ui.els.dayOverlay.classList.remove('visible', 'instant');
        g.ui.els.call.style.display = 'block';
        g.ui.revealStatRoll();   // 下の欄の能力を出す（ふだんは「手を着いて」の時）
        if (L.tachiai) {
            g.ui.els.call.innerHTML = '手を着いて！';
            g.p1.clearGrabState(); g.p2.clearGrabState();
            g.state.tachiai = true;
            g.state.active = false;
        } else {
            g.state.shikiri = false;
            g.state.tachiai = false;
            g.state.active = true;
            g.p1.tachiaiRun = g.p2.tachiaiRun = null;
            [g.p1, g.p2].forEach(p => { p.gLock = true; p.uLock = true; });
            g.boutFace('start');
            g.ui.setGyojiImage('nokotta');
            g.ui.els.call.textContent = 'のこった！';
            if (g.callHideTimer) clearTimeout(g.callHideTimer);
            g.callHideTimer = setTimeout(() => { g.ui.els.call.style.display = 'none'; }, 800);
        }
        g.updatePoses();
        g.ui.draw(g.p1, g.p2);
        this.showHud();
        if (this.introPending) { this.introPending = false; this.showIntro(false); }
    },

    /** 稽古の説明の窓（取組は止めておく） */
    showIntro(fromHud) {
        const L = this.lesson;
        if (!L || this.popOpen()) return;
        const g = game;
        if (g.state.paused && !fromHud) { /* 中断メニューの間は出さない */ }
        g.state.paused = true;
        this.quietSounds();
        const ch = this.CHAPTERS.find(c => c.id === L.ch);
        const fig = ch && ch.img ? `<button class="btn kk-pop-figbtn">${ch.sub}の図を見る</button>` : '';
        this.openPop(`<div class="kk-pop-ch">${ch ? ch.title + '　' + ch.sub : ''}</div><div class="kk-pop-title">${L.title}</div>`
            + `<div class="kk-pop-text">${this.fmt(this.lessonText(L, 'intro'))}</div>${fig}`,
            [{ label: fromHud ? '稽古に戻る' : 'はじめる', main: true, run: () => { this.closePop(); g.state.paused = false; } },
             { label: '一覧へ', run: () => { this.closePop(); this.quit(); } }]);
        const fb = document.querySelector('#keiko-pop .kk-pop-figbtn');
        if (fb) fb.onclick = () => this.showFigure(ch.img, () => this.showIntro(fromHud));
    },

    quietSounds() {
        if (typeof SoundFX === 'undefined') return;
        SoundFX.updateCharge('p1', false, 0); SoundFX.updateCharge('p2', false, 0);
        SoundFX.updateInashi('p1', false); SoundFX.updateInashi('p2', false);
    },

    /** 同じ稽古を仕切り直す（できた回数はそのまま） */
    restart() {
        if (!this.active) return;
        this.endPending = false;
        game.state.paused = false;
        game.startMatch(true);
    },

    /** 稽古をやめて一覧へ */
    quit() {
        if (!this.active) { this.closePop(); return; }
        const g = game;
        this.active = false;
        this.unhook(g);
        this.closePop();
        if (typeof SoundFX !== 'undefined') { SoundFX.stopBGM(); if (SoundFX.stopVoices) SoundFX.stopVoices(); }
        this.bgmOn = false;
        this.quietSounds();
        g.state.active = false;
        g.state.tachiai = false;
        g.state.processingEnd = false;
        g.state.aborted = true;
        g.state.paused = false;
        document.getElementById('pause-menu')?.classList.remove('active');
        if (g.callHideTimer) clearTimeout(g.callHideTimer);
        if (g.ui) g.ui.resetCameraZoom(true);
        Curtain.run(() => {
            g.ui.els.wrapper.style.display = 'none';
            if (this.hud) this.hud.remove();
            this.paintList();
            document.getElementById('keiko-screen').classList.add('active');
            if (typeof initFastScale === 'function') initFastScale();
        });
    },

    // ---------------------------------------------------------------
    // やることの欄
    // ---------------------------------------------------------------
    showHud() {
        const hud = this.hud;
        if (!hud) return;
        const parent = this.isTouch() ? document.getElementById('stage-container') : document.getElementById('controls-info');
        if (parent && hud.parentElement !== parent) parent.appendChild(hud);
        hud.classList.toggle('kk-hud-top', this.isTouch());
        const L = this.lesson;
        const ch = this.CHAPTERS.find(c => c.id === L.ch);
        hud.querySelector('.kk-hud-ch').textContent = ch ? `${ch.title}　${ch.sub}` : '';
        hud.querySelector('.kk-hud-title').textContent = L.title;
        hud.querySelector('.kk-hud-msg').textContent = '';
        this.paintHud();
    },

    currentGoal() {
        const L = this.lesson;
        if (!L) return -1;
        for (let i = 0; i < L.goals.length; i++) if (this.counts[i] < (L.goals[i].need || 1)) return i;
        return -1;
    },

    paintHud() {
        const hud = this.hud, L = this.lesson;
        if (!hud || !L) return;
        const cur = this.currentGoal();
        const goal = L.goals[cur >= 0 ? cur : 0];
        const extra = goal && goal.pick ? { pick: this.PICK_NAME[goal.pick] } : {};
        hud.querySelector('.kk-hud-text').innerHTML = this.fmt(this.lessonText(L, 'text'), extra);
        hud.querySelector('.kk-hud-goals').innerHTML = L.goals.map((G, i) => {
            const need = G.need || 1, n = Math.min(this.counts[i], need);
            const ok = n >= need;
            const now = !ok && (!L.ordered || i === cur);
            return `<div class="kk-goal${ok ? ' ok' : ''}${now ? ' now' : ''}"><span class="kk-check">${ok ? '✓' : ''}</span>${G.label}`
                + (need > 1 ? `<span class="kk-count">${n} / ${need}</span>` : '') + '</div>';
        }).join('');
    },

    flash(msg) {
        const el = this.hud && this.hud.querySelector('.kk-hud-msg');
        if (!el) return;
        el.textContent = msg;
        el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    },

    // ---------------------------------------------------------------
    // 出来事（技が出た・掴んだ・勝負がついた など）
    // ---------------------------------------------------------------
    ev(name, d = {}) {
        if (!this.active || this.cleared || !this.lesson) return;
        const L = this.lesson;
        const me = game.p1;
        let hit = false;
        L.goals.forEach((G, i) => {
            if (G.ev !== name) return;
            if (L.ordered && i !== this.currentGoal()) return;
            if (this.counts[i] >= (G.need || 1)) return;
            if (d.p && d.p !== me) return;
            if (G.how && d.how !== G.how) return;
            this.counts[i]++;
            hit = true;
        });
        if (hit) { SoundFX.playTone && SoundFX.playTone('parry'); this.afterCount(); }
    },

    afterCount() {
        this.paintHud();
        if (this.currentGoal() < 0) this.clear();
    },

    /** 全部できた */
    clear() {
        if (this.cleared) return;
        this.cleared = true;
        const L = this.lesson;
        this.markDone(L.id);
        // 少しだけ動きを見せてから止める
        setTimeout(() => {
            if (!this.active || this.lesson !== L) return;
            game.state.paused = true;
            this.quietSounds();
            const next = this.LESSONS.slice(this.index + 1).find(x => !x.view);
            const btns = [];
            if (next) btns.push({ label: `次の稽古へ（${next.title}）`, main: true, run: () => { this.closePop(); this.next(next); } });
            btns.push({ label: 'もう一度', main: !next, run: () => { this.closePop(); this.again(); } });
            btns.push({ label: '一覧へ', run: () => { this.closePop(); this.quit(); } });
            const all = this.LESSONS.every(x => this.isDone(x.id));
            this.openPop(`<div class="kk-pop-clear">できた！</div><div class="kk-pop-text">「${L.title}」の稽古ができました。`
                + (L.id === 'final' ? '<br>これでスモチャンの稽古はおしまい。本場所（対面・遠隔）で腕を試そう！' : '')
                + (all && L.id !== 'final' ? '<br>すべての稽古ができました！' : '') + '</div>', btns);
        }, 700);
    },

    again() {
        this.counts = this.lesson.goals.map(() => 0);
        this.cleared = false;
        this.st.fwdDist = this.st.backDist = 0;
        this.restart();
    },

    next(L) {
        const i = this.LESSONS.indexOf(L);
        this.lesson = L;
        this.index = i;
        this.counts = L.goals.map(() => 0);
        this.cleared = false;
        this.st = { fwdDist: 0, backDist: 0, wait: 30, tap: false, t: 0 };
        this.introPending = true;
        this.bgmOn = false;
        game.state.paused = false;
        game.startGame();
    },

    /** 勝負がついた（resolveMatch・resolveDraw から）。結果の画面は出さずに、少し見せてから仕切り直す */
    onEnd(g, winner, loser, reason) {
        if (this.endPending) return;
        g.state.processingEnd = true;
        g.stopInashiSound && g.stopInashiSound();
        const me = g.p1;
        const L = this.lesson;
        if (winner === me && reason === 'ringout' && g.grapple && g.grapple.active) this.ev('yorikiri', { p: me });
        if (winner === me) this.ev('win', { p: me });
        if (this.cleared) return;
        let msg;
        if (!winner) msg = '同体！ 仕切り直し';
        else if (winner === me) msg = (L && L.real) ? '' : '勝負あり！ 仕切り直し';
        else if (reason === 'ringout') msg = '土俵を割った… 仕切り直し';
        else msg = '負け… もう一度';
        if (msg) this.flash(msg);
        this.endPending = true;
        const lesson = L;
        setTimeout(() => {
            if (!this.active || this.lesson !== lesson || this.cleared) return;
            g.state.active = false;
        }, 600);
        setTimeout(() => {
            if (!this.active || this.lesson !== lesson || this.cleared) return;
            this.restart();
        }, 1500);
    },

    // ---------------------------------------------------------------
    // 毎刻み（game.simStep の後）
    // ---------------------------------------------------------------
    afterStep(g) {
        if (!this.active || !this.lesson) return;
        const L = this.lesson, s = this.st, me = g.p1, opp = g.p2;
        s.t++;
        // 体力は減らない（総仕上げは本番どおり）
        if (!L.real) [me, opp].forEach(p => { p.initialMaxStamina = p.initialMaxStamina || 100; p.maxStamina = p.initialMaxStamina; p.stamina = p.initialMaxStamina; });
        if (this.cleared || g.state.paused) return;
        // 歩いた距離（自分で歩いた分だけ。弾かれた分は数えない）
        if (s.prevX !== null && s.prevX !== undefined && me.cooldown <= 0 && me.stun <= 0 && !g.grapple.active && g.state.active) {
            const dx = me.x - s.prevX, toward = me.x < opp.x ? 1 : -1;
            if (dx * toward > 0 && me.wantsFwd) s.fwdDist += Math.abs(dx);
            else if (dx * toward < 0 && !me.wantsFwd) s.backDist += Math.abs(dx);
        }
        s.prevX = me.x;
        // 左右が入れ替わったら、やることの文の 前・後 を書き直す
        const left = this.onLeft();
        if (left !== s.left) { s.left = left; this.paintHud(); }
        // 張り合い（二人とも前に出てぶつかった）
        const clash = me.clashBounce === true && opp.clashBounce === true;
        if (clash && !s.prevClash) this.ev('clash', { p: me });
        s.prevClash = clash;
        // 毎刻み確かめるやること
        let changed = false;
        L.goals.forEach((G, i) => {
            if (!G.tick || this.counts[i] >= (G.need || 1)) return;
            if (L.ordered && i !== this.currentGoal()) return;
            if (G.tick(g, s)) { this.counts[i] = G.need || 1; changed = true; }
        });
        if (changed) { SoundFX.playTone && SoundFX.playTone('parry'); this.afterCount(); }
        // 立ち合いの稽古：立ち合いが済んだら、少し見せてから次の立ち合いへ
        if (L.tachiai && !L.real) {
            if (me.tachiaiRun || opp.tachiaiRun) this.tachiaiSeen = true;
            else if (this.tachiaiSeen && !this.endPending && !this.cleared) {
                this.tachiaiAfter++;
                if (this.tachiaiAfter === 110) this.restart();
            }
        }
    },

    /** 稽古相手の操作（aiP2.think の代わり） */
    dummyKeys(me, opp, grapple) {
        const L = this.lesson;
        const fn = L && L.dummy && this.DUMMY[L.dummy];
        if (!fn) return null;
        const c = me.controls;
        const right = me.x < opp.x;
        const x = { me, opp, grapple, c, fwd: right ? c.r : c.l, back: right ? c.l : c.r,
                    dist: Math.abs(me.x - opp.x), reach: contactDist(me, opp), t: this.st.t };
        return new Set(fn(x, this.st) || []);
    },

    // ---------------------------------------------------------------
    // game のメソッドを、稽古の間だけ包む（出来事を知るため）
    // ---------------------------------------------------------------
    hook(g) {
        if (this._orig) return;
        const o = this._orig = {};
        const K = this;
        const wrap = (name, after) => {
            o[name] = g[name];
            g[name] = function (...a) { const r = o[name].apply(this, a); try { after.call(this, r, ...a); } catch (e) { console.warn(e); } return r; };
        };
        wrap('pushOpponent', (r, atk) => K.ev('push', { p: atk }));
        wrap('superPush', (r, atk) => K.ev('buchi', { p: atk }));
        wrap('triggerInashiSuccess', (r, p) => K.ev('inashi', { p }));
        wrap('startGrapple', (r, master, slave, mutual) => K.ev('grab', { p: mutual ? null : master }));
        wrap('grappleGrip', function (r, p) { if (r) K.ev(this.grapple.mutual ? 'gripMutual' : 'gripYori', { p }); });
        wrap('breakGrapple', (r, p) => K.ev('escape', { p }));
        wrap('superSwap', (r, thrower) => K.ev('throw', { p: thrower }));
        wrap('tachiaiWin', (r, w, l, how) => K.ev('tachiaiWin', { p: w, how }));
        wrap('simStep', function () { K.afterStep(this); });
        // 稽古相手の動き・立ち合いの手
        o.think = g.aiP2.think;
        g.aiP2.think = function (me, opp, grapple) {
            const k = K.active ? K.dummyKeys(me, opp, grapple) : null;
            return k || o.think.call(this, me, opp, grapple);
        };
        o.cpuTachiaiPick = g.cpuTachiaiPick;
        g.cpuTachiaiPick = function (p, opp) {
            const L = K.lesson;
            if (K.active && L && L.tachiai && !L.real) {
                const G = L.goals[Math.max(0, K.currentGoal())];
                if (G && G.pick) return G.pick;
            }
            return o.cpuTachiaiPick.call(this, p, opp);
        };
    },

    unhook(g) {
        const o = this._orig;
        if (!o) return;
        Object.keys(o).forEach(k => {
            if (k === 'think') g.aiP2.think = o.think;
            else delete g[k];   // 包む前はクラスのメソッド（インスタンスに置いた物を消せば元に戻る）
        });
        this._orig = null;
    }
};
window.Keiko = Keiko;
