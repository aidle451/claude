// ピアグループの置き場所（docs/design/ui/graph-style.md §14.2。Sprint 4 で §4.6.2〜§4.6.4 を置き換えた）。
// グループはホップを持たないので、メンバー（範囲内）と接続しているピアの位置の平均（目標）の近くの「空いている所」に置く。
// 空いている所 = 格子の上の候補のうち、四角の真ん中が3周目の楕円の内側で、人の点・最初の表示で先に置かれる名前
// （自分・中心・1次。§13 の間引きで実際に置かれる側）・先に置いたグループと重ならない点。輪の線はまたいでよい（§14.1 の 2）。
// 描画なしで確かめられるよう純関数にし、乱数・時刻は使わない（同じ入力で同じ位置。H4）
import { type Box, BoxIndex, overlaps } from './box-index';
import { type LabelSide, nameBox, placeLabels, SELECTED_RING } from './label-place';
import { labelWidth } from './label-width';
import { toLabelItems } from './labels';
import type { GraphScale } from './scale';
import { groupSize } from './size';
import { GRAPH_TOKENS } from './tokens';

export { labelWidth } from './label-width';

/** 置き方の計算に使う人の形（toGraphElements の人のノードから作る）。degree は名前の間引きの段の中の順に使う */
export type LayoutPerson = {
  id: string;
  hop: number;
  x: number;
  y: number;
  size: number;
  label: string;
  degree?: number;
};

function dotBox(x: number, y: number, size: number): Box {
  return { x, y, w: size + SELECTED_RING, h: size + SELECTED_RING };
}

/** 最初の表示でキャンバスに見える範囲（グラフの座標で ±X・±Y）。大きさが取れない時（jsdom）は外側の輪＋余白 */
function drawableArea(scale: GraphScale, canvas: { width: number; height: number }): { X: number; Y: number } {
  const t = GRAPH_TOKENS;
  if (canvas.width <= 0 || canvas.height <= 0) {
    return { X: t.ring3 * scale.ringX + t.outerMargin, Y: t.ring3 * scale.ringY + t.outerMargin };
  }
  return { X: (canvas.width / 2 - t.fitPadding) / scale.zoom, Y: (canvas.height / 2 - t.fitPadding) / scale.zoom };
}

function insideArea(box: Box, X: number, Y: number): boolean {
  return box.x - box.w / 2 >= -X && box.x + box.w / 2 <= X && box.y - box.h / 2 >= -Y && box.y + box.h / 2 <= Y;
}

/** 外側の人（自分・中心でない、ホップ 2・3 の人。§13 の間引きの段6・段7 の点と同じ人。§14.2 の 3） */
function isOuterPerson(p: LayoutPerson, ids: { selfId: string; centerId: string }): boolean {
  return p.id !== ids.selfId && p.id !== ids.centerId && (p.hop === 2 || p.hop === 3);
}

/** 箱が、並びのどれかと間 groupClearance をあけて重なるか（「中心と1次の箱」は数が少ないので索引を使わない） */
function hitsAny(box: Box, list: readonly Box[]): boolean {
  return list.some((other) => overlaps(box, other, GRAPH_TOKENS.groupClearance));
}

/** 候補の点。d は目標からの距離を 100万分の1 に丸めた整数、dist は丸める前の距離 */
type Point = { x: number; y: number; d: number; dist: number };
/** 段5・段6 の候補（点の箱と重なる物の数 n を持つ） */
type Counted = Point & { n: number };

/**
 * a が b より先に並ぶか（b が無ければ先）。目標からの距離 → y の小さい順 → x の小さい順。
 * 距離は丸めた整数で比べる（目標は三角関数の値の平均で、足す順により最後の桁が変わるため）
 */
function before(a: Point, b: Point | null): boolean {
  return b === null || (a.d - b.d || a.y - b.y || a.x - b.x) < 0;
}

/** 段5・段6 の比べ方: 重なる物の数の少ない順 → 並び */
function fewer(a: Counted, b: Counted | null): boolean {
  return b === null || a.n < b.n || (a.n === b.n && before(a, b));
}

/** 目標（範囲内のメンバーと接続しているピアの位置の平均。§10.3）。線が無いグループは原点 */
function memberCenter(members: readonly LayoutPerson[]): { x: number; y: number } {
  if (members.length === 0) return { x: 0, y: 0 };
  return {
    x: members.reduce((s, p) => s + p.x, 0) / members.length,
    y: members.reduce((s, p) => s + p.y, 0) / members.length,
  };
}

