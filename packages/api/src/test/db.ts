// テスト用 DB のヘルパー（ADR 0004、data-model §3）
// 開発用 DB を壊さないよう、接続先は DB 名が _test で終わるものに限る
import { createDb } from '../db/client';
import { truncateBusinessTables } from '../db/truncate';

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

export async function createTestDb() {
  const { db, pool } = createDb(resolveTestDatabaseUrl(process.env));
  return {
    db,
    pool,
    /** 業務5テーブルを空にする（マイグレーションの適用履歴は残す） */
    reset: () => truncateBusinessTables(db),
  };
}
