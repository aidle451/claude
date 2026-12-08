// @vitest-environment node
// グループを力の計算に入れることの確かめ（Sprint 7 T7-4。Sprint 6 範囲の線引き 5「ピアグループはピアと同じ配置の計算に入れる」）。
// 受入条件 T7-4-01〜T7-4-05。入力は sprint-7.md の F-N10・F-N11（test/network-fixtures.ts）と、シードを写した応答。
// 「メンバーの位置の平均に置いてからほどくだけ」「線の相手の平均に置くだけ」の作りでは落ち、似ている度で引き合う力（α）を 0 にしても落ちる
// （たまたま通る入力でない）ことを確かめる。α を 0 にする差し替えは S2-3-14 と同じ（vi.doMock で ./tokens を差し替えて読み込み直す）
import type { Network } from '@scb/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { networkPositions } from './network-layout';
import * as layout from './network-layout';
import { CLUSTER_A, CLUSTER_B, FN10, FN11, FN1, copyOf, jaccardOf, scrambled } from '../test/network-fixtures';
import { type XY, bodiesOf, centroid, dist, maxRadius, pairGap, tok } from '../test/network-geometry';
import { SEED_NETWORK } from '../test/seed-network-response';

type Positions = ReadonlyMap<string, XY>;

function positions(net: Network): Positions {
  return networkPositions(copyOf(net));
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.doUnmock('./tokens');
  vi.resetModules();
});

/** GRAPH_TOKENS の一部を差し替えて配置のファイルを読み込み直し、その networkPositions を返す（S2-3-14 と同じ） */
async function layoutWith(over: Record<string, number>): Promise<(net: Network) => Positions> {
  vi.resetModules();
  vi.doMock('./tokens', async (importOriginal) => {
    const orig = await importOriginal<typeof import('./tokens')>();
    return { ...orig, GRAPH_TOKENS: { ...orig.GRAPH_TOKENS, ...over } };
  });
  const fresh = (await import('./network-layout')) as { networkPositions: (n: Network) => Positions };
  return (net) => fresh.networkPositions(copyOf(net));
}

/** グループ id から塊A・塊B の4点の重心までの距離 */
function toClusters(p: Positions, id: string): { toA: number; toB: number; text: string } {
  const at = p.get(id)!;
  const toA = dist(at, centroid(CLUSTER_A.map((x) => p.get(x)!)));
  const toB = dist(at, centroid(CLUSTER_B.map((x) => p.get(x)!)));
  return { toA, toB, text: `${id}→A ${toA.toFixed(1)}・${id}→B ${toB.toFixed(1)}` };
}

const NEW_INPUTS: readonly [string, Network][] = [
  ['F-N10', FN10],
  ['F-N11', FN11],
];

describe('前提の固定の応答（sprint-7.md の F-N10・F-N11）', () => {
  it('T7-4: F-N10 は F-N1 にグループ H（塊B と同じインターフェース。メンバー A1・A2、接続なし）を足したもの。H と塊B の似ている度は 1、塊A・C とは 0', () => {
    const h = FN10.groups.find((g) => g.id === 'H')!;
    expect(FN10.groups.map((g) => g.id)).toEqual(['G', 'H']);
    expect(FN10.memberships.filter((m) => m.group === 'H').map((m) => m.peer)).toEqual(['A1', 'A2']);
    expect(FN10.groupConnections).toEqual([]);
    expect(FN10.groupGroupConnections).toEqual([]);
    expect(FN10.nodes).toEqual(FN1.nodes);
    for (const n of FN10.nodes) {
      const want = CLUSTER_B.includes(n.id) ? 1 : 0;
      expect(jaccardOf(h.interfaces, n.interfaces), n.id).toBe(want);
    }
  });

  it('T7-4: F-N11 は F-N1 から G を除き、グループ K（塊A と同じインターフェース。memberships 無し・memberCount 2、K–B1 の接続1本）を足したもの。K–B1 の strength 0、K の degree 1、B1 の degree は F-N1 + 1', () => {
    const k = FN11.groups.find((g) => g.id === 'K')!;
    expect(FN11.groups.map((g) => g.id)).toEqual(['K']);
    expect(FN11.memberships).toEqual([]);
    expect(k.memberCount).toBe(2);
    expect(FN11.groupConnections).toEqual([{ group: 'K', peer: 'B1', strength: 0 }]);
    expect(k.degree).toBe(1);
    const b1 = (net: Network) => net.nodes.find((n) => n.id === 'B1')!.degree;
    expect(b1(FN11)).toBe(b1(FN1) + 1);
    for (const n of FN11.nodes) {
      const want = CLUSTER_B.includes(n.id) ? 0 : 1;
      expect(jaccardOf(k.interfaces, n.interfaces), n.id).toBe(want);
    }
  });
});

