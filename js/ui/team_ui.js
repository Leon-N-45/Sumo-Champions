/**
 * team_ui.js
 * 団体戦の編成画面表示（アイコングリッド・スロット・コスト表示）を担当するクラス
 */
class TeamUIManager {
    constructor(game) {
        this.game = game;
        this.els = {
            ghost: document.getElementById('drag-ghost')
        };
        this.MAX_COST = 8;

        // HTML側に頼らず、JS側で直接セレクトボックスを監視する（絶対確実な方法）
        const costLimitSelect = document.getElementById('team-cost-limit-select');
        if (costLimitSelect) {
            // もし画面リロード時にすでに違う値が選ばれていたら、それに合わせる
            this.MAX_COST = parseInt(costLimitSelect.value, 10) || 8;

            // ユーザーが値を選び直した瞬間に発動
            costLimitSelect.addEventListener('change', (e) => {
                    this.MAX_COST = parseInt(e.target.value, 10);

                    // ゲージと文字を再描画
                    this.updateTeamDisplay();
                    // 上部のテキストと、取組開始できるかどうかの条件を再判定
                    this.checkStartCondition();
                });
        }

        this.initSelectScreen();
    }

    // コストの八角形バッジ（中身は config.js の costBadgeHtml。個人戦・入門の画面でも同じものを使う）
    _getCostBadgeHtml(cost, isLarge) {
        return costBadgeHtml(cost, isLarge);
    }
    initSelectScreen() {
        if (typeof RIKISHI_DATA === 'undefined' || RIKISHI_DATA.length === 0) {
            setTimeout(() => this.initSelectScreen(), 500);
            return;
        }

        this.renderCharGrid();
        this.initDraggableIcons();
        this.updateTeamDisplay();
    }

    /** 力士アイコンのグリッドを描く（一番下の段は新弟子） */
    renderCharGrid() {
        const adj = this.adjustOn;   // ちからを50に統一（全員コスト2）か
        const iconGrid = document.querySelector('#team-select-screen #icon-grid') || document.getElementById('icon-grid');
        if (!iconGrid) return;
        iconGrid.innerHTML = '';

        const gridSlots = buildCharGridSlots();

        for (let i = 0; i < CHAR_GRID.SIZE; i++) {
            const icon = document.createElement('div');
            const charData = gridSlots[i];
            let classes = ['char-select-icon'];

            if (charData && charData.random) {
                icon.dataset.id = RANDOM_CHAR_ID;
                icon.style.backgroundImage = `url('${RANDOM_CHAR_IMG}')`;
                classes.push('char-random');
            }
            else if (charData) {
                icon.dataset.id = charData.id;
                const bgCss = charBgCss(charData);
                const faceImg = IconFace.path(charData.img);

                if (bgCss) {
                    // 顔 → 専用背景 → タイプ別背景 の順に重ねる
                    icon.style.backgroundImage = `url('${faceImg}'), ${bgCss}`;
                    icon.style.backgroundPosition = 'center';
                    icon.style.backgroundSize = 'contain, cover';
                    icon.style.backgroundRepeat = 'no-repeat';
                } else {
                    icon.style.backgroundImage = `url('${faceImg}')`;
                }

                if (charData.category === "レジェンド") {
                    classes.push('cat-legend');
                    icon.style.backgroundColor = '#ffffff';
                }
                else if (charData.category === "ドリーム") {
                    // 隠し力士の仕組みはやめ、常に表示する（カテゴリはオーラの見た目に使う）
                    classes.push('cat-dream');
                    icon.style.backgroundColor = '#ffffff';
                }
                else if (charData.category === "空きスロット") {
                    classes.push('cat-empty', 'inactive');
                }

                const costValue = this.costOf(charData, adj);
                icon.innerHTML = this._getCostBadgeHtml(costValue, false)
                    + (typeof Dressing !== 'undefined' ? Dressing.iconAccHtml(charData.id) : '')   // 身支度の装飾
                    + `<button class="icon-detail-btn" onpointerdown="event.stopPropagation();" onpointerup="event.stopPropagation();" onclick="event.stopPropagation(); window.teamGame.ui.showCharDetail(${charData.id});"><img src="assets/img/ui/gunbai_button.webp" alt="詳細"></button>`;
            } else {
                classes.push('inactive');
            }
            if (charData && charData.custom) classes.push('cat-custom');
            if (isCustomRowIndex(i)) {
                classes.push('custom-row');
                // 空いている新弟子の枠は、個人戦と同じく文字を出さない
            }
            icon.className = classes.join(' ');
            iconGrid.appendChild(icon);
        }
    }

