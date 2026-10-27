// ログイン・ログアウト・ログイン中のピア（POST /session・DELETE /session・GET /me。ADR 0007）
import { ERROR_CODE, type Me, type PeerSummary } from '@scb/shared';
import { Hono } from 'hono';
import { AppError } from '../errors';
import type { DbAccess } from '../repo/guard';
import { readBodyText } from '../http/read-body';
import { findPeerSummary, pendingInboxCount, unreadNotificationCount } from '../repo/peers';
import { type AuthDeps, type AuthEnv, requireLogin } from '../session/auth';
import { clearSessionCookie, writeSessionCookie } from '../session/cookie';
import { issueSessionToken } from '../session/token';
import { parseCreateSession } from '../validation';

/** POST /session の本文の上限（UTF-8 のバイト数。openapi の POST /session の説明。正しい本文は 60 バイト前後） */
export const SESSION_BODY_MAX_BYTES = 1024;

/** GET /me・POST /session の本文。項目の順は peer → pendingInboxCount → unreadNotificationCount */
async function meOf(access: DbAccess, peer: PeerSummary): Promise<Me> {
  return {
    peer,
    pendingInboxCount: await pendingInboxCount(access, peer.id),
    unreadNotificationCount: await unreadNotificationCount(access, peer.id),
  };
}

export function sessionRoutes(deps: AuthDeps): Hono<AuthEnv> {
  const { access, sessionKey, now } = deps;
  const route = new Hono<AuthEnv>();

  // 送られてきた Cookie は見ない（壊れていても新しい Cookie で上書きする）
  route.post('/session', async (c) => {
    // 大きさの確認（413）と読む途中の失敗（400）はメディアタイプ・JSON の確認・DB を使う処理より先（ADR 0005「本文の大きさの上限」）。
    // 上限までしか読まないので、メディアタイプの確認を読む前に移す必要はない
    const rawBody = await readBodyText(c.req.raw, SESSION_BODY_MAX_BYTES);
    const peerId = parseCreateSession(c.req.header('Content-Type'), rawBody);
    const peer = await findPeerSummary(access, peerId);
    if (peer === undefined) {
      throw new AppError(404, ERROR_CODE.PEER_NOT_FOUND);
    }
    const body = await meOf(access, peer);
    // 応答を作れると決まってから発行する（400・404・503 の時は Set-Cookie を返さない）
    writeSessionCookie(c, issueSessionToken(sessionKey, peer.id, now()));
    return c.json(body, 200);
  });

  // ログアウトは DB を使わず、Cookie が無い・壊れていても必ず成功させる（画面がログイン画面に戻れるように）
  route.delete('/session', (c) => {
    clearSessionCookie(c);
    return c.body(null, 204);
  });

  route.get('/me', requireLogin(deps), async (c) => {
    const me = c.get('me');
    const body = await meOf(access, me);
    return c.json(body, 200);
  });

  return route;
}
