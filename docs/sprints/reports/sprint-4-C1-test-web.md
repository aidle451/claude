# Sprint 4 サイクル1 テスト設計（web）報告

- 担当: tester（モードA。web の分。api・shared は別の tester）
- 対象: sprint-4.md の画面に関わる受入条件（S2-1-20〜S2-1-26、S2-2-20〜S2-2-25、S2-4-20〜S2-4-23、FB2-7-20、FB3-1-20、FB3-2-20・FB3-2-21、FB3-3-20、T4-1-02、T4-2-01・T4-2-02、T4-3-20・T4-3-21）と、読み替えの表の web の分。手動の手順書 `docs/sprints/sprint-4-checklist.md` の「2. 画面の手順」
- 前のセッションの途中の成果（App.search・App.search-sp・test/css-rules・test/search-screen、test/fake-api・test/screen の変更）は中身を確かめて使い、続きを書いた。packages/api・packages/shared・実装のファイルは触っていない。コミットはしていない
- API の型は `@scb/shared` の生成物（`components['schemas']['SearchResult']` など。openapi.d.ts は生成済み）を使った

## 1. 実行したコマンドと結果

| コマンド | 結果 |
|---|---|
| `docker compose exec -T web npx vitest run`（テスト前の基準。作業の前） | 63 ファイル・1164 件すべて成功 |
| `docker compose exec -T web npx vitest run`（作業の後） | 76 ファイル・1112 件のうち 成功 974・失敗 138。ほかに4ファイルは実装のモジュールが無いため読み込めない（下の表） |
| └ 新しいテスト（App.search・search-sp・search-refresh・search-match・side-pane・pulse-s4・notifications-s4、graph/label-scale・style-s4、notifications/view-s4、screens/layout-css-s4） | 成功 17・失敗 121 |
| └ 既存のファイル | 成功 957・失敗 17（すべて読み替えたテストと、既存のファイルに足した FB3-3-20 の新しいテスト。§3） |
| `docker compose exec -T web npm run typecheck` | 誤り4件（どれも実装が無いことによる。§4） |
| `docker compose exec -T web npm run lint` | 成功（0件） |
| `docker compose exec -T web npm run format:check` | 成功 |

- 「新しいテスト以外は全件成功（読み替えたテストを除く）」: 満たす。既存の失敗 17 件は §3 の読み替え（10件）と、既存のファイル `connections/view.test.ts` に足した FB3-3-20 の新しいテスト（6件）と同じファイルの読み替え（1件）だけ
- 読み込めない4ファイル（実装の `graph/label-place.ts`・`graph/match.ts` が無い）: `graph/group-layout.test.ts`・`graph/label-overlap-s4.test.ts`・`graph/label-place.test.ts`・`graph/match.test.ts`。group-layout.test.ts は読み替えで書き直したため、残した labelWidth・計算の重さのテストも実装ができるまで動かない（§3 の注）

### 新しいテストで、いま成功しているもの（17件。回帰として残す）
- 今の実装でも満たしているため成功: FB3-1-20 (2b)(3)(4)(6)(9)、T4-2-01（グループを注目にした「見る」）、T4-2-02 の中心の切り替えの場合、T4-1-02 の画面の2件、FB3-3-20 の「側がピア」、FB3-2-20 の脈打ちが続く・幅 300px で作り直す、S2-1-24 のたたむボタン（要素が無い）、style-s4 の3件（色が注目の線と違う・注目の線の規則・拡大率1の名前の大きさ）、layout-css-s4 のスマホの選択中の行
- 実装の後も成功し続けることを確かめる（受入条件の「変わらない」「今のまま」の部分）

