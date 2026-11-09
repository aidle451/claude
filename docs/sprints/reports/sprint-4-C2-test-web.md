# Sprint 4 サイクル2 テスト設計（web。モードA）

- 担当: tester（2026-11-03）
- ブランチ: `sprint/4`（HEAD 7bf9e0a）。本番のコード（`packages/*/src` のテスト以外）は変えていない。コミットはしていない
- 正本: `docs/sprints/sprint-4.md` の S2-1-25（(3) の追記・(4)(a)(b)(c)・(8)）、S2-4 の要点、S2-4-20、S2-4-21、FB2-7-20、「Sprint 0〜3 の受入条件の読み替え」のキャンバスの `aria-label` の行、範囲の線引き 10
- 仕様: ADR 0011 決定13 のサイクル2 設計 追記、`search.md` §5・§9、`notifications.md` §9.4、`graph.md` §2.3、`graph-style.md` §13.4・§13.5・§13.7・§13.8 (10)〜(16)、トークン `--graph-label-match-first`
- 実装メモ: `sprint-4-C2-ui.md` §8・§9、`sprint-4-C2-design-review-fix.md` §2.1・§4、`sprint-4-C2-ui-fix2.md` §4、`sprint-4-C2-design.md` §4.3

## 1. 書いた・直したテスト

| ファイル | 種類 | 中身 |
|---|---|---|
| `packages/web/src/App.search-refresh-c2.test.tsx` | 新規（39件） | S2-1-25 の (3) の追記（応答の前に欄が外れる 4件）、(8)(i)〜(vii)（12件）、(4)(a)(b)(c)（23件） |
| `packages/web/src/graph/label-match-first.test.ts` | 新規（13件） | `toLabelItems` の段3 を先頭 `GRAPH_TOKENS.labelMatchFirst` 個に（§13.8 (10)〜(12)・(14)）、`back`（(16)）、`toLabelItems` → `placeLabels` で 6つ目からの候補の点・名前が出なかった先頭の候補の点（(13)・(15a)） |
| `packages/web/src/graph/label-place.test.ts` | 追加（5件）・入力の直し | §13.8 (15)(a)〜(d) と「段3 の名前は (ii) の点にもかけない」。乱数の入力に `back` を足した（乱数を使わずに決め、前からの seed の位置・段・名前は変えない）。これで (1) の重なりの確かめが (ii) の点を含む形で働く |
| `packages/web/src/test/label-boxes.ts` | 道具の直し | `PlacedPoint` に `back` を足し、段4・段5 の名前がかかってよい点に (ii)（段3・名前が出なかった・`back` true）を足した（`ui-fix2.md` §4「`overlapsOf` の点の扱いを合わせる」） |
| `packages/web/src/graph/label-overlap-s4.test.ts` | 追加（6件） | S2-4-21 の「候補 40人・3個」（条件なしの形）の入力を、6つのキャンバス × 最初の表示・1.5・2・3 で |
| `packages/web/src/graph/style-s4.test.ts` | 追加（1件） | `GRAPH_TOKENS.labelMatchFirst` = 5、`GRAPH_TOKEN_SOURCE` が `--graph-label-match-first`、tokens.css の値が 5 |
| `packages/web/src/graph/view-text.test.ts` | 期待の文の読み替え（4件）・追加（2件） | 新しい読み上げ名。候補がある時の後ろの文との続き方、向きの言葉（「下の一覧」「左の」「上の」）を使わないこと |
| `packages/web/src/App.graph-groups.test.tsx` | 期待の文の読み替え（1件） | グループがいる時の新しい読み上げ名（画面） |
| `packages/web/src/App.side-pane.test.tsx` | 追加（1件）・待ち方の直し | 読み上げ名がたたむ・開く・スマホの配置で替わらないこと（「探す・一覧」の領域が図より前にあることも）。P10（§4） |
| `packages/web/src/App.search-sp.test.tsx`・`screens/layout-css-s4.test.ts`・`test/css-rules.ts` | 待ち方・道具の直し | P10（§4） |

古い読み上げ名（「下の一覧からも選べます」）を期待するテストは検索で探し、`view-text.test.ts` と `App.graph-groups.test.tsx` の2ファイルだけだった（`e2e/` には無い）。

