// 手動でマイグレーションを適用する（npm run db:migrate）。通常は api の起動時に自動で適用される（ADR 0004）
import { EnvError, loadEnv } from '../env';
import { logInfo, logMigrationError } from '../log';
import { createDb } from './client';
import { runMigrations } from './migrate';

async function main(): Promise<void> {
  const env = loadEnv(process.env);
  const { pool } = createDb(env.DATABASE_URL);
  try {
    await runMigrations(pool);
    logInfo('マイグレーションを適用しました');
  } finally {
    await pool.end();
  }
}

main().catch((err: unknown) => {
  // loadEnv のエラーは変数名だけを含むためそのまま出す。それ以外は接続 URL を含みうるため code と制約名（識別子の形の時だけ）にする
  if (err instanceof EnvError) {
    console.error(err.message);
  } else {
    logMigrationError('マイグレーションの適用に失敗しました', err);
  }
  process.exit(1);
});
