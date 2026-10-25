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

/** 接続できないことを示す code（Node.js のネットワークエラーと SQLSTATE） */
const CONNECTION_ERROR_CODES = new Set([
  'ECONNREFUSED', // DB コンテナが停止している
  'ENOTFOUND', // 名前解決できない
  'EAI_AGAIN', // 名前解決が一時的に失敗した（コンテナ起動直後など）
  '57P03', // cannot_connect_now: DB が起動処理中
  '57P01', // admin_shutdown: DB が停止処理に入り接続が切られた
]);

/**
 * pg が code を付けずに投げるエラーの文言（pg 8.23.1 / pg-pool 3.14.0 で確認）。
 * 部分一致や /timeout/i で緩く調べると、文のタイムアウト（57014）まで再試行して止まらなくなるため完全一致で比べる
 */
const CONNECTION_ERROR_MESSAGES = new Set([
  'timeout exceeded when trying to connect', // pg-pool: プールの取得待ちのタイムアウト
  'Connection terminated due to connection timeout', // pg-pool: クライアントの接続のタイムアウト
  'Connection terminated unexpectedly', // pg: 接続断
]);

function isSingleConnectionError(err: Error): boolean {
  const code = (err as { code?: unknown }).code;
  if (typeof code === 'string' && CONNECTION_ERROR_CODES.has(code)) {
    return true;
  }
  return CONNECTION_ERROR_MESSAGES.has(err.message);
}

/**
 * DB に接続できないことによる失敗なら true（起動を続けて再試行する）。
 * Node.js の接続処理や Drizzle はエラーを包むため、cause と AggregateError の errors もたどる。
 * 循環した参照で止まらないよう、一度見たエラーは飛ばす
 */
export function isConnectionError(err: unknown): boolean {
  const seen = new Set<unknown>();
  const stack: unknown[] = [err];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!(current instanceof Error) || seen.has(current)) {
      continue;
    }
    seen.add(current);
    if (isSingleConnectionError(current)) {
      return true;
    }
    if (current.cause !== undefined) {
      stack.push(current.cause);
    }
    if (current instanceof AggregateError && Array.isArray(current.errors)) {
      stack.push(...(current.errors as unknown[]));
    }
  }
  return false;
}
