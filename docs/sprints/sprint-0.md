# Sprint 0：開発基盤

- 状態: 完了（2026-10-25 機能レビュー承認）
- ブランチ: `sprint/0`
- 実装計画: `docs/superpowers/plans/2026-10-24-sprint0-kiban.md`

## スプリントゴール
`docker compose up` だけで db / api / web が起動し、仕様→型生成・テスト・Lint・ダミーデータ投入が Docker 内で行える。

## 対象ストーリー
| ID | ストーリー | タスク |
|---|---|---|
| S0-1 | `docker compose up` だけで環境が立ち上がる | Task 1, 2, 4（起動時のマイグレーション）, 6 |
| S0-2 | 仕様から型を生成できる | Task 3 |
| S0-3 | テスト・Lint を Docker 内で実行できる | Task 4（テスト DB）, 7 |
| S0-4 | ダミーデータを投入できる | Task 4, 5 |

## 受入条件
- 形式: 【前提】→【操作】→【期待結果】
- 種別: 「自動」= Vitest でテスト化する／「手動」= コマンドで確認する（tester が実行してよい）／「人」= `.env` に触れる、またはコマンドに `.env` という文字列を含むため人が確認する（社内フックで止まるため AI は実行しない。ADR 0006）
- テスト名は実装計画どおりストーリーID で始める（例 `S0-1: DBに接続できればhealthは200でstatus ok`）。対応を追えるよう、末尾に受入条件ID（例 `（S0-1-07）`）を付けてよい
- 関連: `spec/openapi.yaml`、`docs/design/data-model.md`、ADR 0001〜0006
- 起動手順は `docker compose up -d --build --wait`（api が healthy＝マイグレーション完了まで待つ。ADR 0004）。「起動済み」はこの手順が終了コード0で戻った状態を指す
- 秘密情報の値を表示するコマンド（`cat .env`、`docker compose config`、コンテナ内の `env` 等）は、どの確認手順でも使わない。ログの確認は `grep -c` で件数だけを見る（ADR 0006）
- 終了コードの確認と `grep -c` による件数の確認は、別の手順（別の実行）で行う。`grep -c` は該当0件で終了コード1を返し、パイプ全体の終了コードも grep のものになるため、同じ実行で両方を確かめない

### S0-1 `docker compose up` だけで環境が立ち上がる

#### 環境変数と起動（Task 1）
| ID | 種別 | 前提 → 操作 → 期待結果 |
|---|---|---|
| S0-1-01 | 人 | `.env` が無い → `sh scripts/init-env.sh` → 終了コード0。`.env` が作成される。標準出力・標準エラーに生成値（16進48文字の文字列）が現れない |
| S0-1-02 | 人 | S0-1-01 の後、`stat -c %Y .env` と `sha256sum .env` の結果を記録 → もう一度 `sh scripts/init-env.sh` → 終了コード0。`stat -c %Y .env`（秒単位の更新時刻）と `sha256sum .env` がどちらも記録と同じ（上書きしない） |
| S0-1-03 | 人 | S0-1-01 の後 → 人が `.env` を開く → `POSTGRES_PASSWORD` と `SESSION_SECRET` が16進48文字、`POSTGRES_USER`=`scb`、`POSTGRES_DB`=`scb`、`DATABASE_URL` と `TEST_DATABASE_URL` は空（compose が組み立てる。ADR 0006）。`PORT` のキーは無い（compose で 3000 に固定。ADR 0006） |
| S0-1-04 | 人 | リポジトリ → `.env.example` のコメント・空行以外の行がちょうど6行で、キーは `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `DATABASE_URL`, `TEST_DATABASE_URL`, `SESSION_SECRET`、すべて `キー=` の形で値が空。`PORT` は含まない |
| S0-1-05 | 手動 | `.env` 作成済み → `docker compose down -v && docker compose up -d --build --wait` → 終了コード0。`docker compose ps -a` で db・api が healthy、deps が終了コード0で終了、web が running。npm install・マイグレーション実行などの追加の手作業は不要。実施時の `docker compose version` を記録し、README に書いた Compose の最低バージョン以上であること（ADR 0002） |
| S0-1-06 | 手動 | S0-1-05 の後 → `docker compose exec db psql -U scb -lqt \| cut -d'\|' -f1 \| grep -w scb_test` → `scb_test` が出る |
| S0-1-07 | 手動 | S0-1-05 の後（シード前）→ `docker compose exec db psql -U scb -d scb -c '\dt'` → peers / tags / peer_tags / connection_requests / connections の5テーブルがある（起動時の自動マイグレーション） |
| S0-1-08 | 手動 | S0-1-05 の後 → `docker compose config --volumes` に `pgdata`, `node_modules`, `api_node_modules`, `web_node_modules`, `shared_node_modules` の5つがあり、`docker volume ls` に同じ5つがプロジェクト名の接頭辞付き（`<プロジェクト名>_pgdata` など。既定はディレクトリ名）である（ADR 0002） |

#### API とヘルスチェック（Task 2）
| ID | 種別 | 前提 → 操作 → 期待結果 |
|---|---|---|
| S0-1-09 | 自動 | `createApp({ checkDb: async () => true })` → `GET /api/v1/health` → 200、`Content-Type` が `application/json` で始まる（`; charset=UTF-8` 等が続いてよい）、本文がちょうど `{"status":"ok","db":"ok"}` |
| S0-1-10 | 自動 | `checkDb` が `false` を返す → `GET /api/v1/health` → 503、本文がちょうど `{"code":"DB_UNAVAILABLE","message":"データベースに接続できません"}` |
| S0-1-11 | 自動 | `checkDb` が例外を投げる → `GET /api/v1/health` → S0-1-10 と同じ 503 応答（500 にならない） |
| S0-1-12 | 自動 | `loadEnv({ SESSION_SECRET: 'x' })` → 例外。メッセージは日本語で `DATABASE_URL` を含む |
| S0-1-13 | 自動 | `loadEnv({})` → 例外。メッセージに `DATABASE_URL` と `SESSION_SECRET` の両方を含む（不足変数をまとめて示す） |
| S0-1-14 | 自動 | `loadEnv({ DATABASE_URL: 'postgres://x', SESSION_SECRET: 'x' })` → `PORT` が数値の 3000 |
| S0-1-39 | 自動 | `loadEnv({ DATABASE_URL: 'postgres://x', SESSION_SECRET: 'x', PORT: '' })` → 例外にならず `PORT` が数値の 3000（空文字は未設定扱い） |
| S0-1-40 | 自動 | `loadEnv({ DATABASE_URL: 'postgres://x', SESSION_SECRET: 'x', PORT: 'abc' })` → 例外。メッセージは日本語で `PORT` を含み、値 `abc` を含まない |
| S0-1-33 | 自動 | `loadEnv({ DATABASE_URL: '', SESSION_SECRET: '' })` → 例外。メッセージに `DATABASE_URL` と `SESSION_SECRET` の両方を含む（空文字は未設定扱い。ADR 0006） |
| S0-1-42 | 自動 | `createApp({ checkDb: async () => true })` → `GET /api/v1/unknown` → 404、`Content-Type` が `application/json` で始まり、本文がちょうど `{"code":"NOT_FOUND","message":"指定されたAPIは存在しません"}` |
| S0-1-43 | 自動 | `createApp(...)` で作ったアプリに、テスト内で例外を投げるルート（例 `GET /api/v1/test-throw`）を追加 → そのパスを要求 → 500、`Content-Type` が `application/json` で始まり、本文がちょうど `{"code":"INTERNAL_ERROR","message":"サーバーでエラーが発生しました"}`（例外のメッセージを本文に含めない） |
| S0-1-44 | 自動 | `makeCheckDb({ isMigrated, ping })` で作った関数を呼ぶ → (1) `isMigrated` が false なら false（`ping` は呼ばれない）、(2) `isMigrated` が true で `ping` が例外を投げたら false（例外を外に出さない）、(3) `isMigrated` が true で `ping` が成功したら true（ADR 0005） |
| S0-1-15 | 手動 | 起動済み → `curl -i http://localhost:3000/api/v1/health` と `curl -i http://localhost:5173/api/v1/health`（Vite プロキシ経由）→ どちらも 200 で本文 `{"status":"ok","db":"ok"}` |
| S0-1-16 | 手動 | 起動済み → `docker compose stop db` → health が5秒以内に 503（S0-1-10 の本文）を返し（接続待ちタイムアウト2秒。ADR 0005）、api コンテナは running のまま → `docker compose start db` → 30秒以内に 200 に戻る。この間 api の再起動回数（`docker inspect -f '{{.RestartCount}}'`）が増えない |
| S0-1-17 | 手動 | 起動済み → `docker compose stop db && docker compose restart api`（DB より先に api が起動した状態）→ api はクラッシュせず health が 503 → `docker compose start db` → 30秒以内に 200（マイグレーションの再試行が完了。ADR 0004） |
| S0-1-18 | 人 | 中身が空のファイルを env ファイルに指定 → `docker compose --env-file <空ファイル> config --services` → 終了コードが0以外。メッセージに不足した変数名（`POSTGRES_` で始まる名前）と `init-env.sh` を含む日本語の案内が出る（`${変数名:?メッセージ}`。前に `scripts/` が付くかは問わない。ADR 0006） |
| S0-1-19 | 人 | 停止済み（`docker compose down`。ボリュームは残す）→ 人が `.env` を一時的に別名へ退避 → `docker compose up -d` → 終了コードが0以外で、どのサービスも起動しない（`docker compose ps -a` が空）。`.env` が無いことが分かるメッセージが出る（compose 標準の文言でもよい）→ `.env` を戻して `docker compose up -d --build --wait` → 終了コード0で起動する |

