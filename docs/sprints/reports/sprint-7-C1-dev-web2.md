# Sprint 7 サイクル1 開発（web の2つ目。T7-4・T7-5・T7-6・T7-7）

- 担当: developer
- 日付: 2026-12-08
- 結論: web の全テスト **109 ファイル・2513 件すべて成功**（79 秒）。型チェック・Lint（警告 0）・整形の確かめもすべて成功。tester の報告（`sprint-7-C1-test-fix.md` §3.1）で実装待ちだった web の 33 件のうち、今回の受け持ち（T7-5 の 6件・T7-6 の 23件）はすべて通った（T7-1 の分は 9b06f6f で済み）

## 1. 何をしたか

### T7-4 グループを力の計算に入れることの確かめ
- 配置のコードは変えていない（設計の見込みどおり、今の作りで満たす）。`graph/network-layout-groups.test.ts` の全件（T7-4-01〜05 と、テスト設計レビューの提案1 の1件）が今の作りで通ることを、単独と全件で確かめた

### T7-5 スマホの空の文（案1。範囲の線引き 6。`mobile.md` §17）
- `screens/GraphPane.tsx`
  - 出し分けの条件 `emptyInSummary = mobile && empty`（`mobile` は「PC の配置か」の hook の逆、`empty` は今の `isEmptyNetwork`）。CSS の `@media` だけで出し分けない（§17.9）
  - `mobile && empty` の時だけ: `.graph-summary-row` に `data-empty="true"`、見出し（h3）と人数（`dl`）に `visually-hidden` を足す（DOM に残し、見た目だけ隠す）、行の最後に `<p class="graph-summary__empty" aria-hidden="true">`（文は今の `emptyMessage`）
  - 帯の中の `.graph-message__empty` は、同じ条件の時だけ `visually-hidden` を足す（`role="status"` の場所・中身の順は変えない）
  - クラスを足す小さな関数 `withHidden` を足した
  - 読み込み中（`load.kind === 'loading'`）は `network` が null なので `empty` が偽になり、今どおり「人数を読み込み中…」。エラーはまとめの行ごと出さない（今のまま）。静かな取り直しの間は今出している図で決める（追加の状態を持たない）
  - PC は `data-empty`・見える文・隠す印のどれも付かない（今のまま）
- `screens/mobile.css`（スマホの `@media (max-width: 1023px)` の中）: `.graph-summary__empty { flex-basis: 100%; margin: var(--space-0); color: var(--color-text-sub); line-height: var(--line-height-body); overflow-wrap: anywhere; }`。文字の大きさは書かない（行の `--font-size-sm` を受け継ぐ）。新しいトークンは足していない
- 図の部品 `GraphCanvas` は変えていない

### T7-6 R2 を 192 に（範囲の線引き 5）
- `graph/tokens.ts` の写し `GRAPH_TOKENS.groupReachWide` を 144 → **192**（`tokens.css` は ui-designer が 192 にしてある）。理由の注釈を足した
- `graph/group-layout.ts` の注釈「R の 1.5倍まで探す」を「R の 2倍（Sprint 7 で 1.5倍から変えた。T7-6）」に直した（注釈だけ。処理は変えていない）

### T7-7 「たたむ」の名前の書き方
- 文書だけ（ui-designer 済み）。`search.md` §1.4 の文（見える文字は `aria-hidden`、名前は隠した文の全文1つ）と `SidePane.tsx` の作り（`visually-hidden` の「探す・一覧をたたむ」／「探す・一覧を開く」、見える文字は `aria-hidden`）が一致していることを確かめた。実装は変えていない。`App.side-pane.test.tsx` は期待を変えずに通る（T7-7-02）

## 2. T7-6-01 の計算を実装の値でやり直した結果

### 2.1 方法
- この回に新しく書いた一時のスクリプト（リポジトリの外の作業用フォルダ `scratchpad/t76b/`）で、ホストの Node 24 で動かした。`group-layout.test.ts` の補助（型・数え直し `recount`・`selectedOverlaps`・`initialLabels`・入力 `inputs`・`CANVASES`）をその場で写し、テストの定数 `R2` の代わりに**実装の写し `GRAPH_TOKENS.groupReachWide` の値（192）**を読む形にした。本番の純関数（`groupPositions`・`placeLabels`・`graphScale` ほか）は読み込むだけ
- 比べるために、同じスクリプトで写しの値を一時的に 144 に替えた計算も流した（実行の中だけ。ファイルは変えていない）
- 入力 7つ（5つ・4つ・6つ・実シード・実シード＋中心だけ・デモの後の形・デモの流れの後の形 `'flow'`）× キャンバス 17（`CANVASES` の 12 と、390×380・375×365・398×355・398×377・398×328）

