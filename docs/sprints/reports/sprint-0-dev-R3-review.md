# Sprint 0 開発 コードレビュー R3（セキュリティ・競合・エラー処理）

- 対象: `git diff main...HEAD` のうち実装コードと設定（packages/*/src のテスト以外、docker-compose.yml、docker/、scripts/、db/、各 package.json、tsconfig・eslint・vitest・vite・drizzle の設定、README）
- 参照: sprint-0.md の受入条件、ADR 0002・0004・0005・0006、CLAUDE.md、開発 R2 のレビューと修正報告
- 件数: 重大 0／要修正 1／提案 4
- 総評: **要修正**（要修正1件はテストの同時実行とマイグレーションの同時実行の排他。修正は小さい。受入条件はすべて満たしているので、オーケストレーターの判断で Sprint 1 冒頭への申し送りとしてもよい）

## 指摘（重大度順）

### [要修正] packages/api/src/test/global-setup.ts:5-12、packages/api/src/db/migrate.ts:12-14 — `npm test` を同時に2つ以上動かすと互いのデータを消し合って失敗する。空の DB へのマイグレーションを同時に2つ動かすと片方が失敗する
- 失敗シナリオ1（実機で再現）: api コンテナで `npx vitest run` を3つ同時に実行した。結果は 5件・7件・7件の失敗（schema.test.ts の制約テスト、seed.test.ts の S0-4-16、db.test.ts の S0-3-11 など）。単独で実行すると 139件すべて成功する
  - `fileParallelism: false` は1回の実行の中だけを直列にする。別々の実行は同じ `scb_test` を共有するため、片方の `reset()`／シードの TRUNCATE が、もう片方のテストの途中に入る
  - このプロジェクトでは developer・tester・reviewer が同じコンテナでテストを並行して実行しうる（今回のレビューのように）。その時に「実装は正しいのにテストが赤い」結果が出て、誤った判断や無駄な修正につながる
- 失敗シナリオ2（実機で再現）: 空の一時 DB に対して、`createDb` で作った2つのプールから `runMigrations` を同時に呼んだ。3回とも、片方が SQLSTATE `23505`（一意制約違反。drizzle の履歴用スキーマ・テーブルの作成が競合）で失敗した。`isConnectionError` は false
  - 実際に起きる例: `docker compose down -v` 直後に `npm test` を2つ同時に動かすと、片方は `globalSetup` で失敗する。`down -v` 直後の起動中に README の `docker compose exec api npm run db:migrate` を実行すると、api の起動時マイグレーションと重なり、api 側が負けると「マイグレーションに失敗したため起動を中止します（code: 23505）」で止まる
  - drizzle の migrator は履歴の確認と適用の間に排他をかけないため、新しいマイグレーションが1件ある時に2つ同時に走っても、同じ SQL を2回流して片方が失敗しうる
- 修正の方向性:
  - `runMigrations` を PostgreSQL のアドバイザリロックで囲む。プールから接続を1本取り（`pool.connect()`）、`select pg_advisory_lock(<固定の番号>)` → その接続で作った drizzle で `migrate` → `pg_advisory_unlock` → `release()`。2つ目は1つ目が終わるまで待ち、終わった後は「適用済み」として何もしない。呼び出し側（index.ts・migrate-cli・global-setup）はプールを渡す形に変える
  - テストの実行全体の排他は `globalSetup` で行う。専用の接続でテスト用のロック（マイグレーション用とは別の番号）を取り、`globalSetup` が返す後片付け関数（teardown）で解放して接続を閉じる。2つ目の `npm test` は1つ目が終わるまで待つ
  - ADR 0004 の「テストは直列」に「別々の実行もロックで直列にする」を1行追記し、受入条件（例: `npm test` を2つ同時に実行 → 両方とも全件成功）を足すとよい

### [提案] docker-compose.yml:5-14（api・web）— コンテナの PID 1 が tsx／Vite で、終了した子孫プロセスを回収しないため、ゾンビプロセスがたまっていく
- 失敗シナリオ（実機で確認）: api の再起動直後はゾンビ 0。`docker compose exec api npm test` などを数回実行した後、`/proc/*/status` で `State: Z`・`PPid: 1` の `esbuild` が 4つ残っていた（vitest・tsx が起動した esbuild が、親の終了後に PID 1 の tsx へ付け替えられ、回収されない）。テストや Lint を実行するたびに増え、コンテナを作り直すまで消えない
  - 実害は小さい（プロセス表を使い切るには数万回の実行が要る）が、開発中ずっと上げっぱなしにする構成なので片付けておくとよい
- 修正の方向性: `x-node` に `init: true` を足す（Docker の小さな init が PID 1 になり、ゾンビを回収し、SIGTERM も子へ中継する）。`docker compose stop` の時間と終了コードが変わらないことを確かめる（今は api・web とも約0.7秒・終了コード 143）

### [提案] README.md:48-52 — DB のパスワードと環境変数ファイルが食い違った時の案内が無く、`up --wait` が約2分待ってから失敗する
- 失敗シナリオ（コードと受入条件 S0-1-34 の前提からの推論。パスワードを変える操作は環境変数ファイルに触れるため実行していない）: 環境変数ファイルを消して `init-env.sh` を再実行すると、新しいパスワードが作られる。DB のボリューム（`pgdata`）は古いパスワードのまま残るため、api は `28P01` で「データベースの認証に失敗したため起動を中止します」を出して `process.exit(1)` する。ところが api は `tsx watch` で動いており、子が終了しても tsx（PID 1）は次のファイル保存を待ち続けるので、コンテナは「Up」のまま。healthcheck は `start_period` の120秒が過ぎるまで失敗を数えないため、`docker compose up -d --build --wait` は約2分待ってから unhealthy で失敗する。README の「困った時」にはこの症状が無い
  - `init-env.sh` 自体は既存のファイルを上書きしない（2回目の実行は安全）ので、起きるのは人がファイルを消した時だけ
- 修正の方向性: README の「困った時」に「`docker compose logs api` に『認証に失敗』→ 環境変数ファイルを作り直した場合は `docker compose down -v` で DB のボリュームも作り直す（データは消える。シードで戻す）」を足す。`init-env.sh` の冒頭コメントにある「上書きすると DB ボリュームのパスワードと合わなくなる」を README にも書く

### [提案] README.md:16、scripts/install-deps.sh:17-20 — api・web を起動したまま依存を変えて `up` すると、動いているコンテナの足元で `npm ci` が node_modules を作り直す
- 失敗シナリオ（推論。実行すると依存の入れ直しで環境を壊すため再現はしていない）: Sprint 1 でパッケージを追加し、api・web を上げたまま `docker compose up -d --build --wait` を実行する。イメージ（Dockerfile）は変わらないので api・web のコンテナは作り直されず動き続けるが、deps は依存の変化を検知して `npm ci` を実行し、共有ボリュームの node_modules を消して入れ直す。その間に api のファイルを保存すると、tsx watch が子を再起動して「モジュールが見つからない」で落ち、次に保存するまで API が止まる。Vite も node_modules 内の事前バンドルのキャッシュを失う
  - README 16行目の「動いている api / web の依存を消さないため」は依存に変化が無い時だけ成り立つ
- 修正の方向性: README に「依存を追加・変更した時は `docker compose down` の後に起動手順 2」を書く（または、依存が変わった時は `up` の後に `docker compose restart api web` を実行する）。Sprint 1 で依存を足す前に入れておくと迷わない

### [提案] docker/dev.Dockerfile:2-4 — コンテナを root で動かしているため、Linux のホストではコンテナが作ったファイルが root の持ち物になる
- 失敗シナリオ（Linux ホストでの推論。手元は Windows の Docker Desktop で、所有者の問題は表に出ない）: `docker compose exec api npm run db:generate` で作られる `db/migrations/*.sql`・`meta/*.json`、`npm run gen:types` で作られる `packages/shared/src/openapi.d.ts` は、バインドマウント越しに uid 0 の持ち物になる。Linux のホストの利用者はそれらを編集・削除・`git checkout` できず、`sudo` が要る。また依存のインストールスクリプト（現状は esbuild のみ。fsevents は Linux では入らない）も root で、マウントされたリポジトリ全体（秘密のファイルを含む）を読み書きできる
- 修正の方向性: 開発用イメージでは node イメージの `node` ユーザー（uid 1000）で動かす（`USER node`。名前付きボリュームの node_modules は初回作成時に所有者を合わせる必要がある）。対象を Windows／macOS の Docker Desktop に限るなら、その前提を README の「必要なもの」に書くだけでもよい

## 前ラウンド指摘の反映確認（コードレビュー R2 の提案6件）
| 指摘 | 判定 | 確認した内容 |
|---|---|---|
| 提案1 DB／API 無応答時の上限 | 済 | health.ts: ping だけを `PING_TIMEOUT_MS`（2秒）で打ち切り、決着後は必ず `clearTimeout`。打ち切った ping の Promise にも `Promise.race` が受け手を付けているので、後から失敗しても未処理の拒否にならない。プール全体の `query_timeout` は付けていない。web: `AbortController`＋5秒、中断は status 0 の `API_UNREACHABLE`、`finally` で `clearTimeout`。新たな問題は見つからなかった |
| 提案2 `onError` と `HTTPException` | 済（申し送り） | docs/backlog.md 36行目に Sprint 1 への申し送りとして記載あり |
| 提案3 PORT の表記・空白だけの秘密の値 | 済 | env.ts: PORT は `/^[0-9]+$/` を通してから 1〜65535 の整数を確認、未設定・空文字は 3000。必須の値は `.trim().min(1)`。エラー文は zod のメッセージを使わず変数名だけから作るため値が出ない |
| 提案4 DB 名の二重管理 | 済 | `DATABASE_URL` は `${POSTGRES_DB}` から組み立て。`scb_test` は初期化 SQL と同名であることをコメントで明記 |
| 提案5 ポートの公開範囲 | 済 | db・api・web とも `127.0.0.1:` に限定。`docker compose ps` で 127.0.0.1 だけであることを確認 |
| 提案6 マイグレーション適用手順 | 済 | README 31行目に `db:migrate`／`restart api` と、自動で適用されない理由を記載 |

## 確認した観点（指摘ゼロのものも含む）
### セキュリティ
- 秘密の値の置き場所: compose は `${...}` 参照だけ。接続 URL にパスワードを入れず `PGPASSWORD` で渡す。追跡されている環境変数系のファイルは雛形だけ（`.gitignore` で実ファイルを除外）
- ログ・エラー応答: `logError` は日本語の説明と英数字の code だけ。health の 503・`onError` の 500 は固定文言で、例外の中身を返さない。index.ts・CLI の環境変数エラーは変数名だけ。web は API の message を React のテキストとして描画するので HTML として解釈されない
- README: 秘密の値を表示させる手順（環境変数ファイルの中身の表示、`compose config` など）は無い
- init-env.sh: 既存のファイルがあれば何もしない（上書きしない）。`openssl rand -hex 24` で48文字を確かめてから、`umask 077` で一時ファイルに書いて `mv`。失敗時は `trap` で一時ファイルを消す。生成した値は表示しない。CR を除去して Windows の改行の雛形にも対応
- 公開範囲: ホスト側は 127.0.0.1 のみ。Vite は既定で環境変数ファイルの配信を拒否し（`server.fs.deny`）、`envDir` は packages/web なのでリポジトリ直下の秘密は画面に埋め込まれない。PostgreSQL はパスワード認証
- 依存の入れ方: `npm ci`（ロックファイルどおり・整合性ハッシュで検証）。取得元はすべて registry.npmjs.org とワークスペース。インストールスクリプトを持つのは esbuild（3か所）と fsevents（Linux では入らない）だけ
- Dockerfile とコンテナの権限: root で動作（提案5）。特権モード・ホストのソケットのマウントは無い
- SQL インジェクション: TRUNCATE は定数のテーブル名からだけ組み立て。その他は drizzle の引数化された問い合わせ
### 競合
- 起動順: db（healthy）→ deps（正常終了）→ api／web。api は待ち受けを先に始め、マイグレーション完了まで 503
- 再起動: `docker compose restart db` の後、api は `57P01` の切断ログを1行出すだけで落ちず、health は 200 のまま戻ることを実機で確認
- マイグレーションの同時実行: 排他なし（要修正）
- テストの直列実行: 1回の実行の中は直列。別々の実行どうしは排他なし（要修正）
- シードの2回実行: `db:seed` を2つ同時に実行し、両方とも終了コード0・同じ件数で終わることを確認（TRUNCATE の排他ロックで順番に処理される）
- api と web の同時起動: どちらも deps の完了を待つので、npm ci が同時に走ることはない。起動後に依存を変えた場合は提案4
### エラー処理
- 例外の握りつぶし: health の `catch` は意図どおり（DB 不通として 503。ログを出さないのは healthcheck のたびに出るのを避けるため、とコメントあり）。web の `readJsonOrUndefined` は本文が JSON でない時の `API_UNREACHABLE` への読み替えで、意図どおり
- プロセスの終了コード: 環境変数の誤り・マイグレーションの中止・CLI の失敗はすべて1。watch 下で終了しても container が残る点は提案3
- 未処理の Promise の拒否: `startMigrations` の `attempt` は全体を `try/catch`。`void` で捨てている Promise は拒否しない。プールの `error` イベントを受けている
- プールの後片付け: CLI と `globalSetup` は `finally` で `pool.end()`。api 本体は終了時に閉じないが、開発用でプロセスごと終わるため問題なし
- SIGTERM での停止: api・web とも `docker compose stop` で約0.7秒・終了コード 143（SIGTERM による終了）。処理中の要求を待つ穏やかな停止はしないが、開発用としては十分

## 作業メモ
- 確認のため、DB コンテナに一時 DB `scb_race_test` を作って削除し、api コンテナの `/tmp` に検証用スクリプトを置いて実行後に削除した。リポジトリのファイルは変更していない
- 開発 DB にシードを2回（同時）投入した（シードは何度実行しても同じ状態になる）
- api と web を一度 `stop` → `up` した（停止時間の計測のため。現在は healthy で稼働中）
