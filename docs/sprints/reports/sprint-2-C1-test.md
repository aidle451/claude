# Sprint 2 サイクル1 テスト設計（モードA）の報告

- 日付: 2026-10-27
- 担当: tester
- 入力: `docs/sprints/sprint-2.md`（受入条件90件: 自動76・手動14）、`spec/openapi.yaml` 0.3.0、`docs/design/data-model.md`・`network.md` §10、ADR 0008・0009、`docs/design/ui/`（peer-group.md・notifications.md・graph.md・graph-style.md・detail-pane.md・app-shell.md）、設計・デザインの報告（C1 design・design-fix・ui・ui-fix・criteria-ui）

## 1. 結論
- 自動の受入条件 **76件すべてにテストを書いた**（未カバー0）。手動14件と動作確認の手順は確認手順書 `docs/sprints/sprint-2-checklist.md` に書いた
- 名前の変更（タグ → インターフェース）に合わせて、Sprint 0・1 のテストとテスト用のデータを読み替えた（値は変えず名前だけ。一覧は §5）
- 実装前なので、Sprint 2 の新しいテストはほぼすべて失敗する。失敗の理由はすべて「未実装」（テーブルの改名・新しいテーブル・新しいパス・新しい画面・新しい関数が無い）で、テストの誤りによる失敗は見つけていない（§2.2）
- 書いたテストは api・web とも `format:check`・`lint` が成功する。型チェックの誤りは、未実装のモジュール・項目に由来するものだけ（§2.3）
- 実装コードは変えていない。コミットはしていない

## 2. 実行したコマンドと結果

| コマンド | 結果 |
|---|---|
| `docker compose exec -T api npm test`（JSON の出力で集計） | 458件: 成功 184・失敗 274（ベースライン 315件すべて成功） |
| `docker compose exec -T web npm test`（同上） | 実行できた 459件: 成功 302・失敗 157。ほかに読み込みで止まるファイル 6つ（約102件。§2.2）（ベースライン 352件すべて成功） |
| `docker compose exec -T api npm test -w @scb/shared` | 7件: 成功 6・失敗 1（変更前と同じ。T1-2-01 は仕様に7つのエラーコードが足されたため。開発で解消。テストは変えていない） |
| `docker compose exec -T api npm run lint`・`docker compose exec -T web npm run lint` | どちらも成功（警告0） |
| `docker compose exec -T api npm run format:check`・`docker compose exec -T web npm run format:check` | どちらも成功 |
| `docker compose exec -T api npm run typecheck`・`docker compose exec -T web npm run typecheck` | 失敗（§2.3。未実装による。テストの書き方の誤りは無い） |

### 2.1 実装前から成功する新しいテスト（劣化の検知用）
- web `App.graph-groups.test.tsx`: グループがいない図の凡例が Sprint 1 のまま／一覧の `<summary>` が Sprint 1 のまま（2件。graph.md 冒頭「groups が空なら Sprint 1 と同じ」）
- web `App.interface-wording.test.tsx`: ログイン画面に旧名が無い（1件）
- api の新しいテストは、テスト用のグラフ G を新しいテーブル名で入れるため、実装前はすべて失敗する（`sprint2-methods.test.ts` の未対応メソッドの 404 も、前処理の G の投入で失敗する。実装後は最初から成功する見込みの確かめ）

