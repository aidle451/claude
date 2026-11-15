// スマホの「図の見方」と図の状態の文の重なり（Sprint 5 サイクル1 のコードレビュー 要修正1 の回帰のテスト）
// 画面仕様: docs/design/ui/mobile.md §4.2（置き場所・DOM の順・Tab の順・状態の文との重なり）・§11、graph.md §2.3
// 決定: docs/sprints/reports/sprint-5-C1-ui-legend.md
// 見た目の重なり（上の内側の 60px）は jsdom で測れないので、ここでは DOM の順と Tab の順だけを確かめる（CSS は layout-css-s5-legend.test.ts）
import { cleanup, render, waitFor, within } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { ERR, stubMatchMedia } from './test/fake-api';
import { PATH, installLoggedInWithGroups } from './test/fixtures';
import { resetCreated } from './test/cy-registry';
import { graphPane, graphStatus, openMain, text, waitForScreen } from './test/screen';
import { queryLegendToggle } from './test/mobile-screen';

vi.mock('./graph/createCy', async () => {
  const m = await import('./test/cy-registry');
  return { createCy: await m.loadFakeCreateCy() };
});

beforeEach(() => {
  resetCreated();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** .graph-stage の子の、見分けるための名前の並び */
function stageChildren(): string[] {
  const stage = graphPane().querySelector('.graph-stage');
  expect(stage).not.toBeNull();
  return Array.from(stage!.children).map((el) => {
    if (el.matches('details.graph-legend-toggle')) return 'legend-toggle';
    if (el.classList.contains('graph-state')) return 'state';
    if (el.querySelector('.graph-canvas') !== null || el.classList.contains('graph-canvas')) return 'canvas';
    return el.className;
  });
}

describe('スマホ: DOM の順は キャンバス → 図の見方 → 状態の文（mobile.md §4.2）', () => {
  beforeEach(() => stubMatchMedia(false));

  it('図を読めた時、.graph-stage の子は キャンバス → details.graph-legend-toggle → .graph-state の順', async () => {
    installLoggedInWithGroups();
    await openMain();
    expect(stageChildren()).toEqual(['canvas', 'legend-toggle', 'state']);
  });

  it('図のエラー（503）の時も同じ順で、「図の見方」は隠れない。Tab の順は「図の見方」の summary → 「もう一度読み込む」（間に押せるものが無い）', async () => {
    const api = installLoggedInWithGroups();
    api.on(PATH.network('self'), () => ERR.dbUnavailable());
    render(createElement(App));
    await waitForScreen('main');
    await waitFor(() => expect(text(graphStatus())).toContain('データベースに接続できません'));
    expect(stageChildren()).toEqual(['canvas', 'legend-toggle', 'state']);

    const summary = queryLegendToggle()?.querySelector('summary');
    expect(summary).not.toBeNull();
    const retry = within(graphPane()).getByRole('button', { name: 'もう一度読み込む' });
    // Tab の順は（tabindex の正の値を使っていないので）DOM の順。summary の後に「もう一度読み込む」が来る
    expect(summary!.compareDocumentPosition(retry) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // 2つの間に Tab で止まるものが無い（図の見方のカードの中は凡例の文だけ）
    const focusable = Array.from(
      graphPane().querySelectorAll<HTMLElement>(
        'summary, button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((el) => !el.hasAttribute('disabled'));
    const i = focusable.indexOf(summary as HTMLElement);
    expect(i).toBeGreaterThanOrEqual(0);
    expect(focusable[i + 1]).toBe(retry);
  });
});

describe('PC: 「図の見方」の折りたたみは無く、状態の文はキャンバスの次（mobile.md §4.2 の PC の行）', () => {
  beforeEach(() => stubMatchMedia(true));

  it('.graph-stage の子は キャンバス → .graph-state の順で、details.graph-legend-toggle は無い', async () => {
    installLoggedInWithGroups();
    await openMain();
    expect(queryLegendToggle()).toBeNull();
    expect(stageChildren()).toEqual(['canvas', 'state']);
  });
});