describe('グループはインターフェースの似ている度で置かれる（T7-4-01〜T7-4-03）', () => {
  it('T7-4: F-N10 で、H から塊B の4点の重心までの距離は、塊A の4点の重心までの距離より小さい（メンバーが塊A でも、インターフェースの近い塊B の側に寄る）（T7-4-01）', () => {
    const r = toClusters(positions(FN10), 'H');
    console.info(`T7-4-01 ${r.text}`);
    expect(r.toB, r.text).toBeLessThan(r.toA);
  });

  it('T7-4: F-N10 で α（netAttract）を 0 にした配置では、上の条件が落ちる（H は所属の線だけで A1・A2 に引かれる。たまたま通る入力でない）（T7-4-02）', async () => {
    const withoutAlpha = await layoutWith({ netAttract: 0 });
    const r = toClusters(withoutAlpha(FN10), 'H');
    console.info(`T7-4-02 α=0 ${r.text}`);
    expect(
      r.toB < r.toA,
      `α = 0 でも通ってしまう（id を替えて落ちる形にする。替えても落ちなければ architect へ）: ${r.text}`,
    ).toBe(false);
  });

  it('T7-4: F-N11 で、K から塊A の4点の重心までの距離は、塊B の4点の重心までの距離より小さい（図にメンバーのいないグループも、線の相手 B1 でなくインターフェースで置かれる）（T7-4-03）', () => {
    const r = toClusters(positions(FN11), 'K');
    console.info(`T7-4-03 ${r.text}`);
    expect(r.toA, r.text).toBeLessThan(r.toB);
  });

  it('T7-4: F-N11 で α（netAttract）を 0 にした配置では、上の条件が落ちる（T7-4-03 の後半）', async () => {
    const withoutAlpha = await layoutWith({ netAttract: 0 });
    const r = toClusters(withoutAlpha(FN11), 'K');
    console.info(`T7-4-03 α=0 ${r.text}`);
    expect(
      r.toA < r.toB,
      `α = 0 でも通ってしまう（id を替えて落ちる形にする。替えても落ちなければ architect へ）: ${r.text}`,
    ).toBe(false);
  });
});

// テスト設計レビューの提案1（受入条件に無い確かめ。architect の確認待ち。要らないと決まれば消す）:
// 「ピアの位置をグループ抜きで先に決め、後からグループだけを置く」作りでは、グループの力がピアに戻らず、T7-4-01〜05 はすべて通ってしまう。
// Sprint 6 の範囲の線引き 5「ピアと同じ配置の計算に入れる」の確かめとして、H を足すとメンバー A1・A2 の位置も動くことを見る
// （今の作りの実測: 塊B の重心までの距離 A1 376.6 → 358.5・A2 384.3 → 359.0）
describe('グループの力はピアにも働く（範囲の線引き 5 の確かめ。T7-4 に足した確かめ）', () => {
  it('T7-4: F-N10（F-N1 に H を足した）では、H のメンバー A1・A2 の位置が F-N1 と違い、どちらも F-N1 より塊B の4点の重心に近い（後からグループだけを置く作りで落ちる）', () => {
    const before = positions(FN1);
    const after = positions(FN10);
    const toB = (p: Positions, id: string) => dist(p.get(id)!, centroid(CLUSTER_B.map((x) => p.get(x)!)));
    for (const id of ['A1', 'A2']) {
      const text = `${id}→B F-N1 ${toB(before, id).toFixed(1)}・F-N10 ${toB(after, id).toFixed(1)}`;
      console.info(`T7-4 追加 ${text}`);
      expect(after.get(id), `${id} の位置が H を足しても変わらない`).not.toEqual(before.get(id));
      expect(toB(after, id), text).toBeLessThan(toB(before, id));
    }
  });
});