#### 起動時のマイグレーションと失敗の判定（Task 4、ADR 0004）
| ID | 種別 | 前提 → 操作 → 期待結果 |
|---|---|---|
| S0-1-29 | 自動 | `code` が `ECONNREFUSED`・`ENOTFOUND`・`EAI_AGAIN` の Error → `isConnectionError` → それぞれ true |
| S0-1-30 | 自動 | SQLSTATE `57P03` の Error（`code: '57P03'`）、pg のプールの取得待ちタイムアウトの Error、pg のクライアントの接続タイムアウトの Error（2種類の文言はどちらも導入した pg の版の実際の文言で作る）→ `isConnectionError` → すべて true |
| S0-1-41 | 自動 | SQLSTATE `57P01`（管理者による停止）の Error と、pg が接続断で投げる「Connection terminated unexpectedly」の Error（導入した pg の版の実際の文言で作る）→ `isConnectionError` → どちらも true（マイグレーション中に DB が停止しても再試行する） |
| S0-1-31 | 自動 | `cause` に `code: 'ECONNREFUSED'` の Error を持つ Error、および `errors` に `code: 'ECONNREFUSED'` の Error を含む `AggregateError` → `isConnectionError` → どちらも true |
| S0-1-32 | 自動 | SQLSTATE `28P01`（認証失敗）の Error、SQLSTATE `42P01`（SQL エラー）の Error、`code` の無い Error、`'x'`、`undefined`、`null` → `isConnectionError` → すべて false（例外を投げない） |
| S0-1-34 | 手動 | 起動済み → 認証に失敗する設定で api の起動処理を watch なしで1回実行する。手順は2回に分ける（終了コードと件数を同じ実行で確かめない）。(1) `docker compose run --rm --no-deps -e PGPASSWORD=x api npm start`（作業ディレクトリが `/app/packages/api` なので api のワークスペースの `start` が動く。ADR 0002）→ 10秒以内に終了コード0以外で終了し（再試行しない）、出力に日本語の起動中止メッセージと `28P01` がある。(2) 同じコマンドに `2>&1 \| grep -c 'postgres://'` を付けて再実行 → 表示される件数が `0`（この実行の終了コードは見ない） |

#### Web の接続表示（Task 6）
| ID | 種別 | 前提 → 操作 → 期待結果 |
|---|---|---|
| S0-1-20 | 自動 | health の応答待ち → 画面 → 「確認中…」を表示 |
| S0-1-21 | 自動 | health が 200 → 画面 → 「接続OK」を表示 |
| S0-1-22 | 自動 | health が 503（`DB_UNAVAILABLE`）→ 画面 → 応答の message「データベースに接続できません」を表示 |
| S0-1-23 | 自動 | fetch が reject（API に届かない）→ `apiGet` は `ApiClientError`（`status`=0、`code`=`API_UNREACHABLE`、`message`=「APIに接続できません」）を throw し、画面は「APIに接続できません」を表示 |
| S0-1-24 | 自動 | 画面 → ヘッダーに「SCB つながりマップ」と「デモモード」を表示 |
| S0-1-25 | 自動 | `apiGet` が非2xx（503 と `Error` 本文）を受け取る → `ApiClientError` を throw し、`status`=503、`code`=`DB_UNAVAILABLE`、`message`=「データベースに接続できません」 |
| S0-1-36 | 自動 | fetch が 503・本文が空の応答を返す → `apiGet` は `ApiClientError`（`status`=503、`code`=`API_UNREACHABLE`、`message`=「APIに接続できません」）を throw し（`SyntaxError` を外に出さない）、画面は「APIに接続できません」を表示（「確認中…」のまま止まらない） |
| S0-1-37 | 自動 | fetch が 500・`Content-Type: text/plain`・本文がテキストの応答を返す → S0-1-36 と同じ（`status`=500、`code`=`API_UNREACHABLE`、画面は「APIに接続できません」） |
| S0-1-26 | 手動 | 起動済み → ブラウザで http://localhost:5173 → 「接続OK」。DB 停止中に再読み込みで「データベースに接続できません」、DB 再開後の再読み込みで「接続OK」。`packages/web/src/App.tsx` の文言を変えると再起動なしで反映される |
| S0-1-38 | 手動 | 起動済み → `docker compose stop api` → ブラウザで http://localhost:5173 を再読み込み → 「APIに接続できません」を表示（空のメッセージや「確認中…」のままにならない）→ `docker compose start api` で api が healthy に戻った後に再読み込み → 「接続OK」 |

#### 秘密情報（Task 1）
| ID | 種別 | 前提 → 操作 → 期待結果 |
|---|---|---|
| S0-1-27 | 人 | リポジトリ → `git ls-files .env` が空で、`git check-ignore .env` が `.env` を返す（`.env.example` のみコミット） |
| S0-1-28 | 手動 | リポジトリ → 追跡対象ファイルを `git grep` で検索（追跡対象外のファイルは検索されない）→ CLAUDE.md「禁止・注意」の基準（password / secret / token / key の後ろに8文字以上の値、パスワード入りの接続URL）に該当する値がない。`docker-compose.yml` の `POSTGRES_PASSWORD`・`PGPASSWORD`・`SESSION_SECRET` は `${...}` 参照のみで、接続 URL（`DATABASE_URL`・`TEST_DATABASE_URL`）は `postgres://${POSTGRES_USER}@db:5432/...` の形でパスワードを含まない（ADR 0006） |
| S0-1-35 | 手動 | S0-1-16・S0-1-17 の後 → `docker compose logs api 2>&1 \| grep -c 'postgres://'` → `0`（DB 停止・再試行・復帰のログに接続 URL が出ない） |

