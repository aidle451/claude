// 選んだものの詳細の見せ方を、詳細の状態から決める純関数（detail-pane.md §5・peer-group.md §3.8、graph.md §2.4）。
// MainScreen は並べてつなぐだけにするため、状態から表示の値を作る計算をここへ分けた（T6-1）
import type { Network } from '@scb/shared';
import { RETRY_HINT, isGroupNotFound, isPeerNotFound } from '../load-state';
import type { PaneStatus } from './DetailPane';
import { groupShownMessage } from './GroupDetailView';
import type { DetailState } from './pane';
import { peerShownMessage } from './PeerDetailView';

const MISSING_PEER_HINT = 'この人は見つかりませんでした。ほかの人を選んでください。';
const MISSING_GROUP_HINT = 'このピアグループは見つかりませんでした。ほかを選んでください。';

/** 選んだものの詳細の読み込み・エラーの状態表示（detail-pane.md §5・peer-group.md §3.8） */
export function detailStatus(detail: DetailState | null): PaneStatus {
  if (detail === null || detail.load.kind === 'ok') return { state: 'idle' };
  if (detail.load.kind === 'loading') return { state: 'checking', message: '詳細を読み込み中…' };
  const missing = detail.kind === 'peer' ? isPeerNotFound(detail.load) : isGroupNotFound(detail.load);
  const hint = missing ? (detail.kind === 'peer' ? MISSING_PEER_HINT : MISSING_GROUP_HINT) : RETRY_HINT;
  return { state: detail.load.state, message: detail.load.message, hint };
}

/** 「もう一度読み込む」を出すか（見つからなかった時は読み直しても同じなので出さない） */
export function canRetry(detail: DetailState | null): boolean {
  if (detail === null || detail.load.kind !== 'error') return false;
  return detail.kind === 'peer' ? !isPeerNotFound(detail.load) : !isGroupNotFound(detail.load);
}

/** 詳細を出した時の読み上げ文（成功の時だけ） */
export function detailAnnounce(detail: DetailState | null, selfId: string): string {
  if (detail === null || detail.load.kind !== 'ok') return '';
  return detail.kind === 'peer'
    ? peerShownMessage(detail.load.data, selfId)
    : groupShownMessage(detail.load.data, detail.justCreated);
}

/**
 * 選んだものが今の図にいるか。図が無い・静かな取り直しの間・選んでいない時は「分からない」（null。graph.md §2.4）
 */
export function inGraphOf(network: Network | null, refreshing: boolean, detail: DetailState | null): boolean | null {
  const judged = network !== null && !refreshing ? network : null;
  if (judged === null || detail === null) return null;
  return detail.kind === 'peer'
    ? judged.nodes.some((n) => n.id === detail.id)
    : judged.groups.some((g) => g.id === detail.id);
}
