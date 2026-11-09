# Sprint 4 サイクル2 コードレビュー（web）

- 対象: `git diff 762190e..5f132ee -- packages`（ブランチ sprint/4。11 ファイル、+142／-33）
- 正本: ADR 0011 決定13 と「サイクル2 設計 追記」1〜6、`docs/design/ui/search.md` §5・§9、`graph.md` §2.3、`graph-style.md` §13.4・§13.5・§13.7.1・§13.8 (10)〜(16)、`docs/sprints/sprint-4.md` の受入条件と範囲の線引き 10
- 前サイクルの指摘: `sprint-4-C1-code-review-web.md`
- 確かめ: `docker compose exec -T web npm test` → 79 ファイル・1561 件すべて成功（コードは変えていない）

## 指摘（重大度順）

重大 0／要修正 0／提案 3

### [提案] packages/web/src/screens/connect/PeerConnectSection.tsx:178-179、packages/web/src/screens/connect/RequestList.tsx:118-121 — 返事（取り消し・承認・辞退）の応答の前に欄が外れた時のテストが無い
- 今回、返事の成功の後の図の取り直し（`onConnected`）と件数の取り直し（`refreshCount`）を、欄が出ているかの確かめの前に移した。グループの詳細の「接続の申請」の一覧（RequestList）の本人としての承認・取り消しの探し直しも、確かめの前で呼んでいる。実装は search.md §9 のメモ (1) と合っている
- ところが、欄が外れた後に応答が届く形のテスト（`App.search-refresh-c2.test.tsx` 194〜285 行）は、申請（送る）の3つ（ピアへの申請・グループへの接続の申請・自動成立）だけで、返事の側は欄が出たままの形しか無い（`App.search-refresh.test.tsx`・c2 の 409・404 の項）
- 失敗シナリオ: あとで誰かが `PeerConnectSection.respond` の `onConnected()`・`refreshCount()`（または `onRelationChanged()`）を `if (!feedback.isMounted()) return;` の後ろへ戻しても、テストは1件も落ちない。その時、詳細で「承認する」→ 応答の前に一覧の別の候補を選ぶ → 200 が届いても、図に新しい線が出ず（network を呼ばない）、未読件数も古いまま、左の一覧に「申請が届いています」が残る
- 修正の方向性（tester）: 次の2つを足す。(1) ピアの詳細で届いた申請を「承認する」→ 応答を止めて一覧の別の候補を選ぶ → 200 を返す → `GET /search` 1回・`GET /peers/{id}/network` 1回・`GET /me` 1回 (2) グループの詳細の「接続の申請」で、グループから自分あての申請を本人として承認 → 応答を止めて別の候補を選ぶ → `accepted` を返す → `GET /search` 1回・network 1回・`GET /me` 1回。取り消しなら `GET /me` は 0回

### [提案] packages/web/src/screens/GroupDetailView.tsx:109 — コメントの「ピアグループとしての申請（onCreated）」が、`onCreated` の役目と合わない
- `onCreated` は、あなた（ピア）としての接続の申請（GroupConnectSection.tsx:99）と、ピアグループとしての申請（GroupAsForm。同 206 行）の両方で呼ばれ、どちらも一覧に足すだけになった。コメントは「`onCreated` ＝ ピアグループとしての申請」と読める
- 失敗シナリオ: 読んだ人が「あなたとしての申請では `onCreated` は呼ばれない」と思い込み、`onCreated` の中に、ピアグループとしての申請の時だけの処理を足すと、あなたとしての申請でも動いてしまう
- 修正の方向性: 「`onRelationChanged` は、あなた（ピア）としての申請の成功と 409・404 の時だけ GroupConnectSection が呼ぶ。`onCreated`（一覧に足す）は、あなたとしての申請とピアグループとしての申請の両方で呼ぶ」のように書き直す

### [提案] packages/web/src/screens/connect/GroupConnectSection.tsx:40 — 口の説明が成功の時だけを書いている
- `onRelationChanged` の説明は「あなた（ピア）としての申請が終わった」だが、409・404 の失敗の時（104 行）にも呼ぶ。PeerConnectSection.tsx・RequestList.tsx の同じ口の説明も「関係が変わった」のままで、失敗の時に呼ぶことが書かれていない
- 失敗シナリオ: 口を受け取る側（useDetailConnect の `refreshSearch`）を直す人が、「成功の後だけ呼ばれる」と思って、応答の中身を見る処理を足すと、失敗の時の呼び出しで食い違う
- 修正の方向性: 3つの部品の口の説明に「成功、または 409・404 の失敗の時に呼ぶ（search.md §5）」を足す

## 前サイクルの指摘の反映確認（sprint-4-C1-code-review-web.md）
| 指摘 | 結果 | 確かめたこと |
|---|---|---|
| [要修正] 申請の成功の後の探し直しが、欄が外れた後に応答が届くと呼ばれない | 済 | PeerConnectSection.send は応答の直後（確かめの前）に `onRelationChanged`、自動成立なら `onConnected`・`refreshCount` も確かめの前（134〜138 行）。グループへの接続の申請は GroupConnectSection が新しい口 `onRelationChanged` を確かめの前で呼ぶ（95 行）。GroupDetailView の `onCreated` から探し直しを外し、ピアグループとしての申請（GroupAsForm）で呼ばれないことも保たれている。テストも3つ足されている（c2 の 195・223・239・267 行）。反映で別の問題は出ていない |
| [提案] キャンバスの読み上げ名「下の一覧」 | 済 | ui-designer が graph.md §2.3 を直し、`canvasLabel` は §2.3 の文言（「この図より前の「探す・一覧」にある「図の人を一覧で選ぶ」…」、グループがいる時の文、候補の文）とそろっている。一覧の `<summary>` の文言（view-text.ts 173〜176 行）から人数を除いたものと一致 |
| [提案] NoticesView の説明のコメントの位置 | 済 | `changesMyRelation` に自分の関係の説明、`isConnected` の上に元の説明が戻った |
| [提案] style.ts の z の範囲のコメント | 済 | 「奥の帯 620〜1380・手前の帯 1400〜1960」に直った。値 2000 は変わらず |
| [提案] 名前の間引きの線形の走査（申し送り） | 対象外 | 直す指摘ではなかった。今回 `outer` の印を1つ増やしただけで、比べる回数は変わらない。sprint-4.md・総合レビュー C1 に申し送りとして残っている |

