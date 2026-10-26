# Sprint 1 動作確認の手順書（手動・人の受入条件）

- 対象: `docs/sprints/sprint-1.md` の受入条件のうち、種別が「手動」と「人」のもの（16件）と、自動の受入条件のうち実ブラウザでしか確かめられない部分（C1-221）
- 使う場面: 動作確認（モードC）の R1（正常系）・R2（異常系・状態変化）・R3（ゼロからの再現）、および機能レビュー会
- 作成: tester（サイクル1 テスト設計）。テスト設計の報告は `docs/sprints/reports/sprint-1-C1-test.md`
- 改訂: tester（サイクル2 テスト設計。報告 `docs/sprints/reports/sprint-1-C2-test.md`）。C1-40・C1-506 を楕円の輪と名前の出し分け（受入条件 S1-2-40・T1-5-06 の改訂）に合わせて書き直し、画素比 1・2・3 と名前の重なりの計測の手順を足した。C1-32 に本文の上限の 413、C1-41 を `127.0.0.1` に、C1-42 に測り始め・測り方と api の停止を足した。C1-221（ログアウトの送信中・失敗後のフォーカス。S1-1-22 の実ブラウザの部分）を新設
- 改訂: tester（サイクル3 テスト設計。報告 `docs/sprints/reports/sprint-1-C3-test.md`）。共通のルール10に道具の入れ方（Playwright・Chromium の版）を足した。C1-32 に本文を送る途中の切断（手順8）、C1-42 に回数・6秒を超えた時・文言が出ない時の扱いと記録する値、C1-402 の期待結果に連鎖して失敗するテストを足した。「6. デモの通し」「7. R3 ゼロからの再現」を新設
- 改訂: tester（サイクル3 テスト設計レビューの反映。報告 `docs/sprints/reports/sprint-1-C3-test-fix.md`）。C1-42 で戻した後に図が出ない回を「元のグラフに戻らない」不具合に数える（道具の失敗にしない）。C1-32 手順8の期待結果に `"error":null` と終了コード0を足した。C1-42 の3回測る例の1行目に `TMP_OUT` を作る行を置いた
- 改訂: tester（サイクル3 動作確認の軽微1の修正。報告 `docs/sprints/reports/sprint-1-C3-check-fix.md`）。C1-402 の連鎖して失敗するテストを実測の内訳（5ファイル・9件）に直し、別の壊れと判断する条件を書いた
- 「自動」の受入条件は Vitest のテストで確かめる（報告の対応表）。Sprint 0 の手動の確認は `docs/sprints/sprint-0-checklist.md` を引き続き使う（劣化の確認）

## 共通のルール
1. 起動は `docker compose up -d --build --wait`。「起動済み」はこの手順が終了コード0で戻った状態。「シード済み」はその後 `docker compose exec -T api npm run db:seed` を実行した状態
2. 秘密情報の値を表示するコマンド（`cat .env`、`docker compose config`（`--services`・`--volumes` 以外）、コンテナ内の `env`・`printenv`）は使わない。ログは `grep -c` で件数だけを見る
3. 終了コードは各コマンドの直後に `echo $?` で確認する。`grep -c` による件数の確認とは別の実行で行う（`grep -c` は0件で終了コード1を返すため）
4. コマンドに `.env` という文字列を含む確認、`.env` に触れる確認は「人が実施」。AI（tester）は実行しない（ADR 0006）
5. `docker compose exec` には必ず `-T` を付ける（Sprint 0 の手順書の共通のルール8と同じ理由）
6. 各ラウンドの最後に `docker compose logs --tail=100 api web` を見る。エラーがあれば画面が正常でも不具合として扱う。ブラウザのコンソールのエラーと失敗したネットワーク要求も見る（ただし、確認の手順で意図して起こした 401・404・503 の要求は除く）
7. 画面は PC 幅（1280×800）とスマホ幅（375×812）の両方で確認する。受入条件で大きさが決まっている確認（390×844、844×390、拡大 400% など）はその大きさでも行う。スクリーンショットは `docs/sprints/img/sprint-1-<確認項目>-<pc|sp>.png` に保存する（例 `sprint-1-C1-40-graph-pc.png`）
8. Cookie を保存する一時ファイルは `COOKIE=$(mktemp)` で作り、確認の後に `rm -f "$COOKIE"` で消す。Cookie の値を画面やログに貼らない（署名付きの値のため）
9. 山田 太郎・佐藤 花子 の id は次のコマンドで調べ、以下の `<山田 太郎の id>` などに入れる（シードの id は名前から決まるので、入れ直しても同じ。data-model §4.4）
   ```sh
   docker compose exec -T api node -e "fetch('http://127.0.0.1:3000/api/v1/peers').then(r=>r.json()).then(b=>{for(const n of ['山田 太郎','佐藤 花子'])console.log(n, b.peers.find(p=>p.name===n).id)})"
   ```
