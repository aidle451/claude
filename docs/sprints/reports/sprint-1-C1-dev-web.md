# Sprint 1 サイクル1 開発（web）の報告

- 担当: developer
- 日付: 2026-10-26
- ブランチ: `sprint/1`
- 範囲: web の依存の追加、ログイン画面、画面の骨組み（ヘッダー・ログアウト）、同心円のグラフ（Cytoscape.js・トークンの写しと照合）、詳細ペイン、エラーと接続状態の出し方。範囲の線引き（PC は2ペイン、スマホは最低限、同心円のみ、🔔なし）を守った

## 1. 結論
- web のテスト 176／176（14 ファイル）がすべて成功。実装前は 94 件失敗していた（TDD の赤を確認してから実装）
- api 259／259、shared 7／7 も成功。3パッケージとも Lint（警告0）と型チェックが成功
- 実機（Edge の描画なしのブラウザを CDP で操作）で、ログイン → グラフ → 詳細 → 中心の切り替え → 戻す → 再読み込み → スマホ幅・横向き → ログアウト、DB 停止と復帰、api 停止と復帰を確認した（§5）
- api の開発中に起きた「Vite の中継が API に届かない」事象は再現しなかった（§6）
- テストと仕様は変更していない

## 2. コミット
| コミット | 内容 |
|---|---|
| `8257f4a` build(web): グラフの描画に cytoscape、キーボード操作のテストに user-event を追加 | `cytoscape@^3.34.4`（型は同梱）、`@testing-library/user-event@^14.6.8`（dev）。`package-lock.json` を更新 |
| `c9179d9` feat(web): 同心円のグラフの純関数（トークンの写し・縮尺・配置・要素・スタイル・選択）を追加（S1-2・T1-5） | `graph/` の `tokens`・`scale`・`size`・`layout`・`elements`・`style`・`selection`・`createCy` |
| `1c7f2c1` feat(web): ログイン・画面の骨組み・同心円のグラフ・詳細ペイン・エラーの出し方を追加（S1-1〜S1-4・T1-5） | 画面一式（§3） |
| `1594127` fix(web): 一覧の開閉の印を残し、補足の定数名をエラーコードと紛れない名前にする | 実機で見つけた `<summary>` の ▶ の消え、C1-203 の検索に紛れる定数名、README の確認手順 |

依存の追加は README の手順どおり、api・web を止めて `package.json`・`package-lock.json` を更新し、`docker compose up -d --build --wait` で deps を入れ直した。各コミットには自分の変更したファイルだけを入れた（`sprint-1-C1-dev-api.md` は含めていない）。

## 3. 変更したファイル（`packages/web/src`。テストを除く）
| ファイル | 役割 |
|---|---|
| `App.tsx` | 画面の切り替え（boot・boot-error・login・main）、401 でログイン画面へ戻す包み（`guard`）、ログアウト、切り替え後のフォーカス |
| `App.css` | 全体の枠（grid）、ヘッダーの右側、帯、ボタン、`visually-hidden`、フォーカス枠、状態表示の空（`idle`） |
| `api/client.ts` | `apiGet` に加えて `apiPost`・`apiDelete`、`isUnauthorized`。ベースパスは `@scb/shared` の `API_BASE_PATH`（T1-2） |
| `api/session.ts`・`api/peers.ts`（新規） | `/me`・`/session`・`/peers`・`/peers/{id}`・`/peers/{id}/network?depth=3` |
| `connection-status.ts` | `ErrorStatus` 型を足し、`DB_UNAVAILABLE` を `ERROR_CODE` から読む（T1-2） |
| `load-state.ts`（新規） | 一覧・グラフ・詳細で共通の `LoadState`、再試行の文言 |
| `health-check.ts`（新規） | ログイン画面のカード用の health（§7-1） |
| `components/StatusView.tsx`（新規） | `.status` の部品（errors.md §6）。`StatusCard` はこれを使う形に整理（見た目・文言は Sprint 0 のまま） |
| `components/AppHeader.tsx` | ログイン中の名前とログアウト |
| `components/AlertBand.tsx`（新規） | ログアウトの失敗の帯（`role="alert"`、閉じるボタン） |
| `hooks/useIsPc.ts`・`hooks/useRequestTracker.ts`（新規） | PC かどうか（`matchMedia`）、最後の要求の応答だけを反映する番号 |
| `login/filter.ts`（新規） | 絞り込みの正規化（NFKC・空白・大小文字）とサブネットごとのまとめ |
| `detail/labels.ts`（新規） | 何次か・似ている度・未登録・「つながりを見る」の出し分け |
| `graph/*.ts`（新規） | 上の純関数と `view-text.ts`（人数・凡例・選択中の行・一覧の見出しなどの文言） |
| `screens/*`（新規） | `BootView`・`LoginScreen`・`MainScreen`・`GraphPane`・`GraphCanvas`・`PeopleList`・`DetailPane`・`focus-targets`・`screens.css` |
| ルートの `README.md` | 画面の確認手順をログイン画面に合わせた |

