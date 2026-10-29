// ピアどうしのつながりの申請・承認・辞退・取り消し（POST /connection-requests ほか。S3-1〜S3-3、ADR 0010、data-model §2.4）
// どの操作も、トランザクションの最初に2人のピアの行を id の小さい方からロックしてから確かめる（data-model §2.16）。
// 同じ2人の間の操作は順に処理されるので、ほぼ同時の相互の申請は後に処理された方が相手の返事待ちを読んで自動成立になる
import { ERROR_CODE, type ConnectionRequest } from '@scb/shared';
import { sql } from 'drizzle-orm';
import type { CreateConnectionRequestInput } from '../domain/request-input';
import { isUniqueViolation } from '../error-chain';
import { AppError } from '../errors';
import {
  areConnected,
  findConnectionRequest,
  findRequestEnds,
  insertConnection,
  pendingBetween,
} from '../repo/connection-requests';
import type { Executor } from '../repo/executor';
import type { DbAccess } from '../repo/guard';
import { lockEnds } from '../repo/locks';
import { insertConnectionRequestNotice, markConnectionRequestNoticeRead } from '../repo/notifications';

/** 2人の間の返事待ちを1件にする部分ユニーク（data-model §2.4）。ロックをすり抜けた時の最後の守り */
const PENDING_UNIQUE = 'connection_requests_pending_uq';

async function readBack(q: Executor, id: string): Promise<ConnectionRequest> {
  const row = await findConnectionRequest(q, id);
  if (row === undefined) {
    throw new Error('書き込んだ申請を読み出せませんでした');
  }
  return row;
}

/**
 * 相手の返事待ちの申請（theirs）と新しい申請の両方を accepted にして、つながりを作る（相互の申請の自動成立）。
 * respondedAt は同じトランザクションの now() で、2つとも同じ時刻になる。新しい申請にはお知らせを作らない
 */
async function autoAccept(tx: Executor, meId: string, theirs: { id: string; fromPeerId: string }, message: string) {
  await tx.execute(sql`
    UPDATE connection_requests SET status = 'accepted', responded_at = now()
    WHERE id = ${theirs.id} AND status = 'pending'`);
  const inserted = await tx.execute<{ id: string }>(sql`
    INSERT INTO connection_requests (from_peer_id, to_peer_id, message, status, responded_at)
    VALUES (${meId}, ${theirs.fromPeerId}, ${message}, 'accepted', now())
    RETURNING id::text AS id`);
  await insertConnection(tx, meId, theirs.fromPeerId);
  await markConnectionRequestNoticeRead(tx, theirs.id);
  await insertConnectionRequestNotice(tx, {
    recipient: theirs.fromPeerId,
    actor: meId,
    kind: 'connection_request_accepted',
    requestId: theirs.id,
  });
  return inserted.rows[0]!.id;
}

/**
 * 申請する。確かめる順序（openapi）: 相手の存在 → 相手が自分 → 既につながっている → 自分からの返事待ち → 相手からの返事待ち（自動成立）。
 * 申請を作った時は同じトランザクションで相手へ connection_request のお知らせを作る
 */
export async function createConnectionRequest(
  access: DbAccess,
  meId: string,
  input: CreateConnectionRequestInput,
): Promise<ConnectionRequest> {
  const toId = input.toPeerId;
  try {
    return await access.use().transaction(async (tx) => {
      const found = await lockEnds(tx, [
        { table: 'peers', id: meId },
        { table: 'peers', id: toId },
      ]);
      if (!found.has(toId)) {
        throw new AppError(404, ERROR_CODE.PEER_NOT_FOUND);
      }
      if (toId === meId) {
        throw new AppError(409, ERROR_CODE.REQUEST_SELF);
      }
      if (await areConnected(tx, meId, toId)) {
        throw new AppError(409, ERROR_CODE.ALREADY_CONNECTED);
      }
      const pending = await pendingBetween(tx, meId, toId);
      if (pending !== undefined && pending.fromPeerId === meId) {
        throw new AppError(409, ERROR_CODE.REQUEST_ALREADY_PENDING);
      }
      if (pending !== undefined) {
        return readBack(tx, await autoAccept(tx, meId, pending, input.message));
      }
      const inserted = await tx.execute<{ id: string }>(sql`
        INSERT INTO connection_requests (from_peer_id, to_peer_id, message) VALUES (${meId}, ${toId}, ${input.message})
        RETURNING id::text AS id`);
      const id = inserted.rows[0]!.id;
      await insertConnectionRequestNotice(tx, {
        recipient: toId,
        actor: meId,
        kind: 'connection_request',
        requestId: id,
      });
      return readBack(tx, id);
    });
  } catch (err) {
    if (isUniqueViolation(err, PENDING_UNIQUE)) {
      throw new AppError(409, ERROR_CODE.REQUEST_ALREADY_PENDING);
    }
    throw err;
  }
}

export type ConnectionRequestAction = 'accept' | 'decline' | 'cancel';

const STATUS_OF = { accept: 'accepted', decline: 'declined', cancel: 'cancelled' } as const;

/**
 * 承認・辞退・取り消し。確かめる順序（openapi）: 申請の存在 → 権限（承認・辞退は受け取った人、取り消しは送った人）→ 返事待ちか。
 * 申請の両端は変わらないので、ロックの前に読んだ行で権限を確かめてよい（data-model §2.4）。
 * 状態は「status='pending' を条件にした更新」で確かめ、更新した行が0なら先に別の返事が確定している
 */
export async function respondToConnectionRequest(
  access: DbAccess,
  meId: string,
  requestId: string,
  action: ConnectionRequestAction,
): Promise<ConnectionRequest> {
  return access.use().transaction(async (tx) => {
    const ends = await findRequestEnds(tx, requestId);
    if (ends === undefined) {
      throw new AppError(404, ERROR_CODE.REQUEST_NOT_FOUND);
    }
    const allowed = action === 'cancel' ? ends.fromPeerId : ends.toPeerId;
    if (allowed !== meId) {
      throw new AppError(403, ERROR_CODE.FORBIDDEN);
    }
    await lockEnds(tx, [
      { table: 'peers', id: ends.fromPeerId },
      { table: 'peers', id: ends.toPeerId },
    ]);
    const updated = await tx.execute(sql`
      UPDATE connection_requests SET status = ${STATUS_OF[action]}, responded_at = now()
      WHERE id = ${requestId} AND status = 'pending'
      RETURNING id`);
    if (updated.rows.length === 0) {
      throw new AppError(409, ERROR_CODE.REQUEST_NOT_PENDING);
    }
    if (action === 'accept') {
      await insertConnection(tx, ends.fromPeerId, ends.toPeerId);
    }
    // 返事が要らなくなったので、受け取った人の「届いた」お知らせを既読にする（取り消しのお知らせは作らない）
    await markConnectionRequestNoticeRead(tx, requestId);
    if (action !== 'cancel') {
      await insertConnectionRequestNotice(tx, {
        recipient: ends.fromPeerId,
        actor: meId,
        kind: action === 'accept' ? 'connection_request_accepted' : 'connection_request_declined',
        requestId,
      });
    }
    return readBack(tx, requestId);
  });
}
