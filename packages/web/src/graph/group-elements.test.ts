// ピアグループと所属の線の要素を作る関数のテスト。受入条件 PG-6-20（とグループの名前の出し分け。graph-style.md §6.2）
// 仕様: docs/design/ui/graph-style.md §2.1（toGroupElements・印の名前 isGroup・isMembership）・§9.2
// 関数の名前と置き場所は仕様の例のとおり packages/web/src/graph/group-elements.ts とする:
//   toGroupElements(network: { groups, memberships }, persons: GraphElements['nodes'], scale, canvas: { width, height })
//     → { nodes: { group: 'nodes'; data: GroupNodeData; position }[]; edges: { group: 'edges'; data: MembershipEdgeData }[] }
import cytoscape from 'cytoscape';
import { afterEach, describe, expect, it } from 'vitest';
import { GROUP_ID, ID, NETWORK_SELF, NETWORK_SELF_GROUPS } from '../test/fixtures';
import { toGraphElements } from './elements';
import { toGroupElements } from './group-elements';
import { applyLabelVisibility } from './labels';
import { ringGuideElements } from './layout';
import { graphScale } from './scale';
import { edgeWidth, nodeSize } from './size';
import { buildGraphStyle } from './style';
import { GRAPH_TOKENS } from './tokens';

const PC = graphScale(869, 465);
const PC_CANVAS = { width: 869, height: 465 };
const MOBILE = graphScale(390, 388);
const MOBILE_CANVAS = { width: 390, height: 388 };

function build(scale = PC, canvas = PC_CANVAS) {
  const persons = toGraphElements(NETWORK_SELF_GROUPS, ID.self, scale);
  const groups = toGroupElements(NETWORK_SELF_GROUPS, persons.nodes, scale, canvas);
  return { persons, groups };
}

