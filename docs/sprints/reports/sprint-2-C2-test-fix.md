# Sprint 2 サイクル2 テスト設計の修正（テスト設計レビュー C2 の反映）

- 日付: 2026-10-27
- 担当: tester（モードA）
- 入力: `docs/sprints/reports/sprint-2-C2-test-review.md`（重大0／要修正2／提案6）、前回の報告 `sprint-2-C2-test.md`
- 実装コードは変えていない。コミットはしていない。社内フックに止められたことは無かった。`.env` は読んでいない
- 変更した行に、秘密保持契約の略語の綴り・英字1文字の変数名とドットとプロパティ名 key の組が無いことを検索で確かめた（0件）

## 1. 結論
- 要修正2件を反映した。提案6件のうち5件を反映、1件（`sprint-2.md:303`）は担当外のため反映しない
- 足した・強めたテストは、実装がまだ無い所（「作れたか確かめる」）では期待どおり失敗する。一時トリガーの後片付けは、トリガーを手で残した状態から実行して消えることを確かめた

## 2. 指摘ごとの回答
| # | 指摘 | 回答 | 内容 |
|---|---|---|---|
| 要修正1 | `db.test.ts` の一時トリガー `scb_test_fail_peer_delete` が中断に弱い | 反映 | `db.test.ts`: 作る前に `DROP TRIGGER IF EXISTS scb_test_fail_peer_delete ON peers` を置き、関数を `CREATE OR REPLACE FUNCTION scb_test_fail_delete()` にした（`peer-groups-create.test.ts` と同じ書き方）。`global-setup.ts`: `to_regclass('peers')` で表の有無を見てからトリガーを消し、`DROP FUNCTION IF EXISTS scb_test_fail_delete()` を足した（説明の注も更新） |
| 要修正2 | 「作れたか確かめる」が今の入力で判定しても通る | 反映 | `App.group-create-unreachable.test.tsx` に3件: (ア)「新しい会」で送り API_UNREACHABLE → 名前の欄を「新しい会2」に書き換え → 確かめる → 応答に「新しい会」→ `FOUND`（「新しい会」の文。「新しい会2」を含まない。入力は「新しい会2」のまま）。(イ)「 別の会 」で送り → 名前の欄を「新しい会」に書き換え → 確かめる → 応答に「新しい会」しか無い → 「「別の会」は見つかりませんでした。…」。(ウ) 確かめの応答を待つ間に名前の欄を書き換えても、送った名前で判定する。入力を書き換えた後もボタンと補足は残る前提で書いた（§2.6.2 は「次に「作る」を押すと消える」だけ。違うなら ui-designer に確かめる、とテストの注に書いた） |
| 提案1 | `App.notifications-race.test.tsx` 提案3 のテストが図の中身を見ていない | 反映 | 最後に `latestCy().getElementById(GROUP_ID.created).length` が 1 であることを足した（古い切り替えの応答を図に入れるとグループが消えて失敗する） |
| 提案2 | C2-224 手順6 で、DB を止めている間に開いた一覧のエラーが期待に無い | 反映 | 手順6 の期待結果に「お知らせの一覧は『APIに接続できません』と『もう一度読み込む』になってよい（意図した失敗。StrictMode で遅れる回もある）。読み上げは『確かめられませんでした』のまま」を足した。手順7 の前に「もう一度読み込む」で一覧が出ることを見る手順を足した |
| 提案3 | `pause db` を使う手順に並行禁止の注が無い | 反映 | R2 の実行順の注に「`pause db` はテスト用 DB（`scb_test`）も止める。C2-224・C2-231 は、ほかの担当がテスト・確認をしていない時間に行う（C2-F1 とも重ねない）。オーケストレーターが始めと終わりを伝える」を足した |
| 提案4 | `measure-heading.mjs` の写しの末尾が PC でも `-sp.png` | 反映 | 末尾を `--mobile` の有無で `sp`／`pc` にした（引数の説明も更新）。手順書 C2-331 の手順3 は `--shot-prefix …-331` のままにし、「写し」の行を `-<pc|sp>` に直した。`node --check` で構文を確かめた |
| 提案5 | `read-body.test.ts` のチャンクの境目のテストが code を見ていない | 反映 | `expect((err as AppError).code).toBe(ERROR_CODE.VALIDATION_ERROR)` を足した |
| 提案6 | `docs/sprints/sprint-2.md:303` の綴り | 反映しない | 担当外（スプリントの文書はオーケストレーターの担当。レビューの修正の方向性もオーケストレーター）。オーケストレーターに書き換えを依頼する |

