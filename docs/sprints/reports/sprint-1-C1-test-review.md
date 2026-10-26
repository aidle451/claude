# Sprint 1 サイクル1 テスト設計レビュー

- 担当: reviewer
- 日付: 2026-10-26
- 対象: 未コミットのテスト（api 11 ファイル＋補助2、web 13 ファイル＋補助4、shared 1、App.test.tsx の変更）、`docs/sprints/sprint-1-checklist.md`、`docs/sprints/reports/sprint-1-C1-test.md`
- 参照: `docs/sprints/sprint-1.md` の受入条件、ADR 0005・0007、`docs/design/ui/graph.md`・`graph-style.md`
- 再現の確認: `docker compose exec -T api npx vitest run` を実行し、報告どおり「失敗 69（未実装）・読み込めない 3 ファイル・Sprint 0 は成功」であることを確かめた。テスト用 DB の照合順序（`en_US.utf8`。ただし `'B' < 'a'` が真で、実際はバイト順に並ぶ）も確かめた

## 結論
- 重大 0／要修正 4／提案 11
- 自動の受入条件 86 件はすべてどこかのテストに対応しており、テスト名とストーリーID の突合も取れている。期待値を仕様の数値から書いており、実装の写しにはなっていない。仮の名前・依存も仕様と矛盾しない
- ただし「並び順」「不正な Cookie」「自動で呼び直さない」の3つで、壊れた実装でも通ってしまう穴がある（下の要修正1〜4）。どれもテスト側の小さな直しで済み、仮の名前は変わらないので、developer は並行して実装に入ってよい

## 指摘（重大度順）

### [要修正] packages/api/src/test/graph-g.ts:316-326・338-347 — G の id が毎回乱数のため、並び順のテストが「name 順」と「id 順」を見分けられない
- 失敗シナリオ: G の id は DB の既定値（乱数の uuid）で決まる。次のテストは、たまたま id の順が name の順と同じになった回では、id で並べる誤った実装でも成功する
  - S1-3-01・S1-3-08 の `mutualConnections` が [B, C]（name 順）: B と C の id の大小は毎回 1/2 の確率で入れ替わる。`ORDER BY id` の実装は約半分の回で成功し、残りで失敗する（不安定なテストになり、原因も分かりにくい）
  - S1-2-06 の同じ hop の B・C の並び、S1-1-01 の s1 の中の D, E, F, X の並びも同じ
  - S1-2-05 の「source は小さい id」も、id の大小が name の大小と一致した回では「source は name の小さい方」の誤りを見逃す
- 修正の方向性: `insertPeer` に id を渡せるようにし、G の7人に固定の uuid を入れる。**id の順を name の順と逆にする**（例 A が最も大きく X が最も小さい）。あわせて、固定の id には a〜f の文字を含める（数字だけの id だと `toUpperCase()` で変わらず、S1-1-07・S1-2-11・S1-3-06 の「大文字の id」のテストが素通りになる）。S1-1-01 の2つめのテスト（同名の2人）は今のまま乱数でよい（期待値を `sort()` で作っているため）

### [要修正] packages/api/src/routes/network.test.ts:130-141 — S1-2-06 の「hop の小さい順」が、name だけで並べる実装でも成功する
- 失敗シナリオ: A 中心の応答は hop の順（A0, B1, C1, D2, E3）と name の順（A, B, C, D, E）がまったく同じ。`ORDER BY name` だけの実装（hop を並びに使わない）でも S1-2-06 は成功する。中心が自分以外の S1-4-01・S1-4-02 には並びの確認が無い
- 修正の方向性: D 中心の応答で並びを確かめるテストを足す。例 `D` 中心 depth=2 → nodes の name の並びが `[D, B, C, E, A, F]`（hop → name）。name だけで並べると `[A, B, C, D, E, F]` になり失敗する。受入条件 S1-2-06 の文面（A 中心の例）は満たしたまま、意図（hop が先）を確かめられる

