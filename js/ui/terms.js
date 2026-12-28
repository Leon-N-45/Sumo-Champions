/**
 * terms.js
 * 利用規約：はじめて起動した時に読んでもらい、「同意する」を押すまで先へ進めない。
 *
 *   同意したことはこの端末に保存する（KEY）。規約を書き換えて、もう一度読んでもらいたい時は VERSION を上げる。
 *   いちばん下まで読む（スクロールする）と「同意する」が押せるようになる。
 *   「同意しない」はいつでも押せる。押すと「ゲームを終了します。よろしいですか？」と聞き、はい ならゲーム終了（index.html の quitGame）。
 *   起動の流れ（js/game/game.js）から await Terms.ensure() で呼ぶ。
 */
const Terms = {
    KEY: 'sumocham-terms',
    VERSION: 1,
    DATE: '2026年12月6日',

    agreed() {
        try {
            const s = JSON.parse(localStorage.getItem(this.KEY) || 'null');
            return !!s && s.version >= this.VERSION;
        } catch (e) { return false; }
    },

    /** まだ同意していなければ規約を出し、同意したら終わる */
    ensure() {
        if (this.agreed()) return Promise.resolve();
        return new Promise(resolve => this.show(resolve));
    },

    sections: [
        ['第1条（この規約について）',
            'この利用規約（以下「本規約」）は、Okami-chan（以下「運営者」）が提供するゲーム「スモチャン -Sumo Champions-」（以下「本ゲーム」）を遊ぶ際のきまりです。本ゲームを遊ぶ方（以下「プレイヤー」）は、本規約に同意したうえでご利用ください。'],
        ['第2条（料金）',
            '本ゲームは無料で遊べます。ゲームの中で手に入る「ドスコイン」「ちゃんこの素」、まわしや装飾などのアイテムは、ゲームの中だけで使えるものです。お金や他の物と交換したり、他の人に売ったりすることはできません。'],
        ['第3条（データの保存）',
            '力士・部屋・アイテム・成績などのデータは、主にお使いの端末（ブラウザ）の中に保存されます。ブラウザのデータを消した場合や、端末を変えた場合、不具合があった場合などに、データが消えることがあります。消えたデータを元に戻すことはできませんので、あらかじめご了承ください。'],
        ['第4条（遠隔対戦）',
            '「遠隔」で遊ぶと、部屋名・力士のデータ・対戦の成績などが、対戦の仲介や番付のために運営者のサーバーへ送られ、他のプレイヤーにも表示されます。対戦中は相手の端末と直接通信するため、通信に必要な情報（IPアドレスなど）が相手に伝わる場合があります。'],
        ['第5条（禁止事項）',
            '次のことをしてはいけません。\n・他の人が不快に思う部屋名・シコナ（悪口、差別的な言葉、わいせつな言葉など）を付けること\n・実在の人物や団体になりすますこと\n・プログラムやデータを書き換えたり、不正な道具を使ったりして、対戦やゲームを有利にすること\n・サーバーに大きな負担をかけたり、他のプレイヤーの遊びをじゃましたりすること\n・本ゲームの絵・音・プログラムなどを、許可なく配ったり売ったりすること\n・法律や公の秩序に反すること\n運営者は、これらに当たると判断した場合、予告なく部屋名の変更・番付からの削除・遠隔対戦の利用停止などを行うことがあります。'],
        ['第6条（権利）',
            '本ゲームの絵・音・文章・プログラムなどの権利は、運営者または正当な権利を持つ方に帰属します。遊んでいる画面を写真や動画にして、SNSや動画サイトで紹介していただくのは歓迎します（営利目的の場合は事前にご相談ください）。'],
        ['第7条（免責）',
            '運営者は、本ゲームに不具合がないこと、いつでも遊べることを約束するものではありません。本ゲームを遊んだことで生じた損害（データの消失、他のプレイヤーとのトラブルなど）について、運営者は責任を負いません。'],
        ['第8条（変更・終了）',
            '運営者は、本ゲームの内容を予告なく変えたり、提供を終えたりすることがあります。'],
        ['第9条（本規約の変更）',
            '運営者は、必要に応じて本規約を変更することがあります。大切な変更をした時は、起動時に改めてお知らせし、同意をお願いします。'],
        ['第10条（未成年の方）',
            '未成年の方は、保護者の方と一緒に本規約を読み、同意を得たうえで遊んでください。']
    ],

    show(done) {
        const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
        const el = document.createElement('div');
        el.id = 'terms-box';
        el.className = 'active';
        el.innerHTML = `<div class="terms-panel">
            <div class="terms-head">利用規約</div>
            <div class="terms-body">
              <p class="terms-lead">スモチャンを遊ぶ前に、利用規約をお読みください。</p>
              ${this.sections.map(([h, t]) => `<h3>${esc(h)}</h3><p>${esc(t).replace(/\n/g, '<br>')}</p>`).join('')}
              <p class="terms-date">制定：${esc(this.DATE)}</p>
            </div>
            <div class="terms-foot">
              <div class="terms-hint">いちばん下まで読むと「同意する」が押せます</div>
              <div class="terms-btns"><button class="btn terms-no" type="button">同意しない</button><button class="btn terms-ok" type="button" disabled>同意する</button></div>
            </div>
        </div>`;
        document.body.appendChild(el);
        document.body.classList.add('terms-open');   // 確かめる窓・お知らせを規約より上に出す（css/ui.css）
        const body = el.querySelector('.terms-body');
        const ok = el.querySelector('.terms-ok');
        const hint = el.querySelector('.terms-hint');
        const check = () => {
            if (body.scrollTop + body.clientHeight >= body.scrollHeight - 8) {
                ok.disabled = false;
                hint.style.visibility = 'hidden';
                if (typeof MenuNav !== 'undefined' && MenuNav._navScreen === 'terms') MenuNav.resetFor('terms');
            }
        };
        body.addEventListener('scroll', check);
        requestAnimationFrame(check);   // 画面が大きくて全部見えている時
        el.querySelector('.terms-no').onclick = async () => {
            const q = 'ゲームを終了します。\nよろしいですか？';
            const yes = typeof Online !== 'undefined' && Online.ask
                ? await Online.ask(q, 'はい', 'いいえ')
                : window.confirm(q);
            if (yes && typeof quitGame === 'function') quitGame();
        };
        ok.onclick = () => {
            if (ok.disabled) return;
            try { localStorage.setItem(this.KEY, JSON.stringify({ version: this.VERSION, at: Date.now() })); } catch (e) { /* 保存できなくても今回は進める */ }
            el.remove();
            document.body.classList.remove('terms-open');
            done();
        };
    }
};
window.Terms = Terms;
