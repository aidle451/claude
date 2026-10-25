// API クライアント。応答の形を ApiClientError にそろえ、画面側が分岐しやすくする（ADR 0005）
import type { ApiError } from '@scb/shared';

/** API のベースパス。Vite のプロキシ経由で同じオリジンから呼ぶ */
const API_BASE = '/api/v1';

/** Web クライアントの内部で作るコード。API は返さないので openapi.yaml には載せない（ADR 0005） */
export const API_UNREACHABLE = 'API_UNREACHABLE';
const UNREACHABLE_MESSAGE = 'APIに接続できません';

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

/**
 * GET で API を呼び、本文の JSON を返す。
 * 非2xx は ApiClientError を投げる。本文が Error 形式でなければ API_UNREACHABLE とする
 * （api 停止時に Vite のプロキシが本文の無い 500 番台を返すため）。
 * 上限（FETCH_TIMEOUT_MS）までに応答が無ければ通信を中断し、API_UNREACHABLE（status 0）とする
 */
export async function apiGet<T>(path: string): Promise<T> {
  // AbortSignal.timeout ではなく setTimeout で中断する（応答後に clearTimeout でき、テストの偽の時計でも進むため）
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    let res: Response;
    try {
      res = await fetch(`${API_BASE}${path}`, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
    } catch {
      // 通信の失敗も上限による中断も、画面からは同じ「API に届かない」として扱う
      throw unreachable(0);
    }
    if (!res.ok) {
      const body = await readJsonOrUndefined(res);
      if (isApiError(body)) throw new ApiClientError(res.status, body.code, body.message);
      throw unreachable(res.status);
    }
    // 2xx で本文が JSON でない場合の SyntaxError は呼び出し側で扱う（UI 仕様 §6）
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}
