# Sprint 1 サイクル2 動作確認・デバッグの報告（tester モードB→C）

- 担当: tester　日付: 2026-10-26　ブランチ: sprint/1（作業開始時 clean）
- 準備: `docker compose up -d --build --wait`（終了コード0）→ `docker compose exec -T api npm run db:seed`（終了コード0）。`down -v` は使っていない
- 終了時: db・api・web とも起動したまま（`docker compose ps` で api healthy・db healthy・web Up）。シード済み
- 実装コードは一時的な確認（C1-204 手順5・C1-402・ポーリングの確認）以外で変えていない。一時的な書き換えはすべて戻し、`git status --short` で画像以外の差分が無いことを確かめた。コミットしていない
- 社内フックによる停止: なし。`.env` は読んでいない。Cookie の値は表示していない（長さだけ記録）

## 1. 結論
- **重大 0／要修正 0／軽微 0**。参考（不具合ではない気づき）5件・道具の改善の提案1件
- モードB: api・web・shared の test・typecheck・lint すべて成功。前回（C2 のテスト追加の報告）との差分なし（新たな失敗・回復なし）
- モードC: 確認手順書の AI が行う全項目（C1-17・30・31・32・40・41・42・203・204・221・303・330・402・420・505・506）が期待どおり。C1-33 は「人が実施」のため未実施
- サイクル2の変更点（自分を選んだ時の文言・ログアウト送信中の二重送信なし／フォーカス保持・中心の保持・枠の線）は PC・スマホとも期待どおり
- デモ D-1〜D-6 を PC（1280×800）とスマホ（375×812、D-2 は 390×844 も）で通せた

## 2. モードB（テスト・型・Lint）
| コマンド | 結果 | 前回との差分 |
|---|---|---|
| `docker compose exec -T api npm test` | 23ファイル 301件 成功・失敗0 | 同じ（301件） |
| `docker compose exec -T web npm test` | 23ファイル 352件 成功・失敗0 | 同じ（352件） |
| `docker compose exec -T api npm test -w @scb/shared` | 2ファイル 7件 成功 | 変化なし |
| `docker compose exec -T api npm run typecheck` | 終了コード0 | 変化なし |
| `docker compose exec -T web npm run typecheck` | 終了コード0 | 変化なし |
| `docker compose exec -T api npm run typecheck -w @scb/shared` | 終了コード0 | 変化なし |
| `docker compose exec -T api npm run lint` | 終了コード0（`--max-warnings 0`） | 変化なし |
| `docker compose exec -T web npm run lint` | 終了コード0 | 変化なし |
| `docker compose exec -T api npm run lint -w @scb/shared` | 終了コード0 | 変化なし |

## 3. モードC: API（curl）
### C1-17 Vite のプロキシ経由のログイン — 合格
- 手順2: `HTTP/1.1 200`、`set-cookie: scb_session=<値は記録しない>; Max-Age=604800; Path=/api/v1; HttpOnly; SameSite=Lax`（`Secure`・`Domain` なし）。本文 `{"peer":{"id":"99d8b395-…","name":"山田 太郎",…},"pendingInboxCount":3}`
- 手順3: `HTTP/1.1 200`、同じ本文（`pendingInboxCount` 3）

### C1-32 未対応メソッド 404・HEAD・本文の上限 413 — 合格
| 手順 | 結果 |
|---|---|
| 1 `GET /session` | 404、本文 `{"code":"NOT_FOUND","message":"指定されたAPIは存在しません"}`、Set-Cookie なし |
| 2 `PUT /me` | 404、同じ本文、Set-Cookie なし |
| 3 `HEAD /health` | 200、本文なし |
| 4 本文のファイル | `wc -c` = 2048 |
| 5 本文の長さのヘッダー付き 2048 バイト | **413**、本文 `{"code":"REQUEST_REJECTED","message":"リクエストを受け付けられません"}`、Set-Cookie なし |
| 6 `Transfer-Encoding: chunked` 2048 バイト | **413**、同じ本文、Set-Cookie なし |
| ログ（手順5の前の時刻から手順6の後まで） | `docker compose logs --since "$T0" api \| wc -l` = **0** |
| 7 上限ちょうど 1024 バイト | 200、`set-cookie: scb_session=<略>; …`（Cookie は保存していない。値は sed で伏せて表示） |

