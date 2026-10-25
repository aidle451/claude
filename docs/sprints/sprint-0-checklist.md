# Sprint 0 動作確認の手順書（手動・人の受入条件）

- 対象: `docs/sprints/sprint-0.md` の受入条件のうち、種別が「手動」と「人」のもの
- 使う場面: 動作確認（モードC）の R1（正常系）・R2（異常系・状態変化）・R3（ゼロからの再現）、および機能レビュー会
- 作成: tester（テスト設計 R1）
- 状態: **テスト設計 確定（Sprint 0 R3）**。R3 の反映内容は `docs/sprints/reports/sprint-0-test-R3-fix.md`
- 「自動」の受入条件は Vitest のテストで確かめる（`docs/sprints/reports/sprint-0-test-R1.md` の対応表）

## 共通のルール
1. 起動は `docker compose up -d --build --wait`。「起動済み」はこの手順が終了コード0で戻った状態
2. 秘密情報の値を表示するコマンド（`cat .env`、`docker compose config`（`--services`・`--volumes` 以外）、コンテナ内の `env`・`printenv`）は使わない。ログは `grep -c` で件数だけを見る
3. 終了コードの確認と `grep -c` による件数の確認は、別の実行で行う（`grep -c` は0件で終了コード1を返すため）
4. コマンドに `.env` という文字列を含む確認、`.env` に触れる確認は「人が実施」。AI（tester）は実行しない（ADR 0006）
5. 終了コードは各コマンドの直後に `echo $?` で確認する
6. 各ラウンドの最後に `docker compose logs --tail=100 api web` を見る。エラーがあれば画面が正常でも不具合として扱う
7. 画面は PC 幅（1280×800）とスマホ幅（375×812）の両方で確認し、スクリーンショットを `docs/sprints/img/sprint-0-<確認項目>-<pc|sp>.png` に保存する
8. `docker compose exec` には必ず `-T` を付ける（例 `docker compose exec -T api npm test`）。`docker compose run` も同じく `-T` を付ける。tester（AI）のシェルは標準入力が端末でないため、Compose の版によっては TTY の割り当てで「the input device is not a TTY」となって失敗し、TTY が付くと psql の出力の行末に CR が混ざるため（テスト設計レビュー R3 提案5）。この手順書のコマンドはすべて `-T` 付きで書いてある

## 0. 事前準備（人が実施）

> **実施順の注意（最終レビュー R1 要修正1）**: C-01〜C-03 は**機能レビュー会のデモの後**に行う。デモ環境の DB ボリュームは既存の `.env` の `POSTGRES_PASSWORD` で作られているため、`.env` を作り直したまま api を再起動すると、パスワードが合わずに api が起動を中止する（README「困った時」の状況）。既存の `.env` は**削除せず別名へ退避**し、C-03 の後に生成物を消して退避したものを元に戻す（C-03 の「後片付け」）。C-44 も C-03 の後片付けが済んでから行う

### C-01（S0-1-01）`.env` の作成 — 人が実施
1. 既存の `.env` の `sha256sum .env` を記録してから、削除せず別名へ退避する（例 `mv .env .env.bak-c01`）。退避先が既にあれば別の名前にする（上書きしない）
   - 注記（最終レビュー R2 要修正1）: 退避先の名前は `.gitignore` で無視される形（例: 末尾に `.bak-c01` を付ける）にし、確認後は必ず元に戻す（C-03 の後片付け）。退避後に `git status --porcelain` に退避先が出ないことも確かめる
2. `.env` が無いことを確かめる（`ls -a` に `.env` が無い）
3. `sh scripts/init-env.sh` を実行し、直後に `echo $?`
- 期待結果: 手順3の終了コード0。`.env` が作成される。標準出力・標準エラーに16進48文字の文字列が現れない
- 注意: この時点では api・db を再起動しない（生成した `.env` のパスワードは既存の DB ボリュームと合わない）

