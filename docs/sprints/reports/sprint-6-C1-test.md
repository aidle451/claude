# Sprint 6 サイクル1 テスト設計（モードA。S2-3・T6-2〜T6-4）

- 担当: tester（テストファイル・テスト用の固定の応答・E2E・手順書だけを足した・直した。プロダクトのコードは変えていない。コミットしていない）
- 正本: `docs/sprints/sprint-6.md`（範囲の線引き 1〜10、受入条件 S2-3-01〜S2-3-97、T6-2〜T6-4、F-N1〜F-N9）、ADR 0013、`network.md` §13、`graph-style.md` §7・§13・§15.6・§18、`graph.md` §11、`mobile.md` §16、`tokens.css`、報告 `sprint-6-C1-dev-calc.md`・`-ui-values.md`・`-design-fix3.md`
- 結論: 自動で確かめる受入条件（S2-3-01〜S2-3-30・S2-3-40〜S2-3-46・S2-3-80〜S2-3-92 の自動の分、T6-2〜T6-4）をすべてテストにした。実装の無い所はすべて落ちることを Docker の中で確かめた。既存のテストは壊れていない（api 704 件・web の既存分・E2E のデモの流れ）
- 人が確かめる条件（S2-3-60〜S2-3-64・S2-3-95〜S2-3-97）は手順書 `docs/sprints/sprint-6-checklist.md` に書いた

## 1. 作った・直したファイル

| ファイル | 種類 | 中身 |
|---|---|---|
| `packages/shared/src/similarity.test.ts` | 新規（単体） | S2-3-02。共有の似ている度の関数 `similarity`・`interfaceSimilarity`（下の §4 の約束） |
| `packages/web/src/graph/network-layout.test.ts` | 新規（単体） | S2-3-01・S2-3-03〜S2-3-16・S2-3-19、S2-3-87 の直書きの確かめ |
| `packages/web/src/graph/network-labels.test.ts` | 新規（単体） | S2-3-17 (1)〜(5)・S2-3-18・S2-3-88・T6-3-03、T6-2 のネットワーク表示の位置での一致 |
| `packages/web/src/graph/label-place-index.test.ts` | 新規（単体） | T6-2（BoxIndex を使うこと・全件の走査と同じ結果） |
| `packages/web/src/graph/tokens-s6.test.ts` | 新規（照合） | S2-3-87・T6-4-01〜T6-4-03 |
| `packages/web/src/screens/layout-css-s6.test.ts` | 新規（CSS の文字） | S2-3-89 |
| `packages/web/src/App.graph-view.test.tsx` | 新規（画面・PC） | S2-3-12（帯の点が1つ）・S2-3-20〜S2-3-30・S2-3-80〜S2-3-84 |
| `packages/web/src/App.mobile-graph-view.test.tsx` | 新規（画面・スマホ） | S2-3-29（シートのずらし）・S2-3-80〜S2-3-82 のスマホ・S2-3-91 の jsdom の分・mobile.md §16.4 |
| `packages/web/src/App.graph-view-seed.test.tsx` | 新規（画面・シード） | S2-3-85・S2-3-86・S2-3-12・S2-3-84（シード）・S2-3-17 (6) |
| `e2e/network-view.spec.ts` | 新規（E2E） | S2-3-40〜S2-3-46・S2-3-81（矢印キー・Tab）・S2-3-90〜S2-3-92（pc・sp の両方） |
| `packages/web/src/test/seed-network-response.ts` | 新規（固定の応答） | 実シードの応答をそのまま写した物（db:seed の固定の id）とサブネットの対応 |
| `packages/web/src/test/network-fixtures.ts` | 新規（固定の応答） | F-N1〜F-N9・F-N1＋Y・F-N1＋接続の線・中心だけ・200点の合成、並び・向きを入れ替える関数、テストの側の Jaccard |
| `packages/web/src/test/network-geometry.ts` | 新規（道具） | g(i, j)・合わせ方（§18.3）・ネットワーク表示の z（§7）・本体の重なりをテストの側で数え直す |
| `packages/web/src/test/label-place-reference.ts` | 新規（道具） | T6-2 の比べる元（替える前の placeLabels の全件の走査の写し） |
| `packages/web/src/test/graph-view-screen.ts` | 新規（道具） | 切り替えの操作・位置の読み取り・画面のテスト用の応答（インターフェース付き） |
| `packages/web/src/graph/label-overlap-s4.test.ts` | 直した | T6-3-01: S2-4-21 のキャンバスに 552×436 を足した |
| `packages/web/src/graph/group-layout.test.ts` | 直した | T6-3-02: FB2-7-20 のキャンバスに 552×436（552×450 と同じ条件の枝）を足した |
| `packages/web/src/screens/layout-css-s5-legend.test.ts` | 読み替え | Sprint 5 の `--legend-toggle-clearance` の確かめを、graph.md §11.2 の重ねる帯の形に読み替えた（§5） |
| `packages/web/src/App.graph-groups.test.tsx` | 読み替え | 凡例の文を「読み上げに入る文（aria-hidden の中を除く）」で比べるようにした（§5） |
| `docs/sprints/sprint-6-checklist.md` | 新規（手順書） | 人が確かめる S2-3-60〜S2-3-64・S2-3-95〜S2-3-97 と、自動で見きれない見え方 |

