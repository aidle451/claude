# Sprint 0 開発 R1 Task 2〜5 報告

## 結論
- Task 2〜5 を計画の順に TDD で実装し、Task ごとに1回ずつ、計4回コミットした
- api のテストは 8ファイル・105件すべて合格、shared は 3件すべて合格。api・shared の型チェックはエラー0件
- 実機確認（health、DB の停止と復帰、DB 停止中の起動、認証失敗での起動中止、マイグレーションの適用ログ、シードの2回実行）はすべて期待どおり
- Lint は eslint の設定ファイルが Task 7 の範囲で未作成のため、まだ実行できない（ESLint が設定ファイル無しで終了する）

## コミット
| Task | ハッシュ | メッセージ |
|---|---|---|
| 2 | e4aba06 | feat(api): APIサーバーとヘルスチェックを追加 |
| 3 | 3d5b0a5 | feat(shared): OpenAPI仕様から型を生成する仕組みを追加 |
| 4 | 4cf309c | feat(db): ピア・タグ・つながり・申請のスキーマを追加 |
| 5 | cc34af5 | feat(db): デモ用ダミーデータの投入を追加 |

## Task 2: API の起動とヘルスチェック
### 変更ファイル（すべて新規）
- `packages/api/src/test/global-setup.ts`（最初に何もしない骨組みを作成。中身は Task 4 で実装）
- `packages/api/src/env.ts` … `loadEnv`、`type Env`。zod で検証。空文字は未設定扱い、PORT は 1〜65535 の整数（既定 3000）。エラー文は zod の既定文言を使わず、問題のあった変数名だけから日本語で組み立てる（値を含めないため）
- `packages/api/src/log.ts` … ログの共通処理。日本語の説明と code だけを出し、例外のメッセージ・スタックは出さない
- `packages/api/src/app.ts` … `createApp(deps)`、`type AppDeps`。`notFound` / `onError` で `NOT_FOUND` / `INTERNAL_ERROR` の Error 形式を返す。捕捉されない例外は日本語＋code だけログに出す
- `packages/api/src/routes/health.ts` … `makeCheckDb`、health のルート。checkDb の false・例外とも 503。checkDb の失敗はログに出さない（DB 停止中は healthcheck のたびに失敗し、ログがあふれるため）
- `packages/api/src/db/client.ts` … `createDb(url)`。`connectionTimeoutMillis` 2000、プールの `error` イベントを受け止めてプロセスが落ちないようにする
- `packages/api/src/index.ts` … 起動処理

### テスト結果
- 失敗の確認: 3ファイルとも import 解決で失敗（モジュール未定義）
- 実装後: env.test 14件、app.test 4件、health.test 9件の計27件合格

### 実機確認
- `docker compose up -d --build --wait api` → 約21秒で api が healthy
- `curl localhost:3000/api/v1/health` → `{"status":"ok","db":"ok"}`（200）
- 未定義のパス `/nothing` → `{"code":"NOT_FOUND","message":"指定されたAPIは存在しません"}`（404）
- `docker compose stop db` 後 → 503 `DB_UNAVAILABLE`、応答時間は約2.0秒（接続待ち2秒の設定どおり。5秒以内）。api コンテナは停止せず動き続けた
- `docker compose start db` 後 → 200 に戻った（api の再起動なし）
- DB 停止時、プールの切断が「データベースとの接続が切断されました（code: 57P01）」とログに出た。ログ中の接続 URL の件数は `grep -c` で0件

## Task 3: 仕様ファーストの型生成
### 変更ファイル
- 新規 `packages/shared/src/openapi.d.ts`（`npm run gen:types` で生成。改行は LF）
- 新規 `packages/shared/src/index.ts` … `paths`・`components`・`operations` の再公開と `HealthResponse`・`ApiError`
- 変更 `packages/api/src/routes/health.ts`、`packages/api/src/app.ts` … 応答の値を `HealthResponse` / `ApiError` で型付け
- `spec/openapi.yaml` は architect 作成済みのものを使い、変更していない

### テスト結果
- 失敗の確認: 3件中2件が `openapi.d.ts` の ENOENT で失敗
- 生成後: shared 3件合格。api・shared の型チェックはエラー0件
- 再生成忘れの検知: 仕様の Health に一時的にプロパティを足すと「生成済みの型が spec/openapi.yaml と一致している」が失敗。`git checkout` で元に戻し、再び3件合格・差分なしを確認

