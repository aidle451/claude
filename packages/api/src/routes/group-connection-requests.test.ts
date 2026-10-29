// ピアグループが関わる接続の申請・賛否・取り消しのテスト。受入条件 PG-7-01〜PG-7-12・PG-7-14・PG-7-17・PG-7-20〜PG-7-22
// （途中でメンバーが増える PG-7-13・PG-7-23・PG-7-24・同時の操作 PG-7-15 は group-connection-members.test.ts）
// 仕様: spec/openapi.yaml 0.4.0 `/group-connection-requests`、ADR 0009（過半数）・ADR 0010、
// data-model §2.14〜§2.16（段階・賛否・両端の行のロック）、§2.11（お知らせ）
// G3（G+ に W: B, C, D, X）。id の順は R < Q < P < W、ピアは X < F < E < D < C < B < A
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDb } from '../test/db';
import { type GName, type GraphG, countRows, insertGraphG } from '../test/graph-g';
import { call, callBytes, collectLogs, expectError, guardedDb, makeApp, utf8With } from '../test/app-helpers';
import {
  type Ctx,
  type GroupName,
  type GroupRequest,
  ISO_Z,
  MISSING_ID,
  STATE_TABLES_S3,
  STILL_WAITING,
  UUID_LOWER,
  addMember,
  cookieOf,
  countOf,
  dropFailInsert,
  failInsert,
  getJson,
  holdRows,
  insertGraphG3,
  makeCtx,
  noticesFor,
  noticesOf,
  requestGroup,
  requestGroupOk,
  requestPeerOk,
  rowLocked,
  stateSnapshotS3,
  voteGroup,
  voteGroupOk,
  within,
} from '../test/sprint3';

const PATH = '/api/v1/group-connection-requests';
const LIMIT = 4096;
const BIG = `{"pad":"${'x'.repeat(64 * 1024)}"}`;

let testDb: Awaited<ReturnType<typeof createTestDb>>;
let g: GraphG;
let grp: Record<GroupName, string>;
let ctx: Ctx;

beforeAll(async () => {
  testDb = await createTestDb();
});

beforeEach(async () => {
  await testDb.reset();
  g = await insertGraphG(testDb.pool);
  grp = await insertGraphG3(testDb.pool, g);
  ctx = makeCtx(app, g);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await dropFailInsert(testDb.pool, 'notifications');
  await dropFailInsert(testDb.pool, 'peer_group_connections');
});

afterAll(async () => {
  await testDb?.reset();
  await testDb?.pool.end();
});

function app() {
  return makeApp({ db: testDb.db });
}

function groupSummary(name: GroupName, memberCount: number) {
  return { id: grp[name], name, memberCount };
}

async function rows() {
  return countRows(testDb.pool, [...STATE_TABLES_S3]);
}

async function statusOf(id: string): Promise<{ status: string; stage: string }> {
  const res = await testDb.pool.query<{ status: string; stage: string }>(
    'SELECT status, stage FROM group_connection_requests WHERE id = $1',
    [id],
  );
  return res.rows[0]!;
}

async function voteRows(id: string): Promise<number> {
  return countOf(testDb.pool, 'SELECT count(*)::int AS n FROM group_connection_votes WHERE request_id = $1', [id]);
}

async function peerGroupConnected(peer: GName, group: GroupName): Promise<number> {
  return countOf(
    testDb.pool,
    'SELECT count(*)::int AS n FROM peer_group_connections WHERE peer_id = $1 AND group_id = $2',
    [g.id[peer], grp[group]],
  );
}

/** who 宛のその申請の kind のお知らせがちょうど1件で、それを返す */
async function oneNotice(who: GName, kind: string, requestId: string) {
  const list = await noticesFor(ctx, who, kind, requestId);
  expect(list, `${who} 宛の ${kind}`).toHaveLength(1);
  return list[0]!;
}

async function noNotice(who: GName, requestId: string) {
  const list = await noticesOf(ctx, who);
  expect(
    list.notifications.filter((n) => n.groupRequest?.id === requestId).map((n) => n.kind),
    `${who} にこの申請のお知らせがある`,
  ).toEqual([]);
}

/** A → W の申請（相手側の段階 to） */
async function aToW(): Promise<GroupRequest> {
  return requestGroupOk(ctx, 'A', { toGroupId: grp.W });
}

