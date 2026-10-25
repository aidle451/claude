# Sprint 0 最終レビュー R3（保守性・一貫性／修正による劣化の再確認）

- 実施: reviewer、2026-10-24
- 対象: `git diff main...HEAD`（ブランチ sprint/0、最新 9c963a6、42コミット）
- 観点: 保守性・一貫性（命名、責務の分離、重複、ファイルの肥大化、日本語コメントの「なぜ」、Sprint 1 の開発者が迷わず使える構造）、R1・R2 の修正による劣化の再確認（テスト・Lint・型チェックの全件実行、README と CLAUDE.md の開発コマンドと実際の一致）
- 再実行による確認（起動中の環境で、読み取りとテスト・ビルドのみ。作業ツリーは変更していない。`git status --porcelain` は0行）
  - `docker compose exec -T -w //app api npm test` → 終了コード0。api 9ファイル 144件、shared 1ファイル 3件、web 2ファイル 30件、すべて成功（R2 の 140件から外部キーのテスト4件が増えた分だけ増加）
  - `docker compose exec -T -w //app api npm run lint` → 終了コード0（api・shared・web）
  - `docker compose exec -T -w //app api npm run typecheck` → 終了コード0（api・shared・web）
  - CLAUDE.md・README の個別のコマンド: `web npm test`（30件）、`web npm run lint`・`typecheck`（0）、`api npm test -w @scb/shared`（3件）→ すべて成功
  - web の本番ビルド（`tsc --noEmit` と `vite build`。出力先はコンテナ内の一時フォルダ）→ 成功
  - `docker compose ps` → db・api・web の公開ポートは `127.0.0.1:` のみ。api は healthy
- 社内フック: 止められた操作なし。雛形ファイルと環境変数ファイルは開いておらず、コマンドにもその名前は含めていない（`.gitignore` の効き目は机上で確かめた。下記）

## 指摘（重大度順）

重大 0 ／ 要修正 2 ／ 提案 6

### [要修正] packages/api/src/db/schema.ts:1 と docs/design/data-model.md:118 — DB スキーマの「正本」が互いに相手を指している
- 失敗シナリオ: schema.ts の1行目は「正本は docs/design/data-model.md §2 で、食い違ったらそちらに合わせる」、data-model.md §3 の表（:118）は「正本: Drizzle のスキーマ定義（schema.ts）。この文書と一致させる」と書いている。Sprint 1 でセッションや列の追加を行い、両者に食い違いが見つかった時（例: developer が schema.ts に列を足し、architect の data-model 更新が遅れた）、developer は schema.ts のコメントに従って schema.ts を data-model に戻し、architect は data-model.md に従って文書を schema.ts に合わせる、と逆向きの修正が起こりうる。CLAUDE.md の「仕様ファースト」（仕様が先、実装を合わせる）は API についてだけ書かれており、DB についての決め手が無い
- 修正の方向性: どちらか一方に決めて両方の記述をそろえる。CLAUDE.md の考え方に合わせるなら「設計の正本は data-model.md（architect が先に更新）、マイグレーション生成の入力は schema.ts」と役割を分けて書き、data-model.md:118 の「正本」の行を「生成の入力」などの言葉に変える（architect の担当）。schema.ts のコメントはそのままでよい

### [要修正] CLAUDE.md:31-34、docs/sprints/sprint-0-checklist.md:110-119（C-21）、README.md:36-37 — 個別の Lint・型チェックのコマンドに shared が含まれていない
- 失敗シナリオ: api コンテナの作業フォルダは `/app/packages/api`、web は `/app/packages/web` のため、CLAUDE.md の `docker compose exec -T api npm run lint` / `web npm run lint` は api と web だけを検査し、`packages/shared/src` は一度も Lint されない。型チェックも、api の `tsc` が import をたどって `shared/src/index.ts` と `openapi.d.ts` は検査するが、どこからも import されない `shared/src/openapi.test.ts`（と `shared/vitest.config.ts`）は検査されない。たとえば Sprint 1 で shared に共通の定数やエラーコードを足して未使用の import を残す、または openapi.test.ts で型の誤りを入れると、CLAUDE.md の手順（エージェントが従うもの）と確認手順書 C-21 の7コマンドはすべて終了コード0になるが、README の「全パッケージをまとめて」（`-w //app ... npm run lint`）や今後の CI では失敗する。テストだけは `npm test -w @scb/shared` で個別に案内されており、Lint・型チェックとの扱いが不ぞろいになっている
- 修正の方向性: CLAUDE.md の Lint・型チェックに `docker compose exec -T api npm run lint -w @scb/shared`（typecheck も同様）を加えるか、README と同じ全パッケージ版（`docker compose exec -T -w //app api npm run lint` など）を主に案内する。C-21 にも shared の2行を足す（tester の担当）。README:36-37 も同様にそろえる

