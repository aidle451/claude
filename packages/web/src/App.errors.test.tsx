// 接続状態とエラーの出し方のテスト。受入条件 T1-5-04（docs/design/ui/errors.md、app-shell.md §4、login.md §6）
// (1) の Sprint 0 の接続状態のカードは App.test.tsx（App 全体を GET /me 401 で描画する形）でも確かめる
// (3) のうち、再びエラーになった後に Tab で再試行のボタンへ届くことは App.keyboard.test.tsx で確かめる
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { ERR, UNREACHABLE_MESSAGE, json, stubMatchMedia } from './test/fake-api';
import { DETAIL, PATH, PEERS, installLoggedIn, installLoggedOut } from './test/fixtures';
import { resetCreated } from './test/cy-registry';
import {
  LOGIN_TITLE,
  detailPane,
  detailStatus,
  findDetailName,
  graphPane,
  graphStatus,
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
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const RETRY = 'もう一度読み込む';
const RETRY_HINT = 'しばらくしてから、「もう一度読み込む」を押してください';
const CARD_TITLE = 'サーバーとの接続';

describe('ログイン画面の接続状態のカード（T1-5-04 (1)）', () => {
  it('T1-5: GET /me が 401 のログイン画面の下部に見出し「サーバーとの接続」のカードがあり、health が 200 なら「接続OK」（T1-5-04 (1)）', async () => {
    const api = installLoggedOut();
    render(<App />);
    await waitForScreen('login');
    const heading = await screen.findByRole('heading', { name: CARD_TITLE });
    const card = heading.closest('section') as HTMLElement;
    const ok = await within(card).findByText('接続OK');
    expect(ok.closest('[role="status"]')?.getAttribute('data-state')).toBe('ok');
    expect(api.callsOf(PATH.health)).toHaveLength(1);
  });

  it('T1-5: health が 503 ならカードに「データベースに接続できません」（data-state=db-error）（T1-5-04 (1)）', async () => {
    const api = installLoggedOut();
    api.on(PATH.health, () => ERR.dbUnavailable());
    render(<App />);
    const card = (await screen.findByRole('heading', { name: CARD_TITLE })).closest('section') as HTMLElement;
    const msg = await within(card).findByText('データベースに接続できません');
    expect(msg.closest('[role="status"]')?.getAttribute('data-state')).toBe('db-error');
  });
});

describe('ログイン後は health を呼ばない（T1-5-04 (2)）', () => {
  it('T1-5: ログイン後の画面は GET /health を呼ばず、「サーバーとの接続」の見出しが無い（T1-5-04 (2)）', async () => {
    const api = installLoggedIn();
    render(<App />);
    await waitForScreen('main');
    await waitForCenter('self');
    expect(screen.queryByRole('heading', { name: CARD_TITLE })).toBeNull();
    expect(api.callsOf(PATH.health)).toHaveLength(0);
  });

  it('T1-5: ログイン画面からログインした後も、それ以降 health を呼ばない（T1-5-04 (2)）', async () => {
    const api = installLoggedOut();
    render(<App />);
    const title = await screen.findByRole('heading', { level: 2, name: LOGIN_TITLE });
    const card = title.closest('section') as HTMLElement;
    await waitFor(() => expect(api.callsOf(PATH.health)).toHaveLength(1));
    fireEvent.click(await within(card).findByRole('button', { name: /^山田 太郎/ }));
    await waitForScreen('main');
    await waitForCenter('self');
    expect(screen.queryByRole('heading', { name: CARD_TITLE })).toBeNull();
    expect(api.callsOf(PATH.health)).toHaveLength(1);
  });
});

describe('グラフ・詳細の失敗の表示と再試行（T1-5-04 (3)）', () => {
  it('T1-5: network が 503 ならグラフの場所に role="status"（db-error）・補足・「もう一度読み込む」。押すと同じ network を呼び、フォーカスは中心の見出しへ（T1-5-04 (3)）', async () => {
    const api = installLoggedIn();
    api.on(PATH.network('self'), () => ERR.dbUnavailable());
    render(<App />);
    await waitForScreen('main');
    await waitFor(() => expect(text(graphStatus())).toContain('データベースに接続できません'));
    expect(graphStatus().getAttribute('role')).toBe('status');
    expect(graphStatus().getAttribute('data-state')).toBe('db-error');
    expect(text(graphStatus())).toContain(RETRY_HINT);
    const retry = within(graphPane()).getByRole('button', { name: RETRY });
    // ボタンは .status の外（errors.md §2）
    expect(graphStatus().contains(retry)).toBe(false);
    api.on(PATH.network('self'), () => ERR.dbUnavailable());
    fireEvent.click(retry);
    expect(document.activeElement?.id).toBe('graph-center-title');
    await waitFor(() => expect(api.callsOf(PATH.network('self'))).toHaveLength(2));
    // 再びエラーになってもフォーカスは見出しのまま
    await waitFor(() => expect(text(graphStatus())).toContain('データベースに接続できません'));
    expect(document.activeElement?.id).toBe('graph-center-title');
  });

  it('T1-5: network が API_UNREACHABLE なら data-state=api-error で「APIに接続できません」（T1-5-04 (3)）', async () => {
    const api = installLoggedIn();
    api.on(PATH.network('self'), () => 'unreachable');
    render(<App />);
    await waitForScreen('main');
    await waitFor(() => expect(text(graphStatus())).toContain(UNREACHABLE_MESSAGE));
    expect(graphStatus().getAttribute('data-state')).toBe('api-error');
  });

  it('T1-5: 詳細が 503 なら詳細ペインに role="status"・補足・「もう一度読み込む」。押すと同じ詳細を呼び、フォーカスは「詳細」の見出しへ（T1-5-04 (3)）', async () => {
    const api = installLoggedIn();
    api.on(PATH.detail('sato'), () => ERR.dbUnavailable());
    render(<App />);
    await waitForScreen('main');
    await waitForCenter('self');
    await selectFromList('sato');
    await waitFor(() => expect(text(detailStatus())).toContain('データベースに接続できません'));
    expect(detailStatus().getAttribute('role')).toBe('status');
    expect(detailStatus().getAttribute('data-state')).toBe('db-error');
    expect(text(detailStatus())).toContain(RETRY_HINT);
    const retry = within(detailPane()).getByRole('button', { name: RETRY });
    expect(detailStatus().contains(retry)).toBe(false);
    api.on(PATH.detail('sato'), json(200, DETAIL.sato));
    fireEvent.click(retry);
    expect(document.activeElement?.id).toBe('detail-title');
    await waitFor(() => expect(api.callsOf(PATH.detail('sato'))).toHaveLength(2));
    await findDetailName('sato');
  });

  it('T1-5: 詳細が 404 PEER_NOT_FOUND の時は「もう一度読み込む」を出さない（T1-5-04 (3)）', async () => {
    const api = installLoggedIn();
    api.on(PATH.detail('sato'), () => ERR.peerNotFound());
    render(<App />);
    await waitForScreen('main');
    await waitForCenter('self');
    await selectFromList('sato');
    await waitFor(() => expect(text(detailStatus())).toContain('指定された人が見つかりません'));
    expect(within(detailPane()).queryByRole('button', { name: RETRY })).toBeNull();
  });

  it('T1-5: ログイン画面の一覧の「もう一度読み込む」を押した直後、フォーカスはログイン画面の見出しへ（T1-5-04 (3)）', async () => {
    const api = installLoggedOut();
    api.on(PATH.peers, () => ERR.dbUnavailable());
    render(<App />);
    await waitForScreen('login');
    const retry = await screen.findByRole('button', { name: RETRY });
    api.on(PATH.peers, json(200, PEERS));
    fireEvent.click(retry);
    expect(document.activeElement?.id).toBe('login-title');
  });

  it('T1-5: ログインの 404 の「一覧を読み込み直す」を押した直後、フォーカスはログイン画面の見出しへ（T1-5-04 (3)）', async () => {
    const api = installLoggedOut();
    api.on(PATH.login, () => ERR.peerNotFound());
    render(<App />);
    const title = await screen.findByRole('heading', { level: 2, name: LOGIN_TITLE });
    const card = title.closest('section') as HTMLElement;
    fireEvent.click(await within(card).findByRole('button', { name: /^山田 太郎/ }));
    const reload = await screen.findByRole('button', { name: '一覧を読み込み直す' });
    fireEvent.click(reload);
    expect(document.activeElement?.id).toBe('login-title');
  });

  it('T1-5: 起動エラーの「もう一度読み込む」を押した直後、フォーカスは #boot-title へ（app-shell.md §4）（T1-5-04 (3)）', async () => {
    const api = installLoggedIn();
    api.on(PATH.me, () => ERR.dbUnavailable());
    render(<App />);
    await waitForScreen('boot-error');
    api.on(PATH.me, () => ERR.dbUnavailable());
    fireEvent.click(screen.getByRole('button', { name: RETRY }));
    expect(document.activeElement?.id).toBe('boot-title');
  });
});

describe('ログアウトの失敗の帯（T1-5-04 (4)）', () => {
  it('T1-5: ログアウトが失敗すると、ヘッダーの下に role="alert" の帯で message と補足を出し、「お知らせを閉じる」で消える（T1-5-04 (4)）', async () => {
    const api = installLoggedIn();
    api.on(PATH.logout, () => 'unreachable');
    render(<App />);
    await waitForScreen('main');
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'ログアウト' }));
    const msg = await screen.findByText(UNREACHABLE_MESSAGE);
    const band = msg.closest('[role="alert"]') as HTMLElement;
    expect(band).not.toBeNull();
    expect(text(band)).toContain(
      'ログアウトはまだ終わっていません。しばらくしてから、もう一度「ログアウト」を押してください',
    );
    fireEvent.click(within(band).getByRole('button', { name: 'お知らせを閉じる' }));
    await waitFor(() => expect(text(band)).toBe(''));
    // 入れ物は常に置く（中身だけを消す。errors.md §4）
    expect(document.body.contains(band)).toBe(true);
  });
});

