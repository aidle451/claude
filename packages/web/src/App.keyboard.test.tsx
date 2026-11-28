// キーボードだけの操作のテスト。受入条件 S1-1-27、S1-3-25、T1-5-04 (3)（再びエラーになった後に Tab で再試行のボタンへ届く）
// 画面仕様: login.md §4・§6、graph.md §2.6・§6・§11.6（Sprint 6: 図の表示の切り替えが「全体を表示」と「もう一度読み込む」の間に入る）、errors.md §2.2
// Tab の移動は jsdom だけでは起きないため @testing-library/user-event を使う（errors.md §2.2 のテストの書き方）
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { ERR, stubMatchMedia } from './test/fake-api';
import { ID, NAME, PATH, installLoggedIn, installLoggedOut } from './test/fixtures';
import { resetCreated } from './test/cy-registry';
import { viewRadio } from './test/graph-view-screen';
import {
  LOGIN_TITLE,
  detailPane,
  detailStatus,
  findDetailName,
  graphPane,
  graphStatus,
  peopleList,
  selectFromList,
  text,
  waitForCenter,
  waitForScreen,
} from './test/screen';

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

const RETRY = 'もう一度読み込む';

/** 目的の要素にフォーカスが来るまで Tab を押す（最大 max 回）。届かなければ失敗させる */
async function tabTo(user: ReturnType<typeof userEvent.setup>, target: () => Element | null, max = 40) {
  for (let i = 0; i < max; i++) {
    const t = target();
    if (t && document.activeElement === t) return;
    await user.tab();
  }
  const t = target();
  expect(t !== null && document.activeElement === t, 'Tab で目的の要素に届かない').toBe(true);
}

describe('ログイン画面をキーボードだけで操作する（S1-1-27）', () => {
  it('S1-1: Tab で一覧の人へ移り、Enter でログインできる。各項目の読み上げ名に名前が入っている（S1-1-27）', async () => {
    const api = installLoggedOut();
    const user = userEvent.setup();
    render(<App />);
    const title = await screen.findByRole('heading', { level: 2, name: LOGIN_TITLE });
    const card = title.closest('section') as HTMLElement;
    const target = await within(card).findByRole('button', { name: new RegExp(`^${NAME.self}`) });
    expect(target.tagName).toBe('BUTTON');
    await tabTo(user, () => target);
    await user.keyboard('{Enter}');
    await waitFor(() => expect(api.callsOf(PATH.login)).toHaveLength(1));
    expect(api.callsOf(PATH.login)[0]!.body).toEqual({ peerId: ID.self });
    await waitForScreen('main');
  });

  it('S1-1: Space でもログインできる（S1-1-27）', async () => {
    const api = installLoggedOut();
    const user = userEvent.setup();
    render(<App />);
    const title = await screen.findByRole('heading', { level: 2, name: LOGIN_TITLE });
    const card = title.closest('section') as HTMLElement;
    const target = await within(card).findByRole('button', { name: new RegExp(`^${NAME.sato}`) });
    await tabTo(user, () => target);
    await user.keyboard(' ');
    await waitFor(() => expect(api.callsOf(PATH.login)).toHaveLength(1));
    expect(api.callsOf(PATH.login)[0]!.body).toEqual({ peerId: ID.sato });
  });

  it('S1-1: Tab の順は絞り込みの入力欄 → 一覧の行（login.md §4）（S1-1-27）', async () => {
    installLoggedOut();
    const user = userEvent.setup();
    render(<App />);
    const title = await screen.findByRole('heading', { level: 2, name: LOGIN_TITLE });
    const card = title.closest('section') as HTMLElement;
    const filter = await within(card).findByRole('searchbox', { name: '名前・所属で絞り込む' });
    await tabTo(user, () => filter);
    await user.tab();
    expect(document.activeElement?.closest('.peer-list')).not.toBeNull();
  });
});

describe('キャンバスを使わずにキーボードで人を選ぶ（S1-3-25）', () => {
  it('S1-3: 「図の人を一覧で選ぶ」を開き、行を Enter で選ぶと詳細が開く（S1-3-25）', async () => {
    const api = installLoggedIn();
    const user = userEvent.setup();
    render(<App />);
    await waitForScreen('main');
    await waitForCenter('self');
    const list = peopleList();
    const summary = list.querySelector('summary')!;
    await tabTo(user, () => summary);
    await user.keyboard('{Enter}');
    // ブラウザは summary の Enter で開く。jsdom と user-event の組み合わせで開かない場合はクリックで同じ操作をする
    if (!list.open) fireEvent.click(summary);
    const row = await within(list).findByRole('button', { name: new RegExp(`^${NAME.sato}`) });
    await tabTo(user, () => row);
    await user.keyboard('{Enter}');
    await waitFor(() => expect(api.callsOf(PATH.detail('sato'))).toHaveLength(1));
    await findDetailName('sato');
    // フォーカスは行に残る（続けて選べる。graph.md §2.6）
    expect(document.activeElement).toBe(row);
  });

  it('S1-3: キャンバスは Tab で止まらない（graph.md §2.3）（S1-3-25）', async () => {
    installLoggedIn();
    const user = userEvent.setup();
    render(<App />);
    await waitForScreen('main');
    await waitForCenter('self');
    const canvas = within(graphPane()).getByRole('img');
    for (let i = 0; i < 15; i++) {
      await user.tab();
      expect(canvas.contains(document.activeElement)).toBe(false);
    }
  });
});

