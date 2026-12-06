# データモデル（PostgreSQL 16）

- 正本: 設計書 `docs/superpowers/specs/2026-10-24-scb-tsunagari-map-design.md` §2.3 を具体化したもの。Sprint 2 で「タグ」を「インターフェース」に改め（ADR 0008）、ピアグループ・誘い・お知らせを足した（ADR 0009）。設計書 §2.3 の `tags`・`peer_tags` は、この文書の `interfaces`・`peer_interfaces` に読み替える
- 対象: Sprint 0 で最初の5テーブルを作成した。Sprint 2 で2テーブルの名前を変え、5テーブルを足す（§3.1）。Sprint 3 で接続・接続の申請・賛否の4テーブルを足し、お知らせの表の列とピアグループの名前の一意を見直す（§2.11〜§2.16・§3.3。ADR 0010）
- Sprint 4（相手を探す。ADR 0011）: 表・列・制約・インデックスの変更は無く、マイグレーションも足さない（§2.17・§3.4）。探す読み方（§2.17）とシードのデモの条件（§4.3）だけを足す
- Sprint 5（スマホ対応・E2E）: 表・列・制約・インデックスの変更は無く、マイグレーションも足さない（§3.5）。E2E がシードをどう使うか（§4.6。ADR 0012）だけを足す
- Sprint 6（ネットワーク表示。ADR 0013）: 表・列・制約・インデックスの変更は無く、マイグレーションも足さない（§3.6）。画面がインターフェースの同じ・違うを「種別と名前の組」で決めるので、§2.2 の `interfaces_category_name_unique` を外さないことだけを書き足す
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
| notifications | `notifications` | 2（Sprint 3 で列を見直し） |
| peer_group_connections | `peerGroupConnections` | 3 |
| group_group_connections | `groupGroupConnections` | 3 |
| group_connection_requests | `groupConnectionRequests` | 3 |
| group_connection_votes | `groupConnectionVotes` | 3 |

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
- Sprint 3 で足した・変えた制約（§2.7 の名前の一意、§2.11 の種類と参照の列、§2.12〜§2.15）も `schema.test.ts` で検証する（受入条件 FB2-1-05・T3-1-03・PG-7-16）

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
- `subnet` は将来サブネット運営機能でテーブル化しうるが、MVP は YAGNI で文字列属性とする。サブネット（所属・モノのつながり）とピアグループ（目的・志・コトのつながり。§2.7）は別のもの（バックログのユーザー要望 2026-10-26）。Sprint 4 の探す（§2.17）では、ピアグループを「メンバーにそのサブネットのピアがいるか」で絞るが、絞り込みの条件に使うだけで、グループにサブネットの属性は持たせない（ADR 0011 決定 12）

### 2.2 interfaces（インターフェース。Sprint 1 までの `tags`）
| 列 | 型 | NULL | 既定値 | 説明 |
|---|---|---|---|---|
| id | uuid | NOT NULL | `gen_random_uuid()` | PK |
| category | text | NOT NULL | — | `thought`（思い）/ `skill`（技術）/ `activity`（活動） |
| name | text | NOT NULL | — | インターフェースの名前 |

- 制約（名前は Sprint 2 で改名後のもの）: `interfaces_category_check`: `CHECK (category IN ('thought','skill','activity'))`、`interfaces_category_name_unique`: `UNIQUE (category, name)`、`interfaces_name_not_empty`: `CHECK (name <> '')`
- インデックス: UNIQUE 制約のインデックスで足りる
- ピアもピアグループも、この同じ表のインターフェースを持つ（似ている度をピアどうし・ピアとピアグループで同じ集合の上で計算するため。ADR 0009）
- Sprint 6（ADR 0013）: 図の応答（`NetworkNode.interfaces`・`NetworkGroup.interfaces`）は id を返さず種別と名前だけを返し、画面はネットワーク表示の似ている度を「種別と名前の組」で計算する（network.md §13.2）。そのため `interfaces_category_name_unique` は外さない。外す・名前の変更を許すなどの時は、先に ADR 0013 を見直す（図の応答に id を足すなど）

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
  - ~~Sprint 3 への申し送り: …23505 の場合に自動成立をやり直すか 409 にするか~~ → **Sprint 3 で決定（ADR 0010）**: 申請・承認・辞退・取り消しはどれも、トランザクションの最初に2人のピアの行を id の小さい方から `SELECT ... FROM peers WHERE id = $1 FOR NO KEY UPDATE` でロックしてから確かめる（§2.16）。同じ2人の間の操作は順に処理されるので、ほぼ同時の相互申請は後に処理された方が相手の pending を読んで自動成立になる。部分ユニークは最後の守りとして残し、それでも 23505（制約名 `connection_requests_pending_uq`）になった時は 409 `REQUEST_ALREADY_PENDING`（500 にしない。やり直しはしない）
- Sprint 3 の操作（`spec/openapi.yaml` 0.4.0 の `/connection-requests`）:
  - 申請: ロック → 相手の存在 → 自分宛 → `connections` に行があるか → 同じ向きの pending → 逆向きの pending（あれば自動成立）→ insert と相手へのお知らせ `connection_request`
  - 自動成立: 相手の pending と新しい申請の両方を `accepted`・同じ `responded_at` にし、`connections` に1行、相手の申請のお知らせ（自分宛の `connection_request`）を既読、相手へ `connection_request_accepted`（`connection_request_id` は相手の申請）。新しい申請にはお知らせを作らない
  - 承認・辞退・取り消し: 申請の行を読んで2人の id を得る（ロックなし）→ 2人のピアの行をロック → 「`status='pending'` を条件にした更新」（更新した行が0なら 409 `REQUEST_NOT_PENDING`）→ 承認なら `connections` に1行 → この申請の `connection_request` のお知らせを既読 → 承認・辞退なら申請した人へ結果のお知らせ
  - 権限（403）は「状態を条件にした更新」の前に、読んだ行の `from_peer_id`・`to_peer_id` で確かめる（存在 → 権限 → 状態の順）
- インデックス:
  - `connection_requests_to_status_idx (to_peer_id, status)`（受信一覧・未処理件数）
  - `connection_requests_from_status_idx (from_peer_id, status)`（送信一覧）
- 相互申請の自動成立時は「相手の申請」「新規申請」とも `status='accepted'`、`responded_at=now()` で記録する（設計書 §2.4）
- このテーブルはピアどうしの申請だけを扱う。ピアグループが関わる接続の申請（PG-7）は別のテーブル（§2.14）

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
- **ピアどうしのつながりだけを持つ**。ホップ数はこのテーブルだけで数える（ピアグループのメンバーであることも、ピアグループとの接続も数えない。ADR 0009・ADR 0010）。degree（多さ）は、このテーブルの行数に、そのピアの `peer_group_connections`（§2.12）の行数を足したもの（Sprint 3 で変更。ADR 0010・`network.md` §3）。ピアグループが関わる接続は別のテーブル（§2.12・§2.13）で持ち、このテーブルの意味は変えない

### 2.6 保存しないもの
- 強さ（Jaccard 係数）、多さ（degree）、深さ（ホップ数）は保存せず、API が都度計算する（設計書 §2.2）。数え方の定義は `docs/design/network.md`
- ピアとピアグループの似ている度、ピアグループのメンバーの人数も保存しない（都度計算・都度数える）
- 接続の申請の賛成・反対の人数、過半数に要る人数も保存しない（§2.15 の行を都度数える。ADR 0009）
- ログインの状態（セッション）も保存しない。署名付き Cookie だけで表す（ADR 0007）
- 探した結果（候補・似ている度・並び）も、探した条件・履歴も保存しない（Sprint 4。§2.17。ADR 0011）

### 2.7 peer_groups（ピアグループ。Sprint 2）
| 列 | 型 | NULL | 既定値 | 説明 |
|---|---|---|---|---|
| id | uuid | NOT NULL | `gen_random_uuid()` | PK |
| name | text | NOT NULL | — | 名前（前後の空白を除いた値。1〜40文字は API で確かめる） |
| purpose | text | NOT NULL | — | 目的（志）（前後の空白を除いた値。1〜200文字、改行可は API で確かめる） |
| created_by | uuid | NOT NULL | — | 作った人。FK → peers.id（CASCADE） |
| created_at | timestamptz | NOT NULL | `now()` | 作った日時 |

