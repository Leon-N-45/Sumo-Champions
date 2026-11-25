/**
 * tools/stamp_version.js
 *
 * index.html が読み込む js・css に、ファイルの中身から作った印（?v=xxxxxxxx）を付ける。
 * 中身が変わったファイルだけ印が変わるので、公開した後にブラウザが古い版を使い続けることがなくなる
 * （遠隔の対戦で、相手と版が食い違って対戦できない、ということも起きにくくなる）。
 *
 *   実行:  node tools/stamp_version.js
 *
 * 公開する前に毎回実行すること（中身が変わっていなければ何も変わらない）。
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const PAGES = ['index.html'];

for (const page of PAGES) {
    const file = path.join(ROOT, page);
    let html = fs.readFileSync(file, 'utf8');
    let count = 0;
    // <script src="js/〇〇.js"> と <link ... href="css/〇〇.css">（すでに付いている ?v= は付け直す）
    html = html.replace(/((?:src|href)=")((?:js|css)\/[^"?#]+\.(?:js|css))(\?v=[0-9a-f]+)?(")/g, (all, pre, rel, old, post) => {
        const target = path.join(ROOT, rel);
        if (!fs.existsSync(target)) return all;
        const hash = crypto.createHash('sha1').update(fs.readFileSync(target)).digest('hex').slice(0, 8);
        count++;
        return `${pre}${rel}?v=${hash}${post}`;
    });
    fs.writeFileSync(file, html);
    console.log(`${page}: ${count} 個のファイルに印を付けました`);
}
