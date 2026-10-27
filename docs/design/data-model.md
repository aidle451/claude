# データモデル（PostgreSQL 16）

- 正本: 設計書 `docs/superpowers/specs/2026-10-24-scb-tsunagari-map-design.md` §2.3 を具体化したもの。Sprint 2 で「タグ」を「インターフェース」に改め（ADR 0008）、ピアグループ・誘い・お知らせを足した（ADR 0009）。設計書 §2.3 の `tags`・`peer_tags` は、この文書の `interfaces`・`peer_interfaces` に読み替える
- 対象: Sprint 0 で最初の5テーブルを作成した。Sprint 2 で2テーブルの名前を変え、5テーブルを足す（§3.1）
- 物理モデルである。API の応答形（論理モデル）は `spec/openapi.yaml` が正本で、列名・型をそのまま API に出さない
- Drizzle のスキーマ定義（`packages/api/src/db/schema.ts`）はこの文書に合わせる。食い違ったらこの文書を正とし、変える場合は ADR を残す
- 実装計画 `docs/superpowers/plans/2026-10-24-sprint0-kiban.md` は Sprint 0 時点の記録で、以後は更新しない（§4 の冒頭と同じ）

## 0. テーブルと Drizzle の対応・データベース
| テーブル（DB） | Drizzle のエクスポート名 | 作ったスプリント |
|---|---|---|
| peers | `peers` | 0 |
| interfaces | `interfaces` | 0（Sprint 2 で `tags` から改名） |
| peer_interfaces | `peerInterfaces` | 0（Sprint 2 で `peer_tags` から改名） |
| connection_requests | `connectionRequests` | 0 |
| connections | `connections` | 0 |
| peer_groups | `peerGroups` | 2 |
| peer_group_interfaces | `peerGroupInterfaces` | 2 |
| peer_group_members | `peerGroupMembers` | 2 |
| group_invitations | `groupInvitations` | 2 |
| notifications | `notifications` | 2 |

- TypeScript では小文字の `interface` は予約語で、変数名・引数名に使えない。1件を表す変数は `iface`・`item` などにする（`interfaces`・`Interface`・`interfaceId` は使える）

| データベース | 用途 | 接続先の環境変数 | 作成方法 |
|---|---|---|---|
| `scb` | 開発・デモ用（シード投入先） | `DATABASE_URL` | postgres イメージの `POSTGRES_DB` |
| `scb_test` | 自動テスト専用 | `TEST_DATABASE_URL` | `docker/db/init/01-create-test-db.sql`（DB ボリュームが空の初回起動時のみ実行） |

- 接続ユーザーは両 DB とも `scb`。接続 URL は `docker-compose.yml` の `environment` が `${...}` 参照から組み立てる。`.env` の `DATABASE_URL` / `TEST_DATABASE_URL` は空のままで、compose の `environment` の値が優先される（値の扱いは ADR 0006）
- 接続 URL にはパスワードを含めない（`postgres://<ユーザー>@db:5432/<DB 名>` の形）。パスワードは環境変数 `PGPASSWORD` で別に渡し、pg が読む（ADR 0006）
- テスト DB の名前は `_test` で終わる。テストのヘルパーはこれを満たさない接続先を拒否する（§3）

## 1. 共通方針
| 項目 | 方針 |
|---|---|
| 主キー | `uuid`、既定値 `gen_random_uuid()`（PG13 以降は拡張不要） |
| 日時 | `timestamptz`、既定値 `now()` |
| 文字列 | `text`。長さ制限は DB ではなく API の zod で行う（ピアグループの名前・目的は Sprint 2 で決めた。`spec/openapi.yaml` の `POST /peer-groups`）。DB では空文字の禁止だけを CHECK で持つ |
| 任意項目 | 表示用の任意文字列は `NOT NULL DEFAULT ''`（NULL と空文字の二重表現を避ける）。意味のある「未設定」がある列のみ NULL 可 |
| 外部キー | 削除時 `ON DELETE CASCADE`（MVP にピア・ピアグループの削除機能はないが、テスト・シードの後片付けを単純にするため） |
| 列挙値 | `text` + `CHECK`（PostgreSQL の enum 型は値追加のマイグレーションが重いため使わない） |
| 命名 | テーブル・列は snake_case 複数形テーブル。制約名は Drizzle の既定に従う（名前を明示しているものは本書の名前） |

## 2. テーブル定義
- 計画 Task 4 が求める制約（`interfaces.category` と `connection_requests.status` の CHECK、`connections` の `CHECK (peer_a < peer_b)`、pending の部分ユニーク、`UNIQUE (category, name)`）は必須で、`schema.test.ts` で検証する
- それ以外の制約（空文字禁止、`from_peer_id <> to_peer_id`、`status` と `responded_at` の整合）とインデックスは、設計書 §2.3 を壊さない範囲で本書が追加したもの。シードはこれらも満たす。制約は `schema.test.ts` で検証する（インデックスは検証しない）
- Sprint 2 で足した §2.7〜§2.11 の制約も `schema.test.ts` で検証する（受入条件 PG-2-08・PG-4-10・PG-3-08）

### 2.1 peers（ピア）
| 列 | 型 | NULL | 既定値 | 説明 |
|---|---|---|---|---|
| id | uuid | NOT NULL | `gen_random_uuid()` | PK |
| name | text | NOT NULL | — | 表示名（例: 山田 太郎）。姓と名は半角スペース区切り |
| affiliation | text | NOT NULL | `''` | 所属 |
| area | text | NOT NULL | `''` | 地域 |
| bio | text | NOT NULL | `''` | 自己紹介 |
| subnet | text | NOT NULL | — | サブネット名（例: 熊本ヴォルターズ）。値の集合はシードで決まる |
| created_at | timestamptz | NOT NULL | `now()` | 作成日時 |

- 制約: `CHECK (name <> '')`、`CHECK (subnet <> '')`
- インデックス: `peers_subnet_idx (subnet)`（検索の絞り込み用）
- `subnet` は将来サブネット運営機能でテーブル化しうるが、MVP は YAGNI で文字列属性とする。サブネット（所属・モノのつながり）とピアグループ（目的・志・コトのつながり。§2.7）は別のもの（バックログのユーザー要望 2026-10-26）

