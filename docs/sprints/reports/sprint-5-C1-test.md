# Sprint 5 サイクル1 テスト設計（tester・モードA）

- ブランチ sprint/5。対象: `docs/sprints/sprint-5.md` の受入条件 41件（自動 23・E2E 5・手動 12・人 1）
- 参考: ADR 0012、`sprint-5-C1-design.md`・`-design-fix.md`・`-dev-t51.md`、`docs/design/ui/mobile.md` と各仕様の Sprint 5 の節、`graph-style.md` §15.5・§15.6・§17。作業の途中で developer の `sprint-5-C1-dev-fb41-calc.md` が届いたので、FB4-1 の数を照らした（§5）
- プロダクトのコードは変えていない。触ったのはテスト・テスト用の手助け（`packages/web/src/test/mobile-screen.ts`）・`e2e/`・手順書だけ

## 1. 実行したコマンドと結果
| コマンド | 結果 |
|---|---|
| 変更前 `docker compose exec -T web npm test` | 80 ファイル・1589 件すべて成功（基準） |
| 変更後 `docker compose exec -T web npm test` | 91 ファイル（成功 73・失敗 18）、1865 件（成功 1648・失敗 217） |
| `docker compose exec -T web npm run lint` | 成功（警告 0） |
| `docker compose exec -T web npm run format:check` | 成功 |
| `docker compose exec -T web npm run typecheck` | 失敗 1件だけ: `src/graph/reveal.test.ts` の `./reveal` が無い（実装前のため。期待どおり） |
| E2E の整形の確かめ `docker compose exec -T -w //app web npx prettier --check --ignore-path //dev/null e2e/demo.spec.ts e2e/support` | 成功（今の `.prettierignore` は `e2e/` 全体を外しているので、無視の設定を外して確かめた） |
| E2E の実行・型チェック | **まだ流せない**（e2e サービス・設定・`@playwright/test`・`e2e/tsconfig.json` が無い。§4） |

- 失敗した 18 ファイルは、どれも今回足したか読み替えたファイル。**手を付けていない 73 ファイルはすべて成功**（劣化なし）
- api は起動していなかった（`docker compose ps` で db・web だけ）。web のテストは api を使わないので影響なし

### 1.1 失敗の内訳（どれも実装が無いことによる、期待どおりの失敗）
| ファイル | 失敗/件数 | 要因 |
|---|---|---|
| `App.mobile-tabs.test.tsx`（新） | 17/20 | 下のタブ（`nav[aria-label="画面の切り替え"]`）が無い。PC の3件は成功 |
| `App.mobile-sheet.test.tsx`（新） | 19/22 | 詳細シート（`data-presentation="sheet"`・`.sheet__close`・`.sheet__size`）・「詳細を開く」・「図の見方」・スマホの読み上げ名が無い |
| `App.mobile-ops.test.tsx`（新） | 19/19 | 下のタブ・自分のパネル・探すのタブの作りが無い |
| `App.mobile-resize.test.tsx`（新） | 9/10 | 下のタブが無い |
| `App.mobile-reveal.test.tsx`（新） | 9/10 | シート・`revealPan` の呼び出しが無い |
| `App.mobile-pulse.test.tsx`（新） | 12/13 | 下のタブ・「図で見る」・見えた時に脈打つ形が無い。PC の1件は成功 |
| `App.not-found-refresh.test.tsx`（新） | 14/20 | 404 で取り直さない（今の動き）。403・503・通信の失敗・`PEER_NOT_FOUND` で取り直さない 6件は成功 |
| `screens/GraphCanvas.visible.test.tsx`（新） | 2/3 | `visible` を受け取らない（見えない間も脈打つ） |
| `screens/layout-css-s5.test.ts`（新） | 7/9 | シートの `max-height`・重なり順・`[data-active="false"]` の規則、スマホの `.graph-selection` の2行の高さが無い。`#detail-title` の `scroll-margin-top`・`.detail-pane` の 100vh が残っている |
| `graph/reveal.test.ts`（新） | 読み込みで失敗（8件） | `graph/reveal.ts` が無い |
| `graph/tokens-s5.test.ts`（新） | 3/3 | `GRAPH_TOKENS.groupReachWide`・`revealMargin` が無い |
| `graph/group-layout.test.ts`（読み替え・足し） | 83/444 | 段2.5 が無い（H5 の位置の一致、H8'、(3)、防災テックの会の段）。§5 |
| `App.mobile-scroll.test.tsx`（読み替え） | 13/15 | 下のタブが無い・見出しへ `scrollIntoView` で送っている。PC の2件は成功 |
| `App.search-sp.test.tsx`（読み替え） | 4/8 | 「相手を探す」が最初は閉じ、`data-tab-panel` が無く、「詳細へ移動」がリンク、「図で見る」がリンク |
| `App.side-pane.test.tsx`（読み替え） | 2/11 | スマホの読み上げ名・幅をまたいだ時のフォーカス |
| `App.graph.test.tsx`（読み替え） | 1/37 | スマホの選択中の行に「詳細へ移動」が出る |
| `App.notice-view-redraw.test.tsx`（読み替え） | 1/31 | 下のタブ「お知らせ」が無い |
| `screens/layout-css.test.ts`（読み替え） | 2/7 | スマホの `.detail-pane` に 100vh、`#detail-title` に `scroll-margin-top` が残っている |

