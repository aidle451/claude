# Sprint 1 サイクル3 テスト設計レビューの反映（tester、モードA）

- 日付: 2026-10-26　ブランチ: sprint/1（コミットはしていない）
- 対象のレビュー: `docs/sprints/reports/sprint-1-C3-test-review.md`（重大0／要修正1／提案5）
- 結論: **要修正1件・提案5件をすべて反映**（反映しないものは無し）
- 変えたファイル（すべて担当の範囲）
  - `e2e/manual/measure-error-time.mjs`（要修正）
  - `e2e/manual/send-broken-body.mjs`（提案2）
  - `docs/sprints/sprint-1-checklist.md`（要修正・提案2・提案3、改訂の行）
  - `packages/api/src/routes/session-body-limit.test.ts`（提案1・提案4・提案5）
  - `packages/api/src/http/read-body.test.ts`（提案5）
  - `packages/api/src/test/broken-body.ts`（新規。テスト用の補助。提案5）
- developer が同時に変えている実装（`packages/api/src/http/read-body.ts` など）には触れていない。確認のための一時的な誤った実装は、実装ファイルを変えず、`vi.mock` を使う一時的なテストファイルで行い、確認後に削除した（`git status --short` に残っていないことを確認）
- `.env` は読んでいない。社内フックによる停止は無かった

## 1. 指摘への回答

| # | 指摘 | 回答 | 内容 |
|---|---|---|---|
| 要修正 | 戻した後に図が出ない不具合が「道具の途中で失敗」と判定され、手順書でも数えない | **反映** | §2 |
| 提案1 | 読み取りの失敗を握りつぶす実装を結合のテストで見つけられない | **反映** | `session-body-limit.test.ts` に「最初のかたまりが正しいログインの本文全体 → 次の読み取りで失敗 → 400 `VALIDATION_ERROR`（本文ちょうど）、`Set-Cookie` なし、取り出し回数2以上」を1件追加。受入条件の行は変えていない。§3 で誤った実装で失敗することを確認 |
| 提案2 | `send-broken-body.mjs` が api に繋がらなかった時も合格に見える | **反映** | 道具は `error` が `null` でない時に終了コード1。手順書 C1-32 の手順8の期待結果を「ちょうど `{"sentBytes":11,"response":null,"error":null,"closed":true}` で終了コード0」にし、`error` がある回は合格にせず health が戻ってから測り直す、と書いた。`--port 3999`（誰も待っていない）で `"error":"ECONNREFUSED"`・終了コード1、通常の実行で `"error":null`・終了コード0・ログ0行を確認 |
| 提案3 | 3回測るコマンド例で `TMP_OUT` が決まっていない | **反映** | コード例の1行目に `TMP_OUT=$(mktemp -d)` を置き、下の説明を「1行目で作った `TMP_OUT`」に直した |
| 提案4 | 同じファイルに「(7)」が2つの受入条件で現れ、describe 名が古い | **反映** | テスト名の頭を `S1-1: S1-1-18 (7) …`・`S1-1: S1-1-05 (7) …` にした（`S1-1:` の頭はファイル内の他のテストとそろえるため残した）。ログの describe 名を「POST /session の上限超え・マイグレーション未完了・本文を読む途中の失敗のログ（T1-1-06）」にした。(1)〜(6)・(8) は S1-1-18 だけに出るので変えていない |
| 提案5 | 「途中で失敗する本文」の作り方が2か所に重複 | **反映** | `packages/api/src/test/broken-body.ts` に `brokenAfterFirstChunk(first)`（`{ stream, counter }` を返し、取り出し回数を数える）と `brokenFromStart()` を置き、`start()` では途中まで読めた形にならない注意をそこに書いた。単体・結合の両方がこれを使う。`caught`・`expect413` は単体だけで使うので移していない（Sprint 2 で結合でも要れば移す） |

## 2. 要修正の反映（計測の道具の「元のグラフに戻らない」）

