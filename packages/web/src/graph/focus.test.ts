// 注目の線の関数のテスト。受入条件 UR3-1-20（focusTarget）・UR3-1-21（applyFocus）・UR3-1-23（startFocusPulse の時計の部分）
// 仕様: docs/design/ui/graph-style.md §11.1・§11.3・§11.4・§11.6。関数の名前・引数・置き場所は仕様の例のとおり packages/web/src/graph/focus.ts:
//   focusTarget({ selectedId, selectedInGraph, centerId }) → string | null
//   applyFocus(cy, focusId) → void（is-focus-edge・is-dim-edge・is-pulse を付け直す）
//   startFocusPulse(cy, { reducedMotion, cycleMs, count }, { set, clear }) → 止める関数
//   focusHint({ focusKind, focusName, isSelf, selected, selectedInGraph, groupDegree }) → 選択中の行の後ろに出す説明（graph.md §8.6 の実装メモ）
//   prefersReducedMotion(win: { matchMedia?: (query: string) => { matches: boolean } }) → boolean
//     動きを減らすかを読む所（graph-style.md §11.3）。matchMedia が無い → true、'(prefers-reduced-motion: reduce)' に一致 → true、
//     一致しない → false。画面は window を渡して使う（形はテスト設計レビュー C1 指摘3 でこのテストが決めた。
//     画面全体から matchMedia を外すと PC・スマホの配置が読めないため、「無い時」はこの関数で確かめる）
//     引数の意味はこのテストで仮に決めた: selected=何かを選んでいるか、selectedInGraph=選んだ点が図にいるか、
//     focusKind・focusName・isSelf=注目の点（選んでいなければ図の中心）の種類・名前・自分か、groupDegree=グループを選んでいる時の groups[].degree
//   focusEdgesGrew(before: ReadonlySet<string>, after: ReadonlySet<string>) → boolean
//     成立のお知らせの「見る」で、同じ注目の点の時に注目の線の id の組が増えたか（after に before に無い id が1つでもあれば true。
//     graph-style.md §11.3・§11.4・§11.6。ユーザー決定 2026-10-29。実装の前なので名前空間から取り出し、無ければ実行時に失敗させる）
// 画面の中での呼び方（注目が変わった時だけ始める・部品を外すと止まる・matchMedia の読み方・静かな取り直し）は App.graph-s3.test.tsx
import cytoscape from 'cytoscape';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GROUP_ID, ID, NETWORK_SELF_GROUPS } from '../test/fixtures';
import { toGraphElements } from './elements';
import * as focusModule from './focus';
import { applyFocus, focusHint, focusTarget, prefersReducedMotion, startFocusPulse } from './focus';
import { toGroupElements } from './group-elements';
import { ringGuideElements } from './layout';
import { graphScale } from './scale';

afterEach(() => {
  vi.useRealTimers();
});

describe('focusTarget（graph-style.md §11.1。UR3-1-20）', () => {
  it('UR3-1: 選んでいない → 中心の id（UR3-1-20）', () => {
    expect(focusTarget({ selectedId: null, selectedInGraph: false, centerId: ID.self })).toBe(ID.self);
  });

  it('UR3-1: 選んだ点が図にいる → その id（ピアでもグループでも）（UR3-1-20）', () => {
    expect(focusTarget({ selectedId: ID.sato, selectedInGraph: true, centerId: ID.self })).toBe(ID.sato);
    expect(focusTarget({ selectedId: GROUP_ID.bousai, selectedInGraph: true, centerId: ID.self })).toBe(
      GROUP_ID.bousai,
    );
  });

  it('UR3-1: 選んだ点が図にいない → 中心の id（UR3-1-20）', () => {
    expect(focusTarget({ selectedId: ID.kimura, selectedInGraph: false, centerId: ID.self })).toBe(ID.self);
  });

  it('UR3-1: 図が無い（中心が null）→ null（UR3-1-20）', () => {
    expect(focusTarget({ selectedId: null, selectedInGraph: false, centerId: null })).toBeNull();
    expect(focusTarget({ selectedId: ID.sato, selectedInGraph: false, centerId: null })).toBeNull();
  });
});

