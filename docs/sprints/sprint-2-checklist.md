# Sprint 2 動作確認の手順書（手動の受入条件）

- 対象: `docs/sprints/sprint-2.md` の受入条件のうち、種別が「手動」のもの（16件。Sprint 2 に「人」は無い）と、自動の受入条件のうち実ブラウザ・実サーバーでしか確かめられない部分（C2-A1・C2-A2・C2-640・C2-224）、テストの揺れの確かめ（C2-F1）
- 使う場面: 動作確認（モードC）の R1（正常系）・R2（異常系・状態変化）・R3（ゼロからの再現）、および機能レビュー会
- 作成: tester（サイクル1 テスト設計。報告 `docs/sprints/reports/sprint-2-C1-test.md`）
- 改訂: tester（サイクル2 テスト設計。報告 `docs/sprints/reports/sprint-2-C2-test.md`）。動作確認 C1 の手順書の不備3件（C2-A1 手順5 の日本語の本文、C2-R2b の期待の文言、C1-402 の一覧）を直し、C2-105 を「並行しない時間に行う」形に書き直し、C2-224（PG-2-24 の実ブラウザ）・C2-231（PG-2-31）・C2-331（PG-3-31）・C2-F1（時間のテストの揺れ）を足し、C2-630 をサイクル2 の置き方（graph-style.md §4.6.3・§9.2）に合わせた
- 改訂: tester（サイクル3 テスト設計。報告 `docs/sprints/reports/sprint-2-C3-test.md`）。一時停止（`pause db`）を使う手順（C2-224・C2-231）に、ADR 0005「Sprint 2 サイクル3 追記」の順序・温め方・時間・やり直しの上限を入れた（共通のルール9〜11）。動作確認 C2 の手順書の不備4件（`sprint-2-C2-check.md` §6）と参考1・参考6、C2-F1 の測り方（一番速い回）を直した。PG-2-24 (5)（結果の文の後ろに続ける）の実ブラウザの期待を C2-224 に入れた。サイクル3 の動作確認の項目（§8: ゼロからの再現・参考5 の要求の記録・MainScreen の分割の前後の比較・C2-F1 の10回・会の直前の準備）を足した
- 改訂: tester（サイクル3 テスト設計レビューの反映。報告 `docs/sprints/reports/sprint-2-C3-test-fix.md`）。C3-SPLIT の「分ける前」の時点と取り方を1つに決め、選ぶ・中心を変える操作を手順3 に足した。C3-P5 を1回分の手順として並べ直した。C3-COUNT（「個」の終わりの確かめ）を足した。C2-224 手順3 の一覧が失敗で届いた回と、201 が「お知らせ」より先に届いた回の扱い、C3-R3 の期待結果の範囲を書いた
- 「自動」の受入条件は Vitest のテストで確かめる（報告の対応表）。Sprint 0・1 の手動の確認（`sprint-0-checklist.md`・`sprint-1-checklist.md`）は、劣化の確認として引き続き使う。その時の読み替え: 画面・応答の「タグ」は「インターフェース」、`GET /me`・`POST /session` の本文に `"unreadNotificationCount":<数>` が加わる（シードの直後の 山田 太郎 は 1）、network の応答に `groups`・`memberships` が加わる

## 共通のルール
`sprint-1-checklist.md` の「共通のルール」1〜10 をそのまま使う。Sprint 2 で足すこと・変えることは次のとおり。

1. スクリーンショットは `docs/sprints/img/sprint-2-<確認項目>-<pc|sp>.png` に保存する（例 `sprint-2-C2-630-graph-pc.png`）。画面は PC 幅（1280×800）とスマホ幅（375×812）の両方。受入条件で大きさが決まっている確認（PG-6-30 の 390×844）はその大きさでも行う
2. id の調べ方（`sprint-1-checklist.md` の共通のルール9）に、Sprint 2 のデモの人を足す。グループの id は名前から決まる（data-model §4.4）
   ```sh
   docker compose exec -T api node -e "fetch('http://127.0.0.1:3000/api/v1/peers').then(r=>r.json()).then(b=>{for(const n of ['山田 太郎','佐藤 花子','鈴木 一郎','原田 颯太'])console.log(n, b.peers.find(p=>p.name===n).id)})"
   ```
   グループの id は、ログインした Cookie で `GET /api/v1/peers/<山田 太郎の id>/network?depth=3` の `groups` から読む（C2-A1 の手順3）
3. ログインし直す時は、ヘッダーの「ログアウト」→ ログイン画面で選ぶ（Sprint 2 にユーザーの切り替えは無い）。お知らせの件数はログインした時の値で、同じ画面のまま別のブラウザで誘われても増えない（ADR 0009。不具合として扱わない）
4. 確認でピアグループを作ると、開発 DB にグループ・お知らせが増える。確認を最初からやり直す時は `docker compose exec -T api npm run db:seed` で入れ直す（シードは1つのトランザクションで全体を入れ直す。T2-1）。R3 のデモの通しの前にも入れ直す
5. 計測の道具（`e2e/manual/`）の入れ方は `sprint-1-checklist.md` の共通のルール10。Sprint 2 で `label-overlap.js` の出力に `groups`（ピアグループの点・名前の重なり）を足した。`measure-labels.mjs` の `--select <名前>` はグループの名前も選べる（一覧の行の名前の先頭で探す）
6. 社内フック対策: 確認の記録・報告に Cookie の値・認証情報らしき値を書かない。`git grep` の結果を貼る時も同じ
7. ちょうど n バイトの本文のファイルを作る道具（C2-A2 で使う）。端末を開いたら最初に1回定義する。本文は ASCII だけで書く（Windows の端末から docker へ日本語の引数を渡すと文字コードが変わることがあるため）
   ```sh
   mkbody() { docker compose exec -T api node -e "const b=process.argv[1],n=Number(process.argv[2]);process.stdout.write(b+' '.repeat(n-Buffer.byteLength(b)))" "$1" "$2"; }
   ```
   使い方: `mkbody '<JSON>' <バイト数> > <ファイル>`（JSON の後ろを空白で埋める）。作った後に `wc -c < <ファイル>` で値を確かめる
8. 日本語を含む本文のファイルを作る道具（サイクル2 で追加。動作確認 C1 の手順書の不備1）。Windows の端末から curl の `-d` に日本語を直接書くと、本文が UTF-8 でなくなる（C1 では文字化けしたグループができた。サイクル2 の api では 400 `VALIDATION_ERROR` になる。PG-2-11）。日本語は JSON の `\uXXXX` で ASCII だけで書き、コンテナの node で UTF-8 のファイルにしてから `--data-binary @<ファイル>` で送る
   ```sh
   mkjson() { docker compose exec -T api node -e "process.stdout.write(JSON.stringify(JSON.parse(process.argv[1])))" "$1"; }
   ```
   使い方: `mkjson '{"name":"API\u78ba\u8a8d\u306e\u4f1a"}' > <ファイル>`。中身の確かめは `docker compose exec -T api node -e "console.log(require('fs').readFileSync(0,'utf8'))" < <ファイル>`（端末に `cat` で出すと Windows では化けて見えることがあるが、ファイルは正しい。確かめる時は端末ではなく、ブラウザか API の応答で見る）

9. **一時停止（`docker compose pause db`）を使う手順の決まり**（サイクル3 で追加。ADR 0005「Sprint 2 サイクル3 追記」。動作確認 C2 の不備1・4）。一時停止の間、api の要求は「空いている DB の接続があれば待ち続け、画面が5秒で打ち切る」か「約2秒で 503」のどちらかになり、どちらになるかは**待たせたい要求を送る時点**で空いている接続が残っているかで決まる。待ち続ける流れを確かめる手順（C2-224・C2-231）は、次の順で行う
   1. 待たせたい要求の直前までの画面の操作を済ませる（作るなら、表示を開いて名前・目的・インターフェースを入れる。「作る」はまだ押さない）。**一時停止の後に、その手順で決めたもの以外の読み込み**（作るの表示を初めて開いた時のインターフェースの一覧など）を起こさない。温めた接続を使ってしまう
   2. 端末で温める道具（下の `warmpause`）を実行する。死活確認 `GET /api/v1/health`（認証は要らない。1件ごとに接続を1本使う）を8件同時に送り、**8件すべて 200 の時だけ**続けて `docker compose pause db` を行う。200 でないものがあれば一時停止せずに止まる（その時は数秒おいてもう一度）
   3. 出力の最後に `paused` が出たら、**すぐに**待たせたい要求を送る（画面で「作る」を押す）。温めてから数秒以内、10秒を超えない（空いている接続は使われないまま約10秒で閉じられ、一時停止の後は死活確認が3秒ごとに1本ずつ使う）
   ```sh
   warmpause() { for i in 1 2 3 4 5 6 7 8; do curl -s -o /dev/null -w '%{http_code}\n' --max-time 3 http://127.0.0.1:3000/api/v1/health & done > /tmp/warm.$$; wait; ok=$(grep -c '^200$' /tmp/warm.$$); rm -f /tmp/warm.$$; echo "warm 200: $ok/8"; if [ "$ok" = 8 ]; then docker compose pause db && echo paused; else echo 'not paused'; fi; }
   ```
   - 使い方: `warmpause`。戻す時は `docker compose unpause db` → `docker compose ps` で db と api が healthy に戻るまで待つ
   - Git Bash（Windows）で動く形にした（`/tmp` は Git Bash の一時の場所で、リポジトリの外）。Playwright のブラウザで操作する時は、`warmpause` を端末で走らせ、`paused` を見てからすぐに Playwright でボタンを押す（10秒を超えたら unpause からやり直す。共通のルール10 のやり直しに数えない）
   - 秘密の値は使わない（死活確認は Cookie が要らない）
10. **一時停止の手順のやり直し**: 温めても待たせたい要求が約2秒で 503（「データベースに接続できません」。補足の文と「作れたか確かめる」は出ない。PG-2-22 の 503 の流れ）になった回は、手順の前提が成り立たなかった回とする（不具合にしない。作成は行われていない）。やり直しは「`docker compose unpause db` → api が healthy に戻るまで待つ → 入力が残っていることを見る → `warmpause`（8件すべて 200）→ すぐ要求を送る」。**やり直しは2回まで**。3回続けて約2秒の 503 になった時は不合格とし、手順書の不備として記録して architect・developer に回す（画面が打ち切りを扱えなくなった・api が待たずに 503 を返すようになった、などの劣化と区別するため）。何回目で合格したか（1〜3回目）と、503 になった回の時間（共通のルール11 の記録）を残す
11. **要求の時間と結果を機械で記録する道具**（サイクル3 で追加。秒を人の目で測らない）。画面を開いたら、ブラウザの開発者ツールのコンソール（Playwright なら `browser_evaluate`）で1回入れる。画面の要求はすべて `fetch` を通るので、要求ごとに「方式・URL・結果（`ok` と status、または `err` と例外の名前）・送ってから結果までの ms」が `window.__reqlog` に残る。再読み込みで消えるので、読み込み直した後は入れ直す
   ```js
   window.__reqlog = []; const origFetch = window.fetch; window.fetch = (...args) => { const started = performance.now(); const url = String(args[0] && args[0].url ? args[0].url : args[0]); const method = (args[1] && args[1].method) || 'GET'; return origFetch(...args).then((res) => { window.__reqlog.push({ method, url, result: 'ok', status: res.status, ms: Math.round(performance.now() - started) }); return res; }, (err) => { window.__reqlog.push({ method, url, result: 'err', name: err && err.name, ms: Math.round(performance.now() - started) }); throw err; }); };
   ```
   - 読む時: `JSON.stringify(window.__reqlog)`（Cookie の値は入らない）。画面の打ち切り（5秒）は `result: 'err'` で `name` が `AbortError` か `TimeoutError` の行になる。報告にはその行をそのまま貼る
   - 開発者ツールの「ネットワーク」の時間で見てもよいが、合否はこの記録の `ms` で決める
