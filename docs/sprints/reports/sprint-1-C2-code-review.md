# Sprint 1 サイクル2 コードレビュー

- 担当: reviewer（読み取り専用。対象のファイルは変更していない）
- 日付: 2026-10-26
- 対象: `git diff 594a0e0..12eb70f`（91bed2a web、12eb70f api・docker-compose.yml）
- 参照: `sprint-1-C2-dev-api.md`・`sprint-1-C2-dev-web.md`、`sprint-1-C1-code-review.md`、`sprint-1-C2-design-fix.md` §6、`sprint-1-C2-ui-fix.md` §5、`docs/sprints/sprint-1.md`、`spec/openapi.yaml`
- 再現確認: `docker compose exec -T api npm test` 21ファイル 288件成功、`docker compose exec -T web npm test` 23ファイル 352件成功、api の lint 成功
  - api の件数が報告（272件）より多いのは、作業ツリーにコミットされていない tester のテスト3ファイル（`http/read-body.test.ts`・`repo/sql-helpers.test.ts`・`session/cookie.test.ts`）があるため。今回の対象外で中身は見ていない
- `.env` とロックファイルは開いていない。社内フックによる停止は無かった

## 結論
- 重大 0／要修正 0／提案 3
- 本文の上限・uuid の共通化・中心の保持・`aria-disabled` のいずれも、具体的な失敗の筋道を示せる不具合は見つからなかった
- 開発の報告にある「ノードに無い端を持つ線を除く防御」は**不要**と判断する（下の §「防御の要否」）。C1 の提案8の失敗シナリオのうち web 側の部分は前提が誤っていたので取り下げる

## 指摘

### [提案] packages/web/src/screens/MainScreen.tsx:75-77 — 「selfId が変わった時」に network だけ要求し直し、`center`・`graph`・`selected` は古いまま
- 内容: effect のコメントは「自分（selfId）が変わった時だけ出す」とあり、selfId が変わる場合を扱うように読めるが、変わった時に要求し直すのは network だけ。`center`（`useState` の初期値）・`graph.centerId`・`selected`・`detail` は前の人のまま残る
- 失敗シナリオ: 今の `App.tsx` では main → main の切り替えが無い（必ず boot か login を経て作り直される）ので起きない。将来「ログインし直し」や「別の人に切り替え」を main のまま行う経路（例: Sprint 3 以降の画面内の切り替え）を足すと、見出し「中心: 前の人」と図（新しい自分中心）、詳細（前の人の relationToMe）が食い違う
- 修正の方向性: どちらか。(a) `App.tsx` で `<MainScreen key={state.me.peer.id} …/>` にして自分が変わったら作り直す（effect は依存 `[]` 相当の「最初の1回」でよくなる）、(b) コメントを「MainScreen は自分が変わると作り直される前提。selfId は実質変わらない」に直す。(a) が安価で確実

### [提案] packages/api/src/session/token.ts:45 — `||!UNIX_SECONDS` の空白が欠けている
- 内容: コメントを移した時に `!LOWER_UUID.test(id) ||!UNIX_SECONDS.test(exp)` と演算子の後の空白が抜けた。lint は通る（整形の規則が無い）ので機械では見つからない
- 失敗シナリオ: 動作は変わらない。読み手が `||!` を見落とし、否定が後ろの条件にだけ付いていることを読み違えやすい
- 修正の方向性: `|| !UNIX_SECONDS` に直す。次に触る時でよい

### [提案] packages/api/src/http/read-body.ts:39-44 — 本文を読む途中の失敗（送り手の切断）は 500 とログになる
- 内容: `reader.read()` が例外になった時（送り手が本文の途中で接続を切った等）は、そのまま onError に届き 500 とスタックのログになる。上限を超えた時の `releaseLock()` もこの経路では呼ばれない
- 失敗シナリオ: curl で大きな本文を chunked で送り始めてすぐ Ctrl+C する → api のログに 500 のエラーが1件出る。応答は相手に届かないので利用者への影響は無く、変更前の `c.req.text()` でも同じ振る舞い（今回の変更で悪化はしていない）
- 修正の方向性: 今は直さなくてよい。運用のログが騒がしくなったら、読み込みの失敗を `AppError(400, REQUEST_REJECTED)` に包む（ログなし）かを architect と決める。ロックの解放は `try { … } finally { reader.releaseLock() }` にまとめると、上限超えと失敗の両方を1か所で扱える

## 観点ごとの確認結果