- 制約: `peer_groups_name_not_empty`: `CHECK (name <> '')`、`peer_groups_purpose_not_empty`: `CHECK (purpose <> '')`
- ~~名前の一意性は持たない（同じ名前のグループを作れる。ADR 0009）~~ → **Sprint 3 で名前の一意を持つ（FB2-1。ADR 0009「Sprint 3 設計 追記」）**
  - 比べ方（論理モデルは `spec/openapi.yaml` の `POST /peer-groups`）: 保存した名前（前後の空白を除いた値）を、互換の正規化（NFKC）→ 続いた半角空白を1つに → 小文字、にそろえて比べる
  - 守り方: 式のユニークインデックス `peer_groups_name_key_uq` を `(lower(regexp_replace(normalize(name, NFKC), ' {2,}', ' ', 'g')))` に作る（列は足さない）。NFKC で全角空白・ほかの空白類は半角空白になるので、空白を1つにそろえるのは半角空白だけでよい（名前にタブ・改行は入らない。§2.7 の API の決まり）。作成の前の確かめ（409）も同じ式で `WHERE <式>(name) = <式>($1)` と比べ、確かめと制約の比べ方を1つの式にそろえる（アプリ側に同じ比べ方の関数を別に持たない）
  - 式の関数は PostgreSQL 16 の `normalize`（データベースの文字コードが UTF8 の時に使える）・`regexp_replace`・`lower` で、どれも IMMUTABLE なので式のインデックスにできる見込み。**developer は最初にこのインデックスが作れることを確かめる**。作れない場合は作業を止めて報告する（代わりの案: アプリが同じ比べ方で作った値を入れる列 `name_key` を足し、その列に UNIQUE。その時はこの節を直してから進める）
  - `lower` はデータベースの照合順序（`docker-compose.yml` の postgres の既定）に従う。英字（全角は NFKC で半角になる）の大文字・小文字は確実にそろう。それ以外の文字の大文字・小文字の扱いは照合順序に任せる（受入条件は英字だけで確かめる）
  - 同時の作成: 確かめの後、別の要求が同じ名前で先に insert すると 23505（制約名 `peer_groups_name_key_uq`）になる。これは 409 `PEER_GROUP_NAME_TAKEN` にする（500 にしない）。作成のトランザクションは途中で失敗したら何も残さない（今までどおり）
- インデックス: `peer_groups_name_key_uq`（上。一覧の API は無いので、ほかは PK で引く）
- 不変条件（アプリが守る）: 作った人は必ずメンバー（§2.9 に行がある）。グループは必ずメンバー1人以上・インターフェース1件以上。どちらも作成のトランザクションで同時に作る。Sprint 2 には脱退・削除・編集が無いので崩れない

### 2.8 peer_group_interfaces（ピアグループのインターフェース。Sprint 2）
| 列 | 型 | NULL | 既定値 | 説明 |
|---|---|---|---|---|
| group_id | uuid | NOT NULL | — | FK → peer_groups.id（CASCADE） |
| interface_id | uuid | NOT NULL | — | FK → interfaces.id（CASCADE） |

- 制約: `PRIMARY KEY (group_id, interface_id)`
- インデックス: `peer_group_interfaces_interface_id_idx (interface_id)`（Sprint 4 の検索でインターフェースからグループを引く見込みだった。Sprint 4 ではピアグループも候補にする（ADR 0011 ユーザー決定 2）が、全グループのインターフェースを読んでアプリで絞る（§2.17）ので使っても使わなくてもよい。`peer_interfaces` とそろえて残す）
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
- 誘われる人とこのグループの間の返事待ちの接続の申請（Sprint 3。ADR 0010「誘いと返事待ちの接続の申請」）: `group_connection_requests` に `status='pending'` で、端の一方がこのグループ（`from_group_id` か `to_group_id`）、もう一方が誘われる人（`from_peer_id` か `to_peer_id`）の行があれば 409 `PENDING_REQUEST_WITH_GROUP`。段階は問わない。誘いでは「返事待ちの誘いがあるか」の後、承認では「`status='pending'` を条件にした更新」の後・メンバーの insert の前に確かめ、当たればトランザクションを戻す（誘い・お知らせ・メンバー・誘いの状態は何も変わらない）。辞退では確かめない
  - 引き方: `group_connection_requests_from_group_idx`・`group_connection_requests_to_group_idx`（§2.14。どちらも返事待ちだけの部分インデックス）でこのグループの返事待ちを引いてから、ピアの列で絞る。インデックスは足さない
  - ロック: 下の「グループの行のロック」のまま（このグループの行だけ）。接続の申請の作成・賛否・取り消しは端のグループの行を必ずロックする（§2.16）ので、このロックを持っている間に、この人とこのグループの間の申請が作られる・終わることは無い。誘われる人のピアの行はロックしない
- 承認は1つのトランザクションで「`status='pending'` を条件にした更新（更新した行が0なら 409 `INVITATION_NOT_PENDING`）→ 返事待ちの接続の申請の確かめ（上。Sprint 3）→ メンバーの insert（既にメンバーなら何もしない。`ON CONFLICT DO NOTHING`）→ この誘いのお知らせを既読 → 誘った人へお知らせ `group_invitation_accepted`（Sprint 3。FB2-3）→ 加わった人へ、このグループの側の返事待ちの接続の申請のお知らせ（Sprint 3。PG-7。下）」の順に行う。辞退はメンバーの insert が無く、お知らせが `group_invitation_declined` だけなことのほかは同じ
- 加わった人への接続の申請のお知らせ（Sprint 3。ADR 0010 ユーザー決定 4）: メンバーの insert で行が入った時だけ、グループの行のロックを持ったまま、`group_connection_requests` から `status='pending'` で「`stage='from'` かつ `from_group_id` がこのグループ」→ `group_request_proposed`、「`stage='to'` かつ `to_group_id` がこのグループ」→ `group_request_received` を、加わった人を受け取る人、`requested_by` をきっかけの人として1行ずつ insert する（`INSERT ... SELECT`。`created_at` は加わった時刻）
  - 対象外: このグループが相手側で `stage='from'`（相手に届いた時にその時点の相手側のメンバー全員へ作るので、そこで届く）、このグループが申請する側で `stage='to'`、終わった申請
  - 接続の申請・賛否・取り消しはどれもこのグループの行をロックする（§2.16）ので、読んだ申請の段階・状態が、この処理の間に変わることは無い
  - `notifications_group_request_uq`（§2.11）に当たることは無い（脱退が無いので、加わる前の人が同じ申請・同じ種類のお知らせを持つことは無い）。当たった時は 500 のまま（最後の守り。握りつぶさない）
  - 加わった人が対象の申請の端のピアであることは無い（上の 409 で断っている）。お知らせが届くのはほかの人の申請だけ
- グループの行のロック（ADR 0009。誘いと承認が重なってもメンバーに返事待ちの誘いを残さない）:
  - 誘い: トランザクションの中で、グループの存在の確認を `SELECT ... FROM peer_groups WHERE id = $1 FOR UPDATE` で行い、そのロックを持ったまま「誘う人がメンバーか → 相手の存在 → 既にメンバーか → 返事待ちがあるか → 相手とこのグループの間の返事待ちの接続の申請（Sprint 3）→ insert（誘いとお知らせ）」を行う
  - 承認・辞退: 誘いの行を読んで `group_id` を得た後（ロックなし）、同じトランザクションで先にその `peer_groups` の行を `FOR UPDATE` でロックしてから、上の「`status='pending'` を条件にした更新」以降を行う
  - Sprint 3 の接続の申請・賛否もグループの行をロックする（§2.16）。誘い・承認は1つのグループの行だけを取るので、§2.16 の順（id の小さい方から）と食い違わない。Sprint 2 の `FOR UPDATE` は §2.16 の `FOR NO KEY UPDATE` に変えてもよい（どちらも同じ行の2つ目のロックを待たせる。変えるかは developer が決める）
  - ロックを取る順は、どちらも「グループの行 → 誘いの行」にそろえる（逆の順で取る処理を作らない。デッドロックを避ける）
  - 部分ユニーク `group_invitations_pending_uq` と 23505 → 409 の変換は、ロックがあっても残す（最後の守り）
- 誘った人がその後メンバーでなくなる操作は Sprint 2 に無い。承認の時に誘った人がメンバーかどうかは確かめない

