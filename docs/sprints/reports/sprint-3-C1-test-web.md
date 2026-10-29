# Sprint 3 サイクル1 テスト設計（モードA）— web の側

- 日付: 2026-10-28
- 担当: tester（web）。api・shared の側は別の tester（`packages/api/`・`packages/shared/`・`spec/` は触っていない。型の再生成もしていない）
- 入力: `docs/sprints/sprint-3.md`（113件。うち web の自動 36件と読み替え）、`docs/design/ui/`（connections.md、notifications.md §8、detail-pane.md §9、peer-group.md §7、graph.md §8、graph-style.md §10・§11）、`packages/web/src/styles/tokens.css`、`sprint-3-C1-ui*.md`・`sprint-3-C1-layout-check.md` の tester 宛ての申し送り
- 社内フックに止められたことは無かった。`.env`・package-lock.json は読んでいない

## 1. 結論
- web の自動の受入条件 36件すべてにテストを書いた（未カバー 0。ただし画面に操作が無いため一部の場面を純関数で代えたもの・確かめを省いたものを §6 に書いた）
- 実装が無いので期待どおり失敗する: **1028件中 321件失敗・707件成功**（ほかに読み込めない3ファイル 51件。実装の後は 1079件）。Sprint 0〜2 の既存テストで失敗するのは読み替えたものだけ（§4）
- 型チェックの誤り 16件はすべて「実装が無い書き出し・関数の形の変更」によるもの。Lint 0件、整形の確かめ OK

## 2. 実行したコマンドと結果
| コマンド | 結果 |
|---|---|
| `docker compose exec -T web npm test` | Test Files 24 failed・35 passed（59）／ Tests **321 failed・707 passed（1028）**。読み込めないファイル 3（`./view`・`./focus`・`./lookup` が無い。合わせて 51件） |
| `docker compose exec -T web npm run typecheck` | 16件の誤り。内訳: 見つからない書き出し 9件（`connections/view`・`graph/focus`・`dev-proxy/lookup` のモジュール、`groupSize`、`applyReply`・`hasFreshNotices`・`noticeEndLabel`・`shouldMarkReadOnOpen`）、`groupPositions` の groups が `{ id, name, degree }` になったことによる型の不一致 7件（`group-layout.test.ts`・`group-layout-cost.test.ts`。実装で引数の型を替えると消える） |
| `docker compose exec -T web npm run lint` | 0件 |
| `docker compose exec -T web npm run format:check` | OK（書いた・直したテストのファイルは `prettier --write` 済み） |
| 変更前 | Sprint 2 の終わり（HEAD）で全件成功 |

### 実装の前から成功するテスト（守りのテスト。実装で壊さないことを確かめる）
- PG-7-38 の「数え直し」6件と前提1件・G9 1件: テストの中の手順で数え直した段の数が、developer の計算（`sprint-3-C1-layout-check.md` §4.2 の案1）と一致する。**決まった入力 1（合成5・4・6）の段の数の読み替えも、同じ数え直しで計算どおりになることを確かめた**（「数え直しの前提」21件がすべて成功）
- PG-7-34 の「人のノードは接続の線の有無で変わらない」「接続が無い入力では接続の線を作らない」、凡例の「接続が0本・読み込み中・エラーでは項目が無い」、UR3-1-22「もとの規則の色は Sprint 1・2 のまま」「引数を省いた buildGraphStyle も使える」、UR3-1-24「読み込み中・エラーの時は説明の文が無い」
- S3-1-20「自分の詳細には欄を出さない」、FB2-2-20「メンバーでない時は返事待ちの欄が出ない」、PG-7-35 (1)（今の画面でも message を出して続けて誘える）、FB2-4-20「ログアウトすると呼ばれない」、PG-7-32「賛否できない時は状態の文なし」

## 3. 書いたテスト（新しいファイル）
関数の名前は UI 仕様の例のとおり。置き場所と戻り値の形はテストの冒頭のコメントで仮に決めた（developer はそれに合わせる。合わない時は差し戻す）。

