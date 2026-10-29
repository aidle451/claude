// 接続の申請の途中でメンバーが増える・誘いと返事待ちの申請・同時の操作のテスト。受入条件 PG-7-13・PG-7-15・PG-7-23・PG-7-24
// 仕様: spec/openapi.yaml 0.4.0 `POST /group-invitations/{id}/accept`（加わった人へのお知らせ・409 PENDING_REQUEST_WITH_GROUP）、
// `POST /peer-groups/{id}/invitations`、ADR 0010（ユーザー決定 4・設計レビューの指摘1）、data-model §2.10・§2.16
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDb } from '../test/db';
import { type GName, type GraphG, insertGraphG } from '../test/graph-g';
import { collectLogs, expectError, makeApp } from '../test/app-helpers';
import {
  type Ctx,
  type GroupName,
  type GroupRequest,
  STILL_WAITING,
  addMember,
  cookieOf,
  countOf,
  dropFailInsert,
  failInsert,
  getJson,
  holdRows,
  insertGraphG3,
  invite,
  inviteOk,
  makeCtx,
  noticesFor,
  noticesOf,
  requestGroup,
  requestGroupOk,
  respondInvitation,
  respondInvitationOk,
  stateSnapshotS3,
  voteGroup,
  voteGroupOk,
  within,
} from '../test/sprint3';

let testDb: Awaited<ReturnType<typeof createTestDb>>;
let g: GraphG;
let grp: Record<GroupName, string>;
let ctx: Ctx;

async function freshG3() {
  await testDb.reset();
  g = await insertGraphG(testDb.pool);
  grp = await insertGraphG3(testDb.pool, g);
  ctx = makeCtx(app, g);
}

beforeAll(async () => {
  testDb = await createTestDb();
});

beforeEach(async () => {
  await freshG3();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await dropFailInsert(testDb.pool, 'notifications');
});

afterAll(async () => {
  await testDb?.reset();
  await testDb?.pool.end();
});

function app() {
  return makeApp({ db: testDb.db });
}

async function isMember(group: GroupName, who: GName): Promise<boolean> {
  return (
    (await countOf(
      testDb.pool,
      'SELECT count(*)::int AS n FROM peer_group_members WHERE group_id = $1 AND peer_id = $2',
      [grp[group], g.id[who]],
    )) === 1
  );
}

async function invitationStatus(id: string): Promise<string> {
  const res = await testDb.pool.query<{ status: string }>('SELECT status FROM group_invitations WHERE id = $1', [id]);
  return res.rows[0]!.status;
}

async function requestNotices(who: GName, requestId: string) {
  return (await noticesOf(ctx, who)).notifications.filter((n) => n.groupRequest?.id === requestId);
}

const PENDING_WITH_GROUP = 'PENDING_REQUEST_WITH_GROUP';

