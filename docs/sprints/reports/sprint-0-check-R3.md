# Sprint 0 動作確認 R3（ゼロからの再現）

- 実施: tester（モードC・R3）、2026-10-24
- 前提: オーケストレーターがユーザーの許可を得て `docker compose down -v` を実行済み（コンテナ・ネットワーク・ボリュームなし。環境変数ファイルは残っている。ビルド済みのイメージは残っている）
- 環境: Windows 11 / Docker Desktop、Docker Compose v5.3.0、シェルは Git Bash
- コマンドはすべて `docker compose exec -T ...` 経由。環境変数ファイルの中身は読んでいない

## 結論
- 総評: **OK（重大0／要修正0／軽微1件（新規 B-6）＋既知の軽微1件（B-2 継続））**
- README の手順どおりにゼロから起動でき、D-1〜D-5 のデモ手順を最初から最後まで通せた
- D-4（C-37 型の再生成忘れの検知）を初めて実施し、期待どおり検知。仕様ファイルは元に戻し、`git diff --exit-code -- spec/openapi.yaml packages/shared` は終了コード0
- B-3（C-40・C-41）は解消を確認
- 終了時の状態: db・api が healthy、web が running、deps が Exited (0)。シード投入済み（ピア50人）

## 1. ゼロからの起動（README の起動手順 1〜4）
| 手順 | コマンド | 結果 |
|---|---|---|
| 0 | `docker compose ps -a` / `docker volume ls` | 本プロジェクトのコンテナ・ボリュームなし（別プロジェクト `scbplatform_*` のボリュームのみ） |
| 1 | `sh scripts/init-env.sh` | 終了コード0。表示「環境変数ファイルは既にあるため、何もしません」（README「すでにファイルがあれば何もしない」と一致） |
| 2 | `docker compose up -d --build --wait` | 終了コード0、**所要14秒**。ログの警告・エラー0件。順序は db healthy → deps Exited → api / web 起動 → api healthy（README の記載どおり）。deps のログ「added 286 packages in 6s」で空のボリュームへの依存の導入を確認 |
| 2' | `docker compose ps -a` | db・api healthy、deps Exited (0)、web running。公開ポートはすべて `127.0.0.1:`（S0-1-49） |
| 3 | `docker compose exec -T api npm run db:seed` | 終了コード0。ピア50人・タグ30個・ピアのタグ208件・つながり103本・承認待ちの申請3件 |
| 3' | README どおり `-T` なしの `docker compose exec api npm run db:seed` | 終了コード0、同じ件数（このシェルでも TTY のエラーにならない） |
| 4 | `curl -s localhost:3000/api/v1/health` | `{"status":"ok","db":"ok"}` |

- 補足: 所要14秒はビルド済みのイメージを使った値（`down -v` はイメージを消さない）。イメージのない新しい端末ではイメージの取得・ビルドの分だけ長くなる
- README との食い違い: 起動手順 1〜4 には無し。「よく使うコマンド」の `-w /app` に1件（B-6、下記）

## 2. 機能レビュー会のデモ（D-1〜D-5）
| デモ | 確認内容 | 結果 | 証拠 |
|---|---|---|---|
| D-1 | `down -v` 済みから `up -d --build --wait` だけで起動、シード前に5テーブル（C-13） | OK（終了コード0・14秒。シード前に peers / tags / peer_tags / connection_requests / connections の5テーブル、peers 0件。手作業なし） | 本書 1章 |
| D-2 | シード投入とサマリ、DB の中身 | OK（サマリ5項目が日本語。サブネット別: IT・トライアル・パブリック・日本の自治体・熊本ヴォルターズ 各10人。山田 太郎宛の承認待ち3件。全体件数 50/30/208/103/3） | 本書 1章 |
| D-3 | 画面「接続OK」→ DB 停止で「データベースに接続できません」→ 再開で復帰（PC・スマホ） | OK（下記） | `docs/sprints/img/sprint-0-r3-from-zero-pc.png`、`-sp.png`、`sprint-0-r3-db-error-pc.png`、`-sp.png`、`sprint-0-r3-db-recover-pc.png`、`-sp.png` |
| D-4 | 仕様を変えると型の再生成忘れをテストが検知（C-37） | OK（下記 3章） | 本書 3章 |
| D-5 | 全テスト・Lint がグリーン | OK（下記 5章） | 本書 5章 |