/** 格子の添字の範囲（描ける範囲 [−X, X] × [−Y, Y] に入る格子の点） */
type GridRange = { iMin: number; iMax: number; jMin: number; jMax: number };

/**
 * 中心 (ci, cj) から格子で r 周目（チェビシェフ距離 r）の点のうち、範囲に入るものを順に渡す。
 * 周の点の順は結果に関係しない（各段で選ぶのは before・fewer で一番先の候補なので）
 */
function forEachRingPoint(ci: number, cj: number, r: number, range: GridRange, visit: (i: number, j: number) => void) {
  const { iMin, iMax, jMin, jMax } = range;
  if (r === 0) {
    if (ci >= iMin && ci <= iMax && cj >= jMin && cj <= jMax) visit(ci, cj);
    return;
  }
  const i0 = Math.max(ci - r, iMin);
  const i1 = Math.min(ci + r, iMax);
  for (const j of [cj - r, cj + r]) {
    if (j < jMin || j > jMax) continue;
    for (let i = i0; i <= i1; i += 1) visit(i, j);
  }
  const j0 = Math.max(cj - r + 1, jMin);
  const j1 = Math.min(cj + r - 1, jMax);
  for (const i of [ci - r, ci + r]) {
    if (i < iMin || i > iMax) continue;
    for (let j = j0; j <= j1; j += 1) visit(i, j);
  }
}

/** 1つのグループについて、段ごとに一番先の候補を覚える入れ物（§14.2 の 5） */
type TierPicks = {
  /** 段1〜段4（目標に一番近いもの） */
  t1: Point | null;
  t2: Point | null;
  /** 段2.5（目標から R2 以内で段2 と同じ条件。Sprint 5。graph-style.md §17.3） */
  t25: Point | null;
  t3: Point | null;
  t4: Point | null;
  /** 段5（3周目の内側で中心と1次の箱と重ならない、重なる物の一番少ないもの）・段6（どこでも） */
  t5: Counted | null;
  t6: Counted | null;
};

/** 位置と、名前の場所を取ったか（段1 だけ true。§14.2 の 6） */
export type GroupPlacement = { x: number; y: number; labelRoom: boolean };

/**
 * §14.2 の 2: 最初の表示（候補なし・選択なし・拡大率 scale.zoom）の名前の間引きで、自分・中心・1次の人の名前が置かれる箱。
 * 段の決め方は図に当てる時（applyLabelPlacement）と同じ toLabelItems を使う
 */
function priorityNameBoxes(
  persons: readonly LayoutPerson[],
  ids: { selfId: string; centerId: string },
  zoom: number,
): Map<string, Box> {
  const items = toLabelItems(
    persons.map((p) => ({ ...p, degree: p.degree ?? 0 })),
    [],
    {
      selectedId: null,
      selfId: ids.selfId,
      centerId: ids.centerId,
      peerMatch: new Set(),
      groupMatch: new Set(),
      matchOrder: [],
    },
  );
  const sides: Map<string, LabelSide> = placeLabels(items, zoom);
  const out = new Map<string, Box>();
  for (const p of persons) {
    if (!(p.id === ids.selfId || p.id === ids.centerId || p.hop === 1)) continue;
    const side = sides.get(p.id);
    if (side === 'below' || side === 'above') out.set(p.id, nameBox(p.x, p.y, p.size, labelWidth(p.label), side, zoom));
  }
  return out;
}

/**
 * 各グループの位置（graph-style.md §14.2）。groups の順に置き、置いたグループの箱は次のグループのぶつかる物に足す。
 * 段1 → 段2 → 段2.5 → 段3 → 段4（3周目の内側。段1〜段3 は目標から R 以内、段2.5 は R2 以内）の順に、その段に当たる候補のうち目標に一番近いものを、
 * どれも無ければ段5（中心と1次の箱と重ならない、重なる物の一番少ないもの）、段6（3周目の外も含めて）を選ぶ。
 *
 * 描画のたびに呼ぶので、目標に一番近い格子の点から1周ずつ外へ調べ、選ぶ段が決まったら「それより近い点が残っていない周」で止める
 * （コードレビュー C1 要修正1 の考え方のまま）。段1〜段4 が無いグループだけ、段5・段6 を決めるために全候補を調べる
 */
