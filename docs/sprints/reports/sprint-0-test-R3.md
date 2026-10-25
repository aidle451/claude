# Sprint 0 テスト設計レビュー R3（最終）

- 対象: テスト11ファイル、確認手順書 C:\Users\kutsuna\Desktop\claude-work\scbplatform_v2\docs\sprints\sprint-0-checklist.md
- 方法: コードを読んで確認しました（実行環境がないため未実行）。C-23 の grep だけは手元で実行し、出力が空であることを確かめました
- 指摘: 重大 0 件、要修正 1 件、提案 5 件

## 指摘（重大度順）

### [要修正] packages/api/src/test/db.test.ts:22-39 — 開発 DB を守る判定が、DB 名以外の場所にある「_test」ですり抜けても検知できない
- 内容: 拒否するケースの中に、DB 名でない部分に `_test` を含む URL が1つもありません。ADR 0004 と data-model §3 では、判定に使うのは「解析した DB 名（パスの先頭の / を除いた部分）」です。
- 失敗シナリオ:
  - 実装が URL の文字列全体を `/_test(\?|$)/` や `includes('_test')` で調べた場合でも、今ある拒否8件・許可2件はすべて通ります。
  - その実装に `TEST_DATABASE_URL=postgres://scb@db:5432/scb?application_name=x_test` が渡されると、開発 DB の `scb` を受け付けます。その結果、reset と seed の TRUNCATE が開発データを消します。
  - `postgres://scb@db:5432/scb_test_old` も、`includes` で調べる実装では受け付けてしまいます（DB 名が `_test` で終わらないのに通る）。
- 修正の方向性: 拒否する it.each に次の2件を足す。
  - `postgres://scb@db:5432/scb?application_name=x_test`（問い合わせ文字列の中に _test がある）
  - `postgres://scb@db:5432/scb_test_old`（DB 名の途中に _test がある）

  あわせて、可能なら `postgres://scb@db:5432/`（DB 名が空）も足す。

### [提案] packages/api/src/env.test.ts:55-62 — PORT の範囲（ADR 0006「1〜65535 の整数」）の境界と、正しい値を使うことを試していない
- 失敗シナリオ:
  - 非数だけを弾く `z.coerce.number()` の実装は、`'0'`・`'65536'`・`'3000.5'` を受け付けます。それでもテストは通ります。
  - PORT を無視して常に 3000 を返す実装も、全テストが通ります。
- 修正の方向性:
  - `'0'`・`'65536'`・`'3000.5'`・`'-1'` を it.each で足し、どれも PORT を含み値を含まない日本語のエラーになることを確かめる。
  - `'1'`・`'65535'`・`'8080'` で、その数値が返ることを確かめる。

### [提案] packages/web/src/App.test.tsx:83-88, 137-144 — 主文言の「空」の境界（空白だけ）と、「その他のエラー」で message が空の場合を試していない
- 内容: UI 仕様 §2 は、空を「前後の空白を除いて0文字」と決めています。また、その他のエラーで message が空なら「APIに接続できません」を出すと決めています。
- 失敗シナリオ:
  - `message || 既定` の実装に `{code:'DB_UNAVAILABLE', message:'  '}` が届くと、主文言が空白だけになります（「主文言を空にしない」に反する）。それでもテストは通ります。
  - `{code:'INTERNAL_ERROR', message:''}` が届いたときに主文言が空になる実装も、テストは通ります。
- 修正の方向性: 503 で message が `'  '` のケースと、500 で INTERNAL_ERROR・message が `''` のケースを足す。前者は既定の文言で db-error、後者は「APIに接続できません」で api-error になることを確かめる。

### [提案] packages/api/src/app.test.ts:45-61 — ログの確認が、出し方しだいで素通りする（壊れても通る）
- 内容: 集めたログは、Error 以外の値を `String(a)` で文字列にしています。そのためオブジェクトに包まれた例外は `[object Object]` になります。また `console.debug` と `process.stderr.write` は見ていません。
- 失敗シナリオ: 実装が `console.error('予期しないエラー', { err })` と書くと、実際の出力には `postgres://` を含む例外のメッセージが出ます。それでもこのテストは通ります（ADR 0005 の「code だけをログに出す」に反する）。
- 修正の方向性:
  - 集めるときに `util.inspect(a, { depth: 5 })` を使う。
  - `console.debug` も同じように集める。
  - 「何かしらログに出ている」ことも確かめる（`logged.length > 0`）。
  - health.test.ts の S0-1-11 も同じように、`checkDb` が `postgres://` を含む例外を投げたときにログへ出ないことを確かめるとよい。手動の S0-1-35 の補助になります。

### [提案] packages/api/src/db/migrate.test.ts:95-128 — isConnectionError の異常系の境界
- 失敗シナリオ1: 循環の確認が、自分自身を cause に持つ場合だけです。`if (cause === err)` だけで止める実装でも通ります。その実装は、A.cause=B・B.cause=A の循環で再帰が止まらず、RangeError を投げます。
- 失敗シナリオ2: メッセージを `/timeout/i` で緩く調べる実装でも通ります。その実装は SQLSTATE 57014（`canceling statement due to statement timeout`）を true と判定し、ADR 0004 の「それ以外は false（起動中止）」に反します。マイグレーションが無限に再試行されます。
- 修正の方向性: 次の3つのケースを false の側に足す。
  - 2つの Error が互いを cause に持つ循環
  - errors に自分自身を含む AggregateError
  - `code:'57014'`・メッセージに timeout を含む Error