## Task 4: DB スキーマとマイグレーション
### 変更ファイル
- 新規 `packages/api/src/db/schema.ts` … 5テーブル。制約名は明示（Drizzle の check は名前が必須のため）。`tags` の (category, name) は data-model どおり UNIQUE 制約、pending の部分ユニークは LEAST/GREATEST の式インデックス
- 新規 `packages/api/drizzle.config.ts`（出力先 `../../db/migrations`。generate は DB に接続しないので接続情報は持たない）
- 新規 `db/migrations/0000_init.sql` と `db/migrations/meta/`（`drizzle-kit generate --name init` で生成。生成された SQL は手直し不要だった。部分ユニークも意図どおり `CREATE UNIQUE INDEX ... (LEAST(...), GREATEST(...)) WHERE status = 'pending'` で出た）
- 新規 `packages/api/src/db/migrate.ts` … `runMigrations`、`isConnectionError`（code と、pg が code を付けない3つの文言の完全一致。cause と AggregateError の errors を、一度見たものを飛ばしながらたどる）
- 新規 `packages/api/src/db/migrate-on-startup.ts` … 起動時の適用。接続できない間は3秒ごとに再試行、それ以外は日本語ログ（28P01 なら「データベースの認証に失敗したため起動を中止します」）と code を出して終了コード1
- 新規 `packages/api/src/db/migrate-cli.ts` … `npm run db:migrate`
- 新規 `packages/api/src/db/truncate.ts` … 業務5テーブルを名前で明示して TRUNCATE（テストの reset とシードで共用）
- 新規 `packages/api/src/test/db.ts` … `resolveTestDatabaseUrl`、`createTestDb`
- 変更 `packages/api/src/test/global-setup.ts` … テスト DB へのマイグレーション適用
- 変更 `packages/api/src/db/client.ts`（schema を渡す）、`packages/api/src/index.ts`（待ち受けを先に始めてから起動時の適用。完了まで health は 503）
- 変更 `packages/api/src/env.ts` … 検証エラー専用の `EnvError` を追加（CLI で「値を含まないのでそのまま出してよいエラー」かを判定するため）
- 変更 `packages/api/src/log.ts` … code を cause までたどって探す（下記の実機確認で必要と分かった）
- 変更 `tsconfig.base.json` … 「添字アクセスを未定義の可能性ありとみなす」設定（noUncheckedIndexedAccess）を外した（疑義1）

### テスト結果
- 失敗の確認: schema.test・migrate.test・test/db.test の3ファイルとも import 解決で失敗
- 実装後: Task 2〜4 の6ファイル・85件合格

### 実機確認
- `docker compose restart api` 後のログ: 「API サーバーを起動しました（ポート 3000）」「マイグレーションを適用しました（適用済みのものは飛ばしました）」、health 200。開発 DB に5テーブル、`drizzle.__drizzle_migrations` に1件
- DB 停止中に api を再起動: health は 503、コンテナは `health: starting` のまま動き続け、ログに「データベースに接続できないため、3秒後にマイグレーションを再試行します」が繰り返し出た。DB を起動すると「マイグレーションを適用しました」が出て 200 に戻った
- 観察: DB 停止中に届く例外を一時スクリプトで調べたところ、Drizzle の `DrizzleQueryError` → pg-pool の「Connection terminated due to connection timeout」→ pg の「Connection terminated unexpectedly」と cause で包まれていた（code はどれにも無い）。`isConnectionError` は cause をたどって true になり、再試行の分岐が正しく働いている。一時スクリプトは削除済み
- 認証失敗: `docker compose run --rm -T --no-deps -e PGPASSWORD=x api npm start`（8文字未満の仮の値）→「データベースの認証に失敗したため起動を中止します（code: 28P01）」を出して終了コード1。28P01 も Drizzle の例外の cause に入っていたため、当初の code の取り出し（最上位だけを見る）では一般の「マイグレーションに失敗しました」になるところだった。`log.ts` の code の取り出しを cause までたどるように直してから確認した
- `npm run db:migrate` → 「マイグレーションを適用しました」
- ログ中の接続 URL の件数は `grep -c` で0件

## Task 5: ダミーデータ投入
### 変更ファイル（すべて新規。truncate.ts のみ変更）
- `packages/api/src/db/seed-catalog.ts` … 固定値（5サブネット、サブネットごとの6タグ＝計30、各サブネット10人の名前、所属、地域、主役と申請相手の名前）
- `packages/api/src/db/seed-data.ts` … `buildSeedData`、`SeedData`・`SeedPeer`・`SeedTag`
- `packages/api/src/db/seed.ts` … `seed(db)`、`SeedSummary`。TRUNCATE から投入までを1トランザクションで行う
- `packages/api/src/db/seed-cli.ts` … `npm run db:seed`。件数を日本語で表示
- 変更 `packages/api/src/db/truncate.ts` … トランザクションでも使えるよう、引数の型を「execute を持つもの」にした