### [提案] docs/design/data-model.md:134 — シードの固定値の正本が「実装計画 Task 5」になっている
- 失敗シナリオ: Sprint 1 でログインの初期候補やデモ用のピアを足す時、シードの値を変える場所が「Sprint 0 の実装計画」（`docs/superpowers/plans/2026-10-24-sprint0-kiban.md`、過去のスプリントの作業計画）とされているため、終わったスプリントの計画書を書き換えるのか、data-model §4 と `seed-catalog.ts` だけを変えるのかで迷う
- 修正の方向性: 「固定値は `seed-catalog.ts` と §4 を正とし、実装計画 Task 5 は Sprint 0 時点の記録」と書き換える（architect）

### [提案] packages/api/src/db/schema.test.ts:235・244・254・265 — R2 で足した外部キーのテスト4件の名前に受入条件 ID が無く、「（最終レビューR2）」というレビューの回の名前が入っている
- 失敗シナリオ: ほかの自動テストは「S0-4: …（S0-4-23）」のように受入条件 ID で検索でき、受入条件の表とつながっている。この4件は sprint-0.md の受入条件にも対応表にも行が無く、ID で突き合わせる時に漏れる。Sprint 1 以降、テストを受入条件 ID で数える運用だと「どの受入条件のテストでもない」4件になり、レビュー回の名前は時間が経つと意味が分からなくなる
- 修正の方向性: 受入条件に「存在しない peer / tag を参照すると 23503」「ピアの削除で関連行が CASCADE で消える」の2行（例: S0-4-27・28）を足し、テスト名の「（最終レビューR2）」をその ID に置き換える。Sprint 1 の改善候補でもよい

### [提案] packages/api/src/app.ts:9・routes/health.ts:10 と packages/web/src/api/client.ts:5・connection-status.ts:21 — ベースパスとエラーコードの文字列が api と web で別々に書かれている
- 失敗シナリオ: `'/api/v1'` は app.ts と client.ts（ほかに vite.config.ts の `/api`、compose の healthcheck）、`'DB_UNAVAILABLE'` は health.ts と connection-status.ts に文字列で重複している。openapi の `Error.code` は `string`（pattern のみ）のため生成型でも縛れない。Sprint 1〜3 で 403・409 用のコード（自分宛・既接続・重複申請など）が増えると、api 側で綴りを変えた時に web の分岐が黙って既定の表示に落ち、型チェックもテスト（それぞれ自分の側の文字列で書かれている）も通る
- 修正の方向性: Sprint 1 で 409/403 を加える時に、openapi の `Error.code` を enum にして生成型で両側を縛るか、`@scb/shared` に定数として置く（architect が仕様側で決める）。今すぐの修正は不要

### [提案] packages/api/src/log.ts:8-20 と packages/api/src/db/migrate.ts:31-83 — 例外の cause をたどる処理が2か所にあり、接続エラーの判定がマイグレーションの適用と同じファイルにある
- 失敗シナリオ: `errorCode`（log.ts）と `isConnectionError`（migrate.ts）が、それぞれ別の書き方で cause の連鎖を循環対策付きでたどっている（AggregateError を見るのは片方だけ）。Sprint 1 で Drizzle の包み方が変わった時に片方だけ直されるおそれがある。また `isConnectionError` は起動時の再試行（migrate-on-startup.ts）だけが使う判定で、`runMigrations` と責務が異なるため、Sprint 1 で health や申請 API が同じ判定を使いたい時に「マイグレーションのモジュール」から import することになる
- 修正の方向性: `db/errors.ts` などに cause をたどる共通関数と `isConnectionError` を移し、log.ts と migrate-on-startup.ts から使う。動作は変えない整理なので Sprint 1 の改善候補でよい

