# Sprint 1 サイクル1 動作確認の不具合2件の回帰テスト（tester・モードA）

- 日付: 2026-10-26
- 対象: 動作確認 `sprint-1-C1-check.md` の 不具合1（スマホで最初から2次・3次の名前が出て重なる）・不具合2（PC で2次の名前が重なり円に隠れる／スマホで中心と1次が重なる）
- 元にした仕様: `docs/sprints/sprint-1.md`（S1-2-22・S1-2-40・T1-5-01・03・06 の書き直し、T1-5-07・08 の新設）、`docs/design/ui/graph-style.md` §4・§6.1・§7・§8・§9、`docs/design/ui/graph.md` §2.3.1、`packages/web/src/styles/tokens.css`、報告 `sprint-1-C1-check-fix.md` §5・`sprint-1-C1-ui-label-fix.md`・`sprint-1-C1-ui-ellipse.md` §7
- 結論: 新しいテストと書き直したテストは、実装前のため期待どおり失敗する。変えていないテストのうち失敗するのは「スタイルを作る関数を1引数で呼ぶようにした」ことによるもの（§4 の注意）だけで、それ以外は成功のまま。Lint は成功。実装コードは変えていない。コミットしていない

## 1. 変更したファイル（すべてテスト）

| ファイル | 種類 | 内容 |
|---|---|---|
| `packages/web/src/graph/labels.test.ts` | 新規 | T1-5-07 (1)(2)。`labelVisibility`・`subLabelMinZoom`・`isLabelHidden`・`applyLabelVisibility`（描画なしの Cytoscape.js） |
| `packages/web/src/graph/label-overlap.test.ts` | 新規 | 不具合2の回帰。位置の計算だけで、名前の箱どうしの重なり・名前に手前の円がかかる組を数える（T1-5-08・S1-2-40 の自動で確かめられる部分） |
| `packages/web/src/graph/scale.test.ts` | 書き直し | T1-5-08 (1)。§9 の10行の表（横・縦・円・拡大率）、横 ≥ 縦、縦長で円、`ring` が無い、縮尺の下限の意味。旧 `subLabelMinZoomed` の2件は削除（labels.test.ts の `subLabelMinZoom` に置き換え） |
| `packages/web/src/graph/layout.test.ts` | 書き直し | S1-2-22・T1-5-08 (2)(3)。半径 214／297／380、楕円の式（1e-9）、真上・真右、縦を省くと円、詰めない、輪の目安の `w`・`h` と描画なしの Cytoscape.js の `style('width')`・`style('height')` |
| `packages/web/src/graph/elements.test.ts` | 一部変更・追加 | 位置を `ringPositions(nodes, scale.ringX, scale.ringY)` に、`z = 1000 − Math.round(y)` の整数・中心 1000（T1-5-08 (2)(4)） |
| `packages/web/src/graph/style.test.ts` | 書き直し | T1-5-01（照合の対象から `min-zoomed-font-size` を外し、どの規則にも無いこと）・T1-5-03（`node.label-hidden` と `node.is-selected` の並びと `label`）・T1-5-08 (3)(4)（`data(w)`・`data(h)`、`node[z]`、`node[hop <= 1]` が無い、選択中 2000、描画なしの Cytoscape.js で上の人ほど手前）。`buildGraphStyle(GRAPH_TOKENS)` の1引数で呼ぶ |
| `packages/web/src/graph/tokens.test.ts` | 追加 | `labelMainMinZoom`（0.5、`--graph-label-main-min-zoom`）があり旧 `labelMinZoomed` が無い。輪の半径・外側の余白・縮尺の下限の値 |
| `packages/web/src/App.graph.test.tsx` | 追加 | T1-5-07 (3)。画面で `zoom` イベントでクラスが付け外しされる、「全体を表示」で戻る、中心を変えて作り直した直後に付く、選択でクラスが変わらない |

## 2. 実行したコマンドと結果

すべて `docker compose exec -T web ...`（db・api は healthy、web は起動中）。

| コマンド | 結果 |
|---|---|
| 変更前 `npm test` | ファイル 14（失敗 1）、テスト 176 件中 **成功 174・失敗 2**（`tokens.test.ts` の照合2件。ui-designer が tokens.css の変数名・値を変え、tokens.ts がまだ旧いため。前から失敗していたもの） |
| 変更後 `npx vitest run` | ファイル 16（失敗 8、うち `labels.test.ts` は読み込みで失敗）、数えられたテスト 216 件中 **成功 157・失敗 59**。ほかに `labels.test.ts` の 21 件が `./labels` が無いため読み込みで失敗 |
| `npm run lint` | 成功（警告 0） |
| `npm run typecheck` | 53 件の型の誤り。どれも実装前のもの（`./labels` が無い、`GraphScale` に `ringX`・`ringY` が無い、`ringPositions` が3引数を取らない、`buildGraphStyle` が2引数を求める）。テストの書き方の誤りは無い（1件 `App.graph.test.tsx` の書き方を直して 0 にした） |

