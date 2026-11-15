# Sprint 5 サイクル1 テスト設計レビューの反映（tester・モードA の続き）

- 対象の指摘: `docs/sprints/reports/sprint-5-C1-test-review.md`（重大 0・要修正 5・提案 10）
- あわせて反映: `docs/sprints/reports/sprint-5-C1-ui-test-q.md`（ui-designer の回答。`docs/design/ui/mobile.md` §5.2 の高さの印 `data-sheet`、§9「PC → スマホのフォーカス」を読んだ）
- プロダクトのコードは変えていない。触ったのはテスト・テストの手助け（`packages/web/src/test/mobile-screen.ts`）・`e2e/`・手順書だけ

## 1. 指摘への回答（全件）

| # | 重大度 | 指摘 | 回答 | どう直したか |
|---|---|---|---|---|
| 1 | 要修正 | E2E (8) の「1次は候補に出ない」が描く前に通る | 反映 | `e2e/support/app.ts` の `searchByInterface` を、応答（200）の本文を読み、見出し `#search-peers-title` が見えて「ピア（n人）」の n が応答の件数になるまで待ってから返す形にした（戻り値は `{ list, results, body }`）。(8) では (a) 応答に佐藤 花子の id が無い (b) `peerTotal` が (2) の総数からちょうど1人減る（(2) と (8) の違いは2人がつながったことだけ）(c) 結果の欄全体（見出しの親）に佐藤 花子の行のボタンが無い (d) 応答の先頭の候補が画面に見える（0人なら「当てはまるピアはいません。」が見える）を確かめる。「結果が描かれた上で佐藤 花子だけが無い」になった。シードの人は乱数で決まるので、別の候補は名前を書かず応答の先頭で選んだ |
| 2 | 要修正 | 「全体を表示」の後に呼ぶことが確かめられていない | 反映 | `App.mobile-reveal.test.tsx` の該当テストで、シートの上端をキャンバスの上から 120 にした（見えている所の高さ 120 > 96 なのでずらせる。枠の y は 48〜72）。前提として「最初の表示（全体を表示と同じ位置）では高橋 四郎が枠の外」を `expect` で確かめてから、選ぶ → 利用者の操作で図を動かす（`dragpan`）→「全体を表示」→ 枠に入る、を見る。呼ばない実装では「全体を表示」で戻った位置（y≈110）が枠の外なので落ちる。シートが開いたままであることも確かめる |
| 3 | 要修正 | 手順書に `--repeat-each=2` が無い | 反映 | 手順書 S4-2-30 に 4「`docker compose run --rm e2e --repeat-each=2` → 終了コード 0、4 passed（2プロジェクト × 2回）・4 skipped、2回目の始めの状態の確かめで落ちない」を足した。番号を 1〜7 に振り直し、1・2 にも passed・skipped の数を書いた |
| 4 | 要修正 | PC → スマホの「たたむ」のフォーカスの行き先を確かめていない | 反映 | `App.side-pane.test.tsx` の FB3-2-21 の読み替えのテストを「`document.activeElement.id` が `graph-center-title`、inert の中でない、タブは『つながり』のまま（『探す・一覧』に替えない）」に強めた。`App.mobile-resize.test.tsx` に §9 の残りの行を足した（下の 2.1） |
| 5 | 要修正 | S4-1-04 (6)(7)(9) の片側だけ | 反映 | `App.mobile-ops.test.tsx` に3件足した: (7)「探す・一覧」の図の一覧から自分がメンバーの「防災テックの会」を選び、詳細シートのグループの詳細の「接続の申請」で「賛成する」「反対する」→ それぞれ approve・reject が1回、結果の文（`voteResultText` のとおり）、成立した時だけ図を1回取り直す、グループの詳細は取り直さない、シートは開いたまま（2件）。(6) 詳細シートから届いた申請を「辞退する」→ decline が1回、シートの中で「つながりを申請する」に戻る（1件）。賛否のボタンが inert の中にないことも確かめる |
| 6 | 提案 | 成功の後の取り直しの回数も見る | 反映 | (4) 取り消しの後に探し直しが1回だけ、(6) 詳細からの承認の後に図の取り直しが1回だけ（読み込み中を出さない）、(9) 参加の後に図の取り直しが1回だけ、を足した（50ms 待ってから回数が増えていないことも見る） |
| 7 | 提案 | シートの高さは `data-sheet` で読む | 反映 | `mobile-screen.ts` の `sheetSize()` を `data-sheet` で読む形に替えた（印が無ければ null）。帯のボタンがある時は文言（低い＝「広げる」、広い＝「縮める」）が印と合うことも確かめる。`isSheetOpen()` に `data-sheet` があることを足し、`sheetMark()` を足した。これで「低く開く」の確かめは帯のボタンの作りに依らない |
| 8 | 提案 | CSS で低い・広いとトークンの組を確かめる | 反映 | `layout-css-s5.test.ts` に2件: `data-sheet="low"` の規則の max-height が `var(--sheet-low-max-height)`（85% の方ではない）、`"high"` が `var(--sheet-max-height)`（低い方ではない） |
| 9 | 提案 | 「その選択の決まりの脈打ちだけになる」の後半 | 反映 | `App.mobile-pulse.test.tsx` の「待っている間に『見る』」のテストで、「防災テックの会」が選ばれていること、注目の線が3回脈打つこと、注目の線（`is-focus-edge`）でない線が脈打たないことを足した。脈打ちを全部止める実装は落ちる |
| 10 | 提案 | テスト名の「選択は残る」を確かめる | 反映 | 「図で見る」（T5-2-21）: 先に「探す・一覧」の図の一覧で佐藤 花子を選んでシートを開いてから承認し、押した後（取り直した図）も `is-selected` が佐藤 花子のままであることを確かめる。「この人のつながりを見る」（S4-1-24）: 中心が替わった後も佐藤 花子が選ばれていて、選択中の行に「詳細を開く」があることを確かめる |
| 11 | 提案 | 前提を if で包まない | 反映 | `App.mobile-reveal.test.tsx` の「中心も枠に入れる」で、前提（鈴木 一郎と中心の縦の差が枠の高さ以下）を `expect` で確かめてから本体を確かめる形にした |
| 12 | 提案 | 飛ばすテストの beforeEach を走らせない | 反映 | `e2e/demo.spec.ts` を `test.describe` 2つに分け、それぞれの中で `test.skip(({ isMobile }) => …)`（フィクスチャを受け取る形）の後に `beforeEach`（シードの入れ直しと始めの状態の確かめ）を置いた。Playwright の説明どおり、飛ばす側では describe の中のフックも走らない。1回の実行でシードの入れ直しは2回（`--repeat-each=2` で4回）になる |
| 13 | 提案 | 押す座標に別の部品が重なっていないか | 反映 | `e2e/support/graph.ts` の `pressPoint` で、押す直前に `page.evaluate` で `document.elementFromPoint(x, y)` が `.graph-canvas` の中かを真偽値だけで返し（ADR 0012 の 8 の 1）、外なら「〇〇の点の上に別の部品が重なっていて押せない」で落とす |
| 14 | 提案 | 始めの状態の確かめの要求の文脈 | 反映（コメント）。ADR の書き方は architect へ | `expectInitialState` のコメントに理由を書いた: `page.request` はブラウザと Cookie を共有するので、ここでのログインが (1) の画面のログインの前の状態を変える。使い捨ての文脈なら Cookie はその中だけで、`dispose` で捨てる。ADR 0012 の 6 の書き方（「`page.request` か、使い捨ての要求の文脈」）を合わせるかは architect の判断（オーケストレーターへ渡す） |
| 15 | 提案 | 手順書を手順だけで実行できる粒度に | 反映 | S4-2-30 の 5 を4段に分けた: id を引く curl、`POST /api/v1/session` に `{"peerId":"<山田 太郎の id>"}` を送り `-c <作業用の Cookie のファイル>` で保存（200）、確かめの curl、ログアウトしてファイルを消す（値は書かない・中身を開かない）。FB4-1-30 の 3 に、名前の箱は `renderedBoundingBox` の名前だけを含める引数（`includeNodes: false`・`includeEdges: false`・`includeLabels: true` ほか）で読み、`{ x1, y1, w, h }` の数だけの物にして返す、点の箱は `includeNodes: true, includeLabels: false` で読む、と書いた |

