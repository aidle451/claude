// API クライアント（apiGet / fetchHealth）のテスト。fetch をモックする
// 受入条件 S0-1-21, 23, 25, 36, 37（ADR 0005「Web 側で API に届かない場合」）
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError, apiGet } from './client';
import { fetchHealth } from './health';

const UNREACHABLE = { code: 'API_UNREACHABLE', message: 'APIに接続できません' };

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
  });
}

function mockFetch(impl: () => Promise<Response>) {
  // fetch の型を明示し、mock.calls の引数の型を fetch と同じにする（引数なしの impl から推論すると空の組になるため）
  const fn = vi.fn<typeof fetch>(impl);
  vi.stubGlobal('fetch', fn);
  return fn;
}

/** apiGet を呼んで投げられた値を返す（投げなければテストを失敗させる） */
async function catchRejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (err) {
    return err;
  }
  throw new Error('例外が発生しませんでした');
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('apiGet', () => {
  it('S0-1: 2xx なら本文の JSON を返す（S0-1-21）', async () => {
    mockFetch(async () => jsonResponse(200, { status: 'ok', db: 'ok' }));
    await expect(apiGet('/health')).resolves.toEqual({ status: 'ok', db: 'ok' });
  });

  it('S0-1: 非2xx（503 と Error 本文）なら ApiClientError（status=503、code=DB_UNAVAILABLE、message=データベースに接続できません）（S0-1-25）', async () => {
    mockFetch(async () =>
      jsonResponse(503, { code: 'DB_UNAVAILABLE', message: 'データベースに接続できません' }),
    );
    const err = await catchRejection(apiGet('/health'));
    expect(err).toBeInstanceOf(ApiClientError);
    expect(err).toMatchObject({
      status: 503,
      code: 'DB_UNAVAILABLE',
      message: 'データベースに接続できません',
    });
  });

  it('S0-1: 非2xx（404 と Error 本文）でも本文の code と message をそのまま使う（S0-1-25）', async () => {
    mockFetch(async () =>
      jsonResponse(404, { code: 'NOT_FOUND', message: '指定されたAPIは存在しません' }),
    );
    const err = await catchRejection(apiGet('/unknown'));
    expect(err).toBeInstanceOf(ApiClientError);
    expect(err).toMatchObject({ status: 404, code: 'NOT_FOUND', message: '指定されたAPIは存在しません' });
  });

  it('S0-1: fetch が reject したら ApiClientError（status=0、code=API_UNREACHABLE、message=APIに接続できません）（S0-1-23）', async () => {
    mockFetch(async () => {
      throw new TypeError('Failed to fetch');
    });
    const err = await catchRejection(apiGet('/health'));
    expect(err).toBeInstanceOf(ApiClientError);
    expect(err).toMatchObject({ status: 0, ...UNREACHABLE });
  });

  it('S0-1: 503 で本文が空なら ApiClientError（status=503、code=API_UNREACHABLE）。SyntaxError を外に出さない（S0-1-36）', async () => {
    mockFetch(async () => new Response('', { status: 503 }));
    const err = await catchRejection(apiGet('/health'));
    expect(err).not.toBeInstanceOf(SyntaxError);
    expect(err).toBeInstanceOf(ApiClientError);
    expect(err).toMatchObject({ status: 503, ...UNREACHABLE });
  });

  it('S0-1: 500・Content-Type: text/plain・本文がテキストなら ApiClientError（status=500、code=API_UNREACHABLE）（S0-1-37）', async () => {
    mockFetch(
      async () =>
        new Response('Internal Server Error', {
          status: 500,
          headers: { 'Content-Type': 'text/plain' },
        }),
    );
    const err = await catchRejection(apiGet('/health'));
    expect(err).not.toBeInstanceOf(SyntaxError);
    expect(err).toBeInstanceOf(ApiClientError);
    expect(err).toMatchObject({ status: 500, ...UNREACHABLE });
  });

  it('S0-1: 502 で本文が HTML なら ApiClientError（status=502、code=API_UNREACHABLE）（S0-1-37）', async () => {
    mockFetch(
      async () =>
        new Response('<html><body>Bad Gateway</body></html>', {
          status: 502,
          headers: { 'Content-Type': 'text/html' },
        }),
    );
    const err = await catchRejection(apiGet('/health'));
    expect(err).toBeInstanceOf(ApiClientError);
    expect(err).toMatchObject({ status: 502, ...UNREACHABLE });
  });

  it('S0-1: 非2xx で JSON だが code・message が文字列でない本文なら ApiClientError（code=API_UNREACHABLE）（S0-1-37）', async () => {
    mockFetch(async () => jsonResponse(500, { error: 'x', code: 1 }));
    const err = await catchRejection(apiGet('/health'));
    expect(err).toBeInstanceOf(ApiClientError);
    expect(err).toMatchObject({ status: 500, ...UNREACHABLE });
  });

  it.each([
    ['code だけあり message が無い', { code: 'X' }],
    ['message だけあり code が無い', { message: 'x' }],
  ])(
    'S0-1: 非2xx で JSON だが %s 本文なら ApiClientError（code=API_UNREACHABLE）（S0-1-37）',
    async (_label, body) => {
      mockFetch(async () => jsonResponse(500, body));
      const err = await catchRejection(apiGet('/health'));
      expect(err).toBeInstanceOf(ApiClientError);
      expect(err).toMatchObject({ status: 500, ...UNREACHABLE });
    },
  );

  it('S0-1: ApiClientError は Error を継承する（S0-1-25）', async () => {
    mockFetch(async () =>
      jsonResponse(503, { code: 'DB_UNAVAILABLE', message: 'データベースに接続できません' }),
    );
    const err = await catchRejection(apiGet('/health'));
    expect(err).toBeInstanceOf(Error);
  });
});