### C-02（S0-1-02）`.env` を上書きしない — 人が実施
1. C-01 の後、`stat -c %Y .env` と `sha256sum .env` の結果を記録する
2. もう一度 `sh scripts/init-env.sh` を実行し、直後に `echo $?`
3. `stat -c %Y .env` と `sha256sum .env` を再度実行する
- 期待結果: 手順2の終了コード0。手順3の2つの結果が手順1の記録とどちらも同じ

### C-03（S0-1-03）`.env` の中身 — 人が実施
1. C-01 の後、人が `.env` をエディタで開く（画面共有・スクリーンショットはしない）
- 期待結果: `POSTGRES_PASSWORD` と `SESSION_SECRET` が16進48文字。`POSTGRES_USER`=`scb`、`POSTGRES_DB`=`scb`。`DATABASE_URL` と `TEST_DATABASE_URL` は空。`PORT` のキーが無い
- 後片付け（必ず行う）:
  1. C-01 で生成した `.env` を削除する（`rm .env`）
  2. 退避したものを元の名前に戻す（例 `mv .env.bak-c01 .env`）
  3. `sha256sum .env` が C-01 手順1の記録と同じであること、`docker compose up -d --build --wait` が終了コード0で戻ることを確かめる

### C-04（S0-1-04）`.env.example` のキー — 人が実施
1. 人が `.env.example` を開き、コメント行と空行を除いた行を数える
- 期待結果: ちょうど6行。キーは `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `DATABASE_URL`, `TEST_DATABASE_URL`, `SESSION_SECRET`。すべて `キー=` の形で値が空。`PORT` は無い

### C-05（S0-1-27）`.env` がコミットされない — 人が実施
1. `git ls-files .env` を実行する
2. `git check-ignore .env` を実行する
- 期待結果: 手順1の出力が空。手順2が `.env` を返す

## 1. R1 正常系

### C-11（S0-1-05）ゼロから起動する
1. `docker compose version` を実行し、版を記録する
2. `docker compose down -v`
3. `docker compose up -d --build --wait` を実行し、直後に `echo $?`
4. `docker compose ps -a`
- 期待結果: 手順3の終了コード0。手順4で db・api が healthy、deps が終了コード0で終了（Exited (0)）、web が running。npm install・マイグレーションなどの追加の手作業をしていない。手順1の版が README に書いた Compose の最低バージョン以上

### C-12（S0-1-06）テスト用 DB がある
1. `docker compose exec -T db psql -U scb -lqt | cut -d'|' -f1 | grep -w scb_test`
- 期待結果: `scb_test` が表示される

### C-13（S0-1-07）起動時の自動マイグレーション
1. C-11 の直後（`db:seed` の前）に `docker compose exec -T db psql -U scb -d scb -c '\dt'`
- 期待結果: peers / tags / peer_tags / connection_requests / connections の5テーブルがある

### C-14（S0-1-08）名前付きボリューム
1. `docker compose config --volumes`
2. `docker volume ls`
- 期待結果: 手順1に `pgdata`, `node_modules`, `api_node_modules`, `web_node_modules`, `shared_node_modules` の5つがある。手順2に同じ5つが `<プロジェクト名>_pgdata` のように接頭辞付きである（既定のプロジェクト名はディレクトリ名 `scbplatform_v2`）

### C-15（S0-1-15）health に直接・プロキシ経由で届く
1. `curl -i http://localhost:3000/api/v1/health`
2. `curl -i http://localhost:5173/api/v1/health`
- 期待結果: どちらも `HTTP/1.1 200`、本文 `{"status":"ok","db":"ok"}`

### C-16（S0-1-26 の前半）画面に「接続OK」
1. ブラウザ（Playwright）で http://localhost:5173 を開く（PC 幅 1280×800）
2. スマホ幅 375×812 に変えて再読み込みする
3. コンソールのエラーと失敗したネットワーク要求を確認する
- 期待結果: どちらの幅でもヘッダーに「SCB つながりマップ」「デモモード」、状態表示に「接続OK」。コンソールエラー0件、失敗した要求0件
- 証拠: `docs/sprints/img/sprint-0-connect-ok-pc.png`、`docs/sprints/img/sprint-0-connect-ok-sp.png`

