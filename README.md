# スモチャン -Sumo Champions-

ブラウザで遊べる2D相撲対戦ゲームです。力士を選んで取組を行い、押し出し・投げ・いなしを駆使して相手を土俵から出すか倒せば勝ちです。個人戦に加え、コスト制限つきで3人組を編成して戦う**団体戦**モードを搭載しています。

> 現在のバージョン: **Ver.20.0.0**

## 特徴

- 🥋 **個人戦** … 1対1の取組。取組数や優勝決定戦の有無を「相撲形式」から選べます。
- 👥 **団体戦** … コスト合計の上限内で3人組を編成して対戦。「二本先取」「勝ち抜き」など取組形式を選択可能。
- 🎮 **コントローラ対応** … キーボード・マウスのほか、USBコントローラ（SFC風の任天堂配置にも対応）だけでタイトルから取組まで遊べます。1P・2Pごとに操作方法を設定画面で選べます。
- 🤖 **多彩なAI** … 思考（力押し／技狙い／素直／変則）× プレイタイプ（パワー／テクニック／スピード／バランス）× レベル（幕下〜横綱の7段階）に個体差を加えたCPU。
- 🎵 **サウンド** … BGM・効果音・ボイスを個別に音量調整可能。選曲機能つき。
- 📊 **外部データ連携** … 力士・楽曲などのデータをGoogleスプレッドシート（CSV公開）から読み込み。通信に失敗しても、同梱のデータで起動します。
- 💻 **アプリ版** … Windows・Mac用のアプリとしても動かせます（下記）。

## 遊び方

ローカルにクローンして、`index.html` をブラウザで開くだけで起動します。

```bash
git clone https://github.com/Leon-N-45/Sumo-Champions.git
cd Sumo-Champions
# index.html をブラウザで開く
```

詳しい操作方法は [`manual.html`](manual.html) を参照してください。

## 操作のポイント

- 溜めキーを**握り続ける**ことでチャージが溜まり、ぶちかまし（前進突進）や組み合いからの投げが発動します。キーを離すとチャージは0に戻ります。
- 相手の攻撃に合わせて「いなし」を使うと、攻めを受け流して体勢を崩せます。
- タイトル画面で取消ボタンを長押しすると「ゲーム終了」、力士選択画面で長押しするとタイトルへ戻ります。
- タイトル以外の画面で3分間操作がないと、自動でタイトルへ戻ります（`js/core/config.js` の `IDLE_RETURN_SECONDS`）。

## データの更新

力士・BGMなどのデータはスプレッドシートから読み込みます。参照先は [`js/core/config.js`](js/core/config.js) の `SHEET_ID` です。

通信できない時に使う同梱データ（`js/core/data_local.js`）は、スプレッドシートを更新したら次のどちらかで作り直してください。

```bash
node tools/build_data.js
```

Windows では `tools/update_data.bat` をダブルクリックしても同じです。

`js/core/config.js` の `OFFLINE_MODE` を `true` にすると、通信せずに同梱データだけで動きます。

## アプリ版（Windows・Mac）

`desktop-app/` に Electron のアプリ設定があります。

```bash
cd desktop-app
npm install
npm run build
```

`desktop-app/dist/` に Windows 用インストーラーができます。Mac 用（.dmg）は、master に反映するたびに GitHub Actions（「Mac版を作る」）で自動的に作られ、実行結果の Artifacts から受け取れます。

## ディレクトリ構成

