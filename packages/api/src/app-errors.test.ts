// 例外から応答への変換（onError）と未対応メソッドの 404 のテスト。受入条件 T1-1-01〜T1-1-06（ADR 0005 Sprint 1 追記）
// 業務上のエラーの例外（T1-1-03）は errors.test.ts に分けた（例外クラスが無くてもこのファイルの確認を動かすため）
import { HTTPException } from 'hono/http-exception';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDb } from './test/db';
import { type GraphG, insertGraphG } from './test/graph-g';
import { MSG, call, collectLogs, expectError, expectNoSetCookie, login, makeApp } from './test/app-helpers';

let testDb: Awaited<ReturnType<typeof createTestDb>>;
let g: GraphG;

beforeAll(async () => {
  testDb = await createTestDb();
});

beforeEach(async () => {
  await testDb.reset();
  g = await insertGraphG(testDb.pool);
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await testDb?.reset();
  await testDb?.pool.end();
});

/** 例外のメッセージ。応答の本文・ログに出てはいけない */
const LEAK = 'boom postgres://scb@db:5432/scb';
const JAPANESE = /[぀-ヿ一-鿿]/;

/** 指定した例外を投げるテスト用のルートを足したアプリ */
function appThrowing(make: () => unknown) {
  const app = makeApp({ db: testDb.db });
  app.get('/api/v1/test-throw', () => {
    throw make();
  });
  return app;
}

function connectionError(): Error {
  return new Error(LEAK, { cause: Object.assign(new Error(LEAK), { code: 'ECONNREFUSED' }) });
}

describe('onError: Hono の HTTPException（T1-1-01・T1-1-02）', () => {
  const table: [number, number, keyof typeof MSG][] = [
    [400, 400, 'VALIDATION_ERROR'],
    [401, 401, 'UNAUTHENTICATED'],
    [404, 404, 'NOT_FOUND'],
    [413, 413, 'REQUEST_REJECTED'],
    [503, 500, 'INTERNAL_ERROR'],
  ];

  for (const [thrown, status, code] of table) {
    it(`T1-1: HTTPException(${thrown}) は ${status} ${code}、本文はちょうど {code,message}（T1-1-01）`, async () => {
      collectLogs();
      const res = await call(
        appThrowing(() => new HTTPException(thrown as ContentfulStatusCode)),
        '/api/v1/test-throw',
      );
      await expectError(res, status, code);
    });

    it(`T1-1: HTTPException(${thrown}) に英語のメッセージと独自の応答を持たせても、本文に出さない（T1-1-02）`, async () => {
      collectLogs();
      const res = await call(
        appThrowing(
          () =>
            new HTTPException(thrown as ContentfulStatusCode, {
              message: `Custom English message ${LEAK}`,
              res: new Response('custom body from res', { status: thrown }),
            }),
        ),
        '/api/v1/test-throw',
      );
      const text = await res.clone().text();
      expect(text).not.toContain('Custom English message');
      expect(text).not.toContain('custom body from res');
      await expectError(res, status, code);
    });
  }
});

describe('onError: 接続エラー・その他（T1-1-04）', () => {
  it('T1-1: cause に code ECONNREFUSED を持つ例外は503 DB_UNAVAILABLE（T1-1-04）', async () => {
    collectLogs();
    const res = await call(appThrowing(connectionError), '/api/v1/test-throw');
    await expectError(res, 503, 'DB_UNAVAILABLE');
  });

  it('T1-1: code の無い普通の Error は500 INTERNAL_ERROR（T1-1-04）', async () => {
    collectLogs();
    const res = await call(
      appThrowing(() => new Error(LEAK)),
      '/api/v1/test-throw',
    );
    await expectError(res, 500, 'INTERNAL_ERROR');
  });
});

describe('ログ（T1-1-06）', () => {
  const quiet: [string, () => unknown][] = [
    ['HTTPException(400)', () => new HTTPException(400, { message: LEAK })],
    ['HTTPException(401)', () => new HTTPException(401, { message: LEAK })],
    ['HTTPException(404)', () => new HTTPException(404, { message: LEAK })],
    ['HTTPException(413)', () => new HTTPException(413, { message: LEAK })],
    [
      'HTTPException(400) 独自の応答付き',
      () => new HTTPException(400, { message: LEAK, res: new Response('custom', { status: 400 }) }),
    ],
  ];
  for (const [label, make] of quiet) {
    it(`T1-1: ${label} は標準エラー・標準出力にログを出さない（T1-1-06）`, async () => {
      const logged = collectLogs();
      const res = await call(appThrowing(make), '/api/v1/test-throw');
      expect(res.status).toBeLessThan(500);
      expect(logged).toEqual([]);
    });
  }

  const loud: [string, () => unknown, number][] = [
    ['HTTPException(503)（応答は500）', () => new HTTPException(503, { message: LEAK }), 500],
    ['接続エラー（503）', connectionError, 503],
    ['普通の Error（500）', () => new Error(LEAK), 500],
  ];
  for (const [label, make, status] of loud) {
    it(`T1-1: ${label} は日本語のログを出し、接続 URL（postgres://）を含めない（T1-1-06）`, async () => {
      const logged = collectLogs();
      const res = await call(appThrowing(make), '/api/v1/test-throw');
      expect(res.status).toBe(status);
      expect(logged.length, 'ログが1件も出ていない（ADR 0005 #6〜#8）').toBeGreaterThan(0);
      const all = logged.join('\n');
      expect(all).toMatch(JAPANESE);
      expect(all).not.toContain('postgres://');
    });
  }
});

describe('未定義のパス・未対応メソッドは404（ログインの確認より先。T1-1-05）', () => {
  const targets = (): [string, string][] => [
    ['GET', '/api/v1/session'],
    ['PUT', '/api/v1/me'],
    ['POST', '/api/v1/peers'],
    ['DELETE', `/api/v1/peers/${g.id.A}`],
    ['POST', `/api/v1/peers/${g.id.A}/network`],
  ];

  it('T1-1: Cookie なしで未対応メソッドを要求すると404 NOT_FOUND（401 にならない）、Set-Cookie なし（T1-1-05）', async () => {
    const a = makeApp({ db: testDb.db });
    for (const [method, path] of targets()) {
      const res = await call(a, path, { method });
      expect(res.status, `${method} ${path}`).toBe(404);
      await expectError(res, 404, 'NOT_FOUND');
      expectNoSetCookie(res);
    }
  });

  it('T1-1: A でログイン済みの Cookie を付けても404 NOT_FOUND、Set-Cookie なし（T1-1-05）', async () => {
    const a = makeApp({ db: testDb.db });
    const cookie = await login(a, g.id.A);
    for (const [method, path] of targets()) {
      const res = await call(a, path, { method, cookie });
      expect(res.status, `${method} ${path}`).toBe(404);
      await expectError(res, 404, 'NOT_FOUND');
      expectNoSetCookie(res);
    }
  });

  it('T1-1: 壊れた Cookie を付けても未対応メソッドは404で、Cookie を消す Set-Cookie も返さない（T1-1-05・ADR 0007）', async () => {
    const a = makeApp({ db: testDb.db });
    for (const [method, path] of targets()) {
      const res = await call(a, path, { method, cookie: 'scb_session=broken' });
      expect(res.status, `${method} ${path}`).toBe(404);
      expectNoSetCookie(res);
    }
  });
});
