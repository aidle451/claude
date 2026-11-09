// キャンバスの大きさの変化（ResizeObserver）と「全体を表示」のテスト。受入条件 T1-5-07 (3)・T1-5-08 (3)、S1-2-22
// 画面仕様: docs/design/ui/graph.md §4・§5（止まってから 200ms 後に1回だけ作り直し、最初の表示に戻す）、graph-style.md §4.4・§9。
// jsdom には ResizeObserver もキャンバスの大きさも無いので、偽の ResizeObserver と clientWidth・clientHeight の差し替えで作る
// （開発 web §9-2・総合レビュー C1 の「ResizeObserver と全体を表示の自動テストが無い」への対応）
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { ERR, deferred, json, stubMatchMedia } from './test/fake-api';
import { ID, NETWORK_SELF, PATH, installLoggedIn } from './test/fixtures';
import { latestCy, personNodes, resetCreated, selectedIds } from './test/cy-registry';
import { overlapsOf, pointsOfCy } from './test/label-boxes';
import { graphPane, graphStatus, selectFromList, text, waitForCenter, waitForScreen } from './test/screen';

vi.mock('./graph/createCy', async () => {
  const m = await import('./test/cy-registry');
  return { createCy: await m.loadFakeCreateCy() };
});

/** 偽の ResizeObserver。observe された要素と、呼ばれた時の処理を控える */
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
  /** 大きさが変わったことを知らせる */
  fire() {
    this.callback([], this as unknown as ResizeObserver);
  }
}

beforeEach(() => {
  stubMatchMedia(true);
  resetCreated();
  FakeResizeObserver.instances = [];
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const FIT_ALL = '全体を表示';

function canvas(): HTMLElement {
  const el = graphPane().querySelector<HTMLElement>('.graph-canvas');
  if (!el) throw new Error('.graph-canvas がありません');
  return el;
}

/** キャンバスの大きさ（clientWidth・clientHeight）を差し替える */
function setCanvasSize(width: number, height: number) {
  const el = canvas();
  Object.defineProperty(el, 'clientWidth', { configurable: true, get: () => width });
  Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => height });
}

/** キャンバスを見ている ResizeObserver */
function canvasObserver(): FakeResizeObserver {
  const ro = FakeResizeObserver.instances.find((o) => !o.disconnected && o.targets.includes(canvas()));
  if (!ro) throw new Error('キャンバスを observe している ResizeObserver がありません');
  return ro;
}

/** 輪の目安 k 周目の幅・高さ（data の w・h） */
function guideSize(k: 1 | 2 | 3): { w: number; h: number } {
  const n = latestCy().$id(`ring-guide-${k}`);
  return { w: Number(n.data('w')), h: Number(n.data('h')) };
}

function hiddenIds(): string[] {
  return personNodes(latestCy())
    .filter((n) => n.hasClass('label-hidden'))
    .map((n) => n.id())
    .sort();
}

async function openMainAndDrawPeople() {
  installLoggedIn();
  render(<App />);
  await waitForScreen('main');
  await waitForCenter('self');
  await waitFor(() => expect(personNodes(latestCy()).length).toBe(NETWORK_SELF.nodes.length));
}