## 2. 実行したコマンドと結果（Docker の中。起動済みの環境のまま。止めていない・`down -v` していない）

| コマンド | 結果 |
|---|---|
| `docker compose exec -T api npm test -w @scb/shared` | 失敗 9（新しい similarity.test.ts の 9 件すべて。関数が無いため）・成功 10（既存すべて） |
| `docker compose exec -T web npm test` | テストファイル 9 失敗・95 成功。テスト 28 失敗・2181 成功（下の内訳）。既存のテストの失敗は 0 |
| `docker compose exec -T api npm test` | 47 ファイル・704 件すべて成功（S2-3-70: API は変えない。生成物の一致のテストを含む） |
| `docker compose exec -T web npm run typecheck` | 失敗（`./network-layout` が無い TS2307 だけ。実装の前の期待どおり） |
| `docker compose exec -T web npm run lint`・shared の lint・shared の typecheck・`typecheck:e2e` | 成功 |
| `format:check`（ルート・web・shared） | 成功 |
| `docker compose run --rm e2e e2e/network-view.spec.ts e2e/demo.spec.ts` | §2.2 |

### 2.1 web の失敗の内訳（すべて実装が無いため。期待どおり）
| ファイル | 件数 | 落ちる理由 |
|---|---|---|
| `graph/network-layout.test.ts` | 57 件（ファイルの読み込みで失敗） | `./network-layout` が無い |
| `graph/network-labels.test.ts` | 66 件（同） | 同 |
| `App.graph-view.test.tsx` | 26 件（同） | `graph/network-layout` が無い（読み込めた後も切り替えの部品が無いので落ちる。下の §3） |
| `App.mobile-graph-view.test.tsx` | 10 件（同） | 同 |
| `App.graph-view-seed.test.tsx` | 11 件（同） | 同 |
| `graph/tokens-s6.test.ts` | 14 失敗・1 成功 | `net*` のトークンが `GRAPH_TOKENS` に無い（S2-3-87 の 12 件）、`labelSubScale` が残っている（T6-4-02）、`--graph-net-*` 11個がほかから使われていない（T6-4-03）。T6-4-01（消した12個がどこにも無い）は今も成功 |
| `screens/layout-css-s6.test.ts` | 10 失敗 | `.graph-overlay`・`.graph-view-switch`・`.graph-legend__swap` の規則が無い |
| `screens/layout-css-s5-legend.test.ts` | 3 失敗 | 今はまだ `.graph-state` が `--legend-toggle-clearance` を使い、カードが absolute でなく、内側が `--space-4` |
| `graph/label-place-index.test.ts` | 1 失敗・14 成功 | label-place.ts がまだ BoxIndex を使っていない（T6-2）。全件の走査と同じ結果の 14 件は、今の実装（全件の走査）で成功する回帰の確かめ |
| `shared/src/similarity.test.ts` | 9 失敗 | `@scb/shared` に `similarity`・`interfaceSimilarity` が無い |