describe('ピア → グループ（PG-7-01〜PG-7-04）', () => {
  it('PG-7: C が P へ申請 → 201、ちょうど10項目。from {peer C}・to {group P, memberCount 2}・requestedBy C・pending・stage to・votes がちょうど {to, 2, 2, 0, 0, null, false}（PG-7-01）', async () => {
    const res = await requestGroup(ctx, 'C', { toGroupId: grp.P, message: 'よろしく' });
    expect(res.status).toBe(201);
    const body = (await res.json()) as GroupRequest;
    expect(Object.keys(body).sort()).toEqual(
      ['createdAt', 'from', 'id', 'message', 'requestedBy', 'respondedAt', 'stage', 'status', 'to', 'votes'].sort(),
    );
    expect(body.id).toMatch(UUID_LOWER);
    expect(body.from).toEqual({ kind: 'peer', peer: g.summary.C });
    expect(body.to).toEqual({ kind: 'group', group: groupSummary('P', 2) });
    expect(body.requestedBy).toEqual(g.summary.C);
    expect(body.message).toBe('よろしく');
    expect(body.status).toBe('pending');
    expect(body.stage).toBe('to');
    expect(body.votes).toEqual({
      side: 'to',
      memberCount: 2,
      majority: 2,
      approvals: 0,
      rejections: 0,
      myVote: null,
      canVote: false,
    });
    expect(body.createdAt).toMatch(ISO_Z);
    expect(body.respondedAt).toBeNull();
  });

  it('PG-7: C → P の後、A・B に group_request_received が1件ずつ（actor C・actionRequired true・ちょうど7項目・votes.canVote true）。C には増えない（PG-7-01）', async () => {
    const req = await requestGroupOk(ctx, 'C', { toGroupId: grp.P, message: 'よろしく' });
    for (const who of ['A', 'B'] as const) {
      const n = await oneNotice(who, 'group_request_received', req.id);
      expect(Object.keys(n).sort(), who).toEqual(
        ['actionRequired', 'actor', 'createdAt', 'groupRequest', 'id', 'kind', 'read'].sort(),
      );
      expect(n.actor, who).toEqual(g.summary.C);
      expect(n.read, who).toBe(false);
      expect(n.actionRequired, who).toBe(true);
      expect(n.groupRequest!.id, who).toBe(req.id);
      expect(n.groupRequest!.votes.canVote, who).toBe(true);
    }
    expect((await noticesOf(ctx, 'C')).notifications).toEqual([]);
  });

  it('PG-7: ちょうど半数では成立しない — A → W に B が approve（pending・approvals 1）→ C が approve（pending）→ D が approve → accepted・respondedAt あり。peer_group_connections に (A, W)、A の degree 2 → 3（PG-7-02）', async () => {
    const req = await aToW();
    expect((await getJson<{ degree: number }>(ctx, 'A', `/api/v1/peers/${g.id.A}`)).degree).toBe(2);
    const b = await voteGroupOk(ctx, 'B', req.id, 'approve');
    expect(b.status).toBe('pending');
    expect(b.votes).toEqual({
      side: 'to',
      memberCount: 4,
      majority: 3,
      approvals: 1,
      rejections: 0,
      myVote: 'approve',
      canVote: false,
    });
    const c = await voteGroupOk(ctx, 'C', req.id, 'approve');
    expect(c.status).toBe('pending');
    expect(c.votes.approvals).toBe(2);
    expect(await peerGroupConnected('A', 'W')).toBe(0);
    const d = await voteGroupOk(ctx, 'D', req.id, 'approve');
    expect(d.status).toBe('accepted');
    expect(d.respondedAt).toMatch(ISO_Z);
    expect(d.votes.approvals).toBe(3);
    expect(await peerGroupConnected('A', 'W')).toBe(1);
    expect((await getJson<{ degree: number }>(ctx, 'A', `/api/v1/peers/${g.id.A}`)).degree).toBe(3);
  });

  it('PG-7: 成立のお知らせ group_request_accepted（actor D）が A・B・C・X に1件ずつ、D には無い。X の received は既読・actionRequired false。B・C・D の received は既読（PG-7-02）', async () => {
    const req = await aToW();
    await voteGroupOk(ctx, 'B', req.id, 'approve');
    expect((await oneNotice('B', 'group_request_received', req.id)).read).toBe(true);
    await voteGroupOk(ctx, 'C', req.id, 'approve');
    await voteGroupOk(ctx, 'D', req.id, 'approve');
    for (const who of ['A', 'B', 'C', 'X'] as const) {
      const n = await oneNotice(who, 'group_request_accepted', req.id);
      expect(n.actor, who).toEqual(g.summary.D);
      expect(n.actionRequired, who).toBe(false);
      expect(n.read, who).toBe(false);
    }
    expect(await noticesFor(ctx, 'D', 'group_request_accepted', req.id)).toEqual([]);
    for (const who of ['B', 'C', 'D', 'X'] as const) {
      const n = await oneNotice(who, 'group_request_received', req.id);
      expect(n.read, who).toBe(true);
      expect(n.actionRequired, who).toBe(false);
    }
  });

  it('PG-7: 反対の過半数 — A → W に B・C が reject（pending のまま）→ D が reject → declined、接続は増えない。group_request_declined（actor D）が A・B・C・X に1件ずつ。A はもう一度申請できる（PG-7-03）', async () => {
    const req = await aToW();
    expect((await voteGroupOk(ctx, 'B', req.id, 'reject')).status).toBe('pending');
    const c = await voteGroupOk(ctx, 'C', req.id, 'reject');
    expect(c.status).toBe('pending');
    expect(c.votes.rejections).toBe(2);
    const d = await voteGroupOk(ctx, 'D', req.id, 'reject');
    expect(d.status).toBe('declined');
    expect(d.respondedAt).toMatch(ISO_Z);
    expect(await peerGroupConnected('A', 'W')).toBe(0);
    for (const who of ['A', 'B', 'C', 'X'] as const) {
      expect((await oneNotice(who, 'group_request_declined', req.id)).actor, who).toEqual(g.summary.D);
    }
    expect(await noticesFor(ctx, 'D', 'group_request_declined', req.id)).toEqual([]);
    expect((await requestGroup(ctx, 'A', { toGroupId: grp.W })).status).toBe(201);
  });

  it('PG-7: どちらにも達しない — B・C approve、D・X reject → pending（approvals 2・rejections 2・memberCount 4・majority 3）、W のメンバーの actionRequired はすべて false。A が cancel → cancelled、賛否の行は4つ残る。もう一度の申請は approvals 0（PG-7-04）', async () => {
    const req = await aToW();
    await voteGroupOk(ctx, 'B', req.id, 'approve');
    await voteGroupOk(ctx, 'C', req.id, 'approve');
    await voteGroupOk(ctx, 'D', req.id, 'reject');
    const x = await voteGroupOk(ctx, 'X', req.id, 'reject');
    expect(x.status).toBe('pending');
    expect(x.votes).toMatchObject({ approvals: 2, rejections: 2, memberCount: 4, majority: 3 });
    for (const who of ['B', 'C', 'D', 'X'] as const) {
      expect((await oneNotice(who, 'group_request_received', req.id)).actionRequired, who).toBe(false);
    }
    const cancelled = await voteGroupOk(ctx, 'A', req.id, 'cancel');
    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.respondedAt).toMatch(ISO_Z);
    expect(await voteRows(req.id)).toBe(4);
    const again = await aToW();
    expect(again.id).not.toBe(req.id);
    expect(again.votes.approvals).toBe(0);
  });
});

