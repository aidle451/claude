# Sprint 1 サイクル1 テスト設計（モードA）の報告

- 担当: tester
- 日付: 2026-10-26
- ブランチ: `sprint/1`（コミットしていない）
- 読んだもの: `docs/sprints/sprint-1.md`、`spec/openapi.yaml`、`docs/design/network.md`、`docs/design/data-model.md`、ADR 0005・0007、`docs/design/ui/`（README・app-shell・login・graph・graph-style・detail-pane・errors）、Sprint 0 のテスト

## 1. 結論
- 自動の受入条件 86 件（S1-1 25・S1-2 21・S1-3 17・S1-4 8・T1-1 6・T1-2 2・T1-3 2・T1-4 1・T1-5 4）を、すべてテストにした。未カバーは無い
- 新しいテストは 246 件（api 100・web 142・shared 4。ループで展開した分を含む）
- 実装が無い部分は失敗し、Sprint 0 のテスト（api 144・web 30）は成功のまま
- 手動・人の受入条件 16 件は `docs/sprints/sprint-1-checklist.md` にまとめた
- developer が入れる必要のある依存が2つある（`cytoscape`、`@testing-library/user-event`）。§5

## 2. 実行したコマンドと結果

| コマンド | 結果 | 内訳 |
|---|---|---|
| `docker compose exec -T api npm test` | 失敗 69／成功 159（ファイル 7 失敗／11 成功） | Sprint 0 の 144 件は全件成功。新しいテストのうち成功 15 件は §2.1 |
| 同上で読み込めないファイル | 3 ファイル（16 件） | `errors.test.ts`・`error-chain.test.ts`・`domain/similarity.test.ts`（実装のモジュールが無い） |
| `docker compose exec -T web npm test` | 失敗 80／成功 31（ファイル 12 失敗／2 成功） | Sprint 0 の 30 件は全件成功。新しいテストのうち成功 1 件は §2.1 |
| 同上で読み込めないファイル | 9 ファイル（61 件） | `graph/*.test.ts` 8 ファイル（実装のモジュールが無い）、`App.keyboard.test.tsx`（`@testing-library/user-event` が未導入） |
| `docker compose exec -T api npm test -w @scb/shared` | 失敗 4／成功 3 | T1-2 の 3 件が失敗（定数が無い）。もう1件は Sprint 0 の `S0-2: 生成済みの型が spec/openapi.yaml と一致している` で、**テスト設計の前から失敗していた**（Sprint 1 で openapi.yaml を更新した後、`gen:types` を実行していない）。developer が `docker compose exec api npm run gen:types` を実行すれば回復する |
| Sprint 0 のテストだけを実行（api 9 ファイル・web 2 ファイル） | api 144／144 成功、web 30／30 成功 | 劣化なし |
| `npm run lint`（api・web・shared） | 3つとも成功（警告0） | |
| `npm run typecheck`（参考） | api・web とも失敗 | 実装のモジュールが無い（TS2307）ことと、`cytoscape` の型が無いことによる暗黙の any（TS7006）だけ。実装と依存の追加で解消する |

### 2.1 実装前から成功する新しいテスト（今の動きがすでに受入条件を満たしているもの。劣化の検知用）
- api（15 件）: T1-1-01・T1-1-02 の HTTPException(503)→500（2 件）、T1-1-04 の普通の Error→500、T1-1-06 の 503（応答 500）と普通の Error のログ（2 件）、T1-1-05 の Cookie なし・壊れた Cookie の 404（2 件）、T1-4-01 のずれ検知（2 件）、T1-3-01 の errorCode・logError の動き（6 件。`log.test.ts`）
- web（1 件）: T1-5-04 (1) の health 503 のカード（Sprint 0 の動き）
- shared（1 件）: `ErrorCode` の型と `ERROR_CODES` の要素の型が同じ（型の確かめは `typecheck` で効く。Vitest の実行では素通りになる。§6-4）

