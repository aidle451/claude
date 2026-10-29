// ピアグループへの誘い・承認・辞退（POST /peer-groups/{id}/invitations・/group-invitations/{id}/accept・/decline。ADR 0009）
// 同時の操作は、グループの行のロック（FOR NO KEY UPDATE）と「status='pending' を条件にした更新」で守る（data-model §2.10）。
// ロックの順はどの処理も「グループの行 → 誘いの行」にそろえる（逆の順で取る処理を作らない。デッドロックを避ける）
import { ERROR_CODE, type GroupInvitation, type InvitationStatus, type PeerSummary } from '@scb/shared';
import { sql } from 'drizzle-orm';
import { isUniqueViolation } from '../error-chain';
import { AppError } from '../errors';
import type { Executor } from '../repo/executor';
import type { DbAccess } from '../repo/guard';
import { isGroupMember, lockPeerGroup, memberCountOf } from '../repo/peer-groups';
import { isoUtc, peerSummaryJson } from '../repo/sql-helpers';

/** 返事待ちの重複を防ぐ部分ユニークの名前（data-model §2.10） */
const PENDING_UNIQUE = 'group_invitations_pending_uq';

type InvitationRow = {
  id: string;
  groupId: string;
  groupName: string;
  from: PeerSummary;
  to: PeerSummary;
  status: InvitationStatus;
  /** ISO 8601 の UTC */
  createdAt: string;
  respondedAt: string | null;
};

/** 誘いを1件、応答に要る形で読む（ロックしない）。いなければ undefined */
async function findInvitation(q: Executor, id: string): Promise<InvitationRow | undefined> {
  const res = await q.execute<InvitationRow>(sql`
    SELECT i.id::text AS id, i.group_id::text AS "groupId", g.name AS "groupName",
      ${peerSummaryJson('pf')} AS "from", ${peerSummaryJson('pt')} AS "to",
      i.status, ${isoUtc(sql`i.created_at`)} AS "createdAt", ${isoUtc(sql`i.responded_at`)} AS "respondedAt"
    FROM group_invitations i
    JOIN peer_groups g ON g.id = i.group_id
    JOIN peers pf ON pf.id = i.from_peer_id
    JOIN peers pt ON pt.id = i.to_peer_id
    WHERE i.id = ${id}`);
  return res.rows[0];
}

/** 応答の形にする。memberCount は読んだ時点の人数（承認なら加わった後） */
async function toResponse(q: Executor, row: InvitationRow): Promise<GroupInvitation> {
  return {
    id: row.id,
    group: { id: row.groupId, name: row.groupName, memberCount: await memberCountOf(q, row.groupId) },
    from: row.from,
    to: row.to,
    status: row.status,
    createdAt: row.createdAt,
    respondedAt: row.respondedAt,
  };
}

/**
 * ピアとこのグループの間に、返事待ちの接続の申請があるか（ピアが申請する側でも相手でもよい。段階は問わない。ADR 0010）。
 * あればそのピアはこのグループのメンバーになれない（自分あての・自分が出した申請に賛否をして「メンバーかつ接続」になるのを防ぐ）。
 * 接続の申請の作成・賛否・取り消しはこのグループの行を必ずロックするので、グループの行のロックを持ったまま呼べば、確かめの後に変わらない
 */
async function hasPendingRequestWithGroup(q: Executor, groupId: string, peerId: string): Promise<boolean> {
  const res = await q.execute(sql`
    SELECT 1 FROM group_connection_requests r
    WHERE r.status = 'pending'
      AND ((r.from_group_id = ${groupId} AND r.to_peer_id = ${peerId}) OR (r.to_group_id = ${groupId} AND r.from_peer_id = ${peerId}))`);
  return res.rows.length > 0;
}

/**
 * 加わった人へ、このグループの側で返事待ちの接続の申請のお知らせを作る（ADR 0010 ユーザー決定 4、data-model §2.10）。
 * 段階 from でこのグループが申請する側 → proposed、段階 to でこのグループが相手側 → received。きっかけの人は申請した人。
 * グループの行のロックを持ったまま呼ぶ（申請の段階・状態がこの間に変わらない）
 */
async function noticeJoinerOfPendingRequests(q: Executor, groupId: string, peerId: string): Promise<void> {
  await q.execute(sql`
    INSERT INTO notifications (recipient_peer_id, kind, actor_peer_id, group_request_id)
    SELECT ${peerId}::uuid, CASE WHEN r.stage = 'from' THEN 'group_request_proposed' ELSE 'group_request_received' END,
      r.requested_by, r.id
    FROM group_connection_requests r
    WHERE r.status = 'pending'
      AND ((r.stage = 'from' AND r.from_group_id = ${groupId}) OR (r.stage = 'to' AND r.to_group_id = ${groupId}))`);
}

/**
 * 誘う。確かめる順序（openapi）: グループの存在 → 自分がメンバーか → 相手の存在 → 相手が自分 → 相手が既にメンバー → 返事待ちの重複
 * → 相手とこのグループの間の返事待ちの接続の申請（Sprint 3）。
 * グループの行のロックを持ったまま確かめと insert を行い、承認と重なってもメンバーに返事待ちの誘いを残さない（ADR 0009）
 */
