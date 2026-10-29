// ピアグループへの誘い・承認・辞退のテスト。受入条件 PG-4-01〜PG-4-09・PG-4-11（PG-4-10 は db/schema-groups.test.ts）
// 仕様: spec/openapi.yaml 0.3.0 `POST /peer-groups/{id}/invitations`・`POST /group-invitations/{id}/accept`・`/decline`、
// ADR 0009、data-model §2.10（グループの行のロック・部分ユニーク 23505 → 409）・§2.11（誘いのお知らせの不変条件）
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDb } from '../test/db';
import { type GName, type GraphG, countRows, insertGraphG } from '../test/graph-g';
import { call, callBytes, collectLogs, expectError, guardedDb, login, makeApp } from '../test/app-helpers';

type PeerSummary = { id: string; name: string; affiliation: string; subnet: string };
type Invitation = {
  id: string;
  group: { id: string; name: string; memberCount: number };
  from: PeerSummary;
  to: PeerSummary;
  status: string;
  createdAt: string;
  respondedAt: string | null;
};
type Notice = {
  id: string;
  kind: string;
  read: boolean;
  group: { id: string; name: string; memberCount: number };
  actor: PeerSummary;
  invitation: { id: string; status: string } | null;
};

const UUID_LOWER = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ISO_Z = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/;
const MISSING_ID = '00000000-0000-4000-8000-000000000000';
/** 誘いの本文の上限（UTF-8 のバイト数） */
const LIMIT = 1024;
/** 誘い・承認・辞退で状態が変わるテーブル */
const STATE_TABLES = ['peer_group_members', 'group_invitations', 'notifications'];

let testDb: Awaited<ReturnType<typeof createTestDb>>;
let g: GraphG;
let cookies: Partial<Record<GName, string>>;

beforeAll(async () => {
  testDb = await createTestDb();
});

beforeEach(async () => {
  await testDb.reset();
  g = await insertGraphG(testDb.pool);
  cookies = {};
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await testDb?.reset();
  await testDb?.pool.end();
});

function app() {
  return makeApp({ db: testDb.db });
}

async function cookieOf(who: GName): Promise<string> {
  cookies[who] ??= await login(app(), g.id[who]);
  return cookies[who];
}

async function createGroupForInvites(who: GName, name = 'N1'): Promise<string> {
  const res = await call(app(), '/api/v1/peer-groups', {
    method: 'POST',
    cookie: await cookieOf(who),
    json: { name, purpose: `${name}の目的`, interfaceIds: [g.iface.t1] },
  });
  expect(res.status, `${who} が ${name} を作る`).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

function invite(as: GName, groupId: string, peerId: unknown): Promise<Response> {
  return cookieOf(as).then((cookie) =>
    call(app(), `/api/v1/peer-groups/${groupId}/invitations`, { method: 'POST', cookie, json: { peerId } }),
  );
}

async function inviteOk(as: GName, groupId: string, to: GName): Promise<Invitation> {
  const res = await invite(as, groupId, g.id[to]);
  expect(res.status, `${as} が ${to} を誘う`).toBe(201);
  return (await res.json()) as Invitation;
}

function respond(as: GName, invitationId: string, action: 'accept' | 'decline', rawBody?: string): Promise<Response> {
  return cookieOf(as).then((cookie) =>
    call(app(), `/api/v1/group-invitations/${invitationId}/${action}`, {
      method: 'POST',
      cookie,
      rawBody,
      contentType: rawBody === undefined ? undefined : 'application/json',
    }),
  );
}

async function notices(who: GName): Promise<{ notifications: Notice[]; unreadCount: number }> {
  const res = await call(app(), '/api/v1/notifications', { cookie: await cookieOf(who) });
  expect(res.status).toBe(200);
  return (await res.json()) as { notifications: Notice[]; unreadCount: number };
}

async function detailOf(who: GName, groupId: string) {
  const res = await call(app(), `/api/v1/peer-groups/${groupId}`, { cookie: await cookieOf(who) });
  expect(res.status).toBe(200);
  return (await res.json()) as {
    memberCount: number;
    members: PeerSummary[];
    relationToMe: { isMember: boolean; similarity: number };
  };
}

/** 状態の写し（メンバー・誘い・お知らせの全行）。「状態が変わらない」の確かめに使う */
async function stateSnapshot() {
  const m = await testDb.pool.query('SELECT group_id::text, peer_id::text FROM peer_group_members ORDER BY 1, 2');
  const i = await testDb.pool.query(
    'SELECT id::text, status, responded_at IS NULL AS open FROM group_invitations ORDER BY 1',
  );
  const n = await testDb.pool.query('SELECT id::text, read_at IS NULL AS unread FROM notifications ORDER BY 1');
  return { members: m.rows, invitations: i.rows, notifications: n.rows };
}

async function pendingCount(to: GName): Promise<number> {
  const res = await testDb.pool.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM group_invitations WHERE to_peer_id = $1 AND status = 'pending'",
    [g.id[to]],
  );
  return res.rows[0]!.n;
}