### [要修正] packages/api/src/routes/network.test.ts:174-178、peer-detail.test.ts:133-137 — 期限切れ・改ざんされた Cookie、削除されたピアの Cookie を、/me 以外のログインが必要なルートで確かめていない
- 失敗シナリオ: S1-1-10〜S1-1-12 は `GET /me` だけで確かめている。network と詳細は「Cookie なし」の 401 しか見ていない。たとえば developer が `/me` には ADR 0007 の確認の部品を付け、`/peers/:id` 系には「Cookie があり署名が合えば通す」別の確認（期限を見ない、DB でピアの存在を見ない）を付けても、すべてのテストが成功する。その状態では、期限切れの Cookie で network・詳細が 200 になり、削除されたピアを「自分」として計算が走る
- 修正の方向性: ログインが必要な3つのルート（`GET /me`、`GET /peers/{A}`、`GET /peers/{A}/network`）を表にし、(a) 期限ちょうどの Cookie（S1-1-11 の時計）、(b) 署名の1文字を変えた Cookie、(c) ログイン後に A を削除した Cookie のそれぞれで 401 `UNAUTHENTICATED`（本文ちょうど）と Cookie を消す `Set-Cookie` を確かめる。(c) の後で network の要求をすると、中心の id の存在確認より先にログインの確認で 401 になることも同時に確かめられる（ADR 0007 の判定の順序）

### [要修正] packages/web/src/App.errors.test.tsx:207-225 — T1-5-04 (5) のテスト名に「詳細」とあるのに、詳細の失敗を起こしていない。ログインの失敗も無い
- 失敗シナリオ: テスト名は「network・詳細・ログアウトが失敗した後、60 秒進めても要求の回数が増えない」だが、中で人を選んでいないため `GET /peers/{id}` は一度も呼ばれない。詳細の取得が失敗した時だけ 5 秒ごとに自動で呼び直す実装でも成功する。受入条件は「どの失敗の後も」で、`POST /session` の失敗（S1-1-25）の後の自動の呼び直しも確かめていない
- 修正の方向性: 同じテストの中で `api.on(PATH.detail('sato'), () => ERR.dbUnavailable())` にして `selectFromList('sato')` を行い、詳細のエラー表示を待ってから時計を進める。別のテストで、ログイン画面の `POST /session` を 503 にして失敗させた後、60 秒進めても `POST /session` と `GET /peers` の回数が増えないことを確かめる。テスト名は中身と一致させる

### [提案] packages/web/src/App.login.test.tsx:104-118 — 二重送信のテストが、クリックの直後に同期で回数を数えている
- 失敗シナリオ: 2回目のクリックで `fetch` が `await` の後に呼ばれる作り（例: 送信の前に何かを `await` する API の呼び出し部品）だと、`expect(...).toHaveLength(1)` の時点ではまだ2回目が記録されておらず、二重送信していても成功する
- 修正の方向性: 2回目・3回目のクリックの後に `await act(async () => { await new Promise((r) => setTimeout(r, 0)); })` などで待ってから数える。`pending.resolve` の後にも、`POST /session` が1回のままであることを確かめる

### [提案] packages/web/src/App.test.tsx — Sprint 0 の画面のテストだけ `matchMedia` を差し替えていない
- 失敗シナリオ: graph.md §8 は「画面の部品が `window.matchMedia('(min-width: 1024px)')` から決める」とする。developer が PC・スマホの判定を App の最上位（ログイン前から動く部品）に置くと、jsdom に `matchMedia` が無いため、Sprint 0 の 14 件が「matchMedia is not a function」で一斉に落ちる。劣化の検知用のテストが、劣化ではない理由で赤くなる
- 修正の方向性: web の Vitest に `setupFiles` を置き、`matchMedia` の既定の差し替え（PC 幅）をすべてのテストに入れる。または developer への申し送り（報告 §5-7）に「`matchMedia` はログイン後の部品でだけ読む」を書き足す

### [提案] packages/web/src/graph/style.test.ts:155-156 — `border-width: 0` の許し方が広すぎる
- 失敗シナリオ: 今はどのセレクタでも `border-width` が 0 なら照合を飛ばす。`node[hop = 3]`（仕様は `--graph-depth3-border` の 2）や `node[?isSelf]`（仕様は 3）を誤って 0 にしても T1-5-01 のテストは成功する。自分の濃い枠・3次の枠が消えても自動では気づけない
- 修正の方向性: 0 を許すのは graph-style.md §7 の表で 0 と書かれた `node` と `node[?isCenter]` の2つだけにする。あわせて `node[hop = 3]` と `node[?isSelf]` の `border-width` がそれぞれ `GRAPH_TOKENS` の該当の値であることを確かめると、自分の見分けの手がかり（graph-style.md §2 の説明）を守れる

