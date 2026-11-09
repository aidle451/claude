# Sprint 4 サイクル2 開発（web）

- 担当: developer（2026-11-03）
- ブランチ: sprint/4（HEAD 762190e の上。コミットはしていない）
- 始める前: web 1561 件中 47 件が失敗（実装待ち。`sprint-4-C2-test-web.md`・`-test-review-fix.md` の内訳どおり）
- 終わった後: web 1561 件すべて成功（3回続けて流して3回とも）。テスト・仕様は変えていない

## 1. 直したこと

### 1.1 R1・P2 探し直し（ADR 0011 決定13 のサイクル2 設計 追記、search.md §5・§9、notifications.md §9.4）
- 新しい純関数 `shouldRefreshSearchAfterError(err)`（`packages/web/src/search/refresh-on-error.ts`）。応答の状態が 409 か 404 なら true（エラーコードでは分けない）。403・400・413・401・5xx・通信の失敗は false
- 呼ぶ所（成功の時は API の応答を受けた直後、`isMounted()` の確かめの前。失敗の時は 401 を除いた直後、確かめの前）
  - `PeerConnectSection.send`: 成功で探し直し。自動成立（201 accepted）の図の取り直し（`onConnected`）・件数の取り直し（`refreshCount`）も確かめの前へ移した。詳細の中の表示（申請中の文・結果の文・静かな取り直し）は確かめの後のまま。catch で 409・404 なら探し直す
  - `PeerConnectSection.respond`（取り消し・承認・辞退）: 探し直しは前から確かめの前。承認の図の取り直し・承認と辞退の件数の取り直しも確かめの前へ。catch で 409・404 なら探し直す
  - `GroupConnectSection.send`（あなた（ピア）としての接続の申請）: 新しく `onRelationChanged` を受け取り、応答の直後に呼ぶ。catch で 409・404 なら呼ぶ。前は `GroupDetailView` の `onCreated` の中（確かめの後）で `involvesMeAsPeer` を見て呼んでいたので、それを外し、`onCreated` は一覧に足すだけにした（ピアグループとしての申請（`GroupAsForm`）は同じ `onCreated` を使うが、探し直さない。これまでも `involvesMeAsPeer` が false で呼んでいなかった）
  - `RequestList.act`（グループの詳細の「接続の申請」の一覧）: 成功は前から確かめの前に `involvesMeAsPeer(res)` で呼んでいた。件数・図の取り直しも確かめの前へ移した。catch では応答が無いので、**押す前の項目 `r` の向き**（`involvesMeAsPeer(r, selfId)`）が true で、かつ 409・404 の時だけ呼ぶ。メンバーとしての賛否（自分というピアが端でない）はどの失敗でも呼ばない。`ALREADY_VOTED`・`REQUEST_NOT_PENDING` の分岐の `if (!mounted.current) return` より前に呼ぶ（申し送り §4 のとおり）
  - `NoticesView.reply`: catch で、自分の関係の返事（誘い・ピアどうしの申請はいつも、接続の申請はお知らせの `groupRequest` の端に自分（ピア）がいる時）で、かつ 409・404 なら呼ぶ。判定の関数 `isMyRelationReply`。そのすぐ後に `if (!mountedRef.current) return` を足し、お知らせを閉じた後は項目のエラー・一覧の取り直し（`load(true, …)`）をしない（テスト設計の申し送り 2）
- 判定の純関数は、ピアの詳細・グループの詳細（欄と一覧）・お知らせの返事の catch から同じものを使う。メンバーとしての賛否の catch では、向きの判定で外れるので使われない

### 1.2 R2 名前を先に置く候補は先頭5つ（graph-style.md §13.4・§13.5・§13.8 (10)〜(16)、calc2 §5）
- `graph/tokens.ts`: `GRAPH_TOKENS.labelMatchFirst = 5`、`GRAPH_TOKEN_SOURCE.labelMatchFirst = '--graph-label-match-first'`（tokens.css の値は前からある）
- `graph/labels.ts` の `toLabelItems`:
  - `firstMatches()` で、図にいる候補を人の候補（探した順）→ グループの候補（探した順）の順に数え、先頭 `labelMatchFirst` 個の id の集合を作る。自分は数えない。選んでいる候補・中心の候補も数える。探した順に無い候補は最後（入力の順）
  - その集合にある候補だけを段3。ほかの候補は候補でない時と同じ段・順（`halo` は true のまま）。`inner` は今のまま
  - `back` を付ける（人で、自分・中心でなく、ホップ 2 以上なら true。グループは false）
