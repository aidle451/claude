// シードデータ（buildSeedData）の内容のテスト。DB 不要の純関数テスト
// 受入条件 S0-4-06〜14, 19, 24, 26（data-model §4）
//
// 前提とする形（実装計画 Task 5 / data-model §4.1。未記載の項目はこのテストで固定する）:
//   SeedInterface = { id: string; category: 'thought' | 'skill' | 'activity'; name: string }
//   SeedPeer = { id: string; name: string; subnet: string; interfaces: string[] /* インターフェースの名前 */; ...所属など }
//   connections: [ピア名, ピア名][]、pendingRequests: { from: ピア名; to: ピア名; message }[]
import { beforeAll, describe, expect, it } from 'vitest';
import { buildSeedData, type SeedData } from './seed-data';

const YAMADA = '山田 太郎';
const SATO = '佐藤 花子';
const SUBNETS = ['熊本ヴォルターズ', '日本の自治体', 'IT', 'パブリック', 'トライアル'];
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

let data: SeedData;

beforeAll(() => {
  data = buildSeedData();
});

/** 向きを無視した組のキー */
function pairKey(x: string, y: string): string {
  return [x, y].sort().join('\u0000');
}

/** ピア名 → 隣接するピア名の集合 */
function adjacency(d: SeedData): Map<string, Set<string>> {
  const adj = new Map<string, Set<string>>();
  for (const p of d.peers) adj.set(p.name, new Set());
  for (const [x, y] of d.connections) {
    adj.get(x)?.add(y);
    adj.get(y)?.add(x);
  }
  return adj;
}

/** 幅優先探索で start からの最短ホップ数を返す（到達できないピアは含まない） */
function hopsFrom(d: SeedData, start: string): Map<string, number> {
  const adj = adjacency(d);
  const dist = new Map<string, number>([[start, 0]]);
  const queue = [start];
  while (queue.length > 0) {
    const cur = queue.shift() as string;
    for (const next of adj.get(cur) ?? []) {
      if (!dist.has(next)) {
        dist.set(next, (dist.get(cur) as number) + 1);
        queue.push(next);
      }
    }
  }
  return dist;
}

function peerByName(d: SeedData, name: string) {
  const peer = d.peers.find((p) => p.name === name);
  if (!peer) throw new Error(`${name} が存在しません`);
  return peer;
}

function isConnected(d: SeedData, x: string, y: string): boolean {
  const pk = pairKey(x, y);
  return d.connections.some(([p, q]) => pairKey(p, q) === pk);
}

describe('buildSeedData: 規模', () => {
  it('S0-4: ピア50人、インターフェース30個（thought / skill / activity 各10）（S0-4-06）', () => {
    expect(data.peers).toHaveLength(50);
    expect(data.interfaces).toHaveLength(30);
    const byCategory = { thought: 0, skill: 0, activity: 0 } as Record<string, number>;
    for (const t of data.interfaces) byCategory[t.category] = (byCategory[t.category] ?? 0) + 1;
    expect(byCategory).toEqual({ thought: 10, skill: 10, activity: 10 });
  });

  it('S0-4: 全ピアのインターフェース数が3以上6以下で、同じピアにインターフェースの重複がない（S0-4-07）', () => {
    for (const p of data.peers) {
      expect(p.interfaces.length, `${p.name} のインターフェース数`).toBeGreaterThanOrEqual(3);
      expect(p.interfaces.length, `${p.name} のインターフェース数`).toBeLessThanOrEqual(6);
      expect(new Set(p.interfaces).size, `${p.name} のインターフェースが重複している`).toBe(p.interfaces.length);
    }
  });

  it('S0-4: subnets はちょうど5つの固定値で、全ピアの subnet がそのいずれか、各サブネットのピアが5人以上（S0-4-08）', () => {
    expect(data.subnets).toHaveLength(5);
    expect([...data.subnets].sort()).toEqual([...SUBNETS].sort());
    const counts = new Map<string, number>();
    for (const p of data.peers) {
      expect(SUBNETS, `${p.name} の subnet`).toContain(p.subnet);
      counts.set(p.subnet, (counts.get(p.subnet) ?? 0) + 1);
    }
    for (const s of SUBNETS) {
      expect(counts.get(s) ?? 0, `${s} のピア数`).toBeGreaterThanOrEqual(5);
    }
  });
});

