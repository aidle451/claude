# Sprint 1 サイクル2 テスト設計レビューの指摘の反映

- 担当: tester（モードA）
- 日付: 2026-10-26
- 入力: `docs/sprints/reports/sprint-1-C2-test-review.md`（重大0／要修正1／提案6）、前回の報告 `sprint-1-C2-test.md`
- 実装コードは変えていない（確かめるために一時的に変えた `MainScreen.tsx` と、テスト用の `app-helpers.ts` は元に戻し、`git status` で差分が無いことを確認）。コミットしていない。`.env` と依存のロックファイルは開いていない。社内フックによる停止は無かった

## 1. 指摘への回答
| # | 重大度 | 指摘 | 回答 | 内容 |
|---|---|---|---|---|
| 1 | 要修正 | `MainScreen.test.tsx` が応答待ちの間の `guard` の作り直しを見ていない | **反映** | 2件を追加（下の §2）。ファイル先頭のコメントにも趣旨を追記。前回の報告 §8 の developer への申し送りに「`guard` の作り直しで応答待ちの要求を取り消さない」と直し方（最初の要求は `selfId` だけに依存、片付けは別の effect）を追記 |
| 2 | 提案 | `measure-error-time.mjs` の `restored` が画面の種類だけで決まる | **反映** | `restoredGraphCenter`（図の hop 0 の人の名前）と `restoredCenterOk` を追加し、`restored` は「メイン画面」かつ「図の中心と見出しが元の中心（reload は 山田 太郎、center は 佐藤 花子）」の時だけ `true`。見出しは押した時点で新しい中心になるため、見出しだけでなく図そのものの中心で判定する（レビューの案の `restoredCenter` だけでは、自分の network を取り直す退行を見落とす）。確認手順書 C1-42 の道具の説明に読み方を追記 |
| 3 | 提案 | C1-32 のログの確認が `--since 2m` で時刻が無く判定できない | **反映** | 手順5の直前に `T0=$(date -u +%Y-%m-%dT%H:%M:%SZ)` で時刻を控え、手順6の直後（手順7の前）に `docker compose logs --since "$T0" --timestamps api` を見て行が 0（`... | wc -l` が `0`）とした |
| 4 | 提案 | `App.login-filter.test.tsx` の件数の行の3件が実際の時間で待つ | **反映** | 3件とも `vi.useFakeTimers()` にし、0人・空に戻すは 499ms で前の値、500ms で新しい値と前後で確かめる形にした。空白だけは、先に1人に絞ってから空白だけにし、500ms 後に「全員」に戻ることを確かめる形にした（前は最初から全員のままで、件数の行の確認が空振りしうるため強めた）。共通の `advance(ms)` を追加 |
| 5 | 提案 | `session-body-limit.test.ts` の前提の確認が `call` の要求を見ていない | **反映** | 前提の確認を、`call` で実際に送り、`app.fetch` を包んでアプリに届いた要求の長さのヘッダーが無いことを確かめる形に替えた（包んだ fetch を通ったことも件数で確かめる）。一時的に `call` が長さのヘッダーを付けるように変えると、このテストが失敗することを確認した（元に戻し済み） |
| 6 | 提案 | `App.timeout.test.tsx` が打ち切りの `setTimeout` を前提にしていることが書かれていない | **反映** | ファイル先頭に「打ち切りは `client.ts` の `setTimeout` と `AbortController` で作る前提。`AbortSignal.timeout` に替えると偽の時計で進まずこの2件が失敗する。その場合はテストの前提の問題」と書いた。`client.ts:65` に同じ理由のコメントがあることを確かめた |
| 7 | 提案 | `session-body-limit.test.ts` のテスト名「標準エラー・標準出力」が確かめる範囲より広い | **反映（名前を直す）** | 2件のテスト名を「ログ（console と標準エラー）を出さない」に直した。`collectLogs` に `process.stdout.write` を足す案は採らない（理由: 全ファイルに効き、Vitest の出力の扱いに影響しうる。受入条件 T1-1-06 は標準エラーなので今の範囲で足りる） |

