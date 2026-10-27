# Sprint 2 サイクル1 開発（api 側）の報告

- 日付: 2026-10-27
- 担当: developer（api・db・シード・shared の実装部分）。web（packages/web）は別の developer の担当で、触れていない
- 入力: `docs/sprints/sprint-2.md`、`spec/openapi.yaml` 0.3.0、`docs/design/data-model.md`（§2.7〜§2.11・§3.1・§4）、`docs/design/network.md` §10、ADR 0005・0008・0009、設計の申し送り（sprint-2-C1-design.md §9・design-fix.md §5）、テスト設計の報告（sprint-2-C1-test.md・test-fix.md）

## 1. 結論
- api のテスト **462件すべて成功**（着手時は失敗 278）。shared のテスト 7件すべて成功（着手時は失敗 1）
- api・shared とも typecheck・lint・format:check が成功
- 名前の変更（`tags`・`peer_tags` → `interfaces`・`peer_interfaces`）は、データを残す RENAME のマイグレーション `0001_interfaces_and_peer_groups.sql` で行った。開発 DB（Sprint 1 のシード済み）に当て、ピア 50・インターフェース 30・ピアのインターフェース 208 件が残ったことを確かめた後、`npm run db:seed` で Sprint 2 のシードを入れた（9項目、2回続けても同じ出力）
- ロックのテスト4件は、実装のグループの行のロック（`FOR UPDATE`）を一時的に外すと4件とも失敗することを確かめた（その後すぐ戻した）
- 作業中に、依存のインストールの印が古かったため `docker compose up` で依存の入れ直しが走って失敗し、共有の node_modules が一時的に空になった。web を止めて入れ直し、復旧済み（§6。web の developer に影響した可能性がある）

## 2. 変更したファイル

### DB・マイグレーション
| ファイル | 内容 |
|---|---|
| `packages/api/src/db/schema.ts` | `tags`・`peerTags` → `interfaces`・`peerInterfaces`（列 `interface_id`、制約・インデックスの名前も新しい名前）。`peerGroups`・`peerGroupInterfaces`・`peerGroupMembers`・`groupInvitations`・`notifications` を追加（data-model §2.7〜§2.11 の制約・部分ユニーク・インデックスすべて）。`TAG_CATEGORIES` → `INTERFACE_CATEGORIES`、`INVITATION_STATUSES`・`NOTIFICATION_KINDS` を追加 |
| `db/migrations/0001_interfaces_and_peer_groups.sql`（新規） | §3 のとおり手で書いた SQL |
| `db/migrations/meta/0001_snapshot.json`（新規）・`_journal.json` | §3 のとおり |
| `packages/api/src/db/truncate.ts` | 業務10テーブル |

### シード（T2-1）
| ファイル | 内容 |
|---|---|
| `packages/api/src/db/seed-catalog.ts` | 名前の変更（`THEME_INTERFACES`、型 `InterfaceCategory`、コメント） |
| `packages/api/src/db/seed-data.ts` | `SeedData` を `interfaces`・`peers[].interfaces`・`peerGroups`・`groupInvitations` に。ピアグループ4個（data-model §4.5 の表のまま。名前の置き換えは無し）と誘い2件。id の名前空間を定数にし、インターフェースの名前空間 `LEGACY_INTERFACE_ID_NAMESPACE` は旧名の値のまま残す（理由をコメントに。data-model §4.4。PG-1-06 で除外する1行） |
| `packages/api/src/db/seed.ts` | 1つのトランザクションで10テーブルを TRUNCATE → 投入。`SeedSummary` 9項目。日時は data-model §4.4 のとおり（グループは4〜1日前、メンバーは1時間ずつ後、作成のお知らせは既読、誘いは1時間前、辞退は30分前に返事・既読）。誘いの id はアプリで `randomUUID()` で決め、お知らせはその誘いの行と同じ値から作る |
| `packages/api/src/db/seed-report.ts`（新規） | `seedSummaryLines(summary)`（9項目の日本語の行。テストが仮に決めた名前・置き場所のまま） |
| `packages/api/src/db/seed-cli.ts` | 出力を `seedSummaryLines` で作る |

