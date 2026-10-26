# データモデル（PostgreSQL 16）

- 正本: 設計書 `docs/superpowers/specs/2026-10-24-scb-tsunagari-map-design.md` §2.3 を具体化したもの
- 対象: Sprint 0 で全テーブルを作成する（API から使うのは Sprint 1 以降）
- 物理モデルである。API の応答形（論理モデル）は `spec/openapi.yaml` が正本で、列名・型をそのまま API に出さない
- Drizzle のスキーマ定義（`packages/api/src/db/schema.ts`）はこの文書に合わせる。食い違ったらこの文書を正とし、変える場合は ADR を残す
- 実装計画 `docs/superpowers/plans/2026-10-24-sprint0-kiban.md` の Task 4・5 と一致させている。計画側の固定値（件数・名前等）を変える場合は両方を直す

## 0. テーブルと Drizzle の対応・データベース
| テーブル（DB） | Drizzle のエクスポート名 |
|---|---|
| peers | `peers` |
| tags | `tags` |
| peer_tags | `peerTags` |
| connection_requests | `connectionRequests` |
| connections | `connections` |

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
| 文字列 | `text`。長さ制限は DB ではなく API の zod で行う（必要になったスプリントで決める） |
| 任意項目 | 表示用の任意文字列は `NOT NULL DEFAULT ''`（NULL と空文字の二重表現を避ける）。意味のある「未設定」がある列のみ NULL 可 |
| 外部キー | 削除時 `ON DELETE CASCADE`（MVP にピア削除機能はないが、テスト・シードの後片付けを単純にするため） |
| 列挙値 | `text` + `CHECK`（PostgreSQL の enum 型は値追加のマイグレーションが重いため使わない） |
| 命名 | テーブル・列は snake_case 複数形テーブル。制約名は Drizzle の既定に従う |

## 2. テーブル定義
- 計画 Task 4 が求める制約（`tags.category` と `connection_requests.status` の CHECK、`connections` の `CHECK (peer_a < peer_b)`、pending の部分ユニーク、`UNIQUE (category, name)`）は必須で、`schema.test.ts` で検証する
- それ以外の制約（空文字禁止、`from_peer_id <> to_peer_id`、`status` と `responded_at` の整合）とインデックスは、設計書 §2.3 を壊さない範囲で本書が追加したもの。シードはこれらも満たす。制約は `schema.test.ts` で検証する（インデックスは検証しない）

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
- `subnet` は将来サブネット運営機能でテーブル化しうるが、MVP は YAGNI で文字列属性とする

### 2.2 tags（社会関係資本タグ）
| 列 | 型 | NULL | 既定値 | 説明 |
|---|---|---|---|---|
| id | uuid | NOT NULL | `gen_random_uuid()` | PK |
| category | text | NOT NULL | — | `thought`（思い）/ `skill`（技術）/ `activity`（活動） |
| name | text | NOT NULL | — | タグ名 |

- 制約: `CHECK (category IN ('thought','skill','activity'))`、`UNIQUE (category, name)`、`CHECK (name <> '')`
- インデックス: UNIQUE 制約のインデックスで足りる

### 2.3 peer_tags（ピアのタグ）
| 列 | 型 | NULL | 既定値 | 説明 |
|---|---|---|---|---|
| peer_id | uuid | NOT NULL | — | FK → peers.id（CASCADE） |
| tag_id | uuid | NOT NULL | — | FK → tags.id（CASCADE） |

- 制約: `PRIMARY KEY (peer_id, tag_id)`
- インデックス: `peer_tags_tag_id_idx (tag_id)`（タグでの検索用。peer_id 側は PK 先頭列で賄う）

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

### 2.6 保存しないもの
- 強さ（Jaccard 係数）、多さ（degree）、深さ（ホップ数）は保存せず、API が都度計算する（設計書 §2.2）。数え方の定義は `docs/design/network.md`
- ログインの状態（セッション）も保存しない。署名付き Cookie だけで表す（ADR 0007）
- Sprint 1 でのテーブル・列・インデックスの変更は無い（マイグレーションの追加なし）。T1-4 の「schema.ts とマイグレーションのずれの検知」は §3 の生成手順を確かめるテストで、スキーマは変えない

