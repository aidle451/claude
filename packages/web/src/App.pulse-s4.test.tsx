// 自分の操作による図の静かな取り直しで注目の線が増えた時の脈打ちのテスト。
// 受入条件 FB3-1-20（(1)〜(9)）・T4-2-01（B10: グループを注目にした「見る」）・T4-2-02（B11: 待ちの間に別のきっかけ）
// 画面仕様: docs/design/ui/graph-style.md §15.1（きっかけのすべて）・§15.2（待ちの間の別のきっかけは待っている脈打ちを捨てる。B12）、
//          §11.3（注目の線の id の組が増えた時だけ。focusEdgesGrew）、notifications.md §9.2
// 脈打ちの数え方は App.notice-view-redraw.test.tsx と同じ（250ms ずつ進め、is-pulse が付き始めた回数を数える）
import { act, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ERR, deferred, json, stubMatchMedia } from './test/fake-api';
import {
  GROUP_CREATED,
  GROUP_ID,
  GROUP_NAME,
  ID,
  INTERFACE_CATALOG,
  INVITATION_ID,
  ME,
  NETWORK_SELF_GROUPS,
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
  networkGroup,
  noticeId,
  noticeList,
  peerEnd,
  requestNotice,
} from './test/fixtures';
import { created, latestCy, resetCreated } from './test/cy-registry';
import { findConnectButton, findNotice, noticeBody, noticeToggle } from './test/connect-screen';
import {
  findDetailHeading,
  findInterfaceBox,
  nameInput,
  openCreate,
  openNotices,
  purposeInput,
  selectGroupFromList,
  setValue,
  submitButton,
} from './test/groups-screen';
import { centerOn, findDetailName, graphStatus, openMain, selectFromList, text } from './test/screen';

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
    {
      source: edgeId(ID.self, ID.sato).split('__')[0]!,
      target: edgeId(ID.self, ID.sato).split('__')[1]!,
      strength: 0.5,
    },
  ],
};
/** 「防災テックの会」と佐藤 花子の接続ができた図（自分には着かない） */
const NET_BOUSAI_SATO = {
  ...NETWORK_SELF_GROUPS,
  groups: NETWORK_SELF_GROUPS.groups.map((g) => (g.id === GROUP_ID.bousai ? { ...g, degree: 1 } : g)),
  groupConnections: [{ group: GROUP_ID.bousai, peer: ID.sato, strength: 0.25 }],
};
/** 自分が「子どもの居場所づくり」のメンバーになった図（自分とグループの点線が増える） */
const NET_KODOMO_MEMBER = {
  ...NETWORK_SELF_GROUPS,
  memberships: [...NETWORK_SELF_GROUPS.memberships, { group: GROUP_ID.kodomo, peer: ID.self, strength: 0.2 }],
};
/** 作ったグループと自分の点線が増えた図 */
const NET_WITH_CREATED = {
  ...NETWORK_SELF_GROUPS,
  groups: [...NETWORK_SELF_GROUPS.groups, networkGroup(GROUP_CREATED)].sort((a, b) => (a.name < b.name ? -1 : 1)),
  memberships: [...NETWORK_SELF_GROUPS.memberships, { group: GROUP_ID.created, peer: ID.self, strength: 0.4 }],
};
/** 線の組は同じで、似ている度だけ違う図（応答が届いた目印） */
const NET_SAME_MARKED = {
  ...NETWORK_SELF_GROUPS,
  edges: NETWORK_SELF_GROUPS.edges.map((e) =>
    `${e.source}__${e.target}` === edgeId(ID.self, ID.tanaka) ? { ...e, strength: 0.1 } : e,
  ),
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
/** 「防災テックの会」と佐藤 花子の接続の成立のお知らせ（「見る」で取り直す。T4-2-01） */
const BOUSAI_ACCEPTED = groupRequestNotice(
  4,
  'group_request_accepted',
  'sato',
  groupRequest({
    id: 'ffffffff-1000-4000-8000-000000000009',
    from: peerEnd('sato'),
    to: groupEnd('bousai', 2),
    requestedBy: 'sato',
    status: 'accepted',
  }),
  false,
);

function install(list: NoticeFixture[] = [SATO_REQUEST, BOUSAI_VOTE, KODOMO_INVITE, BOUSAI_ACCEPTED]) {
  const api = installLoggedInWithGroups();
  api.on(PATH.me, json(200, { ...ME, unreadNotificationCount: list.filter((n) => !n.read).length }));
  api.on(PATH2.notifications, json(200, noticeList(list)));
  api.on(PATH2.read, json(200, { unreadCount: 0 }));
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

function reducedMotion() {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: /min-width:\s*1024px/.test(query) ? true : /prefers-reduced-motion:\s*reduce/.test(query),
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })),
  );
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