### データの作り方
- タグ: 各サブネットに「らしい」6タグ（思い・技術・活動を2つずつ）。ピアは自分のサブネットの6タグから3〜5個、4割の確率で他サブネットのタグを1個足す（3〜6個）。乱数は固定シード（mulberry32）
- つながり: サブネット内は輪（隣どうし）を必ず結び、3つ先・4つ先を乱数で結ぶ。2つ先・5つ先は結ばないので、主役（IT の位置0）と申請相手（IT の位置2）は未接続で最短2ホップ、主役と IT の位置5は未接続になる。サブネット間は各サブネットの位置0（横ぐし役）どうしと、位置5どうしの一部
- 主役 `山田 太郎` は他の4サブネットの横ぐし役とつながる。構造上、3ホップ以内が26人以上になる
- 主役と `佐藤 花子` のタグは固定し、共通タグを2つ（技術で社会課題を解きたい、データ分析）にした
- 主役宛の pending 3件の送り手は、IT の位置5と、他サブネットの位置0以外の2人（主役とつながらない位置）
- id: 計画・設計の「固定シードの乱数から作る」を、「固定シードの文字列と名前の SHA-256 から作る」で実現した。バージョン4・バリアントのビットを立てた小文字の正規形。乱数の消費順に依存しないので、ピアやタグを足しても既存の id が変わらない（疑義3）
- 実際の値: つながり103本（サブネット間10本）、ピアのタグ208件、似ている度0.5以上が44本・0.2以下が18本、つながり数は最小2・最大8、主役からの1/2/3ホップは 7/21/19 人

### テスト結果
- 失敗の確認: seed-data.test・seed.test とも import 解決で失敗
- 実装後: 20件合格（初回で合格）

### 実機確認
- `docker compose exec api npm run db:seed` を2回 → 2回とも「ダミーデータを投入しました／ピア: 50人／タグ: 30個／ピアのタグ: 208件／つながり: 103本／承認待ちの申請: 3件」
- 開発 DB の件数を psql で確認 → 50 / 30 / 208 / 103 / 3（表示と一致）

## 最終確認（全 Task 後）
- `docker compose run --rm -T api npm test` → 8ファイル・105件合格
- `npm run typecheck`（api）→ エラー0件、`npm run typecheck -w @scb/shared` → エラー0件
- `npm test -w @scb/shared` → 3件合格
- `npm run lint`（api）→ 実行不可（eslint の設定ファイルが未作成。Task 7 で作る）
- 改行コード: `git ls-files --eol` で作業ツリーが LF でないのは、Task 1 で報告済みの環境変数の雛形ファイル1件のみ
- db・api は起動したまま。開発 DB にはシード投入済み

## 疑義・残課題
1. `tsconfig.base.json` から noUncheckedIndexedAccess を外した。tester のテスト（schema.test・test/db.test・seed.test など）が `rows[0].n` や配列の分割代入を、この設定なしの前提で書いており、型チェックが12件ほど失敗したため。計画の制約は `strict: true` のみで、この設定は Task 1 で私が独自に足したもの。テストを変えずに型チェックを通すため外した。厳しい設定に戻したい場合は、テスト側の修正が必要（tester の判断）
2. `docker compose restart api` のたびに、旧プロセスの停止時に npm が「Lifecycle script `dev` failed ... signal SIGTERM」をログに出す。npm が子プロセスのシグナル終了をエラー表示するためで、動作には影響しない。気になる場合は、compose の command を npm を介さず tsx を直接起動する形にするか、`init: true` を付けるなどで対処できる（Task 7 またはレビューで判断）
3. シードの id は「固定シードの乱数」ではなく「固定シードの文字列＋名前のハッシュ」で作った。決定的で、形式（小文字の uuid 正規形、v4 のビット）も満たす。乱数の消費順に依存せず、データを足しても既存の id が変わらない利点がある。data-model §4.4 の文言（「固定シードの乱数から作る」）と表現が少し違うため、architect に文言の調整を依頼したい
4. 起動時の再試行の間隔は3秒固定（`MIGRATION_RETRY_MS`）。DB 停止中は接続待ち2秒＋3秒で約5秒ごとにログが1行出る。長時間止めるとログが増えるが、Sprint 0 では許容とした
5. health の checkDb が失敗した理由はログに出していない（DB 停止中は3秒ごとの healthcheck のたびに出てしまうため）。ADR では決まっていない点なので、必要ならレビューで判断してほしい
6. `start_period: 120s`・`interval: 3s` の healthcheck で、`up --wait` は約21秒で戻った（マイグレーション込み）。現状の値で足りている
7. 自動テストで覆っていない実装: `migrate-on-startup.ts`（再試行と起動中止の分岐）と `seed-cli.ts`・`migrate-cli.ts` の表示。今回は実機で確認した。自動テストが必要なら tester に依頼したい（`startMigrations` は run・exit・待ち時間を注入できる形にしてある）
8. Lint は Task 7 まで実行できない。Task 7 で設定ファイルを作った後、Task 2〜5 のコードも含めて警告ゼロを確認する
