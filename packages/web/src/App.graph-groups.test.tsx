// 図のピアグループの画面のテスト。受入条件 PG-6-22・PG-6-23（と PG-6-20 の画面の部分）
// 画面仕様: docs/design/ui/graph.md §2.3（キャンバスの読み上げ名）・§2.3.2・§2.5（凡例）・§2.6.1（一覧のピアグループ）・§4（選ぶ）
// Cytoscape.js は描画なしのものに差し替える（graph-style.md §9 (b)）
import { act, cleanup, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubMatchMedia } from './test/fake-api';
import {
  GROUP_ID,
  GROUP_NAME,
  ID,
  NAME,
  NETWORK_SELF_GROUPS,
  PATH2,
  installLoggedIn,
  installLoggedInWithGroups,
} from './test/fixtures';
import { latestCy, resetCreated, selectedIds } from './test/cy-registry';
import { findDetailHeading, findGroupRow, openPeopleList, selectionLineText } from './test/groups-screen';
import { detailPane, graphPane, openMain, peopleList, text, waitForCenter } from './test/screen';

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

/** スマホの凡例の補足（graph.md §2.5。サイクル2） */
// Sprint 4 で読み替え（sprint-4.md の読み替えの表。graph-style.md §14.6。FB2-7）
const GROUP_NOTE = '四角は輪には数えません（メンバーの近くに置きます）';

/**
 * 読み上げに入る文（aria-hidden="true" の中を除く）。Sprint 6 で読み替え（graph.md §11.3）: 凡例の最初の項目とピアグループの補足は、
 * 同心円とネットワークの両方の文を DOM に置き、今の表示でない方を aria-hidden にする。今の表示（同心円）の文だけを比べる
 */
function readText(el: Element | null): string {
  if (!el) return '';
  const copy = el.cloneNode(true) as Element;
  for (const hidden of copy.querySelectorAll('[aria-hidden="true"]')) hidden.remove();
  return text(copy);
}

function legendTexts(): string[] {
  const ul = graphPane().querySelector('ul.graph-legend');
  return ul ? [...ul.querySelectorAll('li')].map((li) => readText(li)) : [];
}

describe('図の要素（PG-6-20 の画面の部分）', () => {
  it('PG-6: network の groups・memberships の数だけ、グループのノード（isGroup）と所属の線（isMembership）が Cytoscape.js に入る。人のノードの数は nodes と同じ（PG-6-20）', async () => {
    installLoggedInWithGroups();
    await openMain();
    await waitFor(() => expect(latestCy().nodes('[?isGroup]')).toHaveLength(NETWORK_SELF_GROUPS.groups.length));
    const cy = latestCy();
    expect(cy.edges('[?isMembership]')).toHaveLength(NETWORK_SELF_GROUPS.memberships.length);
    expect(cy.nodes('[hop]')).toHaveLength(NETWORK_SELF_GROUPS.nodes.length);
    expect(
      cy
        .nodes('[?isGroup]')
        .map((n) => n.id())
        .sort(),
    ).toEqual([GROUP_ID.bousai, GROUP_ID.kodomo].sort());
  });
});

