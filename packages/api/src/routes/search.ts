// 相手を探す（GET /search。S2-1。ADR 0011）
// 判定の順序は「未対応の 404 → ログインの確認 → 入力の検証（存在しないインターフェースを含む）」（ADR 0007）
import { Hono } from 'hono';
import { parseSearchQuery, rawQueryOf } from '../domain/search-input';
import { type AuthDeps, type AuthEnv, requireLogin } from '../session/auth';
import { searchForPeer } from '../services/search';

export function searchRoutes(deps: AuthDeps): Hono<AuthEnv> {
  const { access } = deps;
  const route = new Hono<AuthEnv>();

  route.get('/search', requireLogin(deps), async (c) => {
    const input = parseSearchQuery(rawQueryOf(c.req.url));
    return c.json(await searchForPeer(access, c.get('me').id, input), 200);
  });

  return route;
}
