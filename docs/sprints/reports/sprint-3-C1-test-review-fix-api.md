# Sprint 3 サイクル1 テスト設計レビューの反映（api の側と手順書）

- 担当: tester（api の側）。`packages/web/` は別の tester が並行で直すので触っていない
- 元のレビュー: `docs/sprints/reports/sprint-3-C1-test-review.md`
- 変えたファイル
  - `packages/api/src/routes/group-connection-members.test.ts`（要修正1 の3件、提案12）
  - `packages/api/src/routes/group-connection-requests.test.ts`（提案11、提案13）
  - `packages/api/src/routes/connection-requests.test.ts`（提案10、提案13）
  - `packages/api/src/routes/notifications-kinds.test.ts`（提案16）
  - `packages/api/src/test/sprint3.ts`（提案13 のため `holdRows` にロックの強さの引数を足した。既定は今までどおり `FOR NO KEY UPDATE` で、既存のテストの動きは変わらない）
  - `docs/sprints/sprint-3-checklist.md`（要修正5）

## 1. 指摘ごとの回答

| # | 重大度 | 回答 | 内容 |
|---|---|---|---|
| 1 | 要修正 | **反映** | 下の §2 |
| 2〜4 | 要修正 | 対象外 | web の側（別の tester） |
| 5 | 要修正 | **反映** | 手順書の C3-W740 の 5 と C3-WUI の 1 から既存のスクリプトの名前を除き、「その回に新しく書いた計測のスクリプトで確かめる。既存の確認用スクリプトは使い回さない」と書き換えた。測る値（四角の一辺 15 → 19.5、縮尺 0.5 なら描画上 7.5 → 9.75、2周目の名前の重なりの組数）と書き方の要点（Playwright で Cytoscape.js の `renderedWidth()`・`zoom()`、名前の箱 `boundingBox({ includeLabels: true, includeNodes: false })` を読み、2つずつの組で重なりを数える）だけを残した。手順書のほかの所に既存のスクリプト・`e2e/` の確認用ファイルを指す所が無いことも確かめた |
| 6・7 | 要修正 | 対象外 | 仕様の文（ui-designer・architect）。指摘7（api の疑義1、FB2-1-03 (3)）は指示どおりテストは今のまま |
| 8・9 | 提案 | 対象外 | web の側 |
| 10 | 提案 | **反映** | S3-1-02 (2) に「改行＋全角空白＋半角空白 一行目＋改行＋二行目 半角空白＋全角空白＋改行」→「一行目＋改行＋二行目」（D→F）と、「改行＋全角空白＋改行」だけ → 空文字（A→E。openapi の「空白だけは空文字として保存」）の2つを足した。全角空白はソースでは `　` と書いた（見て分かるように） |
| 11 | 提案 | **反映** | PG-7-11 (4) に「成立の後に賛成済みの B が approve・D が reject → 409 `REQUEST_NOT_PENDING`（`ALREADY_VOTED` ではない）」を足した。あわせて新しいテスト「終わった申請は終わった時の段階で見る」: D が Q から W へ（from）→ E・F の reject で from のまま declined → W だけの C が approve → 403、反対済みの E が approve → 409 `REQUEST_NOT_PENDING`。状態の写しが変わらないことも見る |
| 12 | 提案 | **反映** | PG-7-24 (5) の続き（C が P のメンバーかつ接続）に「C が P へ・A が P から C へ申請 → どちらも 409 `CONNECT_OWN_GROUP`（`ALREADY_CONNECTED` ではない）」を足した |
| 13 | 提案 | **反映** | `holdRows` にロックの強さの引数（`'FOR NO KEY UPDATE' \| 'FOR KEY SHARE'`、既定は前者）を足し、2件足した: (1) A と F の行を別の接続が `FOR KEY SHARE` で持っている間の A→F は待たずに 201（S3-1-09）(2) C と P の行を `FOR KEY SHARE` で持っている間の C → P は待たずに 201（PG-7-15）。実装が `FOR UPDATE` だと共有ロックと衝突して待つので `within` が `STILL_WAITING` を返して落ちる。待った時もロックを外した後に申請の終わりを待ってから確かめる（後片付けで次のテストを汚さない） |
| 14 | 提案 | **反映しない（サイクル2 の改善候補として残す）** | `src/test/db.ts` の「まだ無い表を飛ばす」reset は、実装（マイグレーション `0002_*`）が入るまで外せない（今外すと全部のテストが reset で落ちる）。サイクル2 で、実装の後に飛ばす処理を消し「14表を名前で明示して全部消す」に戻す。外した後は表の名前の書き違いが reset の失敗として出ることを確かめる |
| 15 | 提案 | 対象外 | web の側（`EAI_AGAIN`） |
| 16 | 提案 | **反映** | `notifications-kinds.test.ts` に「残りの種類のちょうどの項目」を2件足した: (1) `group_invitation_declined` がちょうど8項目（`invitation` は `id`・`status`）、`connection_request_declined` がちょうど7項目（`request` は `id`・`message`・`status` で中身も一致）(2) `group_request_proposed`・`group_request_accepted`・`group_request_declined` がちょうど7項目（`group`・`invitation`・`request` を持たない）で、`groupRequest` の項目が申請の応答（`POST /group-connection-requests` の本文）と同じ。項目の期待値は openapi の oneOf の各形（`GroupInvitationNotification`・`ConnectionRequestNotification`・`GroupConnectionRequestNotification` の `required` と `additionalProperties: false`）から取った |

