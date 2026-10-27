// ピアグループの置き場所の関数のテスト。受入条件 PG-6-24（graph-style.md §4.6 の性質 G1〜G9、§9.2 の決まった入力）
// 関数の名前と置き場所は仕様の例のとおり packages/web/src/graph/group-layout.ts とする:
//   groupPositions(groups, memberships, persons: { id, hop, x, y, size, label }[], scale, canvas)
//     → Map<groupId, { x, y, labelRoom }>（サイクル2 で labelRoom を足した。§4.6.2 の9）
//   labelWidth(text) → min(96, 文字の幅の合計) + 4（U+0000〜U+00FF と半角カナは 7、それ以外は 12）
//
// 確かめ方（サイクル2 で段に合わせて書き直した。§9.2「今のテストの比べ方を段に合わせて直す」）:
// §4.6.2・§4.6.3 の手順（候補の点・輪をまたがない・ぶつかる物と間 4・「中心の箱」「中心と1次の箱」・(A) 段1→段2a→段2b→段3→段4、
// (B) 段B1→段B2→段3→段4・並び）をこのテストの中で数え直し、実装の位置と labelRoom が「数え直した段の中で一番よい候補」と同じかを照らす。
// 段の数の期待値は developer の実装の前の計算（sprint-2-C2-layout-calc2.md §3.1）と同じ値で、位置は直書きしない。
// スマホのキャンバスでグループが3周目の外に置かれることは期待値にしない（図の形から決まる結果で、守る性質ではないため。PG-6-24）
import { describe, expect, it } from 'vitest';
import { toGraphElements } from './elements';
import { groupPositions, labelWidth } from './group-layout';
import { labelVisibility } from './labels';
import { type Hop, ringRadius } from './layout';
import { type GraphScale, graphScale } from './scale';
import { nodeSize } from './size';
import { GRAPH_TOKENS } from './tokens';
import { LARGE_COUNTS, largeGroups, personsByCounts } from '../test/group-layout-input';

const SEED_COUNTS = [1, 7, 21, 19];
const CENTER = 'p0-00';
const LABEL_H = 20;

type Person = { id: string; hop: number; x: number; y: number; size: number; label: string };
type Group = { id: string; name: string; memberCount: number };
type Line = { group: string; peer: string };
type Box = { x: number; y: number; w: number; h: number };
type Tier = '1' | '2a' | '2b' | 'B1' | 'B2' | '3' | '4';
type Placed = { x: number; y: number; labelRoom: boolean };

/** シードと同じ人数の図（中心1・1次7・2次21・3次19）。名前の幅はふつう 56、中心は 100。degree 4 */
function seedLikePersons(scale: GraphScale): Person[] {
  return personsByCounts(scale, SEED_COUNTS);
}

/** §9.2 の決まった入力（network の groups と同じ name の文字コード順） */
const GROUPS5: { group: Group; members: string[] }[] = [
  { group: { id: 'g-lab', name: 'まちの実証実験ラボ', memberCount: 3 }, members: ['p3-14'] },
  {
    group: { id: 'g-kodomo', name: '子どもの居場所づくり', memberCount: 4 },
    members: ['p1-05', 'p2-15', 'p3-03', 'p3-16'],
  },
  { group: { id: 'g-new', name: '新しい会', memberCount: 1 }, members: ['p0-00'] },
  { group: { id: 'g-match', name: '試合の日をもっと楽しく', memberCount: 3 }, members: ['p2-01', 'p2-02', 'p3-08'] },
  { group: { id: 'g-bousai', name: '防災テックの会', memberCount: 4 }, members: ['p0-00', 'p1-02', 'p2-07', 'p3-11'] },
];
/** 4つ: 5つから「新しい会」を除いたもの（§9.2 の実装の前の計算の入力） */
const GROUPS4 = GROUPS5.filter((x) => x.group.id !== 'g-new');
/** 6つ: 5つから「新しい会」を除き、中心だけがメンバーの「確認の会」「API確認の会」を足したもの（動作確認 C1 の再現。§9.2「サイクル2 で足す入力」） */
const GROUPS6 = [
  ...GROUPS4,
  { group: { id: 'g-check', name: '確認の会', memberCount: 1 }, members: ['p0-00'] },
  { group: { id: 'g-api', name: 'API確認の会', memberCount: 1 }, members: ['p0-00'] },
].sort((a, b) => (a.group.name < b.group.name ? -1 : a.group.name > b.group.name ? 1 : 0));

