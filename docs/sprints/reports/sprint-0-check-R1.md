# Sprint 0 動作確認 R1（正常系）報告

- 実施: tester（モードC R1）／2026-10-24／ブランチ sprint/0
- 範囲: `docs/sprints/sprint-0-checklist.md` の「1. R1 正常系」（C-11〜C-27）と、指示による API の 404・Content-Type、ログの件数確認
- 実施しないもの: 「人が実施」の項目（C-01〜C-05）、ボリュームの削除（C-11 手順2 の `down -v`。R3 でユーザーの承認後に実施）
- 総評: **重大0／要修正1／軽微1／未実施1**。正常系の機能はすべて期待どおり

## 結果一覧
| 手順 | 受入条件 | 結果 | 要点 |
|---|---|---|---|
| C-11 | S0-1-05 | OK（手順2を除く） | `docker compose up -d --build --wait` が終了コード0。`ps -a` で db・api healthy、deps Exited (0)、web running。`docker compose version` = v5.3.0（README の最低 v2.7.0 以上） |
| C-12 | S0-1-06 | OK | `scb_test` が表示された |
| C-13 | S0-1-07 | OK（条件付き） | 5テーブル（connection_requests / connections / peer_tags / peers / tags）がある。ただし DB は既にシード済み（peers 50）で、「シード前」の確認にはなっていない。R3 の `down -v` 後に改めて確認する |
| C-14 | S0-1-08 | OK | `config --volumes` に5つ、`docker volume ls` に `scbplatform_v2_` 接頭辞付きで5つ |
| C-15 | S0-1-15 | OK | 3000・5173 とも `HTTP/1.1 200`、本文 `{"status":"ok","db":"ok"}`、Content-Type `application/json` |
| 追加 | S0-1-42 相当 | OK | `/api/v1/nope`（3000・5173）と `/nope`（3000）が 404、本文 `{"code":"NOT_FOUND","message":"指定されたAPIは存在しません"}`、Content-Type `application/json`、Content-Length 72（UTF-8 で正しいバイト数） |
| C-16 | S0-1-26 前半 | **要修正1件** | 表示・レイアウトは PC・スマホとも OK。ただし初回読み込みでコンソールエラー1件（不具合 B-1） |
| C-17 | S0-1-26 後半 | 未実施 | `packages/web/src/App.tsx` の一時編集が必要。tester の編集範囲外のため、developer への依頼かオーケストレーターの許可が要る |
| C-18 | S0-2-01 | OK | `gen:types` 終了コード0、実行前後で `git status` の差分なし。`"/health"`（7行目）、`Health:`（40行目）、`Error:`（59行目）がある |
| C-19 | S0-2-04 | OK | `paths`・`components`・`operations`・`HealthResponse`・`ApiError` を公開。api の `app.ts`・`routes/health.ts`、web の `api/client.ts`（apiGet）・`api/health.ts`（fetchHealth）が import。手書きの重複定義は0件 |
| C-20 | S0-2-05 | OK | api・web とも typecheck 終了コード0 |
| C-21 | S0-3-01 | OK | 下の「テスト・Lint」参照。7件すべて終了コード0 |
| C-22 | S0-3-05 | **軽微1件** | `.gitattributes` に `* text=auto eol=lf` あり。手順2で1件出力（不具合 B-2） |
| C-23 | S0-3-07 | OK | 手順1で `packages/api/src/db/migrate.test.ts:239: it(` の1件が出たが、テスト名は次の行で `'S0-1: 空の DB に対して runMigrations を2つ同時に…'` と始まる（grep が1行単位のための見かけ上の検出）。手順2の `it.each` 11件はすべて `'S0-1:` または `'S0-3:` で始まる |
| C-24 | S0-4-17 | OK | 終了コード0。表示は「ピア: 50人／タグ: 30個／ピアのタグ: 208件／つながり: 103本／承認待ちの申請: 3件」。5サブネット（IT・トライアル・パブリック・日本の自治体・熊本ヴォルターズ）各10人。山田 太郎宛の pending は 3 |
| C-25 | S0-4-18 | OK | 2回目も終了コード0、件数の表示は1回目と完全に同じ（差分は1回目の末尾に出た npm の新版案内だけ） |
| C-26 | S0-3-04 | OK | peers 50 → `npm test` → 50 → `npm test` → 50 |
| C-27 | S0-3-08 | OK | 2回とも終了コード0（各 140件成功）。`vitest.config.ts` 10行目に `fileParallelism: false` |
| ログ | 共通ルール6 | OK | `docker compose logs --tail=100 api web`: 7行、`postgres://` 0件、`error` 0件、`warn` 0件、`fail/exception/unhandled` 0件。api・web の全ログでも `postgres://` 0件（ログは件数だけ確認、内容は表示していない） |

## テスト・Lint（C-21）
| コマンド | 終了コード | 結果 |
|---|---|---|
| `docker compose exec -T api npm run lint` | 0 | 警告・エラー0（`--max-warnings 0`） |
| `docker compose exec -T api npm run typecheck` | 0 | — |
| `docker compose exec -T api npm test` | 0 | 9ファイル／140件成功、失敗0（4.82秒） |
| `docker compose exec -T api npm test -w @scb/shared` | 0 | 1ファイル／3件成功、失敗0 |
| `docker compose exec -T web npm run lint` | 0 | 警告・エラー0 |
| `docker compose exec -T web npm run typecheck` | 0 | — |
| `docker compose exec -T web npm test` | 0 | 2ファイル／30件成功、失敗0 |

