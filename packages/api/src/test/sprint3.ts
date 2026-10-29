// Sprint 3 の API テストの共通部品（docs/sprints/sprint-3.md「API テスト用の小さなグラフ（G・G+・G3）」）
// - G3: G+ に4人のグループ W（B, C, D, X）を足したもの
// - API を呼ぶ補助（ログインの Cookie の使い回し、申請・賛否・誘い・お知らせ）
// - 一時的なトリガー（insert を失敗させる）と、別の接続で行ロックを持つ補助（同時の操作・ロックの抜けを見つけるテスト用）
import type pg from 'pg';
import { expect } from 'vitest';
import { call, login, type makeApp } from './app-helpers';
import { type GName, type GPName, type GraphG, insertGraphGPlus, insertGroup } from './graph-g';

export type App = ReturnType<typeof makeApp>;
export type GroupName = GPName | 'W';
export type PeerSummary = { id: string; name: string; affiliation: string; subnet: string };
export type GroupSummary = { id: string; name: string; memberCount: number };

export const UUID_LOWER = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const ISO_Z = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
export const MISSING_ID = '00000000-0000-4000-8000-000000000000';

// ---- G3 ----
export const W_ID = 'd4000000-0000-4000-8000-00000000000d';

/** G に P・Q・R・W を入れる（G3）。insertGraphG を済ませてから呼ぶ。id の順は R < Q < P < W */
export async function insertGraphG3(pool: pg.Pool, g: GraphG): Promise<Record<GroupName, string>> {
  const gp = await insertGraphGPlus(pool, g);
  const w = await insertGroup(pool, {
    id: W_ID,
    name: 'W',
    purpose: 'Wの目的',
    createdBy: g.id.B,
    createdAt: '2026-01-01T03:00:00.000Z',
    members: [g.id.B, g.id.C, g.id.D, g.id.X],
    interfaceIds: [g.iface.t1, g.iface.t4],
  });
  return { ...gp, W: w };
}

// ---- 応答の形 ----
export type ConnectionRequest = {
  id: string;
  from: PeerSummary;
  to: PeerSummary;
  message: string;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  createdAt: string;
  respondedAt: string | null;
};

export type Votes = {
  side: 'from' | 'to';
  memberCount: number;
  majority: number;
  approvals: number;
  rejections: number;
  myVote: 'approve' | 'reject' | null;
  canVote: boolean;
};

export type End = { kind: 'peer'; peer: PeerSummary } | { kind: 'group'; group: GroupSummary };

export type GroupRequest = {
  id: string;
  from: End;
  to: End;
  requestedBy: PeerSummary;
  message: string;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  stage: 'from' | 'to';
  votes: Votes;
  createdAt: string;
  respondedAt: string | null;
};

/** お知らせ（種類ごとに項目が違う。テストでは全部を任意で持つ形で読む） */
export type Notice = {
  id: string;
  kind: string;
  createdAt: string;
  read: boolean;
  actionRequired: boolean;
  actor: PeerSummary;
  group?: GroupSummary;
  invitation?: { id: string; status: string };
  request?: { id: string; status: string; message: string };
  groupRequest?: GroupRequest;
};
export type NoticeList = { notifications: Notice[]; unreadCount: number };

export type Invitation = {
  id: string;
  group: GroupSummary;
  from: PeerSummary;
  to: PeerSummary;
  status: string;
  createdAt: string;
  respondedAt: string | null;
};

// ---- API を呼ぶ補助 ----
/** テストごとに作り直す呼び出しの文脈 */
export type Ctx = { app: () => App; g: GraphG; cookies: Partial<Record<GName, string>> };

export function makeCtx(app: () => App, g: GraphG): Ctx {
  return { app, g, cookies: {} };
}

export async function cookieOf(ctx: Ctx, who: GName): Promise<string> {
  ctx.cookies[who] ??= await login(ctx.app(), ctx.g.id[who]);
  return ctx.cookies[who];
}

