# Sprint 3：つながる

- 状態: 完了（2026-10-29 機能レビュー会・main へ取り込み。2026-10-28 計画承認。範囲は全部入れる。範囲の線引きは下の「ユーザー決定」のとおり）
- ブランチ: `sprint/3`
- 前スプリント: `docs/sprints/sprint-2.md`（ふりかえり・改善候補）、`docs/reviews/sprint-2.md`（機能レビュー会の決定）
- 進め方: サイクル2・3は前のサイクルで直した所（変更があった所）だけをレビューと動作確認で確かめる（ユーザー決定 2026-10-27）

## スプリントゴール
ピアどうし、ピアとピアグループ、ピアグループどうしが申請と承認（グループは過半数の賛成）でつながり、その流れと結果をお知らせと図で確かめられる。

## 対象ストーリー
| ID | ストーリー | 受入条件の要点（設計で詳しくする） |
|---|---|---|
| S3-1 | 利用者としてメッセージ付きでつながり申請できる | 自分宛・既接続・重複は 409、相互に申請中なら後発で自動成立 |
| S3-2 | 利用者として届いた申請を承認・辞退できる | 承認は1トランザクションで connections を作り、双方の図に出る。届いた申請はお知らせに出る |
| S3-3 | 利用者として送った申請を取り消せる | 取り消した後は申請し直せる。本人以外は 403 |
| PG-7 | ピア・ピアグループとして、ピアグループと接続を申請・承認できる | ピア↔グループ・グループ↔グループ。グループ側は承認する時点のメンバーの過半数（ちょうど半数は不成立）、申請する側のグループにも過半数、期限なし、一度成立したら戻らない |
| FB2-1 | 同じ名前のピアグループは作れない | 409。名前の比べ方・既存データの扱いは設計で |
| FB2-2 | 誰を誘い済み（返事待ち）か画面で分かる | 誘う一覧かグループの詳細に「返事待ち」 |
| FB2-3 | 誘いが承認・辞退されたことを誘った本人が知らされる | お知らせの種類を2つ足す |
| FB2-4 | お知らせの未読件数が操作しなくても新しくなる | 一定の間隔で取り直す |
| FB2-5 | ピアの詳細で入っているピアグループが分かる | ピアの詳細にグループの一覧 |
| FB2-6 | お知らせを1件ずつ既読にできる | 押したお知らせだけ既読 |

## あわせて行う技術タスク（バックログの技術タスク候補より）
| ID | 内容 | 理由 |
|---|---|---|
| T3-1 | お知らせの表を種類ごとの形に見直す（`group_id` の NULL 可否、申請を参照する列）、API の `Notification` を種類ごとの形に | 申請・接続・誘いの結果のお知らせを載せるため（ADR 0009 サイクル3 追記） |
| T3-2 | 作った直後の Tab でフォーカスが抜ける、コードレビュー C2・C3 の提案（hook の読み方の統一、テストのためだけの書き出し、テストの補助の名前の重複） | Sprint 3 で作る・お知らせの周りを触るため |
| T3-3 | 開発の画面の中継で、api が無い時にすぐ失敗にする（約8秒→すぐ）。名前解決の関数を `src` に出してテスト | 小さく、デモで api を止める場面の待ちを無くす |

## 範囲の線引き（2026-10-28 ユーザー決定。一問一答で確認）
1. **お知らせと申請の受け取りを1か所にまとめる（決定: 推奨どおり）**: 届いた申請（ピアからも、グループあても）は「お知らせ」に出し、そこから承認・辞退する。🔔の件数は「未読のお知らせ」の件数（返事が要る申請も未読として数える）
2. **グループとして返事をする方法（決定: 反対も作る）**: グループあての申請は、メンバー1人1人が「賛成」か「反対」を押す。賛成が過半数で成立、反対が過半数で断ったことになる（ちょうど半数はどちらも不成立）。どちらにも達しない申請は返事待ちのまま残り、申請した側は取り消せる。1人が賛成と反対を変えられるか、反対の判定の時点などは設計で決める
3. **グループから申請する方法（決定: 推奨どおり）**: メンバーの誰かが代表して申請を作り、その人の賛成を同時に1人と数える。申請する側のグループで過半数に達してから、相手（ピア・グループ）に届く。申請する側でも反対を押せる（上の2と同じ数え方）
4. **グループの接続を図でどう数えるか（決定: 多さには数える）**: 何次か（輪）はこれまでどおりピアどうしのつながりだけで数える。ピア↔グループ・グループ↔グループの接続は、図ではグループの四角への線で出し、**多さ（degree、円の大きさ）には数える**（ピアがグループとつながった数も入れる。メンバーであることは今までどおり数えない）。CLAUDE.md のドメインルールの「多さ」は設計の後にオーケストレーターが直す。グループの四角の大きさ・グループどうしの多さの扱いは設計・デザインで決める
5. **入れる順（サイクル1）**: お知らせの見直し（T3-1・FB2-3・FB2-6・FB2-4）→ ピアどうしの申請（S3-1〜3）→ グループの接続（PG-7）→ 小さな直し（FB2-1・FB2-2・FB2-5・T3-2・T3-3）
6. **Sprint 4 以降に回すもの**: 図でのグループの置き方の見直し（FB2-7。Sprint 4 で名前の間引き S2-4 と一緒に）、スマホの3点（Sprint 5）、グループの脱退・編集・削除、接続の解除

## ユーザー要望（2026-10-28、サイクル1 デザインの途中）
原文: 「ピア、ピアグループのつながりを示す線が見ずらい。デフォルトは本人を中心としたつながりの線を色分け、点滅等して見やすくする。ピア、ピアグループを選択した場合は、選択したノードを中心に線をわかりやすくする」
- 扱い: Sprint 3 サイクル1 のデザインに入れる（ui-designer。動きは prefers-reduced-motion で止める）。受入条件は architect が足す
- ストーリー ID: **UR3-1**（利用者として、図で注目している点のつながりの線がひと目で分かる）。デザインは `docs/design/ui/graph-style.md` §11・`graph.md` §8.6。見え方の3点はユーザー決定（2026-10-28。推奨どおり）: L1 何も選んでいない時に目立たせるのは図の中心の線（最初は自分）、L2 濃淡で示し色相を足さない、L3 注目が変わった時に3回脈打って止まる。受入条件は下の「UR3-1」（UR3-1-20〜UR3-1-25・UR3-1-30）。API・データモデルには影響しない

- 2026-10-28（サイクル2）: 注目の線の濃さ・太さは今のまま（ほかの線は薄くしない）。成立のお知らせの「見る」で図も取り直す（案A。sprint-3-C2-ui.md #11）
- 2026-10-29（サイクル2）: 「見る」の取り直しで注目の線が増えた（新しくつながった）時は、押す前と同じ点でも3回脈打つ（sprint-3-C2-check.md §3 の案b）

## 作業順（3サイクル）
| サイクル | 重点 |
|---|---|
| 1 作成 | 上の「入れる順」で、設計からレビューまでを通す |
| 2 見直し | サイクル1 で直した所だけをレビューと動作確認で確かめる |
| 3 仕上げ | 変更があった所の確認に加え、ゼロからの再現（`down -v` はユーザーの許可が要る）とデモ手順の通し |

Sprint 2 のふりかえりを受けて:
- 図の見せ方の決めごとは、デザインの段階で画面の写しを人に見せて早めに確かめる
- 各工程の完了時に、サイクルログ・進捗ログ・改善候補の「済」を同じコミットで更新する

## 機能レビュー会で見せること（予定）
1. 山田 太郎が佐藤 花子へメッセージ付きで申請 → 佐藤 花子のお知らせに届く → 承認 → 双方の図で1次につながる
2. 送った申請を取り消す → 申請し直せる
3. ピア → グループへ申請 → メンバーが1人ずつ賛成 → 過半数で成立（ちょうど半数では成立しない）
4. グループ → グループへ申請（申請する側の過半数 → 相手の過半数）→ 図にグループどうしの線
5. お知らせを1件ずつ既読にする、誘いの承認・辞退が誘った本人に届く、未読件数が操作しなくても増える
6. 同じ名前のグループは作れない、誘い済みの人が「返事待ち」と分かる、ピアの詳細に入っているグループ

## 受入条件
- 形式: 【前提】→【操作】→【期待結果】
- 種別: 「自動」= Vitest でテスト化する／「手動」= コマンドやブラウザで確認する（tester が実行してよい）／「人」= `.env` に触れる等で人が確認する（ADR 0006）。Sprint 3 に「人」は無い
- テスト名はストーリーID で始め、末尾に受入条件ID を付ける（例 `PG-7: ちょうど半数の賛成では成立しない（PG-7-02）`）
- 関連: `spec/openapi.yaml` 0.4.0、`docs/design/data-model.md`（§2.4・§2.7・§2.11〜§2.16・§3.3・§4）、`docs/design/network.md`（§3・§9・§11）、ADR 0010（申請・過半数の賛否・多さ）、ADR 0009「Sprint 3 設計 追記」（名前の重複・お知らせ・既読・取り直し）、ADR 0005（本文の上限 413 と読み取りの失敗の 400 はログインの確認より先）
- 「起動済み」「シード済み」「ちょうど」（エラーの本文は `{code,message}` の2項目だけで、文言は `ErrorCode` の説明のとおり）、「DB 接続エラーの状態」「マイグレーション未完了の状態」は Sprint 1・2 と同じ意味
- 「行が増えない」と書いた時は、その操作で書きうる表（申請・接続・賛否・お知らせ・ピアグループ・メンバー・誘い）の行数と、既存の行の状態が変わらないこと
- 画面の文言・配置・見た目の細部は UI 仕様（ui-designer がこのサイクルのデザインで作る）を正とする。ここでは「何が見えるか・何ができるか」を決める
- ユーザー決定（2026-10-28。Sprint 3 計画「範囲の線引き」）: (1) 届いた申請はお知らせから返事をし、返事が要る申請も未読として数える（T3-1-02・FB2-6-01・S3-1-01） (2) グループの賛否は賛成・反対の両方、ちょうど半数はどちらも不成立（PG-7-02・PG-7-03・PG-7-04） (3) グループからの申請は代表の賛成を同時に1人と数え、申請する側の過半数の後に相手に届く（PG-7-05・PG-7-06） (4) 多さにグループとの接続を数え、輪はピアどうしだけ（PG-7-18）
- ユーザー決定（2026-10-28。設計の確認。ADR 0010 末尾）: (1) 申請のメッセージは任意（S3-1-02・S3-1-22） (2) グループからの申請を取り消せるのは申請した人だけ（PG-7-12・PG-7-33） (3) 辞退・不成立を申請した側に知らせる（S3-2-02・PG-7-03・PG-7-06・PG-7-08） (4) 申請の後にグループに加わった人へ、加わった時にそのグループの側の返事待ちの申請のお知らせを送る（PG-7-13・PG-7-15・PG-7-23） (5) 成立・不成立のお知らせは両側の関係者全員、決めた人を除く（PG-7-02・PG-7-07）
- ユーザー決定（2026-10-28。設計レビュー C1 指摘1。ADR 0010 末尾）: 誘われる人とそのグループの間に返事待ちの接続の申請があれば、誘う時も誘いを承認する時も 409 `PENDING_REQUEST_WITH_GROUP`。申請を取り消すか終わってから加われる（PG-7-24・PG-7-35）
- ユーザー決定（2026-10-28。サイクル1 デザインの確認。ADR 0010 末尾）: (1) お知らせは折りたたみで、開いた1件だけ既読（FB2-6-20・FB2-6-21） (2) 図の四角の大きさは多さ（接続の数）。写し方は `groupSize`（PG-7-34・PG-7-40・PG-7-41） (3) 接続の線は実線・濃い灰（PG-7-34） (4) グループとして申請する入口は相手の詳細（PG-7-31） (5) 多さの書き方は「つながりの多さ 6」（読み替えの表） (6) 注目の線 L1〜L3（UR3-1）
- 画面の条件で UI 仕様の文言を引く時は `docs/design/ui/` の Sprint 3 の節（`connections.md`、`notifications.md` §8、`detail-pane.md` §9、`peer-group.md` §7、`graph.md` §8、`graph-style.md` §10・§11）を正とする
- ユーザー決定（2026-10-28。サイクル1 デザインレビューの修正の確認）: 四角の大きさの値は推奨どおり 最小 30・最大 48・上限 4（縮尺 0.5 で 15〜24。PG-7-34・PG-7-38・PG-7-40）。多さで描く決定（上の (2)）は変えない
- ユーザー決定（2026-10-28。サイクル2）: 成立のお知らせ（`connection_request_accepted`・`group_request_accepted`）の「見る」では図も静かに取り直し、脈打ちは取り直しの成功の後に作り直した図で始める（`notifications.md` §8.1・`graph.md` §8.3・`graph-style.md` §11.3。S3-2-24・S3-2-31・PG-7-42・UR3-1-26）。お知らせの開いた中では「あなたの賛否」の行を出さない（`notifications.md` §8.1。サイクル1 動作確認 不具合3。PG-7-32・PG-7-33 の書き直し）
- ユーザー決定（2026-10-29。サイクル2 動作確認 §3 の案b）: 成立のお知らせの「見る」の取り直しで、押す前と同じ注目の点でも、注目の線の組が増えた（新しくつながった線がある）時は3回脈打つ。増えない時・減っただけの時は脈打たない。きっかけはこの「見る」の取り直しだけ（`graph-style.md` §11.3・`graph.md` §8.3・`notifications.md` §8.1。UR3-1-26・S3-2-31・PG-7-42 の書き直し。件数は変わらない）
- 件数（サイクル2 の受入条件の反映後）: **117件（自動 100・手動 17・人 0）**。サイクル1 の 113件（自動 98・手動 15）に、S3-2-24・UR3-1-26（自動）と S3-2-31・PG-7-42（手動）を足した。内訳は末尾の「件数の内訳」（表の行を ID と種別で数えて確かめた）

### API テスト用の小さなグラフ（G・G+・G3）
- **G**: Sprint 1 の G（ピア A〜F・X、インターフェース t1〜t4、つながり、申請 X→A pending・E→A declined・A→D pending）。G の申請は DB に直接入れたもので、**お知らせは無い**（お知らせが要るテストは API で申請を作る）
- **G+**: Sprint 2 の G+（G にピアグループ P: A,B／Q: D,F,E／R: X）
- **G3**: G+ に次のグループ W を DB に直接入れたもの（4人のグループ。ちょうど半数を確かめるため）
  | グループ | id（固定） | 作った人 | メンバー（加わった順） | インターフェース |
  |---|---|---|---|---|
  | W | `d4000000-0000-4000-8000-00000000000d` | B | B, C, D, X | t1, t4 |
  - name は P・Q・R より文字コード順で後（例「W」）。id の順は R < Q < P < W
  - W のメンバー B は P、D は Q、X は R のメンバーでもある（2つのグループに入っている人の賛否を確かめるため）
  - 似ている度: A-W = 1/4、C-W = 1/2、P-W = 1/3、Q-W = 1/2
- G・G+・G3 に接続（ピアとピアグループ・ピアグループどうし）、接続の申請は無い。必要なテストは API で作るか、条件に「DB に直接入れる」と書く

### T3-1 お知らせを種類ごとの形に（表と API）