- レビュー報告の件数は「提案6」だが、本文の提案は上の #2〜#7 の6件（#1 は要修正）。全件反映した

## 2. 要修正の反映（`packages/web/src/screens/MainScreen.test.tsx`）
追加した2件:
1. 「S1-4: 中心の切り替えの network の応答待ちの間に guard が作り直されても、応答が返ると 佐藤 花子 中心の図と人数になり、読み込み中のまま止まらない（S1-4-10）」: `GET /peers/{佐藤}/network` を `deferred` で止め、「人数を読み込み中…」を確かめてから `rerender`（guard だけ別の関数）→ 応答を返す → 「人数を読み込み中…」が消え、図の人が 佐藤 花子 の network、見出し・人数の見出しが 佐藤 花子、自分の network は1回だけ
2. 「S1-4: 詳細の応答待ちの間に guard が作り直されても、応答が返ると詳細が出て、詳細の読み込み中のまま止まらない（S1-4-14）」: `GET /peers/{佐藤}` を `deferred` で止め、「詳細を読み込み中…」を確かめてから `rerender` → 応答を返す → 詳細の名前が出る、詳細の取り直しなし、自分の network は1回だけ

### 実装を一時的に変えて確かめた結果（すべて元に戻した）
| 実装 | 元の3件 | 追加の2件 | 判断 |
|---|---|---|---|
| 今の実装（変更なし） | 1件失敗（前回どおり） | 2件とも失敗 | 期待どおり（実装前の失敗） |
| 誤った直し方（ref の印で2回目以降の要求だけ省き、片付けは同じ effect に残す。レビューの失敗シナリオ） | 3件とも成功 | **2件とも失敗** | 要修正のとおり、誤った直し方を検出できる |
| 正しい直し方（最初の要求は `selfId` だけに依存、片付けは `networkRequests`・`detailRequests` だけに依存する別の effect） | 3件とも成功 | 2件とも成功 | 正しい直し方で通る |

- 注: 最初に書いた形では、正しい直し方でも1件目が失敗した（人数の見出しの文言は中心から決まるため応答前から 佐藤 花子 になり、それを待った直後に図の人を確かめると、図の作成がまだで空だった）。待ち方を「『人数を読み込み中…』が消える」「図の人が 佐藤 花子 の network になる」の2つの `waitFor` に直した。確かめる内容は弱めていない（誤った直し方では1秒待っても変わらず失敗することを上の表で確認）

## 3. 実行結果
| コマンド | 前回（C2 テスト設計） | 今回 |
|---|---|---|
| `docker compose exec -T api npm test` | 272件（成功 264／失敗 8） | 272件（成功 264／**失敗 8**）。前提の確認のテストは置き換えで件数同じ・成功 |
| `docker compose exec -T web npm test` | 350件（成功 340／失敗 10） | 352件（成功 340／**失敗 12**）。増えた2件は §2 の追加で、今の実装では失敗（期待どおり） |
| `docker compose exec -T api npm test -w @scb/shared` | 7件成功 | 7件成功 |
| `docker compose exec -T api npm run lint` / `web npm run lint` | 成功 | 成功 |
| `docker compose exec -T api npm run typecheck` | 成功 | 成功 |
| `docker compose exec -T web npm run typecheck` | 失敗 13件（`view-text.test.ts` の `selectionLine` の5つ目の引数） | 同じ 13件のみ（今回の変更による型の誤りなし） |