### 2.2 interfaces（インターフェース。Sprint 1 までの `tags`）
| 列 | 型 | NULL | 既定値 | 説明 |
|---|---|---|---|---|
| id | uuid | NOT NULL | `gen_random_uuid()` | PK |
| category | text | NOT NULL | — | `thought`（思い）/ `skill`（技術）/ `activity`（活動） |
| name | text | NOT NULL | — | インターフェースの名前 |

- 制約（名前は Sprint 2 で改名後のもの）: `interfaces_category_check`: `CHECK (category IN ('thought','skill','activity'))`、`interfaces_category_name_unique`: `UNIQUE (category, name)`、`interfaces_name_not_empty`: `CHECK (name <> '')`
- インデックス: UNIQUE 制約のインデックスで足りる
- ピアもピアグループも、この同じ表のインターフェースを持つ（似ている度をピアどうし・ピアとピアグループで同じ集合の上で計算するため。ADR 0009）

### 2.3 peer_interfaces（ピアのインターフェース。Sprint 1 までの `peer_tags`）
| 列 | 型 | NULL | 既定値 | 説明 |
|---|---|---|---|---|
| peer_id | uuid | NOT NULL | — | FK → peers.id（CASCADE） |
| interface_id | uuid | NOT NULL | — | FK → interfaces.id（CASCADE）。Sprint 1 までの `tag_id` |

- 制約: `PRIMARY KEY (peer_id, interface_id)`
- インデックス: `peer_interfaces_interface_id_idx (interface_id)`（インターフェースでの検索用。peer_id 側は PK 先頭列で賄う）

### 2.4 connection_requests（つながり申請）
| 列 | 型 | NULL | 既定値 | 説明 |
|---|---|---|---|---|
| id | uuid | NOT NULL | `gen_random_uuid()` | PK |
| from_peer_id | uuid | NOT NULL | — | 申請者。FK → peers.id（CASCADE） |
| to_peer_id | uuid | NOT NULL | — | 受け手。FK → peers.id（CASCADE） |
| message | text | NOT NULL | `''` | 申請メッセージ |
| status | text | NOT NULL | `'pending'` | 申請状態 |
| created_at | timestamptz | NOT NULL | `now()` | 申請日時 |
| responded_at | timestamptz | NULL | NULL | 承認・辞退・取消・自動成立した日時。pending の間は NULL |

- 制約:
  - `CHECK (status IN ('pending','accepted','declined','cancelled'))`
  - `CHECK (from_peer_id <> to_peer_id)`（自分宛は API で 409 とするが、DB でも防ぐ）
  - `CHECK ((status = 'pending') = (responded_at IS NULL))`（状態と応答日時の整合）
  - 部分ユニーク `connection_requests_pending_uq (LEAST(from_peer_id, to_peer_id), GREATEST(from_peer_id, to_peer_id)) WHERE status = 'pending'`（式インデックス。Drizzle で意図どおり生成できなければ、生成された SQL を手で直す。§3）
- 不変条件: **2人の間の pending 申請は、向きを問わず最大1件**。同じ向きの重複（a→b が2件）も、逆向きの並存（a→b と b→a）も DB が拒否する。pending 以外（accepted / declined / cancelled）の件数は制限しない
  - 理由: 正規の操作（設計書 §2.4）では逆向きの pending は並ばない。相互申請は後発の申請で自動成立し、両方が accepted になるため。同時に相互申請が届いた場合に両方の pending が残ると、承認時に connections の主キー違反などの不正な状態になる（設計レビュー R3 指摘6）
  - Sprint 3 への申し送り: 申請 API は、相手からの pending があれば自動成立の処理を行う。ほぼ同時の相互申請で後から insert した側がこの部分ユニークに違反した場合（SQLSTATE `23505`）は、500 にせず、相手の pending を読み直して自動成立の処理をやり直すか、409 を返す（どちらにするかは Sprint 3 の設計で決める）
- インデックス:
  - `connection_requests_to_status_idx (to_peer_id, status)`（受信一覧・未処理件数）
  - `connection_requests_from_status_idx (from_peer_id, status)`（送信一覧）
- 相互申請の自動成立時は「相手の申請」「新規申請」とも `status='accepted'`、`responded_at=now()` で記録する（設計書 §2.4）
- このテーブルはピアどうしの申請だけを扱う。ピアグループが関わる接続の申請（PG-7）は Sprint 3 で別のテーブルにする（§2.12）

### 2.5 connections（つながり、無向）
| 列 | 型 | NULL | 既定値 | 説明 |
|---|---|---|---|---|
| peer_a | uuid | NOT NULL | — | FK → peers.id（CASCADE）。2人のうち小さい方の id |
| peer_b | uuid | NOT NULL | — | FK → peers.id（CASCADE）。大きい方の id |
| created_at | timestamptz | NOT NULL | `now()` | つながった日時 |

- 制約: `PRIMARY KEY (peer_a, peer_b)`、`CHECK (peer_a < peer_b)`（uuid の比較順。自己ループも同時に禁止される）
- インデックス: `connections_peer_b_idx (peer_b)`（peer_a 側は PK 先頭列で賄う。再帰CTE・degree 集計で両方向を引くため）
- 書き込み側は必ず 2つの id を並べ替えてから保存する。並べ替えはドメイン層の関数 1か所に集約する（Sprint 3）
- アプリ側（シード・テスト・ドメイン層）で uuid を比較するときは、小文字・ハイフン付きの正規形（`xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`）にそろえてから文字列比較する。正規形どうしの文字列順は PostgreSQL の uuid 比較順と一致する
- **ピアどうしのつながりだけを持つ**。ホップ数・degree はこのテーブルだけで数える（ピアグループのメンバーであることは数えない。ADR 0009）。Sprint 3 でピアグループが関わる接続を足す時も、このテーブルの意味は変えない（§2.12）

### 2.6 保存しないもの
- 強さ（Jaccard 係数）、多さ（degree）、深さ（ホップ数）は保存せず、API が都度計算する（設計書 §2.2）。数え方の定義は `docs/design/network.md`
- ピアとピアグループの似ている度、ピアグループのメンバーの人数も保存しない（都度計算・都度数える）
- ログインの状態（セッション）も保存しない。署名付き Cookie だけで表す（ADR 0007）

