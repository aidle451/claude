# Sprint 1 サイクル1 動作確認の不具合2件の修正（developer）

- 日付: 2026-10-26
- 対象: 不具合1（名前の出し分けをアプリ側で判定する）・不具合2（輪を横長の楕円にし、スマホの1周目を広げる、上の人を手前に描く）
- 元にした仕様: `docs/sprints/sprint-1.md`（S1-2-22・S1-2-40・T1-5-01・03・06・07・08）、`docs/design/ui/graph-style.md` §4・§6.1・§7・§8・§9、`docs/design/ui/graph.md` §2.3.1、`packages/web/src/styles/tokens.css`、報告 `sprint-1-C1-check-tests.md`
- 結論: web のテスト 237 件中 **236 件成功・1 件失敗**。失敗の1件は **テスト側の不備**（§3。実装は仕様どおりで、同じ検査を位置を先に読む形で流すと成功することを確かめた）。型チェック・Lint は成功。api のテスト 259 件すべて成功。コミットしていない

## 1. 変更したファイル

| ファイル | 内容 |
|---|---|
| `packages/web/src/graph/labels.ts`（新規） | `labelVisibility(ringScale, zoom)`・`subLabelMinZoom(scale)`・`isLabelHidden(hop, vis)`・`applyLabelVisibility(cy, ringScale)`（§6.1）。`applyLabelVisibility` は `cy.nodes('[hop]')`（輪の目安を除く）に `label-hidden` を `toggleClass` で付け外しし、使った出し分けを返す（画面で前回の値を覚えるため。仕様は戻り値 void だが、返しても呼び方は変わらない） |
| `packages/web/src/graph/tokens.ts` | `ring1` 214・`ring2` 297・`outerMargin` 28・`scaleMin` 0.39、`labelMinZoomed` を `labelMainMinZoom`（0.5、`--graph-label-main-min-zoom`）に置き換え |
| `packages/web/src/graph/scale.ts` | `GraphScale` を `{ ringX, ringY, node, zoom }` に（`ring` を廃止）。§4.4 の式（横の下限を縦の縮尺にして縦長の楕円にしない、拡大率は縦で決める）。`subLabelMinZoomed` を削除 |
| `packages/web/src/graph/layout.ts` | `ringPositions(nodes, ringX = 1, ringY = ringX)` で楕円の上に角度等間隔で置く。`ringGuideElements` の data を `{ id, w, h }` に（§4.3 のとおり `size` は持たせない。描画なしの Cytoscape.js で警告が出ないことを確かめた） |
| `packages/web/src/graph/elements.ts` | 位置を `ringPositions(nodes, scale.ringX, scale.ringY)` で作る。data に `z = PERSON_Z_BASE(1000) − Math.round(y)` を追加 |
| `packages/web/src/graph/style.ts` | `buildGraphStyle(tokens)` の1引数に。`min-zoomed-font-size`（2か所）と `node[hop >= 2]`・`node[hop <= 1]` の規則を削除。`node[z]`（`z-index: data(z)`）、`node.ring-guide` に `width: data(w)`・`height: data(h)`、`node.label-hidden`（`label: ''`）を追加。`node.is-selected` に `label: data(label)`、`z-index` を 2000 に。クラス名を `LABEL_HIDDEN_CLASS` として書き出す |
| `packages/web/src/screens/GraphCanvas.tsx` | 名前の出し分けを画面に組み込み: `draw` で縦の縮尺を覚えてから `viewport` し、直後に必ず付け直す（`refreshLabels(true)`）。`cy.on('zoom')` と「全体を表示」では前回の `main`・`sub` と同じなら何もしない。スタイルは縮尺によらなくなったので、Cytoscape.js を作る時に1回だけ渡す（`draw` での `cy.style` の作り直しをやめた） |

## 2. 実行したテスト・Lint と結果

すべて `docker compose exec -T ...`（db・api healthy、web 起動中）。

