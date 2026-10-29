// 未読の件数の取り直し（30秒ごと）と、お知らせの一覧を出している時の新着の案内の画面のテスト。受入条件 FB2-4-20・FB2-4-21
// 画面仕様: docs/design/ui/notifications.md §8.5（間隔 30秒・隠れている間は呼ばない・見えたらすぐ1回・重ねない・失敗は黙る・401・
// 一覧を出している時は GET /notifications で比べ、一覧は差し替えず「新しいお知らせが届いています。」と「読み込む」）
// 時計は vi.useFakeTimers（shouldAdvanceTime: 画面の待ち合わせ waitFor が動くように実時間でも少し進む）で差し替え、30秒は手で進める。
// 文書の見える・隠れるは document.visibilityState を差し替え、visibilitychange を送って作る
import { act, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ERR, UNREACHABLE_MESSAGE, deferred, json, stubMatchMedia } from './test/fake-api';
import {
  ME,
  PATH,
  PATH2,
  PATH3,
  REQUEST_ID,
  type NoticeFixture,
  connectionRequestBody,
  createdNotice,
  groupEnd,
  groupRequest,
  groupRequestNotice,
  installLoggedInWithGroups,
  noticeId,
  noticeList,
  peerEnd,
  requestNotice,
} from './test/fixtures';
import { resetCreated } from './test/cy-registry';
import { findNotice, noticeById } from './test/connect-screen';
import { badgeText, header, noticeItems, openNotices } from './test/groups-screen';
import {
  currentScreen,
  detailPane,
  findDetailName,
  openMain,
  selectFromList,
  text,
  waitForScreen,
} from './test/screen';

vi.mock('./graph/createCy', async () => {
  const m = await import('./test/cy-registry');
  return { createCy: await m.loadFakeCreateCy() };
});

const INTERVAL = 30_000;

let visibility: 'visible' | 'hidden' = 'visible';

