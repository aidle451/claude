// スマホの詳細シートのテスト（Sprint 5）。受入条件 S4-1-02・S4-1-03・S4-1-24・S4-1-28・S4-1-29
// 画面仕様: docs/design/ui/mobile.md §4.2（図の見方）・§4.3（選択中の行と「詳細を開く」）・§5（詳細シート）・§9（きっかけの表）、
//          graph.md §10、detail-pane.md §10
// 「広げる」を出すかは、中身の入れ物（.detail-pane__body）の scrollHeight > clientHeight を測って決める（mobile.md §14）。jsdom では測れないので、
// 大きさの getter を差し替え、ResizeObserver も「observe の直後に1回知らせる」偽物に替えて確かめる（S4-1-29 の「測る関数を差し替えて」）
import { act, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deferred, json, stubMatchMedia } from './test/fake-api';
import {
  GROUP_ID,
  GROUP_NAME,
  ID,
  NAME,
  PATH,
  PATH2,
  PATH3,
  REQUEST_AT,
  REQUEST_ID,
  connectionRequestBody,
  detailWith,
  installLoggedInWithGroups,
  noticeId,
  noticeList,
  requestNotice,
} from './test/fixtures';
import { created, latestCy, resetCreated, selectedIds } from './test/cy-registry';
import { findConnectButton, findNotice, noticeBody, noticeToggle, openRequestForm } from './test/connect-screen';
import { findDetailHeading, selectGroupFromList, selectionLineText } from './test/groups-screen';
import {
  RESULT_A,
  SEARCH,
  keywordInput,
  matchIds,
  peerRow,
  resultsTitle,
  searchCalls,
  submitSearch,
  waitForResults,
} from './test/search-screen';
import {
  accessibleName,
  centerTitle,
  detailPane,
  findDetailName,
  graphPane,
  openMain,
  selectFromList,
  text,
  waitForCenter,
} from './test/screen';
import {
  clickInMe,
  clickTab,
  currentTab,
  isSheetOpen,
  makeSheetBodyOverflow,
  openNoticesTab,
  queryLegendToggle,
  queryOpenDetailButton,
  sheetCloseButton,
  sheetMark,
  sheetSize,
  sheetSizeButton,
  waitForSheet,
  waitForTab,
} from './test/mobile-screen';

vi.mock('./graph/createCy', async () => {
  const m = await import('./test/cy-registry');
  return { createCy: await m.loadFakeCreateCy() };
});

/** observe の直後に1回知らせる ResizeObserver（詳細の中身の入れ物だけ。キャンバスには知らせない＝図を作り直す理由を作らない） */
class SheetResizeObserver {
  readonly targets: Element[] = [];
  constructor(readonly callback: ResizeObserverCallback) {}
  observe(target: Element) {
    this.targets.push(target);
    if (target.classList.contains('graph-canvas')) return;
    setTimeout(
      () => this.callback([{ target } as unknown as ResizeObserverEntry], this as unknown as ResizeObserver),
      0,
    );
  }
  unobserve() {}
  disconnect() {}
}

const restore: { list: (() => void)[] } = { list: [] };

beforeEach(() => {
  resetCreated();
  stubMatchMedia(false);
  vi.stubGlobal('ResizeObserver', SheetResizeObserver);
});