### 2.2 結果（`sprint-7-C1-dev-calc.md` の実装の前の計算と全件一致）
- 本物の `groupPositions` の位置・`labelRoom` と数え直しの食い違い（H5）: **0**（192・144 とも）
- **T7-6-02 合格**: デモの流れの後の形の 375×513・375×517・375×373 で「防災テックの会」は **段3・71・(48,0)・自分と 原田 颯太 の点に重なる → 段2.5・153・(−48,128)・下・重なりなし**
- **T7-6-03 合格**
  - 段が悪くなった（段の番号が増えた）グループ: **0**。位置か段が変わったのは 11件で、すべて段3・段4 → 段2.5（計算の前の報告 §3.1 の表と同じ 11件・同じ値）
  - 段6: 0。3周目の外: 0。段3 の数（全入力・全キャンバスの合計）: 5 → 1（残るのは記録だけの 320×318 の flow の「試合の日をもっと楽しく」。144 の時と同じ）
  - 選んだ時の名前が重なるグループ: 5 → 1（上の 320×318 の1件。段1・段2・段2.5 で重なるものは 0）
  - 最初の表示の名前の数が減った入力・キャンバス: **0**（1次の名前はすべて同じ、グループの名前は同じか増える: 375 の幅3つの flow 3/4 → 4/4、375×365 の flow 2/4 → 3/4、398×355 の flow 3/4 → 4/4）
  - §17.5 の条件 2〜4・§14.5 の (1)〜(6) は、`group-layout.test.ts` の全件（697件。192 の写しで流した）が通ることでも確かめた
- **T7-6-04 記録**: 375×365 の flow の「試合の日をもっと楽しく」は 段3・60・自分と 原田 颯太 の点に重なる → **段2.5・187・重なりなし**。点線（目標からの距離）の最大は 375×373・390×380 で 179 → 180、375×365 で 179 → 187、398×355 で 141 → 153、ほかのキャンバスは同じ。段2.5 で 144 を超える点線は 11件（153〜187。人の確認の時の値のとおり）。144 を超える距離の件数を数えると 12件になるが、残りの1件は 320×318 のデモの後の形の段4（179。144 の時から同じ）

## 3. 期待値を変えたテスト
- なし（developer はテストを変えていない）。T7-6-06 による期待値の変更（`tokens-s5.test.ts`・`group-layout.test.ts`）は tester が先に行った（`sprint-7-C1-test.md` §2.2）。写しを 192 にしたことで、それらと `tokens.test.ts` の T1-5-01 の照合が通るようになった

## 4. 変更したファイル
- `packages/web/src/screens/GraphPane.tsx`（T7-5）
- `packages/web/src/screens/mobile.css`（T7-5）
- `packages/web/src/graph/tokens.ts`（T7-6。`groupReachWide` 192）
- `packages/web/src/graph/group-layout.ts`（T7-6。注釈だけ）
- `docs/sprints/reports/sprint-7-C1-dev-web2.md`（この報告）

## 5. 実行したテスト・Lint と結果
| コマンド | 結果 |
|---|---|
| `exec -T web npm test` | 109 ファイル・**2513 件すべて成功**（79.0 秒。時間切れ 0） |
| `exec -T web npm run typecheck` | 成功 |
| `exec -T web npm run lint` | 成功（警告 0） |
| `exec -T web npm run format:check` | 成功（`GraphPane.tsx` を一度 prettier で整形した） |
| 対象を絞った実行（group-layout・tokens-s5・tokens・mobile-empty-summary・network-layout-groups・side-pane） | 6 ファイル・742 件すべて成功 |
- E2E は流していない（シードを入れ直すため。動作確認で流す）。api のテストは別の developer の作業中のため流していない

## 6. 動作確認で見てほしい所・残課題
1. **T7-5 の E2E**（`e2e/empty-message.spec.ts` のスマホ 2件）と、`mobile.md` §17.4 の表の実測。jsdom では CSS を当てないので、`.graph-message__empty` に `visually-hidden` が効いて 1px の箱になること（`screens.css` の `.graph-message__empty { display: block; margin-top; text-align }` と同時に当たっても、隠す定型の `position: absolute` と切り抜きで場所を取らないこと）を実機で見てほしい
2. **T7-6 の E2E**: `sprint-7-C1-dev-calc.md` §6 の4のとおり、スマホ 375 のデモの流れ（`e2e/demo.spec.ts` の T5-1-02 (2)）で「防災テックの会」の四角が (48,0) → (−48,128)（図の下の端の近く）に移るので、押す所が下のタブ・シートに隠れないかを E2E で確かめる必要がある。あわせて T7-6-06 の写し（375×812・画素比 2、デモの承認の後に選んだ所）
3. T7-6-07（`graph-style.md` §17 の 144 の文）は ui-designer の担当で、今回は触っていない
4. 仕様・テストへの疑義: なし
5. 一時のスクリプト: `C:\Users\kutsuna\AppData\Local\Temp\claude\2eceaf7acb750509\62e6b83a-037b-4cbb-8bcf-8d4576f6b7d6\scratchpad\t76b\`（リポジトリの外。結果の要約 `summary.txt` と `result.json`）。リポジトリには何も足していない
