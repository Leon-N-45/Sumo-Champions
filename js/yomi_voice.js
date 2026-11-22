/**
 * yomi_voice.js
 * 新弟子の四股名を、UTAU 音源（ヒノロイド・連続音）の声で読み上げる。
 *
 *   音のファイルは tools/build_voice.js で作る（assets/voice/hinoroid.bin / .json）。
 *   よみがな（ひらがな）を「- ひ」「i の」「o く」…のように、前の音の母音からつながる音の並びにして、
 *   UTAU と同じ考え方（先行発声・オーバーラップ）で少しずつ重ねながら鳴らす。
 *
 *   SoundFX.playVoice('yomi:ひのくに') のように渡すと、ここで読み上げる（力士の名前の声と同じ所で鳴る）。
 */
const YomiVoice = {
    BASE: 'assets/voice/hinoroid',
    MORA_SEC: 0.19,        // 1音の長さ（ゆっくりめの方が本人に近い）
    LAST_SEC: 0.55,        // 最後の音を伸ばす長さ
    FADE_SEC: 0.12,        // 最後の音の消え方
    JOIN_FADE: 0.06,       // 次の音へ移る時に、前の音が消える長さ
    index: null,
    bin: null,
    rate: 22050,
    ctx: null,
    cache: new Map(),
    loading: null,

    /** 音のファイルを読む（最初に使う時に1回だけ） */
    load() {
        if (this.loading) return this.loading;
        this.loading = Promise.all([
            fetch(this.BASE + '.json').then(r => r.json()),
            fetch(this.BASE + '.bin').then(r => r.arrayBuffer())
        ]).then(([j, b]) => {
            this.index = j.aliases;
            this.rate = j.rate;
            this.bin = new Uint8Array(b);
        }).catch(e => { console.warn('読み上げの声を読み込めませんでした', e); this.loading = null; throw e; });
        return this.loading;
    },

    audioCtx() {
        if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        return this.ctx;
    },

    // --- IMA ADPCM をほどく ---
    STEP: [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118,
        130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282,
        1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493,
        10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767],
    IDX: [-1, -1, -1, -1, 2, 4, 6, 8],

    /** 1つの音（エイリアス）を AudioBuffer にする（一度ほどいたものは取っておく） */
    buffer(alias) {
        if (this.cache.has(alias)) return this.cache.get(alias);
        const a = this.index && this.index[alias];
        if (!a) return null;
        const buf = new AudioBuffer({ numberOfChannels: 1, length: a.n, sampleRate: this.rate });
        const out = buf.getChannelData(0);
        let pred = a.p, index = a.i;
        for (let i = 0; i < a.n; i++) {
            const byte = this.bin[a.o + (i >> 1)];
            const code = (i & 1) ? (byte >> 4) : (byte & 15);
            const step = this.STEP[index];
            let delta = step >> 3;
            if (code & 4) delta += step;
            if (code & 2) delta += step >> 1;
            if (code & 1) delta += step >> 2;
            pred += (code & 8) ? -delta : delta;
            pred = pred < -32768 ? -32768 : pred > 32767 ? 32767 : pred;
            index += this.IDX[code & 7];
            index = index < 0 ? 0 : index > 88 ? 88 : index;
            out[i] = pred / 32768;
        }
        // 声が実際に出始める所（言い始めの音は、頭に無音があるので、そこを飛ばして鳴らす）
        let first = 0;
        while (first < a.n && Math.abs(out[first]) < 0.012) first++;
        const onset = Math.max(0, first / this.rate - 0.015);
        const item = { buf, pre: a.pre / 1000, ovl: a.ovl / 1000, onset };
        this.cache.set(alias, item);
        return item;
    },

    // ---------------------------------------------------------------
    // よみがな → 音の並び
    // ---------------------------------------------------------------
    SMALL: 'ぁぃぅぇぉゃゅょゎ',
    VOWEL_OF: (() => {
        const m = {};
        const rows = {
            a: 'あかがさざただなはばぱまやらわ',
            i: 'いきぎしじちぢにひびぴみり',
            u: 'うくぐすずつづぬふぶぷむゆるヴ',
            e: 'えけげせぜてでねへべぺめれ',
            o: 'おこごそぞとどのほぼぽもよろを'
        };
        Object.entries(rows).forEach(([v, s]) => [...s].forEach(c => { m[c] = v; }));
        m['ん'] = 'n';
        return m;
    })(),
    SMALL_VOWEL: { 'ぁ': 'a', 'ぃ': 'i', 'ぅ': 'u', 'ぇ': 'e', 'ぉ': 'o', 'ゃ': 'a', 'ゅ': 'u', 'ょ': 'o', 'ゎ': 'a' },
    VOWEL_KANA: { a: 'あ', i: 'い', u: 'う', e: 'え', o: 'お', n: 'ん' },

    /** カタカナをひらがなにし、読めない文字を除く */
    normalize(s) {
        return String(s || '')
            .replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60))
            .replace(/ゔ/g, 'ヴ')
            .replace(/[^ぁ-んヴー]/g, '');
    },

    /** 1音ずつに分ける（小さい「ゃ」などは前の音とまとめる） */
    morae(yomi) {
        const s = this.normalize(yomi);
        const out = [];
        for (const c of s) {
            if (this.SMALL.includes(c) && out.length && out[out.length - 1].kana !== 'っ' && out[out.length - 1].kana !== 'ー') {
                const last = out[out.length - 1];
                last.kana += c;
                last.v = this.SMALL_VOWEL[c];
                continue;
            }
            if (c === 'っ' || c === 'ー') { out.push({ kana: c, v: null }); continue; }
            const v = this.VOWEL_OF[c] || this.SMALL_VOWEL[c];
            if (!v) continue;
            out.push({ kana: c, v });
        }
        return out;
    },

    /** 音の並びを、使う音（エイリアス）と休みの並びにする。accent は1音ごとの高さ（-2〜2） */
    plan(yomi, accent = []) {
        const list = [];
        let prev = null;   // 直前の母音（言い始め・っ の後は null）
        const alt = { 'を': 'お', 'ぢ': 'じ', 'づ': 'ず', 'ゎ': 'わ' };
        this.morae(yomi).forEach((m, idx) => {
            const lvl = Number.isFinite(+accent[idx]) ? Math.max(-2, Math.min(2, +accent[idx])) : 0;
            if (m.kana === 'っ') { list.push({ rest: true, lvl }); prev = null; return; }
            let kana = m.kana, v = m.v;
            if (kana === 'ー') {                       // 伸ばす：前の母音をもう一度
                if (!prev) return;
                kana = this.VOWEL_KANA[prev];
                v = prev;
            }
            kana = alt[kana] || kana;
            const tries = prev ? [`${prev} ${kana}`, `- ${kana}`] : [`- ${kana}`];
            const alias = tries.find(a => this.index && this.index[a]);
            if (!alias) { prev = v; return; }        // 音源に無い音は飛ばす
            list.push({ alias, v, lvl });
            prev = v;
        });
        return list;
    },

    /** そのよみがなに使う音を、先にほどいておく */
    warm(yomi) {
        if (!this.index) return;
        this.plan(yomi).forEach(p => { if (p.alias) this.buffer(p.alias); });
    },

    /** そのよみがなを呼べるように、声を読み込んで使う音をほどいておく（同じよみがなは1回だけ） */
    prepared: new Set(),
    prepare(yomi) {
        const y = this.normalize(yomi);
        if (!y || this.prepared.has(y)) return;
        this.prepared.add(y);
        this.load().then(() => this.warm(y)).catch(() => {});
    },

    /** はじめのアクセント：1音目は低く、2音目から高く（平板。名前によくある形） */
    defaultAccent(yomi) {
        return this.morae(yomi).map((m, i) => (i === 0 ? 0 : 1));
    },

    /** 'yomi:ひのくに|0,1,1,1' の形にする・読む（力士の声の欄に入れる） */
    encode(yomi, accent) {
        const y = this.normalize(yomi);
        if (!y) return '';
        return `yomi:${y}|${(accent || []).join(',')}`;
    },
    decode(str) {
        const [y, a] = String(str || '').split('|');
        return { yomi: y || '', accent: a ? a.split(',').map(Number) : [] };
    },

    // ---------------------------------------------------------------
    // 読み上げる
    // ---------------------------------------------------------------
    GAIN: 1.35,            // 全体の音量（音源は小さめに録られているので少し上げる）
    SEMI_PER_LEVEL: 2,     // アクセントの1段の高さ（半音）
    BASE_SEMI: -2,         // 全体の高さ（半音）。低めの方が本人に近い

    /** よみがなを読み上げる。鳴り終わる頃に解決する Promise を返す */
    async speak(yomi, volume = 1, accent = []) {
        try { await this.load(); } catch (e) { return; }
        const ctx = this.audioCtx();
        const total = this.schedule(ctx, yomi, volume, ctx.currentTime + 0.05, accent);
        if (total > 0) await new Promise(r => setTimeout(r, total * 1000 + 50));
    },

    /** 試しに聞く用：読み上げを音のデータ（AudioBuffer）にする */
    async render(yomi, accent = [], sampleRate = 44100) {
        await this.load();
        const len = Math.ceil(sampleRate * (0.8 + this.morae(yomi).length * this.MORA_SEC + this.LAST_SEC));
        const ctx = new OfflineAudioContext(1, len, sampleRate);
        this.schedule(ctx, yomi, 1, 0.02, accent);
        return ctx.startRendering();
    },

    /** 音の出口。音が割れないよう、大きくなりすぎた所だけを抑える（リミッター）。出口ごとに1つだけ作る */
    outputOf(ctx) {
        if (!ctx.createDynamicsCompressor) return ctx.destination;
        if (!ctx._yomiOut) {
            const comp = ctx.createDynamicsCompressor();
            comp.threshold.value = -6; comp.knee.value = 6; comp.ratio.value = 8;
            comp.attack.value = 0.003; comp.release.value = 0.1;
            comp.connect(ctx.destination);
            ctx._yomiOut = comp;
        }
        return ctx._yomiOut;
    },

    /** 音を並べて鳴らす予約をする。鳴り終わるまでの秒数を返す */
    schedule(ctx, yomi, volume, startAt, accent = []) {
        const plan = this.plan(yomi, accent);
        if (!plan.length) return 0;
        const out = ctx.createGain();
        out.gain.value = volume * this.GAIN;
        out.connect(this.outputOf(ctx));

        const D = this.MORA_SEC;
        // 音ごとの「言い始め（先行発声の点）」の時刻
        let t = 0;
        const notes = plan.map(p => { const n = { ...p, at: t }; t += D; return n; });
        // 前の音が短いので、先行発声（前の母音を含む）は前の音の長さに合わせて縮める。
        // 高くした音は速く再生されるので、その分だけ元の音の長さを使う
        const items = notes.map((n, i) => ({ n, i })).filter(({ n }) => !n.rest).map(({ n, i }) => {
            const it = this.buffer(n.alias);
            const before = i > 0 ? notes[i - 1] : null;
            const rate = Math.pow(2, (n.lvl * this.SEMI_PER_LEVEL + this.BASE_SEMI) / 12);
            // 言い始め（最初・っ の後）は、頭の無音を飛ばして声の出る所から鳴らす（選んでから声が出るまでの間を短く）
            const head = !before || before.rest;
            const lead = head
                ? Math.max(0.02, (it.pre - Math.min(it.onset, it.pre - 0.02)) / rate)
                : Math.min(it.pre / rate, D * 0.75);
            const ovl = (!before || before.rest) ? 0.005 : Math.min(it.ovl, lead * 0.4);
            return { ...n, idx: i, it, rate, lead, ovl };
        });
        const t0 = startAt + (items.length ? items[0].lead : 0);   // 最初の音の言い始め
        let endAll = startAt;

        const play = (n, startTime, bufPos, dur, env) => {
            const src = ctx.createBufferSource();
            src.buffer = n.it.buf;
            if (src.playbackRate) src.playbackRate.value = n.rate;
            else src.rate = n.rate;
            const g = ctx.createGain();
            src.connect(g); g.connect(out);
            env(g.gain);
            src.start(startTime, bufPos, dur * n.rate);
        };

        items.forEach((n, k) => {
            const next = items[k + 1];
            const last = !next || next.idx !== n.idx + 1;   // 次が無い・次の前に休み
            const s = t0 + n.at - n.lead;                                          // この音を鳴らし始める時刻
            const from = n.it.pre - n.lead * n.rate;                               // 音の頭（前の母音）を飛ばす分
            const onset = t0 + n.at;                                               // 言い始め（母音の始まり）
            if (!last) {
                // 母音は次の音の言い始めまで鳴らし、その直前で消す。
                // 次の音の頭（前の母音＋子音）と重なる間は両方が鳴るので、すき間ができない
                const end = t0 + next.at;
                const fade = Math.min(this.JOIN_FADE, end - (s + n.ovl));
                play(n, s, from, end - s, g => {
                    g.setValueAtTime(0, s); g.linearRampToValueAtTime(1, s + n.ovl);
                    g.setValueAtTime(1, end - fade); g.linearRampToValueAtTime(0, end);
                });
                return;
            }
            // 最後の音（または「っ」の前の音）：母音を伸ばす。
            // 録音の母音は短いので、安定した所を少しずつずらしながら重ねて引き延ばす
            const hold = next ? D : this.LAST_SEC;
            const end = onset + hold;
            endAll = Math.max(endAll, end);
            const mainEnd = Math.min(end, onset + 0.24);
            play(n, s, from, mainEnd - s, g => {
                g.setValueAtTime(0, s); g.linearRampToValueAtTime(1, s + n.ovl);
                if (mainEnd < end) { g.setValueAtTime(1, mainEnd - 0.07); g.linearRampToValueAtTime(0, mainEnd); }
                else { g.setValueAtTime(1, end - this.FADE_SEC); g.linearRampToValueAtTime(0, end); }
            });
            if (mainEnd >= end) return;
            const G = 0.14 / n.rate;             // 1つの粒の長さ（実際の時間）
            const hop = G / 2;
            const jitter = [0.06, 0.10, 0.08, 0.12, 0.07, 0.11];
            let k2 = 0;
            for (let gs = mainEnd - 0.07; gs < end - 0.01; gs += hop, k2++) {
                const ge = Math.min(gs + G, end);
                const mid = Math.min(gs + G / 2, ge);
                const fadeOut = ge >= end - 1e-6;
                play(n, gs, n.it.pre + jitter[k2 % jitter.length], ge - gs, g => {
                    g.setValueAtTime(0, gs); g.linearRampToValueAtTime(1, mid);
                    if (fadeOut) {
                        const fs = Math.max(mid, end - this.FADE_SEC);
                        g.setValueAtTime(1, fs); g.linearRampToValueAtTime(0, end);
                    } else g.linearRampToValueAtTime(0, ge);
                });
            }
        });
        return endAll - startAt;
    }
};
window.YomiVoice = YomiVoice;
// ゲームを開いてから少し後に、よみがなのある新弟子の声だけ先に用意する（初めて呼ぶ時に待たないように）。
// 新弟子がいなければ、声は読み込まない
setTimeout(() => {
    if (typeof CustomRikishi === 'undefined') return;
    CustomRikishi.load().forEach(r => { if (r.yomi) YomiVoice.prepare(r.yomi); });
}, 3000);