12. **読み上げの文の確かめ方**（サイクル3 で明記。設計 C3 の申し送り §7-5）: 実ブラウザでの読み上げの確かめは、DOM の `role="status"` の要素の中身（`textContent`）で行う。詳細のペインの表示の読み上げは `document.querySelector('#detail p.visually-hidden[role="status"]').textContent`。読み上げソフトでの聞こえ方は確かめ事項にしない
13. **ボタンの読み上げの名前の空白**（動作確認 C2 参考6）: ヘッダーの「お知らせ」の読み上げの名前は「お知らせ （未読 2件）」のように「お知らせ」と「（」の間に空白が入る（バッジの数字の要素が名前の計算から除かれ、間の空白が残る）。この手順書の期待の名前は、この空白の有無を問わない（件数の数字と「未読」の文字で合否を決める）
14. **送信中に `aria-disabled="true"` のボタンを Playwright で押す時**（動作確認 C2 参考1）: Playwright は `aria-disabled="true"` のボタンを「押せない」と見て押せるまで待つので、送信中の「やめる」「作る」などを押す確かめは `force: true` で押す（MCP のブラウザでは `browser_evaluate` で要素の `click()` を呼んでもよい）。押した後に表示が変わらないことで合否を決める

## R1 の実行順（この順で行う）
確認どうしで作るグループ・お知らせが互いの期待値に入るため、R1 は次の順で行う。**最初に `docker compose exec -T api npm run db:seed` で入れ直す**（C2-T16 がその入れ直しを兼ねる）。途中でやり直す時も、この順の先頭から入れ直して行う。

| 順 | 確認 | グループを作るか | 注 |
|---|---|---|---|
| 1 | C2-T16 | 入れ直す | ここで開発 DB がシードの状態になる |
| 2 | C2-108 | 作らない | 作るの画面は開くだけで「作る」を押さない |
| 3 | C2-630 | 作らない | シードのグループだけで数える |
| 4 | C2-530 | 作らない | |
| 5 | C2-631 | 作らない | |
| 6 | C2-A1 | 「API確認の会」を作り、佐藤 花子 が加わる | |
| 7 | C2-A2 | 作らない | |
| 8 | C2-230 | 「確認の会」を作る | 名前は C2-A1 と違う |
| 9 | C2-330 | 作らない | 鈴木 一郎 の未読は、6 と 8 で作った2件 |
| 10 | C2-430 | 作らない（8 のグループに 佐藤 花子 が加わる） | |
| 11 | C2-630 の手順4b・7 | 作らない | グループ6つ（シード4＋6 と 8 の2つ）の図。サイクル2 で追加 |
| 12 | C2-640 | 「キーボードの会」を作る | |
| 13 | C2-331 | 「見出しの確認の会」を作る（鈴木 一郎） | 最後に行う。サイクル2 で追加 |

- 開発者向けの確認（§4）は R1 のどこで行ってもよい（画面・DB の状態を使わない。C2-105 は別の構成で、ほかの作業と並行しない時間に行う）
- R2（§3）は R1 と別に、**シードを入れ直した直後**から始める。R2 の中の順: C2-R2a → C2-R2b → C2-224 → C2-231 → C2-R2c（C2-224・C2-231 は `docker compose pause db` を使い、グループを作る。共通のルール9〜11 の温め方・やり直し・記録の道具を使う）
  - （テスト設計レビュー C2 提案3）`pause db` は開発用 DB だけでなく、同じコンテナのテスト用 DB（`scb_test`）も止める。C2-224・C2-231 は、ほかの担当がテスト・確認をしていない時間に行う（C2-F1 とも重ねない）。オーケストレーターが始めと終わりを伝える
- テストの揺れの確かめ（C2-F1）は、画面・DB の状態を使わないが時間がかかるので、R1・R2 と別の時間に行う

## 1. R1 正常系（API）

### C2-A1（PG-2-01・PG-3-01・PG-4-01・PG-4-02・PG-5-01・PG-6-07 の実サーバーでの補足）作る → お知らせ → 誘う → 承認
前提: 起動済み・シード済み。共通のルール2で id を調べておく
1. `A=$(mktemp); B=$(mktemp)`（山田 太郎 と 佐藤 花子 の Cookie。値は表示しない）
2. ログイン: `curl -s -o /dev/null -w '%{http_code}\n' -X POST -H 'Content-Type: application/json' -d '{"peerId":"<山田 太郎の id>"}' -c "$A" http://127.0.0.1:3000/api/v1/session`、同じく `<佐藤 花子の id>` を `-c "$B"` で
3. `curl -s -b "$A" 'http://127.0.0.1:3000/api/v1/peers/<山田 太郎の id>/network?depth=3' | docker compose exec -T api node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const b=JSON.parse(s);console.log(b.groups.map(g=>g.name+' '+g.id+' '+g.memberCount).join('\n'));console.log('memberships',b.memberships.length)})"`
4. インターフェースの一覧: `curl -s -b "$A" http://127.0.0.1:3000/api/v1/interfaces | docker compose exec -T api node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const b=JSON.parse(s);console.log(b.interfaces.length, b.interfaces.slice(0,3).map(i=>i.category+':'+i.name+':'+i.id).join(' | '))})"`。表示された id を2つ控える（`<i1>`・`<i2>`）
5. 作る（日本語の本文はファイルにして送る。共通のルール8）: `GB=$(mktemp); mkjson '{"name":"API\u78ba\u8a8d\u306e\u4f1a","purpose":"\u78ba\u8a8d\u306e\u305f\u3081\u306e\u4f1a\u3067\u3059","interfaceIds":["<i1>","<i2>"]}' > "$GB"` の後、`curl -s -w '\n%{http_code}\n' -b "$A" -X POST -H 'Content-Type: application/json' --data-binary @"$GB" http://127.0.0.1:3000/api/v1/peer-groups`。応答の `id` を `<N>` として控える（名前は「API確認の会」、目的は「確認のための会です」）
   - 参考（サイクル2。PG-2-11）: 同じ本文を `-d` に日本語のまま書いて Windows の端末から送ると、api は 400 `VALIDATION_ERROR` を返し、グループはできない（C1 の文字化けしたグループは、サイクル2 では作られない）。確かめる時は送った後に手順3の `groups` の件数が増えていないことも見る
6. 佐藤 花子 のお知らせ: `curl -s -b "$B" http://127.0.0.1:3000/api/v1/notifications | head -c 600`、`curl -s -b "$B" http://127.0.0.1:3000/api/v1/me`
7. 誘う: `curl -s -w '\n%{http_code}\n' -b "$A" -X POST -H 'Content-Type: application/json' -d '{"peerId":"<佐藤 花子の id>"}' http://127.0.0.1:3000/api/v1/peer-groups/<N>/invitations`。応答の `id` を `<INV>` として控える
8. もう一度同じ要求（手順7）
9. 承認: `curl -s -w '\n%{http_code}\n' -b "$B" -X POST http://127.0.0.1:3000/api/v1/group-invitations/<INV>/accept`
10. 詳細: `curl -s -b "$B" http://127.0.0.1:3000/api/v1/peer-groups/<N>`
11. もう一度誘う（手順7）
- 期待結果:
  - 手順2がどちらも `200`
  - 手順3でグループが3件以上あり「防災テックの会」を含む（PG-6-07）。`memberships` が1本以上。件数が C2-630 の手順0 の `<GC>` と同じ
  - 手順4が `30` で、先頭が `thought`
  - 手順5が `201`。本文の `name` が「API確認の会」（画面の図の一覧でも同じ名前で見える。文字化けしていない）、`memberCount` 1、`members` が 山田 太郎 だけ、`relationToMe.isMember` が true、`interfaces` が種別 → name の順
  - 手順6の一覧の先頭が `"kind":"group_created"`・`"name":"API確認の会"`・`"read":false`。`/me` の `unreadNotificationCount` が 1（シードの作成のお知らせは既読のため。R1 の実行順のとおりなら、ほかに作ったグループは無い）
  - 手順7が `201`・`"status":"pending"`・`"respondedAt":null`。手順8が `409`・本文ちょうど `{"code":"INVITATION_ALREADY_PENDING","message":"この人はすでに誘われていて、返事を待っています"}`
  - 手順9が `200`・`"status":"accepted"`・`group.memberCount` 2
  - 手順10の `memberCount` 2、`members` が [山田 太郎, 佐藤 花子]、`relationToMe.isMember` true
  - 手順11が `409`・`ALREADY_GROUP_MEMBER`
- 後片付け: `rm -f "$B" "$GB"`。`$A` と `<N>` は C2-A2 で使うので残し、C2-A2 の後片付けで消す。作った「API確認の会」は残る（共通のルール4）

### C2-A2（PG-2-05・PG-2-10・PG-3-07・PG-4-09 の実サーバーでの補足）本文の上限と未対応メソッド
前提: R1 の実行順のとおり C2-A1 の直後（C2-A1 の `$A`・`<N>`・`<i1>` をそのまま使う）。共通のルール7 の `mkbody` を定義しておく
1. 4097 バイトの本文: `BODY=$(mktemp); mkbody '{"name":"limit","purpose":"p","interfaceIds":["<i1>"]}' 4097 > "$BODY"; wc -c < "$BODY"`
2. `T0=$(date -u +%Y-%m-%dT%H:%M:%SZ); sleep 1`
3. Cookie なし: `curl -i -X POST -H 'Content-Type: application/json' --data-binary @"$BODY" http://127.0.0.1:3000/api/v1/peer-groups`
4. Cookie あり・本文の長さのヘッダーなし: `curl -i -b "$A" -X POST -H 'Content-Type: application/json' -H 'Transfer-Encoding: chunked' --data-binary @"$BODY" http://127.0.0.1:3000/api/v1/peer-groups`
5. `docker compose logs --since "$T0" api | wc -l`
6. 誘い・既読の上限: `INV=$(mktemp); mkbody '{"peerId":"<佐藤 花子の id>"}' 1025 > "$INV"; READ=$(mktemp); mkbody '{"ids":["00000000-0000-4000-8000-000000000000"]}' 8193 > "$READ"; wc -c < "$INV"; wc -c < "$READ"` の後、`curl -i -X POST -H 'Content-Type: application/json' --data-binary @"$INV" http://127.0.0.1:3000/api/v1/peer-groups/<N>/invitations` と `curl -i -X POST -H 'Content-Type: application/json' --data-binary @"$READ" http://127.0.0.1:3000/api/v1/notifications/read`（どちらも Cookie なし）
7. 未対応メソッド: `curl -i http://127.0.0.1:3000/api/v1/peer-groups`、`curl -i -X DELETE http://127.0.0.1:3000/api/v1/notifications`、`curl -i -b "$A" http://127.0.0.1:3000/api/v1/notifications/read`
8. 承認に大きな本文: `BIG=$(mktemp); mkbody '{"pad":""}' 65536 > "$BIG"; wc -c < "$BIG"` の後、`curl -s -o /dev/null -w '%{http_code}\n' -b "$A" -X POST -H 'Content-Type: application/json' --data-binary @"$BIG" http://127.0.0.1:3000/api/v1/group-invitations/00000000-0000-4000-8000-000000000000/accept`
- 期待結果: 手順1の出力が `4097`、手順6の出力が `1025`・`8193`、手順8の最初の出力が `65536`。手順3・4・6がすべて `413`、本文ちょうど `{"code":"REQUEST_REJECTED","message":"リクエストを受け付けられません"}`、`Set-Cookie` なし。手順5が `0`（上限超えでログを出さない）。手順7がすべて `404`・本文ちょうど `{"code":"NOT_FOUND","message":"指定されたAPIは存在しません"}`・`Set-Cookie` なし。手順8が `404`（`INVITATION_NOT_FOUND`。413 にならない＝本文を読まない）。手順8で curl が「接続が切られた」旨で失敗する時は、status を記録して報告する（サーバーが本文を読まずに応答して接続を閉じた形。合否は status が 404 か）
- 後片付け: `rm -f "$A" "$BODY" "$INV" "$READ" "$BIG"`

