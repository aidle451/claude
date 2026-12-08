// ピアグループが関わる接続の申請・賛成・反対・取り消し（POST /group-connection-requests ほか。PG-7、ADR 0009・0010）
// 段階: 申請する側がグループなら from（申請する側の賛否を集める）→ 過半数の賛成で to（相手側の賛否）→ 過半数の賛成で成立。
// どちらの段階でも反対の過半数で不成立。判定は賛否が1人増えた時だけ行い、その時点の側の人数で数える（一度決まったら戻らない）。
// どの操作も、トランザクションの最初に両端の行（ピア・ピアグループ）を id の文字列の小さい方からロックしてから確かめる（data-model §2.16）
import { ERROR_CODE, type GroupConnectionRequest } from '@scb/shared';
import { sql, type SQL } from 'drizzle-orm';
import type { GroupRequestStage, VoteValue } from '../db/schema';
import { judgeVotes, orderedPair } from '../domain/connection-rules';
import type { CreateGroupConnectionRequestInput, EndInput } from '../domain/request-input';
import { isUniqueViolation } from '../error-chain';
import { AppError } from '../errors';
import type { Executor } from '../repo/executor';
import { findGroupRequest } from '../repo/group-requests';
import type { DbAccess } from '../repo/guard';
import { type EndRow, lockEnds } from '../repo/locks';
import { insertAskNotices, insertOutcomeNotices, markAskNoticesRead } from '../repo/notifications';
import { isGroupMember, memberCountOf } from '../repo/peer-groups';

/** 同じ2者の間の返事待ちを1件にする部分ユニーク（data-model §2.14）。ロックをすり抜けた時の最後の守り */
const PENDING_UNIQUE = 'group_connection_requests_pending_uq';

function endRow(end: EndInput): EndRow {
  return { table: end.kind === 'peer' ? 'peers' : 'peer_groups', id: end.id };
}

/** 申請の行（ロックした後に読み直す） */
type RequestRow = {
  fromPeerId: string | null;
  fromGroupId: string | null;
  toPeerId: string | null;
  toGroupId: string | null;
  requestedBy: string;
  status: string;
  stage: GroupRequestStage;
};

async function findRequestRow(q: Executor, id: string): Promise<RequestRow | undefined> {
  const res = await q.execute<RequestRow>(sql`
    SELECT r.from_peer_id::text AS "fromPeerId", r.from_group_id::text AS "fromGroupId",
      r.to_peer_id::text AS "toPeerId", r.to_group_id::text AS "toGroupId",
      r.requested_by::text AS "requestedBy", r.status, r.stage
    FROM group_connection_requests r WHERE r.id = ${id}`);
  return res.rows[0];
}

function endsOf(row: RequestRow): EndRow[] {
  return [
    row.fromGroupId !== null ? { table: 'peer_groups', id: row.fromGroupId } : { table: 'peers', id: row.fromPeerId! },
    row.toGroupId !== null ? { table: 'peer_groups', id: row.toGroupId } : { table: 'peers', id: row.toPeerId! },
  ];
}

/** ある側（段階）の端。from の側は必ずグループ（段階 from は申請する側がグループの時だけ） */
function sideOf(row: RequestRow, side: GroupRequestStage): EndInput {
  const groupId = side === 'from' ? row.fromGroupId : row.toGroupId;
  const peerId = side === 'from' ? row.fromPeerId : row.toPeerId;
  return groupId !== null ? { kind: 'group', id: groupId } : { kind: 'peer', id: peerId! };
}

async function isOnSide(q: Executor, end: EndInput, peerId: string): Promise<boolean> {
  return end.kind === 'peer' ? end.id === peerId : isGroupMember(q, end.id, peerId);
}

async function sideSize(q: Executor, end: EndInput): Promise<number> {
  return end.kind === 'peer' ? 1 : memberCountOf(q, end.id);
}

async function readBack(q: Executor, viewer: string, id: string): Promise<GroupConnectionRequest> {
  const body = await findGroupRequest(q, viewer, id);
  if (body === undefined) {
    throw new Error('書き込んだ接続の申請を読み出せませんでした');
  }
  return body;
}

