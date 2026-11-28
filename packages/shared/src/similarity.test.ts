// 似ている度（Jaccard 係数）を api と web で共有する関数のテスト（Sprint 6。S2-3。ADR 0013 の決定 1・network.md §13.2）。
// 受入条件 S2-3-02（インターフェースは種別と名前の組で比べる）と、S2-3-01 の元になる関数（線のある組で応答の strength と一致する値）。
//
// 関数の名前と置き場所は仕様に無い（ADR 0013 は「似ている度の関数を @scb/shared に移して api と web で共有することを推奨。developer が決める」）。
// テストは設計の推奨に合わせ、仮に @scb/shared（packages/shared/src/index.ts から公開）の次の2つとする（報告 sprint-6-C1-test.md に記載）:
//   similarity(a: ReadonlySet<string>, b: ReadonlySet<string>): number          … 今の packages/api/src/domain/similarity.ts を移したもの
//   interfaceSimilarity(a: readonly Interface[], b: readonly Interface[]): number … インターフェースの一覧を種別と名前の組の集合にして比べる
// developer が別の名前・置き場所（web に別に書くなど）にした時は、このテストの import を直す（network.md §13.2: web に別に書く時は
// api の単体テストと同じ例を web にも置く）
import { describe, expect, it } from 'vitest';
import type { Interface } from './index';
import * as shared from './index';

type SetFn = (a: ReadonlySet<string>, b: ReadonlySet<string>) => number;
type ListFn = (a: readonly Interface[], b: readonly Interface[]) => number;

const exported = shared as unknown as { similarity?: SetFn; interfaceSimilarity?: ListFn };

function similarity(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (typeof exported.similarity !== 'function')
    throw new Error('@scb/shared に similarity がありません（ADR 0013 の決定 1）');
  return exported.similarity(a, b);
}

function interfaceSimilarity(a: readonly Interface[], b: readonly Interface[]): number {
  if (typeof exported.interfaceSimilarity !== 'function')
    throw new Error('@scb/shared に interfaceSimilarity がありません（ADR 0013 の決定 1・network.md §13.2）');
  return exported.interfaceSimilarity(a, b);
}

const s = (...xs: string[]) => new Set(xs);
const thought = (name: string): Interface => ({ category: 'thought', name });
const skill = (name: string): Interface => ({ category: 'skill', name });
const activity = (name: string): Interface => ({ category: 'activity', name });

describe('similarity（集合の Jaccard 係数。api の今の単体テストと同じ例。network.md §1）', () => {
  const cases: [string, Set<string>, Set<string>, number][] = [
    ['(空, 空) = 0', s(), s(), 0],
    ['({a}, 空) = 0', s('a'), s(), 0],
    ['({a,b}, {a,b}) = 1', s('a', 'b'), s('a', 'b'), 1],
    ['({a,b,c}, {a,b}) = 2/3', s('a', 'b', 'c'), s('a', 'b'), 2 / 3],
    ['({a}, {b}) = 0', s('a'), s('b'), 0],
  ];
  for (const [label, a, b, want] of cases) {
    it(`S2-3: ${label}、引数を入れ替えても同じ値（S1-2-20 の例を共有の関数で。S2-3-02）`, () => {
      expect(Math.abs(similarity(a, b) - want)).toBeLessThanOrEqual(1e-9);
      expect(Math.abs(similarity(b, a) - want)).toBeLessThanOrEqual(1e-9);
    });
  }
});

describe('interfaceSimilarity（インターフェースは種別と名前の組で比べる。network.md §13.2）', () => {
  it('S2-3: 名前が同じで種別が違うインターフェース（F-N3 の P {思い「共通」} と Q {技術「共通」}）の似ている度は 0（名前だけで比べると 1 になる誤りを見つける）（S2-3-02）', () => {
    expect(interfaceSimilarity([thought('共通')], [skill('共通')])).toBe(0);
  });

  it('S2-3: F-N2 の P {思い x1・技術 x2} と Q {思い x1・技術 x2・活動 x3} は 2/3（誤差 1e-9）、引数を入れ替えても同じ（S2-3-02）', () => {
    const p = [thought('x1'), skill('x2')];
    const q = [thought('x1'), skill('x2'), activity('x3')];
    expect(Math.abs(interfaceSimilarity(p, q) - 2 / 3)).toBeLessThanOrEqual(1e-9);
    expect(Math.abs(interfaceSimilarity(q, p) - 2 / 3)).toBeLessThanOrEqual(1e-9);
  });

  it('S2-3: インターフェース0件どうしは 0、片方だけ0件も 0（S2-3-02）', () => {
    expect(interfaceSimilarity([], [])).toBe(0);
    expect(interfaceSimilarity([thought('a1')], [])).toBe(0);
  });

  it('S2-3: 並びに頼らない（集合として比べる）。同じ組の重複があっても集合として数える（S2-3-02・S2-3-04）', () => {
    const a = [thought('a1'), skill('a2'), activity('a3')];
    const b = [activity('a3'), thought('a1')];
    expect(Math.abs(interfaceSimilarity(a, b) - 2 / 3)).toBeLessThanOrEqual(1e-9);
    expect(Math.abs(interfaceSimilarity([...a].reverse(), [...b].reverse()) - 2 / 3)).toBeLessThanOrEqual(1e-9);
    expect(Math.abs(interfaceSimilarity([...a, thought('a1')], b) - 2 / 3)).toBeLessThanOrEqual(1e-9);
  });
});