function pulsingIds(): string[] {
  return latestCy()
    .edges('.is-pulse')
    .map((e) => e.id())
    .sort();
}

function focusEdgeIds(): string[] {
  return latestCy()
    .edges('.is-focus-edge')
    .map((e) => e.id())
    .sort();
}

/** ms の間に is-pulse が付き始めた回数。付いている間は注目の線のすべてと同じ */
async function countRises(ms: number): Promise<number> {
  let rises = 0;
  let wasOn = false;
  for (let t = 0; t < ms; t += 250) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    const pulsing = pulsingIds();
    if (pulsing.length > 0) expect(pulsing).toEqual(focusEdgeIds());
    const on = pulsing.length > 0;
    if (on && !wasOn) rises += 1;
    wasOn = on;
  }
  return rises;
}

function noPulseAnywhere(): boolean {
  return created.every(({ cy }) => cy.destroyed() || cy.edges('.is-pulse').length === 0);
}

/** 主画面を出し、最初の表示の脈打ちが終わるまで進める */
async function ready(api: ReturnType<typeof install>) {
  await openMain();
  await waitFor(() => expect(focusEdgeIds().length).toBeGreaterThan(0));
  await pulseSeenWithin(5_000);
  return api;
}

async function clickInNotice(id: string, name: string) {
  await openNotices();
  const li = await findNotice(id);
  if (noticeToggle(li).getAttribute('aria-expanded') !== 'true') fireEvent.click(noticeToggle(li));
  await waitFor(() => expect(noticeBody(li).hidden).toBe(false));
  fireEvent.click(within(li).getByRole('button', { name }));
}