### 2.11 notifications（お知らせ。Sprint 2、Sprint 3 で列を見直し）
| 列 | 型 | NULL | 既定値 | 説明 |
|---|---|---|---|---|
| id | uuid | NOT NULL | `gen_random_uuid()` | PK |
| recipient_peer_id | uuid | NOT NULL | — | 受け取る人。FK → peers.id（CASCADE） |
| kind | text | NOT NULL | — | 種類（下の表の11種） |
| group_id | uuid | NULL（Sprint 3 で NOT NULL から変更） | NULL | 対象のピアグループ（`group_created`・`group_invitation*` の時だけ）。FK → peer_groups.id（CASCADE） |
| actor_peer_id | uuid | NOT NULL | — | きっかけの人。FK → peers.id（CASCADE） |
| invitation_id | uuid | NULL | NULL | `group_invitation*` の時の誘い。FK → group_invitations.id（CASCADE） |
| connection_request_id | uuid | NULL | NULL | Sprint 3。`connection_request*` の時のピアどうしの申請。FK → connection_requests.id（CASCADE） |
| group_request_id | uuid | NULL | NULL | Sprint 3。`group_request_*` の時の接続の申請。FK → group_connection_requests.id（CASCADE） |
| created_at | timestamptz | NOT NULL | `now()` | お知らせができた日時 |
| read_at | timestamptz | NULL | NULL | 既読にした日時。未読の間は NULL |

種類と参照の列（Sprint 3。ADR 0009「Sprint 3 設計 追記」・ADR 0010。API の形は `spec/openapi.yaml` の `Notification`）:
| kind | 受け取る人 | actor_peer_id | 値を持つ参照の列 |
|---|---|---|---|
| `group_created` | 作った人を除く全ピア | 作った人 | group_id |
| `group_invitation` | 誘われた人 | 誘った人 | group_id, invitation_id |
| `group_invitation_accepted` / `group_invitation_declined` | 誘った人 | 誘われた人 | group_id, invitation_id |
| `connection_request` | 申請された人 | 申請した人 | connection_request_id |
| `connection_request_accepted` / `connection_request_declined` | 申請した人 | 承認・辞退した人（自動成立は後から申請した人） | connection_request_id |
| `group_request_proposed` | 申請する側のグループのメンバー（申請した人を除く）。申請の後、`stage='from'` の間にそのグループに加わった人へも加わった時に（§2.10） | 申請した人 | group_request_id |
| `group_request_received` | 相手側のグループのメンバー全員、または相手のピア。届いた後、`stage='to'` の間に相手側のグループに加わった人へも加わった時に（§2.10） | 申請した人 | group_request_id |
| `group_request_accepted` / `group_request_declined` | 両側の関係者（§2.14）のうち決めた人以外 | 最後に賛否をして決めた人 | group_request_id |

- 制約:
  - `notifications_kind_check`: `CHECK (kind IN (` 上の11種 `))`（Sprint 3 で値を足す。CHECK を消して足し直す）
  - `notifications_invitation_check`（Sprint 3 で式を変える）: `CHECK ((kind IN ('group_invitation','group_invitation_accepted','group_invitation_declined')) = (invitation_id IS NOT NULL))`
  - `notifications_group_check`（Sprint 3）: `CHECK ((kind IN ('group_created','group_invitation','group_invitation_accepted','group_invitation_declined')) = (group_id IS NOT NULL))`
  - `notifications_connection_request_check`（Sprint 3）: `CHECK ((kind IN ('connection_request','connection_request_accepted','connection_request_declined')) = (connection_request_id IS NOT NULL))`
  - `notifications_group_request_check`（Sprint 3）: `CHECK ((kind IN ('group_request_proposed','group_request_received','group_request_accepted','group_request_declined')) = (group_request_id IS NOT NULL))`
  - 部分ユニーク `notifications_group_created_uq (recipient_peer_id, group_id) WHERE kind = 'group_created'`（1人に同じグループの作成のお知らせは1件。変えない）
  - ユニーク `notifications_invitation_uq (invitation_id, kind)`（Sprint 3 で `(invitation_id)` から変更。1つの誘いに、誘われた人への1件と、誘った人への結果の1件。NULL は重複とみなさない）
  - ユニーク `notifications_connection_request_uq (connection_request_id, kind)`（Sprint 3。1つの申請に、申請された人への1件と、申請した人への結果の1件）
  - ユニーク `notifications_group_request_uq (group_request_id, recipient_peer_id, kind)`（Sprint 3。1つの接続の申請について、1人に同じ種類は1件。2つのグループの両方のメンバーには、両方の側の種類が1件ずつ届きうる）
- インデックス:
  - `notifications_recipient_created_idx (recipient_peer_id, created_at)`（一覧）
  - `notifications_recipient_unread_idx (recipient_peer_id) WHERE read_at IS NULL`（未読の件数）
  - `notifications_group_request_uq` の先頭の列 `group_request_id`、`notifications_connection_request_uq` の先頭の列 `connection_request_id` で、申請ごとのお知らせをまとめて既読にする更新を引ける（別のインデックスは足さない）
- 「利用者全員へ」は、作成のトランザクションの中で、その時点の全ピア（作った人を除く）に1行ずつ insert する（`INSERT ... SELECT ... FROM peers WHERE id <> 作った人`）。後から増えたピアには届かない（MVP にピアの登録は無い）。ADR 0009
- 不変条件（アプリが守る）: `group_invitation*` の行の `group_id` は `invitation_id` の誘いの `group_id` と同じ。`group_invitation` の `actor_peer_id` は誘いの `from_peer_id`、`group_invitation_accepted`・`_declined` の `actor_peer_id` は誘いの `to_peer_id`（受け取る人は `from_peer_id`）。DB の制約（複合の外部キー）は足さない（YAGNI。誘いとお知らせは同じ処理の中で同じ値から作る）。確かめ方: 受入条件 PG-4-01・T2-1-04・FB2-3-01
- 既読の付け方（Sprint 3。ADR 0010）:
  - `POST /notifications/read` は、指定された自分宛のお知らせのうち「返事が要る」もの（下）を除いて `read_at` を入れる
  - 「返事が要る」（API の `actionRequired`）は読む時に決める（列に持たない）: `group_invitation` で誘いが pending／`connection_request` で申請が pending／`group_request_proposed` で接続の申請が pending・段階 `from`・受け取った人が `from` の側でまだ賛否をしていない／`group_request_received` で接続の申請が pending・段階 `to`・受け取った人が `to` の側でまだ賛否をしていない
  - 返事が要るお知らせは、返事（承認・辞退・賛否）をした時、または返事が要らなくなった時（申請が終わった・段階が `to` に進んだ・ピアどうしの申請が取り消された）に、その操作と同じトランザクションで既読にする。したがって「返事が要る ⇒ 未読」が常に成り立つ
  - 申請の後に加わったメンバー（ADR 0010 ユーザー決定 4）: 誘いを承認して加わった時に、そのグループの側で返事待ちの申請のお知らせを1行ずつ作る（§2.10）。加わった後に段階が進んだ・申請が終わった時は、上と同じく既読になる（申請ごとにまとめて既読にする更新の対象に入る）
- `actor_peer_id` は、どの種類にもきっかけの人が居るので NOT NULL のまま（Sprint 2 サイクル3 の見込みどおり）

### 2.12 peer_group_connections（ピアとピアグループの接続。Sprint 3。PG-7）
| 列 | 型 | NULL | 既定値 | 説明 |
|---|---|---|---|---|
| peer_id | uuid | NOT NULL | — | FK → peers.id（CASCADE） |
| group_id | uuid | NOT NULL | — | FK → peer_groups.id（CASCADE） |
| created_at | timestamptz | NOT NULL | `now()` | つながった日時（成立した時刻） |

- 制約: `PRIMARY KEY (peer_id, group_id)`（同じ組は1行。どちらから申請してできたかは持たない。無向）
- インデックス: `peer_group_connections_group_id_idx (group_id)`（グループの多さ・network でグループから引く。peer_id 側は PK の先頭の列で賄う）
- メンバーであること（§2.9）とは別。メンバーとそのグループの接続は作らない（申請の時に 409 `CONNECT_OWN_GROUP`。返事待ちの間に端のピアがそのグループに加わることも、誘い・誘いの承認の 409 `PENDING_REQUEST_WITH_GROUP` で防ぐ。§2.10）。接続の後でそのピアが誘いでメンバーになることは断らず、この行は消さない（両方になる。脱退・解除は Sprint 3 の範囲外）
- ピアの多さ（degree）に数える。ホップ数には数えない（ADR 0010）

### 2.13 group_group_connections（ピアグループどうしの接続。Sprint 3。PG-7）
| 列 | 型 | NULL | 既定値 | 説明 |
|---|---|---|---|---|
| group_a | uuid | NOT NULL | — | FK → peer_groups.id（CASCADE）。2つのうち小さい方の id |
| group_b | uuid | NOT NULL | — | FK → peer_groups.id（CASCADE）。大きい方の id |
| created_at | timestamptz | NOT NULL | `now()` | つながった日時 |

