// 図の表示の切り替え（同心円・ネットワーク）の画面のテスト（PC。Sprint 6。S2-3）。
// 受入条件 S2-3-20〜S2-3-28・S2-3-29（PC の部分）・S2-3-30・S2-3-80〜S2-3-84（スマホの部分は App.mobile-graph-view.test.tsx、
// シードの位置・z・合わせ方は App.graph-view-seed.test.tsx）
// 画面仕様: graph.md §11（切り替えの部品・凡例・読み上げ名・Tab の順・状態ごと）、graph-style.md §18.1（切り替えは作り直さない）・§18.3〜§18.7、
// network.md §13.5（引き継ぐもの・替わるもの）
// キャンバスの大きさは PC 1280 開の見込み 552×450 に差し替える（clientWidth・clientHeight。App.mobile-reveal.test.tsx と同じ方法）。
// 矢印キーでの選び直しは jsdom がラジオの標準の動きを持たないので E2E（e2e/network-view.spec.ts）で確かめる
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type cytoscape from 'cytoscape';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { ERR, deferred, json, stubMatchMedia } from './test/fake-api';
import {
  ID,
  ME,
  NAME,
  PATH,
  PATH2,
  PATH3,
  REQUEST_ID,
  connectionRequestBody,
  installLoggedInWithGroups,
  noticeId,
  noticeList,
  requestNotice,
  summary,
} from './test/fixtures';
import { created, latestCy, personNodes, resetCreated, selectedIds } from './test/cy-registry';
import { findNotice } from './test/connect-screen';
import { openNotices, settle } from './test/groups-screen';
import {
  NET_VIEW,
  NET_VIEW_AFTER,
  NET_VIEW_SATO,
  type ViewName,
  chooseView,
  currentView,
  graphStage,
  networkLayoutMismatch,
  positionsOfCy,
  ringGuideCount,
  viewRadio,
  viewSwitch,
  waitForNetworkLayout,
} from './test/graph-view-screen';
import { networkPositions } from './graph/network-layout';
import { viewportFor, graphScale } from './graph/scale';
import { expectedNetworkZ } from './test/network-geometry';
import {
  accessibleName,
  centerOn,
  detailPane,
  findDetailName,
  graphPane,
  graphStatus,
  openMain,
  selectFromList,
  text,
  waitForCenter,
  waitForScreen,
} from './test/screen';
import {
  RESULT_A,
  SEARCH,
  matchIds,
  peerRow,
  searchCalls,
  searchQuery,
  sideText,
  submitSearch,
  waitForResults,
} from './test/search-screen';

vi.mock('./graph/createCy', async () => {
  const m = await import('./test/cy-registry');
  return { createCy: await m.loadFakeCreateCy() };
});

const W = 552;
const H = 450;

function stubCanvasSize() {
  const cw = Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth')!.get!;
  const ch = Object.getOwnPropertyDescriptor(Element.prototype, 'clientHeight')!.get!;
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (this: Element) {
    return this.classList.contains('graph-canvas') ? W : (cw.call(this) as number);
  });
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) {
    return this.classList.contains('graph-canvas') ? H : (ch.call(this) as number);
  });
}

beforeEach(() => {
  stubMatchMedia(true);
  resetCreated();
  stubCanvasSize();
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
  api.on(PATH.network('sato'), json(200, NET_VIEW_SATO));
  api.onPath(SEARCH, json(200, RESULT_A));
  return api;
}

async function openWithGraph() {
  await openMain();
  await waitFor(() => expect(personNodes(latestCy()).length).toBe(NET_VIEW.nodes.length + NET_VIEW.groups.length));
  await settle(30);
}

function canvasLabel(): string {
  return graphPane().querySelector('.graph-canvas')?.getAttribute('aria-label') ?? '';
}

/** 要素の data のうち、位置から作る値（z・labelRoom）を除いたもの（S2-3-23） */
function dataSnapshot(cy: cytoscape.Core): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  cy.elements()
    .filter((e) => !e.hasClass('ring-guide'))
    .forEach((e) => {
      const { z: _z, labelRoom: _room, ...rest } = e.data() as Record<string, unknown>;
      out[e.id()] = rest;
    });
  return out;
}

