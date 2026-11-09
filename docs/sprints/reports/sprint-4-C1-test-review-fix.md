# Sprint 4 サイクル1 テスト設計レビューの反映

- 担当: tester（モードA。サイクル1 のテスト設計レビューの反映）
- 対象: `docs/sprints/reports/sprint-4-C1-test-review.md`（重大1／要修正9／提案8）
- 合わせた仕様: `docs/sprints/reports/sprint-4-C1-test-spec-ui.md`（名前の箱は最初の表示の拡大率で割る・選んでいる点の名前の側 (a)〜(e)・段3 のグループは数を記録＝ユーザー決定 2026-11-02「近さを優先」・たたむボタン）、作業ツリーの `docs/design/ui/graph-style.md` §13.4・§13.5・§13.8 (8)・§14.2 の 5 の注と 7・§14.3・§14.4 H8、architect が直した `docs/sprints/sprint-4.md`（`sprint-4-C1-test-review-ac.md`）の S2-1-25 (4)・S2-4-20・S2-4-21・S2-4-30・FB2-7-20 (3)
- 触っていないもの: 実装、`docs/sprints/sprint-4.md`、`docs/design/`。コミットはしていない
- 結論: 18件すべて回答。反映 17件、受入条件・仕様の側で直った上でテストを合わせたもの 2件（要修正7・提案1。下の表で「反映」に数え、受入条件・仕様の側の直しも併記）。反映しないものは無し

## 1. 指摘ごとの回答

