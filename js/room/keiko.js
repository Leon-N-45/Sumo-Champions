/**
 * keiko.js
 * 部屋の「稽古」：スモチャンの操作を一つずつ覚えるための練習。
 *
 *   ・一覧（#keiko-screen）から稽古を選ぶと、本物の取組の画面で練習する（取組の計算は対戦と同じ）。
 *     相手はテスター君の「稽古相手」。稽古ごとに決まった動きをする（DUMMY）。
 *   ・取組の画面の下の欄（スマホでは土俵の上）に、やることと進み具合を出す（#keiko-hud）。
 *   ・やることを全部できたら「あっぱれ！」（声 assets/se/appare.mp3）。できた稽古は一覧に印が付く（localStorage）。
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
        { id: 'flow', title: '序', sub: '総論' },
        { id: 'tachiai', title: '一', sub: '立ち合い' },
        { id: 'oshi', title: '二', sub: '押し相撲' },
        { id: 'yotsu', title: '三', sub: '四つ相撲' },
        { id: 'adv', title: '四', sub: '上級' },
        { id: 'final', title: '五', sub: '総仕上げ' }
    ],

    /**
     * 稽古の一覧。文の中の {前} {後} {上} {下} {組} は、その人の操作（キー・コントローラ・スマホのボタン）の名前に置き換える。
     *   touch：スマホの時だけ使う文（無ければ text）
     *   dummy：稽古相手の動き（DUMMY の名前）
     *   goals：やること。ev＝その出来事が自分に起きた回数（need 回）／tick＝毎刻み確かめる条件
     *         keys＝土俵の左上に出す、押すボタンの絵と名前（[操作, 名前]。操作は「下＋前」のように並べられる。名前が「連打」なら絵が押すように動く）
     *   ordered：やることを上から順に（前のができるまで次は数えない）
     */
    LESSONS: [
        // ---- 序 総論 ----
        // 取組の流れ・概要（view）：押すと図（assets/img/keiko/。いくつでも）と、図を補う説明を出し、「わかった」で済
        { id: 'flow', ch: 'flow', title: '取組の流れ', view: ['flow_chart.png'],
          intro: 'スモチャンの取組は初手じゃんけんに始まり、その後は離れて戦う「押し相撲」とまわしを掴んで戦う「四つ相撲」を行き来します。<br>どの状態においても土俵の外に出るかタイリョクが0になると負けとなります。<br>ちょっと複雑ですよね。でも大丈夫。稽古をこなしてゆっくり覚えていきましょう。' },

        // 遊び方（manual.html）を別のページで開く（メニューの「座学」をここへ移した）。済の印は付けない
        { id: 'manual', ch: 'flow', title: '遊び方', link: 'manual.html', note: '※別ページが開きます' },

        // ---- 一 立ち合い ----
        { id: 'soron_tachiai', ch: 'tachiai', title: '概要', view: ['janken_triangle.png'],
          intro: '取組のはじめは「初手じゃんけん」。「手を着いて！」の後に、ぶつかり・掴み・いなしの手を1つ選びます。<br>勝った方が有利な形で取組が始まります。' },
        // shuffle：相手が出す手の順番を、稽古のたびに変える
        // guide：相手の手と、選べる三つの手（ボタンの印）を出す。答えは見せず、2回負けたら教える
        // clear：あっぱれ！の窓の文（無ければ「○○」の稽古ができました。）
        { id: 'janken', ch: 'tachiai', title: '初手じゃんけん', tachiai: true, ordered: true, shuffle: true, guide: true, dummy: 'idle',
          clear: 'じゃんけんと言いつつ、連勝を重ねる力士ってすごいですよね。',
          intro: '取組のはじめは三択の行動から一つを選択します。<br>行司の掛け声の後に、勝てる一手を考えましょう。<br><br>'
              + 'ぶつかり（{前}）は掴みの相手を突き飛ばす。<br>掴み（{組}）はいなしの相手のまわしを掴む。<br>いなし（{上}）はぶつかりに来た相手をかわす。<br><br>'
              + '互いに同じ行動を選ぶとなんだかうれしい。<br>入力せずにボケっとしていると、どの手にも負けるので注意だ。<br><br>'
              + 'この稽古ではあらかじめ相手の手を教えるので勝てる手を選びましょう！',
          text: '相手は「{pick}」を出すぞ！勝てる手を選択しよう。',
          goals: [
              { label: '「掴み」に勝つ', ev: 'tachiaiWin', pick: 'grab', how: 'buchi' },
              { label: '「ぶつかり」に勝つ', ev: 'tachiaiWin', pick: 'buchi', how: 'inashi' },
              { label: '「いなし」に勝つ', ev: 'tachiaiWin', pick: 'inashi', how: 'grab' }
          ] },

        // ---- 二 押し相撲 ----
        { id: 'soron_oshi', ch: 'oshi', title: '概要', view: ['oshi_rules.png'],
          // 操作の札は右寄せ（4つ目 'r'：その場所が札の右の端）。図は design/oshi_card.html
          figKeys: { 'oshi_rules.png': { w: 1600, h: 1390, maxW: 470, keys: [
              [560, 872, '{前}・{後}', 'r'], [560, 954, '{下}', 'r'], [560, 1036, '{下}＋{前}', 'r'], [560, 1118, '{下}＋{上}', 'r'], [560, 1200, '{組}', 'r'], [560, 1282, '{上}', 'r']
          ] } },
          intro: '離れて押し合うのが「押し相撲」です。<br>{前}で前に出て相手を押し、{後}で下がります。{下}で溜めている間は押されにくく、溜めたゲージで「ぶちかまし」が出せます。<br>{上}の「いなし」は、向かってきた相手をかわします。' },
        // parts：PARTS の稽古を順につなげた物（joinParts）。説明は、その稽古に入る時に読ませる
        { id: 'ugoki', ch: 'oshi', title: '動き', parts: ['move', 'charge', 'inashi'] },

        // ---- 三 四つ相撲 ----
        // figKeys：図の上にかぶせる操作の札（図の px：横・縦の真ん中、文）。図は design/yotsu_card.html で作る（そちらの場所と合わせる）
        { id: 'soron_yotsu', ch: 'yotsu', title: '概要', view: ['yotsu_rules.png'],
          figKeys: { 'yotsu_rules.png': { w: 1600, h: 1440, maxW: 490, keys: [
              [290, 809, '{前}'], [290, 927, '{下}'], [290, 1045, '{下}＋{前}'], [290, 1163, '{下}＋{上}'],
              [800, 881, '{組}'],
              [1310, 809, '{前}・{後}（連打）'], [1310, 927, '{下}'], [1310, 1045, '{下}＋{上}'], [1310, 1163, '{組}']
          ] } },
          intro: 'まわしを掴んで組み合うのが「四つ相撲」です。<br>相手の近くで{組}を押すと、まわしを掴んで「寄り」になります。寄っている側は相手を土俵の外へ運び、寄られている側は振りほどくか、組み手を変えて「がっぷり四つ」に持ち込みます。<br>がっぷり四つになると二人とも止まり、目押し対決で「寄り」になる方が決まります。' },
        { id: 'tsukami', ch: 'yotsu', title: '掴み', parts: ['grab', 'yori', 'escape'] },
        { id: 'gappuri_all', ch: 'yotsu', title: 'がっぷり四つ', parts: ['gappuri', 'gappuri2'] },

        // ---- 四 上級 ----
        // ノウリョク：6つの能力が何に、どれだけ効くか（値はスプシの CONFIG・js/game/player.js の getStats から）
        { id: 'nouryoku', ch: 'adv', title: 'ノウリョク', view: [],
          intro: '力士には6つのノウリョクがあり、5が普通です。5より高いほど強く、低いほど弱くなります。<br><br>'
              + '<b>チカラ</b>：張り合い・寄りで相手を動かす力と、当たった時のダメージが大きくなる。ぶちかましで相手を飛ばす距離も、1上がるごとに伸びる<br>'
              + '<b>ギジュツ</b>：1上がるごとにタメが約18%速く溜まり、いなしを受け付ける時間が長くなる。掴みも遠くまで届き、がっぷり四つの目押しのゲージもゆっくりになる<br>'
              + '<b>ハヤサ</b>：前後に動く速さと、掴みに出る速さが上がる<br>'
              + '<b>タイリョク</b>：1上がるごとにHPの上限が10増える（5で100）<br>'
              + '<b>キモチ</b>：HPの上限が3分の1まで減ると発動。チカラとハヤサが（キモチ−5）だけ上がる（5より低いと下がる）<br>'
              + '<b>ギャクテン</b>：土俵の左右の端から4分の1の所にいる時に発動（相手がどこにいても）。ギジュツが（ギャクテン−5）だけ上がる（5より低いと下がる）' },
        // シコウ：CPU が動かす時の取り口（js/game/ai.js の aiType）
        { id: 'shikou', ch: 'adv', title: 'シコウ', view: [],
          intro: '力士には「シコウ」があり、CPU が動かす時の取り口が変わります。<br><br>'
              + '<b>力押し</b>：前に出てぶつかり、ぶちかましを狙うことが多い。組んだら溜めずに押して運ぶ<br>'
              + '<b>技狙い</b>：間合いを取って動き回り、掴み・掴み投げ・いなしを狙う<br>'
              + '<b>素直</b>：どれにも偏らない、ふつうの取り口<br>'
              + '<b>変則</b>：取組ごとに、力押し・技狙い・素直のどれかに変わる<br><br>'
              + '相手のシコウを知っておくと、何を狙ってくるか読みやすくなります。' },
        // ゲキセン：お互いのタイリョクが1の取組（game.oneHitOn）。じゃんけんは無く、押し相撲（離れた所）から始める
        { id: 'gekisen', ch: 'adv', title: 'ゲキセン', real: true, oneHit: true, cpuLevel: 1,
          intro: '「ゲキセン」はお互いのHPが残り１の状態で発生する特殊な戦闘です。<br>なんと張り合いでは倒れなくなり、無防備の相手にぶつかるか、いなすか、掴んで寄り切るかでなければ倒せません。<br>いなしや掴みを失敗したときの後隙もいつもより増えるので注意が必要です。',
          clear: '「ゲキセン」は「ものいい」になるのを防ぐための裏事情だったりします。',
          text: 'HP1同士で、幕下のCPUに勝とう',
          goals: [{ label: 'ゲキセンで幕下に勝つ', ev: 'win', need: 1 }] },

        // ---- 五 総仕上げ ----
        { id: 'final', ch: 'final', title: '幕下と一番', tachiai: true, real: true, cpuLevel: 1,
          intro: '覚えた技を使って、幕下のCPUと本番の一番を取ろう。<br>ここからはタイリョクも本番と同じように減ります。',
          text: '幕下のCPUに勝とう',
          goals: [{ label: '幕下に勝つ', ev: 'win', need: 1 }] },
        // 人形で稽古：動かない相手に、技を好きなだけ試す（やることは無い。入ったら済）
        { id: 'free', ch: 'final', title: '人形で稽古', dummy: 'idle', free: true,
          intro: '動かない人形を相手に、覚えた技を好きなだけ試そう。やめる時は「やめる」を押します。<br>下の欄の能力（チカラなど）を押すと、自分も相手も 1〜15 の好きな値に変えられます。<br>「設定」では、相手をボッ立ち・CPU（番付も選べます）・2P（2P の操作キーで動かす）から選べるほか、タイリョクが減るかも選べます。',
          text: '人形を相手に、好きな技を試そう',
          goals: [] }
    ],

    /** まとめた稽古（LESSONS の parts）の中身。一覧には出ない。スプシの文は、この id のまま差し替わる */
    // cuts：説明（intro）を段ごとに分ける所。{ 段: その段で読ませる行の書き出し }。無い段は、前の段の説明に入っている物。書き出しが見つからなければ分けない
    PARTS: [
        // ---- 押し相撲「動き」 ----
        // 段（stage）：やることを段に分ける。右下には今の段のやることだけを出し、段が済んだら二人の位置を戻して次の段へ。
        //   やることに text・dummy があれば、そのやることの間だけ、右下の文・稽古相手の動きをそれに替える
        { id: 'move', ch: 'oshi', title: '基本', cuts: { 1: 'お互いが' }, dummy: 'idle', ordered: true,
          intro: '{前}{後}で前後に動くことができます。<br>前方に移動して相手にぶつかると「張り手」で相手をはじき飛ばしてダメージを与えます。<br>お互いが前方に移動してぶつかると「張り合い」になり、両者ともに弾かれてダメージを受けます。',
          text: '{前}で前に移動して、相手に「張り手」しよう',
          clear: '肌と肌のぶつかる音が相撲の魅力なんですよね。',
          goals: [
              { label: '相手が土俵を割るまで「張り手」をする', keys: [['前', '張り手']], ev: 'ringout', need: 1 },
              { label: '相手と三回「張り合い」をする', keys: [['前', '張り合い']], ev: 'clash', need: 3, stage: 1, dummy: 'walker',
                text: '相手がこっちに向かってきたぞ。こちらも前に向かって応戦だ！' }
          ] },
        // pos：その段を始める時の二人の位置 [自分, 相手]（一発で土俵の外に出る所に相手を置く）
        { id: 'charge', ch: 'oshi', title: '溜める', cuts: { 1: 'タメが75%' }, dummy: 'idle', ordered: true,
          intro: '{下}を押している間、タメゲージ（タイリョクの下の線）を溜めることができます。<br>タメゲージの縦線は50%と75%の目安となっています。<br><br>タメが50%以上あるとき、{下}を押したまま相手に体を当てると「ぶちかまし」。相手に大ダメージを与え、大きく突き飛ばします。<br><br>タメが75%以上あるとき、相手の目の前で{下}を押したまま{上}を押すと「掴み投げ」。相手を自分の反対側に投げ飛ばし、これまた大ダメージを与えます。<br><br>タメは放っておくと徐々に減っていくのでちゃんと管理しましょうね。',
          clear: '掴み投げを50%のタメで使える省エネ力士もいるらしいですよ！',
          goals: [
              { label: 'タメを100%にする', keys: [['下', '溜める']], tick: g => g.p1.charge >= 100, pos: [560, 830],
                text: '{下}を押し続けてタメを100%にしよう。その後{下}を押したまま{前}でぶつけて「ぶちかまし」だ！' },
              { label: '「ぶちかまし」を決める', keys: [['下＋前', 'ぶちかまし']], ev: 'buchi', need: 1,
                text: '{下}を押し続けてタメを100%にしよう。その後{下}を押したまま{前}でぶつけて「ぶちかまし」だ！' },
              { label: 'タメを100%にする', keys: [['下', '溜める']], tick: g => g.p1.charge >= 100, stage: 1, pos: [270, 380],
                text: '{下}を押し続けてタメを100%にしよう。相手が近いときは{下}を押しながら{上}で「掴み投げ」だ！' },
              { label: '「掴み投げ」を決める', keys: [['下＋上', '掴み投げ']], ev: 'throw', need: 1, stage: 1,
                text: '{下}を押し続けてタメを100%にしよう。相手が近いときは{下}を押しながら{上}で「掴み投げ」だ！' }
          ] },
        { id: 'inashi', ch: 'oshi', title: 'いなし', dummy: 'approach', ordered: true,
          intro: '前に出るばかりが相撲ではありません。<br>時には不意打ちの一手を決めてやりましょう。<br><br>突っ込んできた相手に{上}を合わせると「いなし」。<br>成功すると相手にダメージを与え、進行方向によろけさせることができます。<br>空振りすると自分がダメージを受けて隙を晒すので要注意ですよ。',
          clear: 'いなされて負けると悲しいです。実際の力士もそうなのかな。',
          goals: [
              { label: 'いなしを決める', keys: [['上', 'いなし']], ev: 'inashi', need: 1, pos: [300, 900],
                text: '相手が遠くから突っ込んでくるぞ！<br>ぶつかる瞬間に{上}で「いなし」を決めろ！' },
              { label: 'いなしでとどめを刺す', keys: [['上', 'いなし']], ev: 'inashiFinish', need: 1, stage: 1, pos: [112, 430],
                text: '土俵際に追い詰められた！突っ込んでくる相手を{上}でいなして、土俵の外へ送り出そう' }
          ] },

        // ---- 四つ相撲「掴み」「がっぷり四つ」 ----
        // やることに tachiai があれば、その段は初手じゃんけんから始める（相手は pick の手を出す）
        // when：数える時の条件（移動しながら掴んだか、など）
        { id: 'grab', ch: 'yotsu', title: '掴む', cuts: { 1: '②' }, dummy: 'idle', ordered: true,
          clear: 'つかみどころがないって相撲が語源っぽいけど違うみたいですね（笑）',
          intro: '四つ相撲とはまわしを取り合う戦いのことです。<br>まわしを取った側は「寄り」状態となり有利に立ち回ることができます。<br>四つ相撲を始めるためには相手を掴む必要があるので、まずは掴み方を覚えましょう！<br><br>①初手じゃんけんで掴む。<br>初手じゃんけんで{組}を選択し、無事勝利すると相手を掴んで「寄り」状態になることができます。<br><br>②押し相撲で掴む。<br>向かってきた相手に{組}を合わせると、ぶつかりを止めて「寄り」状態になります。<br>移動中に{組}を押すと動きながら掴むこともできますが、その分隙も大きいので注意しましょう。<br><br>※お互いの力士が掴みを決めると「がっぷり四つ」となりますが、それはまた後の章で！',
          goals: [
              { label: '初手じゃんけんで掴みを決める', keys: [['組', '掴み']], ev: 'tachiaiWin', how: 'grab', tachiai: true, pick: 'inashi',
                text: '相手はいなしを入力したという噂。初手から掴みを決めるチャンスだ！' },
              { label: '向かってくる相手に掴みを決める', keys: [['組', '掴む']], ev: 'grab', stage: 1, dummy: 'walker', pos: [300, 760],
                text: '相手がこっちに向かってきたぞ。まわしを掴んで受け止めろ！' },
              { label: '直立の相手に移動しながら掴みを決める', keys: [['前＋組', '掴む']], ev: 'grab', stage: 2, pos: [300, 760],
                when: g => !!g.p1.grabMove, whenMiss: '止まったまま掴んだ… 歩きながら掴もう',   // 歩きながら出した掴みか（ゲームの見分け方と同じ）
                text: '相手が余裕をかましているぞ！こっちから掴んでやれ！' }
          ] },
        // heavy：その段の相手は重くて、寄っても動かない（ぶちかましの稽古）
        { id: 'yori', ch: 'yotsu', title: '寄る', cuts: { 1: '寄り中は' }, dummy: 'idle', ordered: true,
          intro: '掴んだら相手を倒すチャンスです。<br>土俵の外まで{前}を押し続けて「寄り切り」を決めましょう。<br>寄り中はタメることができて、タメ技に繋げるアレンジもできますよ。<br>重くてなかなか押せない相手には「ぶちかまし」がおススメです。',
          clear: '四つ相撲の時に能力が下がっちゃう、笑顔の素敵な力士がいるとのこと…',
          goals: [
              { label: '相手を掴む', keys: [['組', '掴む']], ev: 'grab', need: 1, text: '{組}で掴んで、{前}で土俵の外まで運ぼう' },
              { label: '「寄り切り」を決める', keys: [['前', '寄る']], ev: 'yorikiri', need: 1, text: '{組}で掴んで、{前}で土俵の外まで運ぼう' },
              { label: '相手を掴む', keys: [['組', '掴む']], ev: 'grab', need: 1, stage: 1, heavy: true,
                text: '相手が強くて押せない時はタメてから「ぶちかまし」だ。' },
              { label: '寄り状態で「ぶちかまし」を決める', keys: [['下＋前', 'ぶちかまし']], ev: 'buchi', need: 1, stage: 1, heavy: true,
                when: (g, s) => s.t - (s.yoriAt || -999) <= 2,
                text: '相手が強くて押せない時はタメてから「ぶちかまし」だ。' }
          ] },
        // holdFirst：相手に掴まれて寄られるまで、自分は動けない
        { id: 'escape', ch: 'yotsu', title: '寄られた時', cuts: { 1: '②' }, dummy: 'grabber', holdFirst: true, ordered: true,
          clear: '連打は無理せずに！スモチャンのためだけの指じゃないですよ。',
          intro: '寄られてしまっても大丈夫。まずは落ち着きましょう。<br>ここでは寄られた時の基本的な対処を覚えましょう。<br>何なら逆転の一手に繋げることもできますよ。<br><br>①振りほどき<br>{前}{後}を連打すると相手の寄りを遅め、さらに連打すると寄りを解除することができるぞ。タイリョクが減ると振りほどくのが難しくなるから注意だ。<br><br>②タメからのタメ技<br>余裕がありそうならタメ技を使って掴みを解除してやりましょう。<br>ギリギリまで溜めて土俵際で掴み投げを決めちゃった日には特大ちゃんこをキメてやりましょう。<br><br>※50%溜めてから掴みを押すとがっぷり四つに移行することもできますが、これは次の章で詳しく話します。',
          goals: [
              { label: '振りほどく', keys: [['前・後', '連打']], ev: 'escape', need: 1, text: '寄られたら{前}{後}を連打して振りほどこう' },
              // 二段階目：ゆっくり寄ってくる相手を、溜めながら土俵際まで引き付けて掴み投げ
              { label: '75%まで溜める', keys: [['下', '溜める']], tick: g => g.p1.charge >= 75, stage: 1, dummy: 'slowGrabber', pos: [470, 730],
                text: '土俵際まで{下}でタメながら引き付けて掴み投げ（{下}＋{上}）で逆転勝ちだ！' },
              { label: '掴み投げで土俵外に投げる', keys: [['下＋上', '掴み投げ']], ev: 'throwOut', need: 1, stage: 1, dummy: 'slowGrabber',
                text: '土俵際まで{下}でタメながら引き付けて掴み投げ（{下}＋{上}）で逆転勝ちだ！' }
          ] },
        // mutualOnly：その段では、片方だけの掴みは失敗として仕切り直す
        { id: 'gappuri', ch: 'yotsu', title: 'がっぷり四つ（上）', cuts: { 1: '②', 2: '③' }, dummy: 'idle', ordered: true,
          intro: '「がっぷり四つ」は四つ相撲で両者が互いに組み合っている状況です。<br>少し難しい内容になるので、まずはがっぷり四つに移行する方法を覚えましょう。<br><br>①初手じゃんけんで掴みであいこ<br>初手じゃんけんでお互いに掴みを選択すると「がっぷり四つ」に移行します。<br><br>②押し相撲で互いに掴む<br>押し相撲中に互いに同じタイミングで{組}を当てると、「がっぷり四つ」に移行します。<br><br>③寄られている時にタメて掴む<br>寄られている時、50%たまっている状況で{組}を押すと、寄られ→がっぷり四つに移行します。',
          clear: '「がっぷり四つ」という言葉は小学生の時に某筋肉漫画で知りました。',
          goals: [
              { label: '初手じゃんけんで「がっぷり四つ」になる', keys: [['組', '掴み']], ev: 'tachiaiMutual', tachiai: true, pick: 'grab',
                text: '相手は掴みを出すらしい。こちらも掴みを選んで「がっぷり四つ」だ！' },
              { label: '押し相撲で互いに掴む', keys: [['組', '掴む']], ev: 'mutualGrab', stage: 1, dummy: 'holder', mutualOnly: true, pos: [300, 760],
                text: '相手が掴みに来るぞ。同じタイミングで{組}を合わせよう！' },
              { label: '寄られから「がっぷり四つ」に持ち込む', keys: [['下', '溜める'], ['組', 'がっぷり四つ']], ev: 'gripMutual', stage: 2, dummy: 'slowGrabber', holdFirst: true, pos: [560, 820],
                text: '寄られたら{下}で50%溜めて、{組}で「がっぷり四つ」に持ち込もう！' }
          ] },
        // startGappuri：その段は、がっぷり四つに組んだ所から始める
        // 相手は本物の CPU（幕下）が目押しをする（dummy を付けない）。負けたら知らせて仕切り直す
        { id: 'gappuri2', ch: 'yotsu', title: 'がっぷり四つ（下）', cuts: { 1: '②', 2: '③' }, cpuLevel: 1, ordered: true,
          intro: '次は「がっぷり四つ」の戦いを覚えましょう。<br>がっぷり組み合うと電脳世界に移ってミニゲームが始まります（？）<br><br>ミニゲームは「メオシ」「レンダ」「ハンノウ」の三種類からランダムに選出されますが、どれも{組}だけで遊べるのでご安心を。<br><br>①メオシ<br>3秒の間、力士の横のゲージが上下しているので、一番上（100%）を狙って{組}を押しましょう。パーセント値が高かった方の勝ちです。先に100%で止めたら、その場で大勝ちだ！ギジュツが高い力士ほどゲージがゆっくり動くので狙いやすいぞ。<br><br>②レンダ<br>{組}を連打して、先に決まった回数を押した方の勝ちです。回数はふつう10回で、チカラが高い力士ほど少なくて済むぞ！<br><br>③ハンノウ<br>「マテ」の間は押さずに待ち、「オセ」が出たら{組}を押しましょう。先に押した方の勝ちです。合図の前に押すと「お手つき」で負けになります。ハヤサが高い力士ほど、少し早く押したことになるぞ！<br><br>上記のミニゲームで勝った方が「寄り」状態になります！<br>負けたほうはタメの値が0になり、一定時間タメができなくなってしまいます。<br>さらにヒドイ負け方をするほど溜められない時間が伸びるのでご注意を。',
          clear: '連打したり、目押ししたり、電脳世界行ったり…相撲って忙しいですね！',
          goals: [
              { label: '「メオシ」に勝って「寄り」になる', keys: [['組', '止める']], ev: 'gappuriWin', need: 1, startGappuri: true, gpKind: 0, pos: [460],
                text: '{組}でゲージを止めて、一番上を目指そう！' },
              { label: '「レンダ」に勝って「寄り」になる', keys: [['組', '連打']], ev: 'gappuriWin', need: 1, stage: 1, startGappuri: true, gpKind: 1, pos: [460],
                text: '{組}を連打して、数字が0になるまで押そう！' },
              { label: '「ハンノウ」に勝って「寄り」になる', keys: [['組', '押す']], ev: 'gappuriWin', need: 1, stage: 2, startGappuri: true, gpKind: 2, pos: [460],
                text: '「オセ」が出たらすぐに{組}だ。合図の前に押すとお手つきだぞ！' }
          ] },
    ],

    /** parts の稽古の、やることを1本につなげる（スプシの文を入れた後に1回だけ）。段の番号は通しに直し、稽古ごとの設定はやることに移す */
    joinParts() {
        this.LESSONS.filter(L => L.parts).forEach(L => {
            L.ordered = true;
            L.goals = [];
            L.partList = L.parts.map(id => this.PARTS.find(P => P.id === id));
            let base = 0;
            L.partList.forEach((P, part) => {
                P.goals.forEach(G => L.goals.push({ ...G, part, sub: G.stage || 0, stage: base + (G.stage || 0), text: G.text || P.text, dummy: G.dummy || P.dummy, holdFirst: G.holdFirst || P.holdFirst }));
                base = L.goals[L.goals.length - 1].stage + 1;
            });
        });
    },
    /** 今の段で読ませる説明 { key, text }（cuts で分けた1つ） */
    introNow() {
        const P = this.partNow(), all = this.lessonText(P, 'intro') || '', G = this.lesson.goals[this.currentGoal()];
        const sub = (G && G.sub) || 0, at = [[0, 0]];
        Object.entries(P.cuts || {}).forEach(([k, head]) => { const i = all.indexOf('<br>' + head); if (i >= 0) at.push([+k, i + 4]); });
        const n = at.filter(([k]) => k <= sub).length - 1;
        return { key: P.id + at[n][0], text: all.slice(at[n][1], at[n + 1] ? at[n + 1][1] : undefined) };
    },
    /** 今やっている、まとめた中の稽古（まとめていなければ、その稽古） */
    partNow() {
        const L = this.lesson;
        if (!L.parts) return L;
        const G = L.goals[this.currentGoal()];
        return L.partList[G ? G.part : L.partList.length - 1];
    },

    /** やることの順番を混ぜる（shuffle の稽古。初手じゃんけんの相手の手） */
    shuffleGoals(L) {
        if (!L.shuffle) return;
        const g = L.goals;
        for (let i = g.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [g[i], g[j]] = [g[j], g[i]]; }
    },

    PICK_NAME: { grab: '掴み', buchi: 'ぶつかり', inashi: 'いなし' },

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
        // ゆっくり寄る（3刻みに1回。寄られた時の、溜めて掴み投げの稽古）
        slowGrabber: (x, s) => Keiko.grabberKeys(x, s, true, 3),
        // がっぷり四つで、押し続けてくる（振りほどきの稽古。押したり放したりすると、それも振りほどきの連打になるので押しっぱなし）
        gappuriPusher: (x) => x.grapple.active ? [x.fwd] : [],
        // 近づいて掴みに来る。組んだら何もしない（がっぷり四つの稽古）
        holder: (x, s) => Keiko.grabberKeys(x, s, false)
    },

    grabberKeys(x, s, push, every = 2) {
        const g = x.grapple;
        if (g.active) {
            if (push && g.master === x.me && !g.mutual) return (x.t % every === 0) ? [x.fwd] : [];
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
    /** 済か。まとめた稽古は、まとめる前の稽古が全部済んでいた人も済にする */
    isDone(id) {
        const d = this.saved().done || {}, L = this.LESSONS.find(x => x.id === id);
        return !!d[id] || !!(L && L.parts && L.parts.every(p => d[p]));
    },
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

    keyNames(left) {
        // 前・後は、今いる側で変わる（いなし・投げで入れ替わると、前が左になる）。図では自分は左（left）
        const onLeft = left ?? this.onLeft();
        if (this.isTouch()) return { 前: onLeft ? '▶' : '◀', 後: onLeft ? '◀' : '▶', 上: 'いなし', 下: '溜め', 組: '掴む' };
        const mode = (typeof settings !== 'undefined' && settings.inputModeOf) ? settings.inputModeOf('p1') : 'keyboard';
        if (mode === 'gamepad' && typeof GamepadInput !== 'undefined') {
            const pad = GamepadInput.padFor('p1');
            const R = GamepadInput.actionButtons(pad, 'p1'), N = i => GamepadInput.buttonName(pad, i);
            const bound = !!(settings.current.binds && settings.current.binds.gamepad.p1);
            return { 前: onLeft ? '十字キー右' : '十字キー左', 後: onLeft ? '十字キー左' : '十字キー右', 上: N(R.up[0]) + 'ボタン', 下: N(R.down[0]) + 'ボタン', 組: bound ? N(R.g[0]) + 'ボタン' : 'L・Rボタン', 左: N(4), 右: N(5) };
        }
        const c = settings.current.controls.p1;
        const k = code => (typeof MenuNav !== 'undefined' && MenuNav.keyLabel) ? MenuNav.keyLabel(code) : String(code || '');
        // キーボード＋マウスの人は、マウスのボタンも割り当てどおりの名前（左クリックなど）で出る
        return {
            前: k(onLeft ? c.r : c.l), 後: k(onLeft ? c.l : c.r),
            上: k(c.u), 下: k(c.d), 組: k(c.g)
        };
    },

    /** コントローラでは、寄られた時の連打（{前}{後}）を L・R の絵・名前にする（どのボタンでも数えるので、押しやすい物を見せる） */
    padMash(str) {
        if (this.isTouch() || settings.inputModeOf('p1') !== 'gamepad') return str;
        return str.replace(/\{前\}(・?)\{後\}(?=を連打|（連打）)/g, '{左}$1{右}');
    },

    /** 自分（1P）が相手より左にいるか */
    onLeft() {
        const g = (typeof game !== 'undefined') ? game : null;
        return !(g && g.p1 && g.p2 && g.p1.x > g.p2.x);
    },

    /** 文の {前} などを、操作の名前の札にする */
    fmt(str, extra = {}, left) {
        const names = this.keyNames(left);
        const p = (typeof game !== 'undefined' && game.p1) ? game.p1 : null;
        const vals = Object.assign({
            buchi: p ? p.buchiNeed() : 50,
            nage: p ? p.nageNeed() : 75
        }, extra);
        return this.padMash(String(str || ''))
            .replace(/\{(前|後|上|下|組|左|右)\}/g, (m, n) => `<span class="kk-key">${names[n]}</span>`)
            .replace(/\{(\w+)\}/g, (m, n) => (vals[n] !== undefined ? vals[n] : m));
    },

    /** 総論・概要の図。figKeys があれば、操作の行にその人の実際のキーの札をかぶせる（自分は左にいる向き） */
    figHtml(L, v) {
        const img = `<img class="kk-fig" src="${this.IMG}${v}" alt="">`;
        const F = L.figKeys && L.figKeys[v];
        if (!F) return img;
        const keys = F.keys.map(([x, y, t, al]) =>
            `<span class="kk-fig-key${al === 'r' ? ' right' : ''}" data-max="${(F.maxW / F.w * 100).toFixed(2)}" style="left:${(x / F.w * 100).toFixed(2)}%;top:${(y / F.h * 100).toFixed(2)}%">${this.fmt(t, {}, true)}</span>`).join('');
        return `<div class="kk-fig-wrap" style="--fig-ratio:${F.w / F.h}">${img.replace('kk-fig', 'kk-fig in-wrap')}${keys}</div>`;
    },

    /** 図にかぶせた札が列の幅からはみ出す時は、縮めて収める */
    fitFigKeys() {
        requestAnimationFrame(() => document.querySelectorAll('#keiko-pop .kk-fig-wrap').forEach(wrap => {
            const W = wrap.clientWidth;
            wrap.querySelectorAll('.kk-fig-key').forEach(el => {
                el.style.setProperty('--fit', 1);
                const max = W * parseFloat(el.dataset.max) / 100;
                if (el.offsetWidth > max) el.style.setProperty('--fit', (max / el.offsetWidth).toFixed(3));
            });
        }));
    },

    lessonText(L, field) {
        if (this.isTouch() && L[field + 'Touch']) return L[field + 'Touch'];
        if (this.isTouch() && field === 'intro' && L.touch) return L.touch;
        return L[field];
    },

    // ---------------------------------------------------------------
    // 一覧の画面
    // ---------------------------------------------------------------
    /**
     * スプシの KEIKO シートの文で、LESSONS・CHAPTERS の文を差し替える（tools/build_data.js が js/core/data_local.js に写す）。
     *   欄：稽古ID・項目・文（ほかの欄は見るだけ）。章は 稽古ID を「章:flow」のようにする。
     *   項目：title・intro・text・clear（・touch）／やることは goal1.label・goal1.text・goal1.whenMiss（1 から数える）／章は title・sub
     *   文の中の改行は <br> にする。空の文は差し替えない（ゲームの中の文のまま）。表のひな形は node tools/export_keiko.js で作る
     */
    applySheet() {
        if (this._sheetDone) return;
        this._sheetDone = true;
        this.readSheet();
        this.joinParts();
    },
    readSheet() {
        const text = (typeof LOCAL_CSV !== 'undefined' && LOCAL_CSV.KEIKO) ? LOCAL_CSV.KEIKO : null;
        if (!text || typeof parseCSV !== 'function') return;
        const br = v => v.replace(/\r?\n/g, '<br>');
        parseCSV(text).forEach(r => {
            const id = (r['稽古ID'] || '').trim(), key = (r['項目'] || '').trim(), v = r['文'] || '';
            if (!id || !key || !v) return;
            if (id.startsWith('章:')) {
                const ch = this.CHAPTERS.find(c => c.id === id.slice(2));
                if (ch && (key === 'title' || key === 'sub')) ch[key] = v;
                return;
            }
            const l = [...this.LESSONS, ...this.PARTS].find(x => x.id === id);
            if (!l) return;
            const m = key.match(/^goal(\d+)\.(label|text|whenMiss)$/);
            if (m) {
                const g = (l.goals || [])[+m[1] - 1];
                if (g) g[m[2]] = m[2] === 'label' ? v : br(v);
            } else if (['title', 'intro', 'text', 'clear', 'touch'].includes(key)) {
                l[key] = key === 'title' ? v : br(v);
            }
        });
    },

    open() {
        this.applySheet();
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
                <div class="kk-list"></div>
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
            <div class="kk-hud-head"><span class="kk-hud-ch"></span><span class="kk-hud-title"></span>
                <div class="kk-hud-btns">
                    <button class="btn kk-hud-btn kk-hud-howto">説明</button>
                    <button class="btn kk-hud-btn kk-hud-set">設定</button>
                    <button class="btn kk-hud-btn kk-hud-retry">仕切り直す</button>
                    <button class="btn kk-hud-btn kk-hud-quit">やめる</button>
                </div>
            </div>
            <div class="kk-hud-text"></div>
            <div class="kk-hud-goals"></div>
            <div class="kk-hud-msg"></div>`;
        hud.querySelector('.kk-hud-howto').onclick = () => this.showIntro();
        hud.querySelector('.kk-hud-set').onclick = () => { if (!this.popOpen()) this.openFreeSettings(); };
        hud.querySelector('.kk-hud-retry').onclick = () => { if (!this.popOpen()) this.restart(); };
        hud.querySelector('.kk-hud-quit').onclick = () => this.quit();
        this.hud = hud;
    },

    paintList() {
        const list = document.querySelector('#keiko-screen .kk-list');
        if (!list) return;
        let html = '';
        this.CHAPTERS.forEach(ch => {
            const items = this.LESSONS.filter(L => L.ch === ch.id);
            html += `<div class="kk-ch kk-ch-${ch.id}"><div class="kk-ch-head"><span class="kk-ch-num">${ch.title}</span>${ch.sub}</div>`;
            items.forEach(L => {
                const i = this.LESSONS.indexOf(L);
                html += `<button class="kk-item${this.isDone(L.id) ? ' done' : ''}${L.link ? ' kk-link' : ''}" data-i="${i}">`
                    + `<span class="kk-item-name">${L.title.replace('（', '<br>（')}${L.note ? `<small class="kk-item-note">${L.note}</small>` : ''}</span>`
                    + `<span class="kk-item-seal">${this.isDone(L.id) ? '済' : ''}</span></button>`;
            });
            html += '</div>';
        });
        list.innerHTML = html;
        list.querySelectorAll('.kk-item').forEach(b => { b.onclick = () => this.enter(+b.dataset.i); });

    },

    // ---------------------------------------------------------------
    // 窓（説明・図・できた！）
    // ---------------------------------------------------------------
    popOpen() { const p = document.getElementById('keiko-pop'); return !!(p && p.classList.contains('active')) || !!this.saying; },

    openPop(html, buttons, wide = false) {
        const pop = document.getElementById('keiko-pop');
        const box = pop.querySelector('.kk-pop-box');
        box.classList.toggle('wide', !!wide);
        box.innerHTML = html + '<div class="kk-pop-btns">' + buttons.map((b, i) => `<button class="btn kk-pop-btn${b.main ? ' main' : ''}${b.side ? ' side side-' + b.side : ''}" data-i="${i}">${b.label}</button>`).join('') + '</div>';
        box.querySelectorAll('.kk-pop-btn').forEach(el => { el.onclick = () => buttons[+el.dataset.i].run(); });
        pop.classList.add('active');
    },

    closePop() { document.getElementById('keiko-pop')?.classList.remove('active'); },

    // ---------------------------------------------------------------
    // 稽古を始める
    // ---------------------------------------------------------------
    enter(i) {
        const L = this.LESSONS[i];
        if (!L) return;
        if (L.link) { window.open(L.link, '_blank'); return; }   // 遊び方：別のページ
        // 総論：図と、図を補う説明を見るだけ。「わかった」で済
        if (L.view && !L.view.length) {
            // ノウリョク・シコウ：文だけなので、暗転の中で読ませる
            if (this.saying) return;
            this.darken().then(ok => ok && this.say(this.introPages(this.lessonText(L, 'intro')))).then(() => { this.markDone(L.id); this.paintList(); });
            return;
        }
        if (L.view) {
            const ch = this.CHAPTERS.find(c => c.id === L.ch);
            this.openPop(`<div class="kk-pop-ch">${ch ? ch.title + '　' + ch.sub : ''}</div><div class="kk-pop-title">${L.title}</div>${[].concat(L.view).map(v => this.figHtml(L, v)).join('')}<div class="kk-pop-text">${this.fmt(this.lessonText(L, 'intro'))}</div>`,
                [{ label: 'わかった', main: true, run: () => { this.closePop(); this.markDone(L.id); this.paintList(); } }], true);
            this.fitFigKeys();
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
        this.shuffleGoals(L);
        this.counts = L.goals.map(() => 0);
        this.stageNow = 0; this.stagePending = false;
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
        this.introRead = new Set();
        if (L.free) this.markDone(L.id);   // 人形で稽古：やることは無いので、入ったら済
        g.startGame();
    },

    // ---------------------------------------------------------------
    // 人形で稽古：下の欄の能力（チカラ〜ギャクテン）を押すと、1〜15 から選んで自分の能力を変えられる
    //   選んだ値は覚えておき、仕切り直しても同じ（freeStats。稽古をやめると元に戻る）
    // ---------------------------------------------------------------
    STAT_MIN: 1, STAT_MAX: 15,

    /** 選んだ能力を入れる（freeStats.p1 / .p2。タイリョクは上限も入れ直す） */
    applyFreeStats(g) {
        const all = this.freeStats || {};
        ['p1', 'p2'].forEach(id => {
            const f = all[id] || {};
            const p = g[id];
            Object.keys(f).forEach(k => { p.baseStats[k] = f[k]; });
            if ('stamina' in f) {
                const baseS = (p.baseStats.stamina || 5) + (p.sk_stamina || 0);
                p.maxStamina = p.initialMaxStamina = p.stamina = CONFIG.STAMINA.INIT + (baseS - 5) * CONFIG.STATUS.HP_PER_STAMINA;
            }
        });
    },

    /** 体力が本番どおり減るか（総仕上げ・ゲキセン、人形で稽古で「減る」を選んだ時） */
    realHp() {
        const L = this.lesson;
        return !!(L && (L.real || (L.free && this.freeHp)));
    },

    LEVELS: [[1, '幕下'], [2, '十両'], [3, '前頭'], [4, '小結'], [5, '関脇'], [6, '大関'], [7, '横綱']],

    /**
     * 人形で稽古の設定の窓：相手（ボッ立ち／CPU／2P）・CPU の番付・タイリョクが減るか。
     * 「決定」で仕切り直す（CPU・2P の時は、じゃんけんから）
     *   freeMode：'idle'＝ボッ立ち／'cpu'＝CPU／'2p'＝2P の操作キーで人が動かす
     */
    openFreeSettings() {
        const st = { mode: this.freeMode || 'idle', level: this.freeLevel || 1, hp: !!this.freeHp };
        const seg = (name, opts, now) => `<div class="kk-set-seg" data-name="${name}">` + opts.map(([v, l]) =>
            `<button class="kk-set-opt${String(v) === String(now) ? ' on' : ''}" data-v="${v}">${l}</button>`).join('') + '</div>';
        const html = `<div class="kk-pop-title">設定</div>
            <div class="kk-set">
                <div class="kk-set-row"><span class="kk-set-lab">相手</span>${seg('mode', [['idle', 'ボッ立ち'], ['cpu', 'CPU'], ['2p', '2P']], st.mode)}</div>
                <div class="kk-set-row kk-set-level"><span class="kk-set-lab">CPUの番付</span>${seg('level', this.LEVELS, st.level)}</div>
                <div class="kk-set-row"><span class="kk-set-lab">タイリョク</span>${seg('hp', [['0', '減らない'], ['1', '減る']], st.hp ? '1' : '0')}</div>
            </div>`;
        this.openPop(html, [{ label: '決定', main: true, run: () => {
            this.freeMode = st.mode; this.freeLevel = st.level; this.freeHp = st.hp;
            game.p2.cpuLevel = st.level;
            this.closePop();
            this.restart();
        } }]);
        const box = document.querySelector('#keiko-pop .kk-set');
        const paint = () => { box.querySelector('.kk-set-level').classList.toggle('off', st.mode !== 'cpu'); };
        box.querySelectorAll('.kk-set-seg').forEach(segEl => segEl.addEventListener('click', e => {
            const b = e.target.closest('.kk-set-opt');
            if (!b) return;
            const name = segEl.dataset.name;
            if (name === 'level' && st.mode !== 'cpu') return;
            segEl.querySelectorAll('.kk-set-opt').forEach(x => x.classList.toggle('on', x === b));
            if (name === 'mode') st.mode = b.dataset.v;
            if (name === 'level') st.level = +b.dataset.v;
            if (name === 'hp') st.hp = b.dataset.v === '1';
            paint();
        }));
        paint();
    },

    bindStatPick() {
        if (this._statPick) return;
        this._statPick = [];
        ['p1', 'p2'].forEach(who => {
            const roll = document.getElementById(who + '-stat-roll');
            if (!roll) return;
            const fn = (e) => {
                const cell = e.target.closest('.sr-stat');
                if (!cell || !this.active || !this.lesson || !this.lesson.free) return;
                e.stopPropagation();   // 欄を押した時の「コマンド｜パラメータ」の切り替えはしない
                this.openStatPick(cell, who);
            };
            roll.addEventListener('click', fn, true);
            roll.classList.add('kk-stat-pickable');
            this._statPick.push([roll, fn]);
        });
        // 相手の欄は、いつも能力（パラメータ）を見せる。顔・操作の札は出さず、能力をやることの欄の下の真ん中に（css/keiko.css）
        document.getElementById('p2-controls')?.closest('.control-box')?.classList.add('view-stats', 'kk-free-box');
    },

    unbindStatPick() {
        (this._statPick || []).forEach(([roll, fn]) => { roll.removeEventListener('click', fn, true); roll.classList.remove('kk-stat-pickable'); });
        this._statPick = null;
        this.freeStats = null;
        this.freeMode = 'idle'; this.freeLevel = 1; this.freeHp = false;
        document.getElementById('kk-stat-pick')?.remove();
        document.querySelector('.control-box.kk-free-box')?.classList.remove('kk-free-box');
        if (game.ui && game.ui.applyControlsView) game.ui.applyControlsView();
    },

    /** 能力の上に 1〜15 の札を出す。押すとその値に（who：p1 自分 / p2 相手） */
    openStatPick(cell, who = 'p1') {
        document.getElementById('kk-stat-pick')?.remove();
        const k = cell.dataset.k;
        const now = game[who].baseStats[k] || 5;
        const label = (cell.querySelector('.sr-label') || cell.querySelector('i'))?.textContent || '';
        const box = document.createElement('div');
        box.id = 'kk-stat-pick';
        let nums = '';
        for (let v = this.STAT_MIN; v <= this.STAT_MAX; v++) nums += `<button class="kk-sp-n${v === now ? ' now' : ''}" data-v="${v}">${v}</button>`;
        box.innerHTML = `<div class="kk-sp-head">${who === 'p2' ? '相手の' : ''}${label}</div><div class="kk-sp-nums">${nums}</div>`;
        document.body.appendChild(box);
        const r = cell.getBoundingClientRect();
        const bw = box.offsetWidth, bh = box.offsetHeight;
        box.style.left = Math.max(8, Math.min(innerWidth - bw - 8, r.left + r.width / 2 - bw / 2)) + 'px';
        box.style.top = Math.max(8, r.top - bh - 8) + 'px';
        box.addEventListener('click', e => {
            e.stopPropagation();
            const b = e.target.closest('.kk-sp-n');
            if (!b) return;
            const all = this.freeStats || {};
            all[who] = Object.assign({}, all[who], { [k]: +b.dataset.v });
            this.freeStats = all;
            this.applyFreeStats(game);
            box.remove();
        });
        // 外を押したら閉じる
        setTimeout(() => document.addEventListener('click', function close(ev) {
            if (!box.contains(ev.target)) { box.remove(); }
            document.removeEventListener('click', close, true);
        }, true), 0);
    },

    /** 稽古の設定（game.startGame から） */
    cpuLevel() { return (this.lesson && this.lesson.free && this.freeLevel) || (this.lesson && this.lesson.cpuLevel) || 1; },

    /** startMatch の始めの片付けが済んだ所（game.startMatch から）。仕切りを飛ばして、すぐ取組か立ち合いへ */
    onMatchReady(g) {
        const L = this.lesson;
        if (!L) return;
        this.endPending = false;
        this.tachiaiSeen = false;
        this.tachiaiAfter = 0;
        this.st.prevX = null;
        // 相手が動き出すまでの間。段が変わった時は、位置を見てから動けるように長めに
        this.st.wait = this.quietStart ? 120 : 30;
        if (!this.bgmOn && typeof SoundFX !== 'undefined' && SoundFX.playRandomBGM) { SoundFX.playRandomBGM(); this.bgmOn = true; }
        g.ui.els.dayOverlay.textContent = '';   // 稽古に「初日」は要らない（幕が開く間に見えて、暗転の文と重なるため）
        g.ui.els.dayOverlay.classList.remove('visible', 'instant');
        g.ui.els.call.style.display = 'block';
        g.ui.revealStatRoll();   // 下の欄の能力を出す（ふだんは「手を着いて」の時）
        if (L.free) { this.applyFreeStats(g); this.bindStatPick(); }
        // 人形で稽古で「2P」の時は、相手を 2P の操作キーで人が動かす（それ以外は稽古相手の動き・CPU）
        g.p2.isCPU = !(L.free && this.freeMode === '2p');
        if (this.tachiaiNow()) {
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
            if (g.callHideTimer) clearTimeout(g.callHideTimer);
            if (this.quietStart) {
                // 段が変わった時：「のこった！」は出さずに、そのまま続ける
                g.ui.els.call.style.display = 'none';
            } else {
                g.ui.setGyojiImage('nokotta');
                g.ui.els.call.textContent = 'のこった！';
                g.callHideTimer = setTimeout(() => { g.ui.els.call.style.display = 'none'; }, 800);
            }
        }
        this.quietStart = false;
        // 段の始めの位置（pos）
        const cur = this.currentGoal();
        const P = L.goals.find((G, i) => G.pos && this.stageOf(i) === this.stageOf(cur >= 0 ? cur : 0));
        if (P) { g.p1.x = P.pos[0]; g.p2.x = P.pos[1] !== undefined ? P.pos[1] : P.pos[0] + contactDist(g.p1, g.p2); }
        const SG = L.goals.find((G, i) => G.startGappuri && this.stageOf(i) === this.stageOf(cur >= 0 ? cur : 0));
        if (SG && !L.tachiai) { g.p2.x = g.p1.x + contactDist(g.p1, g.p2); g.startGrapple(g.p1, g.p2, true); }
        g.updatePoses();
        g.ui.draw(g.p1, g.p2);
        this.showHud();
        this.guideReady(g);
    },

    /** 稽古の説明：暗転の中で読ませる（取組は止めておく） */
    async showIntro() {
        // 仕切り直し・段の切り替えを待っている間は出さない（暗転の裏で取組が動き出すため）
        if (!this.lesson || this.popOpen() || this.cleared || this.stagePending || this.endPending) return;
        if (await this.darken()) await this.say(this.introPages());
    },

    // ---------------------------------------------------------------
    // 暗転の中で説明を読ませる
    // ---------------------------------------------------------------
    SAY_FADE_MS: 300,      // 暗くなる・明るくなる速さ（css の #keiko-say と同じ）
    SAY_HOLD_MS: 1300,     // 文が出ている長さ
    saying: null,          // 暗転している間（{ skip：押した時に呼ぶ物 }）
    sayHeld: new Set(),    // 暗転している間に押して、まだ放していないキー

    sayEl() {
        let el = document.getElementById('keiko-say');
        if (el) return el;
        el = document.createElement('div');
        el.id = 'keiko-say';
        el.innerHTML = '<div class="kk-say-line"></div>';
        document.body.appendChild(el);
        el.addEventListener('pointerdown', () => this.saySkip());
        // 押していたキーは、放すまで取組の操作にしない（文を飛ばしたキーで、そのまま手が決まらないように）
        window.addEventListener('keydown', e => {
            if (!this.saying) return;
            if (!this.sayHeld.has(e.code)) { this.sayHeld.add(e.code); this.saySkip(); }
        }, true);
        window.addEventListener('keyup', e => this.sayHeld.delete(e.code), true);
        window.addEventListener('blur', () => this.sayHeld.clear());
        return el;
    },
    saySkip() { const s = this.saying; if (s && s.skip) s.skip(); },

    /** 1P のコントローラのボタンが、どれか押されているか */
    padDown() {
        if (typeof GamepadInput === 'undefined' || settings.inputModeOf('p1') !== 'gamepad') return false;
        const pad = GamepadInput.padFor('p1');
        return !!pad && pad.buttons.some((b, i) => GamepadInput._btn(pad, i));
    },

    /** 暗転の間と、その間に押した物を放すまでは、操作を受け付けない */
    sayLocked() {
        if (this.saying) return true;
        if (!this.sayWaitRelease) return false;
        if (this.sayHeld.size || this.padDown()) return true;
        this.sayWaitRelease = false;
        if (game.tapped) game.tapped.clear();
        return false;
    },

    /** 画面を暗くする（取組は止める） */
    async darken() {
        const el = this.sayEl(), me = this.saying = this.saying || {};
        game.state.paused = true;
        this.quietSounds();
        el.querySelector('.kk-say-line').classList.remove('show');
        el.classList.add('active'); void el.offsetWidth; el.classList.add('dark');
        await new Promise(r => setTimeout(r, this.SAY_FADE_MS));
        return this.saying === me;
    },

    /** 文の中の {前} などを、ボタンの絵（markHtml）にする */
    fmtPic(str, extra) { return this.fmt(this.padMash(String(str || '')).replace(/\{(前|後|上|下|組|左|右)\}/g, (m, n) => this.markHtml(n)), extra); },

    PAGE_LINES: 4, LINE_CHARS: 32,   // 1枚に出す行の数・1行に入る字の数の目安

    /** 説明（intro）を、空の行の所で分けて、暗転の中で1枚ずつ読ませる。長い物は、1枚に入る所でさらに分ける */
    introPages(text = this.introNow().text) {
        const len = x => { const d = document.createElement('div'); d.innerHTML = x; return d.textContent.length; };
        const pages = [];
        this.fmtPic(text).split(/(?:<br>\s*){2,}/).filter(p => p.trim()).forEach(p => {
            let page = [], n = 0;
            p.split(/<br>\s*/).filter(x => x.trim()).forEach(x => {
                const k = Math.ceil(len(x) / this.LINE_CHARS);
                if (page.length && n + k > this.PAGE_LINES) { pages.push(page.join('<br>')); page = []; n = 0; }
                page.push(x); n += k;
            });
            if (page.length) pages.push(page.join('<br>'));
        });
        return pages;
    },

    /** 暗い中で、文を1枚ずつ出して、明るく戻す。1枚の中は1行ずつ浮かび上がる。押すと、残りの行が出る → 次の1枚へ */
    async say(pages) {
        const me = this.saying, el = this.sayEl(), line = el.querySelector('.kk-say-line'), here = () => this.saying === me;
        const readMs = e => e.textContent.length * 85;   // 読む時間：1字ごとに少しずつ長く
        const wait = ms => new Promise(r => setTimeout(r, ms));
        while (here() && Curtain.moving()) await wait(50);   // 幕が開ききるまで待つ
        for (const page of pages) {
            if (!here()) return;
            const rows = page.split(/<br>\s*/);
            line.innerHTML = rows.map(x => `<div class="kk-say-row">${x}</div>`).join('');
            const long = line.textContent.length > 16;
            line.classList.toggle('long', long);
            line.classList.add('show');
            const els = [...line.children];
            for (let i = 0; i < els.length && here(); i++) {
                void els[i].offsetWidth;
                els[i].classList.add('show');
                const pressed = await this.sayWait(this.SAY_FADE_MS + (long ? this.SAY_HOLD_MS * 0.6 + readMs(els[i]) : this.SAY_HOLD_MS));
                // 押したら、残りの行をまとめて出す
                if (pressed && i < els.length - 1) {
                    els.forEach(e => e.classList.add('show'));
                    await this.sayWait(this.SAY_FADE_MS + els.slice(i).reduce((n, e) => n + readMs(e), 0));
                    break;
                }
            }
            if (!here()) return;
            line.classList.remove('show');
            await wait(this.SAY_FADE_MS);
        }
        if (!here()) return;
        el.classList.remove('dark');
        await wait(this.SAY_FADE_MS);
        if (!here()) return;
        el.classList.remove('active');
        this.saying = null;
        this.sayWaitRelease = true;
        game.state.paused = false;
    },

    /** ms だけ待つ。その間に押したら true（キー・画面・コントローラのどのボタンでも） */
    sayWait(ms) {
        const me = this.saying;
        return new Promise(r => {
            let pad = this.padDown();
            const done = pressed => { clearTimeout(t); clearTimeout(arm); clearInterval(iv); if (me) me.skip = null; r(!!pressed); };
            const t = setTimeout(done, ms);
            const iv = setInterval(() => { const d = this.padDown(); if (d && !pad) done(true); pad = d; if (this.saying !== me) done(); }, 30);
            // 続けて押した分で一気に進まないように、少し待ってから受け付ける
            const arm = setTimeout(() => { if (me && this.saying === me) me.skip = () => done(true); }, 150);
        });
    },

    stopSay() {
        const s = this.saying;
        this.saying = null;
        if (s && s.skip) s.skip();
        document.getElementById('keiko-say')?.classList.remove('active', 'dark');
        this.hideCue();
    },

    /** 仕切り直した：土俵の上の印を出す。始めた時だけ、先に暗転の中で説明を読ませる */
    guideReady(g) {
        const L = this.lesson, i = this.currentGoal(), G = L.goals[i];
        this.hideCue();
        if (L.guide && G) {
            if (i !== this.missFor) { this.missFor = i; this.misses = 0; }
            this.showMarks(g, G);
        } else this.paintKeys();
        if (!this.introPending) return;
        this.introPending = false;
        this.introRead.add(this.introNow().key);
        this.showIntro();
    },

    // ---- 土俵の上の印（相手の頭の上に出す手・自分の横に選べる三つの手・勝ち！など） ----
    misses: 0,             // 今のやることで負けた・あいこの回数
    missFor: -1,           // misses を数えている、やることの番号
    HANDS: [['buchi', '前'], ['grab', '組'], ['inashi', '上']],
    cueEl() {
        let el = document.getElementById('kk-cue');
        if (!el) {
            el = document.createElement('div');
            el.id = 'kk-cue';
            el.innerHTML = '<div class="kk-cue-foe"></div><div class="kk-cue-hands"></div><div class="kk-cue-tri"></div>';
            document.getElementById('stage').appendChild(el);
            // 結果の字は、カメラが寄っても切れないように、寄らない外側の枠に置く
            const r = document.createElement('div');
            r.id = 'kk-res';
            document.getElementById('stage-container').appendChild(r);
        }
        return el;
    },
    showMarks(g, G) {
        const el = this.cueEl(), box = el.querySelector('.kk-cue-hands');
        this.putFoe(el, g.p2, G);
        el.classList.remove('keys');
        box._html = '';
        box.innerHTML = this.HANDS.map(([id, n]) =>
            `<div class="kk-hand${this.misses >= 2 && id === G.how ? ' hint' : ''}" data-hand="${id}">${this.markHtml(n)}<span>${this.PICK_NAME[id]}</span></div>`).join('');
        el.classList.add('marks', 'foe');
    },
    hideMarks() { document.getElementById('kk-cue')?.classList.remove('marks', 'foe'); },
    /** 今のやることで押すボタン（goals の keys）を、土俵の左上に出す。じゃんけんで相手の手が決まっている時は、それも */
    paintKeys() {
        const L = this.lesson, G = L && L.goals[this.currentGoal()];
        if (!L || L.guide) return;
        const on = !!(G && G.keys && !this.stagePending && !this.cleared);
        if (!on && !document.getElementById('kk-cue')) return;
        const el = this.cueEl(), g = game, foeOn = !!(on && G.pick && g.state.tachiai);
        el.classList.toggle('keys', on);
        el.classList.toggle('foe', foeOn);
        if (!on) return;
        if (foeOn) this.putFoe(el, g.p2, G);
        const html = G.keys.map(([ops, name]) => `<div class="kk-hand${name === '連打' ? ' hint' : ''}">`
            + `<span class="kk-combo">${(name === '連打' ? this.padMash(ops.replace(/^前・後$/, '{前}・{後}（連打）')).replace(/[{}]|（連打）/g, '') : ops).replace(/[前後上下組左右]/g, n => this.markHtml(n)).replace(/＋/g, '<i>＋</i>').replace(/・/g, '')}</span><span>${name}</span></div>`).join('');
        const box = el.querySelector('.kk-cue-hands');
        if (box._html !== html) { box._html = html; box.innerHTML = html; }
    },
    putFoe(el, p, G) {
        const foe = el.querySelector('.kk-cue-foe');
        foe.textContent = this.PICK_NAME[G.pick];
        foe.style.left = p.x + (p.el.offsetWidth || 0) / 2 + 'px';
    },
    /** 選んだ手を大きく、ほかを薄く */
    paintHand(pick) { document.querySelectorAll('#kk-cue .kk-hand').forEach(h => { h.classList.toggle('on', h.dataset.hand === pick); h.classList.toggle('off', h.dataset.hand !== pick); }); },
    /** 結果：win 勝ち！・lose 負け…・draw あいこ・ok できた！ */
    showResult(kind) {
        this.hideMarks();
        const el = this.cueEl(), r = document.getElementById('kk-res');
        r.textContent = { win: '勝ち！', lose: '負け…', draw: 'あいこ', ok: 'できた！' }[kind];
        r.className = 'kk-cue-res show ' + kind;
        el.classList.add('res');
        if (kind === 'lose' || kind === 'draw') this.misses++;
    },
    hideCue() { document.getElementById('kk-cue')?.classList.remove('marks', 'foe', 'keys', 'res'); document.getElementById('kk-res')?.classList.remove('show'); },

    /** 押すボタンの絵（前・後・上・下・組）。形と色は遊び方の紙（design/asobikata）に合わせる。キーボードはキー、マウスは押す側を塗ったマウス、スマホは画面の丸いボタン */
    markHtml(n) {
        const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
        const cap = (s, cls = '') => `<span class="kk-mark${cls}">${esc(s)}</span>`;
        if (!this.isTouch() && settings.inputModeOf('p1') === 'gamepad' && typeof GamepadInput !== 'undefined') {
            if (n === '前' || n === '後') return cap((n === '前') === this.onLeft() ? '→' : '←');
            const pad = GamepadInput.padFor('p1'), R = GamepadInput.actionButtons(pad, 'p1');
            if (n === '左' || n === '右') return cap(GamepadInput.buttonName(pad, n === '左' ? 4 : 5));   // 肩の L・R
            // 標準の掴むは肩のボタンのどれでも：R を見せる
            const i = n === '上' ? R.up[0] : n === '下' ? R.down[0] : R.g.length > 1 ? 5 : R.g[0];
            const name = GamepadInput.buttonName(pad, i);
            if (i > 3) return cap(name);
            const col = GamepadInput.isNintendo(pad) ? { A: 'r', B: 'y', X: 'b', Y: 'g' }[name] : { A: 'g', B: 'r', X: 'b', Y: 'y', '×': 'b', '○': 'r', '□': 'p', '△': 'g' }[name];
            return cap(name, ' round ' + (col || 'n'));
        }
        const name = this.keyNames()[n];
        if (this.isTouch()) return cap(name, ' tap');
        // マウス：押す側を塗る（左・右・真ん中）
        const side = /^(左|右)クリック|^ホイール押し/.exec(name);
        if (side) {
            const part = { 左: 'M20 3 A17 17 0 0 0 3 20 V24 H20 Z', 右: 'M20 3 A17 17 0 0 1 37 20 V24 H20 Z' }[side[1]] || 'M16 9 H24 V21 H16 Z';
            return `<span class="kk-mark mouse"><svg viewBox="0 0 40 56"><rect x="3" y="3" width="34" height="50" rx="17" fill="#fff"/><path d="${part}" fill="#d8312c"/><path d="M3 24 H37 M20 3 V24" fill="none" stroke="#222" stroke-width="2.5"/><rect x="3" y="3" width="34" height="50" rx="17" fill="none" stroke="#222" stroke-width="3.5"/></svg></span>`;
        }
        return cap(name);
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
        this.stopSay();
        this.unhook(g);
        this.closePop();
        if (typeof SoundFX !== 'undefined') { SoundFX.stopBGM(); if (SoundFX.stopVoices) SoundFX.stopVoices(); }
        this.bgmOn = false;
        this.quietSounds();
        this.endFinisher(g);
        g.state.active = false;
        g.state.tachiai = false;
        g.state.processingEnd = false;
        g.state.aborted = true;
        g.state.paused = false;
        document.getElementById('pause-menu')?.classList.remove('active');
        if (g.callHideTimer) clearTimeout(g.callHideTimer);
        if (g.ui) g.ui.resetCameraZoom(true);
        Curtain.run(() => {
            // 人形で稽古の下の欄の形は、幕が閉じて見えなくなってから戻す（見えている間に欄が動かないように）
            this.unbindStatPick();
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
        hud.classList.toggle('kk-hud-free', !!this.lesson.free);
        hud.classList.toggle('kk-hud-guide', !!this.lesson.guide);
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
        // 全部済んだ後は、最後のやることの文のまま（一段目の文に戻さない）
        //   段が済んで次の段へ移るまでの2秒は、済んだ段の文とチェックを見せる
        let shownI = cur >= 0 ? cur : L.goals.length - 1;
        if (this.stagePending) shownI = L.goals.reduce((k, G, i) => this.stageOf(i) === this.prevStage ? i : k, shownI);
        const shown = L.goals[shownI];
        hud.querySelector('.kk-hud-text').innerHTML = this.fmtPic((shown && shown.text) || this.lessonText(L, 'text'), extra);
        this.paintKeys();
        const stage = this.stageOf(shownI);
        hud.querySelector('.kk-hud-goals').innerHTML = L.goals.map((G, i) => {
            if (this.stageOf(i) !== stage) return '';
            const need = G.need || 1, ok = this.counts[i] >= need;
            const now = !ok && (!L.ordered || i === cur);
            return `<div class="kk-goal${ok ? ' ok' : ''}${now ? ' now' : ''}"><span class="kk-check">${ok ? '✓' : ''}</span>${G.label}</div>`;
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
        if (!this.active || this.cleared || !this.lesson || this.stagePending) return;
        const L = this.lesson;
        const me = game.p1;
        let hit = false;
        // 順番どおりの稽古は、今のやることだけを見る（先に数えてから見ると、一つの掴みで次のやることまで見てしまい、条件に合わないと失敗にされる）
        const cur = this.currentGoal();
        L.goals.forEach((G, i) => {
            if (G.ev !== name) return;
            if (L.ordered && i !== cur) return;
            if (this.counts[i] >= (G.need || 1)) return;
            if (d.p && d.p !== me) return;
            if (G.how && d.how !== G.how) return;
            if (G.when && !G.when(game, this.st)) {
                // 条件に合わない：知らせて、少し見せてから仕切り直す（組んだまま動けなくならないように）
                if (G.whenMiss) this.missRestart(G.whenMiss);
                return;
            }
            this.counts[i]++;
            hit = true;
        });
        if (hit) { SoundFX.playTone && SoundFX.playTone('parry'); if (L.guide) this.showResult('win'); this.afterCount(); }
    },

    /** 失敗：知らせて、少し見せてから仕切り直す（組んだまま動けなくならないように） */
    missRestart(msg) {
        if (this.endPending || this.cleared || this.stagePending) return;
        this.flash(msg);
        this.endPending = true;
        const L0 = this.lesson;
        setTimeout(() => { if (this.active && this.lesson === L0 && !this.cleared && !this.stagePending) this.restart(); }, 1200);
    },

    /** 今、初手じゃんけんから始める稽古・段か */
    tachiaiNow() {
        const L = this.lesson;
        if (!L) return false;
        if (L.tachiai) return true;
        if (L.free) return this.freeMode === 'cpu';   // 人形で稽古：相手が CPU の時は毎回じゃんけんから（2P・ボッ立ちは押し相撲から）
        const cur = this.currentGoal();
        return L.goals.some((G, i) => G.tachiai && this.stageOf(i) === this.stageOf(cur >= 0 ? cur : 0));
    },

    /** やることの段（無ければ 0） */
    stageOf(i) { const G = this.lesson && this.lesson.goals[i]; return (G && G.stage) || 0; },

    afterCount() {
        this.paintHud();
        const cur = this.currentGoal();
        if (cur < 0) { this.clear(); return; }
        // 段が済んだ：少し見せてから、二人の位置を戻して次の段へ
        const stage = this.stageOf(cur);
        if (stage !== this.stageNow) {
            this.prevStage = this.stageNow;
            this.stageNow = stage;
            this.stagePending = true;   // 位置を戻すまでは、相手は動かず、やることも数えない
            this.paintHud();
            const L = this.lesson;
            // 済んだチェックを2秒見せてから、次の段へ（「のこった！」は出さない）
            const fin = this.finishWait(game), wait = Math.max(2000, fin + 1000);
            setTimeout(() => { if (this.active && this.lesson === L && this.stagePending) this.showResult('ok'); }, fin + 200);
            setTimeout(() => {
                this.stagePending = false;
                if (this.active && this.lesson === L && !this.cleared) {
                    this.quietStart = true;
                    // この段の説明をまだ読んでいなければ、始める前に読ませる
                    if (!this.introRead.has(this.introNow().key)) this.introPending = true;
                    this.restart();
                    this.paintHud();
                }
            }, wait);
        }
    },

    /** 全部できた */
    clear() {
        if (this.cleared) return;
        this.cleared = true;
        const L = this.lesson;
        this.markDone(L.id);
        // 少しだけ動きを見せてから止める。必殺のとどめは、ゆっくりの動きを見終えてから
        //   止める前に、ゆっくりの曲・寄せたカメラを元に戻す（そのままだと曲がゆっくりのまま、ポーズも途中で止まる）
        setTimeout(() => {
            if (!this.active || this.lesson !== L) return;
            this.endFinisher(game);
            game.state.paused = true;
            this.quietSounds();
            // 次の稽古：図だけの物は飛ばし、章の最後なら次の章へ
            const next = this.LESSONS.slice(this.index + 1).find(x => !x.view && !x.link);
            // 説明の窓と同じ形：章・あっぱれ！・文。ボタンは もう一度・次の稽古へ進む・一覧に戻る を同じ間隔で
            const btns = [];
            btns.push({ label: 'もう一度', main: !next, run: () => { this.closePop(); this.again(); } });
            if (next) btns.push({ label: '次の稽古へ進む', main: true, run: () => { this.closePop(); this.next(next); } });
            btns.push({ label: '一覧に戻る', run: () => { this.closePop(); this.quit(); } });
            const ch = this.CHAPTERS.find(c => c.id === L.ch);
            if (typeof SoundFX !== 'undefined' && SoundFX.playShout) SoundFX.playShout('appare');
            this.openPop(`<div class="kk-pop-ch">${ch ? ch.title + '　' + ch.sub : ''}</div><div class="kk-pop-clear">あっぱれ！</div>`
                + `<div class="kk-pop-text center">${this.partNow().clear || `「${L.title}」の稽古ができました。`}`
                + (L.id === 'final' ? '<br>これでスモチャンの稽古はおしまい。本場所（対面・遠隔）で腕を試そう！' : '') + '</div>', btns);
        }, Math.max(L.guide ? 1600 : 700, this.finishWait(game)));
    },

    /** 必殺のとどめのゆっくりの動き（presentSpecialMove）を見終えるまでの時間（ms） */
    finishWait(g) {
        if (g.finisherHoldMs) { this.finishUntil = performance.now() + g.finisherHoldMs + 500; g.finisherHoldMs = 0; }
        return Math.max(0, (this.finishUntil || 0) - performance.now());
    },

    /** とどめのゆっくり（曲・声の速さ、カメラ、残像）を元に戻す */
    endFinisher(g) {
        this.finishUntil = 0;
        if (typeof SoundFX !== 'undefined' && SoundFX.endFinisherAudio) SoundFX.endFinisherAudio();
        if (g.ui && g.ui.resetCameraZoom) g.ui.resetCameraZoom(true);
        g.finisherHoldUntil = 0;
        [g.p1, g.p2].forEach(p => p && p.el && p.el.classList.remove('charge-active', 'charge-mid', 'charge-max'));   // 止めた時に溜めの光が残らないように
    },

    again() {
        this.shuffleGoals(this.lesson);
        this.counts = this.lesson.goals.map(() => 0);
        this.stageNow = 0; this.stagePending = false;
        this.cleared = false;
        this.st.fwdDist = this.st.backDist = 0;
        this.missFor = -1;
        this.restart();
    },

    next(L) {
        const i = this.LESSONS.indexOf(L);
        if (L.free) this.markDone(L.id);
        this.lesson = L;
        this.index = i;
        this.shuffleGoals(L);
        this.counts = L.goals.map(() => 0);
        this.stageNow = 0; this.stagePending = false;
        this.cleared = false;
        this.st = { fwdDist: 0, backDist: 0, wait: 30, tap: false, t: 0 };
        this.introPending = true;
        this.introRead = new Set();
        this.hideCue();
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
        if (winner === me && reason === 'ringout') this.ev('ringout', { p: me });
        if (winner === me && reason === 'ringout' && g.lastHit === 'throw') this.ev('throwOut', { p: me });   // 掴み投げで土俵の外へ
        // いなしでとどめ（本番の決まり手と同じ見分け方：いなした側の勝ち、またはよろけたまま土俵を割った）
        if (winner === me && (me.actionType === 'inashi' || (reason === 'ringout' && loser && loser.inashiStumble > 0))) this.ev('inashiFinish', { p: me });
        if (winner === me) this.ev('win', { p: me });
        // 負けた方は倒れる（同体は二人とも）。本番の勝負ありと同じ倒れ方（ui.triggerSlowMotion）
        g.state.active = false;
        g.endGrapple && g.endGrapple();
        g.ui.stopOttoto && (g.ui.stopOttoto(g.p1), g.ui.stopOttoto(g.p2));
        if (winner && loser) {
            if (g.setFallKind) g.setFallKind(loser, winner, g.kimariteOf(winner, loser, reason));   // 倒れの絵（本番と同じ向き）
            g.ui.triggerSlowMotion(loser, winner);
        }
        else if (!winner) g.ui.triggerDoubleSlowMotion(g.p1, g.p2);
        if (this.cleared) return;
        let msg;
        if (!winner) msg = '同体！ 仕切り直し';
        else if (winner === me) msg = (L && L.real) ? '' : '勝負あり！ 仕切り直し';
        else if (reason === 'ringout') msg = '土俵を割った… 仕切り直し';
        else msg = '負け… もう一度';
        if (msg && !this.stagePending && !L.free && !L.guide) this.flash(msg);   // 人形で稽古は出さない   // 段が変わる時は「仕切り直し」を出さない
        this.endPending = true;
        const lesson = L;
        setTimeout(() => {
            if (!this.active || this.lesson !== lesson || this.cleared) return;
            g.state.active = false;
        }, 600);
        setTimeout(() => {
            // 段が変わる時は、段の方で仕切り直す
            if (!this.active || this.lesson !== lesson || this.cleared || this.stagePending) return;
            this.restart();
        }, Math.max(1500, this.finishWait(g)));
    },

    // ---------------------------------------------------------------
    // 毎刻み（game.simStep の後）
    // ---------------------------------------------------------------
    afterStep(g) {
        if (!this.active || !this.lesson) return;
        const L = this.lesson, s = this.st, me = g.p1, opp = g.p2;
        s.t++;
        // 体力は減らない（総仕上げ・ゲキセンと、人形で稽古で「減る」を選んだ時は本番どおり）
        if (!this.realHp()) [me, opp].forEach(p => { p.initialMaxStamina = p.initialMaxStamina || 100; p.maxStamina = p.initialMaxStamina; p.stamina = p.initialMaxStamina; });
        if (this.cleared || g.state.paused || this.stagePending) return;
        // 歩いた距離（自分で歩いた分だけ。弾かれた分は数えない）
        if (s.prevX !== null && s.prevX !== undefined && me.cooldown <= 0 && me.stun <= 0 && !g.grapple.active && g.state.active) {
            const dx = me.x - s.prevX, toward = me.x < opp.x ? 1 : -1;
            if (dx * toward > 0 && me.wantsFwd) s.fwdDist += Math.abs(dx);
            else if (dx * toward < 0 && !me.wantsFwd) s.backDist += Math.abs(dx);
        }
        s.prevX = me.x;
        const TG = L.goals[this.currentGoal()], pickNow = !!(TG && TG.pick);   // 相手の手を教えるじゃんけん
        if (pickNow && g.state.tachiai) { if (!me.tachiaiPick) me.tachiaiT = 0; else this.paintHand(me.tachiaiPick); }   // 時間切れにせず、押すまで待つ
        else if (L.guide) this.hideMarks();
        else if (!g.state.tachiai) document.getElementById('kk-cue')?.classList.remove('foe');
        if (me.wantsFwd) s.fwdAt = s.t;   // 前へ進もうとしていた最後の刻み（移動しながら掴んだか）
        // 自分が寄っていた最後の刻み（寄り状態からのぶちかましか）
        const yoriNow = g.grapple.active && !g.grapple.mutual && g.grapple.master === me;
        if (yoriNow) s.yoriAt = s.t;
        // 重い相手（heavy の段）：組んでいる間は、二人とも前の刻みの位置から動かない
        const CG = L.goals[this.currentGoal()];
        if (CG && CG.heavy && yoriNow && s.heavyX) { me.x = s.heavyX[0]; opp.x = s.heavyX[1]; }
        s.heavyX = (CG && CG.heavy && yoriNow) ? [me.x, opp.x] : null;
        // pace：組んでいる間の動きを、その割合までゆっくりにする（押してくる相手を遅くして、振りほどく間を作る）
        if (CG && CG.pace && g.grapple.active && s.paceX) {
            me.x = s.paceX[0] + (me.x - s.paceX[0]) * CG.pace;
            opp.x = s.paceX[1] + (opp.x - s.paceX[1]) * CG.pace;
        }
        s.paceX = (CG && CG.pace && g.grapple.active) ? [me.x, opp.x] : null;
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
        if (this.tachiaiNow() && !L.real && !L.free) {
            if (me.tachiaiRun || opp.tachiaiRun) this.tachiaiSeen = true;
            else if (this.tachiaiSeen && !this.endPending && !this.cleared) {
                this.tachiaiAfter++;
                if (pickNow && this.tachiaiAfter === 1 && !document.querySelector('#kk-cue.res')) this.showResult(me.tachiaiPick === opp.tachiaiPick ? 'draw' : 'lose');
                if (this.tachiaiAfter === 110) this.restart();
            }
        }
    },

    /** 稽古相手の操作（aiP2.think の代わり） */
    dummyKeys(me, opp, grapple) {
        const L = this.lesson;
        if (this.stagePending || (this.cleared && L.parts)) return new Set();
        const G = L && L.goals[this.currentGoal()];
        if (L && L.free && this.freeMode === 'cpu') return null;   // 人形で稽古で「CPU」を選んだ時は、ふつうの CPU
        const name = (G && G.dummy) || (L && L.dummy);
        const fn = name && this.DUMMY[name];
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
        const this_tachiai = gg => !!(gg.p1.tachiaiRun || gg.p2.tachiaiRun || gg.state.tachiai);
        // 押しているキー：寄られるまで動けない稽古では、まだ何も押していないことにする
        o.keysHas = true;
        g.keys.has = function (k) { return K.inputLocked() ? false : Set.prototype.has.call(this, k); };
        if (g.tapped) g.tapped.has = g.keys.has;   // すばやく押して放したキーも同じ
        const wrap = (name, after) => {
            o[name] = g[name];
            g[name] = function (...a) { const r = o[name].apply(this, a); try { after.call(this, r, ...a); } catch (e) { console.warn(e); } return r; };
        };
        wrap('pushOpponent', (r, atk) => K.ev('push', { p: atk }));
        wrap('superPush', (r, atk) => K.ev('buchi', { p: atk }));
        wrap('triggerInashiSuccess', (r, p) => K.ev('inashi', { p }));
        wrap('startGrapple', (r, master, slave, mutual) => {
            K.ev('grab', { p: mutual ? null : master });
            if (mutual && !this_tachiai(g)) K.ev('mutualGrab', {});
            // 片方だけの掴みは失敗（mutualOnly の段）
            const G = K.lesson && K.lesson.goals[K.currentGoal()];
            if (!mutual && G && G.mutualOnly) K.missRestart('片方だけ掴んだ… 同じタイミングで掴もう');
        });
        wrap('grappleGrip', function (r, p) { if (r) K.ev(this.grapple.mutual ? 'gripMutual' : 'gripYori', { p }); });
        wrap('breakGrapple', (r, p) => K.ev('escape', { p }));
        wrap('gappuriWin', (r, p) => {
            K.ev('gappuriWin', { p });
            // ミニゲームの稽古で相手が勝った：知らせて仕切り直す
            const G = K.lesson && K.lesson.goals[K.currentGoal()];
            if (p !== game.p1 && G && G.ev === 'gappuriWin') K.missRestart(['メオシ負け… 一番上を狙おう', 'レンダ負け… もっと速く押そう', 'ハンノウ負け… 「オセ」を待ってすぐ押そう'][G.gpKind || 0]);
        });
        wrap('superSwap', (r, thrower) => K.ev('throw', { p: thrower }));
        wrap('tachiaiWin', (r, w, l, how, mutual) => { K.ev('tachiaiWin', { p: w, how }); if (mutual && how === 'grab') K.ev('tachiaiMutual', {}); });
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
            if (K.active && L && K.tachiaiNow() && !L.real) {
                const G = L.goals[Math.max(0, K.currentGoal())];
                if (G && G.pick) return G.pick;
            }
            return o.cpuTachiaiPick.call(this, p, opp);
        };
    },

    /** 寄られるまで動けない稽古（holdFirst）で、まだ寄られていない */
    inputLocked() {
        if (this.sayLocked()) return true;
        const L = this.lesson, g = typeof game !== 'undefined' ? game : null;
        const G = L && L.goals[this.currentGoal()];
        const hold = L && (L.holdFirst || (G && G.holdFirst));
        return !!(this.active && hold && g && !this.stagePending && !(g.grapple && g.grapple.active && g.grapple.master === g.p2));
    },

    unhook(g) {
        const o = this._orig;
        if (!o) return;
        Object.keys(o).forEach(k => {
            if (k === 'think') g.aiP2.think = o.think;
            else if (k === 'keysHas') { delete g.keys.has; if (g.tapped) delete g.tapped.has; }   // Set のメソッドに戻す
            else delete g[k];   // 包む前はクラスのメソッド（インスタンスに置いた物を消せば元に戻る）
        });
        this._orig = null;
    }
};
window.Keiko = Keiko;
