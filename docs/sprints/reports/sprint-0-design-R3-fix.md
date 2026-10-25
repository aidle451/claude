# Sprint 0 設計 R3 改善・確定 報告（architect）

- 対象: reviewer の R3 報告 `docs/sprints/reports/sprint-0-design-R3.md`（16件）と、オーケストレーターの決定1〜16
- 結論: 16件中16件を反映し、設計を確定した。ADR 0001〜0006 の状態を「承認済み（2026-10-24）」にした
- `.env` は読んでいない。社内フックでのブロックは無かった

## 1. 指摘ごとの回答
| # | 種別 | 回答 | 内容 | 反映先 |
|---|---|---|---|---|
| 1 | 要修正 | 反映 | api の `vitest.config.ts` で `fileParallelism: false` とし、DB を使うテストファイルを直列で実行する。ワーカーごとの DB 分割は YAGNI として採らない | ADR 0004「テスト」、data-model §3（「テストの並列実行」行を追加）、S0-3-08 の前提 |
| 2 | 要修正 | 反映 | `apiGet` は、fetch の reject（status 0）と、非2xx で本文が `Error` 形式でない場合（空・テキスト・HTML・JSON だが code/message が文字列でない）を `ApiClientError`（code `API_UNREACHABLE`、message「APIに接続できません」）にする。`API_UNREACHABLE` は Web 内部のコードなので openapi には載せない | ADR 0005「Web 側で API に届かない場合」、S0-1-23（改訂）、S0-1-36・S0-1-37（自動）、S0-1-38（手動: api 停止→再読み込み） |
| 3 | 要修正 | 反映（案 b） | `PORT` は compose の `environment` で 3000 に固定し、`.env` のキーから外す（キーは6つ）。`loadEnv` は未設定・空文字なら 3000、1〜65535 の整数でない値は `PORT` を含む日本語エラー（値は含めない） | ADR 0006、S0-1-03・S0-1-04（改訂）、S0-1-39・S0-1-40（追加） |
| 4 | 要修正 | 反映 | 期待結果を「`init-env.sh` を含む日本語の案内」に緩めた（`scripts/` の有無は問わない）。ADR 0006 にもメッセージの書き方を追記 | S0-1-18、ADR 0006 |
| 5 | 要修正 | 反映 | 起動コマンドを `npm start` にした。`working_dir` が `/app/packages/api` なので api のワークスペースで動く。あわせて URL を `-e` で渡すのをやめ、`-e PGPASSWORD=x` だけで認証失敗を起こす形にした（compose の URL にはパスワードが無いため） | S0-1-34 |
| 6 | 要修正 | 反映 | 部分ユニークを `(LEAST(from_peer_id, to_peer_id), GREATEST(from_peer_id, to_peer_id)) WHERE status='pending'` に変更。不変条件「2人の間の pending は向きを問わず最大1件」を明記。同時の相互申請で一意制約違反（23505）になった場合の扱いを Sprint 3 への申し送りとして記載 | data-model §2.4、S0-4-25（追加）、S0-4-03（逆向きの declined は可を追記） |
| 7 | 提案 | 反映 | 純関数 `resolveTestDatabaseUrl(source)` で接続先を決める。未設定・空文字・URL として解析できない・DB 名が `_test` で終わらない・`DATABASE_URL` と同じ、のいずれかで日本語エラー | ADR 0004・0006、data-model §0・§3、S0-3-10（前提の説明）、S0-3-12（追加） |
| 8 | 提案 | 反映 | 接続 URL は `postgres://${POSTGRES_USER}@db:5432/scb`（と `scb_test`）でパスワードを含めない。パスワードは `PGPASSWORD` で別に渡す | ADR 0006、data-model §0、S0-1-28、S0-1-34 |
| 9 | 提案 | 反映 | 接続タイムアウトはプール取得待ちとクライアント接続の2種類の文言を両方判定。`57P01` と「Connection terminated unexpectedly」も true（再試行） | ADR 0004、data-model §3、S0-1-30（改訂）、S0-1-41（追加） |
| 10 | 提案 | 反映 | `notFound` は 404 `NOT_FOUND`「指定されたAPIは存在しません」、`onError` は 500 `INTERNAL_ERROR`「サーバーでエラーが発生しました」（例外の詳細は含めない）。openapi の `info.description` に全パス共通の振る舞いとして記載 | spec/openapi.yaml、ADR 0005、S0-1-42・S0-1-43（追加） |
| 11 | 提案 | 反映 | `buildSeedData` がピア・タグの uuid も固定シードの乱数から作る（バージョン4の正規形）。`seed` はその id で insert する。申請の id は `gen_random_uuid()` のまま | data-model §4.1・§4.4、S0-4-13・S0-4-16（改訂）、S0-4-26（追加） |
| 12 | 提案 | 反映 | 受入条件の共通ルールに「終了コードと `grep -c` の件数は別の実行で確かめる」を追加。該当の条件を (1)(2)(3) の手順に分けた | sprint-0.md 受入条件の冒頭、S0-1-34、S0-3-09、S0-3-10 |
| 13 | 提案 | 反映 | `eslint src --max-warnings 0` とし、終了コード0＝警告0件とした | S0-3-01 |
| 14 | 提案 | 反映 | compose の `working_dir`（api: `/app/packages/api`、web: `/app/packages/web`）を記載 | ADR 0002 |
| 15 | 提案 | 反映 | 純関数 `makeCheckDb(deps: { isMigrated: () => boolean; ping: () => Promise<void> })` を定義。未完了なら ping を呼ばず false、ping が例外なら false、両方満たせば true | ADR 0005、S0-1-44（追加） |
| 16 | 提案 | 反映 | S0-1-19 の前提を「停止済み（`docker compose down`）」にし、期待結果を「どのサービスも起動しない」に変更。ADR 0001〜0006 を承認済みに。README に Compose の最低バージョンを書く旨と S0-1-05 での確認を ADR 0002 に記載 | S0-1-19、S0-1-05、ADR 0001〜0006、ADR 0002 |