| ファイル | 件数 | 受入条件 | 決めた形（要点） |
|---|---|---|---|
| `src/connections/view.test.ts` | 31 | S3-1-20・PG-7-30〜PG-7-33 | `src/connections/view.ts` に `peerConnectState`（'self'・'connected'・'can-request'・'outgoing'・'incoming'）、`groupConnectState`（'member'・'connected'・'outgoing'・'incoming'・'not-yet'・'can-request'。pending の申請だけ見る）、`groupAsOptions(myGroups, target)` →`{ options, pendingWith }`、`endLabel`、`stageLine`、`voteLines` → `string[]`、`needToDecide` |
| `src/notifications/view-s3.test.ts` | 40 | T3-1-20・FB2-3-20・FB2-6-20・FB2-4-21・S3-2-20・PG-7-32 | `noticeView(n, now, myId)` に `initiallyOpen`・`reply: { approve, reject } \| null`・`viewButtons: { kind, id, label }[]`・`message` を足す（Sprint 2 の項目は残す）。`noticeEndLabel`・`shouldMarkReadOnOpen(n, pending)`・`applyReply(n, res)`・`hasFreshNotices(shown, fetched, sending)` |
| `src/graph/size-group.test.ts` | 5 | PG-7-34 | `groupSize(degree, nodeScale)` を `graph/size.ts` に（15／19.5／21.4／22.8／24、負・NaN は 0） |
| `src/graph/style-s3.test.ts` | 14 | PG-7-34・UR3-1-22 | `buildGraphStyle(tokens, { reducedMotion })`。8b〜8e の規則。width は `data('width')` ＋足す太さの関数 |
| `src/graph/tokens-s3.test.ts` | 12 | UR3-1-25・PG-7-34 | 10項目の名前・CSS 変数・値、回数×長さ < 5000、白に対して 3:1 以上 |
| `src/graph/focus.test.ts` | 16 | UR3-1-20・UR3-1-21・UR3-1-23・UR3-1-24 | `src/graph/focus.ts` に `focusTarget`・`applyFocus`・`startFocusPulse`（仕様の形のまま）・`focusHint({ focusKind, focusName, isSelf, selected, selectedInGraph, groupDegree })` → 説明の文（図にいない時は空文字） |
| `src/dev-proxy/lookup.test.ts` | 4 | T3-3-01 | `src/dev-proxy/lookup.ts` の `lookupWithoutThreadPool(hostname, options, callback)`。`node:dns` の `resolve4`・`lookup` を差し替える。ENOTFOUND は `lookup` に回さずすぐ失敗 |
| `src/screens/busy-button-css.test.ts` | 3 | S3-1-23 | `.button-main[aria-disabled=true]` の color が `var(--color-text-on-primary-sub)`、`.button-sub[...]` が `var(--color-text-sub)`、ボタンの種類を区別しない送信中の規則（今の `.notice__actions [aria-disabled='true']`）で color を決めない |
| `src/App.connect-peer.test.tsx` | 34 | S3-1-20〜S3-1-23・S3-2-22・S3-3-20・FB2-5-20・S1-3-20（読み替え） | DOM は connections.md §2 のクラス・文言（`section.connect`・`.connect__alert`・`.connect__result`・`.connect__state`・`.connect__box[data-state]`・`#connect-message`） |
| `src/App.connect-group.test.tsx` | 26 | PG-7-30〜PG-7-33・PG-7-37 | `ul.request-list li.request-card`・`.request-card__title`・`.request-card__result`・`.request-card__alert`・`.request-list__note` |
| `src/App.notifications-s3.test.tsx` | 30 | T3-1-20・FB2-6-20・FB2-6-21・FB2-3-20・S3-2-20〜S3-2-23・PG-7-32・PG-7-35 (2)・PG-7-36・S3-1-23 | `button.notice__toggle[aria-expanded][aria-controls="notice-<id>-body"]`・`div.notice__body[hidden]`・`li.notice[data-unread]` |
| `src/App.unread-polling.test.tsx` | 15 | FB2-4-20・FB2-4-21 | 偽の時計（`shouldAdvanceTime`）と `document.visibilityState` の差し替え。`.notice-view__fresh`・「読み込む」 |
| `src/App.group-s3.test.tsx` | 12 | FB2-1-20・FB2-2-20・PG-7-35 (1)・T3-2-01 | `#group-name-error`・`.form-alert`・返事待ちの誘いの `section`（h4「返事待ちの誘い（N人）」）・`#invite-filter` |
| `src/App.graph-s3.test.tsx` | 20 | PG-7-34（画面）・UR3-1-23（画面）・UR3-1-24・S1-3-25／PG-6-22（読み替え） | `.graph-selection` の全文と `.graph-selection__hint`、`title` の全文。凡例 `ul.graph-legend` |
| `src/test/connect-screen.ts` | — | 補助 | 欄・お知らせ・選択中の行を探す関数 |
| `src/test/seed-network-input.ts` | — | 補助（フィクスチャ） | PG-7-38 の実シードの入力（山田 太郎 中心・depth 3 の名前・ホップ・多さ・並び・所属だけ。id は仮の値）。developer の置き場所の計算と同じ入力 |

