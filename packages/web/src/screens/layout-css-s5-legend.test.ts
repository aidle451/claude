// スマホの「図の見方」と図の状態の文の重なりの CSS（Sprint 5 サイクル1 のコードレビュー 要修正1 の回帰のテスト）
// 画面仕様: docs/design/ui/mobile.md §4.2（状態の文との重なり）、決定: docs/sprints/reports/sprint-5-C1-ui-legend.md
// jsdom は CSS を当てないので、規則がその場所（スマホ = @media なし か max-width: 1023px、PC = min-width: 1024px）にあるかを文字列で確かめる
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { allCssRules, cssValueOf } from '../test/css-rules';

beforeAll(() => {
  allCssRules();
}, 30_000);

const MOBILE_ONLY = /max-width:\s*1023px/;

describe('図の状態の文は「図の見方」の下から始める（mobile.md §4.2）', () => {
  it('tokens.css に --legend-toggle-clearance がある', () => {
    const tokens = readFileSync(join(process.cwd(), 'src', 'styles', 'tokens.css'), 'utf8');
    expect(tokens).toMatch(/--legend-toggle-clearance\s*:/);
  });

  it('スマホ（max-width: 1023px）の規則で、.graph-state の padding-top は var(--legend-toggle-clearance)', () => {
    const values = allCssRules()
      .filter((r) => r.media !== null && MOBILE_ONLY.test(r.media) && r.selectors.includes('.graph-state'))
      .map((r) => r.decls.get('padding-top'))
      .filter((v) => v !== undefined);
    expect(values).toContain('var(--legend-toggle-clearance)');
    // 後の規則（横向き・縦向き）で上書きしていない
    expect(cssValueOf('.graph-state', 'padding-top', 'mobile')).toBe('var(--legend-toggle-clearance)');
  });

  it('スマホの規則で、.graph-legend-toggle の z-index は 1（開いたカードを状態の文の上に描く）', () => {
    const values = allCssRules()
      .filter((r) => r.media !== null && MOBILE_ONLY.test(r.media) && r.selectors.includes('.graph-legend-toggle'))
      .map((r) => r.decls.get('z-index'))
      .filter((v) => v !== undefined);
    expect(values).toContain('1');
  });

  it('PC では .graph-state の上の内側を変えない（@media なしの規則の padding は var(--space-4) のまま、PC の規則に padding-top が無い）', () => {
    const base = allCssRules().filter((r) => r.media === null && r.selectors.includes('.graph-state'));
    expect(base.map((r) => r.decls.get('padding'))).toContain('var(--space-4)');
    expect(base.every((r) => r.decls.get('padding-top') === undefined)).toBe(true);
    expect(cssValueOf('.graph-state', 'padding-top', 'pc')).toBeUndefined();
    expect(cssValueOf('.graph-state', 'padding', 'pc')).toBeUndefined();
  });
});
