// シード投入（seed）のテスト。TEST_DATABASE_URL（scb_test）に対して実行する
// 受入条件 S0-4-15, 16（data-model §4.4）
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from '../test/db';
import { seed } from './seed';
import { buildSeedData } from './seed-data';

let testDb: Awaited<ReturnType<typeof createTestDb>>;

beforeAll(async () => {
  testDb = await createTestDb();
});

beforeEach(async () => {
  await testDb.reset();
});

afterAll(async () => {
  await testDb?.reset();
  await testDb?.pool.end();
});

async function count(sql: string): Promise<number> {
  const res = await testDb.pool.query<{ n: number }>(sql);
  return res.rows[0].n;
}

/** DB の実件数（SeedSummary と同じ形） */
async function actualCounts() {
  return {
    peers: await count('SELECT count(*)::int AS n FROM peers'),
    tags: await count('SELECT count(*)::int AS n FROM tags'),
    peerTags: await count('SELECT count(*)::int AS n FROM peer_tags'),
    connections: await count('SELECT count(*)::int AS n FROM connections'),
    pendingRequests: await count(
      "SELECT count(*)::int AS n FROM connection_requests WHERE status = 'pending'",
    ),
  };
}

/** 名前で比較できる形に DB の中身を取り出す */
async function snapshot() {
  const pool = testDb.pool;
  const peers = await pool.query<{ id: string; name: string }>('SELECT id, name FROM peers');
  const tags = await pool.query<{ id: string; name: string }>('SELECT id, name FROM tags');
  const conns = await pool.query<{ x: string; y: string }>(
    `SELECT pa.name AS x, pb.name AS y
       FROM connections c
       JOIN peers pa ON pa.id = c.peer_a
       JOIN peers pb ON pb.id = c.peer_b`,
  );
  const pending = await pool.query<{ from_name: string; to_name: string }>(
    `SELECT pf.name AS from_name, pt.name AS to_name
       FROM connection_requests r
       JOIN peers pf ON pf.id = r.from_peer_id
       JOIN peers pt ON pt.id = r.to_peer_id
      WHERE r.status = 'pending'`,
  );
  return {
    counts: await actualCounts(),
    peerNames: peers.rows.map((r) => r.name).sort(),
    peerIdByName: Object.fromEntries(peers.rows.map((r) => [r.name, r.id.toLowerCase()])),
    tagIdByName: Object.fromEntries(tags.rows.map((r) => [r.name, r.id.toLowerCase()])),
    connectionPairs: conns.rows.map((r) => [r.x, r.y].sort().join(' / ')).sort(),
    pendingPairs: pending.rows.map((r) => `${r.from_name} → ${r.to_name}`).sort(),
  };
}

describe('seed', () => {
  it('S0-4: 空の DB に投入すると、戻り値の SeedSummary が DB の実件数と一致し、peers=50・tags=30・pendingRequests=3（S0-4-15）', async () => {
    const summary = await seed(testDb.db);
    const actual = await actualCounts();
    expect(summary).toEqual(actual);
    expect(summary.peers).toBe(50);
    expect(summary.tags).toBe(30);
    expect(summary.pendingRequests).toBe(3);
  });

  it('S0-4: peerTags と connections の件数は buildSeedData() の内容と一致する（S0-4-15）', async () => {
    const data = buildSeedData();
    const summary = await seed(testDb.db);
    expect(summary.peerTags).toBe(data.peers.reduce((sum, p) => sum + p.tags.length, 0));
    expect(summary.connections).toBe(data.connections.length);
  });

  it('S0-4: 2回実行してもエラーにならず、件数・ピア名・つながりの組・pending の組・ピアとタグの id が1回目と同じで buildSeedData() の id と一致する（S0-4-16）', async () => {
    const firstSummary = await seed(testDb.db);
    const first = await snapshot();

    const nextSummary = await seed(testDb.db);
    const next = await snapshot();

    expect(nextSummary).toEqual(firstSummary);
    expect(next.counts).toEqual(first.counts);
    expect(next.peerNames).toEqual(first.peerNames);
    expect(next.connectionPairs).toEqual(first.connectionPairs);
    expect(next.pendingPairs).toEqual(first.pendingPairs);
    expect(next.peerIdByName).toEqual(first.peerIdByName);
    expect(next.tagIdByName).toEqual(first.tagIdByName);

    const data = buildSeedData();
    expect(next.peerIdByName).toEqual(Object.fromEntries(data.peers.map((p) => [p.name, p.id])));
    expect(next.tagIdByName).toEqual(Object.fromEntries(data.tags.map((t) => [t.name, t.id])));
  });

  it('S0-4: DB の中身が buildSeedData() のつながり・pending 申請と名前で一致する（S0-4-16）', async () => {
    await seed(testDb.db);
    const snap = await snapshot();
    const data = buildSeedData();
    expect(snap.connectionPairs).toEqual(
      data.connections.map(([x, y]) => [x, y].sort().join(' / ')).sort(),
    );
    expect(snap.pendingPairs).toEqual(
      data.pendingRequests.map((r) => `${r.from} → ${r.to}`).sort(),
    );
  });

  it('S0-4: 業務テーブルに別のデータがあっても、投入後は buildSeedData() の内容だけになる（S0-4-16）', async () => {
    await testDb.pool.query("INSERT INTO peers (name, subnet) VALUES ('残ってはいけない人', 'IT')");
    await seed(testDb.db);
    const snap = await snapshot();
    expect(snap.peerNames).not.toContain('残ってはいけない人');
    expect(snap.counts.peers).toBe(50);
  });
});