### 本文の上限（`readBodyText`）
| 観点 | 結果 |
|---|---|
| バイト数で数える | `value.byteLength`（`Uint8Array`）で数える。文字数ではない。S1-1-18 (5) のテストあり |
| 上限までしか読まない | 1チャンクごとに足し、超えた時点で読むのをやめて 413。メモリに持つのは「上限＋最後の1チャンク」まで（チャンクの大きさは Node の受信単位で有界）。(7) の終わらない本文のテストあり |
| 長さのヘッダーを信じない | ヘッダーが上限を超えれば読まずに 413（早期の打ち切り）。上限以下でも実際に読んだ量を数える。数字以外（`1024, 1024`・`-1`・空など）は `undefined` として読みながら数える側に回るので、ヘッダーで判定を省ける抜け道は無い |
| 上限ちょうど | `size > maxBytes` で 1024 バイトは通る（openapi「ちょうど 1024 バイトは受け付ける」と一致） |
| 独自のログを出さない | `AppError(413)` を投げ、onError の業務エラーの経路でログなし。T1-1-06 のテスト2件あり |
| 順序（openapi・ADR 0005） | 大きさ → メディアタイプ → JSON → DB。`text/plain` の 2048 バイトが 413 になるテストあり |
| 文字への変換 | `TextDecoder('utf-8')` の既定（`fatal: false`・BOM を落とす）は `Request.text()` と同じ。変更前と JSON の解釈が変わらない |
| ストリームの扱い | 上限超えは `releaseLock()` のみで `cancel()` しない。取り消すと 413 が届く前に接続が切れうる、という開発の判断は妥当。読み残しは `@hono/node-server` が捨てる |
| 本文の二重読み | 読んだ後に `c.req.text()` 等を呼ぶ箇所は無い（onError も本文を読まない） |
| 応答の形 | `{ code: REQUEST_REJECTED, message }`、`Set-Cookie` なし（openapi の 413 の記載どおり） |

### uuid の検査の共通化
- `LOWER_UUID` は変更前の token.ts の正規表現と同一（`^…$`、小文字のみ）
- `ANY_CASE_UUID` は同じパターンに `i` フラグ。変更前の `[0-9a-fA-F]` と受け付ける文字列は同じ（区切りの `-` の位置・桁数も同じ、前後の空白や波かっこ付きの形は従来どおり 400）。`g` フラグが無いので `.test()` が状態を持たない
- 入力は zod の transform で小文字にしてから使うので、`uuidArray` の新しい検査（小文字のみ）と食い違わない。`uuidArray` の呼び出し元（`repo/graph.ts:33`・`repo/peers.ts:52`）に渡る id は DB から `::text` で読んだもの（PostgreSQL は小文字で出す）だけで、正しい入力で例外になる経路は無い。空の配列は `every` が真で `{}` になり従来どおり

### web の中心の保持の effect
- 実行順: 同じ描画の effect は宣言順に動くので、初回は「ref の更新 → 最初の要求」の順になり、ref は常に最新の `requestNetwork` を指す
- StrictMode の二重実行: 1回目の要求 → 片付けで `cancel()`（1回目が古くなる）→ 2回目の要求、で2回目だけが反映される。tracker は `cancel()` の後も `start()` が使えるので止まらない
- `guard` の作り直し: 最初の要求は再実行されず、片付けの effect の依存（tracker 2つ）は `useState` で固定なので応答待ちを取り消さない。C2 テスト設計レビューで追加した2件のテストで確認済み
- 古い応答: `changeCenter`・`retryNetwork` は描画時点の `requestNetwork` を直接呼び、番号の比較で最後の要求だけを反映する。変更前と同じ
- 残る懸念は自分が変わった時の扱い（上の提案1）だけ

### `aria-disabled` の扱い
- クリック: `aria-disabled` では `onClick` が止まらないが、`App.tsx` の `onLogout` 先頭の `if (logout.sending) return` が止める。`setLogout({ sending: true })` は `await` より前に呼ばれ、クリックは React の離散イベントとして描画が同期で確定するので、素早い2回目のクリックも新しい関数（`sending: true`）を見る。「もう一度押しても DELETE は1回だけ」のテストあり
- キーボード: Enter・Space はボタンの `click` を起こすので同じ判定で止まる。フォーカスはボタンに残る（`disabled` を付けない）。実ブラウザでのフォーカスは C2 動作確認（C1-221）に任せる、という申し送りは妥当
- 見た目: `:hover:not([aria-disabled='true'])`・`[aria-disabled='true']` に置き換え済み。`:disabled` の残りはヘッダーのボタンには無い
- 送信中でない時は `aria-disabled="false"` が出るが、読み上げ・テスト（`not.toBe('true')`）とも問題ない