- 実装の無い所で落ちたテストの合計: web 28 件＋読み込めない5ファイルの 170 件、shared 9 件
- T6-3（552×436）の足した分は今の実装で成功（S2-4-21 の 3 件・FB2-7-20 の 552×436 の各件）。T6-3 はテストの見込みを足すタスクなので、成功が期待どおり（graph.md §11.4）

### 2.2 E2E
- 結果: 2 成功・12 失敗・14 飛ばし（17.8 分）。デモの流れ（demo.spec.ts）は pc・sp とも成功（既存の E2E は壊れていない）
- network-view.spec.ts の 12 件（pc 6・sp 6）はすべて失敗。理由は切り替えの部品が無いこと: radiogroup「図の表示」のラジオが見つからない（toBeChecked・toBeFocused・element(s) not found）、切り替えの文字を押せずに時間切れ（click・tap 8 件。テストの上限 120 秒まで待つので、全体が長い）。期待どおり
- E2E は起動中の環境のまま流した（db のホストのポートを外す上書きは、今の起動が上書き無しの設定だったので使わなかった。上書きを付けると db が作り直されるため）。各テストの始めと全体の後にシードを入れ直すので、開発 DB はシードの直後に戻っている

### 2.3 テストが正しいことの確かめ（参照の実装で流した）
- 配置のテストが「正しい実装では通り、壊れた実装では落ちる」かを、`graph-style.md` §18.2 の手順をそのまま書いた参照の実装（developer の計算 `sprint-6-C1-dev-calc.md` のスクリプトに、誤差の許し 1e-9・グループの対角線・N 200 を入れた物）で確かめた。参照の実装はリポジトリの外（作業用の一時フォルダと web のコンテナの `/tmp`）に置き、vitest の別名（alias）で `./network-layout` をそれに向けて流した。リポジトリには入れていない
- 結果（`network-layout.test.ts`・`network-labels.test.ts`・`label-place-index.test.ts` の 138 件）: 参照の実装で 136 件成功。落ちた 2 件は「本物のファイル（label-place.ts・network-layout.ts）の文字を読む」確かめで、参照の実装では読めないため（期待どおり）
  - 記録の値は計算の報告と同じ: PC 1280 開 552×450 で 1次 6/7（隠れるのは 鈴木 一郎）、狭い図 4/7、サブネットの比の最大 0.358、S2-3-41 の比 0.223、200点 約 240ms
- 壊れた実装で落ちること（参照の実装の一部を替えて流した）
  | 壊し方 | 落ちたテスト |
  |---|---|
  | α = 0（線だけ）・β = 0（似ている度だけ） | S2-3-14・S2-3-15 の「0 にすると落ちる」確かめが、たまたま通る入力でないことを示す（テストの中で差し替え） |
  | ほどき（手順 6）をしない | S2-3-10（固定の応答・シードの 9 入力）、S2-3-18（17 件） |
  | グループの g(i, j) を一辺で数える（対角線にしない） | S2-3-10（F-N1＋Y・F-N6・F-N7・シード）、S2-3-18（F-N6・F-N1＋Y の 375×517） |
  | 手順 5 の下限 S を使わない（いちばん遠い点を必ず 380） | S2-3-06（F-N8） |
- 画面のテスト 47 件も同じ参照の実装で流し、落ちる理由がすべて「切り替えの部品が無い（radiogroup「図の表示」・`.graph-overlay`・凡例の2つの文が無い）」で、用意（偽の API・キャンバスの大きさの差し替え・図が描かれるまでの待ち）の誤りで落ちていないことを確かめた（前提のテスト 3 件は成功）
- 型: 参照の実装を置いた web の src の写し（コンテナの `/tmp`）で `tsc` を流し、新しいテストに型の誤りが無いことを確かめた

## 3. 受入条件とテストの対応表