/** つながり・所属・ピアとグループの接続・グループどうしの接続を含む図（自分が中心） */
function buildCy() {
  const scale = graphScale(869, 465);
  const [a, b] = [GROUP_ID.bousai, GROUP_ID.kodomo].sort();
  const network = {
    ...NETWORK_SELF_GROUPS,
    groupConnections: [{ group: GROUP_ID.kodomo, peer: ID.self, strength: 0.5 }],
    groupGroupConnections: [{ source: a!, target: b!, strength: 0.25 }],
  };
  const persons = toGraphElements(network, ID.self, scale);
  const groups = toGroupElements(network as never, persons.nodes, scale, { width: 869, height: 465 });
  const cy = cytoscape({
    headless: true,
    elements: [
      ...ringGuideElements(scale),
      ...persons.nodes,
      ...persons.edges,
      ...groups.nodes,
      ...groups.edges,
    ] as cytoscape.ElementDefinition[],
  });
  return cy;
}

function idsWith(cy: cytoscape.Core, cls: string): string[] {
  return cy
    .edges()
    .filter((e) => e.hasClass(cls))
    .map((e) => e.id())
    .sort();
}

function edgesTouching(cy: cytoscape.Core, nodeId: string): string[] {
  return cy
    .edges()
    .filter((e) => e.data('source') === nodeId || e.data('target') === nodeId)
    .map((e) => e.id())
    .sort();
}

describe('applyFocus（graph-style.md §11.4。UR3-1-21）', () => {
  it('UR3-1: ピア（自分）を注目にする → 自分に着く線（つながり・所属・ピアとグループの接続）がすべて is-focus-edge、ほかの線がすべて is-dim-edge。両方を持つ線は無い（UR3-1-21）', () => {
    const cy = buildCy();
    const data = cy.elements().map((e) => structuredClone(e.data()));
    applyFocus(cy, ID.self);
    const touching = edgesTouching(cy, ID.self);
    // 前提: 3種類の線が含まれている
    expect(cy.edges(`[source = "${ID.self}"], [target = "${ID.self}"]`).filter('[?isMembership]').length).toBe(1);
    expect(cy.edges('[?isGroupConnection]').filter((e) => e.data('target') === ID.self).length).toBe(1);
    expect(idsWith(cy, 'is-focus-edge')).toEqual(touching);
    const rest = cy
      .edges()
      .map((e) => e.id())
      .filter((id) => !touching.includes(id))
      .sort();
    expect(idsWith(cy, 'is-dim-edge')).toEqual(rest);
    expect(cy.edges().filter((e) => e.hasClass('is-focus-edge') && e.hasClass('is-dim-edge')).length).toBe(0);
    // 点（ノード。輪の目安を含む）はどちらも持たない
    expect(cy.nodes().filter((n) => n.hasClass('is-focus-edge') || n.hasClass('is-dim-edge')).length).toBe(0);
    // 要素の data は変わらない（S1-2-21・PG-6-20 のまま）
    expect(cy.elements().map((e) => e.data())).toEqual(data);
    cy.destroy();
  });

  it('UR3-1: グループ（防災テックの会）を注目にする → メンバーへの所属の線とグループどうしの接続の線が is-focus-edge（UR3-1-21）', () => {
    const cy = buildCy();
    applyFocus(cy, GROUP_ID.bousai);
    const focus = idsWith(cy, 'is-focus-edge');
    expect(focus).toEqual(edgesTouching(cy, GROUP_ID.bousai));
    expect(cy.edges('.is-focus-edge[?isMembership]').length).toBe(2);
    expect(cy.edges('.is-focus-edge[?isGroupGroupConnection]').length).toBe(1);
    expect(cy.edges('.is-focus-edge[?isGroupConnection]').length).toBe(0);
    cy.destroy();
  });

  it('UR3-1: 注目を替える → 前の印は残らない（UR3-1-21）', () => {
    const cy = buildCy();
    applyFocus(cy, ID.self);
    applyFocus(cy, ID.sato);
    expect(idsWith(cy, 'is-focus-edge')).toEqual(edgesTouching(cy, ID.sato));
    expect(cy.edges().filter((e) => e.hasClass('is-focus-edge') && e.hasClass('is-dim-edge')).length).toBe(0);
    cy.destroy();
  });

  it('UR3-1: 注目が null・図にいない id → どの線も is-focus-edge・is-dim-edge・is-pulse を持たない（UR3-1-21）', () => {
    const cy = buildCy();
    applyFocus(cy, ID.self);
    cy.edges('.is-focus-edge').addClass('is-pulse');
    applyFocus(cy, null);
    for (const cls of ['is-focus-edge', 'is-dim-edge', 'is-pulse']) expect(idsWith(cy, cls), cls).toEqual([]);
    applyFocus(cy, ID.kimura);
    for (const cls of ['is-focus-edge', 'is-dim-edge']) expect(idsWith(cy, cls), cls).toEqual([]);
    cy.destroy();
  });
});

