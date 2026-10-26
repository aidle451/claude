// 同心円の配置の関数のテスト。受入条件 S1-2-22・T1-5-08 (2)(3)（docs/design/ui/graph-style.md §4.1〜§4.3・§9）
// ringLevel が「concentric の値（大きいほど内側）」、ringRadius・ringPositions が「hop ごとに固定の大きさのリング」に当たる。
// サイクル1 動作確認の不具合2の修正で、リングは横長の楕円（横の半径 = ringRadius(hop, ringX)、縦の半径 = ringRadius(hop, ringY)）
import cytoscape from 'cytoscape';
import { describe, expect, it } from 'vitest';
import { RING_RADIUS, ringGuideElements, ringLevel, ringPositions, ringRadius } from './layout';
import { graphScale } from './scale';
import { buildGraphStyle } from './style';
import { GRAPH_TOKENS } from './tokens';

type Hop = 0 | 1 | 2 | 3;

function dist(p: { x: number; y: number }): number {
  return Math.hypot(p.x, p.y);
}

/** hop ごとに n 人のノードを作る */
function nodesOf(counts: number[]): { id: string; hop: number }[] {
  return counts.flatMap((n, hop) => Array.from({ length: n }, (_, i) => ({ id: `h${hop}-${i}`, hop })));
}

/** 楕円の式の左辺 (x / rx)² + (y / ry)² */
function ellipseValue(p: { x: number; y: number }, hop: Hop, ringX: number, ringY: number): number {
  return (p.x / ringRadius(hop, ringX)) ** 2 + (p.y / ringRadius(hop, ringY)) ** 2;
}

describe('ringLevel(hop)', () => {
  it('S1-2: 値が hop 0 > hop 1 > hop 2 > hop 3（中心が最も内側、3次が最も外側）（S1-2-22）', () => {
    expect(ringLevel(0)).toBeGreaterThan(ringLevel(1));
    expect(ringLevel(1)).toBeGreaterThan(ringLevel(2));
    expect(ringLevel(2)).toBeGreaterThan(ringLevel(3));
  });

  it('S1-2: ringLevel(hop) は 3 - hop（hop 0 → 3、1 → 2、2 → 1、3 → 0。graph-style.md §4.1）（S1-2-22）', () => {
    expect(([0, 1, 2, 3] as Hop[]).map((hop) => ringLevel(hop))).toEqual([3, 2, 1, 0]);
  });
});

describe('ringRadius(hop, ringScale)', () => {
  it('S1-2: 縮尺 1 の半径は hop 0 → 0、1 → 214、2 → 297、3 → 380（RING_RADIUS。不具合2の修正で 160／270 から変更）（S1-2-22・T1-5-08）', () => {
    expect([...RING_RADIUS]).toEqual([0, 214, 297, 380]);
    expect([0, 1, 2, 3].map((h) => ringRadius(h as Hop))).toEqual([0, 214, 297, 380]);
  });

  it('S1-2: 実際の半径は RING_RADIUS × 縮尺（横・縦それぞれに使う）（S1-2-22）', () => {
    expect(ringRadius(1, 0.5)).toBeCloseTo(107, 9);
    expect(ringRadius(3, 0.487)).toBeCloseTo(380 * 0.487, 9);
  });
});