    // ---------------------------------------------------------------
    // ランダムの枠
    // 編成中は「ランダム」のまま置いておき、誰になるかは取組開始時（resolveRandomSlots）に決める。
    // コスト上限を必ず守れるよう、編成中のランダム枠は「一番安い力士のコスト」で数えておき、
    // 抽選時は残りのランダム枠の分を差し引いた予算内の力士だけから選ぶ。
    // ---------------------------------------------------------------
    get dupOff() {
        return (document.getElementById('team-dup-select')?.value || 'off') === 'off';
    }

    /** 編成中の1枠のコスト。ランダム枠は一番安い力士のコストで数える */
    slotCost(id) {
        if (id === null || id === undefined) return 0;
        if (id === RANDOM_CHAR_ID) return this.randomReserveCost();
        const d = RIKISHI_DATA.find(x => x.id === id);
        return d ? this.costOf(d) : 0;
    }

    /** ちからを50に統一（全員の強さを50・コスト2にそろえる）を使うか */
    get adjustOn() {
        return !!document.getElementById('team-adjust-check')?.checked;
    }

    /** その力士のコスト（ちからを50に統一の時は全員2） */
    costOf(d, adj = this.adjustOn) {
        if (!d) return 0;
        return adj ? 2 : (parseInt(d['コスト']) || 0);
    }

    /** ちからを50に統一を入れた・切った時：アイコンと編成のコストを描き直す */
    onAdjustChanged() {
        // 編成の枠は力士が替わった時だけ描き直すので、コストの札も描き直すよう印を外す
        document.querySelectorAll('#team-select-screen [id^="p1-slot-"], #team-select-screen [id^="p2-slot-"]')
            .forEach(s => s.removeAttribute('data-current-char-id'));
        this.renderCharGrid();
        this.updateTeamDisplay();
        this.checkStartCondition();
    }

    randomReserveCost() {
        const adj = this.adjustOn;
        const costs = buildCharGridSlots({ silent: true })
            .filter(d => d && !d.random && !d.custom && d.category !== '空きスロット')
            .map(d => this.costOf(d, adj));
        return costs.length ? Math.min(...costs) : 0;
    }

    teamCost(team) {
        return team.reduce((s, id) => s + this.slotCost(id), 0);
    }

    /** チームのランダム枠を、重複禁止とコスト上限を守って実際の力士に置き換える */
    resolveRandomSlots(player) {
        const adj = this.adjustOn;
        const team = this.game.state.teams[player];
        const randIdx = team.map((id, i) => id === RANDOM_CHAR_ID ? i : -1).filter(i => i >= 0);
        const reserve = this.randomReserveCost();

        randIdx.forEach((idx, k) => {
                const laterRandoms = randIdx.length - k - 1;
                // まだ決まっていない枠を除いた、いま決まっている力士のコスト
                const fixedCost = team.reduce((s, id, i) =>
                    s + ((id === null || id === RANDOM_CHAR_ID) ? 0 : this.slotCost(id)), 0);
                const budget = this.MAX_COST - fixedCost - laterRandoms * reserve;
                const fits = d => this.MAX_COST >= 99 || this.costOf(d, adj) <= budget;
                const unique = d => !(this.dupOff && team.includes(d.id));

                team[idx] = pickRandomCharId(d => fits(d) && unique(d))
                    ?? pickRandomCharId(fits)        // 重複なしで足りない時（候補が極端に少ない時）の保険
                    ?? pickRandomCharId();
            });
    }