describe('グループから申請する（PG-7-05〜PG-7-08）', () => {
  it('PG-7: グループ → ピア — B が P から C へ → 201 stage from、votes {from, 2, 2, 1, 0, approve, false}。A に group_request_proposed（actor B・actionRequired true）、C には何も届かない。C の approve → 403（PG-7-05）', async () => {
    const req = await requestGroupOk(ctx, 'B', { fromGroupId: grp.P, toPeerId: g.id.C });
    expect(req.from).toEqual({ kind: 'group', group: groupSummary('P', 2) });
    expect(req.to).toEqual({ kind: 'peer', peer: g.summary.C });
    expect(req.requestedBy).toEqual(g.summary.B);
    expect(req.stage).toBe('from');
    expect(req.votes).toEqual({
      side: 'from',
      memberCount: 2,
      majority: 2,
      approvals: 1,
      rejections: 0,
      myVote: 'approve',
      canVote: false,
    });
    const p = await oneNotice('A', 'group_request_proposed', req.id);
    expect(p.actor).toEqual(g.summary.B);
    expect(p.actionRequired).toBe(true);
    expect(p.read).toBe(false);
    await noNotice('C', req.id);
    await noNotice('B', req.id);
    await expectError(await voteGroup(ctx, 'C', req.id, 'approve'), 403, 'FORBIDDEN');
  });

  it('PG-7: A が approve → stage to（votes side to・memberCount 1・majority 1）、A の proposed が既読、C に received（actor B）。C が approve → accepted、(C, P) の接続。group_request_accepted（actor C）が A・B に1件ずつ、C には無い（PG-7-05）', async () => {
    const req = await requestGroupOk(ctx, 'B', { fromGroupId: grp.P, toPeerId: g.id.C });
    const a = await voteGroupOk(ctx, 'A', req.id, 'approve');
    expect(a.status).toBe('pending');
    expect(a.stage).toBe('to');
    expect(a.votes).toMatchObject({ side: 'to', memberCount: 1, majority: 1, approvals: 0, rejections: 0 });
    const p = await oneNotice('A', 'group_request_proposed', req.id);
    expect(p.read).toBe(true);
    expect(p.actionRequired).toBe(false);
    const r = await oneNotice('C', 'group_request_received', req.id);
    expect(r.actor).toEqual(g.summary.B);
    expect(r.actionRequired).toBe(true);
    const c = await voteGroupOk(ctx, 'C', req.id, 'approve');
    expect(c.status).toBe('accepted');
    expect(await peerGroupConnected('C', 'P')).toBe(1);
    for (const who of ['A', 'B'] as const) {
      expect((await oneNotice(who, 'group_request_accepted', req.id)).actor, who).toEqual(g.summary.C);
    }
    expect(await noticesFor(ctx, 'C', 'group_request_accepted', req.id)).toEqual([]);
  });

  it('PG-7: 1人のグループから — X が R から P へ → 201 stage to（1 × 2 > 1）。proposed は誰にも無く、A・B に received（PG-7-06）', async () => {
    const req = await requestGroupOk(ctx, 'X', { fromGroupId: grp.R, toGroupId: grp.P });
    expect(req.stage).toBe('to');
    expect(
      await countOf(testDb.pool, "SELECT count(*)::int AS n FROM notifications WHERE kind = 'group_request_proposed'"),
    ).toBe(0);
    for (const who of ['A', 'B'] as const) await oneNotice(who, 'group_request_received', req.id);
  });

  it('PG-7: 相手がピアの時に相手が reject → declined、申請する側の全員（R の X）に group_request_declined（PG-7-06）', async () => {
    const req = await requestGroupOk(ctx, 'X', { fromGroupId: grp.R, toPeerId: g.id.C });
    expect(req.stage).toBe('to');
    const c = await voteGroupOk(ctx, 'C', req.id, 'reject');
    expect(c.status).toBe('declined');
    expect((await oneNotice('X', 'group_request_declined', req.id)).actor).toEqual(g.summary.C);
    expect(await noticesFor(ctx, 'C', 'group_request_declined', req.id)).toEqual([]);
  });

  it('PG-7: グループ → グループ（両方に入っている D）— Q から W へ stage from → F approve で stage to、W の B・C・D・X に received（D は Q 側の proposed を持たない）→ D が W として approve（side to・myVote approve）→ B → C で accepted。group_group_connections に (Q, W)（PG-7-07）', async () => {
    const req = await requestGroupOk(ctx, 'D', { fromGroupId: grp.Q, toGroupId: grp.W });
    expect(req.stage).toBe('from');
    expect(req.votes).toMatchObject({ side: 'from', memberCount: 3, majority: 2, approvals: 1 });
    expect(await noticesFor(ctx, 'D', 'group_request_proposed', req.id)).toEqual([]);
    for (const who of ['B', 'C', 'X'] as const) await noNotice(who, req.id);
    const f = await voteGroupOk(ctx, 'F', req.id, 'approve');
    expect(f.stage).toBe('to');
    for (const who of ['B', 'C', 'D', 'X'] as const) {
      const n = await oneNotice(who, 'group_request_received', req.id);
      expect(n.actor, who).toEqual(g.summary.D);
      expect(n.actionRequired, who).toBe(true);
    }
    const e = await oneNotice('E', 'group_request_proposed', req.id);
    expect(e.read).toBe(true);
    expect(e.actionRequired).toBe(false);
    const d = await voteGroupOk(ctx, 'D', req.id, 'approve');
    expect(d.votes).toMatchObject({ side: 'to', myVote: 'approve', approvals: 1, memberCount: 4 });
    expect((await voteGroupOk(ctx, 'B', req.id, 'approve')).status).toBe('pending');
    const c = await voteGroupOk(ctx, 'C', req.id, 'approve');
    expect(c.status).toBe('accepted');
    const conn = await testDb.pool.query('SELECT group_a::text, group_b::text FROM group_group_connections');
    expect(conn.rows).toEqual([{ group_a: grp.Q, group_b: grp.W }]);
    for (const who of ['D', 'E', 'F', 'B', 'X'] as const) {
      expect((await oneNotice(who, 'group_request_accepted', req.id)).actor, who).toEqual(g.summary.C);
    }
    expect(await noticesFor(ctx, 'C', 'group_request_accepted', req.id)).toEqual([]);
  });

  it('PG-7: 段階の外の賛否 — stage from の間に W だけの C が approve → 403。Q の E・F が reject → declined。W には何も届かず、Q の D・E に group_request_declined（F 以外）（PG-7-08）', async () => {
    const req = await requestGroupOk(ctx, 'D', { fromGroupId: grp.Q, toGroupId: grp.W });
    await expectError(await voteGroup(ctx, 'C', req.id, 'approve'), 403, 'FORBIDDEN');
    expect((await voteGroupOk(ctx, 'E', req.id, 'reject')).status).toBe('pending');
    const f = await voteGroupOk(ctx, 'F', req.id, 'reject');
    expect(f.status).toBe('declined');
    expect(f.stage).toBe('from');
    for (const who of ['B', 'C', 'X'] as const) await noNotice(who, req.id);
    for (const who of ['D', 'E'] as const) {
      expect((await oneNotice(who, 'group_request_declined', req.id)).actor, who).toEqual(g.summary.F);
    }
    expect(await noticesFor(ctx, 'F', 'group_request_declined', req.id)).toEqual([]);
    expect(await noticesFor(ctx, 'D', 'group_request_received', req.id)).toEqual([]);
  });

  it('PG-7: グループどうしの段階 to の不成立 — F approve で stage to → W の B・C が reject（pending）→ X が reject → declined。declined（actor X）が B・C・D・E・F に1件ずつ、X には無い。W の received はすべて既読・actionRequired false（PG-7-08）', async () => {
    const req = await requestGroupOk(ctx, 'D', { fromGroupId: grp.Q, toGroupId: grp.W });
    await voteGroupOk(ctx, 'F', req.id, 'approve');
    await voteGroupOk(ctx, 'B', req.id, 'reject');
    expect((await voteGroupOk(ctx, 'C', req.id, 'reject')).status).toBe('pending');
    const x = await voteGroupOk(ctx, 'X', req.id, 'reject');
    expect(x.status).toBe('declined');
    expect(await countOf(testDb.pool, 'SELECT count(*)::int AS n FROM group_group_connections')).toBe(0);
    for (const who of ['B', 'C', 'D', 'E', 'F'] as const) {
      expect((await oneNotice(who, 'group_request_declined', req.id)).actor, who).toEqual(g.summary.X);
    }
    expect(await noticesFor(ctx, 'X', 'group_request_declined', req.id)).toEqual([]);
    for (const who of ['B', 'C', 'D', 'X'] as const) {
      const n = await oneNotice(who, 'group_request_received', req.id);
      expect(n.read, who).toBe(true);
      expect(n.actionRequired, who).toBe(false);
    }
  });
});