10. 計測の道具（サイクル2で追加。`e2e/manual/`。リポジトリは Playwright を依存に持たないので、環境変数 `PLAYWRIGHT_MODULE` に playwright パッケージのディレクトリを、Chromium の版が合わない時は `PLAYWRIGHT_CHROMIUM` に実行ファイルのパスを指定する。各ファイルの先頭に使い方）
   - **ゼロからの環境での入れ方**（サイクル3で追加。ホストの Node.js 22 以上で動かす。コンテナの中では動かさない（`docker compose stop`／`start` をホストから実行するため））
     1. リポジトリの外に作業用のディレクトリを作り、そこに Playwright を入れる（リポジトリの `package.json`・依存のロックファイルを変えないため）。版は **1.64.1** に固定する（サイクル3 テスト設計で道具を動かした版。Chromium の版 1248＝156.0.8078.4 を使う）
        ```sh
        PW_DIR=$(mktemp -d)
        (cd "$PW_DIR" && npm init -y > /dev/null && npm i playwright@1.64.1 && npx playwright install chromium)
        export PLAYWRIGHT_MODULE="$PW_DIR/node_modules/playwright"
        ```
     2. 確かめる: `(cd "$PW_DIR" && npx playwright --version)` が `Version 1.64.1`。`npx playwright install chromium` は、版の合う Chromium が既にあれば何も出さずに終わる（無ければ約 150MB を取ってくる。社内の通信の制限で取れない時は人に依頼する）
     3. この版で入れた時は `PLAYWRIGHT_CHROMIUM` は要らない。別の版の playwright（例 npx のキャッシュの版）を使っていて「Executable doesn't exist」で止まる時だけ、入っている Chromium の実行ファイル（Windows は `%LOCALAPPDATA%\ms-playwright\chromium_headless_shell-<版>\chrome-headless-shell-win64\chrome-headless-shell.exe`）を `PLAYWRIGHT_CHROMIUM` に指定する
     4. 道具はリポジトリの直下で `node e2e/manual/<ファイル>` と実行する（`measure-error-time.mjs` は `docker compose` を呼ぶため）。シェルを開き直したら手順1の `export` をやり直す
     5. 後片付け: 確認がすべて終わったら `rm -rf "$PW_DIR"`（ブラウザ本体は利用者のキャッシュ（`ms-playwright`）に残るので、次は取ってこない）
   - `send-broken-body.mjs`（サイクル3で追加）: 本文を送る途中で接続を切る要求を実際のサーバーに送る（C1-32 の手順8）。Playwright は要らない
   - `label-overlap.js`: グラフの名前の重なりを数える（ブラウザの中で動く。開発者ツールのコンソールに貼ってもよい）。出力の `overlapPairs`（名前の箱どうしが 4px² を超えて重なる組）、`coveredByFront`（名前に手前の人の円がかかる件数）、`coveredBySameZ`（同じ重なり順の円がかかる件数）、`classMismatches`（クラス `label-hidden` が `labelVisibility` の期待と違う人）、`shownByHop`（名前が出ている人数）、`horizontalScroll`（横スクロール）を期待結果と見比べる。`touchesBehind`（名前が奥の円の端にかかる件数）は仕様で許される参考の値
   - `measure-labels.mjs`: 表示領域の大きさ・画素比（`--dpr 1|2|3`）・スマホの文脈（`--mobile`）を指定して新しいブラウザ文脈でログインし、上の計測を行う。`--zoom`（ホイールで拡大・縮小）、`--fit`（「全体を表示」）、`--select`（一覧で人を選ぶ）、`--open-list`（一覧を開いたまま）、`--shot`（スクリーンショット）
   - `measure-error-time.mjs`: db または api を止めて、最初の API の要求の開始からエラーの文言が出るまでの時間を測り、戻した後に「もう一度読み込む」で元のグラフに戻ることまで確かめる（C1-42）。毎回、測っている間の `/api/v1/` の要求それぞれの開始・終わり・status・失敗の理由（`requests`）と判定（`verdict`）を出す。文言が出なかった回も記録を出してから終わる（サイクル3）
   - 道具の出力は補助で、合否は各手順の期待結果で決める。スクリーンショットは必ず目でも見る

## 1. R1 正常系（API）

### C1-17（S1-1-17）Vite のプロキシ経由でログインできる
前提: 起動済み・シード済み
1. `COOKIE=$(mktemp)`
2. `curl -i -X POST -H 'Content-Type: application/json' -d '{"peerId":"<山田 太郎の id>"}' -c "$COOKIE" http://localhost:5173/api/v1/session`
3. `curl -i -b "$COOKIE" http://localhost:5173/api/v1/me`
- 期待結果: 手順2が `HTTP/1.1 200`、`Set-Cookie: scb_session=…` があり、属性に `HttpOnly`・`SameSite=Lax`・`Path=/api/v1`・`Max-Age=604800` があり、`Secure`・`Domain` が無い。本文が `{"peer":{"id":"<山田 太郎の id>","name":"山田 太郎",…},"pendingInboxCount":3}`。手順3が `HTTP/1.1 200` で同じ本文（`pendingInboxCount` が 3）
- 後片付け: `rm -f "$COOKIE"`（C1-41 は `127.0.0.1` で Cookie を作り直すので、この Cookie は使わない）

### C1-32（S1-1-32）未対応メソッドは 404、HEAD は GET と同じ
前提: 起動済み
1. `curl -i http://localhost:3000/api/v1/session`
2. `curl -i -X PUT http://localhost:3000/api/v1/me`
3. `curl -I http://localhost:3000/api/v1/health`
4. 2048 バイトの本文のファイルを作る（JSON の後ろを空白で埋める。ASCII なので文字数＝バイト数）
   ```sh
   BODY=$(mktemp)
   printf '%-2048s' '{"peerId":"<山田 太郎の id>"}' > "$BODY"
   wc -c < "$BODY"
   ```
5. `curl -i -X POST -H 'Content-Type: application/json' --data-binary @"$BODY" http://127.0.0.1:3000/api/v1/session`（curl は本文の長さのヘッダーを付ける）
6. 本文の長さのヘッダーを付けない通り道: `curl -i -X POST -H 'Content-Type: application/json' -H 'Transfer-Encoding: chunked' --data-binary @"$BODY" http://127.0.0.1:3000/api/v1/session`
7. 上限ちょうど: `printf '%-1024s' '{"peerId":"<山田 太郎の id>"}' > "$BODY"` の後に手順5を実行する（Cookie は保存しない）
8. 本文を送る途中の切断（S1-1-05 (7)・T1-1-06 の実サーバーでの補足。サイクル3で追加）: `T1=$(date -u +%Y-%m-%dT%H:%M:%SZ); sleep 1` → `node e2e/manual/send-broken-body.mjs` → `sleep 2` → `docker compose logs --since "$T1" api | wc -l`
- 期待結果: 手順1・2がどちらも `HTTP/1.1 404`、本文がちょうど `{"code":"NOT_FOUND","message":"指定されたAPIは存在しません"}`、`Set-Cookie` が無い（405 は使わない。ADR 0005 追記）。手順3が `HTTP/1.1 200` で本文なし。手順4の出力が `2048`。手順5・6がどちらも `HTTP/1.1 413`、本文がちょうど `{"code":"REQUEST_REJECTED","message":"リクエストを受け付けられません"}`、`Set-Cookie` が無い（S1-1-18。サイクル2で追加）。手順7が `HTTP/1.1 200` と `Set-Cookie: scb_session=…`（値は記録しない）
- ログの確認（上限超えでログを出さない。T1-1-06。サイクル2 テスト設計レビューの提案で、時刻の範囲で見る形に直した）: 手順5の直前に `T0=$(date -u +%Y-%m-%dT%H:%M:%SZ)` で時刻を控え、手順6の直後（手順7の前）に `docker compose logs --since "$T0" --timestamps api` を見る。行が **0**（`docker compose logs --since "$T0" api | wc -l` が `0`）。行があれば、時刻付きのまま報告に貼る
- 手順8の期待結果: 道具の出力がちょうど `{"sentBytes":11,"response":null,"error":null,"closed":true}`（応答は送り手が切るので届かない）で終了コード0、ログの行数が **0**。`error` が `null` でない（例 `"ECONNREFUSED"`。道具は終了コード1を返す）回は要求が api に届いていないので合格にせず、health が `{"status":"ok","db":"ok"}` になってから測り直す（サイクル3 テスト設計レビューの提案）。行があれば時刻付き（`--timestamps`）で報告に貼る（実装前・修正前は「捕捉されない例外が発生しました（code: ECONNRESET）」の1行が出る。サイクル3 テスト設計で確認）。api が動き続けていること（`curl -s http://127.0.0.1:3000/api/v1/health` が `{"status":"ok","db":"ok"}`）
- 後片付け: `rm -f "$BODY"`

