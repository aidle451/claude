// つながりの申請・接続の申請の API（POST /connection-requests と /{id}/accept・/decline・/cancel、
// POST /group-connection-requests と /{id}/approve・/reject・/cancel）
import type {
  ConnectionRequest,
  CreateConnectionRequestRequest,
  CreateGroupConnectionRequestRequest,
  GroupConnectionRequest,
} from '@scb/shared';
import { apiPost } from './client';

export function createConnectionRequest(toPeerId: string, message: string): Promise<ConnectionRequest> {
  const body: CreateConnectionRequestRequest = { toPeerId, message };
  return apiPost<ConnectionRequest>('/connection-requests', body);
}

/** ピアどうしの申請への返事・取り消し。本文は送らない */
export function respondToConnectionRequest(
  id: string,
  action: 'accept' | 'decline' | 'cancel',
): Promise<ConnectionRequest> {
  return apiPost<ConnectionRequest>(`/connection-requests/${encodeURIComponent(id)}/${action}`, undefined);
}

export function createGroupConnectionRequest(
  body: CreateGroupConnectionRequestRequest,
): Promise<GroupConnectionRequest> {
  return apiPost<GroupConnectionRequest>('/group-connection-requests', body);
}

/** 接続の申請への賛否・取り消し。本文は送らない */
export function respondToGroupConnectionRequest(
  id: string,
  action: 'approve' | 'reject' | 'cancel',
): Promise<GroupConnectionRequest> {
  return apiPost<GroupConnectionRequest>(`/group-connection-requests/${encodeURIComponent(id)}/${action}`, undefined);
}
