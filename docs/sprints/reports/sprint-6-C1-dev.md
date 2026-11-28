# Sprint 6 サイクル1 開発（TDD。S2-3・T6-2〜T6-4）

- 担当: developer（プロダクトのコードだけを変えた。テスト・仕様は変えていない。コミットしていない）
- 正本: `docs/sprints/sprint-6.md`、ADR 0013、`network.md` §13、`graph-style.md` §7・§15.6・§18、`graph.md` §11、`mobile.md` §16、`tokens.css`、tester の申し送り（`sprint-6-C1-test.md` §4・`-test-fix.md` §4）
- 結論: tester が先に書いた S2-3・T6-2〜T6-4 のテストはすべて通った。**ただし既存の画面のテスト 5件（2ファイル）が、graph.md §11.2・§11.6 の新しい部品の並び（重ねる帯・Tab の順に切り替えが入る）と合わず落ちる**。仕様どおりの変化で、テストの側の読み替えが要る（§4。tester へ）

## 1. 変えたファイル

| ファイル | 中身 |
|---|---|
| `packages/shared/src/similarity.ts`（新規） | 似ている度 `similarity`（api から移した）、`interfaceKeys`（種別と名前の組の集合）、`interfaceSimilarity`。ADR 0013 の決定 1・network.md §13.2 |
| `packages/shared/src/index.ts` | 上の3つを書き出す |
| `packages/api/src/domain/similarity.ts` | 中身を消し、`@scb/shared` の `similarity` を書き出し直すだけにした（api の呼び出し元と単体テストはそのまま） |
| `packages/web/src/graph/network-layout.ts`（新規） | 配置の純関数 `networkPositions`・ほどく関数 `separateOverlaps`・誤差の許し `NET_GAP_TOLERANCE`（graph-style.md §18.2 の手順 1〜7） |
| `packages/web/src/graph/view-layout.ts`（新規） | 表示の種類 `GraphView`、ネットワーク表示の z `networkZ`（§7）、キャンバスへの合わせ方と z・labelRoom をまとめた `networkLayout`（§18.3・§18.4・§18.6） |
| `packages/web/src/graph/elements.ts` | 2つの帯の端 `Z_BANDS` と、手前の帯の人の判定 `isFrontPerson` を書き出した（同心円とネットワークで同じ帯の分け方を使うため） |
| `packages/web/src/graph/tokens.ts` | `net*` の11個（§18.8）を `GRAPH_TOKENS`・`GRAPH_TOKEN_SOURCE` に足し、`labelSubScale` を消した（T6-4-02） |
| `packages/web/src/styles/tokens.css` | `--graph-label-sub-scale` の行を消した（T6-4-02。§18.8 で developer が同じ変更で消すと決まっていた）。冒頭の注釈に「消した」を足した |
| `packages/web/src/graph/box-index.ts` | 「1つでも重なるか」を返す `someOverlap` を足した（T6-2） |
| `packages/web/src/graph/label-place.ts` | 点と置いた名前との重なりの比べ方を、全件の走査から `BoxIndex` に替えた（T6-2。結果は変えない） |
| `packages/web/src/graph/view-text.ts` | `canvasLabel`・`legendItems` の最後に表示の種類の引数を足した。凡例の項目に `altText`（今でない方の文）を足した（graph.md §11.3・§11.5） |
| `packages/web/src/screens/GraphCanvas.tsx` | 表示の種類 `view` を受け取る。切り替えは作り直さず、点の位置・z・labelRoom を書き換え、輪の目安を出し入れし、`viewportFor` → 名前の間引き → シートが開いていれば `revealPan`（§18.1・§18.7）。描き直す時は選ばれている表示で描く。ネットワークの配置は応答ごとに1回（応答の物をキーにした覚え） |
| `packages/web/src/screens/GraphPane.tsx` | 重ねる帯 `.graph-overlay` の中に「図の見方」（スマホ）→ 切り替え（radiogroup「図の表示」・ラジオ「同心円」「ネットワーク」）→ 状態の文。凡例の表示で替わる項目は2つの文を `.graph-legend__swap` に重ねて置き、今でない方に `aria-hidden="true"` |
| `packages/web/src/screens/MainScreen.tsx` | 表示の種類を画面の状態として1つ持つ（ログアウト・401 でこの画面ごと外れるので、ログインし直すと同心円） |
| `packages/web/src/screens/screens.css` | `.graph-overlay`・`.graph-state`（帯の中の流れ）・切り替えの見た目（枠・選ばれている方・フォーカス・ホバー）・`.graph-legend__swap` |
| `packages/web/src/screens/mobile.css` | 「図の見方」を帯の流れに置き、開いたカードを帯を基準に absolute で置いた。`.graph-state` の `--legend-toggle-clearance` を使わない |

