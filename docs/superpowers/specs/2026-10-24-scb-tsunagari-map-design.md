# SCB つながりマップ MVP 設計書

- 作成日: 2026-10-24
- 状態: レビュー待ち
- 対象: サブプロジェクト1「ピア（人）のつながり可視化・探索・接続」MVP

## 1. 目的と範囲

### 1.1 背景
2040年問題（人口減・人手不足・財政難）により地域が疲弊する中、「共助」型の地域共創社会が求められている。
既存の地域活動は「つよいつながり（縦ぐし・同質・中央集権）」に偏り、活動が連携せず、キーパーソンや補助金が失われると崩壊する。
SCB 理論は「ゆるやかなつながり（横ぐし・多様・自律分散・ブローカレス）」を重視し、
「利用者がつながった結果がプラットフォームになる（利用者＝PF）」という思想をとる。

### 1.2 この MVP の目的
社内・関係者向けのデモ／機能レビューで、上記の構想を **ダミーデータで体験として伝える** こと。

### 1.3 成功基準
- `docker compose up` だけで起動し、約50人のダミーデータで動く
- レビュー会で「探す → 申請 → 承認 → グラフに反映」を PC とスマホの両方で通しで見せられる
- つながりの **強さ・多さ・深さ** がグラフ上で一目で読み取れる

### 1.4 範囲
| 対象 | 対象外（将来のサブプロジェクト） |
|---|---|
| ピア（人）のプロフィールと社会関係資本タグ | ピアグループ／サブネット運営機能 |
| つながりの可視化（自分中心・他者中心） | 公開範囲設定 |
| タグ・キーワード・サブネットでの探索 | 地域貢献ポイント・トークン・Web3 |
| つながり申請・承認・辞退・取消 | 自治体事例共有、データ連携（秘匿化） |
| デモ用簡易ログイン | 本格認証、課金 |

## 2. ドメインモデル

### 2.1 用語
- **ピア**: プラットフォームの参加者（MVP では人のみ）
- **社会関係資本タグ**: ピアが持つ「思い（thought）」「技術（skill）」「活動（activity）」のタグ
- **サブネット**: 立ち上げ単位の区分（例: 熊本ヴォルターズ、自治体、IT、パブリック、トライアル）。MVP ではピアの属性で、検索の絞り込みにのみ使う
- **つながり**: 承認された無向の関係

### 2.2 つながりの3指標
| 指標 | 定義 | 表示 |
|---|---|---|
| 強さ | 2ピアのタグ集合の Jaccard 係数 `|A∩B| / |A∪B|`（0〜1）。両者ともタグ0件なら 0 | 線の太さ。画面上の呼称は「似ている度」 |
| 多さ | 直接のつながり数（degree） | ノードの大きさ |
| 深さ | 中心ピアからの最短ホップ数（1〜3） | 同心円のリング／ネットワーク表示では色の濃淡。画面上は「1次・2次・3次」 |

強さは保存せず、API が都度計算する。強さは「つながりの線」だけでなく、検索結果の並び順（自分との類似度）にも使う。

### 2.3 データモデル（PostgreSQL 16）
```
peers(id uuid PK, name text, affiliation text, area text, bio text,
      subnet text, created_at timestamptz)
tags(id uuid PK, category text CHECK IN ('thought','skill','activity'), name text,
     UNIQUE(category, name))
peer_tags(peer_id FK, tag_id FK, PK(peer_id, tag_id))
connection_requests(id uuid PK, from_peer_id FK, to_peer_id FK, message text,
      status text CHECK IN ('pending','accepted','declined','cancelled'),
      created_at timestamptz, responded_at timestamptz NULL)
      部分ユニーク: 2人の間の pending は向きを問わず最大1件（LEAST・GREATEST の式インデックス WHERE status='pending'。正本は docs/design/data-model.md §2.4）
connections(peer_a FK, peer_b FK, created_at timestamptz,
      PK(peer_a, peer_b), CHECK (peer_a < peer_b))
```

### 2.4 申請の状態遷移
```
pending ──accept（受け手）──▶ accepted   → connections に登録（同一トランザクション）
pending ──decline（受け手）─▶ declined
pending ──cancel（申請者）──▶ cancelled
```
- 自分宛・既接続・同方向の pending 重複 → 409
- 相手から自分への pending がある状態で申請 → その相手の申請を accepted にし、新規申請も accepted として記録、connections を作成（相互申請の自動成立）
- 権限外の accept/decline/cancel → 403、pending 以外への操作 → 409
- declined / cancelled の後は再申請できる

## 3. システム構成

### 3.1 リポジトリ構成（npm workspaces モノレポ）
```
scbplatform_v2/
├─ docker-compose.yml        db / api / web
├─ .env.example              DB接続情報、Cookie署名鍵
├─ spec/openapi.yaml         API仕様（論理モデルの正本）
├─ db/migrations/            drizzle-kit が生成するマイグレーション
├─ docker/                   開発用イメージと DB 初期化 SQL
├─ scripts/                  init-env.sh（環境変数ファイルの生成）など
├─ packages/
│  ├─ shared/                openapi-typescript で生成した型
│  ├─ api/                   Hono + Drizzle ORM + zod
│  │   └─ src/{routes,domain,db}/
│  └─ web/                   React + Vite + Cytoscape.js
│      └─ src/{components,features,api,styles}/
├─ e2e/                      Playwright デモシナリオ
└─ docs/                     設計書・バックログ・スプリント・レビュー・ADR
```

