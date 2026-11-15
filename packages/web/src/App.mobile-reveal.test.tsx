// 詳細シートに隠れた点を見える所へずらす（呼ぶ時）のテスト（Sprint 5）。受入条件 S4-1-26 (2)(3)・T5-2-20（詳細シートから承認した時）
// 画面仕様: docs/design/ui/graph-style.md §15.6（「呼ぶ時」の表・「ずらせなかった」の印）、mobile.md §5.4・§10
// キャンバスとシートの位置は getBoundingClientRect を差し替えて作る（S4-1-26 (2) の「キャンバスとシートの位置を測る関数を差し替える」）。
// キャンバスの大きさ（clientWidth・clientHeight）も 375×517（mobile.md §4.4 の見込み）にして、縮尺のある図を描かせる。
// 「利用者が図を動かした」は Cytoscape.js が利用者の操作で出すイベント（dragpan）で作る。プログラムからの cy.pan() は利用者の操作とみなさない
// 確かめ方: ずらした量そのものは純関数（graph/reveal.test.ts）で確かめたので、ここでは「呼ばれたか」を、点がずらした後に枠に入ったか・
// pan が変わらないかで見る。枠は見えている所（キャンバスのうちシートより上）を 48（--graph-reveal-margin）だけ内側に縮めた所
import { act, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { json, stubMatchMedia } from './test/fake-api';
import {
  ID,
  NETWORK_SELF_GROUPS,
  PATH,
  PATH3,
  REQUEST_AT,
  REQUEST_ID,
  connectionRequestBody,
  detailWith,
  installLoggedInWithGroups,
} from './test/fixtures';
import { created, latestCy, resetCreated } from './test/cy-registry';
import { findConnectButton } from './test/connect-screen';
import { findDetailName, graphPane, openMain } from './test/screen';
import {
  isSheetOpen,
  makeSheetBodyOverflow,
  sheetCloseButton,
  sheetSizeButton,
  waitForSheet,
} from './test/mobile-screen';

vi.mock('./graph/createCy', async () => {
  const m = await import('./test/cy-registry');
  return { createCy: await m.loadFakeCreateCy() };
});

const CANVAS = { top: 100, left: 0, width: 375, height: 517 };
const M = 48;
/** シートの上端（画面の y）。低いシートは本文の上から 350 の見込み（mobile.md §4.4）をキャンバスの上から 350 にした */
const LOW_TOP = CANVAS.top + 350;
/** 広いシートで中身が長い時（キャンバスより上まで来る） */
const HIGH_TOP = CANVAS.top - 8;
const sheetRect = { top: LOW_TOP };

const restore: { list: (() => void)[] } = { list: [] };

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
  for (const r of restore.list.splice(0)) r();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** キャンバスの左上を 0 にした、点の画面での位置 */
function rendered(id: string) {
  return latestCy().$id(id).renderedPosition();
}

/** 見えている所（キャンバスの座標）。シートが開いていればその上端まで */
function visibleNow() {
  return { top: 0, left: 0, right: CANVAS.width, bottom: Math.min(CANVAS.height, sheetRect.top - CANVAS.top) };
}

function inFrame(p: { x: number; y: number }, v = visibleNow()): boolean {
  return p.x >= v.left + M - 0.5 && p.x <= v.right - M + 0.5 && p.y >= v.top + M - 0.5 && p.y <= v.bottom - M + 0.5;
}

/** 点 id を、キャンバスの座標の (x, y) に来るように pan を置く（拡大率は変えない。利用者の操作のイベントは出さない） */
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

async function tapNode(id: string) {
  act(() => {
    latestCy().$id(id).emit('tap');
  });
}

function install() {
  return installLoggedInWithGroups();
}

describe('シートに隠れた点を見える所へずらす: 呼ぶ時（graph-style.md §15.6。S4-1-26 (2)(3)）', () => {
  it('S4-1: シートの下に隠れる所の点を選んでシートが低く開く → 選んだ点が枠に入るまでずらす。拡大率は変わらず、図を作り直さない（S4-1-26 (2)(3)）', async () => {
    install();
    await openMain();
    await graphReady();
    const zoom = latestCy().zoom();
    const createdBefore = created.length;
    placeAt(ID.sato, 187, 450);
    await tapNode(ID.sato);
    await waitForSheet(true);
    await findDetailName('sato');
    await waitFor(() => expect(inFrame(rendered(ID.sato)), JSON.stringify(rendered(ID.sato))).toBe(true));
    expect(latestCy().zoom()).toBe(zoom);
    expect(created.length).toBe(createdBefore);
  });

  it('S4-1: 選んだ点と中心がどちらも入る大きさなら、中心（自分）も枠に入れる（真ん中には寄せない）（S4-1-26 (2)）', async () => {
    install();
    await openMain();
    await graphReady();
    // 1次の鈴木 一郎を選ぶ。中心（自分）をシートの下に置く
    const cy = latestCy();
    const dy = cy.$id(ID.suzuki).renderedPosition().y - cy.$id(ID.self).renderedPosition().y;
    placeAt(ID.self, 187, 420);
    await tapNode(ID.suzuki);
    await waitForSheet(true);
    await waitFor(() => expect(inFrame(rendered(ID.suzuki))).toBe(true));
    // 2点を囲む箱が枠（高さ 254）に入る大きさの時だけ、中心も入る。前提（鈴木 一郎は1次の先頭で中心の真上、dy≈-83）を先に確かめる
    expect(Math.abs(dy), `前提が崩れた: 鈴木 一郎と中心の縦の差 ${dy} が枠の高さを超える`).toBeLessThanOrEqual(
      350 - 2 * M,
    );
    expect(inFrame(rendered(ID.self)), '中心（自分）が枠に入っていない').toBe(true);
  });

  it('S4-1: シートが開いたまま別の点を選ぶ → その点が枠に入るまでずらす（S4-1-26 (2)）', async () => {
    install();
    await openMain();
    await graphReady();
    await tapNode(ID.sato);
    await waitForSheet(true);
    placeAt(ID.takahashi, 187, 480);
    await tapNode(ID.takahashi);
    await findDetailName('takahashi');
    await waitFor(() => expect(inFrame(rendered(ID.takahashi))).toBe(true));
  });

  it('S4-1: ずらした後（null でない）に閉じる → 位置が変わらない（前の位置に戻さない）（S4-1-26 (2)）', async () => {
    install();
    await openMain();
    await graphReady();
    placeAt(ID.sato, 187, 450);
    await tapNode(ID.sato);
    await waitFor(() => expect(inFrame(rendered(ID.sato))).toBe(true));
    const pan = { ...latestCy().pan() };
    fireEvent.click(sheetCloseButton());
    await waitForSheet(false);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(latestCy().pan()).toEqual(pan);
  });

  describe('広いシートでずらせない時（null）', () => {
    /** 低く開いて選び、広げて（見えている所が無い）null にする。その時の pan を返す */
    async function openHighWithNull() {
      makeSheetBodyOverflow(true, restore);
      install();
      await openMain();
      await graphReady();
      await tapNode(ID.sato);
      await waitForSheet(true);
      await waitFor(() => expect(text(sheetSizeButton())).toBe('広げる'));
      // 広いシートは見えている所が 0 以下（キャンバスより上まで来る）
      sheetRect.top = HIGH_TOP;
      // 選んだ点を、広い時にも低い時にも隠れる所へ置いてから広げる
      placeAt(ID.sato, 187, 450);
      const pan = { ...latestCy().pan() };
      fireEvent.click(sheetSizeButton()!);
      await waitFor(() => expect(text(sheetSizeButton())).toBe('縮める'));
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30));
      });
      // null なのでずらさない（点をキャンバスの外へ動かさない）
      expect(latestCy().pan()).toEqual(pan);
      return pan;
    }

    it('S4-1: 広いシートで null → 「縮める」で呼ばれて点が入る（S4-1-26 (2)）', async () => {
      await openHighWithNull();
      sheetRect.top = LOW_TOP;
      fireEvent.click(sheetSizeButton()!);
      await waitFor(() => expect(text(sheetSizeButton())).toBe('広げる'));
      await waitFor(() => expect(inFrame(rendered(ID.sato))).toBe(true));
    });

    it('S4-1: null の後に図を動かさずに閉じる → キャンバス全体を見えている所として呼ぶ（点が入る）（S4-1-26 (2)）', async () => {
      await openHighWithNull();
      // キャンバスの外（下）へ置いてから閉じる
      placeAt(ID.sato, 187, 600);
      fireEvent.click(sheetCloseButton());
      await waitForSheet(false);
      const whole = { top: 0, left: 0, right: CANVAS.width, bottom: CANVAS.height };
      await waitFor(() => expect(inFrame(rendered(ID.sato), whole), JSON.stringify(rendered(ID.sato))).toBe(true));
    });

    it('S4-1: null の後に利用者が図を動かしてから閉じる → 呼ばない（位置が変わらない）（S4-1-26 (2)）', async () => {
      await openHighWithNull();
      const cy = latestCy();
      act(() => {
        cy.panBy({ x: 0, y: 160 });
        cy.emit('dragpan');
      });
      const pan = { ...cy.pan() };
      fireEvent.click(sheetCloseButton());
      await waitForSheet(false);
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30));
      });
      expect(cy.pan()).toEqual(pan);
    });
  });

  it('S4-1: シートが開いたまま「全体を表示」→ 取り直しの後の位置で呼ぶ（選んだ点が枠に入る）（S4-1-26 (2)）', async () => {
    // テスト設計レビュー C1 の要修正 2: 高橋 四郎は3次に1人だけで、全体を表示した位置ではキャンバスの上の方（y≈110）にあり、
    // 低いシート（見えている所 0〜350）の枠にもともと入ってしまう。シートの上端をキャンバスの上から 120 にして
    // （中身の長い低いシートの形。見えている所の高さ 120 は 2×48 より大きいのでずらせる。枠の y は 48〜72）、
    // 全体を表示した位置のままなら枠の外になる形を作る
    sheetRect.top = CANVAS.top + 120;
    install();
    await openMain();
    await graphReady();
    // 前提: 最初の表示（全体を表示と同じ、図全体を収めた位置）では、高橋 四郎はこの枠の外（呼ばなければ枠の外になる）
    const whole = rendered(ID.takahashi);
    expect(inFrame(whole), `前提が崩れた: 全体を表示した位置で高橋 四郎がもう枠の中 ${JSON.stringify(whole)}`).toBe(
      false,
    );
    await tapNode(ID.takahashi);
    await waitForSheet(true);
    await waitFor(() => expect(inFrame(rendered(ID.takahashi))).toBe(true));
    // 利用者の操作で図を動かしておく（「全体を表示」は利用者の操作の後でも呼ぶ。graph-style.md §15.6 の「呼ぶ時」の表）
    act(() => {
      latestCy().panBy({ x: 0, y: 200 });
      latestCy().emit('dragpan');
    });
    fireEvent.click(within(graphPane()).getByRole('button', { name: '全体を表示' }));
    await waitFor(() => expect(inFrame(rendered(ID.takahashi)), JSON.stringify(rendered(ID.takahashi))).toBe(true));
    expect(isSheetOpen(), '「全体を表示」でシートは閉じない').toBe(true);
  });
});