### 2.7 peer_groups（ピアグループ。Sprint 2）
| 列 | 型 | NULL | 既定値 | 説明 |
|---|---|---|---|---|
| id | uuid | NOT NULL | `gen_random_uuid()` | PK |
| name | text | NOT NULL | — | 名前（前後の空白を除いた値。1〜40文字は API で確かめる） |
| purpose | text | NOT NULL | — | 目的（志）（前後の空白を除いた値。1〜200文字、改行可は API で確かめる） |
| created_by | uuid | NOT NULL | — | 作った人。FK → peers.id（CASCADE） |
| created_at | timestamptz | NOT NULL | `now()` | 作った日時 |

- 制約: `peer_groups_name_not_empty`: `CHECK (name <> '')`、`peer_groups_purpose_not_empty`: `CHECK (purpose <> '')`
- 名前の一意性は持たない（同じ名前のグループを作れる。ADR 0009）
- インデックス: なし（一覧の API が無いため。PK で引く）
- 不変条件（アプリが守る）: 作った人は必ずメンバー（§2.9 に行がある）。グループは必ずメンバー1人以上・インターフェース1件以上。どちらも作成のトランザクションで同時に作る。Sprint 2 には脱退・削除・編集が無いので崩れない

### 2.8 peer_group_interfaces（ピアグループのインターフェース。Sprint 2）
| 列 | 型 | NULL | 既定値 | 説明 |
|---|---|---|---|---|
| group_id | uuid | NOT NULL | — | FK → peer_groups.id（CASCADE） |
| interface_id | uuid | NOT NULL | — | FK → interfaces.id（CASCADE） |

- 制約: `PRIMARY KEY (group_id, interface_id)`
- インデックス: `peer_group_interfaces_interface_id_idx (interface_id)`（Sprint 4 の検索でインターフェースからグループを引く見込み。今は使わないが、`peer_interfaces` とそろえる）
- グループは「メンバーのインターフェースの寄せ集め」ではなく、独自のインターフェースを持つ（バックログの確認結果 #4）

### 2.9 peer_group_members（ピアグループのメンバー。Sprint 2）
| 列 | 型 | NULL | 既定値 | 説明 |
|---|---|---|---|---|
| group_id | uuid | NOT NULL | — | FK → peer_groups.id（CASCADE） |
| peer_id | uuid | NOT NULL | — | FK → peers.id（CASCADE） |
| joined_at | timestamptz | NOT NULL | `now()` | 加わった日時（作った人はグループの created_at と同じ値） |

- 制約: `PRIMARY KEY (group_id, peer_id)`（同じ人が同じグループに2回入らない）
- インデックス: `peer_group_members_peer_id_idx (peer_id)`（network でピアの一覧からグループを引く。group_id 側は PK 先頭列で賄う）
- 1人が複数のグループに入れる
- 行を消す操作（脱退）は Sprint 2 では作らない。Sprint 3 の過半数は「承認する時点」の行数で数える（ADR 0009）。脱退を作る時に、返事待ちの承認の扱いを決める

### 2.10 group_invitations（ピアグループへの誘い。Sprint 2）
| 列 | 型 | NULL | 既定値 | 説明 |
|---|---|---|---|---|
| id | uuid | NOT NULL | `gen_random_uuid()` | PK |
| group_id | uuid | NOT NULL | — | FK → peer_groups.id（CASCADE） |
| from_peer_id | uuid | NOT NULL | — | 誘った人（誘った時点のメンバー）。FK → peers.id（CASCADE） |
| to_peer_id | uuid | NOT NULL | — | 誘われた人。FK → peers.id（CASCADE） |
| status | text | NOT NULL | `'pending'` | `pending`（返事待ち）/ `accepted`（承認）/ `declined`（辞退） |
| created_at | timestamptz | NOT NULL | `now()` | 誘った日時 |
| responded_at | timestamptz | NULL | NULL | 承認・辞退した日時。pending の間は NULL |

- 制約:
  - `group_invitations_status_check`: `CHECK (status IN ('pending','accepted','declined'))`（取り消しは Sprint 2 では作らない。足す時は CHECK に値を足す新しいマイグレーションにする）
  - `group_invitations_not_self`: `CHECK (from_peer_id <> to_peer_id)`
  - `group_invitations_responded_at_check`: `CHECK ((status = 'pending') = (responded_at IS NULL))`
  - 部分ユニーク `group_invitations_pending_uq (group_id, to_peer_id) WHERE status = 'pending'`（1つのグループから1人への返事待ちは、誘った人を問わず最大1件）
- インデックス: `group_invitations_to_status_idx (to_peer_id, status)`（自分宛の誘い）
- API の重複確認（409 `INVITATION_ALREADY_PENDING`）と、ほぼ同時の2つの誘いで後から insert した側が部分ユニークに違反した場合（SQLSTATE `23505`、制約名 `group_invitations_pending_uq`）は、どちらも 409 `INVITATION_ALREADY_PENDING` にする（500 にしない）
- 承認は1つのトランザクションで「`status='pending'` を条件にした更新（更新した行が0なら 409 `INVITATION_NOT_PENDING`）→ メンバーの insert（既にメンバーなら何もしない。`ON CONFLICT DO NOTHING`）→ この誘いのお知らせを既読」の順に行う。辞退はメンバーの insert が無いだけで同じ
- グループの行のロック（ADR 0009。誘いと承認が重なってもメンバーに返事待ちの誘いを残さない）:
  - 誘い: トランザクションの中で、グループの存在の確認を `SELECT ... FROM peer_groups WHERE id = $1 FOR UPDATE` で行い、そのロックを持ったまま「誘う人がメンバーか → 相手の存在 → 既にメンバーか → 返事待ちがあるか → insert（誘いとお知らせ）」を行う
  - 承認・辞退: 誘いの行を読んで `group_id` を得た後（ロックなし）、同じトランザクションで先にその `peer_groups` の行を `FOR UPDATE` でロックしてから、上の「`status='pending'` を条件にした更新」以降を行う
  - ロックを取る順は、どちらも「グループの行 → 誘いの行」にそろえる（逆の順で取る処理を作らない。デッドロックを避ける）
  - 部分ユニーク `group_invitations_pending_uq` と 23505 → 409 の変換は、ロックがあっても残す（最後の守り）
