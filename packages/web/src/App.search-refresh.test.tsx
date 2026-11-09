// 自分の操作で結果が変わった後の探し直しの画面のテスト。受入条件 S2-1-25（ADR 0011 決定 13・network.md §12.4）
// 画面仕様: docs/design/ui/search.md §3.1（自動の探し直しの件数の文）・§4（読み込み中を出さない・応答の順）・§5（呼ぶ時・呼ばない時・使う条件）、
//          notifications.md §9.4
import { act, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ERR, deferred, json, stubMatchMedia } from './test/fake-api';
import {
  GROUP_ID,
  GROUP_KODOMO,
  GROUP_REQUEST_ID,
  ID,
  INVITATION_ID,
  ME,
  PATH,
  PATH2,
  PATH3,
  REQUEST_ID,
  type NoticeFixture,
  connectionRequestBody,
  detailWith,
  groupEnd,
  groupRequest,
  groupRequestNotice,
  installLoggedInWithGroups,
  invitationBody,
  invitationNotice,
  noticeId,
  noticeList,
  peerEnd,
  requestNotice,
} from './test/fixtures';
import { latestCy, resetCreated } from './test/cy-registry';
import {
  findConnectButton,
  findNotice,
  mustConnectSection,
  openRequestForm,
  requestCards,
} from './test/connect-screen';
import { findDetailHeading, openNotices, settle } from './test/groups-screen';
import { findDetailName, openMain } from './test/screen';
import {
  SEARCH,
  conditionText,
  groupCandidate,
  groupRows,
  matchIds,
  peerCandidate,
  peerRow,
  peerRows,
  searchCalls,
  searchQuery,
  searchResult,
  setKeyword,
  sideText,
  submitSearch,
  summaryText,
  waitForResults,
} from './test/search-screen';

vi.mock('./graph/createCy', async () => {
  const m = await import('./test/cy-registry');
  return { createCy: await m.loadFakeCreateCy() };
});