## 確認した観点
- 仕様どおりか（ADR 0011 サイクル2 追記 1〜5、search.md §5・§9）
  - 探し直す失敗: 判定は `shouldRefreshSearchAfterError`（状態の番号が 409 か 404。コードで分けない）の1つにまとまり、ピアの詳細（申請・返事）・グループの詳細（接続の申請と「接続の申請」の一覧）・お知らせの返事の catch の5か所から同じものを使う。ADR の 2 の一覧のどのコードでも呼ぶ
  - 探し直さない失敗: 401 は先に返す。403・400・413・5xx・通信の失敗（`ApiClientError` でない時は状態 0）は false。テストの (4)(c) で確かめられている
  - メンバーとしての賛否: RequestList の catch は押す前の項目 `r` の端で分け、お知らせは押す前のお知らせの `groupRequest` の端で分ける（応答が無いため）。自分がメンバーのグループと自分（ピア）の間の申請は `CONNECT_OWN_GROUP` で作れないので、端に自分がいれば本人としての操作と決まる。ピアグループとして出した申請の取り消しも端に自分がいないので呼ばない（§5 の「ピアグループとして申請する」と合う）
  - 欄が外れた時: 探し直し・図と件数の取り直しはすべて確かめの前、詳細の中の表示の更新（申請中の文・結果の文・詳細の静かな取り直し・お知らせの項目のエラーと一覧の取り直し）は確かめの後。§5「詳細の中の表示の更新だけは、その詳細が出ている時にする」と合う
  - 自動成立: 図（network）・件数（`/me`）・探し直しを各1回、確かめの前で呼ぶ。失敗の時は図を取り直さない（ADR の 4。409 `ALREADY_CONNECTED` の既知の制限のとおり）
  - 誘いの承認・辞退: お知らせだけで扱い（ほかに `respondToInvitation` を呼ぶ所は無い）、成功・409・404 で呼ぶ
- 二重の呼び出し: 1つの操作で探し直しは成功か失敗のどちらか1回。詳細の取り直し（`refreshPeerDetail`・`refreshGroupDetail`）・お知らせの一覧の取り直し（`load`）は探し直しを呼ばない。図の取り直しも1回
- アンマウント後の副作用: 確かめの前で呼ぶのは MainScreen の口（`refreshIfShown`・`refreshNetwork`・件数）だけで、MainScreen は残っている。NoticesView の catch に確かめを足したので、閉じた後に項目のエラーを入れたり一覧を取り直したりしなくなった（改善）。`finally` の busy の片付けは前からのもので、React 18 では害が無い
- `placeLabels` の段3 の `hidden` の点の扱い（graph-style.md §13.4 (ii)・§13.5）
  - 段3・`back` true・`hidden` の時だけ `outer` を true。段3・段6・段7 は `'all'` で比べるので `outer` を見ず、結果が変わるのは段4・段5 だけ。段は小さい順に置くので、段4 を置く時には段3 の結果がそろう
  - 拡大率 0.5 未満は段3 が `continue` で `outer` にならないが、段4・段5 もすべて `hidden` なので結果に影響しない
  - 決まった順: `sorted` と `dots` は同じ添字で、並びは段・順・id で決まるので、入力の配列の順で結果が変わらない（§13.8 (7)）
- `toLabelItems` の先頭5つ（§13.4・§13.5・§13.8 (10)〜(16)）: 人の候補（探した順）→ グループの候補（探した順）、図にいない候補は飛ばす、自分は数えない、選んでいる候補・中心の候補も数える、6つ目からは候補でない時の段・順で `halo` は true、`inner` は段によらない、`back` は人で自分・中心でなくホップ 2 以上、グループは false。数は `GRAPH_TOKENS.labelMatchFirst`（tokens.ts と `GRAPH_TOKEN_SOURCE` の両方に足した）。`matchOrder` は MainScreen が `peerIds`・`groupIds` と同じ結果から作るので、探した順に無い候補（入力の順で決まる所）は起きない
- 読み上げ名（graph.md §2.3）: 文言が設計と一致
- テストの抜け: §9 のテスト例はすべてある。返事の側の「欄が外れた後」だけ無い（提案1）
- 読みやすさ: `refresh-on-error.ts` は短く、理由のコメントがある。口の説明のコメント2か所が成功の時だけを書いている（提案2・3）
- セキュリティ: 秘密らしき値・認証情報らしき値の書き込みなし。HTML として差し込む所は無い

## 総評
- 重大 0／要修正 0／提案 3
- 次へ進めるか: 可（提案1 のテストは動作確認の前か次のサイクルで足すとよい。提案2・3 はコメントだけ）
