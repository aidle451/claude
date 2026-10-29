# Sprint 3 サイクル2 既存の DB への適用の確かめ（T3-1-05 / C3-T15）と、名前の付け直しがぶつかった時の手順の試し

- 担当: tester（モードC）
- 日時: 2026-10-29 8:47〜8:58（日本時間）
- 対象: ブランチ sprint/3、HEAD 3f0705f。比較元は main（11ccf42）
- 構成: 確かめ専用の構成 `-p scb-s3mig`。開発の構成は `down`（`-v` なし）で止め、最後に起動し直した。開発 DB は消していない

## 1. 結論

| 項目 | 結果 |
|---|---|
| A. T3-1-05（C3-T15 の手順 0〜10） | **合格**（期待結果をすべて満たす） |
| B. data-model §3.3 の「止まった時の直し方」（ぶつかるデータで実際に止めた） | **手順どおりに直して起動できた**。architect の未決（止まった時に適用がまるごと取り消されるか）は **まるごと取り消される** を実機で確かめた |
| 見つけたこと | 重大 0 ／ 要修正 1（文書と実際のログの食い違い）／ 軽微 2（参考） |

## 2. A: T3-1-05（C3-T15）の結果

前提: `git status --short` が空、ブランチ sprint/3、`scb-s3mig` のボリュームなし（すべて満たした）

| 手順 | 実行したこと | 結果 |
|---|---|---|
| 0 | 開発 DB の peers・peer_groups・notifications を数える | `<DEV>` = 50 / 4 / 202（適用履歴は3件） |
| 1 | `docker compose down`（-v なし）→ `docker compose ps` | 空 |
| 2 | `git switch --detach main` → `git log -1 --oneline` | `11ccf42 feat: Sprint 2 ピアとピアグループ（…）を追加`。`db/migrations` は 0000・0001 だけ |
| 3 | `docker compose -p scb-s3mig up -d --build --wait` → シード | 終了コード 0。シードはピア50・グループ4・お知らせ198 |
| 4 | ブラウザ（1280×800）で 山田 太郎 としてログインし、「確かめの会ABC」「確かめの会ＡＢＣ」を作る | 2つとも作れた（main では同じ名前を作れる）。山田 太郎の未読は作る前も後も1件のまま（DB でも未読1、お知らせの総数は 198 + 49×2 = 296 で、作った人には届いていない）。id は下の表 |
| 5 | `stop api web` → `git switch sprint/3` → `up -d --build --wait`（シードし直さない）→ api のログ | 終了コード 0。ログは「API サーバーを起動しました（ポート 3000）」「マイグレーションを適用しました（適用済みのものは飛ばしました）」の2行で、エラーの行なし |
| 6 | 同じブラウザで再読み込み | 山田 太郎 のまま。ヘッダーの未読 **4件**。お知らせに 伊藤 蓮・村上 詩織・西村 隆 からのつながりの申請が「未読・返事待ち」で、承認する・辞退する の操作つきで出た（ほかに返事待ちの誘い1件） |
| 7 | 手順書の SQL | 下の表。山田 太郎の未読 4、`\dt` は14テーブルで新しい4つ（`peer_group_connections`・`group_group_connections`・`group_connection_requests`・`group_connection_votes`）あり。適用履歴3件、お知らせの総数 299（296 + 申請3件） |
| 8 | 図の一覧から2つのグループを選ぶ／`git grep -n 'DROP TABLE' -- 'db/migrations/0002_*.sql'` | 2つとも詳細が開いた（「ピアグループ「確かめの会ABC」の詳細を表示しました」「…「確かめの会ＡＢＣ（2）」の詳細を表示しました」、GET /peer-groups/<id> はどちらも 200）。DROP TABLE は当たりなし（終了コード1） |
| 9 | `docker compose -p scb-s3mig down -v` → ボリュームの確かめ → 開発の構成を起動 | B の試しの後に行った（§3 の最後）。ボリュームは残らず、開発の構成は `--wait` が 0 で api healthy |
| 10 | 手順0 と同じ3つを数える | 50 / 4 / 202。`<DEV>` と同じ（適用履歴も3件のまま） |

