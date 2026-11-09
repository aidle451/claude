# Sprint 4 確認手順書（手動の受入条件）

- 受入条件の正本: `docs/sprints/sprint-4.md`。この手順書は手動の受入条件の「どう確かめるか」を書く
- 節の分け方: 「1. API・DB の手順」は api 側の tester、「2. 画面の手順」は web 側の tester が書く（同じファイルに見出しで分ける。2 は web 側が後ろに足す）
- コマンドはすべて Docker 経由。`.env` は読まない。Cookie はファイル（`/tmp/scb-<名前>.txt` のようにコンテナの外の作業用の場所）に保存して使い、値を文書・報告に書かない
- Sprint 4 の手動の受入条件（9件）はどれも画面の確かめ（S2-1-30・S2-2-30・S2-4-30・FB2-7-30・FB3-1-30・FB3-2-30・FB3-3-30・T4-1-03・T4-2-03）。この節は、画面の確かめの前に、同じデモの流れが API とデータで成り立つことを見る補助の手順（A1〜A6）を書く

## 1. API・DB の手順（api 側 tester）

### 1.0 共通の準備
- 起動: `docker compose up -d --build --wait` → `docker compose ps`（db・api・web が起動、api が healthy）
- シード: `docker compose exec -T api npm run db:seed`
- ピアの id の引き方: `curl -s http://localhost:3000/api/v1/peers | jq -r '.peers[] | select(.name=="山田 太郎") | .id'`（以下 `<山田>` のように書く）
- ログイン（例: 山田 太郎）: `curl -s -c /tmp/scb-yamada.txt -H 'Content-Type: application/json' -d '{"peerId":"<山田>"}' http://localhost:3000/api/v1/session`。以後 `-b /tmp/scb-yamada.txt` を付けて呼ぶ
- キーワード・サブネットは URL エンコードして送る（`curl -G --data-urlencode 'q=防災'` の形を使う）
- 毎回の確かめ: `docker compose logs --tail=100 api` にエラーの行（`INTERNAL_ERROR`・スタックトレース）が無い

### A1 デモ 1 の前提（S2-1-15 の実サーバーでの補足。S2-1-30・S2-2-30 の前に行う）
1. 山田 太郎でログイン
2. `curl -s -G -b /tmp/scb-yamada.txt --data-urlencode 'q=防災' http://localhost:3000/api/v1/search | jq '{peerTotal, groupTotal, peers: [.peers[] | {name, similarity, hop, pendingRequest: (.pendingRequest != null)}], groups: [.groups[].name]}'`
3. 佐藤 花子と共通のインターフェースを引く: `curl -s -b /tmp/scb-yamada.txt http://localhost:3000/api/v1/peers/<佐藤> | jq '.interfaces'` と山田 太郎の分（`/peers/<山田>`）を見比べ、共通の1つの id を `<共通>` とする（`GET /interfaces` の id）
4. `curl -s -b /tmp/scb-yamada.txt 'http://localhost:3000/api/v1/search?interfaceId=<共通>' | jq '[.peers[] | select(.name=="佐藤 花子") | {hop, pendingRequest}]'`
5. `curl -s -b /tmp/scb-yamada.txt http://localhost:3000/api/v1/search | jq '{peerTotal, n: (.peers | length), groupTotal, groups: [.groups[] | {name, memberCount, similarity, req: .pendingRequest, inv: (.pendingInvitation | if . == null then null else {from: .from.name, to: .to.name} end)}]}'`
- 期待結果: 手順2 で 200、`peers` が1人以上・うち1人以上の `hop` が 2 か 3、`peers` に1次の人（`hop` 1）と山田 太郎がいない、`groups` に「防災テックの会」が無い。手順4 で `佐藤 花子` が `hop` 2・`pendingRequest` null。手順5 で `peerTotal` と `n` が同じ、`groups` が3個（「防災テックの会」なし）・並びは似ている度の高い順、「まちの実証実験ラボ」だけ `inv` が `{from: 原田 颯太, to: 山田 太郎}`、`req` はどれも null