- 制約: `PRIMARY KEY (group_a, group_b)`、`group_group_connections_order_check`: `CHECK (group_a < group_b)`（`connections` と同じ考え方。自分自身との接続も同時に禁止される）
- インデックス: `group_group_connections_group_b_idx (group_b)`
- 書き込みは2つの id を並べ替えてから保存する。並べ替えは `connections` と同じドメイン層の関数を使う（§2.5）

### 2.14 group_connection_requests（ピアグループが関わる接続の申請。Sprint 3。PG-7）
| 列 | 型 | NULL | 既定値 | 説明 |
|---|---|---|---|---|
| id | uuid | NOT NULL | `gen_random_uuid()` | PK |
| from_peer_id | uuid | NULL | NULL | 申請する側がピアの時のピア。FK → peers.id（CASCADE） |
| from_group_id | uuid | NULL | NULL | 申請する側がピアグループの時のグループ。FK → peer_groups.id（CASCADE） |
| to_peer_id | uuid | NULL | NULL | 相手がピアの時のピア。FK → peers.id（CASCADE） |
| to_group_id | uuid | NULL | NULL | 相手がピアグループの時のグループ。FK → peer_groups.id（CASCADE） |
| requested_by | uuid | NOT NULL | — | 申請した人（申請する側がピアならそのピア、グループなら代表して申請したメンバー）。FK → peers.id（CASCADE） |
| message | text | NOT NULL | `''` | メッセージ |
| status | text | NOT NULL | `'pending'` | `pending` / `accepted` / `declined` / `cancelled` |
| stage | text | NOT NULL | — | `from`（申請する側で賛否を集めている）/ `to`（相手側に届いた） |
| created_at | timestamptz | NOT NULL | `now()` | 申請した日時 |
| responded_at | timestamptz | NULL | NULL | 成立・不成立・取り消しの日時。pending の間は NULL |

- 相手側に届いた日時の列は持たない（設計レビュー C1 提案11。どの応答・並び・判定にも使わないため。YAGNI）。届いた時刻は相手側の `group_request_received` の `created_at` で分かる

- 制約（名前は developer が決めてよい。`schema.test.ts` で確かめる）:
  - `num_nonnulls(from_peer_id, from_group_id) = 1`、`num_nonnulls(to_peer_id, to_group_id) = 1`（両端はちょうど1つずつ）
  - `from_group_id IS NOT NULL OR to_group_id IS NOT NULL`（ピアどうしは `connection_requests` で扱う）
  - `from_group_id IS DISTINCT FROM to_group_id`（同じグループどうしは禁止）
  - `from_peer_id IS NULL OR requested_by = from_peer_id`（申請する側がピアなら申請した人はそのピア）
  - `status IN ('pending','accepted','declined','cancelled')`、`stage IN ('from','to')`
  - `stage = 'to' OR from_group_id IS NOT NULL`（段階 `from` は申請する側がグループの時だけ）
  - `(status = 'pending') = (responded_at IS NULL)`
  - `status <> 'accepted' OR stage = 'to'`（成立は相手側の段階でしか起きない）
  - 部分ユニーク `group_connection_requests_pending_uq (LEAST(<from の端>, <to の端>), GREATEST(<from の端>, <to の端>)) WHERE status = 'pending'`。`<from の端>` は `COALESCE(from_peer_id, from_group_id)`、`<to の端>` も同じ（式インデックス。同じ2者の間の返事待ちは向きを問わず1件。ピアとピアグループの uuid が重なることは無いとみなす）
- インデックス: `group_connection_requests_from_group_idx (from_group_id) WHERE status = 'pending'`、`group_connection_requests_to_group_idx (to_group_id) WHERE status = 'pending'`（グループの詳細の `connectionRequests`）。ピアの列のインデックスは足さない（Sprint 4 の探す（§2.17）が初めてピアの端（自分）から返事待ちを引くが、返事待ちの行はデモの規模で数件〜数十件で、読み切っても速い。YAGNI。§2.17 の見直す時に合わせて検討する）
- 段階と状態の移り方（ADR 0010。数え方は §2.15）:
  - 作る: 申請する側がグループなら `stage='from'`、申請した人の賛成（§2.15 の1行）を同時に入れて判定する（1人のグループならその場で `to` へ）。ピアなら `stage='to'`（申請したピアの賛成の行は入れない。ピアの側の賛否は無い）
  - `from` で賛成が過半数 → `stage='to'`。反対が過半数 → `status='declined'`
  - `to` で賛成が過半数 → `status='accepted'` と接続の行（§2.12 か §2.13）。反対が過半数 → `status='declined'`
  - 取り消し → `status='cancelled'`（段階は問わない）。取り消せるのは `requested_by` の人だけ（ADR 0010 ユーザー決定 2。申請する側のほかのメンバー・相手側は 403）。脱退が無いので、`requested_by` の人は申請が終わるまで申請する側のメンバー（またはそのピア）のまま
  - 「関係者」（成立・不成立のお知らせの受け取る人。§2.11）: 申請する側のメンバー全員（ピアならそのピア）と、`stage='to'` なら相手側のメンバー全員（ピアならそのピア）。重なる人は1人1件。最後に賛否をして決めた人を除く

### 2.15 group_connection_votes（接続の申請への賛否。Sprint 3。PG-7）
| 列 | 型 | NULL | 既定値 | 説明 |
|---|---|---|---|---|
| request_id | uuid | NOT NULL | — | FK → group_connection_requests.id（CASCADE） |
| side | text | NOT NULL | — | `from`（申請する側として）/ `to`（相手側として） |
| peer_id | uuid | NOT NULL | — | 賛否をした人。FK → peers.id（CASCADE） |
| vote | text | NOT NULL | — | `approve`（賛成。相手がピアなら承認）/ `reject`（反対。相手がピアなら辞退） |
| created_at | timestamptz | NOT NULL | `now()` | 賛否をした日時 |

- 制約: `PRIMARY KEY (request_id, side, peer_id)`（1人が同じ側で賛否をするのは1回。賛否は変えられない。ADR 0010）、`side IN ('from','to')`、`vote IN ('approve','reject')`
- インデックス: PK の先頭の列で申請ごとに数えられる。足さない
- 2つのグループの両方に入っている人は、`from` と `to` で1行ずつ持てる（段階ごとに別の側として賛否をする）
- 数え方（ADR 0009 の過半数）: 申請の今の段階の側（`side = stage`）の `approve`・`reject` の行数を数え、その側の今の人数（グループなら `peer_group_members` の行数、ピアなら1）と比べる。`賛成 × 2 > 人数` で賛成の過半数、`反対 × 2 > 人数` で反対の過半数。判定は賛否の行を1つ入れた直後だけ行う
- 脱退が無い間は、賛否をした人は必ずその側の今のメンバー（脱退を作る時に、脱退した人の賛否を数えるかを決める。ADR 0009）
- 取り消し・不成立の後も行は残す（記録。数え直しには使わない）

### 2.16 接続・申請の操作のロック（Sprint 3。ADR 0010）
- 対象の操作: ピアどうしの申請・承認・辞退・取り消し（§2.4）、接続の申請・賛成・反対・取り消し（§2.14）
- どの操作も、トランザクションの最初（申請の行を読んで両端の id を得た直後。作る時は入力の両端）に、**両端の行**（ピアなら `peers`、ピアグループなら `peer_groups` の行）を **id の文字列の小さい方から** `SELECT ... FOR NO KEY UPDATE` でロックし、そのロックを持ったまま確かめ・判定・書き込みを行う
  - 両端のどちらも同じ順で取るので、同じ2者の間の操作どうしは順に処理され、デッドロックにならない。ピアとピアグループの id を同じ文字列の順で比べてよい（表をまたいで1つの順にする）
  - `FOR UPDATE` ではなく `FOR NO KEY UPDATE` にする理由: ほかの処理（ピアグループの作成で全ピアへのお知らせを入れる等）は、外部キーの確かめで参照先のピアの行に軽い共有ロック（`FOR KEY SHARE`）を取る。`FOR UPDATE` はこれと衝突し、お知らせを全員に入れている途中の作成と、2人のピアをロックした申請が互いに待ち合ってデッドロックになりうる。`FOR NO KEY UPDATE` は `FOR KEY SHARE` と衝突せず、同じ行の2つ目の `FOR NO KEY UPDATE`・`FOR UPDATE` とは衝突する（順に処理する働きは同じ）
  - 誘い・誘いの返事（§2.10）は1つのグループの行だけを取るので、この順と食い違わない。誘い・誘いの承認での返事待ちの接続の申請の確かめ（§2.10。Sprint 3）も、このグループの行のロックだけで足りる（この節の操作は端のグループの行を必ず取るため）。誘いの承認で加わった人へ接続の申請のお知らせを作る時（§2.10）も、ほかの行のロックは取らない（申請の行・ピアの行は読むだけ、お知らせの insert の外部キーの確かめは `FOR KEY SHARE` で、この節の `FOR NO KEY UPDATE` と衝突しない）
