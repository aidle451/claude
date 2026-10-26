// ピアの一覧・詳細・つながりのグラフ（GET /peers・GET /peers/{id}・GET /peers/{id}/network）
// 判定の順序は「未対応の 404 → ログインの確認 → 入力の検証 → 存在の確認」（ADR 0007）
import type { PeerList } from '@scb/shared';
import { Hono } from 'hono';
import { listPeers } from '../repo/peers';
import { type AuthDeps, type AuthEnv, requireLogin } from '../session/auth';
import { buildNetwork } from '../services/network';
import { buildPeerDetail } from '../services/peer-detail';
import { parseDepth, parsePeerId } from '../validation';

export function peerRoutes(deps: AuthDeps): Hono<AuthEnv> {
  const { access } = deps;
  const route = new Hono<AuthEnv>();
  const auth = requireLogin(deps);

  // ログイン画面で使うため、ログイン不要
  route.get('/peers', async (c) => {
    const body: PeerList = { peers: await listPeers(access) };
    return c.json(body, 200);
  });

  route.get('/peers/:id', auth, async (c) => {
    const id = parsePeerId(c.req.param('id'));
    return c.json(await buildPeerDetail(access, c.get('me').id, id), 200);
  });

  route.get('/peers/:id/network', auth, async (c) => {
    const id = parsePeerId(c.req.param('id'));
    const depth = parseDepth(c.req.queries('depth'));
    return c.json(await buildNetwork(access, id, depth), 200);
  });

  return route;
}