/** 名前の間引き（label-hidden・label-above）を除いたクラス（選択・候補・注目の線などは切り替えで変えない。graph-style.md §18.1） */
function classSnapshot(cy: cytoscape.Core): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  cy.elements()
    .filter((e) => !e.hasClass('ring-guide'))
    .forEach((e) => {
      out[e.id()] = e
        .classes()
        .filter((c) => c !== 'label-hidden' && c !== 'label-above' && c !== 'is-pulse')
        .sort();
    });
  return out;
}

function legendItemsOf(): HTMLElement[] {
  return [...graphPane().querySelectorAll<HTMLElement>('ul.graph-legend > li')];
}

/** 文を持ついちばん内側の要素 */
function leafWithText(root: Element, wanted: string): HTMLElement | null {
  const all = [...root.querySelectorAll<HTMLElement>('*')].filter((el) => text(el) === wanted);
  return all.find((el) => ![...el.children].some((c) => text(c) === wanted)) ?? null;
}

function hiddenFromReading(el: Element): boolean {
  return el.closest('[aria-hidden="true"]') !== null;
}

const RING_TEXT = '輪: 中心の人に近い順に 1次・2次・3次（1次＝直接のつながり）';
const NEAR_TEXT = '近さ: 似ている度の高い人ほど近く・色: 濃い順に1次〜3次';
const NET_LABEL_HEAD = 'つながりの図（ネットワーク表示。似ている度の高い人ほど近くに置いています）。';

describe('切り替えの部品とログインした直後（graph.md §11.2。S2-3-20・S2-3-80）', () => {
  it('S2-3: 切り替えは .graph-stage の中に1つだけある role="radiogroup"（名前「図の表示」）で、ラジオ「同心円」「ネットワーク」の2つ。ログインした直後は「同心円」が選ばれている（checked）（S2-3-80・S2-3-20）', async () => {
    install();
    await openWithGraph();
    expect(screen.getAllByRole('radiogroup', { name: '図の表示' })).toHaveLength(1);
    expect(graphStage().contains(viewSwitch())).toBe(true);
    const radios = within(viewSwitch()).getAllByRole('radio');
    expect(radios.map((r) => accessibleName(r))).toEqual(['同心円', 'ネットワーク']);
    expect(viewRadio('同心円').checked).toBe(true);
    expect(viewRadio('ネットワーク').checked).toBe(false);
    expect(ringGuideCount()).toBe(3);
  });

  it('S2-3: 「ネットワーク」を選ぶとネットワーク表示（配置の関数の位置・輪の目安なし）、「同心円」を選ぶと元の位置に戻り輪の目安が出る。今どちらかがラジオの checked で分かる（S2-3-20・S2-3-22）', async () => {
    install();
    await openWithGraph();
    const ring = positionsOfCy();
    chooseView('ネットワーク');
    await waitForNetworkLayout(NET_VIEW, W, H);
    expect(currentView()).toBe('ネットワーク');
    expect(ringGuideCount()).toBe(0);
    // 中心以外の点（人とグループ）はどれも同心円の位置から動いている（一部だけ動かす誤りを見つける）
    const net = positionsOfCy();
    const unmoved = [...ring].filter(
      ([id, p]) => id !== ID.self && Math.hypot(p.x - net.get(id)!.x, p.y - net.get(id)!.y) <= 0.01,
    );
    expect(unmoved.map(([id]) => id)).toEqual([]);
    chooseView('同心円');
    await waitFor(() => expect(ringGuideCount()).toBe(3));
    expect(currentView()).toBe('同心円');
    expect(positionsOfCy()).toEqual(ring);
  });

  it('S2-3: 切り替えの前後で、GET /peers/{id}/network も GET /search も呼ばない（往復しても要求の数が増えない）（S2-3-21）', async () => {
    const api = install();
    await openWithGraph();
    submitSearch();
    await waitForResults();
    const net = api.callsOf(PATH.network('self')).length;
    const search = api.callsOfPath(SEARCH).length;
    const all = api.calls.length;
    for (const v of ['ネットワーク', '同心円', 'ネットワーク'] as ViewName[]) {
      chooseView(v);
      await settle(20);
    }
    expect(api.callsOf(PATH.network('self'))).toHaveLength(net);
    expect(api.callsOfPath(SEARCH)).toHaveLength(search);
    expect(api.calls.length - all, '切り替えの間に増えた要求').toBe(0);
  });
});