| コマンド | 結果 |
|---|---|
| web `npm test` | ファイル 16（失敗 1）、テスト 237 件中 **成功 236・失敗 1**（`style.test.ts` の「シードと同じ人数を 870×458 の縮尺で入れると、どの2人でも y が小さい方の z-index が大きい」。§3） |
| web `npm run typecheck` | 成功（誤り 0） |
| web `npm run lint` | 成功（警告 0） |
| api `npm test` | ファイル 19・テスト 259 件すべて成功 |

- 修正前（tester の報告）: 成功 157・失敗 59 ＋ `labels.test.ts` の読み込みの失敗 21 件 → 修正後は上記のとおり
- テスト中に Cytoscape.js の警告（データの無い `data(size)` など）は出ていない

## 3. テストへの疑義（変えていない。tester に修正を依頼したい）

**`packages/web/src/graph/style.test.ts` の「描画なしの Cytoscape.js での重なり順」の1件目は、実装によらず失敗する。**

- 原因: 描画なしの Cytoscape.js（3.34.4）は、`cytoscape({ headless: true, elements })` で作る時に既定のレイアウト `null`（全ノードを (0, 0) に置く）を走らせる。さらに要素の `position` を**複製せずに参照のまま持つ**ため、渡した `el.nodes[i].position` の中身が (0, 0) に書き換わる
- 根拠:
  - `node_modules/cytoscape/dist/cytoscape.cjs.js` の要素の生成で `position: params.position || { x: 0, y: 0 }`（参照のまま）、作る時の処理で `options.layout = extend({ name: head ? 'grid' : 'null' }, options.layout)` の後に `cy.layout(layoutOpts).run()`
  - 作業用のテストで、Cytoscape.js を作った後に `el.nodes` の `position.y` を出すと全員 0、`data.z` と `style('z-index')` は 1104・1065・977 など正しい値だった
  - テストは Cytoscape.js を作った**後**に `n.position.y` を読むので、全員の y が 0 になり、「y が同じなのに z-index が違う」と判定される（失敗の内容も中心と全員の組）
  - 同じ検査を「Cytoscape.js を作る前に y を控える」形にして流すと、問題 0 件で成功した（z の範囲 818〜1185）
- 直し方の案（tester 向け）: `cytoscape(...)` を作る前に `el.nodes` の y（`Math.round(position.y)`）を控えておく、または作る時に `layout: { name: 'preset' }` を渡す
- 2件目（選択中が一番手前）も同じく作った後に `position.y` で並べ替えているが、選ぶ人が変わるだけで結果は成功する（2000 はどの人の z より大きい）。意図どおり「いちばん下の人」を選ぶなら同じ直し方がよい
- 実装側で避ける方法は無い（Cytoscape.js が渡したオブジェクトを書き換えるため）。画面（`GraphCanvas`）は要素を空で作ってから `cy.add` し、`preset` レイアウトで置くので、この書き換えは起きない

## 4. 判断したこと

- `buildGraphStyle` の縮尺の引数は外した（§8「外してよい」）
- `ringGuideElements` の data に `size` は入れない（§4.3。描画なしの Cytoscape.js でも警告が出ないことを確かめたため、`sprint-1-C1-ui-ellipse.md` §6 の「警告が出るなら入れてよい」には当たらない）
- 「全体を表示」は `viewport` が `zoom` イベントを起こすので、イベント側でも付け直されるが、拡大率が変わらない時のために明示的にも呼ぶ（前回と同じなら何もしない）
- `applyLabelVisibility` は使った出し分けを返す（画面の「前回と同じなら何もしない」に使う）。仕様の戻り値は void で、テストは戻り値を見ていない

## 5. 残課題

- §3 のテストの修正（tester）
- 実機での確認（S1-2-40・T1-5-06。PC 1280×800 の名前の重なり 0・円に隠れる人 0、390×844 の中心と1次の重なり 0、画素比 1 と 2・3 での最初の表示）は動作確認の工程で行う。Docker の web は開発サーバーのため、変更は再起動なしで反映される想定だが、念のため `docker compose up -d --build --wait` してから確かめること
