# Sprint 0 動作確認 R2（異常系・状態変化）報告

- 実施: tester（モードC R2）／2026-10-24／ブランチ sprint/0
- 範囲: R1 の修正（B-1 アイコン、ホットリロード）の再確認、手順書「2. R2 異常系・状態変化」（C-31〜C-42・C-45）、オーケストレーター指示の追加項目（db の一時停止、api の再起動、不正な入力、連続の再読み込み、200% 拡大）
- 実施しないもの: C-37（`spec/openapi.yaml` の一時編集が必要。今回の指示に含まれず許可なし）、C-43・C-44（人が実施）、C-45 手順5（`down -v` は今回行わない。代わりに C-39 でテスト用 DB を空にした直後に同時実行を行った）
- 総評: **重大0／要修正1／軽微2**。R1 の不具合 B-1 は解消。異常系の画面表示・復帰は PC・スマホとも期待どおり。テスト DB の保護（C-40・C-41）で、止まりはするが案内の日本語メッセージが出ない不具合を見つけた（B-3）

## 結果一覧
| 手順 | 受入条件 | 結果 | 要点 |
|---|---|---|---|
| B-1 再確認 | S0-1-26 前半 | OK | ブラウザを閉じて開き直し（キャッシュなし）で初回読み込み。コンソールのエラー・警告0件。`/favicon.ico` の要求なし、`/favicon.svg` が 200（curl でも `200 image/svg+xml`） |
| C-17 ホットリロード | S0-1-26 後半 | OK | `App.tsx` に一時的に `<p>HMR確認R2</p>` を追加 → 再読み込みなしで約2秒以内に画面へ反映、web のログに `hmr update /src/App.tsx`。元に戻すと表示も消えた。`git diff --exit-code -- packages/web/src/App.tsx` が終了コード0（差分なし） |
| C-31 | S0-1-16 | OK | `stop db` 直後の health: 503・本文 `{"code":"DB_UNAVAILABLE","message":"データベースに接続できません"}`、所要 2.26秒（3000・5173 とも）。api は running（healthy のまま）。`start db` 後 0秒（初回の要求）で 200。再起動回数 0 → 0 |
| C-32 | S0-1-26 DB 部分 | OK | PC・スマホとも「データベースに接続できません」＋「しばらくしてから、ページを再読み込みしてください」。復帰後の再読み込みで「接続OK」。コンソールは health の 503 が2件（想定どおり） |
| db 一時停止（指示） | — | OK | `pause db` 中の health は 503 を 2.27秒で返す（12件同時でも全件 503・各 2.2秒）。画面は約4.5秒で「データベースに接続できません」になり「確認中…」で止まらない（PC・スマホ）。`unpause` 直後の health は 200。ps の healthy 表示も数秒で戻った |
| C-33 | S0-1-17 | OK | `stop db && restart api` の3秒後、api は running（health: starting）、health 503。`start db` 後3秒で 200。ログに「3秒後にマイグレーションを再試行します」2回 →「マイグレーションを適用しました」。再起動回数 0 |
| C-34 | S0-1-38 | OK | PC・スマホとも「APIに接続できません」＋補足。表示までの時間は約5秒（下の補足1）。`start api` 後 7秒で healthy、再読み込みで「接続OK」 |
| api 再起動（指示） | — | OK | `restart api` → `up -d --wait api` が終了コード0、6秒で healthy。再起動後のログは「API サーバーを起動しました」「マイグレーションを適用しました」の2行のみ、error・warn 等 0件 |
| C-35 | S0-1-35 | OK | C-31・C-33 の後、api・web とも全ログで `postgres://` 0件 |
| C-36 | S0-1-34 | OK | 2.12秒で終了コード1（再試行しない）。出力に「データベースの認証に失敗したため起動を中止します（code: 28P01）」。手順2の `postgres://` は 0件（補足3） |
| 不正な入力（指示） | S0-1-42 相当 | OK（軽微1件） | 500 は0件。アプリに届く要求はすべて `{code,message}` の JSON（下の表）。Node の HTTP 解析で止まる2種だけ本文が空（不具合 B-4） |
| C-38 | S0-3-02 | OK | `env.test.ts` に未使用変数を追加 → lint 終了コード1（`no-unused-vars` 1件）。元に戻して `git diff` なし、lint 終了コード0 |
| C-39 | S0-3-03 | OK | `scb_test` のスキーマを作り直して空にした直後、`npm test` を2つ同時に実行 → 両方とも終了コード0、140件成功。実行後 `\dt` に業務5テーブル |
| C-40 | S0-3-09 | **要修正1件** | 終了コード1、`postgres://` 0件、peers 50 → 50（安全側には止まる）。ただし `TEST_DATABASE_URL` を含む日本語エラーが出ない（不具合 B-3） |
| C-41 | S0-3-10 | **要修正（B-3 と同じ）** | 終了コード1、`postgres://` 0件、peers 50 → 50。日本語エラーが出ない |
| C-42 | S0-1-28 | OK | 手順1で4行、手順2で1行。いずれもキー名・変数参照・テストの空文字で、値ではない（下の補足4）。手順3は `${...}` 参照のみ、接続 URL にパスワードなし |
| C-45 | S0-3-13 | OK | 単独 6秒。同時実行: A `rc=0` 318→324、B `rc=0` 319→329（B の終了は A の5秒後＝A の終了を待ってから実行）。両方 140件成功、FAIL 0件。B に「別の npm test が実行中のため、終わるまで待っています」 |
| C-45 追加 | S0-3-13 | OK | 3つ同時（0.3秒間隔）: 全部 `rc=0`・140件成功、終了は 345／350／355 と順番に5秒間隔。空のテスト DB からの2つ同時（C-39 の後）も両方成功 |
| 状態変化（追加） | S0-3-13 | OK | 実行中の A の vitest を `kill -9` で強制終了 → A は `rc=137`、待っていた B はすぐ走り出して `rc=0`・140件成功。終了後のアドバイザリロック 0件、残ったプロセス・接続なし |
| 連続の再読み込み（指示） | — | OK | 約0.13秒間隔で10回の再読み込みを PC・スマホでそれぞれ実施。最後は「接続OK」、レイアウト崩れなし、この間のコンソールエラー・警告 0件、api・web のログのエラー 0件 |
| 200% 拡大（指示） | — | OK（軽微1件） | 文字だけの拡大はこの道具では指定できないため、スマホ幅の 200% のページ拡大に相当する幅 188px で確認。タイトル（幅136px）ははみ出さず、横スクロールなし（ページ全体の幅＝表示幅）。DB 停止時の長い文言では本文の列が43px 幅まで狭まる（不具合 B-5） |
| テスト・Lint | C-21 | OK | 下の表。7件すべて終了コード0 |
| ログ | 共通ルール6 | OK（想定どおりのもののみ） | `logs --tail=100 api web`: 44行、`postgres://` 0件、warn 0件。error 14行はすべて C-34 の api 停止中の web のプロキシの記録（`[vite] http proxy error: /api/v1/health` と `Error: getaddrinfo ENOTFOUND api` が7組）。api 側は 57P01（DB 停止による切断）の通知のみ |