### [提案] packages/api/src/log.test.ts — `errorCode` の AggregateError の扱いを固定していない（共通化で動きが変わりうる）
- 失敗シナリオ: 今の `errorCode`（log.ts）は `cause` だけをたどり、AggregateError の `errors` は見ない。一方 `isConnectionError`（db/migrate.ts:75-79）は `errors` も見る。T1-3-02 は共通の関数に AggregateError の `errors` をたどることを求めるので、共通化すると `errorCode` は「`errors` の中の code」を返すようになる（動きが変わる）。T1-3-01 は「動作は変えない」だが、log.test.ts にはこの場合のテストが無く、変わっても変わらなくても成功する。どちらが正しいかが決まっていない
- 修正の方向性: architect に「`errorCode` が AggregateError の中の code を返すようになってよいか」を確かめ、決めた方の期待値で `errorCode(new Error('top', { cause: new AggregateError([withCode('ECONNREFUSED')]) }))` のテストを足す。返すようにするなら T1-3-01 の「変えない」の例外として受入条件に書き足す

### [提案] packages/api/src/test/app-helpers.ts:236-252 — `guardedDb` は `connect()` で借りた接続の中の問い合わせを数えない
- 失敗シナリオ: developer がログインの確認と業務の問い合わせを1つのトランザクション（`db.transaction`）で行うと、`pool.connect()` の1回だけが数えられ、その後の問い合わせは借りた接続から本物の DB に届く。`allow = 1` の S1-2-12・S1-3-09 は 200 になって失敗し、`allow = 0` の S1-1-14 では「1回目で失敗」になるので通る。正しい作りでもテストが赤くなり、原因が分かりにくい
- 修正の方向性: `connect()` が返す接続の `query` も同じ回数に数え、`allow` を超えたら失敗させる。または報告 §4 の前提に「トランザクションを使わない（使う場合は tester に相談）」を書き足す

### [提案] packages/api/src/test/graph-g.ts:269 — 名前が大文字1文字だけで、「文字コード順」と「言語の並び順」を見分けられない
- 失敗シナリオ: 受入条件は name の「文字コード順」。A〜F・X の大文字だけでは、JavaScript の `localeCompare` や `Intl.Collator` で並べる実装、または照合順序が言語の並びになっている DB（今の db コンテナはバイト順に並ぶが、Debian 系の postgres の画像に替えると `en_US.utf8` が言語の並びになる）でも同じ結果になる。シードの「山田 太郎」のような空白を含む名前では並びが変わりうる
- 修正の方向性: S1-1-01 の2つめのテストと同じ形で、同じ subnet に `a` と `B`（文字コード順は B < a、言語の並びは a < B）の2人を足して `GET /peers` の並びを確かめるテストを1件足す

### [提案] packages/api/src/routes/session.test.ts:215-237 — ADR 0007 の「空の部分がある」Cookie を確かめていない
- 失敗シナリオ: (3) は区切りが2つ未満の場合だけ。`<id>..<署名>`（有効期限が空）や `.<exp>.<署名>`（id が空）のように、区切りの数は合っていて部分が空の値は試していない。空の有効期限を `Number('')` = 0 として扱う実装は「期限切れ」で 401 になるが、空の id を形の確認の前に DB に渡す実装は 500 になりうる
- 修正の方向性: `badCookies()` に「id が空」「有効期限が空」「署名が空」の3つを足す（S1-1-10 (9) の DB を使わない確認にも自動で入る）

### [提案] packages/web/src/graph/layout.test.ts:25-29・scale.test.ts:115-117 — 自分自身と比べるだけのアサーション
- 失敗シナリオ: `expect(ringLevel(hop)).toBe(ringLevel(hop))` は、引数が hop だけの関数ではどんな実装でも成功する。graphScale の同じ値どうしの比較も同様
- 修正の方向性: graph-style.md §4.1 の定義どおり `ringLevel(h)` が `3 - h` であることを確かめる。「同じ hop は同じ値」は `ringPositions` の距離のテストですでに確かめているので、自分自身との比較は消してよい