    initDraggableIcons() {
        let isDragging = false;
        let dragId = null;
        let dragSourceSlot = null;

        const startDrag = (id, x, y) => {
            const charData = RIKISHI_DATA.find(d => d.id === id);
            if (charData || id === RANDOM_CHAR_ID) {
                const faceImg = !charData ? RANDOM_CHAR_IMG
                              : IconFace.path(charData.img);
                this.els.ghost.style.backgroundImage = `url('${faceImg}')`;
                this.els.ghost.innerHTML = charData ? (typeof Dressing !== 'undefined' ? Dressing.iconAccHtml(charData.id) : '') : '';   // 身支度の装飾も一緒に
                this.els.ghost.style.display = 'block';
                this.els.ghost.style.width = '120px';
                this.els.ghost.style.height = '120px';
                this.els.ghost.style.position = 'fixed';
                this.els.ghost.style.transform = 'translate(-50%, -50%)';
                this.els.ghost.style.zIndex = '9999';
                this.els.ghost.style.pointerEvents = 'none';
                this.moveGhost(x, y);
            }
        };

        document.addEventListener('pointerdown', (e) => {
                // 詳細ボタン（gumbai）クリック時はドラッグ判定を行わずクリックを通す
                if (e.target.closest('.icon-detail-btn')) return;
                const listIcon = e.target.closest('.char-select-icon');
                // ランダム枠は顔の代わりにランダムの画像をつかんで動かす
                const slotHead = e.target.closest('.team-slot .head, .team-slot .random-slot-img');

                if (listIcon && listIcon.hasAttribute('data-id') && !listIcon.classList.contains('inactive') && !listIcon.classList.contains('secret-hidden')) {
                    e.preventDefault();
                    isDragging = true;
                    dragId = parseInt(listIcon.dataset.id);
                    dragSourceSlot = null;
                    startDrag(dragId, e.clientX, e.clientY);
                }
                else if (slotHead && !slotHead.classList.contains('empty-dock-face')) {
                    e.preventDefault();
                    const slot = slotHead.closest('.team-slot');
                    if (slot && slot.dataset.player) {
                        const player = slot.dataset.player;
                        const index = parseInt(slot.dataset.index);
                        dragId = this.game.state.teams[player][index];

                        if (dragId !== null) {
                            isDragging = true;
                            dragSourceSlot = { player, index };
                            slotHead.style.opacity = '0.3';
                            startDrag(dragId, e.clientX, e.clientY);
                        }
                    }
                }
            });

        document.addEventListener('pointermove', (e) => {
                if (!isDragging) return;
                e.preventDefault();
                this.moveGhost(e.clientX, e.clientY);

                document.querySelectorAll('.team-slot').forEach(slot => {
                        const rect = slot.getBoundingClientRect();
                        if (this.isHit(e.clientX, e.clientY, rect)) {
                            slot.classList.add('drag-hover');
                        } else {
                            slot.classList.remove('drag-hover');
                        }
                    });
            });

        document.addEventListener('pointerup', (e) => {
                if (!isDragging) return;
                isDragging = false;
                this.els.ghost.style.display = 'none';

                let droppedOnSlot = false;

                document.querySelectorAll('.team-slot').forEach(slot => {
                        slot.classList.remove('drag-hover');
                        const rect = slot.getBoundingClientRect();

                        if (this.isHit(e.clientX, e.clientY, rect)) {
                            droppedOnSlot = true;
                            const targetPlayer = slot.dataset.player;
                            const targetIndex = parseInt(slot.dataset.index);

                            // 「力士の重複: なし」の場合、同一チーム内に同じ力士は置けない（敵チームとの重複はOK）
                            // ランダムは取組開始時に重ならないよう抽選するので、何枠でも置ける
                            const dupOff = this.dupOff && dragId !== RANDOM_CHAR_ID;
                            const teamArr = this.game.state.teams[targetPlayer] || [];
                            const isDuplicate = dupOff && teamArr.some((id, i) =>
                                id === dragId && i !== targetIndex &&
                                !(dragSourceSlot && dragSourceSlot.player === targetPlayer && dragSourceSlot.index === i));
                            if (isDuplicate) {
                                // 配置は中止（元スロットはそのまま）。エラー音と簡単なフィードバック。
                                slot.classList.add('dup-reject');
                                setTimeout(() => slot.classList.remove('dup-reject'), 400);
                                if (typeof SoundFX !== 'undefined' && SoundFX.playTone) SoundFX.playTone('miss');
                                return; // この取組相手スロットの処理を中止（元の力士は移動しない）
                            }

                            // コスト上限チェック：この力士を置くとチーム合計コストが上限を超える場合は弾く
                            const costLimit = this.MAX_COST;
                            if (costLimit < 99) {
                                const proj = (this.game.state.teams[targetPlayer] || []).slice();
                                if (dragSourceSlot && dragSourceSlot.player === targetPlayer) proj[dragSourceSlot.index] = null;
                                proj[targetIndex] = dragId;
                                const projTotal = this.teamCost(proj);
                                if (projTotal > costLimit) {
                                    slot.classList.add('dup-reject');
                                    setTimeout(() => slot.classList.remove('dup-reject'), 400);
                                    if (typeof SoundFX !== 'undefined' && SoundFX.playTone) SoundFX.playTone('miss');
                                    return; // コスト超過のため配置中止
                                }
                            }

                            slot.removeAttribute('data-current-char-id');

                            if (dragSourceSlot && (dragSourceSlot.player !== targetPlayer || dragSourceSlot.index !== targetIndex)) {
                                const sourceSlotEl = document.getElementById(`${dragSourceSlot.player}-slot-${dragSourceSlot.index}`);
                                if(sourceSlotEl) sourceSlotEl.removeAttribute('data-current-char-id');
                                this.game.selectTeamChar(dragSourceSlot.player, dragSourceSlot.index, null);
                            }

                            this.game.selectTeamChar(targetPlayer, targetIndex, dragId);

                            if (typeof SoundFX !== 'undefined') {
                                const charData = RIKISHI_DATA.find(d => d.id === dragId);
                                if(charData && charData.voice) SoundFX.playVoice(charData.voice);
                            }
                        }
                    });

                if (!droppedOnSlot && dragSourceSlot) {
                    const sourceSlotEl = document.getElementById(`${dragSourceSlot.player}-slot-${dragSourceSlot.index}`);
                    if(sourceSlotEl) sourceSlotEl.removeAttribute('data-current-char-id');
                    this.game.selectTeamChar(dragSourceSlot.player, dragSourceSlot.index, null);
                }

                if (dragSourceSlot) {
                    const sourceSlotEl = document.getElementById(`${dragSourceSlot.player}-slot-${dragSourceSlot.index}`);
                    if (sourceSlotEl) {
                        const head = sourceSlotEl.querySelector('.head, .random-slot-img');
                        if (head) head.style.opacity = '1';
                    }
                }

                dragSourceSlot = null;
                dragId = null;
            });
    }

