// 中心のピアのつながりのグラフを組み立てる（GET /peers/{id}/network。docs/design/network.md §6）
import { ERROR_CODE, type Network, type NetworkNode } from '@scb/shared';
import { similarity } from '../domain/similarity';
import { AppError } from '../errors';
import { edgesWithin, reachablePeers } from '../repo/graph';
import type { DbAccess } from '../repo/guard';
import { groupTags, tagsOfPeers } from '../repo/peers';

const NO_TAGS = { tags: [], ids: new Set<string>() };

/**
 * 問い合わせは「範囲内のピアと hop・degree」「タグ」「線」の3回だけ（ノードごと・線ごとに問い合わせない。§7）。
 * 似ている度はアプリ側で計算する
 */
export async function buildNetwork(access: DbAccess, center: string, depth: number): Promise<Network> {
  const reached = await reachablePeers(access, center, depth);
  if (reached.length === 0) {
    throw new AppError(404, ERROR_CODE.PEER_NOT_FOUND);
  }
  const ids = reached.map((p) => p.id);
  const tags = groupTags(await tagsOfPeers(access, ids));
  const edges = await edgesWithin(access, ids);

  const tagsOf = (id: string) => tags.get(id) ?? NO_TAGS;
  const nodes: NetworkNode[] = reached.map((p) => ({
    id: p.id,
    name: p.name,
    hop: p.hop,
    degree: p.degree,
    tags: tagsOf(p.id).tags,
  }));
  return {
    center,
    depth,
    nodes,
    edges: edges.map((e) => ({
      source: e.source,
      target: e.target,
      strength: similarity(tagsOf(e.source).ids, tagsOf(e.target).ids),
    })),
  };
}