describe('途中でメンバーが増える（PG-7-13）', () => {
  it('PG-7: (1) 相手側・段階 to — A → Q に D が approve（1/3）→ D が X を誘い X が承認（4人）→ X にこの申請の received がちょうど1件（actor A・未読・actionRequired true・votes 4/3/1・myVote null・canVote true）。X の unreadCount は承認の前と同じ（PG-7-13）', async () => {
    const req = await requestGroupOk(ctx, 'A', { toGroupId: grp.Q });
    await voteGroupOk(ctx, 'D', req.id, 'approve');
    const inv = await inviteOk(ctx, 'D', grp.Q, 'X');
    const unreadBefore = (await noticesOf(ctx, 'X')).unreadCount;
    await respondInvitationOk(ctx, 'X', inv.id, 'accept');
    const list = await requestNotices('X', req.id);
    expect(list.map((n) => n.kind)).toEqual(['group_request_received']);
    const n = list[0]!;
    expect(n.actor).toEqual(g.summary.A);
    expect(n.read).toBe(false);
    expect(n.actionRequired).toBe(true);
    expect(n.groupRequest!.votes).toEqual({
      side: 'to',
      memberCount: 4,
      majority: 3,
      approvals: 1,
      rejections: 0,
      myVote: null,
      canVote: true,
    });
    expect((await noticesOf(ctx, 'X')).unreadCount).toBe(unreadBefore);
    const detail = await getJson<{ connectionRequests: GroupRequest[] }>(ctx, 'F', `/api/v1/peer-groups/${grp.Q}`);
    expect(detail.connectionRequests[0]!.votes).toMatchObject({ memberCount: 4, majority: 3 });
  });

  it('PG-7: (1) の続き — F が approve → pending（2 × 2 > 4 は偽）→ X が approve → accepted。X の received は既読、accepted（actor X）は A・D・F・E に1件ずつで X には無い（PG-7-13）', async () => {
    const req = await requestGroupOk(ctx, 'A', { toGroupId: grp.Q });
    await voteGroupOk(ctx, 'D', req.id, 'approve');
    await addMember(ctx, 'D', grp.Q, 'X');
    expect((await voteGroupOk(ctx, 'F', req.id, 'approve')).status).toBe('pending');
    expect((await voteGroupOk(ctx, 'X', req.id, 'approve')).status).toBe('accepted');
    const r = (await noticesFor(ctx, 'X', 'group_request_received', req.id))[0]!;
    expect(r.read).toBe(true);
    expect(r.actionRequired).toBe(false);
    for (const who of ['A', 'D', 'F', 'E'] as const) {
      const acc = await noticesFor(ctx, who, 'group_request_accepted', req.id);
      expect(acc, who).toHaveLength(1);
      expect(acc[0]!.actor, who).toEqual(g.summary.X);
    }
    expect(await noticesFor(ctx, 'X', 'group_request_accepted', req.id)).toEqual([]);
  });

  it('PG-7: (2) 申請する側・段階 from — B が P から C へ（1/2）→ B が E を誘い E が承認（3人）→ E に proposed がちょうど1件（actor B・votes from/3/2/1）、C には何も無い → A が approve → stage to、E の proposed が既読、C に received（PG-7-13）', async () => {
    const req = await requestGroupOk(ctx, 'B', { fromGroupId: grp.P, toPeerId: g.id.C });
    await addMember(ctx, 'B', grp.P, 'E');
    const list = await requestNotices('E', req.id);
    expect(list.map((n) => n.kind)).toEqual(['group_request_proposed']);
    expect(list[0]!.actor).toEqual(g.summary.B);
    expect(list[0]!.actionRequired).toBe(true);
    expect(list[0]!.groupRequest!.votes).toMatchObject({ side: 'from', memberCount: 3, majority: 2, approvals: 1 });
    expect(await requestNotices('C', req.id)).toEqual([]);
    expect((await voteGroupOk(ctx, 'A', req.id, 'approve')).stage).toBe('to');
    const after = (await requestNotices('E', req.id))[0]!;
    expect(after.read).toBe(true);
    expect(after.actionRequired).toBe(false);
    expect((await requestNotices('C', req.id)).map((n) => n.kind)).toEqual(['group_request_received']);
  });

  it('PG-7: (3) 送らない場合 — D が Q から W へ（from）→ A が W に加わる → A にお知らせ無し → F approve で to、W の B・C・D・X・A に received → C が Q に加わっても received の1件のまま（PG-7-13）', async () => {
    const req = await requestGroupOk(ctx, 'D', { fromGroupId: grp.Q, toGroupId: grp.W });
    await addMember(ctx, 'B', grp.W, 'A');
    expect(await requestNotices('A', req.id)).toEqual([]);
    await voteGroupOk(ctx, 'F', req.id, 'approve');
    for (const who of ['B', 'C', 'D', 'X', 'A'] as const) {
      expect((await noticesFor(ctx, who, 'group_request_received', req.id)).length, who).toBe(1);
    }
    await addMember(ctx, 'D', grp.Q, 'C');
    expect((await requestNotices('C', req.id)).map((n) => n.kind)).toEqual(['group_request_received']);
  });

  it('PG-7: (3) PG-7-02 の成立の後に W に E を誘い E が承認 → E にその申請のお知らせは無い（PG-7-13）', async () => {
    const req = await requestGroupOk(ctx, 'A', { toGroupId: grp.W });
    for (const who of ['B', 'C', 'D'] as const) await voteGroupOk(ctx, who, req.id, 'approve');
    await addMember(ctx, 'B', grp.W, 'E');
    expect(await requestNotices('E', req.id)).toEqual([]);
  });
});

