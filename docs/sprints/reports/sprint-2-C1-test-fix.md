# Sprint 2 サイクル1 テスト設計レビューの反映（モードA）

- 日付: 2026-10-27
- 担当: tester
- 入力: `docs/sprints/reports/sprint-2-C1-test-review.md`（重大0／要修正5／提案9）、前回の報告 `sprint-2-C1-test.md`、architect の受入条件の直し `sprint-2-C1-criteria-test.md`（`sprint-2.md` の6か所）、ui-designer の直し（`graph-style.md` §4.6.2 の8 の同点の規則、`notifications.md` の去年以前の日時）
- `docs/sprints/sprint-2.md` と `docs/design/ui/` には触れていない。実装コードは変えていない。コミットはしていない

## 1. 結論
- 要修正5件はすべて反映した。提案は8件を反映（レビューの「提案9」は本文の提案の見出しが8つで、9つ目は報告 §6 への意見6「PG-6-24 の確かめ方」と読んだ。その中身は提案の G2・同点の2件と同じなので、そこで反映した）
- 受入条件の変更（G+ の id・PG-5-04・PG-1-06・PG-4-30・PG-3-22・PG-4-22）はテストと確認手順書に反映した（§4）
- 実行の結果: api 462件（前回 458件。ロックのテスト4件を追加）で成功 184・失敗 278、web 459件で成功 302・失敗 157（ほかに読み込みで止まる6ファイル。前回と同じ）。失敗の理由はすべて「未実装」。lint・format:check は api・web とも成功。型の誤りは未実装のモジュール・項目によるものだけ
- ロックのテストが「ロックを取らない実装」で必ず失敗することは、仮のテーブルで同じ SQL の並びを動かして確かめた（§3）。画面のテストは実装が無いので、確かめ方を書いた（§3.2）

## 2. 指摘への回答

### 要修正
| # | 指摘 | 回答 | 直したところ |
|---|---|---|---|
| 1 | PG-4-08 の同時の操作がロックの抜けを確実に見つけられない | **反映** | `packages/api/src/routes/group-invitations.test.ts` に describe「グループの行のロック（PG-4-08 …決定的に確かめる）」を追加（4件）。別の接続で `BEGIN; SELECT 1 FROM peer_groups WHERE id = $1 FOR UPDATE` を持ったまま要求を送る。(a) 誘い: 300ms 待っても応答が返らない → ロックを持ったまま D をメンバーに insert → COMMIT → 誘いは 409 `ALREADY_GROUP_MEMBER`、D 宛の返事待ち・誘いのお知らせは0件 (b) 誘い: ロックを持ったまま A → D の返事待ちの誘いとお知らせを insert → COMMIT → 409 `INVITATION_ALREADY_PENDING`、返事待ち1件 (c)(d) accept・decline: 300ms 待っても応答が返らず、かつ誘いの行が `FOR UPDATE NOWAIT` で取れる（＝誘いの行をまだロックしていない。ロックの順「グループ → 誘い」）→ COMMIT → 200、状態とメンバーが合う。今の確率的な3件は受入条件の結果の確かめとして残し、限界（偶然に頼る・23505 → 409 の変換はロックが正しいと API から起こせない）をコメントに書いた |
| 2 | PG-3-22「件数の表示は最後の応答の unreadCount」を手元の数え直しと見分けられない | **反映** | `packages/web/src/App.notifications.test.tsx`: 1回のテストで応答を `{ unreadCount: 5 }`（手元の計算は 1）にしてバッジ `5`。101件のテストで2回目の応答を `{ unreadCount: 3 }`（手元の計算は 0）にしてバッジ `3` |
| 3 | PG-4-22「未読の件数を取り直す」で、取り直した値がバッジに入るか見ていない | **反映** | 同ファイルの承認・辞退のテストで、取り直しの `GET /me` を `unreadNotificationCount: 7`（手元の計算は 0）にし、`await waitFor(() => expect(badgeText()).toBe('7'))` を足した（承認・辞退の両方） |
| 4 | C2-430 の手順6が画面で実行できない | **反映** | `docs/sprints/sprint-2-checklist.md` の C2-430: 手順6を「山田 太郎 で『確認の会』の詳細の『仲間を誘う』を開き『佐藤』と絞り込む」、期待結果を「誘える人の一覧に 佐藤 花子 の行が無い（peer-group.md §4.2。PG-4-30）。『すでにメンバー』の 409 は画面では起こせないので C2-A1 の手順11（API）と自動の PG-4-04 で確かめる」に。受入条件 PG-4-30 の書き換えは architect が済ませた（同じ趣旨） |
| 5 | R1 の手順の順番と名前がぶつかる | **反映** | 確認手順書の「共通のルール」の後に「R1 の実行順」の表を追加（C2-T16（入れ直し）→ C2-108 → C2-630 → C2-530 → C2-631 → C2-A1 → C2-A2 → C2-230 → C2-330 → C2-430 → C2-640。どの確認でグループを作るかの列付き）。C2-A1 で作る名前を「API確認の会」、C2-640 で作る名前を「キーボードの会」にした。C2-330 の期待結果を具体的な値に（鈴木 一郎 の未読は「API確認の会」「確認の会」の2件、一覧の先頭が「確認の会」、2番目が「API確認の会」）。C2-430 は「確認の会」で行うと明記（「API確認の会」には 佐藤 花子 が既に加わっている）。C2-A2 は C2-A1 の直後に `$A`・`<N>` をそのまま使う形にし、後片付けを C2-A2 にまとめた。R2 はシードを入れ直した直後から始めると明記 |

