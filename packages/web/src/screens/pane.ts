// 詳細のペインに出す表示の切り替え（detail-pane.md §0・§8）。
// 選んだもの（ピア・ピアグループ）は図の選択と同じ1つの状態で持ち、作る・お知らせの表示にしても外さない
import type { PeerDetail, PeerGroupDetail } from '@scb/shared';
import type { LoadState } from '../load-state';

export type Selection = { kind: 'peer' | 'group'; id: string; name: string };

/** selection = 選んだものの詳細（選んでいなければ「何も選んでいない」） */
export type PaneView = 'selection' | 'create' | 'notifications';

/** 選んだものの詳細。at は応答が届いた時刻（日付の「今年」の判定に使う） */
export type DetailState =
  | { kind: 'peer'; id: string; load: LoadState<PeerDetail> }
  | { kind: 'group'; id: string; load: LoadState<PeerGroupDetail>; justCreated: boolean; at: Date };

/** ペインの見出しの文言（同じ1つの見出しの要素で文言だけを替える） */
export function paneTitle(view: PaneView, detail: DetailState | null): string {
  if (view === 'create') return 'ピアグループを作る';
  if (view === 'notifications') return 'お知らせ';
  return detail?.kind === 'group' ? 'ピアグループの詳細' : '詳細';
}

/** 何も選んでいない時の案内。図にピアグループがいる時だけ、一覧の名前に合わせて文を替える（detail-pane.md §5） */
export function emptySelectionText(groupsInGraph: boolean): string {
  return groupsInGraph
    ? '図の円・角の丸い四角か、「図の人とピアグループを一覧で選ぶ」から選ぶと、ここに詳しい情報が出ます。'
    : '図の円か、「図の人を一覧で選ぶ」から人を選ぶと、ここに詳しい情報が出ます。';
}
