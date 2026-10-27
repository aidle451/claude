# Sprint 2 サイクル1 コードレビューの指摘の修正（developer）

- 日付: 2026-10-27
- 入力: docs/sprints/reports/sprint-2-C1-code-review.md（要修正2・提案8）、sprint-2-C1-ui-create-pending.md、sprint-2-C1-test-create-pending.md、docs/design/ui/peer-group.md §2.6・§2.6.1、detail-pane.md §0・§2.1、graph-style.md §4.6
- テスト・仕様は変えていない。コミットはしていない

## 1. 要修正への対応

### 要修正1 グループの置き場所の計算が重い — 反映
- 原因: グループごとに描ける範囲の全格子の候補を作り（各候補で輪をまたぐかを36点×3輪で調べ）、全件を並べ替えていた。輪の半径も候補ごとに計算していた
- 修正（結果は §4.6.2 の手順と同じ）:
  1. 目標に一番近い格子の点から1周ずつ外へ調べる。空きが見つかった後は「この周の一番近い距離（(r−0.5)×格子）でもそれより遠い」周で止める。空きが無い時は全範囲を見て「重なりの数 → 距離 → y → x」の一番よい候補を選ぶ（§4.6.3 と同じ）
  2. 輪の半径は1回の計算で1回だけ求める。輪をまたぐかは格子の点ごとに覚え、同じ大きさのグループで使い回す。さらに「箱の中で原点に一番近い点が楕円の外／一番遠い角が内」なら周の点を調べずに決める（周の点はその間にあるので結果は同じ）
  3. 重なりの数え方を、箱をマスに振り分ける索引（新規 box-index.ts）に替え、候補の箱がかかるマスの物だけと比べる。数が今の一番よい候補を超えたら打ち切る
- 計測（web コンテナで tsx。人60人・メンバー3人のグループ。10回の平均）:

  | キャンバス・グループ数 | 修正前（レビュー） | 修正後 |
  |---|---|---|
  | 869×465・4個 | 63ms | 1.4ms |
  | 869×465・20個 | 250ms | 12.2ms |
  | 1800×1000・20個 | 1146ms | 12.1ms |
  | 2400×1300・20個 | 2392ms | 12.1ms |
- 結果が変わらないことの確認: 修正前の実装（HEAD の版）を一時的に置き、キャンバス9通り（0×0〜1800×1000）× 人数の構成5通り × グループ数4通り（1・5・12・30）の計2160個のグループの位置を比べて、すべて一致（作業用のファイルは消した）
- 輪の半径の計算の回数（group-layout-cost.test.ts）は1回の計算で6回になった

### 要修正2 作るの送信中に別の表示へ移った時 — 反映（peer-group.md §2.6.1 どおり）
- 送信中の印・届いた失敗の内容を、作るの表示の部品の外（MainScreen。下書きと同じ場所）へ移した。二重送信は MainScreen の ref で止める。GroupCreateView は受け取って表示し、確かめが通った本文を渡すだけにした（失敗の文言を作る関数 `submitErrorOf` は GroupCreateView に置いて MainScreen から使う）
- 送信中の「やめる」は `aria-disabled="true"`（`disabled` は付けない）、押しても何もしない。応答が届いたら戻る
- 応答の受け取りでは、今の表示を ref（`viewRef`）で読む
  - 作るの表示（開いたまま・開き直した）: 今までどおり（作ったグループの詳細・案内・`<summary>` へのフォーカス・選択・下書きを捨てる・図の静かな取り直し）／失敗はその場のエラー表示
  - ほかの表示: 表示・選択・フォーカスを変えない。201 は下書きを捨てて図を静かに取り直し、読み上げに「ピアグループ「◯◯」を作りました。…」。失敗は下書きと失敗の内容を残し、読み上げに「…作れませんでした。…」。開き直すとエラー表示があり押せる
  - 読み上げは、選んだものの詳細を出している時は詳細の読み上げより優先する別の状態に入れ、次に表示が替わる・詳細が届く時に消す（detail-pane.md §2.1「次に表示が替わるまで」）。お知らせの表示の時はその表示の読み上げに入れる
- 送信中のログアウト: 部品が消える時に作るの要求の世代も捨てるので、届いた応答で表示も読み上げも変えない（§2.6.1 の補足）

