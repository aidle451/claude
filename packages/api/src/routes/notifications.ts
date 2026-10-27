// 自分宛のお知らせ（GET /notifications・POST /notifications/read。ADR 0009）
import type { UnreadNotificationCount } from '@scb/shared';
import { Hono } from 'hono';
import { type BodyEnv, readBodyFirst } from '../http/read-body-first';
import { listNotifications, markNotificationsRead } from '../services/notifications';
import { type AuthDeps, type AuthEnv, requireLogin } from '../session/auth';
import { parseMarkRead } from '../validation';

/** POST /notifications/read の本文の上限（UTF-8 のバイト数。openapi。100件の uuid が収まる大きさ） */
export const MARK_READ_MAX_BYTES = 8192;

export function notificationRoutes(deps: AuthDeps): Hono<AuthEnv & BodyEnv> {
  const { access } = deps;
  const route = new Hono<AuthEnv & BodyEnv>();
  const auth = requireLogin(deps);

  route.get('/notifications', auth, async (c) => {
    return c.json(await listNotifications(access, c.get('me').id), 200);
  });

  route.post('/notifications/read', readBodyFirst(MARK_READ_MAX_BYTES), auth, async (c) => {
    const ids = parseMarkRead(c.req.header('Content-Type'), c.get('rawBody'));
    const body: UnreadNotificationCount = { unreadCount: await markNotificationsRead(access, c.get('me').id, ids) };
    return c.json(body, 200);
  });

  return route;
}
