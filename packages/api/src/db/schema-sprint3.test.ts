// Sprint 3 で足した・変えた制約のテスト。受入条件 T3-1-03（お知らせ）・FB2-1-05（名前の一意）・PG-7-16（接続・申請・賛否）
// 仕様: data-model §2.7・§2.11〜§2.15。SQL を直接実行し SQLSTATE で判定する
//   23514 = CHECK 違反、23505 = 一意違反、23502 = NOT NULL 違反
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from '../test/db';

const CHECK_VIOLATION = '23514';
const UNIQUE_VIOLATION = '23505';
const NOT_NULL_VIOLATION = '23502';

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

function q(text: string, params: unknown[] = []) {
  return testDb.pool.query(text, params);
}

async function peer(name: string): Promise<string> {
  const res = await q("INSERT INTO peers (name, subnet) VALUES ($1, 'IT') RETURNING id::text AS id", [name]);
  return (res.rows[0] as { id: string }).id;
}

async function group(name: string, by: string): Promise<string> {
  const res = await q(
    "INSERT INTO peer_groups (name, purpose, created_by) VALUES ($1, '目的', $2) RETURNING id::text AS id",
    [name, by],
  );
  return (res.rows[0] as { id: string }).id;
}

async function count(sql: string, params: unknown[] = []): Promise<number> {
  const res = await q(sql, params);
  return (res.rows[0] as { n: number }).n;
}

/** 基本の材料: ピア2人、グループ1つ、誘い1つ、ピアどうしの申請1つ、接続の申請1つ */
async function setup() {
  const a = await peer('テスト 一郎');
  const b = await peer('テスト 二郎');
  const gid = await group('テストの会', a);
  const inv = (
    (
      await q(
        'INSERT INTO group_invitations (group_id, from_peer_id, to_peer_id) VALUES ($1, $2, $3) RETURNING id::text AS id',
        [gid, a, b],
      )
    ).rows[0] as { id: string }
  ).id;
  const cr = (
    (
      await q('INSERT INTO connection_requests (from_peer_id, to_peer_id) VALUES ($1, $2) RETURNING id::text AS id', [
        a,
        b,
      ])
    ).rows[0] as { id: string }
  ).id;
  const gr = (
    (
      await q(
        "INSERT INTO group_connection_requests (from_peer_id, to_group_id, requested_by, stage) VALUES ($1, $2, $1, 'to') RETURNING id::text AS id",
        [b, gid],
      )
    ).rows[0] as { id: string }
  ).id;
  return { a, b, gid, inv, cr, gr };
}

type NoticeRow = {
  recipient: string;
  kind: string;
  actor: string | null;
  group?: string | null;
  invitation?: string | null;
  connectionRequest?: string | null;
  groupRequest?: string | null;
};

function notice(r: NoticeRow) {
  return q(
    'INSERT INTO notifications (recipient_peer_id, kind, actor_peer_id, group_id, invitation_id, connection_request_id, group_request_id) VALUES ($1, $2, $3, $4, $5, $6, $7)',
    [
      r.recipient,
      r.kind,
      r.actor,
      r.group ?? null,
      r.invitation ?? null,
      r.connectionRequest ?? null,
      r.groupRequest ?? null,
    ],
  );
}