describe('加わった時のお知らせは誘いの承認と同じトランザクション（PG-7-23）', () => {
  it('PG-7: A → Q に D が approve の後、group_request_received の insert を失敗させる → X の誘いの承認は 500、X はメンバーでない、誘いは pending、誘いのお知らせは未読、D に group_invitation_accepted が無い、X に received が無い（PG-7-23）', async () => {
    collectLogs();
    const req = await requestGroupOk(ctx, 'A', { toGroupId: grp.Q });
    await voteGroupOk(ctx, 'D', req.id, 'approve');
    const inv = await inviteOk(ctx, 'D', grp.Q, 'X');
    await cookieOf(ctx, 'X');
    await failInsert(testDb.pool, 'notifications', 'group_request_received');
    try {
      await expectError(await respondInvitation(ctx, 'X', inv.id, 'accept'), 500, 'INTERNAL_ERROR');
    } finally {
      await dropFailInsert(testDb.pool, 'notifications');
    }
    expect(await isMember('Q', 'X')).toBe(false);
    expect(await invitationStatus(inv.id)).toBe('pending');
    const invNotice = (await noticesOf(ctx, 'X')).notifications.find((n) => n.invitation?.id === inv.id)!;
    expect(invNotice.read).toBe(false);
    expect(await noticesFor(ctx, 'D', 'group_invitation_accepted')).toEqual([]);
    expect(await requestNotices('X', req.id)).toEqual([]);
  });
});