手順4 と 手順7 のグループの id

| 作った順 | id | 手順4 の名前 | 手順7 の名前 |
|---|---|---|---|
| 1 | b9b94941-45b2-42af-9e13-9566676df8e5 | 確かめの会ABC | 確かめの会ABC |
| 2 | a9764f88-27e0-4ed9-9e3c-2b7caffa0d6d | 確かめの会ＡＢＣ | 確かめの会ＡＢＣ（2） |

スクリーンショット
- main で作る前（未読1）: `docs/sprints/img/sprint-3-T3-1-05-main-before-pc.png`
- main で2つ目を作った後: `docs/sprints/img/sprint-3-T3-1-05-main-groups-pc.png`
- sprint/3 で再読み込みした後のお知らせ（未読4・申請3件）: `docs/sprints/img/sprint-3-T3-1-05-after-notifications-pc.png`／`docs/sprints/img/sprint-3-T3-1-05-after-notifications-sp.png`
- 2つのグループの詳細: `docs/sprints/img/sprint-3-T3-1-05-group1-pc.png`／`docs/sprints/img/sprint-3-T3-1-05-group2-pc.png`

ログ・コンソール
- api のログ（`logs --tail=100`）にエラーの行なし
- ブラウザのコンソールに `/api/v1/me` の 502 が2行。手順5 の間（api と web を止めて起動し直した間）に、Vite が接続の切れを検知して開いていたページをひとりでに読み直し、その時 api がまだ起動中だったため（web のログにも同じ時刻 23:49:36 に `http proxy error: /api/v1/me`・`ECONNREFUSED`）。起動し終わった後の再読み込みではエラーなし。手順上の止めている間の出来事で、不具合ではない（§4 の軽微2）

## 3. B: 名前の付け直しがぶつかった時の手順（data-model §3.3 の 4.「止まった時の直し方」）

### 3.1 ぶつかるデータの作り方
1. A の後に `docker compose -p scb-s3mig down -v` → `git switch --detach main` → `up -d --build --wait`（終了コード 0）→ `db:seed`
2. api のコンテナの中で、その場で書いた node のスクリプト（作業用の場所に置き、`docker compose -p scb-s3mig exec -T api node --input-type=module -` に標準入力で渡す。Cookie は表示しない）で、山田 太郎 として次の4つを順に作った（どれも 201）
   - 「衝突の会」×3（古い順に e7ddd27d…、2a13da1c…、8368c534…）、「衝突の会(2)」（半角の括弧、30d6b0d7…）
   - §3.3 手順6 の例（「防災」が3つと「防災(2)」）と同じ形にして、番号の繰り上がりも試す
3. 取り消しの確かめのため、山田 太郎あての返事待ちの誘いのお知らせ（bb81bc31…）を SQL で既読にした（0002 はこれを未読に戻す）
4. 当てる前の状態: 適用履歴2件、テーブル10、お知らせ 394 件（未読196）、peer_groups のインデックスは主キーだけ

### 3.2 止まった時の見え方（§3.3 手順1）
- `git switch sprint/3` → `docker compose -p scb-s3mig up -d --build --wait` → **終了コード 1**、`container scb-s3mig-api-1 is unhealthy`。`ps` で api は `Up (unhealthy)`（tsx watch が待っているのでコンテナは動いたまま。文書のとおり）
- api のログは次の2行だけ
  ```
  API サーバーを起動しました（ポート 3000）
  マイグレーションに失敗したため起動を中止します（code: 23505）
  ```
- **インデックス名 `peer_groups_name_key_uq` は api のログに出ない**。db のログ（`docker compose -p scb-s3mig logs db`）には出る
  ```
  ERROR:  could not create unique index "peer_groups_name_key_uq"
  DETAIL:  Key (lower(regexp_replace(NORMALIZE(name, NFKC), ' {2,}'::text, ' '::text, 'g'::text)))=(衝突の会(2)) is duplicated.
  ```
  → §4 の要修正1
- `--wait` が失敗を返すまで 2分17秒かかった（api は起動直後に失敗しているが、healthcheck の `start_period: 120s` が過ぎるまで unhealthy と決まらないため）→ §4 の軽微1