### 2.2 失敗の要因（件数。すべて「未実装」）
**api（失敗 274）**
| 件数 | 要因 | 当たるファイル |
|---|---|---|
| 229 | `relation "interfaces" does not exist`（テスト用のグラフ G を `interfaces`・`peer_interfaces` に入れる。テーブルの改名 `0001_*` が未実装） | 既存の routes/*・app-errors・schema・db.test と新しい routes/* のほぼ全部 |
| 約25 | `relation "peer_groups"`・`"notifications"`・`"peer_group_members"` が無い（新しい5テーブルが未実装） | db/schema-groups.test.ts ほか |
| 約20 | シードの形が未実装（`data.interfaces`・`peerGroups`・`groupInvitations` が無い、SeedSummary が5項目のまま、`./seed-report` が無い） | db/seed-data.test.ts・db/seed.test.ts |
| 少数 | schema.ts の公開名（`schema.interfaces` が無い）、旧名のテーブルが残っている | db/schema.test.ts |

**web（失敗 157 と、読み込みで止まる 6ファイル）**
| 件数 | 要因 |
|---|---|
| 約53 | Sprint 1 の画面のテスト（App.detail・App.graph・App.errors・App.graph-resize・App.keyboard・MainScreen）: 詳細の応答の `interfaces` を読まずに `peer.tags.length` を読んで例外になる（`DetailPane.tsx` の改名が未実装）。`INTERFACE_CATEGORIES` が無い（labels.test.ts の1件） |
| 約25 | ヘッダーの「お知らせ」のボタンが無い（App.notifications・App.interface-wording） |
| 約24 | ヘッダーの「ピアグループを作る」のボタンが無い（App.group-create・App.interface-wording） |
| 約29 | 図の一覧にピアグループの行が無い・グループの詳細が無い（App.group-detail・App.graph-groups） |
| 8 | `GRAPH_TOKENS` に Sprint 2 のトークン8項目が無い（tokens-groups.test.ts） |
| 6ファイル（約102件） | モジュールが無いので読み込みで止まる: `peer-group/form`・`format/date`・`notifications/view`・`graph/group-elements`（2ファイル）・`graph/group-layout` |

### 2.3 型チェック
- api: テストのファイルの誤りは、未実装の項目（`SeedData.interfaces`・`SeedSummary.peerGroups` など）と未実装のモジュール（`./seed-report`）によるものだけ
- web: 未実装のモジュール（§2.2 の6つ）と `INTERFACE_CATEGORIES`・`GRAPH_TOKENS.groupGrid` などによるもの、それに伴う暗黙の any だけ。`packages/shared/src/index.ts` の型の誤り（`Tag` が無い等）は実装側（開発で解消）

## 3. 作った・変えたファイル

### api（`packages/api/src`）
| ファイル | 内容 |
|---|---|
| `test/graph-g.ts`（変更） | G をインターフェースのテーブルに入れる（`iface` で t1〜t4 の id を返す）。G+ の投入 `insertGraphGPlus`（P・Q・R を固定の id で、Q は D→F→E の順に加わる）、`insertGroup`・`insertInterfaces`・`countRows`・`GP_IDS`・`GP_SIMILARITY` を追加 |
| `test/app-helpers.ts`（変更） | `MSG` に Sprint 2 のエラーコード7つの文言 |
| `test/legacy-names.ts`（新規） | 旧名（テーブル名・項目名・日本語の呼び名）を1か所に集めた（PG-1-06 の `git grep` に当たるテストの行をここだけにする） |
| `test/db.ts`（コメントだけ） | 業務テーブルが10になった旨 |
| `db/schema.test.ts`（変更） | 読み替え（§5）と PG-1-04（旧名のテーブル・列が無い、`peer_interfaces` の主キー・外部キー） |
| `db/schema-groups.test.ts`（新規） | PG-2-08・PG-4-10・PG-3-08（新しい5テーブルの制約） |
| `db/seed-data.test.ts`（変更） | 読み替えと T2-1-01 |
| `db/seed.test.ts`（書き直し） | 読み替えと PG-1-09・T2-1-02〜T2-1-05 |
| `routes/interfaces.test.ts`（新規） | PG-1-03 |
| `routes/peer-groups-create.test.ts`（新規） | PG-2-01〜PG-2-07・PG-2-09 |
| `routes/peer-groups-detail.test.ts`（新規） | PG-5-01〜PG-5-04 |
| `routes/group-invitations.test.ts`（新規） | PG-4-01〜PG-4-09・PG-4-11 |
| `routes/notifications.test.ts`（新規） | PG-3-01〜PG-3-07・PG-3-09・PG-3-10 |
| `routes/network-groups.test.ts`（新規） | PG-1-02・PG-6-01〜PG-6-07 |
| `routes/sprint2-methods.test.ts`（新規） | PG-2-10 |
| `routes/network.test.ts`・`peer-detail.test.ts`・`session.test.ts`・`auth-required.test.ts`・`test/db.test.ts`・`domain/similarity.test.ts`（変更） | 読み替え（§5）。peer-detail に PG-1-01、auth-required に新しい GET 2つ |

### web（`packages/web/src`）
| ファイル | 内容 |
|---|---|
| `test/fixtures.ts`（変更） | 読み替え（`interfaces`、`ME.unreadNotificationCount: 0`、network に `groups`・`memberships` の空配列、ログインの応答）。Sprint 2 の部品（インターフェースの一覧12件、グループの詳細3つ、グループ入りの network 2つ、お知らせ・誘いの作り方、`PATH2`、`installLoggedInWithGroups`） |
| `test/groups-screen.ts`（新規） | Sprint 2 の画面の操作の補助（ヘッダーのボタン、作る・お知らせを開く、入力欄、一覧のグループの行、「仲間を誘う」、お知らせの項目） |
| `test/legacy-names.ts`（新規） | 旧名の日本語の呼び名（api と同じ理由） |
| `App.interface-wording.test.tsx`（新規） | PG-1-07 |
| `App.group-create.test.tsx`（新規） | PG-2-20〜PG-2-23・PG-4-25 |
| `App.notifications.test.tsx`（新規） | PG-3-20〜PG-3-24・PG-4-22〜PG-4-24 |
| `App.group-detail.test.tsx`（新規） | PG-5-20〜PG-5-22・PG-4-20・PG-4-21 |
| `App.graph-groups.test.tsx`（新規） | PG-6-22・PG-6-23（と PG-6-20 の画面の部分） |
| `peer-group/form.test.ts`（新規） | PG-2-21 の純関数（文字数・目的の改行・送る前の確かめ） |
| `format/date.test.ts`（新規） | 日本時間の日付・日時（PG-3-21・PG-5-20 の前提） |
| `notifications/view.test.ts`（新規） | お知らせの表示用の形と既読にする id（PG-3-21・PG-3-22・PG-3-24・PG-4-22） |
| `graph/group-elements.test.ts`（新規） | PG-6-20（要素）とグループの名前の出し分け（graph-style.md §6.2） |
| `graph/style-groups.test.ts`（新規） | PG-6-21（形・色相・点線・太さ） |
| `graph/tokens-groups.test.ts`（新規） | PG-6-21（トークン8項目と照合の対象） |
| `graph/group-layout.test.ts`（新規） | PG-6-24（G1〜G6。§4.6.2 の手順を数え直して照らす） |
| `App.detail.test.tsx`・`detail/labels.test.ts`・`graph/view-text.test.ts`（変更） | 読み替え（§5） |

### その他
| ファイル | 内容 |
|---|---|
| `docs/sprints/sprint-2-checklist.md`（新規） | 手動14件と、実サーバー・実ブラウザでの補足、R2、デモの通し、R3 |
| `e2e/manual/label-overlap.js`（変更） | 出力に `groups`（ピアグループの点・名前の重なりの数、名前の出し分けの食い違い、所属の線の本数）を足した（PG-6-30 の数え方）。人の値は Sprint 1 と同じ数え方のまま |

## 4. 仮に決めた名前・形（仕様・画面仕様に書かれていない、または「例」と書かれているもの）
developer はこの名前・形で実装するか、変える場合はテストと合わせて報告に書いてほしい。

**api**
- `buildSeedData()` の形: `interfaces: SeedInterface[]`、`peers[].interfaces: string[]`（インターフェースの名前）、`peerGroups: { id; name; purpose; createdBy: ピア名; members: ピア名[]（加わった順。先頭が作った人）; interfaces: 名前[] }[]`、`groupInvitations: { group: グループ名; from; to; status: 'pending' | 'declined' }[]`。グループの並びは data-model §4.5 の表の順
- seed-cli の出力を作る関数: `seedSummaryLines(summary): string[]`（`packages/api/src/db/seed-report.ts`）。`seed-cli.ts` は読み込むと `main()` を実行するため、別のモジュールに分ける
- グループの `createdAt` は実際の時刻（DB の `now()` など）。`makeApp` の時計（Cookie の期限用の `now`）ではない（PG-2-01 の「要求の前後の時刻の間」）
- T2-1-03・PG-2-07 の失敗のさせ方: テストの中で `notifications` に一時的なトリガー（insert で例外）を置き、終わったら消す。実装側に差し替えの仕組みは要らない

**web**
- `detail/labels.ts`: `INTERFACE_CATEGORIES`（detail-pane.md §8 のとおり）
- `peer-group/form.ts`: `countChars(s)`、`normalizePurpose(s)`、`validateGroupForm(draft, catalog)` → `{ errors: { name; purpose; interfaces }（文言か null）, focus: 'name' | 'purpose' | 'interface-first' | 'interface-error' | 'interface-reload' | null }`。`catalog` は `'loading' | 'ok' | 'empty' | 'error'`
- `format/date.ts`: `formatJpDate(iso, now)`・`formatJpDateTime(iso, now)`。去年以前の日時は「2025年12月31日 23:00」の形にした（peer-group.md §3.7 は日付だけの形を書いている。日時の去年以前の形はそこからの推定）
- `notifications/view.ts`: `noticeView(n, now)` → `{ badges: string[]; kindLabel; time; text; sub: string | null; actions: boolean; status: string | null; groupButton: string | null }`、`idsToMarkRead(list)` → `string[][]`（100件ずつ）。知らない種類の未読も既読にする（「返事待ちの誘い以外」のため）
- `graph/group-elements.ts` の `toGroupElements`、`graph/group-layout.ts` の `groupPositions`・`labelWidth`（graph-style.md §2.1・§4.6.2 の例のとおり）。スタイルのセレクタは `node[?isGroup]`・`edge[?isMembership]`
- 画面の要素（画面仕様の要素・クラス名のとおり。テストが頼るもの）: ヘッダーの `.app-header` の中のボタン「お知らせ」（読み上げの名前が「お知らせ」で始まる）・「ピアグループを作る」、`.count-badge`（`aria-hidden="true"`）、お知らせの `li.notice`・`.notice__status`（フォーカスの移り先）、「仲間を誘う」の `details.invite`、誘える人の行 `button.peer-option`、一覧のグループの行 `button[data-kind="group"]`、種類の印 `.kind-badge`、目的 `.group-purpose`、インターフェースの `dl.interface-groups`、詳細の「作ったとき」の `<dl>` の項目名「作った人」「作った日」、作るの入力欄のラベル「名前（40文字まで）」「目的・志（200文字まで。改行できます）」、`fieldset` の `legend`「インターフェース（1〜10個）」と入れ子の「思い」「技術」「活動」

## 5. 読み替えた Sprint 0・1 のテスト（値は変えず名前だけ。sprint-2.md の受入条件の冒頭）
| 受入条件 | ファイル | 読み替え |
|---|---|---|
| S1-1-02・S1-1-03・S1-1-09 | api `routes/session.test.ts` | `Me` の期待値に `unreadNotificationCount: 0`（G にお知らせは無い） |
| S1-2-01・S1-2-07・S1-2-09 | api `routes/network.test.ts` | `tags` → `interfaces`、最上位の項目に `groups`・`memberships`（G では空配列） |
| S1-3-01 | api `routes/peer-detail.test.ts` | `tags` → `interfaces` |
| S0-1-07・S0-4-04・S0-4-05・S0-4-23・S0-4-27・S0-4-28 | api `db/schema.test.ts` | テーブル名・列名・schema の公開名。S0-1-07 は「業務5テーブル」→「業務10テーブル」（data-model §0） |
| S0-4-06・07・13・14・19・24・26 | api `db/seed-data.test.ts` | `tags` → `interfaces`、文言の「タグ」→「インターフェース」 |
| S0-4-15・S0-4-16 | api `db/seed.test.ts` | SeedSummary の `tags`・`peerTags` → `interfaces`・`peerInterfaces`、テーブル名 |
| S0-3-11 | api `test/db.test.ts` | reset の対象を5テーブルから10テーブルに（data-model §3 の reset の決まり） |
| S1-2-20 | api `domain/similarity.test.ts` | テスト名・コメントの「タグ」 |
| S1-3-20・S1-3-22 | web `App.detail.test.tsx` | 「タグは未登録です」→「インターフェースは未登録です」 |
| S1-3-20 | web `detail/labels.test.ts` | `TAG_CATEGORIES` → `INTERFACE_CATEGORIES` |
| S1-2-27 | web `graph/view-text.test.ts` | network の入力を 0.3.0 の形に |
| （Sprint 1 の画面のテスト全部） | web `test/fixtures.ts` | 応答の形を 0.3.0 に（文言の読み替えは不要。graph.md「groups が空なら Sprint 1 と同じ」） |

## 6. 仕様について気づいたこと（テストでの判断と、architect・ui-designer への提案）
1. **PG-5-04 の「P の id を大文字にしたもの」は空振りになる**: G+ の固定の id（`30000000-…-000000000003`）は数字だけで、大文字にしても変わらない。テストでは受入条件のとおり確かめたうえで、a〜f を含む id のグループで大文字の確かめを別に足した。受入条件か G+ の id の見直しを提案（G の `G_IDS` は「a〜f を含める」と決めている）
2. **PG-1-06 の除外の一覧に足してほしいもの**: (1) 旧名が残っていないことを確かめるテストのための `packages/api/src/test/legacy-names.ts`・`packages/web/src/test/legacy-names.ts`（旧名を書くテストはここだけにした）(2) DOM の `tagName`（「別の語の一部」に入るが、例が `stage` だけなので明記を提案）。確認手順書 C2-106 には除外として書いた
3. **PG-2-01 の `createdAt`**: 「要求の前後の時刻の間」は実際の時刻を意味するので、テストは `Date.now()` で挟んだ（DB とテストのコンテナは同じホストの時計）。`makeApp` の時計（Cookie の期限）を使うと失敗する。developer への申し送り
4. **お知らせの日時の去年以前の形**: §4 のとおり推定した。ui-designer の確認を提案
5. **デモの順**: D-2（作る）の後に D-3（別のピアのお知らせ）を見せると、D-4 の誘いのためにもう一度 山田 太郎 でログインし直すことになる。確認手順書の「6. デモの通し」では、作った直後に誘ってから別のピアに切り替える順を提案として書いた（本番の順はオーケストレーターが決める）
6. **PG-6-24 の確かめ方**: graph-style.md §4.6.2 の手順（候補・輪をまたがない・間 4・並び）をテストの中で数え直し、実装の位置が「一番よい候補」と一致するかを全キャンバスで確かめる形にした（G5 と §4.6.3 を同じ道具で確かめる）。G2（重ならない）を期待値にするのは §9.2 のとおり PC 869×465・870×458 だけ。ほかのキャンバスの重なりの数は、実装後の検証（モードB）で数えて報告する
7. **PG-4-09 の大きな本文**: テストは `app.request` で送る（ネットワークを通らない）ので、サーバーが本文を読まずに応答しても送り手は不安定にならない。大きさは 64KB にした。実サーバーでの確かめは確認手順書 C2-A2 の手順8
8. **作業上の注意（記録）**: このテスト設計で、ファイルを書く道具がテストの文字列の `\u200B`・`\u200D`・`\u3000`・`\u2028`・`\u2029` の書き方を見えない文字そのものに変えたことがあった（Lint の no-irregular-whitespace で見つけ、`\u` の書き方に戻した）。見えない文字を使うテストを直す時は、保存の後に `\u` の書き方のままか確かめる

## 7. developer への申し送り（テストを通すために必要なこと）
- マイグレーション `0001_*` の後、テスト用のグラフ G の投入（`test/graph-g.ts`）が新しいテーブル名で通ることが、api のほぼ全テストの前提
- `GET /me`・`POST /session` の `Me` の項目の順は `peer` → `pendingInboxCount` → `unreadNotificationCount`（Sprint 1 のテストが本文の文字列をそのまま比べているため）
- 本文の上限（`POST /peer-groups` 4096・`/invitations` 1024・`/notifications/read` 8192）はログインの確認・DB の確認より先。承認・辞退は本文を読まない
- 同時の操作のテスト（PG-4-08）は10回くり返す。グループの行のロック（data-model §2.10）と 23505 → 409 の変換が要る
- 画面のテストは Cytoscape.js の差し替え（`test/cy-registry.ts`）で、グループのノード `[?isGroup]`・所属の線 `[?isMembership]` を数え、`emit('tap')` で選ぶ

## 8. 受入条件 ↔ テストの対応表（自動 76件）
ファイルの場所は api が `packages/api/src/`、web が `packages/web/src/`。テスト名は「ストーリーID: …（受入条件ID）」の形。

### PG-1（自動6）
| ID | テスト |
|---|---|
| PG-1-01 | api `routes/peer-detail.test.ts`「PG-1 インターフェースの名前」（ちょうど9項目・旧名なし・並び・2項目）、S1-3-01 の読み替え |
| PG-1-02 | api `routes/network-groups.test.ts`「名前の変更」 |
| PG-1-03 | api `routes/interfaces.test.ts`（6件: 本文・文字コード順・401・503×2・シード30件）、`routes/auth-required.test.ts` の GET /interfaces |
| PG-1-04 | api `db/schema.test.ts`（10テーブル・旧名なし・CHECK・UNIQUE・空文字・主キー・外部キー・CASCADE） |
| PG-1-07 | web `App.interface-wording.test.tsx`（6件）、`App.detail.test.tsx` の S1-3-22、`detail/labels.test.ts`、`notifications/view.test.ts` |
| PG-1-09 | api `db/seed.test.ts`「SeedSummary の項目名と出力」（2件） |

### PG-2（自動14）
| ID | テスト |
|---|---|
| PG-2-01 | api `routes/peer-groups-create.test.ts`（9項目・並び・似ている度 1/4・GET と同じ、DB の行） |
| PG-2-02 | 同（前後の空白・中の改行） |
| PG-2-03 | 同（5件: 40/200/10・大文字・未知のプロパティ・書式文字・前後の改行とタブ） |
| PG-2-04 | 同（42通りを1件で確かめ、行が増えないこと）＋前提の確認 |
| PG-2-05 | 同（7件: 4096・4097・Cookie なし・DB 接続エラー・マイグレーション未完了・長さのヘッダー付きの 4097 と 4096） |
| PG-2-06 | 同（3件） |
| PG-2-07 | 同（トリガーで失敗 → 500・どこにも行が残らない） |
| PG-2-08 | api `db/schema-groups.test.ts`（6件） |
| PG-2-09 | api `routes/peer-groups-create.test.ts`・`db/schema-groups.test.ts` |
| PG-2-10 | api `routes/sprint2-methods.test.ts`（2件） |
| PG-2-20 | web `App.group-create.test.tsx`（構成・送る値・201 の本文で詳細・GET しない・静かな取り直しの間の文言・選び直し・作った後の図。7件） |
| PG-2-21 | web `peer-group/form.test.ts`（約28件）、`App.group-create.test.tsx`（9件） |
| PG-2-22 | web `App.group-create.test.tsx`（4件。400・503・API_UNREACHABLE・二重送信） |
| PG-2-23 | web `App.group-create.test.tsx`（3件） |

### PG-3（自動15）
| ID | テスト |
|---|---|
| PG-3-01 | api `routes/notifications.test.ts`（2件） |
| PG-3-02 | 同（1件） |
| PG-3-03 | 同（2件。新しい順・同時刻は id の昇順） |
| PG-3-04 | 同 |
| PG-3-05 | 同 |
| PG-3-06 | 同（2件） |
| PG-3-07 | 同（4件） |
| PG-3-08 | api `db/schema-groups.test.ts`（5件） |
| PG-3-09 | api `routes/notifications.test.ts`（2件）、`routes/auth-required.test.ts` の GET /notifications |
| PG-3-10 | api `routes/notifications.test.ts` |
| PG-3-20 | web `App.notifications.test.tsx`（4件。3・0・99+・ログインの応答） |
| PG-3-21 | web `App.notifications.test.tsx`（6件）、`notifications/view.test.ts`、`format/date.test.ts` |
| PG-3-22 | web `App.notifications.test.tsx`（5件。1回・0件・100件・101件・返事待ちが混ざる）、`notifications/view.test.ts` の idsToMarkRead（6件） |
| PG-3-23 | web `App.notifications.test.tsx`（4件） |
| PG-3-24 | web `App.notifications.test.tsx`、`notifications/view.test.ts`（2件） |

### PG-4（自動17）
| ID | テスト |
|---|---|
| PG-4-01 | api `routes/group-invitations.test.ts`（2件。7項目・お知らせ・DB の不変条件） |
| PG-4-02 | 同 |
| PG-4-03 | 同 |
| PG-4-04 | 同（4件） |
| PG-4-05 | 同（2件） |
| PG-4-06 | 同 |
| PG-4-07 | 同（5件） |
| PG-4-08 | 同（3件、それぞれ10回） |
| PG-4-09 | 同（5件） |
| PG-4-10 | api `db/schema-groups.test.ts`（6件） |
| PG-4-11 | api `routes/group-invitations.test.ts` |
| PG-4-20 | web `App.group-detail.test.tsx`（2件） |
| PG-4-21 | web `App.group-detail.test.tsx`（11件。一覧・送信・409 の3種・403・404×2・503・API_UNREACHABLE・絞り込み） |
| PG-4-22 | web `App.notifications.test.tsx`（3件）、`notifications/view.test.ts` |
| PG-4-23 | web `App.notifications.test.tsx`（6件） |
| PG-4-24 | web `App.notifications.test.tsx`（1件） |
| PG-4-25 | web `App.group-create.test.tsx`（1件） |

### PG-5（自動7）
| ID | テスト |
|---|---|
| PG-5-01 | api `routes/peer-groups-detail.test.ts`（2件） |
| PG-5-02 | 同 |
| PG-5-03 | 同（3件） |
| PG-5-04 | 同（6件。§6 の1） |
| PG-5-20 | web `App.group-detail.test.tsx`（6件）、`App.notifications.test.tsx` の「◯◯を見る」、`format/date.test.ts` |
| PG-5-21 | web `App.group-detail.test.tsx`（3件） |
| PG-5-22 | web `App.group-detail.test.tsx`（6件） |

### PG-6（自動12）
| ID | テスト |
|---|---|
| PG-6-01 | api `routes/network-groups.test.ts`（2件） |
| PG-6-02 | 同 |
| PG-6-03 | 同（2件） |
| PG-6-04 | 同（4件。全中心・全 depth の形と並び、固定の期待値、同じ name、同じグループ内の peer の id の順） |
| PG-6-05 | 同 |
| PG-6-06 | 同 |
| PG-6-07 | 同 |
| PG-6-20 | web `graph/group-elements.test.ts`（7件）、`App.graph-groups.test.tsx`、`App.group-create.test.tsx` の作った後の図 |
| PG-6-21 | web `graph/style-groups.test.ts`（7件）、`graph/tokens-groups.test.ts`（8件）、既存の `graph/tokens.test.ts`・`graph/style.test.ts`（T1-5-01 の照合が新しいトークン・規則も対象にする） |
| PG-6-22 | web `App.graph-groups.test.tsx`（7件） |
| PG-6-23 | web `App.graph-groups.test.tsx`（4件）、`App.group-detail.test.tsx` の図のノードを押す、`graph/group-elements.test.ts` の選んだグループの名前 |
| PG-6-24 | web `graph/group-layout.test.ts`（約34件。labelWidth・G1〜G6・6つのキャンバス）、`graph/group-elements.test.ts` の名前の出し分け（3件） |

### T2-1（自動5）
| ID | テスト |
|---|---|
| T2-1-01 | api `db/seed-data.test.ts`「ピアグループ（T2-1-01）」（7件） |
| T2-1-02 | api `db/seed.test.ts` |
| T2-1-03 | 同（2件。シード済みから・空から） |
| T2-1-04 | 同（6件。(1)〜(6)） |
| T2-1-05 | 同 |

### 手動（14件。`docs/sprints/sprint-2-checklist.md`）
PG-1-05（C2-105）、PG-1-06（C2-106）、PG-1-08（C2-108）、PG-2-30（C2-230）、PG-3-30（C2-330）、PG-4-30（C2-430）、PG-5-30（C2-530）、PG-6-30（C2-630）、PG-6-31（C2-631）、T2-1-06（C2-T16）、T2-2-01（C2-T21）、T2-2-02（C2-T22）、T2-2-03（C2-T23）、T2-3-01（C2-T31）

### 未カバー
なし

## 9. 社内フック対策の確認
- テスト・手順書・報告に、認証情報らしき値・Cookie の値・パスワード入りの接続 URL を書いていない（署名の鍵はテストの補助の既存の仮の値 `SIGN_A` を使う。DB の接続先は `TEST_DATABASE_URL` から読む既存の補助を使う）
- `.env` は読んでいない
- 誤検知されやすい綴りを、ファイル名・識別子・文書に使っていない
- 計測の途中で、コンテナの中のパスの書き方の誤り（Git Bash のパスの変換）で `packages/api/` の下に一時的な結果のファイルを作ってしまったので、消した（`git status` で残っていないことを確かめた）