    moveGhost(x, y) {
        this.els.ghost.style.left = x + 'px';
        this.els.ghost.style.top = y + 'px';
    }

    isHit(x, y, rect) {
        return (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom);
    }

    updateTeamDisplay() {
        document.querySelectorAll('.char-select-icon').forEach(icon => { icon.classList.remove('p1-active', 'p2-active'); });

        ['p1', 'p2'].forEach(player => {
                const team = this.game.state.teams[player];

                // コスト計算（ランダム枠は一番安い力士のコストで数える）
                const totalCost = this.teamCost(team);
                const hasRandom = team.includes(RANDOM_CHAR_ID);
                // ランダム枠が1つでもあれば、合計は「?」にして中身が分からないようにする
                const costLabel = hasRandom ? '?' : `${totalCost}`;

                // ゲージと数値の更新
                const costValEl = document.getElementById(`${player}-cost-val`);
                const costBarEl = document.getElementById(`${player}-cost-bar`);

                // 無制限(99)の場合は上限を出さず、コストの合計を「戦力」として表示する
                if (costValEl) {
                    costValEl.textContent = this.MAX_COST >= 99 ? `戦力：${costLabel}` : `${costLabel} / ${this.MAX_COST}`;
                    costValEl.style.color = (totalCost > this.MAX_COST) ? '#8b0000' : '#ffffff';
                }
                if (costBarEl) {
                    if (costBarEl.tagName.toLowerCase() === 'progress') {
                        costBarEl.max = this.MAX_COST >= 99 ? (totalCost || 1) : this.MAX_COST;
                        costBarEl.value = totalCost;
                    } else {
                        const pct = this.MAX_COST >= 99 ? 100 : Math.min(100, (totalCost / this.MAX_COST) * 100);
                        costBarEl.style.width = `${pct}%`;
                        costBarEl.style.backgroundColor = (totalCost > this.MAX_COST) ? '#8b0000' : '#745399';
                        costBarEl.style.minHeight = '10px';
                        costBarEl.style.display = 'block';
                        costBarEl.style.transition = 'width 0.3s ease, background-color 0.3s ease';
                    }
                }

                // キャラクター画像とバッジの更新
                team.forEach((charId, index) => {
                        const slot = document.getElementById(`${player}-slot-${index}`);
                        const wrapper = document.getElementById(`${player}-wrapper-${index}`);

                        if (!slot || !wrapper) return;

                        const currentCharId = slot.hasAttribute('data-current-char-id') ? parseInt(slot.getAttribute('data-current-char-id')) : null;

                        if (charId !== null) {
                            const c = RIKISHI_DATA.find(d => d.id === charId);
                            const iconEl = document.querySelector(`#team-select-screen .char-select-icon[data-id="${charId}"]`);
                            if (iconEl) iconEl.classList.add(`${player}-active`);

                            if (currentCharId !== charId) {
                                slot.classList.add('is-filled');
                                slot.classList.remove('p1-empty', 'p2-empty');
                                slot.innerHTML = (charId === RANDOM_CHAR_ID)
                                    ? this._getRandomSlotHtml(player, index)
                                    : this._getMiniPreviewHtml(c, player, index);
                                // 登場：個人戦のカードと同じ動き（js/ui/card_dock.js）
                                if (charId !== RANDOM_CHAR_ID) {
                                    const bs = bodyScale(c.weight || 3, c.height || 3);
                                    CardDock.play(slot, bodyImageFile(player, this._isSlotCPU(player, index), c), c, player, { x: bs.x * 0.8, y: bs.y * 0.8 });
                                }

                                const costValue = (charId === RANDOM_CHAR_ID) ? '?' : this.costOf(c);

                                const oldBadge = wrapper.querySelector('.cost-badge-wrapper');
                                if(oldBadge) oldBadge.remove();

                                const badgeDiv = document.createElement('div');
                                badgeDiv.className = 'cost-badge-wrapper';
                                // trueを指定してスロット側のバッジを大きくする
                                badgeDiv.innerHTML = this._getCostBadgeHtml(costValue, true);
                                wrapper.appendChild(badgeDiv);

                                slot.setAttribute('data-current-char-id', charId);
                            }
                        } else {
                            if (currentCharId !== null || !slot.innerHTML.includes('empty-dock-face')) {
                                slot.classList.remove('is-filled');
                                slot.classList.add(`${player}-empty`);
                                slot.innerHTML = this._getEmptySlotHtml(player);

                                const oldBadge = wrapper.querySelector('.cost-badge-wrapper');
                                if(oldBadge) oldBadge.remove();

                                slot.removeAttribute('data-current-char-id');
                            }
                        }
                    });
            });

        // テキストの動的更新を即座に行う
        this.checkStartCondition();
    }
    _getMiniPreviewHtml(charData, playerId, slotIndex = 0) {
        const isLegend = (charData.category === "レジェンド");

        const bodyAnimStyle = `animation-duration: ${speedAnimDuration(charData.speed)}s;`;

        const wVal = charData.weight || 3;
        const hVal = charData.height || 3;
        const bs = bodyScale(wVal, hVal);   // 体重→横幅・身長→縦幅（config.js。4・5 は大きめ）
        const bodyImgStyle = `transform: scale(${bs.x * 0.8}, ${bs.y * 0.8}); transform-origin: bottom center;`;

        // 身長の中間調整（縦に大きく見せた分だけ上げる）
        const headTops = [47, 16, -13, -30, -65];
        const headTop = Math.round((headTops[hVal - 1] || -30) - bodyHeadLift(hVal, 212) * 0.8);

        // 背景の選定（専用背景 bs_〇〇.png → タイプ別 の順に重ねる。
        // タイプにも一致しない場合はバランス背景にフォールバック）
        let bgCss = charBgCss(charData);
        if (!charTypeAssets(charData).bg) {
            const fallback = `url('assets/img/card/${isLegend ? 'bg_balance_legend.png' : 'bg_balance.png'}')`;
            bgCss = bgCss ? `${bgCss}, ${fallback}` : fallback;
        }

        const switchHtml = this._slotCpuSwitchHtml(playerId, slotIndex);
        const bodyImg = bodyImageFile(playerId, this._isSlotCPU(playerId, slotIndex), charData);

        return `
            ${switchHtml}
            <div class="char-background" style="background-image: ${bgCss};"></div>
            <div class="preview-char-img is-selected">
                <div class="anim-wrapper">
                    <div class="rikishi-body" style="${bodyAnimStyle}">
                        <img src="${Dressing.bodySrc(bodyImg, charData.id, playerId)}" class="body-img" style="${bodyImgStyle}">
                        <div class="head" style="background-image:url('${faceImagePath(charData.img)}'); top: ${headTop}px; display: block; width:100px; height:100px; transform: translateY(${(50 * 1.15 * (1 - headSizeMul(hVal))).toFixed(1)}px) scale(${(1.15 * headSizeMul(hVal)).toFixed(3)}); left:50%; transform-origin: center center; margin-left: -50px; position:absolute;">${typeof Dressing !== 'undefined' ? Dressing.headInner(charData.id, faceImagePath(charData.img), playerId) : ''}</div>
                    </div>
                </div>
            </div>
            <div class="vertical-name"><span class="vertical-main" style="--n:${[...String(charData.name || '')].length}">${charData.name}</span>${charData.nickname ? `<span class="vertical-nickname">${charData.nickname}</span>` : ''}</div>
        `;
    }

