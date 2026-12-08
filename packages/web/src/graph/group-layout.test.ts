// ピアグループの置き場所の関数のテスト。受入条件 FB2-7-20（graph-style.md §14.2・§14.4 の H1〜H8・§14.5 の入力とキャンバス）・
// T4-3-21（接続だけのグループの置き場所。§16）
// Sprint 4 サイクル1 のテスト設計で、Sprint 2・3 の G1〜G9・段 (A)(B) の期待（PG-6-24・PG-7-38）を §14 の新しい置き方に読み替えた
// （sprint-4.md の読み替えの表「PG-6-24・PG-7-38 ほか、グループの置き方の期待値」）。labelWidth と計算の重さのテストは残した。
//
// 関数の形（このテストで決めた。§14.2 の「groupPositions に自分の id・中心の id を渡す（引数を足す）」）:
//   groupPositions(groups: { id, name, degree }[], lines: { group, peer }[],
//                  persons: { id, hop, x, y, size, label, degree }[], scale, canvas, ids: { selfId, centerId })
//     → Map<groupId, { x, y, labelRoom }>（labelRoom は段1 なら true）
//   persons の degree は名前の間引きの段4（1次）の中の順（多さの多い順 → 入力の順）に使う
//
// 確かめ方: §14.2 の手順（最初の表示で先に置かれる名前 → ぶつかる物 → 3周目の内側の候補 → 段1〜段6 → 目標に一番近い候補）を
// このテストの中で数え直し、実装の位置・labelRoom と照らす（H5。名前の箱は §14.2 の 7 のとおり最初の表示の拡大率 z で割るので、
// 拡大率が 1 でないキャンバスでも位置まで比べる。テスト設計 C1 の気づき2 の決定で広げた）。名前の間引きは placeLabels
// （label-place.test.ts で確かめる純関数）を使う。期待値に位置は直書きしない
// Sprint 5 サイクル1 のテスト設計（FB4-1-01・FB4-1-20。graph-style.md §17.3・§17.6・§17.7。sprint-5.md の読み替えの表の FB2-7-20 (3) の行）:
//   - 段2 と段3 の間に段2.5 を足した（目標から R2 = 144 以内で、段2 と同じ条件。Sprint 7 で R2 = 192 に変えた。T7-6-06）。数え直し（recount）にも足し、H5 の位置の一致で H5' を確かめる
//   - recount に { wide: false } を渡すと段2.5 を見ない（Sprint 4 の置き方）。FB4-1-01 (3) の「段3 の数は Sprint 4 以下」の基準に使う
//   - キャンバスにスマホの全画面のグラフの見込み 375×517・390×549（mobile.md §4.4）を足した。条件はそれぞれ 375×373・390×388 と同じ（§17.5 の 3）
//   - サイクル2: 入力に「デモの流れの後の形」（E2E のデモの流れ「探す → 佐藤 花子に申請 → 承認」の後。佐藤 花子が1次。
//     sprint-5-C2-dev-debug.md §4 の 1）を足し、キャンバスに実測の全画面 375×513・390×545（graph-style.md §17.5 の実測）を足した。
//     375×513・390×545 は、それぞれ 375×373・390×388 の条件で見る（375×517・390×549 と同じ）
//   - 選んだ時の名前を守る範囲は段1・段2・段2.5（§17.7）。名前の箱が中心・自分・1次の点と、選んだ時の間引きで置かれた
//     中心・自分・1次の名前の箱に重ならない。段3〜段6 は重なったグループの数を段ごとに記録する（落とさない）
//
// FB2-7-20 (3) は §14.2 の 5 の注（段3 は選んだ時の名前の重なりを守らない。ユーザー決定 2026-11-02「近さを優先」）に合わせ、
// 選んだ時の名前は段1・段2 のグループだけで確かめ、段3 のグループの数は記録する（console.info）
//
// Sprint 4 の図の見直し（ユーザー決定 2026-11-02。sprint-4.md 範囲の線引き 9。graph-style.md §14.1 の 6・§14.2 の 3・5・§14.4・§14.5）
// で読み替えた（テストの直し方は報告 sprint-4-C1-dev-web-ui-fix.md §4）:
//   - 外側の人（自分・中心でない、ホップ 2・3 の人）の点は、円の本体（一辺 size）と四角の本体（一辺 s）を間 2
//     （--graph-group-body-gap）で比べる。ほかのぶつかる物は今までどおり点の箱（size + 12・s + 12）と間 4
//   - 段1 の名前の箱（下）は外側の人の点と比べない（名前は 2次・3次の円の上に出てよい）
//   - 段5 は「中心の箱」でなく「中心と1次の箱」と重ならない候補から選ぶ（H7 も同じ）。段5・段6 の重なる物の数も上の比べ方
//   - 合格の条件（§14.5 の新しい (1)〜(6)）: (2) PC 1280 たたむ・PC 1024 たたむは全部段1、PC 1280 開は段1〜段3 が全部で段1 が半分以上
//     (3) スマホ 390 と PC 1024 開は段4・段5 が入力ごとに1つ以下、375 は2つ以下（段5 は1つ以下）（段1・段2 が半分以上かは記録だけ）
//         （375×373 だけ2つ以下にしたのは ui-designer の決定。報告 sprint-4-C1-dev-web-ui-fix2.md・graph-style.md §14.5）
//     (5) 段5・段6 が無い入力・キャンバスでは、段1 のグループの名前が最初の表示で隠れない
//     (6) スマホ 390×388 の実シードで、最初の表示に 1次の名前が 7人とも出る（375・PC 1024 開・320 は数を記録）
//   - H2 で比べる「ほかのグループ」は、そのグループより先に置いたグループと、段1〜段4 のグループ（段5・段6 は重なりを許す段で、
//     先に置いた段1〜段4 のグループに後から重なることがあるので、後に置いた段5・段6 とは比べない。開発の報告 §3.1 の最後の件）
import { describe, expect, it } from 'vitest';
import { toGraphElements } from './elements';
import { groupPositions, labelWidth } from './group-layout';
import { placeLabels } from './label-place';
import { graphScale, type GraphScale } from './scale';
import { nodeSize } from './size';
import { GRAPH_TOKENS } from './tokens';
import { LARGE_COUNTS, largeGroups, personsByCounts } from '../test/group-layout-input';
import {
  SEED_YAMADA_FLOW_MEMBERSHIPS,
  SEED_YAMADA_FLOW_NODES,
  SEED_YAMADA_GROUPS,
  SEED_YAMADA_MEMBERSHIPS,
  SEED_YAMADA_NODES,
  seedGroupId,
  seedNodeId,
} from '../test/seed-network-input';

type Person = { id: string; hop: number; x: number; y: number; size: number; label: string; degree: number };
type Group = { id: string; name: string; degree: number };
type Line = { group: string; peer: string };
type Box = { x: number; y: number; w: number; h: number };
type Placed = { x: number; y: number; labelRoom: boolean };
type Tier = 1 | 2 | 2.5 | 3 | 4 | 5 | 6;
type Input = { label: string; persons: Person[]; groups: Group[]; lines: Line[]; selfId: string; centerId: string };

const R = 96; // --graph-group-reach
const R2 = 192; // --graph-group-reach-wide（段2.5。graph-style.md §17.3。Sprint 7 で 144 → 192。範囲の線引き 5・T7-6-06）
const CLEAR = 4; // --graph-group-clearance
const BODY_GAP = 2; // --graph-group-body-gap（外側の人の円の本体と四角の本体の間。§14.2 の 3）
const GRID = 8;

function positions(input: Input, scale: GraphScale, w: number, h: number): Map<string, Placed> {
  const fn = groupPositions as unknown as (
    g: Group[],
    l: Line[],
    p: Person[],
    s: GraphScale,
    c: { width: number; height: number },
    ids: { selfId: string; centerId: string },
  ) => Map<string, Placed>;
  return fn(
    input.groups,
    input.lines,
    input.persons,
    scale,
    { width: w, height: h },
    {
      selfId: input.selfId,
      centerId: input.centerId,
    },
  );
}