### C1-41（S1-2-41）network の応答時間
前提: 起動済み・シード済み
1. `COOKIE=$(mktemp)`
2. `127.0.0.1` に対してログインし、Cookie を作る（curl の Cookie ファイルはホスト名ごとに分かれるので、`localhost` で作った Cookie は `127.0.0.1` に送られない。C1-17 の Cookie は使わない）
   ```sh
   curl -s -o /dev/null -w '%{http_code}\n' -X POST -H 'Content-Type: application/json' -d '{"peerId":"<山田 太郎の id>"}' -c "$COOKIE" http://127.0.0.1:3000/api/v1/session
   ```
3. 次を実行し、5つの値を記録する（`localhost` は Windows で IPv6 を先に試す待ち（約 0.2 秒）が入り、計算の時間を測れないため使わない。サイクル2で変更）
   ```sh
   for i in 1 2 3 4 5; do curl -s -o /dev/null -w '%{http_code} %{time_total}\n' -b "$COOKIE" 'http://127.0.0.1:3000/api/v1/peers/<山田 太郎の id>/network?depth=3'; done
   ```
- 期待結果: 手順2が `200`。手順3の5行がすべて `200` で始まり（401 なら Cookie がそのホストに送られていない。手順2からやり直す）、時間の中央値（小さい順に並べて3番目）が 0.5 秒以下。報告に5つの値と中央値を書く（network.md §7。参考: サイクル2 設計の実測は約 0.004 秒）
- 後片付け: `rm -f "$COOKIE"`

## 2. R1 正常系（画面）

### C1-30（S1-1-30）ログイン・再読み込み・Cookie の属性・ログアウト
前提: 起動済み・シード済み。ブラウザの Cookie を消しておく
1. ブラウザで http://localhost:5173 を開く
2. ログイン画面で「山田」と絞り込み、`山田 太郎` を選ぶ
3. 画面を再読み込みする
4. 開発者ツールのアプリケーション（ストレージ）で Cookie `scb_session` を見る
5. ヘッダーの「ログアウト」を押す
6. 開発者ツールで Cookie をもう一度見る
- 期待結果: 手順2の後、ヘッダーに「ログイン中 山田 太郎」とグラフの画面。手順3の後もログインしたまま（ログイン画面が出ない）。手順4で `scb_session` が HttpOnly・SameSite=Lax・Path=/api/v1。手順5でログイン画面に戻り「ログアウトしました。」が出る。手順6で `scb_session` が無い
- スクリーンショット: `sprint-1-C1-30-login-<pc|sp>.png`（手順1のログイン画面）、`sprint-1-C1-30-main-<pc|sp>.png`（手順2の後）

### C1-31（S1-1-31）シードを入れ直してもログインしたまま
前提: C1-30 の手順3の状態（ログイン中）
1. `docker compose exec -T api npm run db:seed` を実行し、直後に `echo $?`
2. 画面を再読み込みする
- 期待結果: 手順1の終了コード0。手順2の後もログインしたまま、ヘッダーに `山田 太郎`

### C1-40（S1-2-40）同心円のグラフと配置
前提: 起動済み・シード済み・`山田 太郎` でログイン（中心が自分、1次7人・2次21人・3次19人）。名前の数え方は共通のルール10の `label-overlap.js`（または `measure-labels.mjs`）
1. PC（表示領域 1280×800、画素比 1）で最初の表示を見る。計測: `node e2e/manual/measure-labels.mjs --width 1280 --height 800 --dpr 1 --shot docs/sprints/img/sprint-1-<ラウンド>-40-graph-pc.png`
2. 同じ画面で画素比 2 でも計測する（`--dpr 2`）
3. PC 1280×800 で「図の人を一覧で選ぶ」を開いたまま図を見る（`--open-list`）。続けて一覧を閉じる
4. スマホ幅 390×844 の縦向きで、画素比 1・2・3 のそれぞれで最初の表示を見る（`--width 390 --height 844 --mobile --dpr 1`、`--dpr 2`、`--dpr 3`）
5. 375×812（画素比 2）と 320×568（画素比 2）でも最初の表示を見る
6. 390×844 で、キャンバスの上下の外に指を置いて（Playwright ではタッチの操作またはキャンバスの外でのスクロール）ページの最後（詳細のペインの下端）まで進める
7. 844×390 の横向きにして、キャンバスの左右の空きに指を置いてページの最後まで進める
8. PC 1280×800 に戻し、画面の拡大を 400% にして、キャンバスの左右の空きにポインタを置いてホイールでページの最後まで進める（ブラウザの拡大操作ができない道具では未確認として報告し、人が行う確認に回す）
- 期待結果
  - 手順1・2: グラフ｜詳細 の2ペイン。中心が `山田 太郎`（自分のオレンジの塗り＋濃い枠）。輪と輪の目安の破線が**横長の楕円**（キャンバス約 870×458 で、目安の幅×高さが約 428×208・594×289・760×370）。線の太さとノードの大きさに差が見える。指標のまとめに「あなたから見た人数」と 1次 7人・2次 21人・3次 19人・合計 47人。**全員の名前が出る**（`shownByHop` が 0:1・1:7・2:21・3:19）。**名前どうしが重ならない**（`overlapPairs` 0）、**どの名前も手前の円に隠れない**（`coveredByFront` 0、`coveredBySameZ` 0。名前が下の円の端にかかる `touchesBehind` はよい）。`classMismatches` 0。中心の名前は先頭の「あなた」が読める。画素比 1 と 2 で同じ結果
  - 手順3: 一覧を開くとキャンバスが低くなり図全体が縮む（拡大率 約 0.81）。中心・1次（と選択中の人）の名前だけが出て重ならない（`shownByHop` 2・3 が 0、`overlapPairs` 0）。閉じると手順1の状態（全員の名前）に戻る（`graph.md` §2.3.1 の「一覧を開いた時」）
  - 手順4: 横スクロールが出ず（`horizontalScroll` false）、グラフの下に詳細が並ぶ。**画素比 1・2・3 のどれでも、最初の表示は中心と1次の名前だけ**（`shownByHop` が 0:1・1:7・2:0・3:0）で、**重ならない**（`overlapPairs` 0、`coveredByFront` 0。中心の名前に1次の円がかからない）。`classMismatches` 0
  - 手順5: 図が欠けず（キャンバスに収まる）、中心と1次の名前だけが出て重ならない（名前は小さくなってよい。320×568 は拡大率 約 0.81）
  - 手順6〜8: ページの最後まで進められ、横スクロールが出ない（`graph.md` §5）