### C2-631（PG-6-31）network の応答時間（グループを足しても見込みを超えない）
前提: 起動済み・シード済み
1. `sprint-1-checklist.md` の C1-41 と同じ手順（`127.0.0.1`、5回）で `山田 太郎` の network depth=3 を測る
- 期待結果: 5行がすべて `200` で始まり、中央値が 0.5 秒以下。応答に `groups` が3件以上あること（手順の後に1回 `| grep -o '"groups":\[' | wc -l` が `1`）。報告に5つの値と中央値、Sprint 1 の C1-41 の値（サイクル3 の記録）との違いを書く

### C2-T16（T2-1-06）シードの出力
前提: 起動済み
1. `docker compose exec -T api npm run db:seed` の後に `echo $?`
2. もう一度同じコマンドと `echo $?`
- 期待結果: どちらも終了コード0。9項目の件数が日本語で出て、値が ピア 50・インターフェース 30・ピアのインターフェース（シードの値。Sprint 1 のタグの件数と同じ）・つながり 60以上・承認待ちの申請 3・ピアグループ 4・メンバー 14・誘い 2・お知らせ 198。出力に「タグ」の文字が無い（`docker compose exec -T api npm run db:seed 2>&1 | grep -c 'タグ'` が `0`）。2回目の出力が1回目と同じ

## 2. R1 正常系（画面）

### C2-108（PG-1-08）画面に「タグ」が無い
前提: 起動済み・シード済み。`山田 太郎` でログイン
1. ログイン画面（ログアウトしてから）・グラフ・ピアの詳細（`佐藤 花子`）・ピアグループの詳細（「防災テックの会」）・お知らせ・作るの画面を順に開く
2. 各画面でブラウザの開発者ツールのコンソールに `document.body.innerText.includes('タグ')` を入れる
- 期待結果: 手順2がすべて `false`。ピアの詳細に見出し「インターフェース」と補足「つながるもとになる、思い・技術・活動です」があり、思い・技術・活動の別で出る（`佐藤 花子` は思いと技術に値がある）。インターフェースに種別の色が付いている（トークンの改名 `--color-interface-*` の反映。色が付かなければ不具合）
- スクリーンショット: `sprint-2-C2-108-detail-<pc|sp>.png`（ピアの詳細）、`sprint-2-C2-108-create-<pc|sp>.png`（作るの画面）

### C2-230（PG-2-30）ピアグループを作る
前提: 起動済み・シード済み・`山田 太郎` でログイン
1. ヘッダーの「ピアグループを作る」を押す
2. 名前「確認の会」、目的「1行目」＋改行＋「2行目」、インターフェースを3つ（思い・技術・活動から1つずつ）選んで「作る」
3. 図とグループの詳細を見る
- 期待結果: 手順1で詳細のペインが「ピアグループを作る」になり、インターフェースが思い・技術・活動に分かれて出る。手順2の後、詳細が「ピアグループの詳細」になり、「ピアグループを作りました。…」の案内、メンバー1人（`山田 太郎（作った人・あなた）`）、目的が2行で出る。「仲間を誘う」が開いていて、キーボードのフォーカスがそこにある。図に新しいグループ（角の丸い四角）が出て、山田 太郎 と点線で結ばれ、選択中の二重枠が付く。取り直しの間に「今の図には入っていません」が一瞬も出ない（画面を見ながら作る。見逃しやすいので、録画できるなら録画する）
- スクリーンショット: `sprint-2-C2-230-created-<pc|sp>.png`

### C2-330（PG-3-30）新しいピアグループのお知らせ
前提: R1 の実行順のとおり C2-A1・C2-230 の後（`鈴木 一郎` でまだお知らせを開いていない）
1. ログアウト → `鈴木 一郎` でログイン
2. ヘッダーの「お知らせ」の件数を見る
3. 「お知らせ」を押す
4. 「お知らせ」をもう一度押す（取り直す）
- 期待結果: 手順2で件数のバッジが `2`（`鈴木 一郎` はシードの作成のお知らせが既読なので、C2-A1 の「API確認の会」と C2-230 の「確認の会」の2件）。読み上げの名前は「お知らせ（未読 2件）」（開発者ツールのアクセシビリティで見る。「お知らせ」と「（」の間の空白の有無は問わない。共通のルール13）。手順3で、先頭に「新しいピアグループ」・`山田 太郎さんが、ピアグループ「確認の会」を作りました。`・日時・「未読」の印、2番目に同じ形で「API確認の会」。その表示の間は「未読」の印が残り、ヘッダーの件数は減る（0 ならバッジが消える）。手順4で「未読」の印が消える
- スクリーンショット: `sprint-2-C2-330-notices-<pc|sp>.png`（手順3）

### C2-430（PG-4-30）誘う → 承認
前提: R1 の実行順のとおり C2-330 の後。C2-230 の「確認の会」で行う（C2-A1 の「API確認の会」には 佐藤 花子 が既に加わっているので選ばない）
1. ログアウト → `山田 太郎` でログイン → 図または一覧で「確認の会」を選ぶ → 「仲間を誘う」を開く → 「佐藤」と絞り込み → `佐藤 花子` の行を押す
2. ログアウト → `佐藤 花子` でログイン → 「お知らせ」を押す
3. 誘いの「参加する」を押す
4. 「「確認の会」を見る」を押す
5. 自分の図を見る
6. ログアウト → `山田 太郎` でログイン → 「確認の会」の詳細を開く → 「仲間を誘う」を開き、「佐藤」と絞り込む
- 期待結果: 手順1で行の右が「誘いました」になり「佐藤 花子さんを誘いました。返事を待っています。」。手順2で誘いが未読で、「未読」「返事待ち」の印と「参加する」「辞退する」。手順3で「「確認の会」に参加しました」に替わり、ボタンが消え、フォーカスがその文に移る。ヘッダーの件数が取り直される。図は「読み込み中」を出さずに取り直され、自分（佐藤 花子）と新しいグループが点線で結ばれる。手順4でメンバーが2人（`山田 太郎`・`佐藤 花子（あなた）`）。手順6で、誘える人の一覧に `佐藤 花子` の行が無い（メンバーは一覧から除かれる。peer-group.md §4.2。PG-4-30）。「すでにメンバー」の 409 `ALREADY_GROUP_MEMBER` は画面では起こせないので、C2-A1 の手順11（API）と自動の PG-4-04 で確かめる
- スクリーンショット: `sprint-2-C2-430-accepted-<pc|sp>.png`（手順3の後のお知らせ）、`sprint-2-C2-430-graph-<pc|sp>.png`（手順5）

### C2-530（PG-5-30）ピアグループの詳細
前提: 起動済み・シード済み（C2-230・C2-430 の前でも後でもよい）・`山田 太郎` でログイン
1. 図で「防災テックの会」（角の丸い四角）を押す。見つけにくい時は「図の人とピアグループを一覧で選ぶ」から選び、選んだら一覧を閉じる
2. メンバーの `鈴木 一郎` を押す
3. キーボードだけで同じことをする（一覧の行に Tab で移って Enter → 詳細のメンバーのボタンに Tab で移って Enter）
- 期待結果: 手順1で見出し「ピアグループの詳細」、種類の印「ピアグループ」、名前・目的・インターフェース（思い・技術・活動の別）・「メンバー（4人）」・メンバーの名前・「あなたとの関係」（メンバーです・似ている度）・作った人「あなた（山田 太郎）」・作った日。「あなたから◯次」「共通の知人」「この人のつながりを見る」が無い。手順2で `鈴木 一郎` の詳細（見出し「詳細」）になり、フォーカスが見出しにある。手順3で同じ結果
- スクリーンショット: `sprint-2-C2-530-group-<pc|sp>.png`

### C2-630（PG-6-30）図でピアとピアグループを見分ける
前提: R1 の実行順の3番目（シードを入れ直した後、グループを作る確認より前）・`山田 太郎` でログイン
0. API の件数を控える: C2-A1 の手順1〜3（山田 太郎 の Cookie と network depth=3 の `groups`）だけを行い、`groups` の件数を `<GC>` とする（グループは作らない。Cookie のファイルは消してよい）
1. PC 1280×800（画素比 1）: `node e2e/manual/measure-labels.mjs --width 1280 --height 800 --dpr 1 --shot docs/sprints/img/sprint-2-<ラウンド>-630-graph-pc.png`
2. 同じく画素比 2（`--dpr 2`）
3. スマホ 390×844: `node e2e/manual/measure-labels.mjs --width 390 --height 844 --dpr 3 --mobile --shot docs/sprints/img/sprint-2-<ラウンド>-630-graph-sp.png`
4. PC 1024×768: `--width 1024 --height 768 --dpr 1`
5. グループを選んだ時: `--width 1280 --height 800 --select "防災テックの会" --shot docs/sprints/img/sprint-2-<ラウンド>-630-selected-pc.png`
6. スクリーンショットを目で見る（凡例・点線・形・名前）
- サイクル2 で足す手順（graph-style.md §9.2 の手動の確認 (1)〜(3)、graph.md §2.5 の凡例の補足。R1 の実行順のとおり、手順4b・7 はグループを作った後に行う）
  - 手順2b（スマホの凡例の補足）: 手順3 と同じ大きさで `--width 375 --height 812 --dpr 2 --mobile --shot docs/sprints/img/sprint-2-<ラウンド>-630-legend-sp.png`。写しの凡例を見る
  - 手順4b（PC 1024×768・グループ6つ）: R1 の実行順の11番目（C2-A1・C2-230 で2つ作った後）に `--width 1024 --height 768 --dpr 1 --shot docs/sprints/img/sprint-2-<ラウンド>-630-6groups-1024-pc.png`。あわせて `--width 1280 --height 800 --dpr 1` でも測る
  - 手順7（スマホで選んだグループの名前。§9.2 の手動の確認 (2)）: R1 の実行順の11番目に、`--width 375 --height 812 --dpr 2 --mobile --select "防災テックの会" --shot docs/sprints/img/sprint-2-<ラウンド>-630-selected-bousai-sp.png` と、`--select "確認の会"`（C2-230 で作った、メンバーが 山田 太郎 だけのグループ。`--shot …-630-selected-created-sp.png`）
