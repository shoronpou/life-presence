# life-presence

> あなたの人生を、Discord の「プレイ中」のゲームとして。

[English](README.md)

![Discord のアクティビティカードの見本。「Playing Life」、半分だけ墨が入った書きかけの Life の文字、Progress 39.91%、時計](docs/hero.gif)

*アクティビティカードの模型です（Discord の素材は使っていません）。タイマーは既定の `"hour"` の表示です。数値は見本の設定から出したもので、実在の人物のものではありません。*

## これは何か

Discord のプロフィールに「**Life をプレイ中 / Progress 39.91%**」を出し続ける常駐プログラムです。割合は、生きた時間を自分で決めた寿命で割ったものです。隣の画像は「Life」という語で、墨と灰色の二色だけで組んであります。墨は進行度のところまで入り、境目の手前だけが点滅して、まだ書いている途中の文字に見えます。下には、選んだタイムゾーンの時計が出ます。

健康管理の道具ではなく、小さな作品です。終わらないはずのゲームの表示が、自分の人生には終わりがあることを静かに思い出させてくれます。

Discord アプリとは、ゲームと同じ手段（同じ PC 上のローカル IPC）で話します。ユーザートークンも bot も使わず、画面の読み取りもしません。

## 使い始め

必要なもの: Node.js 22 以上、起動中の Discord デスクトップアプリ、画像を描くための Chrome か Edge（または Playwright の Chromium）。

```sh
git clone https://github.com/shoronpou/life-presence.git
cd life-presence
npm install
cp config.example.json config.json     # Windows: copy config.example.json config.json
```

1. `config.json` の `birthDate`・`lifeExpectancyYears`・`timezone` を自分のものにする。
2. <https://discord.com/developers/applications> で自分のアプリケーションを作る（New Application）。**アプリ名が「〜をプレイ中」の〜に出ます**（「Life」でも「人生」でも好きな名前に）。**Application ID** を `applicationId` に貼る。
3. 送る内容を確かめる（Discord には触れません）。
   ```sh
   npm run preview
   ```
4. 起動する。
   ```sh
   npm start
   ```
   初回は 1 日分の画像（1440 枚の小さな GIF、約 45 MB。忙しいノート PC では約 15 分、空いていれば数分）をデータ用フォルダに描きます。描き終わるまでは文字だけ（または予備の画像）が出ます。

