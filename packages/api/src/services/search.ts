// 相手を探す（GET /search。ADR 0011、docs/design/network.md §12）
// 問い合わせは定数回で、1つのトランザクションにはまとめない（§12.5 の一貫性。次に探せば直る）。何も書き込まない
import { ERROR_CODE, type SearchResult } from '@scb/shared';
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
import { MAX_HOP } from './peer-detail';

export async function searchForPeer(access: DbAccess, meId: string, input: SearchInput): Promise<SearchResult> {
  const q = access.use();
  // (1) 存在しないインターフェースの id は入力の誤り（400）。指定がある時だけ確かめる
  if (input.interfaceIds.length > 0) {
    const found = await countExistingInterfaces(q, input.interfaceIds);
    if (found !== input.interfaceIds.length) {
      throw new AppError(400, ERROR_CODE.VALIDATION_ERROR);
    }
  }
  return searchCandidates(
    {
      meId,
      peers: await allPeerProfiles(q),
      peerInterfaces: await allPeerInterfaces(q),
      hops: await hopsFrom(q, meId, MAX_HOP),
      pendingPeerRequests: await pendingPeerRequestsOf(q, meId),
      groups: await allGroups(q),
      groupInterfaces: await allGroupInterfaces(q),
      memberships: await allMemberships(q),
      connectedGroupIds: await connectedGroupIdsOf(q, meId),
      pendingGroupRequests: await pendingGroupRequestsOfPeer(q, meId),
      pendingInvitations: await pendingInvitationsTo(q, meId),
    },
    input,
  );
}