### S0-2 仕様から型を生成できる
| ID | 種別 | 前提 → 操作 → 期待結果 |
|---|---|---|
| S0-2-01 | 手動 | 起動済み → `docker compose exec api npm run gen:types` → 終了コード0。`packages/shared/src/openapi.d.ts` に `/health` の paths と `Health`・`Error` の schemas の型がある |
| S0-2-02 | 自動 | 生成物が最新 → `docker compose exec api npm test -w @scb/shared` → 「S0-2: 生成済みの型が spec/openapi.yaml と一致している」が成功（改行コードとヘッダコメントの違いは無視。ADR 0001） |
| S0-2-03 | 手動 | `spec/openapi.yaml` の `Health` に一時的にプロパティを追加し `gen:types` を実行しない → S0-2-02 のテストを実行 → 失敗し、メッセージに `gen:types` の実行を促す文言がある → 追加を元に戻す → 成功 |
| S0-2-04 | 手動 | リポジトリ → `@scb/shared` が `paths`, `components`, `HealthResponse`, `ApiError` を公開し、api の health ルートと web の `fetchHealth`・`apiGet` がこれを import している。`Health`・`Error` 相当の型を手書きで重複定義していない |
| S0-2-05 | 手動 | 起動済み → `docker compose exec api npm run typecheck` と `docker compose exec web npm run typecheck` → どちらも終了コード0 |

### S0-3 テスト・Lint を Docker 内で実行できる
| ID | 種別 | 前提 → 操作 → 期待結果 |
|---|---|---|
| S0-3-01 | 手動 | 起動済み → 実装計画 Task 7 Step 1 のコマンド列（api の lint・typecheck・test、shared の test、web の lint・typecheck・test）→ すべて終了コード0。Lint は `eslint src --max-warnings 0` で実行するため、終了コード0が「警告0件」を意味する |
| S0-3-02 | 手動 | Lint 違反（例: 未使用変数）をわざと1件入れる → `docker compose exec api npm run lint` → 終了コードが0以外。戻すと0 |
| S0-3-03 | 手動 | 起動済み → `docker compose exec db psql -U scb -d scb_test -c 'DROP SCHEMA IF EXISTS drizzle CASCADE; DROP SCHEMA public CASCADE; CREATE SCHEMA public;'` で `scb_test` を空にする → `docker compose exec api npm test` → 終了コード0（`globalSetup` がマイグレーションを適用してからテストが走る）。その後 `docker compose exec db psql -U scb -d scb_test -c '\dt'` に業務5テーブルがある |
| S0-3-04 | 手動 | `db:seed` 済みの開発 DB `scb` の peers 件数を記録 → `docker compose exec api npm test` → `scb` の件数が変わらない（テストは `scb_test` だけを使う） |
| S0-3-05 | 手動 | リポジトリ → `.gitattributes` に `* text=auto eol=lf` があり、`git ls-files --eol \| grep -v "w/lf" \| grep -v "w/-"` の出力が空（ADR 0003） |
| S0-3-06 | 手動 | `docker compose down -v && docker compose up -d --build --wait && docker compose exec api npm run db:seed && curl -s localhost:3000/api/v1/health` → 全体が終了コード0で、最後に `{"status":"ok","db":"ok"}`。web で「接続OK」（ゼロからの再現。`.env` は作成済みのものを使う） |
| S0-3-07 | 手動 | リポジトリ → Sprint 0 で追加したテストのテスト名がすべてストーリーID（`S0-1:` 〜 `S0-4:`）を含む |
| S0-3-08 | 手動 | 起動済み。api の `vitest.config.ts` が `fileParallelism: false`（DB を使うテストファイルを直列で実行する。ADR 0004）→ `docker compose exec api npm test && docker compose exec api npm test`（2回連続）→ どちらも終了コード0（適用履歴が残り、2回目の `globalSetup` がマイグレーションを再実行して失敗しない） |
| S0-3-09 | 手動 | `db:seed` 済みの `scb` の peers 件数を記録 → (1) `docker compose exec -e TEST_DATABASE_URL= api npm test`（空文字＝未設定扱い）→ 終了コード0以外。出力に `TEST_DATABASE_URL` を含む日本語エラーがある。(2) 同じコマンドに `2>&1 \| grep -c 'postgres://'` を付けて再実行 → 表示される件数が `0`（この実行の終了コードは見ない）。(3) `scb` の件数が記録と同じ |
| S0-3-10 | 手動 | `db:seed` 済みの `scb` の peers 件数を記録 → (1) `docker compose exec api sh -c 'TEST_DATABASE_URL="$DATABASE_URL" npm test'`（開発 DB と同じ URL。DB 名が `_test` で終わらない）→ 終了コード0以外。出力に `TEST_DATABASE_URL` を含む日本語エラーがある。(2) 同じコマンドに `2>&1 \| grep -c 'postgres://'` を付けて再実行 → 表示される件数が `0`（この実行の終了コードは見ない）。(3) `scb` の件数が記録と同じ |
| S0-3-11 | 自動 | `scb_test` にマイグレーション適用済み、業務テーブルにデータあり → `createTestDb()` の `reset()` → 業務5テーブルがすべて0件で、`drizzle.__drizzle_migrations` の件数が `reset()` 前と同じ |
| S0-3-12 | 自動 | `resolveTestDatabaseUrl(source)`（DB 不要の純関数。ADR 0004）→ (1) `TEST_DATABASE_URL` が未設定・空文字・URL として解析できない値（例 `'x'`）・DB 名が `_test` で終わらない URL（`postgres://scb@db:5432/scb`、`postgres://scb@db:5432/scb?sslmode=disable`、`postgres://scb@DB:5432/scb`）・`DATABASE_URL` と同じ文字列（2つとも `postgres://scb@db:5432/scb_test`）→ いずれも例外。メッセージは日本語で `TEST_DATABASE_URL` を含み、`postgres://` を含まない。(2) `postgres://scb@db:5432/scb_test` と `postgres://scb@db:5432/scb_test?sslmode=disable` → 例外にならず、渡した値をそのまま返す |

### S0-4 ダミーデータを投入できる

#### スキーマ制約（Task 4、`scb_test` に対して実行）
| ID | 種別 | 前提 → 操作 → 期待結果 |
|---|---|---|
| S0-4-01 | 自動 | ピア2人（id を小文字の正規形にそろえて文字列比較し、小さい方を a、大きい方を b とする。data-model §2.5）→ connections に `(peer_a=b, peer_b=a)` を insert → 拒否される。同じピア同士（a, a）も拒否される |
| S0-4-02 | 自動 | a→b の pending 申請がある → a→b の pending をもう1件 insert → 拒否される |
| S0-4-25 | 自動 | a→b の pending 申請がある → b→a の pending を insert → 拒否される（2人の間の pending は向きを問わず最大1件。data-model §2.4） |
| S0-4-03 | 自動 | a→b の申請が declined → a→b の pending を insert → 成功する。続けて b→a の申請（`status='declined'`、`responded_at` あり）を insert → 成功する（pending 以外は件数を制限しない） |
| S0-4-04 | 自動 | → tags に `category='other'` を insert → 拒否される |
| S0-4-05 | 自動 | 同じ category・同じ name のタグがある → もう1件 insert → 拒否される |
| S0-4-20 | 自動 | → connection_requests に `status='unknown'` を insert → 拒否される |
| S0-4-21 | 自動 | → connection_requests に `from_peer_id` と `to_peer_id` が同じ申請を insert → 拒否される |
| S0-4-22 | 自動 | → connection_requests に `status='pending'` かつ `responded_at` が NULL でない行、`status='accepted'` かつ `responded_at` が NULL の行をそれぞれ insert → どちらも拒否される。`status='accepted'` かつ `responded_at` ありは成功する |
| S0-4-23 | 自動 | → peers に `name=''` の行、peers に `subnet=''` の行、tags に `name=''` の行をそれぞれ insert → すべて拒否される |