beforeEach(() => {
  stubMatchMedia(true);
  resetCreated();
  visibility = 'visible';
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => visibility === 'hidden' });
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function setVisibility(v: 'visible' | 'hidden') {
  visibility = v;
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

/**
 * GET /me が呼ばれた偽の時刻（Date.now()）を控える。unread を書き換えると次の応答の件数が変わる。
 * 「まだ呼ばない」を、実時間がどれだけ偽の時計に足されたかに左右されずに確かめるため（テスト設計レビュー C1 指摘4）
 */
function recordMeTimes(api: ReturnType<typeof install>, unread: number) {
  const rec = { times: [] as number[], unread };
  api.on(PATH.me, () => {
    rec.times.push(Date.now());
    return json(200, { ...ME, unreadNotificationCount: rec.unread });
  });
  return rec;
}

function install(unread = 1, list: NoticeFixture[] = []) {
  const api = installLoggedInWithGroups();
  api.on(PATH.me, json(200, { ...ME, unreadNotificationCount: unread }));
  api.on(PATH2.notifications, json(200, noticeList(list)));
  return api;
}

describe('未読の件数の取り直し（notifications.md §8.5。FB2-4-20）', () => {
  it('FB2-4: ログインして表示した後、操作しないまま30秒ごとに GET /me が1回ずつ呼ばれ、件数の表示がその応答の unreadNotificationCount になる（FB2-4-20）', async () => {
    const api = install(1);
    const me = recordMeTimes(api, 1);
    // 時計が始まるのは画面を出した後なので、出す前の偽の時刻を下限として控える
    const t0 = Date.now();
    await openMain();
    await waitFor(() => expect(badgeText()).toBe('1'));
    const base = me.times.length;
    me.unread = 4;
    // まだ呼ばない（間隔の半分。実時間の揺れは 15秒の余裕に収まる）
    await advance(INTERVAL / 2);
    expect(me.times).toHaveLength(base);
    await advance(INTERVAL / 2 + 1_000);
    expect(me.times).toHaveLength(base + 1);
    // 偽の時計の上で、1回目の取り直しは画面を出す前の時刻から30秒以上たってから（実時間の余裕に頼らない確かめ。テスト設計レビュー C1 指摘4）
    expect(me.times[base]! - t0).toBeGreaterThanOrEqual(INTERVAL);
    await waitFor(() => expect(badgeText()).toBe('4'));
    me.unread = 7;
    await advance(INTERVAL);
    expect(me.times).toHaveLength(base + 2);
    expect(me.times[base + 1]! - me.times[base]!).toBeGreaterThanOrEqual(INTERVAL);
    await waitFor(() => expect(badgeText()).toBe('7'));
  });

  it('FB2-4: 文書が隠れている間は呼ばれない。見える状態に戻るとすぐ1回呼ばれ、その後また30秒ごと（FB2-4-20）', async () => {
    const api = install(1);
    const me = recordMeTimes(api, 1);
    await openMain();
    const base = me.times.length;
    setVisibility('hidden');
    await advance(INTERVAL * 3);
    expect(me.times).toHaveLength(base);
    setVisibility('visible');
    await advance(100);
    expect(me.times).toHaveLength(base + 1);
    // まだ呼ばない（間隔の半分）
    await advance(INTERVAL / 2);
    expect(me.times).toHaveLength(base + 1);
    await advance(INTERVAL / 2 + 1_000);
    expect(me.times).toHaveLength(base + 2);
    // 偽の時計の上で、見えた時の1回から次の1回まで30秒以上あく（テスト設計レビュー C1 指摘4）
    expect(me.times[base + 1]! - me.times[base]!).toBeGreaterThanOrEqual(INTERVAL);
  });

  for (const [label, reply, message] of [
    ['503', () => ERR.dbUnavailable(), 'データベースに接続できません'],
    ['API_UNREACHABLE', () => 'unreachable' as const, UNREACHABLE_MESSAGE],
  ] as const) {
    it(`FB2-4: 取り直しが ${label} → 件数の表示は前の値のまま、エラーの表示は出ず、次の間隔でまた呼ぶ（FB2-4-20）`, async () => {
      const api = install(3);
      await openMain();
      await waitFor(() => expect(badgeText()).toBe('3'));
      const base = api.callsOf(PATH.me).length;
      api.on(PATH.me, reply);
      await advance(INTERVAL + 500);
      expect(api.callsOf(PATH.me)).toHaveLength(base + 1);
      expect(badgeText()).toBe('3');
      expect(text(document.body)).not.toContain(message);
      expect(currentScreen()).toBe('main');
      api.on(PATH.me, json(200, { ...ME, unreadNotificationCount: 5 }));
      await advance(INTERVAL);
      expect(api.callsOf(PATH.me)).toHaveLength(base + 2);
      await waitFor(() => expect(badgeText()).toBe('5'));
    });
  }

  it('FB2-4: ログアウトすると呼ばれなくなる（FB2-4-20）', async () => {
    const api = install(1);
    await openMain();
    fireEvent.click(within(header()).getByRole('button', { name: 'ログアウト' }));
    await waitForScreen('login');
    const base = api.callsOf(PATH.me).length;
    await advance(INTERVAL * 3);
    expect(api.callsOf(PATH.me)).toHaveLength(base);
  });

  it('FB2-4: 前の取り直しの応答を待っている間は次を重ねて呼ばない（FB2-4-20）', async () => {
    const api = install(1);
    await openMain();
    const base = api.callsOf(PATH.me).length;
    const slow = deferred();
    api.on(PATH.me, () => slow.promise);
    await advance(INTERVAL + 500);
    expect(api.callsOf(PATH.me)).toHaveLength(base + 1);
    await advance(INTERVAL * 2);
    expect(api.callsOf(PATH.me)).toHaveLength(base + 1);
    await act(async () => {
      slow.resolve(json(200, { ...ME, unreadNotificationCount: 2 }));
    });
    await waitFor(() => expect(badgeText()).toBe('2'));
  });

  it('FB2-4: 取り直しが 401 → ログイン画面（「ログインが解除されました。…」）になり、その後は呼ばれない（FB2-4-20）', async () => {
    const api = install(1);
    await openMain();
    api.on(PATH.me, ERR.unauthenticated());
    await advance(INTERVAL + 500);
    await waitForScreen('login');
    await waitFor(() =>
      expect(text(document.body)).toContain('ログインが解除されました。もう一度、一覧から選んでログインしてください。'),
    );
    const base = api.callsOf(PATH.me).length;
    await advance(INTERVAL * 3);
    expect(api.callsOf(PATH.me)).toHaveLength(base);
  });
});

/** 一覧の上の新着の案内（p.notice-view__fresh） */
function freshNotice(): HTMLElement | null {
  return detailPane().querySelector<HTMLElement>('.notice-view__fresh');
}

const SATO_REQ = { id: REQUEST_ID.fromSato, status: 'pending' as const, message: '' };

describe('お知らせの一覧を出している時の取り直し（notifications.md §8.5。FB2-4-21）', () => {
  it('FB2-4: 一覧を出している時は、30秒ごとの取り直しで GET /me ではなく GET /notifications が1回呼ばれ、一覧は差し替わらない。件数の表示は応答の unreadCount（FB2-4-21）', async () => {
    const shown = [createdNotice(1, 'kodomo', 'sato', false)];
    const api = install(1, shown);
    await openMain();
    await openNotices();
    await findNotice(noticeId(1));
    const me = api.callsOf(PATH.me).length;
    const list = api.callsOf(PATH2.notifications).length;
    api.on(
      PATH2.notifications,
      json(200, { ...noticeList([createdNotice(2, 'bousai', 'suzuki', false), ...shown]), unreadCount: 8 }),
    );
    await advance(INTERVAL + 500);
    expect(api.callsOf(PATH2.notifications)).toHaveLength(list + 1);
    expect(api.callsOf(PATH.me)).toHaveLength(me);
    expect(noticeItems()).toHaveLength(1);
    await waitFor(() => expect(badgeText()).toBe('8'));
  });

  it('FB2-4: (a) 応答に表示中に無い id がある →「新しいお知らせが届いています。」とボタン「読み込む」が出る（role="status"）（FB2-4-21）', async () => {
    const shown = [createdNotice(1, 'kodomo', 'sato', false)];
    const api = install(1, shown);
    await openMain();
    await openNotices();
    await findNotice(noticeId(1));
    expect(freshNotice()).toBeNull();
    api.on(PATH2.notifications, json(200, noticeList([createdNotice(2, 'bousai', 'suzuki', false), ...shown])));
    await advance(INTERVAL + 500);
    await waitFor(() => expect(text(freshNotice())).toContain('新しいお知らせが届いています。'));
    expect(freshNotice()!.getAttribute('role') === 'status' || freshNotice()!.closest('[role="status"]') !== null).toBe(
      true,
    );
    expect(within(detailPane()).getByRole('button', { name: '読み込む' })).toBeTruthy();
  });

  it('FB2-4: (b) 表示中の返事待ちの項目が応答で返事待ちでない → 案内が出る（FB2-4-21）', async () => {
    const pending = requestNotice(1, 'connection_request', 'sato', SATO_REQ, false);
    const api = install(1, [pending]);
    await openMain();
    await openNotices();
    await findNotice(noticeId(1));
    api.on(
      PATH2.notifications,
      json(
        200,
        noticeList([{ ...pending, read: true, actionRequired: false, request: { ...SATO_REQ, status: 'cancelled' } }]),
      ),
    );
    await advance(INTERVAL + 500);
    await waitFor(() => expect(text(freshNotice())).toContain('新しいお知らせが届いています。'));
  });

  it('FB2-4: 未読の件数が同じで中身が入れ替わった時（返事待ちの1件が既読になり、結果の1件が未読で届く）も出る（FB2-4-21）', async () => {
    const req = groupRequest({
      from: peerEnd('sato'),
      to: groupEnd('bousai', 4),
      requestedBy: 'sato',
      votes: { canVote: true },
    });
    const received = groupRequestNotice(1, 'group_request_received', 'sato', req, false);
    const api = install(1, [received]);
    await openMain();
    await openNotices();
    await findNotice(noticeId(1));
    const result = groupRequestNotice(2, 'group_request_accepted', 'suzuki', { ...req, status: 'accepted' }, false);
    api.on(PATH2.notifications, json(200, noticeList([result, { ...received, read: true, actionRequired: false }])));
    await advance(INTERVAL + 500);
    await waitFor(() => expect(text(freshNotice())).toContain('新しいお知らせが届いています。'));
    expect(badgeText()).toBe('1');
  });

  it('FB2-4: どちらにも当たらない時は出ない（FB2-4-21）', async () => {
    const shown = [createdNotice(1, 'kodomo', 'sato', false)];
    const api = install(1, shown);
    await openMain();
    await openNotices();
    await findNotice(noticeId(1));
    const before = api.callsOf(PATH2.notifications).length;
    await advance(INTERVAL + 500);
    expect(api.callsOf(PATH2.notifications)).toHaveLength(before + 1);
    expect(text(freshNotice())).toBe('');
  });

  it('FB2-4: 「読み込む」を押すと読み込み中を出して一覧が新しくなる。案内は押すまで消えない（次の取り直しで (a)(b) に当たらなくなっても残る）（FB2-4-21）', async () => {
    const shown = [createdNotice(1, 'kodomo', 'sato', false)];
    const fresh = createdNotice(2, 'bousai', 'suzuki', false);
    const api = install(1, shown);
    await openMain();
    await openNotices();
    await findNotice(noticeId(1));
    api.on(PATH2.notifications, json(200, noticeList([fresh, ...shown])));
    await advance(INTERVAL + 500);
    await waitFor(() => expect(text(freshNotice())).toContain('新しいお知らせが届いています。'));
    // 次の取り直しでは表示中と同じ一覧（(a)(b) に当たらない）でも、案内は残る
    api.on(PATH2.notifications, json(200, noticeList(shown)));
    await advance(INTERVAL);
    expect(text(freshNotice())).toContain('新しいお知らせが届いています。');
    const reload = deferred();
    api.on(PATH2.notifications, () => reload.promise);
    fireEvent.click(within(detailPane()).getByRole('button', { name: '読み込む' }));
    await waitFor(() => expect(text(detailPane())).toContain('お知らせを読み込み中…'));
    await act(async () => {
      reload.resolve(json(200, noticeList([fresh, ...shown])));
    });
    await waitFor(() => expect(noticeItems()).toHaveLength(2));
    expect(text(freshNotice())).toBe('');
  });

  it('FB2-4: 案内は「お知らせ」を押して一覧を開き直すと消える（取り直した一覧が出て、案内は無い）（テスト設計レビュー C1 提案9）（FB2-4-21）', async () => {
    const shown = [createdNotice(1, 'kodomo', 'sato', false)];
    const fresh = createdNotice(2, 'bousai', 'suzuki', false);
    const api = install(1, shown);
    await openMain();
    await openNotices();
    await findNotice(noticeId(1));
    api.on(PATH2.notifications, json(200, noticeList([fresh, ...shown])));
    await advance(INTERVAL + 500);
    await waitFor(() => expect(text(freshNotice())).toContain('新しいお知らせが届いています。'));
    const before = api.callsOf(PATH2.notifications).length;
    await openNotices();
    await waitFor(() => expect(api.callsOf(PATH2.notifications).length).toBeGreaterThan(before));
    await waitFor(() => expect(noticeItems()).toHaveLength(2));
    expect(freshNotice()).toBeNull();
  });

  it('FB2-4: 案内は一覧を閉じて（人を選んで詳細に替える）から開き直しても出ない（テスト設計レビュー C1 提案9）（FB2-4-21）', async () => {
    const shown = [createdNotice(1, 'kodomo', 'sato', false)];
    const fresh = createdNotice(2, 'bousai', 'suzuki', false);
    const api = install(1, shown);
    await openMain();
    await openNotices();
    await findNotice(noticeId(1));
    api.on(PATH2.notifications, json(200, noticeList([fresh, ...shown])));
    await advance(INTERVAL + 500);
    await waitFor(() => expect(text(freshNotice())).toContain('新しいお知らせが届いています。'));
    await selectFromList('suzuki');
    await findDetailName('suzuki');
    expect(freshNotice()).toBeNull();
    await openNotices();
    await waitFor(() => expect(noticeItems()).toHaveLength(2));
    expect(freshNotice()).toBeNull();
  });

  it('FB2-4: 自分が送信中の項目は (b) の比べる対象にしない（承認の応答待ちの間の取り直しで、その項目が返事待ちでなくなっていても案内を出さない）（FB2-4-21）', async () => {
    const pending = requestNotice(1, 'connection_request', 'sato', SATO_REQ, false);
    const api = install(1, [pending]);
    const accept = deferred();
    api.on(PATH3.accept(REQUEST_ID.fromSato), () => accept.promise);
    await openMain();
    await openNotices();
    fireEvent.click(within(await findNotice(noticeId(1))).getByRole('button', { name: '承認する' }));
    api.on(
      PATH2.notifications,
      json(
        200,
        noticeList([{ ...pending, read: true, actionRequired: false, request: { ...SATO_REQ, status: 'accepted' } }]),
      ),
    );
    await advance(INTERVAL + 500);
    expect(text(freshNotice())).toBe('');
    await act(async () => {
      accept.resolve(json(200, connectionRequestBody(REQUEST_ID.fromSato, 'sato', 'self', 'accepted')));
    });
    await waitFor(() => expect(text(noticeById(noticeId(1)))).toContain('つながりました'));
  });

  it('FB2-4: 図・詳細を出している時は GET /me のままで、案内は出ない（FB2-4-21）', async () => {
    const api = install(1, [createdNotice(1, 'kodomo', 'sato', false)]);
    await openMain();
    await selectFromList('sato');
    await findDetailName('sato');
    const list = api.callsOf(PATH2.notifications).length;
    const me = api.callsOf(PATH.me).length;
    await advance(INTERVAL + 500);
    expect(api.callsOf(PATH.me)).toHaveLength(me + 1);
    expect(api.callsOf(PATH2.notifications)).toHaveLength(list);
    expect(freshNotice()).toBeNull();
  });
});