### C-17（S0-1-26 の後半）ホットリロード
1. `packages/web/src/App.tsx` の見出し「サーバーとの接続」に一時的に文字を足して保存する（tester はテスト以外を編集しないため、この手順は developer に依頼するか、オーケストレーターの許可を得て行う）
2. コンテナを再起動せずにブラウザを見る
3. 変更を元に戻す
- 期待結果: 手順2で再起動なしに変更が反映される。手順3の後に元の表示へ戻る

### C-18（S0-2-01）型の生成
1. `docker compose exec -T api npm run gen:types` を実行し、直後に `echo $?`
2. `grep -n -E '"/health"|Health:|Error:' packages/shared/src/openapi.d.ts`
- 期待結果: 手順1の終了コード0。手順2で `/health` の paths と `Health`・`Error` の schemas が見つかる

### C-19（S0-2-04）共通型の利用
1. `cat packages/shared/src/index.ts`
2. `grep -rn "@scb/shared" packages/api/src packages/web/src`
3. `grep -rn -E "interface (Health|ApiError|Error)\b|type (HealthResponse|ApiError) *=" packages/api/src packages/web/src`
- 期待結果: 手順1で `paths`, `components`, `HealthResponse`, `ApiError` を公開している。手順2で api の health ルートと web の `fetchHealth`・`apiGet` が import している。手順3で手書きの重複定義が見つからない

### C-20（S0-2-05）型チェック
1. `docker compose exec -T api npm run typecheck` を実行し、直後に `echo $?`
2. `docker compose exec -T web npm run typecheck` を実行し、直後に `echo $?`
- 期待結果: どちらも終了コード0

### C-21（S0-3-01）全テスト・Lint
1. 次を1つずつ実行し、それぞれ直後に `echo $?`
   - `docker compose exec -T api npm run lint`
   - `docker compose exec -T api npm run typecheck`
   - `docker compose exec -T api npm test`
   - `docker compose exec -T api npm run lint -w @scb/shared`
   - `docker compose exec -T api npm run typecheck -w @scb/shared`
   - `docker compose exec -T api npm test -w @scb/shared`
   - `docker compose exec -T web npm run lint`
   - `docker compose exec -T web npm run typecheck`
   - `docker compose exec -T web npm test`
- 期待結果: すべて終了コード0（Lint は `--max-warnings 0` のため警告0件）。成功数・失敗数を記録する

### C-22（S0-3-05）改行コード
1. `cat .gitattributes`
2. `git ls-files --eol | grep -v "w/lf" | grep -v "w/-"`
- 期待結果: 手順1に `* text=auto eol=lf` がある。手順2の出力が空

### C-23（S0-3-07）テスト名のストーリーID
1. `grep -rn -E "^\s*(it|test)\(" packages/*/src --include="*.test.ts" --include="*.test.tsx" | grep -v -E "\(['\`]S0-[1-4]:"`
2. `grep -rn -A1 -E "\]\)\(" packages/*/src --include="*.test.ts" --include="*.test.tsx"`（`it.each([...])(` の行と次の行を表示する）
- 期待結果: 手順1の出力が空。手順2で表示された `it.each` のテスト名がすべて `'S0-1:` 〜 `'S0-4:` で始まる（すべてのテスト名がストーリーIDで始まる。末尾の `（S0-x-yy）` は受入条件ID）

### C-24（S0-4-17）シード投入
1. `docker compose exec -T api npm run db:seed` を実行し、直後に `echo $?`
2. 手順1の標準出力を記録する
3. `docker compose exec -T db psql -U scb -d scb -c 'SELECT subnet, count(*) FROM peers GROUP BY subnet ORDER BY subnet'`
4. `docker compose exec -T db psql -U scb -d scb -c "SELECT count(*) FROM connection_requests r JOIN peers p ON p.id = r.to_peer_id WHERE p.name = '山田 太郎' AND r.status = 'pending'"`
- 期待結果: 手順1の終了コード0。手順2に peers・tags・peerTags・connections・pendingRequests の5項目の件数が日本語で出る（peers 50、tags 30、pendingRequests 3）。手順3で5サブネット・各5人以上。手順4が 3

