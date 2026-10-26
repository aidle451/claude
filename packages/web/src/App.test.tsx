// 接続状態画面のテスト。fetch をモックする
// 受入条件 S0-1-20〜24, 36, 37（docs/design/ui/connection-status.md §2・§3）
// Sprint 1（T1-5-04 (1)）: 接続状態のカードはログイン画面の下部に移る。App 全体を描画する形のまま、
// GET /me を 401（未ログイン）、GET /peers を一覧に差し替え、health だけを各テストの impl で決める
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { stubMatchMedia } from './test/fake-api';

const HINT = 'しばらくしてから、ページを再読み込みしてください';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
  });
}

/** ログイン画面を出すための応答（GET /me は 401、GET /peers は1人の一覧） */
function loginScreenResponse(input: RequestInfo | URL): Response | undefined {
  const url = new URL(input instanceof Request ? input.url : String(input), 'http://localhost').pathname;
  if (url === '/api/v1/me') {
    return jsonResponse(401, { code: 'UNAUTHENTICATED', message: 'ログインしてください' });
  }
  if (url === '/api/v1/peers') {
    return jsonResponse(200, {
      peers: [
        {
          id: '3b1f6c2e-8a4d-4e7b-9f10-5c2d7e8a9b01',
          name: '山田 太郎',
          affiliation: 'まちづくり NPO',
          subnet: '熊本ヴォルターズ',
        },
      ],
    });
  }
  return undefined;
}

