# Sprint 5 サイクル1 開発（developer・TDD）

- 対象: `docs/sprints/sprint-5.md` の受入条件（範囲の線引き 1〜14）、tester の `sprint-5-C1-test.md`・`-test-fix.md`、`mobile.md`・`graph-style.md` §15.5・§15.6・§17、ADR 0012
- API・DB・仕様（`spec/`・`docs/`）・テストは変えていない
- 結論: web の自動テストは 1890 件中 1881 件成功。**残る失敗 9 件は、どれもテストの側の食い違い**（§3。直さずに報告する）。E2E は PC・スマホとも成功（`--repeat-each=2` も成功）。型チェック・Lint・整形の確かめはすべて成功

## 1. 実行したコマンドと結果（すべて Docker 経由）
| コマンド | 結果 |
|---|---|
| `docker compose exec -T web npm test` | 91 ファイル（成功 87・失敗 4）、**1890 件（成功 1881・失敗 9）**。失敗は §3 の 9 件だけ（テスト設計の時点の失敗 234 件のうち 225 件が成功に替わった。手を付けていない Sprint 4 までのテストはすべて成功） |
| `docker compose exec -T api npm test` | 47 ファイル・704 件すべて成功 |
| `docker compose exec -T api npm test -w @scb/shared` | 3 ファイル・10 件すべて成功 |
| 型チェック（web・api・shared） | すべて成功 |
| `docker compose exec -T -w //app api npm run typecheck:e2e` | 成功 |
| Lint（web・api・shared） | すべて成功（警告 0） |
| 整形の確かめ（web・api・shared）、ルートの `prettier --check .`（`e2e/` を含む） | すべて成功 |
| `docker compose run --rm e2e` | **2 passed・2 skipped、終了コード 0**（pc 8.4s・sp 9.0s、全体 22.4s） |
| `docker compose run --rm e2e --repeat-each=2` | 4 passed・4 skipped、終了コード 0 |
| `docker compose run --rm e2e --project=sp` | 1 passed・1 skipped、終了コード 0 |
| E2E の後の `git status` | 新しい追跡対象のファイルは出ない（`e2e/test-results/`・`playwright-report/` は `.gitignore` の対象） |

- skipped は、PC のテストをスマホのプロジェクトで、スマホのテストを PC のプロジェクトで飛ばす分（tester の作り。`--repeat-each=2` では 2 倍）
- E2E の途中で失敗した1回目（§2.5）を直した後の結果。Playwright のイメージの Node.js は v26.13.0 で、`engines`（22.12 以上）を満たす（シードを e2e のコンテナから入れられることを確かめた）

## 2. 作ったもの・直したもの

### 2.1 FB4-1（段2.5。`graph-style.md` §17.3）
- `graph/group-layout.ts`: 段2 と段3 の間に段2.5（目標から R2 = 144 以内で段2 と同じ条件）を足した。段2 と段2.5 は同じ名前の箱の判定を1回だけ行い、R 以内なら段2、R2 以内なら段2.5 の一番近い候補にする。打ち切りの条件も「R の外では段2 が見つかれば止める・段2.5 が見つかりこの周がそれより遠ければ止める」「R2 の外では段2.5・段3 で止める・段4 だけならそれより遠い周で止める」に直した
- `graph/tokens.ts`: `groupReachWide`（144。`--graph-group-reach-wide`）・`revealMargin`（48。`--graph-reveal-margin`）を足した
- テストの記録（`console.info`）は実装前の計算（`sprint-5-C1-dev-fb41-calc.md`）と同じ: 実シードの「防災テックの会」は 390×388・398×370・375×517・390×549 で段2.5、デモの後の形の 375×517・375×373 は段4（目標から 179）。`group-layout.test.ts` 444 件すべて成功

