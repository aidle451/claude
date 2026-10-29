// Sprint 3 のマイグレーション（0002）の既存データの直しのテスト。受入条件 T3-1-04・FB2-1-06（data-model §3.3 の3・4・6 (d)）
// 作り方（data-model §3.3 の 6 (d)）: マイグレーションのフォルダを一時的な場所に写し、_journal.json を 0000・0001 だけにした版を作る。
// テスト専用の空の DB（名前は _test で終わる。テストの中で作って最後に消す。S0-1-50 と同じ扱い）にその版を当て、
// Sprint 2 の状態のデータを入れてから、全部の版（0002 まで）を runMigrations で当てる
import { randomBytes } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { call, expectError, login, makeApp } from '../test/app-helpers';
import { resolveTestDatabaseUrl } from '../test/db';
import { type GraphG, insertGraphG, insertGraphGPlus, insertGroup } from '../test/graph-g';
import { createDb } from './client';
import { MIGRATIONS_FOLDER, runMigrations } from './migrate';

const created: string[] = [];
const pools: pg.Pool[] = [];
const workDirs: string[] = [];
let admin: pg.Pool;

function urlFor(dbName: string): string {
  const url = new URL(resolveTestDatabaseUrl(process.env));
  url.pathname = `/${dbName}`;
  return url.toString();
}

/** 0000・0001 だけの版のマイグレーションのフォルダを作る */
function sprint2Folder(): string {
  const work = mkdtempSync(join(tmpdir(), 'scb-s3mig-'));
  workDirs.push(work);
  cpSync(MIGRATIONS_FOLDER, work, { recursive: true });
  const journalPath = join(work, 'meta', '_journal.json');
  const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: { tag: string }[] };
  journal.entries = journal.entries.filter((e) => e.tag.startsWith('0000') || e.tag.startsWith('0001'));
  expect(journal.entries).toHaveLength(2);
  writeFileSync(journalPath, JSON.stringify(journal, null, 2));
  return work;
}

/** 空の一時 DB に 0000・0001 を当て、その DB の接続を返す */
async function sprint2Database() {
  const name = `scb_s3mig_${process.pid}_${randomBytes(4).toString('hex')}_test`;
  await admin.query(`CREATE DATABASE "${name}"`);
  created.push(name);
  const conn = createDb(urlFor(name));
  pools.push(conn.pool);
  const client = await conn.pool.connect();
  try {
    await migrate(drizzle(client), { migrationsFolder: sprint2Folder() });
  } finally {
    client.release();
  }
  return conn;
}

/** 全部の版（0002 まで）を当てる。0002 が無い間（実装の前）は何もしない */
async function migrateAll(pool: pg.Pool) {
  await runMigrations(pool);
  const tags = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations');
  expect(tags.rows[0]!.n, '0002 が適用されていない（マイグレーションがまだ無い）').toBeGreaterThanOrEqual(3);
}

beforeAll(async () => {
  admin = createDb(resolveTestDatabaseUrl(process.env)).pool;
  await admin.query('CHECKPOINT');
}, 120_000);

