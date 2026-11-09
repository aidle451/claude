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
type Tier = 1 | 2 | 3 | 4 | 5 | 6;
type Input = { label: string; persons: Person[]; groups: Group[]; lines: Line[]; selfId: string; centerId: string };

const R = 96; // --graph-group-reach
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
 * ほかのグループは段5 で入れる（最初の表示の拡大率 z）
 */
function selectedSide(
  input: Input,
  scale: GraphScale,
  actual: Map<string, Placed>,
  results: { group: Group; size: number }[],
  selected: string,
): 'below' | 'above' | 'hidden' {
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
  const res = (placeLabels as unknown as (i: unknown[], z: number) => Map<string, 'below' | 'above' | 'hidden'>)(
    items,
    scale.zoom,
  );
  return res.get(selected)!;
}

/** 内側の点（自分・中心・1次）の点の箱 */
function innerDots(input: Input): Box[] {
  return input.persons
    .filter((p) => {
      const t = personTier(p, input);
      return t === 1 || t === 2 || t === 4;
    })
    .map((p) => dot(p.x, p.y, p.size));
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
function recount(input: Input, scale: GraphScale, w: number, h: number) {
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
    // 段1〜段4（3周目の内側）
    for (const tier of [1, 2, 3, 4] as const) {
      for (const c of cands) {
        if (!insideRing3(c.x, c.y, scale)) continue;
        if (tier <= 3 && c.dist > R) continue;
        if (hitCount(obstacles, c.x, c.y, s) > 0) continue;
        if (tier === 1) {
          // 名前の箱（下）は外側の人の点を除くぶつかる物と比べる
          const nb = nameBox(c.x, c.y, s, g.name, 'below', z);
          if (!inside(nb, X, Y) || obstacles.hard.some((o) => overlaps(nb, o, CLEAR))) continue;
        }
        if (tier === 2) {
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

/** 実シード（山田 太郎 中心）。centerOnly で中心だけがメンバーのグループを足す。demo でデモの後の形（§10.6.1 の2） */
function seedInput(scale: GraphScale, kind: 'seed' | 'centerOnly' | 'demo'): Input {
  const satoIndex = SEED_YAMADA_NODES.findIndex(([name]) => name === '佐藤 花子');
  const network = {
    center: seedNodeId(0),
    nodes: SEED_YAMADA_NODES.map(([name, hop, degree], i) => ({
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
  const lines: Line[] = SEED_YAMADA_MEMBERSHIPS.map(([g, p]) => ({ group: seedGroupId(g), peer: seedNodeId(p) }));
  if (kind === 'centerOnly') {
    groups.push({ id: 'seed-g9', name: '確認の会', degree: 0 });
    lines.push({ group: 'seed-g9', peer: seedNodeId(0) });
  }
  if (kind === 'demo')
    lines.push({ group: groups.find((g) => g.name === '防災テックの会')!.id, peer: seedNodeId(satoIndex) });
  const label = kind === 'seed' ? '実シード' : kind === 'centerOnly' ? '実シード＋中心だけのグループ' : 'デモの後の形';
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
  ];
}

/** 入力 1（§14.5 の合格の条件 (2)。5つ・4つ・6つ・実シード） */
const INPUT1 = ['5つ', '4つ', '6つ', '実シード'];

const CANVASES: { label: string; w: number; h: number; kind: 'pc-wide' | 'narrow' | 'small' }[] = [
  { label: 'PC 1280 左を開く 552×450', w: 552, h: 450, kind: 'pc-wide' },
  { label: 'PC 1280 左をたたむ 828×471', w: 828, h: 471, kind: 'pc-wide' },
  { label: 'PC 1024 左をたたむ 626×441', w: 626, h: 441, kind: 'pc-wide' },
  { label: 'PC 1024 左を開く 398×370', w: 398, h: 370, kind: 'narrow' },
  { label: 'スマホ 390×388', w: 390, h: 388, kind: 'narrow' },
  { label: 'スマホ 375×373', w: 375, h: 373, kind: 'narrow' },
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

      it(`FB2-7: ${title} — H8: 段2 のグループは、選んだ時の名前の箱（下か上）が描ける範囲に入り、中心・自分・1次の点と名前の箱と重ならない（FB2-7-20）`, () => {
        const actual = positions(input, scale, c.w, c.h);
        const { results, nearBoxes } = recount(input, scale, c.w, c.h);
        const { X, Y } = drawable(scale, c.w, c.h);
        for (const r of results.filter((x) => x.tier === 2)) {
          const p = actual.get(r.group.id)!;
          const ok = (['below', 'above'] as const).some((side) => {
            const nb = nameBox(p.x, p.y, r.size, r.group.name, side, scale.zoom);
            return inside(nb, X, Y) && !nearBoxes.some((o) => overlaps(nb, o, CLEAR));
          });
          expect(ok, r.group.name).toBe(true);
        }
      });

      if (c.kind === 'pc-wide' && INPUT1.includes(input.label)) {
        if (c.w === 552) {
          it(`FB2-7: ${title} — (2) 全部のグループが段1〜段3（目標から 96 以内）で、段1 が半分以上（左のペインで狭くなったキャンバス。§14.5 の合格の条件 (2)）（FB2-7-20）`, () => {
            const actual = positions(input, scale, c.w, c.h);
            const { results } = recount(input, scale, c.w, c.h);
            for (const r of results) {
              const p = actual.get(r.group.id)!;
              expect(r.tier, `${r.group.name} の段`).toBeLessThanOrEqual(3);
              expect(Math.hypot(p.x - r.target.x, p.y - r.target.y), r.group.name).toBeLessThanOrEqual(R);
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
        it(`FB2-7: ${title} — (3) 段4・段5 のグループが1つ以下（375×373 は2つ以下・段5 は1つ以下）（どれも3周目の内側）。段1・段2 のグループは、選んだ時の名前（下か上）が中心・自分・1次の点と名前の箱と重ならず、実際に選ばれる側（§13.4 の段0）も内側の点に重ならない。段3 の数と、段1・段2 が半分以上かは記録する（FB2-7-20）`, () => {
          const actual = positions(input, scale, c.w, c.h);
          const { results, nearBoxes } = recount(input, scale, c.w, c.h);
          const { X, Y } = drawable(scale, c.w, c.h);
          const inner = innerDots(input);
          const z = scale.zoom;
          const late = results.filter((r) => r.tier === 4 || r.tier === 5);
          // スマホ 375×373 だけ段4・段5 を2つまで許す（段5 は1つまで）。§14.5 の合格の条件 (3)
          const limit = c.w === 375 ? 2 : 1;
          expect(
            late.length,
            `段4・段5: ${late.map((r) => `${r.group.name}（段${r.tier}）`).join('・')}`,
          ).toBeLessThanOrEqual(limit);
          const tier5 = late.filter((r) => r.tier === 5);
          expect(tier5.length, `段5: ${tier5.map((r) => r.group.name).join('・')}`).toBeLessThanOrEqual(1);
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
          const tier3: string[] = [];
          const tier3Overlap: string[] = [];
          for (const r of results) {
            const p = actual.get(r.group.id)!;
            expect(insideRing3(p.x, p.y, scale), `${r.group.name} は3周目の内側`).toBe(true);
            if (r.tier > 3) continue;
            expect(Math.hypot(p.x - r.target.x, p.y - r.target.y), r.group.name).toBeLessThanOrEqual(R);
            const side = selectedSide(input, scale, actual, results, r.group.id);
            expect(side, `${r.group.name} を選んだ時の名前`).not.toBe('hidden');
            const shownBox = nameBox(p.x, p.y, r.size, r.group.name, side === 'above' ? 'above' : 'below', z);
            const shownOverlaps = inner.some((o) => overlaps(shownBox, o, 2 / z));
            if (r.tier === 3) {
              // 段3 は選んだ時の名前の重なりを問わない（§14.2 の 5 の注）。数と、内側の点に重なる数を記録する（§14.5）
              tier3.push(r.group.name);
              if (shownOverlaps) tier3Overlap.push(r.group.name);
              continue;
            }
            const ok = (['below', 'above'] as const).some((s) => {
              const nb = nameBox(p.x, p.y, r.size, r.group.name, s, z);
              return inside(nb, X, Y) && !nearBoxes.some((o) => overlaps(nb, o, CLEAR));
            });
            expect(ok, `${r.group.name}（段${r.tier}）の選んだ時の名前 H8`).toBe(true);
            expect(shownOverlaps, `${r.group.name}（段${r.tier}）を選んだ時に出る側（${side}）が内側の点に重なる`).toBe(
              false,
            );
          }
          const t12 = results.filter((r) => r.tier <= 2).length;
          const counts = [1, 2, 3, 4, 5, 6].map((t) => results.filter((r) => r.tier === t).length).join('/');
          console.info(
            `FB2-7-20 (3) ${title}: 段1〜6 ${counts}、段1・段2 ${t12}/${results.length}（半分以上か: ${t12 * 2 >= results.length ? 'はい' : 'いいえ'}）、` +
              `段3 ${tier3.length}個（${tier3.join('・') || 'なし'}）、` +
              `うち選んだ時の名前が内側の点に重なる ${tier3Overlap.length}個（${tier3Overlap.join('・') || 'なし'}）`,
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
