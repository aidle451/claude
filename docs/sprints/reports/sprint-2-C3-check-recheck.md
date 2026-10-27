# Sprint 2 サイクル3 動作確認 要修正1 の直しの再確認（tester モードC）

- 日付: 2026-10-27（16:23〜16:52）
- 担当: tester
- 入力: 前回の報告 `sprint-2-C3-check.md`（§5.7・§6・§8・§10）、直しの報告 `sprint-2-C3-check-fix-dev.md`、`git show 0d8854b`（`packages/web/vite.config.ts`）
- 対象: ブランチ `sprint/2`、`02289e2`（直しは `0d8854b`）
- 実装コードは変えていない。ホットリロードの確かめで `packages/web/src/components/AppHeader.tsx` を一時的に書き換え、`git checkout --` で戻して差分なしを確かめた。`.env` は読んでいない。`docker compose down -v` は使っていない。社内フックに止められたことは無かった
- 確認用のスクリプトは、この回にスクラッチの新しいディレクトリ（`rr/`）に書いたものだけを使った（`h.mjs`・`ka.sh`・`race.mjs`・`ka-ui.mjs`・`r2b.mjs`・`logout.mjs`・`tab.mjs`・`tab-delay.mjs`・`demo.mjs`・`hmr.mjs`・`show.cjs`）。Playwright はスクラッチに入れ済みのもの（1.64.1）を読み込んだ。リポジトリの道具は `e2e/manual/measure-error-time.mjs` を使った
- 終了時の状態: db・api healthy、web 起動、db は一時停止でない（`State.Paused` false、`unpause` は「is not paused」）。シードを入れ直し済み（ピアグループ 4・お知らせ 198）。`git status` の差分は `docs/sprints/img/sprint-2-C3-recheck-*.png`（42枚）とこの報告だけ

## 1. 結論
- **要修正1（中継の遅さ）は解消**。5173 経由の health は 4〜24ms（api 直 3〜14ms）。`up -d --build --wait` で起動し直した後も同じ
- C1-42: **13回すべて合格**。前回不合格の db 停止・再読み込みは4回とも「データベースに接続できません」（4327〜4466ms）
- keepAlive の副作用: **なし**。api を戻した直後の要求は、api 直が応答し始めたのと同じ回から 200。古い接続による 502・ECONNRESET・socket hang up は0件。戻した直後の画面の再読み込み・中心の切り替え・作るは4回ともエラーなし
- C2-R2b・C1-221（PC）: 合格。C2-R2b は前回 PC の「APIに接続できません」5.6秒 →「データベースに接続できません」4.5秒
- 軽微1（作った直後の Tab）: **機械の速さで押すとまだ起きる**（3回中3回）。`GET /peers` は 16〜41ms（前回 1295ms）。押すまで 100ms 以上あけると3回とも絞り込みの入力欄へ移る。実際上は起きにくくなった（軽微のまま）
- デモの通し（PC）: 止まらずに通せた。所要は C2 より短い（§6）
- ホットリロード: 349ms で画面に反映（ページの読み直しなし）。戻した後 1163ms で元の表示、差分なし
- 新しい不具合: **軽微 1**（api を止めている間の中継の 502 が約8秒かかる。画面は5秒で打ち切るので見え方は変わらない）。参考 2
- 件数: **重大 0／要修正 0／軽微 2**（軽微1 の残り・新しい軽微2）

## 2. 中継の速さ（確かめること1）
`for i in $(seq 1 10); do curl -s -o /dev/null -w '%{http_code}:%{time_total} ' <URL>; done`

| 時点 | 5173 経由（秒） | api 直（秒） |
|---|---|---|
| 開始時（web は直しの後に起動済み） | 0.0041〜0.0243（10回すべて 200。1回目だけ 0.024） | 0.0033〜0.0128 |
| 開始時・6秒ずつあけて3回 | 0.0050〜0.0059 | — |
| `docker compose up -d --build --wait`（終了コード0、21秒。api・web を作り直し）の直後 | 0.0046〜0.0139 | 0.0041〜0.0142 |
| 同じ直後の2回目の10回 | 0.0038〜0.0222 | — |
| 前回（直す前） | 0.56〜0.80 | 0.004 |

- db を止めた時の 503 は、C1-42 の要求の記録で 2003〜2023ms（前回 2427〜2749ms、api 直は約 2006ms）

