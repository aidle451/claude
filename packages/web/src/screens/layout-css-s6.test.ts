// 図の表示の切り替え・重ねる帯・凡例の重ね置きの CSS（Sprint 6。受入条件 S2-3-89）
// 画面仕様: docs/design/ui/graph.md §11.2（重ねる帯・部品の見た目・キーボード）・§11.3（凡例の2つの文を同じ升に重ねる）、mobile.md §16
// jsdom は CSS を当てないので、規則があることを文字列で確かめる（Sprint 5 の layout-css-*.test.ts と同じ方法）。
// 帯の中の並び（図の見方 → 切り替え → 状態の文）は DOM の順なので、画面のテスト App.graph-view.test.tsx・App.mobile-graph-view.test.tsx で見る。
// @media なしの規則はスマホの既定の規則として読み（cssValueOf の 'mobile'）、PC の規則（min-width: 1024px）で上書きしていないことも見る
import { beforeAll, describe, expect, it } from 'vitest';
import { type CssRule, allCssRules, cssValueOf } from '../test/css-rules';

beforeAll(() => {
  allCssRules();
}, 30_000);

/** 空白を除いた値（calc の中の空白の書き方の違いを比べない） */
const squash = (v: string | undefined) => (v ?? '').replace(/\s+/g, '');

/** 両方の配置で同じ値（PC の規則で別の値に上書きしていない） */
function both(selector: string, prop: string): string | undefined {
  const base = cssValueOf(selector, prop, 'mobile');
  const pc = cssValueOf(selector, prop, 'pc');
  if (pc !== undefined && pc !== base) return `${base}（PC は ${pc}）`;
  return base;
}

function rulesWhere(pred: (selector: string, rule: CssRule) => boolean): { rule: CssRule; selector: string }[] {
  return allCssRules().flatMap((rule) =>
    rule.selectors.filter((s) => pred(s, rule)).map((selector) => ({ rule, selector })),
  );
}

describe('重ねる帯（.graph-overlay。graph.md §11.2）（S2-3-89）', () => {
  it('S2-3: .graph-overlay はキャンバスの上いっぱいに重ね（position: absolute・inset 0）、内側と間は --space-2、flex で折り返して左上から並べ、押す操作を通す（pointer-events: none）。重なり順は 1（S2-3-89）', () => {
    expect(both('.graph-overlay', 'position')).toBe('absolute');
    expect(both('.graph-overlay', 'inset')).toMatch(/^(0|var\(--space-0\))$/);
    expect(both('.graph-overlay', 'padding')).toBe('var(--space-2)');
    expect(both('.graph-overlay', 'display')).toBe('flex');
    expect(both('.graph-overlay', 'flex-wrap')).toBe('wrap');
    expect(both('.graph-overlay', 'gap')).toBe('var(--space-2)');
    expect(both('.graph-overlay', 'align-items')).toBe('flex-start');
    expect(both('.graph-overlay', 'align-content')).toBe('flex-start');
    expect(both('.graph-overlay', 'pointer-events')).toBe('none');
    expect(both('.graph-overlay', 'z-index')).toBe('1');
  });

  it('S2-3: 切り替え（.graph-view-switch）は右に寄せ（margin-left: auto）、状態の文（.graph-state）は帯の幅いっぱいの次の行（flex-basis: 100%）（S2-3-89）', () => {
    expect(both('.graph-view-switch', 'margin-left')).toBe('auto');
    expect(both('.graph-state', 'flex-basis')).toBe('100%');
  });

  it('S2-3: 帯の中の押せる物（切り替えの選択肢の label・図の見方の summary・状態のボタン）は pointer-events: auto（S2-3-89）', () => {
    expect(both('.graph-view-switch__option', 'pointer-events')).toBe('auto');
    expect(cssValueOf('.graph-legend-toggle__summary', 'pointer-events', 'mobile')).toBe('auto');
  });

  it('S2-3: 開いた「図の見方」のカードは帯を基準に、上 = --space-2 ＋ --tap-min ＋ --space-1、左 = --space-2、幅 = min(100% − 2 × --space-2, --legend-overlay-max-width)（graph.md §11.2・mobile.md §16.2。提案6）（S2-3-89）', () => {
    expect(cssValueOf('.graph-legend-toggle__card', 'position', 'mobile')).toBe('absolute');
    expect(squash(cssValueOf('.graph-legend-toggle__card', 'top', 'mobile'))).toBe(
      'calc(var(--space-2)+var(--tap-min)+var(--space-1))',
    );
    expect(cssValueOf('.graph-legend-toggle__card', 'left', 'mobile')).toBe('var(--space-2)');
    expect(squash(cssValueOf('.graph-legend-toggle__card', 'width', 'mobile'))).toBe(
      'min(calc(100%-2*var(--space-2)),var(--legend-overlay-max-width))',
    );
  });
});