// 期待値は graph-style.md §9 の表（869×465 = PC 1280×800 のキャンバス: 横 1・縦 0.496・拡大率 1、
// 輪の目安は 428×212.3／594×294.7／760×377.0）と、0×0（jsdom）の値（横・縦 0.39、拡大率 1。輪 1 の幅 2×214×0.39 = 166.92）
describe('キャンバスの大きさの変化（graph.md §5・graph-style.md §4.4）', () => {
  it('T1-5: キャンバスを ResizeObserver で見ている（jsdom に ResizeObserver がある時）（T1-5-08 (3)）', async () => {
    await openMainAndDrawPeople();
    expect(canvasObserver().targets).toContain(canvas());
  });

  it('T1-5: 大きさが変わってから 200ms 後に作り直し、新しい大きさの縮尺の輪（横長の楕円）と拡大率・中央の位置になる（T1-5-08 (3)・S1-2-22）', async () => {
    await openMainAndDrawPeople();
    expect(guideSize(1).w).toBeCloseTo(166.92, 1);
    vi.useFakeTimers();
    setCanvasSize(869, 465);
    act(() => canvasObserver().fire());
    act(() => {
      vi.advanceTimersByTime(199);
    });
    // まだ作り直していない（止まってから 200ms 後に1回）
    expect(guideSize(1).w).toBeCloseTo(166.92, 1);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(guideSize(1).w).toBeCloseTo(428, 1);
    expect(guideSize(1).h).toBeCloseTo(212.3, 1);
    expect(guideSize(2).w).toBeCloseTo(594, 1);
    expect(guideSize(2).h).toBeCloseTo(294.7, 1);
    expect(guideSize(3).w).toBeCloseTo(760, 1);
    expect(guideSize(3).h).toBeCloseTo(377.0, 1);
    const cy = latestCy();
    expect(cy.zoom()).toBeCloseTo(1, 9);
    expect(cy.pan().x).toBeCloseTo(869 / 2, 9);
    expect(cy.pan().y).toBeCloseTo(465 / 2, 9);
    // 人の位置も新しい縮尺の楕円の上（hop 1 の1人目は真上 (0, -214×0.496…)）
    const firstHop1 = NETWORK_SELF.nodes.find((n) => n.hop === 1)!.id;
    expect(cy.$id(firstHop1).position('x')).toBeCloseTo(0, 6);
    expect(cy.$id(firstHop1).position('y')).toBeCloseTo(-212.3 / 2, 1);
  });

  it('T1-5: 200ms の間に何度も大きさが変わっても、最後の変化から 200ms 後に1回だけ作り直す（graph.md §5）（T1-5-08 (3)）', async () => {
    await openMainAndDrawPeople();
    vi.useFakeTimers();
    setCanvasSize(869, 465);
    act(() => canvasObserver().fire());
    act(() => {
      vi.advanceTimersByTime(150);
    });
    setCanvasSize(390, 388);
    act(() => canvasObserver().fire());
    act(() => {
      vi.advanceTimersByTime(150);
    });
    // 最初の変化から 300ms・最後の変化から 150ms: まだ作り直していない（869×465 の輪にもなっていない）
    expect(guideSize(1).w).toBeCloseTo(166.92, 1);
    act(() => {
      vi.advanceTimersByTime(50);
    });
    // 最後の大きさ（390×388: 横 0.397・縦 0.395）で作り直す
    expect(guideSize(1).w).toBeCloseTo(2 * 214 * ((179 - 28) / 380), 6);
    expect(guideSize(1).h).toBeCloseTo(2 * 214 * ((178 - 28) / 380), 6);
  });

  // Sprint 4 で読み替え（sprint-4.md の読み替えの表「S1・PG・PG-7 の名前の出方のテスト」。graph-style.md §13）:
  // 2次・3次をまとめて隠す期待をやめ、作り直した後も間引きをやり直して「出ている名前が重ならない・自分の名前が出る」を確かめる
  it('T1-5: 作り直した後の名前の出し分けは新しい大きさで決め直す（869×465・390×388 のどちらでも、自分の名前が出て、出ている名前が重ならない）（T1-5-07 (3) を S2-4 で読み替え）', async () => {
    await openMainAndDrawPeople();
    vi.useFakeTimers();
    for (const [w, h] of [
      [869, 465],
      [390, 388],
    ] as const) {
      setCanvasSize(w, h);
      act(() => canvasObserver().fire());
      act(() => {
        vi.advanceTimersByTime(200);
      });
      expect(hiddenIds()).not.toContain(ID.self);
      expect(overlapsOf(pointsOfCy(latestCy()), latestCy().zoom(), { dots: false })).toEqual([]);
    }
  });

  it('T1-5: 作り直した後も、選んでいる人のノードだけが is-selected を持つ（graph.md §4.1・graph-style.md §9）（T1-5-08 (3)）', async () => {
    await openMainAndDrawPeople();
    await selectFromList('sato');
    await waitFor(() => expect(selectedIds(latestCy())).toEqual([ID.sato]));
    vi.useFakeTimers();
    setCanvasSize(869, 465);
    act(() => canvasObserver().fire());
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(guideSize(1).w).toBeCloseTo(428, 1);
    expect(selectedIds(latestCy())).toEqual([ID.sato]);
  });

  it('T1-5: 拡大・移動した後に大きさが変わると、拡大・移動の状態を捨てて最初の表示に戻す（graph-style.md §4.4）（T1-5-08 (3)）', async () => {
    await openMainAndDrawPeople();
    act(() => {
      latestCy().zoom(2.5);
      latestCy().pan({ x: -300, y: 40 });
    });
    vi.useFakeTimers();
    setCanvasSize(614, 433);
    act(() => canvasObserver().fire());
    act(() => {
      vi.advanceTimersByTime(200);
    });
    // 614×433（PC 1024×768）は拡大率 1
    expect(latestCy().zoom()).toBeCloseTo(1, 9);
    expect(latestCy().pan()).toEqual({ x: 307, y: 216.5 });
  });

  it('T1-5: 画面を離れる（ログアウト）と ResizeObserver を止め、その後に大きさの変化を知らせても例外にならない（T1-5-08 (3)）', async () => {
    await openMainAndDrawPeople();
    const ro = canvasObserver();
    fireEvent.click(
      within(document.querySelector('header') as HTMLElement).getByRole('button', { name: 'ログアウト' }),
    );
    await waitForScreen('login');
    // 画面を外す時の useEffect の後始末（disconnect）は、React が DOM を login に替えた後の別の処理の順番で動く。
    // 替わった瞬間はまだ false のことがあり、すぐに確かめると負荷の高い時だけ失敗した（総合レビュー C3 の提案、約30回に1回）。
    // そのため後始末が終わるまで待ってから確かめる（止めることを確かめる点は変えない）
    await waitFor(() => expect(ro.disconnected).toBe(true));
    vi.useFakeTimers();
    expect(() => {
      ro.fire();
      vi.advanceTimersByTime(500);
    }).not.toThrow();
  });
});