    // ランダム枠の表示。取組開始までは誰か分からないよう、ランダムの画像と名前だけを出す
    _getRandomSlotHtml(playerId, slotIndex) {
        return `
            ${this._slotCpuSwitchHtml(playerId, slotIndex)}
            <div class="random-slot-fill"></div>
            <img src="${RANDOM_CHAR_IMG}" class="random-slot-img" alt="ランダム">
            <div class="vertical-name"><span class="vertical-main">ランダム</span></div>
        `;
    }

    _isSlotCPU(playerId, slotIndex) {
        const st = this.game && this.game.state ? this.game.state : null;
        return !!(st && st.slotCPU && st.slotCPU[playerId] && st.slotCPU[playerId][slotIndex]);
    }

    // スロット単位のCPU設定スイッチ
    _slotCpuSwitchHtml(playerId, slotIndex) {
        const st = this.game && this.game.state ? this.game.state : null;
        const isCPU = this._isSlotCPU(playerId, slotIndex);
        const curLevel = (st && st.slotLevel && st.slotLevel[playerId]) ? st.slotLevel[playerId][slotIndex] : 3;

        const levels = [
            { v: 7, l: "横綱" }, { v: 6, l: "大関" }, { v: 5, l: "関脇" },
            { v: 4, l: "小結" }, { v: 3, l: "前頭" }, { v: 2, l: "十両" }, { v: 1, l: "幕下" }
        ];
        const options = levels.map(L => `<option value="${L.v}" ${L.v === curLevel ? 'selected' : ''}>${L.l}</option>`).join('');
        return `
            <div class="slot-cpu-switch ${isCPU ? 'is-cpu' : ''}" onpointerdown="event.stopPropagation();" onmousedown="event.stopPropagation();">
                <label class="switch" onpointerdown="event.stopPropagation();">
                    <input type="checkbox" ${isCPU ? 'checked' : ''} onchange="window.teamGame.ui.toggleSlotCPU('${playerId}', ${slotIndex}, this.checked)">
                    <span class="slider round"></span>
                </label>
                <select class="custom-select slot-cpu-level" style="${isCPU ? '' : 'display:none;'}" onpointerdown="event.stopPropagation();" onchange="window.teamGame.ui.setSlotLevel('${playerId}', ${slotIndex}, this.value)">
                    ${options}
                </select>
            </div>`;
    }