describe('申請の拒否と確かめる順序（PG-7-09・PG-7-10）', () => {
  it('PG-7: (1) 無い fromGroupId → 404 PEER_GROUP_NOT_FOUND (2) メンバーでない C が P から → 403 (3) 無い toGroupId → 404 PEER_GROUP_NOT_FOUND、無いピアへ → 404 PEER_NOT_FOUND (4) P から P → 409 REQUEST_SELF (5) A が P へ・A が P から B へ → 409 CONNECT_OWN_GROUP。行が増えない（PG-7-09）', async () => {
    const before = await rows();
    await expectError(
      await requestGroup(ctx, 'A', { fromGroupId: MISSING_ID, toGroupId: grp.W }),
      404,
      'PEER_GROUP_NOT_FOUND',
    );
    await expectError(await requestGroup(ctx, 'C', { fromGroupId: grp.P, toGroupId: grp.W }), 403, 'FORBIDDEN');
    await expectError(await requestGroup(ctx, 'A', { toGroupId: MISSING_ID }), 404, 'PEER_GROUP_NOT_FOUND');
    await expectError(
      await requestGroup(ctx, 'A', { fromGroupId: grp.P, toPeerId: MISSING_ID }),
      404,
      'PEER_NOT_FOUND',
    );
    await expectError(await requestGroup(ctx, 'A', { fromGroupId: grp.P, toGroupId: grp.P }), 409, 'REQUEST_SELF');
    await expectError(await requestGroup(ctx, 'A', { toGroupId: grp.P }), 409, 'CONNECT_OWN_GROUP');
    await expectError(await requestGroup(ctx, 'A', { fromGroupId: grp.P, toPeerId: g.id.B }), 409, 'CONNECT_OWN_GROUP');
    expect(await rows()).toEqual(before);
  });

  it('PG-7: (6) C と P の接続の後に C が P へ・A が P から C へ → 409 ALREADY_CONNECTED（PG-7-09）', async () => {
    const req = await requestGroupOk(ctx, 'B', { fromGroupId: grp.P, toPeerId: g.id.C });
    await voteGroupOk(ctx, 'A', req.id, 'approve');
    await voteGroupOk(ctx, 'C', req.id, 'approve');
    const before = await rows();
    await expectError(await requestGroup(ctx, 'C', { toGroupId: grp.P }), 409, 'ALREADY_CONNECTED');
    await expectError(await requestGroup(ctx, 'A', { fromGroupId: grp.P, toPeerId: g.id.C }), 409, 'ALREADY_CONNECTED');
    expect(await rows()).toEqual(before);
  });

  it('PG-7: (6) Q と W の接続（group_a が Q）の後に、B が W から Q へ（逆向き）・E が Q から W へ → 409 ALREADY_CONNECTED（PG-7-09）', async () => {
    const req = await requestGroupOk(ctx, 'D', { fromGroupId: grp.Q, toGroupId: grp.W });
    await voteGroupOk(ctx, 'F', req.id, 'approve');
    for (const who of ['D', 'B', 'C'] as const) await voteGroupOk(ctx, who, req.id, 'approve');
    expect((await statusOf(req.id)).status).toBe('accepted');
    const before = await rows();
    await expectError(await requestGroup(ctx, 'B', { fromGroupId: grp.W, toGroupId: grp.Q }), 409, 'ALREADY_CONNECTED');
    await expectError(await requestGroup(ctx, 'E', { fromGroupId: grp.Q, toGroupId: grp.W }), 409, 'ALREADY_CONNECTED');
    expect(await rows()).toEqual(before);
  });

  it('PG-7: (7) C が Q へ申請（返事待ち）の後に、D が Q から C へ（逆向き。自動成立にしない）・C がもう一度 Q へ → 409 REQUEST_ALREADY_PENDING（PG-7-09）', async () => {
    const req = await requestGroupOk(ctx, 'C', { toGroupId: grp.Q });
    const before = await stateSnapshotS3(testDb.pool);
    await expectError(
      await requestGroup(ctx, 'D', { fromGroupId: grp.Q, toPeerId: g.id.C }),
      409,
      'REQUEST_ALREADY_PENDING',
    );
    await expectError(await requestGroup(ctx, 'C', { toGroupId: grp.Q }), 409, 'REQUEST_ALREADY_PENDING');
    expect(await stateSnapshotS3(testDb.pool)).toEqual(before);
    expect((await statusOf(req.id)).status).toBe('pending');
  });

  it('PG-7: (8) 400 VALIDATION_ERROR — toPeerId と toGroupId の両方・どちらも無い・fromGroupId なしで toPeerId だけ・toGroupId が abc・message 201文字・タブ・本文が []（PG-7-09）', async () => {
    const cookie = await cookieOf(ctx, 'C');
    const cases: { label: string; rawBody: string }[] = [
      { label: '両方', rawBody: JSON.stringify({ toPeerId: g.id.F, toGroupId: grp.P }) },
      { label: 'どちらも無い', rawBody: JSON.stringify({ message: 'よろしく' }) },
      { label: 'ピアどうし', rawBody: JSON.stringify({ toPeerId: g.id.F }) },
      { label: 'toGroupId が abc', rawBody: JSON.stringify({ toGroupId: 'abc' }) },
      { label: '201文字', rawBody: JSON.stringify({ toGroupId: grp.P, message: 'あ'.repeat(201) }) },
      { label: 'タブ', rawBody: `{"toGroupId":"${grp.P}","message":"前\\t後"}` },
      { label: '[]', rawBody: '[]' },
    ];
    const before = await rows();
    const failed: string[] = [];
    for (const c of cases) {
      const res = await call(app(), PATH, {
        method: 'POST',
        cookie,
        rawBody: c.rawBody,
        contentType: 'application/json',
      });
      const text = await res.text();
      if (
        res.status !== 400 ||
        text !== JSON.stringify({ code: 'VALIDATION_ERROR', message: '入力が正しくありません' })
      )
        failed.push(`${c.label} → ${res.status} ${text}`);
    }
    expect(failed).toEqual([]);
    expect(await rows()).toEqual(before);
  });

  it('PG-7: 確かめる順序 — (1) メンバーでない C が P から無いグループへ → 403 (2) 無い fromGroupId で toGroupId が abc → 400 (3) Cookie なし・abc → 401 (4) P から P → REQUEST_SELF（CONNECT_OWN_GROUP ではない）（PG-7-10）', async () => {
    await expectError(await requestGroup(ctx, 'C', { fromGroupId: grp.P, toGroupId: MISSING_ID }), 403, 'FORBIDDEN');
    await expectError(
      await requestGroup(ctx, 'A', { fromGroupId: MISSING_ID, toGroupId: 'abc' }),
      400,
      'VALIDATION_ERROR',
    );
    await expectError(await call(app(), PATH, { method: 'POST', json: { toGroupId: 'abc' } }), 401, 'UNAUTHENTICATED');
    await expectError(await requestGroup(ctx, 'B', { fromGroupId: grp.P, toGroupId: grp.P }), 409, 'REQUEST_SELF');
  });

  it('PG-7: (5) 未知のプロパティ "extra":1 → 201。大文字の uuid → 201 で応答の id は小文字（PG-7-10）', async () => {
    const extra = await requestGroup(ctx, 'C', { toGroupId: grp.P, extra: 1 });
    expect(extra.status).toBe(201);
    const upper = await requestGroup(ctx, 'B', { fromGroupId: grp.W.toUpperCase(), toGroupId: grp.R.toUpperCase() });
    expect(upper.status).toBe(201);
    const body = (await upper.json()) as GroupRequest;
    expect(body.from).toMatchObject({ kind: 'group', group: { id: grp.W } });
    expect(body.to).toMatchObject({ kind: 'group', group: { id: grp.R } });
  });
});

