// キャンバスの大きさに合わせる縮尺（docs/design/ui/graph-style.md §4.4）。
// cy.fit() で縮めると名前の幅で拡大率が変わり、ふつうの画面で名前が隠れるため、縮尺を自前で決めて拡大率を 1 に保つ。
// 名前は横書きで横に長いので、輪は横長の楕円にする（横の縮尺 ringX ≥ 縦の縮尺 ringY。サイクル1 不具合2の修正）
import { GRAPH_TOKENS } from './tokens';

/** ringX: 輪の横の縮尺、ringY: 輪の縦の縮尺、node: 円・線の縮尺、zoom: 最初の表示の拡大率 */
export type GraphScale = { ringX: number; ringY: number; node: number; zoom: number };

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export function graphScale(width: number, height: number): GraphScale {
  const t = GRAPH_TOKENS;
  // jsdom などで大きさが取れない時は、いちばん小さい縮尺にしておく（§4.4）
  if (width <= 0 || height <= 0) return { ringX: t.scaleMin, ringY: t.scaleMin, node: t.nodeScaleMin, zoom: 1 };
  const halfY = Math.min(width, height) / 2 - t.fitPadding;
  const halfX = width / 2 - t.fitPadding;
  const ringY = clamp((halfY - t.outerMargin) / t.ring3, t.scaleMin, 1);
  // 横の下限を縦の縮尺にし、縦長の楕円にはしない（幅 ≤ 高さのキャンバスでは円）
  const ringX = clamp((halfX - t.outerMargin) / t.ring3, ringY, 1);
  const node = Math.max(ringY, t.nodeScaleMin);
  // 横は ringX の決め方から必ず収まるので、拡大率は縦だけで決める
  const zoom = Math.min(1, halfY / (t.ring3 * ringY + t.outerMargin));
  return { ringX, ringY, node, zoom };
}

/** 原点（中心の人）をキャンバスの真ん中に置く表示。最初の表示と「全体を表示」で使う */
export function viewportFor(
  width: number,
  height: number,
  scale: GraphScale,
): { zoom: number; pan: { x: number; y: number } } {
  return { zoom: scale.zoom, pan: { x: width / 2, y: height / 2 } };
}

/**
 * 今の図を作った時の縮尺と新しい縮尺の差が、作り直さずに大きさだけ合わせてよい範囲か（graph-style.md §15.3）。
 * 横・縦の縮尺と拡大率の差がどれも --graph-rescale-threshold 以下なら true
 */
export function closeScale(a: GraphScale, b: GraphScale, threshold = GRAPH_TOKENS.rescaleThreshold): boolean {
  return (
    Math.abs(a.ringX - b.ringX) <= threshold &&
    Math.abs(a.ringY - b.ringY) <= threshold &&
    Math.abs(a.zoom - b.zoom) <= threshold
  );
}

/** 2つの縮尺がまったく同じか（「全体を表示」で作り直すかの判定。§15.3） */
export function sameScale(a: GraphScale, b: GraphScale): boolean {
  return a.ringX === b.ringX && a.ringY === b.ringY && a.node === b.node && a.zoom === b.zoom;
}