```
.
├── index.html            # ゲーム本体（入口）
├── manual.html           # 座学（遊び方の説明）
├── manifest.webmanifest  # ホーム画面に追加（PWA）の設定
├── css/                  # 見た目（画面ごと）
│   ├── base.css          #   全体の土台
│   ├── ui.css            #   タイトル・力士選択・カードなど
│   ├── battle.css        #   取組の画面・土俵・土俵選択
│   ├── team.css          #   団体戦の画面
│   ├── create.css        #   入門（新弟子づくり）
│   ├── dressing.css      #   身支度
│   ├── gachanko.css      #   ガチャんこ
│   ├── online.css        #   遠隔（オンライン対戦）
│   ├── touch.css         #   スマホ・タブレット
│   └── webfonts.css      #   同梱のWebフォント
├── js/                   # 動き（はたらきごとにフォルダを分ける）
│   ├── core/             #   土台：設定値・データ・音・保存
│   │   ├── config.js     #     設定値・定数・参照URL
│   │   ├── data.js       #     スプレッドシートの読み込み
│   │   ├── data_local.js #     同梱データ（tools/build_data.js で作る）
│   │   ├── settings.js   #     設定画面・保存
│   │   ├── audio.js      #     BGM・効果音・ボイス／音量
│   │   └── coin.js       #     ドスコイン（稼ぎ方・ログインボーナス）
│   ├── game/             #   取組：計算・CPU・技能・土俵
│   │   ├── player.js     #     力士の能力・状態
│   │   ├── ai.js         #     CPUの思考
│   │   ├── skills.js     #     技能（ギノウ）
│   │   ├── stages.js     #     土俵（ステージ）の仕掛け・土俵選択
│   │   ├── game.js       #     個人戦の進行・物理演算・入力
│   │   └── team_game.js  #     団体戦の進行
│   ├── ui/               #   画面：表示・操作
│   │   ├── ui.js         #     個人戦の画面・演出・カード
│   │   ├── team_ui.js    #     団体戦の画面
│   │   ├── navigation.js #     方向キー・決定ボタンでの画面操作
│   │   ├── gamepad.js    #     コントローラ入力
│   │   ├── touch.js      #     スマホの操作ボタン
│   │   └── idle.js       #     無操作でタイトルへ戻る
│   ├── room/             #   部屋：入門・身支度・読み上げ
│   │   ├── custom_rikishi.js # 入門（新弟子づくり・ギノウ継承）
│   │   ├── face_parts.js #     顔パーツ
│   │   ├── dressing.js   #     身支度（装飾・まわし・スキン）
│   │   ├── gachanko.js   #     ガチャんこ（装飾のガチャ・交換所）
│   │   └── yomi_voice.js #     新弟子の名前の読み上げ
│   ├── online/           #   遠隔（オンライン対戦）
│   │   ├── netplay.js    #     取組の同期（巻き戻し）
│   │   └── online.js     #     部屋・対戦相手・画面のやり取り
│   └── dev/              #   開発用
│       └── debug.js      #     デバッグルーム
├── assets/               # 画像・フォント・曲・音
│   ├── img/              #   画像（albums・battle・body・card・faces・ui）
│   ├── fonts/            #   フォント
│   ├── bgm/              #   曲
│   ├── se/               #   効果音・掛け声・力士の呼び上げ
│   └── voice/            #   新弟子の読み上げの声の素
├── tools/                # 開発用の道具（ゲーム本体では読み込まない）
│   ├── build_data.js     #   同梱データを作る
│   ├── update_data.bat   #   同上（Windows でダブルクリック）
│   ├── stamp_version.js  #   公開前に js・css へ版の印を付ける
│   ├── build_fonts.js    #   Webフォントを取り込む
│   ├── build_voice.js    #   読み上げの声の素を作る
│   ├── try_voice.js      #   読み上げを試す（tools/voice_samples/ に出す）
│   ├── ai_trainer.js     #   CPUの自動対戦での学習
│   └── online_test.html  #   1台で遠隔を試す（左右に2つ開く）
├── desktop-app/          # Windows・Mac用アプリ（Electron）
├── server/               # 遠隔の仲介サーバ（Cloudflare）
├── docs/                 # 資料（仕様書・スクリーンショット）
└── design/               # デザインの元ファイル（psd）
```

### 名前の付け方

- フォルダ・ファイルの名前は、英小文字と `_`（例：`team_game.js`・`update_data.bat`）
- 画像・曲・音のうち、スプレッドシートにファイル名が書いてある物（力士の顔・声、曲、アルバム、土俵の絵）は、スプレッドシートと同じ名前のままにする

## 技術スタック

- HTML / CSS / Vanilla JavaScript（フレームワーク非依存）
- Web Audio API によるサウンド制御 / Gamepad API によるコントローラ入力
- Google スプレッドシート（CSV公開）をデータソースとして利用
- Electron（アプリ版）
