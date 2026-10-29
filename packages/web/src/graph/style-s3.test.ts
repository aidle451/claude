// Sprint 3 の線のスタイルのテスト。受入条件 PG-7-34（接続の線のもとの規則。graph-style.md §10.4・§10.6）・
// UR3-1-22（注目の線・控えめの線・脈打つ山の規則。graph-style.md §11.4・§11.6）
// buildGraphStyle の2つ目の引数 { reducedMotion } は graph-style.md §11.4 のとおり（省いた時は動きを減らさない扱い）。
// 規則はセレクタを「,」でまとめて書いてもよい（例 `edge[?isGroupConnection], edge[?isGroupGroupConnection]`）ので、
// まとめたセレクタを分けてから探す
import cytoscape from 'cytoscape';
import { describe, expect, it } from 'vitest';
import { GROUP_ID, ID, NETWORK_SELF_GROUPS } from '../test/fixtures';
import { toGraphElements } from './elements';
import { toGroupElements } from './group-elements';
import { graphScale } from './scale';
import { buildGraphStyle } from './style';
import { GRAPH_TOKENS } from './tokens';

type Rule = { selector: string; style: Record<string, unknown> };

function rules(opts?: { reducedMotion: boolean }): Rule[] {
  const fn = buildGraphStyle as unknown as (t: typeof GRAPH_TOKENS, o?: { reducedMotion: boolean }) => Rule[];
  return fn(GRAPH_TOKENS, opts);
}

function norm(selector: string): string {
  return selector.replace(/\s+/g, '');
}

/** セレクタ sel に当たる規則（「,」でまとめた規則も含む）の style を、並びの順に重ねたもの。無ければ例外 */
function styleOf(sel: string, opts?: { reducedMotion: boolean }): Record<string, unknown> {
  const hits = rules(opts).filter((r) => r.selector.split(',').some((s) => norm(s) === norm(sel)));
  if (hits.length === 0) {
    throw new Error(
      `セレクタ ${sel} がありません（${rules(opts)
        .map((r) => r.selector)
        .join('、')}）`,
    );
  }
  return Object.assign({}, ...hits.map((r) => r.style)) as Record<string, unknown>;
}

function indexOf(sel: string): number {
  return rules().findIndex((r) => r.selector.split(',').some((s) => norm(s) === norm(sel)));
}

const t = GRAPH_TOKENS as Record<string, unknown>;

/** 線の width の関数の値（style の width は data('width') ＋ 足す太さ の関数。§11.4） */
function widthFor(style: Record<string, unknown>, base: number): number {
  const w = style.width;
  const edge = { data: (k: string) => (k === 'width' ? base : undefined) };
  if (typeof w === 'function') return Number((w as (e: unknown) => unknown)(edge));
  return Number.parseFloat(String(w));
}

/**
 * 規則に書いた transition-duration をミリ秒に直す。Cytoscape.js の読み方に合わせ、単位の無い数・「ms」はミリ秒、「s」は秒。
 * 読めない書き方は NaN（ちょうどの比べで失敗させる）
 */
function durationMsOfRule(raw: unknown): number {
  if (typeof raw === 'number') return raw;
  const m = /^\s*(-?[\d.]+)\s*(ms|s)?\s*$/.exec(String(raw));
  if (!m) return Number.NaN;
  const n = Number(m[1]);
  return m[2] === 's' ? n * 1000 : n;
}

/** 描画なしの Cytoscape.js が読んだ transition-duration（値と単位）をミリ秒に直す */
function durationMsOfElement(e: cytoscape.EdgeSingular): number {
  // pstyle（読んだ値と単位）は Cytoscape.js の型に無いので、形を書いて読む
  const p = (e as unknown as { pstyle: (name: string) => { value: number; units?: string } }).pstyle(
    'transition-duration',
  );
  return p.units === 's' ? p.value * 1000 : p.value;
}