- 記録: 手順1〜5の計測の出力のうち `canvas`・`zoom`・`shownByHop`・`overlapPairs`・`coveredByFront`・`coveredBySameZ`・`classMismatches`・`horizontalScroll` を報告に表で書く
- スクリーンショット: `sprint-1-<ラウンド>-40-graph-pc.png`、`-graph-dpr2-pc.png`、`-open-list-pc.png`、`-graph-dpr1-sp.png`・`-dpr2-sp.png`・`-dpr3-sp.png`（390×844）、`-graph-375-sp.png`、`-graph-320-sp.png`、`-landscape-sp.png`（844×390）、`-zoom400-pc.png`

### C1-330（S1-3-30）佐藤 花子 の詳細
前提: 起動済み・シード済み・`山田 太郎` でログイン
1. PC 幅で、グラフのノードまたは「図の人を一覧で選ぶ」から `佐藤 花子` を選ぶ
2. スマホ幅（390×844）でも同じ操作をし、グラフの下の詳細を見る
- 期待結果: 右（スマホでは下）の詳細ペインに、所属・サブネット・地域・自己紹介・タグ（思い・技術・活動の別が文字で分かる）・似ている度（%）・「あなたから2次」・共通の知人（1人以上の名前）が出る
- スクリーンショット: `sprint-1-C1-330-detail-<pc|sp>.png`

### C1-420（S1-4-20）他の人を中心にする・自分に戻す・別の人でログイン
前提: 起動済み・シード済み・`山田 太郎` でログイン
1. `佐藤 花子` を選び、詳細の「この人のつながりを見る」を押す
2. グラフの「自分を中心に戻す」を押す
3. ログアウトし、ログイン画面で `佐藤 花子` を選ぶ
- 期待結果: 手順1で中心の見出しが「中心: 佐藤 花子さん」、指標のまとめが「佐藤 花子さんから見た人数」、山田 太郎 は2次のリング（自分のオレンジの塗り＋濃い枠のまま、中心は濃い灰色）。手順2で「中心: 山田 太郎（あなた）」に戻り、「自分を中心に戻す」が消える。手順3で 佐藤 花子 中心のグラフ（中心の見出し「中心: 佐藤 花子（あなた）」）
- スクリーンショット: `sprint-1-C1-420-center-other-<pc|sp>.png`（手順1の後）

### C1-505（T1-5-05）選択中の二重枠
前提: 起動済み・シード済み・`山田 太郎` でログイン
1. 1280px で、中心（自分）・1次・2次・3次の人をそれぞれ選ぶ
2. 390px でも同じ操作をする
- 期待結果: どのノードでも、白の内側の枠と濃い外側の枠の二重枠が見え、選ぶ前と区別できる。自分を選んだ時は自分の濃い枠が二重枠に替わる
- スクリーンショット: `sprint-1-C1-505-selected-hop<0|1|2|3>-<pc|sp>.png`（8枚）

### C1-506（T1-5-06）最初の表示の名前・拡大・縮小・「全体を表示」
前提: C1-505 と同じ画面（何も選んでいない状態から始める）。計測は共通のルール10の道具
1. 表示領域 1280×800 で最初の表示を見る（C1-40 の手順1の計測を使ってよい）
2. 390×844 で、画素比 1・2・3（Playwright の `deviceScaleFactor`）のそれぞれで最初の表示を見る（C1-40 の手順4の計測を使ってよい）
3. 390×844（画素比 2）でピンチ（Playwright ではキャンバスの真ん中での `page.mouse.wheel` の拡大）で、拡大率を 1.05 前後（2次・3次の境目 1.115 の少し下）にして計測し、続けて 1.15 前後（少し上）にして計測する（`--zoom 1.05`、`--zoom 1.148`）
4. 続けて縮小し、拡大率 0.6 前後（2次・3次が消える）と 0.47 前後（中心・1次も消える）で計測する
5. 一覧で `佐藤 花子`（2次）を選んでから、最小（拡大率 0.3 付近）まで縮小して計測する（`--select "佐藤 花子" --zoom 0.31`）。道具は一覧を押した後に図を見える所まで戻してから縮小・撮影する（サイクル3で修正。出力の `graphInView.fullyVisible` が `true` なら写しに図全体が写っている）
6. 「全体を表示」を押して計測する（`--zoom 1.148 --fit`）。PC 1280×800 でも、縮小（0.6 前後）の後に「全体を表示」を押して計測する
- 期待結果
  - 手順1: 全員の名前が出て重ならない（C1-40 の手順1と同じ）。手順2: 画素比 1・2・3 のどれでも中心と1次の名前だけが出て、2次・3次の名前は出ない。重ならない
  - 名前はノードの下に白の背景付きで出て、ノードの塗りの上に重ならない。いちばん細い線が見える。自分のノードの名前は先頭の「あなた」が読める（後ろが「…」で省かれてもよい）
  - 手順3: 1.05 前後では2次・3次の名前は出ない（`shownByHop` 2・3 が 0）。1.15 前後で全員の名前が出る。**このとき出ている名前は、1次と2次の組を含めてどの組も重なってよい**（`overlapPairs` は 0 でなくてよい。サイクル1 R2 の実測は 33 組。T1-5-06 の改訂、`graph.md` §2.3.1 の注）。`classMismatches` は 0
  - 手順4: 縮小すると2次・3次の名前が先に消え（0.6 前後で `shownByHop` 2・3 が 0、中心・1次は出る）、さらに縮小すると中心・1次の名前も消える（0.47 前後で全員 0）。`classMismatches` 0
  - 手順5: **選んでいる人（佐藤 花子）の名前は最小まで縮小しても残る**（`shownByHop` が 2:1 だけ、`selected` の `shown` が true）。ほかの人の名前は消える
  - 手順6: 拡大率が最初の値（390×844 は 1、1280×800 は 1）に戻り、手順1・2と同じ名前が出る（390×844 は中心と1次だけで重なり 0、1280×800 は全員で重なり 0）
