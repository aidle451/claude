# Sprint 7 サイクル1 テスト設計（tester・モードA）

- 日付: 2026-12-08
- 範囲: `docs/sprints/sprint-7.md` の受入条件 T7-0〜T7-9（61件）。設計 `reports/sprint-7-C1-design.md`・`-design-2.md`、デザイン `-ui.md`・`-ui-2.md`・`-ui-fix.md`、`docs/design/ui/mobile.md` §17・`graph-style.md` §17・§18.5
- 結論:
  - **T7-3 を先に直した**（テストとテストの設定だけ）。web の全件を5回続けて流し（うち2回は api の全件を同時に流した）、**時間切れ 0**。落ちたのはどの回も T7-6 の照合の2件だけ（想定どおり。§1.4）
  - そのほかの T7 のテストを足した（web 6ファイル・api 4ファイル・E2E 1ファイル）。実装の無い所は**期待どおり失敗**することを確かめた（§3）。振る舞いを変えない作り直しの守り（T7-1-06・T7-8-05〜07 ほか）は今の作りで通る
  - T7-6 の R2 192 に合わせて、受入条件 T7-6-06 で認められた3か所のテストの期待値を変えた（§2.2）。写し `GRAPH_TOKENS` は触っていない
  - 今の全テスト: web 29件・api 30件・E2E 2件が失敗。**すべて想定どおり**（実装待ち）。型チェック・Lint・整形はすべて通る（§4）

## 1. T7-3 web の単体テストの時間切れ（直した）

### 1.1 遅いテストの特定（T7-3-01。直す前・通常の負荷）
直す前のコミット `6c04006` で、ほかの重い処理を流さずに web の全件を2回流した（`npx vitest run --reporter=json`）。全件の時間 **78.15 秒・78.86 秒**（2471 件。T7-6 の照合の2件は落ちる。§1.4）。下は2回目。

**時間の長いテストの上位 20**（ms）
| # | 時間 | ファイル | テスト（先頭） |
|---|---|---|---|
| 1 | 3373 | graph/network-layout.test.ts | S2-3: 配置の関数のファイルに、配置の数の値を直書きしない（S2-3-87） |
| 2 | 2521 | App.strict-mode.test.tsx | PG-2: StrictMode（本番と同じ）で ログイン → 最初の図 → お知らせ → 作る → 誘う … |
| 3 | 2409 | graph/network-layout.test.ts | S2-3: α（netAttract）を 0 にした配置では、F-N4 の上の条件が落ちる（S2-3-14） |
| 4 | 1984 | graph/tokens-s6.test.ts | T6-4: 消した12個は tokens.css に変数としては無く … ほかのどのファイルにも出てこない（T6-4-01） |
| 5 | 1808 | App.strict-mode.test.tsx | PG-6: StrictMode（本番と同じ）で 図の一覧で人を選ぶ → … |
| 6 | 1469 | App.strict-mode.test.tsx | PG-6: StrictMode なしで … |
| 7 | 1459 | App.strict-mode.test.tsx | PG-2: StrictMode なしで … |
| 8 | 1358 | App.interface-wording.test.tsx | **PG-1: ピアの詳細に見出し「インターフェース」…（PG-1-07）**（C3-1 で落ちた1件） |
| 9 | 1240 | App.mobile-pulse.test.tsx | T5-2: 「お知らせ」のタブで申請を承認 → … is-pulse が付かない（T5-2-20） |
| 10 | 1198 | App.group-create-race-late-list.test.tsx | PG-2: (2)(5) StrictMode … |
| 11 | 1194 | App.mobile-sheet-ime.test.tsx | 変換の途中の Esc ではシートを閉じない … |
| 12 | 1151 | App.group-create-race-late-list.test.tsx | PG-2: (2)(5) 待つ間にお知らせを開 … |
| 13 | 1144 | App.group-create-unreachable.test.tsx | PG-2: (a) API_UNREACHABLE → … |
| 14 | 1105 | App.group-s3.test.tsx | FB2-1: (a) POST /peer-groups が 409 PEER_GROUP_NAME_TAKEN … |
| 15 | 1104 | App.search-refresh-c2.test.tsx | S2-1: (3) 詳細から申請 → 応答（201）を止めた状態で … |
| 16 | 1099 | App.notifications-race.test.tsx | PG-4: 誘いが2件 … 409 の後の取り直し … |
| 17 | 1097 | App.connect-group.test.tsx | PG-7: isMember false・connected false … |
| 18 | 1042 | App.group-create-race.test.tsx | PG-2: 前提の確認 — 待つ間に何もしなければ … |
| 19 | 1018 | App.search-refresh.test.tsx | S2-1: (1) お知らせから … 探し直し |
| 20 | 1008 | App.mobile-resize.test.tsx | S4-1: スマホで探して候補を選び、シートを開いたまま 1024px にする … |