/** 接続の線（ピアとグループ1本・グループどうし1本）を含む要素を、描画なしの Cytoscape.js に入れる */
function headless(opts?: { reducedMotion: boolean }) {
  const scale = graphScale(869, 465);
  const network = {
    ...NETWORK_SELF_GROUPS,
    groupConnections: [{ group: GROUP_ID.kodomo, peer: ID.self, strength: 0.5 }],
    groupGroupConnections: [{ source: GROUP_ID.bousai, target: GROUP_ID.kodomo, strength: 0.25 }].map((c) =>
      c.source < c.target ? c : { ...c, source: c.target, target: c.source },
    ),
  };
  const persons = toGraphElements(network, ID.self, scale);
  const groups = toGroupElements(network as never, persons.nodes, scale, { width: 869, height: 465 });
  return cytoscape({
    headless: true,
    styleEnabled: true,
    style: rules(opts) as unknown as cytoscape.StylesheetJson,
    elements: [...persons.nodes, ...persons.edges, ...groups.nodes, ...groups.edges] as cytoscape.ElementDefinition[],
  });
}

describe('接続の線のもとの規則（graph-style.md §10.4。PG-7-34）', () => {
  for (const sel of ['edge[?isGroupConnection]', 'edge[?isGroupGroupConnection]']) {
    it(`PG-7: ${sel} の line-style が solid、line-color が GRAPH_TOKENS.colorGroupConnection、z-index が 10（PG-7-34）`, () => {
      const s = styleOf(sel);
      expect(s['line-style']).toBe('solid');
      expect(String(s['line-color']).toLowerCase()).toBe(String(t.colorGroupConnection).toLowerCase());
      expect(Number(s['z-index'])).toBe(10);
    });

    it(`PG-7: ${sel} は所属の線の規則（edge[?isMembership]）の後にある（点線が混ざらない）（PG-7-34）`, () => {
      expect(indexOf(sel)).toBeGreaterThan(indexOf('edge[?isMembership]'));
    });
  }

  it('PG-7: 描画なしの Cytoscape.js で、接続の線の line-style が solid、所属の線は dashed のまま（PG-7-34）', () => {
    const cy = headless();
    expect(cy.edges('[?isGroupConnection]').length).toBe(1);
    expect(cy.edges('[?isGroupGroupConnection]').length).toBe(1);
    for (const e of cy.edges('[?isGroupConnection], [?isGroupGroupConnection]')) {
      expect(e.style('line-style')).toBe('solid');
    }
    for (const e of cy.edges('[?isMembership]')) expect(e.style('line-style')).toBe('dashed');
    cy.destroy();
  });

  it('PG-7: もとの規則の色（つながり --color-edge・所属 --color-graph-membership）は Sprint 1・2 のまま（S1-2-23・PG-6-21 の読み替えなし）（PG-7-34）', () => {
    expect(String(styleOf('edge')['line-color']).toLowerCase()).toBe(String(t.colorEdge).toLowerCase());
    expect(String(styleOf('edge[?isMembership]')['line-color']).toLowerCase()).toBe(
      String(t.colorMembership).toLowerCase(),
    );
  });
});

