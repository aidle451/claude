// ノードの大きさ・線の太さの関数のテスト。受入条件 S1-2-23（docs/design/ui/graph-style.md §3）
// 置き場所は仕様に無いため、仮に packages/web/src/graph/size.ts とする（報告に記載）
import { describe, expect, it } from 'vitest';
import { GRAPH_TOKENS } from './tokens';
import { edgeWidth, nodeSize } from './size';

describe('nodeSize(degree, isCenter, nodeScale)', () => {
  it('S1-2: 縮尺 1 で degree 0 → 24、6 → 44、12 以上 → 64、中心 → 72（S1-2-23）', () => {
    expect(nodeSize(0, false, 1)).toBeCloseTo(24, 9);
    expect(nodeSize(6, false, 1)).toBeCloseTo(44, 9);
    expect(nodeSize(12, false, 1)).toBeCloseTo(64, 9);
    expect(nodeSize(30, false, 1)).toBeCloseTo(64, 9);
    expect(nodeSize(3, true, 1)).toBeCloseTo(72, 9);
  });

  it('S1-2: 縮尺 0.5 で degree 0 → 12、6 → 22、12 以上 → 32、中心 → 36（S1-2-23）', () => {
    expect(nodeSize(0, false, 0.5)).toBeCloseTo(12, 9);
    expect(nodeSize(6, false, 0.5)).toBeCloseTo(22, 9);
    expect(nodeSize(12, false, 0.5)).toBeCloseTo(32, 9);
    expect(nodeSize(0, true, 0.5)).toBeCloseTo(36, 9);
  });

  it('S1-2: degree が大きいほど大きく（上限 cap まで）、下限・上限の範囲に収まる（S1-2-23）', () => {
    let prev = -Infinity;
    for (let d = 0; d <= GRAPH_TOKENS.degreeCap; d++) {
      const s = nodeSize(d, false, 1);
      expect(s).toBeGreaterThan(prev);
      expect(s).toBeGreaterThanOrEqual(GRAPH_TOKENS.nodeMin);
      expect(s).toBeLessThanOrEqual(GRAPH_TOKENS.nodeMax);
      prev = s;
    }
  });
});

describe('edgeWidth(strength, nodeScale)', () => {
  it('S1-2: 縮尺 1 で strength 0 → 1、2/3 → 5.67、1 → 8（S1-2-23）', () => {
    expect(edgeWidth(0, 1)).toBeCloseTo(1, 9);
    expect(edgeWidth(2 / 3, 1)).toBeCloseTo(1 + 7 * (2 / 3), 9);
    expect(edgeWidth(1, 1)).toBeCloseTo(8, 9);
  });

  it('S1-2: 縮尺 0.5 で strength 0 → 1（最小は縮尺をかけない）、2/3 → 3.33、1 → 4.5（S1-2-23）', () => {
    expect(edgeWidth(0, 0.5)).toBeCloseTo(1, 9);
    expect(edgeWidth(2 / 3, 0.5)).toBeCloseTo(1 + 3.5 * (2 / 3), 9);
    expect(edgeWidth(1, 0.5)).toBeCloseTo(4.5, 9);
  });

  it('S1-2: strength が大きいほど太く、strength 0 でも見える太さ（1 以上）（S1-2-23）', () => {
    let prev = -Infinity;
    for (const s of [0, 0.1, 0.25, 0.5, 0.75, 1]) {
      const w = edgeWidth(s, 0.5);
      expect(w).toBeGreaterThan(prev);
      expect(w).toBeGreaterThanOrEqual(1);
      prev = w;
    }
  });

  it('S1-2: 0 未満・1 超は 0・1 に丸めてから計算する（S1-2-23）', () => {
    expect(edgeWidth(-0.5, 1)).toBeCloseTo(edgeWidth(0, 1), 9);
    expect(edgeWidth(1.5, 1)).toBeCloseTo(edgeWidth(1, 1), 9);
  });
});
