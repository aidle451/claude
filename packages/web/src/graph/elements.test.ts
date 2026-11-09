// network の応答から Cytoscape.js の要素を作る関数のテスト。受入条件 S1-2-21・T1-5-03（名前）・S1-4-12（印）・T1-5-08 (2)(4)（楕円・重なり順）
// 仕様: docs/design/ui/graph-style.md §2（印の名前は isSelf・isCenter）
import { describe, expect, it } from 'vitest';
import { ID, NAME, NETWORK_SATO, NETWORK_SELF, NETWORK_KIMURA } from '../test/fixtures';
import { toGraphElements } from './elements';
import { ringPositions, ringRadius } from './layout';
import { graphScale } from './scale';
import { edgeWidth, nodeSize } from './size';

const SCALE = graphScale(869, 465);

describe('toGraphElements(network, selfId, scale)', () => {
  it('S1-2: ノードの要素数が nodes と同じ、線の要素数が edges と同じ（輪の目安は含めない）（S1-2-21）', () => {
    const el = toGraphElements(NETWORK_SELF, ID.self, SCALE);
    expect(el.nodes).toHaveLength(NETWORK_SELF.nodes.length);
    expect(el.edges).toHaveLength(NETWORK_SELF.edges.length);
    expect(el.nodes.map((n) => n.data.id)).toEqual(NETWORK_SELF.nodes.map((n) => n.id));
  });

  it('S1-2: ノードの data に id・名前・hop・degree、線の data に source・target・strength が入る（S1-2-21）', () => {
    const el = toGraphElements(NETWORK_SELF, ID.self, SCALE);
    NETWORK_SELF.nodes.forEach((n, i) => {
      const d = el.nodes[i]!.data;
      expect(d.id).toBe(n.id);
      expect(d.name).toBe(n.name);
      expect(d.hop).toBe(n.hop);
      expect(d.degree).toBe(n.degree);
    });
    NETWORK_SELF.edges.forEach((e, i) => {
      const d = el.edges[i]!.data;
      expect(d.source).toBe(e.source);
      expect(d.target).toBe(e.target);
      expect(d.strength).toBe(e.strength);
      expect(d.id).toBe(`${e.source}__${e.target}`);
    });
  });

  it('S1-2: 中心が自分なら、自分のノードだけが isSelf と isCenter の両方を持つ（S1-2-21）', () => {
    const el = toGraphElements(NETWORK_SELF, ID.self, SCALE);
    expect(el.nodes.filter((n) => n.data.isSelf).map((n) => n.data.id)).toEqual([ID.self]);
    expect(el.nodes.filter((n) => n.data.isCenter).map((n) => n.data.id)).toEqual([ID.self]);
  });

  it('S1-4: 中心が自分以外なら、自分は isSelf だけ、中心は isCenter だけを持つ（S1-2-21・S1-4-12）', () => {
    const el = toGraphElements(NETWORK_SATO, ID.self, SCALE);
    const self = el.nodes.find((n) => n.data.id === ID.self)!;
    const center = el.nodes.find((n) => n.data.id === ID.sato)!;
    expect(self.data.isSelf).toBe(true);
    expect(self.data.isCenter).toBe(false);
    expect(center.data.isCenter).toBe(true);
    expect(center.data.isSelf).toBe(false);
    expect(el.nodes.filter((n) => n.data.isSelf)).toHaveLength(1);
    expect(el.nodes.filter((n) => n.data.isCenter)).toHaveLength(1);
  });

  it('S1-4: 自分が含まれない network でもエラーにならず、どのノードも isSelf を持たない（S1-4-12）', () => {
    const el = toGraphElements(NETWORK_KIMURA, ID.self, SCALE);
    expect(el.nodes.some((n) => n.data.isSelf)).toBe(false);
    expect(el.nodes.filter((n) => n.data.isCenter).map((n) => n.data.id)).toEqual([ID.kimura]);
  });

  it('T1-5: 自分のノードの label は「あなた（山田 太郎）」、それ以外の label は名前と同じ（T1-5-03）', () => {
    const el = toGraphElements(NETWORK_SATO, ID.self, SCALE);
    for (const n of el.nodes) {
      if (n.data.id === ID.self) expect(n.data.label).toBe(`あなた（${NAME.self}）`);
      else expect(n.data.label).toBe(n.data.name);
    }
  });

  it('S1-2: size は nodeSize(degree, isCenter, scale.node)、線の width は edgeWidth(strength, scale.node)（S1-2-21・S1-2-23）', () => {
    const el = toGraphElements(NETWORK_SELF, ID.self, SCALE);
    for (const n of el.nodes) {
      expect(n.data.size).toBeCloseTo(nodeSize(n.data.degree, n.data.isCenter, SCALE.node), 9);
    }
    for (const e of el.edges) {
      expect(e.data.width).toBeCloseTo(edgeWidth(e.data.strength, SCALE.node), 9);
    }
  });

  it('S1-2: 各ノードの position は ringPositions(nodes, scale.ringX, scale.ringY) の値（横長の楕円。不具合2の修正）（S1-2-21・S1-2-22・T1-5-08 (2)）', () => {
    for (const scale of [SCALE, graphScale(870, 458), graphScale(390, 388)]) {
      const el = toGraphElements(NETWORK_SELF, ID.self, scale);
      const pos = ringPositions(NETWORK_SELF.nodes, scale.ringX, scale.ringY);
      for (const n of el.nodes) {
        const want = pos.get(n.data.id)!;
        expect(n.position.x).toBeCloseTo(want.x, 9);
        expect(n.position.y).toBeCloseTo(want.y, 9);
      }
    }
  });

  it('T1-5: PC の縮尺では hop 1 の1人目（真上）が縦の半径の所にあり、横の半径とは違う（楕円で置いている）（T1-5-08 (2)）', () => {
    const scale = graphScale(870, 458);
    const el = toGraphElements(NETWORK_SELF, ID.self, scale);
    const first = el.nodes.find((n) => n.data.id === ID.suzuki)!; // NETWORK_SELF の hop 1 の1人目
    expect(first.position.x).toBeCloseTo(0, 9);
    expect(first.position.y).toBeCloseTo(-ringRadius(1, scale.ringY), 9);
    expect(scale.ringX).toBeGreaterThan(scale.ringY);
  });
});

