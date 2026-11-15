// Sprint 5 サイクル2: ホバーの背景はホバーできる端末だけ（mobile.md §13）と、使わなくなった --graph-height-mobile の参照（mobile.md §14）の照らし合わせ。
// 元: 総合レビュー C1 §6 の 5・6（コードレビュー C1 の提案2、sprint-5-C1-ui-dev-q.md §2.2）
// jsdom は CSS を当てないので、規則がどの @media の中にあるかを文字列で確かめる
import { beforeAll, describe, expect, it } from 'vitest';
import { type CssRule, allCssRules } from '../test/css-rules';

beforeAll(() => {
  allCssRules();
}, 30_000);

const HOVER_MEDIA = /\(hover:\s*hover\)/;

function hoverRules(): CssRule[] {
  return allCssRules().filter((rule) => rule.selectors.some((s) => s.includes(':hover')));
}

/** mobile.md §13 の「範囲」の 10 個と、サイクル1 の下のタブ。中身（PC の見た目）は変えない */
const EXPECTED: { selector: string; prop: string; value: string }[] = [
  {
    selector: ".header-button:hover:not([aria-disabled='true'])",
    prop: 'background',
    value: 'var(--color-primary-hover)',
  },
  { selector: '.button-main:hover', prop: 'background', value: 'var(--color-primary-hover)' },
  { selector: '.button-sub:hover:not(:disabled)', prop: 'background', value: 'var(--color-surface-muted)' },
  { selector: '.button-retry:hover', prop: 'background', value: 'var(--color-surface-muted)' },
  { selector: '.peer-option:hover', prop: 'background', value: 'var(--color-surface-muted)' },
  { selector: ".peer-option[aria-disabled='true']:hover", prop: 'background', value: 'var(--color-surface)' },
  { selector: '.person-option:hover', prop: 'background', value: 'var(--color-surface-muted)' },
  { selector: '.person-chip:hover', prop: 'background', value: 'var(--color-surface-muted)' },
  { selector: '.candidate-option:hover', prop: 'background', value: 'var(--color-surface-muted)' },
  { selector: '.notice__toggle:hover', prop: 'background', value: 'var(--color-surface-muted)' },
  {
    selector: ".notice[data-unread='true'] .notice__toggle:hover",
    prop: 'background',
    value: 'var(--color-unread-bg)',
  },
  { selector: ".notice[data-unread='true'] .notice__toggle:hover", prop: 'text-decoration', value: 'underline' },
  { selector: '.bottom-tabs__tab:hover', prop: 'background', value: 'var(--color-surface-muted)' },
];

describe('ホバーの背景はホバーできる端末だけ（mobile.md §13）', () => {
  it('S4-1: :hover を含む規則は、どれも @media (hover: hover) の中にある（タッチの端末で押した後に灰色が残らない）', () => {
    const rules = hoverRules();
    // 規則が1つも見つからないまま通らないよう、数も見る（2026-11-11 時点で 11 個以上）
    expect(rules.length).toBeGreaterThanOrEqual(11);
    for (const rule of rules) {
      expect(rule.media ?? '(@media の外)', rule.selectors.join(', ')).toMatch(HOVER_MEDIA);
    }
  });

  for (const { selector, prop, value } of EXPECTED) {
    it(`S4-1: ${selector} の ${prop} は ${value} のまま（ホバーのある PC の見た目は変わらない。S4-1-06）`, () => {
      const hits = hoverRules().filter((rule) => rule.selectors.includes(selector));
      expect(hits.length, `${selector} の規則が無い`).toBeGreaterThan(0);
      expect(hits.map((rule) => rule.decls.get(prop))).toContain(value);
    });
  }

  it('S4-1: 打ち消す組（行の送信中・未読の行）は、元の規則より後ろにある（順を変えていない）', () => {
    const all = allCssRules();
    const indexOf = (selector: string) => all.findIndex((rule) => rule.selectors.includes(selector));
    expect(indexOf(".peer-option[aria-disabled='true']:hover")).toBeGreaterThan(indexOf('.peer-option:hover'));
    expect(indexOf(".notice[data-unread='true'] .notice__toggle:hover")).toBeGreaterThan(
      indexOf('.notice__toggle:hover'),
    );
  });
});

describe('使わなくなったトークンの参照（mobile.md §14）', () => {
  it('S4-1: どの規則も --graph-height-mobile を参照しない（縦向きのキャンバスは本文の残りの高さ）', () => {
    const users = allCssRules().filter((rule) =>
      [...rule.decls.values()].some((v) => v.includes('--graph-height-mobile')),
    );
    expect(users.map((rule) => rule.selectors.join(', '))).toEqual([]);
  });
});
