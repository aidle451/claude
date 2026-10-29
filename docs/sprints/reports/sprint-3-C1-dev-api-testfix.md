# Sprint 3 サイクル1 API のテストの直し（PG-6-04 の読み替え）

## 1. 何をしたか
- 対象: `packages/api/src/routes/network-groups.test.ts` の1件だけ（ほかのファイルは触っていない）
- 旧: 「PG-6: 同じ name の2グループ（DB に直接入れる。id の大きい方を先に入れる）は id の文字列順（PG-6-04）」
  - Sprint 3 の名前の一意のインデックス（`peer_groups_name_key_uq`）で2つ目の insert が 23505 になり失敗していた（`sprint-3-C1-dev-api.md` §4 の 1）
- 新: 「PG-6: name が違う2グループ（DB に直接入れる。id の小さい方を先に入れ、name の順は id の順と逆）は name の順（PG-6-04。Sprint 3 で置き換え）」
  - `sprint-3.md`「Sprint 0〜2 の受入条件の読み替え」の先頭の置き換えの行に合わせた
  - id 小 `aaaaaaaa-…` に「名前の順で後の会」、id 大 `bbbbbbbb-…` に「名前の順で先の会」を付け、id 小 → id 大の順に入れる
  - 期待: `groups` の id が [id 大, id 小]（name の順）。id の順・入れた順のどちらで並べても失敗するので、name で並べていることを見分けられる
  - 前提の確かめとして、2つの名前の文字コード順（「先」U+5148 < 「後」U+5F8C）をテスト内で `cmp` で確かめている
  - 並びの第2キー id は、同じテストファイルの「どの中心・どの depth でも groups は name → id の順」のテストで並びの式として残っている。同じ名前が 23505 になることは FB2-1-05（`schema-groups.test.ts` 側）で確かめる

## 2. 実行コマンドと結果
| コマンド | 結果 |
|---|---|
| `docker compose exec -T api npm test` | テストファイル 41 成功／41、テスト 638 成功／638、失敗 0 |
| `docker compose exec -T api npx prettier --check src/routes/network-groups.test.ts` | 整形どおり |
| `docker compose exec -T api npx eslint src/routes/network-groups.test.ts` | 指摘なし |
| `docker compose exec -T api npm run typecheck` | エラーなし |

- 前回（開発の報告 §4）からの差分: 失敗していた PG-6-04 の同名のテストが、置き換えたテストとして成功に回復。新たな失敗なし
- 標準エラーに出る「データベースに接続できないため 503 を返しました」は、DB 接続エラーを意図的に起こすテストの出力で、失敗ではない

## 3. 受入条件 ↔ テストの対応
| 受入条件 | テスト | 状態 |
|---|---|---|
| PG-6-04（読み替え: name が違う2グループは name の順） | 上記の新しいテスト | 成功 |
| PG-6-04（name → id の並びの式・group の id → peer の id） | 「G+ のどの中心・どの depth でも…」「固定の期待値…」「id の順と name の順が逆の2人…」 | 成功（変更なし） |
| FB2-1-05（同じ名前は一意の違反） | 既存の FB2-1-05 のテスト | 成功（変更なし） |