#### API・DB
| ID | 種別 | 前提 → 操作 → 期待結果 |
|---|---|---|
| T3-1-01 | 自動 | G+、A がグループ N1 を作る → B で `GET /api/v1/notifications` → そのお知らせがちょうど `id`・`kind`・`createdAt`・`read`・`actionRequired`・`actor`・`group` の7項目（`invitation` が無い）。`kind` が `group_created`、`actionRequired` が false、`group` がちょうど `{id: N1, name, memberCount: 1}`、`actor` が A |
| T3-1-02 | 自動 | G+、A が N1 を作り B を誘う → B の一覧の誘いのお知らせがちょうど `id`・`kind`・`createdAt`・`read`・`actionRequired`・`actor`・`group`・`invitation` の8項目で、`actionRequired` true・`read` false。B が承認 → 同じお知らせが `actionRequired` false・`read` true・`invitation.status` `accepted`。別のテストで C を誘い C が辞退 → `actionRequired` false・`read` true |
| T3-1-03 | 自動 | `scb_test` のスキーマ（data-model §2.11）→ 次はすべて違反: `kind` が11種以外、`group_created` で `group_id` が NULL、`connection_request` で `group_id` あり、`connection_request` で `connection_request_id` が NULL、`group_request_received` で `group_request_id` が NULL、`group_created` で `group_request_id` あり、`group_invitation_accepted` で `invitation_id` が NULL、同じ `invitation_id`・同じ `kind` を2行、同じ `connection_request_id`・同じ `kind` を2行、同じ `group_request_id`・同じ受け取る人・同じ `kind` を2行。次は違反しない: 同じ `invitation_id` で `group_invitation` と `group_invitation_accepted` の2行、同じ `group_request_id`・同じ `kind` で受け取る人が違う2行。`actor_peer_id` が NULL は違反 |
| T3-1-04 | 自動 | マイグレーションの既存データの直し（data-model §3.3 の3・6 (d)）: `0000`・`0001` だけを当てた DB に G+ を入れ、A が N1 を作り B を誘ったのと同じ行（お知らせ2種）を入れる → `0002` まで当てる → X→A・A→D の pending ごとに `connection_request` のお知らせが1行ずつ（受け取る人は `to`、きっかけの人は `from`、`created_at` は申請と同じ、未読）。E→A（declined）には無い。あわせて、A が N1 に C を誘った返事待ちの誘いと既読（`read_at` あり）にした C の誘いのお知らせ、D を誘って D が承認した誘い（`accepted`。D はメンバー）と既読の D の誘いのお知らせを入れておく → `0002` の後に C のお知らせの `read_at` だけが NULL、D のお知らせは既読のまま（data-model §3.3 の3。設計レビュー C1 提案6）。ほかの前からあったお知らせの行は id・列の値がすべて同じ |
| T3-1-05 | 手動 | 既存の DB への適用（data-model §3.3 の 6 (e)。手順は Sprint 2 の PG-1-05 と同じく確かめ専用の構成 `-p scb-s3mig` で、開発 DB の状態に依存しない）: main のコードで起動・シードし、`山田 太郎` として画面で同じ名前のピアグループを2つ（2つ目は全角と半角だけ違う名前）作る（山田 太郎自身の未読は増えない） → Sprint 3 のコードで起動（シードし直さない）→ api が healthy になる。`山田 太郎` でログイン → 未読の件数が4で、お知らせに3人からのつながりの申請が返事待ちで出る。作った2つのグループは、後の方の名前に「（2）」が付いて、どちらも図・詳細で開ける。最後に確かめ専用の構成を消し、開発の構成を起動し直す |

#### 画面
| ID | 種別 | 前提 → 操作 → 期待結果 |
|---|---|---|
| T3-1-20 | 自動 | 11種のお知らせを1件ずつ含む一覧に差し替える → それぞれ種類が分かる文言（UI 仕様）・きっかけの人の名前・対象（グループの名前、またはピアどうしの申請なら相手の名前とメッセージ、接続の申請なら申請する側と相手の名前）が出る。`actionRequired` が true の項目だけに返事の操作（承認・辞退、または賛成・反対）があり、false の項目には無い。知らない `kind` の項目を混ぜても壊れない（PG-3-24 のまま） |

### FB2-6 お知らせを1件ずつ既読にできる
| ID | 種別 | 前提 → 操作 → 期待結果 |
|---|---|---|
| FB2-6-01 | 自動 | G+、A が N1 を作り C を誘う → C で `POST /api/v1/notifications/read` に N1 の作成のお知らせと誘いのお知らせの2つの id → 200 `{"unreadCount":1}`。作成のお知らせは既読、誘いのお知らせは未読のまま（`actionRequired` true は既読にしない）。C が辞退 → 誘いのお知らせが既読、`unreadCount` 0。別のテストで、F 宛の `connection_request`（A→F を API で作る）の id を F が送る → 未読のまま。接続の申請のお知らせ（G3。どれも 200 で `unreadCount` が送る前と同じ。設計レビュー C1 指摘5）: (1) PG-7-01 の後、A が自分の `group_request_received` の id を送る → 未読のまま (2) PG-7-05 の申請の直後（`stage` `from`）、A が自分の `group_request_proposed` の id を送る → 未読のまま (3) PG-7-07 で `stage` が `to` になった後、D（Q の側では申請した本人で賛成済み、W の側ではまだ賛否をしていない）が自分の `group_request_received` の id を送る → 未読のまま（`actionRequired` true）。続けて D が W の側として approve → そのお知らせが既読 |
| FB2-6-02 | 自動 | Sprint 2 の PG-3-04〜PG-3-07（1件の既読、他人・存在しない id の無視、入力の 400、本文の上限 413）が、そのまま成功する（返事の要らないお知らせについて、形と振る舞いを変えていない） |
| FB2-6-20 | 自動 | 画面（お知らせは1件ずつ折りたたみ。ユーザー決定 2026-10-28。`notifications.md` §8）: お知らせの一覧を表示する → `POST /notifications/read` を呼ばない（Sprint 2 の PG-3-22 の「まとめて既読」を置き換える）。`actionRequired` が false の項目は閉じて出て、`actionRequired` が true の項目は最初から開いていて返事の操作がある。未読で `actionRequired` が false の項目の見出しの行（`aria-expanded` のボタン。キーボードでは Enter・Space）を押して開く → `aria-expanded` が true になり、その id だけで `POST /notifications/read` を1回呼び、その項目が既読の見た目になり、件数の表示が応答の `unreadCount`（手元で数え直した値と違う値を返して確かめる）。既読の項目を開いても呼ばない。開いた項目を閉じても呼ばない。`actionRequired` が true の項目は開いていても呼ばない |
| FB2-6-21 | 自動 | 画面: `POST /notifications/read` が 503・`API_UNREACHABLE` → その項目は未読の見た目のまま、件数の表示も変わらず、一覧は使える。閉じてもう一度開くと再び呼ぶ |
| FB2-6-30 | 手動 | 起動済み・シード済み → `山田 太郎` でグループを2つ作る → `鈴木 一郎` でログイン → 未読が2件増えている → 1件だけ開く → その1件だけが既読になり、件数が1減る。もう1件は未読のまま |

### FB2-3 誘いの承認・辞退が誘った本人に知らされる
| ID | 種別 | 前提 → 操作 → 期待結果 |
|---|---|---|
| FB2-3-01 | 自動 | G+、A が N1 を作り B を誘い、B が承認 → A の一覧に `group_invitation_accepted` がちょうど1件: `actor` が B、`group` が `{N1, name, memberCount: 2}`、`invitation` が `{その誘い, accepted}`、`read` false、`actionRequired` false、項目はちょうど8項目。B の一覧には増えない。DB のその行の `group_id`・`invitation_id` が誘いと同じ、`actor_peer_id` が誘いの `to_peer_id`、受け取る人が `from_peer_id`（data-model §2.11 の不変条件） |
| FB2-3-02 | 自動 | G+、A が N1 を作り C を誘い、C が辞退 → A の一覧に `group_invitation_declined` がちょうど1件（`actor` が C、`invitation.status` が `declined`）。メンバーの B が D を誘い D が承認 → `group_invitation_accepted` は B にだけ届き、A には届かない（誘った本人だけ） |
| FB2-3-03 | 自動 | 1つのトランザクション: `scb_test` で `kind` が `group_invitation_accepted` のお知らせの insert を失敗させる（テストの中で一時的なトリガーを置き、後で消す）→ B が承認 → 500 `INTERNAL_ERROR`（本文ちょうど）、B はメンバーでない、誘いは `pending`、B の誘いのお知らせは未読のまま |
| FB2-3-04 | 自動 | `scb_test` で `seed(db)` → `中村 健太` 宛の `group_invitation_declined` がちょうど1件（きっかけの人は `吉田 優花`、既読、グループは「試合の日をもっと楽しく」） |
| FB2-3-20 | 自動 | 画面: `group_invitation_accepted`・`group_invitation_declined` の項目 → 誰が承認・辞退したか（名前）とグループの名前が分かり、グループの名前を選ぶとグループの詳細を開く。返事の操作は無い |
| FB2-3-30 | 手動 | 起動済み・シード済み → `山田 太郎` が「防災テックの会」に `佐藤 花子` を誘う → `佐藤 花子` でログインして辞退 → `山田 太郎` でログイン → お知らせに「佐藤 花子が辞退した」ことが未読で出る |

### FB2-4 お知らせの未読件数が操作しなくても新しくなる
| ID | 種別 | 前提 → 操作 → 期待結果 |
|---|---|---|
| FB2-4-20 | 自動 | 画面（時計を差し替える）: ログインして表示した後、操作しないまま30秒ごとに `GET /me` が1回ずつ呼ばれ、件数の表示がその応答の `unreadNotificationCount` になる（間隔の値は ADR 0009「Sprint 3 設計 追記」(B) 6。UI 仕様で変えた場合はその値）。文書が隠れた状態（`document.visibilityState` が `hidden`）の間は呼ばれない。見える状態に戻るとすぐ1回呼ばれ、その後また30秒ごと。取り直しが 503・`API_UNREACHABLE` → 件数の表示は前の値のまま、エラーの表示は出ず、次の間隔でまた呼ぶ。ログアウトすると呼ばれなくなる。前の取り直しの応答を待っている間は次を重ねて呼ばない。取り直しが 401 → ログイン画面（ログインが解除された案内。アプリ全体の規則）になり、その後は呼ばれない |
| FB2-4-21 | 自動 | 画面（時計を差し替える。`notifications.md` §8.5。デザインレビュー C1 指摘2 で置き換え）: お知らせの一覧を出している時は、30秒ごとの取り直しで `GET /me` ではなく `GET /notifications` が1回呼ばれ、一覧は差し替わらない。(a) 応答に表示中に無い id がある、または (b) 表示中の返事待ちの項目が応答で返事待ちでない → 「新しいお知らせが届いています。」とボタン「読み込む」が出る（`role="status"`）。**未読の件数が同じで中身が入れ替わった時**（返事待ちの1件が既読になり、結果の1件が未読で届く）も出る。どちらにも当たらない時は出ない。件数の表示は応答の `unreadCount` になる。押すと読み込み中を出して一覧が新しくなる。案内は押すか一覧を開き直すまで消えない（次の取り直しで (a)(b) に当たらなくなっても残る）。自分が送信中の項目は (b) の比べる対象にしない。図・詳細を出している時は `GET /me` のままで、案内は出ない |
| FB2-4-30 | 手動 | 起動済み・シード済み → ブラウザ2つ（通常の窓と、Cookie を分けた窓）で `鈴木 一郎` と `山田 太郎` にログイン → `山田 太郎` がグループを作る → `鈴木 一郎` の画面に触らずに待つ → 35秒以内に未読の件数が1増える |

### FB2-1 同じ名前のピアグループは作れない

#### API・DB
| ID | 種別 | 前提 → 操作 → 期待結果 |
|---|---|---|
| FB2-1-01 | 自動 | G、A が名前「新しい会」で作る（201）→ B が同じ名前で作る → 409、本文ちょうど `PEER_GROUP_NAME_TAKEN`。A が同じ名前・同じ目的・同じインターフェースでもう一度作る（送り直し）→ 409。どちらも `peer_groups`・`peer_group_members`・`peer_group_interfaces`・`notifications` の行が増えない（Sprint 2 の PG-2-09 を置き換える） |
| FB2-1-02 | 自動 | 名前の比べ方（openapi `POST /peer-groups`）: G で次の左の名前のグループを作った後、右の名前で作る → すべて 409 `PEER_GROUP_NAME_TAKEN`: 「ＡＢＣの会」→「abcの会」、「abcの会」→「ABCの会」、「まち の会」→「まち　の会」（全角空白）、「まち の会」→「まち  の会」（半角空白2つ）、「まち の会」→「 まち の会 」（前後の空白）、「ｶｲの会」（半角カナ）→「カイの会」、「１２３の会」→「123の会」。次は 201: 「まち の会」がある時の「まちの会」（空白の有無は違う名前）、「abcの会」がある時の「abdの会」。201 の `name` は送った値（前後の空白を除いたもの）のままで、そろえた形に変わらない |
| FB2-1-03 | 自動 | 確かめる順序: 既に「新しい会」がある時に (1) 名前「新しい会」で `interfaceIds` が空配列 → 400 (2) 名前「新しい会」で G に無いインターフェース → 400 (3) 名前の中ほどに改行を入れる（例「新しい\n会」）→ 400（末尾や先頭の改行は前後の空白として除かれるため 409 になる。openapi `POST /peer-groups` の説明） (4) Cookie なし → 401 (5) DB 接続エラーの状態 → 503 (6) 4097 バイトの本文 → 413 |
| FB2-1-04 | 自動 | 同時の作成（`Promise.all`。10回くり返す）: A と B が同時に同じ名前で作る → 1つが 201、もう1つが 409 `PEER_GROUP_NAME_TAKEN`。どの回も 500 が無く、その名前のグループは1つ、お知らせは1つのグループの分だけ |
| FB2-1-05 | 自動 | `scb_test` のスキーマ: `peer_groups` に名前「abc」と「ＡＢＣ」の2行を直接入れる → 一意の違反。「a b」と「a  b」→ 違反。「ab」と「a b」→ 違反しない。インデックス `peer_groups_name_key_uq` がある |
| FB2-1-06 | 自動 | マイグレーションの名前の直し（data-model §3.3 の4・6 (d)）: `0000`・`0001` だけを当てた DB に、作った日時の古い順に「会」「会」「会」「ＡＢＣ」「abc」と、40文字の同じ名前の2つを入れる（メンバー・お知らせも入れる）→ `0002` まで当てる → 名前が「会」「会（2）」「会（3）」「ＡＢＣ」「abc（2）」、40文字の2つ目は元の名前の先頭37文字＋「（2）」（コードポイントで40文字）。どのグループも id・メンバー・お知らせが変わらない。続けて `POST /peer-groups` で「会」→ 409 |

#### 画面
| ID | 種別 | 前提 → 操作 → 期待結果 |
|---|---|---|
| FB2-1-20 | 自動 | 作成の画面（`peer-group.md` §7.5）: (a) `POST /peer-groups` が 409 `PEER_GROUP_NAME_TAKEN` → 名前の欄のエラーに応答の message が出て、名前の欄に `aria-invalid="true"`、フォーカスは名前の欄。送信のエラー表示は空。入力した値が残り、名前を直して送り直せる（名前を書き換えるとエラーと `aria-invalid` が消える） (b) 直前の「作る」が `API_UNREACHABLE` で、同じ名前で「作る」→ 409 → 送信のエラー表示に応答の message と「作れたか確かめる」が出る（フォーカスは「作る」に残る。画面が止まらない）。押すと自分を中心にした network を1回呼び、その名前のグループが見つからない時は「あなたが作ったピアグループではありませんでした」を含む文が出る（ADR 0009「Sprint 2 機能レビュー会 追記」(2)） |
| FB2-1-30 | 手動 | 起動済み・シード済み・`山田 太郎` でログイン → 名前「防災テックの会」でグループを作ろうとする → 「同じ名前のピアグループがあります」が出て、グループは増えない |

