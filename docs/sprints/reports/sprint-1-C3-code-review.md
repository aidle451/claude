# Sprint 1 サイクル3 コードレビュー（仕上げ）

- 担当: reviewer　日付: 2026-10-26　ブランチ: sprint/1
- 対象: f6b036c（`packages/api/src/http/read-body.ts`・`routes/session.ts`・`session/token.ts`、`packages/web/src/App.tsx`・`screens/MainScreen.tsx`）、76eced2・a2c0bd9 のテスト補助 `packages/api/src/test/broken-body.ts`（と、それを使う `read-body.test.ts`・`session-body-limit.test.ts`）
- 前提: `sprint-1-C3-design.md` §3.1、`sprint-1-C2-code-review.md` の提案3件、`sprint-1-C3-dev.md`
- 最後に Sprint 1 のコード全体（packages/api・web・shared の実装ファイル）を通読
- `.env` は読んでいない。社内フックによる停止は無かった。対象のファイルは変更していない

## 結論
- 重大 0／要修正 0／提案 3
- 3件とも Sprint 2 以降でよい（Sprint 1 で直すべきものは無い）
- 再現の確認: `docker compose exec -T api npx vitest run src/http/read-body.test.ts src/routes/session-body-limit.test.ts` → 43件成功。`api npm test` 23ファイル 315件成功、`web npm test` 23ファイル 352件成功

## 指摘

### [提案] packages/api/src/http/read-body.test.ts:192-195 — 共通の補助と同じ名前のローカル関数が、別の戻り値の形で定義されている
- 内容: `import { brokenAfterFirstChunk as brokenBody } from '../test/broken-body'` で名前を変えて読み、同じファイルで `function brokenAfterFirstChunk(first): ReadableStream` を定義し直している。共通の補助 `brokenAfterFirstChunk` は `{ stream, counter }` を返すが、このファイルの同名の関数は `ReadableStream` を返す
- 失敗シナリオ: 今の動作は正しい。Sprint 3 で申請・承認の本文のテストを書く人が、このファイルを手本に `brokenAfterFirstChunk(...)` をそのまま別ファイルへ写すと、共通の補助を読み込んだ側では戻り値が `{ stream, counter }` になり、`post(brokenAfterFirstChunk(...))` が型エラーになる（あるいは `as` で押し通すと本文がオブジェクトになり、読む途中の失敗を試せないテストになる）
- 修正の方向性: ローカルの関数名を `brokenStream` などに変えるか、ローカルの関数をやめて `brokenBody(first).stream` を直接書く。担当は tester。次にこのファイルを触る時でよい

### [提案] packages/web/src/api/client.ts:6 と packages/web/src/connection-status.ts:15 — 「APIに接続できません」の文言が2か所に別々の定数で書かれている
- 内容: `UNREACHABLE_MESSAGE`（client.ts）と `API_ERROR_MESSAGE`（connection-status.ts）が同じ文言。`statusFromError` は `API_UNREACHABLE` の時に例外の message を使わず自分の定数に置き換えるので、今は client.ts 側の文言は画面に出ない
- 失敗シナリオ: 文言を変える時に片方だけ直すと、`ApiClientError.message` を直接表示する経路（Sprint 2 以降に足す場合）と、`statusFromError` を通る経路で、同じ「API に届かない」状態の表示が食い違う
- 修正の方向性: connection-status.ts の定数を client.ts から読み込む（または逆）形で1か所にまとめる。動作に影響は無いので、Sprint 2 で該当箇所を触る時でよい

### [提案] packages/api/src/error-response.ts:5 — 接続エラーの判定 `isConnectionError` を `db/migrate.ts` から読んでいる（developer の報告 §5 の提案に同意）
- 内容: 要求ごとの例外の変換（onError）が、マイグレーションの適用のファイルに依存している。判定の表（`CONNECTION_ERROR_CODES`・`CONNECTION_ERROR_MESSAGES`）は onError と起動時の再試行の両方で使う共通の知識
- 失敗シナリオ: 動作は正しい。Sprint 3 で接続エラーの種類を足す時（例: 業務 API だけで出る切断の文言）に、「マイグレーションの再試行の判定」を直すつもりでこのファイルを触り、onError の 503 の範囲まで変わったことに気付きにくい
- 修正の方向性: `db/connection-error.ts` のような別のファイルに移し、`migrate.ts` と `error-response.ts` の両方から読む。Sprint 2 以降でよい

