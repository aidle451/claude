// 自分の操作の後の探し直しのテスト（Sprint 4 サイクル2）。受入条件 S2-1-25 の (3) の追記（応答の前に欄が外れる形・自動成立）・(4)(a)(b)(c)・(8)
// 仕様: ADR 0011 決定 13 の「サイクル2 設計 追記」、docs/design/ui/search.md §5・§9、notifications.md §9.4、network.md §12.4
//   - 応答が届く前に詳細・お知らせの欄が外れても、応答が成功・409・404 なら探し直す（欄の中の表示の更新だけが「欄が出ている時」）
//   - 自動成立（201 accepted）の図の取り直しも欄に関係なく行う
//   - 409・404 はエラーコードを問わず1回探し直す。エラーの文・ボタンの戻し方は今のまま。失敗の時は図を取り直さない
//   - 403・400・413・401・5xx・通信の失敗では探し直さない。グループのメンバーとしての賛否は、成功でもどの失敗でも探し直さない
//   - 探した結果が無く応答待ちの探すも無い時は、409・404 でも探し直さない
// サイクル1 の (1)〜(7) は App.search-refresh.test.tsx（成功の時）
import { act, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Reply, apiError, deferred, json, stubMatchMedia } from './test/fake-api';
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
  REQUEST_AT,
  REQUEST_ID,
  type NoticeFixture,
  connectionRequestBody,
  detailWith,
  groupEnd,
  groupRequest,
  groupRequestNotice,
  installLoggedInWithGroups,
  invitationNotice,
  noticeId,
  noticeList,
  peerEnd,
  requestNotice,
} from './test/fixtures';
import { latestCy, resetCreated } from './test/cy-registry';
import {
  connectAlertText,
  findConnectButton,
  findNotice,
  mustConnectSection,
  openRequestForm,
  requestCards,
} from './test/connect-screen';
import { findDetailHeading, openNotices, settle } from './test/groups-screen';
import { findDetailName, openMain, selectFromList } from './test/screen';
import {
  SEARCH,
  groupCandidate,
  groupRow,
  matchIds,
  peerCandidate,
  peerRow,
  peerRows,
  searchCalls,
  searchQuery,
  searchResult,
  setKeyword,
  submitSearch,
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

/** 佐藤 花子が「申請が届いています」、高橋 涼は印なし、子どもの居場所づくりが「誘われています」の結果（どれも今の図にいる） */
const BEFORE = searchResult(
  [
    peerCandidate('sato', { similarity: 0.5, hop: 2, pending: 'incoming' }),
    peerCandidate('takahashi', { similarity: 0, hop: 3 }),
  ],
  [groupCandidate('kodomo', { similarity: 0.25, memberCount: 2, invitedBy: 'sato' })],
);
/** 佐藤 花子に印が無い結果（申請を送る前・相手が取り消した後） */
const PLAIN = searchResult(
  [peerCandidate('sato', { similarity: 0.5, hop: 2 }), peerCandidate('takahashi', { similarity: 0, hop: 3 })],
  [groupCandidate('kodomo', { similarity: 0.25, memberCount: 2 })],
);
/** 佐藤 花子が消えた結果（つながった後） */
const NO_SATO = searchResult([peerCandidate('takahashi', { similarity: 0, hop: 3 })], PLAIN.groups);

const SATO_REQUEST: NoticeFixture = requestNotice(
  1,
  'connection_request',
  'sato',
  { id: REQUEST_ID.fromSato, status: 'pending', message: '' },
  false,
);
const KODOMO_INVITE: NoticeFixture = invitationNotice(2, 'kodomo', 'sato', 'pending', false, INVITATION_ID.lab);
/** 自分がメンバーの「防災テックの会」あての佐藤 花子の申請（メンバーとして賛否をする） */
const BOUSAI_VOTE_REQ = groupRequest({
  from: peerEnd('sato'),
  to: groupEnd('bousai', 2),
  requestedBy: 'sato',
  votes: { memberCount: 2, majority: 2, canVote: true },
});
const BOUSAI_VOTE: NoticeFixture = groupRequestNotice(3, 'group_request_received', 'sato', BOUSAI_VOTE_REQ, false);
/** 子どもの居場所づくりから自分（ピア）あての接続の申請（自分というピアとの関係。本人として承認・辞退する） */
const KODOMO_TO_ME_REQ = groupRequest({
  id: GROUP_REQUEST_ID.b,
  from: groupEnd('kodomo', 2),
  to: peerEnd('self'),
  requestedBy: 'sato',
  votes: { memberCount: 1, majority: 1, canVote: true },
});
const KODOMO_TO_ME: NoticeFixture = groupRequestNotice(4, 'group_request_received', 'sato', KODOMO_TO_ME_REQ, false);

const NOTICES = [SATO_REQUEST, KODOMO_INVITE, BOUSAI_VOTE, KODOMO_TO_ME];

function install(result = BEFORE) {
  const api = installLoggedInWithGroups();
  api.on(PATH.me, json(200, { ...ME, unreadNotificationCount: NOTICES.length }));
  api.on(PATH2.notifications, json(200, noticeList(NOTICES)));
  api.on(PATH2.read, json(200, { unreadCount: 0 }));
  api.on(PATH.detail('sato'), json(200, detailWith('sato', { pendingRequest: null })));
  api.on(PATH.detail('takahashi'), json(200, detailWith('takahashi', { pendingRequest: null })));
  api.on(PATH2.group(GROUP_ID.kodomo), json(200, GROUP_KODOMO));
  api.onPath(SEARCH, json(200, result));
  return api;
}

type Api = ReturnType<typeof install>;

const networkCalls = (api: Api) => api.callsOf(PATH.network('self')).length;
const meCalls = (api: Api) => api.callsOf(PATH.me).length;

/** 結果を出す（キーワード「防災」）。その後に入力だけ書き換える（送らない。最後に成功した条件で探し直すことを見るため） */
async function searchThenEdit(api: Api) {
  await openMain();
  submitSearch('防災');
  await waitForResults();
  await waitFor(() => expect(matchIds(latestCy())).toContain(ID.sato));
  setKeyword('書き換えただけ');
  return searchCalls(api).length;
}

async function openSatoDetail() {
  fireEvent.click(peerRow('sato'));
  await findDetailName('sato');
}

async function sendRequestFromDetail() {
  await openRequestForm();
  fireEvent.click(within(mustConnectSection()).getByRole('button', { name: '申請を送る' }));
}

async function openKodomoDetail() {
  fireEvent.click(groupRow('kodomo'));
  await findDetailHeading(GROUP_KODOMO.name);
}

async function sendGroupRequestFromDetail() {
  fireEvent.click(await findConnectButton('このピアグループに接続を申請する'));
  fireEvent.click(await within(mustConnectSection()).findByRole('button', { name: '申請を送る' }));
}

async function clickInNotice(id: string, name: string) {
  await openNotices();
  fireEvent.click(within(await findNotice(id)).getByRole('button', { name }));
}

/** 探し直しがちょうど n 回呼ばれ、しばらく待っても増えない */
async function expectSearchCalls(api: Api, n: number) {
  await waitFor(() => expect(searchCalls(api)).toHaveLength(n));
  await settle(150);
  expect(searchCalls(api)).toHaveLength(n);
}

function lastQuery(api: Api): string[] {
  const calls = searchCalls(api);
  return searchQuery(calls[calls.length - 1]!).q;
}

function liText(row: HTMLElement): string {
  return row.closest('li')?.textContent ?? '';
}

// ---- (3) の追記: 応答の前に欄が外れても探し直す（総合レビュー C1 R1。ADR 0011 サイクル2 設計 追記 5。search.md §5）----
describe('応答の前に詳細・お知らせの欄が外れても探し直す（S2-1-25 (3)。総合レビュー C1 R1）', () => {
  it('S2-1: (3) 詳細から申請 → 応答（201）を止めた状態で一覧の別の候補（高橋 涼）を選ぶ → 201 を返す → GET /search を最後に成功した条件で1回呼ぶ（S2-1-25）', async () => {
    const api = install(PLAIN);
    const hold = deferred();
    api.on(PATH3.request, () => hold.promise);
    const before = await searchThenEdit(api);
    await openSatoDetail();
    await sendRequestFromDetail();
    await waitFor(() => expect(api.callsOf(PATH3.request)).toHaveLength(1));
    fireEvent.click(peerRow('takahashi'));
    await findDetailName('takahashi');
    api.onPath(
      SEARCH,
      json(
        200,
        searchResult(
          [peerCandidate('sato', { similarity: 0.5, hop: 2, pending: 'outgoing' }), PLAIN.peers[1]!],
          PLAIN.groups,
        ),
      ),
    );
    await act(async () => {
      hold.resolve(json(201, connectionRequestBody(REQUEST_ID.toSato, 'self', 'sato', 'pending')));
    });
    await expectSearchCalls(api, before + 1);
    expect(lastQuery(api)).toEqual(['防災']);
    await waitFor(() => expect(liText(peerRow('sato'))).toContain('申請中'));
  });

  it('S2-1: (3) 詳細から申請 → 応答（201）を止めた状態でお知らせを開く → 201 を返す → GET /search を1回呼ぶ（S2-1-25）', async () => {
    const api = install(PLAIN);
    const hold = deferred();
    api.on(PATH3.request, () => hold.promise);
    const before = await searchThenEdit(api);
    await openSatoDetail();
    await sendRequestFromDetail();
    await waitFor(() => expect(api.callsOf(PATH3.request)).toHaveLength(1));
    await openNotices();
    await act(async () => {
      hold.resolve(json(201, connectionRequestBody(REQUEST_ID.toSato, 'self', 'sato', 'pending')));
    });
    await expectSearchCalls(api, before + 1);
    expect(lastQuery(api)).toEqual(['防災']);
  });

  it('S2-1: (3) 相互の申請の自動成立（201 accepted）の応答を止めた状態で別の候補を選ぶ → 返すと GET /search が1回、図の取り直し（GET /peers/{id}/network）が1回、未読件数の取り直し（GET /me）が1回（総合レビュー C1 R1。search.md §5・§9 のメモ (1)）（S2-1-25）', async () => {
    // 一覧では佐藤 花子に「申請が届いています」の印があるが、詳細を開いた時点ではまだ届いていない（pendingRequest: null。install の値のまま）。
    // 詳細には「承認する」が出ず「つながりを申請する」が出るので、その申請で相手の申請と合わさり自動成立する形（相互の申請。CLAUDE.md）
    const api = install(BEFORE);
    const hold = deferred();
    api.on(PATH3.request, () => hold.promise);
    const before = await searchThenEdit(api);
    await openSatoDetail();
    await sendRequestFromDetail();
    await waitFor(() => expect(api.callsOf(PATH3.request)).toHaveLength(1));
    fireEvent.click(peerRow('takahashi'));
    await findDetailName('takahashi');
    await settle(50);
    const netBefore = networkCalls(api);
    const meBefore = meCalls(api);
    api.onPath(SEARCH, json(200, NO_SATO));
    await act(async () => {
      hold.resolve(json(201, connectionRequestBody(REQUEST_ID.toSato, 'self', 'sato', 'accepted')));
    });
    await expectSearchCalls(api, before + 1);
    await waitFor(() => expect(networkCalls(api)).toBe(netBefore + 1));
    await waitFor(() => expect(meCalls(api)).toBe(meBefore + 1));
    await settle(100);
    expect(networkCalls(api)).toBe(netBefore + 1);
    expect(meCalls(api)).toBe(meBefore + 1);
    await waitFor(() => expect(peerRows().some((b) => b.textContent?.includes('佐藤'))).toBe(false));
  });

  it('S2-1: (3) グループの詳細から接続の申請 → 応答（201）を止めた状態で一覧のピアの候補を選ぶ → 201 を返す → GET /search を1回呼ぶ（S2-1-25）', async () => {
    const api = install(PLAIN);
    const hold = deferred();
    api.on(PATH3.groupRequest, () => hold.promise);
    const before = await searchThenEdit(api);
    await openKodomoDetail();
    await sendGroupRequestFromDetail();
    await waitFor(() => expect(api.callsOf(PATH3.groupRequest)).toHaveLength(1));
    fireEvent.click(peerRow('takahashi'));
    await findDetailName('takahashi');
    await act(async () => {
      hold.resolve(json(201, groupRequest({ from: peerEnd('self'), to: groupEnd('kodomo', 2), requestedBy: 'self' })));
    });
    await expectSearchCalls(api, before + 1);
    expect(lastQuery(api)).toEqual(['防災']);
  });
});

// ---- (3) の追記の続き: 返事（取り消し・承認・辞退）の応答の前に欄が外れても、探し直し・図・件数を取り直す ----
// Sprint 4 サイクル3（総合レビュー C2 P-2。コードレビュー C2 提案1 の (1)(2)）。search.md §9 のメモ (1):
// 探し直し・図の取り直し（成立の時）・件数の取り直し（承認・辞退の時）は、欄が出ているかの確かめの前で呼ぶ
describe('返事の応答の前に欄が外れても探し直し・図・件数を取り直す（S2-1-25 (3)。総合レビュー C2 P-2）', () => {
  /** 自分（ピア）から子どもの居場所づくりへの申請（一覧に「申請を取り消す」が出る） */
  const SELF_TO_KODOMO_REQ = groupRequest({
    id: GROUP_REQUEST_ID.c,
    from: peerEnd('self'),
    to: groupEnd('kodomo', 2),
    requestedBy: 'self',
  });

  /** 応答を止めて別の候補（高橋 涼）を選び、欄が外れた後に応答を返す。返した後の探す・図・件数の呼び出しの増えを確かめる */
  async function leaveThenResolve(
    api: Api,
    before: number,
    hold: ReturnType<typeof deferred>,
    reply: Response,
    expected: { network: number; me: number },
  ) {
    fireEvent.click(peerRow('takahashi'));
    await findDetailName('takahashi');
    await settle(50);
    expect(searchCalls(api)).toHaveLength(before);
    const netBefore = networkCalls(api);
    const meBefore = meCalls(api);
    await act(async () => {
      hold.resolve(reply);
    });
    await expectSearchCalls(api, before + 1);
    expect(lastQuery(api)).toEqual(['防災']);
    await waitFor(() => expect(networkCalls(api)).toBe(netBefore + expected.network));
    await waitFor(() => expect(meCalls(api)).toBe(meBefore + expected.me));
    await settle(100);
    expect(networkCalls(api)).toBe(netBefore + expected.network);
    expect(meCalls(api)).toBe(meBefore + expected.me);
  }

  // (1) ピアの詳細の返事（PeerConnectSection.respond）
  for (const [button, direction, path, status, expected] of [
    ['承認する', 'incoming', PATH3.accept, 'accepted', { network: 1, me: 1 }],
    ['辞退する', 'incoming', PATH3.decline, 'declined', { network: 0, me: 1 }],
    ['申請を取り消す', 'outgoing', PATH3.cancel, 'cancelled', { network: 0, me: 0 }],
  ] as const) {
    it(`S2-1: (3) ピアの詳細で「${button}」→ 応答（200 ${status}）を止めた状態で一覧の別の候補を選ぶ → 返すと GET /search 1回・図の取り直し ${expected.network}回・GET /me ${expected.me}回（S2-1-25）`, async () => {
      const id = direction === 'incoming' ? REQUEST_ID.fromSato : REQUEST_ID.toSato;
      const api = install(BEFORE);
      api.on(
        PATH.detail('sato'),
        json(200, detailWith('sato', { pendingRequest: { id, direction, message: '', createdAt: REQUEST_AT } })),
      );
      const hold = deferred();
      api.on(path(id), () => hold.promise);
      const before = await searchThenEdit(api);
      await openSatoDetail();
      api.onPath(SEARCH, json(200, status === 'accepted' ? NO_SATO : PLAIN));
      fireEvent.click(await findConnectButton(button));
      await waitFor(() => expect(api.callsOf(path(id))).toHaveLength(1));
      const body =
        direction === 'incoming'
          ? connectionRequestBody(id, 'sato', 'self', status)
          : connectionRequestBody(id, 'self', 'sato', status);
      await leaveThenResolve(api, before, hold, json(200, body), expected);
    });
  }

  // (2) グループの詳細の「接続の申請」の一覧（RequestList）での本人としての返事
  for (const [button, req, path, status, expected] of [
    ['承認する', KODOMO_TO_ME_REQ, PATH3.approve, 'accepted', { network: 1, me: 1 }],
    ['申請を取り消す', SELF_TO_KODOMO_REQ, PATH3.groupCancel, 'cancelled', { network: 0, me: 0 }],
  ] as const) {
    it(`S2-1: (3) グループの詳細の「接続の申請」で本人として「${button}」→ 応答（200 ${status}）を止めた状態で一覧のピアの候補を選ぶ → 返すと GET /search 1回・図の取り直し ${expected.network}回・GET /me ${expected.me}回（S2-1-25）`, async () => {
      const api = install(PLAIN);
      api.on(
        PATH2.group(GROUP_ID.kodomo),
        json(200, { ...GROUP_KODOMO, connectionRequests: [SELF_TO_KODOMO_REQ, KODOMO_TO_ME_REQ] }),
      );
      const hold = deferred();
      api.on(path(req.id), () => hold.promise);
      const before = await searchThenEdit(api);
      await openKodomoDetail();
      await waitFor(() => expect(requestCards().length).toBeGreaterThan(0));
      const card = requestCards().find((li) => li.getAttribute('data-request-id') === req.id);
      if (!card) throw new Error(`接続の申請の項目（${req.id}）がありません`);
      fireEvent.click(within(card).getByRole('button', { name: button }));
      await waitFor(() => expect(api.callsOf(path(req.id))).toHaveLength(1));
      await leaveThenResolve(api, before, hold, json(200, { ...req, status }), expected);
    });
  }
});

// ---- (8): 409・404 で失敗した時も1回探し直す（ADR 0011 サイクル2 設計 追記。ユーザー決定 2026-11-02。範囲の線引き 10 (2)）----
describe('自分の操作が 409・404 で失敗した時の探し直し（S2-1-25 (8)）', () => {
  it('S2-1: (8)(i) お知らせから「申請が届いています」の人の申請を承認 → 409 REQUEST_NOT_PENDING → 承認の失敗の文が出て、GET /search を最後に成功した条件で1回呼び直し、その人の行の印が応答どおりになる。図は取り直さない（S2-1-25）', async () => {
    const api = install();
    api.on(
      PATH3.accept(REQUEST_ID.fromSato),
      apiError(409, 'REQUEST_NOT_PENDING', 'この申請はすでに取り消されています'),
    );
    const before = await searchThenEdit(api);
    const netBefore = networkCalls(api);
    api.onPath(SEARCH, json(200, PLAIN));
    await clickInNotice(noticeId(1), '承認する');
    await waitFor(() => expect(document.body.textContent ?? '').toContain('この申請はすでに取り消されています'));
    await expectSearchCalls(api, before + 1);
    expect(lastQuery(api)).toEqual(['防災']);
    await waitFor(() => expect(liText(peerRow('sato'))).not.toContain('申請が届いています'));
    expect(networkCalls(api)).toBe(netBefore);
  });

  it('S2-1: (8)(ii) 詳細から申請 → 409 ALREADY_CONNECTED → エラーの文が出て、GET /search を1回呼び直す。図は取り直さない（S2-1-25）', async () => {
    const api = install(PLAIN);
    api.on(PATH3.request, apiError(409, 'ALREADY_CONNECTED', 'すでにつながっています'));
    const before = await searchThenEdit(api);
    await openSatoDetail();
    const netBefore = networkCalls(api);
    api.onPath(SEARCH, json(200, NO_SATO));
    await sendRequestFromDetail();
    await waitFor(() => expect(connectAlertText()).toContain('すでにつながっています'));
    await expectSearchCalls(api, before + 1);
    expect(lastQuery(api)).toEqual(['防災']);
    await waitFor(() => expect(peerRows().some((b) => b.textContent?.includes('佐藤'))).toBe(false));
    expect(networkCalls(api)).toBe(netBefore);
  });

  // エラーコードで分けない（ADR 0011 サイクル2 設計 追記 2）
  for (const [status, code, message] of [
    [409, 'REQUEST_ALREADY_PENDING', 'すでに申請しています'],
    [409, 'PENDING_REQUEST_WITH_GROUP', '返事待ちの接続の申請があります'],
    [404, 'PEER_NOT_FOUND', '指定された人が見つかりません'],
  ] as const) {
    it(`S2-1: (8) 詳細から申請 → ${status} ${code} でも、エラーの文が出て GET /search を1回呼び直す（エラーコードを問わない）（S2-1-25）`, async () => {
      const api = install(PLAIN);
      api.on(PATH3.request, apiError(status, code, message));
      const before = await searchThenEdit(api);
      await openSatoDetail();
      await sendRequestFromDetail();
      await waitFor(() => expect(connectAlertText()).toContain(message));
      await expectSearchCalls(api, before + 1);
    });
  }

  it('S2-1: (8)(iii) お知らせから誘いを承認（参加する）→ 409 INVITATION_NOT_PENDING → GET /search を1回呼び直す（S2-1-25）', async () => {
    const api = install();
    api.on(PATH2.accept(INVITATION_ID.lab), apiError(409, 'INVITATION_NOT_PENDING', 'この誘いはすでに終わっています'));
    const before = await searchThenEdit(api);
    await clickInNotice(noticeId(2), '参加する');
    await waitFor(() => expect(document.body.textContent ?? '').toContain('この誘いはすでに終わっています'));
    await expectSearchCalls(api, before + 1);
    expect(lastQuery(api)).toEqual(['防災']);
  });

  it('S2-1: (8) お知らせからグループから自分あての接続の申請を承認（本人として）→ 409 REQUEST_NOT_PENDING → GET /search を1回呼び直す（メンバーとしての賛否ではない）（S2-1-25）', async () => {
    const api = install();
    api.on(PATH3.approve(KODOMO_TO_ME_REQ.id), apiError(409, 'REQUEST_NOT_PENDING', 'この申請はすでに終わっています'));
    const before = await searchThenEdit(api);
    await clickInNotice(noticeId(4), '承認する');
    await waitFor(() => expect(api.callsOf(PATH3.approve(KODOMO_TO_ME_REQ.id))).toHaveLength(1));
    await expectSearchCalls(api, before + 1);
  });

  it('S2-1: (8)(iv) グループの詳細から接続の申請 → 409 CONNECT_OWN_GROUP → エラーの文が出て、GET /search を1回呼び直す（S2-1-25）', async () => {
    const api = install(PLAIN);
    api.on(PATH3.groupRequest, apiError(409, 'CONNECT_OWN_GROUP', '自分がメンバーのグループには申請できません'));
    const before = await searchThenEdit(api);
    await openKodomoDetail();
    await sendGroupRequestFromDetail();
    await waitFor(() => expect(connectAlertText()).toContain('自分がメンバーのグループには申請できません'));
    await expectSearchCalls(api, before + 1);
  });

  it('S2-1: (8)(v) 詳細から申請の取り消し → 404 REQUEST_NOT_FOUND → GET /search を1回呼び直す（S2-1-25）', async () => {
    const api = install(
      searchResult([peerCandidate('sato', { similarity: 0.5, hop: 2, pending: 'outgoing' })], PLAIN.groups),
    );
    api.on(
      PATH.detail('sato'),
      json(
        200,
        detailWith('sato', {
          pendingRequest: { id: REQUEST_ID.toSato, direction: 'outgoing', message: '', createdAt: REQUEST_AT },
        }),
      ),
    );
    api.on(PATH3.cancel(REQUEST_ID.toSato), apiError(404, 'REQUEST_NOT_FOUND', '指定された申請が見つかりません'));
    const before = await searchThenEdit(api);
    await openSatoDetail();
    api.onPath(SEARCH, json(200, PLAIN));
    fireEvent.click(await findConnectButton('申請を取り消す'));
    await waitFor(() => expect(api.callsOf(PATH3.cancel(REQUEST_ID.toSato))).toHaveLength(1));
    await expectSearchCalls(api, before + 1);
    expect(lastQuery(api)).toEqual(['防災']);
    await waitFor(() => expect(liText(peerRow('sato'))).not.toContain('申請中'));
  });

  // テスト設計レビュー C2 要修正2: お知らせ・ピアの詳細の catch のほかの分岐（エラーコードを問わないことの確かめ。search.md §5・§9 のメモ (2)）
  it('S2-1: (8) お知らせから誘いを承認（参加する）→ 409 PENDING_REQUEST_WITH_GROUP → エラーの文が出て、GET /search を最後に成功した条件で1回呼び直す（S2-1-25）', async () => {
    const api = install();
    api.on(
      PATH2.accept(INVITATION_ID.lab),
      apiError(409, 'PENDING_REQUEST_WITH_GROUP', 'このグループとの間に返事待ちの接続の申請があります'),
    );
    const before = await searchThenEdit(api);
    await clickInNotice(noticeId(2), '参加する');
    await waitFor(() =>
      expect(document.body.textContent ?? '').toContain('このグループとの間に返事待ちの接続の申請があります'),
    );
    await expectSearchCalls(api, before + 1);
    expect(lastQuery(api)).toEqual(['防災']);
  });

  it('S2-1: (8) お知らせからピアの申請を承認 → 404 REQUEST_NOT_FOUND → GET /search を1回呼び直す。図は取り直さない（S2-1-25）', async () => {
    const api = install();
    api.on(PATH3.accept(REQUEST_ID.fromSato), apiError(404, 'REQUEST_NOT_FOUND', '指定された申請が見つかりません'));
    const before = await searchThenEdit(api);
    const netBefore = networkCalls(api);
    api.onPath(SEARCH, json(200, PLAIN));
    await clickInNotice(noticeId(1), '承認する');
    await waitFor(() => expect(api.callsOf(PATH3.accept(REQUEST_ID.fromSato))).toHaveLength(1));
    await expectSearchCalls(api, before + 1);
    expect(lastQuery(api)).toEqual(['防災']);
    await waitFor(() => expect(liText(peerRow('sato'))).not.toContain('申請が届いています'));
    expect(networkCalls(api)).toBe(netBefore);
  });

  for (const [button, path] of [
    ['承認する', PATH3.accept],
    ['辞退する', PATH3.decline],
  ] as const) {
    it(`S2-1: (8) ピアの詳細で届いた申請を「${button}」→ 409 REQUEST_NOT_PENDING → エラーの文が出て、GET /search を1回呼び直す（S2-1-25）`, async () => {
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
      api.on(path(REQUEST_ID.fromSato), apiError(409, 'REQUEST_NOT_PENDING', 'この申請はすでに取り消されています'));
      const before = await searchThenEdit(api);
      await openSatoDetail();
      api.onPath(SEARCH, json(200, PLAIN));
      fireEvent.click(await findConnectButton(button));
      await waitFor(() => expect(connectAlertText()).toContain('この申請はすでに取り消されています'));
      await expectSearchCalls(api, before + 1);
      expect(lastQuery(api)).toEqual(['防災']);
    });
  }

  it('S2-1: (8)(vi) 利用者の探す（条件 B）が応答待ちの間に、お知らせからの承認が 409 → その応答待ちの条件 B で1回呼び直し、止めていた B の前の応答は捨てる（S2-1-25 (6)）', async () => {
    const api = install();
    api.on(
      PATH3.accept(REQUEST_ID.fromSato),
      apiError(409, 'REQUEST_NOT_PENDING', 'この申請はすでに取り消されています'),
    );
    await openMain();
    submitSearch('A');
    await waitForResults();
    const holdB = deferred();
    let n = 0;
    api.onPath(SEARCH, () => (++n === 1 ? holdB.promise : json(200, PLAIN)));
    submitSearch('B');
    await waitFor(() => expect(n).toBe(1));
    const before = searchCalls(api).length;
    await clickInNotice(noticeId(1), '承認する');
    await waitFor(() => expect(searchCalls(api)).toHaveLength(before + 1));
    expect(lastQuery(api)).toEqual(['B']);
    // 探し直しの応答（PLAIN。佐藤 花子に印なし）が先に出る
    await waitFor(() => expect(liText(peerRow('sato'))).not.toContain('申請が届いています'));
    // 止めていた B の前の応答（BEFORE。「申請が届いています」あり）を後から返しても、画面は PLAIN のまま（捨てる）
    await act(async () => {
      holdB.resolve(json(200, BEFORE));
    });
    await settle(150);
    expect(searchCalls(api)).toHaveLength(before + 1);
    expect(liText(peerRow('sato'))).not.toContain('申請が届いています');
  });

  it('S2-1: (8)(vii) 詳細から申請 → 応答（409）を止めた状態で一覧の別の候補を選ぶ → 409 が届いた時に GET /search を1回呼ぶ（S2-1-25）', async () => {
    const api = install(PLAIN);
    const hold = deferred();
    api.on(PATH3.request, () => hold.promise);
    const before = await searchThenEdit(api);
    await openSatoDetail();
    await sendRequestFromDetail();
    await waitFor(() => expect(api.callsOf(PATH3.request)).toHaveLength(1));
    fireEvent.click(peerRow('takahashi'));
    await findDetailName('takahashi');
    await settle(50);
    expect(searchCalls(api)).toHaveLength(before);
    await act(async () => {
      hold.resolve(apiError(409, 'ALREADY_CONNECTED', 'すでにつながっています'));
    });
    await expectSearchCalls(api, before + 1);
    expect(lastQuery(api)).toEqual(['防災']);
  });

  it('S2-1: (8)(vii) お知らせから承認 → 応答（409）を止めた状態で一覧の候補を選ぶ（お知らせの欄が外れる）→ 409 が届いた時に GET /search を1回呼ぶ（S2-1-25）', async () => {
    const api = install();
    const hold = deferred();
    api.on(PATH3.accept(REQUEST_ID.fromSato), () => hold.promise);
    const before = await searchThenEdit(api);
    await clickInNotice(noticeId(1), '承認する');
    await waitFor(() => expect(api.callsOf(PATH3.accept(REQUEST_ID.fromSato))).toHaveLength(1));
    fireEvent.click(peerRow('takahashi'));
    await findDetailName('takahashi');
    await settle(50);
    expect(searchCalls(api)).toHaveLength(before);
    await act(async () => {
      hold.resolve(apiError(409, 'REQUEST_NOT_PENDING', 'この申請はすでに取り消されています'));
    });
    await expectSearchCalls(api, before + 1);
  });
});

// ---- グループの詳細の「接続の申請」の一覧（connections.md §6）での 409・404（テスト設計レビュー C2 要修正1）----
// search.md §5: 自分（ピア）とグループの間の接続の取り消し・自分あての申請の承認・辞退は 409・404 で1回探し直す。
// 同じ一覧の中でも、グループのメンバーとしての賛成・反対は 409・404 でも探し直さない（§9 のメモ (2)。同じ approve・reject の API）
describe('グループの詳細の「接続の申請」の一覧での 409・404（S2-1-25 (8)・(4)(a)(c)）', () => {
  /** 自分（ピア）から子どもの居場所づくりへの申請（自分が申請した人。一覧に「申請を取り消す」が出る） */
  const SELF_TO_KODOMO_REQ = groupRequest({
    id: GROUP_REQUEST_ID.c,
    from: peerEnd('self'),
    to: groupEnd('kodomo', 2),
    requestedBy: 'self',
  });
  /** 子どもの居場所づくりから、自分がメンバーの防災テックの会への申請（相手側の段階。メンバーとして「賛成する」「反対する」） */
  const KODOMO_TO_BOUSAI_REQ = groupRequest({
    id: GROUP_REQUEST_ID.a,
    from: groupEnd('kodomo', 2),
    to: groupEnd('bousai', 2),
    requestedBy: 'sato',
    votes: { canVote: true },
  });

  function installKodomoRequests(result = PLAIN) {
    const api = install(result);
    api.on(
      PATH2.group(GROUP_ID.kodomo),
      json(200, { ...GROUP_KODOMO, connectionRequests: [SELF_TO_KODOMO_REQ, KODOMO_TO_BOUSAI_REQ, KODOMO_TO_ME_REQ] }),
    );
    return api;
  }

  function cardById(id: string): HTMLElement {
    const card = requestCards().find((li) => li.getAttribute('data-request-id') === id);
    if (!card) throw new Error(`接続の申請の項目（${id}）がありません`);
    return card;
  }

  async function clickInCard(id: string, name: string) {
    await waitFor(() => expect(requestCards().length).toBeGreaterThan(0));
    fireEvent.click(within(cardById(id)).getByRole('button', { name }));
  }

  const CALL_AGAIN: [string, () => Reply][] = [
    ['404 REQUEST_NOT_FOUND', () => apiError(404, 'REQUEST_NOT_FOUND', '指定された申請が見つかりません')],
    ['409 REQUEST_NOT_PENDING', () => apiError(409, 'REQUEST_NOT_PENDING', 'この申請はすでに終わっています')],
  ];

  for (const [label, reply] of CALL_AGAIN) {
    it(`S2-1: (8) 自分（ピア）からグループへの申請を一覧で「申請を取り消す」→ ${label} → GET /search を最後に成功した条件で1回呼び直す（S2-1-25）`, async () => {
      const api = installKodomoRequests();
      api.on(PATH3.groupCancel(SELF_TO_KODOMO_REQ.id), () => reply());
      const before = await searchThenEdit(api);
      await openKodomoDetail();
      await clickInCard(SELF_TO_KODOMO_REQ.id, '申請を取り消す');
      await waitFor(() => expect(api.callsOf(PATH3.groupCancel(SELF_TO_KODOMO_REQ.id))).toHaveLength(1));
      await expectSearchCalls(api, before + 1);
      expect(lastQuery(api)).toEqual(['防災']);
    });

    it(`S2-1: (8) グループから自分（ピア）あての申請を一覧で本人として「承認する」→ ${label} → GET /search を1回呼び直す（メンバーとしての賛否ではない）（S2-1-25）`, async () => {
      const api = installKodomoRequests();
      api.on(PATH3.approve(KODOMO_TO_ME_REQ.id), () => reply());
      const before = await searchThenEdit(api);
      await openKodomoDetail();
      await clickInCard(KODOMO_TO_ME_REQ.id, '承認する');
      await waitFor(() => expect(api.callsOf(PATH3.approve(KODOMO_TO_ME_REQ.id))).toHaveLength(1));
      await expectSearchCalls(api, before + 1);
    });
  }

  for (const [label, reply] of [
    ['403 FORBIDDEN', () => apiError(403, 'FORBIDDEN', 'この操作はできません')],
    ['503 DB_UNAVAILABLE', () => apiError(503, 'DB_UNAVAILABLE', 'データベースに接続できません')],
  ] as [string, () => Reply][]) {
    it(`S2-1: (4)(c) 一覧での「申請を取り消す」が ${label} で終わった時は、結果があっても GET /search を呼ばない（S2-1-25）`, async () => {
      const api = installKodomoRequests();
      api.on(PATH3.groupCancel(SELF_TO_KODOMO_REQ.id), () => reply());
      const before = await searchThenEdit(api);
      await openKodomoDetail();
      await clickInCard(SELF_TO_KODOMO_REQ.id, '申請を取り消す');
      await waitFor(() => expect(api.callsOf(PATH3.groupCancel(SELF_TO_KODOMO_REQ.id))).toHaveLength(1));
      await settle(200);
      expect(searchCalls(api)).toHaveLength(before);
    });
  }

  for (const [button, path] of [
    ['賛成する', PATH3.approve],
    ['反対する', PATH3.reject],
  ] as const) {
    for (const [label, reply] of [
      ['409 ALREADY_VOTED', () => apiError(409, 'ALREADY_VOTED', 'すでに賛否をしています')],
      ['409 REQUEST_NOT_PENDING', () => apiError(409, 'REQUEST_NOT_PENDING', 'この申請はすでに終わっています')],
      ['404 REQUEST_NOT_FOUND', () => apiError(404, 'REQUEST_NOT_FOUND', '指定された申請が見つかりません')],
    ] as [string, () => Reply][]) {
      it(`S2-1: (4)(a) 一覧でグループのメンバーとしての「${button}」が ${label} で失敗しても、結果があっても GET /search を呼ばない（S2-1-25）`, async () => {
        const api = installKodomoRequests();
        api.on(path(KODOMO_TO_BOUSAI_REQ.id), () => reply());
        const before = await searchThenEdit(api);
        await openKodomoDetail();
        await clickInCard(KODOMO_TO_BOUSAI_REQ.id, button);
        await waitFor(() => expect(api.callsOf(path(KODOMO_TO_BOUSAI_REQ.id))).toHaveLength(1));
        await settle(200);
        expect(searchCalls(api)).toHaveLength(before);
      });
    }
  }
});

// ---- (4): 呼ばない時（成功・失敗とも。search.md §5「呼ばない時」）----
describe('探し直さない時（S2-1-25 (4)）', () => {
  const MEMBER_FAILURES: [string, () => Reply][] = [
    ['409 ALREADY_VOTED', () => apiError(409, 'ALREADY_VOTED', 'すでに賛否をしています')],
    ['409 REQUEST_NOT_PENDING', () => apiError(409, 'REQUEST_NOT_PENDING', 'この申請はすでに終わっています')],
    ['404 REQUEST_NOT_FOUND', () => apiError(404, 'REQUEST_NOT_FOUND', '指定された申請が見つかりません')],
    ['403 FORBIDDEN', () => apiError(403, 'FORBIDDEN', 'この操作はできません')],
    ['503 DB_UNAVAILABLE', () => apiError(503, 'DB_UNAVAILABLE', 'データベースに接続できません')],
    ['通信の失敗', () => 'unreachable'],
  ];
  for (const [button, path] of [
    ['賛成する', PATH3.approve],
    ['反対する', PATH3.reject],
  ] as const) {
    for (const [label, reply] of MEMBER_FAILURES) {
      it(`S2-1: (4)(a) グループのメンバーとしての「${button}」が ${label} で失敗しても、結果があっても GET /search を呼ばない（S2-1-25）`, async () => {
        const api = install();
        api.on(path(BOUSAI_VOTE_REQ.id), () => reply());
        const before = await searchThenEdit(api);
        await clickInNotice(noticeId(3), button);
        await waitFor(() => expect(api.callsOf(path(BOUSAI_VOTE_REQ.id))).toHaveLength(1));
        await settle(200);
        expect(searchCalls(api)).toHaveLength(before);
      });
    }
  }

  it('S2-1: (4)(b) 探した結果が無く応答待ちの探すも無い時は、お知らせからの承認が 409 でも、詳細からの申請が 409 でも GET /search を呼ばない（S2-1-25）', async () => {
    const api = install();
    api.on(
      PATH3.accept(REQUEST_ID.fromSato),
      apiError(409, 'REQUEST_NOT_PENDING', 'この申請はすでに取り消されています'),
    );
    api.on(PATH3.request, apiError(409, 'ALREADY_CONNECTED', 'すでにつながっています'));
    await openMain();
    await clickInNotice(noticeId(1), '承認する');
    await waitFor(() => expect(api.callsOf(PATH3.accept(REQUEST_ID.fromSato))).toHaveLength(1));
    await selectFromList('sato');
    await findDetailName('sato');
    await sendRequestFromDetail();
    await waitFor(() => expect(connectAlertText()).toContain('すでにつながっています'));
    await settle(200);
    expect(searchCalls(api)).toHaveLength(0);
  });

  // テスト設計レビュー C2 提案: 404 でも呼ばない（search.md §9 のメモ「結果が無い時は 404 でも 0回」）
  it('S2-1: (4)(b) 探した結果が無く応答待ちの探すも無い時は、お知らせからの承認が 404 でも、詳細からの取り消しが 404 でも GET /search を呼ばない（S2-1-25）', async () => {
    const api = install();
    api.on(PATH3.accept(REQUEST_ID.fromSato), apiError(404, 'REQUEST_NOT_FOUND', '指定された申請が見つかりません'));
    api.on(
      PATH.detail('sato'),
      json(
        200,
        detailWith('sato', {
          pendingRequest: { id: REQUEST_ID.toSato, direction: 'outgoing', message: '', createdAt: REQUEST_AT },
        }),
      ),
    );
    api.on(PATH3.cancel(REQUEST_ID.toSato), apiError(404, 'REQUEST_NOT_FOUND', '指定された申請が見つかりません'));
    await openMain();
    await clickInNotice(noticeId(1), '承認する');
    await waitFor(() => expect(api.callsOf(PATH3.accept(REQUEST_ID.fromSato))).toHaveLength(1));
    await selectFromList('sato');
    await findDetailName('sato');
    fireEvent.click(await findConnectButton('申請を取り消す'));
    await waitFor(() => expect(api.callsOf(PATH3.cancel(REQUEST_ID.toSato))).toHaveLength(1));
    await settle(200);
    expect(searchCalls(api)).toHaveLength(0);
  });

  const SEND_FAILURES: [string, () => Reply][] = [
    ['403 FORBIDDEN', () => apiError(403, 'FORBIDDEN', 'この操作はできません')],
    ['400 VALIDATION_ERROR', () => apiError(400, 'VALIDATION_ERROR', '入力が正しくありません')],
    ['413 PAYLOAD_TOO_LARGE', () => apiError(413, 'PAYLOAD_TOO_LARGE', '送る内容が大きすぎます')],
    ['401 UNAUTHENTICATED', () => apiError(401, 'UNAUTHENTICATED', 'ログインしてください')],
    ['500 INTERNAL_ERROR', () => apiError(500, 'INTERNAL_ERROR', 'サーバーでエラーが発生しました')],
    ['503 DB_UNAVAILABLE', () => apiError(503, 'DB_UNAVAILABLE', 'データベースに接続できません')],
    ['通信の失敗', () => 'unreachable'],
  ];
  for (const [label, reply] of SEND_FAILURES) {
    it(`S2-1: (4)(c) 詳細から申請が ${label} で終わった時は、結果があっても GET /search を呼ばない（S2-1-25）`, async () => {
      const api = install(PLAIN);
      api.on(PATH3.request, () => reply());
      const before = await searchThenEdit(api);
      await openSatoDetail();
      await sendRequestFromDetail();
      await waitFor(() => expect(api.callsOf(PATH3.request)).toHaveLength(1));
      await settle(200);
      expect(searchCalls(api)).toHaveLength(before);
    });
  }

  for (const [label, reply] of SEND_FAILURES.filter(([l]) => /403|503|通信/.test(l))) {
    it(`S2-1: (4)(c) お知らせからの承認・グループの詳細からの接続の申請が ${label} で終わった時も GET /search を呼ばない（S2-1-25）`, async () => {
      const api = install(PLAIN);
      api.on(PATH3.accept(REQUEST_ID.fromSato), () => reply());
      api.on(PATH3.groupRequest, () => reply());
      const before = await searchThenEdit(api);
      await clickInNotice(noticeId(1), '承認する');
      await waitFor(() => expect(api.callsOf(PATH3.accept(REQUEST_ID.fromSato))).toHaveLength(1));
      await openKodomoDetail();
      await sendGroupRequestFromDetail();
      await waitFor(() => expect(api.callsOf(PATH3.groupRequest)).toHaveLength(1));
      await settle(200);
      expect(searchCalls(api)).toHaveLength(before);
    });
  }
});