- ロックの後で、申請の行の状態を条件にした更新（`WHERE status = 'pending'`）を行い、更新した行が0なら 409 `REQUEST_NOT_PENDING`（最後の守り）。部分ユニーク（§2.4・§2.14）の 23505 は 409 `REQUEST_ALREADY_PENDING` に変える（500 にしない）
- 賛否の判定に使うメンバーの人数は、ロックを持ったまま数える（誘いの承認はそのグループの行のロックを待つので、判定の途中で人数が変わらない）

### 2.17 相手を探す（Sprint 4。S2-1。ADR 0011。表は足さない）
- 論理モデル（条件・並び・件数）は `spec/openapi.yaml` の `GET /search`、計算の定義は `docs/design/network.md` §12。ここは物理モデルの読み方だけを書く
- 読む表（ピアの候補）: `peers`（全員の id・name・affiliation・area・bio・subnet）、`peer_interfaces` と `interfaces`（全員のインターフェースの id と name）、`connections`（自分からのホップ数。network と同じ再帰 CTE、上限 3）、`connection_requests`（自分が端の `status='pending'`）、`interfaces`（`interfaceId` の存在の確かめ）
- 読む表（ピアグループの候補。ADR 0011 ユーザー決定 2）: `peer_groups`（全グループの id・name・purpose）、`peer_group_members`（グループごとの人数と、自分が入っているグループ。人数は `GROUP BY group_id` で1回に数える）、`peer_group_interfaces` と `interfaces`（全グループのインターフェースの id と name）、`peer_group_connections`（`peer_id` が自分の行。PK の先頭の列で引ける）、`group_connection_requests`（`status='pending'` で `from_peer_id` か `to_peer_id` が自分の行。§2.14 のとおりピアの列のインデックスは無い）、`group_invitations`（`to_peer_id` が自分で `status='pending'` の行。`group_invitations_to_status_idx` で引ける）
- 読む表（`subnet` を指定した時のピアグループの絞り込み。ADR 0011 ユーザー決定 7・決定 12）: `peer_group_members` と `peers` を `peer_id = peers.id` で結び、`peers.subnet` が指定と同じ行の `group_id` を重なりを除いて読む（`peers_subnet_idx`（§2.1）と `peer_group_members_peer_id_idx`（§2.9）で引ける）。全メンバーの組（`group_id`・`peer_id`）を1回読んでアプリでピアの `subnet` と照らしてもよい（人数・自分が入っているグループと同じ読み込みにまとめてよい）。ピアグループにサブネットの列は足さない（サブネットはピアの属性のまま。グループのサブネットは保存しない）
- 書き込みもロックも無い。1つのトランザクションにまとめない（network.md §12.5）
- 絞り込み（キーワードの部分一致・インターフェース・サブネット）と並べ替えはアプリの純関数で行う。SQL の `LIKE`・`ILIKE` は使わない（`%`・`_` のエスケープと、NFKC・小文字のそろえ方を DB とアプリで二重に持たないため）。`subnet` も、全ピアのプロフィール・インターフェースの読み込みを SQL の `WHERE subnet = $1` で先に絞らない（設計レビュー C1 の指摘。絞ると、自分のサブネットが指定と違う時に自分のインターフェースが読まれず、ピアもグループも似ている度が全部 0 になって並びが変わる。network.md §12.5）
- インデックス: 足さない。全員を読むので、部分一致のための `pg_trgm`（三文字組のインデックス）も作らない。シードの規模（50人）・想定（数百人まで）では全部を読んでも数ms〜数十ms（network.md §12.5）。既存の `peers_subnet_idx`（§2.1）・`peer_interfaces_interface_id_idx`（§2.3）は使っても使わなくてもよい（消さない）
- 見直す時: ピアが数千人を超える、または探す応答が 200ms を超える時に、ADR で SQL での絞り込み・インデックスを検討する

## 3. マイグレーション方針
| 項目 | 方針 |
|---|---|
| 正本 | 設計の正本はこの文書（`data-model.md`）とする。Drizzle のスキーマ定義（`packages/api/src/db/schema.ts`）はマイグレーション生成の入力であり、この文書に合わせて作る。食い違いがあればこの文書を先に直してから `schema.ts` を直す（CLAUDE.md「仕様ファースト」） |
| 生成 | `docker compose exec api npm run db:generate`（drizzle-kit generate）。設定は `packages/api/drizzle.config.ts`、出力先は `db/migrations/`（`out: '../../db/migrations'`）。生成された SQL はコミットする |
| 手書き SQL | 部分ユニーク・CHECK などで Drizzle が表現できない／生成結果が意図と違う場合のみ、生成ファイルを修正またはカスタムマイグレーションを追加する。内容はレビュー対象 |
| 適用関数 | `runMigrations(pool: pg.Pool): Promise<void>`（`packages/api/src/db/migrate.ts`）。プールから接続を1本取り、その接続でマイグレーション用のアドバイザリロックを取ってから、同じ接続で未適用分を適用する。起動時の自動適用と `db:migrate` などが重なっても、後から来た方は先の適用の完了を待ち、その後は適用済みとして何もしない。失敗した接続はプールに戻さず切断する（切断でロックも解ける）。詳細は ADR 0004。手動適用は `npm run db:migrate` |
| 適用（開発） | api 起動時（`packages/api/src/index.ts`）に `runMigrations` で未適用分を自動適用する。失敗時は `isConnectionError(err)` で分岐する（ADR 0004）。true（接続できない）なら HTTP の待ち受けを続けたまま一定間隔で再試行し、完了までは health が 503（ADR 0005）。false（認証失敗・SQL の失敗など）なら日本語ログを出してプロセスを終了する（壊れたスキーマ・誤った設定で動かさない） |
| 接続不可の判定 | `isConnectionError(err: unknown): boolean`（`packages/api/src/db/connection-error.ts`、DB 不要の純関数。Sprint 1 までは `db/migrate.ts` にあり、Sprint 2 の T2-2 で移した）。true は ECONNREFUSED / ENOTFOUND / EAI_AGAIN / 接続タイムアウト（プールの取得待ちとクライアントの接続の2種類の文言）/ SQLSTATE 57P03（DB 起動中）/ SQLSTATE 57P01（管理者による停止）/「Connection terminated unexpectedly」。それ以外（SQLSTATE 28P01 認証失敗、SQL エラー、Error でない値を含む）は false。詳細は ADR 0004。T2-2 での移動は置き場所だけで、動きは変えていない |
| 起動完了の待ち合わせ | compose の api に healthcheck（health が 200）を付け、起動は `docker compose up -d --build --wait` とする。health はマイグレーション完了まで 503 なので、`--wait` が戻った時点で業務テーブル（§0 の表のすべて。Sprint 3 で14）が存在する |
| シードとの関係 | `seed-cli` はマイグレーションを実行しない。前提は `--wait` で api が healthy になっていること。順序は `docker compose up -d --build --wait` → `docker compose exec api npm run db:seed` |
| 適用（テスト） | Vitest の `globalSetup`（`packages/api/src/test/global-setup.ts`）で `TEST_DATABASE_URL`（`scb_test`）に適用する。開発用 DB（`DATABASE_URL`）には触れない。接続先は純関数 `resolveTestDatabaseUrl(source: Record<string, string \| undefined>): string`（`packages/api/src/test/db.ts`）で決める。次のいずれかなら、DB に接続する前に日本語エラー（変数名 `TEST_DATABASE_URL` を含み、値は含まない）で停止する: 未設定（空文字を含む）／URL として解析できない／解析した DB 名（パスの先頭の `/` を除いた部分）が `_test` で終わらない／`DATABASE_URL` と同じ文字列。問い合わせ文字列（`?sslmode=...`）やホスト名の表記の違いでは判定がすり抜けない |
| テストの並列実行 | api の `vitest.config.ts` で `fileParallelism: false` とし、テストファイルを直列で実行する。`scb_test` は1つで、`reset` の DELETE とシードの TRUNCATE が他のテストファイルの途中に入ると FK 違反・ロック待ち・件数ずれが起きるため（ADR 0004）。ファイル内のテストも既定どおり順に実行する。`fileParallelism: false` は1回の実行の中だけに効くため、別々の `npm test` どうしは `globalSetup` で取るテスト実行用のアドバイザリロックで直列にする（ADR 0004「同時実行の排他」） |
| テスト用ヘルパー | `createTestDb(): Promise<{ db; pool; reset }>`（`packages/api/src/test/db.ts`）。`resolveTestDatabaseUrl(process.env)` で接続先を決める（`globalSetup` と同じ停止条件）。`reset` は public スキーマの業務テーブル（§0 の表のすべて。Sprint 3 で14）を名前で明示して、**1つのトランザクションの中で、参照する側から順に条件なしの `DELETE`** で空にする（順: `notifications` → `group_connection_votes` → `group_connection_requests` → `group_group_connections` → `peer_group_connections` → `group_invitations` → `peer_group_members` → `peer_group_interfaces` → `peer_groups` → `connections` → `connection_requests` → `peer_interfaces` → `interfaces` → `peers`。外部キーの CASCADE に頼らない。Sprint 3 で4テーブルを足した）。`TRUNCATE` は使わない（§3.2）。Drizzle の適用履歴（`drizzle` スキーマの `__drizzle_migrations`）は消さない（消すと次回の `globalSetup` が適用済みのマイグレーションを再実行して失敗するため） |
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