describe('buildSeedData: つながり', () => {
  it('S0-4: つながりが60本以上で、自己ループがなく、向きを無視して同じ組の重複がない（S0-4-09）', () => {
    expect(data.connections.length).toBeGreaterThanOrEqual(60);
    const keys = new Set<string>();
    for (const [x, y] of data.connections) {
      expect(x, '自己ループ').not.toBe(y);
      const pk = pairKey(x, y);
      expect(keys.has(pk), `重複: ${x} - ${y}`).toBe(false);
      keys.add(pk);
    }
  });

  it('S0-4: サブネットが異なる2人のつながりが5本以上（S0-4-10）', () => {
    const subnetOf = new Map(data.peers.map((p) => [p.name, p.subnet]));
    const cross = data.connections.filter(([x, y]) => subnetOf.get(x) !== subnetOf.get(y));
    expect(cross.length).toBeGreaterThanOrEqual(5);
  });

  it('S0-4: つながっている2人のインターフェースの Jaccard 係数が 0.5 以上のつながりと 0.2 以下のつながりがそれぞれ1本以上（S0-4-24）', () => {
    const ifacesOf = new Map(data.peers.map((p) => [p.name, new Set(p.interfaces)]));
    const scores = data.connections.map(([x, y]) => {
      const tx = ifacesOf.get(x) ?? new Set<string>();
      const ty = ifacesOf.get(y) ?? new Set<string>();
      const common = [...tx].filter((t) => ty.has(t)).length;
      const union = new Set([...tx, ...ty]).size;
      return union === 0 ? 0 : common / union;
    });
    expect(scores.filter((s) => s >= 0.5).length, '0.5 以上のつながり').toBeGreaterThanOrEqual(1);
    expect(scores.filter((s) => s <= 0.2).length, '0.2 以下のつながり').toBeGreaterThanOrEqual(1);
  });
});

describe('buildSeedData: デモの固定条件', () => {
  it('S0-4: 山田 太郎 が存在し、宛先が山田 太郎の pending 申請がちょうど3件。送り手3人は互いに異なり、山田 太郎とつながっていない（S0-4-11）', () => {
    peerByName(data, YAMADA);
    const toYamada = data.pendingRequests.filter((r) => r.to === YAMADA);
    expect(toYamada).toHaveLength(3);
    const senders = toYamada.map((r) => r.from);
    expect(new Set(senders).size).toBe(3);
    for (const s of senders) {
      expect(s, '自分宛の申請').not.toBe(YAMADA);
      expect(isConnected(data, s, YAMADA), `${s} は山田 太郎とつながっている`).toBe(false);
    }
  });

  it('S0-4: つながりをたどって山田 太郎から3ホップ以内のピア（本人を除く）が20人以上（S0-4-12）', () => {
    const dist = hopsFrom(data, YAMADA);
    const within3 = [...dist.entries()].filter(([name, d]) => name !== YAMADA && d >= 1 && d <= 3);
    expect(within3.length).toBeGreaterThanOrEqual(20);
  });

  it('S0-4: 佐藤 花子 は山田 太郎と未接続・最短ちょうど2ホップ・共通インターフェース2つ以上で、2人の間にどちら向きの申請もない（S0-4-19）', () => {
    const yamada = peerByName(data, YAMADA);
    const sato = peerByName(data, SATO);
    expect(isConnected(data, YAMADA, SATO)).toBe(false);
    expect(hopsFrom(data, YAMADA).get(SATO)).toBe(2);
    const common = yamada.interfaces.filter((t) => sato.interfaces.includes(t));
    expect(common.length).toBeGreaterThanOrEqual(2);
    const between = data.pendingRequests.filter((r) => pairKey(r.from, r.to) === pairKey(YAMADA, SATO));
    expect(between).toEqual([]);
  });
});