## 不正な入力の結果（`curl`、api に直接 3000）
| 要求 | 状態 | Content-Type | 本文 |
|---|---|---|---|
| `GET /api/v1/nope`、`/`、`/api`、`/api/v1`、`/api/v1/health/extra` | 404 | application/json | `{"code":"NOT_FOUND","message":"指定されたAPIは存在しません"}` |
| `POST`・`PUT`・`DELETE`・`PATCH`・`OPTIONS /api/v1/health` | 404 | application/json | 同上（405 ではなく 404。補足2） |
| `HEAD /api/v1/health` | 200 | application/json | — |
| 長いパス 4,000／8,000／15,000 文字 | 404 | application/json | NOT_FOUND（5173 経由の 4,000／10,000 文字も同じ） |
| 長いパス 16,500／20,000 文字 | **431** | なし | 空（B-4。5173 経由も 431・空） |
| 未定義のメソッド `FOO` | **400** | なし | 空（B-4。5173 経由も 400・空） |
| 壊れた百分率符号化 `%E0%A4%A`、`%FF`、`health%00`、日本語パス、`../` と `%2e%2e/` | 404 | application/json | NOT_FOUND |
| `health?x=%ZZ` | 200 | application/json | `{"status":"ok","db":"ok"}` |
| `POST` に壊れた JSON 本文 | 404 | application/json | NOT_FOUND |
| 20,000 文字のヘッダー | 431 | なし | 空（B-4 と同じ仕組み） |

