# SCB つながりマップ（scbplatform_v2）

人と人とのつながり（強さ・多さ・深さ）を、社会関係資本（思い・技術・活動）を元に可視化し、
つながりたい相手を探して申請・承認でつながる Web アプリ。社内・関係者向けデモ／機能レビュー用 MVP。

> このファイルは親ディレクトリの CLAUDE.md（Python/LangGraph 用テンプレート）より優先する。
> 本プロジェクトは TypeScript で、Router/Researcher/Writer エージェントは存在しない。

## 基本方針
- 応対・コードコメント・ドキュメント・コミットメッセージはすべて日本語
- アジャイル型：スプリント単位で「計画 → 設計 → 実装 → テスト → レビュー → 機能レビュー会」を回す
- 進め方は `/sprint` スキル（オーケストレーター）に従う。人の判断が必要なのは「スプリント計画の承認」と「機能レビュー会」の2点
- **3サイクル**: 設計→設計レビュー→デザイン→デザインレビュー→テスト設計→テスト設計レビュー→開発→コードレビュー→動作確認・デバッグ→総合レビューの一連の流れを1サイクルとし、3サイクル回す。サイクル1で作り、サイクル2・3は改善点・不備・考慮不足の洗い出しを中心に精度を上げる。詳細は `/sprint`
- **必須のレビューと確認**: 実装前に「設計レビュー」「デザインレビュー」「テスト設計レビュー」を行い、開発後は Docker で実際に起動して「動作確認とデバッグ」（正常系 → 異常系 → ゼロからの再現）を行う。テストがグリーンでも実機確認なしに完了としない
- 重要な決定は `docs/decisions/` に ADR として記録する

## 技術スタック
- DB: PostgreSQL 16
- API: Node.js 22 + Hono + Drizzle ORM + zod（`packages/api`）
- Web: React + Vite + Cytoscape.js（`packages/web`）、PC=3ペイン／スマホ=全画面グラフ＋下タブ＋詳細シート
- 共通型: `spec/openapi.yaml` から openapi-typescript で生成（`packages/shared`）
- テスト: Vitest（単体・API結合）、Playwright（E2E デモシナリオ）
- 実行環境: Docker Compose（db / api / web）

## 開発コマンド（すべて Docker 経由）
- 初回のみ: `sh scripts/init-env.sh`（`.env` を生成。値は表示されない）
- 起動: `docker compose up -d --build --wait`（api が healthy になるまで待つ）
- 停止: `docker compose down`（DB初期化は `docker compose down -v`）
- 初期データ投入: `docker compose exec api npm run db:seed`
- 型生成: `docker compose exec api npm run gen:types`
- テスト: `docker compose exec -T api npm test` / `docker compose exec -T web npm test` / `docker compose exec -T api npm test -w @scb/shared`
- 型チェック: `docker compose exec -T api npm run typecheck` / `docker compose exec -T web npm run typecheck` / `docker compose exec -T api npm run typecheck -w @scb/shared`
- E2E: Sprint 4 で追加予定（まだ無い）
- Lint: `docker compose exec -T api npm run lint` / `docker compose exec -T web npm run lint` / `docker compose exec -T api npm run lint -w @scb/shared`
- 画面: http://localhost:5173 ／ API: http://localhost:3000/api/v1

## 仕様ファースト（最重要ルール）
1. API を変える時は、まず `spec/openapi.yaml` を更新する（論理モデル）
2. 型を再生成し、API・Web の実装（物理モデル）を合わせる
3. 実装が仕様と食い違ったら、直すのは実装側。仕様を変える場合は architect が ADR を残す
- 手順は `/api-change` スキル参照
- DB も同じ考え方: 設計の正本は `docs/design/data-model.md`（architect が先に更新）。`packages/api/src/db/schema.ts` はマイグレーション生成の入力で、data-model.md に合わせて developer が直す

## ドメインルール
- 強さ = 2人のタグ集合の Jaccard 係数（0〜1、保存しない・都度計算）
- 多さ = 直接のつながり数（degree）
- 深さ = グラフのリングは「中心からのホップ数」（最大3、PostgreSQL 再帰CTE）。詳細ペインの「何次か・似ている度・共通の知人」は常に「ログイン中の自分から」（docs/design/network.md §5）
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
| `tester` | 受入条件からテストを先に書く・実行・実機での動作確認と不具合報告 | `**/*.test.ts(x)`, `e2e/`, `docs/sprints/img/` |
| `developer` | テストを通す実装（TDD）・不具合のデバッグと修正 | `packages/*/src/`, `db/`, `docker/`, `scripts/` |
| `reviewer` | 批評役。設計・UI・テスト・コードを観点別にレビュー（読み取り専用） | なし（指摘のみ） |

- サブエージェントは他のサブエージェントを呼べない。連携はオーケストレーターが成果物ファイル経由で行う
- 担当外のファイルを変更しない。必要ならオーケストレーターに差し戻す

## 禁止・注意
- 秘密情報（DBパスワード、Cookie署名鍵等）はハードコードせず `.env` から読む（`.env.example` は値を空欄にしてコミット）
- 認証情報らしき値（password / secret / token / key の後ろに8文字以上の値、パスワード入りの接続URL）を、コード・ドキュメント・テスト・プロンプトに書かない。ダミー値も同様。キー名と「どこで値を作るか」だけを書く
- `.env` は AI が読まない・書かない。値は人または `scripts/init-env.sh` が生成する
- 社内セキュリティフック（`Check-InputSecurity.ps1`、生成AIの利用ガイドライン第4条）でブロックされたら、迂回せず作業を止め、ブロックされたファイル名をオーケストレーターに報告する
- 社内フック（`Check-PromptGuideline.ps1` と `Check-InputSecurity.ps1`）は、プロンプト・ファイル・コマンドの文字列を検査し、英単語の一部に秘密保持契約の英字略語（N・D・A の3文字を続けた綴り、大文字小文字を問わない）が含まれるだけで止めることがある。そのため:
  - ファイル名・ブランチ名・識別子・文書・コマンドに、その3文字が続く英単語（「基盤」「標準」「予定表」「境界」「必須」「基本」などを意味する一般的な英単語に多い）を使わない。日本語か別の英単語で書く。このファイル自体にもその綴りを書かない
  - サブエージェントは報告の全文を `docs/sprints/reports/` のファイルに書き、返答は3行以内の要約（件数・結論・報告ファイルのパス）だけにする
  - 止められたら言い換えて送り直さず、オーケストレーターに報告する
- 秘密用のキー名（`SESSION_SECRET` など）を扱うコード・文書は、キー名の直後に `:` や `=` と8文字以上の値・式が続かない書き方にする（例: キー名は配列や定数でまとめて持ち、検証式は別の行で組み立てる）。読めなくなったファイルを、この書き方に作り直すことはユーザー承認済み（2026-10-24）。作り直した後は Read で読めることを確かめる
- `package-lock.json` は npm が生成し、依存パッケージ名に上記の綴りを含むため、Read で開かない（必要なら `grep -c` で件数だけ確かめる）
- 環境変数の雛形ファイル（`.env.example`）は AI の権限設定で作成・編集が拒否される。キーの追加・変更は人に依頼する
- 破壊的変更の前に既存テストがグリーンであることを確認
- コミットは Conventional Commits 形式・日本語（例: `feat(api): つながり申請APIを追加`）
- `.superpowers/` はコミットしない