**ファイルごとの時間の上位 10**（ms・件数）
| # | 時間 | 件数 | ファイル |
|---|---|---|---|
| 1 | 29754 | 61 | App.search-refresh-c2.test.tsx |
| 2 | 13806 | 34 | App.group-create-unreachable.test.tsx |
| 3 | 12552 | 31 | App.notice-view-redraw.test.tsx |
| 4 | 11484 | 29 | App.group-create.test.tsx |
| 5 | 9537 | 17 | App.group-create-race-late-list.test.tsx |
| 6 | 8336 | 30 | App.notifications-s3.test.tsx |
| 7 | 8072 | 34 | App.connect-peer.test.tsx |
| 8 | 7846 | 22 | App.mobile-ops.test.tsx |
| 9 | 7682 | 5 | App.strict-mode.test.tsx |
| 10 | 7576 | 62 | graph/network-layout.test.ts |

**C3-1 で落ちた2件の時間**（上位 20 に入らないものも）
- `App.interface-wording.test.tsx` の PG-1-07: ピアの詳細（ファイルの1件目）**1358ms**、ほかの5件は 509・371・270・193・56ms
- `App.graph-resize.test.tsx` の T1-5-08 (3): 「作り直した後も、選んでいる人のノードだけが is-selected を持つ」**531ms**、ほかの4件は 283・228・185・146ms（ほか 176ms）

**遅い訳の見立て**
1. **主な訳は CPU の取り合い**: 105 ファイルがそれぞれ jsdom の環境を作り（vitest の出力で1ファイル 約 1.44 秒の立ち上げ）、8 コアを取り合う。テストの時間は CPU を待つ時間を含む。同じテストを4ファイルだけで流すと、1位の S2-3-87 は 3373 → **68ms**、3位の α=0 は 2409 → 116ms、PG-2 の StrictMode は 2521 → 1377ms、PG-1-07 は 1358 → 326ms になった。テストの中身の重さより、全件を流す時の混み具合で延びる
2. テストの中の**動的な読み込み**（`await import('node:fs')`、`vi.resetModules` の後の `import('./network-layout')`）は、混んでいる時に Vite の変換の待ちに並ぶので数秒かかる（1位・3位）
3. **ファイルの読み込み**: tokens-s6 の T6-4-01 は、`packages/web/src` の約 200 ファイルを1件目のテストの中で初めて読む（Windows のフォルダのバインドマウント越し）
4. **画面全体を描く流れ**: StrictMode の主な流れ（ログイン → 図 → お知らせ → 作る → 誘う）は描き直しと `waitFor` の待ちが多い
5. **ファイルの1件目**: そのファイルで初めて画面を描くテストは、遅い読み込み（`vi.mock` の中の `loadFakeCreateCy` で cytoscape を読む等）の分を払う（PG-1-07 の1件目が 1358ms、2件目以降は 56〜509ms）
- 本物の時計で待つ（`settle(30)` など）・CSS の読み込み（`layout-css-*` は `beforeAll` に 30 秒の上限が既にある）は上位の訳ではなかった

### 1.2 直し方（T7-3-02）
順に (1) → (2) を行った。
1. **要らない待ちを減らす**: `graph/network-layout.test.ts` の S2-3-87 で、テストの中の `await import('node:fs')` をファイルの先頭の読み込み `import { readFileSync } from 'node:fs'` にした（`async` も外した）。確かめる中身（読むファイル・取り除く注釈・`expect` 1つ）は同じ。全件の中の時間は 3373ms → 上位 20 から外れた
   - ほかの遅いテストは、待ちが確かめる中身（画面の流れ・`waitFor`）そのものか、混み具合の待ちなので、中身を変えずに減らせる所は無かった
2. **それでも足りないので、全体の既定の上限を上げた**: `packages/web/vitest.config.ts` に `testTimeout: 15_000`（15 秒）。注釈に値と理由を書いた
   - 全体の既定にした訳: 遅くなるテストが特定のファイルに決まらない（C3-1 の2件は通常は 0.5〜1.4 秒で、負荷の高い時に別々のテストが落ちた。直した後の負荷の高い回では tokens-s6 の T6-4-01 が **5241ms**（今までの 5 秒なら時間切れ）になった）
   - 値の根拠: 通常の負荷でのいちばん長いテストは、直す前 3373ms、直した後の3回で 3170・4741・2810ms。いちばん長い 4741ms の 3倍（14.2 秒）以上で、20 秒以下（T7-3-02）
   - ファイル・テストごとの上限（`it(…, 30_000)` など今あるもの）は変えていない

