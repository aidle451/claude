# Sprint 1 サイクル3 動作確認・デバッグの報告（tester モードB→C、ゼロからの再現）

- 担当: tester　日付: 2026-10-26　ブランチ: sprint/1（作業開始時 clean、HEAD 46ac25d）
- `docker compose down -v` はユーザーの許可（2026-10-26、C3 の動作確認のゼロからの再現に限る）に従い **1回だけ** 使った（§2 手順2）
- 終了時: db・api・web とも起動したまま（api healthy・db healthy・web Up）。最後に `db:seed` をやり直し（終了コード0）、health は `{"status":"ok","db":"ok"}`
- 実装コードは一時的な確認（C1-204 手順5・C1-402 手順1）以外で変えていない。どちらも `git checkout` で戻し、`git status --short` で画像（`docs/sprints/img/sprint-1-C3-*.png` 72枚）以外の差分が無いことを確かめた。コミットしていない
- 社内フックによる停止: なし。`.env` は読んでいない。Cookie の値は表示・記録していない（長さだけ）
- 確認に使った自作のスクリプト（デモの通し・画面の確認・スクロール）は作業用ディレクトリに置き、リポジトリには入れていない

## 1. 結論
- **重大 0／要修正 0／軽微 1**（確認手順書 C1-402 の期待結果の書き方の誤り。実装の不具合ではない）。参考（不具合ではない気づき）4件
- R3 ゼロからの再現: ボリュームを消した状態から README・手順書どおりの起動で、前と同じ id・同じ件数・同じテスト結果になった
- モードB: api 315・web 352・shared 7 件すべて成功、型検査・Lint すべて終了コード0。直前の検証（C3 開発）と件数が同じ（新たな失敗・回復なし）
- モードC: 手順書の AI が行う全項目（C1-17・30・31・32・40・41・42・203・204・221・303・330・402・420・505・506）が期待どおり。C1-42 は db 各1回・api 各3回の **8回すべて合格**（最大 5492ms、文言が出ない回・ログイン画面・元に戻らない回は0）
- デモ D-1〜D-6 を本番と同じ順で PC（1280×800）とスマホ（375×812）で止まらずに通せた（操作の合計 PC 約18秒・スマホ 約17秒。説明の時間は含まない）

## 2. R3 ゼロからの再現（手順書 §7）
| 手順 | コマンド | 結果 | 所要時間 |
|---|---|---|---|
| 1 | `git status --short`・`docker compose ps` | 差分なし。db・api healthy、web Up | — |
| 参考 | 消す前の id（共通のルール9） | 山田 太郎 `99d8b395-…`、佐藤 花子 `9777ba27-…` | — |
| 2 | `docker compose down -v` | 終了コード0。コンテナ4つ（deps を含む）とボリューム5つ（pgdata・依存4つ）・ネットワークを削除 | 5秒 |
| 3 | `docker volume ls --format '{{.Name}}' \| grep -c scbplatform_v2` | `0` | — |
| 4 | `sh scripts/init-env.sh` | 「環境変数ファイルは既にあるため、何もしません」、終了コード0（中身は開いていない） | 0秒 |
| 5 | `docker compose up -d --build --wait` | 終了コード0。deps が依存を入れて終了（Exited 0）→ api・web が起動 | **34秒**（イメージのビルドはキャッシュが効いた。依存のボリュームは作り直し） |
| 6 | `docker compose ps -a` | db healthy・api healthy・web Up・deps Exited (0) | — |
| 7 | health と人数 | `{"status":"ok","db":"ok"}`、人数 **0** | — |
| 8 | `docker compose exec -T api npm run db:seed` | 終了コード0（ピアのタグ 208・つながり 103・承認待ち 3） | 4秒 |
| 8 の後 | 人数 | **50** | — |
| 9 | id を調べ直す | 山田 太郎 `99d8b395-7d7c-4c8a-a8c1-a063fd6fde2f`、佐藤 花子 `9777ba27-c930-4823-b2d0-00511869da2e`（**消す前と同じ**） | — |
| 10 | 計測の道具（共通のルール10） | 新しい作業用ディレクトリで `npm i playwright@1.64.1` と `npx playwright install chromium`（版の合う Chromium が既にあり何も出さずに終了）。`npx playwright --version` = `Version 1.64.1`。`PLAYWRIGHT_CHROMIUM` は不要だった。終了時に作業用ディレクトリを削除 | 17秒 |
| 11 | テスト・型検査・Lint | §3 のとおりすべて成功、件数は直前と同じ | §3 |
| 12・13 | R1・R2 の全項目とデモの通し | §4〜§7 のとおり | — |
| 14 | ログ | §8 のとおり意図しないエラーなし、`postgres://` 0件 | — |