- 期待結果:
  - 手順1・2: `groups.total` が手順0の `<GC>` と同じ（API と画面の一致。シードの設計では 4 の見込みだが、data-model §4.3 の条件は「3つ以上」なので 4 を合否にしない。値を報告に書き、4 でなければ API の `groups` の名前を添える）、`groups.overlaps` が `0`（グループの点・名前が人の円・名前・ほかのグループと重ならない。graph-style.md §4.6.4 の G2）、`groups.classMismatches` が `0`、`groups.labelsShown` が `groups.total` と同じ（PC の最初の表示では名前が出る）、`groups.memberships` が1本以上。人の値（`overlapPairs`・`coveredByFront`）は Sprint 1 の C1-40 の期待結果のまま（グループを足しても人の配置は変わらない。G6）
  - 手順3: `groups.labelsShown` が `0`（スマホの最初の表示ではグループの名前は出ない。選んだグループだけ出る）。サイクル2: `groups.labelRoomFalse` がすべてのグループ（名前が最初に出ない縮尺では名前の場所を取らない。graph-style.md §4.6.3 (B)）、`groups.classMismatches` が `0`、`groups.overlaps` が `0`（グループの点が人の円・名前・ほかのグループと重ならない。段3・段4 は出ない計算。§9.2）。グループがほとんど3周目の外（四隅・上下）に並び、メンバーへの点線が長いのは図の形によるもので、不具合にしない（graph-style.md §4.6、PG-6-30）
  - 手順2b: 凡例の「四角: ピアグループ」のすぐ下に、字下げして「四角は輪には数えません（置き場所は近さを表しません）」が出ている（2行に折り返してよい）。出力の `canvas` が `375×373`（補足が無い時と同じ大きさ）
  - 手順4（シードの直後）: サイクル2: `groups.overlappedGroups` が `0`（どのグループの点・名前も、中心の人の円・名前を含めて重ならない。名前を出さないグループがあってよい）、`groups.classMismatches` が `0`、`groups.labelRoomFalse` が `["防災テックの会"]`（段2a。名前は最初に出ず、選ぶと出る）、`groups.labelsShown` が `groups.total − 1`。「防災テックの会」は図の上の方に置かれ、メンバーへの点線が長い（graph-style.md §4.6.3。不具合にしない）
  - 手順4b（グループ6つ）: 1024×768 で `groups.overlappedGroups` が `0`、`details` の重なりの相手に中心（`山田 太郎の円`・`山田 太郎の名前`）が無い。1280×800 で `groups.overlaps` が `0`、`groups.labelsShown` が `groups.total`（名前は全部出る。§9.2 の手動の確認 (3)）
  - 手順7: どちらも `groups.selected` の `shown` が true、`groups.selectedLabels` の `overlapsCenterOrFirst` が `[]`（中心と1次の人の円・名前に重ならない）、`insideCanvas` が true（2次・3次の円・ほかのグループの点には重なってよい）。作ったグループ（「確認の会」）の四角が中心と点線で結ばれていることを写しで見る。位置の目安は持たない（サイクル3 で直した。動作確認 C2 の不備2: R1 の実行順では手順7 の前に C2-430 で 佐藤 花子 が加わるので、メンバーが 山田 太郎 だけの時の計算（`sprint-2-C2-layout-calc2.md` §3.2 の左下 (−104,136)）と前提が違い、C2 では右上の3周目の外だった）。合否は重なりと収まり。位置は写しと出力の座標を記録に残す
  - 手順5: `groups.selected` が `[{"name":"防災テックの会","shown":true}]`。選択中の二重枠が付いている
  - 手順6: グループは角の丸い四角（薄い灰の塗り・濃い灰の枠）、ピアは円で、形で見分けられる。凡例に「四角: ピアグループ」「点線: メンバー」があり、PC で凡例が2行に収まる（3行にならない。サイクル2 で足したスマホの補足は PC では出ない。graph.md §2.5）。所属の線は点線で、つながりの線（実線）と区別できる。グループが輪の線の上に乗っていない
- 道具の注（サイクル2）: `e2e/manual/label-overlap.js` の `groups.classMismatches` の期待を「名前を隠すのは `!vis.sub || !labelRoom`」に直し、`groups.labelRoomFalse`・`groups.selectedLabels` を足した（graph-style.md §6.2・§9.2）。C1 の実装（`labelRoom` を持たない）では `labelRoom` を true とみなす
- 記録: 各手順の `groups` と人の値を表にして報告に書く

### C2-640（PG-6-22・PG-6-23・PG-4-25 の実ブラウザの部分）キーボードとフォーカス
前提: 起動済み・シード済み・`山田 太郎` でログイン
1. Tab だけで「図の人とピアグループを一覧で選ぶ」を開き、「ピアグループ」の段の「防災テックの会」の行で Enter
2. ヘッダーの「ピアグループを作る」を Tab と Enter で押し、名前「キーボードの会」・目的・インターフェースをキーボードだけで入れて「作る」で Enter
3. 続けて Tab を押す
- 期待結果: 手順1で行が選択中（`aria-current`）になり、フォーカスは行に残り、詳細が開く。手順2の後、フォーカスが「仲間を誘う」の見出し（`<summary>`）にあり、開いている（読み上げは「仲間を誘う、展開済み」）。手順3で絞り込みの入力欄へ移る

### C2-331（PG-3-31）スマホで見出しへ移した時の送り位置（サイクル2 で追加）
前提: R1 の実行順の最後（13番目）。起動済み・シード済み（`鈴木 一郎` には既読のお知らせがある）。Playwright の読み込みは C2-630 と同じ（`sprint-1-checklist.md` の共通のルール10）。計測の道具 `e2e/manual/measure-heading.mjs`（サイクル2 で新しく書いた。`GET /notifications` の応答だけを決めた時間遅らせ、見出しの上端・一覧の1件目・名前の入力欄・作った直後の「仲間を誘う」の位置を測る）
1. スマホ 375×812（画素比2）: `node e2e/manual/measure-heading.mjs --width 375 --height 812 --dpr 2 --mobile --delay 1500 --create "見出しの確認の会" --shot-prefix docs/sprints/img/sprint-2-<ラウンド>-331`
2. 参考（任意）: 390×844（`--dpr 3`）・320×568（`--dpr 2`）で `--create` を付けずに同じく測る
3. PC 1280×800（画素比1、`--mobile` なし、`--create` なし）で同じく測る（`--shot-prefix` は手順1 と同じ `…-331`。写しの末尾は `--mobile` が無いので自動で `-pc.png` になる）
- 期待結果（手順1。detail-pane.md §0.1・peer-group.md §4.5）
  - `noticePending.title.top`（押した直後。一覧はまだ届いていない）と `noticeLoaded.title.top`（届いた後）が 0〜40（計算の見込みは約 17）。`noticeLoaded.firstItem.inView` が true（一覧の1件目が画面に入っている）。`noticePending.focused` が true
  - `create.title.top` が 0〜40、`create.nameField.inView` が true（名前の入力欄が画面に入っている）、`create.focused` が true
  - `created.summary.top` が 300〜450（画面の真ん中 406 あたり）
  - 各 `pass` が true。`errors` が空（コンソールのエラー・失敗した要求が無い）
- 期待結果（手順3。PC）: 見出しが見えている（`title.top` が 0 以上で画面の高さより小さい）、フォーカスが見出しにある。値をサイクル1 の見え方（ペインの中で送る）と比べて報告に書く。PC は送り方を変えていない
- 写し: `sprint-2-<ラウンド>-331-notice-pending-<pc|sp>.png`・`-notice-loaded-<pc|sp>.png`・`-create-open-<pc|sp>.png`・`-created-sp.png`（末尾は道具が `--mobile` の有無で付ける。`-created` は手順1 だけ）
- 注: 手順1 は `鈴木 一郎` として「見出しの確認の会」を作る（ほかの全員に作成のお知らせが届く）。R1 の最後に行うのはこのため

## 3. R2 異常系・状態変化

### C2-R2a 作る・誘う・返事の失敗（PG-2-22・PG-4-21・PG-4-23 の実サーバーでの補足）
前提: 起動済み・**シードを入れ直した直後**・`山田 太郎` でログイン
1. 作るの画面で正しく入力した後に `docker compose stop db` → 「作る」→ メッセージを見る → `docker compose start db`（healthy まで待つ）→ もう一度「作る」
2. 同じことを `docker compose stop api` で行う（戻す時は `docker compose start api` と healthy まで待つ）
3. グループの詳細の「仲間を誘う」で、db を止めて人を押す → 戻して同じ人を押す
4. 手順1で作ったグループで `佐藤 花子` を誘う（C2-430 の手順1 と同じ操作）→ ログアウト → `佐藤 花子` でログインし「お知らせ」を開く（「参加する」はまだ押さない）→ 端末で次のとおり同じ誘いを先に辞退する → 画面で「参加する」を押す
   - 佐藤 花子 の Cookie（辞退できるのは誘われた本人だけ。値は表示しない）: `B=$(mktemp); curl -s -o /dev/null -w '%{http_code}\n' -X POST -H 'Content-Type: application/json' -d '{"peerId":"<佐藤 花子の id>"}' -c "$B" http://127.0.0.1:3000/api/v1/session`（`200`）
   - 誘いの id: `curl -s -b "$B" http://127.0.0.1:3000/api/v1/notifications | docker compose exec -T api node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const b=JSON.parse(s);for(const n of b.notifications)if(n.invitation&&n.invitation.status==='pending')console.log(n.group.name, n.invitation.id)})"`。手順1のグループの名前の行の id を `<INV>` とする
   - 辞退: `curl -s -w '\n%{http_code}\n' -b "$B" -X POST http://127.0.0.1:3000/api/v1/group-invitations/<INV>/decline`（`200`・`"status":"declined"`）
   - 後片付け: `rm -f "$B"`
- 期待結果: 手順1でエラーの表示（`データベースに接続できません`）、入力が残り、戻した後に作れる（グループは1つだけできる）。手順2で「APIに接続できません」、戻した後に作れる。手順3で同じく、戻した後に「誘いました」。手順4で「この誘いにはすでに返事をしています」が出て、一覧が取り直され「への誘いを辞退しました」になる
- 時間: エラーの表示までの時間は Sprint 1 の C1-42（`measure-error-time.mjs`）の考え方で、目で見て6秒以内（道具は Sprint 1 の画面の操作だけを持つので、Sprint 2 の操作は目で測る。6秒を超えたら不具合として報告）
- ログ: 各手順の後に `docker compose logs --tail=100 api web` を見る。意図して止めた時の接続エラーの行以外が無いこと

### C2-R2b お知らせの失敗（PG-3-23 の実サーバーでの補足）
前提: 起動済み・シード済み・`鈴木 一郎` でログイン（未読がある状態。C2-330 の手順2の前の状態を作る）
1. `docker compose stop db` → 「お知らせ」→ メッセージ → `docker compose start db` → 「もう一度読み込む」
- 期待結果: 「データベースに接続できません」**または「APIに接続できません」**と「もう一度読み込む」が、押してから6秒以内に出る。読み込み中のまま止まらない。ヘッダーの件数は変わらない。戻した後に一覧が出て、既読になって件数が減る
- 注（サイクル2 で追記。動作確認 C1 の手順書の不備2・参考5）: 開発時の画面は React の `StrictMode` で `GET /notifications` を2回送り、ブラウザが同じ URL の GET を1つずつ送るため、2回目が1回目の 503 を待ってから画面の打ち切り（5秒）に当たり「APIに接続できません」になる回がある（ADR 0005「エラーの表示までの時間」(1) と同じ仕組みで許容）。どちらの文言だったかと、出るまでの秒数を記録する

