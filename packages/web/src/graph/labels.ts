// 名前の出し方を図に当てる（docs/design/ui/graph-style.md §13.2・§13.5）。
// 段を決めて placeLabels（純関数）を呼び、結果をクラス label-hidden・label-above で付け外しする。
// Sprint 3 までの「縮んだら2次・3次をまとめて隠す」（labelVisibility）は使わない（§13.1）
import type { Core, NodeSingular } from 'cytoscape';
import { type LabelItem, type LabelSide, type LabelTier, placeLabels } from './label-place';
import { LABEL_ABOVE_CLASS, LABEL_HIDDEN_CLASS } from './style';
import { GRAPH_TOKENS } from './tokens';

/** 段を決めるのに使う人の形（図の点・groupPositions の入力の両方から作る） */
export type LabelPerson = {
  id: string;
  x: number;
  y: number;
  size: number;
  label: string;
  hop: number;
  degree: number;
  /** 重なり順（data('z')）。段1・2 の名前の側だけに使う（§13.5・§18.6.1）。無ければ手前の点に数えない */
  z?: number;
};

export type LabelGroup = {
  id: string;
  x: number;
  y: number;
  size: number;
  label: string;
  degree: number;
  labelRoom: boolean;
  /** 重なり順（data('z')）。人と同じ */
  z?: number;
};

export type LabelPlacementArgs = {
  selectedId: string | null;
  selfId: string;
  centerId: string;
  peerMatch: ReadonlySet<string>;
  groupMatch: ReadonlySet<string>;
  /** 探した結果の並び（似ている順）。段3 の中の順 */
  matchOrder: readonly string[];
};

/** グループの候補を人の候補の後に並べるためのずらし（§13.4 の段3） */
const GROUP_MATCH_OFFSET = 1_000_000;

/** 多さの多い順 → 入力の順の順位（段4・段6・段7 の中の順） */
function degreeRank<T extends { id: string; degree: number }>(list: readonly T[]): Map<string, number> {
  return new Map(
    list
      .map((p, i) => ({ id: p.id, degree: Number.isFinite(p.degree) ? p.degree : 0, i }))
      .sort((a, b) => b.degree - a.degree || a.i - b.i)
      .map((x, k) => [x.id, k] as const),
  );
}

/**
 * 名前を先に置く候補（段3）の id（§13.4「段3 は上位 5つまで」）。今の図にいる候補を、人の候補（探した順）→
 * グループの候補（探した順）の順に数え、先頭の labelMatchFirst 個にする。選んでいる候補・中心の候補も1つと数える
 * （選び直すたびにほかの候補の段が入れ替わって名前がちらつかないように）。自分は候補にならないので数えない
 */
function firstMatches(
  persons: readonly LabelPerson[],
  groups: readonly LabelGroup[],
  args: LabelPlacementArgs,
  matchIndex: ReadonlyMap<string, number>,
): Set<string> {
  const byOrder = (ids: string[]) =>
    ids
      .map((id, i) => ({ id, k: matchIndex.get(id) ?? args.matchOrder.length, i }))
      .sort((a, b) => a.k - b.k || a.i - b.i)
      .map((x) => x.id);
  const people = byOrder(persons.filter((p) => p.id !== args.selfId && args.peerMatch.has(p.id)).map((p) => p.id));
  const groupIds = byOrder(groups.filter((g) => args.groupMatch.has(g.id)).map((g) => g.id));
  return new Set([...people, ...groupIds].slice(0, GRAPH_TOKENS.labelMatchFirst));
}

/**
 * 名前の間引きの入力を作る（§13.4・§13.5）。1つの点が2つ以上の段に当たる時は一番小さい段にする。
 * groupPositions（§14.2 の 2）と applyLabelPlacement の両方がこの関数を使い、段・順・箱を食い違わせない
 */
