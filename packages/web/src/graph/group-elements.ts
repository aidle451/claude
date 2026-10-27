// ピアグループと所属の線の要素（docs/design/ui/graph-style.md §2.1）。
// 人のノード・つながりの線（toGraphElements）は Sprint 1 のまま変えず、この関数の結果を足して Cytoscape.js に渡す。
// グループのノードは hop を持たない（輪の位置・concentric の値・輪の楕円の計算の対象にしない。PG-6-20）
import type { NetworkGroup, NetworkMembership } from '@scb/shared';
import { type GraphElements, PERSON_Z_BASE } from './elements';
import { groupPositions } from './group-layout';
import type { GraphScale } from './scale';
import { edgeWidth, nodeSize } from './size';

export type GroupNodeData = {
  id: string;
  name: string;
  label: string;
  /** 「ピアグループ」の印（スタイルの node[?isGroup]） */
  isGroup: true;
  memberCount: number;
  size: number;
  /** 重なり順。人と同じ帯（620〜1380）に収め、線より上・選択中より下に描く（§7） */
  z: number;
  /**
   * 名前の場所を取れたか（groupPositions の結果のまま。graph-style.md §4.6.3）。
   * false のグループは選んでいない時に名前を出さない（applyLabelVisibility。§6.2）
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

export type GroupElements = {
  nodes: { group: 'nodes'; data: GroupNodeData; position: { x: number; y: number } }[];
  edges: { group: 'edges'; data: MembershipEdgeData }[];
};

/** 人の z の帯（y が ±380 以内なので 620〜1380）。グループもこの中に収める */
const Z_MIN = 620;
const Z_MAX = 1380;

/** つながりの線の id（`${source}__${target}`）とぶつからない所属の線の id */
export function membershipEdgeId(group: string, peer: string): string {
  return `m__${group}__${peer}`;
}

export function toGroupElements(
  network: {
    groups: readonly Pick<NetworkGroup, 'id' | 'name' | 'memberCount'>[];
    memberships: readonly NetworkMembership[];
  },
  persons: GraphElements['nodes'],
  scale: GraphScale,
  canvas: { width: number; height: number },
): GroupElements {
  if (network.groups.length === 0) return { nodes: [], edges: [] };
  const positions = groupPositions(
    network.groups,
    network.memberships,
    persons.map((p) => ({
      id: p.data.id,
      hop: p.data.hop,
      x: p.position.x,
      y: p.position.y,
      size: p.data.size,
      label: p.data.label,
    })),
    scale,
    canvas,
  );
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
        size: nodeSize(g.memberCount, false, scale.node),
        z: Math.min(Z_MAX, Math.max(Z_MIN, PERSON_Z_BASE - Math.round(position.y))),
        labelRoom: placed.labelRoom,
      },
      position,
    };
  });
  const edges = network.memberships.map((m) => ({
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
  return { nodes, edges };
}