/** 四角の一辺（graph-style.md §10.1.1。実装と別に式を書く） */
function squareSize(degree: number, nodeScale: number): number {
  const d = Number.isFinite(degree) ? Math.min(Math.max(degree, 0), 4) : 0;
  return (30 + 18 * Math.sqrt(d / 4)) * nodeScale;
}

function textWidth(text: string): number {
  let sum = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    sum += cp <= 0xff || (cp >= 0xff61 && cp <= 0xff9f) ? 7 : 12;
  }
  return Math.min(96, sum) + 4;
}

function overlaps(a: Box, b: Box, c: number): boolean {
  return Math.abs(a.x - b.x) < (a.w + b.w) / 2 + c && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + c;
}

function dot(x: number, y: number, size: number): Box {
  return { x, y, w: size + 12, h: size + 12 };
}

/** §13.3 の名前の箱（z は最初の表示の拡大率） */
function nameBox(x: number, y: number, size: number, label: string, side: 'below' | 'above', z: number): Box {
  const off = size / 2 + 4 / z + 10 / z;
  return { x, y: side === 'below' ? y + off : y - off, w: textWidth(label) / z, h: 20 / z };
}

function drawable(scale: GraphScale, w: number, h: number) {
  const P = GRAPH_TOKENS.fitPadding;
  return { X: (w / 2 - P) / scale.zoom, Y: (h / 2 - P) / scale.zoom };
}

function inside(b: Box, X: number, Y: number): boolean {
  return b.x - b.w / 2 >= -X && b.x + b.w / 2 <= X && b.y - b.h / 2 >= -Y && b.y + b.h / 2 <= Y;
}

function insideRing3(x: number, y: number, scale: GraphScale): boolean {
  return (x / (380 * scale.ringX)) ** 2 + (y / (380 * scale.ringY)) ** 2 < 1;
}

/** 段（§13.4）: 自分 1、中心（自分でない）2、1次 4、2次 6、3次 7 */
function personTier(p: Person, input: Input): number {
  if (p.id === input.selfId) return 1;
  if (p.id === input.centerId) return 2;
  return p.hop === 1 ? 4 : p.hop === 2 ? 6 : 7;
}

/** 外側の人（自分・中心でない、ホップ 2・3 の人。§14.2 の 3） */
function isOuter(p: Person, input: Input): boolean {
  return p.id !== input.selfId && p.id !== input.centerId && (p.hop === 2 || p.hop === 3);
}

/** 本体どうしの箱（外側の人の円 size・四角 s） */
function body(x: number, y: number, size: number): Box {
  return { x, y, w: size, h: size };
}

/** 段4 の中の順（多さの多い順 → 入力の順） */
function personOrder(input: Input): Map<string, number> {
  const sorted = input.persons
    .map((p, i) => ({ p, i }))
    .sort((a, b) => b.p.degree - a.p.degree || a.i - b.i)
    .map((x, k) => [x.p.id, k] as const);
  return new Map(sorted);
}

/** §14.2 の2: 最初の表示で先に置かれる名前（自分・中心・1次で hidden でないもの）の箱 */
function priorityNames(input: Input, scale: GraphScale): Map<string, Box> {
  const order = personOrder(input);
  const items = input.persons.map((p) => ({
    id: p.id,
    x: p.x,
    y: p.y,
    size: p.size,
    label: p.label,
    tier: personTier(p, input),
    order: order.get(p.id)!,
    halo: false,
  }));
  const res = (placeLabels as unknown as (i: unknown[], z: number) => Map<string, string>)(items, scale.zoom);
  const out = new Map<string, Box>();
  for (const p of input.persons) {
    const t = personTier(p, input);
    if (t !== 1 && t !== 2 && t !== 4) continue;
    const side = res.get(p.id);
    if (side === 'below' || side === 'above') out.set(p.id, nameBox(p.x, p.y, p.size, p.label, side, scale.zoom));
  }
  return out;
}

/**
 * グループ r を選んだ時（段0）に placeLabels が選ぶ名前の側（§13.4 の (a)〜(e)）。人は inner（自分・中心・1次）を付け、
 * ほかのグループは段5 で入れる（最初の表示の拡大率 z）。結果全体（人とグループの名前の側）を返す（FB4-1-01 (1) で 1次の名前の箱も見る）
 */
function selectedResult(
  input: Input,
  scale: GraphScale,
  actual: Map<string, Placed>,
  results: { group: Group; size: number }[],
  selected: string,
): Map<string, 'below' | 'above' | 'hidden'> {
  const order = personOrder(input);
  const items = [
    ...input.persons.map((p) => {
      const t = personTier(p, input);
      return {
        id: p.id,
        x: p.x,
        y: p.y,
        size: p.size,
        label: p.label,
        tier: t,
        order: order.get(p.id)!,
        halo: false,
        inner: t === 1 || t === 2 || t === 4,
      };
    }),
    ...results.map((g, i) => ({
      id: g.group.id,
      x: actual.get(g.group.id)!.x,
      y: actual.get(g.group.id)!.y,
      size: g.size,
      label: g.group.name,
      tier: g.group.id === selected ? 0 : 5,
      order: i,
      halo: false,
      inner: false,
    })),
  ];
  return (placeLabels as unknown as (i: unknown[], z: number) => Map<string, 'below' | 'above' | 'hidden'>)(
    items,
    scale.zoom,
  );
}

/**
 * 段1・段2・段2.5 のグループを選んだ時に名前を守るか（graph-style.md §17.7）。選んだ名前の箱（実際に出る側）が
 * 中心・自分・1次の点の箱（間 2 ÷ z）と、同じ間引きで置かれた中心・自分・1次の名前の箱（hidden を除く）に重ならないか。
 * 重なった物の名前を返す（空なら守れている）
 */
function selectedOverlaps(
  input: Input,
  scale: GraphScale,
  actual: Map<string, Placed>,
  results: { group: Group; size: number }[],
  r: { group: Group; size: number },
): { side: 'below' | 'above' | 'hidden'; hits: string[] } {
  const z = scale.zoom;
  const res = selectedResult(input, scale, actual, results, r.group.id);
  const side = res.get(r.group.id)!;
  const p = actual.get(r.group.id)!;
  const shown = nameBox(p.x, p.y, r.size, r.group.name, side === 'above' ? 'above' : 'below', z);
  const hits: string[] = [];
  for (const q of input.persons) {
    const t = personTier(q, input);
    if (t !== 1 && t !== 2 && t !== 4) continue;
    if (overlaps(shown, dot(q.x, q.y, q.size), 2 / z)) hits.push(`${q.label}の点`);
    const qs = res.get(q.id);
    if ((qs === 'below' || qs === 'above') && overlaps(shown, nameBox(q.x, q.y, q.size, q.label, qs, z), 0))
      hits.push(`${q.label}の名前`);
  }
  return { side, hits };
}

/** 段ごとの目標からの距離の上限（段1〜段3 は R、段2.5 は R2、段4 は問わない） */
function reachOf(tier: Tier): number {
  return tier === 2.5 ? R2 : tier <= 3 ? R : Number.POSITIVE_INFINITY;
}

type Recounted = { group: Group; x: number; y: number; tier: Tier; target: { x: number; y: number }; size: number };

/** §14.2 の 3 のぶつかる物（外側の人の点は本体で、ほかは余白込みの箱で持つ） */
type Obstacles = { hard: Box[]; outerBodies: Box[] };

/** 四角（真ん中 x, y・一辺 s）と重なる物の数（§14.2 の 3 の表の比べ方） */
function hitCount(o: Obstacles, x: number, y: number, s: number): number {
  const db = dot(x, y, s);
  const sb = body(x, y, s);
  return (
    o.hard.filter((b) => overlaps(db, b, CLEAR)).length + o.outerBodies.filter((b) => overlaps(sb, b, BODY_GAP)).length
  );
}