describe('賛否の拒否（PG-7-11）', () => {
  it('PG-7: A → W の後 (1) W のメンバーでない E → 403 (2) 申請した A → 403 (3) B が approve した後に B が approve・reject → 409 ALREADY_VOTED。状態が変わらない（PG-7-11）', async () => {
    const req = await aToW();
    await voteGroupOk(ctx, 'B', req.id, 'approve');
    const before = await stateSnapshotS3(testDb.pool);
    await expectError(await voteGroup(ctx, 'E', req.id, 'approve'), 403, 'FORBIDDEN');
    await expectError(await voteGroup(ctx, 'A', req.id, 'approve'), 403, 'FORBIDDEN');
    await expectError(await voteGroup(ctx, 'B', req.id, 'approve'), 409, 'ALREADY_VOTED');
    await expectError(await voteGroup(ctx, 'B', req.id, 'reject'), 409, 'ALREADY_VOTED');
    expect(await stateSnapshotS3(testDb.pool)).toEqual(before);
  });

  it('PG-7: (4) 成立の後に X が approve → 409 REQUEST_NOT_PENDING、E が approve → 403（存在 → 権限 → 状態の順）（PG-7-11）', async () => {
    const req = await aToW();
    for (const who of ['B', 'C', 'D'] as const) await voteGroupOk(ctx, who, req.id, 'approve');
    const before = await stateSnapshotS3(testDb.pool);
    await expectError(await voteGroup(ctx, 'X', req.id, 'approve'), 409, 'REQUEST_NOT_PENDING');
    await expectError(await voteGroup(ctx, 'X', req.id, 'reject'), 409, 'REQUEST_NOT_PENDING');
    await expectError(await voteGroup(ctx, 'E', req.id, 'approve'), 403, 'FORBIDDEN');
    // 返事待ちか（REQUEST_NOT_PENDING）は既に賛否をしたか（ALREADY_VOTED）より先（テスト設計レビュー C1 提案11）
    await expectError(await voteGroup(ctx, 'B', req.id, 'approve'), 409, 'REQUEST_NOT_PENDING');
    await expectError(await voteGroup(ctx, 'D', req.id, 'reject'), 409, 'REQUEST_NOT_PENDING');
    expect(await stateSnapshotS3(testDb.pool)).toEqual(before);
  });

  it('PG-7: (4) 終わった申請は終わった時の段階で見る — D が Q から W へ（stage from）→ E・F の reject で from のまま declined → W だけの C が approve → 403（409 にならない）、Q の E が approve → 409 REQUEST_NOT_PENDING（PG-7-11）', async () => {
    const req = await requestGroupOk(ctx, 'D', { fromGroupId: grp.Q, toGroupId: grp.W });
    await voteGroupOk(ctx, 'E', req.id, 'reject');
    const f = await voteGroupOk(ctx, 'F', req.id, 'reject');
    expect(f.status).toBe('declined');
    expect(f.stage).toBe('from');
    const before = await stateSnapshotS3(testDb.pool);
    await expectError(await voteGroup(ctx, 'C', req.id, 'approve'), 403, 'FORBIDDEN');
    await expectError(await voteGroup(ctx, 'E', req.id, 'approve'), 409, 'REQUEST_NOT_PENDING');
    expect(await stateSnapshotS3(testDb.pool)).toEqual(before);
  });

  it('PG-7: (5) 存在しない uuid・ピアどうしの申請の id → 404 REQUEST_NOT_FOUND (6) abc → 400 (7) Cookie なし → 401 (8) DB 接続エラーの状態 → 503（approve・reject とも）（PG-7-11）', async () => {
    const req = await aToW();
    const peerReq = await requestPeerOk(ctx, 'B', 'E');
    const cookie = await cookieOf(ctx, 'B');
    const before = await stateSnapshotS3(testDb.pool);
    for (const action of ['approve', 'reject'] as const) {
      await expectError(await voteGroup(ctx, 'B', MISSING_ID, action), 404, 'REQUEST_NOT_FOUND');
      await expectError(await voteGroup(ctx, 'E', peerReq.id, action), 404, 'REQUEST_NOT_FOUND');
      await expectError(await voteGroup(ctx, 'B', 'abc', action), 400, 'VALIDATION_ERROR');
      await expectError(await call(app(), `${PATH}/${req.id}/${action}`, { method: 'POST' }), 401, 'UNAUTHENTICATED');
      for (const allow of [0, 1]) {
        await expectError(
          await call(makeApp({ db: guardedDb(testDb.pool, allow).db }), `${PATH}/${req.id}/${action}`, {
            method: 'POST',
            cookie,
          }),
          503,
          'DB_UNAVAILABLE',
        );
      }
    }
    expect(await stateSnapshotS3(testDb.pool)).toEqual(before);
  });
});

