# Sprint 2 サイクル1 動作確認の要修正（テスト側）の修正報告

対象: `sprint-2-C1-check.md` §9.8 の要修正1・要修正2。変えたのはテストのファイルだけ（実装コードは変えていない）。コミットはしていない。

## 1. 要修正1: T2-2-03 テストの補助の名前の重複

### 直したこと
| ファイル | 変更 |
|---|---|
| `packages/api/src/http/read-body.test.ts` | ローカルの `brokenAfterFirstChunk`（`ReadableStream` を返す）を `streamFailingAfter` に改名（C3 コードレビューの指摘） |
| `packages/api/src/db/schema-groups.test.ts` | ローカルの `insertGroup` を `insertGroupRow` に、ローカルの `insertPeer` を `insertMemberPeer` に改名（共通の補助 `test/graph-g.ts` と同じ名前・違う引数だった） |
| `packages/api/src/db/schema.test.ts` | ローカルの `insertPeer` を `insertPeerRow` に改名（同上） |
| `packages/api/src/app.test.ts` | ローカルの `collectLogs` は `test/app-helpers.ts` の `collectLogs` と中身が同じ写しだったので、ローカルを消して共通の方を読む |
| `packages/web/src/screens/MainScreen.test.tsx` | ローカルの `settle`（act なし）を `waitShortly` に改名（共通の `test/groups-screen.ts` の `settle` は act あり・引数あり。中身が違うので置き換えではなく改名） |

- 報告で挙がった2つ（`brokenAfterFirstChunk`・`insertGroup`）に加え、同じ種類（共通の補助と同じ名前のローカル関数）を全体から探して直した。探し方: `src/test/` が書き出す関数・定数の名前ごとに、`src/test/` 以外の定義を `git grep` で探した
- 確かめ（`git grep -n --untracked -E "(function|const|let) <名前>\b" -- packages`）: `brokenAfterFirstChunk`・`insertGroup`・`collectLogs`・`insertPeer`・`settle` は共通の補助の1か所だけ。新しい名前（`streamFailingAfter`・`insertGroupRow`・`insertPeerRow`・`insertMemberPeer`・`waitShortly`）もそれぞれ1か所だけ
- 残したもの（重複ではない、または対象外と判断）:
  - `src/test/` の書き出しと同じ名前の別物: `MSG`（api の `app-helpers.ts` と web の `peer-group/form.test.ts`。パッケージが違う）、`NAME`・`PATH`（web の `fixtures.ts` と api のテストの定数。パッケージが違う）、`created`（web の `cy-registry.ts` の配列と `notifications/view.test.ts` の作る関数。種類が違う）、`UNREACHABLE_MESSAGE`（テストの期待値として意図して別に持つ。§9.7 C2-T21 で合格済み）、`detailStatus`・`apiError`（片方が実装コード）
  - ローカル同士の同じ名前（`openMain`・`expectClose`・`app` など。共通の補助は無い）。C3 コードレビューの失敗シナリオ（共通の補助のつもりで写す）に当たらないので今回は対象外。まとめて共通にするかは C2 テスト設計で検討したい

## 2. 要修正2: S0-1-50 の後片付けがときどき10秒を超える

### なぜ遅いか（実測）
- 全件の実行中に `pg_stat_activity` を見ると、`DROP DATABASE … WITH (FORCE)` は待機 `IPC / CheckpointDone`（チェックポイントの完了待ち）で止まっていた
- `DROP DATABASE` は PostgreSQL の中で即時のチェックポイントを要求して完了を待つ。チェックポイントは DB サーバー全体の書き込みをディスクに同期する
- DB のログ（PostgreSQL 16 は既定でチェックポイントを記録する）: 全件の途中で最初の `DROP` のチェックポイントが `sync files=15011, sync=9.378 s`。続く `DROP` は `sync files=2, total=0.015 s`
- 同期するファイルの出どころ: テスト用 DB の `reset`（業務10テーブルの `TRUNCATE … CASCADE`）。手で測ると、`TRUNCATE` 1回で `sync files=53`、同じ表の `DELETE` なら 1。全件の実行で `reset` が数百回走り、その同期待ちを、次のチェックポイントで最初に払うのが S0-1-50 の `DROP` だった
- 「並列の負荷」説（§9.8 の原因の当たり）は外れ。api は `fileParallelism: false` で直列。Sprint 2 でテストと業務テーブル（5 から 10）が増え、`reset` 1回のファイル数と回数が増えたことが表に出た理由
- 待機していない時は `CREATE DATABASE` 55ms、`DROP DATABASE` 33ms

