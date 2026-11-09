// ピアの詳細と自分との関係を組み立てる（GET /peers/{id}。docs/design/network.md §1〜§5・§11.3）
// relationToMe は常にログイン中のピア（自分）が基準で、グラフの中心は関係しない
import { ERROR_CODE, type PeerDetail } from '@scb/shared';
import { similarity } from '../domain/similarity';
import { AppError } from '../errors';
import { pendingRequestToMe } from '../repo/connection-requests';
import { hopBetween, mutualConnections } from '../repo/graph';
import type { DbAccess } from '../repo/guard';
import { groupByOwner, interfacesOfPeers } from '../repo/interfaces';
import { groupsOfPeer } from '../repo/peer-groups';
import { findPeerProfile } from '../repo/peers';

/** 「何次か」を数える上限。これを超える・届かない場合は null（network.md §2）。探す（services/search.ts）も同じ値を使う */
export const MAX_HOP = 3;

export async function buildPeerDetail(access: DbAccess, meId: string, targetId: string): Promise<PeerDetail> {
  const profile = await findPeerProfile(access, targetId);
  if (profile === undefined) {
    throw new AppError(404, ERROR_CODE.PEER_NOT_FOUND);
  }
  const owned = groupByOwner(await interfacesOfPeers(access.use(), [meId, targetId]));
  const isSelf = meId === targetId;
  const hop = isSelf ? 0 : await hopBetween(access, meId, targetId, MAX_HOP);
  // 相手が自分なら共通の知人は空（定義どおりだと自分の知人全員になり意味がないため。§4）
  const mutual = isSelf ? [] : await mutualConnections(access, meId, targetId);
  const q = access.use();

  const target = owned.get(targetId);
  return {
    id: profile.id,
    name: profile.name,
    affiliation: profile.affiliation,
    area: profile.area,
    bio: profile.bio,
    subnet: profile.subnet,
    interfaces: target.interfaces,
    degree: profile.degree,
    // 入っているグループ（接続しているだけのグループは含めない。FB2-5）
    groups: await groupsOfPeer(q, targetId),
    relationToMe: {
      hop,
      similarity: similarity(owned.get(meId).ids, target.ids),
      mutualConnections: mutual,
      pendingRequest: await pendingRequestToMe(q, meId, targetId),
    },
  };
}
