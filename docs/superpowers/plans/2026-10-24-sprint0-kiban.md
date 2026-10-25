# Sprint 0 開発基盤 Implementation Plan

> **For agentic workers:** このプロジェクトでは `/sprint` スキル（`.claude/skills/sprint/SKILL.md`）の手順で実行する。各フェーズは3ラウンド精錬。タスクは developer が担当し、テストは tester が先に書く。Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `docker compose up` だけで db / api / web が起動し、仕様→型生成・テスト・Lint・ダミーデータ投入が Docker 内で行える開発基盤を作る。

**Architecture:** npm workspaces のモノレポ（`@scb/api` `@scb/web` `@scb/shared`）。依存は一度だけ `deps` サービスが名前付きボリュームへインストールし、api / web はソースをバインドマウントしてホットリロードで動く。`spec/openapi.yaml` を正本とし、openapi-typescript で `@scb/shared` に型を生成する。

**Tech Stack:** Node.js 22, PostgreSQL 16, Hono + @hono/node-server, Drizzle ORM + drizzle-kit + pg, zod, React + Vite, openapi-typescript, Vitest, Testing Library, ESLint（typescript-eslint, flat config）

**Spec:** `docs/superpowers/specs/2026-10-24-scb-tsunagari-map-design.md`（Sprint 0 は §3.1〜3.3, §3.5, §4.3, §6, §7 が対象）

## Global Constraints
- Node.js 22 / PostgreSQL 16。TypeScript `strict: true`、ESM（`"type": "module"`）
- パッケージ名: `@scb/api`, `@scb/web`, `@scb/shared`
- API のベースパス `/api/v1`、ポート api=3000 / web=5173 / db=5432
- エラー応答は `{ "code": string, "message": string }`
- 秘密情報（DBパスワード、`SESSION_SECRET`）は `.env` から読む。`.env.example`（値は空欄）のみコミット。認証情報らしい値（password / secret / token / key の後ろに8文字以上の値）はコード・ドキュメント・テストに書かない。AI は `.env` を読まない
- コードコメント・テスト名・画面文言は日本語。テスト名にストーリーID（例 `S0-1:`）を含める
- 全コマンドは `docker compose exec <service> ...` で実行できること（ホストに Node は不要）
- 依存バージョンは各ライブラリの現行安定版。`package-lock.json` をコミット

## Review Focus
1. **Windows で checkout したファイルの改行が CRLF** → コンテナ内のシェルスクリプトや設定が壊れる。`.gitattributes` で LF 固定（Task 1 で検証）
2. **DB 起動前に api が起動** → api がクラッシュせず、health が `503 {code:"DB_UNAVAILABLE"}` を返し、DB 復帰後は 200 に戻る（Task 2 のテスト）
3. **`.env` 未作成・変数不足** → 起動時に不足変数名を含む日本語エラーで停止する（Task 2 のテスト）
4. **シードを2回実行** → 重複エラーにならず、同じ件数・同じ内容に戻る（Task 5 のテスト）
5. **仕様を変えたのに型を再生成し忘れ** → テストで検知して失敗する（Task 3 のテスト）

---

### Task 1: モノレポと Docker 基盤（S0-1）

**Files:**
- Create: `package.json`（workspaces: `packages/*`）、`.gitattributes`（`* text=auto eol=lf`）、`.env.example`、`tsconfig.base.json`
- Create: `docker-compose.yml`、`docker/dev.Dockerfile`、`docker/db/init/01-create-test-db.sql`、`scripts/init-env.sh`
- Modify: `.gitignore`（変更不要なら触らない）

