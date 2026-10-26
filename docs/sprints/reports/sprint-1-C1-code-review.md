# Sprint 1 サイクル1 コードレビュー

- 担当: reviewer
- 日付: 2026-10-26
- 対象: `git diff main...HEAD`（ブランチ `sprint/1`）のうち実装コード（`packages/api/src`・`packages/shared/src`・`packages/web/src` のテスト以外）と設定（`packages/web/package.json`）
- 参照: `docs/sprints/sprint-1.md`（受入条件）、`docs/design/network.md`、`docs/design/ui/*.md`、ADR 0005・0007、`spec/openapi.yaml`、開発の報告（`sprint-1-C1-dev-api.md`・`sprint-1-C1-dev-web.md`）
- 進め方: サイクル1のため観点をまとめて1回で確認した。テスト・Lint・型チェックは全件成功と聞いているため再実行していない。`.env` と依存のロックファイルは開いていない

## 結論
- 重大 0／要修正 0／提案 8
- 受入条件・ドメインルール・ADR 0007 の手順に反する箇所や、具体的な失敗の筋道を示せる不具合は見つからなかった。提案は「今は壊れないが、将来の変更で壊れやすい箇所」と、設計に返す小さな改善である

## 指摘（重大度順）

### [提案] packages/api/src/validation.ts:52 と packages/api/src/routes/session.ts:24 — 本文を最後まで読んでから Content-Type を確かめている
- 失敗シナリオ: `Content-Type: text/plain` で数百 MB の本文を `POST /api/v1/session` に送ると、`await c.req.text()` で全部をメモリに読み込んでから 400 を返す。本文の大きさの上限も無いので、同じ要求を並べるとメモリを使い切れる（デモ・localhost の前提なので重大度は低い）
- 修正の方向性: Content-Type の判定を本文の読み込みより前に行う（`parseCreateSession` を「メディアタイプの確認」と「本文の検証」に分ける）。あわせて `hono/body-limit` などで `POST /session` の本文に小さな上限（例: 1KB を超えたら 413 `REQUEST_REJECTED`。既存の onError の表 #2〜#5 に乗る）を付けるかを検討する

### [提案] packages/api/src/repo/sql-helpers.ts:8 — `uuidArray` の安全性が呼び出し側の約束だけに頼っている
- 失敗シナリオ: 今の呼び出し元（network のノードの id、詳細の自分と相手の id）はすべて DB 由来か検証済みなので問題は起きない。将来、検証前の文字列（例: `a,b` や `}` を含む値）を渡すと、パラメータ化はされているので SQL インジェクションにはならないが、配列の要素を増やせてしまい、意図しないピアのタグや線を読み出しうる（または uuid への変換で 500）
- 修正の方向性: `uuidArray` の中で小文字の uuid の形を確かめ、合わなければ例外にする（コメントの約束をコードで守らせる）。正規表現は `session/token.ts` の `LOWER_UUID` と共通化するとよい（次の項目）

### [提案] packages/api/src/session/token.ts:10・packages/api/src/validation.ts:9 — uuid の正規表現が2か所に分かれている
- 失敗シナリオ: 片方だけを直すと、入力では受け付ける id が Cookie では受け付けられない（またはその逆）ずれが起きる。今は両方とも正しい
- 修正の方向性: `LOWER_UUID`（正規形）と入力用（大小を問わない）を1つのモジュールに置き、`uuidArray` の検査（上の項目）でも使う

### [提案] packages/api/src/session/cookie.ts:10 — Cookie 名を正規表現に直書きしている
- 失敗シナリオ: 将来 `SESSION_COOKIE_NAME` を変えた時に正規表現だけ古い名前のまま残ると、Cookie で使えない文字を含む新しい名前の Cookie は「送られていない」と判定され、401 は返るが消す `Set-Cookie` が出ない（ADR 0007 の手順2に反する）。今の名前では正しく動く
- 修正の方向性: 正規表現を `SESSION_COOKIE_NAME` から組み立てる（名前は英数字と `_` だけなのでエスケープ不要）

### [提案] packages/api/src/routes/session.ts:12・packages/api/src/routes/peers.ts:12 — 依存の型が重複している
- 内容: `SessionRouteDeps` は `AuthDeps`（`session/auth.ts:14`）と同じ形。`peerRoutes(deps: AuthDeps & { access: DbAccess })` の `& { access }` は `AuthDeps` に既に含まれていて意味が無い
- 修正の方向性: どちらも `AuthDeps` を使う（Sprint 2・3 でルートが増えた時に3つ目の同じ型を作らないため）

### [提案] packages/web/src/screens/MainScreen.tsx:66-73 — 中心を初期化する effect の依存に `requestNetwork`（＝`guard`）が入っており、`center` を戻さない
- 失敗シナリオ: 今は `guard`（`App.tsx:106`、依存は安定した `enterLogin` だけ）が描画のたびに変わらないので起きない。将来 `guard` の依存に変わる値（例: Sprint 3 の未処理の申請数など）を足すと、中心が 佐藤 花子 の時に `guard` が作り直されるだけで effect が再実行され、自分の network を要求して図は自分中心になるが、`center` の状態は 佐藤 花子 のまま残り、見出し「中心: 佐藤 花子さん」と図・人数が食い違う
- 修正の方向性: 初回の要求は `selfId` が変わった時だけにする（`requestNetwork` を ref 経由で呼ぶ、または effect の中で `setCenter` と `setGraph` も自分に戻す）。あわせて「`guard` が変わっても中心が保たれる」ことを確かめるテストがあると安心

