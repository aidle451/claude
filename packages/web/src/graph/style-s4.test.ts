// @vitest-environment node
// Sprint 4 のグラフのスタイル・トークンのテスト。受入条件 S2-2-21（候補の印 7b・7c。graph-style.md §12.2・§15.4）・
// S2-4-23 のスタイルの部分（node.label-above。§13.6）
// buildGraphStyle の規則はセレクタを「,」でまとめて書いてもよい（style-s3.test.ts と同じ探し方）
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildGraphStyle } from './style';
import { GRAPH_TOKENS, GRAPH_TOKEN_SOURCE } from './tokens';

type Rule = { selector: string; style: Record<string, unknown> };

const RULES = (): Rule[] => buildGraphStyle(GRAPH_TOKENS) as unknown as Rule[];

function norm(selector: string): string {
  return selector.replace(/\s+/g, '');
}

function indexOf(sel: string): number {
  return RULES().findIndex((r) => r.selector.split(',').some((s) => norm(s) === norm(sel)));
}

function styleOf(sel: string): Record<string, unknown> {
  const hits = RULES().filter((r) => r.selector.split(',').some((s) => norm(s) === norm(sel)));
  if (hits.length === 0) throw new Error(`セレクタ ${sel} がありません`);
  return Object.assign({}, ...hits.map((r) => r.style)) as Record<string, unknown>;
}

/** 拡大率 1 の時の値（値が関数なら、zoom() が 1 の要素を渡して読む。graph-style.md §13.2） */
function at1(v: unknown): number {
  if (typeof v === 'function') {
    const ele = { cy: () => ({ zoom: () => 1 }), data: () => undefined };
    return Number((v as (e: unknown) => unknown)(ele));
  }
  return Number.parseFloat(String(v));
}

const t = GRAPH_TOKENS as unknown as Record<string, string | number>;
const source = GRAPH_TOKEN_SOURCE as unknown as Record<string, string>;
const TOKENS_CSS = readFileSync(new URL('../styles/tokens.css', import.meta.url), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);

function cssVar(name: string): string | undefined {
  const m = new RegExp(`${name}\\s*:\\s*([^;]+);`).exec(TOKENS_CSS);
  return m?.[1]?.replace(/\s+/g, ' ').trim();
}