- 前回からの差分: 新たに失敗 = `MainScreen.test.tsx` の追加2件（実装前の失敗）。回復 = なし。既存のテストで結果が変わったものはなし（`App.login-filter.test.tsx` の3件は偽の時計にしても成功、`session-body-limit.test.ts` の前提の確認は成功、名前を直した2件は前回どおり実装前の失敗）
- 実装前の失敗の内訳: api 8（S1-1-18 (2)〜(7)、T1-1-06 の 413 の2件）、web 12（自分の文言 8、ログアウトの送信中 1、`MainScreen` の中心の保持 3）。要因は前回の報告 §4 のとおりで、`MainScreen` は「中心を保つ」と「応答待ちの要求を取り消さない」の両方を満たす直し方が必要

### 計測の道具の動作確認（`measure-error-time.mjs` の変更後）
| 引数 | elapsedMs | loginShown | restoredCenter | restoredGraphCenter | restored |
|---|---|---|---|---|---|
| `--stop api --action center` | 5436 | false | 中心: 佐藤 花子さん | 佐藤 花子 | true |
| `--stop db --action reload` | 4316 | false | 中心: 山田 太郎（あなた） | 山田 太郎 | true |

- 道具の実行で db・api を一時的に止めて戻した。最後に `docker compose ps` で db・api が healthy、web が起動していることを確認

## 4. 受入条件 ↔ テストの対応（今回の変更分）
| 受入条件 | テスト | 状態 |
|---|---|---|
| S1-4-10（中心の保持） | `MainScreen.test.tsx` の1件目・4件目（応答待ちの間の作り直し） | 失敗（実装前） |
| S1-4-14（選択・詳細が消えない） | `MainScreen.test.tsx` の2件目・5件目（詳細の応答待ちの間の作り直し） | 2件目は成功、5件目は失敗（実装前） |
| S1-4-11（自分に戻す） | `MainScreen.test.tsx` の3件目 | 成功 |
| S1-1-29（件数の行の 500ms） | `App.login-filter.test.tsx` の4件（すべて偽の時計） | 成功 |
| S1-1-18（ヘッダーなしの通り道の前提） | `session-body-limit.test.ts` の前提の確認（`call` の要求を見る形） | 成功 |
| T1-1-06 | `session-body-limit.test.ts` の3件（名前を直した2件を含む） | 413 の2件は失敗（実装前）、503 は成功 |
| S1-2-42 | `App.timeout.test.tsx`（前提のコメント追加）、確認手順書 C1-42・道具の `restored` の判定 | 成功・手動 |
| S1-1-32 | 確認手順書 C1-32 のログの確認（時刻の範囲） | 手動 |

- 自動の受入条件のうち未カバー: なし（前回の突合から ID の増減なし）

## 5. 変更したファイル
- `packages/web/src/screens/MainScreen.test.tsx`（2件追加・先頭のコメント）
- `packages/web/src/App.login-filter.test.tsx`（3件を偽の時計に。`advance` を追加）
- `packages/web/src/App.timeout.test.tsx`（前提のコメント）
- `packages/api/src/routes/session-body-limit.test.ts`（前提の確認の作り直し、テスト名2件）
- `e2e/manual/measure-error-time.mjs`（`restoredGraphCenter`・`restoredCenterOk`、`restored` の判定）
- `docs/sprints/sprint-1-checklist.md`（C1-32 のログの確認、C1-42 の道具の出力の読み方）
- `docs/sprints/reports/sprint-1-C2-test.md`（§8 の developer への申し送りに追記）

## 6. 申し送り
- developer（C2 開発）: `MainScreen` は「`guard` が変わっても自分の network を要求し直さない」「応答待ちの要求を `guard` の作り直しで取り消さない」の両方が要る。最初の要求の effect は `selfId` だけに依存させ、片付け（`cancel`）は `networkRequests`・`detailRequests` だけに依存する別の effect に分ける形で、`MainScreen.test.tsx` の5件が通ることを確かめた
- tester（C2 動作確認）: C1-42 の道具の `restored` は図の中心まで見るようになった。`false` の時は `restoredCenterOk`・`restoredCenter`・`restoredGraphCenter` を報告に書く。C1-32 のログは控えた時刻から見る
