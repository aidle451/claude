// ピアの詳細と自分との関係を組み立てる（GET /peers/{id}。docs/design/network.md §1〜§5）
// relationToMe は常にログイン中のピア（自分）が基準で、グラフの中心は関係しない
import { ERROR_CODE, type PeerDetail } from '@scb/shared';
import { similarity } from '../domain/similarity';
import { AppError } from '../errors';
import { hopBetween, mutualConnections } from '../repo/graph';
import type { DbAccess } from '../repo/guard';
import { findPeerProfile, groupTags, tagsOfPeers } from '../repo/peers';

/** 「何次か」を数える上限。これを超える・届かない場合は null（network.md §2） */
const MAX_HOP = 3;

export async function buildPeerDetail(access: DbAccess, meId: string, targetId: string): Promise<PeerDetail> {
  const profile = await findPeerProfile(access, targetId);
  if (profile === undefined) {
    throw new AppError(404, ERROR_CODE.PEER_NOT_FOUND);
  }
  const tags = groupTags(await tagsOfPeers(access, [meId, targetId]));
  const isSelf = meId === targetId;
  const hop = isSelf ? 0 : await hopBetween(access, meId, targetId, MAX_HOP);
  // 相手が自分なら共通の知人は空（定義どおりだと自分の知人全員になり意味がないため。§4）
  const mutual = isSelf ? [] : await mutualConnections(access, meId, targetId);

  const empty = new Set<string>();
  const target = tags.get(targetId);
  return {
    id: profile.id,
    name: profile.name,
    affiliation: profile.affiliation,
    area: profile.area,
    bio: profile.bio,
    subnet: profile.subnet,
    tags: target?.tags ?? [],
    degree: profile.degree,
    relationToMe: {
      hop,
      similarity: similarity(tags.get(meId)?.ids ?? empty, target?.ids ?? empty),
      mutualConnections: mutual,
    },
  };
}
