// テスト用 DB ヘルパーのテスト。受入条件 S0-3-11, 12（ADR 0004、data-model §3）
// resolveTestDatabaseUrl は DB 不要の純関数。reset は TEST_DATABASE_URL（scb_test）に対して実行する
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BUSINESS_TABLES as SEED_TRUNCATE_TABLES } from '../db/truncate';
import { RESET_DELETE_ORDER, createTestDb, resolveTestDatabaseUrl } from './db';

const JAPANESE = /[ぁ-んァ-ヶ一-龠]/;
const TEST_URL = 'postgres://scb@db:5432/scb_test';
const DEV_URL = 'postgres://scb@db:5432/scb';

/** 例外を投げさせて Error を取り出す（投げなければテストを失敗させる） */
function catchError(fn: () => unknown): Error {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(Error);
    return err as Error;
  }
  throw new Error('例外が発生しませんでした');
}

describe('resolveTestDatabaseUrl', () => {
  it.each<[string, Record<string, string | undefined>]>([
    ['未設定', {}],
    ['undefined', { TEST_DATABASE_URL: undefined }],
    ['空文字', { TEST_DATABASE_URL: '' }],
    ['URL として解析できない値', { TEST_DATABASE_URL: 'x' }],
    ['DB 名が _test で終わらない', { TEST_DATABASE_URL: DEV_URL }],
    ['DB 名が _test で終わらない（問い合わせ文字列付き）', { TEST_DATABASE_URL: `${DEV_URL}?sslmode=disable` }],
    ['DB 名が _test で終わらない（ホスト名が大文字）', { TEST_DATABASE_URL: 'postgres://scb@DB:5432/scb' }],
    ['DATABASE_URL と同じ文字列', { TEST_DATABASE_URL: TEST_URL, DATABASE_URL: TEST_URL }],
    // 判定に使うのは解析した DB 名だけ（ADR 0004、data-model §3）。URL 全体の文字列で調べる実装を検知する
    ['_test が DB 名でなく問い合わせ文字列の中にある', { TEST_DATABASE_URL: `${DEV_URL}?application_name=x_test` }],
    ['_test が DB 名の途中にある（_test で終わらない）', { TEST_DATABASE_URL: 'postgres://scb@db:5432/scb_test_old' }],
    ['DB 名が空', { TEST_DATABASE_URL: 'postgres://scb@db:5432/' }],
  ])('S0-3: %s なら、TEST_DATABASE_URL を含み接続 URL を含まない日本語のエラー（S0-3-12）', (_label, source) => {
    const err = catchError(() => resolveTestDatabaseUrl(source));
    expect(err.message).toContain('TEST_DATABASE_URL');
    expect(err.message).not.toContain('postgres://');
    expect(err.message).toMatch(JAPANESE);
  });

  it.each([TEST_URL, `${TEST_URL}?sslmode=disable`])(
    'S0-3: %s は例外にならず、渡した値をそのまま返す（S0-3-12）',
    (url) => {
      expect(resolveTestDatabaseUrl({ TEST_DATABASE_URL: url })).toBe(url);
      expect(resolveTestDatabaseUrl({ TEST_DATABASE_URL: url, DATABASE_URL: DEV_URL })).toBe(url);
    },
  );
});

