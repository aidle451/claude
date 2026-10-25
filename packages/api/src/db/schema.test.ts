// DB スキーマの制約のテスト。TEST_DATABASE_URL（scb_test）に対して実行する
// 受入条件 S0-4-01〜05, 20〜23, 25（data-model §2）。S0-1-07（手動）の補助として5テーブルの存在も確かめる
// 制約は DB が拒否することを確かめるため、SQL を直接実行し SQLSTATE で判定する
//   23514 = CHECK 制約違反、23505 = 一意制約違反、23503 = 外部キー違反
import { getTableName } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from '../test/db';
import * as schema from './schema';

const CHECK_VIOLATION = '23514';
const UNIQUE_VIOLATION = '23505';
const FOREIGN_KEY_VIOLATION = '23503';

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

/** ピアを1人作って id（小文字の uuid 正規形）を返す */
async function insertPeer(name: string, subnet = 'IT'): Promise<string> {
  const res = await testDb.pool.query<{ id: string }>(
    'INSERT INTO peers (name, subnet) VALUES ($1, $2) RETURNING id',
    [name, subnet],
  );
  return res.rows[0].id.toLowerCase();
}

/** ピアを2人作り、id を小文字の正規形で文字列比較して小さい方を a、大きい方を b として返す（data-model §2.5） */
async function insertTwoPeers(): Promise<{ a: string; b: string }> {
  const x = await insertPeer('テスト 一郎');
  const y = await insertPeer('テスト 二郎');
  const [a, b] = [x, y].sort();
  return { a, b };
}

async function insertRequest(
  from: string,
  to: string,
  status: string,
  responded: boolean,
): Promise<unknown> {
  return testDb.pool.query(
    `INSERT INTO connection_requests (from_peer_id, to_peer_id, status, responded_at)
     VALUES ($1, $2, $3, ${responded ? 'now()' : 'NULL'})`,
    [from, to, status],
  );
}

describe('テーブル', () => {
  it('S0-1: schema は業務5テーブルを data-model §0 の名前で公開し、scb_test に5テーブルがある（S0-1-07）', async () => {
    expect(getTableName(schema.peers)).toBe('peers');
    expect(getTableName(schema.tags)).toBe('tags');
    expect(getTableName(schema.peerTags)).toBe('peer_tags');
    expect(getTableName(schema.connectionRequests)).toBe('connection_requests');
    expect(getTableName(schema.connections)).toBe('connections');

    const res = await testDb.pool.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'",
    );
    const names = res.rows.map((r) => r.table_name);
    expect(names).toEqual(
      expect.arrayContaining(['peers', 'tags', 'peer_tags', 'connection_requests', 'connections']),
    );
  });
});

describe('connections の制約', () => {
  it('S0-4: (peer_a=a, peer_b=b) は保存でき、(peer_a=b, peer_b=a) は拒否される（S0-4-01）', async () => {
    const { a, b } = await insertTwoPeers();
    await expect(
      testDb.pool.query('INSERT INTO connections (peer_a, peer_b) VALUES ($1, $2)', [b, a]),
    ).rejects.toMatchObject({ code: CHECK_VIOLATION });
    await expect(
      testDb.pool.query('INSERT INTO connections (peer_a, peer_b) VALUES ($1, $2)', [a, b]),
    ).resolves.toBeDefined();
  });

  it('S0-4: 同じピア同士 (a, a) は拒否される（S0-4-01）', async () => {
    const { a } = await insertTwoPeers();
    await expect(
      testDb.pool.query('INSERT INTO connections (peer_a, peer_b) VALUES ($1, $2)', [a, a]),
    ).rejects.toMatchObject({ code: CHECK_VIOLATION });
  });
});

