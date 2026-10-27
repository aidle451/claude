// インターフェースの読み出し（一覧・ピアのインターフェース・ピアグループのインターフェース。ADR 0008・0009）
// 並び順は種別 thought → skill → activity、同じ種別は name の文字コード順（COLLATE "C"）、さらに id の文字列順（network.md §6・§8）
import type { Interface, InterfaceCategory, InterfaceItem } from '@scb/shared';
import { sql, type SQL } from 'drizzle-orm';
import type { Executor } from './executor';
import { uuidArray } from './sql-helpers';

/** 持ち主（ピアまたはピアグループ）ごとのインターフェースの行。似ている度の計算のため id も持つ */
export type OwnedInterfaceRow = { ownerId: string; interfaceId: string; category: InterfaceCategory; name: string };

/** 持ち主ごとに分けたインターフェース。応答用の一覧（並びは問い合わせの順）と、似ている度の計算用の id の集合 */
export type OwnedInterfaces = { interfaces: Interface[]; ids: Set<string> };

const ORDER_BY = sql`array_position(ARRAY['thought', 'skill', 'activity']::text[], i.category),
  i.name COLLATE "C", i.id::text COLLATE "C"`;

/** GET /interfaces の一覧（全件） */
export async function listInterfaces(q: Executor): Promise<InterfaceItem[]> {
  const res = await q.execute<InterfaceItem>(sql`
    SELECT i.id::text AS id, i.category, i.name FROM interfaces i ORDER BY ${ORDER_BY}`);
  return res.rows;
}

/** 渡した id のうち、存在するインターフェースの数（ピアグループの作成で、既存から選んだかを確かめる） */
export async function countExistingInterfaces(q: Executor, ids: readonly string[]): Promise<number> {
  const res = await q.execute<{ count: number }>(sql`
    SELECT count(*)::int AS count FROM interfaces i WHERE i.id = ANY(${uuidArray(ids)})`);
  return res.rows[0]?.count ?? 0;
}

/** 結び付きのテーブル（peer_interfaces・peer_group_interfaces）と持ち主の列から、まとめて読む（持ち主ごとに問い合わせない） */
async function ownedInterfaces(
  q: Executor,
  join: SQL,
  ownerColumn: SQL,
  ids: readonly string[],
): Promise<OwnedInterfaceRow[]> {
  if (ids.length === 0) {
    return [];
  }
  const res = await q.execute<OwnedInterfaceRow>(sql`
    SELECT ${ownerColumn}::text AS "ownerId", i.id::text AS "interfaceId", i.category, i.name
    FROM ${join} JOIN interfaces i ON i.id = x.interface_id
    WHERE ${ownerColumn} = ANY(${uuidArray(ids)})
    ORDER BY ${ORDER_BY}`);
  return res.rows;
}

/** 複数のピアのインターフェース */
export function interfacesOfPeers(q: Executor, ids: readonly string[]): Promise<OwnedInterfaceRow[]> {
  return ownedInterfaces(q, sql`peer_interfaces x`, sql`x.peer_id`, ids);
}

/** 複数のピアグループのインターフェース */
export function interfacesOfGroups(q: Executor, ids: readonly string[]): Promise<OwnedInterfaceRow[]> {
  return ownedInterfaces(q, sql`peer_group_interfaces x`, sql`x.group_id`, ids);
}

const NONE: OwnedInterfaces = { interfaces: [], ids: new Set() };

/** 行を持ち主ごとに分ける。持っていない持ち主は空（get で引く） */
export function groupByOwner(rows: readonly OwnedInterfaceRow[]): { get: (ownerId: string) => OwnedInterfaces } {
  const out = new Map<string, OwnedInterfaces>();
  for (const row of rows) {
    let entry = out.get(row.ownerId);
    if (entry === undefined) {
      entry = { interfaces: [], ids: new Set() };
      out.set(row.ownerId, entry);
    }
    entry.interfaces.push({ category: row.category, name: row.name });
    entry.ids.add(row.interfaceId);
  }
  return { get: (ownerId) => out.get(ownerId) ?? NONE };
}
