# Sprint 4 サイクル1 テスト設計レビュー

- 担当: reviewer（読み取り専用。テスト・仕様のファイルは変えていない）
- 対象: コミット df87036 で足したテスト（packages/api・packages/shared・packages/web の `*.test.ts(x)` と `src/test/` の補助）と `docs/sprints/sprint-4-checklist.md`
- 参照: `docs/sprints/sprint-4.md`（受入条件57件）、`spec/openapi.yaml` 0.5.0、ADR 0011、`docs/design/network.md` §12、`docs/design/ui/search.md`・`graph-style.md` §12〜§16、テスト設計の報告 `sprint-4-C1-test-api.md`・`sprint-4-C1-test-web.md`
- 注: レビュー中、作業ツリーで `docs/design/ui/graph-style.md` が ui-designer により直されている途中だった（§13.4 段0 の側の (c)(d)、`LabelItem.inner`、§13.8 (8) の追加。未コミット）。その内容も踏まえて書いた
- 再現の確かめ: 実装が無いため vitest は回していない。重大1件は、テストと同じ乱数の作り方・箱の式で node の1行スクリプト（ファイルは作っていない）を回して数を確かめた

件数: 重大 1／要修正 9／提案 8

---

## 指摘（重大度順）

### [重大] packages/web/src/test/label-boxes.ts:64-67（`overlapsOf`）と packages/web/src/graph/label-place.test.ts:108-116 — 「必ず出す名前」と点の重なりまで失敗にしていて、仕様どおりの実装では通らない
- 内容: `overlapsOf` は、名前と点の重なりを除くのが「両方とも段0〜2」の時だけ。ところが仕様（graph-style.md §13.4）では、段0 は「どの拡大率でも必ず出す。上下どちらも点にかかる時は下」、段1・2 も「拡大率 0.5 以上では必ず出す。どちらも空いていなければ下」。つまり段0〜2 の名前が段3〜7 の点にかかるのは、仕様で許された動き。テストはそれを重なりとして失敗にする
- 失敗シナリオ: label-place.test.ts の (1) と同じ入力（mulberry32、35点、400×300 の範囲、大きさ 20〜60）で、段0 の名前が上下どちらも別の点にかかる種の数を数えた。40 通りのうち、拡大率 0.5 で 33、1 で 28、3 で 21。段1・2 の名前（全80個）がどちらも塞がれるのは 0.5 で 70 個、1 で 59 個。正しい実装でも、どの拡大率のテストもほぼ必ず失敗する。developer がテストを通そうとすると、段0 の名前を隠す（仕様違反）方向に引っ張られる
- 同じ根の所: `label-overlap-s4.test.ts:115`（S2-4-21。受入条件は「出ている名前の箱どうしが重ならない」で、名前と点は含まない）、`App.graph.test.tsx` の読み替えの `noOverlap()`、`App.graph-resize.test.tsx` の読み替え（jsdom はキャンバスが 0×0 で縮尺 0.39 になり、「あなた（…）」の名前が1次の点にかかりやすい）
- 修正の方向性: `overlapsOf` で、名前の持ち主が段0〜2（`always`）の時は「名前と点」を見ない（名前どうしも、段0〜2 どうしは今のまま除く）。そのうえで、ui-designer が今入れている §13.8 (8)（段0 は内側の点にかからない側を選ぶ）は、別の決めた入力のテストで確かめる。仕様側も §13.8 (1) を「段3〜7 の名前について、名前どうし・名前と点が重ならない。段0〜2 の名前は名前どうしだけ」と書き直すのがよい（今の書き方「段0〜2 どうしを除く」は、テストの読み方の方に読める）

### [要修正] packages/web/src/App.search.test.tsx:251-254 — 「あなたから3次」の確かめが「あなたから3次より遠い」でも通る
- 失敗シナリオ: `hop: 3` を `null` と同じに扱い「あなたから3次より遠い」と出す誤った実装でも、`toContain('あなたから3次')` は通る
- 修正の方向性: 高橋 四郎の行は `not.toContain('より遠い')` を足す（または行の何次かの部分の要素の文字をちょうどで比べる）