### A2 デモ 2 の前提（サブネット。S2-1-15 (4)(5)）
1. `curl -s -G -b /tmp/scb-yamada.txt --data-urlencode 'subnet=IT' http://localhost:3000/api/v1/search | jq '{peerTotal, peers: [.peers[].name], groups: [.groups[].name], groupTotal}'`
2. IT の人と1次を確かめる: `curl -s http://localhost:3000/api/v1/peers | jq -r '.peers[] | select(.subnet=="IT") | "\(.id) \(.name)"'` の各人について `curl -s -b /tmp/scb-yamada.txt http://localhost:3000/api/v1/peers/<id> | jq '.relationToMe.hop'`
3. `curl -s -G -b /tmp/scb-yamada.txt --data-urlencode 'subnet=日本の自治体' http://localhost:3000/api/v1/search | jq '[.groups[].name]'`
- 期待結果: 手順1 の `groups` がちょうど `["子どもの居場所づくり"]`・`groupTotal` 1。手順2 で `hop` が 1 の IT の人が1人以上いて、その人たちと山田 太郎が手順1 の `peers` に無く、ほかの IT の人は全員いる。`鈴木 一郎` が1次かを記録する（デモ 2 の話し方に使う）。手順3 がちょうど `["まちの実証実験ラボ"]`

### A3 入力の誤り・ログイン・書き込まない（S2-1-12〜S2-1-14 の実サーバーでの補足）
1. `curl -s -w '\n%{http_code}\n' http://localhost:3000/api/v1/search` → 401・`{"code":"UNAUTHENTICATED",...}`
2. `curl -s -w '\n%{http_code}\n' -b /tmp/scb-yamada.txt 'http://localhost:3000/api/v1/search?q=%ZZ'`、`'...?subnet='`、`'...?interfaceId=abc'`、`'...?q=a&q=b'` → どれも 400・`{"code":"VALIDATION_ERROR","message":"入力が正しくありません"}`
3. 探す前後で行数を比べる。ユーザー名・DB 名はコンテナの中の環境変数で組み立てる（値は `.env` から入り、文書には書かない。ヘルスチェックと同じ書き方）: `docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -t -c "select count(*) from connection_requests" -c "select count(*) from connections" -c "select count(*) from notifications" -c "select count(*) from group_connection_requests" -c "select count(*) from group_connection_votes" -c "select count(*) from group_invitations"'` → A1・A2 の探すを何回か行う → 同じコマンド
- 期待結果: 手順1・2 のとおり。手順3 の前後で6つの数が同じ。api のログに 500 の行が無い

### A4 自分の操作の後の探し直しの前提（S2-1-25・D-1 → D-4）
画面の S2-1-25 の手動の見え方の前に、API の結果が変わることを見る（終わったらシードし直す）
1. 山田 太郎の届いた申請を引く: `curl -s -b /tmp/scb-yamada.txt http://localhost:3000/api/v1/notifications | jq '[.notifications[] | select(.kind=="connection_request") | {id: .request.id, from: .actor.name}]'`。1件を `<申請>`・その人を `<相手>` とする
2. 条件なしで探し、`<相手>` が `pendingRequest.direction` `incoming` で出ることを見る（A1 手順5 の jq に `peers` の名前と向きを足す）
3. `curl -s -b /tmp/scb-yamada.txt -X POST http://localhost:3000/api/v1/connection-requests/<申請>/accept -w '\n%{http_code}\n'` → 200
4. 手順2 と同じに探す
5. 「まちの実証実験ラボ」の誘いを承認する（A1 手順5 の `inv` の id を `<誘い>` とする。`jq` で `.pendingInvitation.id` を出す）: `curl -s -b /tmp/scb-yamada.txt -X POST http://localhost:3000/api/v1/group-invitations/<誘い>/accept -w '\n%{http_code}\n'` → 200 → 条件なしで探す
6. `docker compose exec -T api npm run db:seed`
- 期待結果: 手順4 で `<相手>` が `peers` に無く、`peerTotal` が1減る。手順5 で「まちの実証実験ラボ」が `groups` に無く `groupTotal` が 2