- 指摘16 の「実装計画の文言のずれ」（Task 4 Step 3、Task 5 の佐藤 花子）は、新しい計画ファイルでは既に直っていることを確認した（Task 4 Step 3 は認証失敗 28P01 を含む、Task 5 は「状態を問わず」）

## 2. 変更したファイル
- `docs/sprints/sprint-0.md`（受入条件、Review Focus 対応表、デモ対応表、精錬ログ、進捗ログ、設計レビュー R3 の回答表）
- `docs/design/data-model.md`（§0 接続 URL とテスト DB 名、§2.4 部分ユニークと不変条件・Sprint 3 申し送り、§3 接続不可の判定・テスト DB の判定・並列実行、§4.1・§4.4 決定的な uuid）
- `spec/openapi.yaml`（`info.description` に 404/500 の共通振る舞い、`Error.code` の説明）
- `docs/decisions/0001-仕様ファーストの型生成をテストで強制する.md`（状態のみ）
- `docs/decisions/0002-node_modulesを名前付きボリュームに分離する.md`（状態、`working_dir`、Compose の最低バージョン）
- `docs/decisions/0003-改行コードをLFに固定する.md`（状態のみ）
- `docs/decisions/0004-マイグレーションの生成と適用方式.md`（状態、再試行の判定、テスト DB の判定、直列実行）
- `docs/decisions/0005-ヘルスチェックとDB停止時の503応答.md`（状態、`makeCheckDb`、404/500、`API_UNREACHABLE`）
- `docs/decisions/0006-秘密情報と.envの扱い.md`（状態、キー6つ、`PGPASSWORD`、`PORT` の固定と `loadEnv` の扱い、必須変数のメッセージ）

## 3. 追加・変更した API
- `GET /api/v1/health`: 変更なし
- 全パス共通: 未定義のパスは 404 `{code:"NOT_FOUND"}`、想定外の例外は 500 `{code:"INTERNAL_ERROR"}`（`info.description` に記載。個別パスの responses には書かない）

## 4. 追加・変更した受入条件
- 追加（自動）: S0-1-36, S0-1-37, S0-1-39, S0-1-40, S0-1-41, S0-1-42, S0-1-43, S0-1-44, S0-3-12, S0-4-25, S0-4-26
- 追加（手動）: S0-1-38
- 変更: S0-1-03, S0-1-04, S0-1-05, S0-1-18, S0-1-19, S0-1-23, S0-1-28, S0-1-30, S0-1-34, S0-3-01, S0-3-08, S0-3-09, S0-3-10, S0-4-03, S0-4-13, S0-4-16、受入条件の共通ルール（終了コードと件数の分離）

## 5. 未決事項・オーケストレーターへの依頼
1. 実装計画（オーケストレーター担当）に、次のテスト名・インターフェースが無い。追記をお願いしたい
   - Task 4: `resolveTestDatabaseUrl(source: Record<string, string | undefined>): string`（`packages/api/src/test/db.ts`）とテスト（S0-3-12）、逆向き pending の拒否のテスト（S0-4-25）、`isConnectionError` の 57P01・接続断のテスト（S0-1-41）
   - Task 5: `SeedPeer`・`SeedTag` が `id` を持つこと、id の形式のテスト（S0-4-26）
2. `working_dir` を `/app/packages/api` にしたとき、`docker compose exec api npm test -w @scb/shared`（S0-2-02、Task 7 Step 1）がワークスペースのルートを検出して動くかは、導入した npm の版で developer が確認する必要がある。動かない場合は `npm test --prefix ../shared` などに置き換え、受入条件も合わせて直す
3. compose の `PGPASSWORD`・`POSTGRES_PASSWORD` を `${...}` の参照で書く行が、社内フックの判定に当たらないかは実物で確かめる必要がある（ADR 0006 の方針どおり、当たった場合は迂回せず報告してもらう）
4. Docker Compose の最低バージョンの値は未定。developer が実機で確認して README に書く（ADR 0002）
5. 設計書 §3.5 のステータス一覧に 503（R2 から）と、共通の 404/500 の `Error` 形式を加えるかはオーケストレーターの判断
6. Sprint 3 への申し送り: 同時の相互申請で部分ユニーク違反（23505）になった場合、自動成立をやり直すか 409 にするかを Sprint 3 の設計で決める（data-model §2.4）
