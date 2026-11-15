// 申請の操作が 404 で失敗した時に、詳細・一覧を今の状態で静かに取り直すテスト（Sprint 5。T5-3）。受入条件 T5-3-01・T5-3-20
// 画面仕様: docs/design/ui/connections.md §10.1（404 は 409 REQUEST_NOT_PENDING と同じ扱い。403・503・通信の失敗は今のまま）、
//          notifications.md §10.3、detail-pane.md §10.4・§9.3（詳細の静かな取り直し）
// Sprint 4 動作確認 C2 N1: 取り消しが 404 の後、左の一覧は探し直しで「申請中」が消えるが、詳細は「申請しています」のままだった
import { act, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ERR, apiError, deferred, json, stubMatchMedia } from './test/fake-api';
import {
  GROUP_BOUSAI,
  GROUP_ID,
  GROUP_KODOMO,
  GROUP_NAME,
  PATH,
  PATH2,
  PATH3,
  REQUEST_AT,
  REQUEST_ID,
  type GroupDetailFixture,
  type GroupRequestFixture,
  detailWith,
  groupEnd,
  groupRequest,
  installLoggedInWithGroups,
  noticeId,
  noticeList,
  peerEnd,
  requestNotice,
} from './test/fixtures';
import { resetCreated } from './test/cy-registry';
import { connectAlertText, findConnectButton, findNotice, noticeById, requestCards } from './test/connect-screen';
import { findDetailHeading, openNotices, selectGroupFromList } from './test/groups-screen';
import {
  SEARCH,
  peerCandidate,
  peerRow,
  rowItem,
  searchCalls,
  searchResult,
  submitSearch,
  waitForResults,
} from './test/search-screen';
import { detailPane, findDetailName, openMain, selectFromList, text } from './test/screen';
import { clickTab, isSheetOpen, openNoticesTab, waitForTab } from './test/mobile-screen';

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

const NOT_FOUND = () => apiError(404, 'REQUEST_NOT_FOUND', '指定された申請が見つかりません');
const NOT_FOUND_MESSAGE = '指定された申請が見つかりません';
const REFRESH_FAILED = '最新の状態を読み込めませんでした。';

const OUTGOING = detailWith('sato', {
  pendingRequest: { id: REQUEST_ID.toSato, direction: 'outgoing', message: '', createdAt: REQUEST_AT },
});
const INCOMING = detailWith('sato', {
  pendingRequest: { id: REQUEST_ID.fromSato, direction: 'incoming', message: '', createdAt: REQUEST_AT },
});
const NONE = detailWith('sato', { pendingRequest: null });

type PeerCase = { label: string; detail: unknown; button: string; path: string };
const PEER_CASES: PeerCase[] = [
  { label: '申請を取り消す', detail: OUTGOING, button: '申請を取り消す', path: PATH3.cancel(REQUEST_ID.toSato) },
  { label: '承認する', detail: INCOMING, button: '承認する', path: PATH3.accept(REQUEST_ID.fromSato) },
  { label: '辞退する', detail: INCOMING, button: '辞退する', path: PATH3.decline(REQUEST_ID.fromSato) },
];

function installPeer(c: PeerCase) {
  const api = installLoggedInWithGroups();
  api.on(PATH.detail('sato'), json(200, c.detail));
  api.on(c.path, NOT_FOUND);
  return api;
}

