# Sprint 0 動作確認 R2 修正報告（B-3）

## 結論
- B-3 は解消。再現手順の2ケースとも、`TEST_DATABASE_URL` を含む日本語エラーが表示され、終了コード1・`postgres://` 0件・開発 DB の peers 50 → 50
- 補足の懸念（globalSetup で起きるほかの例外も表示されない）も同じ原因で起きることを確認し、同じ修正で解消した

## 原因
Vitest 5.0.5 の不具合。`fsModuleCache`（モジュールのファイルキャッシュ。CLI の説明では既定 true で、この環境でも有効になっている。`node_modules/.vitest-cache` が作られている）を使うと、
親プロセスの `ServerModuleRunner`（globalSetup を読み込むもの）がキャッシュファイルを `readFile(result.tmp)` で**エンコーディング指定なし**で読むため、モジュールのコードが文字列ではなく Buffer になる。
globalSetup の中で投げた例外の `stack` は初めて読まれた時点で作られ、そのとき Vite の `prepareStackTrace` → `getModuleSourceMapById` → `extractInlineSourceMap(mod.meta.code)` が Buffer に `charCodeAt` を呼んで `TypeError` になる。
Vitest がエラーを表示しようとして `e.stack` を読んだ時点でこの TypeError が起き、元の例外のメッセージは表示されない。

## 根拠（証拠）
1. 再現: `docker compose exec -T -e TEST_DATABASE_URL= api npm test` → 終了コード1、`TypeError: code.charCodeAt is not a function`。報告どおり
2. 一時的な調査用コード（調査後に元に戻した）を globalSetup に入れて確認
   - `err.message` は正しい日本語（「環境変数 TEST_DATABASE_URL が設定されていません…」）
   - `err.stack` を読むと例外 `code.charCodeAt is not a function`
   - スタックの各フレームを1つずつ変換すると、失敗するのは `src/test/global-setup.ts` のフレームだけ（Vitest 本体のフレームは成功）
3. ライブラリのコード
   - `vite/dist/node/module-runner.js` 355・366行: `extractInlineSourceMap(mod.meta.code)` → `code.charCodeAt(...)`
   - `vitest/dist/chunks/index.1TqnEahn.js` 3580行付近（`ServerModuleRunner`）: `if ("tmp" in result) { const code = await readFile(result.tmp); ... }`（エンコーディングなし＝Buffer）。`tmp` はファイルキャッシュ有効時（`getCachedResult`）に付く
4. 対照実験（同じ環境・同じ globalSetup）
   - `npx vitest run --fsModuleCache=false` → `err.stack` を正常に読め、Vitest が日本語エラーとコード位置を表示
   - `npx vitest run --fsModuleCache=true` → `charCodeAt` の TypeError で元のメッセージが消える
   - DB に届かない場合（`TEST_DATABASE_URL=postgres://u@nohost.invalid:5432/x_test`）も、`true` では TypeError だけ、`false` では `Error: getaddrinfo ENOTFOUND nohost.invalid` と globalSetup の該当行が表示された
- 単体テスト（テストファイル内で関数を直接呼ぶもの）ではワーカー側の別の読み込み経路を使うため起きない。報告の「npm test 経由でだけ起きる」とも一致

## 修正内容
- `packages/api/vitest.config.ts`: `test.fsModuleCache: false` を追加し、理由（Vitest 5.0.5 の不具合と、日本語の案内が消えること）を日本語のコメントで書いた
- 例外の握りつぶしやメッセージの手書きでの再出力はしていない。globalSetup で起きるどの例外も、Vitest 標準の表示（メッセージ・コード位置）で出る
- 影響: 実行のたびの変換結果のディスクキャッシュを使わなくなる。api のテストは修正後も約6秒で、体感の差はない
- web は globalSetup を使っておらず該当しないため変更なし
- Vitest が修正された版に上げたら、この設定は外してよい

## 確認結果
| 確認 | 結果 |
|---|---|
| 修正前の peers 件数 | 50 |
| `docker compose exec -T -e TEST_DATABASE_URL= api npm test` | 終了コード1。`Error: 環境変数 TEST_DATABASE_URL が設定されていません。テスト用 DB の接続先を設定してください`（`db.ts` 15行目のコード位置つき）。`postgres://` 0件、`charCodeAt` 0件 |
| `docker compose exec -T api sh -c 'TEST_DATABASE_URL="$DATABASE_URL" npm test'` | 終了コード1。`Error: 環境変数 TEST_DATABASE_URL の DB 名が _test で終わっていません。開発用 DB を壊さないよう停止します`。`postgres://` 0件、`charCodeAt` 0件 |
| 修正後の peers 件数 | 50（変化なし） |
| api lint / typecheck | 終了コード0 / 0 |
| api test | 終了コード0、140件成功 |
| shared test | 終了コード0、3件成功 |
| web lint / typecheck | 終了コード0 / 0 |
| web test | 終了コード0、30件成功 |

## 回帰テストについて
- 自動テストは書きにくい（Vitest 本体の表示経路の問題で、テストの中から再現するには `vitest run` を子プロセスで起動して出力を調べる必要がある）。書くなら次の形が考えられる（tester の判断に任せる）
  - `TEST_DATABASE_URL=''` を渡して `npx vitest run` を子プロセスで起動し、終了コードが0以外、出力に `TEST_DATABASE_URL` を含み、`charCodeAt` と `postgres://` を含まないことを確かめる（ただし globalSetup 自身が npm test 中に入れ子で走るため、ロックやテスト時間への配慮が要る）
- 代わりの確認コマンド（手動・C-40・C-41 と同じ）
  - `docker compose exec -T -e TEST_DATABASE_URL= api npm test 2>&1 | grep -c TEST_DATABASE_URL`（1以上）
  - `docker compose exec -T api sh -c 'TEST_DATABASE_URL="$DATABASE_URL" npm test' 2>&1 | grep -c TEST_DATABASE_URL`（1以上）
  - 上の2つに `grep -c 'postgres://'`（0）、`grep -c charCodeAt`（0）
  - 設定が外れていないかの簡単な確認: `grep -n "fsModuleCache: false" packages/api/vitest.config.ts`

## 仕様・テストへの疑義、残課題
- S0-3-10 の手順（`TEST_DATABASE_URL="$DATABASE_URL"`）は、`DATABASE_URL` と同じかの判定より先に「DB 名が `_test` で終わらない」判定で止まる。出るメッセージは「…DB 名が _test で終わっていません。開発用 DB を壊さないよう停止します」。受入条件（`TEST_DATABASE_URL` を含む日本語エラー）は満たす。「DATABASE_URL と同じです」の文言は単体テストでのみ確認できる（手動で出すには `DATABASE_URL` 側も `_test` にする必要がある）。B-3 の期待結果の書き方と食い違うので、手順書の期待文言を直すかは tester／architect の判断
- globalSetup が失敗したとき、Vitest は日本語エラーの前に「No test files found, exiting with code 1」を出す。Vitest の動作（テストを1件も実行しなかったため）で、修正前から出ていた。日本語エラーはその下に出るので受入条件は満たすが、紛らわしさは残る（提案。直すなら globalSetup より前、設定ファイルの読み込み時に検証する案があるが、設定読み込みはエディタ連携などでも走るため今回は見送り）
- 編集したのは `packages/api/vitest.config.ts`（`packages/api/src/` の外）。依頼の修正案に挙がっていた場所なので変更したが、編集範囲の規約の一覧には明記されていない