### 3.3 Sprint 3 のマイグレーション（`0002_*`。ADR 0009「Sprint 3 設計 追記」・ADR 0010）
`0000_*`・`0001_*` は main に入っており書き換えない。Sprint 3 の変更は新しいマイグレーション1本（`0002_*`）にまとめる。作り方・開発 DB を守る手順は §3.1 の3・4と同じ（`schema.ts` を直している間は api を止め、生成とテストは一回限りのコンテナで行う。下書きが開発 DB に当たったら止めて報告）。名前の変更は無いので、通常の生成で対話に止まらない見込みだが、式のインデックス・部分ユニーク・CHECK・既存データの直しは手で書く（`generate --custom` で空のファイルを作って書き足すか、生成された SQL の後ろに足す）。

1. 新しい4テーブル（§2.12〜§2.15）を作る
2. お知らせの表（§2.11）: `group_id` の NOT NULL を外す、`connection_request_id`・`group_request_id` の列と外部キーを足す、`notifications_kind_check`・`notifications_invitation_check` を消して新しい式で足し直す、`notifications_group_check`・`notifications_connection_request_check`・`notifications_group_request_check` を足す、`notifications_invitation_uq` を `(invitation_id, kind)` に作り直す、`notifications_connection_request_uq`・`notifications_group_request_uq` を足す
3. **既存データの直し（お知らせ）**: Sprint 2 までの返事待ちのピアどうしの申請（`connection_requests` の `status='pending'`）には、お知らせが無い（Sprint 2 までは申請の画面が無かった）。Sprint 3 では届いた申請はお知らせから返事をするので、返事待ちの申請ごとに `connection_request` のお知らせを1行入れる（受け取る人 = `to_peer_id`、きっかけの人 = `from_peer_id`、`connection_request_id` = その申請、`created_at` = 申請の `created_at`、未読）。返事待ちでない申請には入れない。Sprint 2 の誘いの結果（承認・辞退）のお知らせは、さかのぼって作らない（過去の出来事を未読で出さないため）
   - あわせて、返事待ちの誘い（`group_invitations` の `status='pending'`）の `group_invitation` のお知らせのうち既読のもの（Sprint 2 の `POST /notifications/read` は返事待ちの誘いも既読にできた）の `read_at` を NULL に戻す。「返事が要る ⇒ 未読」（§2.11）を既存のデータでも成り立たせるため（設計レビュー C1 提案6）。シードの返事待ちの誘いのお知らせは未読なので、シード済みの DB では何も変わらない
4. **既存データの直し（同じ名前のピアグループ）**: §2.7 の比べ方で同じ名前のグループが2つ以上あると、一意のインデックスが作れない（Sprint 2 の間は同じ名前を作れた。開発 DB には動作確認で作った同じ名前のグループが残っている見込み）。インデックスを作る前に、同じ名前の組ごとに、作った日時の古い順（同じなら id の文字列順）で2つ目以降の名前の末尾に全角の括弧付きの番号「（2）」「（3）」…を付ける。付けた後の名前が40文字を超える時は、元の名前の末尾を削って40文字に収める（文字数はコードポイントで数える。SQL の `left` と `char_length` は文字の単位で数える）。id・メンバー・お知らせは変えない（お知らせはグループの id を参照し、名前は読む時に引くので、番号付きの名前で出る）
   - 番号を付けた名前が、さらにほかのグループの名前と同じになった場合（例: 前から「会（2）」や「会(2)」があった。比べ方は NFKC で全角の括弧を半角にそろえるので、どちらもぶつかる）は、インデックスの作成が失敗してマイグレーションが止まる。その時は作業を止めて報告する（開発 DB だけの話で、下の「止まった時の直し方」で手で名前を直すか、開発 DB を作り直す（`down -v` → 起動 → `db:seed`）かを人が決める。どちらもユーザーの許可が要る）。マイグレーション自体は変えない（Sprint 3 サイクル2 の決定。番号をぶつからない所まで進める作りにすると、`0002` の確かめをやり直す必要があり、デモの規模に見合わないため）
   - **止まった時の直し方**（人が行う。サイクル2 で追記。確かめ専用の構成で起きた時は、下のコマンドの `docker compose` をすべて `docker compose -p <構成の名前>` に読み替える。認証情報は書かない。`psql` は今までの手順と同じく db のコンテナの中で実行する）
     1. 見え方: `docker compose up -d --build --wait` が 0 以外で終わり、`docker compose ps` で api が unhealthy。`--wait` は、api が起動して数秒で失敗していても、healthcheck の猶予（`start_period`、120秒）が過ぎるまで終わらないので、2分ほど待ってから 0 以外で終わる（途中で中断しなくてよい）。`docker compose logs --tail=100 api` には日本語の失敗のログと SQLSTATE（`code: 23505`、一意の違反）と制約名（`制約: peer_groups_name_key_uq`。Sprint 7 の T7-9 B8 から。ADR 0005 の Sprint 7 追記）が出る。api はそのログを出してプロセスを終える（§3 の「適用（開発）」）。db のログでも確かめられる: `docker compose logs --tail=100 db` の `could not create unique index "peer_groups_name_key_uq"` の行（Sprint 7 より前の api では、インデックス名はこちらでだけ見える）。`tsx watch` はファイルの保存を待つだけで、ひとりでに当て直さない。ほかのインデックス名・ほかの SQLSTATE なら、この手順の対象外なので止めて報告する
     2. DB の状態を確かめる: drizzle は未適用分を1つのトランザクションで当てるので、失敗すると `0002` の全体（新しい表・お知らせの直し・名前の付け直し）が取り消され、DB は Sprint 2 の状態のまま残る。`docker compose exec -T db psql -U scb -d scb -c 'select count(*) from drizzle.__drizzle_migrations' -c '\dt'` で、適用履歴が2件・新しい4テーブル（§2.12〜§2.15）が無いことを確かめる。違っていたら（履歴が3件、または新しい表が一部だけある）この手順を使わず、止めて報告する
     3. api を止める: `docker compose stop api`（直している間に、保存などで api がまた当てに行かないように）
     4. ぶつかる名前を洗い出す: 次の SQL は、`0002` と同じ式で付け直した後の名前（`new_name`）を作り、比べ方（§2.7）で同じになる行をすべて出す（DB は書き換えない）。`docker compose exec -T db psql -U scb -d scb` に標準入力で渡す
        ```sql
        WITH ranked AS (
          SELECT id, name, created_at,
            row_number() OVER (
              PARTITION BY lower(regexp_replace(normalize(name, NFKC), ' {2,}', ' ', 'g'))
              ORDER BY created_at, id::text COLLATE "C"
            ) AS n
          FROM peer_groups
        ), renamed AS (
          SELECT id, name, created_at, n,
            CASE WHEN n > 1
              THEN left(name, 40 - char_length('（' || n || '）')) || '（' || n || '）'
              ELSE name END AS new_name
          FROM ranked
        ), compared AS (
          SELECT *, lower(regexp_replace(normalize(new_name, NFKC), ' {2,}', ' ', 'g')) AS cmp
          FROM renamed
        )
        SELECT id, name, new_name, n, created_at
        FROM compared
        WHERE cmp IN (SELECT cmp FROM compared GROUP BY cmp HAVING count(*) > 1)
        ORDER BY cmp, created_at;
        ```
        - 例: 「防災」（古い方）・「防災」（新しい方）・「防災(2)」があると、新しい方の「防災」（`n` が 2、`new_name` が「防災（2）」）と「防災(2)」（`n` が 1、`new_name` は元のまま）の2行が出る
     5. 名前を直す: 出た行のうち、**`n` が 2 以上の行（`0002` が番号を付けようとするグループ）**の名前を、人が決めたほかと重ならない名前に変える（例: 「防災」→「防災 南地区」）。`n` が 1 の行（元から番号らしい名前を持っていたグループ）は変えない。こうすると、そのグループは `0002` で番号が付かなくなる。名前は §2.7 の決まり（前後の空白を除いて1〜40文字）を守る。1件ずつ id を指定して直す: `UPDATE peer_groups SET name = '<新しい名前>' WHERE id = '<出た行の id>';`（id・メンバー・お知らせは変わらない。お知らせは新しい名前で出る）。どのグループをどの名前からどの名前に直したかを作業の報告に書く
     6. もう一度4の SQL を流し、**0行**になることを確かめる（直した名前がまたほかとぶつかっていれば行が出るので、5に戻る）。同じ組の名前を1つ直すと、その組の後ろのグループの番号（`n`）が1つずつ繰り上がるので、直したのとは別の行が出ることがある（例: 「防災」が3つと「防災(2)」がある時、2つ目を直すと3つ目が `n` = 2 になって「防災(2)」とぶつかる）。そのときも 5 に戻る（サイクル2 総合レビュー 提案3）
     7. 起動し直す: `docker compose up -d --build --wait`、終了コードが0。`docker compose logs --tail=50 api` にマイグレーションの適用の行があり、エラーの行が無い。2の SQL で適用履歴が3件・新しい4テーブルがあることを確かめる。その後は §3.3 の6 (e)（T3-1-05）の残りの確かめ（未読の件数・お知らせ）を続ける
     - この手順で直すのは開発 DB・確かめ専用の DB だけ。テスト（T3-1-04）の DB はテストの中で作って消すので対象外。機能レビュー会の前にシードし直す DB（§4.5 の4つの名前は互いに違う）では、そもそも起きない
   - 理由: マイグレーションを止めずに当てられ、ピアグループの id が変わらない（画面で開いていたグループ・ログインはそのまま）。どちらが先に作られたかは名前で分かる。シード（§4.5）の4つの名前は互いに違うので、シードし直した DB では何も起きない