describe('startFocusPulse（graph-style.md §11.3。UR3-1-23）', () => {
  const OPTS = { reducedMotion: false, cycleMs: 1500, count: 3 };

  function setup() {
    vi.useFakeTimers();
    const cy = buildCy();
    applyFocus(cy, ID.self);
    const timer = { set: setTimeout, clear: clearTimeout } as unknown as Parameters<typeof startFocusPulse>[2];
    return { cy, timer, pulsing: () => idsWith(cy, 'is-pulse'), focus: () => idsWith(cy, 'is-focus-edge') };
  }

  it('UR3-1: 0.75秒で注目の線（だけ）に is-pulse が付き、1.5秒で外れる。これを3回くり返し、4.5秒の後はどれだけ進めても付かない（UR3-1-23）', () => {
    const { cy, timer, pulsing, focus } = setup();
    startFocusPulse(cy, OPTS, timer);
    expect(pulsing()).toEqual([]);
    for (let k = 0; k < 3; k += 1) {
      vi.advanceTimersByTime(749);
      expect(pulsing(), `${k + 1}回目の山の前`).toEqual([]);
      vi.advanceTimersByTime(1);
      expect(pulsing(), `${k + 1}回目の山`).toEqual(focus());
      vi.advanceTimersByTime(750);
      expect(pulsing(), `${k + 1}回目の谷`).toEqual([]);
    }
    vi.advanceTimersByTime(60_000);
    expect(pulsing()).toEqual([]);
    cy.destroy();
  });

  it('UR3-1: 止める関数を呼ぶとすぐ外れ、その後は付かない（UR3-1-23）', () => {
    const { cy, timer, pulsing } = setup();
    const stop = startFocusPulse(cy, OPTS, timer);
    vi.advanceTimersByTime(800);
    expect(pulsing().length).toBeGreaterThan(0);
    stop();
    expect(pulsing()).toEqual([]);
    vi.advanceTimersByTime(10_000);
    expect(pulsing()).toEqual([]);
    cy.destroy();
  });

  it('UR3-1: 動きを減らす設定（reducedMotion true）では一度も付かない。止める関数は返る（UR3-1-23）', () => {
    const { cy, timer, pulsing } = setup();
    const stop = startFocusPulse(cy, { ...OPTS, reducedMotion: true }, timer);
    for (let ms = 0; ms < 6000; ms += 250) {
      vi.advanceTimersByTime(250);
      expect(pulsing()).toEqual([]);
    }
    expect(typeof stop).toBe('function');
    expect(() => stop()).not.toThrow();
    cy.destroy();
  });

  it('UR3-1: 動きは渡した時計（set・clear）で数える（テストで差し替えられる）（UR3-1-23）', () => {
    const { cy } = setup();
    const set = vi.fn(setTimeout);
    const clear = vi.fn(clearTimeout);
    const stop = startFocusPulse(cy, OPTS, { set, clear } as unknown as Parameters<typeof startFocusPulse>[2]);
    expect(set).toHaveBeenCalled();
    stop();
    cy.destroy();
  });
});

describe('prefersReducedMotion（graph-style.md §11.3。UR3-1-23 の「matchMedia が無い時」）', () => {
  it('UR3-1: matchMedia が無い環境 → 動きを減らす（true）。例外にならない（UR3-1-23）', () => {
    expect(prefersReducedMotion({})).toBe(true);
    expect(prefersReducedMotion({ matchMedia: undefined })).toBe(true);
  });

  it('UR3-1: (prefers-reduced-motion: reduce) に一致 → true。問い合わせはその式で行う（UR3-1-23）', () => {
    const matchMedia = vi.fn((query: string) => ({ matches: /prefers-reduced-motion:\s*reduce/.test(query) }));
    expect(prefersReducedMotion({ matchMedia })).toBe(true);
    expect(matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)');
  });

  it('UR3-1: 一致しない → 動きを減らさない（false）（UR3-1-23）', () => {
    const matchMedia = vi.fn(() => ({ matches: false }));
    expect(prefersReducedMotion({ matchMedia })).toBe(false);
    expect(matchMedia).toHaveBeenCalled();
  });
});