async function invitationNoticeCount(to: GName): Promise<number> {
  const res = await testDb.pool.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM notifications WHERE recipient_peer_id = $1 AND kind = 'group_invitation'",
    [g.id[to]],
  );
  return res.rows[0]!.n;
}

async function isMember(groupId: string, who: GName): Promise<boolean> {
  const res = await testDb.pool.query('SELECT 1 FROM peer_group_members WHERE group_id = $1 AND peer_id = $2', [
    groupId,
    g.id[who],
  ]);
  return res.rows.length === 1;
}

describe('誘う → お知らせ → 承認・辞退（PG-4-01〜PG-4-03・PG-4-06）', () => {
  it('PG-4: A が N1 に B を誘う → 201、ちょうど7項目（group {N1, name, memberCount: 1}・from A・to B・status pending・respondedAt null）（PG-4-01）', async () => {
    const n1 = await createGroupForInvites('A');
    const res = await invite('A', n1, g.id.B);
    expect(res.status).toBe(201);
    expect(res.headers.get('content-type') ?? '').toMatch(/^application\/json/);
    const inv = (await res.json()) as Invitation;
    expect(Object.keys(inv).sort()).toEqual(['createdAt', 'from', 'group', 'id', 'respondedAt', 'status', 'to'].sort());
    expect(inv.id).toMatch(UUID_LOWER);
    expect(inv.group).toEqual({ id: n1, name: 'N1', memberCount: 1 });
    expect(inv.from).toEqual(g.summary.A);
    expect(inv.to).toEqual(g.summary.B);
    expect(inv.status).toBe('pending');
    expect(inv.createdAt).toMatch(ISO_Z);
    expect(inv.respondedAt).toBeNull();
  });

  it('PG-4: B のお知らせに group_invitation が1件（actor A・group N1・invitation {id, pending}・read false）。作成のお知らせと合わせて2件で誘いが先、unreadCount 2。DB のお知らせの行の group_id・actor が誘いの group_id・from と同じ（PG-4-01）', async () => {
    const n1 = await createGroupForInvites('A');
    const inv = await inviteOk('A', n1, 'B');
    const list = await notices('B');
    expect(list.notifications).toHaveLength(2);
    expect(list.notifications.map((n) => n.kind)).toEqual(['group_invitation', 'group_created']);
    const n = list.notifications[0]!;
    expect(n.actor).toEqual(g.summary.A);
    expect(n.group).toEqual({ id: n1, name: 'N1', memberCount: 1 });
    expect(n.invitation).toEqual({ id: inv.id, status: 'pending' });
    expect(Object.keys(n.invitation!).sort()).toEqual(['id', 'status']);
    // Sprint 3 の読み替え: 誘いのお知らせは8項目（actionRequired。返事待ちなので true）
    expect(Object.keys(n).sort()).toEqual(
      ['actionRequired', 'actor', 'createdAt', 'group', 'id', 'invitation', 'kind', 'read'].sort(),
    );
    expect((n as unknown as { actionRequired: boolean }).actionRequired).toBe(true);
    expect(n.read).toBe(false);
    expect(list.unreadCount).toBe(2);
    const row = await testDb.pool.query<{ ok: boolean }>(
      `SELECT (n.group_id = i.group_id AND n.actor_peer_id = i.from_peer_id AND n.recipient_peer_id = i.to_peer_id) AS ok
         FROM notifications n JOIN group_invitations i ON i.id = n.invitation_id WHERE i.id = $1`,
      [inv.id],
    );
    expect(row.rows).toEqual([{ ok: true }]);
  });

  it('PG-4: B が承認（本文なし）→ 200、status accepted・respondedAt あり・group.memberCount 2。詳細は memberCount 2・members [A, B]、B から見て isMember true。誘いのお知らせは既読で accepted、作成のお知らせは未読のまま（unreadCount 1）（PG-4-02）', async () => {
    const n1 = await createGroupForInvites('A');
    const inv = await inviteOk('A', n1, 'B');
    const res = await respond('B', inv.id, 'accept');
    expect(res.status).toBe(200);
    const body = (await res.json()) as Invitation;
    expect(body.id).toBe(inv.id);
    expect(body.status).toBe('accepted');
    expect(body.respondedAt).toMatch(ISO_Z);
    expect(body.group).toEqual({ id: n1, name: 'N1', memberCount: 2 });
    expect(body.from).toEqual(g.summary.A);
    expect(body.to).toEqual(g.summary.B);

    const d = await detailOf('A', n1);
    expect(d.memberCount).toBe(2);
    expect(d.members).toEqual([g.summary.A, g.summary.B]);
    expect((await detailOf('B', n1)).relationToMe.isMember).toBe(true);

    const list = await notices('B');
    const invNotice = list.notifications.find((n) => n.kind === 'group_invitation')!;
    expect(invNotice.read).toBe(true);
    expect(invNotice.invitation).toEqual({ id: inv.id, status: 'accepted' });
    expect(list.notifications.find((n) => n.kind === 'group_created')!.read).toBe(false);
    expect(list.unreadCount).toBe(1);
    // Sprint 3 の読み替え: 誘った A の一覧に結果のお知らせが1件増える（FB2-3）
    const listA = await notices('A');
    expect(listA.notifications.map((n) => n.kind)).toEqual(['group_invitation_accepted']);
    expect(listA.unreadCount).toBe(1);
  });

  it('PG-4: C が辞退 → 200、status declined・respondedAt あり・memberCount 1 のまま、members に C が無く、誘いのお知らせが既読。その後 A が C をもう一度誘える（201、前と違う id）（PG-4-03）', async () => {
    const n1 = await createGroupForInvites('A');
    const inv = await inviteOk('A', n1, 'C');
    const res = await respond('C', inv.id, 'decline');
    expect(res.status).toBe(200);
    const body = (await res.json()) as Invitation;
    expect(body.status).toBe('declined');
    expect(body.respondedAt).toMatch(ISO_Z);
    expect(body.group.memberCount).toBe(1);
    const d = await detailOf('A', n1);
    expect(d.memberCount).toBe(1);
    expect(d.members.map((m) => m.id)).not.toContain(g.id.C);
    const n = (await notices('C')).notifications.find((x) => x.invitation?.id === inv.id)!;
    expect(n.read).toBe(true);
    expect(n.invitation!.status).toBe('declined');

    const again = await inviteOk('A', n1, 'C');
    expect(again.id).not.toBe(inv.id);
    expect(again.status).toBe('pending');
  });

  it('PG-4: B（作った人ではないメンバー）が C を誘う → 201、from が B。C のお知らせの actor が B（PG-4-06）', async () => {
    const n1 = await createGroupForInvites('A');
    const inv = await inviteOk('A', n1, 'B');
    expect((await respond('B', inv.id, 'accept')).status).toBe(200);
    const byB = await inviteOk('B', n1, 'C');
    expect(byB.from).toEqual(g.summary.B);
    const n = (await notices('C')).notifications.find((x) => x.kind === 'group_invitation')!;
    expect(n.actor).toEqual(g.summary.B);
    expect(n.invitation!.id).toBe(byB.id);
  });
});

