// @vitest-environment node
// ネットワーク表示の配置の純関数のテスト（Sprint 6。S2-3。ADR 0013・network.md §13.3・graph-style.md §18.2・§18.10・§18.11）。
// 受入条件 S2-3-01・S2-3-03〜S2-3-16・S2-3-19（S2-3-02 は packages/shared/src/similarity.test.ts、S2-3-17・S2-3-18 は network-labels.test.ts、
// S2-3-12 の z は画面のテスト App.graph-view.test.tsx）。入力は sprint-6.md の F-N1〜F-N9 と、シードを写した応答（db:seed の固定の id）。
// 配置の正確な座標ではなく性質（同じ入力で同じ位置・まとまり・重ならない・有限・中心が (0, 0)）で確かめる。
//
// 関数の形（graph-style.md §18.2 の例のとおり。置き場所 packages/web/src/graph/network-layout.ts）:
//   networkPositions(network: Network): Map<string, { x: number; y: number }>   … ピアとピアグループの位置（抽象の単位）
//   separateOverlaps(points, gaps)                                              … 手順 6 のほどく部分（§18.2 の手順 6 の例）。
//     points は id の順に並べた点の列（{ id, x, y, isCenter }）、gaps は組の間隔を返す関数（このテストでは2点（点の物・id・番号の
//     どれで渡されても）から g(i, j) を返す関数を渡す）。戻り値は位置の表（Map<id, {x, y}>）か、同じ形の点の列のどちらでもよい
//   NET_GAP_TOLERANCE                                                          … 手順 6 の比べ方の誤差の許し（1e-9。名前の付いた定数）
// α・β を 0 にした配置（S2-3-14・S2-3-15）は、配置の関数の引数を増やさず（S2-3-05）、GRAPH_TOKENS の読み込みを差し替えて作る
// （vi.doMock で ./tokens を差し替え、配置のファイルを読み込み直す。graph-style.md §18.11）
// node:fs は先頭で読み込む（T7-3。テストの中の動的な読み込みは、全件を流す時の混み具合で数秒かかり、時間切れの元になるため）
import { readFileSync } from 'node:fs';
import type { Network } from '@scb/shared';
import * as shared from '@scb/shared';
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import * as layout from './network-layout';
import { networkPositions } from './network-layout';
import {
  CENTER_ONLY,
  CLUSTER_A,
  CLUSTER_B,
  FIXED_INPUTS,
  FN1,
  FN1_PLUS_Y,
  FN1_SAME_NAMES,
  FN1_WITH_CONNECTIONS,
  FN2,
  FN3,
  FN4,
  FN4_SAME_NAMES,
  FN5,
  FN8,
  FN9,
  copyOf,
  fn5,
  jaccardOf,
  pairKey,
  scrambled,
  synthetic200,
} from '../test/network-fixtures';
import { type XY, bodiesOf, centroid, dist, maxRadius, norm, pairGap, tok } from '../test/network-geometry';
import { SEED_NETWORK, SEED_SUBNET } from '../test/seed-network-response';

type Positions = ReadonlyMap<string, XY>;
type Separate = (points: { id: string; x: number; y: number; isCenter: boolean }[], gaps: unknown) => unknown;

const mod = layout as unknown as { separateOverlaps?: Separate; NET_GAP_TOLERANCE?: number };

/** 手順 6 の誤差の許し（配置のファイルの定数を読む。テストに直書きしない。S2-3-10） */
function tolerance(): number {
  const v = mod.NET_GAP_TOLERANCE;
  if (typeof v !== 'number')
    throw new Error('network-layout.ts が NET_GAP_TOLERANCE を書き出していません（graph-style.md §18.2 の手順 6）');
  return v;
}

function positions(net: Network): Positions {
  return networkPositions(copyOf(net));
}

const ALL_INPUTS: readonly [string, Network][] = [...FIXED_INPUTS, ['シードを写した応答', SEED_NETWORK]];

afterEach(() => {
  vi.restoreAllMocks();
  vi.doUnmock('./tokens');
  vi.resetModules();
});

/** GRAPH_TOKENS の一部を差し替えて配置のファイルを読み込み直し、その networkPositions を返す（S2-3-14・S2-3-15） */
async function layoutWith(over: Record<string, number>): Promise<(net: Network) => Positions> {
  vi.resetModules();
  vi.doMock('./tokens', async (importOriginal) => {
    const orig = await importOriginal<typeof import('./tokens')>();
    return { ...orig, GRAPH_TOKENS: { ...orig.GRAPH_TOKENS, ...over } };
  });
  const fresh = (await import('./network-layout')) as { networkPositions: (n: Network) => Positions };
  return (net) => fresh.networkPositions(copyOf(net));
}