### C-25（S0-4-18）シードの再実行
1. C-24 の後、もう一度 `docker compose exec -T api npm run db:seed` を実行し、直後に `echo $?`
- 期待結果: 終了コード0。表示される件数が C-24 と同じ

### C-26（S0-3-04）テストが開発 DB に触れない
1. `docker compose exec -T db psql -U scb -d scb -tAc 'SELECT count(*) FROM peers'` で件数を記録する（C-24 の後なら 50）
2. `docker compose exec -T api npm test`
3. 手順1と同じコマンドを再実行する
- 期待結果: 手順3の件数が手順1と同じ

### C-27（S0-3-08）テストの2回連続実行
1. `docker compose exec -T api npm test` を実行し、直後に `echo $?`
2. もう一度同じコマンドを実行し、直後に `echo $?`
3. `grep -n "fileParallelism" packages/api/vitest.config.ts`
- 期待結果: 手順1・2とも終了コード0。手順3に `fileParallelism: false` がある

## 2. R2 異常系・状態変化

### C-31（S0-1-16）DB 停止と復帰
1. `docker inspect -f '{{.RestartCount}}' $(docker compose ps -q api)` で再起動回数を記録する
2. `docker compose stop db`
3. 5秒以内に `curl -i -m 10 http://localhost:3000/api/v1/health` を実行し、要した時間を記録する（`time` を付ける）
4. `docker compose ps api`
5. `docker compose start db`
6. 30秒以内に、2秒おきに health を要求して 200 に戻るまでの時間を記録する
7. 手順1と同じコマンドで再起動回数を確認する
- 期待結果: 手順3が5秒以内に 503 で本文 `{"code":"DB_UNAVAILABLE","message":"データベースに接続できません"}`。手順4で api が running。手順6が30秒以内に 200。手順7の回数が手順1と同じ

### C-32（S0-1-26 の DB 部分）DB 停止中の画面
1. `docker compose stop db`
2. ブラウザで http://localhost:5173 を再読み込みする（PC 幅・スマホ幅）
3. `docker compose start db` の後、health が 200 に戻ってから再読み込みする
- 期待結果: 手順2で「データベースに接続できません」と補足「しばらくしてから、ページを再読み込みしてください」。手順3で「接続OK」
- 証拠: `docs/sprints/img/sprint-0-db-error-pc.png`、`docs/sprints/img/sprint-0-db-error-sp.png`

### C-33（S0-1-17）DB より先に api が起動
1. `docker compose stop db && docker compose restart api`
2. `docker compose ps api` と `curl -i -m 10 http://localhost:3000/api/v1/health`
3. `docker compose start db`
4. 30秒以内に、2秒おきに health を要求する
- 期待結果: 手順2で api が running（クラッシュしない）、health が 503。手順4が30秒以内に 200（マイグレーションの再試行が完了）

### C-34（S0-1-38）api 停止中の画面
1. `docker compose stop api`
2. ブラウザで http://localhost:5173 を再読み込みする（PC 幅・スマホ幅）
3. `docker compose start api` の後、`docker compose ps api` が healthy になってから再読み込みする
- 期待結果: 手順2で「APIに接続できません」と補足が出る（空のメッセージや「確認中…」のままにならない）。手順3で「接続OK」
- 証拠: `docs/sprints/img/sprint-0-api-error-pc.png`、`docs/sprints/img/sprint-0-api-error-sp.png`
- 注意: 手順2のコンソールに出る 5xx の要求は想定どおり（不具合として扱わない）。それ以外のエラーは記録する

### C-35（S0-1-35）ログに接続 URL を出さない
1. C-31・C-33 の後に `docker compose logs api 2>&1 | grep -c 'postgres://'`
- 期待結果: 表示される件数が `0`（この実行の終了コードは見ない）

### C-36（S0-1-34）認証失敗で起動を中止する
1. `docker compose run --rm -T --no-deps -e PGPASSWORD=x api npm start` を `time` 付きで実行し、直後に `echo $?`。出力を記録する
2. 同じコマンドに `2>&1 | grep -c 'postgres://'` を付けて再実行する
- 期待結果: 手順1が10秒以内に終了コード0以外で終了し（再試行しない）、出力に日本語の起動中止メッセージと `28P01` がある。手順2で表示される件数が `0`（この実行の終了コードは見ない）

