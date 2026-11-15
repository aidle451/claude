// スマホで承認した後に新しい線の脈打ちが見えるようにするテスト（Sprint 5。T5-2）。受入条件 T5-2-20・T5-2-21
// 画面仕様: docs/design/ui/mobile.md §10（M4）、graph-style.md §15.5（図が見えていない間の脈打ち）、notifications.md §10.2（「図で見る」）
// 脈打ちの数え方は App.pulse-s4.test.tsx と同じ（250ms ずつ進め、is-pulse が付き始めた回数を数える）
// 「待っている間の中心の切り替え」は、スマホでは画面の操作で起きない（ほかのタブの間はグラフのペインに inert が付く）ので、
// 図の部品のテスト（screens/GraphCanvas.visible.test.tsx）で確かめる（T5-2-20 の最後の文）
import { act, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { json, stubMatchMedia } from './test/fake-api';
import {
  GROUP_ID,
  GROUP_NAME,
  ID,
  INVITATION_ID,
  ME,
  NAME,
  NETWORK_SELF_GROUPS,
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
  noticeId,
  noticeList,
  peerEnd,
  requestNotice,
} from './test/fixtures';
import { latestCy, resetCreated, selectedIds } from './test/cy-registry';
import { findNotice, noticeBody, noticeToggle } from './test/connect-screen';
import { openMain, peopleList } from './test/screen';
import { clickTab, currentTab, isSheetOpen, openNoticesTab, waitForSheet, waitForTab } from './test/mobile-screen';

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

function edgeId(x: string, y: string): string {
  const [s, t] = [x, y].sort() as [string, string];
  return `${s}__${t}`;
}
const SELF_SATO_EDGE = edgeId(ID.self, ID.sato);

/** 佐藤 花子が1次になり、自分との線ができた図 */
const NET_SATO_CONNECTED = {
  ...NETWORK_SELF_GROUPS,
  nodes: NETWORK_SELF_GROUPS.nodes.map((n) => (n.id === ID.sato ? { ...n, hop: 1 } : n)),
  edges: [
    ...NETWORK_SELF_GROUPS.edges,
    { source: SELF_SATO_EDGE.split('__')[0]!, target: SELF_SATO_EDGE.split('__')[1]!, strength: 0.5 },
  ],
};
/** 自分が「子どもの居場所づくり」のメンバーになった図（自分とグループの点線が増える） */
const NET_KODOMO_MEMBER = {
  ...NETWORK_SELF_GROUPS,
  memberships: [...NETWORK_SELF_GROUPS.memberships, { group: GROUP_ID.kodomo, peer: ID.self, strength: 0.2 }],
};
/** 「防災テックの会」と佐藤 花子の接続ができた図 */
const NET_BOUSAI_SATO = {
  ...NETWORK_SELF_GROUPS,
  groups: NETWORK_SELF_GROUPS.groups.map((g) => (g.id === GROUP_ID.bousai ? { ...g, degree: 1 } : g)),
  groupConnections: [{ group: GROUP_ID.bousai, peer: ID.sato, strength: 0.25 }],
};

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
const BOUSAI_CREATED = createdNotice(4, 'bousai', 'suzuki', false);
/** 辞退だけをする申請（図は変わらない） */
const KIMURA_REQUEST = requestNotice(
  5,
  'connection_request',
  'kimura',
  { id: REQUEST_ID.fromKimura, status: 'pending', message: '' },
  false,
);

function install(list: NoticeFixture[] = [SATO_REQUEST, BOUSAI_VOTE, KODOMO_INVITE, BOUSAI_CREATED, KIMURA_REQUEST]) {
  const api = installLoggedInWithGroups();
  api.on(PATH.me, json(200, { ...ME, unreadNotificationCount: list.filter((n) => !n.read).length }));
  api.on(PATH2.notifications, json(200, noticeList(list)));
  api.on(PATH2.read, json(200, { unreadCount: 0 }));
  api.on(
    PATH3.accept(REQUEST_ID.fromSato),
    json(200, connectionRequestBody(REQUEST_ID.fromSato, 'sato', 'self', 'accepted')),
  );
  api.on(
    PATH3.decline(REQUEST_ID.fromKimura),
    json(200, connectionRequestBody(REQUEST_ID.fromKimura, 'kimura', 'self', 'declined')),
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
    PATH3.reject(BOUSAI_VOTE_REQ.id),
    json(200, {
      ...BOUSAI_VOTE_REQ,
      votes: { ...BOUSAI_VOTE_REQ.votes, rejections: 1, myVote: 'reject', canVote: false },
    }),
  );
  api.on(
    PATH2.accept(INVITATION_ID.lab),
    json(200, invitationBody(INVITATION_ID.lab, 'kodomo', 'sato', 'self', 'accepted', 3)),
  );
  api.on(
    PATH2.decline(INVITATION_ID.lab),
    json(200, invitationBody(INVITATION_ID.lab, 'kodomo', 'sato', 'self', 'declined', 3)),
  );
  return api;
}

function pulsingIds(): string[] {
  return latestCy()
    .edges('.is-pulse')
    .map((e) => e.id())
    .sort();
}

async function pulseSeenWithin(ms: number): Promise<boolean> {
  let seen = false;
  for (let t = 0; t < ms; t += 250) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    if (latestCy().edges('.is-pulse').length > 0) seen = true;
  }
  return seen;
}