describe('誘いと返事待ちの接続の申請（PG-7-24）', () => {
  it('PG-7: (1) 誘う時・ピア → グループ — C が P へ申請（to）→ A が C を誘う → 409 PENDING_REQUEST_WITH_GROUP（本文ちょうど）、誘い・お知らせが増えない（PG-7-24）', async () => {
    await requestGroupOk(ctx, 'C', { toGroupId: grp.P });
    const before = await stateSnapshotS3(testDb.pool);
    await expectError(await invite(ctx, 'A', grp.P, 'C'), 409, PENDING_WITH_GROUP);
    expect(await stateSnapshotS3(testDb.pool)).toEqual(before);
  });

  it('PG-7: (2) 誘う時・グループ → ピア — B が P から C へ（from）→ A が C を誘う → 409。A が approve して to になった後も 409（PG-7-24）', async () => {
    const req = await requestGroupOk(ctx, 'B', { fromGroupId: grp.P, toPeerId: g.id.C });
    await expectError(await invite(ctx, 'A', grp.P, 'C'), 409, PENDING_WITH_GROUP);
    await voteGroupOk(ctx, 'A', req.id, 'approve');
    await expectError(await invite(ctx, 'A', grp.P, 'C'), 409, PENDING_WITH_GROUP);
  });

  it('PG-7: (3) 承認の時・ピア → グループ — A が C を誘う → C が P へ申請 → 201 → C が誘いを承認 → 409、何も変わらない。C が申請を cancel → 承認 → 200、(C, P) の接続は無い（PG-7-24）', async () => {
    const inv = await inviteOk(ctx, 'A', grp.P, 'C');
    const req = await requestGroupOk(ctx, 'C', { toGroupId: grp.P });
    const before = await stateSnapshotS3(testDb.pool);
    await expectError(await respondInvitation(ctx, 'C', inv.id, 'accept'), 409, PENDING_WITH_GROUP);
    expect(await stateSnapshotS3(testDb.pool)).toEqual(before);
    expect(await isMember('P', 'C')).toBe(false);
    expect(await invitationStatus(inv.id)).toBe('pending');
    const invNotice = (await noticesOf(ctx, 'C')).notifications.find((n) => n.invitation?.id === inv.id)!;
    expect(invNotice.read).toBe(false);
    expect(invNotice.actionRequired).toBe(true);
    expect(await noticesFor(ctx, 'A', 'group_invitation_accepted')).toEqual([]);
    expect((await noticesOf(ctx, 'C')).notifications.filter((n) => n.kind.startsWith('group_request_'))).toEqual([]);
    await voteGroupOk(ctx, 'C', req.id, 'cancel');
    await respondInvitationOk(ctx, 'C', inv.id, 'accept');
    expect(await isMember('P', 'C')).toBe(true);
    expect(
      await countOf(
        testDb.pool,
        'SELECT count(*)::int AS n FROM peer_group_connections WHERE peer_id = $1 AND group_id = $2',
        [g.id.C, grp.P],
      ),
    ).toBe(0);
  });

  it('PG-7: (4) 承認の時・グループ → ピア — A が C を誘う → B が P から C へ → A が approve（to）→ C の誘いの承認 → 409 → C が reject（declined）→ 承認 → 200（PG-7-24）', async () => {
    const inv = await inviteOk(ctx, 'A', grp.P, 'C');
    const req = await requestGroupOk(ctx, 'B', { fromGroupId: grp.P, toPeerId: g.id.C });
    await voteGroupOk(ctx, 'A', req.id, 'approve');
    await expectError(await respondInvitation(ctx, 'C', inv.id, 'accept'), 409, PENDING_WITH_GROUP);
    expect((await voteGroupOk(ctx, 'C', req.id, 'reject')).status).toBe('declined');
    await respondInvitationOk(ctx, 'C', inv.id, 'accept');
    expect(await isMember('P', 'C')).toBe(true);
  });

  it('PG-7: (4) stage from の間に C が承認 → 409、B が cancel した後に C が承認 → 200（PG-7-24）', async () => {
    const inv = await inviteOk(ctx, 'A', grp.P, 'C');
    const req = await requestGroupOk(ctx, 'B', { fromGroupId: grp.P, toPeerId: g.id.C });
    await expectError(await respondInvitation(ctx, 'C', inv.id, 'accept'), 409, PENDING_WITH_GROUP);
    await voteGroupOk(ctx, 'B', req.id, 'cancel');
    await respondInvitationOk(ctx, 'C', inv.id, 'accept');
  });

  it('PG-7: (5) 断らない場合 — 申請が返事待ちの間の誘いの辞退は 200。C と P の接続の後に誘う → 201、承認 → 200（network に memberships と groupConnections の両方の P-C）（PG-7-24）', async () => {
    const inv = await inviteOk(ctx, 'A', grp.P, 'C');
    const req = await requestGroupOk(ctx, 'C', { toGroupId: grp.P });
    await respondInvitationOk(ctx, 'C', inv.id, 'decline');
    await voteGroupOk(ctx, 'C', req.id, 'cancel');
    const conn = await requestGroupOk(ctx, 'B', { fromGroupId: grp.P, toPeerId: g.id.C });
    await voteGroupOk(ctx, 'A', conn.id, 'approve');
    await voteGroupOk(ctx, 'C', conn.id, 'approve');
    const again = await inviteOk(ctx, 'A', grp.P, 'C');
    await respondInvitationOk(ctx, 'C', again.id, 'accept');
    // 確かめる順序（テスト設計レビュー C1 提案12）: メンバーかつ接続の C が P へ・A が P から C へ申請すると、
    // 接続の確かめ（ALREADY_CONNECTED）より先にメンバーの確かめ（CONNECT_OWN_GROUP）で断る（openapi の確かめる順序）
    await expectError(await requestGroup(ctx, 'C', { toGroupId: grp.P }), 409, 'CONNECT_OWN_GROUP');
    await expectError(await requestGroup(ctx, 'A', { fromGroupId: grp.P, toPeerId: g.id.C }), 409, 'CONNECT_OWN_GROUP');
    type Net = { memberships: { group: string; peer: string }[]; groupConnections: { group: string; peer: string }[] };
    const net = await getJson<Net>(ctx, 'A', `/api/v1/peers/${g.id.A}/network?depth=1`);
    expect(net.memberships.some((m) => m.group === grp.P && m.peer === g.id.C)).toBe(true);
    expect(net.groupConnections.some((m) => m.group === grp.P && m.peer === g.id.C)).toBe(true);
  });

  it('PG-7: (5) 端がグループどうし（X が R から P）・別のグループとの申請（E が W へ）の間は、その人を P に誘える・承認できる（PG-7-24）', async () => {
    await requestGroupOk(ctx, 'X', { fromGroupId: grp.R, toGroupId: grp.P });
    const invX = await inviteOk(ctx, 'A', grp.P, 'X');
    await respondInvitationOk(ctx, 'X', invX.id, 'accept');
    await requestGroupOk(ctx, 'E', { toGroupId: grp.W });
    expect((await invite(ctx, 'A', grp.P, 'E')).status).toBe(201);
  });

  it('PG-7: (6) 確かめる順序 — 返事待ちの誘いと申請の両方がある時の誘い → 409 INVITATION_ALREADY_PENDING。辞退済みの誘いの承認 → 409 INVITATION_NOT_PENDING。B が C の誘いを承認 → 403（PG-7-24）', async () => {
    const inv = await inviteOk(ctx, 'A', grp.P, 'C');
    await requestGroupOk(ctx, 'C', { toGroupId: grp.P });
    await expectError(await invite(ctx, 'A', grp.P, 'C'), 409, 'INVITATION_ALREADY_PENDING');
    await expectError(await respondInvitation(ctx, 'B', inv.id, 'accept'), 403, 'FORBIDDEN');
    await respondInvitationOk(ctx, 'C', inv.id, 'decline');
    await expectError(await respondInvitation(ctx, 'C', inv.id, 'accept'), 409, 'INVITATION_NOT_PENDING');
  });

  it('PG-7: (7) 同時 — A が C を誘った後、C の誘いの承認と C の P への申請を同時（10回）→「承認 200・申請 409 CONNECT_OWN_GROUP」か「申請 201・承認 409 PENDING_REQUEST_WITH_GROUP」。メンバーかつ返事待ち・接続、にならない（PG-7-24）', async () => {
    collectLogs();
    for (let r = 0; r < 10; r += 1) {
      await freshG3();
      const inv = await inviteOk(ctx, 'A', grp.P, 'C');
      await cookieOf(ctx, 'C');
      const [acc, req] = await Promise.all([
        respondInvitation(ctx, 'C', inv.id, 'accept'),
        requestGroup(ctx, 'C', { toGroupId: grp.P }),
      ]);
      const pair = `${acc.status}/${req.status}`;
      expect(['200/409', '409/201'], `回 ${r}`).toContain(pair);
      if (pair === '200/409') await expectError(req, 409, 'CONNECT_OWN_GROUP');
      else await expectError(acc, 409, PENDING_WITH_GROUP);
      const member = await isMember('P', 'C');
      const pendingOrConnected =
        (await countOf(
          testDb.pool,
          "SELECT count(*)::int AS n FROM group_connection_requests WHERE status = 'pending' AND from_peer_id = $1 AND to_group_id = $2",
          [g.id.C, grp.P],
        )) +
        (await countOf(
          testDb.pool,
          'SELECT count(*)::int AS n FROM peer_group_connections WHERE peer_id = $1 AND group_id = $2',
          [g.id.C, grp.P],
        ));
      expect(member && pendingOrConnected > 0, `回 ${r}`).toBe(false);
    }
  });
});