### FB2-2 誰を誘い済み（返事待ち）か画面で分かる
| ID | 種別 | 前提 → 操作 → 期待結果 |
|---|---|---|
| FB2-2-01 | 自動 | G+、A が N1 を作り、B・C・D を誘い、B が承認・C が辞退 → A で `GET /api/v1/peer-groups/<N1>` → `pendingInvitations` がちょうど [D への誘い]、要素はちょうど `id`・`from`・`to`・`createdAt` の4項目（`from` が A、`to` が D）。B（承認してメンバー）で見ても同じ。E（メンバーでない）で見ると空配列。別のテストで、`created_at` を固定した返事待ちの誘い3件（DB に直接入れる。2件は同じ時刻で id の順を逆に入れる）→ 古い順、同じ時刻は id の文字列順 |
| FB2-2-02 | 自動 | G+、メンバーでない C で `GET /peer-groups/<P>` → ちょうど11項目（Sprint 2 の9項目に `pendingInvitations`・`connectionRequests`）、`relationToMe` がちょうど `isMember`・`similarity`・`connected` の3項目 |
| FB2-2-20 | 自動 | 画面: メンバーとしてグループの詳細を開く → 返事待ちの人が分かる（置き場所・文言は UI 仕様）。誘う一覧で返事待ちの人は「返事待ち」と分かり、選べない（誘う操作ができない見た目。`POST` を呼ばない）。誘いの 201 の後、その人がすぐ返事待ちとして出る: 誘う一覧のその行が「返事待ち」になり（Sprint 2 の「誘いました」を置き換える）、返事待ちの誘いの欄に応答から足す（`GET /peer-groups/{id}` を呼ばない）。メンバーでない時は返事待ちの欄が出ない |
| FB2-2-30 | 手動 | 起動済み・シード済み → `原田 颯太` でログイン → 「まちの実証実験ラボ」の詳細 → 返事待ちに `山田 太郎` が出る。誘う一覧で `山田 太郎` が返事待ちで選べない |

### FB2-5 ピアの詳細で入っているピアグループが分かる
| ID | 種別 | 前提 → 操作 → 期待結果 |
|---|---|---|
| FB2-5-01 | 自動 | G+、A でログイン → `GET /peers/<B>` の `groups` がちょうど [P]（要素はちょうど `id`・`name`・`memberCount` の3項目、`memberCount` 2）。D → [Q]、X → [R]、C → []。応答はちょうど10項目（Sprint 1 の9項目に `groups`）。別のテストで、D を P にも入れる（DB に直接）→ D の `groups` が [P, Q]（name の順。id の順とは逆）。C と Q の接続を DB に直接入れる → C の `groups` は [] のまま（接続しているだけのグループは含めない） |
| FB2-5-20 | 自動 | 画面: ピアの詳細に入っているグループの名前が出る（`groups` の順）。名前を選ぶと `GET /peer-groups/<id>` を1回呼んでグループの詳細に切り替わる。キーボードだけで選べる。`groups` が空なら、入っていないことが文字で分かる（UI 仕様） |
| FB2-5-30 | 手動 | 起動済み・シード済み・`山田 太郎` でログイン → 自分の詳細に「防災テックの会」が出る → 選ぶと詳細。`鈴木 一郎` の詳細には2つのグループが出る |

### S3-1 メッセージ付きでつながり申請できる

#### API（`POST /connection-requests`・`GET /peers/{id}` の `pendingRequest`）
| ID | 種別 | 前提 → 操作 → 期待結果 |
|---|---|---|
| S3-1-01 | 自動 | G、A でログイン → `POST /api/v1/connection-requests` 本文 `{"toPeerId":"<F>","message":"よろしくお願いします"}` → 201、ちょうど `id`・`from`・`to`・`message`・`status`・`createdAt`・`respondedAt` の7項目。`from` が A・`to` が F（`PeerSummary`）、`status` `pending`、`respondedAt` null。F の `GET /notifications` に `kind: connection_request`・`actor` A・`request` がちょうど `{id, status: pending, message: よろしくお願いします}`・`read` false・`actionRequired` true の1件（項目はちょうど7項目）、`unreadCount` 1。F の `GET /me` の `pendingInboxCount` 1 |
| S3-1-02 | 自動 | メッセージ: (1) `message` を省く → 201 で `message` が空文字 (2) 前後の空白・改行を除く（「 一行目＋改行＋二行目 」→「一行目＋改行＋二行目」）(3) ちょうど200文字（絵文字を含む。コードポイント）→ 201。次は 400 `VALIDATION_ERROR` で行が増えない: 201文字、タブ・復帰 `\r`・文字コード0・U+2028・対になっていないサロゲートを含む、ゼロ幅空白だけ、数値、null。`toPeerId` が 無い・`abc` |
| S3-1-03 | 自動 | G、A でログイン → 次はすべて本文ちょうどの 409 で、行が増えない: (1) 自分 A へ → `REQUEST_SELF` (2) つながっている B へ → `ALREADY_CONNECTED` (3) 返事待ちの A→D がある時に A→D → `REQUEST_ALREADY_PENDING` |
| S3-1-04 | 自動 | 相互の申請の自動成立: G、X が F へ申請（201 pending。API で作る）→ F が X へ申請 → 201 で `status` `accepted`、`respondedAt` あり。X→F の申請も `accepted` で、2つの `respondedAt` が同じ。`connections` に X と F の1行（id の小さい方が `peer_a`）。`GET /peers/<X>` の `degree` 1、F は 2。X の一覧に `connection_request_accepted`（`actor` F、`request.id` が X→F の申請）が1件。F の一覧の X→F の `connection_request` は既読・`actionRequired` false、`request.status` `accepted`。F→X の申請にはお知らせが無い |
| S3-1-05 | 自動 | 確かめる順序: (1) G に無い uuid のピアへ → 404 `PEER_NOT_FOUND` (2) `toPeerId` が `abc` → 400 (3) Cookie なし・`toPeerId` が `abc` → 401 (4) 本文の形: 壊れた JSON → 400、`Content-Type: text/plain` → 400、`Content-Type` なし → 400、未知のプロパティ `"extra":1` を足す → 201（無視する）、`toPeerId` を大文字の uuid で → 201 で `to.id` が小文字 |
| S3-1-06 | 自動 | 本文の上限 4096 バイト（ADR 0005。Sprint 1 の申し送り (1)）: ちょうど 4096 → 201、4097 → 413 `REQUEST_REJECTED`、Cookie なしで 4097 → 413（401 ではない）、DB 接続エラーの状態・正しい Cookie で 4097 → 413（503 ではない）、マイグレーション未完了の状態で 4097 → 413。UTF-8 として正しくない並び（0xFF）を `message` の中ほどに含む → 400（Cookie なしでも 400）。どの場合も行が増えない |
| S3-1-07 | 自動 | Cookie なし・正しい本文 → 401。正しい Cookie・DB 接続エラーの状態 → 503 `DB_UNAVAILABLE` |
| S3-1-08 | 自動 | 申請し直し: G、E→A は declined → E が A へ申請 → 201 `pending`（辞退の後は申請できる）。S3-3-01 の取り消しの後に同じ相手へ → 201 |
| S3-1-09 | 自動 | 同時の操作（`Promise.all`。10回くり返し、どの回も 500 が無い）: (1) A→F と F→A を同時に → どちらも 201 で、片方の応答の `status` が `pending`（先に処理された方）、もう片方が `accepted`（後に処理された方が自動成立）。その後、2つの申請はどちらも `accepted`、`connections` に A-F が1行、2人の間の pending が0件 (2) A→F を2つ同時に → 1つが 201、もう1つが 409 `REQUEST_ALREADY_PENDING`、pending が1件・F 宛のお知らせが1件 |
| S3-1-10 | 自動 | 詳細の `pendingRequest`: G、A が F へ申請した後 → A で `GET /peers/<F>` の `relationToMe` がちょうど `hop`・`similarity`・`mutualConnections`・`pendingRequest` の4項目で、`pendingRequest` がちょうど `{id, direction: outgoing, message, createdAt}`。F で `GET /peers/<A>` → `direction: incoming`。A で `GET /peers/<A>`（自分）→ null。A で `GET /peers/<C>`（申請なし）→ null。G の A→D（DB に直接入れた pending）も A から D を見ると `outgoing` |
| S3-1-11 | 自動 | 1つのトランザクション: `connection_request` のお知らせの insert を失敗させる（一時的なトリガー）→ A→F → 500、`connection_requests` に行が残らない |

#### 画面
| ID | 種別 | 前提 → 操作 → 期待結果 |
|---|---|---|
| S3-1-20 | 自動 | ピアの詳細（`GET /peers/{id}` を差し替え）: 相手が自分でなく、`hop` が 1 でなく、`pendingRequest` が null → 申請の操作がある。メッセージを入れて送る → `POST /connection-requests` が `toPeerId` と入れたメッセージで1回呼ばれ（送信中にもう一度押しても1回）、成功後に申請中の見た目になる（201 の `status` が `pending` なら応答から作り、`GET /peers/{id}` を呼ばない。`accepted`（自動成立）なら詳細を読み込み中を出さずに取り直し、つながっている見た目になる。`connections.md` §2・`detail-pane.md` §9.3）。`pendingRequest.direction` が `outgoing` → 申請中と分かり、取り消す操作がある（S3-3-20）。`incoming` → 申請が届いていることとメッセージが分かり、承認・辞退の操作がある（置き場所は UI 仕様）。`hop` が 1 → つながっていることが分かり、申請の操作は無い。自分 → 申請の操作は無い |
| S3-1-21 | 自動 | 申請の失敗: 409 `REQUEST_SELF`・`ALREADY_CONNECTED`・404 → 応答の message を表示する。409 `REQUEST_ALREADY_PENDING` → message を表示し、その人の詳細を取り直して、申請中（または届いている）の見た目にする（打ち切りの後の送り直し。ADR 0010 の 6）。503・`API_UNREACHABLE` → message を表示し、入れたメッセージが残り、もう一度送れる |
| S3-1-22 | 自動 | メッセージの欄: 空でも送れる。200文字（コードポイント）まで送れ、201文字は送れない（`POST` を呼ばない）ことと理由が文字で分かる |
| S3-1-23 | 自動 | 送信中のボタンの文字のコントラスト（デザインレビュー C1 指摘3。`connections.md` §7・`notifications.md` §5。S3-1・S3-2・PG-7 とお知らせの誘いで共通）: 主ボタン（申請を送る・承認する・賛成する・お知らせの「参加する」）の送信中の文字色が `--color-text-on-primary-sub`、副ボタン（取り消す・辞退する・反対する など）の送信中の文字色が `--color-text-sub`。画面のテストで、送信中の主ボタン・副ボタンが UI 仕様のクラス（または属性）を持つことと、スタイルシートのその規則の `color` がそれぞれの変数であること（CSS を文字列として読む）を確かめる。Sprint 2 の `.notice__actions [aria-disabled='true']` の規則も主ボタンは同じ |
| S3-1-30 | 手動 | 起動済み・シード済み・`山田 太郎` でログイン → 図で `佐藤 花子` を選ぶ → メッセージを入れて申請 → 申請中になる → ログアウトして `佐藤 花子` でログイン → 未読の件数が1で、お知らせに山田 太郎からの申請とメッセージが出る |

### S3-2 届いた申請を承認・辞退できる

#### API（`POST /connection-requests/{id}/accept`・`/decline`）
| ID | 種別 | 前提 → 操作 → 期待結果 |
|---|---|---|
| S3-2-01 | 自動 | G、A が F へ申請 → F が `POST /api/v1/connection-requests/<id>/accept`（本文なし）→ 200、`status` `accepted`、`respondedAt` が ISO 8601。`connections` に A-F の1行（id の小さい方が `peer_a`）。A で `GET /peers/<F>` の `relationToMe.hop` 1・`pendingRequest` null、`degree` が F 2・A 3。F の申請のお知らせが既読・`actionRequired` false・`request.status` `accepted`、F の `unreadCount` 0、`pendingInboxCount` 0。A の一覧に `connection_request_accepted`（`actor` F、`request.id` がその申請）が1件、未読 |
| S3-2-02 | 自動 | G、A が F へ申請 → F が decline → 200 `declined`。`connections` は増えない。F のお知らせは既読。A の一覧に `connection_request_declined`（`actor` F）が1件。A がもう一度 F へ申請 → 201 |
| S3-2-03 | 自動 | 返事の拒否（どれもつながり・申請・お知らせの状態が変わらない）: (1) 申請した A が accept → 403 `FORBIDDEN` (2) 関係のない C が decline → 403 (3) 承認済みに F が accept・decline → 409 `REQUEST_NOT_PENDING` (4) 取り消し済みに accept → 409 (5) 承認済みに C が accept → 403（存在 → 権限 → 状態の順） (6) 存在しない uuid → 404 `REQUEST_NOT_FOUND`、グループの接続の申請の id → 404 `REQUEST_NOT_FOUND` (7) `abc` → 400 (8) Cookie なし → 401 (9) DB 接続エラーの状態 → 503 |
| S3-2-04 | 自動 | 同時の操作（10回くり返し、500 が無い）: (1) F の accept と decline を同時 → 1つが 200、もう1つが 409 `REQUEST_NOT_PENDING`。つながりの有無が成功した方と合う (2) F の accept と A の cancel を同時 → 1つが 200、もう1つが 409。`accepted` ならつながりが1行、`cancelled` なら0行 |
| S3-2-05 | 自動 | 1つのトランザクション: `connections` への insert を失敗させる（一時的なトリガー）→ accept → 500、申請は `pending`、F のお知らせは未読、A に結果のお知らせが無い |
| S3-2-06 | 自動 | accept・decline・cancel に大きな本文（例 64KB。送り方は Sprint 2 の PG-4-09 と同じ）を付ける → 本文を読まずに通常どおり（413 にならない） |
| S3-2-07 | 自動 | 承認の後の図: S3-2-01 の後 → `GET /peers/<A>/network?depth=1` の `nodes` に F（hop 1）と `edges` に A-F。`GET /peers/<F>/network?depth=1` の `nodes` に A |

