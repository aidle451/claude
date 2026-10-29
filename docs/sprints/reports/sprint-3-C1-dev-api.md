# Sprint 3 サイクル1 開発（api・shared の側）報告（developer）

- 対象: `spec/openapi.yaml` 0.4.0、`docs/design/data-model.md`（§2.4・§2.7・§2.10〜§2.16・§3.3・§4）、`docs/design/network.md` §3・§11、ADR 0009・0010、受入条件（`docs/sprints/sprint-3.md`）
- `packages/web/` は触っていない。T3-3（vite の中継）は今回の対象外

## 1. 結果の要約

| コマンド | 結果 |
|---|---|
| `docker compose exec -T api npm test` | テスト 638 件中 **637 成功・1 失敗**（2回続けて実行し同じ結果。失敗の1件は §4 の 1。テストが新しい仕様と食い違う） |
| `docker compose exec -T api npm test -w @scb/shared` | 8 件すべて成功 |
| api・shared の `typecheck` | 成功（エラー 0） |
| api・shared の `lint` | 成功（警告 0） |
| api・shared の `format:check` | 成功（`format` で新しいファイルを整形した後） |
| web の `typecheck`（参考） | 型の誤り **35 件**（実装前の web のテスト 22 件、`src/notifications/view.ts` 9 件、`src/screens/NoticesView.tsx` 7 件。どれも `Notification` が種類ごとの形になった・web の新しいモジュールが無いことによる。web の開発で直る見込み） |

- テスト設計の時点（失敗 162）から 161 件が成功に変わった。Sprint 0〜2 のテストは劣化なし

## 2. 手順と確かめたこと

1. 型の再生成（`gen:types`）→ `packages/shared/src/openapi.d.ts`
2. **名前の一意の式のインデックスが作れることを最初に確かめた**: `scb_test` で一時の表に `CREATE UNIQUE INDEX ... ((lower(regexp_replace(normalize(name, NFKC), ' {2,}', ' ', 'g'))))` を作り、「ＡＢＣ　 会」と「abc 会」の2行目が 23505 になることを確かめた（トランザクションを戻して後片付け）。DB の文字コードは UTF8。data-model §2.7 の代わりの案（`name_key` 列）は不要
3. **開発 DB を守る**: `schema.ts` を直す前に `docker compose stop api`。生成・テストは一回限りのコンテナ（`docker compose run --rm -T [--no-deps] api ...`）で行い、完了の条件を満たしてから `docker compose up -d --build --wait` で起動した。下書きは開発 DB に当たっていない（起動の前の適用履歴は2件、起動の後に3件）
4. マイグレーション `0002_connections_and_requests.sql`（§3 の表）
5. 開発 DB への適用: 起動の前に、開発 DB に同じ名前（比べ方は §2.7）のグループが無いことを確かめた（0件）。起動で `0002` が1回だけ当たり、返事待ちの申請3件に `connection_request` のお知らせ（未読）が入った。その後 `db:seed` で入れ直した（お知らせ 202 件）
6. 実際の API での確かめ（その回だけの確認スクリプト。Cookie の値は表示しない）: 山田 太郎の未読 4／山田 → 佐藤 花子の申請 201 pending・詳細の `pendingRequest` が outgoing・取り消し 200／再申請 → 佐藤 花子が承認 200 accepted／佐藤 花子 → 防災テックの会（4人）: 1人目・2人目の賛成で pending（1/3・2/3）、3人目で accepted、図の `groupConnections` 1 本・防災テックの会の `degree` 1／防災テックの会 → まちの実証実験ラボ 201 stage from（1/3）。確かめの後に `db:seed` でデモの状態に戻した。api のログにエラーなし

## 3. マイグレーション `0002` の作り方（コードレビューの対象）

- `docker compose run --rm -T --no-deps api npx drizzle-kit generate --name connections_and_requests` の通常の生成で、対話に止まらずに作れた。`DROP TABLE` は無い
- 生成された SQL に、次の3か所だけを手で足した（ファイルの中に「手で書いた」と書いてある）
  1. 名前の一意のインデックスを作る直前: 同じ名前の組ごとに、作った日時の古い順（同じなら id の文字列順 `COLLATE "C"`）で2つ目以降に「（番号）」を付ける。40文字を超える時は `left(name, 40 - char_length('（n）'))` で末尾を削る（§3.3 の4）
  2. 末尾: 返事待ちのピアどうしの申請ごとに `connection_request` のお知らせを1行（受け取る人 = to、きっかけの人 = from、日時は申請と同じ、未読）（§3.3 の3）
  3. 末尾: 返事待ちの誘いの既読の `group_invitation` のお知らせを未読に戻す（§3.3 の3、設計レビュー提案6）
