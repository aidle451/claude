// シード投入（seed）のテスト。TEST_DATABASE_URL（scb_test）に対して実行する
// 受入条件 S0-4-15, 16（data-model §4.4）、Sprint 2 の PG-1-09・T2-1-02〜T2-1-05（data-model §4.1〜§4.5）
// Sprint 2 で SeedSummary の項目名をインターフェースに改め（ADR 0008）、ピアグループ・誘い・お知らせを足した（9項目）
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from '../test/db';
import { LEGACY } from '../test/legacy-names';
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
  await dropFailTrigger();
  await testDb?.reset();
  await testDb?.pool.end();
});

/** 業務14テーブル（data-model §0。Sprint 3 で4テーブル追加。T2-1-03 の読み替え） */
const TABLES = [
  'peers',
  'interfaces',
  'peer_interfaces',
  'connection_requests',
  'connections',
  'peer_groups',
  'peer_group_interfaces',
  'peer_group_members',
  'group_invitations',
  'notifications',
  'peer_group_connections',
  'group_group_connections',
  'group_connection_requests',
  'group_connection_votes',
] as const;

const YAMADA = '山田 太郎';
const SATO = '佐藤 花子';
const HARADA = '原田 颯太';

async function count(sql: string, params: unknown[] = []): Promise<number> {
  const res = await testDb.pool.query<{ n: number }>(sql, params);
  return res.rows[0]!.n;
}

/** DB の実件数（SeedSummary と同じ形。data-model §4.1） */
async function actualCounts() {
  return {
    peers: await count('SELECT count(*)::int AS n FROM peers'),
    interfaces: await count('SELECT count(*)::int AS n FROM interfaces'),
    peerInterfaces: await count('SELECT count(*)::int AS n FROM peer_interfaces'),
    connections: await count('SELECT count(*)::int AS n FROM connections'),
    pendingRequests: await count("SELECT count(*)::int AS n FROM connection_requests WHERE status = 'pending'"),
    peerGroups: await count('SELECT count(*)::int AS n FROM peer_groups'),
    peerGroupMembers: await count('SELECT count(*)::int AS n FROM peer_group_members'),
    groupInvitations: await count('SELECT count(*)::int AS n FROM group_invitations'),
    notifications: await count('SELECT count(*)::int AS n FROM notifications'),
  };
}

/** 14テーブルそれぞれの行数 */
async function tableCounts(): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const t of TABLES) out[t] = await count(`SELECT count(*)::int AS n FROM ${t}`);
  return out;
}

/** 名前で比較できる形に DB の中身を取り出す */
async function snapshot() {
  const pool = testDb.pool;
  const peers = await pool.query<{ id: string; name: string }>('SELECT id::text AS id, name FROM peers');
  const ifaces = await pool.query<{ id: string; name: string }>('SELECT id::text AS id, name FROM interfaces');
  const groups = await pool.query<{ id: string; name: string }>('SELECT id::text AS id, name FROM peer_groups');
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
    interfaceIdByName: Object.fromEntries(ifaces.rows.map((r) => [r.name, r.id.toLowerCase()])),
    groupIdByName: Object.fromEntries(groups.rows.map((r) => [r.name, r.id.toLowerCase()])),
    connectionPairs: conns.rows.map((r) => [r.x, r.y].sort().join(' / ')).sort(),
    pendingPairs: pending.rows.map((r) => `${r.from_name} → ${r.to_name}`).sort(),
  };
}

// ---- お知らせの投入で失敗させる（T2-1-03。テストの中で一時的なトリガーを置き、後で消す）----
const FAIL_FN = 'scb_test_fail_insert';
const FAIL_TRIGGER = 'scb_test_fail_notifications';

async function addFailTrigger() {
  // 前の実行が途中で止まって残ったトリガーがあっても作り直せるように、先に消す
  await dropFailTrigger();
  await testDb.pool.query(
    `CREATE OR REPLACE FUNCTION ${FAIL_FN}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'テストのための失敗'; END $$`,
  );
  await testDb.pool.query(
    `CREATE TRIGGER ${FAIL_TRIGGER} BEFORE INSERT ON notifications FOR EACH STATEMENT EXECUTE FUNCTION ${FAIL_FN}()`,
  );
}