### 2.1 変えたこと（`e2e/manual/measure-error-time.mjs`）
- 戻した後の図の待ち（上限 `RESTORE_WAIT_MS` = 15 秒）を別の `try` で包み、`TimeoutError` なら `restoredGraphShown: false` として先へ進む（`error` にしない）。`TimeoutError` 以外の例外はこれまでどおり `error`
- 図が出なかった時も、`restoredScreen`（`data-screen`）・`restoredCenter`（見出しが無ければ `null`）・`restoredGraphCenter`・`restoredMessages`（画面の `role="alert"`・`role="status"` の文言。どこで止まったかを読むため）を控え、`-restored.png` の写しを撮る
- `restored` は「図が出た」かつ「メイン画面」かつ「中心が元の中心」の時だけ `true`
- `error` は道具そのものの失敗（ブラウザの起動・ログインまでの操作・`docker compose`・healthy 待ち）だけに使う、と先頭の説明と判定のコメントに書いた
- 判定は1つだけ出すため、他の不具合の判定の回で6秒も超えていたら `alsoOverLimit: true` を出す（レビューの「6秒超えの記録も判定に出ない」への対応）
- 当初は見出し（`h1`・`h2`）を控える形にしたが、試すとヘッダーの「SCB つながりマップ」しか取れず役に立たなかったので、`role="alert"`・`role="status"` の文言に替えた（グラフの場所のエラーは `role="status"` の中にある）

### 2.2 手順書（`docs/sprints/sprint-1-checklist.md` C1-42）
- 道具の出力で見る値に `restoredGraphShown`・`restoredMessages`・`alsoOverLimit` を足し、`restored` の説明に「図が出なかった時も `false` で、道具の失敗ではない」と書いた
- 扱いの表の「元のグラフに戻らない」の行を「**測り直さずにその場で不具合**。戻した後に図が15秒で出ない場合（エラーの表示のまま・ログイン画面・読み込み中のまま）も含む」とし、報告に書く値と `-restored.png` を足した
- 「道具の途中で失敗」の行に「道具そのものの失敗だけがここに入る（戻した後に図が出ないのは上の行）」と書いた

### 2.3 その状況を作って確かめたこと（実機。ホストの Node.js、Playwright は C3 テスト設計と同じもの）
実装を変えずに「戻した後に図が出ない」を作るため、道具が `-error.png` を撮った（＝測る部分が終わった）のを待ってから、別のシェルで `docker compose stop web` を実行した。道具が db を戻して「もう一度読み込む」を押しても、画面からの要求は中継（Vite）に届かず、エラーの表示のままになる。

```sh
node e2e/manual/measure-error-time.mjs --stop db --action center --shot "$SP/fix/ng.png" > "$SP/fix/ng.json" & PID=$!
for i in $(seq 1 120); do [ -f "$SP/fix/ng-error.png" ] && break; sleep 0.5; done
docker compose stop web
wait $PID; echo exit=$?
docker compose start web
```
（`$SP` は作業用の一時ディレクトリ。写しはリポジトリに入れていない）

| 回 | 状況 | 結果 |
|---|---|---|
| 1 | 通常（`--stop db --action center`、修正後・作り出す前） | `elapsedMs` 2455、`restoredGraphShown` true、`restored` true、`verdict` **合格**、終了コード0 |
| 2 | 作り出した（`--action center`） | `shown` true・`elapsedMs` 2484、`restoredGraphShown` **false**、`restoredScreen` `main`、`restoredCenter` 「中心: 佐藤 花子さん」、`restoredGraphCenter` null、`restoredMessages` 「APIに接続できません しばらくしてから、「もう一度読み込む」を押してください」、`restored` false、`verdict` **不具合（元のグラフに戻らない）**、終了コード1、`-restored.png` あり（グラフの場所にエラーのまま） |
| 3 | 作り出した（`--action reload`） | `restoredGraphShown` **false**、`restoredScreen` `boot-error`、`restoredCenter` null、`restoredMessages` 「APIに接続できません …」、`verdict` **不具合（元のグラフに戻らない）**、終了コード1 |
| 4 | 通常（`--stop db --action reload`） | `elapsedMs` 4544、`restored` true、`verdict` **合格**、終了コード0 |
| 5 | 道具そのものの失敗（`--url http://127.0.0.1:5999`、誰も待っていない） | `error` 「page.goto: net::ERR_CONNECTION_REFUSED …」、`verdict` **道具の途中で失敗（error を見る）**、終了コード1（従来どおり） |

