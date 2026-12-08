// 相手を探す（GET /search）の問い合わせの出し方のテスト（Sprint 7 T7-8。network.md §12.5 の「出し方（Sprint 7）」）。
// 受入条件 T7-8-04（存在の確かめの後の読み出しを互いの終わりを待たずに出す）・T7-8-05（回数）・T7-8-06（どの回の失敗も 503 か 500、
// 扱われない Promise の失敗が無い）・T7-8-07（応答の前に、出した問い合わせがすべて終わっている。失敗が複数なら出した順で最初のもの）
// 応答の本文の中身は routes/search.test.ts（T7-8-01）で確かめる。ここでは DB の手前に置いた数える道具（下の scriptedDb）で、
// 問い合わせの数・同時に走っている数・失敗のさせ方を決める（数え方は tester が決める。T7-8-04）
import { drizzle } from 'drizzle-orm/node-postgres';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as schema from '../db/schema';
import { PARALLEL_QUERY_LIMIT } from '../settle-in-order';
import { createTestDb } from '../test/db';
import { type GraphG4, insertGraphG4, insertGraphG4g } from '../test/graph-g4';
import { call, expectError, login, makeApp } from '../test/app-helpers';

let testDb: Awaited<ReturnType<typeof createTestDb>>;
let g: GraphG4;

beforeAll(async () => {
  testDb = await createTestDb();
});

beforeEach(async () => {
  await testDb.reset();
  g = await insertGraphG4(testDb.pool);
  await insertGraphG4g(testDb.pool, g);
});

afterAll(async () => {
  await testDb?.reset();
  await testDb?.pool.end();
});

/** 1回の問い合わせの扱い: 通す・接続の失敗（ECONNREFUSED）・SQL の失敗（42P01） */
type Step = 'ok' | 'conn' | 'sql';

type Plan = {
  /** n 回目（1 から）の問い合わせの扱い */
  step: (n: number) => Step;
  /** 失敗を返すまでの待ち（ms）。出した順と終わる順を入れ替えるため（T7-8-07） */
  failDelay?: (n: number) => number;
  /** 成功した問い合わせの結果を返すまでの待ち（ms）。失敗の時に、ほかの問い合わせがまだ走っている形を作るため */
  okDelay?: number;
};

type Scripted = {
  db: ReturnType<typeof drizzle<typeof schema>>;
  /** これまでに出した問い合わせの数（トランザクションの制御文は数えない） */
  calls: () => number;
  /** 同時に走っていた問い合わせの数の最大 */
  maxInFlight: () => number;
  /** 今走っている問い合わせの数 */
  inFlight: () => number;
};

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function failure(kind: 'conn' | 'sql'): Error {
  return kind === 'conn'
    ? Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' })
    : Object.assign(new Error('relation does not exist'), { code: '42P01' });
}

/** トランザクションの制御文か（guardedDb と同じ見分け方） */
function isTxControl(args: unknown[]): boolean {
  const first = args[0];
  const text = typeof first === 'string' ? first : (first as { text?: unknown } | null)?.text;
  return (
    typeof text === 'string' && /^\s*(begin|start\s+transaction|commit|end|rollback|savepoint|release)\b/i.test(text)
  );
}

/**
 * pool.query（と借りた接続の query）を包み、問い合わせの数と同時に走っている数を数え、plan のとおりに通すか失敗させる。
 * 走っている数は、出した時に1つ増やし、結果（成功・失敗）を返した時に1つ減らす
 */
function scriptedDb(pool: pg.Pool, plan: Plan): Scripted {
  let calls = 0;
  let inFlight = 0;
  let maxInFlight = 0;

  async function counted(run: () => Promise<unknown>): Promise<unknown> {
    calls += 1;
    const n = calls;
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    try {
      const step = plan.step(n);
      if (step !== 'ok') {
        await sleep(plan.failDelay?.(n) ?? 0);
        throw failure(step);
      }
      const result = await run();
      if (plan.okDelay) await sleep(plan.okDelay);
      return result;
    } finally {
      inFlight -= 1;
    }
  }

  const wrapClient = (client: pg.PoolClient): pg.PoolClient =>
    new Proxy(client, {
      get(target, prop) {
        if (prop === 'query') {
          return (...args: unknown[]) => {
            const run = () => (target.query as (...a: unknown[]) => Promise<unknown>).apply(target, args);
            return isTxControl(args) ? run() : counted(run);
          };
        }
        const v: unknown = Reflect.get(target, prop, target);
        return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v;
      },
    });

  const proxy = new Proxy(pool, {
    get(target, prop) {
      if (prop === 'query') {
        return (...args: unknown[]) =>
          counted(() => (target.query as (...a: unknown[]) => Promise<unknown>).apply(target, args));
      }
      if (prop === 'connect') return async () => wrapClient(await target.connect());
      const v: unknown = Reflect.get(target, prop, target);
      return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v;
    },
  });
  return {
    db: drizzle(proxy, { schema }),
    calls: () => calls,
    maxInFlight: () => maxInFlight,
    inFlight: () => inFlight,
  };
}

