// 相手を探す計算（絞り込み・似ている度・並べ替え・50件で切る。docs/design/network.md §12.1〜§12.3・§12.5）
// DB を使わない純関数にして、問い合わせの結果だけから決まるようにする（テストしやすくするため）
import type {
  PendingGroupRequestToMe,
  PendingInvitation,
  PendingRequestToMe,
  SearchGroupCandidate,
  SearchPeerCandidate,
  SearchResult,
} from '@scb/shared';
import type { SearchInput } from './search-input';
import { compareCodePoints, matchesAllWords, normalizeForSearch } from './search-text';
import { similarity } from './similarity';

/** それぞれの一覧で返す最大の件数（総数は切る前の数） */
export const SEARCH_LIMIT = 50;

export type SearchPeerRow = {
  id: string;
  name: string;
  affiliation: string;
  area: string;
  bio: string;
  subnet: string;
};

export type SearchGroupRow = { id: string; name: string; purpose: string };

/** 持ち主（ピア・ピアグループ）のインターフェース1件 */
export type SearchInterfaceRow = { ownerId: string; interfaceId: string; name: string };

export type SearchMembershipRow = { group: string; peer: string };

/** 探す計算の入力（問い合わせの結果。network.md §12.5 の (2)〜(10)。サブネットのグループはメンバーの組から判定する） */
export type SearchData = {
  meId: string;
  peers: readonly SearchPeerRow[];
  peerInterfaces: readonly SearchInterfaceRow[];
  /** 自分からのホップ数（上限まで。届かない人は入れない） */
  hops: ReadonlyMap<string, number>;
  /** 相手の id → 自分との返事待ちのピアどうしの申請 */
  pendingPeerRequests: ReadonlyMap<string, PendingRequestToMe>;
  groups: readonly SearchGroupRow[];
  groupInterfaces: readonly SearchInterfaceRow[];
  /** 全グループのメンバーの組（作った人を含む） */
  memberships: readonly SearchMembershipRow[];
  /** 自分（ピア）と接続しているグループの id */
  connectedGroupIds: ReadonlySet<string>;
  /** グループの id → 自分との返事待ちの接続の申請 */
  pendingGroupRequests: ReadonlyMap<string, PendingGroupRequestToMe>;
  /** グループの id → 自分あての返事待ちの誘い */
  pendingInvitations: ReadonlyMap<string, PendingInvitation>;
};

type Owned = { ids: Set<string>; names: string[] };

/** 持ち主ごとにインターフェースの id の集合と、正規化した名前（キーワードの項目）を作る */
function ownedBy(rows: readonly SearchInterfaceRow[]): Map<string, Owned> {
  const out = new Map<string, Owned>();
  for (const row of rows) {
    let entry = out.get(row.ownerId);
    if (entry === undefined) {
      entry = { ids: new Set(), names: [] };
      out.set(row.ownerId, entry);
    }
    entry.ids.add(row.interfaceId);
    entry.names.push(normalizeForSearch(row.name));
  }
  return out;
}

const NO_INTERFACES: Owned = { ids: new Set(), names: [] };

/** 指定のインターフェースのうち1つ以上を持つか（指定なしは条件なしで true） */
function hasAnyInterface(input: SearchInput, owned: Owned): boolean {
  return input.interfaceIds.length === 0 || input.interfaceIds.some((id) => owned.ids.has(id));
}

/** ホップ数の並びの鍵（null＝届かない・上限より遠い人は最後） */
function hopKey(hop: number | null): number {
  return hop === null ? Number.POSITIVE_INFINITY : hop;
}

function comparePeers(x: SearchPeerCandidate, y: SearchPeerCandidate): number {
  return (
    y.similarity - x.similarity ||
    hopKey(x.hop) - hopKey(y.hop) ||
    compareCodePoints(x.name, y.name) ||
    compareCodePoints(x.id, y.id)
  );
}

