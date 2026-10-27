// network の応答から Cytoscape.js の要素を作る（docs/design/ui/graph-style.md §2）
import type { Network, NetworkEdge, NetworkNode } from '@scb/shared';
import { type Hop, ringPositions } from './layout';
import type { GraphScale } from './scale';
import { edgeWidth, nodeSize } from './size';

export type GraphNodeData = {
  id: string;
  name: string;
  /** 画面に出す名前。自分は「あなた（名前）」の順にし、後ろが省かれても「あなた」が残るようにする */
  label: string;
  hop: Hop;
  degree: number;
  isSelf: boolean;
  isCenter: boolean;
  size: number;
  /** 重なり順（z-index）。上にある人ほど大きく、名前が下の人の円に隠れないようにする（graph-style.md §7） */
  z: number;
};

/** 人の重なり順の基準。中心（y = 0）がこの値になり、y が ±380 以内なので 620〜1380 に収まる */
export const PERSON_Z_BASE = 1000;

export type GraphEdgeData = {
  id: string;
  source: string;
  target: string;
  strength: number;
  width: number;
};

export type GraphElements = {
  nodes: { group: 'nodes'; data: GraphNodeData; position: { x: number; y: number } }[];
  edges: { group: 'edges'; data: GraphEdgeData }[];
};

export function selfLabel(name: string): string {
  return `あなた（${name}）`;
}

/** 要素を作るのに使う部分だけの network（インターフェースは図に出さないので受け取らない） */
export type GraphSource = Pick<Network, 'center'> & {
  nodes: readonly Pick<NetworkNode, 'id' | 'name' | 'hop' | 'degree'>[];
  edges: readonly NetworkEdge[];
};

export function toGraphElements(network: GraphSource, selfId: string, scale: GraphScale): GraphElements {
  const positions = ringPositions(network.nodes, scale.ringX, scale.ringY);
  const nodes = network.nodes.map((n) => {
    const isSelf = n.id === selfId;
    const isCenter = n.id === network.center;
    const position = positions.get(n.id) ?? { x: 0, y: 0 };
    return {
      group: 'nodes' as const,
      data: {
        id: n.id,
        name: n.name,
        label: isSelf ? selfLabel(n.name) : n.name,
        hop: n.hop as Hop,
        degree: n.degree,
        isSelf,
        isCenter,
        size: nodeSize(n.degree, isCenter, scale.node),
        z: PERSON_Z_BASE - Math.round(position.y),
      },
      position,
    };
  });
  const edges = network.edges.map((e) => ({
    group: 'edges' as const,
    data: {
      id: `${e.source}__${e.target}`,
      source: e.source,
      target: e.target,
      strength: e.strength,
      width: edgeWidth(e.strength, scale.node),
    },
  }));
  return { nodes, edges };
}
