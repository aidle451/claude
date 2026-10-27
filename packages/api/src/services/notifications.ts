// 自分宛のお知らせの一覧と既読（GET /notifications・POST /notifications/read。ADR 0009、data-model §2.11）
import type { Notification, NotificationList } from '@scb/shared';
import { sql } from 'drizzle-orm';
import type { DbAccess } from '../repo/guard';
import { unreadNotificationCount } from '../repo/peers';
import { isoUtc, peerSummaryJson, uuidArray } from '../repo/sql-helpers';

/**
 * 一覧（件数の上限・ページングなし。ADR 0009）。並びは createdAt の新しい順、同じなら id の文字列の昇順。
 * group.memberCount と invitation.status は読んだ時点の値。問い合わせは1回（お知らせごとに問い合わせない）
 */
export async function listNotifications(access: DbAccess, meId: string): Promise<NotificationList> {
  const res = await access.use().execute<Notification>(sql`
    SELECT n.id::text AS id, n.kind, ${isoUtc(sql`n.created_at`)} AS "createdAt", (n.read_at IS NOT NULL) AS read,
      json_build_object('id', g.id::text, 'name', g.name,
        'memberCount', (SELECT count(*) FROM peer_group_members m WHERE m.group_id = g.id)) AS "group",
      ${peerSummaryJson('a')} AS actor,
      CASE WHEN i.id IS NULL THEN NULL ELSE json_build_object('id', i.id::text, 'status', i.status) END AS invitation
    FROM notifications n
    JOIN peer_groups g ON g.id = n.group_id
    JOIN peers a ON a.id = n.actor_peer_id
    LEFT JOIN group_invitations i ON i.id = n.invitation_id
    WHERE n.recipient_peer_id = ${meId}
    ORDER BY n.created_at DESC, n.id::text COLLATE "C"`);
  const notifications = res.rows;
  // 未読の件数は一覧と同じ読み取りから数える（別に数えると、間に届いたお知らせで食い違うため）
  return { notifications, unreadCount: notifications.filter((n) => !n.read).length };
}

/**
 * 自分宛のお知らせのうち ids のものを既読にし、既読にした後の未読の件数を返す。
 * 他のピア宛・存在しない id・既読のものは無視する（他人のお知らせの状態は変えない。何度呼んでも同じ結果）
 */
export async function markNotificationsRead(access: DbAccess, meId: string, ids: readonly string[]): Promise<number> {
  await access.use().execute(sql`
    UPDATE notifications SET read_at = now()
    WHERE recipient_peer_id = ${meId} AND id = ANY(${uuidArray(ids)}) AND read_at IS NULL`);
  return unreadNotificationCount(access, meId);
}
