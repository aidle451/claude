// つながりの申請（ピアどうし: POST /connection-requests・/connection-requests/{id}/accept|decline|cancel、
// ピアグループが関わる接続: POST /group-connection-requests・/group-connection-requests/{id}/approve|reject|cancel。ADR 0010）
// 判定の順序は「未対応の 404 → 本文の上限 413（本文を受け取るパスだけ）→ ログインの確認 → 入力の検証 → 存在・権限・状態」。
// 返事・賛否・取り消しは本文を受け取らない（読み込みを付けず、送られても読まない。413 にしない）
import { Hono } from 'hono';
import { parseCreateConnectionRequest, parseCreateGroupConnectionRequest } from '../domain/request-input';
import { type BodyEnv, readBodyFirst } from '../http/read-body-first';
import { createConnectionRequest, respondToConnectionRequest } from '../services/connection-requests';
import { cancelGroupRequest, createGroupConnectionRequest, voteOnGroupRequest } from '../services/group-requests';
import { type AuthDeps, type AuthEnv, requireLogin } from '../session/auth';
import { parseJsonBody, parseUuid } from '../validation';

/** 申請の本文の上限（UTF-8 のバイト数。openapi。2つの申請のパスで同じ） */
export const CREATE_REQUEST_MAX_BYTES = 4096;

export function connectionRequestRoutes(deps: AuthDeps): Hono<AuthEnv & BodyEnv> {
  const { access } = deps;
  const route = new Hono<AuthEnv & BodyEnv>();
  const auth = requireLogin(deps);

  route.post('/connection-requests', readBodyFirst(CREATE_REQUEST_MAX_BYTES), auth, async (c) => {
    const input = parseCreateConnectionRequest(parseJsonBody(c.req.header('Content-Type'), c.get('rawBody')));
    return c.json(await createConnectionRequest(access, c.get('me').id, input), 201);
  });

  for (const action of ['accept', 'decline', 'cancel'] as const) {
    route.post(`/connection-requests/:id/${action}`, auth, async (c) => {
      const id = parseUuid(c.req.param('id'));
      return c.json(await respondToConnectionRequest(access, c.get('me').id, id, action), 200);
    });
  }

  route.post('/group-connection-requests', readBodyFirst(CREATE_REQUEST_MAX_BYTES), auth, async (c) => {
    const input = parseCreateGroupConnectionRequest(parseJsonBody(c.req.header('Content-Type'), c.get('rawBody')));
    return c.json(await createGroupConnectionRequest(access, c.get('me').id, input), 201);
  });

  for (const vote of ['approve', 'reject'] as const) {
    route.post(`/group-connection-requests/:id/${vote}`, auth, async (c) => {
      const id = parseUuid(c.req.param('id'));
      return c.json(await voteOnGroupRequest(access, c.get('me').id, id, vote), 200);
    });
  }

  route.post('/group-connection-requests/:id/cancel', auth, async (c) => {
    const id = parseUuid(c.req.param('id'));
    return c.json(await cancelGroupRequest(access, c.get('me').id, id), 200);
  });

  return route;
}
