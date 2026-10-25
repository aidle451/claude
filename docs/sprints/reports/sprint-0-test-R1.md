# Sprint 0 テスト設計 R1 報告（tester、モードA）

- 日付: 2026-10-24
- ブランチ: `sprint/0`
- 結論: 「自動」の受入条件 52件をすべてテストにした（未カバー 0件）。テストファイル 11本、テスト定義 102個（`it.each` を展開すると 114ケース）。「手動」「人」の受入条件 35件を確認手順書にまとめた
- 実行: 未実施。package.json・Vitest・Docker が無いため（Task 1 の後、開発フェーズの冒頭で「期待どおり失敗すること」を確認する）
  - 代わりにホストの Node（v24、型の除去による構文チェック）で `.ts` の10本に `node --check` をかけ、構文エラーが無いことを確認した。`.tsx`（App.test.tsx）は未確認

## 1. 作成したファイル
| ファイル | テスト定義 / 展開後 | 対象の受入条件 |
|---|---|---|
| `packages/api/src/env.test.ts` | 7 / 7 | S0-1-12, 13, 14, 33, 39, 40 |
| `packages/api/src/routes/health.test.ts` | 8 / 8 | S0-1-09, 10, 11, 44 |
| `packages/api/src/app.test.ts` | 4 / 4 | S0-1-42, 43 |
| `packages/api/src/db/migrate.test.ts` | 18 / 22 | S0-1-29, 30, 31, 32, 41 |
| `packages/api/src/db/schema.test.ts` | 19 / 19 | S0-4-01〜05, 20〜23, 25（S0-1-07 の補助） |
| `packages/api/src/db/seed-data.test.ts` | 15 / 15 | S0-4-06〜14, 19, 24, 26 |
| `packages/api/src/db/seed.test.ts` | 5 / 5 | S0-4-15, 16 |
| `packages/api/src/test/db.test.ts` | 3 / 11 | S0-3-11, 12 |
| `packages/shared/src/openapi.test.ts` | 3 / 3 | S0-2-02（S0-2-01 の補助） |
| `packages/web/src/App.test.tsx` | 10 / 10 | S0-1-20〜25, 36, 37 |
| `packages/web/src/api/client.test.ts` | 10 / 10 | S0-1-21, 23, 25, 36, 37 |
| `docs/sprints/sprint-0-checklist.md` | — | 手動・人の35件（動作確認の手順書） |

- テスト名はすべて `S0-x:`（ストーリーID）で始まり、末尾に `（S0-x-yy）`（受入条件ID）を付ける。ただし S0-2-02 の主テストは受入条件で指定された名前「S0-2: 生成済みの型が spec/openapi.yaml と一致している」のまま（R2 の修正で変更。確認手順書 C-23 の grep で検査）
- DB 接続はテストに書かず、`createTestDb()`（内部で `TEST_DATABASE_URL` を読む）経由のみ。認証情報らしい値は書いていない（`loadEnv` に渡す値は `'x'` などの短い仮の値）
- 秘密保持契約の英字略語の綴りが、ファイル名・テスト名・変数名に無いことを grep で確認した

