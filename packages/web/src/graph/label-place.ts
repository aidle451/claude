// 名前の間引き（docs/design/ui/graph-style.md §13.3〜§13.5）。
// 名前を優先の順（段）に1つずつ置き、もう置いた名前・点と重ならないものだけを出す。描画なしで確かめられるよう純関数にし、
// 見えている範囲は見ない（移動しても結果が変わらない。同じ入力なら同じ結果）。
// 重なりの比べ方は BoxIndex（マスに振り分けた索引）で、近くの物だけと比べる。点の多いネットワーク表示（Sprint 6）でも
// 全件と比べずに済ませるため（T6-2）。結果は全件と比べた時と同じ
import { type Box, BoxIndex, overlaps } from './box-index';
import { labelWidth } from './label-width';
import { GRAPH_TOKENS } from './tokens';

/** 段（§13.4）: 0 選んでいる点、1 自分、2 中心、3 探した候補、4 1次、5 グループ、6 2次、7 3次 */
export type LabelTier = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type LabelItem = {
  id: string;
  x: number;
  y: number;
  size: number;
  label: string;
  tier: LabelTier;
  /** 段の中の順（小さいほど先） */
  order: number;
  /** 探した候補（点の箱を黄色の帯の分だけ広げる） */
  halo: boolean;
  /** 内側の点（自分・中心・1次の人）。段0 の名前の側を決める (c)(d) だけに使う */
  inner?: boolean;
  /**
   * 奥の帯の人（2次・3次の人で自分・中心でない。§7 の「2つの帯」）。段によらず、グループは false。無い時は false。
   * 名前が出なかった段3 の点を外側の点にするか（§13.4 の (ii)）だけに使う
   */
  back?: boolean;
  /**
   * 重なり順（要素の data('z')。graph-style.md §13.5）。段1・2 の名前の側で「名前より手前に描かれる点」を決めるだけに使う
   * （§18.6.1）。無い時・数でない時は手前の点に数えない
   */
  z?: number;
};

export type LabelSide = 'below' | 'above' | 'hidden';

/** 名前の箱の高さ（12px の文字＋上下の文字背景の余白。画面の px） */
export const LABEL_BOX_H = 20;
/** 点の箱を広げる量（選択中の内側の枠 3 と外側の枠 3 を両側に） */
export const SELECTED_RING = 12;

/** §13.3 の名前の箱（グラフの座標）。width は labelWidth(label)（z = 1 の幅） */
export function nameBox(x: number, y: number, size: number, width: number, side: 'below' | 'above', zoom: number): Box {
  const t = GRAPH_TOKENS;
  const off = size / 2 + t.labelGap / zoom + LABEL_BOX_H / 2 / zoom;
  return { x, y: side === 'below' ? y + off : y - off, w: width / zoom, h: LABEL_BOX_H / zoom };
}

/** §13.3 の点の箱（候補は黄色の帯の分 matchHalo × 2 を足す） */
export function labelDotBox(item: Pick<LabelItem, 'x' | 'y' | 'size' | 'halo'>): Box {
  const side = item.size + (item.halo ? GRAPH_TOKENS.matchHalo * 2 : SELECTED_RING);
  return { x: item.x, y: item.y, w: side, h: side };
}

/**
 * 点の描いた形（本体）の箱（graph-style.md §18.6.1）。人は円の直径・グループは四角の一辺の正方形で、候補は黄色の帯の分
 * matchHalo を片側に足す。選択の枠の分（SELECTED_RING）は足さない: 選んでいない点はその枠を描かず、名前を隠すのは描く部分だけのため
 */
function bodyBox(item: Pick<LabelItem, 'x' | 'y' | 'size' | 'halo'>): Box {
  const side = item.size + (item.halo ? GRAPH_TOKENS.matchHalo * 2 : 0);
  return { x: item.x, y: item.y, w: side, h: side };
}

/** z が数のときだけ返す（NaN・無限は「手前の点」の比べに使わない） */
function finiteZ(z: number | undefined): number | undefined {
  return z !== undefined && Number.isFinite(z) ? z : undefined;
}