- 誘った人がその後メンバーでなくなる操作は Sprint 2 に無い。承認の時に誘った人がメンバーかどうかは確かめない

### 2.11 notifications（お知らせ。Sprint 2）
| 列 | 型 | NULL | 既定値 | 説明 |
|---|---|---|---|---|
| id | uuid | NOT NULL | `gen_random_uuid()` | PK |
| recipient_peer_id | uuid | NOT NULL | — | 受け取る人。FK → peers.id（CASCADE） |
| kind | text | NOT NULL | — | `group_created` / `group_invitation` |
| group_id | uuid | NOT NULL | — | 対象のピアグループ。FK → peer_groups.id（CASCADE） |
| actor_peer_id | uuid | NOT NULL | — | きっかけの人（作った人・誘った人）。FK → peers.id（CASCADE） |
| invitation_id | uuid | NULL | NULL | `group_invitation` の時の誘い。FK → group_invitations.id（CASCADE） |
| created_at | timestamptz | NOT NULL | `now()` | お知らせができた日時 |
| read_at | timestamptz | NULL | NULL | 既読にした日時。未読の間は NULL |

- 制約:
  - `notifications_kind_check`: `CHECK (kind IN ('group_created','group_invitation'))`
  - `notifications_invitation_check`: `CHECK ((kind = 'group_invitation') = (invitation_id IS NOT NULL))`
  - 部分ユニーク `notifications_group_created_uq (recipient_peer_id, group_id) WHERE kind = 'group_created'`（1人に同じグループの作成のお知らせは1件）
  - ユニーク `notifications_invitation_uq (invitation_id)`（1つの誘いのお知らせは1件。NULL は重複とみなさない）
- インデックス:
  - `notifications_recipient_created_idx (recipient_peer_id, created_at)`（一覧）
  - `notifications_recipient_unread_idx (recipient_peer_id) WHERE read_at IS NULL`（未読の件数）
- 「利用者全員へ」は、作成のトランザクションの中で、その時点の全ピア（作った人を除く）に1行ずつ insert する（`INSERT ... SELECT ... FROM peers WHERE id <> 作った人`）。後から増えたピアには届かない（MVP にピアの登録は無い）。ADR 0009
- 不変条件（アプリが守る）: `kind='group_invitation'` の行の `group_id`・`actor_peer_id` は、`invitation_id` の誘いの `group_id`・`from_peer_id` と同じ。DB の制約（複合の外部キー）は足さない（YAGNI。誘いとお知らせは同じ処理の中で同じ値から作る）。確かめ方: 受入条件 PG-4-01・T2-1-04
- Sprint 3 で申請の種類を足す時は、`kind` の CHECK に値を足し、`group_id` の NULL 可否を種類に合わせて見直す（新しいマイグレーション。§2.12）。`actor_peer_id` は、申請・賛成・成立のどの種類にもきっかけの人（申請した人・賛成や承認をした人）が居る見込みなので NOT NULL のままとし、きっかけの人が居ない種類を足すと決めた時だけ見直す（Sprint 2 サイクル3 設計レビューで、§2.12・ADR 0009 と見直す列の範囲を揃えた）

### 2.12 Sprint 3 への申し送り（PG-7。今は作らない）
- ピア↔ピアグループ、ピアグループ↔ピアグループの接続は、`connections`（ピアどうし）とは別のテーブル（例: 両端の種類を持つ接続の表と、その申請・グループ内の承認の記録の表）で持つ見込み。接続のテーブル（PG-7）については、今のテーブルに列を足さずに、どちらの形も足せる（ピアとピアグループの id はどちらも uuid で、別々のテーブルにある）。**お知らせの表（§2.11）は除く**（申請の種類を足す時に列の見直しが要る。下の「Sprint 2 サイクル3 で洗い出した、表に関わる点」）
- 過半数の数え方（ADR 0009）: 賛成の人数 × 2 > 承認する時点のメンバーの人数（`peer_group_members` の行数）。判定は賛成が1人増えた時だけ行い、メンバーが増えた時には判定し直さない。一度成立したら戻らない。申請する側のグループも同じ数え方で過半数が要る。期限なし
- Sprint 3 の設計で決める未決（ADR 0009）: 申請したメンバーの賛成を自動で1人と数えるか、賛成の途中で必要な人数が増えた時の画面の見せ方
- グループ内の承認の記録は「誰が賛成したか」を1人1行で持つ（人数はその都度数える。保存しない）
- （Sprint 2 サイクル3 で洗い出した、表に関わる点）
  - お知らせ（§2.11）: 申請のお知らせを足す時は、`group_id` の NULL 可否（ピアどうしの申請には対象のグループが無い。`actor_peer_id` は NOT NULL のままの見込み。§2.11 の末尾）と、申請を参照する列（`invitation_id` は誘いだけを指す）を新しいマイグレーションで見直す。`kind` と参照の列の整合の CHECK も種類ごとに足す（今の `notifications_invitation_check` と同じ考え方）
  - ロックの順（見込み。Sprint 3 の設計で確定する）: 賛成の記録・成立の判定は、§2.10 と同じく対象のグループの行を `FOR UPDATE` でロックしてから行う。グループ↔グループの申請で2つのグループの行をロックする時は、id の小さい方から取る（どの処理も同じ順にし、デッドロックを避ける）