### A5 決まった後の賛否の数（FB3-3-01 の実サーバーでの補足。FB3-3-30 の前に行う）
Sprint 3 の D-3 の手順（`佐藤 花子` →「防災テックの会」、メンバー3人が賛成）を API で通し、`高橋 涼` のお知らせの `votes` を見る（終わったらシードし直す）
1. 佐藤 花子・山田 太郎・鈴木 一郎・山崎 誠・高橋 涼でログイン。「防災テックの会」の id を `<防災>` とする（`curl -s -b /tmp/scb-yamada.txt http://localhost:3000/api/v1/peers/<山田> | jq '.groups'`）
2. 佐藤: `curl -s -b /tmp/scb-sato.txt -H 'Content-Type: application/json' -d '{"toGroupId":"<防災>"}' http://localhost:3000/api/v1/group-connection-requests | jq '{id, stage, votes}'` → 201・`stage` to。`id` を `<接続>` とする
3. 山田・鈴木・山崎の順に `curl -s -b /tmp/scb-<名前>.txt -X POST http://localhost:3000/api/v1/group-connection-requests/<接続>/approve | jq '{status, votes}'`（3人目で `status` accepted）
4. `curl -s -b /tmp/scb-takahashi.txt http://localhost:3000/api/v1/notifications | jq '[.notifications[] | select(.kind=="group_request_accepted") | .groupRequest.votes]'`
5. `docker compose exec -T api npm run db:seed`
- 期待結果: 手順4 の `votes` が `{side: "to", memberCount: 4, majority: 3, approvals: 3, rejections: 0, myVote: null, canVote: false}`。画面（FB3-3-30）では「決まった時: 賛成 3・反対 0」と出る

### A6 マイグレーションを足していない（T1-4-01 の読み替えの補足）
1. `git diff --stat main -- db/migrations packages/api/src/db/schema.ts`
- 期待結果: 出力が空（Sprint 4 は表・列・マイグレーションを変えない。data-model §3.4）

## 2. 画面の手順（web 側 tester）

- 作成: web 側 tester（サイクル1 テスト設計。報告 `docs/sprints/reports/sprint-4-C1-test-web.md`）
- 対象: 画面の手動の受入条件（S2-1-30・S2-2-30・S2-4-30・FB2-7-30・FB3-1-30・FB3-2-30・FB3-3-30）と、コードレビューで確かめる手動の受入条件（T4-1-03・T4-2-03）
- 並びはデモの台本（sprint-4.md「機能レビュー会のデモ項目と受入条件の対応」D-1〜D-5）の順。前の手順の状態を使うので、途中で入れ直した時は 2.0 の 5 からやり直す

