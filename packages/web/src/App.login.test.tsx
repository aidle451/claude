// ログイン・ログアウト・起動の画面のテスト。受入条件 S1-1-20〜S1-1-26、S1-1-28（S1-1-27 は App.keyboard.test.tsx）
// 画面仕様: docs/design/ui/app-shell.md、login.md、errors.md。fetch は偽の API（test/fake-api.ts）に差し替える
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { ERR, UNREACHABLE_MESSAGE, apiError, deferred, json, stubMatchMedia } from './test/fake-api';
import { ID, ME, NAME, PATH, PEERS, installLoggedIn, installLoggedOut } from './test/fixtures';
import { LOGIN_TITLE, currentScreen, selectFromList, text, waitForCenter, waitForScreen } from './test/screen';
import { resetCreated } from './test/cy-registry';

// Cytoscape.js を作る関数を、描画なしの Cytoscape.js を返すものに差し替える（graph-style.md §9 (b)）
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

function loginCard(): HTMLElement {
  return screen.getByRole('heading', { level: 2, name: LOGIN_TITLE }).closest('section') as HTMLElement;
}

function headerUserName(): string {
  return document.querySelector('.app-header__user-name')?.textContent?.trim() ?? '';
}

describe('ログイン画面の表示（S1-1-20・S1-1-26）', () => {
  it('S1-1: GET /me が 401 なら、ログイン画面に GET /peers の名前が一覧で並び、「デモモード」があり、読み込み中から先へ進む（S1-1-20）', async () => {
    installLoggedOut();
    render(<App />);
    await waitForScreen('login');
    const title = await screen.findByRole('heading', { level: 2, name: LOGIN_TITLE });
    expect(title).toBeTruthy();
    for (const p of PEERS.peers) {
      expect(await within(loginCard()).findByRole('button', { name: new RegExp(`^${p.name}`) })).toBeTruthy();
    }
    expect(within(screen.getByRole('banner')).getByText('デモモード')).toBeTruthy();
    expect(screen.queryByText('一覧を読み込み中…')).toBeNull();
    expect(screen.queryByText('読み込み中…')).toBeNull();
  });

  for (const [label, reply, message] of [
    ['503 DB_UNAVAILABLE', () => ERR.dbUnavailable(), 'データベースに接続できません'],
    ['API_UNREACHABLE', () => 'unreachable' as const, UNREACHABLE_MESSAGE],
  ] as const) {
    it(`S1-1: GET /peers が ${label} なら message を表示し、「一覧を読み込み中…」のまま止まらない（S1-1-26）`, async () => {
      const api = installLoggedOut();
      api.on(PATH.peers, reply);
      render(<App />);
      await waitForScreen('login');
      const msg = await within(loginCard()).findByText(message);
      expect(msg.closest('[role="status"]')).not.toBeNull();
      expect(screen.queryByText('一覧を読み込み中…')).toBeNull();
      expect(within(loginCard()).getByText(RETRY_HINT)).toBeTruthy();
      expect(within(loginCard()).getByRole('button', { name: RETRY })).toBeTruthy();
    });
  }

  it('S1-1: 一覧のエラーで「もう一度読み込む」を押すと GET /peers をもう一度呼び、成功すれば一覧が出る（S1-1-26・login.md §3.1）', async () => {
    const api = installLoggedOut();
    api.on(PATH.peers, () => ERR.dbUnavailable());
    render(<App />);
    await within(await waitForLoginCard()).findByText('データベースに接続できません');
    api.on(PATH.peers, json(200, PEERS));
    fireEvent.click(within(loginCard()).getByRole('button', { name: RETRY }));
    await within(loginCard()).findByRole('button', { name: new RegExp(`^${NAME.self}`) });
    expect(api.callsOf(PATH.peers)).toHaveLength(2);
  });
});

async function waitForLoginCard(): Promise<HTMLElement> {
  await screen.findByRole('heading', { level: 2, name: LOGIN_TITLE });
  return loginCard();
}