### 3.3 適用がまるごと取り消されるか（§3.3 手順2。architect の未決）
止まった直後の DB

| 確かめたこと | 当てる前 | 止まった後 |
|---|---|---|
| `drizzle.__drizzle_migrations` の件数 | 2 | 2 |
| `\dt` | 10 テーブル | 10 テーブル（新しい4テーブルなし） |
| お知らせの総数／未読 | 394 / 196 | 394 / 196（返事待ちの申請のお知らせ3件は入っていない） |
| 既読にした誘いのお知らせ（bb81bc31…） | 既読 | 既読のまま（0002 の「未読に戻す」も取り消された） |
| notifications の列 | Sprint 2 の8列 | 8列のまま（列の見直しも取り消された） |
| グループの名前 | 衝突の会×3・衝突の会(2) | 同じ（番号の付け直しも取り消された） |
| peer_groups のインデックス | 主キーだけ | 主キーだけ |

**結論: 0002 の全体（新しい表・お知らせの直し・列の見直し・名前の付け直し）が取り消され、DB は Sprint 2 の状態のまま残る。** §3.3 手順2 の記述どおり。この結果なら手順3以降に進んでよい

### 3.4 手順3〜7 の実施
| 手順 | 実行したこと | 結果 |
|---|---|---|
| 3 | `docker compose -p scb-s3mig stop api` | 止まった |
| 4 | 文書の SQL をそのまま標準入力で流す | 2行: 2a13da1c…「衝突の会」（n=2、new_name「衝突の会（2）」）と 30d6b0d7…「衝突の会(2)」（n=1）。文書の例と同じ出方 |
| 5 | n=2 の行を直す: `UPDATE peer_groups SET name = '衝突の会 南地区' WHERE id = '2a13da1c-…';` | UPDATE 1 |
| 6 | 4 の SQL をもう一度 | **また2行**: 8368c534…「衝突の会」が n=2 に繰り上がって「衝突の会(2)」とぶつかる。文書の手順6 の注意（番号の繰り上がり）どおり |
| 5（2回目） | `UPDATE peer_groups SET name = '衝突の会 北地区' WHERE id = '8368c534-…';` | UPDATE 1 |
| 6（2回目） | 4 の SQL | **0行** |
| 7 | `docker compose -p scb-s3mig up -d --build --wait` | 終了コード 0（9.6秒）。api healthy。ログは「API サーバーを起動しました」「マイグレーションを適用しました（…）」でエラーなし。適用履歴3件、14テーブル |

直した名前（作業の報告として記録）

| id | 直す前 | 直した後 |
|---|---|---|
| 2a13da1c-f3ec-4285-ad1a-e02a038846e8 | 衝突の会 | 衝突の会 南地区 |
| 8368c534-0383-4db6-85d1-dd4c9ecf91bb | 衝突の会 | 衝突の会 北地区 |
| e7ddd27d-e40b-4bc5-acb6-b5bd78e11986（一番古い） | 衝突の会 | 変えない（0002 でも番号は付かない） |
| 30d6b0d7-57df-4957-943f-9f0769de2ba0 | 衝突の会(2) | 変えない（n=1） |

起動し直した後の確かめ
- お知らせ 397 件（394 + 申請3件）・未読 200（196 + 申請3 + 未読に戻した誘い1）。既読にした誘いのお知らせは未読に戻った
- 山田 太郎の未読 4。画面（1280×800）でログインし直して、ヘッダーの未読4件、図の一覧に4つのグループ（衝突の会・衝突の会 北地区・衝突の会 南地区・衝突の会(2)）。「衝突の会 南地区」の詳細が開いた（GET /peer-groups/<id> 200）。スクリーンショット: `docs/sprints/img/sprint-3-T3-1-05-clash-fixed-pc.png`
- 画面のコンソールの `/api/v1/me` の 401 は、`down -v` で DB を作り直した後に古いログインのまま開いたためで、ログイン画面に戻っただけ（期待どおり）。502 は api を止めていた間の読み直し（A と同じ）
- api のログ（`--tail=100`）にエラーの行なし