## 2. ui-designer の決めたことを確かめるテスト

### 2.1 PC → スマホのフォーカス（mobile.md §9）
`App.mobile-resize.test.tsx` に7件・`App.side-pane.test.tsx` の1件を強めた。

| フォーカスがあった所（PC） | 確かめること | テスト |
|---|---|---|
| 左の「たたむ」 | `#graph-center-title`、タブは「つながり」 | side-pane（強めた） |
| ヘッダーの右の「お知らせ」「ピアグループを作る」「ログアウト」（押していない） | `#graph-center-title`、inert の外、タブは「つながり」 | resize 3件 |
| 左のペインの「相手を探す」の入力 | 同上（「探す・一覧」に替えない） | resize 1件 |
| 左のペインの探した結果の行 | 同上 | resize 1件 |
| 何も選んでいない時の右の詳細の見出し | 同上、シートは閉じたまま | resize 1件 |
| 人を選んでいる時の右の詳細の見出し | 動かさない（`#detail-title` のまま。シートが低く開く） | resize 1件 |
| 替わる前から body | 動かさない（body のまま） | resize 1件 |
- 既存の「ヘッダーの『お知らせ』（お知らせを出していた）→ `#detail-title`」はそのまま（§9 の表と合う）

### 2.2 シートの高さの印 data-sheet（mobile.md §5.2）
`App.mobile-sheet.test.tsx` に4件。何も選んでいない時は無い → 選ぶと `low` → 「広げる」で `high` → 「縮める」で `low` → 閉じると外れる → 開き直すと `low`／中身が収まる時（「広げる」が出ない）も `low`／お知らせ・作るのパネルの間は無い／PC では無い。CSS の組は上の #8。手助けの `sheetSize()`・`isSheetOpen()` も印で読む（#7）