function idsOfAll(net: Network): string[] {
  return [...net.nodes.map((n) => n.id), ...net.groups.map((g) => g.id)];
}

/** 塊の中の2点の距離の最大 */
function spread(p: Positions, ids: readonly string[]): number {
  let m = 0;
  for (let i = 0; i < ids.length; i += 1)
    for (let j = i + 1; j < ids.length; j += 1) m = Math.max(m, dist(p.get(ids[i]!)!, p.get(ids[j]!)!));
  return m;
}

/** 2つの塊の点の距離の最小 */
function between(p: Positions, a: readonly string[], b: readonly string[]): number {
  let m = Infinity;
  for (const x of a) for (const y of b) m = Math.min(m, dist(p.get(x)!, p.get(y)!));
  return m;
}

/** 塊が分かれているか（S2-3-07・S2-3-14 の条件） */
function clustersSeparated(p: Positions): { ok: boolean; text: string } {
  const sa = spread(p, CLUSTER_A);
  const sb = spread(p, CLUSTER_B);
  const ab = between(p, CLUSTER_A, CLUSTER_B);
  return {
    ok: sa < ab && sb < ab,
    text: `塊A の中の最大 ${sa.toFixed(1)}・塊B の中の最大 ${sb.toFixed(1)}・A と B の最小 ${ab.toFixed(1)}`,
  };
}

/** XA・XB が友人の塊に寄るか（S2-3-15 の2つの条件） */
function friendsNear(p: Positions, xa: string, xb: string): { xa: boolean; xb: boolean; text: string } {
  const ca = centroid(CLUSTER_A.map((id) => p.get(id)!));
  const cb = centroid(CLUSTER_B.map((id) => p.get(id)!));
  const [aa, ab] = [dist(p.get(xa)!, ca), dist(p.get(xa)!, cb)];
  const [ba, bb] = [dist(p.get(xb)!, ca), dist(p.get(xb)!, cb)];
  return {
    xa: aa < ab,
    xb: bb < ba,
    text: `XA→A ${aa.toFixed(1)}・XA→B ${ab.toFixed(1)}・XB→B ${bb.toFixed(1)}・XB→A ${ba.toFixed(1)}`,
  };
}

describe('配置に使う似ている度（network.md §13.2。S2-3-01）', () => {
  const interfaceSimilarity = (shared as unknown as { interfaceSimilarity?: (a: unknown, b: unknown) => number })
    .interfaceSimilarity;

  for (const [label, net] of [
    ['F-N1', FN1],
    ['F-N1 に接続の線（ピアとグループ・グループどうし）を足した形', FN1_WITH_CONNECTIONS],
    ['シードを写した応答', SEED_NETWORK],
  ] as const) {
    it(`S2-3: ${label} で、線のある組（edges・memberships・groupConnections・groupGroupConnections）の似ている度が応答の strength と誤差 1e-9 以内で一致する（S2-3-01）`, () => {
      expect(typeof interfaceSimilarity, '@scb/shared に interfaceSimilarity がありません（ADR 0013 の決定 1）').toBe(
        'function',
      );
      const ifaces = new Map<string, unknown>([
        ...net.nodes.map((n) => [n.id, n.interfaces] as const),
        ...net.groups.map((g) => [g.id, g.interfaces] as const),
      ]);
      const lines: [string, string, number][] = [
        ...net.edges.map((e): [string, string, number] => [e.source, e.target, e.strength]),
        ...net.memberships.map((m): [string, string, number] => [m.group, m.peer, m.strength]),
        ...net.groupConnections.map((c): [string, string, number] => [c.group, c.peer, c.strength]),
        ...net.groupGroupConnections.map((c): [string, string, number] => [c.source, c.target, c.strength]),
      ];
      expect(lines.length).toBeGreaterThan(0);
      const wrong = lines.filter(
        ([a, b, strength]) => Math.abs(interfaceSimilarity!(ifaces.get(a), ifaces.get(b)) - strength) > 1e-9,
      );
      expect(wrong).toEqual([]);
    });
  }
});

