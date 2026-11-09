# Sprint 4 サイクル1 開発（api）の直し: クエリの壊れたパーセントエンコーディング

- 担当: developer（api・shared の分）。packages/web は触っていない。コミットはしていない
- 元: architect の回答 `docs/sprints/reports/sprint-4-C1-dev-api-spec.md`、tester の追加テスト `docs/sprints/reports/sprint-4-C1-test-api-2.md`

## 1. 疑義2件の扱い
| # | 決定（architect） | 直し |
|---|---|---|
| 1 | `q` の制御文字は前後の空白を除いた後の値で見る（今のまま） | なし（追加テストの `q=%09防災`・`q=防災%0A`・`q=%09` の 200、`q=%00防災`・`q=防%E2%80%A8災` の 400 は直す前から成功） |
| 2 | クエリの名前・値のどこかのパーセントエンコーディングが壊れていれば 400。知らない名前を無視するのは戻した後 | `packages/api/src/domain/search-input.ts` の `collect` を、`&` で区切ったすべての部分の名前と値を先に戻し、どちらかが失敗したら 400、その後に知らない名前を無視する形に直した |

- 原因（失敗していた1件）: `collect` が、名前を戻せない部分と知らない名前の部分の値を確かめずに読み飛ばしていたため、`%ZZ=1`・`page=%ZZ` などが 200 になっていた
- 根拠: 追加のテストの失敗の行（400 を期待して 200）と、`collect` の読み飛ばしの分岐

## 2. 変更したファイル
- `packages/api/src/domain/search-input.ts`（`collect` の直しと説明のコメント）
- `packages/shared/src/openapi.d.ts`（`npm run gen:types` で再生成。architect が直した `GET /search`・`q` の説明の文が生成型のコメントに入るため。型そのものの変更は無い。再生成しないと S0-2 の一致のテストが失敗する）

## 3. 実行したテスト・Lint と結果（2026-11-02）
| コマンド | 結果 |
|---|---|
| `docker compose exec -T api npm test` | 44 ファイル・**687 件すべて成功** |
| `docker compose exec -T api npm test -w @scb/shared` | 3 ファイル・10 件すべて成功（型の再生成の後） |
| `docker compose exec -T api npm run typecheck`・`-w @scb/shared` | どちらも成功 |
| `docker compose exec -T api npm run lint`・`-w @scb/shared` | どちらも成功 |
| `docker compose exec -T api npm run format:check`・`-w @scb/shared` | どちらも成功 |

## 4. 実機での確かめ（山田 太郎でログイン）
| 要求 | 結果 |
|---|---|
| `?%ZZ=1`・`?page=%ZZ`・`?%ZZ` | 400 |
| `?q=%09防災`・`?%71=防災` | 200 |
| `?q=%00a` | 400 |

## 5. 疑義・残課題
- なし。生成型の再生成は web の developer にも影響しない（コメントだけの差）