### [提案] packages/web/src/components/AppHeader.tsx:24 — ログアウトの送信中に `disabled` でフォーカスが外れる（設計に返す）
- 失敗シナリオ: キーボードで「ログアウト」を押す → 送信中に `disabled` になりフォーカスが文書の先頭へ外れる → API が止まっていて失敗すると、帯（`role="alert"`）は読み上げられるが、もう一度ログアウトするには先頭から Tab で探し直す必要がある。実装は `app-shell.md` §5 の表（「送信中は `disabled`」）どおりで、仕様の問題
- 修正の方向性: ui-designer に、ログイン画面の人のボタン（`login.md` §3.2 で `aria-disabled` にした理由と同じ）にそろえるかを確認する。そろえる場合は `aria-disabled="true"` と `onLogout` の先頭の `logout.sending` の判定（既にある）で二重送信を防げる

### [提案] packages/api/src/services/network.ts:15・packages/api/src/services/peer-detail.ts:13 — 複数の問い合わせが同じ時点のデータを読む保証が無い
- 失敗シナリオ: network の「範囲内のピア」の問い合わせと「線」の問い合わせの間にシードを入れ直す（`db:seed`。S1-1-31 の手動確認の操作）と、線の両端の id がノードに無い応答になりうる。画面では Cytoscape.js に存在しないノードへの線を足して例外になる可能性がある。developer の報告 §6-5 で自覚済みで、まれな操作の重なりに限られる
- 修正の方向性: Sprint 2 以降で読み取り専用のトランザクション（`REPEATABLE READ`）でまとめるかを決める。web 側は `toGraphElements` で両端がノードにある線だけを渡す防御を足すと安価

## 前ラウンド指摘の反映確認
- サイクル1の最初のコードレビューのため、前ラウンドの指摘は無い

## 確認した観点（指摘ゼロのものも記載）

### 1. 正しさ・仕様整合
| 観点 | 結果 |
|---|---|
| S1-1 の API（`POST /session`・`DELETE /session`・`GET /me`・`GET /peers`）| 受入条件どおり。`POST /session` は 400・404・503 の時に `Set-Cookie` を出さない（応答を作れると決まってから発行）。未知のプロパティは zod が落とす。大文字の id は小文字にそろえる |
| 判定の順序（404 → ログインの確認 → 入力の検証 → 存在の確認）| ミドルウェアをメソッド付きのルートにだけ付けており、`PUT /me` 等は notFound の 404（`Set-Cookie` なし）。`/peers/abc` は認証が先で 401、その後 400 |
| network.md §2 ホップ数 | 再帰 CTE を `UNION`、両向きを LATERAL でたどり、`hop < maxHop` で止め、最後に `min(hop)`。起点が無ければ空 → 404 |
| network.md §3 degree | 全体での数（範囲外の線も数える相関サブクエリ）。詳細も同じ関数 |
| network.md §1 似ている度 | タグの id の集合で Jaccard、空どうしは 0、丸めない。線ごとにアプリで計算（問い合わせを増やさない）|
| network.md §4 共通の知人 | 両者の隣人の積集合から両者自身を除く。自分自身が相手なら空配列。並びは `COLLATE "C"` の name → id |
| network.md §5 基準の分離 | network の hop は中心、`relationToMe` はログイン中のピア（`c.get('me').id`）。network は `me` を使わない |
| network.md §6 範囲・並び | nodes は hop → name → id（`COLLATE "C"`）、edges は両端が範囲内の行だけで source → target、tags は種別 → name |
| 問い合わせの回数 | network 3回、詳細 最大4回（＋ログインの確認1回）。ノード・線ごとの問い合わせは無い |
| openapi との一致・生成型 | 応答は shared の生成型の別名（`Me`・`PeerDetail`・`Network` など）で組み立てており、エラーコードは `ERROR_CODE`、ベースパスは `API_BASE_PATH`。直書きは無い（`git grep` で確認）|
| T1-1〜T1-3 | onError の表（AppError はログなし、HTTPException の 4xx は固定の文言、5xx・接続エラー・その他はログ付き）。`.cause` を読むのは `error-chain.ts` だけ |
| 画面仕様（login・app-shell・graph・graph-style・detail-pane・errors）| 文書構造（見出しの id、`role="status"` を常に置く、`data-state`）、文言、「この人のつながりを見る」の出し分け（§4 の表）、自分の詳細（「これはあなたです。」で似ている度・共通の知人を出さない）、未登録の表記、件数の読み上げの 500ms 遅延、送信中の `aria-disabled`、空の図の文言、凡例の出し分けを確認。`data-state="idle"` の追加は developer の報告 §7-2 で ui-designer への確認事項として挙がっている |
| T1-5（トークンの写し）| `GRAPH_TOKENS` と対応表は `satisfies` で項目の過不足が型で止まる。スタイル関数は生の色・大きさを書いていない |
| トークンの直書き（CSS）| `App.css`・`screens.css` に16進の色・`rgb()` は無い。生の値は `@media` の 1024px と、`visually-hidden` の 1px だけ（コメントで理由あり）|