### 1.2 実装の前でも成功するテスト（否定の条件・今の動きを守るもの）
- 「何も選んでいない時はシートも「詳細を開く」も出ない」「中身が収まる時は「広げる」を出さない」「シートの規則に height・transition を書かない」は、部品が無い今は空で成功する。実装の後に意味を持つ
- 「「この人のつながりを見る」→ シートが閉じ、フォーカスは中心の見出し」は、シートが無い今は閉じている扱いで成功する（中心の見出しへのフォーカスは Sprint 1 からの動き）
- 「詳細シートから承認した時はその場で3回脈打つ」（T5-2-20）・PC の脈打ち・PC で「図で見る」を描かない・403/503 で取り直さない は、今の動きを保つための回帰の確かめ

### 1.3 テストの確からしさの確かめ（段2.5 の数え直し）
- `group-layout.test.ts` の数え直し（`recount`）に段2.5 を足したので、「正しい実装なら通るか」を、一時の写し（`positions` を数え直しの結果に替えたもの。リポジトリの外に残していない）で確かめた: **444 件中、時間の上限のテスト1件（写しの計算が遅いため）を除き全部成功**
- 写しの記録の数は、developer の計算の報告と一致した（§5）

## 2. 受入条件とテストの対応表
「ファイル」は `packages/web/src/` から（E2E は `e2e/`、手順書は `docs/sprints/sprint-5-checklist.md`）。