beforeEach(() => {
  stubMatchMedia(true);
  resetCreated();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** 佐藤 花子が「申請が届いています」、子どもの居場所づくりが「誘われています」の結果（どちらも今の図にいる） */
const BEFORE = searchResult(
  [
    peerCandidate('sato', { similarity: 0.5, hop: 2, pending: 'incoming' }),
    peerCandidate('takahashi', { similarity: 0, hop: 3 }),
  ],
  [groupCandidate('kodomo', { similarity: 0.25, memberCount: 2, invitedBy: 'sato' })],
);
/** 承認の後: 佐藤 花子が1次になって消えた */
const AFTER_PEER = searchResult(
  [peerCandidate('takahashi', { similarity: 0, hop: 3 })],
  [groupCandidate('kodomo', { similarity: 0.25, memberCount: 2, invitedBy: 'sato' })],
);
/** 誘いの承認の後: 子どもの居場所づくりのメンバーになって消えた */
const AFTER_GROUP = searchResult(BEFORE.peers, []);
/** 辞退の後: 佐藤 花子の印が消えた（件数は同じ） */
const AFTER_DECLINE = searchResult(
  [peerCandidate('sato', { similarity: 0.5, hop: 2 }), peerCandidate('takahashi', { similarity: 0, hop: 3 })],
  BEFORE.groups,
);

const SATO_REQUEST: NoticeFixture = requestNotice(
  1,
  'connection_request',
  'sato',
  { id: REQUEST_ID.fromSato, status: 'pending', message: '' },
  false,
);
const KODOMO_INVITE: NoticeFixture = invitationNotice(2, 'kodomo', 'sato', 'pending', false, INVITATION_ID.lab);
/** 自分がメンバーの「防災テックの会」あての佐藤 花子の申請（メンバーとして賛否をする） */
const BOUSAI_VOTE: NoticeFixture = groupRequestNotice(
  3,
  'group_request_received',
  'sato',
  groupRequest({
    from: peerEnd('sato'),
    to: groupEnd('bousai', 2),
    requestedBy: 'sato',
    votes: { memberCount: 2, majority: 2, canVote: true },
  }),
  false,
);

function install(list: NoticeFixture[] = [SATO_REQUEST, KODOMO_INVITE, BOUSAI_VOTE]) {
  const api = installLoggedInWithGroups();
  api.on(PATH.me, json(200, { ...ME, unreadNotificationCount: list.filter((n) => !n.read).length }));
  api.on(PATH2.notifications, json(200, noticeList(list)));
  api.on(PATH2.read, json(200, { unreadCount: 0 }));
  api.on(
    PATH3.accept(REQUEST_ID.fromSato),
    json(200, connectionRequestBody(REQUEST_ID.fromSato, 'sato', 'self', 'accepted')),
  );
  api.on(
    PATH3.decline(REQUEST_ID.fromSato),
    json(200, connectionRequestBody(REQUEST_ID.fromSato, 'sato', 'self', 'declined')),
  );
  api.on(
    PATH2.accept(INVITATION_ID.lab),
    json(200, invitationBody(INVITATION_ID.lab, 'kodomo', 'sato', 'self', 'accepted', 3)),
  );
  api.on(
    PATH2.decline(INVITATION_ID.lab),
    json(200, invitationBody(INVITATION_ID.lab, 'kodomo', 'sato', 'self', 'declined', 2)),
  );
  const voted = groupRequest({
    from: peerEnd('sato'),
    to: groupEnd('bousai', 2),
    requestedBy: 'sato',
    votes: { memberCount: 2, majority: 2, approvals: 1, myVote: 'approve', canVote: false },
  });
  api.on(PATH3.approve(voted.id), json(200, voted));
  api.on(
    PATH3.reject(voted.id),
    json(200, { ...voted, votes: { ...voted.votes, approvals: 0, rejections: 1, myVote: 'reject' } }),
  );
  api.onPath(SEARCH, json(200, BEFORE));
  return api;
}

async function clickInNotice(id: string, name: string) {
  await openNotices();
  fireEvent.click(within(await findNotice(id)).getByRole('button', { name }));
}

describe('お知らせからの返事の後の探し直し（search.md §5・notifications.md §9.4。S2-1-25）', () => {
  it('S2-1: (1) お知らせから「申請が届いています」の佐藤 花子の申請を承認 → 最後に成功した条件（書き換えただけの入力ではない）で GET /search を1回呼び直し、佐藤 花子が一覧から消え、図の強調も消える（S2-1-25）', async () => {
    const api = install();
    await openMain();
    submitSearch('防災');
    await waitForResults();
    await waitFor(() => expect(matchIds(latestCy())).toContain(ID.sato));
    // 書き換えただけで送っていない
    setKeyword('書き換えた言葉');
    api.onPath(SEARCH, json(200, AFTER_PEER));
    const before = searchCalls(api).length;
    await clickInNotice(noticeId(1), '承認する');
    await waitFor(() => expect(searchCalls(api)).toHaveLength(before + 1));
    expect(searchQuery(searchCalls(api)[before]!).q).toEqual(['防災']);
    await waitFor(() => expect(peerRows().some((b) => b.textContent?.includes('佐藤'))).toBe(false));
    await waitFor(() => expect(matchIds(latestCy())).not.toContain(ID.sato));
    await settle(100);
    expect(searchCalls(api)).toHaveLength(before + 1);
    expect(conditionText()).toBe('条件: キーワード「防災」');
  });

  it('S2-1: (2) お知らせから「誘われています」のグループの誘いを承認（参加する）→ 1回呼び直し、そのグループが一覧から消え、四角の強調も消える（S2-1-25）', async () => {
    const api = install();
    await openMain();
    submitSearch();
    await waitForResults();
    await waitFor(() => expect(matchIds(latestCy())).toContain(GROUP_ID.kodomo));
    api.onPath(SEARCH, json(200, AFTER_GROUP));
    const before = searchCalls(api).length;
    await clickInNotice(noticeId(2), '参加する');
    await waitFor(() => expect(searchCalls(api)).toHaveLength(before + 1));
    await waitFor(() => expect(groupRows()).toHaveLength(0));
    await waitFor(() => expect(matchIds(latestCy())).not.toContain(GROUP_ID.kodomo));
  });

  for (const [label, id, button] of [
    ['つながりの申請を辞退', 1, '辞退する'],
    ['誘いを辞退', 2, '辞退する'],
  ] as const) {
    it(`S2-1: (3) お知らせから${label} → 1回呼び直し、行の印が応答どおりに替わる（S2-1-25）`, async () => {
      const api = install();
      await openMain();
      submitSearch();
      await waitForResults();
      api.onPath(SEARCH, json(200, AFTER_DECLINE));
      const before = searchCalls(api).length;
      await clickInNotice(noticeId(id), button);
      await waitFor(() => expect(searchCalls(api)).toHaveLength(before + 1));
      await waitFor(() => expect(peerRow('sato').closest('li')?.textContent ?? '').not.toContain('申請が届いています'));
      await settle(100);
      expect(searchCalls(api)).toHaveLength(before + 1);
    });
  }

  it('S2-1: (3) 詳細から申請（201）→ 1回呼び直す。続けて取り消す → もう1回呼び直す（S2-1-25）', async () => {
    const api = install([]);
    api.onPath(SEARCH, json(200, searchResult([peerCandidate('sato', { similarity: 0.5, hop: 2 })], [])));
    api.on(PATH.detail('sato'), json(200, detailWith('sato', { pendingRequest: null })));
    api.on(PATH3.request, json(201, connectionRequestBody(REQUEST_ID.toSato, 'self', 'sato', 'pending')));
    api.on(
      PATH3.cancel(REQUEST_ID.toSato),
      json(200, connectionRequestBody(REQUEST_ID.toSato, 'self', 'sato', 'cancelled')),
    );
    await openMain();
    submitSearch();
    await waitForResults();
    fireEvent.click(peerRow('sato'));
    await findDetailName('sato');
    const before = searchCalls(api).length;
    api.onPath(
      SEARCH,
      json(200, searchResult([peerCandidate('sato', { similarity: 0.5, hop: 2, pending: 'outgoing' })], [])),
    );
    await openRequestForm();
    fireEvent.click(within(mustConnectSection()).getByRole('button', { name: '申請を送る' }));
    await waitFor(() => expect(searchCalls(api)).toHaveLength(before + 1));
    await waitFor(() => expect(peerRow('sato').closest('li')?.textContent ?? '').toContain('申請中'));
    api.onPath(SEARCH, json(200, searchResult([peerCandidate('sato', { similarity: 0.5, hop: 2 })], [])));
    fireEvent.click(await findConnectButton('申請を取り消す'));
    await waitFor(() => expect(searchCalls(api)).toHaveLength(before + 2));
  });

  it('S2-1: (3) グループの詳細から接続の申請（201）→ 1回呼び直す。続けて「接続の申請」の項目から取り消す → もう1回呼び直す（S2-1-25）', async () => {
    const api = install([]);
    api.on(PATH2.group(GROUP_ID.kodomo), json(200, GROUP_KODOMO));
    const mine = groupRequest({ from: peerEnd('self'), to: groupEnd('kodomo', 2), requestedBy: 'self' });
    api.on(PATH3.groupRequest, json(201, mine));
    api.on(PATH3.groupCancel(GROUP_REQUEST_ID.a), json(200, { ...mine, status: 'cancelled' }));
    await openMain();
    submitSearch();
    await waitForResults();
    fireEvent.click(
      within(document.querySelector('.side-pane') as HTMLElement)
        .getAllByRole('button')
        .find((b) => b.getAttribute('data-kind') === 'group')!,
    );
    await findDetailHeading(GROUP_KODOMO.name);
    const before = searchCalls(api).length;
    fireEvent.click(await findConnectButton('このピアグループに接続を申請する'));
    fireEvent.click(await within(mustConnectSection()).findByRole('button', { name: '申請を送る' }));
    await waitFor(() => expect(api.callsOf(PATH3.groupRequest)).toHaveLength(1));
    await waitFor(() => expect(searchCalls(api)).toHaveLength(before + 1));
    // グループの申請の取り消し（テスト設計レビュー C1 要修正。受入条件 (3) の「グループの詳細から…取り消し」）
    await waitFor(() => expect(requestCards()).toHaveLength(1));
    fireEvent.click(within(requestCards()[0]!).getByRole('button', { name: '申請を取り消す' }));
    await waitFor(() => expect(api.callsOf(PATH3.groupCancel(GROUP_REQUEST_ID.a))).toHaveLength(1));
    await waitFor(() => expect(searchCalls(api)).toHaveLength(before + 2));
    await settle(100);
    expect(searchCalls(api)).toHaveLength(before + 2);
  });

  for (const [button, path] of [
    ['賛成する', PATH3.approve],
    ['反対する', PATH3.reject],
  ] as const) {
    it(`S2-1: (4) グループのメンバーとして「${button}」を押した時は、結果があっても GET /search を呼ばない（S2-1-25）`, async () => {
      const api = install();
      await openMain();
      submitSearch();
      await waitForResults();
      const before = searchCalls(api).length;
      await clickInNotice(noticeId(3), button);
      await waitFor(() => expect(api.callsOf(path(BOUSAI_VOTE.groupRequest!.id))).toHaveLength(1));
      await settle(100);
      expect(searchCalls(api)).toHaveLength(before);
    });
  }

  it('S2-1: (4) 探した結果が無く応答待ちの探すも無い時は、承認しても GET /search を呼ばない。「結果を消す」の後も呼ばない（S2-1-25・S2-1-26）', async () => {
    const api = install();
    await openMain();
    await clickInNotice(noticeId(2), '参加する');
    await waitFor(() => expect(api.callsOf(PATH2.accept(INVITATION_ID.lab))).toHaveLength(1));
    await settle(100);
    expect(searchCalls(api)).toHaveLength(0);
    submitSearch();
    await waitForResults();
    fireEvent.click(
      within(document.querySelector('.side-pane') as HTMLElement).getByRole('button', { name: '結果を消す' }),
    );
    await clickInNotice(noticeId(1), '承認する');
    await waitFor(() => expect(api.callsOf(PATH3.accept(REQUEST_ID.fromSato))).toHaveLength(1));
    await settle(100);
    expect(searchCalls(api)).toHaveLength(1);
  });

  it('S2-1: (5) 呼び直しが失敗（503）→ 利用者が探して失敗した時と同じ見せ方（一覧と図の強調を消し、エラーの文と「もう一度探す」）（S2-1-25）', async () => {
    const api = install();
    await openMain();
    submitSearch();
    await waitForResults();
    api.onPath(SEARCH, ERR.dbUnavailable());
    await clickInNotice(noticeId(1), '承認する');
    await waitFor(() => expect(sideText()).toContain('データベースに接続できません'));
    expect(peerRows()).toHaveLength(0);
    expect(
      within(document.querySelector('.side-pane') as HTMLElement).getByRole('button', { name: 'もう一度探す' }),
    ).toBeTruthy();
    await waitFor(() => expect(matchIds(latestCy())).toEqual([]));
  });

  it('S2-1: (6) 条件 A の結果がある状態で条件 B を送り（応答待ち）、その間に承認 → GET /search を条件 B で呼び直し、B の前の応答は捨て、一覧・条件の行・件数は B の新しい応答になる（S2-1-25）', async () => {
    const api = install();
    await openMain();
    submitSearch('A');
    await waitForResults();
    const oldB = deferred();
    const newB = deferred();
    let n = 0;
    api.onPath(SEARCH, () => (++n === 1 ? oldB.promise : newB.promise));
    const summaryA = summaryText();
    submitSearch('B');
    await waitFor(() => expect(n).toBe(1));
    await clickInNotice(noticeId(1), '承認する');
    await waitFor(() => expect(n).toBe(2));
    const calls = searchCalls(api);
    expect(searchQuery(calls[calls.length - 1]!).q).toEqual(['B']);
    // B の前の応答（0件）は捨てる: 届いても一覧・件数は A の結果のまま（テスト設計レビュー C1 提案）
    await act(async () => {
      oldB.resolve(json(200, searchResult([], [])));
    });
    await settle();
    expect(peerRows()).toHaveLength(BEFORE.peers.length);
    expect(summaryText()).toBe(summaryA);
    await act(async () => {
      newB.resolve(json(200, AFTER_PEER));
    });
    await waitFor(() => expect(conditionText()).toBe('条件: キーワード「B」'));
    expect(peerRows()).toHaveLength(1);
    expect(summaryText()).toMatch(/ピア 1人・ピアグループ 1個/);
  });

  it('S2-1: (6) 初めての探すの応答待ちの間に承認しても、その条件で1回呼び直し、新しい応答を使う（S2-1-25）', async () => {
    const api = install();
    const first = deferred();
    const second = deferred();
    let n = 0;
    api.onPath(SEARCH, () => (++n === 1 ? first.promise : second.promise));
    await openMain();
    submitSearch('防災');
    await waitFor(() => expect(n).toBe(1));
    await clickInNotice(noticeId(1), '承認する');
    await waitFor(() => expect(n).toBe(2));
    expect(searchQuery(searchCalls(api)[1]!).q).toEqual(['防災']);
    // 新しい応答が先に届き、前の応答が後から届いても替わらない（テスト設計レビュー C1 提案）
    await act(async () => {
      second.resolve(json(200, AFTER_PEER));
    });
    await waitFor(() => expect(peerRows()).toHaveLength(1));
    expect(summaryText()).toBe('ピア 1人・ピアグループ 1個が見つかりました。');
    await act(async () => {
      first.resolve(json(200, BEFORE));
    });
    await settle();
    expect(peerRows()).toHaveLength(1);
    expect(summaryText()).toBe('ピア 1人・ピアグループ 1個が見つかりました。');
  });

  it('S2-1: (7) 自動の探し直しの間は「探しています…」を出さず前の一覧を残す。件数が前と同じなら件数の文は替わらない（S2-1-25）', async () => {
    const api = install();
    await openMain();
    submitSearch();
    await waitForResults();
    const summaryBefore = summaryText();
    const hold = deferred();
    api.onPath(SEARCH, () => hold.promise);
    await clickInNotice(noticeId(1), '辞退する');
    await waitFor(() => expect(searchCalls(api).length).toBeGreaterThanOrEqual(2));
    expect(sideText()).not.toContain('探しています…');
    expect(peerRows()).toHaveLength(2);
    await act(async () => {
      hold.resolve(json(200, AFTER_DECLINE));
    });
    await waitFor(() => expect(peerRow('sato').closest('li')?.textContent ?? '').not.toContain('申請が届いています'));
    expect(summaryText()).toBe(summaryBefore);
  });

  it('S2-1: (7) 件数が違えば「探した結果を新しくしました。ピア 1人・ピアグループ 1個です。」（S2-1-25）', async () => {
    const api = install();
    await openMain();
    submitSearch();
    await waitForResults();
    api.onPath(SEARCH, json(200, AFTER_PEER));
    await clickInNotice(noticeId(1), '承認する');
    await waitFor(() => expect(summaryText()).toBe('探した結果を新しくしました。ピア 1人・ピアグループ 1個です。'));
  });
});
