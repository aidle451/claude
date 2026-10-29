# Sprint 3 サイクル1 テスト設計（モードA）— api・shared の側

- 担当: tester（api・shared）。web の側は別の tester（`packages/web/` は触っていない）
- 対象: `docs/sprints/sprint-3.md` の受入条件のうち、API・DB・マイグレーション・シード・お知らせ・過半数・ロック・名前の一意・T3-1 に当たる自動のもの（と shared のエラーコード）
- 仕様: `spec/openapi.yaml` 0.4.0、`docs/design/data-model.md`（§2.4・§2.7・§2.10・§2.11〜§2.16・§3.3・§4）、`docs/design/network.md` §3・§11、ADR 0009・0010、設計の報告の申し送り（PG-7-13 は小さな場面に分けた、PG-7-23 のトリガーは申請を作った後に置いた、PG-3-24 の例の値・PG-7-24 を足した）
- 型の再生成（`gen:types`）はしていない（developer の工程。shared の S0-2 は再生成まで失敗する）

## 1. 実行コマンドと結果

| コマンド | 結果 |
|---|---|
| `docker compose exec -T api npm test` | テストファイル 41（失敗 19・成功 22）、テスト 630（**失敗 154**・成功 476） |
| `docker compose exec -T api npm test -w @scb/shared` | テストファイル 2（失敗 2）、テスト 8（**失敗 3**・成功 5） |
| `docker compose exec -T api npm run typecheck` | 成功（エラー 0） |
| `docker compose exec -T api npm run lint` | 成功（警告 0） |
| `docker compose exec -T api npm run format` → `format:check` | 新しいファイルを整形。確かめは成功 |

- 失敗はすべて「Sprint 3 の実装・マイグレーション・型の再生成が無い」ことによる（下の 2.）。Sprint 0〜2 のテストのうち読み替えていないものは全部成功のまま（劣化なし）
- 実装の前でも成功するテスト（意図どおり）: FB2-1-02 の「別の名前は 201」、FB2-1-03 の確かめる順序（今の実装でも同じ応答になる。重複の確かめを入力の検証より前に置く誤りを見つける役）、sprint2-methods（足した3つのパスは今も 404）

## 2. 失敗したテストと要因の推定

| ファイル | 失敗/件数 | 要因 |
|---|---|---|
| `routes/connection-requests.test.ts`（新規） | 38/38 | `POST /connection-requests`・`accept|decline|cancel` が無い（404）。お知らせの列 `connection_request_id`、`pendingRequest` が無い |
| `routes/group-connection-requests.test.ts`（新規） | 38/38 | `/group-connection-requests` 一式と4テーブルが無い |
| `routes/group-connection-members.test.ts`（新規） | 19/19 | 同上、誘いの承認の 409 `PENDING_REQUEST_WITH_GROUP`・加わった人へのお知らせが無い |
| `routes/notifications-kinds.test.ts`（新規） | 10/10 | `actionRequired`・種類ごとの形・結果のお知らせ（FB2-3）・返事が要るものを既読にしない、が無い |
| `routes/peer-groups-name.test.ts`（新規） | 3/5 | 名前の重複の 409 が無い（成功の2件は 1. のとおり） |
| `routes/peer-groups-pending.test.ts`（新規） | 5/5 | `pendingInvitations`・`connectionRequests`・`connected`・`PeerDetail.groups` が無い。FB2-5 の2つ目は `peer_group_connections` の表が無い |
| `routes/network-connections.test.ts`（新規） | 4/4 | 接続の2表と `groupConnections`・`groupGroupConnections`・`groups[].degree` が無い |
| `db/schema-sprint3.test.ts`（新規） | 11/11 | `0002` のマイグレーション（列・CHECK・一意・4テーブル・`peer_groups_name_key_uq`）が無い |
| `db/migrate-sprint3.test.ts`（新規） | 3/3 | `0002` が無い（「0002 が適用されていない」で止まる） |
| `db/seed.test.ts` | 7/19 | 14テーブルの行数（新しい表が無い）、お知らせ 202件・山田 太郎の未読4件・FB2-3-04 の `group_invitation_declined` がシードに無い |
| `test/db.test.ts` | 3/20 | 14テーブルがそろっていない（S0-3-11 の読み替え）、シードの TRUNCATE の対象（`db/truncate.ts`）が10テーブルのまま |
| 読み替えた既存テスト（network・network-groups・peer-detail・peer-groups-detail・peer-groups-create・notifications・group-invitations・schema-groups） | 計13 | 応答の項目の追加（3.）と、名前の一意・結果のお知らせが無い |
| shared `constants.test.ts` | 2/5 | `ERROR_CODES`・`ERROR_MESSAGES` に Sprint 3 の9コードが無い |
| shared `openapi.test.ts` | 1/3 | `openapi.d.ts` が 0.4.0 から再生成されていない |