afterEach(() => {
  cleanup();
  for (const r of restore.list.splice(0)) r();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const SATO_ACCEPTED = requestNotice(
  1,
  'connection_request_accepted',
  'sato',
  { id: REQUEST_ID.toSato, status: 'accepted', message: '' },
  false,
);

function install() {
  const api = installLoggedInWithGroups();
  api.onPath(SEARCH, json(200, RESULT_A));
  api.on(PATH2.notifications, json(200, noticeList([SATO_ACCEPTED])));
  api.on(PATH2.read, json(200, { unreadCount: 0 }));
  return api;
}

function detailCalls(api: ReturnType<typeof install>, who: 'sato' | 'self' | 'suzuki' | 'kimura') {
  return api.callsOf(PATH.detail(who)).length;
}

/** 図の点を Cytoscape.js の tap で選ぶ（jsdom には描画が無いため。ADR 0012 の 8 の最後の項） */
async function tapNode(id: string) {
  await waitFor(() => expect(created.length > 0 && latestCy().$id(id).length === 1).toBe(true));
  act(() => {
    latestCy().$id(id).emit('tap');
  });
}

describe('詳細シートを開く（S4-1-02）', () => {
  it('S4-1: (1) 図の点を選ぶ → 「つながり」のタブのまま、シートが低い高さで開き、GET /peers/{id} が1回、図の選択中の点が選んだ人。フォーカスは動かさない（S4-1-02・S4-1-24）', async () => {
    const api = install();
    await openMain();
    const before = document.activeElement;
    await tapNode(ID.sato);
    await waitForSheet(true);
    await findDetailName('sato');
    expect(currentTab()).toBe('つながり');
    expect(detailPane().getAttribute('data-presentation')).toBe('sheet');
    expect(sheetSize()).toBe('low');
    expect(detailCalls(api, 'sato')).toBe(1);
    expect(selectedIds(latestCy())).toEqual([ID.sato]);
    expect(document.activeElement).toBe(before);
  });

  it('S4-1: (1) 図のピアグループの点を選ぶ → シートにグループの詳細が出て、GET /peer-groups/{id} が1回（S4-1-02）', async () => {
    const api = install();
    await openMain();
    await tapNode(GROUP_ID.bousai);
    await waitForSheet(true);
    await findDetailHeading(GROUP_NAME.bousai);
    expect(api.callsOf(PATH2.group(GROUP_ID.bousai))).toHaveLength(1);
    expect(selectedIds(latestCy())).toEqual([GROUP_ID.bousai]);
  });

  it('S4-1: (2) 「探す・一覧」の図の一覧から選ぶ → 「つながり」のタブに替わり、シートが低く開き、フォーカスは #detail-title（S4-1-02・S4-1-25）', async () => {
    const api = install();
    await openMain();
    clickTab('探す・一覧');
    await waitForTab('探す・一覧');
    await selectFromList('sato');
    await waitForTab('つながり');
    await waitForSheet(true);
    await findDetailName('sato');
    expect(sheetSize()).toBe('low');
    await waitFor(() => expect(document.activeElement?.id).toBe('detail-title'));
    expect(detailCalls(api, 'sato')).toBe(1);
    expect(selectedIds(latestCy())).toEqual([ID.sato]);
  });

  it('S4-1: (2) 図の一覧のピアグループの行から選ぶ → 同じく「つながり」のタブ・低いシート・GET /peer-groups/{id} が1回（S4-1-02）', async () => {
    const api = install();
    await openMain();
    clickTab('探す・一覧');
    await selectGroupFromList(GROUP_NAME.kodomo);
    await waitForTab('つながり');
    await waitForSheet(true);
    await findDetailHeading(GROUP_NAME.kodomo);
    expect(api.callsOf(PATH2.group(GROUP_ID.kodomo))).toHaveLength(1);
  });

  it('S4-1: (3) 探した候補の一覧から選ぶ → 「つながり」のタブ・低いシート・#detail-title、GET /peers/{id} が1回（S4-1-02）', async () => {
    const api = install();
    await openMain();
    clickTab('探す・一覧');
    submitSearch('防災');
    await waitForResults();
    fireEvent.click(peerRow('sato'));
    await waitForTab('つながり');
    await waitForSheet(true);
    await findDetailName('sato');
    await waitFor(() => expect(document.activeElement?.id).toBe('detail-title'));
    expect(detailCalls(api, 'sato')).toBe(1);
  });

  it('S4-1: (4) お知らせの「見る」→ 「つながり」のタブ・低いシート・#detail-title（S4-1-02）', async () => {
    install();
    await openMain();
    await openNoticesTab();
    const li = await findNotice(noticeId(1));
    if (noticeToggle(li).getAttribute('aria-expanded') !== 'true') fireEvent.click(noticeToggle(li));
    await waitFor(() => expect(noticeBody(li).hidden).toBe(false));
    fireEvent.click(within(li).getByRole('button', { name: `${NAME.sato}さんの詳細を見る` }));
    await waitForTab('つながり');
    await waitForSheet(true);
    await findDetailName('sato');
    expect(sheetSize()).toBe('low');
    await waitFor(() => expect(document.activeElement?.id).toBe('detail-title'));
  });

  it('S4-1: (5) 「自分」のタブの「自分の詳細を見る」→ 自分を選び、「つながり」のタブ・低いシート・#detail-title、GET /peers/{自分} が1回（S4-1-02）', async () => {
    const api = install();
    await openMain();
    await clickInMe('自分の詳細を見る');
    await waitForTab('つながり');
    await waitForSheet(true);
    await findDetailName('self');
    await waitFor(() => expect(document.activeElement?.id).toBe('detail-title'));
    expect(detailCalls(api, 'self')).toBe(1);
    expect(selectedIds(latestCy())).toEqual([ID.self]);
  });

  it('S4-1: シートが開いている時に別の点・行を選ぶ → シートは開いたまま、高さもそのまま（広いなら広いまま）で中身だけ替わる（S4-1-02・S4-1-29）', async () => {
    makeSheetBodyOverflow(true, restore);
    install();
    await openMain();
    await tapNode(ID.sato);
    await findDetailName('sato');
    await waitFor(() => expect(text(sheetSizeButton())).toBe('広げる'));
    fireEvent.click(sheetSizeButton()!);
    await waitFor(() => expect(sheetSize()).toBe('high'));
    await tapNode(ID.suzuki);
    await findDetailName('suzuki');
    expect(isSheetOpen()).toBe(true);
    expect(sheetSize()).toBe('high');
    // 一覧の行から選んでも同じ
    clickTab('探す・一覧');
    await selectFromList('tanaka');
    await waitForTab('つながり');
    await findDetailName('tanaka');
    expect(sheetSize()).toBe('high');
  });
});

describe('詳細シートを閉じる・離れる時に保たれるもの（S4-1-03）', () => {
  it('S4-1: 探して選んだ後に「閉じる（詳細）」→ シートが隠れ、createCy は1回のまま・network を呼ばない・拡大率と位置が同じ。選択中の点・選択中の行・候補の黄色の輪・探した結果・入力が残る。フォーカスは「詳細を開く」（S4-1-03・S4-1-24）', async () => {
    const api = install();
    await openMain();
    clickTab('探す・一覧');
    submitSearch('防災');
    await waitForResults();
    fireEvent.click(peerRow('sato'));
    await findDetailName('sato');
    const cy = latestCy();
    cy.zoom(1.3);
    cy.pan({ x: 11, y: 22 });
    const createdBefore = created.length;
    const netBefore = api.calls.filter((c) => c.path.includes('/network')).length;
    const match = matchIds(cy);
    // 名前は「閉じる（詳細）」（空白なし）。名前の元は aria-label の1つだけで、ボタンの中に隠した文を置かない（動作確認 C1 の L1）
    expect(accessibleName(sheetCloseButton())).toBe('閉じる（詳細）');
    expect(sheetCloseButton().querySelector('.visually-hidden')).toBeNull();
    // 見える文字は「閉じる」で、名前はその文字から始まる（見える文字と名前を食い違わせない。WCAG 2.5.3。mobile.md §5.3 の帯）
    expect(text(sheetCloseButton())).toBe('閉じる');
    expect(accessibleName(sheetCloseButton()).startsWith(text(sheetCloseButton()))).toBe(true);
    fireEvent.click(sheetCloseButton());
    await waitForSheet(false);
    expect(created.length).toBe(createdBefore);
    expect(api.calls.filter((c) => c.path.includes('/network')).length).toBe(netBefore);
    expect(cy.zoom()).toBe(1.3);
    expect(cy.pan()).toEqual({ x: 11, y: 22 });
    expect(selectedIds(cy)).toEqual([ID.sato]);
    expect(selectionLineText()).toContain(NAME.sato);
    expect(matchIds(cy)).toEqual(match);
    expect(keywordInput().value).toBe('防災');
    expect(resultsTitle()).not.toBeNull();
    const open = queryOpenDetailButton();
    expect(open).not.toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(open));
    // フォーカスが隠れた要素に残らない
    expect(document.activeElement?.closest('[inert]')).toBeNull();
  });

  it('S4-1: シートの中で Esc → 閉じる（「閉じる」と同じ）。シートの外の Esc では何も起きない（S4-1-03・S4-1-24）', async () => {
    install();
    await openMain();
    await tapNode(ID.sato);
    await findDetailName('sato');
    const centerTitleEl = document.getElementById('graph-center-title')!;
    centerTitleEl.focus();
    fireEvent.keyDown(centerTitleEl, { key: 'Escape' });
    expect(isSheetOpen()).toBe(true);
    const title = document.getElementById('detail-title')!;
    title.focus();
    fireEvent.keyDown(title, { key: 'Escape' });
    await waitForSheet(false);
    expect(selectedIds(latestCy())).toEqual([ID.sato]);
    await waitFor(() => expect(document.activeElement).toBe(queryOpenDetailButton()));
  });

  it('S4-1: 申請のフォームに文字を入れたまま別のタブへ移る → 申請は送られない（POST /connection-requests を呼ばない）（S4-1-03）', async () => {
    const api = install();
    await openMain();
    await tapNode(ID.sato);
    await findDetailName('sato');
    const area = await openRequestForm();
    fireEvent.change(area, { target: { value: 'よろしくお願いします' } });
    clickTab('探す・一覧');
    await waitForTab('探す・一覧');
    clickTab('つながり');
    await waitForTab('つながり');
    expect(api.callsOf(PATH3.request)).toHaveLength(0);
  });

  it('S4-1: 詳細シートから届いた申請を承認し、応答待ちの間にシートを閉じてタブを替えた → 応答の後に、探し直し（最後の条件で GET /search 1回）と図の取り直しが PC と同じく行われる（S4-1-03）', async () => {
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
    const hold = deferred();
    api.on(PATH3.accept(REQUEST_ID.fromSato), () => hold.promise);
    await openMain();
    clickTab('探す・一覧');
    submitSearch('防災');
    await waitForResults();
    fireEvent.click(peerRow('sato'));
    await findDetailName('sato');
    const searchBefore = searchCalls(api).length;
    const netBefore = api.callsOf(PATH.network('self')).length;
    fireEvent.click(await findConnectButton('承認する'));
    await waitFor(() => expect(api.callsOf(PATH3.accept(REQUEST_ID.fromSato))).toHaveLength(1));
    fireEvent.click(sheetCloseButton());
    await waitForSheet(false);
    clickTab('自分');
    await waitForTab('自分');
    await act(async () => {
      hold.resolve(json(200, connectionRequestBody(REQUEST_ID.fromSato, 'sato', 'self', 'accepted')));
    });
    await waitFor(() => expect(searchCalls(api)).toHaveLength(searchBefore + 1));
    await waitFor(() => expect(api.callsOf(PATH.network('self')).length).toBe(netBefore + 1));
  });
});

describe('詳細シートの開閉とフォーカス（mobile.md §5・§9。S4-1-24）', () => {
  it('S4-1: 何も選んでいない時はシートも「詳細を開く」も出ない（S4-1-24）', async () => {
    install();
    await openMain();
    expect(isSheetOpen()).toBe(false);
    expect(queryOpenDetailButton()).toBeNull();
  });

  it('S4-1: シートが開いている間は「詳細を開く」を出さない。閉じると出て、押すとシートが低く開き、GET は増えず、フォーカスは #detail-title（S4-1-24）', async () => {
    const api = install();
    await openMain();
    await tapNode(ID.sato);
    await findDetailName('sato');
    expect(queryOpenDetailButton()).toBeNull();
    fireEvent.click(sheetCloseButton());
    await waitForSheet(false);
    const before = detailCalls(api, 'sato');
    fireEvent.click(queryOpenDetailButton()!);
    await waitForSheet(true);
    expect(sheetSize()).toBe('low');
    expect(detailCalls(api, 'sato')).toBe(before);
    await waitFor(() => expect(document.activeElement?.id).toBe('detail-title'));
  });

  it('S4-1: 広げてから閉じ、開き直すと低い高さ（S4-1-24・S4-1-29）', async () => {
    makeSheetBodyOverflow(true, restore);
    install();
    await openMain();
    await tapNode(ID.sato);
    await findDetailName('sato');
    await waitFor(() => expect(sheetSizeButton()).not.toBeNull());
    fireEvent.click(sheetSizeButton()!);
    await waitFor(() => expect(sheetSize()).toBe('high'));
    fireEvent.click(sheetCloseButton());
    await waitForSheet(false);
    fireEvent.click(queryOpenDetailButton()!);
    await waitForSheet(true);
    await waitFor(() => expect(text(sheetSizeButton())).toBe('広げる'));
  });

  it('S4-1: シートの中の共通の知人を押す → シートの高さはそのままで中身が替わり、フォーカスは #detail-title（S4-1-24）', async () => {
    makeSheetBodyOverflow(true, restore);
    install();
    await openMain();
    await tapNode(ID.sato);
    await findDetailName('sato');
    await waitFor(() => expect(sheetSizeButton()).not.toBeNull());
    fireEvent.click(sheetSizeButton()!);
    await waitFor(() => expect(sheetSize()).toBe('high'));
    fireEvent.click(within(detailPane()).getByRole('button', { name: NAME.suzuki }));
    await findDetailName('suzuki');
    expect(isSheetOpen()).toBe(true);
    expect(sheetSize()).toBe('high');
    await waitFor(() => expect(document.activeElement?.id).toBe('detail-title'));
  });

  it('S4-1: 「この人のつながりを見る」→ 中心が替わり、シートが閉じ、フォーカスは中心の見出し。選択は残る（S4-1-24）', async () => {
    install();
    await openMain();
    await tapNode(ID.sato);
    await findDetailName('sato');
    fireEvent.click(await within(detailPane()).findByRole('button', { name: 'この人のつながりを見る' }));
    await waitForCenter('sato');
    await waitForSheet(false);
    await waitFor(() => expect(document.activeElement?.id).toBe('graph-center-title'));
    expect(text(document.getElementById('graph-center-title'))).toBe(centerTitle('sato'));
    // 選択は残る（新しい図でも佐藤 花子が選ばれていて、選択中の行に「詳細を開く」がある。テスト設計レビュー C1 の提案）
    await waitFor(() => expect(selectedIds(latestCy())).toEqual([ID.sato]));
    expect(queryOpenDetailButton(), '選択中の行に「詳細を開く」が無い（選択が外れた）').not.toBeNull();
  });
});

describe('「広げる」「縮める」（mobile.md §5.2。M5。S4-1-29）', () => {
  it('S4-1: 中身が低いシートに収まる時（scrollHeight ≦ clientHeight）は「広げる」を出さない（S4-1-29）', async () => {
    makeSheetBodyOverflow(false, restore);
    install();
    await openMain();
    await tapNode(ID.sato);
    await findDetailName('sato');
    // 測り直しの機会を与えてから確かめる
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(sheetSizeButton()).toBeNull();
  });

  it('S4-1: 収まらない時だけ「広げる」が出る。押すと文言が「縮める」になり、フォーカスはそのボタンに残る。もう一度押すと「広げる」に戻る（S4-1-29）', async () => {
    makeSheetBodyOverflow(true, restore);
    install();
    await openMain();
    await tapNode(ID.sato);
    await findDetailName('sato');
    await waitFor(() => expect(text(sheetSizeButton())).toBe('広げる'));
    const btn = sheetSizeButton()!;
    btn.focus();
    fireEvent.click(btn);
    await waitFor(() => expect(text(sheetSizeButton())).toBe('縮める'));
    expect(document.activeElement).toBe(sheetSizeButton());
    expect(sheetSizeButton()!.hasAttribute('aria-expanded')).toBe(false);
    fireEvent.click(sheetSizeButton()!);
    await waitFor(() => expect(text(sheetSizeButton())).toBe('広げる'));
    expect(document.activeElement).toBe(sheetSizeButton());
  });
});

describe('つながりのタブの文と「図の見方」（mobile.md §4.2・§4.3、graph.md §10.5。S4-1-28）', () => {
  it('S4-1: (1) 図に入っていない人を選んだ時、選択中の行の「（詳細は下に出ています）」はシートが開いている時だけ付き、閉じると付かない（S4-1-28）', async () => {
    install();
    await openMain();
    // 木村 五郎は自分の図にいない。佐藤 花子を中心にした図から選び、自分を中心に戻す
    await tapNode(ID.sato);
    await findDetailName('sato');
    fireEvent.click(await within(detailPane()).findByRole('button', { name: 'この人のつながりを見る' }));
    await waitForCenter('sato');
    await tapNode(ID.kimura);
    await findDetailName('kimura');
    fireEvent.click(within(graphPane()).getByRole('button', { name: '自分を中心に戻す' }));
    await waitForCenter('self');
    if (!isSheetOpen()) fireEvent.click(queryOpenDetailButton()!);
    await waitForSheet(true);
    await waitFor(() =>
      expect(selectionLineText()).toBe(`${NAME.kimura}さんは今の図には入っていません（詳細は下に出ています）`),
    );
    fireEvent.click(sheetCloseButton());
    await waitForSheet(false);
    await waitFor(() => expect(selectionLineText()).toContain(`${NAME.kimura}さんは今の図には入っていません`));
    expect(selectionLineText()).not.toContain('（詳細は下に出ています）');
    expect(selectionLineText()).not.toContain('（詳細は右に出ています）');
  });

  it('S4-1: (2) キャンバスの読み上げ名は、スマホでは「下のタブの「探す・一覧」にある…」の文（graph.md §10.5）（S4-1-28）', async () => {
    install();
    await openMain();
    const canvas = within(graphPane()).getByRole('img');
    await waitFor(() =>
      expect(canvas.getAttribute('aria-label')).toBe(
        `つながりの図。中心はあなた（${NAME.self}）。図の人とピアグループ（2個）は、下のタブの「探す・一覧」にある「図の人とピアグループを一覧で選ぶ」からも選べます。`,
      ),
    );
  });

  it('S4-1: (3) キャンバスの左上に <details>「図の見方」があり最初は閉じている。中に凡例（aria-label="図の見方" の一覧）。開閉で図を作り直さず、中心を替えても開閉が保たれる（S4-1-28）', async () => {
    install();
    await openMain();
    const toggle = queryLegendToggle();
    expect(toggle).not.toBeNull();
    expect(toggle!.open).toBe(false);
    expect(text(toggle!.querySelector('summary'))).toBe('図の見方');
    expect(toggle!.querySelector('ul.graph-legend[aria-label="図の見方"]')).not.toBeNull();
    expect(graphPane().querySelector('.graph-stage')?.contains(toggle)).toBe(true);
    const createdBefore = created.length;
    fireEvent.click(toggle!.querySelector('summary')!);
    if (!toggle!.open) {
      act(() => {
        toggle!.open = true;
        toggle!.dispatchEvent(new Event('toggle'));
      });
    }
    expect(created.length).toBe(createdBefore);
    // 中心を替えても開いたまま
    await tapNode(ID.sato);
    await findDetailName('sato');
    fireEvent.click(await within(detailPane()).findByRole('button', { name: 'この人のつながりを見る' }));
    await waitForCenter('sato');
    expect(queryLegendToggle()!.open).toBe(true);
    // 凡例は図の下に並ばない（.graph-legend は「図の見方」の中だけ）
    expect(graphPane().querySelectorAll('ul.graph-legend')).toHaveLength(1);
  });
});

describe('シートの高さの印 data-sheet（mobile.md §5.2。テスト設計 C1 の疑問 2 の回答。S4-1-02・S4-1-29）', () => {
  it('S4-1: 何も選んでいない時は付かない。選ぶと data-sheet="low"、「広げる」で "high"、「縮める」で "low"、閉じると外れ、開き直すと "low"（S4-1-02・S4-1-29）', async () => {
    makeSheetBodyOverflow(true, restore);
    install();
    await openMain();
    await waitFor(() => expect(created.length).toBeGreaterThan(0));
    expect(sheetMark(), '何も選んでいない時に data-sheet がある').toBeNull();
    await tapNode(ID.sato);
    await findDetailName('sato');
    await waitFor(() => expect(sheetMark()).toBe('low'));
    await waitFor(() => expect(sheetSizeButton()).not.toBeNull());
    fireEvent.click(sheetSizeButton()!);
    await waitFor(() => expect(sheetMark()).toBe('high'));
    expect(text(sheetSizeButton())).toBe('縮める');
    fireEvent.click(sheetSizeButton()!);
    await waitFor(() => expect(sheetMark()).toBe('low'));
    fireEvent.click(sheetSizeButton()!);
    await waitFor(() => expect(sheetMark()).toBe('high'));
    fireEvent.click(sheetCloseButton());
    await waitFor(() => expect(sheetMark(), '閉じた後も data-sheet が残っている').toBeNull());
    fireEvent.click(queryOpenDetailButton()!);
    await waitFor(() => expect(sheetMark()).toBe('low'));
  });

  it('S4-1: 中身が低いシートに収まる時（「広げる」が出ない）も、開いている間は data-sheet="low"（S4-1-29）', async () => {
    makeSheetBodyOverflow(false, restore);
    install();
    await openMain();
    await tapNode(ID.sato);
    await findDetailName('sato');
    await waitFor(() => expect(sheetMark()).toBe('low'));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(sheetSizeButton()).toBeNull();
    expect(sheetMark()).toBe('low');
  });

  it('S4-1: お知らせ・作るのパネル（data-presentation="panel"）の間は付かない（S4-1-02）', async () => {
    install();
    await openMain();
    await tapNode(ID.sato);
    await findDetailName('sato');
    await waitFor(() => expect(sheetMark()).toBe('low'));
    await openNoticesTab();
    expect(detailPane().getAttribute('data-presentation')).toBe('panel');
    expect(sheetMark(), 'お知らせのパネルに data-sheet がある').toBeNull();
    await clickInMe('ピアグループを作る');
    await waitFor(() => expect(text(document.getElementById('detail-title'))).toBe('ピアグループを作る'));
    expect(detailPane().getAttribute('data-presentation')).toBe('panel');
    expect(sheetMark(), '作るのパネルに data-sheet がある').toBeNull();
  });

  it('S4-1: PC では人を選んでも付かない（S4-1-06）', async () => {
    stubMatchMedia(true);
    install();
    await openMain();
    await tapNode(ID.sato);
    await findDetailName('sato');
    expect(document.querySelector('#detail')?.hasAttribute('data-sheet')).toBe(false);
  });
});