## 2. 失敗の要因の推定（新しいテスト）
| ファイル | 失敗 | 要因（期待どおり） |
|---|---|---|
| App.search.test.tsx | 35 | 左のペイン `aside.side-pane`・`form[role=search]`・`#search-q` などの探す欄が無い（S2-1-20〜S2-1-23・S2-1-26） |
| App.search-sp.test.tsx | 7 | 同上（スマホの折りたたみ・「図で見る」・「詳細へ移動」） |
| App.search-refresh.test.tsx | 13 | 探す欄が無い。自動の探し直し（`refreshIfShown`）が無い |
| App.search-match.test.tsx | 21 | 探す欄・クラス `match`・「図にいません」・凡例の候補の項目が無い |
| App.side-pane.test.tsx | 8 | 図の一覧がグラフのペインにある。たたむボタンが無い。高さ 22px の変化・一覧の開閉で作り直して拡大率が 1 に戻る（FB3-2）。zoom のできごとの後に名前の大きさが 6 にならない（S2-4-23） |
| App.pulse-s4.test.tsx | 6 | 承認・賛成・誘いの参加・詳細からの承認の取り直しで、注目の線が増えても脈打たない（「見る」だけ。FB3-1-20 (1)(2a)(5)(7)(8)、T4-2-02） |
| App.notifications-s4.test.tsx | 5 | 終わった申請に見出しだけが出る（「決まった時: …」が無い。cancelled でも見出しが残る） |
| graph/label-scale.test.ts | 6 | `applyLabelScale`・`applyLabelPlacement`・`node.label-above` が無い |
| graph/style-s4.test.ts | 13 | `GRAPH_TOKENS` に §15.4 の8つが無い。`node.match`・`node.match[?isGroup]`・`node.label-above` の規則が無い |
| notifications/view-s4.test.ts | 2 | `viewButtons` に `name` が無い（B2） |
| screens/layout-css-s4.test.ts | 5 | PC の選択中の行が1行固定（nowrap）。たたむ帯・ボタン・目的の2行の CSS が無い |
| connections/view.test.ts（FB3-3-20 の6件） | 6 | `voteLines` が終わった申請に見出しだけを返す |
| 読み込めない4ファイル | — | `graph/label-place.ts`（`placeLabels`）・`graph/match.ts`（`applyMatch`）が無い |

## 3. 読み替えたテスト（sprint-4.md の読み替えの表）
| 読み替えの表の行 | ファイル・テスト | 何を替えたか | いまの結果 |
|---|---|---|---|
| UR3-1-23 | App.graph-s3.test.tsx「同じ注目の点のまま図を静かに取り直して…注目の線の組が増えた時は is-pulse が付く」 | 付かない → 付く（FB3-1-20） | 失敗（実装待ち） |
| UR3-1-26 (8) | App.notice-view-redraw.test.tsx「「見る」以外の取り直し…でも…線が増えたら3回脈打つ」 | 付かない → 3回 | 失敗 |
| UR3-1-30 (4) | App.graph-s3.test.tsx の選択中の行の title のテスト | 名前だけ「2行まで」に（期待は title のまま）。CSS は screens/layout-css-s4.test.ts（T4-3-20） | 成功 |
| S1・PG・PG-7 の名前の出方 | graph/labels.test.ts | 消した（`labelVisibility`・`isLabelHidden`・`subLabelMinZoom` の11件。表で「消してよい」）。代わりに label-place・label-scale・label-overlap-s4 | — |
| 同上 | App.graph.test.tsx の describe「名前の出し分け（T1-5-07 (3)）」4件 | 「2次・3次が label-hidden」→「自分・中心・選んだ点が出る、0.5 未満は選んだ点だけ、出ている名前が重ならない、輪の目安は隠さない」 | 3件失敗・1件成功 |
| 同上 | App.graph-resize.test.tsx「作り直した後の名前の出し分け…」・「全体を表示…名前の出し分けも戻る」 | 前者は「自分の名前が出て重ならない」に。後者は拡大率 0.6 → 0.4（0.5 未満で全員隠れる）に | 1件失敗（前者）・1件成功 |
| 同上 | graph/group-elements.test.ts | describe「グループの名前の出し分け」（applyLabelVisibility の5件）を消した。labelRoom のテストは「PC で true、スマホは真偽」に | 成功 |
| 同上 | graph/style.test.ts | トークンの照合で、値が関数なら拡大率 1 の値で照らす。`underlay-padding` を大きさの一覧に足した（T1-5-01 の行も兼ねる） | 成功 |
| 同上 | graph/label-overlap.test.ts | 位置の計算のテストはそのまま（間引きの前の位置の性質として成り立つ）。間引きの後の S2-4-21 は label-overlap-s4.test.ts に分けた | 成功 |
| PG-6-24・PG-7-38（置き方） | graph/group-layout.test.ts | 書き直し。G1〜G9・段 (A)(B)・PG-7-38 の数え直しを、§14 の H1〜H8・§14.5 の入力とキャンバス（FB2-7-20）と §16（T4-3-21）に替えた。labelWidth・計算の重さ（時間）は残した | 読み込めない |
| 同上 | graph/group-layout-cost.test.ts | 呼び出しに人の degree と `{ selfId, centerId }` を足した（期待は変えない） | 成功 |
| スマホの凡例の補足 | App.graph-groups.test.tsx の `GROUP_NOTE` | 「（置き場所は近さを表しません）」→「（メンバーの近くに置きます）」 | 失敗 |
| 終わった申請の賛否 | connections/view.test.ts「終わった申請…は数を出さない」 | 「（メンバー N人）・あと・あなたの賛否の行を出さない」に（見出しだけを返すことを前提にしない） | 失敗（あなたの賛否の行が出る） |
| 同上 | App.notifications-vote-line.test.tsx | 確かめた結果、終わった申請に「あなたの賛否」が無いことだけを見ていて FB3-3-20 と食い違わないので、替えていない | 成功 |
| 図の一覧の置き場所 | test/screen.ts の `peopleList()` | グラフのペインの中 → 文書の中から探す（取り込み先の変更だけ） | — |
| T4-1 の B2（「見る」の形） | notifications/view-s3.test.ts の viewButtons の3件 | 期待の要素に `name` を足した（notifications.md §9.3） | 失敗 |
| トークンの照合（T1-5-01） | graph/style.test.ts（上）・graph/style-s4.test.ts（新しい8つ） | — | — |
| 仕様の版（0.4.0 → 0.5.0） | web に該当のテストは無い | — | — |
| T1-4-01 | web に無い | — | — |