### 配置と似ている度（単体）
| 受入条件 | テスト（ファイル: 中身） |
|---|---|
| S2-3-01 | network-layout.test.ts: F-N1・F-N1＋接続の線・シードで、4種類の線の strength と `interfaceSimilarity` が 1e-9 以内 |
| S2-3-02 | shared/similarity.test.ts: F-N3 で 0、F-N2 で 2/3、0件どうし 0、並びに頼らない。`similarity` は api の S1-2-20 と同じ例 |
| S2-3-03 | network-layout.test.ts: F-N1・シードで2回計算して `===`。入力を書き換えない |
| S2-3-04 | network-layout.test.ts: 6つの並び・interfaces を逆、edges・groupGroupConnections の向きを入れ替えて同じ（F-N1・シード・F-N1＋接続の線） |
| S2-3-05 | network-layout.test.ts: `Math.random`・`Date.now`・`performance.now` を呼ぶと失敗する差し替え。引数は1つ（型 `Parameters['length']` が 1、`networkPositions.length` が 1） |
| S2-3-06 | network-layout.test.ts: 全入力で中心が (0, 0)、中心だけは1点、F-N8 で 380 未満、F-N9 で P が Q より近く両方 380 未満 |
| S2-3-07〜S2-3-09 | network-layout.test.ts（F-N1・F-N2） |
| S2-3-10 | network-layout.test.ts: F-N1〜F-N9・F-N1＋Y・シードで有限、どの組も g(i, j) − NET_GAP_TOLERANCE 以上（g はテストの側で GRAPH_TOKENS から、グループは対角線）、最大 ≦ 380 × V。許しは正で ε の 100万分の1 以下 |
| S2-3-11 | network-layout.test.ts: F-N1＋Y の同じ配置の中で Y ≦ ほかの最大 × 2 |
| S2-3-12 | App.graph-view-seed.test.tsx（帯の範囲・上下の順・端の値・552×450 と 375×517 で同じ z）、App.graph-view.test.tsx（奥の帯の点が1つで 1000） |
| S2-3-13 | network-layout.test.ts: 200点で 2 秒以内・有限 |
| S2-3-14 | network-layout.test.ts: F-N4 で塊が分かれる。`netAttract` を 0 に差し替えると落ちる（vi.doMock で ./tokens を差し替えて読み込み直す） |
| S2-3-15 | network-layout.test.ts: F-N5 で XA・XB が友人の塊へ。`netEdge` を 0 にすると2つのどちらかが落ちる |
| S2-3-16 | network-layout.test.ts: シードの5つのサブネットの比 ≦ 0.6、似ている度の比 ≦ 0.6（値は出力に記録） |
| S2-3-17 (1)〜(5) | network-labels.test.ts: 7つのキャンバスの名前の数と隠れた 1次の人を出力に記録（数の期待値なし。7つ出たことだけ確かめる）、中心の名前が出て重ならない、名前どうしが重ならない、隠れた 1次の人の下・上の両方に重なる相手がある（相手を出力に書く）、552×450・398×370・375×517 で中心の点と名前・出ている 1次とグループの名前が切り替えの箱（176×44、上・右から `--space-2`）にかからない（2次・3次は記録）、隠れた人を選ぶと名前が出る |
| S2-3-17 (6) | App.graph-view-seed.test.tsx: 552×450 の画面で `label-hidden` の 1次の人を点で選ぶ → is-selected・`label-hidden` なし・詳細の見出し。一覧の 1次の段に 7人全員、行から選んでも同じ |
| S2-3-18 | network-labels.test.ts: シードと F-N1〜F-N9・F-N1＋Y、552×450・398×370・375×517 で、中心の円との重なりも中心以外どうしも 0（本体は描く大きさ。四角は一辺） |
| S2-3-19 | network-layout.test.ts: `separateOverlaps` に位置の表を渡す (1) 同じ位置の2点は id の小さい方が左・y 不変 (2) 中心は動かず相手が g、どちらも中心でなければ g ÷ 2、斜めの2点は真ん中が動かない (3) 3点が同じ位置でも有限で g − 許し 以上 (4) g − 許し 以上の2点は動かさない。大きい四角と円の組は G より広い g まで |