### 1.3 揺れないこと（T7-3-03）と時間（T7-3-04）
直した後に、web の全件を **5回続けて**流した（2回目・4回目は、5 秒後に始まる web の全件と同時に `docker compose exec -T api npm test` を流した）。

| 回 | 負荷 | 件数 | 成功 | 失敗 | 時間切れ | 全件の時間（vitest の Duration） | いちばん長いテスト | C3-1 の2ファイルのいちばん長い |
|---|---|---|---|---|---|---|---|---|
| 1 | なし | 2471 | 2469 | 2 | **0** | 93.81 秒 | 3170ms（StrictMode PG-2） | 941ms |
| 2 | api の全件（707 件成功・155.25 秒）と同時 | 2471 | 2469 | 2 | **0** | 105.20 秒 | 3291ms（tokens-s6 T6-4-01） | 1013ms |
| 3 | なし | 2471 | 2469 | 2 | **0** | 93.00 秒 | 4741ms（tokens-s6 T6-4-01） | 1142ms |
| 4 | api の全件（707 件成功・167.90 秒）と同時 | 2471 | 2469 | 2 | **0** | 117.97 秒 | **5241ms**（tokens-s6 T6-4-01） | 1530ms |
| 5 | なし | 2471 | 2469 | 2 | **0** | 79.68 秒 | 2810ms（StrictMode PG-2） | 863ms |

- 5回とも**時間切れ 0**。失敗の2件はどの回も同じ `tokens.test.ts` の T1-5-01 と `tokens-s5.test.ts` の FB4-1-20（T7-6 で `tokens.css` が先に 192 になったため。想定どおり。§1.4）で、時間とは関係しない
- 4回目は 5 秒を超えたテストがあり、今までの既定（5 秒）なら時間切れで落ちていた。直した上限（15 秒）にはまだ 2.9倍の余裕がある
- **T7-3-04**: 通常の負荷の全件の時間は、直す前 78.15・78.86 秒（中央 約 78.5 秒）→ 直した後 93.81・93.00・79.68 秒（中央 93.0 秒。+18%）。3割（102 秒）を超えて延びていない。直した中身（上限と読み込みの位置）は時間を延ばさないので、差は機械の揺れとみる（同じ日の直す前の2回と5回目は 78〜80 秒）
- **申し送り**: 5回の確かめは、T7-6 の照合の2件が落ちている状態で行った。T7-6 の実装の後（全件がグリーンになった後）のモードB で、もう一度 5回（うち2回は api と同時）を流すことを勧める

### 1.4 直したテストの差分の確かめ（T7-3-05）
- `packages/web/src/graph/network-layout.test.ts`: `readFileSync` の読み込みをテストの中の動的な読み込みから先頭の静的な読み込みへ移し、テストの `async` を外しただけ。読むファイル（`./network-layout.ts`）・注釈の取り除き方・探す正規表現・`expect` の数（1）と中身は同じ。テストの名前も同じ
- `packages/web/vitest.config.ts`: `testTimeout` の1行と注釈だけ。テストの中身は変わらない
- 件数は減っていない（`skip`・`only` を足していない）

## 2. 足した・変えたテスト

