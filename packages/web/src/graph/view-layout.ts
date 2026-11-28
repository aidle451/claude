// 図の表示（同心円・ネットワーク）ごとの点の位置・重なり順 z・グループの labelRoom（graph-style.md §18.1・§18.3・§18.4・§7）。
// 切り替えは図を作り直さず、ここで作った値を今ある点に当てるだけにする（要素の数・選択・候補・注目の線のクラスを変えない）
import type { Network } from '@scb/shared';
import { Z_BANDS, isFrontPerson } from './elements';
import type { NetPoint } from './network-layout';
import type { GraphScale } from './scale';
import { GRAPH_TOKENS } from './tokens';

/** 図の表示の種類（graph.md §11。画面を開いている間だけ覚える） */
export type GraphView = 'concentric' | 'network';

/** 1つの点の表示ごとに替わる値。labelRoom はグループだけが持つ */
export type NodeLayout = { x: number; y: number; z: number; labelRoom?: boolean };

/** z を作る点（y は配置の関数の出力の y。キャンバスに合わせる前） */
type ZPoint = { id: string; y: number; front: boolean };

/**
 * ネットワーク表示の z（graph-style.md §7 の「ネットワーク表示の z」）。帯ごとに、その帯の点の y の最小〜最大を帯の幅に比例で縮める。
 * いちばん上の点が帯の上の端、いちばん下の点が下の端。帯の点が1つか y がすべて同じなら帯の真ん中。
 * キャンバスに合わせた後の y で計算すると、丸めの境目で z が 1 違い「キャンバスの大きさで z が変わらない」（S2-3-12）が崩れるので、
 * 合わせる前の y を受け取る
 */
export function networkZ(points: readonly ZPoint[]): Map<string, number> {
  const z = new Map<string, number>();
  for (const band of ['back', 'front'] as const) {
    const members = points.filter((p) => p.front === (band === 'front'));
    if (members.length === 0) continue;
    const { top, bottom } = Z_BANDS[band];
    let ymin = Infinity;
    let ymax = -Infinity;
    for (const p of members) {
      ymin = Math.min(ymin, p.y);
      ymax = Math.max(ymax, p.y);
    }
    for (const p of members) {
      z.set(p.id, ymax > ymin ? top - Math.round(((p.y - ymin) * (top - bottom)) / (ymax - ymin)) : (top + bottom) / 2);
    }
  }
  return z;
}

/**
 * ネットワーク表示の各点の位置・z・labelRoom（graph-style.md §18.3・§18.4・§18.6）。
 * 位置は配置の出力に、同心円と同じ縮尺（ringX・ringY）と、3周目の楕円に収める倍率 f = 380 ÷ max(380, 出力の最大) をかける。
 * 正の倍率をかけるだけなので上下・左右の順は変わらない。グループの labelRoom はすべて false（同心円の名前の場所取りを使わない）
 */
export function networkLayout(
  network: Pick<Network, 'center' | 'nodes' | 'groups'>,
  positions: ReadonlyMap<string, NetPoint>,
  selfId: string,
  scale: GraphScale,
): Map<string, NodeLayout> {
  const r3 = GRAPH_TOKENS.ring3;
  let radius = 0;
  for (const p of positions.values()) radius = Math.max(radius, Math.sqrt(p.x * p.x + p.y * p.y));
  const f = r3 / Math.max(r3, radius);
  const at = (id: string): NetPoint => positions.get(id) ?? { x: 0, y: 0 };
  const z = networkZ([
    ...network.nodes.map((n) => ({
      id: n.id,
      y: at(n.id).y,
      front: isFrontPerson(n.hop, n.id === selfId, n.id === network.center),
    })),
    ...network.groups.map((g) => ({ id: g.id, y: at(g.id).y, front: true })),
  ]);
  const out = new Map<string, NodeLayout>();
  const place = (id: string, group: boolean) => {
    const p = at(id);
    const layout: NodeLayout = { x: p.x * scale.ringX * f, y: p.y * scale.ringY * f, z: z.get(id) ?? 0 };
    if (group) layout.labelRoom = false;
    out.set(id, layout);
  };
  for (const n of network.nodes) place(n.id, false);
  for (const g of network.groups) place(g.id, true);
  return out;
}