describe('notifications の種類と参照の列（T3-1-03）', () => {
  it('T3-1: 11種のそれぞれの正しい形は入る（T3-1-03）', async () => {
    const { a, b, gid, inv, cr, gr } = await setup();
    const ok: NoticeRow[] = [
      { recipient: b, kind: 'group_created', actor: a, group: gid },
      { recipient: b, kind: 'group_invitation', actor: a, group: gid, invitation: inv },
      { recipient: a, kind: 'group_invitation_accepted', actor: b, group: gid, invitation: inv },
      { recipient: b, kind: 'connection_request', actor: a, connectionRequest: cr },
      { recipient: a, kind: 'connection_request_accepted', actor: b, connectionRequest: cr },
      { recipient: a, kind: 'group_request_proposed', actor: b, groupRequest: gr },
      { recipient: a, kind: 'group_request_received', actor: b, groupRequest: gr },
      { recipient: a, kind: 'group_request_accepted', actor: b, groupRequest: gr },
      { recipient: b, kind: 'group_request_declined', actor: a, groupRequest: gr },
    ];
    for (const r of ok) await expect(notice(r), r.kind).resolves.toBeDefined();
    const inv2 = (
      (
        await q(
          'INSERT INTO group_invitations (group_id, from_peer_id, to_peer_id, status, responded_at) VALUES ($1, $2, $3, $4, now()) RETURNING id::text AS id',
          [gid, a, b, 'declined'],
        )
      ).rows[0] as { id: string }
    ).id;
    await expect(
      notice({ recipient: a, kind: 'group_invitation_declined', actor: b, group: gid, invitation: inv2 }),
    ).resolves.toBeDefined();
    const cr2 = (
      (
        await q(
          "INSERT INTO connection_requests (from_peer_id, to_peer_id, status, responded_at) VALUES ($1, $2, 'declined', now()) RETURNING id::text AS id",
          [b, a],
        )
      ).rows[0] as { id: string }
    ).id;
    await expect(
      notice({ recipient: b, kind: 'connection_request_declined', actor: a, connectionRequest: cr2 }),
    ).resolves.toBeDefined();
  });

  it('T3-1: 違反 — kind が11種以外、group_created で group_id NULL、connection_request で group_id あり・connection_request_id NULL、group_request_received で group_request_id NULL、group_created で group_request_id あり、group_invitation_accepted で invitation_id NULL（T3-1-03）', async () => {
    const { a, b, gid, inv, cr, gr } = await setup();
    const bad: NoticeRow[] = [
      { recipient: b, kind: 'group_left', actor: a, group: gid },
      { recipient: b, kind: 'group_created', actor: a },
      { recipient: b, kind: 'connection_request', actor: a, group: gid, connectionRequest: cr },
      { recipient: b, kind: 'connection_request', actor: a },
      { recipient: b, kind: 'group_request_received', actor: a },
      { recipient: b, kind: 'group_created', actor: a, group: gid, groupRequest: gr },
      { recipient: a, kind: 'group_invitation_accepted', actor: b, group: gid },
      { recipient: a, kind: 'group_invitation', actor: b, group: gid, invitation: inv, connectionRequest: cr },
    ];
    const failed: string[] = [];
    for (const r of bad) {
      try {
        await notice(r);
        failed.push(`${JSON.stringify(r)} が入った`);
      } catch (e) {
        if ((e as { code?: string }).code !== CHECK_VIOLATION)
          failed.push(`${r.kind}: ${(e as { code?: string }).code}`);
      }
    }
    expect(failed).toEqual([]);
  });

  it('T3-1: actor_peer_id が NULL は違反（23502）（T3-1-03）', async () => {
    const { b, gid } = await setup();
    await expect(notice({ recipient: b, kind: 'group_created', actor: null, group: gid })).rejects.toMatchObject({
      code: NOT_NULL_VIOLATION,
    });
  });

  it('T3-1: 一意 — 同じ invitation_id・kind の2行、同じ connection_request_id・kind の2行、同じ group_request_id・受け取る人・kind の2行は 23505（T3-1-03）', async () => {
    const { a, b, gid, inv, cr, gr } = await setup();
    await notice({ recipient: b, kind: 'group_invitation', actor: a, group: gid, invitation: inv });
    await expect(
      notice({ recipient: b, kind: 'group_invitation', actor: a, group: gid, invitation: inv }),
    ).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
    await notice({ recipient: b, kind: 'connection_request', actor: a, connectionRequest: cr });
    await expect(
      notice({ recipient: b, kind: 'connection_request', actor: a, connectionRequest: cr }),
    ).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
    await notice({ recipient: a, kind: 'group_request_received', actor: b, groupRequest: gr });
    await expect(
      notice({ recipient: a, kind: 'group_request_received', actor: b, groupRequest: gr }),
    ).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
  });

  it('T3-1: 違反しない — 同じ invitation_id で group_invitation と group_invitation_accepted の2行、同じ group_request_id・kind で受け取る人が違う2行（T3-1-03）', async () => {
    const { a, b, gid, inv, gr } = await setup();
    await notice({ recipient: b, kind: 'group_invitation', actor: a, group: gid, invitation: inv });
    await expect(
      notice({ recipient: a, kind: 'group_invitation_accepted', actor: b, group: gid, invitation: inv }),
    ).resolves.toBeDefined();
    await notice({ recipient: a, kind: 'group_request_accepted', actor: b, groupRequest: gr });
    await expect(
      notice({ recipient: b, kind: 'group_request_accepted', actor: a, groupRequest: gr }),
    ).resolves.toBeDefined();
  });
});

