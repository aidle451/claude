// 「仲間を誘う」の開閉と一覧の読み込みの部品のテスト（PG-4-25・peer-group.md §4.2・§4.4）。
// 総合レビュー C2 要修正1 (c): 作った後の誘える人の一覧の読み直しは、MainScreen.loadPeers（一度読めたら読まない）と
// InvitePanel.toggle（一覧が無い・失敗の時だけ読む）の二重の守りになっている。画面全体のテストでは MainScreen 側の守りが残る限り
// InvitePanel 側を外しても気付けないので、この部品だけを描いて InvitePanel 側の守りを確かめる。
// MainScreen 側の守りは App.group-create.test.tsx の「2つ目を作った直後も GET /peers は増えない」が確かめる
import type { PeerSummary } from '@scb/shared';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InvitePanel } from './InvitePanel';
import { PEERS, summary } from '../test/fixtures';
import { type LoadState, LOADING } from '../load-state';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const GROUP = { id: 'bbbbbbbb-0000-4000-8000-000000000009', members: [summary('self')] };
const OK: LoadState<PeerSummary[]> = { kind: 'ok', data: PEERS.peers as PeerSummary[] };
const ERROR: LoadState<PeerSummary[]> = {
  kind: 'error',
  state: 'db-error',
  message: 'データベースに接続できません',
  code: 'DB_UNAVAILABLE',
};

function details(): HTMLDetailsElement {
  const d = document.querySelector<HTMLDetailsElement>('details.invite');
  if (!d) throw new Error('details.invite がありません');
  return d;
}

/** 閉じた「仲間を誘う」を開く（jsdom の <details> の開閉の知らせは自分で送る） */
async function openDetails() {
  await act(async () => {
    details().open = true;
    details().dispatchEvent(new Event('toggle'));
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
}

function renderPanel(peers: LoadState<PeerSummary[]> | null) {
  const onLoadPeers = vi.fn();
  render(<InvitePanel group={GROUP} initialOpen={false} peers={peers} onLoadPeers={onLoadPeers} onInvite={vi.fn()} />);
  return onLoadPeers;
}

describe('「仲間を誘う」を開いた時に一覧を読むかどうか（InvitePanel 側の守り。PG-4-25・peer-group.md §4.2）', () => {
  it('PG-4: 一覧が読めている時に開いても、一覧の読み込み（onLoadPeers）を呼ばない（一度読めたら持ち続ける）（PG-4-25）', async () => {
    const onLoadPeers = renderPanel(OK);
    await openDetails();
    expect(onLoadPeers).not.toHaveBeenCalled();
  });

  it('PG-4: 一覧を読み込み中の時に開いても、もう一度は呼ばない（要求を重ねない）（PG-4-25）', async () => {
    const onLoadPeers = renderPanel(LOADING);
    await openDetails();
    expect(onLoadPeers).not.toHaveBeenCalled();
  });

  it('PG-4: 一覧をまだ読んでいない時に開くと、一覧の読み込みを呼ぶ（PG-4-25）', async () => {
    const onLoadPeers = renderPanel(null);
    await openDetails();
    expect(onLoadPeers).toHaveBeenCalled();
  });

  it('PG-4: 一覧の読み込みに失敗していた時に開くと、読み直す（peer-group.md §4.4）（PG-4-25）', async () => {
    const onLoadPeers = renderPanel(ERROR);
    await openDetails();
    expect(onLoadPeers).toHaveBeenCalled();
  });
});