## 2. 受入条件 ↔ テストの対応表（自動 52件）
| 受入条件 | テストファイル | テスト（名前の要旨） |
|---|---|---|
| S0-1-09 | routes/health.test.ts | 200・`application/json`・本文がちょうど `{"status":"ok","db":"ok"}` |
| S0-1-10 | routes/health.test.ts | 503・本文がちょうど DB_UNAVAILABLE |
| S0-1-11 | routes/health.test.ts | checkDb が例外でも 503／要求ごとに checkDb を呼ぶ（キャッシュしない） |
| S0-1-12 | env.test.ts | DATABASE_URL を含む日本語エラー／値をメッセージに含めない |
| S0-1-13 | env.test.ts | 2つの不足変数をまとめて示す |
| S0-1-14 | env.test.ts | PORT 未指定で数値 3000 |
| S0-1-20 | App.test.tsx | 応答待ちで「確認中…」（data-state=checking） |
| S0-1-21 | App.test.tsx、api/client.test.ts | 「接続OK」（data-state=ok、補足なし）／apiGet が 2xx の JSON を返す／fetchHealth が `/api/v1/health` を呼ぶ |
| S0-1-22 | App.test.tsx | 「データベースに接続できません」（data-state=db-error、補足あり）／message が空でも既定文言 |
| S0-1-23 | api/client.test.ts、App.test.tsx | fetch の reject → ApiClientError（0, API_UNREACHABLE）／画面「APIに接続できません」 |
| S0-1-24 | App.test.tsx | h1「SCB つながりマップ」と「デモモード」、banner |
| S0-1-25 | api/client.test.ts、App.test.tsx | 503 Error 本文 → ApiClientError（503, DB_UNAVAILABLE）／404 Error 本文／Error 継承／INTERNAL_ERROR の message を表示 |
| S0-1-29 | db/migrate.test.ts | ECONNREFUSED・ENOTFOUND・EAI_AGAIN → true |
| S0-1-30 | db/migrate.test.ts | 57P03・プール取得待ちタイムアウト・クライアント接続タイムアウト → true／文言が導入済みの pg・pg-pool のソースに存在 |
| S0-1-31 | db/migrate.test.ts | cause・AggregateError・cause の中の AggregateError → true |
| S0-1-32 | db/migrate.test.ts | 28P01・42P01・code なし・'x'・undefined・null → false（例外なし）／cause に 28P01 → false／循環する cause で止まらない |
| S0-1-36 | api/client.test.ts、App.test.tsx | 503・本文が空 → ApiClientError（503, API_UNREACHABLE）で SyntaxError を出さない／画面「APIに接続できません」で確認中…のまま止まらない／200 で本文が HTML でも同じ表示 |
| S0-1-37 | api/client.test.ts、App.test.tsx | 500・text/plain → ApiClientError（500, API_UNREACHABLE）／502 の HTML・JSON だが Error 形式でない本文も同じ／画面「APIに接続できません」 |
| S0-1-33 | env.test.ts | 空文字は未設定扱い |
| S0-1-39 | env.test.ts | PORT 空文字で 3000 |
| S0-1-40 | env.test.ts | PORT=abc → PORT を含み abc を含まない日本語エラー |
| S0-1-41 | db/migrate.test.ts | 57P01・Connection terminated unexpectedly → true／文言が導入済みの pg に存在 |
| S0-1-42 | app.test.ts | `/api/v1/unknown` → 404 NOT_FOUND（本文ちょうど）／ベースパス外も同じ |
| S0-1-43 | app.test.ts | 例外ルート → 500 INTERNAL_ERROR（本文ちょうど・例外文言なし）／ログに `postgres://` を出さない |
| S0-1-44 | routes/health.test.ts | 未完了なら false で ping を呼ばない／ping 例外で false／両方満たせば true／呼ぶたびに評価し直す |
| S0-2-02 | shared/openapi.test.ts | 生成し直した型とコミット済みが一致（失敗時に gen:types を促す）／正規化は改行とヘッダコメントだけを無視 |
| S0-3-11 | test/db.test.ts | reset で業務5テーブルが0件、`drizzle.__drizzle_migrations` の件数は不変（かつ1件以上） |
| S0-3-12 | test/db.test.ts | 8種の不正な入力で日本語エラー（TEST_DATABASE_URL を含み `postgres://` を含まない）／正しい2種は値をそのまま返す（DATABASE_URL が開発 DB でも可） |
| S0-4-01 | db/schema.test.ts | (b,a) は 23514 で拒否・(a,b) は成功／(a,a) は拒否 |
| S0-4-02 | db/schema.test.ts | 同じ向きの pending 2件目は 23505 |
| S0-4-03 | db/schema.test.ts | declined 後の pending、逆向きの declined が成功／accepted・cancelled は何件でも可 |
| S0-4-04 | db/schema.test.ts | category=other は 23514／3種は成功 |
| S0-4-05 | db/schema.test.ts | 同じ (category, name) は 23505／category 違いは成功 |
| S0-4-06 | db/seed-data.test.ts | 50人・30タグ・各種別10 |
| S0-4-07 | db/seed-data.test.ts | 全ピアのタグ数 3〜6、ピア内のタグ重複なし |
| S0-4-08 | db/seed-data.test.ts | subnets がちょうど5つの固定値、全ピアがそのいずれか、各5人以上 |
| S0-4-09 | db/seed-data.test.ts | 60本以上、自己ループ・重複なし |
| S0-4-10 | db/seed-data.test.ts | サブネットをまたぐつながり5本以上 |
| S0-4-11 | db/seed-data.test.ts | 山田 太郎宛 pending ちょうど3件、送り手が異なり未接続 |
| S0-4-12 | db/seed-data.test.ts | 3ホップ以内に20人以上（幅優先探索） |
| S0-4-13 | db/seed-data.test.ts | 2回呼んで深い比較で等しい |
| S0-4-14 | db/seed-data.test.ts | 名前・タグ名の一意／参照先の存在／pending の向きを問わない重複なし／空文字なし |
| S0-4-15 | db/seed.test.ts | SeedSummary = DB 実件数、50・30・3／peerTags・connections が buildSeedData と一致 |
| S0-4-16 | db/seed.test.ts | 2回目も同じ件数・名前・組・id、buildSeedData の id と一致／中身が buildSeedData と名前で一致／既存の別データが残らない |
| S0-4-19 | db/seed-data.test.ts | 佐藤 花子: 未接続・最短2ホップ・共通タグ2以上・どちら向きの申請もない |
| S0-4-20 | db/schema.test.ts | status=unknown は 23514／4状態は成功 |
| S0-4-21 | db/schema.test.ts | from = to は 23514 |
| S0-4-22 | db/schema.test.ts | pending＋responded_at・accepted＋NULL は拒否、accepted＋responded_at は成功／省略時の既定値が制約を満たす |
| S0-4-23 | db/schema.test.ts | peers.name・peers.subnet・tags.name の空文字は 23514 |
| S0-4-24 | db/seed-data.test.ts | Jaccard 0.5 以上と 0.2 以下のつながりが各1本以上 |
| S0-4-25 | db/schema.test.ts | 逆向きの pending は 23505（小→大・大→小の両方） |
| S0-4-26 | db/seed-data.test.ts | 80個の id が uuid v4 の小文字正規形で、すべて異なる |