### C1-41 network の応答時間（127.0.0.1） — 合格
- ログイン 200。5回: `200 0.012517`／`200 0.009037`／`200 0.010311`／`200 0.009457`／`200 0.011934`
- 中央値 **0.0103 秒**（上限 0.5 秒）。すべて 200（401 なし）

## 4. モードC: リポジトリの確認
| 項目 | 結果 |
|---|---|
| C1-203 手順1・2 | 出力なし（直書きなし） |
| C1-203 手順3 | ベースパス・エラーコードを使う api の各ファイル（app.ts・error-response.ts・errors.ts・http/read-body.ts・repo/guard.ts・routes/*・services/*・session/*・validation.ts）と web の api/client.ts が `@scb/shared` から読む |
| C1-204 手順1〜4 | gen:types・3つの typecheck とも終了コード0。gen:types 後の差分なし |
| C1-204 手順5 | `validation.ts` 22行目の `ERROR_CODE.VALIDATION_ERROR` を `'NO_SUCH_CODE'` に一時変更 → typecheck 終了コード2、`src/validation.ts(22,28): error TS2345: Argument of type '"NO_SUCH_CODE"' is not assignable …` |
| C1-204 手順6 | `git checkout` で戻し typecheck 終了コード0。`git status --short packages/` 空 |
| C1-303 | `.cause` を読むのは `packages/api/src/error-chain.ts:30` の1か所だけ。`log.ts`・`db/migrate.ts` は `errorChain` を import |
| C1-402 手順1〜2 | `schema.ts` の `bio` の下に `memo: text('memo'),` を一時追加 → `npm test` 終了コード1。`T1-4: schema.ts とコミット済みのマイグレーションが一致し…（T1-4-01）` が失敗し、メッセージに「docker compose exec api npm run db:generate を実行し、生成された db/migrations/ の変更をコミットしてください」 |
| C1-402 手順3〜5 | 戻して `npm test` 終了コード0（301件成功）。`git status --short db/migrations packages/api/src/db/schema.ts` 空 |

- 参考（C1-402）: 失敗は9件で、ずれ検知の1件のほかに `seed.test.ts` の S0-4 の8件も失敗した（テスト用 DB に `memo` 列が無いのに、列を足した schema で投入するため）。手順書の期待結果（ずれ検知のテストが失敗し日本語のメッセージが出る）は満たしている。手順書に「シードのテストも連鎖して失敗する」と一言あると、確認する人が迷わない（提案）

### api のソースの変更がコンテナに反映されること（ポーリング化の確認） — 合格
1. `curl http://127.0.0.1:3000/api/v1/health` → `{"status":"ok","db":"ok"}`
2. `packages/api/src/routes/health.ts` の `HEALTH_OK` の `db` を一時的に `'probe'` に変更
3. **3秒後**に `{"status":"ok","db":"probe"}` が返った（api のログ `[tsx] change in ./src/routes/health.ts Restarting...`）
4. `git checkout` で戻すと **3秒後**に `{"status":"ok","db":"ok"}` に戻った。`git status --short` 空

## 5. モードC: 画面
- 道具: リポジトリの `e2e/manual/measure-labels.mjs`・`measure-error-time.mjs`（`PLAYWRIGHT_MODULE` は npx のキャッシュの playwright、`PLAYWRIGHT_CHROMIUM` は Chromium の描画なし版 1248）。操作の通しは作業用ディレクトリのスクリプト（同じ Chromium、PC は 1280×800・画素比1、スマホは 375×812・画素比2・タッチ有効）で行い、コンソールのエラー・400 以上の応答・失敗した要求を記録した。スクリーンショットはすべて目で確認した
- コンソールのエラー・失敗した要求は、ログイン前の `GET /me` の 401（2件）と、手順で意図して起こした 503・api 停止中の要求の失敗（`DELETE /session net::ERR_ABORTED` など）だけ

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

- 目視: PC は輪と破線が横長の楕円、中心がオレンジ＋濃い枠、線の太さ・円の大きさに差、指標「あなたから見た人数 1次7人 2次21人 3次19人 合計47人」、中心の名前「あなた（山田 太…」。スマホはほぼ円、中心と1次の名前だけ
- 手順6〜8（ページの最後まで進める。タッチと画面の拡大は道具で行えないため、キャンバスの外にポインタを置いたホイールと、拡大 400% 相当の表示領域 320×200・画素比4 で代用）

| 条件 | ポインタの位置 | 最後まで進めたか | 横スクロール | キャンバス |
|---|---|---|---|---|
| 390×844 | キャンバスの上の外 | はい（103/103） | なし | 390×390 |
| 844×390 横向き | キャンバスの左の空き | はい（374/374）。図の拡大率は変わらない | なし | 320×320 |
| 320×200・画素比4（400% 相当） | キャンバスの左の空き | はい（708/708）。図の拡大率は変わらない | なし | 232×320 |

- 実際の指のスワイプとブラウザの拡大 400% は未確認（道具の制約）。人が行う確認に回す
- 画像: `sprint-1-C2-40-graph-pc.png`・`-graph-dpr2-pc.png`・`-open-list-pc.png`・`-graph-dpr1-sp.png`・`-graph-dpr2-sp.png`・`-graph-dpr3-sp.png`・`-graph-375-sp.png`・`-graph-320-sp.png`・`-scroll-390-sp.png`・`-landscape-sp.png`・`-zoom400-pc.png`

### C1-506 拡大・縮小・選択・全体を表示（390×844 画素比2） — 合格
| 手順 | zoom | 0/1/2/3次 | overlapPairs | coveredByFront | classMismatches | 判定 |
|---|---|---|---|---|---|---|
| 2 最初の表示 画素比1・2・3 | 1 | 1/7/0/0 | 0 | 0 | 0 | 合格（C1-40 と同じ計測） |
| 3 境目の少し下 | 1.096 | 1/7/0/0 | 0 | 0 | 0 | 合格 |
| 3 境目の少し上 | 1.148 | 1/7/21/19 | 33（仕様の範囲） | 0 | 0 | 合格 |
| 4 縮小 | 0.597 | 1/7/0/0 | 0 | 0 | 0 | 合格 |
| 4 さらに縮小 | 0.466 | 0/0/0/0 | 0 | 0 | 0 | 合格 |
| 5 佐藤 花子を選んで最小 | 0.308 | 0/0/1/0（`selected` 佐藤 花子 shown true） | 0 | 0 | 0 | 合格 |
| 6 拡大の後「全体を表示」 | 1 | 1/7/0/0 | 0 | 0 | 0 | 合格 |
| 6 PC 縮小の後「全体を表示」 | 1 | 1/7/21/19 | 0 | 0 | 0 | 合格 |

- 画像: `sprint-1-C2-506-initial-dpr1|2|3-sp.png`（C1-40 の写しの複製）、`-zoomed-sp.png`、`-zoomed-out-sp.png`、`-selected-min-sp.png`、`-reset-sp.png`、`-reset-pc.png`

### C1-30・C1-31（D-1） — 合格（PC・スマホ）
- 「山田」で絞り込み → `山田 太郎` → ヘッダー「ログイン中 山田 太郎」、見出し「中心: 山田 太郎（あなた）」、フォーカスは中心の見出し
- 再読み込み後もログインしたまま。Cookie `scb_session`: domain localhost・path `/api/v1`・httpOnly true・secure false・sameSite Lax（値は長さだけ確認）
- シードの入れ直し（終了コード0）→ 再読み込みでもログインしたまま
- ログアウト → 「ログアウトしました。」、Cookie `scb_session` が無い
- 画像: `sprint-1-C2-30-login-pc|sp.png`、`sprint-1-C2-30-main-pc|sp.png`

### C1-330（D-3） — 合格（PC・スマホ）
- 詳細: 「あなたから2次 知り合いの知り合いです」「似ている度 33%」「共通の知人（1人） 鈴木 一郎」、所属 フリーランス・サブネット IT・地域 菊陽町・自己紹介・タグ（思い／技術／活動の見出し付き）
- 画像: `sprint-1-C2-330-detail-pc|sp.png`

### C1-420（D-4・D-5） — 合格（PC・スマホ）
- 「この人のつながりを見る」→ 見出し「中心: 佐藤 花子さん」、まとめ「佐藤 花子さんから見た人数」。山田 太郎 は hop 2、オレンジ（rgb(234,88,12)）の塗り＋枠 3px、中心は濃い灰色（rgb(31,41,55)）
- 「自分を中心に戻す」→「中心: 山田 太郎（あなた）」、ボタンが消える（0個）
- ログアウト → `佐藤 花子` でログイン →「中心: 佐藤 花子（あなた）」
- 画像: `sprint-1-C2-420-center-other-pc|sp.png`、`sprint-1-C2-420-login-other-pc|sp.png`

### C1-505 選択中の二重枠 — 合格（PC・スマホ）
- 自分（図のノードを押して選択）・1次 中村 健太・2次 佐藤 花子・3次 三浦 愛。どれも白の内側＋濃い外側の二重枠が見える。自分は濃い枠が二重枠に替わる（目視）
- 画像: `sprint-1-C2-505-selected-hop0|1|2|3-pc|sp.png`（8枚）

### C1-42（D-6）エラーの表示までの時間 — 合格
| 手順 | 止めたもの | 操作 | 最初の要求 | elapsedMs | 文言 | ログイン画面 | 戻した後 |
|---|---|---|---|---|---|---|---|
| 2 | db | 再読み込み | `GET /api/v1/me` | 4306 | データベースに接続できません（起動エラーの画面） | 出ない | main・中心 山田 太郎 |
| 5 | db | この人のつながりを見る | `GET /api/v1/peers/{佐藤}/network` | 2406 | データベースに接続できません（グラフの場所） | 出ない | main・中心 佐藤 花子 |
| 6 | api | 再読み込み | `GET /api/v1/me` | 5323（追加 5307・5313） | APIに接続できません | 出ない | main・中心 山田 太郎 |
| 7 | api | この人のつながりを見る | `GET /api/v1/peers/{佐藤}/network` | 5404（追加 4442・5455） | APIに接続できません | 出ない | main・中心 佐藤 花子 |

- すべて 6000ms 以内・`restored` true。スマホ幅（375×812）でも db 停止の再読み込みで「データベースに接続できません」（操作の開始から 4600ms。最初の要求からではない）、ログイン画面にならず、「もう一度読み込む」で「中心: 山田 太郎（あなた）」に戻った
- `docker compose logs --tail=100 api | grep -c 'postgres://'` = **0**
- 画像: `sprint-1-C2-42-db-stopped-pc-error.png`・`-pc-restored.png`、`-db-stopped-center-pc-error|restored.png`、`-api-stopped-pc-error|restored.png`、`-api-stopped-center-pc-error|restored.png`、`-db-stopped-sp.png`、`-db-restored-sp.png`（道具が `--shot` の名前に `-error`・`-restored` を付けて保存する）

### C1-221 ログアウト送信中・失敗後のフォーカス（Chromium 実ブラウザ） — 合格（PC・スマホ）
1. ログアウトのボタンにフォーカス（`document.activeElement` の文字「ログアウト」）
2. `docker compose stop api`
3. Enter → 送信中: フォーカスは BUTTON「ログアウト中…」、`aria-disabled="true"`、`disabled` 属性なし。フォーカス枠（黄色）がボタンに見える（`sprint-1-C2-221-logout-sending-pc.png`）。送信中に Enter を2回追加 → `DELETE /api/v1/session` は **1件**
4. 失敗の帯「APIに接続できません／ログアウトはまだ終わっていません。…」。フォーカスはボタン「ログアウト」（`aria-disabled="false"`）に残る（`-logout-failed-pc.png`）
5. `docker compose start api`（healthy まで待つ）→ そのまま Enter →「ログアウトしました。」、Cookie なし
- 画像: `sprint-1-C2-221-logout-sending-pc|sp.png`、`-logout-failed-pc|sp.png`
- 備考: 人の Chrome（拡張で接続したブラウザ）ではキー入力の道具が無く、描画なしの Chromium で確かめた。フォーカスの動きは同じエンジン

## 6. サイクル2の変更点
| 変更 | 確認 | 結果 |
|---|---|---|
| 自分を選んだ時の文言 | 図で自分のノードを押す | 図の下「あなた（山田 太郎）を選んでいます」、詳細の読み上げ文「あなた（山田 太郎）の詳細を表示しました」、「これはあなたです。」（PC・スマホ）。ほかの人は「中村 健太さんを選んでいます」のまま |
| ログアウト送信中の二重送信なし | api 動作中に `DELETE /session` を 1.5 秒遅らせ、ボタンを3回押す | 送信中の文言「ログアウト中…」、`DELETE` は **1件**、ログイン画面に戻る（PC・スマホ）。api 停止中のキーボード操作でも1件（C1-221） |
| 中心の保持 | 佐藤 花子 を中心にした状態で api を止めてログアウトを失敗させ（App の再描画）、api を戻す | 見出し・図の中心とも 佐藤 花子 のまま。「この人のつながりを見る」以降の network の要求は 佐藤 花子 の1件だけで、自分の network の再要求なし。C1-42 の手順5・7 でも戻した後 佐藤 花子 中心 |
| 枠の線（`--border-width`） | 計算後のスタイル | トークン `1px`。ヘッダーのボタン・「全体を表示」は四辺 1px、PC の詳細ペインは左 1px、スマホは上 1px。前サイクルの写しと見比べて見た目の変化なし |

## 7. デモ D-1〜D-6（`docs/sprints/sprint-1.md`）
| デモ | PC 1280×800 | スマホ 375×812 | 根拠 |
|---|---|---|---|
| D-1 ログイン → ヘッダーに名前 | 合格 | 合格 | §5 C1-30 |
| D-2 同心円（楕円・線・円） | 合格 | 合格（390×844・375×812・320×568） | §5 C1-40 |
| D-3 佐藤 花子 の詳細 | 合格 | 合格 | §5 C1-330 |
| D-4 中心を変える → 自分に戻す | 合格 | 合格 | §5 C1-420 |
| D-5 ログアウト → 別の人 | 合格 | 合格 | §5 C1-420 |
| D-6 DB を止める → 戻す | 合格 | 合格 | §5 C1-42 |

## 8. ログ
- `docker compose logs --tail=100 api`: 業務のエラーなし。db を止めた時の「データベースとの接続が切断されました（code: 57P01）」「データベースに接続できないため 503 を返しました」と、ソース変更時の再起動のログだけ（いずれも手順で意図したもの）。`postgres://` 0件
- `docker compose logs web`: `[vite] http proxy error`／`ECONNREFUSED`／`ENOTFOUND api` は、03:50:56（`up --build` で api を作り直した時）と、api を意図して止めた時刻（04:00 台）だけ

## 9. 参考（不具合ではない気づき）
1. PC で中心が自分以外の時にログアウトが失敗すると、失敗の帯の分だけキャンバスが低くなって図が縮み、2次・3次の名前（2次にいる「あなた（山田 太…」も）が消える（`sprint-1-C2-221-logout-failed-pc.png`）。`graph.md` §2.3.1 の「縮小した時は中心・1次・選択中だけ」と一致するので仕様どおり。自分の名前を常に出すかは ui-designer の判断材料として記録
2. api 停止時のエラー表示は 4.4〜5.5 秒で、6秒の上限に近い（5秒の打ち切り＋描画）。開発用の Vite を通す時間を含むため、遅い PC では上限に近づく可能性がある
3. C1-402 の一時変更で、ずれ検知のほかにシードのテスト8件も連鎖して失敗する（§4）
4. スマホでページの上の外からホイールで進めると、途中でキャンバスがポインタの下に来て図が縮む（390×844 で拡大率 1 → 0.3）。ホイールの扱い（`graph.md` §4）どおり。指の操作は人の確認に回す
5. ログイン前の `GET /me` の 401 が2件出る（開発時の StrictMode による二重実行と見られる。ログイン画面の表示に影響なし）

## 10. 道具の改善の提案（tester 自身の次の作業）
- `measure-labels.mjs --select` はスマホで一覧の中を押した後にページが下に進んだまま写すため、`-selected-min-sp.png` に図の上の端しか写らない（計測値は正しい）。写す前に図までスクロールする処理を足すとよい

## 11. 受入条件 ↔ 確認の対応
| 手順 | 受入条件 | 結果 |
|---|---|---|
| C1-17 | S1-1-17 | 合格 |
| C1-30 | S1-1-30 | 合格 |
| C1-31 | S1-1-31 | 合格 |
| C1-32 | S1-1-32（413 を含む）・T1-1-06 のログ | 合格 |
| C1-33 | S1-1-33 | 未実施（人が実施） |
| C1-40 | S1-2-40 | 合格（指のスワイプ・ブラウザ拡大 400% は代用で確認、実物は人に回す） |
| C1-41 | S1-2-41 | 合格（中央値 0.0103 秒） |
| C1-42 | S1-2-42 | 合格（最大 5455ms） |
| C1-221 | S1-1-22 の実ブラウザの部分 | 合格 |
| C1-330 | S1-3-30 | 合格 |
| C1-420 | S1-4-20 | 合格 |
| C1-203 | T1-2-03 | 合格 |
| C1-204 | T1-2-04（手順5・6 を含む） | 合格 |
| C1-303 | T1-3-03 | 合格 |
| C1-402 | T1-4-02 | 合格 |
| C1-505 | T1-5-05 | 合格 |
| C1-506 | T1-5-06 | 合格 |
