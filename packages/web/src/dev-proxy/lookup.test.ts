// @vitest-environment node
// 開発の画面の中継（vite の /api の中継）の名前解決の関数のテスト。受入条件 T3-3-01
// Sprint 2 で vite.config.ts の中に置いた lookupWithoutThreadPool を、src の下（このテストで仮に決めた置き場所:
// packages/web/src/dev-proxy/lookup.ts、名前はそのまま lookupWithoutThreadPool）に出し、vite.config.ts から読む（T3-3）。
// 名前解決（node:dns の resolve4 と lookup）を差し替えて確かめる。引数と callback の形は Node の lookup と同じ:
//   lookupWithoutThreadPool(hostname, options, callback(err, address, family))
// 一時的な失敗の扱いは、開発の報告（sprint-3-C1-dev-web.md §4 の1）の決めごと4つを、このファイルの後半で確かめる
// （500ms で打ち切って ETIMEOUT・ENODATA はすぐ失敗・ESERVFAIL などと住所0件は従来の名前解決へ・打ち切りの後の答えで2回呼ばない）
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const dns = vi.hoisted(() => ({
  resolve4: vi.fn(),
  lookup: vi.fn(),
}));

vi.mock('node:dns', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:dns')>();
  const mocked = { ...real, resolve4: dns.resolve4, lookup: dns.lookup };
  return { ...mocked, default: mocked };
});

import { NAME_TIMEOUT_MS, lookupWithoutThreadPool } from './lookup';

type Result = { err: NodeJS.ErrnoException | null; address: unknown; family?: number };

/** callback が呼ばれるまで待つ（呼ばれないまま 200ms たったら失敗にする） */
function run(hostname: string, options: Record<string, unknown>): Promise<Result> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('callback が 200ms 以内に呼ばれない')), 200);
    (lookupWithoutThreadPool as unknown as (h: string, o: unknown, cb: (...a: unknown[]) => void) => void)(
      hostname,
      options,
      (err, address, family) => {
        clearTimeout(timer);
        resolve({ err: err as NodeJS.ErrnoException | null, address, family: family as number | undefined });
      },
    );
  });
}

function dnsError(code: string): NodeJS.ErrnoException {
  const e = new Error(`queryA ${code} api`) as NodeJS.ErrnoException;
  e.code = code;
  return e;
}

beforeEach(() => {
  dns.resolve4.mockReset();
  dns.lookup.mockReset();
  // 従来の名前解決は、呼ばれたら（Sprint 2 では約8秒かかった所）すぐ別の答えを返す見張り
  dns.lookup.mockImplementation((_h: string, _o: unknown, cb: (e: null, a: string, f: number) => void) =>
    cb(null, '10.9.9.9', 4),
  );
});

describe('lookupWithoutThreadPool（T3-3-01）', () => {
  it('T3-3: 名前が見つからない（resolve4 が ENOTFOUND）→ 従来の名前解決（dns.lookup）に回さず、すぐ ENOTFOUND の失敗を返す（T3-3-01）', async () => {
    dns.resolve4.mockImplementation((_h: string, cb: (e: NodeJS.ErrnoException) => void) => cb(dnsError('ENOTFOUND')));
    const r = await run('api', {});
    expect(r.err).not.toBeNull();
    expect(r.err?.code).toBe('ENOTFOUND');
    expect(dns.lookup).not.toHaveBeenCalled();
  });

  it('T3-3: 見つかる（resolve4 が 172.18.0.3）→ その結果を返す（options.all が無い時は1つの住所と family 4）（T3-3-01）', async () => {
    dns.resolve4.mockImplementation((_h: string, cb: (e: null, a: string[]) => void) => cb(null, ['172.18.0.3']));
    const r = await run('api', {});
    expect(r.err).toBeNull();
    expect(r.address).toBe('172.18.0.3');
    expect(r.family).toBe(4);
    expect(dns.lookup).not.toHaveBeenCalled();
  });

  it('T3-3: 見つかる・options.all が true → [{ address, family: 4 }] の配列で返す（T3-3-01）', async () => {
    dns.resolve4.mockImplementation((_h: string, cb: (e: null, a: string[]) => void) =>
      cb(null, ['172.18.0.3', '172.18.0.4']),
    );
    const r = await run('api', { all: true });
    expect(r.err).toBeNull();
    expect(r.address).toEqual([
      { address: '172.18.0.3', family: 4 },
      { address: '172.18.0.4', family: 4 },
    ]);
  });

  it('T3-3: resolve4 に渡す名前は呼ばれた名前のまま（T3-3-01）', async () => {
    dns.resolve4.mockImplementation((_h: string, cb: (e: null, a: string[]) => void) => cb(null, ['172.18.0.3']));
    await run('api', {});
    expect(dns.resolve4.mock.calls[0]?.[0]).toBe('api');
  });
});

type Answer = (err: NodeJS.ErrnoException | null, addresses: string[]) => void;

/** 偽の時計の中で呼ぶ。callback の呼ばれ方をすべて控える（何回呼ばれたかを数えるため、1回目で終わりにしない） */
function start(hostname: string, options: Record<string, unknown>) {
  const calls: Result[] = [];
  (lookupWithoutThreadPool as unknown as (h: string, o: unknown, cb: (...a: unknown[]) => void) => void)(
    hostname,
    options,
    (err, address, family) => {
      calls.push({ err: err as NodeJS.ErrnoException | null, address, family: family as number | undefined });
    },
  );
  return calls;
}

