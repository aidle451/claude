// 「作れたか確かめる」の判定の純関数のテスト。受入条件 PG-2-22（Sprint 2 サイクル2）
// 仕様: docs/design/ui/peer-group.md §2.6.2「作れていたかの判定」・§6
//   network.groups のうち、name が送った名前と同じで、memberCount が 1 で、memberships に（そのグループ, 自分）があるもの が
//   1つ以上あれば「作れていた」
// 関数の名前と引数は画面仕様の例に合わせ、置き場所はテストで仮に決めた（報告に記載）:
//   findCreatedGroup(network, sentName, myId) — peer-group/created-check.ts から書き出す（コードレビュー C2 提案2 で form.ts から移した）。sentName は前後の空白を除いた送った名前。
//   戻り値は「作れていた」かどうかが真偽で分かる値（true／見つけたグループ のどちらでもよいので、テストは真偽で比べる）
import type { Network } from '@scb/shared';
import { describe, expect, it } from 'vitest';
import { findCreatedGroup } from './created-check';

const ME = '11111111-0000-4000-8000-000000000001';
const OTHER = '11111111-0000-4000-8000-000000000002';
const G1 = 'aaaaaaaa-0000-4000-8000-000000000001';
const G2 = 'aaaaaaaa-0000-4000-8000-000000000002';

type Group = Network['groups'][number];
type Membership = Network['memberships'][number];

function group(id: string, name: string, memberCount: number): Group {
  // degree は 0.4.0 で必須（PG-7。判定には使わない）
  return { id, name, memberCount, degree: 0, interfaces: [{ category: 'thought', name: '地域を元気にしたい' }] };
}

function line(groupId: string, peer: string): Membership {
  return { group: groupId, peer, strength: 0.5 };
}

function network(groups: Group[], memberships: Membership[]): Network {
  return {
    center: { id: ME, name: '山田 太郎' },
    depth: 3,
    nodes: [
      { id: ME, name: '山田 太郎', hop: 0, degree: 1, interfaces: [] },
      { id: OTHER, name: '鈴木 一郎', hop: 1, degree: 1, interfaces: [] },
    ],
    edges: [],
    groups,
    memberships,
  } as unknown as Network;
}

function found(net: Network, name = '新しい会'): boolean {
  return Boolean(findCreatedGroup(net, name, ME));
}

describe('findCreatedGroup（peer-group.md §2.6.2。PG-2-22）', () => {
  it('PG-2: 名前が同じ・memberCount 1・自分との線 → 作れていた（PG-2-22）', () => {
    expect(found(network([group(G1, '新しい会', 1)], [line(G1, ME)]))).toBe(true);
  });

  it('PG-2: グループが無い → 作れていない（PG-2-22）', () => {
    expect(found(network([], []))).toBe(false);
  });

  it('PG-2: 同じ名前でも memberCount 2 以上（前からある・ほかの人が加わった）→ 数えない（PG-2-22）', () => {
    expect(found(network([group(G1, '新しい会', 2)], [line(G1, ME), line(G1, OTHER)]))).toBe(false);
  });

  it('PG-2: 同じ名前・memberCount 1 でも、線がほかの人とだけ（ほかの人が同じ名前で作った）→ 数えない（PG-2-22）', () => {
    expect(found(network([group(G1, '新しい会', 1)], [line(G1, OTHER)]))).toBe(false);
  });

  it('PG-2: memberCount 1・自分との線があっても、名前が違う（前方一致・空白の違いも違う名前）→ 数えない（PG-2-22）', () => {
    for (const other of ['新しい会2', '新しい', '新しい会 ', ' 新しい会', '新しい　会']) {
      expect(found(network([group(G1, other, 1)], [line(G1, ME)])), other).toBe(false);
    }
  });

  it('PG-2: 自分との線が別のグループのもの（グループ G2 の線）→ 数えない（グループと線の組で見る）（PG-2-22）', () => {
    expect(found(network([group(G1, '新しい会', 1), group(G2, '別の会', 1)], [line(G2, ME), line(G1, OTHER)]))).toBe(
      false,
    );
  });

  it('PG-2: 同じ名前のグループが複数あり、そのうち1つが条件に合う → 作れていた（PG-2-22）', () => {
    expect(
      found(
        network([group(G1, '新しい会', 3), group(G2, '新しい会', 1)], [line(G1, ME), line(G1, OTHER), line(G2, ME)]),
      ),
    ).toBe(true);
  });

  it('PG-2: 自分の id を引数で見る（同じ図で、自分を別の人にすると結果が変わる）（PG-2-22）', () => {
    const net = network([group(G1, '新しい会', 1)], [line(G1, OTHER)]);
    expect(Boolean(findCreatedGroup(net, '新しい会', OTHER))).toBe(true);
    expect(Boolean(findCreatedGroup(net, '新しい会', ME))).toBe(false);
  });
});