### 提案
| # | 提案 | 回答 | 直したところ |
|---|---|---|---|
| 1 | G2 が実装の位置ではなく数え直した候補の重なりを見ている | **反映** | `packages/web/src/graph/group-layout.test.ts`: `verify` が実装の位置そのもののぶつかる物の数 `actualCount` も返す（`overlapCount` に共通化）。G2 は `actualCount` が全グループ 0 であることを確かめ、前提として数え直しの `best.count` も 0 を確かめる |
| 2 | 数え直しの道具が浮動小数の同点で実装と食い違いうる | **反映** | ui-designer が graph-style.md §4.6.2 の8 に「距離は `Math.round(距離 × 1e6)` の整数で比べ、同じ値なら y・x の順」と書いたので、テストの数え直しも同じ規則にした（2乗の距離の比べ合いをやめた）。位置の完全一致の比べ方は残す（規則が同じになったため） |
| 3 | 一時的なトリガーが前の実行の残りに弱い | **反映** | `peer-groups-create.test.ts`（PG-2-07）と `db/seed.test.ts` の `addFailTrigger` で、作る前に `DROP TRIGGER IF EXISTS` を行う。さらに、残ったトリガーがほかのファイルのテストを先に落とすのを防ぐため、`packages/api/src/test/global-setup.ts` でマイグレーションの後に残りを消す（`notifications` が無い間は何もしない。`to_regclass` で確かめる）。global-setup はテストの補助なので tester が直したが、developer の担当と見る場合は差し戻してほしい |
| 4 | 誘いの 413（DB 接続エラーの状態）で DB に問い合わせていないことを見ていない | **反映** | `group-invitations.test.ts` の該当テストに `expect(guarded.calls()).toBe(0)` |
| 5 | C2-630 の `groups.total` が 4 になる根拠が無い | **反映** | C2-630 に手順0（C2-A1 の手順1〜3 で API の `groups` の件数 `<GC>` を控える）を足し、期待値を「`<GC>` と同じ」にした。4 は見込みとして書き、合否にしない。C2-A1 の手順3 の期待結果にも「`<GC>` と同じ」 |
| 6 | 4097 バイトの本文の作り方が手で合わせる形 | **反映** | 共通のルール7 に `mkbody`（`docker compose exec -T api node -e` で `Buffer.byteLength` を使い、ちょうど n バイトに空白で埋める）を定義。C2-A2 の 4097・1025・8193・65536 をすべてこれで作り、`wc -c` の期待値を書いた。本文は ASCII だけ（Windows の端末から docker へ日本語の引数を渡すと文字コードが変わることがあるため）。手元で 4097・65536 になることを確かめた |
| 7 | C2-R2a の手順4 の Cookie と id の取り方が無い | **反映** | 佐藤 花子 の Cookie（`$B`）の作り方、`GET /notifications` から返事待ちの誘いの「グループ名 id」を出すコマンド、`POST /group-invitations/<INV>/decline` のコマンドと期待値（`200`・`declined`）、後片付けを書いた。C2-R2a の前提を「シードを入れ直した直後」に |
| 8 | G+ の id を a〜f を含む値に | **反映** | architect が受入条件を直したので、`packages/api/src/test/graph-g.ts` の `GP_IDS` とコメントの表、`packages/api/src/routes/sprint2-methods.test.ts` の `ANY_ID`（申し送り(1)）を新しい id に（P `c3000000-…-00000000000c`、Q `b2000000-…-00000000000b`、R `a1000000-…-00000000000a`）。id の順 R < Q < P は変わらないので、並び順の固定の期待値（PG-6-04 の [P, Q]・Q の線 → P の線）は直す必要が無い。G の id（`9a…`〜`fa…`）とも重ならない |

## 3. 直したテストが誤った実装で失敗することの確かめ

