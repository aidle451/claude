// PC の左のペイン「探す・一覧」と、図の大きさが変わった時のテスト。受入条件 FB3-2-20・FB3-2-21・S2-4-22（画面の部分）
// 画面仕様: docs/design/ui/graph.md §9.1・§9.5・§9.8、graph-style.md §15.3、search.md §1.4
// jsdom には ResizeObserver もキャンバスの大きさも無いので、偽の ResizeObserver と clientWidth・clientHeight の差し替えで作る
// （App.graph-resize.test.tsx と同じ作り）
import { act, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { json, stubMatchMedia, stubSwitchableMatchMedia } from './test/fake-api';
import { PATH, installLoggedInWithGroups } from './test/fixtures';
import { created, latestCy, personNodes, resetCreated } from './test/cy-registry';
import { settle } from './test/groups-screen';
import { accessibleName, graphPane, openMain, peopleList } from './test/screen';
import {
  RESULT_A,
  SEARCH,
  keywordInput,
  matchIds,
  peerRows,
  searchCalls,
  searchDetails,
  sideBody,
  sidePane,
  submitSearch,
  waitForResults,
} from './test/search-screen';

import { allCssRules, cssValueOf } from './test/css-rules';

vi.mock('./graph/createCy', async () => {
  const m = await import('./test/cy-registry');
  return { createCy: await m.loadFakeCreateCy() };
});

class FakeResizeObserver {
  static instances: FakeResizeObserver[] = [];
  readonly targets: Element[] = [];
  disconnected = false;
  constructor(readonly callback: ResizeObserverCallback) {
    FakeResizeObserver.instances.push(this);
  }
  observe(target: Element) {
    this.targets.push(target);
  }
  unobserve() {}
  disconnect() {
    this.disconnected = true;
  }
  fire() {
    this.callback([], this as unknown as ResizeObserver);
  }
}

const canvasSize = { width: 552, height: 450 };

/**
 * 画面を出し、図（network の応答）が描かれるまで待つ。openMain は中心の見出しだけを待つので、そのまま拡大すると、
 * 後から届いた network の応答で最初の表示に戻ることがある（開発の報告 sprint-4-C1-dev-web.md §3.6）
 */
async function openMainWithGraph() {
  await openMain();
  await waitFor(() => expect(personNodes(latestCy()).length).toBeGreaterThan(0));
  await settle(50);
}

beforeEach(() => {
  resetCreated();
  FakeResizeObserver.instances = [];
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  canvasSize.width = 552;
  canvasSize.height = 450;
  // キャンバスの大きさは canvasSize から読む（初回の描画から同じ大きさにする）
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('graph-canvas') ? canvasSize.width : 0;
  });
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('graph-canvas') ? canvasSize.height : 0;
  });
});

// 総合レビュー C1 P10: CSS の規則の読み込み（src の CSS をすべて読む。ファイルごとに1回）を、時間の上限のあるテストの外で先に済ませる
// （ほかのファイルと一緒に流した時に、最初に cssValueOf を呼ぶテストが時間切れになっていた）
beforeAll(() => {
  allCssRules();
}, 30_000);

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function canvas(): HTMLElement {
  const el = graphPane().querySelector<HTMLElement>('.graph-canvas');
  if (!el) throw new Error('.graph-canvas がありません');
  return el;
}

function canvasObserver(): FakeResizeObserver {
  const ro = FakeResizeObserver.instances.find((o) => !o.disconnected && o.targets.includes(canvas()));
  if (!ro) throw new Error('キャンバスを observe している ResizeObserver がありません');
  return ro;
}

function guideWidth(k: 1 | 2 | 3): number {
  return Number(latestCy().$id(`ring-guide-${k}`).data('w'));
}

function install() {
  const api = installLoggedInWithGroups();
  api.onPath(SEARCH, json(200, RESULT_A));
  return api;
}

function toggleList() {
  const list = peopleList();
  const sum = list.querySelector('summary')!;
  fireEvent.click(sum);
  // jsdom の <details> が summary の click で開閉しない場合に備え、属性でも替える
  act(() => {
    list.open = !list.open;
    list.dispatchEvent(new Event('toggle'));
  });
}

async function resizeAndWait(width: number, height: number) {
  canvasSize.width = width;
  canvasSize.height = height;
  act(() => canvasObserver().fire());
  await act(async () => {
    await vi.advanceTimersByTimeAsync(250);
  });
}

