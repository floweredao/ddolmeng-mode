[English](README.md) · [简体中文](README.zh-CN.md) · **日本語** · [한국어](README.ko.md)

<p align="center">
  <img src="skills/ddolmeng-mode/assets/ddolmeng-avatar.png" alt="Ddolmeng" width="120">
</p>

# omo-ddolmeng-mode-experimental

Ddolmeng モードは、コーディングエージェントのセッションひとつを常駐型のメッセンジャーエージェントに変えます。あなたが話す相手は Telegram か Discord のボットひとつだけ。Ddolmeng は仕事ごとに herdr のタブでエージェントセッションを立ち上げて任せ、自分が立ち上げたセッションをすべて覚えておき、仕事が本当に終わったときだけ閉じます。PR がマージされ、issue が閉じ、バージョンが公開されたあとです。

中身はスキル(`skills/ddolmeng-mode/SKILL.md` と references)と、bun + TypeScript の小さな CLI `ddolmeng` です。実験段階なので、粗いところがあります。

## インストール

```sh
gh repo clone floweredao/ddolmeng-mode ~/.ddolmeng/src && bash ~/.ddolmeng/src/install.sh   # private repo: gh auth login first
```

リポジトリを `~/.ddolmeng/src` に取得し、スキルを `~/.agents/skills/ddolmeng-mode` にリンクし、`bun link` で `ddolmeng` を PATH に通し、設定の例を `~/.ddolmeng/config.json` にコピーします。エージェントが別の場所からスキルを読む場合は `SKILLS_DIR` を指定してください。

あとは herdr の中でエージェントを開いて「Ddolmeng mode」と言うだけです。

## クイックスタート

1. 上のインストールを実行します。設定の例が `~/.ddolmeng/config.json` にコピーされ、以下の手順はすべてそのファイルを編集します。
2. Ddolmeng を置く herdr pane でエージェントを起動し、その pane で `herdr pane current` が出す値を `leadPane` に書きます。レーンの報告はその pane に届きます。
3. ボットのトークンは環境変数で渡します。`DDOLMENG_DISCORD_TOKEN`、`DDOLMENG_TELEGRAM_TOKEN`、`DDOLMENG_SLACK_TOKEN` のいずれかです。Discord なら `discord` ブロック(`ownerId`、`guildId`、`dmChannelId`。既定はすべて空)も埋め、ボットの Message Content インテントを有効にします。
4. `defaultCwd` にレーンが作業するリポジトリを、`hooks.threadReply` にメッセンジャー CLI を argv のリストで書きます。これでレーンが自分で進捗を投稿できます。
5. エージェントに「Ddolmeng mode」と言います。自分を何と呼ぶか尋ね、ボットで挨拶し、モニターを張ります。
6. ボットに小さな用事を頼んでみてください。`ddolmeng can-launch` は新しいレーンを開ける余裕があるか、`ddolmeng sync` は今追いかけているレーンを教えます。

ツールごとに、手順ごとの確認コマンドまで書いた長い版は [`references/setup.md`](skills/ddolmeng-mode/references/setup.md) にあります。

## 必要なもの