#### 画面
| ID | 種別 | 前提 → 操作 → 期待結果 |
|---|---|---|
| S3-2-20 | 自動 | お知らせの `connection_request`（`actionRequired` true）→ 申請した人の名前とメッセージ、承認・辞退の操作がある。承認すると `accept` が1回呼ばれ（送信中にもう一度押しても1回）、成功後にその項目が承認済みの見た目になって操作が消え、`GET /me` を取り直してその `unreadNotificationCount` が件数の表示になる（手元で数え直した値と違う値を返して確かめる）。辞退も同じ。`actionRequired` false の項目には操作が無く、状態が文字で分かる |
| S3-2-21 | 自動 | `accept` が 409 `REQUEST_NOT_PENDING` → message を表示し、一覧を取り直す。403・404・503・`API_UNREACHABLE` → message を表示し、読み込み中のまま止まらない |
| S3-2-22 | 自動 | 承認の成功後、今の中心の network を取り直す（読み込み中の表示は出さない。Sprint 2 の PG-4-24 と同じ）。その応答で自分と申請した人が線で結ばれる。ピアの詳細から承認した時も同じで、詳細はつながっている見た目になる |
| S3-2-23 | 自動 | お知らせのピアの端（デザインレビュー C1 提案13。`notifications.md` §8.1）: ピアどうしの申請・結果のお知らせで「（名前）さんの詳細を見る」を押す → 図でそのピアを選んだ時と同じ動き（選択中になり、`GET /peers/<id>` を1回呼んで詳細を読み込む）になり、フォーカスが `#detail-title` に移る。あなた自身の端には「詳細を見る」が無い |
| S3-2-24 | 自動 | 成立のお知らせの「見る」で図を取り直す（ユーザー決定 2026-10-28。`notifications.md` §8.1・`graph.md` §8.3）: `connection_request_accepted` のお知らせで「（名前）さんの詳細を見る」を押す → S3-2-23 と同じ選ぶ動き（`GET /peers/<id>` を1回、フォーカスが `#detail-title`）に加えて、今の中心の network が1回だけ呼ばれ、その間「つながりを読み込み中…」が出ない（`.status` は idle のまま）。応答の図に相手と線が出る。`group_request_accepted` の「「◯◯」を見る」・ピアの端の「詳細を見る」でも同じ。中心が自分以外の時も、その中心で呼ばれる。`connection_request_declined`・`group_request_declined` の「見る」と、ほかの種類の「見る」と、お知らせを開いただけの時は network を呼ばない。取り直しが 503 の時は図がエラーの表示になり、フォーカスは `#detail-title` のまま |
| S3-2-30 | 手動 | S3-1-30 の続き: `佐藤 花子` でお知らせの申請を承認 → 件数が0になり、図の1周目に山田 太郎が出る → `山田 太郎` でログイン → お知らせに「佐藤 花子が承認した」が未読で出て、図の1周目に佐藤 花子が出る（デモ 1） |
| S3-2-31 | 手動 | ログインし直さない流れ（ユーザー決定 2026-10-28・2026-10-29。S3-2-30 はログインし直す流れ）: 2つのブラウザ（または Cookie を分けた別の窓）で S3-1-30 → S3-2-30 のデモ 1 を行う。`山田 太郎` 側は**図で 佐藤 花子 を選んで申請したまま（自分を選び直さずに）**、再読み込みせずに、30秒の件数の取り直しでお知らせの件数が増えるのを待つ → お知らせを開き「佐藤 花子さんの詳細を見る」を押す → 詳細が「つながっている」になり、「つながりを読み込み中…」が出ないまま図の1周目に佐藤 花子が出て線が引かれ、佐藤 花子に着く線（新しい自分との線を含む）が3回脈打って止まる（押す前と同じ注目の点でも、線が増えたので脈打つ）。詳細に「今の図には入っていません」が残らない。もう一度同じボタンを押しても脈打たない。あわせて、申請の後に自分を選び直してから同じ流れを行った時も3回脈打つこと（注目の点が変わる場合）を見る。PC 1280×800 とスマホ 390×844（スマホは図の所まで戻して見る）。写しか短い録画を `docs/sprints/img/` に残す |

### S3-3 送った申請を取り消せる

#### API（`POST /connection-requests/{id}/cancel`）
| ID | 種別 | 前提 → 操作 → 期待結果 |
|---|---|---|
| S3-3-01 | 自動 | G、A が F へ申請 → A が cancel（本文なし）→ 200、`status` `cancelled`、`respondedAt` あり。F のその申請のお知らせが既読・`actionRequired` false・`request.status` `cancelled`、F の `unreadCount` が1減る。取り消しのお知らせは誰にも増えない。A で `GET /peers/<F>` の `pendingRequest` null。A がもう一度 F へ申請 → 201 |
| S3-3-02 | 自動 | 取り消しの拒否（状態が変わらない）: (1) 受け取った F が cancel → 403 `FORBIDDEN` (2) 関係のない C → 403 (3) 取り消し済み・承認済み・辞退済みに A が cancel → 409 `REQUEST_NOT_PENDING` (4) 存在しない uuid → 404 `REQUEST_NOT_FOUND` (5) `abc` → 400 (6) Cookie なし → 401 (7) DB 接続エラーの状態 → 503 |

#### 画面
| ID | 種別 | 前提 → 操作 → 期待結果 |
|---|---|---|
| S3-3-20 | 自動 | ピアの詳細で `pendingRequest.direction` が `outgoing` → 取り消す操作 → `cancel` が1回呼ばれ、成功後に申請の操作に戻る（もう一度申請できる）。409 `REQUEST_NOT_PENDING` → message を表示し、詳細を取り直す（相手が先に承認していればつながっている見た目）。503・`API_UNREACHABLE` → message、もう一度押せる |
| S3-3-30 | 手動 | 起動済み・シード済み・`山田 太郎` でログイン → `佐藤 花子` へ申請 → 詳細で取り消す → 申請の操作に戻る → `佐藤 花子` でログイン → お知らせのその申請が取り消し済みで、未読の件数に入っていない → 再び `山田 太郎` で申請し直せる（デモ 2） |

### PG-7 ピア・ピアグループとして、ピアグループと接続を申請・承認できる