### 3.5 後片付け（C3-T15 手順9・10）
- `docker compose -p scb-s3mig down -v` → `docker volume ls --format '{{.Name}}' | grep scb-s3mig` は空。確かめ専用の構成で作ったイメージ3つ（scb-s3mig-api・-web・-deps）も `docker image rm` で消した。コンテナ・ネットワークも残っていない
- ブランチ sprint/3 で `docker compose up -d --build --wait` → 終了コード 0、`docker compose ps` で db・api が healthy、web が起動
- 開発 DB: 50 / 4 / 202、適用履歴3件（手順0 と同じ）。api のログにエラーなし

## 4. 見つけたこと

### 要修正1: §3.3「止まった時の直し方」手順1 の「api のログにインデックス名が出る」が実際と違う
- 再現手順
  1. main で同じ名前のグループ3つと「<その名前>(2)」を作った DB を用意する（§3.1）
  2. `git switch sprint/3` → `docker compose -p scb-s3mig up -d --build --wait`
  3. `docker compose -p scb-s3mig logs --tail=100 api`
- 期待結果（文書）: api のログに SQLSTATE 23505 とインデックス名 `peer_groups_name_key_uq` が出る
- 実際の結果: api のログは「マイグレーションに失敗したため起動を中止します（code: 23505）」だけで、インデックス名は出ない。インデックス名は db のログ（`logs db`）の `ERROR: could not create unique index "peer_groups_name_key_uq"` に出る
- 影響: 手順1 の「ほかのインデックス名・ほかの SQLSTATE なら対象外」を api のログだけでは見分けられない。人が手順どおりに見ると「インデックス名が無い → 対象外?」と迷う。手順2〜7 は問題なく進められる
- 直し方の候補（どちらかを architect・developer が決める）: (a) 文書の手順1 を「インデックス名は `docker compose logs --tail=100 db` の `could not create unique index` の行で見る」に直す（architect）、(b) api の失敗のログに制約名（pg のエラーの `constraint`）も出す（developer。認証情報は含まない値）
- 重大度: 要修正（文書。デモには影響しない）

### 軽微1（参考）: マイグレーションが止まった時、`up --wait` が失敗を返すまで約2分かかる
- api は起動して数秒で失敗のログを出すが、healthcheck の `start_period: 120s` の間は unhealthy と決まらないため、`--wait` は 2分17秒後に終了コード1を返した。手順1 の「見え方」に「2分ほど待ってから 0 以外で終わる」と書き添えると、人が待たずに中断しなくて済む。動きとしては設計どおり

### 軽微2（参考）: api・web を止めて起動し直す間、開いているページが読み直されて `/api/v1/me` が 502 になる
- C3-T15 の手順5 の間に、Vite が接続の切れを検知してページを読み直し、api の起動前に `/me` を呼ぶため。起動し終わってから読み直せば正常。手順上の止めている間だけの出来事で、不具合として扱わない（手順書の手順6「再読み込み」で解消する）

## 5. 受入条件との対応

| 受入条件 | 確かめ | 結果 |
|---|---|---|
| T3-1-05 | C3-T15 の手順0〜10（§2） | 合格 |
| data-model §3.3 の 6 (e) | 同上 | 合格 |
| data-model §3.3 の 4.「止まった時の直し方」（受入条件ではなく手順の試し） | §3 | 手順2〜7 は文書どおりに動いた。手順1 の記述に食い違い1件（要修正1） |

## 6. 作業ツリー
- 変えたのは、この報告と `docs/sprints/img/` のスクリーンショット7枚だけ。確かめ用のスクリプト・SQL は作業用の場所に置き、作業ツリーには置いていない
- 最後に `git status --short`・`git branch --show-current` を確かめた（§7）

## 7. 最後の確かめ
- `git status --short`: 追加はスクリーンショット7枚（`docs/sprints/img/sprint-3-T3-1-05-*.png`）とこの報告だけ。ほかの変更なし
- `git branch --show-current`: sprint/3、HEAD 3f0705f（始めた時と同じ）
- 開発の構成: db・api healthy、web 起動。開発 DB は 50 / 4 / 202