describe('buildSeedData: 決定性・id・整合', () => {
  it('S0-4: 2回呼ぶと深い比較で等しい（ピア・インターフェースの id を含む）（S0-4-13）', () => {
    expect(buildSeedData()).toEqual(buildSeedData());
    expect(buildSeedData()).toEqual(data);
  });

  it('S0-4: ピア50人とインターフェース30個の id がすべて小文字・ハイフン付きの uuid 正規形で、80個すべて異なる（S0-4-26）', () => {
    const ids = [...data.peers.map((p) => p.id), ...data.interfaces.map((t) => t.id)];
    expect(ids).toHaveLength(80);
    for (const id of ids) {
      expect(id).toMatch(UUID_V4);
    }
    expect(new Set(ids).size).toBe(80);
  });

  it('S0-4: ピア名が全員異なり、インターフェース名が30個すべて異なる（種別をまたいでも重複しない）（S0-4-14）', () => {
    expect(new Set(data.peers.map((p) => p.name)).size).toBe(data.peers.length);
    expect(new Set(data.interfaces.map((t) => t.name)).size).toBe(30);
  });

  it('S0-4: つながり・申請・ピアのインターフェースが参照する名前・インターフェースがすべて存在する（S0-4-14）', () => {
    const peerNames = new Set(data.peers.map((p) => p.name));
    const ifaceNames = new Set(data.interfaces.map((t) => t.name));
    for (const [x, y] of data.connections) {
      expect(peerNames.has(x), `つながりのピア ${x}`).toBe(true);
      expect(peerNames.has(y), `つながりのピア ${y}`).toBe(true);
    }
    for (const r of data.pendingRequests) {
      expect(peerNames.has(r.from), `申請の送り手 ${r.from}`).toBe(true);
      expect(peerNames.has(r.to), `申請の受け手 ${r.to}`).toBe(true);
      expect(typeof r.message).toBe('string');
    }
    for (const p of data.peers) {
      for (const t of p.interfaces) {
        expect(ifaceNames.has(t), `${p.name} のインターフェース ${t}`).toBe(true);
      }
    }
  });

  it('S0-4: pending 申請は自分宛でなく、同じ2人の間に（向きを問わず）2件以上ない（DB の制約を満たす）（S0-4-14）', () => {
    const keys = new Set<string>();
    for (const r of data.pendingRequests) {
      expect(r.from).not.toBe(r.to);
      const pk = pairKey(r.from, r.to);
      expect(keys.has(pk), `重複: ${r.from} - ${r.to}`).toBe(false);
      keys.add(pk);
    }
  });

  it('S0-4: ピアの name・subnet とインターフェースの name は空文字でない（DB の制約を満たす）（S0-4-14）', () => {
    for (const p of data.peers) {
      expect(p.name.trim()).not.toBe('');
      expect(p.subnet.trim()).not.toBe('');
    }
    for (const t of data.interfaces) {
      expect(t.name.trim()).not.toBe('');
    }
  });
});

// ---- Sprint 2: ピアグループと誘い（T2-1-01。data-model §4.1・§4.2・§4.5）----
// 前提とする形（data-model §4.1 は「型の細部は developer が決めてよい」。テストではこの形に固定する。報告に記載）:
//   SeedPeerGroup       = { id: string; name: string; purpose: string; createdBy: string /* ピア名 */;
//                           members: string[] /* ピア名。加わった順で、先頭が作った人 */; interfaces: string[] /* インターフェースの名前 */ }
//   SeedGroupInvitation = { group: string /* グループ名 */; from: string; to: string /* ピア名 */; status: 'pending' | 'declined' }
//   SeedData に peerGroups: SeedPeerGroup[]・groupInvitations: SeedGroupInvitation[] を足す
type SeedGroupShape = {
  id: string;
  name: string;
  purpose: string;
  createdBy: string;
  members: string[];
  interfaces: string[];
};
type SeedInvitationShape = { group: string; from: string; to: string; status: string };

function groupsOf(d: SeedData): SeedGroupShape[] {
  return (d as unknown as { peerGroups: SeedGroupShape[] }).peerGroups;
}

function invitationsOf(d: SeedData): SeedInvitationShape[] {
  return (d as unknown as { groupInvitations: SeedInvitationShape[] }).groupInvitations;
}

const GROUP_NAMES = ['子どもの居場所づくり', '防災テックの会', '試合の日をもっと楽しく', 'まちの実証実験ラボ'];