describe('誘いの拒否と確かめる順序（PG-4-04・PG-4-05）', () => {
  async function withMemberB() {
    const n1 = await createGroupForInvites('A');
    const inv = await inviteOk('A', n1, 'B');
    expect((await respond('B', inv.id, 'accept')).status).toBe(200);
    return n1;
  }

  it('PG-4: (1) A が A → 409 INVITE_SELF (2) A が B（メンバー）→ 409 ALREADY_GROUP_MEMBER。誘い・お知らせの行が増えない（PG-4-04）', async () => {
    const n1 = await withMemberB();
    const before = await countRows(testDb.pool, STATE_TABLES);
    await expectError(await invite('A', n1, g.id.A), 409, 'INVITE_SELF');
    await expectError(await invite('A', n1, g.id.B), 409, 'ALREADY_GROUP_MEMBER');
    expect(await countRows(testDb.pool, STATE_TABLES)).toEqual(before);
  });

  it('PG-4: (3) A が D を誘い（201）、もう一度 A が D → 409 INVITATION_ALREADY_PENDING (4) メンバーの B が D → 409 INVITATION_ALREADY_PENDING（誘った人を問わない）。行が増えない（PG-4-04）', async () => {
    const n1 = await withMemberB();
    await inviteOk('A', n1, 'D');
    const before = await countRows(testDb.pool, STATE_TABLES);
    await expectError(await invite('A', n1, g.id.D), 409, 'INVITATION_ALREADY_PENDING');
    await expectError(await invite('B', n1, g.id.D), 409, 'INVITATION_ALREADY_PENDING');
    expect(await countRows(testDb.pool, STATE_TABLES)).toEqual(before);
  });

  it('PG-4: (5) メンバーでない C が E を誘う → 403 FORBIDDEN (6) G に無いグループ → 404 PEER_GROUP_NOT_FOUND (7) G に無いピア → 404 PEER_NOT_FOUND。行が増えない（PG-4-04）', async () => {
    const n1 = await withMemberB();
    const before = await countRows(testDb.pool, STATE_TABLES);
    await expectError(await invite('C', n1, g.id.E), 403, 'FORBIDDEN');
    await expectError(await invite('A', MISSING_ID, g.id.E), 404, 'PEER_GROUP_NOT_FOUND');
    await expectError(await invite('A', n1, MISSING_ID), 404, 'PEER_NOT_FOUND');
    expect(await countRows(testDb.pool, STATE_TABLES)).toEqual(before);
  });

  it('PG-4: 相手の id を大文字で送っても誘え、応答の to.id は小文字（PG-4-04）', async () => {
    const n1 = await createGroupForInvites('A');
    const res = await invite('A', n1, g.id.C.toUpperCase());
    expect(res.status).toBe(201);
    expect(((await res.json()) as Invitation).to.id).toBe(g.id.C);
  });

  it('PG-4: 確かめる順序 — (1) メンバーでない C が G に無いピア → 403 (2) メンバーでない C が自分 C → 403 (3) G に無いグループで peerId が abc → 400 (4) グループの id が abc → 400 (5) peerId が無い → 400 (6) Cookie なしでグループの id が abc → 401（PG-4-05）', async () => {
    const n1 = await createGroupForInvites('A');
    await expectError(await invite('C', n1, MISSING_ID), 403, 'FORBIDDEN');
    await expectError(await invite('C', n1, g.id.C), 403, 'FORBIDDEN');
    await expectError(await invite('A', MISSING_ID, 'abc'), 400, 'VALIDATION_ERROR');
    await expectError(await invite('A', 'abc', g.id.C), 400, 'VALIDATION_ERROR');
    const noPeer = await call(app(), `/api/v1/peer-groups/${n1}/invitations`, {
      method: 'POST',
      cookie: await cookieOf('A'),
      json: { other: g.id.C },
    });
    await expectError(noPeer, 400, 'VALIDATION_ERROR');
    await expectError(
      await call(app(), '/api/v1/peer-groups/abc/invitations', { method: 'POST', json: { peerId: g.id.C } }),
      401,
      'UNAUTHENTICATED',
    );
  });

  it('PG-4: (7) 本文が壊れた JSON・Content-Type が text/plain・Content-Type なし → 400 で誘いの行が増えない、未知のプロパティは無視して 201（PG-4-05）', async () => {
    const n1 = await createGroupForInvites('A');
    const cookie = await cookieOf('A');
    const path = `/api/v1/peer-groups/${n1}/invitations`;
    await expectError(
      await call(app(), path, { method: 'POST', cookie, rawBody: '{"peerId":', contentType: 'application/json' }),
      400,
      'VALIDATION_ERROR',
    );
    await expectError(
      await call(app(), path, {
        method: 'POST',
        cookie,
        rawBody: JSON.stringify({ peerId: g.id.C }),
        contentType: 'text/plain',
      }),
      400,
      'VALIDATION_ERROR',
    );
    // Content-Type なし（文字列の本文は text/plain が自動で付くので、バイト列で送る。サイクル2 で追記）
    const before = await countRows(testDb.pool, ['group_invitations', 'notifications']);
    await expectError(
      await callBytes(app(), path, {
        cookie,
        bytes: new TextEncoder().encode(JSON.stringify({ peerId: g.id.C })),
        contentType: null,
      }),
      400,
      'VALIDATION_ERROR',
    );
    expect(await countRows(testDb.pool, ['group_invitations', 'notifications'])).toEqual(before);
    const ok = await call(app(), path, { method: 'POST', cookie, json: { peerId: g.id.C, extra: 1 } });
    expect(ok.status).toBe(201);
  });
});

