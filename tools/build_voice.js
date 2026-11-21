/**
 * tools/build_voice.js
 * UTAU 音源（連続音）から、新弟子の四股名の読み上げに使う音を切り出して、ゲーム用の小さなファイルにする。
 *
 *   使い方: node tools/build_voice.js "<音源のフォルダ>" [出力名]
 *     例:   node tools/build_voice.js "G:/バックアップ/Creative/Noguchibeya/Vtuber/ヒノロイド/ヒノロイド　音声" hinoroid
 *   出力:   assets/voice/<出力名>.bin （音。4ビットADPCM・22050Hz・モノラル）
 *           assets/voice/<出力名>.json（どの音がどこにあるかの一覧と、oto.ini の値）
 *
 * oto.ini（Shift_JIS）の各行から、エイリアス（例「- か」「a か」）ごとに
 * 左ブランクの位置から SEG_MS ミリ秒だけ切り出す。番号つきの予備（い2 など）は使わない。
 * 音の大きさは全体でそろえて（いちばん大きい所を 0.9 に）、44100Hz → 22050Hz に落とす。
 */
const fs = require('fs');
const path = require('path');

const SRC = process.argv[2];
const NAME = process.argv[3] || 'voice';
if (!SRC) { console.error('音源のフォルダを指定してください'); process.exit(1); }

const OUT_RATE = 22050;
const SEG_MS = 640;          // 1つの音として持つ長さ（先行発声 300ms ＋ 最後の音を伸ばす分）

// ---------------------------------------------------------------
// WAV（16bit PCM）を読む
// ---------------------------------------------------------------
function readWav(file) {
    const b = fs.readFileSync(file);
    if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WAVE') throw new Error('WAV ではありません: ' + file);
    let pos = 12, fmt = null, data = null;
    while (pos + 8 <= b.length) {
        const id = b.toString('ascii', pos, pos + 4), size = b.readUInt32LE(pos + 4);
        if (id === 'fmt ') fmt = { ch: b.readUInt16LE(pos + 10), rate: b.readUInt32LE(pos + 12), bits: b.readUInt16LE(pos + 22) };
        if (id === 'data') data = b.subarray(pos + 8, pos + 8 + size);
        pos += 8 + size + (size & 1);
    }
    if (!fmt || !data || fmt.bits !== 16) throw new Error('16bit PCM の WAV だけ使えます: ' + file);
    const n = Math.floor(data.length / 2 / fmt.ch);
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = data.readInt16LE(i * 2 * fmt.ch) / 32768;   // 1ch目
    return { rate: fmt.rate, samples: out };
}

/** 半分の速さに落とす（簡単な低域フィルタ [1,2,1]/4 をかけてから1つおきに取る） */
function halve(x) {
    const n = Math.floor(x.length / 2), y = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        const a = x[2 * i - 1] ?? x[2 * i], b = x[2 * i], c = x[2 * i + 1] ?? x[2 * i];
        y[i] = (a + 2 * b + c) / 4;
    }
    return y;
}

// ---------------------------------------------------------------
// IMA ADPCM（4ビット）
// ---------------------------------------------------------------
const STEP = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118,
    130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282,
    1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493,
    10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767];
const IDX = [-1, -1, -1, -1, 2, 4, 6, 8];

function encodeAdpcm(pcm16, startIndex) {
    let pred = pcm16[0], index = startIndex;
    const out = new Uint8Array(Math.ceil(pcm16.length / 2));
    for (let i = 0; i < pcm16.length; i++) {
        const step = STEP[index];
        let diff = pcm16[i] - pred, code = 0;
        if (diff < 0) { code = 8; diff = -diff; }
        let delta = step >> 3;
        if (diff >= step) { code |= 4; diff -= step; delta += step; }
        if (diff >= step >> 1) { code |= 2; diff -= step >> 1; delta += step >> 1; }
        if (diff >= step >> 2) { code |= 1; delta += step >> 2; }
        pred += (code & 8) ? -delta : delta;
        pred = Math.max(-32768, Math.min(32767, pred));
        index = Math.max(0, Math.min(88, index + IDX[code & 7]));
        if (i & 1) out[i >> 1] |= code << 4; else out[i >> 1] = code;
    }
    return { bytes: out, endIndex: index };
}

// ---------------------------------------------------------------
// oto.ini を読んで切り出す
// ---------------------------------------------------------------
const otoText = new TextDecoder('shift_jis').decode(fs.readFileSync(path.join(SRC, 'oto.ini')));
const entries = [];
const seen = new Set();
otoText.split(/\r?\n/).forEach(line => {
    const m = line.match(/^(.+?)=(.*)$/);
    if (!m) return;
    const p = m[2].split(',');
    const alias = p[0];
    // 番号つきの予備（「い2」など）は使わない
    if (!alias || /\d$/.test(alias) || seen.has(alias)) return;
    seen.add(alias);
    entries.push({ file: m[1], alias, offset: +p[1], pre: +p[4], ovl: +p[5] });
});

const wavCache = new Map();
const segs = [];
let peak = 0;
for (const e of entries) {
    if (!wavCache.has(e.file)) wavCache.set(e.file, readWav(path.join(SRC, e.file)));
    const w = wavCache.get(e.file);
    const s0 = Math.round(e.offset / 1000 * w.rate), len = Math.round(SEG_MS / 1000 * w.rate);
    let seg = w.samples.subarray(s0, s0 + len);
    if (seg.length < len) { const f = new Float32Array(len); f.set(seg); seg = f; }
    if (w.rate === OUT_RATE * 2) seg = halve(seg);
    else if (w.rate !== OUT_RATE) throw new Error(`${w.rate}Hz の音源には対応していません`);
    for (const v of seg) peak = Math.max(peak, Math.abs(v));
    segs.push({ e, seg });
}

const gain = peak > 0 ? 0.9 / peak : 1;
const chunks = [];
const index = {};
let byteOffset = 0;
for (const { e, seg } of segs) {
    const pcm = Int16Array.from(seg, v => Math.max(-32768, Math.min(32767, Math.round(v * gain * 32767))));
    // 最初の数十サンプルで刻み幅をなじませてから、本番の符号化をする（出だしのひずみを減らす）
    const warm = encodeAdpcm(pcm.subarray(0, Math.min(64, pcm.length)), 20).endIndex;
    const { bytes } = encodeAdpcm(pcm, warm);
    index[e.alias] = { o: byteOffset, n: pcm.length, p: pcm[0], i: warm, pre: e.pre, ovl: e.ovl };
    chunks.push(bytes);
    byteOffset += bytes.length;
}

const outDir = path.join(__dirname, '..', 'assets', 'voice');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, NAME + '.bin'), Buffer.concat(chunks.map(c => Buffer.from(c))));
fs.writeFileSync(path.join(outDir, NAME + '.json'), JSON.stringify({ rate: OUT_RATE, aliases: index }));
console.log(`${entries.length} 音を書き出しました: assets/voice/${NAME}.bin（${(byteOffset / 1024 / 1024).toFixed(2)} MB）`);