describe('ログイン（S1-1-21・S1-1-25）', () => {
  it('S1-1: 一覧から1人を選ぶと POST /session がその id で呼ばれ、成功後にヘッダーに名前、グラフの画面になる（S1-1-21）', async () => {
    const api = installLoggedOut();
    render(<App />);
    await waitForLoginCard();
    fireEvent.click(await within(loginCard()).findByRole('button', { name: new RegExp(`^${NAME.self}`) }));
    await waitForScreen('main');
    expect(api.callsOf(PATH.login)).toHaveLength(1);
    expect(api.callsOf(PATH.login)[0]!.body).toEqual({ peerId: ID.self });
    await waitFor(() => expect(headerUserName()).toBe(NAME.self));
    await waitForCenter('self');
    // ログインの応答（Me）をそのまま使い、GET /me を呼び直さない（app-shell.md §2）
    expect(api.callsOf(PATH.me)).toHaveLength(1);
  });

  it('S1-1: 送信中にもう一度押しても POST /session は1回だけ（二重送信しない。login.md §7）（S1-1-21）', async () => {
    const api = installLoggedOut();
    const pending = deferred();
    api.on(PATH.login, () => pending.promise);
    render(<App />);
    await waitForLoginCard();
    const btn = await within(loginCard()).findByRole('button', { name: new RegExp(`^${NAME.self}`) });
    fireEvent.click(btn);
    await waitFor(() => expect(api.callsOf(PATH.login)).toHaveLength(1));
    fireEvent.click(within(loginCard()).getByRole('button', { name: new RegExp(`^${NAME.sato}`) }));
    fireEvent.click(btn);
    // fetch が await の後に呼ばれる作りでも数えられるよう、非同期の処理が進むのを待ってから数える
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(api.callsOf(PATH.login)).toHaveLength(1);
    pending.resolve(json(200, ME));
    await waitForScreen('main');
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    // 応答の後に、押した分の送信が遅れて出ていないこと
    expect(api.callsOf(PATH.login)).toHaveLength(1);
  });

  const failures: [string, () => Response | 'unreachable', string][] = [
    ['404 PEER_NOT_FOUND', () => ERR.peerNotFound(), '指定された人が見つかりません'],
    ['503 DB_UNAVAILABLE', () => ERR.dbUnavailable(), 'データベースに接続できません'],
    ['API_UNREACHABLE', () => 'unreachable', UNREACHABLE_MESSAGE],
  ];
  for (const [label, reply, message] of failures) {
    it(`S1-1: POST /session が ${label} なら message をログイン画面に表示し、ログイン画面のまま、もう一度ログインできる（S1-1-25）`, async () => {
      const api = installLoggedOut();
      api.on(PATH.login, reply);
      render(<App />);
      await waitForLoginCard();
      fireEvent.click(await within(loginCard()).findByRole('button', { name: new RegExp(`^${NAME.self}`) }));
      const msg = await screen.findByText(message);
      expect(msg.closest('[role="alert"]')).not.toBeNull();
      expect(currentScreen()).toBe('login');
      // 読み込み中のまま止まらず、一覧のボタンは押せる状態に戻る（aria-disabled を外す）
      const again = within(loginCard()).getByRole('button', { name: new RegExp(`^${NAME.self}`) });
      await waitFor(() => expect(again.getAttribute('aria-disabled')).not.toBe('true'));
      expect(within(loginCard()).queryByText('ログインしています…')).toBeNull();
      fireEvent.click(again);
      await waitFor(() => expect(api.callsOf(PATH.login)).toHaveLength(2));
    });
  }

  it('S1-1: POST /session の 404 では「一覧を読み込み直す」があり、押すと GET /peers を呼ぶ（login.md §3.2）（S1-1-25）', async () => {
    const api = installLoggedOut();
    api.on(PATH.login, () => ERR.peerNotFound());
    render(<App />);
    await waitForLoginCard();
    fireEvent.click(await within(loginCard()).findByRole('button', { name: new RegExp(`^${NAME.self}`) }));
    const reload = await screen.findByRole('button', { name: '一覧を読み込み直す' });
    expect(
      screen.getByText('一覧が古くなっている可能性があります。「一覧を読み込み直す」を押してください'),
    ).toBeTruthy();
    const before = api.callsOf(PATH.peers).length;
    fireEvent.click(reload);
    await waitFor(() => expect(api.callsOf(PATH.peers).length).toBe(before + 1));
  });

  it('S1-1: POST /session の 503 では補足「しばらくしてから、もう一度選んでください」を出す（errors.md §2.1）（S1-1-25）', async () => {
    const api = installLoggedOut();
    api.on(PATH.login, () => ERR.dbUnavailable());
    render(<App />);
    await waitForLoginCard();
    fireEvent.click(await within(loginCard()).findByRole('button', { name: new RegExp(`^${NAME.self}`) }));
    expect(await screen.findByText('しばらくしてから、もう一度選んでください')).toBeTruthy();
  });
});

