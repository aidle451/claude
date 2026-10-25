# Sprint 0 テスト設計 R2 指摘への対応（tester）

- 対象レビュー: docs/sprints/reports/sprint-0-test-R2.md（要修正3件、提案2件）
- 方針: オーケストレーターの決定どおり全件反映
- 実行: 実行環境がまだ無いため、テストは実行していない（コードの修正のみ）。実装前のため、反映後も全テストは「モジュール未定義」などで失敗する見込み。開発フェーズ冒頭で実行して確かめる

## 指摘ごとの回答

| # | 指摘 | 回答 | 対応内容 |
|---|---|---|---|
| 要修正1 | 接続タイムアウトの文言を pg 本体だけで探している | 反映 | 下記「要修正1」 |
| 要修正2 | テスト名の形が受入条件（`S0-1: …（S0-1-07）`）と違う | 反映 | 下記「要修正2」 |
| 要修正3 | S0-1-24 がヘッダーの中にあることを確かめていない | 反映 | 下記「要修正3」 |
| 提案1 | S0-1-22 で応答の message の引き継ぎと固定文言を見分けられない | 反映 | 下記「提案1」 |
| 提案2 | S0-1-37 で code だけ／message だけの不備を試していない | 反映 | 下記「提案2」 |

### 要修正1（packages/api/src/db/migrate.test.ts）
- 定数 `CLIENT_TIMEOUT_MESSAGE` のコメントを「pg-pool: プール経由のクライアント接続タイムアウト（cause に元のエラーを持つ）」に直した。pg 本体の `timeout expired` に置き換えてはいけない理由（接続は pg.Pool 経由で、届くのは pg-pool が包んだ文言）も書いた
- `TERMINATED_MESSAGE` のコメントに出どころ（pg/lib/client.js）を足した
- 冒頭コメントに「文言が見つからないときは、まずどのパッケージのどのファイルの文言かを確かめてから直す」を足した
- 文言の固定テストは、pg-pool と pg のソースを連結して探す形にした（出どころは pg-pool。版の変更で pg 側へ移っても検知できる）。失敗時のメッセージは「まず pg-pool と pg のどちらにある文言かを確かめ、pg.Pool 経由で届く文言に合わせる（timeout expired に置き換えない）」にした
- テスト名を「pg-pool 経由のクライアント接続タイムアウト」に直した（判定テスト・固定テストとも）
- R1 報告（docs/sprints/reports/sprint-0-test-R1.md）の要確認 D に、3つの文言の出どころと、落ちたときの手順「(1) grep でどのパッケージのどのファイルにあるかを確かめる (2) pg.Pool 経由で実際に届く文言を選ぶ (3) 定数と探す場所を直す」を足した

### 要修正2（全テスト11ファイル、確認手順書 C-23・C-37）
- テスト名104件を一括で `S0-x: 本文（S0-x-yy）` の形に置き換えた（先頭にストーリーID、末尾の全角かっこに受入条件ID）。`it.each` の名前（`%s` を含むもの）も同じ形
- 例外: S0-2-02 の主テストは受入条件の指定どおり「S0-2: 生成済みの型が spec/openapi.yaml と一致している」とし、末尾の受入条件IDは付けていない（S0-2-02・S0-2-03 の文面と完全に一致させるため）
- 確認手順書 C-23: 手順1の正規表現を `S0-[1-4]:` に、期待結果を「`'S0-1:` 〜 `'S0-4:` で始まる（ストーリーID）」に直した
- 確認手順書 C-37: 期待するテスト名を「S0-2: 生成済みの型が spec/openapi.yaml と一致している」に直した
- R1 報告の「テスト名は `S0-x-yy:` で始まる」の記述も新しい形に直した
- C-23 の手順1と同じ grep（it.each を含む形）を手元で実行し、ストーリーIDで始まらないテスト名が0件であることを確かめた

### 要修正3（packages/web/src/App.test.tsx）
- `screen.findByRole('banner')` で header を取り、`within(banner)` で h1「SCB つながりマップ」と「デモモード」を確かめる形にした。header が空で h1 やバッジが main にある実装では失敗する

### 提案1（packages/web/src/App.test.tsx）
- 「S0-1: 503（DB_UNAVAILABLE）なら既定と違う message もそのまま表示する（描画側で固定文言に置き換えない）（S0-1-22）」を追加した
  - 応答の message は「DB停止中（テスト用）」
  - その文字列が data-state=db-error の中に出ること、既定の「データベースに接続できません」が出ないこと、補足文が出ることを確かめる
- 既存の「message が空なら既定の文言」のテストと組で、引き継ぎと既定値への切り替えの両方を確かめられる

### 提案2（packages/web/src/api/client.test.ts）
- `it.each` で `{ code: 'X' }`（message 無し）と `{ message: 'x' }`（code 無し）の2件を追加した。どちらも status=500、code=API_UNREACHABLE、message=APIに接続できません になることを確かめる

## テスト件数の変化
| ファイル | R1 | R2 修正後 |
|---|---|---|
| packages/web/src/App.test.tsx | 10 | 11（提案1 で +1） |
| packages/web/src/api/client.test.ts | 10 | 12（提案2 で +2） |
| そのほか9ファイル | 変更なし | 変更なし（テスト名の形とコメントのみ） |

## 受入条件 ↔ テストの対応表の差分
- R1 報告の対応表（自動52件）から、対応するテストの抜けは無い。今回の変更は次のとおり
  - S0-1-22: テストを1件追加（応答の message の引き継ぎ）
  - S0-1-24: 中身を強化（header の中に限定）
  - S0-1-30: 文言を探す場所を修正（pg-pool を含める）
  - S0-1-37: テストを2件追加（code だけ／message だけの不備）
  - S0-2-02: 主テストの名前を受入条件の指定どおりにした
- 未カバー: なし

## 変更したファイル
- packages/api/src/db/migrate.test.ts（要修正1・2）
- packages/web/src/App.test.tsx（要修正2・3、提案1）
- packages/web/src/api/client.test.ts（要修正2、提案2）
- packages/api/src/app.test.ts、env.test.ts、db/schema.test.ts、db/seed-data.test.ts、db/seed.test.ts、routes/health.test.ts、test/db.test.ts、packages/shared/src/openapi.test.ts（要修正2: テスト名のみ）
- docs/sprints/sprint-0-checklist.md（C-23・C-37）
- docs/sprints/reports/sprint-0-test-R1.md（要確認 D、テスト名の形の記述）

## 守ったこと
- 認証情報らしい値は追加していない。追加した値は短い仮の値（'X'、'x'、日本語の表示文言）のみ
- 秘密保持契約の英字略語の3文字が続く綴りが、変更したファイルに無いことを grep で確かめた
- 実装コードは触っていない
