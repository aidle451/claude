// お知らせの種類ごとの形・1件ずつの既読・誘いの結果のお知らせのテスト。受入条件 T3-1-01・T3-1-02・FB2-6-01・FB2-3-01〜FB2-3-03
// （FB2-6-02 は notifications.test.ts の PG-3-04〜PG-3-07 がそのまま成功すること）
// 仕様: spec/openapi.yaml 0.4.0 `Notification`（oneOf）・`POST /notifications/read`、ADR 0009「Sprint 3 設計 追記」、ADR 0010、data-model §2.11
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDb } from '../test/db';
import { type GName, type GraphG, insertGraphG } from '../test/graph-g';
import { collectLogs, expectError, makeApp } from '../test/app-helpers';
import {
  type Ctx,
  type GroupName,
  type Notice,
  createGroupOk,
  dropFailInsert,
  failInsert,
  insertGraphG3,
  inviteOk,
  makeCtx,
  noticesFor,
  noticesOf,
  postAs,
  requestGroupOk,
  requestPeerOk,
  respondInvitation,
  respondInvitationOk,
  respondPeerOk,
  voteGroupOk,
} from '../test/sprint3';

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
});

afterAll(async () => {
  await testDb?.reset();
  await testDb?.pool.end();
});

function app() {
  return makeApp({ db: testDb.db });
}

async function markRead(who: GName, ids: string[]): Promise<Response> {
  return postAs(ctx, who, '/api/v1/notifications/read', { ids });
}

async function find(who: GName, pred: (n: Notice) => boolean): Promise<Notice> {
  const n = (await noticesOf(ctx, who)).notifications.find(pred);
  expect(n, `${who} 宛のお知らせが見つからない`).toBeDefined();
  return n!;
}

const SEVEN = ['actionRequired', 'actor', 'createdAt', 'group', 'id', 'kind', 'read'].sort();
const EIGHT = ['actionRequired', 'actor', 'createdAt', 'group', 'id', 'invitation', 'kind', 'read'].sort();

describe('種類ごとの形（T3-1-01・T3-1-02）', () => {
  it('T3-1: A が N1 を作る → B の group_created がちょうど7項目（invitation が無い）、actionRequired false、group がちょうど {N1, name, 1}、actor A（T3-1-01）', async () => {
    const n1 = await createGroupOk(ctx, 'A', 'N1');
    const n = await find('B', (x) => x.kind === 'group_created' && x.group?.id === n1);
    expect(Object.keys(n).sort()).toEqual(SEVEN);
    expect(n.actionRequired).toBe(false);
    expect(n.group).toEqual({ id: n1, name: 'N1', memberCount: 1 });
    expect(n.actor).toEqual(g.summary.A);
    expect(n.read).toBe(false);
  });

  it('T3-1: A が B を誘う → B の誘いのお知らせがちょうど8項目で actionRequired true・read false。B が承認 → 同じお知らせが actionRequired false・read true・accepted（T3-1-02）', async () => {
    const n1 = await createGroupOk(ctx, 'A', 'N1');
    const inv = await inviteOk(ctx, 'A', n1, 'B');
    const before = await find('B', (x) => x.kind === 'group_invitation' && x.invitation?.id === inv.id);
    expect(Object.keys(before).sort()).toEqual(EIGHT);
    expect(before.actionRequired).toBe(true);
    expect(before.read).toBe(false);
    await respondInvitationOk(ctx, 'B', inv.id, 'accept');
    const after = await find('B', (x) => x.id === before.id);
    expect(after.actionRequired).toBe(false);
    expect(after.read).toBe(true);
    expect(after.invitation).toEqual({ id: inv.id, status: 'accepted' });
  });

  it('T3-1: C を誘い C が辞退 → C の誘いのお知らせが actionRequired false・read true（T3-1-02）', async () => {
    const n1 = await createGroupOk(ctx, 'A', 'N1');
    const inv = await inviteOk(ctx, 'A', n1, 'C');
    await respondInvitationOk(ctx, 'C', inv.id, 'decline');
    const n = await find('C', (x) => x.kind === 'group_invitation' && x.invitation?.id === inv.id);
    expect(n.actionRequired).toBe(false);
    expect(n.read).toBe(true);
    expect(n.invitation!.status).toBe('declined');
  });
});