### API
| ファイル | 内容 |
|---|---|
| `packages/api/src/app.ts` | 新しいルート4つを登録 |
| `packages/api/src/routes/interfaces.ts`（新規） | `GET /interfaces` |
| `packages/api/src/routes/peer-groups.ts`（新規） | `POST /peer-groups`（上限 4096）・`GET /peer-groups/{id}`・`POST /peer-groups/{id}/invitations`（上限 1024） |
| `packages/api/src/routes/group-invitations.ts`（新規） | `POST /group-invitations/{id}/accept`・`/decline`（本文を読まない） |
| `packages/api/src/routes/notifications.ts`（新規） | `GET /notifications`・`POST /notifications/read`（上限 8192） |
| `packages/api/src/routes/session.ts` | `Me` に `unreadNotificationCount`（項目の順は peer → pendingInboxCount → unreadNotificationCount） |
| `packages/api/src/http/read-body-first.ts`（新規） | 本文をログインの確認より前に読むミドルウェア（ADR 0005 の申し送り）。ルートの定義でログインの確認より前に付ける |
| `packages/api/src/domain/peer-group-input.ts`（新規） | `POST /peer-groups` の本文の検証（前後の空白を除いた後で、コードポイントの文字数・制御文字 `\p{Cc}`・U+2028/2029・対になっていないサロゲート・見える文字 `[^\s\p{Cf}]` が1つ以上・id の重複と大小文字） |
| `packages/api/src/validation.ts` | JSON の本文の解析を `parseJsonBody` に共通化（`application/json` 以外・壊れた JSON は 400）。誘い・既読の本文の検証、パスの id の `parseUuid` |
| `packages/api/src/services/peer-groups.ts`（新規） | 作成（1トランザクション: 既存のインターフェースの確かめ → グループ → 作った人のメンバー → インターフェース → 作った人以外の全ピアへのお知らせ → 同じトランザクションで詳細を読む）と詳細（`memberCount` は `members` の件数） |
| `packages/api/src/services/invitations.ts`（新規） | 誘い（グループの行を `FOR UPDATE` → メンバーか → 相手の存在 → 自分 → 既にメンバー → 返事待ち → insert、23505 + `group_invitations_pending_uq` → 409）。承認・辞退（誘いの行をロックなしで読む → 自分宛か → グループの行を `FOR UPDATE` → `status='pending'` を条件に更新 → 承認ならメンバーを `ON CONFLICT DO NOTHING` で追加 → その誘いのお知らせを既読） |
| `packages/api/src/services/notifications.ts`（新規） | 一覧（1回の問い合わせ、新しい順 → id の昇順、`unreadCount` は同じ読み取りから数える）と既読 |
| `packages/api/src/services/network.ts` | `groups`・`memberships`（所属はノードの id で絞って1回、グループの名前・全体の人数で1回、グループのインターフェースで1回）。ホップ・degree は今までどおりピア同士だけ |
| `packages/api/src/services/peer-detail.ts` | `interfaces` |
| `packages/api/src/repo/interfaces.ts`（新規） | 一覧・存在の数・ピア／グループのインターフェースをまとめて読む・持ち主ごとに分ける |
| `packages/api/src/repo/peer-groups.ts`（新規） | グループ・ロック・メンバー・所属・名前と人数 |
| `packages/api/src/repo/executor.ts`（新規） | DB 本体とトランザクションのどちらでも使える問い合わせ口の型 |
| `packages/api/src/repo/peers.ts` | 旧名の処理を外し（`repo/interfaces.ts` へ）、`unreadNotificationCount` を追加 |
| `packages/api/src/repo/sql-helpers.ts` | `isoUtc`（日時を ISO 8601 の UTC の文字列にする。§5-1） |
| `packages/api/src/domain/similarity.ts` | コメントと変数名だけ |

