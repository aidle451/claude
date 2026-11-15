// 詳細シートに隠れた点を見える所へずらす量（graph-style.md §15.6。mobile.md §5.4。S4-1-26）。
// 描画なしで確かめられるよう純関数にする。拡大率は変えず、pan に足す量だけを返す

export type RevealPoint = { x: number; y: number };
export type RevealRect = { top: number; bottom: number; left: number; right: number };

/**
 * 1つの軸で、[lo, hi] の区間（点の範囲）を枠 [min, max] に入れる一番少ない量。
 * 区間が枠より長い時は呼ばない（呼ぶ側で、入る大きさかを先に見る）
 */
function shiftInto(lo: number, hi: number, min: number, max: number): number {
  if (lo < min) return min - lo;
  if (hi > max) return max - hi;
  return 0;
}

/**
 * first（選んでいる点）と second（中心。無ければ null）を、visible を margin だけ内側に縮めた枠に入れる量。
 * 1. 枠の高さか幅が 0 以下なら null（ずらさない。点をキャンバスの外へ動かさない）
 * 2. 2つを囲む箱が枠に入る大きさなら、両方が入る一番少ない量
 * 3. 入らない大きさなら、first だけが入る一番少ない量
 * どれも真ん中には寄せない（今見えている図をなるべく動かさない）。枠の端の上は「入っている」とみなす
 */
export function revealPan(
  first: RevealPoint,
  second: RevealPoint | null,
  visible: RevealRect,
  margin: number,
): { dx: number; dy: number } | null {
  const left = visible.left + margin;
  const right = visible.right - margin;
  const top = visible.top + margin;
  const bottom = visible.bottom - margin;
  if (right - left <= 0 || bottom - top <= 0) return null;
  const points = second === null ? [first] : [first, second];
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const boxFits =
    Math.max(...xs) - Math.min(...xs) <= right - left && Math.max(...ys) - Math.min(...ys) <= bottom - top;
  if (boxFits) {
    return {
      dx: shiftInto(Math.min(...xs), Math.max(...xs), left, right),
      dy: shiftInto(Math.min(...ys), Math.max(...ys), top, bottom),
    };
  }
  return { dx: shiftInto(first.x, first.x, left, right), dy: shiftInto(first.y, first.y, top, bottom) };
}