api の tester の疑義1（FB2-1-03 (3) の改行）: 指示どおりテストは変えていない（受入条件の文を architect が直す）。

## 2. 要修正1 の反映（誘い・誘いの承認のロック）

`group-connection-members.test.ts` に describe「誘い・誘いの承認はグループの行のロックの中で確かめる」を足した（3件。`group-connection-requests.test.ts` の「両端の行のロック」と同じ書き方。別の接続で `holdRows` で行を持ち、`within` で待つことを見て、ロック中に行を入れる・変えてから確定する）。

| テスト | 手順 | 期待 |
|---|---|---|
| (a) 誘いの承認（PG-7-24） | A が P に C を誘う → P の行を持つ → C が承認を送る → 待つこと → 持っている接続で C → P の返事待ちの申請（`stage` `to`）の行を入れて確定 | 承認は 409 `PENDING_REQUEST_WITH_GROUP`、C は P のメンバーでない、誘いは `pending`、A に `group_invitation_accepted` が無い |
| (b) 誘う時（PG-7-24） | P の行を持つ → A が C を誘う → 待つこと → ロック中に C → P の返事待ちの申請を入れて確定 | 誘いは 409 `PENDING_REQUEST_WITH_GROUP`、誘いの行・C への誘いのお知らせが増えない |
| (c) 加わった人へのお知らせ（PG-7-15 (4) の (i)） | A → Q に D が賛成 → D が X を誘う → Q の行を持つ → X が承認を送る → 待つこと → ロック中にその申請を `accepted`（`responded_at` も入れる）にして確定 | 承認は 200、X は Q のメンバー、X にこの申請のお知らせが API でも DB でも0件 |

### ロックを外すと落ちることの確かめ（手順で追った。実装がまだ無いので実際に外して走らせてはいない）
- グループの行をロックしない実装: 送った直後に処理が終わるので、`within` が値を返し `STILL_WAITING` の確かめで落ちる（3件とも）
- 返事待ちの申請の確かめをロックの前に行う実装（(a)・(b)）: 確かめの時点で申請は無い → ロックを待つ → 確定の後に insert して 200・201 になり、409 の確かめで落ちる。ロックの後で確かめる正しい実装は、READ COMMITTED で次の文が確定した行を読むので 409 になる
- 加わった人へのお知らせの問い合わせをロックの前に行う実装（(c)）: ロックの前に返事待ちの申請を読む → ロックの後にお知らせを入れる → X に `group_request_received` が残り、「お知らせが0件」の確かめで落ちる
- 待つことの確かめ自体が正しく働くことは、今の Sprint 2 の実装（誘い・誘いの承認がグループの行をロックする）で確かめた: (a)・(b) は `within` が `STILL_WAITING` を返して先に進み、まだ無い表への insert（`relation "group_connection_requests" does not exist`）で落ちている
- 開発の後の検証（モードB）で、developer の実装の確かめの位置を一時的にロックの前へ動かして落ちることを見るのは、コードレビューの観点として残す（テスト担当は実装を変えないため）

