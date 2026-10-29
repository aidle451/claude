// ピアグループが関わる接続の申請の読み出し（openapi の GroupConnectionRequest。data-model §2.14・§2.15、network.md §11.4）
// 応答の形は API の応答・グループの詳細・お知らせの groupRequest で同じ。votes は「読む人」から見た形
import type { GroupConnectionRequest } from '@scb/shared';
import { sql, type SQL } from 'drizzle-orm';
import type { GroupRequestStage } from '../db/schema';
import type { Executor } from './executor';
import { isoUtc, peerSummaryJson } from './sql-helpers';

/** グループの要約（PeerGroupSummary）の JSON。memberCount は読んだ時点の人数 */
function groupSummaryJson(id: SQL): SQL {
  return sql`(SELECT json_build_object('id', g.id::text, 'name', g.name,
      'memberCount', (SELECT count(*) FROM peer_group_members m WHERE m.group_id = g.id)::int)
    FROM peer_groups g WHERE g.id = ${id})`;
}

/** ピアの要約（PeerSummary）の JSON */
function peerJson(id: SQL): SQL {
  return sql`(SELECT ${peerSummaryJson('p')} FROM peers p WHERE p.id = ${id})`;
}

/** 接続の端（ConnectionEnd）の JSON。ピアかグループのどちらか一方の列に値がある */
function endJson(peerId: SQL, groupId: SQL): SQL {
  return sql`CASE WHEN ${peerId} IS NOT NULL
    THEN json_build_object('kind', 'peer', 'peer', ${peerJson(peerId)})
    ELSE json_build_object('kind', 'group', 'group', ${groupSummaryJson(groupId)}) END`;
}

/** 読んだ申請の行。body は応答の形、canVote と stage はお知らせの actionRequired にも使う */
export type GroupRequestRow = { id: string; body: GroupConnectionRequest; canVote: boolean; stage: GroupRequestStage };

/**
 * 申請の行を、viewer から見た応答の形で読む副問い合わせ（group_connection_requests の別名は r）。where で絞る。
 * お知らせの一覧では LATERAL で n.group_request_id に結び付けて使うため、where は外の別名を参照してよい。
 * 今の段階（stage。終わった申請は終わった時の段階）の側について、人数・賛否の数・自分の賛否・今賛否できるかを都度数える（保存しない）
 */
export function groupRequestRows(viewer: string, where: SQL): SQL {
  return sql`
    SELECT r.id::text AS id, r.stage, s.can_vote AS "canVote",
      json_build_object(
        'id', r.id::text,
        'from', ${endJson(sql`r.from_peer_id`, sql`r.from_group_id`)},
        'to', ${endJson(sql`r.to_peer_id`, sql`r.to_group_id`)},
        'requestedBy', ${peerJson(sql`r.requested_by`)},
        'message', r.message,
        'status', r.status,
        'stage', r.stage,
        'votes', json_build_object(
          'side', r.stage,
          'memberCount', s.member_count,
          'majority', s.member_count / 2 + 1,
          'approvals', s.approvals,
          'rejections', s.rejections,
          'myVote', s.my_vote,
          'canVote', s.can_vote),
        'createdAt', ${isoUtc(sql`r.created_at`)},
        'respondedAt', ${isoUtc(sql`r.responded_at`)}
      ) AS body
    FROM group_connection_requests r
    CROSS JOIN LATERAL (
      SELECT CASE WHEN r.stage = 'from' THEN r.from_group_id ELSE r.to_group_id END AS side_group,
        CASE WHEN r.stage = 'from' THEN r.from_peer_id ELSE r.to_peer_id END AS side_peer
    ) e
    CROSS JOIN LATERAL (
      SELECT v.*, (r.status = 'pending' AND v.is_side_member AND v.my_vote IS NULL) AS can_vote
      FROM (
        SELECT
          CASE WHEN e.side_group IS NULL THEN 1
            ELSE (SELECT count(*) FROM peer_group_members m WHERE m.group_id = e.side_group)::int END AS member_count,
          (SELECT count(*) FROM group_connection_votes x
            WHERE x.request_id = r.id AND x.side = r.stage AND x.vote = 'approve')::int AS approvals,
          (SELECT count(*) FROM group_connection_votes x
            WHERE x.request_id = r.id AND x.side = r.stage AND x.vote = 'reject')::int AS rejections,
          (SELECT x.vote FROM group_connection_votes x
            WHERE x.request_id = r.id AND x.side = r.stage AND x.peer_id = ${viewer}::uuid) AS my_vote,
          CASE WHEN e.side_group IS NULL THEN e.side_peer = ${viewer}::uuid
            ELSE EXISTS (SELECT 1 FROM peer_group_members m WHERE m.group_id = e.side_group AND m.peer_id = ${viewer}::uuid)
          END AS is_side_member
      ) v
    ) s
    WHERE ${where}`;
}

/** 申請1件を viewer から見た形で読む。無ければ undefined */
export async function findGroupRequest(
  q: Executor,
  viewer: string,
  id: string,
): Promise<GroupConnectionRequest | undefined> {
  const res = await q.execute<GroupRequestRow>(groupRequestRows(viewer, sql`r.id = ${id}`));
  return res.rows[0]?.body;
}

/** グループが申請する側または相手の、返事待ちの申請（グループの詳細の connectionRequests）。並びは申請の新しい順 → id の文字列順 */
export async function pendingGroupRequestsOf(
  q: Executor,
  viewer: string,
  groupId: string,
): Promise<GroupConnectionRequest[]> {
  const res = await q.execute<GroupRequestRow>(sql`
    ${groupRequestRows(viewer, sql`r.status = 'pending' AND (r.from_group_id = ${groupId} OR r.to_group_id = ${groupId})`)}
    ORDER BY r.created_at DESC, r.id::text COLLATE "C"`);
  return res.rows.map((row) => row.body);
}
