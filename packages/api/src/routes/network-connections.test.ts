// 図の接続の線と多さ（PG-7-18・PG-7-19）のテスト
// 仕様: spec/openapi.yaml 0.4.0 `Network`（groupConnections・groupGroupConnections）・`NetworkGroup.degree`、docs/design/network.md §3・§11、ADR 0010
// G+ に接続 (A, Q)（ピア↔グループ）と (P, Q)・(P, R)（グループ↔グループ）を DB に直接入れる
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from '../test/db';
import { type GPName, type GraphG, G_NAMES, insertGraphG, insertGraphGPlus } from '../test/graph-g';
import { makeApp } from '../test/app-helpers';
import { type Ctx, getJson, makeCtx } from '../test/sprint3';

type Net = {
  center: string;
  nodes: { id: string; degree: number }[];
  edges: unknown[];
  groups: { id: string; name: string; memberCount: number; degree: number; interfaces: unknown[] }[];
  memberships: { group: string; peer: string; strength: number }[];
  groupConnections: { group: string; peer: string; strength: number }[];
  groupGroupConnections: { source: string; target: string; strength: number }[];
};

let testDb: Awaited<ReturnType<typeof createTestDb>>;
let g: GraphG;
let gp: Record<GPName, string>;
let ctx: Ctx;

beforeAll(async () => {
  testDb = await createTestDb();
});

beforeEach(async () => {
  await testDb.reset();
  g = await insertGraphG(testDb.pool);
  gp = await insertGraphGPlus(testDb.pool, g);
  ctx = makeCtx(app, g);
});

afterAll(async () => {
  await testDb?.reset();
  await testDb?.pool.end();
});

function app() {
  return makeApp({ db: testDb.db });
}

async function addConnections() {
  await testDb.pool.query('INSERT INTO peer_group_connections (peer_id, group_id) VALUES ($1, $2)', [g.id.A, gp.Q]);
  for (const other of [gp.Q, gp.R]) {
    const [lo, hi] = [gp.P, other].sort();
    await testDb.pool.query('INSERT INTO group_group_connections (group_a, group_b) VALUES ($1, $2)', [lo, hi]);
  }
}

function net(center: string, depth: number): Promise<Net> {
  return getJson<Net>(ctx, 'A', `/api/v1/peers/${center}/network?depth=${depth}`);
}

describe('接続の線と多さ（PG-7-18）', () => {
  it('PG-7: A 中心 depth=1 → nodes は A・B・C のまま、最上位がちょうど8項目、groups が [P, Q]（各5項目、degree 2・2）、memberships は P-A・P-B だけ、groupConnections・groupGroupConnections がちょうど1件ずつ（PG-7-18）', async () => {
    await addConnections();
    const n = await net(g.id.A, 1);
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
    expect(n.nodes.map((x) => x.id).sort()).toEqual([g.id.A, g.id.B, g.id.C].sort());
    expect(n.groups.map((x) => x.id)).toEqual([gp.P, gp.Q]);
    for (const grp of n.groups)
      expect(Object.keys(grp).sort()).toEqual(['degree', 'id', 'interfaces', 'memberCount', 'name']);
    expect(n.groups.map((x) => x.degree)).toEqual([2, 2]);
    expect(n.memberships.map((m) => `${m.group}/${m.peer}`).sort()).toEqual(
      [`${gp.P}/${g.id.A}`, `${gp.P}/${g.id.B}`].sort(),
    );
    expect(n.groupConnections).toEqual([{ group: gp.Q, peer: g.id.A, strength: 0 }]);
    expect(n.groupGroupConnections).toEqual([{ source: gp.Q, target: gp.P, strength: 0 }]);
  });

  it('PG-7: A の degree は 3（つながり2 + 接続1）で GET /peers/A も 3。X 中心 depth=1 は groups [R]・groupGroupConnections 空。A から F の hop は null のまま（PG-7-18）', async () => {
    await addConnections();
    const n = await net(g.id.A, 1);
    expect(n.nodes.find((x) => x.id === g.id.A)!.degree).toBe(3);
    expect((await getJson<{ degree: number }>(ctx, 'A', `/api/v1/peers/${g.id.A}`)).degree).toBe(3);
    const nx = await net(g.id.X, 1);
    expect(nx.groups.map((x) => x.id)).toEqual([gp.R]);
    expect(nx.groupGroupConnections).toEqual([]);
    const f = await getJson<{ relationToMe: { hop: number | null } }>(ctx, 'A', `/api/v1/peers/${g.id.F}`);
    expect(f.relationToMe.hop).toBeNull();
  });
});

describe('形と並び（PG-7-19）', () => {
  it('PG-7: どの中心・どの depth でも、線の端が nodes・groups にあり、groups の各要素が memberships か groupConnections に線を持ち、並びは id の順（PG-7-19）', async () => {
    await addConnections();
    const failed: string[] = [];
    for (const who of G_NAMES) {
      for (const depth of [1, 2, 3]) {
        const n = await net(g.id[who], depth);
        const nodeIds = new Set(n.nodes.map((x) => x.id));
        const groupIds = new Set(n.groups.map((x) => x.id));
        const label = `${who} depth=${depth}`;
        for (const c of n.groupConnections) {
          if (!nodeIds.has(c.peer) || !groupIds.has(c.group))
            failed.push(`${label}: groupConnections の端 ${JSON.stringify(c)}`);
        }
        for (const c of n.groupGroupConnections) {
          if (!groupIds.has(c.source) || !groupIds.has(c.target)) failed.push(`${label}: groupGroupConnections の端`);
          if (!(c.source < c.target)) failed.push(`${label}: source < target でない`);
        }
        for (const grp of n.groups) {
          const has =
            n.memberships.some((m) => m.group === grp.id) || n.groupConnections.some((c) => c.group === grp.id);
          if (!has) failed.push(`${label}: ${grp.name} に線が無い`);
        }
        const gcKeys = n.groupConnections.map((c) => `${c.group}/${c.peer}`);
        if (JSON.stringify(gcKeys) !== JSON.stringify([...gcKeys].sort()))
          failed.push(`${label}: groupConnections の並び`);
        const ggKeys = n.groupGroupConnections.map((c) => `${c.source}/${c.target}`);
        if (JSON.stringify(ggKeys) !== JSON.stringify([...ggKeys].sort()))
          failed.push(`${label}: groupGroupConnections の並び`);
      }
    }
    expect(failed).toEqual([]);
  });

  it('PG-7: G+（接続なし）では groupConnections・groupGroupConnections が空配列で、groups の degree は 0（PG-7-19）', async () => {
    for (const who of G_NAMES) {
      const n = await net(g.id[who], 2);
      expect(n.groupConnections, who).toEqual([]);
      expect(n.groupGroupConnections, who).toEqual([]);
      for (const grp of n.groups) expect(grp.degree, `${who} ${grp.name}`).toBe(0);
    }
  });
});
