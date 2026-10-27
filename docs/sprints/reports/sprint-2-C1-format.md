# Sprint 2 サイクル1 T2-3 整形の規則（developer）

## 結論（T2-3-01 の記録）
- **入れた**（オーケストレーターの決定、設計 §9 の推奨どおり）。道具は Prettier 3.9.10（ルートの開発用依存、版は固定）
- 理由: Sprint 2 の「タグ」→「インターフェース」の名前の変更で多くのファイルを触る。その前に書き方をそろえておくと、名前の変更の差分に整形の揺れが混ざらず読みやすい
- api・web・shared・ルートのすべてで整形の確かめのコマンドが終了コード0

## 設定（今のコードの書き方に合わせた）
`.prettierrc.json`（ルート）
- `singleQuote: true`（今のコードは単一引用符）
- `printWidth: 120`（100・110・120・130・140 で全体を試し、変わる行が最も少ない 120 を選んだ。110: 1104 行、120: 896 行、130: 929 行、140: 1027 行）
- `endOfLine: "lf"`（ADR 0003 と `.gitattributes` に合わせる）
- セミコロンあり・末尾のカンマ all・字下げ 2・アロー関数の引数の括弧ありは、Prettier の既定値が今の書き方と同じなので書いていない

`.prettierignore`（ルート。`.gitignore` の内容も別に外れる）
| 外したもの | 理由 |
|---|---|
| `packages/shared/src/openapi.d.ts` | 生成物（ADR 0001）。eslint でも外している |
| `db/migrations/` | drizzle-kit の生成物とその記録（ADR 0004） |
| `package-lock.json` | npm の生成物 |
| `packages/web/src/styles/tokens.css` | ui-designer の担当。値と説明の列をそろえて書いており、整形すると列が崩れ `min(60vh, 100vw)` が複数行に割れて読みにくくなる。`graph/tokens.test.ts` がこのファイルの書き方（宣言が2行に分かれていること）を前提に読む |
| `*.yml` / `*.yaml` | `docker-compose.yml` の引用符と `$$` の書き分けを意図して書いている。整形すると引用符が混ざり healthcheck の配列が複数行になる（意味は同じでも Docker 構成の確かめをやり直すことになる）。`spec/openapi.yaml` も含む |
| `docs/`・`spec/`・`.claude/`・`*.md` | 文書・仕様・エージェントの定義。各担当が手で整える |
| `e2e/` | tester の担当の手動の確かめ用スクリプト |

### eslint との衝突
- 今の eslint の設定（`@eslint/js` の recommended、typescript-eslint の recommended、react-hooks）には書き方（引用符・字下げ・カンマなど）の規則が無く、Prettier と衝突しない。そのため `eslint-config-prettier` は入れていない
- 確かめ: 全体を整形した後に api・web・shared の lint がすべて終了コード0。`eslint-disable`・`@ts-expect-error`・`prettier-ignore` の注釈は整形の差分に1つも含まれない（注釈と対象の行が離れていない）

## コマンド
| 場所 | コマンド | 内容 |
|---|---|---|
| ルート | `npm run format` / `npm run format:check` | `prettier --write .` / `prettier --check .`（リポジトリ全体。上の除外を除く） |
| api・web・shared | `npm run format` / `npm run format:check` | 各パッケージのフォルダの中だけ。Prettier は作業フォルダの `.prettierignore` しか自動で読まないため、`--ignore-path ../../.gitignore --ignore-path ../../.prettierignore` でルートのものを渡している（パターンは無視ファイルの場所から解釈されることを確かめた: shared で openapi.d.ts が外れる） |

### CLAUDE.md の「開発コマンド」に足す文案
```
- 整形（書き換え）: `docker compose exec -T api npm run format` / `docker compose exec -T web npm run format` / `docker compose exec -T api npm run format -w @scb/shared`
- 整形の確かめ: `docker compose exec -T api npm run format:check` / `docker compose exec -T web npm run format:check` / `docker compose exec -T api npm run format:check -w @scb/shared`
- 整形の設定はルートの `.prettierrc.json`、対象外は `.prettierignore`（生成物・マイグレーション・tokens.css・YAML・文書）。コミットの前に整形の確かめを通す
```
（ルートの `.prettierrc.json`・`.prettierignore` の記述は任意。README の開発コマンドにも同じ2行を足すとよい）

## 変更したファイル
### 設定の追加
- 追加: `.prettierrc.json`、`.prettierignore`
- `package.json`（開発用依存 `prettier` 3.9.10、`format`・`format:check`）
- `package-lock.json`（npm が更新。17行の追加のみ。中身は開いていない）
- `packages/api/package.json`、`packages/web/package.json`、`packages/shared/package.json`（`format`・`format:check`）