## 2. テストの件数と結果（すべて Docker の中。起動中の環境のまま。止めていない・`down -v` していない）

| コマンド | 結果 |
|---|---|
| `docker compose exec -T api npm test -w @scb/shared` | 4 ファイル・19 件すべて成功（新しい similarity.test.ts の 9 件を含む） |
| `docker compose exec -T api npm test` | 48 ファイル・707 件すべて成功 |
| `docker compose exec -T web npm test` | 104 ファイルのうち 102 成功・2 失敗。2387 件のうち 2382 成功・**5 失敗**（§4 の既存のテスト。Sprint 6 の新しいテストはすべて成功） |
| web・api・shared の `typecheck`、`typecheck:e2e` | 成功 |
| web・api・shared の `lint` | 成功 |
| web・api・shared・ルートの `format:check` | 成功 |
| `docker compose run --rm e2e`（pc・sp の両方） | 14 成功・14 飛ばし・失敗 0（§2.2） |

### 2.1 Sprint 6 の新しいテスト（web）
| ファイル | 結果 |
|---|---|
| `graph/network-layout.test.ts` | 61 件成功（S2-3-16 の比: IT 0.358・熊本ヴォルターズ 0.285・トライアル 0.234・日本の自治体 0.247・パブリック 0.298、似ている度の比 0.223。計算の報告と同じ値） |
| `graph/network-labels.test.ts` | すべて成功（552×450 の 1次 6/7、隠れるのは 鈴木 一郎。398×370・375×517・390×549 は 4/7。計算の報告と同じ） |
| `graph/label-place-index.test.ts` | 15 件成功（T6-2） |
| `graph/tokens-s6.test.ts` | 15 件成功（T6-4-03 のほかから名前の出てこないトークンは `--duration-fast`・`--duration-base`・`--easing` の3つ） |
| `screens/layout-css-s6.test.ts`・`screens/layout-css-s5-legend.test.ts` | すべて成功 |
| `App.graph-view.test.tsx`・`App.mobile-graph-view.test.tsx`・`App.graph-view-seed.test.tsx` | すべて成功 |
| `graph/label-overlap-s4.test.ts`・`graph/group-layout.test.ts`（T6-3） | すべて成功 |

### 2.2 E2E
- `docker compose run --rm e2e`（全件。pc・sp）: **14 成功・14 飛ばし・失敗 0**（1.3 分）。飛ばしは、もう一方のプロジェクト向けのテスト（pc の物を sp で、sp の物を pc で飛ばす今までの作り）
  - network-view.spec.ts の pc 6・sp 6 件（S2-3-40〜S2-3-46・S2-3-81・S2-3-90〜S2-3-92）と、デモの流れ（demo.spec.ts）の pc・sp がすべて成功
  - 各テストの始めと全体の後にシードを入れ直すので、開発 DB はシードの直後の状態

### 2.3 S2-3-63（シードの配置の計算時間）
- Node（web のコンテナ。使い捨てのスクリプトで本番の `networkPositions` をシードを写した応答で 25 回。コンテナに写したスクリプトは測った後に消した）: 1回目 24.0ms、温まった後の中央値 7.3ms・最大 10.5ms（目安の 50ms 以内）
- 200点の合成（単体テストの出力）: 108ms（2 秒以内）
- ブラウザでの時間は人の確かめ（S2-3-63 の手順書）で測る

