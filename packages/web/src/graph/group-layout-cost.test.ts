// ピアグループの置き場所の計算の「調べる量」のテスト（コードレビュー C1 要修正1・PG-6-24）。
// 時間は環境で変わるので、輪をまたぐかの確かめ（輪の半径の計算）の回数で、グループの数だけ描ける範囲の全体を調べ直していないかを見る。
// 輪の半径の関数を「本物を呼ぶ見張り」に替える（値は変えない）。見張りは1回ごとに重いので、時間の上限のテストは group-layout.test.ts に置く
import { describe, expect, it, vi } from 'vitest';
import { LARGE_COUNTS, largeGroups, personsByCounts } from '../test/group-layout-input';
import { groupPositions } from './group-layout';
import { ringRadius } from './layout';
import { type GraphScale, graphScale } from './scale';
import { GRAPH_TOKENS } from './tokens';

vi.mock('./layout', async (importOriginal) => {
  const m = await importOriginal<typeof import('./layout')>();
  return { ...m, ringRadius: vi.fn(m.ringRadius) };
});

/** 描ける範囲（§4.6.2 の1）の格子の点の数。1つのグループで描ける範囲の全体を調べるとこの数の候補になる */
function gridPointCount(scale: GraphScale, w: number, h: number): number {
  const grid = GRAPH_TOKENS.groupGrid;
  const P = GRAPH_TOKENS.fitPadding;
  const X = (w / 2 - P) / scale.zoom;
  const Y = (h / 2 - P) / scale.zoom;
  return (2 * Math.floor(X / grid) + 1) * (2 * Math.floor(Y / grid) + 1);
}

const CANVASES = [
  { label: '大きい画面の PC 1800×1000', w: 1800, h: 1000 },
  { label: '2400×1300', w: 2400, h: 1300 },
];

describe('groupPositions の調べる量（コードレビュー C1 要修正1・PG-6-24）', () => {
  const { groups, lines } = largeGroups(20);

  for (const c of CANVASES) {
    it(`PG-6: ${c.label}・人 60人・グループ 20個 — 輪の半径の計算の回数が「描ける範囲の全体を2回調べる量」（格子の点の数 × 3輪 × 横縦の2 × 2回）以下（グループの数だけ全体を調べ直さない）（PG-6-24）`, () => {
      const scale = graphScale(c.w, c.h);
      // Sprint 4 で読み替え（FB2-7。graph-style.md §14.2）: 人に多さ（degree）を持たせ、自分・中心の id を渡す
      const persons = personsByCounts(scale, LARGE_COUNTS).map((p) => ({ ...p, degree: 4 }));
      const spy = vi.mocked(ringRadius);
      spy.mockClear();
      (groupPositions as unknown as (...args: unknown[]) => unknown)(
        groups,
        lines,
        persons,
        scale,
        { width: c.w, height: c.h },
        { selfId: 'p0-00', centerId: 'p0-00' },
      );
      const calls = spy.mock.calls.length;
      const limit = gridPointCount(scale, c.w, c.h) * 3 * 2 * 2;
      expect(calls, `輪の半径の計算 ${calls} 回（上限 ${limit} 回）`).toBeLessThanOrEqual(limit);
    }, 120_000);
  }
});