| 受入条件 | 種別 | テスト・手順 | 備考 |
|---|---|---|---|
| S4-1-01 | 自動 | `App.mobile-tabs.test.tsx`「下のタブの切り替えで保たれるもの」3件 | createCy 1回・network 不変・zoom/pan/選択/黄色の輪、ページを送らない、脈打ちの途中の切り替え |
| S4-1-02 | 自動 | `App.mobile-sheet.test.tsx`「詳細シートを開く」8件 | (1) 図の点（ピア・グループ）(2) 図の一覧（ピア・グループ）(3) 候補 (4) お知らせの「見る」(5) 自分の詳細、開いたまま別を選ぶ |
| S4-1-03 | 自動 | `App.mobile-sheet.test.tsx`「閉じる・離れる時に保たれるもの」4件 | 閉じる・Esc・申請のフォームを残してタブを替える・応答待ちの間に閉じた時の探し直しと取り直し |
| S4-1-04 | 自動 | `App.mobile-ops.test.tsx`「スマホで最後までできる操作」9件＋補足1件、`App.mobile-tabs.test.tsx` の 30秒の取り直し（11）・ログアウト（12） | (2) は S4-1-02、(8) は S4-1-27 で確かめる |
| S4-1-05 | 自動 | `App.mobile-resize.test.tsx` 10件、`App.mobile-tabs.test.tsx`「PC ではどのペインにも inert…が無い」 | 4つのタブから広げた時の inert・data-active、フォーカスの移り先 |
| S4-1-06 | 自動 | `App.mobile-tabs.test.tsx`「PC は変わらない」3件、Sprint 4 までの PC のテストすべて（変えていない） | |
| S4-1-07 | 自動 | `App.mobile-tabs.test.tsx`「ログアウト・ユーザーの切り替え」3件 | 401 の時も |
| S4-1-20 | 自動 | `App.mobile-tabs.test.tsx`「下のタブの部品」6件、`screens/layout-css-s5.test.ts`（`[data-active="false"]` の隠し方） | |
| S4-1-21 | 自動 | `screens/layout-css-s5.test.ts`「詳細シートの高さ」5件、`screens/layout-css.test.ts`（読み替え） | 低い・広いを分けるセレクタは決めていないので、`data-presentation="sheet"` を含むスマホの規則をまとめて見る |
| S4-1-22 | 自動 | `App.mobile-scroll.test.tsx`（読み替え）13件、`screens/layout-css-s5.test.ts`（`scroll-margin-top` が無い） | 入れ物の `scrollTop` を 0 にしてから `focus({ preventScroll: true })`、`scrollIntoView`・`window.scrollTo` を呼ばない |
| S4-1-23 | 自動 | `App.mobile-tabs.test.tsx`「スマホのヘッダーと件数」5件 | 0件・3件・120件（99+）、30秒の取り直し |
| S4-1-24 | 自動 | `App.mobile-sheet.test.tsx`「詳細シートの開閉とフォーカス」5件＋S4-1-02・S4-1-03 の中 | |
| S4-1-25 | 自動 | `App.mobile-ops.test.tsx`「探す・一覧のタブ」3件、`App.search-sp.test.tsx`（読み替え） | |
| S4-1-26 | 自動 | (1) `graph/reveal.test.ts` 8件 (2)(3) `App.mobile-reveal.test.tsx` 8件、`graph/tokens-s5.test.ts`（`revealMargin`） | §3.3 の「利用者が動かした」の作り方 |
| S4-1-27 | 自動 | `App.mobile-ops.test.tsx`「自分のタブ」6件、`screens/layout-css-s5.test.ts`（`--z-tab-panel-over`）、`App.mobile-scroll.test.tsx`（作るの成功の後の `<summary>`） | Tab が進まないことは inert の属性で代える（§3.4） |
| S4-1-28 | 自動 | `App.mobile-sheet.test.tsx`「つながりのタブの文と図の見方」3件、`screens/layout-css-s5.test.ts`（2行の高さ）、`App.side-pane.test.tsx`（読み替え） | 純関数の引数の形は決めていないので、画面のテストで確かめる（§3.5） |
| S4-1-29 | 自動 | `App.mobile-sheet.test.tsx`「広げる・縮める」2件＋S4-1-02・S4-1-24 の中、`screens/layout-css-s5.test.ts`（動きが無い） | 測る関数（`scrollHeight`・`clientHeight`）と ResizeObserver を差し替える |
| S4-1-30 | 手動 | 手順書 §2 S4-1-30 | |
| S4-1-31 | 手動 | 手順書 §2 S4-1-31 | (6) のキャンバスの実測は ui-designer へ渡す |
| S4-1-32 | 手動 | 手順書 §2 S4-1-32 | |
| S4-1-33 | 手動 | 手順書 §2 S4-1-33 | `ariaSnapshot` |
| S4-1-40 | 人 | 手順書 §3 | 会場の端末から画面に届くか（127.0.0.1 だけの公開）を先に決める必要がある（§6 の 5） |
| S4-2-01 | E2E | `e2e/demo.spec.ts`「S4-2: PC 1280 で…（S4-2-01・S4-2-03・S4-2-04・T5-1-02）」 | (1)〜(8) を1つのテストで |
| S4-2-02 | E2E | `e2e/demo.spec.ts`「S4-2: スマホ 375 で…（S4-2-02・…）」 | ヘッダーの右のボタンが無いことも |
| S4-2-03 | E2E | `e2e/support/monitor.ts`（両方のテストで区切りごとと最後に確かめる） | 許す 4xx は `DEMO_ALLOWED`（`GET /me` の 401） |
| S4-2-04 | E2E | `e2e/demo.spec.ts` の `beforeEach`（シードの入れ直し）と `e2e/support/app.ts` の `expectInitialState`、`e2e/support/global-teardown.ts` | `--repeat-each=2` は S4-2-30 の手順で流す |
| S4-2-05 | 手動 | 手順書 §2 S4-2-05 | |
| S4-2-30 | 手動 | 手順書 §2 S4-2-30 | |
| FB4-1-01 | 自動 | `graph/group-layout.test.ts`「(3) 段4・段5…段3 の数が Sprint 4 の置き方以下…」（狭いキャンバス 5つ × 入力 6つ）、ほかの性質のテスト | キャンバスに 375×517・390×549 を足した |
| FB4-1-20 | 自動 | `graph/group-layout.test.ts`「H5'」「H8・H8'」「実シード…防災テックの会が段3 でなく」4件・記録1件、H5 の位置の一致、`graph/tokens-s5.test.ts`（`groupReachWide`） | |
| FB4-1-30 | 手動 | 手順書 §2 FB4-1-30 | |
| FB4-1-31 | 手動 | 手順書 §2 FB4-1-31、この報告 §5 | 報告と自動のテストの数を照らした |
| T5-1-01 | 手動 | 手順書 §2 T5-1-01（済） | |
| T5-1-02 | E2E | `e2e/demo.spec.ts` の (7)(8) と「防災テックの会」、`e2e/support/graph.ts` の `pressPoint` | 座標は数だけを返す `page.evaluate` で読む |
| T5-1-30 | 手動 | 手順書 §0、`e2e/support/graph.ts` の冒頭 | |
| T5-2-20 | 自動 | `App.mobile-pulse.test.tsx`「見えた時に脈打つ」5件・PC 1件、`screens/GraphCanvas.visible.test.tsx` 3件、`App.mobile-reveal.test.tsx`「詳細シートから承認した時」2件 | |
| T5-2-21 | 自動 | `App.mobile-pulse.test.tsx`「お知らせの「図で見る」」7件、`App.mobile-tabs.test.tsx`（PC で描かない） | |
| T5-2-30 | 手動 | 手順書 §2 T5-2-30 | |
| T5-3-01 | 自動 | `App.not-found-refresh.test.tsx`「ピアの詳細の申請の操作が 404」（PC・スマホ × 3操作、探し直しと一覧の食い違い） | |
| T5-3-20 | 自動 | `App.not-found-refresh.test.tsx` 全体（(1)〜(5)） | |
| T5-3-30 | 手動 | 手順書 §2 T5-3-30 | |

