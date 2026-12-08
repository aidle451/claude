// 同心円のグループの値は、同心円に切り替えた時にだけ作る（Sprint 7 T7-1。graph-style.md §18.5 の (b)）の画面のテスト（PC）。
// 受入条件 T7-1-05（ネットワーク表示のまま図を作る時は groupPositions を呼ばない。同心円に切り替えた時に1回だけ呼び、同じ図の間は呼び直さない。
// 同心円で作った図は作る時に1回で、切り替えでは呼ばない）・T7-1-06（切り替えた後の値が、同心円で作った図と完全に同じ。作り直さなかった
// 小さな大きさの変化の後も、図を作った時の大きさ・縮尺の値）。
// 呼ばれた回数の数え方（tester が決める。T7-1-05）: graph/group-layout の groupPositions を、元の関数をそのまま呼ぶ vi.fn に差し替え、
// 操作の前後の呼ばれた回数の差を数える。図を作る時の回数は StrictMode・effect の回数に左右されうるので、差だけを見る
// キャンバスの大きさは PC 1280 開の見込み 552×450（App.graph-view.test.tsx と同じ）。大きさの変化は偽の ResizeObserver（App.graph-resize.test.tsx と同じ）
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import type cytoscape from 'cytoscape';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { groupPositions } from './graph/group-layout';
import { deferred, json, stubMatchMedia } from './test/fake-api';
import { PATH, installLoggedInWithGroups } from './test/fixtures';
import { created, latestCy, personNodes, resetCreated } from './test/cy-registry';
import { settle } from './test/groups-screen';
import {
  NET_VIEW,
  NET_VIEW_SATO,
  chooseView,
  networkLayoutMismatch,
  ringGuideCount,
  waitForNetworkLayout,
} from './test/graph-view-screen';
import { centerOn, graphPane, openMain, waitForCenter, waitForScreen } from './test/screen';

vi.mock('./graph/createCy', async () => {
  const m = await import('./test/cy-registry');
  return { createCy: await m.loadFakeCreateCy() };
});

// 元の関数をそのまま呼び、呼ばれた回数だけを数える（位置の値は変えない）
vi.mock('./graph/group-layout', async (importOriginal) => {
  const orig = await importOriginal<typeof import('./graph/group-layout')>();
  return { ...orig, groupPositions: vi.fn(orig.groupPositions) };
});

const W = 552;
const H = 450;
let size = { width: W, height: H };

function stubCanvasSize() {
  const cw = Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth')!.get!;
  const ch = Object.getOwnPropertyDescriptor(Element.prototype, 'clientHeight')!.get!;
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (this: Element) {
    return this.classList.contains('graph-canvas') ? size.width : (cw.call(this) as number);
  });
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) {
    return this.classList.contains('graph-canvas') ? size.height : (ch.call(this) as number);
  });
}

/** 偽の ResizeObserver（App.graph-resize.test.tsx と同じ） */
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

