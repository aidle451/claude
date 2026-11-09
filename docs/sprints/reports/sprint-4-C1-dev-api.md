# Sprint 4 サイクル1 開発（api・shared）の報告

- 担当: developer（api・shared の分）。web は別の developer
- 仕様: `spec/openapi.yaml` 0.5.0 `GET /search`、ADR 0011、`docs/design/network.md` §12、data-model §2.17、CLAUDE.md「相手を探す」
- 表・マイグレーションは足していない。コミットはしていない。packages/web は触っていない（作業ツリーの web の変更は web の developer のもの）

## 0. web の developer へ: shared に足した型の別名
`packages/shared/src/index.ts` に次の4つ（`Schemas['…']` の別名。名前はスキーマと同じ）。`import type { … } from '@scb/shared'` で使える
- `SearchResult`（GET /search の応答）
- `SearchPeerCandidate`（ピアの候補）
- `SearchGroupCandidate`（ピアグループの候補）
- `PendingGroupRequestToMe`（グループの候補の `pendingRequest`）

## 1. 変更したファイル
| ファイル | 内容 |
|---|---|
| `packages/shared/src/index.ts` | 上の4つの別名 |
| `packages/api/src/domain/search-input.ts`（新規） | クエリの検証。生のクエリ文字列を自分で読む（`+` を空白に、`decodeURIComponent` が失敗したら 400）。`q`: 前後の空白を除いた後で 50 コードポイント以下・制御文字等なし・2回で 400。`interfaceId`: uuid の形・10個まで・小文字にそろえて重複なし。`subnet`: 1〜50 文字・制御文字等なし・2回で 400。知らない名前は無視 |
| `packages/api/src/domain/search-text.ts`（新規） | キーワードの比べ方（NFKC → 小文字、半角空白の続きで区切る、語ごとに1つの項目の部分一致）、コードポイント順の比べ |
| `packages/api/src/domain/search.ts`（新規） | 純関数 `searchCandidates(data, input)`。除く対象・条件の「かつ」・似ている度・並び・50件で切る・総数。ピアとグループで比べ方・重なり・Jaccard の関数を共有 |
| `packages/api/src/repo/search.ts`（新規） | 問い合わせ（§12.5 の (2)〜(10)。全ピア・全ピアのインターフェース・ホップ数・自分が端の申請・全グループ・全グループのインターフェース・全メンバーの組・自分と接続しているグループ・自分が端の接続の申請・自分あての誘い）。(6)(8)(11) は全メンバーの組の1回にまとめた（§12.5 で許されている形） |
| `packages/api/src/services/search.ts`（新規） | 存在しない `interfaceId` の 400（指定がある時だけ1回）→ 読み出し → 純関数 |
| `packages/api/src/routes/search.ts`（新規） | `GET /search`（ログインの確認 → 入力の検証） |
| `packages/api/src/app.ts` | ルートの登録 |
| `packages/api/src/services/peer-detail.ts` | ホップ数の上限 `MAX_HOP` を export して探すでも同じ値を使う（2か所で別に持たないため） |

### 実装の判断
- Hono の `c.req.queries` は壊れたパーセントエンコーディングを元の文字列のまま返すため、`%ZZ`・`%E3%81` を 400 にできない。要求の URL から `?` の後ろを取り出して自分で分けて戻す
- 名前（キー）の戻しに失敗したものは「知らない名前」として無視する（値の壊れは 400。仕様は値についてだけ書いている）
- `q` の制御文字の確かめは、ピアグループの名前と同じく前後の空白を除いた後の値で行う（前後のタブ・改行は除かれて 200 になる）。仕様の「含むと 400」が生の値か除いた後かは明記がないため、既存の書き方にそろえた。テストは中の改行・タブだけを見ている
- 並びの name の比べはコードポイント順（`<` は UTF-16 の単位で比べ、サロゲートを含む名前で DB の COLLATE "C" と順が食い違うため）
- 問い合わせは定数回（11回まで）で、1つのトランザクションにまとめない（§12.5 の一貫性）

## 2. 実行したテスト・Lint と結果（2026-11-02）
| コマンド | 結果 |
|---|---|
| `docker compose exec -T api npm test` | 44 ファイル・**684 件すべて成功**（実装前は 43 失敗） |
| `docker compose exec -T api npm test -w @scb/shared` | 3 ファイル・10 件すべて成功 |
| `docker compose exec -T api npm run typecheck`・`-w @scb/shared` | どちらも成功（shared の `search-types.test.ts` の型の誤りが消えた） |
| `docker compose exec -T api npm run lint`・`-w @scb/shared` | どちらも成功 |
| `docker compose exec -T api npm run format:check`・`-w @scb/shared` | どちらも成功 |

- S2-1-15 (4) の記録: `[S2-1-15] 鈴木 一郎は山田 太郎の1次: はい`

## 3. 実機での確かめ（`db:seed` で戻した後、山田 太郎でログイン。`down -v` はしていない）
| 要求 | 結果 |
|---|---|
| `GET /search`（条件なし） | 200。peerTotal 42（似ている度の高い順。先頭は高橋 涼 hop 2・0.67）、groups 3（子どもの居場所づくり・まちの実証実験ラボ（誘いあり）・試合の日をもっと楽しく。防災テックの会は無い） |
| `q=防災` | 200。peers 6人（2次・3次を含む）、groups 0 |
| `subnet=IT` | 200。peers 6人、groups は子どもの居場所づくりだけ |
| `subnet=日本の自治体` | 200。groups はまちの実証実験ラボだけ |
| `q=%ZZ`・`interfaceId=abc` | 400 `VALIDATION_ERROR` |
| Cookie なし | 401 |
| `POST /search` | 404 |

## 4. 仕様・テストへの疑義、残課題
- 仕様の `q` の「制御文字…を含むと 400」が、前後の空白を除く前の値にも当てるのかが明記されていない（例 `q=%09防災` は今の実装では 200）。ピアグループの名前と同じ扱いにしたが、architect に確かめてほしい
- クエリの名前の部分のパーセントエンコーディングが壊れている時（例 `%ZZ=1`）の扱いが仕様に無い。今は知らない名前として無視（200）
- 探す計算の純関数（`domain/search.ts` の `searchCandidates`、`domain/search-text.ts`、`domain/search-input.ts` の `parseSearchQuery`）の単体テストは無い（API の結合テストで同じ決まりを確かめている）。tester の報告どおり、必要ならサイクル2 で tester が足す。関数の名前と引数の形は上の表のとおり
