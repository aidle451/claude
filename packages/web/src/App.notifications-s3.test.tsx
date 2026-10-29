// お知らせの Sprint 3 の画面のテスト（11種・折りたたみ・1件ずつ既読・申請と接続の申請への返事・誘いの承認の後の取り直し）。
// 受入条件 T3-1-20・FB2-6-20・FB2-6-21・FB2-3-20・S3-2-20〜S3-2-23・PG-7-32（お知らせの部分）・PG-7-35 (2)・PG-7-36・S3-1-23（お知らせの返事）
// 画面仕様: docs/design/ui/notifications.md §8（§8.1 種類と文言・§8.2 折りたたみ・§8.3 既読・§8.4 返事）
// 前提: 一覧の項目の見出しの行は button.notice__toggle（aria-expanded・aria-controls="notice-<id>-body"）、開いた中身は div.notice__body（閉じている時は hidden）
import { act, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ERR, UNREACHABLE_MESSAGE, apiError, deferred, json, stubMatchMedia } from './test/fake-api';
import {
  GROUP_ID,
  GROUP_NAME,
  ID,
  INVITATION_ID,
  ME,
  NAME,
  NETWORK_SELF,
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
  invitationBody,
  invitationNotice,
  invitationResultNotice,
  noticeId,
  noticeList,
  peerEnd,
  requestNotice,
} from './test/fixtures';
import { latestCy, resetCreated, selectedIds } from './test/cy-registry';
import { findNotice, looksUnread, noticeBody, noticeById, noticeToggle } from './test/connect-screen';
import { badgeText, findDetailHeading, noticeItems, openNotices, settle } from './test/groups-screen';
import { detailPane, findDetailName, graphStatus, openMain, text } from './test/screen';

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
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** ログイン済み・未読 unread 件・お知らせの一覧 list。既読の応答の件数は reads の値（手元で数え直した値と違う値で確かめる） */
function install(unread: number, list: NoticeFixture[], readCount = 42) {
  const api = installLoggedInWithGroups();
  api.on(PATH.me, json(200, { ...ME, unreadNotificationCount: unread }));
  api.on(PATH2.notifications, json(200, noticeList(list)));
  api.on(PATH2.read, json(200, { unreadCount: readCount }));
  return api;
}

const SATO_REQ = { id: REQUEST_ID.fromSato, status: 'pending' as const, message: '子ども食堂の取り組みについて' };

function satoRequestNotice(read = false) {
  return requestNotice(1, 'connection_request', 'sato', SATO_REQ, read);
}

/** 防災テックの会（4人）あての佐藤 花子からの申請（段階 to。自分は賛否できる） */
function bousaiReceived(n = 2) {
  return groupRequestNotice(
    n,
    'group_request_received',
    'sato',
    groupRequest({
      from: peerEnd('sato'),
      to: groupEnd('bousai', 4),
      requestedBy: 'sato',
      votes: { memberCount: 4, majority: 3, approvals: 1, canVote: true },
    }),
    false,
  );
}

/** 11種を1件ずつ（T3-1-20） */
function elevenKinds(): NoticeFixture[] {
  const toLab = groupRequest({ from: groupEnd('bousai', 4), to: groupEnd('lab', 3), requestedBy: 'suzuki' });
  return [
    createdNotice(10, 'kodomo', 'sato', false),
    invitationNotice(11, 'lab', 'kimura', 'pending', false),
    invitationResultNotice(12, 'group_invitation_accepted', 'bousai', 'sato', false),
    invitationResultNotice(13, 'group_invitation_declined', 'bousai', 'tanaka', true),
    requestNotice(14, 'connection_request', 'sato', SATO_REQ, false),
    requestNotice(
      15,
      'connection_request_accepted',
      'takahashi',
      { ...SATO_REQ, id: REQUEST_ID.toSato, status: 'accepted' },
      false,
    ),
    requestNotice(
      16,
      'connection_request_declined',
      'kimura',
      { ...SATO_REQ, id: REQUEST_ID.fromKimura, status: 'declined' },
      true,
    ),
    groupRequestNotice(
      17,
      'group_request_proposed',
      'suzuki',
      {
        ...toLab,
        stage: 'from',
        votes: { ...toLab.votes, side: 'from', memberCount: 4, majority: 3, approvals: 1, canVote: true },
      },
      false,
    ),
    bousaiReceived(18),
    groupRequestNotice(19, 'group_request_accepted', 'kimura', { ...toLab, status: 'accepted' }, false),
    groupRequestNotice(
      20,
      'group_request_declined',
      'takahashi',
      { ...toLab, status: 'declined', stage: 'from' },
      false,
    ),
  ];
}