## 3. マイグレーション方針
| 項目 | 方針 |
|---|---|
| 正本 | 設計の正本はこの文書（`data-model.md`）とする。Drizzle のスキーマ定義（`packages/api/src/db/schema.ts`）はマイグレーション生成の入力であり、この文書に合わせて作る。食い違いがあればこの文書を先に直してから `schema.ts` を直す（CLAUDE.md「仕様ファースト」） |
| 生成 | `docker compose exec api npm run db:generate`（drizzle-kit generate）。設定は `packages/api/drizzle.config.ts`、出力先は `db/migrations/`（`out: '../../db/migrations'`）。生成された SQL はコミットする |
| 手書き SQL | 部分ユニーク・CHECK などで Drizzle が表現できない／生成結果が意図と違う場合のみ、生成ファイルを修正またはカスタムマイグレーションを追加する。内容はレビュー対象 |
| 適用関数 | `runMigrations(pool: pg.Pool): Promise<void>`（`packages/api/src/db/migrate.ts`）。プールから接続を1本取り、その接続でマイグレーション用のアドバイザリロックを取ってから、同じ接続で未適用分を適用する。起動時の自動適用と `db:migrate` などが重なっても、後から来た方は先の適用の完了を待ち、その後は適用済みとして何もしない。失敗した接続はプールに戻さず切断する（切断でロックも解ける）。詳細は ADR 0004。手動適用は `npm run db:migrate` |
| 適用（開発） | api 起動時（`packages/api/src/index.ts`）に `runMigrations` で未適用分を自動適用する。失敗時は `isConnectionError(err)` で分岐する（ADR 0004）。true（接続できない）なら HTTP の待ち受けを続けたまま一定間隔で再試行し、完了までは health が 503（ADR 0005）。false（認証失敗・SQL の失敗など）なら日本語ログを出してプロセスを終了する（壊れたスキーマ・誤った設定で動かさない） |
| 接続不可の判定 | `isConnectionError(err: unknown): boolean`（`packages/api/src/db/connection-error.ts`、DB 不要の純関数。Sprint 1 までは `db/migrate.ts` にあり、Sprint 2 の T2-2 で移した）。true は ECONNREFUSED / ENOTFOUND / EAI_AGAIN / 接続タイムアウト（プールの取得待ちとクライアントの接続の2種類の文言）/ SQLSTATE 57P03（DB 起動中）/ SQLSTATE 57P01（管理者による停止）/「Connection terminated unexpectedly」。それ以外（SQLSTATE 28P01 認証失敗、SQL エラー、Error でない値を含む）は false。詳細は ADR 0004。T2-2 での移動は置き場所だけで、動きは変えていない |
| 起動完了の待ち合わせ | compose の api に healthcheck（health が 200）を付け、起動は `docker compose up -d --build --wait` とする。health はマイグレーション完了まで 503 なので、`--wait` が戻った時点で業務10テーブル（§0）が存在する |
| シードとの関係 | `seed-cli` はマイグレーションを実行しない。前提は `--wait` で api が healthy になっていること。順序は `docker compose up -d --build --wait` → `docker compose exec api npm run db:seed` |
| 適用（テスト） | Vitest の `globalSetup`（`packages/api/src/test/global-setup.ts`）で `TEST_DATABASE_URL`（`scb_test`）に適用する。開発用 DB（`DATABASE_URL`）には触れない。接続先は純関数 `resolveTestDatabaseUrl(source: Record<string, string \| undefined>): string`（`packages/api/src/test/db.ts`）で決める。次のいずれかなら、DB に接続する前に日本語エラー（変数名 `TEST_DATABASE_URL` を含み、値は含まない）で停止する: 未設定（空文字を含む）／URL として解析できない／解析した DB 名（パスの先頭の `/` を除いた部分）が `_test` で終わらない／`DATABASE_URL` と同じ文字列。問い合わせ文字列（`?sslmode=...`）やホスト名の表記の違いでは判定がすり抜けない |
| テストの並列実行 | api の `vitest.config.ts` で `fileParallelism: false` とし、テストファイルを直列で実行する。`scb_test` は1つで、`reset` の DELETE とシードの TRUNCATE が他のテストファイルの途中に入ると FK 違反・ロック待ち・件数ずれが起きるため（ADR 0004）。ファイル内のテストも既定どおり順に実行する。`fileParallelism: false` は1回の実行の中だけに効くため、別々の `npm test` どうしは `globalSetup` で取るテスト実行用のアドバイザリロックで直列にする（ADR 0004「同時実行の排他」） |
| テスト用ヘルパー | `createTestDb(): Promise<{ db; pool; reset }>`（`packages/api/src/test/db.ts`）。`resolveTestDatabaseUrl(process.env)` で接続先を決める（`globalSetup` と同じ停止条件）。`reset` は public スキーマの業務10テーブル（§0 の表のすべて）を名前で明示して、**1つのトランザクションの中で、参照する側から順に条件なしの `DELETE`** で空にする（順: `notifications` → `group_invitations` → `peer_group_members` → `peer_group_interfaces` → `peer_groups` → `connections` → `connection_requests` → `peer_interfaces` → `interfaces` → `peers`。外部キーの CASCADE に頼らない）。`TRUNCATE` は使わない（§3.2）。Drizzle の適用履歴（`drizzle` スキーマの `__drizzle_migrations`）は消さない（消すと次回の `globalSetup` が適用済みのマイグレーションを再実行して失敗するため） |
| 適用済みの変更 | コミット済みのマイグレーションファイルは書き換えない。変更は新しいマイグレーションを追加する（Sprint 0 中で未共有のものは例外として作り直してよい） |
| ロールバック | MVP では down マイグレーションを用意しない。開発 DB は `docker compose down -v` で作り直す |
| `drizzle-kit push` | 使わない（履歴が残らないため） |

### 3.1 Sprint 2 のマイグレーション（`0001_*`。ADR 0008・0009）
`0000_init.sql` は Sprint 1 で main に入っており書き換えない。Sprint 2 の変更は新しいマイグレーション1本（`0001_*`）にまとめる。

1. **名前の変更はデータを残す形（RENAME）で行う（必須）**。テーブルを消して作り直す形（DROP と CREATE）にしない
   - `ALTER TABLE tags RENAME TO interfaces`、`ALTER TABLE peer_tags RENAME TO peer_interfaces`、`ALTER TABLE peer_interfaces RENAME COLUMN tag_id TO interface_id`
   - 制約・インデックスの名前も改める: `tags_category_check` → `interfaces_category_check`、`tags_name_not_empty` → `interfaces_name_not_empty`、`tags_category_name_unique` → `interfaces_category_name_unique`、`peer_tags_tag_id_idx` → `peer_interfaces_interface_id_idx`、主キー・外部キーの制約名も Drizzle の既定の名前（新しいテーブル名・列名から作られる名前）に合わせる
   - 理由: 開発 DB（Sprint 1 のシード済み）を作り直さずに使い続けられる。ピアの id は変わらず、ログイン中の Cookie もそのまま使える
   - 制約名の変更が DROP と ADD になる場合は、データが消えないので受け入れてよい
