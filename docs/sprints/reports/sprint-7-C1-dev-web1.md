# Sprint 7 サイクル1 開発（web の1つ目）: T7-1 図の部品の切り出し

## 1. 結論
- T7-1 の受入条件のテスト（`graph-canvas-shape.test.ts` 8件・`App.graph-view-lazy.test.tsx` 8件）がすべて通った。実装待ちで落ちていた4件（300 行以下・切り出した新しいファイル2つ以上・ネットワーク表示で作る時に `groupPositions` を呼ばない2件）が通るようになった
- web の全件: 2513件中 2484件成功・29件失敗。失敗はすべてほかの T7 の実装待ち（T7-6 が 23件、T7-5 が 6件。§4）。テスト設計の後の失敗 33件から T7-1 の4件が減った
- 型チェック・Lint（警告 0）・整形の確かめは成功
- 既存のテストの期待・手順は変えていない（テストファイルは触っていない）

## 2. 作り
### 2.1 ファイルの分け方（T7-1-02）
| ファイル | 行数 | 受け持ち |
|---|---|---|
| `packages/web/src/screens/GraphCanvas.tsx` | 283（前 526） | Props・書き出し（`GraphCanvas`・`GraphCanvasControl`・`MatchSets`・`NO_MATCH`。変えていない）、図を作る（`draw`）・大きさの変化（`resized`）・選択・候補の印・名前の間引き・動きを減らす設定をつなぐ |
| `packages/web/src/screens/graph-canvas/view-elements.ts`（新） | 96 | (a) の純関数の側: 表示ごとの要素の作り（`drawnElements`）、ネットワークの配置の覚え（応答ごとに1回。`network.md` §13.3 の 7）、`withLayout`、同心円の値の表（ネットワーク表示で作った図では初めて呼んだ時に作って覚える） |
| `packages/web/src/screens/graph-canvas/useViewLayout.ts`（新） | 91 | (a) の hook: 作った時の表示と同心円の値の作り方を覚える、`switchView` |
| `packages/web/src/screens/graph-canvas/useSheetReveal.ts`（新） | 145 | (b): `reveal`・`revealIfSheet`・ずらせなかった印・利用者が図を動かした印（`useSheetReveal`）と、シートに関わる3つの effect（`useSheetRevealEffects`） |
| `packages/web/src/screens/graph-canvas/useCyInstance.ts`（新） | 136 | Cytoscape.js の作成と破棄・押した点の知らせ・拡大の後の名前の当て直し・大きさの変化の見張り・「全体を表示」の口 |
| `packages/web/src/graph/group-elements.ts`（前からある） | 178（前 162） | `toGroupElements` を「置き場所を求める（`groupPositions`）」と「置き場所を渡して要素を作る（`groupElementsAt`。新しく書き出し）」に分けた。`toGroupElements` の入出力は変えていない |

- effect の走る順は変えていない: シートの3つの effect は図を作り直す effect の後に走る必要があるので、hook を「操作を返す `useSheetReveal`（先に呼ぶ）」と「effect の `useSheetRevealEffects`（部品の中の元の位置で呼ぶ）」の2つに分け、同じファイルに置いた。表示の切り替えの effect も `GraphCanvas.tsx` の元の位置に残した
- テストが差し替える `../graph/createCy` は前からあるファイルのまま（`useCyInstance.ts` から読む。T7-1-01）。`groupPositions` は今までどおり `group-elements.ts` から呼ぶ（`App.graph-view-lazy.test.tsx` の数え方の前提。`sprint-7-C1-test.md` の注意）
- 最新の値を写す ref（`latest`）は、1つの物を作って `useRef` と effect で使う形にし、同じ並びを2回書かないようにした（中身は同じ）

