# Sprint 5 サイクル1 T5-1 原因の調査（合成の tap で詳細が「APIに接続できません」になる）

- ブランチ sprint/5（HEAD 535b7e8）。**コードは変えていない**（調査と直し方の案まで）
- 環境: `docker compose up -d --build --wait`（db・api healthy、web 起動）。シードはし直していない（既存のデータのまま）。`down -v` はしていない
- 道具: 手元の Playwright のライブラリ（npx のキャッシュ）と導入済みの Chromium（chromium-1248）で、この回だけのスクリプトを作業用の一時フォルダ（リポジトリの外）に書いた。Cookie の値は表示・保存していない
- 対象: 動作確認 Sprint 4 C1 の N1（`sprint-4-C1-check.md`）、`sprint-4.md` 改善候補 4

## 1. 結論（要約）
- **原因は合成の tap そのものではなく、Playwright の `evaluate` で「emit の戻り値（Cytoscape.js の集まり）」を返していたこと**。Playwright がその戻り値（図全体につながる大きな物）を送り返すために直列化し、ページの主スレッドが **5〜8 秒止まる**。その間に詳細の要求の時計（`FETCH_TIMEOUT_MS` = 5000ms）が切れ、止まりが解けた直後に中断（abort）が走って本文の読み込みが `AbortError` になり、エラーの分類で「APIに接続できません」になる
- 応答そのものは 200 で届いている（N1 の「`GET /peer-groups/{id}` は 200」と一致）
- グループだけの問題ではない。**ピアの点でも同じ形で再現**した（N1 でグループだけに見えたのは、止まる長さが 5 秒前後で揺れるため、と考えられる。下の 3.3）
- 戻り値を返さない形（`{ ...emit('tap'); }`）で合成の tap をすると、**正しく詳細が出る**。本物のマウスのクリック・タッチのタップでも正しく出る
- アプリの不具合ではない（利用者の操作で主スレッドが 5 秒止まることは無い）。**アプリの直しは要らない**。E2E の書き方の注意で足りる（4・5）

## 2. 再現の手順
1. `docker compose up -d --build --wait`
2. Playwright で http://localhost:5173 を開き（PC 1280×800）、ログイン画面で「山田 太郎」を選ぶ。図が出てから 2.5 秒待つ
3. 次のどちらかで、グループの点（`[?isGroup]` の先頭。まちの実証実験ラボ）を選ぶ
   - (A) 再現する形（式の値として emit の戻り値を返す）:
     `page.evaluate((gid) => document.querySelector('.graph-canvas')._cyreg.cy.$id(gid).emit('tap'), id)`
   - (B) 再現しない形（ブロックで包み、何も返さない）:
     `page.evaluate((gid) => { document.querySelector('.graph-canvas')._cyreg.cy.$id(gid).emit('tap'); }, id)`
4. 6 秒待って詳細のペイン（`aside.detail-pane`）の文を読む
- 結果: (A) は 3 回とも「APIに接続できません／しばらくしてから、「もう一度読み込む」を押してください」。(B) は 2 回とも正しい詳細（「ピアグループ「まちの実証実験ラボ」の詳細を表示しました」…）
- MCP のブラウザの `browser_evaluate` に `() => cy.$id(...).emit('tap')` のような矢印関数の式を渡すと、(A) と同じく戻り値を返す形になる。Sprint 4 C1 の動作確認はこの形だったと考えられる（当時のスクリプトは消されているので、形は推定。ただし再現した症状は N1 と同じ）

## 3. 原因（証拠）

### 3.1 詳細の取り出しの経路
- 図の点の押下: `packages/web/src/screens/GraphCanvas.tsx` の `cy.on('tap', 'node', ...)` が `evt.target` の `id()`・`data('isGroup')`・`data('name')` だけを使い `onSelect` を呼ぶ（`position`・`originalEvent` は使わない）
- → `MainScreen.tsx` の `select` → `useSelectionDetail.ts` の `loadSelection` → `requestDetail` → `fetchPeerGroup`（ピアは `fetchPeerDetail`）→ `api/client.ts` の `apiGet` → `request`
- `request` は `setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)`（5000ms）で中断の時計を置き、**本文の読み込み（`read(res)` = `res.json()`）が終わるまで** `clearTimeout` しない
- 「APIに接続できません」になる条件（`connection-status.ts` の `statusFromError`）: (1) fetch が投げた（通信の失敗・中断。status 0）、(2) 非2xx で本文が `{ code, message }` でない、(3) **`ApiClientError` 以外の例外**（本文の読み込み中の `AbortError` はここ。`readJson` は `request` の try の中だが、内側の catch は fetch の呼び出しだけを包むので、`AbortError` はそのまま上がり、`toErrorLoad` で (3) に当たる）

### 3.2 計測（ページに fetch の包みと長い処理（long task）の観測を入れた。この回だけ）
(A) 戻り値を返す形（グループ）:
```
3163 fetch start /peer-groups/46cd…
3163 longtask 5077ms        ← evaluate の戻り値の直列化で主スレッドが止まる
8242 fetch resolved 200     ← 応答は 200 で届いている
8252 signal aborted         ← 止まりが解けた直後、期限の切れた 5 秒の時計が走る
8252 json failed AbortError ← 本文の読み込みが中断され、「APIに接続できません」へ
```
(B) 戻り値を返さない形（グループ）:
```
3480 fetch start /peer-groups/46cd…
3503 fetch resolved 200
3506 json ok                ← 長い処理なし。正しく出る
```
(A) をピアの点（1次の先頭）でした時:
```
3494 fetch start /peers/9418…
3493 longtask 7608ms
11105 fetch resolved 200
11129 signal aborted
11129 json failed AbortError   → 詳細は「APIに接続できません」
```
- Playwright 側の記録でも、`evaluate` の終わりが押下の 5〜8 秒後で、要求は失敗扱いにならず `RES 200`・`FINISHED`（N1 の「200 なのに失敗の表示」と一致）。ページの例外（pageerror）は 0 件