2. 新しい5テーブル（§2.7〜§2.11）を作る。部分ユニークは手書きの修正が要るかもしれない（§2.4 と同じ扱い）
3. **作り方（端末なしで進める。設計レビュー C1 指摘3）**: drizzle-kit generate は、テーブル・列の名前の変更の可能性があると対話で「作る／名前を変える」を尋ね、端末が無いと止まる見込みがある。developer はサブエージェントとして端末なしで実行するため、次の順で進める
   1. 先に `schema.ts` を改名後の形（§2.2・§2.3）にし、新しい5テーブルを足す
   2. 端末なしで通常の生成を試す（`docker compose run --rm -T --no-deps api npm run db:generate`。理由は下の「開発 DB を守る」）。対話で止まらずに SQL ができ、`DROP TABLE` が無く `RENAME` になっていれば、それを使う
   3. 対話で止まる、または DROP と CREATE になる場合: drizzle-kit の空のマイグレーションを作る機能（`generate --custom`。今の `schema.ts` からスナップショットを作り、SQL は空のファイルを作る）で `0001_*` を作り、SQL（RENAME、制約・インデックスの名前の変更、新しい5テーブル、部分ユニーク・CHECK）を手で書く
   4. 2・3 のどちらもできない場合（使っている drizzle-kit の版で `--custom` が無い等）は、作業を止めてオーケストレーターに報告する。人が端末付きで `docker compose exec api npm run db:generate` を実行し「rename」を選ぶ作業として計画に入れる
   - どの方法でも、完了の条件は次のすべて: (a) `db/migrations/0001_*.sql` に `DROP TABLE` が無い (b) `meta/0001_snapshot.json` と `schema.ts` が一致し、受入条件 T1-4-01（ずれ検知）が通る (c) 空の `scb_test` に `0000`・`0001` を当てた結果で PG-1-04・PG-2-08・PG-3-08・PG-4-10 が通る (d) PG-1-05（Sprint 1 の状態の DB に当ててデータが残る）が通る
   - 手で書いた SQL の部分は、どの方法で作ったかと合わせて開発の報告に書く（コードレビューの対象）
4. **開発 DB を守る（設計レビュー C1 指摘2）**: api は `tsx watch` で動き、`schema.ts` などの保存で再起動するたびに未適用のマイグレーションを開発 DB `scb` に当てる。drizzle は適用済みのファイルを後から直しても当て直さないため、下書きの `0001_*` が一度当たると、開発 DB は最終のマイグレーションと違う形のまま残る
   - `0001_*` を作っている間（`schema.ts` を直し始めてから、上の完了の条件 (a)〜(c) を満たすまで）は、api を止めておく（`docker compose stop api`）。生成とテストは一回限りのコンテナで行う（例: `docker compose run --rm -T --no-deps api npm run db:generate`、`docker compose run --rm -T api npm test`。テストは `scb_test` だけを使う）
   - 完了の条件を満たしてから api を起動する（`docker compose up -d --build --wait`）。この時に最終の `0001_*` が開発 DB に1回だけ当たる
   - 下書きが開発 DB に当たってしまった場合は、作業を止めてオーケストレーターに報告する（開発 DB の作り直し `down -v` と再シードはユーザーの許可が要る）
5. **PG-1-05 の確かめ方（何度でも再現できる形）**: 開発 DB とは別のボリュームで、Sprint 1 の状態の DB を毎回作ってから確かめる。開発 DB の状態に依存しない（サイクル2・3でも同じ手順でやり直せる）
   1. Sprint 2 の作業をコミットして作業ツリーをきれいにする。開発の構成を止める（`docker compose down`。`-v` を付けない。開発 DB は残る。ポートが重なるため）
   2. main の最新のコミットに切り替える（`git switch --detach main`）→ 確かめ専用のプロジェクト名で起動・シード（`docker compose -p scb-pg105 up -d --build --wait` → `docker compose -p scb-pg105 exec api npm run db:seed`）→ ブラウザで `山田 太郎` としてログインし、詳細のタグを記録する
   3. `docker compose -p scb-pg105 stop api web` → Sprint 2 のブランチに戻す（`git switch sprint/2`）→ `docker compose -p scb-pg105 up -d --build --wait`（シードし直さない）→ 受入条件 PG-1-05 の確かめ（`psql` も `docker compose -p scb-pg105 exec db ...` で行う）
   4. 確かめ専用の構成を消す（`docker compose -p scb-pg105 down -v`。消えるのはこの手順で作った確かめ専用のボリュームだけで、開発 DB は消えない）→ 開発の構成を起動し直す（`docker compose up -d --build --wait`）
   - Cookie の署名の鍵は同じ環境変数ファイルから読むため、確かめ専用の構成でも同じブラウザのログインが続く
6. 確かめ方の一覧: 受入条件 PG-1-05（上の5）、PG-1-04・PG-2-08・PG-4-10・PG-3-08（制約）、T1-4-01（ずれ検知）

### 3.2 テストの `reset` を TRUNCATE から DELETE に変える（Sprint 2 サイクル2。ADR 0004 追記）
- 背景（動作確認 C1 の要修正2 と修正の報告 `sprint-2-C1-check-fix.md` §2）: `TRUNCATE` は表ごとに新しいファイルを作り直すため、1回の `reset`（10テーブル。インデックス・TOAST を含めて数十のファイル）で、次のチェックポイントでディスクに同期するファイルが約53増える（同じ表の `DELETE` なら約1）。api の全件のテストで `reset` は数百回走り、同期するファイルが数万（最大 30429 ファイル・26.2 秒）に溜まる。その支払いを、即時のチェックポイントを待つ `DROP DATABASE`（S0-1-50 の後片付け）が引き受けて、時間切れで揺れていた。C1 の修正はテストの最初に `CHECKPOINT` を1回実行して支払いの場所を移しただけで、テストが増えるとまた足りなくなる
- 決定: テストの `reset` は §3 の表のとおり `DELETE` にする。シードの `TRUNCATE`（§4.1・§4.4）は変えない
- `DELETE` にしてよい理由
  - テストの表は毎回数十〜数百行で、`DELETE` でも十分速い。消した行の跡（不要な行）は PostgreSQL の自動の掃除（autovacuum）に任せ、テストから `VACUUM` は呼ばない
  - id はすべて uuid で、連番（sequence）を持つ表が無い。`TRUNCATE` の「連番を戻す」働きに頼るテストは無い
  - api のテストは直列（§3 の「テストの並列実行」）で、`reset` の間にほかの接続が表を使っていない。`TRUNCATE` の強いロック（ほかの読み書きをすべて待たせる）は要らない
  - 外部キーはすべて `ON DELETE CASCADE` だが、参照する側から順に消せば CASCADE の連鎖の処理が起きず、どの表を消したかが読んで分かる。表を足すスプリントでは、この順の一覧に足す（ADR 0004「影響」）
