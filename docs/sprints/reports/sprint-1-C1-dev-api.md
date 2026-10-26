# Sprint 1 サイクル1 開発（shared・api）の報告

- 担当: developer
- 日付: 2026-10-26
- ブランチ: `sprint/1`
- 範囲: shared（型の再生成・T1-2）、api（T1-1・T1-3・T1-4 の確認、セッション、`GET /peers`・`POST /session`・`DELETE /session`・`GET /me`・`GET /peers/{id}`・`GET /peers/{id}/network`）。web は範囲外（依存の追加もしていない）

## 1. 結論
- shared 7/7、api 259/259 のテストがすべて成功。shared・api の型チェックと Lint も成功（警告0）
- 実機（curl）で、山田 太郎 のログイン → `/me` → network → 詳細 → ログアウトまで、受入条件どおりの応答を確認した
- 実機の確認中に、web コンテナの Vite が `/api` を中継していない状態を見つけた（§5-1。web コンテナの再起動で解消。ファイルは変えていない）

## 2. コミット
| コミット | 内容 |
|---|---|
| `8b6ea3f` feat(shared): 型を再生成し、エラーコードとベースパスの定数を追加（T1-2） | `gen:types` の結果、`ErrorCode` などの型、`ERROR_CODES`・`ERROR_CODE`・`ERROR_MESSAGES`・`apiError`・`API_BASE_PATH` |
| `c9c1892` refactor(api): 例外の変換と cause のたどりを共通化し、業務上のエラーの例外を追加（T1-1・T1-3） | `error-chain.ts`、`errors.ts`（`AppError`）、`error-response.ts`（onError の表）、`log.ts`・`db/migrate.ts` の共通化、health のコードの定数化 |
| `7debe92` feat(api): 署名付き Cookie のログイン・ログアウト・/me を追加（S1-1） | `session/`（token・cookie・auth）、`validation.ts`、`repo/guard.ts`・`repo/peers.ts`、`routes/session.ts` |
| `0fa1ba0` feat(api): ピアの一覧・詳細・つながりのグラフの API を追加（S1-1〜S1-4） | `domain/similarity.ts`、`repo/graph.ts`・`repo/sql-helpers.ts`、`services/`、`routes/peers.ts`、`app.ts`、`index.ts` |

各コミットに入れたのは自分が変えたファイルだけ（tester のテストの変更は含めていない）。

## 3. 変更したファイル
### shared
- `packages/shared/src/openapi.d.ts`（`gen:types` で再生成。S0-2 の失敗が解消）
- `packages/shared/src/index.ts`
  - 型: `ErrorCode`・`PeerSummary`・`PeerList`・`CreateSessionRequest`・`Me`・`Tag`・`TagCategory`・`RelationToMe`・`PeerDetail`・`NetworkNode`・`NetworkEdge`・`Network`（すべて生成された型の別名）
  - 定数: `API_BASE_PATH`、`ERROR_CODES`（readonly 配列。enum との過不足は型の検査で止まる）、`ERROR_CODE`（`ERROR_CODE.PEER_NOT_FOUND` のように名前で引く。実装でコードの文字列を直接書かないため。T1-2-03）、`ERROR_MESSAGES`（固定の文言）、`apiError(code)`（`{code,message}` を作る）