export async function createInvitation(
  access: DbAccess,
  meId: string,
  groupId: string,
  peerId: string,
): Promise<GroupInvitation> {
  try {
    return await access.use().transaction(async (tx) => {
      if ((await lockPeerGroup(tx, groupId)) === undefined) {
        throw new AppError(404, ERROR_CODE.PEER_GROUP_NOT_FOUND);
      }
      if (!(await isGroupMember(tx, groupId, meId))) {
        throw new AppError(403, ERROR_CODE.FORBIDDEN);
      }
      const target = await tx.execute(sql`SELECT 1 FROM peers p WHERE p.id = ${peerId}`);
      if (target.rows.length === 0) {
        throw new AppError(404, ERROR_CODE.PEER_NOT_FOUND);
      }
      if (peerId === meId) {
        throw new AppError(409, ERROR_CODE.INVITE_SELF);
      }
      if (await isGroupMember(tx, groupId, peerId)) {
        throw new AppError(409, ERROR_CODE.ALREADY_GROUP_MEMBER);
      }
      const pending = await tx.execute(sql`
        SELECT 1 FROM group_invitations i
        WHERE i.group_id = ${groupId} AND i.to_peer_id = ${peerId} AND i.status = 'pending'`);
      if (pending.rows.length > 0) {
        throw new AppError(409, ERROR_CODE.INVITATION_ALREADY_PENDING);
      }
      if (await hasPendingRequestWithGroup(tx, groupId, peerId)) {
        throw new AppError(409, ERROR_CODE.PENDING_REQUEST_WITH_GROUP);
      }
      const inserted = await tx.execute<{ id: string }>(sql`
        INSERT INTO group_invitations (group_id, from_peer_id, to_peer_id) VALUES (${groupId}, ${meId}, ${peerId})
        RETURNING id::text AS id`);
      const invitationId = inserted.rows[0]!.id;
      // お知らせの group・actor は誘いの行から作る（data-model §2.11 の不変条件）
      await tx.execute(sql`
        INSERT INTO notifications (recipient_peer_id, kind, group_id, actor_peer_id, invitation_id, created_at)
        SELECT i.to_peer_id, 'group_invitation', i.group_id, i.from_peer_id, i.id, i.created_at
        FROM group_invitations i WHERE i.id = ${invitationId}`);
      return toResponse(tx, (await findInvitation(tx, invitationId))!);
    });
  } catch (err) {
    if (isUniqueViolation(err, PENDING_UNIQUE)) {
      throw new AppError(409, ERROR_CODE.INVITATION_ALREADY_PENDING);
    }
    throw err;
  }
}

/**
 * 承認・辞退。確かめる順序（openapi）: 誘いの存在 → 自分宛か → 返事待ちか →（承認だけ）自分とこのグループの間の返事待ちの接続の申請。
 * 誘いの行をロックなしで読んで group_id を得てから、グループの行をロックし、status='pending' を条件に更新する
 * （更新した行が0なら、先に返事が確定している。同時の承認と辞退も片方だけが成功する）。
 * 同じトランザクションで、誘いのお知らせを既読にし、誘った人へ結果のお知らせを作り（FB2-3）、
 * 加わった人へこのグループの側の返事待ちの接続の申請のお知らせを作る（PG-7）。409 の時はトランザクションを戻し、何も変えない
 */
export async function respondToInvitation(
  access: DbAccess,
  meId: string,
  invitationId: string,
  action: 'accept' | 'decline',
): Promise<GroupInvitation> {
  return access.use().transaction(async (tx) => {
    const found = await findInvitation(tx, invitationId);
    if (found === undefined) {
      throw new AppError(404, ERROR_CODE.INVITATION_NOT_FOUND);
    }
    // 誘った人も含め、自分宛でなければ返事できない
    if (found.to.id !== meId) {
      throw new AppError(403, ERROR_CODE.FORBIDDEN);
    }
    await lockPeerGroup(tx, found.groupId);
    const status: InvitationStatus = action === 'accept' ? 'accepted' : 'declined';
    const updated = await tx.execute(sql`
      UPDATE group_invitations SET status = ${status}, responded_at = now()
      WHERE id = ${invitationId} AND status = 'pending'
      RETURNING id`);
    if (updated.rows.length === 0) {
      throw new AppError(409, ERROR_CODE.INVITATION_NOT_PENDING);
    }
    let joined = false;
    if (action === 'accept') {
      if (await hasPendingRequestWithGroup(tx, found.groupId, meId)) {
        throw new AppError(409, ERROR_CODE.PENDING_REQUEST_WITH_GROUP);
      }
      // 既にメンバーなら何もしない（ロックがあるので通常は起きないが、主キーの違反で 500 にしない）
      const inserted = await tx.execute(sql`
        INSERT INTO peer_group_members (group_id, peer_id) VALUES (${found.groupId}, ${meId})
        ON CONFLICT DO NOTHING RETURNING peer_id`);
      joined = inserted.rows.length > 0;
    }
    await tx.execute(sql`
      UPDATE notifications SET read_at = now()
      WHERE invitation_id = ${invitationId} AND kind = 'group_invitation' AND read_at IS NULL`);
    // 誘った本人へ結果を知らせる（group・actor は誘いの行から作る。data-model §2.11 の不変条件）
    await tx.execute(sql`
      INSERT INTO notifications (recipient_peer_id, kind, group_id, actor_peer_id, invitation_id)
      SELECT i.from_peer_id, ${action === 'accept' ? 'group_invitation_accepted' : 'group_invitation_declined'},
        i.group_id, i.to_peer_id, i.id
      FROM group_invitations i WHERE i.id = ${invitationId}`);
    if (joined) {
      await noticeJoinerOfPendingRequests(tx, found.groupId, meId);
    }
    return toResponse(tx, (await findInvitation(tx, invitationId))!);
  });
}