### T2-2・shared
| ファイル | 内容 |
|---|---|
| `packages/api/src/db/connection-error.ts`（新規） | `isConnectionError` をここに移した（§4） |
| `packages/api/src/db/migrate.ts` | 判定を外し、`connection-error.ts` から再び公開する1行だけ残す |
| `packages/api/src/error-response.ts`・`db/migrate-on-startup.ts` | 読み込み元を `connection-error.ts` に |
| `packages/shared/src/index.ts` | `Tag`・`TagCategory` を削除し `Interface`・`InterfaceCategory`・`InterfaceItem`・`InterfaceCatalog` に。Sprint 2 の型（`NetworkGroup`・`NetworkMembership`・`PeerGroupSummary`・`PeerGroupRelationToMe`・`PeerGroupDetail`・`CreatePeerGroupRequest`・`CreateGroupInvitationRequest`・`InvitationStatus`・`GroupInvitation`・`InvitationRef`・`NotificationKind`・`Notification`・`NotificationList`・`MarkNotificationsReadRequest`・`UnreadNotificationCount`）を追加。`ERROR_CODES`・`ERROR_MESSAGES` に7つのコード |

- `.env.example`・Docker 構成・`package.json` は変えていない（新しい環境変数・依存は無い）
- テスト・仕様は変えていない

## 3. マイグレーションの作り方（data-model §3.1 の3。コードレビューの対象）
1. `docker compose stop api` で api を止めてから `schema.ts` を直した（開発 DB に下書きを当てないため。§3.1 の4）
2. 端末なしの通常の生成（`docker compose run --rm -T --no-deps api npm run db:generate`）は「Interactive prompts require a TTY terminal」で止まった（改名の問い合わせ）
3. `drizzle-kit generate --custom --name interfaces_and_peer_groups` で `0001_*` を作った。ただし drizzle-kit 0.31.11 の `--custom` は **前のスナップショットをそのまま写す**（今の `schema.ts` から作らない）ことが分かった（`0001_snapshot.json` に旧名のテーブルが残っていた）。そこで、同じ `schema.ts` を空の出力先で生成したスナップショット（全部 CREATE の形）を取り、`id`・`prevId` だけを `--custom` が作った値に置き換えて `0001_snapshot.json` にした。ずれ検知のテスト（T1-4-01）がこれで通ることを確かめた
4. SQL は手で書いた:
   - 前半（手書き）: `ALTER TABLE ... RENAME TO`（2テーブル）、`RENAME COLUMN tag_id TO interface_id`、制約の名前の変更（主キー `tags_pkey` → `interfaces_pkey`、UNIQUE・CHECK 2つ、`peer_interfaces` の主キー・外部キー2つ）、`ALTER INDEX` でインデックスの名前の変更。制約の DROP と ADD は使っていない
   - 後半: 新しい5テーブルの CREATE・外部キー・インデックス。同じ `schema.ts` から空の状態で生成した SQL の該当部分をそのまま使った（部分ユニーク `group_invitations_pending_uq`・`notifications_group_created_uq`、未読の部分インデックスは drizzle が意図どおり生成したので手直しは無い）
5. 完了の条件: (a) `DROP` を含まない (b) T1-4-01 成功 (c) `scb_test`（0000 適用済みの DB に 0001 を当てた）で PG-1-04・PG-2-08・PG-3-08・PG-4-10 成功 (d) PG-1-05 は手動（tester）。参考として、開発 DB を `CREATE DATABASE scb_probe TEMPLATE scb` で写した DB に `db:migrate` を当て、件数（50・30・208）とピア名×インターフェース名の組の要約値が改名の前後で同じこと、制約・インデックスの名前、10テーブルを確かめ、写しは消した
6. 条件を満たしてから api を起動し、開発 DB に 0001 が1回だけ当たった（`__drizzle_migrations` が2行）

