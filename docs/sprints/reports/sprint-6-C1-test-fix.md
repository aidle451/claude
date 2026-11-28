# Sprint 6 サイクル1 テスト設計レビューの指摘の反映（tester）

- 担当: tester（テストファイル・テスト用の部品・E2E だけを直した・足した。プロダクトのコードは変えていない。コミットしていない）
- もとの指摘: `docs/sprints/reports/sprint-6-C1-test-review.md`（重大 0／要修正 2／提案 6。提案の「細かい点」は3つに分けて答える）
- 結論: 要修正 2件はどちらも反映。提案は 7項目のうち 6項目を反映、1項目（グループを力の計算に入れることの確かめ）は受入条件に無いので見送り、architect への申し送りにした
- Docker は起動したまま（止めていない・`down -v` していない）。E2E を1件流したので、開発 DB はシードの直後の状態

## 1. 指摘ごとの回答

| # | 指摘 | 回答 | 中身 |
|---|---|---|---|
| 要修正1 | 切り替えた後に名前の間引きをネットワークの位置でやり直したことを画面で確かめていない | **反映** | 下の §2.1 |
| 要修正2 | 配置の関数が種別と名前の組で似ている度を数えることを、配置の側で確かめていない | **反映** | 下の §2.2 |
| 提案1 | E2E で位置を読む前の待ちが輪の目安の数だけ | **反映** | `e2e/network-view.spec.ts` の `choose` で、輪の目安に加えて「点の位置が押す前から変わり、続けて2回読んで同じ」まで `expect.poll` で待つ |
| 提案2 | スマホで同心円に戻した時のずらしの前提が無い | **反映** | `App.mobile-graph-view.test.tsx` の最後の S2-3-29 で、選ぶ人を「同心円の最初の表示でいちばん下の人」に替え、(a) 選ぶ前に同心円の位置で revealPan が null でなく 0・0 でないことを前提として確かめる、(b) 戻した後の期待も `?? {0,0}` をやめ、null でなく 0・0 でないことを確かめてから比べる。ずらしを呼ばない実装で落ちる |
| 提案3 | シードの写しと db:seed のずれを見つける手段が無い | **反映**（api の結合テスト） | 新しい `packages/api/src/routes/network-seed-copy.test.ts`: scb_test に seed を入れ、山田 太郎 でログインして (1) 山田 太郎 の id が写しの id と同じ (2) `GET /peers/{id}/network?depth=3` の応答が `SEED_NETWORK` と丸ごと同じ（id・名前・hop・多さ・インターフェース・すべての線と strength） (3) `GET /peers` の subnet が `SEED_SUBNET` と同じ、を確かめる。写しは web のファイルを相対の道で読み込む（api のコンテナにも `/app` 全体がある） |
| 提案4 | グループを「同じ力の計算に入れる」と「メンバーの重心に置く」の違いが分からない | **反映しない**（理由: 受入条件に無い。レビューも「足すなら architect が条件にしてから」としている） | §4 の申し送り1 |
| 提案5 | T6-4-03 で注釈の中に名前が出るだけで「使われている」と数える | **反映** | `tokens-s6.test.ts` に `withoutComments`・`usedInCode` を足し、T6-4-03 は注釈の外だけを数える（CSS は `/* */`、TS・TSX はそれに加えて行の `//` から後ろ。`http://` のような `:` の直後は除く）。`GRAPH_TOKEN_SOURCE` の文字列は残る。T6-4-01（消した12個）は注釈も含めて数える厳しい形のまま |
| 提案6a | `network-labels.test.ts` の「7つのキャンバスのすべてで記録が出ている」が前のテストに頼る | **反映** | 記録の1行を作る `recordLine` を関数にし、各キャンバスのテストはそれを出力、まとめのテストはその中で7回呼ぶ（`-t` で一部だけ流しても独立） |
| 提案6b | `network-layout.test.ts` の道具の見出し「F-N3 の P・Q で 0」を確かめていない | **反映** | `jaccardOf(F-N3 の P, Q) === 0` を足した |
| 提案6c | S2-3-27 の後半「探し直しは今までどおり」をネットワーク表示のままで確かめるテストが無い | **反映**（テストを足した） | `App.graph-view.test.tsx` に「探した結果がある時にネットワーク表示のまま、お知らせで承認すると、最後の条件（防災）で GET /search を1回だけ呼び直し、表示はネットワークのまま新しい応答の配置」を足した |

## 2. 要修正の反映の中身

### 2.1 要修正1（名前の間引きのやり直しを画面で確かめる）
- 新しい道具 `packages/web/src/test/network-label-items.ts`: 単体の `seedItems` をここへ移し（`seedNetworkLabelItems`）、`SEED_NO_MATCH`・`seedNetworkFit`・`seedNetworkLabelSides(w, h, args, order)` を置いた。`network-labels.test.ts` はこれを使う形に直した（中身は同じ。結果の数も同じ）
  - `order` は画面の点の順。多さが同じ点の名前の順（`toLabelItems` の並びで決まる）を画面と同じにするため。位置・大きさ・名前は応答と仕様の式からテストの側で作る