#### シードデータの内容（Task 5、`buildSeedData()` の純関数テスト）
| ID | 種別 | 前提 → 操作 → 期待結果 |
|---|---|---|
| S0-4-06 | 自動 | → `buildSeedData()` → ピア50人、タグ30個（thought / skill / activity 各10） |
| S0-4-07 | 自動 | → 全ピアのタグ数が3以上6以下 |
| S0-4-08 | 自動 | → `subnets` がちょうど `熊本ヴォルターズ`, `日本の自治体`, `IT`, `パブリック`, `トライアル` の5つで、全ピアの subnet がこのいずれか、各サブネットのピアが5人以上 |
| S0-4-09 | 自動 | → つながりが60本以上。自己ループがなく、向きを無視して同じ組の重複がない |
| S0-4-10 | 自動 | → サブネットが異なる2人のつながりが5本以上 |
| S0-4-11 | 自動 | → `山田 太郎` が存在し、`山田 太郎` 宛の pending 申請がちょうど3件。送り手3人は互いに異なり、いずれも `山田 太郎` とつながっていない |
| S0-4-12 | 自動 | → つながりをたどって `山田 太郎` から3ホップ以内のピア（本人を除く）が20人以上 |
| S0-4-13 | 自動 | → `buildSeedData()` を2回呼ぶ → 深い比較で等しい（ピア・タグの id を含む） |
| S0-4-26 | 自動 | → `buildSeedData()` のピア50人とタグ30個の id → すべて小文字・ハイフン付きの uuid 正規形（`^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`）に一致し、80個すべて異なる |
| S0-4-14 | 自動 | → ピア名が全員異なり、タグ名が30個すべて異なる（種別をまたいでも重複しない）。つながり・申請・ピアのタグが参照する名前・タグがすべて存在する |
| S0-4-19 | 自動 | → `佐藤 花子` が存在し、`山田 太郎` とつながっておらず、つながりをたどった最短距離がちょうど2ホップ、`山田 太郎` との共通タグが2つ以上。`山田 太郎` と `佐藤 花子` の間にどちら向きの申請もない（Sprint 4 のデモで相互申請の自動成立が起きないようにする） |
| S0-4-24 | 自動 | → つながっている2人のタグ集合の Jaccard 係数（共通タグ数 ÷ 和集合のタグ数）を全つながりで計算 → 0.5 以上のつながりが1本以上、0.2 以下のつながりが1本以上ある（似ている度の濃淡） |

#### 投入（Task 5、`scb_test` に対して実行）
| ID | 種別 | 前提 → 操作 → 期待結果 |
|---|---|---|
| S0-4-15 | 自動 | 空の DB → `seed(db)` → 戻り値の `SeedSummary` の各項目が DB の実件数（peers, tags, peer_tags, connections, status='pending' の connection_requests）と一致し、peers=50、tags=30、pendingRequests=3 |
| S0-4-16 | 自動 | `seed(db)` 実行済み → もう一度 `seed(db)` → エラーにならず、各テーブルの件数、ピア名の集合、つながりの組（名前で比較）、pending 申請の組（名前で比較）が1回目と同じ。名前ごとのピアの id とタグの id も1回目と同じで、`buildSeedData()` の id と一致する |
| S0-4-17 | 手動 | 起動済み → `docker compose exec api npm run db:seed` → 終了コード0。標準出力に peers・tags・peerTags・connections・pendingRequests の5項目の件数が日本語で表示される |
| S0-4-18 | 手動 | S0-4-17 の後 → もう一度 `db:seed` → 終了コード0で、表示される件数が1回目と同じ |

### 実装計画 Review Focus と受入条件の対応
| # | Review Focus | 受入条件 |
|---|---|---|
| 1 | Windows で checkout したファイルの改行が CRLF | S0-3-05 |
| 2 | DB 起動前に api が起動 → クラッシュせず 503、DB 復帰後は 200 | S0-1-10, S0-1-11, S0-1-16, S0-1-17, S0-1-29〜S0-1-32, S0-1-34, S0-1-41, S0-1-44 |
| 3 | `.env` 未作成・変数不足 → 不足変数名を含む日本語エラーで停止 | S0-1-12, S0-1-13, S0-1-33, S0-1-39, S0-1-40, S0-1-18, S0-1-19, S0-3-09, S0-3-10, S0-3-12 |
| 4 | シードを2回実行 → 重複エラーにならず、同じ件数・同じ内容に戻る | S0-4-13, S0-4-16, S0-4-18 |
| 5 | 仕様を変えたのに型を再生成し忘れ → テストで検知 | S0-2-02, S0-2-03 |

### 機能レビュー会のデモ項目と受入条件の対応
| # | 見せること | 受入条件 |
|---|---|---|
| D-1 | `docker compose down -v && docker compose up -d --build --wait` だけで起動する | S0-1-05, S0-1-07, S0-3-06 |
| D-2 | `db:seed` でダミーデータ（50人・30タグ・5サブネット）が入り、サマリ表示と DB の中身（サブネット別人数、山田 太郎宛の申請3件）を確認できる | S0-4-06, S0-4-08, S0-4-11, S0-4-17 |
| D-3 | http://localhost:5173 に「接続OK」。DB を止めると「データベースに接続できません」、再開で復帰 | S0-1-16, S0-1-26, S0-1-38 |
| D-4 | `spec/openapi.yaml` を変えると型の再生成忘れをテストが検知する | S0-2-03 |
| D-5 | 全テスト・Lint がグリーン | S0-3-01 |

### 開発 R2 で追加した受入条件（コードレビュー R2 の提案1・3・5、ADR 0005・0006 改訂）
| ID | 種別 | 前提・操作 → 期待結果 |
|---|---|---|
| S0-1-45 | 自動 | `makeCheckDb` に解決しない `ping` を渡す → 約2秒で `false`（health は 503 `DB_UNAVAILABLE`） |
| S0-1-46 | 自動 | `apiGet` で `fetch` が応答しない → 5秒で `ApiClientError`（`API_UNREACHABLE`、status 0）。画面は「確認中…」のまま止まらず「APIに接続できません」 |
| S0-1-47 | 自動 | `loadEnv` の `PORT` に `1e3`・`0x10`・`3000.0`・` 3000` → `PORT` を含む日本語エラー。`DATABASE_URL`・`SESSION_SECRET` が空白だけ → その変数名を含むエラー |
| S0-1-48 | 手動 | `docker compose pause db` → health が5秒以内に 503 → `docker compose unpause db` で 200 に戻る |
| S0-1-49 | 手動 | `docker compose ps` の公開ポートがすべて `127.0.0.1` で始まる |
| S0-1-50 | 自動 | 空の DB に対して `runMigrations` を2つ同時に実行 → 両方とも成功し、マイグレーションは1回だけ適用される（アドバイザリロックで直列化。コードレビュー R3） |
| S0-3-13 | 手動 | api コンテナで `npm test` を2つ同時に実行 → 後から始めた方は先の実行が終わるまで待ち、両方とも全件成功（globalSetup のテスト用ロック。コードレビュー R3） |
| S0-4-27 | 自動 | 存在しない peer／tag の id を参照して `peer_tags`・`connections`・`connection_requests` に挿入 → SQLSTATE 23503（外部キー違反）で失敗する（最終レビュー R2・R3） |
| S0-4-28 | 自動 | ピアを1人削除 → そのピアを参照する `peer_tags`・`connections`・`connection_requests` の行が CASCADE で消え、ほかのピアの行は残る（最終レビュー R2・R3） |

## 作業順（3ラウンド精錬）
1. 設計 ×3: architect が `spec/openapi.yaml`（health・Error）、`docs/design/data-model.md`、受入条件を作成 → reviewer 設計レビュー ×2
2. デザイン ×3: ui-designer が `tokens.css` と接続状態画面の仕様 → reviewer UIレビュー ×2
3. テスト ×3: tester が Task 2〜6 の失敗テスト → reviewer テストレビュー ×2
4. 開発 ×3: developer が Task 1 → 2 → 3 → 4 → 5 → 6 → 7 の順に実装（Task 1〜4 は依存があるため順次、Task 5 と 6 は並行可）→ tester 検証＋reviewer コードレビュー ×2
5. 動作確認・デバッグ ×3: tester が実機で 正常系 → 異常系 → ゼロからの再現、不具合は developer がデバッグ
6. 最終レビュー ×3 → 機能レビュー会