**Interfaces:**
- Produces: サービス `db`（postgres:16-alpine、`pg_isready` ヘルスチェック）、`deps`（`npm ci` を実行して終了する一回限りのサービス）、`api`、`web`（いずれも `deps` の `service_completed_successfully` と `db` の `service_healthy` に依存）。`api` には healthcheck（`GET /api/v1/health` が 200）を付け、起動は `docker compose up -d --build --wait` で api が healthy になるまで待つ（マイグレーション完了前に db:seed が走らないようにするため）
- Produces: 名前付きボリューム `pgdata`, `node_modules`, `api_node_modules`, `web_node_modules`, `shared_node_modules`（ホストの node_modules がコンテナに混入しないようにする）
- Produces: `.env.example` のキー（値はすべて空欄。認証情報らしい値はファイルに書かない）: `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `DATABASE_URL`, `TEST_DATABASE_URL`, `SESSION_SECRET`（`PORT` は compose で固定するので含めない）
- Produces: `scripts/init-env.sh` … `.env` が無ければ `.env.example` を元に作成し、`POSTGRES_PASSWORD` と `SESSION_SECRET` を `openssl rand -hex 24` で生成して書き込む。`POSTGRES_USER`・`POSTGRES_DB` は `scb`。`DATABASE_URL`・`TEST_DATABASE_URL` は空のまま残し、compose の `environment` が `${...}` から組み立てる（テスト用 DB 名 `scb_test` は compose 側に書く。ADR 0006）。生成した値は画面に出さない。`.env` が既にあれば何もしない
- Produces: `docker-compose.yml` は `env_file: .env` と `${...}` 参照だけを書き、値を直書きしない。接続 URL にはパスワードを入れず（`postgres://${POSTGRES_USER}@db:5432/${POSTGRES_DB}` と `.../scb_test`。開発 R2 で DB 名を一元化）、パスワードは `PGPASSWORD` として別に渡す（社内フックの誤検知対策）。`PORT` は compose の `environment` で 3000 に固定する。api / web の `working_dir` は `/app/packages/api` と `/app/packages/web`。README に必要な Docker Compose の最低バージョン（`up --wait` と一回限りのサービスを併用できる版）を書く
- Produces: compose の変数参照は「必須」指定（`${変数名:?メッセージ}` 形式）にし、未設定なら日本語メッセージで停止する（ADR 0006）。社内フックに認証情報と誤認されないよう、メッセージは `?` の直後を短い語にしてすぐ空白を入れる（例: 変数名の後ろを「? 未設定です。init-env.sh を実行してください」の形にする）。`.env` 自体が無い場合は compose 標準のエラー文言でよい（ただし接続 URL の中の POSTGRES_USER は必須指定にしない。ADR 0006 が優先）
- 注意: `deps` の `npm ci` が名前付きボリュームのマウント先 `node_modules` を削除しようとして EBUSY になる可能性がある。Step 2 で確認し、起きた場合は `npm ci` の代わりに `npm install` とロックファイル検証を使うなど対処を報告に書く
- 実機で確かめること（結果を報告に書く）: (1) `working_dir` が `/app/packages/api` でも `npm test -w @scb/shared` が動くか。動かなければ `npm test --prefix ../shared` 等に替え、受入条件の修正を architect に依頼 (2) compose の `PGPASSWORD`・`POSTGRES_PASSWORD` の `${...}` 参照行が社内フックに止められないか。止められたら迂回せず報告 (3) `up --wait` が動く Docker Compose の最低バージョン（README に記載）
- Produces: DB 初期化で `scb_test` データベースを作成

- [ ] **Step 1: ファイルを作成**（`dev.Dockerfile` は `node:22-bookworm-slim`、`WORKDIR /app`）
- [ ] **Step 2: 起動確認**
  Run: `sh scripts/init-env.sh && docker compose up -d --build && docker compose ps`
  Expected: `db` が healthy、`deps` が exit 0。api / web は Task 2・6 まで未実装のため起動失敗でよい
- [ ] **Step 3: 改行の確認**
  Run: `git ls-files --eol | grep -v "w/lf" | grep -v "w/-"`
  Expected: 出力なし（作業ツリーがすべて LF）
- [ ] **Step 4: テストDBの確認**
  Run: `docker compose exec db psql -U scb -lqt | cut -d'|' -f1 | grep -w scb_test`
  Expected: `scb_test`
- [ ] **Step 5: Commit** — `chore: モノレポとDocker開発環境の土台を追加`

### Task 2: API の起動とヘルスチェック（S0-1）