## 3. 実行したコマンドと結果

| コマンド | 結果 |
|---|---|
| `docker compose exec -T web npm test` | 91 ファイル（成功 73・失敗 18）、**1882 件（成功 1648・失敗 234）** |
| `docker compose exec -T web npm run lint` | 成功（警告 0） |
| `docker compose exec -T web npm run format:check` | 成功 |
| E2E の整形 `docker compose exec -T -w //app web npx prettier --check --ignore-path //dev/null e2e/demo.spec.ts e2e/support` | 成功 |
| `docker compose exec -T web npm run typecheck` | 失敗 1件だけ（前回と同じ）: `src/graph/reveal.test.ts` の `./reveal` が無い（実装前のため） |
| E2E の実行・型チェック | まだ流せない（e2e のサービス・設定・`e2e/tsconfig.json` が無い。前回の報告 §4 のとおり、developer の導入の後） |

### 3.1 前回（`sprint-5-C1-test.md`、1865 件・成功 1648・失敗 217）との差
- 件数 +17（足したテスト）、失敗 +17、成功 ±0
- 内訳

| ファイル | 前回 失敗/件数 | 今回 失敗/件数 | 差の理由 |
|---|---|---|---|
| `App.mobile-ops.test.tsx` | 19/19 | 22/22 | 詳細シートからの賛成・反対・辞退の3件（下のタブが無い） |
| `App.mobile-resize.test.tsx` | 9/10 | 17/18 | PC → スマホのフォーカスの7件と、ヘッダーの右の3つで1件ずつ（下のタブが無い）＝計8件 |
| `App.mobile-sheet.test.tsx` | 19/22 | 23/26 | 高さの印の4件のうち3件（`data-sheet` が無い）。PC で付かない1件は今も成功。「この人のつながりを見る」は前回は空で成功していたが、「選択は残る・『詳細を開く』がある」を足したので失敗に替わった（「詳細を開く」が無い） |
| `screens/layout-css-s5.test.ts` | 7/9 | 9/11 | `data-sheet` ごとの max-height の2件（規則が無い） |
| `App.mobile-pulse.test.tsx` | 12/13 | 12/13 | 件数は同じ。強めた2件は前から失敗（下のタブが無い） |
| `App.mobile-reveal.test.tsx` | 9/10 | 9/10 | 件数は同じ。強めた2件は前から失敗（シートが無い） |
| `App.side-pane.test.tsx` | 2/11 | 2/11 | 件数は同じ。強めた1件は前から失敗（下のタブが無い） |
- 手を付けていない 73 ファイルはすべて成功のまま（劣化なし）。足したテストはどれも、下のタブ・詳細シート・`data-sheet`・フォーカスの移し方が無いことで失敗する（期待どおり）