### [提案] docs/decisions/0006-秘密情報と.envの扱い.md:15 — R2 の修正（`.gitignore` の `.env.*` と雛形の除外）が ADR に反映されていない
- 失敗シナリオ: ADR は「`.env` は `.gitignore` 対象」とだけ書いている。後で `.gitignore` を整理する人が `.env.*` と `!.env.example` の2行の理由（退避ファイルや init-env.sh の一時ファイルを誤ってコミットしない）を ADR から読み取れず、消してしまうと R2 要修正1 の問題が再発する（`.gitignore` 内のコメントはあるので軽微）
- 修正の方向性: ADR 0006 の該当行に「`.env` と `.env.*`（雛形を除く）を無視する。理由: 退避・一時ファイルの誤コミット防止（最終レビュー R2）」を追記する

### [提案] docs/sprints/sprint-0.md:248 — 履歴のダミー認証情報の対応で、取り込み後の後始末と確認の手順が記録されていない
- 失敗シナリオ: 進捗ログには「スカッシュマージで取り込み、sprint/0 ブランチを削除する」とあるが、R2 で挙げた「参照履歴（reflog）の期限切れと `git gc`」と「取り込み後に `git log -p main` で該当の値が0件であることを確かめる」が無い。ブランチを消しても、手元の参照履歴から2コミットはしばらく取り出せる（リモートは未設定なので公開はされないが、後でリポジトリ全体を複製・移動した時に残りうる）。また、スカッシュマージのコミットメッセージを Conventional Commits・日本語で書くこと（例: `feat: Sprint 0 開発環境と接続確認画面を追加`）も決めておくと、main の履歴が読みやすくなる
- 修正の方向性: 進捗ログの同じ行に、取り込み後の reflog の期限切れ・gc と、`git log -p main` での0件確認、スカッシュのコミットメッセージの案を追記する（取り込み自体はユーザーの指示を待つ方針のままでよい）

## 前ラウンド指摘の反映確認（最終レビュー R2、9c963a6）
| R2 の指摘 | 判定 | 確認内容 |
|---|---|---|
| 要修正1 退避ファイルが Git の無視対象でない | 済 | `.gitignore` に `.env.*` と `!.env.example` を追加（理由のコメント付き）。雛形は引き続き追跡されている（`git ls-files` で1件）。退避先の例 `.env.bak-c01`・`.env.bak-c44` と init-env.sh の一時ファイル `.env.tmp.<番号>` は `.env.*` に一致し、否定パターンには一致しないため無視される（机上確認。名前を含むコマンドは実行していない）。C-01・C-44 に注記と `git status --porcelain` の確認を追加。注記の「末尾に `.bak-c01` を付ける」は `.env.*` に一致する形で正しい。人による実機確認は tester の報告どおり未実施（機能レビュー会で C-01 の中で確かめられる） |
| 要修正2 履歴のダミー認証情報 | 済（記録のみ。一部は本書の提案6） | 進捗ログにスカッシュマージと取り込み後のブランチ削除の方針、取り込みはユーザーの指示時のみ、を記録。reflog・gc と取り込み後の確認手順が無い点を提案6とした |
| 提案1 外部キーのテストが無い | 済 | schema.test.ts に4件。CHECK を満たす向きで入れて 23503 だけで拒否されることを確かめており、from/to・peer_a/peer_b・peer_id/tag_id の両側を見ている。削除のテストは消すピアを両側に置き、ほかの行が残ることまで件数で確かめている（`.references` を消すと失敗する作り）。今回の実行で成功。テスト名の ID は本書の提案2 |
| 提案2 シードのトランザクションのテスト | 済（Sprint 1 の改善候補に記録） | sprint-0.md 改善候補に記載を確認 |
| 提案3 schema.ts と SQL のずれの検知 | 済（Sprint 1 の改善候補に記録） | 同上 |
| 提案4 C-46 の改行 | 済 | 手順1が `-w '%{http_code}\n'` の1行になった |

R2 の修正による劣化: なし（全テスト・Lint・型チェック・ビルドが成功、作業ツリーに余計なファイル無し、追加テストは他のテストと同じ `beforeEach` の reset に乗っており実行順に依存しない）

## 確認した観点
- 命名
  - ファイル: `migrate.ts`／`migrate-cli.ts`／`migrate-on-startup.ts`、`seed.ts`／`seed-data.ts`／`seed-catalog.ts`／`seed-cli.ts`、`advisory-lock.ts`、`truncate.ts` は役割が名前から分かり、テストは対象と同名の `.test.ts`。web は `api/`・`components/` の分け方で、Sprint 1 で画面を足す場所が明確
  - 関数・定数: `makeCheckDb`・`startMigrations`・`runMigrations`・`truncateBusinessTables`・`resolveTestDatabaseUrl`・`LOCK_KEYS`・`BUSINESS_TABLES` など、動詞と対象がそろっている
  - テスト名: 受入条件 ID の付与は R1 で補われ、ID の無いものは R2 で足した4件（提案2）と、表に名前で引かれている S0-2-02 の1件など少数
  - コミット: 42件すべて Conventional Commits・日本語。scope は sprint0・api・web・db・shared。main への取り込みはスカッシュ予定のため、その1件のメッセージが重要（提案6）