**Files:**
- Create: `packages/api/package.json`（scripts: `dev`=`tsx watch src/index.ts`, `start`=`tsx src/index.ts`（watch なしの1回起動。起動中止の確認 S0-1-34 で使う）, `test`=`vitest run`, `typecheck`=`tsc --noEmit`）、`packages/api/tsconfig.json`、`packages/api/vitest.config.ts`
- Create: `packages/api/src/env.ts`、`packages/api/src/db/client.ts`、`packages/api/src/app.ts`、`packages/api/src/routes/health.ts`、`packages/api/src/index.ts`
- Create: `packages/api/src/test/global-setup.ts` の骨組み（何もしない関数を既定エクスポート。中身は Task 4 で実装）。vitest 設定が globalSetup を参照しているため、Task 2 の時点で api のテストを個別に合否判定できるようにする
- Test: `packages/api/src/env.test.ts`、`packages/api/src/routes/health.test.ts`

**Interfaces:**
- Produces: `loadEnv(source: Record<string, string | undefined>): Env`、`type Env = { DATABASE_URL: string; SESSION_SECRET: string; PORT: number }`（zod で検証。空文字は未設定扱い。`PORT` は空なら 3000、数値でない値は日本語エラー）
- Produces: `createDb(url: string): { db: NodePgDatabase<typeof schema>; pool: pg.Pool }`。pg の `connectionTimeoutMillis` は 2000（ADR 0005）。接続タイムアウトのエラーは code が無くメッセージで判定するため、導入した pg の版の実際の文言をテストに固定する
- Produces: `createApp(deps: AppDeps): Hono`、`type AppDeps = { checkDb: () => Promise<boolean> }`
- Produces: `GET /api/v1/health` → 200 `{ "status": "ok", "db": "ok" }` ／ DB 不通時 503 `{ "code": "DB_UNAVAILABLE", "message": "データベースに接続できません" }`

- [ ] **Step 1: 失敗するテストを書く**
```ts
it('S0-1: DBに接続できればhealthは200でstatus ok', async () => {
  const res = await createApp({ checkDb: async () => true }).request('/api/v1/health');
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ status: 'ok', db: 'ok' });
});
it('S0-1: DBに接続できなければ503でDB_UNAVAILABLE', async () => {
  const res = await createApp({ checkDb: async () => false }).request('/api/v1/health');
  expect(res.status).toBe(503);
  expect(await res.json()).toEqual({ code: 'DB_UNAVAILABLE', message: 'データベースに接続できません' });
});
it('S0-1: checkDbが例外を投げても503を返す', /* checkDb: async () => { throw new Error() } → 503 */);
it('S0-1: 必須の環境変数が無いと不足変数名を含むエラー', () => {
  expect(() => loadEnv({ SESSION_SECRET: 'x' })).toThrow(/DATABASE_URL/);
});
it('S0-1: 空文字の環境変数は未設定として扱い、すべての不足変数名を含むエラー', () => {
  expect(() => loadEnv({ DATABASE_URL: '', SESSION_SECRET: '' })).toThrow(/DATABASE_URL[\s\S]*SESSION_SECRET/);
});
it('S0-1: PORT未指定なら3000', () => {
  expect(loadEnv({ DATABASE_URL: 'postgres://x', SESSION_SECRET: 'x' }).PORT).toBe(3000);
});
it('S0-1: PORTが空文字なら3000、数値でない値なら PORT を含むエラー');
it('S0-1: 未定義のパスは404で{code:"NOT_FOUND"}、捕捉されない例外は500で{code:"INTERNAL_ERROR"}');
it('S0-1: makeCheckDbはマイグレーション未完了ならfalse、pingが例外ならfalse、両方満たせばtrue');
```
- [ ] **Step 2: 失敗を確認** — Run: `docker compose run --rm api npx vitest run` / Expected: FAIL（モジュール未定義）
- [ ] **Step 3: 実装**。`index.ts` は `loadEnv(process.env)` → `createDb` → `checkDb` は純関数 `makeCheckDb(deps: { isMigrated: () => boolean; ping: () => Promise<void> }): () => Promise<boolean>` で組み立てる（`packages/api/src/routes/health.ts` に置く。マイグレーション未完了なら false、ping が例外なら false）。`notFound` と `onError` も `{code,message}` 形式（`NOT_FOUND` / `INTERNAL_ERROR`）で返す → `serve({ fetch: app.fetch, port, hostname: '0.0.0.0' })`
- [ ] **Step 4: 合格を確認** — Run: `docker compose exec api npm test` / Expected: PASS
- [ ] **Step 5: 実機確認** — Run: `curl -s localhost:3000/api/v1/health` / Expected: `{"status":"ok","db":"ok"}`。`docker compose stop db` 後に 503、`start db` 後に 200 へ戻ること
- [ ] **Step 6: Commit** — `feat(api): APIサーバーとヘルスチェックを追加`