type Input = { label: string; groups: { group: Group; members: string[] }[] };
const INPUTS: Input[] = [
  { label: '5つ', groups: GROUPS5 },
  { label: '4つ', groups: GROUPS4 },
  { label: '6つ', groups: GROUPS6 },
];

/** 段の数の期待値（sprint-2-C2-layout-calc2.md §3.1。graph-style.md §9.2）。B2 の行はそのグループの名前も書く */
type TierCount = Partial<Record<Tier, number>>;
const CANVASES: { label: string; w: number; h: number; mode: 'A' | 'B'; tiers: Record<string, TierCount> }[] = [
  { label: 'PC 869×465', w: 869, h: 465, mode: 'A', tiers: { '5つ': { 1: 5 }, '4つ': { 1: 4 }, '6つ': { 1: 6 } } },
  {
    label: 'PC 870×458（1280×800 の実測）',
    w: 870,
    h: 458,
    mode: 'A',
    tiers: { '5つ': { 1: 5 }, '4つ': { 1: 4 }, '6つ': { 1: 6 } },
  },
  {
    label: 'PC 1024×768 のキャンバス 614×433',
    w: 614,
    h: 433,
    mode: 'A',
    tiers: { '5つ': { 1: 4, '2a': 1 }, '4つ': { 1: 3, '2a': 1 }, '6つ': { 1: 5, '2a': 1 } },
  },
  {
    label: 'PC で一覧を開いた時 869×318',
    w: 869,
    h: 318,
    mode: 'B',
    tiers: { '5つ': { B1: 5 }, '4つ': { B1: 4 }, '6つ': { B1: 6 } },
  },
  {
    label: 'スマホ 390×388',
    w: 390,
    h: 388,
    mode: 'B',
    tiers: { '5つ': { B1: 5 }, '4つ': { B1: 4 }, '6つ': { B1: 6 } },
  },
  {
    label: 'スマホ 375×373（375×812）',
    w: 375,
    h: 373,
    mode: 'B',
    tiers: { '5つ': { B1: 5 }, '4つ': { B1: 4 }, '6つ': { B1: 5, B2: 1 } },
  },
  {
    label: 'スマホ 320×318',
    w: 320,
    h: 318,
    mode: 'B',
    tiers: { '5つ': { B1: 5 }, '4つ': { B1: 4 }, '6つ': { B1: 5, B2: 1 } },
  },
];

/** 段2a・段2b・段B2 に当たるグループの名前の期待値（計算の結果。それ以外は段1 か段B1） */
const NAMED_TIERS: Record<string, Partial<Record<Tier, string[]>>> = {
  'PC 1024×768 のキャンバス 614×433': { '2a': ['防災テックの会'] },
  'スマホ 375×373（375×812）/6つ': { B2: ['試合の日をもっと楽しく'] },
  'スマホ 320×318/6つ': { B2: ['試合の日をもっと楽しく'] },
};

// ---- §4.6.2・§4.6.3 の手順を数え直す道具 ----

/** 文字の幅（labelWidth の期待値の式。テストの中で独立に書く） */
function expectedLabelWidth(text: string): number {
  let sum = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    sum += cp <= 0xff || (cp >= 0xff61 && cp <= 0xff9f) ? 7 : 12;
  }
  return Math.min(96, sum) + 4;
}

