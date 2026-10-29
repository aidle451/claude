// 業務テーブルを空にする（シードの投入前に使う。ADR 0004）
// テストの後片付け（reset）は TRUNCATE の同期ファイルの溜まりを避けるため DELETE を使い、ここは使わない
// （ADR 0004 Sprint 2 サイクル2 追記、data-model §3.2）。シードは強いロックで入れ直しの途中を api に読ませないため TRUNCATE のまま
import { sql } from 'drizzle-orm';
import type { Executor } from './client';

/**
 * 空にする業務テーブル。public スキーマのテーブルを名前で明示し、drizzle スキーマの適用履歴は対象にしない
 * （履歴を消すと次回のマイグレーションが適用済みの SQL を再実行して失敗するため）。
 * テーブルを追加するスプリントではここも更新する
 */
export const BUSINESS_TABLES = [
  'peers',
  'interfaces',
  'peer_interfaces',
  'connection_requests',
  'connections',
  'peer_groups',
  'peer_group_interfaces',
  'peer_group_members',
  'group_invitations',
  'notifications',
  // Sprint 3（ADR 0010、data-model §2.12〜§2.15）
  'peer_group_connections',
  'group_group_connections',
  'group_connection_requests',
  'group_connection_votes',
] as const;

export async function truncateBusinessTables(db: Executor): Promise<void> {
  const tables = BUSINESS_TABLES.map((name) => `"public"."${name}"`).join(', ');
  await db.execute(sql.raw(`TRUNCATE TABLE ${tables} CASCADE`));
}