- `App.graph-view-seed.test.tsx` に足したテスト（S2-3-17 (3)）
  1. 552×450・398×370・375×517 でネットワークに切り替えると、すべての点のクラス（`label-hidden`・`label-above`）が、同じネットワークの位置と拡大率から本番の `toLabelItems`・`placeLabels` で計算した結果と一致し、`overlapsOf(pointsOfCy(cy), zoom, { dots: false })` が空（3件）
  2. 552×450 でネットワークにしてから同心円に戻すと、すべての点の名前の出し方が切り替える前の同心円の時と同じ（1件）
  - 「数」でなく「同じ入力からの結果が一致する」比べなので、範囲の線引き 10 に触れない
- S2-3-17 (6) の2件: 鈴木 一郎 に置き換える前に、「画面の隠れた 1次の人の集まり ＝ 同じ入力から計算した集まり」を確かめるようにした（置き換えで素通りしない）

### 2.2 要修正2（配置の側で種別と名前の組を確かめる）
- `test/network-fixtures.ts` に `FN1_SAME_NAMES`・`FN4_SAME_NAMES` を足した（塊B を {技術 a1・活動 a2・思い a3}。種別と名前の組では塊の間 0・塊の中 1 で F-N1・F-N4 と同じ、名前だけでは全組が 1）
- `network-layout.test.ts` に足したテスト（4件）
  1. 前提: 2つの応答で、組で比べると A1–B1 が 0、B1–B2 が 1、名前だけで比べると A1–B1 が 1
  2. `FN1_SAME_NAMES` で塊が分かれる（S2-3-07 と同じ条件）
  3. `FN4_SAME_NAMES` で塊が分かれる（線は塊をまたぐ組だけなので、似ている度でしか分かれない）
  4. α（`netAttract`）を 0 にすると 3 の条件が落ちる（たまたま通る入力でない）

## 3. 実行したコマンドと結果（すべて Docker の中）

### 3.1 今のリポジトリ（実装なし）
| コマンド | 結果 | 前回（`sprint-6-C1-test.md` §2）との差 |
|---|---|---|
| `docker compose exec -T web npm test` | ファイル 9 失敗・95 成功。テスト 28 失敗・2181 成功 | 同じ数。足したテストは、読み込めない5ファイル（`./network-layout` が無い）の中なので、件数に出ない。既存のテストの失敗は 0 |
| `docker compose exec -T api npm test` | 48 ファイル・707 件すべて成功 | +1 ファイル・+3 件（`network-seed-copy.test.ts`。今のシードと写しが同じことを確かめた） |
| `docker compose exec -T api npm test -w @scb/shared` | 9 失敗・10 成功 | 同じ |
| `docker compose exec -T web npx vitest run`（変えた6ファイル） | `tokens-s6` は 14 失敗・1 成功（前と同じ）。T6-4-03 の「ほかから名前の出てこないトークン」の一覧は前と同じ（`--graph-net-*` 11個と残す3つ）で、注釈を除いても誤って増えない。ほか5ファイルは読み込みで失敗 | 同じ |
| `docker compose exec -T web npm run typecheck` | 失敗。誤りは `network-layout` が無い TS2307 だけ（7か所。足した道具 `network-label-items.ts` の1か所を含む） | 期待どおり |
| web・api・shared の lint、api の typecheck、`typecheck:e2e` | 成功 | — |
| `format:check`（web・api・ルート） | 成功（web の2ファイルは prettier で整えた後） | — |
| `docker compose run --rm e2e e2e/network-view.spec.ts --project=pc -g "S2-3-42"` | 1 失敗。理由は切り替えの部品が無いこと（radiogroup「図の表示」の文字を押せずに時間切れ）。`choose` の書き換えで別の誤りは出ない | 期待どおり（全件は前回と同じ理由で落ちるので、1件で確かめた） |

