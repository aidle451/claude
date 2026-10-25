# Sprint 0 開発 コードレビュー R2（正しさと仕様整合）

- 対象: `git diff main...HEAD` のうち実装コードと設定（packages/*/src のテスト以外、docker-compose.yml、docker/、scripts/、db/、各 package.json、tsconfig、eslint・vitest 設定、README）
- 参照: sprint-0.md の受入条件、実装計画、data-model.md、ADR 0001〜0006、UI 仕様 connection-status.md、開発 R1 の報告
- 件数: 重大 0／要修正 0／提案 6
- 総評: **可**（次のラウンドへ進めてよい。提案は R3 か次スプリントでの判断でよい）

## 指摘（重大度順）

### [提案] packages/api/src/db/client.ts:14、packages/api/src/index.ts:26-28、packages/web/src/api/client.ts:51 — DB が応答しなくなった時（停止ではなく無応答）に health が返らず、画面が「確認中…」のまま止まる
- 失敗シナリオ（実機で再現）: api コンテナ内で、`createDb` と同じ設定（`connectionTimeoutMillis: 2000`）の pg プールを、途中で転送を止められる中継経由で `scb_test` につないだ。`select 1` が1回成功してプールに接続が残った後、中継を止めて（DB の一時停止・通信断を模す）もう一度 `select 1` を投げたところ、**8秒たっても成功も失敗もしなかった**（`connectionTimeoutMillis` は新しく接続する時だけ効き、プールに残った接続での問い合わせには時間の上限がない）
  - 実際に起きる例: `docker compose pause db`、Docker Desktop のスリープ復帰直後、DB が長いロック待ちになった時など
  - 結果: `GET /api/v1/health` が返らない → compose の healthcheck は3秒で打ち切るので unhealthy にはなるが、画面の `fetch` には時間の上限がないため「確認中…」のまま止まる。UI 仕様 §2「どの失敗でも『確認中…』のまま止めない」と、ADR 0005「DB 停止中に health が長く待たされないよう」の意図に反する
  - 受入条件 S0-1-16 は `docker compose stop db`（PostgreSQL が接続を切ってから止まる）なので、今の実装でも合格する。そのため提案とする
- 修正の方向性:
  - api: `makeCheckDb` に渡す `ping` だけに上限を付ける（例: 2秒で打ち切る `Promise.race`、またはその問い合わせだけ `query_timeout` を指定）。プール全体に `query_timeout` を付けるとマイグレーションやシードの長い処理まで切れるので避ける
  - web: `apiGet` の `fetch` に `AbortSignal.timeout(...)` を付け、打ち切りは `API_UNREACHABLE`（status 0）にそろえる
  - どちらも採るなら ADR 0005 に「無応答時の上限」を1行追記する

### [提案] packages/api/src/app.ts:20-23 — `onError` がすべての例外を 500 `INTERNAL_ERROR` にするため、Hono が 4xx として投げる例外も 500 になる（Sprint 1 への申し送り）
- 失敗シナリオ: Sprint 1 以降で JSON 本文を受け取る API を作り、Hono の `validator('json', ...)` などを使うと、壊れた JSON の本文で Hono は 400 の `HTTPException` を投げる。今の `onError` はこれも 500「サーバーでエラーが発生しました」で返す（利用者の入力の誤りがサーバーの障害に見える）
- Sprint 0 には該当するパスが無く、ADR 0005 の決定（捕捉されない例外は 500）どおりなので、今は不具合ではない
- 修正の方向性: Sprint 1 の設計で「`HTTPException` は status を保ったまま `Error` 形式（例 `BAD_REQUEST`）で返す」かどうかを決め、ADR 0005 に追記する。backlog への申し送りでもよい

### [提案] packages/api/src/env.ts:21-23 — `PORT` が整数の表記以外も通る／秘密の値が空白だけでも通る
- 失敗シナリオ（実機で確認）: `loadEnv` に `PORT: '0x10'` を渡すと 16、`'1e3'` で 1000、`'3000.0'` で 3000 になり、例外にならない（エラー文は「1〜65535 の整数で指定してください」と言っているのに16進・指数表記を受け入れる）。また `DATABASE_URL: ' '`、`SESSION_SECRET: ' '`（空白だけ）は通る
- 受入条件（S0-1-14、S0-1-39、S0-1-40、S0-1-33）はすべて満たしており、`PORT` は compose で 3000 に固定しているので実害は小さい。Sprint 1 で `SESSION_SECRET` を Cookie の署名に使い始める前に締めておくとよい
- 修正の方向性: `PORT` は `z.string().regex(/^\d+$/)` で数字だけを受けてから数値に変える。秘密の値は `trim()` 後に空なら未設定扱いにする（`blankToUndefined` で前後の空白も除く）

### [提案] docker-compose.yml:59-60 — 接続 URL の DB 名が `scb` / `scb_test` の直書きで、`POSTGRES_DB` と二重管理になっている
- 失敗シナリオ: 人が環境変数ファイルの `POSTGRES_DB` を `scb` 以外にすると、db はその名前で DB を作るが、api は `scb` に接続しに行く。存在しない DB への接続は SQLSTATE `3D000` で、`isConnectionError` は false なので api は「マイグレーションに失敗したため起動を中止します（code: 3D000）」で止まり、原因が分かりにくい
- 受入条件 S0-1-03 で `POSTGRES_DB=scb` と決まっているので、今の手順では起きない
- 修正の方向性: `DATABASE_URL` は `postgres://${POSTGRES_USER}@db:5432/${POSTGRES_DB}` にする。`scb_test` は初期化 SQL と対なので直書きのままでよいが、`docker/db/init/01-create-test-db.sql` と同じ名前であることをコメントで示す

### [提案] docker-compose.yml:24、63、85 — db・api・web のポートをホストのすべての通信口（0.0.0.0）に公開している
- 失敗シナリオ: 同じネットワーク（社内 LAN・公衆無線 LAN）の他の端末から、開発者の PC の 5432（DB）・3000（API）・5173（Vite の開発サーバー）に到達できる。DB はパスワード認証があり、Vite は既定で秘密のファイルの配信を拒否するが、リポジトリ全体（秘密のファイルを含む）をマウントした開発サーバーを外へ見せる必要はない
- 修正の方向性: `"127.0.0.1:5432:5432"` のようにホスト側を 127.0.0.1 に限る。受入条件と README の確認手順はすべて `localhost` を使うので影響しない。DB をホストから使わないなら 5432 の公開自体をやめてもよい

### [提案] README.md:85 — マイグレーションを生成した後の「適用」の手順が書かれていない
- 失敗シナリオ: `schema.ts` を保存した時点で `tsx watch` が api を再起動し、古いマイグレーションのまま起動を終える。その後に `db:generate` で新しい SQL が `db/migrations` にできても、`tsx watch` は import していないファイルを監視しないので再起動せず、新しいマイグレーションは適用されない。health は 200 のままで、テーブルが古いことに気づきにくい（テスト DB の方は次の `npm test` の `globalSetup` で適用される）
- 修正の方向性: README の表に「生成した後は `docker compose exec api npm run db:migrate`（または `docker compose restart api`）で開発 DB に適用する」を足す

## 前ラウンド指摘の反映確認
- コードレビューは今回が最初（R1 は開発）。開発 R1 の報告にあった疑義の状態のみ確認した
  - テストの Lint 1件・型チェック 2件: 済（2693ee8。tester が補修）
  - CLAUDE.md の開発コマンドと実際の違い: 済（abe07c4）
  - 起動のたびに依存が入れ直されて api が落ちる不具合: 済（`scripts/install-deps.sh` で依存に変更が無ければ省略。実装を読んで確認）
  - 3サービスで同じイメージを別々にビルドする件: 未対応（開発 R1 で既知・動作に支障なし。今回は指摘にしない）

## 確認した観点
### 受入条件・ドメインルール・ADR
- health（S0-1-09〜11、S0-1-42〜44）: `createApp` / `healthRoute` / `makeCheckDb` が受入条件どおり。末尾スラッシュ・POST・ルート `/` は `NOT_FOUND` の JSON、HEAD は 200、クエリ付きは 200 を実機で確認
- 環境変数（S0-1-12〜14、S0-1-33、S0-1-39、S0-1-40）: 不足変数をまとめて示し、値を含めない。境界値 `0`・`65536`・空白だけの `PORT` は例外、空文字は 3000 を実機で確認（指摘3は境界の外側の表記の問題）
- 起動時マイグレーション（ADR 0004、S0-1-17、S0-1-29〜32、S0-1-34、S0-1-41）: 待ち受けを先に始め、接続不可は3秒ごとに再試行、28P01・SQL エラー・Error でない値は起動中止。`cause` と `AggregateError` を循環に強い形でたどる。文言は完全一致で、文のタイムアウト（57014）を再試行しない
- ログ（ADR 0006、S0-1-35）: 例外の中身を出さず、日本語の説明と `code` だけ。`errorCode` は英数字と `_` の code だけを出す
- テスト DB の保護（S0-3-09、S0-3-10、S0-3-12）: `resolveTestDatabaseUrl` の判定を pg-connection-string 2.14.1 の解析処理と突き合わせた。DB 名はパスから取り、問い合わせ文字列の `database` などでは上書きされないため、判定のすり抜けは見つからなかった。`globalSetup` と `createTestDb` の両方が接続前に呼ぶ
- スキーマ（data-model §2、S0-4-01〜05、S0-4-20〜23、S0-4-25）: 列・既定値・CHECK・部分ユニーク（LEAST/GREATEST、pending のみ）・インデックス・FK の CASCADE が data-model と一致。コンテナ内でコミット済みのマイグレーションの複製に対して `drizzle-kit generate` を実行し「No schema changes」（schema.ts と SQL・スナップショットが一致）を確認
- 無向 connections の a<b: シードは小文字の正規形 uuid を文字列で並べ替えて保存（PostgreSQL の uuid の比較順と一致）。自己ループは CHECK で同時に禁止
- シード（S0-4-06〜19、S0-4-24、S0-4-26、S0-4-15〜18）: 決定的な uuid（名前と固定シードのハッシュ、v4・バリアントのビット）、固定タグで主役と申請相手の条件を保証、TRUNCATE から投入まで1つのトランザクション、`SeedSummary` の5項目、CLI の日本語表示
- reset（S0-3-11）: public の業務5テーブルを名前で明示して TRUNCATE CASCADE、適用履歴は対象外。SQL は定数だけから組み立てており注入の余地なし
- 直列実行（S0-3-08）: `fileParallelism: false`
### 仕様整合（openapi と生成型）
- `servers` の `/api/v1` と `API_BASE_PATH`・web の `API_BASE` が一致
- 200 の本文 `{"status":"ok","db":"ok"}`、503・404・500 の `Error` 形式（code は大文字スネークケース）が openapi の記述と一致
- 生成型の利用（S0-2-04）: api の health と app、web の `fetchHealth`・`apiGet` が `@scb/shared` の `HealthResponse`・`ApiError` を import。手書きの重複定義なし。`gen:types` は api の scripts にあり、S0-2-01 のコマンドで動く
- `API_UNREACHABLE` は web 内部のコードで openapi に載せない（ADR 0005 どおり）
### 画面（UI 仕様 connection-status.md）
- 4状態と `data-state`、主文言の完全一致（`確認中…` の U+2026、`接続OK`、`APIに接続できません`）、空白だけの message は既定文言、`ApiClientError` 以外の例外も `api-error`
- `role="status"` の入れ物を常に描画、補足はエラー時だけ、アイコンは `aria-hidden`・`focusable="false"`、回転は `prefers-reduced-motion` で停止
- HTML の骨組み（`lang="ja"`、title、header／h1／span、main／section／h2、クラス名）が §1.1・§4.1・§5 と一致
- CSS の値はすべてトークン参照（`--status-*` は App.css 内の局所変数）。参照しているトークンが tokens.css にすべてあることを機械的に確認。tokens.css はデザイン確定後に変更されていない
- スマホ基準と `@media (min-width: 1024px)` の上書き（余白・文字・カード幅・影）が §4 の表どおり
- 非2xx で本文が空・テキストの時は `API_UNREACHABLE`（S0-1-36、S0-1-37）、fetch の失敗は status 0（S0-1-23）
### 設定・起動
- compose: 秘密の値は `${...}` 参照のみ、接続 URL にパスワードなし、`PORT` は 3000 固定、`:?` の日本語案内（S0-1-18）、名前付きボリューム5つ（S0-1-08）、api の healthcheck は node の fetch で 200 のみ healthy、`start_period` 120 秒
- Compose の最低版 v2.7.0 の根拠（開発 R1 で複数の版を実測）を確認。手元は v5.3.0
- ESLint は web の `.tsx` を含む全ファイルを対象にしていることを実機で確認（`eslint src` の対象一覧）。生成物の `openapi.d.ts` は対象外
- 追跡対象のコード・設定に認証情報らしき値（キー名の後ろの8文字以上の値、パスワード入りの接続 URL）が無いことを `git grep` で確認
- 確認のために一時的な検証ファイルを api の src に1つ作り、実行後すぐ削除した（`git status` は差分なし）。検証用の中継スクリプトは作業用の一時フォルダに置いた
