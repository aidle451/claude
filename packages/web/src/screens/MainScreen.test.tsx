// メイン画面の中心の保持のテスト（コードレビュー C1 の提案・総合レビュー C1「MainScreen の中心の保持」）。受入条件 S1-4-10・S1-4-11
// 失敗シナリオ: 401 をつなぐ包み（guard）が描画のたびに作り直されると、最初の要求の effect が走り直し、
// 見出しは「中心: 佐藤 花子さん」のまま図と人数だけが自分の図に戻って食い違う。guard が変わっても、中心と図は最後に選んだ中心のまま
// また、応答待ちの間に guard が作り直されても、その要求を取り消さない（取り消すと読み込み中のまま止まる。テスト設計レビュー C2 の要修正）
import { cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MainScreen, type ApiGuard } from './MainScreen';
import { deferred, json, stubMatchMedia } from '../test/fake-api';
import { DETAIL, ME, NAME, NETWORK_SATO, PATH, installLoggedIn } from '../test/fixtures';
import { latestCy, personNodes, resetCreated } from '../test/cy-registry';
import {
  centerTitle,
  detailPane,
  detailStatus,
  findDetailName,
  graphPane,
  selectFromList,
  text,
  waitForCenter,
} from '../test/screen';

vi.mock('../graph/createCy', async () => {
  const m = await import('../test/cy-registry');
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

/** そのまま通す guard（呼ぶたびに別の関数を作る） */
function makeGuard(): ApiGuard {
  return <T,>(request: Promise<T>) => request;
}

function summaryTitle(): string {
  return text(graphPane().querySelector('.graph-summary__title'));
}

async function waitShortly() {
  await new Promise((r) => setTimeout(r, 30));
}

describe('MainScreen の中心の保持（S1-4-10・S1-4-11）', () => {
  it('S1-4: 中心を 佐藤 花子 にした後に guard が作り直されても、見出し・人数・図は 佐藤 花子 中心のまま、自分の network を呼び直さない（S1-4-10）', async () => {
    const api = installLoggedIn();
    const view = render(<MainScreen me={ME} guard={makeGuard()} />);
    await waitForCenter('self');
    await waitFor(() => expect(api.callsOf(PATH.network('self'))).toHaveLength(1));

    await selectFromList('sato');
    await findDetailName('sato');
    fireEvent.click(await within(detailPane()).findByRole('button', { name: 'この人のつながりを見る' }));
    await waitForCenter('sato');
    await waitFor(() => expect(summaryTitle()).toBe(`${NAME.sato}さんから見た人数`));

    // 同じ me で、guard だけが別の関数になって描画し直される
    view.rerender(<MainScreen me={ME} guard={makeGuard()} />);
    await waitShortly();

    expect(api.callsOf(PATH.network('self'))).toHaveLength(1);
    expect(text(document.getElementById('graph-center-title'))).toBe(centerTitle('sato'));
    expect(summaryTitle()).toBe(`${NAME.sato}さんから見た人数`);
    expect(
      personNodes(latestCy())
        .map((n) => n.id())
        .sort(),
    ).toEqual(NETWORK_SATO.nodes.map((n) => n.id).sort());
  });

  it('S1-4: guard が作り直されても、選んでいる人と詳細は消えない（S1-4-14）', async () => {
    installLoggedIn();
    const view = render(<MainScreen me={ME} guard={makeGuard()} />);
    await waitForCenter('self');
    await selectFromList('sato');
    await findDetailName('sato');
    view.rerender(<MainScreen me={ME} guard={makeGuard()} />);
    await waitShortly();
    expect(await findDetailName('sato')).toBeTruthy();
    // Sprint 3 の読み替え: 注目の説明（.graph-selection__hint）を除いた所で比べる（graph.md §8.6）
    const line = graphPane().querySelector('.graph-selection')!.cloneNode(true) as HTMLElement;
    line.querySelectorAll('.graph-selection__hint').forEach((h) => h.remove());
    expect(text(line)).toBe(`${NAME.sato}さんを選んでいます`);
  });

  it('S1-4: 自分を中心に戻す操作は guard の作り直しの後も使え、自分の network を呼んで中心が戻る（S1-4-11）', async () => {
    const api = installLoggedIn();
    const view = render(<MainScreen me={ME} guard={makeGuard()} />);
    await waitForCenter('self');
    await selectFromList('sato');
    await findDetailName('sato');
    fireEvent.click(await within(detailPane()).findByRole('button', { name: 'この人のつながりを見る' }));
    await waitForCenter('sato');
    view.rerender(<MainScreen me={ME} guard={makeGuard()} />);
    await waitShortly();
    fireEvent.click(within(graphPane()).getByRole('button', { name: '自分を中心に戻す' }));
    await waitForCenter('self');
    await waitFor(() => expect(summaryTitle()).toBe('あなたから見た人数'));
    expect(api.callsOf(PATH.network('self')).length).toBeGreaterThanOrEqual(2);
  });

  // テスト設計レビュー C2 の要修正: 応答が返り終わってから作り直すだけでは、
  // 「ref の印で2回目以降の要求だけ省き、片付け（要求の取り消し）は同じ effect に残す」誤った直し方でも成功してしまう。
  // 応答待ちの間に guard が作り直されても、その要求の応答を捨てない（読み込み中のまま止まらない）ことを確かめる
  it('S1-4: 中心の切り替えの network の応答待ちの間に guard が作り直されても、応答が返ると 佐藤 花子 中心の図と人数になり、読み込み中のまま止まらない（S1-4-10）', async () => {
    const api = installLoggedIn();
    const pending = deferred();
    api.on(PATH.network('sato'), () => pending.promise);
    const view = render(<MainScreen me={ME} guard={makeGuard()} />);
    await waitForCenter('self');
    await waitFor(() => expect(summaryTitle()).toBe('あなたから見た人数'));

    await selectFromList('sato');
    await findDetailName('sato');
    fireEvent.click(await within(detailPane()).findByRole('button', { name: 'この人のつながりを見る' }));
    await waitForCenter('sato');
    await waitFor(() => expect(api.callsOf(PATH.network('sato'))).toHaveLength(1));
    // 応答待ち（読み込み中）
    expect(text(graphPane())).toContain('人数を読み込み中…');

    // 応答待ちの間に、guard だけが別の関数になって描画し直される
    view.rerender(<MainScreen me={ME} guard={makeGuard()} />);
    await waitShortly();
    pending.resolve(json(200, NETWORK_SATO));

    // 見出しの文言は中心から決まるので、読み込みの終わりは「人数を読み込み中…」が消えることと図の人で待つ
    // （応答が捨てられる誤った直し方では、どちらも 1 秒待っても変わらず失敗する）
    await waitFor(() => expect(text(graphPane())).not.toContain('人数を読み込み中…'));
    await waitFor(() =>
      expect(
        personNodes(latestCy())
          .map((n) => n.id())
          .sort(),
      ).toEqual(NETWORK_SATO.nodes.map((n) => n.id).sort()),
    );
    expect(text(graphPane())).not.toContain('つながりを読み込み中…');
    expect(summaryTitle()).toBe(`${NAME.sato}さんから見た人数`);
    expect(text(document.getElementById('graph-center-title'))).toBe(centerTitle('sato'));
    // 作り直しで自分の network を呼び直さない
    expect(api.callsOf(PATH.network('self'))).toHaveLength(1);
  });

  it('S1-4: 詳細の応答待ちの間に guard が作り直されても、応答が返ると詳細が出て、詳細の読み込み中のまま止まらない（S1-4-14）', async () => {
    const api = installLoggedIn();
    const pending = deferred();
    api.on(PATH.detail('sato'), () => pending.promise);
    const view = render(<MainScreen me={ME} guard={makeGuard()} />);
    await waitForCenter('self');
    await waitFor(() => expect(summaryTitle()).toBe('あなたから見た人数'));

    await selectFromList('sato');
    await waitFor(() => expect(api.callsOf(PATH.detail('sato'))).toHaveLength(1));
    // 応答待ち（詳細の読み込み中）
    expect(text(detailStatus())).toContain('詳細を読み込み中…');

    view.rerender(<MainScreen me={ME} guard={makeGuard()} />);
    await waitShortly();
    pending.resolve(json(200, DETAIL.sato));

    expect(await findDetailName('sato')).toBeTruthy();
    expect(text(detailPane())).not.toContain('詳細を読み込み中…');
    // 作り直しで詳細を取り直したり、自分の network を呼び直したりしない
    expect(api.callsOf(PATH.detail('sato'))).toHaveLength(1);
    expect(api.callsOf(PATH.network('self'))).toHaveLength(1);
  });
});