### 2.2 スマホの画面（S4-1。`mobile.md`）
- 状態: `screens/mobile-nav.ts`（`MobileTab`・`SheetSize`・パネルの属性・幅をまたいだ時のタブ）と `screens/useMobileNav.ts`（`mobileTab`・`sheet`・描いた後のフォーカス・幅をまたいだ時のフォーカス）。ログアウトでは MainScreen ごと作り直すので捨てられる
- `screens/MainScreen.tsx`: きっかけごとの動き（図の点・探す・一覧の行・お知らせの「見る」・自分の詳細を見る・詳細を開く・閉じる・Esc・この人のつながりを見る・「図で見る」・作るの成功・やめる・お知らせの閉じる・下のタブ）を `mobile.md` §9 の表のとおりに足した。タブと `PaneView` のそろえ方は §3.3 のとおり（お知らせ・作るから離れる時は選んでいるものの詳細へ戻し、作るの下書きは残す）
- 新しい部品: `screens/BottomTabs.tsx`（下のタブ。`aria-current="page"`・件数のバッジ）、`screens/MePane.tsx`（自分のタブ）
- `screens/DetailPane.tsx`: 帯（見出し・「広げる」「縮める」・「閉じる（詳細）」）と中身の入れ物 `.detail-pane__body` に分けた。`data-presentation`（sheet・panel）・`data-sheet`（low・high）・`inert`・`data-active`・`hidden` を `mobile.md` §3.3 の表のとおりに付ける。「広げる」は低い時に中身の入れ物の `scrollHeight > clientHeight` の時だけ（描くたび・ResizeObserver・窓の大きさの変化で測り直す）。シートの中の Esc で閉じる。PC では何も付けない
- `screens/GraphPane.tsx`: スマホでは凡例を図の左上の `<details class="graph-legend-toggle">`「図の見方」に入れ、図の下に出さない。選択中の行を `.graph-selection-row` に入れ、右に「詳細を開く」（選んでいてシートが閉じている時だけ）。「詳細へ移動」のリンクをやめた。キャンバスの読み上げ名をスマホの文にした（`graph/view-text.ts` の `canvasLabel` に配置を渡す）
- `screens/SidePane.tsx`: スマホでは見出し「探す・一覧」を見せ（`tabindex="-1"`）、たたむボタンを描かない。前の「スマホになったらたたむボタンから `<summary>` へ」は `useMobileNav` の幅をまたいだ時のフォーカスに置き換えた
- `screens/SearchPanel.tsx`・`CandidateList.tsx`・`PeopleList.tsx`: 「図で見る」をボタンにし、行の「詳細へ移動」を PC だけにした。「相手を探す」はスマホでも最初から開く
- `screens/NoticesView.tsx`・`NoticeItem.tsx`: スマホで、返事で図の取り直しを始めた項目（承認・自分の賛成での成立・参加）の状態の文の下に「図で見る」
- `screens/focus-targets.ts`: スマホでは見出しへ送らずに移す（`#detail` と `.detail-pane__body` の `scrollTop` を 0 にしてから `focus({ preventScroll: true })`）。作った直後の `<summary>` は中身の入れ物の中だけを送る。スマホの判定を `useIsPc` と同じ問い合わせ（1024px 以上でない）にそろえた
- `components/AppHeader.tsx`・`App.tsx`: スマホではヘッダーの右側を描かない（`.app-header__actions` ごと）。`.app` に `data-layout`。未読の件数とログアウトを MainScreen へ渡す
- CSS: `screens/mobile.css` を新設（全体を `100dvh` に収める・パネルの重ね方・`[data-active="false"]` は `visibility: hidden`・シートは `max-height` だけ（`data-sheet` ごと）・パネルの重なり順・選択中の行の2行・図の見方の重ね・自分のタブ・下のタブ・横向きの高さ1つ）。`screens.css` からスマホの `.detail-pane` の `min-height: var(--detail-min-height-mobile)` と `#detail-title` の `scroll-margin-top` を消した。`search.css` の `.search-jump` をボタンの形に合わせた

