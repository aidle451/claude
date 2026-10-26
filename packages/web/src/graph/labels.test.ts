// 名前の出し分けの関数のテスト。受入条件 T1-5-07 (1)(2)（docs/design/ui/graph-style.md §6.1・§9）
// サイクル1 動作確認の不具合1（スマホで最初から2次・3次の名前が出て重なる）の回帰テスト。
// Cytoscape.js の min-zoomed-font-size は「名前の大きさ × 2^ceil(log2(拡大率 × 画素比))」で判定し、画素比 2 以上で
// 境目が崩れた。新しい仕組みはアプリが cy.zoom() と縦の縮尺だけから判定し、クラス label-hidden を付け外しする。
// 置き場所は仕様の例のとおり packages/web/src/graph/labels.ts とする
import cytoscape from 'cytoscape';
import { afterEach, describe, expect, it } from 'vitest';
import { ID, NETWORK_SELF } from '../test/fixtures';
import { toGraphElements } from './elements';
import { applyLabelVisibility, isLabelHidden, labelVisibility, subLabelMinZoom } from './labels';
import { ringGuideElements } from './layout';
import { graphScale } from './scale';
import { buildGraphStyle } from './style';
import { GRAPH_TOKENS } from './tokens';

const MOBILE = graphScale(390, 388); // 縦 0.395
const PC = graphScale(869, 465); // 横 1・縦 0.496
const SMALL = graphScale(320, 318); // 縦 0.39

describe('labelVisibility(ringScale, zoom)', () => {
  // [説明, 縮尺, 拡大率, main, sub]（graph-style.md §9 の表）
  const table: [string, number, number, boolean, boolean][] = [
    ['390×388 拡大率 0.49', MOBILE.ringY, 0.49, false, false],
    ['390×388 拡大率 0.51', MOBILE.ringY, 0.51, true, false],
    ['390×388 拡大率 1（最初）', MOBILE.ringY, 1, true, false],
    ['390×388 拡大率 1.10', MOBILE.ringY, 1.1, true, false],
    ['390×388 拡大率 1.13', MOBILE.ringY, 1.13, true, true],
    ['869×465 拡大率 0.87', PC.ringY, 0.87, true, false],
    ['869×465 拡大率 0.90', PC.ringY, 0.9, true, true],
    ['869×465 拡大率 1（最初）', PC.ringY, 1, true, true],
    ['320×318 拡大率 0.812（最初）', SMALL.ringY, 0.812, true, false],
    ['320×318 拡大率 1.11', SMALL.ringY, 1.11, true, false],
    ['320×318 拡大率 1.14', SMALL.ringY, 1.14, true, true],
  ];
  for (const [label, ringScale, zoom, main, sub] of table) {
    it(`T1-5: ${label} → 中心・1次 ${main ? '出る' : '出ない'}、2次・3次 ${sub ? '出る' : '出ない'}（graph-style.md §9）（T1-5-07 (1)）`, () => {
      expect(labelVisibility(ringScale, zoom)).toEqual({ main, sub });
    });
  }

  it('T1-5: 境目ちょうどは「出す」（拡大率 0.5 で中心・1次、縦の縮尺 × 拡大率 = 0.44 で2次・3次）（T1-5-07 (1)）', () => {
    expect(labelVisibility(0.44, 0.5).main).toBe(true);
    expect(labelVisibility(0.44, 1).sub).toBe(true);
    expect(labelVisibility(0.5, 0.88).sub).toBe(true);
  });

  it('T1-5: 869×465 で拡大率 0.5 の時に2次・3次が出ない（横の縮尺 1 で判定していない）（T1-5-07 (1)）', () => {
    expect(PC.ringX).toBeCloseTo(1, 3);
    expect(labelVisibility(PC.ringY, 0.5)).toEqual({ main: true, sub: false });
  });

  it('T1-5: 結果は端末の画素比（devicePixelRatio 1・1.0000000149・2・3）によらない（不具合1の回帰）（T1-5-07 (1)）', () => {
    const original = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');
    const results: string[] = [];
    try {
      for (const ratio of [1, 1.0000000149011612, 2, 3]) {
        Object.defineProperty(window, 'devicePixelRatio', { value: ratio, configurable: true });
        results.push(JSON.stringify([labelVisibility(MOBILE.ringY, 1), labelVisibility(MOBILE.ringY, 0.51)]));
      }
    } finally {
      if (original) Object.defineProperty(window, 'devicePixelRatio', original);
      else delete (window as unknown as Record<string, unknown>).devicePixelRatio;
    }
    expect(new Set(results).size).toBe(1);
    expect(JSON.parse(results[0]!)).toEqual([
      { main: true, sub: false },
      { main: true, sub: false },
    ]);
  });
});

describe('subLabelMinZoom(scale)', () => {
  it('T1-5: 2次・3次の名前が出る最小の拡大率は 0.44 ÷ 縦の縮尺。390×388 で 1.115、869×465 で 0.887、320×318 で 1.128（T1-5-07 (1)）', () => {
    expect(subLabelMinZoom(MOBILE)).toBeCloseTo(1.115, 3);
    expect(subLabelMinZoom(PC)).toBeCloseTo(0.887, 3);
    expect(subLabelMinZoom(SMALL)).toBeCloseTo(1.128, 3);
  });
});

