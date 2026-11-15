// スマホの下のタブ・ヘッダー・ログアウトのテスト（Sprint 5）。受入条件 S4-1-01・S4-1-06・S4-1-07・S4-1-20・S4-1-23
// 画面仕様: docs/design/ui/mobile.md §2（ヘッダー）・§3（下のタブ）・§8（自分のタブ）・§9（きっかけとタブ・シート・フォーカス）・§12（PC は変えない）、
//          app-shell.md §8、notifications.md §10.1
// スマホは matchMedia の (min-width: 1024px) を偽にして作る（sprint-5.md の「スマホ」の定義）。jsdom は CSS を当てないので、
// 隠し方は inert の属性で確かめる（mobile.md §14「jsdom は inert を読み上げの木から外さないことがある」）
import { act, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { json, stubMatchMedia } from './test/fake-api';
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
import { created, latestCy, resetCreated, selectedIds } from './test/cy-registry';
import { findNotice, noticeToggle } from './test/connect-screen';
import { header } from './test/groups-screen';
import {
  RESULT_A,
  SEARCH,
  keywordInput,
  matchIds,
  groupRows,
  peerRow,
  peerRows,
  submitSearch,
  waitForResults,
} from './test/search-screen';
import { detailPane, findDetailName, graphPane, openMain, selectFromList, text, waitForScreen } from './test/screen';
import {
  TAB_ORDER,
  type TabName,
  bottomTabs,
  clickInMe,
  clickTab,
  currentTab,
  isInert,
  isSheetOpen,
  mePane,
  queryBottomTabs,
  queryLegendToggle,
  queryMePane,
  queryOpenDetailButton,
  recordPageScroll,
  tabButton,
  tabPanel,
  tabText,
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
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const SATO_REQUEST = requestNotice(
  1,
  'connection_request',
  'sato',
  { id: REQUEST_ID.fromSato, status: 'pending', message: '' },
  false,
);

function install(unread = 0) {
  const api = installLoggedInWithGroups();
  api.on(PATH.me, json(200, { ...ME, unreadNotificationCount: unread }));
  api.onPath(SEARCH, json(200, RESULT_A));
  api.on(PATH2.notifications, json(200, noticeList([SATO_REQUEST])));
  api.on(PATH2.read, json(200, { unreadCount: 0 }));
  api.on(
    PATH3.accept(REQUEST_ID.fromSato),
    json(200, connectionRequestBody(REQUEST_ID.fromSato, 'sato', 'self', 'accepted')),
  );
  return api;
}

/** 各タブの見出し（mobile.md §3.1） */
const TITLE_OF: Record<TabName, string> = {
  つながり: 'graph-center-title',
  '探す・一覧': 'side-title',
  お知らせ: 'detail-title',
  自分: 'me-title',
};

describe('下のタブの部品（mobile.md §3。S4-1-20）', () => {
  beforeEach(() => stubMatchMedia(false));

  it('S4-1: nav（名前「画面の切り替え」）に「つながり」「探す・一覧」「お知らせ」「自分」のボタンがこの順にあり、role="tab" を使わず、最初は「つながり」に aria-current="page"（S4-1-20）', async () => {
    install();
    await openMain();
    const nav = bottomTabs();
    expect(nav.tagName).toBe('NAV');
    const buttons = [...nav.querySelectorAll('button')];
    expect(buttons.map((b) => tabText(b).replace(/（.*$/, ''))).toEqual(TAB_ORDER);
    expect(nav.querySelectorAll('[role="tab"]')).toHaveLength(0);
    expect(nav.querySelector('[role="tablist"]')).toBeNull();
    expect(currentTab()).toBe('つながり');
    expect(buttons.filter((b) => b.getAttribute('aria-current') === 'page')).toHaveLength(1);
  });

  for (const name of ['探す・一覧', 'お知らせ', '自分', 'つながり'] as const) {
    it(`S4-1: 「${name}」を押す → そのタブに aria-current が移り、今のタブでないパネルに inert が付き、フォーカスが見出し #${TITLE_OF[name]} へ移る（S4-1-20）`, async () => {
      install();
      await openMain();
      // 「つながり」は別のタブから戻る形で確かめる
      if (name === 'つながり') {
        clickTab('自分');
        await waitForTab('自分');
      }
      clickTab(name);
      await waitForTab(name);
      expect(tabButton(name).getAttribute('aria-current')).toBe('page');
      for (const other of TAB_ORDER.filter((t) => t !== name)) {
        expect(tabButton(other).hasAttribute('aria-current'), other).toBe(false);
      }
      await waitFor(() => expect(document.activeElement?.id).toBe(TITLE_OF[name]));
      const panels = { search: tabPanel('search'), graph: tabPanel('graph'), me: tabPanel('me') };
      const visible = name === '探す・一覧' ? 'search' : name === 'つながり' ? 'graph' : name === '自分' ? 'me' : null;
      for (const [key, el] of Object.entries(panels)) {
        expect(isInert(el), `${key} の inert`).toBe(key !== visible);
        // 隠し方に hidden（display: none）を使わない（mobile.md §3.3）
        expect(el.hidden, `${key} の hidden`).toBe(false);
      }
      if (name === 'お知らせ') {
        expect(isInert(detailPane())).toBe(false);
        expect(detailPane().getAttribute('data-presentation')).toBe('panel');
      }
    });
  }

  it('S4-1: 今のタブをもう一度押す → 「お知らせ」は GET /notifications をもう1回呼ぶ。ほかのタブは何も取り直さず（network・search・notifications・詳細の数が同じ）、フォーカスを見出しへ移すだけ（S4-1-20）', async () => {
    const api = install();
    await openMain();
    clickTab('お知らせ');
    await waitFor(() => expect(api.callsOf(PATH2.notifications).length).toBeGreaterThanOrEqual(1));
    const n1 = api.callsOf(PATH2.notifications).length;
    clickTab('お知らせ');
    await waitFor(() => expect(api.callsOf(PATH2.notifications)).toHaveLength(n1 + 1));
    for (const name of ['つながり', '探す・一覧', '自分'] as const) {
      clickTab(name);
      await waitForTab(name);
      const before = api.calls.length;
      (document.activeElement as HTMLElement | null)?.blur();
      clickTab(name);
      await waitFor(() => expect(document.activeElement?.id).toBe(TITLE_OF[name]));
      expect(api.calls.length, `${name} をもう一度押した時の要求`).toBe(before);
    }
  });
});

describe('スマホのヘッダーと件数（mobile.md §2・§3.2。app-shell.md §8.1。S4-1-23）', () => {
  beforeEach(() => stubMatchMedia(false));

  it('S4-1: スマホのヘッダーに「お知らせ」「ピアグループを作る」・ログイン中の人・ログアウトが無い。同じ名前のボタンは文書に1つだけ（S4-1-23）', async () => {
    install();
    await openMain();
    const h = header();
    expect(within(h).queryByRole('button', { name: /^お知らせ/ })).toBeNull();
    expect(within(h).queryByRole('button', { name: 'ピアグループを作る' })).toBeNull();
    expect(within(h).queryByRole('button', { name: 'ログアウト' })).toBeNull();
    expect(text(h)).not.toContain(NAME.self);
    expect(h.querySelector('.app-header__actions')).toBeNull();
    const all = [...document.querySelectorAll('button')];
    expect(all.filter((b) => tabText(b).startsWith('お知らせ'))).toHaveLength(1);
    expect(all.filter((b) => text(b) === 'ピアグループを作る')).toHaveLength(1);
    expect(all.filter((b) => text(b) === 'ログアウト')).toHaveLength(1);
  });

  for (const [unread, badge, name] of [
    [3, '3', 'お知らせ（未読 3件）'],
    [0, null, 'お知らせ'],
    [120, '99+', 'お知らせ（未読 120件）'],
  ] as const) {
    it(`S4-1: 未読 ${unread}件 → 下のタブの「お知らせ」のバッジは ${badge ?? '出さない'}（aria-hidden）、ボタンの名前は「${name}」（S4-1-23）`, async () => {
      install(unread);
      await openMain();
      const btn = tabButton('お知らせ');
      await waitFor(() => expect(tabText(btn)).toBe(name));
      // 名前の元は aria-label の1つだけ（隠した文を置かない。Sprint 5 C2。コードレビュー C1 の提案6）
      expect(btn.querySelector('.visually-hidden')).toBeNull();
      const b = btn.querySelector('.count-badge');
      if (badge === null) {
        expect(b).toBeNull();
      } else {
        expect(text(b)).toBe(badge);
        expect(b!.getAttribute('aria-hidden')).toBe('true');
        expect(b!.closest('[aria-live]')).toBeNull();
      }
      // ヘッダーにはバッジを出さない
      expect(header().querySelector('.count-badge')).toBeNull();
    });
  }

  it('S4-1: 30秒ごとの GET /me の取り直しで未読の件数が変わると、下のタブの「お知らせ」の名前とバッジが替わる（ADR 0009。S4-1-04 (11)・S4-1-23）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = install(0);
    await openMain();
    expect(tabText(tabButton('お知らせ'))).toBe('お知らせ');
    api.on(PATH.me, json(200, { ...ME, unreadNotificationCount: 2 }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_500);
    });
    await waitFor(() => expect(tabText(tabButton('お知らせ'))).toBe('お知らせ（未読 2件）'));
    expect(text(tabButton('お知らせ').querySelector('.count-badge'))).toBe('2');
  });
});