function compareItems(a: LabelItem, b: LabelItem): number {
  if (a.tier !== b.tier) return a.tier - b.tier;
  if (a.order !== b.order) return a.order - b.order;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * 各点の名前の出し方。段 → 段の中の順 → id の順に置く（入力の配列の順によらない）。
 * 段0〜2 は必ず出す名前なので、点との重なりと段0〜2 どうしの重なりを問わない（§13.4）。
 * 段4（1次）・段5（グループ）は外側の点（段6・段7 の点と、名前が出なかった段3 の 2次・3次の人の点）の上には重ねてよく、
 * 段3・段6・段7 はどの点とも重ねない。
 * 拡大率 0.5 未満では段0 だけを出す
 */
export function placeLabels(items: readonly LabelItem[], zoom: number): Map<string, LabelSide> {
  const t = GRAPH_TOKENS;
  const clearance = t.labelClearance / zoom;
  const sorted = [...items].sort(compareItems);
  // outer: 外側の点。段6・段7（2次・3次の人で、選んでいる点・自分・中心・名前を先に置く候補でないもの）で始め、
  // 段3 の名前が出なかった奥の帯の人の点を後から足す（§13.4 の (ii)。段は小さい順に置くので、段4 より先にそろう）
  const dots = sorted.map((it) => ({
    id: it.id,
    box: labelDotBox(it),
    inner: it.inner === true,
    outer: it.tier >= 6,
    tier0: it.tier === 0,
    z: finiteZ(it.z),
    body: bodyBox(it),
  }));
  const dotIndex = new BoxIndex(clearance);
  for (const d of dots) dotIndex.add(d.box);
  /** 置いた名前の箱 */
  const nameIndex = new BoxIndex(clearance);
  const result = new Map<string, LabelSide>();
  const smallZoom = zoom < t.labelMainMinZoom;

  /** which: all = どの点とも、inner = 内側の点とだけ、notOuter = 外側の点を除く点と比べる */
  const hitsDot = (id: string, box: Box, which: 'all' | 'inner' | 'notOuter') =>
    dotIndex.someOverlap(box, (index) => {
      const d = dots[index]!;
      return d.id !== id && (which === 'all' || (which === 'inner' ? d.inner : !d.outer));
    });
  const hitsName = (box: Box) => nameIndex.someOverlap(box, () => true);
  /**
   * 段1・2 の名前（X）の箱が「X の名前より手前に描かれる物」にかかるか（§18.6.1）。手前の物は、先に置いた名前（段1・2 を置く時点では
   * 段0〜1 の名前だけ）、段0 の点（z-index 2000 で一番手前。点の箱と間のまま控えめに数える）、z が X より大きい点の描いた形。
   * z の大きい点は名前の箱と間なしで 0 より大きく重なる時だけ数える（描かれない枠の分・間を避けて、選んだ人の名前の陰に回らないように）。
   * 段1・2 は多くても2つなので、描いた形は索引を作らず全件と比べる（拡大のたびに索引を作る方が重い）
   */
  const hitsFront = (id: string, z: number | undefined, box: Box) =>
    hitsName(box) ||
    dotIndex.someOverlap(box, (index) => dots[index]!.tier0 && dots[index]!.id !== id) ||
    (z !== undefined &&
      dots.some((d) => d.id !== id && !d.tier0 && d.z !== undefined && d.z > z && overlaps(box, d.body, 0)));

  for (const [i, it] of sorted.entries()) {
    if (smallZoom && it.tier !== 0) {
      result.set(it.id, 'hidden');
      continue;
    }
    const width = labelWidth(it.label);
    const below = nameBox(it.x, it.y, it.size, width, 'below', zoom);
    const above = nameBox(it.x, it.y, it.size, width, 'above', zoom);
    let side: LabelSide;
    if (it.tier === 0) {
      // (a) 下がどの点とも重ならない (b) 上 (c) 下が内側の点と重ならない (d) 上 (e) 下（§13.4）
      if (!hitsDot(it.id, below, 'all')) side = 'below';
      else if (!hitsDot(it.id, above, 'all')) side = 'above';
      else if (!hitsDot(it.id, below, 'inner')) side = 'below';
      else if (!hitsDot(it.id, above, 'inner')) side = 'above';
      else side = 'below';
    } else if (it.tier === 4 || it.tier === 5) {
      // 1次・グループの名前は 2次・3次の円（外側の点）の上には重ねてよい（§13.4 の (a)〜(e)。Sprint 4 の図の見直し）。
      // 外側の点にかかる下も、どこにもかからない上より先にする（場所を取ったグループの名前が必ずその場所に出るように）。
      // (a)「どこにもかからない下」は (b)「外側の点を除いてかからない下」に含まれるので、下・上それぞれ (b)(d) だけを見る
      const fits = (box: Box) => !hitsName(box) && !hitsDot(it.id, box, 'notOuter');
      side = fits(below) ? 'below' : fits(above) ? 'above' : 'hidden';
    } else {
      const free = (box: Box) => !hitsDot(it.id, box, 'all') && !hitsName(box);
      if (free(below)) side = 'below';
      else if (free(above)) side = 'above';
      else if (it.tier <= 2) {
        // 必ず出す（段1・2）。名前より手前に描かれる物と重ならない方（下 → 上）、それも無ければ下（§18.6.1 の (c)〜(e)）。
        // 下が安全なのは、z の大きい点は X より上にいて、その描いた形が X の下の名前まで届かないため（§18.6.1「下が安全な訳」）
        const z = finiteZ(it.z);
        side = !hitsFront(it.id, z, below) ? 'below' : !hitsFront(it.id, z, above) ? 'above' : 'below';
      } else side = 'hidden';
    }
    result.set(it.id, side);
    // 名前の出なかった候補の輪には、1次・グループの名前を重ねてよい（輪の残りと一覧で分かる。§13.4 の補足）
    const dot = dots[i];
    if (it.tier === 3 && side === 'hidden' && it.back === true && dot) dot.outer = true;
    if (side !== 'hidden') {
      nameIndex.add(side === 'below' ? below : above);
    }
  }
  return result;
}
