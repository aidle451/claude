# Sprint 0 デザイン R2 修正報告 — ui-designer

- 入力: `docs/sprints/reports/sprint-0-ui-R2.md`（要修正3件、提案5件）、オーケストレーターの決定（R1 未決1〜7）
- 結果: 要修正3件・提案5件すべて「反映」。R1 未決1〜7 もすべて決定どおりに反映

## 変更したファイル
- `packages/web/src/styles/tokens.css`
- `docs/design/ui/connection-status.md`（全体を R2 版に書き直し。章立ては R1 と同じ）
- `docs/design/ui/README.md`
- `docs/sprints/reports/sprint-0-ui-R2-fix.md`（本報告。オーケストレーターの指示による）

## 指摘ごとの回答

### [要修正1] 4つの状態に入らない失敗の行き先 — 反映
- 方向性 (a): §2 の表に「その他のエラー」の行を追加。(1) 上記以外の `code` の `ApiClientError` は `message` が空でなければ `message`、空なら `APIに接続できません`。(2) `ApiClientError` 以外の例外（`res.json()` の `SyntaxError` など）は `APIに接続できません`。見た目は API不可と同じ（赤・丸に×・補足あり）
- 方向性 (b) の選択: **`api-error` に表示文言を持たせる**（`{ kind: 'api-error'; message: string }`）を選んだ。5状態目（`unknown-error`）を足さない
  - 理由: `data-state` の列挙（`checking | ok | db-error | api-error`）と §3 の記述、テストの状態の数を変えずに済み、変更が最小。見た目も API不可と同じなので別状態にする利点が無い
- §6 に、状態を作る時に主文言を決める対応表と、`try/catch` で全例外を受けること（`SyntaxError` で「確認中…」に止まらない）を追記
- §2 の「接続OK」のきっかけを「200 で、本文を JSON として読めた」に明確化

### [要修正2] `DB_UNAVAILABLE` で `message` が空の時 — 反映
- 方向性は両方を採用（どちらも記述の追加だけで小さい）: §2 冒頭に共通ルール「どの状態でも主文言は空にしない。空の時は状態ごとの既定文言」を置き、DB不可の行にも「空なら `データベースに接続できません`」を明記
- 「空」の判定は `message.trim() === ''`（空白だけの文字列も空とみなす）と §6 に明記

### [要修正3] 生の px を書かない規則と、トークンの無い値の矛盾 — 反映
- 選択: **tokens.css にトークンを足す**（`--status-min-height` 56px、`--status-accent-width` 4px、`--icon-size-md` 24px、`--duration-spin` 1s）。§2.2・§4 から参照
  - 理由: どちらの案も変更は数行で、developer の実装の手間も同じ（値を書くか変数を書くか）。トークン案なら「生の px を書かない、例外は `@media` の 1024px だけ」という規則が例外の追加なしで保て、レビューで判定しやすい。`--header-height` の流用による意味の違う値の結び付きも防げる。例外案は規則に例外が4つ増え、Sprint 1 で同じ値（アイコン 24px など）を使う画面がまた例外を書くことになる
- tokens.css の `prefers-reduced-motion` のコメントを「止まるのは `--duration-fast` / `--duration-base` を使う動きだけ。回転アイコンは画面側の `@media` で `animation: none` にして止める」に修正。§2.2・§6・README にも「この `@media` は省略しない」と明記

### [提案1] 「高さが跳ねない」が成り立たない・状態表示の内側の余白 — 反映
- 「跳ねない」の主張を削除し「確認中の1行の時に小さすぎないための最小値」に変更。状態が変わると高さが変わってよい（Sprint 0 ではそろえない）と §4 に明記
- 状態表示の内側の余白 `--space-3`、補足と主文言の間 `--space-1`、状態表示の角丸 `--radius-md` を §4 の表に追加

### [提案2] ヘッダーの高さ固定によるはみ出し・タイトルとバッジの間隔 — 反映
- ヘッダーを `min-height: var(--header-height)` にし、高さを固定しない旨を §4・§5 と tokens.css のコメントに記載
- ブランド部に `gap: var(--space-2)`（横と折り返し時の行の間隔の両方）を追加。ヘッダーの上下の余白 `--space-2` も追加
- 320px の計算を「約 180px＋間隔 8px＋約 90px＋余白 32px＝約 310px」に更新（1行に収まる）

