// テスト全体の前処理（Vitest の globalSetup）。テスト用 DB に未適用のマイグレーションを適用する（ADR 0004）
import type pg from 'pg';
import { LOCK_KEYS, acquireLock, releaseLock } from '../db/advisory-lock';
import { createDb } from '../db/client';
import { runMigrations } from '../db/migrate';
import { resolveTestDatabaseUrl } from './db';

/**
 * テストが一時的に置くトリガー（PG-2-07・T2-1-03 のお知らせの insert を失敗させるもの、S0-3-11 の peers の DELETE を失敗させるもの）が、前の実行の途中停止で残っていたら消す。
 * 残っていると、お知らせを入れるすべてのテストが別の理由で失敗するため。notifications が無い（未適用）間は何もしない
 */
async function dropLeftoverTestTriggers(pool: pg.Pool): Promise<void> {
  await pool.query(
    "DO $$ BEGIN IF to_regclass('notifications') IS NOT NULL THEN DROP TRIGGER IF EXISTS scb_test_fail_notifications ON notifications; END IF; END $$",
  );
  // Sprint 3: つながり・ピアとグループの接続の insert を失敗させるトリガー（test/sprint3.ts の failInsert）
  await pool.query(
    "DO $$ BEGIN IF to_regclass('connections') IS NOT NULL THEN DROP TRIGGER IF EXISTS scb_test_fail_connections ON connections; END IF; END $$",
  );
  await pool.query(
    "DO $$ BEGIN IF to_regclass('peer_group_connections') IS NOT NULL THEN DROP TRIGGER IF EXISTS scb_test_fail_pg_connections ON peer_group_connections; END IF; END $$",
  );
  await pool.query('DROP FUNCTION IF EXISTS scb_test_fail_insert()');
  // reset が1つのトランザクションであることのテスト（db.test.ts）が peers に置く DELETE のトリガー。
  // 残っていると、各テストの最初の reset が毎回失敗し、DB を使うテストのほぼ全部が落ちる
  await pool.query(
    "DO $$ BEGIN IF to_regclass('peers') IS NOT NULL THEN DROP TRIGGER IF EXISTS scb_test_fail_peer_delete ON peers; END IF; END $$",
  );
  await pool.query('DROP FUNCTION IF EXISTS scb_test_fail_delete()');
}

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
    await dropLeftoverTestTriggers(pool);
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