### 2.2 同心円のグループの値を、同心円に切り替えた時にだけ作る（T7-1-05・T7-1-06。`graph-style.md` §18.5 の (b)）
- 同心円の表示で作る時: 今までどおり人の要素の後に `toGroupElements`（中で `groupPositions`）を1回呼び、同心円の値の表を作って覚える。切り替えでは呼ばない
- ネットワーク表示で作る時: `groupElementsAt(network, scale, 空の表)` でグループの要素を作り（位置は (0, 0)・`labelRoom` false の仮の値）、ネットワークの位置・`z`・`labelRoom`（false）で上書きする。`groupPositions` は呼ばない。同心円の値は「図を作った時の応答・自分・縮尺・キャンバスの大きさ・人の要素」を閉じ込めた関数として覚え、同心円に初めて切り替えた時に1回だけ作って覚える（同じ図の間は作り直さない）
- 切り替えた時の大きさでは作らない（作った時の値を閉じ込めるので、作り直さなかった小さな大きさの変化の後でも図を作った時の値。T7-1-06）
- 要素の並び（輪の目安 → 人 → つながりの線 → グループ → グループの線）と data は今までどおり

## 3. 実行したテスト・確かめ（すべて Docker の web のコンテナ）
| 確かめ | 結果 |
|---|---|
| `npx vitest run src/App.graph-view-lazy.test.tsx src/screens/graph-canvas-shape.test.ts` | 16件すべて成功 |
| `npm test`（web 全件） | 109ファイル・2513件。成功 2484・失敗 29（4ファイル。§4）。時間 101.8 秒（同じ時に api の開発者が api を動かしていた可能性があり、時間の比べには使わない） |
| `npm run typecheck` | 成功 |
| `npm run lint` | 成功（警告 0。`eslint-disable` は足していない） |
| `npm run format:check` | 成功（`view-elements.ts` は prettier で整形した） |

- 図の画面のテスト（`App.graph*`・`App.mobile-*`・`App.pulse-s4`・`App.strict-mode`・`GraphCanvas.visible`）はすべて成功（T7-1-04・T7-1-07）
- E2E（PC 1280・スマホ 375）はこの工程では流していない（開発 DB のシードを入れ直すので、api を同時に直している開発者の作業と重ならないように）。動作確認の工程で流す必要がある

## 4. 残った失敗（すべてほかの T7 の実装待ち）
| ファイル | 失敗 | 待っている実装 |
|---|---|---|
| `src/graph/group-layout.test.ts` | 20 | T7-6（R2 を 192。デモの流れの後の形の 375 幅・段と名前の重なり） |
| `src/graph/tokens-s5.test.ts` | 2 | T7-6（`groupReachWide` 192） |
| `src/graph/tokens.test.ts` | 1 | T7-6（トークンの照合。`tokens.css` の 192 と `GRAPH_TOKENS` の写し） |
| `src/App.mobile-empty-summary.test.tsx` | 6 | T7-5（スマホの空の時のまとめの代わりの空の文） |

T7-4 のテストは今の作りで通る（守り）。T7-2 は測る工程で、単体テストは無い。

## 5. 変更したファイル
- `packages/web/src/screens/GraphCanvas.tsx`（切り出し）
- `packages/web/src/screens/graph-canvas/view-elements.ts`（新）
- `packages/web/src/screens/graph-canvas/useViewLayout.ts`（新）
- `packages/web/src/screens/graph-canvas/useSheetReveal.ts`（新）
- `packages/web/src/screens/graph-canvas/useCyInstance.ts`（新）
- `packages/web/src/graph/group-elements.ts`（`groupElementsAt` を分けて書き出し）
- `docs/sprints/reports/sprint-7-C1-dev-web1.md`（この報告）

作業ツリーにある `packages/api/`・`packages/web/src/dev-proxy/lookup.ts`・`packages/web/vite.config.ts`・`tsconfig.base.json` の変更は、同時に作業しているほかの開発者のもので、この工程では触っていない。

## 6. 仕様・テストへの疑義、残課題
- 疑義なし
- コードレビューで見てほしい所: (a)(b) の受け持ちの分け方（`graph-canvas-shape.test.ts` は数と行数だけを見る。T7-1-02 の中身はコードレビュー）、effect の順を保つために (b) を2つの hook に分けたこと
- T7-2（作り直しの時間）の「直す前」は T7-1 を入れる前のコミット（`sprint-7.md` の進捗ログでは de52f6d の後・916a347）で測る。この変更は「直した後」の側に入る
- E2E の図・ネットワーク表示・デモのテストは動作確認の工程で流す（§3）
