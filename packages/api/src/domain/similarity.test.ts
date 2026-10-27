// 似ている度（Jaccard 係数）の純関数のテスト。受入条件 S1-2-20（docs/design/network.md §1）
//
// 関数の名前と置き場所は仕様に無いため、仮に packages/api/src/domain/similarity.ts の
// similarity(a: ReadonlySet<string>, b: ReadonlySet<string>): number とする（インターフェースの id の集合を受け取る。報告に記載）
import { describe, expect, it } from 'vitest';
import { similarity } from './similarity';

const s = (...xs: string[]) => new Set(xs);

describe('similarity', () => {
  const cases: [string, Set<string>, Set<string>, number][] = [
    ['(空, 空) = 0', s(), s(), 0],
    ['({a}, 空) = 0', s('a'), s(), 0],
    ['({a,b}, {a,b}) = 1', s('a', 'b'), s('a', 'b'), 1],
    ['({a,b,c}, {a,b}) = 2/3', s('a', 'b', 'c'), s('a', 'b'), 2 / 3],
    ['({a}, {b}) = 0', s('a'), s('b'), 0],
  ];

  for (const [label, a, b, want] of cases) {
    it(`S1-2: ${label}、引数を入れ替えても同じ値（S1-2-20）`, () => {
      expect(Math.abs(similarity(a, b) - want)).toBeLessThanOrEqual(1e-9);
      expect(Math.abs(similarity(b, a) - want)).toBeLessThanOrEqual(1e-9);
    });
  }

  it('S1-2: 丸めずに返す（2/3 は 0.6666…で、0.67 にしない）（S1-2-20）', () => {
    expect(similarity(s('a', 'b', 'c'), s('a', 'b'))).not.toBe(0.67);
    expect(similarity(s('a', 'b', 'c'), s('a', 'b'))).toBeCloseTo(2 / 3, 12);
  });

  it('S1-2: 自分自身とはインターフェースが1件以上なら1、0件なら0（network.md §1）（S1-2-20）', () => {
    const t = s('a', 'b');
    expect(similarity(t, t)).toBe(1);
    const e = s();
    expect(similarity(e, e)).toBe(0);
  });
});