export async function getAs(ctx: Ctx, who: GName, path: string): Promise<Response> {
  return call(ctx.app(), path, { cookie: await cookieOf(ctx, who) });
}

export async function getJson<T>(ctx: Ctx, who: GName, path: string): Promise<T> {
  const res = await getAs(ctx, who, path);
  expect(res.status, `${who} の GET ${path}`).toBe(200);
  return (await res.json()) as T;
}

export async function postAs(ctx: Ctx, who: GName, path: string, json?: unknown): Promise<Response> {
  return call(ctx.app(), path, { method: 'POST', cookie: await cookieOf(ctx, who), json });
}

/** ピアどうしの申請（POST /connection-requests） */
export function requestPeer(ctx: Ctx, from: GName, toPeerId: unknown, message?: unknown): Promise<Response> {
  const body: Record<string, unknown> = { toPeerId };
  if (message !== undefined) body.message = message;
  return postAs(ctx, from, '/api/v1/connection-requests', body);
}

export async function requestPeerOk(ctx: Ctx, from: GName, to: GName, message?: string): Promise<ConnectionRequest> {
  const res = await requestPeer(ctx, from, ctx.g.id[to], message);
  expect(res.status, `${from} → ${to} の申請`).toBe(201);
  return (await res.json()) as ConnectionRequest;
}

export function respondPeer(
  ctx: Ctx,
  who: GName,
  requestId: string,
  action: 'accept' | 'decline' | 'cancel',
): Promise<Response> {
  return postAs(ctx, who, `/api/v1/connection-requests/${requestId}/${action}`);
}

export async function respondPeerOk(
  ctx: Ctx,
  who: GName,
  requestId: string,
  action: 'accept' | 'decline' | 'cancel',
): Promise<ConnectionRequest> {
  const res = await respondPeer(ctx, who, requestId, action);
  expect(res.status, `${who} の ${action}`).toBe(200);
  return (await res.json()) as ConnectionRequest;
}

/** 接続の申請（POST /group-connection-requests）。本文はそのまま送る */
export function requestGroup(ctx: Ctx, who: GName, body: unknown): Promise<Response> {
  return postAs(ctx, who, '/api/v1/group-connection-requests', body);
}

export async function requestGroupOk(ctx: Ctx, who: GName, body: unknown): Promise<GroupRequest> {
  const res = await requestGroup(ctx, who, body);
  expect(res.status, `${who} の接続の申請 ${JSON.stringify(body)}`).toBe(201);
  return (await res.json()) as GroupRequest;
}

export function voteGroup(
  ctx: Ctx,
  who: GName,
  requestId: string,
  action: 'approve' | 'reject' | 'cancel',
): Promise<Response> {
  return postAs(ctx, who, `/api/v1/group-connection-requests/${requestId}/${action}`);
}

export async function voteGroupOk(
  ctx: Ctx,
  who: GName,
  requestId: string,
  action: 'approve' | 'reject' | 'cancel',
): Promise<GroupRequest> {
  const res = await voteGroup(ctx, who, requestId, action);
  expect(res.status, `${who} の ${action}`).toBe(200);
  return (await res.json()) as GroupRequest;
}

export async function noticesOf(ctx: Ctx, who: GName): Promise<NoticeList> {
  return getJson<NoticeList>(ctx, who, '/api/v1/notifications');
}

/** who 宛の、ある申請（ピアどうし・接続のどちらも）の、ある種類のお知らせ */
export async function noticesFor(ctx: Ctx, who: GName, kind: string, requestId?: string): Promise<Notice[]> {
  const list = await noticesOf(ctx, who);
  return list.notifications.filter(
    (n) =>
      n.kind === kind && (requestId === undefined || n.request?.id === requestId || n.groupRequest?.id === requestId),
  );
}

export async function meOf(
  ctx: Ctx,
  who: GName,
): Promise<{ peer: PeerSummary; pendingInboxCount: number; unreadNotificationCount: number }> {
  return getJson(ctx, who, '/api/v1/me');
}

