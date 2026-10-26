# Sprint 1 サイクル1 デザイン修正（ui-designer）— デザインレビュー R3 の反映

- 日付: 2026-10-26
- 対象の報告: `docs/sprints/reports/sprint-1-ui-R3.md`（重大0／要修正4／提案7）
- 結論: **11件すべて反映**（反映しないもの 0件）。320×568 の表の値（1.54 → 1.47）も修正。これでデザインのサイクル1を確定とする
- 受入条件の書き直しが必要なもの: T1-5-01・T1-5-03・T1-5-04・T1-5-06・S1-2-40 の5件（文案は §3）

## 1. 指摘への回答

| # | 重大度 | 指摘 | 回答 | 反映の内容 |
|---|---|---|---|---|
| 1 | 要修正 | 再試行のボタンを押すとボタンが消え、フォーカスが先頭に飛ぶ（起動以外の4か所） | **反映** | `errors.md` §2.2 に共通の規則を新設（押した直後にその場所の見出し `#login-title`・`#graph-center-title`・`#detail-title` へ移す。再びエラーでは移さない）。場所ごとに「見出しの次の Tab で何に届くか」を表で確認して記載（ログインの一覧: 絞り込み欄が出ないのでボタン。ログインの 404: 成功なら絞り込み欄・失敗ならボタン。グラフ: 中心が自分以外なら「自分を中心に戻す」の次。「全体を表示」は `disabled` で止まらない。詳細: ボタン）。`login.md` §4・§6、`graph.md` §3・§6、`detail-pane.md` §5・§6、`app-shell.md` §4 から参照。テストの確かめ方も記載 |
| 2 | 要修正 | スマホ横向き・拡大 400% でキャンバスがページのスクロールをふさぐ | **反映**（方向性の第1案「横向きでは左右いっぱいにしない」を採用） | スマホの配置の横向き（`@media (max-width: 1023px) and (orientation: landscape)`）で、高さ `--graph-height-landscape`（`max(320px, 60vh)`）、幅 `min(高さ, 100% − 2×--graph-scroll-gutter)`、中央寄せ、全周の枠。左右に片側 44px 以上の空きを残し、そこに指・ポインタを置けばページを送れる。`graph.md` §2.3.1・§5、`graph-style.md` §4.5 に横向き（844×390・740×360）と拡大 400%（320×200 相当）の行を追加。動作確認3項目（縦向き指・横向き指・400% ホイール）を §5 に追加。ホイールの扱いを `graph.md` §4 に明記（キャンバスの上では図の拡大に使う。一覧で同じ情報に届く）。文字 200% の時のペインのスクロールも §5 に記載 |
| 3 | 要修正 | 自分の名前の「（あなた）」が図で省かれる | **反映**（(b) を採用） | 自分の `label` を「あなた（山田 太郎）」の順に変更（`graph-style.md` §1・§2・§3・§6、`README.md`、`tokens.css` のコメント）。省かれても先頭の「あなた」が残る。(a) の2行表示は収まりの計算と Cytoscape.js の折り返しの挙動（空白で切れる）の確認が増えるので採らない。図の外（中心の見出し・一覧の行）は省かれないので「山田 太郎（あなた）」のまま。キャンバスの読み上げ名「中心はあなた（山田 太郎）」と図の名前の順がそろう。T1-5-03・T1-5-06 の文案は §3 |
| 4 | 要修正 | `.graph-state` をキャンバス（`role="img"`）の中に置くか外か未記載 | **反映** | `graph.md` §2.3 に「重ねる台」`<div class="graph-stage">`（`position: relative`、大きさと枠はここ）を追加。`.graph-canvas` と `.graph-state` は兄弟、`.graph-state` は `position: absolute` で重ね、常に `pointer-events: none`（ボタンだけ `auto`）。`.graph-canvas` の中には Cytoscape.js 以外を置かない。構造の図とテスト（`role="img"` の中に `.status` とボタンが無い）を記載 |
| 5 | 提案 | 数値の書き間違い2つ（1.54、33 < 32） | **反映** | §4.5 の 320×568 の行を 1.47 に修正し、表の下に基準（拡大率そのもの＝境目÷12）を明記。§4.4 の文を「110×0.3 = 33 で、円の最大の直径 32 をぎりぎり上回る。これより小さくすると重なる」に修正。拡大率の表記も 0.95 → 0.953 にそろえた |
| 6 | 提案 | `graphScale` のテストの期待値の桁 | **反映** | `graph-style.md` §9 に期待値の表（3桁、式つき）を置き、`toBeCloseTo(期待値, 3)` で比べると確定。横向き（318×318）・拡大 400%（230×318）・0×0 の行も追加。すべて差 0.0005 未満で成り立つことを確認（0.34342…・0.37368…・0.95333…） |
| 7 | 提案 | `GRAPH_TOKENS` との照合の例外が足りない | **反映**（対象のプロパティを列挙する案） | `graph-style.md` §8 に照合の対象（`-color` で終わる色、`border-width`・`outline-width`・`font-size`・`min-zoomed-font-size`・`text-margin-y`・`text-background-padding`・`text-max-width`、`font-family`）と対象外（`outline-offset`、`-opacity`、`z-index`、種類を表す値、`data(…)`）を列挙 |
| 8 | 提案 | キーボードだけだと詳細まで遠く、中心を変えるたびに一覧が閉じる | **反映**（(a)(b) とも） | (a) 一覧で選択中の人の行の右に「詳細へ移動」（`#detail-title` へのページ内リンク）を PC・スマホとも置く。選んだ行から Tab 1回。(b) `<details>` の開閉をアプリの状態で持ち、読み込み中・エラーでも `<details>` を置き続けて中身だけ替える（`graph.md` §2.6・§3・§7）。矢印キーで動く形は Sprint 2 で検討と記載 |
| 9 | 提案 | 凡例の「から」の二重 | **反映** | 「輪: 中心の人に近い順に 1次・2次・3次（1次＝直接のつながり）」に変更（`graph.md` §1.1 の図・§2.5）。PC 1280px で2行に収まることを見積もりで確認（1行目 約 660px、2行目 約 660px、幅 869px） |
| 10 | 提案 | `selectionLine` の引数と `--graph-fit-padding` の名前 | **反映** | `selectionLine(state, selected, layout: 'pc' \| 'mobile')` とし、関数の中で `matchMedia` を読まないと明記（`graph.md` §7）。`--graph-fit-padding` は名前を変えず、`tokens.css` と `graph-style.md` §4.4 に「`cy.fit()` は使わない。`graphScale` の P」と補足 |
| 11 | 提案 | 図の名前は文字の大きさの設定に従わない | **反映** | `graph-style.md` §6 と `graph.md` §2.3.1 に1行ずつ記載（拡大か一覧で読む。Sprint 1 では対応しない） |

