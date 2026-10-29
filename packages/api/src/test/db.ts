// テスト用 DB のヘルパー（ADR 0004、data-model §3）
// 開発用 DB を壊さないよう、接続先は DB 名が _test で終わるものに限る
import type pg from 'pg';
import { createDb } from '../db/client';

const KEY = 'TEST_DATABASE_URL';

/**
 * テスト用 DB の接続 URL を決める。DB に接続する前に呼ぶ。
 * エラーには変数名だけを含め、接続 URL は含めない（ADR 0006）
 */
export function resolveTestDatabaseUrl(source: Record<string, string | undefined>): string {
  const url = source[KEY];
  if (url === undefined || url === '') {
    throw new Error(`環境変数 ${KEY} が設定されていません。テスト用 DB の接続先を設定してください`);
  }
  let dbName: string;
  try {
    // 文字列一致ではなく解析した DB 名で判定する（問い合わせ文字列やホスト名の表記の違いですり抜けないように）
    dbName = decodeURIComponent(new URL(url).pathname.replace(/^\//, ''));
  } catch {
    throw new Error(`環境変数 ${KEY} を接続 URL として解析できません`);
  }
  if (!dbName.endsWith('_test')) {
    throw new Error(`環境変数 ${KEY} の DB 名が _test で終わっていません。開発用 DB を壊さないよう停止します`);
  }
  if (url === source.DATABASE_URL) {
    throw new Error(`環境変数 ${KEY} が DATABASE_URL と同じです。開発用 DB を壊さないよう停止します`);
  }
  return url;
}

/**
 * reset で消す業務14テーブルの順（data-model §3。参照する側から順。外部キーの CASCADE に頼らない）。
 * シードの TRUNCATE の対象（`db/truncate.ts` の BUSINESS_TABLES）と同じ14テーブルであることを db.test.ts で確かめる。
 * テーブルを足すスプリントでは、ここにも参照する側の位置に足す（ADR 0004「影響」）
 */
export const RESET_DELETE_ORDER = [
  'notifications',
  // Sprint 3（data-model §3 の順。参照する側から）
  'group_connection_votes',
  'group_connection_requests',
  'group_group_connections',
  'peer_group_connections',
  'group_invitations',
  'peer_group_members',
  'peer_group_interfaces',
  'peer_groups',
  'connections',
  'connection_requests',
  'peer_interfaces',
  'interfaces',
  'peers',
] as const;

/**
 * 業務14テーブルを、1つのトランザクションの中で条件なしの DELETE で空にする（Sprint 2 サイクル2。data-model §3.2、ADR 0004 追記）。
 * TRUNCATE は表ごとにファイルを作り直し、数百回の reset で同期待ちのファイルが溜まって DROP DATABASE を遅らせたため使わない
 */
async function deleteBusinessRows(pool: pg.Pool): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // 14表を名前で明示して全部消す（Sprint 3 の実装で、まだ無い表を飛ばす処理を外した。テスト設計レビュー C1 提案14）。
    // 表の名前の書き違いは、ここで表が無いことの失敗として出る
    for (const table of RESET_DELETE_ORDER) {
      await client.query(`DELETE FROM "public"."${table}"`);
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

export async function createTestDb() {
  const { db, pool } = createDb(resolveTestDatabaseUrl(process.env));
  return {
    db,
    pool,
    /** 業務テーブル（data-model §0。Sprint 3 で14テーブル）を DELETE で空にする（マイグレーションの適用履歴は残す。data-model §3） */
    reset: () => deleteBusinessRows(pool),
  };
}
