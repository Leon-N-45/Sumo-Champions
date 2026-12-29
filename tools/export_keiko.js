/**
 * tools/export_keiko.js
 *
 * 稽古の文（js/room/keiko.js の CHAPTERS・LESSONS）を、スプシに取り込める表（CSV）にして書き出す。
 *   実行:  node tools/export_keiko.js
 *   出力:  docs/keiko_sheet.csv（Excel でも文字化けしないよう、頭に BOM を付ける）
 *
 * スプシでは「ファイル → インポート → アップロード」でこの CSV を選び、「新しいシートを挿入する」で KEIKO シートにする。
 * ゲームが読むのは 稽古ID・項目・文 の3つの欄だけ（ほかの欄は、どこの文かを見分けるための物）。
 * 文の中の改行は、ゲームでは <br>（改行）になる。{前} {後} {上} {下} {組} はその人の操作の名前に、{pick} は相手の手に置き換わる。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'js', 'room', 'keiko.js');
const OUT = path.join(ROOT, 'docs', 'keiko_sheet.csv');

const ctx = { window: {}, document: {}, console };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(SRC, 'utf8') + '\n;this.__K = Keiko;', ctx);
const K = ctx.__K;

const NAMES = { title: '稽古の名前', intro: 'はじめの説明（窓）', text: '右下の文', clear: 'あっぱれ！の窓の文', touch: '右下の文（スマホ）' };
const GOAL = { label: 'やることの名前', text: 'この間の右下の文', whenMiss: 'やり損ねた時の文' };
const cell = v => {
    const s = String(v == null ? '' : v).replace(/<br\s*\/?>/gi, '\n');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const rows = [['章', '稽古ID', '稽古', '項目', 'どこの文か', '文']];
K.CHAPTERS.forEach(c => {
    rows.push([c.title, '章:' + c.id, '', 'title', '章の番号', c.title]);
    rows.push([c.title, '章:' + c.id, '', 'sub', '章の名前', c.sub]);
});
[...K.LESSONS, ...K.PARTS].forEach(l => {
    const ch = (K.CHAPTERS.find(c => c.id === l.ch) || {}).title || '';
    ['title', 'intro', 'text', 'clear', 'touch'].forEach(k => {
        if (typeof l[k] === 'string') rows.push([ch, l.id, l.title, k, NAMES[k], l[k]]);
    });
    (l.goals || []).forEach((g, i) => {
        ['label', 'text', 'whenMiss'].forEach(k => {
            if (typeof g[k] === 'string') rows.push([ch, l.id, l.title, `goal${i + 1}.${k}`, `やること${i + 1}：${GOAL[k]}`, g[k]]);
        });
    });
});

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, '﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n', 'utf8');
console.log(`書き出しました: docs/keiko_sheet.csv（${rows.length - 1} 行）`);