#### API（`/group-connection-requests`、network・詳細の追加）
| ID | 種別 | 前提 → 操作 → 期待結果 |
|---|---|---|
| PG-7-01 | 自動 | ピア → グループ: G3、C でログイン → `POST /api/v1/group-connection-requests` 本文 `{"toGroupId":"<P>","message":"よろしく"}` → 201、ちょうど `id`・`from`・`to`・`requestedBy`・`message`・`status`・`stage`・`votes`・`createdAt`・`respondedAt` の10項目。`from` がちょうど `{kind: peer, peer: C}`、`to` が `{kind: group, group: {P, name, memberCount: 2}}`、`requestedBy` C、`status` `pending`、`stage` `to`、`votes` がちょうど `{side: to, memberCount: 2, majority: 2, approvals: 0, rejections: 0, myVote: null, canVote: false}`。A・B の一覧に `group_request_received`（`actor` C、`actionRequired` true、項目はちょうど7項目、`groupRequest.votes.canVote` true）が1件ずつ。C には増えない |
| PG-7-02 | 自動 | ちょうど半数では成立しない: G3、A が W へ申請 → B が approve → 200、`status` `pending`・`votes.approvals` 1 → C が approve → `pending`（2 × 2 = 4 > 4 は偽）→ D が approve → `status` `accepted`・`respondedAt` あり。`peer_group_connections` に (A, W) の1行。A の `degree` が 2 → 3。成立のお知らせ `group_request_accepted`（`actor` D）が A・B・C・X に1件ずつ、D には無い。X（賛否をしていない）の `group_request_received` は既読・`actionRequired` false。B・C・D の `group_request_received` は賛否をした時に既読 |
| PG-7-03 | 自動 | 反対の過半数: G3、A が W へ申請 → B・C が reject（ちょうど半数で `pending` のまま）→ D が reject → `declined`。接続は増えない。`group_request_declined`（`actor` D）が A・B・C・X に1件ずつ。A がもう一度 W へ申請 → 201 |
| PG-7-04 | 自動 | どちらにも達しない: G3、A が W へ申請 → B・C が approve、D・X が reject → `pending` のまま（`votes` が approvals 2・rejections 2・memberCount 4・majority 3）。W のメンバーの `actionRequired` はすべて false。A が cancel → 200 `cancelled`、賛否の行は4つ残る。A が W へもう一度申請 → 201 で `votes.approvals` 0（前の賛否を数えない） |
| PG-7-05 | 自動 | グループ → ピア（代表の賛成を同時に数える）: G3、B が `{"fromGroupId":"<P>","toPeerId":"<C>"}` → 201、`stage` `from`、`votes` が `{side: from, memberCount: 2, majority: 2, approvals: 1, rejections: 0, myVote: approve, canVote: false}`。A に `group_request_proposed`（`actor` B、`actionRequired` true）、C には何も届かない。C が approve → 403（まだ届いていない）。A が approve → `stage` `to`、`votes.side` `to`・`memberCount` 1・`majority` 1。A の `group_request_proposed` が既読、C に `group_request_received`（`actor` B）。C が approve → `accepted`、`peer_group_connections` に (C, P)。`group_request_accepted`（`actor` C）が A・B に1件ずつ、C には無い |
| PG-7-06 | 自動 | 1人のグループから: G3、X が `{"fromGroupId":"<R>","toGroupId":"<P>"}` → 201 で `stage` `to`（X の賛成だけで 1 × 2 > 1）。`group_request_proposed` は誰にも無く、A・B に `group_request_received`。別のテストで、相手がピアの時に相手が reject → `declined`、申請する側の全員に `group_request_declined` |
| PG-7-07 | 自動 | グループ → グループ（両方に入っている人）: G3、D（Q と W のメンバー）が `{"fromGroupId":"<Q>","toGroupId":"<W>"}` → `stage` `from`（1/3）→ F が approve → `stage` `to`（2 × 2 > 3）、W の B・C・D・X に `group_request_received`（D は Q 側の `group_request_proposed` を持っていない。申請した本人のため）→ D が W の側として approve → 200（`votes.side` `to`・`myVote` approve）→ B が approve（2/4）→ C が approve → `accepted`。`group_group_connections` に (Q, W) の1行（`group_a` が Q。id の小さい方）。`group_request_accepted`（`actor` C）が D・E・F・B・X に1件ずつ（D は1件だけ）、C には無い。E の Q 側の `group_request_proposed` は `stage` が `to` になった時に既読 |
| PG-7-08 | 自動 | 段階の外の賛否: PG-7-07 で `stage` が `from` の間に、W だけのメンバー C が approve → 403 `FORBIDDEN`（相手側の賛否は届く前には受け付けない）。Q の E が reject、F が reject → 2 × 2 > 3 で `declined`（申請する側の反対の過半数）。W のメンバーにはお知らせが何も届かない。Q の D・E・F のうち、決めた F 以外（D・E）に `group_request_declined`。別のテストで、グループどうしの段階 `to` の不成立（設計レビュー C1 提案8）: PG-7-07 と同じく D が Q から W へ申請し F が approve（`stage` `to`）→ W の B・C が reject（2 × 2 > 4 は偽で `pending`）→ X が reject → `declined`、接続は増えない。`group_request_declined`（`actor` X）が B・C・D・E・F に1件ずつ（D は1件だけ）、X には無い。W のメンバーの `group_request_received` はすべて既読・`actionRequired` false |
| PG-7-09 | 自動 | 申請の拒否（どれも本文ちょうどで、行が増えない）: (1) G3 に無いグループの `fromGroupId` → 404 `PEER_GROUP_NOT_FOUND` (2) C が `fromGroupId` P（C はメンバーでない）→ 403 `FORBIDDEN` (3) 無いグループの `toGroupId` → 404 `PEER_GROUP_NOT_FOUND`、A が P から無いピアへ → 404 `PEER_NOT_FOUND` (4) A が P から P へ → 409 `REQUEST_SELF` (5) A が P へ（A は P のメンバー）→ 409 `CONNECT_OWN_GROUP`、A が P から B へ（B は P のメンバー）→ 409 `CONNECT_OWN_GROUP` (6) PG-7-05 の後に C が P へ → 409 `ALREADY_CONNECTED`、A が P から C へ → 409 `ALREADY_CONNECTED`。PG-7-07 の後（`group_a` が Q）に、W のメンバー B が W から Q へ（逆向き）→ 409 `ALREADY_CONNECTED`、Q のメンバー E が Q から W へ（同じ向き）→ 409 `ALREADY_CONNECTED`（設計レビュー C1 指摘4） (7) C が Q へ申請（返事待ち）の後に、D が Q から C へ → 409 `REQUEST_ALREADY_PENDING`（逆向き。自動成立にしない）、C がもう一度 Q へ → 409 `REQUEST_ALREADY_PENDING` (8) 400 `VALIDATION_ERROR`: `toPeerId` と `toGroupId` の両方、どちらも無い、`fromGroupId` なしで `toPeerId` だけ（ピアどうし）、`toGroupId` が `abc`、`message` が201文字・タブを含む、本文が `[]` |
| PG-7-10 | 自動 | 申請の確かめる順序: (1) C が `fromGroupId` P（メンバーでない）で無いグループへ → 403（404 ではない） (2) 無いグループの `fromGroupId` で `toGroupId` が `abc` → 400（404 ではない） (3) Cookie なし・`toGroupId` が `abc` → 401 (4) A が P から P へ（自分のグループ同士）→ 409 `REQUEST_SELF`（`CONNECT_OWN_GROUP` ではない） (5) 未知のプロパティ `"extra":1` → 201。大文字の uuid → 201 で応答の id は小文字 |
| PG-7-11 | 自動 | 賛否の拒否（状態・賛否の行・お知らせが変わらない）: G3、A が W へ申請した後 (1) W のメンバーでない E が approve → 403 (2) 申請した A が approve → 403（A は相手側でない） (3) B が approve した後に B が approve・reject → 409 `ALREADY_VOTED` (4) 成立の後に X が approve → 409 `REQUEST_NOT_PENDING`、E が approve → 403（存在 → 権限 → 状態の順） (5) 存在しない uuid・ピアどうしの申請の id → 404 `REQUEST_NOT_FOUND` (6) `abc` → 400 (7) Cookie なし → 401 (8) DB 接続エラーの状態 → 503 |
| PG-7-12 | 自動 | 取り消しは申請した人だけ（ユーザー決定: ADR 0010 末尾の2）: (1) PG-7-05（B が P から C へ申請）の `stage` が `from` の間に、申請していないメンバー A が cancel → 403 `FORBIDDEN`、申請は `pending`・`stage` `from` のまま、A の `group_request_proposed` は未読・`actionRequired` true のまま。続けて申請した B が cancel → 200 `cancelled`、A の `group_request_proposed` が既読・`actionRequired` false (2) B が P から C へもう一度申請し、A が approve して `stage` が `to` になった後 → A が cancel → 403（申請する側のメンバーでも申請した人でなければ取り消せない）、B が cancel → 200、C の `group_request_received` が既読・`actionRequired` false (3) 相手の C が cancel → 403 (4) 関係のない E → 403 (5) A が W へ申請（ピアから）→ W のメンバーの B が cancel → 403（相手側は取り消せない）、A が cancel → 200 (6) 決まった申請に、申請した人が cancel → 409 `REQUEST_NOT_PENDING`、申請する側のほかのメンバーが cancel → 403（存在 → 権限 → 状態の順）。403 のどの場合も申請・賛否の行・お知らせが変わらない。取り消しのお知らせはどの場合も増えない |
| PG-7-13 | 自動 | 途中でメンバーが増える（ADR 0009 の例1。加わった時のお知らせはユーザー決定: ADR 0010 末尾の4）: (1) 相手側・段階 `to`: G3、A が Q（3人: D・F・E）へ申請 → D が approve（1/3）→ D が Q に X を誘い X が承認（4人）→ X の一覧にこの申請の `group_request_received` がちょうど1件（`actor` A、`read` false、`actionRequired` true、`groupRequest.votes` が memberCount 4・majority 3・approvals 1・`myVote` null・`canVote` true）。X の `unreadCount` は承認の前と同じ（誘いのお知らせが既読になり、申請のお知らせが1件増える）。`GET /peer-groups/<Q>` の `connectionRequests[0].votes` が memberCount 4・majority 3 → F が approve → `pending`（2 × 2 > 4 は偽）→ X が approve → `accepted`。X の `group_request_received` が既読・`actionRequired` false、`group_request_accepted`（`actor` X）は A・D・F・E に1件ずつで X には無い (2) 申請する側・段階 `from`: G3、B が P から C へ申請（1/2）→ B が P に E を誘い E が承認（3人）→ E の一覧に `group_request_proposed` がちょうど1件（`actor` B、`actionRequired` true、`votes` が side from・memberCount 3・majority 2・approvals 1）。C には何も届かない → A が approve → `stage` `to`（2 × 2 > 3）、E の `group_request_proposed` が既読・`actionRequired` false、C に `group_request_received` (3) 送らない場合: G3、D が Q から W へ申請（`stage` `from`、1/3）→ B が W に A を誘い A が承認 → A にこの申請のお知らせは無い（まだ届いていない）→ F が approve → `stage` `to`、W の B・C・D・X・A に `group_request_received` が1件ずつ（A は届いた時のメンバーとして）→ D が Q に C を誘い C が承認 → C のこの申請のお知らせは `group_request_received` の1件のまま（Q の側の賛否は終わっている）。PG-7-02 の成立の後に W に E を誘い E が承認 → E にその申請のお知らせは無い |
| PG-7-23 | 自動 | 加わった時のお知らせは誘いの承認と同じトランザクション: PG-7-13 (1) の D の approve の後、`scb_test` で `kind` が `group_request_received` のお知らせの insert を失敗させる（一時的なトリガー。申請を作った後に置き、後で消す）→ X が誘いを承認 → 500 `INTERNAL_ERROR`（本文ちょうど）、X は Q のメンバーでない、誘いは `pending`、X の誘いのお知らせは未読のまま、D に `group_invitation_accepted` が無い、X に `group_request_received` が無い |
| PG-7-24 | 自動 | 誘いと返事待ちの接続の申請（ユーザー決定: ADR 0010 末尾の「設計レビューの指摘1」。断る時はどれも本文ちょうど `{"code":"PENDING_REQUEST_WITH_GROUP","message":"このピアグループとの間に返事待ちの接続の申請があるため、メンバーに加われません"}`）: (1) 誘う時・ピア → グループ: G3、C が P へ申請（返事待ち・`stage` `to`）→ A が P に C を誘う → 409、行が増えない（誘い・お知らせ） (2) 誘う時・グループ → ピア: B が P から C へ申請（`stage` `from`）→ A が C を誘う → 409。A が approve して `stage` が `to` になった後も → 409 (3) 承認の時・ピア → グループ: A が P に C を誘う（201）→ C が P へ申請 → 201（返事待ちの誘いがあっても申請はできる）→ C が誘いを承認 → 409。C は P のメンバーでない、誘いは `pending`、C の誘いのお知らせは未読・`actionRequired` true、A に `group_invitation_accepted` が無い、C に `group_request_*` のお知らせが無い、申請は `pending`・`votes` が変わらない → C が申請を cancel → C が誘いを承認 → 200、C は P のメンバー、`peer_group_connections` に (C, P) が無い (4) 承認の時・グループ → ピア: A が P に C を誘う → B が P から C へ申請 → A が approve（`stage` `to`）→ C が誘いを承認 → 409 → C が reject（相手のピアとして辞退）→ `declined` → C が誘いを承認 → 200。別のテストで、`stage` `from` の間に C が承認 → 409、B が cancel した後に C が承認 → 200 (5) 断らない場合: 辞退は断らない（(3) の申請が返事待ちの間に C が誘いを辞退 → 200）。PG-7-05 の成立の後（C と P が接続済み）に A が C を誘う → 201、C が承認 → 200（C は P のメンバーかつ接続。A 中心 depth=1 の network で `memberships` と `groupConnections` の両方に P-C）。X が R から P へ申請（返事待ち。端はグループどうし）→ A が P に X を誘う → 201、X が承認 → 200。E が W へ申請（返事待ち）→ A が P に E を誘う → 201（別のグループとの申請） (6) 確かめる順序: C への返事待ちの誘いがあり、かつ C と P の間に返事待ちの申請がある時に A が C を誘う → 409 `INVITATION_ALREADY_PENDING`。C が誘いを辞退した後に C と P の間の申請を作り、辞退済みの誘いを C が承認 → 409 `INVITATION_NOT_PENDING`。(3) の状態で B が C の誘いを承認 → 403 `FORBIDDEN` (7) 同時の操作（`Promise.all`。10回くり返し、どの回も 500・デッドロックが無い）: A が P に C を誘った後、C の誘いの承認と、C の P への申請（`POST /group-connection-requests`）を同時 → 「承認 200・申請 409 `CONNECT_OWN_GROUP`」か「申請 201・承認 409 `PENDING_REQUEST_WITH_GROUP`」のどちらか。どの回の後も、C が P のメンバーでありながら C と P の間に返事待ちの申請か接続がある、ということが無い |
| PG-7-14 | 自動 | 一度成立したら戻らない: PG-7-02 の後に W にメンバーを足す（誘いと承認）→ その申請は `accepted` のまま、接続の行も残る。`GET /peer-groups/<W>` の `connectionRequests` に、成立した申請は含まれない |
| PG-7-15 | 自動 | 同時の操作（`Promise.all`。10回くり返し、どの回も 500・デッドロックが無い）: (1) G3、A→W に B・C が賛成済み → D と X が同時に approve → 1つが 200 で `accepted`、もう1つが 409 `REQUEST_NOT_PENDING`。接続は1行、成立のお知らせは受け取る人ごとに1件 (2) A が W へ、B が W から A へ、を同時に → 1つが 201、もう1つが 409 `REQUEST_ALREADY_PENDING`（A は W のメンバーでないので `CONNECT_OWN_GROUP` にならない）(3) D の approve（成立の最後の1人）と A の cancel を同時 → 片方だけが成功し、`accepted` なら接続1行、`cancelled` なら0行 (4) 人数で過半数が変わる賛否と誘いの承認（設計レビュー C1 指摘3）: G3、A が Q（3人: D・F・E）へ申請 → D が approve（1/3）→ D が Q に X を誘う（返事待ち）→ F の approve と、X の誘いの承認を同時 → どちらも 200（X はこの申請の端でないので 409 `PENDING_REQUEST_WITH_GROUP` にならない）。結果は次のどちらか一方と一致する: (i) F が先 → 申請は `accepted`（2 × 2 > 3）、X にこの申請のお知らせは無い (ii) X が先 → Q は4人で 2 × 2 > 4 は偽のため `pending`、X にこの申請の `group_request_received` がちょうど1件で未読・`actionRequired` true（`votes` が memberCount 4・majority 3・approvals 2）。状態と X のお知らせの有無の組み合わせが (i)・(ii) 以外（例: `accepted` なのに X に未読の `group_request_received`）になる回が無い。誘いの承認と、誘われた人とそのグループの間の申請の作成が同時の場合は PG-7-24 (7) |
| PG-7-16 | 自動 | `scb_test` のスキーマ（data-model §2.12〜§2.15）: `peer_group_connections` の主キー（同じ組2行で違反）、`group_group_connections` の主キーと `group_a < group_b`（逆の順・同じ id で違反）、`group_connection_requests` の両端の数（両端が2つ・0つで違反）、ピアどうしの行の禁止、同じグループどうしの禁止、`stage`・`status` の値、`stage='from'` で `from_group_id` が NULL は違反、`responded_at` と `status` の整合、`accepted` で `stage='from'` は違反、同じ2者の pending を向きを変えて2行で違反（declined と pending は並べられる）、`group_connection_votes` の主キー（同じ申請・同じ側・同じ人を2行で違反。違う側なら並べられる）と `side`・`vote` の値。ピアグループを消すと、そのグループの接続・申請・賛否の行が消える（CASCADE） |
| PG-7-17 | 自動 | 1つのトランザクション: `peer_group_connections` への insert を失敗させる（一時的なトリガー）→ PG-7-02 の D の approve → 500、D の賛否の行が無い、申請は `pending`、お知らせは増えない・既読にならない。段階の進み（設計レビュー C1 提案8）: PG-7-05 で B が P から C へ申請した後（`stage` `from`）、`kind` が `group_request_received` のお知らせの insert を失敗させる → A の approve → 500、申請は `pending`・`stage` `from`、A の賛否の行が無い、A の `group_request_proposed` は未読・`actionRequired` true のまま、C にお知らせが無い |
| PG-7-18 | 自動 | 図と多さ（network.md §11）: G+ に接続 (A, Q)（ピア↔グループ）と (P, Q)・(P, R)（グループ↔グループ）を DB に直接入れる → A で `GET /peers/<A>/network?depth=1` → `nodes` は A・B・C のまま（D は入らない。ホップに数えない）、最上位がちょうど8項目（`groupConnections`・`groupGroupConnections` が加わる）、`groups` が [P, Q]（Q は範囲内のメンバーがいないが A と接続している）で各要素がちょうど `id`・`name`・`memberCount`・`degree`・`interfaces` の5項目、P の `degree` 2・Q の `degree` 2、`memberships` が P-A・P-B だけ、`groupConnections` がちょうど [{group: Q, peer: A, strength: 0}]、`groupGroupConnections` がちょうど [{source: Q, target: P, strength: 0}]（R は `groups` に無いので P-R は出ない）。A の `degree` 3（つながり2 + 接続1）、`GET /peers/<A>` の `degree` も 3。X 中心 depth=1 → `groups` が [R]、`groupGroupConnections` が空。`GET /peers/<F>` の `relationToMe.hop`（A から）は null のまま |
| PG-7-19 | 自動 | 形と並び（network.md §11.2 の 5）: PG-7-18 の前提のどの中心・どの depth でも、`groupConnections` の `peer` が `nodes`・`group` が `groups` にあり、`groupGroupConnections` の両端が `groups` にあり、`groups` の各要素が `memberships` か `groupConnections` に線を持つ。`groupConnections` は group の id → peer の id の順、`groupGroupConnections` は source → target の順。G+（接続なし）では2つとも空配列で、`groups`・`memberships` は Sprint 2 の PG-6-01〜PG-6-06 と同じ |
| PG-7-20 | 自動 | 本文: `POST /group-connection-requests` の上限 4096 バイト（ちょうど 4096 → 201、4097 → 413、Cookie なしで 4097 → 413、DB 接続エラーの状態・正しい Cookie で 4097 → 413、0xFF を含む → 400）。approve・reject・cancel に大きな本文（例 64KB）→ 本文を読まずに通常どおり |
| PG-7-21 | 自動 | グループの詳細: PG-7-01 の後 → A で `GET /peer-groups/<P>` の `connectionRequests` がちょうど [その申請]（10項目）で `votes.canVote` true、C で見ると `canVote` false・`myVote` null、E で見ても申請は同じ1件。A が approve した後に A で見ると `myVote` approve・`canVote` false。並び: 返事待ちが2件ある時は申請の新しい順。PG-7-05 の成立の後 → C で `GET /peer-groups/<P>` の `relationToMe.connected` true、A（メンバー）で false、`connectionRequests` は空 |
| PG-7-22 | 自動 | Cookie なしで `POST /group-connection-requests`（正しい本文）・`/approve`・`/reject`・`/cancel` → 401。正しい Cookie・DB 接続エラーの状態 → どれも 503 |