- 未カバー: 0件
- 補助として自動化した手動の条件: S0-1-07（schema が5テーブルを §0 の名前で公開し、scb_test に存在）、S0-2-01（生成物に `/health`・`Health`・`Error` がある）。手動の確認自体は手順書に残している

## 3. import とインターフェースの照合（実装計画との一致確認）
| テスト | import | 実装計画・設計書の定義 | 一致 |
|---|---|---|---|
| env.test.ts | `loadEnv` from `./env` | Task 2: `packages/api/src/env.ts`、`loadEnv(source: Record<string, string \| undefined>): Env`、`Env = { DATABASE_URL; SESSION_SECRET; PORT: number }` | 一致 |
| routes/health.test.ts | `createApp` from `../app` | Task 2: `packages/api/src/app.ts`、`createApp(deps: AppDeps): Hono`、`AppDeps = { checkDb: () => Promise<boolean> }` | 一致 |
| routes/health.test.ts | `makeCheckDb` from `./health` | Task 2 Step 3・ADR 0005: `makeCheckDb(deps: { isMigrated: () => boolean; ping: () => Promise<void> }): () => Promise<boolean>` | 関数・型は一致。**置き場所は計画に記載なし。`packages/api/src/routes/health.ts` と仮定した**（要確認 A） |
| app.test.ts | `createApp` from `./app` | 同上。`notFound` / `onError` は Task 2 Step 3 | 一致 |
| db/migrate.test.ts | `isConnectionError` from `./migrate` | Task 4: `packages/api/src/db/migrate.ts`、`isConnectionError(err: unknown): boolean` | 一致 |
| db/schema.test.ts | `* as schema` from `./schema`（`peers`, `tags`, `peerTags`, `connectionRequests`, `connections`）、`getTableName` from `drizzle-orm` | Task 4・data-model §0 のエクスポート名 | 一致 |
| db/schema.test.ts ほか DB を使う3本 | `createTestDb` from `../test/db`（戻り値の `pool`・`db`・`reset` を使う） | Task 4: `packages/api/src/test/db.ts`、`createTestDb(): Promise<{ db; pool; reset }>` | 一致。`pool` は pg の `Pool`（`query` を使う）と仮定 |
| test/db.test.ts | `resolveTestDatabaseUrl`, `createTestDb` from `./db` | Task 4: 同じファイル、`resolveTestDatabaseUrl(source: Record<string, string \| undefined>): string` | 一致 |
| db/seed-data.test.ts | `buildSeedData`, `type SeedData` from `./seed-data` | Task 5: `packages/api/src/db/seed-data.ts`、`buildSeedData(): SeedData`、`SeedData = { subnets; tags; peers; connections: [string, string][]; pendingRequests: { from; to; message }[] }` | 一致。**`SeedPeer`・`SeedTag` の項目名は計画に記載なし。`SeedPeer = { id; name; subnet; tags: string[]（タグ名）; … }`、`SeedTag = { id; category; name }` と仮定した**（要確認 B） |
| db/seed.test.ts | `seed` from `./seed`、`buildSeedData` from `./seed-data` | Task 5: `seed(db): Promise<SeedSummary>`、`SeedSummary = { peers; tags; peerTags; connections; pendingRequests }` | 一致。`seed` には `createTestDb()` の `db` を渡す |
| shared/openapi.test.ts | `openapiTS`（既定エクスポート）, `astToString` from `openapi-typescript` | Task 3 Step 1 のコード片 | 一致（openapi-typescript v7 の API） |
| api/client.test.ts | `apiGet`, `ApiClientError` from `./client`、`fetchHealth` from `./health` | Task 6: `packages/web/src/api/client.ts`・`health.ts`、`apiGet<T>(path): Promise<T>`、`ApiClientError { status; code; message }`、`fetchHealth(): Promise<HealthResponse>` | 一致。`ApiClientError` は `Error` を継承するクラスと仮定（`instanceof` で判定） |
| App.test.tsx | `App`（**既定エクスポート**）from `./App` | Task 6: `packages/web/src/App.tsx`。エクスポートの形は記載なし | **既定エクスポートと仮定**（要確認 C） |