## 3. 読み替え・置き換えた既存テスト（sprint-3.md「Sprint 0〜2 の受入条件の読み替え」）

| ファイル | テスト（受入条件） | 直した内容 |
|---|---|---|
| `routes/peer-detail.test.ts` | S1-3-01 ほか2か所 | 9項目 → 10項目（`groups`）、`relationToMe` 3 → 4項目（`pendingRequest`） |
| `routes/network.test.ts` | S1-2-01 | 最上位 6 → 8項目 |
| `routes/network-groups.test.ts` | PG-1-02・PG-6-01 | 最上位 6 → 8項目、`groups` の要素 4 → 5項目（`degree`、G+ では 0）。PG-6-04 は G+ で同じ結果のためそのまま |
| `routes/peer-groups-detail.test.ts` | PG-5-01・PG-5-02 | 9 → 11項目、`relationToMe` に `connected` |
| `routes/peer-groups-create.test.ts` | PG-2-01・**PG-2-09（置き換え）** | 9 → 11項目・`connected` false。PG-2-09 は「2回目は 409 `PEER_GROUP_NAME_TAKEN`」に置き換え |
| `routes/notifications.test.ts` | PG-3-01 | 7項目は `actionRequired` 付きで `invitation` が無い |
| `routes/group-invitations.test.ts` | PG-4-01・PG-4-02 | 誘いのお知らせ 8項目（`actionRequired` true）。承認の後に A の一覧に `group_invitation_accepted` が1件（未読+1） |
| `db/schema-groups.test.ts` | PG-2-08/09・PG-3-08 | 同じ名前の2行目は 23505 に置き換え。kind の違反の例を `connection_request` → `group_left`。同じ `invitation_id` は「同じ kind で」違反 |
| `db/seed.test.ts` | T2-1-02・T2-1-03・T2-1-04 (1)(6) | お知らせ 198 → 202、10 → 14テーブル、山田 太郎の未読 1 → 4件（誘い1・申請3。問い合わせを申請のお知らせも読める形に）、(6) は `kind = 'group_invitation'` で絞る（結果のお知らせが増えたため） |
| `test/db.test.ts`・`test/db.ts` | S0-3-11 | 業務 10 → 14テーブル（消す順は data-model §3）。14表がそろっていることを確かめるテストを1件追加 |
| `routes/sprint2-methods.test.ts` | PG-2-10 | 新しいパスの3つの組（`GET /connection-requests`・`GET /group-connection-requests/<id>`・`GET /connection-requests/<id>/accept`）を足した（足すことにした） |
| `test/app-helpers.ts`（`MSG`） | — | Sprint 3 の9コードの文言 |
| `test/global-setup.ts` | — | 新しい一時トリガー（connections・peer_group_connections）の後片付けを足した |

- PG-3-24・PG-3-22・S1-3-20 ほかの画面の読み替えは web 側（触っていない）

## 4. テストの作りの決めごと