### 2.1 足したファイル
| ファイル | 受入条件 | 中身 |
|---|---|---|
| `packages/web/src/App.graph-view-lazy.test.tsx`（6件） | T7-1-05・T7-1-06 | `graph/group-layout` の `groupPositions` を、元の関数をそのまま呼ぶ `vi.fn` に差し替えて呼ばれた回数を数える（数え方は tester が決める。図を作る時の回数は effect の回数に左右されうるので、操作の前後の差だけを見る）。ネットワーク表示で作る（最初の表示・中心の切り替え・自分に戻す・大きな大きさの変化）時は 0、同心円に切り替えた時に 1、行き来しても 1 のまま。同心円で作った図は切り替えで 0。値は、同心円で作った図の全点の位置・`z`・`labelRoom` と輪の目安（位置・w・h）を `===` で比べる。作り直さない小さな大きさの変化（552×450 → 552×440）の後でも図を作った時の値で、前提として 552×440 で作り直した値は違うことも確かめる |
| `packages/web/src/screens/graph-canvas-shape.test.ts`（5件） | T7-1-01〜T7-1-03 | 書き出し（`GraphCanvas`・`NO_MATCH`・型 `GraphCanvasControl`・`MatchSets`）、`../graph/createCy` を読む場所、`GraphCanvas.tsx` 300 行以下、`GraphCanvas.tsx` が同じフォルダから読むファイル（切り出し先）が 250 行以下、`eslint-disable` が無い |
| `packages/web/src/graph/network-layout-groups.test.ts`（13件） | T7-4-01〜T7-4-05 | F-N10・F-N11 の前提、H は塊B 側・K は塊A 側、α=0 でどちらも落ちる、S2-3-03・04・10 の性質、シードのグループとピアの距離の平均 |
| `packages/web/src/test/network-fixtures.ts`（固定の応答を足した） | T7-4 | `FN10`・`FN11`（sprint-7.md の F-N10・F-N11 のとおり。K の `memberCount` は 2 に上書き） |
| `packages/web/src/App.mobile-empty-summary.test.tsx`（7件） | T7-5-05・T7-5-07・T7-5-03（jsdom の所）・T7-5-02（CSS の文字） | スマホで空の時の `data-empty="true"`・見える文 `.graph-summary__empty`（`aria-hidden`）・見出しと人数を DOM に残して見た目だけ隠す（`visually-hidden` か `[data-empty` の子の規則で同じ定型。mobile.md §17.3 のどちらでもよい）・帯の中の文は `visually-hidden`・読み上げの木で1回。つながりのある図・読み込み中・エラー・PC は今のまま。空 ⇄ つながりありを中心の切り替えと自分に戻すで行き来。CSS は色・行の高さ・`overflow-wrap`・`font-size` を書かない・行を切らない |
| `e2e/empty-message.spec.ts`（PC 2件・スマホ 2件） | T7-5-01〜T7-5-04・T7-5-06・T7-5-07 | 応答の差し替え（`page.route` で network の応答を中心だけにする）。自分が中心と「橋本 さくら」が中心（探す・一覧で探して「この人のつながりを見る」）。スマホ 375×812 の 100%・200%（必須）と 320×568（記録）、PC 1280 開・たたむ・1024 開の 100%（必須）と 200%（記録）、同心円・ネットワーク。見える空の文の箱と中心の円・中心の名前の箱・図の見方・切り替え・下のタブ・キャンバス・画面の端、中心がキャンバスの真ん中、スマホの帯の中の文とまとめの人数が 1px 以下（見た目だけ隠す）、自分に戻すとまとめが見える。測った箱を「T7-5 箱」の行で出力に残す（mobile.md §17.4 の表を直す元） |
| `packages/api/src/routes/search-parallel.test.ts`（9件） | T7-8-04〜T7-8-07 | テストの中の道具 `scriptedDb`（pool.query と借りた接続の query を包み、回数・同時に走っている数の最大・応答の時に走っている数を数え、n 回目を接続の失敗・SQL の失敗にし、失敗を返すまでの待ちを入れられる）。回数 10・11・400 は 1、同時の最大 2 以上、存在の確かめ（(1)）の間にほかを出さない、(1) 先頭から n 回成功の後すべて失敗・(2) k 回目だけ失敗をそれぞれ1回目から最後まで（指定なし・あり）で 503・`unhandledRejection` なし・応答の時に走っている問い合わせ 0、SQL の失敗は 500、2つの失敗で出した順の最初を投げる |
| `packages/api/src/code-shape-s7.test.ts`（6件） | T7-8-02・T7-8-03・T7-9-01 | ソースの文字（注釈を除く）で: `MAX_HOP` の定めは `domain/` の1か所、peer-detail と search が `../domain/` から読む、services どうしで読み込まない。`pendingRequestToMe`・`pendingPeerRequestsOf` に向きの式が無い、repo の `'outgoing'` は 1〜2 か所。`group-requests.ts` は `judgeVotes` を2か所以上で使い `isMajority(` を呼ばない |
| `packages/api/src/domain/connection-rules.test.ts`（15件） | T7-9-01 | `judgeVotes({ side, approvals, rejections, size })` → `'forward' / 'accepted' / 'declined' / 'undecided'` の表（受入条件の5行＋ちょうど半数・人数1）、前提の内の全部の組（人数 1〜9・両方の側・438 通り）を決まりと照らす、申請の時の判定（賛成1・反対0）は人数1だけ届ける |
| `packages/api/src/db/migrate-constraint.test.ts`（10件） | T7-9-06〜T7-9-08・T7-9-10 | `log.ts` の `errorConstraint(err)`: (1) cause の中の制約名 (2) 形の外れた値（64文字・空・空白・引用符・接続 URL の形・日本語・`-`・数・null・物）は出さない (3) 無い時は undefined (4) 外側にだけ constraint があり code の例外に無い時は出さない、code の形が外れた例外の constraint も出さない。起動を中止するログが「マイグレーションに失敗したため起動を中止します（code: 23505、制約: peer_groups_name_key_uq）」の1行、無い時は今と同じ、`logError` は今の形のまま。本物の DB（scb_test）で一時の表に重なりを入れて一意のインデックスを作り、`code` 23505・`constraint` がインデックス名（pg の例外と Drizzle が包んだ例外の両方） |