### [提案] packages/web/src/App.graph.test.tsx:336-350 — スマホの文言「（詳細は下に出ています）」と、一覧の開閉の保持を確かめていない
- 失敗シナリオ: すべての画面のテストが `stubMatchMedia(true)`（PC 幅）で、graph.md §8 が求める `selectionLine(state, selected, layout)` の `'mobile'` の文言は一度も確かめていない。PC の文言を常に出す実装でも成功する。graph.md §8 の「一覧を開いて『この人のつながりを見る』を押した後も `open` のまま」もテストが無い
- 修正の方向性: 受入条件の範囲外なので必須ではないが、developer が純関数を作った時点で `selectionLine` の pc・mobile の2通りを足すとよい。一覧の `open` の保持は App.graph.test.tsx に1件足せる

### [提案] packages/api/src/errors.test.ts:244-258 — 業務上のエラーのログの確認だけ、標準エラーへの直接の書き込みを集めていない
- 失敗シナリオ: app-errors.test.ts の `collectLogs` は `process.stderr.write` も集めるが、errors.test.ts は console だけを見る。`process.stderr.write` で直接書く実装では、AppError の 404 でログが出ても成功する
- 修正の方向性: `collectLogs` を test/app-helpers.ts に移して両方のファイルで使う

### [提案] docs/sprints/sprint-1-checklist.md:139-140 — C1-203 の検索が単引用符の `'/api/v1'` だけ
- 失敗シナリオ: 二重引用符の `"/api/v1"`、テンプレート文字列の `` `/api/v1/peers/${id}` `` で直接書いた場合は手順1で見つからない。手順2のエラーコードの検索も逆引用符を含まない
- 修正の方向性: 手順1を `git grep -nE --untracked "[\"'\`]/api/v1" -- …` に、手順2の文字の組を `['\"\`]` にする

## 報告の3点への意見

### 1. 仮に決めた名前の一覧（報告 §4）
- 妥当。graph-style.md §2・§4・§9 に例として書かれた名前・形（`toGraphElements(network, selfId, scale)`、辺の id `${source}__${target}`、`ringPositions` の戻り値の Map、`applySelection`、`createCy`、`GRAPH_TOKENS`・`GRAPH_TOKEN_SOURCE`）と一致しており、仕様に無い名前（`AppError`・`errorChain`・`similarity`・`ERROR_CODES`・`API_BASE_PATH`・`buildGraphStyle`・`size.ts`）も ADR 0005・0007 の「名前は developer が決めてよい」の範囲で無理が無い
- `createApp` の依存の `now` をミリ秒にしたのは `Date.now` と同じで分かりやすい。Cookie の中身の有効期限は ADR 0007 のとおり秒なので、テスト（session.test.ts:205-210）が「発行時刻（秒）＋ 604800」を確かめているのも整合している
- 注意点が2つある
  - DB の失敗の作り方（`guardedDb`）の前提「ログインの確認は問い合わせ1回で、業務より先」は、上の提案のとおりトランザクションを使うと崩れる。developer に前提を明示して伝える
  - `ERROR_CODES` と別に、api の `app.ts:9` に今 `API_BASE_PATH = '/api/v1'` がある。shared に同じ名前を作るので、api 側は shared から読む形に置き換える（C1-203 で見つかる）ことを申し送りに足すとよい

### 2. 追加が必要な依存2つ（`cytoscape`・`@testing-library/user-event`）
- どちらも妥当で、ほかに足すべき依存は見当たらない
  - `cytoscape`: graph-style.md 冒頭の 3.30 以上。本体に型が同梱されていない版なら型定義の追加も要る（報告のとおり）。`test/cy-registry.ts` は変数経由の動的 import で、未導入でもファイルの読み込みで落ちない工夫になっている
  - `@testing-library/user-event`: web の devDependencies に。v14 は `@testing-library/dom` を相手側の依存として求めるが、すでに `^10.4.2` が入っているので足りる
- 入れ方の注意: ADR 0002 で node_modules は名前付きボリュームなので、コンテナの中（`docker compose exec -T web npm install …`）で入れ、ロックファイルの変更をコミットに含める。ホストで入れるとコンテナから見えない