画像とホバーのヒントを Discord に出すには、画像をインターネットから取れるようにする必要があります。[cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) を入れて `"tunnel": "cloudflared"` にしてください。何が公開されるかは[プライバシー](#プライバシー)を読んでください。アプリのアイコンには、データ用フォルダの `renders/ink-1/v<N>/small.png` を使えます（任意）。

Windows ならバックグラウンドでも動かせます。

```powershell
powershell -ExecutionPolicy Bypass -File start.ps1                 # 裏で起動（窓なし。ログはデータ用フォルダ）
powershell -ExecutionPolicy Bypass -File stop.ps1                  # 停止（表示も消える）
powershell -ExecutionPolicy Bypass -File install-autostart.ps1     # ログオン時に自動起動。-Remove で解除
```

テスト（オフライン。Discord もブラウザも不要）: `npm test`

## 設定

`config.json` は起動時に読み、その後 30 秒ごとに読み直します（`port` の変更だけは再起動が必要）。git には入りません。無ければ `config.example.json` を使います。

| キー | 既定値 | 意味 |
|---|---|---|
| `applicationId` | `""` | 自分の Discord アプリケーションの ID。空なら何も送らない。 |
| `birthDate` | `"1995-01-01T00:00:00"` | `YYYY-MM-DD` か `YYYY-MM-DDTHH:mm[:ss]`。`birthTimezone` の現地時刻として読む。`+09:00` や `Z` など時差つきも可。 |
| `birthTimezone` | `"UTC"` | `birthDate` の IANA タイムゾーン。 |
| `lifeExpectancyYears` | `80` | 割る数（寿命）。1 年は 365.2425 日。 |
| `timezone` | `"America/New_York"` | 画像の時計とホバー文字の IANA タイムゾーン。夏時間は自動。 |
| `timer` | `"hour"` | Discord の経過タイマー。`"hour"` は今の時間の分・秒だけ（何も明かさない）、`"birth"` は誕生日から、`"off"` は非表示。 |
| `progressFormat` | `"Progress {percent}%"` | 1 行目。`{percent}` は小数 2 桁で**切り捨て**（四捨五入しない）。 |
| `tips` | `null` | ホバー文字の配列。`null` なら内蔵のロード画面風ヒント。 |
| `tunnel` | `"off"` | `"cloudflared"` なら無料の Quick Tunnel を開いて、Discord が画像を取れるようにする。 |
| `port` | `47871` | 画像サーバーのローカルポート（127.0.0.1 のみ）。 |
| `fallbackLargeImage`・`fallbackSmallImage` | `null` | トンネルが無いときに使う公開の画像 URL。 |

環境変数: `LIFE_PRESENCE_HOME`（データ用フォルダ。既定は Windows で `%APPDATA%\life-presence`、他は `~/.life-presence`）、`LIFE_PRESENCE_CONFIG`（設定ファイルの場所）、`LIFE_PRESENCE_BROWSER`（`chrome`・`msedge`、または Chromium 系の実行ファイルのパス）、`CLOUDFLARED`（cloudflared の場所）。

## 仕組み

- `src/life.mjs` … 進行度・生きた時間・時計を、呼ばれるたびに今の時刻から計算します。スリープ明けでもずれません。
- `src/render-set.mjs` … ヘッドレス Chromium で絵を描き、1 日分（1 分ごと）1440 枚の 2 コマ GIF を「版」ごとに作ります。版は 832px の棒に対する進行度のピクセル数で、寿命 80 年なら約 35 日ごとに新しい版が要ります。常駐側が裏で描き、その間は前の版を使い続けます。
- `src/server.mjs` … その画像を `127.0.0.1` だけで配信します。それ以外はすべて 404 で、一覧も出しません。
- `src/tunnel.mjs` … 必要なら Cloudflare の Quick Tunnel を開き、5 分ごとに外から繋がるか確かめて、繋がらなければ開き直します。
- `src/index.mjs` … 1 分ごと、ホバーのヒントが変わるとき（15 秒ごと）に Discord へ送ります。Discord が閉じていたら 5 秒ごとに繋ぎ直します。

絵の考え方と Discord の癖は [docs/DESIGN.md](docs/DESIGN.md)（英語）にあります。

## プライバシー

- **ユーザートークンは使いません。** 知っているのはアプリケーション ID だけで、同じ PC の Discord アプリと話します。
- **画像サーバーは 127.0.0.1 だけで待ち受けます。** 配るのは `/v<N>/<HHMM>.gif` と `/v<N>/small.png` だけです。
- **`tunnel: "cloudflared"` にすると、同じ画像が、ランダムな `*.trycloudflare.com` の URL を知る人なら誰でも取れます。** このプログラムは URL を公開しませんが、Discord の画像中継が取りに来る presence データに含まれるので、見つけられると考え、トンネルが動いている間は公開と同じ扱いにしてください。画像には進行度の位置と時計だけが入り、あなたに関する文字はありません。プログラムを止めるとトンネルも閉じます。
- **プロフィールを見る人が推測できること。** 進行度と寿命の設定から、おおよその年齢が分かります。`timer: "birth"` では、経過タイマーが誕生日から数えられるので誰でも読み取れます。既定の `"hour"` ならその心配はなく、`"off"` ならタイマー自体が出ません。架空の `birthDate` を入れる手もあります。
- 送り先は、同じ PC の Discord と、有効にした場合のトンネルの Cloudflare だけです。

## ライセンス

[MIT](LICENSE)。フォント Schibsted Grotesk（`src/fonts/`）は SIL Open Font License 1.1 です（`src/fonts/OFL.txt`）。