### 防御の要否（ノードに無い端を持つ線を除く）
- **不要**。`buildNetwork` の線は `edgesWithin(access, ids)` で、`ids` はノードを作るのと同じ `reached` の id。SQL は「両端がともに `ids` に含まれる」線だけを返すので、問い合わせの間に DB が書き換わっても、線の両端は必ず応答のノードにある（API の構造で保証）
- 書き換わった時に起こりうるのは、ノードの `degree`・`hop` と線の本数が食い違う程度で、Cytoscape.js の例外にはならない
- よって C1 の提案8のうち「画面で存在しないノードへの線を足して例外になる」は前提が誤っていた。web 側の防御は入れなくてよい。読み取りを1つのトランザクションにまとめるかは、数値の食い違いの問題として Sprint 2 以降の判断のままでよい
- 将来 API の作り方を変えて（例: 線を別の中心の範囲で引く）この保証が崩れる時は、その時に API 側のテストで「線の両端はノードにある」を確かめるのが先

### その他（前サイクルで見ていない観点）
| 観点 | 結果 |
|---|---|
| エラー経路 | `uuidArray` の検査違反は素の `Error` で 500・ログあり（プログラムの誤りとして妥当）。本文の読み込み途中の失敗は提案3 |
| リソースの解放 | 上限超えで読み手のロックを解放。片付けの effect で tracker を取り消す。GraphCanvas の破棄は今回の差分に無い |
| 命名と一貫性 | `SESSION_BODY_MAX_BYTES`・`readBodyText`・`LOWER_UUID`/`ANY_CASE_UUID`・`isSelfPeer`/`detailShownMessage` は意味どおり。依存の型は `AuthDeps` に統一された |
| 自分の文言 | `selectionLine` は id で判定（同名の別人は「さん」）。`DetailPane` は `isSelfPeer` を「これはあなたです。」と読み上げ文で共用し、判定のずれが無い |
| 枠の線のトークン化 | `thin` 13か所すべて `var(--border-width)`。差分の範囲に `thin` の残りは無い。先頭コメントの例外の説明は README を指す形に統一 |
| docker-compose | `CHOKIDAR_USEPOLLING`・`CHOKIDAR_INTERVAL` は開発用の compose のみで、秘密の値ではない。待機中の CPU の増加（3〜10%）は報告に記載済み |
| 秘密情報 | 差分に認証情報らしき値は無い |
| SQL インジェクション | `uuidArray` が関数の中で形を確かめるようになり、`,`・`}` で配列の要素を増やす経路が閉じた |
| XSS | 文言は React のテキストとして出すだけ |
| 仕様整合 | 413 の条件・上限値・順序が openapi の POST /session と一致。生成型（`Me`・`PeerDetail` 等）を使用 |

## 前サイクルの指摘（C1 コードレビューの提案8件）の反映確認
| # | 指摘 | 状態 | 確認内容 |
|---|---|---|---|
| 1 | `POST /session` の本文を最後まで読んでから Content-Type を確かめる | 済 | 上限までしか読まない `readBodyText` に置き換え。大きさが先なので読む順の問題は解消 |
| 2 | `uuidArray` の安全性が呼び出し側の約束頼み | 済 | 関数の中で小文字の uuid かを確かめる |
| 3 | uuid の正規表現が2か所 | 済 | `uuid.ts` に1つのパターンから2つを作る。振る舞いの変化なし |
| 4 | Cookie 名を正規表現に直書き | 済 | `SESSION_COOKIE_NAME` から組み立て。名前は英数字と `_` だけなのでエスケープ不要という判断も妥当 |
| 5 | 依存の型の重複 | 済 | `SessionRouteDeps` を削除し `AuthDeps` に統一 |
| 6 | `MainScreen` の effect が `guard` の作り直しで自分中心に戻る | 済 | ref と effect の分割。テストあり。自分が変わる場合の扱いは提案1 |
| 7 | ログアウトの送信中に `disabled` でフォーカスが外れる | 済 | 設計（app-shell.md §5）を直したうえで `aria-disabled` に。二重送信は既存の判定で止まる |
| 8 | network・詳細の問い合わせが同じ時点を読む保証が無い | 済（設計判断） | トランザクションは C2 設計で Sprint 2 以降の判断に。web 側の防御は上記のとおり不要（指摘の一部を取り下げ） |

## 総評
- 可。重大・要修正は無い。提案3件はいずれも今の動作に影響せず、提案1・2は次に該当の箇所を触る時でよい
- 次の C2 動作確認では、開発の申し送りどおり実ブラウザでのログアウト送信中のフォーカス（C1-221）、自分を選んだ時の文言（PC・スマホ）、枠の見た目を確かめてほしい
- 作業ツリーにある tester の未コミットのテスト3ファイルは、コミットされた後のテストレビューで見る