/** 扱われない Promise の失敗を集める（テストの間だけ） */
const unhandled: unknown[] = [];
const onUnhandled = (reason: unknown) => unhandled.push(reason);
beforeEach(() => {
  unhandled.length = 0;
  process.on('unhandledRejection', onUnhandled);
});
afterEach(() => {
  process.off('unhandledRejection', onUnhandled);
});

/** 失敗した問い合わせのほかが終わるのを待ってから、扱われない失敗が無いことを確かめる */
async function expectNoUnhandled() {
  await sleep(60);
  await new Promise<void>((resolve) => setImmediate(resolve));
  expect(unhandled, '扱われない Promise の失敗（unhandledRejection）').toEqual([]);
}

/** ログインの確認（Cookie のピアの存在確認）は1回の問い合わせ（guardedDb の allow = 1 と同じ前提） */
const LOGIN_CHECK = 1;

/** 探すの問い合わせの回数（ログインの確認を除く。T7-8-05。network.md §12.5） */
const SEARCH_QUERIES = { plain: 10, withInterface: 11 } as const;

async function cookieOfA(): Promise<string> {
  return login(makeApp({ db: testDb.db }), g.id.A);
}

function searchPath(withInterface: boolean): string {
  return withInterface ? `/api/v1/search?interfaceId=${g.iface.t1}` : '/api/v1/search';
}

describe('問い合わせの回数（T7-8-05。今と同じ定数回）', () => {
  it('T7-8: インターフェースの指定なしで 10回、指定ありで 11回（ログインの確認を除く）。どちらも 200（T7-8-05）', async () => {
    const cookie = await cookieOfA();
    for (const withInterface of [false, true]) {
      const s = scriptedDb(testDb.pool, { step: () => 'ok' });
      const res = await call(makeApp({ db: s.db }), searchPath(withInterface), { cookie });
      expect(res.status).toBe(200);
      const want = withInterface ? SEARCH_QUERIES.withInterface : SEARCH_QUERIES.plain;
      expect(s.calls() - LOGIN_CHECK, `指定${withInterface ? 'あり' : 'なし'}の回数`).toBe(want);
    }
  });

  it('T7-8: 存在しないインターフェースの指定は 400 で、問い合わせは存在の確かめの1回だけ（ほかの読み出しを出さない）（T7-8-05・T7-8-04）', async () => {
    const cookie = await cookieOfA();
    const s = scriptedDb(testDb.pool, { step: () => 'ok' });
    const missing = '00000000-0000-4000-8000-0000000000ff';
    await expectError(
      await call(makeApp({ db: s.db }), `/api/v1/search?interfaceId=${missing}`, { cookie }),
      400,
      'VALIDATION_ERROR',
    );
    expect(s.calls() - LOGIN_CHECK).toBe(1);
  });
});

describe('同時に出す（T7-8-04）', () => {
  it('T7-8: 存在の確かめの後の読み出しは互いの終わりを待たずに出す — 同時に走っている問い合わせの数の最大が 2 以上（指定なし・指定ありの両方）（T7-8-04）', async () => {
    const cookie = await cookieOfA();
    for (const withInterface of [false, true]) {
      // 成功の結果を少し遅らせ、順に待つ作り（1つ終わってから次を出す）なら最大が 1 のままになる形にする
      const s = scriptedDb(testDb.pool, { step: () => 'ok', okDelay: 5 });
      const res = await call(makeApp({ db: s.db }), searchPath(withInterface), { cookie });
      expect(res.status).toBe(200);
      expect(s.maxInFlight(), `指定${withInterface ? 'あり' : 'なし'}の同時に走った数の最大`).toBeGreaterThanOrEqual(2);
    }
  });

  it('S7-C2: 1回の探すが同時に使う問い合わせは上限の 4 まで — 同時に走っている数の最大がちょうど 4（指定なし・指定ありの両方）（T7-8-08。network.md §12.5）', async () => {
    // 上限を外す（Infinity を渡す・既定値を消す）と 10 本を同時に使い、ほかの要求が接続の空きを待って 503 になりやすくなる
    // 定数を取り込むのは、値が 4 であることを照らすためだけ。下の maxInFlight は定数でなく数字 4 で比べ、
    // 上限の値を変えた時に、network.md §12.5 の数とこのテストを合わせて直すことに気づけるようにしている
    expect(PARALLEL_QUERY_LIMIT).toBe(4);
    const cookie = await cookieOfA();
    for (const withInterface of [false, true]) {
      // 成功の結果を遅らせ、上限が無ければ 10 本が同時に走る形にする
      const s = scriptedDb(testDb.pool, { step: () => 'ok', okDelay: 10 });
      const res = await call(makeApp({ db: s.db }), searchPath(withInterface), { cookie });
      expect(res.status).toBe(200);
      expect(s.maxInFlight(), `指定${withInterface ? 'あり' : 'なし'}の同時に走った数の最大`).toBe(4);
    }
  });

  it('T7-8: インターフェースの存在の確かめ（(1)）は先に1回だけ行い、その間はほかの読み出しを出さない（T7-8-04）', async () => {
    const cookie = await cookieOfA();
    let issuedWhileChecking = -1;
    let s: Scripted | null = null;
    s = scriptedDb(testDb.pool, {
      step: (n) => {
        // ログインの確認の次（2回目）が存在の確かめ。その結果が返るまでに出た問い合わせの数を、3回目を出す時に控える
        if (n === LOGIN_CHECK + 2) issuedWhileChecking = s!.inFlight() - 1;
        return 'ok';
      },
      okDelay: 5,
    });
    const res = await call(makeApp({ db: s.db }), searchPath(true), { cookie });
    expect(res.status).toBe(200);
    // 3回目を出した時に、ほかに走っている問い合わせ（存在の確かめ）が無い
    expect(issuedWhileChecking, '存在の確かめの結果を待たずに次を出した').toBe(0);
  });
});