### 3. 仕様の要確認（`border-width: 0` の照合）
- 不整合の指摘は正しい。graph-style.md §7 の表は `node` と `node[?isCenter]` に `border-width: 0` を書き、§8 の「`GRAPH_TOKENS` の値のどれか」の対象に `border-width` を入れているが、0 のトークンは無い
- 決め方は「§8 の例外に『`node` と `node[?isCenter]` の `border-width` の 0（枠なし）』を足す」を勧める。トークンに 0 を足す案は、tokens.css に意味の薄い変数（例 `--graph-border-none: 0`）を増やし、画面側の CSS でも使われないため、写しと照合の手間だけが増える。§8 にはすでに `outline-offset`（0）を対象外にした前例がある
- テストは例外を2つのセレクタに限って許す形にする（上の提案「`border-width: 0` の許し方が広すぎる」）

## 確認した観点
1. 受入条件のカバー漏れ: 自動 86 件の対応表をテスト名の受入条件ID と突合した。全件に対応するテストがある。中身の確かめが足りないものは要修正1〜4
2. 異常系・境界値
   - depth: 0・4・01・1.5・abc・空・2回指定、ログインの確認との順序（S1-2-08・S1-2-10・S1-2-11）は十分
   - 不正な uuid: `abc`、大文字の id（ただし固定の id にする時は a〜f を含めること。要修正1）
   - つながり0人: API の X（S1-2-09・S1-3-04）、画面の空の図（S1-2-27）、自分が入らない図（S1-4-12）
   - 期限切れ・改ざんされた Cookie: /me では (1)〜(9)・期限の境目・大文字の id まで丁寧。ほかのルートで欠ける（要修正3）、空の部分（提案）
   - 401・404・503: API・画面とも網羅。自動で呼び直さないの一部が欠ける（要修正4）
   - 空の状態: 詳細の空の値・空白だけの値、共通の知人なし、何も選んでいない、を確認
3. 実装の写し・弱いアサーション: 期待値は仕様の数値（G の表、graph-style.md §9 の表）から書いており、写しではない。弱いものは要修正1・2・4、提案（二重送信・自分自身との比較・border-width）
4. テストどうしの独立性
   - DB: api の Vitest は `fileParallelism: false`、各ファイルが `beforeEach` で入れ直し・`afterAll` で片付け。問題なし
   - モック: `vi.unstubAllGlobals`・`restoreAllMocks`・`resetCreated` を各テストの後に実行。`vi.mock` の差し替えは各ファイルで閉じている
   - 時間: 注入した時計（API）、`useFakeTimers` の後に `useRealTimers`（画面）。`setTimeout(r, 30/50)` の実時間の待ちが数か所あるが、「増えないこと」の確認なので遅い環境でも誤って失敗はしない
   - 乱数: G の id が乱数（要修正1）
   - Docker 内の環境差: ずれ検知のテストの `NODE_PATH` の区切り `:` は Linux のコンテナ前提（ホストの Windows では動かないが、テストはコンテナで動かす決まりなので可）。DB の照合順序（提案）。`matchMedia`（提案）
5. 社内フック対策: 新しいファイルを対象に、認証情報らしい語・長い乱数風の文字列・`.env` の文字列・誤検知されやすい綴りを検索した。署名鍵は `'x'`・`'y'` で、キー名とは別の行で渡している。`.env` の文字列は手順書の「人が実施」の項目（C1-33）と共通のルールの説明だけで、AI が実行するコマンドには無い。接続 URL らしい値 `postgres://scb@db:5432/scb` はパスワードを含まず、Sprint 0 の既存のテストと同じ形。問題なし
6. 確認手順書: 手動 15 件・人 1 件が受入条件と1対1で対応し、終了コードの確かめ方・後片付け・スクリーンショットの名前が決まっている。C1-203 の検索の漏れ（提案）

## 総評
**要修正**（テスト側の修正。仮の名前と依存は変わらないため、developer の実装の着手は並行して可）。要修正4件を tester が直した後、開発のテストで確かめれば足りる。提案のうち「`border-width: 0` の許し方」と「`errorCode` の AggregateError」は ui-designer・architect の決定とあわせて直すとよい。