### 3.2 参照の実装で流した（前回 §2.3 と同じ方法。リポジトリの外）
- 参照の実装（作業用の一時フォルダの物）を web のコンテナの `/tmp` に置き、vitest の別名で `./network-layout`・`./tokens`・`@scb/shared` をそれに向けて流した。終わった後にコンテナの `/tmp` から消した
- 配置・名前の単体（`network-layout`・`network-labels`・`label-place-index` の3ファイル 142 件）: **140 成功・2 失敗**。落ちた2件は前回と同じ「本物のファイルの文字を読む」確かめ（参照の実装では読めない。期待どおり）。足した4件はすべて成功
- 名前だけで比べる壊し方（参照の実装の似ている度を名前だけの集合にした）: 足した `FN1_SAME_NAMES`・`FN4_SAME_NAMES` の2件が**落ちる**（ほかの配置のテストは通る。レビューの失敗シナリオのとおり、今までのテストだけでは見つからなかった）
- 画面のテスト3ファイル（51 件）: 49 失敗・2 成功（前提のテスト）。足した・直したテストはすべて「radiogroup『図の表示』が無い」で落ち、その前の準備（スマホの同心円の前提 revealPan が 0 でないこと、シードの開き方）は通っている
- 要修正1 のテストが「正しい実装で通り、やり直さない実装で落ちる」ことの確かめ（使い捨ての確かめをリポジトリの外で流した）: 本物の画面を同心円で開いた後、点の位置を手でネットワークの位置にし、グループの labelRoom を false にして本番の `applyLabelPlacement` を呼ぶと、3つのキャンバスすべてでクラスが道具の計算と**違い 0件**、名前の箱どうしも重ならない。拡大率も画面と道具で一致（552×450 で 1、398×370 で 0.959…、375×517 で 0.973…）。一方、同心円のままのクラスは道具の計算と 26件・11件・11件違う（やり直さない実装は落ちる）
- 型: 参照の実装を置いた web の src の写し（コンテナの `/tmp`）で `tsc --noEmit` を流し、参照の実装のファイル以外に型の誤りが無いことを確かめた

## 4. 申し送り（担当が tester 以外のもの。変えていない）
1. **architect へ（提案4）**: 範囲の線引き 5「グループもピアと同じ力の計算に入れる」を、「メンバーの重心に置いてからほどくだけ」の実装と見分ける受入条件が無い。条件にするなら、例として「メンバーは塊A だが、インターフェースは塊B と同じグループが、メンバーの重心より塊B 寄りに来る（重心からの距離が 0 より大きい程度）」。条件ができれば tester がテストを足す
2. **developer へ**: 名前の間引きの画面のテスト（S2-3-17 (3)）は、切り替えの後の点のクラスを、点の並び（`cy.nodes()` の順）で `toLabelItems` に渡した結果と比べる。名前の間引きは今の `applyLabelPlacement`（`cy.zoom()` を使う）をそのまま呼べば合う（§3.2 で確かめた）。切り替えの時は位置と `cy.viewport(viewportFor(…))` を先に当ててから間引くこと
3. **developer へ**: E2E の `choose` は、押した後に点の位置が変わって落ち着くまで待つ。切り替えで位置を一度に替える（`cy.batch`）作りならそのまま通る

## 5. 受入条件とテストの対応表（前回 §3 からの差分だけ）
| 受入条件 | 足した・直したテスト |
|---|---|
| S2-3-01・S2-3-07 | network-layout.test.ts: `FN1_SAME_NAMES`・`FN4_SAME_NAMES` で塊が分かれる、α = 0 で落ちる、前提（組で 0・名前だけで 1） |
| S2-3-17 (1) | network-labels.test.ts: まとめのテストを独立させた |
| S2-3-17 (3) | App.graph-view-seed.test.tsx: 3つのキャンバスで画面のクラス ＝ 同じ入力の計算、名前の箱が重ならない。同心円に戻すとクラスが元どおり |
| S2-3-17 (6) | App.graph-view-seed.test.tsx: 置き換えの前に、画面の隠れた 1次の人 ＝ 計算の集まり |
| S2-3-27 | App.graph-view.test.tsx: ネットワーク表示のままの探し直し（ADR 0011 決定 13） |
| S2-3-29 | App.mobile-graph-view.test.tsx: 同心円に戻した時のずらしが 0 でない前提 |
| S2-3-40・S2-3-42 ほか E2E | network-view.spec.ts: `choose` の待ち |
| T6-4-03 | tokens-s6.test.ts: 注釈の外だけを数える |
| 前提のデータ（シード） | api の network-seed-copy.test.ts: 写しと今のシードの応答・サブネットが同じ |
- 未カバー: 前回と同じ（人が確かめる S2-3-60〜64・95〜97 は手順書。S2-3-70 は api の既存のテスト）

## 6. 変えた・足したファイル
| ファイル | 種類 |
|---|---|
| `packages/web/src/test/network-label-items.ts` | 新規（道具） |
| `packages/api/src/routes/network-seed-copy.test.ts` | 新規（api の結合テスト） |
| `packages/web/src/test/network-fixtures.ts` | 直した（`FN1_SAME_NAMES`・`FN4_SAME_NAMES`） |
| `packages/web/src/graph/network-layout.test.ts` | 直した |
| `packages/web/src/graph/network-labels.test.ts` | 直した |
| `packages/web/src/graph/tokens-s6.test.ts` | 直した |
| `packages/web/src/App.graph-view-seed.test.tsx` | 直した |
| `packages/web/src/App.graph-view.test.tsx` | 直した |
| `packages/web/src/App.mobile-graph-view.test.tsx` | 直した |
| `e2e/network-view.spec.ts` | 直した |