- 冒頭に何をするマイグレーションかの説明を足した
- 完了の条件: (a) `DROP TABLE` なし (b) T1-4-01（ずれ検知）成功 (c) T3-1-03・FB2-1-05・PG-7-16 成功 (d) T3-1-04・FB2-1-06 成功 (e) T3-1-05（手動）は §2 の5で開発 DB に当てた（手順書の確かめは tester）

## 4. 仕様・テストへの疑義（テストは変えていない）

1. **`routes/network-groups.test.ts` の「PG-6: 同じ name の2グループ（DB に直接入れる。id の大きい方を先に入れる）は id の文字列順（PG-6-04）」が失敗する**。テストが DB に同じ名前「同名」のグループを2つ直接入れるが、Sprint 3 の名前の一意のインデックス `peer_groups_name_key_uq`（FB2-1-05）で2つ目の insert が 23505 になる。仕様（data-model §2.7）どおりの振る舞いで、実装では直せない。tester に読み替え（または削除）を依頼したい。`sprint-3.md` の読み替えの表にも PG-6-04 の「同じ name」の確かめは載っていない（architect に表への追記を依頼したい）
   - 案: 同じ name が作れなくなったので、並びの「name が同じなら id の順」は DB では起こらない。COLLATE "C" で同じに並ぶ別の名前は無い（バイトが同じなら同じ名前）ため、この確かめはテストから外してよい見込み
2. （報告のみ）シードの返事待ちの申請3件の `created_at` は data-model §4 に決まりが無かったので、シードを入れた時刻の 30分前・20分前・10分前（誘いの1時間前より後、互いに異なる）にした。お知らせの並びを決まった順にするため。§4.4 の「日時」に足すなら architect へ

## 5. 実装の要点

- **ロック**（data-model §2.16）: `repo/locks.ts` の `lockEnds` が、両端の行（`peers`・`peer_groups`）を表をまたいで id の文字列の小さい方から `FOR NO KEY UPDATE` で取る。ピアどうしの申請・返事・取り消し、接続の申請・賛否・取り消しのすべてがトランザクションの最初にこれを呼び、確かめ・判定・書き込みをロックの中で行う。賛否・取り消しは「申請の行を読む（ロックなし）→ 両端をロック → 申請の行を読み直す」で、ロックの前に読んだ段階・状態は使わない
- **誘い・誘いの返事のグループの行のロックを `FOR UPDATE` から `FOR NO KEY UPDATE` に変えた**（data-model §2.10 で developer が決めてよいとされた点）。接続の申請の操作と同じ強さにそろえ、外部キーの確かめの `FOR KEY SHARE` と衝突しないようにした。Sprint 2 の誘いのロックのテスト（PG-4-08 ほか）はそのまま成功
- **23505 の最後の守り**: `error-chain.ts` に `isUniqueViolation(err, 制約名)` を足し、申請の部分ユニーク2つ → 409 `REQUEST_ALREADY_PENDING`、名前の一意 → 409 `PEER_GROUP_NAME_TAKEN`、誘いの部分ユニーク → 409 `INVITATION_ALREADY_PENDING`（誘いの既存の判定もこれに寄せた）
- **名前の比べ方は1か所**: `db/schema.ts` の `groupNameKey(SQL)` をインデックスの式と作成の前の確かめ（409）の両方で使う（アプリ側に別の比べ方を持たない。data-model §2.7）。確かめは入力の検証（存在しないインターフェースの 400 を含む）の後
- **お知らせの `actionRequired`**: `repo/notifications.ts` の `ACTION_REQUIRED`（SQL の式1つ）を、一覧の `actionRequired` と `POST /notifications/read` の「既読にしない」判定の両方で使い、食い違わないようにした。返事・段階の進み・成立・不成立・取り消しの時は同じトランザクションで該当のお知らせを既読にする
- **接続の申請の応答の形**: `repo/group-requests.ts` の `groupRequestRows(viewer, where)` が `GroupConnectionRequest` の JSON を SQL で作る。API の応答・グループの詳細の `connectionRequests`・お知らせの `groupRequest`（一覧は1回の問い合わせの中で LATERAL で結び付ける）で同じものを使う。`votes` は読む人から見た形（人数・賛否は都度数える）
- **過半数**: `domain/connection-rules.ts` の `isMajority(count, size)`（`count × 2 > size`）。判定は賛否を1行入れた直後だけ、両端のロックを持ったまま人数を数える。グループから申請した時は申請した人の賛成を同時に1行入れて判定する（1人のグループはその場で `to`）
- **誘いの承認**（data-model §2.10）: 「pending を条件にした更新」→ 返事待ちの接続の申請の確かめ（409 `PENDING_REQUEST_WITH_GROUP`。例外を投げてトランザクションを戻す）→ メンバーの insert → 誘いのお知らせを既読 → 誘った人へ `group_invitation_accepted`／`_declined` → 加わった時だけ、このグループの側の返事待ちの申請のお知らせ（`INSERT ... SELECT`）。誘う時も「返事待ちの誘い」の後に同じ確かめ
- **多さ**: `sql-helpers.ts` の `degreeOf` にピアとピアグループの接続の数を足した。グループの多さは `groupDegreeOf`
- **network**: グループの一覧を「所属」と「接続」の行（ノードの id で絞って読んだもの）から作り、グループどうしの線は両端がともにその一覧にあるものだけ。問い合わせは定数回
- **入力の検証**: 名前・目的・メッセージの文字の決まりを `domain/text-rules.ts` にまとめ、ピアグループの検証（`peer-group-input.ts`）と申請の検証（`request-input.ts`）で共通にした（振る舞いは変えていない）
- **シード**: 業務14テーブルを TRUNCATE、辞退済みの誘いの `group_invitation_declined`（中村 健太宛・既読）と返事待ちの申請3件の `connection_request`（山田 太郎宛・未読）を足して 202 件。接続・接続の申請・賛否は入れない
- **テスト用の reset**（`src/test/db.ts`）: オーケストレーターの指示（テスト設計レビュー提案14）で「まだ無い表を飛ばす」処理を外し、14表を名前で明示して全部消す形に戻した。外した後も全テストが成功（db.test.ts の S0-3-11 を含む）