/** §14.2 の手順で、groups の順に置き直す */
function recount(input: Input, scale: GraphScale, w: number, h: number, options: { wide?: boolean } = {}) {
  // wide: false で段2.5 を見ない（Sprint 4 の置き方。FB4-1-01 (3) の基準）
  const tiers: readonly (1 | 2 | 2.5 | 3 | 4)[] = options.wide === false ? [1, 2, 3, 4] : [1, 2, 2.5, 3, 4];
  const z = scale.zoom;
  const { X, Y } = drawable(scale, w, h);
  const names = priorityNames(input, scale);
  const obstacles: Obstacles = { hard: [], outerBodies: [] };
  const centerBoxes: Box[] = [];
  const nearBoxes: Box[] = [];
  for (const p of input.persons) {
    if (isOuter(p, input)) {
      // 外側の人の名前は先に置かれる名前でない（priorityNames に入らない）ので、点の本体だけ
      obstacles.outerBodies.push(body(p.x, p.y, p.size));
      continue;
    }
    const boxes = [dot(p.x, p.y, p.size)];
    const nb = names.get(p.id);
    if (nb) boxes.push(nb);
    obstacles.hard.push(...boxes);
    if (p.id === input.centerId) centerBoxes.push(...boxes);
    const t = personTier(p, input);
    if (t === 1 || t === 2 || t === 4) nearBoxes.push(...boxes);
  }
  const byId = new Map(input.persons.map((p) => [p.id, p]));
  const results: Recounted[] = [];
  for (const g of input.groups) {
    const s = squareSize(g.degree, scale.node);
    const peers = [...new Set(input.lines.filter((l) => l.group === g.id).map((l) => l.peer))]
      .map((id) => byId.get(id))
      .filter((p): p is Person => p !== undefined);
    const target =
      peers.length === 0
        ? { x: 0, y: 0 }
        : {
            x: peers.reduce((a, p) => a + p.x, 0) / peers.length,
            y: peers.reduce((a, p) => a + p.y, 0) / peers.length,
          };
    const cands: { x: number; y: number; d: number; dist: number }[] = [];
    for (let i = Math.ceil(-X / GRID); i * GRID <= X; i += 1) {
      for (let j = Math.ceil(-Y / GRID); j * GRID <= Y; j += 1) {
        const x = i * GRID;
        const y = j * GRID;
        if (!inside(dot(x, y, s), X, Y)) continue;
        const dist = Math.hypot(x - target.x, y - target.y);
        cands.push({ x, y, dist, d: Math.round(dist * 1e6) });
      }
    }
    cands.sort((a, b) => a.d - b.d || a.y - b.y || a.x - b.x);
    let pick: { x: number; y: number; tier: Tier } | null = null;
    // 段1〜段4（3周目の内側）。段2.5 は目標から R2 以内（graph-style.md §17.3）
    for (const tier of tiers) {
      for (const c of cands) {
        if (!insideRing3(c.x, c.y, scale)) continue;
        if (c.dist > reachOf(tier)) continue;
        if (hitCount(obstacles, c.x, c.y, s) > 0) continue;
        if (tier === 1) {
          // 名前の箱（下）は外側の人の点を除くぶつかる物と比べる
          const nb = nameBox(c.x, c.y, s, g.name, 'below', z);
          if (!inside(nb, X, Y) || obstacles.hard.some((o) => overlaps(nb, o, CLEAR))) continue;
        }
        if (tier === 2 || tier === 2.5) {
          const ok = (['below', 'above'] as const).some((side) => {
            const nb = nameBox(c.x, c.y, s, g.name, side, z);
            return inside(nb, X, Y) && !nearBoxes.some((o) => overlaps(nb, o, CLEAR));
          });
          if (!ok) continue;
        }
        pick = { x: c.x, y: c.y, tier };
        break;
      }
      if (pick) break;
    }
    // 段5: 3周目の内側で「中心と1次の箱」と重ならない候補のうち、重なる物の数が一番少ないもの
    if (!pick) {
      let best: { x: number; y: number; n: number } | null = null;
      for (const c of cands) {
        if (!insideRing3(c.x, c.y, scale)) continue;
        const db = dot(c.x, c.y, s);
        if (nearBoxes.some((o) => overlaps(db, o, CLEAR))) continue;
        const n = hitCount(obstacles, c.x, c.y, s);
        if (best === null || n < best.n) best = { x: c.x, y: c.y, n };
      }
      if (best) pick = { x: best.x, y: best.y, tier: 5 };
    }
    if (!pick) {
      let best: { x: number; y: number; n: number } | null = null;
      for (const c of cands) {
        const n = hitCount(obstacles, c.x, c.y, s);
        if (best === null || n < best.n) best = { x: c.x, y: c.y, n };
      }
      pick = { x: best?.x ?? 0, y: best?.y ?? 0, tier: 6 };
    }
    results.push({ group: g, x: pick.x, y: pick.y, tier: pick.tier, target, size: s });
    obstacles.hard.push(dot(pick.x, pick.y, s));
    if (pick.tier === 1) obstacles.hard.push(nameBox(pick.x, pick.y, s, g.name, 'below', z));
  }
  return { results, nearBoxes, centerBoxes, names };
}

/**
 * 最初の表示（候補なし・選択なし・拡大率 scale.zoom）の名前の間引き。人は §13.4 の段、グループは段5
 * （段の中は labelRoom true が先 → 多さの多い順 → groups の順）
 */
function initialLabels(
  input: Input,
  scale: GraphScale,
  actual: Map<string, Placed>,
  results: Recounted[],
): Map<string, string> {
  const order = personOrder(input);
  const groupOrder = results
    .map((r, i) => ({ r, i }))
    .sort(
      (a, b) =>
        Number(actual.get(b.r.group.id)!.labelRoom) - Number(actual.get(a.r.group.id)!.labelRoom) ||
        b.r.group.degree - a.r.group.degree ||
        a.i - b.i,
    )
    .map((x) => x.r);
  const items = [
    ...input.persons.map((p) => ({
      id: p.id,
      x: p.x,
      y: p.y,
      size: p.size,
      label: p.label,
      tier: personTier(p, input),
      order: order.get(p.id)!,
      halo: false,
    })),
    ...groupOrder.map((r, i) => ({
      id: r.group.id,
      x: actual.get(r.group.id)!.x,
      y: actual.get(r.group.id)!.y,
      size: r.size,
      label: r.group.name,
      tier: 5,
      order: i,
      halo: false,
    })),
  ];
  return (placeLabels as unknown as (i: unknown[], z: number) => Map<string, string>)(items, scale.zoom);
}

// ---- 入力（§14.5）----

function seedLike(scale: GraphScale): Person[] {
  return personsByCounts(scale, [1, 7, 21, 19]).map((p) => ({ ...p, degree: 4 }));
}

const SEED_LIKE_GROUPS5: { group: Group; members: string[] }[] = [
  { group: { id: 'g-lab', name: 'まちの実証実験ラボ', degree: 0 }, members: ['p3-14'] },
  { group: { id: 'g-kodomo', name: '子どもの居場所づくり', degree: 0 }, members: ['p1-05', 'p2-15', 'p3-03', 'p3-16'] },
  { group: { id: 'g-new', name: '新しい会', degree: 0 }, members: ['p0-00'] },
  { group: { id: 'g-match', name: '試合の日をもっと楽しく', degree: 0 }, members: ['p2-01', 'p2-02', 'p3-08'] },
  { group: { id: 'g-bousai', name: '防災テックの会', degree: 0 }, members: ['p0-00', 'p1-02', 'p2-07', 'p3-11'] },
];
const SEED_LIKE_GROUPS4 = SEED_LIKE_GROUPS5.filter((x) => x.group.id !== 'g-new');
const SEED_LIKE_GROUPS6 = [
  ...SEED_LIKE_GROUPS4,
  { group: { id: 'g-check', name: '確認の会', degree: 0 }, members: ['p0-00'] },
  { group: { id: 'g-api', name: 'API確認の会', degree: 0 }, members: ['p0-00'] },
].sort((a, b) => (a.group.name < b.group.name ? -1 : a.group.name > b.group.name ? 1 : 0));

function seedLikeInput(label: string, list: { group: Group; members: string[] }[], scale: GraphScale): Input {
  return {
    label,
    persons: seedLike(scale),
    groups: list.map((x) => x.group),
    lines: list.flatMap((x) => x.members.map((peer) => ({ group: x.group.id, peer }))),
    selfId: 'p0-00',
    centerId: 'p0-00',
  };
}

