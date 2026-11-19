// 未読のお知らせの件数の表示（notifications.md §3.3・§7・§8.5）。
// 件数を返す要求（一覧・既読・GET /me・30秒ごとの取り直し）のうち、後から始めたものの応答だけをヘッダーへ渡す。
// MainScreen から分けた（T6-1）。要求の順番の数え方をこの1か所に閉じ込めるため
import { type RefObject, useCallback, useEffect, useRef } from 'react';
import { useRequestTracker } from '../hooks/useRequestTracker';
import { useUnreadPolling } from '../hooks/useUnreadPolling';
import type { ApiGuard } from './api-guard';
import type { NoticesPoll } from './NoticesView';

export type UnreadCount = {
  /** 件数の要求を1つ始める。戻り値の関数は、その要求がまだ最新の時だけ件数の表示を変える */
  beginCount: () => (count: number) => void;
  /** お知らせの一覧を出している時の30秒ごとの取り直しの口（NoticesView が差し込む） */
  pollRef: RefObject<NoticesPoll | null>;
};

export function useUnreadCount(guard: ApiGuard, onUnreadChange?: (count: number) => void): UnreadCount {
  const countRequests = useRequestTracker();
  const pollRef = useRef<NoticesPoll | null>(null);

  useEffect(() => () => countRequests.cancel(), [countRequests]);

  const beginCount = useCallback(() => {
    const isCurrent = countRequests.start();
    return (count: number) => {
      if (isCurrent()) onUnreadChange?.(count);
    };
  }, [countRequests, onUnreadChange]);

  // 30秒ごとに件数を取り直す（notifications.md §8.5。FB2-4-20）
  useUnreadPolling({ guard, beginCount, pollRef });

  return { beginCount, pollRef };
}