describe('11種の文言と返事の操作（notifications.md §8.1。T3-1-20）', () => {
  it('T3-1: 11種を1件ずつ含む一覧 → それぞれ種類の文言・きっかけの人の名前・対象が出る（T3-1-20）', async () => {
    install(5, elevenKinds());
    await openMain();
    await openNotices();
    await waitFor(() => expect(noticeItems()).toHaveLength(11));
    const expectations: [number, string, string[]][] = [
      [10, '新しいピアグループ', [NAME.sato, GROUP_NAME.kodomo]],
      [11, '誘い', [NAME.kimura, GROUP_NAME.lab]],
      [12, '誘いの返事', [NAME.sato, GROUP_NAME.bousai, 'メンバーになりました']],
      [13, '誘いの返事', [NAME.tanaka, GROUP_NAME.bousai, '辞退しました']],
      [14, 'つながりの申請', [NAME.sato]],
      [15, 'つながりの申請の結果', [NAME.takahashi, '承認しました']],
      [16, 'つながりの申請の結果', [NAME.kimura, '辞退しました']],
      [17, 'グループからの申請', [NAME.suzuki, GROUP_NAME.bousai, GROUP_NAME.lab]],
      [18, '接続の申請', [NAME.sato, GROUP_NAME.bousai]],
      [19, '接続の申請の結果', [GROUP_NAME.bousai, GROUP_NAME.lab, '成立しました', NAME.kimura]],
      [20, '接続の申請の結果', [GROUP_NAME.bousai, GROUP_NAME.lab, '取りやめになりました', NAME.takahashi]],
    ];
    for (const [n, kind, words] of expectations) {
      const li = noticeById(noticeId(n));
      const head = text(noticeToggle(li));
      expect(head, `お知らせ ${n}`).toContain(kind);
      for (const w of words) expect(head, `お知らせ ${n} の「${w}」`).toContain(w);
    }
    // ピアどうしの申請はメッセージも分かる（開いた中身。返事が要るので最初から開いている）
    expect(text(noticeBody(noticeById(noticeId(14))))).toContain('子ども食堂の取り組みについて');
  });

  it('T3-1: actionRequired が true の項目だけに返事の操作（承認・辞退、または賛成・反対、参加する・辞退する）があり、false の項目には無い（T3-1-20）', async () => {
    const list = elevenKinds();
    install(5, list);
    await openMain();
    await openNotices();
    await waitFor(() => expect(noticeItems()).toHaveLength(11));
    const replyNames = /^(参加する|辞退する|承認する|賛成する|反対する)$/;
    for (const n of list) {
      const li = noticeById(n.id);
      const buttons = within(li).queryAllByRole('button', { name: replyNames, hidden: true });
      if (n.actionRequired) expect(buttons.length, `${n.kind} に返事が無い`).toBeGreaterThanOrEqual(2);
      else expect(buttons, `${n.kind} に返事がある`).toHaveLength(0);
    }
    expect(within(noticeById(noticeId(14))).getByRole('button', { name: '承認する' })).toBeTruthy();
    expect(within(noticeById(noticeId(18))).getByRole('button', { name: '賛成する' })).toBeTruthy();
    expect(within(noticeById(noticeId(17))).getByRole('button', { name: '反対する' })).toBeTruthy();
  });

  it('T3-1: 知らない種類（11種以外。group_left）を混ぜても壊れず、ほかの項目は出て、知らない項目は汎用の文言（PG-3-24 の読み替え）（T3-1-20）', async () => {
    const odd = {
      id: noticeId(99),
      kind: 'group_left',
      createdAt: '2026-10-26T09:30:00.000Z',
      read: false,
      actionRequired: false,
    } as unknown as NoticeFixture;
    install(2, [odd, satoRequestNotice()]);
    await openMain();
    await openNotices();
    await waitFor(() => expect(noticeItems()).toHaveLength(2));
    expect(text(noticeById(noticeId(99)))).toContain('この種類のお知らせは、今の画面では表示できません。');
    expect(text(noticeById(noticeId(1)))).toContain(NAME.sato);
  });
});

