# Sprint 4 サイクル1 開発（web）報告

- 担当: developer（web の分。api・shared は触っていない。コミットはしていない）
- 範囲: S2-1 の画面（探す欄・結果・自動の探し直し）、S2-2 候補の黄色の輪、S2-4 名前の間引き、FB2-7 グループの置き方、FB3-1〜3、T4-1〜T4-3
- 結論: 新しいテスト（App.search・search-sp・search-refresh・search-match・side-pane・pulse-s4・notifications-s4、graph の match・label-place・label-scale・label-overlap-s4・style-s4、notifications/view-s4、layout-css-s4 ほか）はすべて成功。残る失敗 42〜43件は、どれも「仕様の合格の条件を設計どおりの手順が満たさない」か「テストどうし・テストと仕様が食い違う」もので、実装で直す種類ではない（§3。オーケストレーターの判断が要る）

## 1. 実行したテスト・型・Lint・整形

| コマンド | 結果 |
|---|---|
| `docker compose exec -T web npx vitest run`（1回目） | 77 ファイル・1413 件のうち 成功 1370・失敗 43 |
| 同（2回目） | 成功 1370・失敗 43 |
| 同（3回目） | 成功 1371・失敗 42（App.group-create の GET /peers の回数の1件が時間の具合で通った。§3.5） |
| `docker compose exec -T web npm run typecheck` | 成功 |
| `docker compose exec -T web npm run lint` | 成功（0件） |
| `docker compose exec -T web npm run format:check` | 成功 |

- 失敗の内訳（3回とも同じ。§3 で1つずつ説明）: graph/group-layout.test.ts 31、graph/label-tiers.test.ts 4、App.strict-mode 2、App.group-create 1〜2、App.group-detail 1、App.login 1、App.connect-group 1、graph/view-text.test.ts 1
- 開発の前の基準（テスト設計の後）: 1113 件中 失敗 136 と読み込めない5ファイル

## 2. 実装したこと

### 2.1 図（graph/）
- `graph/match.ts`（新規）: `applyMatch(cy, peerIds, groupIds, selfId)`。人の点（hop があり isGroup が無い）とグループの点にだけクラス `match`。自分・線・輪の目安には付けない
- `graph/label-place.ts`（新規）: `placeLabels(items, zoom)`（§13.3〜§13.5 の純関数）。段 → 段の中の順 → id の順に置く。段0 は (a)〜(e) の側（`inner` の (c)(d) を含む）、段1・2 は拡大率 0.5 以上で必ず出す（空いている側 → 段0 と重ならない側 → 下）、段3〜7 は名前・点と重ならない側だけ。0.5 未満は段0 だけ。名前の箱・点の箱は §13.3（候補は帯の分 +14）
- `graph/label-width.ts`（新規）: `labelWidth` を group-layout から分けた（label-place と group-layout が互いを読み込まないため。group-layout からも今までどおり読める）
- `graph/labels.ts`（書き直し）: `toLabelItems`（段の決め方を1か所に。§13.4。1つの点が2つ以上の段なら一番小さい段、段3 は matchOrder の順でグループは人の後、段4・6・7 は多さの多い順 → 入力の順、段5 は labelRoom true が先）、`applyLabelPlacement(cy, args)`（結果で label-hidden・label-above を付け外し。同じなら触らない）、`applyLabelScale(cy)`（`cy.style().update()` と、前の引数での間引きのやり直し）。`labelVisibility`・`isLabelHidden`・`subLabelMinZoom`・`applyLabelVisibility` は消した（§13.8 の読み替え）
- `graph/style.ts`: 名前の `font-size`・`text-margin-y`・`text-background-padding`・`text-max-width` を拡大率で割る関数に（§13.2。z 1 の値はトークンのまま）。7b `node.match`・7c `node.match[?isGroup]`、10a `node.label-above`（`text-valign: top`、間は上向き）を足した。上向きの間はクラスで向きを決める同じ関数にした（照合テストは z 1 の値をトークンと比べるため、負の値をそのまま書くと照合に当たらない）
- `graph/tokens.ts`: §15.4 の8つ（colorMatch・colorMatchStrong・colorMatchBg・matchHalo・matchOutline・labelClearance・groupReach・rescaleThreshold）を足した
- `graph/group-layout.ts`（書き直し）: §14.2 の手順。最初の表示で先に置かれる名前（自分・中心・1次で hidden でないもの。実際に置かれる側の箱。`toLabelItems`＋`placeLabels`）・3周目の内側・R 96・段1〜段6。輪をまたぐかの確かめは消した。目標から1周ずつ外へ調べ、段が決まったら止める（計算の重さのテストは成功）。引数に `{ selfId, centerId }` を足した。`group-elements.ts` は人の `isSelf`・`isCenter`・`degree` から渡す
- `graph/scale.ts`: `closeScale`（§15.3 の 0.05 以下か）・`sameScale`（全体を表示）を足した
- `graph/view-text.ts`: 凡例のスマホの補足を「四角は輪には数えません（メンバーの近くに置きます）」に（§14.6）。凡例の探した候補の項目（`matchLegendText`。0 の方は書かない・図にいない時の文）、キャンバスの読み上げ名の末尾「探した候補は黄色の輪で示しています。」