- **未カバー: なし**（手動・人はすべて手順書に手順を書いた）
- 件数: 新しく足したテスト 1865 − 1589 = 276 件（うち `group-layout.test.ts` のキャンバスの追加で増えた性質のテストが多い）

## 3. 決めたこと・テストの書き方の前提（developer へ）
1. **スマホの作り方**: `matchMedia` の `(min-width: 1024px)` を偽にする（`stubMatchMedia(false)`・`stubSwitchableMatchMedia`）。要素は仕様に書かれたクラス・属性で探す: `nav[aria-label="画面の切り替え"]`、`[data-tab-panel="search|graph|me"]`、`#detail[data-presentation="sheet|panel"]`、`section.me-pane`・`.me-pane__name`・`#me-title`、`#side-title`、`.sheet__size`・`.sheet__close`、`details.graph-legend-toggle`、`button.search-jump`、選択中の行（`.graph-selection`）の中の「詳細を開く」
2. **シートが開いているか**: `#detail` が `data-presentation="sheet"` で `hidden` でも `inert` でもない。閉じている時は `hidden`（mobile.md §3.3 の表）か `data-presentation` が sheet でないこと
3. **シートの高さ**: 帯のボタンの文言で読む（「縮める」なら広い、無いか「広げる」なら低い）。仕様に高さを表す属性が無いため。「広げる」は中身の入れ物 `.detail-pane__body` の `scrollHeight > clientHeight` の時だけ出すので、テストではこの2つの getter を差し替え、ResizeObserver を「observe の直後に1回知らせる」物にした（キャンバスには知らせない）。**中身の入れ物のクラスは `.detail-pane__body`（mobile.md §5.3）で作ってほしい**
4. **図をずらす（S4-1-26 (2)）**: キャンバス（`.graph-canvas`）と詳細（`#detail`）の `getBoundingClientRect` と、キャンバスの `clientWidth`・`clientHeight` を差し替える。見えている所は「キャンバスの上端からシートの上端まで」。**利用者が図を動かした印は、Cytoscape.js が利用者の操作で出すイベント（`dragpan`。ほかに `pinchzoom`・`scrollzoom`）で付けてほしい**。テストはプログラムからの `cy.pan()` で点を置き直すので、`pan`・`viewport` のイベントで印を付けると誤って「動かした」になる
5. **`revealPan`** は `packages/web/src/graph/reveal.ts` に置き、`graph-style.md` §15.6 の形（`first`・`second`・`visible`・`margin` → `{ dx, dy } | null`）で書き出す。枠の端の上は「入っている」とみなす
6. **`GraphCanvas` の `visible`**（graph-style.md §15.5）: 図の部品のテストは `GraphCanvas` に `visible` を渡す形で書いた。別の部品（`GraphPane` など）に持たせる時は、テストの描く部品を替える相談をしてほしい（期待は変えない）
7. **ページを送らない（S4-1-22）**: 見出しを含む入れ物（シート・パネルの中身の入れ物など、`#detail-title` の祖先）の `scrollTop` に 0 を書いてから `focus({ preventScroll: true })` する形を確かめる。`scrollIntoView`・`window.scrollTo` は1回も呼ばない
8. **スマホの作った直後の `<summary>`**（peer-group.md §8.1）: シートの中での送り方は決まっていないので、フォーカス（`preventScroll: true`）と `window.scrollTo` を呼ばないことだけを確かめた
9. **お知らせの「図で見る」を出さない返事**: 申請の辞退・グループの接続の申請への反対・誘いの辞退で確かめた

