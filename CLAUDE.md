# SCB つながりマップ（scbplatform_v2）

人と人とのつながり（強さ・多さ・深さ）を、社会関係資本（思い・技術・活動）を元に可視化し、
つながりたい相手を探して申請・承認でつながる Web アプリ。社内・関係者向けデモ／機能レビュー用 MVP。

> このファイルは親ディレクトリの CLAUDE.md（Python/LangGraph 用テンプレート）より優先する。
> 本プロジェクトは TypeScript で、Router/Researcher/Writer エージェントは存在しない。

## 基本方針
- 応対・コードコメント・ドキュメント・コミットメッセージはすべて日本語
- アジャイル型：スプリント単位で「計画 → 設計 → 実装 → テスト → レビュー → 機能レビュー会」を回す
- 進め方は `/sprint` スキル（オーケストレーター）に従う。人の判断が必要なのは「スプリント計画の承認」と「機能レビュー会」の2点
- **3ラウンド精錬**: 設計・デザイン・テスト・開発・レビューの各フェーズは必ず3ラウンド（R1 作成 → R2 批評・改善 → R3 別観点で再批評・改善・確定）回して精度を上げる。詳細は `/sprint`
- 重要な決定は `docs/decisions/` に ADR として記録する

## 技術スタック
- DB: PostgreSQL 16
- API: Node.js 22 + Hono + Drizzle ORM + zod（`packages/api`）
- Web: React + Vite + Cytoscape.js（`packages/web`）、PC=3ペイン／スマホ=全画面グラフ＋下タブ＋詳細シート
- 共通型: `spec/openapi.yaml` から openapi-typescript で生成（`packages/shared`）
- テスト: Vitest（単体・API結合）、Playwright（E2E デモシナリオ）
- 実行環境: Docker Compose（db / api / web）

## 開発コマンド（すべて Docker 経由）
- 起動: `docker compose up -d --build`
- 停止: `docker compose down`（DB初期化は `docker compose down -v`）
- 初期データ投入: `docker compose exec api npm run db:seed`
- 型生成: `docker compose exec api npm run gen:types`
- テスト: `docker compose exec api npm test` / `docker compose exec web npm test`
- E2E: `docker compose exec web npm run test:e2e`
- Lint: `docker compose exec api npm run lint` / `docker compose exec web npm run lint`
- 画面: http://localhost:5173 ／ API: http://localhost:3000/api/v1

## 仕様ファースト（最重要ルール）
1. API を変える時は、まず `spec/openapi.yaml` を更新する（論理モデル）
2. 型を再生成し、API・Web の実装（物理モデル）を合わせる
3. 実装が仕様と食い違ったら、直すのは実装側。仕様を変える場合は architect が ADR を残す
- 手順は `/api-change` スキル参照

## ドメインルール
- 強さ = 2人のタグ集合の Jaccard 係数（0〜1、保存しない・都度計算）
- 多さ = 直接のつながり数（degree）
- 深さ = 自分からのホップ数（最大3、PostgreSQL 再帰CTE）
- `connections` は無向。常に `peer_a < peer_b` で保存
- 申請状態: `pending` / `accepted` / `declined` / `cancelled`。承認は1トランザクションで connections 作成
- 相互に申請中なら後発の申請で自動成立。自分宛・既接続・重複申請は 409、権限外操作は 403
- エラー応答は `{ code, message }` 形式

## エージェント体制と責務（`.claude/agents/`）
| エージェント | 責務 | 主に触るファイル |
|---|---|---|
| オーケストレーター（メインセッション＋`/sprint`） | 計画・割り振り・統合・人との窓口 | `docs/backlog.md`, `docs/sprints/` |
| `architect` | 設計・API仕様・データモデル・ADR | `spec/`, `docs/design/`, `docs/decisions/` |
| `ui-designer` | 画面設計・レスポンシブ・グラフ表現・デザイントークン | `docs/design/ui/`, `packages/web/src/styles/` |
| `tester` | 受入条件からテストを先に書く・実行・結果報告 | `**/*.test.ts(x)`, `e2e/` |
| `developer` | テストを通す実装（TDD） | `packages/*/src/`, `db/` |
| `reviewer` | 批評役。設計・UI・テスト・コードを観点別にレビュー（読み取り専用） | なし（指摘のみ） |

- サブエージェントは他のサブエージェントを呼べない。連携はオーケストレーターが成果物ファイル経由で行う
- 担当外のファイルを変更しない。必要ならオーケストレーターに差し戻す

## 禁止・注意
- 秘密情報（DBパスワード、Cookie署名鍵等）はハードコードせず `.env` から読む（`.env.example` のみコミット）
- 破壊的変更の前に既存テストがグリーンであることを確認
- コミットは Conventional Commits 形式・日本語（例: `feat(api): つながり申請APIを追加`）
- `.superpowers/` はコミットしない