### 2.2 画面（screens/ ほか）
- 左のペイン `SidePane.tsx`（新規）: `aside.side-pane`・見えない見出し・たたむボタン（PC だけ CSS で出す。`aria-expanded`・`aria-controls`・たたんだ時の title）・`#side-body`（たたむのは PC の配置の時だけ hidden）。スマホの配置になった時にボタンにフォーカスがあれば「相手を探す」の summary へ移す
- 探す `SearchPanel.tsx`・`CandidateList.tsx`（新規）、文言と要求の純関数 `search/view.ts`（新規）、状態 `useSearch.ts`（新規。世代の番号・応答待ちの条件・失敗した条件・最後に成功した条件・`refreshIfShown`・`clear`。件数の読み上げは中の要素を入れ替えて同じ文でも読ませる）、`api/search.ts`（新規）
- 図の一覧（PeopleList）をグラフのペインから左のペインへ移した（FB3-2）。PC の3列（`--pane-left-width` 左、たたんだ時 `--pane-rail-width`）
- `GraphCanvas.tsx`: 候補（`match`）を受け取り、作り直さずに印と名前の間引きだけやり直す。zoom のできごとから 16ms 後に `applyLabelScale`（続けて起きたら待ちを置き直す）。大きさの変化は §15.3（差が 0.05 以下なら `cy.resize()` と真ん中合わせだけ。仮の大きさ 0 で描いていた時はいつも作り直す）。「全体を表示」は縮尺が違えば作り直す
- 脈打ち（FB3-1・T4-1 の B3・B4・T4-3 の B12）: 判定を `useFocusPulse.ts`（新規）に分けた。`useNetworkGraph` の `refreshNetwork` は、どのきっかけでも脈打ちの待ち付きの1つにした（承認・賛成での成立・自動成立・誘いの参加・作った直後・成立のお知らせの「見る」）。待ちの状態は `GraphState.pulseHold` の1か所。後のきっかけが来たら番号が替わり、前の応答は世代で捨てる。待ちの描画を見ないまま応答が届いた時（待ちと応答が1回の描画にまとまった時）は、作り直す前の今見えている図をきっかけの時の図として比べる（この直しで (2a)(7)(8) と UR3-1-23・UR3-1-26 (8) の読み替えが通った）
- MainScreen の分割（T4-1 の B1）: `useSelectionDetail.ts`（選択と詳細）・`useSharedLists.ts`（インターフェースとピアの一覧。作る・探す・誘うで使い回す）・`useDetailConnect.ts`（成功の後の口: 図の取り直し・探し直し・件数）。MainScreen は3つのペインを並べて hook をつなぐだけ（511 行 → 約 360 行）
- 探し直しの口（S2-1-25）: `PeerConnectProps`・`GroupConnectProps`・`RequestList`・`NoticesView` に `onRelationChanged` を足した。自分（ピア）が端の申請だけ探し直す判定は `connections/view.ts` の `involvesMeAsPeer`。メンバーとしての賛否・ピアグループとしての申請では呼ばない
- FB3-3: `voteLines` の終わった申請は「側がグループで accepted・declined → [見出し, 決まった時: 賛成 N・反対 M]、それ以外 []」。お知らせはどの種類でも同じ関数、グループの詳細の「接続の申請」も終わった申請に出す。行の間に空白を置いた（文字として続けて読んだ時につながらないように）
- T4-1 の B2: `viewButtons` に `name`、`NoticeItem.tsx` の `nameFromLabel` を消した
- T4-3 の B14: PC の選択中の行を2行の高さ・`-webkit-line-clamp: 2` に
- CSS: `screens/search.css`（新規。トークンの CSS 変数だけ）、`screens.css`（3列・選択中の行）

