// 自分宛のお知らせの一覧と既読（GET /notifications・POST /notifications/read。ADR 0009・0010、data-model §2.11）
// お知らせは種類ごとに形が違う（openapi の Notification の oneOf）。参照先の中身・actionRequired は読んだ時点の値
import type {
  ConnectionRequestRef,
  GroupConnectionRequest,
  InvitationRef,
  Notification,
  NotificationList,
  PeerGroupSummary,
  PeerSummary,
} from '@scb/shared';
import { sql } from 'drizzle-orm';
import type { NotificationKind } from '../db/schema';
import { groupRequestRows } from '../repo/group-requests';
import type { DbAccess } from '../repo/guard';
import { ACTION_REQUIRED } from '../repo/notifications';
import { unreadNotificationCount } from '../repo/peers';
import { isoUtc, peerSummaryJson, uuidArray } from '../repo/sql-helpers';

/** 1行で読んだお知らせ。種類に関係する参照だけが値を持ち、ほかは null */
type NoticeRow = {
  id: string;
  kind: NotificationKind;
  createdAt: string;
  read: boolean;
  actionRequired: boolean;
  actor: PeerSummary;
  group: PeerGroupSummary | null;
  invitation: InvitationRef | null;
  request: ConnectionRequestRef | null;
  groupRequest: GroupConnectionRequest | null;
};

/** 種類ごとの形にする（その種類の形に無い項目は出さない） */
function toNotification(row: NoticeRow): Notification {
  const { id, createdAt, read, actionRequired, actor } = row;
  const head = { id, createdAt, read, actionRequired, actor };
  switch (row.kind) {
    case 'group_created':
      return { ...head, kind: row.kind, group: row.group! };
    case 'group_invitation':
    case 'group_invitation_accepted':
    case 'group_invitation_declined':
      return { ...head, kind: row.kind, group: row.group!, invitation: row.invitation! };
    case 'connection_request':
    case 'connection_request_accepted':
    case 'connection_request_declined':
      return { ...head, kind: row.kind, request: row.request! };
    default:
      return { ...head, kind: row.kind, groupRequest: row.groupRequest! };
  }
}

/**
 * 一覧（件数の上限・ページングなし。ADR 0009）。並びは createdAt の新しい順、同じなら id の文字列の昇順。
 * 問い合わせは1回（お知らせごとに問い合わせない）。接続の申請は自分から見た形（votes.myVote・canVote）
 */
export async function listNotifications(access: DbAccess, meId: string): Promise<NotificationList> {
  const res = await access.use().execute<NoticeRow>(sql`
    SELECT n.id::text AS id, n.kind, ${isoUtc(sql`n.created_at`)} AS "createdAt", (n.read_at IS NOT NULL) AS read,
      ${ACTION_REQUIRED} AS "actionRequired",
      ${peerSummaryJson('a')} AS actor,
      CASE WHEN g.id IS NULL THEN NULL ELSE json_build_object('id', g.id::text, 'name', g.name,
        'memberCount', (SELECT count(*) FROM peer_group_members m WHERE m.group_id = g.id)::int) END AS "group",
      CASE WHEN i.id IS NULL THEN NULL ELSE json_build_object('id', i.id::text, 'status', i.status) END AS invitation,
      CASE WHEN cr.id IS NULL THEN NULL
        ELSE json_build_object('id', cr.id::text, 'status', cr.status, 'message', cr.message) END AS request,
      gr.body AS "groupRequest"
    FROM notifications n
    JOIN peers a ON a.id = n.actor_peer_id
    LEFT JOIN peer_groups g ON g.id = n.group_id
    LEFT JOIN group_invitations i ON i.id = n.invitation_id
    LEFT JOIN connection_requests cr ON cr.id = n.connection_request_id
    LEFT JOIN LATERAL (${groupRequestRows(meId, sql`r.id = n.group_request_id`)}) gr ON true
    WHERE n.recipient_peer_id = ${meId}
    ORDER BY n.created_at DESC, n.id::text COLLATE "C"`);
  const notifications = res.rows.map(toNotification);
  // 未読の件数は一覧と同じ読み取りから数える（別に数えると、間に届いたお知らせで食い違うため）
  return { notifications, unreadCount: notifications.filter((n) => !n.read).length };
}

/**
 * 自分宛のお知らせのうち ids のものを既読にし、既読にした後の未読の件数を返す。
 * 他のピア宛・存在しない id・既読のもの、返事が要るもの（actionRequired。ADR 0010）は無視する（何度呼んでも同じ結果）
 */
export async function markNotificationsRead(access: DbAccess, meId: string, ids: readonly string[]): Promise<number> {
  await access.use().execute(sql`
    UPDATE notifications AS n SET read_at = now()
    WHERE n.recipient_peer_id = ${meId} AND n.id = ANY(${uuidArray(ids)}) AND n.read_at IS NULL
      AND NOT ${ACTION_REQUIRED}`);
  return unreadNotificationCount(access, meId);
}
