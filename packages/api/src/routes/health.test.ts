// ヘルスチェックのテスト。受入条件 S0-1-09〜11, 44（ADR 0005）
// DB は使わない（checkDb を注入する）
import { inspect } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import { makeCheckDb } from './health';

const HEALTH_PATH = '/api/v1/health';
const DB_UNAVAILABLE_BODY = '{"code":"DB_UNAVAILABLE","message":"データベースに接続できません"}';

describe('GET /api/v1/health', () => {
  it('S0-1: DBに接続できればhealthは200で、JSONの本文がちょうど {"status":"ok","db":"ok"}（S0-1-09）', async () => {
    const res = await createApp({ checkDb: async () => true }).request(HEALTH_PATH);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type') ?? '').toMatch(/^application\/json/);
    expect(await res.text()).toBe('{"status":"ok","db":"ok"}');
  });

  it('S0-1: DBに接続できなければ503で、本文がちょうど DB_UNAVAILABLE の Error 形式（S0-1-10）', async () => {
    const res = await createApp({ checkDb: async () => false }).request(HEALTH_PATH);
    expect(res.status).toBe(503);
    expect(res.headers.get('content-type') ?? '').toMatch(/^application\/json/);
    expect(await res.text()).toBe(DB_UNAVAILABLE_BODY);
  });

  it('S0-1: checkDbが例外を投げても500にならず、S0-1-10 と同じ503を返す（S0-1-11）', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const res = await createApp({
        checkDb: async () => {
          throw new Error('接続に失敗');
        },
      }).request(HEALTH_PATH);
      expect(res.status).toBe(503);
      expect(res.headers.get('content-type') ?? '').toMatch(/^application\/json/);
      expect(await res.text()).toBe(DB_UNAVAILABLE_BODY);
    } finally {
      consoleSpy.mockRestore();
    }
  });

  it('S0-1: checkDbが接続 URL を含む例外を投げても、応答の本文とログに接続 URL を出さない（ADR 0005・0006。手動の S0-1-35 の補助）（S0-1-11）', async () => {
    // 集め方は app.test.ts の S0-1-43 と同じ（util.inspect で中身まで文字列にし、console.debug と標準エラーも見る）。
    // health の例外をログに出すかどうかは ADR で決めていないため、ここでは「出すなら接続 URL を含めない」だけを確かめる
    const logged: string[] = [];
    const collect = (...args: unknown[]) => {
      logged.push(args.map((a) => (typeof a === 'string' ? a : inspect(a, { depth: 5 }))).join(' '));
    };
    for (const method of ['error', 'warn', 'log', 'info', 'debug'] as const) {
      vi.spyOn(console, method).mockImplementation(collect);
    }
    vi.spyOn(process.stderr, 'write').mockImplementation(((chunk: unknown) => {
      logged.push(typeof chunk === 'string' ? chunk : Buffer.from(chunk as Uint8Array).toString('utf8'));
      return true;
    }) as typeof process.stderr.write);
    try {
      const res = await createApp({
        checkDb: async () => {
          throw new Error('接続に失敗 postgres://scb@db:5432/scb', {
            cause: Object.assign(new Error('connect ECONNREFUSED postgres://scb@db:5432/scb'), {
              code: 'ECONNREFUSED',
            }),
          });
        },
      }).request(HEALTH_PATH);
      expect(res.status).toBe(503);
      const body = await res.text();
      expect(body).toBe(DB_UNAVAILABLE_BODY);
      expect(body).not.toContain('postgres://');
      expect(logged.join('\n')).not.toContain('postgres://');
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('S0-1: checkDbは要求のたびに呼ばれる（結果をキャッシュしない。DB 復帰後に200へ戻る）（S0-1-11）', async () => {
    let up = false;
    const checkDb = vi.fn(async () => up);
    const app = createApp({ checkDb });
    expect((await app.request(HEALTH_PATH)).status).toBe(503);
    up = true;
    expect((await app.request(HEALTH_PATH)).status).toBe(200);
    expect(checkDb).toHaveBeenCalledTimes(2);
  });
});

describe('makeCheckDb', () => {
  it('S0-1: マイグレーション未完了（isMigrated が false）なら false で、ping は呼ばない（S0-1-44）', async () => {
    const ping = vi.fn(async () => {});
    const checkDb = makeCheckDb({ isMigrated: () => false, ping });
    await expect(checkDb()).resolves.toBe(false);
    expect(ping).not.toHaveBeenCalled();
  });

  it('S0-1: マイグレーション済みでも ping が例外を投げたら false（例外を外に出さない）（S0-1-44）', async () => {
    const ping = vi.fn(async () => {
      throw new Error('接続できません');
    });
    const checkDb = makeCheckDb({ isMigrated: () => true, ping });
    await expect(checkDb()).resolves.toBe(false);
    expect(ping).toHaveBeenCalledTimes(1);
  });

  it('S0-1: マイグレーション済みで ping が成功したら true（S0-1-44）', async () => {
    const ping = vi.fn(async () => {});
    const checkDb = makeCheckDb({ isMigrated: () => true, ping });
    await expect(checkDb()).resolves.toBe(true);
    expect(ping).toHaveBeenCalledTimes(1);
  });

  it('S0-1: 呼ぶたびに isMigrated と ping を評価し直す（未完了から完了に変わると true になる）（S0-1-44）', async () => {
    let migrated = false;
    const ping = vi.fn(async () => {});
    const checkDb = makeCheckDb({ isMigrated: () => migrated, ping });
    await expect(checkDb()).resolves.toBe(false);
    migrated = true;
    await expect(checkDb()).resolves.toBe(true);
    await expect(checkDb()).resolves.toBe(true);
    expect(ping).toHaveBeenCalledTimes(2);
  });
});

// DB が無応答（停止ではなく応答しない）でも health を返すため、ping に上限（既定 2000ms）を付ける（R2レビュー提案1・ADR 0005）
// 実時間を待たないよう偽の時計を使う。上限の作り方（setTimeout と Promise.race など）は実装に任せ、公開された makeCheckDb で確かめる
describe('makeCheckDb の ping の上限（DB 無応答）', () => {
  const PING_TIMEOUT_MS = 2000;

  /** いつまでも解決しない ping（プールに残った接続で問い合わせが返らない状態を模す） */
  const hangingPing = () => new Promise<void>(() => {});

  /** Promise が決着したかを、偽の時計を進めずに調べられるようにする */
  function track<T>(promise: Promise<T>) {
    const state: { settled: boolean; value?: T; error?: unknown } = { settled: false };
    promise.then(
      (value) => {
        state.settled = true;
        state.value = value;
      },
      (error: unknown) => {
        state.settled = true;
        state.error = error;
      },
    );
    return state;
  }

  afterEach(() => {
    vi.useRealTimers();
  });

  it('S0-1: ping が解決しないままなら、上限の 2000ms の後に checkDb は false になる（例外にしない）（R2レビュー提案1）（S0-1-45）', async () => {
    vi.useFakeTimers();
    const ping = vi.fn(hangingPing);
    const checkDb = makeCheckDb({ isMigrated: () => true, ping });
    const result = track(checkDb());

    // 上限の手前ではまだ待っている（すぐに false にして正常な DB まで 503 にしない）
    await vi.advanceTimersByTimeAsync(PING_TIMEOUT_MS - 1);
    expect(result.settled).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect(result.settled).toBe(true);
    expect(result.error).toBeUndefined();
    expect(result.value).toBe(false);
    expect(ping).toHaveBeenCalledTimes(1);
  });

  it('S0-1: ping が解決しないままなら、health は上限の 2000ms の後に 503 DB_UNAVAILABLE を返す（R2レビュー提案1）（S0-1-45）', async () => {
    vi.useFakeTimers();
    const app = createApp({ checkDb: makeCheckDb({ isMigrated: () => true, ping: hangingPing }) });
    const res = track(Promise.resolve(app.request(HEALTH_PATH)));

    await vi.advanceTimersByTimeAsync(PING_TIMEOUT_MS);
    expect(res.settled).toBe(true);
    expect(res.error).toBeUndefined();
    const response = res.value as Response;
    expect(response.status).toBe(503);
    expect(response.headers.get('content-type') ?? '').toMatch(/^application\/json/);
    expect(await response.text()).toBe(DB_UNAVAILABLE_BODY);
  });

  it('S0-1: 上限で打ち切った後も、次の要求では ping を呼び直し、応答すれば true に戻る（DB 復帰後に再起動なしで 200）（R2レビュー提案1）（S0-1-45）', async () => {
    vi.useFakeTimers();
    let hanging = true;
    const ping = vi.fn(() => (hanging ? hangingPing() : Promise.resolve()));
    const checkDb = makeCheckDb({ isMigrated: () => true, ping });

    const first = track(checkDb());
    await vi.advanceTimersByTimeAsync(PING_TIMEOUT_MS);
    expect(first.value).toBe(false);

    hanging = false;
    const second = track(checkDb());
    await vi.advanceTimersByTimeAsync(0);
    expect(second.settled).toBe(true);
    expect(second.value).toBe(true);
    expect(ping).toHaveBeenCalledTimes(2);
  });

  it('S0-1: 上限の手前で ping が成功したら true（上限は応答の遅い DB を早く切らない）（R2レビュー提案1）（S0-1-45）', async () => {
    vi.useFakeTimers();
    const ping = vi.fn(
      () => new Promise<void>((resolve) => setTimeout(resolve, PING_TIMEOUT_MS - 100)),
    );
    const checkDb = makeCheckDb({ isMigrated: () => true, ping });
    const result = track(checkDb());

    await vi.advanceTimersByTimeAsync(PING_TIMEOUT_MS - 100);
    expect(result.settled).toBe(true);
    expect(result.value).toBe(true);
  });

  it('S0-1: ping が上限の前に成功したら、上限のための待ちを残さない（要求ごとにタイマーがたまらない）（R2レビュー提案1）（S0-1-45）', async () => {
    vi.useFakeTimers();
    const checkDb = makeCheckDb({ isMigrated: () => true, ping: async () => {} });
    await expect(checkDb()).resolves.toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});
