# Sprint 1 サイクル2 開発（api 側）の報告

- 担当: developer（api・shared・compose の api 設定のみ。web には触れていない）
- 日付: 2026-10-26
- 入力: `docs/sprints/sprint-1.md`（改善候補の「C2 開発」）、C2 設計・設計の修正（§6 の申し送り）、C2 テスト・テストの修正、コードレビュー C1、開発 api C1 §5-1
- コミットしていない。`.env` と依存のロックファイルは開いていない。社内フックによる停止は無かった

## 1. 結論
- api の実装前の失敗 8件（S1-1-18 (2)〜(7)、T1-1-06 の 413 の2件）をすべて通した。api 272件・shared 7件すべて成功、api・shared の型チェックと Lint も成功
- コードレビュー C1 の api 側の提案 5件を反映（本文の読み込み順と上限、`uuidArray` の検査、uuid の正規表現の共通化、Cookie 名の正規表現、依存の型の重複）
- api の `tsx watch` をポーリングにし、Windows のバインドマウントで変更を拾って再起動することを実機で確かめた

## 2. 変更したファイル
| ファイル | 内容 |
|---|---|
| `packages/api/src/http/read-body.ts`（新規） | `readBodyText(req, maxBytes)`: 本文を UTF-8 のバイト数で上限までしか読まずに文字列にする。長さのヘッダーが上限を超えていれば読まずに 413、ヘッダーの有無にかかわらず実際に読んだバイト数も数え、超えた時点で読むのをやめて 413（`AppError(413, REQUEST_REJECTED)`。onError で表 #1、ログなし） |
| `packages/api/src/routes/session.ts` | `POST /session` を `c.req.text()` から `readBodyText(c.req.raw, SESSION_BODY_MAX_BYTES)` に。上限の定数 `SESSION_BODY_MAX_BYTES = 1024`。大きさの確認 → メディアタイプ → JSON → DB の順。依存の型 `SessionRouteDeps` を削除し `AuthDeps` を使う |
| `packages/api/src/routes/peers.ts` | 依存の型を `AuthDeps & { access: DbAccess }` から `AuthDeps` に |
| `packages/api/src/uuid.ts`（新規） | `LOWER_UUID`（正規形）・`ANY_CASE_UUID`（入力用）を同じパターンから作る |
| `packages/api/src/validation.ts` | 入力の id の正規表現を `ANY_CASE_UUID` に |
| `packages/api/src/session/token.ts` | `LOWER_UUID` を共通のものに（理由のコメントは判定の行へ移動） |
| `packages/api/src/session/cookie.ts` | Cookie 名の正規表現を `SESSION_COOKIE_NAME` から組み立てる |
| `packages/api/src/repo/sql-helpers.ts` | `uuidArray` の中で全要素が小文字の uuid かを確かめ、外れたらプログラムの誤りとして例外（onError で 500・ログあり） |
| `docker-compose.yml` | api の環境に `CHOKIDAR_USEPOLLING: "true"` と `CHOKIDAR_INTERVAL: "300"`（tsx が内蔵する chokidar の設定。間隔は web の `vite.config.ts` と同じ 300ms） |

## 3. 設計の申し送り（C2 設計 §6）への対応
| 申し送り | 対応 |
|---|---|
| 全部読んでから長さを比べる実装は不合格 | 読みながら数え、上限を超えた時点で読むのをやめる。(7) の終わらない本文は 413、取り出し量 4096 バイト以下で成功 |
| 文字数で数える実装は不合格 | `Uint8Array` の `byteLength` で数える。(5) 成功 |
| 長さのヘッダーがある時に判定を省く実装は不合格 | ヘッダーが上限超えなら即 413（ADR 0005「ヘッダーがある時はその値で」）。上限以下でも実際に読んだ量を数えるので、ヘッダーが実際より小さい要求でも上限を守る |
| 上限超えで独自のログを出さない（T1-1-06） | `AppError` で投げるので onError はログを出さない。テスト2件成功、実サーバーでもログ 0 行（§5） |
| `hono/body-limit` 等を使う案 | 採らなかった。理由: 同梱の `bodyLimit` は長さのヘッダーがあるとその値だけで判定して本文を数えない（上の「判定を省く」に当たりうる）、かつ超過時の既定の応答が英語の本文の `HTTPException`。小さな関数で書いた方が条件をそのまま表せる |
| 読み残しの本文 | 読むのをやめるだけで取り消し（cancel）はしない。`@hono/node-server` が応答の後に残りを捨てる（500ms・64MB で接続を閉じる）ことをライブラリのコードで確認。取り消すと接続が先に切れて 413 が届かない恐れがあるため |

## 4. コードレビュー C1 の提案（api 側）への回答
| 提案 | 対応 | 内容 |
|---|---|---|
| `POST /session` の読み込み順と上限 | 反映 | 上記。メディアタイプの確認を読む前に移すことは、ADR 0005 の決定（大きさの確認が先。上限までしか読まないので不要）に従いしていない |
| `uuidArray` の安全性 | 反映 | 関数の中で形を確かめる |
| uuid の正規表現の共通化 | 反映 | `uuid.ts` |
| Cookie 名の直書き | 反映 | 定数から組み立て |
| 依存の型の重複 | 反映 | `AuthDeps` に統一 |
| network・詳細のトランザクション | 反映しない | C2 設計 §4 で「済（Sprint 2 以降で判断）」と決定済み |
| `MainScreen` の effect・ログアウトの `disabled` | 対象外 | web 側の担当 |

## 5. 実行したテスト・Lint と実機確認
| コマンド | 変更前 | 変更後 |
|---|---|---|
| `docker compose exec -T api npm test` | 272件（成功 264／失敗 8） | 272件すべて成功 |
| `docker compose exec -T api npm test -w @scb/shared` | 7件成功 | 7件成功 |
| `docker compose exec -T api npm run typecheck`（api・shared） | 成功 | 成功 |
| `docker compose exec -T api npm run lint`（api・shared） | 成功 | 成功 |

実機（`docker compose up -d --wait api` で作り直した後、`127.0.0.1:3000` に curl）:
- 1024 バイト（長さのヘッダー付き・`Transfer-Encoding: chunked`）: どちらも 200 と `Set-Cookie`
- 2048 バイト（同じ2通り）・`text/plain` の 2048 バイト: いずれも 413 `{"code":"REQUEST_REJECTED","message":"リクエストを受け付けられません"}`、`Set-Cookie` なし
- 10MB を chunked で送る: 413、約 7ms
- 上の確認の間の api のログ: 0 行。確認後も health は 200
- `tsx watch`: `src/uuid.ts` をホストで `touch` → 数秒で「change in ./src/uuid.ts Restarting...」と再起動し health 200。待機中の api の CPU は間隔 100ms で 7〜18%、300ms で 3〜10%

## 6. 仕様・テストへの疑義、残課題
1. **テストの追加の依頼（tester）**: 次は今のテストで確かめられていない。`readBodyText` の単体（長さのヘッダーが実際の本文より小さい要求でも上限で止まる、数字でないヘッダー、本文なしで空文字、先頭の BOM）と、`uuidArray` に大文字・`,` を含む値を渡すと例外になること、`readSessionCookie` の正規表現が `SESSION_COOKIE_NAME` に追従すること
2. **api の作り直しが必要**: compose の環境を変えたので、各自の環境で `docker compose up -d --wait`（api が作り直される）が必要。作り直すまでは従来どおりポーリングしない
3. 仕様・テストの食い違いは見つからなかった
