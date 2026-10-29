# Sprint 3 サイクル2 レビュー（reviewer）

- 対象: `git diff 8c40861..HEAD`（HEAD 7a5ccbe、ブランチ sprint/3）。設計・UI 仕様・受入条件の追記、テスト、web の実装
- 根拠: `sprint-3-C1-overall-review.md` §4 の表、`sprint-3-C2-*.md` の報告（ac・design・ui・ui-redraw・test・test-2・test-3・dev-web・dev-web-2）
- 再現の確かめ: `docker compose exec -T web npm test` → 63ファイル・1146件すべて成功。web の typecheck・lint も成功
- 実装・文書・テストは変えていない。社内フックには止められていない

## 件数
重大 0 ／ 要修正 0 ／ 提案 4

## 1. 指摘（重大度の順）

### [提案] 1. packages/web/src/App.notice-view-redraw.test.tsx:444-596 — 仕様にある「もう一度「見る」を押した」場合のテストが無い
- 仕様: graph.md §8.3「取り直しの間にほかの操作をした時」に「もう一度「見る」を押した → 最後の要求の応答だけを使い、脈打ちはその「見る」の前の注目の点と比べて決める」とある。実装は `useNetworkGraph.ts` の `refreshNetworkHoldingPulse`（番号を替える）と `GraphCanvas.tsx` の `noteHold`（番号が替わった時だけ押す前の点を覚え直す）で、この動きを持っている
- 失敗シナリオ（守られていないこと）: `noteHold` の `heldPulse.current?.token !== hold.token` の比べを外して「最初の待ちの押す前の点」を保ち続ける形に壊しても、今の UR3-1 の6件はすべて通る（どのテストも「見る」を1回しか押さない）。逆に、2回目の「見る」の待ちで1回目の要求の応答を release と取り違える壊し方（`applyNetwork` の `holdToken === pulseHoldRef.current` を外す）も、6件では見つからない（1回目の要求は2回目の要求で `isCurrent` が偽になるので届かないが、その守りがテストで固定されていない）
- 補足（仕様の読み方）: 1回目の応答の前に同じ相手の「見る」を2回押すと、2回目の「押す前の注目の点」は1回目の待ちの間に替わった点（その相手）になり、成功しても脈打たない。仕様の文どおりだが、利用者は一度も脈打ちを見ないことになる。お知らせを開き直す必要があり、手元の通信では起きにくい
- 修正の方向性: tester が「1回目の応答を止めたまま、別の相手（鈴木 一郎など）の『見る』を押す → 2回目の応答で、2回目の相手の線が脈打つ。1回目の応答は使われない」を1件足す。同じ相手を2回押した時の扱い（脈打たないでよいか）は ui-designer が §8.3 に一言足すか、今のままでよいと記録する

### [提案] 2. packages/web/src/App.notice-view-redraw.test.tsx:533-552 — UR3-1-26 の「図か一覧で別の点を選ぶ」のうち、図で選ぶ場合が無い
- 受入条件 UR3-1-26（sprint-3.md:302）は「応答の前に図か一覧で別の点を選ぶ」。テストは一覧（`selectFromList('suzuki')`）だけ
- 失敗シナリオ: 今は図のノードを押した時も一覧と同じ `MainScreen.tsx:171` の `select` を通り、`dropPulseHold()` が呼ばれるので正しく動く。ただし、図の `onSelect` を別の関数に分けた時（`MainScreen.tsx` の肥大化の整理は Sprint 4 のバックログに入っている）に `dropPulseHold` を呼び忘れると、待ちが残ったまま図で選んだ点が脈打たず、応答の後に脈打つ（「その時にふつうに脈打ち始め」に反する）。今のテストはこれを見つけない
- 修正の方向性: tester が同じテストを図のノードの tap（Cytoscape.js の `emit('tap')`）でも1件行う。または、テスト名と受入条件の対応表に「図で選ぶ場合は `select` を共有しているので一覧のテストで代える」と書いて、Sprint 4 の分割の時の確かめに申し送る

