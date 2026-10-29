// Sprint 2 で足したパスの、定義していないメソッドの 404 のテスト。受入条件 PG-2-10（T1-1-05 と同じ。ADR 0005）
// 404 はログインの確認より先に決まり、Cookie の有無にかかわらず 404 NOT_FOUND で Set-Cookie を返さない
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from '../test/db';
import { type GraphG, insertGraphG } from '../test/graph-g';
import { call, expectError, expectNoSetCookie, login, makeApp } from '../test/app-helpers';

const ANY_ID = 'c3000000-0000-4000-8000-00000000000c';

/** 定義していないメソッドとパスの組（sprint-2.md PG-2-10） */
const UNDEFINED: [string, string][] = [
  ['GET', '/api/v1/peer-groups'],
  ['PUT', `/api/v1/peer-groups/${ANY_ID}`],
  ['DELETE', `/api/v1/peer-groups/${ANY_ID}`],
  ['GET', `/api/v1/peer-groups/${ANY_ID}/invitations`],
  ['GET', `/api/v1/group-invitations/${ANY_ID}/accept`],
  ['GET', '/api/v1/notifications/read'],
  ['DELETE', '/api/v1/notifications'],
  // Sprint 3 で足したパス（sprint-3.md の読み替えの表の PG-2-10。同じテストに足す）
  ['GET', '/api/v1/connection-requests'],
  ['GET', `/api/v1/group-connection-requests/${ANY_ID}`],
  ['GET', `/api/v1/connection-requests/${ANY_ID}/accept`],
];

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

describe('Sprint 2 のパスの未対応メソッド（PG-2-10）', () => {
  it('PG-2: Cookie なしで10の組（Sprint 3 で3つ足した） → すべて 404 NOT_FOUND（本文ちょうど）、Set-Cookie なし（401 にならない）（PG-2-10）', async () => {
    const a = makeApp({ db: testDb.db });
    for (const [method, path] of UNDEFINED) {
      const res = await call(a, path, { method });
      expect(res.status, `${method} ${path}`).toBe(404);
      await expectError(res, 404, 'NOT_FOUND');
      expectNoSetCookie(res);
    }
  });

  it('PG-2: A でログイン済みの Cookie を付けても10の組（Sprint 3 で3つ足した） → すべて 404 NOT_FOUND（本文ちょうど）、Set-Cookie なし（PG-2-10）', async () => {
    const a = makeApp({ db: testDb.db });
    const cookie = await login(a, g.id.A);
    for (const [method, path] of UNDEFINED) {
      const res = await call(a, path, { method, cookie });
      expect(res.status, `${method} ${path}`).toBe(404);
      await expectError(res, 404, 'NOT_FOUND');
      expectNoSetCookie(res);
    }
  });
});