    // スロットのCPU切替（体画像・ラベル・段位表示を更新）
    toggleSlotCPU(playerId, slotIndex, checked, fromNet = false) {
        if (!this.game.state.slotCPU[playerId]) this.game.state.slotCPU[playerId] = [false, false, false];
        this.game.state.slotCPU[playerId][slotIndex] = checked;
        if (!fromNet && typeof Online !== 'undefined') Online.onSlotCpuChanged(playerId, slotIndex);
        const slot = document.getElementById(`${playerId}-slot-${slotIndex}`);
        if (!slot) return;
        const bodyImg = slot.querySelector('.body-img');
        if (bodyImg) {
            // Player復帰時にドレス姿へ戻せるよう、そのスロットの力士から体画像を決める
            const charId = (this.game.state.teams[playerId] || [])[slotIndex];
            const charData = (charId !== null && charId !== undefined)
                ? RIKISHI_DATA.find(d => d.id === charId) : null;
            bodyImg.src = Dressing.bodySrc(bodyImageFile(playerId, checked, charData), charData ? charData.id : null, playerId);
        }
        const cont = slot.querySelector('.slot-cpu-switch');
        if (cont) cont.classList.toggle('is-cpu', checked);
        const lvl = slot.querySelector('.slot-cpu-level');
        if (lvl) lvl.style.display = checked ? '' : 'none';
    }