## 4. 受入条件 ↔ テストの対応表（前回 §2 からの差だけ）
| 受入条件 | 足した・強めたテスト |
|---|---|
| S4-1-02 | `App.mobile-sheet.test.tsx`「シートの高さの印 data-sheet」（low で開く・パネルの間は無い） |
| S4-1-04 | `App.mobile-ops.test.tsx` (6) 辞退、(7) 詳細シートからの賛成・反対、(4)(6)(9) の取り直しの回数 |
| S4-1-05 | `App.mobile-resize.test.tsx` の PC → スマホのフォーカス 7件、`App.side-pane.test.tsx`（行き先 `#graph-center-title`） |
| S4-1-06 | `App.mobile-sheet.test.tsx`「PC では人を選んでも付かない」 |
| S4-1-21 | `layout-css-s5.test.ts` の `data-sheet` ごとの max-height 2件 |
| S4-1-24 | 「この人のつながりを見る」で選択が残る |
| S4-1-26 (2) | 「全体を表示」の後（呼ばなければ枠の外の前提つき）、「中心も枠に入れる」の前提を expect に |
| S4-1-29 | 高さの印（広げる・縮める・閉じる・開き直す、収まる時も low） |
| S4-2-01 | `e2e/demo.spec.ts` (8) の除外（描かれた後に、応答・総数・画面で確かめる） |
| S4-2-04 | 手順書 S4-2-30 の 4（`--repeat-each=2`）、describe で分けて飛ばす側の入れ直しを無くした |
| T5-1-02 | `e2e/support/graph.ts` の押す座標の重なりの確かめ |
| T5-2-20 | 「待っている間に『見る』」で選択の決まりの3回の脈打ち |
| T5-2-21 | 「図で見る」で選択が残る |
| FB4-1-30 | 手順書の名前の箱の読み方 |
- **未カバー: なし**（前回と同じ）

## 5. 仕様への疑問・申し送り（オーケストレーターへ）
1. **ADR 0012 の 6 の書き方**（#14）: 準備の API は「ブラウザの文脈の要求（`page.request`）」と書かれているが、始めの状態の確かめは使い捨ての要求の文脈で行っている（ブラウザの Cookie を汚さないため。理由はコードのコメントに書いた）。ADR を「`page.request`、またはブラウザと Cookie を共有しない使い捨ての要求の文脈」に合わせるかを architect に決めてもらいたい
2. **「全体を表示」のテストの前提**: 「最初の表示と『全体を表示』の位置は同じ」（graph-style.md の `viewportFor` で最初の表示に戻す）を前提にした。前提が崩れた時は「前提が崩れた」の文で落ちるので、原因は分かる
3. **E2E (8) の総数の確かめ**: (2) から (8) までの違いが「2人がつながったこと」だけであることに頼る。デモの流れに別の操作を足す時は、この確かめを見直す
4. 作業の途中、一時ファイルの出力先の書き方の誤りで、web のコンテナの中に作業用のフォルダ（`packages/web/` の下）が一度できた。その場で消し、`git status` に残っていないこと・整形の確かめが通ることを確かめた

## 6. 変更したファイル
- web: `src/App.mobile-ops.test.tsx`・`src/App.mobile-pulse.test.tsx`・`src/App.mobile-resize.test.tsx`・`src/App.mobile-reveal.test.tsx`・`src/App.mobile-sheet.test.tsx`・`src/App.side-pane.test.tsx`・`src/screens/layout-css-s5.test.ts`・`src/test/mobile-screen.ts`
- E2E: `e2e/demo.spec.ts`・`e2e/support/app.ts`・`e2e/support/graph.ts`
- 手順書: `docs/sprints/sprint-5-checklist.md`
- この報告: `docs/sprints/reports/sprint-5-C1-test-fix.md`
