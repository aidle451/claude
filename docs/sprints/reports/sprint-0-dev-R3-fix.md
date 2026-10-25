# Sprint 0 開発 R3 — コードレビュー R3 の修正（developer）

- 対象: `docs/sprints/reports/sprint-0-dev-R3-review.md` の要修正1件・提案4件
- 受入条件: S0-1-50（自動）・S0-3-13（手動）

## 指摘への回答
| 指摘 | 対応 | 内容 |
|---|---|---|
| 要修正 マイグレーションと `npm test` の同時実行 | 反映 | `runMigrations(pool)` に変更。`pool.connect()` で1本の接続を取り、アドバイザリロック（マイグレーション用の番号）を取ってからその接続で作った drizzle で `migrate`、解放して `release()`。失敗時は接続を `release(err)` で切断する（ロックを持ったままプールに戻さないため。切断でロックも解ける）。呼び出し側（起動時・`db:migrate`・globalSetup）はプールを渡す形に変更。globalSetup はテスト用の別の番号のロックを専用の接続で取り、返す後片付け関数で解放・接続を閉じる。待つ時は「別の npm test が実行中のため、終わるまで待っています」を1回表示する。タイムアウトは付けていない（先の実行が終われば必ず取れる。プロセスが落ちても接続が切れればロックは解ける） |
| 提案1 PID 1 のゾンビ | 反映 | compose の `x-node` に `init: true`。PID 1 が `docker-init` になり、`npm test`・`lint` 後のゾンビは 0。`docker compose stop` は変更前 api 782ms／web 719ms・終了コード 143、変更後 api 753ms／web 732ms・終了コード 143 で変化なし |
| 提案2 パスワードの食い違い | 反映 | README の起動手順 1 に「作り直すと DB のボリュームと合わなくなる」を、「困った時」に「約2分待って unhealthy・『認証に失敗』→ `down -v` で作り直してシード」を追記 |
| 提案3 依存の変更時 | 反映 | README の起動手順 2 に「依存を追加・変更した時は先に `down`。止め忘れたら `restart api web`」を、「困った時」に「モジュールが見つからない → `restart api web`」を追記 |
| 提案4 root の持ち物 | 反映（README のみ） | 「必要なもの」に Windows／macOS の Docker Desktop を前提とする旨と理由を追記。`USER node` 化は行っていない |

## 変更したファイル
- `packages/api/src/db/advisory-lock.ts`（新規。ロックの番号と取得・解放）
- `packages/api/src/db/migrate.ts`（`runMigrations` をプール受け取り＋ロックに変更）
- `packages/api/src/db/migrate-cli.ts`、`packages/api/src/index.ts`（プールを渡す）
- `packages/api/src/test/global-setup.ts`（テスト実行全体のロックと後片付け関数）
- `docker-compose.yml`（`init: true`）
- `README.md`（提案2〜4、テストの同時実行時の表示）

## 実行したテスト・Lint と結果（すべて Docker 経由）
| コマンド | 結果 |
|---|---|
| api `npm test` | 9ファイル・140件 成功（S0-1-50 を含む） |
| api `npm test -w @scb/shared` | 3件 成功 |
| web `npm test` | 30件 成功 |
| api・web `npm run lint` | 終了コード0 |
| api・web `npm run typecheck` | 終了コード0（tester 報告の TS2345 は解消） |
| api `npm run db:migrate` | 終了コード0「マイグレーションを適用しました」 |
| `docker compose up -d --build --wait` | 終了コード0、health 200 `{"status":"ok","db":"ok"}` |

## S0-3-13（C-45）の実機確認
- 手順1: 単独実行 rc=0、6秒
- 手順2〜4: A rc=0（start=…216 end=…222）、B rc=0（start=…217 end=…227）。B のログに待ちの表示あり。両方 140件成功・FAIL 0。B の終了は A の終了の5秒後（単独の所要秒数とおおむね一致）
- 手順5（`down -v` 直後）: **未実施**。`docker compose down -v` が実行環境の権限判定で拒否されたため。空の DB へのマイグレーションの同時実行は S0-1-50（自動、一時 DB で3回）で確認済み。tester の動作確認フェーズで実施をお願いしたい

## 疑義・残課題
- ADR 0004 に「別々の実行もロックで直列にする」を追記する件（レビューの修正の方向性）は architect の担当のため未対応。オーケストレーターから依頼してほしい
- 開発用イメージを `node` ユーザーで動かす件（提案4の本来の修正）は、Linux ホストを対象にする時に再検討（バックログ候補）
- globalSetup のテスト用ロックは自動テストが無い（受入条件どおり手動の C-45 で確認）