describe('ピアの詳細の申請の操作が 404（connections.md §10.1。T5-3-01・T5-3-20 (1)）', () => {
  for (const layout of ['PC', 'スマホ'] as const) {
    for (const c of PEER_CASES) {
      it(`T5-3: ${layout}: 「${c.label}」が 404 → 欄の role="alert" に message、GET /peers/{id} を1回（「詳細を読み込み中…」を出さない）、届いた詳細で「つながりを申請する」になり message は残る。押したボタンが消えたらフォーカスは .connect__state、「申請できる」は状態の文の箱が無いので #detail-title（T5-3-01・T5-3-20 (1)）`, async () => {
        stubMatchMedia(layout === 'PC');
        const api = installPeer(c);
        await openMain();
        if (layout === 'スマホ') clickTab('探す・一覧');
        await selectFromList('sato');
        await findDetailName('sato');
        if (layout === 'スマホ') expect(isSheetOpen()).toBe(true);
        const before = api.callsOf(PATH.detail('sato')).length;
        const refetch = deferred();
        api.on(PATH.detail('sato'), () => refetch.promise);
        const btn = await findConnectButton(c.button);
        btn.focus();
        fireEvent.click(btn);
        await waitFor(() => expect(api.callsOf(c.path)).toHaveLength(1));
        await waitFor(() => expect(connectAlertText()).toContain(NOT_FOUND_MESSAGE));
        await waitFor(() => expect(api.callsOf(PATH.detail('sato'))).toHaveLength(before + 1));
        // 静かな取り直し: 読み込み中の表示を出さない
        expect(text(detailPane())).not.toContain('詳細を読み込み中');
        await act(async () => {
          refetch.resolve(json(200, NONE));
        });
        expect(await findConnectButton('つながりを申請する')).toBeTruthy();
        expect(connectAlertText()).toContain(NOT_FOUND_MESSAGE);
        // 「つながりを申請する」は状態の文（.connect__state）を持たない（connections.md §2.1）。
        // 押したボタンが消え、状態の文も無いので、行き先は詳細の見出し（§2.3 の 409 と同じ決まり）
        expect(detailPane().querySelector('section.connect .connect__state')).toBeNull();
        const title = document.getElementById('detail-title');
        expect(title).not.toBeNull();
        await waitFor(() => expect(document.activeElement).toBe(title));
      });
    }
  }

  for (const [label, reply] of [
    ['403', () => apiError(403, 'FORBIDDEN', 'この操作を行う権限がありません')],
    ['503', () => ERR.dbUnavailable()],
    ['通信の失敗', () => 'unreachable' as const],
  ] as const) {
    it(`T5-3: 「申請を取り消す」が ${label} → 取り直さない（GET /peers/{id} を呼ばない。今のまま）（T5-3-01・T5-3-20 (5)）`, async () => {
      stubMatchMedia(true);
      const api = installLoggedInWithGroups();
      api.on(PATH.detail('sato'), json(200, OUTGOING));
      api.on(PATH3.cancel(REQUEST_ID.toSato), reply);
      await openMain();
      await selectFromList('sato');
      await findDetailName('sato');
      const before = api.callsOf(PATH.detail('sato')).length;
      fireEvent.click(await findConnectButton('申請を取り消す'));
      await waitFor(() => expect(connectAlertText()).not.toBe(''));
      await act(async () => {
        await new Promise((r) => setTimeout(r, 50));
      });
      expect(api.callsOf(PATH.detail('sato'))).toHaveLength(before);
      expect(await findConnectButton('申請を取り消す')).toBeTruthy();
    });
  }

  it('T5-3: 申請の送信の 404 PEER_NOT_FOUND は今のまま（詳細を取り直さない）（T5-3-20 (5)）', async () => {
    stubMatchMedia(true);
    const api = installLoggedInWithGroups();
    api.on(PATH.detail('sato'), json(200, NONE));
    api.on(PATH3.request, ERR.peerNotFound());
    await openMain();
    await selectFromList('sato');
    await findDetailName('sato');
    const before = api.callsOf(PATH.detail('sato')).length;
    fireEvent.click(await findConnectButton('つながりを申請する'));
    fireEvent.click(await findConnectButton('申請を送る'));
    await waitFor(() => expect(api.callsOf(PATH3.request)).toHaveLength(1));
    await waitFor(() => expect(connectAlertText()).toContain('指定された人が見つかりません'));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(api.callsOf(PATH.detail('sato'))).toHaveLength(before);
  });

  it('T5-3: 404 の後の取り直しが失敗した時は今の表示を残し、message の補足に「最新の状態を読み込めませんでした。…」（409 の時と同じ）（T5-3-20 (5)）', async () => {
    stubMatchMedia(true);
    const api = installPeer(PEER_CASES[0]!);
    await openMain();
    await selectFromList('sato');
    await findDetailName('sato');
    api.on(PATH.detail('sato'), ERR.dbUnavailable());
    fireEvent.click(await findConnectButton('申請を取り消す'));
    await waitFor(() => expect(connectAlertText()).toContain(NOT_FOUND_MESSAGE));
    await waitFor(() => expect(connectAlertText()).toContain(REFRESH_FAILED));
    expect(await findDetailName('sato')).toBeTruthy();
  });

  it('T5-3: 探した結果がある時の「申請を取り消す」の 404 → 最後の条件で探し直し、一覧の「申請中」と詳細の状態が食い違わない（スマホ）（T5-3-01）', async () => {
    stubMatchMedia(false);
    const api = installLoggedInWithGroups();
    api.onPath(
      SEARCH,
      json(200, searchResult([peerCandidate('sato', { similarity: 0.5, hop: 2, pending: 'outgoing' })], [])),
    );
    api.on(PATH.detail('sato'), json(200, OUTGOING));
    api.on(PATH3.cancel(REQUEST_ID.toSato), NOT_FOUND);
    await openMain();
    clickTab('探す・一覧');
    submitSearch('防災');
    await waitForResults();
    fireEvent.click(peerRow('sato'));
    await waitForTab('つながり');
    await findDetailName('sato');
    const before = searchCalls(api).length;
    api.onPath(SEARCH, json(200, searchResult([peerCandidate('sato', { similarity: 0.5, hop: 2 })], [])));
    api.on(PATH.detail('sato'), json(200, NONE));
    fireEvent.click(await findConnectButton('申請を取り消す'));
    await waitFor(() => expect(searchCalls(api)).toHaveLength(before + 1));
    expect(await findConnectButton('つながりを申請する')).toBeTruthy();
    await waitFor(() => expect(text(rowItem(peerRow('sato')))).not.toContain('申請中'));
  });
});

