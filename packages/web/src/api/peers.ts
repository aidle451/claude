// ピアの API（GET /peers、GET /peers/{id}、GET /peers/{id}/network）
import type { Network, PeerDetail, PeerList } from '@scb/shared';
import { apiGet } from './client';

/** グラフは常に3次まで取る（graph.md。リングは3周目まで固定で描くため） */
export const GRAPH_DEPTH = 3;

export function fetchPeers(): Promise<PeerList> {
  return apiGet<PeerList>('/peers');
}

export function fetchPeerDetail(id: string): Promise<PeerDetail> {
  return apiGet<PeerDetail>(`/peers/${encodeURIComponent(id)}`);
}

export function fetchNetwork(centerId: string): Promise<Network> {
  return apiGet<Network>(`/peers/${encodeURIComponent(centerId)}/network?depth=${GRAPH_DEPTH}`);
}
