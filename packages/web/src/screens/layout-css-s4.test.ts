// @vitest-environment node
// Sprint 4 の CSS の規則のテスト。受入条件 T4-3-20（PC の選択中の行は2行の高さ。B14。graph.md §9.4）と、
// 左のペインの置き場所の規則（search.md §1.4・§7。FB3-2-21 の見た目の部分）
// jsdom は CSS を当てないので、規則がその配置（スマホの既定／PC の @media (min-width: 1024px)）にあることだけを確かめる。
// 実際の切れ方は FB3-2-30 の手動で見る
import { beforeAll, describe, expect, it } from 'vitest';
import { allCssRules, cssValueOf } from '../test/css-rules';

// 総合レビュー C1 P10: CSS の規則の読み込み（ファイルごとに1回）を、時間の上限のあるテストの外で先に済ませる
// （サイクル2 のテスト設計で、ほかのファイルと一緒に流した時に最初のテストが 11.8 秒かかって時間切れになった）
beforeAll(() => {
  allCssRules();
}, 30_000);

const TWO_LINES = 'calc(var(--font-size-md) * var(--line-height-body) * 2)';

describe('PC の選択中の行は2行まで（graph.md §9.4。T4-3-20）', () => {
  it('T4-3: PC の .graph-selection は height が --font-size-md × --line-height-body × 2（T4-3-20）', () => {
    expect(cssValueOf('.graph-selection', 'height', 'pc')?.replace(/\s+/g, ' ')).toBe(TWO_LINES);
  });

  it('T4-3: PC の .graph-selection は -webkit-line-clamp: 2・display: -webkit-box・overflow: hidden で、white-space: nowrap（1行に固定）ではない（UR3-1-30 (4) を読み替え）（T4-3-20）', () => {
    expect(cssValueOf('.graph-selection', '-webkit-line-clamp', 'pc')).toBe('2');
    expect(cssValueOf('.graph-selection', 'display', 'pc')).toBe('-webkit-box');
    expect(cssValueOf('.graph-selection', 'overflow', 'pc')).toBe('hidden');
    expect(cssValueOf('.graph-selection', 'white-space', 'pc')).not.toBe('nowrap');
  });

  // Sprint 5 の S4-1-28 (1)・mobile.md §4.3 で「スマホも2行の高さに固定」へ読み替え（以前は「高さを決めず折り返す」）
  it('T4-3: スマホの .graph-selection も PC と同じく2行の高さに固定し、-webkit-line-clamp: 2（S4-1-28 (1) で読み替え）（T4-3-20）', () => {
    expect(cssValueOf('.graph-selection', 'height', 'mobile')?.replace(/\s+/g, ' ')).toBe(TWO_LINES);
    expect(cssValueOf('.graph-selection', '-webkit-line-clamp', 'mobile')).toBe('2');
  });
});

describe('左のペイン・候補の行（search.md §1.4・§3.3・§7。FB3-2-21・S2-1-21 の見た目の部分）', () => {
  it('FB3-2: PC の配置のどこかの規則で、たたんだ時の幅に var(--pane-rail-width) を使う（FB3-2-21）', () => {
    const used = allCssRules().some(
      (r) =>
        r.media !== null &&
        /min-width:\s*1024px/.test(r.media) &&
        [...r.decls.values()].some((v) => v.includes('var(--pane-rail-width)')),
    );
    expect(used).toBe(true);
  });

  it('FB3-2: スマホの配置（既定の規則）で .side-pane__toggle は display: none（たたむボタンを出さない）（FB3-2-21）', () => {
    expect(cssValueOf('.side-pane__toggle', 'display', 'mobile')).toBe('none');
  });

  it('S2-1: グループの候補の目的は -webkit-line-clamp: var(--search-purpose-lines) で2行まで（どこかの規則にある）（S2-1-21）', () => {
    const used = allCssRules().some((r) => r.decls.get('-webkit-line-clamp') === 'var(--search-purpose-lines)');
    expect(used).toBe(true);
  });
});