describe('ログアウト（S1-1-22）', () => {
  it('S1-1: ヘッダーのログアウトで DELETE /session を呼び、ログイン画面に戻って「ログアウトしました。」、一覧を読み込み直す（S1-1-22）', async () => {
    const api = installLoggedIn();
    render(<App />);
    await waitForScreen('main');
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'ログアウト' }));
    await waitForScreen('login');
    expect(api.callsOf(PATH.logout)).toHaveLength(1);
    expect(await screen.findByText('ログアウトしました。')).toBeTruthy();
    await waitFor(() => expect(api.callsOf(PATH.peers).length).toBeGreaterThanOrEqual(1));
  });

  const failures: [string, () => Response | 'unreachable', string][] = [
    ['API_UNREACHABLE', () => 'unreachable', UNREACHABLE_MESSAGE],
    ['503 DB_UNAVAILABLE', () => ERR.dbUnavailable(), 'データベースに接続できません'],
    ['500 INTERNAL_ERROR', () => ERR.internal(), 'サーバーでエラーが発生しました'],
  ];
  for (const [label, reply, message] of failures) {
    it(`S1-1: DELETE /session が ${label} なら、ログイン画面にせず message を出し、もう一度ログアウトできる（S1-1-22）`, async () => {
      const api = installLoggedIn();
      api.on(PATH.logout, reply);
      render(<App />);
      await waitForScreen('main');
      const banner = screen.getByRole('banner');
      fireEvent.click(within(banner).getByRole('button', { name: 'ログアウト' }));
      const msg = await screen.findByText(message);
      expect(msg.closest('[role="alert"]')).not.toBeNull();
      expect(currentScreen()).toBe('main');
      const again = within(banner).getByRole('button', { name: 'ログアウト' });
      // 失敗の後は使用不可でない（aria-disabled が 'true' でない）・文言が「ログアウト」に戻る（app-shell.md §5 確かめ方 (3)）。
      // disabled は一度も付けない作りなので、disabled === false では確かめない（常に成功して退行を見逃すため。C2 デザインレビュー）
      await waitFor(() => expect(again.getAttribute('aria-disabled')).not.toBe('true'));
      expect(text(again)).toBe('ログアウト');
      fireEvent.click(again);
      await waitFor(() => expect(api.callsOf(PATH.logout)).toHaveLength(2));
    });
  }

  it('S1-1: 送信中のログアウトのボタンは「ログアウト中…」で aria-disabled="true"、disabled 属性を付けない。もう一度押しても DELETE /session は1回だけ（app-shell.md §5 確かめ方 (1)(2)）（S1-1-22）', async () => {
    const api = installLoggedIn();
    const pending = deferred();
    api.on(PATH.logout, () => pending.promise);
    render(<App />);
    await waitForScreen('main');
    const banner = screen.getByRole('banner');
    const button = within(banner).getByRole('button', { name: 'ログアウト' }) as HTMLButtonElement;
    button.focus();
    fireEvent.click(button);
    await waitFor(() => expect(api.callsOf(PATH.logout)).toHaveLength(1));
    await waitFor(() => expect(text(button)).toBe('ログアウト中…'));
    // 同じボタンの要素のまま（作り直さない）で、使用不可は aria-disabled で示す
    expect(document.body.contains(button)).toBe(true);
    expect(button.getAttribute('aria-disabled')).toBe('true');
    // disabled への退行を検出する要（disabled だと押したボタンからフォーカスが外れるブラウザがある）
    expect(button.hasAttribute('disabled')).toBe(false);
    expect(button.disabled).toBe(false);
    // jsdom では disabled でもフォーカスが残るので、これだけでは守れない（確かめ方 (4)）。補助として確かめる
    expect(document.activeElement).toBe(button);
    // disabled が無いので onClick は呼ばれる。アプリの送信中の判定で止まっていること
    fireEvent.click(button);
    fireEvent.click(button);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(api.callsOf(PATH.logout)).toHaveLength(1);
    // 失敗させると使用不可でなくなり、文言が戻り、もう一度押せる
    pending.resolve(ERR.dbUnavailable());
    await waitFor(() => expect(button.getAttribute('aria-disabled')).not.toBe('true'));
    expect(text(button)).toBe('ログアウト');
    expect(button.hasAttribute('disabled')).toBe(false);
    fireEvent.click(button);
    await waitFor(() => expect(api.callsOf(PATH.logout)).toHaveLength(2));
  });

  it('S1-1: 送信中にもう一度ログアウトを押しても、成功の後に遅れて2回目の DELETE /session が出ない（S1-1-22）', async () => {
    const api = installLoggedIn();
    const pending = deferred();
    api.on(PATH.logout, () => pending.promise);
    render(<App />);
    await waitForScreen('main');
    const button = within(screen.getByRole('banner')).getByRole('button', { name: 'ログアウト' });
    fireEvent.click(button);
    await waitFor(() => expect(api.callsOf(PATH.logout)).toHaveLength(1));
    fireEvent.click(button);
    pending.resolve(new Response(null, { status: 204 }));
    await waitForScreen('login');
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(api.callsOf(PATH.logout)).toHaveLength(1);
  });

  it('S1-1: DELETE /session が 204 以外の 2xx（200）でもログイン画面にしない（204 以外は失敗扱い）（S1-1-22）', async () => {
    const api = installLoggedIn();
    api.on(PATH.logout, () => json(200, {}));
    render(<App />);
    await waitForScreen('main');
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'ログアウト' }));
    await waitFor(() => expect(api.callsOf(PATH.logout)).toHaveLength(1));
    // 少し待っても main のまま
    await new Promise((r) => setTimeout(r, 50));
    expect(currentScreen()).toBe('main');
  });
});