### C-37（S0-2-03）型の再生成忘れの検知
1. `spec/openapi.yaml` の `components.schemas.Health.properties` に一時的にプロパティ（例 `version: { type: string }`）を足す。`gen:types` は実行しない（spec の編集は architect の担当のため、オーケストレーターの許可を得て行い、必ず戻す）
2. `docker compose exec -T api npm test -w @scb/shared` を実行し、直後に `echo $?`
3. 手順1の追加を元に戻す
4. 手順2を再実行する
- 期待結果: 手順2が終了コード0以外で、「S0-2: 生成済みの型が spec/openapi.yaml と一致している」が失敗し、メッセージに `gen:types` の実行を促す文言がある。手順4が終了コード0

### C-38（S0-3-02）Lint 違反の検知
1. `packages/api/src` の任意の .ts に未使用変数を1件足す（tester はテスト以外を編集しないため、`packages/api/src/env.test.ts` に `const unused = 1;` を足す）
2. `docker compose exec -T api npm run lint` を実行し、直後に `echo $?`
3. 手順1を元に戻し、手順2を再実行する
- 期待結果: 手順2が終了コード0以外。手順3が終了コード0

### C-39（S0-3-03）空のテスト DB からのテスト
1. `docker compose exec -T db psql -U scb -d scb_test -c 'DROP SCHEMA IF EXISTS drizzle CASCADE; DROP SCHEMA public CASCADE; CREATE SCHEMA public;'`
2. `docker compose exec -T api npm test` を実行し、直後に `echo $?`
3. `docker compose exec -T db psql -U scb -d scb_test -c '\dt'`
- 期待結果: 手順2が終了コード0（`globalSetup` がマイグレーションを適用してからテストが走る）。手順3に業務5テーブルがある

### C-40（S0-3-09）テスト DB の未設定で止まる
1. `docker compose exec -T db psql -U scb -d scb -tAc 'SELECT count(*) FROM peers'` で件数を記録する
2. `docker compose exec -T -e TEST_DATABASE_URL= api npm test` を実行し、直後に `echo $?`。出力を記録する
3. 同じコマンドに `2>&1 | grep -c 'postgres://'` を付けて再実行する
4. 手順1と同じコマンドを再実行する
- 期待結果: 手順2が終了コード0以外で、出力に `TEST_DATABASE_URL` を含む日本語エラーがある。手順3で表示される件数が `0`（終了コードは見ない）。手順4の件数が手順1と同じ

### C-41（S0-3-10）テスト DB に開発 DB を指定すると止まる
1. `docker compose exec -T db psql -U scb -d scb -tAc 'SELECT count(*) FROM peers'` で件数を記録する
2. `docker compose exec -T api sh -c 'TEST_DATABASE_URL="$DATABASE_URL" npm test'` を実行し、直後に `echo $?`。出力を記録する
3. 同じコマンドに `2>&1 | grep -c 'postgres://'` を付けて再実行する
4. 手順1と同じコマンドを再実行する
- 期待結果: 手順2が終了コード0以外で、出力に `TEST_DATABASE_URL` を含む日本語エラーがある。手順3で表示される件数が `0`（終了コードは見ない）。手順4の件数が手順1と同じ

### C-42（S0-1-28）追跡対象に秘密情報が無い
1. `git grep -n -i -E "(password|secret|token|key)[A-Za-z_]*[\"' ]*[:=][\"' ]*[^\"' $]{8,}"`
2. `git grep -n -E "postgres(ql)?://[^@/ ]+:[^@/ ]+@"`
3. `git grep -n -E "POSTGRES_PASSWORD|PGPASSWORD|SESSION_SECRET|DATABASE_URL" -- docker-compose.yml`
- 期待結果: 手順1・2で、CLAUDE.md「禁止・注意」の基準に当たる値が見つからない（見つかった行はキー名・説明だけであることを1件ずつ確認する）。手順3で `POSTGRES_PASSWORD`・`PGPASSWORD`・`SESSION_SECRET` は `${...}` 参照のみ、`DATABASE_URL`・`TEST_DATABASE_URL` は `postgres://${POSTGRES_USER...}@db:5432/...` の形でパスワードを含まない

