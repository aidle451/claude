// 詳細シートの高さ（上端の位置）が変わった時のずらし（Sprint 5 サイクル1 のコードレビューの要修正 2・ui-designer の判断）
// 画面仕様: docs/design/ui/graph-style.md §15.6 の「呼ぶ時」の表の最後の行、mobile.md §5.4
// 図で点を押すとシートは「詳細を読み込み中…」の短い高さで開き、詳細が届くと伸びる。伸びた後の見えている所で、選んだ点を入れ直す。
// キャンバスとシートの位置は getBoundingClientRect を差し替え、シートの大きさの変わりは ResizeObserver の偽物から知らせる
import { act, cleanup, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deferred, json, stubMatchMedia } from './test/fake-api';
import { ID, PATH, detailWith, installLoggedInWithGroups } from './test/fixtures';
import { created, latestCy, resetCreated } from './test/cy-registry';
import { findDetailName, openMain } from './test/screen';
import { waitForSheet } from './test/mobile-screen';

vi.mock('./graph/createCy', async () => {
  const m = await import('./test/cy-registry');
  return { createCy: await m.loadFakeCreateCy() };
});

const CANVAS = { top: 100, left: 0, width: 375, height: 517 };
const M = 48;
/** 「詳細を読み込み中…」だけの短いシートの上端（キャンバスの上から 480） */
const SHORT_TOP = CANVAS.top + 480;
/** 詳細が届いて伸びた低いシートの上端（キャンバスの上から 350。mobile.md §4.4 の見込み） */
const LOW_TOP = CANVAS.top + 350;
const sheetRect = { top: SHORT_TOP };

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
    if (this.id === 'detail') {
      const open = this.getAttribute('data-presentation') === 'sheet' && !(this as HTMLElement).hidden;
      return open ? rect(sheetRect.top, 0, CANVAS.width, 812 - 56 - sheetRect.top) : rect(0, 0, 0, 0);
    }
    return rect(0, 0, 0, 0);
  });
}

/** 知らせを手で出す ResizeObserver（キャンバスには知らせない＝図を作り直す理由を作らない） */
const observers: FakeResizeObserver[] = [];
class FakeResizeObserver {
  readonly targets: Element[] = [];
  constructor(readonly callback: ResizeObserverCallback) {
    observers.push(this);
  }
  observe(target: Element) {
    this.targets.push(target);
  }
  unobserve() {}
  disconnect() {
    this.targets.splice(0);
  }
}

/** シート（aside#detail）を見ている ResizeObserver に「大きさが変わった」を知らせる */
function notifySheetResized() {
  act(() => {
    for (const o of observers) {
      const sheet = o.targets.find((t) => t.id === 'detail');
      if (sheet) o.callback([{ target: sheet } as unknown as ResizeObserverEntry], o as unknown as ResizeObserver);
    }
  });
}

beforeEach(() => {
  resetCreated();
  observers.splice(0);
  stubMatchMedia(false);
  sheetRect.top = SHORT_TOP;
  stubGeometry();
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function rendered(id: string) {
  return latestCy().$id(id).renderedPosition();
}

function inFrame(p: { x: number; y: number }): boolean {
  const bottom = Math.min(CANVAS.height, sheetRect.top - CANVAS.top);
  return p.x >= M - 0.5 && p.x <= CANVAS.width - M + 0.5 && p.y >= M - 0.5 && p.y <= bottom - M + 0.5;
}

function placeAt(id: string, x: number, y: number) {
  const cy = latestCy();
  const p = cy.$id(id).position();
  const z = cy.zoom();
  act(() => {
    cy.pan({ x: x - p.x * z, y: y - p.y * z });
  });
}

async function graphReady() {
  await waitFor(() => expect(created.length > 0 && latestCy().$id(ID.sato).length === 1).toBe(true));
}

/** 佐藤 花子の詳細を待たせたまま点を押し、短いシートで開く。届ける関数を返す */
async function openShortSheet() {
  const api = installLoggedInWithGroups();
  const hold = deferred();
  api.on(PATH.detail('sato'), () => hold.promise);
  await openMain();
  await graphReady();
  // 短いシートの枠（48〜432）には入るが、伸びた後の枠（48〜302）には入らない所
  placeAt(ID.sato, 187, 420);
  act(() => {
    latestCy().$id(ID.sato).emit('tap');
  });
  await waitForSheet(true);
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
  // 短い高さで開いた時はもう枠に入っているので、ずらさない
  expect(rendered(ID.sato).y).toBeCloseTo(420, 0);
  return async () => {
    sheetRect.top = LOW_TOP;
    await act(async () => {
      hold.resolve(json(200, detailWith('sato', {})));
    });
    await findDetailName('sato');
  };
}

describe('シートの高さが変わった時のずらし（graph-style.md §15.6 の表の最後の行）', () => {
  it('読み込み中の短いシートで開く → 詳細が届いてシートが伸びる → 選んだ点が伸びた後の枠に入るまでずらす', async () => {
    const arrive = await openShortSheet();
    const zoom = latestCy().zoom();
    const before = created.length;
    await arrive();
    notifySheetResized();
    await waitFor(() => expect(inFrame(rendered(ID.sato)), JSON.stringify(rendered(ID.sato))).toBe(true));
    expect(latestCy().zoom()).toBe(zoom);
    expect(created.length).toBe(before);
  });

  it('開いた後に利用者が図を動かしてから、シートが伸びる → 呼ばない（位置が変わらない）', async () => {
    const arrive = await openShortSheet();
    const cy = latestCy();
    act(() => {
      cy.panBy({ x: 0, y: 4 });
      cy.emit('dragpan');
    });
    const pan = { ...cy.pan() };
    await arrive();
    notifySheetResized();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(cy.pan()).toEqual(pan);
  });

  it('シートの上端が変わらないまま知らせが来た時（中身だけが替わった）→ この行では呼ばない', async () => {
    const arrive = await openShortSheet();
    await arrive();
    notifySheetResized();
    await waitFor(() => expect(inFrame(rendered(ID.sato))).toBe(true));
    // 点を枠の外へ置き直す（利用者の操作のイベントは出さない）。上端が同じままの知らせでは呼ばれない
    placeAt(ID.sato, 187, 420);
    const pan = { ...latestCy().pan() };
    notifySheetResized();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(latestCy().pan()).toEqual(pan);
  });
});