## 機能レビュー会で見せること
1. `docker compose down -v && docker compose up -d --build --wait` だけで起動する
2. `db:seed` でダミーデータ（50人・30タグ・5サブネット）が入る。サマリ表示と DB の中身（サブネット別人数、山田 太郎宛の申請3件）
3. http://localhost:5173 に「接続OK」。DB を止めると「データベースに接続できません」、再開で復帰
4. `spec/openapi.yaml` を変えると型の再生成忘れをテストが検知する
5. 全テスト・Lint がグリーン

## 精錬ログ
| フェーズ | ラウンド | 指摘数（重大/要修正/提案） | 主な変更 |
|---|---|---|---|
| 設計 | R1 | — | openapi（health）、data-model.md、ADR 0001〜0006、受入条件 S0-1〜S0-4 を作成（計画との整合を取り直し） |
| 設計 | R2 | 0/8/9 | 起動を `--wait` に統一（api healthcheck）、`isConnectionError` の判定基準と起動中止、reset 対象の明示とテスト DB の誤指定防止、佐藤 花子の条件、`.env` を含む確認を「人」へ、空文字の環境変数、独自制約・Jaccard の条件を追加 |
| 設計 | R3 | 0/6/10 | DB テストの直列実行、`apiGet` の `API_UNREACHABLE`、`PORT` を compose で固定、pending の部分ユニークを向きを問わない形に、テスト DB 名の `_test` 判定、接続 URL からパスワードを外す、404/500 も `Error` 形式、シードの uuid を決定的に、`makeCheckDb`、ADR 0001〜0006 を承認済みに |
| デザイン | R1 | — | tokens.css、docs/design/ui/connection-status.md、docs/design/ui/README.md を作成 |
| デザイン | R2 | 0/3/5 | 4状態外の失敗と空メッセージの扱い、トークン外の値を解消、エラー色の統一、Sprint 1 で決めることの節を追加 |
| デザイン | R3 | 0/1/5 | 文字200%でのタイトルはみ出しを解消（折り返し可）、border-box、data-state への一本化、見出し・色・HTML骨組みの明記、Sprint 1 への申し送り |
| テスト設計 | R1 | — | 11ファイル114ケース、確認手順書 sprint-0-checklist.md |
| テスト設計 | R2 | 0/3/2 | pg-pool の文言、テスト名の形、banner 内の確認、message 引き継ぎ・Error 形式の片側不備のテスト |
| テスト設計 | R3 | 0/1/5 | 開発DB保護の拒否ケース追加、PORT 境界、空白だけの主文言、ログ確認の強化、接続エラー判定の循環・57014、手順書の exec -T |
| 開発 | R1 | — | Task 1〜7 を実装。テスト148件・Lint・型チェックすべてグリーン |
| 開発 | R2 | 0/0/6 | DB無応答時の上限（ping 2秒・fetch 5秒）、環境変数の検証強化、DB名の一元化、公開ポートを127.0.0.1に、README のマイグレーション手順。4xx例外の扱いは Sprint 1 へ |
| 開発 | R3 | 0/1/4 | テスト実行とマイグレーションの同時実行の排他、ゾンビプロセス対策、README の困った時・依存変更・前提環境 |
| 動作確認 | R1 正常系 | 0/1/1 | B-1 サイトのアイコンが無くコンソールエラー（根本原因は Windows マウントで Vite に変更通知が届かない。ポーリング監視で修正 b850cde、ホットリロードも回復） |
| 動作確認 | R2 異常系 | 0/1/2 | B-3 テスト DB 設定誤りで日本語の案内が出ない（Vitest のキャッシュ不具合。設定で回避 704ecaf）。B-4・B-5 は改善候補へ |
| 動作確認 | R3 ゼロから | 0/0/1 | D-1〜D-5 を通し、型の再生成忘れの検知も確認。B-6 README の Git Bash の件 |
| 最終レビュー | R1 | 0/2/5 | 確認手順 C-01〜C-03 の実施順と退避、runMigrations の文書の食い違い、UI 仕様の打ち切り、手順書 C-46/47、テスト名の受入条件 ID、設計書の構成図 |
| 最終レビュー | R2 | 0/2/4 | 退避ファイルの無視、履歴のダミー認証情報（スカッシュマージで対応）、外部キーのテスト、手順書の改行 |
| 最終レビュー | R3 | 0/2/6 | DB の正本の食い違い、shared の静的検査の手順漏れ、シード固定値の正本、ADR 0006、テスト名の受入条件 ID。2件は Sprint 1 の改善候補へ |