beforeEach(() => {
  stubMatchMedia(true);
  resetCreated();
  size = { width: W, height: H };
  stubCanvasSize();
  FakeResizeObserver.instances = [];
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  vi.mocked(groupPositions).mockClear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** groupPositions の呼ばれた回数 */
function groupCalls(): number {
  return vi.mocked(groupPositions).mock.calls.length;
}

function install() {
  const api = installLoggedInWithGroups();
  api.on(PATH.network('self'), json(200, NET_VIEW));
  api.on(PATH.network('sato'), json(200, NET_VIEW_SATO));
  return api;
}

async function openWithGraph() {
  await openMain();
  await waitFor(() => expect(personNodes(latestCy()).length).toBe(NET_VIEW.nodes.length + NET_VIEW.groups.length));
  await settle(30);
}

/** 「自分を中心に戻す」で自分が中心の図を取り直す（同じ中身の応答で図を作り直す） */
async function backToSelf() {
  fireEvent.click(within(graphPane()).getByRole('button', { name: '自分を中心に戻す' }));
  await waitForCenter('self');
}

/** キャンバスの大きさを変えて、止まってから 200ms 後の処理まで進める */
function resizeCanvas(width: number, height: number) {
  size = { width, height };
  vi.useFakeTimers();
  const ro = FakeResizeObserver.instances.find(
    (o) => !o.disconnected && o.targets.some((t) => t.classList.contains('graph-canvas')),
  );
  if (!ro) throw new Error('キャンバスを observe している ResizeObserver がありません');
  act(() => ro.fire());
  act(() => {
    vi.advanceTimersByTime(200);
  });
  vi.useRealTimers();
}

/** 同心円の表示の値: すべての点（人・グループ）の位置・z・グループの labelRoom と、輪の目安の要素（位置・w・h） */
type Snapshot = Map<string, { x: number; y: number; z: unknown; labelRoom: unknown; w: unknown; h: unknown }>;

function snapshot(cy: cytoscape.Core = latestCy()): Snapshot {
  const out: Snapshot = new Map();
  cy.nodes().forEach((n) => {
    const p = n.position();
    out.set(n.id(), {
      x: p.x,
      y: p.y,
      z: n.data('z'),
      labelRoom: n.data('labelRoom'),
      w: n.hasClass('ring-guide') ? n.data('w') : undefined,
      h: n.hasClass('ring-guide') ? n.data('h') : undefined,
    });
  });
  return out;
}

/** 2つの値の食い違い（数は === で比べる。T7-1-06 の「完全に同じ」） */
function differences(got: Snapshot, want: Snapshot): string[] {
  const out: string[] = [];
  const ids = new Set([...got.keys(), ...want.keys()]);
  for (const id of ids) {
    const g = got.get(id);
    const w = want.get(id);
    if (!g || !w) {
      out.push(`${id}: ${g ? 'あるはずの無い点' : '無い点'}`);
      continue;
    }
    for (const k of ['x', 'y', 'z', 'labelRoom', 'w', 'h'] as const)
      if (g[k] !== w[k]) out.push(`${id}.${k}: ${String(g[k])} ≠ ${String(w[k])}`);
  }
  return out;
}

describe('ネットワーク表示のまま作る時は groupPositions を呼ばない（T7-1-05）', () => {
  it('T7-1: 最初の表示をネットワーク表示で作る（読み込み中にネットワークを選ぶ）時は groupPositions を呼ばず、同心円に切り替えた時に1回だけ呼ぶ。何度行き来しても呼び直さない（T7-1-05）', async () => {
    const api = install();
    expect(NET_VIEW.groups.length, '前提: グループのいる図').toBeGreaterThan(0);
    const gate = deferred();
    api.on(PATH.network('self'), () => gate.promise);
    render(createElement(App));
    await waitForScreen('main');
    await waitForCenter('self');
    chooseView('ネットワーク');
    await act(async () => {
      gate.resolve(json(200, NET_VIEW));
    });
    await waitForNetworkLayout(NET_VIEW, W, H);
    await settle(30);
    expect(groupCalls(), 'ネットワーク表示で作った時の groupPositions の回数').toBe(0);
    chooseView('同心円');
    await waitFor(() => expect(ringGuideCount()).toBe(3));
    expect(groupCalls(), '同心円に切り替えた時').toBe(1);
    for (const v of ['ネットワーク', '同心円', 'ネットワーク', '同心円'] as const) {
      chooseView(v);
      await settle(10);
    }
    expect(groupCalls(), '同じ図の間に行き来した後').toBe(1);
  });

  it('T7-1: ネットワーク表示のまま、中心の切り替え・自分に戻す（取り直し）・大きく大きさが変わった時の作り直しでは groupPositions を呼ばない。その後に同心円に切り替えた時に1回だけ呼ぶ（T7-1-05）', async () => {
    install();
    await openWithGraph();
    chooseView('ネットワーク');
    await waitForNetworkLayout(NET_VIEW, W, H);
    const base = groupCalls();
    await centerOn('sato');
    await waitForNetworkLayout(NET_VIEW_SATO, W, H);
    await backToSelf();
    await waitForNetworkLayout(NET_VIEW, W, H);
    await settle(30);
    expect(groupCalls() - base, '中心の切り替えと自分に戻す（ネットワーク表示で作り直す）').toBe(0);
    // 縮尺の差が大きい大きさの変化（PC 1024 開の 398×370）は作り直す（graph-style.md §15.3）
    const before = created.length;
    resizeCanvas(398, 370);
    await waitForNetworkLayout(NET_VIEW, 398, 370);
    expect(created.length, 'Cytoscape.js は作り直さない（要素だけ作り直す）').toBe(before);
    expect(groupCalls() - base, '大きさの変化での作り直し').toBe(0);
    chooseView('同心円');
    await waitFor(() => expect(ringGuideCount()).toBe(3));
    expect(groupCalls() - base, '同心円に切り替えた時').toBe(1);
    chooseView('ネットワーク');
    await settle(10);
    chooseView('同心円');
    await settle(10);
    expect(groupCalls() - base, '同じ図の間に行き来した後').toBe(1);
  });

  it('T7-1: 同心円の表示で作った図は、作る時に呼び、ネットワーク・同心円の切り替えでは呼ばない（T7-1-05）', async () => {
    install();
    await openWithGraph();
    const afterDraw = groupCalls();
    expect(afterDraw, '同心円で作った時に呼ぶ').toBeGreaterThanOrEqual(1);
    for (const v of ['ネットワーク', '同心円', 'ネットワーク', '同心円'] as const) {
      chooseView(v);
      await settle(10);
    }
    expect(ringGuideCount()).toBe(3);
    expect(groupCalls() - afterDraw, '切り替えで呼んだ回数').toBe(0);
  });
});

describe('切り替えた後の同心円の値は、同心円で作った図と完全に同じ（T7-1-06）', () => {
  it('T7-1: ネットワーク表示で作った図（自分に戻して作り直した図）を同心円に切り替えると、すべての点の位置・z・グループの labelRoom と輪の目安が、同じ応答・同じ大きさで同心円のまま作った図と完全に同じ（T7-1-06）', async () => {
    install();
    await openWithGraph();
    const concentric = snapshot();
    expect([...concentric.keys()].filter((id) => id.startsWith('ring-guide'))).toHaveLength(3);
    chooseView('ネットワーク');
    await waitForNetworkLayout(NET_VIEW, W, H);
    await centerOn('sato');
    await waitForNetworkLayout(NET_VIEW_SATO, W, H);
    await backToSelf();
    await waitForNetworkLayout(NET_VIEW, W, H);
    chooseView('同心円');
    await waitFor(() => expect(ringGuideCount()).toBe(3));
    expect(differences(snapshot(), concentric)).toEqual([]);
  });

  it('T7-1: ネットワーク表示で作った後、縮尺の差が小さく作り直さなかった大きさの変化（552×450 → 552×440）の後に切り替えても、図を作った時（552×450）の大きさ・縮尺で作った値と同じ（切り替えた時の大きさで作らない）（T7-1-06）', async () => {
    install();
    await openWithGraph();
    const concentric = snapshot();
    chooseView('ネットワーク');
    await waitForNetworkLayout(NET_VIEW, W, H);
    await centerOn('sato');
    await waitForNetworkLayout(NET_VIEW_SATO, W, H);
    await backToSelf();
    await waitForNetworkLayout(NET_VIEW, W, H);
    resizeCanvas(W, H - 10);
    await settle(10);
    // 前提: 作り直していない（ネットワークの位置は 552×450 に合わせたまま）
    expect(networkLayoutMismatch(NET_VIEW, W, H), '小さな大きさの変化で作り直した').toEqual([]);
    chooseView('同心円');
    await waitFor(() => expect(ringGuideCount()).toBe(3));
    expect(differences(snapshot(), concentric)).toEqual([]);
    // 前提: 552×440 で作った同心円の値は 552×450 の値と違う（違わなければこのテストは見分けられない）
    fireEvent.click(within(graphPane()).getByRole('button', { name: '全体を表示' }));
    await settle(10);
    expect(differences(snapshot(), concentric).length, '552×440 で作り直した値が 552×450 と同じ').toBeGreaterThan(0);
  });

  // テスト設計レビューの要修正1: 比べる相手を「前に同心円で作った図（同じ自分の応答・552×450）」以外にも広げる。
  // 比べる相手の値は別の描画（cleanup して描き直す）で取り、切り替えの側の描画には、その値を作った応答・大きさの同心円の図が一度も無いようにする
  // （前に同心円で作った図の応答・縮尺を使い回す作りを落とす）
  it('T7-1: ネットワーク表示で佐藤を中心にした図を同心円に切り替えると、同心円のまま佐藤を中心にして作った図と完全に同じ（自分が中心の図の値ではない）（T7-1-06）', async () => {
    install();
    // 比べる相手: 同心円のまま佐藤を中心にした図（別の描画）
    await openWithGraph();
    const selfConcentric = snapshot();
    await centerOn('sato');
    await waitFor(() =>
      expect(personNodes(latestCy()).length).toBe(NET_VIEW_SATO.nodes.length + NET_VIEW_SATO.groups.length),
    );
    await waitFor(() => expect(ringGuideCount()).toBe(3));
    await settle(30);
    const satoConcentric = snapshot();
    expect(
      differences(satoConcentric, selfConcentric).length,
      '前提: 佐藤が中心の値は自分が中心の値と違う',
    ).toBeGreaterThan(0);
    cleanup();
    resetCreated();

    // 切り替える側: 同心円で作った図は自分が中心の最初の図だけ。佐藤が中心の図はネットワーク表示で作る
    await openWithGraph();
    chooseView('ネットワーク');
    await waitForNetworkLayout(NET_VIEW, W, H);
    await centerOn('sato');
    await waitForNetworkLayout(NET_VIEW_SATO, W, H);
    await settle(10);
    chooseView('同心円');
    await waitFor(() => expect(ringGuideCount()).toBe(3));
    expect(differences(snapshot(), satoConcentric)).toEqual([]);
  });

  it('T7-1: ネットワーク表示で大きな大きさの変化（552×450 → 398×370）で作り直した後に同心円に切り替えると、398×370 で同心円のまま作った図と完全に同じ（552×450 の縮尺の値ではない）（T7-1-06）', async () => {
    install();
    // 比べる相手: 398×370 で同心円のまま作った図（別の描画）
    size = { width: 398, height: 370 };
    await openWithGraph();
    await waitFor(() => expect(ringGuideCount()).toBe(3));
    const small = snapshot();
    cleanup();
    resetCreated();

    // 切り替える側: 552×450 の同心円で作り、ネットワーク表示にしてから 398×370 に変えて作り直す
    size = { width: W, height: H };
    await openWithGraph();
    const wide = snapshot();
    expect(differences(small, wide).length, '前提: 398×370 の値は 552×450 の値と違う').toBeGreaterThan(0);
    chooseView('ネットワーク');
    await waitForNetworkLayout(NET_VIEW, W, H);
    resizeCanvas(398, 370);
    await waitForNetworkLayout(NET_VIEW, 398, 370);
    await settle(10);
    chooseView('同心円');
    await waitFor(() => expect(ringGuideCount()).toBe(3));
    expect(differences(snapshot(), small)).toEqual([]);
  });

  it('T7-1: 同心円で作った図でも、作り直さなかった小さな大きさの変化の後にネットワークから同心円へ戻すと、図を作った時の値のまま（今の作りと同じ。T7-1-06）', async () => {
    install();
    await openWithGraph();
    const concentric = snapshot();
    resizeCanvas(W, H - 10);
    await settle(10);
    chooseView('ネットワーク');
    await settle(10);
    chooseView('同心円');
    await waitFor(() => expect(ringGuideCount()).toBe(3));
    expect(differences(snapshot(), concentric)).toEqual([]);
  });
});