### 1.1 書き方で決めたこと
- 探し直しの回数は「`GET /search` がちょうど n 回になり、150ms 待っても増えない」で見る（`expectSearchCalls`）。条件は「入力欄を書き換えただけ（送らない）」にしてから操作し、呼び直しの `q` が最後に成功した条件（「防災」）であることを見る
- 欄を外す形: 申請（`POST /connection-requests`・`/group-connection-requests`）とお知らせからの承認の応答を `deferred` で止め、一覧の別の候補（高橋 涼）を選ぶ・お知らせを開く → 応答を返す
- 409・404 はエラーコードを問わないこと（ADR 0011 追記 2）を、詳細からの申請で `ALREADY_CONNECTED`・`REQUEST_ALREADY_PENDING`・`PENDING_REQUEST_WITH_GROUP`・404 `PEER_NOT_FOUND` の4つで見る
- 「失敗の時は図を取り直さない」は (8)(i)(ii) で `GET /peers/{self}/network` の回数が変わらないことで見る
- 名前の段のテストは数 5 を直書きしない（(14)）。`GRAPH_TOKENS.labelMatchFirst` から読み、値 5 はトークンの照合テスト（`style-s4.test.ts`）で見る。トークンが無い時に候補の並びが空になって素通りしないよう、数が整数でなければ例外にした
- `back` は `toLabelItems` の出力に `back?: boolean` として出る形で見る（`graph-style.md` §13.5 の型）

## 2. 実行結果

| コマンド | 結果 |
|---|---|
| `docker compose exec -T web npm test`（直す前の1回目） | 1544 件中 40 件失敗（実装待ち 39・時間切れ 1。`App.search-sp.test.tsx` のたたむボタンのテスト 5813ms） |
| 同（2回目。`App.search-sp`・`App.side-pane` に CSS の先読みを足した後） | 1回目: 40 件失敗（実装待ち 39・時間切れ 1。`screens/layout-css-s4.test.ts` の最初のテストが 11790ms）。2回目: 39 件失敗（実装待ちだけ） |
| 同（3回目〜。CSS の読み込みを軽くし、`layout-css-s4` にも先読みを足した後。続けて3回） | 3回とも 1544 件中 1505 件成功・39 件失敗（失敗はすべて §2.1 の実装待ち。時間切れ 0） |
| `docker compose exec -T web npm run typecheck` | 成功 |
| `docker compose exec -T web npm run lint` | 成功（0件） |
| `docker compose exec -T web npm run format:check` | 成功 |

### 2.1 実装待ちで失敗するテスト（39件）の内訳

| ファイル | 失敗 | 落ちる所（実装待ちの中身） |
|---|---|---|
| `App.search-refresh-c2.test.tsx` | 16 | (3) の追記 4件・(8) 12件。どれも「`GET /search` が before + 1 回」の待ちで、呼ばれず落ちる（今の実装は 201 の後も `isMounted()` の確かめの後に探し直し、409・404 の catch では探し直さない）。エラーの文・欄の操作などの前の段はすべて通っている |
| `graph/label-match-first.test.ts` | 13 | `GRAPH_TOKENS.labelMatchFirst` が無い（トークン 1件と、数を使う 12件）。実装の後は段3 の数・`back` を見る |
| `graph/label-place.test.ts` | 1 | (15a): 名前が出なかった段3 の `back` の点が外側の点にならず、段4・段5 の名前が下に出ない |
| `graph/style-s4.test.ts` | 1 | `labelMatchFirst` が `GRAPH_TOKENS`・`GRAPH_TOKEN_SOURCE` に無い（tokens.css には既にある） |
| `graph/view-text.test.ts` | 6 | 読み上げ名がまだ「下の一覧からも選べます」 |
| `App.graph-groups.test.tsx` | 1 | 同上（画面） |
| `App.side-pane.test.tsx` | 1 | 同上（たたむ・開く・スマホ） |

### 2.2 実装の前から通るテスト（新しく書いた分）
- `App.search-refresh-c2.test.tsx` の (4)(a)(b)(c) 23件: 呼ばない側の回帰（今の実装でも呼ばない。実装で 409・404 を足した時に、メンバーの賛否・403 などへ広げすぎないことを見る）
- `label-place.test.ts` の (15b)(15c)(15d)・「段3 の名前は (ii) の点にかけない」4件: 今の実装でも成り立つ側
- `label-overlap-s4.test.ts` の候補 40人・3個の6件: 名前どうしが重ならないことは今の決まり（全員が段3）でも成り立つ。実装の後に段が替わっても成り立つことを見る回帰

## 3. 受入条件 ↔ テストの対応

