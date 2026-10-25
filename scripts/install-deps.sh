#!/bin/sh
# 依存のインストール（compose の deps サービスから呼ぶ）。
# なぜ: `docker compose up` のたびに npm ci が走ると、動いている api / web の足元で
# node_modules が消えて作り直され、tsx watch や Vite が落ちる。
# そのため、package-lock.json と各 package.json が前回のインストールから変わっていなければ何もしない。
set -eu

cd /app

stamp=node_modules/.deps-stamp
current=$(cat package-lock.json package.json packages/*/package.json | sha256sum | cut -d ' ' -f 1)

if [ -f "$stamp" ] && [ "$(cat "$stamp")" = "$current" ]; then
  echo "依存は前回のインストールから変わっていないため、インストールを省略します"
  exit 0
fi

npm ci --no-audit --no-fund
# npm ci は node_modules を作り直すため、印はインストールが成功した後に書く
echo "$current" > "$stamp"