### [要修正] packages/web/src/App.search.test.tsx:276 — 目的の「改行は空白」が確かめられていない
- 内容: `text()`（test/screen.ts:120）は `\s+` を空白1つにまとめるので、実装が改行をそのまま入れても、`<br>` で2行にしても、同じ文字列になって通る
- 修正の方向性: 目的の要素の `textContent` をそのまま読み、`\n` を含まないことを確かめる（読み上げ用の全文は aria-describedby の先で `二行目` を含むことを見る今の確かめのまま）

### [要修正] App.search.test.tsx:554-577・605-624 — 古い応答・「結果を消す」の後の応答で、図の強調（`match`）が替わらないことを見ていない
- 受入条件: S2-1-23「前の応答が後から届いても一覧・強調・読み上げを替えない」、S2-1-26「後から応答が届いても一覧・件数・条件の行・図の `match` は戻らない（0個のまま）」
- 失敗シナリオ: 一覧の状態は世代で守っているが、図の強調だけは応答ごとに `applyMatch` する実装（一覧と強調の更新の口が別）だと、古い応答で `match` が付き直る。今のテストは一覧・件数・条件の行しか見ないので通る
- 修正の方向性: 2つのテストの終わりに `matchIds(latestCy())` を足す（S2-1-23 は後の応答 RESULT_B の候補だけ、S2-1-26 は `[]`）。App.search-match.test.tsx に置いてもよい

### [要修正] packages/web/src/App.search-refresh.test.tsx:190-270 — S2-1-25 (3)(4) の操作の一部が無い
- 受入条件 (3) は「お知らせから辞退・詳細から申請・取り消し、グループの詳細から接続の申請・取り消し」。グループの詳細からの**取り消し**のテストが無い。(4) は「賛成・反対した時」で、**反対**のテストが無い
- 失敗シナリオ: グループの申請の取り消しの後に探し直しを呼び忘れた実装、反対の後にだけ誤って探し直す実装が通る
- 修正の方向性: 237 行のテストに続けて「申請を取り消す」→ 1回増える、を足す。260 行のテストを賛成・反対の2通りにする

### [要修正] S2-4-20 の「段を決める部分」が、どのテストでも確かめられていない
- 内容: `placeLabels` は段（`tier`）と段の中の順（`order`）を入力でもらうので、label-place.test.ts は「段をどう決めるか」を見ない。受入条件 S2-4-20 の次の3つは `applyLabelPlacement`（または §13.5 の `toLabelItems`）の仕事だが、label-scale.test.ts・label-overlap-s4.test.ts・App.graph.test.tsx のどこにも当たるテストが無い（grep で `labelRoom`・`matchOrder`・「一番小さい段」を確かめた）
  1. 1つの点が2つ以上の段に当たる時は一番小さい段（選んでいる候補 → 段0、候補の中心 → 段2、1次の候補 → 段3）
  2. 段3 の中は探した順（`matchOrder`）
  3. 段5 の中は `labelRoom` true のグループが先
- 失敗シナリオ: 候補の中心を段3 にしてしまう（拡大率 0.5 以上でも隠れうる）、`labelRoom` を順に使わない（§14.3 の「場所取りしたグループの名前がたいてい出る」が崩れる）実装が通る
- 修正の方向性: 描画なしの Cytoscape.js に小さな図を入れ、名前の場所を争う配置にして `applyLabelPlacement` の結果の `label-hidden` で確かめる（例: 候補の中心と1次の人の名前が同じ所を争う → 中心が出る。`labelRoom` true と false の2グループが同じ所を争う → true が出る。`matchOrder` を逆にすると出る候補が入れ替わる）。純関数 `toLabelItems` を作る契約にするなら、その出力の `tier`・`order` を直接見てもよい

### [要修正] packages/web/src/graph/label-place.test.ts — ui-designer が今足している §13.8 (8)（段0 の側の (c)(d)、`inner`）のテストが無い
- 内容: 作業ツリーの graph-style.md に §13.8 (8)「(a) 下が inner の点・上が inner でない点にかかる → above (b) 逆 → below (c) 上下とも inner → below (d) inner を書かない入力は false」が足されている。テストの `Item` 型にも `inner` が無い
- 修正の方向性: 仕様がコミットされたら、(8) の (a)〜(c) を決めた入力の3件で足す（重大の指摘の直しと一緒に）

