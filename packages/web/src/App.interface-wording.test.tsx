// 「インターフェース」という言葉で見られることのテスト。受入条件 PG-1-07（ADR 0008。画面仕様 detail-pane.md §3.3）
// 各画面を描画した文書の文字（と読み上げ名 aria-label）に旧名が含まれないことを確かめる
import { cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { json, stubMatchMedia } from './test/fake-api';
import {
  GROUP_NAME,
  ME,
  PATH,
  PATH2,
  createdNotice,
  installLoggedInWithGroups,
  installLoggedOut,
  invitationNotice,
  noticeList,
} from './test/fixtures';
import { resetCreated } from './test/cy-registry';
import {
  findDetailHeading,
  findInterfaceBox,
  noticeItems,
  openCreate,
  openNotices,
  openPeopleList,
  selectGroupFromList,
} from './test/groups-screen';
import { LEGACY_WORD } from './test/legacy-names';
import { detailPane, findDetailName, selectFromList, text, waitForCenter, waitForScreen } from './test/screen';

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

/** 文書の文字と、読み上げ名（aria-label）・title の値すべて */
function documentWords(): string {
  const attrs = [...document.querySelectorAll('[aria-label],[title],[placeholder]')].flatMap((el) => [
    el.getAttribute('aria-label') ?? '',
    el.getAttribute('title') ?? '',
    el.getAttribute('placeholder') ?? '',
  ]);
  return [document.body.textContent ?? '', ...attrs].join('\n');
}

function expectNoLegacyWord(where: string) {
  expect(documentWords().includes(LEGACY_WORD), `${where}に旧名が残っています`).toBe(false);
}

async function openMainWithGroups() {
  const api = installLoggedInWithGroups();
  api.on(
    PATH2.notifications,
    json(
      200,
      noticeList([
        invitationNotice(1, 'lab', 'kimura', 'pending', false),
        createdNotice(2, 'kodomo', 'sato', false),
        invitationNotice(3, 'bousai', 'suzuki', 'accepted', true, 'eeeeeeee-0000-4000-8000-000000000002'),
      ]),
    ),
  );
  api.on(PATH.me, json(200, { ...ME, unreadNotificationCount: 2 }));
  render(<App />);
  await waitForScreen('main');
  await waitForCenter('self');
  return api;
}

describe('ピアの詳細の見出しと種別（PG-1-07）', () => {
  it('PG-1: ピアの詳細に見出し「インターフェース」と補足「つながるもとになる、思い・技術・活動です」があり、思い・技術・活動の別が文字で分かる（PG-1-07）', async () => {
    await openMainWithGroups();
    await selectFromList('sato');
    await findDetailName('sato');
    expect(within(detailPane()).getByRole('heading', { level: 4, name: 'インターフェース' })).toBeTruthy();
    expect(text(detailPane())).toContain('つながるもとになる、思い・技術・活動です');
    const dts = [...detailPane().querySelectorAll('dl.interface-groups dt')].map((d) => text(d));
    expect(dts).toEqual(['思い', '技術', '活動']);
    expectNoLegacyWord('ピアの詳細');
  });
});

describe('どの画面にも旧名が無い（PG-1-07）', () => {
  it('PG-1: ログイン画面（PG-1-07）', async () => {
    installLoggedOut();
    render(<App />);
    await waitForScreen('login');
    await waitFor(() => expect(document.body.textContent).toContain('デモユーザーを選んでログイン'));
    expectNoLegacyWord('ログイン画面');
  });

  it('PG-1: グラフ（凡例・図の人とピアグループの一覧・指標のまとめ）（PG-1-07）', async () => {
    await openMainWithGroups();
    await waitFor(() => expect(text(document.querySelector('ul.graph-legend'))).toContain('四角: ピアグループ'));
    openPeopleList();
    await waitFor(() => expect(text(document.querySelector('details.graph-people'))).toContain('ピアグループ（2個）'));
    expect(document.querySelector('.graph-summary')).not.toBeNull();
    expectNoLegacyWord('グラフ');
  });

  it('PG-1: ピアグループの詳細（PG-1-07）', async () => {
    await openMainWithGroups();
    await selectGroupFromList(GROUP_NAME.bousai);
    await findDetailHeading(GROUP_NAME.bousai);
    expect(within(detailPane()).getByRole('heading', { level: 4, name: 'インターフェース' })).toBeTruthy();
    expectNoLegacyWord('ピアグループの詳細');
  });

  it('PG-1: お知らせ（PG-1-07）', async () => {
    await openMainWithGroups();
    await openNotices();
    await waitFor(() => expect(noticeItems()).toHaveLength(3));
    expectNoLegacyWord('お知らせ');
  });

  it('PG-1: ピアグループを作る画面（インターフェースの一覧を読み込んだ後）（PG-1-07）', async () => {
    await openMainWithGroups();
    await openCreate();
    await findInterfaceBox('データ分析');
    expect(text(detailPane())).toContain('インターフェース（1〜10個）');
    // 送る前の確かめのエラーの文言にも旧名が無い
    fireEvent.click(within(detailPane()).getByRole('button', { name: '作る' }));
    await within(detailPane()).findByText('インターフェースを1つ以上選んでください', { exact: false });
    expectNoLegacyWord('作る画面');
  });
});
