# Sprint 0 テスト設計レビュー R2（reviewer）

- 対象: テスト11ファイル、確認手順書 C:\Users\kutsuna\Desktop\claude-work\scbplatform_v2\docs\sprints\sprint-0-checklist.md、tester の報告 C:\Users\kutsuna\Desktop\claude-work\scbplatform_v2\docs\sprints\reports\sprint-0-test-R1.md
- 観点（R2）: 自動の受入条件のカバー漏れ。テストの中身が条件より弱くないか
- 方法: コードを読んで確認した（実行はしていない）。pg の文言だけは、同じマシンの別プロジェクトにある pg 8.16.3 と pg-pool 3.14.0 のソースで確かめた
- 指摘: 重大 0、要修正 3、提案 2

## 指摘（重大度順）

### [要修正] packages/api/src/db/migrate.test.ts:14-15, 137-141 — 「クライアントの接続タイムアウト」の文言を探す場所が違う
- 内容: 定数 `'Connection terminated due to connection timeout'` は pg 本体ではなく pg-pool の文言です（pg-pool/index.js 276行の `new Error('Connection terminated due to connection timeout', { cause: err })`）。テストは `readAllJs(dirname(req.resolve('pg')))`、つまり pg/lib だけを探しています。pg/lib/client.js にあるのは `'timeout expired'`（106行）と `'Connection terminated'`／`'Connection terminated unexpectedly'`（136行）だけです。
- 失敗シナリオ:
  - pg 8.16.3 を入れると、実装が正しくても「S0-1-30: クライアントの接続タイムアウトの文言が、導入済みの pg のソースに存在する」が必ず失敗します。
  - 失敗時のメッセージは「pg の版で文言が変わった。テストの定数と isConnectionError を合わせる」です。この案内に従って定数を pg/lib にある `'timeout expired'` に変えると、壊れます。計画では接続に `pg.Pool` を使う（Task 4 の `createDb`）ので、実際に届くのは pg-pool が包んだ `'Connection terminated due to connection timeout'` です。そのため本物の接続タイムアウトを再試行の対象と判定できなくなり、DB の起動待ちの間に api が起動を止めます（S0-1-17 が失敗）。
  - 冒頭のコメント「pg: クライアントの接続のタイムアウト」も出どころを誤って示しています。
- 修正の方向性:
  - この定数は `poolSource`（pg-pool）で探す。または pg と pg-pool の両方を連結して探す。
  - コメントを「pg-pool: プール経由のクライアント接続タイムアウト（cause に元のエラーを持つ）」に直す。
  - R1 報告の要確認 D の「落ちたら定数を直す」の前に、どのパッケージにある文言かを確かめる手順を足す。

### [要修正] 全テスト11ファイルのテスト名、sprint-0-checklist.md:115-118（C-23）、:191（C-37） — テスト名の形が受入条件 S0-3-07・S0-2-02 と合わない
- 内容:
  - 受入条件の決まり（sprint-0.md の「受入条件」冒頭）は「テスト名は実装計画どおりストーリーIDで始める（例 `S0-1: …`）。末尾に受入条件IDを付けてよい（例 `（S0-1-07）`）」です。
  - S0-3-07 の期待結果は「テスト名がすべてストーリーID（`S0-1:` 〜 `S0-4:`）を含む」です。
  - S0-2-02 と S0-2-03 は、テスト名を「S0-2: 生成済みの型が spec/openapi.yaml と一致している」と文字どおり指定しています。
  - 実際のテスト名はすべて `S0-1-44: …` のように受入条件IDで始まり、`S0-1:` の形を含むテストは0件です（grep で確認）。
  - 確認手順書の C-23 は、受入条件ではなく tester 独自の形（`S0-[1-4]-[0-9]{2}:`）で検査しています。C-37 も受入条件と違う名前（「S0-2-02: …」）で探しています。
- 失敗シナリオ: 受入条件 S0-3-07 の文面どおり `S0-1:` 〜 `S0-4:` を含むかを調べると、全テストが不合格になります。S0-2-03 の手順で「S0-2: 生成済みの型が…」というテストを探しても見つからず、機能レビュー会のデモ D-4 で名前が合いません。
- 修正の方向性: テスト名を `S0-1: DBに接続できればhealthは200…（S0-1-09）` の形（先頭にストーリーID、末尾に受入条件ID）に統一する。C-23 の正規表現を `S0-[1-4]:` に、C-37 の期待結果のテスト名を受入条件どおりに直す。受入条件ID を先頭に置く形を残したいなら、受入条件の側の変更（architect とオーケストレーターの判断）が先に必要です。

### [要修正] packages/web/src/App.test.tsx:34-41 — S0-1-24「ヘッダーに」表示することを確かめていない
- 内容: テストは次の3つを別々に確かめているだけです。
  - h1「SCB つながりマップ」が画面のどこかにある
  - 「デモモード」が画面のどこかにある
  - banner がある

  受入条件は「ヘッダーに『SCB つながりマップ』と『デモモード』を表示」です。UI 仕様 §1.1・§5 では、どちらも `<header>` の中に置きます。