describe('切り替えの見た目（graph.md §11.2 の「見た目」）（S2-3-89）', () => {
  it('S2-3: 2つの選択肢を1つの枠にまとめる（.graph-view-switch は display: inline-flex）。選択肢の label はタップ領域 --tap-min（S2-3-89）', () => {
    expect(both('.graph-view-switch', 'display')).toBe('inline-flex');
    expect(both('.graph-view-switch__option', 'min-height')).toBe('var(--tap-min)');
    expect(both('.graph-view-switch__option', 'min-width')).toBe('var(--tap-min)');
  });

  it('S2-3: 選ばれているラジオ（:checked）の見た目は背景 --color-primary・文字 --color-text-on-primary・太字（S2-3-89）', () => {
    const hits = rulesWhere((s) => s.includes('graph-view-switch') && s.includes(':checked'));
    expect(hits.length, ':checked の規則').toBeGreaterThan(0);
    const decl = (prop: string) => hits.map((h) => h.rule.decls.get(prop)).find((v) => v !== undefined);
    expect(decl('background') ?? decl('background-color')).toBe('var(--color-primary)');
    expect(decl('color')).toBe('var(--color-text-on-primary)');
    expect(decl('font-weight')).toMatch(/^(var\(--font-weight-bold\)|bold|700)$/);
  });

  it('S2-3: フォーカスは input:focus-visible の時、その label（.graph-view-switch__option）の外側に --color-focus の outline（内側には描かない）（S2-3-89）', () => {
    const hits = rulesWhere((s) => s.includes('graph-view-switch') && s.includes('focus-visible'));
    expect(hits.length, 'focus-visible の規則').toBeGreaterThan(0);
    const onLabel = hits.filter(({ selector }) =>
      selector.replace(/:has\((?:[^()]|\([^()]*\))*\)/g, '').endsWith('.graph-view-switch__option'),
    );
    expect(
      onLabel.map((h) => h.selector),
      'label に付く focus-visible の規則',
    ).not.toEqual([]);
    const outline = onLabel.map((h) => h.rule.decls.get('outline')).find((v) => v !== undefined) ?? '';
    expect(outline).toContain('var(--color-focus)');
    const offset = onLabel.map((h) => h.rule.decls.get('outline-offset')).find((v) => v !== undefined);
    expect(offset).toBe('var(--focus-ring-offset)');
  });

  it('S2-3: ホバーの見た目は @media (hover: hover) の中だけ（指で触った後に色が残らないように。mobile.md §13）（S2-3-89）', () => {
    const hits = rulesWhere((s) => s.includes('graph-view-switch') && s.includes(':hover'));
    expect(hits.length, 'ホバーの規則').toBeGreaterThan(0);
    for (const { rule, selector } of hits) expect(rule.media ?? '', selector).toMatch(/hover:\s*hover/);
  });
});

describe('凡例の2つの文を同じ升に重ねる（.graph-legend__swap。graph.md §11.3）（S2-3-89）', () => {
  it('S2-3: .graph-legend__swap は display: inline-grid で、その子は grid-area: 1 / 1（項目の幅は長い方の文の幅になり、表示で行の数が変わらない）（S2-3-89）', () => {
    expect(both('.graph-legend__swap', 'display')).toBe('inline-grid');
    const children = rulesWhere((s) => /\.graph-legend__swap\s*(>|\s)\s*\S/.test(s));
    const area = children.map((h) => h.rule.decls.get('grid-area')).find((v) => v !== undefined);
    expect(squash(area)).toBe('1/1');
  });

  it('S2-3: 今の表示でない方の文（aria-hidden="true"）は visibility: hidden（読み上げ・ページ内の検索から外し、幅は残す）（S2-3-89）', () => {
    const hidden = rulesWhere((s) => s.includes('graph-legend__swap') && s.includes('aria-hidden'));
    expect(hidden.map((h) => h.rule.decls.get('visibility'))).toContain('hidden');
  });
});
