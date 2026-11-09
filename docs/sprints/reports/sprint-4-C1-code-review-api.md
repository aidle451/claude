# Sprint 4 サイクル1 コードレビュー（api・shared）

- 対象: `git diff eb063b4..HEAD -- packages/api packages/shared`（ブランチ sprint/4）
- 正本: `spec/openapi.yaml` 0.5.0 の `GET /search`、ADR 0011（決定1〜13・サイクル1 開発 追記）、`docs/design/network.md` §12、data-model §2.17、`docs/sprints/sprint-4.md` の受入条件 S2-1-01〜S2-1-19
- 結果: 重大 0／要修正 0／提案 5

## 実行して確かめたこと
- `docker compose exec -T api npm test`: 44 ファイル・687 件すべて成功（search.test.ts・search-seed.test.ts の 43 件を含む）
- `npm test -w @scb/shared`: 10 件成功
- api の typecheck・lint・format:check: すべて通る
- 生成型: コンテナの中で openapi-typescript を一時ファイルに出して `packages/shared/src/openapi.d.ts` と比べ、差は無かった（仕様と生成型がそろっている）
- 起動中の API に実際に要求を送った（シードの伊藤 蓮でログイン）
  - `q=%ZZ`・`page=%ZZ`・`q=%ED%A0%80`（対になっていないサロゲートを UTF-8 にしたもの）・`q=a&q=b` → どれも 400 `{ code: VALIDATION_ERROR, message }`
  - `subnet=%20IT` → 0件（前後の空白を除かない）、`subnet=IT` → 候補あり
  - `q=%27%22%3C`・`q=a%25` → 200 で 0 件（記号をそのままの文字として比べる。SQL に値を入れていない）
  - 参考: パーセントエンコードしない生の日本語を URL に入れると（`?q=防災`）、Node の HTTP の段階で本文なしの 400 になる。`/peers?x=防災` でも同じで、探す API の不具合ではない（ブラウザ・`URLSearchParams` はエンコードして送る）

## 指摘（重大度順）

### [提案] packages/api/src/services/search.ts:21 — `MAX_HOP` をほかのサービス（peer-detail）から読んでいる
- 失敗シナリオ: 今は動く。ただし services どうしが依存し、`peer-detail.ts` を直す人が「探すの候補のホップ数（2・3・null）と除外（0・1）」に影響することに気づきにくい。network.md §2 の「上限 3」はドメインの決まりで、詳細の都合ではない
- 修正の方向性: `MAX_HOP` を `domain/`（例: ホップ数の決まりの定数）へ移し、peer-detail と search の両方がそこから読む

### [提案] packages/api/src/routes/search.test.ts（S2-1-07・S2-1-12 の部分）— サブネットの「ちょうど同じ値」と 50 文字ちょうどの境界のテストが無い
- 失敗シナリオ: `domain/search-input.ts:105-115` の `parseSubnet` に誰かが `trim()` や NFKC を足しても（openapi は「正規化・前後の空白の除去はしない」）、今のテストはすべて通る。また `SEARCH_SUBNET_MAX` を 49 に間違えても、51文字の 400 しか見ていないので通る
- 修正の方向性: G4 で `subnet=%20s1`・`subnet=S1`・全角の `ｓ１` → peers・groups とも空、`subnet` がちょうど50文字 → 200 を足す（q の 50文字 → 200 と対にする）。受入条件にも足すかは tester と相談

### [提案] packages/api/src/domain/search-text.ts:24 — `compareCodePoints` の「UTF-16 の `<` と並びが違う」所を確かめるテストが無い
- 失敗シナリオ: name が「｡」（U+FF61）の人と「𠀋」（U+2000B）の人が同じ似ている度・同じホップ数の時、コードポイント順では ｡ → 𠀋、UTF-16 の `<` では 𠀋 → ｡ になる。実装はコードポイント順（DB の COLLATE "C" とそろう）で正しいが、これを確かめるテストが無いため、`<` に戻されても気づけない。テストの `cmpText`（search.test.ts:244）は `<` で比べているので、S2-1-09 の期待値の計算にサロゲートの名前が入ると、テストの方が仕様と食い違う
- 修正の方向性: `domain/search.ts`・`search-text.ts`・`search-input.ts` は network.md §12.5 で「テストしやすくするため」の純関数なので、DB を使わない単体テスト（同点の並び・サロゲートの名前・`searchWords` の区切り・`collect` の壊れた名前）を足す。`cmpText` もコードポイント順にそろえるか、ASCII 前提とコメントに書く