## 3. 仕様からの判断
1. **似ている度の置き場所**: ADR 0013 の決定 1 の推奨のとおり `@scb/shared` に移した。api の `domain/similarity.ts` は書き出し直すだけにし、api の単体テスト（S1-2-20）とその読み込み先は変えていない。種別と名前の組は `種別:名前` の文字列にした（種別は英小文字の決まった値で「:」を含まないので、名前に「:」があっても組が1つに決まる）
2. **配置の関数**: §18.2 の手順どおりに書いた（計算の報告で使った使い捨てのスクリプトは写していない）。数の値はすべて `GRAPH_TOKENS` から読む。ハッシュ・mulberry32 の定数だけを書いた。結果は計算の報告と同じ値になった（S2-3-16 の比・名前の数）
3. **同心円の値を作ってから替える**: 要素の data は表示によらず同じ（S2-3-23）なので、描く時はいつも同心円の要素（`toGraphElements`・`toGroupElements`）を作り、ネットワーク表示なら位置・z・labelRoom だけを替えて加える。同心円の位置・z・labelRoom は覚えておき、同心円に戻す時に使う（§18.1 の「覚えておいたものを使ってよい」）。そのためネットワーク表示で描く時も `groupPositions` は呼ばれる（§18.5 の「`groupPositions` を呼ばない」は「グループの位置に使わない」と読んだ。位置は §18.2 の結果だけを使っている）。呼ばない形にすると、同心円に戻す時に計算し直す分岐が要り、作りが増えるため
4. **切り替えの順**: 位置・z・labelRoom・輪の目安を `cy.batch` で替え → `cy.viewport(viewportFor(今のキャンバスの大きさ, 描いた時の縮尺))` → 名前の大きさの当て直し（`cy.style().update()`）→ 名前の間引き → シートが開いていれば `revealPan`（§18.7・mobile.md §16.2）。`createCy` は呼ばない
5. **切り替えのラジオ**: ふつうのラジオを `.visually-hidden` で隠し、`label` 全体で押す（graph.md §11.2）。フォーカスの枠は `label` に `:has(input:focus-visible)` で外側に描く。枠の角丸は端の選択肢に付け、`overflow: hidden` は使わない（外側に描くフォーカスの枠を切り取らないため）
6. **凡例の2つの文の並び**: 今の表示の文を先、もう一方を後に置く（同じ升に重ねるので見た目は同じ）。`legendItems` の `.text` は今の表示の文のまま
7. **T6-2**: `BoxIndex` に「1つでも重なるか」を返す `someOverlap`（受け入れの条件の関数を渡す）を足し、点と置いた名前の両方を索引で比べる。外側の点（`outer`）は途中で替わるので、条件の関数が呼ばれた時の値で見る

## 4. テストへの疑義（tester へ。テストは変えていない）
graph.md §11.2・§11.6 の新しい部品の並びで、次の既存のテスト 5件が落ちる。どれも実装の誤りでなく、仕様どおりの変化（Sprint 6 の設計で Tab の順・DOM の並びが変わった）なので、テストの側の読み替えが要ると考える。

| ファイル | テスト | 落ちる理由 | 仕様 |
|---|---|---|---|
| `App.keyboard.test.tsx` | T1-5-04 (3)「グラフ（中心が自分）: 再びエラー → Tab 1回で『もう一度読み込む』」 | 見出しの次の Tab は切り替えのラジオ（「全体を表示」は図が無い時は押せないので飛ぶ）。「もう一度読み込む」は2回目 | graph.md §11.6「全体を表示 → 図の表示 → もう一度読み込む」 |
| `App.keyboard.test.tsx` | T1-5-04 (3)「グラフ（中心が自分以外）: Tab 2回目で『もう一度読み込む』」 | 同じ理由で3回目（自分を中心に戻す → 図の表示 → もう一度読み込む） | 同上 |
| `App.mobile-legend-state.test.tsx` | 「図を読めた時、.graph-stage の子は キャンバス → details.graph-legend-toggle → .graph-state の順」 | `.graph-stage` の子は キャンバス → `.graph-overlay`。図の見方・切り替え・状態の文は帯の中 | graph.md §11.2 の部品の図 |
| `App.mobile-legend-state.test.tsx` | 「図のエラー（503）の時も同じ順…Tab の順は『図の見方』の summary → 『もう一度読み込む』（間に押せるものが無い）」 | 同じ DOM の理由と、summary と「もう一度読み込む」の間に切り替えのラジオが入る | graph.md §11.2・§11.6、mobile.md §16.3 |
| `App.mobile-legend-state.test.tsx` | 「PC: .graph-stage の子は キャンバス → .graph-state の順で、details.graph-legend-toggle は無い」 | `.graph-stage` の子は キャンバス → `.graph-overlay` | graph.md §11.2 |

- 読み替えの案: Tab の回数に切り替えのラジオ（1回だけ止まる）を足す。DOM の順は `.graph-overlay` の子で見る（新しい App.graph-view.test.tsx・App.mobile-graph-view.test.tsx の S2-3-81 と同じ見方）。「図の見方は隠れない」の確かめは残せる
- tester の報告（`sprint-6-C1-test.md` §2）の「既存のテストの失敗は 0」は実装の前の数で、実装で並びが替わった時に落ちる既存のテストを読み替えの対象に入れていなかった

## 5. 残り・気づいたこと
- E2E は、起動中の環境が db のホストのポートを外す上書き無しで起動していたので、上書きを付けずに流した（付けると db が作り直されるため。tester の時と同じ）
- 名前の間引きは切り替えの箱を避けない（graph.md §11.2 の決定のとおり。計算でかかる名前は 0）
