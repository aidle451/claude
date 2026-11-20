// network の応答から Cytoscape.js の要素を作る（docs/design/ui/graph-style.md §2）
import type { Network, NetworkEdge, NetworkNode } from '@scb/shared';
import { type Hop, ringPositions } from './layout';
import type { GraphScale } from './scale';
import { edgeWidth, nodeSize } from './size';
import { GRAPH_TOKENS } from './tokens';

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

/** 2次・3次の人の重なり順の基準（奥の帯）。y = 0 がこの値になり、y が ±380 以内なので 620〜1380 に収まる */
export const PERSON_Z_BASE = 1000;

/** 手前の帯（自分・中心・1次の人とピアグループ）の基準・縮める割合・端（graph-style.md §7 の「2つの帯」） */
const FRONT_Z_BASE = 1680;
const FRONT_Z_RATE = 0.7;
const FRONT_Z_MIN = 1400;
const FRONT_Z_MAX = 1960;

/**
 * 2つの帯の上の端・下の端（graph-style.md §7）。奥の帯は 2次・3次の人（y が ±ring3 の内側で PERSON_Z_BASE − y）、
 * 手前の帯は自分・中心・1次の人とピアグループ。ネットワーク表示の z（§7 の「ネットワーク表示の z」）はこの幅に比例で縮める
 */
export const Z_BANDS = {
  // 奥の帯の式（PERSON_Z_BASE − y）と3周目の半径から作る（どちらかを変えた時に帯の幅だけ古い値で残らないように）
  back: { top: PERSON_Z_BASE + GRAPH_TOKENS.ring3, bottom: PERSON_Z_BASE - GRAPH_TOKENS.ring3 },
  front: { top: FRONT_Z_MAX, bottom: FRONT_Z_MIN },
} as const;

/** 手前の帯に描く人か（自分・中心・1次）。2次・3次の人は奥の帯（§7 の「2つの帯」） */
export function isFrontPerson(hop: number, isSelf: boolean, isCenter: boolean): boolean {
  return isSelf || isCenter || hop <= 1;
}

/**
 * 手前の帯の重なり順。1次とグループの名前は 2次・3次の円の上に重ねて出すことがあるので（§13.4 の段4・段5）、
 * 2次・3次の人より後に描く。帯の中は上にある物ほど手前。帯の外（3周目の外のグループ）は端にそろえる
 */
export function frontZ(y: number): number {
  return Math.min(FRONT_Z_MAX, Math.max(FRONT_Z_MIN, FRONT_Z_BASE - Math.round(FRONT_Z_RATE * y)));
}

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
        // 自分・中心・1次は手前の帯、2次・3次は奥の帯（hop と位置だけで決め、候補・選択では変えない）
        z: isFrontPerson(n.hop, isSelf, isCenter) ? frontZ(position.y) : PERSON_Z_BASE - Math.round(position.y),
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
