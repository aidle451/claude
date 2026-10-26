// 画面の通信の打ち切り（5秒）のテスト。受入条件 S1-1-28・S1-2-25 の補足で、手動の S1-2-42（最初の要求の開始から6秒以内にエラー）を自動で支える
// ADR 0005「Sprint 1 サイクル2 追記 › エラーの表示までの時間」、errors.md §2（画面の通信はどれも5秒で打ち切る）。
// 偽の API（test/fake-api.ts）は中断の合図を見ないため、ここでは応答しないまま中断の合図で失敗する fetch を重ねる
// 前提（テスト設計レビュー C2 の提案）: 打ち切りは api/client.ts の setTimeout と AbortController で作る（client.ts のコメントのとおり）。
// 偽の時計（vi.useFakeTimers）で 5000ms 進めて打ち切りを起こすため、AbortSignal.timeout(5000) に書き換えると
// 偽の時計では進まず、仕様どおりの動きでもこの2件は「まだ読み込み中」で失敗する。その場合はテストの前提の問題なので、
// 実装を setTimeout に戻すか、このテストの時計の進め方を見直す
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { ERR, UNREACHABLE_MESSAGE, stubMatchMedia } from './test/fake-api';
import { PATH, installLoggedIn } from './test/fixtures';
import { resetCreated } from './test/cy-registry';
import { currentScreen, graphPane, graphStatus, text, waitForScreen } from './test/screen';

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

/** 画面の通信の打ち切りまでの時間（ADR 0005） */
const LIMIT_MS = 5000;

/**
 * 指定した「メソッド パス」の要求だけ、応答しないまま中断の合図（signal）で失敗する fetch にする。
 * それ以外は元の偽の API に渡す
 */
function hang(keys: () => string[]) {
  const inner = globalThis.fetch;
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>((input, init) => {
      const method = (init?.method ?? 'GET').toUpperCase();
      const u = new URL(String(input), 'http://localhost');
      if (!keys().includes(`${method} ${u.pathname}${u.search}`)) return inner(input, init);
      return new Promise<Response>((_, reject) => {
        const signal = init?.signal;
        const abort = () => reject(new DOMException('The operation was aborted.', 'AbortError'));
        if (signal?.aborted) abort();
        else signal?.addEventListener('abort', abort);
      });
    }),
  );
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe('通信が応答しないままの時（ADR 0005・S1-2-42 の自動の裏付け）', () => {
  it('S1-1: 開いた時の GET /me が応答しないままなら、5000ms で起動エラー「APIに接続できません」になり、ログイン画面にしない（4999ms ではまだ読み込み中）（S1-1-28）', async () => {
    vi.useFakeTimers();
    const api = installLoggedIn();
    hang(() => [PATH.me]);
    render(<App />);
    await advance(LIMIT_MS - 1);
    expect(currentScreen()).toBe('boot');
    await advance(1);
    expect(currentScreen()).toBe('boot-error');
    expect(screen.getByText(UNREACHABLE_MESSAGE)).toBeTruthy();
    expect(api.callsOf(PATH.peers)).toHaveLength(0);
  });

  it('S1-2: グラフの再取得（もう一度読み込む）の network が応答しないままなら、要求の開始から 5000ms で「APIに接続できません」になり、読み込み中のまま止まらない（S1-2-25）', async () => {
    const api = installLoggedIn();
    api.on(PATH.network('self'), () => ERR.dbUnavailable());
    render(<App />);
    await waitForScreen('main');
    await waitFor(() => expect(text(graphStatus())).toContain('データベースに接続できません'));

    vi.useFakeTimers();
    hang(() => [PATH.network('self')]);
    fireEvent.click(within(graphPane()).getByRole('button', { name: 'もう一度読み込む' }));
    await advance(LIMIT_MS - 1);
    expect(text(graphStatus())).toContain('つながりを読み込み中…');
    await advance(1);
    expect(text(graphStatus())).toContain(UNREACHABLE_MESSAGE);
    expect(graphStatus().getAttribute('data-state')).toBe('api-error');
    expect(currentScreen()).toBe('main');
  });
});
