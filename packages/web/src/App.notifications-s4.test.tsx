// Sprint 4 のお知らせの画面のテスト。受入条件 FB3-3-20（決まった後の賛否の数）・T4-1-02（「見る」の名前を文言から取り出さない。B2）
// 画面仕様: docs/design/ui/notifications.md §9.1・§9.3、connections.md §5・§6（グループの詳細の「接続の申請」も同じ voteLines）
import { cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { json, stubMatchMedia } from './test/fake-api';
import {
  GROUP_BOUSAI,
  GROUP_ID,
  GROUP_NAME,
  ID,
  ME,
  NAME,
  PATH,
  PATH2,
  REQUEST_ID,
  type GroupRequestFixture,
  type NoticeFixture,
  groupDetail,
  groupEnd,
  groupRequest,
  groupRequestNotice,
  installLoggedInWithGroups,
  noticeId,
  noticeList,
  peerEnd,
  requestNotice,
  summary,
} from './test/fixtures';
import { latestCy, resetCreated, selectedIds } from './test/cy-registry';
import { findNotice, noticeBody, noticeToggle, requestCards, selectionMainText } from './test/connect-screen';
import { findDetailHeading, openNotices, selectGroupFromList, settle } from './test/groups-screen';
import { detailPane, openMain, text } from './test/screen';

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

function install(list: NoticeFixture[]) {
  const api = installLoggedInWithGroups();
  api.on(PATH.me, json(200, { ...ME, unreadNotificationCount: list.filter((n) => !n.read).length }));
  api.on(PATH2.notifications, json(200, noticeList(list)));
  api.on(PATH2.read, json(200, { unreadCount: 0 }));
  return api;
}

async function openBody(id: string): Promise<HTMLElement> {
  const li = await findNotice(id);
  const toggle = noticeToggle(li);
  if (toggle.getAttribute('aria-expanded') !== 'true') fireEvent.click(toggle);
  await waitFor(() => expect(noticeBody(li).hidden).toBe(false));
  return noticeBody(li);
}

/** 佐藤 花子 → 防災テックの会（4人）の申請 */
function toBousai(status: GroupRequestFixture['status'], votes: Partial<GroupRequestFixture['votes']>) {
  return groupRequest({
    from: peerEnd('sato'),
    to: groupEnd('bousai', 4),
    requestedBy: 'sato',
    status,
    votes: { memberCount: 4, majority: 3, ...votes },
  });
}

const HEADING = `「${GROUP_NAME.bousai}」のメンバーの賛否`;

describe('決まった後の賛否の数（notifications.md §9.1。FB3-3-20）', () => {
  it('FB3-3: 成立（group_request_accepted・側がグループ）のお知らせを開く → 見出しの下に「決まった時: 賛成 3・反対 0」が続く（FB3-3-20）', async () => {
    install([
      groupRequestNotice(
        1,
        'group_request_accepted',
        'sato',
        toBousai('accepted', { approvals: 3, rejections: 0 }),
        false,
      ),
    ]);
    await openMain();
    await openNotices();
    const body = await openBody(noticeId(1));
    const t = text(body);
    expect(t).toContain(`${HEADING} 決まった時: 賛成 3・反対 0`);
  });

  it('FB3-3: 申請する側の段階で不成立（side from）→「決まった時: 賛成 1・反対 3」（FB3-3-20）', async () => {
    const r = groupRequest({
      from: groupEnd('bousai', 4),
      to: groupEnd('lab', 3),
      requestedBy: 'suzuki',
      stage: 'from',
      status: 'declined',
      votes: { memberCount: 4, majority: 3, approvals: 1, rejections: 3 },
    });
    install([groupRequestNotice(2, 'group_request_declined', 'suzuki', r, false)]);
    await openMain();
    await openNotices();
    expect(text(await openBody(noticeId(2)))).toContain(`${HEADING} 決まった時: 賛成 1・反対 3`);
  });

  it('FB3-3: memberCount 5 の応答でも「メンバー 5人」「5人」を出さない（決まった時の人数として見せない。B13）（FB3-3-20）', async () => {
    install([
      groupRequestNotice(
        3,
        'group_request_accepted',
        'sato',
        toBousai('accepted', { memberCount: 5, approvals: 3, rejections: 0 }),
        false,
      ),
    ]);
    await openMain();
    await openNotices();
    const t = text(await openBody(noticeId(3)));
    expect(t).toContain('決まった時: 賛成 3・反対 0');
    expect(t).not.toContain('5人');
  });

  it('FB3-3: 取り消された申請（cancelled）は見出しも数も出さない（見出しだけの行が残らない）（FB3-3-20）', async () => {
    install([groupRequestNotice(4, 'group_request_received', 'sato', toBousai('cancelled', { approvals: 1 }), true)]);
    await openMain();
    await openNotices();
    const t = text(await openBody(noticeId(4)));
    expect(t).not.toContain(HEADING);
    expect(t).not.toContain('決まった時');
  });

  it('FB3-3: 側がピアの成立（相手が佐藤 花子）は見出しも数も出さない（FB3-3-20）', async () => {
    const r = groupRequest({
      from: groupEnd('bousai', 2),
      to: peerEnd('sato'),
      requestedBy: 'self',
      status: 'accepted',
    });
    install([groupRequestNotice(5, 'group_request_accepted', 'sato', r, false)]);
    await openMain();
    await openNotices();
    const t = text(await openBody(noticeId(5)));
    expect(t).not.toContain('のメンバーの賛否');
    expect(t).not.toContain('決まった時');
  });

  it('FB3-3: グループの詳細の「接続の申請」の終わった申請も同じ出し方（見出し＋「決まった時: 賛成 3・反対 0」）（FB3-3-20）', async () => {
    const api = install([]);
    api.on(
      PATH2.group(GROUP_ID.bousai),
      json(200, { ...GROUP_BOUSAI, connectionRequests: [toBousai('accepted', { approvals: 3, rejections: 0 })] }),
    );
    await openMain();
    await selectGroupFromList(GROUP_NAME.bousai);
    await findDetailHeading(GROUP_NAME.bousai);
    await waitFor(() => expect(requestCards()).toHaveLength(1));
    expect(text(requestCards()[0])).toContain(`${HEADING} 決まった時: 賛成 3・反対 0`);
  });
});

describe('「見る」の名前を文言から取り出さない（notifications.md §9.3。T4-1-02）', () => {
  const ODD_PEER = { ...summary('sato'), name: '佐藤さんの詳細を見る。」さん' };
  const ODD_GROUP = '「防災」を見る。さん';

  it('T4-1: きっかけの人の名前に「さん」「」」「。」を含む成立のお知らせで「…さんの詳細を見る」を押す → API のデータの id（佐藤 花子）の詳細を呼び、選択中の行の名前も API のデータの名前（T4-1-02）', async () => {
    const notice: NoticeFixture = {
      ...requestNotice(
        1,
        'connection_request_accepted',
        'sato',
        { id: REQUEST_ID.toSato, status: 'accepted', message: '' },
        false,
      ),
      actor: ODD_PEER,
    };
    const api = install([notice]);
    await openMain();
    await openNotices();
    const body = await openBody(noticeId(1));
    fireEvent.click(
      within(body.closest('li') as HTMLElement).getByRole('button', { name: `${ODD_PEER.name}さんの詳細を見る` }),
    );
    await waitFor(() => expect(api.callsOf(PATH.detail('sato'))).toHaveLength(1));
    await waitFor(() => expect(selectedIds(latestCy())).toEqual([ID.sato]));
    await settle();
    // 選択中の行は図の名前（network の name）か API のデータの名前で、文言から切り出した途中の文字ではない
    expect(selectionMainText()).toMatch(
      new RegExp(`(${NAME.sato}|${ODD_PEER.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})さんを選んでいます`),
    );
  });

  it('T4-1: 端のグループの名前に「」」「を見る」「。」を含む接続の成立のお知らせで「「…」を見る」を押す → そのグループの id の詳細を呼ぶ（T4-1-02）', async () => {
    const odd = groupDetail('lab', ['suzuki'], { isMember: false, similarity: 0 }, { name: ODD_GROUP });
    const r = groupRequest({
      id: 'ffffffff-1000-4000-8000-000000000008',
      from: peerEnd('self'),
      to: { kind: 'group', group: { id: GROUP_ID.lab, name: ODD_GROUP, memberCount: 1 } },
      requestedBy: 'self',
      status: 'accepted',
    });
    const api = install([groupRequestNotice(2, 'group_request_accepted', 'suzuki', r, false)]);
    api.on(PATH2.group(GROUP_ID.lab), json(200, odd));
    await openMain();
    await openNotices();
    const body = await openBody(noticeId(2));
    fireEvent.click(within(body.closest('li') as HTMLElement).getByRole('button', { name: `「${ODD_GROUP}」を見る` }));
    await waitFor(() => expect(api.callsOf(PATH2.group(GROUP_ID.lab))).toHaveLength(1));
    await findDetailHeading('防災');
    expect(text(detailPane())).toContain(ODD_GROUP);
  });
});