// Sprint 4 の図の見直し（ユーザー決定 2026-11-02。sprint-4.md 範囲の線引き 9。graph-style.md §7 の「2つの帯」・§13.8 の手前・奥）で
// 読み替えた: 2次・3次の人（自分・中心でない）は今の帯 1000 − round(y)（620〜1380）、自分・中心・1次の人は手前の帯
// 1680 − round(0.7 × y)（1400〜1960 に収める）。自分が 2次にいる図でも自分は手前の帯
/** 手前の帯の式（帯の外は端にそろえる） */
function frontZ(y: number): number {
  return Math.min(1960, Math.max(1400, 1680 - Math.round(0.7 * y)));
}

describe('toGraphElements の重なり順 z（T1-5-08 (4) を Sprint 4 の図の見直しで読み替え）', () => {
  it('T1-5: 2次・3次の人（自分・中心でない）の data.z は 1000 − Math.round(position.y)、自分・中心・1次の人は 1680 − Math.round(0.7 × y) の整数（graph-style.md §7 の「2つの帯」）（T1-5-08 (4)・S2-4）', () => {
    for (const net of [NETWORK_SELF, NETWORK_SATO, NETWORK_KIMURA]) {
      const el = toGraphElements(net, ID.self, graphScale(870, 458));
      for (const n of el.nodes) {
        const z = (n.data as unknown as { z: number }).z;
        expect(Number.isInteger(z), `${n.data.id} の z が整数でない: ${String(z)}`).toBe(true);
        const front = n.data.isSelf || n.data.isCenter || n.data.hop <= 1;
        if (front) {
          expect(z, `${n.data.id}（手前の帯）`).toBe(frontZ(n.position.y));
          expect(z).toBeGreaterThanOrEqual(1400);
          expect(z).toBeLessThanOrEqual(1960);
        } else {
          expect(z, `${n.data.id}（奥の帯）`).toBe(1000 - Math.round(n.position.y));
          expect(z).toBeGreaterThanOrEqual(620);
          expect(z).toBeLessThanOrEqual(1380);
        }
      }
    }
  });

  it('T1-5: 中心の z は 1680、hop 1 の1人目（真上）は 1680 より大きい（上にある人ほど手前）（T1-5-08 (4)・S2-4）', () => {
    const el = toGraphElements(NETWORK_SELF, ID.self, graphScale(870, 458));
    const z = (id: string) => (el.nodes.find((n) => n.data.id === id)!.data as unknown as { z: number }).z;
    expect(z(ID.self)).toBe(1680);
    expect(z(ID.suzuki)).toBeGreaterThan(1680);
  });

  it('S2-4: 中心が自分でなく自分が 2次にいる図でも、自分は手前の帯（ほかの 2次の人より z が大きい）（graph-style.md §7 の「2つの帯」）', () => {
    const el = toGraphElements(NETWORK_SATO, ID.self, graphScale(870, 458));
    const self = el.nodes.find((n) => n.data.id === ID.self)!;
    expect(self.data.hop).toBe(2);
    const z = (n: (typeof el.nodes)[number]) => (n.data as unknown as { z: number }).z;
    expect(z(self)).toBe(frontZ(self.position.y));
    for (const n of el.nodes.filter((x) => x.data.hop >= 2 && !x.data.isSelf)) {
      expect(z(self), `${n.data.id}`).toBeGreaterThan(z(n));
    }
  });
});
