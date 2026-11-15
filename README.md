# SCB つながりマップ（scbplatform_v2）

人と人とのつながりを、社会関係資本（思い・技術・活動）を元に可視化する Web アプリ（社内・関係者向けデモ用 MVP）。

## 必要なもの
- Docker と Docker Compose v2.7.0 以上（`docker compose version` で確認）
  - 起動手順の `up --wait` と、依存を入れて終了する一回限りのサービス（`deps`）を併用するため。v2.6 以前ではこの組み合わせが失敗する（ADR 0002）
- ホストに Node.js は不要（コマンドはすべて Docker 経由）
- Windows／macOS の Docker Desktop を前提とする（Linux ホストではコンテナが root で動くため、コンテナが作るファイル（生成したマイグレーションや型など）が root の持ち物になる）

## 起動手順
1. 初回のみ `sh scripts/init-env.sh`
   - 環境変数ファイルを生成する。DB のパスワードなどはこのスクリプトが乱数で作り、画面には表示しない
   - すでにファイルがあれば何もしない
   - ファイルを消して作り直すと新しいパスワードになり、既存の DB のボリュームのパスワードと合わなくなる。作り直した時は `docker compose down -v` で DB も作り直す（下の「困った時」）
2. `docker compose up -d --build --wait`
   - db → deps（依存のインストール）→ api / web の順に起動し、api が healthy（マイグレーション完了）になるまで待つ
   - 依存のインストールは、`package-lock.json` と各 `package.json` が前回から変わった時だけ行う（動いている api / web の依存を消さないため）
   - 依存を追加・変更した時は、先に `docker compose down` で api / web を止めてからこの手順を実行する（動いている api / web の足元で依存が入れ直され、「モジュールが見つからない」で止まるのを防ぐため）。止め忘れた時は `up` の後に `docker compose restart api web`
3. `docker compose exec api npm run db:seed`
   - デモ用のダミーデータ（ピア50人・インターフェース30個・ピアグループ4つ・お知らせなど）を投入する。何度実行しても同じ状態に戻る
4. 画面を開く
   - 画面: http://localhost:5173 （ログイン画面にデモユーザーの一覧が出て、下部の「サーバーとの接続」に「接続OK」と出れば成功。一覧から人を選ぶとログインし、同心円のグラフが出る）
   - API: http://localhost:3000/api/v1 （例: `curl -s localhost:3000/api/v1/health` → `{"status":"ok","db":"ok"}`）

## よく使うコマンド
| 目的 | コマンド |
|---|---|
| 停止 | `docker compose down` |
| DB を空にして最初から | `docker compose down -v`（ボリュームを消す。環境変数ファイルは残る）→ 起動手順 2〜3 |
| ログを見る | `docker compose logs -f api`（web も同様） |
| 型の再生成（`spec/openapi.yaml` を変えた後） | `docker compose exec api npm run gen:types` |
| マイグレーションの生成（スキーマを変えた後） | `docker compose exec api npm run db:generate` |
| マイグレーションの適用（生成した後） | `docker compose exec api npm run db:migrate`（または `docker compose restart api`。api は保存時に再起動するが、生成した SQL は監視していないため、生成後に自動では適用されない。テスト DB には次の `npm test` で適用される） |
| テスト | `docker compose exec api npm test` / `docker compose exec api npm test -w @scb/shared` / `docker compose exec web npm test`（api の `npm test` を同時に複数実行すると、後から始めた方は「別の npm test が実行中のため、終わるまで待っています」と出して先の実行の終了を待つ） |
| Lint（警告もエラー扱い） | `docker compose exec api npm run lint` / `docker compose exec web npm run lint` / `docker compose exec -T api npm run lint -w @scb/shared` |
| 型チェック | `docker compose exec api npm run typecheck` / `docker compose exec web npm run typecheck` / `docker compose exec -T api npm run typecheck -w @scb/shared` |
| 整形の確かめ（コミットの前に） | `docker compose exec -T api npm run format:check` / `docker compose exec -T web npm run format:check` / `docker compose exec -T api npm run format:check -w @scb/shared` |
| 整形（書き換え） | `docker compose exec -T api npm run format` / `docker compose exec -T web npm run format` / `docker compose exec -T api npm run format -w @scb/shared` |
| 全パッケージをまとめて | `docker compose exec -w //app api npm test`（`lint`・`typecheck` も同様に `npm run lint` などで全パッケージを実行。`//app` と斜線を2つ重ねるのは、Windows の Git Bash が `/app` を Windows のパスに書き換えて失敗するのを防ぐため。PowerShell・macOS・Linux でもこのまま動く） |