5. ピアグループの名前の一意のインデックス `peer_groups_name_key_uq` を作る（§2.7）
6. 完了の条件: (a) `db/migrations/0002_*.sql` に `DROP TABLE` が無い (b) `meta/0002_snapshot.json` と `schema.ts` が一致し、受入条件 T1-4-01（ずれ検知）が通る (c) 空の `scb_test` に `0000`〜`0002` を当てた結果で T3-1-03・FB2-1-05・PG-7-16 が通る (d) Sprint 2 の状態（`0000`・`0001` だけを当てた DB に、同じ名前のグループ・返事待ちの申請を入れたもの）に `0002` を当てた結果で T3-1-04・FB2-1-06 が通る (e) 開発 DB への適用を T3-1-05（手動）で確かめる
   - (d) の作り方（tester が決めてよい）: マイグレーションのフォルダを一時的な場所に写し、`meta/_journal.json` の `0002` の項目を除いたものを `0000`・`0001` だけの版として使う。テスト専用の空の DB（名前は `_test` で終わる別の名前。テストの中で作って最後に消す。S0-1-50 と同じ扱い）に、`0000`・`0001` の版を当て、データを入れ、全部の版（`0002` まで）を当てる

### 3.4 Sprint 4 のマイグレーション（無し）
- Sprint 4 は表・列・制約・インデックスを変えないので、新しいマイグレーション（`0003_*`）を作らない。`schema.ts` も変えない
- 確かめ方: Sprint 4 の作業の後に `docker compose exec api npm run db:generate` を一回限りのコンテナで実行しても新しいファイルができないこと（受入条件 T1-4-01 のずれ検知がそのまま通ること）。開発 DB・シードの作り直しは要らない

### 3.5 Sprint 5 のマイグレーション（無し）
- Sprint 5（スマホ対応・E2E・FB4-1・T5-1〜T5-3）は画面と E2E の作業で、API（`spec/openapi.yaml` 0.5.0 のまま）も表・列・制約・インデックスも変えない。新しいマイグレーションを作らず、`schema.ts` も変えない。確かめ方は §3.4 と同じ
- E2E は開発 DB `scb` にシードを入れ直して使う（§4.6。ADR 0012）。表は足さない

### 3.6 Sprint 6 のマイグレーション（無し）
- Sprint 6（ネットワーク表示・T6-1〜T6-4）は画面の作業で、API の応答の形（`spec/openapi.yaml` は 0.5.1 で説明だけを足した）も表・列・制約・インデックスも変えない。新しいマイグレーションを作らず、`schema.ts` も変えない。確かめ方は §3.4 と同じ
- シードも変えない。ネットワーク表示のまとまりは、今のシードの「同じサブネットの中でインターフェースが重なりやすい」分布（§4.2）で見える見込み（受入条件 S2-3-41・S2-3-60）

## 4. ダミーデータ方針（シード）
`docker compose up -d --build --wait` で api が healthy（マイグレーション完了）になった後、`docker compose exec api npm run db:seed`（`tsx src/db/seed-cli.ts`）で開発 DB `scb` に投入する。固定値の正本は `seed-catalog.ts` とこの節（§4）で、両者を一致させる。実装計画 Task 5 は Sprint 0 時点の記録であり、以後は更新しない。

### 4.1 構成（物理モデル側のインターフェース）
| 要素 | 内容 |
|---|---|
| `buildSeedData(): SeedData`（`seed-data.ts`） | DB 不要の純関数。乱数は固定シードで、何度呼んでも同じ結果。ピア・インターフェース・ピアグループの uuid は固定の文字列と名前のハッシュから決定的に作る（`gen_random_uuid()` に任せない。§4.4） |
| `SeedData` | `{ subnets: string[]; interfaces: SeedInterface[]; peers: SeedPeer[]; connections: [string, string][]; pendingRequests: { from: string; to: string; message: string }[]; peerGroups: SeedPeerGroup[]; groupInvitations: SeedGroupInvitation[] }`。`SeedPeer`・`SeedInterface`・`SeedPeerGroup` は `id`（uuid の正規形）を持つ。つながり・申請・ピアのインターフェース・グループのメンバー・誘いは名前で参照する。型の細部（日時の持ち方など）は developer が決めてよい |
| `seed(db): Promise<SeedSummary>`（`seed.ts`） | **1つのトランザクションの中で**、業務テーブル（Sprint 3 で14）を名前で明示して TRUNCATE してから投入する（Drizzle の適用履歴は消さない）。途中で失敗したら全体を取り消し、投入前の内容のまま残す（T2-1） |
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
| お知らせ | 各ピアグループの作成のお知らせを、作った人を除く全49人に1件ずつ（4 × 49 = 196件。既読）。返事待ちの誘いのお知らせ1件（山田 太郎宛、未読）。辞退済みの誘いのお知らせ1件（既読）と、その辞退を誘った人に知らせる `group_invitation_declined` 1件（中村 健太宛、既読。Sprint 3）。山田 太郎宛の返事待ちの申請3件それぞれの `connection_request` 3件（山田 太郎宛、未読。Sprint 3）。合計202件 |
| 接続・接続の申請・賛否（Sprint 3） | 入れない（0件）。デモ（機能レビュー会で見せること 3・4）はその場で申請する。§4.3 の Sprint 3 の条件はシードの今のグループで満たす |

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
  - `山田 太郎` の未読のお知らせはシードの直後に1件（返事待ちの誘い）（Sprint 3 で4件。下の「Sprint 3 のデモ」）。デモの手順 3 で別のピアがお知らせを開いた時、新しいグループのお知らせが未読として目立つように、シードの作成のお知らせは既読にしておく
  - `山田 太郎` を中心にした network（depth=3）に、シードのピアグループが3つ以上出る（受入条件 PG-6-07）