#### 画面
| ID | 種別 | 前提 → 操作 → 期待結果 |
|---|---|---|
| PG-7-30 | 自動 | ピアから申請: グループの詳細（差し替え）で `isMember` false・`connected` false で、自分とこのグループの返事待ちの申請が `connectionRequests` に無い → つながる申請の操作がある。送ると `POST /group-connection-requests` が `toGroupId`（とメッセージ）で1回呼ばれ、成功後に申請中（賛否の数が分かる）になる。`connected` true → 接続していることが分かり、あなたとしての申請の操作は無い（「ピアグループとして申請する」は残る。PG-7-31）。`isMember` true → この操作は無い。409 → message を表示し、`REQUEST_ALREADY_PENDING` ならグループの詳細を取り直す |
| PG-7-31 | 自動 | グループとして申請（入口は相手の詳細。ユーザー決定 2026-10-28。`connections.md` §4）: 相手（ピアまたはピアグループ）の詳細に「ピアグループとして申請する」がある → 押すと `GET /peers/<自分>` を1回呼び、その `groups` から申請する側のグループを選べる。選べないもの: 相手がピアの時は相手が入っているグループ（相手の詳細の `groups`）、相手がグループの時は相手のグループ自身と、相手の `connectionRequests` にそのグループとの返事待ちの申請があるグループ。選んで送ると `POST /group-connection-requests` が `fromGroupId` と `toPeerId`（または `toGroupId`）で1回呼ばれる。成功後、申請する側の賛否を集めていること（`stage` `from`、あと何人）が分かる。どのグループにも入っていない時・選べるグループが無い時は、送る操作が無く、理由が文字で分かる（`connections.md` §4.2） |
| PG-7-32 | 自動 | お知らせの `group_request_proposed`・`group_request_received`（`actionRequired` true）→ 申請する側と相手の名前、メッセージ、今の賛否の数（賛成・反対・決まるのに要る人数・人数。`votes` から）と、賛成・反対の操作がある（相手がピアの時は承認・辞退の文言。UI 仕様）。押すと `approve`（または `reject`）が1回呼ばれ、成功後に応答の賛否の数・状態で項目が新しくなり、操作が消え、`GET /me` の件数で表示を直す。`group_request_accepted`・`_declined` は結果が分かり、操作は無い。409 → message を表示し一覧を取り直す。賛否の数の行（`connections.md` §5。デザインレビュー C1 指摘1）: 全員が賛否を済ませても決まらない時（残り = `memberCount` − `approvals` − `rejections` が 0。例 メンバー 4人で賛成 2・反対 2）は「今は決まりません」の文が出て「あと N人」が出ない。申請した人（`requestedBy` が自分）には「取り消して、申請し直せます。」が出る。残りの人数で届かない側の「あと N人」は出ない（例 メンバー 4人で賛成 0・反対 2 → 賛成側の「あと N人」が無い）。お知らせの開いた中の賛否の数には「あなたの賛否」の行（「あなたは賛成しました。」／「あなたは反対しました。」）を出さない（`notifications.md` §8.1。サイクル1 動作確認 不具合3）: お知らせで賛成した 200 の後、その項目の中に「あなたは賛成しました。」はちょうど1回（状態の文 `.notice__status` の中）だけある。反対も同じ。返事待ちで自分がすでに賛否を済ませた項目・終わった申請（`accepted`・`declined`・`cancelled`）の項目も、開いた中に「あなたの賛否」の行が無い。側・数・要る人数・決まらない・側がピアの行はそのまま出る |
| PG-7-33 | 自動 | グループの詳細の `connectionRequests` → 返事待ちの申請ごとに相手（または申請する側）の名前・段階・賛否の数が出る。`votes.canVote` true の申請には賛成・反対の操作がある（お知らせからでなくても、ここから賛否できる）。自分が申請した人（`requestedBy` が自分）の申請にだけ取り消す操作があり、申請する側のほかのメンバーには無い（ユーザー決定: ADR 0010 末尾の2）。段階 `from` の申請には、相手にまだ届いていないことが文字で分かる（「まだ（相手の名前）には届いていません」。相手が自分なら「まだあなたには届いていません」。返事の操作は無い。`connections.md` §3.1・§6.1。改善候補1）。賛否の数の行は PG-7-32 と同じ規則（決まらない時・届かない側）。賛成・反対の 200 の後（デザインレビュー C1 指摘4・提案9・提案13。`connections.md` §6.1・§6.2）: その項目の賛否の数・状態・あなたの賛否・結果の文が応答で替わる。成立（`accepted`）しても項目と結果の文は残り、見出しの返事待ちの件数（手元の `pending` の数）が1減る。グループの詳細は取り直さない（`GET /peer-groups/{id}` を呼ばない）。あなたが端のピアなら「接続しています」になる。手元で終わった項目は、その後の一覧の静かな取り直しでも残る。返事待ちが0件で終わった項目だけの時は見出しが「（返事待ち 0件）」で、0件の文は出ない。ここでは「あなたの賛否」の行を今までどおり出す（自分が賛成した申請に「あなたは賛成しました。」がある。PG-7-32 のお知らせの側とは違う。`connections.md` §5） |
| PG-7-34 | 自動 | 図: network の応答から Cytoscape.js の要素を作る純関数 → `groupConnections` の数だけピアとグループの線、`groupGroupConnections` の数だけグループどうしの線ができ、どちらも所属の線（`memberships`）・つながりの線（`edges`）と別の種類の印を持つ（見た目は UI 仕様）。どちらも輪の位置の計算の対象にならない。ピアの円の大きさは `degree` の値で決まる（Sprint 1 の S1-2-21 の決め方のまま、接続を数えた `degree` を使う）。グループの四角の大きさは `groupSize(degree, 縮尺)`（ユーザー決定 2026-10-28。`graph-style.md` §10.1.1）: 縮尺 0.5 で degree 0 → 15、1 → 19.5、4 以上 → 24（誤差 1e-9。値はユーザー決定 2026-10-28 の最小 30・最大 48・上限 4）。`memberCount` を変えても変わらない。置き方の関数（PG-6-24）が使う四角の一辺も同じ `groupSize` の値。凡例: `groupConnections` か `groupGroupConnections` が1つ以上ある時だけ「四角への実線: 接続」があり、大きさの項目は「円・四角の大きさ: つながりの多さ」。範囲内のメンバーがいないグループは、接続しているピアの位置を置き場所の目標にする。スタイル: 接続の線（ピアとグループ・グループどうし）のもとの規則は `line-style` が `solid`、`line-color` が `GRAPH_TOKENS.colorGroupConnection`（tokens.css の `--color-graph-connection` と一致） |
| PG-7-35 | 自動 | 画面（ユーザー決定: ADR 0010 末尾の「設計レビューの指摘1」）: (1) 誘う一覧で誘うと `POST /peer-groups/{id}/invitations` が 409 `PENDING_REQUEST_WITH_GROUP` → 応答の message を表示し、一覧は使え、ほかの人を誘える。その人は「返事待ち」の見た目にならない (2) お知らせの誘いで承認すると `accept` が 409 `PENDING_REQUEST_WITH_GROUP` → 応答の message を表示し、その項目は返事待ちのまま承認・辞退の操作が残る（辞退はできる）。読み込み中のまま止まらない |
| PG-7-40 | 手動 | 起動済み・シード済み → `佐藤 花子` でログインし「防災テックの会」（4人）へ申請 → `山田 太郎`・`鈴木 一郎` で順に賛成 → まだ成立しない（2人の賛成は半数）ことが詳細・お知らせで分かる → `山崎 誠` で賛成 → 成立し、図で 佐藤 花子 と「防災テックの会」が実線で結ばれ、佐藤 花子の円が少し大きくなり（多さ +1）、「防災テックの会」の四角が大きくなる（縮尺 0.5 で一辺 15 → 19.5。図の一覧のその行が「・接続 1」、「防災テックの会」を選ぶと選択中の行に「接続 1。」）。`高橋 涼` のお知らせは返事が要らなくなり、成立のお知らせが届いている（デモ 3）。スマホ 390×844 でも、成立した後に「防災テックの会」を選ぶと名前がキャンバスの中に収まる（端で切れない） |
| PG-7-41 | 手動 | 起動済み・シード済み・`山田 太郎` が「まちの実証実験ラボ」の誘いに返事をしていない（承認していると、ラボは4人になり、下の2人の賛成では成立しない。設計レビュー C1 提案13）→ `山田 太郎` で「防災テックの会」から「まちの実証実験ラボ」へ申請 → `鈴木 一郎`・`山崎 誠` で賛成（申請する側の過半数 3/4）→ 「まちの実証実験ラボ」のメンバー（`原田 颯太`・`小野 菜摘`）で賛成（2/3）→ 成立し、図で2つのグループの四角が実線で結ばれ、両方の四角が大きくなる（図の一覧の2つの行の「・接続 N」がそれぞれ1増える）（デモ 4）。途中で、申請する側の過半数の前は相手側にお知らせが届いていないことも見る。最後に賛成した人の図（中心は自分）では、成立したグループどうしの線は薄い灰の細い線で出て、「防災テックの会」を選ぶと濃く太くなる（デザインレビュー C1 提案7。`graph-style.md` §11.6 の手動の確認 (5)） |
| PG-7-42 | 手動 | グループの成立のお知らせの「見る」で図を取り直す（ユーザー決定 2026-10-28・2026-10-29。S3-2-24・S3-2-31 のグループ版）: PG-7-40 を、`佐藤 花子` の窓（通常の窓）を開いたまま、賛成する3人は Cookie を分けた別の窓で行う → `山崎 誠` の賛成で成立した後、`佐藤 花子` 側は**「防災テックの会」を選んだまま**、再読み込みせずに、30秒の件数の取り直しでお知らせの件数が増えるのを待つ → お知らせを開き、成立のお知らせ（`group_request_accepted`）の「「防災テックの会」を見る」を押す → 詳細が「防災テックの会」になり、「つながりを読み込み中…」が出ないまま、図で 佐藤 花子 と「防災テックの会」が実線で結ばれ、「防災テックの会」に着く線（新しい実線とメンバーへの点線）が3回脈打って止まる（押す前と同じ注目の点でも、線が増えたので脈打つ）。もう一度同じボタンを押しても脈打たない。PC 1280×800 で行う（スマホの「見る」の取り直しは S3-2-31 で見る）。写しを `docs/sprints/img/` に残す |
| PG-7-36 | 自動 | お知らせで誘いを承認した後（デザインレビュー C1 提案13。`notifications.md` §8.4。ユーザー決定: ADR 0010 末尾の4）: 誘いの `accept` が 200 → 読み込み中を出さずにお知らせの一覧が取り直され（`GET /notifications` を1回）、加わったグループの返事待ちの接続の申請のお知らせ（差し替えた応答に含める）が出る。項目の開閉・状態の文・フォーカスは保たれる |
| PG-7-37 | 自動 | グループの詳細の「接続の申請」で 409 `REQUEST_NOT_PENDING`（デザインレビュー C1 指摘14・提案13。`connections.md` §6.2）: 賛成（または反対・取り消し）が 409 → 一覧を取り直し、その申請が一覧から消えたら、見出しの直後に「この申請はすでに終わっています…」（UI 仕様の文）が出てフォーカスがそこへ移る。その文は `role="status"` の中に入らない。消えた項目は足し戻さない。消えずに残った時は、応答の message がその申請の項目に残り、フォーカスは押したボタンに残る |
| PG-7-38 | 自動 | 置き方の関数（PG-6-24 の続き。`graph-style.md` §10.6.1 の合格の条件 (5)）: デモの後の形（山田 太郎 中心。「防災テックの会」degree 2・「まちの実証実験ラボ」degree 1、佐藤 花子の多さ +1、接続のピアを目標に入れる。§10.6.1 の入力 2）を決まった入力に足す → キャンバス 375×373・390×388・320×318 で、どのグループも段B1。§9.2 の段の数の期待値は `docs/sprints/reports/sprint-3-C1-layout-check.md` §4.2 の「案1 の詳しい結果」に読み替える（下の読み替えの表） |

### T3-2 小さな直し（作った直後の Tab・コードレビューの提案）
| ID | 種別 | 前提 → 操作 → 期待結果 |
|---|---|---|
| T3-2-01 | 自動 | 作成の画面で 201 → 誘える人の一覧（`GET /peers`）の応答を遅らせたまま Tab を押す → 一覧の読み込み中も絞り込みの入力欄（`#invite-filter`）があり、フォーカスが文書の先頭（`body`）に抜けず、作ったグループの詳細の中（絞り込みの入力欄。`peer-group.md` §7）に進む。読み込み中に入れた文字は、一覧が届いた後の絞り込みに効く（Sprint 2 C3 動作確認の軽微1） |
| T3-2-02 | 手動 | コードレビュー C2・C3 の提案（バックログの技術タスク候補）が片付いている: `usePaneView` の戻り値の読み方が `pane.` にそろい MainScreen 冒頭の説明が合っている、`created-check.test.ts` の読み先が `./created-check` で `form.ts` のテストのためだけの書き出しが無い、`EMPTY_DRAFT` が書き出されていない、`failedElsewhereMessage` の名前が中身に合っている、テストの補助の名前の重複（`createGroup`・`seedLikeNetwork`）が無い。`git grep` で確かめ、確かめた名前と結果を開発の報告に書く |

### T3-3 開発の画面の中継で api が無い時にすぐ失敗にする
| ID | 種別 | 前提 → 操作 → 期待結果 |
|---|---|---|
| T3-3-01 | 自動 | `src` の下に出した名前解決の関数（Sprint 2 の `lookupWithoutThreadPool`）の単体テスト（名前解決を差し替える）: 名前が見つからない（`ENOTFOUND`）→ 従来の名前解決に回さずすぐ失敗を返す。見つかる → その結果を返す。一時的な失敗（`EAI_AGAIN` など）の扱いは開発の報告に書いた決めごとどおり |
| T3-3-02 | 手動 | 起動済み → `docker compose stop api` → 画面で図を取り直す → 開発者ツールで `/api/v1/` の要求が中継の 502 で終わるまでが1秒以内（Sprint 2 では約8秒）。画面は「APIに接続できません」を出す。`docker compose start api` で元に戻る |

### UR3-1 図で注目している点のつながりの線がひと目で分かる（ユーザー要望 2026-10-28）
- デザインは `graph-style.md` §11・`graph.md` §8.6。「注目の点」= 何も選んでいない時は図の中心、図にいるピアかピアグループを選んだ時はその点。「注目の線」= 注目の点に着くすべての線（つながり・所属・接続）、「控えめの線」= それ以外の線
| ID | 種別 | 前提 → 操作 → 期待結果 |
|---|---|---|
| UR3-1-20 | 自動 | 純関数 `focusTarget`: 選んでいない → 中心の id。選んだ点が図にいる → その id。選んだ点が図にいない → 中心の id。図が無い（中心が null）→ null |
| UR3-1-21 | 自動 | 描画なしの Cytoscape.js（`applyFocus`）: ピアどうしのつながり・所属・ピアとグループの接続・グループどうしの接続を含む要素で、ピアを注目にする → そのピアに着く線がすべて `is-focus-edge` を持ち、ほかの線がすべて `is-dim-edge` を持つ（両方を持つ線は無い）。点（ノード）はどちらも持たない。グループを注目にする → そのグループのメンバーへの所属の線と接続の線が `is-focus-edge`。注目を替える → 前の印は残らない。注目が null → どの線もどちらも持たない。要素の data は変わらない（S1-2-21・PG-6-20 のまま） |
| UR3-1-22 | 自動 | スタイルを作る関数の出力: `edge.is-focus-edge` の `line-color` が `GRAPH_TOKENS.colorGraphHighlight`、`width` がもとの太さ（`data('width')`）＋`highlightExtra`、`z-index` が 15。`edge.is-focus-edge.is-pulse` の `width` がもとの太さ＋`highlightPulse`。`edge.is-dim-edge` の `line-color` が `colorGraphDim`。この3つの規則は `line-style` を持たず、所属の線は注目でも控えめでも `dashed`、つながり・接続の線は `solid` のまま。もとの規則（`edge`・所属・接続）の色は Sprint 1・2・PG-7-34 のまま。動きを減らす設定（`reducedMotion` true）では `transition-duration` が 0 |
| UR3-1-23 | 自動 | 動き（偽の時計。`startFocusPulse`）: 動きを減らさない時、注目が変わってから 0.75秒で注目の線に `is-pulse` が付き、1.5秒で外れ、これを3回くり返し、4.5秒の後はどれだけ進めても付かない。止める関数を呼ぶとすぐ外れ、その後は付かない。途中で注目が変わると前の動きは止まり、新しい注目の線で始め直す。動きを減らす設定（`matchMedia('(prefers-reduced-motion: reduce)')` が一致・`matchMedia` が無い）では一度も付かない。図の部品を外すと動きが止まる。同じ注目の点のまま図を静かに取り直しても（承認の後など）`is-pulse` は付かない（新しい線にも `is-focus-edge` は付く）。エラー・読み込み中の後に同じ点に戻った時は「変わった」とみなして始める（デザインレビュー C1 指摘6。`graph-style.md` §11.3） |
| UR3-1-24 | 自動 | 画面: 図が成功して何も選んでいない時、中心に着く線が注目で、選択中の行に「濃い線は、あなたのつながりです」（中心が自分以外なら「濃い線は、（中心の名前）さんのつながりです」）。図の人を選ぶ → 注目がその人に替わり、行に「（名前）さんを選んでいます。濃い線がそのつながりです」。グループを選ぶ → 「ピアグループ「（名前）」を選んでいます。接続 N。濃い線がそのつながりです」（N は `groups[].degree`。0 も出す。デザインレビュー C1 の置き場所の確かめ。`graph.md` §8.6）。図にいない人・グループを選んだ時は今の文だけ（注目の説明を足さない）。続けて図か一覧で中心の人（自分）を選ぶ → 注目が中心の線に戻り（何も選んでいない時と同じ線が `is-focus-edge`）、行に「あなた（（自分の名前））を選んでいます。濃い線がそのつながりです」。「中心が自分以外で選んでいない」時の文は今の画面では届かないので、`focusHint` の純関数で確かめる（`graph.md` §8.6。テスト設計レビュー C1 要修正6: 選びを外す操作は足さない）。読み込み中・エラーの時は説明の文が無い。静かな取り直しの間は、前に出ていた説明の文が替わらない。注目が替わっても図は作り直さない（network を呼ばない） |
| UR3-1-25 | 自動 | トークンの照合（T1-5-01 の続き）: `GRAPH_TOKENS` の注目の線の6つ（`colorGraphHighlight`・`colorGraphDim`・`highlightExtra`・`highlightPulse`・`highlightPulseMs`・`highlightPulseCount`）と四角の大きさの3つ（`groupMin`・`groupMax`・`groupDegreeCap`）と接続の線の色（`colorGroupConnection`）が tokens.css と一致する。`highlightPulseCount × highlightPulseMs` が 5000 未満（5秒より前に止まる。WCAG 2.2.2）。`colorGraphHighlight` と `colorGraphDim` の白に対するコントラストがどちらも 3:1 以上 |
| UR3-1-26 | 自動 | 成立のお知らせの「見る」と脈打ち（偽の時計。ユーザー決定 2026-10-28・2026-10-29。`graph-style.md` §11.3。S3-2-24 の続き）: 動きを減らさない設定で、(1) 注目が中心の時に別のピアの成立のお知らせの「見る」を押す → 取り直しの応答を返すまで、どれだけ時間を進めても `is-pulse` が付かない（`is-focus-edge` は今の図で選んだ点に付く）。応答を返す → 新しい図の注目の線（新しくできた自分との線を含む）に 0.75秒で `is-pulse` が付き、3回で止まる。(2) 押す前から同じ点を選んでいて、応答でその点に着く線が増えた（新しくできた自分との線がある）時 → 応答の後に `is-pulse` が付き、3回で止まる（ユーザー決定 2026-10-29）。(3) 押す前から同じ点を選んでいて、応答でその点に着く線の id の組が変わらない時（似ている度だけ変わった時を含む）・減っただけの時 → 付かない。(4) (2) の成功の後にもう一度同じ「見る」を押す → 応答の後も付かない。応答の前にもう一度押す → 最初の応答は使われず、最後の応答の後に1回だけ（3回の脈打ちが1組）付く。(5) 取り直しが失敗した時は付かない。(6) 応答の前に**図で**別の点を押して選ぶ → その時にふつうに脈打ち始め、取り直しの応答の後には（線が増えていても）始め直さない。一覧で選んだ時も同じ。(7) 応答の前に中心を変える → 取り直しの応答は捨てられ、中心の切り替えの規則で脈打つ。(8) 承認の後の取り直し（「見る」以外）で、同じ注目のまま線が増えた時は付かない。(9) 動きを減らす設定では、(1)(2) でも一度も付かない |
| UR3-1-30 | 手動 | 起動済み・シード済み・`山田 太郎` でログイン → PC 1280×800 とスマホ 390×844（画素比 1 と 2）で (1) 最初の表示で自分に着く線が濃く太く、3回脈打って止まる (2) `佐藤 花子`・「防災テックの会」を選ぶと注目がその線に替わり、ほかの線が薄い灰になる（薄い線も見える）。続けて自分を図か一覧で選ぶと、自分の線に戻る（もう一度3回脈打つ） (3) 「動きを減らす」設定（OS の設定か、ブラウザの開発者ツールの再現）で脈打たず、濃さと太さで分かる (4) PC 1024×768 と 1280×800 で、図にいる・いない人とグループ（長い名前を含む。お知らせの「詳細を見る」から図にいない人・グループを選ぶ）を選んでも選択中の行は1行のままで、入り切らない時は終わりが「…」で切れ、図が作り直されない（拡大・位置が戻らない）（デザインレビュー C1 指摘5）。写しと短い録画を `docs/sprints/img/` に残す |

