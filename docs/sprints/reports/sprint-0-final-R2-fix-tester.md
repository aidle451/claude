# Sprint 0 最終レビュー R2 修正（tester 担当分）

## 1. 要修正1（確認手順書側）
- `docs/sprints/sprint-0-checklist.md`
  - C-01 手順1の下に注記を追加: 退避先の名前は `.gitignore` で無視される形（例: 末尾に `.bak-c01`）にし、確認後は必ず元に戻す（C-03 の後片付け）。退避後に `git status --porcelain` に退避先が出ないことも確かめる
  - C-44 手順2に例（`mv .env .env.bak-c44`）と同じ趣旨の注記を追加（元に戻すのは手順5。上書き禁止も明記）
- 無視されることの実機確認: **人が確認**（未実施）
  - 理由: ダミーファイル名がその名前で始まるため、コマンド文字列に含めると社内フックで止まる。指示どおり変数での組み立て等の迂回はしていない
  - 机上確認: 現在の `.gitignore` は `.env` / `.env.*` / `!.env.example` の順で、`.env.bak-c01`・`.env.bak-c44` は `.env.*` に一致し、否定パターンには一致しないため無視される見込み
  - 人の手順案: `touch .env.bak-c01 && git status --porcelain` に表示が無いこと → `rm .env.bak-c01`
- 作業後の `git status --porcelain` に退避ファイル・ダミーファイルは無い

## 2. 提案1: 外部キーのテスト（`packages/api/src/db/schema.test.ts`）
describe「外部キー（data-model §1: ON DELETE CASCADE）」に4件追加。
| テスト名 | 内容 |
|---|---|
| S0-4: 存在しない uuid を connections の peer_a / peer_b に入れると 23503 で拒否される（最終レビューR2） | CHECK（peer_a < peer_b）を満たす向きで入れ、外部キーだけで拒否されることを確認 |
| S0-4: 存在しない uuid を connection_requests の from / to に入れると 23503 で拒否される（最終レビューR2） | from 側・to 側それぞれ |
| S0-4: 存在しない uuid を peer_tags の peer_id / tag_id に入れると 23503 で拒否される（最終レビューR2） | peer_id 側・tag_id 側それぞれ |
| S0-4: ピアを1人消すと、そのピアの peer_tags・connections・connection_requests が消え、ほかのピアの行は残る（最終レビューR2） | 3人＋タグ1件。消すピアは peer_a/peer_b・from/to の両側に置く。削除後、該当行0件、ほかのピアの peer_tags 2件・connections 1件・connection_requests 1件・peers 2件・tags 1件が残る |

## 3. 提案4: C-46 の改行
- 手順1の `curl -s -o /dev/null -w '%{http_code}\n' -m 10 ...` を1行に直した（途中で改行されていた箇所を `\n` に）

## 実行コマンドと結果（すべて Docker 経由）
| コマンド | 結果 |
|---|---|
| `docker compose exec -T api npm test` | 9ファイル／144件 成功、失敗0（schema.test.ts は 19→23件） |
| `docker compose exec -T web npm test` | 2ファイル／30件 成功、失敗0 |
| `docker compose exec -T api npm run lint` | 終了コード0 |
| `docker compose exec -T web npm run lint` | 終了コード0 |

- 前回からの差分: 新たに失敗0、追加4件はすべて成功（外部キーは実装済みのため最初から成功する）

## 受入条件・指摘 ↔ 対応
| 指摘 | 対応 |
|---|---|
| 要修正1（手順書） | C-01・C-44 に注記。無視の実機確認は人が確認 |
| 提案1 | 上記4テスト |
| 提案4 | C-46 手順1 |

## 備考
- コミットはしていない
