// スマホの「図の見方」と図の状態の文の重なり（Sprint 5 サイクル1 のコードレビュー 要修正1 の回帰のテスト）
// 画面仕様: docs/design/ui/mobile.md §4.2（置き場所・DOM の順・Tab の順・状態の文との重なり）・§11、graph.md §2.3
// 決定: docs/sprints/reports/sprint-5-C1-ui-legend.md
// Sprint 6: 図の見方・図の表示の切り替え・状態の文は、キャンバスの上に重ねる帯（.graph-overlay）の中にこの順で並ぶ（graph.md §11.2・§11.6、mobile.md §16.3）。
// .graph-stage の子は キャンバス → 帯 になり、Tab の順は 図の見方 → 図の表示（1回だけ止まる）→ もう一度読み込む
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
import { viewRadio, viewSwitch } from './test/graph-view-screen';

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

/** 子の要素の、見分けるための名前の並び */
function childNames(parent: Element): string[] {
  return Array.from(parent.children).map((el) => {
    if (el.matches('details.graph-legend-toggle')) return 'legend-toggle';
    if (el.matches('.graph-view-switch[role="radiogroup"]')) return 'view-switch';
    if (el.classList.contains('graph-state')) return 'state';
    if (el.classList.contains('graph-overlay')) return 'overlay';
    if (el.querySelector('.graph-canvas') !== null || el.classList.contains('graph-canvas')) return 'canvas';
    return el.className;
  });
}

/** .graph-stage の子の並び */
function stageChildren(): string[] {
  const stage = graphPane().querySelector('.graph-stage');
  expect(stage).not.toBeNull();
  return childNames(stage!);
}

/** 重ねる帯（.graph-overlay）の子の並び（graph.md §11.2） */
function overlayChildren(): string[] {
  const overlay = graphPane().querySelector('.graph-stage > .graph-overlay');
  expect(overlay, '.graph-stage の直下の .graph-overlay').not.toBeNull();
  return childNames(overlay!);
}

/**
 * グラフのペインの Tab で止まる所を文書の順に並べる（tabindex の正の値は使っていないので DOM の順）。
 * 同じ name のラジオはまとめて1つ（選ばれている方。ブラウザの標準）と数える
 */
function tabStops(): HTMLElement[] {
  const all = Array.from(
    graphPane().querySelectorAll<HTMLElement>(
      'summary, button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
    ),
  ).filter((el) => !el.hasAttribute('disabled'));
  const seenRadio = new Set<string>();
  const stops: HTMLElement[] = [];
  for (const el of all) {
    if (el instanceof HTMLInputElement && el.type === 'radio') {
      if (seenRadio.has(el.name)) continue;
      seenRadio.add(el.name);
      const group = all.filter(
        (r): r is HTMLInputElement => r instanceof HTMLInputElement && r.type === 'radio' && r.name === el.name,
      );
      stops.push(group.find((r) => r.checked) ?? group[0]);
      continue;
    }
    stops.push(el);
  }
  return stops;
}

describe('スマホ: DOM の順は キャンバス → 帯（図の見方 → 図の表示 → 状態の文）（mobile.md §4.2・§16.3、graph.md §11.2）', () => {
  beforeEach(() => stubMatchMedia(false));

  it('図を読めた時、.graph-stage の子は キャンバス → .graph-overlay で、帯の子は details.graph-legend-toggle → 図の表示 → .graph-state の順', async () => {
    installLoggedInWithGroups();
    await openMain();
    expect(stageChildren()).toEqual(['canvas', 'overlay']);
    expect(overlayChildren()).toEqual(['legend-toggle', 'view-switch', 'state']);
  });

  it('図のエラー（503）の時も同じ順で、「図の見方」は隠れない。Tab の順は「図の見方」の summary → 図の表示（選ばれている方に1回）→ 「もう一度読み込む」（ほかに押せるものが無い）', async () => {
    const api = installLoggedInWithGroups();
    api.on(PATH.network('self'), () => ERR.dbUnavailable());
    render(createElement(App));
    await waitForScreen('main');
    await waitFor(() => expect(text(graphStatus())).toContain('データベースに接続できません'));
    expect(stageChildren()).toEqual(['canvas', 'overlay']);
    expect(overlayChildren()).toEqual(['legend-toggle', 'view-switch', 'state']);

    const summary = queryLegendToggle()?.querySelector('summary');
    expect(summary).not.toBeNull();
    const retry = within(graphPane()).getByRole('button', { name: 'もう一度読み込む' });
    // Tab の順は（tabindex の正の値を使っていないので）DOM の順。summary の後に「もう一度読み込む」が来る
    expect(summary!.compareDocumentPosition(retry) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // 間に Tab で止まるのは図の表示の切り替え（選ばれている「同心円」）だけ（図の見方のカードの中は凡例の文だけ。graph.md §11.6）
    const stops = tabStops();
    const i = stops.indexOf(summary as HTMLElement);
    expect(i).toBeGreaterThanOrEqual(0);
    expect(viewSwitch().contains(stops[i + 1])).toBe(true);
    expect(stops[i + 1]).toBe(viewRadio('同心円'));
    expect(stops[i + 2]).toBe(retry);
  });
});

describe('PC: 「図の見方」の折りたたみは無く、帯の中は 図の表示 → 状態の文（mobile.md §4.2 の PC の行、graph.md §11.2）', () => {
  beforeEach(() => stubMatchMedia(true));

  it('.graph-stage の子は キャンバス → .graph-overlay で、帯の子は 図の表示 → .graph-state の順。details.graph-legend-toggle は無い', async () => {
    installLoggedInWithGroups();
    await openMain();
    expect(queryLegendToggle()).toBeNull();
    expect(stageChildren()).toEqual(['canvas', 'overlay']);
    expect(overlayChildren()).toEqual(['view-switch', 'state']);
  });
});
