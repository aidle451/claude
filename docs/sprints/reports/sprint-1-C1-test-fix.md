# Sprint 1 サイクル1 テスト設計レビューの反映（モードA）

- 担当: tester
- 日付: 2026-10-26
- 対象の指摘: `docs/sprints/reports/sprint-1-C1-test-review.md`（重大0／要修正4／提案11）
- 結果: 要修正4件・提案11件をすべて反映（反映しないものは無し）。仮の名前（インターフェース）は変えていない
- コミットはしていない

## 1. 指摘への回答

| # | 重大度 | 指摘 | 回答 | 直したファイル |
|---|---|---|---|---|
| 1 | 要修正 | G の id が乱数で、並び順のテストが name 順と id 順を見分けられない | 反映。`insertPeer` に省略可能な `id` を足し、G の7人に固定の id（`G_IDS`）を入れた。id の文字列順は name と逆（X < F < E < D < C < B < A）で、どの id にも a〜f を含む（大文字の id のテストが素通りにならない）。S1-1-01 の同名2人のテストは乱数のまま。S1-2-05 に「A-B の線の source は id の小さい B（name の小さい A ではない）」の確認を足した | `packages/api/src/test/graph-g.ts`、`packages/api/src/routes/network.test.ts` |
| 2 | 要修正 | S1-2-06 の hop の順が、name だけで並べる実装でも成功する | 反映。D 中心 depth=2 の nodes が `[D, B, C, E, A, F]`、hop が `[0, 1, 1, 1, 2, 2]` のテストを足した（name だけなら A..F、id 順なら F, E, D... になり失敗する） | `packages/api/src/routes/network.test.ts` |
| 3 | 要修正 | 期限切れ・改ざん・削除されたピアの Cookie を /me 以外で確かめていない | 反映。新しいファイルで、`GET /me`・`GET /peers/{A}`・`GET /peers/{A}/network` の3つについて、(前提) 正しい Cookie は200、(a) 期限ちょうど、(b) 署名の1文字を変更、(c) ログイン後に A を削除、のそれぞれが 401 `UNAUTHENTICATED`（本文ちょうど）で、Cookie を消す `Set-Cookie` を返すことを確かめる（3×4＝12件）。(c) は対象の A も消えているので、404 ではなく 401 になること（ログインの確認が先）も同時に確かめる | `packages/api/src/routes/auth-required.test.ts`（新規） |
| 4 | 要修正 | T1-5-04 (5) のテスト名に「詳細」とあるのに、詳細の失敗を起こしていない。ログインの失敗も無い | 反映。元のテストの名前を「network・ログアウト」に直した。詳細の失敗では network が成功していないと一覧から人を選べないため、別のテストに分けた: (i) 詳細 503 の表示を待ってから 60 秒進め、詳細・network・全体の要求の回数が増えない、(ii) ログイン画面で `POST /session` を 503 にして失敗させた後 60 秒進め、`POST /session`・`GET /peers`・全体の回数が増えない | `packages/web/src/App.errors.test.tsx` |
| 5 | 提案 | 二重送信のテストが、クリックの直後に同期で回数を数えている | 反映。2回目・3回目のクリックの後に `act` の中で `setTimeout(0)` を待ってから数える。応答の後にも `POST /session` が1回のままであることを確かめる | `packages/web/src/App.login.test.tsx` |
| 6 | 提案 | Sprint 0 の画面のテストだけ `matchMedia` を差し替えていない | 反映（設定ファイルは編集の対象外のため `setupFiles` ではなく、ファイルの `beforeEach` で PC 幅に差し替えた）。他の画面のテストはすでに各ファイルで差し替えている | `packages/web/src/App.test.tsx` |
| 7 | 提案 | `border-width: 0` の許し方が広すぎる | 反映（オーケストレーターの指示どおり）。0 を許すのは `node` と `node[?isCenter]` の2つだけにした。あわせて `node[hop = 3]` が `depth3Border`（2）、`node[?isSelf]` が `selfBorder`（3）であることのテストを足した | `packages/web/src/graph/style.test.ts` |
| 8 | 提案 | `errorCode` の AggregateError の扱いを固定していない | 反映。受入条件 T1-3-01「動作は変えない」の文面どおり、「`errorCode` は AggregateError の `errors` の中の code を読まない（`cause` だけをたどる）」の期待値でテストを足した。**このテストは今の実装で失敗する**（下の §3） | `packages/api/src/log.test.ts` |
| 9 | 提案 | `guardedDb` は `connect()` で借りた接続の中の問い合わせを数えない | 反映。`connect()` で借りた接続の `query` も同じ回数に数える。BEGIN・COMMIT・ROLLBACK などトランザクションの制御文は数えずに通す（ログインの確認と業務を1つのトランザクションで行っても「1回目の後で失敗」の意味が変わらない）。使える回数が残っていない時の `connect()` は接続自体を ECONNREFUSED で失敗させ、1回と数える | `packages/api/src/test/app-helpers.ts` |
| 10 | 提案 | 名前が大文字1文字だけで、文字コード順と言語の並び順を見分けられない | 反映。同じ subnet（s3）に `a` と `B` を足し、`GET /peers` で `B → a` の順であることを確かめるテストを足した | `packages/api/src/routes/session.test.ts` |
| 11 | 提案 | 「空の部分がある」Cookie を確かめていない | 反映。`badCookies()` に「id が空」「有効期限が空」「署名が空」と、正しく署名した「id が空」「有効期限が空」の5つを足した（S1-1-10 (9) の DB を使わない確認にも自動で入る） | `packages/api/src/routes/session.test.ts` |
| 12 | 提案 | 自分自身と比べるだけのアサーション | 反映。`ringLevel` は `[0,1,2,3] → [3,2,1,0]`（graph-style.md §4.1 の `3 - hop`）を確かめる形に替えた。`graphScale` の同じ値どうしの比較は消した（表の各行で値を確かめている） | `packages/web/src/graph/layout.test.ts`、`packages/web/src/graph/scale.test.ts` |
| 13 | 提案 | スマホの文言と一覧の開閉の保持を確かめていない | 反映（受入条件の範囲外の補足として、テスト名にそう書いた）。(i) スマホ幅（`stubMatchMedia(false)`）で「今の図には入っていません（詳細は下に出ています）」が出て「右に」が出ない、(ii) 一覧を開いたまま「この人のつながりを見る」を押すと、network の応答待ちの間も成功の後も `open` のまま | `packages/web/src/App.graph.test.tsx` |
| 14 | 提案 | 業務上のエラーのログの確認だけ、標準エラーへの直接の書き込みを集めていない | 反映。`collectLogs` を共通部品に移し、両方のファイルで使う | `packages/api/src/test/app-helpers.ts`、`packages/api/src/app-errors.test.ts`、`packages/api/src/errors.test.ts` |
| 15 | 提案 | C1-203 の検索が単引用符の `'/api/v1'` だけ | 反映。手順1を単引用符・二重引用符・逆引用符で始まる `/api/v1` に、手順2の文字の組に逆引用符を足した。手で実行して、コマンドが動くこと（今の作業ツリーで api の `app.ts`・web の `client.ts` が見つかる）を確かめた | `docs/sprints/sprint-1-checklist.md` |