### 3.1 ロックのテスト（仮のテーブルで確かめた）
実装が無いので、`scb_test` に別のスキーマ（`scb_lock_probe`。終わったら消した）を作り、`peer_groups`・`peer_group_members`・`group_invitations`（外部キーと部分ユニーク付き）だけを置いて、テストと同じ並び（別の接続が `FOR UPDATE` を持つ → 300ms 待つ → 状態を変えて COMMIT）を、ロックを取る処理と取らない処理で動かした。道具は作業用の一時フォルダの `lock-probe.cjs`（リポジトリには入れていない）。

| テスト | ロックを取る処理（仕様どおり） | ロックを取らない処理（誤り） | 見分け |
|---|---|---|---|
| (a) 既にメンバーになった人への誘い | 待つ → 409 | 待つ（insert の外部キーの確かめで待つ）→ **201** | 応答の status で落ちる |
| (b) 返事待ちができた人への誘い | 待つ → 409 | 待つ → **デッドロック（40P01）**（誘いの insert とロックを持つ接続の insert が互いを待つ） | 誘いが 500 になるか、ロックを持つ接続の insert が失敗してテストが落ちる |
| (c) accept | 待つ・誘いの行はロックされていない → 200 | 待つ（メンバーの insert の外部キー）・**誘いの行がロック済み** | `FOR UPDATE NOWAIT` の確かめで落ちる |
| (d) decline | 待つ・誘いの行はロックされていない → 200 | **すぐ 200**（待たない） | 「300ms で応答が返らない」で落ちる |

- 分かったこと: ロックを取らない処理でも、誘いと accept は外部キーの確かめ（`FOR KEY SHARE`）でグループの行の `FOR UPDATE` を待つ。そのため「応答が返らない」だけでは見分けられず、(a) は結果の status、(c) は誘いの行のロックの有無で見分ける形にした（テストのコメントに書いた）
- (b) は 23505 → 409 の変換の確かめにはならない（ロックが無いとデッドロックになる）。変換は今の確率的な (1) だけが偶然に当たる時に確かめる。テストのコメントの限界の書き方をこれに合わせた
- 実装の後（モードB）の確かめ方: developer の実装で `FOR UPDATE` の行を一時的に外して `npx vitest run src/routes/group-invitations.test.ts -t ロック` を流し、4件のうち誘いの2件と decline が落ちることを確かめる（承認は「誘いの行を先に更新する」順に変えた時に落ちる）。実装を一時的に変えるのは developer に依頼する

### 3.2 画面のテスト（実装が無いので確かめ方を書く）
- PG-3-22: 「`GET /me` の件数 − 送った id の数」で数える実装なら、1回のテストはバッジ `1`、101件のテストは `0`（バッジなし）になり、期待の `5`・`3` で落ちる。偽の API が返す値と手元の計算は、どのテストでも違う値にした
- PG-4-22: 取り直した `/me` をバッジに入れない実装なら、バッジは `1` のまま（または手元の計算で消える）で、期待の `7` で落ちる
- G2: 実装の位置が重なっていれば `actualCount` が 0 にならず落ちる（G5 の比べ方に関係なく）
- 実装の後（モードB）に、上の誤った形を developer の実装で一時的に作って落ちることを見るかは、オーケストレーターの判断に任せる

## 4. 受入条件の変更の反映状況（`sprint-2-C1-criteria-test.md`）
| 変更 | 反映 |
|---|---|
| G+ の id（a〜f を含む） | 反映（提案8）。申し送り(1) の `sprint2-methods.test.ts` の旧い id も直した。`git grep` で旧い3つの id が `packages/` に残っていないことを確かめた |
| PG-5-04「P の id を大文字にしたもの（元の id と文字が違うこと）」 | 反映。`peer-groups-detail.test.ts` の大文字のテストの先頭で `expect(GP_IDS.P.toUpperCase()).not.toBe(GP_IDS.P)` を確かめる。前に足した `abcdef00-…` のテストは残し、名前の理由の書き方だけ直した（レビューの意見1のとおり） |
| PG-1-06 の除外（`tagName` プロパティ・legacy-names の2ファイル） | 確認手順書 C2-106 の書き方を受入条件に合わせた。テストのファイル（legacy-names 以外）に「tag」「タグ」が `tagName`・`stage` 以外で無いことを `git grep` で確かめた |
| PG-4-30（誘える人の一覧に出ない） | 反映（要修正4）。申し送り(2) |
| PG-3-22（手元の数え直しと違う値で） | 反映（要修正2） |
| PG-4-22（`/me` の値が件数の表示になる・違う値で） | 反映（要修正3） |
| お知らせの去年以前の日時（ui-designer が「2025年12月31日 23:00」の形に決定） | 前回のテストの推定と同じなので変えない |