describe('isLabelHidden(hop, vis)', () => {
  it('T1-5: hop 2・3 は !sub、hop 0・1 は !main で判定する（選択中かどうかは見ない）（T1-5-07 (1)）', () => {
    const cases: [{ main: boolean; sub: boolean }, boolean[]][] = [
      [{ main: true, sub: true }, [false, false, false, false]],
      [{ main: true, sub: false }, [false, false, true, true]],
      [{ main: false, sub: false }, [true, true, true, true]],
    ];
    for (const [vis, want] of cases) {
      expect(([0, 1, 2, 3] as const).map((hop) => isLabelHidden(hop, vis))).toEqual(want);
    }
  });
});

describe('applyLabelVisibility(cy, ringScale)（描画なしの Cytoscape.js）', () => {
  let cy: cytoscape.Core | null = null;
  afterEach(() => {
    cy?.destroy();
    cy = null;
  });

  /** 390×388 の縮尺の要素（人のノード・輪の目安・線）とスタイルを入れる */
  function makeCy(): cytoscape.Core {
    const el = toGraphElements(NETWORK_SELF, ID.self, MOBILE);
    cy = cytoscape({
      headless: true,
      styleEnabled: true,
      style: buildGraphStyle(GRAPH_TOKENS) as unknown as cytoscape.StylesheetJson,
      elements: [...ringGuideElements(MOBILE), ...el.nodes, ...el.edges] as cytoscape.ElementDefinition[],
    });
    return cy;
  }

  function hiddenIds(c: cytoscape.Core): string[] {
    return c
      .nodes()
      .filter((n) => n.hasClass('label-hidden'))
      .map((n) => n.id())
      .sort();
  }

  /** NETWORK_SELF の人のノードの id を hop で分ける */
  const byHop = (pred: (hop: number) => boolean) =>
    NETWORK_SELF.nodes
      .filter((n) => pred(n.hop))
      .map((n) => n.id)
      .sort();

  it('T1-5: 拡大率 1 では hop 2・3 のノードだけが label-hidden を持ち、輪の目安は持たない（T1-5-07 (2)）', () => {
    const c = makeCy();
    c.zoom(1);
    applyLabelVisibility(c, MOBILE.ringY);
    expect(hiddenIds(c)).toEqual(byHop((h) => h >= 2));
    for (const k of [1, 2, 3]) expect(c.getElementById(`ring-guide-${k}`).hasClass('label-hidden')).toBe(false);
  });

  it('T1-5: 拡大率 1.13 ではどのノードも持たず、0.49 ではすべての人のノードが持つ（輪の目安は持たない）（T1-5-07 (2)）', () => {
    const c = makeCy();
    c.zoom(1);
    applyLabelVisibility(c, MOBILE.ringY);
    c.zoom(1.13);
    applyLabelVisibility(c, MOBILE.ringY);
    expect(hiddenIds(c)).toEqual([]);
    c.zoom(0.49);
    applyLabelVisibility(c, MOBILE.ringY);
    expect(hiddenIds(c)).toEqual(byHop(() => true));
    // 拡大し直すと外れる（付けっぱなしにしない）
    c.zoom(1);
    applyLabelVisibility(c, MOBILE.ringY);
    expect(hiddenIds(c)).toEqual(byHop((h) => h >= 2));
  });

  it('T1-5: label-hidden を持つノードは style の label が空、持たないノードは名前（T1-5-07 (2)・T1-5-03）', () => {
    const c = makeCy();
    c.zoom(1);
    applyLabelVisibility(c, MOBILE.ringY);
    expect(String(c.getElementById(ID.sato).style('label'))).toBe(''); // hop 2
    expect(String(c.getElementById(ID.takahashi).style('label'))).toBe(''); // hop 3
    const suzuki = c.getElementById(ID.suzuki); // hop 1
    expect(String(suzuki.style('label'))).toBe(String(suzuki.data('label')));
  });

  it('T1-5: is-selected のノードは label-hidden を持っていても style の label が名前（最小の拡大率でも残る）（T1-5-07 (2)）', () => {
    const c = makeCy();
    c.zoom(0.3);
    applyLabelVisibility(c, MOBILE.ringY);
    for (const id of [ID.sato, ID.suzuki, ID.self]) {
      const node = c.getElementById(id);
      expect(node.hasClass('label-hidden')).toBe(true);
      node.addClass('is-selected');
      expect(String(node.style('label')), id).toBe(String(node.data('label')));
      node.removeClass('is-selected');
      expect(String(node.style('label')), id).toBe('');
    }
  });

  it('T1-5: PC（869×465）の縮尺では拡大率 1 で誰も label-hidden を持たない（PC は最初に全員の名前）（T1-5-07 (2)）', () => {
    const el = toGraphElements(NETWORK_SELF, ID.self, PC);
    cy = cytoscape({
      headless: true,
      styleEnabled: true,
      style: buildGraphStyle(GRAPH_TOKENS) as unknown as cytoscape.StylesheetJson,
      elements: [...ringGuideElements(PC), ...el.nodes, ...el.edges] as cytoscape.ElementDefinition[],
    });
    cy.zoom(1);
    applyLabelVisibility(cy, PC.ringY);
    expect(hiddenIds(cy)).toEqual([]);
  });
});
