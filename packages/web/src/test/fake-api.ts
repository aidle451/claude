// 画面のテスト用の偽の API。fetch を差し替え、「メソッド パス」ごとに応答を決める
// 応答を決めていない要求は 404 NOT_FOUND を返し、呼び出しの記録に残す
import { vi } from 'vitest';

export type Call = { method: string; path: string; body: unknown };

/** 応答。'unreachable' は fetch 自体の失敗（API に届かない） */
export type Reply = Response | 'unreachable' | Promise<Response | 'unreachable'>;
export type Handler = (call: Call) => Reply;

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
  });
}

export function apiError(status: number, code: string, message: string): Response {
  return json(status, { code, message });
}

export const ERR = {
  unauthenticated: () => apiError(401, 'UNAUTHENTICATED', 'ログインしてください'),
  peerNotFound: () => apiError(404, 'PEER_NOT_FOUND', '指定された人が見つかりません'),
  dbUnavailable: () => apiError(503, 'DB_UNAVAILABLE', 'データベースに接続できません'),
  internal: () => apiError(500, 'INTERNAL_ERROR', 'サーバーでエラーが発生しました'),
};

export const UNREACHABLE_MESSAGE = 'APIに接続できません';

/** 後から解決できる応答（応答の順番が入れ替わる場合のテスト用） */
export function deferred() {
  let resolve!: (r: Response | 'unreachable') => void;
  const promise = new Promise<Response | 'unreachable'>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

function toPath(input: RequestInfo | URL): string {
  const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const u = new URL(raw, 'http://localhost');
  return `${u.pathname}${u.search}`;
}

export type FakeApi = {
  calls: Call[];
  /** 「GET /api/v1/me」の形のキーで応答を決める（後から変えてもよい） */
  on: (key: string, handler: Handler | Reply) => void;
  /** 指定したキーの呼び出しの一覧 */
  callsOf: (key: string) => Call[];
  /**
   * 「メソッド パス」（クエリを除く）の形のキーで応答を決める（Sprint 4。GET /search のようにクエリの書き方が実装で変わる要求用）。
   * on で決めた「クエリ込み」のキーが先に当たる
   */
  onPath: (key: string, handler: Handler | Reply) => void;
  /** 「メソッド パス」（クエリを除く）が key の呼び出しの一覧 */
  callsOfPath: (key: string) => Call[];
};

/** 呼び出しのパスのうちクエリ（? から後）を除いた所 */
export function pathOnly(path: string): string {
  const q = path.indexOf('?');
  return q < 0 ? path : path.slice(0, q);
}

/** 呼び出しのパスのクエリ（URLSearchParams。+ は空白として読む） */
export function queryOf(call: Call): URLSearchParams {
  return new URL(call.path, 'http://localhost').searchParams;
}

/**
 * fetch を差し替える。キーは「メソッド パス（クエリ込み）」。
 * 既定で GET /api/v1/health は 200（ログイン画面の接続状態のカード用）
 */
export function installFakeApi(initial: Record<string, Handler | Reply> = {}): FakeApi {
  const handlers = new Map<string, Handler | Reply>();
  const pathHandlers = new Map<string, Handler | Reply>();
  handlers.set('GET /api/v1/health', () => json(200, { status: 'ok', db: 'ok' }));
  for (const [k, v] of Object.entries(initial)) handlers.set(k, v);
  const calls: Call[] = [];

  const fn = vi.fn<typeof fetch>(async (input, init) => {
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const path = toPath(input);
    let body: unknown = undefined;
    const rawBody = init?.body;
    if (typeof rawBody === 'string') {
      try {
        body = JSON.parse(rawBody);
      } catch {
        body = rawBody;
      }
    }
    const call = { method, path, body };
    calls.push(call);
    const h = handlers.get(`${method} ${path}`) ?? pathHandlers.get(`${method} ${pathOnly(path)}`);
    if (h === undefined) {
      return apiError(404, 'NOT_FOUND', '指定されたAPIは存在しません');
    }
    const reply = await (typeof h === 'function' ? h(call) : h);
    if (reply === 'unreachable') throw new TypeError('Failed to fetch');
    // 同じ Response を2回読めないため、毎回複製して返す
    return reply.clone();
  });
  vi.stubGlobal('fetch', fn);

  return {
    calls,
    on: (key, handler) => {
      handlers.set(key, handler);
    },
    callsOf: (key) => calls.filter((c) => `${c.method} ${c.path}` === key),
    onPath: (key, handler) => {
      pathHandlers.set(key, handler);
    },
    callsOfPath: (key) => calls.filter((c) => `${c.method} ${pathOnly(c.path)}` === key),
  };
}

/**
 * jsdom には matchMedia が無い。PC 幅（min-width: 1024px に当たる）かスマホ幅かを決めて差し替える。
 * サイクル2 で max-width: 1023px（スマホの配置。detail-pane.md §8 の例）にも答えるようにした（PC なら false、スマホなら true）
 */
export function stubMatchMedia(isPc: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: /min-width:\s*1024px/.test(query) ? isPc : /max-width:\s*1023px/.test(query) ? !isPc : false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })),
  );
}

/**
 * 幅を後から替えられる matchMedia（Sprint 4。search.md §1.4 の「配置との関係」・FB3-2-21）。
 * setPc で PC／スマホを替えると、答えが変わった問い合わせの change の聞き手（addEventListener・addListener）を呼ぶ。
 * reducedMotion は (prefers-reduced-motion: reduce) の答え
 */
export function stubSwitchableMatchMedia(isPc: boolean, options: { reducedMotion?: boolean } = {}) {
  let pc = isPc;
  const reduced = options.reducedMotion === true;
  const answer = (query: string): boolean =>
    /min-width:\s*1024px/.test(query)
      ? pc
      : /max-width:\s*1023px/.test(query)
        ? !pc
        : /prefers-reduced-motion:\s*reduce/.test(query)
          ? reduced
          : false;
  type Listener = (ev: { matches: boolean; media: string }) => void;
  const lists: { query: string; listeners: Set<Listener>; last: boolean; onchange: Listener | null }[] = [];
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => {
      const entry = { query, listeners: new Set<Listener>(), last: answer(query), onchange: null as Listener | null };
      lists.push(entry);
      return {
        get matches() {
          return answer(query);
        },
        media: query,
        get onchange() {
          return entry.onchange;
        },
        set onchange(fn: Listener | null) {
          entry.onchange = fn;
        },
        addEventListener: (_type: string, fn: Listener) => entry.listeners.add(fn),
        removeEventListener: (_type: string, fn: Listener) => entry.listeners.delete(fn),
        addListener: (fn: Listener) => entry.listeners.add(fn),
        removeListener: (fn: Listener) => entry.listeners.delete(fn),
        dispatchEvent: () => false,
      };
    }),
  );
  return {
    setPc(next: boolean) {
      pc = next;
      for (const entry of lists) {
        const now = answer(entry.query);
        if (now === entry.last) continue;
        entry.last = now;
        const ev = { matches: now, media: entry.query };
        for (const fn of [...entry.listeners]) fn(ev);
        entry.onchange?.(ev);
      }
    },
  };
}
