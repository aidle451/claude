// ログインの API（GET /me、POST /session、DELETE /session）
import type { CreateSessionRequest, Me } from '@scb/shared';
import { apiDelete, apiGet, apiPost } from './client';

/** ログイン中の人。未ログインなら 401 の ApiClientError */
export function fetchMe(): Promise<Me> {
  return apiGet<Me>('/me');
}

export function createSession(peerId: string): Promise<Me> {
  const body: CreateSessionRequest = { peerId };
  return apiPost<Me>('/session', body);
}

/**
 * ログアウト。204 以外は（2xx でも）失敗として投げる。
 * Cookie が消えたか分からないのにログイン画面へ戻すと、ログインしたままなのに外れたように見えるため（S1-1-22）
 */
export async function deleteSession(): Promise<void> {
  const status = await apiDelete('/session');
  if (status !== 204) throw new Error(`ログアウトの応答が 204 ではありません（${status}）`);
}