export function toLabelItems(
  persons: readonly LabelPerson[],
  groups: readonly LabelGroup[],
  args: LabelPlacementArgs,
): LabelItem[] {
  const matchIndex = new Map(args.matchOrder.map((id, i) => [id, i] as const));
  const first = firstMatches(persons, groups, args, matchIndex);
  const personRank = degreeRank(persons);
  const groupRank = new Map(
    groups
      .map((g, i) => ({ id: g.id, room: g.labelRoom, degree: Number.isFinite(g.degree) ? g.degree : 0, i }))
      // 場所を取ったグループを先に（§13.4 の段5）
      .sort((a, b) => Number(b.room) - Number(a.room) || b.degree - a.degree || a.i - b.i)
      .map((x, k) => [x.id, k] as const),
  );
  const items: LabelItem[] = [];
  for (const p of persons) {
    const isSelf = p.id === args.selfId;
    const isCenter = p.id === args.centerId;
    const isMatch = !isSelf && args.peerMatch.has(p.id);
    let tier: LabelTier;
    let order = personRank.get(p.id) ?? 0;
    if (p.id === args.selectedId) tier = 0;
    else if (isSelf) tier = 1;
    else if (isCenter) tier = 2;
    else if (isMatch && first.has(p.id)) {
      tier = 3;
      order = matchIndex.get(p.id) ?? args.matchOrder.length;
    } else tier = p.hop <= 1 ? 4 : p.hop === 2 ? 6 : 7;
    // 6つ目からの候補は候補でない時と同じ段・順にし、黄色の輪（halo）だけ残す
    items.push({
      id: p.id,
      x: p.x,
      y: p.y,
      size: p.size,
      label: p.label,
      tier,
      order,
      halo: isMatch,
      inner: isSelf || isCenter || p.hop === 1,
      // 奥の帯の人。名前が出なかった段3 の点を外側の点にするかに使う（§13.4 の (ii)・§13.5）
      back: !isSelf && !isCenter && p.hop >= 2,
      ...(p.z !== undefined ? { z: p.z } : {}),
    });
  }
  for (const g of groups) {
    const isMatch = args.groupMatch.has(g.id);
    let tier: LabelTier = 5;
    let order = groupRank.get(g.id) ?? 0;
    if (g.id === args.selectedId) tier = 0;
    else if (isMatch && first.has(g.id)) {
      tier = 3;
      order = GROUP_MATCH_OFFSET + (matchIndex.get(g.id) ?? args.matchOrder.length);
    }
    items.push({
      id: g.id,
      x: g.x,
      y: g.y,
      size: g.size,
      label: g.label,
      tier,
      order,
      halo: isMatch,
      inner: false,
      back: false,
      ...(g.z !== undefined ? { z: g.z } : {}),
    });
  }
  return items;
}

/** 前に当てた引数（applyLabelScale が拡大のたびに使い回す） */
const ARGS_SCRATCH = '_scbLabelArgs';

function isGroupNode(n: NodeSingular): boolean {
  return n.data('isGroup') === true;
}

/**
 * 図の点から段を決めて名前の出し方を当てる（§13.5）。hidden → label-hidden、above → label-above、below → どちらも外す。
 * 前の結果と同じクラスは付け外ししない（ピンチの間に何度も描き直さない）
 */
export function applyLabelPlacement(cy: Core, args: LabelPlacementArgs): void {
  cy.scratch(ARGS_SCRATCH, args);
  const persons: LabelPerson[] = [];
  const groups: LabelGroup[] = [];
  cy.nodes().forEach((n) => {
    if (n.hasClass('ring-guide')) return;
    const pos = n.position();
    const base = {
      id: n.id(),
      x: pos.x,
      y: pos.y,
      size: Number(n.data('size')),
      label: String(n.data('label') ?? ''),
      // 重なり順。中心の名前を手前の点の陰に置かないために使う（§18.6.1。数でない値は placeLabels が無いものとして扱う）
      ...(n.data('z') !== undefined ? { z: Number(n.data('z')) } : {}),
    };
    const degree = Number(n.data('degree') ?? 0);
    if (isGroupNode(n)) groups.push({ ...base, degree, labelRoom: n.data('labelRoom') === true });
    else if (n.data('hop') !== undefined) persons.push({ ...base, degree, hop: Number(n.data('hop')) });
  });
  const result = placeLabels(toLabelItems(persons, groups, args), cy.zoom());
  cy.batch(() => {
    for (const [id, side] of result) applySide(cy.getElementById(id), side);
  });
}

function applySide(node: NodeSingular, side: LabelSide): void {
  const hidden = side === 'hidden';
  const above = side === 'above';
  if (node.hasClass(LABEL_HIDDEN_CLASS) !== hidden) node.toggleClass(LABEL_HIDDEN_CLASS, hidden);
  if (node.hasClass(LABEL_ABOVE_CLASS) !== above) node.toggleClass(LABEL_ABOVE_CLASS, above);
}

/**
 * 拡大率が変わった時の当て直し（§13.2）。名前の大きさ（拡大率の関数）を当て直し、前の引数で名前の出し方を決め直す。
 * 図は作り直さない（S2-4-22）
 */
export function applyLabelScale(cy: Core): void {
  cy.style().update();
  const args = cy.scratch(ARGS_SCRATCH) as LabelPlacementArgs | undefined;
  if (args) applyLabelPlacement(cy, args);
}