describe('凡例・キャンバスの読み上げ名（PG-6-22）', () => {
  it('PG-6: グループがいる図の凡例に「四角: ピアグループ」「点線: メンバー」がある（PG-6-22）', async () => {
    installLoggedInWithGroups();
    await openMain();
    await waitFor(() => expect(legendTexts()).toContain('四角: ピアグループ'));
    expect(legendTexts()).toContain('点線: メンバー');
  });

  it('PG-6: グループがいない図（groups が空）の凡例は Sprint 1 のまま（ピアグループの項目が無い）（PG-6-22・graph.md 冒頭）', async () => {
    installLoggedIn();
    await openMain();
    await waitFor(() => expect(legendTexts().length).toBeGreaterThan(0));
    expect(legendTexts().join(' ')).not.toContain('ピアグループ');
    expect(legendTexts().join(' ')).not.toContain('点線');
  });

  it('PG-6: グループがいる図の凡例に、補足「四角は輪には数えません（メンバーの近くに置きます）」（FB2-7 で読み替え）が「四角: ピアグループ」のすぐ後の別の項目（li.graph-legend__item--group-note）である。PC で隠すのは CSS（layout-css.test.ts と手動の確認）（graph.md §2.5。サイクル2）（PG-6-22）', async () => {
    installLoggedInWithGroups();
    await openMain();
    await waitFor(() => expect(legendTexts()).toContain('四角: ピアグループ'));
    const texts = legendTexts();
    const at = texts.indexOf('四角: ピアグループ');
    expect(texts[at + 1]).toBe(GROUP_NOTE);
    const note = graphPane().querySelector('ul.graph-legend li.graph-legend__item--group-note');
    expect(note, '補足の項目に graph-legend__item--group-note のクラスが無い').not.toBeNull();
    expect(readText(note)).toBe(GROUP_NOTE);
  });

  it('PG-6: グループがいない図の凡例には補足の項目が無い（PG-6-22）', async () => {
    installLoggedIn();
    await openMain();
    await waitFor(() => expect(legendTexts().length).toBeGreaterThan(0));
    expect(legendTexts()).not.toContain(GROUP_NOTE);
    expect(graphPane().querySelector('li.graph-legend__item--group-note')).toBeNull();
  });

  it('PG-6: キャンバスの読み上げ名は、グループがいる時だけ「図の人とピアグループ（2個）は、この図より前の「探す・一覧」にある「図の人とピアグループを一覧で選ぶ」からも選べます。」（graph.md §2.3）（PG-6-22）', async () => {
    installLoggedInWithGroups();
    await openMain();
    await waitFor(() =>
      expect(within(graphPane()).getByRole('img').getAttribute('aria-label')).toBe(
        `つながりの図。中心はあなた（${NAME.self}）。図の人とピアグループ（2個）は、この図より前の「探す・一覧」にある「図の人とピアグループを一覧で選ぶ」からも選べます。`,
      ),
    );
  });
});

describe('図の人とピアグループの一覧（PG-6-22）', () => {
  it('PG-6: <summary> が「図の人とピアグループを一覧で選ぶ（4人・ピアグループ 2個）」、人の段の後に「ピアグループ（2個）」の段がある（PG-6-22）', async () => {
    installLoggedInWithGroups();
    await openMain();
    await waitFor(() =>
      expect(text(peopleList().querySelector('summary'))).toBe(
        '図の人とピアグループを一覧で選ぶ（4人・ピアグループ 2個）',
      ),
    );
    openPeopleList();
    const headings = within(peopleList())
      .getAllByRole('heading', { level: 3, hidden: true })
      .map((h) => text(h));
    expect(headings.at(-1)).toBe('ピアグループ（2個）');
    // Sprint 3 の読み替え（graph.md §8.2）: 段の補足に「四角の大きさは接続の数です（円とは大きさの決め方が違います）。」が入る
    expect(text(peopleList())).toContain(
      '輪には数えません。四角の大きさは接続の数です（円とは大きさの決め方が違います）。メンバーと点線で結んでいます。',
    );
  });

  it('PG-6: グループの行は「名前 ピアグループ・メンバー N人」、人の行は「名前 つながり N人」で、文字でも見分けられる。並びは groups の順（PG-6-22）', async () => {
    installLoggedInWithGroups();
    await openMain();
    const row = await findGroupRow(GROUP_NAME.bousai);
    expect(text(row)).toContain('ピアグループ・メンバー 2人');
    const groupRows = [...peopleList().querySelectorAll<HTMLElement>('button[data-kind="group"]')].map((b) => text(b));
    expect(groupRows).toHaveLength(2);
    expect(groupRows[0]).toContain(NETWORK_SELF_GROUPS.groups[0]!.name);
    expect(groupRows[1]).toContain(NETWORK_SELF_GROUPS.groups[1]!.name);
    const personRow = within(peopleList()).getByRole('button', { name: new RegExp(`^${NAME.sato}`), hidden: true });
    expect(text(personRow)).toContain('つながり');
    expect(text(personRow)).not.toContain('ピアグループ');
  });

  it('PG-6: キーボードだけでグループの行へ移って Enter で選べる。選んだ行は aria-current="true"、GET /peer-groups/<id> で詳細を開く（PG-6-22）', async () => {
    const user = userEvent.setup();
    const api = installLoggedInWithGroups();
    await openMain();
    const row = await findGroupRow(GROUP_NAME.kodomo);
    row.focus();
    expect(document.activeElement).toBe(row);
    await user.keyboard('{Enter}');
    await waitFor(() => expect(api.callsOf(PATH2.group(GROUP_ID.kodomo))).toHaveLength(1));
    await waitFor(() => expect(row.getAttribute('aria-current')).toBe('true'));
    await findDetailHeading(GROUP_NAME.kodomo);
    // 行を選んでもフォーカスは行に残す（graph.md §2.6）
    expect(document.activeElement).toBe(row);
  });

  it('PG-6: グループがいない図の一覧の <summary> は Sprint 1 のまま（「図の人を一覧で選ぶ（4人）」）でピアグループの段が無い（PG-6-22）', async () => {
    installLoggedIn();
    await openMain();
    await waitFor(() => expect(text(peopleList().querySelector('summary'))).toBe('図の人を一覧で選ぶ（4人）'));
    expect(text(peopleList())).not.toContain('ピアグループ');
  });
});

