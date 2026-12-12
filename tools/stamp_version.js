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
// card.html：管理部屋のカードだけの画面。kanri/index.html：管理部屋
const PAGES = ['index.html', 'card.html', 'kanri/index.html'];

// 管理部屋は、使う書体（M PLUS Rounded 1c の太字 700・800 と Yuji Syuku）の分だけを読む（css/webfonts.css は 1MB あり、ほかの書体も入っている）
//   css/webfonts.css から切り出して kanri/fonts.css に書く（css/ と kanri/ は同じ深さなので、中の ../assets/ はそのまま使える）
{
    const KEEP = [["'M PLUS Rounded 1c'", '700'], ["'M PLUS Rounded 1c'", '800'], ["'Yuji Syuku'", '400']];
    const src = fs.readFileSync(path.join(ROOT, 'css/webfonts.css'), 'utf8');
    const blocks = src.match(/@font-face\s*\{[^}]*\}/g) || [];
    const keep = blocks.filter(b => KEEP.some(([f, w]) => b.includes('font-family: ' + f) && new RegExp('font-weight:\\s*' + w + ';').test(b)));
    fs.writeFileSync(path.join(ROOT, 'kanri/fonts.css'), '/* kanri/fonts.css  ※tools/stamp_version.js が css/webfonts.css から作る。直接編集しないこと */\n' + keep.join('\n') + '\n');
    console.log(`kanri/fonts.css: ${keep.length} / ${blocks.length} 個の書体の区切り`);
}

// 化粧まわしの景品の絵（化粧まわし全体を 1 枚の絵に。tools/make_kesho_art.js。Edge で作る）
try { console.log(require('child_process').execFileSync(process.execPath, [path.join(__dirname, 'make_kesho_art.js')], { encoding: 'utf8', timeout: 240000 }).trim()); }
catch (e) { console.log('化粧まわしの景品の絵を作れませんでした：' + e.message); }

// 管理部屋の一覧に出す小さい絵（tools/make_thumbs.ps1。Windows の時だけ）
if (process.platform === 'win32') {
    try { console.log(require('child_process').execFileSync('powershell', ['-ExecutionPolicy', 'Bypass', '-Command', `[Console]::OutputEncoding = [Text.Encoding]::UTF8; & '${path.join(__dirname, 'make_thumbs.ps1')}'`], { encoding: 'utf8' }).trim()); }
    catch (e) { console.log('サムネを作れませんでした：' + e.message); }
}

for (const page of PAGES) {
    const file = path.join(ROOT, page);
    let html = fs.readFileSync(file, 'utf8');
    let count = 0;
    // <script src="〇〇.js"> と <link ... href="〇〇.css">（ページからの場所。すでに付いている ?v= は付け直す。http から始まる物は触らない）
    html = html.replace(/((?:src|href)=")((?!https?:)[^"?#]+\.(?:js|css))(\?v=[0-9a-z]+)?(")/g, (all, pre, rel, old, post) => {
        const target = path.join(path.dirname(file), rel);
        if (!fs.existsSync(target)) return all;
        const hash = crypto.createHash('sha1').update(fs.readFileSync(target)).digest('hex').slice(0, 8);
        count++;
        return `${pre}${rel}?v=${hash}${post}`;
    });
    // タイトル画面の下の「Ver.」を、実行した日時（日本時間・分まで）にする（例：Ver.202612061634）
    const jst = new Date(Date.now() + 9 * 3600 * 1000).toISOString();
    const stamp = jst.slice(0, 16).replace(/[-T:]/g, '');
    html = html.replace(/(<div class="version-info">[^<]*?Ver\.)[^<]*(<\/div>)/, `$1${stamp}$2`);
    html = html.replace(/(<title>[^<]*?Ver\.)[^<]*(<\/title>)/, `$1${stamp}$2`);
    fs.writeFileSync(file, html);
    console.log(`${page}: ${count} 個のファイルに印を付けました（Ver.${stamp}）`);
}