function luminance(hex: string): number {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) throw new Error(`色の形が違います: ${hex}`);
  const [r, g, b] = [m[1]!, m[2]!, m[3]!].map((h) => {
    const c = Number.parseInt(h, 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

describe('Sprint 4 のグラフのトークン（graph-style.md §15.4。S2-2-21）', () => {
  const EXPECTED: [string, string, string | number][] = [
    ['colorMatch', '--color-match', '#facc15'],
    ['colorMatchStrong', '--color-match-strong', '#a16207'],
    ['colorMatchBg', '--color-match-bg', '#fef9c3'],
    ['matchHalo', '--graph-match-halo', 7],
    ['matchOutline', '--graph-match-outline', 2],
    ['labelClearance', '--graph-label-clearance', 2],
    ['groupReach', '--graph-group-reach', 96],
    ['rescaleThreshold', '--graph-rescale-threshold', 0.05],
    // Sprint 4 の図の見直し（ユーザー決定 2026-11-02。graph-style.md §14.2 の 3・§15.4）で足した
    ['groupBodyGap', '--graph-group-body-gap', 2],
  ];
  for (const [name, cssName, value] of EXPECTED) {
    it(`S2-2: GRAPH_TOKENS.${name} は ${String(value)} で、GRAPH_TOKEN_SOURCE では ${cssName} の写し。tokens.css にもその変数がある（照合の対象。T1-5-01 の続き）（S2-2-21）`, () => {
      expect(t[name]).toBe(value);
      expect(source[name]).toBe(cssName);
      expect(cssVar(cssName), `${cssName} が tokens.css に無い`).toBeDefined();
    });
  }

  // サイクル2（総合レビュー C1 R2。範囲の線引き 10 (1)。graph-style.md §13.4・§13.5 (14)）
  it('S2-4: GRAPH_TOKENS.labelMatchFirst は 5 で、GRAPH_TOKEN_SOURCE では --graph-label-match-first の写し。tokens.css にもその変数があり値は 5（照合の対象。T1-5-01 の続き）（S2-4-20）', () => {
    expect(t.labelMatchFirst).toBe(5);
    expect(source.labelMatchFirst).toBe('--graph-label-match-first');
    expect(cssVar('--graph-label-match-first')).toBe('5');
  });

  it('S2-2: コントラスト — colorMatchStrong と白 ≥ 4.5、colorMatchStrong と colorMatch ≥ 3.0、colorNodeLabel と colorMatchBg ≥ 4.5（S2-2-21）', () => {
    expect(contrast(String(t.colorMatchStrong), '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(contrast(String(t.colorMatchStrong), String(t.colorMatch))).toBeGreaterThanOrEqual(3.0);
    expect(contrast(String(t.colorNodeLabel), String(t.colorMatchBg))).toBeGreaterThanOrEqual(4.5);
  });

  it('S2-2: 候補の色は注目の線の色（colorGraphHighlight）と違う（S2-2-21）', () => {
    expect(String(t.colorMatch).toLowerCase()).not.toBe(String(t.colorGraphHighlight).toLowerCase());
    expect(String(t.colorMatchStrong).toLowerCase()).not.toBe(String(t.colorGraphHighlight).toLowerCase());
  });
});

describe('候補の印の規則（7b・7c。graph-style.md §12.2。S2-2-21）', () => {
  it('S2-2: node.match の underlay-color が colorMatch、outline-color が colorMatchStrong、text-background-color が colorMatchBg、underlay-padding が matchHalo、outline-width が matchOutline、text-border-color が colorMatchStrong（S2-2-21）', () => {
    const s = styleOf('node.match');
    expect(String(s['underlay-color']).toLowerCase()).toBe(String(t.colorMatch));
    expect(String(s['outline-color']).toLowerCase()).toBe(String(t.colorMatchStrong));
    expect(String(s['text-background-color']).toLowerCase()).toBe(String(t.colorMatchBg));
    expect(String(s['text-border-color']).toLowerCase()).toBe(String(t.colorMatchStrong));
    expect(at1(s['underlay-padding'])).toBe(t.matchHalo);
    expect(at1(s['outline-width'])).toBe(t.matchOutline);
    expect(Number(s['underlay-opacity'])).toBe(1);
    expect(s['underlay-shape']).toBe('ellipse');
    expect(s).not.toHaveProperty('z-index');
  });

  it('S2-2: node.match[?isGroup] の underlay-shape が round-rectangle（S2-2-21）', () => {
    expect(styleOf('node.match[?isGroup]')['underlay-shape']).toBe('round-rectangle');
  });

  it('S2-2: 並び — 7a（node[?isGroup]）・中心・自分の後に 7b（node.match）、その後に 7c、node.is-selected はその後（S2-2-21）', () => {
    const group = indexOf('node[?isGroup]');
    const center = indexOf('node[?isCenter]');
    const self = indexOf('node[?isSelf]');
    const b = indexOf('node.match');
    const c = indexOf('node.match[?isGroup]');
    const sel = indexOf('node.is-selected');
    expect(b).toBeGreaterThan(Math.max(group, center, self));
    expect(c).toBeGreaterThan(b);
    expect(sel).toBeGreaterThan(c);
  });

  it('S2-2: 注目の線・控えめの線の規則（8c〜8e）は変わらない（UR3-1-22 のまま。線の色は colorGraphHighlight・colorGraphDim）（S2-2-21）', () => {
    expect(String(styleOf('edge.is-dim-edge')['line-color']).toLowerCase()).toBe(String(t.colorGraphDim));
    expect(String(styleOf('edge.is-focus-edge')['line-color']).toLowerCase()).toBe(String(t.colorGraphHighlight));
    expect(indexOf('edge.is-focus-edge.is-pulse')).toBeGreaterThan(indexOf('edge.is-focus-edge'));
  });
});

describe('名前の上に置く規則（10a。graph-style.md §13.6。S2-4-23 のスタイルの部分）', () => {
  it('S2-4: node.label-above があり text-valign が top。node.label-hidden（10）の後で node.is-selected（11）の前（S2-4-23）', () => {
    expect(styleOf('node.label-above')['text-valign']).toBe('top');
    const hidden = indexOf('node.label-hidden');
    const above = indexOf('node.label-above');
    const sel = indexOf('node.is-selected');
    expect(above).toBeGreaterThan(hidden);
    expect(sel).toBeGreaterThan(above);
  });

  it('S2-4: node の font-size・text-margin-y は拡大率 1 で labelSize（12）・labelGap（4）（トークンの照合は拡大率 1 の値。§13.2）（S2-4-23）', () => {
    const s = styleOf('node');
    expect(at1(s['font-size'])).toBe(GRAPH_TOKENS.labelSize);
    expect(at1(s['text-margin-y'])).toBe(GRAPH_TOKENS.labelGap);
  });
});