### 2.3 判断したこと（仕様に書かれていない所）
1. サブネットの選択肢の GET /peers は、「相手を探す」が開いていて、図の最初の応答（成功・失敗）が届いた後に1回読む（図の要求を先にする）。誘う一覧と同じ状態を使い回す（search.md §9「新しく呼ぶなら1回」）
2. GET /interfaces は「インターフェースで絞る」を初めて開いた時（作る画面と同じ状態を使い回す）
3. 「相手を探す（ピア 3人・ピアグループ 2個）」の件数付きの summary はスマホだけ（search.md §2 の表）
4. 自動の探し直しが、利用者の探すの応答待ちの間に来た時は、利用者の探すとして扱う（「探しています…」を出したまま、件数の文は「見つかりました」）

## 3. 残る失敗と、仕様・テストへの疑義（オーケストレーターへ）

### 3.1 グループの置き方の合格の条件を満たさない（group-layout.test.ts 30件。設計に戻す）
- H5（位置と labelRoom が §14.2 の手順の数え直しと一致）は全キャンバス・全入力で成功している。つまり実装は §14.2 の手順どおりで、手順の結果が §14.5 の合格の条件 (2)(3)(4) を満たさない（§14.5「満たさない時は ui-designer に戻す」）
- 失敗: (2) PC 1280 開・たたむ・PC 1024 たたむ の入力1 で全部が段1 にならない（11件）、(3) PC 1024 開・スマホ 390・375 で段4・段5 が出る（18件）、(4) 実シードの PC 1024 たたむで「防災テックの会」が段2（1件）
- 下の表（§14.5 の計算。この回だけの確かめの計算で、テストと同じ入力。段の数は 段1/段2/段3/段4/段5/段6）

