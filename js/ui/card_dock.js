/**
 * card_dock.js
 * カードの登場：力士を選んだ時に、タイプごとにポーズの絵を切り替えながらカードへ入ってくる（個人戦・団体戦・所持品などのカード共通）。
 * 見せ場が重ならないように、タイプごとに違う物を見せる：
 *   パワー     … 重さ。上から落ちてドスンとしゃがみ、土煙が上がってカードが揺れる
 *   スピード   … 速さ。低い姿勢（ぶちかまし）で残像を引いて突っ込み、急に止まって張り手
 *   テクニック … うまさ。突っ込んできた黒い影の相手を組み止めて、頭の上を越えて後ろへ投げ飛ばす（影は落ちた所で消える）
 *   バランス   … 安定。四股。左右の足を順に高く上げてピタッと止まり、静かに下ろす（揺れや土煙は出さない）
 * 体の動きは .anim-wrapper の Web Animation、ポーズの切り替えはその進み具合（currentTime）で決める。
 * 途中で選び替えるとカードの中身ごと作り直されるので、前の動きはそこで止まる。
 * 2P のカードは左右を返して、1P と向かい合わせに入ってくる
 */
const CardDock = {
    TYPES: { 'バランスタイプ': 'balance', 'テクニックタイプ': 'tech', 'パワータイプ': 'power', 'スピードタイプ': 'speed' },
    WAIT_MS: 340,   // 体の絵の色付けを待つ長さの上限。間に合わない絵のポーズは、立ち姿のまま動く

    /**
     * ms：長さ　poses：[始まる時刻, ポーズ, -1 なら左右を返す]　move：体の動き [時刻, 横, 縦, 横の倍率, 縦の倍率, 傾き, 次までの緩急]（横と傾きは右向きの時の値）
     * shake：カードを揺らす時刻　dust：足元の土煙の時刻　ghosts：残像を残す時刻　foe：影の相手
     */
    ACTS: {
        power: {
            ms: 900, shake: 240, dust: 240,
            poses: [[0, 'sit'], [620, 'stand']],
            move: [
                [0, 0, -330, 0.94, 1.1, 0, 'cubic-bezier(.6,0,.9,.4)'], [240, 0, 0, 1.22, 0.72, 0, 'ease-out'],
                [340, 0, 0, 0.95, 1.07, 0, 'ease-in-out'], [430, 0, 0, 1, 1, 0, 'linear'], [570, 0, 0, 1.06, 0.92, 0, 'ease-out'],
                [620, 0, 0, 0.97, 0.97, 0, 'ease-out'], [720, 0, 0, 0.98, 1.05, 0, 'ease-in-out'], [900, 0, 0, 1, 1, 0]]
        },
        speed: {
            ms: 900, ghosts: [20, 45, 70, 95, 120, 150, 180, 215],
            poses: [[0, 'buchikamashi'], [290, 'harite'], [660, 'stand']],
            move: [
                [0, -330, 0, 1, 1, 0, 'cubic-bezier(.2,.6,.5,1)'], [210, 22, 0, 1, 1, 0, 'ease-out'], [290, 8, 0, 0.94, 1.03, -4, 'ease-in'],
                [300, -14, 0, 1, 1, 0, 'cubic-bezier(.1,.8,.3,1)'], [370, 20, 0, 1.05, 0.98, 0, 'ease-out'], [520, 12, 0, 1, 1, 0, 'linear'],
                [650, 10, 0, 1, 1, 0, 'ease-out'], [720, 0, 0, 0.97, 1.04, 0, 'ease-in-out'], [900, 0, 0, 1, 1, 0]]
        },
        tech: {
            ms: 1350,
            poses: [[0, 'stand'], [325, 'yori'], [560, 'yori', -1], [1050, 'stand']],
            move: [
                [0, 0, 0, 0.94, 1.06, 0, 'ease-out'], [130, 0, 0, 1, 1, 0, 'linear'], [324, 0, 0, 1.02, 0.97, 0, 'linear'],
                [325, -6, 0, 1, 1, 4, 'ease-out'], [390, -30, 0, 0.96, 1.02, -5, 'ease-out'], [470, -24, 0, 1.06, 0.92, -2, 'ease-in'],
                [559, -8, 0, 0.97, 1.06, -8, 'linear'], [560, 10, 0, 0.98, 1.05, 6, 'ease-out'], [720, 44, 0, 1, 1, -6, 'ease-out'], [800, 40, 0, 1.05, 0.94, -4, 'ease-out'], [880, 42, 0, 1, 1, -3, 'linear'],
                [1049, 40, 0, 1, 1, -2, 'linear'], [1050, 12, 0, 1.03, 0.96, 0, 'ease-out'], [1150, 0, 0, 0.98, 1.03, 0, 'ease-in-out'], [1350, 0, 0, 1, 1, 0]],
            // 影の相手：ぶちかましで来て、組み止められ、頭の上を越えて背中から落ちる（[時刻, 横, 縦, 傾き, 緩急]。回る中心は体の真ん中）
            foe: {
                poses: [[0, 'buchikamashi'], [330, 'yori']],
                move: [[0, 360, 0, 0, 'linear'], [50, 360, 0, 0, 'cubic-bezier(.4,.1,.7,.8)'], [330, 92, 0, 0, 'ease-out'], [390, 66, 0, 0, 'ease-out'], [470, 74, 0, 4, 'ease-in'],
                    [560, 70, -50, -45, 'linear'], [640, 20, -100, -105, 'linear'], [720, -50, -70, -185, 'linear'], [790, -92, 42, -262, 'ease-out'],
                    [850, -100, 22, -278, 'ease-in'], [910, -104, 44, -270, 'linear'], [1350, -104, 44, -270]],
                fade: [930, 1130]   // 落ちた所で薄くなって消える
            }
        },
        balance: {
            ms: 1830,
            // 選んですぐ足を上げ始める。足を下ろしたら、座りの絵は挟まずに立ち姿へ。顔は体に固定したまま（顔だけ動かすとぐらついて見える）
            // 上げた足はしばらく止めてから、ゆっくり下ろし（傾きを戻しながら沈む）、着いた所で少しつぶれる。立ち姿で一度落ち着いてから反対の足
            poses: [[0, 'shiko'], [640, 'stand'], [860, 'shiko', -1], [1500, 'stand']],
            move: [
                [0, 8, 6, 1, 1, 12, 'cubic-bezier(.15,.8,.3,1)'], [140, 14, 0, 1, 1, 0, 'linear'], [470, 14, 0, 1, 1, 0, 'cubic-bezier(.45,0,.75,.5)'], [639, 6, 8, 1, 1, 10, 'linear'],
                [640, 0, 3, 1.03, 0.955, 0, 'ease-out'], [760, 0, 0, 0.99, 1.01, 0, 'ease-in-out'], [859, 0, 0, 1, 1, 0, 'linear'],
                [860, -8, 6, 1, 1, -12, 'cubic-bezier(.15,.8,.3,1)'], [1000, -14, 0, 1, 1, 0, 'linear'], [1330, -14, 0, 1, 1, 0, 'cubic-bezier(.45,0,.75,.5)'], [1499, -6, 8, 1, 1, -10, 'linear'],
                [1500, 0, 3, 1.03, 0.955, 0, 'ease-out'], [1630, 0, 0, 0.99, 1.01, 0, 'ease-in-out'], [1830, 0, 0, 1, 1, 0]]
        }
    },

    /** カードでの顔の位置の手直し（体の絵の倍率 1 の時の px）。[前へ, 下へ]。取組より大きく見えるので、首の浮きが目立つポーズだけ */
    HEAD_ADJUST: { harite: [0, 16], buchikamashi: [-15, 10] },

    act(d) { return this.ACTS[this.TYPES[d && d.desc]] || this.ACTS.balance; },
    poseNames(act) { return [...new Set([...act.poses, ...(act.foe ? act.foe.poses : [])].map(p => p[1]))].filter(p => p !== 'stand'); },

    /** 選びそうな力士（カーソルを合わせた顔）の絵を先に色付けしておく */
    warm(file, d, side) {
        this.poseNames(this.act(d)).concat('stand').forEach(p => Dressing.bodySrc(bodyPoseFile(file, p), d.id, side));
    },

    /**
     * 力士を選ぶ画面を開いている間に、全員の絵を裏で少しずつ色付けしておく（選んですぐ動き出すように）。
     * 1枚ずつ、手の空いた時に作る。取組が始まったらやめる。遅い端末（1枚 150 ミリ秒以上かかる）でもやめて、カーソルを合わせた力士だけにする
     */
    async warmAll() {
        const token = this._warm = {};
        const idle = () => new Promise(r => window.requestIdleCallback ? requestIdleCallback(r, { timeout: 400 }) : setTimeout(r, 60));
        const playing = () => { const w = document.getElementById('game-wrapper'); return !!w && w.style.display !== 'none'; };
        let slow = 0;
        for (const d of [...RIKISHI_DATA]) {
            for (const pose of ['stand', ...this.poseNames(this.act(d))]) for (const side of ['p1', 'p2']) {
                const file = bodyPoseFile(bodyImageFile(side, false, d), pose);
                if (Dressing.bodyIsReady(file, d.id, side)) continue;   // もうできている
                await idle();
                if (this._warm !== token || playing()) return;
                const t0 = performance.now();
                await Dressing.bodyWhenReady(Dressing.bodySrc(file, d.id, side));
                if (performance.now() - t0 > 150 && ++slow > 5) return;
            }
        }
    },

    /** 力士の一覧で顔にカーソルを合わせた時：これから選ぶ側の絵を作り始める */
    watchHover() {
        let last = null;
        document.addEventListener('pointerover', e => {
            const icon = e.target.closest && e.target.closest('.char-select-icon[data-id]');
            const id = icon ? parseInt(icon.dataset.id) : null;
            if (id === last) return;
            last = id;
            const d = id === null || typeof RIKISHI_DATA === 'undefined' ? null : RIKISHI_DATA.find(x => x.id === id);
            if (!d || typeof game === 'undefined' || !game.state || !game.state.chars) return;
            const side = game.state.chars.p1 === null ? 'p1' : 'p2', cpu = document.getElementById(`cpu-toggle-${side}`);
            this.warm(bodyImageFile(side, !!(cpu && cpu.checked), d), d, side);
        });
    },

    /**
     * root：カード（.preview-box か .team-slot）。中身を作った直後に呼ぶ
     * file：体の絵（body/p1.png など）　d：力士　scale：体の絵に掛けている倍率 { x, y }
     */
    play(root, file, d, side, scale, actName = null) {
        const aw = root && root.querySelector('.anim-wrapper');
        const body = aw && aw.querySelector('.rikishi-body'), stand = body && body.querySelector('img.body-img');
        const head = body && body.querySelector('.head');
        if (!stand || !head || !aw.animate || root.classList.contains('no-dock')) return;
        const act = (actName && this.ACTS[actName]) || this.act(d), dir = side === 'p2' ? -1 : 1;
        // 色付けを頼む（できあがりを待つのは下）。力士のデータはこの場でしか読めないこともあるので、先に全部呼ぶ
        const items = this.poseNames(act).map(pose => ({ pose, pf: bodyPoseFile(file, pose) })).filter(o => o.pf !== file);
        items.forEach(o => {
            const img = o.img = document.createElement('img');
            img.className = 'body-img';
            img.dataset.pose = o.pose;
            const w = 100 * (POSE_FRAME_W[o.pose] || 478) / 478, [px, py] = POSE_BODY_SCALE[o.pose] || [1, 1];
            img.style.cssText = `position:absolute; bottom:0; left:${-(w - 100) / 2}%; width:${w}%; max-width:none; height:auto; opacity:0;`
                + `transform:scale(${scale.x * px * dir}, ${scale.y * py}); transform-origin:bottom center; pointer-events:none;`;
            const src = Dressing.bodySrc(o.pf, d.id, side);
            o.ok = false;
            o.ready = Dressing.bodyWhenReady(src).then(u => { img.src = u; return img.decode(); }).then(() => { o.ok = true; }).catch(() => {});
        });
        const standReady = Dressing.bodyWhenReady(stand.getAttribute('src')).catch(() => {});
        const byPose = Object.fromEntries(items.map(o => [o.pose, o]));
        body.style.animationDelay = (act.ms + this.WAIT_MS) + 'ms';   // 呼吸の動きは登場が終わってから（end で初めから）

        let finish;
        aw._dock = new Promise(r => { finish = r; });   // 登場が終わるまで（所持品の画面の、顔の大写しが待つ：dressing.js）
        const t0 = performance.now();
        // 絵ができるまでは見せない。この待ちを外から終わらせられた時（取組から戻った時の早送り）は、登場しない
        const wait = aw.animate([{ opacity: 0 }, { opacity: 0 }], { duration: this.WAIT_MS + 60 });
        let started = false, skipped = false;
        const end = () => {
            // 呼吸の動きを初めから
            body.style.animationDelay = '';
            body.style.animationName = 'none';
            void body.offsetWidth;
            body.style.animationName = '';
            finish();
        };
        wait.onfinish = () => { if (!started && performance.now() - t0 < this.WAIT_MS - 20) { skipped = true; end(); } };
        Promise.race([Promise.all([standReady, ...items.map(o => o.ready)]), new Promise(r => setTimeout(r, this.WAIT_MS))]).then(() => {
            if (skipped || !aw.isConnected) { finish(); return; }
            started = true;
            this.run(aw, body, stand, head, act, byPose, d, dir, scale, end);
            wait.cancel();
        });
    },

    run(aw, body, stand, head, act, byPose, d, dir, scale, end) {
        const H = stand.offsetHeight, k = stand.offsetWidth / 478, hv = d.height || 3;
        const cs = getComputedStyle(head);
        const baseTf = cs.transform === 'none' ? '' : cs.transform;
        const baseOrigin = cs.transformOrigin;
        const baseTr = cs.translate === 'none' ? [0, 0] : cs.translate.split(' ').map(parseFloat);
        const keep = { transform: head.style.transform, translate: head.style.translate, origin: head.style.transformOrigin, transition: head.style.transition };
        const imgs = Object.values(byPose).map(o => o.img);
        imgs.forEach(im => body.insertBefore(im, head));

        let cur = null;
        const show = (want, turn = 1) => {
            const pose = byPose[want] && byPose[want].ok ? want : 'stand';
            if (pose + turn === cur) return;
            cur = pose + turn;
            const face = dir * turn;
            stand.style.opacity = pose === 'stand' ? '' : '0';
            imgs.forEach(im => {
                im.style.opacity = im.dataset.pose === pose ? '1' : '0';
                const [px, py] = POSE_BODY_SCALE[im.dataset.pose] || [1, 1];
                if (im.dataset.pose === pose) im.style.transform = `scale(${scale.x * px * face}, ${scale.y * py})`;
            });
            if (pose === 'stand') { head.style.transform = keep.transform; head.style.translate = keep.translate; head.style.transformOrigin = keep.origin; return; }
            // 顔の位置：取組と同じ表（config.js の POSE_HEAD_〜）を、カードの大きさに直して使う
            const py = (POSE_BODY_SCALE[pose] || [1, 1])[1], z = H / 133, adj = this.HEAD_ADJUST[pose] || [0, 0];
            const drop = scale.y * (H * (1 - py) + (POSE_HEAD_DROP[pose] || 0) * k * py) + ((POSE_HEAD_ADJUST[pose] || {})[hv] || 0) * z + scale.y * adj[1];
            const shift = (scale.x * (POSE_HEAD_SHIFT[pose] || 0) * k + ((POSE_HEAD_ADJUST_X[pose] || {})[hv] || 0) * z + scale.x * adj[0]) * face;
            head.style.translate = `${(baseTr[0] || 0) + shift}px ${(baseTr[1] || 0) + drop}px`;
            const tilt = (POSE_HEAD_TILT[pose] || 0) * face;
            head.style.transformOrigin = 'center bottom';
            head.style.transform = `${this.reorigin(baseTf, baseOrigin, head)}${tilt ? ` rotate(${tilt}deg)` : ''}`;
        };

        const anim = aw.animate(act.move.map(([t, x, y, sx, sy, r, easing]) => ({
            offset: t / act.ms, easing: easing || 'linear', transformOrigin: 'center bottom',
            transform: `translate(${x * dir}px, ${y}px) rotate(${r * dir}deg) scale(${sx}, ${sy})`
        })), { duration: act.ms });
        head.style.transition = 'none';
        const foe = act.foe ? this.foe(aw, act, show, dir) : null;
        show(act.poses[0][1], act.poses[0][2]);

        let done = false, shaken = false, dusted = false, ghosted = 0;
        const stop = () => {
            if (done) return;
            done = true;
            // hold：最後のポーズのまま止める（体の絵は残す）
            if (act.hold) { const last = act.poses[act.poses.length - 1]; show(last[1], last[2]); end(); return; }
            show('stand');
            if (foe) foe.remove();
            head.style.transition = keep.transition;
            imgs.forEach(im => { const fx = im.nextElementSibling; if (fx && fx.classList.contains('maw-fx')) fx.remove(); im.remove(); });   // .maw-fx：光るまわしの層
            end();
        };
        const tick = () => {
            if (done) return;
            if (!aw.isConnected || anim.playState === 'finished') { stop(); return; }
            const t = Number(anim.currentTime) || 0;
            let now = act.poses[0];
            act.poses.forEach(p => { if (t >= p[0]) now = p; });
            show(now[1], now[2]);
            if (act.ghosts) {
                const n = act.ghosts.filter(g => t >= g).length;
                if (n > ghosted) { ghosted = n; this.ghost(aw); }   // 画面の更新が遅い時は、まとめて1つ
            }
            if (foe) foe.at(t);
            if (act.dust && !dusted && t >= act.dust) { dusted = true; this.dust(aw, scale); }
            if (act.shake && !shaken && t >= act.shake) { shaken = true; this.shake(aw); }
            requestAnimationFrame(tick);
        };
        anim.onfinish = stop;
        anim.oncancel = stop;
        requestAnimationFrame(tick);
    },

    /** 変形の軸を、その見た目のまま「下の真ん中」に移した時の変形（顔をあごを軸に傾けるため） */
    reorigin(tf, origin, el) {
        const m = new DOMMatrix(tf || 'none'), [ox, oy] = origin.split(' ').map(parseFloat);
        const nx = el.offsetWidth / 2, ny = el.offsetHeight;
        const r = new DOMMatrix().translate(ox - nx, oy - ny).multiply(m).translate(nx - ox, ny - oy);
        return `matrix(${[r.a, r.b, r.c, r.d, r.e, r.f].map(v => +v.toFixed(4)).join(',')})`;
    },

    /** 残像：今の姿を写して、その場で薄くして消す */
    ghost(aw) {
        const g = aw.cloneNode(true);
        g.className = 'dock-ghost';
        g.style.cssText = `left:${aw.offsetLeft}px; top:${aw.offsetTop}px; width:${aw.offsetWidth}px; transform:${getComputedStyle(aw).transform}; transform-origin:center bottom;`;
        aw.after(g);
        const a = g.animate([{ opacity: 0.6 }, { opacity: 0 }], { duration: 340, easing: 'ease-out' });
        a.onfinish = a.oncancel = () => g.remove();
    },

    /** 影の相手（テクニック）：自分のポーズを一瞬だけ替えて写し取り、黒くして向かいから走らせる。画面に出る前に元に戻すので、ちらつかない */
    foe(aw, act, show, dir) {
        const copies = act.foe.poses.map(([at, pose]) => {
            show(pose, -1);
            const g = aw.cloneNode(true);
            g.className = 'dock-foe';
            g.style.cssText = `left:${aw.offsetLeft}px; top:${aw.offsetTop}px; width:${aw.offsetWidth}px; opacity:0;`;
            return { at, g };
        });
        copies.forEach(({ g }) => {
            aw.after(g);
            g.animate(act.foe.move.map(([t, x, y, r, easing]) => ({
                offset: t / act.ms, easing: easing || 'linear', transformOrigin: 'center bottom', transform: `translate(${x * dir}px, ${y}px) rotate(${r * dir}deg)`
            })), { duration: act.ms });
        });
        return {
            at: t => { let now = copies[0]; copies.forEach(c => { if (t >= c.at) now = c; }); copies.forEach(c => { const o = c === now ? '' : '0'; if (c.g.style.opacity !== o) c.g.style.opacity = o; });
                const [f0, f1] = act.foe.fade;
                if (t > f0) now.g.style.opacity = Math.max(0, 0.88 * (1 - (t - f0) / (f1 - f0)));
            },
            remove: () => copies.forEach(c => c.g.remove())
        };
    },

    /** ドスンの土煙：足元から左右へ広がって消える */
    dust(aw, scale) {
        const foot = aw.offsetTop + 140 + aw.offsetHeight, cx = aw.offsetLeft + aw.offsetWidth / 2;   // 140：カードの .rikishi-body の top
        for (const [side, dx, up, size] of [[-1, 95, 14, 84], [1, 95, 14, 84], [-1, 60, 46, 66], [1, 60, 46, 66], [-1, 130, 32, 54], [1, 130, 32, 54]]) {
            const p = document.createElement('div');
            p.className = 'dock-dust';
            p.style.cssText = `left:${cx - size / 2}px; top:${foot - size}px; width:${size}px; height:${size}px;`;
            aw.after(p);
            const from = side * 45 * scale.x, to = side * (45 + dx * 0.75) * scale.x;
            const a = p.animate([{ transform: `translate(${from}px, 0) scale(.4)`, opacity: 0.95 }, { transform: `translate(${to}px, ${-up}px) scale(1.5)`, opacity: 0 }], { duration: 560, easing: 'cubic-bezier(.1,.7,.4,1)' });
            a.onfinish = a.oncancel = () => p.remove();
        }
    },

    /** 着地でカードを揺らす */
    shake(aw) {
        const box = aw.closest('.preview-box, .team-slot');
        if (!box) return;
        box.animate([0, 9, -6, 4, -2, 0].map(y => ({ translate: `0 ${y}px` })), { duration: 260, easing: 'linear' });
    }
};
CardDock.watchHover();
