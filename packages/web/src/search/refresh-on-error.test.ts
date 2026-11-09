// 自分の操作が失敗した時に探し直すかの判定の表（Sprint 4 サイクル3。総合レビュー C2 P-9）
// 仕様: ADR 0011 決定 13 のサイクル2 設計 追記、docs/design/ui/search.md §5・§9
//   - 409・404 は探し直す（エラーコードを問わない。状態の番号だけで決める）
//   - 400・401・403・413・5xx・通信の失敗・ApiClientError でない例外は探し直さない
import { describe, expect, it } from 'vitest';
import { API_UNREACHABLE, ApiClientError } from '../api/client';
import { shouldRefreshSearchAfterError } from './refresh-on-error';

describe('shouldRefreshSearchAfterError（S2-1-25 (8)・(4)(c)）', () => {
  const TRUE_CASES: [number, string][] = [
    [409, 'REQUEST_NOT_PENDING'],
    [409, 'ALREADY_CONNECTED'],
    [409, 'REQUEST_ALREADY_PENDING'],
    [409, 'PENDING_REQUEST_WITH_GROUP'],
    [409, 'CONNECT_OWN_GROUP'],
    [409, 'INVITATION_NOT_PENDING'],
    [404, 'REQUEST_NOT_FOUND'],
    [404, 'PEER_NOT_FOUND'],
  ];
  for (const [status, code] of TRUE_CASES) {
    it(`S2-1: ${status} ${code} は探し直す（true）`, () => {
      expect(shouldRefreshSearchAfterError(new ApiClientError(status, code, '文'))).toBe(true);
    });
  }

  const FALSE_CASES: [number, string][] = [
    [400, 'VALIDATION_ERROR'],
    [401, 'UNAUTHENTICATED'],
    [403, 'FORBIDDEN'],
    [413, 'PAYLOAD_TOO_LARGE'],
    [500, 'INTERNAL_ERROR'],
    [503, 'DB_UNAVAILABLE'],
    // 通信の失敗・打ち切り（状態 0）と、本文が JSON でない 5xx（client.ts の unreachable）
    [0, API_UNREACHABLE],
    [502, API_UNREACHABLE],
  ];
  for (const [status, code] of FALSE_CASES) {
    it(`S2-1: ${status} ${code} は探し直さない（false）`, () => {
      expect(shouldRefreshSearchAfterError(new ApiClientError(status, code, '文'))).toBe(false);
    });
  }

  const NOT_API_ERRORS: [string, unknown][] = [
    ['Error', new Error('失敗')],
    ['TypeError', new TypeError('通信の失敗')],
    ['status を持つ普通のオブジェクト（409）', { status: 409, code: 'REQUEST_NOT_PENDING', message: '文' }],
    ['status を持つ普通のオブジェクト（404）', { status: 404 }],
    ['文字列', '409'],
    ['undefined', undefined],
    ['null', null],
  ];
  for (const [label, err] of NOT_API_ERRORS) {
    it(`S2-1: ApiClientError でない例外（${label}）は探し直さない（false）`, () => {
      expect(shouldRefreshSearchAfterError(err)).toBe(false);
    });
  }
});
