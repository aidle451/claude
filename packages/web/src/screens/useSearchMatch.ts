// 探した候補を図の印（黄色の輪）と凡例の数へ写す（graph-style.md §12.3、graph.md §9.6）。
// 図の見せ方（同心円・ネットワーク）に関わらず同じ印を使うので、図の部品の外で1か所にまとめる（T6-1）
import type { Network, SearchResult } from '@scb/shared';
import { useMemo } from 'react';
import { matchCountsIn } from '../search/view';
import { type MatchSets, NO_MATCH } from './GraphCanvas';

export type SearchMatch = {
  match: MatchSets;
  /** 図の中の候補の人の数とグループの数（探していない・図が無い時は null） */
  matchCounts: { peers: number; groups: number } | null;
};

export function useSearchMatch(result: SearchResult | null, network: Network | null, selfId: string): SearchMatch {
  // 自分は除く（S2-2-24）。結果が替わった時だけ作り直し、図の印を付け直す
  const match: MatchSets = useMemo(() => {
    if (result === null) return NO_MATCH;
    const peers = result.peers.map((p) => p.id).filter((id) => id !== selfId);
    const groups = result.groups.map((g) => g.id);
    return { peerIds: new Set(peers), groupIds: new Set(groups), order: [...peers, ...groups] };
  }, [result, selfId]);
  const matchCounts = result !== null && network !== null ? matchCountsIn(result, network, selfId) : null;
  return { match, matchCounts };
}