- `graph/label-place.ts`: `LabelItem` に `back?: boolean` を足した。点の一覧の `outer` を段6・段7 で始め、段3 の名前を `hidden` と決めた時、その点が `back` なら `outer` を true にする（並べた順の添字で引く）。段は小さい順に置くので段4・段5 を置く時には段3 の結果がそろう
- `applyLabelPlacement` の引数は変えていない

### 1.3 P3 読み上げ名（graph.md §2.3）
- `graph/view-text.ts` の `canvasLabel`: 「…。図の人は、この図より前の「探す・一覧」にある「図の人を一覧で選ぶ」からも選べます。」（グループがいる時は「図の人とピアグループ（n個）は、…「図の人とピアグループを一覧で選ぶ」…」）。候補がある時は後ろに「探した候補は黄色の輪で示しています。」が続く（今のまま）

### 1.4 P11 コメント2件
- `NoticesView.tsx`: 「つながり・接続・参加ができた返事か（図を静かに取り直す）」を `isConnected` の上に戻し、`changesMyRelation` には「自分（ピア）の関係が変わる返事か（探し直す。グループのメンバーとしての賛否では false）」を書いた
- `graph/style.ts:196`: z の範囲を「人とグループの z（奥の帯 620〜1380・手前の帯 1400〜1960。elements.ts の frontZ）より上」に直した（値 2000 は変えていない）

## 2. 変更したファイル
- 新規: `packages/web/src/search/refresh-on-error.ts`
- 変更: `packages/web/src/screens/connect/PeerConnectSection.tsx`、`packages/web/src/screens/connect/GroupConnectSection.tsx`、`packages/web/src/screens/connect/RequestList.tsx`、`packages/web/src/screens/GroupDetailView.tsx`、`packages/web/src/screens/NoticesView.tsx`、`packages/web/src/graph/labels.ts`、`packages/web/src/graph/label-place.ts`、`packages/web/src/graph/tokens.ts`、`packages/web/src/graph/view-text.ts`、`packages/web/src/graph/style.ts`

## 3. 実行したテスト・Lint

| コマンド | 結果 |
|---|---|
| `docker compose exec -T web npm test`（1回目） | 79 ファイル・1561 件すべて成功 |
| 同（2回目） | 79 ファイルすべて成功 |
| 同（3回目） | 79 ファイルすべて成功 |
| 同（4回目。件数を記録） | 1561 件すべて成功（70 秒）。時間切れ 0 |
| `docker compose exec -T web npm run typecheck` | エラー 0 |
| `docker compose exec -T web npm run lint` | 警告・エラー 0 |
| `docker compose exec -T web npm run format:check` | すべて整形済み |
| `docker compose exec -T api npm test` | 47 ファイル・704 件すべて成功 |
| `docker compose exec -T api npm test -w @scb/shared` | 3 ファイル・10 件すべて成功 |

## 4. §13.7.1 の計算の取り直し（本物の関数。calc2 との照合）
- 方法: 一時のテストファイル（`packages/web/src/graph/` に置き、終わって消した）を web のコンテナの Vitest で動かした。図の入力は `test/seed-network-input.ts`、探した結果は api の `buildSeedData()` から作った入力を API と同じ純関数 `searchCandidates`（キーワードは `searchWords`）に入れて作った（自分からのホップはシードのつながりを幅優先で数えた）。キャンバスは見込みの6つ・最初の表示の拡大率、選択なし・自分＝中心。呼んだのは本物の `toGraphElements`・`toGroupElements`・`graphScale`・`applyMatch`・`applyLabelPlacement`（中で `toLabelItems`・`placeLabels`）。重なりはテストの道具 `overlapsOf`（名前と点を含む。点の段・`back` は `toLabelItems` の出力から付けた）
- 図にいる候補と先頭5つ: 条件なし 40人・3個（高橋 涼・渡辺 葵・伊藤 蓮・近藤 美穂・佐藤 花子）、防災 5人（森 由美・藤田 恵・前田 智也・石川 奈々・阿部 浩二）、データ分析 3人（高橋 涼・近藤 美穂・佐藤 花子）。calc2 と同じ

