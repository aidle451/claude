// 成立のお知らせの「見る」で図を静かに取り直す（ユーザー決定 2026-10-28。Sprint 3 サイクル2 UI #11 の案A）画面のテスト。
// 受入条件 S3-2-24（取り直しのきっかけ・中心・読み込み中を出さない・失敗）・UR3-1-26（脈打ちは取り直しの成功の後に作り直した図で始める。
//   同じ注目の点でも注目の線の id の組が増えた時は脈打つ。ユーザー決定 2026-10-29）
// 画面仕様: docs/design/ui/notifications.md §8.1 の「見る」のボタン、graph.md §8.3 の「成立のお知らせの「見る」」・§4.2、
//          graph-style.md §11.3 の「成立のお知らせの「見る」の時」・§11.4
// 脈打ちの確かめは偽の時計（shouldAdvanceTime: waitFor が動くように実時間でも少し進む）。App.graph-s3.test.tsx と同じ数え方
import { act, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ERR, deferred, json, stubMatchMedia } from './test/fake-api';
import {
  GROUP_ID,
  GROUP_NAME,
  ID,
  ME,
  NAME,
  NETWORK_SATO,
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
  noticeId,
  noticeList,
  peerEnd,
  requestNotice,
} from './test/fixtures';
import { created, latestCy, resetCreated, selectedIds } from './test/cy-registry';
import { findNotice, noticeBody, noticeToggle, selectionFullText } from './test/connect-screen';
import { findDetailHeading, openNotices, settle } from './test/groups-screen';
import {
  centerOn,
  detailPane,
  findDetailName,
  graphStatus,
  openMain,
  selectFromList,
  text,
  waitForCenter,
} from './test/screen';

import { openNoticesTab } from './test/mobile-screen';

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

const [SA, SB] = [ID.self, ID.sato].sort() as [string, string];
/** 自分と佐藤 花子の線の id（graph/elements.ts の `${source}__${target}`） */
const SELF_SATO_EDGE = `${SA}__${SB}`;
const [KA, KB] = [ID.self, ID.kimura].sort() as [string, string];
const SELF_KIMURA_EDGE = `${KA}__${KB}`;

/** 取り直しの応答: 佐藤 花子が1次になり、自分との線ができた図 */
const NET_SATO_CONNECTED = {
  ...NETWORK_SELF_GROUPS,
  nodes: NETWORK_SELF_GROUPS.nodes.map((n) => (n.id === ID.sato ? { ...n, hop: 1 } : n)),
  edges: [...NETWORK_SELF_GROUPS.edges, { source: SA, target: SB, strength: 0.5 }],
};

/** 2人の線の id（network の edges と同じく、文字列として小さい id が source） */
function edgeId(x: string, y: string): string {
  const [s, t] = [x, y].sort() as [string, string];
  return `${s}__${t}`;
}
const SELF_TANAKA_EDGE = edgeId(ID.self, ID.tanaka);
const SUZUKI_SATO_EDGE = edgeId(ID.suzuki, ID.sato);
const SATO_TAKAHASHI_EDGE = edgeId(ID.sato, ID.takahashi);
const SUZUKI_TAKAHASHI_EDGE = edgeId(ID.suzuki, ID.takahashi);

/** network の edges のうち id が target の線の似ている度を strength にした並び */
function withStrength<T extends { source: string; target: string; strength: number }>(
  edges: T[],
  target: string,
  strength: number,
): T[] {
  return edges.map((e) => (`${e.source}__${e.target}` === target ? { ...e, strength } : e));
}

/** 取り直しの応答: 線の組は今の図と同じで、佐藤 花子に着かない線（自分と田中）の似ている度だけ 0 → 0.1（応答が届いた目印） */
const NET_SAME_EDGES_MARKED = {
  ...NETWORK_SELF_GROUPS,
  edges: withStrength(NETWORK_SELF_GROUPS.edges, SELF_TANAKA_EDGE, 0.1),
};

/** 取り直しの応答: 佐藤 花子に着く線の組は同じで、鈴木 一郎との線の似ている度（太さ）だけ 0.75 → 0.3 */
const NET_SATO_STRENGTH_ONLY = {
  ...NETWORK_SELF_GROUPS,
  edges: withStrength(NETWORK_SELF_GROUPS.edges, SUZUKI_SATO_EDGE, 0.3),
};

/** 取り直しの応答: 佐藤 花子と高橋の線が無くなった図（佐藤 花子に着く線が減っただけ） */
const NET_SATO_SHRUNK = {
  ...NETWORK_SELF_GROUPS,
  edges: NETWORK_SELF_GROUPS.edges.filter((e) => `${e.source}__${e.target}` !== SATO_TAKAHASHI_EDGE),
};

/** 2回目の取り直しの応答: NET_SATO_CONNECTED と同じ線の組で、自分と佐藤 花子の線の似ている度だけ 0.5 → 0.6 */
const NET_SATO_CONNECTED_AGAIN = {
  ...NET_SATO_CONNECTED,
  edges: withStrength(NET_SATO_CONNECTED.edges, SELF_SATO_EDGE, 0.6),
};

