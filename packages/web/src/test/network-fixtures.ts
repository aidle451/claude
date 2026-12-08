// ネットワーク表示（Sprint 6。S2-3）の配置のテストで使う固定の応答 F-N1〜F-N9 ほか（docs/sprints/sprint-6.md の「前提のデータ」）。
// 形は GET /peers/{id}/network の応答（spec/openapi.yaml の Network）。id は名前のまま（固定の応答は 44 通りの id の付け方で
// 条件の結果が同じだった。報告 sprint-6-C1-dev-calc.md §2.2）。多さ（degree）は線の数、線の strength はインターフェースの
// Jaccard 係数（API と同じ定義）で作る。似ている度と線の向きは、テストの中で実装と別に数えるための道具（jaccardOf・pairKey）も置く
import type { Network, NetworkNode } from '@scb/shared';

type Category = 'thought' | 'skill' | 'activity';
type Iface = { category: Category; name: string };

const thought = (name: string): Iface => ({ category: 'thought', name });
const skill = (name: string): Iface => ({ category: 'skill', name });
const activity = (name: string): Iface => ({ category: 'activity', name });

/** 塊A（と中心）のインターフェース {思い a1・技術 a2・活動 a3} */
const SET_A: Iface[] = [thought('a1'), skill('a2'), activity('a3')];
/** 塊B のインターフェース {思い b1・技術 b2・活動 b3} */
const SET_B: Iface[] = [thought('b1'), skill('b2'), activity('b3')];

/** インターフェースの集合のキー（種別と名前の組。network.md §13.2） */
function keysOf(list: readonly { category: string; name: string }[]): Set<string> {
  return new Set(list.map((i) => `${i.category}\u0000${i.name}`));
}

/** テストの中の似ている度（Jaccard 係数。種別と名前の組で比べる。どちらも0件なら 0）。実装の関数とは別に数える */
export function jaccardOf(
  a: readonly { category: string; name: string }[],
  b: readonly { category: string; name: string }[],
): number {
  const x = keysOf(a);
  const y = keysOf(b);
  if (x.size === 0 && y.size === 0) return 0;
  let shared = 0;
  for (const k of x) if (y.has(k)) shared += 1;
  return shared / (x.size + y.size - shared);
}

/** 向きの無い組のキー */
export function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

type PersonSpec = { id: string; hop: number; interfaces: Iface[] };
type GroupSpec = { id: string; interfaces: Iface[] };

/** 人・グループ・線から応答を作る。degree は線の数（ピアどうし＋接続）、strength は Jaccard 係数、edges は source < target */
function build(args: {
  center: string;
  persons: PersonSpec[];
  groups?: GroupSpec[];
  edges?: [string, string][];
  memberships?: [string, string][];
  groupConnections?: [string, string][];
  groupGroupConnections?: [string, string][];
}): Network {
  const ifaceOf = new Map<string, Iface[]>();
  for (const p of args.persons) ifaceOf.set(p.id, p.interfaces);
  for (const g of args.groups ?? []) ifaceOf.set(g.id, g.interfaces);
  const sim = (a: string, b: string) => jaccardOf(ifaceOf.get(a) ?? [], ifaceOf.get(b) ?? []);
  const degree = new Map<string, number>();
  const bump = (id: string) => degree.set(id, (degree.get(id) ?? 0) + 1);
  const edges = (args.edges ?? []).map(([a, b]) => {
    bump(a);
    bump(b);
    const [source, target] = a < b ? [a, b] : [b, a];
    return { source, target, strength: sim(a, b) };
  });
  const groupConnections = (args.groupConnections ?? []).map(([group, peer]) => {
    bump(group);
    bump(peer);
    return { group, peer, strength: sim(group, peer) };
  });
  const groupGroupConnections = (args.groupGroupConnections ?? []).map(([a, b]) => {
    bump(a);
    bump(b);
    const [source, target] = a < b ? [a, b] : [b, a];
    return { source, target, strength: sim(a, b) };
  });
  const memberships = (args.memberships ?? []).map(([group, peer]) => ({ group, peer, strength: sim(group, peer) }));
  const memberCount = new Map<string, number>();
  for (const m of memberships) memberCount.set(m.group, (memberCount.get(m.group) ?? 0) + 1);
  return {
    center: args.center,
    depth: 3,
    nodes: args.persons.map((p) => ({
      id: p.id,
      name: p.id,
      hop: p.hop,
      degree: degree.get(p.id) ?? 0,
      interfaces: p.interfaces,
    })),
    groups: (args.groups ?? [])
      .map((g) => ({
        id: g.id,
        name: g.id,
        memberCount: memberCount.get(g.id) ?? 0,
        degree: degree.get(g.id) ?? 0,
        interfaces: g.interfaces,
      }))
      .sort((x, y) => (x.name < y.name ? -1 : 1)),
    edges,
    memberships,
    groupConnections,
    groupGroupConnections,
  } as Network;
}