- Sprint 3 のデモ（機能レビュー会で見せること 1〜4）のための条件
  - 上の `佐藤 花子` の条件（山田 太郎とつながっていない・2ホップ・どちら向きの申請も無い）がそのまま、デモ 1・2（山田 太郎 → 佐藤 花子への申請・取り消し）の前提になる
  - `山田 太郎` の未読のお知らせは、シードの直後に4件（返事待ちの誘い1件・返事待ちの申請3件）。どれも返事が要るので、開いただけでは減らない（ADR 0010）
  - 「防災テックの会」はメンバー4人（山田 太郎・鈴木 一郎・山崎 誠・高橋 涼）。デモ 3（佐藤 花子 → 防災テックの会）で、2人の賛成では成立せず（ちょうど半数）、3人目で成立することを見せられる。`佐藤 花子` はどのグループのメンバーでもないので `CONNECT_OWN_GROUP` にならない
  - デモ 4（グループ → グループ）は「防災テックの会」（4人）→「まちの実証実験ラボ」（3人）で行える。2つのグループに両方入っている人はいない
  - シードには接続（§2.12・§2.13）も接続の申請も無いので、デモの前は「防災テックの会」と誰も・どのグループとも接続していない
- Sprint 4 のデモ（機能レビュー会で見せること 1・2。探す・候補の強調）のための条件（受入条件 S2-1-15 で確かめる。満たさない時は developer がシードのピアの所属・自己紹介・インターフェースを直し、§4.2・§4.3 のほかの条件を崩していないことを seed のテストで確かめる。直したらこの節に書く）
  - `山田 太郎` がキーワード「防災」だけで探すと、候補が1人以上いて、そのうち1人以上は `山田 太郎` から2次か3次（シードの直後の図に入っていて、強調が見える）
  - `山田 太郎` が、`佐藤 花子` と共通のインターフェース（§4.3 の2つ以上のうち1つ）だけで探すと、`佐藤 花子` が候補に入る（デモ 1 の「候補を選んで申請する」の相手。`佐藤 花子` は2次なので図で強調される）
  - `山田 太郎` がサブネットだけで探すと、そのサブネットの人のうち1次の人が候補に出ない（デモ 2）ことを見せられるよう、`山田 太郎` の1次の人が1人以上いるサブネットがある（`山田 太郎` と同じ `IT` で足りる見込み。受入条件 S2-1-15 (4) で、`IT` に `山田 太郎` の1次の人が1人以上いて `peers` に入らないことを確かめる）
  - 条件を付けずに探すと、候補の人数は `50 − 1 − 山田 太郎の1次の人数`（全員が50人以内なので `peerTotal` と `peers` の件数が同じ）
  - ピアグループの候補（ADR 0011 ユーザー決定 2。今のシードのまま満たす。シードを直す必要は無い）: 条件を付けずに探すと、`groups` は「防災テックの会」（`山田 太郎` がメンバー）を除く3個で、`groupTotal` 3。「まちの実証実験ラボ」は `山田 太郎` あての返事待ちの誘い（§4.5）があるので `pendingInvitation` が null でない（ユーザー決定 9 の印をデモで見せられる）。シードには接続も接続の申請も無いので、どのグループも `pendingRequest` は null
  - サブネットでピアグループを絞る（ADR 0011 ユーザー決定 7。今のシードのまま満たす）: `山田 太郎` が `subnet=IT` で探すと、`groups` が「子どもの居場所づくり」（`IT` の `鈴木 一郎` がメンバー）だけで `groupTotal` 1。「防災テックの会」は `IT` のメンバー（`山田 太郎`・`鈴木 一郎`・`高橋 涼`）がいても、`山田 太郎` がメンバーなので出ない。グループの判定は、`peers` に出ない人（自分の1次）も数える（`鈴木 一郎` が `山田 太郎` の1次なら、デモ 2 で「1次の人は出ないが、その人のいるグループは出る」を見せられる。つながりはシードの乱数で決まるので、1次かどうかは S2-1-15 (4) で記録する）。`subnet=日本の自治体` では「まちの実証実験ラボ」（`森 由美`）だけが出る（「防災テックの会」の `山崎 誠` は同じく除かれる）。§4.5 のメンバー・§4.2 のサブネットを変えた時は、この条件を満たすか確かめ直す
  - キーワード「防災」で探すと、`groups` に「防災テックの会」が出ない（自分がメンバー。「防災」を名前・目的・インターフェースに持つのはこのグループだけなので `groups` は空の見込み。デモでグループの一覧が空になっても、条件なし・インターフェースで探す時にグループの一覧を見せる）

### 4.4 投入の性質
- 決定的: `buildSeedData()` を2回呼ぶと深い比較で等しい（id を含む）
- id: ピア50人・インターフェース30個・ピアグループ4個の id は、固定の文字列と名前（ピア名・インターフェース名・グループ名）のハッシュ（SHA-256）から決定的に作る uuid（バージョン4・バリアントのビットを立てた小文字・ハイフン付きの正規形）。乱数の消費順に依存しないため、ピアやインターフェースを足しても既存の id は変わらない。84個はすべて異なる。`seed` はこの id をそのまま insert する。connection_requests・group_invitations・notifications の id は既定値 `gen_random_uuid()` でよい
  - 理由: Sprint 1 では Cookie にピアの id を入れる。`db:seed` をやり直しても同じ名前のピアは同じ id になり、ログイン中のブラウザの Cookie が無効にならない（設計レビュー R3 指摘11）。ピアグループの id も固定にして、画面で開いていたグループが入れ直しの後も開ける
  - **ピアの id の作り方（固定の文字列とハッシュの入力）は Sprint 2 の名前の変更で変えない**。インターフェースの id の作り方も変えない（固定の文字列は旧名の `tag` のまま残す。値を変えると id が変わるだけで得るものが無い。変える場合は ADR 0008 に追記する）
  - その固定の文字列は、意味の分かる名前の定数（例: 「旧名のまま残すインターフェースの id の名前空間」を表す名前）1か所に置き、値を残す理由をコメントに書く。ピアグループの id の固定の文字列は新しい名前でよい（Sprint 2 で初めて作るため）。受入条件 PG-1-06 の `git grep` では、この定数の値の行だけを除いてよい
- 冪等: 投入前に業務テーブル（Sprint 3 で14）を TRUNCATE する。2回続けて実行してもエラーにならず、件数・内容・ピアとインターフェースとピアグループの id が同じに戻る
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
  - 辞退済み: 「試合の日をもっと楽しく」で 中村 健太 → 吉田 優花（`responded_at` あり、お知らせは既読）。Sprint 3 から、中村 健太宛の `group_invitation_declined`（きっかけの人は吉田 優花、既読、`created_at` は誘いの `responded_at`）も入れる
- 返事待ちの申請（§4.2 の3件）のお知らせ（Sprint 3）: それぞれ `connection_request`（山田 太郎宛、きっかけの人は送り手、未読、`created_at` は申請の `created_at`）
- 上の表の人が `seed-catalog.ts` のピア名と一致しない場合（名前を改めた等）は、§4.3 の条件を満たす別の人に置き換えてよい。置き換えたらこの表を直す

### 4.6 E2E とシード（Sprint 5。ADR 0012）
- E2E（`e2e/`、Playwright）は、各テストの始めと E2E の全体の終わりに、開発 DB `scb` へシード（§4.1 の `seed`。`npm run db:seed -w @scb/api`）を入れ直す。シードは冪等で id も変わらない（§4.4）ので、テストの始めの状態はいつもシードの直後と同じになり、終わった後の開発 DB もシードの直後の状態で残る
- E2E のデモシナリオ（受入条件 S4-2-01・S4-2-02）は §4.3 の次の条件に頼る。シードを直す時はこれを崩さないこと（崩す時は E2E と受入条件を同じ変更で直す）
  - `山田 太郎` と `佐藤 花子` はつながっておらず、どちら向きの申請も無い。`佐藤 花子` は `山田 太郎` から2ホップで、共通のインターフェースが2つ以上ある（その1つだけで探すと `佐藤 花子` が候補に出る）
  - `佐藤 花子` の未読のお知らせはシードの直後に 0件（§4.2 のお知らせは、作成のお知らせが既読で、誘い・申請のお知らせは `佐藤 花子` 宛でない）。E2E は申請の後に 1件になることを確かめる
- E2E が使うインターフェースの名前は、tester が `seed-catalog.ts` から選んでテストの定数に書く（`山田 太郎` と `佐藤 花子` に共通のもの）。シードの乱数で決まる値（つながり・似ている度の数）はテストに書かない
- E2E を流すと、手で作った開発 DB の状態は消える（ADR 0012 の人の確認 1）
