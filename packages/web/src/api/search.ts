// 相手を探す API（GET /search。spec/openapi.yaml 0.5.0・ADR 0011）
import type { SearchResult } from '@scb/shared';
import { apiGet } from './client';

export function fetchSearch(params: URLSearchParams): Promise<SearchResult> {
  const query = params.toString();
  return apiGet<SearchResult>(query === '' ? '/search' : `/search?${query}`);
}