### [提案] 3. docs/design/data-model.md:416-440（§3.3 の4「止まった時の直し方」の5・6）— 名前を直すと、同じ組の後ろの番号が繰り上がることを書いていない
- 失敗シナリオ: 開発 DB に「防災」が3つ（古い順に A・B・C）と「防災(2)」（D）がある。4 の SQL では B（`n`=2、`new_name`「防災（2）」）と D の2行が出る。手順どおり B を「防災 南地区」に直して 6 で流し直すと、今度は C が `n`=2 になり「防災（2）」で D とまたぶつかるので、C と D の2行が出る。作業する人は「直した B の名前がまたぶつかった」と取り違えるか、何度直しても行が出続けると感じて止めてしまいうる。手順の結果自体は、5→6 を繰り返せば最後は正しく0行になるので、DB を壊す危険は無い
- 修正の方向性: architect が 6 に「同じ組の名前を1つ直すと、その後ろのグループの番号が1つずつ繰り上がるので、別の行が出ることがある。そのときも 5 に戻る」と1文足す。安全さの確かめ（読み取りだけの SQL、api を止める、トランザクションの取り消しで Sprint 2 の状態に戻ることの確かめ、ほかの SQLSTATE では止める、ユーザーの許可）は十分で、SQL はマイグレーション `0002`（`db/migrations/0002_connections_and_requests.sql:84-96`）と同じ式・同じ並び順になっていることを確かめた

### [提案] 4. packages/web/src/screens/GraphCanvas.tsx:84-117・useNetworkGraph.ts:65-75 — 待ちの印 `release` が、使った後も `GraphState` に残る
- 動きの問題は無いことを確かめた: `release` は `heldPulse` が同じ番号の時だけ効き、`heldPulse` は最初の `syncFocus` で必ず消えるので、その後の大きさの変化による作り直し（`draw()` → `syncFocus(true)`）や選択の変化で再び脈打つことは無い。`refreshNetwork`・`retryNetwork`・`changeCenter` は `none` に戻す
- ただ、「待ち」の状態が `useNetworkGraph` の ref（番号）・`GraphState.pulseHold`（3状態）・`GraphCanvas` の `heldPulse`（番号と押す前の点）の3か所に分かれていて、どれが正本か読み取りにくい。`MainScreen.tsx` の肥大化と同じく、Sprint 4 で作りを見直す時に、`release` を使った後に `none` に戻す（または `heldPulse` 側だけで判定する）ことを検討してよい。サイクル2 では直さなくてよい

## 2. 総合レビュー C1 §4 の #1〜#13 の反映確認

| # | 内容 | 判定 | 確かめたこと |
|---|---|---|---|
| 1 | GraphCanvas: 大きさの変わらない通知では作り直さない | 済 | `GraphCanvas.tsx:121・147・210-212・226`。`draw()` で幅・高さを覚え、200ms 後に同じなら戻る。外す時に消す。大きさが変わった時は今までどおり作り直す（行き過ぎていない）。Cytoscape.js 自身も入れ物の ResizeObserver で `cy.resize()` を呼ぶので（`cytoscape.cjs.js` の onResize）、作り直しを省いても内部の大きさがずれることは無い。テスト `App.graph-pulse-resize.test.tsx` の1〜4（変わらない通知で3回脈打つ・拡大位置を保つ・変わった通知では作り直して止まる）。直す前のコードで失敗することは test.md §2 の表で確かめられている |
| 2 | `transition-duration` をミリ秒で | 済 | `style.ts:31・130`。`style-s3.test.ts` と `App.graph-pulse-resize.test.tsx` の5でちょうど 750／0 と比べる（弱いアサーションは解消） |
| 3 | 承認 200・自動成立 201 で手元の状態を替える | 済 | `PeerConnectSection.tsx:76-78・134・174`。`hop: 1`・`pendingRequest: null` を入れ、取り直しも残す。`App.connect-s3-c2.test.tsx:87-161` で取り直しの失敗（2種類）と応答待ちの間を、承認・自動成立の両方で確かめている |
| 4 | GroupAsForm の `votesSummary`（側がピア） | 済 | `GroupAsForm.tsx:45-51`。側がピアなら行をそのままつなぐ。相手がグループの時の文が変わらないことも `App.connect-s3-c2.test.tsx:189` で守っている。`startsWith('あなたは')` の文字列の判定を `withMyVote: false` に替えたのは良い |
| 5 | お知らせの開いた中で「あなたの賛否」の行を出さない | 済 | notifications.md §8.1 の追記・connections.md §5 の表、`connections/view.ts:120-141`、`notifications/view.ts:268-269`。状態の文 `groupRequestStatus` が返事待ちで賛否済みの時に「あなたは〜しました。」を出すので、情報は失われない。`App.notifications-vote-line.test.tsx` でお知らせはちょうど1回、グループの詳細では今までどおり出ることの両方を確かめている |
| 6 | ResizeObserver の流れのテスト・ちょうどの値 | 済 | #1・#2 の欄のとおり |
| 7 | `lookup.test.ts` の決めごと4つ | 済 | 11件。壊した写しで失敗することを test.md §3 の表で確かめている。7行目の注釈は替えてある |
| 8 | テスト補助の名前の重複 | 済 | `git grep` で `createGroup`・`seedLikeNetwork` の関数の定義は `packages/web/src/test/seed-like-network.ts:17` の1つだけ。`const`・`let` の形の定義も無い。手順書 C3-T22 の範囲に api を足してある |
| 9 | T3-1-05 | 未（動作確認の工程で行う予定） | このレビューの範囲外。§3.3 の手順書きは #10 のとおり |
| 10 | data-model §3.3 の止まった時の直し方 | 済（提案3 の1文を足すとなお良い） | 下の §4 |
| 11 | 成立のお知らせの「見る」で図も取り直す | 済 | ユーザー決定（案A）を graph.md §8.3・graph-style.md §11.3/§11.4・notifications.md §8.1 に書き、実装・テストがそれに合っている（下の §3）。手動 S3-2-31・PG-7-42 と手順書 C3-W1b・C3-W742 を足してある |
| 12 | sprint-3.md の改善候補・ログ | 済 | 改善候補 1〜5 が「済」、サイクルログに動作確認・総合レビューの行がある |
| 13 | UR3-1-30 の短い録画 | 未（動作確認の工程で行う予定） | このレビューの範囲外 |