- api のテストは対象外（変更なし）のため実行していない

### 変更の前後の差分
- 新たに失敗（実装前のため。期待どおり）: 57 件 ＋ `labels.test.ts` の 21 件
- 前から失敗: 2 件（`tokens.test.ts` の照合。tokens.ts を直せば成功する）
- 回復: なし
- 成功のまま: 157 件（App 全体の画面テスト、選択、大きさと太さ、トークンの照合の仕組みのテストなど）

## 3. 失敗するテストと理由（実装前のため）

| ファイル | 失敗 | 理由（実装で直す所） |
|---|---|---|
| `labels.test.ts` | 21（読み込み） | `graph/labels.ts` が無い |
| `scale.test.ts` | 13 | `graphScale` が `ringX`・`ringY` を返さない、旧い `ring` がある、縮尺の値（下限 0.3・余白 36）が旧い。成功は「230×318 で横 = 縦」（両方 undefined のため。実装後も意味のあるテスト）・「縮尺の下限の意味」（式は旧い値でも満たす）・`viewportFor` の1件 |
| `layout.test.ts` | 8 | `RING_RADIUS` が 160／270、`ringPositions` が縦の縮尺を取らない、輪の目安が `size` で `w`・`h` を持たない |
| `elements.test.ts` | 4 | 位置が円、data に `z` が無い |
| `style.test.ts` | 12（全部） | 今の `buildGraphStyle(t, scale)` は1引数で呼ぶと `subLabelMinZoomed(undefined)` で `TypeError: Cannot read properties of undefined (reading 'ring')`。実装後は `min-zoomed-font-size`・`node[hop >= 2]`・`node[hop <= 1]` の削除、`node.label-hidden`・`node[z]`・`data(w)`/`data(h)`・2000 の追加で成功する見込み |
| `label-overlap.test.ts` | 14（全部） | 今の円の配置（半径 160／270／380、縮尺 0.466）で、870×458 の名前どうしの重なり 19 組（調査の実測 17 組とほぼ同じ）、手前の円が名前にかかる組 20。スマホ 390×388 の中心と1次の重なり 3 組（調査と同じ） |
| `tokens.test.ts` | 4 | tokens.ts が旧い（`labelMinZoomed`・160／270・36・0.3）。2件は前から失敗 |
| `App.graph.test.tsx` | 4 | 画面に名前の出し分けが無く、`label-hidden` がどのノードにも付かない |

- 新しい配置の式（graph-style.md §4.2・§4.4）で同じ計算を作業用に流し、`label-overlap.test.ts` の全ケースが 0 組になることを確かめた（870×458・869×465 で幅 56・62 とも 0 組、390×388・375×373・320×318 の中心と1次も 0 組。手前の円がかかる組は円の直径 18.7・32 とも 0）。実装が仕様どおりなら成功する
- 描画なしの Cytoscape.js（3.34.4）で、`styleEnabled: true` を付けると `style('label')`・`style('z-index')`（`data(z)`）・`style('width')`（`data(w)`）が読め、`cy.zoom()` で `zoom` イベントが起きることを先に確かめた。**`styleEnabled` を付けないと `style()` が値を返さない**ので、style を読むテストはすべて `headless: true, styleEnabled: true` で作っている。画面のテストの差し替え（`test/cy-registry.ts`）は `styleEnabled` を付けていないため、画面のテストではクラスだけを確かめる

## 4. 注意（developer・オーケストレーター向け）