describe('自分の操作による取り直しで注目の線が増えたら3回脈打つ（graph-style.md §15.1。FB3-1-20）', () => {
  it('FB3-1: (1) 注目が自分の時、お知らせから佐藤 花子の申請を承認 → 取り直しで自分と佐藤 花子の線が増え、応答の後に3回脈打つ。応答の前は付かない（FB3-1-20）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = await ready(install());
    const hold = deferred();
    api.on(PATH.network('self'), () => hold.promise);
    await clickInNotice(noticeId(1), '承認する');
    await waitFor(() => expect(api.callsOf(PATH3.accept(REQUEST_ID.fromSato))).toHaveLength(1));
    expect(await pulseSeenWithin(2_000)).toBe(false);
    await act(async () => {
      hold.resolve(json(200, NET_SATO_CONNECTED));
    });
    await waitFor(() => expect(latestCy().getElementById(SELF_SATO_EDGE).length).toBe(1));
    expect(focusEdgeIds()).toContain(SELF_SATO_EDGE);
    expect(await countRises(6_000)).toBe(3);
    expect(await pulseSeenWithin(3_000)).toBe(false);
  });

  it('FB3-1: (2a) 注目が「防災テックの会」（自分がメンバー）の時、お知らせからそのグループへの佐藤 花子の申請に賛成して成立 → グループと佐藤 花子の線が増え、3回脈打つ（FB3-1-20）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = await ready(install());
    await selectGroupFromList(GROUP_NAME.bousai);
    await findDetailHeading(GROUP_NAME.bousai);
    await pulseSeenWithin(5_000);
    api.on(PATH.network('self'), json(200, NET_BOUSAI_SATO));
    await clickInNotice(noticeId(2), '賛成する');
    await waitFor(() => expect(latestCy().edges('[?isGroupConnection]')).toHaveLength(1));
    await waitFor(() => expect(focusEdgeIds()).toContain(`gc__${GROUP_ID.bousai}__${ID.sato}`));
    expect(await countRises(6_000)).toBe(3);
  });

  it('FB3-1: (2b) 注目が自分の時、同じ賛成で成立 → 増えた線は自分に着かないので脈打たない（FB3-1-20）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = await ready(install());
    api.on(PATH.network('self'), json(200, NET_BOUSAI_SATO));
    await clickInNotice(noticeId(2), '賛成する');
    await waitFor(() => expect(latestCy().edges('[?isGroupConnection]')).toHaveLength(1));
    expect(await pulseSeenWithin(5_000)).toBe(false);
  });

  it('FB3-1: (3) 取り直しで注目の線の組が増えない（似ている度だけ違う）→ 脈打たない（FB3-1-20）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = await ready(install());
    api.on(PATH.network('self'), json(200, NET_SAME_MARKED));
    await clickInNotice(noticeId(1), '承認する');
    await waitFor(() => expect(latestCy().getElementById(edgeId(ID.self, ID.tanaka)).data('strength')).toBe(0.1));
    expect(await pulseSeenWithin(5_000)).toBe(false);
  });

  it('FB3-1: (4) 取り直しが失敗（503）→ 脈打たない（FB3-1-20）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = await ready(install());
    api.on(PATH.network('self'), ERR.dbUnavailable());
    await clickInNotice(noticeId(1), '承認する');
    await waitFor(() => expect(text(graphStatus())).toContain('データベースに接続できません'));
    for (let t = 0; t < 5_000; t += 250) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });
      expect(noPulseAnywhere()).toBe(true);
    }
  });

  it('FB3-1: (5) 取り直しの応答を待つ間に別のきっかけ（誘いに参加）の取り直しが入る → 待っている脈打ちは捨て、最後のきっかけの規則だけで3回が1組だけ（B12）（FB3-1-20）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = await ready(install());
    const first = deferred();
    const second = deferred();
    let n = 0;
    api.on(PATH.network('self'), () => (++n === 1 ? first.promise : second.promise));
    await clickInNotice(noticeId(1), '承認する');
    await waitFor(() => expect(n).toBe(1));
    await clickInNotice(noticeId(3), '参加する');
    await waitFor(() => expect(n).toBe(2));
    await act(async () => {
      first.resolve(json(200, NET_SATO_CONNECTED));
    });
    expect(await pulseSeenWithin(2_000)).toBe(false);
    await act(async () => {
      second.resolve(json(200, { ...NET_SATO_CONNECTED, memberships: NET_KODOMO_MEMBER.memberships }));
    });
    await waitFor(() => expect(latestCy().getElementById(SELF_SATO_EDGE).length).toBe(1));
    expect(await countRises(9_000)).toBe(3);
  });

  it('FB3-1: (6) 動きを減らす設定では、承認の後の取り直しで線が増えても一度も脈打たない（FB3-1-20）', async () => {
    reducedMotion();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = install();
    await openMain();
    api.on(PATH.network('self'), json(200, NET_SATO_CONNECTED));
    await clickInNotice(noticeId(1), '承認する');
    await waitFor(() => expect(latestCy().getElementById(SELF_SATO_EDGE).length).toBe(1));
    expect(await pulseSeenWithin(5_000)).toBe(false);
  });

  it('FB3-1: (7) 詳細から承認して成立（ピアどうし。注目は佐藤 花子）→ 佐藤 花子の線が増え、3回脈打つ（FB3-1-20）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = install([]);
    api.on(
      PATH.detail('sato'),
      json(
        200,
        detailWith('sato', {
          pendingRequest: {
            id: REQUEST_ID.fromSato,
            direction: 'incoming',
            message: '',
            createdAt: '2026-10-28T00:00:00.000Z',
          },
        }),
      ),
    );
    await ready(api);
    await selectFromList('sato');
    await findDetailName('sato');
    await pulseSeenWithin(5_000);
    api.on(PATH.detail('sato'), json(200, detailWith('sato', { hop: 1, pendingRequest: null })));
    api.on(PATH.network('self'), json(200, NET_SATO_CONNECTED));
    fireEvent.click(await findConnectButton('承認する'));
    await waitFor(() => expect(latestCy().getElementById(SELF_SATO_EDGE).length).toBe(1));
    await waitFor(() => expect(focusEdgeIds()).toContain(SELF_SATO_EDGE));
    expect(await countRises(6_000)).toBe(3);
  });

  it('FB3-1: (8) お知らせから誘いに参加（注目は自分）→ 自分とそのグループの点線が増えて3回（FB3-1-20）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = await ready(install());
    api.on(PATH.network('self'), json(200, NET_KODOMO_MEMBER));
    await clickInNotice(noticeId(3), '参加する');
    await waitFor(() => expect(focusEdgeIds().some((id) => id.includes(GROUP_ID.kodomo))).toBe(true));
    expect(await countRises(6_000)).toBe(3);
  });

  it('FB3-1: (9) ピアグループを作る → 201 の後の取り直しで自分と作ったグループの点線が増え、3回脈打つ（FB3-1-20）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = install([]);
    api.on(PATH2.interfaces, json(200, INTERFACE_CATALOG));
    api.on(PATH2.createGroup, json(201, GROUP_CREATED));
    await ready(api);
    api.on(PATH.network('self'), json(200, NET_WITH_CREATED));
    await openCreate();
    setValue(nameInput(), GROUP_CREATED.name);
    setValue(purposeInput(), '目的');
    fireEvent.click(await findInterfaceBox('地域を元気にしたい'));
    fireEvent.click(submitButton());
    await waitFor(() => expect(latestCy().$id(GROUP_ID.created).length).toBe(1));
    await waitFor(() => expect(focusEdgeIds().some((id) => id.includes(GROUP_ID.created))).toBe(true));
    expect(await countRises(6_000)).toBe(3);
  });
});

