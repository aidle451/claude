// マイグレーションの適用と、失敗時に「再試行するか・起動を中止するか」の判定（ADR 0004）
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type pg from 'pg';
import { LOCK_KEYS, acquireLock, releaseLock } from './advisory-lock';

/** drizzle-kit が生成した SQL の置き場所（リポジトリ直下の db/migrations） */
export const MIGRATIONS_FOLDER = fileURLToPath(new URL('../../../../db/migrations', import.meta.url));

/**
 * 未適用のマイグレーションを適用する。適用履歴は drizzle スキーマの __drizzle_migrations に残る。
 * drizzle の migrator は「履歴の確認」と「適用」の間に排他をかけないため、起動時の適用と db:migrate などが
 * 重なると同じ SQL を2回流して片方が一意制約違反（23505）で失敗する。そこで1本の接続でアドバイザリロックを取り、
 * その接続で migrate する。後から来た方は先の適用が終わるまで待ち、終わった後は「適用済み」として何もしない
 */
export async function runMigrations(pool: pg.Pool): Promise<void> {
  const client = await pool.connect();
  try {
    await acquireLock(client, LOCK_KEYS.migration);
    await migrate(drizzle(client), { migrationsFolder: MIGRATIONS_FOLDER });
    await releaseLock(client, LOCK_KEYS.migration);
  } catch (err) {
    // 失敗した接続はロックを持ったままの可能性があるため、プールに戻さず切断する（切断でロックも解ける）
    client.release(err instanceof Error ? err : true);
    throw err;
  }
  client.release();
}

// 接続できない失敗の判定は db/connection-error.ts に移した（onError と起動時の再試行で共通の知識のため。T2-2）。
// 既存の読み込み元（テストを含む）が変わらないよう、ここからも読めるようにする
export { isConnectionError } from './connection-error';