## 4. T2-2 の決定
| ID | 結果 |
|---|---|
| T2-2-01「APIに接続できません」 | 定数は `packages/web/src` にしか無い（shared には無い）。web の担当のため触れていない |
| T2-2-02 `isConnectionError` | 置き場所を `packages/api/src/db/connection-error.ts` にした。理由: 起動時のマイグレーションの再試行と、業務 API の 503 への変換の両方が使う共通の知識で、マイグレーションのファイルに置くと片方を直すつもりでもう片方の動きを変えてしまうため（C3 コードレビューの提案のとおり）。`db/migrate.ts` からも再び公開して、Sprint 0 のテスト（`migrate.test.ts` が `./migrate` から読む）を変えずに通した。`function isConnectionError` の定義は1か所 |
| T2-2-03 テストの補助の名前の重複 | C3 コードレビューの提案1は `read-body.test.ts` のローカル関数名で、テストのファイル（tester の担当）のため触れていない |

## 5. 実装で分かったこと・判断
1. **drizzle の `execute` は日時を文字列で返す**: node-postgres の drizzle は `timestamptz` を Date に変えず、PostgreSQL の表記（例 `2026-10-26 18:22:57.990037+00`）の文字列で返す（小さなスクリプトで確かめた）。最初は Date として `toISOString()` を呼んで詳細が 500 になった。日時は SQL の `to_char(... AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`（`isoUtc`）で `toISOString()` と同じ形にした（ミリ秒未満は切り捨て）
2. **制御文字の正規表現**: ESLint の no-control-regex に当たるため、範囲ではなく Unicode の分類 `\p{Cc}`（U+0000〜U+001F・U+007F〜U+009F とちょうど同じ）で書いた。目的は `(?!\n)` で改行だけ許す
3. **見えない文字の書き方**: ファイルを書く道具が正規表現の ` `・` ` を見えない文字そのものに変え、型チェックで「正規表現が閉じていない」になった（tester の報告 §6-8 と同じ現象）。`\u` の書き方に直し、`packages/api/src`・`packages/shared/src` に U+2028・U+2029・U+200B・U+200D の生の文字が無いことを確かめた
4. **Content-Type**: 誘い・既読の本文も `POST /session` と同じく `application/json` 以外は 400（PG-4-05 の text/plain のテストに合う。仕様には誘い・既読のメディアタイプの明記は無い。§7-1）
5. **誘いのお知らせの不変条件**: API でもシードでも、お知らせの group・actor・受け手は誘いの行（insert した行、またはアプリで決めた同じ値）から作る
6. **ロックの順**: 承認・辞退は「誘いの行をロックなしで読む → グループの行の `FOR UPDATE` → 条件付き更新」。誘いは「グループの行の `FOR UPDATE` → 確かめ → insert」。逆の順で取る処理は作っていない

## 6. 作業中に起きた環境の不具合（復旧済み）
- 現象: 開発 DB にマイグレーションを当てるため `docker compose up -d --build --wait api` を実行したところ、`deps` が `npm ci` を始めて `ENOTEMPTY: rmdir '/app/packages/web/node_modules/.vite/vitest'` で失敗し、共有の node_modules（名前付きボリューム）が空になった（`node_modules/.bin` が無い状態）
- 原因（証拠）: 依存の印 `node_modules/.deps-stamp` が無かった／一致しなかったため、`scripts/install-deps.sh` が `npm ci` に進んだ（`deps` のログ）。整形の規則（Prettier）の導入で `package.json`・`package-lock.json` が変わった後、`up` で依存を入れ直していなかったと見られる。`npm ci` が node_modules を消している途中で、動いていた web コンテナ（Vite・Vitest）が `.vite` の下に書き込んでいて削除が衝突した
- 復旧: `docker compose stop web` → `docker compose up -d --build --wait`（`deps` の `npm ci` が成功し、印が今の値になった）。api・web とも起動、`node_modules/.bin/vite`・`prettier` があることを確かめた
- 影響: 数分間、web コンテナの依存が無かった。並行している web の developer のテスト・型チェックがその間に失敗していた可能性がある（再実行で直る）
- 今後の注意（提案）: 依存を変えるコミットの後は、オーケストレーターが一度 `docker compose up -d --build --wait` を通しておくと、別の作業の `up` で依存の入れ直しが急に走らない。`install-deps.sh` の側で web を止める等の対策は、今回の変更の範囲外なので入れていない

