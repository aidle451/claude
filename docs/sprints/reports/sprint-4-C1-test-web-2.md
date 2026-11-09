# Sprint 4 サイクル1 web のテストの直し（図の見直し・開発の報告 §3 のテスト側の指摘）

- 担当: tester（モードA の直し）。実装・`sprint-4.md`・`docs/design` は触っていない。コミットはしていない
- もと: 図の見直し（ユーザー決定 2026-11-02。`sprint-4.md` 範囲の線引き 9。`graph-style.md` §7・§13・§14。直し方は `sprint-4-C1-dev-web-ui-fix.md` §4）と、開発の報告 `sprint-4-C1-dev-web.md` §3.2〜§3.6
- 結論: 実装待ちの 117件を除き全件成功（2回とも同じ）。typecheck・lint・format:check 成功。実装待ちの 117件はどれも「新しい仕様に合わせて実装が直るまで失敗する」もの（§3）。仕様への気づき1件（§5。375×373 で段4 が2つになる見込み）

## 1. 実行したコマンドと結果

| コマンド | 結果 |
|---|---|
| `docker compose exec -T web npx vitest run`（1回目） | 77 ファイル・1477 件のうち 成功 1360・失敗 117 |
| 同（2回目） | 成功 1360・失敗 117（同じテスト） |
| `docker compose exec -T web npm run typecheck` | 成功 |
| `docker compose exec -T web npm run lint` | 成功（0件） |
| `docker compose exec -T web npm run format:check` | 成功（直した4ファイルは `npx prettier --write` で整形） |

- 前回（開発の報告の時点）からの差分: 1413 件・失敗 42〜43 → 1477 件（+64）・失敗 117
  - 回復（テストの直しで成功）: label-tiers の4件（§3.2）、view-text の1件（§3.3）、App.connect-group の1件（§3.4）、GET /peers の回数の6件（App.login 1・App.group-create 2・App.group-detail 1・App.strict-mode 2。§3.5）
  - 新たに失敗（実装待ち）: 図の見直しで足した・読み替えたテスト（§3 の表）
  - group-layout.test.ts は 31件 → 105件（合格の条件と比べ方が変わり、H2・H5・H8 の数え直しが新しい比べ方になったため。実装が新しい §14.2 になるまで失敗する）

## 2. 直したこと

### 2.1 図の見直し（`graph-style.md` §7・§13・§14）
| ファイル | 直したこと |
|---|---|
| `src/test/label-boxes.ts`（テスト用の道具） | `PlacedPoint` に任意の `tier` を足し、`overlapsOf` で段4・段5 の名前と段6・段7 の点は比べないようにした（§13.8 (1)）。`tier` の無い点は今までどおり |
| `graph/label-place.test.ts` | (1) の数え直しに `tier` を渡す。段4 の名前で「外側の点にかかるので上・隠れる」を見ていた例（(4)・「下も上も重なれば hidden」・「段の順」・(5a)）を、段6 の名前か外側でない点に替えた（意図は同じ）。**(9) を新設**（§13.8 (9) の (a)〜(g)、名前にかかる下は (b) にならない例、外側の点にかけた名前もほかの名前と重ならない例）。計 10 件 |
| `graph/label-tiers.test.ts` | `makeCy` に `layout: { name: 'preset' }`（§3.2）。上をふさぐ点を 3次から 1次に替えた（3次は外側の点で、段4・段5 の名前は上にかけられるため）。**足した**: toLabelItems が外側の点を段で決めることを applyLabelPlacement を通して確かめる6件（1次の名前は 2次・3次の円にかかる下に出る／2次の名前なら上／下の2次を選ぶと上へ／下の3次が候補なら上／下の2次が自分なら上／グループの名前も下） |
| `graph/group-layout.test.ts` | §14.2 の数え直しを新しい比べ方に（外側の人の点は円の本体と四角の本体・間 2、段1 の名前の箱は外側の人と比べない、段5 は「中心と1次の箱」、段5・段6 の重なる物の数も同じ比べ方）。H2・H3・H7 を新しい比べ方に（H2 の「ほかのグループ」は先に置いたものと段1〜段4。後から置いた段5・段6 とは比べない。開発の報告 §3.1 の最後の件）。合格の条件を §14.5 の新しい (1)〜(6) に: (2) PC 1280 開は段1〜段3・段1 が半分以上、たたむ2つは全部段1 (3) 段4・段5 が1つ以下（段1・段2 が半分以上かと段3 の数は記録） **(5) を全キャンバス・全入力に新設** **(6) を新設**（スマホ 390×388 の実シードで 1次の名前が7人とも出る。375・PC 1024 開・320 は数を記録）。最初の表示の間引き（`initialLabels`）は段5 の中を labelRoom → 多さ → 順にした |
| `graph/elements.test.ts` | z の2つの帯（§7）に読み替え: 2次・3次は `1000 − round(y)`、自分・中心・1次は `1680 − round(0.7 × y)`（1400〜1960）。中心の z は 1680。**足した**: 自分が 2次にいる図でも自分は手前の帯 |
| `graph/group-elements.test.ts` | グループの z を手前の帯（`1680 − round(0.7 × y)` を 1400〜1960 に収めた値）に読み替え。2次・3次の人より大きいこと |
| `graph/style.test.ts` | 重なり順の T1-5 を「同じ帯の中で y の小さい方が手前（手前の帯は 0.7 × y の丸めで同じになってよい）、手前の帯は奥の帯のどの人よりも手前」に読み替え |
| `graph/label-overlap.test.ts` | 「手前の円がかからない」の数え方から、2次・3次の名前と手前の帯（自分・中心・1次）の円の組を外した（2次・3次の名前は点にかからない所にしか出ない。§13.6。新しい z で計算すると PC 870×458・degree 12 で2組が当たるので、この読み替えが要る。この回だけの計算で確かめた） |
| `graph/style-s4.test.ts` | トークンの照合に `groupBodyGap` ↔ `--graph-group-body-gap`（2）を足した（§15.4） |