describe('下のタブの切り替えで保たれるもの（S4-1-01）', () => {
  beforeEach(() => stubMatchMedia(false));

  it('S4-1: ログインの後は「つながり」が今のタブで、グラフのペインに inert が無い（S4-1-01）', async () => {
    install();
    await openMain();
    expect(currentTab()).toBe('つながり');
    expect(isInert(graphPane())).toBe(false);
    expect(isSheetOpen()).toBe(false);
  });

  it('S4-1: 探して候補を選んだ後、ほかのタブを回って「つながり」に戻る → createCy は1回のまま、network を呼ばず、拡大率・位置・選択中の点・候補の黄色の輪が前と同じ。ページを送らない（scrollIntoView・window.scrollTo を呼ばない）（S4-1-01）', async () => {
    const api = install();
    await openMain();
    clickTab('探す・一覧');
    await waitForTab('探す・一覧');
    submitSearch('防災');
    await waitForResults();
    fireEvent.click(peerRow('sato'));
    await waitForTab('つながり');
    await findDetailName('sato');
    await waitFor(() => expect(selectedIds(latestCy())).toEqual([ID.sato]));
    const cy = latestCy();
    cy.zoom(1.4);
    cy.pan({ x: 37, y: -21 });
    const createdBefore = created.length;
    const netBefore = api.calls.filter((c) => c.path.includes('/network')).length;
    const match = matchIds(cy);
    expect(match.length).toBeGreaterThan(0);
    const scroll = recordPageScroll();
    try {
      for (const name of ['お知らせ', '自分', '探す・一覧', 'つながり'] as const) {
        clickTab(name);
        await waitForTab(name);
      }
      expect(scroll.calls, 'タブの切り替えでページを送った').toEqual([]);
    } finally {
      scroll.restore();
    }
    expect(created.length).toBe(createdBefore);
    expect(latestCy()).toBe(cy);
    expect(api.calls.filter((c) => c.path.includes('/network')).length).toBe(netBefore);
    expect(cy.zoom()).toBe(1.4);
    expect(cy.pan()).toEqual({ x: 37, y: -21 });
    expect(selectedIds(cy)).toEqual([ID.sato]);
    expect(matchIds(cy)).toEqual(match);
  });

  it('S4-1: 脈打ちの途中でタブを替えても図を作り直さず、脈打ちの付け外しは止まらない（隠れている間に終わってよい）（S4-1-01）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    install();
    await openMain();
    // 最初の表示の脈打ちが始まるまで進める（graph-style.md §11.3。0.75秒で始まる）
    let on = false;
    for (let t = 0; t < 3_000 && !on; t += 100) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(100);
      });
      on = latestCy().edges('.is-pulse').length > 0;
    }
    expect(on, '最初の表示の脈打ちが始まらない').toBe(true);
    const cy = latestCy();
    const createdBefore = created.length;
    clickTab('探す・一覧');
    await waitForTab('探す・一覧');
    // 付け外しが続く: 一度外れ、もう一度付く
    let off = false;
    let again = false;
    for (let t = 0; t < 5_000 && !again; t += 100) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(100);
      });
      const now = cy.edges('.is-pulse').length > 0;
      if (!now) off = true;
      else if (off) again = true;
    }
    expect(again, 'タブを替えた後に脈打ちが続かない').toBe(true);
    expect(created.length).toBe(createdBefore);
  });
});

