// 誘いへの返事（POST /group-invitations/{id}/accept・/decline。ADR 0009）
// 本文は受け取らない。共通の本文の読み込みを付けず、送られても読まない（大きな本文でも 413 にしない。PG-4-09）
import { Hono } from 'hono';
import { respondToInvitation } from '../services/invitations';
import { type AuthDeps, type AuthEnv, requireLogin } from '../session/auth';
import { parseUuid } from '../validation';

export function groupInvitationRoutes(deps: AuthDeps): Hono<AuthEnv> {
  const { access } = deps;
  const route = new Hono<AuthEnv>();
  const auth = requireLogin(deps);

  for (const action of ['accept', 'decline'] as const) {
    route.post(`/group-invitations/:id/${action}`, auth, async (c) => {
      const id = parseUuid(c.req.param('id'));
      return c.json(await respondToInvitation(access, c.get('me').id, id, action), 200);
    });
  }

  return route;
}