- 責務の分離: app.ts は組み立てだけで依存を注入（テストで差し替え可能）、health のタイムアウト・起動時の再試行・ロック・切り詰めはそれぞれ別モジュール。接続エラーの判定の置き場所だけが惜しい（提案4）。担当（architect・developer・tester）ごとのファイルの境界は CLAUDE.md の表どおり
- 重複: cause をたどる処理（提案4）、ベースパスとエラーコードの文字列（提案3）。環境変数の検証・ログの方針は env.ts・log.ts に集約され、CLI 2本の終了処理は同じ形でそろっている
- ファイルの肥大化: 実装ファイルは最大でも seed-data.ts 193行、テストは最大 schema.test.ts 317行。分割は不要
- 日本語コメントの質: ほぼすべてに「なぜ」がある（例: health の ping を setTimeout で切る理由、接続エラーの文言を完全一致で比べる理由、`fsModuleCache: false` の理由、compose の `init: true`・npm を介さない起動の理由、install-deps.sh の「なぜ」）。食い違いは schema.ts の正本の記述（要修正1）だけ
- Sprint 1 の開発者が迷わず使える構造: ルートの追加先（`routes/` と `createApp` の依存注入）、型の取り込み（`@scb/shared` の `HealthResponse`・`ApiError`）、テスト用 DB（`createTestDb` と `reset`）、テーブル追加時に `BUSINESS_TABLES` を更新する注意（truncate.ts のコメント）が揃っている。迷いうる点は DB の正本（要修正1）、shared の検査（要修正2）、シードの正本（提案1）
- R1・R2 の修正による劣化: 全件実行（上記）、README の各コマンドと CLAUDE.md の各コマンドを実際に実行して成功を確認。README の `-w //app` の書き方（B-6）も Git Bash で動作。README と CLAUDE.md のコマンドの差（`-T` の有無、CLAUDE.md に `db:generate`・`db:migrate` の記載が無い）は動作に影響しないが、shared の Lint・型チェックが抜けている点は要修正2
- セキュリティの再確認（R2 からの変化分）: `.gitignore` の追加で雛形の追跡が外れていないこと、追加テストの SQL の文字列連結はテスト内の固定値だけであること、テストの固定値に認証情報らしき値が無いこと（パスワード無しの接続 URL のみ）

## 総評
- 要修正（2件。どちらも文書・手順の修正で、アプリのコードの変更は不要）
  - 要修正1（DB の正本の食い違い）は architect が data-model.md の1行を直せば解消する
  - 要修正2（shared の Lint・型チェックの抜け）は CLAUDE.md・README・C-21 に shared の行を足せば解消する
- コードの保守性・一貫性はよく、R1・R2 の修正による劣化は見つからなかった（テスト 177件・Lint・型チェック・ビルドすべて成功）。上の2件を直せば、機能レビュー会と main への取り込み（スカッシュ）に進んでよい。提案1〜6は Sprint 1 の改善候補に入れてもよい

## 実装担当の対応（README の要修正）
- 反映: README の「Lint」「型チェック」の行（36〜37行目）に shared の分を追記した。並びは CLAUDE.md の開発コマンドと同じ api / web / shared の順
  - `docker compose exec -T api npm run lint -w @scb/shared`
  - `docker compose exec -T api npm run typecheck -w @scb/shared`
- 変更したファイル: README.md のみ
- 実行結果: 上の2コマンドとも終了コード0（lint は警告0、tsc はエラーなし）
- 疑義・残課題: README の他のコマンドは `-T` なし、CLAUDE.md は `-T` ありで表記が混在している。どちらでも動くが、そろえるかは判断を仰ぎたい

