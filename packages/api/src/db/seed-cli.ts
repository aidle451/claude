// 開発用 DB にダミーデータを投入する（npm run db:seed）
// マイグレーションは実行しない。先に docker compose up -d --build --wait で api が healthy（適用済み）になっている前提（ADR 0004）
import { EnvError, loadEnv } from '../env';
import { logError, logInfo } from '../log';
import { createDb } from './client';
import { seed } from './seed';

async function main(): Promise<void> {
  const env = loadEnv(process.env);
  const { db, pool } = createDb(env.DATABASE_URL);
  try {
    const summary = await seed(db);
    logInfo('ダミーデータを投入しました');
    logInfo(`  ピア: ${summary.peers}人`);
    logInfo(`  タグ: ${summary.tags}個`);
    logInfo(`  ピアのタグ: ${summary.peerTags}件`);
    logInfo(`  つながり: ${summary.connections}本`);
    logInfo(`  承認待ちの申請: ${summary.pendingRequests}件`);
  } finally {
    await pool.end();
  }
}

main().catch((err: unknown) => {
  // 環境変数のエラーは変数名だけを含むのでそのまま出す。それ以外は接続 URL を含みうるため code だけにする
  if (err instanceof EnvError) {
    console.error(err.message);
  } else {
    logError('ダミーデータの投入に失敗しました。api が起動済み（マイグレーション適用済み）か確認してください', err);
  }
  process.exit(1);
});