describe('切り替えは作り直さず、位置・z・輪の目安・名前の間引きだけを替える（graph-style.md §18.1・§18.5。S2-3-22〜S2-3-23・S2-3-84）', () => {
  it('S2-3: 切り替えても、各点・各線の data のうち z と labelRoom を除くもの（hop・大きさ・太さ・isCenter・isSelf・isGroup など）と、名前の間引きを除くクラスは変わらない（S2-3-23）', async () => {
    install();
    await openWithGraph();
    const cy = latestCy();
    const data = dataSnapshot(cy);
    const classes = classSnapshot(cy);
    chooseView('ネットワーク');
    await waitForNetworkLayout(NET_VIEW, W, H);
    expect(dataSnapshot(latestCy())).toEqual(data);
    expect(classSnapshot(latestCy())).toEqual(classes);
    chooseView('同心円');
    await waitFor(() => expect(ringGuideCount()).toBe(3));
    expect(dataSnapshot(latestCy())).toEqual(data);
  });

  it('S2-3: ネットワーク表示では .ring-guide が 0、グループの labelRoom がすべて false。切り替えで createCy の呼ばれた回数が増えない（作り直さない）（S2-3-84）', async () => {
    install();
    await openWithGraph();
    const cy = latestCy();
    const before = created.length;
    chooseView('ネットワーク');
    await waitForNetworkLayout(NET_VIEW, W, H);
    expect(latestCy()).toBe(cy);
    expect(created.length).toBe(before);
    expect(ringGuideCount()).toBe(0);
    const groups = cy.nodes().filter((n) => n.data('isGroup') === true);
    expect(groups.length).toBe(NET_VIEW.groups.length);
    expect(groups.map((n) => n.data('labelRoom'))).toEqual(groups.map(() => false));
    chooseView('同心円');
    await waitFor(() => expect(ringGuideCount()).toBe(3));
    expect(created.length).toBe(before);
  });

  it('S2-3: 注目の線の脈打ちの途中に切り替えても、is-pulse の付け外しが続く（切り替えで止めない）（S2-3-84）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    install();
    await openWithGraph();
    // 最初の表示で注目の線（中心の線）が脈打ち始めるまで進める
    let started = false;
    for (let t = 0; t < 2_000 && !started; t += 125) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(125);
      });
      started = latestCy().edges('.is-pulse').length > 0;
    }
    expect(started, '最初の表示で脈打ち始めない').toBe(true);
    chooseView('ネットワーク');
    await waitForNetworkLayout(NET_VIEW, W, H);
    const seen = { on: false, off: false };
    for (let t = 0; t < 2_500; t += 125) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(125);
      });
      if (latestCy().edges('.is-pulse').length > 0) seen.on = true;
      else if (seen.on) seen.off = true;
    }
    expect(seen, '切り替えの後に is-pulse が付き、外れる').toEqual({ on: true, off: true });
  });
});

