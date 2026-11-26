# Sprint 6 サイクル2 ui-designer の直し（総合レビュー C1 の直すべき点 #3・#4）

根拠: `docs/sprints/reports/sprint-6-C1-review.md`（:25 の要修正、:37 の提案、:142〜143 の表）、`docs/sprints/sprint-6.md` 範囲の線引き 13。

## 変更したファイル
| ファイル | 場所 | 中身 |
|---|---|---|
| `docs/design/ui/graph-style.md` | §18.5 の2つ目の項（1727 行） | 「`groupPositions` を呼ばない」を、決定 (a)「ネットワーク表示のグループの位置には使わない（同心円へ戻す値として計算してよい。§18.1）」に直した。実装（`GraphCanvas.tsx:263-270`。表示によらず `toGraphElements`・`toGroupElements`（中で `groupPositions`）を作って覚え、ネットワーク表示ならその上に位置・`z`・`labelRoom` を当てる）と同じ流れを書き、ネットワーク表示のまま作り直す時の時間に `groupPositions` の分も入ることを添えた。子の項で「切り替えた時にだけ作る (b) は図の部品の切り出しと一緒に後のスプリント（範囲の線引き 13）」 |
| `packages/web/src/styles/tokens.css` | 285〜290 行（値の行とコメント5行） | `--legend-toggle-clearance` を消した（T6-4-03） |
| 同上 | 冒頭のコメント（61〜62 行に2行足した） | サイクル2 で消したことと、状態の文が帯の流れで下に回ること。48 行の「実装の後に消す」の記録は経緯としてそのまま残した |
| `docs/design/ui/graph.md` | §2 の部品の表「状態の重ね場所」（114 行） | 「スマホだけ上の内側を `--legend-toggle-clearance`」を、Sprint 6 からの形（重ねる帯 `.graph-overlay` の最後に置き、`flex-basis: 100%`・内側 `--space-2`・PC とスマホで同じ規則。並びの流れで「図の見方」・切り替えの行の下から始まる。決め打ちのトークンは使わない）に直した。Sprint 5 までの形は記録として1文残した |
| 同上 | §11.2「こうする理由」（703 行） | 「要らなくなる」を「要らなくなったので Sprint 6 サイクル2 で tokens.css から消した（T6-4-03）」に。114 行と食い違わない |
| `docs/design/ui/mobile.md` | §4.2「状態の文との重なり」（183 行） | トークンで上の内側を決める文を、帯の流れの説明（`graph.md` §11.2 と同じ値）に直し、Sprint 5 の形とトークンを消したことを記録に |
| 同上 | §14 の状態の表「図（読み込み中・エラー・空）」（365 行） | 「上の内側 `--legend-toggle-clearance`」を「重ねる帯の流れで下に回す。決め打ちのトークンは使わない」に |
| 同上 | 冒頭の Sprint 6 の読み方（8 行） | 「トークンはサイクル2 で消した」を足した |
| `docs/design/ui/README.md` | 決定の表 U6-10（358 行） | 「（サイクル2 で消した。T6-4-03）」を足した |

## 検索の結果（`legend-toggle-clearance`、node_modules を除く）
- `packages/` 配下（直した後）
  - `packages/web/src/styles/tokens.css`: 48 行・61 行のコメントだけ（変数の定義・`var()` は無い）
  - `packages/web/src/graph/tokens-s6.test.ts`: 145・159・161 行（tester が「変数として無い・注釈の外に出てこない」を確かめるテストに直し済み。触っていない）
  - `packages/web/src/screens/layout-css-s5-legend.test.ts`: 6・8 行（注釈）、21 行（テストの題名）、25 行（使っていないことを確かめる式）。tester の担当なので触っていない
  - CSS（`screens.css`・`mobile.css` など）・TS・TSX の実装で使う所は **0 件**。`.graph-state` は `screens.css:259-263` で `flex-basis: 100%; padding: var(--space-2)`、スマホの上書きは無い
- `docs/design/ui/` 配下（直した後）: graph.md 114・703、mobile.md 8・183・365、README.md 358 のどれも「消した」「使わない」「記録」の文脈だけ。トークンを使う形の記述は残っていない
- `docs/sprints/` の過去の報告（sprint-5-*・sprint-6-C1-*）と `sprint-6.md:187` は記録なので触っていない

## PC とスマホの確認
- PC: 帯の中は切り替え → 状態の文で、`.graph-state` の規則は PC・スマホ共通。PC に関わる記述（graph.md 114・703）は食い違いなし
- スマホ: mobile.md §4.2・§14・冒頭を帯の流れの説明にそろえた

## developer・tester への申し送り
- developer: 実装の変更は無い（トークンを消しただけで、使う所は 0 件）
- tester: `tokens-s6.test.ts` の許す一覧から外す直しは済んでいる様子。`layout-css-s5-legend.test.ts` の注釈（6・8 行の「消す」）を「消した」にするかは任せる。サイクル2 の確認で web のテスト（T6-4 の2件・S2-3 の legend）を通すこと

## 未決事項
- なし（(b) は範囲の線引き 13 のとおり後のスプリントの改善候補）