### [提案] packages/api/src/repo/search.ts:33-41 — ピアどうしの返事待ちの申請の列の組み立てが `repo/connection-requests.ts:44-56`（`pendingRequestToMe`）と重複している
- 失敗シナリオ: `PendingRequestToMe` に項目が増えた時、片方だけ直すと、詳細（`GET /peers/{id}` の relationToMe）と探すの `pendingRequest` の形がずれる。今は S2-1-01 の「relationToMe と同じ」テストで見つかるが、そのテストは条件なしで pending のある人に依存する
- 修正の方向性: `id・direction・message・createdAt` の列を作る SQL の部品を `sql-helpers.ts` の `peerSummaryJson` と同じ考え方で1つにし、両方から使う

### [提案] packages/api/src/services/search.ts:32-46 — 10 回の問い合わせを1つずつ順に待っている
- 失敗シナリオ: 結果は正しい（§12.5 の「定数回」「1つのトランザクションにしない」を満たす）。ただ DB との往復が 10 回直列になり、DB が別のホストにある時などに待ち時間が往復の回数ぶん増える
- 修正の方向性: (1) の存在確認の後の (2)〜(10) は互いに依存しないので `Promise.all` で並べてよい（プールを使うので並行に流せる）。503 の判定（`access.use()`）が先に1回走ることは変わらない。今の規模では急がない

## 前サイクルの指摘の反映確認
- サイクル1 のため対象なし

## 確認した観点
1. 正しさ・仕様との整合
   - 除外の規則: ピアは自分・hop 0・hop 1 を除き、グループとの関係は見ない（domain/search.ts:107）。グループは自分がメンバー・自分と接続のものを除く（:153）。済
   - 印: ピアの `pendingRequest`（向き）、グループの `pendingRequest`（向き・段階。`from_peer_id`/`to_peer_id` が自分のものだけで、グループどうしの申請は入らない。`requested_by` を見ていないので代表した申請が混ざらない）、`pendingInvitation`（自分あて・pending）。済
   - 並び順: ピアは似ている度 → ホップ数（null は最後）→ name（コードポイント順）→ id。グループは似ている度 → 全体の人数 → name → id。済
   - 最大 50 件と総数（切る前の数）。済
   - キーワード: 前後の空白を除いた後に NFKC → 小文字、半角空白の続きで区切り、語ごとに1項目の部分一致（項目をつながない）。インターフェースの名前は1件ずつの項目。グループはメンバー・作った人の名前を見ない。済
   - サブネット: ピアはちょうど同じ値。グループはメンバー（作った人を含む・誘い中は含まない）にそのサブネットの人がいるもの。SQL の段階で絞らないので自分の似ている度が崩れない。済
   - 400 の条件: 壊れたエンコーディングはどの名前・値でも 400、知らない名前は戻した後に無視、q・subnet の2回、q の長さと文字（trim 後）、interfaceId の形・個数・重複（大文字小文字）・存在、subnet の空・長さ・文字。判定の順は 401 → 400。済
2. 仕様整合: 応答の型は生成型（`SearchResult` など）を使い、生成型は仕様と一致。エラーは `{ code, message }`。済
3. セキュリティ: SQL はすべて drizzle の `sql` のパラメータ。キーワードは DB に渡さずアプリで `includes` するので LIKE のエスケープは不要。`uuidArray` は小文字の uuid だけを通す（入力は小文字にしてから渡す）。他人のデータを書き換える経路は無い（読むだけ）。秘密らしき値のハードコードなし
4. 性能: 問い合わせは定数回で N+1 なし。絞り込みは O(N×T×語の数) と O(K)。§12.5 の想定どおり。インデックスの追加なし（data-model §2.17 のとおり）
5. テスト: 受入条件 S2-1-01〜S2-1-19 に対応するテストがそろい、期待値はテストの中で独立に組み立てている（S2-1-09・S2-1-19）。抜けは上の提案2件
6. 保守性: 入力の検証（search-input）・比べ方（search-text）・計算（domain/search）・読み出し（repo/search）・組み立て（services/search）・経路（routes/search）に分かれていて読みやすい。日本語のコメントで仕様の節を示している
7. 範囲内のほかの差分: `group-request-votes-decided.test.ts`（FB3-3-01）は通ることだけ確かめた

## 総評
- 可（次へ進めてよい）。仕様との食い違い・不具合は見つからなかった。提案5件は、サイクル2 以降か後のスプリントで扱えばよい