### 3.2 コンテナ
| サービス | イメージ | ポート | 備考 |
|---|---|---|---|
| db | postgres:16-alpine | 5432 | 名前付きボリューム |
| api | node:22 | 3000 | ソースをマウント、tsx watch、起動時にマイグレーション |
| web | node:22 | 5173 | ソースをマウント、Vite dev server、`/api` を api にプロキシ |

### 3.3 仕様ファースト
`spec/openapi.yaml` を先に更新し、`npm run gen:types` で `packages/shared` を生成、api / web はその型を使う。
仕様と実装が食い違えば実装を直す。仕様変更は ADR（`docs/decisions/`）を残す。
これは資料の「論理モデルと物理モデルの分離」「仕様はオープン」「ベンダーが競える余地」を小さく実践するもの。

### 3.4 API（`/api/v1`）
| メソッド・パス | 説明 |
|---|---|
| `GET /peers` | ログイン候補一覧（id, name, affiliation, subnet） |
| `POST /session` `{peerId}` / `DELETE /session` | 簡易ログイン／ログアウト（署名付き Cookie） |
| `GET /me` | ログイン中ピア＋未処理の受信申請数 |
| `GET /peers/{id}` | プロフィール、タグ、自分との類似度、ホップ数、共通の知人 |
| `GET /peers/{id}/network?depth=1..3` | 指定ピア中心のグラフ（既定 depth=2） |
| `GET /search?q=&tags=&subnet=` | 類似度降順、自分と既接続者を除外、最大50件 |
| `GET /tags` | 種別ごとのタグ一覧 |
| `POST /connection-requests` `{toPeerId, message}` | 申請 |
| `GET /connection-requests?box=inbox\|outbox` | 受信／送信一覧（pending を先頭） |
| `POST /connection-requests/{id}/accept\|decline\|cancel` | 状態変更 |

network の応答:
```json
{
  "center": "uuid",
  "nodes": [{ "id": "uuid", "name": "佐藤 花子", "hop": 2, "degree": 5,
              "tags": [{ "category": "skill", "name": "データ分析" }] }],
  "edges": [{ "source": "uuid", "target": "uuid", "strength": 0.42 }]
}
```
- nodes は中心からホップ数 ≤ depth のピア（中心は hop=0）。edges はそれらのピア同士の connections すべて
- `degree` は表示範囲内ではなく、そのピアの全体での直接つながり数
- キーワード検索 `q` は name / affiliation / bio / タグ名の部分一致
- ログイン不要なのは `GET /health`、`GET /peers`、`POST /session`、`DELETE /session`（壊れた Cookie でも必ずログアウトできるようにするため。ADR 0007）。それ以外を未ログインで呼ぶと 401
- network の応答には `depth` も含める（詳細は docs/design/network.md と spec/openapi.yaml）

### 3.5 エラー
- 形式は `{ "code": "ALREADY_CONNECTED", "message": "すでにつながっています" }`
- 400（入力不正・zod）、401（未ログイン）、403（権限外）、404（存在しない）、409（状態競合）、413（本文が上限を超える。上限はパスごとに決める）、503（DB に接続できない）
- 未定義のパス・未対応のメソッド（どちらも 404 `NOT_FOUND`。405 は使わない）や想定外の例外（500 `INTERNAL_ERROR`）も同じ `{code, message}` 形式で返す。Hono の 4xx 例外は status を保つ（ADR 0005）
- HEAD は GET と同じ判定で本文なし（Hono の標準。ADR 0005）
- Web は message をトーストで表示。予期しないエラーは「時間をおいて再度お試しください」

### 3.6 認証（デモ用）
- `POST /session` で選んだピアの id を HMAC 署名付き Cookie（httpOnly, SameSite=Lax）に入れる。署名鍵は `.env`
- パスワードなし。本番利用は想定しない（画面に「デモモード」と明示）

## 4. 画面

### 4.1 レスポンシブ構成
- **PC（幅1024px以上）**: ヘッダー（タイトル、🔔件数、ユーザー切替）＋3ペイン
  - 左「探す」: キーワード、タグ（思い・技術・活動）、サブネット、候補リスト（似ている度付き）
  - 中央「グラフ」: 同心円⇔ネットワークのタブ切替、指標サマリ（多さ・3次までの人数）。人数は表示中の中心からの値（詳細の何次かは自分から）
  - 右「詳細」: 選択ピアのプロフィール、似ている度、何次か、共通の知人、「つながりたい」「この人のつながりを見る」
- **スマホ**: グラフ全画面＋下タブ（つながり／探す／申請／自分）。ノードをタップすると下から詳細シート
- 申請一覧（受信・送信）は PC ではヘッダー🔔から開くパネル、スマホでは「申請」タブ