- 関数の名前（tester が決めた）: B5 の純関数は `domain/connection-rules.ts` の **`judgeVotes`**（戻り値 `'forward' | 'accepted' | 'declined' | 'undecided'`）、B8 は `log.ts` の **`errorConstraint`**。developer が別の名前にしたい時は、テストの名前を合わせる直しをオーケストレーター経由で tester に戻す
- `migrate-cli.ts` のログ（T7-9-06 の後半）は、モジュールを読むと `main` が走る作りのため自動テストにしていない。コードレビューで、`startMigrations` と同じ組み立て（`errorConstraint` を使い同じ形の文）を使っていることを見る

### 2.2 変えたテスト（期待値の変更。T7-0-01 の例外）
| ファイル | 変えた所 | よりどころ |
|---|---|---|
| `packages/web/src/graph/tokens-s5.test.ts` | 照合の表の `groupReachWide` の期待 144 → **192**、先頭の注釈の「R2 = 144」→「R2 = 192（Sprint 5・6 は 144）」 | T7-6-06 (1) |
| 同上 | FB4-1-20 の「R2 は R の 1.5倍（… 2倍にしない）」→「R2 は R の **2倍**（192。§17.3。範囲の線引き 5）」。掛ける数 1.5 → 2。`expect` の数（1）と形は同じ。理由の注釈は §17.3 のトークンの項に合わせた | T7-6-06 (3) |
| `packages/web/src/graph/group-layout.test.ts` | 定数 `R2` 144 → **192**、H5' のテストの名前「R2（144）以内」→「R2（192）以内」、先頭の注釈に「Sprint 7 で R2 = 192」 | T7-6-06 (2) |
| 同上（足した） | デモの流れの後の形の 375×513・375×517・375×373 で「防災テックの会」が段1・段2・段2.5、位置が数え直しと同じ、選んだ名前が重ならない（3件） | T7-6-02・T7-6-06 |

- ほかに段を直書きしたテストの期待の変更は無い
- 確かめ（一時の変更。元に戻した）: 写し `GRAPH_TOKENS.groupReachWide` を一時的に 192 にして `group-layout.test.ts`・`tokens-s5.test.ts`・`tokens.test.ts` を流すと **708 件すべて成功**（足した3件は「段2.5（目標から 153）、選んだ時の名前は下、重なりなし」）。流した後すぐ `git checkout` で 144 に戻した（写しは developer が直す）。計算の報告 `sprint-7-C1-dev-calc.md` と合う

## 3. 失敗の確認（実装の無い所は期待どおり落ちる）

### 3.1 web（全件 2500 件: 成功 2471・失敗 29。86.72 秒）
| ファイル | 落ちた数 | 落ちた訳（想定どおり） |
|---|---|---|
| `graph/group-layout.test.ts` | 20 | 写し `GRAPH_TOKENS.groupReachWide` が 144 のまま（テストの数え直しは 192）。H5（位置の一致）・H8'・(3) と、足した T7-6 の3件。写しを 192 にすると全部通る（§2.2） |
| `graph/tokens-s5.test.ts` | 2 | 写しが 144（期待 192・2倍） |
| `graph/tokens.test.ts` | 1 | T1-5-01 の照合（`tokens.css` 192 と写し 144） |
| `App.graph-view-lazy.test.tsx` | 2 | T7-1-05 の「ネットワーク表示で作る時に呼ばない」（今は 1回呼ぶ） |
| `App.mobile-empty-summary.test.tsx` | 4 | T7-5-07 のスマホの空の形（`.graph-summary__empty` が無い）3件と CSS の規則1件 |
| `screens/graph-canvas-shape.test.ts` | 1（全件の後に足した） | T7-1-02 の `GraphCanvas.tsx` 300 行以下（今 526 行） |

- 今の作りで通るもの（守り）: T7-1-05 の「同心円で作った図は切り替えで呼ばない」、T7-1-06 の3件、T7-1-01・T7-1-03、T7-4 の13件すべて（設計の見込みどおり、配置のコードは変えずに満たす。α=0 では H は塊A 側（H→A 326・H→B 545）、K は塊B 側（K→A 527・K→B 377）に落ちる。T7-4-05 は 0.5 以上 4組 平均 92.1・0 の組 123組 平均 349.9）、T7-5 のつながりのある図・エラー・PC の3件
- 全件の後に `graph-canvas-shape.test.ts` を足したので、web は今 2505 件（成功 2475・失敗 30）になる見込み（単独で流して 5件中1件失敗を確かめた）

