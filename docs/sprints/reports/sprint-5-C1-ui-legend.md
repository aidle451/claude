# Sprint 5 サイクル1 「図の見方」と図の状態の文の重なり（コードレビュー 要修正1）の決定

## 決めたこと（2026-11-11）
- スマホ（幅 1023px 以下。縦向き・横向きとも）で、図の状態の文（`.graph-state`。読み込み中・エラーの文と補足と「もう一度読み込む」・空の文）は **「図の見方」の下から始める**。`.graph-state` の上の内側を新しいトークン `--legend-toggle-clearance`（上 8 ＋ ボタン 44 ＋ 間 8 = 60px）にする。左右・下は今の `--space-4` のまま
- 「図の見方」は状態の文が出ている間も **隠さず、置き場所（左上）も変えない**（`mobile.md` §11 の「エラーの時も出す」のまま。開閉の状態も保つ）
- DOM の順を **キャンバス → 「図の見方」 → `.graph-state`** に変える（前は `.graph-state` の後）。見た目の上から下の順と Tab の順をそろえるため（`mobile.md` §4.2 の Tab の順「図の見方 → もう一度読み込む」は前から書いてあったが、前の DOM の順では逆になっていた）。「図の見方」に `z-index: 1` を付け、開いたカードは状態の文の上に描く
- 開いたカードの下に隠れた状態の文・「もう一度読み込む」は、「図の見方」を閉じれば見える。状態の文は `role="status"` のままなので読み上げは今どおり届く
- PC は変えない（凡例はいつも出す、`.graph-state` の内側は `--space-4`、「図の見方」の折りたたみは描かない）
- 範囲の線引き 1〜14 は変えていない
- 採らなかった案: 状態の間は隠す（§11 と食い違い、Tab の順も揺れる）／右上に置く（空の文は真ん中寄せで幅によって重なる）／状態の文を右に並べる（320 で3行以上に折り返す）

## 変更したファイル
- `docs/design/ui/mobile.md`: §4.2 の置き場所（DOM の順・`z-index: 1`）、Tab の順の補足、「状態の文との重なり」の項を追加、PC の行に補足。§11 の図の行に1文追加
- `docs/design/ui/graph.md`: §2.3 の状態の重ね場所の行に、スマホの DOM の順と上の内側を補足
- `packages/web/src/styles/tokens.css`: `--legend-toggle-clearance` を追加

## developer への実装の直し
1. `packages/web/src/screens/GraphPane.tsx`: `{mobile && (<details className="graph-legend-toggle">…)}` を `GraphCanvas` の直後・`<div className="graph-state">` の前へ移す（中身・クラスは同じ。条件付きの位置は残るので PC/スマホの切り替えで `.graph-state` が作り直されることはない。コメントの「状態の重ね場所は…」の位置も合わせる）
2. `packages/web/src/screens/mobile.css`（幅 1023px 以下の中）:
   - `.graph-legend-toggle` に `z-index: 1;`
   - `.graph-state { padding-top: var(--legend-toggle-clearance); }` を足す（横向きの規則で `.graph-state` を上書きしていないことも確かめる）
3. PC の `screens.css` の `.graph-state` は変えない

## tester が足す確かめ
- 単体（jsdom）: スマホで `.graph-stage` の子の順が キャンバス → `details.graph-legend-toggle` → `.graph-state` であること。PC では `details.graph-legend-toggle` が無く、`.graph-state` がキャンバスの次であること
- 単体（CSS の読み取り。`layout-css.test.ts` の書き方）: スマホの規則で `.graph-state` の `padding-top` が `var(--legend-toggle-clearance)`、`.graph-legend-toggle` の `z-index` が `1`。PC の規則では `.graph-state` の上の内側を変えていないこと。`tokens.css` に `--legend-toggle-clearance` があること
- 単体: 図のエラーの時、Tab で「図の見方」の `<summary>` の次に「もう一度読み込む」へ進むこと（`mobile.md` §4.2 の順）
- 動作確認（写し。375×812・320×568・844×390 の横向き）: (a) 読み込み中 (b) 図の取得の失敗（503）の文・補足・「もう一度読み込む」 (c) つながりが無い人を中心にした時の空の文、のどれも「図の見方」に隠れず、キャンバスの中に入ること。(d) エラーの時に「図の見方」を開くとカードが状態の文の上に出て、閉じると「もう一度読み込む」が押せること。(e) PC（1280 幅）の状態の文の位置が前と同じこと

## 未決事項
- なし