/**
 * 実シード（山田 太郎 中心）。centerOnly で中心だけがメンバーのグループを足す。demo でデモの後の形（§10.6.1 の2。Sprint 3 の D-3・D-4）。
 * flow で Sprint 5 のデモの流れの後の形（E2E の「探す → 佐藤 花子に申請 → 承認」の後。佐藤 花子が1次、グループの多さは 0）
 */
function seedInput(scale: GraphScale, kind: 'seed' | 'centerOnly' | 'demo' | 'flow'): Input {
  const sourceNodes = kind === 'flow' ? SEED_YAMADA_FLOW_NODES : SEED_YAMADA_NODES;
  const sourceMemberships = kind === 'flow' ? SEED_YAMADA_FLOW_MEMBERSHIPS : SEED_YAMADA_MEMBERSHIPS;
  const satoIndex = sourceNodes.findIndex(([name]) => name === '佐藤 花子');
  const network = {
    center: seedNodeId(0),
    nodes: sourceNodes.map(([name, hop, degree], i) => ({
      id: seedNodeId(i),
      name,
      hop,
      degree: kind === 'demo' && i === satoIndex ? degree + 1 : degree,
    })),
    edges: [],
  } as unknown as Parameters<typeof toGraphElements>[0];
  const persons = toGraphElements(network, seedNodeId(0), scale).nodes.map((n) => ({
    id: n.data.id,
    hop: n.data.hop,
    x: n.position.x,
    y: n.position.y,
    size: n.data.size,
    label: n.data.label,
    degree: n.data.degree,
  }));
  const demoDegree: Record<string, number> = kind === 'demo' ? { 防災テックの会: 2, まちの実証実験ラボ: 1 } : {};
  const groups: Group[] = SEED_YAMADA_GROUPS.map(([name], i) => ({
    id: seedGroupId(i),
    name,
    degree: demoDegree[name] ?? 0,
  }));
  const lines: Line[] = sourceMemberships.map(([g, p]) => ({ group: seedGroupId(g), peer: seedNodeId(p) }));
  if (kind === 'centerOnly') {
    groups.push({ id: 'seed-g9', name: '確認の会', degree: 0 });
    lines.push({ group: 'seed-g9', peer: seedNodeId(0) });
  }
  if (kind === 'demo')
    lines.push({ group: groups.find((g) => g.name === '防災テックの会')!.id, peer: seedNodeId(satoIndex) });
  const label =
    kind === 'seed'
      ? '実シード'
      : kind === 'centerOnly'
        ? '実シード＋中心だけのグループ'
        : kind === 'demo'
          ? 'デモの後の形'
          : 'デモの流れの後の形';
  return { label, persons, groups, lines, selfId: seedNodeId(0), centerId: seedNodeId(0) };
}

function inputs(scale: GraphScale): Input[] {
  return [
    seedLikeInput('5つ', SEED_LIKE_GROUPS5, scale),
    seedLikeInput('4つ', SEED_LIKE_GROUPS4, scale),
    seedLikeInput('6つ', SEED_LIKE_GROUPS6, scale),
    seedInput(scale, 'seed'),
    seedInput(scale, 'centerOnly'),
    seedInput(scale, 'demo'),
    seedInput(scale, 'flow'),
  ];
}

/** 入力 1（§14.5 の合格の条件 (2)。5つ・4つ・6つ・実シード） */
const INPUT1 = ['5つ', '4つ', '6つ', '実シード'];

const CANVASES: { label: string; w: number; h: number; kind: 'pc-wide' | 'narrow' | 'small' }[] = [
  { label: 'PC 1280 左を開く 552×450', w: 552, h: 450, kind: 'pc-wide' },
  // Sprint 6（T6-3-02。graph.md §11.4）: 凡例の折り返しで縮んだ PC 1280 開（条件なしで探した後）。552×450 と同じ条件
  // （w が 552 の枝: 段1〜段3 が全部で段1 が半分以上、段6 が無い、段1 のグループの名前が最初の表示で隠れない）
  { label: 'PC 1280 左を開く・凡例が折り返した 552×436（T6-3-02）', w: 552, h: 436, kind: 'pc-wide' },
  { label: 'PC 1280 左をたたむ 828×471', w: 828, h: 471, kind: 'pc-wide' },
  { label: 'PC 1024 左をたたむ 626×441', w: 626, h: 441, kind: 'pc-wide' },
  { label: 'PC 1024 左を開く 398×370', w: 398, h: 370, kind: 'narrow' },
  { label: 'スマホ 390×388', w: 390, h: 388, kind: 'narrow' },
  { label: 'スマホ 375×373', w: 375, h: 373, kind: 'narrow' },
  // Sprint 5: スマホの全画面のグラフのキャンバスの見込み（mobile.md §4.4。実測の後は graph.md §10.2 の値に読み替える）
  { label: 'スマホ全画面 375×517', w: 375, h: 517, kind: 'narrow' },
  { label: 'スマホ全画面 390×549', w: 390, h: 549, kind: 'narrow' },
  // Sprint 5 サイクル2: 全画面のキャンバスの実測（Playwright の Chromium のスマホのまね。graph-style.md §17.5 の実測・graph.md §10.2）
  { label: 'スマホ全画面 実測 375×513', w: 375, h: 513, kind: 'narrow' },
  { label: 'スマホ全画面 実測 390×545', w: 390, h: 545, kind: 'narrow' },
  { label: 'スマホ 320×318', w: 320, h: 318, kind: 'small' },
];

describe('labelWidth（graph-style.md §4.6.2 の3。§13.3 でも使う）', () => {
  const cases: [string, number][] = [
    ['防災テックの会', 7 * 12 + 4],
    ['ABC', 3 * 7 + 4],
    ['ﾃｽﾄ', 3 * 7 + 4],
    ['あ'.repeat(10), 96 + 4],
  ];
  for (const [text, w] of cases) {
    it(`PG-6: 「${text}」の幅は ${w}（PG-6-24）`, () => {
      expect(labelWidth(text)).toBe(w);
    });
  }
});