describe('再読み込み・401（S1-1-23・S1-1-24）', () => {
  it('S1-1: GET /me が 200 なら、ログイン画面を出さず、ヘッダーに名前、グラフの画面（S1-1-23）', async () => {
    const api = installLoggedIn();
    render(<App />);
    await waitForScreen('main');
    await waitFor(() => expect(headerUserName()).toBe(NAME.self));
    await waitForCenter('self');
    expect(screen.queryByRole('heading', { name: LOGIN_TITLE })).toBeNull();
    // Sprint 4 で読み替えた（オーケストレーターの決定。開発の報告 sprint-4-C1-dev-web.md §3.5 の (a)。S2-1-20・search.md §9）:
    // 「相手を探す」のサブネットの選択肢のために GET /peers を1回読む。その1回を含めて重ならない（1回だけ）
    await waitFor(() => expect(api.callsOf(PATH.peers)).toHaveLength(1));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 100));
    });
    expect(api.callsOf(PATH.peers)).toHaveLength(1);
  });

  it('S1-1: ログイン後に GET /peers/{id} が 401 ならログイン画面に戻り、「ログインが解除されました。…」を出す（S1-1-24）', async () => {
    const api = installLoggedIn();
    api.on(PATH.detail('sato'), () => ERR.unauthenticated());
    render(<App />);
    await waitForScreen('main');
    await waitForCenter('self');
    await selectFromList('sato');
    await waitForScreen('login');
    expect(
      await screen.findByText('ログインが解除されました。もう一度、一覧から選んでログインしてください。'),
    ).toBeTruthy();
  });

  it('S1-1: ログイン後に GET /peers/{id}/network が 401 でもログイン画面に戻る（どの API でも同じ）（S1-1-24）', async () => {
    const api = installLoggedIn();
    api.on(PATH.network('self'), () => ERR.unauthenticated());
    render(<App />);
    await waitForScreen('login');
    expect(
      await screen.findByText('ログインが解除されました。もう一度、一覧から選んでログインしてください。'),
    ).toBeTruthy();
  });
});