describe('切り替えで引き継ぐもの（network.md §13.5。S2-3-24・S2-3-25）', () => {
  it('S2-3: 図の人を選んで詳細が出ている時に切り替えると、同じ点が選択中（is-selected）のままで、詳細はそのまま（GET /peers/{id} を呼び直さない）（S2-3-24）', async () => {
    const api = install();
    await openWithGraph();
    await selectFromList('suzuki');
    await findDetailName('suzuki');
    await waitFor(() => expect(selectedIds(latestCy())).toEqual([ID.suzuki]));
    const detailCalls = api.callsOf(PATH.detail('suzuki')).length;
    chooseView('ネットワーク');
    await waitForNetworkLayout(NET_VIEW, W, H);
    expect(selectedIds(latestCy())).toEqual([ID.suzuki]);
    expect(latestCy().$id(ID.suzuki).hasClass('label-hidden')).toBe(false);
    expect(within(detailPane()).getByRole('heading', { level: 3, name: new RegExp(NAME.suzuki) })).toBeTruthy();
    chooseView('同心円');
    await waitFor(() => expect(ringGuideCount()).toBe(3));
    expect(selectedIds(latestCy())).toEqual([ID.suzuki]);
    expect(api.callsOf(PATH.detail('suzuki'))).toHaveLength(detailCalls);
  });

  it('S2-3: ピアグループを選んでいる時も、切り替えの後に同じ四角が選択中で、詳細（GET /peer-groups/{id}）を呼び直さない（S2-3-24）', async () => {
    const api = install();
    await openWithGraph();
    const group = NET_VIEW.groups[0]!;
    act(() => {
      latestCy().$id(group.id).emit('tap');
    });
    await within(detailPane()).findByRole('heading', { level: 3, name: new RegExp(group.name) });
    const calls = api.callsOf(PATH2.group(group.id)).length;
    chooseView('ネットワーク');
    await waitForNetworkLayout(NET_VIEW, W, H);
    expect(selectedIds(latestCy())).toEqual([group.id]);
    expect(api.callsOf(PATH2.group(group.id))).toHaveLength(calls);
  });

  it('S2-3: 図に入っていない人（探した結果の木村 五郎）を選んでいる時に切り替えても、詳細はそのまま（S2-3-24）', async () => {
    const api = install();
    await openWithGraph();
    submitSearch();
    await waitForResults();
    fireEvent.click(peerRow('kimura'));
    await findDetailName('kimura');
    const calls = api.callsOf(PATH.detail('kimura')).length;
    chooseView('ネットワーク');
    await waitForNetworkLayout(NET_VIEW, W, H);
    await settle(20);
    expect(within(detailPane()).getByRole('heading', { level: 3, name: new RegExp(NAME.kimura) })).toBeTruthy();
    expect(api.callsOf(PATH.detail('kimura'))).toHaveLength(calls);
  });

  it('S2-3: 探した結果がある時に切り替えると、黄の輪（match）は切り替える前と同じ点（ピアとピアグループ）に付き、一覧も変わらない（S2-3-25）', async () => {
    install();
    await openWithGraph();
    submitSearch();
    await waitForResults();
    await waitFor(() => expect(matchIds(latestCy()).length).toBeGreaterThan(0));
    const before = matchIds(latestCy());
    const list = sideText();
    chooseView('ネットワーク');
    await waitForNetworkLayout(NET_VIEW, W, H);
    expect(matchIds(latestCy())).toEqual(before);
    expect(sideText()).toBe(list);
    chooseView('同心円');
    await waitFor(() => expect(ringGuideCount()).toBe(3));
    expect(matchIds(latestCy())).toEqual(before);
  });
});

