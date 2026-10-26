# Sprint 1 サイクル1 不具合1（名前の出し分け）の仕様の見直し（ui-designer）

- 日付: 2026-10-26
- 元: `docs/sprints/reports/sprint-1-C1-check-fix.md` の不具合1（developer の調査）
- 結論: 名前の出し分けを Cytoscape.js の `min-zoomed-font-size` から、**アプリが拡大率から判定してクラス `label-hidden` を付け外しする方式**に改めた（developer の案A を採用）。境目の値（0.44・0.5）と最初の表示で出る名前の意図は変えていない。画素比 1・2・3 で同じ結果になることを数値で示した
- 不具合2（PC で2次の名前が隠れる）・スマホの1次の重なり（案C）は扱っていない

## 1. 変更したファイル
- `docs/design/ui/graph-style.md`
  - 状態の行、§1（ノード名の行）、§4.4（`subLabelMinZoomed` を廃止し §6.1 を参照。大きさが変わった時に付け直すクラス）、§4.5（表は画素比によらない旨・実測の補足・選択中の扱い）、§5（選択中の名前の残し方）、§6（`min-zoomed-font-size` を指定しない・`label-hidden` の行・使わない理由）、**§6.1 を新設**（関数・呼ぶ時・選択中の扱い・画素比 1／2／3 の数値の表）、§7（4 を廃止、10 に `node.label-hidden`、11 に `node.is-selected` で `label: data(label)`）、§8（`labelMainMinZoom`、照合の対象から `min-zoomed-font-size` を削除、どの規則にも無いことを確かめる、`buildGraphStyle(tokens)`）、§9（テストの期待値表、描画なしでの確かめ方、画素比 2・3 の手動確認）
- `docs/design/ui/graph.md`
  - 状態の行、§2.3.1（仕組みの説明、表は画素比によらない、選択中の人は最小の拡大率でも残る）、§4 の表（「全体を表示」・ホイール/ピンチで付け直す）
- `packages/web/src/styles/tokens.css`
  - `--graph-label-min-zoomed: 6px` を **`--graph-label-main-min-zoom: 0.5`**（単位なし。拡大率）に置き換え。`--graph-label-sub-scale` のコメントを更新。冒頭の状態の行に追記

## 2. 新しい仕組み（graph-style.md §6.1 の要点）
```ts
labelVisibility(ringScale, zoom): { main: boolean; sub: boolean }
//   main = zoom >= 0.5（--graph-label-main-min-zoom）
//   sub  = ringScale * zoom >= 0.44（--graph-label-sub-scale）   境目ちょうどは「出す」。画素比は使わない
subLabelMinZoom(scale) = 0.44 / scale.ring        // 2次・3次が出る最小の拡大率
isLabelHidden(hop, vis)                            // hop >= 2 → !sub、それ以外 → !main
applyLabelVisibility(cy, ringScale)                // cy.zoom() から vis を求め、人のノードに label-hidden を付け外し
```
- スタイル: `node.label-hidden { label: '' }` を §7 の 10 番、`node.is-selected` に `label: data(label)` を足して 11 番（後に置くので選択中の人は常に名前が出る）。`min-zoomed-font-size` はどの規則にも書かない（既定の 0）
- 呼ぶ時: 要素を作って最初の表示にした直後（初回・中心の切り替え・再読み込み・大きさの変化）、「全体を表示」の後、`cy.on('zoom')`。ピンチ中は前回の `main`・`sub` と同じなら何もしない（作り直した直後は必ず付ける）
- `cy.zoom()` は CSS の px 基準で画素比を含まないので、境目は画素比によらない

## 3. 画素比 1・2・3 での確かめ（数値）
最初の表示（「全体を表示」の後も同じ）。新は画素比 1／2／3 で同じ結果。旧（`min-zoomed-font-size`）は「12 × 2^ceil(log2(拡大率 × 画素比)) ≥ 12 × 0.44 ÷ 輪の縮尺」で計算。

| 表示領域（キャンバス） | 最初の拡大率 | 輪の縮尺×拡大率 | 中心・1次 | 2次・3次 新（1／2／3） | 2次・3次 旧（1／2／3） | 2次・3次が出る拡大率 |
|---|---|---|---|---|---|---|
| PC 1280×800（869×465） | 1 | 0.475 | 出る | 出る／出る／出る | 出る／出る／出る | 0.926 以上 |
| PC 1280×700（869×365） | 1 | 0.343 | 出る | 出ない×3 | 出ない／出る／出る | 1.281 以上 |
| スマホ 390×844（390×388） | 1 | 0.374 | 出る | **出ない×3** | 出ない／**出る**／**出る** | 1.178 以上 |
| スマホ 320×568（320×318） | 0.953 | 0.286 | 出る | 出ない×3 | 出ない／出る／出る | 1.467 以上 |
| 横向き 844×390（318×318） | 0.953 | 0.286 | 出る | 出ない×3 | 出ない／出る／出る | 1.467 以上 |
| PC 拡大 400%（230×318） | 0.66 | 0.198 | 出る | 出ない×3 | 出ない／出る／出る | 1.467 以上 |

