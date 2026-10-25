# Sprint 0 開発 R3 — コードレビュー R3 の要修正に対する失敗テスト（モードA）

- 対象: `docs/sprints/reports/sprint-0-dev-R3-review.md` の要修正1件（マイグレーションと `npm test` の同時実行の排他）
- 受入条件: S0-1-50（自動）、S0-3-13（手動）
- 変更したファイル
  - `packages/api/src/db/migrate.test.ts`（S0-1-50 のテストを追加。ファイル冒頭の説明も「DB 不要」だけでなくなったため更新）
  - `docs/sprints/sprint-0-checklist.md`（C-45 を追加、対応表に S0-3-13 を追加）
- コミットはしていない

## 1. S0-1-50 の自動テスト

### テスト名
`S0-1: 空の DB に対して runMigrations を2つ同時に実行すると、両方とも成功し、マイグレーションは1回だけ適用される（S0-1-50）`（describe「runMigrations の同時実行」）

### runMigrations の引数の形（developer への前提）
```ts
runMigrations(pool: pg.Pool): Promise<void>
```
- テストは `createDb(url)` が返す `pool`（`pg.Pool`）を渡す。`createDb` の戻り値の形（`{ db, pool }`）は変えない前提
- 修正後は `MIGRATIONS_FOLDER` の export もそのまま使う（テストが `meta/_journal.json` の件数を読む）

### 方法
- 一時スキーマではなく**一時データベース**を使う。drizzle は履歴を `drizzle` スキーマ、業務テーブルを `public` に作るため、スキーマでは分離できない
- テスト用 DB（`TEST_DATABASE_URL`、`resolveTestDatabaseUrl` で検証）に接続し、`CREATE DATABASE "scb_mig_race_<pid>_<乱数8桁>_test"` で空の DB を作る。接続 URL は `TEST_DATABASE_URL` の DB 名だけを差し替えて作る（パスワードは URL に含まれない）
- 別々のプール2つから `Promise.allSettled([runMigrations(a.pool), runMigrations(b.pool)])` を同時に呼ぶ
- 確認: 両方 fulfilled／`drizzle.__drizzle_migrations` の件数と hash の種類数がジャーナルの件数（現在1）と同じ／`public.peers` がある
- 偶然すれ違って成功するのを避けるため、空の DB を作り直して3回繰り返す
- 後片付け: `afterEach` でプールを閉じ、`DROP DATABASE IF EXISTS ... WITH (FORCE)`。実行後に一時 DB が0件であることを確認済み
- scb_test 自体の中身には触れないため、ほかのテストのデータに影響しない
- 失敗時の表示: drizzle が pg のエラーを包むため、SQLSTATE は `cause.code` からも拾って表示する

### 実行結果（docker compose exec -T api ...）
| コマンド | 結果 |
|---|---|
| `npm test`（追加前の基準） | 9ファイル・139件 成功／0件 失敗 |
| `npx vitest run src/db/migrate.test.ts` | 25件 成功／1件 失敗（S0-1-50） |
| `npm test`（追加後） | 139件 成功／1件 失敗（S0-1-50 のみ）。既存は全件成功 |
| `npm run lint` | 終了コード0 |
| `npm run typecheck` | 失敗（`migrate.test.ts` 258行の2か所で TS2345「Pool を NodePgDatabase に渡せない」）。引数の形を変える修正で解消する見込み。期待どおり |
| web `npm test` | 30件 成功 |

- 失敗の要因（現在の実装）: `runMigrations` が db（drizzle）を受け取る形のため、プールを渡すと `Cannot read properties of undefined (reading 'migrate')` で両方失敗
- 競合そのものを検知できるかの確認: 一時的に「db を渡す」形に書き換えた写しで2回実行し、2回とも片方が `Failed query: CREATE SCHEMA IF NOT EXISTS "drizzle"` で失敗した（reviewer の再現と同じ現象）。写しは削除済み。したがって、引数の形だけ変えて排他を入れない実装はこのテストで失敗する

## 2. S0-3-13 の確認手順（C-45）
- `docs/sprints/sprint-0-checklist.md` の「2. R2 異常系・状態変化」の末尾に C-45 として追加
- 内容: 単独実行の所要秒数を記録 → 1秒ずらして `npm test` を2つ同時に実行し、各実行の開始・終了時刻と終了コードを記録 → 両方 rc=0・失敗0、B の終了が A の終了より後で差がおおむね単独実行の所要秒数であること（待ってから走った証拠）。`down -v` 直後（空のテスト用 DB）でも同じ確認を行う
- 試行: 現在の実装で手順2〜4を一度実行した。A・B とも rc=1。S0-1-50 以外に schema.test.ts 3件・seed.test.ts 3件が失敗し、レビューの再現と同じ干渉を検知できた。その後の単独実行では S0-1-50 以外は全件成功に戻った（試行のログは一時ディレクトリに置き削除済み）。手順5（`down -v`）は破壊的なため今回は実行していない

## 3. 受入条件 ↔ テストの対応
| 受入条件 | 種別 | テスト／手順 | 現在の結果 |
|---|---|---|---|
| S0-1-50 | 自動 | migrate.test.ts「runMigrations の同時実行」 | 失敗（期待どおり） |
| S0-3-13 | 手動 | チェックリスト C-45 | 試行で失敗を再現（期待どおり） |

未カバーなし。

## 4. 補足・申し送り
- S0-3-13 の globalSetup のテスト用ロックは、自動テストでは確かめていない（受入条件どおり手動）。vitest 自体を入れ子に起動するテストは重く不安定なため
- C-45 の期待は「B が A を待つ」こと。globalSetup にタイムアウトを付ける場合は、単独実行の所要時間（現在約4秒）より十分長くすること
- 作業前から `docs/backlog.md`・`docs/sprints/sprint-0.md` に未コミットの変更があった（オーケストレーターによるもの。触れていない）