async function dropFailTrigger() {
  await testDb?.pool.query(`DROP TRIGGER IF EXISTS ${FAIL_TRIGGER} ON notifications`);
  await testDb?.pool.query(`DROP FUNCTION IF EXISTS ${FAIL_FN}()`);
}

async function idOfPeer(name: string): Promise<string> {
  const res = await testDb.pool.query<{ id: string }>('SELECT id::text AS id FROM peers WHERE name = $1', [name]);
  expect(res.rows, `${name} がいません`).toHaveLength(1);
  return res.rows[0]!.id;
}

describe('seed', () => {
  it('S0-4: 空の DB に投入すると、戻り値の SeedSummary が DB の実件数と一致し、peers=50・interfaces=30・pendingRequests=3（S0-4-15）', async () => {
    const summary = await seed(testDb.db);
    const actual = await actualCounts();
    expect(summary).toEqual(actual);
    expect(summary.peers).toBe(50);
    expect(summary.interfaces).toBe(30);
    expect(summary.pendingRequests).toBe(3);
  });

  it('S0-4: peerInterfaces と connections の件数は buildSeedData() の内容と一致する（S0-4-15）', async () => {
    const data = buildSeedData();
    const summary = await seed(testDb.db);
    expect(summary.peerInterfaces).toBe(data.peers.reduce((sum, p) => sum + p.interfaces.length, 0));
    expect(summary.connections).toBe(data.connections.length);
  });

  it('S0-4: 2回実行してもエラーにならず、件数・ピア名・つながりの組・pending の組・ピアとインターフェースの id が1回目と同じで buildSeedData() の id と一致する（S0-4-16）', async () => {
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
    expect(next.interfaceIdByName).toEqual(first.interfaceIdByName);

    const data = buildSeedData();
    expect(next.peerIdByName).toEqual(Object.fromEntries(data.peers.map((p) => [p.name, p.id])));
    expect(next.interfaceIdByName).toEqual(Object.fromEntries(data.interfaces.map((t) => [t.name, t.id])));
  });

  it('S0-4: DB の中身が buildSeedData() のつながり・pending 申請と名前で一致する（S0-4-16）', async () => {
    await seed(testDb.db);
    const snap = await snapshot();
    const data = buildSeedData();
    expect(snap.connectionPairs).toEqual(data.connections.map(([x, y]) => [x, y].sort().join(' / ')).sort());
    expect(snap.pendingPairs).toEqual(data.pendingRequests.map((r) => `${r.from} → ${r.to}`).sort());
  });

  it('S0-4: 業務テーブルに別のデータがあっても、投入後は buildSeedData() の内容だけになる（S0-4-16）', async () => {
    await testDb.pool.query("INSERT INTO peers (name, subnet) VALUES ('残ってはいけない人', 'IT')");
    await seed(testDb.db);
    const snap = await snapshot();
    expect(snap.peerNames).not.toContain('残ってはいけない人');
    expect(snap.counts.peers).toBe(50);
  });
});

describe('SeedSummary の項目名と出力（PG-1-09）', () => {
  it('PG-1: seed(db) の戻り値の項目はちょうど9つで、interfaces・peerInterfaces があり旧名の項目が無い（PG-1-09）', async () => {
    const summary = await seed(testDb.db);
    expect(Object.keys(summary).sort()).toEqual(
      [
        'connections',
        'groupInvitations',
        'interfaces',
        'notifications',
        'peerGroupMembers',
        'peerGroups',
        'peerInterfaces',
        'peers',
        'pendingRequests',
      ].sort(),
    );
    for (const old of LEGACY.summaryKeys) expect(summary).not.toHaveProperty(old);
  });

  it('PG-1: seed-cli の出力を作る関数（seedSummaryLines）は9項目の件数を日本語で出し、「インターフェース」があり旧名が無い（PG-1-09・T2-1-06）', async () => {
    // 出力を作る関数の名前と置き場所はテストで仮に決めた（seed-cli.ts は読み込むと main を実行するため、別のモジュールに分ける。報告に記載）
    const mod = (await import('./seed-report')) as {
      seedSummaryLines: (s: Record<string, number>) => string[];
    };
    // 項目ごとに異なる値にして、どの項目も出力に出ていることを確かめる
    const summary = {
      peers: 101,
      interfaces: 102,
      peerInterfaces: 103,
      connections: 104,
      pendingRequests: 105,
      peerGroups: 106,
      peerGroupMembers: 107,
      groupInvitations: 108,
      notifications: 109,
    };
    const lines = mod.seedSummaryLines(summary);
    const text = lines.join('\n');
    expect(text).toContain('インターフェース');
    expect(text).not.toContain(LEGACY.word);
    for (const [key, value] of Object.entries(summary)) {
      const hit = lines.filter((l) => l.includes(String(value)));
      expect(hit, `${key}（${value}）の行が1行だけある`).toHaveLength(1);
      // 項目名は日本語（ひらがな・カタカナ・漢字を含む）
      expect(hit[0]).toMatch(/[぀-ヿ一-鿿]/);
    }
  });
});

