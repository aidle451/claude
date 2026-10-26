# Sprint 1 サイクル3 web のテストがまれに1件失敗する件の調査（tester・モードB）

- 日付: 2026-10-26
- 発端: 総合レビュー C3（`sprint-1-C3-review.md`）の提案「web のテストが約29回に1回、1件だけ失敗した（テスト名は取れていない）」
- 結論: **再現した（30回中1回）。原因はテスト側の確かめ方（画面の切り替わり直後に、まだ動いていない後始末の結果を見ていた）。テストを直し、直した後の30回はすべて成功**
- 実装コードは変えていない。コミットはしていない

## 1. 実行したこと

- 環境: `docker compose ps` で db・api（healthy）・web が起動済みであることを確認
- 繰り返し実行の手順（作業用の一時スクリプトで回した）:
  - 毎回 `docker compose exec -T web npx vitest run --reporter=verbose`（全テストの名前と結果を記録に残す）
  - 偶数回はその直前に `docker compose exec -T api npm test` を流す（総合レビューで失敗した「api の直後に web」の条件）

## 2. 直す前の結果（30回）

| 回 | 条件 | 結果 |
|---|---|---|
| 1〜4 | web のみ／api の直後 | 352 件成功 |
| **5** | **web のみ** | **1 件失敗・351 件成功** |
| 6〜30 | web のみ（奇数）／api の直後（偶数） | 352 件成功 |

- 合計: 30回中1回失敗（総合レビューの「約29回に1回」とほぼ同じ頻度）。api の直後の回に限らず起きる
- api のテストは 30 回（直す前15回・直した後15回）すべて 315 件成功
- 注: 修正は 27 回目の実行中に入れたため、28〜30 回目は直した後のテストで動いた可能性がある。下の「直した後」の30回は別に数えている

### 失敗したテストとエラー（5回目）

```
FAIL  src/App.graph-resize.test.tsx > キャンバスの大きさの変化（graph.md §5・graph-style.md §4.4）
  > T1-5: 画面を離れる（ログアウト）と ResizeObserver を止め、その後に大きさの変化を知らせても例外にならない（T1-5-08 (3)）
AssertionError: expected false to be true // Object.is equality
 ❯ src/App.graph-resize.test.tsx:218:29
    217|     await waitForScreen('login');
    218|     expect(ro.disconnected).toBe(true);
```

## 3. 原因

- 実装（`packages/web/src/screens/GraphCanvas.tsx` の `useEffect`）は、部品が外れる時の後始末で `observer.disconnect()` を呼ぶ。これは正しい
- React 19 では、画面の切り替え（ログアウトの応答後の状態更新）は同期の更新ではないため、**外れる部品の `useEffect` の後始末は DOM を書き換えた後、別の処理の順番（スケジューラーの次の処理）で動く**
- テストは `waitForScreen('login')`（DOM の `data-screen` が login になるのを待つ）の直後に `ro.disconnected` を同期で見ていた。普段は `waitFor` が終わるまでの待ちの間に後始末が先に動くので成功するが、負荷が高い時など処理の順番によっては後始末より先に確かめてしまい失敗する
- 裏付け（一時的な調査用テストを作って30回動かし、終わった後に削除した）: DOM が login に替わった瞬間（MutationObserver で捕まえた時点）の `disconnected` は **30回すべて false**、`waitForScreen` が返った時点では30回すべて true、20ms 後も true。つまり「替わった瞬間はまだ止まっていない」隙間が毎回あり、テストが通るかどうかは処理の順番しだいだった
- 実時間の待ち・偽の時計の持ち越し・テスト間の状態の持ち越しは原因ではない（`afterEach` で本物の時計に戻し、偽の ResizeObserver の一覧も `beforeEach` で空にしている）

## 4. 直したこと（テストのみ）

`packages/web/src/App.graph-resize.test.tsx` の 218 行:

```ts
// 直す前
await waitForScreen('login');
expect(ro.disconnected).toBe(true);
// 直した後（理由のコメントつき）
await waitForScreen('login');
await waitFor(() => expect(ro.disconnected).toBe(true));
```

- テストを弱めていない: 「画面を離れると ResizeObserver を止める」ことは引き続き確かめる（止めなければ `waitFor` の既定の上限 1 秒で失敗する）。後始末が DOM の切り替えと同じ瞬間でなく直後に動くことは、React の決まった動きで、仕様（graph.md §5）の「画面を離れたら止める」に反しない
- その後の「大きさの変化を知らせても例外にならない」確かめはそのまま

## 5. 直した後の結果

| 項目 | コマンド | 結果 |
|---|---|---|
| Lint | `docker compose exec -T web npm run lint` | 成功（警告0） |
| 型チェック | `docker compose exec -T web npm run typecheck` | 成功 |
| 繰り返し（30回） | 101〜130 回目。奇数は web のみ、偶数は `docker compose exec -T api npm test` の直後に web | **30回すべて 352 件成功（失敗0）** |

- 前回からの差分: 新たに失敗したテスト 0、回復したテスト 1（上記 T1-5-08 (3)。不安定 → 安定）

## 6. ほかに同じ形のものが無いかの確認

- `waitForScreen('login')` の直後に同期で確かめている箇所を洗い出した。部品の後始末（`useEffect` の戻り値）の結果を見ているのは上の1件だけだった
- 実時間の待ち（`setTimeout(r, 30)`・`setTimeout(r, 50)`）を使う箇所（`App.detail.test.tsx:234,245`・`App.graph.test.tsx:253`・`App.login.test.tsx:276`）は「少し待っても変わらない」ことを見るもので、遅れた時は失敗ではなく見逃し（成功）の側に倒れる。今回の不安定の原因ではない。偽の時計への置き換えは今回は行っていない（観察事項）
- `App.keyboard.test.tsx:192-193`（「もう一度読み込む」を押した直後にフォーカスを確かめる）も後始末・効果の順番に依存しうる形だが、合計60回で一度も失敗していない。user-event の操作は内部で待ちを入れるため影響を受けにくいと見ている。失敗が出たら同じ直し方（`waitFor` で待つ）を当てる

## 7. 受入条件との対応

| 受入条件 | テスト | 状態 |
|---|---|---|
| T1-5-08 (3) 画面を離れると ResizeObserver を止める | `App.graph-resize.test.tsx` の該当テスト | 確かめ方を安定化。60回（直した後30回）で失敗0 |

## 8. その他

- `.env` と依存のロックファイルは開いていない。社内フックによる停止はなかった
- 一時的な調査用テスト（`packages/web/src` に置いたもの）は削除済み。作業ツリーの変更はテスト1ファイルのみ