describe('詳細シートから承認した時（mobile.md §10・connections.md §10.2。T5-2-20）', () => {
  /** 佐藤 花子が1次になり、自分との線ができた図 */
  const [a, b] = [ID.self, ID.sato].sort() as [string, string];
  const NET_SATO_CONNECTED = {
    ...NETWORK_SELF_GROUPS,
    nodes: NETWORK_SELF_GROUPS.nodes.map((n) => (n.id === ID.sato ? { ...n, hop: 1 } : n)),
    edges: [...NETWORK_SELF_GROUPS.edges, { source: a, target: b, strength: 0.5 }],
  };

  function installIncoming() {
    const api = install();
    api.on(
      PATH.detail('sato'),
      json(
        200,
        detailWith('sato', {
          pendingRequest: { id: REQUEST_ID.fromSato, direction: 'incoming', message: '', createdAt: REQUEST_AT },
        }),
      ),
    );
    api.on(
      PATH3.accept(REQUEST_ID.fromSato),
      json(200, connectionRequestBody(REQUEST_ID.fromSato, 'sato', 'self', 'accepted')),
    );
    return api;
  }

  it('T5-2: 低いシートから承認 → 取り直しの後に、選んだ点（承認した相手）と中心（自分）が見えている所に入る（中心がシートに隠れていた時もずらす）（T5-2-20）', async () => {
    // 中身が長い低いシート: 見えている所をキャンバスの上から 220 までにして、取り直しの後の最初の表示（中心はキャンバスの真ん中 258）で
    // 中心がシートに隠れる形にする（ずらさないと中心が枠に入らない。mobile.md §4.4 の「中心の点はシートの上端の下に隠れる」）
    sheetRect.top = CANVAS.top + 220;
    const api = installIncoming();
    await openMain();
    await graphReady();
    await tapNode(ID.sato);
    await findDetailName('sato');
    api.on(PATH.network('self'), json(200, NET_SATO_CONNECTED));
    fireEvent.click(await findConnectButton('承認する'));
    await waitFor(() => expect(latestCy().$id(`${a}__${b}`).length).toBe(1));
    await waitFor(() => expect(inFrame(rendered(ID.sato))).toBe(true));
    expect(inFrame(rendered(ID.self)), '中心（自分）が見えている所に入っていない').toBe(true);
  });

  it('T5-2: 詳細シートから承認した時（図が見えている）は、その場で3回脈打つ（T5-2-20）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = installIncoming();
    await openMain();
    await graphReady();
    // 最初の表示の脈打ちを終わらせる
    for (let t = 0; t < 5_000; t += 250) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });
    }
    await tapNode(ID.sato);
    await findDetailName('sato');
    for (let t = 0; t < 5_000; t += 250) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });
    }
    api.on(PATH.network('self'), json(200, NET_SATO_CONNECTED));
    fireEvent.click(await findConnectButton('承認する'));
    await waitFor(() => expect(latestCy().$id(`${a}__${b}`).length).toBe(1));
    let n = 0;
    let was = false;
    for (let t = 0; t < 6_000; t += 250) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });
      const on = latestCy().edges('.is-pulse').length > 0;
      if (on && !was) n += 1;
      was = on;
    }
    expect(n).toBe(3);
  });
});

function text(el: Element | null | undefined): string {
  return (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
}