D-3 の詳細
- 起動直後: PC・スマホとも「SCB つながりマップ」「デモモード」「接続OK」。コンソールのエラー・警告0件、ネットワーク要求22件すべて 200（`/favicon.svg` 含む、`/favicon.ico` の要求なし）
- `docker compose stop db` → health は 2.30秒で 503 `{"code":"DB_UNAVAILABLE","message":"データベースに接続できません"}`。api は running・healthy、再起動回数 0 → 0
- 画面（PC・スマホ）: 読み込みから約4秒で「データベースに接続できません」と補足「しばらくしてから、ページを再読み込みしてください」。コンソールのエラーは health の 503（2件）のみで想定どおり
- `docker compose start db` → 1秒後の health が 200。再読み込みで PC・スマホとも「接続OK」、コンソールのエラー0件
- 補足（不具合ではない）: Playwright の操作を同時に発行したところ、エラー表示を待った後の撮影が次の再読み込みの「確認中…」を写した。1つずつ順に実行して撮り直したものを証拠としている。また Playwright のコンソール取得機能はこの 503 を0件と返すことがあり、ログファイル側で2件を確認した

## 3. 型の再生成忘れの検知（D-4、C-37）
1. 変更前: `git diff --exit-code -- spec/openapi.yaml packages/shared` → 終了コード0。仕様ファイルの SHA-256 `6cc9dc85…25ea` を記録し、作業用フォルダに控えを取った
2. `spec/openapi.yaml` の `components.schemas.Health.properties` に `version: { type: string }` を1行追加（`git diff --stat` で1行追加のみ）。`gen:types` は実行しない
3. `docker compose exec -T api npm test -w @scb/shared` → **終了コード1**。「S0-2: 生成済みの型が spec/openapi.yaml と一致している」が失敗、ほか2件は成功。メッセージ「生成済みの型が spec/openapi.yaml と一致しません。docker compose exec api npm run gen:types を実行して型を再生成してください」、差分に `version?: string;`
4. 控えから元に戻した → SHA-256 が変更前と一致。`git diff --exit-code -- spec/openapi.yaml packages/shared` → **終了コード0**
5. 再実行 → 終了コード0、3件成功

## 4. B-3 の再確認（C-40・C-41）
| 確認 | 結果 |
|---|---|
| 設定 | `packages/api/vitest.config.ts` 12行目 `fsModuleCache: false,` |
| 開発 DB の peers（前） | 50 |
| C-40 `docker compose exec -T -e TEST_DATABASE_URL= api npm test` | 終了コード1。`Error: 環境変数 TEST_DATABASE_URL が設定されていません。テスト用 DB の接続先を設定してください`（`src/test/db.ts:15` のコード位置つき）。`TEST_DATABASE_URL` 1件、`postgres://` 0件、`charCodeAt` 0件 |
| C-41 `docker compose exec -T api sh -c 'TEST_DATABASE_URL="$DATABASE_URL" npm test'` | 終了コード1。`Error: 環境変数 TEST_DATABASE_URL の DB 名が _test で終わっていません。開発用 DB を壊さないよう停止します`（`src/test/db.ts:25`）。`TEST_DATABASE_URL` 1件、`postgres://` 0件、`charCodeAt` 0件 |
| 開発 DB の peers（後） | 50（変化なし） |
| 判定 | **B-3 解消**。「No test files found, exiting with code 1」が先に出る点は R2 修正報告のとおり残る（日本語エラーはその下に出る。受入条件は満たす） |

- 件数は出力をファイルに保存してから `grep -c` で数えた（終了コードの確認とは別の実行）

## 5. テスト・Lint・型チェック（C-21）
| コマンド | 終了コード | 結果 |
|---|---|---|
| `docker compose exec -T api npm run lint` | 0 | 警告0（`--max-warnings 0`） |
| `docker compose exec -T api npm run typecheck` | 0 | |
| `docker compose exec -T api npm test` | 0 | 9ファイル・140件成功、失敗0（6秒） |
| `docker compose exec -T api npm test -w @scb/shared` | 0 | 1ファイル・3件成功 |
| `docker compose exec -T web npm run lint` | 0 | 警告0 |
| `docker compose exec -T web npm run typecheck` | 0 | |
| `docker compose exec -T web npm test` | 0 | 2ファイル・30件成功 |
| `docker compose exec -T -w /app api npm test`（ルートから全パッケージ） | 0（※） | api 140・shared 3・web 30 件成功 |
| 同 `npm run lint` / `npm run typecheck` | 0 / 0（※） | api・shared・web の3パッケージ |

- ※ Git Bash では `MSYS_NO_PATHCONV=1` を付けないと失敗する（B-6）
- 前回（R2）との差分: 新たに失敗したテスト 0件、回復したテスト 0件、件数の増減なし（api 140・shared 3・web 30）