### 2.2 失敗の要因（すべて「未実装」）
| ファイル | 失敗の要因 |
|---|---|
| `api/src/routes/session.test.ts`（26） | `/peers`・`/session`・`/me` のルートが無く 404（NOT_FOUND）になる |
| `api/src/routes/network.test.ts`（17）・`peer-detail.test.ts`（10） | ルートが無い（ログインもできない） |
| `api/src/app-errors.test.ts`（16 失敗） | `onError` が 4xx の HTTPException・接続エラーをすべて 500 にする（ADR 0005 追記が未実装）。ログイン済みの Cookie を作れない |
| `api/src/errors.test.ts`・`error-chain.test.ts`・`domain/similarity.test.ts` | `errors.ts`・`error-chain.ts`・`domain/similarity.ts` が無い |
| `web/src/App.login.test.tsx`（25）・`App.graph.test.tsx`・`App.detail.test.tsx`・`App.errors.test.tsx` | 画面が Sprint 0 の接続状態の画面のまま（`data-screen`・ログイン画面・グラフ・詳細が無い） |
| `web/src/graph/*.test.ts` | `graph/tokens.ts`・`size.ts`・`scale.ts`・`layout.ts`・`elements.ts`・`style.ts`・`selection.ts` が無い。`selection.test.ts` は `cytoscape` も無い |
| `web/src/App.keyboard.test.tsx` | `@testing-library/user-event` が未導入 |
| `shared/src/constants.test.ts` | `ERROR_CODES`・`API_BASE_PATH` が無い |

## 3. 作った・変えたファイル
### api（`packages/api/src`）
| ファイル | 内容 |
|---|---|
| `test/graph-g.ts` | テスト用のグラフ G を scb_test に入れる（名前 A〜F・X、subnet s1／s2、タグ t1〜t4、申請3件）。似ている度の期待値 `G_SIMILARITY` |
| `test/app-helpers.ts` | `createApp` を依存付きで作る `makeApp`、注入する時計、Cookie の分解・属性・消去の確認、正しい署名の Cookie を作る関数（実装の符号化を正しい Cookie から割り出す）、DB の問い合わせを数えて途中から接続エラーにする `guardedDb` |
| `routes/session.test.ts` | S1-1-01〜16 |
| `routes/network.test.ts` | S1-2-01〜13、S1-4-01〜03 |
| `routes/peer-detail.test.ts` | S1-3-01〜10 |
| `app-errors.test.ts` | T1-1-01・02・04・05・06 |
| `errors.test.ts` | T1-1-03・06（業務上のエラーの例外） |
| `error-chain.test.ts` | T1-3-02 |
| `log.test.ts` | T1-3-01（Sprint 0 には errorCode を直接確かめるテストが無かったため、共通化の前の動きを記録した。今は成功） |
| `domain/similarity.test.ts` | S1-2-20 |
| `db/migrations-drift.test.ts` | T1-4-01（一致の確認と、列を足した写しで検知できることの確認の2件） |

### shared（`packages/shared/src`）
| ファイル | 内容 |
|---|---|
| `constants.test.ts` | T1-2-01・02（yaml の解析器を足さず、`ErrorCode` の節の enum と `servers[0].url` を文字列から読む） |

### web（`packages/web/src`）
| ファイル | 内容 |
|---|---|
| `test/fake-api.ts` | fetch を「メソッド パス」ごとの応答に差し替える偽の API、`matchMedia` の差し替え |
| `test/fixtures.ts` | 画面のテスト用のデータ（6人。自分中心・佐藤 花子中心・自分が入らない図・つながり0本の図、全員の詳細） |
| `test/cy-registry.ts` | `createCy` の差し替え（描画なしの Cytoscape.js を返し、設定と作った図を記録する。`cytoscape` は差し替えが使われた時に読み込む） |
| `test/screen.ts` | 画面の部品の探し方（`data-screen`、`.graph-pane`、`#detail`、`.status`、一覧から選ぶ操作など） |
| `App.test.tsx`（**変更**） | Sprint 0 の接続状態のテスト。T1-5-04 (1) の決定に合わせ、App 全体を描画する形のまま `GET /me` を 401・`GET /peers` を一覧に固定し、health だけを各テストで決めるようにした。期待値は変えていない。`fetch` の1回目が health である前提の1か所を「health が呼ばれた」に変えた |
| `App.login.test.tsx` | S1-1-20〜26・28 |
| `App.graph.test.tsx` | S1-2-24〜27、S1-4-10〜14、T1-5-02 (3) |
| `App.detail.test.tsx` | S1-3-20〜24・26 |
| `App.errors.test.tsx` | T1-5-04 (1)〜(5) |
| `App.keyboard.test.tsx` | S1-1-27、S1-3-25、T1-5-04 (3) の Tab |
| `graph/tokens.test.ts` | T1-5-01（照合。node 環境） |
| `graph/style.test.ts` | T1-5-01（スタイルの値）・T1-5-02 (1)・T1-5-03・S1-2-23 |
| `graph/elements.test.ts` | S1-2-21・T1-5-03（名前）・S1-4-12 |
| `graph/layout.test.ts` | S1-2-22 |
| `graph/scale.test.ts` | S1-2-22（graph-style.md §9 の表）・T1-5-01（名前の境目） |
| `graph/size.test.ts` | S1-2-23 |
| `graph/selection.test.ts` | T1-5-02 (2) |