describe('折りたたみと1件ずつの既読（notifications.md §8.2・§8.3。FB2-6-20）', () => {
  it('FB2-6: 一覧を表示しても POST /notifications/read を呼ばない（PG-3-22 のまとめての既読を置き換え）（FB2-6-20）', async () => {
    const api = install(3, [
      createdNotice(4, 'kodomo', 'sato', false),
      createdNotice(2, 'bousai', 'suzuki', false),
      satoRequestNotice(),
    ]);
    await openMain();
    await openNotices();
    await waitFor(() => expect(noticeItems()).toHaveLength(3));
    await settle(60);
    expect(api.callsOf(PATH2.read)).toHaveLength(0);
  });

  it('FB2-6: actionRequired が false の項目は閉じて出て（aria-expanded false・中身 hidden）、true の項目は最初から開いていて返事の操作がある（FB2-6-20）', async () => {
    install(2, [createdNotice(2, 'kodomo', 'sato', false), satoRequestNotice()]);
    await openMain();
    await openNotices();
    const closed = await findNotice(noticeId(2));
    expect(noticeToggle(closed).getAttribute('aria-expanded')).toBe('false');
    expect(noticeBody(closed).hidden).toBe(true);
    const open = noticeById(noticeId(1));
    expect(noticeToggle(open).getAttribute('aria-expanded')).toBe('true');
    expect(noticeBody(open).hidden).toBe(false);
    expect(within(open).getByRole('button', { name: '承認する' })).toBeTruthy();
  });

  it('FB2-6: 未読で actionRequired が false の見出しの行を押して開く → aria-expanded が true、その id だけで POST /notifications/read を1回、既読の見た目になり、件数は応答の unreadCount（手元で数えた値と違う 42）（FB2-6-20）', async () => {
    const api = install(3, [
      createdNotice(2, 'kodomo', 'sato', false),
      createdNotice(3, 'bousai', 'suzuki', false),
      satoRequestNotice(),
    ]);
    await openMain();
    await openNotices();
    const li = await findNotice(noticeId(2));
    expect(looksUnread(li)).toBe(true);
    fireEvent.click(noticeToggle(li));
    expect(noticeToggle(li).getAttribute('aria-expanded')).toBe('true');
    await waitFor(() => expect(api.callsOf(PATH2.read)).toHaveLength(1));
    expect(api.callsOf(PATH2.read)[0]!.body).toEqual({ ids: [noticeId(2)] });
    await waitFor(() => expect(looksUnread(noticeById(noticeId(2)))).toBe(false));
    await waitFor(() => expect(badgeText()).toBe('42'));
    // ほかの未読はそのまま
    expect(looksUnread(noticeById(noticeId(3)))).toBe(true);
  });

  it('FB2-6: キーボード（Enter・Space）でも開け、開くと既読にする（FB2-6-20）', async () => {
    const user = userEvent.setup();
    const api = install(2, [createdNotice(2, 'kodomo', 'sato', false), createdNotice(3, 'bousai', 'suzuki', false)]);
    await openMain();
    await openNotices();
    const a = noticeToggle(await findNotice(noticeId(2)));
    a.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(a.getAttribute('aria-expanded')).toBe('true'));
    const b = noticeToggle(noticeById(noticeId(3)));
    b.focus();
    await user.keyboard(' ');
    await waitFor(() => expect(b.getAttribute('aria-expanded')).toBe('true'));
    await waitFor(() => expect(api.callsOf(PATH2.read)).toHaveLength(2));
  });

  it('FB2-6: 既読の項目を開いても呼ばない。開いた項目を閉じても呼ばない。actionRequired が true の項目は開閉しても呼ばない（FB2-6-20）', async () => {
    const api = install(1, [createdNotice(2, 'kodomo', 'sato', true), satoRequestNotice()]);
    await openMain();
    await openNotices();
    const read = await findNotice(noticeId(2));
    fireEvent.click(noticeToggle(read));
    expect(noticeToggle(read).getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(noticeToggle(read));
    expect(noticeToggle(read).getAttribute('aria-expanded')).toBe('false');
    const action = noticeById(noticeId(1));
    fireEvent.click(noticeToggle(action));
    fireEvent.click(noticeToggle(action));
    await settle(60);
    expect(api.callsOf(PATH2.read)).toHaveLength(0);
  });
});