describe('groupPositions の守る性質（graph-style.md §14.4 の H1〜H8・§14.5。FB2-7-20）', () => {
  for (const c of CANVASES) {
    const scale = graphScale(c.w, c.h);
    for (const input of inputs(scale)) {
      const title = `${c.label}・${input.label}`;

      it(`FB2-7: ${title} — (1) H1: どのグループも段6 でなく、四角の真ん中が3周目の楕円の内側（FB2-7-20）`, () => {
        const actual = positions(input, scale, c.w, c.h);
        const { results } = recount(input, scale, c.w, c.h);
        expect(results.filter((r) => r.tier === 6).map((r) => r.group.name)).toEqual([]);
        for (const g of input.groups) {
          const p = actual.get(g.id)!;
          expect(insideRing3(p.x, p.y, scale), g.name).toBe(true);
        }
      });

      it(`FB2-7: ${title}（最初の表示の拡大率 ${scale.zoom.toFixed(3)}）— H5: 位置と labelRoom が §14.2 の手順（名前の箱は ÷ 拡大率。§14.2 の 7）で数え直した段の一番よい候補と同じ（段1 だけ labelRoom true）（FB2-7-20）`, () => {
        const actual = positions(input, scale, c.w, c.h);
        const { results } = recount(input, scale, c.w, c.h);
        expect(results.map((r) => ({ name: r.group.name, ...actual.get(r.group.id) }))).toEqual(
          results.map((r) => ({ name: r.group.name, x: r.x, y: r.y, labelRoom: r.tier === 1 })),
        );
      });

      it(`FB2-7: ${title} — H2・H3・H7: 段1〜段4 の四角の箱は自分・中心・1次の点・先に置かれる名前・ほかのグループの点・（取った）名前と間 4 で、四角の本体は外側の人の円の本体と間 2 で重ならず、描ける範囲の中。段1 の名前の箱は外側の人の点を除いて重ならない。段5 までの四角は中心と1次の箱と重ならない（FB2-7-20）`, () => {
        const actual = positions(input, scale, c.w, c.h);
        const { results, nearBoxes, names } = recount(input, scale, c.w, c.h);
        const { X, Y } = drawable(scale, c.w, c.h);
        const hardPersons = [
          ...input.persons.filter((p) => !isOuter(p, input)).map((p) => dot(p.x, p.y, p.size)),
          ...names.values(),
        ];
        const outerBodies = input.persons.filter((p) => isOuter(p, input)).map((p) => body(p.x, p.y, p.size));
        results.forEach((r, index) => {
          const p = actual.get(r.group.id)!;
          const db = dot(p.x, p.y, r.size);
          if (r.tier <= 5)
            expect(
              nearBoxes.some((o) => overlaps(db, o, CLEAR)),
              `${r.group.name} H7`,
            ).toBe(false);
          if (r.tier > 4) return;
          expect(inside(db, X, Y), `${r.group.name} H3`).toBe(true);
          expect(
            hardPersons.some((o) => overlaps(db, o, CLEAR)),
            `${r.group.name} H2（自分・中心・1次の点と名前）`,
          ).toBe(false);
          expect(
            outerBodies.some((o) => overlaps(body(p.x, p.y, r.size), o, BODY_GAP)),
            `${r.group.name} H2（外側の人の円の本体）`,
          ).toBe(false);
          results.forEach((other, j) => {
            if (other === r) return;
            // 後に置いた段5・段6 のグループは重なりを許す段なので比べない（冒頭の注）
            if (j > index && other.tier > 4) return;
            const q = actual.get(other.group.id)!;
            expect(overlaps(db, dot(q.x, q.y, other.size), CLEAR), `${r.group.name} と ${other.group.name}`).toBe(
              false,
            );
            if (q.labelRoom) {
              expect(
                overlaps(db, nameBox(q.x, q.y, other.size, other.group.name, 'below', scale.zoom), CLEAR),
                `${r.group.name} と ${other.group.name} の名前`,
              ).toBe(false);
            }
          });
          if (p.labelRoom) {
            const nb = nameBox(p.x, p.y, r.size, r.group.name, 'below', scale.zoom);
            expect(inside(nb, X, Y), `${r.group.name} の名前 H3`).toBe(true);
            expect(
              hardPersons.some((o) => overlaps(nb, o, CLEAR)),
              `${r.group.name} の名前 H2`,
            ).toBe(false);
          }
        });
      });

      it(`FB2-7: ${title} — H4・H6: 位置は格子（8）の上で、同じ入力で同じ位置。人の入力（位置・大きさ・名前）を変えない（FB2-7-20）`, () => {
        const before = JSON.stringify(input.persons);
        const a = positions(input, scale, c.w, c.h);
        const b = positions(input, scale, c.w, c.h);
        expect(JSON.stringify(input.persons)).toBe(before);
        for (const [id, p] of a) {
          expect(b.get(id)).toEqual(p);
          expect(Number.isInteger(p.x / GRID) && Number.isInteger(p.y / GRID)).toBe(true);
        }
      });

      it(`FB4-1: ${title} — H8・H8': 段2・段2.5 のグループは、選んだ時の名前の箱（下か上）が描ける範囲に入り、中心・自分・1次の点と名前の箱と重ならない（FB2-7-20・FB4-1-20 (2)）`, () => {
        const actual = positions(input, scale, c.w, c.h);
        const { results, nearBoxes } = recount(input, scale, c.w, c.h);
        const { X, Y } = drawable(scale, c.w, c.h);
        for (const r of results.filter((x) => x.tier === 2 || x.tier === 2.5)) {
          const p = actual.get(r.group.id)!;
          const ok = (['below', 'above'] as const).some((side) => {
            const nb = nameBox(p.x, p.y, r.size, r.group.name, side, scale.zoom);
            return inside(nb, X, Y) && !nearBoxes.some((o) => overlaps(nb, o, CLEAR));
          });
          expect(ok, `${r.group.name}（段${r.tier}）`).toBe(true);
        }
      });

      it(`FB4-1: ${title} — H5': 段2.5 のグループは目標から R2（192）以内で、R（96）より遠い所にしか段1・段2 に当たる候補が無い（数え直しの段と一致。位置の一致は H5）（FB4-1-20 (1)）`, () => {
        const actual = positions(input, scale, c.w, c.h);
        const { results } = recount(input, scale, c.w, c.h);
        const narrow = recount(input, scale, c.w, c.h, { wide: false });
        results.forEach((r, i) => {
          if (r.tier !== 2.5) return;
          const p = actual.get(r.group.id)!;
          expect(Math.hypot(p.x - r.target.x, p.y - r.target.y), r.group.name).toBeLessThanOrEqual(R2);
          // 段2.5 に当たるのは、Sprint 4 の置き方でそのグループが段3 以降だった時だけ（R 以内に段1・段2 が無い）。
          // 前に置いたグループの位置が同じ時に限って比べる（前のグループが段2.5 で動くと、ぶつかる物が変わるため）
          const samePrefix = results
            .slice(0, i)
            .every((x, j) => x.x === narrow.results[j]!.x && x.y === narrow.results[j]!.y);
          if (samePrefix) expect(narrow.results[i]!.tier, `${r.group.name} の Sprint 4 の段`).toBeGreaterThanOrEqual(3);
        });
        const wide = results.filter((r) => r.tier === 2.5).map((r) => r.group.name);
        if (wide.length > 0) console.info(`FB4-1-20 (1) ${title}: 段2.5 ${wide.join('・')}`);
      });

      if (c.kind === 'pc-wide' && INPUT1.includes(input.label)) {
        if (c.w === 552) {
          it(`FB2-7: ${title} — (2) 全部のグループが段1〜段3（目標から 96 以内）で、段1 が半分以上（左のペインで狭くなったキャンバス。§14.5 の合格の条件 (2)）（FB2-7-20）`, () => {
            const actual = positions(input, scale, c.w, c.h);
            const { results } = recount(input, scale, c.w, c.h);
            for (const r of results) {
              const p = actual.get(r.group.id)!;
              expect(r.tier, `${r.group.name} の段`).toBeLessThanOrEqual(3);
              // 段2.5 は R2 まで（Sprint 5。graph-style.md §17.3）
              expect(Math.hypot(p.x - r.target.x, p.y - r.target.y), r.group.name).toBeLessThanOrEqual(reachOf(r.tier));
            }
            const first = results.filter((r) => actual.get(r.group.id)!.labelRoom).length;
            expect(first * 2, `段1 ${first}/${results.length}`).toBeGreaterThanOrEqual(results.length);
          });
        } else {
          it(`FB2-7: ${title} — (2) 全部のグループが段1（labelRoom true）、目標から 96 以内。最初の表示の間引き（候補なし・選択なし）でグループの名前が隠れない（FB2-7-20）`, () => {
            const actual = positions(input, scale, c.w, c.h);
            const { results } = recount(input, scale, c.w, c.h);
            expect(results.map((r) => [r.group.name, r.tier])).toEqual(results.map((r) => [r.group.name, 1]));
            const res = initialLabels(input, scale, actual, results);
            for (const r of results) {
              const p = actual.get(r.group.id)!;
              expect(p.labelRoom, r.group.name).toBe(true);
              expect(Math.hypot(p.x - r.target.x, p.y - r.target.y), r.group.name).toBeLessThanOrEqual(R);
              expect(res.get(r.group.id), `${r.group.name} の名前`).not.toBe('hidden');
            }
          });
        }
      }

      it(`FB2-7: ${title} — (5) 段5・段6 のグループが無ければ、段1 のグループの名前は最初の表示の間引き（候補なし・選択なし）で隠れない（§14.5 の合格の条件 (5)）（FB2-7-20）`, () => {
        const actual = positions(input, scale, c.w, c.h);
        const { results } = recount(input, scale, c.w, c.h);
        const late = results.filter((r) => r.tier >= 5);
        if (late.length > 0) {
          console.info(
            `FB2-7-20 (5) ${title}: 段5・段6 が ${late.length}個あるので確かめない（${late.map((r) => r.group.name).join('・')}）`,
          );
          return;
        }
        const res = initialLabels(input, scale, actual, results);
        for (const r of results.filter((x) => actual.get(x.group.id)!.labelRoom)) {
          expect(res.get(r.group.id), `${r.group.name}（段1）の名前`).not.toBe('hidden');
        }
      });

      if (c.kind === 'narrow') {
        it(`FB4-1: ${title} — (3) 段4・段5 のグループが1つ以下（375 は2つ以下・段5 は1つ以下）（どれも3周目の内側）、段6 が無く、段3 の数が Sprint 4 の置き方以下。段1・段2・段2.5 のグループは、選んだ時の名前（下か上）が中心・自分・1次の点と名前の箱と重ならず、実際に選ばれる側（§13.4 の段0）も中心・自分・1次の点と、その時の名前に重ならない。段3〜段6 は重なった数を段ごとに記録する（FB2-7-20・FB4-1-01）`, () => {
          const actual = positions(input, scale, c.w, c.h);
          const { results, nearBoxes } = recount(input, scale, c.w, c.h);
          const sprint4 = recount(input, scale, c.w, c.h, { wide: false }).results;
          const { X, Y } = drawable(scale, c.w, c.h);
          const late = results.filter((r) => r.tier === 4 || r.tier === 5);
          // スマホ 375 だけ段4・段5 を2つまで許す（段5 は1つまで）。§14.5 の合格の条件 (3)。375×517・375×513 も 375×373 の条件（§17.5 の 3）
          const limit = c.w === 375 ? 2 : 1;
          expect(
            late.length,
            `段4・段5: ${late.map((r) => `${r.group.name}（段${r.tier}）`).join('・')}`,
          ).toBeLessThanOrEqual(limit);
          const tier5 = late.filter((r) => r.tier === 5);
          expect(tier5.length, `段5: ${tier5.map((r) => r.group.name).join('・')}`).toBeLessThanOrEqual(1);
          expect(
            results.filter((r) => r.tier === 6).map((r) => r.group.name),
            '段6',
          ).toEqual([]);
          // FB4-1-01 (3): 段3 の数は Sprint 4 の置き方（段2.5 なし）以下（§17.5 の合格の条件 2）
          const t3 = results.filter((r) => r.tier === 3).length;
          const t3Before = sprint4.filter((r) => r.tier === 3).length;
          expect(t3, `段3 の数（Sprint 4 の置き方では ${t3Before}）`).toBeLessThanOrEqual(t3Before);
          const tier4 = results.filter((r) => r.tier === 4);
          if (tier4.length > 0) {
            // 段4 のグループの名前と目標からの距離を記録する（§14.5。合否にはしない）
            console.info(
              `FB2-7-20 (3) ${title}: 段4 ${tier4
                .map((r) => {
                  const p = actual.get(r.group.id)!;
                  return `${r.group.name}（目標から ${Math.round(Math.hypot(p.x - r.target.x, p.y - r.target.y))}）`;
                })
                .join('・')}`,
            );
          }
          // 段3〜段6 のうち、選んだ時の名前が中心・自分・1次の点か名前に重なったもの（段ごと。§17.7。落とさない）
          const overlapByTier = new Map<Tier, string[]>();
          for (const r of results) {
            const p = actual.get(r.group.id)!;
            expect(insideRing3(p.x, p.y, scale), `${r.group.name} は3周目の内側`).toBe(true);
            const { side, hits } = selectedOverlaps(input, scale, actual, results, r);
            expect(side, `${r.group.name} を選んだ時の名前`).not.toBe('hidden');
            if (r.tier >= 3) {
              if (hits.length > 0)
                overlapByTier.set(r.tier, [
                  ...(overlapByTier.get(r.tier) ?? []),
                  `${r.group.name}（${hits.join('・')}）`,
                ]);
              continue;
            }
            expect(Math.hypot(p.x - r.target.x, p.y - r.target.y), r.group.name).toBeLessThanOrEqual(reachOf(r.tier));
            if (r.tier !== 1) {
              const ok = (['below', 'above'] as const).some((sd) => {
                const nb = nameBox(p.x, p.y, r.size, r.group.name, sd, scale.zoom);
                return inside(nb, X, Y) && !nearBoxes.some((o) => overlaps(nb, o, CLEAR));
              });
              expect(ok, `${r.group.name}（段${r.tier}）の選んだ時の名前 H8`).toBe(true);
            }
            expect(
              hits,
              `${r.group.name}（段${r.tier}）を選んだ時に出る側（${side}）が中心・自分・1次の点か名前に重なる`,
            ).toEqual([]);
          }
          const t12 = results.filter((r) => r.tier <= 2).length;
          const counts = ([1, 2, 2.5, 3, 4, 5, 6] as const)
            .map((t) => `段${t} ${results.filter((r) => r.tier === t).length}`)
            .join('・');
          const overlapText = ([3, 4, 5, 6] as const)
            .map(
              (t) =>
                `段${t} ${(overlapByTier.get(t) ?? []).length}個（${(overlapByTier.get(t) ?? []).join('・') || 'なし'}）`,
            )
            .join('、');
          console.info(
            `FB4-1-01 (3) ${title}: ${counts}（Sprint 4 の置き方の段3 ${t3Before}）、段1・段2 ${t12}/${results.length}、` +
              `選んだ時の名前が中心・自分・1次に重なる: ${overlapText}`,
          );
        });
      }
    }
  }

  it('FB2-7: 実シードの PC 1024 たたむ（626×441）で「防災テックの会」が段1（§14.5 の合格の条件 (4)）（FB2-7-20）', () => {
    const scale = graphScale(626, 441);
    const input = seedInput(scale, 'seed');
    const bousai = input.groups.find((g) => g.name === '防災テックの会')!;
    expect(positions(input, scale, 626, 441).get(bousai.id)!.labelRoom).toBe(true);
  });

  // Sprint 5（FB4-1-20 (3)(4)・FB4-1-01 (2)。graph-style.md §17.5 の合格の条件 1・§17.6）
  for (const [w, h] of [
    [390, 388],
    [398, 370],
    [375, 517],
    [390, 549],
  ] as const) {
    it(`FB4-1: 実シード（山田 太郎 中心）の ${w}×${h} で「防災テックの会」が段3 でなく（段1・段2・段2.5）、選んだ時の名前が自分・中心・1次の点と名前の箱に重ならない（FB4-1-20 (3)(4)・FB4-1-01 (2)）`, () => {
      const scale = graphScale(w, h);
      const input = seedInput(scale, 'seed');
      const actual = positions(input, scale, w, h);
      const { results } = recount(input, scale, w, h);
      const r = results.find((x) => x.group.name === '防災テックの会')!;
      const p = actual.get(r.group.id)!;
      const dist = Math.round(Math.hypot(p.x - r.target.x, p.y - r.target.y));
      const { side, hits } = selectedOverlaps(input, scale, actual, results, r);
      console.info(
        `FB4-1-20 (3) ${w}×${h}: 防災テックの会は段${r.tier}（目標から ${dist}）、選んだ時の名前は${side}、重なり ${hits.join('・') || 'なし'}`,
      );
      expect([1, 2, 2.5], `防災テックの会の段（目標から ${dist}）`).toContain(r.tier);
      expect(dist).toBeLessThanOrEqual(reachOf(r.tier));
      expect(side).not.toBe('hidden');
      expect(hits).toEqual([]);
    });
  }

  // Sprint 7（T7-6-02・T7-6-06。graph-style.md §17.5 の (b)・§17.6 の「Sprint 7 で足したこと」）: R2 を 192 にして、デモの流れの後の形
  // （'flow'。佐藤 花子が1次）の 375 の幅の3キャンバスで「防災テックの会」を段1・段2・段2.5 にし、選んだ名前を守る
  for (const [w, h] of [
    [375, 513],
    [375, 517],
    [375, 373],
  ] as const) {
    it(`T7-6: デモの流れの後の形（佐藤 花子が1次）の ${w}×${h} で「防災テックの会」が段3〜段6 でなく（段1・段2・段2.5）、選んだ時の名前が中心・自分・1次の点と名前の箱に重ならない（T7-6-02・T7-6-06）`, () => {
      const scale = graphScale(w, h);
      const input = seedInput(scale, 'flow');
      expect(input.persons.find((p) => p.label === '佐藤 花子')!.hop, '前提: 佐藤 花子が1次').toBe(1);
      const actual = positions(input, scale, w, h);
      const { results } = recount(input, scale, w, h);
      const r = results.find((x) => x.group.name === '防災テックの会')!;
      const p = actual.get(r.group.id)!;
      // 位置は数え直しと同じ（H5。段の数え方が実装と食い違っていないことの前提）
      expect({ x: p.x, y: p.y, labelRoom: p.labelRoom }).toEqual({ x: r.x, y: r.y, labelRoom: r.tier === 1 });
      const dist = Math.round(Math.hypot(p.x - r.target.x, p.y - r.target.y));
      const { side, hits } = selectedOverlaps(input, scale, actual, results, r);
      console.info(
        `T7-6-06 flow ${w}×${h}: 防災テックの会は段${r.tier}（目標から ${dist}）、選んだ時の名前は${side}、重なり ${hits.join('・') || 'なし'}`,
      );
      expect([1, 2, 2.5], `防災テックの会の段（目標から ${dist}）`).toContain(r.tier);
      expect(dist).toBeLessThanOrEqual(reachOf(r.tier));
      expect(side).not.toBe('hidden');
      expect(hits).toEqual([]);
    });
  }

  // 記録だけ（§17.5 の合格の条件 1 の「あわせて記録する」。デモの後の形と実機の iPhone の見込み。落とさない）
  // ここの「デモの後の形」は Sprint 3 の D-3・D-4 の形（グループの接続を作った後）。Sprint 5 の会の流れ（D-2 の後）の形は
  // 下の「デモの流れの後の形」（'flow'）で、別の図（sprint-5-C2-review.md 要修正2・提案1）
  it('FB4-1: デモの後の形（Sprint 3 の D-3・D-4 の形。山田 太郎 中心）の 375×517・390×549・398×370 と、実機の見込み 390×380・375×365 の「防災テックの会」の段と選んだ時の名前の重なりを記録する（FB4-1-31 の照らし合わせ用）', () => {
    const lines: string[] = [];
    for (const [w, h, kind] of [
      [375, 517, 'demo'],
      [390, 549, 'demo'],
      [398, 370, 'demo'],
      [390, 380, 'seed'],
      [375, 365, 'seed'],
      [390, 380, 'demo'],
      [375, 365, 'demo'],
    ] as const) {
      const scale = graphScale(w, h);
      const input = seedInput(scale, kind);
      const actual = positions(input, scale, w, h);
      const { results } = recount(input, scale, w, h);
      const r = results.find((x) => x.group.name === '防災テックの会')!;
      const p = actual.get(r.group.id)!;
      const { hits } = selectedOverlaps(input, scale, actual, results, r);
      lines.push(
        `${input.label} ${w}×${h}: 段${r.tier}（目標から ${Math.round(Math.hypot(p.x - r.target.x, p.y - r.target.y))}）・重なり ${hits.join('・') || 'なし'}`,
      );
    }
    expect(lines).toHaveLength(7);
    console.info(`FB4-1-20 記録: ${lines.join(' / ')}`);
  });

  // Sprint 5 サイクル2（sprint-5-C2-dev-debug.md §4 の 1）: デモの流れの後の形（佐藤 花子が1次）を、実測の全画面のキャンバスと
  // 今までのスマホ・PC 1024 開のキャンバスで見る。§17.7 のとおり、段1・段2・段2.5 のグループは選んだ時の名前が中心・自分・1次の
  // 点と名前に重ならないこと（落とす）、段3〜段6 は重なった数を段ごとに記録の出力に残す（落とさない。段3 で重なるのは仕様の範囲）
  for (const [w, h] of [
    [375, 513],
    [390, 545],
    [375, 517],
    [390, 549],
    [375, 373],
    [390, 388],
    [398, 370],
    // サイクル3（sprint-5-C2-review.md 提案1）: PC 1024 開の実測（コンテナの Chromium 398×355・Windows の Chromium 398×377）、
    // 探した後の PC 1024 開（398×328）、実機の iPhone の見込み（390×380・375×365）。375×365 は「試合の日をもっと楽しく」が段3 で
    // 重なり、398×355 は「防災テックの会」が段4（重ならない）になることを記録の出力に残す
    [398, 355],
    [398, 377],
    [398, 328],
    [390, 380],
    [375, 365],
  ] as const) {
    it(`FB4-1: デモの流れの後の形（佐藤 花子が1次）の ${w}×${h} で、段1・段2・段2.5 のグループは選んだ時の名前が中心・自分・1次の点と名前に重ならない。段3〜段6 は重なった数を段ごとに記録する（graph-style.md §17.6・§17.7。FB4-1-01・FB4-1-20）`, () => {
      const scale = graphScale(w, h);
      const input = seedInput(scale, 'flow');
      // 入力の形の確かめ（佐藤 花子が1次で、1次が8人。グループの接続は無い）
      const sato = input.persons.find((p) => p.label === '佐藤 花子')!;
      expect(sato.hop).toBe(1);
      expect(input.persons.filter((p) => p.hop === 1)).toHaveLength(8);
      expect(input.groups.map((g) => g.degree)).toEqual([0, 0, 0, 0]);
      const actual = positions(input, scale, w, h);
      const { results } = recount(input, scale, w, h);
      // 位置は §14.2 の手順の数え直しと同じ（H5。段の数え方が実装と食い違っていないことの前提）
      expect(results.map((r) => ({ name: r.group.name, ...actual.get(r.group.id) }))).toEqual(
        results.map((r) => ({ name: r.group.name, x: r.x, y: r.y, labelRoom: r.tier === 1 })),
      );
      const rows: string[] = [];
      const overlapByTier = new Map<Tier, string[]>();
      for (const r of results) {
        const p = actual.get(r.group.id)!;
        const dist = Math.round(Math.hypot(p.x - r.target.x, p.y - r.target.y));
        const { side, hits } = selectedOverlaps(input, scale, actual, results, r);
        rows.push(`${r.group.name} 段${r.tier}（目標から ${dist}・${side}・重なり ${hits.join('・') || 'なし'}）`);
        expect(side, `${r.group.name} を選んだ時の名前`).not.toBe('hidden');
        if (r.tier >= 3) {
          if (hits.length > 0) overlapByTier.set(r.tier, [...(overlapByTier.get(r.tier) ?? []), r.group.name]);
          continue;
        }
        expect(dist, `${r.group.name}（段${r.tier}）の目標からの距離`).toBeLessThanOrEqual(reachOf(r.tier));
        expect(
          hits,
          `${r.group.name}（段${r.tier}）を選んだ時に出る側（${side}）が中心・自分・1次の点か名前に重なる`,
        ).toEqual([]);
      }
      const counts = ([1, 2, 2.5, 3, 4, 5, 6] as const)
        .map((t) => `段${t} ${results.filter((r) => r.tier === t).length}`)
        .join('・');
      const overlapText = ([3, 4, 5, 6] as const)
        .map((t) => `段${t} ${(overlapByTier.get(t) ?? []).length}個`)
        .join('・');
      console.info(
        `FB4-1-20 デモの流れの後 ${w}×${h}: ${counts}、選んだ時の名前が重なる: ${overlapText} / ${rows.join(' / ')}`,
      );
    });
  }

  // Sprint 5 サイクル3（sprint-5-C3-review.md 提案「シードの直後の4つのグループ」）: シードの直後（山田 太郎 中心）の実機の
  // iPhone の見込み（375×365・390×380）と PC 1024 開の Windows の実測（398×377）で、「防災テックの会」だけでなく4つのグループ
  // すべてを選んだ時の名前の重なりを見る。上の「デモの流れの後の形」のループと同じ形で、段1・段2・段2.5 は重ならないこと（落とす）、
  // 段3〜段6 は重なった数を段ごとに記録の出力に残す（落とさない。§17.7 の範囲。graph-style.md §17.5 の文との照らし合わせ用）
  for (const [w, h] of [
    [375, 365],
    [390, 380],
    [398, 377],
  ] as const) {
    it(`FB4-1: シードの直後（山田 太郎 中心）の ${w}×${h} で、4つのグループすべてについて、段1・段2・段2.5 は選んだ時の名前が中心・自分・1次の点と名前に重ならない。段3〜段6 は重なった数を段ごとに記録する（graph-style.md §17.5・§17.7。FB4-1-01・FB4-1-20）`, () => {
      const scale = graphScale(w, h);
      const input = seedInput(scale, 'seed');
      // 入力の形の確かめ（シードの直後は 1次が7人、グループが4つ）
      expect(input.persons.filter((p) => p.hop === 1)).toHaveLength(7);
      expect(input.groups).toHaveLength(4);
      const actual = positions(input, scale, w, h);
      const { results } = recount(input, scale, w, h);
      expect(results.map((r) => ({ name: r.group.name, ...actual.get(r.group.id) }))).toEqual(
        results.map((r) => ({ name: r.group.name, x: r.x, y: r.y, labelRoom: r.tier === 1 })),
      );
      const rows: string[] = [];
      const overlapByTier = new Map<Tier, string[]>();
      for (const r of results) {
        const p = actual.get(r.group.id)!;
        const dist = Math.round(Math.hypot(p.x - r.target.x, p.y - r.target.y));
        const { side, hits } = selectedOverlaps(input, scale, actual, results, r);
        rows.push(`${r.group.name} 段${r.tier}（目標から ${dist}・${side}・重なり ${hits.join('・') || 'なし'}）`);
        expect(side, `${r.group.name} を選んだ時の名前`).not.toBe('hidden');
        if (r.tier >= 3) {
          if (hits.length > 0) overlapByTier.set(r.tier, [...(overlapByTier.get(r.tier) ?? []), r.group.name]);
          continue;
        }
        expect(dist, `${r.group.name}（段${r.tier}）の目標からの距離`).toBeLessThanOrEqual(reachOf(r.tier));
        expect(
          hits,
          `${r.group.name}（段${r.tier}）を選んだ時に出る側（${side}）が中心・自分・1次の点か名前に重なる`,
        ).toEqual([]);
      }
      const counts = ([1, 2, 2.5, 3, 4, 5, 6] as const)
        .map((t) => `段${t} ${results.filter((r) => r.tier === t).length}`)
        .join('・');
      const overlapText = ([3, 4, 5, 6] as const)
        .map(
          (t) =>
            `段${t} ${(overlapByTier.get(t) ?? []).length}個（${(overlapByTier.get(t) ?? []).join('・') || 'なし'}）`,
        )
        .join('、');
      console.info(
        `FB4-1-20 シードの直後 ${w}×${h}: ${counts}、選んだ時の名前が重なる: ${overlapText} / ${rows.join(' / ')}`,
      );
    });
  }

  // §14.5 の合格の条件 (6)（Sprint 4 の図の見直しで足した）。groupPositions の結果のグループを入れた最初の表示の間引きで数える
  for (const c of CANVASES.filter((x) => x.kind !== 'pc-wide')) {
    const must = c.w === 390;
    it(`FB2-7: ${c.label}・実シード（山田 太郎 中心）— (6) 最初の表示（候補なし・選択なし）で 1次の名前が ${must ? '7人とも出る' : '何人出るかを記録する'}（§14.5 の合格の条件 (6)）（FB2-7-20・S2-4-30）`, () => {
      const scale = graphScale(c.w, c.h);
      const input = seedInput(scale, 'seed');
      const actual = positions(input, scale, c.w, c.h);
      const { results } = recount(input, scale, c.w, c.h);
      const res = initialLabels(input, scale, actual, results);
      const first = input.persons.filter((p) => p.hop === 1);
      const shown = first.filter((p) => res.get(p.id) !== 'hidden');
      const hidden = first.filter((p) => res.get(p.id) === 'hidden').map((p) => p.label);
      const groupsShown = results.filter((r) => res.get(r.group.id) !== 'hidden').length;
      console.info(
        `FB2-7-20 (6) ${c.label}: 1次の名前 ${shown.length}/${first.length}（隠れた人: ${hidden.join('・') || 'なし'}）、` +
          `グループの名前 ${groupsShown}/${results.length}`,
      );
      expect(first).toHaveLength(7);
      if (must) expect(hidden).toEqual([]);
    });
  }

  it('FB2-7: キャンバスの大きさが 0（jsdom）でも、すべてのグループに有限の位置と labelRoom（真偽）を返す（FB2-7-20）', () => {
    const scale = graphScale(0, 0);
    const input = seedLikeInput('5つ', SEED_LIKE_GROUPS5, scale);
    const res = positions(input, scale, 0, 0);
    for (const g of input.groups) {
      const p = res.get(g.id)!;
      expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
      expect(typeof p.labelRoom).toBe('boolean');
    }
  });
});

