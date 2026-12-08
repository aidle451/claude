# Sprint 7 サイクル2 テスト設計の提案への回答（tester）

対象: `docs/sprints/reports/sprint-7-C2-review-changes.md` の「テスト設計」の [提案] 3件
結論: 3件とも反映した。プロダクトコードは変えていない（壊して落ちることを確かめる時だけ一時的に変え、元に戻した）。

## 指摘ごとの回答

### 1. `packages/api/src/settle-in-order.test.ts` — 同期に投げる task のテストが壊しても通る → 反映
- 元のテストは先頭の task がすぐ終わるため「先に出した task の終わりを待つ」違いが見えず、3つ目の task は一度も呼ばれていなかった（指摘のとおり）
- 元の1件を、次の2件に置き換えた
  1. 「同期に投げる task も失敗として受け止め、先に出した task が終わるまで投げない」: 先頭を gate で止めたまま2つ目が同期に投げる。gate を終わらせる前は `state.done` が false、終わらせた後に同期の失敗で終わり、走っている数 0、扱われない失敗なしを見る
  2. 「同期に投げる task が最後にある時も、先に出した task の非同期の失敗を扱われない失敗にせず、出した順で最初の失敗を投げる」: 同期に投げる task を3つ目に置き、先の2つ（gate）が呼ばれることを確かめる。番号 1 を後から非同期に失敗させ、番号 1 が終わるまでは投げないこと、投げるのは出した順で先の番号 1 の失敗であること、扱われない失敗が無いことを見る（元の注釈の意図「後の失敗も扱われない失敗にしない」を実際に確かめる形にした）
- 壊しても通らないことの確かめ: `settle-in-order.ts` の走り手で task の呼び出しを `try` の外に出した形（`const pending = list[index]!(); try { results[index] = await pending; } ...`）に一時的に変えて流すと、新しい2件が両方落ち、ほかの 11 件は通った。確かめた後に元のファイルに戻し、`git status` で実装に差分が無いことを確かめた

### 2. `packages/api/src/routes/search-parallel.test.ts` — 上限を数字 4 で比べる件 → 反映（注釈のみ）
- 比べ方は今のまま（数字 4）。上限の値を変えた時にテストが落ちて、`network.md` §12.5 の数と合わせて直すことに気づける、という意図は正しい
- `PARALLEL_QUERY_LIMIT` を取り込むのは値が 4 であることを照らすためだけで、`maxInFlight` を定数でなく数字 4 で比べる理由を注釈に足した

### 3. `packages/web/src/graph/group-layout.test.ts:838` — 注釈が古い見出しを指す → 反映
- 「§17.6 の『Sprint 7 で足すこと』」を「§17.6 の『Sprint 7 で足したこと』」に直した。`docs/design/ui/graph-style.md` の 1605 行目の見出し「Sprint 7 で足したこと（T7-6-06。済）」と一致することを確かめた

## 実行したコマンドと結果
（すべて `docker compose -f docker-compose.yml -f <DB の公開を外す上書き> ...` 経由）
| コマンド | 結果 |
|---|---|
| `exec -T api npx vitest run src/settle-in-order.test.ts src/routes/search-parallel.test.ts` | 2 ファイル 25 件すべて成功（settle-in-order 13 件、search-parallel 12 件。前回は 12＋12＝24 件、同期の1件を2件にしたので +1） |
| 同上（実装を一時的に壊した時の settle-in-order のみ） | 13 件中 2 件失敗（新しい2件）、11 件成功。期待どおり |
| `exec -T web npx vitest run src/graph/group-layout.test.ts` | 1 ファイル 697 件すべて成功 |
| `exec -T api npm run typecheck` / `exec -T web npm run typecheck` | どちらも誤りなし |
| `exec -T api npm run lint` / `exec -T web npm run lint` | どちらも警告・誤りなし |
| `exec -T api npm run format:check` / `exec -T web npm run format:check` | どちらも整形済み |

前回からの差分: 新たに失敗したテストなし。回復したテストなし（もともと全件成功）。

## 受入条件 ↔ テストの対応（今回触った所）
| 受入条件 | テスト |
|---|---|
| T7-8-06（どの失敗も扱われない失敗にしない） | settle-in-order の同期に投げる2件（扱われない失敗なし）、既存の search-parallel の失敗の件 |
| T7-8-07（出したものが終わるまで投げない・出した順で最初の失敗） | settle-in-order の同期に投げる2件（gate を止めた間は投げない、番号の小さい方を投げる） |
| T7-8-08（上限 4） | search-parallel の S7-C2（注釈のみ変更）、settle-in-order の上限の件（変更なし） |
| T7-6-06 | group-layout の 375 幅3キャンバス（注釈のみ変更） |

未カバーの追加は無い。上限の側（≦ 4）を受入条件に結び付ける件（設計の [提案]）はオーケストレーターの判断待ちで、テストは既に上限ちょうど 4 を確かめている。

## 触ったファイル
- `packages/api/src/settle-in-order.test.ts`
- `packages/api/src/routes/search-parallel.test.ts`
- `packages/web/src/graph/group-layout.test.ts`