- **テスト用の補助** `src/test/sprint3.ts`: G3（W: B, C, D, X。id `d4000000-…-00000000000d`）、API を呼ぶ補助（申請・賛否・誘い・お知らせ）、状態の写し `stateSnapshotS3`（申請・接続・賛否・お知らせ・メンバー・誘い・グループの各行の状態。「行が増えない・状態が変わらない」の確かめ）、一時トリガー `failInsert`（`kind` を指定すると notifications のその種類の行だけを失敗させる）、行ロックの補助 `holdRows`・`rowLocked`・`within`
- **reset がまだ無い表を飛ばす**（`test/db.ts`）: 実装の前に全部の DB のテストが reset で落ちて、劣化が見えなくなるのを避けるため。14表がそろっていることは `db.test.ts` の追加の1件で確かめる（実装の後に表の書き漏れがあれば、そこで落ちる）
- **ロックの抜けを見つけるテスト**（Sprint 2 の PG-4-08 の書き方。別の接続で行を `FOR NO KEY UPDATE` で持ったまま要求を送り、300ms 待っても応答が無いこと → ロック中に状態を変えて確定 → 応答がその後の状態で決まること）。ロックを取らない実装では、すぐ応答が返るか、ロックの後の状態を反映しないので落ちる
  - S3-1: A と F の行をロック中の A→F は待ち、ロック中に F→A が入ると自動成立（201 accepted）。ロックが無いと部分ユニークで 409 になる
  - S3-1: 大きい方の id（A）の行だけをロック中に A→F を送ると、小さい方（F）の行を申請の処理がロックしている（id の小さい方から取る順の確かめ）
  - S3-2: accept・decline は2人の行のロックを待ち、ロック中に取り消されると 409 `REQUEST_NOT_PENDING`
  - PG-7: C と P の行をロック中の C→P は待ち、ロック中に C が P のメンバーになると 409 `CONNECT_OWN_GROUP`
  - PG-7: 大きい方の C（ピア）だけをロック中に C→P を送ると、小さい方の P（ピアグループ）の行がロックされている（表をまたいだ1つの順）
  - PG-7: W の行をロック中の最後の approve は待ち、ロック中に W に2人足すと、判定は6人で数えて pending（人数をロックの中で数える）
  - 部分ユニークの 23505 → 409（最後の守り）は、ロックが正しいと API からは起こせないため直接は確かめていない（Sprint 2 と同じ扱い。同時の操作の10回くり返しで偶然に当たる時だけ）
- **同時の操作**（S3-1-09・S3-2-04・FB2-1-04・PG-7-15・PG-7-24 (7)）: `Promise.all` で10回。回ごとに reset して G・G3 を入れ直す。結果の組み合わせと、終わった後の不変条件（つながり・接続の行数、返事待ちの件数、受け取る人ごとのお知らせの件数、「メンバーかつ返事待ち・接続」にならない）を確かめる
- **マイグレーションの既存データの直し**（T3-1-04・FB2-1-06）: data-model §3.3 の 6 (d) のとおり、マイグレーションのフォルダを一時的な場所に写し `_journal.json` を 0000・0001 だけにした版を、テストの中で作る一時 DB（`scb_s3mig_<pid>_<乱数>_test`。最後に消す）に当て、Sprint 2 の形のデータを入れてから `runMigrations` で全部を当てる
- **1つのトランザクション**（S3-1-11・S3-2-05・FB2-3-03・PG-7-17・PG-7-23）: 一時トリガーで、その操作の途中の insert だけを失敗させ、500 `INTERNAL_ERROR` と「何も残らない・既読にならない」を確かめる。トリガーは finally と afterEach と global-setup で必ず消す
- 秘密の値はテストに書いていない（Cookie の署名は既存の `SIGN_A`、DB の接続先は `TEST_DATABASE_URL` から）

## 5. 受入条件 ↔ テストの対応（api・shared の側の自動）