### 2.3 シートに隠れた点をずらす（S4-1-26。`graph-style.md` §15.6）
- `graph/reveal.ts`: 純関数 `revealPan(first, second, visible, margin)`（§15.6 の決まり 1〜3）
- `screens/GraphCanvas.tsx`: `sheet`・`measureSheet` を受け取り、シートを開いた・高さを替えた・開いたまま別の点を選んだ・開いたまま作り直した（取り直し・全体を表示を含む）時に、選んだ点と中心を見えている所へ `panBy` でずらす。null（ずらせなかった）の印を持ち、閉じた時に印があればキャンバス全体で入れる。印は利用者の操作（`dragpan`・`pinchzoom`・`scrollzoom`）で消す（プログラムからの `pan` では消さない）。図が見えていない間は呼ばない

### 2.4 見えた時に脈打つ（T5-2。`graph-style.md` §15.5）
- `screens/useFocusPulse.ts`・`GraphCanvas.tsx`: `visible` を受け取り、見えていない間に「脈打つ」と決まった時は始めずに印（その時の注目の点）を持つ。見えた時に、注目の点が同じなら3回脈打つ。印を捨てる時: 別のきっかけの取り直しが始まった・脈打たない作り直し（大きさの変化）・中心の切り替えの作り直し（前に描いた中心と比べる）・動きを減らす設定・別の点を選んだ（その選択の決まりで脈打つ）
- `MainScreen.tsx` は `visible` に「PC か、スマホでつながりのタブ」を渡す

### 2.5 404 の後の静かな取り直し（T5-3。`connections.md` §10.1）
- `connections/action-error.ts` に `isAlreadySettled`（404 か、渡した 409 のコード）を足し、`PeerConnectSection`・`RequestList`・`NoticesView` の 409 の分岐に 404 を入れた（`code` でなく状態の番号で分ける）。`RequestList` は 404 で一覧から消えた時の文を「この申請は見つかりませんでした（もう終わっているか、無くなっています）。」にした。403・503・通信の失敗・送信の `PEER_NOT_FOUND` は今のまま

### 2.6 E2E の導入（ADR 0012・設計の報告 §5）
- `docker-compose.yml`: サービス `e2e`（`mcr.microsoft.com/playwright:v1.65.0-noble`・`profiles: ["e2e"]`・`init`・`.:/app` と node_modules の名前付きボリューム・`ipc: host`・`depends_on`（deps 成功・api healthy・web 起動）・api と同じ DB の環境変数の渡し方（`${...}` の参照だけ）・`entrypoint` を `playwright test --config e2e/playwright.config.ts` にして `run` の後ろの引数を渡せる形・作業の場所 `/app`）
- ルートの `package.json`: `@playwright/test` を `1.65.0`（`^` なし。イメージのタグと同じ）、スクリプト `typecheck:e2e`。`package-lock.json` は npm が更新（deps のコンテナで `npm install` → `up` で deps が `npm ci`）
- `e2e/playwright.config.ts`: `testDir` は `e2e/`、`testIgnore` に `manual/**`、`baseURL` `http://web:5173`、`workers` 1、`fullyParallel` false、`retries` 0、`reporter` list と html（`open: 'never'`）、`trace: 'retain-on-failure'`・`screenshot: 'only-on-failure'`、`expect.timeout` 15 秒、`globalTeardown`、プロジェクト `pc`（1280×800・画素比 1）と `sp`（375×812・画素比 2・`isMobile`・`hasTouch`）、どちらも Chromium
- `e2e/tsconfig.json`: `tsconfig.base.json` を継ぎ、`lib` に DOM、`types` に node
- `packages/web/vite.config.ts`: `server.allowedHosts: ['web']`（ほかのホスト名は断るまま）
- `.prettierignore`: `e2e/` を `e2e/manual/` に
- E2E の1回目の失敗と直し: 両方のプロジェクトで (5) の「お知らせ（未読 1件）」の読み上げの名前が「お知らせ （未読 1件）」（空白入り）だった。原因は、隠した文（`.visually-hidden`。位置を外した箱）の前に Chromium が名前を組み立てる時に空白を入れること（jsdom の `textContent` では出ない）。ヘッダーの「お知らせ」と下のタブの「お知らせ」に、未読がある時だけ `aria-label`「お知らせ（未読 n件）」を付けた（`AppHeader.tsx` の `noticeLabel`）。PC のヘッダーにも同じ不具合があった（Sprint 2 から）ので、PC の DOM も `aria-label` が1つ増える（見た目・文言は同じ。S4-1-06 の「PC は変わらない」には当たらない見込みだが、レビューで確かめてほしい）
- ADR 0012 の 8 の注意（`page.evaluate` で単純な値だけ返す）は tester の `e2e/support/` のとおりで、developer の設定では `page.evaluate` を使っていない