## 2. 実行コマンドと結果

developer の実装が並行して進んでいるため、成功・失敗は実装の進み具合で変わる。今回は「直したテストが構文・型・Lint の上で正しく、意図どおりに判定するか」を中心に確かめた。

| コマンド | 結果 |
|---|---|
| `docker compose exec -T api npx tsc --noEmit -p .` | エラー 0 |
| `docker compose exec -T api npx eslint <変更した api のテスト・補助 8 ファイル>` | エラー 0（途中で正規表現の `\b` が制御文字になっていたのを直した） |
| `docker compose exec -T web npx eslint <変更した web のテスト 7 ファイル>` | エラー 0 |
| `docker compose exec -T web npx tsc --noEmit -p .` | 変更した行にはエラー無し（ほかは未実装のモジュールの読み込みエラーと、それに由来する暗黙の any だけ） |
| `docker compose exec -T api npx vitest run` | ファイル 19（成功 18・失敗 1）、テスト 259（成功 258・失敗 1） |
| `docker compose exec -T web npx vitest run <変更した 7 ファイル>` | テスト 83（成功 15・失敗 68）。`graph/style`・`layout`・`scale` は実装のファイルが無く読み込めない。App の3ファイルは未実装の画面のため失敗。Sprint 0 の `App.test.tsx` は 14 件成功（`matchMedia` の差し替えを足しても変わらない） |

