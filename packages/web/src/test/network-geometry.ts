// ネットワーク表示（Sprint 6。S2-3）のテストで、配置の出力を実装と別に数え直す道具。
// 組ごとの間隔 g(i, j)（graph-style.md §18.2 の手順 6）、キャンバスへの合わせ方（§18.3）、ネットワーク表示の z（§7）、
// 本体の大きさ（S2-3-18）を、仕様の式のとおりにテストの側で計算する。数の値は GRAPH_TOKENS から読み、テストに直書きしない（S2-3-87）
import type { Network } from '@scb/shared';
import { type GraphScale, graphScale, viewportFor } from '../graph/scale';
import { groupSize, nodeSize } from '../graph/size';
import { GRAPH_TOKENS } from '../graph/tokens';

export type XY = { x: number; y: number };

/** GRAPH_TOKENS の数の値（Sprint 6 で足す net* が無い時は、どれが無いかが分かる文で落とす） */
export function tok(name: string): number {
  const v = (GRAPH_TOKENS as unknown as Record<string, unknown>)[name];
  if (typeof v !== 'number') throw new Error(`GRAPH_TOKENS.${name} がありません（graph-style.md §18.8）`);
  return v;
}

export type Body = {
  id: string;
  isCenter: boolean;
  isGroup: boolean;
  degree: number;
  hop: number | null;
  isSelf?: boolean;
};

/** 応答の点（人とグループ）の一覧 */
export function bodiesOf(net: Network): Body[] {
  return [
    ...net.nodes.map((n) => ({
      id: n.id,
      isCenter: n.id === net.center,
      isGroup: false,
      degree: n.degree,
      hop: n.hop,
    })),
    ...net.groups.map((g) => ({ id: g.id, isCenter: false, isGroup: true, degree: g.degree, hop: null })),
  ];
}

/** g(i, j) の b: 人は円の直径（中心は --graph-node-center）、グループは四角の一辺 × √2（対角線）。どちらも縮尺 1 */
export function gapDiameter(b: Body): number {
  return b.isGroup ? groupSize(b.degree, 1) * Math.SQRT2 : nodeSize(b.degree, b.isCenter, 1);
}

/** 組ごとの最小の間隔 g(i, j) = max(G, V × (b_i + b_j) ÷ 2 × N_MIN ÷ S_MIN)（graph-style.md §18.2 の手順 6） */
export function pairGap(a: Body, b: Body): number {
  const G = tok('netMinGap');
  const V = tok('netOverflowMax');
  return Math.max(G, (((V * (gapDiameter(a) + gapDiameter(b))) / 2) * tok('nodeScaleMin')) / tok('scaleMin'));
}

export function dist(a: XY, b: XY): number {
  return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
}

export function norm(a: XY): number {
  return Math.sqrt(a.x * a.x + a.y * a.y);
}

/** 点の集まりの重心 */
export function centroid(points: readonly XY[]): XY {
  const n = points.length;
  return { x: points.reduce((s, p) => s + p.x, 0) / n, y: points.reduce((s, p) => s + p.y, 0) / n };
}

/** 配置の出力の中心からの距離の最大 */
export function maxRadius(out: ReadonlyMap<string, XY>): number {
  let r = 0;
  for (const p of out.values()) r = Math.max(r, norm(p));
  return r;
}

export type Fitted = { scale: GraphScale; f: number; pos: Map<string, XY>; zoom: number; pan: XY };

/** キャンバスへの合わせ方（graph-style.md §18.3）: f = 380 ÷ max(380, 出力の最大)、x' = x × ringX × f、y' = y × ringY × f */
export function fitToCanvas(out: ReadonlyMap<string, XY>, width: number, height: number): Fitted {
  const scale = graphScale(width, height);
  const r3 = tok('ring3');
  const f = r3 / Math.max(r3, maxRadius(out));
  const pos = new Map<string, XY>();
  for (const [id, p] of out) pos.set(id, { x: p.x * scale.ringX * f, y: p.y * scale.ringY * f });
  const vp = viewportFor(width, height, scale);
  return { scale, f, pos, zoom: vp.zoom, pan: vp.pan };
}

/** 帯（graph-style.md §7 の「2つの帯」）: 奥 = 2次・3次の人（自分・中心でない）、手前 = 自分・中心・1次の人とピアグループ */
export function bandOf(b: Body, selfId: string): 'back' | 'front' {
  if (b.isGroup || b.isCenter || b.id === selfId) return 'front';
  return b.hop !== null && b.hop >= 2 ? 'back' : 'front';
}

/** ネットワーク表示の z（graph-style.md §7 の「ネットワーク表示の z」の式。y は配置の出力の y） */
export function expectedNetworkZ(net: Network, out: ReadonlyMap<string, XY>, selfId: string): Map<string, number> {
  const bands = { back: { top: 1380, bottom: 620 }, front: { top: 1960, bottom: 1400 } } as const;
  const z = new Map<string, number>();
  for (const band of ['back', 'front'] as const) {
    const members = bodiesOf(net).filter((b) => bandOf(b, selfId) === band);
    if (members.length === 0) continue;
    const ys = members.map((b) => out.get(b.id)!.y);
    const ymin = Math.min(...ys);
    const ymax = Math.max(...ys);
    const { top, bottom } = bands[band];
    for (const b of members) {
      const y = out.get(b.id)!.y;
      z.set(b.id, ymax > ymin ? top - Math.round(((y - ymin) * (top - bottom)) / (ymax - ymin)) : (top + bottom) / 2);
    }
  }
  return z;
}

/** 画面での本体: 人は円（直径 = nodeSize × 縮尺）、グループは四角（一辺 = groupSize × 縮尺）。描く大きさ（S2-3-18。対角線ではない） */
export type ScreenBody = { id: string; x: number; y: number; isCenter: boolean; isGroup: boolean; size: number };

export function screenBodies(net: Network, fitted: Fitted): ScreenBody[] {
  return bodiesOf(net).map((b) => {
    const p = fitted.pos.get(b.id)!;
    const size = b.isGroup ? groupSize(b.degree, fitted.scale.node) : nodeSize(b.degree, b.isCenter, fitted.scale.node);
    return {
      id: b.id,
      x: p.x * fitted.zoom + fitted.pan.x,
      y: p.y * fitted.zoom + fitted.pan.y,
      isCenter: b.isCenter,
      isGroup: b.isGroup,
      size: size * fitted.zoom,
    };
  });
}

/** 2つの本体の重なりの深さ（px。0 以下なら重ならない）。円と円・円と四角・四角と四角（四角は軸にそろう） */
export function bodyOverlap(a: ScreenBody, b: ScreenBody): number {
  if (!a.isGroup && !b.isGroup) return a.size / 2 + b.size / 2 - Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
  if (a.isGroup && b.isGroup) {
    const h = (a.size + b.size) / 2;
    return Math.min(h - Math.abs(a.x - b.x), h - Math.abs(a.y - b.y));
  }
  const [c, s] = a.isGroup ? [b, a] : [a, b];
  const half = s.size / 2;
  const nx = Math.max(s.x - half, Math.min(c.x, s.x + half));
  const ny = Math.max(s.y - half, Math.min(c.y, s.y + half));
  return c.size / 2 - Math.sqrt((c.x - nx) ** 2 + (c.y - ny) ** 2);
}
