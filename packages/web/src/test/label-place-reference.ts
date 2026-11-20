// 名前の間引き（graph-style.md §13.3〜§13.5）を「全件の走査」で行う比べる用の写し（Sprint 6。T6-2）。
// T6-2 で本番の placeLabels（graph/label-place.ts）の重なりの比べ方を全件の走査から BoxIndex（graph/box-index.ts）へ替える。
// 替えた後も結果が全件の走査と同じであることを確かめるため、替える前（Sprint 5 の終わり）の placeLabels の手順をここに写して残す。
// 決まり（§13.4 の段・側・外側の点・拡大率 0.5 未満は段0 だけ）を変える時は、この写しも同じ変更で直す（T6-2 の比べる元）
// Sprint 6 C1 の動作確認の要修正1（graph-style.md §13.4 の段1 の行・§18.6.1・§13.8 (17)）で、段1・2 の側の決め方を直した:
//   上下とも点・名前にかかる時は「名前より手前に描かれる物（段0 の点と名前・先に置いた段0〜1 の名前・z が自分より大きい点）」と
//   重ならない方（下 → 上）、それも無ければ下。直す前の決まり（段0 の名前と重ならない方）は opts.legacyMustShow で残す
//   （同心円で中心の名前の側が直す前と同じことを比べるため。center-label.test.ts の (3)）
//   z の大きい点は、点の箱でなく描いた形（本体。候補は黄色の帯を含む）を名前の箱（間なし）と比べる。段0 の点は点の箱のまま
//   （2026-11-20 の決め直し。graph-style.md §18.6.1・§13.8 (17) の (h)(i)）
import type { Box } from '../graph/box-index';
import type { LabelItem, LabelSide } from '../graph/label-place';
import { labelWidth } from '../graph/label-width';
import { GRAPH_TOKENS } from '../graph/tokens';

const LABEL_BOX_H = 20;

/** 描く順 z（graph-style.md §13.5 の LabelItem の z）を持てる入力。z が無い時は「手前に描かれる点」に数えない */
export type RefLabelItem = LabelItem & { z?: number };
const SELECTED_RING = 12;

function overlapsRef(a: Box, b: Box, clearance: number): boolean {
  return Math.abs(a.x - b.x) < (a.w + b.w) / 2 + clearance && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + clearance;
}

function nameBoxRef(x: number, y: number, size: number, width: number, side: 'below' | 'above', zoom: number): Box {
  const off = size / 2 + GRAPH_TOKENS.labelGap / zoom + LABEL_BOX_H / 2 / zoom;
  return { x, y: side === 'below' ? y + off : y - off, w: width / zoom, h: LABEL_BOX_H / zoom };
}

function dotBoxRef(item: Pick<LabelItem, 'x' | 'y' | 'size' | 'halo'>): Box {
  const side = item.size + (item.halo ? GRAPH_TOKENS.matchHalo * 2 : SELECTED_RING);
  return { x: item.x, y: item.y, w: side, h: side };
}

/** 点の描いた形（本体。人は円の直径・グループは四角の一辺の正方形。候補は黄色の帯の分として片側 matchHalo を足す） */
function bodyBoxRef(item: Pick<LabelItem, 'x' | 'y' | 'size' | 'halo'>): Box {
  const side = item.size + (item.halo ? GRAPH_TOKENS.matchHalo * 2 : 0);
  return { x: item.x, y: item.y, w: side, h: side };
}

function compareRef(a: LabelItem, b: LabelItem): number {
  if (a.tier !== b.tier) return a.tier - b.tier;
  if (a.order !== b.order) return a.order - b.order;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** 全件の走査の名前の間引き（Sprint 5 の終わりの placeLabels と同じ手順） */
export function placeLabelsByScan(
  items: readonly RefLabelItem[],
  zoom: number,
  opts: { legacyMustShow?: boolean } = {},
): Map<string, LabelSide> {
  const clearance = GRAPH_TOKENS.labelClearance / zoom;
  const sorted = [...items].sort(compareRef);
  const dots = sorted.map((it) => ({
    id: it.id,
    box: dotBoxRef(it),
    body: bodyBoxRef(it),
    inner: it.inner === true,
    outer: it.tier >= 6,
    tier0: it.tier === 0,
    z: it.z,
  }));
  const placed: { box: Box; tier0: boolean }[] = [];
  const result = new Map<string, LabelSide>();
  const smallZoom = zoom < GRAPH_TOKENS.labelMainMinZoom;
  const hitsDot = (id: string, box: Box, which: 'all' | 'inner' | 'notOuter') =>
    dots.some(
      (d) =>
        d.id !== id &&
        (which === 'all' || (which === 'inner' ? d.inner : !d.outer)) &&
        overlapsRef(box, d.box, clearance),
    );
  const hitsName = (box: Box, tier0Only: boolean) =>
    placed.some((p) => (!tier0Only || p.tier0) && overlapsRef(box, p.box, clearance));
  for (const [i, it] of sorted.entries()) {
    if (smallZoom && it.tier !== 0) {
      result.set(it.id, 'hidden');
      continue;
    }
    const width = labelWidth(it.label);
    const below = nameBoxRef(it.x, it.y, it.size, width, 'below', zoom);
    const above = nameBoxRef(it.x, it.y, it.size, width, 'above', zoom);
    let side: LabelSide;
    if (it.tier === 0) {
      if (!hitsDot(it.id, below, 'all')) side = 'below';
      else if (!hitsDot(it.id, above, 'all')) side = 'above';
      else if (!hitsDot(it.id, below, 'inner')) side = 'below';
      else if (!hitsDot(it.id, above, 'inner')) side = 'above';
      else side = 'below';
    } else if (it.tier === 4 || it.tier === 5) {
      const fits = (box: Box) => !hitsName(box, false) && !hitsDot(it.id, box, 'notOuter');
      side = fits(below) ? 'below' : fits(above) ? 'above' : 'hidden';
    } else {
      const free = (box: Box) => !hitsDot(it.id, box, 'all') && !hitsName(box, false);
      if (free(below)) side = 'below';
      else if (free(above)) side = 'above';
      else if (it.tier <= 2 && opts.legacyMustShow === true)
        side = !hitsName(below, true) ? 'below' : !hitsName(above, true) ? 'above' : 'below';
      else if (it.tier <= 2) {
        // 名前より手前に描かれる物: 段0 の点、先に置いた名前（段1・2 を置く時は段0〜1 の名前だけ）、z が自分より大きい点
        const z = it.z;
        // 段0 の点は点の箱（size + 12）と間で比べ、z の大きい点は描いた形（本体。候補は黄色の帯の片側 matchHalo を足す）と
        // 名前の箱（間なし）が 0 より大きく重なるかで比べる（graph-style.md §18.6.1。2026-11-20 の決め直し）
        const front = (box: Box) =>
          hitsName(box, false) ||
          dots.some((d) => d.id !== it.id && d.tier0 && overlapsRef(box, d.box, clearance)) ||
          dots.some(
            (d) =>
              d.id !== it.id &&
              !d.tier0 &&
              z !== undefined &&
              d.z !== undefined &&
              d.z > z &&
              overlapsRef(box, d.body, 0),
          );
        side = !front(below) ? 'below' : !front(above) ? 'above' : 'below';
      } else side = 'hidden';
    }
    result.set(it.id, side);
    const dot = dots[i];
    if (it.tier === 3 && side === 'hidden' && it.back === true && dot) dot.outer = true;
    if (side !== 'hidden') placed.push({ box: side === 'below' ? below : above, tier0: it.tier === 0 });
  }
  return result;
}