const A = ['A1', 'A2', 'A3', 'A4'] as const;
const B = ['B1', 'B2', 'B3', 'B4'] as const;
export const CLUSTER_A: readonly string[] = A;
export const CLUSTER_B: readonly string[] = B;

const FN1_PERSONS: PersonSpec[] = [
  { id: 'C', hop: 0, interfaces: SET_A },
  { id: 'A1', hop: 1, interfaces: SET_A },
  { id: 'A2', hop: 1, interfaces: SET_A },
  { id: 'A3', hop: 2, interfaces: SET_A },
  { id: 'A4', hop: 2, interfaces: SET_A },
  { id: 'B1', hop: 1, interfaces: SET_B },
  { id: 'B2', hop: 1, interfaces: SET_B },
  { id: 'B3', hop: 2, interfaces: SET_B },
  { id: 'B4', hop: 2, interfaces: SET_B },
];
const FN1_EDGES: [string, string][] = [
  ['C', 'A1'],
  ['C', 'A2'],
  ['A1', 'A3'],
  ['A2', 'A4'],
  ['A3', 'A4'],
  ['C', 'B1'],
  ['C', 'B2'],
  ['B1', 'B3'],
  ['B2', 'B4'],
  ['B3', 'B4'],
  ['A4', 'B4'],
];

/** F-N1: 中心 C と塊A（C と同じ3つ）・塊B（別の3つ）、グループ G（a1・a2・a3。メンバー A1・A2） */
export const FN1: Network = build({
  center: 'C',
  persons: FN1_PERSONS,
  groups: [{ id: 'G', interfaces: SET_A }],
  edges: FN1_EDGES,
  memberships: [
    ['G', 'A1'],
    ['G', 'A2'],
  ],
});

/** F-N1 に、ピアとグループの接続（G–B1）と、グループ H（b1・b2・b3）とのグループどうしの接続（G–H）を足したもの（S2-3-01 の4種類の線の補い） */
export const FN1_WITH_CONNECTIONS: Network = build({
  center: 'C',
  persons: FN1_PERSONS,
  groups: [
    { id: 'G', interfaces: SET_A },
    { id: 'H', interfaces: [thought('b1'), skill('b2'), activity('a3')] },
  ],
  edges: FN1_EDGES,
  memberships: [
    ['G', 'A1'],
    ['G', 'A2'],
    ['H', 'B3'],
  ],
  groupConnections: [['G', 'B1']],
  groupGroupConnections: [['H', 'G']],
});

/** F-N1 に、どことも線の無いインターフェース0件の点 Y を足したもの（S2-3-11） */
export const FN1_PLUS_Y: Network = build({
  center: 'C',
  persons: [...FN1_PERSONS, { id: 'Y', hop: 3, interfaces: [] }],
  groups: [{ id: 'G', interfaces: SET_A }],
  edges: FN1_EDGES,
  memberships: [
    ['G', 'A1'],
    ['G', 'A2'],
  ],
});

/** F-N2: 中心 C（0件）、P {x1・x2}、Q {x1・x2・x3}、R {y1・y2}。線は C–P・C–Q・C–R */
export const FN2: Network = build({
  center: 'C',
  persons: [
    { id: 'C', hop: 0, interfaces: [] },
    { id: 'P', hop: 1, interfaces: [thought('x1'), skill('x2')] },
    { id: 'Q', hop: 1, interfaces: [thought('x1'), skill('x2'), activity('x3')] },
    { id: 'R', hop: 1, interfaces: [thought('y1'), skill('y2')] },
  ],
  edges: [
    ['C', 'P'],
    ['C', 'Q'],
    ['C', 'R'],
  ],
});

