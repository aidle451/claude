# Sprint 1 サイクル3 動作確認 軽微1の修正（tester）

## 対象
- 不具合: `docs/sprints/reports/sprint-1-C3-check.md` §9 軽微1（C1-402 の期待結果の「連鎖して失敗するテスト」の書き方が実際と違う）
- 変更したファイル: `docs/sprints/sprint-1-checklist.md` のみ（C1-402 の期待結果、冒頭の改訂履歴に1行）

## 内訳の確かめ（手順書のとおりに一時変更して実測）
1. `docker compose ps`: api（healthy）・db（healthy）・web 起動済み
2. `git status --short db/migrations packages/api/src/db/schema.ts`: 空
3. `packages/api/src/db/schema.ts` の `bio` の行の下に `memo: text('memo'),` を一時追加
4. `docker compose exec -T api npm test` → 終了コード **1**。Tests 9 failed / 306 passed（315）、Test Files 5 failed / 18 passed（23）。「db:generate を実行し」の文言あり
   - `src/db/migrations-drift.test.ts` 1件: T1-4-01
   - `src/db/seed.test.ts` 5件: S0-4-15 ×2、S0-4-16 ×3（ファイル内の全件）
   - `src/routes/network.test.ts` 1件: S1-2-13
   - `src/routes/peer-detail.test.ts` 1件: S1-3-10
   - `src/routes/session.test.ts` 1件: S1-1-13
   - ずれ検知以外の8件の失敗の理由は、出力中の `insert into "peers" (… "memo" …)` が8件で、すべて `memo` 列への投入
5. `git checkout -- packages/api/src/db/schema.ts` で元に戻した
6. `docker compose exec -T api npm test` → 終了コード **0**、315件すべて成功（23ファイル）
7. 元に戻した直後と手順書の編集後に `git status --short` を確認。一時変更の差分は残っていない（編集後の差分は `docs/sprints/sprint-1-checklist.md` と本報告のみ）

C3 の動作確認の報告の内訳と一致した。

## 手順書の直し方
- 「シードのテスト（`seed.test.ts` の S0-4 の8件）」を、実測の5ファイル・9件の一覧（ファイルと件数・ストーリーID）に置き換えた
- 別の壊れと判断する条件を明記: 一覧の9件以外が失敗したとき、またはずれ検知以外の8件の失敗の理由が `memo` 列への insert でないとき（列名を変えた場合は読み替え）
- 連鎖の8件は「失敗してよい」もので、一部が失敗しなくてもずれ検知が失敗していれば合格と書いた
- 後のスプリントでシードを使うテストを足したら、一覧も足すことを書いた
- 手順4・5の期待結果は箇条を分けただけで内容は変えていない

## 受入条件との対応
| 手順 | 受入条件 | 結果 |
|---|---|---|
| C1-402 | T1-4-02 | 合格（期待結果の記述を実測に合わせて修正） |