### [提案3] 図の接続OK に補足の1行 — 反映
- 方向性のうち両方を採用: 図を DB不可の例（主文言＋補足）に差し替え、図の上に「補足はエラー時のみ。確認中・接続OK では補足の要素ごと置かない」と添えた。§6 にも同じ実装メモを追加

### [提案4] ノード名とノードの塗りのコントラスト（Sprint 1 向け） — 反映
- README の視覚符号化の表に「ノード名」の行を追加（ノードの外の下に置き、白の文字背景。Cytoscape.js の `text-valign: bottom`、`text-background-color`・`text-background-opacity: 1`）
- README「Sprint 1 で決めること」5 に決定事項として記載。tokens.css の `--color-node-label` の下に再計算値と理由のコメントを追加

### [提案5] 選択中の枠がノードの塗りに溶ける（Sprint 1 向け） — 反映
- README の表の「選択中」を二重枠の方針に変更し、トークンに `--color-text` を追加。「Sprint 1 で決めること」5 に「内側 `--color-text`＋白の隙間＋外側 `--color-focus` などで塗りとの差 3:1 以上」を記載。具体的な太さと描き方は Sprint 1 の設計で決める
- tokens.css の `--color-focus` に「主色に対して 2.0:1 のためヘッダー上では使わない」を追記（reviewer の注意事項）

## R1 未決事項への対応（オーケストレーターの決定）
1. DB不可と API不可の色: 両方 `--color-error-*`（赤）にそろえた。違いは主文言とアイコン（円柱に「!」／丸に×）。§2 の表・色の意味づけ・§2.1 のコントラスト表を更新。`--color-warning-*` は Sprint 1 以降の「注意」用に残し、Sprint 0 では使わないと tokens.css と README に記載
2. 補足文と見出し: 両方残した。§1.1 に「補足は主文言と別要素（例 `p.status__hint`）、見出しは `<h2>`。有無は主文言の完全一致に影響しない」と明記
3〜6. README に「Sprint 1 で決めること」の節を新設し、1〜4 として記載（再読み込みボタン・自動の再試行／接続状態の出し方／Cytoscape.js へのトークンの渡し方〔jsdom の注意と TS 定数案〕／補足文とトーストの文言の統一）。connection-status.md §5 の「未決」の記述はこの節への参照に置き換え
7. コントラスト比: tokens.css 冒頭のコメントに「R2 で reviewer が WCAG 2.x の式で再計算し小数1桁で一致を確認」「余裕の少ない組み合わせ（接続OK 4.8:1）」を追記。connection-status.md §2.1 にも同じ注記

## developer への実装メモの変更点（connection-status.md §6）
- 状態の型を判別共用体に変更: `db-error` と `api-error` が `message: string`（画面に出す主文言。空にしない）を持つ。`data-state` には `kind` を入れる（値は4つのまま）
- 主文言は状態を作る時に決める。`DB_UNAVAILABLE`→空なら `データベースに接続できません`／`API_UNREACHABLE`→`APIに接続できません`／その他の `ApiClientError`→空なら `APIに接続できません`／それ以外の例外→`APIに接続できません`
- health の呼び出しは `try/catch` で全例外を受ける
- 補足の要素は `db-error`・`api-error` の時だけ描画する
- 新しいトークン: `--status-min-height`、`--status-accent-width`、`--icon-size-md`、`--duration-spin`。生の px は `@media` の 1024px 以外書かない
- 回転アイコンの `@media (prefers-reduced-motion: reduce) { animation: none; }` は必須
- ヘッダーは `min-height`、ブランド部は `flex-wrap: wrap; gap: var(--space-2)`
- DB不可の色は `--color-error-*`（R1 の `--color-warning-*` から変更）

## PC・スマホの反映漏れの確認
- §4 の表で変更した行（ヘッダーの高さ・余白、タイトルとデモモードの間隔、状態表示、補足）はすべて PC 列も記入済み（PC は左右の余白だけ `--space-5`、他は「同じ」）
- 状態ごとの表示（§2）と読み上げ（§3）は PC・スマホで差が無い

## 残った未決事項
- Sprint 0 の範囲では無し
- Sprint 1 への申し送りは README「Sprint 1 で決めること」1〜7 にまとめた（うち 6 は reviewer の総評にある「色覚の多様性・ノード密集時の見え方」の確認、7 は注意色の使いどころ）