describe('表示はそのまま、新しい応答の配置で描く（network.md §13.5。S2-3-26〜S2-3-28）', () => {
  it('S2-3: ネットワーク表示のまま「この人のつながりを見る」で中心を替えると、表示はネットワークのまま、新しい応答の配置で描かれ、新しい中心が (0, 0)（S2-3-26）', async () => {
    install();
    await openWithGraph();
    chooseView('ネットワーク');
    await waitForNetworkLayout(NET_VIEW, W, H);
    await centerOn('sato');
    await waitForNetworkLayout(NET_VIEW_SATO, W, H);
    expect(currentView()).toBe('ネットワーク');
    expect(ringGuideCount()).toBe(0);
    expect(latestCy().$id(ID.sato).position()).toEqual({ x: 0, y: 0 });
  });

  it('S2-3: ネットワーク表示のまま、お知らせで承認した後の図の取り直しをすると、表示はネットワークのまま、新しい応答の配置で描かれる（S2-3-27）', async () => {
    const api = install();
    api.on(
      PATH2.notifications,
      json(
        200,
        noticeList([
          requestNotice(
            1,
            'connection_request',
            'sato',
            { id: REQUEST_ID.fromSato, status: 'pending', message: '' },
            false,
          ),
        ]),
      ),
    );
    api.on(
      PATH3.accept(REQUEST_ID.fromSato),
      json(200, connectionRequestBody(REQUEST_ID.fromSato, 'sato', 'self', 'accepted')),
    );
    api.on(PATH.me, json(200, { ...ME, unreadNotificationCount: 0 }));
    await openWithGraph();
    chooseView('ネットワーク');
    await waitForNetworkLayout(NET_VIEW, W, H);
    api.on(PATH.network('self'), json(200, NET_VIEW_AFTER));
    const before = api.callsOf(PATH.network('self')).length;
    await openNotices();
    fireEvent.click(within(await findNotice(noticeId(1))).getByRole('button', { name: '承認する' }));
    await waitFor(() => expect(api.callsOf(PATH.network('self')).length).toBeGreaterThan(before));
    await waitForNetworkLayout(NET_VIEW_AFTER, W, H);
    expect(currentView()).toBe('ネットワーク');
    expect(ringGuideCount()).toBe(0);
  });

  it('S2-3: 探した結果がある時にネットワーク表示のまま、お知らせで承認すると、最後の条件で GET /search を1回呼び直し（ADR 0011 決定 13 は今までどおり）、表示はネットワークのまま新しい応答の配置で描かれる（S2-3-27）', async () => {
    const api = install();
    api.on(
      PATH2.notifications,
      json(
        200,
        noticeList([
          requestNotice(
            1,
            'connection_request',
            'sato',
            { id: REQUEST_ID.fromSato, status: 'pending', message: '' },
            false,
          ),
        ]),
      ),
    );
    api.on(
      PATH3.accept(REQUEST_ID.fromSato),
      json(200, connectionRequestBody(REQUEST_ID.fromSato, 'sato', 'self', 'accepted')),
    );
    api.on(PATH.me, json(200, { ...ME, unreadNotificationCount: 0 }));
    await openWithGraph();
    submitSearch('防災');
    await waitForResults();
    chooseView('ネットワーク');
    await waitForNetworkLayout(NET_VIEW, W, H);
    api.on(PATH.network('self'), json(200, NET_VIEW_AFTER));
    const before = searchCalls(api).length;
    await openNotices();
    fireEvent.click(within(await findNotice(noticeId(1))).getByRole('button', { name: '承認する' }));
    await waitFor(() => expect(searchCalls(api)).toHaveLength(before + 1));
    expect(searchQuery(searchCalls(api)[before]!).q).toEqual(['防災']);
    await waitForNetworkLayout(NET_VIEW_AFTER, W, H);
    await settle(100);
    expect(searchCalls(api)).toHaveLength(before + 1);
    expect(currentView()).toBe('ネットワーク');
    expect(ringGuideCount()).toBe(0);
  });

  it('S2-3: 図の読み込み中に「ネットワーク」を選ぶと、応答が届いた時にネットワーク表示で描かれる（切り替えは読み込み中も押せる）（S2-3-28）', async () => {
    const api = install();
    const gate = deferred();
    api.on(PATH.network('self'), () => gate.promise);
    render(createElement(App));
    await waitForScreen('main');
    await waitForCenter('self');
    expect(viewRadio('ネットワーク').disabled).toBe(false);
    chooseView('ネットワーク');
    expect(currentView()).toBe('ネットワーク');
    await act(async () => {
      gate.resolve(json(200, NET_VIEW));
    });
    await waitForNetworkLayout(NET_VIEW, W, H);
    expect(ringGuideCount()).toBe(0);
  });

  it('S2-3: 図の読み込みの失敗の間に「ネットワーク」を選び、「もう一度読み込む」で届いた時はネットワーク表示で描かれる（S2-3-28）', async () => {
    const api = install();
    api.on(PATH.network('self'), () => ERR.dbUnavailable());
    render(createElement(App));
    await waitForScreen('main');
    await waitFor(() => expect(text(graphStatus())).toContain('データベースに接続できません'));
    chooseView('ネットワーク');
    api.on(PATH.network('self'), json(200, NET_VIEW));
    fireEvent.click(within(graphPane()).getByRole('button', { name: 'もう一度読み込む' }));
    await waitForNetworkLayout(NET_VIEW, W, H);
    expect(currentView()).toBe('ネットワーク');
  });

  it('S2-3: ネットワーク表示で中心を替える読み込み中に「同心円」に戻すと、届いた時は同心円で描かれる（S2-3-28）', async () => {
    const api = install();
    await openWithGraph();
    chooseView('ネットワーク');
    await waitForNetworkLayout(NET_VIEW, W, H);
    const gate = deferred();
    api.on(PATH.network('sato'), () => gate.promise);
    await selectFromList('sato');
    await findDetailName('sato');
    fireEvent.click(await within(detailPane()).findByRole('button', { name: 'この人のつながりを見る' }));
    await waitForCenter('sato');
    chooseView('同心円');
    await act(async () => {
      gate.resolve(json(200, NET_VIEW_SATO));
    });
    await waitFor(() => expect(latestCy().$id(ID.sato).position()).toEqual({ x: 0, y: 0 }));
    await waitFor(() => expect(ringGuideCount()).toBe(3));
    expect(networkLayoutMismatch(NET_VIEW_SATO, W, H)).not.toEqual([]);
  });
});