// API（または DB）が無応答のときに「確認中…」のまま止めないため、fetch に上限（5000ms。api 側の 2 秒＋余裕）を付ける（R2レビュー提案1）
// 実時間を待たないよう偽の時計を使う。注意: AbortSignal.timeout は偽の時計で進まない（jsdom 環境で実測）ため、
// 上限は setTimeout（AbortController.abort や Promise.race）で作る必要がある
describe('apiGet の上限（API 無応答）', () => {
  const FETCH_TIMEOUT_MS = 5000;

  /**
   * いつまでも応答しない fetch。本物の fetch と同じく、signal が中断されたら reject する
   * （上限を AbortController で作っても Promise.race で作っても確かめられるようにする）
   */
  function hangingFetch(_input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    return new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal;
      if (!signal) return;
      const abort = () => reject(signal.reason ?? new DOMException('The operation was aborted.', 'AbortError'));
      if (signal.aborted) abort();
      else signal.addEventListener('abort', abort);
    });
  }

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

  it('S0-1: fetch が解決しないままなら、上限の 5000ms の後に ApiClientError（status=0、code=API_UNREACHABLE、message=APIに接続できません）（R2レビュー提案1）（S0-1-46）', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn<typeof fetch>(hangingFetch);
    vi.stubGlobal('fetch', fetchMock);
    const result = track(apiGet('/health'));

    // 上限の手前ではまだ待っている（api 側の上限 2 秒より先に打ち切らない）
    await vi.advanceTimersByTimeAsync(FETCH_TIMEOUT_MS - 1);
    expect(result.settled).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect(result.settled).toBe(true);
    expect(result.error).toBeInstanceOf(ApiClientError);
    expect(result.error).toMatchObject({ status: 0, ...UNREACHABLE });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('S0-1: 上限で打ち切るときは fetch を中断する（signal を渡し、打ち切り時に aborted になる）（R2レビュー提案1）（S0-1-46）', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn<typeof fetch>(hangingFetch);
    vi.stubGlobal('fetch', fetchMock);
    const result = track(apiGet('/health'));

    await vi.advanceTimersByTimeAsync(FETCH_TIMEOUT_MS);
    expect(result.settled).toBe(true);
    const signal = fetchMock.mock.calls[0][1]?.signal;
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(signal?.aborted).toBe(true);
  });

  it('S0-1: 上限の手前で 200 が返れば本文の JSON を返す（上限は遅い応答を早く切らない）（R2レビュー提案1）（S0-1-46）', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(
        () =>
          new Promise<Response>((resolve) =>
            setTimeout(() => resolve(jsonResponse(200, { status: 'ok', db: 'ok' })), FETCH_TIMEOUT_MS - 100),
          ),
      ),
    );
    const result = track(apiGet('/health'));
    await vi.advanceTimersByTimeAsync(FETCH_TIMEOUT_MS - 100);
    expect(result.settled).toBe(true);
    expect(result.error).toBeUndefined();
    expect(result.value).toEqual({ status: 'ok', db: 'ok' });
  });

  it('S0-1: 応答が上限の前に返ったら、上限のための待ちを残さない（R2レビュー提案1）（S0-1-46）', async () => {
    vi.useFakeTimers();
    mockFetch(async () => jsonResponse(200, { status: 'ok', db: 'ok' }));
    await expect(apiGet('/health')).resolves.toEqual({ status: 'ok', db: 'ok' });
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('fetchHealth', () => {
  it('S0-1: /api/v1/health を GET し、HealthResponse を返す（S0-1-21）', async () => {
    const fetchMock = mockFetch(async () => jsonResponse(200, { status: 'ok', db: 'ok' }));
    await expect(fetchHealth()).resolves.toEqual({ status: 'ok', db: 'ok' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/api\/v1\/health$/);
  });
});