| 受入条件 | テストファイル（テスト名の末尾の ID で検索できる） |
|---|---|
| T3-1-01・T3-1-02 | `routes/notifications-kinds.test.ts` |
| T3-1-03 | `db/schema-sprint3.test.ts` |
| T3-1-04 | `db/migrate-sprint3.test.ts`（2件） |
| T3-1-05（手動） | 確認手順書 `docs/sprints/sprint-3-checklist.md` C3-T15 |
| FB2-6-01 | `routes/notifications-kinds.test.ts`（4件。接続の申請の (1)〜(3) を含む） |
| FB2-6-02 | `routes/notifications.test.ts` の PG-3-04〜PG-3-07（変えずに成功のまま） |
| FB2-3-01〜FB2-3-03 | `routes/notifications-kinds.test.ts` |
| FB2-3-04 | `db/seed.test.ts` |
| FB2-1-01〜FB2-1-04 | `routes/peer-groups-name.test.ts`（PG-2-09 の置き換えは `peer-groups-create.test.ts`） |
| FB2-1-05 | `db/schema-sprint3.test.ts` |
| FB2-1-06 | `db/migrate-sprint3.test.ts` |
| FB2-2-01・FB2-2-02 | `routes/peer-groups-pending.test.ts` |
| FB2-5-01 | `routes/peer-groups-pending.test.ts` |
| S3-1-01〜S3-1-11 | `routes/connection-requests.test.ts`（S3-1-09 は10回くり返しの2件＋ロックの2件） |
| S3-2-01〜S3-2-07 | `routes/connection-requests.test.ts`（S3-2-04 は10回くり返しの2件＋ロックの2件） |
| S3-3-01・S3-3-02 | `routes/connection-requests.test.ts` |
| PG-7-01〜PG-7-12・PG-7-14・PG-7-17・PG-7-20〜PG-7-22 | `routes/group-connection-requests.test.ts` |
| PG-7-13・PG-7-23・PG-7-24 | `routes/group-connection-members.test.ts` |
| PG-7-15 | `routes/group-connection-members.test.ts`（10回くり返しの (1)〜(4)）＋ `group-connection-requests.test.ts`（ロックの3件） |
| PG-7-16 | `db/schema-sprint3.test.ts` |
| PG-7-18・PG-7-19 | `routes/network-connections.test.ts` |
| T1-2-01（Sprint 3 の9コード） | shared `constants.test.ts`（文言の一致を1件追加） |

- 未カバー（api・shared の側）: なし。画面の自動（`-20` 番台・PG-7-30〜PG-7-38・UR3-1・T3-2-01・T3-3-01 ほか）は web 側の担当
- 手動のうち API の手順は `docs/sprints/sprint-3-checklist.md` の「1. API・DB の手順」に書いた（T3-1-05 と、自動の受入条件の実サーバーでの補足 C3-A1・C3-A2）。「2. 画面の手順」は見出しだけ置いた（web 側の tester が書く）

## 6. 仕様について気づいたこと・確認したいこと

1. FB2-1-03 (3)「名前『新しい会』に改行を足す → 400」: 末尾に足すと前後の空白として除かれて 409 になる（openapi の決まりどおり）。テストは名前の中ほどに改行を入れた（「新しい\n会」→ 400）。受入条件の文を「中ほどに」と直すとよい（architect へ）
2. PG-7-10 (4)「A が P から P へ」は PG-7-09 (4) と同じ確かめなので、PG-7-10 の側はメンバーの B で送った（同じ結果）
3. PG-7-21 の「新しい順」は、同じミリ秒にできた2件で順が決まらないことがあるため、テストで `created_at` を書き換えて確かめた（同じ時刻の id の順も足した）
4. S3-1-02 の「行が増えない」は 400 の全部のケースの前後で14の表の行数を比べた。T3-1-03 の「`actor_peer_id` が NULL は違反」は NOT NULL の 23502 で確かめた
5. 型の再生成の後、web の `Notification` の読み方が型の誤りとして出る見込み（設計の報告のとおり）。api のテストは応答の形をテストの中で宣言しているので、再生成の影響を受けない