/** F-N3: P {思い「共通」}・Q {技術「共通」}（名前が同じで種別が違う）。線は C–P・C–Q */
export const FN3: Network = build({
  center: 'C',
  persons: [
    { id: 'C', hop: 0, interfaces: [] },
    { id: 'P', hop: 1, interfaces: [thought('共通')] },
    { id: 'Q', hop: 1, interfaces: [skill('共通')] },
  ],
  edges: [
    ['C', 'P'],
    ['C', 'Q'],
  ],
});

/** F-N4: 似ている度と線が食い違う形。全員 hop 1、塊の中には線が無く、A1–B1・A2–B2・A3–B3・A4–B4 だけが塊をまたぐ */
export const FN4: Network = build({
  center: 'C',
  persons: [
    { id: 'C', hop: 0, interfaces: SET_A },
    ...A.map((id) => ({ id, hop: 1, interfaces: SET_A })),
    ...B.map((id) => ({ id, hop: 1, interfaces: SET_B })),
  ],
  edges: [
    ...A.map((id): [string, string] => ['C', id]),
    ...B.map((id): [string, string] => ['C', id]),
    ...A.map((id, i): [string, string] => [id, B[i]!]),
  ],
});

/**
 * 塊A と名前が同じで種別だけ違うインターフェース {技術 a1・活動 a2・思い a3}（テスト設計レビュー C1 要修正2）。
 * 種別と名前の組で比べると塊A との似ている度は 0、名前だけで比べると 1 になる
 */
const SET_A_ROTATED: Iface[] = [skill('a1'), activity('a2'), thought('a3')];

/**
 * F-N1 の塊B（B1〜B4）のインターフェースを {技術 a1・活動 a2・思い a3} にしたもの（S2-3-01・S2-3-07 の配置の側の確かめ）。
 * 種別と名前の組で比べれば似ている度は F-N1 と同じ（塊の中 1・塊の間 0）。名前だけで比べると全組が 1（F-N6 と同じ）になる
 */
export const FN1_SAME_NAMES: Network = build({
  center: 'C',
  persons: FN1_PERSONS.map((p) => (B.includes(p.id as (typeof B)[number]) ? { ...p, interfaces: SET_A_ROTATED } : p)),
  groups: [{ id: 'G', interfaces: SET_A }],
  edges: FN1_EDGES,
  memberships: [
    ['G', 'A1'],
    ['G', 'A2'],
  ],
});

/**
 * F-N4 の塊B のインターフェースを {技術 a1・活動 a2・思い a3} にしたもの（同上）。線は塊をまたぐ組だけなので、
 * 名前だけで比べる配置では塊が分かれる手がかりが無くなる
 */
export const FN4_SAME_NAMES: Network = build({
  center: 'C',
  persons: [
    { id: 'C', hop: 0, interfaces: SET_A },
    ...A.map((id) => ({ id, hop: 1, interfaces: SET_A })),
    ...B.map((id) => ({ id, hop: 1, interfaces: SET_A_ROTATED })),
  ],
  edges: [
    ...A.map((id): [string, string] => ['C', id]),
    ...B.map((id): [string, string] => ['C', id]),
    ...A.map((id, i): [string, string] => [id, B[i]!]),
  ],
});

/** F-N5: F-N1 に、インターフェース0件の XA（A3 とだけ線）・XB（B3 とだけ線）を足したもの */
export function fn5(xa = 'XA', xb = 'XB'): Network {
  return build({
    center: 'C',
    persons: [...FN1_PERSONS, { id: xa, hop: 3, interfaces: [] }, { id: xb, hop: 3, interfaces: [] }],
    groups: [{ id: 'G', interfaces: SET_A }],
    edges: [...FN1_EDGES, ['A3', xa], ['B3', xb]],
    memberships: [
      ['G', 'A1'],
      ['G', 'A2'],
    ],
  });
}
export const FN5: Network = fn5();

