// ピアグループの読み出し（詳細・メンバー・network の所属。docs/design/network.md §10）
// 並び順は DB の照合順序に依存させないよう COLLATE "C" で決める（network.md §8）
import type { PeerGroupSummary, PendingInvitation, PeerSummary } from '@scb/shared';
import { sql } from 'drizzle-orm';
import type { Executor } from './executor';
import { groupDegreeOf, isoUtc, peerSummaryJson, uuidArray } from './sql-helpers';

/** グループの行と作った人（詳細の interfaces・members・relationToMe 以外） */
export type PeerGroupRow = {
  id: string;
  name: string;
  purpose: string;
  /** ISO 8601 の UTC */
  createdAt: string;
  createdBy: PeerSummary;
};

/** 作った人の要約の列（peers c を JOIN した時） */
const CREATOR = peerSummaryJson('c');

/** グループ1つ。いなければ undefined */
export async function findPeerGroup(q: Executor, id: string): Promise<PeerGroupRow | undefined> {
  const res = await q.execute<PeerGroupRow>(sql`
    SELECT g.id::text AS id, g.name, g.purpose, ${isoUtc(sql`g.created_at`)} AS "createdAt", ${CREATOR} AS "createdBy"
    FROM peer_groups g JOIN peers c ON c.id = g.created_by
    WHERE g.id = ${id}`);
  return res.rows[0];
}

/**
 * グループの行を FOR NO KEY UPDATE でロックし、名前を返す。いなければ undefined。
 * 誘い・承認・辞退は先にこのロックを取る（ロックの順は「グループの行 → 誘いの行」。data-model §2.10）。
 * 接続の申請の操作も同じ行を同じ強さで取る（data-model §2.16）ので、誘い・承認とは順に処理される
 */
export async function lockPeerGroup(q: Executor, id: string): Promise<{ id: string; name: string } | undefined> {
  const res = await q.execute<{ id: string; name: string }>(sql`
    SELECT g.id::text AS id, g.name FROM peer_groups g WHERE g.id = ${id} FOR NO KEY UPDATE`);
  return res.rows[0];
}

/** メンバー（加わった日時の古い順 → name の文字コード順 → id の文字列順） */
export async function membersOf(q: Executor, groupId: string): Promise<PeerSummary[]> {
  const res = await q.execute<PeerSummary>(sql`
    SELECT p.id::text AS id, p.name, p.affiliation, p.subnet
    FROM peer_group_members m JOIN peers p ON p.id = m.peer_id
    WHERE m.group_id = ${groupId}
    ORDER BY m.joined_at, p.name COLLATE "C", p.id::text COLLATE "C"`);
  return res.rows;
}

/** ピアがグループのメンバーか */
export async function isGroupMember(q: Executor, groupId: string, peerId: string): Promise<boolean> {
  const res = await q.execute<{ found: boolean }>(sql`
    SELECT EXISTS (SELECT 1 FROM peer_group_members m WHERE m.group_id = ${groupId} AND m.peer_id = ${peerId}) AS found`);
  return res.rows[0]?.found === true;
}

/** メンバーの人数（読んだ時点） */
export async function memberCountOf(q: Executor, groupId: string): Promise<number> {
  const res = await q.execute<{ count: number }>(sql`
    SELECT count(*)::int AS count FROM peer_group_members m WHERE m.group_id = ${groupId}`);
  return res.rows[0]?.count ?? 0;
}

export type MembershipRow = { group: string; peer: string };

/** ピアの一覧の所属すべて（範囲外のメンバーは含まない）。並びは group の id → peer の id の文字列順（network.md §10.2） */
export async function membershipsOf(q: Executor, peerIds: readonly string[]): Promise<MembershipRow[]> {
  if (peerIds.length === 0) {
    return [];
  }
  const res = await q.execute<MembershipRow>(sql`
    SELECT m.group_id::text AS "group", m.peer_id::text AS peer
    FROM peer_group_members m
    WHERE m.peer_id = ANY(${uuidArray(peerIds)})
    ORDER BY m.group_id::text COLLATE "C", m.peer_id::text COLLATE "C"`);
  return res.rows;
}

export type GroupHeadRow = { id: string; name: string; memberCount: number; degree: number };