function overlaps(a: Box, b: Box, clearance: number): boolean {
  return Math.abs(a.x - b.x) < (a.w + b.w) / 2 + clearance && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + clearance;
}

function pointBox(g: Group, pos: { x: number; y: number }, scale: GraphScale): Box {
  const s = nodeSize(g.memberCount, false, scale.node);
  return { x: pos.x, y: pos.y, w: s + 12, h: s + 12 };
}

/** 選んだ時に出る名前の箱（§4.6.2 の3） */
function nameBox(g: Group, pos: { x: number; y: number }, scale: GraphScale): Box {
  const s = nodeSize(g.memberCount, false, scale.node);
  return { x: pos.x, y: pos.y + s / 2 + 4 + 10, w: expectedLabelWidth(g.name), h: LABEL_H };
}

/** 人の箱（点と、最初に出る名前）。center・near は「中心の箱」「中心と1次の箱」（§4.6.2 の4） */
function personBoxes(persons: Person[], scale: GraphScale): { all: Box[]; center: Box[]; near: Box[] } {
  const vis = labelVisibility(scale.ringY, scale.zoom);
  const all: Box[] = [];
  const center: Box[] = [];
  const near: Box[] = [];
  for (const p of persons) {
    const boxes: Box[] = [{ x: p.x, y: p.y, w: p.size + 12, h: p.size + 12 }];
    const shown = p.hop <= 1 ? vis.main : vis.sub;
    if (shown) boxes.push({ x: p.x, y: p.y + p.size / 2 + 4 + 10, w: expectedLabelWidth(p.label), h: LABEL_H });
    all.push(...boxes);
    if (p.hop === 0) center.push(...boxes);
    if (p.hop <= 1) near.push(...boxes);
  }
  return { all, center, near };
}

/** 描ける範囲（§4.6.2 の1） */
function drawable(scale: GraphScale, w: number, h: number): { X: number; Y: number } {
  const P = GRAPH_TOKENS.fitPadding;
  return { X: (w / 2 - P) / scale.zoom, Y: (h / 2 - P) / scale.zoom };
}

/** グループの点の箱の周の点（4つの角と各辺を8等分した点）が、どの輪についても全部内側か全部外側か（§4.6.2 の6。G1） */
function crossesRing(box: Box, scale: GraphScale): boolean {
  const pts: [number, number][] = [];
  const x0 = box.x - box.w / 2;
  const y0 = box.y - box.h / 2;
  for (let k = 0; k <= 8; k += 1) {
    const f = k / 8;
    pts.push([x0 + box.w * f, y0], [x0 + box.w * f, y0 + box.h], [x0, y0 + box.h * f], [x0 + box.w, y0 + box.h * f]);
  }
  for (const k of [1, 2, 3] as Hop[]) {
    const rx = ringRadius(k, scale.ringX);
    const ry = ringRadius(k, scale.ringY);
    const signs = pts.map(([x, y]) => Math.sign((x / rx) ** 2 + (y / ry) ** 2 - 1));
    if (signs.some((s) => s === 0)) return true;
    if (signs.some((s) => s !== signs[0])) return true;
  }
  return false;
}

function inside(boxes: Box[], X: number, Y: number): boolean {
  return boxes.every((b) => b.x - b.w / 2 >= -X && b.x + b.w / 2 <= X && b.y - b.h / 2 >= -Y && b.y + b.h / 2 <= Y);
}

/** 箱が、ぶつかる物のうちいくつと重なるか（間 groupClearance） */
function overlapCount(box: Box, obstacles: Box[]): number {
  const clearance = GRAPH_TOKENS.groupClearance;
  return obstacles.filter((o) => overlaps(box, o, clearance)).length;
}

type Recounted = { group: Group; x: number; y: number; tier: Tier };

/**
 * §4.6.2・§4.6.3 の手順で、groups の順に1つずつ置き直す。
 * 一番上の段（(A) は段1、(B) は段B1）は、近い順に見て最初に当たった候補で止める（§4.6.3.1。結果は全部を調べた時と同じ）
 */