## 6. 変更したファイル

新規
- `db/migrations/0002_connections_and_requests.sql`、`db/migrations/meta/0002_snapshot.json`
- `packages/api/src/domain/text-rules.ts`（文字の決まり）、`domain/request-input.ts`（申請の入力の検証）、`domain/connection-rules.ts`（組の並べ替え・過半数）
- `packages/api/src/repo/locks.ts`（両端のロック）、`repo/connection-requests.ts`（ピアどうしの申請の読み書き）、`repo/group-requests.ts`（接続の申請の応答の形）、`repo/notifications.ts`（お知らせの書き込み・`actionRequired` の式）
- `packages/api/src/services/connection-requests.ts`、`services/group-requests.ts`
- `packages/api/src/routes/connection-requests.ts`（ピアどうし・接続の申請の8パス）

変更
- `db/migrations/meta/_journal.json`（生成）
- `packages/api/src/db/schema.ts`（お知らせの列・制約、4テーブル、名前の一意、`groupNameKey`）
- `packages/api/src/db/seed.ts`、`db/truncate.ts`（14テーブル・お知らせ 202 件）
- `packages/api/src/app.ts`（ルートの登録）、`error-chain.ts`（`isUniqueViolation`）
- `packages/api/src/domain/peer-group-input.ts`（文字の決まりを共通に）
- `packages/api/src/repo/peer-groups.ts`（`FOR NO KEY UPDATE`、所属グループ・返事待ちの誘い・接続の読み出し、グループの多さ）、`repo/sql-helpers.ts`（多さ）
- `packages/api/src/services/invitations.ts`、`services/network.ts`、`services/notifications.ts`、`services/peer-detail.ts`、`services/peer-groups.ts`
- `packages/api/src/test/db.ts`（reset の「まだ無い表を飛ばす」を外した。オーケストレーターの指示）
- `packages/shared/src/openapi.d.ts`（再生成）、`packages/shared/src/index.ts`（エラーコード9つと文言、Sprint 3 の型の別名）

## 7. 残課題・申し送り

- §4 の 1（PG-6-04 の同じ name のテスト）は tester・architect の判断待ち。これが直れば api の全件が成功する
- web の型の誤り 35 件は web の開発で直す（`Notification` の oneOf、`PeerDetail.groups`、`PeerGroupDetail` の新しい項目などの読み方）
- 作業中の気づき: Write の道具で正規表現の `\u2028`・`\u2029` を書くと、エスケープではなく実際の行区切りの文字としてファイルに入り、型チェックで見つかった（直した）。今後同じ文字を含むファイルを書く時の注意として残す
- コードレビューの観点として: ロックの位置（確かめをロックの前に動かすとテストが落ちることは tester のテストで担保されている）、`ACTION_REQUIRED` の式と各操作の既読の付け方の対応、マイグレーションの手書きの3か所
