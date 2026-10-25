# Sprint 0 開発 R2 テストファースト（R2レビュー提案1・提案3）

- 対象: `docs/sprints/reports/sprint-0-dev-R2-review.md` の提案1（DB／API 無応答時の上限）と提案3（環境変数の検証）
- ブランチ: sprint/0（コミットはしていない）
- 結論: 新しいテストのうち実装が必要なもの 21 件がすべて「実装が無い／足りない」理由で失敗。既存テストはすべて成功のまま。Lint・型チェックは api／web とも 0 件

## 変更したテストファイル
| ファイル | 追加 |
|---|---|
| packages/api/src/routes/health.test.ts | `describe('makeCheckDb の ping の上限（DB 無応答）')` 5件 |
| packages/api/src/env.test.ts | PORT の表記 6件＋先頭0 1件、空白だけの値 7件 |
| packages/web/src/api/client.test.ts | `describe('apiGet の上限（API 無応答）')` 4件 |
| packages/web/src/App.test.tsx | 無応答で「APIに接続できません」になる 1件（あわせて `mockFetch` の引数の型を `typeof fetch` に広げた。既存の呼び出しはそのまま型が合う） |

## 実行コマンドと結果
| コマンド | 前（追加前） | 後（追加後） |
|---|---|---|
| `docker compose exec -T api npm test` | 120 成功／0 失敗 | 123 成功／16 失敗（計139） |
| `docker compose exec -T web npm test` | 25 成功／0 失敗 | 27 成功／3 失敗（計30） |
| `docker compose exec -T api npm run lint` / `typecheck` | — | エラー 0 |
| `docker compose exec -T web npm run lint` / `typecheck` | — | エラー 0 |

- 失敗はすべて新規テスト。既存テスト（api 120、web 25）はすべて成功のまま
- 新規で成功しているもの（api 3、web 2）は、上限を付けたあとに壊れないことを守る回帰用（後述）

## 失敗したテストと要因
### api（16件）
| テスト | 失敗内容 | 要因 |
|---|---|---|
| S0-1: ping が解決しないままなら、上限の 2000ms の後に checkDb は false になる（例外にしない）（R2レビュー提案1） | `expected false to be true`（2000ms 後も未決着） | `makeCheckDb` が ping に上限を付けていない |
| S0-1: ping が解決しないままなら、health は上限の 2000ms の後に 503 DB_UNAVAILABLE を返す（R2レビュー提案1） | `expected false to be true`（応答が返らない） | 同上 |
| S0-1: 上限で打ち切った後も、次の要求では ping を呼び直し、応答すれば true に戻る（R2レビュー提案1） | `expected undefined to be false`（1回目が決着しない） | 同上 |
| S0-1: PORT が数字だけでない表記（"0x10"／"1e3"／"3000.0"／" 3000"／"3000 "／"+3000"）なら、PORT を含む日本語のエラー（R2レビュー提案3）6件 | `例外が発生しませんでした` | `loadEnv` が数値に直せる表記を受け入れている（数字だけの判定が無い） |
| S0-1: DATABASE_URL が空白だけ（" "／"   "／"\t"）なら未設定として扱い…（R2レビュー提案3）3件 | `例外が発生しませんでした` | 空白だけの値を未設定として扱っていない |
| S0-1: SESSION_SECRET が空白だけ（" "／"   "／"\t"）なら未設定として扱い…（R2レビュー提案3）3件 | `例外が発生しませんでした` | 同上 |
| S0-1: DATABASE_URL と SESSION_SECRET がどちらも空白だけなら、両方をまとめてエラーに含める（R2レビュー提案3） | `例外が発生しませんでした` | 同上 |

### web（3件）
| テスト | 失敗内容 | 要因 |
|---|---|---|
| S0-1: fetch が解決しないままなら、上限の 5000ms の後に ApiClientError（status=0、code=API_UNREACHABLE…）（R2レビュー提案1） | `expected false to be true`（5000ms 後も未決着） | `apiGet` の fetch に上限が無い |
| S0-1: 上限で打ち切るときは fetch を中断する（signal を渡し、打ち切り時に aborted になる）（R2レビュー提案1） | `expected false to be true`（同上で決着しない） | 同上（signal も渡していない） |
| S0-1: health が応答しないままなら、上限の 5000ms の後に「APIに接続できません」を表示し…（R2レビュー提案1） | `Unable to find an element with the text: APIに接続できません` | 同上（「確認中…」のまま） |

