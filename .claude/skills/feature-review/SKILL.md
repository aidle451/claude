---
name: feature-review
description: スプリント終了時の機能レビュー会を準備・記録する。Docker で最新版を起動し、デモ手順と画面キャプチャ（PC／スマホ）を用意し、レビュー記録を docs/reviews/ に作り、受けたフィードバックをバックログに反映する。「機能レビュー」「デモの準備」「レビュー会」で使う。
---

# 機能レビュー会

## 1. 動く状態を用意する
- `docker compose down -v && docker compose up -d --build`
- `docker compose exec api npm run db:seed`
- api / web のテストと E2E がグリーンであることを確認（赤ならレビュー会に進まず `/sprint` の手順6へ戻す）

## 2. デモ資料を作る
- `docs/reviews/sprint-N.md` を作成:
  - スプリントゴールと達成状況（ストーリーごとに 完了／一部／未）
  - **デモ手順**: 「誰でログインし、何を操作し、何が見えるか」を番号付きで（例: 1. 山田でログイン → 2. 同心円で1〜3次を確認 → …）
  - 前回からの変更点
  - 既知の制約・未対応
- ブラウザ（Playwright）で画面を開き、PC 幅（1280px）とスマホ幅（375px）でキャプチャを撮り `docs/reviews/img/sprint-N-*.png` に保存して資料に貼る

## 3. 人にレビューを依頼して止まる
- 起動 URL（http://localhost:5173）、デモ手順、確認してほしい観点を提示する
- フィードバックを待つ

## 4. フィードバックを記録・反映
- `docs/reviews/sprint-N.md` の「フィードバック」に、受けた意見をそのまま箇条書き
- それぞれを分類: `バグ` / `改善` / `新規要望` / `見送り`
- `バグ`・`改善`・`新規要望` を `docs/backlog.md` に追加し、優先度の提案を人に確認する
- 方針に関わる判断は `docs/decisions/` に ADR を残す（architect に依頼）