/** 取り直しの応答: NET_SATO_CONNECTED に鈴木 一郎と高橋の線を足した図（鈴木 一郎に着く線も増える） */
const NET_SATO_AND_SUZUKI_GROWN = {
  ...NET_SATO_CONNECTED,
  edges: [
    ...NET_SATO_CONNECTED.edges,
    {
      source: SUZUKI_TAKAHASHI_EDGE.split('__')[0]!,
      target: SUZUKI_TAKAHASHI_EDGE.split('__')[1]!,
      strength: 0.2,
    },
  ],
};

/** 取り直しの応答: 図にいなかった木村 五郎が1次で入った図 */
const NET_KIMURA_CONNECTED = {
  ...NETWORK_SELF_GROUPS,
  nodes: [...NETWORK_SELF_GROUPS.nodes, { id: ID.kimura, name: NAME.kimura, hop: 1, degree: 2, interfaces: [] }],
  edges: [...NETWORK_SELF_GROUPS.edges, { source: KA, target: KB, strength: 0.25 }],
};

/** 取り直しの応答: 自分と「子どもの居場所づくり」の接続ができた図 */
const NET_KODOMO_CONNECTED = {
  ...NETWORK_SELF_GROUPS,
  groups: NETWORK_SELF_GROUPS.groups.map((g) => (g.id === GROUP_ID.kodomo ? { ...g, degree: 1 } : g)),
  groupConnections: [{ group: GROUP_ID.kodomo, peer: ID.self, strength: 0.5 }],
};

/** 自分の申請を佐藤 花子が承認した（connection_request_accepted） */
function satoAccepted(n = 1, read = false): NoticeFixture {
  return requestNotice(
    n,
    'connection_request_accepted',
    'sato',
    { id: REQUEST_ID.toSato, status: 'accepted', message: '' },
    read,
  );
}

/** 自分の申請を木村 五郎（今の図にいない）が承認した */
function kimuraAccepted(n = 2): NoticeFixture {
  return requestNotice(
    n,
    'connection_request_accepted',
    'kimura',
    { id: REQUEST_ID.fromKimura, status: 'accepted', message: '' },
    false,
  );
}

/** 自分 → 「子どもの居場所づくり」の接続が成立した（group_request_accepted。「見る」はグループの端だけ） */
function kodomoAccepted(n = 3): NoticeFixture {
  return groupRequestNotice(
    n,
    'group_request_accepted',
    'sato',
    groupRequest({ from: peerEnd('self'), to: groupEnd('kodomo', 2), requestedBy: 'self', status: 'accepted' }),
    false,
  );
}

/** 「防災テックの会」→ 佐藤 花子の接続が成立した（相手がピア。「見る」はグループとピアの端の2つ） */
function bousaiToSatoAccepted(n = 4): NoticeFixture {
  return groupRequestNotice(
    n,
    'group_request_accepted',
    'sato',
    groupRequest({ from: groupEnd('bousai', 2), to: peerEnd('sato'), requestedBy: 'self', status: 'accepted' }),
    false,
  );
}

/** ログイン済み・お知らせの一覧 list。既読の応答は件数 0 */
function install(list: NoticeFixture[]) {
  const api = installLoggedInWithGroups();
  api.on(PATH.me, json(200, { ...ME, unreadNotificationCount: list.filter((n) => !n.read).length }));
  api.on(PATH2.notifications, json(200, noticeList(list)));
  api.on(PATH2.read, json(200, { unreadCount: 0 }));
  return api;
}

/** お知らせの項目を開いて（閉じていれば見出しの行を押す）、中の「見る」のボタンを返す */
async function openItemAndFindView(id: string, label: string): Promise<HTMLElement> {
  const li = await findNotice(id);
  const toggle = noticeToggle(li);
  if (toggle.getAttribute('aria-expanded') !== 'true') fireEvent.click(toggle);
  await waitFor(() => expect(noticeBody(li).hidden).toBe(false));
  return within(li).getByRole('button', { name: label });
}

function graphState(): string | null {
  return graphStatus().getAttribute('data-state');
}

// ---- 脈打ちの数え方（App.graph-s3.test.tsx と同じ） ----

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

async function advanceUntilPulse(ms: number): Promise<boolean> {
  for (let t = 0; t < ms; t += 250) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    if (latestCy().edges('.is-pulse').length > 0) return true;
  }
  return false;
}

/**
 * ms の間 250ms ずつ進め、is-pulse が付き始めた回数（山の数）を数える。付いている間は、付いた線が expected と同じであること
 * （選んだ時に既に山に入っていても1回と数える。App.graph-s3.test.tsx と同じ数え方）
 */
async function countRises(ms: number, expected: string[]): Promise<number> {
  let rises = 0;
  let wasOn = false;
  for (let t = 0; t < ms; t += 250) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    const pulsing = pulsingIds();
    if (pulsing.length > 0) expect(pulsing).toEqual(expected);
    const on = pulsing.length > 0;
    if (on && !wasOn) rises += 1;
    wasOn = on;
  }
  return rises;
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

function edgesTouching(id: string): string[] {
  return latestCy()
    .edges()
    .filter((e) => e.data('source') === id || e.data('target') === id)
    .map((e) => e.id())
    .sort();
}

/** 作ったどの Cytoscape.js（外されたものを除く）にも is-pulse の線が無い */
function noPulseAnywhere(): boolean {
  return created.every(({ cy }) => cy.destroyed() || cy.edges('.is-pulse').length === 0);
}