## 進捗ログ
| 日時 | 手順 | ラウンド | 結果 |
|---|---|---|---|
| 2026-10-24 | 1. スプリント計画 | — | 計画作成・承認済み |
| 2026-10-24 | 2. 設計 | R1 | 初回R1は実装計画がセキュリティフックで読めず作成。原因除去後にやり直し完了（ADR 0001〜0006、受入条件）。未決事項はオーケストレーターが計画・設計書に反映 |
| 2026-10-24 | 2. 設計 | R2 | reviewer 指摘17件に回答・反映（ADR 0002・0004・0005・0006、data-model.md、受入条件） |
| 2026-10-24 | 2. 設計 | R3 | reviewer 指摘16件に回答・反映し設計を確定（ADR 0001〜0006 承認済み、openapi、data-model.md、受入条件）。回答の全文は `docs/sprints/reports/sprint-0-design-R3-fix.md` |
| 2026-10-24 | 2. 設計 | 確定 | 未決事項を実装計画・設計書・バックログ（Sprint 3 申し送り）に反映。R3 の報告受け渡しがプロンプト検査フックで止まった件は、報告のファイル化で対処 |
| 2026-10-24 | 3. デザイン | R1 | tokens.css・接続状態画面の仕様・画面方針の要点を作成。未決7件（DB不可とAPI不可の色分け、追加文言の要否など）はデザインレビューで判断 |
| 2026-10-24 | 3. デザイン | R2 | デザインレビュー指摘8件（0/3/5）と R1 未決7件を反映。DB不可・API不可はともに赤、補足文は別要素で残す |
| 2026-10-24 | 3. デザイン | R3 | デザインレビュー指摘6件（0/1/5）を反映しデザインを確定。全要素の border-box 指定は説明だけでなく tokens.css に設定として入れた（説明と実設定のずれ防止のため承認） |
| 2026-10-24 | 4. テスト設計 | R1 | 自動の受入条件52件を11ファイル114ケースに（未カバー0）。手動・人35件は確認手順書へ。仮決めの名前3件（makeCheckDb の置き場所、SeedPeer/SeedTag の形、App の既定エクスポート）を承認し計画に追記。失敗確認は Task 1 の後 |
| 2026-10-24 | 4. テスト設計 | R2 | テスト設計レビュー指摘5件（0/3/2）を反映。接続タイムアウト文言の探索先に pg-pool を追加、テスト名を「S0-x: …（受入条件ID）」に統一（104件）、ヘッダー内の表示確認、テスト3件追加 |
| 2026-10-24 | 4. テスト設計 | R3 | テスト設計レビュー指摘6件（0/1/5）を反映しテスト設計を確定。health 側のログ出力確認は仕様にログ出力の決まりが無いため見送り（承認） |
| 2026-10-24 | 5. 開発 | R1 Task 1 | 土台を作成しコミット（ffb27b1）。雛形ファイルは権限設定で AI が作れず、ユーザーが作成。db healthy、deps 終了コード0、テストは実装が無いことだけで失敗。疑義8件は計画・CLAUDE.md に反映（global-setup の骨組みを Task 2 に前倒し等） |
| 2026-10-24 | 5. 開発 | R1 Task 2〜5 | API・型生成・スキーマ・シードを実装（e4aba06, 3d5b0a5, 4cf309c, cc34af5）。自動テスト108件合格、実機確認も期待どおり。疑義8件: noUncheckedIndexedAccess を外す・シード id のハッシュ方式は承認、起動時マイグレーション等の自動テスト追加は R2 で tester に依頼、npm の SIGTERM ログは Task 7／レビューで判断 |
| 2026-10-24 | 5. 開発 | R1 Task 6〜7 | Web 画面と Lint・型チェック・README を実装（2コミット）。テスト133件合格、ゼロからの再現確認も合格。起動のたびに依存が入れ直されて api が落ちる不具合を発見・修正。テストファイル側に Lint 1件・型チェック2件が残り tester に修正依頼。CLAUDE.md の開発コマンドを実際に合わせて修正 |
| 2026-10-24 | 5. 開発 | R1 検証 | tester がテストの Lint・型違反3件を補修し、起動時マイグレーションのテスト15件を追加（2693ee8）。テスト148件合格、Lint・型チェック0件。オーケストレーターも再実行し全コマンド終了コード0を確認 |
| 2026-10-24 | 5. 開発 | R2 | コードレビュー R2（0/0/6）。提案1・4・5・6 を反映（f710e6d）、DB 一時停止で health 約2.2秒で503・再開で200、公開ポートは127.0.0.1。提案2は Sprint 1 へ申し送り。提案3は env.ts が社内フックで読めず、ユーザー承認のうえ書き方を変えて作り直す |
| 2026-10-24 | 5. 開発 | R2 提案3 | env.ts を社内フックに誤検知されない書き方で作り直し提案3を反映（9445179）。Read で開けることを確認。オーケストレーターも全テスト・Lint・型チェックの終了コード0を再確認 |
| 2026-10-24 | 5. 開発 | R3 | コードレビュー R3（0/1/4）。マイグレーションとテスト実行の排他（アドバイザリロック）、init: true、README 追記を反映（9a37ec5）。npm test の同時実行で両方成功を確認。ボリューム削除を伴う確認は権限で拒否され未実施（動作確認 R3 で人の承認を得て実施） |
| 2026-10-24 | 6. 動作確認 | R1 | 正常系 OK。B-1 を修正（b850cde） |
| 2026-10-24 | 6. 動作確認 | R2 | 異常系・状態変化 OK。B-3 を修正（704ecaf）。B-4・B-5 は改善候補 |
| 2026-10-24 | 6. 動作確認 | R3 | ユーザー承認のもとオーケストレーターが down -v を実行し、ゼロからデモ手順を通して OK。B-6 は最終レビュー中に修正 |
| 2026-10-24 | 7. 最終レビュー | R1 | 0/2/5。全件反映（e3ceac8） |
| 2026-10-24 | 7. 最終レビュー | R2 | 0/2/4。.gitignore で退避ファイルを無視、外部キーのテスト追加、手順書の修正。**履歴の扱い**: sprint/0 の初期コミット2つ（計画の初版）にダミーの認証情報が残るため、main への取り込みはスカッシュマージとし、取り込み後に sprint/0 ブランチを削除する（取り込みはユーザーの指示があった時のみ） |
| 2026-10-24 | 7. 最終レビュー | R3 | 0/2/6。DB の正本を data-model.md に一本化（CLAUDE.md にも明記）、shared の Lint・型チェックを手順に追加、受入条件 S0-4-27・28、ADR 0006 追記。テスト177件・Lint・型チェック全件成功。**main 取り込み時の手順**: スカッシュマージ（メッセージ案 `feat: Sprint 0 開発基盤（Docker・API・型生成・DB・シード・接続確認画面）を追加`）→ sprint/0 ブランチ削除 → `git reflog expire --expire=now --all && git gc --prune=now` → `git log -p main` で該当のダミー値が0件であることを確認 |
| 2026-10-24 | 8. 機能レビュー会の準備 | — | up --wait・シード・テストを確認し、docs/reviews/sprint-0.md を作成。down -v はユーザーの許可が動作確認 R3 に限られていたため、今回は行わず（ゼロからの再現は R3 で確認済み）。レビュー待ち |
| 2026-10-25 | 9. 締め | — | 機能レビュー承認。バックログ S0-1〜4 を done、結果・ふりかえりを記録。main へスカッシュマージし sprint/0 を削除 |

## レビュー記録
（設計レビュー・デザインレビュー・テスト設計レビュー・コードレビュー・最終レビューの指摘と回答）

### 設計レビュー R2（architect の回答）
| # | 種別 | 回答 | 反映先 |
|---|---|---|---|
| 1 | 要修正 | 反映（api に healthcheck、起動は `up -d --build --wait`、seed-cli はマイグレーションしない） | ADR 0004・0005・0002、data-model §3・§4、S0-1-05、S0-3-06、D-1 |
| 2 | 要修正 | 反映（`isConnectionError` の true/false 基準、中止時は日本語ログで終了） | ADR 0004、data-model §3、S0-1-29〜S0-1-32、S0-1-34 |
| 3 | 要修正 | 反映（佐藤 花子: 未接続・2ホップ・共通タグ2以上・どちら向きの申請もない） | data-model §4.3、S0-4-19 |
| 4 | 要修正 | 反映（reset は業務5テーブルを明示、適用履歴は消さない、S0-3-03 を手動化、2回連続実行） | ADR 0004、data-model §3・§4.1、S0-3-03、S0-3-08、S0-3-11 |
| 5 | 要修正 | 反映（コマンドに `.env` を含む確認は「人」、ADR に追記） | ADR 0006、S0-1-01・02・04・18・27 |
| 6 | 要修正 | 反映（`stat -c %Y` と `sha256sum` を前後で比較、実施者は人） | S0-1-02 |
| 7 | 要修正 | 反映（`.min(1)`、`.env` の URL 2キーは空、compose の `environment` が優先） | ADR 0006、data-model §0、S0-1-03、S0-1-33 |
| 8 | 要修正 | 反映 | S0-4-20 |
| 9 | 提案 | 反映 | data-model §2、S0-4-21〜S0-4-23 |
| 10 | 提案 | 反映（接続待ちタイムアウト2秒） | ADR 0005、S0-1-16 |
| 11 | 提案 | 反映 | S0-1-09 |
| 12 | 提案 | 反映 | ADR 0002、S0-1-08 |
| 13 | 提案 | 反映（小文字の正規形にそろえて比較） | data-model §2.5・§4.4、S0-4-01 |
| 14 | 提案 | 反映（タグ名を全種別で一意にする方を採用。DB 制約は `(category, name)` のまま） | data-model §4.2、S0-4-14 |
| 15 | 提案 | 反映 | data-model §4.2、S0-4-24 |
| 16 | 提案 | 反映（未設定・空文字・`DATABASE_URL` と同じなら停止） | ADR 0004・0006、data-model §3、S0-3-09、S0-3-10 |
| 17 | 提案 | 反映（`grep -c` で件数確認） | ADR 0006、S0-1-34、S0-1-35、S0-3-09、S0-3-10 |

