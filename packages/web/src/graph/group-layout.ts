// ピアグループの置き場所（docs/design/ui/graph-style.md §4.6）。
// グループはホップを持たないので輪の上には置かず、メンバー（範囲内）の位置の平均に一番近い「空いている所」に置く。
// 空いている所 = 格子の上の候補のうち、人の円・最初に出る名前・先に置いたグループと重ならず、輪の目安の線をまたがない点。
// 空きが足りない時は段の順（§4.6.3）に条件を緩め、中心と1次の人を最後まで避ける。名前の場所を取れたかを labelRoom で返す。
// 描画なしで確かめられるよう純関数にし、乱数・時刻は使わない（同じ入力で同じ位置。G4）
import { type Box, BoxIndex, overlaps } from './box-index';
import { labelVisibility } from './labels';
import { type Hop, ringRadius } from './layout';
import type { GraphScale } from './scale';
import { groupSize } from './size';
import { GRAPH_TOKENS } from './tokens';

/** 置き方の計算に使う人の形（toGraphElements の人のノードから作る） */
export type LayoutPerson = { id: string; hop: number; x: number; y: number; size: number; label: string };

/** 名前の箱の高さ（12px の文字＋上下の文字背景の余白） */
const LABEL_BOX_H = 20;
/** 点の箱を広げる量（選択中の内側の枠 3 と外側の枠 3 を両側に） */
const SELECTED_RING = 12;
/** 名前の箱の中心の、点の下端からの距離（text-margin-y 4 ＋ 名前の箱の高さの半分 10） */
const LABEL_OFFSET = GRAPH_TOKENS.labelGap + LABEL_BOX_H / 2;
/** 輪をまたぐかを調べる時に、箱の各辺を何等分するか */
const EDGE_STEPS = 8;

/**
 * 名前の幅の見積もり。U+0000〜U+00FF と半角カナは 7、それ以外は 12（12px の全角）。
 * 96px を超えると後ろが省かれるので 96 で頭打ちにし、文字背景の内側の余白 2 を両側に足す
 */
export function labelWidth(text: string): number {
  let sum = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    sum += cp <= 0xff || (cp >= 0xff61 && cp <= 0xff9f) ? 7 : 12;
  }
  return Math.min(GRAPH_TOKENS.labelMaxWidth, sum) + GRAPH_TOKENS.labelPad * 2;
}

function dotBox(x: number, y: number, size: number): Box {
  return { x, y, w: size + SELECTED_RING, h: size + SELECTED_RING };
}

/** 名前の箱。幅は labelWidth(label)（候補ごとに数え直さないよう、呼び出し側で1回求めて渡す） */
function labelBox(x: number, y: number, size: number, width: number): Box {
  return { x, y: y + size / 2 + LABEL_OFFSET, w: width, h: LABEL_BOX_H };
}

/** 1〜3周目の輪の目安の楕円の半径（横・縦）。1回の計算の中では変わらないので最初に1回だけ求める */
type RingRadii = readonly { rx: number; ry: number }[];

function ringRadii(scale: GraphScale): RingRadii {
  return ([1, 2, 3] as Hop[]).map((k) => ({ rx: ringRadius(k, scale.ringX), ry: ringRadius(k, scale.ringY) }));
}