### [要修正] packages/web/src/graph/group-layout.test.ts:484-498 — FB2-7-20 (3) と §14 の段3 が食い違う（web の報告 §8 の 3。どちらを直すかの意見）
- 内容: テストは受入条件どおり、狭いキャンバス（398×370・390×388・375×373）で**全部のグループ**について「選んだ時の名前（下か上）が中心・自分・1次の点と名前の箱と重ならない」を求める。一方 §14.2 の段3（目標から 96 以内・四角だけ空いている）はこの条件を守らないし、§14.5 の合格の条件 (3) は「段1〜段3 が全部。段1・段2 が半分以上」で段3 を認めている。段3 のグループが1つでも出れば、仕様どおりの実装でもテストが失敗する
- 失敗シナリオ: スマホ 375×373 の実シードで、あるグループの近くの格子が下も上も1次の名前にかかる → 段3 に置かれる → (3) が失敗
- 意見: **仕様（受入条件の文）側を直すのがよい**。理由: (a) ユーザーが推奨どおりと決めた §14 の設計そのものが段3 を認めていて、§14.3 も「段2 のグループは…重ならない」と段2 だけを約束している (b) 受入条件の (3) の文がその設計より強く書かれてしまっただけで、テストは忠実に写している (c) 段3 を無くす（段2 で見つからなければ段4 に回す）と、点線が 96 を超えるグループが増え、FB2-7 のもう一つの声（点線が長い）に反する。直し方の案: FB2-7-20 (3) を「全部のグループが目標から 96 以内。段1・段2 のグループは選んだ時の名前が…重ならない。段3 の数を報告に残す（§14.5 の (3) の半分以上）」にし、テストは `recount` の段で `tier <= 2` に絞り、段3 の数は数えて半分以上を確かめる。なお ui-designer が足している §13.4 段0 の (c)(d) は、選んだ時に「実際に出る側」を H8 の側に合わせる直しで、この食い違い（段3 のグループ）は解かない
- 仕様を直さない（段3 も守る）と決める場合は、§14.2 の段2 と段3 の間に何を置くかを ui-designer が決めてから、テストはこのままでよい

### [要修正] docs/sprints/sprint-4-checklist.md:35（A3 手順3）— psql のユーザー名・DB 名を `scb` と決め打ちしている
- 内容: docker-compose.yml の db は `POSTGRES_USER`・`POSTGRES_DB` を `.env` から読む（値は `scripts/init-env.sh` が作り、AI は読まない）。`-U scb -d scb` が合っている保証が無く、違えば手順が止まる
- 修正の方向性: `docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -t -c "select count(*) from connection_requests" …'` のように、コンテナの中の環境変数で組み立てる（ヘルスチェックと同じ書き方）。あわせて数える表に `group_invitations`・`group_connection_votes`・`connections` も足すと「書き込まない」の確かめが広くなる

### [要修正] docs/sprints/sprint-4-checklist.md:73（2.0 の 6）・W330 — 図の中の状態を数える手段が無い
- 内容: 「開発の確かめ用に図の部品が窓に出している Cytoscape.js」は今のコードに無い（packages/web/src の実装で window・globalThis に出している所は無い）。graph-style.md §13.7 の `measure-labels.mjs` も scripts に無い。「無ければ写しと目視」では、W330 の「段ごとに出ている名前を数え、§13.7 の表の形で残す」・W230 の `match` の数・脈打ちの `is-pulse` を確かめられない
- 修正の方向性: 数え方を手順に書く。例: Playwright の `page.evaluate` で、図のコンテナの要素に Cytoscape.js が付ける登録（コンテナの `_cyreg.cy`）から `cy.nodes('.label-hidden').length` などを読む式を手順に載せる。developer に確かめ用の口を作らせるなら、それを developer の作業に入れる（オーケストレーター経由）。`measure-labels.mjs` を誰が作るかも決める

---

### [提案] packages/web/src/graph/group-layout.test.ts:90-93 — 名前の箱に拡大率をかけるか（web の報告 §8 の 2。どちらを直すかの意見）
- 意見: **テスト（÷ z）が正しく、仕様側に1行足すのがよい**。名前は画面で一定の大きさ（§13.2）なので、グラフの座標での箱は `÷ z` になる。§14.2 の 2 は「§13 の placeLabels を z = scale.zoom で呼ぶ」と書いてあり、2 の名前の箱は §13.3（÷ z）で決まる。足りないのは 3・5 の「グループの名前の箱（下）」の大きさで、ここに「§13.3 の名前の箱を z = scale.zoom で」と書けば揺れない。間の 4（`--graph-group-clearance`）は「縮尺をかけない」ことも同じ所に書くとよい
- テスト側: 拡大率が 1 でないキャンバス（398×370・320×318）で H5（位置の一致）を外したのは、仕様が決まれば戻せる。仕様に書いた後、サイクル2 で H5 をすべてのキャンバスに広げる