describe('接続だけのグループの置き場所（graph-style.md §16。T4-3-21）', () => {
  for (const [w, h] of [
    [828, 471],
    [390, 388],
  ] as const) {
    for (const kind of [
      '接続だけ（範囲内にメンバーがいない・中心とだけ接続）',
      'メンバーが中心1人（G5 の形）',
    ] as const) {
      it(`T4-3: ${w}×${h}・${kind} — (1) 位置が (0,0) でない (2) 四角の箱（間 4）が中心の点と名前の箱に重ならない (3) 数え直した段1 の目標に一番近い点と同じ (4) 目標から 96 以内（T4-3-21）`, () => {
        const scale = graphScale(w, h);
        const center: Person = {
          id: 'c',
          hop: 0,
          x: 0,
          y: 0,
          size: nodeSize(0, true, scale.node),
          label: 'あなた（山田 太郎）',
          degree: 1,
        };
        const input: Input = {
          label: kind,
          persons: [center],
          groups: [{ id: 'g', name: '防災テックの会', degree: kind.startsWith('接続') ? 1 : 0 }],
          lines: [{ group: 'g', peer: 'c' }],
          selfId: 'c',
          centerId: 'c',
        };
        const p = positions(input, scale, w, h).get('g')!;
        const { results, centerBoxes } = recount(input, scale, w, h);
        const r = results[0]!;
        expect(p.x !== 0 || p.y !== 0).toBe(true);
        const db = dot(p.x, p.y, r.size);
        expect(centerBoxes.length).toBeGreaterThanOrEqual(2);
        expect(centerBoxes.some((o) => overlaps(db, o, CLEAR))).toBe(false);
        expect(r.tier).toBe(1);
        expect({ x: p.x, y: p.y }).toEqual({ x: r.x, y: r.y });
        expect(Math.hypot(p.x, p.y)).toBeLessThanOrEqual(R);
      });
    }
  }
});

