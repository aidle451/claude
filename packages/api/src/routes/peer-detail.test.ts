// GET /peers/{id}（ピアの詳細と自分との関係）のテスト。受入条件 S1-3-01〜S1-3-10
// 計算の定義は docs/design/network.md §1〜§5。scb_test にテスト用のグラフ G を入れて行う
// Sprint 2: 項目名をインターフェース（interfaces）に読み替え（ADR 0008）、PG-1-01（旧名の項目が無い）
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seed } from '../db/seed';
import { createTestDb } from '../test/db';
import { type GName, type GraphG, G_SIMILARITY, insertGraphG } from '../test/graph-g';
import { call, expectClose, expectError, guardedDb, login, makeApp } from '../test/app-helpers';
import { LEGACY } from '../test/legacy-names';

type PeerSummary = { id: string; name: string; affiliation: string; subnet: string };
type PeerDetail = {
  id: string;
  name: string;
  affiliation: string;
  area: string;
  bio: string;
  subnet: string;
  interfaces: { category: string; name: string }[];
  degree: number;
  relationToMe: { hop: number | null; similarity: number; mutualConnections: PeerSummary[] };
};

let testDb: Awaited<ReturnType<typeof createTestDb>>;
let g: GraphG;

beforeAll(async () => {
  testDb = await createTestDb();
});

beforeEach(async () => {
  await testDb.reset();
  g = await insertGraphG(testDb.pool);
});

afterAll(async () => {
  await testDb?.reset();
  await testDb?.pool.end();
});

const MISSING_ID = '00000000-0000-4000-8000-000000000000';

async function session(as: GName) {
  const a = makeApp({ db: testDb.db });
  const cookie = await login(a, g.id[as]);
  return { a, cookie };
}

async function detail(as: GName, target: GName): Promise<PeerDetail> {
  const { a, cookie } = await session(as);
  const res = await call(a, `/api/v1/peers/${g.id[target]}`, { cookie });
  expect(res.status, `${as} から ${target} の詳細`).toBe(200);
  return (await res.json()) as PeerDetail;
}

