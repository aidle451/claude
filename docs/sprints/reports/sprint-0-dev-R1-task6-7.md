# Sprint 0 開発 R1 報告（Task 6・7）

## 結論
- Task 6（Web 画面と API 接続表示）: 完了。web のテスト 25件すべて合格。実機で Vite（5173）経由の HTML 配信と `/api/v1/health` の中継を確認
- Task 7（Lint・型チェック・テスト）: 設定は完了。**実装コードは Lint・型チェックともに合格。テストファイル側に3件の指摘が残る**（テストは変更しない規則のため未修正。疑義1・2）
- ゼロからの再現確認: 合格
- コミット: Task 6 = `41cd1c4`、Task 7 = `8218e95`（本報告ファイルは未コミット）

## Task 6: Web の起動と API 接続表示

### 変更ファイル（すべて新規）
- `packages/web/index.html` … `lang="ja"`、タイトル「SCB つながりマップ」
- `packages/web/vite.config.ts` … `/api` を `http://api:3000` へ中継。テスト設定は既存の `vitest.config.ts` のまま分けた
- `packages/web/src/main.tsx` … `./styles/tokens.css` を最初に読み込む。StrictMode
- `packages/web/src/App.tsx` … 既定エクスポート。health を1回呼び、すべての例外を受けて状態にする
- `packages/web/src/App.css` … 画面仕様 §4 の配置・色。値はトークンのみ（生の値は `@media (min-width: 1024px)` と回転の `360deg` だけ）。回転は `prefers-reduced-motion` で止める
- `packages/web/src/api/client.ts` … `apiGet<T>`、`ApiClientError`（status・code）、`API_UNREACHABLE`
- `packages/web/src/api/health.ts` … `fetchHealth()`
- `packages/web/src/connection-status.ts` … `ConnectionStatus` 型と `statusFromError`（主文言を状態を作る時に決める。空白だけの message は既定文言）
- `packages/web/src/components/AppHeader.tsx`・`StatusCard.tsx`・`StatusIcon.tsx` … 画面仕様 §4.1・§5 の構造（header／main、`role="status"`、`data-state`、クラス名）どおり。アイコンは手書き SVG で `aria-hidden`・`focusable="false"`

### テスト
- 失敗の確認: 実装前は2ファイルとも import 解決で失敗
- 合格: `docker compose exec web npm test` → 2ファイル 25件合格（App 13件、client 12件）

### 実機確認
- `curl localhost:5173/` → index.html（タイトル・`#root`）。`/src/main.tsx`・`/src/App.tsx`・`/src/App.css`・`/src/styles/tokens.css` はすべて 200
- `curl localhost:5173/api/v1/health` → 200 `{"status":"ok","db":"ok"}`（中継が動く）
- api を止めた状態の `curl localhost:5173/api/v1/health` → 502・`text/plain`。client はこれを `API_UNREACHABLE` にする（テストで確認済みの分岐）
- ブラウザでの表示（「接続OK」の見た目・ホットリロード）は今回 curl での確認にとどめた。画面の目視確認は動作確認フェーズで tester に依頼したい

### 補足
- CSS の枠線は太さのトークンが無いため `thin`（ブラウザ既定の細い線）で書いた。トークン化するなら ui-designer に `--border-width` 等の追加を依頼したい
- tokens.css は変更していない

## Task 7: Lint・型チェック・テストの一括実行

### 変更ファイル
- 新規 `eslint.config.js` … flat config。`@eslint/js` recommended、typescript-eslint recommended、web には react-hooks recommended。生成物 `packages/shared/src/openapi.d.ts` は対象外。先頭 `_` の未使用変数は許可
- 変更 `packages/api/src/routes/health.ts` … Lint（no-useless-assignment）の指摘で、初期値の無駄な代入を削除（動作は同じ）
- 変更 `docker-compose.yml`
  - api の command を `tsx watch src/index.ts` の直接起動に（Task 2〜5 の疑義2の解消）。web も同じ理由で `vite --host 0.0.0.0` の直接起動に。npm の `dev` スクリプトは残した
  - deps の command を新規 `scripts/install-deps.sh` に（下の「見つけた不具合」）
- 新規 `scripts/install-deps.sh` … `package-lock.json` と各 `package.json` のハッシュが前回のインストールと同じなら `npm ci` を省略
- 変更 `README.md` … 起動手順（init-env → up → db:seed → URL）、Compose v2.7.0 以上、よく使うコマンド、構成、困った時
- 各 `package.json` の `lint`（`--max-warnings 0`）とルートの `test`・`lint`・`typecheck` は Task 1 で設定済みのため変更なし

### 実行結果（ゼロからの再現の後に再実行した値）
| コマンド | 結果 |
|---|---|
| `docker compose exec api npm run lint` | **1件のエラー**（テストファイル。疑義1） |
| `docker compose exec api npm run typecheck` | 合格 |
| `docker compose exec api npm test` | 8ファイル 105件 合格 |
| `docker compose exec api npm test -w @scb/shared` | 1ファイル 3件 合格 |
| `docker compose exec api npm run lint -w @scb/shared` | 合格 |
| `docker compose exec api npm run typecheck -w @scb/shared` | 合格 |
| `docker compose exec web npm run lint` | 合格（警告0） |
| `docker compose exec web npm run typecheck` | **2件のエラー**（テストファイル。疑義2） |
| `docker compose exec web npm test` | 2ファイル 25件 合格 |
| `docker compose exec -w /app api npm test`（ルートから全パッケージ） | 105＋3＋25＝133件 合格 |

