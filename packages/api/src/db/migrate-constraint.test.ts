// マイグレーションが止まった時のログに制約名を出すことのテスト（Sprint 7 T7-9 B8。ADR 0005 の Sprint 7 追記・ADR 0006、data-model.md「止まった時の直し方」）。
// 受入条件 T7-9-06（形「…（code: 23505、制約: 名前）」・code を見つけたのと同じ例外の constraint だけ）・T7-9-07（識別子の形の時だけ。ほかのログは変わらない）・
// T7-9-08（単体の (1)〜(3) と、本物の DB（scb_test）で一意のインデックスの作成の失敗に制約名が付くこと）・T7-9-10（単体の (4)）。
// 関数の形（このテストで決めた）: log.ts に errorConstraint(err) → string | undefined を足す（errorCode と同じたどり方で code を見つけた例外の
// constraint が識別子の形なら返す）。起動を中止するログ（startMigrations）は外から見える出力で確かめる。
// db:migrate の失敗のログ（migrate-cli.ts）は、モジュールを読むと main が走る作りのため、環境・接続・適用を差し替えて読み込み、
// 標準エラーの出力で確かめる（テスト設計レビューの提案5 で足した）
import { sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as log from '../log';
import { createTestDb } from '../test/db';
import { startMigrations } from './migrate-on-startup';

type ErrorConstraint = (err: unknown) => string | undefined;

function errorConstraint(): ErrorConstraint {
  const fn = (log as unknown as { errorConstraint?: ErrorConstraint }).errorConstraint;
  if (typeof fn !== 'function') throw new Error('log.ts が errorConstraint を書き出していません（T7-9-06）');
  return fn;
}

/** pg の一意の違反と同じ形の例外（code と constraint を持つ） */
function uniqueViolation(constraint: unknown, message = 'duplicate key value violates unique constraint'): Error {
  return Object.assign(new Error(message), { code: '23505', constraint });
}

/** Drizzle が包んだ形（外側に code なし、cause に pg の例外） */
function wrapped(inner: unknown): Error {
  return new Error('Failed query: CREATE UNIQUE INDEX (テスト用)', { cause: inner });
}

describe('errorConstraint（T7-9-08・T7-9-10）', () => {
  it('T7-9: (1) cause の中の pg の例外の制約名を取り出す（Drizzle が包んだ形。errorCode と同じたどり方）（T7-9-08 (1)）', () => {
    expect(errorConstraint()(wrapped(uniqueViolation('peer_groups_name_key_uq')))).toBe('peer_groups_name_key_uq');
    expect(errorConstraint()(uniqueViolation('peer_groups_name_key_uq'))).toBe('peer_groups_name_key_uq');
    // 2段に包んでもたどる
    expect(errorConstraint()(wrapped(wrapped(uniqueViolation('t7_dup_uq'))))).toBe('t7_dup_uq');
  });

  it('T7-9: (2) 識別子の形（英数字と _、63文字以下）でない値は出さない（T7-9-07・T7-9-08 (2)）', () => {
    const fn = errorConstraint();
    expect(fn(uniqueViolation('a'.repeat(63)))).toBe('a'.repeat(63));
    for (const bad of [
      'a'.repeat(64),
      '',
      'name with space',
      'peer"groups',
      'postgres://scb@db:5432/scb',
      'x;DROP',
      '制約',
      'idx-dash',
      123,
      null,
      { name: 'x' },
    ]) {
      expect(fn(wrapped(uniqueViolation(bad))), JSON.stringify(bad)).toBeUndefined();
    }
  });

  it('T7-9: (3) 制約名が無い時（constraint の無い例外・code の無い例外・例外でない値）は undefined（T7-9-08 (3)）', () => {
    const fn = errorConstraint();
    expect(fn(Object.assign(new Error('x'), { code: '42P01' }))).toBeUndefined();
    expect(fn(new Error('x'))).toBeUndefined();
    expect(fn(undefined)).toBeUndefined();
    expect(fn('文字列')).toBeUndefined();
  });

  it('T7-9: (4) 外側の例外に constraint があり、code を持つ内側の例外に constraint が無い時は、制約名を出さない（同じ例外の constraint だけ）（T7-9-10・T7-9-06）', () => {
    const fn = errorConstraint();
    const inner = Object.assign(new Error('inner'), { code: '23505' });
    const outer = Object.assign(new Error('outer', { cause: inner }), { constraint: 'outer_only_uq' });
    expect(fn(outer)).toBeUndefined();
    // 逆に、code の無い外側の constraint と、code のある内側の constraint では、内側を出す
    const inner2 = uniqueViolation('inner_uq');
    const outer2 = Object.assign(new Error('outer', { cause: inner2 }), { constraint: 'outer_only_uq' });
    expect(fn(outer2)).toBe('inner_uq');
  });

  it('T7-9: code の形が外れている例外は code として見ないので、その例外の constraint も出さない（errorCode と同じ例外を使う）（T7-9-06）', () => {
    const fn = errorConstraint();
    const odd = Object.assign(new Error('x'), { code: 'bad code!', constraint: 'odd_uq' });
    expect(log.errorCode(odd)).toBeUndefined();
    expect(fn(odd)).toBeUndefined();
  });
});

describe('ログの形（T7-9-06・T7-9-07）', () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function output(): string {
    return errorSpy.mock.calls.map((args: unknown[]) => args.map(String).join(' ')).join('\n');
  }

  async function abortWith(err: unknown): Promise<{ exit: ReturnType<typeof vi.fn> }> {
    const exit = vi.fn();
    startMigrations({
      run: () => Promise.reject(err),
      onMigrated: vi.fn(),
      exit,
      retryMs: 50,
    });
    for (let i = 0; i < 5; i += 1) await new Promise<void>((resolve) => setImmediate(resolve));
    return { exit };
  }

  it('T7-9: 起動を中止するログは「マイグレーションに失敗したため起動を中止します（code: 23505、制約: peer_groups_name_key_uq）」の1行で、例外の文言は出さない（T7-9-06）', async () => {
    const { exit } = await abortWith(
      wrapped(uniqueViolation('peer_groups_name_key_uq', 'could not create unique index postgres://scb@db:5432/scb')),
    );
    expect(exit).toHaveBeenCalledTimes(1);
    expect(output()).toBe(
      'マイグレーションに失敗したため起動を中止します（code: 23505、制約: peer_groups_name_key_uq）',
    );
  });

  it('T7-9: 制約名が無い時・形が外れた時は、今と同じ「…（code: 23505）」（T7-9-06・T7-9-07）', async () => {
    await abortWith(wrapped(Object.assign(new Error('x'), { code: '23505' })));
    await abortWith(wrapped(uniqueViolation('bad name"; --')));
    expect(output().split('\n')).toEqual([
      'マイグレーションに失敗したため起動を中止します（code: 23505）',
      'マイグレーションに失敗したため起動を中止します（code: 23505）',
    ]);
  });

  it('T7-9: logError（業務の 500 などのほかのログ）は制約名があっても今の形「…（code: 23505）」のまま（T7-9-07）', () => {
    log.logError('予期しないエラーが発生しました', wrapped(uniqueViolation('peer_groups_name_key_uq')));
    expect(output()).toBe('予期しないエラーが発生しました（code: 23505）');
  });
});

