// 相手を探す（GET /search。ADR 0011、docs/design/network.md §12）
// 問い合わせは定数回で、1つのトランザクションにはまとめない（§12.5 の一貫性。次に探せば直る）。何も書き込まない。
// (1) の後の読み出しは互いに依存しないので、終わりを待たずに並べて出す（§12.5 の出し方。T7-8-04）
import { ERROR_CODE, type SearchResult } from '@scb/shared';
import { MAX_HOP } from '../domain/hop-rules';
import type { SearchInput } from '../domain/search-input';
import { searchCandidates } from '../domain/search';
import { AppError } from '../errors';
import type { DbAccess } from '../repo/guard';
import { countExistingInterfaces } from '../repo/interfaces';
import {
  allGroupInterfaces,
  allGroups,
  allMemberships,
  allPeerInterfaces,
  allPeerProfiles,
  connectedGroupIdsOf,
  hopsFrom,
  pendingGroupRequestsOfPeer,
  pendingInvitationsTo,
  pendingPeerRequestsOf,
} from '../repo/search';
import { settleInOrder } from '../settle-in-order';

export async function searchForPeer(access: DbAccess, meId: string, input: SearchInput): Promise<SearchResult> {
  const q = access.use();
  // (1) 存在しないインターフェースの id は入力の誤り（400）。指定がある時だけ確かめる
  if (input.interfaceIds.length > 0) {
    const found = await countExistingInterfaces(q, input.interfaceIds);
    if (found !== input.interfaceIds.length) {
      throw new AppError(400, ERROR_CODE.VALIDATION_ERROR);
    }
  }
  const [
    peers,
    peerInterfaces,
    hops,
    pendingPeerRequests,
    groups,
    groupInterfaces,
    memberships,
    connectedGroupIds,
    pendingGroupRequests,
    pendingInvitations,
  ] = await settleInOrder([
    () => allPeerProfiles(q),
    () => allPeerInterfaces(q),
    () => hopsFrom(q, meId, MAX_HOP),
    () => pendingPeerRequestsOf(q, meId),
    () => allGroups(q),
    () => allGroupInterfaces(q),
    () => allMemberships(q),
    () => connectedGroupIdsOf(q, meId),
    () => pendingGroupRequestsOfPeer(q, meId),
    () => pendingInvitationsTo(q, meId),
  ] as const);
  return searchCandidates(
    {
      meId,
      peers,
      peerInterfaces,
      hops,
      pendingPeerRequests,
      groups,
      groupInterfaces,
      memberships,
      connectedGroupIds,
      pendingGroupRequests,
      pendingInvitations,
    },
    input,
  );
}