### 設計レビュー R3（architect の回答）
| # | 種別 | 回答 | 反映先 |
|---|---|---|---|
| 1 | 要修正 | 反映（api の `vitest.config.ts` で `fileParallelism: false`、DB を使うテストを直列実行） | ADR 0004、data-model §3、S0-3-08 |
| 2 | 要修正 | 反映（非2xx で本文が `Error` 形式でない場合と fetch の失敗は `API_UNREACHABLE`「APIに接続できません」） | ADR 0005、S0-1-23、S0-1-36、S0-1-37、S0-1-38 |
| 3 | 要修正 | 反映（案 b: `PORT` は compose で 3000 に固定し `.env` のキーから外す。`loadEnv` は空文字なら 3000、数値でなければ `PORT` を含む日本語エラー） | ADR 0006、S0-1-03、S0-1-04、S0-1-39、S0-1-40 |
| 4 | 要修正 | 反映（期待結果を `init-env.sh` を含む、に緩める） | S0-1-18 |
| 5 | 要修正 | 反映（`npm start`。api のワークスペースで実行） | S0-1-34 |
| 6 | 要修正 | 反映（部分ユニークを `(LEAST, GREATEST) WHERE status='pending'` に変更。不変条件を明記） | data-model §2.4、S0-4-25 |
| 7 | 提案 | 反映（URL を解析し DB 名が `_test` で終わることを条件に追加。純関数 `resolveTestDatabaseUrl`） | ADR 0004・0006、data-model §3、S0-3-10、S0-3-12 |
| 8 | 提案 | 反映（接続 URL にパスワードを入れず `PGPASSWORD` を別に渡す） | ADR 0006、data-model §0、S0-1-28、S0-1-34 |
| 9 | 提案 | 反映（タイムアウトの文言2種類、`57P01`、「Connection terminated unexpectedly」を true） | ADR 0004、data-model §3、S0-1-30、S0-1-41 |
| 10 | 提案 | 反映（`notFound` / `onError` も `Error` 形式。`NOT_FOUND` / `INTERNAL_ERROR`） | openapi.yaml、ADR 0005、S0-1-42、S0-1-43 |
| 11 | 提案 | 反映（`buildSeedData` で uuid も決定的に作る） | data-model §4.1・§4.4、S0-4-13、S0-4-16、S0-4-26 |
| 12 | 提案 | 反映（終了コードと件数は別の手順） | 受入条件の共通ルール、S0-1-34、S0-3-09、S0-3-10 |
| 13 | 提案 | 反映（`eslint src --max-warnings 0`） | S0-3-01 |
| 14 | 提案 | 反映（`working_dir` を明記） | ADR 0002 |
| 15 | 提案 | 反映（純関数 `makeCheckDb`） | ADR 0005、S0-1-44 |
| 16 | 提案 | 反映（S0-1-19 の前提を停止済みに、ADR を承認済みに、Compose の最低バージョンを README に記す旨を ADR 0002 へ） | S0-1-19、ADR 0001〜0006 |

## 動作確認記録
| ラウンド | 確認項目 | 結果 | 証拠（ログ・スクリーンショット） |
|---|---|---|---|
| R1 | C-11 起動（`down -v` は R3 に回し、`up -d --build --wait` のみ） | OK（終了コード0、db・api healthy、deps Exited (0)、web running、Compose v5.3.0 ≧ v2.7.0） | `docs/sprints/reports/sprint-0-check-R1.md` |
| R1 | C-12 テスト用 DB／C-13 5テーブル／C-14 名前付きボリューム5つ | OK（C-13 はシード済みの DB で確認。シード前の確認は R3） | 同上 |
| R1 | C-15 health（直接・プロキシ）、未定義パスの 404、Content-Type | OK（200 `{"status":"ok","db":"ok"}`、404 `{"code":"NOT_FOUND",...}`、どちらも `application/json`） | 同上 |
| R1 | C-16 画面「接続OK」（PC・スマホ） | 要修正1件（表示・レイアウトは OK、横スクロールなし。初回読み込みで `/favicon.ico` の 404 がコンソールエラー1件） | `docs/sprints/img/sprint-0-ok-pc.png`、`docs/sprints/img/sprint-0-ok-sp.png` |
| R1 | C-17 ホットリロード | 未実施（App.tsx の編集が必要。developer への依頼または許可待ち） | — |
| R1 | C-18 型生成／C-19 共通型／C-20 型チェック | OK（生成後に差分なし、手書きの重複定義なし） | `docs/sprints/reports/sprint-0-check-R1.md` |
| R1 | C-21 全テスト・Lint | OK（7件すべて終了コード0。api 140件・shared 3件・web 30件成功、失敗0） | 同上 |
| R1 | C-22 改行コード | 軽微1件（作業ツリーの環境変数の雛形ファイルだけ CRLF） | 同上 |
| R1 | C-23 テスト名のストーリーID | OK（手順1の1件は名前が次の行にある `it(` で、名前は `S0-1:` で始まる） | 同上 |
| R1 | C-24・C-25 シード2回 | OK（2回とも終了コード0、件数の表示は同じ。5サブネット各10人、山田 太郎宛の承認待ち3件） | 同上 |
| R1 | C-26 テストが開発 DB に触れない／C-27 テスト2回連続 | OK（peers 50→50→50、2回とも終了コード0、`fileParallelism: false`） | 同上 |
| R1 | ログ（`logs --tail=100 api web`） | OK（`postgres://` 0件、error 0件、warn 0件） | 同上 |
| R2 | R1 の不具合 B-1 の再確認（アイコン） | OK（キャッシュなしの初回読み込みでコンソールのエラー・警告0件、`/favicon.svg` 200、`/favicon.ico` の要求なし） | `docs/sprints/reports/sprint-0-check-R2.md` |
| R2 | C-17 ホットリロード | OK（`App.tsx` の一時変更が約2秒以内に画面へ反映、web のログに `hmr update`。戻した後 `git diff` 差分なし） | 同上 |
| R2 | C-31 DB 停止と復帰／C-32 DB 停止中の画面 | OK（2.26秒で 503 `DB_UNAVAILABLE`、api は running・再起動0回、`start db` 直後に 200。画面は PC・スマホとも「データベースに接続できません」→ 復帰後「接続OK」） | `docs/sprints/img/sprint-0-db-error-pc.png`、`docs/sprints/img/sprint-0-db-error-sp.png` |
| R2 | db の一時停止（`pause`／`unpause`） | OK（2.27秒で 503、12件同時でも全件 503。画面は約4.5秒でエラー表示になり「確認中…」で止まらない。`unpause` で 200） | `docs/sprints/img/sprint-0-db-pause-pc.png`、`docs/sprints/img/sprint-0-db-pause-sp.png` |
| R2 | C-33 DB より先に api が起動 | OK（api は running、503 → `start db` 後3秒で 200。マイグレーションを2回再試行して適用） | `docs/sprints/reports/sprint-0-check-R2.md` |
| R2 | C-34 api 停止中の画面 | OK（PC・スマホとも約5秒で「APIに接続できません」、`start api` 後7秒で healthy・「接続OK」） | `docs/sprints/img/sprint-0-api-error-pc.png`、`docs/sprints/img/sprint-0-api-error-sp.png` |
| R2 | api の再起動 | OK（`up -d --wait api` が終了コード0・6秒で healthy、ログのエラー0件） | `docs/sprints/reports/sprint-0-check-R2.md` |
| R2 | C-35 ログに接続 URL を出さない／C-36 認証失敗で起動中止 | OK（`postgres://` 0件。C-36 は2.12秒で終了コード1、`28P01` と日本語の中止メッセージ） | 同上 |
| R2 | 不正な入力（未定義パス・未対応メソッド・長いパス等） | 軽微1件（500 は0件、アプリに届く要求はすべて `{code,message}` の JSON。未定義メソッド `FOO` の 400 と約16KB 超のパスの 431 は Node が返し本文が空） | 同上 |
| R2 | C-38 Lint 違反の検知／C-39 空のテスト DB からのテスト | OK（違反で終了コード1、戻して0。空の DB から2つ同時でも両方成功・5テーブル作成） | 同上 |
| R2 | C-40・C-41 テスト DB の接続先が不正 | **要修正1件**（終了コード1・開発 DB の件数不変・`postgres://` 0件だが、`TEST_DATABASE_URL` を含む日本語エラーが出ず、Vitest の `TypeError: code.charCodeAt is not a function` と「No test files found」になる） | 同上（不具合 B-3） |
| R2 | C-42 追跡対象に秘密情報が無い | OK（検出行はキー名・変数参照・空文字のみ） | 同上 |
| R2 | C-45 `npm test` の同時実行 | OK（2つ同時: 後の方が待ち、両方 140件成功。3つ同時・空の DB から・先の実行を強制終了した場合も、すべて成功しロックが残らない。`down -v` 後の手順5は R3） | 同上 |
| R2 | 連続の再読み込み10回（PC・スマホ） | OK（崩れなし、コンソールのエラー・警告0件） | `docs/sprints/img/sprint-0-reload-pc.png`、`docs/sprints/img/sprint-0-reload-sp.png` |
| R2 | 200% 拡大相当（スマホ幅、表示幅188px） | 軽微1件（タイトルのはみ出し・横スクロールなし。状態の文言の列が43px まで狭まり読みにくい） | `docs/sprints/img/sprint-0-zoom200-sp.png`、`docs/sprints/img/sprint-0-zoom200-db-error-sp.png` |
| R2 | 全テスト・Lint／ログ | OK（7件すべて終了コード0、件数は R1 と同じ。ログの error は api 停止中のプロキシの記録のみ、`postgres://` 0件） | `docs/sprints/reports/sprint-0-check-R2.md` |
| R2 | C-37 型の再生成忘れの検知 | 未実施（`spec/openapi.yaml` の一時編集の許可が要る） | — |
| R3 | C-51 ゼロからの再現（README の起動手順 1〜4） | OK（`down -v` 済みから `init-env.sh` は「既にあるため、何もしません」で終了コード0、`up -d --build --wait` が終了コード0・14秒（ビルド済みイメージ使用）、シード終了コード0、health 200。README の起動手順との食い違いなし） | `docs/sprints/reports/sprint-0-check-R3.md` |
| R3 | D-1 起動／C-12〜C-14、C-13 のシード前確認 | OK（db・api healthy、deps Exited (0)、web running、ポートは 127.0.0.1 のみ。シード前に5テーブル・peers 0件。ボリューム5つ） | 同上 |
| R3 | D-2 シード（C-24・C-25） | OK（3回とも同じ件数: ピア50・タグ30・ピアのタグ208・つながり103・承認待ち3。5サブネット各10人、山田 太郎宛の承認待ち3件） | 同上 |
| R3 | D-3 画面の接続OK → DB 停止 → 復帰（PC・スマホ） | OK（コンソールのエラー0件・要求すべて 200。停止で 2.30秒 503、画面は約4秒で「データベースに接続できません」＋補足。再開1秒で 200、「接続OK」。api の再起動0回） | `docs/sprints/img/sprint-0-r3-from-zero-pc.png`、`-sp.png`、`docs/sprints/img/sprint-0-r3-db-error-pc.png`、`-sp.png`、`docs/sprints/img/sprint-0-r3-db-recover-pc.png`、`-sp.png` |
| R3 | D-4 型の再生成忘れの検知（C-37） | OK（`Health` に1行追加で shared のテストが終了コード1、「S0-2: 生成済みの型が spec/openapi.yaml と一致している」が失敗し `gen:types` を促す文言。戻した後 `git diff --exit-code -- spec/openapi.yaml packages/shared` が0、テスト終了コード0） | `docs/sprints/reports/sprint-0-check-R3.md` |
| R3 | B-3 の再確認（C-40・C-41） | OK・解消（どちらも終了コード1で `TEST_DATABASE_URL` を含む日本語エラー、`postgres://`・`charCodeAt` 0件、開発 DB の peers 50→50） | 同上 |
| R3 | C-45 手順5（`down -v` 直後の空のテスト DB で2つ同時） | OK（両方 rc=0・140件成功、後の方が待機の案内を出して先の終了後に終了） | 同上 |
| R3 | D-5 全テスト・Lint・型チェック（C-21）／ログ | OK（7件すべて終了コード0、api 140・shared 3・web 30、R2 からの増減・新たな失敗なし。ログのエラー0件、`postgres://` 0件） | 同上 |
| R3 | README「全パッケージをまとめて」（`-w /app`） | 軽微1件（B-6: Git Bash ではパス変換で `Cwd must be an absolute path`・終了コード128。`MSYS_NO_PATHCONV=1` を付けると全件成功） | 同上 |
| R3 | 手動項目の最終結果 | 未実施なし。C-22 のみ軽微（B-2 継続、人の対応待ち）、ほかはすべて OK。一覧は報告書の8章 | 同上 |