### 2. セキュリティ
| 観点 | 結果 |
|---|---|
| 署名付き Cookie（ADR 0007）| 中身は `id.exp`、両方を HMAC-SHA256 で署名（有効期限の書き換えで延長できない）。署名は `timingSafeEqual`（長さの比較を先に）。区切りの数・空の部分・uuid の形・整数の形・期限（ちょうど期限で失効）をすべて DB の前に確かめる |
| Cookie の属性 | `HttpOnly`・`SameSite=Lax`・`Path=/api/v1`・`Max-Age=604800`、`Secure`・`Domain` なし。消す時は同じ名前・同じ Path で `Max-Age=0` |
| 他人として振る舞える抜け道 | `relationToMe` の基準は Cookie から得た `me` だけで、要求の中の値から自分を決める経路は無い。`POST /session` で誰にでもなれるのは仕様（ADR 0007）|
| CSRF | `POST /session` はメディアタイプが `application/json` 以外を 400（フォームからの単純な POST を通さない）。CORS は設定していない |
| SQL インジェクション | すべて drizzle の `sql` テンプレートのパラメータ。id は検証済みの uuid。`uuidArray` は1つの文字列パラメータ（上の提案は防御の追加）|
| XSS | 名前・自己紹介・所属・絞り込みの文字はすべて React の文字として描画。`dangerouslySetInnerHTML`・`innerHTML` は無い。図の名前は Cytoscape.js がキャンバスに描く。`style` に入れるのは数値から作った百分率だけ |
| 秘密情報・ログ | 署名鍵は `index.ts` で別の行に取り出して注入（ADR 0007 の書き方）。テストの鍵は `'x'`。ログは日本語の説明と code だけで、例外のメッセージ・接続 URL・Cookie の値を出さない。AppError はログを出さない |

### 3. 競合・エラー処理
| 観点 | 結果 |
|---|---|
| 401 の遷移 | 起動時の `GET /me` の 401 → ログイン画面、ログイン後はどの API の 401 も `guard` でログイン画面へ。ログインごとの番号で、前のログインの 401 が後から届いても画面を書き換えない |
| 503・API に届かない・500 | 起動時は起動エラー（ログイン画面を出さない。S1-1-28）、各場所は状態表示と「もう一度読み込む」。404 `PEER_NOT_FOUND` はボタンを出さない |
| Vite のプロキシが HTML の 200 を返す状態 | `GET /me` の本文が JSON でなければ SyntaxError → 「APIに接続できません」の起動エラーになり、読み込み中で止まらない（api の報告 §5-1 の状態でも画面は壊れない）|
| 読み込み中の取り消し | network・詳細・一覧・起動はそれぞれ要求の番号で最後の応答だけを反映。中心を素早く切り替えても、古い network の応答は捨てる。画面を離れる時は番号を進めて捨てる。中断（AbortController）はせず、通信は5秒の上限で打ち切る |
| ログアウトの競合 | 送信中の2回目は無視。送信中に 401 が届いた場合も、番号の比較でログアウトの応答が画面を書き換えない |
| 例外の握りつぶし | `catch` は (1) 壊れた JSON → 400、(2) 通信失敗 → `API_UNREACHABLE`、(3) health の失敗 → 503／状態表示、(4) 非2xx の本文が読めない → `API_UNREACHABLE` で、いずれも利用者に状態を伝えている。未処理の Promise の拒否は無い |
| DB の無応答 | 業務 API の問い合わせに上限を付けないのは ADR 0005 の決定どおり（画面は5秒で「APIに接続できません」）|

### 4. 保守性
| 観点 | 結果 |
|---|---|
| 責務の分離 | api は routes（入出力）／services（組み立て）／repo（SQL）／session（Cookie）／domain（純関数）に分かれている。web は文言・計算を純関数（`view-text`・`labels`・`graph/*`）に出し、画面部品は表示に専念している |
| 肥大化 | 最大は `screens.css`（656行）。部品ごとに区切りのコメントがあり、今は許容範囲。Sprint 2 で「探す」ペインを足す時に分割を検討するとよい |
| 重複 | 型・正規表現・Cookie 名の重複を提案に挙げた。404 の補足の定数 `MISSING_PEER_HINT` が2か所にあるが、文言が違う（グラフと詳細）ので問題ない |
| 命名・コメント | 日本語のコメントで、仕様の節番号と理由が書かれている |

## 総評
- 次へ進めるか: **可**
- 重大・要修正は無い。提案のうち、`POST /session` の本文の読み込みの順序と `uuidArray` の検査は、サイクル2の見直しで小さく直せるので取り込みを勧める。ログアウトのボタンの `disabled` は ui-designer に確認してほしい
