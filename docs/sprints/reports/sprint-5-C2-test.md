# Sprint 5 サイクル2 テスト設計の直し（tester・モードA）

- 元: 総合レビュー C1 `sprint-5-C1-review.md` §6 の #9（読み替えの一覧に T4-3-20、手順書の L2・R3。提案6）と、developer のサイクル2 の変更（`sprint-5-C2-dev.md`。ホバー・読み上げ名）に対するテストの見直し
- 結論: 読み替えの一覧に1行、手順書の記載違い2か所を直した。サイクル2 の変更のテストは受入条件・仕様と合っており、足りない所（見える文字と名前の食い違い、0件・120件の名前の元、本物の Chromium での「閉じる（詳細）」の空白）を足した

## 1. 実行したコマンドと結果（すべて Docker 経由）
| コマンド | 結果 |
|---|---|
| `docker compose exec -T web npx vitest run`（変えた・関係する4ファイル） | 4 ファイル / 87 件 成功 |
| `docker compose exec -T web npm test` | 96 ファイル / **1917 件 成功**・失敗 0（developer の報告と同じ件数。今回は既存のテストの中に確かめを足したので件数は変わらない） |
| `docker compose exec -T web npm run lint` | 成功（警告 0） |
| `docker compose exec -T web npm run format:check` | 成功 |
| `docker compose exec -T web npm run typecheck` | 成功 |
| `docker compose exec -T -w //app api npm run typecheck:e2e` | 成功 |
| `docker compose exec -T -w //app api npm run format:check` | 成功 |
| `docker compose run --rm e2e` | pc・sp とも成功（2 passed・2 skipped。プロジェクト違いは設計どおり飛ばす）。開発 DB はシードの直後に戻った |

- 前回（developer のサイクル2 の報告）からの差分: 新たに失敗 0・回復 0
- 今回足した確かめは実装の後に書いたので、先に失敗を確かめる対象は無い（回帰のテスト）。E2E の名前の確かめは、空白入りの名前「閉じる （詳細）」なら `^閉じる（詳細）$` の正規表現に当たらず落ちる形にした

## 2. やったこと

### 2.1 読み替えの一覧（`sprint-5-C1-test.md` §6）に T4-3-20 を足した
- `screens/layout-css-s4.test.ts` の T4-3-20 のスマホの1件（「スマホの .graph-selection は高さを決めず、折り返す」→「スマホも PC と同じく2行の高さに固定し、-webkit-line-clamp: 2」。S4-1-28 (1)・`mobile.md` §4.3）。サイクル1 のテストの直し その2 の #7 で直していたが、一覧に入れ忘れていた

### 2.2 手順書 `sprint-5-checklist.md` の記載違いを直した
| 元 | 直した所 |
|---|---|
| 動作確認 C1 の L2 | S4-2-30 の 6: 失敗のトレースの置き場所を `e2e/test-results/` から、リポジトリの直下の `test-results/`（と `playwright-report/`）に直した（理由: Playwright の既定の出力先が作業の場所 `/app` の下） |
| 動作確認 C1 の R3 | S4-1-33 の 2: 木の中の「`[current=page]`」をやめ、「つながり」の `aria-current` を属性で確かめる形（`getByRole('navigation', { name: '画面の切り替え' }).getByRole('button', { name: 'つながり' })` の `getAttribute('aria-current')` が `page`、ほかの3つは `null`）にした |
| 動作確認 C1 の L1（あわせて） | S4-1-33 の 3: 「閉じる（詳細）」は空白なしの完全一致で確かめる、と書き足した |

- あわせて §4「サイクル2 で足した確かめ」を足した（受入条件の追加ではない）: C2-a ホバー（PC で今どおり出る・タッチで押した後に残らない）、C2-b 読み上げの名前、C2-c デモの後の形の「防災テックの会」（総合レビュー §6 の #4）、C2-d 空の文と「図の見方」・PC 1024 開の高さ（#8）。サイクル2 の動作確認で使う

