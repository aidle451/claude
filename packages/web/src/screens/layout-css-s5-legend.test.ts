// スマホの「図の見方」と図の状態の文の重なりの CSS（Sprint 5 サイクル1 のコードレビュー 要修正1 の回帰のテスト）
// 画面仕様: docs/design/ui/mobile.md §4.2（状態の文との重なり）、決定: docs/sprints/reports/sprint-5-C1-ui-legend.md
// jsdom は CSS を当てないので、規則がその場所（スマホ = @media なし か max-width: 1023px、PC = min-width: 1024px）にあるかを文字列で確かめる
//
// Sprint 6 サイクル1 のテスト設計で読み替えた（graph.md §11.2 の「重ねる帯」。S2-3-89）:
//   状態の文を「図の見方」の下から始める作りは、Sprint 5 の「.graph-state の上の内側を --legend-toggle-clearance（60px）にする」から、
//   「図の見方・切り替え・状態の文を重ねる帯（.graph-overlay）に流れで並べ、状態の文は帯の幅いっぱいの次の行にする」に替わった。
//   --legend-toggle-clearance は実装の後に要らなくなり、サイクル2 で ui-designer が tokens.css から消す（T6-4-03）。
//   開いたカードは帯の並びを動かさないように position: absolute にし、帯の中で一番上に描く。.graph-state の内側は --space-2
//   （帯の内側 8 と合わせて今と同じ 16）。帯そのものの規則は layout-css-s6.test.ts
import { beforeAll, describe, expect, it } from 'vitest';
import { allCssRules, cssValueOf } from '../test/css-rules';

beforeAll(() => {
  allCssRules();
}, 30_000);

const MOBILE_ONLY = /max-width:\s*1023px/;

describe('図の状態の文は「図の見方」の下から始める（mobile.md §4.2。Sprint 6 で graph.md §11.2 の重ねる帯に読み替え）', () => {
  it('S2-3: スマホの .graph-state に、上の内側の決め打ち（--legend-toggle-clearance）を使わない（帯の流れで「図の見方」の行の下に回す。S2-3-89 の読み替え）', () => {
    const values = allCssRules()
      .filter((r) => r.selectors.includes('.graph-state'))
      .map((r) => r.decls.get('padding-top') ?? r.decls.get('padding') ?? '')
      .filter((v) => v.includes('legend-toggle-clearance'));
    expect(values).toEqual([]);
  });

  it('S2-3: 開いた「図の見方」のカード（.graph-legend-toggle__card）は、スマホの規則で position: absolute と z-index を持つ（切り替え・状態の文の上に描き、帯の並びを動かさない。graph.md §11.2）（S2-3-89 の読み替え）', () => {
    expect(cssValueOf('.graph-legend-toggle__card', 'position', 'mobile')).toBe('absolute');
    const z = allCssRules()
      .filter(
        (r) =>
          (r.media === null || MOBILE_ONLY.test(r.media)) &&
          r.selectors.some((s) => s.endsWith('.graph-legend-toggle__card')),
      )
      .map((r) => r.decls.get('z-index'))
      .filter((v) => v !== undefined);
    expect(z.length, '.graph-legend-toggle__card の z-index').toBeGreaterThan(0);
  });

  it('S2-3: .graph-state の内側は var(--space-2)（帯の内側 8 と合わせて今と同じ 16）で、PC の規則で上書きしない（graph.md §11.2）（S2-3-89 の読み替え）', () => {
    expect(cssValueOf('.graph-state', 'padding', 'mobile')).toBe('var(--space-2)');
    expect(cssValueOf('.graph-state', 'padding', 'pc')).toBeUndefined();
    expect(cssValueOf('.graph-state', 'padding-top', 'pc')).toBeUndefined();
  });
});