## 3. C1-42（確かめること2。`measure-error-time.mjs`、PC 1280×800）
| 操作 | 回 | verdict | elapsedMs | 要求（開始〜終わり・結果） | restored |
|---|---|---|---|---|---|
| db 停止・再読み込み | 1 | 合格 | 4452 | /me 0〜2012 503、/me 1〜4030 503 | true |
| 〃 | 2 | 合格 | 4466 | /me 0〜2003 503、/me 0〜4012 503 | true |
| 〃 | 3 | 合格 | 4365 | /me 0〜2023 503、/me 1〜4033 503 | true |
| 〃 | 4 | 合格 | 4327 | /me 0〜2009 503、/me 1〜4017 503 | true |
| db 停止・中心の切り替え | 1・2・3 | 合格 | 2454・2412・2377 | network 0〜2021／2016／2006 503 | true |
| api 停止・再読み込み | 1・2・3 | 合格 | 5328・5321・5070 | /me ×2 が 5006〜5014 で ERR_ABORTED | true |
| api 停止・中心の切り替え | 1・2・3 | 合格 | 5453・5465・5366 | network 0〜4992〜5001 ERR_ABORTED | true |

- db の再読み込みは、StrictMode の2回目の `/me` も 503 が約4秒で届き、画面の打ち切り（5秒）より前に「データベースに接続できません」が出る（C2 と同じ形に戻った）。写し `sprint-2-C3-recheck-42-db-reload-1-pc-error.png`
- どの回もログイン画面にならず、戻した後に元の中心に戻った。写しは `sprint-2-C3-recheck-42-<db|api>-<reload|center>-<回>-pc-{error,restored}.png`

## 4. keepAlive の副作用（確かめること3）

### 4.1 API（`ka.sh`。中継の接続を温めてから api を戻し、0.3秒ごとに 5173 経由と api 直を並べて送る）
| 回 | 戻し方 | 戻し完了から 5173 が 200 になるまで | api 直が応答し始めた時 | 200 になる前の 5173 | 6秒あけた後 |
|---|---|---|---|---|---|
| 1 | `restart api` | +16699ms | 同じ回（+16699ms） | 502（4〜5ms。api の起動・マイグレーション中の ECONNREFUSED） | 200・200 |
| 2 | `stop`→`start` | +14971ms | 同じ回 | 502 | 200・200 |
| 3 | `restart api` | +15879ms | 同じ回 | 502 | 200・200 |
| 4 | `stop`→`start` | +16017ms | 同じ回 | 502 | 200・200 |

- api 直が応答し始めた回から 5173 も 200。古い接続のせいで「api は戻っているのに中継だけ失敗」した回は無い
- api の keep-alive の切れ目（既定5秒）の前後の間隔（4800〜5200ms）で15回送る（`race.mjs`）: 15回すべて 200（8〜340ms。1回目の 340ms は直前の api の起動の後の初めての接続）
- web のログ（この確認の間）: `connect ECONNREFUSED`（api の起動中の 502 の分）と、§8 軽微2 の `getaddrinfo ENOTFOUND api` だけ。`ECONNRESET`・`socket hang up` は0件

### 4.2 画面（`ka-ui.mjs`。山田 太郎 でログインしたまま、api を戻して healthy になった直後に操作）
| 回 | 戻し方 | healthy まで | 再読み込み→図 | 中心の切り替え（佐藤 花子） | 作る→「作りました」 | 要求 | エラー |
|---|---|---|---|---|---|---|---|
| 1 | restart | 16.2秒 | 1048ms | 129ms | 198ms | 10件すべて 200／201（20〜66ms） | なし |
| 2 | stop→start | 21.7秒 | 1226ms | 178ms | 201ms | 同上 | なし |
| 3 | restart | 21.6秒 | 1007ms | 197ms | 200ms | 同上 | なし |
| 4 | stop→start | 21.0秒 | 1210ms | 184ms | 169ms | 同上 | なし |

- コンソールのエラー・失敗した要求・400 以上の応答は0件。web・api のログにもエラーの行なし。写し `sprint-2-C3-recheck-ka-<回>-pc.png`

## 5. C2-R2b・C1-221（確かめること4。PC 1280×800）
| 確認 | 結果 | 主な値 |
|---|---|---|
| C2-R2b お知らせの失敗 | 合格 | 前提として 山田 太郎 が「お知らせ失敗の確認の会」を作り、鈴木 一郎 のバッジ「お知らせ （未読 1件）」。db 停止 →「お知らせ」→ **「データベースに接続できません」4.5秒**（`GET /notifications` 503 2014ms・4019ms）と「もう一度読み込む」。その間のバッジは「未読 1件」のまま。戻して「もう一度読み込む」→ 一覧5件、バッジが消える。写し `-R2b-error-pc.png`・`-R2b-restored-pc.png` |
| C1-221 ログアウトの失敗 | 合格 | Tab で「ログアウト」→ api 停止 → Enter: 「ログアウト中…」・`aria-disabled="true"`・`disabled` 属性なし、フォーカスはボタン。送信中のもう一度の Enter で `DELETE /session` は1件のまま（5024ms で打ち切り）。約5.3秒で「APIに接続できません」「ログアウトはまだ終わっていません。…」、フォーカスはボタン、文言は「ログアウト」。戻して Enter で「ログアウトしました」。写し `-221-logout-sending-pc.png`・`-221-logout-failed-pc.png` |

