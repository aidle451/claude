// Sprint 2 で足したテーブルの制約のテスト。受入条件 PG-2-08・PG-4-10・PG-3-08（data-model §2.7〜§2.11）
// 制約は DB が拒否することを確かめるため、SQL を直接実行し SQLSTATE で判定する
//   23514 = CHECK 制約違反、23505 = 一意制約違反、23503 = 外部キー違反、23502 = NOT NULL 違反
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from '../test/db';

const CHECK_VIOLATION = '23514';
const UNIQUE_VIOLATION = '23505';
const FOREIGN_KEY_VIOLATION = '23503';

/** どのテーブルにも存在しない uuid */
const MISSING_ID = '00000000-0000-4000-8000-000000000000';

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

async function insertMemberPeer(name: string): Promise<string> {
  const res = await testDb.pool.query<{ id: string }>(
    "INSERT INTO peers (name, subnet) VALUES ($1, 'IT') RETURNING id::text AS id",
    [name],
  );
  return res.rows[0]!.id;
}

async function insertInterface(name: string): Promise<string> {
  const res = await testDb.pool.query<{ id: string }>(
    "INSERT INTO interfaces (category, name) VALUES ('skill', $1) RETURNING id::text AS id",
    [name],
  );
  return res.rows[0]!.id;
}

async function insertGroupRow(createdBy: string, name = 'テストの会', purpose = '目的'): Promise<string> {
  const res = await testDb.pool.query<{ id: string }>(
    'INSERT INTO peer_groups (name, purpose, created_by) VALUES ($1, $2, $3) RETURNING id::text AS id',
    [name, purpose, createdBy],
  );
  return res.rows[0]!.id;
}

async function insertInvitation(
  groupId: string,
  from: string,
  to: string,
  status = 'pending',
  responded = status !== 'pending',
): Promise<string> {
  const res = await testDb.pool.query<{ id: string }>(
    `INSERT INTO group_invitations (group_id, from_peer_id, to_peer_id, status, responded_at)
     VALUES ($1, $2, $3, $4, ${responded ? 'now()' : 'NULL'}) RETURNING id::text AS id`,
    [groupId, from, to, status],
  );
  return res.rows[0]!.id;
}