async function countRises(ms: number, mustInclude?: string): Promise<number> {
  let rises = 0;
  let wasOn = false;
  for (let t = 0; t < ms; t += 250) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    const pulsing = pulsingIds();
    if (pulsing.length > 0 && mustInclude) expect(pulsing).toContain(mustInclude);
    const on = pulsing.length > 0;
    if (on && !wasOn) rises += 1;
    wasOn = on;
  }
  return rises;
}

/** 主画面を出し、最初の表示の脈打ちが終わるまで進める */
async function ready() {
  await openMain();
  await waitFor(() => expect(latestCy().edges('.is-focus-edge').length).toBeGreaterThan(0));
  await pulseSeenWithin(5_000);
}

async function openItem(id: string): Promise<HTMLElement> {
  const li = await findNotice(id);
  if (noticeToggle(li).getAttribute('aria-expanded') !== 'true') fireEvent.click(noticeToggle(li));
  await waitFor(() => expect(noticeBody(li).hidden).toBe(false));
  return li;
}

describe('見えた時に脈打つ（graph-style.md §15.5。T5-2-20）', () => {
  beforeEach(() => stubMatchMedia(false));

  it('T5-2: 「お知らせ」のタブで申請を承認 → 図の静かな取り直しが成功しても「つながり」のタブを出すまで is-pulse が付かない。下のタブで「つながり」にする → 注目の線に3回付く（T5-2-20）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = install();
    await ready();
    api.on(PATH.network('self'), json(200, NET_SATO_CONNECTED));
    await openNoticesTab();
    fireEvent.click(within(await openItem(noticeId(1))).getByRole('button', { name: '承認する' }));
    await waitFor(() => expect(latestCy().getElementById(SELF_SATO_EDGE).length).toBe(1));
    expect(await pulseSeenWithin(6_000)).toBe(false);
    expect(currentTab()).toBe('お知らせ');
    clickTab('つながり');
    await waitForTab('つながり');
    expect(await countRises(6_000, SELF_SATO_EDGE)).toBe(3);
    expect(await pulseSeenWithin(3_000)).toBe(false);
  });

  it('T5-2: 同じく承認の後に「図で見る」を押して「つながり」にしても3回付く（T5-2-20・T5-2-21）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = install();
    await ready();
    api.on(PATH.network('self'), json(200, NET_SATO_CONNECTED));
    await openNoticesTab();
    const li = await openItem(noticeId(1));
    fireEvent.click(within(li).getByRole('button', { name: '承認する' }));
    await waitFor(() => expect(latestCy().getElementById(SELF_SATO_EDGE).length).toBe(1));
    expect(await pulseSeenWithin(2_000)).toBe(false);
    fireEvent.click(await within(li).findByRole('button', { name: '図で見る' }));
    await waitForTab('つながり');
    expect(await countRises(6_000, SELF_SATO_EDGE)).toBe(3);
  });

  it('T5-2: 動きを減らす設定では、「つながり」にしても付かない（T5-2-20）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        matches: /min-width:\s*1024px/.test(query) ? false : /prefers-reduced-motion:\s*reduce/.test(query),
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      })),
    );
    const api = install();
    await openMain();
    await waitFor(() => expect(latestCy().edges('.is-focus-edge').length).toBeGreaterThan(0));
    api.on(PATH.network('self'), json(200, NET_SATO_CONNECTED));
    await openNoticesTab();
    fireEvent.click(within(await openItem(noticeId(1))).getByRole('button', { name: '承認する' }));
    await waitFor(() => expect(latestCy().getElementById(SELF_SATO_EDGE).length).toBe(1));
    clickTab('つながり');
    await waitForTab('つながり');
    expect(await pulseSeenWithin(6_000)).toBe(false);
  });

  it('T5-2: 待っている間に「お知らせ」のタブで別の項目の「見る」を押す（「つながり」に替わる）→ 待っていた注目の線の脈打ちは付かず、その選択の決まりの脈打ちだけになる（T5-2-20）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = install();
    await ready();
    api.on(PATH.network('self'), json(200, NET_SATO_CONNECTED));
    await openNoticesTab();
    fireEvent.click(within(await openItem(noticeId(1))).getByRole('button', { name: '承認する' }));
    await waitFor(() => expect(latestCy().getElementById(SELF_SATO_EDGE).length).toBe(1));
    await pulseSeenWithin(1_000);
    fireEvent.click(
      within(await openItem(noticeId(4))).getByRole('button', { name: `「${GROUP_NAME.bousai}」を見る` }),
    );
    await waitForTab('つながり');
    let sawSatoEdge = false;
    let rises = 0;
    let wasOn = false;
    const outsideFocus = new Set<string>();
    for (let t = 0; t < 6_000; t += 250) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });
      const pulsing = pulsingIds();
      if (pulsing.includes(SELF_SATO_EDGE)) sawSatoEdge = true;
      // 脈打つのは「見る」で選んだ「防災テックの会」の注目の線（is-focus-edge）だけ
      const focus = new Set(
        latestCy()
          .edges('.is-focus-edge')
          .map((e) => e.id()),
      );
      for (const id of pulsing) if (!focus.has(id)) outsideFocus.add(id);
      const on = pulsing.length > 0;
      if (on && !wasOn) rises += 1;
      wasOn = on;
    }
    expect(sawSatoEdge, '待っていた自分と佐藤 花子の線が脈打った').toBe(false);
    // 後半（テスト設計レビュー C1 の提案）: 脈打ちを全部止める実装を落とす。選択の決まり（graph-style.md §11.3）で3回脈打つ
    expect(selectedIds(latestCy()), '「見る」で防災テックの会が選ばれていない').toEqual([GROUP_ID.bousai]);
    expect(rises, '「見る」で選んだ防災テックの会の注目の線が3回脈打たない').toBe(3);
    expect([...outsideFocus], '注目の線でない線が脈打った').toEqual([]);
  });

  it('T5-2: 誘いへの参加で図の静かな取り直しが成功（自分とグループの点線が増える）→ 「つながり」にするまで付かず、した後に付く（T5-2-20）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = install();
    await ready();
    api.on(PATH.network('self'), json(200, NET_KODOMO_MEMBER));
    await openNoticesTab();
    fireEvent.click(within(await openItem(noticeId(3))).getByRole('button', { name: '参加する' }));
    await waitFor(() => expect(api.callsOf(PATH2.accept(INVITATION_ID.lab))).toHaveLength(1));
    await waitFor(() => expect(latestCy().edges('[?isMembership]').length).toBe(4));
    expect(await pulseSeenWithin(5_000)).toBe(false);
    clickTab('つながり');
    await waitForTab('つながり');
    expect(await countRises(6_000)).toBe(3);
  });
});