## 3. マイグレーション方針
| 項目 | 方針 |
|---|---|
| 正本 | 設計の正本はこの文書（`data-model.md`）とする。Drizzle のスキーマ定義（`packages/api/src/db/schema.ts`）はマイグレーション生成の入力であり、この文書に合わせて作る。食い違いがあればこの文書を先に直してから `schema.ts` を直す（CLAUDE.md「仕様ファースト」） |
| 生成 | `docker compose exec api npm run db:generate`（drizzle-kit generate）。設定は `packages/api/drizzle.config.ts`、出力先は `db/migrations/`（`out: '../../db/migrations'`）。生成された SQL はコミットする |
| 手書き SQL | 部分ユニーク・CHECK などで Drizzle が表現できない／生成結果が意図と違う場合のみ、生成ファイルを修正またはカスタムマイグレーションを追加する。内容はレビュー対象 |
| 適用関数 | `runMigrations(pool: pg.Pool): Promise<void>`（`packages/api/src/db/migrate.ts`）。プールから接続を1本取り、その接続でマイグレーション用のアドバイザリロックを取ってから、同じ接続で未適用分を適用する。起動時の自動適用と `db:migrate` などが重なっても、後から来た方は先の適用の完了を待ち、その後は適用済みとして何もしない。失敗した接続はプールに戻さず切断する（切断でロックも解ける）。詳細は ADR 0004。手動適用は `npm run db:migrate` |
| 適用（開発） | api 起動時（`packages/api/src/index.ts`）に `runMigrations` で未適用分を自動適用する。失敗時は `isConnectionError(err)` で分岐する（ADR 0004）。true（接続できない）なら HTTP の待ち受けを続けたまま一定間隔で再試行し、完了までは health が 503（ADR 0005）。false（認証失敗・SQL の失敗など）なら日本語ログを出してプロセスを終了する（壊れたスキーマ・誤った設定で動かさない） |
| 接続不可の判定 | `isConnectionError(err: unknown): boolean`（`packages/api/src/db/migrate.ts`、DB 不要の純関数）。true は ECONNREFUSED / ENOTFOUND / EAI_AGAIN / 接続タイムアウト（プールの取得待ちとクライアントの接続の2種類の文言）/ SQLSTATE 57P03（DB 起動中）/ SQLSTATE 57P01（管理者による停止）/「Connection terminated unexpectedly」。それ以外（SQLSTATE 28P01 認証失敗、SQL エラー、Error でない値を含む）は false。詳細は ADR 0004 |
| 起動完了の待ち合わせ | compose の api に healthcheck（health が 200）を付け、起動は `docker compose up -d --build --wait` とする。health はマイグレーション完了まで 503 なので、`--wait` が戻った時点で5テーブルが存在する |
| シードとの関係 | `seed-cli` はマイグレーションを実行しない。前提は `--wait` で api が healthy になっていること。順序は `docker compose up -d --build --wait` → `docker compose exec api npm run db:seed` |
| 適用（テスト） | Vitest の `globalSetup`（`packages/api/src/test/global-setup.ts`）で `TEST_DATABASE_URL`（`scb_test`）に適用する。開発用 DB（`DATABASE_URL`）には触れない。接続先は純関数 `resolveTestDatabaseUrl(source: Record<string, string \| undefined>): string`（`packages/api/src/test/db.ts`）で決める。次のいずれかなら、DB に接続する前に日本語エラー（変数名 `TEST_DATABASE_URL` を含み、値は含まない）で停止する: 未設定（空文字を含む）／URL として解析できない／解析した DB 名（パスの先頭の `/` を除いた部分）が `_test` で終わらない／`DATABASE_URL` と同じ文字列。問い合わせ文字列（`?sslmode=...`）やホスト名の表記の違いでは判定がすり抜けない |
| テストの並列実行 | api の `vitest.config.ts` で `fileParallelism: false` とし、テストファイルを直列で実行する。`scb_test` は1つで、`reset` とシードの TRUNCATE が他のテストファイルの途中に入ると FK 違反・ロック待ち・件数ずれが起きるため（ADR 0004）。ファイル内のテストも既定どおり順に実行する。`fileParallelism: false` は1回の実行の中だけに効くため、別々の `npm test` どうしは `globalSetup` で取るテスト実行用のアドバイザリロックで直列にする（ADR 0004「同時実行の排他」） |
| テスト用ヘルパー | `createTestDb(): Promise<{ db; pool; reset }>`（`packages/api/src/test/db.ts`）。`resolveTestDatabaseUrl(process.env)` で接続先を決める（`globalSetup` と同じ停止条件）。`reset` は public スキーマの業務5テーブル `peers`, `tags`, `peer_tags`, `connection_requests`, `connections` を名前で明示して `TRUNCATE ... CASCADE` する。Drizzle の適用履歴（`drizzle` スキーマの `__drizzle_migrations`）は消さない（消すと次回の `globalSetup` が適用済みのマイグレーションを再実行して失敗するため） |
| 適用済みの変更 | コミット済みのマイグレーションファイルは書き換えない。変更は新しいマイグレーションを追加する（Sprint 0 中で未共有のものは例外として作り直してよい） |
| ロールバック | MVP では down マイグレーションを用意しない。開発 DB は `docker compose down -v` で作り直す |
| `drizzle-kit push` | 使わない（履歴が残らないため） |

## 4. ダミーデータ方針（シード）
`docker compose up -d --build --wait` で api が healthy（マイグレーション完了）になった後、`docker compose exec api npm run db:seed`（`tsx src/db/seed-cli.ts`）で開発 DB `scb` に投入する。固定値の正本は `seed-catalog.ts` とこの節（§4）で、両者を一致させる。実装計画 Task 5 は Sprint 0 時点の記録であり、以後は更新しない。