既存のファイルに足したテスト: `graph/group-elements.test.ts`（PG-7-34 の7件。接続の線・大きさ・接続だけのグループの目標）、`graph/group-layout.test.ts`（PG-7-38 の16件）、`graph/view-text.test.ts`（凡例の3件）。

### 生成前の型で書いた所（api 側が型を生成し直した後に見直す）
- お知らせ: `@scb/shared` の `Notification` はまだ 0.3.0 の形（oneOf になっていない）。テストではフィクスチャの型 `NoticeFixture`（`test/fixtures.ts`。種類ごとの項目を任意にしてまとめた）で作り、純関数には `unknown` から渡している。生成の後に `noticeView` などの引数の型が oneOf になっても、テストは変えなくてよい見込み
- `ConnectionRequest`・`GroupConnectionRequest`・`GroupConnectionVotes`・`ConnectionEnd`・`PendingRequestToMe`・`PendingInvitation`・`NetworkGroup.degree`・`groupConnections`・`groupGroupConnections` もフィクスチャの型（`GroupRequestFixture`・`EndFixture` など）で書いた
- `graph/group-elements.test.ts`・`focus.test.ts`・`style-s3.test.ts` の `toGroupElements` へは `network as never` で渡している（生成前の `NetworkGroup` に `degree` が無く、入力に接続の配列が無いため）。生成と実装の後に外せる