function recount(groups: Group[], lines: Line[], persons: Person[], scale: GraphScale, w: number, h: number) {
  const modeA = labelVisibility(scale.ringY, scale.zoom).sub;
  const grid = GRAPH_TOKENS.groupGrid;
  const { X, Y } = drawable(scale, w, h);
  const people = personBoxes(persons, scale);
  const obstacles = [...people.all];
  const byId = new Map(persons.map((p) => [p.id, p]));
  const pointsBySize = new Map<number, { x: number; y: number }[]>();
  const out: Recounted[] = [];
  for (const g of groups) {
    const size = nodeSize(g.memberCount, false, scale.node);
    let points = pointsBySize.get(size);
    if (!points) {
      points = [];
      for (let i = Math.ceil(-X / grid); i * grid <= X; i += 1) {
        for (let j = Math.ceil(-Y / grid); j * grid <= Y; j += 1) {
          const pos = { x: i * grid, y: j * grid };
          const pb = pointBox(g, pos, scale);
          if (inside([pb], X, Y) && !crossesRing(pb, scale)) points.push(pos);
        }
      }
      pointsBySize.set(size, points);
    }
    const ms = lines.filter((l) => l.group === g.id).map((l) => byId.get(l.peer)!);
    const target = { x: ms.reduce((s, p) => s + p.x, 0) / ms.length, y: ms.reduce((s, p) => s + p.y, 0) / ms.length };
    // 距離は 100万分の1 に丸めた整数で比べ、同じ値なら y・x の順で決める（§4.6.2 の8）
    const cands = points
      .map((pos) => ({ ...pos, d: Math.round(Math.hypot(pos.x - target.x, pos.y - target.y) * 1e6) }))
      .sort((a, b) => a.d - b.d || a.y - b.y || a.x - b.x);
    let top: { x: number; y: number } | null = null;
    let second: { x: number; y: number } | null = null; // (A) 段2a
    let pointOnly: { x: number; y: number } | null = null; // (A) 段2b・(B) 段B2
    let t3: { x: number; y: number; n: number } | null = null;
    let t4: { x: number; y: number; n: number } | null = null;
    for (const c of cands) {
      const pb = pointBox(g, c, scale);
      const nb = nameBox(g, c, scale);
      const n = overlapCount(pb, obstacles);
      const nameInside = inside([nb], X, Y);
      const nameClearOfNear = overlapCount(nb, people.near) === 0;
      if (modeA) {
        if (n === 0 && nameInside && overlapCount(nb, obstacles) === 0) {
          top = c;
          break;
        }
        if (second === null && n === 0 && nameInside && nameClearOfNear) second = c;
      } else if (n === 0 && nameInside && nameClearOfNear) {
        top = c;
        break;
      }
      if (pointOnly === null && n === 0) pointOnly = c;
      if (overlapCount(pb, people.center) === 0 && (t3 === null || n < t3.n)) t3 = { x: c.x, y: c.y, n };
      if (t4 === null || n < t4.n) t4 = { x: c.x, y: c.y, n };
    }
    let chosen: { x: number; y: number };
    let tier: Tier;
    if (top) [chosen, tier] = [top, modeA ? '1' : 'B1'];
    else if (modeA && second) [chosen, tier] = [second, '2a'];
    else if (pointOnly) [chosen, tier] = [pointOnly, modeA ? '2b' : 'B2'];
    else if (t3) [chosen, tier] = [t3, '3'];
    else if (t4) [chosen, tier] = [t4, '4'];
    else throw new Error(`${g.name} に候補が1つもありません`);
    out.push({ group: g, x: chosen.x, y: chosen.y, tier });
    // §4.6.2 の9: 置いたグループの点の箱（段1 なら名前も）をぶつかる物に足す
    obstacles.push(pointBox(g, chosen, scale));
    if (tier === '1') obstacles.push(nameBox(g, chosen, scale));
  }
  return { modeA, X, Y, people, results: out };
}

