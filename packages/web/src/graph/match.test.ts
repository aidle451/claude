// 探した候補の印を付ける関数のテスト。受入条件 S2-2-20・S2-2-24（graph-style.md §12.2・§12.5）
// 関数は仕様の例のとおり packages/web/src/graph/match.ts とする（このテストで決めた）:
//   applyMatch(cy: Core, peerIds: ReadonlySet<string>, groupIds: ReadonlySet<string>, selfId: string): void
//   すべての点から match を外し、人の点（hop があり isGroup が無い）で peerIds にあり selfId でないものと、
//   グループの点（isGroup）で groupIds にあるものにだけ match を付ける。輪の目安・線には付けない。data は変えない
import cytoscape from 'cytoscape';
import { afterEach, describe, expect, it } from 'vitest';
import { GROUP_ID, ID, NETWORK_SATO, NETWORK_SELF_GROUPS } from '../test/fixtures';
import { toGraphElements } from './elements';
import { toGroupElements } from './group-elements';
import { ringGuideElements } from './layout';
import { applyMatch } from './match';
import { graphScale } from './scale';
import { buildGraphStyle } from './style';
import { GRAPH_TOKENS } from './tokens';

const PC = graphScale(828, 471);
let cy: cytoscape.Core | null = null;

afterEach(() => {
  cy?.destroy();
  cy = null;
});

function makeCy(net: typeof NETWORK_SELF_GROUPS = NETWORK_SELF_GROUPS): cytoscape.Core {
  const persons = toGraphElements(net, ID.self, PC);
  const groups = toGroupElements(net, persons.nodes, PC, { width: 828, height: 471 });
  cy = cytoscape({
    headless: true,
    styleEnabled: true,
    style: buildGraphStyle(GRAPH_TOKENS) as unknown as cytoscape.StylesheetJson,
    elements: [
      ...ringGuideElements(PC),
      ...persons.nodes,
      ...persons.edges,
      ...groups.nodes,
      ...groups.edges,
    ] as cytoscape.ElementDefinition[],
    // 描画なしの Cytoscape.js は layout を渡さないと既定の null レイアウトで全員を (0, 0) に置くので、preset を渡す
    // （開発の報告 sprint-4-C1-dev-web.md §3.2）
    layout: { name: 'preset' },
  });
  return cy;
}

function matchIds(c: cytoscape.Core): string[] {
  return c
    .elements('.match')
    .map((e) => e.id())
    .sort();
}

function dataSnapshot(c: cytoscape.Core): string {
  return JSON.stringify(c.elements().map((e) => e.data()));
}

describe('applyMatch（graph-style.md §12.2。S2-2-20・S2-2-24）', () => {
  it('S2-2: ピアの集合にある人の点と、グループの集合にある四角だけが match を持ち、ほかの人・グループ・線（つながり・所属）・輪の目安は持たない（S2-2-20）', () => {
    const c = makeCy();
    applyMatch(c, new Set([ID.sato, ID.takahashi]), new Set([GROUP_ID.kodomo]), ID.self);
    expect(matchIds(c)).toEqual([ID.sato, ID.takahashi, GROUP_ID.kodomo].sort());
    expect(c.edges('.match')).toHaveLength(0);
    expect(c.nodes('.ring-guide.match')).toHaveLength(0);
  });

  it('S2-2: ピアの集合にグループの id、グループの集合に人の id を入れても印は付かない（S2-2-20）', () => {
    const c = makeCy();
    applyMatch(c, new Set([GROUP_ID.kodomo]), new Set([ID.sato]), ID.self);
    expect(matchIds(c)).toEqual([]);
  });

  it('S2-2: 集合を替える → 前の印は残らない。空の集合 → どの点も持たない（S2-2-20）', () => {
    const c = makeCy();
    applyMatch(c, new Set([ID.sato]), new Set([GROUP_ID.kodomo]), ID.self);
    applyMatch(c, new Set([ID.takahashi]), new Set([GROUP_ID.bousai]), ID.self);
    expect(matchIds(c)).toEqual([ID.takahashi, GROUP_ID.bousai].sort());
    applyMatch(c, new Set(), new Set(), ID.self);
    expect(matchIds(c)).toEqual([]);
  });

  it('S2-2: 中心の人が集合にある → isCenter と match の両方を持ち、background-color は中心の灰のまま、underlay-color は colorMatch（S2-2-20）', () => {
    const c = makeCy(NETWORK_SATO as unknown as typeof NETWORK_SELF_GROUPS);
    applyMatch(c, new Set([ID.sato]), new Set(), ID.self);
    const center = c.getElementById(ID.sato);
    expect(center.data('isCenter')).toBe(true);
    expect(center.hasClass('match')).toBe(true);
    expect(String(center.style('background-color')).replace(/\s+/g, '')).toBe(hexToRgb(GRAPH_TOKENS.colorCenter));
    expect(String(center.style('underlay-color')).replace(/\s+/g, '')).toBe(
      hexToRgb((GRAPH_TOKENS as unknown as { colorMatch: string }).colorMatch),
    );
  });

  it('S2-2: 要素の data は変わらない（S2-2-20）', () => {
    const c = makeCy();
    const before = dataSnapshot(c);
    applyMatch(c, new Set([ID.sato]), new Set([GROUP_ID.kodomo]), ID.self);
    expect(dataSnapshot(c)).toBe(before);
  });

  it('S2-2: 自分の id が集合にあっても、自分の点は match を持たない（S2-2-24）', () => {
    const c = makeCy();
    applyMatch(c, new Set([ID.self, ID.sato]), new Set(), ID.self);
    expect(c.getElementById(ID.self).hasClass('match')).toBe(false);
    expect(matchIds(c)).toEqual([ID.sato]);
  });

  it('S2-2: 自分が中心でない図（佐藤 花子の図。自分は2次）でも、自分の点は match を持たない（S2-2-24）', () => {
    const c = makeCy(NETWORK_SATO as unknown as typeof NETWORK_SELF_GROUPS);
    applyMatch(c, new Set([ID.self, ID.kimura]), new Set(), ID.self);
    expect(c.getElementById(ID.self).hasClass('match')).toBe(false);
    expect(matchIds(c)).toEqual([ID.kimura]);
  });
});

/** Cytoscape.js が読んだ色は rgb(r,g,b) の形 */
function hexToRgb(hex: string): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) throw new Error(hex);
  return `rgb(${[m[1], m[2], m[3]].map((h) => Number.parseInt(h!, 16)).join(',')})`;
}
