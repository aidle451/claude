// ログイン画面の絞り込み（login.md §2.3）。全角・半角、空白の有無、大文字・小文字の違いを無視して部分一致で比べる
import type { PeerSummary } from '@scb/shared';

export function normalizeForFilter(s: string): string {
  // NFKC で全角英数字・半角カナをそろえ、空白（全角の空白は NFKC で半角になる）を取り除く
  return s.normalize('NFKC').replace(/\s+/g, '').toLowerCase();
}

export function matchesPeerFilter(peer: Pick<PeerSummary, 'name' | 'affiliation'>, query: string): boolean {
  const q = normalizeForFilter(query);
  if (q === '') return true;
  return normalizeForFilter(peer.name).includes(q) || normalizeForFilter(peer.affiliation).includes(q);
}

/** 応答の順（サブネット → 名前 → id）を保ったまま、サブネットごとにまとめる（画面で並べ替えない） */
export function groupBySubnet<T extends Pick<PeerSummary, 'subnet'>>(
  peers: readonly T[],
): { subnet: string; peers: T[] }[] {
  const groups: { subnet: string; peers: T[] }[] = [];
  for (const p of peers) {
    const last = groups.at(-1);
    const group = last?.subnet === p.subnet ? last : groups.find((g) => g.subnet === p.subnet);
    if (group) group.peers.push(p);
    else groups.push({ subnet: p.subnet, peers: [p] });
  }
  return groups;
}