- [bun](https://bun.sh) 1.3 以上と git
- [herdr](https://herdr.dev):レーンが動くターミナルマルチプレクサ
- スキルを読み込むコーディングエージェント([OmO](https://github.com/code-yeongyu/oh-my-openagent) 向けに作っていますが、起動コマンドは設定で変えられます)
- PR のマージと issue のクローズを確認する `gh`(GitHub CLI)、公開バージョンを確認する `npm`
- ボット本体のための [agent-messenger](https://github.com/agent-messenger/agent-messenger)

ホスト監視は macOS ですべて動きます。Linux では負荷とディスクだけを見て、メモリとスワップは不明として扱います。

## Ddolmeng の名前

Ddolmeng は最初に、自分を何と呼べばいいかを聞いてきます。「Ddolmeng」のままでもいいし、ShipDdolmeng や WorkDdolmeng のように Ddolmeng で終わる名前でも構いません。複数動かすときに見分けやすくなります。決めた名前はボット名、メッセージの署名、モード名にそのまま使われ、次からは「ShipDdolmeng mode」の一言で戻せます。

## Slack で使うとき

Slack を選ぶと、Ddolmeng はもうひとつ質問して答えを待ちます。

- **ユーザートークン**:ワークスペースの本物のメンバーとして動きます。有料の席がひとつ必要で、その費用はあなたが払います。そのメンバーが見られるものはすべて読め、緑のオンライン表示も保てます。
- **ボットトークン**:Slack アプリとして動きます。席の費用はかかりませんが、招待されたチャンネルと、アプリに与えた権限の範囲しか見えません。

## Ddolmeng の話し方

Ddolmeng はあなたの話し方に合わせます。短く、くだけた調子で、小文字で書けば、同じように返します。どの言語でも絵文字は使いません。伝えることがいくつかあるときは、長い文章ひとつではなく短いメッセージに分けて送り、それぞれ用意できた時点ですぐに送ります。わざと間をあけることはしません。刻々と変わる進捗だけは例外で、ひとつのメッセージをその場で書き換えていきます。

## 設定

設定はすべて `~/.ddolmeng/config.json` にあり、どの項目も省略できます。たいてい決めておくのは次の項目です。

| 項目 | 意味 |
|---|---|
| `leadPane` | Ddolmeng 自身の herdr pane(`herdr pane current`)。レーンの報告はここに届きます。 |
| `laneWorkspace` | 新しいレーンのタブを開く herdr workspace |
| `defaultCwd` | レーンが始まるディレクトリで、レーンが worktree を作るリポジトリ |
| `agentCommand` | エージェントの起動コマンド。`{model}` と `{prompt}` を含む argv のリスト |
| `hooks.threadReply`, `hooks.threadDone` | メッセンジャー CLI を `{thread}` と `{text}` を含む argv のリストで。レーンの進捗投稿と完了表示に使います。 |

残り(時間、しきい値、heavy スロット数)は既定値で十分です。全項目の表は [`references/scripts.md`](skills/ddolmeng-mode/references/scripts.md) にあります。環境変数 `DDOLMENG_CONFIG`、`DDOLMENG_STATE_DIR`、`DDOLMENG_LEAD_PANE` はファイルより優先されます。

秘密の値と、マシンごとに違う値は設定ファイルに書きません。環境変数で、macOS なら Keychain の項目名で渡します。`DDOLMENG_DISCORD_TOKEN`、`DDOLMENG_TELEGRAM_TOKEN`、`DDOLMENG_SLACK_TOKEN`(ユーザートークンなら `DDOLMENG_SLACK_COOKIE` も)、音声メモ用の `SONIOX_API_KEY`、KakaoTalk フィルター用の `DDOLMENG_JEV_API_KEY`、そして git にコミット情報がまだ無いときインストーラーが設定する `DDOLMENG_GIT_NAME` / `DDOLMENG_GIT_EMAIL` です。

KakaoTalk フィルターは `~/.ddolmeng/kakao-filter.config.json` を別に使います。ここも全項目が任意です。自分だけのチャットの id、ボットが使う送信者 id、自分の送信者 id、任せた部屋と優先する部屋、自分の名前、仕事のキーワード、分類器のキーが入った Keychain の項目です。表は [`references/kakao.md`](skills/ddolmeng-mode/references/kakao.md) にあります。

## オンボーディング

最初のセットアップで、Ddolmeng は何かを読む前にまず許可を求めます。使っているツール、何をなぜやっているのか、あなたと会社がどんなところかを知ってもいいか、と。許可があったときだけ、ツールをひとつずつ見ていきます。ツールごとに、どの連携を使い、それが何を読むのかを説明してから個別に聞きます。たとえば「Gmail とカレンダーを読む CLI で、予定とメールを見守ってもいいですか?」という具合です。断られたツールは飛ばし、断られたことも覚えておきます。

全体を通して読むだけです。わかったことはその都度メモリに書き、最後に、わかったことと足りないところを短くまとめて伝えます。手順の詳細は [`references/onboarding.md`](skills/ddolmeng-mode/references/onboarding.md) にあります。

## 依頼の振り分け

メッセージごとの扱いは Ddolmeng が自分で決めます。

- 質問、状況確認、調べもの、数回のツール呼び出しで済む小さな修正は、新しいセッションを開かずにその場で片づけます。
- PR で終わるコード作業、何段階もある仕事、長くかかる仕事や並列にできる仕事はレーンを開きます。そのリポジトリを担当していて手が空いているレーンがあれば、新しく開かずにそちらへ渡します。
- メモリ、ディスク、pane 数に余裕がないとき(`ddolmeng can-launch` が HOLD)は何も開きません。仕事を待ち行列に入れ、理由を伝えます。
- 新しい仕事は新しいスレッドで始めます。続きの話は元のスレッドに戻し、レーンが閉じていれば記録してあるセッションを開き直します。ちょっとした質問は、聞かれたその場で答えます。

## セッションレジストリ

レーンごとに `~/.ddolmeng/state/lanes/` の下に JSON ファイルがひとつできます。メッセンジャーのスレッドと herdr の pane、pane とエージェントのセッション id を結びつけ、状態(`working`、`done-claimed`、`verified-done`、`not-done`、`closed`)とその変化の履歴を残します。

`ddolmeng sync` はこの記録を実際に動いている pane と突き合わせて、ずれを教えてくれます。消えた pane、変わったセッション id、完了を証明する手段がないレーンなどです。何も削除しません。`--write` を付けると、見つけたセッション id を保存します。

## 5 分の完了フロー

レーンが完了を申告します。

```sh
ddolmeng claim-done fix-login --evidence "merged acme/app#412 (a1b2c3d)"
```

Ddolmeng には `LANE_DONE_CLAIMED` が届き、レーンには 5 分後に閉じると伝わります。その間に異議を出せます。

```sh
ddolmeng object-done fix-login --reason "changelog の項目が抜けている"
```

理由はそのままレーンに届き、レーンは直してからもう一度申告します。誰も異議を出さなければ、時間が来たところで `ddolmeng watch` がレーンを閉じます。閉じる前に `Done =` のシグナルをすべて実際に読み直し、worktree にリモートへ届いていないコミットや未コミットの変更があれば閉じません。その場合、申告は理由付きで not-done に戻ります。watcher を再起動しても、5 分の時計は最初からにはなりません。

### 何をもって完了とするか

レーンの `Done =` 行には、watcher が自分で確かめられるシグナルを書きます。
- PR のマージ
- issue のクローズ
- パッケージのバージョン公開
- PR で終わらない仕事(ローカルのセットアップ、QA、立ち上げたサービス)なら、終了コード 0 で終わるコマンド、ハッシュや JSON の値が合うファイル、期待どおりのステータスと本文で応答する URL

```
Done = command ["bun","test"] stdout~" 0 fail"; file qa/report.json json:.passed=true; url http://localhost:3000/health body~"ready"
```

watcher はレーンを閉じるときに、シェルを通さずこの確認を自分で実行し直し、レーンの言い分をそのまま信じることはありません。解釈できないシグナルは、レーンの起動時に拒否します。文法の全体は [`references/sessions.md`](skills/ddolmeng-mode/references/sessions.md) にあります。

## コマンド

| コマンド | やること |
|---|---|
| `ddolmeng launch <key> ...` | brief にレーンの footer を書き、タブを開き、エージェントを起動し、起動エラーを確認 |
| `ddolmeng adopt <key> --pane ID ...` | すでに動いているレーンを登録 |
| `ddolmeng sync [--write]` | レジストリと実際の pane を比べ、ずれを表示 |
| `ddolmeng claim-done` / `object-done` / `close` | 完了フロー |
| `ddolmeng watch` | 自動クローズの watcher。常駐モニターとして動かします |
| `ddolmeng freshness [--loop MIN]` | 静かになったレーンに声をかけ、最後の報告をスレッドに投稿 |
| `ddolmeng dead-panes [--loop MIN]` | 止まったエージェントの pane を報告 |
| `ddolmeng guard [--loop MIN]` | 負荷、メモリ、ディスク、pane 数の警告 |
| `ddolmeng heavy <label> -- <cmd>` | スロットが空いて負荷が低いときだけビルドやテストを実行 |

pane に送る文字列は必ず引数ひとつとして渡し、シェル文字列を通しません。Enter が本当に入ったかも確認します。

## ユーティリティ

CLI には、Ddolmeng に必要なメッセンジャーまわりの機能も入っています。`scripts/src/messenger/` の型付きモジュールとして取り込むこともできます。

| コマンド | やること |
|---|---|
| `ddolmeng send slack\|telegram\|discord --to T --text X [--thread ID] [--edit ID]` | メッセージの送信と編集。レート制限は待ってから送り直し、`$(` を含む文字列は拒否します |
| `ddolmeng presence slack\|discord` | アカウントをオンライン表示のまま保つ。Discord ボットはゲートウェイで、Slack のユーザーアカウントは 1 分ごとに合図を送る Web クライアント型ソケットで保ちます |
| `ddolmeng transcribe <file>` | `hooks.transcribe` のコマンドで音声メッセージを文字にする |
| `ddolmeng can-launch` | もうひとつレーンを開く余裕があるかを確かめる |
| `ddolmeng inbound slack [--loop MIN]` | Slack で Ddolmeng 宛てのものを取りこぼさない。Threads 画面の未読の返信、Ddolmeng が書き込んだスレッドの新しい返信(タグなしでも)、未読メンションのある DM とチャンネル |

コマンドはなくても、モジュールで使える機能もあります。
- Telegram:「Thinking…」から始まる `sendMessageDraft` のストリーミング、フォーラムのトピック、HTML の表
- Discord:スレッドの作成、名前の変更、アーカイブ
- Slack:ファイルのアップロード
- `typingWhile`:作業が動いているあいだ入力中の表示を出しておきます

Slack で Ddolmeng が送るメッセージは、どの関数から送ってもそのスレッドを記録します。生の API 呼び出しで投稿した親メッセージの下に、タグなしで付いた返信も届きます。メッセージイベントを聞くだけのやり方では、こうした返信を取りこぼします。

トークンは `DDOLMENG_SLACK_TOKEN`(ユーザートークンなら `DDOLMENG_SLACK_COOKIE` も)、`DDOLMENG_TELEGRAM_TOKEN`、`DDOLMENG_DISCORD_TOKEN` から読みます。

## 困ったとき

| 症状 | 原因と対処 |
|---|---|
| `ddolmeng: command not found` | `bun link` が PATH に届いていません。`skills/ddolmeng-mode/scripts` で `bun link` を実行し、`~/.bun/bin` を PATH に入れてください。 |
| エージェントがスキルを知らない | 別のフォルダーからスキルを読むエージェントです。`SKILLS_DIR=<そのフォルダー>` を付けてインストールをやり直してください。 |
| `install.sh` が "Still to do" の行で終わる | 各行はインストーラーが代わりにできなかったことです。片付けてからもう一度実行します。既存のファイルを上書きせず、動いているサービスを再起動もしません。 |
| `ddolmeng sync` が pane を見つけない | 別の herdr サーバーと話しています。`herdr status server` と、設定しているなら `HERDR_SOCKET_PATH` を確認してください。 |
| Discord の inbound が 4014 で切れる | Message Content インテントが無効です。Developer Portal の Bot 画面で有効にします。 |
| ボットが何も返さない | 環境変数にトークンが無いか、`ownerId` / `dmChannelId` がまだ空です。 |
| レーンが閉じない | `Done =` のシグナルを証明できない状態です。`ddolmeng watch` が拒否の理由を出すので、シグナルを一つずつ手で実行してください。 |
| 音声メモが `[voice]` だけで届く | 音声認識のキーがありません。`SONIOX_API_KEY` を渡すか、Keychain の項目 `soniox-api-key` / `ddolmeng` を作ります。 |
| KakaoTalk フィルターが何でも起こす | 分類できないときは落とすより起こすようにしてあります。分類器のキー(`DDOLMENG_JEV_API_KEY`、または `kakao-filter.config.json` に書いた Keychain の項目)を確認してください。 |
| 期待したものを起こさない | フィルターの設定は既定で空です。`self_chat_ids`、`bot_sender_ids`、`owner_sender_ids` に自分の id を入れてください。 |

## テスト

CI がすべてのプルリクエストと `main` への push で、テスト、型チェック、同梱するシェルスクリプトの構文チェックを回します([`.github/workflows/ci.yml`](.github/workflows/ci.yml))。ローカルでは同じことをこうします。

```sh
cd skills/ddolmeng-mode/scripts
bun install
bun test           # 偽の herdr、git、gh で振る舞いを確かめるテスト
bunx tsc --noEmit  # 型チェック
```

テストが本物の pane、リポジトリ、GitHub に触れることはありません。

## 貢献

まず issue を立て、`<type>/<issue>-<slug>` のブランチを切り、実行したコマンドとその出力を書いた PR を出してください。詳しくは [CONTRIBUTING.md](CONTRIBUTING.md) にあります。

## ライセンス

MIT

## OmOMeow からの移行

以前の gist で OmOMeow モードを使っていたなら、ボットはそのまま動きます。次の 4 つを変えれば Ddolmeng になります。

1. **Ddolmeng の名前を決める。**「Ddolmeng」だけでも、ShipDdolmeng や WorkDdolmeng のように Ddolmeng で終わる名前でも構いません。エージェントに「これからきみの名前は ShipDdolmeng で、これは ShipDdolmeng mode だよ」と伝えてください。それ以降は「OmOMeow mode」ではなく「ShipDdolmeng mode」がモードを呼び出す言葉になります。
2. **ボットの名前とプロフィール画像を変える。**
   - Telegram:@BotFather で `/setname` を送り、ボットを選んで新しい名前を送ります。続けて `/setuserpic` を送り、ボットを選んで新しい画像を送ります。既定の Ddolmeng の絵は [`skills/ddolmeng-mode/assets/ddolmeng-avatar.png`](skills/ddolmeng-mode/assets/ddolmeng-avatar.png) です。好きな画像に替えても構いません。ボットの名前と画像は BotFather からしか変えられません。
   - Discord:Developer Portal でアプリケーションを開きます。**Bot** ページでユーザー名とアイコンを、**General Information** でアプリ名とアイコンを変えて(同じ既定の絵が使えます)保存します。
3. **このリポジトリを入れる。** 上の 1 行インストールを実行し、エージェントに「ShipDdolmeng mode」と言えば、以前貼り付けていたプロンプトの代わりにスキルと `ddolmeng` CLI を使います。
4. **オンボーディングをする。** OmOMeow のときにやっていなければ「オンボーディングして」と言うだけです。

これまでのスレッド、トピック、メモリはそのまま残ります。