## 4. developer が作るもの（E2E を流すために）
ADR 0012 の 1〜5 と「影響」のとおり。テストの本体（`e2e/demo.spec.ts`・`e2e/support/`）はこちらで書いた。
1. `docker-compose.yml` のサービス `e2e`（Playwright の公式イメージ・`profiles: [e2e]`・`.:/app` と node_modules の名前付きボリューム・`depends_on`・`ipc: host`・api と同じ DB の環境変数の渡し方・`entrypoint` を Playwright の `test` にして `run` の後ろの引数を渡せる形・作業の場所は `/app`）
2. ルートの `package.json`: `@playwright/test`（`^` なしの完全な版。イメージのタグと同じ版）、`typecheck:e2e`（`tsc -p e2e/tsconfig.json`）。`package-lock.json`
3. `e2e/playwright.config.ts`:
   - `testDir` は `e2e/`、`testIgnore` に `manual/**`
   - `use.baseURL: 'http://web:5173'`、`workers: 1`、`fullyParallel: false`、`retries: 0`
   - `reporter: [['list'], ['html', { open: 'never' }]]`、`use.trace: 'retain-on-failure'`・`screenshot: 'only-on-failure'`
   - `projects`: `pc`（`viewport` 1280×800・`deviceScaleFactor` 1）と `sp`（375×812・`deviceScaleFactor` 2・`isMobile: true`・`hasTouch: true`）。どちらも Chromium
   - `globalTeardown: './support/global-teardown.ts'`
   - テストの時間の上限は各テストで 180 秒にした（`test.setTimeout`）。設定の `expect.timeout` は Vite の初回の変換を見込んで 15 秒程度を勧める
4. `e2e/tsconfig.json`（DOM の型を含める。`e2e/support/graph.ts` の `page.evaluate` の中で `document` を使う。ルートの `package.json` は `type: module` なので ESM の形。`e2e/support/seed.ts` は `import.meta.url` を使う）
5. `packages/web/vite.config.ts` の許可するホストに `web`、`.prettierignore` の `e2e/` を `e2e/manual/` に
6. e2e のコンテナで `npm run db:seed -w @scb/api` が動くこと（`e2e/support/seed.ts` が `/app` で呼ぶ。api のコンテナで動いているのと同じ環境変数が要る）
7. スマホの画面の部品は §3 の 1 のクラス・属性で作る（E2E も同じものを使う: `.login-card`・`#graph-center-title`・`.graph-canvas`・`#detail section.connect`・`li.notice`・`details.graph-people`・`section.graph-people__group`・`h3.graph-people__title`・`ul[aria-labelledby="search-peers-title"]`・`details.search-filter`・`#detail .sheet__close`・`section.me-pane`）
- **まだ流せないこと**: 上の 1〜5 が無いので、`docker compose run --rm e2e` も型チェックも流していない。E2E の失敗の確かめは、developer の導入の後（モードB）に行う。E2E は今のアプリでは、スマホの下のタブが無いので S4-2-02 が失敗し、PC の S4-2-01 は通る見込み（PC の流れは Sprint 4 の画面のまま）