- 判断の目安: 最初の表示（拡大率 1）での重なり・画素比による違いは不具合（サイクル1の不具合1・2の再発）。拡大して出た名前の重なりは仕様の範囲（Sprint 2 で間引き）
- スクリーンショット: `sprint-1-<ラウンド>-506-initial-dpr<1|2|3>-sp.png`、`-zoomed-sp.png`（手順3の 1.15）、`-zoomed-out-sp.png`（手順4）、`-selected-min-sp.png`（手順5）、`-reset-sp.png`・`-reset-pc.png`（手順6）

## 3. R2 異常系・状態変化

### C1-42（S1-2-42）DB・api を止める・戻す（エラーの表示までの時間）
前提: 起動済み・シード済み・`山田 太郎` でログインしてグラフを表示中。共通のルール10の道具が動く（`PLAYWRIGHT_MODULE` を設定済み）
- **時間の測り方**（ADR 0005「エラーの表示までの時間」「エラーの表示までの時間の測り方」）: 測り始めは「その操作で最初に出た API の要求の開始」（再読み込みは `GET /me`、グラフの再取得は `GET /peers/{id}/network`）、終わりは「エラーの文言が画面に出た時」。操作から最初の要求までの時間（開発用の Vite が画面を配る時間など）は含めない
- **合否は道具の自動の計時で決める**: `node e2e/manual/measure-error-time.mjs --stop <db|api> --action <reload|center> --shot <パス>`（止める・測る・戻す・「もう一度読み込む」までを行う）。開発者ツールの目視は数百ミリ秒の誤差があるので、6秒の境目の判断には使わない（人が画面を見る確認として使うのはよい）
- 道具の出力で見る値
  - `shown`（文言が待つ上限（既定 15 秒）までに出たか）、`elapsedMs`（合否に使う値）、`withinLimit`、`loginShown`、`restored`（戻した後に図が15秒以内に出て（`restoredGraphShown`）、メイン画面に戻り、かつ図の中心 `restoredGraphCenter` と見出し `restoredCenter` が元の中心（`--action reload` は 山田 太郎、`--action center` は 佐藤 花子）の時だけ `true`。図が出なかった時も `false` で、道具の失敗ではない）、`restoredMessages`（戻した後の画面の `role="alert"`・`role="status"` の文言。どこで止まったかを読む）、`alsoOverLimit`（判定が他の不具合の時に6秒も超えていたら `true`）、`verdict`（道具の判定）
  - `requests`: 測っている間（操作から、文言の表示または待つ上限まで）に出た `/api/v1/` の要求それぞれの `method`・`path`・`startMs`・`endMs`（最初の要求の開始からのミリ秒。`elapsedMs` と同じ時計。終わっていなければ `null`）・`status`（応答があれば）・`failure`（失敗の理由。例 `net::ERR_ABORTED`）。再読み込みは開発時の `StrictMode` で `GET /me` が2件出る
1. `docker compose stop db` を実行し、直後に `echo $?`（道具を使う時は道具が行う）
2. 画面を再読み込みする（最初の要求は `GET /me`）。道具: `--stop db --action reload`
3. `docker compose start db` を実行し、直後に `echo $?`。続けて `docker compose ps` で db が healthy になるまで待つ
4. 起動エラーの画面の「もう一度読み込む」を押す
5. 一覧で `佐藤 花子` を選んで詳細を出しておき、`docker compose stop db` → 詳細の「この人のつながりを見る」を押す（グラフの再取得。最初の要求は `GET /peers/{id}/network`）→ `docker compose start db`（healthy まで待つ）→ グラフの場所の「もう一度読み込む」。道具: `--stop db --action center`
6. `docker compose stop api` → 画面を再読み込み → `docker compose start api`（healthy まで待つ）→「もう一度読み込む」。道具: `--stop api --action reload`
7. `docker compose stop api` → 手順5と同じく「この人のつながりを見る」→ `docker compose start api`（healthy まで待つ）→「もう一度読み込む」。道具: `--stop api --action center`
- **測る回数**（S1-2-42。サイクル3で追加）: 手順2・5（db の停止）はそれぞれ **1回**。手順6・7（api の停止）はそれぞれ **3回**。測った回は全部記録する。例（api の再読み込みを3回）
  ```sh
  TMP_OUT=$(mktemp -d)
  for i in 1 2 3; do node e2e/manual/measure-error-time.mjs --stop api --action reload --shot docs/sprints/img/sprint-1-<ラウンド>-42-api-reload-$i-pc.png > "$TMP_OUT/api-reload-$i.json"; echo "exit=$?"; done
  ```
  （1行目で作った `TMP_OUT` の場所に出力を残し、報告に要る値を写した後に `rm -rf "$TMP_OUT"`。道具は合格以外の判定で終了コード1を返す）
- **6秒を超えた時・文言が出ない時の扱い**（S1-2-42・ADR 0005。サイクル3で追加）
  | その回の結果（道具の `verdict`） | 扱い |
  |---|---|
  | 文言が出て6秒以内（`合格`） | その回は合格 |
  | 文言は出たが6秒を超えた（`6秒を超えた（さらに3回測る）`） | その操作を**さらに3回**測る（db・api 共通）。3回とも6秒以内なら合格とし、超えた回の `elapsedMs` と `requests` を報告に残す。再び超えたら不具合として、超えた回すべての `requests` を添えて報告する |
  | 文言が出なかった（`shown` が false。`不具合（文言が出ない）`） | **測り直さずにその場で不具合**（読み込み中のまま止まった。打ち切りが効いていない疑い）。`requests` と `-not-shown.png` の写しを添える |
  | ログイン画面になった（`loginShown` が true） | **測り直さずにその場で不具合**（S1-1-28） |
  | 元のグラフに戻らない（`restored` が false。`不具合（元のグラフに戻らない）`） | **測り直さずにその場で不具合**。戻した後に図が15秒で出ない場合（エラーの表示のまま・ログイン画面・読み込み中のまま。`restoredGraphShown` が false）も含む（サイクル3 テスト設計レビューの要修正）。`restoredGraphShown`・`restoredScreen`・`restoredCenter`・`restoredGraphCenter`・`restoredCenterOk`・`restoredMessages` と `-restored.png` の写しを報告に書く。`alsoOverLimit` が true なら6秒超えも併せて書く |
  | 道具の途中で失敗（`error` がある） | 道具そのもの（ブラウザの起動・ログインまでの操作・`docker compose` の実行・healthy 待ち）の失敗だけがここに入る（戻した後に図が出ないのは上の行）。道具または環境の問題。`error` を読み、原因を直してからその回を測り直す（合否の回には数えない）。直せない時は報告して止まる |