スマホ 390×388 で拡大率を変えた時（新。画素比 1・2・3 とも同じ）

| 拡大率 | 0.3 | 0.49 | 0.5 | 1（最初） | 1.17 | 1.18 | 1.19 | 3 |
|---|---|---|---|---|---|---|---|---|
| 輪の縮尺×拡大率 | 0.112 | 0.183 | 0.187 | 0.374 | 0.437 | 0.441 | 0.445 | 1.121 |
| 中心・1次 | 出ない | 出ない | 出る | 出る | 出る | 出る | 出る | 出る |
| 2次・3次 | 出ない | 出ない | 出ない | 出ない | 出ない | 出る | 出る | 出る |
| 選択中の人 | 出る | 出る | 出る | 出る | 出る | 出る | 出る | 出る |

- 意図「スマホは最初に中心と1次が読める、ピンチで少し拡大すると2次・3次も出る、縮小すると2次・3次が先に、さらに縮小すると中心・1次も消える」を画素比によらず満たす
- 旧では画素比 3 の 390×388 で拡大率約 0.34 を超えると2次・3次が出て、中心・1次は一度も隠れなかった。新では「拡大率 0.5 未満で中心・1次が隠れる」も実際に起きる
- 実測の補足: PC の実際のキャンバス 870×458（輪の縮尺 0.466）では出る拡大率 0.945 以上、Windows の画面ありで縦のスクロールバーが出た 375×389（輪の縮尺 0.357）では 1.234 以上。どちらも最初の表示で出る名前は表と同じ

## 4. 仕様として変えた点（意図の変更は1つ）
- **選択中の人の名前**: 旧仕様は「中心・1次と同じく拡大率 0.5 未満で隠れる」だったが、**最小の拡大率 0.3 でも残す**に変えた。理由: 新しい仕組みでは `is-selected` の規則で名前を戻すだけで済み、選択が変わっても出し分けを計算し直さなくてよい。名前は1人分だけなので重ならず、縮小した時に選んだ人の場所を見失わない。旧仕様どおりにしたい場合は、`isLabelHidden` に選択中を渡して判定する形に戻せる（未決事項 1）
- そのほかの境目（0.44・0.5）と §4.5・§2.3.1 の表の値は変えていない

## 5. developer への実装メモ
- 新しいモジュール例 `packages/web/src/graph/labels.ts` に `labelVisibility`・`subLabelMinZoom`・`isLabelHidden`・`applyLabelVisibility` を置く。`scale.ts` の `subLabelMinZoomed` は削除
- `style.ts`: `node` の `min-zoomed-font-size` と `node[hop >= 2]` の規則を削除。`node.ring-guide` の後・`node.is-selected` の前に `node.label-hidden { label: '' }`。`node.is-selected` の `min-zoomed-font-size` を `label: 'data(label)'` に置き換え。縮尺の引数は不要になる（`buildGraphStyle(tokens)`）
- **`tokens.css` の変数名を変えたので、`tokens.ts` の `labelMinZoomed: 6` / `'--graph-label-min-zoomed'` を `labelMainMinZoom: 0.5` / `'--graph-label-main-min-zoom'` に直すまで、トークンの照合テストは失敗する**。同じ変更の中で直すこと
- 輪の目安のノード（`ring-guide`）には `label-hidden` を付けない（data に `hop` が無いもので見分ける）
- `applyLabelVisibility` に渡す `ringScale` は、今の要素を作った時の `scale.ring`（大きさが変わったら新しい値）
- 差し替えるテスト: `style.test.ts` の T1-5-01（`min-zoomed-font-size` の照合と例外）、T1-5-03（`min-zoomed-font-size` が `labelMinZoomed`）、「2次・3次の名前の境目 node[hop >= 2]」のテスト。`scale.test.ts` の `subLabelMinZoomed` の2件。追加するテストの期待値は `graph-style.md` §9 の表
- 手動の確認は画素比 1 と 2 以上（Playwright の `deviceScaleFactor: 2`・`3`）の両方で行う

## 6. 受入条件の書き直しの文案（sprint-1.md。オーケストレーターが更新）