describe('誘い・誘いの承認はグループの行のロックの中で確かめる（PG-7-24・PG-7-15 の決定的な確かめ。data-model §2.10・§2.16。ロックを外すと落ちる）', () => {
  // テスト設計レビュー C1 要修正1。Promise.all の10回くり返し（PG-7-24 (7)・PG-7-15 (4)）は割り込みの時機がそろわないと当たらないので、
  // 別の接続で P（または Q）の行を持ったまま、その間に申請の行を入れる・終わらせる。
  // 次のどの誤りでも落ちる: (i) グループの行をロックしない（待たずに返る → STILL_WAITING にならない）
  // (ii) 返事待ちの申請の確かめ・加わった人へのお知らせの問い合わせをロックの前に行う（ロックの前の古い読みで 200・お知らせありになる）
  async function insertPendingCtoP(client: pg.PoolClient) {
    await client.query(
      "INSERT INTO group_connection_requests (from_peer_id, to_group_id, requested_by, status, stage) VALUES ($1, $2, $1, 'pending', 'to')",
      [g.id.C, grp.P],
    );
  }

  it('PG-7: (a) 誘いの承認 — A が P に C を誘った後、P の行のロック中に C が承認（待つ）→ ロック中に C → P の返事待ちの申請が入って確定 → 承認は 409 PENDING_REQUEST_WITH_GROUP、C はメンバーでない、誘いは pending（PG-7-24）', async () => {
    collectLogs();
    const inv = await inviteOk(ctx, 'A', grp.P, 'C');
    await cookieOf(ctx, 'C');
    const lock = await holdRows(testDb.pool, [{ table: 'peer_groups', id: grp.P }]);
    let res: Response;
    try {
      const pending = respondInvitation(ctx, 'C', inv.id, 'accept');
      expect(await within(pending)).toBe(STILL_WAITING);
      await insertPendingCtoP(lock.client);
      await lock.finish(true);
      res = await pending;
    } finally {
      await lock.finish(false);
    }
    await expectError(res, 409, PENDING_WITH_GROUP);
    expect(await isMember('P', 'C')).toBe(false);
    expect(await invitationStatus(inv.id)).toBe('pending');
    expect(await noticesFor(ctx, 'A', 'group_invitation_accepted')).toEqual([]);
  });

  it('PG-7: (b) 誘う時 — P の行のロック中に A が C を誘う（待つ）→ ロック中に C → P の返事待ちの申請が入って確定 → 誘いは 409 PENDING_REQUEST_WITH_GROUP、誘い・誘いのお知らせが増えない（PG-7-24）', async () => {
    collectLogs();
    await cookieOf(ctx, 'A');
    const invitationsBefore = await countOf(testDb.pool, 'SELECT count(*)::int AS n FROM group_invitations');
    const lock = await holdRows(testDb.pool, [{ table: 'peer_groups', id: grp.P }]);
    let res: Response;
    try {
      const pending = invite(ctx, 'A', grp.P, 'C');
      expect(await within(pending)).toBe(STILL_WAITING);
      await insertPendingCtoP(lock.client);
      await lock.finish(true);
      res = await pending;
    } finally {
      await lock.finish(false);
    }
    await expectError(res, 409, PENDING_WITH_GROUP);
    expect(await countOf(testDb.pool, 'SELECT count(*)::int AS n FROM group_invitations')).toBe(invitationsBefore);
    expect(
      await countOf(
        testDb.pool,
        "SELECT count(*)::int AS n FROM notifications WHERE kind = 'group_invitation' AND recipient_peer_id = $1",
        [g.id.C],
      ),
    ).toBe(0);
  });

  it('PG-7: (c) 加わった人へのお知らせ — A → Q に D が approve、D が X を誘った後、Q の行のロック中に X が承認（待つ）→ ロック中に申請が accepted になって確定 → 承認は 200、X にこの申請のお知らせが無い（PG-7-15 (4) の (i) の組み合わせ）（PG-7-15）', async () => {
    collectLogs();
    const req = await requestGroupOk(ctx, 'A', { toGroupId: grp.Q });
    await voteGroupOk(ctx, 'D', req.id, 'approve');
    const inv = await inviteOk(ctx, 'D', grp.Q, 'X');
    await cookieOf(ctx, 'X');
    const lock = await holdRows(testDb.pool, [{ table: 'peer_groups', id: grp.Q }]);
    let res: Response;
    try {
      const pending = respondInvitation(ctx, 'X', inv.id, 'accept');
      expect(await within(pending)).toBe(STILL_WAITING);
      await lock.client.query(
        "UPDATE group_connection_requests SET status = 'accepted', responded_at = now() WHERE id = $1",
        [req.id],
      );
      await lock.finish(true);
      res = await pending;
    } finally {
      await lock.finish(false);
    }
    expect(res.status).toBe(200);
    expect(await isMember('Q', 'X')).toBe(true);
    expect(await requestNotices('X', req.id)).toEqual([]);
    expect(
      await countOf(
        testDb.pool,
        'SELECT count(*)::int AS n FROM notifications WHERE recipient_peer_id = $1 AND group_request_id = $2',
        [g.id.X, req.id],
      ),
    ).toBe(0);
  });
});