- R1・R2（C2）との違い: C1-41 の中央値 0.0103 → **0.0154 秒**（上限 0.5 秒に対し十分小さい）。C1-42 の `elapsedMs` は C2 の 2406〜5455ms に対し **2433〜5492ms** でほぼ同じ（§6）
- `down -v` の直後の最初の画面の遅れ: 目立った遅れはなかった（Vite は `ready in 803 ms`）

## 3. モードB（テスト・型・Lint）
| コマンド | 結果 | 前回（C3 開発）との差分 |
|---|---|---|
| `docker compose exec -T api npm test` | 23ファイル **315件** 成功・失敗0（74秒） | 同じ |
| `docker compose exec -T web npm test` | 23ファイル **352件** 成功・失敗0（31秒） | 同じ |
| `docker compose exec -T api npm test -w @scb/shared` | 2ファイル **7件** 成功 | 同じ |
| `docker compose exec -T api npm run typecheck` | 終了コード0 | 変化なし |
| `docker compose exec -T web npm run typecheck` | 終了コード0 | 変化なし |
| `docker compose exec -T api npm run typecheck -w @scb/shared` | 終了コード0 | 変化なし |
| `docker compose exec -T api npm run lint` | 終了コード0（`--max-warnings 0`） | 変化なし |
| `docker compose exec -T web npm run lint` | 終了コード0 | 変化なし |
| `docker compose exec -T api npm run lint -w @scb/shared` | 終了コード0 | 変化なし |

- 新たに失敗したテスト・回復したテスト: なし

## 4. モードC: API（curl）
### C1-17 Vite のプロキシ経由のログイン — 合格
- 手順2: `HTTP/1.1 200`、`set-cookie: scb_session=<値は記録しない>; Max-Age=604800; Path=/api/v1; HttpOnly; SameSite=Lax`（`Secure`・`Domain` なし）。本文 `{"peer":{"id":"99d8b395-…","name":"山田 太郎","affiliation":"ひかりソフト株式会社","subnet":"IT"},"pendingInboxCount":3}`
- 手順3: `HTTP/1.1 200`、同じ本文

### C1-32 未対応メソッド 404・HEAD・本文の上限 413・読み込み途中の切断 — 合格
| 手順 | 結果 |
|---|---|
| 1 `GET /session` | 404、本文 `{"code":"NOT_FOUND","message":"指定されたAPIは存在しません"}`、Set-Cookie なし |
| 2 `PUT /me` | 404、同じ本文、Set-Cookie なし |
| 3 `HEAD /health` | 200、本文なし |
| 4 本文のファイル | `wc -c` = 2048 |
| 5 本文の長さのヘッダー付き 2048 バイト | **413**、本文 `{"code":"REQUEST_REJECTED","message":"リクエストを受け付けられません"}`、Set-Cookie なし |
| 6 `Transfer-Encoding: chunked` 2048 バイト | **413**、同じ本文、Set-Cookie なし |
| ログ（手順5の前の時刻から手順6の後まで） | `docker compose logs --since "$T0" api \| wc -l` = **0** |
| 7 上限ちょうど 1024 バイト | 200、`set-cookie: scb_session=<略>; …`（Cookie は保存していない） |
| 8 本文を送る途中の切断 | 道具の出力 `{"sentBytes":11,"response":null,"error":null,"closed":true}`、終了コード0、`docker compose logs --since "$T1" api \| wc -l` = **0**、その後の health `{"status":"ok","db":"ok"}`。念のため計3回行い、3回とも同じ（ログ0行・終了コード0） |

### C1-41 network の応答時間（127.0.0.1） — 合格
- ログイン 200。5回: `200 0.018534`／`200 0.014792`／`200 0.015466`／`200 0.014651`／`200 0.015376`
- 中央値 **0.0154 秒**（上限 0.5 秒）。すべて 200