describe('配置の関数が種別と名前の組で似ている度を数える（S2-3-01・S2-3-02 の配置の側。テスト設計レビュー C1 要修正2）', () => {
  it('S2-3: 前提: 塊B を「塊A と名前が同じで種別だけ違う」インターフェースにした F-N1・F-N4 は、種別と名前の組で比べると塊の間の似ている度が 0、名前だけで比べると 1（S2-3-01）', () => {
    const nameOnly = (a: readonly { name: string }[], b: readonly { name: string }[]) =>
      jaccardOf(
        a.map((i) => ({ category: '', name: i.name })),
        b.map((i) => ({ category: '', name: i.name })),
      );
    for (const net of [FN1_SAME_NAMES, FN4_SAME_NAMES]) {
      const byId = new Map(net.nodes.map((n) => [n.id, n.interfaces]));
      expect(jaccardOf(byId.get('A1')!, byId.get('B1')!)).toBe(0);
      expect(jaccardOf(byId.get('B1')!, byId.get('B2')!)).toBe(1);
      expect(nameOnly(byId.get('A1')!, byId.get('B1')!)).toBe(1);
    }
  });

  for (const [label, net] of [
    ['F-N1 の塊B を名前が同じで種別だけ違う形にしたもの', FN1_SAME_NAMES],
    ['F-N4 の塊B を名前が同じで種別だけ違う形にしたもの', FN4_SAME_NAMES],
  ] as const) {
    it(`S2-3: ${label}でも、塊A・塊B の中の最大の距離が A と B の最小の距離より小さい（配置は名前だけでなく種別と名前の組で比べる。名前だけで比べると全組の似ている度が 1 になり塊が分かれない）（S2-3-01・S2-3-07）`, () => {
      const r = clustersSeparated(positions(net));
      expect(r.ok, r.text).toBe(true);
    });
  }

  it('S2-3: α（netAttract）を 0 にした配置では、F-N4 の塊B を名前が同じで種別だけ違う形にしたものの上の条件が落ちる（似ている度でまとまっていることの確かめ。たまたま通る入力でない）（S2-3-01・S2-3-14）', async () => {
    const withoutAlpha = await layoutWith({ netAttract: 0 });
    const r = clustersSeparated(withoutAlpha(FN4_SAME_NAMES));
    expect(r.ok, `α = 0 でも通ってしまう: ${r.text}`).toBe(false);
  });
});