## 2. 変更したファイル
- `docs/design/ui/errors.md`（§2.2 新設、状態の行）
- `docs/design/ui/login.md`（§4・§6、状態の行）
- `docs/design/ui/detail-pane.md`（§5・§6、状態の行）
- `docs/design/ui/graph.md`（§1.1・§1.2 の図、§2.3、§2.3.1、§2.5、§2.6、§3、§4、§5、§6、§7、状態の行）
- `docs/design/ui/graph-style.md`（§1、§2、§3、§4.4、§4.5、§6、§8、§9、状態の行）
- `docs/design/ui/app-shell.md`（§4 の表に参照の行）
- `docs/design/ui/README.md`（視覚符号化の「自分」の行、状態の行）
- `packages/web/src/styles/tokens.css`（`--graph-height-landscape`・`--graph-scroll-gutter` を追加。`--graph-min-height`・`--graph-fit-padding`・`--graph-label-max-width` のコメント、冒頭の状態）

## 3. 受入条件の文案（オーケストレーターが `docs/sprints/sprint-1.md` に反映）

### T1-5-01（末尾の1文を置き換え）
旧: 「スタイルを作る関数の出力の色・大きさの値がすべて `GRAPH_TOKENS` の値のどれかである（`node[hop >= 2]` の `min-zoomed-font-size` だけは `subLabelMinZoomed(scale)` の値）」

新: 「スタイルを作る関数の出力のうち、`docs/design/ui/graph-style.md` §8 に列挙したプロパティ（名前が `-color` で終わる色、`border-width`・`outline-width`・`font-size`・`min-zoomed-font-size`・`text-margin-y`・`text-background-padding`・`text-max-width`・`font-family`）の値がすべて `GRAPH_TOKENS` の値のどれかである（`node[hop >= 2]` の `min-zoomed-font-size` だけは `subLabelMinZoomed(scale)` の値）。`outline-offset`・`-opacity` で終わるもの・`z-index`・種類を表す値・`data(…)` は照合しない」

### T1-5-03（末尾の1文を置き換え）
旧: 「要素を作る関数で、自分のノードの `label` が「名前（あなた）」、それ以外のノードの `label` が名前と同じ」

新: 「要素を作る関数で、自分のノードの `label` が「あなた（名前）」（例「あなた（山田 太郎）」）、それ以外のノードの `label` が名前と同じ」

### T1-5-04（(3) の末尾に追記）
追記: 「押した直後にフォーカスがその場所の見出し（グラフは中心の見出し、詳細は「詳細」の見出し）に移り、再びエラーになった後もボタンに Tab で届く（`docs/design/ui/errors.md` §2.2）。ログイン画面の一覧の「もう一度読み込む」とログインの 404 の「一覧を読み込み直す」も同じく、押した直後にログイン画面の見出しへ移る」