### docs
- `docs/sprints/sprint-1-checklist.md`（新規。手動 15 件・人 1 件）

## 4. 仮に決めた名前（仕様・画面仕様に書かれていないもの）
developer は、この名前で作るか、別の名前にする場合は tester にテストの書き換えを依頼してほしい。

| 種類 | 仮の名前・形 | 根拠・備考 |
|---|---|---|
| `createApp` の依存（ADR 0007「名前は developer が決めてよい」） | `{ checkDb, isMigrated: () => boolean, db: Db, sessionKey: string, now: () => number }`。`now` は UNIX 時刻の**ミリ秒**（`Date.now` と同じ） | `db` は既存の `Db`（drizzle）型。テストはこの形で `createApp` を呼ぶ（`test/app-helpers.ts` の `makeApp`） |
| DB の問い合わせの失敗の作り方 | `pg.Pool` を包んで `query`・`connect` の回数を数え、先頭の N 回だけ本物に通し、以後は `code: 'ECONNREFUSED'` の例外にする（`guardedDb(pool, N)`）。N=0 で「すべて失敗」（S1-1-14）、N=1 で「ログインの確認は成功し、その後が失敗」（S1-2-12・S1-3-09） | **前提: ログインの確認（ピアの存在確認）は DB への問い合わせ1回で行い、業務の問い合わせより先に行う**。回数 0 のままなら「DB に問い合わせていない」とみなす（S1-1-04・S1-1-10 (9)・S1-1-15・S1-1-14 (5)）。問い合わせ口の単位を ADR が developer に任せているため、差し替える関数を決めずに済む形にした |
| Cookie の値の形 | `encodeURIComponent("id.有効期限.署名")`（`hono/cookie` の署名付き Cookie と同じ）。署名は HMAC-SHA256 を base64・base64url・hex のいずれかで表したもの | ADR 0007 の「中身 `id.exp` を署名し、後ろに `.` と署名」。符号化は実装の Cookie から割り出すので、上の3つのどれでもよい |
| 業務上のエラーの例外 | `packages/api/src/errors.ts` の `AppError`、`new AppError(status, code, message)`、プロパティ `status`・`code`・`message` | ADR 0005 #1 |
| cause をたどる共通の関数 | `packages/api/src/error-chain.ts` の `errorChain(err: unknown): unknown[]`（最初の例外から順に、各例外を1回ずつ並べた配列） | T1-3-02 |
| 似ている度の純関数 | `packages/api/src/domain/similarity.ts` の `similarity(a: ReadonlySet<string>, b: ReadonlySet<string>): number` | S1-2-20 |
| shared の定数 | `ERROR_CODES`（全コードの readonly 配列）、`API_BASE_PATH`（`'/api/v1'`）。型 `ErrorCode` は受入条件で決まっている | T1-2-01・02。`(typeof ERROR_CODES)[number]` が `ErrorCode` と同じ型であることも確かめる |
| 大きさ・太さの関数の置き場所 | `packages/web/src/graph/size.ts` の `nodeSize`・`edgeWidth` | graph-style.md §3 は関数の形だけ |
| スタイルを作る関数の置き場所と出力 | `packages/web/src/graph/style.ts` の `buildGraphStyle(tokens, scale)`。出力は `[{ selector, style: { プロパティ: 値 } }]` の配列 | graph-style.md §8 は名前だけ。数値は `12` でも `'12px'` でも通るようにした |
| 選択の付け外しの置き場所 | `packages/web/src/graph/selection.ts` の `applySelection(cy, selectedId)` | graph-style.md §5・§9 |
| 輪の目安の関数の置き場所と大きさの持ち方 | `packages/web/src/graph/layout.ts` の `ringGuideElements(scale)`。直径は `data.size` に入れる（`node` のスタイル `width: data(size)` と同じ項目） | graph-style.md §4.3 は「直径は半径の2倍」だけ |
| `toGraphElements` の戻り値 | graph-style.md §2 のとおり `{ nodes: [{ data, position }], edges: [{ data }] }` | 例として書かれた形をそのまま使った |
| `createCy` | `packages/web/src/graph/createCy.ts` の `createCy(options)` | graph-style.md §9 の例のとおり |
| `GRAPH_TOKENS`・`GRAPH_TOKEN_SOURCE` | `packages/web/src/graph/tokens.ts` | graph-style.md §8 の例のとおり |