### 2.2 開発の報告 §3 のテスト側の指摘
| 指摘 | 直したこと |
|---|---|
| §3.2 描画なしの Cytoscape.js の位置 | `label-tiers`・`label-scale`・`label-overlap-s4`・`match` の Cytoscape.js の作成に `layout: { name: 'preset' }`。`label-overlap-s4` には前提（点の y がばらけている、拡大率 3 で名前が 20 以上出る）を足し、素通りしないようにした |
| §3.3 view-text の読み替えの漏れ | group-note を「四角は輪には数えません（メンバーの近くに置きます）」に（§14.6） |
| §3.4 App.connect-group の読み替えの漏れ | 成立した項目に「決まった時: 賛成 2・反対 0」が出て、「（メンバー」が出ないことに（FB3-3-20） |
| §3.5 GET /peers の回数（決定 (a)） | 6件を「探す欄のサブネットの1回を含めて、重ならない」に: App.login（図の後に1回だけ）、App.group-create 2件（画面を出すと1回、作った直後の誘う一覧はそれを使い回して1回のまま）、App.group-detail（誘う一覧を開いても合わせて1回）、App.strict-mode 2件（ログインの後は +1、作った直後・後からも +1 のまま） |
| §3.6 時間の具合 | App.side-pane に `openMainWithGraph()`（図の点が描かれるまで待つ）を足し、「拡大・移動した後に図の一覧を開く・閉じる」と「拡大率を 2 にして zoom」の2件で使う（後者は全体の実行で一度、点の無いまま位置を控えて失敗した。点があることの前提も足した） |

## 3. 実装待ちで失敗するテスト（117件。新しい仕様に合わせた実装で通る見込み）

| ファイル | 件数 | 待っている実装 |
|---|---|---|
| graph/group-layout.test.ts | 105（H5 39・H2 22・H8 13・(2) 11・(3) 18・(4) 1・(6) 1） | §14.2 の新しい比べ方（外側の人は本体・間 2、段1 の名前は外側の人と比べない、段5 は中心と1次の箱）と §13.4 の新しい側の決め方（(2)(5)(6) は最初の表示の名前の間引きを通すため） |
| graph/label-place.test.ts | 4（(9b)・(9d)・(9f)・(9) 名前どうし） | `placeLabels` の段4・段5 の (a)〜(e) |
| graph/label-tiers.test.ts | 2（1次の名前・グループの名前が外側の点にかかる下に出る） | 同上（applyLabelPlacement を通す） |
| graph/elements.test.ts | 3 | `toGraphElements` の z の2つの帯 |
| graph/group-elements.test.ts | 1 | `toGroupElements` の z の手前の帯 |
| graph/style.test.ts | 1 | 同上（描画なしの Cytoscape.js の z-index） |
| graph/style-s4.test.ts | 1 | `GRAPH_TOKENS.groupBodyGap`・`GRAPH_TOKEN_SOURCE` |

- テストの数え直しが自分と食い違っていないかの確かめ（この回だけ。テストのファイルを一時的に書き換えて実行し、元に戻した）: `groupPositions` の代わりにテストの数え直しの位置を、`placeLabels` の代わりに §13.4 の新しい決まりの写しを使うと、group-layout.test.ts の 299件のうち H1〜H8・(1)(2)(4)(5)(6) はすべて成功し、失敗は (3) の2件（§5）と、計算の重さの2件（数え直しは索引を使わないので遅い。実装の確かめには関係しない）だけだった。つまり実装が §14.2・§13.4 どおりなら、(3) の2件を除いて通る見込み