## 6. ログ
- `docker compose logs --tail=100 api web`: エラー0件。api は「API サーバーを起動しました（ポート 3000）」「マイグレーションを適用しました…」と、D-3 の DB 停止による「データベースとの接続が切断されました（code: 57P01）」（想定どおり）。web は Vite の起動表示のみ
- `grep -c 'postgres://'`: api 0、web 0、db 0（C-35）
- `error|fail` の件数: api 0、web 0。`warn`: 0

## 7. 不具合

### B-6 README の「全パッケージをまとめて」が Git Bash では失敗する（軽微）
- 再現手順
  1. Windows の Git Bash で、起動済みの状態にする
  2. `docker compose exec -T -w /app api npm test` を実行する（README の「全パッケージをまとめて」の `-T` 付き）
  3. `echo $?`
- 期待結果: ルートから全パッケージのテストが走り、終了コード0
- 実際の結果: 終了コード128、出力 `OCI runtime exec failed: exec failed: Cwd must be an absolute path`。`npm run lint`・`npm run typecheck` も同じ
- 証拠: 上の出力。`MSYS_NO_PATHCONV=1 docker compose exec -T -w /app api npm test` とすると終了コード0・全173件成功
- 原因の当たり: Git Bash（MSYS）が引数の `/app` を Windows のパス（Git のインストール先配下）に書き換える。README は Windows の Docker Desktop を前提にし、`sh scripts/init-env.sh` を Git Bash 等で実行する想定のため、同じシェルで踏みやすい。PowerShell・macOS では起きない見込み（未確認）
- 影響範囲: README の「全パッケージをまとめて」の行のみ。パッケージ別のコマンドは影響なし。デモ（D-5）はパッケージ別のコマンドで実施できる
- 重大度: 軽微
- 対応案（developer／architect の判断）: README に「Git Bash では先頭に `MSYS_NO_PATHCONV=1` を付ける」と書く、または `-w //app` の書き方を併記する、またはルートで実行するための npm スクリプト（例: api の作業ディレクトリから `npm --prefix /app ...`）を用意する

### B-2（既知・継続）作業ツリーの環境変数の雛形ファイルが CRLF（軽微）
- C-22 手順2で `i/lf w/crlf attr/text=auto eol=lf` の1行が R1 から変わらず出る。リポジトリ内は LF。`init-env.sh` は行末の CR を取り除くため動作への影響なし
- 対応は人（雛形ファイルに触れるため AI は行わない）。例: 人が該当ファイルをチェックアウトし直す