### 疑義2（Task 2〜5）の解消の確認
- 変更前: `docker compose restart api` の後のログに `npm error Lifecycle script dev failed ...` が出た
- 変更後: `docker compose restart api web` の後のログに `SIGTERM`・`npm error`・`Lifecycle` は0行。再起動は約1秒

### ゼロからの再現確認（計画 Task 7 Step 2）
1. `docker compose down -v` → ボリューム削除
2. `sh scripts/init-env.sh` → 「既にあるため、何もしません」（down -v でもファイルは残るため。想定どおり）
3. `docker compose up -d --build --wait` → 終了コード0、約26秒。deps は印が無いため `npm ci` を実行
4. `docker compose exec api npm run db:seed` → 件数のサマリ（ピアのタグ208件・つながり103本・承認待ち3件ほか）
5. `curl -s localhost:3000/api/v1/health` → `{"status":"ok","db":"ok"}`。5173 経由でも同じ。web は index.html を返す
6. その後 api・shared・web のテストは全件合格（テスト DB も初期化で作られている）

## 見つけた不具合と修正（デバッグ手順）
- 現象: 作業開始時、api が unhealthy で health に応答しなかった
- 根拠: `docker inspect` の時刻で、api の起動（07:50:37）の後に deps が再び起動（07:55:05）していた。api のログは 07:55:06 に `[tsx] unlink in ../../node_modules/hono/... Restarting...` の直後に `Cannot find module /app/node_modules/tsx/dist/preflight.cjs` で落ちていた
- 原因: `docker compose up` のたびに一回限りの deps が再起動され `npm ci` が node_modules を消して作り直す。その間、動いている api（tsx watch）が依存の消失を検知して再起動し、依存が無いため落ちる（web の Vite も同じ危険がある）
- 修正: deps を `scripts/install-deps.sh` にし、依存に変更が無ければ何もしない。npm ci が成功した後にだけ印を書く
- 確認: 2回目以降の `up` で deps のログが「インストールを省略します」になり、api・web は healthy のまま
- 追加したテスト: なし（compose の起動順に関わる環境起因の問題で単体テストにできない）。確認コマンド: `docker compose up -d --wait` を2回続けて実行し、`docker compose logs deps --tail 1` が省略の文言であること、`curl -s localhost:3000/api/v1/health` が 200 であること
- 残る注意: 依存を変えた時（package.json・lock の変更）は、動いている api・web の足元で npm ci が走るため、その時は `docker compose up -d --build --wait` の後に `docker compose restart api web` が必要になる場合がある。README の「依存を入れ直したい」は down -v を案内している

## 疑義・残課題
1. **テストの Lint エラー（tester に修正を依頼）**: `packages/api/src/env.test.ts` 73行目 `port.replace(/[.\-]/g, ...)` が no-useless-escape（文字クラス内の `\-` は不要）。`/[.-]/g` にすれば同じ意味で通る。ルールを緩める設定はしていない
2. **テストの型チェックエラー（tester に修正を依頼）**: `packages/web/src/App.test.tsx` 60行目と `packages/web/src/api/client.test.ts` 143行目の `fetchMock.mock.calls[0][0]`。`mockFetch` が引数なしの関数 `() => Promise<Response>` で `vi.fn(impl)` を作るため、呼び出し引数の型が空の組 `[]` になり、添字0が TS2493 になる。例えば `vi.fn<typeof fetch>(impl)` のように fetch の型を明示すれば通る見込み。テストの実行（vitest）は型を見ないため合格している。テストを型チェックの対象から外す設定もしていない
3. **CLAUDE.md の「開発コマンド」と実際の違い**（直していない。オーケストレーターの判断）
   - `docker compose exec web npm run test:e2e` はまだ存在しない（Sprint 4 で追加。計画では注記が必要）
   - shared のテスト `docker compose exec api npm test -w @scb/shared` が書かれていない
   - 型チェック `docker compose exec api npm run typecheck` / `docker compose exec web npm run typecheck` が書かれていない
   - それ以外（初回の init-env、起動、停止、db:seed、gen:types、テスト、Lint、URL）は実際と一致
   - 計画 Task 7 の Files は「CLAUDE.md を修正」となっているが、今回の指示どおり報告のみとした
4. `docker compose up --build` のたびに api・web・deps のコンテナが作り直される。同じ Dockerfile を3サービスで別々にビルドし、ビルドのたびにイメージの ID が変わるため（`docker compose build api` の前後で ID が変化することを確認）。動作に支障はなく、作り直しは数秒。気になるなら x-node に共通のイメージ名を付けて1回だけビルドする形にできる（Sprint 0 では未対応）
5. `npm run db:seed` などの実行時に npm の「新しい版があります」のお知らせが出る。動作には影響しない。消すなら api・web の環境変数で更新通知を切る設定ができる（未対応）
6. ルートの `npm run lint`（全パッケージ）は、最初に失敗したパッケージ（現状は疑義1の api）で止まる。疑義1が直れば全パッケージを通して実行される
7. compose の deps の起動時コメント（api の healthcheck の start_period の説明「deps の npm ci 後」）は、初回だけ npm ci が走る現在の動きでも意味が通るため変更していない