- 6秒を超えた回の切り分け方（報告に書く。ADR 0005）: 画面にエラーを出すきっかけになりうる要求（再読み込みは `GET /me` の全部、グラフの再取得は `GET /peers/{id}/network`）の `endMs` で読む。どれも6秒より十分前に終わっている（5秒の打ち切りで `failure` が `net::ERR_ABORTED` の約 5000、api の停止で中継が 502 を返した約 4000 などを含む）のに `elapsedMs` が6秒を超えたなら、遅いのは要求の後の描画の側。`endMs` そのものが 5000 を大きく超えていれば打ち切りの側（遅れて効いた）。`endMs` が `null` の要求があれば、打ち切りが効いていない
- 期待結果
  - 手順1・3の終了コード0
  - 手順2・5: 最初の要求の開始から **6秒以内**に「データベースに接続できません」（手順2は起動エラーの画面「画面を表示できませんでした」、手順5はグラフの場所）。読み込み中のまま止まらない。**ログイン画面にはならない**（S1-1-28）
  - 手順6・7: 最初の要求の開始から **6秒以内**に「APIに接続できません」。ログイン画面にはならない
  - 手順4・5・6・7の戻した後: ログインしたまま元のグラフに戻る（手順5・7は 佐藤 花子 中心のグラフ）
  - 上の「扱い」の表で、すべての操作が合格
  - 参考（サイクル3 テスト設計で道具を試した値）: db 停止の再読み込み 4369ms（`GET /me` 2件が 503 で 2009・4014ms に終わる）、api 停止の再読み込み 5393ms・中心の切り替え 5476ms（要求は 5007〜5019ms に `net::ERR_ABORTED` で終わり、表示まで約 0.4〜0.5 秒）
- 記録: 手順2・5・6・7の**全部の回**の `elapsedMs`・最初の要求・`verdict` を表で報告に書く。各回の `requests`（要求ごとの `startMs`・`endMs`・`status`・`failure`）も報告に書く（6秒を超えた回は必ず）
- 手順の最後に `docker compose logs --tail=100 api` を見る。接続 URL（`postgres://`）を含む行が無いこと（`docker compose logs --tail=100 api | grep -c 'postgres://'` が 0）
- スクリーンショット: 道具の `--shot <パス>` は `<パス>` の `.png` の前に `-error`（文言が出た時）・`-not-shown`（出なかった時）・`-restored`（戻した後）を付けて保存する。例 `sprint-1-<ラウンド>-42-db-reload-pc.png` → `…-db-reload-pc-error.png`・`…-db-reload-pc-restored.png`。スマホ幅は道具が PC 幅（1280×800）固定のため、db の停止の再読み込みを手で1回行い `sprint-1-<ラウンド>-42-db-stopped-sp.png`・`-db-restored-sp.png` を写す（時間は測らない）

### C1-221（S1-1-22 の実ブラウザの部分）ログアウトの送信中・失敗後のフォーカス
前提: 起動済み・シード済み・`山田 太郎` でログイン。実ブラウザ（Playwright のブラウザ、または人の Chrome）。自動テストは jsdom で `disabled` が付かないことまでしか確かめられない（`app-shell.md` §5「確かめ方」）
1. キーボードの Tab でヘッダーの「ログアウト」にフォーカスを移す
2. `docker compose stop api` を実行する
3. Enter でログアウトを押し、送信中（「ログアウト中…」）にフォーカスがどこにあるかを見る（Playwright では `document.activeElement` の文字、または画面のフォーカス枠）。送信中にもう一度 Enter を押す
4. 失敗の帯（`role="alert"`。「APIに接続できません」と「ログアウトはまだ終わっていません。…」）が出た後、フォーカスがどこにあるかを見る
5. `docker compose start api`（healthy まで待つ）→ そのまま Enter を押す
- 期待結果: 手順3で、送信中もフォーカスはログアウトのボタンに残り（文書の先頭に戻らない）、ボタンは「ログアウト中…」で使用不可と読まれる（`aria-disabled="true"`。`disabled` 属性は無い）。送信中のもう一度の Enter で要求が増えない（開発者ツールの通信の一覧で `DELETE /api/v1/session` が1件）。手順4で、フォーカスはボタンに残り、文言が「ログアウト」に戻る。手順5で、Tab で探し直さずにログアウトでき、ログイン画面に戻って「ログアウトしました。」
- スクリーンショット: `sprint-1-<ラウンド>-221-logout-sending-pc.png`（手順3。フォーカス枠が見えるもの）、`-logout-failed-pc.png`（手順4）

### C1-33（S1-1-33）署名鍵を作り直すと Cookie が無効になる — 人が実施
前提: 画面でログイン中
1. 人が `.env` のセッション用の鍵の行を新しい値に作り直す（`openssl rand -hex 24` の出力。値を画面共有・記録しない）。作り直す前に元のファイルを別名に退避しておく（例 `cp .env .env.bak-c133`。`.gitignore` で無視される名前）
2. `docker compose up -d --wait api` で api を作り直す
3. 画面で次の操作（例 人を選ぶ）をする
- 期待結果: 手順3でログイン画面に戻り「ログインが解除されました。もう一度、一覧から選んでログインしてください。」が出る
- 後片付け: 鍵を戻すかどうかは人が判断する。戻す場合は退避したファイルを元の名前に戻して手順2を行う。退避したファイルは確認後に消す

## 4. 開発者向けの確認（リポジトリ）

### C1-203（T1-2-03）`/api/v1` とエラーコードを直接書いていない
前提: 開発の後（未コミットのファイルも対象にするため `--untracked` を付ける）
1. ``git grep -nE --untracked "[\"'\`]/api/v1" -- packages/api/src packages/web/src ':!*.test.ts' ':!*.test.tsx' ':!**/test/**'``（単引用符・二重引用符・テンプレート文字列のどれで始まる直書きも見つける。例 `` `/api/v1/peers/${id}` ``）
2. ``git grep -nE --untracked "['\"\`](VALIDATION_ERROR|UNAUTHENTICATED|NOT_FOUND|PEER_NOT_FOUND|REQUEST_REJECTED|INTERNAL_ERROR|DB_UNAVAILABLE)['\"\`]" -- packages/api/src packages/web/src ':!*.test.ts' ':!*.test.tsx' ':!**/test/**'``（文字の組に逆引用符も含める）
3. `git grep -n --untracked "@scb/shared" -- packages/api/src packages/web/src`
- 期待結果: 手順1・2の出力が空（`API_UNREACHABLE` は対象外。shared にも enum にも入れない）。手順3で、ベースパスとエラーコードを使うファイルが `@scb/shared` から読んでいる
- 注: 型の注釈（例 `code: ErrorCode`）の比較などで文字列を書かずに済まない箇所が見つかった場合は、報告に箇所を書いて architect の判断を仰ぐ