describe('PC は今のまま（その場で脈打つ。T5-2-20）', () => {
  beforeEach(() => stubMatchMedia(true));

  it('T5-2: PC でお知らせから承認 → 取り直しの後、その場で3回脈打つ（タブは無い）（T5-2-20）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = install();
    await ready();
    api.on(PATH.network('self'), json(200, NET_SATO_CONNECTED));
    const btn = within(document.querySelector<HTMLElement>('.app-header')!).getByRole('button', { name: /^お知らせ/ });
    fireEvent.click(btn);
    fireEvent.click(within(await openItem(noticeId(1))).getByRole('button', { name: '承認する' }));
    await waitFor(() => expect(latestCy().getElementById(SELF_SATO_EDGE).length).toBe(1));
    expect(await countRises(6_000, SELF_SATO_EDGE)).toBe(3);
  });
});

describe('お知らせの「図で見る」（mobile.md §10・notifications.md §10.2。T5-2-21）', () => {
  beforeEach(() => stubMatchMedia(false));

  const shows: [string, number, string, unknown][] = [
    ['つながりの申請の承認', 1, '承認する', NET_SATO_CONNECTED],
    ['自分の賛成でのグループの接続の成立', 2, '賛成する', NET_BOUSAI_SATO],
    ['誘いへの参加', 3, '参加する', NET_KODOMO_MEMBER],
  ];
  for (const [label, n, button, net] of shows) {
    it(`T5-2: ${label}の後、その項目の状態の文の下に「図で見る」がある。自動では「つながり」に替わらない（aria-current は「お知らせ」のまま）（T5-2-21）`, async () => {
      const api = install();
      await openMain();
      api.on(PATH.network('self'), json(200, net));
      await openNoticesTab();
      const li = await openItem(noticeId(n));
      fireEvent.click(within(li).getByRole('button', { name: button }));
      const jump = await within(li).findByRole('button', { name: '図で見る' });
      expect(jump.tagName).toBe('BUTTON');
      expect(currentTab()).toBe('お知らせ');
    });
  }

  const noShows: [string, number, string][] = [
    ['申請の辞退', 5, '辞退する'],
    ['グループの接続の申請への反対', 2, '反対する'],
    ['誘いの辞退', 3, '辞退する'],
  ];
  for (const [label, n, button] of noShows) {
    it(`T5-2: ${label}の後（図を取り直さない返事）は「図で見る」を出さない（T5-2-21）`, async () => {
      install();
      await openMain();
      await openNoticesTab();
      const li = await openItem(noticeId(n));
      fireEvent.click(within(li).getByRole('button', { name: button }));
      await waitFor(() => expect(within(li).queryByRole('button', { name: button })).toBeNull());
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30));
      });
      expect(within(li).queryByRole('button', { name: '図で見る' })).toBeNull();
    });
  }

  it('T5-2: 「図で見る」を押す → 「つながり」のタブに替わり、シートが閉じ（選択は残る）、フォーカスは中心の見出し。一覧を読み直すと「図で見る」は消える（T5-2-21）', async () => {
    const api = install();
    await openMain();
    api.on(PATH.network('self'), json(200, NET_SATO_CONNECTED));
    // 先に「探す・一覧」の図の一覧で佐藤 花子を選び、シートを開いておく（「選択は残る」を確かめるため。テスト設計レビュー C1 の提案）
    clickTab('探す・一覧');
    await waitForTab('探す・一覧');
    fireEvent.click(
      await within(peopleList()).findByRole('button', { name: new RegExp(`^${NAME.sato}`), hidden: true }),
    );
    await waitForTab('つながり');
    await waitForSheet(true);
    await waitFor(() => expect(selectedIds(latestCy())).toEqual([ID.sato]));
    await openNoticesTab();
    const li = await openItem(noticeId(1));
    fireEvent.click(within(li).getByRole('button', { name: '承認する' }));
    fireEvent.click(await within(li).findByRole('button', { name: '図で見る' }));
    await waitForTab('つながり');
    await waitForSheet(false);
    expect(isSheetOpen()).toBe(false);
    await waitFor(() => expect(document.activeElement?.id).toBe('graph-center-title'));
    // 選択は残る（取り直した図でも佐藤 花子が選ばれたまま）
    await waitFor(() => expect(latestCy().getElementById(SELF_SATO_EDGE).length).toBe(1));
    expect(selectedIds(latestCy())).toEqual([ID.sato]);
    // お知らせのタブに戻ると一覧を取り直す（読み直し）→ 「図で見る」は消える
    api.on(
      PATH2.notifications,
      json(
        200,
        noticeList([
          {
            ...SATO_REQUEST,
            read: true,
            actionRequired: false,
            request: { ...SATO_REQUEST.request!, status: 'accepted' },
          },
        ]),
      ),
    );
    await openNoticesTab();
    await waitFor(() => expect(document.querySelectorAll('li.notice button')).not.toHaveLength(0));
    expect(
      [...document.querySelectorAll('li.notice button')].filter((b) => b.textContent?.trim() === '図で見る'),
    ).toHaveLength(0);
  });
});