describe('取り消しは申請した人だけ（PG-7-12）', () => {
  it('PG-7: (1) stage from の間に申請していない A が cancel → 403、pending・stage from のまま、A の proposed は未読・actionRequired true。B が cancel → 200 cancelled、A の proposed が既読・actionRequired false（PG-7-12）', async () => {
    const req = await requestGroupOk(ctx, 'B', { fromGroupId: grp.P, toPeerId: g.id.C });
    const before = await stateSnapshotS3(testDb.pool);
    await expectError(await voteGroup(ctx, 'A', req.id, 'cancel'), 403, 'FORBIDDEN');
    expect(await stateSnapshotS3(testDb.pool)).toEqual(before);
    expect(await statusOf(req.id)).toEqual({ status: 'pending', stage: 'from' });
    const p1 = await oneNotice('A', 'group_request_proposed', req.id);
    expect(p1.read).toBe(false);
    expect(p1.actionRequired).toBe(true);
    const total = await countOf(testDb.pool, 'SELECT count(*)::int AS n FROM notifications');
    const body = await voteGroupOk(ctx, 'B', req.id, 'cancel');
    expect(body.status).toBe('cancelled');
    const p2 = await oneNotice('A', 'group_request_proposed', req.id);
    expect(p2.read).toBe(true);
    expect(p2.actionRequired).toBe(false);
    // 取り消しのお知らせは作らない
    expect(await countOf(testDb.pool, 'SELECT count(*)::int AS n FROM notifications')).toBe(total);
  });

  it('PG-7: (2) stage to になった後も A は cancel できず 403、B が cancel → 200、C の received が既読・actionRequired false (3) 相手の C → 403 (4) 関係のない E → 403（PG-7-12）', async () => {
    const req = await requestGroupOk(ctx, 'B', { fromGroupId: grp.P, toPeerId: g.id.C });
    await voteGroupOk(ctx, 'A', req.id, 'approve');
    const before = await stateSnapshotS3(testDb.pool);
    await expectError(await voteGroup(ctx, 'A', req.id, 'cancel'), 403, 'FORBIDDEN');
    await expectError(await voteGroup(ctx, 'C', req.id, 'cancel'), 403, 'FORBIDDEN');
    await expectError(await voteGroup(ctx, 'E', req.id, 'cancel'), 403, 'FORBIDDEN');
    expect(await stateSnapshotS3(testDb.pool)).toEqual(before);
    expect((await voteGroupOk(ctx, 'B', req.id, 'cancel')).status).toBe('cancelled');
    const r = await oneNotice('C', 'group_request_received', req.id);
    expect(r.read).toBe(true);
    expect(r.actionRequired).toBe(false);
  });

  it('PG-7: (5) A が W へ（ピアから）→ W の B が cancel → 403、A が cancel → 200 (6) 決まった申請に申請した人が cancel → 409 REQUEST_NOT_PENDING、申請する側のほかのメンバーは 403（PG-7-12）', async () => {
    const req = await aToW();
    await expectError(await voteGroup(ctx, 'B', req.id, 'cancel'), 403, 'FORBIDDEN');
    expect((await voteGroupOk(ctx, 'A', req.id, 'cancel')).status).toBe('cancelled');
    await expectError(await voteGroup(ctx, 'A', req.id, 'cancel'), 409, 'REQUEST_NOT_PENDING');
    const decided = await requestGroupOk(ctx, 'B', { fromGroupId: grp.P, toPeerId: g.id.C });
    await voteGroupOk(ctx, 'A', decided.id, 'approve');
    await voteGroupOk(ctx, 'C', decided.id, 'reject');
    const before = await stateSnapshotS3(testDb.pool);
    await expectError(await voteGroup(ctx, 'B', decided.id, 'cancel'), 409, 'REQUEST_NOT_PENDING');
    await expectError(await voteGroup(ctx, 'A', decided.id, 'cancel'), 403, 'FORBIDDEN');
    expect(await stateSnapshotS3(testDb.pool)).toEqual(before);
  });
});

