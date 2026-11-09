// 相手を探す計算（searchCandidates）の純関数のテスト（docs/design/network.md §12.1〜§12.3・§12.5。ADR 0011）
// コードレビュー api C1 提案2・3: 同点の並びがコードポイント順であること、サブネットはちょうど同じ値で比べること
import { describe, expect, it } from 'vitest';
import { type SearchData, type SearchPeerRow, searchCandidates } from './search';
import type { SearchInput } from './search-input';

const ME = 'me';
const HALF_STOP = '\uFF61';
const SURROGATE_CHAR = String.fromCodePoint(0x2000b);

function peer(id: string, name: string, subnet = 's1'): SearchPeerRow {
  return { id, name, affiliation: '', area: '', bio: '', subnet };
}

function data(over: Partial<SearchData>): SearchData {
  return {
    meId: ME,
    peers: [peer(ME, '自分')],
    peerInterfaces: [],
    hops: new Map([[ME, 0]]),
    pendingPeerRequests: new Map(),
    groups: [],
    groupInterfaces: [],
    memberships: [],
    connectedGroupIds: new Set(),
    pendingGroupRequests: new Map(),
    pendingInvitations: new Map(),
    ...over,
  };
}

const NO_CONDITION: SearchInput = { words: [], interfaceIds: [], subnet: undefined };

describe('同点の並び（S2-1-02・S2-1-17）', () => {
  it('S2-1: 似ている度・ホップ数が同じピアは name のコードポイント順（U+FF61 → U+2000B。UTF-16 の < とは逆）', () => {
    // 入れる順は期待と逆にし、入れた順のままでは通らないようにする
    const d = data({
      peers: [peer(ME, '自分'), peer('p1', SURROGATE_CHAR), peer('p2', HALF_STOP)],
    });
    const res = searchCandidates(d, NO_CONDITION);
    expect(res.peers.map((p) => p.name)).toEqual([HALF_STOP, SURROGATE_CHAR]);
    expect(res.peers.map((p) => p.hop)).toEqual([null, null]);
  });

  it('S2-1: 似ている度・人数が同じグループは name のコードポイント順（U+FF61 → U+2000B）', () => {
    const d = data({
      peers: [peer(ME, '自分'), peer('m1', 'メンバー1'), peer('m2', 'メンバー2')],
      groups: [
        { id: 'g1', name: SURROGATE_CHAR, purpose: '' },
        { id: 'g2', name: HALF_STOP, purpose: '' },
      ],
      memberships: [
        { group: 'g1', peer: 'm1' },
        { group: 'g2', peer: 'm2' },
      ],
    });
    const res = searchCandidates(d, NO_CONDITION);
    expect(res.groups.map((x) => x.name)).toEqual([HALF_STOP, SURROGATE_CHAR]);
  });
});

describe('サブネットはちょうど同じ値で比べる（S2-1-07・S2-1-16）', () => {
  // 所属が s1・前に空白のある s1・大文字の S1・全角の ｓ１ の4人と、それぞれだけがメンバーのグループ
  const subnets = ['s1', ' s1', 'S1', '\uFF53\uFF11'];
  const d = data({
    peers: [peer(ME, '自分'), ...subnets.map((s, i) => peer(`p${i}`, `ピア${i}`, s))],
    groups: subnets.map((_, i) => ({ id: `g${i}`, name: `グループ${i}`, purpose: '' })),
    memberships: subnets.map((_, i) => ({ group: `g${i}`, peer: `p${i}` })),
  });

  it('S2-1: 指定した値と所属がちょうど同じピア・グループだけが出る（前後の空白の除去・NFKC・大文字小文字の同一視をしない）', () => {
    subnets.forEach((s, i) => {
      const res = searchCandidates(d, { ...NO_CONDITION, subnet: s });
      expect(
        res.peers.map((p) => p.id),
        `subnet=${JSON.stringify(s)}`,
      ).toEqual([`p${i}`]);
      expect(
        res.groups.map((x) => x.id),
        `subnet=${JSON.stringify(s)}`,
      ).toEqual([`g${i}`]);
      expect(res.peerTotal).toBe(1);
      expect(res.groupTotal).toBe(1);
    });
  });
});