| # | 重大度 | 指摘 | 回答 | 何をしたか |
|---|---|---|---|---|
| 1 | 重大 | `overlapsOf` が必ず出す名前と点の重なりを失敗にする | 反映（受入条件 S2-4-20・S2-4-21 も architect が直した） | `src/test/label-boxes.ts` の `overlapsOf` で、名前の持ち主が段0〜2（`always`）の時は「名前と点」を見ない（段0〜2 の名前は、段3〜7 の名前との重なりだけを見る）。さらに直った S2-4-21（「名前と点はこの条件では見ない」）に合わせ、`opts.dots: false` で名前どうしだけを見る形を足し、`label-overlap-s4.test.ts`（S2-4-21）と読み替えの `App.graph.test.tsx` の `noOverlap()`・`App.graph-resize.test.tsx` はそれを使う。名前と点は `label-place.test.ts` (1)（S2-4-20）で段3〜7 について見る。仕様どおりの素朴な写し（このレビュー反映の中で1回だけ書いた確かめ用の写し。リポジトリには置いていない）で、(1) の入力 40 通り × 拡大率6つの重なりが 0 件になることを確かめた。あわせて「段1 は上下どちらも点にかかっても隠さず下に出す」のテストを足した（developer が名前を隠す方向に引っ張られないように） |
| 2 | 要修正 | 「あなたから3次」が「より遠い」でも通る | 反映 | `App.search.test.tsx` 高橋 四郎の行に `not.toContain('より遠い')` |
| 3 | 要修正 | 目的の「改行は空白」が確かめられていない | 反映 | 目的の要素（`#cand-purpose-<id>`）の `textContent` をそのまま読み、改行（`\n`・`\r`）を含まない・空白1つで続く・`<br>` が無いことを確かめる |
| 4 | 要修正 | 古い応答・「結果を消す」の後の応答で図の `match` を見ていない | 反映 | S2-1-23 のテストに、後の応答の後と古い応答が届いた後の `matchIds(latestCy())` が `[高橋 四郎]` のまま、S2-1-26 のテストに応答が届いた後も `[]` を足した |
| 5 | 要修正 | S2-1-25 (3)(4) のグループの申請の取り消し・反対が無い | 反映 | `App.search-refresh.test.tsx`: グループの詳細から申請した後、「接続の申請」の項目の「申請を取り消す」→ `POST /group-connection-requests/{id}/cancel` が1回・`GET /search` がもう1回（その後増えない）。(4) は「賛成する」「反対する」の2件に分けた（直った S2-1-25 (4)(a)） |
| 6 | 要修正 | S2-4-20 の段を決める部分のテストが無い | 反映 | 新しいファイル `graph/label-tiers.test.ts`（6件。描画なしの Cytoscape.js に小さな図を入れ `applyMatch` → `applyLabelPlacement` の結果の `label-hidden` を見る）: 1次の候補 → 段3（多さの多い1次の人より先）、候補のグループ → 段3、候補の中心 → 段2（上下ともふさがれても z 0.6・1 で出る）、選んでいる候補 → 段0（z 0.4 で出て `label-hidden` を付けない）、段3 は `matchOrder` の順（逆にすると入れ替わる。多さ・id の順と食い違うように入力を作った）、段5 は `labelRoom` true が先（多さ・id の順と食い違う入力）。入力の幾何は、上の写しで「正しい段なら出て、取り違えると隠れる」ことを確かめた |
| 7 | 要修正 | §13.8 (8)（段0 の側の (c)(d)・`inner`）のテストが無い | 反映 | `label-place.test.ts` の `Item` に任意の `inner` を足し、(8a) 下 inner・上 inner でない → above（z 0.3・1）、(8b) 逆 → below、(8c) 上下とも inner → below、(8d) 書かない時は false（下 inner・上を書かない → above、どちらも書かない → below）、(8) どちらかが空いていれば inner を問わず空いている側、の5件 |
| 8 | 要修正 | FB2-7-20 (3) と §14 の段3 が食い違う | 反映（受入条件・仕様の側で直った: FB2-7-20 (3)・§14.2 の 5 の注・H8。ユーザー決定 2026-11-02） | `group-layout.test.ts` の (3): 全部のグループが目標から 96 以内・段3 以内。段1・段2 のグループだけ H8（選んだ時の名前の下か上が中心・自分・1次の点と名前の箱と重ならない）に加えて、§14.3 の「出た名前が内側の円に重ならない」を、実際に `placeLabels` で選ばれる側（グループを段0、人に `inner` を付けて呼ぶ）で確かめる。段3 のグループの数と、そのうち選んだ時の名前が内側の点に重なる数は `console.info` で記録（失敗にしない。§14.5 の「半分以上」も記録だけ） |
| 9 | 要修正 | 確認手順書 A3 の psql のユーザー名・DB 名の決め打ち | 反映 | `docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" …'` に替え、数える表に `connections`・`group_connection_votes`・`group_invitations` を足した（6つ） |
| 10 | 要修正 | 図の中の状態を数える手段が無い | 反映（`measure-labels.mjs` の扱いは仕様の側に残る。下の 4.） | 確認手順書 2.0 の 6 に、Playwright の `browser_evaluate` に渡す式を載せた（`.graph-canvas` に Cytoscape.js が付ける `_cyreg.cy` を読み、種類ごとの出ている名前の数・全体の数・`label-above` の数・`match` の名前・`is-pulse` の数を返す）。アプリに確かめ用の口は作らない。`_cyreg` は Cytoscape.js が描画先の要素に付けることを、web コンテナの `node_modules/cytoscape` の本体で確かめた。脈打ちは 0.2 秒ごとに数回読む |
| 11 | 提案 | 名前の箱に拡大率をかけるか | 反映（仕様の側は §14.2 の 7 で決定済み） | テストの数え直しはもとから ÷ z。H5（位置と `labelRoom` の一致）を拡大率 1 のキャンバスだけから全7キャンバスに広げた（テスト名に最初の表示の拡大率を出す） |
| 12 | 提案 | 拡大率が 1 でないキャンバスでは段を数え直しから取っている | 反映 | 11 の H5 の広げで、全キャンバスで実装の位置・段と数え直しが一致することを先に確かめる形になった |
| 13 | 提案 | `expect(n15).toBeGreaterThanOrEqual(0)` は何も確かめない | 反映 | 消して `console.info` で z 1・1.5・2・3 の数を出す（S2-4-30 の表に使う） |
| 14 | 提案 | 「B の前の応答は捨てる」の途中の状態を見ていない | 反映 | (6) の1件目: 古い応答を0件の結果にして、届いた後も一覧の数・件数の文が A の結果のままを確かめる（今までは A と同じ結果を返していて区別できなかった）。2件目: 新しい応答を先に返して一覧が替わるのを待ち、その後に古い応答が届いても替わらない |
| 15 | 提案 | フォーカスの確かめが `document.body` でも通る | 反映 | `fireEvent.click` はフォーカスを動かさないので、押す前に行・「探す」へ `focus()` を置き、後で行（または「探す」かキーワードの欄）にあることを確かめる。body は通さない |
| 16 | 提案 | API のテストで応答の型を手で書いている・同じ SQL が3か所 | 反映 | `search.test.ts`・`search-seed.test.ts` の型を `@scb/shared` の `components['schemas']`（`SearchResult`・`SearchPeerCandidate`・`SearchGroupCandidate`・`PendingInvitation`・`PeerSummary`）に替えた（index の別名は shared の契約のテストで実装待ちのため、生成された `components` を使う）。返事待ちの申請の id を引く SQL を `pendingPeerRequestId(from, to)` にまとめた |
| 17 | 提案 | W103 の grep の名前が当て推量 | 反映 | 「developer の報告に書かれた状態・hook の名前で grep する（名前は実装が決める）」に書き換えた |
| 18 | 提案 | 「A1〜A5」だが A6 まである | 反映 | 「A1〜A6」に。2.0 の 5 の「A1〜A5 を先に行った時は入れ直す」は、A6 がデータを変えないのでそのまま |

