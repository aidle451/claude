// 同じ名前のピアグループは作れない（FB2-1）のテスト。受入条件 FB2-1-01〜FB2-1-04
// 仕様: spec/openapi.yaml 0.4.0 `POST /peer-groups`（名前の重複・比べ方）、ADR 0009「Sprint 3 設計 追記」、data-model §2.7
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDb } from '../test/db';
import { type GName, type GraphG, countRows, insertGraphG } from '../test/graph-g';
import { call, collectLogs, expectError, guardedDb, login, makeApp } from '../test/app-helpers';
import { MISSING_ID } from '../test/sprint3';

const PATH = '/api/v1/peer-groups';
const TABLES = ['peer_groups', 'peer_group_members', 'peer_group_interfaces', 'notifications'];

let testDb: Awaited<ReturnType<typeof createTestDb>>;
let g: GraphG;
let cookies: Partial<Record<GName, string>>;

beforeAll(async () => {
  testDb = await createTestDb();
});

beforeEach(async () => {
  await fresh();
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await testDb?.reset();
  await testDb?.pool.end();
});

async function fresh() {
  await testDb.reset();
  g = await insertGraphG(testDb.pool);
  cookies = {};
}

function app() {
  return makeApp({ db: testDb.db });
}

async function cookieOf(who: GName): Promise<string> {
  cookies[who] ??= await login(app(), g.id[who]);
  return cookies[who];
}

function body(name: unknown, extra: Record<string, unknown> = {}) {
  return { name, purpose: '目的です', interfaceIds: [g.iface.t1], ...extra };
}

async function create(who: GName, payload: unknown): Promise<Response> {
  return call(app(), PATH, { method: 'POST', cookie: await cookieOf(who), json: payload });
}

describe('同じ名前は 409（FB2-1-01）', () => {
  it('FB2-1: A が「新しい会」で作る（201）→ B が同じ名前 → 409 PEER_GROUP_NAME_TAKEN（本文ちょうど）。A が同じ内容で送り直す → 409。どちらも行が増えない（FB2-1-01）', async () => {
    expect((await create('A', body('新しい会'))).status).toBe(201);
    const before = await countRows(testDb.pool, TABLES);
    await expectError(await create('B', body('新しい会')), 409, 'PEER_GROUP_NAME_TAKEN');
    await expectError(await create('A', body('新しい会')), 409, 'PEER_GROUP_NAME_TAKEN');
    expect(await countRows(testDb.pool, TABLES)).toEqual(before);
  });
});

describe('名前の比べ方（FB2-1-02）', () => {
  const SAME: [string, string][] = [
    ['ＡＢＣの会', 'abcの会'],
    ['abcの会', 'ABCの会'],
    ['まち の会', 'まち　の会'],
    ['まち の会', 'まち  の会'],
    ['まち の会', ' まち の会 '],
    ['ｶｲの会', 'カイの会'],
    ['１２３の会', '123の会'],
  ];
  const DIFFERENT: [string, string][] = [
    ['まち の会', 'まちの会'],
    ['abcの会', 'abdの会'],
  ];

  it('FB2-1: 互換の正規化・大文字小文字・続いた空白・前後の空白をそろえると同じ名前 → 409 PEER_GROUP_NAME_TAKEN（FB2-1-02）', async () => {
    const failed: string[] = [];
    for (const [first, second] of SAME) {
      await fresh();
      expect((await create('A', body(first))).status, first).toBe(201);
      const res = await create('B', body(second));
      const text = await res.text();
      if (
        res.status !== 409 ||
        text !== JSON.stringify({ code: 'PEER_GROUP_NAME_TAKEN', message: '同じ名前のピアグループがあります' })
      )
        failed.push(`「${first}」→「${second}」: ${res.status} ${text}`);
    }
    expect(failed).toEqual([]);
  });

  it('FB2-1: 空白の有無・違う文字は別の名前 → 201。201 の name は送った値（前後の空白を除いたもの）のままで、そろえた形に変わらない（FB2-1-02）', async () => {
    for (const [first, second] of DIFFERENT) {
      await fresh();
      expect((await create('A', body(first))).status, first).toBe(201);
      const res = await create('B', body(second));
      expect(res.status, second).toBe(201);
      expect(((await res.json()) as { name: string }).name).toBe(second);
    }
    await fresh();
    const res = await create('A', body(' ＡＢＣ　の会 '));
    expect(res.status).toBe(201);
    expect(((await res.json()) as { name: string }).name).toBe('ＡＢＣ　の会');
  });
});

