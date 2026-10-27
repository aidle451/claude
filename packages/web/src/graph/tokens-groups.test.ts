// @vitest-environment node
// Sprint 2 で足したグラフのトークン（ピアグループ・所属の線・置き方）の照合の対象のテスト。受入条件 PG-6-21（graph-style.md §8）
// 値と tokens.css の一致は tokens.test.ts（T1-5-01）が全項目で確かめる。ここでは、照合の対象に新しい8項目が入っていることを確かめる
import { describe, expect, it } from 'vitest';
import { GRAPH_TOKENS, GRAPH_TOKEN_SOURCE } from './tokens';

const EXPECTED: [string, string, string | number][] = [
  ['colorGroup', '--color-graph-group', '#f3f4f6'],
  ['colorGroupBorder', '--color-graph-group-border', '#4b5563'],
  ['colorMembership', '--color-graph-membership', '#4b5563'],
  ['groupBorder', '--graph-group-border', 2],
  ['membershipDash', '--graph-membership-dash', 6],
  ['membershipGap', '--graph-membership-gap', 4],
  ['groupGrid', '--graph-group-grid', 8],
  ['groupClearance', '--graph-group-clearance', 4],
];

describe('ピアグループのトークン（PG-6-21）', () => {
  for (const [name, cssVar, value] of EXPECTED) {
    it(`PG-6: GRAPH_TOKENS.${name} は ${String(value)} で、GRAPH_TOKEN_SOURCE では ${cssVar} の写し（PG-6-21）`, () => {
      const tokens = GRAPH_TOKENS as Record<string, unknown>;
      const source = GRAPH_TOKEN_SOURCE as Record<string, string>;
      expect(tokens[name]).toBe(value);
      expect(source[name]).toBe(cssVar);
    });
  }
});
