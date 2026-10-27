// インターフェースの一覧（GET /interfaces。ピアグループを作る時に選ぶ候補。ADR 0008・0009）
import type { InterfaceCatalog } from '@scb/shared';
import { Hono } from 'hono';
import { listInterfaces } from '../repo/interfaces';
import { type AuthDeps, type AuthEnv, requireLogin } from '../session/auth';

export function interfaceRoutes(deps: AuthDeps): Hono<AuthEnv> {
  const route = new Hono<AuthEnv>();
  route.get('/interfaces', requireLogin(deps), async (c) => {
    const body: InterfaceCatalog = { interfaces: await listInterfaces(deps.access.use()) };
    return c.json(body, 200);
  });
  return route;
}