/** 既に接続しているか（ピア↔グループ、グループ↔グループ） */
async function alreadyConnected(q: Executor, from: EndInput, to: EndInput): Promise<boolean> {
  if (from.kind === 'group' && to.kind === 'group') {
    const [a, b] = orderedPair(from.id, to.id);
    const res = await q.execute(
      sql`SELECT 1 FROM group_group_connections c WHERE c.group_a = ${a} AND c.group_b = ${b}`,
    );
    return res.rows.length > 0;
  }
  const peer = from.kind === 'peer' ? from.id : to.id;
  const group = from.kind === 'group' ? from.id : to.id;
  const res = await q.execute(
    sql`SELECT 1 FROM peer_group_connections c WHERE c.peer_id = ${peer} AND c.group_id = ${group}`,
  );
  return res.rows.length > 0;
}

/** 同じ2者の間の返事待ちの申請があるか（向きを問わない。グループが関わる申請に自動成立は無い） */
async function pendingBetweenEnds(q: Executor, x: string, y: string): Promise<boolean> {
  const res = await q.execute(sql`
    SELECT 1 FROM group_connection_requests r
    WHERE r.status = 'pending'
      AND ((COALESCE(r.from_peer_id, r.from_group_id) = ${x} AND COALESCE(r.to_peer_id, r.to_group_id) = ${y})
        OR (COALESCE(r.from_peer_id, r.from_group_id) = ${y} AND COALESCE(r.to_peer_id, r.to_group_id) = ${x}))`);
  return res.rows.length > 0;
}

/** 成立: 接続の行を作る（ピア↔グループ、またはグループどうしを並べ替えて1行） */
async function insertGroupConnection(q: Executor, row: RequestRow): Promise<void> {
  const from = sideOf(row, 'from');
  const to = sideOf(row, 'to');
  if (from.kind === 'group' && to.kind === 'group') {
    const [a, b] = orderedPair(from.id, to.id);
    await q.execute(sql`INSERT INTO group_group_connections (group_a, group_b) VALUES (${a}, ${b})`);
    return;
  }
  const peer = from.kind === 'peer' ? from.id : to.id;
  const group = from.kind === 'group' ? from.id : to.id;
  await q.execute(sql`INSERT INTO peer_group_connections (peer_id, group_id) VALUES (${peer}, ${group})`);
}

/**
 * 今の段階の側の賛否を数え、過半数なら段階を進める・成立・不成立にする（賛否を1つ入れた直後だけ呼ぶ）。
 * 人数は両端のロックを持ったまま数える（誘いの承認はグループの行のロックを待つので、判定の途中で人数が変わらない）
 */
async function judge(q: Executor, requestId: string, row: RequestRow, decidedBy: string): Promise<void> {
  const side = row.stage;
  const counts = await q.execute<{ approvals: number; rejections: number }>(sql`
    SELECT count(*) FILTER (WHERE v.vote = 'approve')::int AS approvals,
      count(*) FILTER (WHERE v.vote = 'reject')::int AS rejections
    FROM group_connection_votes v WHERE v.request_id = ${requestId} AND v.side = ${side}`);
  const { approvals, rejections } = counts.rows[0]!;
  const size = await sideSize(q, sideOf(row, side));

  // 決め方は純関数に任せ、ここは決まった結果の書き込みだけをする（側で先に分ける。Sprint 3 総合レビュー B5）
  switch (judgeVotes({ side, approvals, rejections, size })) {
    case 'forward':
      await updatePending(q, requestId, sql`stage = 'to'`);
      // 申請する側の賛否はもう要らない。相手側へ届ける
      await markAskNoticesRead(q, requestId, { side: 'from' });
      await insertAskNotices(q, requestId, 'to');
      return;
    case 'accepted':
      await updatePending(q, requestId, sql`status = 'accepted', responded_at = now()`);
      await insertGroupConnection(q, row);
      await insertOutcomeNotices(q, requestId, 'group_request_accepted', decidedBy);
      await markAskNoticesRead(q, requestId);
      return;
    case 'declined':
      await updatePending(q, requestId, sql`status = 'declined', responded_at = now()`);
      await insertOutcomeNotices(q, requestId, 'group_request_declined', decidedBy);
      await markAskNoticesRead(q, requestId);
      return;
    case 'undecided':
      return;
  }
}