## 4. Sprint 0〜2 のテストの読み替え（sprint-3.md の表に従った。表に無いものは「追加」）
| ファイル | 読み替え | 根拠 |
|---|---|---|
| `test/fixtures.ts` | 応答の形を 0.4.0 に: PeerDetail に `groups: []`・`relationToMe.pendingRequest: null`、NetworkGroup に `degree: 0`、Network に `groupConnections`・`groupGroupConnections`（空）、PeerGroupDetail に `pendingInvitations`・`connectionRequests`（空）・`relationToMe.connected: false`、お知らせに `actionRequired`（group_created は `invitation` を持たない）。Sprint 3 の部品（申請・接続の申請・お知らせ・`PATH3`・`detailWith`）を末尾に追加 | 表の S1-3-01・PG-2-01・PG-3-01・PG-4-01 ほか |
| `notifications/view.test.ts` | `idsToMarkRead` のテストを消した（PG-3-22 の置き換え）。知らない種類の例を `group_left` に。フィクスチャに `actionRequired` | 表の PG-3-22・PG-3-24 |
| `App.notifications.test.tsx` | 「既読の付け方（PG-3-22）」5件と「POST /notifications/read が失敗」2件を消した（FB2-6-20・FB2-6-21 に置き換え）。返事の要らない項目は開いてから「見る」を押す。知らない種類を `group_left` に。誘いの承認の後は偽の API が承認済みの一覧を返す（**追加**: PG-7-36 で一覧を取り直すため。サーバーと同じ振る舞いにしただけで、確かめの中身は変えていない） | 表の PG-3-22・PG-3-24、ユーザー決定（折りたたみ） |
| `App.notifications-race.test.tsx` | 作成のお知らせを「開いて」既読の要求を出す。承認の後の一覧の取り直しの応答を、確かめに関わらない形にした（**追加**。理由は上と同じ） | 表の PG-3-22 |
| `App.strict-mode.test.tsx` | 一覧を出しただけでは既読にしない（0回）、未読の項目を開くと1回 | 表の PG-3-22 |
| `App.mobile-scroll.test.tsx` | 返事の要らない項目は開いてから「見る」を押す（**追加**。折りたたみ） | ユーザー決定（折りたたみ） |
| `App.detail.test.tsx` | 「つながり／直接 N人」→「つながりの多さ／N（補足が続く）」 | 表の S1-3-20 |
| `App.graph-groups.test.tsx` | 段の補足に「四角の大きさは接続の数です（円とは大きさの決め方が違います）。」 | 表の S1-3-25・PG-6-22 |
| `App.group-detail.test.tsx` | 誘った後の行が「誘いました」→「返事待ち」 | 表の PG-4-21 |
| `App.graph.test.tsx`・`screens/MainScreen.test.tsx`・`test/groups-screen.ts`（`selectionLineText`） | 選択中の行を比べる時、注目の説明（`.graph-selection__hint`）を除いた所で比べる（**追加**。表は「選んでいない時は空」だけを挙げているが、選んでいる時の行も後ろに説明が付く。`selectionLine` の文は変えない仕様なので、その所は今までどおり完全一致で比べ、説明は UR3-1-24 で確かめる） | graph.md §8.6 |
| `graph/group-elements.test.ts` | 大きさを `nodeSize(memberCount, …)` → `groupSize(degree, …)` | 表の PG-6-20・PG-6-24 |
| `graph/group-layout.test.ts`・`test/group-layout-input.ts` | groups の項目を `{ id, name, degree }`（0）に、四角の一辺をテストの中の独立の式（30・48・4）に、段の数を案1 の結果に（614×433 は 5／4／6 が全部段1、375×373・320×318 の6つは段B1 6）。段2a・段B2 の名前の期待を消した。G9 の対象を「段1・段2a・段B1」に広げた（**追加**: 614×433 で段2a が0個になり対象が無くなるため。段1 はより強い条件なので確かめの意味は変わらない）。目標の線は所属と接続をまとめて2つ目の引数に渡す | 表の PG-6-24、layout-check §4.2 |