function inputOf(groups: { group: Group; members: string[] }[]) {
  return {
    list: groups.map((x) => x.group),
    lines: groups.flatMap((x) => x.members.map((peer) => ({ group: x.group.id, peer }))),
  };
}

function run(w: number, h: number, groups = GROUPS5) {
  const scale = graphScale(w, h);
  const persons = seedLikePersons(scale);
  const { list, lines } = inputOf(groups);
  const positions = groupPositions(list, lines, persons, scale, { width: w, height: h }) as Map<string, Placed>;
  return { scale, persons, positions, list, lines };
}

function tierCounts(results: Recounted[]): TierCount {
  const out: TierCount = {};
  for (const r of results) out[r.tier] = (out[r.tier] ?? 0) + 1;
  return out;
}

describe('labelWidth（graph-style.md §4.6.2 の3）', () => {
  const cases: [string, number][] = [
    ['防災テックの会', 7 * 12 + 4],
    ['abc', 3 * 7 + 4],
    ['ｱｲｳ', 3 * 7 + 4],
    ['人物1-02', 2 * 12 + 4 * 7 + 4],
    ['あなた（山田 太郎）', 100],
    ['試合の日をもっと楽しく試合の日をもっと楽しく', 100],
  ];
  for (const [text, w] of cases) {
    it(`PG-6: 「${text}」の幅は ${w}（PG-6-24）`, () => {
      expect(labelWidth(text)).toBe(w);
    });
  }
});

describe('数え直しの前提（テストの道具が計算の結果と合うこと。PG-6-24）', () => {
  for (const c of CANVASES) {
    for (const input of INPUTS) {
      it(`PG-6: ${c.label}・${input.label} — 数え直しで (${c.mode}) になり、段の数が実装の前の計算（calc2 §3.1）と同じ ${JSON.stringify(c.tiers[input.label])}。段3・段4 は無い（PG-6-24）`, () => {
        const scale = graphScale(c.w, c.h);
        const persons = seedLikePersons(scale);
        const { list, lines } = inputOf(input.groups);
        const { modeA, results } = recount(list, lines, persons, scale, c.w, c.h);
        expect(modeA ? 'A' : 'B').toBe(c.mode);
        expect(tierCounts(results)).toEqual(c.tiers[input.label]);
        const named = NAMED_TIERS[`${c.label}/${input.label}`] ?? NAMED_TIERS[c.label] ?? {};
        for (const [tier, names] of Object.entries(named)) {
          expect(results.filter((r) => r.tier === tier).map((r) => r.group.name)).toEqual(names);
        }
      });
    }
  }
});