- シードを `TRUNCATE` のまま残す理由: シードは開発 DB に対して1回ずつ手で実行するもので、溜まる量が問題にならない。また `TRUNCATE` の強いロックにより、シードの入れ直しの間に api の読み込みが入れ直しの途中の内容を読まない（`network.md` §9 の「入れ直しの間は待たされる」はこれに頼っている）。テストの中でシードを呼ぶ回数（数十回）は `reset` より十分少ない
- 確かめ方: 受入条件は足さない（テストの道具の変更で、利用者に見える振る舞いは変わらない）。tester が `src/test/db.ts` を直した後、api の全件のテストを数回続けて実行し、すべて成功することと、DB のログのチェックポイントの同期ファイル数が C1 の修正後の測定（数万）より大きく減ることを報告に書く。C1 で足した `migrate.test.ts` の最初の `CHECKPOINT` は、害が無いので残してよい（外すかは tester が決める）

## 4. ダミーデータ方針（シード）
`docker compose up -d --build --wait` で api が healthy（マイグレーション完了）になった後、`docker compose exec api npm run db:seed`（`tsx src/db/seed-cli.ts`）で開発 DB `scb` に投入する。固定値の正本は `seed-catalog.ts` とこの節（§4）で、両者を一致させる。実装計画 Task 5 は Sprint 0 時点の記録であり、以後は更新しない。

### 4.1 構成（物理モデル側のインターフェース）
| 要素 | 内容 |
|---|---|
| `buildSeedData(): SeedData`（`seed-data.ts`） | DB 不要の純関数。乱数は固定シードで、何度呼んでも同じ結果。ピア・インターフェース・ピアグループの uuid は固定の文字列と名前のハッシュから決定的に作る（`gen_random_uuid()` に任せない。§4.4） |
| `SeedData` | `{ subnets: string[]; interfaces: SeedInterface[]; peers: SeedPeer[]; connections: [string, string][]; pendingRequests: { from: string; to: string; message: string }[]; peerGroups: SeedPeerGroup[]; groupInvitations: SeedGroupInvitation[] }`。`SeedPeer`・`SeedInterface`・`SeedPeerGroup` は `id`（uuid の正規形）を持つ。つながり・申請・ピアのインターフェース・グループのメンバー・誘いは名前で参照する。型の細部（日時の持ち方など）は developer が決めてよい |
| `seed(db): Promise<SeedSummary>`（`seed.ts`） | **1つのトランザクションの中で**、業務10テーブルを名前で明示して TRUNCATE してから投入する（Drizzle の適用履歴は消さない）。途中で失敗したら全体を取り消し、投入前の内容のまま残す（T2-1） |
| `SeedSummary` | `{ peers: number; interfaces: number; peerInterfaces: number; connections: number; pendingRequests: number; peerGroups: number; peerGroupMembers: number; groupInvitations: number; notifications: number }` |
| `seed-cli.ts` | `seed` を実行し、`SeedSummary` の9項目を日本語で標準出力に表示する（「タグ」ではなく「インターフェース」と書く） |

### 4.2 規模と分布
| 項目 | 値 |
|---|---|
| ピア | 50人。名前・所属・自己紹介は日本語の架空のもの（実在の個人名・団体名を使わない）。名前は全員異なる |
| インターフェース | 30件（thought / skill / activity 各10件）。名前は種別をまたいでも30件すべて異なる（シードではピアのインターフェースを名前だけで参照するため。DB の制約は `UNIQUE (category, name)` のまま） |
| サブネット | 5種: `熊本ヴォルターズ`, `日本の自治体`, `IT`, `パブリック`, `トライアル`。各サブネットにピア5人以上 |
| ピアのインターフェース | 全ピアが3〜6件。同じサブネット内で重なりやすく、似ている度に濃淡が出るようにする。濃淡の基準: つながっている2人のインターフェース集合の Jaccard 係数（共通の数 ÷ 和集合の数）が 0.5 以上のつながりと 0.2 以下のつながりが、それぞれ1本以上ある |
| つながり | 60本以上。自己ループ・重複（向きを無視して同じ組）なし。サブネット内は密、サブネット間は「横ぐし」役のピア数人がつなぎ、サブネットをまたぐつながりは5本以上 |
| 申請 | `山田 太郎` 宛の pending が3件。3件の送り手は互いに異なり、いずれも山田 太郎とまだつながっていない |
| ピアグループ | 4個（§4.5）。それぞれインターフェース3〜5件・メンバー3〜5人。メンバーは2つ以上のサブネットにまたがる（サブネットと別の「コトのつながり」であることを見せるため） |
| 誘い | 返事待ち1件: 原田 颯太 →（まちの実証実験ラボ）→ `山田 太郎`。ほかに辞退済み1件（§4.5） |
| お知らせ | 各ピアグループの作成のお知らせを、作った人を除く全49人に1件ずつ（4 × 49 = 196件。既読）。返事待ちの誘いのお知らせ1件（山田 太郎宛、未読）。辞退済みの誘いのお知らせ1件（既読）。合計198件 |

### 4.3 デモのための固定条件
- デモの主役ピアは `山田 太郎`（Sprint 1 のログイン初期候補）
- `山田 太郎` から3ホップ以内（1〜3次）に20人以上いる（同心円デモの見栄え）
- デモの申請相手は `佐藤 花子`（Sprint 5 の E2E で山田 太郎から申請する相手。Sprint 2 でスプリントの順番を入れ替える前は Sprint 4 だった）。次をすべて満たす
  - `山田 太郎` とつながっていない
  - つながりをたどった `山田 太郎` からの最短距離がちょうど2ホップ
  - `山田 太郎` との共通のインターフェースが2つ以上
  - `山田 太郎` と `佐藤 花子` の間に、どちら向きの申請も無い（status を問わない）。山田→佐藤の申請が相互申請として自動成立し、デモが壊れるのを防ぐため。したがって `佐藤 花子` は山田 太郎宛 pending 3件の送り手に含まれない
