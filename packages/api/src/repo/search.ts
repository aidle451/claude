// 相手を探すための読み出し（docs/design/network.md §12.5 の (2)〜(10)）。どれも全件・自分が端の行を1回で読み、ピアごと・グループごとに問い合わせない
// 絞り込み・並べ替えはここでせず、domain/search.ts の純関数で行う
import type { PendingGroupRequestToMe, PendingInvitation, PendingRequestToMe } from '@scb/shared';
import { sql } from 'drizzle-orm';
import type { SearchGroupRow, SearchInterfaceRow, SearchMembershipRow, SearchPeerRow } from '../domain/search';
import type { Executor } from './executor';
import { isoUtc, peerSummaryJson, reachCte } from './sql-helpers';

/** (2) 全ピアのプロフィール。サブネットで SQL の段階では絞らない（自分のインターフェースが読めず似ている度が 0 になるため。§12.5） */
export async function allPeerProfiles(q: Executor): Promise<SearchPeerRow[]> {
  const res = await q.execute<SearchPeerRow>(sql`
    SELECT p.id::text AS id, p.name, p.affiliation, p.area, p.bio, p.subnet FROM peers p`);
  return res.rows;
}

/** (3) 全ピアのインターフェース（id と name） */
export async function allPeerInterfaces(q: Executor): Promise<SearchInterfaceRow[]> {
  const res = await q.execute<SearchInterfaceRow>(sql`
    SELECT x.peer_id::text AS "ownerId", i.id::text AS "interfaceId", i.name
    FROM peer_interfaces x JOIN interfaces i ON i.id = x.interface_id`);
  return res.rows;
}

/** (4) 自分から maxHop 以内のピアのホップ数 */
export async function hopsFrom(q: Executor, meId: string, maxHop: number): Promise<Map<string, number>> {
  const res = await q.execute<{ id: string; hop: number }>(sql`
    ${reachCte(meId, maxHop)}
    SELECT r.id::text AS id, r.hop FROM reach r`);
  return new Map(res.rows.map((row) => [row.id, row.hop]));
}

/** (5) 自分が端の返事待ちのピアどうしの申請を、相手の id ごとに自分から見た向きで（2人の間で最大1件） */
export async function pendingPeerRequestsOf(q: Executor, meId: string): Promise<Map<string, PendingRequestToMe>> {
  const res = await q.execute<PendingRequestToMe & { other: string }>(sql`
    SELECT (CASE WHEN r.from_peer_id = ${meId} THEN r.to_peer_id ELSE r.from_peer_id END)::text AS other,
      r.id::text AS id, CASE WHEN r.from_peer_id = ${meId} THEN 'outgoing' ELSE 'incoming' END AS direction,
      r.message, ${isoUtc(sql`r.created_at`)} AS "createdAt"
    FROM connection_requests r
    WHERE r.status = 'pending' AND (r.from_peer_id = ${meId} OR r.to_peer_id = ${meId})`);
  return new Map(res.rows.map(({ other, ...request }) => [other, request]));
}

/** (6) 全ピアグループの id・name・purpose（人数はメンバーの組から数える） */
export async function allGroups(q: Executor): Promise<SearchGroupRow[]> {
  const res = await q.execute<SearchGroupRow>(sql`
    SELECT g.id::text AS id, g.name, g.purpose FROM peer_groups g`);
  return res.rows;
}

/** (7) 全ピアグループのインターフェース（id と name） */
export async function allGroupInterfaces(q: Executor): Promise<SearchInterfaceRow[]> {
  const res = await q.execute<SearchInterfaceRow>(sql`
    SELECT x.group_id::text AS "ownerId", i.id::text AS "interfaceId", i.name
    FROM peer_group_interfaces x JOIN interfaces i ON i.id = x.interface_id`);
  return res.rows;
}

/** 全グループのメンバーの組。人数・自分がメンバーか・サブネットの判定（§12.5 の (6)(8)(11) をまとめた1回） */
export async function allMemberships(q: Executor): Promise<SearchMembershipRow[]> {
  const res = await q.execute<SearchMembershipRow>(sql`
    SELECT m.group_id::text AS "group", m.peer_id::text AS peer FROM peer_group_members m`);
  return res.rows;
}

/** (8) 自分（ピア）と接続しているグループの id */
export async function connectedGroupIdsOf(q: Executor, meId: string): Promise<Set<string>> {
  const res = await q.execute<{ id: string }>(sql`
    SELECT c.group_id::text AS id FROM peer_group_connections c WHERE c.peer_id = ${meId}`);
  return new Set(res.rows.map((row) => row.id));
}

/**
 * (9) 自分（ピア）が端の返事待ちの接続の申請を、相手のグループの id ごとに（2者の間で最大1件。data-model §2.14）。
 * 自分がメンバーのグループとほかのグループの申請は、ピアの端が自分ではないので入らない（§12.1.1）
 */
export async function pendingGroupRequestsOfPeer(
  q: Executor,
  meId: string,
): Promise<Map<string, PendingGroupRequestToMe>> {
  const res = await q.execute<PendingGroupRequestToMe & { groupId: string }>(sql`
    SELECT COALESCE(r.to_group_id, r.from_group_id)::text AS "groupId",
      r.id::text AS id, CASE WHEN r.from_peer_id = ${meId} THEN 'outgoing' ELSE 'incoming' END AS direction,
      r.stage, r.message, ${isoUtc(sql`r.created_at`)} AS "createdAt"
    FROM group_connection_requests r
    WHERE r.status = 'pending' AND (r.from_peer_id = ${meId} OR r.to_peer_id = ${meId})`);
  return new Map(res.rows.map(({ groupId, ...request }) => [groupId, request]));
}

/** (10) 自分あての返事待ちの誘いを、グループの id ごとに（1つのグループから1人へ最大1件） */
export async function pendingInvitationsTo(q: Executor, meId: string): Promise<Map<string, PendingInvitation>> {
  const res = await q.execute<PendingInvitation & { groupId: string }>(sql`
    SELECT i.group_id::text AS "groupId", i.id::text AS id, ${peerSummaryJson('pf')} AS "from",
      ${peerSummaryJson('pt')} AS "to", ${isoUtc(sql`i.created_at`)} AS "createdAt"
    FROM group_invitations i
    JOIN peers pf ON pf.id = i.from_peer_id
    JOIN peers pt ON pt.id = i.to_peer_id
    WHERE i.to_peer_id = ${meId} AND i.status = 'pending'`);
  return new Map(res.rows.map(({ groupId, ...invitation }) => [groupId, invitation]));
}