### C1-204（T1-2-04）型の生成と型検査
前提: 起動済み
1. `docker compose exec -T api npm run gen:types` の後に `echo $?`
2. `docker compose exec -T api npm run typecheck` の後に `echo $?`
3. `docker compose exec -T web npm run typecheck` の後に `echo $?`
4. `docker compose exec -T api npm run typecheck -w @scb/shared` の後に `echo $?`
5. api のエラー応答を作る箇所（業務上のエラーの例外を作る行など）の code を一時的に `'NO_SUCH_CODE'` に書き換え、手順2を実行する
6. 書き換えを戻し、手順2をもう一度実行する。`git status --short packages/` で差分が残っていないことを確かめる
- 期待結果: 手順1〜4の終了コード0。手順5で型エラー（終了コード0以外、`NO_SUCH_CODE` の行が示される）。手順6で終了コード0、手順5の書き換えの差分が無い

### C1-303（T1-3-03）cause をたどる処理が1か所だけ
1. `git grep -n --untracked '\.cause' -- packages/api/src ':!*.test.ts' ':!**/test/**'`
- 期待結果: `.cause` を読むループが共通の1か所（例外の連鎖をたどる関数のファイル）だけにある。`errorCode`（log.ts）と `isConnectionError`（db/migrate.ts）はその関数を使っている

### C1-402（T1-4-02）schema.ts とマイグレーションのずれを検知する
前提: 起動済み。`git status --short db/migrations packages/api/src/db/schema.ts` の出力が空であること
1. `packages/api/src/db/schema.ts` の `peers` に列を一時的に1つ足す（例 `bio` の行の下に `memo: text('memo'),`）。`db:generate` は実行しない
2. `docker compose exec -T api npm test` の後に `echo $?`
3. 手順1で足した列を消して元に戻す
4. `docker compose exec -T api npm test` の後に `echo $?`
5. `git status --short db/migrations packages/api/src/db/schema.ts`
- 期待結果: 手順2の終了コードが0以外で、ずれ検知のテスト（`T1-4: schema.ts とコミット済みのマイグレーションが一致し…（T1-4-01）`）が失敗し、メッセージに「db:generate を実行し」の日本語がある。**このとき、シードを投入する次の8件も連鎖して失敗してよい**（テスト用 DB に手順1で足した列が無いのに、列を足した schema で投入するため。失敗の理由はどれも `Failed query: insert into "peers" (… "memo" …)`）。サイクル3の実測で失敗は計9件、失敗したファイルは5つ:
  - `src/db/migrations-drift.test.ts` 1件: ずれ検知（T1-4-01）
  - `src/db/seed.test.ts` 5件: S0-4 の全件（S0-4-15 が2件、S0-4-16 が3件）
  - `src/routes/network.test.ts` 1件: S1-2-13（シードで 山田 太郎 の network）
  - `src/routes/peer-detail.test.ts` 1件: S1-3-10（シードで 山田 太郎 から 佐藤 花子）
  - `src/routes/session.test.ts` 1件: S1-1-13（seed → ログイン → もう一度 seed）
  - 上の9件以外のテストが失敗したとき、またはずれ検知以外の8件の失敗の理由が `memo` 列への insert でないときは、別の壊れとして報告する（列名を例と変えた場合は、その列名に読み替える）。逆に上の8件の一部が失敗しなくても、ずれ検知が失敗していれば合格とする（連鎖は「失敗してよい」もので、必須ではない）。シードを使うテストを後のスプリントで足した場合は、この一覧も足す
- 手順4の終了コード0で、手順2で失敗したテストを含めて全件成功に戻る（件数は手順2の前と同じ）。手順5の出力が空（`db/migrations/` に生成物が残っていない）

## 5. 受入条件との対応
| 手順 | 受入条件 | 種別 | ラウンド |
|---|---|---|---|
| C1-17 | S1-1-17 | 手動 | R1 |
| C1-30 | S1-1-30 | 手動 | R1 |
| C1-31 | S1-1-31 | 手動 | R1 |
| C1-32 | S1-1-32 | 手動 | R1 |
| C1-33 | S1-1-33 | 人 | 機能レビュー会（デモの後、Sprint 1 の完了前） |
| C1-40 | S1-2-40 | 手動 | R1 |
| C1-41 | S1-2-41 | 手動 | R1 |
| C1-42 | S1-2-42 | 手動 | R2 |
| C1-221 | S1-1-22 の実ブラウザの部分（自動の受入条件の補足。C2 デザインレビュー） | 手動の補足 | R2 |
| C1-330 | S1-3-30 | 手動 | R1 |
| C1-420 | S1-4-20 | 手動 | R1 |
| C1-203 | T1-2-03 | 手動 | R1 |
| C1-204 | T1-2-04 | 手動 | R1 |
| C1-303 | T1-3-03 | 手動 | R1 |
| C1-402 | T1-4-02 | 手動 | R2 |
| C1-505 | T1-5-05 | 手動 | R1 |
| C1-506 | T1-5-06 | 手動 | R1 |

- R3（ゼロからの再現）は「7. R3 ゼロからの再現」、デモの通しは「6. デモの通し」の手順で行う

## 6. デモの通し（機能レビュー会と同じ順で、時間を測る）
サイクル3で追加（総合レビュー C2 の提案。`docs/sprints/sprint-1.md`「機能レビュー会のデモ項目と受入条件の対応」の D-1〜D-6）。目的は、機能レビュー会の本番と同じ順・同じ画面で1回通し、つまずく所と所要時間を先に知ること。合否の判断は各デモに対応する手順（C1-30・C1-40・C1-330・C1-420・C1-42）で済ませておき、ここでは「通せたか」と時間を記録する

前提: 起動済み・シード済み。ブラウザの Cookie を消し、ログイン画面から始める。画面は機能レビュー会で使う PC と同じ表示領域（分からなければ 1280×800）。デモ用 PC の表示領域の高さを先に記録する（約 760px 以上なら D-4 で2次にいる自分の名前が出る。下回る時は「自分は濃い枠のオレンジの円」と説明する。`sprint-1.md` のデモの表の下の注）。端末を2つ用意できる時はスマホ幅（375×812）でも同じ順で1回通す（時間は PC だけ測ればよい）

