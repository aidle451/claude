// 未読の件数の取り直し（notifications.md §8.5。FB2-4-20）。メイン画面の間、30秒ごとに1回取り直す。
// - 応答を待ってから次の30秒を数える（前の取り直しの応答を待っている間は重ねない）
// - 文書が隠れている間は呼ばない。見える状態に戻ったらすぐ1回呼び、そこから30秒ごと
// - お知らせの一覧を出している時は、その表示の口（poll）が GET /notifications で比べる。ほかの時は GET /me
// - 失敗しても何も出さない（401 は guard がログイン画面へ戻し、この部品ごと外れて止まる）
import type { Me } from '@scb/shared';
import { type RefObject, useEffect, useRef } from 'react';
import { fetchMe } from '../api/session';
import type { ApiGuard } from '../screens/api-guard';

/** 取り直しの間隔（ADR 0009「Sprint 3 設計 追記」(B) 6 の値） */
export const UNREAD_POLL_MS = 30_000;

type Options = {
  guard: ApiGuard;
  /** 件数の要求を1つ始める（後から始めた要求の応答だけを件数の表示に使う。notifications.md §7） */
  beginCount: () => (count: number) => void;
  /** お知らせの一覧を出している時の取り直し。一覧を出していなければ false を返す */
  pollRef: RefObject<(() => Promise<boolean>) | null>;
};

export function useUnreadPolling({ guard, beginCount, pollRef }: Options): void {
  // 最新の関数を ref から読む（時計を作り直さずに済ませる）
  const latest = useRef({ guard, beginCount });
  useEffect(() => {
    latest.current = { guard, beginCount };
  });

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let inFlight = false;
    let stopped = false;

    const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';

    const schedule = () => {
      if (stopped || hidden()) return;
      timer = setTimeout(() => void tick(), UNREAD_POLL_MS);
    };

    const pollMe = async () => {
      const setCount = latest.current.beginCount();
      try {
        const me = await latest.current.guard<Me>(fetchMe());
        if (!stopped) setCount(me.unreadNotificationCount);
      } catch {
        // 件数の表示は前の値のまま。エラーは出さない
      }
    };

    const tick = async () => {
      timer = null;
      if (stopped || inFlight || hidden()) return;
      inFlight = true;
      try {
        const handled = (await pollRef.current?.()) ?? false;
        if (!handled && !stopped) await pollMe();
      } finally {
        inFlight = false;
      }
      schedule();
    };

    const onVisibility = () => {
      if (hidden()) {
        if (timer !== null) clearTimeout(timer);
        timer = null;
        return;
      }
      // 見える状態に戻ったらすぐ1回。応答待ちの間は重ねない（応答の後に次の30秒を数える）
      if (timer !== null) clearTimeout(timer);
      timer = null;
      if (!inFlight) void tick();
    };

    schedule();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stopped = true;
      if (timer !== null) clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [pollRef]);
}
