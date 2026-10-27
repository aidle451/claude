// DB 接続の作成（ADR 0005）
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { logError } from '../log';
import * as schema from './schema';

/** DB 停止中に health が長く待たされないよう、接続待ちは2秒で打ち切る（ADR 0005） */
export const CONNECTION_TIMEOUT_MS = 2000;

export type Db = NodePgDatabase<typeof schema>;

/** 問い合わせを実行するもの（DB 本体とトランザクションのどちらでもよい）。repo と db の片付けで同じ型を使う */
export type Executor = Pick<Db, 'execute'>;

export function createDb(url: string): { db: Db; pool: pg.Pool } {
  // パスワードは接続 URL に入れず、pg が環境変数 PGPASSWORD から読む（ADR 0006）
  const pool = new pg.Pool({ connectionString: url, connectionTimeoutMillis: CONNECTION_TIMEOUT_MS });
  // 待機中のクライアントが DB 停止で切断されると error イベントが出る。聞かないとプロセスが落ちるため受け止める
  pool.on('error', (err) => {
    logError('データベースとの接続が切断されました', err);
  });
  const db = drizzle(pool, { schema });
  return { db, pool };
}
