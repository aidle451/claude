// 中心のピアのつながりのグラフを組み立てる（GET /peers/{id}/network。docs/design/network.md §6・§10・§11）
import { ERROR_CODE, type Network, type NetworkNode } from '@scb/shared';
import { similarity } from '../domain/similarity';
import { AppError } from '../errors';
import { edgesWithin, reachablePeers } from '../repo/graph';
import type { DbAccess } from '../repo/guard';
import { groupByOwner, interfacesOfGroups, interfacesOfPeers } from '../repo/interfaces';
import { groupConnectionsOf, groupGroupConnectionsWithin, groupHeads, membershipsOf } from '../repo/peer-groups';

/**
 * 問い合わせは「範囲内のピアと hop・degree」「インターフェース」「線」と、ピアグループの「所属」「接続」「名前・人数・多さ」
 * 「インターフェース」「グループどうしの線」の定数回だけ（ノードごと・線ごと・グループごとに問い合わせない。§7・§10.4・§11.2）。
 * 似ている度はアプリ側で計算する。ホップ数はピアどうしのつながりだけで数え、ピアグループもその接続も数えない（§10.1・§11.1）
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

  // 所属と接続はノードの id で絞って読み、グループの一覧はその2つから作る
  // （memberships・groupConnections の両端が必ず groups・nodes にある。§10.4・§11.2）
  const memberships = await membershipsOf(q, ids);
  const connections = await groupConnectionsOf(q, ids);
  const groupIds = [...new Set([...memberships.map((m) => m.group), ...connections.map((c) => c.group)])];
  const heads = await groupHeads(q, groupIds);
  const groupInterfaces = groupByOwner(await interfacesOfGroups(q, groupIds));
  // グループどうしの線は、両端がともに groups にあるものだけ（グループどうしの接続をたどって groups を増やさない）
  const groupPairs = await groupGroupConnectionsWithin(q, groupIds);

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
      degree: h.degree,
      interfaces: groupInterfaces.get(h.id).interfaces,
    })),
    memberships: memberships.map((m) => ({
      group: m.group,
      peer: m.peer,
      strength: similarity(groupInterfaces.get(m.group).ids, peerInterfaces.get(m.peer).ids),
    })),
    groupConnections: connections.map((c) => ({
      group: c.group,
      peer: c.peer,
      strength: similarity(groupInterfaces.get(c.group).ids, peerInterfaces.get(c.peer).ids),
    })),
    groupGroupConnections: groupPairs.map((p) => ({
      source: p.source,
      target: p.target,
      strength: similarity(groupInterfaces.get(p.source).ids, groupInterfaces.get(p.target).ids),
    })),
  };
}