/**
 * 件数の30秒ごとの取り直し（GET /me。FB2-4-20）を除いた要求。
 * T1-5-04 (5) は「失敗した API を自動で呼び直さない」ことを見る。ログイン中の GET /me の取り直しは
 * 失敗の呼び直しではなく、ログインしている間ずっと続く決まった動き（FB2-4-20）なので、数えない。
 */
function callsExceptPolling(api: { calls: { method: string; path: string }[] }): number {
  return api.calls.filter((c) => `${c.method} ${c.path}` !== PATH.me).length;
}

describe('自動で呼び直さない（T1-5-04 (5)）', () => {
  it('T1-5: network・ログアウトが失敗した後、60 秒進めても要求の回数が増えない（T1-5-04 (5)）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = installLoggedIn();
    api.on(PATH.network('self'), () => ERR.dbUnavailable());
    api.on(PATH.logout, () => ERR.dbUnavailable());
    render(<App />);
    await waitForScreen('main');
    await waitFor(() => expect(text(graphStatus())).toContain('データベースに接続できません'));
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'ログアウト' }));
    await waitFor(() => expect(api.callsOf(PATH.logout)).toHaveLength(1));
    await screen.findByText(
      'ログアウトはまだ終わっていません。しばらくしてから、もう一度「ログアウト」を押してください',
      {
        exact: false,
      },
    );
    const before = callsExceptPolling(api);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(api.callsOf(PATH.logout)).toHaveLength(1);
    expect(api.callsOf(PATH.network('self'))).toHaveLength(1);
    expect(callsExceptPolling(api)).toBe(before);
  });

  it('T1-5: 詳細（GET /peers/{id}）が失敗した後、60 秒進めても詳細・network の要求の回数が増えない（T1-5-04 (5)）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = installLoggedIn();
    api.on(PATH.detail('sato'), () => ERR.dbUnavailable());
    render(<App />);
    await waitForScreen('main');
    await waitForCenter('self');
    await selectFromList('sato');
    await waitFor(() => expect(text(detailStatus())).toContain('データベースに接続できません'));
    expect(api.callsOf(PATH.detail('sato'))).toHaveLength(1);
    const before = callsExceptPolling(api);
    const networkBefore = api.callsOf(PATH.network('self')).length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(api.callsOf(PATH.detail('sato'))).toHaveLength(1);
    expect(api.callsOf(PATH.network('self'))).toHaveLength(networkBefore);
    expect(callsExceptPolling(api)).toBe(before);
  });

  it('T1-5: ログイン（POST /session）が 503 で失敗した後、60 秒進めても POST /session・GET /peers の回数が増えない（T1-5-04 (5)）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const api = installLoggedOut();
    api.on(PATH.login, () => ERR.dbUnavailable());
    render(<App />);
    const title = await screen.findByRole('heading', { level: 2, name: LOGIN_TITLE });
    const card = title.closest('section') as HTMLElement;
    fireEvent.click(await within(card).findByRole('button', { name: /^山田 太郎/ }));
    await screen.findByText('しばらくしてから、もう一度選んでください');
    expect(api.callsOf(PATH.login)).toHaveLength(1);
    const peersBefore = api.callsOf(PATH.peers).length;
    const before = api.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(api.callsOf(PATH.login)).toHaveLength(1);
    expect(api.callsOf(PATH.peers)).toHaveLength(peersBefore);
    expect(api.calls.length).toBe(before);
  });

  it('T1-5: 起動エラー・ログイン画面の一覧のエラーの後も、60 秒進めて要求の回数が増えない（T1-5-04 (5)）', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const boot = installLoggedIn();
    boot.on(PATH.me, () => ERR.dbUnavailable());
    render(<App />);
    await waitForScreen('boot-error');
    const before = boot.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(boot.calls.length).toBe(before);
    cleanup();

    const login = installLoggedOut();
    login.on(PATH.peers, () => ERR.dbUnavailable());
    render(<App />);
    await screen.findByRole('button', { name: RETRY });
    const before2 = login.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(login.calls.length).toBe(before2);
  });
});