## 2. 実行コマンドと結果

| コマンド | 結果 |
|---|---|
| `docker compose exec -T api npm test` | 44 ファイル中 3 失敗・41 成功。684 件中 **43 失敗・641 成功**（反映の前と同じ。失敗はすべて `GET /search` が無い 404 による新しいテスト: `search.test.ts` 34・`search-seed.test.ts` 5・`auth-required.test.ts` に足した4件） |
| `docker compose exec -T api npm test -w @scb/shared` | 3 ファイル・10 件すべて成功 |
| `docker compose exec -T web npx vitest run` | 77 ファイル中 22 失敗・55 成功。1113 件中 **136 失敗・977 成功**（反映の前は 1112 件中 138 失敗・974 成功）。ほかに5ファイルは実装のモジュールが無く読み込めない（下の 3.） |
| `docker compose exec -T api npm run typecheck` | 成功 |
| `docker compose exec -T web npm run typecheck` | 失敗 5件（すべて実装が無いため。下の表） |
| `docker compose exec -T api npm run typecheck -w @scb/shared` | 失敗 5件（`search-types.test.ts` の index の別名が無い。反映の前と同じ。実装待ち） |
| `docker compose exec -T api npm run lint`・`web`・`-w @scb/shared` | 3つとも成功（0件）。途中で api に使わなくなった型の import が1件出たので消した |
| `docker compose exec -T api npm run format:check`・`web`・`-w @scb/shared` | 3つとも成功 |

### web の typecheck の誤り（実装が無いことによるもの）
| ファイル | 誤り |
|---|---|
| `graph/group-layout.test.ts:21`・`graph/label-place.test.ts:14` | `./label-place` が無い（`placeLabels`） |
| `graph/label-overlap-s4.test.ts:10`・`graph/label-tiers.test.ts:15`・`graph/match.test.ts:12` | `./match` が無い（`applyMatch`） |

### 前回からの差分（web）
- 新たに成功: `App.graph.test.tsx` の読み替え2件（最初の表示で自分の名前が出て重ならない・0.49 → 0.6 →「全体を表示」）、`App.graph-resize.test.tsx` の「作り直した後の名前の出し分け」1件。重大の直し（必ず出す名前と点の重なりを問わない・S2-4-21 は名前どうしだけ）で、今の実装（自分・1次の名前だけが出る）でもこれらの読み替えの条件を満たすようになった。読み替えの受入条件（自分の名前が出る・出ている名前が重ならない）はもともと今の実装で満たせる内容なので、回帰として残す。`App.graph.test.tsx` の残り1件（中心を変えた後に佐藤 花子の名前が出る）は実装待ちのまま
- 増えた件数: `App.search-refresh.test.tsx` の (4) を賛成・反対の2件に分けて +1（どちらも実装待ちで失敗）
- 新しく読み込めないファイル: `graph/label-tiers.test.ts`（6件。`./match` 待ち）。`label-place.test.ts` は +6件（段1 の1件、(8) の5件）、`group-layout.test.ts` は H5 が全キャンバスに広がり件数が増えた（読み込めないため数は実装後に出る）

## 3. 失敗したテストと要因の推定
- API: すべて `GET /api/v1/search` のルートが無く 404（実装待ち。反映の前と同じ）
- web で失敗する既存のファイル（読み替え・既存ファイルに足した新しいテスト。テスト設計の報告 `sprint-4-C1-test-web.md` §3 と同じもの）: `App.graph-groups`（凡例の補足の文）1、`App.graph-s3`（UR3-1-23 の読み替え）1、`App.graph`（上の残り）1、`App.notice-view-redraw`（UR3-1-26 (8)）1、`notifications/view-s3`（B2 の「見る」の `name`）3、`connections/view`（FB3-3-20 と読み替え）7
- web の新しいファイル: 探す画面（`App.search*`）・図の強調・脈打ち・左の欄・お知らせ・スタイル・CSS の新しいテストは、探す画面・`applyLabelScale` などが無いため失敗（実装待ち）
- 読み込めない5ファイル: `label-place.ts`・`match.ts` が無い