describe('残りの種類のちょうどの項目（T3-1-01。openapi `Notification` の oneOf の各形。テスト設計レビュー C1 提案16）', () => {
  const WITH_REQUEST = ['actionRequired', 'actor', 'createdAt', 'id', 'kind', 'read', 'request'].sort();
  const WITH_GROUP_REQUEST = ['actionRequired', 'actor', 'createdAt', 'groupRequest', 'id', 'kind', 'read'].sort();

  it('T3-1: group_invitation_declined はちょうど8項目（invitation は id・status）、connection_request_declined はちょうど7項目（request は id・message・status）（T3-1-01）', async () => {
    const n1 = await createGroupOk(ctx, 'A', 'N1');
    const inv = await inviteOk(ctx, 'A', n1, 'C');
    await respondInvitationOk(ctx, 'C', inv.id, 'decline');
    const dec = (await noticesFor(ctx, 'A', 'group_invitation_declined'))[0]!;
    expect(Object.keys(dec).sort()).toEqual(EIGHT);
    expect(Object.keys(dec.invitation!).sort()).toEqual(['id', 'status']);

    const req = await requestPeerOk(ctx, 'A', 'F', 'よろしく');
    await respondPeerOk(ctx, 'F', req.id, 'decline');
    const cd = (await noticesFor(ctx, 'A', 'connection_request_declined', req.id))[0]!;
    expect(Object.keys(cd).sort()).toEqual(WITH_REQUEST);
    expect(Object.keys(cd.request!).sort()).toEqual(['id', 'message', 'status']);
    expect(cd.request).toEqual({ id: req.id, status: 'declined', message: 'よろしく' });
  });

  it('T3-1: group_request_proposed・group_request_accepted・group_request_declined はちょうど7項目（group・invitation・request を持たない）、groupRequest の項目は申請の応答と同じ（T3-1-01）', async () => {
    // proposed: B が P から E へ（stage from）→ A に届く
    const proposedReq = await requestGroupOk(ctx, 'B', { fromGroupId: grp.P, toPeerId: g.id.E });
    // accepted: A → W に B・C・D が賛成 → A に届く（actor D）
    const acceptedReq = await requestGroupOk(ctx, 'A', { toGroupId: grp.W });
    for (const who of ['B', 'C', 'D'] as const) await voteGroupOk(ctx, who, acceptedReq.id, 'approve');
    // declined: C → P に A・B が反対 → C に届く（actor B）
    const declinedReq = await requestGroupOk(ctx, 'C', { toGroupId: grp.P });
    await voteGroupOk(ctx, 'A', declinedReq.id, 'reject');
    expect((await voteGroupOk(ctx, 'B', declinedReq.id, 'reject')).status).toBe('declined');

    const cases: { who: GName; kind: string; id: string; keys: string[] }[] = [
      { who: 'A', kind: 'group_request_proposed', id: proposedReq.id, keys: Object.keys(proposedReq) },
      { who: 'A', kind: 'group_request_accepted', id: acceptedReq.id, keys: Object.keys(acceptedReq) },
      { who: 'C', kind: 'group_request_declined', id: declinedReq.id, keys: Object.keys(declinedReq) },
    ];
    for (const c of cases) {
      const list = await noticesFor(ctx, c.who, c.kind, c.id);
      expect(list, c.kind).toHaveLength(1);
      const n = list[0]!;
      expect(Object.keys(n).sort(), c.kind).toEqual(WITH_GROUP_REQUEST);
      expect(Object.keys(n.groupRequest!).sort(), c.kind).toEqual([...c.keys].sort());
      expect(n.groupRequest!.id, c.kind).toBe(c.id);
    }
  });
});

