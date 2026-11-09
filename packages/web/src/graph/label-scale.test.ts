// 名前の大きさを一定にする当て直しと、拡大しても作り直さないことのテスト（描画なしの Cytoscape.js）。
// 受入条件 S2-4-23（graph-style.md §13.2・§13.6）・S2-4-22（§13.8 の描画なしの確かめ）
// 関数は仕様の例のとおり（このテストで決めた）:
//   applyLabelScale(cy)（graph/labels.ts。cy.style().update() と名前の間引きを1つにまとめた当て直しの関数）
//   applyLabelPlacement(cy, { selectedId, selfId, centerId, peerMatch, groupMatch, matchOrder })（graph/labels.ts）
// zoom のできごとから次のフレームで当てる形は、画面のテスト（App.side-pane.test.tsx の S2-4-22）で偽の時計で確かめる
import cytoscape from 'cytoscape';
import { afterEach, describe, expect, it } from 'vitest';
import { toGraphElements } from './elements';
import * as labels from './labels';
import { ringGuideElements } from './layout';
import { graphScale } from './scale';
import { buildGraphStyle } from './style';
import { GRAPH_TOKENS } from './tokens';
import { SEED_LIKE_CENTER, seedLikeNetwork } from '../test/seed-like-network';

type Fns = {
  applyLabelScale: (cy: cytoscape.Core) => void;
  applyLabelPlacement: (cy: cytoscape.Core, args: Record<string, unknown>) => void;
};
const { applyLabelScale, applyLabelPlacement } = labels as unknown as Fns;

const SCALE = graphScale(390, 388);
let cy: cytoscape.Core | null = null;

afterEach(() => {
  cy?.destroy();
  cy = null;
});

function makeCy(): cytoscape.Core {
  const el = toGraphElements(
    seedLikeNetwork(() => 4),
    SEED_LIKE_CENTER,
    SCALE,
  );
  cy = cytoscape({
    headless: true,
    styleEnabled: true,
    style: buildGraphStyle(GRAPH_TOKENS) as unknown as cytoscape.StylesheetJson,
    elements: [...ringGuideElements(SCALE), ...el.nodes, ...el.edges] as cytoscape.ElementDefinition[],
    // 描画なしの Cytoscape.js は layout を渡さないと既定の null レイアウトで全員を (0, 0) に置くので、preset を渡す
    // （開発の報告 sprint-4-C1-dev-web.md §3.2）
    layout: { name: 'preset' },
  });
  return cy;
}

const ARGS = {
  selectedId: null,
  selfId: SEED_LIKE_CENTER,
  centerId: SEED_LIKE_CENTER,
  peerMatch: new Set<string>(),
  groupMatch: new Set<string>(),
  matchOrder: [] as string[],
};

function px(v: unknown): number {
  return Number.parseFloat(String(v));
}

function hiddenCount(c: cytoscape.Core): number {
  return c.nodes('[hop]').filter((n) => n.hasClass('label-hidden')).length;
}

describe('名前の大きさが一定（graph-style.md §13.2。S2-4-23）', () => {
  it('S2-4: cy.zoom(1) で applyLabelScale の後 font-size が 12、cy.zoom(2) の後に applyLabelScale を呼ぶと 6（グラフの座標。画面で 12px）（S2-4-23）', () => {
    const c = makeCy();
    const n = c.getElementById('p1-00');
    c.zoom(1);
    applyLabelScale(c);
    expect(px(n.style('font-size'))).toBeCloseTo(12, 6);
    c.zoom(2);
    applyLabelScale(c);
    expect(px(n.style('font-size'))).toBeCloseTo(6, 6);
    c.zoom(0.5);
    applyLabelScale(c);
    expect(px(n.style('font-size'))).toBeCloseTo(24, 6);
  });

  it('S2-4: text-margin-y も 1 ÷ 拡大率（z 1 で 4、z 2 で 2）（S2-4-23）', () => {
    const c = makeCy();
    const n = c.getElementById('p1-00');
    c.zoom(1);
    applyLabelScale(c);
    expect(px(n.style('text-margin-y'))).toBeCloseTo(4, 6);
    c.zoom(2);
    applyLabelScale(c);
    expect(px(n.style('text-margin-y'))).toBeCloseTo(2, 6);
  });

  it('S2-4: node.label-above の点は text-valign が top（S2-4-23）', () => {
    const c = makeCy();
    const n = c.getElementById('p1-00');
    n.addClass('label-above');
    expect(n.style('text-valign')).toBe('top');
    n.removeClass('label-above');
    expect(n.style('text-valign')).toBe('bottom');
  });

  it('S2-4: 拡大率を変えて当て直しても、点の位置と要素の数は変わらない（作り直さない。S2-4-22）（S2-4-23）', () => {
    const c = makeCy();
    const before = c.nodes().map((x) => ({ id: x.id(), ...x.position() }));
    const count = c.elements().length;
    c.zoom(2);
    applyLabelScale(c);
    expect(c.nodes().map((x) => ({ id: x.id(), ...x.position() }))).toEqual(before);
    expect(c.elements().length).toBe(count);
  });
});

describe('拡大して名前の出方を決め直す（graph-style.md §13.8。S2-4-22）', () => {
  it('S2-4: シードに近い図で、cy.zoom(2) の後に applyLabelPlacement を呼ぶと、点の位置が変わらず、label-hidden の付いた人の数が z 1 の時以下（S2-4-22）', () => {
    const c = makeCy();
    c.zoom(1);
    applyLabelPlacement(c, ARGS);
    const h1 = hiddenCount(c);
    const before = c.nodes().map((x) => ({ id: x.id(), ...x.position() }));
    c.zoom(2);
    applyLabelPlacement(c, ARGS);
    expect(hiddenCount(c)).toBeLessThanOrEqual(h1);
    expect(c.nodes().map((x) => ({ id: x.id(), ...x.position() }))).toEqual(before);
  });

  it('S2-4: 拡大率 0.5 以上では自分（中心）は label-hidden を持たず、0.5 未満では選んでいる点のほかはすべて持つ（輪の目安は持たない）（S2-4-20 の画面の部品の部分）', () => {
    const c = makeCy();
    c.zoom(0.6);
    applyLabelPlacement(c, ARGS);
    expect(c.getElementById(SEED_LIKE_CENTER).hasClass('label-hidden')).toBe(false);
    c.getElementById('p2-00').addClass('is-selected');
    c.zoom(0.4);
    applyLabelPlacement(c, { ...ARGS, selectedId: 'p2-00' });
    const notHidden = c
      .nodes('[hop]')
      .filter((n) => !n.hasClass('label-hidden'))
      .map((n) => n.id());
    expect(notHidden).toEqual(['p2-00']);
    expect(c.nodes('.ring-guide.label-hidden')).toHaveLength(0);
  });
});