describe('connection_requests の制約', () => {
  it('S0-4: a→b の pending があるとき、a→b の pending をもう1件入れると拒否される（S0-4-02）', async () => {
    const { a, b } = await insertTwoPeers();
    await insertRequest(a, b, 'pending', false);
    await expect(insertRequest(a, b, 'pending', false)).rejects.toMatchObject({
      code: UNIQUE_VIOLATION,
    });
  });

  it('S0-4: a→b の pending があるとき、逆向き b→a の pending を入れると拒否される（S0-4-25）', async () => {
    const { a, b } = await insertTwoPeers();
    await insertRequest(a, b, 'pending', false);
    await expect(insertRequest(b, a, 'pending', false)).rejects.toMatchObject({
      code: UNIQUE_VIOLATION,
    });
  });

  it('S0-4: 大きい id から小さい id への pending があるとき、逆向きの pending も拒否される（S0-4-25）', async () => {
    const { a, b } = await insertTwoPeers();
    await insertRequest(b, a, 'pending', false);
    await expect(insertRequest(a, b, 'pending', false)).rejects.toMatchObject({
      code: UNIQUE_VIOLATION,
    });
  });

  it('S0-4: a→b が declined なら a→b の pending を作れ、続けて b→a の declined（responded_at あり）も作れる（S0-4-03）', async () => {
    const { a, b } = await insertTwoPeers();
    await insertRequest(a, b, 'declined', true);
    await expect(insertRequest(a, b, 'pending', false)).resolves.toBeDefined();
    await expect(insertRequest(b, a, 'declined', true)).resolves.toBeDefined();
    const res = await testDb.pool.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM connection_requests',
    );
    expect(res.rows[0].n).toBe(3);
  });

  it('S0-4: pending 以外（accepted / cancelled）は同じ組で何件でも作れる（S0-4-03）', async () => {
    const { a, b } = await insertTwoPeers();
    await insertRequest(a, b, 'accepted', true);
    await expect(insertRequest(a, b, 'accepted', true)).resolves.toBeDefined();
    await expect(insertRequest(b, a, 'cancelled', true)).resolves.toBeDefined();
    await expect(insertRequest(b, a, 'cancelled', true)).resolves.toBeDefined();
  });

  it('S0-4: status が4状態以外（unknown）なら拒否される（S0-4-20）', async () => {
    const { a, b } = await insertTwoPeers();
    await expect(insertRequest(a, b, 'unknown', true)).rejects.toMatchObject({
      code: CHECK_VIOLATION,
    });
    await expect(insertRequest(a, b, 'unknown', false)).rejects.toMatchObject({
      code: CHECK_VIOLATION,
    });
  });

  it('S0-4: status は pending / accepted / declined / cancelled の4状態なら保存できる（S0-4-20）', async () => {
    const { a, b } = await insertTwoPeers();
    await expect(insertRequest(a, b, 'pending', false)).resolves.toBeDefined();
    await expect(insertRequest(a, b, 'accepted', true)).resolves.toBeDefined();
    await expect(insertRequest(a, b, 'declined', true)).resolves.toBeDefined();
    await expect(insertRequest(a, b, 'cancelled', true)).resolves.toBeDefined();
  });

  it('S0-4: from_peer_id と to_peer_id が同じ申請（自分宛）は拒否される（S0-4-21）', async () => {
    const { a } = await insertTwoPeers();
    await expect(insertRequest(a, a, 'pending', false)).rejects.toMatchObject({
      code: CHECK_VIOLATION,
    });
    await expect(insertRequest(a, a, 'declined', true)).rejects.toMatchObject({
      code: CHECK_VIOLATION,
    });
  });

  it('S0-4: pending で responded_at ありは拒否、accepted で responded_at なしも拒否、accepted で responded_at ありは成功（S0-4-22）', async () => {
    const { a, b } = await insertTwoPeers();
    await expect(insertRequest(a, b, 'pending', true)).rejects.toMatchObject({
      code: CHECK_VIOLATION,
    });
    await expect(insertRequest(a, b, 'accepted', false)).rejects.toMatchObject({
      code: CHECK_VIOLATION,
    });
    await expect(insertRequest(a, b, 'accepted', true)).resolves.toBeDefined();
  });

  it('S0-4: status と responded_at を省略すると pending・NULL で保存できる（既定値が制約を満たす）（S0-4-22）', async () => {
    const { a, b } = await insertTwoPeers();
    const res = await testDb.pool.query<{ status: string; responded_at: Date | null }>(
      'INSERT INTO connection_requests (from_peer_id, to_peer_id) VALUES ($1, $2) RETURNING status, responded_at',
      [a, b],
    );
    expect(res.rows[0]).toEqual({ status: 'pending', responded_at: null });
  });
});