describe('切り替えるたびに最初の表示（graph-style.md §18.1・§18.3。S2-3-29 の PC の部分）', () => {
  it('S2-3: 拡大・ずらした後に切り替えると、その表示の最初の表示（viewportFor の拡大率と位置）になり、戻しても拡大を引き継がない（PC はシートが無いのでずらさない）（S2-3-29）', async () => {
    install();
    await openWithGraph();
    const vp = viewportFor(W, H, graphScale(W, H));
    const cy = latestCy();
    act(() => {
      cy.zoom(1.7);
      cy.pan({ x: 12, y: -34 });
    });
    chooseView('ネットワーク');
    await waitForNetworkLayout(NET_VIEW, W, H);
    expect(cy.zoom()).toBe(vp.zoom);
    expect(cy.pan()).toEqual(vp.pan);
    act(() => {
      cy.zoom(2.2);
      cy.pan({ x: -40, y: 7 });
    });
    chooseView('同心円');
    await waitFor(() => expect(ringGuideCount()).toBe(3));
    expect(cy.zoom()).toBe(vp.zoom);
    expect(cy.pan()).toEqual(vp.pan);
  });

  it('S2-3: 選んだ人がいても、PC では切り替えの後は viewportFor の位置のまま（ずらさない）（S2-3-29）', async () => {
    install();
    await openWithGraph();
    await selectFromList('takahashi');
    await findDetailName('takahashi');
    const vp = viewportFor(W, H, graphScale(W, H));
    chooseView('ネットワーク');
    await waitForNetworkLayout(NET_VIEW, W, H);
    await settle(30);
    expect(latestCy().zoom()).toBe(vp.zoom);
    expect(latestCy().pan()).toEqual(vp.pan);
  });
});

