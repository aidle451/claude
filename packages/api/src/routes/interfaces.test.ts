// GET /interfaces のテスト。受入条件 PG-1-03（openapi 0.3.0 `/interfaces`）
// scb_test にテスト用のグラフ G を入れて行う（docs/sprints/sprint-2.md「API テスト用の小さなグラフ（G と G+）」）
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seed } from '../db/seed';
import { createTestDb } from '../test/db';
import { type GraphG, insertGraphG, insertInterfaces } from '../test/graph-g';
import { call, expectError, guardedDb, login, makeApp } from '../test/app-helpers';

type InterfaceItem = { id: string; category: string; name: string };

const UUID_LOWER = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CATEGORY_ORDER = ['thought', 'skill', 'activity'];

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

async function getInterfaces(peerId = g.id.A): Promise<Response> {
  const a = makeApp({ db: testDb.db });
  const cookie = await login(a, peerId);
  return call(a, '/api/v1/interfaces', { cookie });
}

/** 文字コード順（Unicode のコードポイント順）で比べる。言語の並び順（localeCompare）を使わない */
function codepointCompare(x: string, y: string): number {
  return x < y ? -1 : x > y ? 1 : 0;
}

describe('GET /api/v1/interfaces（PG-1-03）', () => {
  it('PG-1: A でログイン → 200、本文はちょうど { interfaces }、t1〜t4 の4件が t1, t2（thought）→ t3（skill）→ t4（activity）の順で、各要素はちょうど id（小文字の uuid）・category・name（PG-1-03）', async () => {
    const res = await getInterfaces();
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type') ?? '').toMatch(/^application\/json/);
    const body = (await res.json()) as { interfaces: InterfaceItem[] };
    expect(Object.keys(body)).toEqual(['interfaces']);
    expect(body.interfaces).toEqual([
      { id: g.iface.t1, category: 'thought', name: 't1' },
      { id: g.iface.t2, category: 'thought', name: 't2' },
      { id: g.iface.t3, category: 'skill', name: 't3' },
      { id: g.iface.t4, category: 'activity', name: 't4' },
    ]);
    for (const i of body.interfaces) {
      expect(Object.keys(i).sort()).toEqual(['category', 'id', 'name']);
      expect(i.id).toMatch(UUID_LOWER);
    }
  });

  it('PG-1: 同じ種別の中は name の文字コード順（言語の並び順ではない。B → a → t1 → t2）（PG-1-03）', async () => {
    await insertInterfaces(testDb.pool, ['a', 'B'], 'thought');
    const res = await getInterfaces();
    expect(res.status).toBe(200);
    const body = (await res.json()) as { interfaces: InterfaceItem[] };
    expect(body.interfaces.filter((i) => i.category === 'thought').map((i) => i.name)).toEqual(['B', 'a', 't1', 't2']);
  });

  it('PG-1: Cookie なし → 401 UNAUTHENTICATED（PG-1-03）', async () => {
    await expectError(await call(makeApp({ db: testDb.db }), '/api/v1/interfaces'), 401, 'UNAUTHENTICATED');
  });

  it('PG-1: 正しい Cookie で、ログインの確認の後の問い合わせが接続エラー → 503 DB_UNAVAILABLE（PG-1-03）', async () => {
    const cookie = await login(makeApp({ db: testDb.db }), g.id.A);
    const guarded = guardedDb(testDb.pool, 1);
    const res = await call(makeApp({ db: guarded.db }), '/api/v1/interfaces', { cookie });
    await expectError(res, 503, 'DB_UNAVAILABLE');
    expect(guarded.calls(), 'ログインの確認より後の問い合わせが無い').toBeGreaterThan(1);
  });

  it('PG-1: DB に全く問い合わせできない状態（ログインの確認も失敗）でも 503 DB_UNAVAILABLE（PG-1-03）', async () => {
    const cookie = await login(makeApp({ db: testDb.db }), g.id.A);
    const guarded = guardedDb(testDb.pool, 0);
    await expectError(await call(makeApp({ db: guarded.db }), '/api/v1/interfaces', { cookie }), 503, 'DB_UNAVAILABLE');
  });

  it('PG-1: scb_test に seed(db) → 30件で、thought・skill・activity が各10件、種別 → name の文字コード順（PG-1-03）', async () => {
    await seed(testDb.db);
    const a = makeApp({ db: testDb.db });
    const peers = (await (await call(a, '/api/v1/peers')).json()) as { peers: { id: string }[] };
    const res = await getInterfaces(peers.peers[0]!.id);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { interfaces: InterfaceItem[] };
    expect(body.interfaces).toHaveLength(30);
    for (const c of CATEGORY_ORDER) {
      expect(
        body.interfaces.filter((i) => i.category === c),
        c,
      ).toHaveLength(10);
    }
    const sorted = [...body.interfaces].sort(
      (x, y) =>
        CATEGORY_ORDER.indexOf(x.category) - CATEGORY_ORDER.indexOf(y.category) || codepointCompare(x.name, y.name),
    );
    expect(body.interfaces).toEqual(sorted);
  });
});