describe('同じ入力で同じ位置（network.md §13.3 の 5。S2-3-03〜S2-3-05）', () => {
  for (const [label, net] of [
    ['F-N1', FN1],
    ['シードを写した応答', SEED_NETWORK],
  ] as const) {
    it(`S2-3: ${label} で、配置を2回計算すると、すべての点の x・y が完全に同じ（===）（S2-3-03）`, () => {
      const first = positions(net);
      const second = positions(net);
      expect([...first.keys()].sort()).toEqual(idsOfAll(net).sort());
      for (const id of idsOfAll(net)) {
        expect(second.get(id)!.x, id).toBe(first.get(id)!.x);
        expect(second.get(id)!.y, id).toBe(first.get(id)!.y);
      }
    });

    it(`S2-3: ${label} で、6つの並びを逆にし、interfaces の並びも逆にし、edges・groupGroupConnections の source と target を入れ替えても、すべての点の x・y が完全に同じ（S2-3-04）`, () => {
      const base = positions(net);
      const turned = networkPositions(scrambled(copyOf(net)));
      for (const id of idsOfAll(net)) {
        expect(turned.get(id)!.x, id).toBe(base.get(id)!.x);
        expect(turned.get(id)!.y, id).toBe(base.get(id)!.y);
      }
    });
  }

  it('S2-3: F-N1＋グループどうしの接続の形でも、並び・向きを入れ替えて同じ位置（groupGroupConnections の向きに頼らない）（S2-3-04）', () => {
    const base = positions(FN1_WITH_CONNECTIONS);
    const turned = networkPositions(scrambled(copyOf(FN1_WITH_CONNECTIONS)));
    for (const id of idsOfAll(FN1_WITH_CONNECTIONS)) expect(turned.get(id), id).toEqual(base.get(id));
  });

  it('S2-3: 入力の応答を書き換えない（同じ応答で同心円とネットワークを行き来するため）（S2-3-03）', () => {
    const net = copyOf(SEED_NETWORK);
    const before = JSON.stringify(net);
    networkPositions(net);
    expect(JSON.stringify(net)).toBe(before);
  });

  it('S2-3: 配置の計算の間、Math.random・Date.now・performance.now が一度も呼ばれない（呼ばれたら失敗する差し替え）（S2-3-05）', () => {
    const banned = (name: string) => () => {
      throw new Error(`${name} が呼ばれた（network.md §13.3 の 5）`);
    };
    const r = vi.spyOn(Math, 'random').mockImplementation(banned('Math.random'));
    const d = vi.spyOn(Date, 'now').mockImplementation(banned('Date.now'));
    const p = vi.spyOn(performance, 'now').mockImplementation(banned('performance.now'));
    const net = copyOf(SEED_NETWORK);
    expect(() => networkPositions(net)).not.toThrow();
    expect(r).not.toHaveBeenCalled();
    expect(d).not.toHaveBeenCalled();
    expect(p).not.toHaveBeenCalled();
  });

  it('S2-3: 配置の関数の引数は応答の1つだけ（キャンバスの大きさ・自分の id・選択・探した候補を受け取らない。型と引数の数で確かめる）（S2-3-05）', () => {
    expectTypeOf<Parameters<typeof networkPositions>['length']>().toEqualTypeOf<1>();
    expectTypeOf<Network>().toMatchTypeOf<Parameters<typeof networkPositions>[0]>();
    expect(networkPositions.length).toBe(1);
  });

  it('S2-3: 配置の関数のファイルに、配置の数の値（§18.8 の値と 380）を直書きしない（GRAPH_TOKENS から読む。S2-3-87）', () => {
    const src = readFileSync(new URL('./network-layout.ts', import.meta.url), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');
    const found = src.match(/(?<![\w.])(300|60|56|200|380|0\.2|0\.15|1\.1|0\.01)(?![\w.])/g) ?? [];
    expect(found, '配置の数の値はトークン（graph-style.md §18.8）から読む').toEqual([]);
  });
});

describe('中心と点の少ない図（graph-style.md §18.2 の手順 5。S2-3-06）', () => {
  for (const [label, net] of ALL_INPUTS) {
    it(`S2-3: ${label} で、中心の点はいつも (0, 0)（S2-3-06）`, () => {
      const p = positions(net).get(net.center)!;
      expect(p.x === 0 && p.y === 0, JSON.stringify(p)).toBe(true);
    });
  }

  it('S2-3: 中心だけの応答（nodes 1つ・線なし）は中心が (0, 0) の1点（S2-3-06）', () => {
    const p = positions(CENTER_ONLY);
    expect(p.size).toBe(1);
    expect(p.get('C')!.x === 0 && p.get('C')!.y === 0).toBe(true);
  });

  it('S2-3: F-N8（中心と1人）で、P の中心からの距離が 380 より小さい（小さい図を端まで広げない）（S2-3-06）', () => {
    const r = norm(positions(FN8).get('P')!);
    expect(r).toBeGreaterThan(0);
    expect(r).toBeLessThan(tok('ring3'));
  });

  it('S2-3: F-N9 で、P（似ている度 1）の方が Q（似ている度 0 で線だけ）より中心に近く、どちらも中心からの距離が 380 より小さい（S2-3-06）', () => {
    const p = positions(FN9);
    const [rp, rq] = [norm(p.get('P')!), norm(p.get('Q')!)];
    expect(rp, `P ${rp.toFixed(1)}・Q ${rq.toFixed(1)}`).toBeLessThan(rq);
    expect(rq).toBeLessThan(tok('ring3'));
  });
});

describe('まとまり（確認1 の答え (B)。S2-3-07〜S2-3-09・S2-3-11・S2-3-14〜S2-3-16）', () => {
  it('S2-3: F-N1 で、塊A の中の2点の距離の最大と、塊B の中の2点の距離の最大は、どちらも A と B の点の距離の最小より小さい（S2-3-07）', () => {
    const r = clustersSeparated(positions(FN1));
    expect(r.ok, r.text).toBe(true);
  });

  it('S2-3: F-N2 で、P と Q の距離は P と R の距離より小さく、Q と P の距離は Q と R の距離より小さい（S2-3-08）', () => {
    const p = positions(FN2);
    const [pq, pr, qr] = [
      dist(p.get('P')!, p.get('Q')!),
      dist(p.get('P')!, p.get('R')!),
      dist(p.get('Q')!, p.get('R')!),
    ];
    expect(pq, `PQ ${pq.toFixed(1)}・PR ${pr.toFixed(1)}`).toBeLessThan(pr);
    expect(pq, `QP ${pq.toFixed(1)}・QR ${qr.toFixed(1)}`).toBeLessThan(qr);
  });

  it('S2-3: F-N1 で、グループ G から塊A の4点の重心までの距離は、G から塊B の4点の重心までの距離より小さい（グループもピアと同じ計算に入る）（S2-3-09）', () => {
    const p = positions(FN1);
    const g = p.get('G')!;
    const [toA, toB] = [
      dist(g, centroid(CLUSTER_A.map((id) => p.get(id)!))),
      dist(g, centroid(CLUSTER_B.map((id) => p.get(id)!))),
    ];
    expect(toA, `G→A ${toA.toFixed(1)}・G→B ${toB.toFixed(1)}`).toBeLessThan(toB);
  });

  it('S2-3: F-N1 にどことも線の無いインターフェース0件の点 Y を足すと、足した後の同じ配置の中で、Y の中心からの距離は Y 以外の点の中心からの距離の最大の2倍以内（S2-3-11）', () => {
    const p = positions(FN1_PLUS_Y);
    const ry = norm(p.get('Y')!);
    const others = Math.max(...[...p].filter(([id]) => id !== 'Y').map(([, q]) => norm(q)));
    expect(ry, `Y ${ry.toFixed(1)}・ほかの最大 ${others.toFixed(1)}`).toBeLessThanOrEqual(2 * others);
  });

  it('S2-3: F-N4（線は塊をまたぐ組だけ）でも、塊A・塊B の中の最大の距離が A と B の最小の距離より小さい（線ではなく似ている度でまとまる）（S2-3-14）', () => {
    const r = clustersSeparated(positions(FN4));
    expect(r.ok, r.text).toBe(true);
  });

  it('S2-3: α（netAttract）を 0 にした配置では、F-N4 の上の条件が落ちる（たまたま通る入力でないことの確かめ。GRAPH_TOKENS の差し替え）（S2-3-14）', async () => {
    const withoutAlpha = await layoutWith({ netAttract: 0 });
    const r = clustersSeparated(withoutAlpha(FN4));
    expect(r.ok, `α = 0 でも通ってしまう: ${r.text}`).toBe(false);
  });

  it('S2-3: F-N5 で、XA は塊B より塊A の重心に近く、XB は塊A より塊B の重心に近い（インターフェース0件の人も線で友人の近くに来る）（S2-3-15）', () => {
    const r = friendsNear(positions(FN5), 'XA', 'XB');
    expect(r.xa && r.xb, r.text).toBe(true);
  });

  it('S2-3: β（netEdge）を 0 にした配置では、F-N5 の上の2つのどちらかが落ちる（GRAPH_TOKENS の差し替え）（S2-3-15）', async () => {
    const withoutBeta = await layoutWith({ netEdge: 0 });
    const r = friendsNear(withoutBeta(fn5()), 'XA', 'XB');
    expect(r.xa && r.xb, `β = 0 でも両方通ってしまう（XA・XB の id を替えて落ちる形にする）: ${r.text}`).toBe(false);
  });

  it('S2-3: シードを写した応答で、5つのサブネットのどれも「同じサブネットの人どうしの距離の平均 ÷ ほかのサブネットの人との距離の平均」が 0.6 以下（人だけ。中心を含む）（S2-3-16 (1)）', () => {
    const p = positions(SEED_NETWORK);
    const people = SEED_NETWORK.nodes.map((n) => n.id);
    const subnets = [...new Set(people.map((id) => SEED_SUBNET[id]!))];
    expect(subnets).toHaveLength(5);
    const ratios: string[] = [];
    for (const s of subnets) {
      const inside = people.filter((id) => SEED_SUBNET[id] === s);
      const outside = people.filter((id) => SEED_SUBNET[id] !== s);
      const same: number[] = [];
      for (let i = 0; i < inside.length; i += 1)
        for (let j = i + 1; j < inside.length; j += 1) same.push(dist(p.get(inside[i]!)!, p.get(inside[j]!)!));
      const other = inside.flatMap((a) => outside.map((b) => dist(p.get(a)!, p.get(b)!)));
      const ratio = same.reduce((x, y) => x + y, 0) / same.length / (other.reduce((x, y) => x + y, 0) / other.length);
      ratios.push(`${s} ${ratio.toFixed(3)}`);
      expect(ratio, s).toBeLessThanOrEqual(0.6);
    }
    console.info(`S2-3-16 (1) サブネットの比: ${ratios.join('・')}`);
  });

  it('S2-3: シードを写した応答で、似ている度（テストで計算）が 0.5 以上の人の組の距離の平均 ÷ 似ている度 0 の組の距離の平均が 0.6 以下（S2-3-16 (2)）', () => {
    const p = positions(SEED_NETWORK);
    const nodes = SEED_NETWORK.nodes;
    const high: number[] = [];
    const zero: number[] = [];
    for (let i = 0; i < nodes.length; i += 1)
      for (let j = i + 1; j < nodes.length; j += 1) {
        const s = jaccardOf(nodes[i]!.interfaces, nodes[j]!.interfaces);
        const d = dist(p.get(nodes[i]!.id)!, p.get(nodes[j]!.id)!);
        if (s >= 0.5) high.push(d);
        else if (s === 0) zero.push(d);
      }
    expect(high.length).toBeGreaterThan(0);
    expect(zero.length).toBeGreaterThan(0);
    const ratio = high.reduce((x, y) => x + y, 0) / high.length / (zero.reduce((x, y) => x + y, 0) / zero.length);
    console.info(
      `S2-3-16 (2) 似ている度の比: ${ratio.toFixed(3)}（0.5 以上 ${high.length}組・0 の組 ${zero.length}組）`,
    );
    expect(ratio).toBeLessThanOrEqual(0.6);
  });
});

describe('有限・最小の間隔・全体の大きさ（graph-style.md §18.2 の手順 6。S2-3-10・S2-3-13）', () => {
  for (const [label, net] of ALL_INPUTS) {
    it(`S2-3: ${label} で、すべての点の x・y が有限、どの2点の距離も組の間隔 g(i, j) − 許し 以上（グループは四角の対角線で数える）、中心からの距離の最大が 380 × V 以下（S2-3-10）`, () => {
      const p = positions(net);
      const bodies = bodiesOf(net);
      expect(p.size).toBe(bodies.length);
      for (const b of bodies) {
        const q = p.get(b.id);
        expect(q !== undefined && Number.isFinite(q.x) && Number.isFinite(q.y), `${b.id} ${JSON.stringify(q)}`).toBe(
          true,
        );
      }
      const tol = tolerance();
      const short: string[] = [];
      for (let i = 0; i < bodies.length; i += 1)
        for (let j = i + 1; j < bodies.length; j += 1) {
          const [a, b] = [bodies[i]!, bodies[j]!];
          const d = dist(p.get(a.id)!, p.get(b.id)!);
          const g = pairGap(a, b);
          if (d < g - tol) short.push(`${a.id}–${b.id} 距離 ${d} < g ${g}`);
        }
      expect(short).toEqual([]);
      expect(maxRadius(p)).toBeLessThanOrEqual(tok('ring3') * tok('netOverflowMax'));
    });
  }

  it('S2-3: 誤差の許し NET_GAP_TOLERANCE は正で、重なりとみなす距離 ε（netEpsilon）よりずっと小さい（見た目に効かない値。§18.2 の手順 6）（S2-3-10）', () => {
    expect(tolerance()).toBeGreaterThan(0);
    expect(tolerance()).toBeLessThanOrEqual(tok('netEpsilon') / 1e6);
  });

  it('S2-3: 200 点（ピア 190・グループ 10）の合成の応答で、配置の計算が 2 秒以内に終わり、すべての点の x・y が有限（最小の間隔は確かめない）（S2-3-13）', () => {
    const net = synthetic200();
    expect(net.nodes.length + net.groups.length).toBe(200);
    const start = performance.now();
    const p = networkPositions(net);
    const ms = performance.now() - start;
    console.info(`S2-3-13 200 点の配置: ${ms.toFixed(1)}ms`);
    expect(ms).toBeLessThan(2000);
    expect(p.size).toBe(200);
    for (const [id, q] of p) expect(Number.isFinite(q.x) && Number.isFinite(q.y), id).toBe(true);
  });

  // サイクル2（総合レビュー C1 の提案。コードレビュー C1 提案3 の守りの回帰。sprint-6-C1-dev-fix.md §2）:
  // 多さ（degree）が数でない人が1人いても、点の大きさの計算を通じて全点の位置が NaN に広がらない（collectPoints の守り）
  it('S2-3: シードを写した応答で1人（1次の 鈴木 一郎）の degree を NaN にしても、すべての点の x・y が有限（S2-3-10 の有限の守り）', () => {
    const net = copyOf(SEED_NETWORK);
    const target = net.nodes.find((n) => n.name === '鈴木 一郎');
    expect(target, 'シードを写した応答に 鈴木 一郎 がいる').toBeDefined();
    // JSON の写しでは NaN が null になるので、写した後に入れる
    target!.degree = Number.NaN;
    const p = networkPositions(net);
    expect(p.size).toBe(net.nodes.length + net.groups.length);
    const broken = [...p].filter(([, q]) => !(Number.isFinite(q.x) && Number.isFinite(q.y))).map(([id]) => id);
    expect(broken, '位置が有限でない点').toEqual([]);
  });
});

describe('ほどく部分の関数（graph-style.md §18.2 の手順 6。S2-3-19）', () => {
  type Pt = { id: string; x: number; y: number; isCenter: boolean };
  const BODY: Record<string, { isCenter: boolean; isGroup: boolean; degree: number }> = {
    c: { isCenter: true, isGroup: false, degree: 7 },
    p: { isCenter: false, isGroup: false, degree: 4 },
    q: { isCenter: false, isGroup: false, degree: 12 },
    r: { isCenter: false, isGroup: false, degree: 0 },
    s: { isCenter: false, isGroup: true, degree: 2 },
  };
  const bodyOf = (id: string) => ({ id, hop: null, ...BODY[id]! });

  function separate(points: Pt[]): Map<string, XY> {
    if (typeof mod.separateOverlaps !== 'function')
      throw new Error(
        'network-layout.ts が separateOverlaps を書き出していません（graph-style.md §18.2 の手順 6・提案3）',
      );
    const sorted = [...points].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).map((p) => ({ ...p }));
    const keyOf = (v: unknown): string =>
      typeof v === 'string' ? v : typeof v === 'number' ? sorted[v]!.id : (v as { id: string }).id;
    const gaps = (a: unknown, b: unknown) => pairGap(bodyOf(keyOf(a)), bodyOf(keyOf(b)));
    const out = mod.separateOverlaps(sorted, gaps) ?? sorted;
    const list: [string, XY][] =
      out instanceof Map
        ? [...(out as Map<string, XY>)]
        : (out as Pt[]).map((p) => [p.id, { x: p.x, y: p.y }] as [string, XY]);
    return new Map(list.map(([id, p]) => [id, { x: p.x, y: p.y }]));
  }

  const g = (a: string, b: string) => pairGap(bodyOf(a), bodyOf(b));

  it('S2-3: 同じ位置の2点（中心でない）を渡すと、id の小さい方が左、大きい方が右へ、それぞれ g(i, j) ÷ 2 動き、y は変わらない（S2-3-19 (1)(2)）', () => {
    const out = separate([
      { id: 'q', x: 10, y: 20, isCenter: false },
      { id: 'p', x: 10, y: 20, isCenter: false },
    ]);
    const [p, q] = [out.get('p')!, out.get('q')!];
    expect(p.x).toBeLessThan(q.x);
    expect(p.y).toBe(20);
    expect(q.y).toBe(20);
    expect(Math.abs(10 - p.x - g('p', 'q') / 2)).toBeLessThanOrEqual(1e-9);
    expect(Math.abs(q.x - 10 - g('p', 'q') / 2)).toBeLessThanOrEqual(1e-9);
  });

  it('S2-3: 片方が中心なら中心は動かず、もう一方だけが g(i, j) だけ動く（動かす量に許しを足さない。誤差 1e-9）（S2-3-19 (2)）', () => {
    const out = separate([
      { id: 'c', x: 0, y: 0, isCenter: true },
      { id: 'p', x: 0, y: 0, isCenter: false },
    ]);
    expect(out.get('c')).toEqual({ x: 0, y: 0 });
    expect(Math.abs(norm(out.get('p')!) - g('c', 'p'))).toBeLessThanOrEqual(1e-9);
    expect(out.get('p')!.y).toBe(0);
  });

  it('S2-3: 近すぎる2点（中心でない・斜め）は、δ = p_i − p_j の向きにそれぞれ (g − d) ÷ 2 ずつ離れ、真ん中は動かない（S2-3-19 (2)）', () => {
    const out = separate([
      { id: 'p', x: 0, y: 0, isCenter: false },
      { id: 'q', x: 6, y: 8, isCenter: false },
    ]);
    const [p, q] = [out.get('p')!, out.get('q')!];
    expect(Math.abs(dist(p, q) - g('p', 'q'))).toBeLessThanOrEqual(1e-9);
    expect(Math.abs((p.x + q.x) / 2 - 3)).toBeLessThanOrEqual(1e-9);
    expect(Math.abs((p.y + q.y) / 2 - 4)).toBeLessThanOrEqual(1e-9);
    // 向きは元の2点を結ぶ線の上（p は左下、q は右上へ）
    expect(Math.abs(p.x * 8 - p.y * 6)).toBeLessThanOrEqual(1e-9);
    expect(p.x).toBeLessThan(0);
    expect(q.x).toBeGreaterThan(6);
  });

  for (const [label, pts] of [
    [
      '中心でない3点',
      [
        { id: 'p', x: 5, y: 5, isCenter: false },
        { id: 'q', x: 5, y: 5, isCenter: false },
        { id: 'r', x: 5, y: 5, isCenter: false },
      ],
    ],
    [
      '中心と2点（グループを含む）',
      [
        { id: 'c', x: 0, y: 0, isCenter: true },
        { id: 'p', x: 0, y: 0, isCenter: false },
        { id: 's', x: 0, y: 0, isCenter: false },
      ],
    ],
  ] as [string, Pt[]][]) {
    it(`S2-3: ${label}が同じ位置の時も、結果の x・y がすべて有限で、どの組の距離も g(i, j) − 許し 以上（S2-3-19 (3)）`, () => {
      const out = separate(pts);
      const ids = pts.map((p) => p.id);
      for (const id of ids) expect(Number.isFinite(out.get(id)!.x) && Number.isFinite(out.get(id)!.y), id).toBe(true);
      for (let i = 0; i < ids.length; i += 1)
        for (let j = i + 1; j < ids.length; j += 1) {
          const [a, b] = [ids[i]!, ids[j]!];
          expect(dist(out.get(a)!, out.get(b)!), `${a}–${b}`).toBeGreaterThanOrEqual(g(a, b) - tolerance());
        }
      if (ids.includes('c')) expect(out.get('c')).toEqual({ x: 0, y: 0 });
    });
  }

  it('S2-3: 距離が g(i, j) − 許し 以上の2点は動かさない（ちょうど g・許しの半分だけ足りない・g より遠い）（S2-3-19 (4)）', () => {
    const gap = g('p', 'q');
    for (const d of [gap, gap - tolerance() / 2, gap + 1]) {
      const out = separate([
        { id: 'p', x: 1, y: 2, isCenter: false },
        { id: 'q', x: 1 + d, y: 2, isCenter: false },
      ]);
      expect(out.get('p'), `距離 ${d}`).toEqual({ x: 1, y: 2 });
      expect(out.get('q'), `距離 ${d}`).toEqual({ x: 1 + d, y: 2 });
    }
  });

  it('S2-3: 本体の大きいグループと大きい円の組は、下限 G より広い g(i, j) まで離す（グループは四角の対角線で数える）（S2-3-19・S2-3-10）', () => {
    expect(g('q', 's')).toBeGreaterThan(tok('netMinGap'));
    const out = separate([
      { id: 'q', x: 0, y: 0, isCenter: false },
      { id: 's', x: 1, y: 0, isCenter: false },
    ]);
    expect(Math.abs(dist(out.get('q')!, out.get('s')!) - g('q', 's'))).toBeLessThanOrEqual(1e-9);
  });
});

// 似ている度の組の数え方の確かめ（テストの道具が正しいことの前提。jaccardOf と pairKey）
describe('テストの道具（前提）', () => {
  it('jaccardOf は F-N2 の P・Q で 2/3、F-N3 の P・Q で 0。pairKey は向きによらない', () => {
    const byId = new Map(FN2.nodes.map((n) => [n.id, n.interfaces]));
    expect(jaccardOf(byId.get('P')!, byId.get('Q')!)).toBeCloseTo(2 / 3, 12);
    const fn3 = new Map(FN3.nodes.map((n) => [n.id, n.interfaces]));
    expect(jaccardOf(fn3.get('P')!, fn3.get('Q')!)).toBe(0);
    expect(pairKey('B', 'A')).toBe(pairKey('A', 'B'));
  });
});