describe('確かめる順序（FB2-1-03）', () => {
  it('FB2-1: 既に「新しい会」がある時、(1) interfaceIds が空 → 400 (2) 無いインターフェース → 400 (3) 名前に改行 → 400 (4) Cookie なし → 401 (5) DB 接続エラー → 503 (6) 4097 バイト → 413（FB2-1-03）', async () => {
    expect((await create('A', body('新しい会'))).status).toBe(201);
    await expectError(await create('B', body('新しい会', { interfaceIds: [] })), 400, 'VALIDATION_ERROR');
    await expectError(await create('B', body('新しい会', { interfaceIds: [MISSING_ID] })), 400, 'VALIDATION_ERROR');
    await expectError(await create('B', body('新しい\n会')), 400, 'VALIDATION_ERROR');
    await expectError(await call(app(), PATH, { method: 'POST', json: body('新しい会') }), 401, 'UNAUTHENTICATED');
    const cookie = await cookieOf('B');
    for (const allow of [0, 1]) {
      await expectError(
        await call(makeApp({ db: guardedDb(testDb.pool, allow).db }), PATH, {
          method: 'POST',
          cookie,
          json: body('新しい会'),
        }),
        503,
        'DB_UNAVAILABLE',
      );
    }
    const json = JSON.stringify(body('新しい会'));
    const big = json + ' '.repeat(4097 - Buffer.byteLength(json, 'utf8'));
    await expectError(
      await call(app(), PATH, { method: 'POST', cookie, rawBody: big, contentType: 'application/json' }),
      413,
      'REQUEST_REJECTED',
    );
  });
});

describe('同時の作成（FB2-1-04。10回くり返す）', () => {
  it('FB2-1: A と B が同時に同じ名前で作る → 1つが 201、もう1つが 409 PEER_GROUP_NAME_TAKEN。500 が無く、その名前のグループは1つ、お知らせは1つのグループの分だけ（FB2-1-04）', async () => {
    collectLogs();
    for (let r = 0; r < 10; r += 1) {
      await cookieOf('A');
      await cookieOf('B');
      const name = `同時の会${r}`;
      const [ra, rb] = await Promise.all([create('A', body(name)), create('B', body(name))]);
      expect([ra.status, rb.status].sort(), `回 ${r}`).toEqual([201, 409]);
      await expectError(ra.status === 409 ? ra : rb, 409, 'PEER_GROUP_NAME_TAKEN');
      const grp = await testDb.pool.query<{ id: string }>('SELECT id::text AS id FROM peer_groups WHERE name = $1', [
        name,
      ]);
      expect(grp.rows, `回 ${r}`).toHaveLength(1);
      const n = await testDb.pool.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM notifications WHERE kind = 'group_created' AND group_id = $1",
        [grp.rows[0]!.id],
      );
      // G の7人のうち作った人を除く6人
      expect(n.rows[0]!.n, `回 ${r}`).toBe(6);
      const all = await testDb.pool.query<{ n: number }>(
        'SELECT count(*)::int AS n FROM notifications n JOIN peer_groups p ON p.id = n.group_id WHERE p.name = $1',
        [name],
      );
      expect(all.rows[0]!.n, `回 ${r}`).toBe(6);
    }
  });
});