/** グループの名前・全体の人数（範囲外のメンバーも数える）・多さ（全体での数）。並びは name の文字コード順 → id の文字列順 */
export async function groupHeads(q: Executor, groupIds: readonly string[]): Promise<GroupHeadRow[]> {
  if (groupIds.length === 0) {
    return [];
  }
  const res = await q.execute<GroupHeadRow>(sql`
    SELECT g.id::text AS id, g.name,
      (SELECT count(*) FROM peer_group_members m WHERE m.group_id = g.id)::int AS "memberCount",
      ${groupDegreeOf(sql`g.id`)} AS degree
    FROM peer_groups g
    WHERE g.id = ANY(${uuidArray(groupIds)})
    ORDER BY g.name COLLATE "C", g.id::text COLLATE "C"`);
  return res.rows;
}

/** ピアとピアグループの接続の行（network の groupConnections） */
export type GroupConnectionRow = { group: string; peer: string };

/** ピアの一覧の、ピアグループとの接続すべて。並びは group の id → peer の id の文字列順（network.md §11.2） */
export async function groupConnectionsOf(q: Executor, peerIds: readonly string[]): Promise<GroupConnectionRow[]> {
  if (peerIds.length === 0) {
    return [];
  }
  const res = await q.execute<GroupConnectionRow>(sql`
    SELECT c.group_id::text AS "group", c.peer_id::text AS peer
    FROM peer_group_connections c
    WHERE c.peer_id = ANY(${uuidArray(peerIds)})
    ORDER BY c.group_id::text COLLATE "C", c.peer_id::text COLLATE "C"`);
  return res.rows;
}

export type GroupPairRow = { source: string; target: string };

/** 両端がともに groupIds にあるピアグループどうしの接続。source は group_a（id の小さい方）。並びは source → target */
export async function groupGroupConnectionsWithin(q: Executor, groupIds: readonly string[]): Promise<GroupPairRow[]> {
  if (groupIds.length === 0) {
    return [];
  }
  const res = await q.execute<GroupPairRow>(sql`
    SELECT c.group_a::text AS source, c.group_b::text AS target
    FROM group_group_connections c
    WHERE c.group_a = ANY(${uuidArray(groupIds)}) AND c.group_b = ANY(${uuidArray(groupIds)})
    ORDER BY c.group_a::text COLLATE "C", c.group_b::text COLLATE "C"`);
  return res.rows;
}

/** ピアがメンバーのグループ（FB2-5。接続しているだけのグループは含めない）。並びは name の文字コード順 → id の文字列順 */
export async function groupsOfPeer(q: Executor, peerId: string): Promise<PeerGroupSummary[]> {
  const res = await q.execute<PeerGroupSummary>(sql`
    SELECT g.id::text AS id, g.name,
      (SELECT count(*) FROM peer_group_members x WHERE x.group_id = g.id)::int AS "memberCount"
    FROM peer_group_members m JOIN peer_groups g ON g.id = m.group_id
    WHERE m.peer_id = ${peerId}
    ORDER BY g.name COLLATE "C", g.id::text COLLATE "C"`);
  return res.rows;
}

/** グループの返事待ちの誘い（FB2-2）。並びは誘った日時の古い順 → id の文字列順 */
export async function pendingInvitationsOf(q: Executor, groupId: string): Promise<PendingInvitation[]> {
  const res = await q.execute<PendingInvitation>(sql`
    SELECT i.id::text AS id, ${peerSummaryJson('pf')} AS "from", ${peerSummaryJson('pt')} AS "to",
      ${isoUtc(sql`i.created_at`)} AS "createdAt"
    FROM group_invitations i
    JOIN peers pf ON pf.id = i.from_peer_id
    JOIN peers pt ON pt.id = i.to_peer_id
    WHERE i.group_id = ${groupId} AND i.status = 'pending'
    ORDER BY i.created_at, i.id::text COLLATE "C"`);
  return res.rows;
}

/** ピアとピアグループが接続しているか（メンバーであることとは別。PG-7） */
export async function isPeerGroupConnected(q: Executor, peerId: string, groupId: string): Promise<boolean> {
  const res = await q.execute<{ found: boolean }>(sql`
    SELECT EXISTS (SELECT 1 FROM peer_group_connections c WHERE c.peer_id = ${peerId} AND c.group_id = ${groupId}) AS found`);
  return res.rows[0]?.found === true;
}
