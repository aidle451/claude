// 「相手を探す」のスマホの配置のテスト。受入条件 S2-1-24（スマホ 390×844）
// Sprint 5 の読み替え（sprint-5.md「Sprint 0〜4 の受入条件の読み替え」の3・4行目。S4-1-25）: 「相手を探す」と図の一覧は下のタブ「探す・一覧」の
// パネルにあり、「相手を探す」は最初から開いている。行の「詳細へ移動」（ページ内リンク）は出ず、「図で見る」はボタン（mobile.md §6・search.md §10）
// 画面仕様: docs/design/ui/search.md §1.2（図の上の折りたたみ。最初は閉じる。文書の順は 探す・一覧 → グラフ → 詳細）、
//          §3.1（「図で見る」はスマホだけ）、§3.2（選んだ行の「詳細へ移動」）
// jsdom は CSS の配置を当てないので、「PC では出ない」は「図で見る」の要素が PC の描画に無いこと、または PC の CSS で display: none の
// どちらかで確かめる（search.md §3.1 は display: none。要素が無い形でもよい）
import { cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { json, stubMatchMedia } from './test/fake-api';
import { GROUP_ID, GROUP_NAME, PATH, PATH2, installLoggedInWithGroups } from './test/fixtures';
import { resetCreated } from './test/cy-registry';
import { findDetailHeading } from './test/groups-screen';
import { detailPane, findDetailName, graphPane, openMain } from './test/screen';
import {
  RESULT_A,
  SEARCH,
  groupRow,
  groupRows,
  openSearch,
  peerRow,
  peerRows,
  resultsTitle,
  rowItem,
  searchDetails,
  sidePane,
  submitSearch,
  waitForResults,
} from './test/search-screen';

import { allCssRules, cssValueOf } from './test/css-rules';

vi.mock('./graph/createCy', async () => {
  const m = await import('./test/cy-registry');
  return { createCy: await m.loadFakeCreateCy() };
});

// 総合レビュー C1 P10: CSS の規則の読み込み（src の CSS をすべて読む。ファイルごとに1回）を、時間の上限のあるテストの外で先に済ませる
// （ほかのファイルと一緒に流した時に、最初に cssValueOf を呼ぶテストが時間切れになっていた）
beforeAll(() => {
  allCssRules();
}, 30_000);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function install() {
  const api = installLoggedInWithGroups();
  api.onPath(SEARCH, json(200, RESULT_A));
  return api;
}

/** 結果の見出しの行にある「図で見る」のボタン（Sprint 5。無ければ null） */
function jumpButton(): HTMLButtonElement | null {
  const title = resultsTitle();
  const scope = title?.parentElement ?? sidePane();
  return (
    [...scope.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === '図で見る') ?? null
  );
}

/** 結果の見出しの行にある「図で見る」のリンク（無ければ null） */
function graphJump(): HTMLAnchorElement | null {
  const title = resultsTitle();
  const scope = title?.parentElement ?? sidePane();
  return [...scope.querySelectorAll<HTMLAnchorElement>('a')].find((a) => a.textContent?.trim() === '図で見る') ?? null;
}

describe('スマホ 390×844（search.md §1.2。S2-1-24）', () => {
  beforeEach(() => {
    stubMatchMedia(false);
    resetCreated();
  });

  it('S2-1: 「探す・一覧」のタブのパネルに「相手を探す」があり、最初から開いている。文書の順は 探す・一覧 → グラフ → 詳細（Sprint 5 の読み替え。S4-1-25）（S2-1-24）', async () => {
    install();
    await openMain();
    const d = searchDetails();
    expect(d.open).toBe(true);
    expect(d.closest('[data-tab-panel="search"]')).not.toBeNull();
    expect(d.compareDocumentPosition(graphPane()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(graphPane().compareDocumentPosition(detailPane()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // 図の一覧も「探す・一覧」のパネルの中（文書の順で図より前）
    const people = document.querySelector('details.graph-people')!;
    expect(people.closest('[data-tab-panel="search"]')).not.toBeNull();
    expect(people.compareDocumentPosition(graphPane()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('S2-1: たたむボタン（.side-pane__toggle）はスマホでは出さない（S2-1-24）', async () => {
    install();
    await openMain();
    // スマホの配置ではたたむボタンを出さない（要素が無いか、スマホの CSS で display: none。search.md §1.4）
    expect(
      document.querySelector('.side-pane__toggle') === null ||
        cssValueOf('.side-pane__toggle', 'display', 'mobile') === 'none',
    ).toBe(true);
    expect(document.getElementById('side-body')?.hidden ?? false).toBe(false);
  });

  it('S2-1: 開いて探す → ピアとピアグループの2つの一覧が出る（S2-1-24）', async () => {
    const api = install();
    await openMain();
    openSearch();
    submitSearch('防災');
    await waitFor(() => expect(api.callsOfPath(SEARCH)).toHaveLength(1));
    await waitForResults();
    expect(peerRows()).toHaveLength(3);
    expect(groupRows()).toHaveLength(2);
  });

  it('S2-1: ピアの行を選ぶ → 詳細シートにその人の詳細が出る。選んだ行に「詳細へ移動」のリンクは出ない（Sprint 5 の読み替え。S4-1-25）（S2-1-24）', async () => {
    const api = install();
    await openMain();
    openSearch();
    submitSearch();
    await waitForResults();
    fireEvent.click(peerRow('sato'));
    await findDetailName('sato');
    expect(api.callsOf(PATH.detail('sato'))).toHaveLength(1);
    expect(detailPane().getAttribute('data-presentation')).toBe('sheet');
    expect(within(rowItem(peerRow('sato'))).queryByRole('link', { name: '詳細へ移動' })).toBeNull();
  });

  it('S2-1: ピアグループの行を選ぶ → グループの詳細が出て、その行にも「詳細へ移動」のリンクは出ない（Sprint 5 の読み替え）（S2-1-24）', async () => {
    const api = install();
    await openMain();
    openSearch();
    submitSearch();
    await waitForResults();
    fireEvent.click(groupRow('kodomo'));
    await findDetailHeading(GROUP_NAME.kodomo);
    expect(api.callsOf(PATH2.group(GROUP_ID.kodomo))).toHaveLength(1);
    expect(within(rowItem(groupRow('kodomo'))).queryByRole('link', { name: '詳細へ移動' })).toBeNull();
  });

  it('S2-1: 結果がある時、見出しの右に「図で見る」のボタン（.search-jump。ページ内リンクでない）が出る。結果が無い時は出ない（Sprint 5 の読み替え。S4-1-25）（S2-1-24）', async () => {
    install();
    await openMain();
    openSearch();
    expect(jumpButton()).toBeNull();
    submitSearch();
    await waitForResults();
    const jump = jumpButton();
    expect(jump).not.toBeNull();
    expect(jump!.tagName).toBe('BUTTON');
    expect(jump!.classList.contains('search-jump')).toBe(true);
    expect(graphJump()).toBeNull();
    expect(document.getElementById('graph-center-title')?.getAttribute('tabindex')).toBe('-1');
  });

  it('S2-1: 探した後は <summary> が「相手を探す（ピア 3人・ピアグループ 2個）」になる（search.md §1.2）（S2-1-24）', async () => {
    install();
    await openMain();
    openSearch();
    submitSearch();
    await waitForResults();
    expect(searchDetails().querySelector('summary')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      '相手を探す（ピア 3人・ピアグループ 2個）',
    );
  });
});

describe('PC では「図で見る」を出さない（search.md §3.1。S2-1-24）', () => {
  beforeEach(() => {
    stubMatchMedia(true);
    resetCreated();
  });

  it('S2-1: PC で結果がある時、「図で見る」は無いか、PC の CSS で .search-jump が display: none（S2-1-24）', async () => {
    install();
    await openMain();
    submitSearch();
    await waitForResults();
    const jump = graphJump();
    if (jump !== null) {
      expect(jump.classList.contains('search-jump')).toBe(true);
      expect(cssValueOf('.search-jump', 'display', 'pc')).toBe('none');
    }
  });
});