/** 返事待ちを条件にした更新。更新した行が0なら先に別の操作で決まっている（最後の守り） */
async function updatePending(q: Executor, requestId: string, set: SQL): Promise<void> {
  const res = await q.execute(sql`
    UPDATE group_connection_requests SET ${set} WHERE id = ${requestId} AND status = 'pending' RETURNING id`);
  if (res.rows.length === 0) {
    throw new AppError(409, ERROR_CODE.REQUEST_NOT_PENDING);
  }
}

/**
 * 申請する。確かめる順序（openapi）: 申請する側のグループの存在 → 自分がそのメンバーか → 相手の存在 → 同じグループ（REQUEST_SELF）
 * → メンバーとそのグループの組（CONNECT_OWN_GROUP）→ 既に接続している → 同じ2者の間の返事待ち → 申請を作る
 */
export async function createGroupConnectionRequest(
  access: DbAccess,
  meId: string,
  input: CreateGroupConnectionRequestInput,
): Promise<GroupConnectionRequest> {
  const from: EndInput =
    input.fromGroupId !== undefined ? { kind: 'group', id: input.fromGroupId } : { kind: 'peer', id: meId };
  const to = input.to;
  try {
    return await access.use().transaction(async (tx) => {
      const found = await lockEnds(tx, [endRow(from), endRow(to)]);
      if (from.kind === 'group') {
        if (!found.has(from.id)) {
          throw new AppError(404, ERROR_CODE.PEER_GROUP_NOT_FOUND);
        }
        if (!(await isGroupMember(tx, from.id, meId))) {
          throw new AppError(403, ERROR_CODE.FORBIDDEN);
        }
      }
      if (!found.has(to.id)) {
        throw new AppError(404, to.kind === 'peer' ? ERROR_CODE.PEER_NOT_FOUND : ERROR_CODE.PEER_GROUP_NOT_FOUND);
      }
      if (from.id === to.id) {
        throw new AppError(409, ERROR_CODE.REQUEST_SELF);
      }
      // メンバーとそのグループの組（ピアの端がグループの端のメンバー）。グループどうしは両方に入っている人がいても申請できる
      const ownGroup =
        (from.kind === 'peer' && to.kind === 'group' && (await isGroupMember(tx, to.id, from.id))) ||
        (from.kind === 'group' && to.kind === 'peer' && (await isGroupMember(tx, from.id, to.id)));
      if (ownGroup) {
        throw new AppError(409, ERROR_CODE.CONNECT_OWN_GROUP);
      }
      if (await alreadyConnected(tx, from, to)) {
        throw new AppError(409, ERROR_CODE.ALREADY_CONNECTED);
      }
      if (await pendingBetweenEnds(tx, from.id, to.id)) {
        throw new AppError(409, ERROR_CODE.REQUEST_ALREADY_PENDING);
      }
      const stage: GroupRequestStage = from.kind === 'group' ? 'from' : 'to';
      const col = (end: EndInput, kind: EndInput['kind']) => (end.kind === kind ? end.id : null);
      const inserted = await tx.execute<{ id: string }>(sql`
        INSERT INTO group_connection_requests (from_peer_id, from_group_id, to_peer_id, to_group_id, requested_by, message, stage)
        VALUES (${col(from, 'peer')}, ${col(from, 'group')}, ${col(to, 'peer')}, ${col(to, 'group')}, ${meId}, ${input.message}, ${stage})
        RETURNING id::text AS id`);
      const id = inserted.rows[0]!.id;
      if (stage === 'to') {
        await insertAskNotices(tx, id, 'to');
        return readBack(tx, meId, id);
      }
      // 申請した人の賛成を、申請と同時に1人と数える。1人のグループならその場で相手に届く
      await tx.execute(sql`
        INSERT INTO group_connection_votes (request_id, side, peer_id, vote) VALUES (${id}, 'from', ${meId}, 'approve')`);
      const size = await memberCountOf(tx, from.id);
      // 申請の時は反対がまだ無いので、結果は「相手へ届ける」か「まだ」だけ
      if (judgeVotes({ side: 'from', approvals: 1, rejections: 0, size }) === 'forward') {
        await tx.execute(sql`UPDATE group_connection_requests SET stage = 'to' WHERE id = ${id}`);
        await insertAskNotices(tx, id, 'to');
      } else {
        await insertAskNotices(tx, id, 'from');
      }
      return readBack(tx, meId, id);
    });
  } catch (err) {
    if (isUniqueViolation(err, PENDING_UNIQUE)) {
      throw new AppError(409, ERROR_CODE.REQUEST_ALREADY_PENDING);
    }
    throw err;
  }
}

