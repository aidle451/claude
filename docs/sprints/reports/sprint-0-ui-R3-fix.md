# Sprint 0 デザイン R3 修正報告 — ui-designer

- 入力: `docs/sprints/reports/sprint-0-ui-R3.md`（要修正1件、提案5件）、オーケストレーターの決定（全件採用）
- 結果: 要修正1件・提案5件すべて「反映」。3ファイルの状態を「確定（Sprint 0 デザイン R3）」にした

## 変更したファイル
- `packages/web/src/styles/tokens.css`
- `docs/design/ui/connection-status.md`
- `docs/design/ui/README.md`
- `docs/sprints/reports/sprint-0-ui-R3-fix.md`（本報告。オーケストレーターの指示による）

## 指摘ごとの回答

### [要修正] タイトルを折り返さない記述で、文字200%の時にはみ出す — 反映
- §4 の注記を「まずデモモードを次の行に回す。それでも収まらない時はタイトル自体を折り返す」の2段階に書き換えた。`white-space: nowrap` は付けないこと、横スクロール・右端での切れを出さないことを明記（200% で約 360px になる例も記載）
- §4 の表「タイトルの文字」の行に「折り返し可（`white-space: nowrap` を付けない。`overflow-wrap: anywhere`）」を追記（スマホ・PC の両列）
- §5 のタイトルの CSS（`margin: 0; overflow-wrap: anywhere;`）、§6 の実装メモにも同じ注意を追記
- デモモードのバッジは5文字で短いため `white-space: nowrap` のまま1語として扱う（§4 に明記。はみ出しの原因にならない幅）

### [提案1] `box-sizing` が未定義で最小の高さの意味がずれる — 反映
- tokens.css の冒頭コメントに「すべての要素を `box-sizing: border-box`。min-height などは余白と枠を含んだ値」を明記
- さらに tokens.css に `*, *::before, *::after { box-sizing: border-box; }` の規則そのものを置いた（`main.tsx` で最初に import されるため、画面側で書き忘れても前提がずれない）。画面側で書き直さない・消さないとコメントした
  - 補足: オーケストレーターの決定は「明記」だったが、記述と実際の CSS がずれないように規則も置いた。トークン以外の規則を置くのはこの1つだけ
- `--header-height`・`--status-min-height` のコメントに「上下の余白を含む」を追記
- connection-status.md §4 の冒頭・表の「ヘッダーの高さ」「状態表示」の行・「ページ全体」、§6 に同じ前提を記載

### [提案2] `data-state` の任意／必須のぶれ — 反映
- §3 の「（任意）」を削除し必須にした。色・アイコンの切り替えは `.status[data-state="…"]` のセレクタだけで行い、状態ごとのクラス名（例 `status--db-error`）は作らないと一本化
- テストでも `data-state` の値を見ることを §3 に追記
- §1.1 の表、§4.1 の骨組み、§6 の実装メモでも「必須」「クラス名を作らない」でそろえた

### [提案3] §4 に無い値と、カード・状態表示のクラス名 — 反映
- §4 の表に行を追加
  - 「ヘッダーの色」: 背景 `--color-primary`、文字 `--color-text-on-primary`（10.4:1）
  - 「デモモードの色」: 文字 `--color-demo-fg`、背景 `--color-demo-bg`（6.4:1）、太字
  - 「カード見出し」: `--font-size-lg`、太字、`--line-height-tight`、色 `--color-text`、`margin: 0 0 var(--space-3)`（ブラウザ既定の余白を消し、状態表示との間を 12px）
- 主文言・補足の行にも `margin` を明記（ブラウザ既定の `p` の余白が残らないように）
- §4.1「カードと状態表示の構造」を新設し、HTML の骨組みを掲載: `main.app-main > section.status-card > h2.status-card__title ＋ div.status[role=status][data-state] > svg.status__icon ＋ div.status__body > p.status__message ＋ p.status__hint`。flex の指定、左の線の書き方、PC の中央寄せも記載
- §1.1 の表に「カード」の行を足し、カード見出し・状態表示にクラス名を記載

### [提案4] 動きを減らす設定で 0ms にすると `transitionend` が起きない — 反映（申し送り）
- README「Sprint 1 で決めること」に8番として追加（詳細シート・パネルの開閉。待たない作りを基本にし、待つ場合は時間0の分岐を入れる。1ms 案は Sprint 1 で必要になった時に判断）
- README「アクセシビリティの原則」に「`transitionend` / `animationend` を待つ処理を書かない。待つ場合は時間0の分岐」を追加
- tokens.css の `prefers-reduced-motion` のコメントにも同じ注意を追記。値は 0ms のまま

### [提案5] 見出しの「サーバー」が専門用語 — 反映（申し送り）
- README「Sprint 1 で決めること」4 に「利用者に見せる帯にする時は『サーバー』『API』『データベース』を使わない言い方（例『ただいま使えません』）にする」を追記
- Sprint 0 の見出し・主文言は、開発者向けの確認画面で受入条件どおりのため変えない旨も同じ項目に記載

## 状態の更新
- `connection-status.md`: 冒頭に「状態: 確定（Sprint 0 デザイン R3）」を追加、改訂欄に R3 の内容を追記
- `tokens.css`: 冒頭コメントに「状態: 確定（Sprint 0 デザイン R3）」を追加
- `README.md`: 冒頭に「状態: 確定（Sprint 0 デザイン R3）」を追加（Sprint 1 の項目は方針のみで、Sprint 1 で確定すると注記）。申し送りの見出しを「R1〜R3」に更新

## PC とスマホの反映漏れの確認
- §4 の表で追加・変更した行（ヘッダーの色、タイトルの文字、デモモード、デモモードの色、カード見出し、主文言、補足）は、すべてスマホ・PC の両列に値または「同じ」を記載した
- タイトルの折り返しは PC の列にも「折り返し可」を記載
- §4.1 の骨組みは PC・スマホ共通。PC だけの差（カードの中央寄せ）は §4.1 の末尾と §4 の表に記載
- 「折り返さず」「任意」の記述が残っていないことを検索で確認した

## developer への実装メモ（今回の変更分）
- tokens.css を最初に import すれば `box-sizing: border-box` が全要素に効く。画面側で書き直さない
- `.app-header__title` に `white-space: nowrap` を付けない。`margin: 0; overflow-wrap: anywhere;`
- `h1`・`h2`・`p` は `margin: 0` にしてから、§4 の表のトークンで間隔を付ける
- 色の切り替えは `.status[data-state="checking|ok|db-error|api-error"]` のセレクタだけ。状態ごとのクラス名は作らない
- クラス名は §4.1 の骨組みどおり（`status-card`、`status-card__title`、`status`、`status__icon`、`status__body`、`status__message`、`status__hint`、`app-main`）

## 未決事項
- なし（Sprint 1 への申し送りは README「Sprint 1 で決めること」1〜8 に集約）