export async function createGroupOk(ctx: Ctx, who: GName, name: string): Promise<string> {
  const res = await postAs(ctx, who, '/api/v1/peer-groups', {
    name,
    purpose: `${name}の目的`,
    interfaceIds: [ctx.g.iface.t1],
  });
  expect(res.status, `${who} が ${name} を作る`).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

export function invite(ctx: Ctx, as: GName, groupId: string, to: GName): Promise<Response> {
  return postAs(ctx, as, `/api/v1/peer-groups/${groupId}/invitations`, { peerId: ctx.g.id[to] });
}

export async function inviteOk(ctx: Ctx, as: GName, groupId: string, to: GName): Promise<Invitation> {
  const res = await invite(ctx, as, groupId, to);
  expect(res.status, `${as} が ${to} を誘う`).toBe(201);
  return (await res.json()) as Invitation;
}

export function respondInvitation(
  ctx: Ctx,
  who: GName,
  invitationId: string,
  action: 'accept' | 'decline',
): Promise<Response> {
  return postAs(ctx, who, `/api/v1/group-invitations/${invitationId}/${action}`);
}

export async function respondInvitationOk(
  ctx: Ctx,
  who: GName,
  invitationId: string,
  action: 'accept' | 'decline',
): Promise<Invitation> {
  const res = await respondInvitation(ctx, who, invitationId, action);
  expect(res.status, `${who} が誘いに ${action}`).toBe(200);
  return (await res.json()) as Invitation;
}

/** 誘って承認させる（メンバーを足す） */
export async function addMember(ctx: Ctx, as: GName, groupId: string, who: GName): Promise<Invitation> {
  const inv = await inviteOk(ctx, as, groupId, who);
  return respondInvitationOk(ctx, who, inv.id, 'accept');
}

// ---- DB を直接見る補助 ----
export async function countOf(pool: pg.Pool, sql: string, params: unknown[] = []): Promise<number> {
  const res = await pool.query<{ n: number }>(sql, params);
  return res.rows[0]!.n;
}

/** Sprint 3 の操作で書きうる表（「行が増えない」の確かめ） */
export const STATE_TABLES_S3 = [
  'connection_requests',
  'connections',
  'group_connection_requests',
  'group_connection_votes',
  'peer_group_connections',
  'group_group_connections',
  'notifications',
  'peer_groups',
  'peer_group_members',
  'group_invitations',
] as const;

/** 状態の写し（行数だけでなく、既存の行の状態も比べる） */
export async function stateSnapshotS3(pool: pg.Pool) {
  const q = async (sql: string) => (await pool.query(sql)).rows;
  return {
    requests: await q('SELECT id::text, status, responded_at IS NULL AS open FROM connection_requests ORDER BY 1'),
    connections: await q('SELECT peer_a::text, peer_b::text FROM connections ORDER BY 1, 2'),
    groupRequests: await q(
      'SELECT id::text, status, stage, responded_at IS NULL AS open FROM group_connection_requests ORDER BY 1',
    ),
    votes: await q('SELECT request_id::text, side, peer_id::text, vote FROM group_connection_votes ORDER BY 1, 2, 3'),
    peerGroupConnections: await q('SELECT peer_id::text, group_id::text FROM peer_group_connections ORDER BY 1, 2'),
    groupGroupConnections: await q('SELECT group_a::text, group_b::text FROM group_group_connections ORDER BY 1, 2'),
    notifications: await q('SELECT id::text, kind, read_at IS NULL AS unread FROM notifications ORDER BY 1'),
    members: await q('SELECT group_id::text, peer_id::text FROM peer_group_members ORDER BY 1, 2'),
    invitations: await q('SELECT id::text, status FROM group_invitations ORDER BY 1'),
    groups: await q('SELECT id::text, name FROM peer_groups ORDER BY 1'),
  };
}

// ---- 一時的なトリガー（1つのトランザクションの確かめ）----
// 名前は global-setup の後片付けと同じ。途中で止まって残っても次の実行の最初に消える
export const FAIL_FN = 'scb_test_fail_insert';
const FAIL_TRIGGER: Record<string, string> = {
  notifications: 'scb_test_fail_notifications',
  connections: 'scb_test_fail_connections',
  peer_group_connections: 'scb_test_fail_pg_connections',
};

/**
 * table への insert を失敗させる。kind を渡すと notifications のその種類の行だけを失敗させる。
 * 必ず finally で dropFailInsert を呼ぶ
 */
export async function failInsert(
  pool: pg.Pool,
  table: 'notifications' | 'connections' | 'peer_group_connections',
  kind?: string,
): Promise<void> {
  await dropFailInsert(pool, table);
  await pool.query(
    `CREATE OR REPLACE FUNCTION ${FAIL_FN}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'テストのための失敗'; END $$`,
  );
  // kind は英小文字と _ だけ（テストの中の固定の値）
  if (kind !== undefined && !/^[a-z_]+$/.test(kind)) throw new Error('kind の形が正しくありません');
  const when = kind === undefined ? '' : `WHEN (NEW.kind = '${kind}')`;
  await pool.query(
    `CREATE TRIGGER ${FAIL_TRIGGER[table]} BEFORE INSERT ON ${table} FOR EACH ROW ${when} EXECUTE FUNCTION ${FAIL_FN}()`,
  );
}

export async function dropFailInsert(
  pool: pg.Pool,
  table: 'notifications' | 'connections' | 'peer_group_connections',
): Promise<void> {
  await pool.query(
    `DO $$ BEGIN IF to_regclass('${table}') IS NOT NULL THEN DROP TRIGGER IF EXISTS ${FAIL_TRIGGER[table]} ON ${table}; END IF; END $$`,
  );
}

// ---- 行ロック（ロックの抜けを見つけるテスト。Sprint 2 の PG-4-08 の書き方）----
export const WAIT_MS = 300;
export const STILL_WAITING = Symbol('still-waiting');

/** p が ms 以内に決まれば その値、決まらなければ STILL_WAITING */
export function within<T>(p: Promise<T>, ms = WAIT_MS): Promise<T | typeof STILL_WAITING> {
  return Promise.race([p, new Promise<typeof STILL_WAITING>((r) => setTimeout(() => r(STILL_WAITING), ms))]);
}

export type RowRef = { table: 'peers' | 'peer_groups'; id: string };

/** 行ロックの強さ。既定は data-model §2.16 の FOR NO KEY UPDATE。FOR KEY SHARE は外部キーの確かめが取る軽い共有ロック */
export type HoldMode = 'FOR NO KEY UPDATE' | 'FOR KEY SHARE';

/** 別の接続でトランザクションを始め、行を mode（既定 FOR NO KEY UPDATE）でロックする。終わったら必ず finish を呼ぶ */
export async function holdRows(pool: pg.Pool, rows: RowRef[], mode: HoldMode = 'FOR NO KEY UPDATE') {
  const client = await pool.connect();
  await client.query('BEGIN');
  for (const r of rows) {
    await client.query(`SELECT 1 FROM ${r.table} WHERE id = $1 ${mode}`, [r.id]);
  }
  let done = false;
  return {
    client,
    async finish(commit: boolean) {
      if (done) return;
      done = true;
      try {
        await client.query(commit ? 'COMMIT' : 'ROLLBACK');
      } finally {
        client.release();
      }
    },
  };
}

/** 行が、ほかのトランザクションに FOR NO KEY UPDATE 以上でロックされているか（NOWAIT が 55P03 で失敗するか） */
export async function rowLocked(pool: pg.Pool, r: RowRef): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT 1 FROM ${r.table} WHERE id = $1 FOR NO KEY UPDATE NOWAIT`, [r.id]);
    return false;
  } catch (e) {
    if ((e as { code?: string }).code === '55P03') return true;
    throw e;
  } finally {
    await client.query('ROLLBACK').catch(() => undefined);
    client.release();
  }
}