describe('図でグループを選ぶ（PG-6-23）', () => {
  it('PG-6: 図でグループのノードを押す → そのノードだけが選択中（is-selected）になり、GET /peer-groups/<id> で詳細を開く。選択中の行は「ピアグループ「◯◯」を選んでいます」（PG-6-23）', async () => {
    const api = installLoggedInWithGroups();
    await openMain();
    await waitFor(() => expect(latestCy().$id(GROUP_ID.bousai).length).toBe(1));
    act(() => {
      latestCy().$id(GROUP_ID.bousai).emit('tap');
    });
    await waitFor(() => expect(selectedIds(latestCy())).toEqual([GROUP_ID.bousai]));
    await waitFor(() => expect(api.callsOf(PATH2.group(GROUP_ID.bousai))).toHaveLength(1));
    await findDetailHeading(GROUP_NAME.bousai);
    await waitFor(() => expect(selectionLineText()).toBe(`ピアグループ「${GROUP_NAME.bousai}」を選んでいます`));
  });

  it('PG-6: グループを中心にする操作は無い（詳細に「つながりを見る」が無く、中心は自分のまま）（PG-6-23）', async () => {
    const api = installLoggedInWithGroups();
    await openMain();
    await waitFor(() => expect(latestCy().$id(GROUP_ID.kodomo).length).toBe(1));
    act(() => {
      latestCy().$id(GROUP_ID.kodomo).emit('tap');
    });
    await findDetailHeading(GROUP_NAME.kodomo);
    expect(within(detailPane()).queryByRole('button', { name: /つながりを見る/ })).toBeNull();
    expect(api.calls.some((c) => c.path.includes(`/peers/${GROUP_ID.kodomo}/network`))).toBe(false);
    await waitForCenter('self');
  });

  it('PG-6: 所属の線を押しても何も起きない（詳細を取りに行かない）（graph.md §4）（PG-6-23）', async () => {
    const api = installLoggedInWithGroups();
    await openMain();
    await waitFor(() => expect(latestCy().edges('[?isMembership]').length).toBeGreaterThan(0));
    const before = api.calls.length;
    act(() => {
      latestCy().edges('[?isMembership]')[0]!.emit('tap');
    });
    await new Promise((r) => setTimeout(r, 30));
    expect(api.calls.length).toBe(before);
    expect(selectedIds(latestCy())).toEqual([]);
  });

  it('PG-6: グループを選んだ後に人を選ぶと、選択中がその人に移り、グループのノードから外れる（PG-6-23）', async () => {
    installLoggedInWithGroups();
    await openMain();
    await waitFor(() => expect(latestCy().$id(GROUP_ID.bousai).length).toBe(1));
    act(() => {
      latestCy().$id(GROUP_ID.bousai).emit('tap');
    });
    await waitFor(() => expect(selectedIds(latestCy())).toEqual([GROUP_ID.bousai]));
    act(() => {
      latestCy().$id(ID.sato).emit('tap');
    });
    await waitFor(() => expect(selectedIds(latestCy())).toEqual([ID.sato]));
  });
});