### 2.3 developer のサイクル2 の変更に対するテストの見直し
| 変更 | 既にあるテスト（developer） | 見た結果 | 足したもの |
|---|---|---|---|
| ホバーを `@media (hover: hover)` に（#5） | `layout-css-s5-hover.test.ts` 16件: `:hover` を含む規則はすべて `(hover: hover)` の中・数 11 以上、13 の宣言の値が今のまま、打ち消す組の順 | `mobile.md` §13 の「範囲」10個（＋下のタブ）と書き方（中身を変えない・順を保つ・PC の `@media` は `and (hover: hover)` でよい）、テストの決まり（「`:hover` は `(hover: hover)` の中にしか無い」1件）と合っている。正規表現は `and (hover: hover)` にも当たる。数の下限で「規則が見つからないまま通る」も防いでいる。`:hover` を `@media` の外で探す既存のテストは無かった（読み替え不要） | なし（手で見る確かめは手順書 §4 の C2-a） |
| `--graph-height-mobile` の1行を消す（#6） | 同じファイルの「どの規則も参照しない」1件 | `mobile.md` §14 と合っている。トークン本体を ui-designer が消しても落ちない | なし |
| 読み上げ名の元を1つに（#7） | シートの「閉じる（詳細）」、ヘッダーの「お知らせ」3件・120件、下のタブの「お知らせ」0・3・120件を名前（`accessibleName`）で見る。隠した文が無いこと | 名前は見ているが、(a) `aria-label` にすると見える文字と名前が食い違っても気づけない (b) ヘッダーの 0件・120件は隠した文が無いことを見ていない (c) L1 の空白は jsdom では再現しない（developer の報告 §5） | (a) `App.mobile-sheet.test.tsx`: 見える文字が「閉じる」で、名前がその文字から始まる (b) `App.notifications.test.tsx`: 0件の名前が「お知らせ」だけ・隠した文が無い、120件に隠した文が無い・名前が見える文字から始まる・バッジは `aria-hidden` (c) `e2e/demo.spec.ts` のスマホの流れ (3) で、本物の Chromium のシートの「閉じる」の名前が `^閉じる（詳細）$`（S4-1-33。L1 の回帰） |

- E2E のシートを閉じる手助け（`closeSheetIfOpen`）は `.sheet__close` のまま残した。名前で探す形にすると、名前が崩れた時に「シートが無い」と見なして閉じずに進み、図の点の押下で別の所に当たって原因が分かりにくくなるため。名前は (c) で別に確かめる

## 3. 受入条件の読み替えの表（`sprint-5.md`。architect の担当）に足すべき行
| 受入条件 | 読み替え | 理由 |
|---|---|---|
| T4-3-20 のスマホの選択中の行（「スマホの `.graph-selection` は高さを決めず折り返す」と見る CSS のテスト。`layout-css-s4.test.ts`） | スマホも PC と同じく2行の高さ（`--font-size-md` × `--line-height-body` × 2）に固定し、`-webkit-line-clamp: 2`（S4-1-28 (1)・`mobile.md` §4.3）。PC の T4-3-20 は変わらない | S4-1 |

## 4. 受入条件 ↔ テストの対応（今回触れた分）
| 受入条件 | テスト | 状態 |
|---|---|---|
| S4-1-28 (1)（T4-3-20 の読み替え） | `screens/layout-css-s4.test.ts`・`screens/layout-css-s5.test.ts`（読み替えの一覧に追記） | 成功 |
| S4-1-23（下のタブの「お知らせ」の名前） | `App.mobile-tabs.test.tsx`（developer） | 成功 |
| PG-3-20（ヘッダーの「お知らせ」の名前） | `App.notifications.test.tsx`（0件・120件に確かめを足した） | 成功 |
| S4-1-33（読み上げの名前。手動） | 手順書 S4-1-33（R3・L1 を直した）＋ `e2e/demo.spec.ts` のスマホの流れで「閉じる（詳細）」の名前 | E2E 成功。手動はサイクル2 の動作確認 |
| S4-1-06（PC は変わらない。ホバーの見た目） | `screens/layout-css-s5-hover.test.ts`（developer）＋手順書 C2-a | 成功。手動はサイクル2 の動作確認 |
| S4-2-30（デモ 4。失敗のトレースの場所） | 手順書 S4-2-30 の 6（L2 を直した） | 手動 |
- 未カバー: なし（今回の範囲で）

## 5. 仕様への疑問・申し送り
- ui-designer へ（仕様と実装の食い違い）: `mobile.md` §5.3 の表の「閉じる」（243 行目）は今も `閉じる<span class="visually-hidden">（詳細）</span>` の書き方、`mobile.md` 104 行目（下のタブの「お知らせ」）と `app-shell.md` §5.1 の表（136 行目。ヘッダーの「お知らせ」）は `<span class="visually-hidden">（未読 3件）</span>` を置く書き方のまま。実装とテストは「名前は `aria-label` の1つだけ・隠した文を置かない」になったので、仕様を直してほしい（developer の報告 §5 の依頼と同じ）
- architect へ: §3 の1行を `sprint-5.md` の読み替えの表に足してほしい
- サイクル2 の動作確認（tester）: 手順書 §4 の C2-a〜C2-d と、S4-1-33 を直した手順で行う

## 6. 変更したファイル
- `packages/web/src/App.mobile-sheet.test.tsx`
- `packages/web/src/App.notifications.test.tsx`
- `e2e/demo.spec.ts`
- `docs/sprints/sprint-5-checklist.md`
- `docs/sprints/reports/sprint-5-C1-test.md`（§6 に1行）
- `docs/sprints/reports/sprint-5-C2-test.md`（この報告）
