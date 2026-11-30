/**
 * tools/try_voice.js
 * 新弟子の読み上げ（js/room/yomi_voice.js）を、ゲームと同じ処理で WAV に書き出して試し聞きする。
 *   使い方: node tools/try_voice.js ひのくに あおにしき:0,1,1,0,-1 …（: の後はアクセント。省くと平板）
 *   出力:   tools/voice_samples/<よみ>.wav
 * ブラウザの音の仕組み（Web Audio）のうち、読み上げで使う所だけをまねて、音を混ぜ合わせる。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');

// --- Web Audio の代わり（ゲインの予約・音の再生予約・書き出しだけ） ---
class AudioBufferLite {
    constructor({ numberOfChannels = 1, length, sampleRate }) {
        this.length = length; this.sampleRate = sampleRate; this.numberOfChannels = numberOfChannels;
        this._d = new Float32Array(length);
    }
    getChannelData() { return this._d; }
}
class Param {
    constructor(v) { this.value = v; this.ev = []; }
    setValueAtTime(v, t) { this.ev.push({ t, v, ramp: false }); }
    linearRampToValueAtTime(v, t) { this.ev.push({ t, v, ramp: true }); }
    at(t) {
        if (!this.ev.length) return this.value;
        let prev = { t: -Infinity, v: this.value };
        for (const e of this.ev) {
            if (t < e.t) return e.ramp ? prev.v + (e.v - prev.v) * (t - prev.t) / (e.t - prev.t) : prev.v;
            prev = e;
        }
        return prev.v;
    }
}
class OfflineCtx {
    constructor(ch, length, rate) { this.length = length; this.sampleRate = rate; this.currentTime = 0; this.sources = []; this.destination = { kind: 'dest' }; }
    createGain() { const g = { gain: new Param(1), out: null, connect(n) { this.out = n; } }; return g; }
    createBufferSource() {
        const ctx = this;
        const s = { buffer: null, out: null, connect(n) { this.out = n; }, start(when, off = 0, dur) { this.when = when; this.off = off; this.dur = dur; ctx.sources.push(this); } };
        return s;
    }
    async startRendering() {
        const out = new AudioBufferLite({ length: this.length, sampleRate: this.sampleRate });
        const o = out.getChannelData();
        for (const s of this.sources) {
            const src = s.buffer.getChannelData(), r = s.buffer.sampleRate;
            const rate = s.rate || 1;
            const n0 = Math.floor(s.when * this.sampleRate), n1 = Math.min(this.length, Math.floor((s.when + s.dur / rate) * this.sampleRate));
            for (let n = Math.max(0, n0); n < n1; n++) {
                const t = n / this.sampleRate;
                const pos = (s.off + (t - s.when) * rate) * r, i = Math.floor(pos), f = pos - i;
                if (i + 1 >= src.length) break;
                let v = src[i] * (1 - f) + src[i + 1] * f;
                for (let node = s.out; node && node !== this.destination; node = node.out) v *= node.gain.at(t);
                o[n] += v;
            }
        }
        return out;
    }
}

// --- yomi_voice.js をそのまま読み込む（音のファイルはディスクから） ---
const sandbox = {
    window: {}, console, setTimeout, Promise, Math, String, Object, Uint8Array, Float32Array, JSON,
    AudioBuffer: AudioBufferLite, OfflineAudioContext: OfflineCtx,
    fetch: async (url) => {
        const buf = fs.readFileSync(path.join(ROOT, url));
        return { json: async () => JSON.parse(buf.toString('utf8')), arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length) };
    }
};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/room/yomi_voice.js'), 'utf8'), sandbox);
const YomiVoice = sandbox.window.YomiVoice;

function wav(buf) {
    const d = buf.getChannelData(), n = d.length, b = Buffer.alloc(44 + n * 2);
    b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12);
    b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(buf.sampleRate, 24);
    b.writeUInt32LE(buf.sampleRate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
    for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, d[i])) * 32767), 44 + i * 2);
    return b;
}

(async () => {
    const words = process.argv.slice(2);
    if (!words.length) { console.error('よみがなを指定してください'); process.exit(1); }
    const dir = path.join(__dirname, 'voice_samples');
    fs.mkdirSync(dir, { recursive: true });
    for (const y of words) {
        const [yomi, acc] = y.split(':');
        const accent = acc ? acc.split(',').map(Number) : YomiVoice.defaultAccent(yomi);
        const buf = await YomiVoice.render(yomi, accent);
        fs.writeFileSync(path.join(dir, `${yomi}${acc ? '_' + acc.replace(/,/g, '') : ''}.wav`), wav(buf));
        console.log(`${yomi}: ${YomiVoice.plan(yomi, accent).map(p => (p.alias || '（休み）') + '(' + p.lvl + ')').join(' / ')}`);
    }
})();
