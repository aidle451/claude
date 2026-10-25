# Sprint 0 開発中の決定の設計文書への反映（dev R2 docs）

## 変更したファイル
- `docs/decisions/0005-ヘルスチェックとDB停止時の503応答.md`
- `docs/decisions/0006-秘密情報と.envの扱い.md`
- `docs/design/data-model.md`

（コミットはしていない。API・`spec/openapi.yaml` の変更はなし）

## 反映内容
### 1. ADR 0005（DB が無応答の場合の上限）
- 「決定」に追記: プールに残った接続での問い合わせには `connectionTimeoutMillis` が効かないため、次の上限を付ける（出どころ: コードレビュー R2 の提案1）
  - api: health の `ping`（`select 1`）は2秒で打ち切り `false`（503 `DB_UNAVAILABLE`）。上限は `ping` だけで、プール全体には付けない（マイグレーションとシードの長い処理を切らないため）
  - web: 画面の `fetch` は5秒で打ち切り `API_UNREACHABLE`（status 0）
- 「Web 側で API に届かない場合」の条件に「`fetch` が5秒以内に応答しなかった（status 0）」を追加

### 2. ADR 0006
- 接続 URL の形を `postgres://${POSTGRES_USER}@db:5432/${POSTGRES_DB}` に変更。DB 名は `${POSTGRES_DB}` から組み立てる。テスト DB 名 `scb_test` は初期化 SQL と対で直書きのまま
- URL の中の `POSTGRES_USER` は必須指定の書式にしない旨と理由（社内フックの接続 URL 判定に当たるおそれ）、未設定時の停止は db サービス側の必須指定で働く旨を追記（出どころ: dev R1 task1 の疑義2）。「不足時の停止」側も「db サービスの `environment` で必須指定」と明記し、compose はファイル全体を補間するため api だけが起動することはない、URL 側の「variable is not set」警告は許容、と追記
- 環境変数の検証: 秘密の値と URL は前後の空白を除いて空なら未設定（`.trim().min(1)` 相当）。`PORT` は数字だけの文字列のみ受け付ける（`1e3`・`0x10`・`3000.0`・空白や符号付きは不可）。範囲外・数字以外は `PORT` を含む日本語エラー（値は含めない）
- 新しい小節「開発用ポートの公開範囲」: ホスト側は `127.0.0.1` にだけ公開する

### 3. data-model.md
- §4.1 と §4.4 のシードの id の文言を「固定の文字列と名前（ピア名・タグ名）のハッシュ（SHA-256）から決定的に作る uuid」に変更。乱数の消費順に依存せず、データを足しても既存の id が変わらない旨を追記（出どころ: dev R1 task2-5 の疑義3）。形式（v4・バリアントのビット、小文字の正規形、80個すべて異なる）は変更なし

## 追加・変更した API
- なし（health の応答の形・ステータスは変わらない。ping の打ち切り時も既存の 503 `DB_UNAVAILABLE`）

## 受入条件
- 今回は追加していない（指示により編集範囲を decisions と design に限定したため）。下記の未決事項を参照

## 未決事項・人に確認すべきこと
1. 新しい振る舞いに対応する受入条件が `docs/sprints/sprint-0.md` に無い。追加するなら次の候補がある（tester・オーケストレーター判断）
   - S0-1 系（自動）: `makeCheckDb` に解決しない `ping` を渡すと、約2秒で `false` を返す
   - S0-1 系（自動）: `apiGet` で `fetch` が応答しない場合、5秒で `API_UNREACHABLE`（status 0）を throw する
   - S0-1 系（自動）: `loadEnv` の `PORT` に `1e3`・`0x10`・`3000.0`・` 3000` を渡すと例外。`DATABASE_URL` または `SESSION_SECRET` が空白だけなら、その変数名を含む例外
   - S0-1 系（手動）: `docker compose pause db` → health が5秒以内に 503 → `unpause` で 200 に戻る
   - S0-1 系（人）: `docker compose ps` の公開ポートがすべて `127.0.0.1` で始まる
2. 実装計画（`docs/superpowers/plans/` の Sprint 0 計画）45行目の「compose の変数参照は必須指定」は、URL の中の例外を含んでいない。計画は担当外のため変更していない（ADR 0006 が優先する旨で足りるか判断を求める）
3. `sprint-0.md` の S0-1-40 と過去の回答表は「整数でない値」の表現のまま。矛盾はしないが、数字だけを受け付ける方針に合わせて改訂するかは判断を求める