describe('「全体を表示」（graph.md §4・graph-style.md §4.4）', () => {
  it('S1-2: 図が出ていない時（読み込み中・エラー）は「全体を表示」が押せず（disabled）、図が出ると押せる（graph.md §2.1）（S1-2-25）', async () => {
    const api = installLoggedIn();
    const pending = deferred();
    api.on(PATH.network('self'), () => pending.promise);
    render(<App />);
    await waitForScreen('main');
    const fit = within(graphPane()).getByRole('button', { name: FIT_ALL }) as HTMLButtonElement;
    expect(fit.disabled).toBe(true);
    pending.resolve(ERR.dbUnavailable());
    await waitFor(() => expect(text(graphStatus())).toContain('データベースに接続できません'));
    expect((within(graphPane()).getByRole('button', { name: FIT_ALL }) as HTMLButtonElement).disabled).toBe(true);
    api.on(PATH.network('self'), json(200, NETWORK_SELF));
    fireEvent.click(within(graphPane()).getByRole('button', { name: 'もう一度読み込む' }));
    await waitFor(() =>
      expect((within(graphPane()).getByRole('button', { name: FIT_ALL }) as HTMLButtonElement).disabled).toBe(false),
    );
  });

  it('T1-5: 拡大・移動した後に押すと、今のキャンバスの大きさの最初の表示（拡大率・中央の位置）に戻り、名前の出し分けも戻る（T1-5-07 (3)）', async () => {
    await openMainAndDrawPeople();
    vi.useFakeTimers();
    setCanvasSize(869, 465);
    act(() => canvasObserver().fire());
    act(() => {
      vi.advanceTimersByTime(200);
    });
    vi.useRealTimers();
    expect(hiddenIds()).toEqual([]);
    act(() => {
      latestCy().zoom(0.4);
      latestCy().pan({ x: 10, y: 20 });
      latestCy().emit('zoom');
    });
    // Sprint 4 で読み替え（graph-style.md §13.4）: 拡大率 0.5 未満では選んでいる点のほかの名前をすべて隠す
    await waitFor(() => expect(hiddenIds()).toEqual(NETWORK_SELF.nodes.map((n) => n.id).sort()));
    fireEvent.click(within(graphPane()).getByRole('button', { name: FIT_ALL }));
    await waitFor(() => expect(latestCy().zoom()).toBeCloseTo(1, 9));
    expect(latestCy().pan().x).toBeCloseTo(434.5, 9);
    expect(latestCy().pan().y).toBeCloseTo(232.5, 9);
    await waitFor(() => expect(hiddenIds()).toEqual([]));
  });

  it('T1-5: 「全体を表示」は要素を作り直さない（選択の枠・人のノードはそのまま）（graph.md §4）（T1-5-07 (3)）', async () => {
    await openMainAndDrawPeople();
    await selectFromList('sato');
    await waitFor(() => expect(selectedIds(latestCy())).toEqual([ID.sato]));
    // 作り直すと要素が新しくなり、この印が消える（id での比較では作り直しを見分けられないため）
    latestCy().$id(ID.sato).scratch('_testMark', 1);
    act(() => {
      latestCy().zoom(2);
    });
    fireEvent.click(within(graphPane()).getByRole('button', { name: FIT_ALL }));
    await waitFor(() => expect(latestCy().zoom()).toBeCloseTo(1, 9));
    expect(latestCy().$id(ID.sato).scratch('_testMark')).toBe(1);
    expect(selectedIds(latestCy())).toEqual([ID.sato]);
  });
});