function compareGroups(x: SearchGroupCandidate, y: SearchGroupCandidate): number {
  return (
    y.similarity - x.similarity ||
    y.memberCount - x.memberCount ||
    compareCodePoints(x.name, y.name) ||
    compareCodePoints(x.id, y.id)
  );
}

function peerCandidates(data: SearchData, input: SearchInput, mine: Owned, owned: Map<string, Owned>) {
  const out: SearchPeerCandidate[] = [];
  for (const peer of data.peers) {
    const hop = data.hops.get(peer.id) ?? null;
    // 自分（0）と直接つながっている人（1）は除く。ピアグループとの関係は見ない（§12.1）
    if (peer.id === data.meId || hop === 0 || hop === 1) {
      continue;
    }
    if (input.subnet !== undefined && peer.subnet !== input.subnet) {
      continue;
    }
    const theirs = owned.get(peer.id) ?? NO_INTERFACES;
    if (!hasAnyInterface(input, theirs)) {
      continue;
    }
    const fields = [peer.name, peer.affiliation, peer.area, peer.bio].map(normalizeForSearch).concat(theirs.names);
    if (!matchesAllWords(input.words, fields)) {
      continue;
    }
    out.push({
      id: peer.id,
      name: peer.name,
      affiliation: peer.affiliation,
      subnet: peer.subnet,
      similarity: similarity(mine.ids, theirs.ids),
      hop,
      pendingRequest: data.pendingPeerRequests.get(peer.id) ?? null,
    });
  }
  return out.sort(comparePeers);
}

function groupCandidates(data: SearchData, input: SearchInput, mine: Owned) {
  const owned = ownedBy(data.groupInterfaces);
  const subnetOf = new Map(data.peers.map((p) => [p.id, p.subnet]));
  const memberCount = new Map<string, number>();
  const myGroups = new Set<string>();
  const subnetGroups = new Set<string>();
  for (const row of data.memberships) {
    memberCount.set(row.group, (memberCount.get(row.group) ?? 0) + 1);
    if (row.peer === data.meId) {
      myGroups.add(row.group);
    }
    // サブネットはグループに持たせず、メンバーの所属を絞り込みに使うだけ（§12.1.1。ADR 0011 決定 12）
    if (input.subnet !== undefined && subnetOf.get(row.peer) === input.subnet) {
      subnetGroups.add(row.group);
    }
  }
  const out: SearchGroupCandidate[] = [];
  for (const group of data.groups) {
    // 自分がメンバーのグループと、自分と接続しているグループは除く（§12.1.1）
    if (myGroups.has(group.id) || data.connectedGroupIds.has(group.id)) {
      continue;
    }
    if (input.subnet !== undefined && !subnetGroups.has(group.id)) {
      continue;
    }
    const theirs = owned.get(group.id) ?? NO_INTERFACES;
    if (!hasAnyInterface(input, theirs)) {
      continue;
    }
    const fields = [group.name, group.purpose].map(normalizeForSearch).concat(theirs.names);
    if (!matchesAllWords(input.words, fields)) {
      continue;
    }
    out.push({
      id: group.id,
      name: group.name,
      purpose: group.purpose,
      memberCount: memberCount.get(group.id) ?? 0,
      similarity: similarity(mine.ids, theirs.ids),
      pendingRequest: data.pendingGroupRequests.get(group.id) ?? null,
      pendingInvitation: data.pendingInvitations.get(group.id) ?? null,
    });
  }
  return out.sort(compareGroups);
}

/** 探した結果を組み立てる。それぞれ並べた先頭から最大 50 件と、切る前の総数 */
export function searchCandidates(data: SearchData, input: SearchInput): SearchResult {
  const peerOwned = ownedBy(data.peerInterfaces);
  const mine = peerOwned.get(data.meId) ?? NO_INTERFACES;
  const peers = peerCandidates(data, input, mine, peerOwned);
  const groups = groupCandidates(data, input, mine);
  return {
    peers: peers.slice(0, SEARCH_LIMIT),
    peerTotal: peers.length,
    groups: groups.slice(0, SEARCH_LIMIT),
    groupTotal: groups.length,
  };
}