### Sprint 0〜2 の受入条件の読み替え
Sprint 0〜2 の受入条件の自動テストは引き続きすべて成功する（劣化させない）。次の読み替えだけをしてよい（読み替えたテストの一覧はテスト設計の報告に書く）。
| 受入条件 | 読み替え | 理由 |
|---|---|---|
| S1-3-01・PG-1-01 ほか、`GET /peers/{id}` の項目をちょうどで比べるもの | 9項目 → 10項目（`groups`）。`relationToMe` が4項目（`pendingRequest`。G で申請の無い組は null）。G の A→D・X→A の pending がある組（A から D・X を見る、D・X から A を見る）は `pendingRequest` が null でなくなる | FB2-5・S3-1 |
| S1-2-01・PG-1-02 ほか、network の最上位をちょうどで比べるもの | 6項目 → 8項目（`groupConnections`・`groupGroupConnections`。G・G+ では空配列） | PG-7 |
| PG-6-01 ほか、`groups` の要素をちょうどで比べるもの | 4項目 → 5項目（`degree`。G+ では 0） | PG-7 |
| PG-6-04（`groups` の各要素は `memberships` に線を持つ） | 「`memberships` か `groupConnections` に線を持つ」（G+ では同じ結果） | network.md §11.2 |
| S1 の degree の値（S1-2-01・S1-3-01 ほか） | 値は変わらない（G・G+ に接続が無い）。定義の文だけ「つながり + ピアとピアグループの接続」 | ADR 0010 |
| PG-2-01・PG-5-01（グループの詳細の9項目） | 11項目（`pendingInvitations`・`connectionRequests`）、`relationToMe` が3項目（`connected`） | FB2-2・PG-7 |
| PG-6-04 のうち「同じ name の2グループを DB に直接入れ、id の文字列順に並ぶ」 | **置き換え**: 同じ name は名前の一意のインデックス（FB2-1-05）で入れられないので、この確かめは「name が違う2グループは name の順」に置き換える（並びの第2キー id は残す。同じ名前は 23505 になることは FB2-1-05 で確かめる）。C1 開発で発覚、オーケストレーターが追記 | FB2-1 |
| T1-5-04 (5)（どの失敗の後も60秒進めて要求の回数が増えない） | ログイン中の `GET /me` の30秒ごとの取り直し（FB2-4-20）を除いて数える（失敗した API を自動で呼び直さないことは変えない）。C1 開発で発覚、オーケストレーターが追記 | FB2-4 |
| PG-2-09（同じ名前で2回作るとどちらも 201） | **置き換え**: 2回目は 409 `PEER_GROUP_NAME_TAKEN`（FB2-1-01） | FB2-1 |
| PG-3-01（お知らせの7項目と `invitation: null`） | `group_created` はちょうど7項目で `actionRequired` があり `invitation` が無い（T3-1-01） | T3-1 |
| PG-4-01・PG-4-02（誘いのお知らせの項目・件数） | 8項目（`actionRequired`）。承認・辞退の後、誘った A の一覧に結果のお知らせが1件増える（`unreadCount` を A で数えるテストは +1） | T3-1・FB2-3 |
| PG-3-08（同じ `invitation_id` の2行で違反） | 同じ `invitation_id`・同じ `kind` の2行で違反（種類が違えば並べられる） | data-model §2.11 |
| PG-3-22（一覧を出した時にまとめて既読） | **置き換え**: 一覧を出しても既読にしない。開いた1件だけ（FB2-6-20） | FB2-6 |
| PG-3-24（知らない種類のお知らせで壊れない） | 知らない種類の例を、Sprint 3 の11種以外の値（例 `group_left` のような定義の無い値）に変える。今の例の `connection_request` は Sprint 3 で知っている種類になり、`request` を持たない Sprint 2 の形で差し替えると読めないため。`view.test.ts` の `idsToMarkRead`（まとめて既読の対象を選ぶ）のテストは PG-3-22 の置き換えで消える見込み（消すかはテスト設計で決める） | T3-1（設計レビュー C1 指摘2） |
| T2-1-02（シードのお知らせ 198件） | 202件 | data-model §4.2 |
| T2-1-04 (1)（`山田 太郎` の未読はちょうど1件） | 4件（返事待ちの誘い1件・返事待ちの申請3件） | data-model §4.3 |
| T2-1-03（10テーブルの行数） | 14テーブル（新しい4テーブルは0行） | data-model §0 |
| S1-1-02・S1-1-03・S1-1-17（`Me`） | 変わらない（項目も値も同じ。G には申請のお知らせが無いので `unreadNotificationCount` は 0 のまま） | — |
| S1-3-20（詳細の多さ「直接 ◯人」。画面のテストの期待の文言） | dt「つながりの多さ」と dd の数（例「6」。0 なら「0」）＋補足「人とのつながりと、ピアグループとの接続を合わせた数です」（`detail-pane.md` §9.4） | ユーザー決定 2026-10-28（多さの書き方）・ADR 0010 末尾 |
| S1-3-25・PG-6-22 ほか、図の一覧の行の文字を見る画面のテスト | 人の行「つながり ◯人」→「つながり ◯」。グループの行「ピアグループ・メンバー ◯人」→「ピアグループ・メンバー ◯人・接続 ◯」（いつも。0 も出す。完全一致で見ているものだけ読み替え、含むで見ているものはそのまま）。グループの段の補足に「四角の大きさは接続の数です。」が入る（`graph.md` §8.2） | 同上・四角の大きさのユーザー決定 |
| 凡例の文言を見る画面のテスト（PG-6-22 と、Sprint 1 の凡例の画面のテスト） | 「円の大きさ: 直接のつながりの多さ」→「円・四角の大きさ: つながりの多さ」（`graph.md` §8.1） | 同上 |
| PG-6-20・PG-6-24 のテストのうち、グループの四角の大きさ・一辺を `nodeSize(memberCount, …)` で比べるもの、置き方の入力の `memberCount` | `groupSize(degree, …)`、入力は `degree`（PG-7-34）。置き方の期待値（段の数など。`graph-style.md` §9.2）は `docs/sprints/reports/sprint-3-C1-layout-check.md` §4.2 の「案1 の詳しい結果」に読み替える（例: 合成6 の 375×373・320×318 は「段B1 5・段B2 1」から「段B1 6」。`graph-style.md` §10.6.1）。シードの直後はどの四角も同じ大きさ（縮尺 0.5 で 15）。デモの後の形の入力は PG-7-38 | 四角の大きさのユーザー決定 |
| 選択中の行で「選んでいない時は空」を見ている Sprint 1・2 の画面のテスト | 図が成功した時は「濃い線は、あなたのつながりです」（UR3-1-24）。読み込み中・エラーの時は空のまま。`selectionLine` の純関数のテストはそのまま | UR3-1 |
| PG-4-21（誘った後の行が「誘いました」を含む。画面のテスト） | 誘った後の行は「返事待ち」（FB2-2-20） | FB2-2 |
| S1-2-23・PG-6-21 のスタイルのテスト（線の色を `--color-edge` などで見るもの） | 変わらない（もとの規則の色を見ている。画面では UR3-1 の注目・控えめの規則が上に重なるが、もとの規則は残す） | UR3-1 |
| PG-2-10（定義していないメソッドの 404） | 変わらない。新しいパスでも `GET /api/v1/connection-requests`・`GET /api/v1/group-connection-requests/<id>`・`GET /api/v1/connection-requests/<id>/accept` → 404 `NOT_FOUND` を同じテストに足してよい（足すかはテスト設計で決める） | — |

### 機能レビュー会のデモ項目と受入条件の対応
| # | 見せること | 受入条件 |
|---|---|---|
| D-1 | 山田 太郎が佐藤 花子へメッセージ付きで申請 → 佐藤 花子のお知らせに届く → 承認 → 双方の図で1次につながる | S3-1-01, S3-1-20, S3-1-30, S3-2-01, S3-2-20, S3-2-22, S3-2-24, S3-2-30, S3-2-31 |
| D-2 | 送った申請を取り消す → 申請し直せる | S3-3-01, S3-3-20, S3-3-30, S3-1-08 |
| D-3 | ピア → グループへ申請 → メンバーが1人ずつ賛成 → 過半数で成立（ちょうど半数では成立しない） | PG-7-01, PG-7-02, PG-7-30, PG-7-32, PG-7-40, PG-7-42 |
| D-4 | グループ → グループへ申請（申請する側の過半数 → 相手の過半数）→ 図にグループどうしの線。成立の後に「防災テックの会」を選び、グループどうしの線が濃く太くなるのを見せる | PG-7-05, PG-7-07, PG-7-18, PG-7-31, PG-7-34, PG-7-38, PG-7-41 |
| D-5 | お知らせを1件ずつ既読にする、誘いの承認・辞退が誘った本人に届く、未読件数が操作しなくても増える | FB2-6-01, FB2-6-20, FB2-6-30, FB2-3-01, FB2-3-30, FB2-4-20, FB2-4-30 |
| D-6 | 同じ名前のグループは作れない、誘い済みの人が「返事待ち」と分かる、ピアの詳細に入っているグループ | FB2-1-01, FB2-1-30, FB2-2-01, FB2-2-30, FB2-5-01, FB2-5-30 |

- デモの補足: シードの直後、山田 太郎の未読は4件（誘い1件・申請3件。どれも返事が要るので開いても減らない）。D-1 の前に佐藤 花子へのどちら向きの申請も無い（data-model §4.3）。D-3 は「防災テックの会」（4人）、D-4 は「防災テックの会」→「まちの実証実験ラボ」で行う。D-4 の前に山田 太郎が「まちの実証実験ラボ」の誘いを承認していると、山田 太郎は両方のメンバーになる（申請はできる。相手側でも賛否が要る。ラボが4人になるので、PG-7-41 の2人の賛成では成立しない）。D-3 の申請が返事待ちの間は、佐藤 花子を「防災テックの会」に誘えない（409 `PENDING_REQUEST_WITH_GROUP`。FB2-3-30 の誘いは D-3 の前か、成立の後に行う）
- 台本の注意（C3 の通しより。`reports/sprint-3-C3-check.md` §6・C3 総合レビュー §5）: 会の直前に `db:seed` を1回。D-2 の相手は D-1 の相手と別の人（例 中川 剛）。D-4 の前に山田 太郎でラボの誘いに「参加する」を押さない。「見る」は相手を選んだまま押してよい（新しい線を含めて3回脈打つ）。スマホでは押してすぐ図へ戻る（確実に見せるなら PC）。相手の操作の後、件数が増えるまで5〜18秒（30秒ごとの取り直し）。D-3・D-4 の後に相手側のお知らせを開くと、見出し「「…」のメンバーの賛否」だけが残る（Sprint 4 で直す）。縛りをわざと見せるとコンソールに 409 が1行出る

### 件数の内訳
| ストーリー | 件数 | 自動 | 手動 |
|---|---|---|---|
| T3-1 | 6 | 5 | 1 |
| FB2-6 | 5 | 4 | 1 |
| FB2-3 | 6 | 5 | 1 |
| FB2-4 | 3 | 2 | 1 |
| FB2-1 | 8 | 7 | 1 |
| FB2-2 | 4 | 3 | 1 |
| FB2-5 | 3 | 2 | 1 |
| S3-1 | 16 | 15 | 1 |
| S3-2 | 14 | 12 | 2 |
| S3-3 | 4 | 3 | 1 |
| PG-7 | 36 | 33 | 3 |
| T3-2 | 2 | 1 | 1 |
| T3-3 | 2 | 1 | 1 |
| UR3-1 | 8 | 7 | 1 |
| 計 | 117 | 100 | 17 |