| キャンバス（拡大率） | 入力 | 段1〜6 | 最初の表示で名前が出るグループ | 2次・3次の名前（40人中） | 段3（選んだ時の名前が内側の点に重なる数） |
|---|---|---|---|---|---|
| PC 1280 開 552×450（1） | 5つ／4つ／6つ | 1/2/2/0/0/0・0/2/2/0/0/0・2/1/3/0/0/0 | 1/5・0/4・2/6 | 17・17・18 | 2(2)・2(1)・3(2) |
| 同 | 実シード／＋中心だけ／デモの後 | 0/1/3/0/0/0・1/1/3/0/0/0・0/1/3/0/0/0 | 1/4・2/5・0/4 | 21 | 3(2)・3(2)・3(3) |
| PC 1280 たたむ 828×471（1） | 5つ／4つ／6つ | 4/1/0/0/0/0・3/1/0/0/0/0・4/2/0/0/0/0 | 4/5・3/4・4/6 | 27 | 0 |
| 同 | 実シード／＋中心だけ／デモの後 | 4/0/0/0/0/0・5/0/0/0/0/0・3/1/0/0/0/0 | 4/4・5/5・3/4 | 29 | 0 |
| PC 1024 たたむ 626×441（1） | 5つ／4つ／6つ | 2/2/0/1/0/0・1/2/0/1/0/0・2/3/0/1/0/0 | 3/5・2/4・3/6 | 22 | 0 |
| 同 | 実シード／＋中心だけ／デモの後 | 0/4/0/0/0/0・1/4/0/0/0/0・0/4/0/0/0/0 | 1/4・2/5・1/4 | 21 | 0 |
| PC 1024 開 398×370（0.96） | 5つ／4つ／6つ | 0/0/1/2/2/0・0/0/0/3/1/0・0/0/1/2/3/0 | 0 | 3 | 1(0)・0・1(1) |
| 同 | 実シード／＋中心だけ／デモの後 | 0/0/2/0/2/0・0/0/2/0/3/0・0/0/2/0/2/0 | 0 | 5 | 2(1)・2(1)・2(1) |
| スマホ 390×388（1） | 5つ／4つ／6つ | 0/0/1/2/2/0・0/0/0/3/1/0・0/0/1/2/3/0 | 0 | 3 | 1(0)・0・1(1) |
| 同 | 実シード／＋中心だけ／デモの後 | 0/0/1/1/2/0・0/0/1/1/3/0・0/0/1/1/2/0 | 0 | 6 | 1(1)・1(1)・1(0) |
| スマホ 375×373（0.97） | 5つ／4つ／6つ | 0/0/1/2/2/0・0/0/0/3/1/0・0/0/1/2/3/0 | 0 | 2 | 1(0)・0・1(1) |
| 同 | 実シード／＋中心だけ／デモの後 | 0/0/1/0/3/0・0/0/1/0/4/0・0/0/0/1/3/0 | 0 | 5 | 1(0)・1(0)・0 |
| スマホ 320×318（0.81） | 5つ／4つ／6つ | 0/0/5/0/0/0・0/0/4/0/0/0・0/0/4/1/1/0 | 0 | 1 | 5(5)・4(4)・4(4) |
| 同 | 実シード／＋中心だけ／デモの後 | 0/0/2/1/1/0・0/0/2/1/2/0・0/0/0/1/3/0 | 0 | 2 | 2(2)・2(2)・0 |

- 段6 はどこにも無い（H1 は成功）。「段1 なのに最初の表示で名前が隠れる」は 0（合格の条件 (5) は満たす）。上に出た 1次の名前は PC 開 3〜4人・たたむ 2人・スマホ 0人
- 狭いキャンバス（スマホ・PC 1024 開）で段4・段5 が多い。3次のメンバーだけのグループ（例 まちの実証実験ラボ）は目標が3周目の線の上にあり、3周目の内側で R 96 以内・人の点と重ならない所が無い。段5 は中心の近くに置かれ、1次の名前の場所をふさぐ（下の §4 の実機の数）
- 段3 の数（ユーザー決定「近さを優先」の記録）: スマホ 390×388 で 0〜1個、375×373 で 0〜1個、PC 1024 開で 0〜2個。ただし段3 より段4・段5 の方が多いので、サイクル2 の見直しは段3 より先に段4・段5 の扱い（R・3周目の内側の条件・避ける物）を ui-designer が決める必要がある
- もう1件（App ではなく同じファイル）: 「PC 1024 開 398×370・実シード＋中心だけ — H2・H3・H7」は、段4 の「子どもの居場所づくり」と、後から段5 で置かれた「確認の会」の四角が重なる。段5 は重なりを許す段なので手順どおりだが、テストの H2 は段1〜段4 のグループを、後から置いた段5 のグループとも比べている（§14.4 の H2「ほかのグループの点」をどこまで含むかの読み方の違い）。段5 が無くなれば消える

