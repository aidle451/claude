// 最初の表示の脈打ちと、キャンバスの大きさの知らせ（ResizeObserver）の組み合わせのテスト。
// 受入条件 UR3-1-23（画面の中での始め方・止め方）・UR3-1-30 (1)（最初の表示で3回脈打つ）・UR3-1-22（画面で読んだ動きの長さ）
// 画面仕様: graph-style.md §11.3・§11.4（作り直す時は前の動きを止める）、graph.md §5（止まってから 200ms 後に1回だけ作り直す）
// 総合レビュー C1 要修正1: 本物の ResizeObserver は見始めた直後に必ず1回知らせる。大きさが変わらないその知らせで作り直すと、
// 最初の脈打ちが止まり、注目の点は変わらないので始め直されない。jsdom には ResizeObserver が無く、この流れを通るテストが無かった。
// ここでは「observe の直後に今と同じ大きさで1回知らせる」偽の ResizeObserver と、キャンバスの大きさ（clientWidth・clientHeight）の
// 差し替えで、その流れを作る。作り直しの回数は、自分に着く線が Cytoscape.js に足された回数で数える
import { act, cleanup, waitFor } from '@testing-library/react';
import type cytoscape from 'cytoscape';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubMatchMedia } from './test/fake-api';
import { ID, installLoggedIn } from './test/fixtures';
import { latestCy, resetCreated } from './test/cy-registry';
import { graphPane, openMain } from './test/screen';

/** Cytoscape.js が読んだスタイルの値と単位（pstyle。型の定義に無い） */
type ParsedStyleReader = { pstyle: (name: string) => { value: number; units?: string } };

/** 作った Cytoscape.js ごとの「足された線の id」の記録（作り直しのたびに同じ id が足される） */
const addedEdges = new Map<cytoscape.Core, string[]>();

vi.mock('./graph/createCy', async () => {
  const m = await import('./test/cy-registry');
  const make = await m.loadFakeCreateCy();
  return {
    createCy: (options: Record<string, unknown>) => {
      const cy = make(options);
      const log: string[] = [];
      addedEdges.set(cy, log);
      cy.on('add', 'edge', (evt) => {
        log.push((evt.target as cytoscape.EdgeSingular).id());
      });
      return cy;
    },
  };
});

/** キャンバスの大きさ（テストの中で変える） */
const canvasSize = { width: 0, height: 0 };

/** 偽の ResizeObserver。observe の直後（次の時計の番）に、その時の大きさで1回知らせる（本物と同じ） */
class InitialNotifyResizeObserver {
  static instances: InitialNotifyResizeObserver[] = [];
  readonly targets: Element[] = [];
  disconnected = false;
  constructor(readonly callback: ResizeObserverCallback) {
    InitialNotifyResizeObserver.instances.push(this);
  }
  observe(target: Element) {
    this.targets.push(target);
    setTimeout(() => {
      if (!this.disconnected) this.fire();
    }, 0);
  }
  unobserve() {}
  disconnect() {
    this.disconnected = true;
  }
  /** 今の大きさで知らせる（contentRect も付ける。clientWidth・clientHeight と同じ値） */
  fire() {
    const entries = this.targets.map((target) => {
      const rect = { x: 0, y: 0, top: 0, left: 0, ...canvasSize, right: canvasSize.width, bottom: canvasSize.height };
      return {
        target,
        contentRect: { ...rect, toJSON: () => rect },
        borderBoxSize: [{ inlineSize: canvasSize.width, blockSize: canvasSize.height }],
        contentBoxSize: [{ inlineSize: canvasSize.width, blockSize: canvasSize.height }],
        devicePixelContentBoxSize: [{ inlineSize: canvasSize.width, blockSize: canvasSize.height }],
      };
    });
    this.callback(entries as unknown as ResizeObserverEntry[], this as unknown as ResizeObserver);
  }
}

function isCanvas(el: Element): boolean {
  return el.classList.contains('graph-canvas');
}

/** キャンバス（.graph-canvas）だけ大きさを canvasSize にする。ほかの要素は jsdom のまま */
function stubCanvasSize() {
  const width = Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth')!.get!;
  const height = Object.getOwnPropertyDescriptor(Element.prototype, 'clientHeight')!.get!;
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (this: Element) {
    return isCanvas(this) ? canvasSize.width : (width.call(this) as number);
  });
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) {
    return isCanvas(this) ? canvasSize.height : (height.call(this) as number);
  });
}

function canvasObserver(): InitialNotifyResizeObserver {
  const el = graphPane().querySelector('.graph-canvas');
  const ro = InitialNotifyResizeObserver.instances.find((o) => !o.disconnected && el && o.targets.includes(el));
  if (!ro) throw new Error('キャンバスを observe している ResizeObserver がありません');
  return ro;
}

/** 自分に着く線の id（注目の線。最初の表示の注目は中心の自分） */
function selfEdgeIds(): string[] {
  return latestCy()
    .edges()
    .filter((e) => e.data('source') === ID.self || e.data('target') === ID.self)
    .map((e) => e.id())
    .sort();
}

/** 図を描いた回数（自分に着く線のうち1本が足された回数） */
function drawCount(edgeId: string): number {
  return (addedEdges.get(latestCy()) ?? []).filter((id) => id === edgeId).length;
}

function pulsingIds(): string[] {
  return latestCy()
    .edges('.is-pulse')
    .map((e) => e.id())
    .sort();
}

/** 250ms ずつ ms まで時計を進め、is-pulse が付き始めた回数を数える（付いている線はいつも注目の線だけか確かめる） */
async function countRises(ms: number, focusEdges: string[]): Promise<number> {
  let rises = 0;
  let wasOn = false;
  for (let t = 0; t < ms; t += 250) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    const pulsing = pulsingIds();
    if (pulsing.length > 0) expect(pulsing).toEqual(focusEdges);
    const on = pulsing.length > 0;
    if (on && !wasOn) rises += 1;
    wasOn = on;
  }
  return rises;
}