### Task 3: 仕様ファーストの型生成（S0-2）

**Files:**
- Create: `spec/openapi.yaml`（OpenAPI 3.1、`/health` と `components.schemas.Health`, `components.schemas.Error`）
- Create: `packages/shared/package.json`（`"exports": "./src/index.ts"`）、`packages/shared/src/index.ts`、`packages/shared/src/openapi.d.ts`（生成物、コミットする）
- Modify: `packages/api/package.json`（script `gen:types` = `openapi-typescript ../../spec/openapi.yaml -o ../shared/src/openapi.d.ts`）、`packages/api/src/routes/health.ts`（生成型を使う）
- Test: `packages/shared/src/openapi.test.ts`

**Interfaces:**
- Consumes: Task 2 の health の応答形
- Produces: `@scb/shared` から `paths`, `components`, `type HealthResponse = components['schemas']['Health']`, `type ApiError = components['schemas']['Error']`

- [ ] **Step 1: 失敗するテストを書く**
```ts
it('S0-2: 生成済みの型が spec/openapi.yaml と一致している', async () => {
  const fresh = astToString(await openapiTS(new URL('../../../spec/openapi.yaml', import.meta.url)));
  const committed = readFileSync(new URL('./openapi.d.ts', import.meta.url), 'utf8');
  expect(normalize(committed)).toBe(normalize(fresh)); // normalize: 改行とヘッダコメントを除去
});
```
- [ ] **Step 2: 失敗を確認** — Run: `docker compose exec api npm test -w @scb/shared` / Expected: FAIL（ファイル無し）。shared の `package.json` に `test`=`vitest run` と devDependency `openapi-typescript` を持たせる
- [ ] **Step 3: `spec/openapi.yaml` を書き、`docker compose exec api npm run gen:types` で生成。health ルートの戻り値を `HealthResponse` / `ApiError` で型付け**
- [ ] **Step 4: 合格を確認** — shared のテストと `docker compose exec api npm run typecheck` が PASS
- [ ] **Step 5: 再生成忘れの検知を確認** — `spec/openapi.yaml` の `Health` に一時的にプロパティを足すと Step 1 のテストが FAIL すること。確認後に元へ戻す
- [ ] **Step 6: Commit** — `feat(shared): OpenAPI仕様から型を生成する仕組みを追加`

### Task 4: DB スキーマとマイグレーション（S0-4 の前提）

**Files:**
- Create: `packages/api/src/db/schema.ts`、`packages/api/drizzle.config.ts`（`out: '../../db/migrations'`）、`packages/api/src/db/migrate.ts`、`db/migrations/*`（drizzle-kit 生成）
- Create: `packages/api/src/test/global-setup.ts`（`TEST_DATABASE_URL` にマイグレーション適用）
- Modify: `packages/api/src/index.ts`（起動時に `runMigrations`）、`packages/api/package.json`（scripts `db:generate`, `db:migrate`＝`tsx src/db/migrate-cli.ts`）、`packages/api/vitest.config.ts`（globalSetup、`fileParallelism: false` で DB を使うテストを直列実行）
- Test: `packages/api/src/db/schema.test.ts`、`packages/api/src/db/migrate.test.ts`