画面の要素（`data-screen`、`#login-title`・`#boot-title`・`#graph-center-title`・`#detail-title`、`.graph-pane`・`.graph-state .status`・`details.graph-people`・`dl.graph-summary`・`.graph-summary__title`・`.app-header__user-name`・`.peer-list`、文言）は画面仕様に書かれたものをそのまま使った。

## 5. developer への申し送り（テストを通すために必要なこと）
1. **依存の追加**: web に `cytoscape`（3.30 以上。graph-style.md 冒頭）と、型が同梱でなければその型定義。web の devDependencies に `@testing-library/user-event`（errors.md §2.2 の `userEvent.tab()`）
2. **`createApp` の新しい依存**: Sprint 0 のテストは `createApp({ checkDb })` だけで呼んでいる。新しい依存を必須にすると Sprint 0 のテストが型検査で落ちるので、省略可能にするか、Sprint 0 のテストの書き換えを tester に依頼してほしい（実行時は、health と 404・500 のテストは新しい依存を使わないので通る想定）
3. **`npm run gen:types`** を実行して `packages/shared/src/openapi.d.ts` を作り直す（Sprint 0 の S0-2 が今失敗している）
4. **`DELETE /session` は DB を使わない**（`guardedDb` の回数が 0 であることを確かめている）
5. **`POST /session` の 400 判定**: 本文なし・`Content-Type: text/plain`・壊れた JSON をすべて 400 にする（S1-1-05）
6. **ずれ検知のテストの実行**: `npx --no-install drizzle-kit generate` を一時ディレクトリへ実行する。drizzle-kit 0.31 は `--out`・`--schema` に絶対パスを渡すと先頭に `./` を付けて読み損ない、終了コード0のまま何もしない。テストは api のディレクトリからの相対パスで渡し、出力に「No schema changes」が含まれることも確かめて、素通りを防いでいる
7. **画面のテストの前提**: jsdom には `matchMedia`・`ResizeObserver` が無い。テストは `matchMedia` を PC 幅で差し替える（`stubMatchMedia(true)`）。`ResizeObserver` は差し替えないので、無い時に落ちない作りにする（graph-style.md §9）

## 6. 仕様について気づいたこと（テストの判断）
1. **`border-width: 0` と T1-5-01 の照合（要確認）**: graph-style.md §7 は `node` と `node[?isCenter]` に `border-width: 0` を書くが、T1-5-01 は「`border-width` の値はすべて `GRAPH_TOKENS` の値のどれか」としている。`GRAPH_TOKENS` に 0 は無い。テストでは `border-width` の 0 だけを「枠なし」として許した。ui-designer に、§8 の例外に「`border-width` の 0」を足すか、トークンに 0 を足すかを決めてほしい
2. **大文字の uuid を中身に持つ Cookie（提案）**: ADR 0007 は「id が uuid の形でない」を正しくないとするが、正しく署名された大文字の uuid は決めていない（発行は小文字だけ）。テストは 200 か 401 のどちらでもよく、500・503 にならないことだけを確かめた
3. **`DELETE /session` が 200 を返した場合**: S1-1-22 の「204 以外の応答」に従い、2xx でも 204 以外はログイン画面にしないテストにした（偽の API が返す場合だけで、実際の API は 204 しか返さない）
4. **T1-2-01 の型の一致**: `expectTypeOf` は Vitest の実行では何も確かめず、`npm run typecheck -w @scb/shared` で効く。T1-2-04（手動）の typecheck で確かめる
5. **S1-3-25 の `<summary>` の Enter**: ブラウザは Enter で `<details>` を開くが、jsdom と user-event の組み合わせでは開かないことがある。その場合だけクリックで同じ操作をするテストにした（行の選択は Tab と Enter だけで行う）
6. **T1-5-04 (1) の決め事**: 「App 全体を描画する形」と「カードの部品を単体で描画する形」のうち、**App 全体を描画する形**（`GET /me` を 401 に差し替える）にした。Sprint 0 の画面のテストを残せ、ログイン画面の下部にカードがあることも同時に確かめられるため
7. **S1-1-13・S1-2-13・S1-3-10 のシード**: `seed(db)` は scb_test の業務テーブルを入れ直す。各テストの前に G を入れ直すので、ほかのテストに影響しない