describe('開いた時の GET /me が 401 以外のエラー（S1-1-28）', () => {
  const failures: [string, () => Response | 'unreachable', string, string][] = [
    ['503 DB_UNAVAILABLE', () => ERR.dbUnavailable(), 'データベースに接続できません', 'db-error'],
    ['API_UNREACHABLE', () => 'unreachable', UNREACHABLE_MESSAGE, 'api-error'],
    ['500 INTERNAL_ERROR', () => ERR.internal(), 'サーバーでエラーが発生しました', 'api-error'],
  ];
  for (const [label, reply, message, state] of failures) {
    it(`S1-1: ${label} → ログイン画面を出さず（/peers・/session・/health を呼ばない）、message と再試行の手段を出す（S1-1-28）`, async () => {
      const api = installLoggedOut();
      api.on(PATH.me, reply);
      render(<App />);
      await waitForScreen('boot-error');
      const msg = await screen.findByText(message);
      expect(msg.closest('[role="status"]')?.getAttribute('data-state')).toBe(state);
      expect(screen.getByRole('heading', { level: 2, name: '画面を表示できませんでした' })).toBeTruthy();
      expect(screen.getByText(RETRY_HINT)).toBeTruthy();
      expect(screen.getByRole('button', { name: RETRY })).toBeTruthy();
      expect(screen.queryByText('読み込み中…')).toBeNull();
      expect(screen.queryByRole('heading', { name: LOGIN_TITLE })).toBeNull();
      expect(api.callsOf(PATH.peers)).toHaveLength(0);
      expect(api.callsOf(PATH.login)).toHaveLength(0);
      expect(api.callsOf(PATH.health)).toHaveLength(0);
    });
  }

  it('S1-1: 再試行で GET /me をもう一度呼び、200 ならヘッダーに名前とグラフの画面（S1-1-28）', async () => {
    const api = installLoggedIn();
    api.on(PATH.me, () => ERR.dbUnavailable());
    render(<App />);
    await waitForScreen('boot-error');
    api.on(PATH.me, json(200, ME));
    fireEvent.click(screen.getByRole('button', { name: RETRY }));
    await waitForScreen('main');
    expect(api.callsOf(PATH.me)).toHaveLength(2);
    await waitFor(() => expect(headerUserName()).toBe(NAME.self));
  });

  it('S1-1: 再試行で GET /me が 401 ならログイン画面（案内の帯なし）（S1-1-28）', async () => {
    const api = installLoggedOut();
    api.on(PATH.me, () => 'unreachable');
    render(<App />);
    await waitForScreen('boot-error');
    api.on(PATH.me, () => apiError(401, 'UNAUTHENTICATED', 'ログインしてください'));
    fireEvent.click(screen.getByRole('button', { name: RETRY }));
    await waitForScreen('login');
    expect(await within(loginCard()).findByRole('button', { name: new RegExp(`^${NAME.self}`) })).toBeTruthy();
    expect(screen.queryByText('ログインが解除されました。もう一度、一覧から選んでログインしてください。')).toBeNull();
    expect(screen.queryByText('ログアウトしました。')).toBeNull();
  });

  it('S1-1: 応答を待つ間は起動中（data-screen=boot、「読み込み中…」）で、/peers を呼ばない（app-shell.md §1）（S1-1-28）', async () => {
    const api = installLoggedOut();
    const pending = deferred();
    api.on(PATH.me, () => pending.promise);
    render(<App />);
    await waitForScreen('boot');
    expect(screen.getByText('読み込み中…')).toBeTruthy();
    expect(api.callsOf(PATH.peers)).toHaveLength(0);
    pending.resolve(ERR.unauthenticated());
    await waitForScreen('login');
  });
});