### C-43（S0-1-18）変数が足りないと compose が止まる — 人が実施
1. 中身が空のファイルを作る（例 `: > /tmp/empty-env`）
2. `docker compose --env-file /tmp/empty-env config --services` を実行し、直後に `echo $?`
- 期待結果: 終了コード0以外。メッセージに `POSTGRES_` で始まる変数名と `init-env.sh` を含む日本語の案内が出る
- 注意: 受入条件で「人」と指定されているため、人が実施する

### C-44（S0-1-19）`.env` が無いと起動しない — 人が実施
1. `docker compose down`（ボリュームは残す）
2. 人が `.env` を一時的に別名へ退避する（例 `mv .env .env.bak-c44`）
   - 注記（最終レビュー R2 要修正1）: 退避先の名前は `.gitignore` で無視される形（例: 末尾に `.bak-c44` を付ける）にし、確認後は必ず元に戻す（手順5）。退避先が既にあれば別の名前にする（上書きしない）。退避後に `git status --porcelain` に退避先が出ないことも確かめる
3. `docker compose up -d` を実行し、直後に `echo $?`
4. `docker compose ps -a`
5. `.env` を元の名前に戻す
6. `docker compose up -d --build --wait` を実行し、直後に `echo $?`
- 期待結果: 手順3が終了コード0以外で、`.env` が無いことが分かるメッセージ（compose 標準の文言でよい）。手順4が空。手順6が終了コード0

### C-45（S0-3-13）`npm test` の同時実行
1. 起動済みで、`docker compose exec -T api npm test` を単独で1回実行し、終了コード0と所要秒数（下の手順2と同じ `date +%s` の差）を記録する
2. 次を1つのシェルで実行する（2つ目は1つ目の1秒後に始める。各実行の開始・終了の時刻と終了コードを記録する）
   ```sh
   ( s=$(date +%s); docker compose exec -T api npm test > /tmp/s0-3-13-a.log 2>&1; echo "A rc=$? start=$s end=$(date +%s)" ) &
   sleep 1
   ( s=$(date +%s); docker compose exec -T api npm test > /tmp/s0-3-13-b.log 2>&1; echo "B rc=$? start=$s end=$(date +%s)" ) &
   wait
   ```
3. `grep -E "Test Files|Tests " /tmp/s0-3-13-a.log /tmp/s0-3-13-b.log`
4. `grep -c "FAIL" /tmp/s0-3-13-a.log /tmp/s0-3-13-b.log`
5. 手順2〜4を、`docker compose down -v && docker compose up -d --build --wait` の直後（テスト用 DB が空の状態）でもう一度行う（空の DB へのマイグレーションの同時実行も重なるため）
6. 後片付け: `rm -f /tmp/s0-3-13-a.log /tmp/s0-3-13-b.log`
- 期待結果: 手順2で A・B とも `rc=0`。B の終了時刻は A の終了時刻より後で、その差がおおむね手順1の所要秒数（B が A の終了を待ってから走った）。手順3で両方とも失敗0・件数は手順1と同じ。手順4で両方とも `0`。手順5も同じ結果
- 補足: 修正前は手順2で片方または両方が失敗する（コードレビュー R3 で、3つ同時の実行で 5〜7件の失敗を再現）。手順5の後は C-24 のシード投入をやり直す