## 5. 受入条件 ↔ テストの対応表（web の自動 36件）
| 受入条件 | テスト（ファイル: describe／it の要点） |
|---|---|
| T3-1-20 | `view-s3`: 11種の文言・返事の有無・知らない種類（18件）／`notifications-s3`: 11種の画面・返事の有無・group_left（3件） |
| FB2-6-20 | `view-s3`: shouldMarkReadOnOpen（4件）／`notifications-s3`: 一覧で呼ばない・開閉の最初の形・開くと1件だけ・キーボード・呼ばない場合（5件） |
| FB2-6-21 | `notifications-s3`: 503・API_UNREACHABLE（2件） |
| FB2-3-20 | `view-s3`（2件）／`notifications-s3`（1件） |
| FB2-4-20 | `unread-polling`: 30秒ごと・隠れている間・失敗2件・ログアウト・重ねない・401（7件） |
| FB2-4-21 | `view-s3`: hasFreshNotices（6件）／`unread-polling`: GET /notifications・(a)・(b)・入れ替わり・出ない・読み込む・送信中・図の時（8件） |
| FB2-1-20 | `group-s3`: (a) 2件・(b) 2件・違う名前（5件） |
| FB2-2-20 | `group-s3`: 返事待ちの欄・選べない・201 の後・メンバーでない・0人（5件） |
| FB2-5-20 | `connect-peer`: 順・選ぶと詳細・キーボード・0個（4件） |
| S3-1-20 | `connections/view`: peerConnectState（4件）／`connect-peer`: 出し分け6件・送る5件 |
| S3-1-21 | `connect-peer`: 409 REQUEST_SELF・404・ALREADY_CONNECTED・REQUEST_ALREADY_PENDING 2件・503・API_UNREACHABLE（7件） |
| S3-1-22 | `connect-peer`: 空・200文字・201文字（3件） |
| S3-1-23 | `busy-button-css`（3件）／`connect-peer`・`notifications-s3` の送信中のクラス（4件） |
| S3-2-20 | `view-s3`: connection_request・applyReply（4件）／`notifications-s3`: 承認・辞退・終わった項目（3件） |
| S3-2-21 | `notifications-s3`: 409・403・404・503・API_UNREACHABLE（5件） |
| S3-2-22 | `connect-peer`: 詳細から承認・辞退（2件）／`notifications-s3`: 承認の後の図（1件） |
| S3-2-23 | `notifications-s3`: 詳細を見る・あなたの端に無い（2件） |
| S3-3-20 | `connect-peer`: 取り消し・409・503・API_UNREACHABLE（4件） |
| PG-7-30 | `connections/view`: groupConnectState（6件）・needToDecide／`connect-group`: 欄の9件 |
| PG-7-31 | `connections/view`: groupAsOptions（4件）／`connect-group`: 5件 |
| PG-7-32 | `connections/view`: voteLines（12件）／`view-s3`: 状態の文（10件）／`notifications-s3`: 5件／`connect-group`: 決まらない形 |
| PG-7-33 | `connections/view`: endLabel・stageLine（4件）／`connect-group`: 一覧の10件 |
| PG-7-34 | `size-group`（5件）／`style-s3` 接続の線（6件）／`tokens-s3`（4項目）／`group-elements`（7件）／`view-text` 凡例（3件）／`graph-s3` 画面（6件） |
| PG-7-35 | (1) `group-s3`（1件） (2) `notifications-s3`（2件） |
| PG-7-36 | `notifications-s3`（1件） |
| PG-7-37 | `connect-group`（2件） |
| PG-7-38 | `group-layout`: デモの後の形 7キャンバス × 数え直し・実装（14件）＋前提・G9（2件） |
| T3-2-01 | `group-s3`（1件） |
| T3-3-01 | `dev-proxy/lookup`（4件） |
| UR3-1-20 | `focus`: focusTarget（4件） |
| UR3-1-21 | `focus`: applyFocus（4件） |
| UR3-1-22 | `style-s3`（8件。うち描画なしの Cytoscape.js 1件）／`graph-s3`: 動きを減らす時の transition-duration |
| UR3-1-23 | `focus`: startFocusPulse（4件）／`graph-s3`: 最初の表示・動きを減らす・注目が変わる・静かな取り直し・エラーの後・部品を外す（6件） |
| UR3-1-24 | `focus`: focusHint（4件）／`graph-s3`: 8件 |
| UR3-1-25 | `tokens-s3`（12件） |

手動の受入条件（画面）の手順は `docs/sprints/sprint-3-checklist.md` の「2. 画面の手順」に書いた（FB2-6-30・FB2-3-30・FB2-4-30・FB2-1-30・FB2-2-30・FB2-5-30・S3-1-30・S3-2-30・S3-3-30・PG-7-40・PG-7-41・UR3-1-30・T3-3-02・T3-2-02、ui-designer の申し送り）。T3-1-05 の画面の部分は api 側の C3-T15。