### C2-224（PG-2-24 の実ブラウザでの補足）送信中に作るの表示を離れる（サイクル2 で追加。サイクル3 で温める手順と PG-2-24 (5) を入れた）
自動の受入条件 PG-2-24 は画面のテスト（`App.group-create-race.test.tsx`・`App.group-create-race-late-list.test.tsx`・`App.group-create-unreachable.test.tsx`）で確かめる。ここでは実ブラウザで、応答が届く前に表示を離れる流れを1回ずつ通す。応答を遅らせる道具は使わず、`docker compose pause db` で作る（共通のルール9〜11。温めないと「作る」が約2秒で 503 になる回がある。動作確認 C2 の不備1）
前提: R2 の C2-R2b の後。起動済み・`山田 太郎` でログイン、図の中心は自分。PC 1280×800。端末と画面を並べておく。共通のルール11 の記録の道具を入れておく
1. (1)(2)(5) 201 が離れた後に届く: 作るを開き、名前「離れる確認の会」・目的・インターフェース1つを入れる（まだ「作る」は押さない）
2. 端末で `warmpause; sleep 4; docker compose unpause db` を走らせ、`paused` が出たら**その4秒の間に**画面で「作る」を押し（「作っています…」になる）、続けて「やめる」を押し（送信中なので Playwright では `force`。共通のルール14）、ヘッダーの「お知らせ」を押す
3. 端末のコマンドが終わってから 5秒待つ。お知らせの表示のまま図と詳細のペインを見る。詳細のペインの表示の読み上げ（共通のルール12）の文を読む。`JSON.stringify(window.__reqlog)` で、`POST …/peer-groups` と `GET …/notifications` の行の結果と順を控える
4. ヘッダーの「ピアグループを作る」を押す
5. (4) API_UNREACHABLE が離れた後に届く: 名前「離れる確認の会2」・目的・インターフェース1つを入れ、端末で `warmpause; sleep 10; docker compose unpause db` を走らせ、`paused` が出たらすぐ「作る」→ヘッダーの「お知らせ」を押す
6. 「作る」を押してから約6秒後に、読み上げの文を読む。記録で `POST …/peer-groups` の行と、その後に `GET …/network?depth=3` の行が無いことを見る
7. 端末のコマンドが終わってから 10秒待つ。お知らせの一覧が「APIに接続できません」か「データベースに接続できません」なら「もう一度読み込む」を押し、一覧が出ることを見る。その後「ピアグループを作る」を押す → 「作れたか確かめる」を押す
- 期待結果
  - 手順2: 送信中の「やめる」は押しても何も起きない（作るの表示のまま。`aria-disabled="true"`）
  - 手順3: お知らせの表示のまま（作ったグループの詳細に替わらない）、フォーカスは移らない、図は「読み込み中」を出さずに取り直され「離れる確認の会」の四角が出る。記録の `POST …/peer-groups` が `ok`・201。読み上げは「ピアグループ「離れる確認の会」を作りました。図や一覧から選ぶと、詳細を見られます。」**で始まる**。お知らせの一覧が 201 の後に成功で届いた時（DB を待っていた一覧。動作確認 C2 では毎回この順）は、その後ろに区切りなしで「お知らせを表示しました。未読は N件です。」が続く（PG-2-24 (5)。サイクル3 で決めた「続ける」）。一覧が 201 より先に届いた時は「作りました」の文だけ。一覧がエラー（「データベースに接続できません」か「APIに接続できません」。DB を止めている間に開いたので、StrictMode の2回の要求で約2秒の 503 や打ち切りになる回がある）で届いた時も、読み上げが「作りました」の文だけなら合格（PG-2-24 (5) の失敗で届いた時は続けない。一覧は「もう一度読み込む」で出せる）。**結果の文が消えて「お知らせを表示しました。…」だけになっていたら不合格**（動作確認 C2 要修正1 の再発）
  - 手順4: 名前・目的が空（作るのに成功したので下書きは捨てられている）
  - 手順6: お知らせの表示のまま、読み上げは「ピアグループ「離れる確認の会2」を作れたかどうかを確かめられませんでした。「ピアグループを作る」を開くと、確かめ方が出ています。」で始まる（503 の時の「作れませんでした」の文ではない）。後ろに続いてよいのは、一覧が成功で届いた時の「お知らせを表示しました。…」だけ。記録の `POST …/peer-groups` が `err`（`AbortError` か `TimeoutError`）で `ms` が 4500 以上 6000 以内、その後に `GET …/network?depth=3` が無い（図を取り直さない）。お知らせの一覧は、DB を止めている間に開いたので「APIに接続できません」か「データベースに接続できません」と「もう一度読み込む」になってよい（意図した失敗。StrictMode の2回の要求で遅れる回もある。C2-R2b の注と同じ）。一覧の失敗は読み上げを変えない
  - 手順7: 開くと入力した値と「APIに接続できません」・補足の文・「作れたか確かめる」が出ている。押すと「「離れる確認の会2」は作れていました。…」（DB が戻った後に api が作り終えている）
  - 手順2・5 の「作る」が約2秒で 503 になった回は、共通のルール10 のやり直し（2回まで）。手順2 の回は「やめる」が 503 の後に押せるようになり、押すと作るの表示を閉じる（PG-2-24 (3) の流れ。動作確認 C2 参考3）ので、やり直す時は作るを開き直して入れ直す
- 写し: `sprint-2-<ラウンド>-224-away-created-pc.png`（手順3）・`-224-away-unreachable-pc.png`（手順6）
- ログ: `docker compose logs --tail=100 api web`。止めている間の要求は待つだけで、エラーの行は出ない見込み。出ていたら記録する
- 注: 4秒・10秒は画面の打ち切り（5秒）の手前・後ろに置くための値。手順2 で「作る」を押すのが遅れて 4秒の後になると、すぐ 201 が返って作るの表示のまま成功する（その時はやり直す。グループが1つ増える。共通のルール10 のやり直しには数えない）。「作る」を4秒の終わり近くで押し、「お知らせ」を押す前に 201 が届いて作ったグループの詳細が出た回も、前提が成り立たなかった回として同じくやり直す（不合格にしない。グループが1つ増える。やり直す時は名前を「離れる確認の会B」のように替える）。PG-2-24 (3) の 503 の流れは画面のテストだけで確かめる（DB を止めた直後の 503 は速すぎて、表示を離れる前に届くため）

### C2-231（PG-2-31）打ち切りの後の「作れたか確かめる」（サイクル2 で追加。サイクル3 で受入条件の書き換えに合わせた。ADR 0009「サイクル2 追記」の再現の手順）
前提: 起動済み・シード済み・`山田 太郎` でログイン、図の中心は自分。PC 1280×800（スマホ 375×812 でも1回通すとよい。スマホでは結果の文がボタンのすぐ下に見えることを見る）。共通のルール11 の記録の道具を入れておく
1. ヘッダーの「ピアグループを作る」を開き、名前「打ち切りの確認の会」（まだ使っていない名前）・目的・インターフェース1つを入れる（**「作る」はまだ押さない**。インターフェースの一覧はここで読み込まれる）
2. 端末で `warmpause`（共通のルール9。8件すべて 200 を見てから一時停止する）
3. `paused` が出たら**すぐに**画面で「作る」を押す（温めてから数秒以内。10秒を超えない）
4. 「APIに接続できません」が出たら、記録（`JSON.stringify(window.__reqlog)`）の `POST …/peer-groups` の行を読む
5. DB を止めたまま「作れたか確かめる」を押す。押した直後と、結果の文が出た後を見る。記録の `GET …/network?depth=3` の行を読む
6. 端末で `docker compose unpause db` → `docker compose ps`（db と api が healthy に戻るまで待つ）→ さらに 10秒待つ
7. 画面で「作れたか確かめる」をもう一度押す
8. 端末で DB の行数を数える（名前は SQL の `U&'…'` で ASCII だけで書く。Windows の端末から日本語を渡すと文字コードが変わるため）: `docker compose exec -T db psql -U scb -d scb -t -c "select count(*) from peer_groups where name = U&'\6253\3061\5207\308a\306e\78ba\8a8d\306e\4f1a'"`
- 期待結果
  - 手順3・4: 「APIに接続できません」と補足「作れたかどうかを確かめられませんでした。作れていることもあるので、すぐには送り直さず、少し時間をおいてから「作れたか確かめる」を押してください。」と「作れたか確かめる」のボタンが出る。入力は残る。図は取り直さない。記録の `POST …/peer-groups` が `err`（`AbortError` か `TimeoutError`。応答なしで中断）で、`ms` が **4500 以上 6000 以内**
  - 手順5: 押した直後に結果の文が「確かめています…」、ボタンは押せない（`aria-disabled="true"`）。**6秒以内に**（記録の `GET …/network?depth=3` の `ms` が 6000 以内）「まだ確かめられません（つながりの図を読み込めませんでした）。…」。確かめの要求は約2秒で 503 になることが多いが、温めた接続が残っていて待ち続け、画面の打ち切り（約5秒・`err`）になってもよい（どちらも同じ結果。ADR 0005 サイクル3 追記。動作確認 C2 の不備4 で「約5秒」から直した）。**図はエラーの表示にならない**（人の円が残り、「もう一度読み込む」が出ない）。フォーカスはボタンにある
  - 手順7: 「「打ち切りの確認の会」は作れていました。もう一度「作る」を押す必要はありません。入力は「やめる」で閉じられます。」。図に「打ち切りの確認の会」の四角が出て、山田 太郎 と点線で結ばれる
  - 手順8: `1`（「作る」は押し直していないので1つだけ）
  - 手順3 の「作る」が約2秒で 503（「データベースに接続できません」。補足の文とボタンは出ない）になった回は、手順の前提が成り立たなかった回（不具合にしない）。手順8 の数え方でその名前の行数が `0` であることを見てから、共通のルール10 のやり直し（unpause → healthy → 入力が残っていることを見る → `warmpause` → すぐ「作る」）。やり直しは2回まで。3回続けて約2秒の 503 なら不合格・不備として記録する
- 写し: `sprint-2-<ラウンド>-231-unreachable-<pc|sp>.png`（手順3）・`-231-failed-<pc|sp>.png`（手順5）・`-231-found-<pc|sp>.png`（手順7）
- ログ: `docker compose logs --tail=100 api web`。ブラウザのコンソールの打ち切られた要求（手順3・5）と 503 は意図したもので、報告に「意図した失敗」として書く。それ以外のエラーが無いこと
- 記録: 何回目で合格したか、手順4・5 の記録の行（`ms` と結果）
- 後片付け: 作ったグループは残る（共通のルール4）。続けて別の確認を最初からやる時はシードを入れ直す

### C2-R2c 劣化の確認（Sprint 1 の R2）
- `sprint-1-checklist.md` の C1-42（`measure-error-time.mjs` で db・api を止める）、C1-221（ログアウトの送信中・失敗後のフォーカス）、C1-402（ずれ検知）を通す
- C1-402 の「連鎖して失敗してよいテスト」は、Sprint 1 の8件ではなく次の Sprint 2 の一覧に読み替える（サイクル2 で更新。動作確認 C1 の手順書の不備3。`schema.ts` の `peers` に列を1つ足した時の C1 の実測）
  | ファイル | 件数 | 失敗の形 |
  |---|---|---|
  | `db/migrations-drift.test.ts` | 1 | ずれ検知（「db:generate を実行し」の文）。**これが失敗していることが合格の条件** |
  | `db/seed.test.ts` | 15 | 足した列を含む `insert into "peers" (…)` の失敗 |
  | `routes/interfaces.test.ts`・`routes/network-groups.test.ts`・`routes/network.test.ts`・`routes/peer-detail.test.ts`・`routes/session.test.ts` | 各1 | 同上（中で `seed(db)` を呼ぶテスト） |
  - 合計の目安は 21件・7ファイル。テストの増減で数は変わるので、件数そのものは合否にしない。**合否は「ずれ検知が失敗し、ほかの失敗がどれも足した列を含む `peers` への insert の失敗であること」**。それ以外の形の失敗（接続・時間切れ・後片付けなど）があれば、名前と内容を報告に書く
  - 戻した後（`git checkout -- packages/api/src/db/schema.ts`）に api の全件が成功し、`git status` に生成物が無いこと

## 4. 開発者向けの確認（リポジトリ）

### C2-105（PG-1-05）Sprint 1 の DB に Sprint 2 を当ててもデータとログインが残る
data-model §3.1 の5の手順。**開発 DB とは別の確かめ専用の構成（`-p scb-pg105`）で行い、最後にその構成だけを消す**。開発 DB は消さない

**行う時間（サイクル2 で明記。総合レビュー C1 要修正1・提案11）**: 開発の構成を止め（ポートが重なるため）、作業ツリーを main に切り替えるので、**ほかの担当がテスト・確認・コードの変更をしていない時間に、この確認だけを行う**。オーケストレーターが時間を取り、始める前に「C2-105 を始める（開発の構成を止める）」、終わった後に「開発の構成を戻した」と伝える。途中でほかの確認を始めない。`docker compose -p scb-pg105 down -v` が消すのは確かめ専用のボリュームだけだが、実行の前にオーケストレーターに一言伝える（開発の構成には `-v` を付けない）

前提（どれか1つでも満たさなければ始めない）
- Sprint 2 の作業がコミット済みで、`git status --short` が空（main に切り替えるため）
- `git branch --show-current` が `sprint/2`
- `docker volume ls --format '{{.Name}}' | grep scb-pg105` が空（前回の残りが無い。残っていれば先に手順9の `docker compose -p scb-pg105 down -v` を行う）

