// ピアグループの API（POST /peer-groups、GET /peer-groups/{id}、POST /peer-groups/{id}/invitations、
// POST /group-invitations/{id}/accept・/decline）と、インターフェースの一覧（GET /interfaces）
import { apiGet, apiPost } from './client';
import type {
  CreateGroupInvitationRequest,
  CreatePeerGroupRequest,
  GroupInvitation,
  InterfaceCatalog,
  PeerGroupDetail,
} from '@scb/shared';

export function fetchInterfaces(): Promise<InterfaceCatalog> {
  return apiGet<InterfaceCatalog>('/interfaces');
}

export function createPeerGroup(body: CreatePeerGroupRequest): Promise<PeerGroupDetail> {
  return apiPost<PeerGroupDetail>('/peer-groups', body);
}

export function fetchPeerGroup(id: string): Promise<PeerGroupDetail> {
  return apiGet<PeerGroupDetail>(`/peer-groups/${encodeURIComponent(id)}`);
}

export function inviteToGroup(groupId: string, peerId: string): Promise<GroupInvitation> {
  const body: CreateGroupInvitationRequest = { peerId };
  return apiPost<GroupInvitation>(`/peer-groups/${encodeURIComponent(groupId)}/invitations`, body);
}

/** 誘いへの返事。本文は送らない（API は本文を読まない） */
export function respondToInvitation(invitationId: string, answer: 'accept' | 'decline'): Promise<GroupInvitation> {
  return apiPost<GroupInvitation>(`/group-invitations/${encodeURIComponent(invitationId)}/${answer}`, undefined);
}
