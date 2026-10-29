// GET /peers/{id}/network の groups・memberships と名前の変更のテスト。受入条件 PG-1-02・PG-6-01〜PG-6-07
// 仕様: spec/openapi.yaml 0.3.0 `Network`、docs/design/network.md §10（ホップ・degree に数えない、範囲と並び、形の整合 4）
// scb_test に G（グループなし）または G+（G に P・Q・R を足したもの。test/graph-g.ts）を入れて行う
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seed } from '../db/seed';
import { createTestDb } from '../test/db';
import {
  type GName,
  type GPName,
  type GraphG,
  GP_IDS,
  GP_SIMILARITY,
  G_NAMES,
  insertGraphG,
  insertGraphGPlus,
  insertGroup,
} from '../test/graph-g';
import { call, expectClose, login, makeApp } from '../test/app-helpers';
import { LEGACY } from '../test/legacy-names';

type NetworkNode = {
  id: string;
  name: string;
  hop: number;
  degree: number;
  interfaces: { category: string; name: string }[];
};
type NetworkEdge = { source: string; target: string; strength: number };
type NetworkGroup = { id: string; name: string; memberCount: number; interfaces: { category: string; name: string }[] };
type Membership = { group: string; peer: string; strength: number };
type Network = {
  center: string;
  depth: number;
  nodes: NetworkNode[];
  edges: NetworkEdge[];
  groups: NetworkGroup[];
  memberships: Membership[];
};

let testDb: Awaited<ReturnType<typeof createTestDb>>;
let g: GraphG;

beforeAll(async () => {
  testDb = await createTestDb();
});

beforeEach(async () => {
  await testDb.reset();
  g = await insertGraphG(testDb.pool);
});

afterAll(async () => {
  await testDb?.reset();
  await testDb?.pool.end();
});

async function network(center: GName | string, depth: number, as: GName = 'A'): Promise<Network> {
  const a = makeApp({ db: testDb.db });
  const cookie = await login(a, g.id[as]);
  const id = (G_NAMES as readonly string[]).includes(center) ? g.id[center as GName] : center;
  const res = await call(a, `/api/v1/peers/${id}/network?depth=${depth}`, { cookie });
  expect(res.status, `${center} 中心 depth=${depth}`).toBe(200);
  return (await res.json()) as Network;
}

const GROUP_NAME_BY_ID: Record<string, GPName> = { [GP_IDS.P]: 'P', [GP_IDS.Q]: 'Q', [GP_IDS.R]: 'R' };

function peerName(id: string): string {
  return Object.entries(g.id).find(([, v]) => v === id)?.[0] ?? `?${id}`;
}

/** 所属の線を「P-A」の形に */
function lineKeys(n: Network): string[] {
  return n.memberships.map((m) => `${GROUP_NAME_BY_ID[m.group] ?? m.group}-${peerName(m.peer)}`);
}

/** 文字コード順の比較（言語の並び順を使わない） */
function cmp(x: string, y: string): number {
  return x < y ? -1 : x > y ? 1 : 0;
}

describe('名前の変更（PG-1-02）', () => {
  it('PG-1: G、A でログイン → A 中心 depth=3 の最上位はちょうど8項目（Sprint 3 で読み替え）、各ノードはちょうど5項目（旧名の項目が無い）。A の interfaces が t1, t2, t3、E が空配列（PG-1-02）', async () => {
    const n = await network('A', 3);
    expect(Object.keys(n).sort()).toEqual(
      [
        'center',
        'depth',
        'edges',
        'groupConnections',
        'groupGroupConnections',
        'groups',
        'memberships',
        'nodes',
      ].sort(),
    );
    for (const node of n.nodes) {
      expect(Object.keys(node).sort()).toEqual(['degree', 'hop', 'id', 'interfaces', 'name']);
      expect(node).not.toHaveProperty(LEGACY.field);
    }
    const byName = Object.fromEntries(n.nodes.map((x) => [x.name, x]));
    expect(byName.A!.interfaces).toEqual([
      { category: 'thought', name: 't1' },
      { category: 'thought', name: 't2' },
      { category: 'skill', name: 't3' },
    ]);
    expect(byName.E!.interfaces).toEqual([]);
  });
});

