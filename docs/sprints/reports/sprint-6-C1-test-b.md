# Sprint 6 サイクル1 テスト（モードB: 検証）

- 日付: 2026-11-20
- 対象: developer の報告 `sprint-6-C1-dev.md` §4 の既存の画面のテスト 5件の読み替えと、全件の検証
- 結論: **5件はどれも仕様どおりの変化で、実装は仕様（graph.md §11.2・§11.6、mobile.md §16.3）と合っている**。テストを読み替え、確かめたい中身は残した。test・typecheck・lint・format:check（api・web・shared）、E2E、E2E の型チェック、ルートの format:check はすべて通った
- コミットはしていない。起動中の環境は止めていない（`down -v` もしていない）

## 1. 5件の判断

`GraphPane.tsx` の部品の並びを読み、仕様と照らした。

| 仕様 | 実装 | 判断 |
|---|---|---|
| `.graph-stage` の子は キャンバス → `.graph-overlay`（graph.md §11.2 の部品の図） | 同じ | 仕様どおり |
| 帯の中は 図の見方（スマホだけ）→ `role="radiogroup"`「図の表示」→ `.graph-state`（§11.2） | 同じ | 仕様どおり |
| Tab の順: 自分を中心に戻す → 全体を表示 → 図の表示（選ばれている方に1回）→ もう一度読み込む（§11.6、mobile.md §16.3） | 「全体を表示」は図が無い時 `disabled` で飛ぶ。ラジオはふつうの `input type="radio"`（同じ name）で1回だけ止まる | 仕様どおり |
| 図の表示の切り替えはエラーの時も出す・押せる（§11.2・§11.7、S2-3-28） | いつも描く | 仕様どおり。そのため、エラーの時も「もう一度読み込む」の前に1回止まる |

実装の誤りは見つからなかった。

## 2. 読み替えた内容（弱めていない所）

### `packages/web/src/App.keyboard.test.tsx`（T1-5-04 (3)）
| テスト | 前 | 後 |
|---|---|---|
| グラフ（中心が自分） | 見出し → Tab 1回で「もう一度読み込む」 | 見出し → Tab 1回目で図の表示の「同心円」（選ばれている方）→ 2回目で「もう一度読み込む」 |
| グラフ（中心が自分以外） | Tab 1回目「自分を中心に戻す」→ 2回目「もう一度読み込む」 | 1回目「自分を中心に戻す」→ 2回目「同心円」→ 3回目「もう一度読み込む」 |

- 残した中身: 再試行の後にフォーカスが見出しにあること、再びエラーになった後に、仕様にない部品を経ずに最短で「もう一度読み込む」へ届くこと。各 Tab で止まる部品を1つずつ等号で確かめるので、間に余計な止まり所が増えれば落ちる（「何回か押せば届く」には緩めていない）
- 間に入る止まり所は §11.6 のとおり「図の表示」の1回だけで、ラジオが2回止まる（2つとも Tab に乗る）実装なら落ちる

### `packages/web/src/App.mobile-legend-state.test.tsx`
| テスト | 前 | 後 |
|---|---|---|
| スマホ・図を読めた時 | `.graph-stage` の子 = キャンバス → 図の見方 → 状態の文 | `.graph-stage` の子 = キャンバス → `.graph-overlay`。帯の子 = 図の見方 → 図の表示 → 状態の文 |
| スマホ・図のエラー（503） | 同じ順。summary の次の止まり所が「もう一度読み込む」 | 同じ順（上の2段）。summary の次の止まり所が図の表示の「同心円」、その次が「もう一度読み込む」 |
| PC | `.graph-stage` の子 = キャンバス → 状態の文、図の見方は無い | `.graph-stage` の子 = キャンバス → `.graph-overlay`。帯の子 = 図の表示 → 状態の文。図の見方は無い |

- 残した中身: 「図の見方」はエラーの時も隠れない（帯の子に必ずある）、summary が「もう一度読み込む」より前、その間に止まるものは図の表示だけ（§11.6）。止まり所の数え方は、同じ name のラジオを選ばれている方1つにまとめる（ブラウザの標準。`tabStops()` を足した）
- 子の並びは `toEqual` で全体を比べるので、帯の中に別の部品が増えても落ちる

## 3. 実行したコマンドと結果

| コマンド | 結果 |
|---|---|
| `docker compose exec -T web npx vitest run src/App.keyboard.test.tsx src/App.mobile-legend-state.test.tsx` | 2 ファイル 13 件すべて成功 |
| `docker compose exec -T web npm test` | 104 ファイル・**2387 件すべて成功**（前回 dev の時点: 2382 成功・5 失敗 → 5件が回復。新たな失敗 0） |
| `docker compose exec -T api npm test` | 48 ファイル・707 件すべて成功 |
| `docker compose exec -T api npm test -w @scb/shared` | 4 ファイル・19 件すべて成功 |
| typecheck（web・api・shared） | すべて成功 |
| lint（web・api・shared） | すべて成功（警告 0） |
| format:check（web・api・shared） | すべて成功 |
| `docker compose exec -T -w //app api npm run typecheck:e2e` | 成功 |
| `docker compose exec -T -w //app api npm run format:check`（ルート） | 成功 |
| `docker compose run --rm e2e` | 28 件のうち **14 成功・14 飛ばし・失敗 0**（飛ばしはプロジェクトの違い（pc で sp 用、sp で pc 用）による決まりどおりのもの。pc: demo 1・network-view 6、sp: demo 1・network-view 6） |

- 整形: 読み替えた2ファイルは `npx prettier --write` で整えた（App.mobile-legend-state.test.tsx の長い行が1か所整形された）
- E2E は各テストで開発 DB にシードを入れ直すので、手で作ったデータは消えている

## 4. 受入条件 ↔ テスト

この回は既存のテストの読み替えだけで、受入条件の対応表は `sprint-6-C1-test.md` のまま（変更なし）。読み替えた5件は次に対応する。
| 受入条件・仕様 | テスト |
|---|---|
| T1-5-04 (3)（再びエラー後に Tab で再試行へ届く）＋ graph.md §11.6 | App.keyboard.test.tsx の T1-5 グラフ 2件 |
| mobile.md §4.2・§16.3、graph.md §11.2（帯の中の並び・図の見方は隠れない） | App.mobile-legend-state.test.tsx の 3件 |

## 5. 申し送り
- `sprint-6-C1-test.md` §2 の「既存のテストの失敗は 0」は実装の前の数で、部品の並びが変わる既存のテストを先に洗い出していなかった（developer の指摘どおり）。次からは、DOM の並び・Tab の順が変わる設計の時、`.graph-stage` の子や Tab の回数を見ている既存のテストを grep で先に拾う