describe('focusHint（graph.md §8.6 の選択中の行の説明。UR3-1-24）', () => {
  const hint = focusHint as unknown as (a: {
    focusKind: 'peer' | 'group' | null;
    focusName: string;
    isSelf: boolean;
    selected: boolean;
    selectedInGraph: boolean;
    groupDegree: number | null;
  }) => string;

  it('UR3-1: 選んでいない・中心が自分 →「濃い線は、あなたのつながりです」（UR3-1-24）', () => {
    expect(
      hint({
        focusKind: 'peer',
        focusName: '山田 太郎',
        isSelf: true,
        selected: false,
        selectedInGraph: false,
        groupDegree: null,
      }),
    ).toBe('濃い線は、あなたのつながりです');
  });

  it('UR3-1: 選んでいない・中心が自分以外 →「濃い線は、佐藤 花子さんのつながりです」（選びを外す操作が無いので今の画面ではこの状態にならない。将来の操作のための形として純関数で確かめる。graph.md §8.6・テスト設計レビュー C1 要修正6）（UR3-1-24）', () => {
    expect(
      hint({
        focusKind: 'peer',
        focusName: '佐藤 花子',
        isSelf: false,
        selected: false,
        selectedInGraph: false,
        groupDegree: null,
      }),
    ).toBe('濃い線は、佐藤 花子さんのつながりです');
  });

  it('UR3-1: 選んだ人が図にいる →「濃い線がそのつながりです」を含む。グループなら「接続 N。」も含む（0 も）（UR3-1-24）', () => {
    expect(
      hint({
        focusKind: 'peer',
        focusName: '佐藤 花子',
        isSelf: false,
        selected: true,
        selectedInGraph: true,
        groupDegree: null,
      }),
    ).toContain('濃い線がそのつながりです');
    const g1 = hint({
      focusKind: 'group',
      focusName: '防災テックの会',
      isSelf: false,
      selected: true,
      selectedInGraph: true,
      groupDegree: 1,
    });
    expect(g1).toContain('接続 1。');
    expect(g1).toContain('濃い線がそのつながりです');
    expect(
      hint({
        focusKind: 'group',
        focusName: '防災テックの会',
        isSelf: false,
        selected: true,
        selectedInGraph: true,
        groupDegree: 0,
      }),
    ).toContain('接続 0。');
  });

  it('UR3-1: 中心の人（自分）を選んで図にいる →「濃い線がそのつながりです」を含み、「あなたのつながりです」（選んでいない時の文）ではない（テスト設計レビュー C1 要修正6）（UR3-1-24）', () => {
    const h = hint({
      focusKind: 'peer',
      focusName: '山田 太郎',
      isSelf: true,
      selected: true,
      selectedInGraph: true,
      groupDegree: null,
    });
    expect(h).toContain('濃い線がそのつながりです');
    expect(h).not.toContain('あなたのつながりです');
  });

  it('UR3-1: 選んだ点が図にいない → 説明を足さない（空文字）（デザインレビュー C1 指摘5）（UR3-1-24）', () => {
    expect(
      hint({
        focusKind: 'peer',
        focusName: '山田 太郎',
        isSelf: true,
        selected: true,
        selectedInGraph: false,
        groupDegree: null,
      }),
    ).toBe('');
  });
});

describe('focusEdgesGrew（graph-style.md §11.3・§11.4・§11.6。ユーザー決定 2026-10-29。UR3-1-26 の (2)(3)）', () => {
  type Grew = (before: ReadonlySet<string>, after: ReadonlySet<string>) => boolean;
  function grew(before: string[], after: string[]): boolean {
    const fn = (focusModule as unknown as { focusEdgesGrew?: Grew }).focusEdgesGrew;
    expect(typeof fn, 'focus.ts に focusEdgesGrew が無い').toBe('function');
    return fn!(new Set(before), new Set(after));
  }

  it('UR3-1: 同じ組 → false（UR3-1-26）', () => {
    expect(grew(['x__y', 'm__g__x'], ['m__g__x', 'x__y'])).toBe(false);
  });

  it('UR3-1: 1本増えた → true（UR3-1-26）', () => {
    expect(grew(['x__y'], ['x__y', 'w__x'])).toBe(true);
  });

  it('UR3-1: 1本減っただけ → false（UR3-1-26）', () => {
    expect(grew(['x__y', 'w__x'], ['x__y'])).toBe(false);
  });

  it('UR3-1: 1本増えて1本減った → true（新しい線があるので増えたとみなす）（UR3-1-26）', () => {
    expect(grew(['x__y', 'w__x'], ['x__y', 'gc__g__x'])).toBe(true);
  });

  it('UR3-1: 前が空で後に1本 → true（UR3-1-26）', () => {
    expect(grew([], ['x__y'])).toBe(true);
  });

  it('UR3-1: 両方空 → false（UR3-1-26）', () => {
    expect(grew([], [])).toBe(false);
  });
});
