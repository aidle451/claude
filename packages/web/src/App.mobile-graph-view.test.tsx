// 図の表示の切り替えのスマホの画面のテスト（Sprint 6。S2-3）。受入条件 S2-3-29（詳細シートが開いている時のずらし）・S2-3-80〜S2-3-82 のスマホの部分・
// S2-3-91 の jsdom で確かめられる部分（シートを閉じずに切り替え、シートは開いたまま、下のタブは「つながり」のまま）
// 画面仕様: mobile.md §16（置き場所・シート・図の見方・Tab の順・覚える長さ・確かめ方 §16.5）、graph.md §11.2・§11.3、graph-style.md §15.6・§18.7
// キャンバスとシートの位置は getBoundingClientRect と clientWidth・clientHeight を差し替えて作る（App.mobile-reveal.test.tsx と同じ方法）。
// キャンバスは 375×517（mobile.md §4.4 の見込み）、低いシートの上端はキャンバスの上から 350
import { act, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { json, stubMatchMedia } from './test/fake-api';
import { ID, PATH, installLoggedInWithGroups } from './test/fixtures';
import { latestCy, personNodes, resetCreated } from './test/cy-registry';
import { settle } from './test/groups-screen';
import { networkPositions } from './graph/network-layout';
import { revealPan } from './graph/reveal';
import { graphScale, viewportFor } from './graph/scale';
import { GRAPH_TOKENS } from './graph/tokens';
import {
  NET_VIEW,
  chooseView,
  currentView,
  graphStage,
  ringGuideCount,
  viewRadio,
  viewSwitch,
  waitForNetworkLayout,
} from './test/graph-view-screen';
import { fitToCanvas } from './test/network-geometry';
import { graphPane, openMain, text } from './test/screen';
import {
  bottomTabs,
  clickTab,
  currentTab,
  isSheetOpen,
  queryLegendToggle,
  sheetCloseButton,
  waitForSheet,
  waitForTab,
} from './test/mobile-screen';

vi.mock('./graph/createCy', async () => {
  const m = await import('./test/cy-registry');
  return { createCy: await m.loadFakeCreateCy() };
});

const CANVAS = { top: 100, left: 0, width: 375, height: 517 };
const M = GRAPH_TOKENS.revealMargin;
/** 低いシートの上端（画面の y）。キャンバスの上から 350（mobile.md §4.4 の見込み） */
const LOW_TOP = CANVAS.top + 350;
/** 広いシートで中身が長い時（キャンバスより上まで来る。見えている所が 0 以下で revealPan は null） */
const HIGH_TOP = CANVAS.top - 8;
const sheetRect = { top: LOW_TOP };

function rect(top: number, left: number, width: number, height: number): DOMRect {
  const r = { x: left, y: top, top, left, width, height, right: left + width, bottom: top + height };
  return { ...r, toJSON: () => r } as DOMRect;
}

function stubGeometry() {
  const cw = Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth')!.get!;
  const ch = Object.getOwnPropertyDescriptor(Element.prototype, 'clientHeight')!.get!;
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (this: Element) {
    return this.classList.contains('graph-canvas') ? CANVAS.width : (cw.call(this) as number);
  });
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) {
    return this.classList.contains('graph-canvas') ? CANVAS.height : (ch.call(this) as number);
  });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this.classList.contains('graph-canvas')) return rect(CANVAS.top, CANVAS.left, CANVAS.width, CANVAS.height);
    if (this.id === 'detail' || this.classList.contains('detail-pane')) {
      const open = this.getAttribute('data-presentation') === 'sheet' && !(this as HTMLElement).hidden;
      return open ? rect(sheetRect.top, 0, CANVAS.width, 812 - 56 - sheetRect.top) : rect(0, 0, 0, 0);
    }
    return rect(0, 0, 0, 0);
  });
}

