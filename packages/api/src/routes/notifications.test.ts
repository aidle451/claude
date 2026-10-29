// お知らせ（GET /notifications・POST /notifications/read・GET /me の件数）のテスト。受入条件 PG-3-01〜PG-3-07・PG-3-09・PG-3-10
// 仕様: spec/openapi.yaml 0.3.0、ADR 0009（受け取る人ごとに1行・作った人には届かない）
// scb_test にテスト用のグラフ G を入れて行う。お知らせは API でグループを作って作る（G+ にはお知らせを入れない）
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from '../test/db';
import { type GName, type GraphG, G_NAMES, insertGraphG, insertGroup } from '../test/graph-g';
import { call, callBytes, expectError, guardedDb, login, makeApp } from '../test/app-helpers';

type PeerSummary = { id: string; name: string; affiliation: string; subnet: string };
type Notice = {
  id: string;
  kind: string;
  createdAt: string;
  read: boolean;
  group: { id: string; name: string; memberCount: number };
  actor: PeerSummary;
  invitation: { id: string; status: string } | null;
};
type NoticeList = { notifications: Notice[]; unreadCount: number };

const LIST = '/api/v1/notifications';
const READ = '/api/v1/notifications/read';
const UUID_LOWER = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ISO_Z = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/;
const MISSING_ID = '00000000-0000-4000-8000-000000000000';
/** 本文の上限（UTF-8 のバイト数） */
const LIMIT = 8192;

let testDb: Awaited<ReturnType<typeof createTestDb>>;
let g: GraphG;
/** ピアごとの Cookie（テストごとに作り直す） */
let cookies: Partial<Record<GName, string>>;

beforeAll(async () => {
  testDb = await createTestDb();
});