## 3. 誤った実装で失敗することの確かめ
| 修正 | 確かめたこと・確かめ方 |
|---|---|
| 要修正1 | テスト用 DB に `scb_test_fail_delete()` と `scb_test_fail_peer_delete`（peers の BEFORE DELETE）を psql で手で残した状態から `db.test.ts` を実行 → 19件すべて成功し、実行後にトリガー・関数（名前が `scb_test` で始まるもの）が0件であることを確かめた（global-setup が消した）。修正前の global-setup ではこのトリガーを消さないので、各テストの最初の `reset()` が peers の DELETE で失敗する（レビューの失敗シナリオどおり） |
| 要修正2 | 実装（「作れたか確かめる」）がまだ無いので、足した3件は今は失敗する（ボタンが無い）。開発の後の確かめ方: 判定に渡す名前を「今の名前の欄の値」に替える（例 `findCreatedGroup(network, nameの入力値.trim(), myId)`）と、(ア) は `NOT_FOUND`（「新しい会2」の文）、(イ) は `FOUND` 相当の「新しい会」の文、(ウ) は書き換えの時期によっては `NOT_FOUND` になり、3件とも失敗する。結果の文の「◯◯」だけ今の入力にした誤りも、(ア) の「新しい会2」を含まない確かめと文の完全一致で落ちる |
| 提案1 | 実装の世代の確かめ（`MainScreen.tsx` の `requestNetwork` の成功の分岐の `isCurrent()`）を一時的に外して確かめようとしたが、実装のファイルを書き換える操作が権限設定で拒否されたので行っていない。確かめ方: その分岐の条件を常に真にすると、`selfReplies[0]`（`NETWORK_SELF`、グループ無し）が後から図に入り、足した確かめが「古い切り替えの応答が図に入った」で失敗する見込み。今の実装では成功（3件成功） |
| 提案5 | 今の実装では、このテストはもともと失敗している（PG-2-11 の未実装。status の段階で落ちる）。code の確かめは、400 を別の code で返す実装を落とすためのもの |

## 4. 実行したコマンドと結果
| コマンド | 前回（C2 テスト設計） | 今回 | 差分 |
|---|---|---|---|
| `docker compose exec -T api npm test` | 32ファイル 494件（成功 475・失敗 19） | 同じ（成功 475・失敗 19） | なし。`read-body.test.ts` のチャンクの境目のテストは前回から失敗（PG-2-11 未実装）で、code の確かめを足しても失敗のまま |
| `docker compose exec -T web npm test` | 42ファイル 748件（成功 658・失敗 90） | 42ファイル 751件（成功 658・**失敗 93**） | 新たに失敗: 要修正2 で足した3件（実装前のため）。`App.notifications-race.test.tsx` は3件とも成功のまま。回復したテストは無い |
| `docker compose exec -T api npm run lint`／`typecheck`／`format:check` | 成功 | 成功 | なし |
| `docker compose exec -T web npm run lint`／`format:check` | 成功 | 成功（prettier で `App.notifications-race.test.tsx` の改行を整えた） | なし |
| `docker compose exec -T web npm run typecheck` | 失敗1（`findCreatedGroup` が無い） | 同じ | なし（開発で解消） |
| `node --check e2e/manual/measure-heading.mjs` | 成功 | 成功 | なし |

- 失敗しているテストの理由は、前回の報告 §5 のとおり（すべて実装前）。`App.group-create-unreachable.test.tsx` の失敗が 17 → 20 件になった

## 5. 受入条件 ↔ テストの対応（今回の変更分）
| 受入条件 | テスト |
|---|---|
| PG-2-22 | `App.group-create-unreachable.test.tsx` の (c) に「送った名前」で判定する3件を追加 |
| PG-2-11 | `read-body.test.ts` のチャンクの境目のテストに code の確かめを追加 |
| PG-4-24 | `App.notifications-race.test.tsx` の提案3 のテストに図の中身の確かめを追加 |
| S0-3-11（テストの後片付け） | `db.test.ts`・`global-setup.ts` の一時トリガーの後片付け |
| PG-2-24（手動の補足 C2-224）・PG-3-31（C2-331） | 手順書の期待結果・並行禁止の注・写しの名前 |

- 未カバーは無い（前回の対応表から変わらない）

## 6. 変更したファイル
- `packages/api/src/test/db.test.ts`、`packages/api/src/test/global-setup.ts`、`packages/api/src/http/read-body.test.ts`
- `packages/web/src/App.group-create-unreachable.test.tsx`、`packages/web/src/App.notifications-race.test.tsx`
- `docs/sprints/sprint-2-checklist.md`、`e2e/manual/measure-heading.mjs`

## 7. オーケストレーターへの申し送り
- 提案6（`docs/sprints/sprint-2.md:303` の綴りの書き換え）はオーケストレーターの担当
- 提案1 の「一時的に実装を壊して確かめる」は権限設定で止められたので行っていない。必要なら、開発の後のコードレビュー・検証で確かめるか、人の承認を得て行う
- 要修正2 の「入力を書き換えた後もボタンと補足が残る」は UI 仕様に明記が無い前提。違う場合は ui-designer に確かめ、テストを直す