afterEach(async () => {
  for (const pool of pools.splice(0)) await pool.end().catch(() => undefined);
  for (const name of created.splice(0)) await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
  for (const dir of workDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 60_000);

afterAll(async () => {
  await admin?.end();
});

type NoticeRow = {
  id: string;
  recipient_peer_id: string;
  kind: string;
  group_id: string | null;
  actor_peer_id: string;
  invitation_id: string | null;
  created_at: Date;
  read_at: Date | null;
};

async function noticeRows(pool: pg.Pool): Promise<NoticeRow[]> {
  const res = await pool.query<NoticeRow>(
    `SELECT id::text AS id, recipient_peer_id::text AS recipient_peer_id, kind, group_id::text AS group_id,
            actor_peer_id::text AS actor_peer_id, invitation_id::text AS invitation_id, created_at, read_at
       FROM notifications ORDER BY id`,
  );
  return res.rows;
}

/** Sprint 2 の作り方で、A が N1 を作り誘ったのと同じ行を入れる。誘いの id を返す */
async function sprint2Notices(pool: pg.Pool, g: GraphG) {
  const n1 = await insertGroup(pool, {
    name: 'N1',
    createdBy: g.id.A,
    createdAt: '2026-02-01T00:00:00.000Z',
    members: [g.id.A, g.id.D],
    interfaceIds: [g.iface.t1],
  });
  await pool.query(
    "INSERT INTO notifications (recipient_peer_id, kind, group_id, actor_peer_id, created_at) SELECT id, 'group_created', $1, $2, '2026-02-01T00:00:00.000Z' FROM peers WHERE id <> $2",
    [n1, g.id.A],
  );
  const invite = async (to: string, status: 'pending' | 'accepted', readAt: string | null) => {
    const inv = await pool.query<{ id: string }>(
      `INSERT INTO group_invitations (group_id, from_peer_id, to_peer_id, status, responded_at, created_at)
       VALUES ($1, $2, $3, $4, CASE WHEN $4 = 'pending' THEN NULL ELSE '2026-02-02T00:00:00.000Z'::timestamptz END, '2026-02-01T12:00:00.000Z')
       RETURNING id::text AS id`,
      [n1, g.id.A, to, status],
    );
    await pool.query(
      "INSERT INTO notifications (recipient_peer_id, kind, group_id, actor_peer_id, invitation_id, created_at, read_at) VALUES ($1, 'group_invitation', $2, $3, $4, '2026-02-01T12:00:00.000Z', $5)",
      [to, n1, g.id.A, inv.rows[0]!.id, readAt],
    );
    return inv.rows[0]!.id;
  };
  return {
    n1,
    invB: await invite(g.id.B, 'pending', null),
    invC: await invite(g.id.C, 'pending', '2026-02-03T00:00:00.000Z'),
    invD: await invite(g.id.D, 'accepted', '2026-02-03T00:00:00.000Z'),
  };
}

describe('0002 のお知らせの直し（T3-1-04）', () => {
  it('T3-1: 返事待ちの申請（X→A・A→D）ごとに connection_request のお知らせが1行（受け取る人は to、きっかけの人は from、created_at は申請と同じ、未読）。辞退済みの E→A には無い（T3-1-04）', async () => {
    const { pool } = await sprint2Database();
    const g = await insertGraphG(pool);
    await insertGraphGPlus(pool, g);
    await sprint2Notices(pool, g);
    await migrateAll(pool);
    const res = await pool.query<{ ok: boolean; from_peer_id: string; to_peer_id: string; status: string }>(
      `SELECT r.from_peer_id::text AS from_peer_id, r.to_peer_id::text AS to_peer_id, r.status,
              (n.recipient_peer_id = r.to_peer_id AND n.actor_peer_id = r.from_peer_id AND n.created_at = r.created_at AND n.read_at IS NULL) AS ok
         FROM notifications n JOIN connection_requests r ON r.id = n.connection_request_id
        WHERE n.kind = 'connection_request'
        ORDER BY r.from_peer_id`,
    );
    const pairs = res.rows.map((r) => `${r.from_peer_id}>${r.to_peer_id}`).sort();
    expect(pairs).toEqual([`${g.id.X}>${g.id.A}`, `${g.id.A}>${g.id.D}`].sort());
    expect(res.rows.every((r) => r.ok && r.status === 'pending')).toBe(true);
  }, 60_000);

  it('T3-1: 返事待ちの C の誘いの既読のお知らせは read_at が NULL に戻り、承認済みの D の誘いのお知らせは既読のまま。ほかの前からあった行は id・列の値がすべて同じ（T3-1-04）', async () => {
    const { pool } = await sprint2Database();
    const g = await insertGraphG(pool);
    await insertGraphGPlus(pool, g);
    const { invC, invD } = await sprint2Notices(pool, g);
    const before = await noticeRows(pool);
    await migrateAll(pool);
    const after = (await noticeRows(pool)).filter((r) => before.some((b) => b.id === r.id));
    expect(after).toHaveLength(before.length);
    const c = after.find((r) => r.invitation_id === invC)!;
    expect(c.read_at).toBeNull();
    const d = after.find((r) => r.invitation_id === invD)!;
    expect(d.read_at).not.toBeNull();
    const others = (rows: NoticeRow[]) => rows.filter((r) => r.invitation_id !== invC);
    expect(others(after)).toEqual(others(before));
  }, 60_000);
});

describe('0002 の同じ名前のグループの直し（FB2-1-06）', () => {
  it('FB2-1: 作った日時の古い順に「会」「会」「会」「ＡＢＣ」「abc」と40文字の同じ名前2つ → 「会」「会（2）」「会（3）」「ＡＢＣ」「abc（2）」、40文字の2つ目は先頭37文字＋「（2）」。id・メンバー・お知らせは変わらない。続けて「会」を作ると 409（FB2-1-06）', async () => {
    const conn = await sprint2Database();
    const { pool } = conn;
    const g = await insertGraphG(pool);
    const long = 'あ'.repeat(39) + '😀';
    expect([...long]).toHaveLength(40);
    const names = ['会', '会', '会', 'ＡＢＣ', 'abc', long, long];
    const ids: string[] = [];
    for (const [i, name] of names.entries()) {
      const id = await insertGroup(pool, {
        name,
        createdBy: g.id.A,
        createdAt: new Date(Date.parse('2026-03-01T00:00:00.000Z') + i * 3_600_000).toISOString(),
        members: [g.id.A, g.id.B],
        interfaceIds: [g.iface.t1],
      });
      await pool.query(
        "INSERT INTO notifications (recipient_peer_id, kind, group_id, actor_peer_id) VALUES ($1, 'group_created', $2, $3)",
        [g.id.C, id, g.id.A],
      );
      ids.push(id);
    }
    const membersBefore = (
      await pool.query('SELECT group_id::text, peer_id::text FROM peer_group_members ORDER BY 1, 2')
    ).rows;
    const noticesBefore = (
      await pool.query(
        "SELECT id::text, group_id::text FROM notifications WHERE kind = 'group_created' AND recipient_peer_id = $1 ORDER BY 1",
        [g.id.C],
      )
    ).rows;
    await migrateAll(pool);
    const res = await pool.query<{ id: string; name: string }>('SELECT id::text AS id, name FROM peer_groups');
    const nameOf = Object.fromEntries(res.rows.map((r) => [r.id, r.name]));
    expect(ids.map((id) => nameOf[id])).toEqual([
      '会',
      '会（2）',
      '会（3）',
      'ＡＢＣ',
      'abc（2）',
      long,
      'あ'.repeat(37) + '（2）',
    ]);
    expect([...nameOf[ids[6]!]!]).toHaveLength(40);
    expect(
      (await pool.query('SELECT group_id::text, peer_id::text FROM peer_group_members ORDER BY 1, 2')).rows,
    ).toEqual(membersBefore);
    expect(
      (
        await pool.query(
          "SELECT id::text, group_id::text FROM notifications WHERE kind = 'group_created' AND recipient_peer_id = $1 ORDER BY 1",
          [g.id.C],
        )
      ).rows,
    ).toEqual(noticesBefore);
    const app = makeApp({ db: conn.db });
    const cookie = await login(app, g.id.D);
    const again = await call(app, '/api/v1/peer-groups', {
      method: 'POST',
      cookie,
      json: { name: '会', purpose: '目的', interfaceIds: [g.iface.t1] },
    });
    await expectError(again, 409, 'PEER_GROUP_NAME_TAKEN');
  }, 60_000);
});