describe('ログインし直すと同心円から（範囲の線引き 4。S2-3-30）', () => {
  it('S2-3: ネットワーク表示にしてからログアウトしてログインし直すと「同心円」から始まる（輪の目安が出る）（S2-3-30）', async () => {
    const api = install();
    api.on(PATH.login, json(200, { peer: summary('self'), pendingInboxCount: 0, unreadNotificationCount: 0 }));
    await openWithGraph();
    chooseView('ネットワーク');
    await waitForNetworkLayout(NET_VIEW, W, H);
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'ログアウト' }));
    await waitForScreen('login');
    const card = (await screen.findByRole('heading', { level: 2, name: 'デモユーザーを選んでログイン' })).closest(
      'section',
    )!;
    fireEvent.click(await within(card as HTMLElement).findByRole('button', { name: new RegExp(`^${NAME.self}`) }));
    await waitForScreen('main');
    await waitForCenter('self');
    await waitFor(() => expect(personNodes(latestCy()).length).toBeGreaterThan(0));
    expect(currentView()).toBe('同心円');
    await waitFor(() => expect(ringGuideCount()).toBe(3));
  });
});

describe('凡例・読み上げ名・Tab の順（graph.md §11.3・§11.5・§11.6。S2-3-81〜S2-3-83）', () => {
  it('S2-3: 凡例の最初の項目に同心円の文とネットワークの文の両方があり、今の表示でない方が aria-hidden="true"。切り替えると入れ替わる（S2-3-82）', async () => {
    install();
    await openWithGraph();
    const first = () => legendItemsOf()[0]!;
    const check = (now: ViewName) => {
      const ring = leafWithText(first(), RING_TEXT);
      const near = leafWithText(first(), NEAR_TEXT);
      expect(ring, '同心円の文').not.toBeNull();
      expect(near, 'ネットワークの文').not.toBeNull();
      expect(hiddenFromReading(ring!)).toBe(now !== '同心円');
      expect(hiddenFromReading(near!)).toBe(now !== 'ネットワーク');
    };
    check('同心円');
    chooseView('ネットワーク');
    await waitForNetworkLayout(NET_VIEW, W, H);
    check('ネットワーク');
    chooseView('同心円');
    await waitFor(() => check('同心円'));
  });

  it('S2-3: 同心円の時の凡例の項目の並び（key）は Sprint 5 と同じで、ネットワーク表示でも並びは変わらない（S2-3-82）', async () => {
    install();
    await openWithGraph();
    const keys = () =>
      legendItemsOf().map((li) =>
        [...li.classList].find((c) => c.startsWith('graph-legend__item--'))!.slice('graph-legend__item--'.length),
      );
    const SPRINT5 = ['ring', 'size', 'group', 'group-note', 'edge', 'self', 'membership'];
    expect(keys()).toEqual(SPRINT5);
    chooseView('ネットワーク');
    await waitForNetworkLayout(NET_VIEW, W, H);
    expect(keys()).toEqual(SPRINT5);
  });

  it('S2-3: キャンバスの読み上げ名は、ネットワーク表示では先頭が「つながりの図（ネットワーク表示。似ている度の高い人ほど近くに置いています）。」で後ろは同心円の時と同じ。同心円では今の文のまま（S2-3-83）', async () => {
    install();
    await openWithGraph();
    const ring = canvasLabel();
    expect(ring.startsWith('つながりの図。中心はあなた（山田 太郎）。')).toBe(true);
    chooseView('ネットワーク');
    await waitFor(() => expect(canvasLabel().startsWith(NET_LABEL_HEAD)).toBe(true));
    expect(canvasLabel().slice(NET_LABEL_HEAD.length)).toBe(ring.slice('つながりの図。'.length));
    chooseView('同心円');
    await waitFor(() => expect(canvasLabel()).toBe(ring));
  });

  it('S2-3: 文書の順（Tab の順）は「全体を表示 → 切り替え → もう一度読み込む（図のエラーの時）」。切り替えは重ねる帯（.graph-overlay）の中で状態の文より前（S2-3-81）', async () => {
    const api = install();
    api.on(PATH.network('self'), () => ERR.dbUnavailable());
    render(createElement(App));
    await waitForScreen('main');
    const retry = await within(graphPane()).findByRole('button', { name: 'もう一度読み込む' });
    const fitAll = within(graphPane()).getByRole('button', { name: '全体を表示' });
    const radio = viewRadio('同心円');
    const follows = (a: Node, b: Node) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    expect(follows(fitAll, radio), '全体を表示 → 切り替え').toBe(true);
    expect(follows(radio, retry), '切り替え → もう一度読み込む').toBe(true);
    const overlay = graphStage().querySelector('.graph-overlay');
    expect(overlay, '.graph-overlay').not.toBeNull();
    expect(overlay!.contains(viewSwitch())).toBe(true);
    expect(overlay!.contains(graphPane().querySelector('.graph-state'))).toBe(true);
    // 切り替えのラジオは Tab で止まる（tabindex を -1 にしていない）
    expect(radio.tabIndex).not.toBe(-1);
  });

  it('S2-3: 切り替えた時に .graph-message へ文を入れない（ラジオの「選択済み」が読まれるので二重に読ませない）。フォーカスは押したラジオに残る（S2-3-81）', async () => {
    install();
    await openWithGraph();
    const message = () => text(graphPane().querySelector('.graph-message'));
    const before = message();
    viewRadio('ネットワーク').focus();
    chooseView('ネットワーク');
    await waitForNetworkLayout(NET_VIEW, W, H);
    expect(message()).toBe(before);
    expect(document.activeElement).toBe(viewRadio('ネットワーク'));
    chooseView('同心円');
    await waitFor(() => expect(ringGuideCount()).toBe(3));
    expect(message()).toBe(before);
  });
});

