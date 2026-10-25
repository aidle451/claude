// 業務テーブルを空にする（テストの後片付けとシードの投入前に使う。ADR 0004）
import { sql, type SQL } from 'drizzle-orm';

/** DB 本体とトランザクションのどちらでも使えるよう、execute だけを要求する */
type Executor = { execute: (query: SQL) => Promise<unknown> };

/**
 * 空にする業務テーブル。public スキーマのテーブルを名前で明示し、drizzle スキーマの適用履歴は対象にしない
 * （履歴を消すと次回のマイグレーションが適用済みの SQL を再実行して失敗するため）。
 * テーブルを追加するスプリントではここも更新する
 */
export const BUSINESS_TABLES = ['peers', 'tags', 'peer_tags', 'connection_requests', 'connections'] as const;

export async function truncateBusinessTables(db: Executor): Promise<void> {
  const tables = BUSINESS_TABLES.map((name) => `"public"."${name}"`).join(', ');
  await db.execute(sql.raw(`TRUNCATE TABLE ${tables} CASCADE`));
}