1. **`buildGraphStyle` は1引数で呼ぶ**（graph-style.md §8「`buildGraphStyle(tokens)` とし…縮尺の引数は外してよい（残す場合は使わない）」）。style.test.ts の変えていないテスト（T1-5-02 (1) の二重枠・並び、T1-5-01 の枠、S1-2-23 の `data(size)`）も、今は1引数で呼ぶと例外になるため失敗している。実装で引数を外すか省略可にすれば成功する。縮尺の引数を必須のまま残すと型チェックが通らない
2. 画面のテスト（jsdom）はキャンバスが 0×0 なので縮尺は 0.39・拡大率 1。2次・3次が出る拡大率は 1.128 で、テストは 1.14（出る）と 0.49・0.6 を使う
3. 「選択でクラスが変わらない」テスト（App.graph.test.tsx）は、§6.1「`isLabelHidden` は選択中かどうかを見ない（スタイルの並びで戻す）」に合わせたもの。選んだ2次の人にも `label-hidden` は付いたままで、名前は `node.is-selected` の規則で戻る（こちらは labels.test.ts で `style('label')` を確かめる）
4. `ringGuideElements` の data に `size` を残すかどうかは仕様に揺れがある（§4.3「旧 `size` は持たせない」と、報告 `sprint-1-C1-ui-ellipse.md` §6「警告が出るなら `size: w` を入れてよい」）。テストでは `size` の有無を確かめていない
5. 重なりのテスト（label-overlap.test.ts）は名前の幅を見積もり（56・62、中心 100）とし、円の大きさをそろえている（degree 4 と 12）。実際の文字の幅・円の大きさの混ざり方は手動の確認（S1-2-40・T1-5-06）で見る

## 5. 受入条件とテストの対応表

| 受入条件 | テスト | 状態 |
|---|---|---|
| S1-2-22（concentric の値・hop ごとに固定のリング・楕円の式 1e-9・詰めない） | layout.test.ts の ringLevel 2件・ringRadius 2件・ringPositions 7件・ringGuideElements 1件、scale.test.ts の表、elements.test.ts の位置 | 新規・書き直しは失敗（実装前） |
| S1-2-40（手動）の PC で名前が重ならない・円に隠れない、スマホで中心と1次が重ならない | label-overlap.test.ts 14件（自動で確かめられる部分。見た目は手動） | 失敗（実装前） |
| T1-5-01（トークン照合・`min-zoomed-font-size` が無い） | tokens.test.ts 8件、style.test.ts 照合・`min-zoomed-font-size` が無い・枠の値 | 失敗（実装前） |
| T1-5-03（名前・`label-hidden`・`is-selected` の `label`） | style.test.ts 2件、elements.test.ts の自分の名前、labels.test.ts の `style('label')` 2件 | 失敗（実装前）。自分の名前は成功のまま |
| T1-5-06（手動） | 自動のテストなし（動作確認で画素比 1 と 2 以上で確かめる）。画素比によらないことは labels.test.ts で `devicePixelRatio` を 1・1.0000000149・2・3 に変えて確かめる | — |
| T1-5-07 (1) | labels.test.ts の `labelVisibility` 表11件・境目ちょうど・横で判定しない・画素比、`subLabelMinZoom`、`isLabelHidden` | 失敗（読み込み） |
| T1-5-07 (2) | labels.test.ts の `applyLabelVisibility` 5件（拡大率 1／1.13／0.49、輪の目安に付かない、`style('label')`、選択中は名前、PC は誰にも付かない） | 失敗（読み込み） |
| T1-5-07 (3) | App.graph.test.tsx 4件（最初の表示、`zoom` イベントで付け外し・「全体を表示」で戻る、中心を変えた直後、選択で変わらない） | 失敗（実装前） |
| T1-5-08 (1) | scale.test.ts の表10件・横 ≥ 縦・縦長で円・`ring` が無い・下限の意味・小さいキャンバスの拡大率 | 失敗（実装前）。2件は今も成功 |
| T1-5-08 (2) | layout.test.ts の楕円の式（3組）・真上と真右・縦を省くと円・詰めない、elements.test.ts の位置2件 | 失敗（実装前） |
| T1-5-08 (3) | layout.test.ts の `w`・`h` と描画なしの `style('width')`・`style('height')`、style.test.ts の `data(w)`・`data(h)` | 失敗（実装前） |
| T1-5-08 (4) | elements.test.ts の `z` 2件、style.test.ts の `node[z]`・`node[hop <= 1]` が無い・2000、描画なしで上の人ほど手前（シードの人数）・選択中が一番手前、label-overlap.test.ts の手前の円 4件 | 失敗（実装前） |

- 未カバー: T1-5-06 と S1-2-40 の見た目（文字の実際の幅、画素比 2・3 の実機での見え方、スクリーンショット）は手動の動作確認で行う。動作確認の手順に「Playwright の `deviceScaleFactor: 2`（できれば 3）で 390×844 の最初の表示に2次・3次の名前が出ない」を入れること（調査 §5 のメモ）

## 6. 仕様・受入条件への疑義
- なし（数値は graph-style.md §9 の表と、作業用の計算が一致した）。上の §4 の 1・4 は実装で判断が要る点として挙げた
