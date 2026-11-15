// 幅が 1024px をまたぐ時のテスト（Sprint 5）。受入条件 S4-1-05
// 画面仕様: docs/design/ui/mobile.md §9 の末尾（幅をまたいだ時）・§14（inert・data-active は「スマホの配置か」と組にする）、app-shell.md §8.3
// matchMedia は後から PC／スマホを替えられる差し替え（stubSwitchableMatchMedia。Sprint 4 の FB3-2-21 と同じ）
import { act, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { json, stubSwitchableMatchMedia } from './test/fake-api';
import { ID, NAME, PATH, PATH2, installLoggedInWithGroups, noticeList } from './test/fixtures';
import { latestCy, resetCreated, selectedIds } from './test/cy-registry';
import { header } from './test/groups-screen';
import {
  RESULT_A,
  SEARCH,
  keywordInput,
  matchIds,
  peerRow,
  resultsTitle,
  sidePane,
  submitSearch,
  waitForResults,
} from './test/search-screen';
import { detailPane, findDetailName, openMain, text } from './test/screen';
import {
  type TabName,
  clickTab,
  currentTab,
  isSheetOpen,
  openCreateFromMe,
  openNoticesTab,
  queryBottomTabs,
  sheetSize,
  tabButton,
  waitForSheet,
  waitForTab,
} from './test/mobile-screen';

vi.mock('./graph/createCy', async () => {
  const m = await import('./test/cy-registry');
  return { createCy: await m.loadFakeCreateCy() };
});

beforeEach(() => {
  resetCreated();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function install() {
  const api = installLoggedInWithGroups();
  api.onPath(SEARCH, json(200, RESULT_A));
  api.on(PATH2.notifications, json(200, noticeList([])));
  return api;
}

/** PC の配置で、どのペインにも inert・data-active="false" が無く、ヘッダーの右のボタン・左のペインの部品・右の詳細に届く */
function expectPcReachable() {
  expect(queryBottomTabs()).toBeNull();
  expect(document.querySelectorAll('[inert]'), 'PC に inert が残っている').toHaveLength(0);
  expect(document.querySelectorAll('[data-active="false"]'), 'PC に data-active="false" が残っている').toHaveLength(0);
  const h = header();
  expect(within(h).getByRole('button', { name: /^お知らせ/ })).toBeTruthy();
  expect(within(h).getByRole('button', { name: 'ピアグループを作る' })).toBeTruthy();
  expect(within(h).getByRole('button', { name: 'ログアウト' })).toBeTruthy();
  expect(keywordInput().closest('[inert]')).toBeNull();
  expect(sidePane().closest('[inert]')).toBeNull();
  expect(detailPane().closest('[inert]')).toBeNull();
}

describe('幅をまたぐ（mobile.md §9 の末尾。S4-1-05）', () => {
  it('S4-1: スマホで探して候補を選び、シートを開いたまま 1024px にする → 3ペインで右に同じ人の詳細（GET を呼び直さない）、探した結果・入力が左に残る、GET /me を新しく呼ばない。1023px に戻す → 「つながり」のタブ・低いシートで同じ人（GET を呼び直さない）。選択中の点・候補の黄色の輪は残る（S4-1-05）', async () => {
    const mm = stubSwitchableMatchMedia(false);
    const api = install();
    await openMain();
    clickTab('探す・一覧');
    await waitForTab('探す・一覧');
    submitSearch('防災');
    await waitForResults();
    fireEvent.click(peerRow('sato'));
    await waitForTab('つながり');
    await findDetailName('sato');
    const detailBefore = api.callsOf(PATH.detail('sato')).length;
    const meBefore = api.callsOf(PATH.me).length;
    const match = matchIds(latestCy());
    act(() => mm.setPc(true));
    await waitFor(() => expect(queryBottomTabs()).toBeNull());
    await findDetailName('sato');
    expect(detailPane().getAttribute('data-presentation')).not.toBe('sheet');
    expect(keywordInput().value).toBe('防災');
    expect(resultsTitle()).not.toBeNull();
    expectPcReachable();
    await waitFor(() => expect(selectedIds(latestCy())).toEqual([ID.sato]));
    expect(matchIds(latestCy())).toEqual(match);
    act(() => mm.setPc(false));
    await waitFor(() => expect(queryBottomTabs()).not.toBeNull());
    expect(currentTab()).toBe('つながり');
    await waitForSheet(true);
    expect(sheetSize()).toBe('low');
    await findDetailName('sato');
    expect(api.callsOf(PATH.detail('sato')).length).toBe(detailBefore);
    expect(api.callsOf(PATH.me).length).toBe(meBefore);
    await waitFor(() => expect(selectedIds(latestCy())).toEqual([ID.sato]));
    expect(matchIds(latestCy())).toEqual(match);
  });

  for (const tab of ['探す・一覧', 'お知らせ', '自分', '自分（作る）'] as const) {
    it(`S4-1: スマホで「${tab}」を出したまま 1024px にする → PC のどのペインにも inert と data-active="false" が無く、ヘッダーの右のボタン・左のペインの部品・右の詳細に届く（設計レビュー C1 の要修正 5）（S4-1-05）`, async () => {
      const mm = stubSwitchableMatchMedia(false);
      install();
      await openMain();
      if (tab === '自分（作る）') await openCreateFromMe();
      else if (tab === 'お知らせ') await openNoticesTab();
      else {
        clickTab(tab as TabName);
        await waitForTab(tab as TabName);
      }
      act(() => mm.setPc(true));
      await waitFor(() => expect(queryBottomTabs()).toBeNull());
      expectPcReachable();
    });
  }

  it('S4-1: PC でお知らせを出していた時に 1023px にする → 「お知らせ」のタブ。ピアグループを作るを出していた時 → 「自分」のタブ（mobile.md §9 の末尾）（S4-1-05）', async () => {
    const mm = stubSwitchableMatchMedia(true);
    install();
    await openMain();
    fireEvent.click(within(header()).getByRole('button', { name: /^お知らせ/ }));
    await waitFor(() => expect(text(document.getElementById('detail-title'))).toBe('お知らせ'));
    act(() => mm.setPc(false));
    await waitFor(() => expect(queryBottomTabs()).not.toBeNull());
    expect(currentTab()).toBe('お知らせ');
    act(() => mm.setPc(true));
    await waitFor(() => expect(queryBottomTabs()).toBeNull());
    fireEvent.click(within(header()).getByRole('button', { name: 'ピアグループを作る' }));
    await waitFor(() => expect(text(document.getElementById('detail-title'))).toBe('ピアグループを作る'));
    act(() => mm.setPc(false));
    await waitFor(() => expect(queryBottomTabs()).not.toBeNull());
    expect(currentTab()).toBe('自分');
  });

  it('S4-1: PC で何も選んでいない時に 1023px にする → 「つながり」のタブで、シートは閉じている（S4-1-05）', async () => {
    const mm = stubSwitchableMatchMedia(true);
    install();
    await openMain();
    act(() => mm.setPc(false));
    await waitFor(() => expect(queryBottomTabs()).not.toBeNull());
    expect(currentTab()).toBe('つながり');
    expect(isSheetOpen()).toBe(false);
  });

  it('S4-1: 下のタブの「お知らせ」にフォーカスがある時に 1024px にする → 出る方の同じ役の見出し（お知らせの #detail-title）へフォーカスが移る（S4-1-05）', async () => {
    const mm = stubSwitchableMatchMedia(false);
    install();
    await openMain();
    await openNoticesTab();
    tabButton('お知らせ').focus();
    act(() => mm.setPc(true));
    await waitFor(() => expect(queryBottomTabs()).toBeNull());
    await waitFor(() => expect(document.activeElement?.id).toBe('detail-title'));
  });

  it('S4-1: ヘッダーの「お知らせ」にフォーカスがある時に 1023px にする → 「お知らせ」のタブの見出し（#detail-title）へフォーカスが移る（S4-1-05）', async () => {
    const mm = stubSwitchableMatchMedia(true);
    install();
    await openMain();
    const btn = within(header()).getByRole('button', { name: /^お知らせ/ });
    fireEvent.click(btn);
    await waitFor(() => expect(text(document.getElementById('detail-title'))).toBe('お知らせ'));
    btn.focus();
    act(() => mm.setPc(false));
    await waitFor(() => expect(queryBottomTabs()).not.toBeNull());
    await waitFor(() => expect(document.activeElement?.id).toBe('detail-title'));
    expect(document.activeElement?.closest('[inert]')).toBeNull();
  });

  // PC → スマホのフォーカス（mobile.md §9「PC → スマホのフォーカス」。テスト設計 C1 の疑問 1 の回答・テスト設計レビュー C1 の要修正 4）:
  // 消える部品・隠れる所に入る部品にフォーカスがあれば、出すタブの §3.1 の見出しへ。お知らせ・作るを出していなければ出すタブはつながりで、
  // 行き先は中心の見出し #graph-center-title。見えたままの所（選んでいる時の詳細の中）は動かさない。替わる前から body なら動かさない
  async function narrowAndExpectCenterTitle(mm: ReturnType<typeof stubSwitchableMatchMedia>, focused: HTMLElement) {
    focused.focus();
    expect(document.activeElement, '前提: 狭める前にその部品にフォーカスがある').toBe(focused);
    act(() => mm.setPc(false));
    await waitFor(() => expect(queryBottomTabs()).not.toBeNull());
    await waitFor(() => expect(document.activeElement?.id).toBe('graph-center-title'));
    expect(document.activeElement?.closest('[inert]')).toBeNull();
    expect(currentTab()).toBe('つながり');
  }

  for (const name of ['お知らせ', 'ピアグループを作る', 'ログアウト'] as const) {
    it(`S4-1: お知らせ・作るを出していない時に、ヘッダーの右の「${name}」にフォーカスがある（押してはいない）まま 1023px にする → 「つながり」のタブの中心の見出し（#graph-center-title）へフォーカスが移る（mobile.md §9）（S4-1-05）`, async () => {
      const mm = stubSwitchableMatchMedia(true);
      install();
      await openMain();
      const btn = within(header()).getByRole('button', { name: name === 'お知らせ' ? /^お知らせ/ : name });
      await narrowAndExpectCenterTitle(mm, btn);
    });
  }

  it('S4-1: 左のペインの「相手を探す」の入力にフォーカスがあるまま 1023px にする → 「探す・一覧」のタブには替えず、「つながり」のタブの中心の見出しへフォーカスが移る（mobile.md §9）（S4-1-05）', async () => {
    const mm = stubSwitchableMatchMedia(true);
    install();
    await openMain();
    await narrowAndExpectCenterTitle(mm, keywordInput());
  });

  it('S4-1: 左のペインの探した結果の行にフォーカスがあるまま 1023px にする → 中心の見出しへフォーカスが移る（mobile.md §9）（S4-1-05）', async () => {
    const mm = stubSwitchableMatchMedia(true);
    install();
    await openMain();
    submitSearch('防災');
    await waitForResults();
    await narrowAndExpectCenterTitle(mm, peerRow('sato'));
  });

  it('S4-1: 何も選んでいない時に右の詳細の見出し（#detail-title）にフォーカスがあるまま 1023px にする → 詳細は隠れるので、中心の見出しへフォーカスが移る（mobile.md §9）（S4-1-05）', async () => {
    const mm = stubSwitchableMatchMedia(true);
    install();
    await openMain();
    const title = document.getElementById('detail-title')!;
    await narrowAndExpectCenterTitle(mm, title);
    expect(isSheetOpen()).toBe(false);
  });

  it('S4-1: 人を選んでいる時に右の詳細の見出し（#detail-title）にフォーカスがあるまま 1023px にする → 詳細は低いシートで見えたままなので、フォーカスは動かさない（mobile.md §9）（S4-1-05）', async () => {
    const mm = stubSwitchableMatchMedia(true);
    install();
    await openMain();
    submitSearch('防災');
    await waitForResults();
    fireEvent.click(peerRow('sato'));
    await findDetailName('sato');
    const title = document.getElementById('detail-title')!;
    title.focus();
    expect(document.activeElement).toBe(title);
    act(() => mm.setPc(false));
    await waitFor(() => expect(queryBottomTabs()).not.toBeNull());
    await waitForSheet(true);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(document.activeElement?.id).toBe('detail-title');
    expect(document.activeElement?.closest('[inert]')).toBeNull();
  });

  it('S4-1: 狭める前からフォーカスがどこにも無い（body）時は、1023px にしてもフォーカスを動かさない（mobile.md §9）（S4-1-05）', async () => {
    const mm = stubSwitchableMatchMedia(true);
    install();
    await openMain();
    (document.activeElement as HTMLElement | null)?.blur();
    expect(document.activeElement, '前提: 狭める前のフォーカスが body').toBe(document.body);
    act(() => mm.setPc(false));
    await waitFor(() => expect(queryBottomTabs()).not.toBeNull());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(document.activeElement).toBe(document.body);
  });

  it('S4-1: 幅をまたいでもログインし直さない（ログイン画面にならず、ログイン中の人が同じ）（S4-1-05）', async () => {
    const mm = stubSwitchableMatchMedia(false);
    install();
    await openMain();
    act(() => mm.setPc(true));
    await waitFor(() => expect(queryBottomTabs()).toBeNull());
    expect(document.querySelector('[data-screen]')?.getAttribute('data-screen')).toBe('main');
    expect(text(header())).toContain(NAME.self);
  });
});