### [提案] packages/web/src/graph/group-layout.test.ts:378-444 — 拡大率が 1 でないキャンバスでは、段（H2・H3・H8 の対象）をテストの数え直しから取っている
- 内容: H5 で実装と数え直しの一致を見るのは拡大率 1 だけ。ほかのキャンバスでは、実装がどの段にしたかに関わらず、数え直しの段で H8 などを当てている（実装が段2 と思って置いたグループを、数え直しが段3 と見れば H8 を見ない）。上の ÷ z が仕様に入れば H5 を全部に広げて解ける

### [提案] packages/web/src/graph/label-place.test.ts:194 — `expect(n15).toBeGreaterThanOrEqual(0)` は何も確かめない
- 「z 1.5 は記録だけ」なら、`console.info` で数を出して報告（S2-4-30 の表）に使えるようにする。今は記録もされない

### [提案] packages/web/src/App.search-refresh.test.tsx:305-350 — 「B の前の応答は捨てる」の途中の状態を見ていない
- 305 行: 古い応答（oldB）を返した後、新しい応答の前に、一覧・件数が BEFORE に替わっていないことを見ると「捨てる」の確かめになる。332 行: `first` と `second` を同じ `act` で返しているので、返す順を逆（second → first）にして、後から届いた first で替わらないことも見るとよい

### [提案] App.search.test.tsx:416・482-486 — フォーカスの確かめが `document.body` でも通る
- 「フォーカスは行に残る」「動かさない」を見たいなら、行（または「探す」）に限る。body を許すと、再描画でフォーカスを失う不具合が通る（search.md §6・§8 のフォーカスの決まりの確かめとして弱い）

### [提案] packages/api/src/routes/search.test.ts:26-50・search-seed.test.ts:8-19 — 応答の型を手で書いている
- `@scb/shared` の生成型（`SearchResult` など。shared の search-types.test.ts で index に足す契約）を使うと、仕様と食い違った時に型チェックで分かる。web 側は生成型を使っている。また A→D・X→A の返事待ちの申請の id を引く SQL が3か所（139・587・593 行）に同じ形であるので、小さな関数にまとめるとよい

### [提案] docs/sprints/sprint-4-checklist.md:133（W103 の 2）— grep の名前が実装前の当て推量
- `pendingPulse\|pulseHold` は実装が決める名前で、当たらなくても「1か所」を確かめたことにならない。developer の報告にある名前で探す、と書き換える

### [提案] docs/sprints/sprint-4-checklist.md:6 — 「補助の手順（A1〜A5）」だが A6 まである
- 文を A1〜A6 にそろえる

---

## 前サイクルの指摘の反映確認
- サイクル1 のため対象なし