/** F-N6: F-N1 のすべての点（B1〜B4 と G を含む）のインターフェースを {a1・a2・a3} にしたもの（全組の似ている度が 1） */
export const FN6: Network = build({
  center: 'C',
  persons: FN1_PERSONS.map((p) => ({ ...p, interfaces: SET_A })),
  groups: [{ id: 'G', interfaces: SET_A }],
  edges: FN1_EDGES,
  memberships: [
    ['G', 'A1'],
    ['G', 'A2'],
  ],
});

/** F-N7: ピアは中心だけ。C だけがメンバーのグループ G1 {a1}・G2 {技術 z1} */
export const FN7: Network = build({
  center: 'C',
  persons: [{ id: 'C', hop: 0, interfaces: [thought('a1')] }],
  groups: [
    { id: 'G1', interfaces: [thought('a1')] },
    { id: 'G2', interfaces: [skill('z1')] },
  ],
  memberships: [
    ['G1', 'C'],
    ['G2', 'C'],
  ],
});

/** F-N8: 中心 C と P（どちらも {a1}）、線 C–P */
export const FN8: Network = build({
  center: 'C',
  persons: [
    { id: 'C', hop: 0, interfaces: [thought('a1')] },
    { id: 'P', hop: 1, interfaces: [thought('a1')] },
  ],
  edges: [['C', 'P']],
});

/** F-N9: 中心 C {a1}、P {a1}（似ている度 1）、Q {思い b1}（似ている度 0 で線だけ）。線 C–P・C–Q */
export const FN9: Network = build({
  center: 'C',
  persons: [
    { id: 'C', hop: 0, interfaces: [thought('a1')] },
    { id: 'P', hop: 1, interfaces: [thought('a1')] },
    { id: 'Q', hop: 1, interfaces: [thought('b1')] },
  ],
  edges: [
    ['C', 'P'],
    ['C', 'Q'],
  ],
});

/** 中心だけ（nodes 1つ・線なし。S2-3-06） */
export const CENTER_ONLY: Network = build({
  center: 'C',
  persons: [{ id: 'C', hop: 0, interfaces: [thought('a1')] }],
});

// ---- Sprint 7 T7-4（グループを力の計算に入れることの確かめ。sprint-7.md の F-N10・F-N11）----

/**
 * F-N10: F-N1 に、グループ H（インターフェース {b1・b2・b3}＝塊B と同じ。メンバーは A1・A2。接続なし）を足したもの（G は残す）。
 * H と塊B の点の似ている度は 1、塊A・C とは 0。「メンバーの重心に置く」作りなら H は塊A の側に来る
 */
export const FN10: Network = build({
  center: 'C',
  persons: FN1_PERSONS,
  groups: [
    { id: 'G', interfaces: SET_A },
    { id: 'H', interfaces: SET_B },
  ],
  edges: FN1_EDGES,
  memberships: [
    ['G', 'A1'],
    ['G', 'A2'],
    ['H', 'A1'],
    ['H', 'A2'],
  ],
});

/**
 * F-N11: F-N1 から G を除き、グループ K（インターフェース {a1・a2・a3}＝塊A と同じ。図にいるメンバーは無し（memberships 無し、
 * memberCount は 2）。groupConnections に K–B1 を1本）を足したもの。K と塊A・C の似ている度は 1、塊B とは 0。
 * K–B1 の strength は 0、K の degree は 1、B1 の degree は F-N1 の値 + 1。「線の相手に置く」作りなら K は B1 の近く（塊B の側）に来る
 */
export const FN11: Network = (() => {
  const net = build({
    center: 'C',
    persons: FN1_PERSONS,
    groups: [{ id: 'K', interfaces: SET_A }],
    edges: FN1_EDGES,
    groupConnections: [['K', 'B1']],
  });
  // 図にいないメンバーが2人いるグループ（memberCount は応答の値で、memberships の数と違ってよい。network.md §3）
  return { ...net, groups: net.groups.map((grp) => ({ ...grp, memberCount: 2 })) } as Network;
})();