### T1-5-06（「いちばん細い線が見える。」の後に追記）
追記: 「自分のノードの名前は先頭の「あなた」が読める（後ろが「…」で省かれてもよい）。」

### S1-2-40（「スマホ幅（390px）で横スクロールが出ず、グラフの下に詳細が並ぶ。」の後に追記）
追記: 「390×844 の縦向き（指）、844×390 の横向き（指。キャンバスの左右の空きに置く）、PC 1280×800 を画面の拡大 400% にした時（ホイール。キャンバスの左右の空き）のそれぞれで、ページの最後（詳細の下端）まで進められ、横スクロールが出ない（`docs/design/ui/graph.md` §5）。」

## 4. 画面ごとの要点と developer への実装メモ

### 再試行の後のフォーカス（ログイン・グラフ・詳細）
- 見出し（`tabindex="-1"`）は読み込み中・エラーの間も同じ要素のまま置く。条件で作り直すと、`focus()` した要素が消えて元の問題に戻る
- 押した処理の中で、状態を「読み込み中」にする前後どちらでもよいので、見出しへ `focus()` する（React では状態の更新の後の `useEffect` か、ボタンの処理の中で `ref.current?.focus()`）。再びエラーになった時の処理では `focus()` を呼ばない

### グラフの横向き
- CSS（スマホを先に書き、横向きを上書き、PC を `min-width: 1024px` で上書き）
  - 縦向き: `.graph-stage { height: var(--graph-height-mobile); min-height: var(--graph-min-height); margin-inline: calc(-1 * var(--space-4)); }`
  - 横向き: `@media (max-width: 1023px) and (orientation: landscape) { .graph-stage { height: var(--graph-height-landscape); width: min(var(--graph-height-landscape), calc(100% - 2 * var(--graph-scroll-gutter))); margin-inline: auto; border: 1px solid var(--color-border); border-radius: var(--radius-md); } }`
- `ResizeObserver` は `.graph-canvas`（台いっぱい）を見る。縮尺は内側の大きさから `graphScale` で求める（§4.4 のまま。新しい関数は不要）
- 画面の生の px は書かない（`1024px` の @media だけ例外。`1px` の枠は既存の画面と同じ書き方に合わせる）

### 検算（スクラッチパッドを使わず、式で確認）
| 表示領域 | 台の大きさ | 内側 | half | 輪の縮尺 | 拡大率 | 名前 | 最小の線 | 2次・3次が出る拡大率 |
|---|---|---|---|---|---|---|---|---|
| 844×390（ペインの内側 812） | min(320, 812−56)=320 × 320 | 318×318 | 143 | 0.3 | 0.953 | 11.4px | 0.95px | 1.467 |
| 740×360（同 708） | 320×320 | 318×318 | 143 | 0.3 | 0.953 | 11.4px | 0.95px | 1.467 |
| 1280×800 の 400%（320×200。同 288） | min(320, 288−56)=232 × 320 | 230×318 | 99 | 0.3 | 0.66 | 7.9px（実際の見た目 約 32px） | 0.66px（同 約 2.6px） | 1.467 |
- 左右の空き: 844 で片側 16＋246＝262px、320×200 相当で片側 16＋28＝44px（`--tap-min` と同じ）
- 1000×700 のような横向きのタブレットでは、高さ 60vh＝420px、幅 420px（輪の縮尺 0.413、拡大率 1）。表には入れない

### 一覧
- `<li>` を `display: flex`。行のボタン `flex: 1`、「詳細へ移動」は選択中の行にだけ出す。リンクの文字色 `--color-link` は白の面の上（6.7:1）。`<li>` に選択中の背景を付けない（背景はボタンに付ける）
- `<details open={peopleOpen} onToggle={…}>` で開閉を状態から付ける。`<details>` 自体は network の状態に関係なく描画する

## 5. 未決事項
1. Cytoscape.js の上での指の上下の動きを、ページのスクロールに回す設定（例 2本指でだけ図を動かす）は、Sprint 1 では行わない。サイクル2の動作確認で、横向きの左右の空きが実際に使いやすいかを見て、必要なら Sprint 2 で検討する
2. 横向きの検算は、ブラウザのバー・ヘッダーの高さの実測をしていない（キャンバスの大きさは高さに依存しない式なので結論は変わらない見込み）。サイクル2で実機またはブラウザの端末表示で確かめる
3. 一覧の行を矢印キーで移る形（1つの Tab の止まり場所）は Sprint 2 で検討
4. 図の名前を文字の大きさの設定に合わせる対応はしない（拡大か一覧で読む）。利用者の声があれば Sprint 2 以降で検討
