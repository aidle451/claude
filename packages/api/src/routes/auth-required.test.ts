// ログインが必要な3つのルートで、正しくない Cookie を同じく扱うことのテスト。受入条件 S1-1-10〜S1-1-12・S1-2-10・S1-3-07
// ADR 0007: どのルートも同じログインの確認（署名 → 期限 → DB でピアの存在）を通す。/me だけに確認を付け、
// ほかのルートに緩い確認（期限やピアの存在を見ない）を付けた実装を見逃さないよう、ルートごとに確かめる
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from '../test/db';
import { type GraphG, insertGraphG } from '../test/graph-g';
import {
  SESSION_MAX_AGE,
  T0_MS,
  call,
  createClock,
  expectClearsSession,
  expectError,
  joinSessionValue,
  login,
  makeApp,
  splitSessionValue,
} from '../test/app-helpers';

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

/** ログインが必要なルート（A でログインし、A 自身を対象にする） */
const ROUTES: { label: string; path: () => string }[] = [
  { label: 'GET /me', path: () => '/api/v1/me' },
  { label: 'GET /peers/{A}', path: () => `/api/v1/peers/${g.id.A}` },
  { label: 'GET /peers/{A}/network', path: () => `/api/v1/peers/${g.id.A}/network?depth=3` },
  // Sprint 2 で足したログインが必要な GET（同じログインの確認を通すこと。PG-1-03・PG-3-09）
  { label: 'GET /interfaces', path: () => '/api/v1/interfaces' },
  { label: 'GET /notifications', path: () => '/api/v1/notifications' },
  // Sprint 4 で足したログインが必要な GET（S2-1-13。同じログインの確認を通すこと）
  { label: 'GET /search', path: () => '/api/v1/search' },
];

describe('ログインが必要なルートの Cookie の確認（S1-1-10〜S1-1-12）', () => {
  for (const route of ROUTES) {
    it(`S1-1: ${route.label} — 正しい Cookie なら200（下の3つの確認の前提）（S1-1-03・S1-2-01・S1-3-01）`, async () => {
      const a = makeApp({ db: testDb.db });
      const cookie = await login(a, g.id.A);
      const res = await call(a, route.path(), { cookie });
      expect(res.status).toBe(200);
    });

    it(`S1-1: ${route.label} — 期限ちょうど（発行から 604800 秒後）の Cookie は401 UNAUTHENTICATED で Cookie を消す（S1-1-11）`, async () => {
      const clock = createClock(T0_MS);
      const a = makeApp({ db: testDb.db, clock });
      const cookie = await login(a, g.id.A);
      clock.set(T0_MS + SESSION_MAX_AGE * 1000);
      const res = await call(a, route.path(), { cookie });
      await expectError(res, 401, 'UNAUTHENTICATED');
      expectClearsSession(res);
    });

    it(`S1-1: ${route.label} — 署名の1文字を変えた Cookie は401 UNAUTHENTICATED で Cookie を消す（S1-1-10 (2)）`, async () => {
      const a = makeApp({ db: testDb.db });
      const good = await login(a, g.id.A);
      const { id, exp, sig } = splitSessionValue(good);
      // 署名の途中の1文字を別の文字に替える（末尾は符号化の余りのビットで同じ値になりうるため避ける）
      const pos = Math.floor(sig.length / 2);
      const swapped = sig[pos] === 'A' ? 'B' : 'A';
      const cookie = joinSessionValue([id, exp, sig.slice(0, pos) + swapped + sig.slice(pos + 1)]);
      const res = await call(a, route.path(), { cookie });
      await expectError(res, 401, 'UNAUTHENTICATED');
      expectClearsSession(res);
    });

    it(`S1-1: ${route.label} — ログイン後に A を DB から削除した Cookie は401 UNAUTHENTICATED で Cookie を消す（404 にしない。ログインの確認が対象の存在確認より先）（S1-1-12）`, async () => {
      const a = makeApp({ db: testDb.db });
      const cookie = await login(a, g.id.A);
      await testDb.pool.query('DELETE FROM peers WHERE id = $1', [g.id.A]);
      const res = await call(a, route.path(), { cookie });
      await expectError(res, 401, 'UNAUTHENTICATED');
      expectClearsSession(res);
    });
  }
});