## 回帰用に追加した（今も成功する）テスト
- api: 上限の手前（1900ms）で ping が成功したら true／ping が上限より前に成功したら、上限のためのタイマーを残さない（`vi.getTimerCount()` が 0）
- api: PORT `"03000"` は 3000 として受け付ける（数字だけの判定で拒否しすぎない）
- web: 上限の手前（4900ms）で 200 が返れば本文を返す／応答が上限より前に返ったらタイマーを残さない

## developer への注意（テストの前提）
1. **偽の時計で進む作り方にすること**: jsdom 環境で `vi.useFakeTimers()` のもと `AbortSignal.timeout(5000)` を作り、時計を 5000ms 進めても `aborted` は false のままだった（一時ファイルで実測し、すぐ削除）。web の上限は `AbortController` と `setTimeout`（打ち切り時に `abort()`、応答後に `clearTimeout`）で作る必要がある。api 側も同様に `setTimeout` を使う作り（`Promise.race` など）にする
2. web のテストの偽 fetch は、本物と同じく `signal` が中断されたら reject する。`Promise.race` だけで打ち切っても1件目と App のテストは通るが、「fetch を中断する」テストは `fetch` に `signal` を渡して打ち切り時に中断することを求める（打ち切った要求の通信を残さないため）
3. 上限の値は公開インターフェース（`makeCheckDb` の既定値 2000ms、`apiGet` の既定値 5000ms）で確かめている。上限を引数で差し込めるようにするかは実装に任せる。既定値の境界（1999ms では未決着、2000ms で決着。web は 4999ms／5000ms）を確かめている
4. 上限は `makeCheckDb` の中（health の ping）だけに付ける想定。プール全体の `query_timeout` では api 側のテストは通らない（テストは `makeCheckDb` に解決しない ping を直接渡すため）
5. PORT の前後の空白（`" 3000"`、`"3000 "`）もエラーにする。空白を除く処理を PORT にも当てると通らないので、空白を除くのは DATABASE_URL・SESSION_SECRET の未設定判定だけにする。なお既存の S0-1-39（PORT の空文字は 3000）とレビューに書かれた「空白だけの PORT は例外」は今のまま保つこと

## 受入条件 ↔ テストの対応
| 確認項目（出どころ） | テスト |
|---|---|
| health の ping に 2秒の上限、無応答で checkDb が false（提案1） | health.test.ts「ping が解決しないままなら、上限の 2000ms の後に checkDb は false」 |
| 無応答で health が 503 DB_UNAVAILABLE（提案1） | health.test.ts「health は上限の 2000ms の後に 503」 |
| 打ち切り後も DB 復帰で true に戻る（提案1・S0-1-11 の考え方） | health.test.ts「次の要求では ping を呼び直し」 |
| apiGet の 5000ms 上限、API_UNREACHABLE・status 0（提案1） | client.test.ts「fetch が解決しないままなら…」「fetch を中断する」 |
| 画面が「確認中…」で止まらず「APIに接続できません」（提案1・UI 仕様 §2） | App.test.tsx「health が応答しないままなら…」 |
| PORT は数字だけ（提案3） | env.test.ts「PORT が数字だけでない表記」6件、「先頭に 0」1件 |
| DATABASE_URL・SESSION_SECRET の空白だけは未設定（提案3） | env.test.ts 空白だけ 7件 |

- 未カバー: なし。ただし実機での無応答（`docker compose pause db`）は単体テストでは確かめられないため、動作確認（モードC）で見ることを勧める

## その他
- 作業の初めに、実装の環境変数の読み込みファイルを含めて複数ファイルを一度に表示しようとしたところ、社内の入力検査フックが **packages/api/src/env.ts** を「秘密の値と見える文字列あり」としてブロックした。迂回はしていない（そのファイルは読んでいない）。テストはそのファイルを読まず、既存のテストファイルに書かれた公開関数 `loadEnv` の使い方だけで書いた。ブロックの扱い（そのファイル内の値が本当に問題か）はオーケストレーターの判断を求める
- テストに認証情報らしき値は書いていない（値はすべて8文字未満の仮の値）