describe('既読の失敗（notifications.md §8.3。FB2-6-21）', () => {
  for (const [label, reply, message] of [
    ['503', () => ERR.dbUnavailable(), 'データベースに接続できません'],
    ['API_UNREACHABLE', () => 'unreachable' as const, UNREACHABLE_MESSAGE],
  ] as const) {
    it(`FB2-6: POST /notifications/read が ${label} → その項目は未読の見た目のまま、件数の表示も変わらず、一覧は使える。閉じてもう一度開くと再び呼ぶ（FB2-6-21）`, async () => {
      // GET /me の件数と一覧の未読（2件）をそろえる。一覧を読んだ時の件数は GET /notifications の unreadCount（notifications.md §3.3）
      const api = install(2, [createdNotice(2, 'kodomo', 'sato', false), createdNotice(3, 'bousai', 'suzuki', false)]);
      api.on(PATH2.read, reply);
      await openMain();
      await waitFor(() => expect(badgeText()).toBe('2'));
      await openNotices();
      const li = await findNotice(noticeId(2));
      await waitFor(() => expect(badgeText()).toBe('2'));
      fireEvent.click(noticeToggle(li));
      await waitFor(() => expect(api.callsOf(PATH2.read)).toHaveLength(1));
      await waitFor(() =>
        expect(text(detailPane())).toContain(
          'お知らせを既読にできませんでした。閉じてからもう一度開くと、既読にし直します。',
        ),
      );
      expect(looksUnread(noticeById(noticeId(2)))).toBe(true);
      expect(badgeText()).toBe('2');
      // エラーの表示（一覧の「もう一度読み込む」）に替えず、既読の失敗の message をエラー色で出さない
      expect(text(detailPane())).not.toContain('もう一度読み込む');
      expect(text(detailPane())).not.toContain(message);
      // 一覧は使える（ほかの項目を開ける）
      fireEvent.click(noticeToggle(noticeById(noticeId(3))));
      await waitFor(() => expect(api.callsOf(PATH2.read)).toHaveLength(2));
      // 閉じてもう一度開くと再び呼ぶ
      fireEvent.click(noticeToggle(noticeById(noticeId(2))));
      fireEvent.click(noticeToggle(noticeById(noticeId(2))));
      await waitFor(() => expect(api.callsOf(PATH2.read)).toHaveLength(3));
      expect(api.callsOf(PATH2.read)[2]!.body).toEqual({ ids: [noticeId(2)] });
    });
  }
});

describe('誘いの承認・辞退のお知らせ（notifications.md §8.1。FB2-3-20）', () => {
  it('FB2-3: group_invitation_accepted・_declined の項目 → 誰が承認・辞退したか（名前）とグループの名前が分かり、返事の操作は無い。「「防災テックの会」を見る」でグループの詳細を開く（FB2-3-20）', async () => {
    const api = install(1, [
      invitationResultNotice(5, 'group_invitation_accepted', 'bousai', 'sato', false),
      invitationResultNotice(6, 'group_invitation_declined', 'bousai', 'kimura', true),
    ]);
    await openMain();
    await openNotices();
    const acc = await findNotice(noticeId(5));
    expect(text(noticeToggle(acc))).toContain(NAME.sato);
    expect(text(noticeToggle(acc))).toContain(GROUP_NAME.bousai);
    expect(text(noticeToggle(noticeById(noticeId(6))))).toContain(NAME.kimura);
    for (const li of [acc, noticeById(noticeId(6))]) {
      expect(within(li).queryByRole('button', { name: /^(参加する|辞退する|承認する)$/, hidden: true })).toBeNull();
    }
    fireEvent.click(noticeToggle(acc));
    fireEvent.click(within(acc).getByRole('button', { name: `「${GROUP_NAME.bousai}」を見る` }));
    await waitFor(() => expect(api.callsOf(PATH2.group(GROUP_ID.bousai))).toHaveLength(1));
    await findDetailHeading(GROUP_NAME.bousai);
  });
});