describe('返事の拒否（PG-4-07）', () => {
  it('PG-4: (1) 誘った A が accept → 403 (2) 関係のない C が decline → 403。どちらも状態が変わらない（PG-4-07）', async () => {
    const n1 = await createGroupForInvites('A');
    const inv = await inviteOk('A', n1, 'B');
    const before = await stateSnapshot();
    await expectError(await respond('A', inv.id, 'accept'), 403, 'FORBIDDEN');
    await expectError(await respond('C', inv.id, 'decline'), 403, 'FORBIDDEN');
    expect(await stateSnapshot()).toEqual(before);
  });

  it('PG-4: (3) 承認済みに B がもう一度 accept・decline → どちらも 409 INVITATION_NOT_PENDING (5) 承認済みの B 宛に C が accept → 403（存在 → 権限 → 状態の順）。状態が変わらない（PG-4-07）', async () => {
    const n1 = await createGroupForInvites('A');
    const inv = await inviteOk('A', n1, 'B');
    expect((await respond('B', inv.id, 'accept')).status).toBe(200);
    const before = await stateSnapshot();
    await expectError(await respond('B', inv.id, 'accept'), 409, 'INVITATION_NOT_PENDING');
    await expectError(await respond('B', inv.id, 'decline'), 409, 'INVITATION_NOT_PENDING');
    await expectError(await respond('C', inv.id, 'accept'), 403, 'FORBIDDEN');
    expect(await stateSnapshot()).toEqual(before);
  });

  it('PG-4: (4) 辞退済みの誘いに accept → 409 INVITATION_NOT_PENDING、メンバーにならない（PG-4-07）', async () => {
    const n1 = await createGroupForInvites('A');
    const inv = await inviteOk('A', n1, 'D');
    expect((await respond('D', inv.id, 'decline')).status).toBe(200);
    const before = await stateSnapshot();
    await expectError(await respond('D', inv.id, 'accept'), 409, 'INVITATION_NOT_PENDING');
    expect(await stateSnapshot()).toEqual(before);
    expect(await isMember(n1, 'D')).toBe(false);
  });

  it('PG-4: (6) 存在しない uuid → 404 INVITATION_NOT_FOUND (7) id が abc → 400 (8) Cookie なし → 401（accept・decline とも）（PG-4-07）', async () => {
    const n1 = await createGroupForInvites('A');
    const inv = await inviteOk('A', n1, 'B');
    const before = await stateSnapshot();
    for (const action of ['accept', 'decline'] as const) {
      await expectError(await respond('B', MISSING_ID, action), 404, 'INVITATION_NOT_FOUND');
      await expectError(await respond('B', 'abc', action), 400, 'VALIDATION_ERROR');
      await expectError(
        await call(app(), `/api/v1/group-invitations/${inv.id}/${action}`, { method: 'POST' }),
        401,
        'UNAUTHENTICATED',
      );
    }
    expect(await stateSnapshot()).toEqual(before);
  });

  it('PG-4: 誘いの id を大文字にしても accept できる（PG-4-07）', async () => {
    const n1 = await createGroupForInvites('A');
    const inv = await inviteOk('A', n1, 'B');
    const res = await respond('B', inv.id.toUpperCase(), 'accept');
    expect(res.status).toBe(200);
    expect(((await res.json()) as Invitation).id).toBe(inv.id);
  });
});