function mockFetch(impl: typeof fetch) {
  // fetch の型を明示し、mock.calls の引数の型を fetch と同じにする（引数なしの impl から推論すると空の組になるため）
  // /me・/peers はログイン画面を出すための固定の応答にし、それ以外（health）を impl に任せる（T1-5-04 (1)）
  const fn = vi.fn<typeof fetch>((input, init) => {
    const fixed = loginScreenResponse(input);
    if (fixed) return Promise.resolve(fixed);
    return impl(input, init);
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

/** 主文言の要素から、状態表示の入れ物（role="status"）の data-state を読む */
function stateOf(el: HTMLElement): string | null {
  return el.closest('[role="status"]')?.getAttribute('data-state') ?? null;
}

// jsdom には matchMedia が無い。PC・スマホの判定を App の最上位で読む実装でも、
// このファイルの Sprint 0 の確認が劣化と無関係の理由で落ちないよう、既定で PC 幅に差し替える
beforeEach(() => {
  stubMatchMedia(true);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('App', () => {
  it('S0-1: ヘッダーに「SCB つながりマップ」と「デモモード」を別々に表示する（S0-1-24）', async () => {
    mockFetch(() => new Promise<Response>(() => {}));
    render(<App />);
    // 見出しとバッジが <header>（role="banner"）の中にあることを確かめる（UI 仕様 §1.1・§5）
    const banner = await screen.findByRole('banner');
    expect(
      within(banner).getByRole('heading', { level: 1, name: 'SCB つながりマップ' }),
    ).toBeTruthy();
    expect(within(banner).getByText('デモモード')).toBeTruthy();
  });

  it('S0-1: health の応答待ちの間は「確認中…」を表示する（data-state=checking）（S0-1-20）', async () => {
    mockFetch(() => new Promise<Response>(() => {}));
    render(<App />);
    const msg = await screen.findByText('確認中…');
    expect(stateOf(msg)).toBe('checking');
    expect(screen.queryByText(HINT)).toBeNull();
  });

  it('S0-1: health が 200 なら「接続OK」を表示する（data-state=ok、補足なし）（S0-1-21）', async () => {
    const fetchMock = mockFetch(async () => jsonResponse(200, { status: 'ok', db: 'ok' }));
    render(<App />);
    const msg = await screen.findByText('接続OK');
    expect(stateOf(msg)).toBe('ok');
    expect(screen.queryByText('確認中…')).toBeNull();
    expect(screen.queryByText(HINT)).toBeNull();
    expect(fetchMock.mock.calls.some((c) => /\/api\/v1\/health$/.test(String(c[0])))).toBe(true);
  });

  it('S0-1: health が 503（DB_UNAVAILABLE）なら応答の message「データベースに接続できません」を表示する（data-state=db-error）（S0-1-22）', async () => {
    mockFetch(async () =>
      jsonResponse(503, { code: 'DB_UNAVAILABLE', message: 'データベースに接続できません' }),
    );
    render(<App />);
    const msg = await screen.findByText('データベースに接続できません');
    expect(stateOf(msg)).toBe('db-error');
    expect(screen.queryByText('確認中…')).toBeNull();
    expect(screen.getByText(HINT)).toBeTruthy();
  });

  it('S0-1: 503（DB_UNAVAILABLE）なら既定と違う message もそのまま表示する（描画側で固定文言に置き換えない）（S0-1-22）', async () => {
    mockFetch(async () => jsonResponse(503, { code: 'DB_UNAVAILABLE', message: 'DB停止中（テスト用）' }));
    render(<App />);
    const msg = await screen.findByText('DB停止中（テスト用）');
    expect(stateOf(msg)).toBe('db-error');
    expect(screen.queryByText('データベースに接続できません')).toBeNull();
    expect(screen.getByText(HINT)).toBeTruthy();
  });

  it('S0-1: 503（DB_UNAVAILABLE）で message が空なら既定の「データベースに接続できません」を表示する（主文言を空にしない）（S0-1-22）', async () => {
    mockFetch(async () => jsonResponse(503, { code: 'DB_UNAVAILABLE', message: '' }));
    render(<App />);
    const msg = await screen.findByText('データベースに接続できません');
    expect(stateOf(msg)).toBe('db-error');
  });

  it('S0-1: 503（DB_UNAVAILABLE）で message が空白だけなら既定の「データベースに接続できません」を表示する（前後の空白を除いて0文字は空。UI 仕様 §2）（S0-1-38）', async () => {
    mockFetch(async () => jsonResponse(503, { code: 'DB_UNAVAILABLE', message: '  ' }));
    render(<App />);
    const msg = await screen.findByText('データベースに接続できません');
    expect(stateOf(msg)).toBe('db-error');
    expect(screen.getByText(HINT)).toBeTruthy();
  });

  it('S0-1: 500（INTERNAL_ERROR）で message が空なら「APIに接続できません」を表示する（data-state=api-error。主文言を空にしない。UI 仕様 §2）（S0-1-38）', async () => {
    mockFetch(async () => jsonResponse(500, { code: 'INTERNAL_ERROR', message: '' }));
    render(<App />);
    const msg = await screen.findByText('APIに接続できません');
    expect(stateOf(msg)).toBe('api-error');
    expect(screen.queryByText('確認中…')).toBeNull();
    expect(screen.getByText(HINT)).toBeTruthy();
  });

  it('S0-1: fetch が reject（API に届かない）なら「APIに接続できません」を表示する（data-state=api-error）（S0-1-23）', async () => {
    mockFetch(async () => {
      throw new TypeError('Failed to fetch');
    });
    render(<App />);
    const msg = await screen.findByText('APIに接続できません');
    expect(stateOf(msg)).toBe('api-error');
    expect(screen.queryByText('確認中…')).toBeNull();
    expect(screen.getByText(HINT)).toBeTruthy();
  });

  it('S0-1: 503 で本文が空なら「APIに接続できません」を表示し、「確認中…」のまま止まらない（S0-1-36）', async () => {
    mockFetch(async () => new Response('', { status: 503 }));
    render(<App />);
    const msg = await screen.findByText('APIに接続できません');
    expect(stateOf(msg)).toBe('api-error');
    expect(screen.queryByText('確認中…')).toBeNull();
  });

  it('S0-1: 500・text/plain・本文がテキストなら「APIに接続できません」を表示する（S0-1-37）', async () => {
    mockFetch(
      async () =>
        new Response('Internal Server Error', {
          status: 500,
          headers: { 'Content-Type': 'text/plain' },
        }),
    );
    render(<App />);
    const msg = await screen.findByText('APIに接続できません');
    expect(stateOf(msg)).toBe('api-error');
    expect(screen.queryByText('確認中…')).toBeNull();
  });

  it('S0-1: 200 だが本文が JSON でない（HTML）なら「APIに接続できません」を表示し、「確認中…」のまま止まらない（S0-1-36）', async () => {
    mockFetch(
      async () =>
        new Response('<!doctype html><html></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        }),
    );
    render(<App />);
    const msg = await screen.findByText('APIに接続できません');
    expect(stateOf(msg)).toBe('api-error');
    expect(screen.queryByText('確認中…')).toBeNull();
  });

  it('S0-1: health が応答しないままなら、上限の 5000ms の後に「APIに接続できません」を表示し、「確認中…」のまま止まらない（UI 仕様 §2）（R2レビュー提案1）（S0-1-46）', async () => {
    // 偽の時計では findBy の待ちも止まるため、act の中で時計を進めてから同期で確かめる
    vi.useFakeTimers();
    try {
      // 本物の fetch と同じく、signal が中断されたら reject する（中断しない作りでも、上限で打ち切れば表示は変わる）
      mockFetch(
        ((_input: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            const signal = init?.signal;
            if (!signal) return;
            const abort = () =>
              reject(signal.reason ?? new DOMException('The operation was aborted.', 'AbortError'));
            if (signal.aborted) abort();
            else signal.addEventListener('abort', abort);
          })),
      );
      render(<App />);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(4999);
      });
      expect(stateOf(screen.getByText('確認中…'))).toBe('checking');

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1);
      });
      const msg = screen.getByText('APIに接続できません');
      expect(stateOf(msg)).toBe('api-error');
      expect(screen.queryByText('確認中…')).toBeNull();
      expect(screen.getByText(HINT)).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('S0-1: DB_UNAVAILABLE 以外の Error 形式（500 INTERNAL_ERROR）なら応答の message を表示する（data-state=api-error）（S0-1-25）', async () => {
    mockFetch(async () =>
      jsonResponse(500, { code: 'INTERNAL_ERROR', message: 'サーバーでエラーが発生しました' }),
    );
    render(<App />);
    const msg = await screen.findByText('サーバーでエラーが発生しました');
    expect(stateOf(msg)).toBe('api-error');
  });
});