describe('テストの整理（T4-2-01・T4-2-02）', () => {
  it('T4-2: グループ（防災テックの会）を注目にしたまま、成立のお知らせの「見る」（グループの端）で取り直し、そのグループに着く線が増える → 応答の後に3回脈打つ（B10）（T4-2-01）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = await ready(install());
    await selectGroupFromList(GROUP_NAME.bousai);
    await findDetailHeading(GROUP_NAME.bousai);
    await pulseSeenWithin(5_000);
    const hold = deferred();
    api.on(PATH.network('self'), () => hold.promise);
    await clickInNotice(noticeId(4), `「${GROUP_NAME.bousai}」を見る`);
    await waitFor(() => expect(api.callsOf(PATH.network('self')).length).toBeGreaterThan(0));
    expect(await pulseSeenWithin(2_000)).toBe(false);
    await act(async () => {
      hold.resolve(json(200, NET_BOUSAI_SATO));
    });
    await waitFor(() => expect(latestCy().edges('[?isGroupConnection]')).toHaveLength(1));
    await waitFor(() => expect(focusEdgeIds()).toContain(`gc__${GROUP_ID.bousai}__${ID.sato}`));
    expect(await countRises(6_000)).toBe(3);
  });

  it('T4-2: 「見る」の取り直しの応答を待つ間に、承認の後の取り直しが入る → 待っている「見る」の脈打ちは捨て、後の取り直しの規則だけで脈打つ（線が増えたので3回が1組だけ）（B11）（T4-2-02）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = await ready(install());
    const first = deferred();
    const second = deferred();
    let n = 0;
    api.on(PATH.network('self'), () => (++n === 1 ? first.promise : second.promise));
    await clickInNotice(noticeId(4), `「${GROUP_NAME.bousai}」を見る`);
    await waitFor(() => expect(n).toBe(1));
    await clickInNotice(noticeId(1), '承認する');
    await waitFor(() => expect(n).toBe(2));
    await act(async () => {
      first.resolve(json(200, NET_BOUSAI_SATO));
    });
    expect(await pulseSeenWithin(2_000)).toBe(false);
    await act(async () => {
      second.resolve(
        json(200, {
          ...NET_SATO_CONNECTED,
          groupConnections: NET_BOUSAI_SATO.groupConnections,
          groups: NET_BOUSAI_SATO.groups,
        }),
      );
    });
    await waitFor(() => expect(latestCy().getElementById(SELF_SATO_EDGE).length).toBe(1));
    expect(await countRises(9_000)).toBe(3);
  });

  it('T4-2: 「見る」の取り直しの応答を待つ間に中心を変える → 待っている脈打ちと取り直しの応答は捨て、中心の切り替えの規則で脈打つ（T4-2-02）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = await ready(install());
    const hold = deferred();
    api.on(PATH.network('self'), () => hold.promise);
    await clickInNotice(noticeId(1), '承認する');
    await waitFor(() => expect(api.callsOf(PATH3.accept(REQUEST_ID.fromSato))).toHaveLength(1));
    await centerOn('sato');
    await act(async () => {
      hold.resolve(json(200, NET_SATO_CONNECTED));
    });
    const rises = await countRises(6_000);
    expect(rises).toBeLessThanOrEqual(3);
    await waitFor(() => expect(focusEdgeIds().length).toBeGreaterThan(0));
  });
});