## 観点ごとの確認結果

### 1. 読み込み途中の失敗の扱い（設計 C3 §3.1）
| 観点 | 結果 |
|---|---|
| 400・ログなし | `readChunk` が `reader.read()` の例外を `AppError(400, VALIDATION_ERROR)` に包む。`toErrorResponse` は `AppError` に `log` を付けないのでログは出ない。Cookie の発行は `readBodyText` の後なので出ない。openapi:22・:695、ADR 0005:113-115 と一致 |
| `releaseLock` が全経路で1回 | `getReader()` の直後から `try … finally` で囲み、最後まで読んだ・上限超え（`tooLarge` を try の中で投げる）・読み取り失敗のどれでも `finally` の1回だけ。以前あった上限超えの時の個別の `releaseLock()` は消えており、2回呼ぶ経路は無い。単体テストで3つの経路とも `body.locked === false` を確認 |
| 包む範囲 | 包むのは `reader.read()` の失敗だけ。`req.body.getReader()`（読み終えた本文など、プログラムの誤り）は try の外で、`AppError` 以外の例外のまま 500・ログありになる。範囲の線引きのテスト（`text()` 済みの Request → `AppError` 以外）あり。`TextDecoder` の変換と `concat` も try の外なので、変換側の誤りが 400 に化けることも無い |
| 本当の内部エラーまで 400 にしないか | `reader.read()` が例外になるのは「流れが error 状態になった」場合に限られる。@hono/node-server 2.1.5 の本文の流れ（`Readable.toWeb(incoming)` か、それを包む `pull` で `controller.error(error)`）を確かめ、そこに届くのは受信側（送り手の切断・受信の失敗）の例外だけで、アプリの処理の誤りは入らない。読み手のロックが外れた等の `TypeError` も理屈では包まれるが、ロックは関数の中だけで持ち、`finally` まで外さないので起きない |
| 413 との順序 | 上限を超えた時点で `tooLarge` を投げて読むのをやめるので、超えた後に切られても 413（単体テストあり）。ヘッダーによる早期の 413 は `getReader()` より前で変わらず |
| 実サーバー | developer の報告 §6 で、切断の模擬（`e2e/manual/send-broken-body.mjs`）3回でログ0行、その後の health 正常を確認済み。node-server は切断前に受け取った分を `readBodyBufferedBeforeDisconnect` で返して正常に閉じる経路もあるが、その時は途中までの JSON の解析で 400（または本文が偶然完全なら 200 が切れた接続に書かれるだけ）で、どちらもログは出ない |
| テスト補助 `broken-body.ts` | 「start で enqueue と error を続けると最初の読み取りから失敗する」落とし穴を避け、1回目の pull でかたまり・2回目で error。`counter.pulls` で失敗の時点まで読み進んだことを確かめられる。単体・結合で共通に使われている（命名の件は提案1） |

### 2. コードレビュー C2 の提案3件の反映
| # | 指摘 | 反映 | 確認 |
|---|---|---|---|
| 1 | `MainScreen` が自分の変化で network だけ要求し直す | 済（コメントのみ） | `git log -S` で `<MainScreen key={state.me.peer.id} …/>` は C1 の 1c7f2c1 からあった。C2 の私の指摘は key を見落としており、失敗シナリオの前提が誤っていた。developer の判断（コード変更不要、誤読の元のコメントを直す、App 側に key の理由を書く）が正しい。新しいコメントは実態と一致。effect の依存 `[selfId]` は残っているが、key により部品の中で変わらないので「最初の1回」と同じ動き |
| 2 | `token.ts` の `||!` の空白 | 済 | `!LOWER_UUID.test(id) \|\| !UNIX_SECONDS.test(exp)`。他に同じ形が無いことも確認 |
| 3 | 読む途中の失敗が 500・ログ、上限超え以外で `releaseLock` されない | 済 | 上の §1。C2 で私は `REQUEST_REJECTED` を例に挙げたが、設計 C3 §3.1 が仕様にある 400 の `VALIDATION_ERROR` に決めており、それに従っている |