## 2. 提案への回答
| # | 指摘 | 回答 | 内容 |
|---|---|---|---|
| 1 | お知らせ: 409 の後の取り直しの応答が、その後の返事の結果を古い状態で上書きする | 反映 | 返事が成功した項目の結果を、成功した順の番号つきで覚える。一覧の応答を入れる時、その取り直しを始めた後に成功した返事を応答に重ねてから差し替える（自動の既読もその一覧で行う） |
| 2 | お知らせ: 件数の表示が既読より先に読まれた `GET /me` の値で残る | 反映 | 進行中の既読の一連の要求を Promise で持ち、返事の後の `GET /me` はそれが終わってから送る（件数の世代もその時に始める）。既存のテストはすべて通る |
| 3 | 中心の切り替えの読み込み中に静かな取り直しが始まると、切り替えの読み上げが消える | 反映 | 応答待ちの図の要求が切り替え（読み上げあり）かを ref で持ち、その途中に始めた静かな取り直しは読み上げを引き継ぐ |
| 4 | api: ピアの要約の JSON の SQL が3か所・`sql.raw` に文字列を埋め込み | 反映 | `repo/sql-helpers.ts` に `peerSummaryJson(alias)` を置き、別名は固定の型（`'pf' \| 'pt' \| 'c' \| 'a'`）で受けて `sql.identifier` で渡す（文字列の埋め込みをやめた）。誘い・グループの作った人・お知らせの3か所から使う |
| 5 | api: どの id にも `peerIdInput`・`parsePeerId` を使っている | 反映 | 本体を `uuidInput`・`parseUuid` にし、ピアの id は別名（`peerIdInput`・`parsePeerId`）にした。既読の本文の id は `uuidInput` |
| 6 | api: truncate.ts が問い合わせ口の型を独自に持つ | 反映 | 型の本体を `db/client.ts` の `Executor` に置き、`repo/executor.ts` はそれを再公開、truncate.ts も同じ型を使う（db 層から repo 層を読まない） |
| 7 | api: シードで「members の先頭が作った人」を確かめていない | 反映 | `buildRows` で `members[0] === createdBy` を確かめ、違えば例外。`db:seed` が今のデータで通ることを確認 |
| 8 | openapi: 本文のメディアタイプが application/json に限ることが書かれていない | 反映しない | 仕様（spec/）は architect の担当で developer は変えられない。実装・テストは今のままでよい（指摘のとおり）。オーケストレーターから architect へ回してほしい |

## 3. 変更したファイル
- web: packages/web/src/graph/group-layout.ts、packages/web/src/graph/box-index.ts（新規）、packages/web/src/screens/MainScreen.tsx、packages/web/src/screens/GroupCreateView.tsx、packages/web/src/screens/NoticesView.tsx
- api: packages/api/src/repo/sql-helpers.ts、packages/api/src/services/invitations.ts、packages/api/src/repo/peer-groups.ts、packages/api/src/services/notifications.ts、packages/api/src/validation.ts、packages/api/src/db/client.ts、packages/api/src/repo/executor.ts、packages/api/src/db/truncate.ts、packages/api/src/db/seed.ts

## 4. 実行したテスト・Lint と結果
- 修正前: web 575件中 10件失敗（置き場所の重さ4件・作るの送信中6件）を確認
- `docker compose exec -T web npm test` → 37ファイル 575件 すべて成功（続けて4回実行し4回とも成功。修正の途中、計算が約47ms の段階では並列実行中に時間の上限 100ms を1回超えたため、12ms まで速くした）
- `docker compose exec -T api npm test` → 31ファイル 462件 すべて成功
- `docker compose exec -T api npm test -w @scb/shared` → 7件 成功
- lint・format:check・typecheck: api・web・shared とも成功
- `docker compose exec -T api npm run db:seed` → 成功（作った人の確かめを通る）

## 5. 仕様・テストへの疑義、残課題
- 提案1〜3（お知らせの上書き・件数の順序・切り替えの読み上げの引き継ぎ）と提案4〜7（api の整理）に対応する自動テストは無い（今あるテストは全件通る）。tester に回帰テストの追加をお願いしたい（特に提案1: 項目A の 409 → 取り直し中に項目B の承認 → 古い一覧の応答が届いても B は「参加しました」のまま、提案2: 既読の要求を止めた状態で返事 → `GET /me` は既読の応答の後に出る）
- 置き場所の時間の上限のテスト（100ms・150ms）は環境の負荷に左右される。今は 12ms 程度で余裕は約8倍
- 作るの表示を離れた後の失敗が 400・接続不可の時は、503 と同じ分岐（テストは 503 だけ。tester の報告の未カバーのとおり）
- 提案8 は architect の対応待ち
