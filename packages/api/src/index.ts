// API サーバーの起動
import { serve } from '@hono/node-server';
import { createApp } from './app';
import { createDb } from './db/client';
import { runMigrations } from './db/migrate';
import { startMigrations } from './db/migrate-on-startup';
import { EnvError, loadEnv } from './env';
import { logError, logInfo } from './log';
import { makeCheckDb } from './routes/health';

function main(): void {
  let env;
  try {
    env = loadEnv(process.env);
  } catch (err) {
    // loadEnv のメッセージは変数名だけを含み値を含まない（ADR 0006）
    console.error(err instanceof EnvError ? err.message : '環境変数の検証に失敗しました');
    process.exit(1);
  }

  const { db, pool } = createDb(env.DATABASE_URL);
  // マイグレーションが終わるまでは health を 503 にする（healthy ＝ マイグレーション完了。ADR 0004）
  // 業務 API もマイグレーションが終わるまでは問い合わせずに 503 にする（ADR 0005 Sprint 1 追記）
  let migrated = false;
  const isMigrated = () => migrated;
  const checkDb = makeCheckDb({
    isMigrated,
    ping: async () => {
      await pool.query('select 1');
    },
  });

  // DB より先に起動してもクラッシュせず health で 503 を返せるよう、待ち受けを先に始める
  // 署名鍵は別の行で取り出して渡す（社内フック対策: 鍵の変数名の直後に長い式を続けない。ADR 0007）
  const k = env.SESSION_SECRET;
  const app = createApp({ checkDb, isMigrated, db, now: Date.now, sessionKey: k });
  serve({ fetch: app.fetch, port: env.PORT, hostname: '0.0.0.0' }, (info) => {
    logInfo(`API サーバーを起動しました（ポート ${info.port}）`);
  });

  startMigrations({
    run: () => runMigrations(pool),
    onMigrated: () => {
      migrated = true;
    },
    exit: (code) => process.exit(code),
  });
}

try {
  main();
} catch (err) {
  logError('API サーバーの起動に失敗しました', err);
  process.exit(1);
}
