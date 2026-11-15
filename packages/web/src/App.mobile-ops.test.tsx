// スマホで最後までできる操作・探す・一覧のタブ・自分のタブのテスト（Sprint 5）。受入条件 S4-1-04・S4-1-25・S4-1-27
// 画面仕様: docs/design/ui/mobile.md §6（探す・一覧のタブ）・§7（お知らせのタブ）・§8（自分のタブ）・§9、search.md §10、peer-group.md §8、
//          notifications.md §10、connections.md §10.2
// スマホの下のタブと詳細シート（お知らせ・作るはパネル）だけで操作し、PC のヘッダーの右のボタン・左右のペインに頼らない
// （ヘッダーの手助け openNotices・openCreate は使わない）。呼ぶ API と回数は Sprint 2〜4 の PC の受入条件と同じ
import { act, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ERR, deferred, json, stubMatchMedia } from './test/fake-api';
import {
  GROUP_BOUSAI,
  GROUP_CREATED,
  GROUP_ID,
  GROUP_NAME,
  ID,
  INTERFACE_CATALOG,
  INVITATION_ID,
  NAME,
  NETWORK_SELF_WITH_CREATED,
  PATH,
  PATH2,
  PATH3,
  REQUEST_AT,
  REQUEST_ID,
  connectionRequestBody,
  detailWith,
  groupEnd,
  groupRequest,
  groupRequestNotice,
  installLoggedInWithGroups,
  interfaceId,
  invitationBody,
  invitationNotice,
  noticeId,
  noticeList,
  peerEnd,
  requestNotice,
} from './test/fixtures';
import { created, latestCy, resetCreated, selectedIds } from './test/cy-registry';
import {
  findConnectButton,
  findNotice,
  mustConnectSection,
  noticeBody,
  noticeToggle,
  openRequestForm,
  requestCards,
} from './test/connect-screen';
import {
  findDetailHeading,
  findInterfaceBox,
  findInviteRow,
  inviteDetails,
  nameInput,
  openInvite,
  purposeInput,
  setValue,
  submitButton,
} from './test/groups-screen';
import {
  RESULT_A,
  SEARCH,
  groupRow,
  keywordInput,
  matchIds,
  openInterfaceFilter,
  peerRow,
  resultsTitle,
  rowItem,
  searchCalls,
  searchDetails,
  searchQuery,
  setKeyword,
  sidePane,
  submitSearch,
  subnetSelect,
  waitForResults,
} from './test/search-screen';
import {
  centerTitle,
  detailPane,
  findDetailName,
  graphPane,
  openMain,
  peopleList,
  text,
  waitForCenter,
} from './test/screen';
import {
  clickInMe,
  clickTab,
  currentTab,
  isInert,
  isSheetOpen,
  mePane,
  openCreateFromMe,
  openNoticesTab,
  sheetSize,
  tabPanel,
  waitForSheet,
  waitForTab,
} from './test/mobile-screen';

vi.mock('./graph/createCy', async () => {
  const m = await import('./test/cy-registry');
  return { createCy: await m.loadFakeCreateCy() };
});