describe('ログアウト・ユーザーの切り替え（スマホ。S4-1-07）', () => {
  beforeEach(() => stubMatchMedia(false));

  function withLogin(api: ReturnType<typeof install>) {
    api.on(PATH.login, (call) => {
      const id = (call.body as { peerId?: string } | undefined)?.peerId;
      const who = id === ID.sato ? 'sato' : 'self';
      return json(200, { peer: summary(who), pendingInboxCount: 0, unreadNotificationCount: 0 });
    });
    return api;
  }

  it('S4-1: 「自分」のタブのログアウト → DELETE /session が1回、ログイン画面に戻る（S4-1-07）', async () => {
    const api = withLogin(install());
    await openMain();
    await clickInMe('ログアウト');
    await waitForScreen('login');
    expect(api.callsOf(PATH.logout)).toHaveLength(1);
    expect(queryBottomTabs()).toBeNull();
  });

  it('S4-1: 探して選び、お知らせを開いた後にログアウトして別の人（佐藤 花子）でログイン → 「つながり」が今のタブ、シートは閉じ、前の人の探した結果・入力・お知らせ・詳細が残っていない（S4-1-07）', async () => {
    const api = withLogin(install(1));
    await openMain();
    clickTab('探す・一覧');
    submitSearch('防災');
    await waitForResults();
    fireEvent.click(peerRow('sato'));
    await findDetailName('sato');
    clickTab('お知らせ');
    await findNotice(noticeId(1));
    await clickInMe('ログアウト');
    await waitForScreen('login');
    // 佐藤 花子の図・お知らせは空にする（前の人のデータが出ないことを見分けるため）
    api.on(PATH.me, json(200, { peer: summary('sato'), pendingInboxCount: 0, unreadNotificationCount: 0 }));
    api.on(PATH2.notifications, json(200, noticeList([])));
    const card = document.querySelector<HTMLElement>('.login-card')!;
    fireEvent.click(await within(card).findByRole('button', { name: new RegExp(`^${NAME.sato}`) }));
    await waitForScreen('main');
    await waitFor(() => expect(text(document.getElementById('graph-center-title'))).toContain(NAME.sato));
    expect(currentTab()).toBe('つながり');
    expect(isSheetOpen()).toBe(false);
    expect(keywordInput().value).toBe('');
    // 「探した結果」の見出しは結果の有無によらず置く（Sprint 4。もう一度探した後のフォーカス先）ので、
    // 前の人の結果が残っていないことは、結果の行と条件の行が無いことで確かめる
    expect(peerRows()).toHaveLength(0);
    expect(groupRows()).toHaveLength(0);
    expect(document.querySelector('.search-condition')).toBeNull();
    expect(text(document.body)).not.toContain('見つかりました');
    expect(document.querySelectorAll('li.notice')).toHaveLength(0);
    expect(within(detailPane()).queryByRole('heading', { level: 3, name: new RegExp(NAME.sato) })).toBeNull();
    expect(text(mePane())).toContain(NAME.sato);
    expect(text(mePane())).not.toContain(NAME.self);
  });

  it('S4-1: 401 を受けた時もログイン画面に戻り、ログインし直すと「つながり」のタブ・シートは閉じている（ADR 0007「影響」）（S4-1-07）', async () => {
    const api = withLogin(install());
    await openMain();
    api.on(PATH.detail('sato'), json(401, { code: 'UNAUTHENTICATED', message: 'ログインしてください' }));
    api.on(PATH.me, json(401, { code: 'UNAUTHENTICATED', message: 'ログインしてください' }));
    await selectFromList('sato');
    await waitForScreen('login');
    api.on(PATH.me, json(200, ME));
    const card = document.querySelector<HTMLElement>('.login-card')!;
    fireEvent.click(await within(card).findByRole('button', { name: new RegExp(`^${NAME.self}`) }));
    await waitForScreen('main');
    expect(currentTab()).toBe('つながり');
    expect(isSheetOpen()).toBe(false);
  });
});