## 5. FB4-1 の数（FB4-1-31 の照らし合わせ）
自動のテストの数え直しの写し（§1.3）の記録と、`sprint-5-C1-dev-fb41-calc.md` を照らした。どれも一致した。
| 項目 | テストの記録 | developer の計算 |
|---|---|---|
| 実シードの「防災テックの会」 | 390×388 段2.5（目標から 114・下）、398×370 段2.5（108・上）、375×517 段2.5（129・上）、390×549 段2.5（113・上）。重なり 0 | 同じ（§4 の条件1） |
| デモの後の「防災テックの会」 | 375×517・390×380・375×365 で段4（179）、390×549 段2.5（109）、398×370 段2.5（102）。重なり 0 | 同じ（§3.1） |
| 段3 の数 | 狭いキャンバスの全入力で 0（Sprint 4 の置き方では 0〜2） | 同じ |
| 1次の名前（最初の表示） | 390×388・390×549・375×373・375×517・398×370 で 7/7、320×318 で 5/7（記録だけ） | 同じ |
- テストは期待値に位置を書かない（段の数と性質で確かめる。§17.5 の末尾）。記録は `console.info` の `FB4-1-01 (3)`・`FB4-1-20 (1)(3)`・`FB4-1-20 記録` の行に出る

## 6. 既存のテストの読み替え（`sprint-5.md`「Sprint 0〜4 の受入条件の読み替え」）
| ファイル | テスト | 読み替え |
|---|---|---|
| `App.mobile-scroll.test.tsx` | スマホの describe 2つ（PG-3-31 の10件）と作った直後の `<summary>`（PG-4-25 のスマホ） | 1行目: 入口を下のタブ・自分のタブに、`scrollIntoView` → 入れ物の `scrollTop` を 0 にして `preventScroll`。お知らせの「閉じる」はつながりのタブ・中心の見出しへ、「やめる」は「ピアグループを作る」へ。一覧の行・「詳細を開く」を足した。PC の describe は変えていない |
| `screens/layout-css.test.ts` | PG-3-31 の CSS 4件 | 1行目: スマホの `.detail-pane` の 100vh・`#detail-title` の `scroll-margin-top`・`--detail-min-height-mobile` を「無い」に。PC の `min-height` は「無いか `var(--space-0)`」 |
| `App.search-sp.test.tsx` | S2-1-24 の4件 | 3・4行目: 「相手を探す」は「探す・一覧」のタブで最初から開く、行の「詳細へ移動」は出ない、「図で見る」はボタン |
| `App.graph.test.tsx` | S1-3-20「スマホ幅でも…と「詳細へ移動」」 | 4行目: 「詳細へ移動」は出ない。S1-4-14 のスマホの「（詳細は下に出ています）」は、シートが開いたままなので期待を変えずに注だけ足した |
| `App.side-pane.test.tsx` | S2-1「キャンバスの読み上げ名…スマホの配置でも同じ文」、FB3-2-21「たたむボタンにフォーカス → <summary> へ」 | 8行目: スマホは「下のタブの「探す・一覧」にある…」。フォーカスの行き先は §7 の 1 |
| `App.notice-view-redraw.test.tsx` | S3-2-24 のスマホの1件 | 2行目: お知らせはヘッダーでなく下のタブから開く |
| `screens/layout-css-s4.test.ts` | T4-3-20 のスマホの1件（「スマホの .graph-selection は高さを決めず、折り返す」） | サイクル1 の読み替え漏れ（テストの直し その2 の #7 で直し、サイクル2 のテスト設計でこの一覧に追記）。Sprint 5 の S4-1-28 (1)・`mobile.md` §4.3 で、スマホも PC と同じく2行の高さ（`--font-size-md` × `--line-height-body` × 2）に固定し `-webkit-line-clamp: 2`。PC の T4-3-20 の2件は変えていない。`sprint-5.md` の読み替えの表には該当する行が無い（architect に1行の追記を依頼。`sprint-5-C2-test.md` §3） |
| `graph/group-layout.test.ts` | FB2-7-20 (3)・H8・PC 1280 開の (2) | 7・8行目: キャンバスに 375×517・390×549、段2.5 を数え直しに足し、段1・段2・段2.5 で名前を守る、段3〜段6 は段ごとに記録、段3 の数は Sprint 4 の置き方以下。段2.5 の距離の上限は 144 |
- ほかの読み替えの行（404 で取り直さないテスト・仕様の版・T1-4-01）: 404 で「取り直さない」を確かめている既存のテストは無かった（`App.notifications-s3.test.tsx`・`App.notifications.test.tsx` の 404 のテストは「message・もう一度押せる」だけを見ていて、取り直しても成り立つ見込み。実装の後に落ちたら、取り直しの後のボタンの探し直しに直す）。仕様の版のテストは無い。T1-4-01 は api 側で変わらない