### api（`packages/api/src`）
| ファイル | 役割 |
|---|---|
| `error-chain.ts`（新規） | `errorChain(err, { followAggregate })`。cause（と AggregateError の errors）を幅優先で1回ずつ並べる。`.cause` を読むのはここだけ（T1-3-03） |
| `log.ts` | `errorCode` を `errorChain(err, { followAggregate: false })` で書き直し（Sprint 0 と同じく cause だけをたどる。オーケストレーターの決定どおり） |
| `db/migrate.ts` | `isConnectionError` を `errorChain`（errors もたどる）で書き直し |
| `errors.ts`（新規） | `AppError(status, code, message = 固定の文言)`。code は `ErrorCode` に縛る |
| `error-response.ts`（新規） | ADR 0005 の表 #1〜#8 を `toErrorResponse` に。ログは #6〜#8 だけ。HTTPException の独自の応答・英語のメッセージは使わない |
| `app.ts` | 依存 `{ checkDb }` または `{ checkDb, isMigrated, db, sessionKey, now }`。業務の依存が無い時（Sprint 0 のテスト）は health だけを組み立てる。notFound・onError は shared の定数で本文を作る |
| `index.ts` | 業務の依存を渡す（鍵は別の行で変数に入れてから渡す） |
| `routes/health.ts` | 503 の本文を `apiError` で作る（文字列の直書きをやめた） |
| `session/token.ts`（新規） | `id.exp.署名`（HMAC-SHA256、base64url）の発行と検証。署名は `timingSafeEqual`。id は小文字の uuid、exp は先頭0なしの整数、ちょうど期限で失効 |
| `session/cookie.ts`（新規） | Cookie の発行・消去（`Path=/api/v1; Max-Age; HttpOnly; SameSite=Lax`）・読み取り |
| `session/auth.ts`（新規） | ログインの確認のミドルウェア。ADR 0007 の手順1〜3。ルートの定義にだけ付ける（未対応メソッドは 404 が先） |
| `validation.ts`（新規） | zod による id・depth・`POST /session` の本文の検証（Content-Type のメディアタイプ、壊れた JSON、2回指定の depth は 400） |
| `repo/guard.ts`（新規） | DB の問い合わせ口。`isMigrated()` が false なら問い合わせずに 503 |
| `repo/peers.ts`・`repo/graph.ts`・`repo/sql-helpers.ts`（新規） | SQL。並びは `COLLATE "C"`。ホップ数は再帰 CTE（`UNION`、両向きを LATERAL でたどる）。uuid の配列は PostgreSQL の配列の文字列で1引数にして渡す |
| `services/network.ts`・`services/peer-detail.ts`（新規） | 応答の組み立て。network は問い合わせ3回（＋ログインの確認1回）、詳細は最大4回（＋1回） |
| `domain/similarity.ts`（新規） | Jaccard 係数の純関数 |
| `routes/session.ts`・`routes/peers.ts`（新規） | 各ルート |

- T1-4（ずれ検知）は tester のテストだけで成立しており、実装の変更は無い（テストは成功）

## 4. 実行したテスト・Lint・型チェック（最後の実行）
| コマンド | 結果 |
|---|---|
| `docker compose exec -T api npm test` | ファイル 19／19、テスト 259／259 成功 |
| `docker compose exec -T api npm run typecheck` | 成功 |
| `docker compose exec -T api npm run lint` | 成功（警告0） |
| `docker compose exec -T api npm test -w @scb/shared` | 7／7 成功（S0-2 の型の一致も回復） |
| `docker compose exec -T api npm run typecheck -w @scb/shared` | 成功 |
| `docker compose exec -T api npm run lint -w @scb/shared` | 成功 |
| web のテスト | 実行していない（範囲外。失敗のままでよいとの指示） |

途中で1件失敗した（`log.test.ts` の「AggregateError の errors の中の code は読まない」）。`errorCode` が errors までたどっていたため。共通の関数にたどる範囲の引数を足し、`errorCode` は cause だけにして成功させた。

## 5. 実機確認（シード済みの開発 DB、山田 太郎）
Cookie の値は表示せず、作業用の一時ファイルに保存して使い、終わったら消した。

