// 図を作る時の要素と、表示（同心円・ネットワーク）ごとの位置・z・labelRoom（graph-style.md §18.1・§18.5）。
// 要素の data は表示によらず同じ（S2-3-23）なので、人の要素はいつも同心円で作り、ネットワーク表示なら位置・z・labelRoom だけを替える。
// 同心円のグループの置き場所（groupPositions）は重いので、ネットワーク表示で図を作る時は呼ばず、同心円に切り替えた時に
// 初めて作って覚える（§18.5 の (b)。Sprint 7 T7-1-05）。作る値は図を作った時の応答・縮尺・キャンバスの大きさで決める（T7-1-06）
import type { Network } from '@scb/shared';
import type { ElementDefinition } from 'cytoscape';
import { toGraphElements } from '../../graph/elements';
import { groupElementsAt, toGroupElements } from '../../graph/group-elements';
import { ringGuideElements } from '../../graph/layout';
import { type NetPoint, networkPositions } from '../../graph/network-layout';
import type { GraphScale } from '../../graph/scale';
import { type GraphView, type NodeLayout, networkLayout } from '../../graph/view-layout';

/**
 * ネットワーク表示の配置（応答ごとに1回。network.md §13.3 の 7）。同じ応答の物なら計算し直さない。
 * 応答が替わった時（取り直し・中心の切り替え）は新しい応答で計算し、前の位置は使わない
 */
const NETWORK_POSITIONS = new WeakMap<Network, Map<string, NetPoint>>();

function cachedNetworkPositions(network: Network): Map<string, NetPoint> {
  let positions = NETWORK_POSITIONS.get(network);
  if (positions === undefined) {
    positions = networkPositions(network);
    NETWORK_POSITIONS.set(network, positions);
  }
  return positions;
}

/** ネットワーク表示の各点の位置・z・labelRoom（配置は応答ごとに覚えたものを使う） */
export function networkLayoutOf(network: Network, selfId: string, scale: GraphScale): Map<string, NodeLayout> {
  return networkLayout(network, cachedNetworkPositions(network), selfId, scale);
}

type NodeDefinition = { data: { id: string; z: number }; position: { x: number; y: number } };
type GroupNodeDefinition = NodeDefinition & { data: { labelRoom: boolean } };

/** 要素の定義に表示ごとの値（位置・z・labelRoom）を当てた写し */
function withLayout<T extends NodeDefinition>(node: T, layout: ReadonlyMap<string, NodeLayout>): T {
  const l = layout.get(node.data.id);
  if (!l) return node;
  const data = { ...node.data, z: l.z, ...(l.labelRoom === undefined ? {} : { labelRoom: l.labelRoom }) };
  return { ...node, data, position: { x: l.x, y: l.y } };
}

/** 同心円の位置・z・labelRoom の表（ネットワークから同心円に戻す時に当てる） */
function concentricLayoutOf(
  persons: readonly NodeDefinition[],
  groups: readonly GroupNodeDefinition[],
): Map<string, NodeLayout> {
  return new Map<string, NodeLayout>([
    ...persons.map((n) => [n.data.id, { ...n.position, z: n.data.z }] as const),
    ...groups.map((n) => [n.data.id, { ...n.position, z: n.data.z, labelRoom: n.data.labelRoom }] as const),
  ]);
}

export type DrawnElements = {
  /** Cytoscape.js に入れる要素（輪の目安は同心円の時だけ） */
  elements: ElementDefinition[];
  /** 同心円の位置・z・labelRoom。ネットワーク表示で作った図では、初めて呼んだ時に作って覚える */
  concentric: () => ReadonlyMap<string, NodeLayout>;
};

/** 図を作る時の要素を、選ばれている表示で作る */
export function drawnElements(
  network: Network,
  selfId: string,
  scale: GraphScale,
  canvas: { width: number; height: number },
  view: GraphView,
): DrawnElements {
  const el = toGraphElements(network, selfId, scale);
  if (view === 'concentric') {
    // ピアグループは人の位置と名前を避けて置くので、人の要素を作った後に作る（graph-style.md §2.1・§14）
    const groups = toGroupElements(network, el.nodes, scale, canvas);
    const layout = concentricLayoutOf(el.nodes, groups.nodes);
    return {
      elements: [...ringGuideElements(scale), ...el.nodes, ...el.edges, ...groups.nodes, ...groups.edges],
      concentric: () => layout,
    };
  }
  const netLayout = networkLayoutOf(network, selfId, scale);
  // 置き場所を渡さずに作り、位置・z・labelRoom はネットワークの値で上書きする（groupPositions を呼ばない）
  const groups = groupElementsAt(network, scale, new Map());
  let layout: Map<string, NodeLayout> | null = null;
  return {
    // 輪の目安はネットワーク表示では作らない（§18.5）
    elements: [
      ...el.nodes.map((n) => withLayout(n, netLayout)),
      ...el.edges,
      ...groups.nodes.map((n) => withLayout(n, netLayout)),
      ...groups.edges,
    ],
    concentric: () =>
      (layout ??= concentricLayoutOf(el.nodes, toGroupElements(network, el.nodes, scale, canvas).nodes)),
  };
}