describe('1件ずつの既読と返事が要るお知らせ（FB2-6-01）', () => {
  it('FB2-6: C が作成と誘いの2つの id を送る → 200 {"unreadCount":1}。作成は既読、誘いは未読のまま。C が辞退 → 誘いも既読、unreadCount 0（FB2-6-01）', async () => {
    const n1 = await createGroupOk(ctx, 'A', 'N1');
    const inv = await inviteOk(ctx, 'A', n1, 'C');
    const created = await find('C', (x) => x.kind === 'group_created' && x.group?.id === n1);
    const invited = await find('C', (x) => x.invitation?.id === inv.id);
    const res = await markRead('C', [created.id, invited.id]);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(JSON.stringify({ unreadCount: 1 }));
    expect((await find('C', (x) => x.id === created.id)).read).toBe(true);
    expect((await find('C', (x) => x.id === invited.id)).read).toBe(false);
    await respondInvitationOk(ctx, 'C', inv.id, 'decline');
    expect((await find('C', (x) => x.id === invited.id)).read).toBe(true);
    expect((await noticesOf(ctx, 'C')).unreadCount).toBe(0);
  });

  it('FB2-6: F 宛の connection_request（A→F）の id を F が送る → 200 で未読のまま（FB2-6-01）', async () => {
    const req = await requestPeerOk(ctx, 'A', 'F');
    const n = (await noticesFor(ctx, 'F', 'connection_request', req.id))[0]!;
    const before = (await noticesOf(ctx, 'F')).unreadCount;
    const res = await markRead('F', [n.id]);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ unreadCount: before });
    expect((await find('F', (x) => x.id === n.id)).read).toBe(false);
  });

  it('FB2-6: 接続の申請 (1) PG-7-01 の後に A が自分の received (2) PG-7-05 の直後（from）に A が自分の proposed を送る → どちらも 200 で件数が変わらず未読のまま（FB2-6-01）', async () => {
    const r1 = await requestGroupOk(ctx, 'C', { toGroupId: grp.P });
    const received = (await noticesFor(ctx, 'A', 'group_request_received', r1.id))[0]!;
    const r2 = await requestGroupOk(ctx, 'B', { fromGroupId: grp.P, toPeerId: g.id.E });
    const proposed = (await noticesFor(ctx, 'A', 'group_request_proposed', r2.id))[0]!;
    const before = (await noticesOf(ctx, 'A')).unreadCount;
    for (const id of [received.id, proposed.id]) {
      const res = await markRead('A', [id]);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ unreadCount: before });
      expect((await find('A', (x) => x.id === id)).read).toBe(false);
    }
  });

  it('FB2-6: (3) PG-7-07 で stage が to になった後、D（Q 側は申請した本人、W 側は未投票）が自分の received を送る → 未読のまま。D が W の側として approve → 既読（FB2-6-01）', async () => {
    const req = await requestGroupOk(ctx, 'D', { fromGroupId: grp.Q, toGroupId: grp.W });
    await voteGroupOk(ctx, 'F', req.id, 'approve');
    const received = (await noticesFor(ctx, 'D', 'group_request_received', req.id))[0]!;
    expect(received.actionRequired).toBe(true);
    const before = (await noticesOf(ctx, 'D')).unreadCount;
    const res = await markRead('D', [received.id]);
    expect(await res.json()).toEqual({ unreadCount: before });
    expect((await find('D', (x) => x.id === received.id)).read).toBe(false);
    await voteGroupOk(ctx, 'D', req.id, 'approve');
    expect((await find('D', (x) => x.id === received.id)).read).toBe(true);
  });
});