## 4. 型チェックの誤り（実装が無いことによるもの）
| ファイル | 誤り |
|---|---|
| src/graph/group-layout.test.ts(19) | TS2307 `./label-place` が無い |
| src/graph/label-overlap-s4.test.ts(10) | TS2307 `./match` が無い |
| src/graph/label-place.test.ts(11) | TS2307 `./label-place` が無い |
| src/graph/match.test.ts(12) | TS2307 `./match` が無い |
- ほかの新しい関数（`applyLabelScale`・`applyLabelPlacement`・`groupPositions` の6つ目の引数・`noticeView` の `name`）は、テストの中で型を書いて呼んでいるので型の誤りにならない（実装の後は形が合うか実行で分かる）

## 5. このテストで決めた関数・要素の形（developer へ）
仕様の「例」の名前を、そのまま契約にした。違う形にする時はオーケストレーター経由でテストの直しを依頼してほしい
- `graph/match.ts`: `applyMatch(cy, peerIds: ReadonlySet<string>, groupIds: ReadonlySet<string>, selfId: string): void`
- `graph/label-place.ts`: `placeLabels(items: LabelItem[], zoom): Map<id, 'below' | 'above' | 'hidden'>`。`LabelItem = { id, x, y, size, label, tier: 0〜7, order, halo }`
- `graph/labels.ts`: `applyLabelPlacement(cy, { selectedId, selfId, centerId, peerMatch, groupMatch, matchOrder })`、`applyLabelScale(cy)`（1引数で呼べること）
- `graph/group-layout.ts`: `groupPositions(groups, lines, persons, scale, canvas, { selfId, centerId })`。persons の要素に `degree` を足した（段4 の中の順）。戻り値は今と同じ
- スタイル: 名前の `font-size`・`text-margin-y` などを拡大率の関数にする時は `(ele) => … ele.cy().zoom()` の形（テストは `{ cy: () => ({ zoom: () => 1 }), data }` を渡して読む）
- `noticeView(...).viewButtons`: `{ kind, id, name, label }[]`
- 画面の要素: `aside.side-pane[aria-labelledby=side-title]`・`#side-title`・`#side-body`・`.side-pane__toggle`（`aria-expanded`・`aria-controls="side-body"`・開いた時の名前「探す・一覧をたたむ」、たたんだ時の title「探す・一覧を開く」）、`h2#search-title`、`form[role=search][aria-labelledby=search-title]`、`#search-q`・`#search-subnet`、`#search-results-title[tabindex=-1]`、`.search-summary[role=status]`・`.search-condition`、`button.candidate-option[data-kind=peer|group]`（選んだ行の li に「詳細へ移動」のリンク）、グループの行の `aria-label`・`aria-describedby`、スマホの「図で見る」（`a[href="#graph-center-title"]`、PC は要素なしか `.search-jump` を PC の CSS で display: none）、`.side-pane__toggle` はスマホの配置では要素なしか CSS で display: none（search.md §1.4 は CSS で隠す）
- 探すの要求は `GET /api/v1/search` のクエリを URLSearchParams で読んで比べる（`+` か `%20` かは問わない）