## 設計担当（architect）の対応
| 指摘 | 対応 | 変更箇所 |
|---|---|---|
| 要修正1 DB の正本の食い違い | 反映。§3 の「正本」の行を「設計の正本は data-model.md、schema.ts はマイグレーション生成の入力。食い違えば文書を先に直してから schema.ts を直す（CLAUDE.md「仕様ファースト」）」に書き換えた。schema.ts のコメントは変更なし（双方の記述がそろった） | `docs/design/data-model.md` §3 |
| 提案 シードの固定値の正本 | 反映。§4 冒頭を「固定値の正本は `seed-catalog.ts` と §4 で両者を一致させる。実装計画 Task 5 は Sprint 0 時点の記録で以後は更新しない」に書き換えた | `docs/design/data-model.md` §4 |
| 提案 ADR 0006 に `.gitignore` の理由が無い | 反映。「値の置き場所と生成」に、`.env` に加えて `.env.*` を無視し雛形だけを例外とすること、その理由（退避・一時ファイルの誤コミット防止。最終レビュー R2）を追記した | `docs/decisions/0006-秘密情報と.envの扱い.md` |
| 提案 外部キーのテストに受入条件 ID が無い | 受入条件の追加分を反映。「開発 R2 で追加した受入条件」の表に S0-4-27（存在しない peer／tag の参照で 23503）、S0-4-28（ピア削除で関連行が CASCADE で消え、ほかのピアの行は残る）を追加。出どころは最終レビュー R2・R3。表以外は変更していない。テスト名の置き換えは tester／developer の担当 | `docs/sprints/sprint-0.md` |

### 変更したファイル
- `docs/design/data-model.md`
- `docs/decisions/0006-秘密情報と.envの扱い.md`
- `docs/sprints/sprint-0.md`（受入条件の表のみ）

### 追加・変更した API
- なし

### 追加した受入条件
- S0-4-27（自動）: 存在しない peer／tag の id を参照して `peer_tags`・`connections`・`connection_requests` に挿入 → SQLSTATE 23503 で失敗
- S0-4-28（自動）: ピアを1人削除 → そのピアを参照する `peer_tags`・`connections`・`connection_requests` の行が CASCADE で消え、ほかのピアの行は残る

### 未決事項・担当外
- `packages/api/src/db/schema.test.ts` の外部キーのテスト4件の名前の「（最終レビューR2）」を S0-4-27・S0-4-28 に置き換える作業は担当外のため未実施（tester または developer）
- ID の重複が無いことは確認済み（S0-4-26 の次から採番）

## 修正対応（tester）

### 指摘への回答
| 指摘 | 回答 | 変更箇所 |
|---|---|---|
| 要修正 C-21 に shared の Lint・型チェックが無い | 反映。C-21 の実行コマンドに `docker compose exec -T api npm run lint -w @scb/shared` と `docker compose exec -T api npm run typecheck -w @scb/shared` を追加（計9コマンド） | `docs/sprints/sprint-0-checklist.md` C-21 |
| 提案 外部キーのテスト名に受入条件 ID が無い | 反映。テスト名末尾の「（最終レビューR2）」を、23503 の3件は「（S0-4-27）」、CASCADE の1件は「（S0-4-28）」に置き換えた。テスト本体は変更なし | `packages/api/src/db/schema.test.ts`:235・244・254・265 |
| 同上（確認手順書の対応表） | 反映しない。対応表は手動・人の確認項目だけを載せる表で、S0-4-27・28 は自動テストのため該当行が無い | なし |

### 実行コマンドと結果（すべて Docker 経由）
| コマンド | 終了コード | 結果 |
|---|---|---|
| `docker compose exec -T api npm run lint` | 0 | 警告0 |
| `docker compose exec -T api npm run typecheck` | 0 | |
| `docker compose exec -T api npm test` | 0 | 144件成功／失敗0（9ファイル） |
| `docker compose exec -T api npm run lint -w @scb/shared` | 0 | 警告0 |
| `docker compose exec -T api npm run typecheck -w @scb/shared` | 0 | |
| `docker compose exec -T api npm test -w @scb/shared` | 0 | 3件成功／失敗0 |
| `docker compose exec -T web npm run lint` | 0 | 警告0 |
| `docker compose exec -T web npm run typecheck` | 0 | |
| `docker compose exec -T web npm test` | 0 | 30件成功／失敗0 |

- 前回からの差分: 新たに失敗したテスト・回復したテストなし（テスト名の変更のみ）

### 受入条件 ↔ テスト
| 受入条件 | テスト |
|---|---|
| S0-4-27 | schema.test.ts の 23503 のテスト3件（connections／connection_requests／peer_tags） |
| S0-4-28 | schema.test.ts の CASCADE のテスト1件 |