describe('図の一覧は左のペイン（graph.md §9.1。FB3-2-20）', () => {
  beforeEach(() => stubMatchMedia(true));

  it('FB3-2: PC で図の一覧（details.graph-people）は左のペイン「探す・一覧」の中にあり、グラフのペインには無い。「相手を探す」の後ろ（FB3-2-20）', async () => {
    install();
    await openMain();
    const list = peopleList();
    expect(sidePane().contains(list)).toBe(true);
    expect(graphPane().contains(list)).toBe(false);
    expect(searchDetails().compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('FB3-2: 図を拡大・移動した後に図の一覧を開く・閉じる → createCy は1回のまま・network を呼ばない・拡大率と位置が同じ（FB3-2-20）', async () => {
    const api = install();
    await openMainWithGraph();
    const cy = latestCy();
    const createdBefore = created.length;
    const netBefore = api.callsOf(PATH.network('self')).length;
    act(() => {
      cy.zoom(1.6);
      cy.pan({ x: 40, y: -25 });
    });
    toggleList();
    await settle(300);
    toggleList();
    await settle(300);
    expect(created.length).toBe(createdBefore);
    expect(latestCy()).toBe(cy);
    expect(api.callsOf(PATH.network('self'))).toHaveLength(netBefore);
    expect(cy.zoom()).toBeCloseTo(1.6, 9);
    expect(cy.pan()).toEqual({ x: 40, y: -25 });
  });

  it('FB3-2: 脈打ちの途中で図の一覧を開いても脈打ちが続く（is-pulse の付け外しが続く）（FB3-2-20）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    install();
    await openMain();
    // 最初の山（0.75秒）まで進める
    let pulsed = false;
    for (let t = 0; t < 2_000 && !pulsed; t += 250) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });
      pulsed = latestCy().edges('.is-pulse').length > 0;
    }
    expect(pulsed).toBe(true);
    toggleList();
    // 次の山（1.5秒ごと）にも付く
    let off = false;
    let again = false;
    for (let t = 0; t < 3_000; t += 250) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });
      const on = latestCy().edges('.is-pulse').length > 0;
      if (!on) off = true;
      if (off && on) again = true;
    }
    expect(again).toBe(true);
  });
});

describe('キャンバスの大きさが変わった時（graph-style.md §15.3。FB3-2-20）', () => {
  beforeEach(() => stubMatchMedia(true));

  it('FB3-2: 高さを 22px 変える → 作り直さない（輪の目安の大きさ・拡大率・位置がそのまま。縮尺の差は 0.05 以下）（FB3-2-20）', async () => {
    install();
    await openMain();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const cy = latestCy();
    act(() => {
      cy.zoom(1.4);
      cy.pan({ x: 100, y: 80 });
    });
    await waitFor(() => expect(Number.isFinite(guideWidth(3))).toBe(true));
    const guide = guideWidth(3);
    await resizeAndWait(552, 428);
    expect(guideWidth(3)).toBeCloseTo(guide, 6);
    expect(cy.zoom()).toBeCloseTo(1.4, 9);
  });

  it('FB3-2: 幅を 300px 変える → 作り直す（輪の目安が新しい縮尺になり、拡大率は最初の表示に戻る）（FB3-2-20）', async () => {
    install();
    await openMain();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const cy = latestCy();
    act(() => {
      cy.zoom(1.4);
    });
    await waitFor(() => expect(Number.isFinite(guideWidth(3))).toBe(true));
    const guide = guideWidth(3);
    await resizeAndWait(852, 450);
    expect(guideWidth(3)).not.toBeCloseTo(guide, 1);
    expect(latestCy().zoom()).toBeCloseTo(1, 9);
  });
});