function reducedMotionMatchMedia() {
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

describe('成立のお知らせの「見る」で図を静かに取り直す（notifications.md §8.1・graph.md §8.3。S3-2-24）', () => {
  it('S3-2: connection_request_accepted の「佐藤 花子さんの詳細を見る」→ S3-2-23 と同じ選ぶ動き（GET /peers/<id> を1回・選択中・フォーカス #detail-title）に加えて、今の中心の network が1回だけ呼ばれ、その間「つながりを読み込み中…」が出ない（.status は idle）。応答の図に自分と佐藤 花子の線が出る（S3-2-24）', async () => {
    const api = install([satoAccepted()]);
    await openMain();
    const netBefore = api.callsOf(PATH.network('self')).length;
    const detailBefore = api.callsOf(PATH.detail('sato')).length;
    const hold = deferred();
    api.on(PATH.network('self'), () => hold.promise);
    await openNotices();
    const view = await openItemAndFindView(noticeId(1), `${NAME.sato}さんの詳細を見る`);
    // 開いただけ（既読にしただけ）では取り直さない
    await settle();
    expect(api.callsOf(PATH.network('self'))).toHaveLength(netBefore);
    fireEvent.click(view);
    await waitFor(() => expect(api.callsOf(PATH.detail('sato')).length).toBe(detailBefore + 1));
    await findDetailName('sato');
    await waitFor(() => expect(document.activeElement?.id).toBe('detail-title'));
    await waitFor(() => expect(api.callsOf(PATH.network('self')).length).toBe(netBefore + 1));
    // 取り直しの間: 読み込み中を出さず、今の図で佐藤 花子が選択中
    expect(text(graphStatus())).not.toContain('読み込み中');
    expect(graphState()).toBe('idle');
    expect(selectedIds(latestCy())).toEqual([ID.sato]);
    await act(async () => {
      hold.resolve(json(200, NET_SATO_CONNECTED));
    });
    await waitFor(() => expect(latestCy().getElementById(SELF_SATO_EDGE).length).toBe(1));
    expect(selectedIds(latestCy())).toEqual([ID.sato]);
    await settle();
    // 1回だけ。詳細は呼び直さない。フォーカスは #detail-title のまま
    expect(api.callsOf(PATH.network('self'))).toHaveLength(netBefore + 1);
    expect(api.callsOf(PATH.detail('sato'))).toHaveLength(detailBefore + 1);
    expect(document.activeElement?.id).toBe('detail-title');
    expect(graphState()).toBe('idle');
  });

  it('S3-2: 今の図にいない人（木村 五郎）の成立のお知らせの「見る」→ 取り直しの間も後も「今の図には入っていません」が出ず、応答の図で木村 五郎が選択中になり自分との線が出る（graph.md §8.3。S3-2-24）', async () => {
    const api = install([kimuraAccepted()]);
    await openMain();
    const netBefore = api.callsOf(PATH.network('self')).length;
    const hold = deferred();
    api.on(PATH.network('self'), () => hold.promise);
    await openNotices();
    fireEvent.click(await openItemAndFindView(noticeId(2), `${NAME.kimura}さんの詳細を見る`));
    await findDetailName('kimura');
    await waitFor(() => expect(api.callsOf(PATH.network('self')).length).toBe(netBefore + 1));
    await settle();
    expect(selectionFullText()).not.toContain('今の図には入っていません');
    expect(text(detailPane())).not.toContain('今の図には入っていません');
    await act(async () => {
      hold.resolve(json(200, NET_KIMURA_CONNECTED));
    });
    await waitFor(() => expect(latestCy().getElementById(SELF_KIMURA_EDGE).length).toBe(1));
    await waitFor(() => expect(selectedIds(latestCy())).toEqual([ID.kimura]));
    expect(selectionFullText()).not.toContain('今の図には入っていません');
    expect(text(detailPane())).not.toContain('今の図には入っていません');
  });

  it('S3-2: group_request_accepted の「「子どもの居場所づくり」を見る」→ グループの詳細（GET /peer-groups/<id> を1回・フォーカス #detail-title）に加えて network が1回、読み込み中なし。応答の図に自分とグループの接続の線が出る（S3-2-24）', async () => {
    const api = install([kodomoAccepted()]);
    await openMain();
    const netBefore = api.callsOf(PATH.network('self')).length;
    const groupBefore = api.callsOf(PATH2.group(GROUP_ID.kodomo)).length;
    const hold = deferred();
    api.on(PATH.network('self'), () => hold.promise);
    await openNotices();
    fireEvent.click(await openItemAndFindView(noticeId(3), `「${GROUP_NAME.kodomo}」を見る`));
    await findDetailHeading(GROUP_NAME.kodomo);
    await waitFor(() => expect(document.activeElement?.id).toBe('detail-title'));
    expect(api.callsOf(PATH2.group(GROUP_ID.kodomo))).toHaveLength(groupBefore + 1);
    await waitFor(() => expect(api.callsOf(PATH.network('self')).length).toBe(netBefore + 1));
    expect(graphState()).toBe('idle');
    await act(async () => {
      hold.resolve(json(200, NET_KODOMO_CONNECTED));
    });
    await waitFor(() => expect(latestCy().edges('[?isGroupConnection]')).toHaveLength(1));
    await settle();
    expect(api.callsOf(PATH.network('self'))).toHaveLength(netBefore + 1);
  });

  for (const [label, name] of [
    ['ピアの端の「佐藤 花子さんの詳細を見る」', `${NAME.sato}さんの詳細を見る`],
    ['グループの端の「「防災テックの会」を見る」', `「${GROUP_NAME.bousai}」を見る`],
  ] as const) {
    it(`S3-2: 相手がピアの group_request_accepted の${label}でも network が1回呼ばれ、読み込み中なし（S3-2-24）`, async () => {
      const api = install([bousaiToSatoAccepted()]);
      await openMain();
      const netBefore = api.callsOf(PATH.network('self')).length;
      await openNotices();
      fireEvent.click(await openItemAndFindView(noticeId(4), name));
      await waitFor(() => expect(document.activeElement?.id).toBe('detail-title'));
      await waitFor(() => expect(api.callsOf(PATH.network('self')).length).toBe(netBefore + 1));
      expect(text(graphStatus())).not.toContain('読み込み中');
      await settle();
      expect(api.callsOf(PATH.network('self'))).toHaveLength(netBefore + 1);
    });
  }

  it('S3-2: 中心が自分以外（佐藤 花子）の時は、その中心の network を1回呼び、自分の network は呼ばない。中心は替わらない（graph.md §8.3「中心は今のまま」。S3-2-24）', async () => {
    const api = install([kimuraAccepted()]);
    await openMain();
    await centerOn('sato');
    const satoBefore = api.callsOf(PATH.network('sato')).length;
    const selfBefore = api.callsOf(PATH.network('self')).length;
    const hold = deferred();
    api.on(PATH.network('sato'), () => hold.promise);
    await openNotices();
    fireEvent.click(await openItemAndFindView(noticeId(2), `${NAME.kimura}さんの詳細を見る`));
    await findDetailName('kimura');
    await waitFor(() => expect(api.callsOf(PATH.network('sato')).length).toBe(satoBefore + 1));
    expect(text(graphStatus())).not.toContain('読み込み中');
    await act(async () => {
      hold.resolve(json(200, NETWORK_SATO));
    });
    await settle();
    await waitForCenter('sato');
    expect(api.callsOf(PATH.network('sato'))).toHaveLength(satoBefore + 1);
    expect(api.callsOf(PATH.network('self'))).toHaveLength(selfBefore);
  });

  it('S3-2: 取り直しが 503 → 図がエラーの表示（「データベースに接続できません」）になり、フォーカスは #detail-title のまま（S3-2-24）', async () => {
    const api = install([satoAccepted()]);
    await openMain();
    const netBefore = api.callsOf(PATH.network('self')).length;
    const hold = deferred();
    api.on(PATH.network('self'), () => hold.promise);
    await openNotices();
    fireEvent.click(await openItemAndFindView(noticeId(1), `${NAME.sato}さんの詳細を見る`));
    await findDetailName('sato');
    await waitFor(() => expect(document.activeElement?.id).toBe('detail-title'));
    await waitFor(() => expect(api.callsOf(PATH.network('self')).length).toBe(netBefore + 1));
    await act(async () => {
      hold.resolve(ERR.dbUnavailable());
    });
    await waitFor(() => expect(text(graphStatus())).toContain('データベースに接続できません'));
    expect(document.activeElement?.id).toBe('detail-title');
  });

  it('S3-2: スマホ幅でも同じ — 成立のお知らせの「見る」で詳細が出て、その後ろの図の network が1回、読み込み中なしで取り直される（graph.md §8.3「PC とスマホ」。S3-2-24）', async () => {
    stubMatchMedia(false);
    const api = install([satoAccepted()]);
    await openMain();
    const netBefore = api.callsOf(PATH.network('self')).length;
    const hold = deferred();
    api.on(PATH.network('self'), () => hold.promise);
    // Sprint 5 の読み替え: スマホのお知らせは下のタブ（S4-1-23。ヘッダーには無い）
    await openNoticesTab();
    fireEvent.click(await openItemAndFindView(noticeId(1), `${NAME.sato}さんの詳細を見る`));
    await findDetailName('sato');
    await waitFor(() => expect(api.callsOf(PATH.network('self')).length).toBe(netBefore + 1));
    expect(text(graphStatus())).not.toContain('読み込み中');
    await act(async () => {
      hold.resolve(json(200, NET_SATO_CONNECTED));
    });
    await waitFor(() => expect(latestCy().getElementById(SELF_SATO_EDGE).length).toBe(1));
  });

  describe('取り直さない「見る」と、開いただけの時（S3-2-24）', () => {
    const cases: [string, NoticeFixture, string][] = [
      [
        'connection_request_declined の「佐藤 花子さんの詳細を見る」',
        requestNotice(
          5,
          'connection_request_declined',
          'sato',
          { id: REQUEST_ID.toSato, status: 'declined', message: '' },
          false,
        ),
        `${NAME.sato}さんの詳細を見る`,
      ],
      [
        'group_request_declined の「「子どもの居場所づくり」を見る」',
        groupRequestNotice(
          6,
          'group_request_declined',
          'sato',
          groupRequest({ from: peerEnd('self'), to: groupEnd('kodomo', 2), requestedBy: 'self', status: 'declined' }),
          false,
        ),
        `「${GROUP_NAME.kodomo}」を見る`,
      ],
      [
        'connection_request（返事待ち）の「佐藤 花子さんの詳細を見る」',
        requestNotice(
          7,
          'connection_request',
          'sato',
          { id: REQUEST_ID.fromSato, status: 'pending', message: '' },
          false,
        ),
        `${NAME.sato}さんの詳細を見る`,
      ],
      [
        'group_created の「「子どもの居場所づくり」を見る」',
        createdNotice(8, 'kodomo', 'sato', false),
        `「${GROUP_NAME.kodomo}」を見る`,
      ],
    ];
    for (const [label, notice, name] of cases) {
      it(`S3-2: ${label} → 選ぶ動きはするが network は呼ばない（S3-2-24）`, async () => {
        const api = install([notice]);
        await openMain();
        const netBefore = api.callsOf(PATH.network('self')).length;
        await openNotices();
        fireEvent.click(await openItemAndFindView(notice.id, name));
        await waitFor(() => expect(document.activeElement?.id).toBe('detail-title'));
        await settle(100);
        expect(api.callsOf(PATH.network('self'))).toHaveLength(netBefore);
      });
    }

    it('S3-2: 成立のお知らせを開いただけ（既読にしただけ）では network を呼ばない（S3-2-24）', async () => {
      const api = install([satoAccepted(), kodomoAccepted()]);
      await openMain();
      const netBefore = api.callsOf(PATH.network('self')).length;
      await openNotices();
      await openItemAndFindView(noticeId(1), `${NAME.sato}さんの詳細を見る`);
      await openItemAndFindView(noticeId(3), `「${GROUP_NAME.kodomo}」を見る`);
      await waitFor(() => expect(api.callsOf(PATH2.read).length).toBeGreaterThanOrEqual(1));
      await settle(100);
      expect(api.callsOf(PATH.network('self'))).toHaveLength(netBefore);
    });
  });
});

describe('成立のお知らせの「見る」と脈打ち（graph-style.md §11.3・§11.4。UR3-1-26）', () => {
  /** 最初の表示の脈打ちが終わるまで進めた主画面。network の次の呼び出しは hold で止める */
  async function readyWithHold(list: NoticeFixture[] = [satoAccepted()]) {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = install(list);
    await openMain();
    await waitFor(() => expect(focusEdgeIds().length).toBeGreaterThan(0));
    await pulseSeenWithin(5_000);
    const hold = deferred();
    const netBefore = api.callsOf(PATH.network('self')).length;
    api.on(PATH.network('self'), () => hold.promise);
    return { api, hold, netBefore };
  }

  /** 佐藤 花子を一覧か図（ノードの tap）で選び、選んだ時の脈打ちが終わるまで進める（注目＝佐藤 花子） */
  async function selectSatoAndWaitPulseEnd(via: '一覧' | '図') {
    if (via === '一覧') {
      await selectFromList('sato');
    } else {
      act(() => {
        latestCy().$id(ID.sato).emit('tap');
      });
    }
    await findDetailName('sato');
    await waitFor(() => expect(focusEdgeIds()).toEqual(edgesTouching(ID.sato)));
    await pulseSeenWithin(5_000);
  }

  async function pressSatoView(api: ReturnType<typeof install>, netBefore: number) {
    await openNotices();
    fireEvent.click(await openItemAndFindView(noticeId(1), `${NAME.sato}さんの詳細を見る`));
    await findDetailName('sato');
    await waitFor(() => expect(api.callsOf(PATH.network('self')).length).toBe(netBefore + 1));
  }

  it('UR3-1: 注目が中心の時に佐藤 花子の成立のお知らせの「見る」→ 応答を返すまで時間を進めても is-pulse が付かず（is-focus-edge は今の図で佐藤 花子の線）、応答の後に新しい図の佐藤 花子の線（新しくできた自分との線を含む）で3回脈打って止まる（UR3-1-26）', async () => {
    const { api, hold, netBefore } = await readyWithHold();
    await pressSatoView(api, netBefore);
    await waitFor(() => expect(focusEdgeIds()).toEqual(edgesTouching(ID.sato)));
    // 応答の前の図には自分と佐藤 花子の線が無い（応答の後に現れるのを待って、作り直しの終わりとみなす）
    expect(latestCy().getElementById(SELF_SATO_EDGE).length).toBe(0);
    const before = created.length;
    // 応答を返すまで: 進めても脈打たない（脈打ちの最初の山は 0.75秒。通信の打ち切り 5秒より前の 4秒まで見る）
    expect(await pulseSeenWithin(4_000)).toBe(false);
    await act(async () => {
      hold.resolve(json(200, NET_SATO_CONNECTED));
    });
    await waitFor(() => expect(latestCy().getElementById(SELF_SATO_EDGE).length).toBe(1));
    // Cytoscape.js は作り直さず、同じ入れ物の要素を差し替える（graph.md §7「入れ物ごとに1回作り」）
    expect(created.length).toBe(before);
    const satoEdges = edgesTouching(ID.sato);
    expect(satoEdges).toContain(SELF_SATO_EDGE);
    let rises = 0;
    let wasOn = false;
    for (let t = 0; t < 6_000; t += 250) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });
      const pulsing = pulsingIds();
      if (pulsing.length > 0) expect(pulsing).toEqual(satoEdges);
      const on = pulsing.length > 0;
      if (on && !wasOn) rises += 1;
      wasOn = on;
    }
    expect(rises).toBe(3);
    expect(await pulseSeenWithin(3_000)).toBe(false);
  });

  for (const via of ['一覧', '図'] as const) {
    it(`UR3-1: 押す前から佐藤 花子を（${via}で）選んでいて、取り直しの応答で佐藤 花子に着く線が増えた（新しくできた自分との線）時は、同じ注目の点でも応答の後に新しい図の佐藤 花子の線（新しい線を含む）で3回脈打って止まる。応答の前は付かない（ユーザー決定 2026-10-29。UR3-1-26 の (2)）`, async () => {
      const { api, hold, netBefore } = await readyWithHold();
      await selectSatoAndWaitPulseEnd(via);
      const satoBefore = edgesTouching(ID.sato);
      await pressSatoView(api, netBefore);
      // 応答の前の図には自分と佐藤 花子の線が無い（応答の後に現れるのを待って、作り直しの終わりとみなす）
      expect(latestCy().getElementById(SELF_SATO_EDGE).length).toBe(0);
      expect(focusEdgeIds()).toEqual(satoBefore);
      expect(await pulseSeenWithin(3_000)).toBe(false);
      const before = created.length;
      await act(async () => {
        hold.resolve(json(200, NET_SATO_CONNECTED));
      });
      await waitFor(() => expect(latestCy().getElementById(SELF_SATO_EDGE).length).toBe(1));
      expect(created.length).toBe(before);
      const satoEdges = edgesTouching(ID.sato);
      // 前提: 線の組が増えた（前の組はすべて残り、新しい線が1本足された）
      expect(satoEdges).toEqual([...satoBefore, SELF_SATO_EDGE].sort());
      await waitFor(() => expect(focusEdgeIds()).toEqual(satoEdges));
      // 脈打つのは注目の線のすべて（増えた線だけではない。graph-style.md §11.3）
      expect(await countRises(6_000, satoEdges)).toBe(3);
      expect(await pulseSeenWithin(3_000)).toBe(false);
    });
  }

  describe('押す前から佐藤 花子を選んでいて、佐藤 花子に着く線の id の組が増えない応答では is-pulse が付かない（UR3-1-26 の (3)）', () => {
    const cases: [string, unknown, () => boolean][] = [
      [
        '線の組が同じ（佐藤 花子に着かない線の似ている度だけ変わった）',
        NET_SAME_EDGES_MARKED,
        () => latestCy().getElementById(SELF_TANAKA_EDGE).data('strength') === 0.1,
      ],
      [
        '佐藤 花子に着く線の似ている度（太さ）だけ変わった',
        NET_SATO_STRENGTH_ONLY,
        () => latestCy().getElementById(SUZUKI_SATO_EDGE).data('strength') === 0.3,
      ],
      [
        '佐藤 花子に着く線が1本減っただけ',
        NET_SATO_SHRUNK,
        () => latestCy().getElementById(SATO_TAKAHASHI_EDGE).length === 0,
      ],
    ];
    for (const [label, body, arrived] of cases) {
      it(`UR3-1: ${label} → 応答の後もどれだけ進めても付かない（UR3-1-26）`, async () => {
        const { api, hold, netBefore } = await readyWithHold();
        await selectSatoAndWaitPulseEnd('一覧');
        await pressSatoView(api, netBefore);
        // 前提: 応答の前は目印がまだ無い
        expect(arrived()).toBe(false);
        await act(async () => {
          hold.resolve(json(200, body));
        });
        await waitFor(() => expect(arrived()).toBe(true));
        await waitFor(() => expect(focusEdgeIds()).toEqual(edgesTouching(ID.sato)));
        expect(await pulseSeenWithin(5_000)).toBe(false);
      });
    }
  });

  it('UR3-1: 注目が中心（自分）の時に佐藤 花子の「見る」→ 応答で佐藤 花子に着く線の組が変わらなくても、注目の点が変わったので応答の後に3回脈打つ（今までどおり。UR3-1-26 の (1)）', async () => {
    const { api, hold, netBefore } = await readyWithHold();
    await pressSatoView(api, netBefore);
    const satoBefore = edgesTouching(ID.sato);
    expect(await pulseSeenWithin(2_000)).toBe(false);
    await act(async () => {
      hold.resolve(json(200, NET_SAME_EDGES_MARKED));
    });
    await waitFor(() => expect(latestCy().getElementById(SELF_TANAKA_EDGE).data('strength')).toBe(0.1));
    // 前提: 佐藤 花子に着く線の組は変わっていない
    expect(edgesTouching(ID.sato)).toEqual(satoBefore);
    await waitFor(() => expect(focusEdgeIds()).toEqual(satoBefore));
    expect(await countRises(6_000, satoBefore)).toBe(3);
  });

  it('UR3-1: 線が増えた取り直しの成功の後に、もう一度同じ「見る」を押す → 2回目の応答（線の組は同じ・似ている度だけ違う）の後は付かない（UR3-1-26 の (4)）', async () => {
    const { api, hold, netBefore } = await readyWithHold();
    await selectSatoAndWaitPulseEnd('一覧');
    await pressSatoView(api, netBefore);
    await act(async () => {
      hold.resolve(json(200, NET_SATO_CONNECTED));
    });
    await waitFor(() => expect(latestCy().getElementById(SELF_SATO_EDGE).length).toBe(1));
    // 1回目の脈打ち（UR3-1-26 の (2)）が終わるまで進める
    await pulseSeenWithin(6_000);
    const hold2 = deferred();
    api.on(PATH.network('self'), () => hold2.promise);
    await pressSatoView(api, netBefore + 1);
    expect(await pulseSeenWithin(2_000)).toBe(false);
    await act(async () => {
      hold2.resolve(json(200, NET_SATO_CONNECTED_AGAIN));
    });
    await waitFor(() => expect(latestCy().getElementById(SELF_SATO_EDGE).data('strength')).toBe(0.6));
    await waitFor(() => expect(focusEdgeIds()).toEqual(edgesTouching(ID.sato)));
    expect(await pulseSeenWithin(5_000)).toBe(false);
  });

  for (const start of ['佐藤 花子を選んだまま', '注目が中心のまま'] as const) {
    it(`UR3-1: ${start}「見る」を押し、応答の前にもう一度押す → 最初の応答は使われず（図は変わらず付かない）、最後の応答（線が増えた図）の後に3回の脈打ちが1組だけ付く（review 提案1。UR3-1-26 の (4)）`, async () => {
      const { api, hold, netBefore } = await readyWithHold();
      if (start === '佐藤 花子を選んだまま') await selectSatoAndWaitPulseEnd('一覧');
      await pressSatoView(api, netBefore);
      const hold2 = deferred();
      api.on(PATH.network('self'), () => hold2.promise);
      await pressSatoView(api, netBefore + 1);
      const before = created.length;
      // 最初の応答: 捨てられる（graph.md §4.2 の最後の要求の応答だけを使う）
      await act(async () => {
        hold.resolve(json(200, NET_SATO_CONNECTED));
      });
      await settle(100);
      expect(latestCy().getElementById(SELF_SATO_EDGE).length).toBe(0);
      expect(await pulseSeenWithin(2_000)).toBe(false);
      // 最後の応答
      await act(async () => {
        hold2.resolve(json(200, NET_SATO_CONNECTED));
      });
      await waitFor(() => expect(latestCy().getElementById(SELF_SATO_EDGE).length).toBe(1));
      expect(created.length).toBe(before);
      const satoEdges = edgesTouching(ID.sato);
      await waitFor(() => expect(focusEdgeIds()).toEqual(satoEdges));
      expect(await countRises(6_000, satoEdges)).toBe(3);
      expect(await pulseSeenWithin(3_000)).toBe(false);
    });
  }

  it('UR3-1: 取り直しが失敗した時（503）は、応答の前も後も is-pulse が付かない（UR3-1-26）', async () => {
    const { api, hold, netBefore } = await readyWithHold();
    await pressSatoView(api, netBefore);
    expect(await pulseSeenWithin(3_000)).toBe(false);
    await act(async () => {
      hold.resolve(ERR.dbUnavailable());
    });
    await waitFor(() => expect(text(graphStatus())).toContain('データベースに接続できません'));
    for (let t = 0; t < 5_000; t += 250) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });
      expect(noPulseAnywhere()).toBe(true);
    }
  });

  for (const via of ['一覧', '図'] as const) {
    it(`UR3-1: 応答の前に${via}で別の点（鈴木 一郎）を選ぶ → その時にふつうに脈打ち始め、取り直しの応答（鈴木 一郎に着く線も増えた図）の後には始め直さない（review 提案2。UR3-1-26 の (6)）`, async () => {
      const { api, hold, netBefore } = await readyWithHold();
      await pressSatoView(api, netBefore);
      if (via === '一覧') {
        await selectFromList('suzuki');
      } else {
        act(() => {
          latestCy().$id(ID.suzuki).emit('tap');
        });
      }
      await findDetailName('suzuki');
      await waitFor(() => expect(focusEdgeIds()).toEqual(edgesTouching(ID.suzuki)));
      const suzukiBefore = edgesTouching(ID.suzuki);
      expect(await advanceUntilPulse(2_000)).toBe(true);
      expect(pulsingIds()).toEqual(suzukiBefore);
      // 応答の前の図には自分と佐藤 花子の線が無い（応答の後に現れるのを待って、作り直しの終わりとみなす）
      expect(latestCy().getElementById(SELF_SATO_EDGE).length).toBe(0);
      const before = created.length;
      await act(async () => {
        hold.resolve(json(200, NET_SATO_AND_SUZUKI_GROWN));
      });
      await waitFor(() => expect(latestCy().getElementById(SELF_SATO_EDGE).length).toBe(1));
      expect(created.length).toBe(before);
      // 前提: 鈴木 一郎に着く線の組も増えた
      expect(edgesTouching(ID.suzuki)).toEqual([...suzukiBefore, SUZUKI_TAKAHASHI_EDGE].sort());
      await waitFor(() => expect(focusEdgeIds()).toEqual(edgesTouching(ID.suzuki)));
      // 作り直した図では、注目は鈴木 一郎のまま。待っていた脈打ちは選んだ時に捨てたので、線が増えていても始め直さない
      expect(await pulseSeenWithin(5_000)).toBe(false);
    });
  }

  it('UR3-1: 応答の前に中心を変える（佐藤 花子の「この人のつながりを見る」）→ 取り直しの応答は捨てられ（図は作り直されず中心は佐藤 花子のまま）、中心の切り替えの規則で脈打つ（UR3-1-26）', async () => {
    const { api, hold, netBefore } = await readyWithHold();
    await pressSatoView(api, netBefore);
    fireEvent.click(await within(detailPane()).findByRole('button', { name: 'この人のつながりを見る' }));
    await waitForCenter('sato');
    await waitFor(() => expect(focusEdgeIds().length).toBeGreaterThan(0));
    const before = created.length;
    await act(async () => {
      hold.resolve(json(200, NET_SATO_CONNECTED));
    });
    await settle();
    await waitForCenter('sato');
    expect(created.length).toBe(before);
    let seen = false;
    for (let t = 0; t < 4_500; t += 250) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });
      const pulsing = pulsingIds();
      if (pulsing.length > 0) {
        expect(pulsing).toEqual(focusEdgeIds());
        seen = true;
      }
    }
    expect(seen).toBe(true);
  });

  it('UR3-1: 動きを減らす設定では、成立のお知らせの「見る」の取り直しの前も後も is-pulse が一度も付かない（UR3-1-26）', async () => {
    reducedMotionMatchMedia();
    const { api, hold, netBefore } = await readyWithHold();
    await pressSatoView(api, netBefore);
    expect(await pulseSeenWithin(2_000)).toBe(false);
    // 応答の前の図には自分と佐藤 花子の線が無い（応答の後に現れるのを待って、作り直しの終わりとみなす）
    expect(latestCy().getElementById(SELF_SATO_EDGE).length).toBe(0);
    const before = created.length;
    await act(async () => {
      hold.resolve(json(200, NET_SATO_CONNECTED));
    });
    await waitFor(() => expect(latestCy().getElementById(SELF_SATO_EDGE).length).toBe(1));
    expect(created.length).toBe(before);
    expect(await pulseSeenWithin(5_000)).toBe(false);
  });

  it('UR3-1: 佐藤 花子を選んだまま「見る」を押し、取り直しが失敗した時（503）は付かない（線が増える場合の (2) の失敗版。UR3-1-26 の (5)）', async () => {
    const { api, hold, netBefore } = await readyWithHold();
    await selectSatoAndWaitPulseEnd('一覧');
    await pressSatoView(api, netBefore);
    await act(async () => {
      hold.resolve(ERR.dbUnavailable());
    });
    await waitFor(() => expect(text(graphStatus())).toContain('データベースに接続できません'));
    for (let t = 0; t < 5_000; t += 250) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });
      expect(noPulseAnywhere()).toBe(true);
    }
  });

  it('UR3-1: 動きを減らす設定では、佐藤 花子を選んだまま「見る」を押して線が増えた時も一度も付かない（UR3-1-26 の (9)）', async () => {
    reducedMotionMatchMedia();
    const { api, hold, netBefore } = await readyWithHold();
    await selectFromList('sato');
    await findDetailName('sato');
    await waitFor(() => expect(focusEdgeIds()).toEqual(edgesTouching(ID.sato)));
    await pressSatoView(api, netBefore);
    await act(async () => {
      hold.resolve(json(200, NET_SATO_CONNECTED));
    });
    await waitFor(() => expect(latestCy().getElementById(SELF_SATO_EDGE).length).toBe(1));
    await waitFor(() => expect(focusEdgeIds()).toEqual(edgesTouching(ID.sato)));
    expect(await pulseSeenWithin(5_000)).toBe(false);
  });

  // Sprint 4 で読み替え（sprint-4.md の読み替えの表 UR3-1-26 (8)。FB3-1-20 (1)・graph-style.md §15.1）:
  // 「増えたら脈打つ」は「見る」だけでなく、自分の操作による取り直しのすべてに広げた。付かない → 3回付く に替えた
  it('UR3-1: 「見る」以外の取り直し（お知らせから佐藤 花子の申請を承認した後）でも、佐藤 花子を選んだまま線が増えたら3回脈打つ（UR3-1-26 の (8) を FB3-1-20 で読み替え）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = install([
      requestNotice(
        9,
        'connection_request',
        'sato',
        { id: REQUEST_ID.fromSato, status: 'pending', message: '' },
        false,
      ),
    ]);
    api.on(
      PATH3.accept(REQUEST_ID.fromSato),
      json(200, connectionRequestBody(REQUEST_ID.fromSato, 'sato', 'self', 'accepted')),
    );
    await openMain();
    await waitFor(() => expect(focusEdgeIds().length).toBeGreaterThan(0));
    await pulseSeenWithin(5_000);
    await selectSatoAndWaitPulseEnd('一覧');
    const satoBefore = edgesTouching(ID.sato);
    const netBefore = api.callsOf(PATH.network('self')).length;
    api.on(PATH.network('self'), json(200, NET_SATO_CONNECTED));
    await openNotices();
    fireEvent.click(within(await findNotice(noticeId(9))).getByRole('button', { name: '承認する' }));
    await waitFor(() => expect(latestCy().getElementById(SELF_SATO_EDGE).length).toBe(1));
    expect(api.callsOf(PATH.network('self')).length).toBeGreaterThan(netBefore);
    // 前提: 注目は佐藤 花子のままで、その線の組が増えた
    expect(selectedIds(latestCy())).toEqual([ID.sato]);
    expect(edgesTouching(ID.sato)).toEqual([...satoBefore, SELF_SATO_EDGE].sort());
    await waitFor(() => expect(focusEdgeIds()).toEqual(edgesTouching(ID.sato)));
    expect(await countRises(6_000, edgesTouching(ID.sato))).toBe(3);
  });
});
