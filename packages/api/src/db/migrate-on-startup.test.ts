// 起動時のマイグレーション（startMigrations）のテスト。DB 不要
// 実行（run）・完了通知（onMigrated）・終了（exit）・再試行の間隔（retryMs）を差し込み、外から見える振る舞いだけを確かめる
// 受入条件 S0-1-17（DB より先に起動しても落ちず、復帰後に再試行で完了）・S0-1-34（認証失敗は再試行せず起動中止）の自動化（ADR 0004・0006）
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MIGRATION_RETRY_MS, startMigrations } from './migrate-on-startup';

const RETRY_MS = 50;

/** code 付きの Error を作る */
function errorWithCode(code: string, message = 'エラー'): Error {
  return Object.assign(new Error(message), { code });
}

/** 待っているマイクロタスク（run の Promise の解決・拒否）を流す。setImmediate は偽のタイマーにしていない */
async function flush(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

/** 標準エラー・標準出力に出た内容を1つの文字列にまとめる */
function output(spy: { mock: { calls: unknown[][] } }): string {
  return spy.mock.calls.map((args) => args.map(String).join(' ')).join('\n');
}

let errorSpy: ReturnType<typeof vi.spyOn>;
let logSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  // 再試行の待ち時間だけを偽のタイマーにする（setImmediate は flush で使うため本物のまま）
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** 差し込む依存を作る。run は呼ばれるたびに results の先頭から順に結果を返す（尽きたら成功） */
function makeDeps(results: unknown[]) {
  const queue = [...results];
  const run = vi.fn(async () => {
    if (queue.length > 0) {
      throw queue.shift();
    }
  });
  const onMigrated = vi.fn();
  const exit = vi.fn();
  return { run, onMigrated, exit, retryMs: RETRY_MS };
}

describe('startMigrations: 成功', () => {
  it('S0-1: 1回目で成功したら完了を通知し、終了しない', async () => {
    const deps = makeDeps([]);
    startMigrations(deps);
    await flush();
    expect(deps.run).toHaveBeenCalledTimes(1);
    expect(deps.onMigrated).toHaveBeenCalledTimes(1);
    expect(deps.exit).not.toHaveBeenCalled();
    expect(output(logSpy)).toContain('マイグレーションを適用しました');
  });

  it('S0-1: 完了の通知は run が終わってから行う（終わる前に health を 200 にしない）（S0-1-17）', async () => {
    let finish: () => void = () => {};
    const run = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const onMigrated = vi.fn();
    const exit = vi.fn();
    startMigrations({ run, onMigrated, exit, retryMs: RETRY_MS });
    await flush();
    expect(onMigrated).not.toHaveBeenCalled();
    finish();
    await flush();
    expect(onMigrated).toHaveBeenCalledTimes(1);
    expect(exit).not.toHaveBeenCalled();
  });
});

describe('startMigrations: 接続できない間は再試行する', () => {
  it('S0-1: 接続できない失敗（ECONNREFUSED）が続く間は終了せず、DB の復帰後の再試行で完了する（S0-1-17）', async () => {
    const deps = makeDeps([errorWithCode('ECONNREFUSED'), errorWithCode('ECONNREFUSED')]);
    startMigrations(deps);
    await flush();
    expect(deps.run).toHaveBeenCalledTimes(1);
    expect(deps.onMigrated).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(RETRY_MS);
    await flush();
    expect(deps.run).toHaveBeenCalledTimes(2);
    expect(deps.onMigrated).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(RETRY_MS);
    await flush();
    expect(deps.run).toHaveBeenCalledTimes(3);
    expect(deps.onMigrated).toHaveBeenCalledTimes(1);
    expect(deps.exit).not.toHaveBeenCalled();

    // 完了後はもう再試行しない
    await vi.advanceTimersByTimeAsync(RETRY_MS * 5);
    await flush();
    expect(deps.run).toHaveBeenCalledTimes(3);
  });

  it('S0-1: 再試行は指定の間隔を空けてから行う（すぐに繰り返さない）（S0-1-17）', async () => {
    const deps = makeDeps([errorWithCode('ECONNREFUSED')]);
    startMigrations(deps);
    await flush();
    await vi.advanceTimersByTimeAsync(RETRY_MS - 1);
    await flush();
    expect(deps.run).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await flush();
    expect(deps.run).toHaveBeenCalledTimes(2);
  });

  it('S0-1: 間隔を指定しなければ既定の間隔（MIGRATION_RETRY_MS）で再試行する（S0-1-17）', async () => {
    expect(MIGRATION_RETRY_MS).toBeGreaterThan(0);
    // retryMs を渡さない（既定値を使う）
    const { retryMs: _omit, ...deps } = makeDeps([errorWithCode('ECONNREFUSED')]);
    startMigrations(deps);
    await flush();
    await vi.advanceTimersByTimeAsync(MIGRATION_RETRY_MS - 1);
    await flush();
    expect(deps.run).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await flush();
    expect(deps.run).toHaveBeenCalledTimes(2);
    expect(deps.onMigrated).toHaveBeenCalledTimes(1);
  });

  it('S0-1: Drizzle が包んだ接続タイムアウト（cause に pg の文言）でも再試行する（S0-1-17）', async () => {
    // 実機の DB 停止中に届いた形: DrizzleQueryError → pg-pool の接続タイムアウト → pg の接続断（code なし）
    const inner = new Error('Connection terminated unexpectedly');
    const middle = new Error('Connection terminated due to connection timeout', { cause: inner });
    const outer = new Error('Failed query: (テスト用)', { cause: middle });
    const deps = makeDeps([outer]);
    startMigrations(deps);
    await flush();
    expect(deps.exit).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    await flush();
    expect(deps.run).toHaveBeenCalledTimes(2);
    expect(deps.onMigrated).toHaveBeenCalledTimes(1);
  });

  it('S0-1: 再試行のログは日本語で、例外の中身（接続 URL など）を出さない（S0-1-35）', async () => {
    const deps = makeDeps([errorWithCode('ECONNREFUSED', 'connect failed postgres://scb@db:5432/scb')]);
    startMigrations(deps);
    await flush();
    const err = output(errorSpy);
    expect(err).toContain('再試行');
    expect(err).toContain('ECONNREFUSED');
    expect(err).not.toContain('postgres://');
    expect(err).not.toContain('connect failed');
  });
});

describe('startMigrations: 接続できない以外の失敗は起動を中止する', () => {
  it('S0-1: 認証失敗（28P01）は再試行せず、日本語の起動中止メッセージと code を出して 0 以外で終了する（S0-1-34）', async () => {
    const deps = makeDeps([errorWithCode('28P01', 'auth failed for user scb (テスト用の文言)')]);
    startMigrations(deps);
    await flush();
    expect(deps.exit).toHaveBeenCalledTimes(1);
    expect(deps.exit.mock.calls[0]?.[0]).not.toBe(0);
    expect(deps.onMigrated).not.toHaveBeenCalled();
    const err = output(errorSpy);
    expect(err).toContain('データベースの認証に失敗したため起動を中止します');
    expect(err).toContain('28P01');
    expect(err).not.toContain('auth failed for user');

    // 時間が経っても再試行しない
    await vi.advanceTimersByTimeAsync(MIGRATION_RETRY_MS * 3);
    await flush();
    expect(deps.run).toHaveBeenCalledTimes(1);
    expect(deps.exit).toHaveBeenCalledTimes(1);
  });

  it('S0-1: Drizzle が cause に包んだ認証失敗（28P01）でも、認証失敗として起動を中止する（S0-1-34）', async () => {
    const outer = new Error('Failed query: (テスト用)', { cause: errorWithCode('28P01') });
    const deps = makeDeps([outer]);
    startMigrations(deps);
    await flush();
    expect(deps.exit).toHaveBeenCalledTimes(1);
    expect(deps.exit.mock.calls[0]?.[0]).not.toBe(0);
    const err = output(errorSpy);
    expect(err).toContain('データベースの認証に失敗したため起動を中止します');
    expect(err).toContain('28P01');
  });

  it('S0-1: SQL のエラー（42P01）は再試行せず、「マイグレーションに失敗したため起動を中止します」と code を出して 0 以外で終了する', async () => {
    const deps = makeDeps([errorWithCode('42P01', 'relation "x" does not exist postgres://scb@db:5432/scb')]);
    startMigrations(deps);
    await flush();
    expect(deps.exit).toHaveBeenCalledTimes(1);
    expect(deps.exit.mock.calls[0]?.[0]).not.toBe(0);
    expect(deps.onMigrated).not.toHaveBeenCalled();
    const err = output(errorSpy);
    expect(err).toContain('マイグレーションに失敗したため起動を中止します');
    expect(err).toContain('42P01');
    expect(err).not.toContain('postgres://');
    expect(err).not.toContain('does not exist');
    await vi.advanceTimersByTimeAsync(MIGRATION_RETRY_MS * 3);
    await flush();
    expect(deps.run).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['code の無い Error', new Error('何かの失敗')],
    ['文字列', 'x'],
    ['undefined', undefined],
    ['null', null],
  ])('S0-1: %s が投げられたら再試行せず 0 以外で終了する（例外を外に出さない）', async (_label, thrown) => {
    const deps = makeDeps([thrown]);
    startMigrations(deps);
    await flush();
    expect(deps.exit).toHaveBeenCalledTimes(1);
    expect(deps.exit.mock.calls[0]?.[0]).not.toBe(0);
    expect(deps.onMigrated).not.toHaveBeenCalled();
    expect(output(errorSpy)).toContain('起動を中止します');
    await vi.advanceTimersByTimeAsync(MIGRATION_RETRY_MS * 3);
    await flush();
    expect(deps.run).toHaveBeenCalledTimes(1);
  });

  it('S0-1: 接続できない失敗で再試行した後に認証失敗になったら、そこで起動を中止する（S0-1-17・S0-1-34）', async () => {
    const deps = makeDeps([errorWithCode('ECONNREFUSED'), errorWithCode('28P01')]);
    startMigrations(deps);
    await flush();
    expect(deps.exit).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    await flush();
    expect(deps.run).toHaveBeenCalledTimes(2);
    expect(deps.exit).toHaveBeenCalledTimes(1);
    expect(deps.exit.mock.calls[0]?.[0]).not.toBe(0);
    expect(deps.onMigrated).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(RETRY_MS * 5);
    await flush();
    expect(deps.run).toHaveBeenCalledTimes(2);
  });
});
