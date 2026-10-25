#!/bin/sh
# 開発用の環境変数ファイルを初回だけ生成する（ADR 0006）
# - 既にあれば何もしない（上書きすると DB ボリュームのパスワードと合わなくなるため）
# - 秘密の値は openssl で生成し、画面・ログには出さない
# - DATABASE_URL / TEST_DATABASE_URL は compose が組み立てるので空のまま残す
set -eu

cd "$(dirname "$0")/.."

target=".env"
template=".env.example"

if [ -f "$target" ]; then
  echo "環境変数ファイルは既にあるため、何もしません"
  exit 0
fi

if [ ! -f "$template" ]; then
  echo "雛形ファイル（${template}）が見つかりません" >&2
  exit 1
fi

if ! command -v openssl >/dev/null 2>&1; then
  echo "openssl が見つかりません。インストールしてから再実行してください" >&2
  exit 1
fi

# 生成に失敗したら途中のファイルを残さないよう、変数に入れてから書き出す
db_pass="$(openssl rand -hex 24)"
session_value="$(openssl rand -hex 24)"
if [ "${#db_pass}" -ne 48 ] || [ "${#session_value}" -ne 48 ]; then
  echo "乱数の生成に失敗しました" >&2
  exit 1
fi

cr="$(printf '\r')"
umask 077
tmp="${target}.tmp.$$"
trap 'rm -f "$tmp"' EXIT

# 雛形の各行を読み、値を入れるキーだけ置き換える。コメント・空行・その他のキーはそのまま写す
while IFS= read -r line || [ -n "$line" ]; do
  line="${line%"$cr"}"
  case "$line" in
    POSTGRES_USER=*) printf 'POSTGRES_USER=%s\n' scb ;;
    POSTGRES_DB=*) printf 'POSTGRES_DB=%s\n' scb ;;
    POSTGRES_PASSWORD=*) printf 'POSTGRES_PASSWORD=%s\n' "$db_pass" ;;
    SESSION_SECRET=*) printf 'SESSION_SECRET=%s\n' "$session_value" ;;
    *) printf '%s\n' "$line" ;;
  esac
done < "$template" > "$tmp"

mv "$tmp" "$target"
trap - EXIT
echo "環境変数ファイルを作成しました（生成した値は表示しません）"