### 3.3 グループだけに見えた理由（推定）
- 止まる長さは回によって 5077ms・約 5000ms・7608ms・約 8000ms と揺れた。5 秒を少しでも下回れば中断が走らず正しく出るので、N1 ではピアを選んだ時にたまたま 5 秒未満だった、と考えられる（確かめた範囲では、ピアでも 5 秒を超えれば同じく失敗する）

### 3.4 合成の tap と本物の押下のイベントの違い（`cy.on('tap', 'node')` で受けた中身）
| 項目 | 合成（`emit('tap')`） | 本物のクリック（PC） | 本物のタップ（スマホ 375×812・タッチ） |
|---|---|---|---|
| type | tap | tap | tap |
| target | 選んだ点 | 同じ点 | 同じ点 |
| position・renderedPosition | 無い | ある | ある |
| originalEvent | 無い | MouseEvent mouseup（isTrusted=true） | TouchEvent touchend（isTrusted=true） |
- アプリの押下の処理は `target` しか使わないので、**この違いは今回の症状と関係ない**。違いが効くのは「どの点に当たるか（当たり判定）」を通るかどうかだけ（合成は当たり判定を通らない）

### 3.5 退けた仮説
- 「2回選ばれて古い要求の扱いがずれる」（総合レビュー C1 P12 の懸念）: 要求は1回だけ（計測で fetch start は1行）。要求番号の扱いは関係ない
- 「グループの点の id が API の id と違う」: 要求の URL は正しく、200 が返っている
- 「合成のイベントに position・originalEvent が無いことで処理が落ちる」: (B) の合成の tap で正しく出る。ページの例外も 0 件

## 4. 直し方の案
- **案1（推奨）: アプリは直さない。E2E・動作確認の書き方を決める**（5 の推奨）。利用者の操作で主スレッドが 5 秒止まることは無く、実害が無い
- 案2（任意の強化。今は勧めない）: `api/client.ts` の中断の時計を、応答の見出しが届いた時点で止める（本文の読み込みは別の上限にする）か、時計が切れた時に「始めてからの実時間」ではなく「主スレッドが止まっていた分」を差し引くような扱い。どちらも、主スレッドが止まる特殊な場合だけのための変更で、`FETCH_TIMEOUT_MS` の意味（無応答で「確認中…」のまま止めない。ADR 0005・UI 仕様 §2）を変える。設計（architect）の判断が要るので、やるなら ADR を伴う別の作業にする
- 案3（任意）: 本文の読み込み中の `AbortError` を `request` の中で `unreachable(0)` にそろえる。文言は今と同じ「APIに接続できません」なので見た目は変わらない（分類のコードが `API_UNREACHABLE` になるだけ）。今回の症状は消えない

## 5. E2E（Sprint 5）での点の選び方の推奨
1. **図の点を選ぶこと自体を確かめる場面は、本物の押下（座標でのクリック・タップ）にする**。合成の tap は当たり判定を通らず、名前・グループの四角・候補の輪の重なりで別の点に当たる不具合を見逃すため
   - 座標は、押す直前に `page.evaluate` で `_cyreg.cy.$id(id).renderedPosition()` を **数値だけの物（`{ x, y }`）にして** 返し、`.graph-canvas` の `boundingBox()` に足す。PC は `page.mouse.click`、スマホ（`hasTouch`）は `page.touchscreen.tap`
   - 図が描き終わって動かない状態で読む（拡大・移動・作り直しの後は読み直す）。押した後は詳細の見出し（選んだ名前）を確かめ、別の点に当たっていないことを確かめる
2. **図の操作が主題でない場面（申請・承認・賛否など）は、一覧から選ぶ**（図の一覧・探した結果・お知らせの「見る」・詳細のメンバー）。座標の揺れに左右されず速い。どれも同じ `select` を通る
3. **合成の tap（`emit('tap')`）は使わない方がよい**。使う場合は必ず「何も返さない形」にする（ブロック `{ ...; }` で包む、または末尾で `undefined`／数値・文字列だけを返す）
4. **全般の決まり: `page.evaluate`（MCP の `browser_evaluate` も）では、Cytoscape.js の物（`cy`・集まり・点）や DOM・React の物を戻り値にしない**。数や id・座標などの単純な値だけを返す。大きな物を返すと主スレッドが数秒止まり、要求の時計（5 秒）が切れて、アプリの失敗に見える偽の不具合が出る。確認手順書（`sprint-4-checklist.md` 2.0 の 6）の式は数を返す形なので問題ない

## 6. 変更したファイル
- `docs/sprints/reports/sprint-5-C1-dev-t51.md`（この報告）だけ。アプリ・テスト・設定は変えていない。調べ用のスクリプトはリポジトリの外の一時フォルダに置いた

## 7. 実行したテスト・Lint
- コードを変えていないので実行していない（調査のみ）

## 8. 仕様・テストへの疑義、残課題
- 疑義なし。web のテスト（jsdom）が `cy.$id(id).emit('tap')` で選ぶのは、描画なしの Cytoscape.js で当たり判定が無いためで、今回の原因とは関係ない（戻り値を直列化しない）。そのままでよい
- 残課題: 確認手順書・E2E の決まりに 5 の 3・4 を書き足すこと（tester／オーケストレーター）。案2 を採るかは architect の判断（今は勧めない）
