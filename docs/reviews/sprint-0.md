# Sprint 0 機能レビュー会：開発基盤

- 日付: 2026-10-24
- ブランチ: `sprint/0`（main へは未取り込み）
- 画面: http://localhost:5173 ／ API: http://localhost:3000/api/v1/health

## スプリントゴールと達成状況
**ゴール**: `docker compose up` だけで db / api / web が起動し、仕様→型生成・テスト・Lint・ダミーデータ投入が Docker 内で行える。

| ID | ストーリー | 状況 |
|---|---|---|
| S0-1 | `docker compose up` だけで環境が立ち上がる | 完了 |
| S0-2 | 仕様から型を生成できる | 完了 |
| S0-3 | テスト・Lint を Docker 内で実行できる | 完了 |
| S0-4 | ダミーデータを投入できる | 完了 |

- 自動テスト 177件（api 144・shared 3・web 30）、Lint・型チェックはすべて成功
- 動作確認 3ラウンド（正常系 → 異常系 → ゼロからの再現）で見つけた不具合 3件（アイコン／Vite の変更検知、テスト DB の案内、README の Git Bash）はすべて修正済み
- 設計・デザイン・テスト設計・開発・動作確認・最終レビューの各フェーズを3ラウンドずつ実施（記録: `docs/sprints/sprint-0.md` の精錬ログ、詳細: `docs/sprints/reports/`）

## デモ手順
| # | 操作 | 見えること |
|---|---|---|
| 1 | （初回のみ）`sh scripts/init-env.sh` → `docker compose up -d --build --wait` | 生成した値は表示されない。約20秒で db / api / web が healthy |
| 2 | `docker compose exec -T api npm run db:seed` | 「ピア: 50人／タグ: 30個／ピアのタグ: 208件／つながり: 103本／承認待ちの申請: 3件」。何度実行しても同じ |
| 3 | http://localhost:5173 を PC とスマホ幅で開く | ヘッダーに「SCB つながりマップ」「デモモード」、本文に「接続OK」 |
| 4 | `docker compose stop db` → 画面を再読み込み | 「データベースに接続できません」＋補足文（赤）。`docker compose start db` で「接続OK」に戻る |
| 5 | `docker compose pause db` → 再読み込み | 約2秒で「データベースに接続できません」（「確認中…」のまま止まらない）。`unpause` で戻る |
| 6 | `docker compose stop api` → 再読み込み | 約5秒で「APIに接続できません」。`docker compose start api` で戻る |
| 7 | `spec/openapi.yaml` の Health に項目を足して `docker compose exec -T api npm test -w @scb/shared` | 「型の再生成忘れ」をテストが検知して失敗（確認後は元に戻す） |
| 8 | `docker compose exec -T api npm test`／`web npm test`／Lint／型チェック | すべて成功 |

### 画面
| 状態 | PC（1280px） | スマホ（375px） |
|---|---|---|
| 接続OK | ![](img/sprint-0-from-zero-pc.png) | ![](img/sprint-0-from-zero-sp.png) |
| DB に接続できない | ![](img/sprint-0-db-error-pc.png) | ![](img/sprint-0-db-error-sp.png) |
| 復帰後 | ![](img/sprint-0-db-recover-pc.png) | ![](img/sprint-0-db-recover-sp.png) |

## 確認してほしい観点
1. 開発の進め方（3ラウンド精錬・事前レビュー・動作確認）の重さと効果は妥当か。次のスプリントで回数を変えたいフェーズはあるか
2. 接続状態画面の見た目と文言（DB 不可と API 不可をどちらも赤にし、文言とアイコンで区別している）
3. ダミーデータの内容（主役「山田 太郎」、申請相手「佐藤 花子」、5サブネット）で Sprint 1 のデモが成り立ちそうか
4. 下の「人が行う確認」7件

## 人が行う確認（AI は `.env` に触れないため）
確認手順書 `docs/sprints/sprint-0-checklist.md` の「人が実施」の項目（S0-1-01〜04・18・19・27）。
**環境変数ファイルを作り直す確認（C-01〜C-03）は必ずデモの後に行うこと**（先に行うと DB のパスワードとずれて api が起動しなくなる）。
あわせて、退避したファイルが `git status` に出ないこと（`.gitignore` の確認）もお願いします。

## 前回からの変更点
初回のスプリントのため、すべて新規。

## 既知の制約・未対応
- 画面は接続状態の表示だけ（ログイン・グラフ等は Sprint 1 以降）
- E2E テスト（Playwright）は Sprint 4 で導入
- Windows／macOS の Docker Desktop を前提（Linux ホストではコンテナが作るファイルが root の持ち物になる）
- `.env.example` の作業用コピーが CRLF（動作に影響なし。人が取り出し直すと解消）
- git の履歴（`sprint/0` の初期2コミット）に、フック対策前のダミーの認証情報が残っている。main への取り込みはスカッシュマージで行い、取り込み後に sprint/0 を削除する方針（手順は `docs/sprints/sprint-0.md` の進捗ログ）
- Sprint 1 以降への申し送り・改善候補: `docs/backlog.md` と `docs/sprints/sprint-0.md` の「改善候補」

## フィードバック
2026-10-25: 指摘なしで承認。人が行う確認7件（`.gitignore` による退避ファイルの無視を含む）も完了

| # | 内容 | 分類（バグ／改善／新規要望／見送り） | 対応 |
|---|---|---|---|