describe('PC は変わらない（mobile.md §12。S4-1-06）', () => {
  beforeEach(() => stubMatchMedia(true));

  it('S4-1: PC では下のタブ・「自分」のパネル・シートの帯（広げる・閉じる（詳細））・「詳細を開く」・「図の見方」の折りたたみを描かない（DOM に無い）。ヘッダーの右のボタンは Sprint 4 のまま（S4-1-06）', async () => {
    install();
    await openMain();
    await selectFromList('sato');
    await findDetailName('sato');
    expect(queryBottomTabs()).toBeNull();
    expect(queryMePane()).toBeNull();
    expect(document.querySelector('#detail .sheet__size')).toBeNull();
    expect(document.querySelector('#detail .sheet__close')).toBeNull();
    expect(queryOpenDetailButton()).toBeNull();
    expect(queryLegendToggle()).toBeNull();
    expect(detailPane().getAttribute('data-presentation')).not.toBe('sheet');
    const h = header();
    expect(within(h).getByRole('button', { name: /^お知らせ/ })).toBeTruthy();
    expect(within(h).getByRole('button', { name: 'ピアグループを作る' })).toBeTruthy();
    expect(within(h).getByRole('button', { name: 'ログアウト' })).toBeTruthy();
    expect(text(h)).toContain(NAME.self);
  });

  it('S4-1: PC ではどのペインにも inert と data-active="false" が無い（S4-1-06・S4-1-05）', async () => {
    install();
    await openMain();
    expect(document.querySelectorAll('[inert]')).toHaveLength(0);
    expect(document.querySelectorAll('[data-active="false"]')).toHaveLength(0);
  });

  it('S4-1: PC でお知らせからつながりの申請を承認しても「図で見る」を描かない（mobile.md §10・§12。S4-1-06・T5-2-21）', async () => {
    const api = install(1);
    await openMain();
    fireEvent.click(within(header()).getByRole('button', { name: /^お知らせ/ }));
    const li = await findNotice(noticeId(1));
    if (noticeToggle(li).getAttribute('aria-expanded') !== 'true') fireEvent.click(noticeToggle(li));
    fireEvent.click(within(li).getByRole('button', { name: '承認する' }));
    await waitFor(() => expect(api.callsOf(PATH3.accept(REQUEST_ID.fromSato))).toHaveLength(1));
    await waitFor(() => expect(text(li)).toContain('つながりました'));
    expect(within(li).queryByRole('button', { name: '図で見る' })).toBeNull();
  });
});