## 4. 実行したテスト・Lint・型チェック（最後の実行）
| コマンド | 結果 |
|---|---|
| `docker compose exec -T web npm test` | ファイル 14／14、テスト 176／176 成功 |
| `docker compose exec -T web npm run lint` | 成功（警告0） |
| `docker compose exec -T web npm run typecheck` | 成功 |
| `docker compose exec -T api npm test` | ファイル 19／19、テスト 259／259 成功 |
| `docker compose exec -T api npm run lint`・`typecheck` | 成功 |
| `docker compose exec -T api npm test -w @scb/shared` | 7／7 成功 |
| `docker compose exec -T api npm run lint -w @scb/shared`・`typecheck -w @scb/shared` | 成功 |

- テストの出力に React の act の警告などは出ていない
- T1-2-03 の確認: `packages/web/src` のテスト以外に `'/api/v1'` とエラーコードの文字列の直書きは無い（`git grep` で確認。`API_UNREACHABLE` は例外どおり web の内部だけ）

## 5. 実機確認
起動済み・シード済みの環境で確認した。スクリーンショットは作業用の一時フォルダに置いた（`docs/sprints/img/` は tester の担当のため置いていない）。

| 確認 | 結果 |
|---|---|
| `curl http://localhost:5173/` | 200 |
| `curl http://localhost:5173/api/v1/health` | 200、`{"status":"ok","db":"ok"}`（Vite 経由で届く） |
| `curl http://localhost:5173/api/v1/peers` | 200、JSON（50人） |
| ログイン画面（1280×800） | 50人の一覧、サブネットの見出し、下部のカード「接続OK」、横スクロールなし |
| 山田 太郎 でログイン | ヘッダーに「山田 太郎」、中心の見出し「中心: 山田 太郎（あなた）」にフォーカス、「あなたから見た人数 1次 7人・2次 21人・3次 19人・合計 47人」、キャンバス 870×458（仕様の見積り 869×465 とほぼ同じ）。図に全員の名前、自分はオレンジ＋濃い枠で「あなた（山田 太…」 |
| 一覧から 佐藤 花子 を選ぶ | 詳細に「あなたから2次」「33%」「共通の知人（1人）鈴木 一郎」、所属・サブネット・地域・自己紹介・タグ。ノードに白と濃い色の二重枠 |
| 「この人のつながりを見る」 | 「中心: 佐藤 花子さん」「佐藤 花子さんから見た人数 1次 5人・2次 4人・3次 4人・合計 13人」、凡例に「真ん中の濃い灰色の円: 中心の人」 |
| 「自分を中心に戻す」 | 自分の図に戻る。詳細は残る |
| ページの再読み込み | ログインしたまま（Cookie が効いている） |
| スマホ 390×844 | キャンバス 390×388（仕様どおり）、中心と1次の名前、横スクロールなし |
| 横向き 844×390 | キャンバス 318×318（仕様どおり）、横スクロールなし |
| ログアウト | ログイン画面、「ログアウトしました。」、見出しにフォーカス |
| ログイン中に `docker compose stop db` → 人を選ぶ | 詳細ペインに「データベースに接続できません」＋補足＋「もう一度読み込む」 |
| そのまま再読み込み | 起動エラー「画面を表示できませんでした／データベースに接続できません」（ログイン画面にならない。S1-1-28） |
| `docker compose start db` → 「もう一度読み込む」 | ログインしたまま元のグラフに戻る。フォーカスは中心の見出し |
| `docker compose stop api` → 再読み込み | 起動エラー「APIに接続できません」 |
| `docker compose start api`（healthy まで待つ）→ 「もう一度読み込む」 | 元のグラフに戻る（Vite の中継も戻る） |