## サイクルログ
| 工程 | サイクル | 指摘数（重大/要修正/提案） | 主な変更 |
|---|---|---|---|
| 設計 | C1 | — | openapi 0.4.0（申請・グループの接続の申請と賛否・取り消し、お知らせを種類ごとの形・1件ずつ既読、名前の重複 409、ピアの所属グループ、返事待ちの誘い）、data-model・network 更新、ADR 0010 新規・ADR 0009 追記。人の確認5点（ユーザー決定 2026-10-28: 取り消しは申請した人だけ、後から加わった人にもお知らせ、ほか3点は推奨どおり）を反映。受入条件98件（自動84・手動14）。CLAUDE.md のドメインルールはオーケストレーターが更新 |
| 設計レビュー | C1 | 0/5/8 | 返事待ちの申請の端のピアがグループに加わる組み合わせ（ユーザー決定 2026-10-28: 誘う時・承認する時に 409 `PENDING_REQUEST_WITH_GROUP`）、受入条件の読み替え・追記4件 → 全件反映。提案5件反映、3件は改善候補（UI へ）。受入条件100件（自動86・手動14）。CLAUDE.md はオーケストレーターが更新 |
| デザイン | C1 | — | 新規 connections.md、既存6本とトークン。人の確認5点（ユーザー決定 2026-10-28: 四角の大きさは多さで描く。ほか4点は推奨どおり）。ユーザー要望「線が見づらい」で注目の線（図の中心か選んだ点の線を濃く太く、3回脈打って止まる。L1〜L3 は推奨どおり）。受入条件の文案を architect が反映し108件（自動93・手動15）。置き場所の計算のやり直しは developer へ |
| デザインレビュー | C1 | 0/6/8 | 決まらないまま止まる賛否の表示、お知らせの新着案内、送信中の文字のコントラスト、承認直後の結果の文、PC の選択中の行の折り返し、脈打つきっかけ → 反映13・反映しない1（提案12 は C2 で判断）。developer の置き場所の確かめ（sprint-3-C1-layout-check.md）で四角の大きさを最小30・最大48・上限4 に（ユーザー決定 2026-10-28）、選択中の行に「接続 N」。受入条件113件（自動98・手動15） |
| デザインの受入条件（architect） | C1 | — | デザインの文案（12件＋修正の新規7件・変更6件）とユーザー決定（折りたたみ・四角＝多さ・実線濃い灰・入口は相手の詳細・「つながりの多さ 6」・注目の線 L1〜L3）を反映。新規 FB2-4-21・UR3-1（7件）、既存12件の書き直し、読み替え7行。ADR 0010 末尾にユーザー決定を追記、network.md §3・openapi の `NetworkGroup.degree` の説明を更新（形は変えない）。受入条件108件（自動93・手動15） |
| デザインレビューの受入条件（architect） | C1 | — | デザインレビューの修正の文案12件を全件反映（既存10件の書き直し・新規5件: S3-1-23・S3-2-23・PG-7-36・PG-7-37・PG-7-38）、読み替え1行、デモ D-4 に1文。四角の大きさの値はユーザー決定 2026-10-28（30・48・4）。API・データモデルは変えない（ADR 0010 末尾に値の決定を1行追記）。受入条件113件（自動98・手動15） |
| テスト設計 | C1 | — | api・shared（新規10ファイル。api 630件中 失敗154、shared 8件中 失敗3）と web（1028件中 失敗321＋読み込めない3ファイル）を2人で並行。手動の手順書 sprint-3-checklist.md。読み替えた既存テスト以外の Sprint 0〜2 は成功のまま |
| テスト設計レビュー | C1 | 0/7/9 | ロックの中で確かめることの決まった結果のテスト、注目の線の「途中で」と matchMedia 無し、30秒の取り直しの偽の時計、手順書の確認用スクリプトの使い回し（テスト側5件）、選びを外す操作の前提・名前の改行（仕様側2件） → 全件反映（提案14・15 は C2 へ）。api 638（失敗162）・web 1034（失敗327）、成功の数は減らず |
| テスト設計レビューの受入条件（architect） | C1 | — | 仕様の側の要修正2件を反映: 要修正6（選びを外す操作は足さず、自分を選び直して中心の線に戻る形に。UR3-1-24・UR3-1-30 (2)）、要修正7（FB2-1-03 (3) を「名前の中ほどに改行 → 400」に。openapi と合わせる）。件数は変わらず113件（自動98・手動15） |
| 開発 | C1 | — | api・shared（申請・グループの接続の賛否・お知らせの種類ごとの形・名前の一意、マイグレーション 0002）と web（申請・賛否・お知らせの折りたたみ・接続の線・注目の線・四角の大きさ）。テスト側の食い違い（PG-6-04、web 4件）は tester が直し読み替えに追記。PG-7-33 の揺れは実装側（フォーカスを useLayoutEffect へ）、結果の文の印を読み上げから外す。T3-3 は 502 まで 0.72秒。api 638・web 1089 すべて成功。マイグレーションのコミット漏れは bc93fce で追加 |
| コードレビュー | C1 | 0/0/2＋提案3 | 可（sprint-3-C1-code-review.md）。低2件（グループとして申請した結果の文で相手側の行が抜ける、承認の後の取り直しの失敗でボタンが残る）は C2 で直す。提案3件（名前の直しで別名とぶつかった時の手順、ENOTFOUND と localhost、judge の分け方）は C2 で判断 |
| 動作確認 | C1 | 0/2/3 | D-1〜D-4 は PC・スマホで通る（sprint-3-C1-check.md）。要修正: 最初の表示で注目の線が脈打たない（UR3-1-30 (1) 不合格）、太さの移り変わりが 0.75ms。軽微: お知らせで「あなたは賛成しました。」が2回、コードレビューの低2件の再現。手動15件は合格12・不合格1・一部未達1（T3-2-02）・未実施1（T3-1-05） |
| 総合レビュー | C1 | 0/6/6 | 要修正（C2 へ進めてよい。sprint-3-C1-overall-review.md）。承認・自動成立の後の取り直しの失敗を要修正に上げる、T3-3-01 の決めごとのテスト不足、T3-1-05 未実施、T3-2-02 一部未達。C2 で直すものは同報告 §4 の13行。judge の書き方と dev-web §6 は Sprint 4 のバックログへ |
| 開発 | C2 | — | 総合レビュー C1 §4 の #1〜#11: 最初の表示の脈打ち（大きさの変わらない通知で作り直さない）、太さの移り変わり 750ms、承認・自動成立の後の状態、1人のグループの結果の文、お知らせの中の賛否の行、成立のお知らせの「見る」で図を取り直す（ユーザー決定 10-28）、テスト補助の名前の重複・T3-3-01 の決めごとのテスト、data-model §3.3 の止まった時の直し方。web 1146・api 638・shared 8 |
| レビュー | C2 | 0/0/4 | 可（sprint-3-C2-review.md） |
| 動作確認 | C2 | 0/1/0 | 実装の不具合0。「見る」で相手を選んだままだと脈打たない（受入条件側の食い違い）→ ユーザー決定 2026-10-29「線が増えたら同じ点でも脈打つ」で仕様・受入条件・テスト・実装を直した（9771404・3f0705f、web 1164）。録画 sprint-3-C2-UR1-pulse-*.webm |
| T3-1-05 | C2 | 0/1/2 | 合格（sprint-3-C2-migration-check.md）。止まると 0002 はまるごと取り消される。手順書のログの場所を直した（96c3d8d） |
| 総合レビュー | C2 | 0/0/6 | 可（sprint-3-C2-overall-review.md）。C3 で S3-2-31・PG-7-42 の新しい文での実機の確かめ、ゼロからの再現、D-1〜D-4 の通し |
| 動作確認 | C3 | 0/0/2 | コードの変更なし。ゼロからの再現（ユーザー許可 2026-10-29 で down -v）、自動の全件（api 638・web 1164・shared 8）、S3-2-31・PG-7-42 の新しい文、D-1〜D-4 の通し（PC・スマホ D-1・D-3）すべて合格（sprint-3-C3-check.md）。軽微: 決まった後のグループの申請のお知らせに見出しだけ残る、Vite の警告 → Sprint 4 |
| 総合レビュー | C3 | 0/0/4 | 可。受入条件117件すべて満たし確かめた。機能レビュー会へ進めてよい（sprint-3-C3-overall-review.md）。Sprint 4 へ17件（B1〜B17） |

## 進捗ログ
| 日時 | サイクル | 工程 | 結果 |
|---|---|---|---|
| 2026-10-27 | — | 計画 | 計画を作成。承認待ち |
| 2026-10-28 | — | 計画 | 承認。範囲は全部入れる、線引き1・3は推奨どおり、2は反対も作る、4は多さに数える |
| 2026-10-28 | C1 | 設計 | 完了（sprint-3-C1-design.md・-fix.md）。人の確認5点を反映。受入条件98件 |
| 2026-10-28 | C1 | 設計レビュー | 完了（0/5/8）。要修正5件反映（sprint-3-C1-design-review-fix.md）。受入条件100件 |
| 2026-10-28 | C1 | デザイン | 完了（sprint-3-C1-ui.md・-ui-fix.md・-ui-ac.md）。人の確認8点を反映。受入条件108件 |
| 2026-10-28 | C1 | デザインレビュー | 完了（0/6/8）。置き場所の確かめ・反映（-ui-review-fix.md・-ui-review-ac.md）。受入条件113件 |
| 2026-10-28 | C1 | テスト設計 | 完了（sprint-3-C1-test-api.md・-test-web.md） |
| 2026-10-28 | C1 | テスト設計レビュー | 完了（0/7/9）。全件反映（-test-review-*.md） |
| 2026-10-28 | C1 | 開発 | 完了（sprint-3-C1-dev-*.md）。api 638・web 1089 すべて成功 |
| 2026-10-28 | C1 | コードレビュー | 完了（高0・中0・低2・提案3）。低2件は C2 で直す |
| 2026-10-28 | C1 | 動作確認 | 完了（重大0・要修正2・軽微3）。手動 合格12・不合格1・一部未達1・未実施1 |
| 2026-10-28 | C1 | 総合レビュー | 完了（0/6/6）。C2 へ |
| 2026-10-28 | C2 | 開発 | 開始（総合レビュー §4 の #1〜#9・#10・#11） |
| 2026-10-29 | C2 | 開発・レビュー・動作確認 | 完了。ユーザー決定（新しい線の脈打ち）を反映 |
| 2026-10-29 | C2 | T3-1-05 | 合格 |
| 2026-10-29 | C2 | 総合レビュー | 完了（0/0/6）。C3 へ |
| 2026-10-29 | C3 | 動作確認 | 完了（0/0/2）。ゼロからの再現・D-1〜D-4 の通し合格 |
| 2026-10-29 | C3 | 総合レビュー | 完了（0/0/4）。機能レビュー会へ |

## レビュー記録
| サイクル | 工程 | 結果 | 報告 |
|---|---|---|---|
| C1 | 設計・デザイン・テスト設計・コード・総合 | 0/5/8・0/6/8・0/7/9・高0中0低2・0/6/6 | `reports/sprint-3-C1-*-review*.md`・`-code-review.md`・`-overall-review.md` |
| C2 | レビュー・総合 | 0/0/4・0/0/6 | `reports/sprint-3-C2-review.md`・`-overall-review.md` |
| C3 | 総合 | 0/0/4（可） | `reports/sprint-3-C3-overall-review.md` |

## 動作確認記録
手動の受入条件17件（すべて合格。C3 総合レビュー §2）
| 受入条件 | 合格したサイクル | 記録 |
|---|---|---|
| FB2-6-30・FB2-3-30・FB2-4-30・FB2-1-30・FB2-2-30・FB2-5-30 | C1 | `reports/sprint-3-C1-check.md` |
| S3-1-30・S3-2-30・S3-3-30 | C1（C3 の通しでも合格） | C1 check、C3 check §5.1 |
| PG-7-40・PG-7-41 | C1（C3 の通しでも合格） | C1 check、C3 check §5.1 |
| T3-3-02 | C1 | C1 check |
| UR3-1-30 | C2（C1 は不合格 → 直した） | `reports/sprint-3-C2-check.md` §4、録画 `img/sprint-3-C2-UR1-pulse-*.webm` |
| T3-1-05 | C2 | `reports/sprint-3-C2-migration-check.md` |
| T3-2-02 | C3 | `reports/sprint-3-C3-check.md` §9 |
| S3-2-31・PG-7-42 | C3（2026-10-29 の新しい文） | C3 check §4.1・§4.2 |

- ゼロからの再現（`down -v`。ユーザー許可 2026-10-29）・D-1〜D-4 の通し: C3 で合格（`reports/sprint-3-C3-check.md`）

## 人が行う確認（機能レビュー会で実施）
- デモ D-1〜D-6 と、会で聞くこと（`docs/reviews/sprint-3.md`）

## 改善候補
| # | 内容 | 出どころ | 送り先 | 状態 |
|---|---|---|---|---|
| 1 | グループの詳細で、段階 `from`（相手にまだ届いていない）の申請を相手が見た時に「まだ届いていない」と分かる見せ方を決める（API は今のまま公開。理由は ADR 0010 の 2） | 設計レビュー C1 提案9 | ui-designer（C1 デザイン） | 済（C1 総合レビュー提案3: 仕様・CLAUDE.md に反映済み） |
| 2 | 自分のグループと相手（ピア・グループ）が既に接続・返事待ちの時、グループとして申請する操作（PG-7-31）を押した後の 409（`ALREADY_CONNECTED`・`REQUEST_ALREADY_PENDING`）で何を見せるかを決める。API に「自分のグループとの関係」は足さない（YAGNI。デモの規模では 409 の message で足りる） | 設計レビュー C1 提案10 | ui-designer（C1 デザイン） | 済（C1 総合レビュー提案3: 仕様・CLAUDE.md に反映済み） |
| 3 | 申請した本人に届く `group_request_received`（`actor` が自分。グループどうしで両方に入っている人。PG-7-07 の D）の文言を決める（例「あなたが申請した…に、W の一員として賛否してください」）。API は今のまま | 設計レビュー C1 提案12 | ui-designer（C1 デザイン） | 済（C1 総合レビュー提案3: 仕様・CLAUDE.md に反映済み） |
| 4 | 誘い・誘いの承認の 409 `PENDING_REQUEST_WITH_GROUP` の見せ方（誘う一覧で前もって選べなくするかは決めない。押した後の message。PG-7-35） | 設計レビュー C1 指摘1 の反映 | ui-designer（C1 デザイン） | 済（C1 総合レビュー提案3: 仕様・CLAUDE.md に反映済み） |
| 5 | CLAUDE.md のドメインルールの直し（過半数の「判定は賛成・反対が1人増えた時」、ピアグループの誘いの 409）。文案は `docs/sprints/reports/sprint-3-C1-design-review-fix.md` | 設計レビュー C1 提案7・指摘1 | オーケストレーター | 済（C1 総合レビュー提案3: 仕様・CLAUDE.md に反映済み） |
| 6 | Sprint 4 へ送る17件（B1〜B17: コードの作り8件、テスト3件、仕様・デザイン6件） | C3 総合レビュー §4 | バックログ（Sprint 4） | 済（backlog.md に追加） |

## 結果・ふりかえり
- 結果: ストーリー S3-1〜3・PG-7・FB2-1〜6・UR3-1・T3-1〜3 を完了。受入条件117件（自動100・手動17）すべて合格。自動テスト 1810件。機能レビュー会の声は改善3件（FB3-1〜3）・見送り1件（`docs/reviews/sprint-3.md`）
- よかったこと
  - 図の見せ方を、デザインの段階や動作確認の後に画面の写しで人に見せて決めた（線の濃さ・取り直し・新しい線の脈打ち）。会での手戻りが小さかった
  - テストを先に書き、直す前のコードの写しで失敗することを確かめる習慣が定着した。テストと仕様が食い違った時（取り直しで部品を作り直す前提）は、実装を変えずにテスト側を直せた
  - サイクル2・3を変更があった所だけにしたことで、確かめの範囲がはっきりした
- 直したいこと
  - api の実装のコミットにマイグレーション 0002 が入っていなかった（開発の報告の後、コミットの前に `git status` で生成物の抜けを確かめる）
  - 受入条件の文が仕様の細かい規則（同じ点では脈打たない）とデモの自然な順の両方を考えておらず、C2 の動作確認で初めて分かった。図の動きの受入条件は「デモの台本どおりの順」で書く
  - 起動中のサブエージェントが裏の作業を残したまま報告を返すことがあった。環境を止める確かめ（T3-1-05）は、全員が終わってから始める