### 2.0 共通のルール（画面）
1. 準備は 1.0 と同じ（起動・シード・`docker compose ps`）。画面は http://localhost:5173 。ブラウザは Playwright
2. 大きさ: PC 1280×800（左を開く・たたむ）と 1024×768（左を開く・たたむ）、スマホ 390×844。受入条件に「画素比 1 と 2」とあるものは、Playwright の `deviceScaleFactor` を 1 と 2 の両方で見る
3. 写しは `docs/sprints/img/sprint-4-<確認項目>-<pc|pc1024|sp>.png`（例 `sprint-4-W130-search-pc.png`）。録画（FB3-1-30・FB3-2-30）は Playwright の動画を同じ場所に `.webm` で置く
4. 毎回 `docker compose logs --tail=100 api web` と、ブラウザのコンソールのエラー・失敗した要求（4xx・5xx）を見る。エラーがあれば、画面が正しく見えても不具合として扱う
5. 最初に1回だけ `docker compose exec -T api npm run db:seed`（申請・接続・お知らせが入れ直しになる）。1. の A1〜A5 を先に行った時は、ここで入れ直してから始める
6. 図の中の状態（候補の印 `match`・名前の `label-hidden`・`label-above`・脈打ち `is-pulse`）は、Playwright の `page.evaluate` で数える。Cytoscape.js は描画先の要素（`.graph-canvas`）に登録（`_cyreg.cy`）を付けるので、それを読む（アプリに確かめ用の口を作らない）。式（`browser_evaluate` にそのまま渡す。出た値を報告に貼る）:
   ```js
   () => {
     const cy = document.querySelector('.graph-canvas')._cyreg.cy;
     const kind = (n) =>
       n.data('isGroup') ? (n.hasClass('match') ? '候補のグループ' : 'グループ')
       : n.data('isSelf') ? '自分' : n.data('isCenter') ? '中心'
       : n.hasClass('match') ? '候補' : `${n.data('hop')}次`;
     const people = cy.nodes('[hop], [?isGroup]');
     const count = (list) => list.reduce((acc, n) => ({ ...acc, [kind(n)]: (acc[kind(n)] ?? 0) + 1 }), {});
     const shown = people.filter((n) => !n.hasClass('label-hidden') || n.hasClass('is-selected'));
     return {
       zoom: cy.zoom(),
       shown: count(shown),
       all: count(people),
       above: cy.nodes('.label-above').length,
       match: cy.nodes('.match').map((n) => n.data('name')),
       pulse: cy.elements('.is-pulse').length,
     };
   }
   ```
   - 脈打ち（`is-pulse`）は付いている間だけ数が出るので、押した直後から 0.2 秒ごとに数回読む（Playwright の `browser_wait_for` の時間待ちと交互に）
   - `graph-style.md` §13.7 の `measure-labels.mjs` は scripts に無い。S2-4-30 の数は、この式で画面ごと・拡大率ごとに数えて §13.7 の表の形で残す（テスト設計レビュー C1 要修正）
7. 社内フック対策: 記録・報告に Cookie の値・認証情報らしき値を書かない

### W130（S2-1-30・デモ D-1・D-2）探して候補を選び、申請する
`山田 太郎` でログイン。PC 1280×800 とスマホ 390×844 の両方（スマホは「相手を探す」を開いてから）
1. キーワード「防災」で「探す」→ ピアの一覧が似ている度の高い順（行の「似ている度 N%」が下へ行くほど同じか小さい）。図の一覧の1次の人（「あなたから1次」）と自分が一覧にいない。ピアグループの一覧に「防災テックの会」が無い
2. 「インターフェースで絞る」を開き、`佐藤 花子` と共通のインターフェースの1つ（`佐藤 花子` の詳細のインターフェースから選ぶ）だけを選んで「探す」→ `佐藤 花子` の行が出る（「あなたから2次」）→ 行を押す → 詳細が出る → 詳細の「つながりを申請する」→ メッセージ「よろしくお願いします」→ 送る → 詳細が申請中になり、一覧の `佐藤 花子` の行に「申請中」が付く（自動で探し直す。`GET /search` が1回増える）
3. キーワードを消し、インターフェースを外し、サブネット「すべて」で「探す」→ ピアグループの一覧に3個。「まちの実証実験ラボ」に「誘われています」→ 行を押すとグループの詳細が出る
4. サブネット「IT」で「探す」→ ピアの一覧に1次の人（例 `鈴木 一郎`）がいない。ピアグループの一覧は「子どもの居場所づくり」だけで、上に「サブネット「IT」の人がメンバーにいるピアグループです。」。行を押す → 詳細のメンバーに `鈴木 一郎`（IT）がいる。「防災テックの会」は出ない
- 期待結果: 上のとおり。条件の行が最後に成功した条件と同じ（例「条件: サブネット「IT」」）。写し: (1)(2)(3)(4) の一覧（PC・スマホ）