### [提案] docs/sprints/sprint-0-checklist.md 全体（C-12, C-13, C-21, C-24, C-26 など `docker compose exec` を使う手順）— TTY の無い実行環境での失敗
- 内容: tester（AI）は、標準入力が端末でないシェルからコマンドを実行します。Compose の版によっては、`docker compose exec` が既定で TTY を割り当てようとして「the input device is not a TTY」で失敗します。TTY が割り当てられた場合は、psql の出力の行末に CR が付きます。
- 失敗シナリオ: Compose の版によっては、C-21 などで実装が正しくても終了コードが0以外になり、不具合と誤判定します。この挙動は版によるため、C-11 で記録した版で確かめる必要があります。
- 修正の方向性: 共通のルールに「`docker compose exec` には `-T` を付ける（例 `docker compose exec -T api npm test`）」を足す。または C-11 の時点で、`-T` なしで動くかを1回確かめる手順を足す。

## 前ラウンド指摘の反映確認
| R2 の指摘 | 判定 | 確認した内容 |
|---|---|---|
| 要修正1（pg-pool の文言を探す場所） | 済 | migrate.test.ts:14-23 のコメントに出どころを明記。:143-151 で pg-pool と pg を連結して探し、失敗時の案内は「timeout expired に置き換えない」になっている。pg-pool はエクスポート条件 require で index.js に解決され、文言のあるファイルを読める |
| 要修正2（テスト名の形） | 済 | 11ファイル・103か所すべてが `S0-[1-4]:` で始まる。C-23 の手順1を実行し、出力が空であることを確認した。it.each の名前（migrate:46、db:32・42、client:120）も同じ形。S0-2-02 の主テスト名は受入条件の文面と一致し、C-23・C-37 も直っている |
| 要修正3（S0-1-24 をヘッダー内に限定） | 済 | App.test.tsx:38-42 で `within(banner)` を使い、h1 とデモモードを確かめている |
| 提案1（message の引き継ぎ） | 済 | App.test.tsx:74-81 |
| 提案2（code・message の片方だけの不備） | 済 | client.test.ts:116-127 |
| 反映で生じた別の問題 | なし | — |

## 確認した観点
- 異常系と境界値
  - 空・未設定・undefined・null・空文字は、env、resolveTestDatabaseUrl、isConnectionError、apiGet の本文で網羅されていた
  - 不正な形式（HTML、テキスト、Error 形式でない JSON、200 で JSON でない本文）も網羅されていた
  - DB の制約は、向き・自分宛・状態と responded_at の組み合わせ・既定値まで網羅されていた
  - 不足していたのは上記の要修正1件と提案3件
  - 巨大値は、この Sprint で該当するのは PORT だけ
  - 同時実行の部分ユニークは、DB の制約で決まるため、順に入れる確認で十分と判断した
  - 順序の違いは、シードの比較がすべて並べ替えた上か集合での比較になっていて、問題なし
- 実装の内部への依存
  - モックの呼び出し回数を確かめている箇所（health の checkDb・ping、fetch）は、どれも受入条件か ADR に書かれた振る舞い（キャッシュしない、未完了なら ping しない）に対応していた。内部の関数名への依存はない
  - 状態の確認は、UI 仕様 §3 で必須とされた `data-state` を使っている
  - pg のソースを読む固定テストは、受入条件が求めているもの
- テストどうしの独立性
  - DB を使う3ファイルは、beforeEach（db.test は先頭）で reset している。afterAll では reset と `pool.end()` を行い、`testDb?.` で beforeAll の失敗にも対応している
  - 直列での実行は、`fileParallelism: false` の確認（C-27）に頼っている
  - モックの後始末: spy の restore、`unstubAllGlobals`、`cleanup`、finally による mockRestore があり、戻し忘れはない
  - 時刻・乱数への依存: `now()` と `gen_random_uuid()` は結果を比較に使っていないか、並べ替えてから使っている。buildSeedData の決定性は2回呼んで比べている
  - 共有している `data` を変更するテストはない（`sort()` はすべて複製に対して行っている）
- Docker 内の環境差
  - パス: `import.meta.url` からの相対 URL と createRequire を使っている。pg・pg-pool は巻き上げの有無に関係なく解決できる
  - 改行: openapi の比較は CRLF を正規化している
  - タイムゾーン: 時刻を比べるテストはない
  - ロケール: 並べ替えは既定の UTF-16 の順で、ロケールに依存しない。uuid は小文字の16進なので、PostgreSQL の uuid の比較順と一致する
  - ファイル名の大文字小文字: import 先の名前（`./App`、`./app`、`./seed-data` など）は計画上のファイル名と一致し、Linux でも問題ない
  - 確認手順書: Git Bash では `/tmp` が Windows のパスに変換されるが、docker.exe から読めるため問題ない。TTY の件は上記の提案
- 秘密情報: 追加・変更された値は短い仮の値だけ。接続 URL はパスワードを含まない形

## 総評
要修正です（1件）。
- 開発 DB を守る判定の拒否ケースに URL を2件足せば解消します。テストを足すだけで済む小さな修正なので、反映の確認だけで次へ進めてよいと考えます。
- 提案5件は任意です。PORT の範囲と主文言の空白だけの境界は、足す手間が小さいので、同時に反映することを勧めます。

関連ファイル:
- C:\Users\kutsuna\Desktop\claude-work\scbplatform_v2\packages\api\src\test\db.test.ts
- C:\Users\kutsuna\Desktop\claude-work\scbplatform_v2\packages\api\src\env.test.ts
- C:\Users\kutsuna\Desktop\claude-work\scbplatform_v2\packages\api\src\app.test.ts
- C:\Users\kutsuna\Desktop\claude-work\scbplatform_v2\packages\api\src\db\migrate.test.ts
- C:\Users\kutsuna\Desktop\claude-work\scbplatform_v2\packages\web\src\App.test.tsx
- C:\Users\kutsuna\Desktop\claude-work\scbplatform_v2\docs\sprints\sprint-0-checklist.md
