// ログインの確認のミドルウェア（ADR 0007「ログインの確認と 401」）
// パス単位の app.use では付けず、ログインが必要なルートの定義（メソッド付き）に付ける。
// こうすると未対応メソッドはどのルートにも一致せず、ログインの確認より先に 404 になる
import { ERROR_CODE, apiError, type PeerSummary } from '@scb/shared';
import type { MiddlewareHandler } from 'hono';
import type { DbAccess } from '../repo/guard';
import { findPeerSummary } from '../repo/peers';
import { clearSessionCookie, readSessionCookie } from './cookie';
import { verifySessionToken } from './token';

/** ログインの確認を通った要求で使える値 */
export type AuthEnv = { Variables: { me: PeerSummary } };

export type AuthDeps = {
  access: DbAccess;
  sessionKey: string;
  now: () => number;
};

export function requireLogin(deps: AuthDeps): MiddlewareHandler<AuthEnv> {
  const { access, sessionKey, now } = deps;
  return async (c, next) => {
    const value = readSessionCookie(c);
    // 1. Cookie が無い: DB に問い合わせず、消す Set-Cookie も返さない
    if (value === undefined) {
      return c.json(apiError(ERROR_CODE.UNAUTHENTICATED), 401);
    }
    // 2. 署名・形・期限が正しくない: DB に問い合わせずに消す
    const peerId = verifySessionToken(sessionKey, value, now());
    if (peerId === undefined) {
      clearSessionCookie(c);
      return c.json(apiError(ERROR_CODE.UNAUTHENTICATED), 401);
    }
    // 3. ピアの存在を確かめる。DB に問い合わせできなければ例外のまま onError で 503（Cookie は消さない）
    const me = await findPeerSummary(access, peerId);
    if (me === undefined) {
      clearSessionCookie(c);
      return c.json(apiError(ERROR_CODE.UNAUTHENTICATED), 401);
    }
    c.set('me', me);
    await next();
  };
}