### W230（S2-2-30・デモ D-1 の続き）候補が図で強調される
W130 の (1)〜(3) の後（(3) の条件なしの結果がある状態）。PC 1280×800（画素比 1 と 2）とスマホ 390×844（画素比 1 と 2）
1. 図の2次・3次にいる候補の点に黄色の輪（黄色の帯と濃い黄の細い線）があり、注目の線（濃い線）と見分けられる。凡例に「黄色の輪: 探した候補（図に N人・M個）」
2. 一覧から `佐藤 花子` を選ぶ → 注目の線が `佐藤 花子` の線に替わっても、黄色の輪は残る
3. 候補の誰か（図にいる2次の人）の詳細の「この人のつながりを見る」→ 中心になったその人が灰の円に黄色の輪で候補と分かる。新しい図の候補も黄色の輪。`GET /search` は増えない
4. 一覧で「図にいません」の付いた候補を選ぶ → 詳細が出て、選択中の行が「…は今の図には入っていません（詳細は右に出ています）」。図は作り直されない（`GET /peers/<id>/network` が増えない）
5. 自分を中心に戻し、条件なしで探す → 図にいるピアグループの候補（「防災テックの会」以外）の四角に黄色の輪。「防災テックの会」には無い → サブネット「IT」で探す → グループの黄色の輪が「子どもの居場所づくり」だけ（図にいれば）
- 期待結果: 上のとおり。写し: (1)(3)(5)（PC・スマホ、画素比 2）

### W330（S2-4-30・デモ D-3 の前半）拡大しても名前が重ならない
「防災」で探した後。PC 1280×800（左を開く・たたむ）とスマホ 390×844（画素比 1 と 2）
1. 最初の表示で出ている名前を数える（自分・中心・候補・1次・グループ・2次・3次ごと）
2. Playwright の `page.mouse.wheel`（PC）・ピンチ（スマホ。`touchscreen` か `cy.zoom` を 1.5・2・3 に）で拡大し、各拡大率で同じく数える。出ている名前どうし・名前と点が重ならないことを写しで見る
3. 図の人を1人選び、拡大率 0.5 まで縮める → 選んだ人と自分の名前が出たまま。0.5 未満では選んだ人の名前だけ
4. 候補の名前が2次・3次の名前より先に出る（入らない候補は名前が出ないが、黄色の輪と一覧で分かる）
- 期待結果: 拡大するほど2次・3次の名前が増え、どの拡大率でも出ている名前が重ならない。数は `graph-style.md` §13.7 の表の形（画面・拡大率・出る名前）で報告に残す。写し: 拡大率 1・1.5・2・3（PC 開く・たたむ、スマホ）

### W430（FB2-7-30・デモ D-3 の後半）ピアグループが輪と紛れず、名前が読める
`山田 太郎`、シードの直後（探していない状態）。PC 1024×768（左を開く・たたむ）・1280×800、スマホ 390×844（画素比 1 と 2）
1. どの大きさでも、ピアグループの四角が3周目（一番外の輪）の外に並ばない。四角とメンバーをつなぐ点線が短い（目標のメンバーの近く）
2. PC 1024 たたむ・1280 では、最初からグループの名前が読める（「防災テックの会」を含む）
3. スマホでピンチで拡大するとグループの名前が出る。グループを選ぶと名前が出て、中心・1次の円と名前に重ならない
- 期待結果: 上のとおり。写し: 各大きさの最初の表示と、スマホの拡大・選んだ時