### 切り替えの振る舞い（画面）
| 受入条件 | テスト |
|---|---|
| S2-3-20 | App.graph-view.test.tsx: ログイン直後は同心円、ネットワーク ↔ 同心円、checked で分かる |
| S2-3-21 | App.graph-view.test.tsx: 往復しても network・search・ほかの要求が増えない |
| S2-3-22 | App.graph-view.test.tsx: ネットワークの位置 = 配置の関数の出力を §18.3 で合わせた物（1e-9）、`.ring-guide` 0、中心以外は全員動く、戻すと元の位置と輪の目安 |
| S2-3-23 | App.graph-view.test.tsx: z・labelRoom を除く data と、名前の間引きを除くクラスが同じ |
| S2-3-24 | App.graph-view.test.tsx: 人・グループ・図にいない人（木村 五郎）で、選択と詳細がそのまま、詳細を取り直さない |
| S2-3-25 | App.graph-view.test.tsx: 黄の輪と一覧がそのまま |
| S2-3-26 | App.graph-view.test.tsx: 中心を替えてもネットワークのまま、新しい応答の配置、新しい中心が (0, 0) |
| S2-3-27 | App.graph-view.test.tsx: お知らせで承認した後の取り直しでネットワークのまま、新しい応答の配置 |
| S2-3-28 | App.graph-view.test.tsx: 読み込み中に選ぶ・失敗の間に選んで「もう一度読み込む」・中心の切り替えの読み込み中に同心円へ戻す |
| S2-3-29 | App.graph-view.test.tsx（PC: 拡大・ずらした後でも viewportFor、選んでいてもずらさない）、App.mobile-graph-view.test.tsx（低いシート: 拡大率は viewportFor・位置は viewportFor ＋ revealPan の量で、ずれている。閉じている: viewportFor。広いシートで null: viewportFor。同心円に戻した時も同じ順） |
| S2-3-30 | App.graph-view.test.tsx: ログアウト → ログインで同心円 |

### E2E（pc・sp の両方）
| 受入条件 | テスト（`e2e/network-view.spec.ts`） |
|---|---|
| S2-3-40 | 中心以外のすべての点が 0.01 より動く・輪の目安 0、戻すと同じ |
| S2-3-41 | 応答のインターフェースから計算した似ている度 0.5 以上の組の距離の平均 < 0 の組 |
| S2-3-42 | 読み込み直して同じ位置（0.01） |
| S2-3-43 | 図の点を本物の押下で選び、切り替えても is-selected と詳細の見出しが同じ |
| S2-3-44 | 共通のインターフェースで探した後、match の点が切り替えの前後で同じ |
| S2-3-45 | 一覧から選んで「この人のつながりを見る」→ ネットワークのまま中心と読み上げ名が替わる、中心がキャンバスの真ん中 |
| S2-3-46 | ネットワークにして読み込み直すと同心円 |
| S2-3-81 | Tab で「同心円」に止まる（PC は全体を表示から、スマホは図の見方から）、→ でネットワークが選ばれフォーカスが残る、← で戻る、Tab で出る、.graph-message に文を入れない |
| S2-3-90 | `.graph-stage` の大きさが切り替えの前後で同じ。スマホで切り替えと「図の見方」が重ならない |
| S2-3-91 | スマホで低い詳細シートのまま切り替えを押せ（押す所に別の部品が重なれば失敗）、シートが開いたまま・下のタブが「つながり」のまま |
| S2-3-92 | 中心がキャンバスの真ん中（1px）で、切り替えの箱にかからない |