- 上の確認の後も health は 200、api のログにエラー 0件、api の再起動 0回

## テスト・Lint（R2 の終わりに全件実行）
| コマンド | 終了コード | 結果 |
|---|---|---|
| `docker compose exec -T api npm run lint` | 0 | — |
| `docker compose exec -T api npm run typecheck` | 0 | — |
| `docker compose exec -T api npm test` | 0 | 140件成功、失敗0 |
| `docker compose exec -T api npm test -w @scb/shared` | 0 | 3件成功、失敗0 |
| `docker compose exec -T web npm run lint` | 0 | — |
| `docker compose exec -T web npm run typecheck` | 0 | — |
| `docker compose exec -T web npm test` | 0 | 30件成功、失敗0 |

前回（R1・R1 修正）からの差分: 新たに失敗したテスト0件、回復したテスト0件（件数も同じ）。

## 画面
| 確認項目 | PC（1280×800） | スマホ（375×812） |
|---|---|---|
| DB 停止 | `docs/sprints/img/sprint-0-db-error-pc.png` | `docs/sprints/img/sprint-0-db-error-sp.png` |
| DB 一時停止 | `docs/sprints/img/sprint-0-db-pause-pc.png` | `docs/sprints/img/sprint-0-db-pause-sp.png` |
| api 停止 | `docs/sprints/img/sprint-0-api-error-pc.png` | `docs/sprints/img/sprint-0-api-error-sp.png` |
| 連続の再読み込みの後 | `docs/sprints/img/sprint-0-reload-pc.png` | `docs/sprints/img/sprint-0-reload-sp.png` |
| 200% 相当（幅188px） | — | `docs/sprints/img/sprint-0-zoom200-sp.png`（接続OK）、`docs/sprints/img/sprint-0-zoom200-db-error-sp.png`（DB 停止） |

- どの状態でも横スクロールなし（スマホのページ全体の幅 375）、ヘッダーのタイトル・「デモモード」のはみ出しなし
- コンソール: 異常系で出たのは health の 503（DB 停止・一時停止）と 502（api 停止）の「Failed to load resource」だけ（手順書の注意どおり想定内）。それ以外のエラー・警告 0件

## 不具合

### B-3 テスト DB の接続先が不正なとき、日本語の案内が出ずに Vitest 自体のエラーで終わる（要修正）
- 再現手順
  1. `docker compose exec -T db psql -U scb -d scb -tAc 'SELECT count(*) FROM peers'`（50）
  2. `docker compose exec -T -e TEST_DATABASE_URL= api npm test; echo $?`
  3. `docker compose exec -T api sh -c 'TEST_DATABASE_URL="$DATABASE_URL" npm test'; echo $?`
- 期待結果: 終了コード0以外で、出力に `TEST_DATABASE_URL` を含む日本語エラー（`packages/api/src/test/db.ts` の `resolveTestDatabaseUrl` が投げる「環境変数 TEST_DATABASE_URL が設定されていません…」「…DATABASE_URL と同じです。開発用 DB を壊さないよう停止します」）が出る（S0-3-09・S0-3-10）
- 実際の結果: 終了コード1、peers は 50 のまま、`postgres://` 0件（安全側には止まっている）。しかし出力は次のとおりで、日本語のメッセージも `TEST_DATABASE_URL` の文字も無い（2・3とも同じ）
  ```
   RUN  v5.0.5 /app/packages/api
  No test files found, exiting with code 1
  ⎯⎯⎯⎯⎯⎯⎯ Startup Error ⎯⎯⎯⎯⎯⎯⎯⎯
  TypeError: code.charCodeAt is not a function
      at extractInlineSourceMap (file:///app/node_modules/vite/dist/node/module-runner.js:366:57)
      at EvaluatedModules.getModuleSourceMapById (.../vite/dist/node/module-runner.js:355:19)
      ...
      at printErrorInner (file:///app/node_modules/vitest/dist/chunks/index.1TqnEahn.js:3312:25)
  ```