### 3.2 label-tiers.test.ts の4件（テストの作りの誤りと考える）
- `makeCy` が Cytoscape.js を `headless: true` で作り、`layout` を渡していない。描画なしの Cytoscape.js は既定の `null` レイアウトを走らせ、要素に書いた `position` を捨ててすべての点を (0, 0) に置く（この回の確かめで `cytoscape({ headless: true, elements: [{ …, position: { x: 10, y: 20 } }] })` の位置が (0, 0) になることと、Cytoscape.js の本体の初期化で headless の時の既定が `null` であることを見た）。そのためどの点の名前も重なり、段3 以上はすべて隠れる
- 直し方の案（tester）: `makeCy` の設定に `layout: { name: 'preset' }` を足す。label-scale・label-overlap-s4・match の各テストも同じ作りで、位置が (0, 0) のまま通っている（label-overlap-s4 は名前がほぼすべて隠れて重なりが無いために通る。位置の性質を確かめられていない）ので、同じ直しを勧める

### 3.3 view-text.test.ts の1件（読み替えの漏れ）
- 「PG-6: グループがいる時…group-note は「四角は輪には数えません（置き場所は近さを表しません）」」が古い文のまま。graph-style.md §14.6 と App.graph-groups.test.tsx（読み替え済み）は「（メンバーの近くに置きます）」。実装は仕様に合わせた

### 3.4 App.connect-group.test.tsx の1件（読み替えの漏れ）
- 「PG-7: 賛成で accepted → …」が、成立した項目に `/賛成 \d・反対 \d/` が出ないことを確かめている。FB3-3-20（notifications.md §9.1「グループの詳細の終わった申請も同じ2行」）では「決まった時: 賛成 2・反対 0」が出るので当たる。FB3-3 に合わせて「（メンバー N人）を出さない」などに読み替えが要る

### 3.5 GET /peers の回数のテスト6件と S2-1-20 のサブネットのテストの食い違い
- S2-1-20 のテスト（App.search「サブネットの選択肢は…」ほか4件）は、操作なしで画面を出した後にサブネットの選択肢（GET /peers の結果）が出ることを求める
- 既存のテストは、画面を出した後・ログインの後に GET /peers を呼ばないことを求める: App.login「GET /me が 200 なら…」（`callsOf(PATH.peers)` が 0）、App.group-create「作った直後…GET /peers は1回だけ」2件（画面を出した直後が 0）、App.group-detail「開くと GET /peers を呼び」（誘う一覧を開いた時に回数が増える）、App.strict-mode 2件（ログインの後に GET /peers を呼ばない・作った直後の回数が 1）
- 両方を同時に満たすには、時間を空けて読む（テストの見る時より後に読む）しかなく、それはテストの意図を隠すだけなので行わなかった。今の実装は「相手を探すが開いていて、図の最初の応答が届いた後に1回（誘う一覧と同じ状態を使い回す）」。App.group-create の1件は、図の応答と回数を見る時の前後で通ることがある（3回目の実行で通った）
- 決めてほしいこと: (a) 既存の6件を「探す欄のサブネットの1回を含めて、重ならない」に読み替える（推奨。仕様 search.md §2・§9 どおり）、(b) サブネットは選ぶ欄を開いた時・フォーカスした時に読む形に仕様を変え、S2-1-20 のテストを読み替える

### 3.6 テストの時間の具合（報告のみ。今は通っている）
- App.side-pane「図を拡大・移動した後に図の一覧を開く・閉じる」は、`openMain()` が中心の見出しだけを待ち、図（network）の応答を待たずに拡大している。調べる途中で一度、拡大の後に network の応答が届いて最初の表示に戻り失敗した（ログを足して確かめた。3回の実行ではどれも成功）。`personNodes(latestCy()).length` を待ってから拡大すると確実