### 3.2 api（全件 749 件: 成功 719・失敗 30。85.90 秒）
| ファイル | 落ちた数 | 落ちた訳 |
|---|---|---|
| `domain/connection-rules.test.ts` | 15 | `judgeVotes` が無い |
| `db/migrate-constraint.test.ts` | 8 | `errorConstraint` が無い（7）、起動を中止するログに制約名が無い（1）。本物の DB の2件は、`errorConstraint` の前の確かめ（`code` 23505・`constraint` がインデックス名 `t7_dup_uq`）を通ってから落ちる＝**PostgreSQL 16 はこの失敗に制約名を付ける**（T7-9-08 の前提は満たす） |
| `code-shape-s7.test.ts` | 6 | `MAX_HOP` が `services/peer-detail.ts` にある・search が services から読む、向きの式が3か所、`judgeVotes` を使っていない |
| `routes/search-parallel.test.ts` | 1 | T7-8-04 の同時の最大が 1（順に待っている） |

- 今の作りで通るもの（守り）: 回数（10・11・1）、存在の確かめが先、途中の失敗の 503・500、`unhandledRejection` なし、応答の時に走っている問い合わせ 0、2つの失敗の順（今は順に待つので満たす。`Promise.all` だけで同時に出すと「応答の時に走っている数」と「出した順の最初」で落ちる形にした）。ログの「制約名が無い時は今と同じ」「`logError` は今の形」
- 既存の 707 件はすべて成功（T7-8-01・T7-9-02 の結合テストを含む）

### 3.3 shared
- 19 件すべて成功

### 3.4 E2E
- `e2e/empty-message.spec.ts` だけを流した: **PC 2件 成功**（PC は変えないので今の作りで必須を満たす）、**スマホ 2件 失敗**（`.graph-summary__empty` が無い。想定どおり）
- 全件の結果は §4 の末尾

## 4. 今の時点の全テストの結果
| 項目 | 結果 | 想定どおりか |
|---|---|---|
| web 単体 | 2500 件中 29 失敗（§3.1）＋足した形のテスト 1 失敗 | はい（実装待ち） |
| api 単体・結合 | 749 件中 30 失敗（§3.2） | はい（実装待ち） |
| shared | 19 件成功 | — |
| 型チェック（web・api・shared・E2E） | 成功 | — |
| Lint（web・api・shared） | 成功（警告 0） | — |
| 整形（web・api・shared・ルート） | 成功 | — |
| E2E 全件（PC・スマホ） | §4.1 | — |

### 4.1 E2E 全件
- `docker compose run --rm e2e`（PC・スマホ、1 worker）: 36 件中 **成功 16・失敗 2・見送り 18**（2.7 分）
- 失敗の2件は `empty-message.spec.ts` のスマホ（自分が中心・橋本 さくらが中心）。`.graph-summary__empty` の文を待つ所で落ちる（実装待ち。想定どおり）
- 見送り 18 件は、PC だけ・スマホだけで流すテストの、もう片方のプロジェクトの分（`test.skip(({ isMobile }) => …)`。今までと同じ）
- 既存の E2E（デモの流れ・ネットワーク表示ほか）はすべて成功