## 4. 実装側に求める前提・要確認事項
| 記号 | 内容 | テスト側の扱い |
|---|---|---|
| A | `makeCheckDb` の置き場所 | `packages/api/src/routes/health.ts` から export する前提。別の場所にするなら health.test.ts の import 1行を直す |
| B | `SeedPeer.tags`（タグ名の配列）、`SeedTag.category` の項目名 | seed-data.test.ts の冒頭コメントに前提を書いた。architect が別名にするなら合わせて直す |
| C | `App` の export の形 | 既定エクスポート |
| D | pg の文言3種（`timeout exceeded when trying to connect`／`Connection terminated due to connection timeout`／`Connection terminated unexpectedly`） | R1 時点の想定値。受入条件どおり「導入した版の実際の文言」に固定するため、node_modules の pg・pg-pool のソースに同じ文字列があるかを確かめるテストを追加した。出どころは、`timeout exceeded when trying to connect` と `Connection terminated due to connection timeout` が pg-pool（index.js）、`Connection terminated unexpectedly` が pg（lib/client.js）（R2 で訂正）。開発冒頭でこのテストが落ちたら、(1) まず `docker compose exec api grep -rn "<文言の一部>" node_modules/pg/lib node_modules/pg-pool` などで、その文言がどのパッケージのどのファイルにあるか（または無くなったか）を確かめる、(2) 接続は `pg.Pool` 経由なので、実際に isConnectionError に届く文言（pg-pool が包んだもの）を選ぶ、(3) そのうえで定数と探す場所を直す（tester が対応）。pg 本体の別の文言（`timeout expired` など）に安易に置き換えない |
| E | `createApp` の戻り値にテストから `app.get('/api/v1/test-throw', …)` を足して 500 を確かめる | 戻り値の Hono に絶対パスでルートを足せること（戻り値自体に `basePath` を掛けない）が前提。`basePath` を使う場合は相談 |
| F | import の拡張子を省略している（`./env` など） | tsconfig の `moduleResolution` が `bundler`（または同等）である前提。`NodeNext` にするならテストの import に `.js` を付ける |
| G | Web のテスト環境 | jsdom、`@testing-library/react`、グローバルの `Response`・`fetch` を `vi.stubGlobal` で差し替え。jest-dom は使わない（導入有無に依存しない）。後片付けは各テストで `cleanup()` |
| H | 画面の構造 | UI 仕様（connection-status.md §1.1・§3）どおり、主文言は単独要素、`role="status"` の入れ物に `data-state`、タイトルは `h1`、ヘッダーは `header`（banner）。テストはこれを見る |
| I | 例外時のログ | ADR 0005 どおり、`onError` のログに例外のメッセージ・スタックを出さない前提（app.test.ts で `console` 出力に `postgres://` が無いことを確認）。`console` 以外（`process.stderr.write` 直書き）でログを出す場合は検査をすり抜けるので、ログは `console.error` を使ってほしい |