### 直したこと（`packages/api/src/db/migrate.test.ts`）
- `beforeAll` で管理用の接続を作り、`CHECKPOINT` を1回実行する（上限 120 秒を明示）。前のファイルが積んだ同期待ちをここで先に払うので、本体と後片付けの `DROP` は速くなる。DB の設定は変えない
- 各回の終わりに、接続を閉じて一時データベースを本体の中で消す（本体の上限 60 秒の内側）。最後に `pg_database` を見て、この実行の一時データベースが残っていないことを確かめる（確かめることを1つ増やした。弱めてはいない）
- `afterEach` は本体が途中で失敗した時の後片付けだけにして、上限 60 秒を明示
- テストの中身（2つ同時に適用して両方成功・履歴が1回分・`peers` がある、を3回）は変えていない

### 根本の対策の提案（architect・オーケストレーター向け。今回は変えていない）
- 同期待ちのもとは `reset` の `TRUNCATE` で、実行のたびに増える（下の6回の測定で最大 30429 ファイル・26.2 秒）。今回の修正はその支払いを上限 120 秒の中に移しただけなので、テストが倍に増えるとまた足りなくなるおそれがある
- `reset` を `DELETE`（外部キーはすべて `ON DELETE CASCADE` なので、子から順に1トランザクションで消せる）に変えると、1回の同期ファイルが 53 から 1 程度になり、全体も軽くなる見込み。ただし設計の正本 `docs/design/data-model.md` §3（テスト用ヘルパーの行）と ADR 0004 が「reset は `TRUNCATE ... CASCADE`」と定めているため、tester の判断では変えなかった。採るなら architect が設計を直してから、tester が `src/test/db.ts` を直す

## 3. 実行したコマンドと結果
| コマンド | 結果 |
|---|---|
| `docker compose exec -T api npx vitest run src/db/migrate.test.ts` | 26 件成功（7.4 秒） |
| `docker compose exec -T api npm test` を6回続けて | 6回とも 31 ファイル 462 件成功・終了コード0。毎回、後の一時データベースの残り 0 件 |
| `docker compose exec -T web npm test` | 37 ファイル 575 件成功 |
| `docker compose exec -T api npm test -w @scb/shared` | 2 ファイル 7 件成功 |
| lint 3つ（api・web・shared） | どれも終了コード0 |
| typecheck 3つ | どれも終了コード0 |
| format:check 3つ | どれも終了コード0 |

api 全件6回の詳細（このファイルの所要時間は、前で積まれた同期待ちの量で変わる）:

| 回 | 全体 | `migrate.test.ts` | 残った一時データベース |
|---|---|---|---|
| 1 | 309.2 秒 | 21.5 秒 | 0 |
| 2 | 139.9 秒 | 2.3 秒 | 0 |
| 3 | 145.6 秒 | 20.0 秒 | 0 |
| 4 | 140.4 秒 | 1.5 秒 | 0 |
| 5 | 104.9 秒 | 7.6 秒 | 0 |
| 6 | 87.3 秒 | 1.6 秒 | 0 |

- この間の DB のログのチェックポイントのうち重いもの: `sync files=30429 total=26.2 s`、`30100 / 18.6 s`、`14919 / 17.8 s`、`30103 / 6.1 s`。修正前なら `afterEach` の 10 秒を何度も超えていた量で、今回は `beforeAll` の 120 秒の中で払えた
- 1回目の全体が長いのは、裏で web のテストと lint・typecheck を同時に流したため（負荷をかけた状態でも成功）
- DB のログの ERROR 行はどれも制約のテストが意図して起こしたもの（検査制約・外部キー・一意制約の違反、「テストのための失敗」）。api のログにエラーなし
- 前回（§9.7 のモードB）からの差分: api の S0-1-50 が「5回中3回失敗」から「6回中0回失敗」に回復。新たに失敗したテストは無し

## 4. 受入条件とテストの対応
| 受入条件 | 確かめ方 | 結果 |
|---|---|---|
| T2-2-03（手動） | §1 の `git grep`。確かめた名前: `brokenAfterFirstChunk`・`insertGroup`・`collectLogs`・`insertPeer`・`settle`・`insertInterfaces`・`countRows`・`openPeopleList`・`selectFromList` | 共通の補助と同じ名前のローカル定義なし |
| S0-1-50 | `migrate.test.ts` の同時実行のテスト | 単体・全件6回とも成功 |

## 5. 変えたファイル
- `packages/api/src/app.test.ts`
- `packages/api/src/db/migrate.test.ts`
- `packages/api/src/db/schema-groups.test.ts`
- `packages/api/src/db/schema.test.ts`
- `packages/api/src/http/read-body.test.ts`
- `packages/web/src/screens/MainScreen.test.tsx`

社内フックに止められたことは無かった。