describe('ピアどうしの申請への返事（notifications.md §8.4。S3-2-20・S3-2-21・S3-2-22）', () => {
  it('S3-2: connection_request（actionRequired true）→ 申請した人の名前とメッセージ、承認・辞退の操作がある。承認すると accept が1回（送信中にもう一度押しても1回）、成功後に承認済みの見た目（状態の文「佐藤 花子さんとつながりました。」）になって操作が消え、フォーカスは状態の文。GET /me の件数（手元と違う 9）が件数の表示になる（S3-2-20）', async () => {
    const api = install(1, [satoRequestNotice()]);
    const res = deferred();
    api.on(PATH3.accept(REQUEST_ID.fromSato), () => res.promise);
    await openMain();
    await openNotices();
    const li = await findNotice(noticeId(1));
    expect(text(li)).toContain(NAME.sato);
    expect(text(li)).toContain('子ども食堂の取り組みについて');
    fireEvent.click(within(li).getByRole('button', { name: '承認する' }));
    const busy = await within(li).findByRole('button', { name: '承認しています…' });
    // 送信中の主ボタン・副ボタン（S3-1-23）
    expect(busy.classList.contains('button-main')).toBe(true);
    expect(busy.getAttribute('aria-disabled')).toBe('true');
    const decline = within(li).getByRole('button', { name: '辞退する' });
    expect(decline.classList.contains('button-sub')).toBe(true);
    expect(decline.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(busy);
    await settle();
    expect(api.callsOf(PATH3.accept(REQUEST_ID.fromSato))).toHaveLength(1);
    api.on(PATH.me, json(200, { ...ME, unreadNotificationCount: 9 }));
    await act(async () => {
      res.resolve(json(200, connectionRequestBody(REQUEST_ID.fromSato, 'sato', 'self', 'accepted', SATO_REQ.message)));
    });
    const status = await waitFor(() => {
      const el = noticeById(noticeId(1)).querySelector<HTMLElement>('.notice__status');
      expect(text(el)).toContain(`${NAME.sato}さんとつながりました。`);
      return el!;
    });
    expect(within(noticeById(noticeId(1))).queryByRole('button', { name: /^(承認する|辞退する)$/ })).toBeNull();
    expect(document.activeElement).toBe(status);
    await waitFor(() => expect(badgeText()).toBe('9'));
  });

  it('S3-2: 辞退すると decline が1回、状態の文「佐藤 花子さんの申請を辞退しました。」、操作が消え、GET /me で件数を取り直す（S3-2-20）', async () => {
    const api = install(1, [satoRequestNotice()]);
    api.on(
      PATH3.decline(REQUEST_ID.fromSato),
      json(200, connectionRequestBody(REQUEST_ID.fromSato, 'sato', 'self', 'declined')),
    );
    await openMain();
    await openNotices();
    const meBefore = api.callsOf(PATH.me).length;
    fireEvent.click(within(await findNotice(noticeId(1))).getByRole('button', { name: '辞退する' }));
    await waitFor(() => expect(text(noticeById(noticeId(1)))).toContain(`${NAME.sato}さんの申請を辞退しました。`));
    expect(api.callsOf(PATH3.decline(REQUEST_ID.fromSato))).toHaveLength(1);
    await waitFor(() => expect(api.callsOf(PATH.me).length).toBeGreaterThan(meBefore));
  });

  it('S3-2: actionRequired false の connection_request には操作が無く、状態が文字で分かる（取り消し済み「佐藤 花子さんが申請を取り消しました。」）（S3-2-20・S3-3-30）', async () => {
    install(0, [requestNotice(1, 'connection_request', 'sato', { ...SATO_REQ, status: 'cancelled' }, true, false)]);
    await openMain();
    await openNotices();
    const li = await findNotice(noticeId(1));
    expect(text(li.querySelector('.notice__status'))).toContain(`${NAME.sato}さんが申請を取り消しました。`);
    expect(within(li).queryByRole('button', { name: /^(承認する|辞退する)$/, hidden: true })).toBeNull();
  });

  it('S3-2: accept が 409 REQUEST_NOT_PENDING → message を表示し、一覧を取り直す（S3-2-21）', async () => {
    const api = install(1, [satoRequestNotice()]);
    api.on(PATH3.accept(REQUEST_ID.fromSato), apiError(409, 'REQUEST_NOT_PENDING', 'この申請はすでに終わっています'));
    await openMain();
    await openNotices();
    const before = api.callsOf(PATH2.notifications).length;
    fireEvent.click(within(await findNotice(noticeId(1))).getByRole('button', { name: '承認する' }));
    await waitFor(() =>
      expect(text(noticeById(noticeId(1)).querySelector('[role="alert"]'))).toContain('この申請はすでに終わっています'),
    );
    await waitFor(() => expect(api.callsOf(PATH2.notifications).length).toBe(before + 1));
  });

  for (const [label, reply, message] of [
    ['403', () => apiError(403, 'FORBIDDEN', 'この操作を行う権限がありません'), 'この操作を行う権限がありません'],
    [
      '404',
      () => apiError(404, 'REQUEST_NOT_FOUND', '指定された申請が見つかりません'),
      '指定された申請が見つかりません',
    ],
    ['503', () => ERR.dbUnavailable(), 'データベースに接続できません'],
    ['API_UNREACHABLE', () => 'unreachable' as const, UNREACHABLE_MESSAGE],
  ] as const) {
    it(`S3-2: accept が ${label} → 「${message}」を表示し、読み込み中のまま止まらず、返事の操作がもう一度押せる（S3-2-21）`, async () => {
      const api = install(1, [satoRequestNotice()]);
      api.on(PATH3.accept(REQUEST_ID.fromSato), reply);
      await openMain();
      await openNotices();
      fireEvent.click(within(await findNotice(noticeId(1))).getByRole('button', { name: '承認する' }));
      await waitFor(() => expect(text(noticeById(noticeId(1)).querySelector('[role="alert"]'))).toContain(message));
      const again = within(noticeById(noticeId(1))).getByRole('button', { name: '承認する' });
      expect(again.getAttribute('aria-disabled')).not.toBe('true');
    });
  }

  it('S3-2: 承認の成功後、今の中心の network を読み込み中の表示なしで取り直し、その応答で自分と申請した人が線で結ばれる（S3-2-22）', async () => {
    const api = install(1, [satoRequestNotice()]);
    api.on(
      PATH3.accept(REQUEST_ID.fromSato),
      json(200, connectionRequestBody(REQUEST_ID.fromSato, 'sato', 'self', 'accepted')),
    );
    await openMain();
    const netBefore = api.callsOf(PATH.network('self')).length;
    const [a, b] = [ID.self, ID.sato].sort();
    const refreshed = deferred();
    api.on(PATH.network('self'), () => refreshed.promise);
    await openNotices();
    fireEvent.click(within(await findNotice(noticeId(1))).getByRole('button', { name: '承認する' }));
    await waitFor(() => expect(api.callsOf(PATH.network('self')).length).toBe(netBefore + 1));
    expect(text(graphStatus())).not.toContain('読み込み中');
    await act(async () => {
      refreshed.resolve(
        json(200, {
          ...NETWORK_SELF,
          nodes: NETWORK_SELF.nodes.map((n) => (n.id === ID.sato ? { ...n, hop: 1 } : n)),
          edges: [...NETWORK_SELF.edges, { source: a!, target: b!, strength: 0.5 }],
        }),
      );
    });
    await waitFor(() => expect(latestCy().getElementById(`${a}__${b}`).length).toBe(1));
  });
});

describe('お知らせのピアの「詳細を見る」（notifications.md §8.1。S3-2-23）', () => {
  it('S3-2: 「佐藤 花子さんの詳細を見る」→ 図でそのピアを選んだ時と同じ動き（選択中になり、GET /peers/<id> を1回呼んで詳細を読み込む）、フォーカスが #detail-title（S3-2-23）', async () => {
    const api = install(1, [satoRequestNotice()]);
    await openMain();
    await openNotices();
    const before = api.callsOf(PATH.detail('sato')).length;
    fireEvent.click(
      within(await findNotice(noticeId(1))).getByRole('button', { name: `${NAME.sato}さんの詳細を見る` }),
    );
    await waitFor(() => expect(api.callsOf(PATH.detail('sato')).length).toBe(before + 1));
    await findDetailName('sato');
    await waitFor(() => expect(document.activeElement?.id).toBe('detail-title'));
    expect(selectedIds(latestCy())).toEqual([ID.sato]);
  });

  it('S3-2: あなた自身の端には「詳細を見る」が無い（グループ → あなた の申請では、グループの「見る」だけ）（S3-2-23）', async () => {
    const toMe = groupRequestNotice(
      3,
      'group_request_received',
      'sato',
      groupRequest({
        from: groupEnd('kodomo', 2),
        to: peerEnd('self'),
        requestedBy: 'sato',
        votes: { memberCount: 1, majority: 1, canVote: true },
      }),
      false,
    );
    install(1, [toMe]);
    await openMain();
    await openNotices();
    const li = await findNotice(noticeId(3));
    const views = within(li)
      .getAllByRole('button', { name: /を見る$/ })
      .map((b) => text(b));
    expect(views).toEqual([`「${GROUP_NAME.kodomo}」を見る`]);
    expect(within(li).queryByRole('button', { name: new RegExp(`${NAME.self}さんの詳細を見る`) })).toBeNull();
    // 相手があなたの時は「承認する」「辞退する」（PG-7-32）
    expect(within(li).getByRole('button', { name: '承認する' })).toBeTruthy();
  });
});

describe('接続の申請への賛否（notifications.md §8.4。PG-7-32）', () => {
  it('PG-7: group_request_received → 申請する側と相手の名前、今の賛否の数（賛成 1・反対 0（メンバー 4人）・3人が賛成すると成立します（あと 2人））と、賛成・反対の操作（PG-7-32）', async () => {
    install(1, [bousaiReceived()]);
    await openMain();
    await openNotices();
    const li = await findNotice(noticeId(2));
    expect(text(li)).toContain(NAME.sato);
    expect(text(li)).toContain(GROUP_NAME.bousai);
    expect(text(noticeBody(li))).toContain('賛成 1・反対 0（メンバー 4人）');
    expect(text(noticeBody(li))).toContain('3人が賛成すると成立します（あと 2人）。');
    expect(within(li).getByRole('button', { name: '賛成する' })).toBeTruthy();
    expect(within(li).getByRole('button', { name: '反対する' })).toBeTruthy();
    expect(text(noticeBody(li))).toContain('賛成・反対は、後から変えられません。');
  });

  it('PG-7: 「賛成する」→ approve が1回。成功後に応答の賛否の数・状態で項目が新しくなり（「あなたは賛成しました。」・賛成 2）、操作が消え、GET /me の件数で表示を直す（PG-7-32）', async () => {
    const n = bousaiReceived();
    const api = install(1, [n]);
    api.on(
      PATH3.approve(n.groupRequest!.id),
      json(200, {
        ...n.groupRequest!,
        votes: { ...n.groupRequest!.votes, approvals: 2, myVote: 'approve', canVote: false },
      }),
    );
    await openMain();
    await openNotices();
    api.on(PATH.me, json(200, { ...ME, unreadNotificationCount: 11 }));
    fireEvent.click(within(await findNotice(noticeId(2))).getByRole('button', { name: '賛成する' }));
    await waitFor(() => expect(text(noticeById(noticeId(2)))).toContain('あなたは賛成しました。'));
    expect(text(noticeById(noticeId(2)))).toContain('賛成 2・反対 0（メンバー 4人）');
    expect(within(noticeById(noticeId(2))).queryByRole('button', { name: /^(賛成する|反対する)$/ })).toBeNull();
    expect(api.callsOf(PATH3.approve(n.groupRequest!.id))).toHaveLength(1);
    await waitFor(() => expect(badgeText()).toBe('11'));
  });

  it('PG-7: 賛成で accepted → 状態の文「接続が成立しました。」、図を静かに取り直す（PG-7-32・S3-2-22）', async () => {
    const n = bousaiReceived();
    const api = install(1, [n]);
    api.on(
      PATH3.approve(n.groupRequest!.id),
      json(200, {
        ...n.groupRequest!,
        status: 'accepted',
        votes: { ...n.groupRequest!.votes, approvals: 3, myVote: 'approve', canVote: false },
      }),
    );
    await openMain();
    const netBefore = api.callsOf(PATH.network('self')).length;
    await openNotices();
    fireEvent.click(within(await findNotice(noticeId(2))).getByRole('button', { name: '賛成する' }));
    await waitFor(() =>
      expect(text(noticeById(noticeId(2)).querySelector('.notice__status'))).toContain('接続が成立しました。'),
    );
    await waitFor(() => expect(api.callsOf(PATH.network('self')).length).toBe(netBefore + 1));
  });

  it('PG-7: approve が 409 ALREADY_VOTED → message を表示し一覧を取り直す（PG-7-32）', async () => {
    const n = bousaiReceived();
    const api = install(1, [n]);
    api.on(
      PATH3.approve(n.groupRequest!.id),
      apiError(409, 'ALREADY_VOTED', 'この申請にはすでに賛成または反対をしています'),
    );
    await openMain();
    await openNotices();
    const before = api.callsOf(PATH2.notifications).length;
    fireEvent.click(within(await findNotice(noticeId(2))).getByRole('button', { name: '賛成する' }));
    await waitFor(() =>
      expect(text(noticeById(noticeId(2)))).toContain('この申請にはすでに賛成または反対をしています'),
    );
    await waitFor(() => expect(api.callsOf(PATH2.notifications).length).toBe(before + 1));
  });

  it('PG-7: group_request_accepted・_declined は結果が分かり、操作は無い（PG-7-32）', async () => {
    const toLab = groupRequest({ from: groupEnd('bousai', 4), to: groupEnd('lab', 3), requestedBy: 'suzuki' });
    install(0, [
      groupRequestNotice(3, 'group_request_accepted', 'kimura', { ...toLab, status: 'accepted' }, true),
      groupRequestNotice(4, 'group_request_declined', 'kimura', { ...toLab, status: 'declined' }, true),
    ]);
    await openMain();
    await openNotices();
    await findNotice(noticeId(3));
    expect(text(noticeById(noticeId(3)))).toContain('成立しました');
    expect(text(noticeById(noticeId(4)))).toContain('成立しませんでした');
    for (const id of [noticeId(3), noticeId(4)]) {
      expect(
        within(noticeById(id)).queryByRole('button', { name: /^(賛成する|反対する|承認する|辞退する)$/, hidden: true }),
      ).toBeNull();
    }
  });
});

describe('誘いの承認の 409 PENDING_REQUEST_WITH_GROUP（notifications.md §8.4。PG-7-35 (2)）', () => {
  it('PG-7: 「参加する」が 409 PENDING_REQUEST_WITH_GROUP → 応答の message を表示し、項目は返事待ちのまま参加する・辞退するが残り（辞退はできる）、読み込み中のまま止まらない。一覧は取り直さない（PG-7-35）', async () => {
    const api = install(1, [invitationNotice(1, 'lab', 'kimura', 'pending', false)]);
    const message = 'このピアグループとの間に返事待ちの接続の申請があるため、メンバーに加われません';
    api.on(PATH2.accept(INVITATION_ID.lab), apiError(409, 'PENDING_REQUEST_WITH_GROUP', message));
    api.on(
      PATH2.decline(INVITATION_ID.lab),
      json(200, invitationBody(INVITATION_ID.lab, 'lab', 'kimura', 'self', 'declined', 3)),
    );
    await openMain();
    await openNotices();
    const before = api.callsOf(PATH2.notifications).length;
    fireEvent.click(within(await findNotice(noticeId(1))).getByRole('button', { name: '参加する' }));
    await waitFor(() => expect(text(noticeById(noticeId(1)).querySelector('[role="alert"]'))).toContain(message));
    const li = noticeById(noticeId(1));
    expect(within(li).getByRole('button', { name: '参加する' }).getAttribute('aria-disabled')).not.toBe('true');
    const decline = within(li).getByRole('button', { name: '辞退する' });
    expect(decline.getAttribute('aria-disabled')).not.toBe('true');
    expect(text(noticeToggle(li))).toContain('返事待ち');
    await settle();
    expect(api.callsOf(PATH2.notifications).length).toBe(before);
    fireEvent.click(decline);
    await waitFor(() => expect(text(noticeById(noticeId(1)))).toContain(`「${GROUP_NAME.lab}」への誘いを辞退しました`));
  });

  it('PG-7: 送信中の「参加する」は主ボタン（button-main）、「辞退する」は副ボタン（button-sub）（S3-1-23 のお知らせの誘い）', async () => {
    const api = install(1, [invitationNotice(1, 'lab', 'kimura', 'pending', false)]);
    const res = deferred();
    api.on(PATH2.accept(INVITATION_ID.lab), () => res.promise);
    await openMain();
    await openNotices();
    const li = await findNotice(noticeId(1));
    fireEvent.click(within(li).getByRole('button', { name: '参加する' }));
    const busy = await within(li).findByRole('button', { name: '参加しています…' });
    expect(busy.classList.contains('button-main')).toBe(true);
    expect(within(li).getByRole('button', { name: '辞退する' }).classList.contains('button-sub')).toBe(true);
    await act(async () => {
      res.resolve(json(200, invitationBody(INVITATION_ID.lab, 'lab', 'kimura', 'self', 'accepted', 4)));
    });
  });
});

describe('誘いを承認した後の一覧の静かな取り直し（notifications.md §8.4。PG-7-36）', () => {
  it('PG-7: 誘いの accept が 200 → 読み込み中を出さずに GET /notifications が1回呼ばれ、加わったグループの返事待ちの接続の申請のお知らせが出る。項目の開閉・状態の文・フォーカスは保たれる（PG-7-36）', async () => {
    const invite = invitationNotice(1, 'lab', 'kimura', 'pending', false);
    const created = createdNotice(2, 'kodomo', 'sato', true);
    const api = install(1, [invite, created]);
    api.on(
      PATH2.accept(INVITATION_ID.lab),
      json(200, invitationBody(INVITATION_ID.lab, 'lab', 'kimura', 'self', 'accepted', 4)),
    );
    await openMain();
    await openNotices();
    // 既読の作成のお知らせを開いておく（開閉が保たれるか）
    fireEvent.click(noticeToggle(await findNotice(noticeId(2))));
    expect(noticeToggle(noticeById(noticeId(2))).getAttribute('aria-expanded')).toBe('true');
    const before = api.callsOf(PATH2.notifications).length;
    const joinedRequest = groupRequestNotice(
      3,
      'group_request_received',
      'sato',
      groupRequest({
        from: peerEnd('sato'),
        to: groupEnd('lab', 4),
        requestedBy: 'sato',
        votes: { memberCount: 4, majority: 3, canVote: true },
      }),
      false,
    );
    const refetch = deferred();
    api.on(PATH2.notifications, () => refetch.promise);
    fireEvent.click(within(noticeById(noticeId(1))).getByRole('button', { name: '参加する' }));
    await waitFor(() => expect(api.callsOf(PATH2.notifications).length).toBe(before + 1));
    // 取り直しの間も一覧のまま（読み込み中を出さない）
    expect(noticeItems()).toHaveLength(2);
    expect(text(detailPane())).not.toContain('お知らせを読み込み中');
    const status = noticeById(noticeId(1)).querySelector<HTMLElement>('.notice__status');
    await waitFor(() => expect(document.activeElement).toBe(status));
    await act(async () => {
      refetch.resolve(
        json(
          200,
          noticeList([
            joinedRequest,
            { ...invite, read: true, actionRequired: false, invitation: { id: INVITATION_ID.lab, status: 'accepted' } },
            created,
          ]),
        ),
      );
    });
    await findNotice(noticeId(3));
    expect(text(noticeById(noticeId(3)))).toContain(GROUP_NAME.lab);
    expect(noticeToggle(noticeById(noticeId(2))).getAttribute('aria-expanded')).toBe('true');
    expect(text(noticeById(noticeId(1)).querySelector('.notice__status'))).toContain(
      `「${GROUP_NAME.lab}」に参加しました`,
    );
    expect(document.activeElement).toBe(noticeById(noticeId(1)).querySelector('.notice__status'));
    expect(api.callsOf(PATH2.notifications).length).toBe(before + 1);
  });
});