/** 申請の行を読み、両端をロックしてから読み直す（ロックの前に読んだ段階・状態は使わない）。無ければ 404 */
async function lockRequest(tx: Executor, requestId: string): Promise<RequestRow> {
  const head = await findRequestRow(tx, requestId);
  if (head === undefined) {
    throw new AppError(404, ERROR_CODE.REQUEST_NOT_FOUND);
  }
  await lockEnds(tx, endsOf(head));
  return (await findRequestRow(tx, requestId))!;
}

/**
 * 賛成・反対。確かめる順序（openapi）: 申請の存在 → 自分が今の段階の側か（終わった申請は終わった時の段階で見る）→ 返事待ちか → 既に賛否をしたか。
 * 賛否を記録し、自分宛のこの側のお知らせを既読にし、過半数を判定する
 */
export async function voteOnGroupRequest(
  access: DbAccess,
  meId: string,
  requestId: string,
  vote: VoteValue,
): Promise<GroupConnectionRequest> {
  return access.use().transaction(async (tx) => {
    const row = await lockRequest(tx, requestId);
    if (!(await isOnSide(tx, sideOf(row, row.stage), meId))) {
      throw new AppError(403, ERROR_CODE.FORBIDDEN);
    }
    if (row.status !== 'pending') {
      throw new AppError(409, ERROR_CODE.REQUEST_NOT_PENDING);
    }
    const voted = await tx.execute(sql`
      SELECT 1 FROM group_connection_votes v WHERE v.request_id = ${requestId} AND v.side = ${row.stage} AND v.peer_id = ${meId}`);
    if (voted.rows.length > 0) {
      throw new AppError(409, ERROR_CODE.ALREADY_VOTED);
    }
    await tx.execute(sql`
      INSERT INTO group_connection_votes (request_id, side, peer_id, vote) VALUES (${requestId}, ${row.stage}, ${meId}, ${vote})`);
    await markAskNoticesRead(tx, requestId, { recipient: meId, side: row.stage });
    await judge(tx, requestId, row, meId);
    return readBack(tx, meId, requestId);
  });
}

/**
 * 取り消し。取り消せるのは申請した人（requested_by）だけ（ADR 0010 ユーザー決定 2）。段階は問わない。
 * 確かめる順序: 申請の存在 → 申請した人か → 返事待ちか。賛否の行は残し、取り消しのお知らせは作らない
 */
export async function cancelGroupRequest(
  access: DbAccess,
  meId: string,
  requestId: string,
): Promise<GroupConnectionRequest> {
  return access.use().transaction(async (tx) => {
    const row = await lockRequest(tx, requestId);
    if (row.requestedBy !== meId) {
      throw new AppError(403, ERROR_CODE.FORBIDDEN);
    }
    await updatePending(tx, requestId, sql`status = 'cancelled', responded_at = now()`);
    await markAskNoticesRead(tx, requestId);
    return readBack(tx, meId, requestId);
  });
}
