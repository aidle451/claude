import type { HealthResponse } from '@scb/shared';
import { apiGet } from './client';

/** API と DB の接続状態を確かめる（GET /api/v1/health） */
export function fetchHealth(): Promise<HealthResponse> {
  return apiGet<HealthResponse>('/health');
}
