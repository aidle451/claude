// ピアどうしの申請の読み出し（openapi の ConnectionRequest・PendingRequestToMe。data-model §2.4、network.md §11.3）
import type { ConnectionRequest, PendingRequestToMe } from '@scb/shared';
import { sql } from 'drizzle-orm';
import { orderedPair } from '../domain/connection-rules';
import type { Executor } from './executor';
import { isoUtc, peerSummaryJson } from './sql-helpers';

/** 申請1件を応答の形で読む。無ければ undefined */
export async function findConnectionRequest(q: Executor, id: string): Promise<ConnectionRequest | undefined> {
  const res = await q.execute<ConnectionRequest>(sql`
    SELECT r.id::text AS id, ${peerSummaryJson('pf')} AS "from", ${peerSummaryJson('pt')} AS "to", r.message, r.status,
      ${isoUtc(sql`r.created_at`)} AS "createdAt", ${isoUtc(sql`r.responded_at`)} AS "respondedAt"
    FROM connection_requests r
    JOIN peers pf ON pf.id = r.from_peer_id
    JOIN peers pt ON pt.id = r.to_peer_id
    WHERE r.id = ${id}`);
  return res.rows[0];
}

export type RequestEnds = { fromPeerId: string; toPeerId: string };

/** 申請の両端だけを読む（ロックしない。ロックする行を決めるため）。無ければ undefined */
export async function findRequestEnds(q: Executor, id: string): Promise<RequestEnds | undefined> {
  const res = await q.execute<RequestEnds>(sql`
    SELECT r.from_peer_id::text AS "fromPeerId", r.to_peer_id::text AS "toPeerId"
    FROM connection_requests r WHERE r.id = ${id}`);
  return res.rows[0];
}

/** 2人の間の返事待ちの申請（向きを問わず最大1件。data-model §2.4 の部分ユニーク）。無ければ undefined */
export async function pendingBetween(
  q: Executor,
  x: string,
  y: string,
): Promise<(RequestEnds & { id: string }) | undefined> {
  const res = await q.execute<RequestEnds & { id: string }>(sql`
    SELECT r.id::text AS id, r.from_peer_id::text AS "fromPeerId", r.to_peer_id::text AS "toPeerId"
    FROM connection_requests r
    WHERE r.status = 'pending'
      AND ((r.from_peer_id = ${x} AND r.to_peer_id = ${y}) OR (r.from_peer_id = ${y} AND r.to_peer_id = ${x}))`);
  return res.rows[0];
}

/** 自分（me）とあるピアの間の返事待ちの申請を、自分から見た向きで返す（GET /peers/{id} の relationToMe.pendingRequest） */
export async function pendingRequestToMe(q: Executor, me: string, other: string): Promise<PendingRequestToMe | null> {
  if (me === other) {
    return null;
  }
  const res = await q.execute<PendingRequestToMe>(sql`
    SELECT r.id::text AS id, CASE WHEN r.from_peer_id = ${me} THEN 'outgoing' ELSE 'incoming' END AS direction,
      r.message, ${isoUtc(sql`r.created_at`)} AS "createdAt"
    FROM connection_requests r
    WHERE r.status = 'pending'
      AND ((r.from_peer_id = ${me} AND r.to_peer_id = ${other}) OR (r.from_peer_id = ${other} AND r.to_peer_id = ${me}))`);
  return res.rows[0] ?? null;
}

/** 2人がつながっているか（connections は peer_a < peer_b で1行） */
export async function areConnected(q: Executor, x: string, y: string): Promise<boolean> {
  const [a, b] = orderedPair(x, y);
  const res = await q.execute<{ found: boolean }>(sql`
    SELECT EXISTS (SELECT 1 FROM connections c WHERE c.peer_a = ${a} AND c.peer_b = ${b}) AS found`);
  return res.rows[0]?.found === true;
}

/** つながりを1行作る（2つの id を並べ替えてから保存する。data-model §2.5） */
export async function insertConnection(q: Executor, x: string, y: string): Promise<void> {
  const [a, b] = orderedPair(x, y);
  await q.execute(sql`INSERT INTO connections (peer_a, peer_b) VALUES (${a}, ${b})`);
}
