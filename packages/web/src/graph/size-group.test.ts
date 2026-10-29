// ピアグループの四角の大きさ（多さ＝接続の数）の関数のテスト。受入条件 PG-7-34（graph-style.md §10.1.1・§10.6 (d)）
// 関数の名前は仕様のとおり groupSize(degree, nodeScale)。置き場所は円の nodeSize と同じ packages/web/src/graph/size.ts とする
// （Sprint 3 サイクル1 テスト設計。四角の一辺を求める式は1か所だけに置く: toGroupElements と groupPositions が同じ関数を使う。§10.6.1）
import { describe, expect, it } from 'vitest';
import { groupSize } from './size';

describe('groupSize(degree, nodeScale)（graph-style.md §10.1.1。PG-7-34）', () => {
  it('PG-7: 縮尺 0.5 で degree 0 → 15、1 → 19.5、4 以上 → 24（誤差 1e-9。最小 30・最大 48・上限 4 のユーザー決定 2026-10-28）（PG-7-34）', () => {
    expect(groupSize(0, 0.5)).toBeCloseTo(15, 9);
    expect(groupSize(1, 0.5)).toBeCloseTo(19.5, 9);
    expect(groupSize(4, 0.5)).toBeCloseTo(24, 9);
    expect(groupSize(10, 0.5)).toBeCloseTo(24, 9);
  });

  it('PG-7: 縮尺 0.5 で degree 2 → 21.4、3 → 22.8（平方根で写す。表の値。小数1桁）（PG-7-34）', () => {
    expect(groupSize(2, 0.5)).toBeCloseTo(21.4, 1);
    expect(groupSize(3, 0.5)).toBeCloseTo(22.8, 1);
    // 式のとおり: (30 + 18 × √(d / 4)) × 0.5
    expect(groupSize(2, 0.5)).toBeCloseTo((30 + 18 * Math.sqrt(2 / 4)) * 0.5, 9);
  });

  it('PG-7: 縮尺 1 で degree 0 → 30、1 → 39、4 → 48（PG-7-34）', () => {
    expect(groupSize(0, 1)).toBeCloseTo(30, 9);
    expect(groupSize(1, 1)).toBeCloseTo(39, 9);
    expect(groupSize(4, 1)).toBeCloseTo(48, 9);
  });

  it('PG-7: degree が 0 未満・整数でない時は 0 に丸める（-1 と NaN は degree 0 と同じ）（graph-style.md §10.1.1 のコメント）（PG-7-34）', () => {
    expect(groupSize(-1, 0.5)).toBeCloseTo(15, 9);
    expect(groupSize(Number.NaN, 0.5)).toBeCloseTo(15, 9);
  });

  it('PG-7: degree が増えるほど大きく（上限 4 まで）、最小と最大の間に収まる（PG-7-34）', () => {
    let prev = -Infinity;
    for (let d = 0; d <= 4; d += 1) {
      const s = groupSize(d, 1);
      expect(s).toBeGreaterThan(prev);
      expect(s).toBeGreaterThanOrEqual(30);
      expect(s).toBeLessThanOrEqual(48);
      prev = s;
    }
  });
});