describe('tags の制約', () => {
  it('S0-4: category が thought / skill / activity 以外（other）なら拒否される（S0-4-04）', async () => {
    await expect(
      testDb.pool.query("INSERT INTO tags (category, name) VALUES ('other', 'テスト用タグ')"),
    ).rejects.toMatchObject({ code: CHECK_VIOLATION });
  });

  it('S0-4: category が thought / skill / activity なら保存できる（S0-4-04）', async () => {
    for (const category of ['thought', 'skill', 'activity']) {
      await expect(
        testDb.pool.query('INSERT INTO tags (category, name) VALUES ($1, $2)', [category, `タグ_${category}`]),
      ).resolves.toBeDefined();
    }
  });

  it('S0-4: 同じ category・同じ name のタグをもう1件入れると拒否される（category が違えば保存できる）（S0-4-05）', async () => {
    await testDb.pool.query("INSERT INTO tags (category, name) VALUES ('skill', '重複タグ')");
    await expect(
      testDb.pool.query("INSERT INTO tags (category, name) VALUES ('skill', '重複タグ')"),
    ).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
    await expect(
      testDb.pool.query("INSERT INTO tags (category, name) VALUES ('activity', '重複タグ')"),
    ).resolves.toBeDefined();
  });
});

describe('外部キー（data-model §1: ON DELETE CASCADE）', () => {
  // どのテーブルにも存在しない uuid（reset 直後のため peers・tags にこの id は無い）
  const MISSING_ID = '00000000-0000-4000-8000-000000000000';

  async function insertTag(name: string): Promise<string> {
    const res = await testDb.pool.query<{ id: string }>(
      "INSERT INTO tags (category, name) VALUES ('skill', $1) RETURNING id",
      [name],
    );
    return res.rows[0].id;
  }

  async function count(table: string, where: string, params: unknown[]): Promise<number> {
    const res = await testDb.pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM ${table} WHERE ${where}`,
      params,
    );
    return res.rows[0].n;
  }

  it('S0-4: 存在しない uuid を connections の peer_a / peer_b に入れると 23503 で拒否される（S0-4-27）', async () => {
    const p = await insertPeer('テスト 一郎');
    // CHECK (peer_a < peer_b) を満たす向きで入れ、外部キーだけで拒否されることを確かめる
    const [lo, hi] = [p, MISSING_ID].sort();
    await expect(
      testDb.pool.query('INSERT INTO connections (peer_a, peer_b) VALUES ($1, $2)', [lo, hi]),
    ).rejects.toMatchObject({ code: FOREIGN_KEY_VIOLATION });
  });

  it('S0-4: 存在しない uuid を connection_requests の from / to に入れると 23503 で拒否される（S0-4-27）', async () => {
    const p = await insertPeer('テスト 一郎');
    await expect(insertRequest(MISSING_ID, p, 'pending', false)).rejects.toMatchObject({
      code: FOREIGN_KEY_VIOLATION,
    });
    await expect(insertRequest(p, MISSING_ID, 'pending', false)).rejects.toMatchObject({
      code: FOREIGN_KEY_VIOLATION,
    });
  });

  it('S0-4: 存在しない uuid を peer_tags の peer_id / tag_id に入れると 23503 で拒否される（S0-4-27）', async () => {
    const p = await insertPeer('テスト 一郎');
    const t = await insertTag('外部キー確認タグ');
    await expect(
      testDb.pool.query('INSERT INTO peer_tags (peer_id, tag_id) VALUES ($1, $2)', [MISSING_ID, t]),
    ).rejects.toMatchObject({ code: FOREIGN_KEY_VIOLATION });
    await expect(
      testDb.pool.query('INSERT INTO peer_tags (peer_id, tag_id) VALUES ($1, $2)', [p, MISSING_ID]),
    ).rejects.toMatchObject({ code: FOREIGN_KEY_VIOLATION });
  });

  it('S0-4: ピアを1人消すと、そのピアの peer_tags・connections・connection_requests が消え、ほかのピアの行は残る（S0-4-28）', async () => {
    const x = await insertPeer('テスト 一郎');
    const y = await insertPeer('テスト 二郎');
    const z = await insertPeer('テスト 三郎');
    const t = await insertTag('削除確認タグ');
    for (const p of [x, y, z]) {
      await testDb.pool.query('INSERT INTO peer_tags (peer_id, tag_id) VALUES ($1, $2)', [p, t]);
    }
    const pair = (p: string, q: string) => [p, q].sort();
    // x を含むつながり・申請（x が from 側・to 側・peer_a 側・peer_b 側のどれでも消えること）
    await testDb.pool.query('INSERT INTO connections (peer_a, peer_b) VALUES ($1, $2)', pair(x, y));
    await testDb.pool.query('INSERT INTO connections (peer_a, peer_b) VALUES ($1, $2)', pair(x, z));
    await insertRequest(x, y, 'accepted', true);
    await insertRequest(z, x, 'pending', false);
    // x を含まない行（残るはず）
    await testDb.pool.query('INSERT INTO connections (peer_a, peer_b) VALUES ($1, $2)', pair(y, z));
    await insertRequest(y, z, 'pending', false);

    await testDb.pool.query('DELETE FROM peers WHERE id = $1', [x]);

    expect(await count('peer_tags', 'peer_id = $1', [x])).toBe(0);
    expect(await count('connections', 'peer_a = $1 OR peer_b = $1', [x])).toBe(0);
    expect(await count('connection_requests', 'from_peer_id = $1 OR to_peer_id = $1', [x])).toBe(0);

    expect(await count('peer_tags', 'peer_id = ANY($1::uuid[])', [[y, z]])).toBe(2);
    expect(await count('connections', 'true', [])).toBe(1);
    expect(await count('connections', 'peer_a = $1 AND peer_b = $2', pair(y, z))).toBe(1);
    expect(await count('connection_requests', 'true', [])).toBe(1);
    expect(await count('connection_requests', 'from_peer_id = $1 AND to_peer_id = $2', [y, z])).toBe(1);
    expect(await count('peers', 'true', [])).toBe(2);
    expect(await count('tags', 'id = $1', [t])).toBe(1);
  });
});

describe('空文字の禁止', () => {
  it('S0-4: peers の name が空文字なら拒否される（S0-4-23）', async () => {
    await expect(
      testDb.pool.query("INSERT INTO peers (name, subnet) VALUES ('', 'IT')"),
    ).rejects.toMatchObject({ code: CHECK_VIOLATION });
  });

  it('S0-4: peers の subnet が空文字なら拒否される（S0-4-23）', async () => {
    await expect(
      testDb.pool.query("INSERT INTO peers (name, subnet) VALUES ('テスト 三郎', '')"),
    ).rejects.toMatchObject({ code: CHECK_VIOLATION });
  });

  it('S0-4: tags の name が空文字なら拒否される（S0-4-23）', async () => {
    await expect(
      testDb.pool.query("INSERT INTO tags (category, name) VALUES ('skill', '')"),
    ).rejects.toMatchObject({ code: CHECK_VIOLATION });
  });
});