describe('再びエラーになった後、Tab で再試行のボタンへ届く（T1-5-04 (3)）', () => {
  it('T1-5: グラフ（中心が自分）: 再試行 → 見出しにフォーカス → 再びエラー → Tab 1回目で図の表示の切り替え（選ばれている「同心円」）、2回目で「もう一度読み込む」（graph.md §11.6）（T1-5-04 (3)）', async () => {
    const api = installLoggedIn();
    api.on(PATH.network('self'), () => ERR.dbUnavailable());
    const user = userEvent.setup();
    render(<App />);
    await waitForScreen('main');
    await waitFor(() => expect(text(graphStatus())).toContain('データベースに接続できません'));
    await user.click(within(graphPane()).getByRole('button', { name: RETRY }));
    expect(document.activeElement?.id).toBe('graph-center-title');
    await waitFor(() => expect(api.callsOf(PATH.network('self'))).toHaveLength(2));
    await waitFor(() => expect(within(graphPane()).queryByRole('button', { name: RETRY })).not.toBeNull());
    expect(document.activeElement?.id).toBe('graph-center-title');
    // 「全体を表示」は図が無いので押せず飛ぶ。図の表示の切り替えは選ばれている方に1回だけ止まる（graph.md §11.2・§11.6）
    await user.tab();
    expect(document.activeElement).toBe(viewRadio('同心円'));
    await user.tab();
    expect(document.activeElement).toBe(within(graphPane()).getByRole('button', { name: RETRY }));
  });

  it('T1-5: グラフ（中心が自分以外）: 再びエラーの後、Tab 3回目で「もう一度読み込む」（1回目は「自分を中心に戻す」、2回目は図の表示の切り替え。graph.md §11.6）（T1-5-04 (3)）', async () => {
    const api = installLoggedIn();
    api.on(PATH.network('sato'), () => ERR.dbUnavailable());
    const user = userEvent.setup();
    render(<App />);
    await waitForScreen('main');
    await waitForCenter('self');
    await selectFromList('sato');
    await findDetailName('sato');
    await user.click(await within(detailPane()).findByRole('button', { name: 'この人のつながりを見る' }));
    await waitFor(() => expect(text(graphStatus())).toContain('データベースに接続できません'));
    await user.click(within(graphPane()).getByRole('button', { name: RETRY }));
    expect(document.activeElement?.id).toBe('graph-center-title');
    await waitFor(() => expect(within(graphPane()).queryByRole('button', { name: RETRY })).not.toBeNull());
    await user.tab();
    expect(document.activeElement).toBe(within(graphPane()).getByRole('button', { name: '自分を中心に戻す' }));
    await user.tab();
    expect(document.activeElement).toBe(viewRadio('同心円'));
    await user.tab();
    expect(document.activeElement).toBe(within(graphPane()).getByRole('button', { name: RETRY }));
  });

  it('T1-5: 詳細: 再試行 → 「詳細」の見出し → 再びエラー → Tab 1回で「もう一度読み込む」（T1-5-04 (3)）', async () => {
    const api = installLoggedIn();
    api.on(PATH.detail('sato'), () => ERR.dbUnavailable());
    const user = userEvent.setup();
    render(<App />);
    await waitForScreen('main');
    await waitForCenter('self');
    await selectFromList('sato');
    await waitFor(() => expect(text(detailStatus())).toContain('データベースに接続できません'));
    await user.click(within(detailPane()).getByRole('button', { name: RETRY }));
    expect(document.activeElement?.id).toBe('detail-title');
    await waitFor(() => expect(api.callsOf(PATH.detail('sato'))).toHaveLength(2));
    await waitFor(() => expect(within(detailPane()).queryByRole('button', { name: RETRY })).not.toBeNull());
    await user.tab();
    expect(document.activeElement).toBe(within(detailPane()).getByRole('button', { name: RETRY }));
  });

  it('T1-5: ログイン画面の一覧: 再試行 → 見出し → 再びエラー → Tab 1回で「もう一度読み込む」（T1-5-04 (3)）', async () => {
    const api = installLoggedOut();
    api.on(PATH.peers, () => ERR.dbUnavailable());
    const user = userEvent.setup();
    render(<App />);
    await waitForScreen('login');
    await user.click(await screen.findByRole('button', { name: RETRY }));
    expect(document.activeElement?.id).toBe('login-title');
    await waitFor(() => expect(api.callsOf(PATH.peers)).toHaveLength(2));
    await screen.findByRole('button', { name: RETRY });
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: RETRY }));
  });

  it('T1-5: 起動エラー: 再試行 → #boot-title → 再びエラー → Tab 1回で「もう一度読み込む」（app-shell.md §4）（T1-5-04 (3)）', async () => {
    const api = installLoggedIn();
    api.on(PATH.me, () => ERR.dbUnavailable());
    const user = userEvent.setup();
    render(<App />);
    await waitForScreen('boot-error');
    await user.click(screen.getByRole('button', { name: RETRY }));
    expect(document.activeElement?.id).toBe('boot-title');
    await waitForScreen('boot-error');
    await waitFor(() => expect(api.callsOf(PATH.me)).toHaveLength(2));
    await screen.findByRole('button', { name: RETRY });
    expect(document.activeElement?.id).toBe('boot-title');
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: RETRY }));
  });
});