0. 開発 DB の状態を控える（終わった後に同じことを確かめる）: `docker compose exec -T db psql -U scb -d scb -t -c 'select count(*) from peers' -c 'select count(*) from peer_groups' -c 'select count(*) from notifications'` の3つの値を `<DEV>` とする
1. `docker compose down`（開発の構成を止める。`-v` は付けない）→ `docker compose ps` が空
2. `git switch --detach main` → `git log -1 --oneline`（どの main で確かめたかを記録する）
3. `docker compose -p scb-pg105 up -d --build --wait` の後に `echo $?` → `docker compose -p scb-pg105 exec -T api npm run db:seed`
4. ブラウザで http://localhost:5173 を開き、`山田 太郎` でログインし、詳細の「タグ」の件数と名前を記録する（スクリーンショット `sprint-2-<ラウンド>-105-main-pc.png`）。ブラウザは閉じない
5. `docker compose -p scb-pg105 stop api web` → `git switch sprint/2` → `docker compose -p scb-pg105 up -d --build --wait` の後に `echo $?`（シードし直さない）→ `docker compose -p scb-pg105 logs --tail=50 api`（起動時のマイグレーションの適用の行があり、エラーの行が無い）
6. 同じブラウザで再読み込みし、`山田 太郎` の詳細のインターフェースを見る（スクリーンショット `sprint-2-<ラウンド>-105-sprint2-pc.png`）。ヘッダーの「お知らせ」の件数も見る
7. `docker compose -p scb-pg105 exec -T db psql -U scb -d scb -c '\dt'`
8. `git grep -n 'DROP TABLE' -- 'db/migrations/0001_*.sql'` の出力を見る（`echo $?` が1なら当たり無し）
9. オーケストレーターに一言伝えてから `docker compose -p scb-pg105 down -v` → `docker volume ls --format '{{.Name}}' | grep scb-pg105`（空）→ `docker compose up -d --build --wait`（開発の構成を起動し直す）→ `docker compose ps`
10. 手順0 と同じ3つの値を数える
- 期待結果: 手順3・5の終了コード0。手順5 のログにマイグレーションの適用があり、エラーが無い。手順6でログインしたまま（ログイン画面が出ない）、インターフェースの件数と名前が手順4のタグと同じ（思い・技術・活動の分け方も同じ）。お知らせの件数は 0（main のシードにはお知らせが無く、マイグレーションはお知らせを作らない）。手順7に `interfaces`・`peer_interfaces` があり、`tags`・`peer_tags` が無い（新しい5テーブル `peer_groups`・`peer_group_interfaces`・`peer_group_members`・`group_invitations`・`notifications` もある）。手順8の当たりが無い。手順9で確かめ専用のボリュームが残らず、開発の構成が起動する。手順10が `<DEV>` と同じ（開発 DB は消えていない）
- 途中で止まった時（失敗・中断）: `docker compose -p scb-pg105 down -v` → `git switch sprint/2` → `docker compose up -d --build --wait` の順で戻し、どの手順で止まったか・出力をオーケストレーターに報告する。main に切り替えたまま、ほかの作業を始めない
- 注: Cookie の署名の鍵は開発の構成と同じ環境変数ファイルから読むので、確かめ専用の構成でも同じブラウザのログインが続く（data-model §3.1 の5）。サイクル3 でも同じ手順でやり直せる

### C2-106（PG-1-06）コードに「タグ」が残っていない
前提: 開発の後（未コミットのファイルも対象にするため `--untracked` を付ける）
1. `git grep -n -i -E --untracked 'tag|タグ' -- packages/api/src packages/web/src packages/shared/src scripts`
- 期待結果: 当たった行に、ドメインの「タグ」を表すものが無い。除いてよいのは次のものだけで、除いた行は確認の記録に一覧で残す
  - 別の語の一部: DOM の要素名を読む `tagName` プロパティ（テストの `App.keyboard.test.tsx`・`App.group-create.test.tsx`）、`stage`（`graph-stage` など）
  - 生成された型の OpenAPI の分類（`packages/shared/src/openapi.d.ts` の `tags`。当たれば）
  - シードのインターフェースの id を作る固定の文字列の定数の値（data-model §4.4。定数は1か所。その行だけ）
  - 旧名が残っていないことを確かめるテストのための、旧名を集めたファイル: `packages/api/src/test/legacy-names.ts`・`packages/web/src/test/legacy-names.ts`（テスト設計で作った。ここ以外のテストには旧名を書かない。受入条件 PG-1-06 の除外に入った）
  - ui-designer がデザインで「残す」と決めたトークン名は無い（`sprint-2-C1-ui.md` §2.1）
- 参考（サイクル1 テスト設計の時点。実装前）: テストのファイルで当たるのは上の legacy-names の2ファイルと `tagName` の3行だけだった

### C2-T21（T2-2-01）「APIに接続できません」の定数が1か所
1. `git grep -n --untracked 'APIに接続できません' -- packages/web/src`
- 期待結果: テスト以外のファイル（`*.test.*`・`src/test/` 以外）での定義が1か所だけで、ほかはその定数を読んでいる（テストの `src/test/fake-api.ts` の `UNREACHABLE_MESSAGE` はテストの期待値として残ってよい）

### C2-T22（T2-2-02）`isConnectionError` の置き場所
1. `git grep -n --untracked 'function isConnectionError' -- packages`
2. 開発の報告で、決めた場所と理由を読む
3. Sprint 0 の `isConnectionError` のテスト（`db/migrate.test.ts`・`db/migrate-on-startup.test.ts` など）・T1-3 のテスト（`error-chain.test.ts`・`log.test.ts`）の差分: `git diff main -- <それらのテストのファイル>`
- 期待結果: 手順1が1か所。手順3の差分で、`isConnectionError` の判定の期待（`expect` の行）が変わっていない。差分に出てよいのは、読み込み元のパスの変更（`import` の行）、Prettier の整形（T2-3）、後片付けの直し（C1 動作確認の要修正2 の `migrate.test.ts`）だけ（サイクル3 で直した。動作確認 C2 の不備3: 実際の差分は整形と後片付けで、`import` の行は変わっていなかった。受入条件 T2-2-02 の「変更なし（読み込み元のパスの変更は除く）」の趣旨は判定の期待が変わらないこと）。`docker compose exec -T api npm test` が成功

### C2-T23（T2-2-03）テストの補助の名前の重複が無い
1. Sprint 1 の C3 コードレビュー（`docs/sprints/reports/sprint-1-C3-code-review.md`）で挙がった補助の名前を読み、その名前ごとに `git grep -n --untracked '<名前>' -- packages` で定義（`function`・`const`・`export`）を数える
- 期待結果: 同じ名前の補助の定義が複数のファイルに無い。確かめた名前を記録する
- 注: Sprint 2 のテスト設計で、`test/graph-g.ts` に `insertGroup`・`insertInterfaces`・`countRows`、`web/src/test/groups-screen.ts` に画面の操作の補助を足した。既存の補助（`screen.ts` の `selectFromList` など）と名前が重ならないことも合わせて確かめる（`openPeopleList` は `screen.ts` に無い名前）

### C2-T31（T2-3-01）整形の規則
1. 決めた結果と理由の記録を読む（`docs/sprints/reports/sprint-2-C1-format.md`、ADR があればそれも）
2. `docker compose exec -T api npm run format:check`、`docker compose exec -T web npm run format:check`、`docker compose exec -T api npm run format:check -w @scb/shared` のそれぞれの後に `echo $?`
3. `git log --oneline main..sprint/2` で、整形だけのコミットと名前の変更のコミットの順を見る
- 期待結果: 手順2がすべて終了コード0。手順3で、整形だけのコミット（`style: Prettier で全体を整形`）が、名前の変更（PG-1）のコミットより前にある

### 劣化の確認（Sprint 1 の開発者向けの確認）
- `sprint-1-checklist.md` の C1-203（`/api/v1` とエラーコードの直書き。Sprint 2 の7つのエラーコードを手順2の正規表現に足す: `FORBIDDEN|PEER_GROUP_NOT_FOUND|INVITATION_NOT_FOUND|INVITE_SELF|ALREADY_GROUP_MEMBER|INVITATION_ALREADY_PENDING|INVITATION_NOT_PENDING`）、C1-204（型の生成と型検査）、C1-303 を通す

### C2-F1 時間で合否を決めるテストの揺れ（サイクル2 で追加。総合レビュー C1 提案10。サイクル3 で測り方を直した）
`packages/web/src/graph/group-layout.test.ts` の「1回の計算が 100ms・150ms 以内」の2件は、環境の負荷で揺れうる。全件をくり返して、揺れないことを確かめる
- 測り方（サイクル2 の動作確認 C2 要修正2 の直し `660f8d8` から）: 1回の計算を暖まり（JIT）の後に**7回**測り、**一番速い回**の時間を上限と比べる（それまでは「暖まりの後の3回の真ん中」）。割り込み（ほかの処理の負荷）は時間を延ばすだけなので、一番速い回は計算そのものの重さに近い。上限の値は変えていない。テスト名は「（暖まりの後の7回のうち一番速い回）」で終わる
- verbose の出力の行末の `ms` は、そのテスト全体の所要時間（暖まり＋7回の合計）で、判定に使う値ではない。判定に使う値（一番速い回）は、失敗した時の文（`<値>ms: expected <値> to be less than or equal to <上限>`）にだけ出る
- 同じファイルの「時間の判定の確かめ — どの回も上限より重い処理（主スレッドを 150ms 使う）は、一番速い回でも 100ms を超える」は、測り方が 0 を返すような誤りを見つけるためのもので、常に成功する
前提: 起動済み。R1・R2 と別の時間（全件で約50秒 × 回数）。開発の後（実装が変わったら測り直す）
1. web の全件を10回続けて実行し、時間のテストの結果と全体の件数を残す:
   ```sh
   for i in $(seq 1 10); do echo "== $i"; docker compose exec -T web npx vitest run --reporter=verbose 2>&1 | sed 's/\x1b\[[0-9;]*m//g' | grep -E "1回の計算が|時間の判定の確かめ|Tests  "; done
   ```
2. 負荷のある時: 10回のうち3回は、別の端末で `docker compose exec -T api npm test` を同時に走らせる（C1 で並列の負荷で時間が延びたため）
3. 揺れた時（どれか1回でも時間のテストが失敗した時）: その回の失敗の文の値（一番速い回の ms）と、行末の所要時間を分けて記録し、`docker compose exec -T web npx vitest run src/graph/group-layout.test.ts src/graph/group-layout-cost.test.ts` を5回くり返して、単独でも揺れるかを見る
- 期待結果: 10回とも時間のテスト2件が成功し、全件の件数が毎回同じ（失敗0）。調べる量のテスト（`group-layout-cost.test.ts`）も毎回成功
- 揺れた時の扱い: 上限（100ms・150ms）を緩めない（graph-style.md §4.6.3.1）。不具合として「どの回・どの値・負荷の有無」を報告し、調べる量のテストを主にするかを developer・オーケストレーターに相談する（総合レビュー C1 提案10）
- 参考（サイクル2 テスト設計の時点。実装の前）: 単独の実行で 2400×1300 の行の所要時間が 96ms（暖まりを含む4回分の時間。今の測り方では暖まり＋7回分になるので、行末の値はこれより大きくなる）
- 参考（動作確認 C2。「3回の真ん中」の測り方の時）: 10回のうち api と同時の1回で 1800×1000 が失敗（真ん中 168ms）。単独の5回は成功（`sprint-2-C2-check.md` §4）。サイクル3 の C2-F1 は §8 の C3-F1 のとおり、10回（うち3回は api と同時）を流し直す

