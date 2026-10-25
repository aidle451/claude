# 開発用イメージ（ADR 0002）。ソースはバインドマウント、依存は deps サービスが名前付きボリュームへ入れる
FROM node:22-bookworm-slim

WORKDIR /app