## 4. 実機の確認（http://localhost:5173。headless の Chrome をこの回だけの確かめ用のスクリプトで操作）
- 写真: `docs/sprints/img/sprint-4-C1-dev-pc-1-initial.png`（PC 1280×800 最初の表示）・`pc-2-search.png`（「防災」で探した後。黄色の輪）・`pc-3-selected.png`（候補 森 由美 を選ぶ）・`pc-4-requested.png`（詳細から申請 → 探し直しで行に「申請中」）・`pc-5-collapsed.png`（左をたたむ）・`pc-6-zoom2.png`（たたんで拡大率 2）・`sp-1-initial.png`（スマホ 390×844）・`sp-2-search-list.png`（スマホで探した結果）・`sp-3-search-graph.png`（スマホの図）
- 申請は確かめの後に取り消した（行の札が消えることも見た。データは元のまま）
- 図の中の数（`.graph-canvas` の Cytoscape.js から読んだ）

| 画面 | 拡大率 | 名前が出ている人 | 名前が出ているグループ | 上に出た名前 |
|---|---|---|---|---|
| PC 1280 左を開く（約 552×450） | 1 | 30/48 | 1/4 | 12 |
| PC 1280 左をたたむ | 1 | 38/48 | 4/4 | 14 |
| PC 1280 左をたたむ | 2 | 48/48 | 4/4 | 0 |
| スマホ 390×844 | 1 | 9/48 | 0/4 | 4 |

- 気づいたこと（デザインの判断が要る）: スマホの最初の表示で 1次の名前が7人中の一部しか出ない（graph-style.md §13.7 の見込みは「自分・1次（今と同じ）」）。1次の名前（段4）は点とも重ならない所にしか出ない決まりで、スマホの1周目と2周目の間（約 33）では2次の点にかかりやすいことと、段4・段5 のグループの四角が中心の近くに来ることが重なっている。§3.1 の設計の見直しと一緒に ui-designer に見てほしい
- 黄色の輪・凡例「黄色の輪: 探した候補（図に 5人）」・図にいない候補（6人中1人）・候補の名前の黄色の背景・左のペインのたたむ／開く・スマホの縦の並び（探す・一覧 → 図 → 詳細）は意図どおりに見えた

## 5. 変更したファイル
- 新規: `packages/web/src/api/search.ts`、`packages/web/src/graph/label-place.ts`、`packages/web/src/graph/label-width.ts`、`packages/web/src/graph/match.ts`、`packages/web/src/search/view.ts`、`packages/web/src/screens/CandidateList.tsx`、`packages/web/src/screens/SearchPanel.tsx`、`packages/web/src/screens/SidePane.tsx`、`packages/web/src/screens/search.css`、`packages/web/src/screens/useDetailConnect.ts`、`packages/web/src/screens/useFocusPulse.ts`、`packages/web/src/screens/useSearch.ts`、`packages/web/src/screens/useSelectionDetail.ts`、`packages/web/src/screens/useSharedLists.ts`
- 変更: `packages/web/src/App.tsx`（search.css の読み込み）、`connections/view.ts`、`graph/group-elements.ts`、`graph/group-layout.ts`、`graph/labels.ts`、`graph/scale.ts`、`graph/style.ts`、`graph/tokens.ts`、`graph/view-text.ts`、`notifications/view.ts`、`screens/GraphCanvas.tsx`、`screens/GraphPane.tsx`、`screens/GroupDetailView.tsx`、`screens/MainScreen.tsx`、`screens/NoticeItem.tsx`、`screens/NoticesView.tsx`、`screens/PeerDetailView.tsx`、`screens/connect/PeerConnectSection.tsx`、`screens/connect/RequestList.tsx`、`screens/screens.css`、`screens/useNetworkGraph.ts`
- 写真: `docs/sprints/img/sprint-4-C1-dev-*.png`（9枚）
- テスト・仕様・packages/api・packages/shared は変えていない。確かめ用の一時のテストファイル（§3.1 の計算と §3.2 の位置の確かめ）は実行後に消した

## 6. 残課題
- §3 の判断（設計の見直し、テストの直し・読み替え）
- 動作確認（tester）の時の数え方は確認手順書のとおり（Cytoscape.js は `.graph-canvas` の `_cyreg.cy` から読める）
