# Sprint 5 サイクル2 デザイン: 使わなくなったトークン `--graph-height-mobile` を消す

総合レビュー C1 §6 の #6（developer → ui-designer の後半）。

## 消す前の確かめ
- `packages/web/src` の中で `--graph-height-mobile` を含むのは次の3か所だけ。どれも値を参照していない
  - `styles/tokens.css`（トークンの定義と履歴の注）
  - `screens/mobile.css` 337行目: 注の文だけ（「使わない」と書いた注）
  - `screens/layout-css-s5-hover.test.ts`: 「どの規則もこのトークンを参照しない」ことを確かめるテスト（S4-1）。値は見ていないので、トークンを消しても落ちない（developer の報告 `sprint-5-C2-dev.md` の申し送りとも一致）
- `screens/screens.css` の既定の `.graph-stage` の参照の1行は、developer が消し済み（参照は見つからなかった）

## 変更したファイル
| ファイル | 変更 |
|---|---|
| `packages/web/src/styles/tokens.css` | `--graph-height-mobile` の定義と注を消した。冒頭の履歴に「Sprint 5 サイクル2 で消した」の行を足した |
| `docs/design/ui/mobile.md` | §14 の「使わなくなったトークンの片付け」に「済み」の行を足した（消した事実、参照が無いこと、テストは値を見ないこと、PC・横向きの高さは変えていないこと） |
| `docs/design/ui/graph.md` | §1.2 のスマホの図と §5 の表の縦向きの高さを、トークン名でなく値（`min(60vh, 100vw)`、Sprint 4 まで）で書き、Sprint 5 からは `mobile.md` §4.4、トークンはサイクル2 で消したと書いた |

## 画面の要点・developer への実装メモ
- 画面の見え方は変わらない（縦向きは `mobile.css` の本文の残りの高さ、横向き・PC は `--graph-height-landscape`・`--graph-min-height` のまま）
- 実装の変更は要らない。`tokens.css` は整形の対象外なので整形の確かめに影響しない
- PC・スマホの画面仕様の反映漏れ: `docs/design/ui/` の中で `--graph-height-mobile` が残るのは、`graph.md` §5（消した旨の記述）と `mobile.md` §14（片付けの経緯）だけで、どちらも今のトークンとして使う書き方ではない

## 未決事項
- なし
