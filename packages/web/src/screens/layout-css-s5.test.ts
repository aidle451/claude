// Sprint 5 のスマホの CSS の照らし合わせ。受入条件 S4-1-21・S4-1-22・S4-1-27・S4-1-28・S4-1-29（CSS の部分）
// 画面仕様: docs/design/ui/mobile.md §3.3（隠し方・重なり順）・§4.3（選択中の行は2行の高さ）・§5.2（シートは height を決めず max-height だけ。動きを付けない）・
//          §5.5（scroll-margin-top を使わない）・§14、detail-pane.md §10.2
// jsdom は CSS を当てないので、規則が「スマホの配置（@media なし か max-width: 1023px）」にあるかを文字列で確かめる。
// シートの「低い」「広い」は data-sheet="low|high" の印で書き分ける（mobile.md §5.2・§14）。まとめて見る確かめと、印ごとに組で見る確かめの両方を置く
import { beforeAll, describe, expect, it } from 'vitest';
import { type CssRule, allCssRules, cssValueOf } from '../test/css-rules';

beforeAll(() => {
  allCssRules();
}, 30_000);

const PC = /min-width:\s*1024px/;

function isMobileRule(r: CssRule): boolean {
  return r.media === null || /max-width:\s*1023px/.test(r.media);
}

/** スマホの規則のうち、セレクタのどれかが pred に当たるもの */
function mobileRules(pred: (selector: string) => boolean): CssRule[] {
  return allCssRules().filter((r) => isMobileRule(r) && !(r.media && PC.test(r.media)) && r.selectors.some(pred));
}

const isSheet = (s: string) =>
  /\.detail-pane\[data-presentation=["']?sheet["']?\]|#detail\[data-presentation=["']?sheet["']?\]/.test(s);

describe('詳細シートの高さ（mobile.md §5.2。Sprint 2 の会の申し送り (1)。S4-1-21）', () => {
  it('S4-1: スマホの規則で、シート（.detail-pane[data-presentation="sheet"]）の max-height に、低い時の var(--sheet-low-max-height) と広い時の var(--sheet-max-height) の両方がある（S4-1-21）', () => {
    const values = mobileRules(isSheet)
      .map((r) => r.decls.get('max-height'))
      .filter((v) => v !== undefined);
    expect(values).toContain('var(--sheet-low-max-height)');
    expect(values).toContain('var(--sheet-max-height)');
  });

  // mobile.md §5.2・§14 で書き分けが data-sheet の印に決まった（テスト設計 C1 の疑問 2 の回答）。低い・広いとトークンの組を確かめ、取り違えを落とす
  for (const [mark, token, other] of [
    ['low', 'var(--sheet-low-max-height)', 'var(--sheet-max-height)'],
    ['high', 'var(--sheet-max-height)', 'var(--sheet-low-max-height)'],
  ] as const) {
    it(`S4-1: シートで data-sheet="${mark}" の規則の max-height は ${token}（${other} ではない）（S4-1-21）`, () => {
      const hasMark = (s: string) => isSheet(s) && new RegExp(`\\[data-sheet=["']?${mark}["']?\\]`).test(s);
      const values = mobileRules(hasMark)
        .map((r) => r.decls.get('max-height'))
        .filter((v) => v !== undefined);
      expect(values, `data-sheet="${mark}" のシートの max-height の規則が無い`).toContain(token);
      expect(values).not.toContain(other);
    });
  }

  it('S4-1: シートの規則に height（固定の高さ）を書かない（auto は許す）。min-height の 100vh も無い（S4-1-21）', () => {
    for (const r of mobileRules(isSheet)) {
      const h = r.decls.get('height');
      expect(h === undefined || h === 'auto', `${r.selectors.join(', ')} の height: ${h}`).toBe(true);
      const mh = r.decls.get('min-height');
      expect(
        mh === undefined || !/100vh|--detail-min-height-mobile/.test(mh),
        `${r.selectors.join(', ')} の min-height`,
      ).toBe(true);
    }
  });

  it('S4-1: スマホの規則の .detail-pane に min-height: var(--detail-min-height-mobile)（100vh）が無い（S4-1-21）', () => {
    const v = cssValueOf('.detail-pane', 'min-height', 'mobile');
    expect(v === undefined || !/--detail-min-height-mobile|100vh/.test(v), `min-height: ${v}`).toBe(true);
  });

  it('S4-1: シートの規則に動き（transition・animation）を付けない（M5。S4-1-29）', () => {
    for (const r of mobileRules(isSheet)) {
      expect(r.decls.get('transition'), r.selectors.join(', ')).toBeUndefined();
      expect(r.decls.get('animation'), r.selectors.join(', ')).toBeUndefined();
    }
  });

  it('S4-1: シートの重なり順は var(--z-sheet)（mobile.md §3.3 の表）（S4-1-21）', () => {
    const z = mobileRules(isSheet)
      .map((r) => r.decls.get('z-index'))
      .filter((v) => v !== undefined);
    expect(z).toContain('var(--z-sheet)');
  });
});

describe('見出しへ送らない（mobile.md §5.5。Sprint 2 の会の申し送り (2)。S4-1-22）', () => {
  it('S4-1: スマホの規則の #detail-title に scroll-margin-top が無い（S4-1-22）', () => {
    expect(cssValueOf('#detail-title', 'scroll-margin-top', 'mobile')).toBeUndefined();
  });
});

describe('パネルの隠し方と重なり順（mobile.md §3.3。S4-1-20・S4-1-27）', () => {
  it('S4-1: data-active="false" のパネルは visibility: hidden（display: none にしない）（S4-1-20）', () => {
    const rules = mobileRules((s) => /\[data-active=["']?false["']?\]/.test(s));
    expect(rules.length, '[data-active="false"] の規則が無い').toBeGreaterThan(0);
    expect(rules.map((r) => r.decls.get('visibility'))).toContain('hidden');
    for (const r of rules) expect(r.decls.get('display'), r.selectors.join(', ')).not.toBe('none');
  });

  it('S4-1: 詳細の panel の見せ方（お知らせ・作る）の重なり順は var(--z-tab-panel-over)（自分のパネルより上。設計レビュー C1 の要修正 2）（S4-1-27）', () => {
    const z = mobileRules((s) => /data-presentation=["']?panel["']?/.test(s))
      .map((r) => r.decls.get('z-index'))
      .filter((v) => v !== undefined);
    expect(z).toContain('var(--z-tab-panel-over)');
  });
});

describe('選択中の行の高さ（mobile.md §4.3。S4-1-28 (1)）', () => {
  it('S4-1: スマホの規則の .graph-selection は height: calc(var(--font-size-md) * var(--line-height-body) * 2)（2行に固定。文が替わってもキャンバスの高さが変わらない）（S4-1-28）', () => {
    expect(cssValueOf('.graph-selection', 'height', 'mobile')).toBe(
      'calc(var(--font-size-md) * var(--line-height-body) * 2)',
    );
  });
});