**Interfaces:**
- Produces: Drizzle テーブル `peers`, `tags`, `peerTags`, `connectionRequests`, `connections`（列・制約は設計書 §2.3 どおり。`tags.category` と `connection_requests.status` は CHECK 制約、`connections` は `CHECK (peer_a < peer_b)`、`connection_requests` は `(LEAST(from_peer_id, to_peer_id), GREATEST(from_peer_id, to_peer_id)) WHERE status = 'pending'` の部分ユニーク＝2人の間の pending は向きを問わず最大1件）
- Produces: `runMigrations(pool: pg.Pool): Promise<void>`（コードレビュー R3 で変更。接続を1本取りアドバイザリロックを取って適用。正は data-model.md と ADR 0004）
- Produces: `isConnectionError(err: unknown): boolean`（`packages/api/src/db/migrate.ts`。true=接続できない＝再試行: ECONNREFUSED / ENOTFOUND / EAI_AGAIN / 接続タイムアウト（プール取得待ちとクライアント接続の2種類の文言とも） / SQLSTATE 57P03・57P01 / 「Connection terminated unexpectedly」。それ以外（28P01 認証失敗を含む）は false＝起動中止。詳細は ADR 0004）
- Produces: テスト用ヘルパー `createTestDb(): Promise<{ db; pool; reset: () => Promise<void> }>`（`packages/api/src/test/db.ts`、reset は public の業務5テーブル `peers`, `tags`, `peer_tags`, `connection_requests`, `connections` を明示して TRUNCATE ... CASCADE。Drizzle の適用履歴（`drizzle` スキーマ）は消さない。`TEST_DATABASE_URL` が未設定または `DATABASE_URL` と同じなら日本語エラーで停止）
- Produces: `resolveTestDatabaseUrl(source: Record<string, string | undefined>): string`（同じファイル。URL を解析し DB 名が `_test` で終わらなければ日本語エラー。globalSetup と createTestDb が接続前に呼ぶ）

- [ ] **Step 1: 失敗するテストを書く**（すべて `TEST_DATABASE_URL` に対して実行）
```ts
it('S0-4: connectionsはpeer_a < peer_bでないと保存できない', /* (b, a) の insert が reject */);
it('S0-4: 同じ相手へのpending申請は重複できない', /* 2件目の pending insert が reject */);
it('S0-4: declined後なら同じ相手へ再度pendingを作れる', /* resolve */);
it('S0-4: tags.categoryはthought/skill/activity以外を拒否', /* 'other' が reject */);
it('S0-4: 同じ種別・同じ名前のタグは重複できない', /* reject */);
it('S0-4: connection_requests.statusは4状態以外を拒否', /* 'unknown' が reject */);
it('S0-4: 自分宛の申請（from = to）は保存できない');
it('S0-4: pendingならresponded_atはNULL、pending以外ならNOT NULL');
it('S0-4: peers.name と peers.subnet は空文字を拒否');
it('S0-3: resetは業務5テーブルだけを空にし、Drizzleの適用履歴は残す');
it('S0-4: 逆向きのpending（B→A が pending のとき A→B）は保存できない');
it('S0-3: resolveTestDatabaseUrlはDB名が_testで終わらない・未設定・空文字なら日本語エラー');
// migrate.test.ts（DB不要）
it('S0-1: isConnectionErrorは接続拒否・名前解決失敗・タイムアウト・57P03でtrue（cause/AggregateErrorの中も見る）');
it('S0-1: isConnectionErrorは57P01と接続断（Connection terminated unexpectedly）でもtrue');
it('S0-1: isConnectionErrorは28P01・SQLエラー・Error以外の値でfalse');
```
- [ ] **Step 2: 失敗を確認** — Run: `docker compose exec api npm test` / Expected: FAIL
- [ ] **Step 3: schema.ts を実装 → `docker compose exec api npm run db:generate` でマイグレーション生成 → migrate.ts 実装**。起動時の適用は ADR 0004 どおり: DB に接続できない間はサーバーを起動したまま再試行し health は 503、それ以外（SQL の失敗・認証失敗 28P01 など）は起動を中止
- [ ] **Step 4: 合格を確認** — Run: `docker compose exec api npm test` / Expected: PASS。`docker compose restart api` 後のログにマイグレーション適用済みが出て、health が 200
- [ ] **Step 5: Commit** — `feat(db): ピア・タグ・つながり・申請のスキーマを追加`

### Task 5: ダミーデータ投入（S0-4）

**Files:**
- Create: `packages/api/src/db/seed-data.ts`、`packages/api/src/db/seed.ts`、`packages/api/src/db/seed-cli.ts`
- Modify: `packages/api/package.json`（script `db:seed` = `tsx src/db/seed-cli.ts`）
- Test: `packages/api/src/db/seed-data.test.ts`、`packages/api/src/db/seed.test.ts`