// ---- 計算の重さ（コードレビュー C1 要修正1・PG-6-24。Sprint 4 でも同じ上限）----

function busyFor(ms: number) {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    // 主スレッドを使う
  }
}

function fastestMs(run: () => void, rounds = 7, warmup = 2): number {
  for (let i = 0; i < warmup; i += 1) run();
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < rounds; i += 1) {
    const t0 = performance.now();
    run();
    best = Math.min(best, performance.now() - t0);
  }
  return best;
}

describe('groupPositions の計算の重さ（PG-6-24）', () => {
  const { groups, lines } = largeGroups(20);
  for (const c of [
    { label: '大きい画面の PC 1800×1000', w: 1800, h: 1000, limitMs: 100 },
    { label: '2400×1300', w: 2400, h: 1300, limitMs: 150 },
  ]) {
    it(`PG-6: ${c.label}・人 60人・グループ 20個 — 1回の計算が ${c.limitMs}ms 以内（暖まりの後の7回のうち一番速い回）（PG-6-24）`, () => {
      const scale = graphScale(c.w, c.h);
      const persons = personsByCounts(scale, LARGE_COUNTS).map((p) => ({ ...p, degree: 4 }));
      const input: Input = { label: '', persons, groups, lines, selfId: 'p0-00', centerId: 'p0-00' };
      const ms = fastestMs(() => positions(input, scale, c.w, c.h));
      expect(ms, `${Math.round(ms)}ms`).toBeLessThanOrEqual(c.limitMs);
    }, 60_000);
  }

  it('PG-6: 時間の判定の確かめ — どの回も上限より重い処理（主スレッドを 150ms 使う）は、一番速い回でも 100ms を超える（PG-6-24）', () => {
    expect(fastestMs(() => busyFor(150), 3, 1)).toBeGreaterThan(100);
  });
});