時間の測り方: 各デモの開始（最初の操作）と終わり（見せる物が画面に出て、説明の一言を言い終えた所。AI が通す時は説明を読み上げず、見せる物が出た所）で時刻を控え、デモごとの所要時間と合計を記録する。道具で通す時は Playwright の操作の前後で `Date.now()` を控える。説明の一言は `docs/sprints/reports/sprint-1-C3-ui-fix.md` §5 の表（デモの説明の一言）を使う

| 順 | デモ | 操作（本番と同じ順） | 見せる物（通せたかの目安） | 対応する確認 |
|---|---|---|---|---|
| 1 | D-1 | ログイン画面で「山田」と入れて絞り込む → `山田 太郎` を選ぶ | 件数の行が入力の後に少し遅れて変わる。ヘッダーに「ログイン中 山田 太郎」、見出し「中心: 山田 太郎（あなた）」 | C1-30 |
| 2 | D-2 | そのままグラフを見せる（一覧は閉じたまま） | 楕円の輪、中心がオレンジ＋濃い枠、線の太さ・円の大きさの差、指標のまとめ「あなたから見た人数 1次7人 2次21人 3次19人 合計47人」 | C1-40 |
| 3 | D-3 | 図の `佐藤 花子`（2次）を押す（見つけにくい時は「図の人を一覧で選ぶ」から選び、選んだら一覧を閉じる） | 詳細に所属・タグ（思い／技術／活動）・「似ている度 33%」・「あなたから2次」・共通の知人 | C1-330 |
| 4 | D-4 | 詳細の「この人のつながりを見る」→ 図を見せる → 「自分を中心に戻す」 | 見出し「中心: 佐藤 花子さん」、自分は2次の輪のオレンジの円。戻すと「中心: 山田 太郎（あなた）」 | C1-420 |
| 5 | D-5 | ヘッダーの「ログアウト」→ ログイン画面で `佐藤 花子` を選ぶ | 「ログアウトしました。」→ 見出し「中心: 佐藤 花子（あなた）」 | C1-420 |
| 6 | D-6 | `docker compose stop db` → 画面を再読み込み → `docker compose start db`（healthy まで待つ）→「もう一度読み込む」 | 「画面を表示できませんでした」と「データベースに接続できません」（約2〜5秒）。ログイン画面にはならない。戻すと 佐藤 花子 中心のグラフ。**api ではなく db を止める** | C1-42 の手順2〜4 |

- つまずきやすい所（前もって確かめる）: D-1 の絞り込みは入力の後 500ms で件数が変わる（すぐに選んでよい）。D-3 で一覧を開いたまま D-4 に進むと図が小さくなり名前が減るので、一覧は閉じる。D-6 は db が healthy になる前に「もう一度読み込む」を押すと、もう一度エラーになる（`docker compose ps` で healthy を見てから押す）
- 期待結果: D-1〜D-6 を止まらずに通せる（操作のやり直しが無い）。コンソールのエラー・失敗した要求は、ログイン前の `GET /me` の 401（2件）と D-6 で意図して起こした 503 だけ。デモごとの時間と合計を記録する（機能レビュー会の持ち時間に収まるかをオーケストレーターが判断する材料。合否の基準にはしない）
- 記録: 表（デモ・開始・終わり・所要時間・通せたか・つまずいた所）を報告に書く。スクリーンショット: `sprint-1-<ラウンド>-demo-D<1〜6>-<pc|sp>.png`（各デモの見せる物が出た所）
- 後片付け: D-5 で 佐藤 花子 でログインしたままなので、次の確認の前にログアウトする

## 7. R3 ゼロからの再現
サイクル3で追加。目的は、ボリューム（DB・依存）を消した状態から、README の起動手順だけで同じ結果になることを確かめること。**`docker compose down -v` はユーザーの許可が要る**（2026-10-26 に C3 の動作確認・ゼロからの再現に限って許可済み。`sprint-1.md` の改善候補）。テスト設計・開発の工程では使わない

1. 作業前の状態を控える: `git status --short` が空（または意図した変更だけ）であることと、`docker compose ps` の出力
2. `docker compose down -v` の後に `echo $?`（DB のボリュームと依存のボリュームが消える。環境変数ファイルは残る）
3. `docker volume ls --format '{{.Name}}' | grep -c scbplatform_v2` が `0`（このプロジェクトのボリュームが残っていない）
4. `sh scripts/init-env.sh` の後に `echo $?`（環境変数ファイルは残っているので「環境変数ファイルは既にあるため、何もしません」と出て終了コード0。ファイルの中身は開かない。共通のルール4）
5. `docker compose up -d --build --wait` の後に `echo $?`（依存の入れ直しを含むので数分かかる）
6. `docker compose ps` で db・api が healthy、web が Up
7. シードの前の状態: `curl -s http://127.0.0.1:3000/api/v1/health` が `{"status":"ok","db":"ok"}`、人数が 0（空の DB）。人数は `docker compose exec -T api node -e "fetch('http://127.0.0.1:3000/api/v1/peers').then(r=>r.json()).then(b=>console.log(b.peers.length))"`（手順8の後は `50`）
8. `docker compose exec -T api npm run db:seed` の後に `echo $?`
9. 共通のルール9で id を調べ直す（名前から決まるので前と同じになる）
10. 計測の道具を入れ直す（共通のルール10の「ゼロからの環境での入れ方」。新しい作業用ディレクトリで行う）
11. テストを全件実行する: `docker compose exec -T api npm test`・`docker compose exec -T web npm test`・`docker compose exec -T api npm test -w @scb/shared`、型検査と Lint（`CLAUDE.md` の開発コマンド）
12. R1 の全項目（C1-17・C1-32・C1-41・C1-30・C1-31・C1-40・C1-330・C1-420・C1-505・C1-506・C1-203・C1-204・C1-303）、C1-42（測る回数は上のとおり）、C1-221、C1-402 を通す
13. 「6. デモの通し」を行う
14. 最後に `docker compose logs --tail=100 api web` を見る（共通のルール6）
- 期待結果: 手順2・4・5・8 の終了コード0。手順3が `0`。手順6で3つとも起動。手順7で health が ok、人数 0（手順8の後に同じコマンドで 50）。手順9の id が前と同じ。手順11がすべて成功し、件数が直前の検証（モードB）と同じ。手順12・13が各手順の期待結果どおり（C1-42 は R1・R2 と同じ扱いの表で判定）。ログに意図しないエラーが無い（`postgres://` 0件）
- 記録: 手順2〜8 の所要時間（特に手順5）と、R1・R2 で測った値との違い（C1-41 の中央値、C1-42 の `elapsedMs`）を報告に書く。`down -v` の直後は Vite の準備で最初の画面が遅いことがあるが、C1-42 は最初の要求の開始から測るので影響しない（ADR 0005）