/** resolve4 が答えずに止まる（答えを後から返せるよう、渡された callback を控える） */
function hangResolve4(): { answer: Answer } {
  const held: { cb: Answer | null } = { cb: null };
  dns.resolve4.mockImplementation((_h: string, cb: Answer) => {
    held.cb = cb;
  });
  return {
    answer: (err, addresses) => {
      if (!held.cb) throw new Error('resolve4 が呼ばれていない');
      held.cb(err, addresses);
    },
  };
}

describe('lookupWithoutThreadPool の一時的な失敗の扱い（開発の報告の決めごと。T3-3-01）', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('T3-3: 打ち切りまでの時間は 500ms（T3-3-01）', () => {
    expect(NAME_TIMEOUT_MS).toBe(500);
  });

  it('T3-3: resolve4 が答えない → 500ms 経つまでは callback を呼ばず、経ったら ETIMEOUT の失敗で1回だけ呼ぶ。従来の名前解決には回さない（T3-3-01）', () => {
    hangResolve4();
    const calls = start('api', {});
    vi.advanceTimersByTime(499);
    expect(calls).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.err?.code).toBe('ETIMEOUT');
    // その後どれだけ進めても2回目は無い
    vi.advanceTimersByTime(10_000);
    expect(calls).toHaveLength(1);
    expect(dns.lookup).not.toHaveBeenCalled();
  });

  it('T3-3: 打ち切った後に resolve4 の答え（住所）が届いても、callback は1回だけ（ETIMEOUT のまま）（T3-3-01）', () => {
    const r = hangResolve4();
    const calls = start('api', {});
    vi.advanceTimersByTime(NAME_TIMEOUT_MS);
    r.answer(null, ['172.18.0.3']);
    vi.advanceTimersByTime(1_000);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.err?.code).toBe('ETIMEOUT');
    expect(dns.lookup).not.toHaveBeenCalled();
  });

  it('T3-3: 打ち切った後に resolve4 の失敗（ESERVFAIL）が届いても、callback は1回だけで、従来の名前解決にも回さない（T3-3-01）', () => {
    const r = hangResolve4();
    const calls = start('api', {});
    vi.advanceTimersByTime(NAME_TIMEOUT_MS);
    r.answer(dnsError('ESERVFAIL'), []);
    vi.advanceTimersByTime(1_000);
    expect(calls).toHaveLength(1);
    expect(dns.lookup).not.toHaveBeenCalled();
  });

  it('T3-3: 打ち切る前に答えが届いた時は、500ms を過ぎても2回目を呼ばない（打ち切りの時計を止める）（T3-3-01）', () => {
    const r = hangResolve4();
    const calls = start('api', {});
    vi.advanceTimersByTime(100);
    r.answer(null, ['172.18.0.3']);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.err).toBeNull();
    expect(calls[0]!.address).toBe('172.18.0.3');
    vi.advanceTimersByTime(1_000);
    expect(calls).toHaveLength(1);
  });

  for (const code of ['ENODATA', 'ETIMEOUT']) {
    it(`T3-3: resolve4 が ${code} → 従来の名前解決（dns.lookup）に回さず、すぐ ${code} の失敗を返す（時計を進めなくても呼ばれる）（T3-3-01）`, () => {
      dns.resolve4.mockImplementation((_h: string, cb: Answer) => cb(dnsError(code), []));
      const calls = start('api', {});
      expect(calls).toHaveLength(1);
      expect(calls[0]!.err?.code).toBe(code);
      expect(dns.lookup).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1_000);
      expect(calls).toHaveLength(1);
    });
  }

  for (const code of ['ESERVFAIL', 'ECONNREFUSED', 'EREFUSED']) {
    it(`T3-3: resolve4 が ${code}（たまたま答えられなかった）→ 従来の名前解決に同じ名前と options で回し、その答えを1回だけ返す（T3-3-01）`, () => {
      dns.resolve4.mockImplementation((_h: string, cb: Answer) => cb(dnsError(code), []));
      const options = { all: false };
      const calls = start('api', options);
      expect(dns.lookup).toHaveBeenCalledTimes(1);
      expect(dns.lookup.mock.calls[0]?.[0]).toBe('api');
      expect(dns.lookup.mock.calls[0]?.[1]).toBe(options);
      expect(calls).toEqual([{ err: null, address: '10.9.9.9', family: 4 }]);
      vi.advanceTimersByTime(1_000);
      expect(calls).toHaveLength(1);
    });
  }

  it('T3-3: resolve4 が失敗なしで住所0件 → 従来の名前解決に回し、その答えを返す（T3-3-01）', () => {
    dns.resolve4.mockImplementation((_h: string, cb: Answer) => cb(null, []));
    const calls = start('api', {});
    expect(dns.lookup).toHaveBeenCalledTimes(1);
    expect(dns.lookup.mock.calls[0]?.[0]).toBe('api');
    expect(calls).toEqual([{ err: null, address: '10.9.9.9', family: 4 }]);
    vi.advanceTimersByTime(1_000);
    expect(calls).toHaveLength(1);
  });
});