### 見た目と切り替えの部品（デザイン）
| 受入条件 | テスト |
|---|---|
| S2-3-80 | App.graph-view.test.tsx（radiogroup「図の表示」が .graph-stage に1つ、ラジオ2つ、同心円が checked）、App.mobile-graph-view.test.tsx（下のタブの中に無い、aria-current が変わらない、ほかのタブから戻っても同じ表示） |
| S2-3-81 | 画面: 文書の順（PC: 全体を表示 → 切り替え → もう一度読み込む。スマホ: 図の見方 → 切り替え → 状態の文、.graph-overlay の中）、.graph-message に文を入れない、フォーカスがラジオに残る。矢印キーは E2E（jsdom はラジオの標準の動きを持たない） |
| S2-3-82 | App.graph-view.test.tsx（最初の項目の2つの文と aria-hidden の入れ替わり、項目の並びが Sprint 5 と同じ）、App.mobile-graph-view.test.tsx（ピアグループの補足の2つの文） |
| S2-3-83 | App.graph-view.test.tsx: 先頭が「つながりの図（ネットワーク表示。…）。」で後ろが同心円と同じ、戻すと今の文 |
| S2-3-84 | App.graph-view.test.tsx（.ring-guide 0、labelRoom がすべて false、createCy が増えない、脈打ちの途中に切り替えても is-pulse が付いて外れる）、App.graph-view-seed.test.tsx（シードのグループ） |
| S2-3-85 | App.graph-view-seed.test.tsx: 869×465・552×450・398×370・375×517 で position() が x × ringX × f・y × ringY × f（1e-9）、楕円 ≦ 1 + 1e-9。シードの出力は 380 を超える（f < 1 の形）ことを前提として確かめる |
| S2-3-86 | App.graph-view-seed.test.tsx: すべての点の z が §7 の式の値（式はテストの側で計算） |
| S2-3-87 | tokens-s6.test.ts（11個の名前・値・CSS 変数・tokens.css の書き方、net* がちょうど11個）、network-layout.test.ts（配置のファイルに §18.8 の値と 380 を直書きしない） |
| S2-3-88・T6-3-03 | network-labels.test.ts: 7つのキャンバス × 最初の表示・1.5・2・3、選択なし・候補なし と 自分・候補5人・選んでいる人、名前どうしが重ならない。選択なしで 2・3 の数が最初より減らない |
| S2-3-89 | layout-css-s6.test.ts（帯・切り替えの右寄せ・状態の文の次の行・押せる物・カードの置き場所・枠・選ばれている方の色と太字・label の外側のフォーカス・ホバーは hover: hover の中・凡例の重ね置き・aria-hidden の文は visibility: hidden）、layout-css-s5-legend.test.ts（読み替え）、並びは画面のテスト |
| S2-3-90〜S2-3-92 | E2E（上の表） |

### 技術タスク
| 受入条件 | テスト |
|---|---|
| T6-2 | label-place-index.test.ts（label-place.ts が BoxIndex を読み込み `new BoxIndex(` を使う。同心円のシード 8 キャンバス × 拡大率 5 × 選択なし・あり、密集した合成 4 入力 × 拡大率 5 で、本番の placeLabels と全件の走査の写しの結果がすべての点で同じ）、network-labels.test.ts（ネットワーク表示のシードの位置で同じ） |
| T6-3-01 | label-overlap-s4.test.ts に 552×436（グループ 4・6、候補 40人の形） |
| T6-3-02 | group-layout.test.ts の CANVASES に 552×436（pc-wide。w が 552 の枝で 552×450 と同じ条件） |
| T6-3-03 | network-labels.test.ts の S2-3-88 の 552×436 |
| T6-4-01 | tokens-s6.test.ts: 12個が tokens.css に変数として無く、src のほかのファイルに `--名前` で出てこない（このテスト自身は -- を付けずに名前を持つ） |
| T6-4-02 | tokens-s6.test.ts: labelSubScale と `--graph-label-sub-scale` が無い |
| T6-4-03 | tokens-s6.test.ts: tokens.css の変数のうち、src のほかのファイル（CSS・TS・TSX。このテスト自身を除く）に名前が出ず、tokens.css の中の var() でも使われていないものが、`--duration-fast`・`--duration-base`・`--easing`・`--legend-toggle-clearance` の中だけ（確かめ方は「検索をテストの中で行う」に決めた）。3つは残っていること |

