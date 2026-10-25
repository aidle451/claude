// テスト全体の前処理（Vitest の globalSetup）。テスト用 DB に未適用のマイグレーションを適用する（ADR 0004）
import type pg from 'pg';
import { LOCK_KEYS, acquireLock, releaseLock } from '../db/advisory-lock';
import { createDb } from '../db/client';
import { runMigrations } from '../db/migrate';
import { resolveTestDatabaseUrl } from './db';

/**
 * fileParallelism: false は1回の実行の中だけを直列にする。別々の npm test は同じ scb_test を共有し、
 * 互いの reset／シードの TRUNCATE で消し合うため、実行全体をアドバイザリロックで直列にする。
 * ロックは専用の接続で持ち続け、返す後片付け関数で解放する（プロセスが落ちても接続が切れればロックは解ける）
 */
export default async function setup(): Promise<() => Promise<void>> {
  // 接続する前に接続先を検証し、開発用 DB を指していれば止める
  const url = resolveTestDatabaseUrl(process.env);
  const { pool } = createDb(url);
  let lockClient: pg.PoolClient | undefined;
  try {
    lockClient = await pool.connect();
    await acquireLock(lockClient, LOCK_KEYS.testRun, () => {
      console.log('別の npm test が実行中のため、終わるまで待っています');
    });
    await runMigrations(pool);
  } catch (err) {
    // ロックを持ったままの接続は切断して解放し、プールも閉じる
    lockClient?.release(true);
    await pool.end();
    throw err;
  }

  const held = lockClient;
  return async () => {
    try {
      await releaseLock(held, LOCK_KEYS.testRun);
      held.release();
    } catch {
      // 解放に失敗しても、接続を切断すればロックは解ける
      held.release(true);
    } finally {
      await pool.end();
    }
  };
}