## 4. 受入条件 ↔ テストの対応（今回触った分）

| 受入条件（`ui-fix.md` §3 の文案） | テスト |
|---|---|
| S2-4-20 段4・段5 の側 (a)〜(e)、重ならないことの範囲、確かめ方の例 | label-place.test.ts (1)（外側の点を除く）・(9a)〜(9g)・(9) 名前どうし、label-tiers.test.ts「段4 の名前と外側の点」6件 |
| S2-4-20（段の決め方・段0 の側・拡大で増える・入れ替えて同じ） | 変えていない（label-place の (2)(3)(5)(6)(7)(8)、label-tiers の6件） |
| S2-4-21 | label-overlap-s4.test.ts（preset で位置を持たせ、前提を足した。比べ方は変えない） |
| S2-4-23 に足す「手前・奥」（2つの帯。候補・選択で変わらない） | elements.test.ts 3件、group-elements.test.ts 1件、style.test.ts 1件。**未カバー**: 「候補・選択を変えても z が変わらない」の専用のテストは無い（z は要素の data にあり、今の applyMatch・選択はクラスだけを付け外しする。サイクル2 で足すかを決める）。ネットワーク表示（cose）の帯は S2-3 が今回入らないので見ない |
| FB2-7-20 (2)（PC 1280 開は段1〜段3・段1 が半分以上、たたむ2つは全部段1・名前が出る） | group-layout.test.ts (2) |
| FB2-7-20 (3)（段4・段5 が1つ以下、段1・段2 の H8、段3 と段1・段2 の割合は記録） | group-layout.test.ts (3)・H8 |
| FB2-7-20 (4)（H2 の本体・間 2、H7 の中心と1次の箱、390×388 で 1次 7人） | group-layout.test.ts H2・H3・H7、(6) |
| §14.5 (5)（段5・段6 が無ければ段1 の名前は隠れない） | group-layout.test.ts (5)（全キャンバス・全入力） |
| §15.4 `--graph-group-body-gap` | style-s4.test.ts のトークンの照合 |
| S2-4-30・FB2-7-30（手動） | 動作確認で。(6) の console.info に 1次とグループの名前の数を出す |

- 受入条件の本文（`sprint-4.md`）は、この作業の時点でまだ文案のまま（architect が直している最中）。テスト名は今の ID（S2-4-20・FB2-7-20 ほか）のまま

## 5. 仕様への気づき（ui-designer・オーケストレーターへ）
1. §3 の確かめ（テストの数え直しと §13.4 の写し）では、**スマホ 375×373 の「実シード＋中心だけのグループ」と「デモの後の形」で段4 が2つ**になり、合格の条件 (3)「段4・段5 が入力ごとに1つ以下」を満たさない見込み（前者: 防災テックの会・確認の会、後者: まちの実証実験ラボ・防災テックの会）。390×388・PC 1024 開は満たす。§14.5 の直し方の順（`--graph-group-body-gap` を 0 → 外側の人の円の真ん中の半分）で決めることになると思う。実装の計算（developer の §14.5）で同じ結果なら ui-designer に戻してほしい。テストは弱めていない
2. 同じ確かめでの数（記録。実装の計算で確かめ直すこと）: 最初の表示の 1次の名前は 390×388・375×373・PC 1024 開で 7/7、320×318 で 5/7（坂本 航・鈴木 一郎が隠れる）。グループの名前は 390×388 で 3/4、375×373 で 1/4、PC 1024 開で 2/4、320×318 で 2/4。段3 は 390×388 で 0〜2個（6つ・中心だけの入力で2個）
3. 2つの帯にすると、2次の名前に 1次の円が手前にかかる組が出る（PC 870×458・円の大きさ最大で2組）。§13.6 のとおり 2次・3次の名前は点にかからない所にしか出ないので見えることは無いが、Sprint 1 の回帰テスト（label-overlap.test.ts）の数え方をそれに合わせて直した（§2.1）。動作確認で 2次の名前が 1次の円の後ろに隠れていないかを見てほしい

## 6. 変えたファイル
- `packages/web/src/test/label-boxes.ts`
- `packages/web/src/graph/label-place.test.ts`・`label-tiers.test.ts`・`group-layout.test.ts`・`elements.test.ts`・`group-elements.test.ts`・`style.test.ts`・`style-s4.test.ts`・`label-overlap.test.ts`・`label-overlap-s4.test.ts`・`label-scale.test.ts`・`match.test.ts`・`view-text.test.ts`
- `packages/web/src/App.connect-group.test.tsx`・`App.login.test.tsx`・`App.group-create.test.tsx`・`App.group-detail.test.tsx`・`App.strict-mode.test.tsx`・`App.side-pane.test.tsx`
- この報告