/** 箱の周の点（4つの角と各辺を等分した点）が、どれかの輪の楕円の内と外にまたがるか。0 ちょうども「またぐ」とみなす */
function crossesRing(box: Box, rings: RingRadii): boolean {
  const x0 = box.x - box.w / 2;
  const y0 = box.y - box.h / 2;
  const x1 = x0 + box.w;
  const y1 = y0 + box.h;
  // 箱の中で原点に一番近い点と一番遠い角。周の点はどれもこの間にあるので、一番近い点が楕円の外（または一番遠い角が内）なら、
  // その輪については周の点を調べなくても「またがない」と決まる（ほとんどの候補はここで済む。結果は周の点を調べた時と同じ）
  const nearX = x0 > 0 ? x0 : x1 < 0 ? x1 : 0;
  const nearY = y0 > 0 ? y0 : y1 < 0 ? y1 : 0;
  const farX = Math.max(Math.abs(x0), Math.abs(x1));
  const farY = Math.max(Math.abs(y0), Math.abs(y1));
  const unsure = rings.filter(
    ({ rx, ry }) => !((nearX / rx) ** 2 + (nearY / ry) ** 2 - 1 > 0 || (farX / rx) ** 2 + (farY / ry) ** 2 - 1 < 0),
  );
  if (unsure.length === 0) return false;
  const pts: [number, number][] = [];
  for (let k = 0; k <= EDGE_STEPS; k += 1) {
    const f = k / EDGE_STEPS;
    pts.push([x0 + box.w * f, y0], [x0 + box.w * f, y1], [x0, y0 + box.h * f], [x1, y0 + box.h * f]);
  }
  for (const { rx, ry } of unsure) {
    let first = 0;
    for (let i = 0; i < pts.length; i += 1) {
      const [x, y] = pts[i]!;
      const sign = Math.sign((x / rx) ** 2 + (y / ry) ** 2 - 1);
      if (sign === 0) return true;
      if (i === 0) first = sign;
      else if (sign !== first) return true;
    }
  }
  return false;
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

/** 箱が、並びのどれかと間 groupClearance をあけて重なるか（「中心の箱」「中心と1次の箱」は最大 16個なので索引を使わない） */
function hitsAny(box: Box, list: readonly Box[]): boolean {
  return list.some((other) => overlaps(box, other, GRAPH_TOKENS.groupClearance));
}

/** 候補の点。d は目標からの距離を 100万分の1 に丸めた整数（§4.6.2 の8） */
type Point = { x: number; y: number; d: number };
/** 段3・段4 の候補（点の箱と重なる物の数 n を持つ） */
type Counted = Point & { n: number };

/**
 * a が b より先に並ぶか（b が無ければ先）。目標からの距離 → y の小さい順 → x の小さい順（§4.6.2 の8）。
 * 距離は丸めた整数で比べる（目標は三角関数の値の平均で、足す順により最後の桁が変わるため）
 */
function before(a: Point, b: Point | null): boolean {
  return b === null || (a.d - b.d || a.y - b.y || a.x - b.x) < 0;
}

/** 段3・段4 の比べ方: 重なる物の数の少ない順 → 8 の並び */
function fewer(a: Counted, b: Counted | null): boolean {
  return b === null || a.n < b.n || (a.n === b.n && before(a, b));
}

/** 目標（範囲内のメンバーと接続しているピアの位置の平均。§10.3）。線が無いグループ（API では起きない）は原点 */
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

/** 1つのグループについて、段ごとに一番先の候補を覚える入れ物（§4.6.3） */
type TierPicks = {
  /** 一番上の段（(A) は段1、(B) は段B1） */
  top: Point | null;
  /** (A) の段2a（選んだ時の名前が描ける範囲に入り、中心と1次の箱に重ならない） */
  nameNearClear: Point | null;
  /** 段2b・段B2（点の箱だけが空く） */
  pointOnly: Point | null;
  /** 段3（点の箱が中心の箱と重ならない） */
  avoidCenter: Counted | null;
  /** 段4 */
  any: Counted | null;
};

/** 位置と、名前の場所を取ったか（段1 だけ true。§4.6.2 の9） */
export type GroupPlacement = { x: number; y: number; labelRoom: boolean };

/**
 * 各グループの位置（graph-style.md §4.6.2・§4.6.3）。groups の順に置き、置いたグループの箱は次のグループのぶつかる物に足す。
 * 名前が最初に出る縮尺（vis.sub。(A)）は 段1 → 段2a → 段2b → 段3 → 段4、出ない縮尺（(B)）は 段B1 → 段B2 → 段3 → 段4 の順に、
 * その段に当たる候補のうち目標に一番近いものを選ぶ。
 *
 * 描画のたび（取り直し・大きさの変更）に呼ぶので、全候補を作って並べ替えると大きい画面・グループが多い時に主スレッドを長く止める
 * （コードレビュー C1 要修正1）。そのため目標に一番近い格子の点から1周ずつ外へ調べ、一番上の段の候補が見つかった後は
 * 「それより近い点が残っていない周」で止める（§4.6.3.1）。一番上の段が無いグループだけ、残りの段を決めるために全候補を1回で調べる。
 * 輪をまたぐかは点の大きさだけで決まるので、格子の点ごとに覚えて同じ大きさのグループで使い回す
 */
export function groupPositions(
  groups: readonly { id: string; name: string; degree: number }[],
  /** 所属と接続（ピアとグループ）の線。目標を決めるのに使う（同じピアは重ねて数えない。graph-style.md §10.3） */
  lines: readonly { group: string; peer: string }[],
  persons: readonly LayoutPerson[],
  scale: GraphScale,
  canvas: { width: number; height: number },
): Map<string, GroupPlacement> {
  const grid = GRAPH_TOKENS.groupGrid;
  const vis = labelVisibility(scale.ringY, scale.zoom);
  // (A) 名前が最初に出る縮尺。グループの名前は2次・3次と同じ規則で出す（§6.2）
  const modeA = vis.sub;
  const { X, Y } = drawableArea(scale, canvas);
  const rings = ringRadii(scale);
  const range: GridRange = {
    iMin: Math.ceil(-X / grid),
    iMax: Math.floor(X / grid),
    jMin: Math.ceil(-Y / grid),
    jMax: Math.floor(Y / grid),
  };
  const cols = range.jMax - range.jMin + 1;
  const cells = Math.max(0, range.iMax - range.iMin + 1) * Math.max(0, cols);
  // 点の大きさ → 格子の点ごとの「輪をまたぐか」（0 まだ調べていない・1 またがない・2 またぐ）
  const ringMemo = new Map<number, Int8Array>();

  // ぶつかる物（§4.6.2 の4）。間 groupClearance をあけて比べる。
  // 中心の箱（段3）と、中心と1次の箱（段2a・段B1 で選んだ時の名前を重ねない相手）は別にも持っておく
  const obstacles = new BoxIndex(GRAPH_TOKENS.groupClearance);
  const centerBoxes: Box[] = [];
  const nearBoxes: Box[] = [];
  const byId = new Map<string, LayoutPerson>();
  for (const p of persons) {
    byId.set(p.id, p);
    const boxes = [dotBox(p.x, p.y, p.size)];
    const shown = p.hop <= 1 ? vis.main : vis.sub;
    if (shown) boxes.push(labelBox(p.x, p.y, p.size, labelWidth(p.label)));
    for (const box of boxes) obstacles.add(box);
    if (p.hop === 0) centerBoxes.push(...boxes);
    if (p.hop <= 1) nearBoxes.push(...boxes);
  }

  const result = new Map<string, GroupPlacement>();
  for (const g of groups) {
    // 四角の一辺は要素（toGroupElements）と同じ式（graph-style.md §10.6.1）
    const size = groupSize(g.degree, scale.node);
    const peerIds = new Set(lines.filter((m) => m.group === g.id).map((m) => m.peer));
    const members = [...peerIds].map((id) => byId.get(id)).filter((p): p is LayoutPerson => p !== undefined);
    const target = memberCenter(members);
    let memo = ringMemo.get(size);
    if (!memo) {
      memo = new Int8Array(cells);
      ringMemo.set(size, memo);
    }
    const ringFlags = memo;
    const nameWidth = labelWidth(g.name);

    // 閉包の中で書き換えるので、型の絞り込みが効く入れ物に入れる
    const picks: TierPicks = { top: null, nameNearClear: null, pointOnly: null, avoidCenter: null, any: null };
    const visit = (i: number, j: number) => {
      const x = i * grid;
      const y = j * grid;
      const c: Point = { x, y, d: Math.round(Math.hypot(x - target.x, y - target.y) * 1e6) };
      // 一番上の段が見つかった後は、それより後に並ぶ候補は選ばれない
      if (picks.top !== null && !before(c, picks.top)) return;
      const dot = dotBox(x, y, size);
      if (!insideArea(dot, X, Y)) return;
      const cell = (i - range.iMin) * cols + (j - range.jMin);
      if (ringFlags[cell] === 0) ringFlags[cell] = crossesRing(dot, rings) ? 2 : 1;
      if (ringFlags[cell] === 2) return;

      // 段3 の今の一番より多く重なる候補は、どの段にも選ばれないので数えるのをやめる（段4 の一番は段3 の一番以下の数）
      const limit = picks.avoidCenter === null ? Number.POSITIVE_INFINITY : picks.avoidCenter.n;
      const n = obstacles.countOverlaps([dot], limit);
      if (n === 0) {
        // 選んだ時（(A) では最初から）出る名前の箱。描ける範囲に入るかは段1・段2a・段B1 でだけ見る（§4.6.2 の5）
        const name = labelBox(x, y, size, nameWidth);
        const nameFits = insideArea(name, X, Y);
        const nameClearOfNear = nameFits && !hitsAny(name, nearBoxes);
        if (modeA) {
          if (nameFits && obstacles.countOverlaps([name], 0) === 0) {
            picks.top = c;
            return;
          }
          if (nameClearOfNear && before(c, picks.nameNearClear)) picks.nameNearClear = c;
        } else if (nameClearOfNear) {
          picks.top = c;
          return;
        }
        if (before(c, picks.pointOnly)) picks.pointOnly = c;
      }
      const counted: Counted = { ...c, n };
      if (!hitsAny(dot, centerBoxes) && fewer(counted, picks.avoidCenter)) picks.avoidCenter = counted;
      if (fewer(counted, picks.any)) picks.any = counted;
    };

    if (cells > 0) {
      const ci = Math.round(target.x / grid);
      const cj = Math.round(target.y / grid);
      const maxR = Math.max(ci - range.iMin, range.iMax - ci, cj - range.jMin, range.jMax - cj);
      for (let r = 0; r <= maxR; r += 1) {
        // 目標は (ci, cj) の点から縦横とも grid / 2 以内にあるので、r 周目の点はどれも目標から (r − 0.5)·grid 以上離れている。
        // 一番上の段が見つかっていて、この周の一番近い距離でもそれより遠ければ、外の周に選ばれる点は無い（丸めの誤差に 1 の余裕）
        const found = picks.top;
        if (found !== null && r > 0 && Math.round((r - 0.5) * grid * 1e6) > found.d + 1) break;
        forEachRingPoint(ci, cj, r, range, visit);
      }
    }

    // 段の順に選ぶ（§4.6.3）。名前の場所を取るのは (A) の段1 だけ
    const chosen = picks.top ?? picks.nameNearClear ?? picks.pointOnly ?? picks.avoidCenter ?? picks.any;
    const labelRoom = modeA && chosen !== null && chosen === picks.top;
    // 候補が1つも無い（キャンバスが極端に小さい）時は、格子に合わせた目標の位置に置く
    const pos = chosen
      ? { x: chosen.x, y: chosen.y }
      : { x: Math.round(target.x / grid) * grid, y: Math.round(target.y / grid) * grid };
    result.set(g.id, { ...pos, labelRoom });
    obstacles.add(dotBox(pos.x, pos.y, size));
    if (labelRoom) obstacles.add(labelBox(pos.x, pos.y, size, nameWidth));
  }
  return result;
}
