// 探した候補の図の強調・図にいない候補・凡例の画面のテスト。受入条件 S2-2-22・S2-2-23・S2-2-24・S2-2-25
// 画面仕様: docs/design/ui/graph-style.md §12.3・§12.4、graph.md §9.6、search.md §3.5
// 強調はクラス match（graph-style.md §12.2）。人の点は peers の id、グループの四角は groups の id だけに付く
import { act, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ERR, deferred, json, stubMatchMedia } from './test/fake-api';
import {
  GROUP_ID,
  ID,
  ME,
  NAME,
  NETWORK_SATO,
  NETWORK_SELF_GROUPS,
  PATH,
  PATH2,
  REQUEST_ID,
  installLoggedInWithGroups,
  noticeId,
  noticeList,
  requestNotice,
} from './test/fixtures';
import { created, latestCy, personNodes, resetCreated } from './test/cy-registry';
import { findNotice, noticeBody, noticeToggle, selectionFullText } from './test/connect-screen';
import { openNotices, settle } from './test/groups-screen';
import { centerOn, findDetailName, graphPane, openMain, text, waitForCenter } from './test/screen';
import {
  RESULT_A,
  RESULT_B,
  SEARCH,
  groupCandidate,
  groupRow,
  matchIds,
  peerCandidate,
  peerRow,
  rowItem,
  searchCalls,
  searchResult,
  sidePane,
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

function install() {
  const api = installLoggedInWithGroups();
  api.onPath(SEARCH, json(200, RESULT_A));
  return api;
}

function legendText(): string {
  return text(graphPane().querySelector('ul.graph-legend'));
}

function focusEdgeIds(): string[] {
  return latestCy()
    .edges('.is-focus-edge')
    .map((e) => e.id())
    .sort();
}

/**
 * 画面を出し、図（network の応答）が描かれるまで待つ。openMain は中心の見出しだけを待つので、そのまま拡大すると、
 * 後から届いた network の応答で最初の表示に戻ることがある（App.side-pane.test.tsx と同じ。開発の報告 sprint-4-C1-dev-web-2.md §4）
 */
async function openMainWithGraph() {
  await openMain();
  await waitFor(() => expect(personNodes(latestCy()).length).toBeGreaterThan(0));
  await settle(50);
}

function notInGraph(row: HTMLElement): boolean {
  return text(rowItem(row)).includes('図にいません');
}

describe('図の上の強調（graph-style.md §12.3。S2-2-22）', () => {
  it('S2-2: 探すのが成功 → 今の図にいるピアの候補（佐藤 花子・高橋 四郎）と ピアグループの候補（子どもの居場所づくり）だけが match。図は作り直さない（network を呼ばず、Cytoscape.js も1つのまま、拡大・位置が保たれる）（S2-2-22）', async () => {
    const api = install();
    await openMainWithGraph();
    const cy = latestCy();
    act(() => {
      cy.zoom(1.7);
      cy.pan({ x: 12, y: -34 });
    });
    const netBefore = api.callsOf(PATH.network('self')).length;
    const createdBefore = created.length;
    const focusBefore = focusEdgeIds();
    submitSearch();
    await waitForResults();
    await waitFor(() => expect(matchIds(latestCy())).toEqual([ID.sato, ID.takahashi, GROUP_ID.kodomo].sort()));
    expect(api.callsOf(PATH.network('self'))).toHaveLength(netBefore);
    expect(created.length).toBe(createdBefore);
    expect(latestCy()).toBe(cy);
    expect(cy.zoom()).toBeCloseTo(1.7, 9);
    expect(cy.pan()).toEqual({ x: 12, y: -34 });
    // 強調しても注目の線は変わらない
    expect(focusEdgeIds()).toEqual(focusBefore);
    // 線には付かない
    expect(cy.edges('.match')).toHaveLength(0);
  });

  it('S2-2: 「この人のつながりを見る」で中心を変える → GET /search を呼ばずに、新しい図にいる候補（佐藤 花子・木村 五郎・高橋 四郎）が強調される（S2-2-22）', async () => {
    const api = install();
    await openMain();
    submitSearch();
    await waitForResults();
    const calls = searchCalls(api).length;
    await centerOn('sato');
    await waitFor(() => expect(matchIds(latestCy())).toEqual([ID.sato, ID.kimura, ID.takahashi].sort()));
    expect(searchCalls(api)).toHaveLength(calls);
    // 中心が候補 → 中心の印と候補の印の両方
    expect(latestCy().$id(ID.sato).data('isCenter')).toBe(true);
    expect(latestCy().$id(ID.sato).hasClass('match')).toBe(true);
    expect(NETWORK_SATO.center).toBe(ID.sato);
  });

  it('S2-2: 別の条件で探し直す → 強調が新しい候補（高橋 四郎だけ）に替わり、グループの強調は無くなる（S2-2-22）', async () => {
    const api = install();
    await openMain();
    submitSearch();
    await waitForResults();
    await waitFor(() => expect(matchIds(latestCy())).toHaveLength(3));
    api.onPath(SEARCH, json(200, RESULT_B));
    submitSearch('防災');
    await waitFor(() => expect(matchIds(latestCy())).toEqual([ID.takahashi]));
  });

  it('S2-2: サブネットを選んで探す → グループの強調はその応答の groups だけに替わる（前の条件で当たった子どもの居場所づくりは消え、防災テックの会が付く）（S2-2-22）', async () => {
    const api = install();
    await openMain();
    submitSearch();
    await waitForResults();
    await waitFor(() => expect(matchIds(latestCy())).toContain(GROUP_ID.kodomo));
    api.onPath(SEARCH, json(200, searchResult([], [groupCandidate('bousai', { similarity: 0.25, memberCount: 2 })])));
    const subnet = document.getElementById('search-subnet') as HTMLSelectElement;
    await waitFor(() => expect([...subnet.options].some((o) => o.value === 'IT')).toBe(true));
    fireEvent.change(subnet, { target: { value: 'IT' } });
    submitSearch();
    await waitFor(() => expect(matchIds(latestCy())).toEqual([GROUP_ID.bousai]));
  });

  it('S2-2: 「結果を消す」→ 図の match が0個（S2-2-22）', async () => {
    install();
    await openMain();
    submitSearch();
    await waitForResults();
    await waitFor(() => expect(matchIds(latestCy()).length).toBeGreaterThan(0));
    fireEvent.click(within(sidePane()).getByRole('button', { name: '結果を消す' }));
    await waitFor(() => expect(matchIds(latestCy())).toEqual([]));
  });

  it('S2-2: 探すのが失敗した → 前の強調を残さず match が0個（S2-2-22）', async () => {
    const api = install();
    await openMain();
    submitSearch();
    await waitForResults();
    await waitFor(() => expect(matchIds(latestCy()).length).toBeGreaterThan(0));
    api.onPath(SEARCH, ERR.dbUnavailable());
    submitSearch('防災');
    await waitFor(() => expect(text(sidePane())).toContain('データベースに接続できません'));
    await waitFor(() => expect(matchIds(latestCy())).toEqual([]));
  });

  it('S2-2: 静かな取り直し（成立のお知らせの「見る」）で図を作り直しても、GET /search を呼ばずに新しい図の点に今の候補を当てる（S2-2-22・graph-style.md §12.3）', async () => {
    const api = install();
    api.on(PATH.me, json(200, { ...ME, unreadNotificationCount: 1 }));
    api.on(
      PATH2.notifications,
      json(
        200,
        noticeList([
          requestNotice(
            1,
            'connection_request_accepted',
            'sato',
            { id: REQUEST_ID.toSato, status: 'accepted', message: '' },
            false,
          ),
        ]),
      ),
    );
    api.on(PATH2.read, json(200, { unreadCount: 0 }));
    await openMain();
    submitSearch();
    await waitForResults();
    const calls = searchCalls(api).length;
    const hold = deferred();
    api.on(PATH.network('self'), () => hold.promise);
    await openNotices();
    const li = await findNotice(noticeId(1));
    if (noticeToggle(li).getAttribute('aria-expanded') !== 'true') fireEvent.click(noticeToggle(li));
    await waitFor(() => expect(noticeBody(li).hidden).toBe(false));
    fireEvent.click(within(li).getByRole('button', { name: `${NAME.sato}さんの詳細を見る` }));
    await act(async () => {
      hold.resolve(json(200, NETWORK_SELF_GROUPS));
    });
    await settle(100);
    expect(matchIds(latestCy())).toEqual([ID.sato, ID.takahashi, GROUP_ID.kodomo].sort());
    expect(searchCalls(api)).toHaveLength(calls);
  });
});

describe('図にいない候補（search.md §3.5。S2-2-23）', () => {
  it('S2-2: 今の network にいない候補の行（木村 五郎・まちの実証実験ラボ）に「図にいません」が出て、図にいる候補には出ない（S2-2-23）', async () => {
    install();
    await openMain();
    submitSearch();
    await waitForResults();
    expect(notInGraph(peerRow('kimura'))).toBe(true);
    expect(notInGraph(groupRow('lab'))).toBe(true);
    expect(notInGraph(peerRow('sato'))).toBe(false);
    expect(notInGraph(peerRow('takahashi'))).toBe(false);
    expect(notInGraph(groupRow('kodomo'))).toBe(false);
  });

  it('S2-2: 中心の切り替えの読み込み中は「図にいません」を出さず、成功したら新しい図で比べ直す（木村 五郎は佐藤 花子の図にいる）（S2-2-23）', async () => {
    const api = install();
    await openMain();
    submitSearch();
    await waitForResults();
    const hold = deferred();
    api.on(PATH.network('sato'), () => hold.promise);
    fireEvent.click(peerRow('sato'));
    await findDetailName('sato');
    fireEvent.click(
      await within(document.getElementById('detail') as HTMLElement).findByRole('button', {
        name: 'この人のつながりを見る',
      }),
    );
    await waitFor(() => expect(text(graphPane())).toContain('読み込み中'));
    expect(notInGraph(peerRow('kimura'))).toBe(false);
    expect(notInGraph(groupRow('lab'))).toBe(false);
    await act(async () => {
      hold.resolve(json(200, NETWORK_SATO));
    });
    await waitForCenter('sato');
    await waitFor(() => expect(notInGraph(peerRow('kimura'))).toBe(false));
    // 佐藤 花子の図にはグループがいない
    expect(notInGraph(groupRow('kodomo'))).toBe(true);
  });

  it('S2-2: 図のエラーの時は「図にいません」を出さない（S2-2-23）', async () => {
    const api = install();
    await openMain();
    submitSearch();
    await waitForResults();
    api.on(PATH.network('sato'), ERR.dbUnavailable());
    await centerOn('sato').catch(() => undefined);
    await waitFor(() => expect(text(graphPane())).toContain('データベースに接続できません'));
    expect(notInGraph(peerRow('kimura'))).toBe(false);
    expect(notInGraph(groupRow('lab'))).toBe(false);
  });

  it('S2-2: 静かな取り直しの間は前の図で判定を続け、成功したら新しい図で比べ直す（木村 五郎が入った図では消える）（S2-2-23）', async () => {
    const api = install();
    api.on(PATH.me, json(200, { ...ME, unreadNotificationCount: 1 }));
    api.on(
      PATH2.notifications,
      json(
        200,
        noticeList([
          requestNotice(
            1,
            'connection_request_accepted',
            'kimura',
            { id: REQUEST_ID.fromKimura, status: 'accepted', message: '' },
            false,
          ),
        ]),
      ),
    );
    api.on(PATH2.read, json(200, { unreadCount: 0 }));
    await openMain();
    submitSearch();
    await waitForResults();
    const hold = deferred();
    api.on(PATH.network('self'), () => hold.promise);
    await openNotices();
    const li = await findNotice(noticeId(1));
    if (noticeToggle(li).getAttribute('aria-expanded') !== 'true') fireEvent.click(noticeToggle(li));
    await waitFor(() => expect(noticeBody(li).hidden).toBe(false));
    fireEvent.click(within(li).getByRole('button', { name: `${NAME.kimura}さんの詳細を見る` }));
    await findDetailName('kimura');
    await settle();
    expect(notInGraph(peerRow('kimura'))).toBe(true);
    const [a, b] = [ID.self, ID.kimura].sort() as [string, string];
    await act(async () => {
      hold.resolve(
        json(200, {
          ...NETWORK_SELF_GROUPS,
          nodes: [
            ...NETWORK_SELF_GROUPS.nodes,
            { id: ID.kimura, name: NAME.kimura, hop: 1, degree: 1, interfaces: [] },
          ],
          edges: [...NETWORK_SELF_GROUPS.edges, { source: a, target: b, strength: 0.25 }],
        }),
      );
    });
    await waitFor(() => expect(notInGraph(peerRow('kimura'))).toBe(false));
  });

  it('S2-2: 図にいない候補の行を選ぶ → 詳細が出て、図は作り直さず（network を呼ばない）、選択中の行は「木村 五郎さんは今の図には入っていません（詳細は右に出ています）」（S2-2-23）', async () => {
    const api = install();
    await openMain();
    submitSearch();
    await waitForResults();
    const netBefore = api.callsOf(PATH.network('self')).length;
    fireEvent.click(peerRow('kimura'));
    await findDetailName('kimura');
    await waitFor(() =>
      expect(selectionFullText()).toContain(`${NAME.kimura}さんは今の図には入っていません（詳細は右に出ています）`),
    );
    await settle();
    expect(api.callsOf(PATH.network('self'))).toHaveLength(netBefore);
  });
});

describe('自分は候補の印を持たない（S2-2-24）', () => {
  it('S2-2: 応答の peers に自分の id が入っていても、自分の点は match を持たない（画面で自分の id を除く）（S2-2-24）', async () => {
    const api = install();
    api.onPath(
      SEARCH,
      json(
        200,
        searchResult(
          [peerCandidate('self', { similarity: 1, hop: 2 }), peerCandidate('sato', { similarity: 0.5, hop: 2 })],
          [],
        ),
      ),
    );
    await openMain();
    submitSearch();
    await waitForResults();
    await waitFor(() => expect(matchIds(latestCy())).toEqual([ID.sato]));
    expect(latestCy().$id(ID.self).hasClass('match')).toBe(false);
  });

  it('S2-2: 自分が中心でない図（佐藤 花子の図。自分は2次）でも、自分の点は match を持たない（S2-2-24）', async () => {
    const api = install();
    api.onPath(
      SEARCH,
      json(
        200,
        searchResult(
          [peerCandidate('self', { similarity: 1, hop: 2 }), peerCandidate('kimura', { similarity: 0.5, hop: null })],
          [],
        ),
      ),
    );
    await openMain();
    submitSearch();
    await waitForResults();
    await centerOn('sato');
    await waitFor(() => expect(matchIds(latestCy())).toEqual([ID.kimura]));
    expect(latestCy().$id(ID.self).hasClass('match')).toBe(false);
  });
});

describe('凡例（graph-style.md §12.4・graph.md §9.6。S2-2-25）', () => {
  it('S2-2: 探した結果がある時「黄色の輪: 探した候補（図に 2人・1個）」（S2-2-25）', async () => {
    install();
    await openMain();
    expect(legendText()).not.toContain('探した候補');
    submitSearch();
    await waitForResults();
    await waitFor(() => expect(legendText()).toContain('黄色の輪: 探した候補（図に 2人・1個）'));
  });

  it('S2-2: 人だけなら「図に 1人」（0 の方は書かない）（S2-2-25）', async () => {
    const api = install();
    api.onPath(SEARCH, json(200, RESULT_B));
    await openMain();
    submitSearch();
    await waitForResults();
    await waitFor(() => expect(legendText()).toContain('黄色の輪: 探した候補（図に 1人）'));
    expect(legendText()).not.toContain('0個');
  });

  it('S2-2: グループだけなら「図に 1個」（S2-2-25）', async () => {
    const api = install();
    api.onPath(SEARCH, json(200, searchResult([], [groupCandidate('kodomo', { similarity: 0, memberCount: 2 })])));
    await openMain();
    submitSearch();
    await waitForResults();
    await waitFor(() => expect(legendText()).toContain('黄色の輪: 探した候補（図に 1個）'));
    expect(legendText()).not.toContain('0人');
  });

  it('S2-2: 候補が図に1つもいない時「探した候補は、今の図にはいません」（S2-2-25）', async () => {
    const api = install();
    api.onPath(
      SEARCH,
      json(
        200,
        searchResult(
          [peerCandidate('kimura', { similarity: 0, hop: null })],
          [groupCandidate('lab', { similarity: 0, memberCount: 3 })],
        ),
      ),
    );
    await openMain();
    submitSearch();
    await waitForResults();
    await waitFor(() => expect(legendText()).toContain('探した候補は、今の図にはいません'));
  });

  it('S2-2: 結果を消した・失敗した時は凡例に候補の項目が無い（S2-2-25）', async () => {
    const api = install();
    await openMain();
    submitSearch();
    await waitForResults();
    await waitFor(() => expect(legendText()).toContain('探した候補'));
    fireEvent.click(within(sidePane()).getByRole('button', { name: '結果を消す' }));
    await waitFor(() => expect(legendText()).not.toContain('探した候補'));
    submitSearch();
    await waitForResults();
    api.onPath(SEARCH, ERR.dbUnavailable());
    submitSearch('防災');
    await waitFor(() => expect(text(sidePane())).toContain('データベースに接続できません'));
    await waitFor(() => expect(legendText()).not.toContain('探した候補'));
  });

  it('S2-2: 中心の切り替えの読み込み中は凡例の候補の項目を出さない（S2-2-25）', async () => {
    const api = install();
    await openMain();
    submitSearch();
    await waitForResults();
    const hold = deferred();
    api.on(PATH.network('sato'), () => hold.promise);
    fireEvent.click(peerRow('sato'));
    await findDetailName('sato');
    fireEvent.click(
      await within(document.getElementById('detail') as HTMLElement).findByRole('button', {
        name: 'この人のつながりを見る',
      }),
    );
    await waitFor(() => expect(text(graphPane())).toContain('読み込み中'));
    expect(legendText()).not.toContain('探した候補');
    await act(async () => {
      hold.resolve(json(200, NETWORK_SATO));
    });
    await waitForCenter('sato');
    await waitFor(() => expect(legendText()).toContain('探した候補'));
  });

  it('S2-2: 結果がある時、キャンバスの aria-label の最後に「探した候補は黄色の輪で示しています。」（graph.md §9.6）（S2-2-25）', async () => {
    install();
    await openMain();
    submitSearch();
    await waitForResults();
    await waitFor(() =>
      expect(within(graphPane()).getByRole('img').getAttribute('aria-label') ?? '').toMatch(
        /探した候補は黄色の輪で示しています。$/,
      ),
    );
  });
});