- ブラウザのコンソールに出たのは、未ログイン時の `/me` の 401、DB 停止中の 503 の「リソースの読み込みに失敗」（ブラウザが非2xx に出す標準の記録）と、開発用の React・Vite の案内だけ。例外は出ていない
- 開発サーバーでは `main.tsx` の StrictMode により、開いた時の `GET /me` が2回出る（古い方の応答は捨てる作り。テストと本番の動きには影響しない）

## 6. 「Vite の中継が API に届かない」事象の調査（api の報告 §5-1）
- 再現: しなかった。次の操作の後に、毎回 `curl http://localhost:5173/api/v1/health` が JSON を返すことを確かめた
  1. 作業の開始時（web は前回から起動中）
  2. 依存を追加して `docker compose up -d --build --wait` で web を作り直した後
  3. `vite.config.ts` の更新時刻だけを変えて（中身は変えない）Vite に設定の変更を検知させ、「vite.config.ts changed, restarting server...」「server restarted.」がログに出た後（3回）
  4. `docker compose stop api` → `start api` の後（停止中は画面に「APIに接続できません」、復帰後は中継が戻った）
- 観察: ホストの 5173 番を待ち受けているのは Docker の転送の1つだけ（`netstat -ano` で確認。ホストで別の開発サーバーが動いて同じ番号を取っている状態ではない）
- 分かったこと: 「設定変更による Vite の再起動の後に中継が効かなくなる」という仮説は、少なくとも設定ファイルの更新時刻の変更では成り立たなかった。api の報告のログの文言「vite config has changed」は今の Vite の再起動のログ（「vite.config.ts changed, restarting server...」）と違うので、別のきっかけ（依存の最適化のやり直しなど）だった可能性がある。裏付けは無いので、修正はしていない
- 再現した時に確かめること: `docker compose logs web` の直前のログ、`curl -i http://localhost:5173/api/v1/health` の応答（HTML なら中継されていない）、`docker compose exec web node -e "fetch('http://api:3000/api/v1/health').then(r=>console.log(r.status))"`（web から api に届くか）

## 7. 実装で決めたこと・仕様との関係（要確認を含む）
1. **ログイン画面の health はログイン画面に切り替えると決めた時点で呼び始める**（`loginState()`）。画面の描画の後（ログイン画面の `useEffect`）で呼ぶと、Sprint 0 の S0-1-46（偽の時計で 4999ms 後は「確認中…」、5000ms 後に「APIに接続できません」）が失敗した。偽の時計と React の act の組み合わせでは、`GET /me` の応答で画面を切り替える描画が act の終わり（4999ms の後）まで遅れ、health の打ち切りもその分遅れるため。実際の画面でも、描画を待たずに呼ぶ方が「確認中…」が短くなる
2. **状態表示が空の時の `data-state` は `idle`**。仕様は「中身を空にして高さ0」だけを決めていて、`data-state` の値は Sprint 0 の4つ（checking・ok・db-error・api-error）しか無い。テスト（S1-2-27）が `data-state` に文字列を求めるため、新しい値 `idle` を足した（色は付けず、余白・枠・最小の高さを0にする）。ui-designer に、`connection-status.md` §3 の値の一覧に `idle` を足すか確認してほしい
3. **`toGraphElements` が受け取る型**: テストの用意したデータ（`test/fixtures.ts`）はタグの種別が `string` の型で、shared の `Network`（種別は3値）を渡すと型検査で落ちる。テストは変えられないので、関数の引数を「要素を作るのに使う部分だけ」（`Pick<Network,'center'>` と、`NetworkNode` の id・name・hop・degree、`NetworkEdge`）にした。shared の型から作っていて、手書きの重複定義はしていない
4. **ログアウトが 204 以外の 2xx を返した時の文言**: 仕様に無いので、Sprint 0 の「その他のエラー」と同じく「APIに接続できません」を出す（ログイン中の画面のまま、もう一度ログアウトできる）
5. **自分の詳細の判定**: `id` が自分、または `relationToMe.hop` が 0 のどちらかで「これはあなたです。」にする
6. **詳細の読み込み・グラフの読み込みは要求ごとの番号で古い応答を捨てる**（`useRequestTracker`）。中断（AbortController）はしていない
7. **ログアウト・401 の後に届いた前のログインの 401 は無視する**（ログインごとの番号）
8. **一覧の開閉**: `<details>` を置き続け、`open` をペインの状態から付ける。実機で `<summary>` を `display: flex` にすると開閉の印（▶）が消えたので、既定の表示に戻した
9. **PC の `<dl>` の横並び**: 項目名と値の組を包む `<div>` を `display: contents` にして grid に並べた（DOM の順は変えない）
10. **キャンバスの大きさの監視**: `ResizeObserver` がある時だけ、止まってから 200ms 後に `cy.resize()` と作り直しをする。最初の監視の呼び出しでも1回作り直す（最初の表示に戻るだけで、見た目は変わらない）
11. **見出しへのフォーカス枠**: `tabindex="-1"` の見出しは `:focus:not(:focus-visible)` の時だけ枠を消す（app-shell.md §4）。スクリプトでボタンを押した実機確認では、Chromium が見出しを `:focus-visible` とみなして枠を出した。マウスで押した時は出ない想定だが、人の確認で見てほしい