describe('同時の操作（PG-7-15。Promise.all で送り、10回くり返す。500・デッドロックが無い）', () => {
  const ROUNDS = 10;

  it('PG-7: (1) A → W に B・C が賛成済み → D と X が同時に approve → 1つが 200 accepted、もう1つが 409 REQUEST_NOT_PENDING。接続は1行、成立のお知らせは受け取る人ごとに1件（PG-7-15）', async () => {
    collectLogs();
    for (let r = 0; r < ROUNDS; r += 1) {
      await freshG3();
      const req = await requestGroupOk(ctx, 'A', { toGroupId: grp.W });
      await voteGroupOk(ctx, 'B', req.id, 'approve');
      await voteGroupOk(ctx, 'C', req.id, 'approve');
      await cookieOf(ctx, 'D');
      await cookieOf(ctx, 'X');
      const [d, x] = await Promise.all([
        voteGroup(ctx, 'D', req.id, 'approve'),
        voteGroup(ctx, 'X', req.id, 'approve'),
      ]);
      expect([d.status, x.status].sort(), `回 ${r}`).toEqual([200, 409]);
      await expectError(d.status === 409 ? d : x, 409, 'REQUEST_NOT_PENDING');
      expect(((await (d.status === 200 ? d : x).json()) as GroupRequest).status, `回 ${r}`).toBe('accepted');
      expect(await countOf(testDb.pool, 'SELECT count(*)::int AS n FROM peer_group_connections'), `回 ${r}`).toBe(1);
      const dup = await countOf(
        testDb.pool,
        "SELECT count(*)::int AS n FROM (SELECT recipient_peer_id FROM notifications WHERE kind = 'group_request_accepted' GROUP BY recipient_peer_id HAVING count(*) > 1) t",
      );
      expect(dup, `回 ${r}`).toBe(0);
    }
  });

  it('PG-7: (2) A が W へ、B が W から A へ、を同時 → 1つが 201、もう1つが 409 REQUEST_ALREADY_PENDING（PG-7-15）', async () => {
    collectLogs();
    for (let r = 0; r < ROUNDS; r += 1) {
      await freshG3();
      await cookieOf(ctx, 'A');
      await cookieOf(ctx, 'B');
      const [ra, rb] = await Promise.all([
        requestGroup(ctx, 'A', { toGroupId: grp.W }),
        requestGroup(ctx, 'B', { fromGroupId: grp.W, toPeerId: g.id.A }),
      ]);
      expect([ra.status, rb.status].sort(), `回 ${r}`).toEqual([201, 409]);
      await expectError(ra.status === 409 ? ra : rb, 409, 'REQUEST_ALREADY_PENDING');
      expect(
        await countOf(testDb.pool, "SELECT count(*)::int AS n FROM group_connection_requests WHERE status = 'pending'"),
        `回 ${r}`,
      ).toBe(1);
    }
  });

  it('PG-7: (3) D の approve（成立の最後の1人）と A の cancel を同時 → 片方だけが成功し、accepted なら接続1行、cancelled なら0行（PG-7-15）', async () => {
    collectLogs();
    for (let r = 0; r < ROUNDS; r += 1) {
      await freshG3();
      const req = await requestGroupOk(ctx, 'A', { toGroupId: grp.W });
      await voteGroupOk(ctx, 'B', req.id, 'approve');
      await voteGroupOk(ctx, 'C', req.id, 'approve');
      await cookieOf(ctx, 'D');
      const [d, c] = await Promise.all([voteGroup(ctx, 'D', req.id, 'approve'), voteGroup(ctx, 'A', req.id, 'cancel')]);
      expect([d.status, c.status].sort(), `回 ${r}`).toEqual([200, 409]);
      const st = await testDb.pool.query<{ status: string }>(
        'SELECT status FROM group_connection_requests WHERE id = $1',
        [req.id],
      );
      const status = st.rows[0]!.status;
      expect(status, `回 ${r}`).toBe(d.status === 200 ? 'accepted' : 'cancelled');
      expect(await countOf(testDb.pool, 'SELECT count(*)::int AS n FROM peer_group_connections'), `回 ${r}`).toBe(
        status === 'accepted' ? 1 : 0,
      );
    }
  });

  it('PG-7: (4) A → Q に D が approve、D が X を誘った後、F の approve と X の誘いの承認を同時 → どちらも 200。(i) accepted で X にこの申請のお知らせ無し か (ii) pending で X に未読の received 1件（votes 4/3/2）のどちらか（PG-7-15）', async () => {
    collectLogs();
    for (let r = 0; r < ROUNDS; r += 1) {
      await freshG3();
      const req = await requestGroupOk(ctx, 'A', { toGroupId: grp.Q });
      await voteGroupOk(ctx, 'D', req.id, 'approve');
      const inv = await inviteOk(ctx, 'D', grp.Q, 'X');
      await cookieOf(ctx, 'F');
      await cookieOf(ctx, 'X');
      const [f, x] = await Promise.all([
        voteGroup(ctx, 'F', req.id, 'approve'),
        respondInvitation(ctx, 'X', inv.id, 'accept'),
      ]);
      expect([f.status, x.status], `回 ${r}`).toEqual([200, 200]);
      const st = await testDb.pool.query<{ status: string }>(
        'SELECT status FROM group_connection_requests WHERE id = $1',
        [req.id],
      );
      const xs = await requestNotices('X', req.id);
      if (st.rows[0]!.status === 'accepted') {
        expect(xs, `回 ${r}`).toEqual([]);
      } else {
        expect(st.rows[0]!.status, `回 ${r}`).toBe('pending');
        expect(
          xs.map((n) => n.kind),
          `回 ${r}`,
        ).toEqual(['group_request_received']);
        expect(xs[0]!.read, `回 ${r}`).toBe(false);
        expect(xs[0]!.actionRequired, `回 ${r}`).toBe(true);
        expect(xs[0]!.groupRequest!.votes, `回 ${r}`).toMatchObject({ memberCount: 4, majority: 3, approvals: 2 });
      }
    }
  });
});