- E2E（Playwright。ADR 0012）: 起動の後に `docker compose run --rm e2e`（PC 1280 とスマホ 375 の両方。片方だけは `--project=pc` か `--project=sp` を足す）。開発用の DB にシードを入れ直すので、手で作ったデータは消える。型チェックは `docker compose exec -T -w //app api npm run typecheck:e2e`
- db・api・web のポートは、ホスト側では 127.0.0.1 にだけ公開する（同じネットワークの他の端末からは届かない）
- api と web はソースをマウントしているので、ファイルを保存すると自動で反映される（api は再起動、web はホットリロード）

## 構成
- `packages/api` … API（Node.js 22 + Hono + Drizzle ORM + zod）。ベースパス `/api/v1`、ポート 3000
- `packages/web` … 画面（React + Vite）。`/api` は Vite が api サービスへ中継する。ポート 5173
- `packages/shared` … `spec/openapi.yaml` から生成した共通の型
- `db/migrations` … drizzle-kit が生成したマイグレーション（api の起動時に適用）
- `docs/` … 設計・画面仕様・ADR・スプリントの記録

## 機能レビュー会でスマホから開く（会の間だけ。ADR 0006 の例外）
会の間だけ、画面（web の 5173）を閉じたネットワークに公開する。api・db は公開しない。終わったら必ず戻す。
1. PC のモバイルホットスポットを入れ、会の端末だけをつなぐ（できれば PC を社内 LAN から外す）。`ipconfig` でホットスポットの PC 側の IP を確かめる（既定 192.168.137.1）。ホットスポットの「省電力（接続が無い時にオフ）」は切っておく（切れると公開先の IP が消える）
   - IP が既定と違った時は、手順 2〜4 の `192.168.137.1` と `192.168.137.0/24` をその値に置き換える
2. ファイアウォールの受信の許可を作る（管理者の PowerShell）
   `New-NetFirewallRule -DisplayName "SCB 会 5173" -Direction Inbound -Protocol TCP -LocalPort 5173 -RemoteAddress 192.168.137.0/24 -Action Allow`
3. 公開して起動する
   - PowerShell: `$env:DEMO_LAN_IP = "192.168.137.1"`（Git Bash は `export DEMO_LAN_IP=192.168.137.1`）
   - `docker compose -f docker-compose.yml -f docker/compose.demo-lan.yml up -d --wait web`
   - `docker compose ps` で web が `192.168.137.1:5173`、api・db が `127.0.0.1` のままであることを確かめる
   - 会の間に compose のコマンドを使う時も同じ `-f` を2つ付ける
4. スマホで `http://192.168.137.1:5173` を開く（PC の名前では開かない）
5. 戻す: `docker compose up -d --wait web`（`-f` 無し）→ `docker compose ps web` が `127.0.0.1:5173` → `Remove-NetFirewallRule -DisplayName "SCB 会 5173"` → `Remove-Item Env:DEMO_LAN_IP`（または窓を閉じる）→ ホットスポットを切る
- 変数を入れ忘れると「DEMO_LAN_IP … 未設定です」で止まる（全部のアドレスには公開されない）
- `DEMO_LAN_IP` に `0.0.0.0` や `::` を入れない（全部のアドレスに公開されてしまう）
- 会の途中でスマホから開けなくなった（ホットスポットが切れた等）→ ホットスポットを入れ直し、手順 3 の起動をやり直す
- デモのログインにはパスワードが無いので、同じネットワークの誰でも誰にでもなれる。閉じたネットワークに限る

## 困った時
- `up` が「未設定です。scripts/init-env.sh を実行してください」で止まる → 起動手順 1 を実行する
- 画面に「データベースに接続できません」 → `docker compose ps` で db が healthy か確かめる。DB が戻れば、画面の「もう一度読み込む」かページの再読み込みで元に戻る
- 画面に「APIに接続できません」 → `docker compose logs api` で api が起動しているか確かめる
- `up --wait` が約2分待ってから api の unhealthy で失敗し、`docker compose logs api` に「データベースの認証に失敗したため起動を中止します」 → 環境変数ファイルを作り直して DB のボリュームのパスワードと合わなくなっている。`docker compose down -v` で DB のボリュームも作り直し、起動手順 2〜3 を実行する（DB のデータは消えるので、シードで戻す）
- 依存を追加・変更した後に api が「モジュールが見つからない」で止まる、または画面が崩れる → `docker compose restart api web`
- 依存を入れ直したい → `docker compose down -v` の後に起動手順 2（ボリュームごと作り直す）
