// ピアの読み出し（一覧・要約・プロフィール・タグ・未処理の申請数）
// 並び順は DB の照合順序に依存させないよう COLLATE "C"（UTF-8 のバイト順＝コードポイント順）で決める（network.md §8）
import type { PeerSummary, Tag, TagCategory } from '@scb/shared';
import { sql } from 'drizzle-orm';
import type { DbAccess } from './guard';
import { degreeOf, uuidArray } from './sql-helpers';

/** プロフィールと degree（GET /peers/{id} のうち relationToMe とタグ以外） */
export type PeerProfile = PeerSummary & { area: string; bio: string; degree: number };

/** タグ集合の比較（似ている度）に使うため、タグの id も持つ */
export type PeerTagRow = { peerId: string; tagId: string; category: TagCategory; name: string };

export async function listPeers(access: DbAccess): Promise<PeerSummary[]> {
  const res = await access.use().execute<PeerSummary>(sql`
    SELECT p.id::text AS id, p.name, p.affiliation, p.subnet
    FROM peers p
    ORDER BY p.subnet COLLATE "C", p.name COLLATE "C", p.id::text COLLATE "C"`);
  return res.rows;
}

/** ピアの要約。いなければ undefined（ログインの確認とログインで使う。問い合わせは1回） */
export async function findPeerSummary(access: DbAccess, id: string): Promise<PeerSummary | undefined> {
  const res = await access.use().execute<PeerSummary>(sql`
    SELECT p.id::text AS id, p.name, p.affiliation, p.subnet FROM peers p WHERE p.id = ${id}`);
  return res.rows[0];
}

/** 自分宛で pending の申請の件数（自分が送った申請、pending 以外は数えない） */
export async function pendingInboxCount(access: DbAccess, id: string): Promise<number> {
  const res = await access.use().execute<{ count: number }>(sql`
    SELECT count(*)::int AS count FROM connection_requests r
    WHERE r.to_peer_id = ${id} AND r.status = 'pending'`);
  return res.rows[0]?.count ?? 0;
}

export async function findPeerProfile(access: DbAccess, id: string): Promise<PeerProfile | undefined> {
  const res = await access.use().execute<PeerProfile>(sql`
    SELECT p.id::text AS id, p.name, p.affiliation, p.area, p.bio, p.subnet, ${degreeOf(sql`p.id`)} AS degree
    FROM peers p WHERE p.id = ${id}`);
  return res.rows[0];
}

/** 複数のピアのタグをまとめて読む（ピアごとに問い合わせない）。並びは種別 thought → skill → activity、同じ種別は name 順 */
export async function tagsOfPeers(access: DbAccess, ids: readonly string[]): Promise<PeerTagRow[]> {
  if (ids.length === 0) {
    return [];
  }
  const res = await access.use().execute<PeerTagRow>(sql`
    SELECT pt.peer_id::text AS "peerId", t.id::text AS "tagId", t.category, t.name
    FROM peer_tags pt JOIN tags t ON t.id = pt.tag_id
    WHERE pt.peer_id = ANY(${uuidArray(ids)})
    ORDER BY array_position(ARRAY['thought', 'skill', 'activity']::text[], t.category),
      t.name COLLATE "C", t.id::text COLLATE "C"`);
  return res.rows;
}

/** タグの行をピアごとに分ける。応答用のタグ（並びは問い合わせの順のまま）と、似ている度の計算用の id の集合 */
export function groupTags(rows: readonly PeerTagRow[]): Map<string, { tags: Tag[]; ids: Set<string> }> {
  const out = new Map<string, { tags: Tag[]; ids: Set<string> }>();
  for (const row of rows) {
    let entry = out.get(row.peerId);
    if (entry === undefined) {
      entry = { tags: [], ids: new Set() };
      out.set(row.peerId, entry);
    }
    entry.tags.push({ category: row.category, name: row.name });
    entry.ids.add(row.tagId);
  }
  return out;
}