describe('一度成立したら戻らない・グループの詳細（PG-7-14・PG-7-21）', () => {
  type Detail = {
    connectionRequests: GroupRequest[];
    relationToMe: { isMember: boolean; similarity: number; connected: boolean };
  };

  it('PG-7: PG-7-02 の成立の後に W に E を足す → 申請は accepted のまま、接続の行も残る。W の connectionRequests に成立した申請は含まれない（PG-7-14）', async () => {
    const req = await aToW();
    for (const who of ['B', 'C', 'D'] as const) await voteGroupOk(ctx, who, req.id, 'approve');
    await addMember(ctx, 'B', grp.W, 'E');
    expect((await statusOf(req.id)).status).toBe('accepted');
    expect(await peerGroupConnected('A', 'W')).toBe(1);
    expect((await getJson<Detail>(ctx, 'B', `/api/v1/peer-groups/${grp.W}`)).connectionRequests).toEqual([]);
  });

  it('PG-7: C → P の後、A で P の connectionRequests がちょうど [その申請]（10項目）で canVote true。C は canVote false・myVote null、E が見ても同じ1件。A が approve した後は myVote approve・canVote false（PG-7-21）', async () => {
    const req = await requestGroupOk(ctx, 'C', { toGroupId: grp.P });
    const da = await getJson<Detail>(ctx, 'A', `/api/v1/peer-groups/${grp.P}`);
    expect(da.connectionRequests.map((r) => r.id)).toEqual([req.id]);
    expect(Object.keys(da.connectionRequests[0]!)).toHaveLength(10);
    expect(da.connectionRequests[0]!.votes.canVote).toBe(true);
    const dc = await getJson<Detail>(ctx, 'C', `/api/v1/peer-groups/${grp.P}`);
    expect(dc.connectionRequests[0]!.votes).toMatchObject({ canVote: false, myVote: null });
    expect(
      (await getJson<Detail>(ctx, 'E', `/api/v1/peer-groups/${grp.P}`)).connectionRequests.map((r) => r.id),
    ).toEqual([req.id]);
    await voteGroupOk(ctx, 'A', req.id, 'approve');
    const after = await getJson<Detail>(ctx, 'A', `/api/v1/peer-groups/${grp.P}`);
    expect(after.connectionRequests[0]!.votes).toMatchObject({ myVote: 'approve', canVote: false, approvals: 1 });
  });

  it('PG-7: 返事待ちが2件ある時は申請の新しい順（同じ時刻は id の文字列順）（PG-7-21）', async () => {
    const older = await requestGroupOk(ctx, 'C', { toGroupId: grp.P });
    const newer = await requestGroupOk(ctx, 'X', { fromGroupId: grp.R, toGroupId: grp.P });
    await testDb.pool.query('UPDATE group_connection_requests SET created_at = $2 WHERE id = $1', [
      older.id,
      '2026-03-01T00:00:00.000Z',
    ]);
    await testDb.pool.query('UPDATE group_connection_requests SET created_at = $2 WHERE id = $1', [
      newer.id,
      '2026-03-02T00:00:00.000Z',
    ]);
    const d = await getJson<Detail>(ctx, 'A', `/api/v1/peer-groups/${grp.P}`);
    expect(d.connectionRequests.map((r) => r.id)).toEqual([newer.id, older.id]);
    await testDb.pool.query('UPDATE group_connection_requests SET created_at = $1 WHERE id = ANY($2::uuid[])', [
      '2026-03-01T00:00:00.000Z',
      [older.id, newer.id],
    ]);
    const tie = await getJson<Detail>(ctx, 'A', `/api/v1/peer-groups/${grp.P}`);
    expect(tie.connectionRequests.map((r) => r.id)).toEqual([older.id, newer.id].sort());
  });

  it('PG-7: PG-7-05 の成立の後、C で P の relationToMe.connected true、A（メンバー）で false、connectionRequests は空（PG-7-21）', async () => {
    const req = await requestGroupOk(ctx, 'B', { fromGroupId: grp.P, toPeerId: g.id.C });
    await voteGroupOk(ctx, 'A', req.id, 'approve');
    await voteGroupOk(ctx, 'C', req.id, 'approve');
    const dc = await getJson<Detail>(ctx, 'C', `/api/v1/peer-groups/${grp.P}`);
    expect(dc.relationToMe.connected).toBe(true);
    expect(dc.connectionRequests).toEqual([]);
    expect((await getJson<Detail>(ctx, 'A', `/api/v1/peer-groups/${grp.P}`)).relationToMe.connected).toBe(false);
  });
});

describe('1つのトランザクション（PG-7-17）', () => {
  it('PG-7: peer_group_connections への insert を失敗させる → D の最後の approve は 500、D の賛否の行が無い、申請は pending、お知らせは増えず既読にもならない（PG-7-17）', async () => {
    collectLogs();
    const req = await aToW();
    await voteGroupOk(ctx, 'B', req.id, 'approve');
    await voteGroupOk(ctx, 'C', req.id, 'approve');
    await cookieOf(ctx, 'D');
    const before = await stateSnapshotS3(testDb.pool);
    await failInsert(testDb.pool, 'peer_group_connections');
    try {
      await expectError(await voteGroup(ctx, 'D', req.id, 'approve'), 500, 'INTERNAL_ERROR');
    } finally {
      await dropFailInsert(testDb.pool, 'peer_group_connections');
    }
    expect(await stateSnapshotS3(testDb.pool)).toEqual(before);
    expect(await voteRows(req.id)).toBe(2);
  });

  it('PG-7: 段階の進み — B が P から C へ申請した後、group_request_received の insert を失敗させる → A の approve は 500、pending・stage from、A の賛否の行が無い、A の proposed は未読・actionRequired true、C にお知らせが無い（PG-7-17）', async () => {
    collectLogs();
    const req = await requestGroupOk(ctx, 'B', { fromGroupId: grp.P, toPeerId: g.id.C });
    await cookieOf(ctx, 'A');
    await failInsert(testDb.pool, 'notifications', 'group_request_received');
    try {
      await expectError(await voteGroup(ctx, 'A', req.id, 'approve'), 500, 'INTERNAL_ERROR');
    } finally {
      await dropFailInsert(testDb.pool, 'notifications');
    }
    expect(await statusOf(req.id)).toEqual({ status: 'pending', stage: 'from' });
    expect(
      await countOf(
        testDb.pool,
        'SELECT count(*)::int AS n FROM group_connection_votes WHERE request_id = $1 AND peer_id = $2',
        [req.id, g.id.A],
      ),
    ).toBe(0);
    const p = await oneNotice('A', 'group_request_proposed', req.id);
    expect(p.read).toBe(false);
    expect(p.actionRequired).toBe(true);
    await noNotice('C', req.id);
  });
});