- 失敗シナリオ: `<header></header>` を空のまま置き、h1 とデモモードのバッジを `<main>` の中に書いた実装でも、テストは通ってしまいます。
- 修正の方向性: `const banner = screen.getByRole('banner')` を取り、その中を `within(banner).getByRole('heading', { level: 1, name: 'SCB つながりマップ' })` と `within(banner).getByText('デモモード')` で確かめる。

### [提案] packages/web/src/App.test.tsx:61-77 — S0-1-22「応答の message を表示」と固定文言の表示を見分けられない
- 内容: 応答の message に、既定の文言と同じ「データベースに接続できません」を使っています。UI 仕様 §6 は「描画では message をそのまま出す（描画側で固定文字列に置き換えない）」としています。
- 失敗シナリオ: `DB_UNAVAILABLE` のとき応答を無視して固定文字列を出す実装でも、2つのテストとも通ります。今後 API の message が変わったときに、画面だけ古い文言のまま残ります。
- 修正の方向性: 既定の文言と違う message（例「DB停止中（テスト用）」）を返す 503 のケースを足し、その文字列が `data-state=db-error` で表示されることを確かめる。今ある「message が空なら既定の文言」のテストと組で使えば、引き継ぎと既定値の切り替えの両方を確かめられます。

### [提案] packages/web/src/api/client.test.ts:109-114 — S0-1-37 の「Error 形式でない」本文で、code と message の片方だけの不備を試していない
- 内容: 本文が `{ error: 'x', code: 1 }` で、message が無く code も文字列でない、という2つの不備を同時に持っています。ADR 0005 の条件は「code と message が文字列」です。
- 失敗シナリオ: `typeof body.code === 'string'` だけを見る実装に `{ code: 'X' }` が届くと、message が undefined の `ApiClientError` が投げられます。それでもこのテストは通ります。
- 修正の方向性: `{ code: 'X' }`（message 無し）と `{ message: 'x' }`（code 無し）を `it.each` で足し、どちらも `API_UNREACHABLE` になることを確かめる。

## 前ラウンド指摘の反映確認
- 該当なし（テスト設計レビューは今回の R2 が初回）

## 確認した観点
- 自動の受入条件52件それぞれについて、対応するテストの中身が条件の前提・操作・期待結果を満たしているか
  - 中身が十分だったもの: S0-1-09〜14、33、39、40、42〜44、29〜32、41、20、21、23、25、36、37、S0-2-02、S0-3-11、12、S0-4-01〜16、19〜26
  - 条件より弱いもの: S0-1-24（要修正）、S0-1-22（提案）
  - S0-1-30 は中身は足りているが、文言の確かめ方に誤りがある（要修正）
- 壊れても通る弱いアサーションがないか
  - 本文の完全一致、Content-Type、SQLSTATE（23514／23505）、`instanceof`、件数の一致は、どれも条件どおりの強さだった
  - S0-4-20 の 'unknown' と responded_at ありの組み合わせは、状態の CHECK だけで拒否されるかを確かめられている
- 制約テストの前提が設計と合うか: peers の任意の列は既定値 `''` を持つため、`INSERT INTO peers (name, subnet)` で 23502 にならない（data-model §2.1）
- 実装計画との名前の一致: 仮決め3件（makeCheckDb の置き場所、SeedPeer／SeedTag の形、App の既定エクスポート）は計画 Task 2・5・6 の追記と一致
- pg・pg-pool の実際の文言（8.16.3／3.14.0）と、テストの定数・探す場所
- 秘密情報: テストに書かれた接続 URL はすべてパスワードを含まない形（`postgres://scb@db:5432/...`）。環境変数の値は8文字未満の仮の値
- 確認手順書: 手動・人の35件に対応する手順があること、終了コードと `grep -c` を別の実行で確かめていること、秘密の値を表示するコマンドを使っていないこと、人が実施すべき7件の明記。C-23 と C-37 のテスト名は上記の要修正
- 異常系・境界値: 空文字、URL として解析できない値、循環する cause、200 で本文が HTML の場合を確認。並列実行時の競合は、受入条件上は手動（S0-3-08）の扱い

## 総評
要修正。前の2件はどちらも正しい実装でもテストが落ちる、あるいは受入条件の文面どおりに検査すると不合格になる問題です。
- pg-pool の文言を探す場所の誤りは、文言探しが pg-pool も見るように直せば解消します。
- テスト名の形は、名前を一括で置き換え、C-23 と C-37 を直せば解消します。
- S0-1-24 は、ヘッダー内に限定した確認を足せば解消します。

この3件を直せば次へ進めます。提案2件は任意です。

関連ファイル:
- C:\Users\kutsuna\Desktop\claude-work\scbplatform_v2\packages\api\src\db\migrate.test.ts
- C:\Users\kutsuna\Desktop\claude-work\scbplatform_v2\packages\web\src\App.test.tsx
- C:\Users\kutsuna\Desktop\claude-work\scbplatform_v2\packages\web\src\api\client.test.ts
- C:\Users\kutsuna\Desktop\claude-work\scbplatform_v2\packages\shared\src\openapi.test.ts
- C:\Users\kutsuna\Desktop\claude-work\scbplatform_v2\docs\sprints\sprint-0-checklist.md
- C:\Users\kutsuna\Desktop\claude-work\scbplatform_v2\docs\sprints\sprint-0.md