export function groupPositions(
  groups: readonly { id: string; name: string; degree: number }[],
  /** 所属と接続（ピアとグループ）の線。目標を決めるのに使う（同じピアは重ねて数えない。graph-style.md §10.3） */
  lines: readonly { group: string; peer: string }[],
  persons: readonly LayoutPerson[],
  scale: GraphScale,
  canvas: { width: number; height: number },
  ids: { selfId: string; centerId: string },
): Map<string, GroupPlacement> {
  const t = GRAPH_TOKENS;
  const grid = t.groupGrid;
  const reach = t.groupReach;
  // 段2.5 の距離の上限（Sprint 5。FB4-1。段2 と同じ条件の所を、R の 2倍（Sprint 7 で 1.5倍から変えた。T7-6）まで探す。graph-style.md §17.3）
  const reachWide = t.groupReachWide;
  const z = scale.zoom;
  const { X, Y } = drawableArea(scale, canvas);
  const ring3X = t.ring3 * scale.ringX;
  const ring3Y = t.ring3 * scale.ringY;
  const insideRing3 = (x: number, y: number) => (x / ring3X) ** 2 + (y / ring3Y) ** 2 < 1;
  const range: GridRange = {
    iMin: Math.ceil(-X / grid),
    iMax: Math.floor(X / grid),
    jMin: Math.ceil(-Y / grid),
    jMax: Math.floor(Y / grid),
  };
  const hasCells = range.iMax >= range.iMin && range.jMax >= range.jMin;

  // ぶつかる物（§14.2 の 3）。2つに分けて持つ:
  //   hard: 自分・中心・1次の点と名前、先に置いたグループの点と名前（余白 +12 の箱、間 groupClearance）
  //   outer: 外側の人（自分・中心でないホップ 2・3 の人）の円の本体（間 groupBodyGap。四角の本体と比べる）
  // 外側の人の円は本体どうしで比べ、段1 の名前の箱とは比べない（名前は 2次・3次の円の上に手前で出してよい。
  // Sprint 4 の図の見直し。ユーザー決定 2026-11-02）。中心と1次の箱（段2 の名前・段5 の相手）は別にも持っておく
  const names = priorityNameBoxes(persons, ids, z);
  const hard = new BoxIndex(t.groupClearance);
  const outer = new BoxIndex(t.groupBodyGap);
  const nearBoxes: Box[] = [];
  const byId = new Map<string, LayoutPerson>();
  for (const p of persons) {
    byId.set(p.id, p);
    if (isOuterPerson(p, ids)) {
      outer.add({ x: p.x, y: p.y, w: p.size, h: p.size });
      continue;
    }
    const boxes = [dotBox(p.x, p.y, p.size)];
    const name = names.get(p.id);
    if (name) boxes.push(name);
    for (const box of boxes) hard.add(box);
    nearBoxes.push(...boxes);
  }
  /** 四角（真ん中 x, y・一辺 size）と重なる物の数（limit を超えたら数えるのをやめる） */
  const hits = (x: number, y: number, size: number, limit: number): number => {
    const n = hard.countOverlaps([dotBox(x, y, size)], limit);
    if (n > limit) return n;
    return n + outer.countOverlaps([{ x, y, w: size, h: size }], limit - n);
  };

  const result = new Map<string, GroupPlacement>();
  for (const g of groups) {
    // 四角の一辺は要素（toGroupElements）と同じ式（graph-style.md §10.6.1）
    const size = groupSize(g.degree, scale.node);
    const peerIds = new Set(lines.filter((m) => m.group === g.id).map((m) => m.peer));
    const members = [...peerIds].map((id) => byId.get(id)).filter((p): p is LayoutPerson => p !== undefined);
    const target = memberCenter(members);
    const nameW = labelWidth(g.name);
    const picks: TierPicks = { t1: null, t2: null, t25: null, t3: null, t4: null, t5: null, t6: null };
    /** 段5・段6 も調べるか（段1〜段4 が無い時だけの、全候補の2回目の調べ） */
    let countAll = false;

    const visit = (i: number, j: number) => {
      const x = i * grid;
      const y = j * grid;
      const dist = Math.hypot(x - target.x, y - target.y);
      const c: Point = { x, y, dist, d: Math.round(dist * 1e6) };
      const dot = dotBox(x, y, size);
      if (!insideArea(dot, X, Y)) return;
      const inRing = insideRing3(x, y);
      if (countAll) {
        // 段5・段6: 重なる物の数の一番少ないもの。段5 の一番より多く重なる候補は、どちらの段にも選ばれないので数えるのをやめる
        // （段5 の候補は段6 の候補でもあるので、段6 の一番は段5 の一番以下の数）
        const limit = picks.t5 === null ? Number.POSITIVE_INFINITY : picks.t5.n;
        const counted: Counted = { ...c, n: hits(x, y, size, limit) };
        if (inRing && !hitsAny(dot, nearBoxes) && fewer(counted, picks.t5)) picks.t5 = counted;
        if (fewer(counted, picks.t6)) picks.t6 = counted;
        return;
      }
      if (!inRing) return;
      // 段1 の一番より後に並ぶ候補は、どの段でも選ばれない
      if (picks.t1 !== null && !before(c, picks.t1)) return;
      // 段4 の一番が見つかった後は、それより後に並ぶ候補は段4 にならない（段1〜段3 は R 以内、段2.5 は R2 以内だけ見る）
      const near = dist <= reach;
      const nearWide = dist <= reachWide;
      if (!nearWide && picks.t4 !== null && !before(c, picks.t4)) return;
      if (hits(x, y, size, 0) > 0) return;
      if (before(c, picks.t4)) picks.t4 = c;
      if (!nearWide) return;
      const below = nameBox(x, y, size, nameW, 'below', z);
      if (near) {
        if (before(c, picks.t3)) picks.t3 = c;
        if (before(c, picks.t1) && insideArea(below, X, Y) && hard.countOverlaps([below], 0) === 0) picks.t1 = c;
      }
      // 段2 と段2.5 は同じ条件（選んだ時の名前の箱が下か上のどちらかで、描ける範囲に入り中心と1次の箱と重ならない）で、距離の上限だけが違う
      const wantT2 = near && before(c, picks.t2);
      if (wantT2 || before(c, picks.t25)) {
        const ok = (['below', 'above'] as const).some((side) => {
          const box = side === 'below' ? below : nameBox(x, y, size, nameW, side, z);
          return insideArea(box, X, Y) && !hitsAny(box, nearBoxes);
        });
        if (ok) {
          if (wantT2) picks.t2 = c;
          if (before(c, picks.t25)) picks.t25 = c;
        }
      }
    };

    if (hasCells) {
      const ci = Math.round(target.x / grid);
      const cj = Math.round(target.y / grid);
      const maxR = Math.max(ci - range.iMin, range.iMax - ci, cj - range.jMin, range.jMax - cj);
      for (let r = 0; r <= maxR; r += 1) {
        // 目標は (ci, cj) の点から縦横とも grid / 2 以内にあるので、r 周目の点はどれも目標から (r − 0.5)·grid 以上離れている
        const ringMin = (r - 0.5) * grid;
        // 丸めの誤差に 1 の余裕を見て、この周の点がどれも距離 d より遠いか
        const beyond = (d: number) => r > 0 && Math.round(ringMin * 1e6) > d + 1;
        // 段1 が見つかっていて、この周がそれより遠ければ止める
        if (picks.t1 !== null && beyond(picks.t1.d)) break;
        // R の外の周では段1〜段3 は増えない。段2 が見つかっていれば止める。段2.5 が見つかっていて、この周がそれより遠ければ止める。
        // R2 の外の周では段2.5 も増えない。段2.5・段3 が見つかっていれば止め、段4 だけなら、この周がその段4 より遠ければ止める
        // （R2 の内は段4 より遠くても段1〜段2.5 があり得るので調べ切る）
        if (r > 0 && ringMin > reach + 1) {
          if (picks.t2 !== null) break;
          if (picks.t25 !== null && beyond(picks.t25.d)) break;
          if (ringMin > reachWide + 1) {
            if ((picks.t25 ?? picks.t3) !== null) break;
            if (picks.t4 !== null && beyond(picks.t4.d)) break;
          }
        }
        forEachRingPoint(ci, cj, r, range, visit);
      }
      if ((picks.t1 ?? picks.t2 ?? picks.t3 ?? picks.t4) === null) {
        countAll = true;
        for (let r = 0; r <= maxR; r += 1) forEachRingPoint(ci, cj, r, range, visit);
      }
    }

    // 段の順に選ぶ（§14.2 の 5・§17.3）。名前の場所を取るのは段1 だけ
    const chosen = picks.t1 ?? picks.t2 ?? picks.t25 ?? picks.t3 ?? picks.t4 ?? picks.t5 ?? picks.t6;
    const labelRoom = chosen !== null && chosen === picks.t1;
    // 候補が1つも無い（キャンバスが極端に小さい）時は、格子に合わせた目標の位置に置く
    const pos = chosen
      ? { x: chosen.x, y: chosen.y }
      : { x: Math.round(target.x / grid) * grid, y: Math.round(target.y / grid) * grid };
    result.set(g.id, { ...pos, labelRoom });
    hard.add(dotBox(pos.x, pos.y, size));
    if (labelRoom) hard.add(nameBox(pos.x, pos.y, size, nameW, 'below', z));
  }
  return result;
}
