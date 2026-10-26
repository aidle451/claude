// ノードの大きさ（多さ）と線の太さ（強さ）（docs/design/ui/graph-style.md §3）
import { GRAPH_TOKENS } from './tokens';

/** 直径。中心は固定の最大、それ以外は degree に比例（cap 以上は最大）。縮尺 nodeScale をかける */
export function nodeSize(degree: number, isCenter: boolean, nodeScale: number): number {
  const t = GRAPH_TOKENS;
  if (isCenter) return t.nodeCenter * nodeScale;
  const ratio = Math.min(Math.max(degree, 0), t.degreeCap) / t.degreeCap;
  return (t.nodeMin + (t.nodeMax - t.nodeMin) * ratio) * nodeScale;
}

/** 線の太さ。最小は縮尺をかけない（似ている度 0 でも必ず 1px で見えるように） */
export function edgeWidth(strength: number, nodeScale: number): number {
  const t = GRAPH_TOKENS;
  const s = Math.min(Math.max(strength, 0), 1);
  return t.edgeMin + (t.edgeMax - t.edgeMin) * s * nodeScale;
}