describe('buildSeedData: ピアグループ（T2-1-01）', () => {
  it('T2-1: peerGroups が4件で、名前が data-model §4.5 の表のとおり（表の順）（T2-1-01）', () => {
    expect(groupsOf(data).map((g) => g.name)).toEqual(GROUP_NAMES);
  });

  it('T2-1: 各グループのインターフェースは3〜5件で重複が無く、全部 interfaces にある名前（T2-1-01）', () => {
    const names = new Set(data.interfaces.map((t) => t.name));
    for (const g of groupsOf(data)) {
      expect(g.interfaces.length, g.name).toBeGreaterThanOrEqual(3);
      expect(g.interfaces.length, g.name).toBeLessThanOrEqual(5);
      expect(new Set(g.interfaces).size, `${g.name} のインターフェースが重複`).toBe(g.interfaces.length);
      for (const i of g.interfaces) expect(names.has(i), `${g.name} の ${i}`).toBe(true);
    }
  });

  it('T2-1: 各グループのメンバーは3〜5人で重複が無く、先頭が作った人、全員が peers にいて、メンバーのサブネットが2種類以上（T2-1-01）', () => {
    const subnetOf = new Map(data.peers.map((p) => [p.name, p.subnet]));
    for (const g of groupsOf(data)) {
      expect(g.members.length, g.name).toBeGreaterThanOrEqual(3);
      expect(g.members.length, g.name).toBeLessThanOrEqual(5);
      expect(new Set(g.members).size, `${g.name} のメンバーが重複`).toBe(g.members.length);
      expect(g.members[0], `${g.name} の先頭が作った人でない`).toBe(g.createdBy);
      for (const m of g.members) expect(subnetOf.has(m), `${g.name} のメンバー ${m}`).toBe(true);
      const subnets = new Set(g.members.map((m) => subnetOf.get(m)));
      expect(subnets.size, `${g.name} のメンバーのサブネット`).toBeGreaterThanOrEqual(2);
      expect(g.name.trim()).not.toBe('');
      expect(g.purpose.trim()).not.toBe('');
      expect([...g.name].length).toBeLessThanOrEqual(40);
      expect([...g.purpose].length).toBeLessThanOrEqual(200);
    }
  });

  it('T2-1: ピア50人・インターフェース30個・ピアグループ4個の id 84個が、すべて異なる小文字の uuid（T2-1-01）', () => {
    const ids = [
      ...data.peers.map((p) => p.id),
      ...data.interfaces.map((t) => t.id),
      ...groupsOf(data).map((g) => g.id),
    ];
    expect(ids).toHaveLength(84);
    for (const id of ids) expect(id).toMatch(UUID_V4);
    expect(new Set(ids).size).toBe(84);
  });

  it('T2-1: 2回呼ぶと peerGroups・groupInvitations も深い比較で等しい（T2-1-01）', () => {
    expect(groupsOf(buildSeedData())).toEqual(groupsOf(data));
    expect(invitationsOf(buildSeedData())).toEqual(invitationsOf(data));
  });

  it('T2-1: 誘いは2件（返事待ち: まちの実証実験ラボで 原田 颯太 → 山田 太郎、辞退済み: 試合の日をもっと楽しくで 中村 健太 → 吉田 優花）。誘った人はメンバー、誘われた人はメンバーでない（data-model §4.5）（T2-1-01）', () => {
    const invs = invitationsOf(data);
    expect(invs.map((i) => `${i.group}:${i.from}→${i.to}:${i.status}`).sort()).toEqual(
      ['まちの実証実験ラボ:原田 颯太→山田 太郎:pending', '試合の日をもっと楽しく:中村 健太→吉田 優花:declined'].sort(),
    );
    const groups = new Map(groupsOf(data).map((g) => [g.name, g]));
    for (const i of invs) {
      const g = groups.get(i.group);
      expect(g, i.group).toBeDefined();
      expect(g!.members, `${i.from} は ${i.group} のメンバー`).toContain(i.from);
      expect(g!.members, `${i.to} は ${i.group} のメンバーでない`).not.toContain(i.to);
    }
  });

  it('T2-1: 佐藤 花子 はどのグループのメンバーでもなく、佐藤 花子 宛の誘いが無い。山田 太郎 は「防災テックの会」を作った人（data-model §4.3）（T2-1-01）', () => {
    for (const g of groupsOf(data)) expect(g.members, g.name).not.toContain(SATO);
    expect(invitationsOf(data).filter((i) => i.to === SATO)).toEqual([]);
    const bousai = groupsOf(data).find((g) => g.name === '防災テックの会');
    expect(bousai?.createdBy).toBe(YAMADA);
  });
});
