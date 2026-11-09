// 相手を探す（GET /search。Sprint 4 の S2-1）の共通型のテスト。openapi 0.5.0 の新しいスキーマを index から使えること
// 型の別名は既存の書き方（スキーマと同じ名前）にそろえる（テスト設計の報告に記載）
import { describe, expect, expectTypeOf, it } from 'vitest';
import type {
  PendingGroupRequestToMe,
  SearchGroupCandidate,
  SearchPeerCandidate,
  SearchResult,
  components,
  operations,
} from './index';

type Schemas = components['schemas'];

describe('@scb/shared の探す型（S2-1）', () => {
  it('S2-1: SearchResult・SearchPeerCandidate・SearchGroupCandidate・PendingGroupRequestToMe が openapi のスキーマと同じ型（S2-1-01・S2-1-10）', () => {
    expectTypeOf<SearchResult>().toEqualTypeOf<Schemas['SearchResult']>();
    expectTypeOf<SearchPeerCandidate>().toEqualTypeOf<Schemas['SearchPeerCandidate']>();
    expectTypeOf<SearchGroupCandidate>().toEqualTypeOf<Schemas['SearchGroupCandidate']>();
    expectTypeOf<PendingGroupRequestToMe>().toEqualTypeOf<Schemas['PendingGroupRequestToMe']>();
    expect(true).toBe(true);
  });

  it('S2-1: searchCandidates の 200 の応答が SearchResult、項目は peers・peerTotal・groups・groupTotal（S2-1-01）', () => {
    type Ok = operations['searchCandidates']['responses'][200]['content']['application/json'];
    expectTypeOf<Ok>().toEqualTypeOf<SearchResult>();
    expectTypeOf<keyof SearchResult>().toEqualTypeOf<'peers' | 'peerTotal' | 'groups' | 'groupTotal'>();
    expectTypeOf<SearchGroupCandidate['pendingRequest']>().toEqualTypeOf<PendingGroupRequestToMe | null>();
    expect(true).toBe(true);
  });
});