    setSlotLevel(playerId, slotIndex, value, fromNet = false) {
        if (!this.game.state.slotLevel[playerId]) this.game.state.slotLevel[playerId] = [3, 3, 3];
        this.game.state.slotLevel[playerId][slotIndex] = parseInt(value);
        if (!fromNet && typeof Online !== 'undefined') Online.onSlotCpuChanged(playerId, slotIndex);
    }

    // 力士の詳細カード（個人戦と同じパラメータ詳細＋レーダー）を画面中央に大きく表示
    showCharDetail(charId) {
        const existing = document.getElementById('char-detail-overlay');
        if (existing) existing.remove();

        const ov = document.createElement('div');
        ov.id = 'char-detail-overlay';
        ov.className = 'char-detail-overlay';
        ov.innerHTML = `<div class="char-detail-card"><div class="preview-box" id="preview-detailview"></div></div>`;
        document.body.appendChild(ov);

        // 個人戦のプレビュー描画をそのまま流用してカードを構築
        if (typeof game !== 'undefined' && game.ui && typeof game.ui.updatePreview === 'function') {
            game.ui.updatePreview('detailview', charId);
        }

        // カード以外（背景）をクリックしたら閉じる
        ov.addEventListener('click', (e) => { if (e.target === ov) ov.remove(); });
    }
    _getEmptySlotHtml(playerId) {
        const imgName = `assets/img/body/${playerId}.png`;
        const emptyBodyScale = 0.912;

        return `
            <div class="preview-char-img">
                <div class="anim-wrapper">
                    <div class="rikishi-body" style="transform-origin: bottom center;">
                        <img src="${imgName}" class="body-img" style="transform: scale(${emptyBodyScale}, ${emptyBodyScale}); transform-origin: bottom center;">
                        <div class="head empty-dock-face" style="background-image:url('assets/img/card/face_slot.png'); background-size: contain; background-repeat: no-repeat; background-position: center; width: 450px; height: 450px; top: -100px; left: 50%; transform: translateX(-50%) scale(1.15); display: block; animation: dock-blink 2s ease-in-out infinite; opacity: 0.3;"></div>
                    </div>
                </div>
            </div>
        `;
    }