## 3. 残る失敗 9 件（テストの側の食い違い。テストは直していない。tester へ）
| # | テスト | 失敗の中身 | 判断 |
|---|---|---|---|
| 1〜6 | `App.not-found-refresh.test.tsx`「ピアの詳細の申請の操作が 404」PC・スマホ × 取り消し・承認・辞退の 6 件 | 最後の `expect(document.activeElement).toBe(state)` の `state` が `null`（取り直しの後は「つながりを申請する」の状態で、`.connect__state` の箱が無い。`connections.md` §2.1 の「申請できる」は文の箱を持たない）。フォーカスは今までの決まり（`useSectionFeedback` の「状態の文が無ければ詳細の見出し」）で `#detail-title` に移っている。ほかの期待（message・`GET` 1回・読み込み中を出さない・「つながりを申請する」・message が残る）はすべて通っている | テストの期待が画面の状態と合わない（`null` と比べているので、どの実装でも通らない）。「`.connect__state` があればそこ、無ければ `#detail-title`」に直すことを勧める。`connections.md` §10.1 の表の「押したボタンが消えたら、箱の `.connect__state`」も、取り直しで「つながりを申請する」になった時の行き先（`#detail-title`）を書き足すとよい（ui-designer） |
| 7 | `screens/layout-css-s4.test.ts`「T4-3: スマホ（既定の規則）の .graph-selection は高さを決めず、折り返す（今のまま）」 | スマホの `.graph-selection` に `height`（2行）がある | Sprint 5 の S4-1-28 (1)・`mobile.md` §4.3（スマホも2行の高さに固定）と、`layout-css-s5.test.ts` の「スマホの .graph-selection は height: calc(...) * 2」とが正反対。読み替えの一覧（`sprint-5-C1-test.md` §6）にこのテストが入っていない。S4-1-28 に合わせて読み替えることを勧める |
| 8 | `App.mobile-ops.test.tsx`「(1) 探す・一覧のタブでキーワード・インターフェース・サブネットで探す」 | `findInterfaceBox('データ分析')` が見つからない | `findInterfaceBox`（`test/groups-screen.ts`）は詳細のペイン（作るのフォーム）の中だけを探す手助けで、「相手を探す」のインターフェースの選択肢（探す・一覧のパネルの中）を探さない。探すの選択肢を探す手助けに替えることを勧める |
| 9 | `App.mobile-tabs.test.tsx`「探して選び…別の人でログイン → …前の人の探した結果・入力…が残っていない」 | `expect(resultsTitle()).toBeNull()` で、見出し「探した結果」（`#search-results-title`）がある | この見出しは Sprint 4 から結果の有無によらずいつも置いている（`SearchPanel` の「もう一度探す」の後のフォーカス先。結果が無い時は案内の文が出る）。ほかのテスト（S4-1-25 など）は「結果がある」の印に使っていない。前の人の結果が残っていないことは、ほかの期待（入力が空・「見つかりました」が無い）で確かめられている。結果の行（`peerRows()` が 0 件）や `search-condition` が無いことで確かめる形に直すことを勧める |