### T1-5-01（自動）
旧（末尾の部分）: 「…の値がすべて `GRAPH_TOKENS` の値のどれかである（`node[hop >= 2]` の `min-zoomed-font-size` だけは `subLabelMinZoomed(scale)` の値）。…」

新: 「スタイルを作る関数の出力のうち、`docs/design/ui/graph-style.md` §8 に列挙したプロパティ（名前が `-color` で終わる色、`border-width`・`outline-width`・`font-size`・`text-margin-y`・`text-background-padding`・`text-max-width`・`font-family`）の値がすべて `GRAPH_TOKENS` の値のどれかである。出力のどの規則にも `min-zoomed-font-size` が無い。`outline-offset`・`-opacity` で終わるもの・`z-index`・種類を表す値・`data(…)`・空の `label` は照合しない」（前半の照合の部分は変えない）

### T1-5-03（自動）
旧: 「…`font-size` が `--graph-label-size`、`min-zoomed-font-size` が `--graph-label-min-zoomed`。…」

新: 「…`font-size` が `--graph-label-size` で、`min-zoomed-font-size` を持たない。セレクタ `node.label-hidden` があり `label` が空、`node.is-selected` はその後にあり `label` が `data(label)`。…」（自分のノードの `label` の部分は変えない）

### T1-5-07（自動。新設の案）
「名前の出し分けの関数 → (1) `labelVisibility(ringScale, zoom)` が `docs/design/ui/graph-style.md` §9 の表の値を返す（390×388 の縮尺で拡大率 0.49／0.51 で中心・1次が 出ない／出る、1.17／1.19 で2次・3次が 出ない／出る。869×465 の縮尺で 0.92／0.94 で2次・3次が 出ない／出る。320×318 の縮尺で 1.46／1.48）。`subLabelMinZoom` が 390×388 で 1.178、869×465 で 0.926、320×318 で 1.467（小数3桁）。(2) 描画なしの Cytoscape.js に 390×388 の縮尺の要素を入れ、`cy.zoom(1)` で `applyLabelVisibility` を呼ぶと hop 2・3 のノードだけが `label-hidden` を持ち、輪の目安は持たない。`cy.zoom(1.19)` でどのノードも持たず、`cy.zoom(0.49)` ですべての人のノードが持つ。`is-selected` のノードは `label-hidden` を持っていても `style('label')` が名前になる。(3) グラフ画面のテスト（差し替えた Cytoscape.js）で、拡大率を変えて `zoom` イベントを起こすとクラスが付け外しされ、「全体を表示」で最初の表示の状態に戻る」

### T1-5-06（手動）
旧: 「…縮小すると2次・3次の名前が先に消え、さらに縮小すると中心・1次の名前も消える（選んでいる人の名前は中心・1次と同じく残る）。…」

新: 「…縮小すると2次・3次の名前が先に消え、さらに縮小すると中心・1次の名前も消える（選んでいる人の名前は最小まで縮小しても残る）。**390×844 の最初の表示は、端末の画素比 1 と 2 以上（Playwright の `deviceScaleFactor: 2`。できれば 3 も）の両方で、中心と1次の名前だけが出て2次・3次の名前が出ない**ことを確かめる。…」

### S1-2-40（手動）
旧: 「…PC（表示領域 1280×800）の最初の表示で全員の名前が読め、スマホ幅（390×844）の最初の表示で中心と1次の名前が読める（`docs/design/ui/graph.md` §2.3.1）。…」

新: 「…PC（表示領域 1280×800）の最初の表示で全員の名前が読め、スマホ幅（390×844）の最初の表示で中心と1次の名前が読め、2次・3次の名前は出ない。スマホ幅は画素比 1 と 2 以上の両方で確かめる（`docs/design/ui/graph.md` §2.3.1）。…」
- 注: PC の「全員の名前が読める」は不具合2（名前どうしの重なり）で満たせていない。不具合2の方針が決まった時に、この部分を合わせて直す

## 7. 未決事項
1. 選択中の人の名前を最小の拡大率でも残す変更（§4）でよいか。旧仕様どおり（0.5 未満で隠す）に戻す場合は `isLabelHidden(hop, vis, selected)` にして、`is-selected` の `label` の指定を外す
2. 不具合2（PC の2次）の方針（楕円にする等）が決まると、§4.5・§6.1 の PC の行の数値（輪の縮尺・出る拡大率）が変わる。今回の仕組み（`labelVisibility`）は、横・縦の縮尺に分けた場合も「判定に使う縮尺」を1つ決めれば使える。楕円にするなら、2次・3次の判定には縦の縮尺（狭い方）を使うのが安全
3. スマホの1次の重なり（調査の案C）は今回扱っていない
4. 受入条件の文案（§6）の採否と T1-5-07 の番号はオーケストレーターに任せる
