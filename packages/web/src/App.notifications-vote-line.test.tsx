// お知らせの開いた中には「あなたの賛否」の行を出さず、グループの詳細の「接続の申請」では出す（Sprint 3 サイクル2）の画面のテスト。
// 受入条件 PG-7-32（書き直し: お知らせの開いた中の賛否の数に「あなたの賛否」の行を出さない）・PG-7-33（書き直し: 接続の申請では今までどおり出す）
// 根拠: 動作確認 C1 不具合3（「あなたは賛成しました。」が状態の文と開いた中で2回出る）、総合レビュー C1 提案1
// 画面仕様: docs/design/ui/notifications.md §8.1 の状態の文の表の下、connections.md §5 の「あなたの賛否」の行
import { cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { json, stubMatchMedia } from './test/fake-api';
import {
  GROUP_BOUSAI,
  GROUP_ID,
  GROUP_NAME,
  ME,
  PATH,
  PATH2,
  PATH3,
  type GroupRequestFixture,
  type NoticeFixture,
  groupEnd,
  groupRequest,
  groupRequestNotice,
  installLoggedInWithGroups,
  noticeId,
  noticeList,
  peerEnd,
} from './test/fixtures';
import { resetCreated } from './test/cy-registry';
import { findNotice, noticeBody, noticeById, noticeToggle, requestCards } from './test/connect-screen';
import { findDetailHeading, openNotices, selectGroupFromList } from './test/groups-screen';
import { openMain, text } from './test/screen';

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

const APPROVED = 'あなたは賛成しました。';
const REJECTED = 'あなたは反対しました。';

/** 文字の中に、ある文がいくつあるか */
function countOf(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

function install(list: NoticeFixture[]) {
  const api = installLoggedInWithGroups();
  api.on(PATH.me, json(200, { ...ME, unreadNotificationCount: list.filter((n) => !n.read).length }));
  api.on(PATH2.notifications, json(200, noticeList(list)));
  api.on(PATH2.read, json(200, { unreadCount: 0 }));
  return api;
}

/** 佐藤 花子 → 防災テックの会（4人。段階 to）の申請。自分はメンバーで、まだ賛否をしていない */
function bousaiRequest(
  extra: Partial<GroupRequestFixture['votes']> = {},
  status: GroupRequestFixture['status'] = 'pending',
) {
  return groupRequest({
    from: peerEnd('sato'),
    to: groupEnd('bousai', 4),
    requestedBy: 'sato',
    status,
    votes: { memberCount: 4, majority: 3, approvals: 1, canVote: true, ...extra },
  });
}

/** 項目を開いて（閉じていれば見出しの行を押す）、開いた中身を返す */
async function openBody(id: string): Promise<HTMLElement> {
  const li = await findNotice(id);
  const toggle = noticeToggle(li);
  if (toggle.getAttribute('aria-expanded') !== 'true') fireEvent.click(toggle);
  await waitFor(() => expect(noticeBody(li).hidden).toBe(false));
  return noticeBody(li);
}

function statusText(li: HTMLElement): string {
  return text(li.querySelector('.notice__status'));
}

describe('お知らせの開いた中には「あなたの賛否」の行を出さない（notifications.md §8.1。PG-7-32）', () => {
  it('PG-7: お知らせで「賛成する」→ 200（まだ返事待ち）→ 項目の中の「あなたは賛成しました。」はちょうど1回で、状態の文（.notice__status）の中だけ。開いた中には無く、賛否の数・要る人数・ちょうど半数の行はそのまま出る（PG-7-32）', async () => {
    const req = bousaiRequest();
    const api = install([groupRequestNotice(2, 'group_request_received', 'sato', req, false)]);
    api.on(
      PATH3.approve(req.id),
      json(200, { ...req, votes: { ...req.votes, approvals: 2, myVote: 'approve', canVote: false } }),
    );
    await openMain();
    await openNotices();
    fireEvent.click(within(await findNotice(noticeId(2))).getByRole('button', { name: '賛成する' }));
    await waitFor(() => expect(statusText(noticeById(noticeId(2)))).toContain(APPROVED));
    const li = noticeById(noticeId(2));
    expect(countOf(text(li), APPROVED)).toBe(1);
    const body = noticeBody(li);
    expect(text(body)).not.toContain(APPROVED);
    expect(text(body)).toContain(`「${GROUP_NAME.bousai}」のメンバーの賛否`);
    expect(text(body)).toContain('賛成 2・反対 0（メンバー 4人）');
    expect(text(body)).toContain('3人が賛成すると成立します（あと 1人）。');
    expect(text(body)).toContain('半数の賛成では成立しません。');
  });

  it('PG-7: お知らせで「反対する」→ 200（まだ返事待ち）→ 「あなたは反対しました。」はちょうど1回で状態の文の中だけ。開いた中には無い（PG-7-32）', async () => {
    const req = bousaiRequest();
    const api = install([groupRequestNotice(2, 'group_request_received', 'sato', req, false)]);
    api.on(
      PATH3.reject(req.id),
      json(200, { ...req, votes: { ...req.votes, rejections: 1, myVote: 'reject', canVote: false } }),
    );
    await openMain();
    await openNotices();
    fireEvent.click(within(await findNotice(noticeId(2))).getByRole('button', { name: '反対する' }));
    await waitFor(() => expect(statusText(noticeById(noticeId(2)))).toContain(REJECTED));
    const li = noticeById(noticeId(2));
    expect(countOf(text(li), REJECTED)).toBe(1);
    expect(text(noticeBody(li))).not.toContain(REJECTED);
    expect(text(noticeBody(li))).toContain('賛成 1・反対 1（メンバー 4人）');
  });

  it('PG-7: 一覧を読んだ時点で自分がすでに賛成済みの返事待ちの項目 → 開いても、開いた中に「あなたは賛成しました。」が無く、状態の文に1回だけ（PG-7-32）', async () => {
    const voted = bousaiRequest({ approvals: 2, myVote: 'approve', canVote: false });
    install([groupRequestNotice(2, 'group_request_received', 'sato', voted, false)]);
    await openMain();
    await openNotices();
    const body = await openBody(noticeId(2));
    const li = noticeById(noticeId(2));
    expect(statusText(li)).toContain(APPROVED);
    expect(countOf(text(li), APPROVED)).toBe(1);
    expect(text(body)).not.toContain(APPROVED);
    expect(text(body)).toContain('賛成 2・反対 0（メンバー 4人）');
  });

  it('PG-7: 申請する側の段階（group_request_proposed・段階 from）で賛成済みの項目も、開いた中に「あなたは賛成しました。」が無い（PG-7-32）', async () => {
    const proposed = groupRequest({
      from: groupEnd('bousai', 4),
      to: groupEnd('lab', 3),
      requestedBy: 'suzuki',
      stage: 'from',
      votes: { memberCount: 4, majority: 3, approvals: 2, myVote: 'approve', canVote: false },
    });
    install([groupRequestNotice(3, 'group_request_proposed', 'suzuki', proposed, false)]);
    await openMain();
    await openNotices();
    const body = await openBody(noticeId(3));
    expect(countOf(text(noticeById(noticeId(3))), APPROVED)).toBe(1);
    expect(text(body)).not.toContain(APPROVED);
    expect(text(body)).toContain('3人が賛成すると相手に届きます（あと 1人）。');
  });

  for (const status of ['accepted', 'declined', 'cancelled'] as const) {
    for (const [myVote, line] of [
      ['approve', APPROVED],
      ['reject', REJECTED],
    ] as const) {
      it(`PG-7: 終わった申請（${status}）で自分が${myVote === 'approve' ? '賛成' : '反対'}していた項目 → 開いた中に「${line}」の行が無い（PG-7-32）`, async () => {
        const done = bousaiRequest({ approvals: 3, rejections: 0, myVote, canVote: false }, status);
        install([groupRequestNotice(2, 'group_request_received', 'sato', done, true)]);
        await openMain();
        await openNotices();
        const body = await openBody(noticeId(2));
        expect(text(body)).not.toContain(line);
      });
    }
  }
});

describe('グループの詳細の「接続の申請」では「あなたの賛否」の行を今までどおり出す（connections.md §5・§6。PG-7-33）', () => {
  async function openBousaiWith(requests: GroupRequestFixture[]) {
    const api = installLoggedInWithGroups();
    api.on(PATH2.group(GROUP_ID.bousai), json(200, { ...GROUP_BOUSAI, connectionRequests: requests }));
    await openMain();
    await selectGroupFromList(GROUP_NAME.bousai);
    await findDetailHeading(GROUP_NAME.bousai);
    await waitFor(() => expect(requestCards()).toHaveLength(requests.length));
    return api;
  }

  it('PG-7: 自分が賛成済みの返事待ちの申請の項目に「あなたは賛成しました。」がある（PG-7-33）', async () => {
    await openBousaiWith([bousaiRequest({ approvals: 2, myVote: 'approve', canVote: false })]);
    expect(text(requestCards()[0])).toContain(APPROVED);
  });

  it('PG-7: 自分が反対済みの返事待ちの申請の項目に「あなたは反対しました。」がある（PG-7-33）', async () => {
    await openBousaiWith([bousaiRequest({ rejections: 1, myVote: 'reject', canVote: false })]);
    expect(text(requestCards()[0])).toContain(REJECTED);
  });

  it('PG-7: ここで「賛成する」→ 200（まだ返事待ち）→ 項目に「あなたは賛成しました。」が出る（お知らせの側とは違う）（PG-7-33）', async () => {
    const req = bousaiRequest();
    const api = await openBousaiWith([req]);
    api.on(
      PATH3.approve(req.id),
      json(200, { ...req, votes: { ...req.votes, approvals: 2, myVote: 'approve', canVote: false } }),
    );
    fireEvent.click(within(requestCards()[0]!).getByRole('button', { name: '賛成する' }));
    await waitFor(() => expect(text(requestCards()[0])).toContain(APPROVED));
  });
});