**Interfaces:**
- Consumes: Task 4 のスキーマと `createTestDb`
- Produces: `buildSeedData(): SeedData`（乱数は固定シードで決定的。ピア・タグの uuid も決定的に作り、入れ直しても同じ id になる）
- Produces: `type SeedPeer = { id: string; name: string; affiliation: string; area: string; bio: string; subnet: string; tags: string[] }`（tags はタグ名。タグ名は全種別で一意）、`type SeedTag = { id: string; category: 'thought' | 'skill' | 'activity'; name: string }`。id は決定的に作った小文字の uuid 正規形。`type SeedData = { subnets: string[]; tags: SeedTag[]; peers: SeedPeer[]; connections: [string, string][]; pendingRequests: { from: string; to: string; message: string }[] }`（ピアは名前で参照）
- Produces: `seed(db): Promise<SeedSummary>`、`type SeedSummary = { peers: number; tags: number; peerTags: number; connections: number; pendingRequests: number }`。既存データを TRUNCATE してから投入（何度実行しても同じ状態）
- 固定値: サブネットは `熊本ヴォルターズ`, `日本の自治体`, `IT`, `パブリック`, `トライアル` の5つ。デモの主役ピアは `山田 太郎`（ログインの初期候補）。デモの申請相手 `佐藤 花子` も含める（山田 太郎とは未接続で2ホップ先、共通タグを2つ以上持つ。Sprint 4 の E2E で使う）

- [ ] **Step 1: 失敗するテストを書く**
```ts
// seed-data.test.ts（DB不要の純関数テスト）
it('S0-4: ピア50人・タグ30個（思い/技術/活動 各10）', /* peers.length===50, 種別ごとに10 */);
it('S0-4: 全ピアが3〜6個のタグを持つ');
it('S0-4: サブネットは5種で、全サブネットにピアが5人以上いる');
it('S0-4: つながりは60本以上で、自己ループと重複がない');
it('S0-4: サブネットをまたぐ横ぐしのつながりが5本以上ある');
it('S0-4: 山田 太郎 宛のpending申請が3件あり、送り手とはまだつながっていない');
it('S0-4: 山田 太郎 から3ホップ以内に20人以上いる'); // 同心円デモの見栄え
it('S0-4: 佐藤 花子 は山田 太郎と未接続・最短2ホップ・共通タグ2つ以上で、2人の間にどちら向きの申請も（状態を問わず）ない');
it('S0-4: タグ名30個はすべて異なる（種別をまたいでも一意）');
it('S0-4: 似ている度（Jaccard）が0.5以上のつながりと0.2以下のつながりがそれぞれ1本以上ある');
it('S0-4: 2回呼んでも同じデータになる', () => expect(buildSeedData()).toEqual(buildSeedData()));
it('S0-4: ピアとタグのidは小文字のuuid正規形で、重複しない');
// seed.test.ts（テストDB）
it('S0-4: 投入後の件数がSeedSummaryと一致する');
it('S0-4: 2回実行してもエラーにならず件数が変わらない');
```
- [ ] **Step 2: 失敗を確認** — Run: `docker compose exec api npm test` / Expected: FAIL
- [ ] **Step 3: 実装**。名前・所属・自己紹介は日本語の架空のもの（実在の個人名・団体名を使わない）。つながりはサブネット内を密に、サブネット間は「横ぐし役」のピア数人がつなぐ
- [ ] **Step 4: 合格を確認** — Run: `docker compose exec api npm test` / Expected: PASS
- [ ] **Step 5: 実機確認** — Run: `docker compose exec api npm run db:seed` / Expected: 件数のサマリが日本語で表示される
- [ ] **Step 6: Commit** — `feat(db): デモ用ダミーデータの投入を追加`

### Task 6: Web の起動と API 接続表示（S0-1）

**Files:**
- Create: `packages/web/package.json`（scripts `dev`=`vite --host 0.0.0.0`, `test`=`vitest run`, `typecheck`）、`packages/web/vite.config.ts`（`/api` を `http://api:3000` へプロキシ。テスト設定は Task 1 で作った `vitest.config.ts` のまま分けておく）、`packages/web/index.html`、`packages/web/tsconfig.json`
- Create: `packages/web/src/main.tsx`、`packages/web/src/App.tsx`、`packages/web/src/api/client.ts`、`packages/web/src/api/health.ts`
- Create（ui-designer 担当）: `packages/web/src/styles/tokens.css`（色・余白・文字・ブレークポイント 1024px の CSS 変数）
- Test: `packages/web/src/App.test.tsx`