describe('ピアグループの詳細の申請の操作が 404（connections.md §10.1。T5-3-20 (2)(3)）', () => {
  beforeEach(() => stubMatchMedia(true));

  async function openGroup(key: 'bousai' | 'kodomo', detail: GroupDetailFixture) {
    const api = installLoggedInWithGroups();
    api.on(PATH2.group(GROUP_ID[key]), json(200, detail));
    await openMain();
    await selectGroupFromList(GROUP_NAME[key]);
    await findDetailHeading(GROUP_NAME[key]);
    return api;
  }

  const MINE_TO_KODOMO: GroupRequestFixture = groupRequest({
    id: 'ffffffff-1000-4000-8000-000000000011',
    from: peerEnd('self'),
    to: groupEnd('kodomo', 2),
    requestedBy: 'self',
  });
  const KODOMO_TO_ME: GroupRequestFixture = groupRequest({
    id: 'ffffffff-1000-4000-8000-000000000012',
    from: groupEnd('kodomo', 2),
    to: peerEnd('self'),
    requestedBy: 'sato',
    votes: { memberCount: 1, canVote: true },
  });

  for (const [label, req, button, path] of [
    ['あなたの申請の取り消し', MINE_TO_KODOMO, '申請を取り消す', PATH3.groupCancel(MINE_TO_KODOMO.id)],
    ['あなたあての申請の承認', KODOMO_TO_ME, '承認する', PATH3.approve(KODOMO_TO_ME.id)],
    ['あなたあての申請の辞退', KODOMO_TO_ME, '辞退する', PATH3.reject(KODOMO_TO_ME.id)],
  ] as const) {
    it(`T5-3: 「つながる」（${label}）が 404 → message を出し、GET /peer-groups/{id} を1回（静かに）取り直す（T5-3-20 (2)）`, async () => {
      const api = await openGroup('kodomo', { ...GROUP_KODOMO, connectionRequests: [req] });
      api.on(path, NOT_FOUND);
      await waitFor(() => expect(requestCards()).toHaveLength(1));
      const before = api.callsOf(PATH2.group(GROUP_ID.kodomo)).length;
      api.on(PATH2.group(GROUP_ID.kodomo), json(200, { ...GROUP_KODOMO, connectionRequests: [] }));
      fireEvent.click(within(requestCards()[0]!).getByRole('button', { name: button }));
      await waitFor(() => expect(api.callsOf(path)).toHaveLength(1));
      await waitFor(() => expect(api.callsOf(PATH2.group(GROUP_ID.kodomo))).toHaveLength(before + 1));
      expect(text(detailPane())).not.toContain('詳細を読み込み中');
    });
  }

  it('T5-3: 「接続の申請」の賛成が 404 → グループの詳細を静かに取り直し、その申請が消えたら一覧の見出しの直後の文が「この申請は見つかりませんでした（もう終わっているか、無くなっています）。」になり、そこへフォーカス（T5-3-20 (3)）', async () => {
    const single = groupRequest({
      id: 'ffffffff-1000-4000-8000-000000000013',
      from: peerEnd('sato'),
      to: groupEnd('bousai', 2),
      requestedBy: 'sato',
      votes: { approvals: 1, canVote: true },
    });
    const api = await openGroup('bousai', { ...GROUP_BOUSAI, connectionRequests: [single] });
    api.on(PATH3.approve(single.id), NOT_FOUND);
    await waitFor(() => expect(requestCards()).toHaveLength(1));
    api.on(PATH2.group(GROUP_ID.bousai), json(200, { ...GROUP_BOUSAI, connectionRequests: [] }));
    fireEvent.click(within(requestCards()[0]!).getByRole('button', { name: '賛成する' }));
    await waitFor(() => expect(api.callsOf(PATH2.group(GROUP_ID.bousai))).toHaveLength(2));
    const note = await waitFor(() => {
      const el = detailPane().querySelector<HTMLElement>('.request-list__note');
      expect(text(el)).toBe('この申請は見つかりませんでした（もう終わっているか、無くなっています）。');
      return el!;
    });
    await waitFor(() => expect(document.activeElement).toBe(note));
    expect(requestCards()).toHaveLength(0);
  });

  it('T5-3: 「接続の申請」の賛成が 403 → 取り直さない（T5-3-20 (5)）', async () => {
    const single = groupRequest({
      id: 'ffffffff-1000-4000-8000-000000000014',
      from: peerEnd('sato'),
      to: groupEnd('bousai', 2),
      requestedBy: 'sato',
      votes: { approvals: 1, canVote: true },
    });
    const api = await openGroup('bousai', { ...GROUP_BOUSAI, connectionRequests: [single] });
    api.on(PATH3.approve(single.id), apiError(403, 'FORBIDDEN', 'この操作を行う権限がありません'));
    await waitFor(() => expect(requestCards()).toHaveLength(1));
    const before = api.callsOf(PATH2.group(GROUP_ID.bousai)).length;
    fireEvent.click(within(requestCards()[0]!).getByRole('button', { name: '賛成する' }));
    await waitFor(() => expect(text(requestCards()[0])).toContain('この操作を行う権限がありません'));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(api.callsOf(PATH2.group(GROUP_ID.bousai))).toHaveLength(before);
  });
});