## 8. tokens.css に足りなかったもの（ui-designer への申し送り。tokens.css は変更していない）
| 必要だった値 | 今の書き方 | 提案 |
|---|---|---|
| 1本線の枠の太さ（1px） | Sprint 0 と同じく `thin` | `--border-width`（1px）などを足す |
| 読み上げだけに残す要素の大きさ（`visually-hidden` の 1px） | `1px` を直接書いた（App.css に理由を書いた） | 定型の値なので例外として README に書くか、トークンにする |
| 一覧の選択中の行の左の線を、選んでいない時に見えなくする色 | `transparent` | 例外として認めるか、`--color-surface` を使うかを決める |
| ログアウトの帯の閉じるボタンの「×」の大きさ | `--font-size-xl` | アイコンにするなら `--icon-size-md` |
| PC の選択中の行・凡例の `min-height`（1行・2行分） | `calc(var(--font-size-md) * var(--line-height-body))` などで計算 | このままでよければ問題なし |

## 9. 仕様・テストへの疑義、残課題
1. **画面の純関数の単体テストが無い**: graph.md §7・detail-pane.md §8・login.md §7 は、`countByHop`・`selectionLine`・`legendItems`・`hopLabel`・`similarityPercent`・`isUnset`・`normalizeForFilter`・`matchesPeerFilter` を純関数にしてテストするとしている。関数は `graph/view-text.ts`・`detail/labels.ts`・`login/filter.ts` に置いたが、直接のテストは無い（画面のテストで一部の経路だけ通る）。特に絞り込み（全角・半角・空白・大小文字）と、件数の読み上げの 500ms の遅延はテストが無い。tester に追加を依頼したい
2. **キャンバスの大きさの変化（`ResizeObserver`）と「全体を表示」は自動テストが無い**（jsdom に無いため）。手動の確認（S1-2-40・T1-5-06）で見てほしい
3. **`data-state="idle"`**（§7-2）の扱いを ui-designer に確認してほしい
4. **スクリーンショット**: S1-2-40・T1-5-05・T1-5-06 の手動の確認で残すものは tester の担当として `docs/sprints/img/` に置いていない
5. **ログイン画面の Esc で絞り込みを消す**: `type="search"` の標準に任せた（ブラウザにより動きが違う）
6. **シードの名前の長さ**: PC で一覧を開くとキャンバスが `--graph-min-height` まで縮み、2次・3次の名前が隠れる（仕様 §4.4 の想定どおり）。機能レビュー会で一覧を開いたまま図を見せると名前が少なく見えるので、デモの手順では閉じて見せるとよい