describe('Sprint 2 のシード（T2-1）', () => {
  it('T2-1: SeedSummary が peers 50・interfaces 30・connections 60以上・pendingRequests 3・peerGroups 4・peerGroupMembers 14・groupInvitations 2・notifications 202（Sprint 3 で 198 から読み替え）で、peerInterfaces を含む全項目が DB の行数と一致する（T2-1-02）', async () => {
    const summary = await seed(testDb.db);
    expect(summary).toEqual(await actualCounts());
    expect(summary.peers).toBe(50);
    expect(summary.interfaces).toBe(30);
    expect(summary.connections).toBeGreaterThanOrEqual(60);
    expect(summary.pendingRequests).toBe(3);
    expect(summary.peerGroups).toBe(4);
    expect(summary.peerGroupMembers).toBe(14);
    expect(summary.groupInvitations).toBe(2);
    expect(summary.notifications).toBe(202);
  });

  it('T2-1: シード済みの DB で、お知らせの投入が失敗するように差し替えて seed を実行すると例外になり、14テーブルの行数と 山田 太郎・グループの id が元のまま（T2-1-03）', async () => {
    await seed(testDb.db);
    const before = await tableCounts();
    const yamada = await idOfPeer(YAMADA);
    const groupsBefore = (await snapshot()).groupIdByName;
    expect(Object.keys(groupsBefore)).toHaveLength(4);
    // 途中までの投入が見分けられるよう、元のデータに無い行を1つ足しておく（失敗すれば消えずに残るはず）
    await testDb.pool.query("INSERT INTO peers (name, subnet) VALUES ('元からいた人', 'IT')");
    const withExtra = await tableCounts();

    await addFailTrigger();
    try {
      await expect(seed(testDb.db)).rejects.toThrow();
    } finally {
      await dropFailTrigger();
    }

    expect(await tableCounts()).toEqual(withExtra);
    expect(withExtra.peers).toBe(before.peers! + 1);
    expect(await idOfPeer(YAMADA)).toBe(yamada);
    expect(await idOfPeer('元からいた人')).toBeDefined();
    expect((await snapshot()).groupIdByName).toEqual(groupsBefore);
  });

  it('T2-1: 空の DB で同じく失敗させると、14テーブルとも0行のまま（T2-1-03）', async () => {
    await addFailTrigger();
    try {
      await expect(seed(testDb.db)).rejects.toThrow();
    } finally {
      await dropFailTrigger();
    }
    const counts = await tableCounts();
    for (const t of TABLES) expect(counts[t], t).toBe(0);
  });

  it('T2-1: 山田 太郎 の未読のお知らせはちょうど4件 — 原田 颯太 からの「まちの実証実験ラボ」への返事待ちの誘い1件と、返事待ちの申請3件それぞれの connection_request（Sprint 3 で 1件から読み替え。data-model §4.3）（T2-1-04 (1)）', async () => {
    await seed(testDb.db);
    const res = await testDb.pool.query<{ kind: string; actor: string; grp: string | null; status: string | null }>(
      `SELECT n.kind, pa.name AS actor, g.name AS grp, COALESCE(i.status, r.status) AS status
         FROM notifications n
         JOIN peers pr ON pr.id = n.recipient_peer_id
         JOIN peers pa ON pa.id = n.actor_peer_id
         LEFT JOIN peer_groups g ON g.id = n.group_id
         LEFT JOIN group_invitations i ON i.id = n.invitation_id
         LEFT JOIN connection_requests r ON r.id = n.connection_request_id
        WHERE pr.name = $1 AND n.read_at IS NULL
        ORDER BY n.kind, pa.name`,
      [YAMADA],
    );
    expect(res.rows.filter((r) => r.kind === 'group_invitation')).toEqual([
      { kind: 'group_invitation', actor: HARADA, grp: 'まちの実証実験ラボ', status: 'pending' },
    ]);
    const requests = res.rows.filter((r) => r.kind === 'connection_request');
    expect(requests).toHaveLength(3);
    expect(requests.every((r) => r.status === 'pending' && r.grp === null)).toBe(true);
    expect(res.rows).toHaveLength(4);
    // 申請のお知らせは、返事待ちの申請の送り手・受け手・日時と同じ（data-model §4.5）
    const match = await testDb.pool.query<{ ok: boolean }>(
      `SELECT (n.actor_peer_id = r.from_peer_id AND n.recipient_peer_id = r.to_peer_id AND n.created_at = r.created_at) AS ok
         FROM notifications n JOIN connection_requests r ON r.id = n.connection_request_id
        WHERE n.kind = 'connection_request'`,
    );
    expect(match.rows).toEqual([{ ok: true }, { ok: true }, { ok: true }]);
  });

  it('T2-1: 作成のお知らせは4グループそれぞれ、作った人以外の49人に1件ずつで、すべて既読（T2-1-04 (2)）', async () => {
    await seed(testDb.db);
    const res = await testDb.pool.query<{
      grp: string;
      n: number;
      unread: number;
      to_creator: number;
      recipients: number;
    }>(
      `SELECT g.name AS grp,
              count(*)::int AS n,
              count(*) FILTER (WHERE n.read_at IS NULL)::int AS unread,
              count(*) FILTER (WHERE n.recipient_peer_id = g.created_by)::int AS to_creator,
              count(DISTINCT n.recipient_peer_id)::int AS recipients
         FROM notifications n
         JOIN peer_groups g ON g.id = n.group_id
        WHERE n.kind = 'group_created'
        GROUP BY g.name
        ORDER BY g.name`,
    );
    expect(res.rows).toHaveLength(4);
    for (const r of res.rows) {
      expect(r, r.grp).toMatchObject({ n: 49, unread: 0, to_creator: 0, recipients: 49 });
    }
    // 作成のお知らせの actor は作った人
    const wrongActor = await count(
      `SELECT count(*)::int AS n FROM notifications n JOIN peer_groups g ON g.id = n.group_id
        WHERE n.kind = 'group_created' AND n.actor_peer_id <> g.created_by`,
    );
    expect(wrongActor).toBe(0);
  });

  it('T2-1: 佐藤 花子 はどのグループのメンバーでもなく、佐藤 花子 宛の誘いが無い（T2-1-04 (3)）', async () => {
    await seed(testDb.db);
    const sato = await idOfPeer(SATO);
    expect(await count('SELECT count(*)::int AS n FROM peer_group_members WHERE peer_id = $1', [sato])).toBe(0);
    expect(await count('SELECT count(*)::int AS n FROM group_invitations WHERE to_peer_id = $1', [sato])).toBe(0);
  });

  it('T2-1: 山田 太郎 が「防災テックの会」を作った人でメンバー（T2-1-04 (4)）', async () => {
    await seed(testDb.db);
    const yamada = await idOfPeer(YAMADA);
    const res = await testDb.pool.query<{ created_by: string; is_member: boolean }>(
      `SELECT g.created_by::text AS created_by,
              EXISTS (SELECT 1 FROM peer_group_members m WHERE m.group_id = g.id AND m.peer_id = $1) AS is_member
         FROM peer_groups g WHERE g.name = '防災テックの会'`,
      [yamada],
    );
    expect(res.rows).toEqual([{ created_by: yamada, is_member: true }]);
  });

  it('T2-1: グループの created_at が互いに異なる（T2-1-04 (5)）', async () => {
    await seed(testDb.db);
    expect(await count('SELECT count(DISTINCT created_at)::int AS n FROM peer_groups')).toBe(4);
  });

  it('T2-1: 誘いのお知らせ2件の group_id・actor_peer_id が、それぞれの誘いの group_id・from_peer_id と同じで、受け手は誘われた人（data-model §2.11 の不変条件）（T2-1-04 (6)）', async () => {
    await seed(testDb.db);
    const res = await testDb.pool.query<{ ok: boolean }>(
      `SELECT (n.group_id = i.group_id AND n.actor_peer_id = i.from_peer_id AND n.recipient_peer_id = i.to_peer_id) AS ok
         FROM notifications n JOIN group_invitations i ON i.id = n.invitation_id
        WHERE n.kind = 'group_invitation'`,
    );
    expect(res.rows).toEqual([{ ok: true }, { ok: true }]);
    // 辞退済みの誘いのお知らせは既読、返事待ちの誘いのお知らせは未読
    const states = await testDb.pool.query<{ status: string; read: boolean }>(
      `SELECT i.status, (n.read_at IS NOT NULL) AS read
         FROM notifications n JOIN group_invitations i ON i.id = n.invitation_id
        WHERE n.kind = 'group_invitation' ORDER BY i.status`,
    );
    expect(states.rows).toEqual([
      { status: 'declined', read: true },
      { status: 'pending', read: false },
    ]);
  });

  it('FB2-3: 中村 健太 宛の group_invitation_declined がちょうど1件（きっかけの人は 吉田 優花、既読、グループは「試合の日をもっと楽しく」）（FB2-3-04）', async () => {
    await seed(testDb.db);
    const res = await testDb.pool.query<{ recipient: string; actor: string; grp: string; read: boolean; ok: boolean }>(
      `SELECT pr.name AS recipient, pa.name AS actor, g.name AS grp, (n.read_at IS NOT NULL) AS read,
              (n.group_id = i.group_id AND n.actor_peer_id = i.to_peer_id AND n.recipient_peer_id = i.from_peer_id) AS ok
         FROM notifications n
         JOIN peers pr ON pr.id = n.recipient_peer_id
         JOIN peers pa ON pa.id = n.actor_peer_id
         JOIN peer_groups g ON g.id = n.group_id
         JOIN group_invitations i ON i.id = n.invitation_id
        WHERE n.kind = 'group_invitation_declined'`,
    );
    expect(res.rows).toEqual([
      { recipient: '中村 健太', actor: '吉田 優花', grp: '試合の日をもっと楽しく', read: true, ok: true },
    ]);
  });

  it('T2-1: 新しい4テーブル（接続・接続の申請・賛否）はシードの後0行（data-model §4.2。T2-1-03 の読み替え）（T2-1-03）', async () => {
    await seed(testDb.db);
    const counts = await tableCounts();
    for (const t of [
      'peer_group_connections',
      'group_group_connections',
      'group_connection_requests',
      'group_connection_votes',
    ]) {
      expect(counts[t], t).toBe(0);
    }
  });

  it('T2-1: seed(db) を2回続けて実行してもエラーにならず、件数とピア・インターフェース・ピアグループの id が1回目と同じで buildSeedData() の id と一致する（T2-1-05）', async () => {
    const firstSummary = await seed(testDb.db);
    const first = await snapshot();
    const firstTables = await tableCounts();
    const nextSummary = await seed(testDb.db);
    const next = await snapshot();
    expect(nextSummary).toEqual(firstSummary);
    expect(await tableCounts()).toEqual(firstTables);
    expect(next.peerIdByName).toEqual(first.peerIdByName);
    expect(next.interfaceIdByName).toEqual(first.interfaceIdByName);
    expect(next.groupIdByName).toEqual(first.groupIdByName);
    const groups = (buildSeedData() as unknown as { peerGroups: { id: string; name: string }[] }).peerGroups;
    expect(next.groupIdByName).toEqual(Object.fromEntries(groups.map((g) => [g.name, g.id])));
  });
});
