// 詳細シートの Esc と日本語の入力（Sprint 5 サイクル1 のコードレビューの提案「変換の途中の Esc でシートが閉じる」）
// 画面仕様: docs/design/ui/mobile.md §5.5（シートの中で Esc → 閉じる）
// 変換の途中の Esc は変換をやめる操作なので、シートは閉じない（ブラウザによっては key が Escape・isComposing が true で届く）
import { act, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubMatchMedia } from './test/fake-api';
import { ID, installLoggedInWithGroups } from './test/fixtures';
import { created, latestCy, resetCreated } from './test/cy-registry';
import { findDetailName, openMain } from './test/screen';
import { isSheetOpen, waitForSheet } from './test/mobile-screen';

vi.mock('./graph/createCy', async () => {
  const m = await import('./test/cy-registry');
  return { createCy: await m.loadFakeCreateCy() };
});

beforeEach(() => {
  resetCreated();
  stubMatchMedia(false);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function openSatoSheet() {
  installLoggedInWithGroups();
  await openMain();
  await waitFor(() => expect(created.length > 0 && latestCy().$id(ID.sato).length === 1).toBe(true));
  act(() => {
    latestCy().$id(ID.sato).emit('tap');
  });
  await findDetailName('sato');
  await waitForSheet(true);
}

describe('詳細シートの Esc と変換の途中（mobile.md §5.5）', () => {
  it('変換の途中の Esc（isComposing が true）ではシートを閉じない。変換が終わった後の Esc では閉じる', async () => {
    await openSatoSheet();
    const title = document.getElementById('detail-title')!;
    title.focus();
    fireEvent.keyDown(title, { key: 'Escape', isComposing: true });
    expect(isSheetOpen()).toBe(true);
    fireEvent.keyDown(title, { key: 'Escape' });
    await waitForSheet(false);
  });
});
