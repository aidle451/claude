// API クライアント。応答の形を ApiClientError にそろえ、画面側が分岐しやすくする（ADR 0005）
import { API_BASE_PATH, type ApiError } from '@scb/shared';

/** Web クライアントの内部で作るコード。API は返さないので openapi.yaml には載せない（ADR 0005） */
export const API_UNREACHABLE = 'API_UNREACHABLE';
/** API に届かない時の文言（画面の文言はこの1か所で決める。T2-2） */
export const UNREACHABLE_MESSAGE = 'APIに接続できません';

/**
 * fetch の上限（ミリ秒）。API や DB が無応答でも「確認中…」のまま止めないため（UI 仕様 §2・ADR 0005）。
 * api 側の health は DB の ping を2秒で打ち切るので、それより十分長くして正常な 503 を先に受け取れるようにする
 */
export const FETCH_TIMEOUT_MS = 5000;

/** API が非2xx を返した、または API に届かなかったことを表す例外 */
export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
  }
}

/** ログインが切れた（または無い）ことを表す応答か。401 はどの API でも同じ扱いにする（app-shell.md §7） */
export function isUnauthorized(err: unknown): boolean {
  return err instanceof ApiClientError && err.status === 401;
}

function unreachable(status: number): ApiClientError {
  return new ApiClientError(status, API_UNREACHABLE, UNREACHABLE_MESSAGE);
}

function isApiError(body: unknown): body is ApiError {
  if (typeof body !== 'object' || body === null) return false;
  const { code, message } = body as Record<string, unknown>;
  return typeof code === 'string' && typeof message === 'string';
}

/** 本文を JSON として読む。読めなければ undefined（プロキシが返す空・テキスト・HTML の本文を想定） */
async function readJsonOrUndefined(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return undefined;
  }
}

type Method = 'GET' | 'POST' | 'DELETE';

/**
 * API を呼び、2xx の応答を read で読んで返す。
 * 非2xx は ApiClientError を投げる。本文が Error 形式でなければ API_UNREACHABLE とする
 * （api 停止時に Vite のプロキシが本文の無い 500 番台を返すため）。
 * 上限（FETCH_TIMEOUT_MS）までに応答が無ければ通信を中断し、API_UNREACHABLE（status 0）とする
 */
async function request<T>(
  method: Method,
  path: string,
  body: unknown,
  read: (res: Response) => Promise<T>,
): Promise<T> {
  // AbortSignal.timeout ではなく setTimeout で中断する（応答後に clearTimeout でき、テストの偽の時計でも進むため）
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    let res: Response;
    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      res = await fetch(`${API_BASE_PATH}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
    } catch {
      // 通信の失敗も上限による中断も、画面からは同じ「API に届かない」として扱う
      throw unreachable(0);
    }
    if (!res.ok) {
      const errBody = await readJsonOrUndefined(res);
      if (isApiError(errBody)) throw new ApiClientError(res.status, errBody.code, errBody.message);
      throw unreachable(res.status);
    }
    return await read(res);
  } finally {
    clearTimeout(timer);
  }
}

// 2xx で本文が JSON でない場合の SyntaxError は呼び出し側で扱う（UI 仕様 §6）
const readJson = async <T>(res: Response): Promise<T> => (await res.json()) as T;

/** GET で API を呼び、本文の JSON を返す */
export function apiGet<T>(path: string): Promise<T> {
  return request('GET', path, undefined, (res) => readJson<T>(res));
}

/** POST で JSON の本文を送り、応答の JSON を返す */
export function apiPost<T>(path: string, body: unknown): Promise<T> {
  return request('POST', path, body, (res) => readJson<T>(res));
}

/** DELETE で API を呼び、応答の状態コードを返す（本文は読まない） */
export function apiDelete(path: string): Promise<number> {
  return request('DELETE', path, undefined, async (res) => res.status);
}