### 人が確かめるもの・未カバー
- S2-3-60〜S2-3-64・S2-3-95〜S2-3-97: 手順書 `docs/sprints/sprint-6-checklist.md`
- S2-3-70（API を変えない）: 既存の api のテスト 704 件（生成物の一致を含む）がそのまま通ることで確かめた。新しいテストは足していない
- 自動で確かめていない所（手順書の §3 で人が見る）: 読み上げの実際の読み方（`ariaSnapshot`）、`visibility: hidden` が効いて凡例の幅が同じこと、200% の文字

## 4. developer への申し送り（テストが決めた・前提にした形。違う形にした時はテストの側を直すので知らせてほしい）
1. **配置のファイル** `packages/web/src/graph/network-layout.ts`（`graph-style.md` §18.2 の例のとおり）
   - `networkPositions(network: Network): Map<string, { x: number; y: number }>`。引数は1つ（`networkPositions.length` も 1。既定の値のある2つ目の引数を足すと S2-3-05 で落ちる）。入力の応答を書き換えない
   - `separateOverlaps(points, gaps)`: points は id の順の `{ id, x, y, isCenter }[]`、gaps は2点の間隔を返す関数（テストは点の物・id・番号のどれで渡されても答える関数を渡す）。戻り値は Map か点の列のどちらでもよい。points を書き換えてもよい
   - `NET_GAP_TOLERANCE`（1e-9）を名前付きで書き出す
   - 数の値は `GRAPH_TOKENS` から読む。S2-3-14・S2-3-15 は `vi.doMock('./tokens')` で GRAPH_TOKENS を差し替えて配置のファイルを読み込み直すので、`./tokens`（graph/tokens.ts）から読めば、読む時（読み込みの時か呼ぶ時か）はどちらでもよい
   - ファイルの中（注釈を除く）に 300・60・56・200・380・0.2・0.15・1.1・0.01 の数を書かない（S2-3-87。ハッシュ・mulberry32 の 16進の定数や 15・7・61・14 はよい）
2. **似ている度の関数**（ADR 0013 の決定 1 の推奨に合わせた）: `@scb/shared` から `similarity(a: ReadonlySet<string>, b: ReadonlySet<string>)` と `interfaceSimilarity(a: readonly Interface[], b: readonly Interface[])` を公開する。web に別に書く・名前を変える時は、`packages/shared/src/similarity.test.ts` と `network-layout.test.ts` の S2-3-01 の読み込み先を直す（tester へ戻してくれれば直す）
3. **トークン**: `GRAPH_TOKENS`・`GRAPH_TOKEN_SOURCE` に §18.8 の 11個（`netIterations` … `netEpsilon`。`netMinGap` は数の 56、CSS は 56px）。`labelSubScale` と `--graph-label-sub-scale` を同じ変更で消す（T6-4-02）
4. **画面**（graph.md §11.2 の部品のとおり）: `.graph-stage` の中の `.graph-overlay` の中に、（スマホは `details.graph-legend-toggle` →）`role="radiogroup"`・`aria-label="図の表示"` の中の `input type="radio"` 2つ（読み上げ名「同心円」「ネットワーク」）→ `.graph-state` の順。テストはラジオを `fireEvent.click(input)` で選ぶ（ブラウザでは label を押す）。キャンバスの大きさは `clientWidth`・`clientHeight` で読む今の作りのまま（テストはそれを差し替える）
   - 凡例: 最初の項目（`li.graph-legend__item--ring`）とスマホのピアグループの補足（`li.graph-legend__item--group-note`）の中に両方の文を置き、今でない方の要素か祖先に `aria-hidden="true"`。項目の `graph-legend__item--<key>` のクラスと並びは今のまま
   - 切り替えで要素を作り直さない（`createCy` を呼ばない）。`cy.batch` で position・z・labelRoom を書き換え、`.ring-guide` を出し入れ、名前の間引き、`cy.viewport(viewportFor(…))`、スマホでシートが開いていれば revealPan。テストは `latestCy()` の点の `position()`・`data('z')`・`data('labelRoom')`・クラスと、`cy.zoom()`・`cy.pan()` を見る
   - ネットワーク表示の z は配置の出力の y（合わせる前）から §7 の式で作る（テストの側の式は `test/network-geometry.ts` の `expectedNetworkZ`）