## 7. 仕様への疑問・確かめたいこと（オーケストレーターへ）
1. **PC → スマホで、左のペインの「たたむ」ボタンにフォーカスがあった時の行き先**: mobile.md §9 は「ヘッダーの右側・下のタブ」の行き先だけを決めていて、たたむボタンは書かれていない。Sprint 4 の期待（「相手を探す」の `<summary>` へ）は、Sprint 5 では隠れた「探す・一覧」のパネルの中になる。テストは「inert の中にも body にも残らない」だけにした。行き先（中心の見出しか、「探す・一覧」のタブにするか）を ui-designer に決めてもらいたい
2. **シートの高さの印**: 仕様に高さを表す属性が無いので、テストは帯のボタンの文言で読んでいる。中身が収まる低いシートと、広いシートの見分けは文言だけで足りるが、`data-sheet="low|high"` のような属性があるとテストと手順書が読みやすい（任意）
3. **`GraphCanvas` の作り直し**: 図の部品のテストを書く中で、`onSelect`・`controlRef` を描き直しのたびに新しい物にすると Cytoscape.js が作り直されることに気づいた（テストは同じ物を渡す形に直した）。App は同じ物を渡しているので今は問題ないが、`visible` を足す時に App 側で毎回新しい関数を渡さないよう注意してほしい（S4-1-01 の `createCy` 1回で検出される）
4. **E2E の監視の失敗した要求**: アプリが自分で中断した要求（古くなった詳細の取り直しなど）があると `requestfailed`（`net::ERR_ABORTED`）として失敗になる。ADR 0012 の 7 どおり厳しくしてあるので、導入の後に出たら、中断がデモの流れで正しいものかを見て、許す一覧（`e2e/support/monitor.ts`）に理由付きで足すか、アプリの不具合として扱うかを決める
5. **機能レビュー会の実際のスマホ（S4-1-40）**: 画面のポートは 127.0.0.1 にだけ公開している（ADR 0006）ので、会場の端末からは届かない見込み。会の前にどう見せるか（開発機の別の公開の仕方の一時の許可など）を決める必要がある

## 8. 変更したファイル
- 新規（web）: `src/App.mobile-tabs.test.tsx`・`src/App.mobile-sheet.test.tsx`・`src/App.mobile-ops.test.tsx`・`src/App.mobile-resize.test.tsx`・`src/App.mobile-reveal.test.tsx`・`src/App.mobile-pulse.test.tsx`・`src/App.not-found-refresh.test.tsx`・`src/graph/reveal.test.ts`・`src/graph/tokens-s5.test.ts`・`src/screens/GraphCanvas.visible.test.tsx`・`src/screens/layout-css-s5.test.ts`・`src/test/mobile-screen.ts`（手助け）
- 読み替え（web）: `src/App.mobile-scroll.test.tsx`・`src/App.search-sp.test.tsx`・`src/App.graph.test.tsx`・`src/App.side-pane.test.tsx`・`src/App.notice-view-redraw.test.tsx`・`src/screens/layout-css.test.ts`・`src/graph/group-layout.test.ts`
- E2E: `e2e/demo.spec.ts`・`e2e/support/app.ts`・`e2e/support/graph.ts`・`e2e/support/monitor.ts`・`e2e/support/seed.ts`・`e2e/support/global-teardown.ts`
- 手順書: `docs/sprints/sprint-5-checklist.md`
- この報告: `docs/sprints/reports/sprint-5-C1-test.md`
- 作業の途中で、私の変更でない `docs/sprints/sprint-5.md` の変更（デモ 3 の注・進捗ログ）と `docs/sprints/reports/sprint-5-C1-dev-fb41-calc.md` が作業ツリーに現れた（触っていない）
