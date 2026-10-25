# Sprint 0 動作確認 R1 不具合修正（B-1）とホットリロード確認（C-17）報告

- 実施: developer／2026-10-24／ブランチ sprint/0
- 結論: B-1 修正済み（アイコン 200）。C-17 ホットリロードは、修正前は**反映されなかった**ため同じ原因として併せて修正し、修正後に反映を確認

## B-1 初回読み込みでコンソールに favicon の 404 が出る

### 再現
- `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:5173/favicon.ico` → `404`（tester の手順4どおり再現）

### 原因
1. 直接の原因: `packages/web/index.html` にアイコンの指定が無く、`packages/web/public/` も無いため、ブラウザが既定の `/favicon.ico` を要求して 404 になっていた
2. 修正中に見つかった根本原因: Windows のフォルダをコンテナにバインドマウントしているため、コンテナ内の Vite にファイル変更の通知が届かない。このため public に足したファイルも Vite が認識せず、ホットリロード（C-17）も効いていなかった

### 根拠
- `public/favicon.svg` を置いて `index.html` で指定した直後、`/favicon.svg` は `200 text/html`（中身は index.html。存在しないパス扱いのフォールバック）だった
- `docker compose exec web ls /app/packages/web/public` ではファイルが見えていた（マウント自体は正常）
- Vite 8.3.5 の実装（`node_modules/vite/dist/node/chunks/node.js` の `publicFiles`）は、起動時に public の一覧を作り、追加はファイル監視の通知で反映する
- App.tsx に一時的に段落を足しても、Vite が配信する `/src/App.tsx` に6秒間反映されず、web のログにも `hmr update` が出なかった → 監視の通知が届いていないことを確認
- ポーリングに切り替えて web を作り直した後は、同じ操作が1秒以内に反映され、ログに `[vite] (client) hmr update /src/App.tsx` が出た

### 修正内容
- `packages/web/public/favicon.svg` を追加: 主色 `#1e3a8a`（`--color-primary`）の角丸の地に、つながりを表す3つの点（白）と線（`#bfdbfe` = `--color-text-on-primary-sub`）。SVG からは CSS 変数を参照できないため値を直接書いた
- `packages/web/index.html`: `<link rel="icon" type="image/svg+xml" href="/favicon.svg" />` を追加（`/favicon.ico` の要求自体を止める）
- `packages/web/vite.config.ts`: `server.watch.usePolling` を環境変数 `WATCH_POLLING === 'true'` のときだけ有効にする（間隔 300ms）。ホストで直接動かす時は従来どおり通知方式
- `docker-compose.yml`: web サービスに `environment: WATCH_POLLING: "true"` を追加（秘密情報ではない）

### 確認結果
- `curl -s -o /dev/null -w "%{http_code} %{content_type}\n" http://localhost:5173/favicon.svg` → `200 image/svg+xml`、中身は SVG
- `curl -s http://localhost:5173/ | grep icon` で link 要素が配信されていることを確認
- ブラウザ操作の道具が無いため、ブラウザでのコンソールエラー0件の確認は未実施。R2 で tester がキャッシュなしのブラウザで確かめること（`/favicon.ico` の要求が出ず、エラー0件であること）

### 追加したテスト
- なし。原因は環境（Windows のバインドマウントでの監視通知）とアセットの配置で、単体テストでは再現できない。確認コマンドは上記の curl。tester が必要なら `index.html` にアイコン指定があることを確かめるテストを追加する

## C-17 ホットリロード
- 手順: App.tsx を退避 → `<StatusCard>` の下に `<p>HMR確認</p>` を一時追加 → `curl http://localhost:5173/src/App.tsx` に文言が含まれるかを1秒ごとに確認 → 退避したものに戻す
- 修正前: 6回（6秒）とも反映なし。ログに hmr update なし → 不具合（上記の根本原因と同じ）
- 修正後（`docker compose up -d --wait web` で作り直し後）: 1回目で反映。ログに `hmr update /src/App.tsx`
- 元に戻した後、配信内容から文言が消えたことと、`git diff -- packages/web/src/App.tsx` の差分が無いことを確認
- 画面（ブラウザ）での目視は未実施（道具なし）。Vite の配信内容とログで確認した

## テスト・Lint・型チェック（すべて終了コード0）
| コマンド | 結果 |
|---|---|
| `docker compose exec -T api npm run lint` | 0 |
| `docker compose exec -T api npm run typecheck` | 0 |
| `docker compose exec -T api npm test` | 9ファイル／140件成功 |
| `docker compose exec -T api npm test -w @scb/shared` | 1ファイル／3件成功 |
| `docker compose exec -T web npm run lint` | 0 |
| `docker compose exec -T web npm run typecheck` | 0（vite.config.ts を含む） |
| `docker compose exec -T web npm test` | 2ファイル／30件成功 |

## 変更したファイル
- `packages/web/public/favicon.svg`（新規）
- `packages/web/index.html`
- `packages/web/vite.config.ts`
- `docker-compose.yml`
- この報告

## 疑義・残課題
- `packages/web/index.html` と `packages/web/public/` は developer の編集範囲の列挙（`packages/*/src/` 等）に明記されていないが、オーケストレーターの指示に従って編集した
- api の `tsx watch` も同じバインドマウントの影響で変更を検知していない可能性がある（今回は未確認・未修正）。api のホットリロードが受入条件にあれば確認が要る
- `.playwright-mcp/` の作業ファイルが追跡済みで変更ありの状態。今回のコミットには含めていない（扱いはオーケストレーター判断）
- `vite.config.ts` は web の lint 対象（`eslint src`）外。型チェックでは対象
