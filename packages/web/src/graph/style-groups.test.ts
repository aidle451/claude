// ピアグループと所属の線のスタイルのテスト。受入条件 PG-6-21（graph-style.md §7 の 7a・8a、§8、§9.2）
// 既存の style.test.ts（T1-5-01 の照合）は全規則を対象にするので、新しい規則の色・大きさもそこで照合される
import cytoscape from 'cytoscape';
import { describe, expect, it } from 'vitest';
import { ID, NETWORK_SELF_GROUPS } from '../test/fixtures';
import { toGraphElements } from './elements';
import { toGroupElements } from './group-elements';
import { graphScale } from './scale';
import { buildGraphStyle } from './style';
import { GRAPH_TOKENS } from './tokens';

type Rule = { selector: string; style: Record<string, unknown> };

const RULES = (): Rule[] => buildGraphStyle(GRAPH_TOKENS) as unknown as Rule[];

function norm(selector: string): string {
  return selector.replace(/\s+/g, '');
}

function rule(selector: string): Rule {
  const r = RULES().find((x) => norm(x.selector) === norm(selector));
  if (!r)
    throw new Error(
      `セレクタ ${selector} がありません（${RULES()
        .map((x) => x.selector)
        .join('、')}）`,
    );
  return r;
}

const t = GRAPH_TOKENS as Record<string, unknown>;

/** '#rrggbb' の R・G・B */
function rgb(hex: string): [number, number, number] {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) throw new Error(`色の形が違います: ${hex}`);
  return [Number.parseInt(m[1]!, 16), Number.parseInt(m[2]!, 16), Number.parseInt(m[3]!, 16)];
}

describe('ピアグループのノードのスタイル（PG-6-21）', () => {
  it('PG-6: node[?isGroup] の shape は round-rectangle で、人のノードの形（node の shape。無ければ ellipse）と違う（PG-6-21）', () => {
    const group = rule('node[?isGroup]').style;
    expect(group.shape).toBe('round-rectangle');
    const person = rule('node').style.shape ?? 'ellipse';
    expect(person).not.toBe(group.shape);
  });

  it('PG-6: グループの塗りは GRAPH_TOKENS.colorGroup で、R・G・B の最大と最小の差が 16 以下（点の塗りに色相を足さない。README C3-2 (4)）（PG-6-21）', () => {
    const s = rule('node[?isGroup]').style;
    expect(String(s['background-color']).toLowerCase()).toBe(String(t.colorGroup).toLowerCase());
    const [r, g, b] = rgb(String(t.colorGroup));
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThanOrEqual(16);
  });

  it('PG-6: グループの枠は GRAPH_TOKENS.colorGroupBorder・groupBorder（2）（PG-6-21）', () => {
    const s = rule('node[?isGroup]').style;
    expect(String(s['border-color']).toLowerCase()).toBe(String(t.colorGroupBorder).toLowerCase());
    expect(Number.parseFloat(String(s['border-width']))).toBe(t.groupBorder);
    expect(t.groupBorder).toBe(2);
  });

  it('PG-6: node.is-selected は node[?isGroup] より後にある（選んだグループも二重枠になる）（PG-6-21・PG-6-23）', () => {
    const rules = RULES();
    const gi = rules.findIndex((r) => norm(r.selector) === norm('node[?isGroup]'));
    const si = rules.findIndex((r) => norm(r.selector) === norm('node.is-selected'));
    expect(gi).toBeGreaterThanOrEqual(0);
    expect(si).toBeGreaterThan(gi);
  });
});

describe('所属の線のスタイル（PG-6-21）', () => {
  it('PG-6: edge[?isMembership] は line-style dashed、line-dash-pattern が [membershipDash, membershipGap]（[6, 4]。順番も含めて完全一致）、line-color が colorMembership（PG-6-21）', () => {
    const s = rule('edge[?isMembership]').style;
    expect(s['line-style']).toBe('dashed');
    expect(s['line-dash-pattern']).toEqual([t.membershipDash, t.membershipGap]);
    expect(s['line-dash-pattern']).toEqual([6, 4]);
    expect(String(s['line-color']).toLowerCase()).toBe(String(t.colorMembership).toLowerCase());
  });

  it('PG-6: つながりの線（edge）は実線のまま（line-style が無いか solid）（PG-6-21）', () => {
    const s = rule('edge').style;
    expect(s['line-style'] ?? 'solid').toBe('solid');
  });

  it('PG-6: 描画なしの Cytoscape.js で、strength 1 の所属の線は strength 0 より太く、strength 0 でも 1px 以上（PG-6-21）', () => {
    const scale = graphScale(869, 465);
    const persons = toGraphElements(NETWORK_SELF_GROUPS, ID.self, scale);
    const network = {
      groups: NETWORK_SELF_GROUPS.groups,
      memberships: [
        { group: NETWORK_SELF_GROUPS.memberships[0]!.group, peer: ID.self, strength: 1 },
        { group: NETWORK_SELF_GROUPS.memberships[1]!.group, peer: ID.suzuki, strength: 0 },
        NETWORK_SELF_GROUPS.memberships[2]!,
      ],
    };
    const groups = toGroupElements(network, persons.nodes, scale, { width: 869, height: 465 });
    const cy = cytoscape({
      headless: true,
      styleEnabled: true,
      style: buildGraphStyle(GRAPH_TOKENS) as unknown as cytoscape.StylesheetJson,
      elements: [...persons.nodes, ...groups.nodes, ...groups.edges] as cytoscape.ElementDefinition[],
    });
    const widthOf = (strength: number) => {
      const e = cy.edges('[?isMembership]').filter((x) => x.data('strength') === strength)[0]!;
      return Number.parseFloat(String(e.style('width')));
    };
    expect(widthOf(1)).toBeGreaterThan(widthOf(0));
    expect(widthOf(0)).toBeGreaterThanOrEqual(1);
    expect(cy.edges('[?isMembership]')[0]!.style('line-style')).toBe('dashed');
    cy.destroy();
  });
});
