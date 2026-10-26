// つながりの読み出し（ホップ数・範囲内の線・共通の知人。docs/design/network.md §2・§4・§6）
import type { PeerSummary } from '@scb/shared';
import { sql } from 'drizzle-orm';
import type { DbAccess } from './guard';
import { degreeOf, neighborsOf, reachCte, uuidArray } from './sql-helpers';

export type ReachedPeer = { id: string; name: string; hop: number; degree: number };
export type EdgeRow = { source: string; target: string };

/** 起点から maxHop 以内のピア。並びは hop → name → id。起点がいなければ空配列 */
export async function reachablePeers(access: DbAccess, start: string, maxHop: number): Promise<ReachedPeer[]> {
  const res = await access.use().execute<ReachedPeer>(sql`
    ${reachCte(start, maxHop)}
    SELECT p.id::text AS id, p.name, r.hop, ${degreeOf(sql`p.id`)} AS degree
    FROM reach r JOIN peers p ON p.id = r.id
    ORDER BY r.hop, p.name COLLATE "C", p.id::text COLLATE "C"`);
  return res.rows;
}

/** from から to への最短ホップ数。maxHop を超える・届かない場合は null */
export async function hopBetween(access: DbAccess, from: string, to: string, maxHop: number): Promise<number | null> {
  const res = await access.use().execute<{ hop: number }>(sql`
    ${reachCte(from, maxHop)}
    SELECT r.hop FROM reach r WHERE r.id = ${to}`);
  return res.rows[0]?.hop ?? null;
}

/** 両端がともに ids に含まれる線。source は peer_a（id の小さい方）。並びは source → target */
export async function edgesWithin(access: DbAccess, ids: readonly string[]): Promise<EdgeRow[]> {
  const res = await access.use().execute<EdgeRow>(sql`
    SELECT c.peer_a::text AS source, c.peer_b::text AS target
    FROM connections c
    WHERE c.peer_a = ANY(${uuidArray(ids)}) AND c.peer_b = ANY(${uuidArray(ids)})
    ORDER BY c.peer_a::text COLLATE "C", c.peer_b::text COLLATE "C"`);
  return res.rows;
}

/** x と y の両方と直接つながっている人（x・y 自身は除く）。並びは name → id */
export async function mutualConnections(access: DbAccess, x: string, y: string): Promise<PeerSummary[]> {
  const res = await access.use().execute<PeerSummary>(sql`
    SELECT p.id::text AS id, p.name, p.affiliation, p.subnet
    FROM peers p
    WHERE p.id IN ${neighborsOf(sql`${x}::uuid`)}
      AND p.id IN ${neighborsOf(sql`${y}::uuid`)}
      AND p.id <> ${x} AND p.id <> ${y}
    ORDER BY p.name COLLATE "C", p.id::text COLLATE "C"`);
  return res.rows;
}