describe('同時の操作（PG-4-08。Promise.all で送り、10回くり返す）', () => {
  // この3件は受入条件の結果の確かめ。ロックの抜けで失敗する時間の窓は数 ms 未満で、Promise.all では偶然にしか当たらない。
  // ロックそのものは、下の「グループの行のロック」の describe で、別の接続がロックを持ったまま要求を送って決定的に確かめる。
  // 23505 → 409 の変換（最後の守り）は、ロックが正しいと API からは起こせないため、(1) が偶然に当たる時だけ確かめられる
  const ROUNDS = 10;

  /** A が作り B が加わったグループ（A・B がメンバー）を作る */
  async function groupWithAB(round: number): Promise<string> {
    const gid = await createGroupForInvites('A', `同時${round}`);
    const inv = await inviteOk('A', gid, 'B');
    expect((await respond('B', inv.id, 'accept')).status).toBe(200);
    return gid;
  }

  it('PG-4: (1) A と B が同時に D を誘う → 1つが 201、もう1つが 409 INVITATION_ALREADY_PENDING。D 宛の返事待ちの誘いは1件、誘いのお知らせも1件。500 は出ない（PG-4-08）', async () => {
    collectLogs();
    for (let r = 0; r < ROUNDS; r += 1) {
      const gid = await groupWithAB(r);
      const pendingBefore = await pendingCount('D');
      const noticesBefore = await invitationNoticeCount('D');
      const [ra, rb] = await Promise.all([invite('A', gid, g.id.D), invite('B', gid, g.id.D)]);
      const statuses = [ra.status, rb.status].sort();
      expect(statuses, `回 ${r}`).toEqual([201, 409]);
      const loser = ra.status === 409 ? ra : rb;
      await expectError(loser, 409, 'INVITATION_ALREADY_PENDING');
      expect(await pendingCount('D'), `回 ${r}`).toBe(pendingBefore + 1);
      expect(await invitationNoticeCount('D'), `回 ${r}`).toBe(noticesBefore + 1);
    }
  });

  it('PG-4: (2) D が同じ誘いに accept と decline を同時に送る → 1つが 200、もう1つが 409 INVITATION_NOT_PENDING。メンバーと誘いの状態が成功した方と合う（PG-4-08）', async () => {
    collectLogs();
    for (let r = 0; r < ROUNDS; r += 1) {
      const gid = await createGroupForInvites('A', `同時${r}`);
      const inv = await inviteOk('A', gid, 'D');
      const [acc, dec] = await Promise.all([respond('D', inv.id, 'accept'), respond('D', inv.id, 'decline')]);
      expect([acc.status, dec.status].sort(), `回 ${r}`).toEqual([200, 409]);
      const loser = acc.status === 409 ? acc : dec;
      await expectError(loser, 409, 'INVITATION_NOT_PENDING');
      const accepted = acc.status === 200;
      const row = await testDb.pool.query<{ status: string }>('SELECT status FROM group_invitations WHERE id = $1', [
        inv.id,
      ]);
      expect(row.rows[0]!.status, `回 ${r}`).toBe(accepted ? 'accepted' : 'declined');
      expect(await isMember(gid, 'D'), `回 ${r}`).toBe(accepted);
    }
  });

  it('PG-4: (3) A が D を誘った後（i1）、D の i1 の accept と、メンバーの B が D を誘う要求を同時に送る → accept は 200、B は 409（INVITATION_ALREADY_PENDING か ALREADY_GROUP_MEMBER）。その後 D 宛の返事待ちは0件、D 宛の誘いのお知らせはそのグループで i1 の1件だけ（PG-4-08）', async () => {
    collectLogs();
    for (let r = 0; r < ROUNDS; r += 1) {
      const gid = await groupWithAB(r);
      const i1 = await inviteOk('A', gid, 'D');
      const [acc, byB] = await Promise.all([respond('D', i1.id, 'accept'), invite('B', gid, g.id.D)]);
      expect(acc.status, `回 ${r}`).toBe(200);
      expect(byB.status, `回 ${r}`).toBe(409);
      const code = ((await byB.json()) as { code: string }).code;
      expect(['INVITATION_ALREADY_PENDING', 'ALREADY_GROUP_MEMBER'], `回 ${r}`).toContain(code);
      expect(await pendingCount('D'), `回 ${r}`).toBe(0);
      const inGroup = await testDb.pool.query<{ invitation_id: string }>(
        "SELECT invitation_id::text AS invitation_id FROM notifications WHERE recipient_peer_id = $1 AND kind = 'group_invitation' AND group_id = $2",
        [g.id.D, gid],
      );
      expect(
        inGroup.rows.map((x) => x.invitation_id),
        `回 ${r}`,
      ).toEqual([i1.id]);
    }
  });
});

