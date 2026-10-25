# Sprint 0 テスト設計 R3 の反映（モードA）

- 状態: **テスト設計 確定（Sprint 0 R3）**
- 対象のレビュー: `docs/sprints/reports/sprint-0-test-R3.md`（要修正1件、提案5件）
- 方針: オーケストレーターの決定（全件採用）に従って反映した
- 実行: 実行環境がまだ無いため、テストは実行していない（指示どおり）。実装（`./db`、`./env`、`./app`、`./migrate`、`./health`、`./App`）がまだ無いため、実行すれば追加分を含めて全件が import の段階で失敗する見込み。実行環境ができた時点で、モードB で失敗の確認と結果の記録を行う

## 指摘への回答

| # | 重大度 | 回答 | 反映内容 | 変更したファイル |
|---|---|---|---|---|
| 1 | 要修正 | 反映 | `resolveTestDatabaseUrl` の拒否ケース（it.each）に3件を足した。(a) 問い合わせ文字列の中に `_test` がある `postgres://scb@db:5432/scb?application_name=x_test`、(b) DB 名の途中に `_test` がある `postgres://scb@db:5432/scb_test_old`、(c) DB 名が空の `postgres://scb@db:5432/`。どれも既存の拒否ケースと同じく「`TEST_DATABASE_URL` を含み、`postgres://` を含まない日本語のエラー」を確かめる。URL 全体の文字列で `_test` を探す実装（`includes`・`/_test(\?\|$)/`）は (a)(b) で失敗する | `packages/api/src/test/db.test.ts` |
| 2 | 提案 | 反映 | PORT の範囲の境界を足した。拒否: `'0'`・`'65536'`・`'3000.5'`・`'-1'`（PORT を含み、値を含まない日本語のエラー）。受理: `'1'`→1、`'65535'`→65535、`'8080'`→8080（数値型で、その値を返す）。値を含まないことの確認は、値が数字だけのため単純な部分一致にすると範囲の説明（例「1〜65535」の中の `1`、「3000」の中の `0`）で誤って失敗する。そのため「前後が数字・小数点・符号でない、独立した値として現れない」ことを正規表現で確かめる形にした（弱めてはいない。値そのものを出せば検知する） | `packages/api/src/env.test.ts` |
| 3 | 提案 | 反映 | (a) 503・`DB_UNAVAILABLE`・message が `'  '`（空白だけ）なら、既定の「データベースに接続できません」・`data-state=db-error`・補足あり。(b) 500・`INTERNAL_ERROR`・message が `''` なら「APIに接続できません」・`data-state=api-error`・補足あり・「確認中…」が消える。UI 仕様 §2 の共通ルール（前後の空白を除いて0文字は空）と「その他のエラー」の行に対応。受入条件 ID は UI 仕様が根拠に挙げる S0-1-38 を付けた | `packages/web/src/App.test.tsx` |
| 4 | 提案 | 反映（health 側の「ログが出ていること」の確認のみ反映しない） | app.test.ts: ログの集め方を関数 `collectLogs` にまとめ、文字列以外は `util.inspect(a, { depth: 5 })` で文字列にするよう変えた。`console.debug` を対象に加え、レビューの内容にあった `process.stderr.write` も集めるようにした。S0-1-43 のログのテストに `logged.length > 0` を足した（ADR 0005 は捕捉されない例外のログを出すと決めているため）。health.test.ts: 新しいテストを足した。`checkDb` が `postgres://` を含む例外（cause にも `postgres://` を含む ECONNREFUSED を持つ）を投げても、応答は既定の 503 本文で、本文にもログにも `postgres://` が出ないことを確かめる。集め方は app.test.ts と同じ。**health 側には `logged.length > 0` を入れていない。** 理由: ADR 0005 では health の例外をログに出すかどうかを決めていない（決めているのは「出すなら接続文字列やエラー詳細を含めない」だけ）。入れると、仕様に無い「ログを出す」ことを実装に強いることになる。オーケストレーターの決定の「health 側にも同じ確認を足す」は、レビューの修正方向（health では接続 URL が出ないことを確かめる）に沿って、この形で反映したと解釈した。ログを必須にする場合は ADR 0005 への追記が先に必要 | `packages/api/src/app.test.ts`、`packages/api/src/routes/health.test.ts` |
| 5 | 提案 | 反映 | `isConnectionError` の false 側に3件を足した。(a) A.cause=B・B.cause=A の循環（例外を投げず、A・B どちらから調べても false）、(b) 作った後の errors に自分自身を足した AggregateError（例外を投げず false。AggregateError は渡した配列を複製するため、作った後に push し、含まれていることも確かめる）、(c) `code:'57014'`・メッセージ `canceling statement due to statement timeout` の Error は false | `packages/api/src/db/migrate.test.ts` |
| 6 | 提案 | 反映 | 確認手順書の共通のルールに8項目めとして「`docker compose exec` には必ず `-T` を付ける（`docker compose run` も同じ）」と理由を足した。手順書内の `docker compose exec` 29か所をすべて `docker compose exec -T` に直し、C-36 の `docker compose run --rm --no-deps` も `docker compose run --rm -T --no-deps` に直した | `docs/sprints/sprint-0-checklist.md` |