## 5. 実行したコマンドと結果
| コマンド | 結果 |
|---|---|
| `docker compose exec -T api npm test`（JSON の出力で集計） | 462件: 成功 184・失敗 278。失敗の理由: `relation "interfaces" does not exist` 233、`"peer_groups"` 16、`"notifications"` 4、シード・seed-report の未実装など。前回（458件・成功184・失敗274）からの差は、追加したロックのテスト4件の失敗（`relation "peer_groups"` など。未実装）だけ |
| `docker compose exec -T web npm test`（同上） | 実行できた 459件: 成功 302・失敗 157、読み込みで止まる6ファイル（前回と同じ）。`App.notifications.test.tsx` は30件すべて失敗（ヘッダーの「お知らせ」が無い。未実装）。`group-layout.test.ts` は `./group-layout` が無く読み込みで止まる |
| `docker compose exec -T api npm run lint`・`format:check` | 成功 |
| `docker compose exec -T web npm run lint`・`format:check` | 成功 |
| `docker compose exec -T api npm run typecheck`・`web` | 失敗。直したファイルに出る誤りは未実装の項目・モジュール（`SeedSummary.interfaces`・`./seed-report`・`./group-layout`・`GRAPH_TOKENS.groupGrid` など）だけ |
| 仮のテーブルでのロックの確かめ（§3.1） | 4件とも、ロックを取らない処理で見分けられた |

## 6. 変えたファイル
- `packages/api/src/routes/group-invitations.test.ts`（ロックのテスト4件、確率的なテストの限界のコメント、413 の問い合わせ0回）
- `packages/api/src/routes/peer-groups-detail.test.ts`（PG-5-04 の前提の確かめ、補ったテストの名前）
- `packages/api/src/routes/peer-groups-create.test.ts`・`packages/api/src/db/seed.test.ts`（トリガーを作る前に消す）
- `packages/api/src/test/global-setup.ts`（残ったトリガーを消す）
- `packages/api/src/test/graph-g.ts`・`packages/api/src/routes/sprint2-methods.test.ts`（G+ の id）
- `packages/web/src/App.notifications.test.tsx`（件数の確かめ3か所）
- `packages/web/src/graph/group-layout.test.ts`（G2 は実装の位置で数える、同点の規則）
- `docs/sprints/sprint-2-checklist.md`（R1 の実行順、名前、C2-A1・C2-A2・C2-330・C2-430・C2-630・C2-640・C2-R2a・C2-106）

## 7. 受入条件 ↔ テストの対応表（変わったところだけ。ほかは前回の報告 §8 のまま）
| ID | テスト |
|---|---|
| PG-3-22 | web `App.notifications.test.tsx`（5件。1回のテストは応答 5、101件のテストは最後の応答 3 で確かめる）、`notifications/view.test.ts` |
| PG-4-08 | api `routes/group-invitations.test.ts`（結果の確かめ3件をそれぞれ10回＋ロックの決定的な確かめ4件） |
| PG-4-09 | 同（5件。DB 接続エラーの状態で問い合わせ0回を追加） |
| PG-4-22 | web `App.notifications.test.tsx`（3件。承認・辞退の後のバッジが取り直した値 7） |
| PG-4-30 | 確認手順書 C2-430（手順6 を誘える人の一覧に出ないことに） |
| PG-5-04 | api `routes/peer-groups-detail.test.ts`（6件。大文字で文字が変わる前提を確かめる） |
| PG-6-24 | web `graph/group-layout.test.ts`（G2 は実装の位置の重なりの数、同点は §4.6.2 の8 の規則） |
- 未カバー: なし

## 8. 申し送り
- developer: ロックのテストは別の接続（テスト用のプールから1本）でグループの行を持つ。プールの上限（既定10）に余裕がある前提。承認・辞退は「誘いの行をロックなしで読む → グループの行を `FOR UPDATE` → 誘いの更新」の順でないと (c) が落ちる（data-model §2.10 のとおり）
- developer: `global-setup.ts` に残ったトリガーを消す処理を足した。担当の都合で戻す場合は、各テストの作る前の `DROP TRIGGER IF EXISTS` は残してほしい
- 動作確認（モードC）: 確認手順書の「R1 の実行順」で行う。C2-630 の `groups.total` は API の件数との一致で見る

## 9. 社内フック対策の確認
- テスト・手順書・報告に認証情報らしき値・Cookie の値を書いていない。仮のテーブルの確かめも接続先は `TEST_DATABASE_URL` から読んだ
- `.env` は読んでいない。誤検知されやすい綴りを使っていない
