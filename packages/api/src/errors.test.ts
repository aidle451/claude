// 業務上のエラーの例外のテスト。受入条件 T1-1-03・T1-1-06（ADR 0005 Sprint 1 追記の #1）
//
// 例外クラスは ADR 0005 で「status・code・message を持つ専用の例外クラス」とだけ決まっている。
// テストでは仮に packages/api/src/errors.ts の AppError（new AppError(status, code, message)）とする（報告に記載）
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppError } from './errors';
import { createTestDb } from './test/db';
import { call, collectLogs, expectError, makeApp } from './test/app-helpers';

let testDb: Awaited<ReturnType<typeof createTestDb>>;

beforeAll(async () => {
  testDb = await createTestDb();
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await testDb?.pool.end();
});

function appThrowing(make: () => unknown) {
  const app = makeApp({ db: testDb.db });
  app.get('/api/v1/test-throw', () => {
    throw make();
  });
  return app;
}

describe('AppError（業務上のエラーの例外）', () => {
  it('T1-1: 例外は status・code・message を持つ（ADR 0005 #1）（T1-1-03）', () => {
    const err = new AppError(404, 'PEER_NOT_FOUND', '指定された人が見つかりません');
    expect(err).toBeInstanceOf(Error);
    expect(err.status).toBe(404);
    expect(err.code).toBe('PEER_NOT_FOUND');
    expect(err.message).toBe('指定された人が見つかりません');
  });

  it('T1-1: テスト用のルートで投げると404で、本文がちょうど PEER_NOT_FOUND の {code,message}（T1-1-03）', async () => {
    const res = await call(
      appThrowing(() => new AppError(404, 'PEER_NOT_FOUND', '指定された人が見つかりません')),
      '/api/v1/test-throw',
    );
    await expectError(res, 404, 'PEER_NOT_FOUND');
  });

  it('T1-1: 業務上のエラーの 4xx はログを出さない（T1-1-06）', async () => {
    // console と process.stderr.write の両方を集める
    const logged = collectLogs();
    const res = await call(
      appThrowing(() => new AppError(404, 'PEER_NOT_FOUND', '指定された人が見つかりません')),
      '/api/v1/test-throw',
    );
    expect(res.status).toBe(404);
    expect(logged).toEqual([]);
  });
});