describe('誘いの結果を誘った本人へ（FB2-3-01〜FB2-3-03）', () => {
  it('FB2-3: B が承認 → A に group_invitation_accepted がちょうど1件（actor B・group {N1, name, 2}・invitation {id, accepted}・未読・actionRequired false・8項目）。B には増えない。DB の行が誘いと合う（FB2-3-01）', async () => {
    const n1 = await createGroupOk(ctx, 'A', 'N1');
    const inv = await inviteOk(ctx, 'A', n1, 'B');
    const bBefore = (await noticesOf(ctx, 'B')).notifications.length;
    await respondInvitationOk(ctx, 'B', inv.id, 'accept');
    const list = await noticesFor(ctx, 'A', 'group_invitation_accepted');
    expect(list).toHaveLength(1);
    const n = list[0]!;
    expect(Object.keys(n).sort()).toEqual(EIGHT);
    expect(n.actor).toEqual(g.summary.B);
    expect(n.group).toEqual({ id: n1, name: 'N1', memberCount: 2 });
    expect(n.invitation).toEqual({ id: inv.id, status: 'accepted' });
    expect(n.read).toBe(false);
    expect(n.actionRequired).toBe(false);
    expect((await noticesOf(ctx, 'B')).notifications).toHaveLength(bBefore);
    const row = await testDb.pool.query<{ ok: boolean }>(
      `SELECT (n.group_id = i.group_id AND n.actor_peer_id = i.to_peer_id AND n.recipient_peer_id = i.from_peer_id) AS ok
         FROM notifications n JOIN group_invitations i ON i.id = n.invitation_id
        WHERE n.kind = 'group_invitation_accepted' AND i.id = $1`,
      [inv.id],
    );
    expect(row.rows).toEqual([{ ok: true }]);
  });

  it('FB2-3: C が辞退 → A に group_invitation_declined がちょうど1件（actor C・declined）。メンバーの B が D を誘い D が承認 → accepted は B にだけ届き、A には届かない（FB2-3-02）', async () => {
    const n1 = await createGroupOk(ctx, 'A', 'N1');
    const invC = await inviteOk(ctx, 'A', n1, 'C');
    await respondInvitationOk(ctx, 'C', invC.id, 'decline');
    const dec = await noticesFor(ctx, 'A', 'group_invitation_declined');
    expect(dec).toHaveLength(1);
    expect(dec[0]!.actor).toEqual(g.summary.C);
    expect(dec[0]!.invitation).toEqual({ id: invC.id, status: 'declined' });
    const invB = await inviteOk(ctx, 'A', n1, 'B');
    await respondInvitationOk(ctx, 'B', invB.id, 'accept');
    const invD = await inviteOk(ctx, 'B', n1, 'D');
    await respondInvitationOk(ctx, 'D', invD.id, 'accept');
    const toB = await noticesFor(ctx, 'B', 'group_invitation_accepted');
    expect(toB.map((n) => n.invitation!.id)).toEqual([invD.id]);
    const toA = await noticesFor(ctx, 'A', 'group_invitation_accepted');
    expect(toA.map((n) => n.invitation!.id)).toEqual([invB.id]);
  });

  it('FB2-3: group_invitation_accepted の insert を失敗させる → B の承認は 500 INTERNAL_ERROR（本文ちょうど）、B はメンバーでない、誘いは pending、B の誘いのお知らせは未読のまま（FB2-3-03）', async () => {
    collectLogs();
    const n1 = await createGroupOk(ctx, 'A', 'N1');
    const inv = await inviteOk(ctx, 'A', n1, 'B');
    await noticesOf(ctx, 'B');
    await failInsert(testDb.pool, 'notifications', 'group_invitation_accepted');
    try {
      await expectError(await respondInvitation(ctx, 'B', inv.id, 'accept'), 500, 'INTERNAL_ERROR');
    } finally {
      await dropFailInsert(testDb.pool, 'notifications');
    }
    const m = await testDb.pool.query('SELECT 1 FROM peer_group_members WHERE group_id = $1 AND peer_id = $2', [
      n1,
      g.id.B,
    ]);
    expect(m.rows).toHaveLength(0);
    const st = await testDb.pool.query<{ status: string }>('SELECT status FROM group_invitations WHERE id = $1', [
      inv.id,
    ]);
    expect(st.rows[0]!.status).toBe('pending');
    expect((await find('B', (x) => x.invitation?.id === inv.id)).read).toBe(false);
  });
});