- 原因の当たり: `globalSetup`（`packages/api/src/test/global-setup.ts` 15行目）で `resolveTestDatabaseUrl` が投げた例外を、Vitest 5.0.5 が表示しようとして、スタックトレースのソースマップ変換（Vite 8.3.5 の module-runner の `extractInlineSourceMap`）で落ちている。このため元の例外のメッセージが表示されず、「No test files found」という誤解を招く文言も出る。単体テスト（関数を直接呼ぶもの）では起きず、`npm test` 経由でだけ起きるため自動テストでは見つからなかった
- 修正案（参考）: `global-setup.ts` で例外を捕まえ、`console.error` で日本語メッセージを出してから投げ直す（または `process.exitCode` を設定して終了）。もしくは `vitest.config.ts` の読み込み時に接続先を検証する。修正後は上の手順2・3で日本語メッセージが出ることを確かめる
- 証拠: 上記の出力（スクラッチの記録。報告に要点を転記）
- 影響範囲と重大度: 開発 DB は守られており実害はないが、受入条件 S0-3-09・S0-3-10 の「出力に `TEST_DATABASE_URL` を含む日本語エラーがある」を満たさない。設定を間違えた人が原因に気づけない。**要修正**
- 補足: globalSetup の中で起きるほかの例外（DB に届かない等）も同じく表示されない可能性が高い（未確認）

### B-4 Node の HTTP 解析で止まる要求は本文が空（軽微）
- 再現手順
  1. `curl -s -i -X FOO http://localhost:3000/api/v1/health`
  2. `curl -s -i "http://localhost:3000/api/v1/$(head -c 20000 /dev/zero | tr '\0' a)"`
- 期待結果（指示）: `{code,message}` 形式の JSON を返し、500 にならない
- 実際の結果: 1は `400`、2は `431`、どちらも Content-Type なし・本文空。500 にはならず、api は落ちない
- 原因の当たり: Node の HTTP サーバーが要求を解析する段階で返しており、Hono（`packages/api/src/app.ts` の `notFound`／`onError`）に届いていない。パスが約16KB を超えると Node のヘッダー上限で 431
- 影響範囲と重大度: 画面からは発生しない要求で、仕様（`spec/openapi.yaml`）も未定義パスの 404 と例外の 500 しか定めていない。**軽微**。合わせるなら Node の `clientError` で JSON を返す対応が要る。仕様として「解析できない要求は対象外」と明記するかの判断を architect に依頼したい

### B-5 200% 拡大のスマホ幅で、状態の文言の列が極端に狭くなる（軽微）
- 再現手順
  1. ブラウザの表示幅を 188px（375px の画面を 200% に拡大したのと同じ）にする
  2. `docker compose stop db` の後、http://localhost:5173 を開く
- 期待結果: タイトルがはみ出さず、横スクロールが出ない（満たしている）。文言が読みやすく折り返す
- 実際の結果: はみ出し・横スクロールはない。ただしアイコンの列と余白で幅を取られ、「データベースに接続できません」の列が43px（1行に2〜3文字）になり、7行に折れる。「接続OK」も「接続／OK」の2行に折れる
- 証拠: `docs/sprints/img/sprint-0-zoom200-db-error-sp.png`、`docs/sprints/img/sprint-0-zoom200-sp.png`
- 原因の当たり: `packages/web/src/components/StatusCard.tsx` と `App.css` の状態表示が、狭い幅でもアイコンと文言を横並びにしている
- 影響範囲と重大度: 読めるが読みにくい。**軽微**（狭い幅ではアイコンを上に置く等。designer の判断）