describe('createTestDb().reset', () => {
  // Sprint 2 で10テーブル、Sprint 3 で14テーブルになった（data-model §0。ADR 0008・0009・0010）
  const BUSINESS_TABLES = [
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
  let testDb: Awaited<ReturnType<typeof createTestDb>>;

  beforeAll(async () => {
    testDb = await createTestDb();
  });

  afterAll(async () => {
    await testDb?.reset();
    await testDb?.pool.end();
  });

  async function count(table: string): Promise<number> {
    const res = await testDb.pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`);
    return res.rows[0].n;
  }

  it('S0-3: reset は業務14テーブル（Sprint 3 で10から14）をすべて0件にし、drizzle.__drizzle_migrations の件数は変えない（S0-3-11）', async () => {
    const { pool } = testDb;
    await testDb.reset();

    // 業務14テーブルすべてにデータを入れる
    const a = await pool.query<{ id: string }>(
      "INSERT INTO peers (name, subnet) VALUES ('テスト 一郎', 'IT') RETURNING id",
    );
    const b = await pool.query<{ id: string }>(
      "INSERT INTO peers (name, subnet) VALUES ('テスト 二郎', 'IT') RETURNING id",
    );
    const [lo, hi] = [a.rows[0].id, b.rows[0].id].sort();
    const iface = await pool.query<{ id: string }>(
      "INSERT INTO interfaces (category, name) VALUES ('skill', 'テスト用インターフェース') RETURNING id",
    );
    await pool.query('INSERT INTO peer_interfaces (peer_id, interface_id) VALUES ($1, $2)', [lo, iface.rows[0].id]);
    await pool.query('INSERT INTO connections (peer_a, peer_b) VALUES ($1, $2)', [lo, hi]);
    await pool.query("INSERT INTO connection_requests (from_peer_id, to_peer_id, status) VALUES ($1, $2, 'pending')", [
      lo,
      hi,
    ]);
    const grp = await pool.query<{ id: string }>(
      "INSERT INTO peer_groups (name, purpose, created_by) VALUES ('テストの会', '目的', $1) RETURNING id",
      [lo],
    );
    const gid = grp.rows[0].id;
    await pool.query('INSERT INTO peer_group_interfaces (group_id, interface_id) VALUES ($1, $2)', [
      gid,
      iface.rows[0].id,
    ]);
    await pool.query('INSERT INTO peer_group_members (group_id, peer_id) VALUES ($1, $2)', [gid, lo]);
    const inv = await pool.query<{ id: string }>(
      'INSERT INTO group_invitations (group_id, from_peer_id, to_peer_id) VALUES ($1, $2, $3) RETURNING id',
      [gid, lo, hi],
    );
    await pool.query(
      "INSERT INTO notifications (recipient_peer_id, kind, group_id, actor_peer_id, invitation_id) VALUES ($1, 'group_invitation', $2, $3, $4)",
      [hi, gid, lo, inv.rows[0].id],
    );
    // Sprint 3 の4テーブル（data-model §2.12〜§2.15）
    const grp2 = await pool.query<{ id: string }>(
      "INSERT INTO peer_groups (name, purpose, created_by) VALUES ('テストの会2', '目的', $1) RETURNING id",
      [lo],
    );
    const [ga, gb] = [gid, grp2.rows[0].id].sort();
    await pool.query('INSERT INTO peer_group_connections (peer_id, group_id) VALUES ($1, $2)', [hi, gid]);
    await pool.query('INSERT INTO group_group_connections (group_a, group_b) VALUES ($1, $2)', [ga, gb]);
    const gr = await pool.query<{ id: string }>(
      "INSERT INTO group_connection_requests (from_group_id, to_peer_id, requested_by, stage) VALUES ($1, $2, $3, 'from') RETURNING id",
      [grp2.rows[0].id, hi, lo],
    );
    await pool.query(
      "INSERT INTO group_connection_votes (request_id, side, peer_id, vote) VALUES ($1, 'from', $2, 'approve')",
      [gr.rows[0].id, lo],
    );
    for (const table of BUSINESS_TABLES) {
      expect(await count(table), `${table} にデータが入っていない`).toBeGreaterThan(0);
    }

    const migrationsBefore = await count('drizzle.__drizzle_migrations');
    expect(migrationsBefore, 'globalSetup でマイグレーションが適用されていない').toBeGreaterThan(0);

    await testDb.reset();

    for (const table of BUSINESS_TABLES) {
      expect(await count(table), `${table} が空になっていない`).toBe(0);
    }
    expect(await count('drizzle.__drizzle_migrations')).toBe(migrationsBefore);
  });
});

// Sprint 2 サイクル2: テストの reset を TRUNCATE から DELETE に変えた（data-model §3・§3.2、ADR 0004「Sprint 2 サイクル2 追記」）。
// 業務の振る舞いは変わらないので受入条件は無い。上の S0-3-11 の確かめ（10テーブルが空・適用履歴が残る）はそのまま通ることに加えて、
// DELETE の作り（消す順・強いロックを取らない・1つのトランザクション）を確かめる
describe('createTestDb().reset の DELETE（data-model §3.2）', () => {
  let testDb: Awaited<ReturnType<typeof createTestDb>>;

  beforeAll(async () => {
    testDb = await createTestDb();
  });

  afterAll(async () => {
    await testDb?.pool.query('DROP TRIGGER IF EXISTS scb_test_fail_peer_delete ON peers');
    await testDb?.pool.query('DROP FUNCTION IF EXISTS scb_test_fail_delete()');
    await testDb?.reset();
    await testDb?.pool.end();
  });

  it('S0-3: 消す順の一覧は、シードの TRUNCATE の対象（BUSINESS_TABLES）と同じ14テーブルで重複が無い（表を足すスプリントでの書き漏れを防ぐ）（S0-3-11）', () => {
    expect(RESET_DELETE_ORDER).toHaveLength(14);
    expect(new Set(RESET_DELETE_ORDER).size).toBe(RESET_DELETE_ORDER.length);
    expect([...RESET_DELETE_ORDER].sort()).toEqual([...SEED_TRUNCATE_TABLES].sort());
  });

  it('S0-3: 消す順は data-model §3 のとおり（参照する側から順）（S0-3-11）', () => {
    expect([...RESET_DELETE_ORDER]).toEqual([
      'notifications',
      'group_connection_votes',
      'group_connection_requests',
      'group_group_connections',
      'peer_group_connections',
      'group_invitations',
      'peer_group_members',
      'peer_group_interfaces',
      'peer_groups',
      'connections',
      'connection_requests',
      'peer_interfaces',
      'interfaces',
      'peers',
    ]);
  });

  it('S0-3: 消す順の一覧の14テーブルがすべて public スキーマにある（reset はまだ無い表を飛ばすため、ここで表がそろっていることを確かめる。Sprint 3）（S0-3-11）', async () => {
    const res = await testDb.pool.query<{ name: string }>(
      "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'",
    );
    const present = new Set(res.rows.map((r) => r.name));
    expect(RESET_DELETE_ORDER.filter((t) => !present.has(t))).toEqual([]);
  });

  it('S0-3: スキーマのすべての外部キーについて、参照する側の表が参照される側の表より先に消える（CASCADE に頼らない。表を足した時の順の誤りを見つける）（S0-3-11）', async () => {
    const fks = await testDb.pool.query<{ child: string; parent: string }>(
      `SELECT tc.table_name AS child, ccu.table_name AS parent
         FROM information_schema.table_constraints tc
         JOIN information_schema.constraint_column_usage ccu
           ON ccu.constraint_name = tc.constraint_name AND ccu.constraint_schema = tc.constraint_schema
        WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public'`,
    );
    expect(fks.rows.length, '外部キーが見つからない').toBeGreaterThan(0);
    const order = [...RESET_DELETE_ORDER] as string[];
    const wrong = fks.rows
      .filter((r) => r.child !== r.parent)
      .filter((r) => !(order.indexOf(r.child) >= 0 && order.indexOf(r.child) < order.indexOf(r.parent)))
      .map((r) => `${r.child} → ${r.parent}`);
    expect(wrong).toEqual([]);
  });

  it('S0-3: reset は TRUNCATE の強いロックを取らない — ほかの接続が peers を読んだまま（ACCESS SHARE のロックを持ったまま）でも待たずに終わる（S0-3-11）', async () => {
    const other = new pg.Client({ connectionString: resolveTestDatabaseUrl(process.env) });
    await other.connect();
    try {
      await other.query('BEGIN');
      await other.query('SELECT count(*) FROM peers');
      const done = testDb.reset().then(() => 'done' as const);
      const timeout = new Promise<'timeout'>((r) => setTimeout(() => r('timeout'), 3000));
      const result = await Promise.race([done, timeout]);
      // 待っていた時は、相手のトランザクションを終わらせてから reset の終わりを待つ（後片付け）
      await other.query('ROLLBACK');
      await done;
      expect(result, 'reset がほかの接続の読み取りのロックを待った（TRUNCATE の強いロックを取っている）').toBe('done');
    } finally {
      await other.query('ROLLBACK').catch(() => undefined);
      await other.end();
    }
  });

  it('S0-3: reset は1つのトランザクション — 最後の peers の DELETE が失敗したら、先に消したお知らせ等も残る（S0-3-11）', async () => {
    const { pool } = testDb;
    await testDb.reset();
    const a = await pool.query<{ id: string }>(
      "INSERT INTO peers (name, subnet) VALUES ('テスト 三郎', 'IT') RETURNING id",
    );
    const b = await pool.query<{ id: string }>(
      "INSERT INTO peers (name, subnet) VALUES ('テスト 四郎', 'IT') RETURNING id",
    );
    const grp = await pool.query<{ id: string }>(
      "INSERT INTO peer_groups (name, purpose, created_by) VALUES ('残る会', '目的', $1) RETURNING id",
      [a.rows[0].id],
    );
    await pool.query(
      "INSERT INTO notifications (recipient_peer_id, kind, group_id, actor_peer_id) VALUES ($1, 'group_created', $2, $3)",
      [b.rows[0].id, grp.rows[0].id, a.rows[0].id],
    );
    // 前の実行が途中で止まって残ったトリガー・関数があっても作り直せるように、先に消す（global-setup でも消している）
    await pool.query('DROP TRIGGER IF EXISTS scb_test_fail_peer_delete ON peers');
    await pool.query(
      "CREATE OR REPLACE FUNCTION scb_test_fail_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'テストのための失敗'; END $$",
    );
    await pool.query(
      'CREATE TRIGGER scb_test_fail_peer_delete BEFORE DELETE ON peers FOR EACH ROW EXECUTE FUNCTION scb_test_fail_delete()',
    );
    try {
      await expect(testDb.reset()).rejects.toThrow();
      const n = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM notifications');
      expect(n.rows[0].n, '途中まで消えた（1つのトランザクションになっていない）').toBe(1);
      const p = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM peer_groups');
      expect(p.rows[0].n).toBe(1);
    } finally {
      await pool.query('DROP TRIGGER IF EXISTS scb_test_fail_peer_delete ON peers');
      await pool.query('DROP FUNCTION IF EXISTS scb_test_fail_delete()');
    }
    await testDb.reset();
    const after = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM peers');
    expect(after.rows[0].n).toBe(0);
  });
});