## 5. モードC: リポジトリの確認
| 項目 | 結果 |
|---|---|
| C1-203 手順1・2 | 出力なし（直書きなし） |
| C1-203 手順3 | ベースパス・エラーコードを使う api の各ファイル（app.ts・error-response.ts・errors.ts・http/read-body.ts・repo/*・routes/*・services/*・session/*・validation.ts）と web の api/client.ts ほかが `@scb/shared` から読む |
| C1-204 手順1〜4 | `gen:types` 終了コード0（ソースの差分なし）。3つの typecheck とも終了コード0（§3） |
| C1-204 手順5 | `packages/api/src/validation.ts` 22行目の `ERROR_CODE.VALIDATION_ERROR` を `'NO_SUCH_CODE'` に一時変更 → typecheck 終了コード **2**、`src/validation.ts(22,28): error TS2345: Argument of type '"NO_SUCH_CODE"' is not assignable to parameter of type '"VALIDATION_ERROR" \| …'` |
| C1-204 手順6 | `git checkout` で戻し typecheck 終了コード0。`git status --short packages/` 空 |
| C1-303 | `.cause` を読むのは `packages/api/src/error-chain.ts:30` の1か所だけ。`log.ts`・`db/migrate.ts` は `errorChain` を import して使う |
| C1-402 手順1〜2 | 前提の `git status --short db/migrations packages/api/src/db/schema.ts` は空。`schema.ts` の `bio` の下に `memo: text('memo'),` を一時追加 → `npm test` 終了コード **1**。`T1-4: schema.ts とコミット済みのマイグレーションが一致し…（T1-4-01）` が失敗し、メッセージに「db:generate を実行し」がある。失敗は計 **9件**（内訳は下の軽微1） |
| C1-402 手順3〜5 | 戻して `npm test` 終了コード0（**315件** 成功＝手順2の前と同じ）。`git status --short db/migrations packages/api/src/db/schema.ts` 空 |

## 6. モードC: 画面
- 道具: リポジトリの `e2e/manual/measure-labels.mjs`・`measure-error-time.mjs`・`send-broken-body.mjs`（Playwright 1.64.1、ゼロからの環境の入れ方どおり）。操作の通しは作業用ディレクトリのスクリプト（同じ Chromium。PC は 1280×800・画素比1、スマホは 375×812 または 390×844・画素比2・タッチ有効）で行い、コンソールのエラー・400 以上の応答・失敗した要求を記録した。スクリーンショットは目でも確認した
- コンソールのエラー・失敗した要求は、ログイン前の `GET /me` の 401（各回2件）と、手順で意図して起こしたもの（db 停止中の `GET /me` 503、api 停止中の `DELETE /session net::ERR_ABORTED`）だけ。`pageerror` は0件

### C1-40 同心円のグラフ（楕円・画素比） — 合格
| 条件 | canvas | zoom | 名前が出た人数 0/1/2/3次 | overlapPairs | coveredByFront | coveredBySameZ | classMismatches | horizontalScroll |
|---|---|---|---|---|---|---|---|---|
| PC 1280×800 画素比1 | 870×458 | 1 | 1/7/21/19 | 0 | 0 | 0 | 0 | false |
| PC 1280×800 画素比2 | 870×458 | 1 | 1/7/21/19 | 0 | 0 | 0 | 0 | false |
| PC 一覧を開いたまま | 870×318 | 0.812 | 1/7/0/0 | 0 | 0 | 0 | 0 | false |
| 390×844 画素比1 | 390×388 | 1 | 1/7/0/0 | 0 | 0 | 0 | 0 | false |
| 390×844 画素比2 | 390×388 | 1 | 1/7/0/0 | 0 | 0 | 0 | 0 | false |
| 390×844 画素比3 | 390×388 | 1 | 1/7/0/0 | 0 | 0 | 0 | 0 | false |
| 375×812 画素比2 | 375×373 | 0.968 | 1/7/0/0 | 0 | 0 | 0 | 0 | false |
| 320×568 画素比2 | 320×318 | 0.812 | 1/7/0/0 | 0 | 0 | 0 | 0 | false |

- `outsideCanvas` はすべて 0、`graphInView.fullyVisible` はすべて true。`touchesBehind`（仕様で許される参考の値）は PC 0、一覧を開いた PC 2、スマホ 6
- 目視: PC は輪と破線が横長の楕円、中心がオレンジ＋濃い枠、線の太さ・円の大きさに差、指標「あなたから見た人数 1次 7人 2次 21人 3次 19人 合計 47人」、中心の名前「あなた（山田 太…」。スマホ（画素比3）はほぼ円で中心と1次の名前だけ、重なりなし
- 一覧を閉じた後: 閉じてから約 0.1 秒は一覧を開いた時の拡大率 0.812 のまま、約 0.3 秒後に拡大率 1・全員の名前に戻る（キャンバスの大きさの変化が止まってから 200ms 後に作り直す仕様どおり。参考2）
- 手順6〜8（ページの最後まで進める。キャンバスの外にポインタを置いたホイールで確認）

| 条件 | ポインタの位置 | 最後まで進めたか | 横スクロール | キャンバス・拡大率 |
|---|---|---|---|---|
| 390×844 | キャンバスの上の外 | はい（103/103） | なし | 390×388、拡大率 1 のまま |
| 844×390 横向き | キャンバスの左の空き | はい（374/374） | なし | 318×318、拡大率 0.812 のまま |
| 320×200・画素比4（拡大 400% 相当） | キャンバスの左の空き | はい（708/708） | なし | 230×318、拡大率 0.562 のまま |

- 指のスワイプ: 今回は CDP の「タッチのスクロール操作の合成」（`Input.synthesizeScrollGesture`、`gestureSourceType: touch`）も試したが、**対照の単純なページ（高さ 3000px の div だけ）でも1画素も進まなかった**ため、描画なしの Chromium ではこの合成が効かない道具の制約と判断した（画面の `touch-action` は body・html・キャンバスとも `auto`）。実際の指のスワイプとブラウザの拡大 400% は人が行う確認に残す（参考3）
- 画像: `sprint-1-C3-40-graph-pc.png`・`-graph-dpr2-pc.png`・`-open-list-pc.png`・`-graph-dpr1-sp.png`・`-graph-dpr2-sp.png`・`-graph-dpr3-sp.png`・`-graph-375-sp.png`・`-graph-320-sp.png`・`-scroll-390-sp.png`・`-landscape-sp.png`・`-zoom400-pc.png`

### C1-506 拡大・縮小・選択・全体を表示（390×844 画素比2） — 合格
| 手順 | zoom | 0/1/2/3次 | overlapPairs | coveredByFront | classMismatches | 判定 |
|---|---|---|---|---|---|---|
| 1 PC 最初の表示 | 1 | 1/7/21/19 | 0 | 0 | 0 | 合格（C1-40 と同じ計測） |
| 2 最初の表示 画素比1・2・3 | 1 | 1/7/0/0 | 0 | 0 | 0 | 合格（C1-40 と同じ計測） |
| 3 境目の少し下（`--zoom 1.05`） | 1.096 | 1/7/0/0 | 0 | 0 | 0 | 合格 |
| 3 境目の少し上（`--zoom 1.148`） | 1.148 | 1/7/21/19 | 33（仕様の範囲） | 0 | 0 | 合格 |
| 4 縮小（`--zoom 0.6`） | 0.597 | 1/7/0/0 | 0 | 0 | 0 | 合格 |
| 4 さらに縮小（`--zoom 0.47`） | 0.466 | 0/0/0/0 | 0 | 0 | 0 | 合格 |
| 5 佐藤 花子を選んで最小 | 0.308 | 0/0/1/0（`selected` 佐藤 花子 shown true） | 0 | 0 | 0 | 合格。`graphInView.fullyVisible` true で、写しに図全体と選択中の名前が写る（C2 §10 の道具の改善が効いている） |
| 6 拡大の後「全体を表示」（スマホ） | 1 | 1/7/0/0 | 0 | 0 | 0 | 合格 |
| 6 PC 縮小の後「全体を表示」 | 1 | 1/7/21/19 | 0 | 0 | 0 | 合格 |

- 画像: `sprint-1-C3-506-initial-dpr1|2|3-sp.png`（C1-40 の写しの複製）、`-zoomed-sp.png`、`-zoomed-out-sp.png`、`-selected-min-sp.png`、`-reset-sp.png`、`-reset-pc.png`

### C1-30・C1-31（D-1） — 合格（PC・スマホ 390×844）
- 「山田」で絞り込み → `山田 太郎` → 見出し「中心: 山田 太郎（あなた）」、ヘッダー「ログイン中 山田 太郎 ログアウト」
- 再読み込み後もログインしたまま（ログイン画面の入力欄 0個）。Cookie `scb_session`: domain localhost・path `/api/v1`・httpOnly true・secure false・sameSite Lax（値は長さ 91 だけ確認）
- C1-31: ログイン中に `db:seed`（終了コード0）→ 再読み込みでもログインしたまま、ヘッダーに `山田 太郎`
- ログアウト → 「ログアウトしました。」、Cookie `scb_session` が無い（C1-221 の手順5の後に確認）
- 画像: `sprint-1-C3-30-login-pc|sp.png`、`sprint-1-C3-30-main-pc|sp.png`

### C1-330（D-3） — 合格（PC・スマホ）
- 詳細に「所属」「サブネット」「地域」「自己紹介」「思い」「技術」「活動」「似ている度」「33%」「あなたから2次」「共通の知人」「鈴木 一郎」がすべてある（足りない語 0）
- 画像: `sprint-1-C3-330-detail-pc|sp.png`

### C1-420（D-4・D-5） — 合格（PC・スマホ）
- 「この人のつながりを見る」→ 見出し「中心: 佐藤 花子さん」、まとめ「佐藤 花子さんから見た人数」（1次 5人 2次 4人 3次 4人 合計 13人）。山田 太郎 は hop 2、オレンジ rgb(234,88,12)＋枠 3px、中心 佐藤 花子 は濃い灰色 rgb(31,41,55)
- 「自分を中心に戻す」→「中心: 山田 太郎（あなた）」、ボタンが消える（0個）
- ログアウト → `佐藤 花子` でログイン →「中心: 佐藤 花子（あなた）」（デモの通しで確認）
- 画像: `sprint-1-C3-420-center-other-pc|sp.png`、デモの `sprint-1-C3-demo-D5-pc|sp.png`

### C1-505 選択中の二重枠 — 合格（PC・スマホ）
- 図のノードを押して選んだ: 自分（山田 太郎）・1次 中村 健太・2次 佐藤 花子・3次 三浦 愛。どれも枠 3px 白 rgb(255,255,255)＋外側 3px 濃い色 rgb(31,41,55) の二重枠。図の下に「あなた（山田 太郎）を選んでいます」「中村 健太さんを選んでいます」など。自分は濃い枠が二重枠に替わる（目視）
- 画像: `sprint-1-C3-505-selected-hop0|1|2|3-pc|sp.png`（8枚）

### C1-42（D-6）エラーの表示までの時間 — 合格（8回すべて）
| 手順 | 止めたもの | 操作 | 回 | 最初の要求 | elapsedMs | 判定（verdict） | ログイン画面 | 戻した後（restored・中心） |
|---|---|---|---|---|---|---|---|---|
| 2〜4 | db | 再読み込み | 1 | `GET /api/v1/me` | **4395** | 合格 | 出ない | true・山田 太郎（あなた） |
| 5 | db | この人のつながりを見る | 1 | `GET /api/v1/peers/{佐藤}/network` | **2433** | 合格 | 出ない | true・佐藤 花子さん |
| 6 | api | 再読み込み | 1 | `GET /api/v1/me` | **5403** | 合格 | 出ない | true・山田 太郎（あなた） |
| 6 | api | 再読み込み | 2 | `GET /api/v1/me` | **5492** | 合格 | 出ない | true・山田 太郎（あなた） |
| 6 | api | 再読み込み | 3 | `GET /api/v1/me` | **5361** | 合格 | 出ない | true・山田 太郎（あなた） |
| 7 | api | この人のつながりを見る | 1 | `GET /api/v1/peers/{佐藤}/network` | **5482** | 合格 | 出ない | true・佐藤 花子さん |
| 7 | api | この人のつながりを見る | 2 | `GET /api/v1/peers/{佐藤}/network` | **4403** | 合格 | 出ない | true・佐藤 花子さん |
| 7 | api | この人のつながりを見る | 3 | `GET /api/v1/peers/{佐藤}/network` | **5436** | 合格 | 出ない | true・佐藤 花子さん |

- すべて `shown` true・`withinLimit` true・`loginShown` false・`restored` true（`restoredGraphCenter` も元の中心）・`error` なし・道具の終了コード0。6秒を超えた回が無いので追加の測り直しはしていない
- 各回の `requests`（`startMs`〜`endMs`、status、failure）

| 回 | requests |
|---|---|
| db 再読み込み | `GET /me` 0〜2021 503／`GET /me` 1〜4207 503 |
| db 中心 | `GET /peers/{id}/network` 0〜2013 503 |
| api 再読み込み 1 | `GET /me` 0〜5008 `net::ERR_ABORTED`／`GET /me` 0〜5009 `net::ERR_ABORTED` |
| api 再読み込み 2 | `GET /me` 0〜4998 `net::ERR_ABORTED`／`GET /me` 1〜5003 `net::ERR_ABORTED` |
| api 再読み込み 3 | `GET /me` 0〜5005 `net::ERR_ABORTED`／`GET /me` 5〜5005 `net::ERR_ABORTED` |
| api 中心 1 | `GET /peers/{id}/network` 0〜4981 `net::ERR_ABORTED` |
| api 中心 2 | `GET /peers/{id}/network` 0〜4014 502（中継が `getaddrinfo ENOTFOUND api` で 502 を返した） |
| api 中心 3 | `GET /peers/{id}/network` 0〜5004 `net::ERR_ABORTED` |

- 読み方: api の停止は要求が約 5000ms（5秒の打ち切り）で終わり、文言の表示まで約 0.35〜0.5 秒。最大 5492ms で6秒まで約 0.5 秒の余裕（参考1）
- `docker compose logs --tail=100 api | grep -c 'postgres://'` = **0**
- スマホ幅（375×812）: デモの通しの D-6 で db を止めて再読み込み →「画面を表示できませんでした」「データベースに接続できません」（操作の開始から 4514ms。最初の要求からではない）、ログイン画面にならず、「もう一度読み込む」で「中心: 佐藤 花子（あなた）」に戻った
- 画像: `sprint-1-C3-42-db-reload-pc-error|restored.png`、`-db-center-pc-error|restored.png`、`-api-reload-1|2|3-pc-error|restored.png`、`-api-center-1|2|3-pc-error|restored.png`、`-db-stopped-sp.png`・`-db-restored-sp.png`（デモ D-6 のスマホの写しの複製）

### C1-221 ログアウト送信中・失敗後のフォーカス（Chromium 実ブラウザ） — 合格（PC・スマホ）
1. Tab 5回でヘッダーの「ログアウト」にフォーカス（PC・スマホとも）
2. `docker compose stop api`
3. Enter → 送信中: フォーカスは BUTTON「ログアウト中…」、`aria-disabled="true"`、`disabled` 属性なし。黄色のフォーカス枠がボタンに見える（`sprint-1-C3-221-logout-sending-pc.png`）。送信中に Enter を2回追加 → `DELETE /api/v1/session` は **1件**
4. 失敗の帯「APIに接続できません／ログアウトはまだ終わっていません。しばらくしてから、もう一度「ログアウト」を押してください」。フォーカスはボタン「ログアウト」（`aria-disabled="false"`）に残る（`-logout-failed-pc|sp.png`）
5. `docker compose start api`（healthy まで待つ）→ そのまま Enter →「ログアウトしました。」、Cookie なし
- 画像: `sprint-1-C3-221-logout-sending-pc|sp.png`、`-logout-failed-pc|sp.png`

## 7. デモ D-1〜D-6 の通し（手順書 §6、本番と同じ順）
- 表示領域: PC 1280×800（高さ 800px で 760px 以上。D-4 で2次にいる自分の名前「あなた（山田 太…」が出た）。スマホ 375×812（画素比2・タッチ有効）
- 時間は Playwright の操作の前後の `Date.now()`。説明の一言（`sprint-1-C3-ui-fix.md` §5）は読み上げていないので、本番は説明の分が足される

| デモ | 操作 | PC 所要時間 | スマホ 所要時間 | 通せたか | 見せる物・つまずいた所 |
|---|---|---|---|---|---|
| D-1 | 「山田」で絞り込み → 山田 太郎 | 1.7秒 | 1.2秒 | はい | ヘッダー「ログイン中 山田 太郎」、見出し「中心: 山田 太郎（あなた）」 |
| D-2 | グラフを見せる | 1.1秒 | 0.9秒 | はい | 「あなたから見た人数 1次 7人 2次 21人 3次 19人 合計 47人」、楕円の輪（スマホはほぼ円） |
| D-3 | 一覧から 佐藤 花子 → 一覧を閉じる | 1.3秒 | 1.3秒 | はい | 所属・タグ（思い／技術／活動）・「似ている度 33%」・「あなたから2次」・共通の知人 鈴木 一郎。**一覧を閉じた直後（約 0.3 秒）は図が小さいまま**（参考2） |
| D-4 | この人のつながりを見る → 自分を中心に戻す | 1.1秒 | 1.2秒 | はい | 「中心: 佐藤 花子さん」、自分は2次のオレンジの円（PC は名前「あなた（山田 太…」が出る、スマホは名前が出ず円だけ＝ §5 の説明どおり）→「中心: 山田 太郎（あなた）」 |
| D-5 | ログアウト → 佐藤 花子 | 1.1秒 | 1.0秒 | はい | 「ログアウトしました。」→「中心: 佐藤 花子（あなた）」 |
| D-6 | db を止める → 再読み込み → db を戻す（healthy 待ち）→ もう一度読み込む | 12.0秒 | 11.8秒 | はい | 「画面を表示できませんでした」「データベースに接続できません」（再読み込みの操作から約 4.5 秒）。ログイン画面にならない。戻すと 佐藤 花子 中心のグラフ |
| 合計 | | **18.2秒** | **17.3秒** | | 操作のやり直し 0 回 |

- コンソールのエラー・失敗した要求: ログイン前の `GET /me` 401（2件）と D-6 の `GET /me` 503（2件）だけ（手順書の期待どおり）
- D-6 の所要時間の内訳の目安: db の停止 約1〜2秒、エラーの表示まで 約4.5秒、db の起動と healthy まで 約3〜5秒
- 後片付け: 最後にログアウトした
- 画像: `sprint-1-C3-demo-D1〜D5-pc|sp.png`、`sprint-1-C3-demo-D6-error-pc|sp.png`（エラー）、`sprint-1-C3-demo-D6-pc|sp.png`（戻した後）

## 8. ログ（共通のルール6）
- `docker compose logs --tail=100 api`: 「API サーバーを起動しました」「マイグレーションを適用しました」（api の停止・起動と一時変更の再起動による）、「データベースとの接続が切断されました（code: 57P01）」「データベースに接続できないため 503 を返しました」（db を意図して止めた 05:44〜05:47（デモの通し）・05:52〜05:53（C1-42）だけ）、`[tsx] change in ./src/validation.ts|./src/db/schema.ts Restarting...`（C1-204・C1-402 の一時変更）。業務のエラーなし、`postgres://` **0件**
- `docker compose logs web`: `[vite] http proxy error … Error: getaddrinfo ENOTFOUND api` が1組（05:55:24、C1-42 の api 停止中の中心の切り替え2回目）だけ。ほかは Vite の起動の行（`ready in 803 ms`）
- C1-32 の 413・読み込み途中の切断の時間帯の api のログは 0行

## 9. 不具合
### 軽微1: 確認手順書 C1-402 の期待結果の「連鎖して失敗するテスト」の書き方が実際と違う
- 再現手順
  1. `git status --short db/migrations packages/api/src/db/schema.ts` が空であることを確かめる
  2. `packages/api/src/db/schema.ts` の `bio` の行（19行目）の下に `memo: text('memo'),` を足す
  3. `docker compose exec -T api npm test`
  4. `git checkout -- packages/api/src/db/schema.ts`
- 期待結果（手順書 `docs/sprints/sprint-1-checklist.md` C1-402）: 「ずれ検知のテストが失敗し、**シードのテスト（`seed.test.ts` の S0-4 の8件）**も連鎖して失敗してよい（計9件＝ずれ検知1件＋シード8件）。それ以外のテストが失敗したら別の壊れとして報告する」
- 実際の結果: 失敗は計9件で手順書の件数と同じだが、内訳は **ずれ検知1件＋`seed.test.ts` の S0-4 5件＋シードを使うほかのファイルの3件**（`routes/network.test.ts` の S1-2-13、`routes/peer-detail.test.ts` の S1-3-10、`routes/session.test.ts` の S1-1-13）。`seed.test.ts` のテストは全部で5件しかない（`git log` では Sprint 0 から変わっていない）ので、手順書の「`seed.test.ts` の S0-4 の8件」は C2 の時点から誤り（C2 の動作確認の報告の書き方を写したもの）
- 証拠: 3件とも失敗の理由はシードと同じ `Error: Failed query: insert into "peers" ("id", "name", "affiliation", "area", "bio", "memo", "subnet", "created_at") …`（テスト用 DB に無い `memo` 列への投入）。手順4の後は 315件すべて成功
- 影響範囲と重大度: **軽微**。実装・テストは正しい。手順書のとおりに読むと、ほかのファイルの3件を「別の壊れ」と誤って報告しかねない
- 直し方の案（手順書は tester の編集範囲外のため、オーケストレーターに差し戻す）: C1-402 の期待結果を「ずれ検知のテスト1件のほかに、シードを投入するテスト（`seed.test.ts` の S0-4 の5件と、`routes/network.test.ts`・`routes/peer-detail.test.ts`・`routes/session.test.ts` のシードを使う3件。失敗の理由はどれも `memo` 列への insert）も連鎖して失敗してよい」に直す

## 10. 参考（不具合ではない気づき）
1. api 停止時のエラー表示は 4403〜5492ms（中央 5420ms 前後）で、C2（4442〜5455ms）と同じ水準。5秒の打ち切りの後の表示に約 0.35〜0.5 秒かかり、6秒まで約 0.5 秒の余裕しかない。機能レビュー会のデモは db の停止で見せる（約 2.4〜4.5 秒）方針のままでよい
2. PC で「図の人を一覧で選ぶ」を閉じた直後、約 0.3 秒は一覧を開いた時の小さい図（拡大率 0.812・2次・3次の名前なし）のままで、その後に元の大きさに戻る（大きさの変化が止まってから 200ms 後に作り直す仕様どおり）。デモの D-3 → D-4 では一覧を閉じてすぐに話し始めても問題ないが、閉じた瞬間に写しを撮ると小さい図が写る（今回の初回の写しで起きた。撮り直し済み）
3. 描画なしの Chromium では CDP のタッチのスクロール合成が効かず（対照のページでも0画素）、実際の指のスワイプは道具で代わりに確かめられない。ホイールでの代用は §6 のとおり合格
4. 844×390 の横向きのキャンバスは 318×318（C2 の報告は 320×320）。拡大率 0.812 は同じで、名前・横スクロールの結果に違いは無い（端数の違いと見られる）

## 11. 人が行う確認（`sprint-1.md` の一覧）の扱い
| 項目 | 道具で代わりに確かめたこと | 人に残る点 |
|---|---|---|
| S1-1-33 署名鍵を作り直すと全員ログアウト（C1-33） | なし（`.env` に触れるため AI は行わない） | 全部。デモの後、Sprint 1 の完了前に人が行う |
| S1-2-40・T1-5-06 の物理端末（指のスワイプ・ピンチ・画面の拡大 400%） | ホイールでのページ送り（縦・横向き・400% 相当の 320×200 画素比4）、ホイールでの拡大・縮小（C1-506）、画素比 1・2・3 | 実機の指のスワイプ・ピンチ（タッチの合成が道具で効かない。参考3）、ブラウザの拡大 400% |
| S1-1-30 の Cookie の属性 | Playwright の Cookie 一覧で httpOnly・sameSite Lax・path `/api/v1`・secure false（PC・スマホ）、curl で `Max-Age=604800`・`Domain` なし | 開発者ツールでの目視だけ |
| 見出しのフォーカス枠がマウスで押した時に出ないか（dev-web §7-11） | 今回は確かめていない（キーボード操作のフォーカス枠はログアウトのボタンで見えることを確認） | 目視 |

## 12. 受入条件 ↔ 確認の対応
| 手順 | 受入条件 | 結果 |
|---|---|---|
| C1-17 | S1-1-17 | 合格 |
| C1-30 | S1-1-30 | 合格（開発者ツールの目視は人） |
| C1-31 | S1-1-31 | 合格 |
| C1-32 | S1-1-32（413・読み込み途中の切断を含む）・T1-1-06 のログ | 合格 |
| C1-33 | S1-1-33 | 未実施（人が実施） |
| C1-40 | S1-2-40 | 合格（指のスワイプ・ブラウザ拡大 400% は代用で確認、実物は人に回す） |
| C1-41 | S1-2-41 | 合格（中央値 0.0154 秒） |
| C1-42 | S1-2-42 | 合格（db 各1回・api 各3回、最大 5492ms） |
| C1-221 | S1-1-22 の実ブラウザの部分 | 合格 |
| C1-330 | S1-3-30 | 合格 |
| C1-420 | S1-4-20 | 合格 |
| C1-203 | T1-2-03 | 合格 |
| C1-204 | T1-2-04（手順5・6 を含む） | 合格 |
| C1-303 | T1-3-03 | 合格 |
| C1-402 | T1-4-02 | 合格（手順書の記述の誤りを軽微1として報告） |
| C1-505 | T1-5-05 | 合格 |
| C1-506 | T1-5-06 | 合格 |
| R3（手順書 §7） | ゼロからの再現 | 合格 |
| デモ（手順書 §6） | D-1〜D-6 | PC・スマホとも通せた（PC 18.2秒・スマホ 17.3秒、説明の時間を除く） |