## 7. 仕様・テストへの疑義、残課題
1. 誘い（`POST /peer-groups/{id}/invitations`）・既読（`POST /notifications/read`）の本文のメディアタイプが `application/json` に限ることは、openapi の説明に書かれていない（`POST /session` は ADR 0007 で決まっている）。実装は同じ扱いにした。architect が説明に足すかを判断してほしい
2. `@scb/shared` から `Tag`・`TagCategory` を削除した（PG-1-06）。web がまだこの名前を読んでいると web の型チェックが失敗する（今の作業ツリーでは web 側にこの読み込みは見当たらない）。web は `api/types.ts` で同じ別名を自分で作っているので、shared の新しい別名に寄せるかは web の developer に任せる
3. 日時はミリ秒まで（ミリ秒未満は切り捨て）。`Date.prototype.toISOString()` の形という仕様どおりだが、DB の値（マイクロ秒）とは一致しない
4. `git grep -n -i -E 'tag|タグ' -- packages/api/src packages/shared/src scripts`（テストのファイルと `test/legacy-names.ts` を除く）の結果は `seed-data.ts` の `LEGACY_INTERFACE_ID_NAMESPACE` の1行だけ（PG-1-06 の除外の対象）
5. 手動の受入条件のうち api に関わるもの（PG-1-05・PG-6-31・T2-1-06）は動作確認で tester が行う。参考: 実サーバーで 山田 太郎 の network depth=3 は5回の平均 13.9ms、`groups` 4件（4グループとも）・`memberships` 14本、`GET /me` の `unreadNotificationCount` 1、お知らせ4件（先頭が「まちの実証実験ラボ」の誘い）

## 8. 実行したテスト・Lint と結果
| コマンド | 結果 |
|---|---|
| `docker compose exec -T api npm test` | 31ファイル・462件すべて成功 |
| `docker compose exec -T api npm run typecheck` | 成功（誤り0） |
| `docker compose exec -T api npm run lint` | 成功（警告0） |
| `docker compose exec -T api npm run format:check` | 成功 |
| `docker compose exec -T api npm test -w @scb/shared` | 7件すべて成功（T1-2-01 のエラーコードの一致も） |
| `docker compose exec -T api npm run typecheck -w @scb/shared`・`lint`・`format:check` | すべて成功 |
| ロックを一時的に外して `npx vitest run src/routes/group-invitations.test.ts -t ロック` | 4件とも失敗（テストがロックの抜けを見つけられる）。戻した後は全件成功 |
| `docker compose exec api npm run db:seed`（2回） | どちらも9項目（ピア 50・インターフェース 30・ピアのインターフェース 208・つながり 103・申請 3・グループ 4・メンバー 14・誘い 2・お知らせ 198）、「タグ」の文字なし |

- 開発 DB を守る手順（data-model §3.1 の4）: `schema.ts` を直す前に api を止め、生成とテストは `docker compose run --rm -T --no-deps api ...` の一回限りのコンテナで行った。下書きが開発 DB に当たったことは無い。`down -v` は使っていない

## 9. 社内フック対策の確認
- コード・SQL・報告に認証情報らしき値・接続 URL の値を書いていない。写しの DB への接続は、コンテナの中で `DATABASE_URL` の DB 名だけを置き換えて渡し、値は表示していない
- `.env` は読んでいない。誤検知されやすい綴りをファイル名・識別子に使っていない