async function count(table: string, where = 'true', params: unknown[] = []): Promise<number> {
  const res = await testDb.pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table} WHERE ${where}`, params);
  return res.rows[0]!.n;
}

describe('peer_groups・peer_group_interfaces・peer_group_members の制約（PG-2-08）', () => {
  it('PG-2: peer_groups の name・purpose が空文字なら拒否され、空でなければ保存できる（PG-2-08）', async () => {
    const a = await insertMemberPeer('テスト 一郎');
    await expect(insertGroupRow(a, '', '目的')).rejects.toMatchObject({ code: CHECK_VIOLATION });
    await expect(insertGroupRow(a, '名前', '')).rejects.toMatchObject({ code: CHECK_VIOLATION });
    await expect(insertGroupRow(a, '名前', '目的')).resolves.toBeDefined();
  });

  it('PG-2: peer_groups の created_by に存在しない uuid を入れると 23503（PG-2-08）', async () => {
    await expect(insertGroupRow(MISSING_ID)).rejects.toMatchObject({ code: FOREIGN_KEY_VIOLATION });
  });

  // Sprint 3 で置き換え（FB2-1-05）: 名前は一意。詳しくは schema-sprint3.test.ts
  it('PG-2: 同じ名前のグループの2行目は 23505（Sprint 3 の FB2-1 で置き換え）（PG-2-08・PG-2-09）', async () => {
    const a = await insertMemberPeer('テスト 一郎');
    await insertGroupRow(a, '同じ名前');
    await expect(insertGroupRow(a, '同じ名前')).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
    expect(await count('peer_groups')).toBe(1);
  });

  it('PG-2: peer_group_interfaces の (group_id, interface_id) は主キー（同じ組を2回で 23505）、外部キーは両方とも存在が要る（PG-2-08）', async () => {
    const a = await insertMemberPeer('テスト 一郎');
    const gid = await insertGroupRow(a);
    const i = await insertInterface('t');
    await q('INSERT INTO peer_group_interfaces (group_id, interface_id) VALUES ($1, $2)', [gid, i]);
    await expect(
      q('INSERT INTO peer_group_interfaces (group_id, interface_id) VALUES ($1, $2)', [gid, i]),
    ).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
    await expect(
      q('INSERT INTO peer_group_interfaces (group_id, interface_id) VALUES ($1, $2)', [MISSING_ID, i]),
    ).rejects.toMatchObject({ code: FOREIGN_KEY_VIOLATION });
    await expect(
      q('INSERT INTO peer_group_interfaces (group_id, interface_id) VALUES ($1, $2)', [gid, MISSING_ID]),
    ).rejects.toMatchObject({ code: FOREIGN_KEY_VIOLATION });
  });

  it('PG-2: peer_group_members の (group_id, peer_id) は主キー（同じ人が同じグループに2回入らない）。joined_at は既定値で入る（PG-2-08）', async () => {
    const a = await insertMemberPeer('テスト 一郎');
    const gid = await insertGroupRow(a);
    const res = await testDb.pool.query<{ joined_at: Date | null }>(
      'INSERT INTO peer_group_members (group_id, peer_id) VALUES ($1, $2) RETURNING joined_at',
      [gid, a],
    );
    expect(res.rows[0]!.joined_at).toBeInstanceOf(Date);
    await expect(
      q('INSERT INTO peer_group_members (group_id, peer_id) VALUES ($1, $2)', [gid, a]),
    ).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
    await expect(
      q('INSERT INTO peer_group_members (group_id, peer_id) VALUES ($1, $2)', [gid, MISSING_ID]),
    ).rejects.toMatchObject({ code: FOREIGN_KEY_VIOLATION });
  });

  it('PG-2: ピアを消すと、そのピアのメンバーの行と、そのピアが作ったグループ（とそのインターフェース・メンバー）が消え、ほかのグループは残る（CASCADE）（PG-2-08）', async () => {
    const a = await insertMemberPeer('テスト 一郎');
    const b = await insertMemberPeer('テスト 二郎');
    const i = await insertInterface('t');
    const ga = await insertGroupRow(a, 'A の会');
    const gb = await insertGroupRow(b, 'B の会');
    for (const [gid, members] of [
      [ga, [a, b]],
      [gb, [b, a]],
    ] as const) {
      for (const m of members) await q('INSERT INTO peer_group_members (group_id, peer_id) VALUES ($1, $2)', [gid, m]);
      await q('INSERT INTO peer_group_interfaces (group_id, interface_id) VALUES ($1, $2)', [gid, i]);
    }

    await q('DELETE FROM peers WHERE id = $1', [a]);

    expect(await count('peer_groups', 'id = $1', [ga])).toBe(0);
    expect(await count('peer_group_members', 'group_id = $1', [ga])).toBe(0);
    expect(await count('peer_group_interfaces', 'group_id = $1', [ga])).toBe(0);
    expect(await count('peer_group_members', 'peer_id = $1', [a])).toBe(0);
    // b が作ったグループは残り、b のメンバーの行も残る
    expect(await count('peer_groups', 'id = $1', [gb])).toBe(1);
    expect(await count('peer_group_members', 'group_id = $1 AND peer_id = $2', [gb, b])).toBe(1);
    expect(await count('peer_group_interfaces', 'group_id = $1', [gb])).toBe(1);
  });
});

describe('group_invitations の制約（PG-4-10）', () => {
  async function setup() {
    const a = await insertMemberPeer('テスト 一郎');
    const b = await insertMemberPeer('テスト 二郎');
    const c = await insertMemberPeer('テスト 三郎');
    const gid = await insertGroupRow(a);
    return { a, b, c, gid };
  }

  it('PG-4: status は pending・accepted・declined なら保存でき、cancelled・unknown は 23514（PG-4-10）', async () => {
    const { a, b, gid } = await setup();
    await expect(insertInvitation(gid, a, b, 'cancelled')).rejects.toMatchObject({ code: CHECK_VIOLATION });
    await expect(insertInvitation(gid, a, b, 'unknown')).rejects.toMatchObject({ code: CHECK_VIOLATION });
    await expect(insertInvitation(gid, a, b, 'accepted')).resolves.toBeDefined();
    await expect(insertInvitation(gid, a, b, 'declined')).resolves.toBeDefined();
    await expect(insertInvitation(gid, a, b, 'pending')).resolves.toBeDefined();
  });

  it('PG-4: from_peer_id = to_peer_id（自分を誘う）は 23514（PG-4-10）', async () => {
    const { a, gid } = await setup();
    await expect(insertInvitation(gid, a, a, 'pending')).rejects.toMatchObject({ code: CHECK_VIOLATION });
  });

  it('PG-4: status と responded_at の整合（pending で responded_at あり・declined で無しは 23514）。省略すると pending・NULL（PG-4-10）', async () => {
    const { a, b, gid } = await setup();
    await expect(insertInvitation(gid, a, b, 'pending', true)).rejects.toMatchObject({ code: CHECK_VIOLATION });
    await expect(insertInvitation(gid, a, b, 'declined', false)).rejects.toMatchObject({ code: CHECK_VIOLATION });
    await expect(insertInvitation(gid, a, b, 'accepted', false)).rejects.toMatchObject({ code: CHECK_VIOLATION });
    const res = await testDb.pool.query<{ status: string; responded_at: Date | null }>(
      'INSERT INTO group_invitations (group_id, from_peer_id, to_peer_id) VALUES ($1, $2, $3) RETURNING status, responded_at',
      [gid, a, b],
    );
    expect(res.rows[0]).toEqual({ status: 'pending', responded_at: null });
  });

  it('PG-4: 同じグループ・同じ相手の pending を2行入れると 23505（誘った人が違っても）。declined と pending は並べられ、別のグループなら pending を並べられる（PG-4-10）', async () => {
    const { a, b, c, gid } = await setup();
    await insertInvitation(gid, a, b, 'declined');
    await expect(insertInvitation(gid, a, b, 'pending')).resolves.toBeDefined();
    await expect(insertInvitation(gid, a, b, 'pending')).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
    await expect(insertInvitation(gid, c, b, 'pending')).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
    const other = await insertGroupRow(c, '別の会');
    await expect(insertInvitation(other, c, b, 'pending')).resolves.toBeDefined();
  });

  it('PG-4: 部分ユニークの制約名は group_invitations_pending_uq（23505 → 409 に変える時に使う。data-model §2.10）（PG-4-10）', async () => {
    const { a, b, gid } = await setup();
    await insertInvitation(gid, a, b, 'pending');
    await expect(insertInvitation(gid, a, b, 'pending')).rejects.toMatchObject({
      code: UNIQUE_VIOLATION,
      constraint: 'group_invitations_pending_uq',
    });
  });

  it('PG-4: group_id・from・to の外部キー（存在しない uuid は 23503）（PG-4-10）', async () => {
    const { a, b, gid } = await setup();
    await expect(insertInvitation(MISSING_ID, a, b)).rejects.toMatchObject({ code: FOREIGN_KEY_VIOLATION });
    await expect(insertInvitation(gid, MISSING_ID, b)).rejects.toMatchObject({ code: FOREIGN_KEY_VIOLATION });
    await expect(insertInvitation(gid, a, MISSING_ID)).rejects.toMatchObject({ code: FOREIGN_KEY_VIOLATION });
  });
});

describe('notifications の制約（PG-3-08）', () => {
  async function setup() {
    const a = await insertMemberPeer('テスト 一郎');
    const b = await insertMemberPeer('テスト 二郎');
    const gid = await insertGroupRow(a);
    const inv = await insertInvitation(gid, a, b, 'pending');
    return { a, b, gid, inv };
  }

  function insertNotice(recipient: string, kind: string, gid: string, actor: string, invitationId: string | null) {
    return q(
      'INSERT INTO notifications (recipient_peer_id, kind, group_id, actor_peer_id, invitation_id) VALUES ($1, $2, $3, $4, $5)',
      [recipient, kind, gid, actor, invitationId],
    );
  }

  it('PG-3: kind は group_created・group_invitation なら保存でき、定義の無い値（group_left）は 23514（Sprint 3 で connection_request が種類に入ったため例を読み替え）（PG-3-08）', async () => {
    const { a, b, gid, inv } = await setup();
    await expect(insertNotice(b, 'group_left', gid, a, null)).rejects.toMatchObject({
      code: CHECK_VIOLATION,
    });
    await expect(insertNotice(b, 'group_created', gid, a, null)).resolves.toBeDefined();
    await expect(insertNotice(b, 'group_invitation', gid, a, inv)).resolves.toBeDefined();
  });

  it('PG-3: kind と invitation_id の整合（group_created で invitation_id あり・group_invitation で無しは 23514）（PG-3-08）', async () => {
    const { a, b, gid, inv } = await setup();
    await expect(insertNotice(b, 'group_created', gid, a, inv)).rejects.toMatchObject({ code: CHECK_VIOLATION });
    await expect(insertNotice(b, 'group_invitation', gid, a, null)).rejects.toMatchObject({ code: CHECK_VIOLATION });
  });

  it('PG-3: 同じ受け手・同じグループの group_created を2行入れると 23505。受け手が違えば入る（PG-3-08）', async () => {
    const { a, b, gid } = await setup();
    await insertNotice(b, 'group_created', gid, a, null);
    await expect(insertNotice(b, 'group_created', gid, a, null)).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
    const c = await insertMemberPeer('テスト 三郎');
    await expect(insertNotice(c, 'group_created', gid, a, null)).resolves.toBeDefined();
  });

  it('PG-3: 同じ invitation_id・同じ kind を2行入れると 23505（Sprint 3 の読み替え: 種類が違えば並べられる。T3-1-03）（PG-3-08）', async () => {
    const { a, b, gid, inv } = await setup();
    await insertNotice(b, 'group_invitation', gid, a, inv);
    await expect(insertNotice(b, 'group_invitation', gid, a, inv)).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
  });

  it('PG-3: read_at は既定で NULL（未読）、created_at は既定で入る（PG-3-08）', async () => {
    const { a, b, gid } = await setup();
    const res = await testDb.pool.query<{ read_at: Date | null; created_at: Date | null }>(
      "INSERT INTO notifications (recipient_peer_id, kind, group_id, actor_peer_id) VALUES ($1, 'group_created', $2, $3) RETURNING read_at, created_at",
      [b, gid, a],
    );
    expect(res.rows[0]!.read_at).toBeNull();
    expect(res.rows[0]!.created_at).toBeInstanceOf(Date);
  });
});