## 補足（不具合ではないもの）
1. api 停止時の表示までの時間: Vite のプロキシが `api` の名前解決の失敗に約4秒かかる（web コンテナ内で `dns.lookup('api')` が 3,981ms で ENOTFOUND）。StrictMode の二重実行で同じ URL を2回要求し、ブラウザが2回目を1回目の完了まで待たせるため、画面が使う2回目は `FETCH_TIMEOUT_MS`（5秒）で打ち切られ、約5秒で「APIに接続できません」になる。設計どおりの上限内
2. 定義済みのパスへの未対応のメソッド（POST 等）は 405 ではなく 404 NOT_FOUND。仕様は 404 のみ定義しており矛盾はない。今後 POST の API を足すときに 405 を返すかは仕様で決めておくとよい
3. C-36 の出力で「API サーバーを起動しました（ポート 3000）」の直後に「認証に失敗したため起動を中止します」が出る。待ち受けを始めてからマイグレーションするための順序で、動作は正しいが、ログだけ見ると一瞬起動したように読める（提案）
4. C-42 の検出行: `docs/sprints/reports/sprint-0-dev-R2-review.md:26`（`SESSION_SECRET: ''` のテスト記述）、`docs/superpowers/plans/2026-10-24-sprint0-kiban.md:93`（同じく空文字）、`packages/api/src/db/advisory-lock.ts:29`（引数 `key: number`）、`packages/api/src/test/db.ts:6`（`KEY = 'TEST_DATABASE_URL'`）、`docs/sprints/reports/sprint-0-design-R3.md:57`（`${POSTGRES_USER}:${POSTGRES_PASSWORD}@` の変数参照の説明）。値はなし
5. web のログの `http proxy error … ENOTFOUND api` は api を止めている間だけ出る想定どおりの記録。共通ルール6の「エラー」には当たらないと判断した（api 起動中は0件）

## 受入条件 ↔ 確認の対応（R2 分）
| 受入条件 | 手順 | 結果 |
|---|---|---|
| S0-1-16 | C-31 | OK |
| S0-1-17 | C-33 | OK |
| S0-1-26（DB 部分・後半） | C-32、C-17 | OK |
| S0-1-28 | C-42 | OK |
| S0-1-34 | C-36 | OK |
| S0-1-35 | C-35 | OK |
| S0-1-38 | C-34 | OK |
| S0-2-03 | C-37 | **未実施**（spec の一時編集の許可なし） |
| S0-3-02 | C-38 | OK |
| S0-3-03 | C-39 | OK |
| S0-3-09 | C-40 | **要修正（B-3）** |
| S0-3-10 | C-41 | **要修正（B-3）** |
| S0-3-13 | C-45 | OK（手順5の `down -v` 後は R3） |
| S0-1-18、S0-1-19 | C-43、C-44 | 人が実施 |

## 未実施・持ち越し
| 項目 | 理由 | 次の扱い |
|---|---|---|
| C-37 | `spec/openapi.yaml` の一時編集が必要（architect の担当、許可が要る） | 許可を得て実施、または architect に依頼 |
| C-45 手順5 | `down -v` は今回行わない | R3（代わりに C-39 の直後に同時実行し、空の DB へのマイグレーションの重なりは確認済み） |
| C-43、C-44 | 人が実施 | 機能レビュー会 |
| 文字だけの 200% 拡大 | 道具で文字の大きさだけを変えられない | 幅 188px のページ拡大相当で代替。必要なら人がブラウザの文字サイズ設定で確認 |

## 実行環境の状態（R2 終了時）
- db・api・web 起動中（db・api healthy）、deps Exited (0)。health 200（3000・5173）
- 開発 DB の peers 50（シードはそのまま）。テスト用 DB は C-39 で作り直し、その後のテストでマイグレーション済み
- 一時編集した `packages/web/src/App.tsx`・`packages/api/src/env.test.ts` は元に戻し、`git diff` で差分なしを確認
- 追加したファイル: `docs/sprints/img/` のスクリーンショット10枚、この報告、`docs/sprints/sprint-0.md` の動作確認記録（R2 を追記）。コミットはしていない