describe('本文・401・503（PG-7-20・PG-7-22）', () => {
  function padTo(json: string, n: number): string {
    const b = json + ' '.repeat(n - Buffer.byteLength(json, 'utf8'));
    expect(Buffer.byteLength(b, 'utf8')).toBe(n);
    return b;
  }

  it('PG-7: 本文ちょうど 4096 → 201、4097 → 413、Cookie なしで 4097 → 413、DB 接続エラーの状態で 4097 → 413（DB に問い合わせない）、0xFF を含む → 400（PG-7-20）', async () => {
    const cookie = await cookieOf(ctx, 'C');
    const ok = await call(app(), PATH, {
      method: 'POST',
      cookie,
      rawBody: padTo(JSON.stringify({ toGroupId: grp.P }), LIMIT),
      contentType: 'application/json',
    });
    expect(ok.status).toBe(201);
    const before = await rows();
    const over = padTo(JSON.stringify({ toGroupId: grp.Q }), LIMIT + 1);
    await expectError(
      await call(app(), PATH, { method: 'POST', cookie, rawBody: over, contentType: 'application/json' }),
      413,
      'REQUEST_REJECTED',
    );
    await expectError(
      await call(app(), PATH, { method: 'POST', rawBody: over, contentType: 'application/json' }),
      413,
      'REQUEST_REJECTED',
    );
    const guarded = guardedDb(testDb.pool, 0);
    await expectError(
      await call(makeApp({ db: guarded.db }), PATH, {
        method: 'POST',
        cookie,
        rawBody: over,
        contentType: 'application/json',
      }),
      413,
      'REQUEST_REJECTED',
    );
    expect(guarded.calls()).toBe(0);
    const bytes = utf8With(JSON.stringify({ toGroupId: grp.Q, message: '前@@後' }), '@@', [0xff]);
    await expectError(
      await callBytes(app(), PATH, { cookie, bytes, contentType: 'application/json' }),
      400,
      'VALIDATION_ERROR',
    );
    expect(await rows()).toEqual(before);
  });

  it('PG-7: approve・reject・cancel に 64KB の本文を付けても本文を読まずに通常どおり（PG-7-20）', async () => {
    const req = await aToW();
    const send = async (who: GName, action: string) =>
      call(app(), `${PATH}/${req.id}/${action}`, {
        method: 'POST',
        cookie: await cookieOf(ctx, who),
        rawBody: BIG,
        contentType: 'application/json',
      });
    expect((await send('B', 'approve')).status).toBe(200);
    expect((await send('C', 'reject')).status).toBe(200);
    expect((await send('A', 'cancel')).status).toBe(200);
  });

  it('PG-7: Cookie なしで POST（正しい本文）・approve・reject・cancel → 401。正しい Cookie・DB 接続エラーの状態 → どれも 503（PG-7-22）', async () => {
    const req = await aToW();
    await expectError(await call(app(), PATH, { method: 'POST', json: { toGroupId: grp.P } }), 401, 'UNAUTHENTICATED');
    for (const action of ['approve', 'reject', 'cancel']) {
      await expectError(await call(app(), `${PATH}/${req.id}/${action}`, { method: 'POST' }), 401, 'UNAUTHENTICATED');
    }
    const cookieC = await cookieOf(ctx, 'C');
    const cookieB = await cookieOf(ctx, 'B');
    const before = await stateSnapshotS3(testDb.pool);
    for (const allow of [0, 1]) {
      await expectError(
        await call(makeApp({ db: guardedDb(testDb.pool, allow).db }), PATH, {
          method: 'POST',
          cookie: cookieC,
          json: { toGroupId: grp.P },
        }),
        503,
        'DB_UNAVAILABLE',
      );
      for (const action of ['approve', 'reject', 'cancel']) {
        await expectError(
          await call(makeApp({ db: guardedDb(testDb.pool, allow).db }), `${PATH}/${req.id}/${action}`, {
            method: 'POST',
            cookie: cookieB,
          }),
          503,
          'DB_UNAVAILABLE',
        );
      }
    }
    expect(await stateSnapshotS3(testDb.pool)).toEqual(before);
  });
});

describe('両端の行のロック（PG-7-15 の決定的な確かめ。data-model §2.16。ロックを外すと落ちる）', () => {
  it('PG-7: C と P の行がロックされている間の C → P は待つ。ロック中に C が P のメンバーになって確定すると 409 CONNECT_OWN_GROUP（PG-7-15）', async () => {
    collectLogs();
    await cookieOf(ctx, 'C');
    const lock = await holdRows(testDb.pool, [
      { table: 'peer_groups', id: grp.P },
      { table: 'peers', id: g.id.C },
    ]);
    let res: Response;
    try {
      const pending = requestGroup(ctx, 'C', { toGroupId: grp.P });
      expect(await within(pending)).toBe(STILL_WAITING);
      await lock.client.query('INSERT INTO peer_group_members (group_id, peer_id) VALUES ($1, $2)', [grp.P, g.id.C]);
      await lock.finish(true);
      res = await pending;
    } finally {
      await lock.finish(false);
    }
    await expectError(res, 409, 'CONNECT_OWN_GROUP');
    expect(await countOf(testDb.pool, 'SELECT count(*)::int AS n FROM group_connection_requests')).toBe(0);
  });

  it('PG-7: ロックの順は id の文字列の小さい方から（表をまたいで1つの順）— 大きい方の C の行だけをロックしている間に C → P を送ると、小さい方の P の行は申請の処理がロックしている（PG-7-15）', async () => {
    collectLogs();
    await cookieOf(ctx, 'C');
    expect(grp.P < g.id.C).toBe(true);
    const lock = await holdRows(testDb.pool, [{ table: 'peers', id: g.id.C }]);
    let res: Response;
    try {
      const pending = requestGroup(ctx, 'C', { toGroupId: grp.P });
      expect(await within(pending)).toBe(STILL_WAITING);
      expect(await rowLocked(testDb.pool, { table: 'peer_groups', id: grp.P })).toBe(true);
      await lock.finish(true);
      res = await pending;
    } finally {
      await lock.finish(false);
    }
    expect(res.status).toBe(201);
  });

  it('PG-7: ロックは FOR NO KEY UPDATE（FOR UPDATE ではない）— C と P の行を別の接続が FOR KEY SHARE で持っている間も、C → P は待たずに 201（data-model §2.16。テスト設計レビュー C1 提案13）（PG-7-15）', async () => {
    collectLogs();
    await cookieOf(ctx, 'C');
    const lock = await holdRows(
      testDb.pool,
      [
        { table: 'peer_groups', id: grp.P },
        { table: 'peers', id: g.id.C },
      ],
      'FOR KEY SHARE',
    );
    let res: Response | typeof STILL_WAITING;
    let pending: Promise<Response> | undefined;
    try {
      pending = requestGroup(ctx, 'C', { toGroupId: grp.P });
      res = await within(pending);
    } finally {
      await lock.finish(false);
    }
    if (res === STILL_WAITING) await pending;
    expect(res).not.toBe(STILL_WAITING);
    expect((res as Response).status).toBe(201);
  });

  it('PG-7: 判定の人数はロックを持ったまま数える — A → W に B・C が賛成済み、W の行のロック中に D が approve（待つ）→ ロック中に W に2人足して確定 → D の approve は 200 で pending（3 × 2 > 6 は偽）（PG-7-15）', async () => {
    collectLogs();
    const req = await aToW();
    await voteGroupOk(ctx, 'B', req.id, 'approve');
    await voteGroupOk(ctx, 'C', req.id, 'approve');
    await cookieOf(ctx, 'D');
    const lock = await holdRows(testDb.pool, [{ table: 'peer_groups', id: grp.W }]);
    let res: Response;
    try {
      const pending = voteGroup(ctx, 'D', req.id, 'approve');
      expect(await within(pending)).toBe(STILL_WAITING);
      for (const who of [g.id.E, g.id.F]) {
        await lock.client.query('INSERT INTO peer_group_members (group_id, peer_id) VALUES ($1, $2)', [grp.W, who]);
      }
      await lock.finish(true);
      res = await pending;
    } finally {
      await lock.finish(false);
    }
    expect(res.status).toBe(200);
    const body = (await res.json()) as GroupRequest;
    expect(body.status).toBe('pending');
    expect(body.votes).toMatchObject({ memberCount: 6, majority: 4, approvals: 3 });
    expect(await peerGroupConnected('A', 'W')).toBe(0);
  });
});