describe('toGroupElements（PG-6-20。graph-style.md §2.1）', () => {
  it('PG-6: グループのノードの数が groups と、所属の線の数が memberships と同じで、順も同じ（PG-6-20）', () => {
    const { groups } = build();
    expect(groups.nodes.map((n) => n.data.id)).toEqual(NETWORK_SELF_GROUPS.groups.map((x) => x.id));
    expect(groups.edges).toHaveLength(NETWORK_SELF_GROUPS.memberships.length);
    expect(groups.nodes.every((n) => n.group === 'nodes')).toBe(true);
    expect(groups.edges.every((e) => e.group === 'edges')).toBe(true);
  });

  it('PG-6: グループのノードの data は isGroup: true・名前・memberCount・大きさ（nodeSize(memberCount, false, scale.node)）を持ち、hop・isSelf・isCenter を持たない（輪の位置の計算の対象にならない）（PG-6-20）', () => {
    const { groups } = build();
    for (const n of groups.nodes) {
      const src = NETWORK_SELF_GROUPS.groups.find((x) => x.id === n.data.id)!;
      expect(n.data.isGroup).toBe(true);
      expect(n.data.name).toBe(src.name);
      expect(n.data.label).toBe(src.name);
      expect(n.data.memberCount).toBe(src.memberCount);
      expect(n.data.size).toBeCloseTo(nodeSize(src.memberCount, false, PC.node), 9);
      expect(n.data).not.toHaveProperty('hop');
      expect(n.data).not.toHaveProperty('isSelf');
      expect(n.data).not.toHaveProperty('isCenter');
      expect(Number.isFinite(n.position.x) && Number.isFinite(n.position.y)).toBe(true);
    }
  });

  it('PG-6: グループのノードの data に labelRoom（groupPositions の結果のまま）がある。PC 869×465（(A)）では名前の場所が取れて true、スマホ 390×388（(B)）ではどれも false（graph-style.md §2.1・§4.6.3。サイクル2）（PG-6-20・PG-6-24）', () => {
    const pc = build();
    expect(pc.groups.nodes.map((n) => (n.data as { labelRoom?: unknown }).labelRoom)).toEqual([true, true]);
    const sp = build(MOBILE, MOBILE_CANVAS);
    expect(sp.groups.nodes.map((n) => (n.data as { labelRoom?: unknown }).labelRoom)).toEqual([false, false]);
  });

  it('PG-6: グループのノードの z は 620〜1380 の帯の中の整数（人の重なり順の帯。graph-style.md §7）（PG-6-20）', () => {
    const { groups } = build();
    for (const n of groups.nodes) {
      expect(Number.isInteger(n.data.z)).toBe(true);
      expect(n.data.z).toBeGreaterThanOrEqual(620);
      expect(n.data.z).toBeLessThanOrEqual(1380);
    }
  });

  it('PG-6: 所属の線の data は isMembership: true・source がグループ・target がピア・strength・width（edgeWidth(strength, scale.node)）で、id はつながりの線の id とぶつからない（PG-6-20）', () => {
    const { persons, groups } = build();
    const personEdgeIds = new Set(persons.edges.map((e) => e.data.id));
    NETWORK_SELF_GROUPS.memberships.forEach((m, i) => {
      const d = groups.edges[i]!.data;
      expect(d.isMembership).toBe(true);
      expect(d.source).toBe(m.group);
      expect(d.target).toBe(m.peer);
      expect(d.strength).toBe(m.strength);
      expect(d.width).toBeCloseTo(edgeWidth(m.strength, PC.node), 9);
      expect(personEdgeIds.has(d.id)).toBe(false);
    });
    const ids = groups.edges.map((e) => e.data.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('PG-6: ピアのノード・つながりの線は Sprint 1 のまま（groups が空の時と同じ入力で同じ要素。印も足さない）（PG-6-20）', () => {
    const withGroups = toGraphElements(NETWORK_SELF_GROUPS, ID.self, PC);
    const without = toGraphElements(NETWORK_SELF, ID.self, PC);
    expect(withGroups).toEqual(without);
    for (const n of withGroups.nodes) expect(n.data).not.toHaveProperty('isGroup');
    for (const e of withGroups.edges) expect(e.data).not.toHaveProperty('isMembership');
  });

  it('PG-6: groups・memberships が空なら、グループのノードも所属の線も作らない（PG-6-20）', () => {
    const persons = toGraphElements(NETWORK_SELF, ID.self, PC);
    expect(toGroupElements(NETWORK_SELF, persons.nodes, PC, PC_CANVAS)).toEqual({ nodes: [], edges: [] });
  });

  it('PG-6: 描画なしの Cytoscape.js に人・グループ・線をまとめて入れられ、グループのノードだけが [?isGroup]・所属の線だけが [?isMembership] に当たる（PG-6-20）', () => {
    const { persons, groups } = build();
    const cy = cytoscape({
      headless: true,
      elements: [...persons.nodes, ...persons.edges, ...groups.nodes, ...groups.edges] as cytoscape.ElementDefinition[],
    });
    expect(
      cy
        .nodes('[?isGroup]')
        .map((n) => n.id())
        .sort(),
    ).toEqual([GROUP_ID.bousai, GROUP_ID.kodomo].sort());
    expect(cy.edges('[?isMembership]')).toHaveLength(3);
    // 人のノード（hop を持つもの）にグループは入らない
    expect(
      cy
        .nodes('[hop]')
        .map((n) => n.id())
        .sort(),
    ).toEqual(NETWORK_SELF_GROUPS.nodes.map((n) => n.id).sort());
    cy.destroy();
  });
});

describe('グループの名前の出し分け（graph-style.md §6.2・§9.2）', () => {
  let cy: cytoscape.Core | null = null;
  afterEach(() => {
    cy?.destroy();
    cy = null;
  });

  function makeCy(scale: ReturnType<typeof graphScale>, canvas: { width: number; height: number }) {
    const { persons, groups } = build(scale, canvas);
    cy = cytoscape({
      headless: true,
      styleEnabled: true,
      style: buildGraphStyle(GRAPH_TOKENS) as unknown as cytoscape.StylesheetJson,
      elements: [
        ...ringGuideElements(scale),
        ...persons.nodes,
        ...persons.edges,
        ...groups.nodes,
        ...groups.edges,
      ] as cytoscape.ElementDefinition[],
    });
    return cy;
  }

  function groupHidden(c: cytoscape.Core): boolean[] {
    return c.nodes('[?isGroup]').map((n) => n.hasClass('label-hidden'));
  }

  it('PG-6: 390×388（(B) の縮尺）・拡大率 1 → グループのノードは label-hidden を持つ。拡大率 1.13 に拡大しても持ったまま（labelRoom が false。サイクル2 の変更。G8）（PG-6-20・PG-6-24）', () => {
    const c = makeCy(MOBILE, MOBILE_CANVAS);
    c.zoom(1);
    applyLabelVisibility(c, MOBILE.ringY);
    expect(groupHidden(c)).toEqual([true, true]);
    c.zoom(1.13);
    applyLabelVisibility(c, MOBILE.ringY);
    expect(groupHidden(c)).toEqual([true, true]);
  });

  it('PG-6: data の labelRoom を手で与える — 869×465・拡大率 1 で labelRoom が false のグループだけ label-hidden を持つ。390×388 で labelRoom が true なら、拡大率 1 は持ち・1.13 は持たない（!vis.sub || !labelRoom。graph-style.md §6.2・§9.2）（PG-6-24）', () => {
    const pc = makeCy(PC, PC_CANVAS);
    pc.getElementById(GROUP_ID.bousai).data('labelRoom', false);
    pc.getElementById(GROUP_ID.kodomo).data('labelRoom', true);
    pc.zoom(1);
    applyLabelVisibility(pc, PC.ringY);
    expect(pc.getElementById(GROUP_ID.bousai).hasClass('label-hidden')).toBe(true);
    expect(pc.getElementById(GROUP_ID.kodomo).hasClass('label-hidden')).toBe(false);
    pc.destroy();
    cy = null;

    const sp = makeCy(MOBILE, MOBILE_CANVAS);
    sp.nodes('[?isGroup]').forEach((n) => {
      n.data('labelRoom', true);
    });
    sp.zoom(1);
    applyLabelVisibility(sp, MOBILE.ringY);
    expect(groupHidden(sp)).toEqual([true, true]);
    sp.zoom(1.13);
    applyLabelVisibility(sp, MOBILE.ringY);
    expect(groupHidden(sp)).toEqual([false, false]);
  });

  it('PG-6: labelRoom が false のグループも、選ぶと名前が出る（G8。869×465・拡大率 1）（PG-6-23・PG-6-24）', () => {
    const c = makeCy(PC, PC_CANVAS);
    const node = c.getElementById(GROUP_ID.bousai);
    node.data('labelRoom', false);
    c.zoom(1);
    applyLabelVisibility(c, PC.ringY);
    expect(node.hasClass('label-hidden')).toBe(true);
    expect(node.style('label')).toBe('');
    node.addClass('is-selected');
    expect(node.style('label')).toBe('防災テックの会');
  });

  it('PG-6: 869×465・拡大率 1 → グループのノードは label-hidden を持たない（PC の最初の表示では出る）（PG-6-20・PG-6-24）', () => {
    const c = makeCy(PC, PC_CANVAS);
    c.zoom(1);
    applyLabelVisibility(c, PC.ringY);
    expect(groupHidden(c)).toEqual([false, false]);
  });

  it('PG-6: 選んだグループは label-hidden が付いていても名前が出る（is-selected の規則）（PG-6-20・PG-6-23）', () => {
    const c = makeCy(MOBILE, MOBILE_CANVAS);
    c.zoom(1);
    applyLabelVisibility(c, MOBILE.ringY);
    const node = c.getElementById(GROUP_ID.bousai);
    expect(node.hasClass('label-hidden')).toBe(true);
    expect(node.style('label')).toBe('');
    node.addClass('is-selected');
    expect(node.style('label')).toBe('防災テックの会');
  });
});
