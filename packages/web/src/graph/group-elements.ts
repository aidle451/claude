// ピアグループと所属の線の要素（docs/design/ui/graph-style.md §2.1）。
// 人のノード・つながりの線（toGraphElements）は Sprint 1 のまま変えず、この関数の結果を足して Cytoscape.js に渡す。
// グループのノードは hop を持たない（輪の位置・concentric の値・輪の楕円の計算の対象にしない。PG-6-20）
import type { NetworkGroup, NetworkGroupConnection, NetworkGroupGroupConnection, NetworkMembership } from '@scb/shared';
import { type GraphElements, frontZ } from './elements';
import { type GroupPlacement, groupPositions } from './group-layout';
import type { GraphScale } from './scale';
import { edgeWidth, groupSize } from './size';

export type GroupNodeData = {
  id: string;
  name: string;
  label: string;
  /** 「ピアグループ」の印（スタイルの node[?isGroup]） */
  isGroup: true;
  memberCount: number;
  /** 多さ（接続の数。Sprint 3）。四角の大きさ size = groupSize(degree, scale.node) の元（graph-style.md §10.1.1） */
  degree: number;
  size: number;
  /** 重なり順。自分・中心・1次と同じ手前の帯（1400〜1960）。2次・3次の人より手前、選択中より下（§7 の「2つの帯」） */
  z: number;
  /**
   * 名前の場所を取れたか（groupPositions の段1 なら true。graph-style.md §14.2 の 6）。
   * 名前を隠すのには使わず、名前の間引きの段5 の中の順（場所を取ったグループを先）に使う（§13.4）
   */
  labelRoom: boolean;
};

export type MembershipEdgeData = {
  id: string;
  source: string;
  target: string;
  /** 「所属の線」の印（スタイルの edge[?isMembership]） */
  isMembership: true;
  strength: number;
  width: number;
};

/** ピアとピアグループの接続の線（Sprint 3。graph-style.md §10.2） */
export type GroupConnectionEdgeData = {
  id: string;
  source: string;
  target: string;
  isGroupConnection: true;
  /** 線の種類の印は1つだけ（ほかの印は持たない。種類をまたいで読めるよう型に置く） */
  isMembership?: undefined;
  strength: number;
  width: number;
};

/** ピアグループどうしの接続の線（Sprint 3） */
export type GroupGroupConnectionEdgeData = {
  id: string;
  source: string;
  target: string;
  isGroupGroupConnection: true;
  isMembership?: undefined;
  strength: number;
  width: number;
};

export type GroupElements = {
  nodes: { group: 'nodes'; data: GroupNodeData; position: { x: number; y: number } }[];
  edges: { group: 'edges'; data: MembershipEdgeData | GroupConnectionEdgeData | GroupGroupConnectionEdgeData }[];
};

/** つながりの線の id（`${source}__${target}`）とぶつからない所属の線の id */
export function membershipEdgeId(group: string, peer: string): string {
  return `m__${group}__${peer}`;
}

type GroupNetwork = {
  groups: readonly Pick<NetworkGroup, 'id' | 'name' | 'memberCount' | 'degree'>[];
  memberships: readonly NetworkMembership[];
  /** Sprint 2 の形（接続の配列が無い）でも使えるよう省略できる */
  groupConnections?: readonly NetworkGroupConnection[];
  groupGroupConnections?: readonly NetworkGroupGroupConnection[];
};

/** 同心円のグループの要素（置き場所は groupPositions。graph-style.md §14・§17） */
export function toGroupElements(
  network: GroupNetwork,
  persons: GraphElements['nodes'],
  scale: GraphScale,
  canvas: { width: number; height: number },
): GroupElements {
  if (network.groups.length === 0) return { nodes: [], edges: [] };
  const positions = groupPositions(
    network.groups,
    // 目標はメンバーと接続しているピアの位置の平均（graph-style.md §10.3。グループどうしの接続は入れない）
    [...network.memberships, ...(network.groupConnections ?? [])],
    persons.map((p) => ({
      id: p.data.id,
      hop: p.data.hop,
      x: p.position.x,
      y: p.position.y,
      size: p.data.size,
      label: p.data.label,
      degree: p.data.degree,
    })),
    scale,
    canvas,
    // 最初の表示で先に置かれる名前（自分・中心・1次）を避けるため（graph-style.md §14.2 の 2）
    {
      selfId: persons.find((p) => p.data.isSelf)?.data.id ?? '',
      centerId: persons.find((p) => p.data.isCenter)?.data.id ?? '',
    },
  );
  return groupElementsAt(network, scale, positions);
}

/**
 * 置き場所を渡してグループの要素を作る。ネットワーク表示で図を作る時は groupPositions を呼ばずに空の置き場所を渡し、
 * 位置・z・labelRoom は呼ぶ側がネットワークの値で上書きする（graph-style.md §18.5 の (b)。Sprint 7 T7-1-05）。
 * 置き場所の無いグループは (0, 0)・labelRoom false にする
 */
export function groupElementsAt(
  network: GroupNetwork,
  scale: GraphScale,
  positions: ReadonlyMap<string, GroupPlacement>,
): GroupElements {
  if (network.groups.length === 0) return { nodes: [], edges: [] };
  const connections = network.groupConnections ?? [];
  const groupGroup = network.groupGroupConnections ?? [];
  const nodes = network.groups.map((g) => {
    const placed = positions.get(g.id) ?? { x: 0, y: 0, labelRoom: false };
    const position = { x: placed.x, y: placed.y };
    return {
      group: 'nodes' as const,
      data: {
        id: g.id,
        name: g.name,
        label: g.name,
        isGroup: true as const,
        memberCount: g.memberCount,
        degree: g.degree,
        size: groupSize(g.degree, scale.node),
        z: frontZ(position.y),
        labelRoom: placed.labelRoom,
      },
      position,
    };
  });
  const memberEdges = network.memberships.map((m) => ({
    group: 'edges' as const,
    data: {
      id: membershipEdgeId(m.group, m.peer),
      source: m.group,
      target: m.peer,
      isMembership: true as const,
      strength: m.strength,
      width: edgeWidth(m.strength, scale.node),
    },
  }));
  const connectionEdges = connections.map((c) => ({
    group: 'edges' as const,
    data: {
      id: `gc__${c.group}__${c.peer}`,
      source: c.group,
      target: c.peer,
      isGroupConnection: true as const,
      strength: c.strength,
      width: edgeWidth(c.strength, scale.node),
    },
  }));
  const groupGroupEdges = groupGroup.map((c) => ({
    group: 'edges' as const,
    data: {
      id: `gg__${c.source}__${c.target}`,
      source: c.source,
      target: c.target,
      isGroupGroupConnection: true as const,
      strength: c.strength,
      width: edgeWidth(c.strength, scale.node),
    },
  }));
  return { nodes, edges: [...memberEdges, ...connectionEdges, ...groupGroupEdges] };
}