| 受入条件 | テスト | 状態（実装前） |
|---|---|---|
| S2-1-25 (3) 追記: 詳細から申請の 201 を止めて別の候補を選ぶ・お知らせを開く → 1回 | `App.search-refresh-c2`「(3) 詳細から申請 → 応答（201）を止めた状態で一覧の別の候補…」「…お知らせを開く…」 | 失敗（実装待ち） |
| 同: グループの詳細から接続の申請の 201 を止めて別の候補を選ぶ → 1回 | 「(3) グループの詳細から接続の申請 → 応答（201）を止めた…」 | 失敗（実装待ち） |
| 同: 自動成立（201 accepted）で `GET /search` 1回・network 1回 | 「(3) 相互の申請の自動成立…」 | 失敗（実装待ち） |
| S2-1-25 (4)(a) メンバーとしての賛成・反対はどの失敗でも呼ばない | 「(4)(a) …「賛成する」「反対する」が 409 ALREADY_VOTED／409 REQUEST_NOT_PENDING／404 REQUEST_NOT_FOUND／403／503／通信の失敗…」12件（成功の時は C1 の `App.search-refresh.test.tsx` (4)） | 成功 |
| S2-1-25 (4)(b) 結果が無い時は 409 でも呼ばない | 「(4)(b) …お知らせからの承認が 409 でも、詳細からの申請が 409 でも…」（成功の時は C1 の (4)） | 成功 |
| S2-1-25 (4)(c) 403・400・413・401・5xx・通信の失敗では呼ばない | 「(4)(c) 詳細から申請が …」7件、「(4)(c) お知らせからの承認・グループの詳細からの接続の申請が 403／503／通信の失敗…」3件 | 成功 |
| S2-1-25 (8)(i) お知らせから承認 → 409 REQUEST_NOT_PENDING | 「(8)(i) …」（失敗の文・最後に成功した条件・行の印・図を取り直さない） | 失敗（実装待ち） |
| (8)(ii) 詳細から申請 → 409 ALREADY_CONNECTED | 「(8)(ii) …」＋エラーコードを問わない3件 | 失敗（実装待ち） |
| (8)(iii) お知らせから誘いを承認 → 409 INVITATION_NOT_PENDING | 「(8)(iii) …」 | 失敗（実装待ち） |
| (8) 自分あての接続の申請（グループから）を本人として承認 → 409 | 「(8) お知らせからグループから自分あての接続の申請を承認…」 | 失敗（実装待ち） |
| (8)(iv) グループの詳細から接続の申請 → 409 CONNECT_OWN_GROUP | 「(8)(iv) …」 | 失敗（実装待ち） |
| (8)(v) 取り消し → 404 REQUEST_NOT_FOUND | 「(8)(v) 詳細から申請の取り消し …」 | 失敗（実装待ち） |
| (8)(vi) 応答待ちの探すの条件で | 「(8)(vi) …」 | 失敗（実装待ち） |
| (8)(vii) 409 を止めて欄を外す | 「(8)(vii) 詳細から申請 …」「(8)(vii) お知らせから承認 …」 | 失敗（実装待ち） |
| S2-4-20 段の決め方: 先頭 `labelMatchFirst` 個だけが段3・6つ目から候補でない時の段と順・`halo` true・`inner` は段によらない | `label-match-first`「(10)」 | 失敗（実装待ち） |
| 同: 5つ以下は C1 と同じ | 「(11)」2件 | 失敗（トークン待ち） |
| 同: 図にいない候補を飛ばす・人4人＋グループ2個・選んでいる候補と中心の候補が枠を使う・自分は数えない | 「(12)」4件（人とグループの順の1件を含む） | 失敗（実装待ち） |
| 同: 6つ目からの 2次の候補の点は外側・先頭5つで名前が出る時は below にならず hidden の時は below | 「(13)」3件（`toLabelItems` → `placeLabels`） | 失敗（実装待ち） |
| 同: 数はトークンから | 「labelMatchFirst は 1 以上の整数」、`style-s4`「labelMatchFirst は 5 …」 | 失敗（実装待ち） |
| 同: `back` の付け方 | 「(16)」 | 失敗（実装待ち） |
| 同: `placeLabels` の段4・段5 の (b)(d) の (ii) の点 | `label-place`「(15a)〜(15d)」「段3 の名前は (ii) にかけない」 | (15a) 失敗、ほか成功 |
| 同: 重ならないことの範囲（(ii) の点を含めた (1)） | `label-place`「(1) 拡大率 …」6件（入力に `back` を足し、道具が (ii) を除く） | 成功 |
| S2-4-21 候補 40人・3個 | `label-overlap-s4`「…候補 40人・3個（条件なしの形…）」6件 | 成功（回帰） |
| トークン `--graph-label-match-first` | `style-s4`「labelMatchFirst は 5 …」（全項目の照合は `tokens.test.ts` T1-5-01 が引き続き見る） | 失敗（実装待ち） |
| 読み替え: キャンバスの `aria-label` | `view-text`「S1-4: キャンバスの読み上げ名…」「PG-6: グループが 9・10・13 の時…」（読み替え）、「S2-1: 探した結果がある時の読み上げ名…」「S2-1: 向きの言葉を使わない」（追加）、`App.graph-groups`「PG-6: キャンバスの読み上げ名…」、`App.side-pane`「S2-1: …たたむ・開くで替わらず…スマホの配置でも同じ文」 | 失敗（実装待ち） |
| FB2-7-20 | 今回の変更（段3 の数・(ii)）は `groupPositions` を候補なしで呼ぶので置き場所は変わらない（`graph-style.md` §13.5）。`group-layout.test.ts` は変えず、全件の実行で通ることを確かめた | 成功（回帰） |
| S2-1-30・S2-4-30 | 手動（動作確認 C2）。自動のテストは無し | 未（手動） |