describe('G+ の groups と memberships（PG-6-01・PG-6-02・PG-6-05）', () => {
  beforeEach(async () => {
    await insertGraphGPlus(testDb.pool, g);
  });

  it('PG-6: A 中心 depth=3 → groups はちょうど P・Q（R を含まない）、各要素はちょうど5項目（Sprint 3 で degree を足して読み替え。G+ では 0）。P の memberCount 2、Q は 3（範囲外の F も数える）、interfaces は種別 → name の順（PG-6-01）', async () => {
    const n = await network('A', 3);
    expect(n.groups.map((x) => x.name)).toEqual(['P', 'Q']);
    for (const grp of n.groups)
      expect(Object.keys(grp).sort()).toEqual(['degree', 'id', 'interfaces', 'memberCount', 'name']);
    const P = n.groups[0]!;
    const Q = n.groups[1]!;
    expect(P).toEqual({
      id: GP_IDS.P,
      name: 'P',
      memberCount: 2,
      degree: 0,
      interfaces: [
        { category: 'thought', name: 't1' },
        { category: 'skill', name: 't3' },
      ],
    });
    expect(Q).toEqual({
      id: GP_IDS.Q,
      name: 'Q',
      memberCount: 3,
      degree: 0,
      interfaces: [{ category: 'activity', name: 't4' }],
    });
  });

  it('PG-6: A 中心 depth=3 → memberships はちょうど P-A・P-B・Q-D・Q-E の4本（Q-F を含まない）、各要素はちょうど group・peer・strength。strength は P-A 2/3、P-B 1/3、Q-D 0、Q-E 0（誤差 1e-9）（PG-6-01）', async () => {
    const n = await network('A', 3);
    expect([...lineKeys(n)].sort()).toEqual(['P-A', 'P-B', 'Q-D', 'Q-E']);
    for (const m of n.memberships) expect(Object.keys(m).sort()).toEqual(['group', 'peer', 'strength']);
    const s = Object.fromEntries(n.memberships.map((m, i) => [lineKeys(n)[i]!, m.strength]));
    expectClose(s['P-A']!, GP_SIMILARITY.PA);
    expectClose(s['P-B']!, GP_SIMILARITY.PB);
    expectClose(s['Q-D']!, GP_SIMILARITY.QD);
    expectClose(s['Q-E']!, GP_SIMILARITY.QE);
  });

  it('PG-6: depth=1 → groups [P]、memberships P-A・P-B。depth=2 → groups P・Q、memberships に Q-D が加わり Q-E は無い（PG-6-02）', async () => {
    const d1 = await network('A', 1);
    expect(d1.groups.map((x) => x.name)).toEqual(['P']);
    expect([...lineKeys(d1)].sort()).toEqual(['P-A', 'P-B']);
    const d2 = await network('A', 2);
    expect(d2.groups.map((x) => x.name)).toEqual(['P', 'Q']);
    expect([...lineKeys(d2)].sort()).toEqual(['P-A', 'P-B', 'Q-D']);
    // Q の memberCount は範囲に関係なく 3
    expect(d2.groups.find((x) => x.name === 'Q')!.memberCount).toBe(3);
  });

  it('PG-6: X 中心 → groups [R]、memberships [R-X]（strength 0）。F 中心 depth=1 → nodes は F・E、groups [Q]、memberships は Q-E・Q-F（PG-6-05）', async () => {
    const x = await network('X', 3);
    expect(x.groups.map((y) => y.name)).toEqual(['R']);
    expect(x.groups[0]!.memberCount).toBe(1);
    expect(lineKeys(x)).toEqual(['R-X']);
    expectClose(x.memberships[0]!.strength, GP_SIMILARITY.RX);

    const f = await network('F', 1);
    expect(f.nodes.map((y) => y.name)).toEqual(['F', 'E']);
    expect(f.groups.map((y) => y.name)).toEqual(['Q']);
    expect([...lineKeys(f)].sort()).toEqual(['Q-E', 'Q-F']);
    expectClose(f.memberships.find((m) => m.peer === g.id.F)!.strength, GP_SIMILARITY.QF);
  });
});

describe('ホップ・degree に数えない（PG-6-03）', () => {
  it('PG-6: G+ の A 中心 depth=3 の nodes・edges（hop・degree・strength を含む）が、G（グループなし）の時と同じ。F は Q のメンバーでも nodes に入らない（PG-6-03）', async () => {
    const before = await network('A', 3);
    await insertGraphGPlus(testDb.pool, g);
    const after = await network('A', 3);
    expect(after.nodes).toEqual(before.nodes);
    expect(after.edges).toEqual(before.edges);
    expect(after.nodes.map((n) => n.name)).not.toContain('F');
  });

  it('PG-6: G+ で GET /peers/<F> の relationToMe.hop は null、degree は 1 のまま（PG-6-03）', async () => {
    await insertGraphGPlus(testDb.pool, g);
    const a = makeApp({ db: testDb.db });
    const cookie = await login(a, g.id.A);
    const res = await call(a, `/api/v1/peers/${g.id.F}`, { cookie });
    expect(res.status).toBe(200);
    const d = (await res.json()) as { degree: number; relationToMe: { hop: number | null } };
    expect(d.relationToMe.hop).toBeNull();
    expect(d.degree).toBe(1);
  });
});

