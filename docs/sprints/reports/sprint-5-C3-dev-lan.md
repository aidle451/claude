# Sprint 5 サイクル3 開発（会の間だけ web の 5173 を閉じたネットワークに公開する上書き）

ADR 0006「開発用ポートの公開範囲」の「例外」（2026-11-11 追記）と、設計の報告 `docs/sprints/reports/sprint-5-C3-design-lan.md` の developer への依頼 1・2 に沿って作った。

## 変更したファイル
- 追加: `docker/compose.demo-lan.yml`
  - web の `ports` を `!override` で `"${DEMO_LAN_IP:? 未設定です。ホットスポットの IP を入れてください}:5173:5173"` の1つに置き換えるだけ
  - IP はファイルに書かない。起動する時に環境変数 `DEMO_LAN_IP` で人が渡す。未設定・空なら compose が止まる（`:?` は空も未設定として扱う）
  - 先頭のコメントに ADR 0006 の例外であること、起動（PowerShell・Git Bash での変数の渡し方を含む）・確かめ・戻し方のコマンドを書いた
  - 名前は compose が自動で読む名前（`docker-compose.override.yml`・`compose.override.yaml` など）を避けた
- api・db・deps・e2e、`docker-compose.yml`、`vite.config.ts` は変えていない
- ADR・README は変えていない（ADR は architect の担当。README の文案は下に書いた）

## 確かめたこと（起動はしていない。ポートも公開していない）
`docker compose config` は補間後の値が出るため、そのまま表示はしなかった。`--no-env-resolution --format json` で出した結果を、その回に新しく書いた小さなスクリプト（作業用の一時フォルダ、終わったら不要）に通し、各サービスの `ports` だけ、または「web の ports を除いて同じか」だけを表示した。

| # | 条件 | 結果 |
|---|---|---|
| 1 | ふだん（`-f` 無し） | web `127.0.0.1:5173`、api `127.0.0.1:3000`、db `127.0.0.1:5432`。上書きは読まれない |
| 2 | 上書きを重ね、`DEMO_LAN_IP` 未設定 | `required variable DEMO_LAN_IP is missing a value: 未設定です。ホットスポットの IP を入れてください` で終了コード 1（LAN-2 の机上確認） |
| 3 | 上書きを重ね、`DEMO_LAN_IP` が空 | 2 と同じく止まる |
| 4 | 上書きを重ね、`DEMO_LAN_IP=192.168.137.1` | web `192.168.137.1:5173`（1つだけ。127.0.0.1 とぶつからない）、api・db は 127.0.0.1 のまま（LAN-1 の机上確認） |
| 5 | 4 に `--profile e2e` を足す | 4 と同じ。e2e は公開なし |
| 6 | `DEMO_LAN_IP` だけ設定し `-f` 無し | web `127.0.0.1:5173` のまま（変数が残っていても、ふだんの起動では公開されない） |
| 7 | 1 と 4（どちらも `--profile e2e`）を、web の ports を除いて比べる | api・db・deps・e2e・web の残り・services 以外のすべてが同じ（上書きは web の ports しか変えない） |

- 手元の Docker Compose は v5.3.0 で、`!override` が効くことを 4 で確かめた（ADR の 2.24.4 以降の条件を満たす）
- `-f docker-compose.yml` を先に書くので、プロジェクトのフォルダはルートのまま（相対パスのマウント・環境変数ファイルの読み込みは変わらない。4・7 で確かめた）

## テスト・Lint
- アプリのコードは変えていないので、api・web・shared の `npm test`・`npm run lint` は対象外として実行していない（YAML は整形の対象外。`.prettierignore`）

## README の手順の追記（文案。オーケストレーター経由で人か担当に依頼したい）
ADR 0006 の例外の節に起動・確かめ・戻し方・ファイアウォールの方針は書かれているが、上書きのファイル名・変数名・変数の渡し方・ファイアウォールの具体的なコマンドは無い。会の段取り（C2-3）の手順書に入れるか、README の「困った時」の前などに次の節を足すことを勧める。README は developer の編集範囲に入っているが、手順書との重複を避けるため今回は変えていない（必要なら指示をもらえれば足す）。

```markdown
## 機能レビュー会でスマホから開く（会の間だけ。ADR 0006 の例外）
1. PC のモバイルホットスポットを入れ、会の端末だけをつなぐ（できれば PC を社内 LAN から外す）。`ipconfig` でホットスポットの PC 側の IP を確かめる（既定 192.168.137.1）
2. ファイアウォールの受信の許可を作る（管理者の PowerShell）
   `New-NetFirewallRule -DisplayName "SCB 会 5173" -Direction Inbound -Protocol TCP -LocalPort 5173 -RemoteAddress 192.168.137.0/24 -Action Allow`
3. 公開して起動する
   - PowerShell: `$env:DEMO_LAN_IP = "192.168.137.1"`（Git Bash は `export DEMO_LAN_IP=192.168.137.1`）
   - `docker compose -f docker-compose.yml -f docker/compose.demo-lan.yml up -d --wait web`
   - `docker compose ps` で web が `192.168.137.1:5173`、api・db が `127.0.0.1` のままであることを確かめる
   - 会の間に compose のコマンド（`run --rm e2e` など）を使う時も同じ `-f` を2つ付ける
4. スマホで `http://192.168.137.1:5173` を開く（PC の名前では開かない）
5. 戻す: `docker compose up -d --wait web`（`-f` 無し）→ `docker compose ps web` が `127.0.0.1:5173` → `Remove-NetFirewallRule -DisplayName "SCB 会 5173"` → ホットスポットを切る
- 変数を入れ忘れると「DEMO_LAN_IP … 未設定です」で止まる（全部のアドレスには公開されない）
- `DEMO_LAN_IP` に `0.0.0.0` を入れない
```

## 仕様・テストへの疑義、残課題
1. `DEMO_LAN_IP` に人が `0.0.0.0` を入れると全部のアドレスに公開される。compose の補間では値の中身を検査できないので、ファイルの先頭のコメントと手順書で防ぐだけになる。強く防ぐなら起動用のスクリプト（`scripts/` に置き、値が 0.0.0.0 や 127.0.0.1 でないこと・形が IPv4 であることを確かめてから compose を呼ぶ）を足せる。要否は人の判断（今回は ADR の範囲を超えるので作っていない）
2. PowerShell で `$env:DEMO_LAN_IP` を設定したままの窓で後から `-f` 無しで起動しても公開されないこと（表の 6）は確かめた。ただし同じ窓で上書きの `-f` を付けると再び公開されるので、戻した後は窓を閉じるか `Remove-Item Env:DEMO_LAN_IP` を勧める（文案には未記載。手順書に入れるなら足す）
3. Docker Desktop（Windows）で特定の IP への公開が実際に効くか、ファイアウォールの規則の作成・削除は、前日の通しで人が確かめる（LAN-1〜LAN-5。設計の報告の未決事項 1 のとおり）
4. ADR 0006 の「起動」のコマンド例は上書きのファイル名が `<上書きのファイル>` のままなので、architect が `docker/compose.demo-lan.yml` と変数名 `DEMO_LAN_IP` を ADR に書き足すと手順書と揃う（提案）