未カバー: 無し（手動の S2-1-30・S2-4-30 を除く）。

## 4. 総合レビュー C1 P10（FB3-2-21 の時間切れ）
- 今回も、ほかのファイルと一緒に流した時に `App.side-pane.test.tsx` の「たたんだまま幅を 1023px にする」が 6056ms で時間切れになった（同じファイルだけを流すと通る）。全件の実行では `App.search-sp.test.tsx` の「たたむボタンはスマホでは出さない」（5813ms）と `screens/layout-css-s4.test.ts` の最初のテスト（11790ms。中身は `cssValueOf` を1回呼ぶだけ）も時間切れになった
- 共通点: どれもそのファイルで最初に `cssValueOf`（`test/css-rules.ts`。src の CSS を全部読んで規則に分ける。ファイルごとに1回）を呼ぶテスト。重い時は、この最初の読み込みが数秒〜10 秒を超える（ファイルごとに `statSync` を呼んでいた。Docker のバインドマウントでは遅い）
- 直したこと（どれも待ち方と道具だけ。確かめる中身は変えていない）:
  1. `test/css-rules.ts`: ディレクトリの一覧を `withFileTypes` で読み、`statSync` を呼ばない
  2. `App.side-pane.test.tsx`・`App.search-sp.test.tsx`・`screens/layout-css-s4.test.ts`: `beforeAll`（上限 30 秒）で CSS の規則を先に読む
  3. `App.side-pane.test.tsx` の 1023px のテスト: 図が描かれるまで待ってからたたむ（`openMainWithGraph`。後から届いた network の応答の描き直しと重ならないように）。配置を2回替えて図を2回作るので、上限を 15 秒にした（新しく足した読み上げ名のテストも同じ）
- 結果: 直した後に全件を続けて3回流し、時間切れは0回（§2 の表）。続くようなら、ほかに `cssValueOf` を使うファイルにも先読みを足す

## 5. 気づき・申し送り
1. developer へ: `toLabelItems` の出力に `back` を足す時、`LabelItem` の型にも `back?: boolean` を足すこと（テストは型を広げて読むので型チェックは通るが、§13.5 の型どおりにする）
2. developer へ: (8)(vii) のお知らせの形は、承認の応答を止めている間に一覧の候補を選んでお知らせの欄が外れる。`NoticesView` の `reply` の catch は今、外れた後も動く（`mountedRef` を見ていない）が、409 の時の `load(true, …)` などの欄の中の更新は外れた後に呼ばない方がよい（テストは `GET /search` の回数だけを見る）
3. 仕様の確認（変更の提案ではない）: (4)(c) の「401」は、今の画面ではログイン画面に戻るので探す自体が消える。テストは `GET /search` が増えないことだけを見た
4. S2-4-21 の候補 40人・3個の入力で、実装の後に 1次・グループの名前の数（`graph-style.md` §13.7.1 の合格の条件 2〜4）をテストで落とす形にはしていない（§13.7.1 は条件 2〜4 を満たさなくても N=5 のまま進めると決めているため）。数は developer の計算と動作確認（S2-4-30）で見る