describe('拡大・縮小で名前の出方を決め直しても作り直さない（S2-4-22 の画面の部分）', () => {
  beforeEach(() => stubMatchMedia(true));

  it('S2-4: 拡大率を 2 にして zoom のできごとが起きても、network を呼ばず、Cytoscape.js も点の位置も変わらない。フレームを進めると名前の大きさが 12 ÷ 2 = 6 に当て直される（S2-4-22・S2-4-23）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = install();
    await openMainWithGraph();
    const cy = latestCy();
    const netBefore = api.callsOf(PATH.network('self')).length;
    const positions = cy.nodes().map((n) => ({ ...n.position() }));
    // 前提: 図が描かれている（点の無いまま比べて素通りしないため）
    expect(positions.length).toBeGreaterThan(0);
    act(() => {
      cy.zoom(2);
      cy.emit('zoom');
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
    expect(latestCy()).toBe(cy);
    expect(api.callsOf(PATH.network('self'))).toHaveLength(netBefore);
    expect(cy.nodes().map((n) => ({ ...n.position() }))).toEqual(positions);
    expect(cy.zoom()).toBeCloseTo(2, 9);
    // zoom のできごとから次のフレームで当て直す（偽の時計でフレームを進めた後。graph-style.md §13.2。S2-4-23）
    const person = cy.nodes('[hop]').first();
    expect(Number.parseFloat(String(person.style('font-size')))).toBeCloseTo(6, 6);
  });
});

describe('左のペインをたたむ・開く（search.md §1.4。FB3-2-21）', () => {
  it('FB3-2: 「たたむ」（.side-pane__toggle。aria-expanded="true"・aria-controls="side-body"）→ aria-expanded が false、#side-body に hidden、フォーカスは同じボタン。network を呼ばない（FB3-2-21）', async () => {
    stubMatchMedia(true);
    const api = install();
    await openMain();
    const toggle = sidePane().querySelector<HTMLButtonElement>('.side-pane__toggle');
    expect(toggle).not.toBeNull();
    expect(toggle!.getAttribute('aria-expanded')).toBe('true');
    expect(toggle!.getAttribute('aria-controls')).toBe('side-body');
    expect(text(toggle)).toContain('探す・一覧をたたむ');
    // 読み上げの名前は完全一致で見る（名前の元は隠した文の全文1つ。見える「« たたむ」は aria-hidden。
    // 見える文字と隠した文をつないで「たたむ 探す・一覧を」のようになる崩れを見逃さない。変更レビュー C2 の提案）
    expect(accessibleName(toggle!)).toBe('探す・一覧をたたむ');
    const netBefore = api.callsOf(PATH.network('self')).length;
    toggle!.focus();
    fireEvent.click(toggle!);
    await waitFor(() => expect(toggle!.getAttribute('aria-expanded')).toBe('false'));
    expect(sideBody().hidden).toBe(true);
    expect(document.activeElement).toBe(toggle);
    expect(toggle!.getAttribute('title')).toBe('探す・一覧を開く');
    expect(accessibleName(toggle!)).toBe('探す・一覧を開く');
    await settle();
    expect(api.callsOf(PATH.network('self'))).toHaveLength(netBefore);
  });

  it('FB3-2: たたんで開くと、探した結果・入力・図の match が前と同じに残る。GET /search も network も呼ばない（FB3-2-21）', async () => {
    stubMatchMedia(true);
    const api = install();
    await openMain();
    submitSearch('防災');
    await waitForResults();
    await waitFor(() => expect(matchIds(latestCy()).length).toBeGreaterThan(0));
    const match = matchIds(latestCy());
    const rows = peerRows().map((b) => b.textContent);
    const calls = searchCalls(api).length;
    const netBefore = api.callsOf(PATH.network('self')).length;
    const toggle = sidePane().querySelector<HTMLButtonElement>('.side-pane__toggle')!;
    fireEvent.click(toggle);
    await waitFor(() => expect(sideBody().hidden).toBe(true));
    expect(matchIds(latestCy())).toEqual(match);
    fireEvent.click(sidePane().querySelector<HTMLButtonElement>('.side-pane__toggle')!);
    await waitFor(() => expect(sideBody().hidden).toBe(false));
    expect(keywordInput().value).toBe('防災');
    expect(peerRows().map((b) => b.textContent)).toEqual(rows);
    expect(matchIds(latestCy())).toEqual(match);
    expect(searchCalls(api)).toHaveLength(calls);
    expect(api.callsOf(PATH.network('self'))).toHaveLength(netBefore);
  });

  // 総合レビュー C1 P10（サイクル2 のテスト設計でも、ほかのファイルと一緒に流した時に 6 秒で時間切れになった）: 図が描かれるまで待ってから
  // たたむ（後から届いた network の応答による描き直しと重ならないように）。配置を2回替えて図を2回作り直すので、上限も 15 秒にする
  // （待ち方と上限だけの直しで、確かめる中身は変えていない）
  it(
    'FB3-2: たたんだまま幅を 1023px にする（matchMedia をスマホに）→ 「相手を探す」と図の一覧が出て（#side-body に hidden が無い）、たたむボタンは出ない。1024px に戻す → たたんだ帯に戻る（FB3-2-21）',
    { timeout: 15_000 },
    async () => {
      const mm = stubSwitchableMatchMedia(true);
      install();
      await openMainWithGraph();
      fireEvent.click(sidePane().querySelector<HTMLButtonElement>('.side-pane__toggle')!);
      await waitFor(() => expect(sideBody().hidden).toBe(true));
      act(() => mm.setPc(false));
      await waitFor(() => expect(sideBody().hidden).toBe(false));
      // スマホの配置ではたたむボタンを出さない（要素が無いか、スマホの CSS で display: none。search.md §1.4）
      expect(
        document.querySelector('.side-pane__toggle') === null ||
          cssValueOf('.side-pane__toggle', 'display', 'mobile') === 'none',
      ).toBe(true);
      expect(sideBody().contains(searchDetails())).toBe(true);
      expect(sideBody().contains(peopleList())).toBe(true);
      act(() => mm.setPc(true));
      await waitFor(() => expect(sideBody().hidden).toBe(true));
      const toggle = sidePane().querySelector<HTMLButtonElement>('.side-pane__toggle');
      expect(toggle?.getAttribute('aria-expanded')).toBe('false');
    },
  );

  // サイクル2（総合レビュー C1 P3・サイクル2 デザインレビュー 要修正1。graph.md §2.3。sprint-4.md「Sprint 0〜3 の受入条件の読み替え」）
  it(
    'S2-1: キャンバスの読み上げ名は、たたむ・開くで替わらず、どちらも「…この図より前の「探す・一覧」にある「図の人とピアグループを一覧で選ぶ」からも選べます。」。スマホの配置では「下のタブの「探す・一覧」にある…」（Sprint 5 の読み替え。S4-1-28）（読み替え・FB3-2-21）',
    { timeout: 15_000 },
    async () => {
      const expected =
        'つながりの図。中心はあなた（山田 太郎）。図の人とピアグループ（2個）は、この図より前の「探す・一覧」にある「図の人とピアグループを一覧で選ぶ」からも選べます。';
      const mm = stubSwitchableMatchMedia(true);
      install();
      await openMainWithGraph();
      const label = () => within(graphPane()).getByRole('img').getAttribute('aria-label');
      await waitFor(() => expect(label()).toBe(expected));
      fireEvent.click(sidePane().querySelector<HTMLButtonElement>('.side-pane__toggle')!);
      await waitFor(() => expect(sideBody().hidden).toBe(true));
      expect(label()).toBe(expected);
      fireEvent.click(sidePane().querySelector<HTMLButtonElement>('.side-pane__toggle')!);
      await waitFor(() => expect(sideBody().hidden).toBe(false));
      expect(label()).toBe(expected);
      // スマホの配置になったことを待てるように、たたんでから切り替える（テスト設計レビュー C2 提案。
      // 開いたままだと「hidden が無い」は切り替える前から真で、PC のまま確かめてしまうことがある）。
      // たたんだまま幅をスマホにすると中身が出る（search.md §1.4。FB3-2-21）ので、hidden が外れるのはスマホの配置になった時だけ
      fireEvent.click(sidePane().querySelector<HTMLButtonElement>('.side-pane__toggle')!);
      await waitFor(() => expect(sideBody().hidden).toBe(true));
      expect(label()).toBe(expected);
      act(() => mm.setPc(false));
      await waitFor(() => expect(sideBody().hidden).toBe(false));
      // Sprint 5 の読み替え（sprint-5.md の読み替えの表のキャンバスの読み上げ名の行。S4-1-28 (2)。graph.md §10.5）:
      // スマホでは「下のタブの「探す・一覧」にある…」。PC は今の文のまま
      await waitFor(() =>
        expect(label()).toBe(expected.replace('この図より前の「探す・一覧」', '下のタブの「探す・一覧」')),
      );
      act(() => mm.setPc(true));
      await waitFor(() => expect(label()).toBe(expected));
      act(() => mm.setPc(false));
      // 「探す・一覧」の見出し（領域の名前）が図より前にある（文の言う入口が実際にある）
      const aside = sidePane();
      expect(text(aside)).toContain('探す・一覧');
      expect(aside.compareDocumentPosition(graphPane()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    },
  );

  // Sprint 5 の読み替え: スマホでは「相手を探す」は「探す・一覧」のタブ（mobile.md §6）にあり、幅を 1023px にした時は「つながり」のタブになる
  // （mobile.md §9 の末尾）ので、<summary> は inert のパネルの中になる。たたむボタンはスマホでは消える部品で、行き先は
  // 「出すタブの §3.1 の見出し」（mobile.md §9「PC → スマホのフォーカス」。テスト設計 C1 の疑問 1 の回答）。何も選んでいないので
  // 出すタブはつながりで、行き先は中心の見出し #graph-center-title。「探す・一覧」のタブには替えない
  it('FB3-2: スマホの配置になった時にたたむボタンにフォーカスがあれば、フォーカスはつながりのタブの中心の見出しへ移り、inert の中にも body にも残らない（Sprint 5 の読み替え）（FB3-2-21・S4-1-05）', async () => {
    const mm = stubSwitchableMatchMedia(true);
    install();
    await openMain();
    const toggle = sidePane().querySelector<HTMLButtonElement>('.side-pane__toggle')!;
    toggle.focus();
    expect(document.activeElement).toBe(toggle);
    act(() => mm.setPc(false));
    await waitFor(() => expect(document.querySelector('nav[aria-label="画面の切り替え"]')).not.toBeNull());
    await waitFor(() => expect(document.activeElement?.id).toBe('graph-center-title'));
    expect(document.activeElement?.closest('[inert]')).toBeNull();
    // タブは「探す・一覧」に替えない（出すタブは PaneView だけで決める）
    const current = document.querySelector('nav[aria-label="画面の切り替え"] button[aria-current="page"]');
    expect(text(current)).toMatch(/^つながり/);
  });
});

function text(el: Element | null | undefined): string {
  return (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
}