describe('ピアグループの名前の一意（FB2-1-05）', () => {
  it('FB2-1: 「abc」と「ＡＢＣ」、「a b」と「a  b」は 23505、「ab」と「a b」は入る。インデックス peer_groups_name_key_uq がある（FB2-1-05）', async () => {
    const a = await peer('テスト 一郎');
    await group('abc', a);
    await expect(group('ＡＢＣ', a)).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
    await group('a b', a);
    await expect(group('a  b', a)).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
    await expect(group('ab', a)).resolves.toBeDefined();
    expect(
      await count(
        "SELECT count(*)::int AS n FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'peer_groups' AND indexname = 'peer_groups_name_key_uq'",
      ),
    ).toBe(1);
  });
});

describe('接続・接続の申請・賛否の制約（PG-7-16）', () => {
  async function base() {
    const a = await peer('テスト 一郎');
    const b = await peer('テスト 二郎');
    const g1 = await group('一の会', a);
    const g2 = await group('二の会', b);
    const [lo, hi] = [g1, g2].sort();
    return { a, b, g1, g2, lo: lo!, hi: hi! };
  }

  type Req = {
    fromPeer?: string | null;
    fromGroup?: string | null;
    toPeer?: string | null;
    toGroup?: string | null;
    by: string;
    stage: string;
    status?: string;
    responded?: boolean;
  };

  function req(r: Req) {
    return q(
      `INSERT INTO group_connection_requests (from_peer_id, from_group_id, to_peer_id, to_group_id, requested_by, stage, status, responded_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, CASE WHEN $8 THEN now() ELSE NULL END) RETURNING id::text AS id`,
      [
        r.fromPeer ?? null,
        r.fromGroup ?? null,
        r.toPeer ?? null,
        r.toGroup ?? null,
        r.by,
        r.stage,
        r.status ?? 'pending',
        r.responded ?? false,
      ],
    );
  }

  async function expectCode(p: Promise<unknown>, code: string, label: string, failed: string[]) {
    try {
      await p;
      failed.push(`${label}: 入った`);
    } catch (e) {
      if ((e as { code?: string }).code !== code) failed.push(`${label}: ${(e as { code?: string }).code}`);
    }
  }

  it('PG-7: peer_group_connections の主キー、group_group_connections の主キーと group_a < group_b（PG-7-16）', async () => {
    const { a, g1, lo, hi } = await base();
    await q('INSERT INTO peer_group_connections (peer_id, group_id) VALUES ($1, $2)', [a, g1]);
    await expect(
      q('INSERT INTO peer_group_connections (peer_id, group_id) VALUES ($1, $2)', [a, g1]),
    ).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
    await expect(
      q('INSERT INTO group_group_connections (group_a, group_b) VALUES ($1, $2)', [hi, lo]),
    ).rejects.toMatchObject({ code: CHECK_VIOLATION });
    await expect(
      q('INSERT INTO group_group_connections (group_a, group_b) VALUES ($1, $1)', [lo]),
    ).rejects.toMatchObject({ code: CHECK_VIOLATION });
    await q('INSERT INTO group_group_connections (group_a, group_b) VALUES ($1, $2)', [lo, hi]);
    await expect(
      q('INSERT INTO group_group_connections (group_a, group_b) VALUES ($1, $2)', [lo, hi]),
    ).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
  });

  it('PG-7: group_connection_requests の CHECK — 両端の数、ピアどうし、同じグループどうし、stage・status の値、from で from_group_id NULL、responded_at と status、accepted で from（PG-7-16）', async () => {
    const { a, b, g1, g2 } = await base();
    const failed: string[] = [];
    await expectCode(
      req({ fromPeer: a, fromGroup: g1, toGroup: g2, by: a, stage: 'to' }),
      CHECK_VIOLATION,
      '申請する側が2つ',
      failed,
    );
    await expectCode(req({ toGroup: g2, by: a, stage: 'to' }), CHECK_VIOLATION, '申請する側が0', failed);
    await expectCode(
      req({ fromPeer: a, toPeer: b, toGroup: g2, by: a, stage: 'to' }),
      CHECK_VIOLATION,
      '相手が2つ',
      failed,
    );
    await expectCode(req({ fromPeer: a, by: a, stage: 'to' }), CHECK_VIOLATION, '相手が0', failed);
    await expectCode(req({ fromPeer: a, toPeer: b, by: a, stage: 'to' }), CHECK_VIOLATION, 'ピアどうし', failed);
    await expectCode(
      req({ fromGroup: g1, toGroup: g1, by: a, stage: 'from' }),
      CHECK_VIOLATION,
      '同じグループどうし',
      failed,
    );
    await expectCode(
      req({ fromPeer: a, toGroup: g2, by: b, stage: 'to' }),
      CHECK_VIOLATION,
      'requested_by がピアの端と違う',
      failed,
    );
    await expectCode(
      req({ fromGroup: g1, toGroup: g2, by: a, stage: 'middle' }),
      CHECK_VIOLATION,
      'stage の値',
      failed,
    );
    await expectCode(
      req({ fromGroup: g1, toGroup: g2, by: a, stage: 'to', status: 'done', responded: true }),
      CHECK_VIOLATION,
      'status の値',
      failed,
    );
    await expectCode(
      req({ fromPeer: a, toGroup: g2, by: a, stage: 'from' }),
      CHECK_VIOLATION,
      'from で from_group_id NULL',
      failed,
    );
    await expectCode(
      req({ fromGroup: g1, toGroup: g2, by: a, stage: 'to', status: 'pending', responded: true }),
      CHECK_VIOLATION,
      'pending で responded_at あり',
      failed,
    );
    await expectCode(
      req({ fromGroup: g1, toGroup: g2, by: a, stage: 'to', status: 'declined' }),
      CHECK_VIOLATION,
      'declined で responded_at なし',
      failed,
    );
    await expectCode(
      req({ fromGroup: g1, toGroup: g2, by: a, stage: 'from', status: 'accepted', responded: true }),
      CHECK_VIOLATION,
      'accepted で from',
      failed,
    );
    expect(failed).toEqual([]);
  });

  it('PG-7: 同じ2者の pending は向きを変えても2行目で 23505。declined と pending は並べられる（PG-7-16）', async () => {
    const { a, b, g1, g2 } = await base();
    await req({ fromGroup: g1, toGroup: g2, by: a, stage: 'to', status: 'declined', responded: true });
    await req({ fromGroup: g1, toGroup: g2, by: a, stage: 'from' });
    await expect(req({ fromGroup: g2, toGroup: g1, by: b, stage: 'from' })).rejects.toMatchObject({
      code: UNIQUE_VIOLATION,
    });
    await req({ fromPeer: a, toGroup: g2, by: a, stage: 'to' });
    await expect(req({ fromGroup: g2, toPeer: a, by: b, stage: 'from' })).rejects.toMatchObject({
      code: UNIQUE_VIOLATION,
    });
  });

  it('PG-7: group_connection_votes の主キー（同じ申請・同じ側・同じ人で 23505、違う側なら入る）と side・vote の値（PG-7-16）', async () => {
    const { a, g1, g2 } = await base();
    const id = ((await req({ fromGroup: g1, toGroup: g2, by: a, stage: 'from' })).rows[0] as { id: string }).id;
    const vote = (side: string, v: string) =>
      q('INSERT INTO group_connection_votes (request_id, side, peer_id, vote) VALUES ($1, $2, $3, $4)', [
        id,
        side,
        a,
        v,
      ]);
    await vote('from', 'approve');
    await expect(vote('from', 'reject')).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
    await expect(vote('to', 'approve')).resolves.toBeDefined();
    const other = await peer('テスト 三郎');
    await expect(
      q('INSERT INTO group_connection_votes (request_id, side, peer_id, vote) VALUES ($1, $2, $3, $4)', [
        id,
        'middle',
        other,
        'approve',
      ]),
    ).rejects.toMatchObject({ code: CHECK_VIOLATION });
    await expect(
      q('INSERT INTO group_connection_votes (request_id, side, peer_id, vote) VALUES ($1, $2, $3, $4)', [
        id,
        'from',
        other,
        'yes',
      ]),
    ).rejects.toMatchObject({ code: CHECK_VIOLATION });
  });

  it('PG-7: ピアグループを消すと、そのグループの接続・申請・賛否の行が消える（CASCADE）（PG-7-16）', async () => {
    const { a, b, g1, g2, lo, hi } = await base();
    await q('INSERT INTO peer_group_connections (peer_id, group_id) VALUES ($1, $2)', [b, g1]);
    await q('INSERT INTO group_group_connections (group_a, group_b) VALUES ($1, $2)', [lo, hi]);
    const id = ((await req({ fromGroup: g1, toGroup: g2, by: a, stage: 'from' })).rows[0] as { id: string }).id;
    await q("INSERT INTO group_connection_votes (request_id, side, peer_id, vote) VALUES ($1, 'from', $2, 'approve')", [
      id,
      a,
    ]);
    await q('DELETE FROM peer_groups WHERE id = $1', [g1]);
    expect(await count('SELECT count(*)::int AS n FROM peer_group_connections')).toBe(0);
    expect(await count('SELECT count(*)::int AS n FROM group_group_connections')).toBe(0);
    expect(await count('SELECT count(*)::int AS n FROM group_connection_requests')).toBe(0);
    expect(await count('SELECT count(*)::int AS n FROM group_connection_votes')).toBe(0);
  });
});