beforeEach(() => {
  resetCreated();
  stubMatchMedia(false);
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
const BOUSAI_VOTE_REQ = groupRequest({
  from: peerEnd('sato'),
  to: groupEnd('bousai', 2),
  requestedBy: 'sato',
  votes: { memberCount: 2, majority: 2, approvals: 1, canVote: true },
});
const BOUSAI_VOTE = groupRequestNotice(2, 'group_request_received', 'sato', BOUSAI_VOTE_REQ, false);
const KODOMO_INVITE = invitationNotice(3, 'kodomo', 'sato', 'pending', false, INVITATION_ID.lab);

function install() {
  const api = installLoggedInWithGroups();
  api.onPath(SEARCH, json(200, RESULT_A));
  api.on(PATH2.notifications, json(200, noticeList([SATO_REQUEST, BOUSAI_VOTE, KODOMO_INVITE])));
  api.on(PATH2.read, json(200, { unreadCount: 0 }));
  api.on(PATH2.createGroup, json(201, GROUP_CREATED));
  api.on(PATH2.group(GROUP_ID.created), json(200, GROUP_CREATED));
  api.on(
    PATH3.accept(REQUEST_ID.fromSato),
    json(200, connectionRequestBody(REQUEST_ID.fromSato, 'sato', 'self', 'accepted')),
  );
  api.on(
    PATH3.approve(BOUSAI_VOTE_REQ.id),
    json(200, {
      ...BOUSAI_VOTE_REQ,
      status: 'accepted',
      votes: { ...BOUSAI_VOTE_REQ.votes, approvals: 2, myVote: 'approve', canVote: false },
    }),
  );
  api.on(
    PATH2.accept(INVITATION_ID.lab),
    json(200, invitationBody(INVITATION_ID.lab, 'kodomo', 'sato', 'self', 'accepted', 3)),
  );
  return api;
}

async function clickInNoticeTab(id: string, name: string) {
  await openNoticesTab();
  const li = await findNotice(id);
  if (noticeToggle(li).getAttribute('aria-expanded') !== 'true') fireEvent.click(noticeToggle(li));
  await waitFor(() => expect(noticeBody(li).hidden).toBe(false));
  fireEvent.click(within(li).getByRole('button', { name }));
}

/** 探す・一覧のタブで探して、候補を選んでシートを開く */
async function searchAndPick(who: 'sato' | 'takahashi' = 'sato') {
  clickTab('探す・一覧');
  await waitForTab('探す・一覧');
  submitSearch('防災');
  await waitForResults();
  fireEvent.click(peerRow(who));
  await waitForTab('つながり');
  await findDetailName(who);
}

describe('スマホで最後までできる操作（PC と同じ API を同じ回数。S4-1-04）', () => {
  it('S4-1: (1) 「探す・一覧」のタブでキーワード・インターフェース・サブネットで探す → GET /search が1回で、3つの条件が付く（S4-1-04）', async () => {
    const api = install();
    api.on(PATH2.interfaces, json(200, INTERFACE_CATALOG));
    await openMain();
    clickTab('探す・一覧');
    await waitForTab('探す・一覧');
    setKeyword('防災');
    // 探すのインターフェースの選択肢は「インターフェースで絞る」の中（詳細のペインの作るのフォームではない）
    const filter = openInterfaceFilter();
    fireEvent.click(await within(filter).findByRole('checkbox', { name: 'データ分析' }));
    await waitFor(() => expect(subnetSelect().options.length).toBeGreaterThan(1));
    fireEvent.change(subnetSelect(), { target: { value: 'IT' } });
    submitSearch();
    await waitForResults();
    expect(searchCalls(api)).toHaveLength(1);
    const q = searchQuery(searchCalls(api)[0]!);
    expect(q.q).toEqual(['防災']);
    expect(q.interfaceId).toEqual([interfaceId('データ分析')]);
    expect(q.subnet).toEqual(['IT']);
  });

  it('S4-1: (3) 詳細シートからピアに申請する → POST /connection-requests が1回、シートの中で申請している状態（取り消しのボタン）になり、探した結果は最後の条件で1回探し直す（S4-1-04）', async () => {
    const api = install();
    api.on(PATH3.request, json(201, connectionRequestBody(REQUEST_ID.toSato, 'self', 'sato', 'pending', 'よろしく')));
    await openMain();
    await searchAndPick('sato');
    const before = searchCalls(api).length;
    api.on(
      PATH.detail('sato'),
      json(
        200,
        detailWith('sato', {
          pendingRequest: { id: REQUEST_ID.toSato, direction: 'outgoing', message: 'よろしく', createdAt: REQUEST_AT },
        }),
      ),
    );
    const area = await openRequestForm();
    fireEvent.change(area, { target: { value: 'よろしく' } });
    fireEvent.click(within(mustConnectSection()).getByRole('button', { name: '申請を送る' }));
    await waitFor(() => expect(api.callsOf(PATH3.request)).toHaveLength(1));
    expect(api.callsOf(PATH3.request)[0]!.body).toEqual(expect.objectContaining({ toPeerId: ID.sato }));
    expect(await findConnectButton('申請を取り消す')).toBeTruthy();
    expect(isSheetOpen()).toBe(true);
    await waitFor(() => expect(searchCalls(api)).toHaveLength(before + 1));
  });

  it('S4-1: (4) 詳細シートから申請を取り消す → POST /cancel が1回、探した結果は最後の条件で1回探し直す（PC と同じ）（S4-1-04）', async () => {
    const api = install();
    api.on(
      PATH.detail('sato'),
      json(
        200,
        detailWith('sato', {
          pendingRequest: { id: REQUEST_ID.toSato, direction: 'outgoing', message: '', createdAt: REQUEST_AT },
        }),
      ),
    );
    api.on(
      PATH3.cancel(REQUEST_ID.toSato),
      json(200, connectionRequestBody(REQUEST_ID.toSato, 'self', 'sato', 'cancelled')),
    );
    await openMain();
    await searchAndPick('sato');
    const before = searchCalls(api).length;
    fireEvent.click(await findConnectButton('申請を取り消す'));
    await waitFor(() => expect(api.callsOf(PATH3.cancel(REQUEST_ID.toSato))).toHaveLength(1));
    await waitFor(() => expect(searchCalls(api)).toHaveLength(before + 1));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(searchCalls(api), '探し直しは1回だけ').toHaveLength(before + 1);
    expect(isSheetOpen()).toBe(true);
  });

  it('S4-1: (5)(6) 「お知らせ」のタブを開く → GET /notifications が1回。届いた申請を承認 → POST /accept が1回、図を読み込み中の表示なしで1回取り直す（S4-1-04）', async () => {
    const api = install();
    await openMain();
    const n0 = api.callsOf(PATH2.notifications).length;
    const net0 = api.callsOf(PATH.network('self')).length;
    await clickInNoticeTab(noticeId(1), '承認する');
    expect(api.callsOf(PATH2.notifications)).toHaveLength(n0 + 1);
    await waitFor(() => expect(api.callsOf(PATH3.accept(REQUEST_ID.fromSato))).toHaveLength(1));
    await waitFor(() => expect(api.callsOf(PATH.network('self'))).toHaveLength(net0 + 1));
    expect(text(graphPane())).not.toContain('読み込み中');
    // 自動では「つながり」のタブに替わらない（M4。T5-2-21）
    expect(currentTab()).toBe('お知らせ');
  });

  it('S4-1: (6) 詳細シートから届いた申請を承認する → POST /accept が1回、図を読み込み中の表示なしで1回取り直す（PC と同じ）（S4-1-04）', async () => {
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
    await openMain();
    await searchAndPick('sato');
    const net0 = api.callsOf(PATH.network('self')).length;
    fireEvent.click(await findConnectButton('承認する'));
    await waitFor(() => expect(api.callsOf(PATH3.accept(REQUEST_ID.fromSato))).toHaveLength(1));
    await waitFor(() => expect(api.callsOf(PATH.network('self'))).toHaveLength(net0 + 1));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(api.callsOf(PATH.network('self')), '図の取り直しは1回だけ').toHaveLength(net0 + 1);
    expect(text(graphPane())).not.toContain('読み込み中');
    expect(isSheetOpen()).toBe(true);
  });

  it('S4-1: (6) 詳細シートから届いた申請を辞退する → POST /decline が1回、シートの中で「つながりを申請する」に戻る（PC と同じ）（S4-1-04）', async () => {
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
      PATH3.decline(REQUEST_ID.fromSato),
      json(200, connectionRequestBody(REQUEST_ID.fromSato, 'sato', 'self', 'declined')),
    );
    await openMain();
    await searchAndPick('sato');
    fireEvent.click(await findConnectButton('辞退する'));
    await waitFor(() => expect(api.callsOf(PATH3.decline(REQUEST_ID.fromSato))).toHaveLength(1));
    expect(await findConnectButton('つながりを申請する')).toBeTruthy();
    expect(isSheetOpen()).toBe(true);
    expect(currentTab()).toBe('つながり');
  });

  it('S4-1: (7) お知らせからグループの接続の申請に賛成する → POST /approve が1回（S4-1-04）', async () => {
    const api = install();
    await openMain();
    await clickInNoticeTab(noticeId(2), '賛成する');
    await waitFor(() => expect(api.callsOf(PATH3.approve(BOUSAI_VOTE_REQ.id))).toHaveLength(1));
  });

  for (const [label, kind] of [
    ['賛成する', 'approve'],
    ['反対する', 'reject'],
  ] as const) {
    it(`S4-1: (7) 「探す・一覧」から自分がメンバーのグループを選び、詳細シートのグループの詳細の「接続の申請」で「${label}」→ POST /${kind} が1回。グループの詳細は取り直さず、シートは開いたまま（PC と同じ。テスト設計レビュー C1 の要修正 5）（S4-1-04）`, async () => {
      const api = install();
      api.on(PATH2.group(GROUP_ID.bousai), json(200, { ...GROUP_BOUSAI, connectionRequests: [BOUSAI_VOTE_REQ] }));
      api.on(
        PATH3.reject(BOUSAI_VOTE_REQ.id),
        json(200, {
          ...BOUSAI_VOTE_REQ,
          status: 'declined',
          votes: { ...BOUSAI_VOTE_REQ.votes, approvals: 0, rejections: 2, myVote: 'reject', canVote: false },
        }),
      );
      await openMain();
      clickTab('探す・一覧');
      await waitForTab('探す・一覧');
      fireEvent.click(
        await within(peopleList()).findByRole('button', { name: new RegExp(`^${GROUP_NAME.bousai}`), hidden: true }),
      );
      await waitForTab('つながり');
      await waitForSheet(true);
      await findDetailHeading(GROUP_NAME.bousai);
      await waitFor(() => expect(requestCards()).toHaveLength(1));
      const groupCalls = api.callsOf(PATH2.group(GROUP_ID.bousai)).length;
      const net0 = api.callsOf(PATH.network('self')).length;
      const btn = within(requestCards()[0]!).getByRole('button', { name: label });
      expect(btn.closest('[inert]'), 'シートの中の賛否のボタンが inert の中にある').toBeNull();
      fireEvent.click(btn);
      const path = kind === 'approve' ? PATH3.approve(BOUSAI_VOTE_REQ.id) : PATH3.reject(BOUSAI_VOTE_REQ.id);
      await waitFor(() => expect(api.callsOf(path)).toHaveLength(1));
      // 結果の文（RequestList の voteResultText。賛成で成立・反対で不成立）
      const expected =
        kind === 'approve'
          ? '賛成しました。接続が成立しました。'
          : '反対しました。反対が半数を超え、成立しませんでした。';
      await waitFor(() => expect(text(requestCards()[0]!.querySelector('.request-card__result'))).toBe(expected));
      // 成立した時だけ図を静かに1回取り直す（PG-7-33）
      if (kind === 'approve') await waitFor(() => expect(api.callsOf(PATH.network('self'))).toHaveLength(net0 + 1));
      await act(async () => {
        await new Promise((r) => setTimeout(r, 50));
      });
      expect(api.callsOf(PATH.network('self'))).toHaveLength(kind === 'approve' ? net0 + 1 : net0);
      expect(api.callsOf(PATH2.group(GROUP_ID.bousai))).toHaveLength(groupCalls);
      expect(isSheetOpen()).toBe(true);
      expect(currentTab()).toBe('つながり');
    });
  }

  it('S4-1: (7) 詳細シートのピアグループの詳細から接続を申請する → POST /group-connection-requests が1回（S4-1-04）', async () => {
    const api = install();
    api.on(
      PATH3.groupRequest,
      json(201, groupRequest({ from: peerEnd('self'), to: groupEnd('kodomo', 2), requestedBy: 'self' })),
    );
    await openMain();
    clickTab('探す・一覧');
    submitSearch('防災');
    await waitForResults();
    fireEvent.click(groupRow('kodomo'));
    await waitForTab('つながり');
    await findDetailHeading(GROUP_NAME.kodomo);
    fireEvent.click(await findConnectButton('このピアグループに接続を申請する'));
    fireEvent.click(await within(mustConnectSection()).findByRole('button', { name: '申請を送る' }));
    await waitFor(() => expect(api.callsOf(PATH3.groupRequest)).toHaveLength(1));
  });

  it('S4-1: (9) 詳細シートのピアグループの詳細で仲間を誘う → POST /invitations が1回。お知らせから自分あての誘いに参加 → POST /group-invitations/{id}/accept が1回、図を1回取り直す（PC と同じ）（S4-1-04）', async () => {
    const api = install();
    api.on(
      PATH2.invite(GROUP_ID.bousai),
      json(201, invitationBody('eeeeeeee-0000-4000-8000-000000000099', 'bousai', 'self', 'sato', 'pending', 2)),
    );
    await openMain();
    clickTab('探す・一覧');
    fireEvent.click(
      await within(peopleList()).findByRole('button', { name: new RegExp(`^${GROUP_NAME.bousai}`), hidden: true }),
    );
    await waitForTab('つながり');
    await findDetailHeading(GROUP_NAME.bousai);
    openInvite();
    fireEvent.click(await findInviteRow(NAME.sato));
    await waitFor(() => expect(api.callsOf(PATH2.invite(GROUP_ID.bousai))).toHaveLength(1));
    const net0 = api.callsOf(PATH.network('self')).length;
    await clickInNoticeTab(noticeId(3), '参加する');
    await waitFor(() => expect(api.callsOf(PATH2.accept(INVITATION_ID.lab))).toHaveLength(1));
    await waitFor(() => expect(api.callsOf(PATH.network('self'))).toHaveLength(net0 + 1));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(api.callsOf(PATH.network('self')), '図の取り直しは1回だけ').toHaveLength(net0 + 1);
  });

  it('S4-1: (10) 詳細シートの「この人のつながりを見る」・つながりのタブの「自分を中心に戻す」「全体を表示」が使え、それぞれ network を1回呼ぶか呼ばない（PC と同じ）（S4-1-04）', async () => {
    const api = install();
    await openMain();
    await searchAndPick('sato');
    fireEvent.click(await within(detailPane()).findByRole('button', { name: 'この人のつながりを見る' }));
    await waitForCenter('sato');
    expect(api.callsOf(PATH.network('sato'))).toHaveLength(1);
    const back = within(graphPane()).getByRole('button', { name: '自分を中心に戻す' });
    expect(back.closest('[inert]')).toBeNull();
    const selfBefore = api.callsOf(PATH.network('self')).length;
    fireEvent.click(back);
    await waitForCenter('self');
    expect(api.callsOf(PATH.network('self'))).toHaveLength(selfBefore + 1);
    const all = within(graphPane()).getByRole('button', { name: '全体を表示' });
    const before = api.calls.length;
    fireEvent.click(all);
    expect(api.calls.length).toBe(before);
    expect(text(document.getElementById('graph-center-title'))).toBe(centerTitle('self'));
  });
});

describe('探す・一覧のタブ（mobile.md §6・search.md §10。S4-1-25）', () => {
  it('S4-1: 見出し「探す・一覧」（#side-title）が見え（visually-hidden でない）、「相手を探す」は最初から開いている。図の一覧は最初は閉じている（S4-1-25）', async () => {
    install();
    await openMain();
    clickTab('探す・一覧');
    await waitForTab('探す・一覧');
    const title = document.getElementById('side-title')!;
    expect(text(title)).toBe('探す・一覧');
    expect(title.classList.contains('visually-hidden')).toBe(false);
    expect(title.getAttribute('tabindex')).toBe('-1');
    expect(searchDetails().open).toBe(true);
    expect(peopleList().open).toBe(false);
    expect(tabPanel('search').contains(searchDetails())).toBe(true);
  });

  it('S4-1: 候補の行を押す → 「つながり」のタブ・シートが開き・フォーカスは #detail-title。「探す・一覧」に戻ると入力・結果・一覧の開閉が残っている。行の「詳細へ移動」のリンクは出ない（S4-1-25）', async () => {
    install();
    await openMain();
    clickTab('探す・一覧');
    // 図の一覧を開いておく（開閉が保たれるかを見る）
    fireEvent.click(peopleList().querySelector('summary')!);
    if (!peopleList().open) {
      act(() => {
        peopleList().open = true;
        peopleList().dispatchEvent(new Event('toggle'));
      });
    }
    submitSearch('防災');
    await waitForResults();
    fireEvent.click(peerRow('sato'));
    await waitForTab('つながり');
    await waitForSheet(true);
    await waitFor(() => expect(document.activeElement?.id).toBe('detail-title'));
    clickTab('探す・一覧');
    await waitForTab('探す・一覧');
    expect(keywordInput().value).toBe('防災');
    expect(resultsTitle()).not.toBeNull();
    expect(peopleList().open).toBe(true);
    expect(searchDetails().open).toBe(true);
    expect(within(rowItem(peerRow('sato'))).queryByRole('link', { name: '詳細へ移動' })).toBeNull();
    expect(sidePane().querySelectorAll('a.person-option__jump')).toHaveLength(0);
  });

  it('S4-1: 探した結果の見出しの右の「図で見る」はボタン。押すと「つながり」のタブに替わり、シートが閉じ（選択は残る）、フォーカスは中心の見出し（S4-1-25）', async () => {
    install();
    await openMain();
    await searchAndPick('sato');
    clickTab('探す・一覧');
    await waitForTab('探す・一覧');
    const jump = within(sidePane()).getByRole('button', { name: '図で見る' });
    expect(jump.tagName).toBe('BUTTON');
    expect(jump.classList.contains('search-jump')).toBe(true);
    expect(sidePane().querySelector('a.search-jump')).toBeNull();
    fireEvent.click(jump);
    await waitForTab('つながり');
    await waitForSheet(false);
    await waitFor(() => expect(document.activeElement?.id).toBe('graph-center-title'));
    expect(selectedIds(latestCy())).toEqual([ID.sato]);
    expect(matchIds(latestCy()).length).toBeGreaterThan(0);
  });
});

describe('「自分」のタブ（mobile.md §8・peer-group.md §8。S4-1-27）', () => {
  it('S4-1: ログイン中の人の名前（.me-pane__name）・「自分の詳細を見る」・「ピアグループを作る」・「ログアウト」がある（S4-1-27）', async () => {
    install();
    await openMain();
    clickTab('自分');
    await waitForTab('自分');
    const pane = mePane();
    expect(text(pane.querySelector('.me-pane__name'))).toBe(NAME.self);
    expect(text(document.getElementById('me-title'))).toBe('自分');
    for (const name of ['自分の詳細を見る', 'ピアグループを作る', 'ログアウト']) {
      expect(within(pane).getByRole('button', { name })).toBeTruthy();
    }
  });

  it('S4-1: 「ピアグループを作る」→ 作るの表示（見出しへフォーカス）。その間、自分のパネルに inert と data-active="false"。「やめる」→ inert が外れ、フォーカスは「ピアグループを作る」（S4-1-27）', async () => {
    install();
    await openMain();
    await openCreateFromMe();
    await waitFor(() => expect(document.activeElement?.id).toBe('detail-title'));
    expect(currentTab()).toBe('自分');
    expect(isInert(mePane())).toBe(true);
    expect(mePane().getAttribute('data-active')).toBe('false');
    expect(detailPane().getAttribute('data-presentation')).toBe('panel');
    expect(isInert(detailPane())).toBe(false);
    fireEvent.click(within(detailPane()).getByRole('button', { name: 'やめる' }));
    await waitFor(() => expect(isInert(mePane())).toBe(false));
    expect(mePane().getAttribute('data-active')).not.toBe('false');
    await waitFor(() =>
      expect(document.activeElement).toBe(within(mePane()).getByRole('button', { name: 'ピアグループを作る' })),
    );
  });

  it('S4-1: 作るの途中で別のタブに替えて「自分」に戻ると、自分のパネルが出て（inert なし）、「ピアグループを作る」を押すと下書きが残っている（S4-1-27）', async () => {
    install();
    await openMain();
    await openCreateFromMe();
    setValue(nameInput(), '下書きの会');
    clickTab('探す・一覧');
    await waitForTab('探す・一覧');
    clickTab('自分');
    await waitForTab('自分');
    expect(isInert(mePane())).toBe(false);
    await openCreateFromMe();
    expect(nameInput().value).toBe('下書きの会');
  });

  it('S4-1: 作るのに成功（応答が届いた時に作るの表示）→ 「つながり」のタブ・広いシートで作ったグループの詳細、フォーカスは「仲間を誘う」の <summary>（S4-1-27）', async () => {
    const api = install();
    await openMain();
    api.on(PATH.network('self'), json(200, NETWORK_SELF_WITH_CREATED));
    await openCreateFromMe();
    setValue(nameInput(), '新しい会');
    setValue(purposeInput(), '目的');
    fireEvent.click(await findInterfaceBox('地域を元気にしたい'));
    fireEvent.click(submitButton());
    await waitForTab('つながり');
    await waitForSheet(true);
    await findDetailHeading(GROUP_CREATED.name);
    expect(sheetSize()).toBe('high');
    const summary = inviteDetails()?.querySelector('summary');
    await waitFor(() => expect(document.activeElement).toBe(summary));
    expect(api.callsOf(PATH2.createGroup)).toHaveLength(1);
  });

  it('S4-1: 作るの応答が届く前にほかのタブへ移っていた時は、応答が届いてもタブ・シート・フォーカスを変えない（S4-1-27）', async () => {
    const api = install();
    const hold = deferred();
    api.on(PATH2.createGroup, () => hold.promise);
    await openMain();
    await openCreateFromMe();
    setValue(nameInput(), '新しい会');
    setValue(purposeInput(), '目的');
    fireEvent.click(await findInterfaceBox('地域を元気にしたい'));
    fireEvent.click(submitButton());
    await waitFor(() => expect(api.callsOf(PATH2.createGroup)).toHaveLength(1));
    clickTab('探す・一覧');
    await waitForTab('探す・一覧');
    const focused = document.activeElement;
    await act(async () => {
      hold.resolve(json(201, GROUP_CREATED));
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(currentTab()).toBe('探す・一覧');
    expect(isSheetOpen()).toBe(false);
    expect(document.activeElement).toBe(focused);
  });

  it('S4-1: ログアウトの送信中は「ログアウト中…」で aria-disabled="true"、失敗はヘッダーの下の帯（role="alert"）に出る（Sprint 1 と同じ）（S4-1-27）', async () => {
    const api = install();
    const hold = deferred();
    api.on(PATH.logout, () => hold.promise);
    await openMain();
    await clickInMe('ログアウト');
    await waitFor(() => expect(within(mePane()).getByRole('button', { name: 'ログアウト中…' })).toBeTruthy());
    const btn = within(mePane()).getByRole('button', { name: 'ログアウト中…' });
    expect(btn.getAttribute('aria-disabled')).toBe('true');
    expect(btn.hasAttribute('disabled')).toBe(false);
    await act(async () => {
      hold.resolve(ERR.dbUnavailable());
    });
    const band = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('.alert-band[role="alert"]');
      expect(el).not.toBeNull();
      return el!;
    });
    expect(text(band)).toContain('データベースに接続できません');
    expect(within(mePane()).getByRole('button', { name: 'ログアウト' })).toBeTruthy();
  });
});

// created は作り直しの回数を見るテスト（App.mobile-tabs.test.tsx）で使う。ここではシートの操作が図を作り直さないことだけ別に確かめる
describe('お知らせ・作るのパネルの間も図を作り直さない（S4-1-04 の補足）', () => {
  it('S4-1: お知らせのタブ・自分のタブ（作るの表示）を開いて戻っても createCy は1回のまま（S4-1-04）', async () => {
    install();
    await openMain();
    await waitFor(() => expect(created.length).toBeGreaterThan(0));
    const before = created.length;
    await openNoticesTab();
    await openCreateFromMe();
    clickTab('つながり');
    await waitForTab('つながり');
    expect(created.length).toBe(before);
  });
});