## 3. 実行したコマンドと結果

| コマンド | 結果 |
|---|---|
| `docker compose exec -T api npm run typecheck` | 成功（エラー0） |
| `docker compose exec -T api npm run lint` | 成功（警告0） |
| `docker compose exec -T api npm run format:check` | 成功 |
| `docker compose exec -T api npm test` | **全体 638件（41ファイル）: 成功 476・失敗 162**（失敗ファイル 19・成功ファイル 22） |

- 前回（テスト設計の時・レビューの時）: 全体 630件、成功 476・失敗 154
- 差分: 8件増えた（要修正1 の3件、提案11 の1件、提案13 の2件、提案16 の2件）。8件とも実装が無いために失敗（期待どおり）。成功の数は 476 のまま（Sprint 0〜2 のテストを壊していない）
- 中身を足した既存のテスト3件（S3-1-02、PG-7-11 (4)、PG-7-24 (5)）は前から実装待ちで失敗しており、件数は変わらない

### 足した・変えたテストの失敗の要因（すべて実装前のため）
| テスト | 失敗の要因 |
|---|---|
| PG-7: (a)・(b) 誘い・誘いの承認のロック | `group_connection_requests` の表がまだ無い（マイグレーション `0002_*` 待ち）。待つことの確かめは通っている |
| PG-7: (c) 加わった人へのお知らせのロック | 接続の申請の API が無い（404） |
| PG-7-11 (4)・終わった時の段階・PG-7-24 (5)・PG-7-15 の FOR KEY SHARE | 接続の申請の API が無い（404） |
| S3-1-02・S3-1-09 の FOR KEY SHARE | ピアどうしの申請の API が無い（404） |
| T3-1-01 残りの種類（2件） | 誘いの辞退のお知らせ・申請の API が無い |

## 4. 受入条件 ↔ 今回足したテストの対応
| 受入条件 | 足したテスト | ファイル |
|---|---|---|
| PG-7-24 | (a) 誘いの承認のロック、(b) 誘う時のロック、(5) の続きの `CONNECT_OWN_GROUP` | `group-connection-members.test.ts` |
| PG-7-15 | (c) 加わった人へのお知らせのロック、`FOR KEY SHARE` と衝突しない | `group-connection-members.test.ts`・`group-connection-requests.test.ts` |
| PG-7-11 | (4) 賛成済みの B の 409 `REQUEST_NOT_PENDING`、終わった時の段階で見る | `group-connection-requests.test.ts` |
| S3-1-02 | 前後の改行・全角空白、空白だけ → 空文字 | `connection-requests.test.ts` |
| S3-1-09 | `FOR KEY SHARE` と衝突しない | `connection-requests.test.ts` |
| T3-1-01 | 残り5種のちょうどの項目 | `notifications-kinds.test.ts` |

受入条件の ID の抜けは今回の変更で生じていない（足しただけで、既存のテスト名の ID は変えていない）。

## 5. 守ったこと
- 認証情報らしき値・接続の URL は書いていない（DB は既存の `createTestDb` が環境変数から読む）
- テストを弱めていない（足しただけ。既存の確かめは消していない）
- 確認用スクリプトは新しく書いたものも既存のものも実行していない（編集は scratchpad に書いたその回だけの書き換えのスクリプトで行った）
