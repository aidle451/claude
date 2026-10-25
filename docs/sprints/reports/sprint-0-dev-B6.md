# Sprint 0 B-6 対応（developer）

## 原因
- Git Bash（MSYS）が `-w /app` の `/app` を Windows のパスに書き換え、コンテナ側で「Cwd must be an absolute path」となる
- 根拠: Git Bash で `docker compose exec -T -w /app api pwd` が終了コード128・同メッセージ、`-w //app` では `/app` を表示し終了コード0

## 修正内容
- README の「全パッケージをまとめて」を `-w //app` に変更し、斜線を2つ重ねる理由を併記
- `MSYS_NO_PATHCONV=1` 案はPowerShellでは書き方が変わる（環境変数の前置ができない）ため、どのシェルでも同じ1行で済む `//app` を選んだ

## 変更したファイル
- README.md（1行）

## 確認結果
| シェル | コマンド | 終了コード |
|---|---|---|
| Git Bash | `docker compose exec -T -w /app api pwd`（修正前） | 128 |
| Git Bash | `docker compose exec -T -w //app api pwd` | 0（`/app`） |
| PowerShell | `docker compose exec -T -w //app api pwd` | 0（`/app`） |
| Git Bash | `docker compose exec -T -w //app api npm test` | 0 |
| Git Bash | `docker compose exec -T -w //app api npm run lint` | 0 |
| Git Bash | `docker compose exec -T -w //app api npm run typecheck` | 0 |

## 追加したテスト
- なし（README の記述のみの環境起因の問題のため。確認コマンドは上表）

## 残課題
- macOS・Linux は未確認（`//app` はコンテナ内で絶対パスとして扱われるため動く見込み）
