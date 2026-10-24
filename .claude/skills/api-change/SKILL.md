---
name: api-change
description: SCBつながりマップで API を追加・変更する時の仕様ファースト手順。spec/openapi.yaml の更新 → 型生成 → テスト → 実装 → 仕様との整合確認の順で進める。API のパス・リクエスト・レスポンス・エラーを変える時に使う。
---

# API 変更手順（仕様ファースト）

論理モデル（`spec/openapi.yaml`）が正本、実装は物理モデル。順番を崩さない。

1. **仕様を書く**（architect）
   - `spec/openapi.yaml` にパス・スキーマ・`example`・エラー応答（`{code,message}` と HTTP ステータス）を追加
   - 既存 API の破壊的変更なら ADR を `docs/decisions/` に残す
2. **型を生成する**
   - `docker compose exec api npm run gen:types` → `packages/shared` の差分を確認
3. **テストを書く**（tester モードA）
   - 正常系・異常系（400 / 403 / 404 / 409）を API 結合テストで。失敗を確認
4. **実装する**（developer）
   - ルートは生成型を使い、入力は zod で検証。テストをグリーンに
5. **整合を確認する**
   - 実装の応答が仕様どおりか（reviewer の観点2）。Web 側の呼び出しも生成型でコンパイルが通ること
6. **コミット**
   - 仕様・型・テスト・実装をまとめて1コミット: `feat(api): ...`