## 4. 受入条件・仕様の側に残ること（オーケストレーターへ）
- `graph-style.md` §13.7「実装の後に `measure-labels.mjs` で数え」は、確認手順書の式で数える形にした。§13.7 の文を直すか（ui-designer）、developer に `measure-labels.mjs` を作らせるかは決めてほしい（受入条件 S2-4-30 は「数え方は確認手順書に書く」になったので、今のままでも手順は回る）
- `graph-style.md` §13.8 (1) の文「出した名前の箱どうし・名前と点の箱が重ならない（段0〜2 どうしを除く）」は、直った S2-4-20 の文（段3〜7 の名前だけが点と重ならない。段0〜2 は点との重なり・段0〜2 どうしを問わない）より読み違えやすい。テストは S2-4-20 の文に合わせた。§13.8 (1) を S2-4-20 にそろえる直しを ui-designer に（レビューの重大の「仕様側も」の分）
- `@scb/shared` の index に `SearchResult` などの別名が入ったら、API のテストの型を別名に替えてもよい（今の `components['schemas']` のままでも同じ型）

## 5. 受入条件 ↔ テストの対応（今回触った所）
| 受入条件 | テスト | 状態 |
|---|---|---|
| S2-1-21 | `App.search.test.tsx`（3次の札・目的の改行の確かめを強めた） | 実装待ち |
| S2-1-22 | `App.search.test.tsx`（フォーカスは行に残る。body を通さない） | 実装待ち |
| S2-1-23 | `App.search.test.tsx`（古い応答で強調も替わらない。フォーカスは「探す」か欄） | 実装待ち |
| S2-1-25 (3)(4)(6) | `App.search-refresh.test.tsx`（グループの申請の取り消し、賛成・反対の2件、古い応答の途中の状態） | 実装待ち |
| S2-1-26 | `App.search.test.tsx`（応答待ちで消した後の `match` が0個） | 実装待ち |
| S2-1-01〜S2-1-19 | `search.test.ts`・`search-seed.test.ts`（型を生成型に。期待は変えていない） | 実装待ち |
| S2-4-20（段の決め方） | `graph/label-tiers.test.ts`（6件） | 実装待ち（読み込めない） |
| S2-4-20（placeLabels） | `graph/label-place.test.ts`（(1) の範囲を段3〜7 に、段1 は下に出す、(8) の5件、(5b) の記録） | 実装待ち（読み込めない） |
| S2-4-21 | `graph/label-overlap-s4.test.ts`（名前どうしだけ。段0〜2 どうしは除く） | 実装待ち（読み込めない） |
| T1-5-07 (3) の読み替え | `App.graph.test.tsx`・`App.graph-resize.test.tsx`（名前どうしだけ） | 3件成功・1件実装待ち |
| FB2-7-20 | `graph/group-layout.test.ts`（H5 を全キャンバスに、(3) を段1・段2 に限り実際に出る側も確かめ、段3 は記録） | 実装待ち（読み込めない） |
| S2-4-30・手動の図の中の数 | `sprint-4-checklist.md` 2.0 の 6（数える式） | 動作確認で使う |
| S2-1-14 の補足（書き込まない） | `sprint-4-checklist.md` A3 手順3（6つの表、環境変数で psql） | 動作確認で使う |
| T4-1-03・T4-2-03 | `sprint-4-checklist.md` W103 の 2 | 動作確認で使う |
- 未カバー: なし（レビューの対応表の「一部不足」4件 S2-1-23・S2-1-25・S2-1-26・S2-4-20 を埋めた）

## 6. 変更したファイル
- `packages/web/src/test/label-boxes.ts`
- `packages/web/src/graph/label-place.test.ts`
- `packages/web/src/graph/label-tiers.test.ts`（新規）
- `packages/web/src/graph/label-overlap-s4.test.ts`
- `packages/web/src/graph/group-layout.test.ts`
- `packages/web/src/App.search.test.tsx`
- `packages/web/src/App.search-refresh.test.tsx`
- `packages/web/src/App.graph.test.tsx`・`packages/web/src/App.graph-resize.test.tsx`（`overlapsOf` の呼び方だけ）
- `packages/api/src/routes/search.test.ts`・`packages/api/src/routes/search-seed.test.ts`
- `docs/sprints/sprint-4-checklist.md`