### W530（FB3-1-30・デモ D-4 の前半）お知らせから承認すると新しい線が3回脈打つ
PC 1280×800（録画）。スマホ 390×844 は押してすぐ図までスクロールして見る
1. `山田 太郎` でお知らせを開き、届いている申請の1つ（シードの3件のどれか）の「承認する」を押す
2. 図に `山田 太郎` とその人の新しい線が出て、注目の線（自分の線）が3回太くなって止まる（4.5秒以内）
3. 動きを減らす設定（Playwright の `reducedMotion: 'reduce'`）で同じ操作 → 線は出るが脈打たない
- 期待結果: 上のとおり。録画: `sprint-4-W530-accept-pc.webm`

### W630（FB3-2-30・デモ D-4 の後半）一覧を開いても図の拡大・位置が保たれる
W530 の続き。PC 1024×768 と 1280×800（録画）
1. 図をホイールで拡大し、ドラッグで動かす → 左のペインの「図の人とピアグループを一覧で選ぶ」を開く・閉じる → 拡大・位置が戻らない
2. 人を選んで脈打っている途中に一覧を開く → 脈打ちが止まらない
3. 長い名前のグループ（例「まちの実証実験ラボ」）・人を選ぶ → 選択中の行が2行までで読め、超える時は2行目の終わりが「…」（PC 1024 で左を開いた時に確かめやすい）。行に `title` で全文がある
4. 探した後に左の「たたむ」→ 帯になる → 「開く」→ 探した結果と入力が残っている。たたんだまま窓を 1023px 幅にすると「相手を探す」と図の一覧が出て、1024px に戻すと帯に戻る
- 期待結果: 上のとおり。録画: `sprint-4-W630-list-pc.webm`

### W730（FB3-3-30・デモ D-5）決まった後のグループの申請のお知らせの賛否の数
Sprint 3 の D-3 の手順（`佐藤 花子` →「防災テックの会」に申請、メンバー3人が賛成して成立）の後。1. の A5 で API だけで成立させてもよい
1. `高橋 涼` でログインし、お知らせの「接続の申請の結果」（成立）の項目を開く
2. 「✓接続が成立しました。」の下に、見出し「「防災テックの会」のメンバーの賛否」と「決まった時: 賛成 3・反対 0」が出る。「メンバー N人」は出ない
3. 「防災テックの会」の詳細の「接続の申請」の終わった申請も同じ2行
- 期待結果: 上のとおり。写し: (2)(3)（PC・スマホ）

### W103（T4-1-03・T4-2-03）コードレビューで確かめる
developer の報告とコードを照らす（読むだけ。テストの実行は 1.0 のコマンド）
1. B1: 詳細の取り直しの口（`useDetailConnect` など）が hook に出て、`MainScreen.tsx` の行数が減った（`wc -l packages/web/src/screens/MainScreen.tsx` を main と比べる。Sprint 3 の終わりは 511 行）
2. B3: 脈打ちの「待ち」の状態（きっかけ・押す前の注目の点・線の組・要求の番号）を持つ所が1か所。developer の報告に書かれた状態・hook の名前で `grep -rn "<その名前>" packages/web/src` を行い、定義の行が1つの hook・部品だけにあることを見る（名前は実装が決めるので、手順書では決め打ちしない）
3. B4: `GraphCanvas.tsx` の脈打ちの所の説明に「見る」と、自分の操作による取り直しで注目の線が増えた時の規則（graph-style.md §15.1・§15.2）がある
4. B9: `packages/web/src/graph/focus.test.ts` がふつうの `import` で読み込んでいる（`grep -n "await import\|require(" packages/web/src/graph/focus.test.ts` の当たりが無い）
- 期待結果: 上のとおり。結果は動作確認の報告に書く

### 受入条件との対応（画面の節）
| 受入条件 | 手順 |
|---|---|
| S2-1-30 | W130 |
| S2-2-30 | W230 |
| S2-4-30 | W330 |
| FB2-7-30 | W430 |
| FB3-1-30 | W530 |
| FB3-2-30 | W630 |
| FB3-3-30 | W730（A5 で成立させてもよい） |
| T4-1-03・T4-2-03 | W103 |