## 4. 仕様との食い違い・判断したこと
1. **詳細シートの中身が後から伸びた時のずらし**: `graph-style.md` §15.6 の「呼ぶ時」の表に無いので、シートの中身が届いて高さが伸びた時（読み込み中の短いシート → 詳細）は呼んでいない。実機では、開いた時（読み込み中で短い）にずらした後、詳細が届いてシートが本文の半分まで伸びると、選んだ点がシートに隠れることがある。動作確認で起きるかを見て、起きれば「シートの高さが変わった時（利用者が図を動かしていなければ）」を表に足すかを ui-designer に決めてほしい
2. **ホバーの背景を `@media (hover: hover)` の中だけにする（`mobile.md` §13）**: 新しく作った下のタブだけそうした。既存の行・ボタンのホバー（`.person-option:hover` など）は今のまま。PC の見た目に関わるので、サイクル2 で範囲を決めて直したい
3. **使わなくなったトークン**（`--graph-height-mobile`・`--detail-min-height-mobile`）は、`tokens.css` に残した（画面では使っていない）。消すかは ui-designer と決めたい
4. **お知らせのタブを離れた時の詳細の読み直し**: `mobile.md` §3.3 の「タブと PaneView のそろえ方」（PC の「閉じる」と同じく、戻った時は読み直す）のとおり、お知らせ・作るから別のタブへ移ると、選んでいる人・グループの詳細を `GET` し直す。下のタブの切り替えだけで `GET` が増える所なので、レビューで確かめてほしい（図・探すは取り直さない）
5. **幅をまたいだ時のフォーカス**: `matchMedia` の `change` を受けた時に `document.activeElement` を覚え、描いた後に「文書から外れた・`[inert]`・`[hidden]` の中・今が body」なら出す側の見出しへ移す（`mobile.md` §14 の作りのまま。スマホ → PC も同じ判定で、PC の出す側はお知らせ・作るなら `#detail-title`、それ以外は中心の見出し）

## 5. 未決事項・申し送り
- 実機での見え方（S4-1-30〜S4-1-33・FB4-1-30・T5-2-30・T5-3-30）は、この開発では見ていない（E2E の sp が通ることまで）。動作確認で、特にシートの高さ（中身に合わせて短いか）・図の見方の重ね・横向き・320px の下のタブを見てほしい
- E2E の初回は Playwright のイメージ（`v1.65.0-noble`）を落とすので時間がかかる。この端末では取得済み
- 作業の途中で、私の変更でない `docs/decisions/0012-…md` の変更と `docs/sprints/reports/sprint-5-C1-design-adr.md` が作業ツリーに現れた（触っていない）
- `.env.example` の変更は要らない（新しい環境変数は無い）
- CLAUDE.md・README の E2E のコマンドの行はオーケストレーターの担当（ADR 0012「影響」）。動かしたコマンドは `docker compose run --rm e2e`（片方は `--project=sp`）、型チェックは `docker compose exec -T -w //app api npm run typecheck:e2e`

## 6. 変更したファイル
- web（新規）: `src/graph/reveal.ts`、`src/screens/BottomTabs.tsx`、`src/screens/MePane.tsx`、`src/screens/mobile-nav.ts`、`src/screens/useMobileNav.ts`、`src/screens/mobile.css`
- web（変更）: `src/App.tsx`、`src/components/AppHeader.tsx`、`src/connections/action-error.ts`、`src/graph/group-layout.ts`、`src/graph/tokens.ts`、`src/graph/view-text.ts`、`src/screens/CandidateList.tsx`、`src/screens/DetailPane.tsx`、`src/screens/GraphCanvas.tsx`、`src/screens/GraphPane.tsx`、`src/screens/MainScreen.tsx`、`src/screens/NoticeItem.tsx`、`src/screens/NoticesView.tsx`、`src/screens/PeopleList.tsx`、`src/screens/SearchPanel.tsx`、`src/screens/SidePane.tsx`、`src/screens/connect/PeerConnectSection.tsx`、`src/screens/connect/RequestList.tsx`、`src/screens/focus-targets.ts`、`src/screens/useFocusPulse.ts`、`src/screens/screens.css`、`src/screens/search.css`、`vite.config.ts`
- E2E: `e2e/playwright.config.ts`、`e2e/tsconfig.json`（新規）
- ルート: `docker-compose.yml`、`package.json`、`package-lock.json`（npm が生成）、`.prettierignore`
- この報告: `docs/sprints/reports/sprint-5-C1-dev.md`