describe('グループの行のロック（PG-4-08。data-model §2.10。別の接続でロックを持ったまま要求を送り、決定的に確かめる）', () => {
  /** 応答を待つ時間。ロック待ちでなければ、この間に応答が返る */
  const WAIT_MS = 300;
  const STILL_WAITING = Symbol('still-waiting');

  /** p が ms 以内に決まれば その値、決まらなければ STILL_WAITING */
  function within<T>(p: Promise<T>, ms: number): Promise<T | typeof STILL_WAITING> {
    return Promise.race([p, new Promise<typeof STILL_WAITING>((r) => setTimeout(() => r(STILL_WAITING), ms))]);
  }

  /** 別の接続でトランザクションを始め、グループの行を FOR UPDATE でロックする。終わったら必ず finish を呼ぶ */
  async function holdGroupLock(groupId: string) {
    const client = await testDb.pool.connect();
    await client.query('BEGIN');
    await client.query('SELECT 1 FROM peer_groups WHERE id = $1 FOR UPDATE', [groupId]);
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

  /** 誘いの行が、ほかのトランザクションに行ロックされているか（FOR UPDATE NOWAIT が 55P03 で失敗するか） */
  async function invitationRowLocked(invitationId: string): Promise<boolean> {
    try {
      await testDb.pool.query('SELECT 1 FROM group_invitations WHERE id = $1 FOR UPDATE NOWAIT', [invitationId]);
      return false;
    } catch (e) {
      if ((e as { code?: string }).code === '55P03') return true;
      throw e;
    }
  }

  it('PG-4: グループの行がロックされている間に「既にメンバー」になった人への誘いは、ロックが外れた後に確かめられて 409 ALREADY_GROUP_MEMBER（201 にならない。誘いもお知らせも増えない）（PG-4-08 (3) の決定的な確かめ）', async () => {
    collectLogs();
    const gid = await createGroupForInvites('A');
    await cookieOf('B');
    const inv = await inviteOk('A', gid, 'B');
    expect((await respond('B', inv.id, 'accept')).status).toBe(200);
    const lock = await holdGroupLock(gid);
    try {
      // ロックを持っている間に送る。ロックを取る実装なら、グループの行で待つ
      const pending = invite('B', gid, g.id.D);
      expect(await within(pending, WAIT_MS)).toBe(STILL_WAITING);
      // 同じトランザクション（ロックを持ったまま）で D をメンバーにしてから、ロックを外す
      await lock.client.query('INSERT INTO peer_group_members (group_id, peer_id) VALUES ($1, $2)', [gid, g.id.D]);
      await lock.finish(true);
      // ロックを取らずに確かめる実装は、D がメンバーになる前の状態で確かめを済ませて 201 になる
      await expectError(await pending, 409, 'ALREADY_GROUP_MEMBER');
    } finally {
      await lock.finish(false);
    }
    expect(await pendingCount('D')).toBe(0);
    expect(await invitationNoticeCount('D')).toBe(0);
  });

  it('PG-4: グループの行がロックされている間に別の人の返事待ちの誘いができた → ロックが外れた後の誘いは 409 INVITATION_ALREADY_PENDING（500 にならない。返事待ちは1件のまま）（PG-4-08 (1) の決定的な確かめ）', async () => {
    collectLogs();
    const gid = await createGroupForInvites('A');
    await cookieOf('B');
    const inv = await inviteOk('A', gid, 'B');
    expect((await respond('B', inv.id, 'accept')).status).toBe(200);
    const lock = await holdGroupLock(gid);
    try {
      const pending = invite('B', gid, g.id.D);
      expect(await within(pending, WAIT_MS)).toBe(STILL_WAITING);
      // ロックを持ったまま、A → D の返事待ちの誘いとそのお知らせを入れる（data-model §2.11 の不変条件どおり）
      const ins = await lock.client.query<{ id: string }>(
        'INSERT INTO group_invitations (group_id, from_peer_id, to_peer_id) VALUES ($1, $2, $3) RETURNING id::text AS id',
        [gid, g.id.A, g.id.D],
      );
      await lock.client.query(
        "INSERT INTO notifications (recipient_peer_id, kind, group_id, actor_peer_id, invitation_id) VALUES ($1, 'group_invitation', $2, $3, $4)",
        [g.id.D, gid, g.id.A, ins.rows[0]!.id],
      );
      await lock.finish(true);
      // ロックがあれば「返事待ちがあるか」の確かめで 409。ロックが無いと、誘いの insert とこの接続の insert が互いを待ってデッドロック（40P01）になり、
      // 誘いが 500 になるか、この接続の insert が失敗してテストが落ちる（仮のテーブルで確かめた。報告 sprint-2-C1-test-fix.md）
      await expectError(await pending, 409, 'INVITATION_ALREADY_PENDING');
    } finally {
      await lock.finish(false);
    }
    expect(await pendingCount('D')).toBe(1);
    expect(await invitationNoticeCount('D')).toBe(1);
  });

  for (const action of ['accept', 'decline'] as const) {
    it(`PG-4: ${action} はグループの行のロックを先に取る。ロックされている間は応答が返らず、誘いの行もまだロックしていない（ロックの順はグループ → 誘い）。ロックが外れると 200（PG-4-08）`, async () => {
      collectLogs();
      const gid = await createGroupForInvites('A');
      const inv = await inviteOk('A', gid, 'D');
      await cookieOf('D');
      const lock = await holdGroupLock(gid);
      let res: Response;
      try {
        const pending = respond('D', inv.id, action);
        // ロックを取らない実装の decline はすぐ 200 になる。accept はメンバーの insert の外部キーの確かめで待つことがあるため、
        // 「誘いの行をまだロックしていない」ことでも確かめる（先に誘いの行を更新・ロックする実装は、ここで誘いの行がロックされている）
        expect(await within(pending, WAIT_MS)).toBe(STILL_WAITING);
        expect(await invitationRowLocked(inv.id)).toBe(false);
        await lock.finish(true);
        res = await pending;
      } finally {
        await lock.finish(false);
      }
      expect(res.status).toBe(200);
      const row = await testDb.pool.query<{ status: string }>('SELECT status FROM group_invitations WHERE id = $1', [
        inv.id,
      ]);
      expect(row.rows[0]!.status).toBe(action === 'accept' ? 'accepted' : 'declined');
      expect(await isMember(gid, 'D')).toBe(action === 'accept');
    });
  }
});

describe('誘いの本文の上限と、承認・辞退が本文を読まないこと（PG-4-09）', () => {
  function bytesOf(text: string): number {
    return Buffer.byteLength(text, 'utf8');
  }
  function body(peerId: string, n: number): string {
    const json = JSON.stringify({ peerId });
    const b = json + ' '.repeat(n - bytesOf(json));
    expect(bytesOf(b)).toBe(n);
    return b;
  }
  /** 上限のどれ（1024・4096・8192）よりも十分大きい本文。app.request で送るので、サーバーが読まずに応答しても送り手は不安定にならない */
  const BIG = `{"pad":"${'x'.repeat(64 * 1024)}"}`;

  it('PG-4: 誘いの本文ちょうど 1024 バイト → 201、1025 → 413 REQUEST_REJECTED、Cookie なしで 1025 → 413（401 ではない）（PG-4-09）', async () => {
    const n1 = await createGroupForInvites('A');
    const path = `/api/v1/peer-groups/${n1}/invitations`;
    const cookie = await cookieOf('A');
    const ok = await call(app(), path, {
      method: 'POST',
      cookie,
      rawBody: body(g.id.B, LIMIT),
      contentType: 'application/json',
    });
    expect(ok.status).toBe(201);
    const before = await countRows(testDb.pool, STATE_TABLES);
    await expectError(
      await call(app(), path, {
        method: 'POST',
        cookie,
        rawBody: body(g.id.C, LIMIT + 1),
        contentType: 'application/json',
      }),
      413,
      'REQUEST_REJECTED',
    );
    await expectError(
      await call(app(), path, { method: 'POST', rawBody: body(g.id.C, LIMIT + 1), contentType: 'application/json' }),
      413,
      'REQUEST_REJECTED',
    );
    expect(await countRows(testDb.pool, STATE_TABLES)).toEqual(before);
  });

  it('PG-4: DB 接続エラーの状態・正しい Cookie で誘いの本文 1025 バイト → 413（503 ではない）（PG-4-09）', async () => {
    const n1 = await createGroupForInvites('A');
    const cookie = await cookieOf('A');
    const guarded = guardedDb(testDb.pool, 0);
    const res = await call(makeApp({ db: guarded.db }), `/api/v1/peer-groups/${n1}/invitations`, {
      method: 'POST',
      cookie,
      rawBody: body(g.id.C, LIMIT + 1),
      contentType: 'application/json',
    });
    await expectError(res, 413, 'REQUEST_REJECTED');
    // 本文の上限はログインの確認（DB への問い合わせ）より先。DB に1回も問い合わせない（PG-2-05 (4)・PG-3-07 とそろえる）
    expect(guarded.calls()).toBe(0);
  });

  it('PG-4: 返事待ちの誘いに 64KB の本文を付けて accept → 200（本文を読まない。413 にならない）（PG-4-09）', async () => {
    const n1 = await createGroupForInvites('A');
    const inv = await inviteOk('A', n1, 'B');
    const res = await respond('B', inv.id, 'accept', BIG);
    expect(res.status).toBe(200);
    expect(await isMember(n1, 'B')).toBe(true);
  });

  it('PG-4: 返事待ちの誘いに 64KB の本文を付けて decline → 200、承認済みの誘いに 64KB の本文で decline → 409 INVITATION_NOT_PENDING（413 にならない）（PG-4-09）', async () => {
    const n1 = await createGroupForInvites('A');
    const i1 = await inviteOk('A', n1, 'C');
    expect((await respond('C', i1.id, 'decline', BIG)).status).toBe(200);
    const i2 = await inviteOk('A', n1, 'B');
    expect((await respond('B', i2.id, 'accept')).status).toBe(200);
    await expectError(await respond('B', i2.id, 'decline', BIG), 409, 'INVITATION_NOT_PENDING');
  });

  it('PG-4: 壊れた JSON・text/plain の本文を付けても accept は 200（本文を解釈しない）（PG-4-09）', async () => {
    const n1 = await createGroupForInvites('A');
    const inv = await inviteOk('A', n1, 'B');
    const res = await call(app(), `/api/v1/group-invitations/${inv.id}/accept`, {
      method: 'POST',
      cookie: await cookieOf('B'),
      rawBody: '{"broken":',
      contentType: 'text/plain',
    });
    expect(res.status).toBe(200);
  });
});

describe('誘い・承認・辞退の 503（PG-4-11）', () => {
  it('PG-4: 正しい Cookie で DB 接続エラーの状態 → 誘い・accept・decline はどれも 503 DB_UNAVAILABLE で、状態が変わらない（PG-4-11）', async () => {
    const n1 = await createGroupForInvites('A');
    const inv = await inviteOk('A', n1, 'B');
    const cookieA = await cookieOf('A');
    const cookieB = await cookieOf('B');
    const before = await stateSnapshot();
    for (const allow of [0, 1]) {
      const a1 = makeApp({ db: guardedDb(testDb.pool, allow).db });
      await expectError(
        await call(a1, `/api/v1/peer-groups/${n1}/invitations`, {
          method: 'POST',
          cookie: cookieA,
          json: { peerId: g.id.C },
        }),
        503,
        'DB_UNAVAILABLE',
      );
      for (const action of ['accept', 'decline']) {
        const a2 = makeApp({ db: guardedDb(testDb.pool, allow).db });
        await expectError(
          await call(a2, `/api/v1/group-invitations/${inv.id}/${action}`, { method: 'POST', cookie: cookieB }),
          503,
          'DB_UNAVAILABLE',
        );
      }
    }
    expect(await stateSnapshot()).toEqual(before);
  });
});