## 6. 疑義・決めたこと（architect・ui-designer・developer への申し送り）
1. **「選びを外す」操作が今の画面に無い**（UR3-1-23・UR3-1-24・UR3-1-30・graph.md §8.6 の「選びを外すと中心に戻る」）。MainScreen には選択を null に戻す所が無く、UI 仕様にも操作の定義が無い。画面のテストは書かず、`focusTarget`（選んでいない → 中心）と `focusHint`（選んでいない時の文）の純関数で代えた。操作を足すか、受入条件から外すかを ui-designer・architect に決めてほしい（手順書 C3-WUR1 の 4 も同じ扱い）
2. **「選んでいない・中心が自分以外」の画面の状態に届く操作が無い**（中心を替えるには人を選んでから「この人のつながりを見る」を押すので、選択が残る）。UR3-1-24 の「濃い線は、（中心の名前）さんのつながりです」は `focusHint` の純関数で確かめた
3. `matchMedia` が無い環境を「動きを減らす」として扱うこと（UR3-1-23）は、画面のテストでは確かめていない（画面の PC／スマホの判定も `matchMedia` を使うため、外すと別の所が壊れる）。developer は matchMedia を読む関数を純関数に出せば、その単体テストで確かめられる
4. `groupPositions` の2つ目の引数は「所属と接続をまとめた `{ group, peer }[]`」に決めた（graph-style.md §10.3 の「目標＝メンバーと接続しているピア（重ねて数えない）」）。別の引数で接続を渡す形にしたい時は、テストの直しを tester に戻す
5. 選択中の行の説明の区切り（「…を選んでいます」と「濃い線が…」の間の「。」）が `selectionLine` 側と `.graph-selection__hint` 側のどちらにあるかは決めていない。画面のテストは行の全文で確かめる。純関数 `focusHint` は「含む」で確かめた
6. FB2-6-21 で「既読の失敗の時に応答の message（例「データベースに接続できません」）を出さない」も確かめた（notifications.md §8.3 は一覧の上の一文だけを出すと書き、Sprint 2 の §3.3 も message を出していない）。もし message も出す実装にしたい時は ui-designer に確かめる
7. T3-3-01 の一時的な失敗（`EAI_AGAIN` など）は「開発の報告の決めごとどおり」なので確かめていない。developer の報告の後に、サイクル2 で決めごとのテストを足す
8. 接続だけのグループの置き場所（PG-7-34 (e)・graph-style.md §10.6 (e)）は、仕様の例（中心と接続したグループが中心から 80 以内）だと、目標を無視して (0,0) に置く実装でも通ってしまうので、「2次のピアとだけ接続したグループが、中心よりそのピアの近くに置かれる」に強めた
9. お知らせの `actionRequired` が false の接続の申請（賛否済み）は「閉じて出る」とした（notifications.md §8.2 の「最初の開閉 = actionRequired」のとおり）
10. 誘いの承認の後の一覧の静かな取り直し（PG-7-36）は、Sprint 2 のテストの偽の API（承認の後も返事待ちの一覧を返す）と合わない。既存のテストの偽の API を「返事の後は返事済みの一覧を返す」に直した（§4）。実装が取り直しの応答で項目を返事待ちに戻すこと自体は正しい振る舞い（サーバーが返事待ちと言うなら）なので、テストの方を現実に合わせた

## 7. 変更したファイル
- 新規: `packages/web/src/connections/view.test.ts`、`notifications/view-s3.test.ts`、`graph/size-group.test.ts`・`style-s3.test.ts`・`tokens-s3.test.ts`・`focus.test.ts`、`dev-proxy/lookup.test.ts`、`screens/busy-button-css.test.ts`、`App.connect-peer.test.tsx`・`App.connect-group.test.tsx`・`App.notifications-s3.test.tsx`・`App.unread-polling.test.tsx`・`App.group-s3.test.tsx`・`App.graph-s3.test.tsx`、`test/connect-screen.ts`・`test/seed-network-input.ts`
- 読み替え・追加: `packages/web/src/test/fixtures.ts`・`test/groups-screen.ts`・`test/group-layout-input.ts`、`notifications/view.test.ts`、`App.notifications.test.tsx`・`App.notifications-race.test.tsx`・`App.strict-mode.test.tsx`・`App.mobile-scroll.test.tsx`・`App.detail.test.tsx`・`App.graph-groups.test.tsx`・`App.group-detail.test.tsx`・`App.graph.test.tsx`・`screens/MainScreen.test.tsx`、`graph/group-elements.test.ts`・`group-layout.test.ts`・`view-text.test.ts`
- 手順書: `docs/sprints/sprint-3-checklist.md` の「2. 画面の手順」（api 側の節は変えていない）
- 実装のコード・仕様・api・shared は変えていない
