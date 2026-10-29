// GET /peers/{id}/network のテスト。受入条件 S1-2-01〜S1-2-13、S1-4-01〜S1-4-03
// 計算の定義は docs/design/network.md。scb_test にテスト用のグラフ G を入れて行う
// Sprint 2 の読み替え（sprint-2.md の受入条件の冒頭）: 項目名をインターフェース（interfaces）に、応答に groups・memberships（G では空配列）が加わる
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seed } from '../db/seed';
import { createTestDb } from '../test/db';
import { type GName, type GraphG, G_SIMILARITY, insertGraphG } from '../test/graph-g';
import { call, expectError, guardedDb, login, makeApp } from '../test/app-helpers';

type NetworkNode = {
  id: string;
  name: string;
  hop: number;
  degree: number;
  interfaces: { category: string; name: string }[];
};
type NetworkEdge = { source: string; target: string; strength: number };
type Network = {
  center: string;
  depth: number;
  nodes: NetworkNode[];
  edges: NetworkEdge[];
  groups: unknown[];
  memberships: unknown[];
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

/** 名前の組を、source < target の id の組に直す */
function edgeKey(x: GName, y: GName): string {
  return [g.id[x], g.id[y]].sort().join('|');
}

function nameOf(id: string): string {
  const entry = Object.entries(g.id).find(([, v]) => v === id);
  return entry ? entry[0] : `?${id}`;
}

async function asA() {
  const a = makeApp({ db: testDb.db });
  const cookie = await login(a, g.id.A);
  return { a, cookie };
}

async function getNetwork(path: string, as: GName = 'A'): Promise<{ res: Response; body: Network }> {
  const a = makeApp({ db: testDb.db });
  const cookie = await login(a, g.id[as]);
  const res = await call(a, path, { cookie });
  const body = res.status === 200 ? ((await res.clone().json()) as Network) : (undefined as unknown as Network);
  return { res, body };
}

function hopsByName(n: Network): Record<string, number> {
  return Object.fromEntries(n.nodes.map((node) => [nameOf(node.id), node.hop]));
}

function edgeKeys(n: Network): string[] {
  return n.edges.map((e) => `${e.source}|${e.target}`);
}

describe('GET /api/v1/peers/{id}/network（中心が自分）', () => {
  it('S1-2: depth=3 で center=A・depth=3、nodes はちょうど A(0)・B(1)・C(1)・D(2)・E(3)（F・X を含まない）、edges はちょうど6本（B-C を含み E-F を含まない）（S1-2-01）', async () => {
    const { res, body } = await getNetwork(`/api/v1/peers/${g.id.A}/network?depth=3`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type') ?? '').toMatch(/^application\/json/);
    // Sprint 3 の読み替え: 最上位は8項目（groupConnections・groupGroupConnections。G では空配列）
    expect(Object.keys(body).sort()).toEqual(
      [
        'center',
        'depth',
        'edges',
        'groupConnections',
        'groupGroupConnections',
        'groups',
        'memberships',
        'nodes',
      ].sort(),
    );
    expect(body.groups).toEqual([]);
    expect(body.memberships).toEqual([]);
    expect(body.center).toBe(g.id.A);
    expect(body.depth).toBe(3);
    expect(hopsByName(body)).toEqual({ A: 0, B: 1, C: 1, D: 2, E: 3 });
    expect(new Set(edgeKeys(body))).toEqual(
      new Set([
        edgeKey('A', 'B'),
        edgeKey('A', 'C'),
        edgeKey('B', 'C'),
        edgeKey('B', 'D'),
        edgeKey('C', 'D'),
        edgeKey('D', 'E'),
      ]),
    );
    expect(body.edges).toHaveLength(6);
  });

  it('S1-2: depth=1 は A・B・C と A-B・A-C・B-C、depth=2 は D と B-D・C-D が加わる（S1-2-02）', async () => {
    const d1 = await getNetwork(`/api/v1/peers/${g.id.A}/network?depth=1`);
    expect(d1.res.status).toBe(200);
    expect(d1.body.depth).toBe(1);
    expect(hopsByName(d1.body)).toEqual({ A: 0, B: 1, C: 1 });
    expect(new Set(edgeKeys(d1.body))).toEqual(new Set([edgeKey('A', 'B'), edgeKey('A', 'C'), edgeKey('B', 'C')]));
    expect(d1.body.edges).toHaveLength(3);

    const d2 = await getNetwork(`/api/v1/peers/${g.id.A}/network?depth=2`);
    expect(d2.res.status).toBe(200);
    expect(d2.body.depth).toBe(2);
    expect(hopsByName(d2.body)).toEqual({ A: 0, B: 1, C: 1, D: 2 });
    expect(new Set(edgeKeys(d2.body))).toEqual(
      new Set([edgeKey('A', 'B'), edgeKey('A', 'C'), edgeKey('B', 'C'), edgeKey('B', 'D'), edgeKey('C', 'D')]),
    );
    expect(d2.body.edges).toHaveLength(5);
  });

  it('S1-2: depth を付けないと depth=2 で、depth=2 を付けた時と同じ内容（S1-2-03）', async () => {
    const none = await getNetwork(`/api/v1/peers/${g.id.A}/network`);
    const two = await getNetwork(`/api/v1/peers/${g.id.A}/network?depth=2`);
    expect(none.res.status).toBe(200);
    expect(none.body.depth).toBe(2);
    expect(none.body).toEqual(two.body);
  });

  it('S1-2: 各ノードの degree は全体での数（E は範囲外の F も数えて2、B・C・D は3、A は2）（S1-2-04）', async () => {
    const { body } = await getNetwork(`/api/v1/peers/${g.id.A}/network?depth=3`);
    const degree = Object.fromEntries(body.nodes.map((n) => [nameOf(n.id), n.degree]));
    expect(degree).toEqual({ A: 2, B: 3, C: 3, D: 3, E: 2 });
  });

  it('S1-2: 各線の strength は G の似ている度と誤差 1e-9 以内で一致し、source は2つの id の小さい方（S1-2-05）', async () => {
    const { body } = await getNetwork(`/api/v1/peers/${g.id.A}/network?depth=3`);
    const expected: Record<string, number> = {
      [edgeKey('A', 'B')]: G_SIMILARITY.AB,
      [edgeKey('A', 'C')]: G_SIMILARITY.AC,
      [edgeKey('B', 'C')]: G_SIMILARITY.BC,
      [edgeKey('B', 'D')]: G_SIMILARITY.BD,
      [edgeKey('C', 'D')]: G_SIMILARITY.CD,
      [edgeKey('D', 'E')]: G_SIMILARITY.DE,
    };
    for (const e of body.edges) {
      expect(e.source < e.target, `source が小さい方でない: ${nameOf(e.source)}-${nameOf(e.target)}`).toBe(true);
      const want = expected[`${e.source}|${e.target}`];
      expect(want, `想定外の線 ${nameOf(e.source)}-${nameOf(e.target)}`).toBeDefined();
      expect(Math.abs(e.strength - want!)).toBeLessThanOrEqual(1e-9);
      expect(Object.keys(e).sort()).toEqual(['source', 'strength', 'target']);
    }
    // G の id は name と逆の順（graph-g.ts の G_IDS）。A-B の線の source は name の小さい A ではなく、id の小さい B
    const ab = body.edges.find((e) => [e.source, e.target].sort().join('|') === edgeKey('A', 'B'));
    expect(ab, 'A-B の線がありません').toBeDefined();
    expect(ab!.source).toBe(g.id.B);
    expect(ab!.target).toBe(g.id.A);
  });

  it('S1-2: nodes は hop → name の順（A, B, C, D, E）、edges は source → target の文字列順、同じ id のノードは1回だけ（S1-2-06）', async () => {
    const { body } = await getNetwork(`/api/v1/peers/${g.id.A}/network?depth=3`);
    expect(body.nodes.map((n) => n.name)).toEqual(['A', 'B', 'C', 'D', 'E']);
    const keys = edgeKeys(body);
    expect(keys).toEqual(
      [...body.edges]
        .sort((x, y) => (x.source === y.source ? (x.target < y.target ? -1 : 1) : x.source < y.source ? -1 : 1))
        .map((e) => `${e.source}|${e.target}`),
    );
    const ids = body.nodes.map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('S1-2: D を中心に depth=2 の nodes は hop → name の順で D, B, C, E, A, F（name だけの順 A, B, C, D, E, F や id の順にならない）（S1-2-06）', async () => {
    const { res, body } = await getNetwork(`/api/v1/peers/${g.id.D}/network?depth=2`);
    expect(res.status).toBe(200);
    expect(body.nodes.map((n) => n.name)).toEqual(['D', 'B', 'C', 'E', 'A', 'F']);
    expect(body.nodes.map((n) => n.hop)).toEqual([0, 1, 1, 1, 2, 2]);
  });

  it('S1-2: A の interfaces は t1, t2（thought）→ t3（skill）、E の interfaces は空配列。各ノードはちょうど5項目（S1-2-07）', async () => {
    const { body } = await getNetwork(`/api/v1/peers/${g.id.A}/network?depth=3`);
    const byName = Object.fromEntries(body.nodes.map((n) => [n.name, n]));
    expect(byName.A!.interfaces).toEqual([
      { category: 'thought', name: 't1' },
      { category: 'thought', name: 't2' },
      { category: 'skill', name: 't3' },
    ]);
    expect(byName.E!.interfaces).toEqual([]);
    for (const n of body.nodes) {
      expect(Object.keys(n).sort()).toEqual(['degree', 'hop', 'id', 'interfaces', 'name']);
    }
  });

  it('S1-2: depth が 0・4・01・1.5・abc・空文字・2回指定なら、すべて400 VALIDATION_ERROR（本文ちょうど）（S1-2-08）', async () => {
    const { a, cookie } = await asA();
    for (const q of ['depth=0', 'depth=4', 'depth=01', 'depth=1.5', 'depth=abc', 'depth=', 'depth=1&depth=3']) {
      const res = await call(a, `/api/v1/peers/${g.id.A}/network?${q}`, { cookie });
      expect(res.status, q).toBe(400);
      await expectError(res, 400, 'VALIDATION_ERROR');
    }
  });

  it('S1-2: つながりの無い X を中心にすると200、nodes は X（hop 0・degree 0）だけ、edges は空配列（S1-2-09）', async () => {
    const { res, body } = await getNetwork(`/api/v1/peers/${g.id.X}/network?depth=3`);
    expect(res.status).toBe(200);
    expect(body.center).toBe(g.id.X);
    expect(body.nodes).toEqual([
      { id: g.id.X, name: 'X', hop: 0, degree: 0, interfaces: [{ category: 'thought', name: 't1' }] },
    ]);
    expect(body.edges).toEqual([]);
    expect(body.groups).toEqual([]);
    expect(body.memberships).toEqual([]);
  });

  it('S1-2: Cookie なしなら depth=9 でも id が abc でも401（ログインの確認が入力の検証より先）（S1-2-10）', async () => {
    const a = makeApp({ db: testDb.db });
    await expectError(await call(a, `/api/v1/peers/${g.id.A}/network?depth=9`), 401, 'UNAUTHENTICATED');
    await expectError(await call(a, '/api/v1/peers/abc/network'), 401, 'UNAUTHENTICATED');
  });

  it('S1-2: G に無い uuid は404 PEER_NOT_FOUND、abc は400、G に無い uuid で depth=9 は400（検証が存在の確認より先）（S1-2-11）', async () => {
    const { a, cookie } = await asA();
    await expectError(await call(a, `/api/v1/peers/${MISSING_ID}/network`, { cookie }), 404, 'PEER_NOT_FOUND');
    await expectError(await call(a, '/api/v1/peers/abc/network', { cookie }), 400, 'VALIDATION_ERROR');
    await expectError(
      await call(a, `/api/v1/peers/${MISSING_ID}/network?depth=9`, { cookie }),
      400,
      'VALIDATION_ERROR',
    );
  });

  it('S1-2: A の id を大文字にしても200で、center と hop 0 のノードの id は小文字（S1-2-11）', async () => {
    const { a, cookie } = await asA();
    const res = await call(a, `/api/v1/peers/${g.id.A.toUpperCase()}/network?depth=1`, { cookie });
    expect(res.status).toBe(200);
    const body = (await res.json()) as Network;
    expect(body.center).toBe(g.id.A);
    expect(body.nodes.find((n) => n.hop === 0)!.id).toBe(g.id.A);
  });

  it('S1-2: ログインの確認の後の問い合わせが接続エラーなら503 DB_UNAVAILABLE（S1-2-12）', async () => {
    const cookie = await login(makeApp({ db: testDb.db }), g.id.A);
    // ログインの確認（ピアの存在確認）の1回だけ本物の DB に通し、その後を接続エラーにする
    const guarded = guardedDb(testDb.pool, 1);
    const res = await call(makeApp({ db: guarded.db }), `/api/v1/peers/${g.id.A}/network?depth=3`, { cookie });
    await expectError(res, 503, 'DB_UNAVAILABLE');
    expect(guarded.calls(), 'ログインの確認より後の問い合わせが無い').toBeGreaterThan(1);
  });

  it('S1-2: シードで 山田 太郎 の network（depth=3）は hop 1〜3 が合わせて20人以上で、佐藤 花子 が hop 2（S1-2-13）', async () => {
    await seed(testDb.db);
    const a = makeApp({ db: testDb.db });
    const peers = (await (await call(a, '/api/v1/peers')).json()) as { peers: { id: string; name: string }[] };
    const yamada = peers.peers.find((p) => p.name === '山田 太郎')!;
    const cookie = await login(a, yamada.id);
    const res = await call(a, `/api/v1/peers/${yamada.id}/network?depth=3`, { cookie });
    expect(res.status).toBe(200);
    const body = (await res.json()) as Network;
    expect(body.nodes.filter((n) => n.hop >= 1 && n.hop <= 3).length).toBeGreaterThanOrEqual(20);
    expect(body.nodes.find((n) => n.name === '佐藤 花子')?.hop).toBe(2);
  });
});

describe('GET /api/v1/peers/{id}/network（中心が自分以外。S1-4）', () => {
  it('S1-4: A でログインして D を中心に depth=1 → center=D、nodes は D(0)・B(1)・C(1)・E(1)（A を含まない）、edges は B-C・B-D・C-D・D-E（S1-4-01）', async () => {
    const { res, body } = await getNetwork(`/api/v1/peers/${g.id.D}/network?depth=1`);
    expect(res.status).toBe(200);
    expect(body.center).toBe(g.id.D);
    expect(hopsByName(body)).toEqual({ D: 0, B: 1, C: 1, E: 1 });
    expect(new Set(edgeKeys(body))).toEqual(
      new Set([edgeKey('B', 'C'), edgeKey('B', 'D'), edgeKey('C', 'D'), edgeKey('D', 'E')]),
    );
    expect(body.edges).toHaveLength(4);
  });

  it('S1-4: D を中心に depth=2 → A と F が hop 2（D からの値）。一方 GET /peers/F の relationToMe.hop は null（A からの値）（S1-4-02）', async () => {
    const { a, cookie } = await asA();
    const res = await call(a, `/api/v1/peers/${g.id.D}/network?depth=2`, { cookie });
    expect(res.status).toBe(200);
    const body = (await res.json()) as Network;
    const hops = hopsByName(body);
    expect(hops.A).toBe(2);
    expect(hops.F).toBe(2);

    const detail = await call(a, `/api/v1/peers/${g.id.F}`, { cookie });
    expect(detail.status).toBe(200);
    const d = (await detail.json()) as { relationToMe: { hop: number | null } };
    expect(d.relationToMe.hop).toBeNull();
  });

  it('S1-4: D を中心にした depth=3 の線の strength は、A を中心にした時の同じ線と同じ値（S1-4-03）', async () => {
    const { a, cookie } = await asA();
    const fromD = (await (await call(a, `/api/v1/peers/${g.id.D}/network?depth=3`, { cookie })).json()) as Network;
    const fromA = (await (await call(a, `/api/v1/peers/${g.id.A}/network?depth=3`, { cookie })).json()) as Network;
    const strengthA = new Map(fromA.edges.map((e) => [`${e.source}|${e.target}`, e.strength]));
    let shared = 0;
    for (const e of fromD.edges) {
      const s = strengthA.get(`${e.source}|${e.target}`);
      if (s !== undefined) {
        shared += 1;
        expect(Math.abs(e.strength - s)).toBeLessThanOrEqual(1e-9);
      }
    }
    // D 中心の depth=3 は G の全7本（E-F を含む）。A 中心と共通の6本を比べる
    expect(fromD.edges).toHaveLength(7);
    expect(shared).toBe(6);
  });
});