### 4.1 構成（物理モデル側のインターフェース）
| 要素 | 内容 |
|---|---|
| `buildSeedData(): SeedData`（`seed-data.ts`） | DB 不要の純関数。乱数は固定シードで、何度呼んでも同じ結果。ピアとタグの uuid は固定の文字列と名前のハッシュから決定的に作る（`gen_random_uuid()` に任せない。§4.4） |
| `SeedData` | `{ subnets: string[]; tags: SeedTag[]; peers: SeedPeer[]; connections: [string, string][]; pendingRequests: { from: string; to: string; message: string }[] }`。`SeedPeer` と `SeedTag` は `id`（uuid の正規形）を持つ。つながり・申請・ピアのタグは名前で参照する |
| `seed(db): Promise<SeedSummary>`（`seed.ts`） | 業務5テーブルを名前で明示して TRUNCATE してから投入する（Drizzle の適用履歴は消さない） |
| `SeedSummary` | `{ peers: number; tags: number; peerTags: number; connections: number; pendingRequests: number }` |
| `seed-cli.ts` | `seed` を実行し、`SeedSummary` の5項目を日本語で標準出力に表示する |

### 4.2 規模と分布
| 項目 | 値 |
|---|---|
| ピア | 50人。名前・所属・自己紹介は日本語の架空のもの（実在の個人名・団体名を使わない）。名前は全員異なる |
| タグ | 30件（thought / skill / activity 各10件）。タグ名は種別をまたいでも30件すべて異なる（シードではピアのタグを名前だけで参照するため。DB の制約は `UNIQUE (category, name)` のまま） |
| サブネット | 5種: `熊本ヴォルターズ`, `日本の自治体`, `IT`, `パブリック`, `トライアル`。各サブネットにピア5人以上 |
| ピアのタグ | 全ピアが3〜6件。同じサブネット内でタグが重なりやすく、似ている度に濃淡が出るようにする。濃淡の基準: つながっている2人のタグ集合の Jaccard 係数（共通タグ数 ÷ 和集合のタグ数）が 0.5 以上のつながりと 0.2 以下のつながりが、それぞれ1本以上ある |
| つながり | 60本以上。自己ループ・重複（向きを無視して同じ組）なし。サブネット内は密、サブネット間は「横ぐし」役のピア数人がつなぎ、サブネットをまたぐつながりは5本以上 |
| 申請 | `山田 太郎` 宛の pending が3件。3件の送り手は互いに異なり、いずれも山田 太郎とまだつながっていない |

### 4.3 デモのための固定条件
- デモの主役ピアは `山田 太郎`（Sprint 1 のログイン初期候補）
- `山田 太郎` から3ホップ以内（1〜3次）に20人以上いる（同心円デモの見栄え）
- デモの申請相手は `佐藤 花子`（Sprint 4 の E2E で山田 太郎から申請する相手）。次をすべて満たす
  - `山田 太郎` とつながっていない
  - つながりをたどった `山田 太郎` からの最短距離がちょうど2ホップ
  - `山田 太郎` との共通タグが2つ以上
  - `山田 太郎` と `佐藤 花子` の間に、どちら向きの申請も無い（status を問わない）。山田→佐藤の申請が相互申請として自動成立し、デモが壊れるのを防ぐため。したがって `佐藤 花子` は山田 太郎宛 pending 3件の送り手に含まれない

### 4.4 投入の性質
- 決定的: `buildSeedData()` を2回呼ぶと深い比較で等しい（id を含む）
- id: ピア50人・タグ30個の id は、固定の文字列と名前（ピア名・タグ名）のハッシュ（SHA-256）から決定的に作る uuid（バージョン4・バリアントのビットを立てた小文字・ハイフン付きの正規形）。乱数の消費順に依存しないため、ピアやタグを足しても既存の id は変わらない。80個はすべて異なる。`seed` はこの id をそのまま insert する。connection_requests の id は既定値 `gen_random_uuid()` でよい（Sprint 1〜3 は申請の id を保持し続けないため）
  - 理由: Sprint 1 では Cookie にピアの id を入れる。`db:seed` をやり直しても同じ名前のピアは同じ id になり、ログイン中のブラウザの Cookie が無効にならない（設計レビュー R3 指摘11）
- 冪等: 投入前に業務5テーブルを TRUNCATE する。2回続けて実行してもエラーにならず、件数・内容・ピアとタグの id が同じに戻る
- 整合: connections は `peer_a < peer_b` に並べ替えて入れる（uuid は §2.5 の正規形で比較）。申請は §2.4 の制約を満たす（pending のため `responded_at` は NULL）
- テストは開発 DB のシードに依存しない。`seed.test.ts` は `createTestDb` で `scb_test` に対して `seed` を実行する
