// GET /peer-groups/{id}（ピアグループの詳細）のテスト。受入条件 PG-5-01〜PG-5-04
// 仕様: spec/openapi.yaml 0.3.0、docs/design/network.md §10.3（relationToMe は自分基準、memberCount は members の件数）
// scb_test に G+（G にグループ P・Q・R を足したもの。test/graph-g.ts）を入れて行う
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from '../test/db';
import {
  type GName,
  type GPName,
  type GraphG,
  GP_IDS,
  GP_SIMILARITY,
  insertGraphG,
  insertGraphGPlus,
  insertGroup,
  insertPeer,
} from '../test/graph-g';
import { call, expectClose, expectError, guardedDb, login, makeApp } from '../test/app-helpers';

type PeerSummary = { id: string; name: string; affiliation: string; subnet: string };
type PeerGroupDetail = {
  id: string;
  name: string;
  purpose: string;
  interfaces: { category: string; name: string }[];
  createdBy: PeerSummary;
  createdAt: string;
  memberCount: number;
  members: PeerSummary[];
  relationToMe: { isMember: boolean; similarity: number };
};

const MISSING_ID = '00000000-0000-4000-8000-000000000000';

let testDb: Awaited<ReturnType<typeof createTestDb>>;
let g: GraphG;
let gp: Record<GPName, string>;

beforeAll(async () => {
  testDb = await createTestDb();
});

beforeEach(async () => {
  await testDb.reset();
  g = await insertGraphG(testDb.pool);
  gp = await insertGraphGPlus(testDb.pool, g);
});

afterAll(async () => {
  await testDb?.reset();
  await testDb?.pool.end();
});

async function getGroup(as: GName, groupId: string): Promise<Response> {
  const a = makeApp({ db: testDb.db });
  const cookie = await login(a, g.id[as]);
  return call(a, `/api/v1/peer-groups/${groupId}`, { cookie });
}

async function detail(as: GName, groupId: string): Promise<PeerGroupDetail> {
  const res = await getGroup(as, groupId);
  expect(res.status, `${as} が ${groupId} の詳細`).toBe(200);
  return (await res.json()) as PeerGroupDetail;
}

describe('GET /api/v1/peer-groups/{id}（PG-5-01・PG-5-02）', () => {
  it('PG-5: C でログインして P → 200、ちょうど11項目（Sprint 3 で読み替え）。interfaces は t1 → t3、createdBy は A、memberCount 2、members [A, B]、relationToMe {isMember: false, similarity: 0}（PG-5-01）', async () => {
    const res = await getGroup('C', gp.P);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type') ?? '').toMatch(/^application\/json/);
    const d = (await res.json()) as PeerGroupDetail;
    expect(Object.keys(d).sort()).toEqual(
      [
        'connectionRequests',
        'createdAt',
        'createdBy',
        'id',
        'interfaces',
        'memberCount',
        'members',
        'name',
        'pendingInvitations',
        'purpose',
        'relationToMe',
      ].sort(),
    );
    expect(d.id).toBe(GP_IDS.P);
    expect(d.name).toBe('P');
    expect(d.purpose).toBe('Pの目的');
    expect(d.interfaces).toEqual([
      { category: 'thought', name: 't1' },
      { category: 'skill', name: 't3' },
    ]);
    expect(d.createdBy).toEqual(g.summary.A);
    expect(d.createdAt).toBe('2026-01-01T00:00:00.000Z');
    expect(d.memberCount).toBe(2);
    expect(d.members).toEqual([g.summary.A, g.summary.B]);
    for (const m of d.members) expect(Object.keys(m).sort()).toEqual(['affiliation', 'id', 'name', 'subnet']);
    expect(d.relationToMe).toEqual({ isMember: false, similarity: 0, connected: false });
  });

  it('PG-5: A で P → {isMember: true, similarity: 2/3}、B で P → {true, 1/3}、D で P → {false, 2/3}（メンバーでなくても似ている度を返す。誤差 1e-9）（PG-5-02）', async () => {
    const cases: [GName, boolean, number][] = [
      ['A', true, GP_SIMILARITY.PA],
      ['B', true, GP_SIMILARITY.PB],
      ['D', false, GP_SIMILARITY.PD],
    ];
    for (const [as, isMember, sim] of cases) {
      const d = await detail(as, gp.P);
      expect(Object.keys(d.relationToMe).sort(), as).toEqual(['connected', 'isMember', 'similarity']);
      expect(d.relationToMe.isMember, as).toBe(isMember);
      expectClose(d.relationToMe.similarity, sim);
    }
  });

  it('PG-5: memberCount は常に members の件数と同じ（P・Q・R）（PG-5-01・network.md §10.3）', async () => {
    for (const name of ['P', 'Q', 'R'] as const) {
      const d = await detail('A', gp[name]);
      expect(d.memberCount, name).toBe(d.members.length);
    }
  });
});

