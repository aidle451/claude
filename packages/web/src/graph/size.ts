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

/**
 * ピアグループの四角の一辺（graph-style.md §10.1.1）。多さ（接続の数）を平方根で写す。
 * 置き場所の計算（group-layout）と要素（group-elements）が同じ式を使うよう、ここ1か所に置く（§10.6.1）
 */
export function groupSize(degree: number, nodeScale: number): number {
  const t = GRAPH_TOKENS;
  // 負・NaN は 0 と同じに扱う（API の値が壊れていても四角を出す）
  const d = Number.isFinite(degree) && degree > 0 ? Math.min(degree, t.groupDegreeCap) : 0;
  return (t.groupMin + (t.groupMax - t.groupMin) * Math.sqrt(d / t.groupDegreeCap)) * nodeScale;
}