| 入力 | キャンバス（拡大率） | 1次 | 候補（2次・3次・G） | 候補でない 2次・3次 | グループ | 先頭5つのうち出た名前 | 重なり |
|---|---|---|---|---|---|---|---|
| 探す前 | PC 1280 開（1） | 7/7 | — | 0・18 | 4/4 | — | 0 |
| 〃 | PC 1280 たたむ（1） | 7/7 | — | 10・19 | 4/4 | — | 0 |
| 〃 | PC 1024 たたむ（1） | 7/7 | — | 2・19 | 4/4 | — | 0 |
| 〃 | PC 1024 開（0.959） | 7/7 | — | 0・4 | 2/4 | — | 0 |
| 〃 | スマホ 390（1） | 7/7 | — | 0・6 | 3/4 | — | 0 |
| 〃 | スマホ 375（0.968） | 7/7 | — | 0・4 | 1/4 | — | 0 |
| 条件なし | PC 1280 開 | 7/7 | 0・17・3 | 0・0 | 4/4 | 0 | 0 |
| 〃 | PC 1280 たたむ | 7/7 | 10・19・3 | 0・0 | 4/4 | 3（高橋 涼・渡辺 葵・伊藤 蓮） | 0 |
| 〃 | PC 1024 たたむ | 7/7 | 2・18・3 | 0・0 | 4/4 | 0 | 0 |
| 〃 | PC 1024 開 | 7/7 | 0・4・2 | 0・0 | 2/4 | 0 | 0 |
| 〃 | スマホ 390 | 7/7 | 0・6・3 | 0・0 | 3/4 | 0 | 0 |
| 〃 | スマホ 375 | 7/7 | 0・4・1 | 0・0 | 1/4 | 0 | 0 |
| 防災 | PC 1280 開 | 7/7 | 0・3・0 | 0・15 | 3/4 | 3（前田 智也・石川 奈々・阿部 浩二） | 0 |
| 〃 | PC 1280 たたむ | 7/7 | 0・3・0 | 10・16 | 4/4 | 3（同じ） | 0 |
| 〃 | PC 1024 たたむ | 7/7 | 0・3・0 | 2・16 | 4/4 | 3（同じ） | 0 |
| 〃 | PC 1024 開 | 7/7 | 0・1・0 | 0・2 | 2/4 | 1（阿部 浩二） | 0 |
| 〃 | スマホ 390 | 7/7 | 0・1・0 | 0・5 | 3/4 | 1（阿部 浩二） | 0 |
| 〃 | スマホ 375 | 7/7 | 0・1・0 | 0・2 | 1/4 | 1（阿部 浩二） | 0 |
| データ分析 | PC 1280 開 | 7/7 | 0・0・0 | 0・18 | 4/4 | 0 | 0 |
| 〃 | PC 1280 たたむ | 7/7 | 1・0・0 | 9・19 | 4/4 | 1（高橋 涼） | 0 |
| 〃 | PC 1024 たたむ | 7/7 | 0・0・0 | 2・19 | 4/4 | 0 | 0 |
| 〃 | PC 1024 開 | 7/7 | 0・0・0 | 0・4 | 2/4 | 0 | 0 |
| 〃 | スマホ 390 | 7/7 | 0・0・0 | 0・6 | 3/4 | 0 | 0 |
| 〃 | スマホ 375 | 7/7 | 0・0・0 | 0・4 | 1/4 | 0 | 0 |

- **結論: calc2 の H5 の数（§2.1〜§2.3 の H5 の行と探す前の行）と、全入力・全キャンバスで一致した**。出た候補の名前も同じ。重なり（名前どうし・名前と点。段4・段5 の名前は外側の点 (i)(ii) を除く）は全部 0
- したがって §13.7.1 の合格の条件 1〜5 は、calc2 と同じく満たす（条件 1 の (1-4) の違い、村上 詩織・中島 杏 ↔ 三浦 愛 は calc2 §4 のとおり）。拡大（1.5・2・3）の数は今回も計算していない（動作確認で数える）

## 5. 仕様・テストへの疑義、残課題
1. 純関数 `shouldRefreshSearchAfterError` 自体の単体テストは無い（画面のテストで 409・404・403・503・通信の失敗などの振る舞いは確かめられている）。状態ごとの表のテストが要るなら tester が足す
2. 振る舞いの小さな変化（テストは通る。仕様の search.md §9 のメモ (1) に合わせた）: 詳細・一覧での成功の後の図の取り直し（成立した時）・件数の取り直しを、`isMounted()` の確かめの前に移した。そのため、応答の前に詳細を離れた時も、ピアどうしの承認・辞退、グループの一覧の承認・賛否（取り消しを除く）の後に `GET /me` を1回呼び、成立なら図を静かに取り直す（前は離れていると呼ばなかった）。メンバーとしての賛否の成立でも同じ（探し直しは呼ばない）
3. お知らせからの返事の成功の後の件数の取り直し（`NoticesView` の `refreshCount`）は、お知らせを閉じた後は今までどおり呼ばない（中で `mountedRef` を見ている）。仕様は自動成立（詳細からの申請）についてだけ件数の取り直しを求めているので変えていない。30秒ごとの取り直しで追いつく
4. 409 `ALREADY_CONNECTED` の後は図を取り直さない（search.md §5 の既知の制限のとおり）
5. `label-place.ts:75-81` の全件の比べ（n²）は後のスプリントへ送る扱いのまま（総合レビュー C1 P11）