## 5. 受入条件 ↔ テストの対応
| 受入条件 | テスト・確かめ方 | 状態 |
|---|---|---|
| T7-0-01 | 全件（§4）。期待値の変更は §2.2 の T7-6-06 だけ。件数は増えただけ | 実装の後にモードB |
| T7-0-02 | 生成物の一致のテスト（既存）・api の結合テスト（既存）・T7-8-05 | 既存で守る |
| T7-0-03 | E2E 全件とサイクル3 のデモの通し。T7-5 の例外は `App.mobile-empty-summary`・`e2e/empty-message` | 動作確認 |
| T7-3-01〜05 | §1 | **済** |
| T7-1-01 | `graph-canvas-shape.test.ts`（書き出し・読み込み先）＋型チェック | 守り（通る） |
| T7-1-02 | `graph-canvas-shape.test.ts`（300 行・250 行）。(a)(b) の分け方の受け持ちはコードレビューで見る | 失敗（実装待ち） |
| T7-1-03 | `graph-canvas-shape.test.ts`（`eslint-disable` なし）＋ web の Lint | 守り |
| T7-1-04・T7-1-07 | 既存の図の画面のテスト・E2E（S2-3-21〜29・84 を含む） | 既存で守る |
| T7-1-05 | `App.graph-view-lazy.test.tsx` の3件 | 2件失敗（実装待ち） |
| T7-1-06 | `App.graph-view-lazy.test.tsx` の3件 | 守り（通る） |
| T7-1-08 | 文書（ui-designer 済み） | テストなし |
| T7-2-01〜05 | 手順は §6.1（動作確認で測る） | 未（開発の後） |
| T7-4-01〜05 | `network-layout-groups.test.ts` | 通る（コードを変えずに満たす。設計の見込みどおり） |
| T7-5-01〜04・06 | `e2e/empty-message.spec.ts`（必須は落とし、記録は出力）。シートを開いた時の記録は動作確認（§6.2） | スマホ失敗（実装待ち）・PC 通る |
| T7-5-05 | `App.mobile-empty-summary.test.tsx`（`aria-hidden`・読み上げの木で1回・帯の中の文）・E2E | 失敗（実装待ち） |
| T7-5-07 | `App.mobile-empty-summary.test.tsx`・E2E（自分に戻すとまとめが見える） | 失敗（実装待ち） |
| T7-6-01・04 | developer の計算（`sprint-7-C1-dev-calc.md`） | 計算済み |
| T7-6-02・03・06 | `group-layout.test.ts`（足した3件＋既存の §17.5 の条件 2〜4・§14.5）・`tokens-s5`・`tokens` | 失敗（写しの 192 待ち） |
| T7-6-05・07 | 人の確認・文書 | テストなし |
| T7-6-06 の写し | 動作確認で 375×812（画素比 2）のデモの承認の後の写し（§6.3） | 未 |
| T7-7-01・03 | 文書（ui-designer 済み） | テストなし |
| T7-7-02 | `App.side-pane.test.tsx`（既存） | 既存で守る |
| T7-8-01 | `routes/search.test.ts`・`peer-detail.test.ts`（既存） | 既存で守る |
| T7-8-02・03 | `code-shape-s7.test.ts` | 失敗（実装待ち） |
| T7-8-04 | `search-parallel.test.ts` | 1件失敗（実装待ち）・1件守り |
| T7-8-05〜07 | `search-parallel.test.ts` | 守り（通る） |
| T7-8-08 | 文書（architect 済み）。上限を置いた時は注釈をコードレビューで見る | テストなし |
| T7-9-01 | `connection-rules.test.ts`・`code-shape-s7.test.ts` | 失敗（実装待ち） |
| T7-9-02 | 既存の PG-7 ほか（`group-connection-*.test.ts`・`group-request-votes-decided.test.ts`） | 既存で守る |
| T7-9-03 | `lookup.test.ts`（既存）。注釈はコードレビュー | 既存で守る |
| T7-9-04・05 | 動作確認（§6.4）。web の型・Lint・整形・E2E は全件の実行で | 未 |
| T7-9-06〜08・10 | `migrate-constraint.test.ts`。`migrate-cli.ts` はコードレビュー | 失敗（実装待ち） |
| T7-9-09 | 文書（architect 済み） | テストなし |

未カバー（自動テストにしていない所）: T7-1-02 の受け持ちの分け方（(a)(b) を別にする）、T7-2 全体、T7-5 のシートを開いた時（記録）、T7-6-06 の写し、T7-9-04・05 の起動のログ、`migrate-cli.ts` のログ。いずれも動作確認かコードレビューで見る（§6）。

## 6. 動作確認で測る所の手順

### 6.1 T7-2（作り直しの時間。developer・tester）
- **直す前のコミット**: T7-3 の変更（この報告のテストの変更）をオーケストレーターがコミットした後、T7-1 を入れる前のコミット（T7-3-02 の前提。T7-3 はテストと設定だけ）。T7-1 の開発の前にコミットの id を控える
- **取り出し方**（直した後を測る日に、同じ日・同じ機械で）:
  1. 作業中の変更をコミットか `git stash -u` で退避する（`git status` が空であることを確かめる）
  2. `git switch --detach <直す前のコミット>` → `docker compose restart web`（Vite が読み直すまで待ち、http://localhost:5173 が開くこと）
  3. 測る（下）。前5回
  4. `git switch sprint/7` → `docker compose restart web` → 後5回
  5. 2〜4 をもう一度（前5・後5）。終わったら `git switch sprint/7`・`git stash pop`（退避した時）・`docker compose restart web`、`git status` が元どおりか確かめる
  - 取り出している間にテストやファイルの編集をしない（compose はこのフォルダをそのまま読むため）