describe('F-N10・F-N11 も同じ位置・並びによらない・有限と間隔（T7-4-04。S2-3-03・S2-3-04・S2-3-10 の入力に足す）', () => {
  const tolerance = (): number => {
    const v = (layout as unknown as { NET_GAP_TOLERANCE?: number }).NET_GAP_TOLERANCE;
    if (typeof v !== 'number') throw new Error('network-layout.ts が NET_GAP_TOLERANCE を書き出していません');
    return v;
  };
  const idsOfAll = (net: Network) => [...net.nodes.map((n) => n.id), ...net.groups.map((g) => g.id)];

  for (const [label, net] of NEW_INPUTS) {
    it(`T7-4: ${label} で、配置を2回計算すると、すべての点の x・y が完全に同じ（===）（S2-3-03・T7-4-04）`, () => {
      const first = positions(net);
      const second = positions(net);
      expect([...first.keys()].sort()).toEqual(idsOfAll(net).sort());
      for (const id of idsOfAll(net)) {
        expect(second.get(id)!.x, id).toBe(first.get(id)!.x);
        expect(second.get(id)!.y, id).toBe(first.get(id)!.y);
      }
    });

    it(`T7-4: ${label} で、6つの並び・interfaces の並びを逆にし、線の向きを入れ替えても、すべての点の x・y が完全に同じ（S2-3-04・T7-4-04）`, () => {
      const base = positions(net);
      const turned = networkPositions(scrambled(copyOf(net)));
      for (const id of idsOfAll(net)) {
        expect(turned.get(id)!.x, id).toBe(base.get(id)!.x);
        expect(turned.get(id)!.y, id).toBe(base.get(id)!.y);
      }
    });

    it(`T7-4: ${label} で、すべての点の x・y が有限、どの2点の距離も組の間隔 g(i, j) − 許し 以上、中心からの距離の最大が 380 × V 以下（S2-3-10・T7-4-04）`, () => {
      const p = positions(net);
      const bodies = bodiesOf(net);
      expect(p.size).toBe(bodies.length);
      for (const b of bodies) {
        const q = p.get(b.id);
        expect(q !== undefined && Number.isFinite(q.x) && Number.isFinite(q.y), b.id).toBe(true);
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
      expect(p.get(net.center)).toEqual({ x: 0, y: 0 });
    });
  }
});

describe('シードを写した応答のグループとピアの距離（T7-4-05。S2-3-16 (2) のグループの版）', () => {
  it('T7-4: グループとピア（中心を含む）の組のうち、似ている度（テストで計算）が 0.5 以上の組の距離の平均は、似ている度 0 の組の距離の平均より小さい（T7-4-05）', () => {
    const p = positions(SEED_NETWORK);
    const high: number[] = [];
    const zero: number[] = [];
    for (const g of SEED_NETWORK.groups)
      for (const n of SEED_NETWORK.nodes) {
        const s = jaccardOf(g.interfaces, n.interfaces);
        const d = dist(p.get(g.id)!, p.get(n.id)!);
        if (s >= 0.5) high.push(d);
        else if (s === 0) zero.push(d);
      }
    const mean = (xs: number[]) => xs.reduce((x, y) => x + y, 0) / xs.length;
    console.info(
      high.length === 0
        ? `T7-4-05 似ている度 0.5 以上の組が 0（architect へ戻す）。0 の組 ${zero.length}組`
        : `T7-4-05 0.5 以上 ${high.length}組 平均 ${mean(high).toFixed(1)}・0 の組 ${zero.length}組 平均 ${mean(zero).toFixed(1)}`,
    );
    expect(high.length, '似ている度 0.5 以上のグループとピアの組が無い（architect へ戻す）').toBeGreaterThan(0);
    expect(zero.length).toBeGreaterThan(0);
    expect(mean(high)).toBeLessThan(mean(zero));
  });
});