    checkStartCondition() {
        // 公式戦・団体戦の相手探し前は自分の3人だけ、ふだんは両方の3人がそろってコストを守れていれば準備完了
        const online = typeof Online !== 'undefined' && Online.active;
        const prepick = online && Online.prepick;
        const teams = (prepick ? ['p1'] : ['p1', 'p2']).map(p => this.game.state.teams[p]);
        const full = teams.every(t => t.every(id => id !== null));
        const isCostOk = teams.every(t => this.teamCost(t) <= this.MAX_COST);
        const isReady = full && isCostOk;

        const container = document.getElementById('team-char-title-container');
        const headerImg = document.getElementById('team-select-header-img');
        const instrText = document.getElementById('team-select-instruction-text');


        if (container) container.classList.toggle('torikumi-obi-mode', isReady);
        if (headerImg) {
            headerImg.src = isReady ? 'assets/img/ui/heading_start.webp' : 'assets/img/ui/heading_select.webp';
            headerImg.classList.toggle('ready-aura', isReady);
            headerImg.style.cursor = isReady ? 'pointer' : 'default';
            // 押した時：相手を探す前なら相手を探す。遠隔は部屋を作った側のルールで両者同時に始める
            headerImg.onclick = !isReady ? null : () => {
                if (prepick) Online.beginSearch();
                else if (online) Online.requestTeamStart();
                else Stages.openPicker(() => this.game.startTeamMatch());   // 土俵を選んでから始める
            };
        }
        if (!instrText) return;
        instrText.style = '';
        const displayMax = this.MAX_COST >= 99 ? '∞' : this.MAX_COST;
        if (isReady) {
            instrText.textContent = (typeof MenuNav !== 'undefined') ? MenuNav.readyText() : '↑ をクリックしてゲーム開始だ！';
        } else if (full && !isCostOk) {
            instrText.innerHTML = `<span style="color:#ef4444; font-weight:bold;">コストオーバーです（ 上限  ${displayMax} ）</span>`;
        } else if (prepick) {
            instrText.innerHTML = `コスト${this.MAX_COST}以下の3人を選べ！`;
        } else if (this.MAX_COST >= 99) {
            instrText.innerHTML = '好きな3人組を編成しろ！';
        } else {
            // ここで数字が最新の MAX_COST に書き換わります
            instrText.innerHTML = `コスト合計が<span style="color:#FFF; -webkit-text-stroke:1px #000; font-size:2rem; font-family:'tamanegi', sans-serif; font-weight:900; padding:0 4px; vertical-align:baseline;">${this.MAX_COST}</span>以下になるように3人組を編成しろ！`;
        }
    }
}