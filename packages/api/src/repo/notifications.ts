// お知らせの書き込みと「返事が要る」の判定（data-model §2.11、ADR 0010）
// 受け取る人ごとに1行。どの種類も、きっかけになった操作と同じトランザクションで作る・既読にする
import { sql, type SQL } from 'drizzle-orm';
import type { GroupRequestStage } from '../db/schema';
import type { Executor } from './executor';

/**
 * お知らせ n（notifications の別名）が、受け取った人の返事を今要しているか（API の actionRequired）。
 * 列に持たず読む時に決める。一覧の actionRequired と、既読にしない判定（POST /notifications/read）で同じ式を使う
 * - group_invitation: 誘いが返事待ち
 * - connection_request: 申請が返事待ち
 * - group_request_proposed / _received: 申請が返事待ちで、段階がお知らせの側と同じで、受け取った人がその側のメンバー（ピアならそのピア）で、その側でまだ賛否をしていない
 */
export const ACTION_REQUIRED: SQL = sql`(CASE n.kind
  WHEN 'group_invitation' THEN EXISTS (
    SELECT 1 FROM group_invitations ai WHERE ai.id = n.invitation_id AND ai.status = 'pending')
  WHEN 'connection_request' THEN EXISTS (
    SELECT 1 FROM connection_requests ac WHERE ac.id = n.connection_request_id AND ac.status = 'pending')
  WHEN 'group_request_proposed' THEN EXISTS (
    SELECT 1 FROM group_connection_requests ar
    WHERE ar.id = n.group_request_id AND ar.status = 'pending' AND ar.stage = 'from'
      AND EXISTS (SELECT 1 FROM peer_group_members am WHERE am.group_id = ar.from_group_id AND am.peer_id = n.recipient_peer_id)
      AND NOT EXISTS (SELECT 1 FROM group_connection_votes av
        WHERE av.request_id = ar.id AND av.side = 'from' AND av.peer_id = n.recipient_peer_id))
  WHEN 'group_request_received' THEN EXISTS (
    SELECT 1 FROM group_connection_requests ar
    WHERE ar.id = n.group_request_id AND ar.status = 'pending' AND ar.stage = 'to'
      AND (ar.to_peer_id = n.recipient_peer_id
        OR EXISTS (SELECT 1 FROM peer_group_members am WHERE am.group_id = ar.to_group_id AND am.peer_id = n.recipient_peer_id))
      AND NOT EXISTS (SELECT 1 FROM group_connection_votes av
        WHERE av.request_id = ar.id AND av.side = 'to' AND av.peer_id = n.recipient_peer_id))
  ELSE false END)`;

/** 側（段階）ごとの「賛否を求める」お知らせの種類 */
export function askKindOf(side: GroupRequestStage): 'group_request_proposed' | 'group_request_received' {
  return side === 'from' ? 'group_request_proposed' : 'group_request_received';
}

/** ピアどうしの申請のお知らせを1件作る（受け取る人・きっかけの人・種類を指定） */
export async function insertConnectionRequestNotice(
  q: Executor,
  n: {
    recipient: string;
    actor: string;
    kind: 'connection_request' | 'connection_request_accepted' | 'connection_request_declined';
    requestId: string;
    /** 省くと今の時刻 */
    createdAt?: SQL;
  },
): Promise<void> {
  await q.execute(sql`
    INSERT INTO notifications (recipient_peer_id, kind, actor_peer_id, connection_request_id, created_at)
    VALUES (${n.recipient}, ${n.kind}, ${n.actor}, ${n.requestId}, ${n.createdAt ?? sql`now()`})`);
}

/** ピアどうしの申請の「届いた」お知らせを既読にする（返事をした・取り消された・自動成立した時） */
export async function markConnectionRequestNoticeRead(q: Executor, requestId: string): Promise<void> {
  await q.execute(sql`
    UPDATE notifications SET read_at = now()
    WHERE connection_request_id = ${requestId} AND kind = 'connection_request' AND read_at IS NULL`);
}

/**
 * 接続の申請の、ある側（段階）の人へ賛否を求めるお知らせを作る。
 * from の側はグループのメンバーから申請した人を除いた全員、to の側はグループのメンバー全員（相手がピアならそのピア）
 */
export async function insertAskNotices(q: Executor, requestId: string, side: GroupRequestStage): Promise<void> {
  const recipients =
    side === 'from'
      ? sql`SELECT m.peer_id FROM peer_group_members m WHERE m.group_id = r.from_group_id AND m.peer_id <> r.requested_by`
      : sql`SELECT m.peer_id FROM peer_group_members m WHERE m.group_id = r.to_group_id
          UNION SELECT r.to_peer_id WHERE r.to_peer_id IS NOT NULL`;
  await q.execute(sql`
    INSERT INTO notifications (recipient_peer_id, kind, actor_peer_id, group_request_id)
    SELECT x.peer_id, ${askKindOf(side)}, r.requested_by, r.id
    FROM group_connection_requests r CROSS JOIN LATERAL (${recipients}) x(peer_id)
    WHERE r.id = ${requestId}`);
}

/**
 * 接続の申請の成立・不成立のお知らせを、両側の関係者のうち決めた人以外へ1件ずつ作る（data-model §2.14 の「関係者」）。
 * 申請する側のメンバー全員（ピアならそのピア）と、段階が to なら相手側のメンバー全員（ピアならそのピア）。重なる人は1件
 */
export async function insertOutcomeNotices(
  q: Executor,
  requestId: string,
  kind: 'group_request_accepted' | 'group_request_declined',
  decidedBy: string,
): Promise<void> {
  await q.execute(sql`
    INSERT INTO notifications (recipient_peer_id, kind, actor_peer_id, group_request_id)
    SELECT DISTINCT x.peer_id, ${kind}, ${decidedBy}::uuid, r.id
    FROM group_connection_requests r
    CROSS JOIN LATERAL (
      SELECT m.peer_id FROM peer_group_members m WHERE m.group_id = r.from_group_id
      UNION SELECT r.from_peer_id
      UNION SELECT m.peer_id FROM peer_group_members m WHERE r.stage = 'to' AND m.group_id = r.to_group_id
      UNION SELECT r.to_peer_id WHERE r.stage = 'to'
    ) x(peer_id)
    WHERE r.id = ${requestId} AND x.peer_id IS NOT NULL AND x.peer_id <> ${decidedBy}::uuid`);
}

/**
 * 接続の申請の、賛否を求めるお知らせを既読にする。recipient を渡すとその人の分だけ、kinds を渡すとその種類だけ。
 * 返事が要らなくなった時（賛否をした・段階が進んだ・申請が終わった）に、その操作と同じトランザクションで呼ぶ
 */
export async function markAskNoticesRead(
  q: Executor,
  requestId: string,
  opts: { recipient?: string; side?: GroupRequestStage } = {},
): Promise<void> {
  const kinds =
    opts.side === undefined
      ? sql`('group_request_proposed', 'group_request_received')`
      : sql`(${askKindOf(opts.side)})`;
  const who = opts.recipient === undefined ? sql`` : sql`AND recipient_peer_id = ${opts.recipient}`;
  await q.execute(sql`
    UPDATE notifications SET read_at = now()
    WHERE group_request_id = ${requestId} AND kind IN ${kinds} AND read_at IS NULL ${who}`);
}