## 5. 受入条件との対応
| 手順 | 受入条件 | 種別 | ラウンド |
|---|---|---|---|
| C2-105 | PG-1-05 | 手動 | R1（サイクル3 でもやり直す） |
| C2-106 | PG-1-06 | 手動 | R1 |
| C2-108 | PG-1-08 | 手動 | R1 |
| C2-230 | PG-2-30 | 手動 | R1 |
| C2-231 | PG-2-31 | 手動 | R2（サイクル2 で追加） |
| C2-330 | PG-3-30 | 手動 | R1 |
| C2-331 | PG-3-31 | 手動 | R1（サイクル2 で追加） |
| C2-430 | PG-4-30 | 手動 | R1 |
| C2-530 | PG-5-30 | 手動 | R1 |
| C2-630 | PG-6-30 | 手動 | R1 |
| C2-631 | PG-6-31 | 手動 | R1 |
| C2-T16 | T2-1-06 | 手動 | R1 |
| C2-T21 | T2-2-01 | 手動 | R1 |
| C2-T22 | T2-2-02 | 手動 | R1 |
| C2-T23 | T2-2-03 | 手動 | R1 |
| C2-T31 | T2-3-01 | 手動 | R1 |
| C2-A1・C2-A2・C2-640・C2-R2a・C2-R2b・C2-224 | 自動の受入条件の実サーバー・実ブラウザでの補足（PG-2-01・PG-2-05・PG-2-10・PG-2-11・PG-2-22・PG-2-24・PG-3-01・PG-3-07・PG-3-23・PG-4-01・PG-4-02・PG-4-09・PG-4-21・PG-4-23・PG-4-25・PG-5-01・PG-6-07・PG-6-22・PG-6-23） | 手動の補足 | R1・R2 |
| C2-F1 | PG-6-24 の時間のテストの揺れ（受入条件ではない） | 確かめ | R1・R2 と別 |
| C3-R3・C3-P5・C3-SPLIT・C3-F1・C3-PREP | サイクル3 の動作確認の項目（§8。受入条件の手動16件の確かめは上の行のとおり） | 確かめ | C3 |

- 手動16件: 上の表の「手動」の行（C2-105・106・108・230・231・330・331・430・530・630・631・T16・T21・T22・T23・T31）。サイクル2 で PG-2-31・PG-3-31 の2件が増えた

- R3（ゼロからの再現）は「7. R3 ゼロからの再現」、デモの通しは「6. デモの通し」の手順で行う。サイクル3 の項目は「8. サイクル3 の動作確認の項目」

## 6. デモの通し（機能レビュー会と同じ順で、時間を測る）
目的・時間の測り方・記録の形は `sprint-1-checklist.md` の「6. デモの通し」と同じ。`docs/sprints/sprint-2.md`「機能レビュー会のデモ項目と受入条件の対応」の D-1〜D-5 を本番と同じ順で1回通す。合否は対応する確認（右の列）で済ませておく

前提: 起動済み・**シードを入れ直した直後**（`docker compose exec -T api npm run db:seed`。確認で作ったグループ・お知らせを消すため）。ブラウザの Cookie を消し、ログイン画面から始める。PC 1280×800

| 順 | デモ | 操作（本番と同じ順） | 見せる物（通せたかの目安） | 対応する確認 |
|---|---|---|---|---|
| 1 | D-1 | `山田 太郎` でログイン → 図で `佐藤 花子` を選ぶ | ヘッダーの「お知らせ」に件数 1（シードの返事待ちの誘い）。詳細に見出し「インターフェース」と「つながるもとになる、思い・技術・活動です」、思い・技術・活動の別 | C2-108 |
| 2 | D-2 | ヘッダーの「ピアグループを作る」→ 名前・目的・インターフェース3つ →「作る」 | グループの詳細、「ピアグループを作りました」、「仲間を誘う」が開いている。図に新しいグループ（角の丸い四角）と 山田 太郎 への点線 | C2-230・C2-640 |
| 3 | D-4 前半 | そのまま「仲間を誘う」で「佐藤」と絞り込み → `佐藤 花子` を誘う | 「佐藤 花子さんを誘いました。返事を待っています。」 | C2-430 |
| 4 | D-3 | ログアウト → `鈴木 一郎` でログイン →「お知らせ」 | 件数のバッジ、先頭に「新しいピアグループ」・山田 太郎・グループの名前・「未読」。開くと件数が減る | C2-330 |
| 5 | D-4 後半 | ログアウト → `佐藤 花子` でログイン →「お知らせ」→「参加する」→「「◯◯」を見る」 | 「「◯◯」に参加しました」、図にグループと自分の点線、詳細のメンバーが2人 | C2-430 |
| 6 | D-5 | ログアウト → `山田 太郎` でログイン → 図で「防災テックの会」を押す → メンバーの `鈴木 一郎` を押す | 形と凡例（「四角: ピアグループ」「点線: メンバー」）、グループの詳細（目的・インターフェース・メンバー4人）、鈴木 一郎 の詳細へ | C2-630・C2-530 |

- 順の注: `sprint-2.md` の D-3（別のピアでお知らせ）は D-2 で作った後に見せるので、D-4 の誘う操作（作った人がまだログインしている間）を先に済ませる順にした。本番で順を変えない場合は、D-3 の後に 山田 太郎 でログインし直して誘う（ログインが1回増える）。どちらの順で通したかを記録する
- つまずきやすい所: D-2 で11個目のインターフェースは選べない（10個まで）。D-3 で開いた直後は「未読」の印が残り、ヘッダーの件数だけが先に減る（仕様。notifications.md §3.2）。D-5 でグループが見つけにくい時は一覧の「ピアグループ」の段から選び、選んだら一覧を閉じる
- 期待結果: 止まらずに通せる。コンソールのエラー・失敗した要求は、ログイン前の `GET /me` の 401 だけ
- 記録: 表（デモ・開始・終わり・所要時間・通せたか・つまずいた所）。スクリーンショット: `sprint-2-<ラウンド>-demo-<順>-<pc|sp>.png`

## 7. R3 ゼロからの再現
`sprint-1-checklist.md` の「7. R3 ゼロからの再現」の手順1〜14をそのまま行う。**`docker compose down -v` はユーザーの許可が要る**（オーケストレーターが許可を得てから行う）。Sprint 2 で読み替える所:
- 手順7: 人数の確認に加えて、`GET /api/v1/interfaces` は Cookie が要るので見ない。シードの後に C2-T16 の出力（9項目）を確かめる
- 手順11: テストの件数を直前の検証（モードB）と比べる
- 手順12: Sprint 1 の R1 の全項目に加えて、この手順書の R1 の全項目（C2-105 を除く。C2-105 は別の時間に行う）と C2-R2a・C2-R2b・C2-224・C2-231 を通す
- 手順13: この手順書の「6. デモの通し」
- 期待結果: `sprint-1-checklist.md` の R3 の期待結果に加えて、シードの9項目が C2-T16 の値、C2-630 の `groups` の値がサイクルの前のラウンドと同じ

## 8. サイクル3 の動作確認の項目（サイクル3 テスト設計で追加）
サイクル3 の動作確認（モードC）は、この節の項目と、§1〜§7 のうちオーケストレーターが指定するもので行う。順の目安: 開発（「続ける」と「個」のコミット）→ C3-SPLIT の「分ける前」の記録（分割のコミットの直前。開発の途中でオーケストレーターが呼ぶ）→ 開発（分割のコミット）→ C3-SPLIT の「分けた後」→ C3-COUNT → C3-F1 → R2（C2-R2a・C2-224・C2-231 の後に C3-P5）→ C3-R3（ゼロからの再現。デモの通しを含む）→ 会の直前に C3-PREP

### C3-R3 ゼロからの再現（`down -v` からの起動・シード・主な確認）
前提: **`docker compose down -v` はユーザーの許可が要る**（Sprint 2 では改めて許可を得る。総合レビュー C2 提案11-1）。オーケストレーターが許可を得て、始めと終わりを伝える。ほかの担当がテスト・確認をしていない時間に行う
1. §7（`sprint-1-checklist.md` の「7. R3 ゼロからの再現」の手順1〜8）で、`down -v` → `sh scripts/init-env.sh` → `docker compose up -d --build --wait` → `docker compose exec -T api npm run db:seed` まで行う。各命令の終了コードと所要時間を控える
2. シードの出力が C2-T16 の9項目の値（ピア 50・インターフェース 30・…・ピアグループ 4・メンバー 14・誘い 2・お知らせ 198）
3. テストの全件（api・web・shared）と型検査・Lint・整形の確かめ（`CLAUDE.md` の開発コマンド）。件数が直前の検証（モードB）と同じ
4. 主な確認を R1 の実行順で通す: C2-T16（手順2 で済）→ C2-108 → C2-630（手順1・3 だけ。`groups.total` が 4）→ C2-530 → C2-A1 → C2-230 → C2-330 → C2-430
5. R2 の主な確認: C2-R2a の手順1（db を止めて作る）、C2-231（共通のルール9〜11 で1回）
6. シードを入れ直して（`db:seed`）、§6 のデモの通し
7. `docker compose logs --tail=100 api web`
- 期待結果: §7 の期待結果のうち、手順1 で行う範囲（`sprint-1-checklist.md` の R3 の手順1〜8 に当たるもの: 各命令の終了コードが 0・`down -v` の後にボリュームが 0・db／api／web の3つとも起動し db と api が healthy・`/api/v1/health` が ok・人数がシードの前 0 → 後 50）に加えて、手順2〜6 が各確認の期待結果どおり（`sprint-1-checklist.md` の R3 の手順9〜14 と §7 の手順12・13 の読み替えは、C3-R3 の手順3〜7 に置き換えるので、その期待には照らさない。id の調べ直し・計測の道具の入れ直し・Sprint 1 の R1 の全項目・C1-42 は C3-R3 では行わない）。ログに意図しないエラーが無い（`postgres://` 0件）
- 記録: 手順1 の各命令の所要時間（特に `up --build`）、手順3 の件数、手順4〜6 の合否。写しは `sprint-2-C3-R3-<確認項目>-<pc|sp>.png`

### C3-P5 「参加しています…」のまま（動作確認 C2 参考5）の要求の記録
動作確認 C2 で、C2-R2a 手順4（先に辞退された誘いに「参加する」）の最初の1回だけ、押して 2.5秒後も「参加しています…」のままだった（4回中1回。要求の記録が無かった）。直前に api・db を止めて戻した後だった
前提: 起動済み・シード済み。R2 の C2-R2a・C2-224・C2-231 の後に行う（ほかの確認とは別に、下の1回分の手順を3回とも同じに通す。C2 で起きた時の並び＝C2-R2a の手順1〜3 で db・api を止めて戻した後に、同じ人が誘い・辞退・「参加する」をした流れを、毎回作り直す）。`<回>` は 1・2・3（回ごとに別の名前のグループを作り、`<INV>` を名前で選べるようにする）。ブラウザの Cookie を消し、ログイン画面から始める

**1回分の手順**（3回とも同じ。1・2回目は PC 1280×800、3回目はスマホ 375×812）
1. db と api を止めて戻す（C2-R2a の手順1・2 と同じ止め方）: `山田 太郎` でログイン →「ピアグループを作る」→ 名前「参加確認の会<回>」・目的・インターフェース1つを入れる → `docker compose stop db` →「作る」→「データベースに接続できません」→ `docker compose start db`（healthy まで待つ）→ `docker compose stop api` →「作る」→「APIに接続できません」→ `docker compose start api`（healthy まで待つ）→「作る」→ グループの詳細が出る
2. 誘う時にも db を止めて戻す（C2-R2a の手順3 と同じ）: 開いている「仲間を誘う」で `docker compose stop db` → `佐藤 花子` を押す → エラー → `docker compose start db`（healthy まで待つ）→ もう一度 `佐藤 花子` を押す →「佐藤 花子さんを誘いました。返事を待っています。」。db が healthy に戻った時刻を **T0** として控える（`date +%T`）
3. ログアウト → `佐藤 花子` でログイン →「お知らせ」を開いたら、共通のルール11 の記録の道具を入れる（「参加する」はまだ押さない）
4. 端末で、C2-R2a 手順4 の命令（佐藤 花子 の Cookie → 誘いの id → 辞退 → 後片付け）のとおり先に辞退する。誘いの id は「参加確認の会<回>」の行の id を `<INV>` とする（ほかのグループの返事待ちの誘いの行は選ばない）
5. 画面で「参加する」（「参加確認の会<回>」への誘いのもの）を押し、押した時刻を控える。T0 から押すまでの秒数を記録する（目安は 120秒以内。超えた回もそのまま続け、秒数を残す）。結果の文が出るまで見る（6秒を超えても出なければ、そのまま 10秒まで待つ）
6. `JSON.stringify(window.__reqlog)` を読む。Playwright なら `browser_network_requests` と `browser_console_messages` も保存する。`docker compose logs --since 3m api web` を保存する
7. ログアウトし、次の回は手順1 から（シードは入れ直さない。前の回のグループは残るが、名前が違うので手順4 で取り違えない）
- 期待結果: どの回も、押してから 6秒以内（記録の `POST …/group-invitations/<id>/accept` の `ms` が 6000 以内）に 409 →「この誘いにはすでに返事をしています」になり、一覧が取り直されて「への誘いを辞退しました」になる
- 「参加しています…」のまま 6秒を超えた回は不具合として報告する（画面の打ち切りは5秒なので、6秒を超えて押した表示のままなら、要求が出ていないか、応答の後に表示が戻っていない）。報告には、その回の記録の全行（`accept` の行が有るか、`ms`・結果）、コンソール、api のログの該当の時刻の行を貼る。記録に `accept` の行が無い時は「要求が出ていない」、行が `ok` なのに表示が替わらない時は「応答の後の表示」、行がまだ無い（待っている）時は「応答待ち」として分けて書く
- 再現しなかった時も、各回の `accept` の行（`ms` と結果）と、T0 から押すまでの秒数を記録に残す
- 手順1・2 で止めた時の表示が期待（C2-R2a の期待結果）と違った回は、C2-R2a の不具合として別に記録し、その回の手順5 以降はそのまま続ける