## 6. 受入条件 ↔ テストの対応
| 受入条件 | テスト（ファイル） |
|---|---|
| S2-1-20 | App.search.test.tsx「探す欄」11件 |
| S2-1-21 | App.search.test.tsx「候補の一覧」10件＋末尾1件、screens/layout-css-s4（目的の2行） |
| S2-1-22 | App.search.test.tsx「候補を選ぶ」4件 |
| S2-1-23 | App.search.test.tsx「読み込み中・失敗・応答の順」7件 |
| S2-1-24 | App.search-sp.test.tsx 8件 |
| S2-1-25 | App.search-refresh.test.tsx 13件（(1)〜(7)） |
| S2-1-26 | App.search.test.tsx「結果を消す」2件、App.search-refresh（結果を消した後に呼ばない） |
| S2-2-20 | graph/match.test.ts 5件 |
| S2-2-21 | graph/style-s4.test.ts（トークン8・コントラスト・色・7b・7c・並び・8c〜8e） |
| S2-2-22 | App.search-match.test.tsx「図の上の強調」7件 |
| S2-2-23 | App.search-match.test.tsx「図にいない候補」5件 |
| S2-2-24 | graph/match.test.ts 2件、App.search-match.test.tsx 2件 |
| S2-2-25 | App.search-match.test.tsx「凡例」7件 |
| S2-4-20 | graph/label-place.test.ts 15件、App.graph.test.tsx（読み替え4件）、label-scale の 0.5 の1件 |
| S2-4-21 | graph/label-overlap-s4.test.ts（6キャンバス×グループ4・6） |
| S2-4-22 | graph/label-scale.test.ts 2件、App.side-pane.test.tsx 1件 |
| S2-4-23 | graph/label-scale.test.ts 3件、graph/style-s4.test.ts 2件、App.side-pane.test.tsx（フレームを進めた後の 6） |
| FB2-7-20 | graph/group-layout.test.ts（7キャンバス×6入力の H1〜H8・(2)(3)、合格の条件 (4)、大きさ 0） |
| FB3-1-20 | App.pulse-s4.test.tsx (1)(2a)(2b)(3)(4)(5)(6)(7)(8)(9) |
| FB3-2-20 | App.side-pane.test.tsx 5件 |
| FB3-2-21 | App.side-pane.test.tsx 4件、screens/layout-css-s4.test.ts 2件 |
| FB3-3-20 | connections/view.test.ts 6件、App.notifications-s4.test.tsx 6件 |
| T4-1-01 | このテスト一式（実装の後に全件・型・Lint・整形で確かめる）と §3 の一覧 |
| T4-1-02 | notifications/view-s4.test.ts 2件、App.notifications-s4.test.tsx 2件 |
| T4-2-01 | App.pulse-s4.test.tsx 1件 |
| T4-2-02 | App.pulse-s4.test.tsx 2件（FB3-1-20 (5) と合わせる） |
| T4-3-20 | screens/layout-css-s4.test.ts 3件、App.graph-s3.test.tsx の title |
| T4-3-21 | graph/group-layout.test.ts 4件（2キャンバス×2形） |
| 手動（S2-1-30・S2-2-30・S2-4-30・FB2-7-30・FB3-1-30・FB3-2-30・FB3-3-30・T4-1-03・T4-2-03） | sprint-4-checklist.md「2. 画面の手順」W130〜W730・W103 |
- 未カバー: なし。ただし次は自動で見られる範囲が限られる: S2-1-20 の Tab の順（search.md §8）は既存の App.keyboard のテストが Tab で一覧に届くことだけを見る（新しい Tab の順の全体は手動 W130 で見る）

## 7. テスト用の部品（追加・変更）
- 追加: `src/test/search-screen.ts`（探すの応答の作り物・画面の部品）、`src/test/css-rules.ts`（CSS の規則の読み取り。layout-css.test.ts と同じ読み方）、`src/test/label-boxes.ts`（§13.3 の箱を実装と別に計算）
- 変更: `src/test/fake-api.ts`（クエリを除いたパスで応答を決める `onPath`・`callsOfPath`・`queryOf`、幅を後から替えられる `stubSwitchableMatchMedia`）、`src/test/screen.ts`（`peopleList()` の探す場所）

## 8. 仕様について気づいたこと（報告のみ）
1. search.md §1.4 はスマホの配置でたたむボタンを「CSS で隠す」、FB3-2-21 は「たたむボタンは出ない」。jsdom は CSS を当てないので、画面のテストは「要素が無いか、スマホの CSS で display: none」のどちらでも通る形にした
2. groupPositions の名前の箱（§14.2 の 2・3 と段1・段2 の判定）の大きさに拡大率をかけるかが §14.2 に書かれていない（§13.3 は ÷ z）。テストの数え直しは ÷ z（最初の表示の拡大率）で行い、位置の一致（H5）は拡大率が 1 のキャンバスだけで比べた。拡大率が 1 でない 398×370・320×318 は段と性質だけを確かめる
3. FB2-7-20 (3) の「選んだ時の名前が中心・自分・1次の点と名前の箱と重ならない」は、段3 のグループには §14.2 で守られない（段1・段2 だけ）。テストは受入条件どおり全部のグループで確かめるので、段3 が出ると失敗する。その時は ui-designer の判断が要る
4. FB3-1-20 (9)（作った後）は、作ったグループが選ばれて注目の点が替わるので、今の実装でも3回脈打つ（成功）。「線が増えたから」脈打つことは (1)(8) で確かめている