describe('GET /api/v1/peers/{id}', () => {
  it('S1-3: A でログインして D → ちょうど10項目（Sprint 3 で groups を足して読み替え）、degree 3、interfaces は t1, t2, t3 の順、relationToMe は hop 2・similarity 1・共通の知人 [B, C]（S1-3-01）', async () => {
    const { a, cookie } = await session('A');
    const res = await call(a, `/api/v1/peers/${g.id.D}`, { cookie });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type') ?? '').toMatch(/^application\/json/);
    const d = (await res.json()) as PeerDetail;
    expect(Object.keys(d).sort()).toEqual(
      ['affiliation', 'area', 'bio', 'degree', 'groups', 'id', 'interfaces', 'name', 'relationToMe', 'subnet'].sort(),
    );
    expect(d.id).toBe(g.id.D);
    expect(d.name).toBe('D');
    expect(d.affiliation).toBe(g.summary.D.affiliation);
    expect(d.area).toBe('地域D');
    expect(d.bio).toBe('自己紹介D');
    expect(d.subnet).toBe(g.summary.D.subnet);
    expect(d.degree).toBe(3);
    expect(d.interfaces).toEqual([
      { category: 'thought', name: 't1' },
      { category: 'thought', name: 't2' },
      { category: 'skill', name: 't3' },
    ]);
    // Sprint 3 の読み替え: relationToMe は4項目（pendingRequest。A→D は G の返事待ちなので null でない）
    expect(Object.keys(d.relationToMe).sort()).toEqual(['hop', 'mutualConnections', 'pendingRequest', 'similarity']);
    expect(d.relationToMe.hop).toBe(2);
    expectClose(d.relationToMe.similarity, G_SIMILARITY.AD);
    // 共通の知人は PeerSummary の4項目で、name の文字コード順
    expect(d.relationToMe.mutualConnections).toEqual([g.summary.B, g.summary.C]);
    for (const m of d.relationToMe.mutualConnections) {
      expect(Object.keys(m).sort()).toEqual(['affiliation', 'id', 'name', 'subnet']);
    }
  });

  it('S1-3: A でログインして B → hop 1、similarity 2/3（誤差 1e-9）、共通の知人 [C]（S1-3-02）', async () => {
    const d = await detail('A', 'B');
    expect(d.relationToMe.hop).toBe(1);
    expectClose(d.relationToMe.similarity, G_SIMILARITY.AB);
    expect(d.relationToMe.mutualConnections).toEqual([g.summary.C]);
  });

  it('S1-3: A でログインして E → hop 3、similarity 0、共通の知人 []（S1-3-03）', async () => {
    const d = await detail('A', 'E');
    expect(d.relationToMe.hop).toBe(3);
    expect(d.relationToMe.similarity).toBe(G_SIMILARITY.AE);
    expect(d.relationToMe.mutualConnections).toEqual([]);
  });

  it('S1-3: A でログインして F → hop null・similarity 0。X → hop null・similarity 1/3・共通の知人 []（S1-3-04）', async () => {
    const f = await detail('A', 'F');
    expect(f.relationToMe.hop).toBeNull();
    expect(f.relationToMe.similarity).toBe(0);

    const x = await detail('A', 'X');
    expect(x.relationToMe.hop).toBeNull();
    expectClose(x.relationToMe.similarity, G_SIMILARITY.AX);
    expect(x.relationToMe.mutualConnections).toEqual([]);
    expect(x.degree).toBe(0);
  });

  it('S1-3: A でログインして A（自分）→ hop 0、similarity 1、共通の知人 []、degree 2（S1-3-05）', async () => {
    const d = await detail('A', 'A');
    expect(d.relationToMe.hop).toBe(0);
    expect(d.relationToMe.similarity).toBe(1);
    expect(d.relationToMe.mutualConnections).toEqual([]);
    expect(d.degree).toBe(2);
  });

  it('S1-3: G に無い uuid は404 PEER_NOT_FOUND、abc は400 VALIDATION_ERROR、B の大文字の id は200で id が小文字（S1-3-06）', async () => {
    const { a, cookie } = await session('A');
    await expectError(await call(a, `/api/v1/peers/${MISSING_ID}`, { cookie }), 404, 'PEER_NOT_FOUND');
    await expectError(await call(a, '/api/v1/peers/abc', { cookie }), 400, 'VALIDATION_ERROR');
    const res = await call(a, `/api/v1/peers/${g.id.B.toUpperCase()}`, { cookie });
    expect(res.status).toBe(200);
    expect(((await res.json()) as PeerDetail).id).toBe(g.id.B);
  });

  it('S1-3: Cookie なしなら B でも abc でも401（S1-3-07）', async () => {
    const a = makeApp({ db: testDb.db });
    await expectError(await call(a, `/api/v1/peers/${g.id.B}`), 401, 'UNAUTHENTICATED');
    await expectError(await call(a, '/api/v1/peers/abc'), 401, 'UNAUTHENTICATED');
  });

  it('S1-3: D でログインすると A は hop 2・similarity 1・共通の知人 [B, C]、E は hop 1、F は hop 2（基準はログイン中のピア）（S1-3-08）', async () => {
    const a = await detail('D', 'A');
    expect(a.relationToMe.hop).toBe(2);
    expectClose(a.relationToMe.similarity, G_SIMILARITY.AD);
    expect(a.relationToMe.mutualConnections).toEqual([g.summary.B, g.summary.C]);

    expect((await detail('D', 'E')).relationToMe.hop).toBe(1);
    expect((await detail('D', 'F')).relationToMe.hop).toBe(2);
  });

  it('S1-3: ログインの確認の後の問い合わせが接続エラーなら503 DB_UNAVAILABLE（S1-3-09）', async () => {
    const cookie = await login(makeApp({ db: testDb.db }), g.id.A);
    const guarded = guardedDb(testDb.pool, 1);
    const res = await call(makeApp({ db: guarded.db }), `/api/v1/peers/${g.id.B}`, { cookie });
    await expectError(res, 503, 'DB_UNAVAILABLE');
    expect(guarded.calls(), 'ログインの確認より後の問い合わせが無い').toBeGreaterThan(1);
  });

  it('S1-3: シードで 山田 太郎 から 佐藤 花子 → hop 2、similarity > 0、共通の知人は1人以上で全員が2人の両方と直接つながっている（S1-3-10）', async () => {
    await seed(testDb.db);
    const a = makeApp({ db: testDb.db });
    const peers = (await (await call(a, '/api/v1/peers')).json()) as { peers: PeerSummary[] };
    const yamada = peers.peers.find((p) => p.name === '山田 太郎')!;
    const sato = peers.peers.find((p) => p.name === '佐藤 花子')!;
    const cookie = await login(a, yamada.id);
    const res = await call(a, `/api/v1/peers/${sato.id}`, { cookie });
    expect(res.status).toBe(200);
    const d = (await res.json()) as PeerDetail;
    expect(d.relationToMe.hop).toBe(2);
    expect(d.relationToMe.similarity).toBeGreaterThan(0);
    expect(d.relationToMe.mutualConnections.length).toBeGreaterThanOrEqual(1);

    const conns = await testDb.pool.query<{ a: string; b: string }>(
      'SELECT peer_a::text AS a, peer_b::text AS b FROM connections',
    );
    const linked = new Set(conns.rows.map((r) => `${r.a}|${r.b}`));
    const isLinked = (x: string, y: string) => linked.has([x, y].sort().join('|'));
    for (const m of d.relationToMe.mutualConnections) {
      expect(isLinked(m.id, yamada.id), `${m.name} と 山田 太郎`).toBe(true);
      expect(isLinked(m.id, sato.id), `${m.name} と 佐藤 花子`).toBe(true);
    }
  });
});

describe('PG-1 インターフェースの名前（GET /peers/{id}）', () => {
  it('PG-1: A でログインして D → ちょうど9項目で旧名の項目が無く、interfaces は t1, t2（thought）→ t3（skill）の順、各要素はちょうど category・name の2項目（PG-1-01）', async () => {
    const { a, cookie } = await session('A');
    const res = await call(a, `/api/v1/peers/${g.id.D}`, { cookie });
    expect(res.status).toBe(200);
    const d = (await res.json()) as PeerDetail;
    expect(Object.keys(d).sort()).toEqual(
      ['affiliation', 'area', 'bio', 'degree', 'groups', 'id', 'interfaces', 'name', 'relationToMe', 'subnet'].sort(),
    );
    expect(d).not.toHaveProperty(LEGACY.field);
    expect(d.interfaces).toEqual([
      { category: 'thought', name: 't1' },
      { category: 'thought', name: 't2' },
      { category: 'skill', name: 't3' },
    ]);
    for (const i of d.interfaces) {
      expect(Object.keys(i).sort()).toEqual(['category', 'name']);
    }
  });
});