// テスト設計レビューの提案5: db:migrate の失敗のログ（migrate-cli.ts）も、外から見える出力で確かめる。
// migrate-cli.ts は読むと main が走るので、環境・接続・適用の3つを差し替えてから読み込み、標準エラーと process.exit を見る
describe('db:migrate の失敗のログ（migrate-cli.ts。T7-9-06）', () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;
  let exitSpy: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
    exitSpy = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
  });
  afterEach(() => {
    vi.doUnmock('../env');
    vi.doUnmock('./client');
    vi.doUnmock('./migrate');
    vi.resetModules();
    vi.restoreAllMocks();
  });

  async function cliFailsWith(err: unknown): Promise<string> {
    vi.resetModules();
    vi.doMock('../env', async (importOriginal) => ({
      ...(await importOriginal<typeof import('../env')>()),
      loadEnv: () => ({ DATABASE_URL: 'postgres://db/scb' }),
    }));
    vi.doMock('./client', () => ({ createDb: () => ({ pool: { end: async () => {} } }) }));
    vi.doMock('./migrate', () => ({ runMigrations: () => Promise.reject(err) }));
    await import('./migrate-cli');
    await vi.waitFor(() => expect(exitSpy).toHaveBeenCalledWith(1));
    return errorSpy.mock.calls.map((args: unknown[]) => args.map(String).join(' ')).join('\n');
  }

  it('T7-9: db:migrate の失敗のログにも制約名を出す「マイグレーションの適用に失敗しました（code: 23505、制約: peer_groups_name_key_uq）」の1行で、例外の文言は出さない（T7-9-06）', async () => {
    const out = await cliFailsWith(
      wrapped(uniqueViolation('peer_groups_name_key_uq', 'could not create unique index postgres://scb@db:5432/scb')),
    );
    expect(out).toBe('マイグレーションの適用に失敗しました（code: 23505、制約: peer_groups_name_key_uq）');
  });

  it('T7-9: db:migrate の失敗のログは、制約名が無い時・形が外れた時は今と同じ「…（code: 23505）」（T7-9-06・T7-9-07）', async () => {
    expect(await cliFailsWith(wrapped(Object.assign(new Error('x'), { code: '23505' })))).toBe(
      'マイグレーションの適用に失敗しました（code: 23505）',
    );
    errorSpy.mockClear();
    exitSpy.mockClear();
    expect(await cliFailsWith(wrapped(uniqueViolation('bad name"; --')))).toBe(
      'マイグレーションの適用に失敗しました（code: 23505）',
    );
  });
});

