// ピアグループと所属の線の要素を作る関数のテスト。受入条件 PG-6-20（とグループの名前の出し分け。graph-style.md §6.2）
// 仕様: docs/design/ui/graph-style.md §2.1（toGroupElements・印の名前 isGroup・isMembership）・§9.2
// 関数の名前と置き場所は仕様の例のとおり packages/web/src/graph/group-elements.ts とする:
//   toGroupElements(network: { groups, memberships }, persons: GraphElements['nodes'], scale, canvas: { width, height })
//     → { nodes: { group: 'nodes'; data: GroupNodeData; position }[]; edges: { group: 'edges'; data: MembershipEdgeData }[] }
// Sprint 3 サイクル1 のテスト設計で読み替えた（sprint-3.md の読み替えの表「PG-6-20・PG-6-24 … nodeSize(memberCount, …) で比べるもの」）:
//   グループの大きさは groupSize(degree, scale.node)（memberCount は data に残すが大きさには使わない。graph-style.md §10.1.1・§10.2）。
//   接続の線（PG-7-34）のテストはこのファイルの末尾
import cytoscape from 'cytoscape';
import { describe, expect, it } from 'vitest';
import { GROUP_ID, ID, NETWORK_SELF, NETWORK_SELF_GROUPS } from '../test/fixtures';
import { toGraphElements } from './elements';
import { toGroupElements } from './group-elements';
import { graphScale } from './scale';
import { edgeWidth, groupSize } from './size';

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

  it('PG-6: グループのノードの data は isGroup: true・名前・memberCount・大きさ（Sprint 3 から groupSize(degree, scale.node)）を持ち、hop・isSelf・isCenter を持たない（輪の位置の計算の対象にならない）（PG-6-20）', () => {
    const { groups } = build();
    for (const n of groups.nodes) {
      const src = NETWORK_SELF_GROUPS.groups.find((x) => x.id === n.data.id)!;
      expect(n.data.isGroup).toBe(true);
      expect(n.data.name).toBe(src.name);
      expect(n.data.label).toBe(src.name);
      expect(n.data.memberCount).toBe(src.memberCount);
      expect(n.data.size).toBeCloseTo(groupSize(src.degree, PC.node), 9);
      expect((n.data as { degree?: unknown }).degree).toBe(src.degree);
      expect(n.data).not.toHaveProperty('hop');
      expect(n.data).not.toHaveProperty('isSelf');
      expect(n.data).not.toHaveProperty('isCenter');
      expect(Number.isFinite(n.position.x) && Number.isFinite(n.position.y)).toBe(true);
    }
  });

  // Sprint 4 で読み替え（FB2-7。graph-style.md §14.2 の 6）: labelRoom は groupPositions の段1 なら true。スマホでも段1 なら true になる
  it('PG-6: グループのノードの data に labelRoom（groupPositions の結果のまま。真偽）がある。PC 869×465 では名前の場所が取れて true（graph-style.md §14.2 の 6）（PG-6-20 を FB2-7 で読み替え）', () => {
    const pc = build();
    expect(pc.groups.nodes.map((n) => (n.data as { labelRoom?: unknown }).labelRoom)).toEqual([true, true]);
    const sp = build(MOBILE, MOBILE_CANVAS);
    expect(sp.groups.nodes.every((n) => typeof (n.data as { labelRoom?: unknown }).labelRoom === 'boolean')).toBe(true);
  });

  // Sprint 4 の図の見直し（ユーザー決定 2026-11-02。graph-style.md §7 の「2つの帯」）で読み替えた: グループは自分・中心・1次の人と
  // 同じ手前の帯（1680 − round(0.7 × y)。帯の外は 1400・1960 にそろえる）。位置は groupPositions の後の位置
  it('PG-6: グループのノードの z は手前の帯の整数（1680 − Math.round(0.7 × y) を 1400〜1960 に収めた値。2次・3次の人より手前）（graph-style.md §7）（PG-6-20 を S2-4 で読み替え）', () => {
    for (const [scale, canvas] of [
      [PC, PC_CANVAS],
      [MOBILE, MOBILE_CANVAS],
    ] as const) {
      const { persons, groups } = build(scale, canvas);
      const back = persons.nodes
        .filter((p) => p.data.hop >= 2 && !p.data.isSelf && !p.data.isCenter)
        .map((p) => (p.data as unknown as { z: number }).z);
      for (const n of groups.nodes) {
        expect(Number.isInteger(n.data.z)).toBe(true);
        expect(n.data.z).toBe(Math.min(1960, Math.max(1400, 1680 - Math.round(0.7 * n.position.y))));
        for (const z of back) expect(n.data.z).toBeGreaterThan(z);
      }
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

// Sprint 4 で読み替え（sprint-4.md の読み替えの表「グループの labelRoom で名前を隠すテスト（§6.2・G8）」）:
// 名前を出すかは名前の間引き（graph-style.md §13。applyLabelPlacement・placeLabels）で決め、labelRoom では隠さない（§14.1 の 5）。
// ここにあった applyLabelVisibility の describe「グループの名前の出し分け」は消し、label-place.test.ts・label-scale.test.ts で確かめる

// ---- Sprint 3: 接続の線と四角の大きさ（PG-7-34。graph-style.md §10.2・§10.3・§10.6）----
// toGroupElements の入力に groupConnections・groupGroupConnections を足す。線の data は §10.2 の型のとおり:
//   ピアとグループ: { id: `gc__${group}__${peer}`, source: group, target: peer, isGroupConnection: true, strength, width }
//   グループどうし: { id: `gg__${source}__${target}`, source, target, isGroupGroupConnection: true, strength, width }
describe('接続の線（PG-7-34。graph-style.md §10.2）', () => {
  const [GA, GB] = [GROUP_ID.bousai, GROUP_ID.kodomo].sort() as [string, string];
  /** NETWORK_SELF_GROUPS に、ピアとグループの接続2本・グループどうしの接続1本を足したもの */
  const WITH_CONNECTIONS = {
    ...NETWORK_SELF_GROUPS,
    groups: NETWORK_SELF_GROUPS.groups.map((g) => ({ ...g, degree: g.id === GROUP_ID.kodomo ? 2 : 1 })),
    groupConnections: [
      { group: GROUP_ID.kodomo, peer: ID.self, strength: 0.5 },
      { group: GROUP_ID.kodomo, peer: ID.tanaka, strength: 0 },
    ],
    groupGroupConnections: [{ source: GA, target: GB, strength: 0.25 }],
  };

  function buildWith(network: typeof WITH_CONNECTIONS, scale = PC, canvas = PC_CANVAS) {
    const persons = toGraphElements(network, ID.self, scale);
    const groups = toGroupElements(network as never, persons.nodes, scale, canvas);
    return { persons, groups };
  }

  type EdgeData = Record<string, unknown> & { id: string; source: string; target: string };
  const edgeData = (g: { edges: { data: unknown }[] }) => g.edges.map((e) => e.data as EdgeData);

  it('PG-7: groupConnections が2本・groupGroupConnections が1本 → isGroupConnection の線が2本・isGroupGroupConnection の線が1本。どちらも isMembership を持たず、id は所属の線・つながりの線とぶつからない（PG-7-34）', () => {
    const { persons, groups } = buildWith(WITH_CONNECTIONS);
    const edges = edgeData(groups);
    const gc = edges.filter((d) => d.isGroupConnection === true);
    const gg = edges.filter((d) => d.isGroupGroupConnection === true);
    expect(gc).toHaveLength(2);
    expect(gg).toHaveLength(1);
    for (const d of [...gc, ...gg]) expect(d).not.toHaveProperty('isMembership');
    expect(edges.filter((d) => d.isMembership === true)).toHaveLength(NETWORK_SELF_GROUPS.memberships.length);
    const ids = [...edges.map((d) => d.id), ...persons.edges.map((e) => e.data.id)];
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('PG-7: ピアとグループの線は source がグループ・target がピア、グループどうしの線は source・target が groupGroupConnections のまま。strength と width（edgeWidth(strength, scale.node)）を持ち、hop を持たない（PG-7-34）', () => {
    const { groups } = buildWith(WITH_CONNECTIONS);
    const edges = edgeData(groups);
    WITH_CONNECTIONS.groupConnections.forEach((c) => {
      const d = edges.find((e) => e.isGroupConnection === true && e.target === c.peer)!;
      expect(d.source).toBe(c.group);
      expect(d.strength).toBe(c.strength);
      expect(Number(d.width)).toBeCloseTo(edgeWidth(c.strength, PC.node), 9);
      expect(d).not.toHaveProperty('hop');
    });
    const gg = edges.find((e) => e.isGroupGroupConnection === true)!;
    expect([gg.source, gg.target]).toEqual([GA, GB]);
    expect(Number(gg.width)).toBeCloseTo(edgeWidth(0.25, PC.node), 9);
  });

  it('PG-7: 人のノードの位置・z・大きさは、接続の線があっても無くても同じ（輪の位置の計算の対象にならない）（PG-7-34）', () => {
    const withC = toGraphElements(WITH_CONNECTIONS, ID.self, PC);
    const without = toGraphElements(NETWORK_SELF_GROUPS, ID.self, PC);
    expect(withC).toEqual(without);
  });

  it('PG-7: グループの size は groupSize(degree, scale.node) — degree 0／1／2／4／10 で縮尺 0.5 の 15／19.5／21.4／24／24。memberCount を変えても変わらない（PG-7-34）', () => {
    const expected: [number, number][] = [
      [0, 15],
      [1, 19.5],
      [2, 21.4],
      [4, 24],
      [10, 24],
    ];
    for (const [degree, size] of expected) {
      for (const memberCount of [1, 4, 30]) {
        const network = {
          ...WITH_CONNECTIONS,
          groups: WITH_CONNECTIONS.groups.map((g) => ({ ...g, degree, memberCount })),
        };
        const { groups } = buildWith(network, MOBILE, MOBILE_CANVAS);
        expect(MOBILE.node).toBe(0.5);
        for (const n of groups.nodes) {
          expect(n.data.size, `degree ${degree}・memberCount ${memberCount}`).toBeCloseTo(size, 1);
        }
      }
    }
  });

  it('PG-7: 範囲内にメンバーがいず、接続しているピアだけがいるグループは、そのピアの位置を目標に置かれる（2次の佐藤 花子 とだけ接続したグループが、中心より佐藤 花子 の近くに置かれる）（graph-style.md §10.3）（PG-7-34）', () => {
    const scale = graphScale(869, 465);
    const network = {
      center: ID.self,
      depth: 3,
      nodes: [
        { id: ID.self, name: '山田 太郎', hop: 0, degree: 1, interfaces: [] },
        { id: ID.suzuki, name: '鈴木 一郎', hop: 1, degree: 2, interfaces: [] },
        { id: ID.sato, name: '佐藤 花子', hop: 2, degree: 2, interfaces: [] },
      ],
      edges: [],
      groups: [{ id: GROUP_ID.kodomo, name: '子どもの居場所づくり', memberCount: 4, degree: 1, interfaces: [] }],
      memberships: [],
      groupConnections: [{ group: GROUP_ID.kodomo, peer: ID.sato, strength: 0 }],
      groupGroupConnections: [],
    };
    const persons = toGraphElements(network, ID.self, scale);
    const groups = toGroupElements(network as never, persons.nodes, scale, { width: 869, height: 465 });
    const g = groups.nodes.find((n) => n.data.id === GROUP_ID.kodomo)!;
    const sato = persons.nodes.find((n) => n.data.id === ID.sato)!.position;
    const center = persons.nodes.find((n) => n.data.id === ID.self)!.position;
    const toSato = Math.hypot(g.position.x - sato.x, g.position.y - sato.y);
    const toCenter = Math.hypot(g.position.x - center.x, g.position.y - center.y);
    expect(Number.isFinite(toSato)).toBe(true);
    expect(toSato).toBeLessThan(toCenter);
  });

  it('PG-7: 接続が無い入力（groupConnections・groupGroupConnections が空）では、接続の線を作らず、要素は接続の配列を足す前と同じ数（Sprint 2 の期待値のまま）（PG-7-34）', () => {
    const { groups } = build();
    expect(groups.edges).toHaveLength(NETWORK_SELF_GROUPS.memberships.length);
    expect(edgeData(groups).every((d) => d.isMembership === true)).toBe(true);
  });

  it('PG-7: 描画なしの Cytoscape.js に入れると、接続の線だけが [?isGroupConnection]・[?isGroupGroupConnection] に当たる（PG-7-34）', () => {
    const { persons, groups } = buildWith(WITH_CONNECTIONS);
    const cy = cytoscape({
      headless: true,
      elements: [...persons.nodes, ...persons.edges, ...groups.nodes, ...groups.edges] as cytoscape.ElementDefinition[],
    });
    expect(cy.edges('[?isGroupConnection]')).toHaveLength(2);
    expect(cy.edges('[?isGroupGroupConnection]')).toHaveLength(1);
    expect(cy.edges('[?isMembership]')).toHaveLength(3);
    cy.destroy();
  });
});
