// @vitest-environment node
// Sprint 5 のグラフのトークンの照合テスト。受入条件 FB4-1-20（`--graph-group-reach-wide` は GRAPH_TOKENS.groupReachWide との照らし合わせの対象）・
// S4-1-26（`--graph-reveal-margin` を GRAPH_TOKENS.revealMargin に写す。graph-style.md §15.6）
// 画面仕様: graph-style.md §17.3（R2 = 192。Sprint 5・6 は 144。Sprint 7 範囲の線引き 5 で 192 に変えた（T7-6-06）。グラフの座標）・§15.6（48。画面の px）、§8（トークンの渡し方。正は tokens.css）
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GRAPH_TOKENS, GRAPH_TOKEN_SOURCE } from './tokens';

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

describe('Sprint 5 のグラフのトークン（graph-style.md §15.6・§17.3）', () => {
  const EXPECTED: [string, string, number, string][] = [
    ['groupReachWide', '--graph-group-reach-wide', 192, 'FB4-1-20'],
    ['revealMargin', '--graph-reveal-margin', 48, 'S4-1-26'],
  ];
  for (const [name, cssName, value, ac] of EXPECTED) {
    const story = ac.startsWith('FB4-1') ? 'FB4-1' : 'S4-1';
    it(`${story}: GRAPH_TOKENS.${name} は ${value} で、GRAPH_TOKEN_SOURCE では ${cssName} の写し。tokens.css の値は ${value}px（照合の対象。T1-5-01 の続き）（${ac}）`, () => {
      expect(t[name]).toBe(value);
      expect(source[name]).toBe(cssName);
      expect(cssVar(cssName), `${cssName} が tokens.css に無い`).toBe(`${value}px`);
    });
  }

  // Sprint 7（T7-6-06 (3)）: 1.5倍（2倍にしない）の確かめを、2倍の確かめに変えた。R2 を 192 にした理由は graph-style.md §17.3 のトークンの項
  // （範囲の線引き 5。デモの流れの後の 375 の幅の「防災テックの会」を段2.5 にし、悪くなるグループが無いことを計算で確かめて人が選んだ）
  it('FB4-1: R2（groupReachWide）は R（groupReach 96）の 2倍（192。graph-style.md §17.3。Sprint 7 範囲の線引き 5）（FB4-1-20・T7-6-06）', () => {
    expect(t.groupReachWide).toBe(Number(t.groupReach) * 2);
  });
});
