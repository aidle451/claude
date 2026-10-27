// 人の一覧の絞り込みの状態（login.md §2.3・§3.3、peer-group.md §4.2）。ログイン画面と「仲間を誘う」で同じ規則にする
import type { PeerSummary } from '@scb/shared';
import { useEffect, useMemo, useState } from 'react';
import { matchesPeerFilter } from '../login/filter';

/** 件数の読み上げは入力が止まってから更新する（1文字ごとに読み上げない。login.md §3.3） */
export const COUNT_ANNOUNCE_DELAY_MS = 500;

export type PeerFilterState<T> = {
  filter: string;
  setFilter: (value: string) => void;
  /** 今の入力で絞り込んだ人（応答の順のまま） */
  matched: T[];
  /** 読み上げる件数（入力が止まってから更新する） */
  announcedCount: number;
};

export function usePeerFilter<T extends Pick<PeerSummary, 'name' | 'affiliation'>>(
  list: readonly T[],
): PeerFilterState<T> {
  const [filter, setFilter] = useState('');
  const [announcedFilter, setAnnouncedFilter] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setAnnouncedFilter(filter), COUNT_ANNOUNCE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [filter]);

  const matched = useMemo(() => list.filter((p) => matchesPeerFilter(p, filter)), [list, filter]);
  const announcedCount = useMemo(
    () => list.filter((p) => matchesPeerFilter(p, announcedFilter)).length,
    [list, announcedFilter],
  );
  return { filter, setFilter, matched, announcedCount };
}