## 人が行う確認（機能レビュー会で実施）
- **実施順の注意**: 環境変数ファイルを作り直す確認（確認手順書の C-01〜C-03）は、デモの後に行う。先に行うとデモ用 DB のパスワードとずれて api が起動しなくなる
- S0-1-01, S0-1-02, S0-1-03, S0-1-04, S0-1-18, S0-1-19, S0-1-27（`.env` に触れる、またはコマンドに `.env` という文字列を含むため AI は確認しない）

## 改善候補
- 最終レビュー R3 提案3: ベースパス `/api/v1` とエラーコードの文字列が api と web で重複。Sprint 1 で 403/409 を足す時に openapi の Error.code を enum にするか shared に定数を置く
- 最終レビュー R3 提案4: 例外の cause をたどる処理が log.ts と migrate.ts の2か所。db/errors.ts 等に共通化（動作は変えない整理）
- 最終レビュー R2 提案2: シードのトランザクション（途中で失敗したら半端なデータを残さない）を確かめるテストが無い（Sprint 1）
- 最終レビュー R2 提案3: schema.ts とマイグレーション SQL のずれ（db:generate の生成忘れ）を検知する仕組みが無い（Sprint 1）
- 動作確認 R2 B-4: Node の HTTP 解析で止まる要求（不正なメソッド名、16KB 超のパス）は本文が空の 400／431。画面からは発生しない。仕様で対象外と明記するか、Node の clientError で JSON を返すかを Sprint 1 で判断
- 動作確認 R2 B-5: 200% 拡大のスマホ幅で状態の文言の列が狭くなる（読めるが読みにくい）。狭い幅ではアイコンを上に置く等を Sprint 1 の画面設計で判断
- 動作確認 R2 補足: 未対応メソッドを 405 にするか（Sprint 1 で POST を足す時に決める）、起動ログの順序の読みやすさ

## 結果・ふりかえり

### 結果
- 完了: S0-1〜S0-4（4/4）。持ち越しなし
- 自動テスト 177件、Lint・型チェック成功。手動確認は動作確認 R1〜R3 で実施、人の確認7件は機能レビュー会で完了
- 機能レビュー会（2026-10-25）: 指摘なしで承認（`docs/reviews/sprint-0.md`）

### ふりかえり
**良かった**
- 3ラウンド精錬が効いた。設計 R2・R3 だけで要修正14件を実装前に潰し、開発後のレビュー・動作確認でも「テストは緑だが実機で壊れる」問題（DB 無応答で画面が止まる、テストの同時実行で互いのデータを消す、Vite が変更を検知しない、Vitest の不具合で案内が出ない）を実機で再現して直せた
- 動作確認を独立したフェーズにしたことで、自動テストでは見えない環境起因の不具合を3件見つけた
- サブエージェントの報告をファイル化してから、受け渡しが安定し、スプリントの記録としてもそのまま残った

**課題**
- 社内フック（入力検査・プロンプト検査）への対応で何度も止まった。ダミーの認証情報、英単語の一部の綴り、`.env` を含むコマンド、秘密用のキー名の直後の式が原因。履歴にダミー値が残り、スカッシュマージで対処することになった
- AI の権限設定で `.env.example` の作成と `down -v` が拒否され、人の作業が挟まった
- 3ラウンドは時間とトークンが大きい。小さな文書修正にも同じ重さをかけた場面があった
- エージェント定義の変更はセッションを開き直すまで反映されず、報告の保存をオーケストレーターが代行した

**次に試すこと**
- Sprint 1 の計画時に、社内フックで止まりやすい書き方（CLAUDE.md の「禁止・注意」）を各エージェントへの依頼文に最初から含める
- 指摘ゼロや文書だけの修正のラウンドは軽く回す（R3 の再批評を対象ファイルに絞る）ことを検討する
- 改善候補（`## 改善候補`）と Sprint 1 への申し送り（`docs/backlog.md`）を Sprint 1 の計画で優先度付けする