describe('メンバーの並び（PG-5-03）', () => {
  it('PG-5: Q の members は加わった順 [D, F, E]（name の順 [D, E, F] にしない）（PG-5-03）', async () => {
    const d = await detail('A', gp.Q);
    expect(d.members.map((m) => m.name)).toEqual(['D', 'F', 'E']);
    expect(d.memberCount).toBe(3);
  });

  it('PG-5: id を固定した3人を、id の順とも name の順とも違う順に加わらせる → members は加わった順（id の順で並べる誤りを見つける）（PG-5-03）', async () => {
    // 加わる順 K1 → K2 → K3。id の順は K2 < K3 < K1、name の順は K3（m1）< K1（m2）< K2（m3）
    const k1 = await insertPeer(testDb.pool, { id: 'cccccccc-0000-4000-8000-0000000000c1', name: 'm2', subnet: 's1' });
    const k2 = await insertPeer(testDb.pool, { id: 'aaaaaaaa-0000-4000-8000-0000000000a2', name: 'm3', subnet: 's1' });
    const k3 = await insertPeer(testDb.pool, { id: 'bbbbbbbb-0000-4000-8000-0000000000b3', name: 'm1', subnet: 's1' });
    const gid = await insertGroup(testDb.pool, {
      name: '並びの会',
      createdBy: k1,
      members: [k1, k2, k3],
      interfaceIds: [g.iface.t1],
    });
    const d = await detail('A', gid);
    expect(d.members.map((m) => m.id)).toEqual([k1, k2, k3]);
  });

  it('PG-5: joined_at が同じ2人は name の文字コード順（id の順と逆になるように入れる）（PG-5-03）', async () => {
    const creator = await insertPeer(testDb.pool, { name: 'c0', subnet: 's1' });
    // name の順は Y < Z、id の順は Z < Y
    const z = await insertPeer(testDb.pool, { id: '11111111-0000-4000-8000-00000000000f', name: 'Z', subnet: 's1' });
    const y = await insertPeer(testDb.pool, { id: 'ffffffff-0000-4000-8000-00000000000f', name: 'Y', subnet: 's1' });
    const same = '2026-03-01T00:00:00.000Z';
    const gid = await insertGroup(testDb.pool, {
      name: '同時に加わる会',
      createdBy: creator,
      createdAt: '2026-02-28T00:00:00.000Z',
      members: [creator, z, y],
      joinedAt: ['2026-02-28T00:00:00.000Z', same, same],
      interfaceIds: [g.iface.t1],
    });
    const d = await detail('A', gid);
    expect(d.members.map((m) => m.name)).toEqual(['c0', 'Y', 'Z']);
  });
});

describe('入力・存在・ログイン・DB（PG-5-04）', () => {
  it('PG-5: 存在しない uuid → 404 PEER_GROUP_NOT_FOUND、abc → 400 VALIDATION_ERROR（PG-5-04）', async () => {
    await expectError(await getGroup('A', MISSING_ID), 404, 'PEER_GROUP_NOT_FOUND');
    await expectError(await getGroup('A', 'abc'), 400, 'VALIDATION_ERROR');
  });

  it('PG-5: P の id を大文字にしても 200 で、応答の id は小文字（PG-5-04）', async () => {
    // 前提: 大文字にすると元の id と文字が違う（G+ の id は a〜f を含む。sprint-2.md の G+ の表）
    expect(GP_IDS.P.toUpperCase()).not.toBe(GP_IDS.P);
    const res = await getGroup('A', GP_IDS.P.toUpperCase());
    expect(res.status).toBe(200);
    expect(((await res.json()) as PeerGroupDetail).id).toBe(GP_IDS.P);
  });

  it('PG-5: a〜f を含む id のグループを大文字の id で引いても 200 で、応答の id は小文字（英字だけの部分が長い id でも、G+ と別のグループで確かめる）（PG-5-04）', async () => {
    const id = 'abcdef00-0000-4000-8000-0000000000ab';
    await insertGroup(testDb.pool, {
      id,
      name: '英字の会',
      createdBy: g.id.A,
      members: [g.id.A],
      interfaceIds: [g.iface.t1],
    });
    const res = await getGroup('A', id.toUpperCase());
    expect(res.status).toBe(200);
    expect(((await res.json()) as PeerGroupDetail).id).toBe(id);
  });

  it('PG-5: ピアの id をグループの id として渡すと 404 PEER_GROUP_NOT_FOUND（ピアとグループの id を取り違えない）（PG-5-04）', async () => {
    await expectError(await getGroup('A', g.id.A), 404, 'PEER_GROUP_NOT_FOUND');
  });

  it('PG-5: Cookie なし → 401（id が abc でも 401。ログインの確認が入力の検証より先）（PG-5-04）', async () => {
    const a = makeApp({ db: testDb.db });
    await expectError(await call(a, `/api/v1/peer-groups/${gp.P}`), 401, 'UNAUTHENTICATED');
    await expectError(await call(a, '/api/v1/peer-groups/abc'), 401, 'UNAUTHENTICATED');
  });

  it('PG-5: 正しい Cookie で DB 接続エラーの状態 → 503 DB_UNAVAILABLE（PG-5-04）', async () => {
    const cookie = await login(makeApp({ db: testDb.db }), g.id.A);
    for (const allow of [0, 1]) {
      const guarded = guardedDb(testDb.pool, allow);
      await expectError(
        await call(makeApp({ db: guarded.db }), `/api/v1/peer-groups/${gp.P}`, { cookie }),
        503,
        'DB_UNAVAILABLE',
      );
    }
  });
});