- どちらもコンソールのエラーは意図したもの（ログイン前の `/me` 401、意図した 503・打ち切り）だけ

## 6. 軽微1 と `GET /peers`（確かめること5。`tab.mjs`・`tab-delay.mjs`）
| 回 | 「仲間を誘う」にフォーカスが来てから Tab まで | その時の一覧 | Tab の後のフォーカス | `GET /peers` |
|---|---|---|---|---|
| 1 | すぐ（数 ms） | 読み込み中 | **BODY** | 200・16ms |
| 2 | すぐ | 読み込み中 | **BODY** | 200・32ms |
| 3 | すぐ | 読み込み中 | **BODY** | 200・41ms |
| 4 | 100ms | 読み込み中 | `INPUT#invite-filter` | 200・55ms |
| 5 | 200ms | 読み込み中 | `INPUT#invite-filter` | 200・31ms |
| 6 | 300ms | 読み込み中 | `INPUT#invite-filter` | 200・24ms |

- `GET /peers` は前回 1295ms → 16〜55ms。一覧が届く前に押せる時間は数十 ms に縮み、人の操作では起きにくい。ただし仕組み（読み込み中は `<summary>` の後にフォーカスできる要素が無い）は変わっていないので、軽微のまま残す（直すかは ui-designer・developer の判断）。写し `-tab-after-create-pc.png`

## 7. デモの通し（確かめること6。PC、シード直後・ログイン画面から。`demo.mjs`）
| 順 | デモ | 今回 | 前回 C3 | C2 | 見せた物 |
|---|---|---|---|---|---|
| 1 | D-1 | **1.2秒** | 16.6秒 | 4.5秒 | バッジ「お知らせ （未読 1件）」、補足「つながるもとになる、思い・技術・活動です」 |
| 2 | D-2 | **0.4秒** | 2.7秒 | — | 「ピアグループ「防災デモの会」を作りました。続けて、仲間を誘えます。」、フォーカスは「仲間を誘う」 |
| 3 | D-4 前半 | **0.1秒** | 2.9秒 | — | 「佐藤 花子さんを誘いました。返事を待っています。」 |
| 4 | D-3 | **0.9秒** | 11.4秒 | 3.2秒 | 鈴木 一郎 のバッジ「未読 1件」、先頭「未読」「新しいピアグループ」「防災デモの会」。開いて 0.3秒の時点でバッジが消えている（前回の参考3 は起きない） |
| 5 | D-4 後半 | **2.3秒** | 14.6秒 | 7.7秒 | 「参加しました」、メンバー2人（山田 太郎（作った人）・佐藤 花子（あなた））、図「13人・ピアグループ 5個」 |
| 6 | D-5 | **2.3秒** | 10.5秒 | 3.4秒 | 凡例「四角: ピアグループ」「点線: メンバー」、「防災テックの会」の詳細（目的・メンバー（4人））→ 鈴木 一郎 の詳細 |

- 所要は道具の操作の時間（ログアウト → 画面の読み込み → ログインを含む。話す時間は含まない）。つまずきなし。コンソールのエラーはログイン前の `GET /me` の 401 だけ。写し `sprint-2-C3-recheck-demo-<順>-pc.png`

## 8. ホットリロード（確かめること7。`hmr.mjs`）
- 山田 太郎 の図を開いたまま、`AppHeader.tsx` の「デモモード」を「デモモード（反映確認）」に書き換えて保存 → **349ms** で画面に反映。ページの読み直しなし、図の画面のまま。写し `-hmr-changed-pc.png`
- `git checkout -- packages/web/src/components/AppHeader.tsx` → 1163ms で「デモモード」に戻る。`git status --short packages/web` は空
- web のログ: `hmr update /src/App.tsx`・`hmr update /src/components/AppHeader.tsx` と、参考2 の注意の行

## 9. 不具合

### 軽微1（残り）: 作った直後、誘える人の一覧が届く前に Tab を押すと、フォーカスが文書の先頭に抜ける
- 前回の報告 §8 軽微1 と同じ。再現手順: PC で 山田 太郎 → 「ピアグループを作る」→ 入力 →「作る」で Enter → フォーカスが「仲間を誘う」に来た直後（数 ms 以内）に Tab
- 期待結果: 絞り込みの入力欄 ／ 実際: `BODY`（3回中3回）。100ms 以上あけると入力欄（3回中3回）
- 証拠: §6 の表
- 影響範囲と重大度: 一覧が 16〜55ms で届くようになったので、人の操作では実際上起きにくい。**軽微**

