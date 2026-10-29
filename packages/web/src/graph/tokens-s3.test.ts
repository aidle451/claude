// @vitest-environment node
// Sprint 3 で足したグラフのトークン（接続の線・四角の大きさ・注目の線）の照合の対象のテスト。
// 受入条件 UR3-1-25（T1-5-01 の続き）・PG-7-34（graph-style.md §10.5・§11.5）
// 値と tokens.css の一致は tokens.test.ts（T1-5-01）が全項目で確かめる。ここでは照合の対象に新しい項目が入っていることと、
// 動きの長さ（5秒より前に止まる）・強調と控えめの色のコントラスト（白に対して 3:1 以上）を確かめる
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GRAPH_TOKENS, GRAPH_TOKEN_SOURCE } from './tokens';

const TOKENS_CSS = readFileSync(new URL('../styles/tokens.css', import.meta.url), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);

const EXPECTED: [string, string, string | number][] = [
  ['colorGroupConnection', '--color-graph-connection', '#4b5563'],
  ['groupMin', '--graph-group-min', 30],
  ['groupMax', '--graph-group-max', 48],
  ['groupDegreeCap', '--graph-group-degree-cap', 4],
  ['colorGraphHighlight', '--color-graph-highlight', '#1f2937'],
  ['colorGraphDim', '--color-graph-dim', '#949494'],
  ['highlightExtra', '--graph-highlight-extra', 2],
  ['highlightPulse', '--graph-highlight-pulse', 5],
  ['highlightPulseMs', '--graph-highlight-pulse-ms', 1500],
  ['highlightPulseCount', '--graph-highlight-pulse-count', 3],
];

/** tokens.css の CSS 変数の値（空白をまとめた文字列） */
function cssVar(name: string): string | undefined {
  const m = new RegExp(`${name}\\s*:\\s*([^;]+);`).exec(TOKENS_CSS);
  return m?.[1]?.replace(/\s+/g, ' ').trim();
}

/** 相対輝度（WCAG 2.x） */
function luminance(hex: string): number {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) throw new Error(`色の形が違います: ${hex}`);
  const [r, g, b] = [m[1]!, m[2]!, m[3]!].map((h) => {
    const c = Number.parseInt(h, 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrastWithWhite(hex: string): number {
  return (1 + 0.05) / (luminance(hex) + 0.05);
}

const tokens = GRAPH_TOKENS as Record<string, unknown>;
const source = GRAPH_TOKEN_SOURCE as Record<string, string>;

describe('Sprint 3 のグラフのトークン（UR3-1-25・PG-7-34）', () => {
  for (const [name, cssName, value] of EXPECTED) {
    it(`UR3-1: GRAPH_TOKENS.${name} は ${String(value)} で、GRAPH_TOKEN_SOURCE では ${cssName} の写し。tokens.css にもその変数がある（UR3-1-25）`, () => {
      expect(tokens[name]).toBe(value);
      expect(source[name]).toBe(cssName);
      expect(cssVar(cssName), `${cssName} が tokens.css に無い`).toBeDefined();
    });
  }

  it('UR3-1: highlightPulseCount × highlightPulseMs が 5000 未満（5秒より前に止まる。WCAG 2.2.2）（UR3-1-25）', () => {
    const count = Number(tokens.highlightPulseCount);
    const ms = Number(tokens.highlightPulseMs);
    expect(Number.isFinite(count) && Number.isFinite(ms)).toBe(true);
    expect(count * ms).toBeLessThan(5000);
  });

  it('UR3-1: colorGraphHighlight と colorGraphDim の白に対するコントラストがどちらも 3:1 以上（UR3-1-25）', () => {
    expect(contrastWithWhite(String(tokens.colorGraphHighlight))).toBeGreaterThanOrEqual(3);
    expect(contrastWithWhite(String(tokens.colorGraphDim))).toBeGreaterThanOrEqual(3);
  });
});