## 3. 仕様と実装・テストの突き合わせ（観点2）と、新しい不具合の確かめ（観点3）

### 成立のお知らせの「見る」（graph.md §8.3、graph-style.md §11.3・§11.4、notifications.md §8.1）
| 仕様の項目 | 実装 | テスト |
|---|---|---|
| きっかけは `connection_request_accepted`・`group_request_accepted` の「見る」だけ。辞退・不成立・ほかの種類・開いただけでは取り直さない | `notifications/view.ts:283` の `redrawGraph`、`MainScreen.tsx:195-198` | `App.notice-view-redraw.test.tsx:376-441` |
| 今の中心のまま、読み込み中を出さない | `useNetworkGraph.ts` の `refreshNetworkHoldingPulse`（`centerIdRef`・`refreshing: true`） | 同 222-375（中心が自分以外・スマホ幅・503 を含む） |
| 押した時は脈打たず、注目の印だけ付け替える | `GraphCanvas.tsx:90-98` | 同 465（4秒進めても付かない、`is-focus-edge` は今の図の佐藤 花子） |
| 成功の後、押す前の点と違えば3回 | `GraphCanvas.tsx:99-116` | 同 465（3回・脈打つ線が新しい自分との線を含む・Cytoscape.js を作り直さない） |
| 押す前と同じ点なら脈打たない | 同上 | 同 498 |
| 失敗の時は脈打たない | `useNetworkGraph.ts:67`（成功の時だけ release） | 同 517 |
| 間にほかの点を選んだ → 待ちを捨て、ふつうの規則 | `MainScreen.tsx:177` の `dropPulseHold` | 同 533（一覧だけ。提案2） |
| 間に中心を変えた → 切り替え優先 | `useNetworkGraph.ts:118-122` | 同 554 |
| もう一度「見る」→ 最後の要求、その「見る」の前の点と比べる | `refreshNetworkHoldingPulse`・`noteHold` | 無し（提案1） |
| 動きを減らす設定では脈打たない | `startFocusPulse` のまま | 同 581 |