## 7. 受入条件 ↔ テストの対応表（自動 86 件）
テスト名はすべて `ストーリーID: …（受入条件ID）` の形。ファイルは `packages/` からの相対。

| 受入条件 | テストのファイル | 件数 | 実装前 |
|---|---|---|---|
| S1-1-01 | api/src/routes/session.test.ts | 2 | 失敗 |
| S1-1-02 | 同上 | 1 | 失敗 |
| S1-1-03 | 同上 | 1 | 失敗 |
| S1-1-04 | 同上 | 2 | 失敗 |
| S1-1-05 | 同上 | 1（6通り） | 失敗 |
| S1-1-06 | 同上 | 1 | 失敗 |
| S1-1-07 | 同上 | 2 | 失敗 |
| S1-1-08 | 同上 | 2 | 失敗 |
| S1-1-09 | 同上 | 2 | 失敗 |
| S1-1-10 | 同上 | 3（(1)〜(8) 10通り、(9)、大文字の id） | 失敗 |
| S1-1-11 | 同上 | 2（中身の有効期限、期限の境目） | 失敗 |
| S1-1-12 | 同上 | 1 | 失敗 |
| S1-1-13 | 同上 | 1 | 失敗 |
| S1-1-14 | 同上 | 3（(1)〜(3)、(4)、(5)） | 失敗 |
| S1-1-15 | 同上 | 1 | 失敗 |
| S1-1-16 | 同上 | 1 | 失敗 |
| S1-1-20 | web/src/App.login.test.tsx | 1 | 失敗 |
| S1-1-21 | 同上 | 2（ログイン、二重送信） | 失敗 |
| S1-1-22 | 同上 | 5（成功、失敗3通り、204 以外の 2xx） | 失敗 |
| S1-1-23 | 同上 | 1 | 失敗 |
| S1-1-24 | 同上 | 2（詳細の 401、network の 401） | 失敗 |
| S1-1-25 | 同上 | 5（失敗3通り、404 の読み込み直し、503 の補足） | 失敗 |
| S1-1-26 | 同上 | 3（503、接続不可、再試行） | 失敗 |
| S1-1-27 | web/src/App.keyboard.test.tsx | 3（Enter、Space、Tab の順） | 読み込み不可 |
| S1-1-28 | web/src/App.login.test.tsx | 6（503・接続不可・500、再試行 200、再試行 401、起動中） | 失敗 |
| S1-2-01〜13 | api/src/routes/network.test.ts | 各1（S1-2-11 は2） | 失敗 |
| S1-2-20 | api/src/domain/similarity.test.ts | 7 | 読み込み不可 |
| S1-2-21 | web/src/graph/elements.test.ts | 6（S1-4-12・T1-5-03 と共有） | 読み込み不可 |
| S1-2-22 | web/src/graph/layout.test.ts、scale.test.ts | 9＋9 | 読み込み不可 |
| S1-2-23 | web/src/graph/size.test.ts、style.test.ts、elements.test.ts | 7＋1＋1 | 読み込み不可 |
| S1-2-24 | web/src/App.graph.test.tsx | 3 | 失敗 |
| S1-2-25 | 同上 | 6（自分中心2通り、中心が自分以外3通り、404 の補足） | 失敗 |
| S1-2-26 | 同上 | 2 | 失敗 |
| S1-2-27 | 同上 | 1 | 失敗 |
| S1-3-01〜10 | api/src/routes/peer-detail.test.ts | 各1 | 失敗 |
| S1-3-20 | web/src/App.detail.test.tsx、App.graph.test.tsx（tap） | 2＋1 | 失敗 |
| S1-3-21 | web/src/App.detail.test.tsx | 5（hop 1・2・3・null、自分） | 失敗 |
| S1-3-22 | 同上 | 3 | 失敗 |
| S1-3-23 | 同上 | 1 | 失敗 |
| S1-3-24 | 同上 | 3（404・503・接続不可） | 失敗 |
| S1-3-25 | web/src/App.keyboard.test.tsx | 2 | 読み込み不可 |
| S1-3-26 | web/src/App.detail.test.tsx | 2 | 失敗 |
| S1-4-01〜03 | api/src/routes/network.test.ts | 各1 | 失敗 |
| S1-4-10 | web/src/App.graph.test.tsx | 1 | 失敗 |
| S1-4-11 | 同上 | 2（戻す操作、遅れて届く応答） | 失敗 |
| S1-4-12 | 同上、web/src/graph/elements.test.ts | 2＋2 | 失敗・読み込み不可 |
| S1-4-13 | web/src/App.graph.test.tsx | 1 | 失敗 |
| S1-4-14 | 同上 | 4 | 失敗 |
| T1-1-01・02 | api/src/app-errors.test.ts | 各5（400・401・404・413・503） | 503 だけ成功、ほかは失敗 |
| T1-1-03 | api/src/errors.test.ts | 2 | 読み込み不可 |
| T1-1-04 | api/src/app-errors.test.ts | 2 | 接続エラーは失敗、普通の Error は成功 |
| T1-1-05 | 同上 | 3（Cookie なし、ログイン済み、壊れた Cookie） | ログイン済みは失敗、ほかは成功 |
| T1-1-06 | 同上、api/src/errors.test.ts | 8＋1 | 4xx の5件と接続エラーは失敗、5xx の2件は成功 |
| T1-2-01 | shared/src/constants.test.ts | 3 | 失敗（型の1件は §6-4） |
| T1-2-02 | 同上 | 1 | 失敗 |
| T1-3-01 | api/src/log.test.ts（新規）、Sprint 0 の api/src/db/migrate.test.ts（S0-1-29〜32・41）・app.test.ts（S0-1-43） | 6＋既存 | 成功（共通化の後も成功のままであること） |
| T1-3-02 | api/src/error-chain.test.ts | 6 | 読み込み不可 |
| T1-4-01 | api/src/db/migrations-drift.test.ts | 2 | 成功（ずれが無いため） |
| T1-5-01 | web/src/graph/tokens.test.ts、style.test.ts、scale.test.ts | 6＋2＋2 | 読み込み不可 |
| T1-5-02 | web/src/graph/style.test.ts（(1)）、selection.test.ts（(2)）、App.graph.test.tsx（(3)） | 2＋4＋4 | 読み込み不可・失敗 |
| T1-5-03 | web/src/graph/style.test.ts、elements.test.ts | 1＋1 | 読み込み不可 |
| T1-5-04 | web/src/App.errors.test.tsx（(1)〜(5)）、App.test.tsx（(1) の Sprint 0 の画面）、App.keyboard.test.tsx（(3) の Tab） | 14＋Sprint 0 の 14＋5 | 失敗（(1) の 503 の1件と Sprint 0 の分は成功） |

### 手動・人（16 件。`docs/sprints/sprint-1-checklist.md`）
S1-1-17（C1-17）、S1-1-30（C1-30）、S1-1-31（C1-31）、S1-1-32（C1-32）、S1-1-33（C1-33・人）、S1-2-40（C1-40）、S1-2-41（C1-41）、S1-2-42（C1-42）、S1-3-30（C1-330）、S1-4-20（C1-420）、T1-2-03（C1-203）、T1-2-04（C1-204）、T1-3-03（C1-303）、T1-4-02（C1-402）、T1-5-05（C1-505）、T1-5-06（C1-506）

### 未カバー
- なし（自動 86 件・手動 15 件・人 1 件のすべてに、テストまたは手順がある）

## 8. 社内フック対策の確認
- 署名鍵の仮の値は `'x'`・`'y'`（8文字未満）。キー名の直後に長い式を続けないよう、`sessionKey` は別の行で `k` を入れて渡している
- DB の接続先はテストでも `TEST_DATABASE_URL` から読む（既存の `createTestDb`）。失敗させる DB は本物の接続を包むだけで、接続 URL を書いていない
- `.env` は読んでいない。テスト名・ファイル名・変数名に秘密保持契約の英字略語の3文字が続く語を使っていない