## 受入条件 ↔ テストの対応（ID ごと）
| 受入条件 | テスト | 判定 |
|---|---|---|
| S2-1-01〜S2-1-14 | api search.test.ts | 対応あり。期待値は受入条件の G4 の値から導かれていて、実装の写しではない。S2-1-09・S2-1-19 の並べ直しも仕様の並び（似ている度 → ホップ数／人数 → name → id）をテストの中で組んでいる |
| S2-1-15 | api search-seed.test.ts | 対応あり（(4) の鈴木 一郎の出力も入っている） |
| S2-1-16〜S2-1-19 | api search.test.ts | 対応あり（(1)〜(7)、メンバーが変わった時、F の s2 も） |
| S2-1-20〜S2-1-22 | App.search.test.tsx | 対応あり（要修正2件: 3次の札、目的の改行） |
| S2-1-23 | App.search.test.tsx | 一部不足（古い応答で強調が替わらないこと） |
| S2-1-24 | App.search-sp.test.tsx | 対応あり |
| S2-1-25 | App.search-refresh.test.tsx | 一部不足（グループの申請の取り消し、反対） |
| S2-1-26 | App.search.test.tsx・App.search-match.test.tsx | 一部不足（応答待ちで消した後の `match`） |
| S2-2-20・S2-2-24 | graph/match.test.ts・App.search-match.test.tsx | 対応あり |
| S2-2-21 | graph/style-s4.test.ts | 対応あり |
| S2-2-22・S2-2-23・S2-2-25 | App.search-match.test.tsx | 対応あり |
| S2-4-20 | label-place.test.ts ほか | 一部不足（段を決める部分）。(1) は重大 |
| S2-4-21 | label-overlap-s4.test.ts | 受入条件より強い（名前と点）。重大と同じ根 |
| S2-4-22・S2-4-23 | label-scale.test.ts・style-s4.test.ts・App.side-pane.test.tsx | 対応あり |
| FB2-7-20 | group-layout.test.ts | 対応あり。(3) は仕様と食い違い（要修正） |
| FB3-1-20 (1)〜(9) | App.pulse-s4.test.tsx | 対応あり |
| FB3-2-20・FB3-2-21 | App.side-pane.test.tsx・layout-css-s4.test.ts | 対応あり |
| FB3-3-01 | api group-request-votes-decided.test.ts | 対応あり |
| FB3-3-20 | connections/view.test.ts・App.notifications-s4.test.tsx | 対応あり |
| T4-1-01 | 全件の実行（実装の後） | 手順として妥当 |
| T4-1-02 | notifications/view-s4.test.ts・App.notifications-s4.test.tsx | 対応あり |
| T4-2-01・T4-2-02 | App.pulse-s4.test.tsx | 対応あり |
| T4-3-20 | layout-css-s4.test.ts・App.graph-s3.test.tsx | 対応あり |
| T4-3-21 | group-layout.test.ts | 対応あり |
| 手動9件 | sprint-4-checklist.md | 対応あり（要修正2件: psql、図の中の数え方） |

## 確認した観点
- 受入条件のカバー漏れ（上の表。ID ごと）
- 異常系・境界値: S2-1-12 の 400 の20通りと 200 の境目（50文字・前後の空白・絵文字・10個）、U+2028 が本当に U+2028 で書かれていること（バイトで確かめた）、401 が入力の検証より先、503（ガードの 0・1 回目）、POST の 404、知らないクエリ、書き込まない。画面の 503・届かない・400・51 コードポイント
- 実装の写しになっていないか: API の期待値は G4・G4g の値から手で導いたもの。group-layout の数え直しは §14.2 をテストの中で組み直したもの（ただし最初の表示の名前は実装の `placeLabels` を使う。`placeLabels` は別のテストで確かめているので許容）。label-boxes は §13.3 を実装と別に計算
- 揺れやすさ: 乱数は mulberry32 の決めた種、uuid の並びは文字列順でそろえる、似ている度の同点は同じ割り算で作る、脈打ちは偽の時計（Sprint 3 と同じ `shouldAdvanceTime` の作り）。揺れの心配は見つからなかった
- テストの補助の重複: fake-api の `onPath`・`callsOfPath`・`queryOf`、`stubSwitchableMatchMedia`、search-screen、css-rules、label-boxes は役割が分かれている。API の型の手書きと SQL のくり返しは提案
- 手順書の実行可能性: コマンド・項目名（`connection_request`・`request.id`・`pendingInvitation.id`・`PeerDetail.groups`）を openapi で確かめた。psql の決め打ちと、図の中の数え方が要修正
- Sprint 0〜3 の読み替え: UR3-1-23・UR3-1-26 (8)・UR3-1-30 (4)・名前の出方（labels.test.ts の削除、App.graph・App.graph-resize・group-elements）・置き方・凡例の文言・終わった申請の賛否・図の一覧の置き場所・トークンの照合は、読み替えの表の範囲に収まっている。名前の出方の読み替えで使う `noOverlap()` が重大と同じ根
- web の報告 §8: 1（たたむボタン）は search.md §1.4 のとおり CSS で隠す前提で、画面のテストはどちらでも通る形で問題なし。2・3 は上の提案・要修正に意見を書いた。4（FB3-1-20 (9) が今でも通る）は (1)(8) で線が増えた時の決まりを確かめているので問題なし

## 総評
**要修正**。重大1件（必ず出す名前と点の重なりを失敗にしていて、仕様どおりの実装で通らない）は、開発に入る前に `overlapsOf` を直す必要がある（ui-designer の §13.8 の書き直しと合わせる）。FB2-7-20 (3) は受入条件の文を §14 に合わせるかどうかを先に決める。ほかの要修正は、弱い確かめの強化と足りない操作のテストの追加で、開発と並べて直せる