describe('groupPositions の性質（PG-6-24。G1〜G9）', () => {
  for (const c of CANVASES) {
    for (const input of INPUTS) {
      const title = `${c.label}・${input.label}`;

      it(`PG-6: ${title} — 各グループの位置と labelRoom が、§4.6.2・§4.6.3 の手順で数え直した段の一番よい候補と同じ（段1 だけ labelRoom true。G5・G7）（PG-6-24）`, () => {
        const { scale, persons, positions, list, lines } = run(c.w, c.h, input.groups);
        const { results } = recount(list, lines, persons, scale, c.w, c.h);
        const actual = results.map((r) => ({ name: r.group.name, ...positions.get(r.group.id) }));
        const expected = results.map((r) => ({ name: r.group.name, x: r.x, y: r.y, labelRoom: r.tier === '1' }));
        expect(actual).toEqual(expected);
      });

      it(`PG-6: ${title} — G1（どの輪もまたがない）と G3（点と、labelRoom が true なら名前の箱が描ける範囲に入る）（PG-6-24）`, () => {
        const { scale, positions, list } = run(c.w, c.h, input.groups);
        const { X, Y } = drawable(scale, c.w, c.h);
        expect([...positions.keys()].sort()).toEqual(list.map((g) => g.id).sort());
        for (const g of list) {
          const p = positions.get(g.id)!;
          const boxes = [pointBox(g, p, scale), ...(p.labelRoom ? [nameBox(g, p, scale)] : [])];
          expect(crossesRing(boxes[0]!, scale), `${g.name} が輪をまたぐ`).toBe(false);
          expect(inside(boxes, X, Y), `${g.name} が描ける範囲の外に出る`).toBe(true);
        }
      });

      it(`PG-6: ${title} — G2: 段3・段4 が無いので、段1 のグループは点と名前の箱が、ほかは点の箱が、人の点・最初に出る人の名前・ほかのグループの点・（labelRoom が true の）名前と重ならない（PG-6-24）`, () => {
        const { scale, persons, positions, list } = run(c.w, c.h, input.groups);
        const people = personBoxes(persons, scale);
        const placedOthers = (self: Group): Box[] =>
          list
            .filter((g) => g.id !== self.id)
            .flatMap((g) => {
              const p = positions.get(g.id)!;
              return [pointBox(g, p, scale), ...(p.labelRoom ? [nameBox(g, p, scale)] : [])];
            });
        const overlapped: string[] = [];
        for (const g of list) {
          const p = positions.get(g.id)!;
          const mine = [pointBox(g, p, scale), ...(p.labelRoom ? [nameBox(g, p, scale)] : [])];
          const against = [...people.all, ...placedOthers(g)];
          if (mine.some((b) => overlapCount(b, against) > 0)) overlapped.push(g.name);
        }
        expect(overlapped).toEqual([]);
      });

      it(`PG-6: ${title} — G7: ${c.mode === 'B' ? '(B) なのでどのグループも labelRoom が false' : '(A) で段1 の候補があるグループは labelRoom が true'}。どのグループの点の箱も中心の人の点・名前の箱と重ならない（PG-6-24）`, () => {
        const { scale, persons, positions, list } = run(c.w, c.h, input.groups);
        const people = personBoxes(persons, scale);
        if (c.mode === 'B') {
          expect(list.filter((g) => positions.get(g.id)!.labelRoom).map((g) => g.name)).toEqual([]);
        } else {
          expect(list.filter((g) => positions.get(g.id)!.labelRoom).length).toBe(c.tiers[input.label]!['1']);
        }
        for (const g of list) {
          expect(overlapCount(pointBox(g, positions.get(g.id)!, scale), people.center), g.name).toBe(0);
        }
      });

      it(`PG-6: ${title} — 位置は格子（8）の上で、同じ入力で同じ位置（G4。決定的）（PG-6-24）`, () => {
        const a = run(c.w, c.h, input.groups).positions;
        const b = run(c.w, c.h, input.groups).positions;
        expect([...a.entries()]).toEqual([...b.entries()]);
        for (const p of a.values()) {
          expect(Math.abs(p.x % GRAPH_TOKENS.groupGrid)).toBe(0);
          expect(Math.abs(p.y % GRAPH_TOKENS.groupGrid)).toBe(0);
        }
      });
    }

    it(`PG-6: ${c.label} — 人の位置・大きさ・名前の入力を変えない（G6）（PG-6-24）`, () => {
      const scale = graphScale(c.w, c.h);
      const persons = seedLikePersons(scale);
      const copy = structuredClone(persons);
      const { list, lines } = inputOf(GROUPS6);
      groupPositions(list, lines, persons, scale, { width: c.w, height: c.h });
      expect(persons).toEqual(copy);
    });
  }

  // G9: 選んだ時の名前（§9.2「選んだ時の名前（G9）」。375×373・390×388・614×433）
  const G9_CANVASES = CANVASES.filter((c) => [375, 390, 614].includes(c.w));
  for (const c of G9_CANVASES) {
    for (const input of INPUTS) {
      it(`PG-6: ${c.label}・${input.label} — G9: 段2a・段B1 のグループ（1個以上ある）は、選んだ時の名前の箱（間 4）が描ける範囲に入り、中心と1次の人の点・名前の箱と重ならない（PG-6-24）`, () => {
        const { scale, persons, positions, list, lines } = run(c.w, c.h, input.groups);
        const { results, X, Y } = recount(list, lines, persons, scale, c.w, c.h);
        const people = personBoxes(persons, scale);
        const targets = results.filter((r) => r.tier === '2a' || r.tier === 'B1');
        // 対象が0個のまま合格にしない（§9.2）
        expect(targets.length, '確かめる対象（段2a・段B1 のグループ）が0個').toBeGreaterThanOrEqual(1);
        for (const r of targets) {
          const nb = nameBox(r.group, positions.get(r.group.id)!, scale);
          expect(inside([nb], X, Y), `${r.group.name} の名前がキャンバスの外に出る`).toBe(true);
          expect(overlapCount(nb, people.near), `${r.group.name} の名前が中心・1次に重なる`).toBe(0);
        }
      });
    }
  }

  it('PG-6: 614×433・6つ — どのグループの点も中心の箱と重ならない（動作確認 C1 の軽微1 の再現。§9.2）（PG-6-24）', () => {
    const { scale, persons, positions, list } = run(614, 433, GROUPS6);
    const people = personBoxes(persons, scale);
    for (const g of list) {
      const p = positions.get(g.id)!;
      expect(overlapCount(pointBox(g, p, scale), people.center), g.name).toBe(0);
    }
  });

  it('PG-6: G5 — 人が中心だけの図（869×465。(A)）で、メンバー1人（中心）のグループは中心から 80 以内（PG-6-24）', () => {
    const scale = graphScale(869, 465);
    const network = {
      center: CENTER,
      nodes: [{ id: CENTER, name: '山田 太郎', hop: 0, degree: 0 }],
      edges: [],
    } as unknown as Parameters<typeof toGraphElements>[0];
    const persons = toGraphElements(network, CENTER, scale).nodes.map((n) => ({
      id: n.data.id,
      hop: n.data.hop,
      x: n.position.x,
      y: n.position.y,
      size: n.data.size,
      label: n.data.label,
    }));
    const g = { id: 'g1', name: '新しい会', memberCount: 1 };
    const pos = groupPositions([g], [{ group: 'g1', peer: CENTER }], persons, scale, { width: 869, height: 465 }).get(
      'g1',
    )!;
    expect(Math.hypot(pos.x, pos.y)).toBeLessThanOrEqual(80);
  });

  it('PG-6: キャンバスの大きさが 0（jsdom）でも、すべてのグループに有限の位置と labelRoom（真偽）を返す（§4.6.2 の1）（PG-6-24）', () => {
    const scale = graphScale(0, 0);
    const persons = seedLikePersons(scale);
    const { list, lines } = inputOf(GROUPS5);
    const positions = groupPositions(list, lines, persons, scale, { width: 0, height: 0 }) as Map<string, Placed>;
    for (const g of list) {
      const p = positions.get(g.id);
      expect(p, g.name).toBeDefined();
      expect(Number.isFinite(p!.x) && Number.isFinite(p!.y)).toBe(true);
      expect(typeof p!.labelRoom).toBe('boolean');
    }
  });
});