### 軽微2（新しい）: api を止めている間、開発の画面の中継の 502 が約8秒かかる
- 再現手順:
  1. `docker compose stop api`
  2. `curl -s -o /dev/null -m 40 -w '%{http_code}:%{time_total}\n' http://127.0.0.1:5173/api/v1/health` を2回
  3. `docker compose exec -T web node -e "const d=require('dns');const t=Date.now();d.resolve4('api',(e)=>{console.log('resolve4',e&&e.code,Date.now()-t);const t2=Date.now();d.lookup('api',(e2)=>console.log('lookup',e2&&e2.code,Date.now()-t2));});"`
  4. `docker compose start api`
- 期待結果: api が止まっている時は、中継が早く（数秒以内に）502 を返す
- 実際の結果: 502 が **8.20秒・8.15秒**。手順3 で `resolve4` が `ENOTFOUND` を返すまで 9098ms、その後の従来の名前解決（`lookup`）も 3144ms かかって `ENOTFOUND`。web のログは `http proxy error: /api/v1/health` `Error: getaddrinfo ENOTFOUND api`（07:34:12・07:34:21 UTC）
- 原因の当たり: `vite.config.ts` の `lookupWithoutThreadPool` は、`resolve4` が失敗すると従来の名前解決に回すため、名前が無い時は「`resolve4` の失敗待ち＋従来の名前解決の失敗待ち」の両方を待つ。compose のサービス名が引けない（コンテナが止まっている）時は回しても引けない
- 影響範囲と重大度: 画面は要求を5秒で打ち切るので、見え方（「APIに接続できません」が 5.0〜5.5秒。C1-42 の api の6回は合格）は前回と同じ。中継のワーカーが止まった api への要求を約8秒抱えるだけで、画面への影響は見つからなかった。**軽微**（直すかは developer の判断。案: `ENOTFOUND`・`ENODATA` の時は従来の名前解決に回さずすぐ失敗を返す、または `Resolver` の待ち時間を短くする）

## 10. 参考
1. 起動し直した時（07:23:53 UTC、`up -d --build --wait` の api の起動中）に、web のログに `/api/v1/me` の `ECONNREFUSED` が2行出た。この時はこの回のブラウザを開いていなかったので、前回の参考4 と同じく、ほかに開いていた画面からと見られる
2. ホットリロードの時に web のログに `hmr invalidate /src/components/AppHeader.tsx Could not Fast Refresh ("badgeText" export is incompatible)` が出る。`AppHeader.tsx` が部品以外（`badgeText`）も公開しているため、その部品だけの差し替えができず `App.tsx` ごと差し替えている。反映は 349ms で、ページの読み直しも状態の消失もなかった。今回の直しとは関係ない（直すかは developer の判断）

## 11. 確かめたことの対応
| 指示 | 結果 |
|---|---|
| 1 中継の速さ（起動し直した後も） | 合格（§2） |
| 2 C1-42（13回） | 13回合格。db 再読み込みは4回とも「データベースに接続できません」（§3） |
| 3 keepAlive の副作用（restart・stop→start 各2回、画面4回） | 副作用なし（§4） |
| 4 C2-R2b・C1-221（PC） | 合格（§5） |
| 5 軽微1・`GET /peers` | 機械の速さでは残る。`GET /peers` 16〜55ms（§6） |
| 6 デモの通し D-1〜D-5（PC） | 通せた。前回の 1/5〜1/30、C2 より短い（§7） |
| 7 ホットリロード | 合格。差分なし（§8） |
| 8 シードの入れ直し・db が一時停止でない | 済み（冒頭の終了時の状態） |

## 12. 写し（`docs/sprints/img/`。すべて `sprint-2-C3-recheck-` で始まる。42枚）
- C1-42: `42-db-reload-{1..4}-pc-{error,restored}`・`42-db-center-{1..3}-pc-{error,restored}`・`42-api-reload-{1..3}-pc-{error,restored}`・`42-api-center-{1..3}-pc-{error,restored}`
- keepAlive: `ka-{1..4}-pc`
- C2-R2b: `R2b-error-pc`・`R2b-restored-pc`
- C1-221: `221-logout-sending-pc`・`221-logout-failed-pc`
- 軽微1: `tab-after-create-pc`
- デモ: `demo-{1..6}-pc`
- ホットリロード: `hmr-changed-pc`