### 3. Sprint 1 のコード全体の保守性・一貫性
| 観点 | 結果 |
|---|---|
| エラー経路 | 業務上の誤りは `AppError`（ログなし）、Hono の 4xx は対応表、接続エラーは 503・ログ、その他は 500・ログ、に1か所（`error-response.ts`）で変換。入力の検証（`validation.ts` の `invalid()`）・本文の上限（`tooLarge()`）・読む途中の失敗（`unreadable()`）・存在しないピア・マイグレーション未完了がすべて `AppError` にそろっている。`uuidArray` の形の違反は素の `Error` で 500（プログラムの誤りとして妥当）。web 側は `ApiClientError` → `statusFromError` → `toErrorLoad` の1本 |
| リソースの解放 | api: 本文の読み手（`finally`）、マイグレーションの接続（失敗時は破棄してロックごと解放）、health の ping のタイマー（`finally` で `clearTimeout`）、プールの `error` の受け止め。web: fetch の打ち切りタイマー（`finally`）、Cytoscape（`destroy`・ResizeObserver の `disconnect`・タイマー）、`matchMedia` の購読解除、要求の番号（画面を離れる時に `cancel`）。漏れは見つからない |
| 命名 | `tooLarge`／`unreadable`／`invalid` のように「AppError を作る小さな関数」の形がそろっている。`advisory-lock.ts` の `releaseLock` 関数と読み手の `reader.releaseLock()` は名前が同じだが、別のファイル・別の対象で、取り違える経路は無い |
| 重複 | `invalid()` と `unreadable()` は同じ値を作るが、意味と「なぜ 400 か」の説明が別なので分けてよい（developer の判断に同意）。文言の重複は提案2 |
| コメント | 「なぜ」が書かれ、今回の変更で実態とずれた箇所（MainScreen・session.ts）は直されている。`read-body.ts` の関数の説明に 400 の線引きの理由がある |
| 型・仕様の整合 | 応答は `@scb/shared` の生成型（`Me`・`PeerList`・`Network`・`PeerDetail`・`HealthResponse`）で縛られ、エラーコードは `ErrorCode` に縛られている。今回の変更で仕様の形は変わらない |
| セキュリティ | 署名鍵は index.ts で別の行に取り出して渡し、ハードコードは無い。SQL は drizzle の `sql` テンプレートの引数渡しで、配列は `uuidArray` で形を検査。Cookie の比較は定数時間。今回の差分・テスト補助に認証情報らしき値は無い |
| 整形の規則 | developer の判断（Sprint 1 では入れず、Sprint 2 の最初に整形だけのコミットで入れる）に同意。仕上げの直前に大きな差分を混ぜない方がよい |

### Sprint 2 以降への申し送り（まとめ）
- 提案1（tester）: `read-body.test.ts` のローカル関数名
- 提案2（developer）: web の「APIに接続できません」の定数を1か所に
- 提案3（developer）: `isConnectionError` を `db/` の別ファイルへ
- developer の報告 §4: 整形の規則（Prettier）の導入

## 前サイクルの指摘の反映確認（C2 コードレビューの提案3件）
| # | 指摘 | 状態 |
|---|---|---|
| 1 | `MainScreen` の自分の変化の扱い | 済（key は C1 からあり。指摘の前提の誤りを認め、コメントの修正で完了） |
| 2 | `token.ts` の `\|\|!` | 済 |
| 3 | 本文を読む途中の失敗 | 済 |

## 確認した観点の一覧
- 正しさ: 読む途中の失敗 400・ログなし・Cookie なし、`releaseLock` の全経路1回、包む範囲（`getReader()` と変換は包まない）、413 との順序
- 仕様整合: openapi:22・:695、ADR 0005:113-115・:148、設計 C3 §3.1 との一致
- セキュリティ: 秘密情報のハードコード、SQL の組み立て、Cookie の検証
- テスト: 単体（読む途中の失敗3通り・上限超え後の失敗・範囲の線引き・解放の3経路）、結合（S1-1-05 (7)・T1-1-06）、テスト補助の作り方。全テストの再実行（api 315・web 352 成功）
- 保守性: 命名、コメントと実態の一致、重複、エラー経路、リソースの解放（api・web 全体）

## 総評
- **可**。重大・要修正は無い。C3 の変更は設計どおりで、修正による劣化は見つからない。提案3件はいずれも動作に影響せず、Sprint 2 以降でよい