5. **T6-2**: label-place.ts で `import { BoxIndex, … } from './box-index'` と `new BoxIndex(` を使う形をテストが文字で見る。今の `BoxIndex` は `countOverlaps` だけなので、「1つでも重なるか」を返す口を足すなどは自由。結果は `test/label-place-reference.ts`（替える前の写し）とすべての点で同じであること
6. **CSS**（S2-3-89。layout-css-s6.test.ts）: `.graph-overlay`・`.graph-view-switch`・`.graph-view-switch__option`・`.graph-legend__swap` のクラス名と、graph.md §11.2 の値（`var(--space-2)` など。calc の中の空白の違いは見ない）。`.graph-state` の内側は `var(--space-2)`、`--legend-toggle-clearance` を使わない。選ばれている方は `:checked` を含むセレクタ、フォーカスは `.graph-view-switch__option`（`:has(…focus-visible…)` で）に outline
7. **既存のテストの読み替え**（§5）: 凡例の文を textContent で丸ごと比べていた App.graph-groups.test.tsx は、aria-hidden の中を除いた文で比べるように直した。ほかに凡例の li の文を丸ごと比べる既存のテストは無い（`legendItems` の単体テストは `.text` だけを見るので、`altText` を足しても通る。表示の種類の引数は今の引数の後ろに足せば今のテストが通る）
8. E2E は `.graph-canvas` の `_cyreg` から数だけを読む（ADR 0012 の 8）。ラジオの丸を見せない作りでも、テストは radiogroup の中の文字（`getByText('ネットワーク', { exact: true })`）を押すので、文字が label の中にあれば押せる

## 5. 既存のテストの読み替え（理由と中身）
- `screens/layout-css-s5-legend.test.ts`（Sprint 5 のコードレビュー 要修正1 の回帰）: graph.md §11.2 で「状態の文を図の見方の下から始める」作りが、`.graph-state` の上の内側 60px（`--legend-toggle-clearance`）から、重ねる帯の流れに替わった。実装の後は前のテスト（`padding-top: var(--legend-toggle-clearance)`・PC の `padding: var(--space-4)`・tokens.css に変数がある）が落ち、サイクル2 で ui-designer が変数を消すとさらに落ちる。そこで、(1) 決め打ちの内側を使わない (2) 開いたカードは absolute と z-index (3) `.graph-state` の内側は `--space-2` で PC で上書きしない、に読み替えた（今は3件とも落ちる）
- `App.graph-groups.test.tsx`（PG-6-22）: graph.md §11.3 で補足の項目に2つの文を置くので、`text(li)` が2つの文をつないだ物になる。読み上げに入る文（aria-hidden の中を除く）で比べるようにした（今も成功）

## 6. 気づいたこと・確認したいこと
- S2-3-17 (6) の画面のテストは、キャンバスの大きさを差し替えられたので、名前のクラス（`label-hidden`）まで画面で確かめた（design-fix3 の「決められない時は単体に任せる」の扱いは要らなかった）。隠れた人がいない時は 鈴木 一郎 で一覧と選択だけを確かめる作りにした
- S2-3-88 の「2・3 で減らない」は、design のとおり選択なし・候補なしの入力でだけ確かめた（選択と候補ありの入力は重ならないことだけ）
- S2-3-81 の矢印キーと Tab は jsdom で確かめられないので E2E に置いた。受入条件は「画面のテスト」の節にあるが、確かめる場所を E2E にしたことを書いておく
- E2E の S2-3-43 は図の点を本物の押下で選ぶ（`坂本 航`、同心円で）。S2-3-45 は一覧から選ぶ（ネットワーク表示では点が中心のそばに寄り、押す所が名前・ほかの点と近いため）
- 仕様の誤りと思う所は無い