## 5. 受入条件の文面より踏み込んだテスト（設計書・ADR・UI 仕様に根拠あり）
- S0-1-11: checkDb を要求ごとに呼ぶ（ADR 0005「結果をキャッシュしない」）
- S0-1-12: エラーメッセージに値を含めない（ADR 0006）
- S0-1-22: DB_UNAVAILABLE で message が空なら既定文言（UI 仕様 §2 の共通ルール）
- S0-1-25: INTERNAL_ERROR の Error 本文なら応答の message を表示（UI 仕様 §2「その他のエラー」）
- S0-1-36: 200 で本文が HTML のとき「APIに接続できません」（UI 仕様 §2「その他のエラー」(2)）
- S0-1-37: 502 の HTML、JSON だが code・message が文字列でない本文（ADR 0005）
- S0-1-42: ベースパス外の未定義パスも NOT_FOUND（openapi の info.description「未定義のパスは404」）
- S0-1-43: ログに `postgres://` を出さない（ADR 0005・0006）
- S0-1-32: 循環する cause で止まらない、cause に 28P01 なら false（ADR 0004 の「cause の中を見る」を安全に行うため）
- S0-4-03: accepted・cancelled は同じ組で何件でも可（data-model §2.4 の不変条件）
- S0-4-14: シードの pending が向きを問わず重複しない、空文字なし（data-model §4.4「申請は §2.4 の制約を満たす」）
- S0-4-15・16: peerTags・connections の件数と DB の中身が buildSeedData と一致、既存データが残らない（data-model §4.4「TRUNCATE してから投入」）
- S0-4-22: 省略時の既定値（pending・NULL）が制約を満たす

これらが仕様の範囲を超えると判断される場合は、テスト設計レビューで指摘してほしい（削るのは容易）。

## 6. 仕様について気づいた点（変更はしていない）
1. 受入条件 S0-4-03 は「a→b の declined の後に a→b の pending」を確かめるが、その時点で b→a の pending を入れると S0-4-25 で拒否される。テストは受入条件どおり b→a を declined（responded_at あり）で入れており、矛盾は無い
2. `SeedPeer` の項目（所属・地域・自己紹介を含むか、タグをどう持つか）が実装計画・data-model とも未定義。要確認 B として architect に確定してもらうのがよい
3. `makeCheckDb` の置き場所が未定義（要確認 A）

## 7. 確認手順書（手動・人）
- `docs/sprints/sprint-0-checklist.md` に、R1（正常系）・R2（異常系・状態変化）・R3（ゼロからの再現）の順で37手順（C-01〜C-51）をまとめた。末尾に受入条件35件との対応表がある
- 「人」の7件（S0-1-01, 02, 03, 04, 18, 19, 27）は「人が実施」と明記
- tester が担当外のファイルを触る必要がある手順（C-17 の App.tsx の文言変更、C-37 の openapi.yaml の一時変更）は、developer への依頼またはオーケストレーターの許可が必要と明記した。C-38 の Lint 違反はテストファイル（env.test.ts）で起こす

## 8. 次の作業（開発フェーズ冒頭）
1. Task 1 の後に `docker compose exec api npm test`、`docker compose exec api npm test -w @scb/shared`、`docker compose exec web npm test` を実行し、すべて「モジュール未定義」などの期待どおりの理由で失敗することを確認して報告する
2. 要確認 D（pg の文言）を、導入された pg の版で確定する
