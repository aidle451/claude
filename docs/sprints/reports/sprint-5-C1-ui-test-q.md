# Sprint 5 サイクル1 テスト設計の疑問への回答（ui-designer）

対象: `docs/sprints/reports/sprint-5-C1-test.md` §7 の 1・2。範囲の線引き 1〜14 は変えていない。

## 1. PC → スマホで「たたむ」にフォーカスがあった時の行き先
**決めたこと: 出すタブの見出しへ移す**（`mobile.md` §9 に「PC → スマホのフォーカス」を足した）
- 出すタブは今までどおり `PaneView` だけで決める（お知らせ → お知らせ、作る → 自分、ほか → つながり）。行き先は そのタブの §3.1 の見出し: つながり＝`#graph-center-title`、お知らせ・自分（作る）＝`#detail-title`
- 「探す・一覧」のタブには替えない。フォーカスの場所でタブが替わると、同じ幅の変化で結果が変わるため。「探す・一覧」には下のタブ1回で届く
- たたむボタンだけの話にせず、PC → スマホで「消える部品」（ヘッダーの右側・たたむ／開く）と「隠れる所に入る部品」（左のペインの入力・行・図の一覧、何も選んでいない時の右の詳細）をまとめて同じ決まりにした。グラフのペイン・選んでいる時の詳細・お知らせ・作るの中は見えたままなので動かさない
- 替わる前からフォーカスが `body` だった時は動かさない（触っていない人のフォーカスを勝手に動かさない）
- Sprint 4 の決まり（`search.md` §1.4 の「`<summary>` へ」）は Sprint 5 で置き換えると、`search.md` に注を足した。`app-shell.md` §8.3 の表にも行を足した
- 今のテスト（`App.side-pane.test.tsx` 378行目「inert の中にも body にも残らない」）とは合う（`#graph-center-title` はつながりのタブで `inert` でない）。`App.mobile-resize.test.tsx` のヘッダーの「お知らせ」→ `#detail-title` のテストとも合う（お知らせを出していたのでお知らせのタブの見出し）
- 受入条件 S4-1-05 の「消える部品は出る方の同じ役の見出しへ」とも食い違わない（PC → スマホの「同じ役」を「出すタブの見出し」と仕様で決めた形）

## 2. シートの高さの印
**足した**（`mobile.md` §5.2）: シートの見せ方の間、`aside#detail` に `data-sheet="low"` か `data-sheet="high"`。`panel`・シートを出さない時・PC では付けない。値は状態の `sheet` をそのまま写す。横向きでも状態どおり（見た目は同じ）。§14 の CSS の書き分けもこの印にした（`.detail-pane[data-presentation="sheet"][data-sheet="low|high"]`）。§15 の確かめ方にも足した

## 変更したファイル
- `docs/design/ui/mobile.md`（§5.2 高さの印、§9 PC → スマホのフォーカス、§14 実装メモ2か所、§15）
- `docs/design/ui/search.md`（§1.4 に Sprint 5 の置き換えの注）
- `docs/design/ui/app-shell.md`（§8.3 の表に1行）

## developer への実装メモ
- `matchMedia` の `change` を受けた時（状態を替える前）に `document.activeElement` を覚え、スマホの配置で描き直した後に「その部品が文書から外れた・`[inert]` の中・`[hidden]` の中、または今のフォーカスが `body`」なら、出すタブの見出しへ `focus({ preventScroll: true })`。たたむボタンを名指しで見る作りにしない
- `data-sheet` は `sheet` の状態から付ける。CSS の高さはこの印で書き分ける

## tester への申し送り（任意。受入条件は変えなくてよい）
- `App.side-pane.test.tsx` の 378行目のテストは今のままでも通る。強めるなら `document.activeElement?.id` が `graph-center-title` であることを足せる
- 左のペインの入力にフォーカスがある時に狭めた場合（同じ決まり）・お知らせ・作るを出していない時にヘッダーの右側のボタンにフォーカスがあった場合→ `#graph-center-title`、のテストは無い。足すかはお任せ
- シートの高さは `data-sheet` で読めるようになった（文言で読む今のテストも通る）

## 未決事項
- なし