describe('注目の線・控えめの線の規則（graph-style.md §11.4 の 8c〜8e。UR3-1-22）', () => {
  it('UR3-1: edge.is-focus-edge の line-color が colorGraphHighlight、width がもとの太さ＋highlightExtra、z-index が 15（UR3-1-22）', () => {
    const s = styleOf('edge.is-focus-edge');
    expect(String(s['line-color']).toLowerCase()).toBe(String(t.colorGraphHighlight).toLowerCase());
    expect(widthFor(s, 3)).toBeCloseTo(3 + Number(t.highlightExtra), 9);
    expect(widthFor(s, 1)).toBeCloseTo(1 + Number(t.highlightExtra), 9);
    expect(Number(s['z-index'])).toBe(15);
  });

  it('UR3-1: edge.is-focus-edge.is-pulse の width がもとの太さ＋highlightPulse（UR3-1-22）', () => {
    const s = styleOf('edge.is-focus-edge.is-pulse');
    expect(widthFor(s, 3)).toBeCloseTo(3 + Number(t.highlightPulse), 9);
  });

  it('UR3-1: edge.is-dim-edge の line-color が colorGraphDim（UR3-1-22）', () => {
    expect(String(styleOf('edge.is-dim-edge')['line-color']).toLowerCase()).toBe(String(t.colorGraphDim).toLowerCase());
  });

  it('UR3-1: 3つの規則は line-style・line-dash-pattern を持たない（UR3-1-22）', () => {
    for (const sel of ['edge.is-dim-edge', 'edge.is-focus-edge', 'edge.is-focus-edge.is-pulse']) {
      const s = styleOf(sel);
      expect(s, sel).not.toHaveProperty('line-style');
      expect(s, sel).not.toHaveProperty('line-dash-pattern');
    }
  });

  it('UR3-1: 3つの規則は接続の線の規則（8b）の後で、並びは 8c is-dim-edge → 8d is-focus-edge → 8e is-focus-edge.is-pulse（UR3-1-22）', () => {
    const b = indexOf('edge[?isGroupConnection]');
    const c = indexOf('edge.is-dim-edge');
    const d = indexOf('edge.is-focus-edge');
    const e = indexOf('edge.is-focus-edge.is-pulse');
    expect(c).toBeGreaterThan(b);
    expect(d).toBeGreaterThan(c);
    expect(e).toBeGreaterThan(d);
  });

  // 「0 より大きい」だけでは、秒の数 0.75 を渡して 0.75ミリ秒になる間違いを見逃した（総合レビュー C1 要修正2）。
  // Cytoscape.js は単位の無い数をミリ秒として読むので、規則の値も、描画なしの Cytoscape.js が読んだ値も、ミリ秒に直してちょうどで比べる
  it('UR3-1: is-focus-edge の transition-property が width。transition-duration はちょうど 750ms（0.75秒）、動きを減らす設定（reducedMotion true）ではちょうど 0（UR3-1-22）', () => {
    const normal = styleOf('edge.is-focus-edge', { reducedMotion: false });
    expect(normal['transition-property']).toBe('width');
    expect(durationMsOfRule(normal['transition-duration'])).toBe(750);
    const reduced = styleOf('edge.is-focus-edge', { reducedMotion: true });
    expect(durationMsOfRule(reduced['transition-duration'] ?? 0)).toBe(0);
  });

  it('UR3-1: 描画なしの Cytoscape.js が読んだ注目の線の transition-duration が、ちょうど 750ms（動きを減らす設定ではちょうど 0ms）（UR3-1-22）', () => {
    for (const [reducedMotion, expected] of [
      [false, 750],
      [true, 0],
    ] as const) {
      const cy = headless({ reducedMotion });
      const e = cy.edges('[!isMembership]')[0]!;
      e.addClass('is-focus-edge');
      expect(durationMsOfElement(e), `reducedMotion ${String(reducedMotion)}`).toBe(expected);
      cy.destroy();
    }
  });

  it('UR3-1: 描画なしの Cytoscape.js で、所属の線は注目でも控えめでも dashed、つながり・接続の線は solid のまま。注目の線の太さはもとの太さ＋2（UR3-1-22）', () => {
    const cy = headless({ reducedMotion: true });
    for (const cls of ['is-focus-edge', 'is-dim-edge']) {
      cy.edges().removeClass('is-focus-edge is-dim-edge').addClass(cls);
      for (const e of cy.edges('[?isMembership]')) expect(e.style('line-style'), cls).toBe('dashed');
      for (const e of cy.edges('[!isMembership]')) expect(e.style('line-style'), cls).toBe('solid');
    }
    cy.edges().removeClass('is-dim-edge').addClass('is-focus-edge');
    const e = cy.edges('[?isGroupConnection]')[0]!;
    expect(Number.parseFloat(String(e.style('width')))).toBeCloseTo(
      Number(e.data('width')) + Number(t.highlightExtra),
      6,
    );
    expect(String(e.style('line-color'))).toMatch(/rgb\(31,\s*41,\s*55\)|#1f2937/i);
    cy.destroy();
  });

  it('UR3-1: 引数を省いた buildGraphStyle(GRAPH_TOKENS) も今までどおり使える（Sprint 1・2 のテストの呼び方）（UR3-1-22）', () => {
    expect(() => buildGraphStyle(GRAPH_TOKENS)).not.toThrow();
  });
});
