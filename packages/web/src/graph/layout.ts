// 同心円（横長の楕円）の配置（docs/design/ui/graph-style.md §4.1〜§4.3）。
// concentric レイアウトは空の段を詰めてしまうため、位置を純関数で決めて preset レイアウトで置く
import type { GraphScale } from './scale';
import { GRAPH_TOKENS } from './tokens';

export type Hop = 0 | 1 | 2 | 3;

/** hop → 縮尺 1 の時の半径 */
export const RING_RADIUS = [0, GRAPH_TOKENS.ring1, GRAPH_TOKENS.ring2, GRAPH_TOKENS.ring3] as const;

export function ringRadius(hop: Hop, ringScale = 1): number {
  return RING_RADIUS[hop] * ringScale;
}

/** concentric の値（大きいほど内側）。表示には使わないが、受入条件 S1-2-22 の値として置く */
export function ringLevel(hop: Hop): number {
  return 3 - hop;
}

function toHop(hop: number): Hop {
  return Math.min(Math.max(Math.trunc(hop), 0), 3) as Hop;
}

/**
 * 各ノードの位置。hop k の人を nodes の順に、横の半径 ringRadius(k, ringX)・縦の半径 ringRadius(k, ringY) の
 * 楕円の上へ角度を等間隔にして置く（周の長さで等間隔にはしない。上下は横に広く、左右は縦に詰まり、横書きの名前に合う）。
 * 1人目は真上。2周目だけ半分ずらし、1周目・3周目との線の重なりを減らす
 */
export function ringPositions(
  nodes: readonly { id: string; hop: number }[],
  ringX = 1,
  ringY = ringX,
): Map<string, { x: number; y: number }> {
  const byHop = new Map<Hop, string[]>();
  for (const n of nodes) {
    const hop = toHop(n.hop);
    const list = byHop.get(hop) ?? [];
    list.push(n.id);
    byHop.set(hop, list);
  }
  const positions = new Map<string, { x: number; y: number }>();
  for (const [hop, ids] of byHop) {
    const rx = ringRadius(hop, ringX);
    const ry = ringRadius(hop, ringY);
    const count = ids.length;
    ids.forEach((id, i) => {
      if (hop === 0) {
        positions.set(id, { x: 0, y: 0 });
        return;
      }
      const offset = hop === 2 ? 180 / count : 0;
      const deg = -90 + (360 * i) / count + offset;
      const rad = (deg * Math.PI) / 180;
      positions.set(id, { x: rx * Math.cos(rad), y: ry * Math.sin(rad) });
    });
  }
  return positions;
}

export type RingGuideElement = {
  group: 'nodes';
  /** w・h は楕円の幅と高さ（スタイルの data(w)・data(h) で使う） */
  data: { id: string; w: number; h: number };
  position: { x: number; y: number };
  classes: string;
};

/** 輪の目安（1〜3周目の破線の楕円）。中身が空の輪も描き、輪の位置で何次かが分かるようにする */
export function ringGuideElements(scale: GraphScale): RingGuideElement[] {
  return ([1, 2, 3] as const).map((k) => ({
    group: 'nodes',
    data: { id: `ring-guide-${k}`, w: 2 * ringRadius(k, scale.ringX), h: 2 * ringRadius(k, scale.ringY) },
    position: { x: 0, y: 0 },
    classes: 'ring-guide',
  }));
}