### 競合・後片付けで確かめた流れ（どれも問題なし）
- 「見る」の描画で、選択の変化と待ちの始まりが同じ描画に来る: effect の並びが「最新の値の写し → 作り直し → `noteHold` → 選択の枠 → 注目の点」なので、`noteHold` が `syncFocus` より先に押す前の点を覚える。注目の点が変わらない場合（今の図にいない相手を選び、注目が中心のまま）も `noteHold` の effect で覚える
- 待ちを捨てた後に古い番号の応答が届く: `holdToken !== pulseHoldRef.current` で release にならず、作り直しの `syncFocus(true)` で `heldPulse` が片付く
- 失敗・中心の切り替え: どちらも network が null になって `draw()` が走り、`heldPulse` が片付く
- 部品を外す時: `heldPulse`・`drawnSize` を消している（`GraphCanvas.tsx:225-226`）
- release の後の大きさの変化による作り直し: `heldPulse` が null なので脈打たない（提案4 の補足）
- 図の外の「作れたか確かめる」（`beginSelfNetwork`）: 「見る」が要求を始めた後は `networkStartsRef` が進むので応答を使わず、待ちを壊さない
- スマホ: お知らせの表示でも図は隠さない（`display: none` 等の指定が無い）ので、大きさの通知による作り直しで脈打ちが止まる流れは起きない。dev-web-2 §5 の実機の記録（PC・スマホとも 4.5秒ほど変化）とも合う
- 承認の後の状態: `setConnected` は応答の後に `feedback.isMounted()` を確かめてから呼ばれ、`patch` は今のピアの詳細だけに当たる。`peerConnectState` は `hop === 1` で「つながっている」になる（`connections/view.ts:14`）

## 4. data-model §3.3 の手順の安全性（観点5）
- 読み取りだけの SQL で洗い出し、書き換えは人が id を指定して1件ずつ行う。直す前に api を止め、適用履歴と表の有無でトランザクションが取り消されたことを確かめ、想定と違えば止める。ほかの SQLSTATE・インデックス名では手順を使わない。開発 DB と確かめ専用の DB だけが対象で、どちらもユーザーの許可が要る。認証情報は書かれていない
- SQL の式（NFKC・`lower`・2つ以上の空白の置き換え・`created_at` と `id::text COLLATE "C"` の並び・40文字の切り詰め）はマイグレーションと同じ
- 足りない点は提案3 の1文だけ

## 5. テストが意図を見張っているか（観点4）
- #1・#2・#7・UR3-1-26 は、壊した写しで失敗することを tester が表で示しており、確かめ方も妥当（作り直しの回数・脈打った回数・脈打つ線の id をちょうどで比べる）
- `App.notice-view-redraw.test.tsx` の待ち方の直し（Cytoscape.js を作り直す前提から、応答の図にだけある線が現れるのを待つ形へ）は仕様（graph.md §7）に合っており、`created.length` が変わらないことも確かめるので弱めていない
- 足りないのは提案1・2 の2件

## 前サイクルの指摘の反映確認
- 総合レビュー C1 の要修正1〜6: すべて済（要修正4 の T3-1-05 の実施は動作確認の工程で行う予定。手順書と §3.3 の文書は済）
- 総合レビュー C1 の提案1（不具合3・4）: 済。提案2（§3.3）: 済。提案3（改善候補・ログ）: 済。提案4（「見る」で図を取り直す）: 済（ユーザー決定の案A で実装）。提案5（Sprint 4 へ回すもの）: 回したまま（範囲を広げていない）。提案6（録画）: 未（動作確認の工程で行う予定）

## 確認した観点
1. 総合レビュー §4 の #1〜#13 の反映（足りない・行き過ぎ）
2. 仕様（graph.md §8.3・§4.2、graph-style.md §11.3・§11.4、notifications.md §8.1、connections.md §4.3・§5、data-model.md §3.3）と実装・テストの突き合わせ
3. 取り直しと脈打ちの競合（選択・中心の切り替え・失敗・押し直し・図の外の取り直し）、ResizeObserver の判定（Cytoscape.js 自身の大きさの追従を含む）、後片付け、承認・自動成立の後の手元の状態
4. テストの強さ（ちょうどの値か、壊した写しで落ちるか、受入条件 ID との対応）
5. §3.3 の手順の安全性（読み取りと書き換えの分離、取り消しの確かめ、対象の限定、許可）
6. セキュリティ: 差分に認証情報らしき値・他人の申請を操作できる抜け道は無い（web の表示の変更だけで、API の権限には触れていない）
7. 再現: web のテスト 1146件・型チェック・Lint が成功

## 総評
**可**（次へ進めてよい）。サイクル1 の総合レビューで直すとした所はすべて直っていて、新しく足した「見る」の取り直しも仕様と実装・テストが合っている。提案4件は、テストの穴（押し直し・図で選ぶ場合）と手順書の1文、作りの見直しの申し送りで、サイクル3 か Sprint 4 で扱えばよい。T3-1-05 と UR3-1-30 の録画は、このあとの動作確認で必ず行うこと。