### 4.2 グラフ表現（Cytoscape.js）
| 要素 | 表現 |
|---|---|
| 自分（中心） | オレンジ |
| ノードの大きさ | degree に比例（下限・上限あり） |
| 線の太さ | strength に比例 |
| 同心円表示 | hop をリングに対応（リングは横長の楕円。名前を横書きで並べられるよう横に広げる。2026-10-26 ユーザー決定。詳細は docs/design/ui/graph-style.md）。リングの半径は hop ごとに固定（外側の段が空でも詰めない） |
| ネットワーク表示 | `cose` レイアウト、ノード色は hop の濃淡 |
| 検索候補 | 黄色で強調 |
| タグ種別色 | 思い=緑系、技術=黄系、活動=紫系 |

グラフ以外でも同じ情報に到達できるよう、詳細ペインと候補リストで全操作を可能にする（アクセシビリティ）。

### 4.3 ダミーデータ
- 約50人、約30タグ（思い・技術・活動を各10前後）、サブネット 5 種
- サブネット内は密、サブネット間は少数の「横ぐし」役のピアがつなぐ分布にする
- 受信申請が数件ある状態から始め、デモで承認を見せられるようにする

## 5. 開発プロセス

### 5.1 エージェント体制
| 役割 | 実体 | 主な成果物 |
|---|---|---|
| オーケストレーター | メインセッション＋`/sprint` | `docs/sprints/sprint-N.md`、バックログ更新、コミット |
| 設計 | `architect` | `spec/openapi.yaml`、`docs/design/`、ADR、受入条件 |
| デザイン | `ui-designer` | `docs/design/ui/`、`tokens.css` |
| テスト | `tester` | Vitest / Playwright のテスト、実行結果 |
| 開発 | `developer` | `packages/*/src/`、`db/`、Docker 構成 |
| レビュー | `reviewer` | 批評役。設計・UI・テスト・コードへの重大度付き指摘（読み取り専用） |

### 5.2 スプリントの流れ
計画（**人の承認**）→ 設計（設計レビュー）→ デザイン（デザインレビュー）→ テスト設計（テスト設計レビュー）→ 開発 → 動作確認・デバッグ → 最終レビュー → 機能レビュー会（**人のフィードバック**）→ コミット・ふりかえり。

### 5.3 3サイクル（工程全体を3回通す）
設計→設計レビュー→デザイン→デザインレビュー→テスト設計→テスト設計レビュー→開発→コードレビュー→動作確認・デバッグ→総合レビューの一連の流れを1サイクルとし、3サイクル回す（2026-10-26 にユーザーの指示で「各フェーズを3ラウンド」から変更）。

| サイクル | 重点 |
|---|---|
| 1 作成 | 各担当が成果物を作り、各レビューの指摘をそのサイクルのうちに反映する |
| 2 見直し | 後の工程で分かったことを踏まえ、各担当が自分の成果物の改善点・不備・考慮不足を洗い出して直す。レビューは前サイクルの指摘の反映確認と、見ていない観点を中心にする |
| 3 仕上げ | 残る不備・考慮不足をなくして確定する。動作確認はゼロからの再現とデモ手順の通し、総合レビューは劣化の確認と保守性・一貫性も見る |

各工程の指摘数と主な変更は `docs/sprints/sprint-N.md` のサイクルログに残し、ふりかえりで効果を確認する。サイクル3の後も `[重大]` 指摘が残る場合は人に確認する。
詳細は `.claude/skills/sprint/SKILL.md`、`feature-review`、`api-change` を参照。
### 5.4 スプリント計画
| Sprint | ゴール |
|---|---|
| 0 | 開発基盤（Docker、モノレポ、仕様→型生成、テスト・Lint、ダミーデータ） |
| 1 | つながりを見る（ログイン、同心円、詳細、他者中心表示） |
| 2 | 相手を探す（検索、候補強調、ネットワーク表示切替） |
| 3 | つながる（申請・承認・辞退・取消、🔔） |
| 4 | スマホ対応とデモ仕上げ（E2E デモシナリオ） |
ストーリーと受入条件の正本は `docs/backlog.md`。

## 6. テスト方針
- **単体（Vitest）**: Jaccard 計算、申請の状態遷移、Cytoscape 要素への変換などの純関数
- **API 結合（Vitest＋テスト用DB）**: 全エンドポイントの正常系と 400/401/403/404/409、相互申請の自動成立、承認のトランザクション
- **Web コンポーネント（Vitest＋Testing Library）**: 3ペイン／スマホの切替、詳細表示、申請ボタンの状態
- **E2E（Playwright）**: デモシナリオ「山田でログイン → 探す → 佐藤に申請 → 佐藤に切替 → 承認 → 双方のグラフに反映」を PC幅とスマホ幅で
- テスト名にストーリーID を含め、受入条件との対応を追えるようにする

## 7. 性能・制約
- 想定規模は数百ピアまで。再帰CTE（最大3ホップ）とアプリ内の Jaccard 計算で十分とし、超える場合はグラフDB等を ADR で検討する
- 秘密情報は `.env` から読み、`.env.example` のみコミットする