beforeEach(() => {
  resetCreated();
  addedEdges.clear();
  InitialNotifyResizeObserver.instances = [];
  vi.stubGlobal('ResizeObserver', InitialNotifyResizeObserver);
  stubCanvasSize();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// PC 1280×800 のキャンバス 869×465、スマホ 390×844 のキャンバス 390×388（graph-style.md §9 の表）
const VIEWS = [
  { name: 'PC', isPc: true, width: 869, height: 465 },
  { name: 'スマホ', isPc: false, width: 390, height: 388 },
] as const;

describe('最初の表示の脈打ちと ResizeObserver の最初の知らせ（graph-style.md §11.3。総合レビュー C1 要修正1）', () => {
  for (const view of VIEWS) {
    it(`UR3-1: ${view.name}: 見始めた直後の大きさの変わらない知らせでは作り直さず、最初の表示から 0.75秒で注目の線に is-pulse が付き、3回脈打って止まる（UR3-1-23・UR3-1-30 (1)）`, async () => {
      stubMatchMedia(view.isPc);
      canvasSize.width = view.width;
      canvasSize.height = view.height;
      vi.useFakeTimers({ shouldAdvanceTime: true });
      installLoggedIn();
      await openMain();
      await waitFor(() => expect(selfEdgeIds().length).toBeGreaterThan(0));
      const focusEdges = selfEdgeIds();
      await waitFor(() =>
        expect(
          latestCy()
            .edges('.is-focus-edge')
            .map((e) => e.id())
            .sort(),
        ).toEqual(focusEdges),
      );
      // 偽の ResizeObserver は observe したので、最初の知らせが出ている（出ていなければこのテストの前提が崩れている）
      expect(canvasObserver().targets.length).toBe(1);
      const rises = await countRises(6_000, focusEdges);
      expect(rises).toBe(3);
      // 大きさの変わらない知らせ（と 200ms の待ち）を過ぎても、図は最初の1回しか描いていない（拡大・位置も戻さない）
      expect(drawCount(focusEdges[0]!)).toBe(1);
      // 4.5秒の後は付かない
      expect(await countRises(3_000, focusEdges)).toBe(0);
    });
  }

  it('UR3-1: 最初の表示の後、拡大・移動してから大きさの変わらない知らせが来ても、作り直さず拡大・位置を保つ（graph.md §5。UR3-1-30 (1) の「200ms 後に拡大・位置が戻らない」）', async () => {
    stubMatchMedia(true);
    canvasSize.width = 869;
    canvasSize.height = 465;
    vi.useFakeTimers({ shouldAdvanceTime: true });
    installLoggedIn();
    await openMain();
    await waitFor(() => expect(selfEdgeIds().length).toBeGreaterThan(0));
    const edge = selfEdgeIds()[0]!;
    // 最初の知らせの待ちを確実に越える
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    act(() => {
      latestCy().zoom(2.5);
      latestCy().pan({ x: -300, y: 40 });
    });
    act(() => canvasObserver().fire());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(drawCount(edge)).toBe(1);
    expect(latestCy().zoom()).toBeCloseTo(2.5, 9);
    expect(latestCy().pan()).toEqual({ x: -300, y: 40 });
  });

  it('UR3-1: 脈打つ途中で大きさが変わった知らせが来ると、200ms 後に作り直し、前の動きは止まって始め直さない（注目の点は同じ。graph-style.md §11.4）（UR3-1-23）', async () => {
    stubMatchMedia(true);
    canvasSize.width = 869;
    canvasSize.height = 465;
    vi.useFakeTimers({ shouldAdvanceTime: true });
    installLoggedIn();
    await openMain();
    await waitFor(() => expect(selfEdgeIds().length).toBeGreaterThan(0));
    const focusEdges = selfEdgeIds();
    // 1回目の山に入るまで進める（最初の知らせで止まる実装では、ここで失敗する）
    let pulsed = false;
    for (let t = 0; t < 2_000 && !pulsed; t += 250) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });
      pulsed = pulsingIds().length > 0;
    }
    expect(pulsed).toBe(true);
    // 窓の大きさを変えた（PC 1024×768 のキャンバス 614×433）
    canvasSize.width = 614;
    canvasSize.height = 433;
    act(() => canvasObserver().fire());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    expect(drawCount(focusEdges[0]!)).toBe(2);
    // 作り直した図でも注目の線の印（+2）は付いたまま。脈打ちは止まり、残りの時間にも付かない
    expect(
      latestCy()
        .edges('.is-focus-edge')
        .map((e) => e.id())
        .sort(),
    ).toEqual(focusEdges);
    expect(await countRises(5_000, focusEdges)).toBe(0);
    expect(latestCy().zoom()).toBeCloseTo(1, 9);
  });

  it('UR3-1: 画面の注目の線が読んだ transition-duration は、ちょうど 750ms（UR3-1-22）', async () => {
    stubMatchMedia(true);
    canvasSize.width = 869;
    canvasSize.height = 465;
    installLoggedIn();
    await openMain();
    await waitFor(() => expect(latestCy().edges('.is-focus-edge').length).toBeGreaterThan(0));
    const e = latestCy().edges('.is-focus-edge')[0]!;
    // pstyle（読んだ値と単位）は Cytoscape.js の型に無いので、形を書いて読む
    const p = (e as unknown as ParsedStyleReader).pstyle('transition-duration');
    expect(p.units === 's' ? p.value * 1000 : p.value).toBe(750);
  });
});