### 整形だけ（41ファイル、追加 385 行・削除 284 行。中身の変更なし）
- api（21）: `src/app-errors.test.ts`、`src/db/migrate.test.ts`、`src/db/migrations-drift.test.ts`、`src/db/schema.test.ts`、`src/db/schema.ts`、`src/db/seed-catalog.ts`、`src/db/seed-data.test.ts`、`src/db/seed-data.ts`、`src/db/seed.test.ts`、`src/db/seed.ts`、`src/env.test.ts`、`src/error-response.ts`、`src/http/read-body.test.ts`、`src/log.test.ts`、`src/routes/health.test.ts`、`src/routes/network.test.ts`、`src/routes/session-body-limit.test.ts`、`src/test/app-helpers.ts`、`src/test/db.test.ts`、`src/test/graph-g.ts`、`src/validation.ts`
- web（19）: `src/App.detail.test.tsx`、`src/App.errors.test.tsx`、`src/App.graph-resize.test.tsx`、`src/App.graph.test.tsx`、`src/App.login-filter.test.tsx`、`src/App.login.test.tsx`、`src/App.test.tsx`、`src/App.tsx`、`src/api/client.test.ts`、`src/graph/label-overlap.test.ts`、`src/graph/selection.ts`、`src/graph/style.test.ts`、`src/graph/view-text.test.ts`、`src/graph/view-text.ts`、`src/login/filter.ts`、`src/screens/DetailPane.tsx`、`src/screens/LoginScreen.tsx`、`src/screens/PeopleList.tsx`、`src/test/fixtures.ts`
- shared（1）: `src/constants.test.ts`
- 主な変化: 120 字に収まる呼び出しの1行化、`it(名前, 関数, 時間)` の3段の書き方を `it(名前, async () => { ... }, 時間)` に、120 字を超える式の折り返し

## コミットの分け方の案
1. `chore: 整形の規則（Prettier）を追加` — `.prettierrc.json`、`.prettierignore`、`package.json`、`package-lock.json`、`packages/api/package.json`、`packages/web/package.json`、`packages/shared/package.json`（＋オーケストレーターが更新する CLAUDE.md・README）
2. `style: Prettier で全体を整形（中身の変更なし）` — 上の「整形だけ」の41ファイル（`git add -u packages/*/src` で揃う。`package.json` は1つ目に入れる）
- 2つ目のコミットの ID を `.git-blame-ignore-revs` に書いておくと、`git blame` で整形の行を飛ばせる（任意。足す場合はオーケストレーターが作る）

## 実行したテスト・Lint と結果（整形の前と後で比べた）
| コマンド | 整形の前 | 整形の後 |
|---|---|---|
| api `npm test` | 23ファイル 315件 成功 | 同じ（315件 成功） |
| web `npm test` | 23ファイル 352件 成功 | 同じ（352件 成功） |
| shared `npm test` | 7件中1件 失敗（T1-2-01） | 同じ（同じ1件のみ失敗） |
| api・web・shared `npm run lint` | 終了コード0 | 終了コード0 |
| api・web・shared `npm run typecheck` | 終了コード2（api 10件・web 21件・shared 6件のエラー） | 同じ。行番号を除いたエラーの内容が整形の前と完全に一致 |
| api・web・shared・ルート `npm run format:check` | — | 終了コード0 |

- 整形の後にもう一度 `prettier --write` しても変わらない（冪等）ことを確かめた

## 仕様・テストへの疑義、残課題
1. **整形の前から失敗しているもの（整形とは無関係）**: shared のテスト T1-2-01 と、api・web・shared の型チェック。Sprint 2 の設計で `spec/openapi.yaml` と生成した `openapi.d.ts` が先に更新され（エラーコード7個の追加、`Tag`・`TagCategory` の型の改名）、`packages/shared/src/index.ts` の `ERROR_CODES` と型の別名がまだ追いついていないため。PG-1（名前の変更）とピアグループの実装で直る見込み。今回は指示どおり手を付けていない
2. **テストファイルも整形した**: 指示（全体を整形・各パッケージで確かめが0）に従い、テストファイル25個も整形した。テストの中身（名前・期待値・手順）は変えていない（件数と結果が前後で同じ）。tester への共有をお願いしたい
3. tester の担当の `e2e/`、ui-designer の担当の `tokens.css` は対象外にした。対象に入れたい場合は担当と相談のうえ `.prettierignore` から外す
4. deps サービスは `package-lock.json` の変化を見て次の `docker compose up` で `npm ci` をやり直す（`prettier` は今の node_modules のボリュームには既に入っている）
5. CLAUDE.md・README へのコマンドの追記はオーケストレーターにお願いしたい（上の文案）