describe('本物の DB（scb_test）で制約名が取れる（T7-9-08）', () => {
  let testDb: Awaited<ReturnType<typeof createTestDb>>;
  beforeAll(async () => {
    testDb = await createTestDb();
  });
  afterAll(async () => {
    await testDb?.pool.end();
  });

  // 一時の表を作り、重なりのある列に一意のインデックスを作って失敗させる。1つの文の列（暗黙のトランザクション）なので、
  // 失敗すると表も消え、接続に何も残らない
  const STATEMENTS =
    'CREATE TEMP TABLE t7_dup (x int); INSERT INTO t7_dup VALUES (1), (1); CREATE UNIQUE INDEX t7_dup_uq ON t7_dup (x)';

  it('T7-9: PostgreSQL 16 は一意のインデックスの作成の失敗（23505）に制約名（インデックス名）を付ける。pg の例外から取れる（T7-9-08）', async () => {
    const err = await testDb.pool.query(STATEMENTS).then(
      () => null,
      (e: unknown) => e,
    );
    expect(err, '一意のインデックスの作成が失敗しなかった').not.toBeNull();
    expect((err as { code?: unknown }).code).toBe('23505');
    expect((err as { constraint?: unknown }).constraint).toBe('t7_dup_uq');
    expect(errorConstraint()(err)).toBe('t7_dup_uq');
  });

  it('T7-9: Drizzle を通して失敗させても（cause に包まれても）制約名が取れる（T7-9-08・T7-9-06）', async () => {
    const err = await testDb.db.execute(sql.raw(STATEMENTS)).then(
      () => null,
      (e: unknown) => e,
    );
    expect(err).not.toBeNull();
    expect(log.errorCode(err)).toBe('23505');
    expect(errorConstraint()(err)).toBe('t7_dup_uq');
  });
});