describe('お知らせの返事が 404（notifications.md §10.3。T5-3-20 (4)）', () => {
  const SATO_REQUEST = requestNotice(
    1,
    'connection_request',
    'sato',
    { id: REQUEST_ID.fromSato, status: 'pending', message: '' },
    false,
  );

  for (const layout of ['PC', 'スマホ'] as const) {
    it(`T5-3: ${layout}: お知らせから承認が 404 → 項目の role="alert" に message、お知らせの一覧を静かに1回取り直す（T5-3-20 (4)）`, async () => {
      stubMatchMedia(layout === 'PC');
      const api = installLoggedInWithGroups();
      api.on(PATH2.notifications, json(200, noticeList([SATO_REQUEST])));
      api.on(PATH2.read, json(200, { unreadCount: 0 }));
      api.on(PATH3.accept(REQUEST_ID.fromSato), NOT_FOUND);
      await openMain();
      if (layout === 'PC') await openNotices();
      else await openNoticesTab();
      const before = api.callsOf(PATH2.notifications).length;
      fireEvent.click(within(await findNotice(noticeId(1))).getByRole('button', { name: '承認する' }));
      await waitFor(() =>
        expect(text(noticeById(noticeId(1)).querySelector('[role="alert"]'))).toContain(NOT_FOUND_MESSAGE),
      );
      await waitFor(() => expect(api.callsOf(PATH2.notifications)).toHaveLength(before + 1));
    });
  }

  it('T5-3: お知らせから承認が 503 → 一覧を取り直さない（T5-3-20 (5)）', async () => {
    stubMatchMedia(true);
    const api = installLoggedInWithGroups();
    api.on(PATH2.notifications, json(200, noticeList([SATO_REQUEST])));
    api.on(PATH2.read, json(200, { unreadCount: 0 }));
    api.on(PATH3.accept(REQUEST_ID.fromSato), ERR.dbUnavailable());
    await openMain();
    await openNotices();
    const before = api.callsOf(PATH2.notifications).length;
    fireEvent.click(within(await findNotice(noticeId(1))).getByRole('button', { name: '承認する' }));
    await waitFor(() =>
      expect(text(noticeById(noticeId(1)).querySelector('[role="alert"]'))).toContain('データベースに接続できません'),
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(api.callsOf(PATH2.notifications)).toHaveLength(before);
  });
});
