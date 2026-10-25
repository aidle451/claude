// drizzle-kit の設定。マイグレーション SQL は db/migrations/ に生成してコミットする（ADR 0004）
// generate は DB に接続しないため、接続情報は持たせない
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: '../../db/migrations',
});