/** S2-3-10・S2-3-18 の固定の応答の一覧（F-N1〜F-N9 と F-N1＋Y） */
export const FIXED_INPUTS: readonly [string, Network][] = [
  ['F-N1', FN1],
  ['F-N1＋Y', FN1_PLUS_Y],
  ['F-N2', FN2],
  ['F-N3', FN3],
  ['F-N4', FN4],
  ['F-N5', FN5],
  ['F-N6', FN6],
  ['F-N7', FN7],
  ['F-N8', FN8],
  ['F-N9', FN9],
];

/**
 * 200 点の合成の応答（S2-3-13）: ピア 190（インターフェースは 30 個の中から番号の決まりで 2〜3 個）・グループ 10（メンバー 4 人ずつ）、
 * 線は i–i+1・i–i+5（報告 sprint-6-C1-dev-calc.md §1 の入力と同じ形）。中心は p000。ホップは線をたどった数（3 で頭打ち）
 */
export function synthetic200(): Network {
  const CATS: Category[] = ['thought', 'skill', 'activity'];
  const pool = (k: number): Iface => ({ category: CATS[k % 3]!, name: `i${String(k % 30).padStart(2, '0')}` });
  const id = (i: number) => `p${String(i).padStart(3, '0')}`;
  const persons: PersonSpec[] = [];
  for (let i = 0; i < 190; i += 1) {
    const count = 2 + (i % 2);
    persons.push({ id: id(i), hop: 0, interfaces: Array.from({ length: count }, (_, k) => pool(i * 7 + k * 11)) });
  }
  const edges: [string, string][] = [];
  for (let i = 0; i < 190; i += 1) {
    if (i + 1 < 190) edges.push([id(i), id(i + 1)]);
    if (i + 5 < 190) edges.push([id(i), id(i + 5)]);
  }
  // ホップ（中心 p000 から。3 で頭打ち）
  const adj = new Map<string, string[]>();
  for (const [a, b] of edges) {
    adj.set(a, [...(adj.get(a) ?? []), b]);
    adj.set(b, [...(adj.get(b) ?? []), a]);
  }
  const hop = new Map<string, number>([[id(0), 0]]);
  const queue = [id(0)];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const next of adj.get(cur) ?? []) {
      if (hop.has(next)) continue;
      hop.set(next, hop.get(cur)! + 1);
      queue.push(next);
    }
  }
  for (const p of persons) p.hop = Math.min(3, hop.get(p.id) ?? 3);
  const groups: GroupSpec[] = [];
  const memberships: [string, string][] = [];
  for (let g = 0; g < 10; g += 1) {
    const gid = `g${g}`;
    groups.push({ id: gid, interfaces: [pool(g * 3), pool(g * 3 + 1)] });
    for (let m = 0; m < 4; m += 1) memberships.push([gid, id(g * 19 + m)]);
  }
  return build({ center: id(0), persons, groups, edges, memberships });
}

/**
 * 並びを逆にし、各点の interfaces の並びも逆にし、edges・groupGroupConnections の source と target を入れ替えた応答（S2-3-04）。
 * 入れ替えた形は API の並びの約束の外だが、配置はインターフェースを集合、線を向きの無いものとして扱うことを確かめる
 */
export function scrambled(net: Network): Network {
  const rev = <T>(list: readonly T[]): T[] => [...list].reverse();
  return {
    ...net,
    nodes: rev(net.nodes).map((n: NetworkNode) => ({ ...n, interfaces: rev(n.interfaces) })),
    groups: rev(net.groups).map((g) => ({ ...g, interfaces: rev(g.interfaces) })),
    edges: rev(net.edges).map((e) => ({ ...e, source: e.target, target: e.source })),
    memberships: rev(net.memberships),
    groupConnections: rev(net.groupConnections),
    groupGroupConnections: rev(net.groupGroupConnections).map((e) => ({ ...e, source: e.target, target: e.source })),
  };
}

/** 深い写し（入力を書き換える実装を見つけるため、毎回別の物を渡す） */
export function copyOf(net: Network): Network {
  return JSON.parse(JSON.stringify(net)) as Network;
}