beforeEach(() => {
  resetCreated();
  stubMatchMedia(false);
  sheetRect.top = LOW_TOP;
  stubGeometry();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function install() {
  const api = installLoggedInWithGroups();
  api.on(PATH.network('self'), json(200, NET_VIEW));
  return api;
}

async function openWithGraph() {
  await openMain();
  await waitFor(() => expect(personNodes(latestCy()).length).toBe(NET_VIEW.nodes.length + NET_VIEW.groups.length));
  await settle(30);
}

const VP = viewportFor(CANVAS.width, CANVAS.height, graphScale(CANVAS.width, CANVAS.height));
const FIT = () => fitToCanvas(networkPositions(JSON.parse(JSON.stringify(NET_VIEW))), CANVAS.width, CANVAS.height);

/** ネットワーク表示の最初の表示で、いちばん下に来る点（中心でない人）。シートの下に隠れる点として使う */
function lowestInNetwork(): { id: string; rendered: { x: number; y: number } } {
  const fit = FIT();
  const persons = NET_VIEW.nodes.filter((n) => n.id !== NET_VIEW.center).map((n) => n.id);
  const id = persons.reduce((a, b) => (fit.pos.get(b)!.y > fit.pos.get(a)!.y ? b : a));
  const p = fit.pos.get(id)!;
  return { id, rendered: { x: p.x * VP.zoom + VP.pan.x, y: p.y * VP.zoom + VP.pan.y } };
}

async function tapNode(id: string) {
  act(() => {
    latestCy().$id(id).emit('tap');
  });
}

describe('スマホの切り替えの置き場所（mobile.md §16.1。S2-3-80・S2-3-81）', () => {
  it('S2-3: 切り替えは .graph-stage の中に1つだけあり、下のタブ（nav「画面の切り替え」）の中には無い。ログインした直後は「同心円」（S2-3-80）', async () => {
    install();
    await openWithGraph();
    expect(document.querySelectorAll('[role="radiogroup"][aria-label="図の表示"]')).toHaveLength(1);
    expect(graphStage().contains(viewSwitch())).toBe(true);
    expect(bottomTabs().contains(viewSwitch())).toBe(false);
    expect(within(bottomTabs()).queryAllByRole('radio')).toHaveLength(0);
    expect(viewRadio('同心円').checked).toBe(true);
  });

  it('S2-3: 切り替えても、下のタブの「つながり」の aria-current="page" は変わらない（S2-3-80）', async () => {
    install();
    await openWithGraph();
    expect(currentTab()).toBe('つながり');
    chooseView('ネットワーク');
    await waitForNetworkLayout(NET_VIEW, CANVAS.width, CANVAS.height);
    expect(currentTab()).toBe('つながり');
    chooseView('同心円');
    await waitFor(() => expect(ringGuideCount()).toBe(3));
    expect(currentTab()).toBe('つながり');
  });

  it('S2-3: 重ねる帯（.graph-overlay）の中に「図の見方」→ 切り替え → 状態の文（.graph-state）がこの順で並ぶ（文書の順＝見た目の順＝Tab の順）（S2-3-81・S2-3-89）', async () => {
    install();
    await openWithGraph();
    const overlay = graphStage().querySelector('.graph-overlay');
    expect(overlay, '.graph-overlay').not.toBeNull();
    const legend = queryLegendToggle();
    const state = graphPane().querySelector('.graph-state');
    expect(legend && overlay!.contains(legend)).toBe(true);
    expect(overlay!.contains(viewSwitch())).toBe(true);
    expect(state && overlay!.contains(state)).toBe(true);
    const follows = (a: Node, b: Node) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    expect(follows(legend!, viewSwitch()), '図の見方 → 切り替え').toBe(true);
    expect(follows(viewSwitch(), state!), '切り替え → 状態の文').toBe(true);
  });

  it('S2-3: ほかのタブへ移って「つながり」に戻っても、表示の種類はネットワークのまま（作り直さない。mobile.md §16.4）（S2-3-80）', async () => {
    install();
    await openWithGraph();
    chooseView('ネットワーク');
    await waitForNetworkLayout(NET_VIEW, CANVAS.width, CANVAS.height);
    clickTab('探す・一覧');
    await waitForTab('探す・一覧');
    clickTab('つながり');
    await waitForTab('つながり');
    expect(currentView()).toBe('ネットワーク');
    await waitForNetworkLayout(NET_VIEW, CANVAS.width, CANVAS.height);
  });
});

describe('スマホの凡例のピアグループの補足（graph.md §11.3。S2-3-82）', () => {
  it('S2-3: 「図の見方」の中のピアグループの補足に、同心円の文とネットワークの文の両方があり、今の表示でない方が aria-hidden="true"（S2-3-82）', async () => {
    install();
    await openWithGraph();
    const RING = '四角は輪には数えません（メンバーの近くに置きます）';
    const NET = '四角も、似ている人やメンバーの近くに置きます';
    const note = () => graphPane().querySelector<HTMLElement>('.graph-legend__item--group-note');
    const leaf = (wanted: string) =>
      [...note()!.querySelectorAll<HTMLElement>('*')].find(
        (el) => text(el) === wanted && ![...el.children].some((c) => text(c) === wanted),
      ) ?? null;
    const check = (now: '同心円' | 'ネットワーク') => {
      expect(note(), 'group-note の項目').not.toBeNull();
      const [ring, net] = [leaf(RING), leaf(NET)];
      expect(ring && net, '2つの文').toBeTruthy();
      expect(ring!.closest('[aria-hidden="true"]') !== null).toBe(now !== '同心円');
      expect(net!.closest('[aria-hidden="true"]') !== null).toBe(now !== 'ネットワーク');
    };
    check('同心円');
    chooseView('ネットワーク');
    await waitForNetworkLayout(NET_VIEW, CANVAS.width, CANVAS.height);
    check('ネットワーク');
  });
});

describe('詳細シートが開いている時の切り替え（graph-style.md §15.6・§18.7、mobile.md §16.2・§16.5。S2-3-29・S2-3-91）', () => {
  it('S2-3: シートが低く開いていて、選んだ点がネットワーク表示ではシートの下に来る形で切り替えると、拡大率は viewportFor のまま、位置は viewportFor の位置に revealPan の量を足したもの（viewportFor の位置からずれる）。シートは開いたまま、下のタブは「つながり」のまま（S2-3-29・S2-3-91）', async () => {
    install();
    await openWithGraph();
    const target = lowestInNetwork();
    // 前提: その点はネットワーク表示の最初の表示で、シートより上の枠（上端 − 余白）の外に来る
    expect(target.rendered.y, `${target.id} の画面の y`).toBeGreaterThan(LOW_TOP - CANVAS.top - M);
    await tapNode(target.id);
    await waitForSheet(true);
    await settle(30);
    chooseView('ネットワーク');
    await waitForNetworkLayout(NET_VIEW, CANVAS.width, CANVAS.height);
    await settle(30);
    const visible = { top: 0, left: 0, right: CANVAS.width, bottom: LOW_TOP - CANVAS.top };
    const d = revealPan(target.rendered, { x: VP.pan.x, y: VP.pan.y }, visible, M);
    expect(d, 'revealPan がずらす量を返す形').not.toBeNull();
    expect(d!.dx !== 0 || d!.dy !== 0, 'ずらす量が 0 でない形').toBe(true);
    const cy = latestCy();
    expect(cy.zoom()).toBe(VP.zoom);
    expect(Math.abs(cy.pan().x - (VP.pan.x + d!.dx))).toBeLessThanOrEqual(1e-6);
    expect(Math.abs(cy.pan().y - (VP.pan.y + d!.dy))).toBeLessThanOrEqual(1e-6);
    expect(isSheetOpen()).toBe(true);
    expect(currentTab()).toBe('つながり');
  });

  it('S2-3: シートが閉じている時に切り替えると、選んでいても拡大率・位置とも viewportFor の値（ずらさない）（S2-3-29）', async () => {
    install();
    await openWithGraph();
    const target = lowestInNetwork();
    await tapNode(target.id);
    await waitForSheet(true);
    fireEvent.click(sheetCloseButton());
    await waitForSheet(false);
    const cy = latestCy();
    act(() => {
      cy.zoom(1.6);
      cy.pan({ x: 40, y: -20 });
    });
    chooseView('ネットワーク');
    await waitForNetworkLayout(NET_VIEW, CANVAS.width, CANVAS.height);
    await settle(30);
    expect(cy.zoom()).toBe(VP.zoom);
    expect(cy.pan()).toEqual(VP.pan);
  });

  it('S2-3: 広いシートで見えている所が無い時（revealPan が null）に切り替えると、位置も viewportFor の値（S2-3-29）', async () => {
    install();
    await openWithGraph();
    const target = lowestInNetwork();
    await tapNode(target.id);
    await waitForSheet(true);
    sheetRect.top = HIGH_TOP;
    chooseView('ネットワーク');
    await waitForNetworkLayout(NET_VIEW, CANVAS.width, CANVAS.height);
    await settle(30);
    const visible = { top: 0, left: 0, right: CANVAS.width, bottom: HIGH_TOP - CANVAS.top };
    expect(revealPan(target.rendered, VP.pan, visible, M)).toBeNull();
    expect(latestCy().zoom()).toBe(VP.zoom);
    expect(latestCy().pan()).toEqual(VP.pan);
  });

  it('S2-3: シートが低く開いたまま同心円に戻した時も、まず同心円の最初の表示にしてからずらす（拡大率は viewportFor のまま）（S2-3-29）', async () => {
    install();
    await openWithGraph();
    // 同心円の最初の表示でいちばん下に来る人を選ぶ（同心円に戻した時にずらす量が 0 でない形にする。テスト設計レビュー C1 提案）
    const ringPos = (id: string) => latestCy().$id(id).position();
    const target = {
      id: NET_VIEW.nodes
        .filter((n) => n.id !== NET_VIEW.center)
        .map((n) => n.id)
        .reduce((a, b) => (ringPos(b).y > ringPos(a).y ? b : a)),
    };
    const ring = ringPos(target.id);
    const ringFirst = { x: ring.x * VP.zoom + VP.pan.x, y: ring.y * VP.zoom + VP.pan.y };
    const ringD = revealPan(
      ringFirst,
      VP.pan,
      { top: 0, left: 0, right: CANVAS.width, bottom: LOW_TOP - CANVAS.top },
      M,
    );
    // 前提: その点は同心円の最初の表示でシートより上の枠の外に来て、revealPan のずらす量が 0 でない
    expect(ringD, 'revealPan がずらす量を返す形').not.toBeNull();
    expect(ringD!.dx !== 0 || ringD!.dy !== 0, `${target.id} は同心円でシートより上にいる（ずらす量が 0）`).toBe(true);
    await tapNode(target.id);
    await waitForSheet(true);
    chooseView('ネットワーク');
    await waitForNetworkLayout(NET_VIEW, CANVAS.width, CANVAS.height);
    const cy = latestCy();
    act(() => {
      cy.zoom(2.4);
    });
    chooseView('同心円');
    await waitFor(() => expect(ringGuideCount()).toBe(3));
    await settle(30);
    expect(cy.zoom()).toBe(VP.zoom);
    // 同心円の位置で revealPan を数え直した量だけずれている
    const p = cy.$id(target.id).position();
    const first = { x: p.x * VP.zoom + VP.pan.x, y: p.y * VP.zoom + VP.pan.y };
    const d = revealPan(first, VP.pan, { top: 0, left: 0, right: CANVAS.width, bottom: LOW_TOP - CANVAS.top }, M);
    expect(d, '同心円の位置で revealPan がずらす量を返す').not.toBeNull();
    expect(d!.dx !== 0 || d!.dy !== 0, 'ずらす量が 0 でない（ずらさない実装を見分けられる）').toBe(true);
    expect(Math.abs(cy.pan().x - (VP.pan.x + d!.dx))).toBeLessThanOrEqual(1e-6);
    expect(Math.abs(cy.pan().y - (VP.pan.y + d!.dy))).toBeLessThanOrEqual(1e-6);
    expect(isSheetOpen()).toBe(true);
  });
});

describe('前提（このファイルの差し替え）', () => {
  it('中心はネットワーク表示でも (0, 0) で、viewportFor の位置（キャンバスの真ん中）に来る', async () => {
    install();
    await openWithGraph();
    chooseView('ネットワーク');
    await waitForNetworkLayout(NET_VIEW, CANVAS.width, CANVAS.height);
    expect(latestCy().$id(ID.self).renderedPosition()).toEqual({ x: VP.pan.x, y: VP.pan.y });
  });
});