**Interfaces:**
- Consumes: `@scb/shared` の `HealthResponse`, `ApiError`
- Produces: `apiGet<T>(path: string): Promise<T>`（非2xxは `ApiClientError` を throw。`class ApiClientError extends Error { status: number; code: string }`、`message` は Error のもの）。非2xxで本文が `{code,message}` でない場合（空・テキスト・HTML）や fetch 自体の失敗は `code: 'API_UNREACHABLE'`, `message: 'APIに接続できません'` とする（Vite のプロキシは api 停止時に 500 番台を返すため）
- Produces: `fetchHealth(): Promise<HealthResponse>`
- Produces: 画面: ヘッダー「SCB つながりマップ」＋「デモモード」表示、本文に接続状態
- Produces: `App` は `packages/web/src/App.tsx` の既定エクスポート（`export default function App()`）

- [ ] **Step 1: 失敗するテストを書く**（fetch をモック）
```tsx
it('S0-1: APIとDBに接続できれば「接続OK」を表示', /* findByText('接続OK') */);
it('S0-1: APIが503なら「データベースに接続できません」を表示', /* ApiError.message を表示 */);
it('S0-1: APIに届かなければ「APIに接続できません」を表示', /* fetch が reject */);
it('S0-1: APIが非2xxで本文がError形式でない（空・テキスト・HTML）なら「APIに接続できません」を表示', /* 503 本文空、500 text/plain の2ケース */);
it('S0-1: 読込中は「確認中…」を表示');
```
- [ ] **Step 2: 失敗を確認** — Run: `docker compose exec web npm test` / Expected: FAIL
- [ ] **Step 3: 実装**
- [ ] **Step 4: 合格を確認** — Run: `docker compose exec web npm test` / Expected: PASS
- [ ] **Step 5: 実機確認** — ブラウザで http://localhost:5173 を開き「接続OK」。`src/App.tsx` の文言を変えると自動で反映される（ホットリロード）
- [ ] **Step 6: Commit** — `feat(web): Web画面の土台とAPI接続表示を追加`

### Task 7: Lint・型チェック・テストの一括実行（S0-3）

**Files:**
- Create: `eslint.config.js`（typescript-eslint recommended、react-hooks）
- Modify: 各 `package.json`（`lint`=`eslint src --max-warnings 0`）、ルート `package.json`（`test`=`npm test --workspaces --if-present`、`lint`、`typecheck`）
- Modify: `CLAUDE.md` の「開発コマンド」を実際のコマンドに合わせる（`test:e2e` は Sprint 4 で追加と注記）
- Create: `README.md`（起動手順: `sh scripts/init-env.sh` → `docker compose up -d --build --wait` → `db:seed` → URL）

- [ ] **Step 1: 全件実行**
  Run: `docker compose exec api npm run lint && docker compose exec api npm run typecheck && docker compose exec api npm test && docker compose exec api npm test -w @scb/shared && docker compose exec web npm run lint && docker compose exec web npm run typecheck && docker compose exec web npm test`
  Expected: すべて成功（警告ゼロ）
- [ ] **Step 2: ゼロからの再現確認**
  Run: `docker compose down -v && docker compose up -d --build --wait && docker compose exec api npm run db:seed && curl -s localhost:3000/api/v1/health`
  Expected: `{"status":"ok","db":"ok"}`、web で「接続OK」
- [ ] **Step 3: Commit** — `chore: Lint・型チェック・テストの実行環境を整備`

---

## ストーリーとタスクの対応
| ストーリー | タスク |
|---|---|
| S0-1 docker compose up だけで起動 | Task 1, 2, 6 |
| S0-2 仕様から型生成 | Task 3 |
| S0-3 テスト・Lint を Docker 内で実行 | Task 7（各タスクのテストも含む） |
| S0-4 ダミーデータ投入 | Task 4, 5 |

## Sprint 0 で扱わないもの
- Playwright（E2E）環境 → Sprint 4（ブラウザ同梱イメージが必要になるため、その時に e2e サービスを追加）
- ログイン・グラフ等の機能 → Sprint 1 以降