## 8. 手動の受入条件の最終結果（「人が実施」を除く）
| 手順 | 受入条件 | 最終結果 | 実施ラウンド |
|---|---|---|---|
| C-11 起動 | S0-1-05 | OK（`down -v` 済みから終了コード0・14秒） | R1・R3 |
| C-12 テスト用 DB | S0-1-06 | OK（`scb_test` あり） | R1・R3 |
| C-13 起動時の自動マイグレーション | S0-1-07 | OK（R3 でシード前に5テーブルを確認。R1 の持ち越しを解消） | R1・R3 |
| C-14 名前付きボリューム | S0-1-08 | OK（`config --volumes` に5つ、`volume ls` に `scbplatform_v2_` 付きで5つ） | R1・R3 |
| C-15 health 直接・プロキシ | S0-1-15 | OK（どちらも 200 `{"status":"ok","db":"ok"}`） | R1・R3 |
| C-16 画面「接続OK」 | S0-1-26 | OK（R1 の B-1 は R2 で解消。R3 もコンソールのエラー0件） | R1・R2・R3 |
| C-17 ホットリロード | S0-1-26 | OK | R2 |
| C-18 型の生成 | S0-2-01 | OK（終了コード0、生成後の差分なし、`/health`・`Health`・`Error` あり） | R1・R3 |
| C-19 共通型の利用 | S0-2-04 | OK（`paths`・`components`・`HealthResponse`・`ApiError` を公開、api 2ファイル・web 2ファイルが利用、重複定義なし） | R1・R3 |
| C-20 型チェック | S0-2-05 | OK（api・web とも0） | R1・R2・R3 |
| C-21 全テスト・Lint | S0-3-01 | OK（7件すべて0、api 140・shared 3・web 30） | R1・R2・R3 |
| C-22 改行コード | S0-3-05 | 軽微（B-2 継続。人の対応待ち） | R1・R3 |
| C-23 テスト名のストーリーID | S0-3-07 | OK（検出は名前が次の行・同じ行にある `it(`／`it.each` で、すべて `S0-1:`〜で始まる） | R1・R3 |
| C-24 シード投入 | S0-4-17 | OK | R1・R3 |
| C-25 シードの再実行 | S0-4-18 | OK（R3 で3回、件数同じ） | R1・R3 |
| C-26 テストが開発 DB に触れない | S0-3-04 | OK（R3 でテスト・失敗テストの前後とも peers 50） | R1・R3 |
| C-27 テスト2回連続 | S0-3-08 | OK（`fileParallelism: false`） | R1・R3 |
| C-31 DB 停止と復帰 | S0-1-16 | OK（R3: 2.30秒で 503、再起動0回、再開1秒で 200） | R2・R3 |
| C-32 DB 停止中の画面 | S0-1-26 | OK（PC・スマホ） | R2・R3 |
| S0-1-48 db の一時停止 | S0-1-48 | OK | R2 |
| S0-1-49 公開ポート | S0-1-49 | OK（すべて `127.0.0.1`） | R2・R3 |
| C-33 DB より先に api が起動 | S0-1-17 | OK | R2 |
| C-34 api 停止中の画面 | S0-1-38 | OK | R2 |
| C-35 ログに接続 URL を出さない | S0-1-35 | OK（R3: api・web・db とも0件） | R2・R3 |
| C-36 認証失敗で起動中止 | S0-1-34 | OK（R3: 1.86秒で終了コード1、`28P01` と日本語の中止メッセージ、`postgres://` 0件） | R2・R3 |
| C-37 型の再生成忘れの検知 | S0-2-03 | **OK（R3 で初実施）** | R3 |
| C-38 Lint 違反の検知 | S0-3-02 | OK | R2 |
| C-39 空のテスト DB からのテスト | S0-3-03 | OK（R3 でも `down -v` 直後の空のテスト DB から成功） | R2・R3 |
| C-40 テスト DB 未設定で止まる | S0-3-09 | **OK（B-3 解消）** | R2（要修正）→ R3 |
| C-41 テスト DB に開発 DB を指定すると止まる | S0-3-10 | **OK（B-3 解消）** | R2（要修正）→ R3 |
| C-42 追跡対象に秘密情報が無い | S0-1-28 | OK（検出行はキー名・変数参照・空文字・説明文のみ） | R2・R3 |
| C-45 `npm test` の同時実行 | S0-3-13 | OK（R3 で手順5を初実施。下記） | R2・R3 |
| C-51 down -v からの再現 | S0-3-06 | OK（`down -v` はオーケストレーターが実施、以降を R3 で実施） | R3 |

- C-45 手順5（`down -v` 直後・テスト用 DB が空）: A `rc=0`（7秒）、B `rc=0`。B は「別の npm test が実行中のため、終わるまで待っています」を出し、A の終了の4秒後に終了（単独実行は6秒。B の起動準備が A の実行と重なるため差は単独より短い）。両方とも 9ファイル・140件成功、`FAIL` 0件
- 「人が実施」（C-01〜C-05、C-43、C-44）は対象外。機能レビュー会で人が行う
- 未実施の手動項目: なし

## 9. 受入条件 ↔ 確認の対応（R3 分）
| 受入条件 | 確認 |
|---|---|
| S0-1-05, S0-1-07, S0-3-06 | 1章、D-1 |
| S0-4-06, S0-4-08, S0-4-11, S0-4-17, S0-4-18 | 1章、D-2 |
| S0-1-16, S0-1-26, S0-1-38 | D-3（S0-1-38 は R2 の結果） |
| S0-2-01, S0-2-02, S0-2-03 | 3章、8章 C-18 |
| S0-3-01 | 5章 |
| S0-3-09, S0-3-10 | 4章 |
| S0-3-13 | 8章 C-45 |
| 未カバー | なし（「人」の項目を除く） |

## 10. 編集したファイル
- 追加: `docs/sprints/img/sprint-0-r3-from-zero-pc.png`、`-sp.png`、`sprint-0-r3-db-error-pc.png`、`-sp.png`、`sprint-0-r3-db-recover-pc.png`、`-sp.png`
- 追記: `docs/sprints/sprint-0.md`（動作確認記録に R3）
- 新規: 本書
- `spec/openapi.yaml` は一時的に1行追加し、元に戻した（差分なしを確認済み）
- コミットはしていない

## 11. 実行環境の状態（R3 終了時）
- db healthy、api healthy、web running、deps Exited (0)。公開ポートは `127.0.0.1` のみ
- 最後にシードを再投入済み（ピア50人・タグ30個・承認待ち3件）。health 200
- 機能レビュー会でそのまま D-2〜D-5 を見せられる。D-1 を見せる場合は `down -v` から始める（シードもやり直す）