テストの出力に stderr・warning・act 警告は0件。前回（開発 R3 の検証）からの差分: 新たに失敗したテスト0件。

## 画面（C-16）
| 項目 | PC（1280×800） | スマホ（375×812） |
|---|---|---|
| ヘッダー「SCB つながりマップ」 | あり | あり |
| ヘッダー「デモモード」 | あり（バッジ） | あり（バッジ） |
| 状態表示「接続OK」 | あり（緑のアイコン付き） | あり |
| レイアウト崩れ・はみ出し | なし（カード幅480px で中央寄せ） | なし（カード幅343px、左右16px の余白） |
| 横スクロール | なし（ページ全体の幅 1280） | なし（ページ全体の幅 375） |
| コンソールエラー | **1件**（初回読み込み時の `/favicon.ico` 404） | 0件（2回目の読み込みのため favicon を再要求していない） |
| 失敗したネットワーク要求 | `/favicon.ico` 404（一覧には静的資源として出ないが、コンソールに出る） | 0件 |
| スクリーンショット | `docs/sprints/img/sprint-0-ok-pc.png` | `docs/sprints/img/sprint-0-ok-sp.png` |

- 補足: `/api/v1/health` が1回の読み込みで2回要求される。`packages/web/src/main.tsx` の `StrictMode` による開発時の二重実行で、本番ビルドでは1回になる想定。不具合としては扱わない
- 補足: スクリーンショットのファイル名はオーケストレーターの指示に従った（手順書 C-16 の記載は `sprint-0-connect-ok-*.png`。手順書側の名前をそろえるか要判断）

## 不具合

### B-1 初回読み込みでコンソールに favicon の 404 エラーが出る（要修正）
- 再現手順
  1. `docker compose up -d --build --wait`
  2. 新しいブラウザ（キャッシュなし）で http://localhost:5173 を開く
  3. 開発者ツールのコンソールを見る
  4. 確認用: `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:5173/favicon.ico`
- 期待結果: コンソールエラー0件（C-16 の期待結果）
- 実際の結果: `[ERROR] Failed to load resource: the server responded with a status of 404 (Not Found) @ http://localhost:5173/favicon.ico`。手順4は `404`
- 原因の当たり: `packages/web/index.html` に `<link rel="icon">` が無く、`packages/web/public/` も無いため、ブラウザが既定の `/favicon.ico` を要求して 404 になる
- 修正案（参考）: `index.html` にアイコンを指定する（例 `public/favicon.svg` を置いて `<link rel="icon" href="/favicon.svg">`、または当面 `<link rel="icon" href="data:,">` で要求自体を止める）
- 証拠: Playwright のコンソール（PC 幅での初回読み込み）、上記 curl の結果
- 影響範囲と重大度: 機能への影響なし。ただし受入条件 S0-1-26（C-16）の「コンソールエラー0件」を満たさず、R2・R3 のたびに同じエラーが出て本物のエラーと紛れるため **要修正**

### B-2 作業ツリーの環境変数の雛形ファイルが CRLF（軽微）
- 再現手順
  1. `git ls-files --eol | grep -v "w/lf" | grep -v "w/-"`
- 期待結果: 出力が空（C-22）
- 実際の結果: `i/lf    w/crlf  attr/text=auto eol=lf` の1行（対象は `scripts/init-env.sh` が雛形として読むファイル）。リポジトリ内（i/）は LF で、`git status` には変更として出ない
- 原因の当たり: `.gitattributes` を入れる前にチェックアウトした、または Windows のエディタで保存して作業ツリーだけ CRLF になった。リポジトリの中身は正しい
- 影響範囲と重大度: `scripts/init-env.sh` は行末の CR を取り除いて読むため、生成されるファイルへの影響はない。新しく clone した環境では LF になる見込み。**軽微**（作業ツリーの該当ファイルを消して `git checkout --` で取り直せば解消。人の作業）

## 未実施・持ち越し
| 項目 | 理由 | 次の扱い |
|---|---|---|
| C-11 手順2（`down -v`） | ボリューム削除はユーザーの承認が必要 | R3 |
| C-13 の「シード前」の確認 | DB が既にシード済み | R3 の `down -v` 直後 |
| C-17 ホットリロード | `App.tsx` の一時編集が tester の編集範囲外 | developer に依頼、またはオーケストレーターの許可後に実施 |
| C-01〜C-05 | 人が実施 | 機能レビュー会 |

## 手順書への提案（参考）
- C-23 手順1の grep は1行単位のため、名前を次の行に書いた `it(` を誤検出する。`grep -A1` で次の行も出すか、「出力された行は次の行のテスト名を目で確認する」と注記するとよい
- C-16 の証拠のファイル名（`connect-ok`）とオーケストレーター指示（`ok`）がずれている

## 実行環境の状態（R1 終了時）
- `docker compose up -d --build --wait` を1回実行したため、api・web・deps のコンテナは作り直されている（db・ボリュームはそのまま）
- 開発 DB はシード済み（peers 50）
- 追加・変更したファイル: `docs/sprints/img/sprint-0-ok-pc.png`、`docs/sprints/img/sprint-0-ok-sp.png`、`docs/sprints/sprint-0.md`（動作確認記録に R1 を追記）、この報告。Playwright の作業ファイル `.playwright-mcp/` が未追跡で残っている（コミット対象外にするか要判断）