### C3-SPLIT MainScreen の分割の前後の比較（振る舞いを変えない作業の確かめ）
developer がサイクル3 で MainScreen を hook に分ける（振る舞いは変えない）。分ける前と後で次を比べる
- **「分ける前」は、分割のコミットの直前の状態の1つだけ**（開発の前ではない）。developer は「続ける」と「個」を先にコミットし、分割は別のコミットにする（分割の中で「続ける」「個」を直さない）。そうすると「分ける前」の時点で、開発の前に失敗していた11件はもう成功しているので、手順1 の差分は分割で足した・名前を変えたテストだけになる
- **取り方（作業ツリーを戻さない順）**: developer が「続ける」「個」をコミットし、分割に手を付ける前に、オーケストレーターが確認の担当を呼ぶ。確認の担当は `git status --short` が空で、`git log -1 --format=%h` がその時点のコミットであることを控えてから、手順1 と手順3 の「分ける前」を取る。終わったらオーケストレーターに伝え、developer が分割を始める（取っている間、ほかの担当はファイルを変えない・テストを流さない）
- **取り損ねて分割のコミットが済んだ後に取る時だけ**、作業ツリーを前のコミットに戻す。始める前に `git status --short` が空であること（開発中の変更が残っていれば戻さない。オーケストレーターに伝える）。命令: `git switch --detach <分割の直前のコミット>` → `docker compose restart web`（画面の作り直しを待つ。手順3 のため）→ 手順1・3 の「分ける前」を取る → `git switch sprint/2` → `docker compose restart web` → `git status --short` が空・`git log -1 --format=%h` が分割のコミットであることを確かめる。その間、ほかの担当は作業しない
1. web の全件の結果の一覧を、分ける前と後で取って比べる（`$TMPDIR` は端末の一時の場所。リポジトリに置かない）
   ```sh
   docker compose exec -T web npx vitest run --reporter=verbose 2>&1 | sed 's/\x1b\[[0-9;]*m//g' | grep -E '^ +(✓|×) ' | sed -E 's/ [0-9]+ms$//' | sort > "${TMPDIR:-/tmp}/web-before.txt"
   ```
   分けた後は `web-after.txt` に取り、`diff "${TMPDIR:-/tmp}/web-before.txt" "${TMPDIR:-/tmp}/web-after.txt"`
2. 分割の前に足したテストが、分けた後も成功していること: `docker compose exec -T web npx vitest run src/App.strict-mode.test.tsx src/screens/InvitePanel.test.tsx src/App.group-create.test.tsx src/App.group-create-race-late-list.test.tsx src/App.group-create-race.test.tsx src/App.group-create-unreachable.test.tsx src/screens/MainScreen.test.tsx`
3. 実ブラウザの要求の回数（StrictMode の開発の画面）: シードを入れ直し、ログイン画面で共通のルール11 の記録の道具を入れる → `山田 太郎` でログイン → 最初の図が出る → 「お知らせ」→ 一覧が出る → 「ピアグループを作る」→ 名前「分割の確認の会」ほかを入れて「作る」→ 誘える人の一覧が出る → `佐藤 花子` を誘う → もう一度「お知らせ」→ お知らせの「閉じる」→ 図の下の「図の人とピアグループを一覧で選ぶ」で `佐藤 花子` を選ぶ（詳細が出る）→ 一覧で「防災テックの会」を選ぶ（グループの詳細が出る）→ 一覧で「防災テックの会」をもう一度選ぶ（詳細は替わらない）→ 一覧で `佐藤 花子` を選ぶ → 詳細の「この人のつながりを見る」（中心が 佐藤 花子 の図が出る）。最後に次で要求を種類ごとに数える（id は `:id` にまとめる）
   ```js
   JSON.stringify(Object.entries(window.__reqlog.reduce((acc, row) => { const name = row.method + ' ' + row.url.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':id').replace(/^https?:\/\/[^/]+/, ''); acc[name] = (acc[name] || 0) + 1; return acc; }, {})))
   ```
   分ける前と後で1回ずつ行う（前の回で作ったグループが残らないよう、それぞれの前にシードを入れ直す）
4. 分けた後に、C2-224（PG-2-24 の実ブラウザ）と C3-F1 を通す
- 期待結果: 手順1 の差分が無い（分割のコミットで足した・名前を変えたテストがあれば、その行だけで、報告に理由を書く）。手順2 がすべて成功。手順3 の種類ごとの回数が前後で同じ（参考: 画面のテスト `App.strict-mode.test.tsx` では、描いた時の読み込み（`GET /me`・ログイン画面の `GET /peers`・最初の図・お知らせの一覧）は StrictMode で2回、利用者の操作で出す要求（ログイン・既読・インターフェースの一覧・作る・図の取り直し・誘える人の一覧・誘う・選んだ人やグループの詳細・中心の切り替えの図）は1回で、同じものの選び直しでは詳細の要求が出なかった。手順3 の「閉じる」から後の操作では、`GET /api/v1/peers/:id` が2回（佐藤 花子 を2回選び替えた分）、`GET /api/v1/peer-groups/:id` が2回（「閉じる」で作ったグループの詳細を読み直す1回と「防災テックの会」を選んだ1回。選び直しでは増えない）、中心の切り替えの分の network が1回増える見込み）。手順4 が各確認の期待結果どおり
- 記録: 手順3 の表（種類・前・後）。違いがあれば、どの操作で増えたか・減ったかを書き、不具合として報告する（振る舞いを変えない作業なので、回数の違いはそれだけで要修正）

### C3-COUNT 数え方の「個」の終わりの確かめ（開発の後。テスト設計 C3 §3.3 の申し送り）
画面のテストは段の見出しの数が 2 の時しか見ないので、実装の3か所（図の上の文・一覧の `<summary>`・一覧のピアグループの段の見出し）がそろって「個」になったかを、ソースでも確かめる
1. `git grep -n '}つ' -- packages/web/src` が0件（式の後ろに「つ」が残っていない。開発の前は `view-text.ts` 2か所・`PeopleList.tsx` 1か所の3件）
2. `git grep -nE 'ピアグループ ?（?[0-9]+つ' -- packages/web/src` が0件（「ピアグループ（2つ）」「ピアグループ 10つ」の形。テストの期待も含む。数字の後ろの「つ」だけで探すと「1つ目」などの注釈に当たるので、この形で探す）
3. `git grep -n 'ピアグループ' -- packages/web/src/graph/view-text.ts packages/web/src/screens/PeopleList.tsx` の行のうち、数を出す行（図の上の文・一覧の `<summary>`・段の見出し）がすべて「個」で数えている
4. 実ブラウザ（PC）: `山田 太郎` でログインし、図の上の文・「図の人とピアグループを一覧で選ぶ」の `<summary>`・開いた一覧の「ピアグループ（N個）」の3か所を見る（シードの直後はグループ 4 の想定。C2-630 の `groups.total`）
- 期待結果: 手順1・2 が0件、手順3・4 の3か所がすべて「N個」。「つ」が1か所でも残れば要修正
- 記録: 手順1〜3 の出力の行数と、手順4 の3か所の文

### C3-F1 時間のテストを10回（うち3回は api と同時）
§4 の C2-F1 を、サイクル3 の開発の後（MainScreen の分割・「続ける」・数え方の「個」の後）に流し直す（総合レビュー C2 提案11-3）
1. 次の命令で、web の全件を10回続けて流す。8〜10回目は api の全件を同時に流す（同時に始め、両方の終わりを待つ）
   ```sh
   for i in $(seq 1 10); do echo "== $i"; if [ "$i" -ge 8 ]; then docker compose exec -T api npm test > "${TMPDIR:-/tmp}/api-$i.log" 2>&1 & fi; docker compose exec -T web npx vitest run --reporter=verbose 2>&1 | sed 's/\x1b\[[0-9;]*m//g' | grep -E "1回の計算が|時間の判定の確かめ|Tests  "; wait; if [ "$i" -ge 8 ]; then sed 's/\x1b\[[0-9;]*m//g' "${TMPDIR:-/tmp}/api-$i.log" | grep -E "Tests  "; fi; done
   ```
2. 失敗した回があれば、§4 の手順3 のとおり単独で5回流す
- 期待結果: 10回とも、時間のテスト2件・「時間の判定の確かめ」・調べる量のテスト（`group-layout-cost.test.ts`）が成功し、web の全件の件数が毎回同じ（失敗0）。8〜10回目の api の全件も毎回成功
- 記録: 回・負荷の有無・時間のテスト2件の結果（失敗なら失敗の文の値）と行末の所要時間・全件の件数の表（`sprint-2-C2-check.md` §4 と同じ形）。C2 の結果（10回中1回失敗）との違いを書く
- 揺れた時の扱いは §4 の C2-F1 と同じ（上限を緩めない。どの回・どの値・負荷の有無を報告する）

### C3-PREP 会の直前の準備（機能レビュー会の始まる前に行う。総合レビュー C2 提案10-1）
前提: 会の始まる5〜10分前。オーケストレーターが、ほかの担当にテスト・確認・`pause db` をしないよう伝えてから行う
1. `docker compose ps --format '{{.Service}} {{.Status}}'` で db・api・web の3つが起動し、db と api が `healthy`。`Paused` の文字が無い（あれば `docker compose unpause db` の後、healthy まで待つ）
2. `curl -s http://127.0.0.1:3000/api/v1/health` が `{"status":"ok","db":"ok"}`
3. `docker compose exec -T api npm run db:seed` の後に `echo $?` が `0`、出力の9項目が C2-T16 の値（確認で作ったグループ・お知らせを消し、シードの直後の状態にする）
4. ブラウザ: このアプリのほかのタブを閉じる。localhost の Cookie を消す（または開いている画面でログアウトする）→ http://localhost:5173 を開き直す（キャッシュを捨てて再読み込み）→ ログイン画面が出る。窓の大きさ 1280×800・拡大 100%。開発者ツールは閉じる
5. ログイン画面の接続状態のカードが「接続OK」（エラーの帯が出ていない）。ここではログインしない（デモの最初の操作で行う）
6. 見せる写しを開いておく: 「作れたか確かめる」の和らげ方は会の場で `pause db` を使わず、写し `docs/sprints/img/sprint-2-C2-231-unreachable-pc.png`・`-231-failed-pc.png`・`-231-found-pc.png`（サイクル3 で撮り直したならその版）で見せる（総合レビュー C2 提案10-2）。DB の停止を見せる場合の命令（`docker compose stop db`・`docker compose start db`）を端末に用意する
7. `docker compose logs --tail=50 api web` に、準備の間のエラーの行が無い
- 期待結果: 手順1〜7 がすべて期待どおり。どれかが違えば会の前にオーケストレーターへ伝える（直せない時は、§6 のデモの通しのどこが見せられないかを添える）
- 記録: 行った時刻と各手順の結果を1行ずつ（会の記録に添える）