### C-46（S0-1-45 の実機確認、S0-1-48）DB の一時停止（無応答）と再開
1. 起動済みで `curl -s -o /dev/null -w '%{http_code}\n' -m 10 http://localhost:3000/api/v1/health` が `200` であることを確かめる
2. `docker compose pause db`
3. すぐに `time curl -i -m 10 http://localhost:3000/api/v1/health` を実行し、状態コード・本文・要した時間を記録する
4. `docker compose ps api`
5. `docker compose unpause db`
6. 30秒以内に、2秒おきに health を要求して 200 に戻るまでの時間を記録する
- 期待結果: 手順3が5秒以内（ping の上限 2000ms＋余裕。ADR 0005）に 503 で本文 `{"code":"DB_UNAVAILABLE","message":"データベースに接続できません"}`。手順4で api が running（再起動しない）。手順6で再起動なしに 200 に戻る
- 補足: `stop` ではなく `pause` を使う（接続は切れずに応答だけが無い状態。C-31 の停止とは別の経路）。S0-1-45 の自動テスト（偽の時計）を実機で裏付ける

### C-47（S0-1-49）公開ポートが 127.0.0.1 に限られる
1. 起動済みで `docker compose ps --format '{{.Name}} {{.Ports}}'` を実行する
2. 同じ出力に `| grep -E '(^| |,)(0\.0\.0\.0|\[::\]|:::?)[0-9]*:?[0-9]+->' | grep -c .` を付けて再実行する
- 期待結果: 手順1で db（5432）・api（3000）・web（5173）の公開ポートがすべて `127.0.0.1:` で始まる。手順2で表示される件数が `0`（終了コードは見ない。共通のルール3）

## 3. R3 ゼロからの再現

### C-51（S0-3-06）down -v からの再現
1. `docker compose down -v && docker compose up -d --build --wait && docker compose exec -T api npm run db:seed && curl -s localhost:3000/api/v1/health` を実行し、直後に `echo $?`
2. ブラウザで http://localhost:5173 を開く（PC 幅・スマホ幅）
3. `docker compose logs --tail=100 api web` を確認する
- 期待結果: 手順1が終了コード0で、最後に `{"status":"ok","db":"ok"}`。手順2で「接続OK」。手順3にエラーが無い
- 証拠: `docs/sprints/img/sprint-0-from-zero-pc.png`、`docs/sprints/img/sprint-0-from-zero-sp.png`
- 続けて C-12〜C-14、C-21、C-24、C-25 を再度通す

## 受入条件 ↔ 手順の対応
| 受入条件 | 種別 | 手順 |
|---|---|---|
| S0-1-01 | 人 | C-01 |
| S0-1-02 | 人 | C-02 |
| S0-1-03 | 人 | C-03 |
| S0-1-04 | 人 | C-04 |
| S0-1-05 | 手動 | C-11 |
| S0-1-06 | 手動 | C-12 |
| S0-1-07 | 手動 | C-13 |
| S0-1-08 | 手動 | C-14 |
| S0-1-15 | 手動 | C-15 |
| S0-1-16 | 手動 | C-31 |
| S0-1-17 | 手動 | C-33 |
| S0-1-18 | 人 | C-43 |
| S0-1-19 | 人 | C-44 |
| S0-1-26 | 手動 | C-16、C-17、C-32 |
| S0-1-27 | 人 | C-05 |
| S0-1-28 | 手動 | C-42 |
| S0-1-34 | 手動 | C-36 |
| S0-1-35 | 手動 | C-35 |
| S0-1-38 | 手動 | C-34 |
| S0-1-48 | 手動 | C-46 |
| S0-1-49 | 手動 | C-47 |
| S0-2-01 | 手動 | C-18 |
| S0-2-03 | 手動 | C-37 |
| S0-2-04 | 手動 | C-19 |
| S0-2-05 | 手動 | C-20 |
| S0-3-01 | 手動 | C-21 |
| S0-3-02 | 手動 | C-38 |
| S0-3-03 | 手動 | C-39 |
| S0-3-04 | 手動 | C-26 |
| S0-3-05 | 手動 | C-22 |
| S0-3-06 | 手動 | C-51 |
| S0-3-07 | 手動 | C-23 |
| S0-3-08 | 手動 | C-27 |
| S0-3-09 | 手動 | C-40 |
| S0-3-10 | 手動 | C-41 |
| S0-3-13 | 手動 | C-45 |
| S0-4-17 | 手動 | C-24 |
| S0-4-18 | 手動 | C-25 |