describe('形と並び（PG-6-04。network.md §10.2・§10.4）', () => {
  it('PG-6: G+ のどの中心（7人）・どの depth（1〜3）でも、memberships の group は groups に、peer は nodes にあり、groups の各要素に線が1本以上。groups は name → id の順、memberships は group の id → peer の id の文字列順（PG-6-04）', async () => {
    await insertGraphGPlus(testDb.pool, g);
    for (const center of G_NAMES) {
      for (const depth of [1, 2, 3]) {
        const n = await network(center, depth);
        const label = `${center} 中心 depth=${depth}`;
        const nodeIds = new Set(n.nodes.map((x) => x.id));
        const groupIds = new Set(n.groups.map((x) => x.id));
        for (const m of n.memberships) {
          expect(groupIds.has(m.group), `${label}: 線の group が groups に無い`).toBe(true);
          expect(nodeIds.has(m.peer), `${label}: 線の peer が nodes に無い`).toBe(true);
        }
        for (const grp of n.groups) {
          expect(
            n.memberships.some((m) => m.group === grp.id),
            `${label}: ${grp.name} に線が無い`,
          ).toBe(true);
        }
        const sortedGroups = [...n.groups].sort((x, y) => cmp(x.name, y.name) || cmp(x.id, y.id));
        expect(n.groups, label).toEqual(sortedGroups);
        const sortedLines = [...n.memberships].sort((x, y) => cmp(x.group, y.group) || cmp(x.peer, y.peer));
        expect(n.memberships, label).toEqual(sortedLines);
      }
    }
  });

  it('PG-6: 固定の期待値 — A 中心 depth=3 で groups は [P, Q]（name の順。id の順なら Q が先）、memberships は Q の線（Q-E, Q-D）→ P の線（P-B, P-A）の順（PG-6-04）', async () => {
    await insertGraphGPlus(testDb.pool, g);
    const n = await network('A', 3);
    expect(n.groups.map((x) => x.id)).toEqual([GP_IDS.P, GP_IDS.Q]);
    // Q の id < P の id。peer の id は E < D、B < A（G の id は name と逆の順）
    expect(lineKeys(n)).toEqual(['Q-E', 'Q-D', 'P-B', 'P-A']);
  });

  // Sprint 3 で読み替え（sprint-3.md「Sprint 0〜2 の受入条件の読み替え」）: 同じ name は名前の一意のインデックスで
  // 入れられないため（23505 になることは FB2-1-05 で確かめる）、name が違う2グループは name の順に置き換える。
  // name の順・id の順・入れた順がそれぞれ違うようにし、どれで並べているかを見分ける
  it('PG-6: name が違う2グループ（DB に直接入れる。id の小さい方を先に入れ、name の順は id の順と逆）は name の順（PG-6-04。Sprint 3 で置き換え）', async () => {
    const big = 'bbbbbbbb-0000-4000-8000-0000000000bb';
    const small = 'aaaaaaaa-0000-4000-8000-0000000000aa';
    const groups = [
      { id: small, name: '名前の順で後の会' },
      { id: big, name: '名前の順で先の会' },
    ];
    expect(cmp(groups[1]!.name, groups[0]!.name)).toBe(-1);
    for (const grp of groups) {
      await insertGroup(testDb.pool, {
        id: grp.id,
        name: grp.name,
        createdBy: g.id.A,
        members: [g.id.A],
        interfaceIds: [g.iface.t1],
      });
    }
    const n = await network('A', 1);
    expect(n.groups.map((x) => x.id)).toEqual([big, small]);
  });

  it('PG-6: 1つのグループに id の順と name の順が逆の2人（C と A。C の id < A の id、name は A < C）→ memberships はその2人の id の順（PG-6-04）', async () => {
    const gid = await insertGroup(testDb.pool, {
      name: '逆順の会',
      createdBy: g.id.A,
      members: [g.id.A, g.id.C],
      interfaceIds: [g.iface.t1],
    });
    expect(g.id.C < g.id.A).toBe(true);
    const n = await network('A', 1);
    expect(n.memberships.filter((m) => m.group === gid).map((m) => peerName(m.peer))).toEqual(['C', 'A']);
  });
});

describe('グループが無い時（PG-6-06）', () => {
  it('PG-6: G（グループなし）→ どの中心・どの depth でも groups・memberships が空配列（PG-6-06）', async () => {
    for (const center of G_NAMES) {
      for (const depth of [1, 2, 3]) {
        const n = await network(center, depth);
        expect(n.groups, `${center} depth=${depth}`).toEqual([]);
        expect(n.memberships, `${center} depth=${depth}`).toEqual([]);
      }
    }
  });
});

describe('シード（PG-6-07）', () => {
  it('PG-6: seed(db) → 山田 太郎 でログインし自分の network を depth=3 → groups が3件以上で「防災テックの会」を含み、memberships に 山田 太郎 と防災テックの会の線がある（PG-6-07）', async () => {
    await seed(testDb.db);
    const a = makeApp({ db: testDb.db });
    const peers = (await (await call(a, '/api/v1/peers')).json()) as { peers: { id: string; name: string }[] };
    const yamada = peers.peers.find((p) => p.name === '山田 太郎')!;
    const cookie = await login(a, yamada.id);
    const res = await call(a, `/api/v1/peers/${yamada.id}/network?depth=3`, { cookie });
    expect(res.status).toBe(200);
    const n = (await res.json()) as Network;
    expect(n.groups.length).toBeGreaterThanOrEqual(3);
    const bousai = n.groups.find((x) => x.name === '防災テックの会');
    expect(bousai, '防災テックの会がありません').toBeDefined();
    expect(n.memberships.some((m) => m.group === bousai!.id && m.peer === yamada.id)).toBe(true);
  });
});