beforeEach(async () => {
  await testDb.reset();
  g = await insertGraphG(testDb.pool);
  cookies = {};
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

/** who がグループを作り、id を返す */
async function createGroupForNotices(who: GName, name: string): Promise<string> {
  const res = await call(app(), '/api/v1/peer-groups', {
    method: 'POST',
    cookie: await cookieOf(who),
    json: { name, purpose: `${name}の目的`, interfaceIds: [g.iface.t1] },
  });
  expect(res.status, `${who} が ${name} を作る`).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

async function listOf(who: GName): Promise<NoticeList> {
  const res = await call(app(), LIST, { cookie: await cookieOf(who) });
  expect(res.status, `${who} の GET /notifications`).toBe(200);
  return (await res.json()) as NoticeList;
}

async function markRead(who: GName, ids: unknown): Promise<Response> {
  return call(app(), READ, { method: 'POST', cookie: await cookieOf(who), json: { ids } });
}

/** あるグループの作成のお知らせ（who 宛） */
async function createdNoticeOf(who: GName, groupId: string): Promise<Notice> {
  const list = await listOf(who);
  const n = list.notifications.find((x) => x.kind === 'group_created' && x.group.id === groupId);
  expect(n, `${who} 宛の ${groupId} の作成のお知らせ`).toBeDefined();
  return n!;
}

describe('GET /api/v1/notifications（PG-3-01・PG-3-03）', () => {
  it('PG-3: A が N1 を作る → A 以外の6人それぞれに、ちょうど7項目のお知らせが1件（Sprint 3 の読み替え: invitation が無く actionRequired false。kind group_created・group {id, name, memberCount: 1}・actor A・read false）、unreadCount 1（PG-3-01）', async () => {
    const n1 = await createGroupForNotices('A', 'N1');
    for (const who of G_NAMES.filter((n) => n !== 'A')) {
      const res = await call(app(), LIST, { cookie: await cookieOf(who) });
      expect(res.status, who).toBe(200);
      expect(res.headers.get('content-type') ?? '').toMatch(/^application\/json/);
      const body = (await res.json()) as NoticeList;
      expect(Object.keys(body).sort(), who).toEqual(['notifications', 'unreadCount']);
      expect(body.notifications, who).toHaveLength(1);
      const n = body.notifications[0]!;
      expect(Object.keys(n).sort(), who).toEqual(
        ['actionRequired', 'actor', 'createdAt', 'group', 'id', 'kind', 'read'].sort(),
      );
      expect(n.id, who).toMatch(UUID_LOWER);
      expect(n.kind, who).toBe('group_created');
      expect(n.createdAt, who).toMatch(ISO_Z);
      expect(n.group, who).toEqual({ id: n1, name: 'N1', memberCount: 1 });
      expect(Object.keys(n.group).sort()).toEqual(['id', 'memberCount', 'name']);
      expect(n.actor, who).toEqual(g.summary.A);
      expect(n, who).not.toHaveProperty('invitation');
      expect((n as unknown as { actionRequired: boolean }).actionRequired, who).toBe(false);
      expect(n.read, who).toBe(false);
      expect(body.unreadCount, who).toBe(1);
    }
  });

  it('PG-3: 作った A 自身には届かない（notifications が空配列、unreadCount 0）（PG-3-01）', async () => {
    await createGroupForNotices('A', 'N1');
    expect(await listOf('A')).toEqual({ notifications: [], unreadCount: 0 });
  });

  it('PG-3: A が N1、その後 B が N2 を作る → C の一覧は [N2, N1]（新しい順）、B の一覧は [N1] だけ（PG-3-03）', async () => {
    const n1 = await createGroupForNotices('A', 'N1');
    const n2 = await createGroupForNotices('B', 'N2');
    expect((await listOf('C')).notifications.map((n) => n.group.id)).toEqual([n2, n1]);
    expect((await listOf('B')).notifications.map((n) => n.group.id)).toEqual([n1]);
    expect((await listOf('A')).notifications.map((n) => n.group.id)).toEqual([n2]);
  });

  it('PG-3: C 宛の createdAt が同じ2件（id を固定し、id の小さい方を後から入れる）→ id の文字列の昇順（PG-3-03）', async () => {
    const gx = await insertGroup(testDb.pool, {
      name: '同時刻の会',
      createdBy: g.id.A,
      members: [g.id.A],
      interfaceIds: [g.iface.t1],
    });
    const gy = await insertGroup(testDb.pool, {
      name: '同時刻の会2',
      createdBy: g.id.B,
      members: [g.id.B],
      interfaceIds: [g.iface.t2],
    });
    const at = '2026-02-01T00:00:00.000Z';
    const big = 'bbbbbbbb-0000-4000-8000-000000000002';
    const small = 'aaaaaaaa-0000-4000-8000-000000000001';
    // 大きい id を先に、小さい id を後から入れる（入れた順で並べる誤りを見つける）
    await testDb.pool.query(
      "INSERT INTO notifications (id, recipient_peer_id, kind, group_id, actor_peer_id, created_at) VALUES ($1, $2, 'group_created', $3, $4, $5)",
      [big, g.id.C, gx, g.id.A, at],
    );
    await testDb.pool.query(
      "INSERT INTO notifications (id, recipient_peer_id, kind, group_id, actor_peer_id, created_at) VALUES ($1, $2, 'group_created', $3, $4, $5)",
      [small, g.id.C, gy, g.id.B, at],
    );
    expect((await listOf('C')).notifications.map((n) => n.id)).toEqual([small, big]);
  });
});

describe('GET /me・POST /session の未読の件数（PG-3-02）', () => {
  it('PG-3: N1 の後、B の GET /me の unreadNotificationCount は 1、A は 0。B の POST /session の本文も同じ値。Me はちょうど3項目（PG-3-02）', async () => {
    await createGroupForNotices('A', 'N1');
    const meB = (await (await call(app(), '/api/v1/me', { cookie: await cookieOf('B') })).json()) as Record<
      string,
      unknown
    >;
    expect(Object.keys(meB).sort()).toEqual(['peer', 'pendingInboxCount', 'unreadNotificationCount']);
    expect(meB.unreadNotificationCount).toBe(1);
    const meA = (await (await call(app(), '/api/v1/me', { cookie: await cookieOf('A') })).json()) as Record<
      string,
      unknown
    >;
    expect(meA.unreadNotificationCount).toBe(0);
    const loginB = await call(app(), '/api/v1/session', { method: 'POST', json: { peerId: g.id.B } });
    expect(loginB.status).toBe(200);
    const bodyB = (await loginB.json()) as Record<string, unknown>;
    expect(Object.keys(bodyB).sort()).toEqual(['peer', 'pendingInboxCount', 'unreadNotificationCount']);
    expect(bodyB.unreadNotificationCount).toBe(1);
  });
});

describe('POST /api/v1/notifications/read（PG-3-04〜PG-3-06）', () => {
  async function twoGroups() {
    const n1 = await createGroupForNotices('A', 'N1');
    const n2 = await createGroupForNotices('B', 'N2');
    const c1 = await createdNoticeOf('C', n1);
    const c2 = await createdNoticeOf('C', n2);
    return { n1, n2, c1, c2 };
  }

  it('PG-3: C が N1 のお知らせを既読に → 200、本文ちょうど {"unreadCount":1}。N1 は read: true、N2 は false。もう一度送っても同じ。GET /me の件数も 1（PG-3-04）', async () => {
    const { c1, c2 } = await twoGroups();
    const res = await markRead('C', [c1.id]);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(JSON.stringify({ unreadCount: 1 }));
    const list = await listOf('C');
    expect(list.notifications.find((n) => n.id === c1.id)?.read).toBe(true);
    expect(list.notifications.find((n) => n.id === c2.id)?.read).toBe(false);
    expect(list.unreadCount).toBe(1);

    const again = await markRead('C', [c1.id]);
    expect(again.status).toBe(200);
    expect(await again.text()).toBe(JSON.stringify({ unreadCount: 1 }));

    const me = (await (await call(app(), '/api/v1/me', { cookie: await cookieOf('C') })).json()) as {
      unreadNotificationCount: number;
    };
    expect(me.unreadNotificationCount).toBe(1);
  });

  it('PG-3: C が D 宛のお知らせの id・存在しない uuid・自分宛の N2 の id の大文字と小文字を送る → 200。D のお知らせは未読のまま、C の N2 は既読（PG-3-05）', async () => {
    const { n2, c2 } = await twoGroups();
    const d2 = await createdNoticeOf('D', n2);
    const res = await markRead('C', [d2.id, MISSING_ID, c2.id.toUpperCase(), c2.id]);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ unreadCount: 1 });
    expect((await listOf('D')).notifications.find((n) => n.id === d2.id)?.read).toBe(false);
    expect((await listOf('C')).notifications.find((n) => n.id === c2.id)?.read).toBe(true);
  });

  it('PG-3: ids が 無い・空配列・101件・uuid の形でない値を含む・配列でない、本文 {}、壊れた JSON → すべて 400 VALIDATION_ERROR（本文ちょうど）（PG-3-06）', async () => {
    const { c1 } = await twoGroups();
    const many = (n: number) =>
      Array.from({ length: n }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);
    const cookie = await cookieOf('C');
    const cases: { label: string; rawBody: string }[] = [
      { label: 'ids が無い', rawBody: JSON.stringify({ other: [c1.id] }) },
      { label: '空配列', rawBody: JSON.stringify({ ids: [] }) },
      { label: '101件', rawBody: JSON.stringify({ ids: many(101) }) },
      { label: 'uuid の形でない値を含む', rawBody: JSON.stringify({ ids: [c1.id, 'abc'] }) },
      { label: '配列でない', rawBody: JSON.stringify({ ids: c1.id }) },
      { label: '本文 {}', rawBody: '{}' },
      { label: '壊れた JSON', rawBody: '{"ids":' },
    ];
    const failed: string[] = [];
    for (const c of cases) {
      const res = await call(app(), READ, {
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
    // 400 では何も既読にならない
    expect((await listOf('C')).unreadCount).toBe(2);
  });

  it('PG-3: 本文のメディアタイプ（サイクル2 で追記）— 正しい本文で Content-Type が text/plain・Content-Type なし → 400 VALIDATION_ERROR で既読にならない。未知のプロパティ（"extra":1）を足す → 200（無視する）。Content-Type が application/json; charset=utf-8 → 200（PG-3-06）', async () => {
    const { c1, c2 } = await twoGroups();
    const cookie = await cookieOf('C');
    const okText = JSON.stringify({ ids: [c1.id] });
    await expectError(
      await call(app(), READ, { method: 'POST', cookie, rawBody: okText, contentType: 'text/plain' }),
      400,
      'VALIDATION_ERROR',
    );
    // 文字列の本文は text/plain が自動で付くので、Content-Type なしはバイト列で送る
    await expectError(
      await callBytes(app(), READ, { cookie, bytes: new TextEncoder().encode(okText), contentType: null }),
      400,
      'VALIDATION_ERROR',
    );
    expect((await listOf('C')).unreadCount, '400 の要求で既読になった').toBe(2);

    const extra = await call(app(), READ, { method: 'POST', cookie, json: { ids: [c1.id], extra: 1 } });
    expect(extra.status).toBe(200);
    expect(await extra.json()).toEqual({ unreadCount: 1 });

    const withCharset = await call(app(), READ, {
      method: 'POST',
      cookie,
      rawBody: JSON.stringify({ ids: [c2.id] }),
      contentType: 'application/json; charset=utf-8',
    });
    expect(withCharset.status).toBe(200);
    expect(await withCharset.json()).toEqual({ unreadCount: 0 });
  });

  it('PG-3: ids が100件（存在しない uuid を含む）→ 200 で、含めた自分宛のお知らせは既読になる（PG-3-06）', async () => {
    const { c1 } = await twoGroups();
    const ids = [
      c1.id,
      ...Array.from({ length: 99 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`),
    ];
    expect(ids).toHaveLength(100);
    const res = await markRead('C', ids);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ unreadCount: 1 });
  });
});

describe('POST /api/v1/notifications/read の本文の上限 8192 バイト（PG-3-07）', () => {
  function bytesOf(text: string): number {
    return Buffer.byteLength(text, 'utf8');
  }
  function body(n: number): string {
    const json = JSON.stringify({ ids: [MISSING_ID] });
    const b = json + ' '.repeat(n - bytesOf(json));
    expect(bytesOf(b)).toBe(n);
    return b;
  }

  it('PG-3: ちょうど 8192 バイト → 200（PG-3-07）', async () => {
    const res = await call(app(), READ, {
      method: 'POST',
      cookie: await cookieOf('C'),
      rawBody: body(LIMIT),
      contentType: 'application/json',
    });
    expect(res.status).toBe(200);
  });

  it('PG-3: 8193 バイト → 413 REQUEST_REJECTED（PG-3-07）', async () => {
    const res = await call(app(), READ, {
      method: 'POST',
      cookie: await cookieOf('C'),
      rawBody: body(LIMIT + 1),
      contentType: 'application/json',
    });
    await expectError(res, 413, 'REQUEST_REJECTED');
  });

  it('PG-3: Cookie なしで 8193 バイト → 413（401 ではない）（PG-3-07）', async () => {
    const res = await call(app(), READ, { method: 'POST', rawBody: body(LIMIT + 1), contentType: 'application/json' });
    await expectError(res, 413, 'REQUEST_REJECTED');
  });

  it('PG-3: DB 接続エラーの状態・正しい Cookie で 8193 バイト → 413（503 ではない）（PG-3-07）', async () => {
    const cookie = await cookieOf('C');
    const guarded = guardedDb(testDb.pool, 0);
    const res = await call(makeApp({ db: guarded.db }), READ, {
      method: 'POST',
      cookie,
      rawBody: body(LIMIT + 1),
      contentType: 'application/json',
    });
    await expectError(res, 413, 'REQUEST_REJECTED');
    expect(guarded.calls()).toBe(0);
  });
});

describe('お知らせの 401・503（PG-3-09）', () => {
  it('PG-3: Cookie なしで GET /notifications、POST /notifications/read（正しい本文）→ どちらも 401（PG-3-09）', async () => {
    await expectError(await call(app(), LIST), 401, 'UNAUTHENTICATED');
    await expectError(await call(app(), READ, { method: 'POST', json: { ids: [MISSING_ID] } }), 401, 'UNAUTHENTICATED');
  });

  it('PG-3: 正しい Cookie で DB 接続エラーの状態 → GET・POST どちらも 503 DB_UNAVAILABLE（ログインの確認の後で失敗・最初から失敗の両方）（PG-3-09）', async () => {
    const cookie = await cookieOf('C');
    for (const allow of [0, 1]) {
      const list = guardedDb(testDb.pool, allow);
      await expectError(await call(makeApp({ db: list.db }), LIST, { cookie }), 503, 'DB_UNAVAILABLE');
      const read = guardedDb(testDb.pool, allow);
      await expectError(
        await call(makeApp({ db: read.db }), READ, { method: 'POST', cookie, json: { ids: [MISSING_ID] } }),
        503,
        'DB_UNAVAILABLE',
      );
    }
  });
});

describe('読んだ時点の人数（PG-3-10）', () => {
  it('PG-3: A が N1 を作り B を誘い、B が承認 → C の N1 のお知らせの group.memberCount が 2（PG-3-10）', async () => {
    const n1 = await createGroupForNotices('A', 'N1');
    expect((await createdNoticeOf('C', n1)).group.memberCount).toBe(1);
    const inv = await call(app(), `/api/v1/peer-groups/${n1}/invitations`, {
      method: 'POST',
      cookie: await cookieOf('A'),
      json: { peerId: g.id.B },
    });
    expect(inv.status).toBe(201);
    const invId = ((await inv.json()) as { id: string }).id;
    const acc = await call(app(), `/api/v1/group-invitations/${invId}/accept`, {
      method: 'POST',
      cookie: await cookieOf('B'),
    });
    expect(acc.status).toBe(200);
    expect((await createdNoticeOf('C', n1)).group.memberCount).toBe(2);
  });
});
