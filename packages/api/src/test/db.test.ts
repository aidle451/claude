// テスト用 DB ヘルパーのテスト。受入条件 S0-3-11, 12（ADR 0004、data-model §3）
// resolveTestDatabaseUrl は DB 不要の純関数。reset は TEST_DATABASE_URL（scb_test）に対して実行する
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, resolveTestDatabaseUrl } from './db';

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
  ])(
    'S0-3: %s なら、TEST_DATABASE_URL を含み接続 URL を含まない日本語のエラー（S0-3-12）',
    (_label, source) => {
      const err = catchError(() => resolveTestDatabaseUrl(source));
      expect(err.message).toContain('TEST_DATABASE_URL');
      expect(err.message).not.toContain('postgres://');
      expect(err.message).toMatch(JAPANESE);
    },
  );

  it.each([TEST_URL, `${TEST_URL}?sslmode=disable`])(
    'S0-3: %s は例外にならず、渡した値をそのまま返す（S0-3-12）',
    (url) => {
      expect(resolveTestDatabaseUrl({ TEST_DATABASE_URL: url })).toBe(url);
      expect(resolveTestDatabaseUrl({ TEST_DATABASE_URL: url, DATABASE_URL: DEV_URL })).toBe(url);
    },
  );
});

describe('createTestDb().reset', () => {
  const BUSINESS_TABLES = ['peers', 'tags', 'peer_tags', 'connection_requests', 'connections'] as const;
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

  it('S0-3: reset は業務5テーブルをすべて0件にし、drizzle.__drizzle_migrations の件数は変えない（S0-3-11）', async () => {
    const { pool } = testDb;
    await testDb.reset();

    // 業務5テーブルすべてにデータを入れる
    const a = await pool.query<{ id: string }>(
      "INSERT INTO peers (name, subnet) VALUES ('テスト 一郎', 'IT') RETURNING id",
    );
    const b = await pool.query<{ id: string }>(
      "INSERT INTO peers (name, subnet) VALUES ('テスト 二郎', 'IT') RETURNING id",
    );
    const [lo, hi] = [a.rows[0].id, b.rows[0].id].sort();
    const tag = await pool.query<{ id: string }>(
      "INSERT INTO tags (category, name) VALUES ('skill', 'テスト用タグ') RETURNING id",
    );
    await pool.query('INSERT INTO peer_tags (peer_id, tag_id) VALUES ($1, $2)', [lo, tag.rows[0].id]);
    await pool.query('INSERT INTO connections (peer_a, peer_b) VALUES ($1, $2)', [lo, hi]);
    await pool.query(
      "INSERT INTO connection_requests (from_peer_id, to_peer_id, status) VALUES ($1, $2, 'pending')",
      [lo, hi],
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
