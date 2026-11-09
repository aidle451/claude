// 申請・承認などの成功の後の口（graph.md §9.8 の T4-1。B1）。
// 成功の後に呼ぶもの（図の静かな取り直し・探し直し・件数の取り直し）をこの1か所で組み立て、
// 詳細（PeerDetailView・GroupDetailView）とお知らせ（NoticesView）に同じ口を渡す（呼び忘れを防ぐ。search.md §9）
import type { Me } from '@scb/shared';
import { useCallback } from 'react';
import { fetchMe } from '../api/session';
import type { ApiGuard } from './api-guard';
import type { GroupConnectProps } from './GroupDetailView';
import type { PeerConnectProps } from './PeerDetailView';
import type { SelectionDetail } from './useSelectionDetail';

type Options = {
  guard: ApiGuard;
  detail: Pick<SelectionDetail, 'patchPeerDetail' | 'patchGroupDetail' | 'refreshPeerDetail' | 'refreshGroupDetail'>;
  /** 件数の要求を1つ始める（戻り値の関数は、その要求がまだ最新の時だけ件数の表示を変える） */
  beginCount: () => (count: number) => void;
  /** 図を静かに取り直す（脈打ちは取り直しの後に決める。graph-style.md §15.1） */
  refreshNetwork: () => void;
  /** 探した結果があれば探し直す（search.md §5） */
  refreshSearch: () => void;
  onOpenGroup: (group: { id: string; name: string }) => void;
};

export type DetailConnect = {
  /** つながり・接続・参加ができた（図を静かに取り直す） */
  onConnected: () => void;
  /** 自分（ピア）との関係が変わった、または 409・404 で失敗した（探し直す。search.md §5） */
  onRelationChanged: () => void;
  /** 件数を GET /me で取り直す（手元で数え直さない。失敗しても何も出さない） */
  refreshCount: () => void;
  peerConnect: (id: string) => PeerConnectProps;
  groupConnect: (id: string) => GroupConnectProps;
};

export function useDetailConnect({
  guard,
  detail,
  beginCount,
  refreshNetwork,
  refreshSearch,
  onOpenGroup,
}: Options): DetailConnect {
  const refreshCount = useCallback(() => {
    const setCount = beginCount();
    guard<Me>(fetchMe()).then(
      (fresh) => setCount(fresh.unreadNotificationCount),
      () => {},
    );
  }, [guard, beginCount]);

  const common = {
    guard,
    onConnected: refreshNetwork,
    onRelationChanged: refreshSearch,
    refreshCount,
  };

  return {
    onConnected: refreshNetwork,
    onRelationChanged: refreshSearch,
    refreshCount,
    peerConnect: (id) => ({
      ...common,
      patch: (fn) => detail.patchPeerDetail(id, fn),
      refresh: () => detail.refreshPeerDetail(id),
    }),
    groupConnect: (id) => ({
      ...common,
      patch: (fn) => detail.patchGroupDetail(id, fn),
      refresh: () => detail.refreshGroupDetail(id),
      onOpenGroup,
    }),
  };
}