describe('途中の失敗（T7-8-06・T7-8-07）', () => {
  for (const withInterface of [false, true]) {
    const total = withInterface ? SEARCH_QUERIES.withInterface : SEARCH_QUERIES.plain;
    const label = withInterface ? '指定あり' : '指定なし';

    it(`T7-8: (1) ${label}で、先頭から n 回は成功しその後はすべて接続の失敗 → n を 0 から最後まで、どれも 503 DB_UNAVAILABLE、扱われない失敗なし（T7-8-06）`, async () => {
      const cookie = await cookieOfA();
      for (let n = 0; n < total; n += 1) {
        const s = scriptedDb(testDb.pool, { step: (k) => (k <= LOGIN_CHECK + n ? 'ok' : 'conn'), okDelay: 2 });
        const res = await call(makeApp({ db: s.db }), searchPath(withInterface), { cookie });
        await expectError(res, 503, 'DB_UNAVAILABLE');
        expect(s.inFlight(), `n=${n}: 応答の時に走っている問い合わせ（T7-8-07）`).toBe(0);
      }
      await expectNoUnhandled();
    });

    it(`T7-8: (2) ${label}で、k 回目の1つだけが接続の失敗 → k を 1 から最後まで、どれも 503 DB_UNAVAILABLE、扱われない失敗なし、応答の時に走っている問い合わせ 0（T7-8-06・T7-8-07）`, async () => {
      const cookie = await cookieOfA();
      for (let k = 1; k <= total; k += 1) {
        // ほかの問い合わせの成功を遅らせ、失敗を返した時にほかがまだ走っている形にする（同時に出すと起きやすい形）
        const s = scriptedDb(testDb.pool, { step: (n) => (n === LOGIN_CHECK + k ? 'conn' : 'ok'), okDelay: 10 });
        const res = await call(makeApp({ db: s.db }), searchPath(withInterface), { cookie });
        await expectError(res, 503, 'DB_UNAVAILABLE');
        expect(s.inFlight(), `k=${k}: 応答の時に走っている問い合わせ（T7-8-07）`).toBe(0);
      }
      await expectNoUnhandled();
    });

    it(`T7-8: ${label}で、k 回目の1つだけが接続の失敗でない失敗（SQL の誤り）→ 今までどおり 500 INTERNAL_ERROR、応答の時に走っている問い合わせ 0（T7-8-06・T7-8-07）`, async () => {
      const cookie = await cookieOfA();
      for (let k = 1; k <= total; k += 1) {
        const s = scriptedDb(testDb.pool, { step: (n) => (n === LOGIN_CHECK + k ? 'sql' : 'ok'), okDelay: 10 });
        const res = await call(makeApp({ db: s.db }), searchPath(withInterface), { cookie });
        await expectError(res, 500, 'INTERNAL_ERROR');
        expect(s.inFlight(), `k=${k}: 応答の時に走っている問い合わせ（T7-8-07）`).toBe(0);
      }
      await expectNoUnhandled();
    });
  }

  it('T7-8: 失敗が2つある時は、終わる順によらず出した順で最初の失敗を投げる — 先に出した SQL の失敗が後から終わっても 500、先に出した接続の失敗が後から終わっても 503（T7-8-07）', async () => {
    const cookie = await cookieOfA();
    // 存在の確かめの後の読み出しの2つ目と3つ目（指定なしなので、ログインの確認の後の 2回目・3回目）
    const first = LOGIN_CHECK + 2;
    const second = LOGIN_CHECK + 3;
    for (const [early, late, status, code] of [
      ['sql', 'conn', 500, 'INTERNAL_ERROR'],
      ['conn', 'sql', 503, 'DB_UNAVAILABLE'],
    ] as const) {
      const s = scriptedDb(testDb.pool, {
        step: (n) => (n === first ? early : n === second ? late : 'ok'),
        // 先に出した方の失敗を後から返す（終わる順を出した順と逆にする）
        failDelay: (n) => (n === first ? 40 : 0),
        okDelay: 5,
      });
      const res = await call(makeApp({ db: s.db }), searchPath(false), { cookie });
      await expectError(res, status, code);
      expect(s.inFlight()).toBe(0);
    }
    await expectNoUnhandled();
  });
});
