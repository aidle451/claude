// ピアグループの作成・詳細・誘い（POST /peer-groups・GET /peer-groups/{id}・POST /peer-groups/{id}/invitations。ADR 0009）
// 判定の順序は「未対応の 404 → 本文の上限 413（本文を受け取るパスだけ）→ ログインの確認 → 入力の検証 → 存在・権限・状態」
// （ADR 0005・0007。本文の読み込みはログインの確認より前に付ける）
import { Hono } from 'hono';
import { parseCreatePeerGroup } from '../domain/peer-group-input';
import { type BodyEnv, readBodyFirst } from '../http/read-body-first';
import { createInvitation } from '../services/invitations';
import { buildPeerGroupDetail, createPeerGroup } from '../services/peer-groups';
import { type AuthDeps, type AuthEnv, requireLogin } from '../session/auth';
import { parseCreateInvitation, parseJsonBody, parseUuid } from '../validation';

/** POST /peer-groups の本文の上限（UTF-8 のバイト数。openapi） */
export const CREATE_PEER_GROUP_MAX_BYTES = 4096;
/** POST /peer-groups/{id}/invitations の本文の上限（UTF-8 のバイト数。openapi） */
export const CREATE_INVITATION_MAX_BYTES = 1024;

export function peerGroupRoutes(deps: AuthDeps): Hono<AuthEnv & BodyEnv> {
  const { access } = deps;
  const route = new Hono<AuthEnv & BodyEnv>();
  const auth = requireLogin(deps);

  route.post('/peer-groups', readBodyFirst(CREATE_PEER_GROUP_MAX_BYTES), auth, async (c) => {
    const input = parseCreatePeerGroup(parseJsonBody(c.req.header('Content-Type'), c.get('rawBody')));
    return c.json(await createPeerGroup(access, c.get('me').id, input), 201);
  });

  route.get('/peer-groups/:id', auth, async (c) => {
    const id = parseUuid(c.req.param('id'));
    return c.json(await buildPeerGroupDetail(access, c.get('me').id, id), 200);
  });

  route.post('/peer-groups/:id/invitations', readBodyFirst(CREATE_INVITATION_MAX_BYTES), auth, async (c) => {
    const groupId = parseUuid(c.req.param('id'));
    const peerId = parseCreateInvitation(c.req.header('Content-Type'), c.get('rawBody'));
    return c.json(await createInvitation(access, c.get('me').id, groupId, peerId), 201);
  });

  return route;
}
