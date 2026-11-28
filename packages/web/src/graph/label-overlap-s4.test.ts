// 名前の間引きの後の重なりの回帰テスト。受入条件 S2-4-21（label-overlap.test.ts を広げる。graph-style.md §13.8）
// label-overlap.test.ts の位置の計算のテスト（Sprint 1 の不具合2の回帰）は、名前を間引く前の位置の性質としてそのまま残し、
// 間引きの後の確かめをこのファイルに分けた（実装の前は ./match・./labels の新しい関数が無く、元のファイルのテストまで読み込めなくなるため）
import cytoscape from 'cytoscape';
import { describe, expect, it } from 'vitest';
import { toGraphElements } from './elements';
import { toGroupElements } from './group-elements';
import * as labels from './labels';
import { ringGuideElements } from './layout';
import { applyMatch } from './match';
import { graphScale } from './scale';
import { buildGraphStyle } from './style';
import { GRAPH_TOKENS } from './tokens';
import { overlapsOf, pointsOfCy } from '../test/label-boxes';
import * as seed from '../test/seed-network-input';

const applyLabelPlacement = (
  labels as unknown as {
    applyLabelPlacement: (cy: cytoscape.Core, args: Record<string, unknown>) => void;
  }
).applyLabelPlacement;

// ---- Sprint 4: 名前の間引きの後の重なり（S2-4-21。graph-style.md §13.8）----
// 実シードの 山田 太郎 中心（中心1・1次7・2次21・3次19、グループ4つ。6つは中心だけがメンバーのグループを2つ足す）を、
// 3ペインのキャンバス（graph.md §9.3 の見込み）・拡大率（最初の表示・1.5・2・3）で描画なしの Cytoscape.js に入れ、
// 候補5人（applyMatch）・選んでいる人（is-selected）を付けて applyLabelPlacement で間引いた後、出ている名前の箱が重ならないこと。
// 受入条件 S2-4-21 は名前どうしだけを見る（名前と点の重なりは S2-4-20 の placeLabels のテストで見る。テスト設計レビュー C1 重大の直しで
// 受入条件の文が直った）。必ず出す名前（自分・中心・選んでいる人）どうしは除く
// 関数は仕様の例のとおり（このテストで決めた）:
//   applyMatch(cy, peerIds: ReadonlySet<string>, groupIds: ReadonlySet<string>, selfId: string)（graph/match.ts）
//   applyLabelPlacement(cy, { selectedId: string | null; selfId; centerId; peerMatch: ReadonlySet<string>;
//                             groupMatch: ReadonlySet<string>; matchOrder: readonly string[] })（graph/labels.ts）
describe('名前の間引きの後の重なり（3ペインのキャンバス。S2-4-21）', () => {
  const CANVASES: [string, number, number][] = [
    ['PC 1280 左を開く 552×450', 552, 450],
    // Sprint 6（T6-3-01。graph.md §11.4）: 凡例の折り返しで縮んだ PC 1280 開（条件なしで探した後）のキャンバス。552×450 と同じ期待
    ['PC 1280 左を開く・凡例が折り返した 552×436（T6-3-01）', 552, 436],
    ['PC 1280 左をたたむ 828×471', 828, 471],
    ['PC 1024 左をたたむ 626×441', 626, 441],
    ['PC 1024 左を開く 398×370', 398, 370],
    ['スマホ 390×388', 390, 388],
    ['スマホ 375×373', 375, 373],
    // Sprint 6 サイクル2（総合レビュー C1 の提案）: 動作確認 C1 の実測のキャンバス（Linux の Chromium の e2e のコンテナ。
    // sprint-6-C1-check.md S2-3-95・graph-style.md §18.11）。同心円でも同じ大きさのキャンバスに描くので、見込みと同じ期待で足す
    ['実測 PC 1280 左を開く 552×462', 552, 462],
    ['実測 PC 1280 左をたたむ 828×488', 828, 488],
    ['実測 PC 1024 左を開く 398×355', 398, 355],
    ['実測 スマホ 375×513', 375, 513],
    ['実測 スマホ 390×545', 390, 545],
  ];
  const SELF = seed.seedNodeId(0);
  const CANDIDATES = [10, 15, 20, 30, 40].map((i) => seed.seedNodeId(i));
  const SELECTED = seed.seedNodeId(3);

  function network(groupCount: 4 | 6) {
    const nodes = seed.SEED_YAMADA_NODES.map(([name, hop, degree], i) => ({
      id: seed.seedNodeId(i),
      name,
      hop,
      degree,
      interfaces: [],
    }));
    const groups = seed.SEED_YAMADA_GROUPS.map(([name, memberCount], i) => ({
      id: seed.seedGroupId(i),
      name,
      memberCount,
      degree: 0,
      interfaces: [],
    }));
    const memberships = seed.SEED_YAMADA_MEMBERSHIPS.map(([g, n]) => ({
      group: seed.seedGroupId(g),
      peer: seed.seedNodeId(n),
      strength: 0,
    }));
    if (groupCount === 6) {
      groups.push(
        { id: 'seed-g4', name: '確認の会', memberCount: 1, degree: 0, interfaces: [] },
        { id: 'seed-g5', name: 'API確認の会', memberCount: 1, degree: 0, interfaces: [] },
      );
      memberships.push({ group: 'seed-g4', peer: SELF, strength: 0 }, { group: 'seed-g5', peer: SELF, strength: 0 });
    }
    return {
      center: SELF,
      depth: 3,
      nodes,
      edges: [],
      groups,
      memberships,
      groupConnections: [],
      groupGroupConnections: [],
    };
  }

  for (const [label, w, h] of CANVASES) {
    for (const groupCount of [4, 6] as const) {
      it(`S2-4: ${label}・グループ ${groupCount}つ — 最初の表示・1.5・2・3 の拡大率で、自分・候補5人・選んでいる人を含めて、出ている名前の箱どうしが重ならない（段0〜2 の名前どうしは除く。名前と点は S2-4-20 で見る）（S2-4-21）`, () => {
        const scale = graphScale(w, h);
        const net = network(groupCount);
        const persons = toGraphElements(net as never, SELF, scale);
        const groups = toGroupElements(net as never, persons.nodes, scale, { width: w, height: h });
        const cy = cytoscape({
          headless: true,
          styleEnabled: true,
          style: buildGraphStyle(GRAPH_TOKENS) as unknown as cytoscape.StylesheetJson,
          elements: [
            ...ringGuideElements(scale),
            ...persons.nodes,
            ...groups.nodes,
            ...groups.edges,
          ] as cytoscape.ElementDefinition[],
          // 描画なしの Cytoscape.js は layout を渡さないと既定の null レイアウトで全員を (0, 0) に置くので、preset を渡す
          // （開発の報告 sprint-4-C1-dev-web.md §3.2。前はほぼ全員の名前が隠れて素通りしていた）
          layout: { name: 'preset' },
        });
        try {
          // 前提: 点が実際にばらけている（(0, 0) に集まって名前がほぼ全部隠れたまま比べて素通りしないため）
          expect(new Set(cy.nodes().map((n) => Math.round(n.position('y')))).size).toBeGreaterThan(3);
          cy.getElementById(SELECTED).addClass('is-selected');
          const peerMatch = new Set(CANDIDATES);
          applyMatch(cy, peerMatch, new Set<string>(), SELF);
          for (const zoom of [scale.zoom, 1.5, 2, 3]) {
            cy.zoom(zoom);
            applyLabelPlacement(cy, {
              selectedId: SELECTED,
              selfId: SELF,
              centerId: SELF,
              peerMatch,
              groupMatch: new Set<string>(),
              matchOrder: CANDIDATES,
            });
            expect(overlapsOf(pointsOfCy(cy), zoom, { dots: false }), `拡大率 ${zoom}`).toEqual([]);
            // 自分と選んでいる人の名前はいつも出る
            expect(cy.getElementById(SELF).hasClass('label-hidden'), `拡大率 ${zoom}`).toBe(false);
            if (zoom === 3) {
              // 前提: 拡大率 3 では名前が多く出ている（ほぼ全部が隠れたまま比べて素通りしないため）
              const shown = pointsOfCy(cy).filter((pt) => pt.side !== null).length;
              expect(shown, '拡大率 3 で出ている名前の数').toBeGreaterThanOrEqual(20);
            }
          }
        } finally {
          cy.destroy();
        }
      });
    }
  }

  // サイクル2（graph-style.md §13.8 の S2-4-21 の項。サイクル2 デザインレビューの提案。範囲の線引き 10 (1)(3)）:
  // 候補が 6つ以上の入力（候補 40人・3個。条件なしで探した時と同じ形 = 自分と 1次を除く全員（2次 21・3次 19）と、自分がメンバーでない
  // グループ3個）。先頭5つが名前を先に置く候補、6つ目からは候補でない時の段。名前が出なかった先頭5人と 6つ目からの 2次・3次の候補の円には
  // 1次・グループの名前がかかってよいので、ここでは今までどおり名前どうしだけを見る（名前と点は S2-4-20 で見る）
  const ALL_PEERS = seed.SEED_YAMADA_NODES.map((_, i) => i).filter((i) => seed.SEED_YAMADA_NODES[i]![1] >= 2);
  // 探した順: 先頭は今までの候補5人（似ている度の高い順のつもり）、その後は 3次 → 2次 の順（並びが多さ・ホップの順と違う形）
  const MANY_PEERS = [
    ...CANDIDATES,
    ...ALL_PEERS.filter((i) => !CANDIDATES.includes(seed.seedNodeId(i)))
      .sort((p, q) => q - p)
      .map((i) => seed.seedNodeId(i)),
  ];
  const MANY_GROUPS = seed.SEED_YAMADA_GROUPS.map((_, g) => g)
    .filter((g) => !seed.SEED_YAMADA_MEMBERSHIPS.some(([gg, n]) => gg === g && n === 0))
    .map((g) => seed.seedGroupId(g));

  for (const [label, w, h] of CANVASES) {
    it(`S2-4: ${label}・候補 40人・3個（条件なしの形。先頭5つだけが名前を先に置く候補）— 最初の表示・1.5・2・3 の拡大率で、自分・選んでいる人を含めて、出ている名前の箱どうしが重ならない（段0〜2 の名前どうしは除く）（S2-4-21）`, () => {
      // 前提: 条件なしの形（自分と 1次を除く 40人、自分がメンバーでないグループ 3個）
      expect(MANY_PEERS).toHaveLength(40);
      expect(new Set(MANY_PEERS).size).toBe(40);
      expect(MANY_GROUPS).toHaveLength(3);
      const scale = graphScale(w, h);
      const net = network(4);
      const persons = toGraphElements(net as never, SELF, scale);
      const groups = toGroupElements(net as never, persons.nodes, scale, { width: w, height: h });
      const cy = cytoscape({
        headless: true,
        styleEnabled: true,
        style: buildGraphStyle(GRAPH_TOKENS) as unknown as cytoscape.StylesheetJson,
        elements: [
          ...ringGuideElements(scale),
          ...persons.nodes,
          ...groups.nodes,
          ...groups.edges,
        ] as cytoscape.ElementDefinition[],
        layout: { name: 'preset' },
      });
      try {
        expect(new Set(cy.nodes().map((n) => Math.round(n.position('y')))).size).toBeGreaterThan(3);
        cy.getElementById(SELECTED).addClass('is-selected');
        const peerMatch = new Set(MANY_PEERS);
        const groupMatch = new Set(MANY_GROUPS);
        applyMatch(cy, peerMatch, groupMatch, SELF);
        // 黄色の輪は候補の全員に付く（先頭5つに入らない候補も。S2-4-30・§13.4）
        expect(cy.nodes('.match').length).toBe(43);
        for (const zoom of [scale.zoom, 1.5, 2, 3]) {
          cy.zoom(zoom);
          applyLabelPlacement(cy, {
            selectedId: SELECTED,
            selfId: SELF,
            centerId: SELF,
            peerMatch,
            groupMatch,
            matchOrder: [...MANY_PEERS, ...MANY_GROUPS],
          });
          expect(overlapsOf(pointsOfCy(cy), zoom, { dots: false }), `拡大率 ${zoom}`).toEqual([]);
          expect(cy.getElementById(SELF).hasClass('label-hidden'), `拡大率 ${zoom}`).toBe(false);
          expect(cy.getElementById(SELECTED).hasClass('label-hidden'), `拡大率 ${zoom}`).toBe(false);
          if (zoom === 3) {
            const shown = pointsOfCy(cy).filter((pt) => pt.side !== null).length;
            expect(shown, '拡大率 3 で出ている名前の数').toBeGreaterThanOrEqual(20);
          }
        }
      } finally {
        cy.destroy();
      }
    });
  }
});
