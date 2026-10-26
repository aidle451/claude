// キャンバスの大きさに合わせる縮尺の関数のテスト。受入条件 S1-2-22（リングの大きさの決め方）・T1-5-08 (1)（横・縦の縮尺）
// 仕様: docs/design/ui/graph-style.md §4.4・§9（期待値は §9 の表の3桁の値を toBeCloseTo(期待値, 3) で比べる）
// サイクル1 動作確認の不具合2の修正で、輪を横長の楕円にした（横の縮尺 ringX・縦の縮尺 ringY。旧 ring は廃止）。
// 名前の出し分けの境目（旧 subLabelMinZoomed）は labels.test.ts の subLabelMinZoom に移した（不具合1の修正）
import { describe, expect, it } from 'vitest';
import { graphScale, viewportFor } from './scale';
import { GRAPH_TOKENS } from './tokens';

/** 説明, 幅, 高さ, 横の縮尺, 縦の縮尺, 円の縮尺, 拡大率（graph-style.md §9 の表） */
const TABLE: [string, number, number, number, number, number, number][] = [
  ['PC 1280×800 のキャンバス 869×465', 869, 465, 1, 0.496, 0.5, 1],
  ['PC 1280×800 の実測のキャンバス 870×458', 870, 458, 1, 0.487, 0.5, 1],
  ['PC 1280×700 のキャンバス 869×365', 869, 365, 1, 0.39, 0.5, 0.945],
  ['PC 1024×768 のキャンバス 614×433', 614, 433, 0.692, 0.454, 0.5, 1],
  ['スマホ 390×844 のキャンバス 390×388', 390, 388, 0.397, 0.395, 0.5, 1],
  ['スマホ 375×812 のキャンバス 375×373', 375, 373, 0.39, 0.39, 0.5, 0.968],
  ['スマホ 320×568 のキャンバス 320×318', 320, 318, 0.39, 0.39, 0.5, 0.812],
  ['横向き 318×318', 318, 318, 0.39, 0.39, 0.5, 0.812],
  ['拡大 400% 230×318（縦長）', 230, 318, 0.39, 0.39, 0.5, 0.562],
  ['jsdom 0×0', 0, 0, 0.39, 0.39, 0.5, 1],
];

describe('graphScale(width, height)', () => {
  for (const [label, w, h, ringX, ringY, node, zoom] of TABLE) {
    it(`T1-5: ${label} → 横 ${ringX}・縦 ${ringY}・円 ${node}・拡大率 ${zoom}（graph-style.md §9）（T1-5-08 (1)・S1-2-22）`, () => {
      const s = graphScale(w, h);
      expect(s.ringX).toBeCloseTo(ringX, 3);
      expect(s.ringY).toBeCloseTo(ringY, 3);
      expect(s.node).toBeCloseTo(node, 3);
      expect(s.zoom).toBeCloseTo(zoom, 3);
    });
  }

  it('T1-5: どの大きさでも横の縮尺 ≥ 縦の縮尺（縦長の楕円にしない）（T1-5-08 (1)）', () => {
    for (const [, w, h] of TABLE) {
      const s = graphScale(w, h);
      expect(s.ringX, `${w}×${h}`).toBeGreaterThanOrEqual(s.ringY);
    }
    // 表にない大きさも念のため（縦長・極端に横長）
    for (const [w, h] of [
      [200, 800],
      [2000, 330],
      [1600, 900],
    ]) {
      const s = graphScale(w, h);
      expect(s.ringX, `${w}×${h}`).toBeGreaterThanOrEqual(s.ringY);
    }
  });

  it('T1-5: 幅が高さ以下のキャンバス（230×318）では横と縦の縮尺が同じ（円）（T1-5-08 (1)）', () => {
    const s = graphScale(230, 318);
    expect(s.ringX).toBe(s.ringY);
  });

  it('T1-5: 旧い1つの縮尺 ring は持たない（横・縦に分けた。graph-style.md §4.4）（T1-5-08 (1)）', () => {
    expect(graphScale(869, 465)).not.toHaveProperty('ring');
  });

  it('T1-5: 縮尺の下限でも隣の輪の最大の円どうしが重ならない（輪の間隔 × 下限 > 最大の円の直径。graph-style.md §4.1・§4.4）（T1-5-08 (1)）', () => {
    const t = GRAPH_TOKENS;
    const maxDiameter = t.nodeMax * t.nodeScaleMin; // 32
    expect((t.ring2 - t.ring1) * t.scaleMin).toBeGreaterThan(maxDiameter);
    expect((t.ring3 - t.ring2) * t.scaleMin).toBeGreaterThan(maxDiameter);
    expect(t.ring1 * t.scaleMin).toBeGreaterThan(maxDiameter);
  });
});

describe('viewportFor(width, height, scale)', () => {
  it('S1-2: 拡大率は scale.zoom、原点（中心の人）をキャンバスの真ん中に置く（S1-2-22）', () => {
    const s = graphScale(869, 465);
    expect(viewportFor(869, 465, s)).toEqual({ zoom: s.zoom, pan: { x: 869 / 2, y: 465 / 2 } });
  });

  it('S1-2: 小さいキャンバス（320×318）では拡大率が 1 未満（図全体を縮める）（S1-2-22・T1-5-08 (1)）', () => {
    const s = graphScale(320, 318);
    expect(viewportFor(320, 318, s).zoom).toBeCloseTo(0.812, 3);
  });
});