// ---- 置き場所の計算の重さ（コードレビュー C1 要修正1。graph-style.md §4.6.2 の結果は変えずに速くする） ----
// draw() は network の取得のたび（静かな取り直しを含む）と、大きさが変わるたびに groupPositions を呼ぶ。
// グループは削除が無く増える一方なので、大きい画面・グループ 20個でも主スレッドを長く止めないことを確かめる。
// 環境に左右されにくいよう、(a) 調べる量の上限（group-layout-cost.test.ts。見張りの関数の重さが時間に入らないよう別のファイル）と、
// (b) 時間の上限（いまの約 1/10）の2つで見る。時間の上限は §4.6.3.1 のとおり変えない

/**
 * 暖まり（JIT）の後に何回か測り、一番速い回の時間（ms）を返す（動作確認 C2 要修正2 で「3回の真ん中」から替えた）。
 * ほかの処理（api のテストを同時に流すなど）が割り込むと、その回は遅くなるだけで速くはならない。
 * 一番速い回は「割り込みの少ない時の、計算そのものの重さ」に近いので、上限の値を緩めずに機械の混み具合の揺れを除ける。
 * アルゴリズムが重くなれば、どの回も遅くなるので一番速い回も上限を超える（下の「判定が意味を持つ」テストで確かめる）
 */