- Sprint 2 のデモ（機能レビュー会で見せること 4）のための条件
  - `佐藤 花子` はどのシードのピアグループのメンバーでもなく、`佐藤 花子` 宛の誘いは無い（status を問わない）。デモで山田 太郎が新しく作ったグループにも、シードの「防災テックの会」にも誘える
  - `山田 太郎` は「防災テックの会」を作った人で、メンバーである（自分の図にグループが出る）
  - `山田 太郎` の未読のお知らせはシードの直後に1件（返事待ちの誘い）。デモの手順 3 で別のピアがお知らせを開いた時、新しいグループのお知らせが未読として目立つように、シードの作成のお知らせは既読にしておく
  - `山田 太郎` を中心にした network（depth=3）に、シードのピアグループが3つ以上出る（受入条件 PG-6-07）

### 4.4 投入の性質
- 決定的: `buildSeedData()` を2回呼ぶと深い比較で等しい（id を含む）
- id: ピア50人・インターフェース30個・ピアグループ4個の id は、固定の文字列と名前（ピア名・インターフェース名・グループ名）のハッシュ（SHA-256）から決定的に作る uuid（バージョン4・バリアントのビットを立てた小文字・ハイフン付きの正規形）。乱数の消費順に依存しないため、ピアやインターフェースを足しても既存の id は変わらない。84個はすべて異なる。`seed` はこの id をそのまま insert する。connection_requests・group_invitations・notifications の id は既定値 `gen_random_uuid()` でよい
  - 理由: Sprint 1 では Cookie にピアの id を入れる。`db:seed` をやり直しても同じ名前のピアは同じ id になり、ログイン中のブラウザの Cookie が無効にならない（設計レビュー R3 指摘11）。ピアグループの id も固定にして、画面で開いていたグループが入れ直しの後も開ける
  - **ピアの id の作り方（固定の文字列とハッシュの入力）は Sprint 2 の名前の変更で変えない**。インターフェースの id の作り方も変えない（固定の文字列は旧名の `tag` のまま残す。値を変えると id が変わるだけで得るものが無い。変える場合は ADR 0008 に追記する）
  - その固定の文字列は、意味の分かる名前の定数（例: 「旧名のまま残すインターフェースの id の名前空間」を表す名前）1か所に置き、値を残す理由をコメントに書く。ピアグループの id の固定の文字列は新しい名前でよい（Sprint 2 で初めて作るため）。受入条件 PG-1-06 の `git grep` では、この定数の値の行だけを除いてよい
- 冪等: 投入前に業務10テーブルを TRUNCATE する。2回続けて実行してもエラーにならず、件数・内容・ピアとインターフェースとピアグループの id が同じに戻る
- 1つのトランザクション: TRUNCATE から最後の insert までを1つのトランザクションで行う。途中で失敗したら、投入前の内容（前のシードの内容、または空）のまま残る（T2-1。受入条件 T2-1-03）
- 整合: connections は `peer_a < peer_b` に並べ替えて入れる（uuid は §2.5 の正規形で比較）。申請は §2.4 の制約を満たす（pending のため `responded_at` は NULL）。誘い・お知らせは §2.10・§2.11 の制約を満たす
- 日時: シードのピアグループの `created_at` は、シードを入れた時刻から 4日前・3日前・2日前・1日前（§4.5 の順）にし、互いに異なる値にする（お知らせの並び順を決まった順にするため）。メンバーの `joined_at` は作った人がグループの `created_at`、ほかのメンバーはそれより後（§4.5 の表の順に1時間ずつ後）。作成のお知らせの `created_at` はグループの `created_at` と同じ、`read_at` はその1時間後。誘いとそのお知らせの `created_at` は全グループの作成より後（シードを入れた時刻の1時間前）
- テストは開発 DB のシードに依存しない。`seed.test.ts` は `createTestDb` で `scb_test` に対して `seed` を実行する

### 4.5 シードのピアグループ（Sprint 2。T2-1）
名前・目的は架空のもの。インターフェースは §4.2 の30件（`seed-catalog.ts` の `THEME_TAGS`。名前は developer が改めてよい）から選ぶ。

| # | 名前 | 目的（志） | インターフェース | 作った人 | ほかのメンバー（加わった順） |
|---|---|---|---|---|---|
| 1 | 子どもの居場所づくり | 子どもが安心して過ごせる居場所を、地域のみんなでつくりたい。 | 子どもの夢を応援したい／誰も取り残さない社会にしたい／イベント運営／NPO活動 | 遠藤 京子 | 小林 美咲、藤井 結衣、鈴木 一郎 |
| 2 | 防災テックの会 | 技術の力で、地域の防災をもっと強くしたい。 | 技術で社会課題を解きたい／住みよいまちをつくりたい／データ分析／防災訓練 | 山田 太郎 | 鈴木 一郎、山崎 誠、高橋 涼 |
| 3 | 試合の日をもっと楽しく | 地域のスポーツの試合の日を、まち全体のお祭りにしたい。 | 地域スポーツを盛り上げたい／写真撮影／広報・情報発信／試合運営ボランティア | 中村 健太 | 加藤 翔、青木 修 |
| 4 | まちの実証実験ラボ | 新しいアイデアを、まちで小さく試して確かめたい。 | 新しいことに挑戦したい／企画・試作／実証実験／まちづくりワークショップ | 原田 颯太 | 小野 菜摘、森 由美 |

- 誘い:
  - 返事待ち: 「まちの実証実験ラボ」で 原田 颯太 → 山田 太郎（お知らせは未読）
  - 辞退済み: 「試合の日をもっと楽しく」で 中村 健太 → 吉田 優花（`responded_at` あり、お知らせは既読）
- 上の表の人が `seed-catalog.ts` のピア名と一致しない場合（名前を改めた等）は、§4.3 の条件を満たす別の人に置き換えてよい。置き換えたらこの表を直す