- api はこの時点で developer の実装がほぼそろっており、今回足した・直したテスト（固定の id の G、D 中心の並び、3ルート×4の Cookie の確認、空の部分の Cookie、`a`/`B` の並び、トランザクションを数える `guardedDb`、`collectLogs` の共通化）は、log.test.ts の1件を除いてすべて成功した。固定の id が DB に入ること・新しい `guardedDb` が実装と組み合わせて S1-1-14・S1-2-12・S1-3-09 を正しく判定することも、これで確かめられた
- 「実装前に失敗すること」は、auth-required.test.ts の 12 件が実装の途中の時点（ログインの部品が未完成）ですべて失敗したことを確かめた。その後、実装が進んで成功に変わった

## 3. 失敗したテストと要因の推定（要判断）

- `log.test.ts` の「T1-3: AggregateError の errors の中の code は読まない（…）（T1-3-01）」
  - 実際: `errorCode(new Error('top', { cause: new AggregateError([code ECONNREFUSED の Error]) }))` が `'ECONNREFUSED'` を返す（期待は `undefined`）
  - 要因: developer が `packages/api/src/log.ts` の `errorCode` を共通のたどる関数（T1-3-02。AggregateError の `errors` もたどる）に置き換えたため、Sprint 0 の動き（`cause` だけをたどる）から変わった。レビューの提案が予想したとおりの変化
  - 判断が必要: 受入条件 T1-3-01 は「動作は変えない」なので、今のテストは受入条件どおり。architect が次のどちらかを決める
    - (a) 動きを変えない: developer が `errorCode` だけ `cause` のみをたどる形に戻す（またはたどる関数に「errors を見ない」指定を渡す）。テストはこのまま
    - (b) 動きを変えてよい（ログの code が増えるだけで、利用者への応答は変わらない）: 受入条件 T1-3-01 に例外として書き足し、tester がこのテストの期待値を `'ECONNREFUSED'` に変える
  - テストを通すために弱めることはしていない

## 4. 受入条件 ↔ テストの対応（今回の変更分）

| 受入条件 | テスト（ファイル） |
|---|---|
| S1-1-01 | 固定の id の G で並びを確認（session.test.ts）、`a`/`B` の文字コード順（session.test.ts） |
| S1-1-10 | 空の部分がある Cookie 5種（session.test.ts）、署名の1文字の変更を3ルートで（auth-required.test.ts） |
| S1-1-11 | 期限ちょうどを3ルートで（auth-required.test.ts） |
| S1-1-12 | 削除されたピアの Cookie を3ルートで（auth-required.test.ts） |
| S1-1-21 | 二重送信（非同期の後でも1回）（App.login.test.tsx） |
| S1-2-05 | A-B の source が id の小さい B（network.test.ts） |
| S1-2-06 | D 中心の hop → name の順（network.test.ts） |
| S1-2-12・S1-3-09・S1-1-14 | トランザクションも数える `guardedDb`（app-helpers.ts） |
| S1-2-22 | `ringLevel` が `3 - hop`（layout.test.ts） |
| S1-4-14 の補足 | スマホの「（詳細は下に出ています）」（App.graph.test.tsx） |
| 受入条件外の補足（graph.md §2.6・§8） | 一覧の開閉の保持（App.graph.test.tsx） |
| T1-1-06 | 標準エラーへの直接の書き込みも集める（errors.test.ts） |
| T1-3-01 | AggregateError の扱いの固定（log.test.ts。§3 のとおり今は失敗） |
| T1-5-01 | `border-width: 0` は2つのセレクタだけ、3次・自分の枠の太さ（style.test.ts） |
| T1-5-04 (5) | 詳細の失敗、ログインの失敗の後の自動の呼び直し無し（App.errors.test.tsx） |
| T1-2-03（手動 C1-203） | 検索の引用符を3種に（sprint-1-checklist.md） |

- 未カバー: なし（前回の対応表の 86 件はそのまま。今回は中身の確かめを強めた）

## 5. developer への申し送り（追加分）

1. `guardedDb` は `pool.query` と、`pool.connect()` で借りた接続の `query` を同じ回数に数える（BEGIN 等の制御文は数えない）。ログインの確認は「業務より先の、制御文を除いた1回の問い合わせ」である前提は変わらない
2. G の id は固定（`G_IDS`）。id の文字列順は name と逆なので、`ORDER BY id` と `ORDER BY name` の取り違えは必ず失敗する
3. api の `app.ts` に今 `API_BASE_PATH = '/api/v1'` の直書きがあり、C1-203 の手順1で見つかる。shared の定数から読む形に置き換えること（レビュー §1 の注意点）
4. `errorCode` の AggregateError の扱いは §3 の architect の判断を待つ
