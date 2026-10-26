// 選択の付け外しの関数のテスト。受入条件 T1-5-02 (2)（docs/design/ui/graph-style.md §5・§9）
// 描画なしの Cytoscape.js（headless: true）に人のノードと輪の目安を入れて確かめる
// 置き場所は仕様に無いため、仮に packages/web/src/graph/selection.ts の applySelection(cy, selectedId) とする（報告に記載）
import cytoscape from 'cytoscape';
import { describe, expect, it } from 'vitest';
import { ID, NETWORK_SELF } from '../test/fixtures';
import { toGraphElements } from './elements';
import { ringGuideElements } from './layout';
import { graphScale } from './scale';
import { applySelection } from './selection';

function makeCy() {
  const scale = graphScale(869, 465);
  const el = toGraphElements(NETWORK_SELF, ID.self, scale);
  return cytoscape({
    headless: true,
    elements: [...ringGuideElements(scale), ...el.nodes, ...el.edges] as cytoscape.ElementDefinition[],
  });
}

function selected(cy: cytoscape.Core): string[] {
  return cy
    .nodes()
    .filter((n) => n.hasClass('is-selected'))
    .map((n) => n.id());
}

describe('applySelection(cy, selectedId)', () => {
  it('T1-5: id が selectedId のノードだけがクラス is-selected を持つ（T1-5-02 (2)）', () => {
    const cy = makeCy();
    applySelection(cy, ID.sato);
    expect(selected(cy)).toEqual([ID.sato]);
  });

  it('T1-5: 続けて別の id で呼ぶと前のノードから外れ、新しいノードだけが持つ（T1-5-02 (2)）', () => {
    const cy = makeCy();
    applySelection(cy, ID.sato);
    applySelection(cy, ID.suzuki);
    expect(selected(cy)).toEqual([ID.suzuki]);
  });

  it('T1-5: null や図に無い id で呼ぶと、どのノードも持たず、エラーにならない（T1-5-02 (2)）', () => {
    const cy = makeCy();
    applySelection(cy, ID.sato);
    expect(() => applySelection(cy, null)).not.toThrow();
    expect(selected(cy)).toEqual([]);
    applySelection(cy, ID.sato);
    expect(() => applySelection(cy, ID.kimura)).not.toThrow();
    expect(selected(cy)).toEqual([]);
  });

  it('T1-5: 自分（中心）を選んでも、そのノードだけが持つ（輪の目安には付かない）（T1-5-02 (2)）', () => {
    const cy = makeCy();
    applySelection(cy, ID.self);
    expect(selected(cy)).toEqual([ID.self]);
  });
});