describe('ringPositions(nodes, ringX, ringY)', () => {
  for (const [ringX, ringY] of [
    [1, 1],
    [0.5, 0.5],
    [1, 0.487],
  ] as const) {
    it(`T1-5: (横 ${ringX}, 縦 ${ringY}) で各点がその hop の楕円 (x/rx)²+(y/ry)²=1 を誤差 1e-9 で満たし、hop 0 は原点（T1-5-08 (2)・S1-2-22）`, () => {
      const nodes = nodesOf([1, 7, 21, 19]);
      const pos = ringPositions(nodes, ringX, ringY);
      expect(pos.size).toBe(nodes.length);
      for (const n of nodes) {
        if (n.hop === 0) continue;
        const p = pos.get(n.id)!;
        expect(Math.abs(ellipseValue(p, n.hop as Hop, ringX, ringY) - 1), n.id).toBeLessThanOrEqual(1e-9);
      }
      expect(pos.get('h0-0')).toEqual({ x: 0, y: 0 });
    });
  }

  it('S1-2: 横と縦が同じ縮尺なら原点からの距離が ringRadius(hop, 縮尺) と誤差 1e-9 で一致（円）（S1-2-22）', () => {
    const nodes = nodesOf([1, 3, 5, 7]);
    const pos = ringPositions(nodes, 0.5, 0.5);
    for (const n of nodes) {
      expect(Math.abs(dist(pos.get(n.id)!) - ringRadius(n.hop as Hop, 0.5))).toBeLessThanOrEqual(1e-9);
    }
  });

  it('S1-2: 縦の縮尺を省くと横と同じ縮尺の円になる（T1-5-08 (2)・S1-2-22）', () => {
    const nodes = nodesOf([1, 3, 5, 7]);
    const omitted = ringPositions(nodes, 0.5);
    const both = ringPositions(nodes, 0.5, 0.5);
    for (const n of nodes) {
      const a = omitted.get(n.id)!;
      const b = both.get(n.id)!;
      expect(Math.abs(a.x - b.x)).toBeLessThanOrEqual(1e-9);
      expect(Math.abs(a.y - b.y)).toBeLessThanOrEqual(1e-9);
      expect(Math.abs(dist(a) - ringRadius(n.hop as Hop, 0.5))).toBeLessThanOrEqual(1e-9);
    }
  });

  it('T1-5: hop 1 の1人目は真上 (0, −縦の半径)、hop 1 が4人の時の2人目は真右 (横の半径, 0)（T1-5-08 (2)）', () => {
    const [ringX, ringY] = [1, 0.487];
    const pos = ringPositions(nodesOf([1, 4, 4]), ringX, ringY);
    const first = pos.get('h1-0')!;
    expect(Math.abs(first.x)).toBeLessThanOrEqual(1e-9);
    expect(Math.abs(first.y - -ringRadius(1, ringY))).toBeLessThanOrEqual(1e-9);
    const second = pos.get('h1-1')!;
    expect(Math.abs(second.x - ringRadius(1, ringX))).toBeLessThanOrEqual(1e-9);
    expect(Math.abs(second.y)).toBeLessThanOrEqual(1e-9);
  });

  it('S1-2: 2周目は半分ずらす（4人の1人目は角度 −45°。x = rx cos、y = ry sin）（graph-style.md §4.2）（S1-2-22）', () => {
    const [ringX, ringY] = [1, 0.487];
    const pos = ringPositions(nodesOf([1, 4, 4]), ringX, ringY);
    const p = pos.get('h2-0')!;
    expect(p.x).toBeCloseTo(ringRadius(2, ringX) * Math.cos(-Math.PI / 4), 9);
    expect(p.y).toBeCloseTo(ringRadius(2, ringY) * Math.sin(-Math.PI / 4), 9);
  });

  it('S1-2: 外側の段が空でも詰めない（最大の hop が 1 の入力でも、hop 1 は同じ楕円の上・同じ位置）（T1-5-08 (2)・S1-2-22）', () => {
    const [ringX, ringY] = [1, 0.487];
    const onlyFirst = ringPositions(nodesOf([1, 4]), ringX, ringY);
    const full = ringPositions(nodesOf([1, 4, 2, 2]), ringX, ringY);
    for (let i = 0; i < 4; i += 1) {
      const a = onlyFirst.get(`h1-${i}`)!;
      const b = full.get(`h1-${i}`)!;
      expect(Math.abs(ellipseValue(a, 1, ringX, ringY) - 1)).toBeLessThanOrEqual(1e-9);
      expect(Math.abs(a.x - b.x)).toBeLessThanOrEqual(1e-9);
      expect(Math.abs(a.y - b.y)).toBeLessThanOrEqual(1e-9);
    }
  });
});

describe('ringGuideElements(scale)', () => {
  it('S1-2: 輪の目安は ring-guide-1〜3 の3つで、クラス ring-guide、位置は原点（空の輪も描く）（S1-2-22）', () => {
    const guides = ringGuideElements(graphScale(869, 465));
    expect(guides.map((g) => g.data.id)).toEqual(['ring-guide-1', 'ring-guide-2', 'ring-guide-3']);
    for (const g of guides) {
      const classes = Array.isArray(g.classes) ? g.classes : String(g.classes ?? '').split(/\s+/);
      expect(classes).toContain('ring-guide');
      expect(g.position).toEqual({ x: 0, y: 0 });
    }
  });

  it('T1-5: data の w が横の半径の2倍、h が縦の半径の2倍（869×465 で 428×212.3／594×294.7／760×377.0）（T1-5-08 (3)）', () => {
    const scale = graphScale(869, 465);
    const guides = ringGuideElements(scale) as unknown as { data: { w: number; h: number } }[];
    const want: [number, number][] = [
      [428, 212.3],
      [594, 294.7],
      [760, 377.0],
    ];
    guides.forEach((g, i) => {
      const k = (i + 1) as Hop;
      expect(g.data.w).toBeCloseTo(2 * ringRadius(k, scale.ringX), 9);
      expect(g.data.h).toBeCloseTo(2 * ringRadius(k, scale.ringY), 9);
      expect(g.data.w).toBeCloseTo(want[i]![0], 1);
      expect(g.data.h).toBeCloseTo(want[i]![1], 1);
    });
  });

  it('T1-5: 描画なしの Cytoscape.js に入れると style の width・height が w・h の値（楕円で描かれる）（T1-5-08 (3)）', () => {
    const scale = graphScale(869, 465);
    const guides = ringGuideElements(scale) as unknown as { data: { id: string; w: number; h: number } }[];
    const cy = cytoscape({
      headless: true,
      styleEnabled: true,
      style: buildGraphStyle(GRAPH_TOKENS) as unknown as cytoscape.StylesheetJson,
      elements: guides as unknown as cytoscape.ElementDefinition[],
    });
    try {
      for (const g of guides) {
        const node = cy.getElementById(g.data.id);
        expect(Number.parseFloat(String(node.style('width'))), `${g.data.id} の width`).toBeCloseTo(g.data.w, 6);
        expect(Number.parseFloat(String(node.style('height'))), `${g.data.id} の height`).toBeCloseTo(g.data.h, 6);
      }
    } finally {
      cy.destroy();
    }
  });
});