| 確認 | 結果 |
|---|---|
| `POST http://localhost:5173/api/v1/session`（Vite 経由。S1-1-17） | 200、本文 `{"peer":{山田 太郎…},"pendingInboxCount":3}`、`Set-Cookie: scb_session=<伏せる>; Max-Age=604800; Path=/api/v1; HttpOnly; SameSite=Lax` |
| 同じ Cookie で `GET /api/v1/me`（Vite 経由） | 200、山田 太郎、`pendingInboxCount` 3 |
| `GET /api/v1/peers/<山田 太郎>/network?depth=3`（3000 直接、5回） | すべて 200、0.22〜0.26 秒（中央値 0.23 秒。S1-2-41 の 0.5 秒以下）。hop 別 0:1・1:7・2:21・3:19（1〜3次で47人）、線 98 本、佐藤 花子は hop 2 |
| `GET /api/v1/peers/<佐藤 花子>` | hop 2、似ている度 1/3、共通の知人「鈴木 一郎」 |
| Cookie なしの `GET /api/v1/peers/abc/network` | 401 `UNAUTHENTICATED` |
| `GET /api/v1/session`、`PUT /api/v1/me`（S1-1-32） | どちらも 404 `NOT_FOUND`。`HEAD /api/v1/health` は 200 |
| `DELETE /api/v1/session`（Vite 経由） | 204、`Set-Cookie: scb_session=; Max-Age=0; Path=/api/v1; HttpOnly; SameSite=Lax`。その後の `/me` は 401 |

### 5-1. 確認中に見つけた環境の問題（web コンテナの Vite が中継していない）
- 再現: 最初の `POST http://localhost:5173/api/v1/session` が 404、`GET http://localhost:5173/api/v1/me` と `GET http://localhost:5173/api/v1/health` が画面の HTML（200）を返した
- 観察: `vite.config.ts` には `/api` → `http://api:3000` の設定がある（コンテナ内のファイルも同じ）。web コンテナから `http://api:3000/api/v1/health` には届く（200）。web のログの最後に「vite config has changed」「server restarted」（1:09）があった
- 対処: `docker compose restart web` の後は `/api/v1/health` が中継され、上の確認がすべて通った。ファイルは何も変えていない
- 推測（裏付けは不十分）: 設定変更による Vite の自動の再起動の後、中継が効かなくなっていた可能性がある。web 担当・tester が動作確認する時は、まず `curl http://localhost:5173/api/v1/health` が JSON を返すかを確かめることを勧める
- あわせて: api は `tsx watch` だが、Windows のバインドマウントでは変更が届かず、ソースを変えても再読み込みされなかった（`docker compose restart api` で反映）。web の `WATCH_POLLING` のような設定が api には無い。改善候補として挙げる

## 6. 仕様・テストへの疑義、残課題
1. **大文字の uuid を中身に持つ正しく署名された Cookie**: 401 にした（発行は小文字だけで、ADR 0007 の「小文字の正規形」に合わせた）。テストは 200・401 のどちらでもよい形
2. **`errorChain` の扱う値**: オブジェクトでない cause（文字列・null）は配列に入れない。Error でないオブジェクト（`{ code }`）は入れる（Sprint 0 の `errorCode` が読んでいたため）。`isConnectionError` は Error だけを判定する
3. **業務上のエラー（`AppError`）はログを出さない**: マイグレーション未完了の 503 も含む（起動中に要求のたびにログが出るのを避けた）。ADR 0005 の表は #1 のログについて書いていないので、方針として確認してほしい
4. **`createApp` の依存の型**: `{ checkDb }` だけ（Sprint 0 のテスト）と、業務の依存一式の2通りを受け付ける。業務の依存が無い時は業務 API のルートを作らない（404）。tester の仮の名前（`isMigrated`・`db`・`sessionKey`・`now`）をそのまま採用した
5. **network・詳細の読み出しはトランザクションにしていない**: 3〜4回の問い合わせの間にシードを入れ直すと、まれに不整合な応答になりうる。デモでは問題にならないと判断した
6. **T1-2-03 の確認**: `packages/api/src` のテスト以外に `'/api/v1'` とエラーコードの文字列の直書きは無い（`git grep` で確認。shared の定義だけ）。web 側は範囲外のため未確認
7. **T1-3-03 の確認**: `.cause` を読む処理は `error-chain.ts` の1か所だけ（`git grep` で確認）
8. **T1-2-04（手動）**: enum に無い code を書くと型エラーになることは、`AppError` の引数と `apiError` の引数が `ErrorCode` 型なので成り立つ。一時的な書き換えでの確認はしていない（tester の手順で確認してほしい）