function fastestMs(fn: () => void, runs = 7, warmups = 2): number {
  for (let i = 0; i < warmups; i += 1) fn();
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < runs; i += 1) {
    const t0 = performance.now();
    fn();
    best = Math.min(best, performance.now() - t0);
  }
  return best;
}

/** 少なくとも ms ミリ秒、主スレッドを使い続ける（判定が意味を持つことの確かめ用の重い処理） */
function busyFor(ms: number) {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    // 何もしない（時間だけ使う）
  }
}

const LARGE_CANVASES: { label: string; w: number; h: number; limitMs: number }[] = [
  // 目安はレビューの計測（C1 の実装: 1800×1000 で 1146ms、2400×1300 で 2392ms）の約 1/10。目標はレビューの「50ms 以内」
  { label: '大きい画面の PC 1800×1000', w: 1800, h: 1000, limitMs: 100 },
  { label: '2400×1300', w: 2400, h: 1300, limitMs: 150 },
];

describe('groupPositions の計算の重さ（コードレビュー C1 要修正1・PG-6-24）', () => {
  const { groups, lines } = largeGroups(20);

  for (const c of LARGE_CANVASES) {
    it(`PG-6: ${c.label}・人 60人・グループ 20個 — 1回の計算が ${c.limitMs}ms 以内（暖まりの後の7回のうち一番速い回）（PG-6-24）`, () => {
      const scale = graphScale(c.w, c.h);
      const persons = personsByCounts(scale, LARGE_COUNTS);
      const ms = fastestMs(() => groupPositions(groups, lines, persons, scale, { width: c.w, height: c.h }));
      expect(ms, `${Math.round(ms)}ms`).toBeLessThanOrEqual(c.limitMs);
    }, 60_000);
  }

  // 判定が意味を持つこと（動作確認 C2 要修正2）。一番速い回で判定しても、計算が重ければ上限を超えて失敗する
  it('PG-6: 時間の判定の確かめ — どの回も上限より重い処理（主スレッドを 150ms 使う）は、一番速い回でも 100ms を超える（PG-6-24）', () => {
    const ms = fastestMs(() => busyFor(150), 3, 1);
    expect(ms).toBeGreaterThan(100);
  });

  it('PG-6: 大きい画面の PC 1800×1000・グループ 20個でも、各グループは §4.6.2・§4.6.3 の手順で数え直した段の一番よい候補に置かれる（速くしても結果は変えない）（PG-6-24）', () => {
    const w = 1800;
    const h = 1000;
    const scale = graphScale(w, h);
    const persons = personsByCounts(scale, LARGE_COUNTS);
    const actual = groupPositions(groups, lines, persons, scale, { width: w, height: h }) as Map<string, Placed>;
    const { results } = recount(groups, lines, persons, scale, w, h);
    expect(results.map((r) => ({ name: r.group.name, ...actual.get(r.group.id) }))).toEqual(
      results.map((r) => ({ name: r.group.name, x: r.x, y: r.y, labelRoom: r.tier === '1' })),
    );
    // 前提: この入力では全部のグループが段1（§4.6.3 の「空きが無い時」には入らない）
    expect(tierCounts(results)).toEqual({ 1: groups.length });
  }, 60_000);
});