- **全体の時間**（T7-2-02。Sprint 6 C2 §3.2 と同じ）: e2e のコンテナの Chromium（ヘッドレス）で、その回に新しく書いたスクリプト（`e2e/manual/` に置き、コミットしない）を `docker compose run --rm --entrypoint node e2e <スクリプト>` で動かす。シードを入れた直後に 山田 太郎 でログイン、ネットワーク表示にして、PC 1280×800（画素比 1、左を開く）で「坂本 航」を中心にする・自分に戻す、を交互に。`page.waitForResponse` で network の応答を待ち、`PerformanceResourceTiming.responseEnd` と、図の点のモデルの位置を **5ms ごと**に読んで「新しい中心が (0, 0) で点の位置が替わった時刻」の差を1回の値にする。各向き前10・後10。各回の値・中央値・最小・最大を表にし、合否は「後の中央値 ≦ 前の中央値 × 0.7」、後の中央値が前の最小 × 0.7 を上回る時はその旨も書く。目安 50ms は記録。スマホ 375×812（画素比 2）は各3回の記録
- **内訳**（T7-2-01。直す前のコミットで、developer が測る）: 8つの区切りに一時の `performance.mark` を入れて測る（`network-layout.ts` には入れない。測った後に `git checkout` で消す。コミットしない）。PC 各5回・スマホ 各3回の中央値
- **T7-2-05**: S2-3-63（配置の計算の時間）を同じ環境で測り直す（Sprint 6 は 3.9ms）
- **T7-2-04**: 直した後も E2E 全件（`network-view.spec.ts` の S2-3-42 を含む）と web の全件が通ること

### 6.2 T7-5（実機での確かめ。E2E で足りない所）
- E2E `e2e/empty-message.spec.ts` の出力の「T7-5 箱」の行（必須・記録の全部の画面の箱）を、`mobile.md` §17.4 の表の実測として報告に写す
- 動作確認で写しを残す: スマホ 375×812（画素比 2）の 100%・200% × 自分・橋本 さくら × 同心円・ネットワーク、PC 1280×800 開の 100%。`docs/sprints/img/sprint-7-C1-empty-<self|other>-<concentric|network>-<100|200>-<pc|sp>.png`
- 記録: 中心の点を選んで詳細シートが開いた時（低い・広い）の文の箱、320×568、PC の 200%（今の作りで、PC 1280 開・1024 開の 200% は空の文が中心の円に重なる。PC は変えないので記録だけ。下の §4.1 の前に測った値: 1280 開 200% の文 463〜565・円 529〜558）
- 読み上げ: 読み上げの木（Playwright の `accessibility` か `getByRole('status')`）で空の文が1回だけ

### 6.3 T7-6
- 動作確認で 375×812（画素比 2）、シードの直後に E2E のデモの流れ（探す → 佐藤 花子に申請 → 承認）をした後に「防災テックの会」を選び、写しを残す（`sprint-7-C1-bousai-after-demo-375x812-sp.png`）。名前の箱が自分・原田 颯太・1次の円と名前に重ならないことを、その回に新しく書いたスクリプトで箱を読んで確かめる
- `e2e/demo.spec.ts` の T5-1-02 (2) で押す四角が 375 の幅で (−48,128) に移る（`sprint-7-C1-ui-2.md` §4）。実装の後の E2E（スマホ）で、下のタブ・シートに隠れず押せるかを見る

### 6.4 T7-9 B7
- `docker compose up -d --build --wait` の後に `docker compose logs web` に `configLoader` と `without a file extension` の行が無いこと。http://localhost:5173/api/v1/health が 200

## 7. 気づいたこと・申し送り
- **T7-3**: tokens-s6 の T6-4-01（約 200 ファイルを1件目のテストで読む）が、直した後の負荷の高い回でいちばん長い（5.2 秒）。上限 15 秒の内だが、ファイルの読み込みを `beforeAll` に移す（フックの上限は 10 秒）と分けて見られる。今回は確かめる中身を変えないため直していない（改善候補にするかはオーケストレーターが決める）
- **T7-8 の数え方**: ログインの確認は1回の問い合わせ（`guardedDb` の allow = 1 と同じ前提）。実装でログインの確認の回数が変わると `search-parallel.test.ts` の回数が全部ずれるので、その時は前提の定数 `LOGIN_CHECK` を見る
- **T7-8-07**: 「応答の時に走っている問い合わせ 0」は、成功の結果を 5〜10ms 遅らせる道具で確かめる。`Promise.allSettled` で待つ作りなら通る
- **T7-1-05 の数え方**: `vi.mock('./graph/group-layout')` で差し替えるので、`groupPositions` を `group-layout.ts` の中から直接呼ぶ形（同じファイルの中の関数呼び）にすると数えられない。今は `group-elements.ts` から読み込んで呼んでいる（この形を保つ）
- **一時のファイル**: 測るための JSON の出力は作業の間だけリポジトリの外に移し、リポジトリには残していない。1回目の JSON の出力先の指定が Git Bash のパスの書き換えで崩れ、`packages/web/` に一時のフォルダができたので消した（中身は vitest の出力だけ）
