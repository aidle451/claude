// 中心のピアのつながりのグラフを組み立てる（GET /peers/{id}/network。docs/design/network.md §6・§10）
import { ERROR_CODE, type Network, type NetworkNode } from '@scb/shared';
import { similarity } from '../domain/similarity';
import { AppError } from '../errors';
import { edgesWithin, reachablePeers } from '../repo/graph';
import type { DbAccess } from '../repo/guard';
import { groupByOwner, interfacesOfGroups, interfacesOfPeers } from '../repo/interfaces';
import { groupHeads, membershipsOf } from '../repo/peer-groups';

/**
 * 問い合わせは「範囲内のピアと hop・degree」「インターフェース」「線」と、ピアグループの「所属」「名前と人数」「インターフェース」の6回だけ
 * （ノードごと・線ごと・グループごとに問い合わせない。§7・§10.4）。似ている度はアプリ側で計算する。
 * ホップ数・degree はピアどうしのつながりだけで数え、ピアグループは数えない（§10.1）
 */
export async function buildNetwork(access: DbAccess, center: string, depth: number): Promise<Network> {
  const reached = await reachablePeers(access, center, depth);
  if (reached.length === 0) {
    throw new AppError(404, ERROR_CODE.PEER_NOT_FOUND);
  }
  const q = access.use();
  const ids = reached.map((p) => p.id);
  const peerInterfaces = groupByOwner(await interfacesOfPeers(q, ids));
  const edges = await edgesWithin(access, ids);

  // 所属はノードの id で絞って読み、グループの一覧はその所属から作る（memberships の両端が必ず groups・nodes にある。§10.4）
  const memberships = await membershipsOf(q, ids);
  const groupIds = [...new Set(memberships.map((m) => m.group))];
  const heads = await groupHeads(q, groupIds);
  const groupInterfaces = groupByOwner(await interfacesOfGroups(q, groupIds));

  const nodes: NetworkNode[] = reached.map((p) => ({
    id: p.id,
    name: p.name,
    hop: p.hop,
    degree: p.degree,
    interfaces: peerInterfaces.get(p.id).interfaces,
  }));
  return {
    center,
    depth,
    nodes,
    edges: edges.map((e) => ({
      source: e.source,
      target: e.target,
      strength: similarity(peerInterfaces.get(e.source).ids, peerInterfaces.get(e.target).ids),
    })),
    groups: heads.map((h) => ({
      id: h.id,
      name: h.name,
      memberCount: h.memberCount,
      interfaces: groupInterfaces.get(h.id).interfaces,
    })),
    memberships: memberships.map((m) => ({
      group: m.group,
      peer: m.peer,
      strength: similarity(groupInterfaces.get(m.group).ids, peerInterfaces.get(m.peer).ids),
    })),
  };
}