- 修正前の道具なら回2・3は `TimeoutError` で `error` に入り、「道具の途中で失敗」になっていた（レビューの §1 の読みどおり。判定の順が `error` を先に見るため）
- 確認の後、`docker compose ps` で api・db が healthy、web が起動中であることを確認した

## 3. 提案1の確認（新しいテストが誤った実装で失敗すること）
- 一時的なテストファイル（`session-body-limit.test.ts` の写しの末尾に、`vi.mock('../http/read-body')` で「読み取りの失敗を捕まえて読むのをやめ、読めた所までの文字列を返す」実装を差し込んだもの）を作り、そのファイルだけを実行して削除した
- 結果: **新しい「S1-1-05 (7) の補強」の1件だけが失敗**、既存の S1-1-05 (7)・T1-1-06 の (7) は成功（レビュー §2-2 と同じ）。新しいテストがこの誤りを結合の層で止めることを確認した

## 4. 実行コマンドと結果
| コマンド | 結果 |
|---|---|
| `docker compose exec -T api npx vitest run src/http/read-body.test.ts src/routes/session-body-limit.test.ts` | 2ファイル 43件すべて成功（前回 42件＋新規1件。developer の実装が入った状態） |
| `docker compose exec -T api npm test` | 23ファイル 315件すべて成功 |
| `docker compose exec -T api npm run lint` | 警告・エラーなし |
| `docker compose exec -T api npm run typecheck` | エラーなし |
| `node --check e2e/manual/measure-error-time.mjs` | 構文エラーなし |
| `node e2e/manual/send-broken-body.mjs --port 3999` / 通常 | `"error":"ECONNREFUSED"`・終了コード1 / `"error":null`・終了コード0、`docker compose logs --since` で api のログ0行 |

- 前回（C3 テスト設計の時点）との差分: 当時は実装前で対象2ファイルの6件が失敗していた。今回は developer の実装が入っており、その6件は成功に変わった。新たに失敗したテストは無い
- web のテストは今回触っていないので実行していない

## 5. 受入条件 ↔ テストの対応（今回の変更分）
| 受入条件 | テスト |
|---|---|
| S1-1-05 (7) | `session-body-limit.test.ts`「S1-1-05 (7) 最初のかたまり（`{"peerId":"` の11バイト）の後に…400」、**新規**「S1-1-05 (7) の補強 — 最初のかたまりが正しいログインの本文全体でも…400」、`read-body.test.ts` の S1-1-05 の4件 |
| S1-1-18 (7) | `session-body-limit.test.ts`「S1-1-18 (7) 長さのヘッダーなしで終わりなく出し続ける本文…」（名前だけ変更） |
| T1-1-06 | `session-body-limit.test.ts` のログの describe（名前を変更。中身は同じ4件） |
| S1-2-42（手動） | 手順書 C1-42 と計測の道具（戻した後の判定を直した） |
| S1-1-05 (7)・T1-1-06 の実サーバーでの補足（手動） | 手順書 C1-32 手順8と `send-broken-body.mjs`（接続できない回を合格にしない） |

- 未カバー: 無し（自動の受入条件の漏れはレビューで 0 と確認済み。今回の変更でテストを消したものは無い）

## 6. 申し送り
- 動作確認（C3）で C1-42 を行う時は、`restoredGraphShown` と `restoredMessages` も報告の表に書く
- Sprint 2 で本文を読む API のテストを書く時は `src/test/broken-body.ts` を使う