注: 表の # 1 は要修正、# 2〜6 はレビューの提案1〜5に対応する。

## そのほかの変更
- 確認手順書の冒頭に「状態: テスト設計 確定（Sprint 0 R3）」の行を足した

## 追加したテスト（7か所、it.each の展開後は15件）
| ファイル | テスト名（先頭） | 件数 |
|---|---|---|
| db.test.ts | `S0-3: %s なら、TEST_DATABASE_URL を含み…（S0-3-12）` の it.each に3行追加 | 3 |
| env.test.ts | `S0-1: PORT が範囲外・整数でない値（%s）なら…（S0-1-40）` | 4 |
| env.test.ts | `S0-1: PORT が範囲内の整数（%s）なら、その数値を返す（S0-1-14・S0-1-40）` | 3 |
| App.test.tsx | `S0-1: 503（DB_UNAVAILABLE）で message が空白だけなら…（S0-1-38）` | 1 |
| App.test.tsx | `S0-1: 500（INTERNAL_ERROR）で message が空なら…（S0-1-38）` | 1 |
| health.test.ts | `S0-1: checkDbが接続 URL を含む例外を投げても…（S0-1-11）` | 1 |
| migrate.test.ts | 互いを cause に持つ循環／自分を含む AggregateError／57014 | 3 |

既存の S0-1-43 のログのテスト（app.test.ts）は、集め方を強めて `logged.length > 0` を足した（件数は変わらない）。テスト名はすべて `S0-[1-4]:` で始まり、確認手順書 C-23 の形を満たす。

## 受入条件 ↔ テストの対応（今回の変更分）
| 受入条件 | テスト | 状態 |
|---|---|---|
| S0-3-12 | db.test.ts の拒否 it.each（11行）・受理 it.each（2行） | カバー |
| S0-1-14・S0-1-40 | env.test.ts の PORT の各テスト（未指定・空文字・非数・範囲外4件・範囲内3件） | カバー |
| S0-1-38（自動側の補助） | App.test.tsx の空白だけ・INTERNAL_ERROR の空 message | カバー（手動の本体は C-34） |
| S0-1-43 | app.test.ts のログのテスト（出ていること＋接続 URL を含まないこと） | カバー |
| S0-1-11 | health.test.ts の例外時の 503 と、接続 URL を出さないテスト | カバー（手動の S0-1-35 の補助） |
| S0-1-32 | migrate.test.ts の false 側（循環2種・57014 を追加） | カバー |

ほかの受入条件の対応は R1・R2 の報告から変わらない。未カバーは無い。

## 仕様についての報告
- health の例外時にログを出すかどうかが ADR 0005 で決まっていない。決めるなら「出す（日本語メッセージと code のみ）」とし、health.test.ts にも `logged.length > 0` を足すのがよい（architect／オーケストレーターの判断事項）

## 関連ファイル
- C:\Users\kutsuna\Desktop\claude-work\scbplatform_v2\packages\api\src\test\db.test.ts
- C:\Users\kutsuna\Desktop\claude-work\scbplatform_v2\packages\api\src\env.test.ts
- C:\Users\kutsuna\Desktop\claude-work\scbplatform_v2\packages\api\src\app.test.ts
- C:\Users\kutsuna\Desktop\claude-work\scbplatform_v2\packages\api\src\routes\health.test.ts
- C:\Users\kutsuna\Desktop\claude-work\scbplatform_v2\packages\api\src\db\migrate.test.ts
- C:\Users\kutsuna\Desktop\claude-work\scbplatform_v2\packages\web\src\App.test.tsx
- C:\Users\kutsuna\Desktop\claude-work\scbplatform_v2\docs\sprints\sprint-0-checklist.md