describe('帯の点が1つの時の z（graph-style.md §7 の「ネットワーク表示の z」。S2-3-12）', () => {
  it('S2-3: 奥の帯（2次・3次）の点が1つだけの図では、その点の z は帯の真ん中の 1000。手前の帯は式のとおり（S2-3-12・S2-3-86）', async () => {
    const one = {
      ...NET_VIEW,
      nodes: NET_VIEW.nodes.filter((n) => n.id !== ID.takahashi),
      edges: NET_VIEW.edges.filter((e) => e.source !== ID.takahashi && e.target !== ID.takahashi),
    };
    const api = install();
    api.on(PATH.network('self'), json(200, one));
    await openMain();
    await waitFor(() => expect(personNodes(latestCy()).length).toBe(one.nodes.length + one.groups.length));
    chooseView('ネットワーク');
    await waitForNetworkLayout(one, W, H);
    expect(Number(latestCy().$id(ID.sato).data('z'))).toBe(1000);
    const want = expectedNetworkZ(one, networkPositions(JSON.parse(JSON.stringify(one))), ID.self);
    for (const [id, z] of want) expect(Number(latestCy().$id(id).data('z')), id).toBe(z);
  });
});

describe('前提（このファイルの差し替え）', () => {
  it('キャンバスの大きさの差し替えが効いていて、同心円は 552×450 の縮尺で描かれる（輪の目安の3周目の幅が 2 × 380 × ringX）', async () => {
    install();
    await openWithGraph();
    expect(Number(latestCy().$id('ring-guide-3').data('w'))).toBeCloseTo(2 * 380 * graphScale(W, H).ringX, 9);
    expect(positionsOfCy().get(ID.self)).toEqual({ x: 0, y: 0 });
  });
});
