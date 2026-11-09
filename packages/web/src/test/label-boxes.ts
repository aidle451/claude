// 名前の箱と点の箱（docs/design/ui/graph-style.md §13.3）を、テストの中で実装と別に計算する道具（Sprint 4。S2-4-20・S2-4-21）。
// 名前の箱: 幅 labelWidth(label) ÷ z（U+0000〜U+00FF と半角カナは 7、それ以外は 12。最大 96 に余白 2×2）、高さ 20 ÷ z。
//   下: 中心 (x, y + size/2 + 4/z + 10/z)。上: 中心 (x, y − size/2 − 4/z − 10/z)
// 点の箱: 中心 (x, y)、一辺 size + 12（候補は size + 14）。その点自身の名前とは比べない
// 比べる時は、箱を上下左右に 2 ÷ z だけ広げる（--graph-label-clearance）。
// 段0〜2（必ず出す名前）は、名前どうしで段0〜2 どうしを比べず、名前と点も比べない（§13.4: 段0 はいつも、段1・2 は
// 拡大率 0.5 以上でいつも出し、上下どちらも点にかかる時は下に出る。テスト設計レビュー C1 重大）。
// 段3〜7 の名前は、出ている名前どうし（段0〜2 の名前も含む）・どの点とも比べる。
// ただし段4（1次）・段5（グループ）の名前は、外側の点（段6・段7 の点）とは比べない（Sprint 4 の図の見直し。
// ユーザー決定 2026-11-02。graph-style.md §13.4・§13.8 (1)）。段が分かるのは tier を持つ点だけ（無い点は今までどおり全部と比べる）。
// サイクル2（2026-11-03 ユーザー決定）: 段3 で名前が出なかった back の点も外側の点として扱う（§13.4 の (ii)）
import type cytoscape from 'cytoscape';

export type Box = { x: number; y: number; w: number; h: number };

/** 名前の幅（グラフの座標で z = 1 の時。graph-style.md §4.6.2 の3 と同じ見積もり） */
export function nameWidth(label: string): number {
  let sum = 0;
  for (const ch of label) {
    const cp = ch.codePointAt(0) ?? 0;
    sum += cp <= 0xff || (cp >= 0xff61 && cp <= 0xff9f) ? 7 : 12;
  }
  return Math.min(96, sum) + 4;
}

export function labelBoxOf(
  p: { x: number; y: number; size: number; label: string },
  side: 'below' | 'above',
  zoom: number,
): Box {
  const off = p.size / 2 + 4 / zoom + 10 / zoom;
  return { x: p.x, y: side === 'below' ? p.y + off : p.y - off, w: nameWidth(p.label) / zoom, h: 20 / zoom };
}

export function dotBoxOf(p: { x: number; y: number; size: number; halo?: boolean }): Box {
  const side = p.size + (p.halo ? 14 : 12);
  return { x: p.x, y: p.y, w: side, h: side };
}

export function boxesOverlap(a: Box, b: Box, clearance: number): boolean {
  return Math.abs(a.x - b.x) < (a.w + b.w) / 2 + clearance && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + clearance;
}

export type PlacedPoint = {
  id: string;
  x: number;
  y: number;
  size: number;
  label: string;
  halo: boolean;
  /** 段0〜2（選んでいる点・自分・中心）か */
  always: boolean;
  /** 出ている名前の側（出ていなければ null） */
  side: 'below' | 'above' | null;
  /** 名前の間引きの段（§13.4。0〜7）。段4・段5 の名前と段6・段7 の点を比べないために使う。無い時は段を見ない */
  tier?: number;
  /** 奥の帯の人（LabelItem の back。2次・3次の人で自分・中心でない）。無い時は false（Sprint 4 サイクル2。§13.5） */
  back?: boolean;
};

/**
 * 段4・段5 の名前は外側の点にかかってよい（graph-style.md §13.4 の (b)(d)）。外側の点は (i) 段6・段7 の点と、
 * (ii) 段3 で名前が出なかった（side が null）、back が true の点（2026-11-03 ユーザー決定。範囲の線引き 10 (3)。§13.8 (1)）
 */
function mayCoverDot(name: PlacedPoint, dot: PlacedPoint): boolean {
  if (name.tier !== 4 && name.tier !== 5) return false;
  if (dot.tier === 6 || dot.tier === 7) return true;
  return dot.tier === 3 && dot.side === null && dot.back === true;
}

/**
 * 出ている名前どうし・名前と（ほかの）点の重なりの一覧。空なら重ならない。
 * 除くもの: 段0〜2 どうしの名前の組、段0〜2 の名前と点（必ず出す名前は点にかかってよい）、段4・段5 の名前と段6・段7 の点。
 * opts.dots が false の時は名前と点を見ない（名前どうしだけ。S2-4-21 とその読み替えの画面のテスト。名前と点は S2-4-20 で見る）
 */
export function overlapsOf(points: readonly PlacedPoint[], zoom: number, opts: { dots?: boolean } = {}): string[] {
  const c = 2 / zoom;
  const out: string[] = [];
  const shown = points.filter((p) => p.side !== null);
  for (let i = 0; i < shown.length; i += 1) {
    const a = shown[i]!;
    const ab = labelBoxOf(a, a.side!, zoom);
    for (let j = i + 1; j < shown.length; j += 1) {
      const b = shown[j]!;
      if (a.always && b.always) continue;
      if (boxesOverlap(ab, labelBoxOf(b, b.side!, zoom), c)) out.push(`名前 ${a.id} と名前 ${b.id}`);
    }
    // 必ず出す名前（段0〜2）は点にかかってよい（graph-style.md §13.4。テスト設計レビュー C1 重大）
    if (a.always || opts.dots === false) continue;
    for (const d of points) {
      if (d.id === a.id || mayCoverDot(a, d)) continue;
      if (boxesOverlap(ab, dotBoxOf(d), c)) out.push(`名前 ${a.id} と点 ${d.id}`);
    }
  }
  return out;
}

/** 描画なしの Cytoscape.js の点（輪の目安を除く）を、クラス label-hidden・label-above・is-selected・match から読む */
export function pointsOfCy(cy: cytoscape.Core): PlacedPoint[] {
  return cy
    .nodes()
    .filter((n) => !n.hasClass('ring-guide'))
    .map((ele) => {
      const n = ele as cytoscape.NodeSingular;
      const selected = n.hasClass('is-selected');
      const hidden = n.hasClass('label-hidden') && !selected;
      return {
        id: n.id(),
        x: n.position('x'),
        y: n.position('y'),
        size: Number(n.data('size')),
        label: String(n.data('label') ?? ''),
        halo: n.hasClass('match'),
        always: selected || n.data('isSelf') === true || n.data('isCenter') === true,
        side: hidden ? null : n.hasClass('label-above') ? ('above' as const) : ('below' as const),
      };
    });
}
