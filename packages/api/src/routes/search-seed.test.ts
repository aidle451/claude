// シードのデモの条件で相手を探すテスト。受入条件 S2-1-15（data-model §4.3「Sprint 4 のデモ」、ADR 0011）
// scb_test に seed を入れて、`山田 太郎` でログインして GET /search を呼ぶ
import type { components } from '@scb/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seed } from '../db/seed';
import { createTestDb } from '../test/db';
import { call, login, makeApp } from '../test/app-helpers';

// 応答の型は仕様から生成した型を使う（テスト設計レビュー C1 提案）
type SearchResult = components['schemas']['SearchResult'];
type PeerSummary = components['schemas']['PeerSummary'];

const YAMADA = '山田 太郎';
const SATO = '佐藤 花子';
const HARADA = '原田 颯太';
const SUZUKI = '鈴木 一郎';
const BOSAI_GROUP = '防災テックの会';
const LAB_GROUP = 'まちの実証実験ラボ';
const KIDS_GROUP = '子どもの居場所づくり';

let testDb: Awaited<ReturnType<typeof createTestDb>>;
let cookie: string;
let yamadaId: string;

beforeAll(async () => {
  testDb = await createTestDb();
});

beforeEach(async () => {
  await testDb.reset();
  await seed(testDb.db);
  yamadaId = await peerIdOf(YAMADA);
  cookie = await login(app(), yamadaId);
});

afterAll(async () => {
  await testDb?.reset();
  await testDb?.pool.end();
});

function app() {
  return makeApp({ db: testDb.db });
}

async function peerIdOf(name: string): Promise<string> {
  const res = await testDb.pool.query<{ id: string }>('SELECT id::text AS id FROM peers WHERE name = $1', [name]);
  expect(res.rows, `${name} がシードにいません`).toHaveLength(1);
  return res.rows[0]!.id.toLowerCase();
}

async function getOk<T>(path: string): Promise<T> {
  const res = await call(app(), path, { cookie });
  expect(res.status, `GET ${path}`).toBe(200);
  return (await res.json()) as T;
}

function search(query = ''): Promise<SearchResult> {
  return getOk<SearchResult>(`/api/v1/search${query === '' ? '' : `?${query}`}`);
}

/** 山田 太郎の1次の人（connections にある相手）の id */
async function firstDegreeIds(): Promise<Set<string>> {
  const res = await testDb.pool.query<{ id: string }>(
    'SELECT (CASE WHEN peer_a = $1 THEN peer_b ELSE peer_a END)::text AS id FROM connections WHERE peer_a = $1 OR peer_b = $1',
    [yamadaId],
  );
  return new Set(res.rows.map((r) => r.id.toLowerCase()));
}

describe('シードのデモの条件（S2-1-15）', () => {
  it('S2-1: (1) 山田 太郎が q=防災 → 1人以上で、うち1人以上の hop が 2 か 3（S2-1-15）', async () => {
    const res = await search(`q=${encodeURIComponent('防災')}`);
    expect(res.peers.length).toBeGreaterThanOrEqual(1);
    expect(res.peers.some((p) => p.hop === 2 || p.hop === 3)).toBe(true);
  });

  it('S2-1: (2) 佐藤 花子と共通のインターフェースの1つで探す → 佐藤 花子が入り、hop 2・pendingRequest null（S2-1-15）', async () => {
    const satoId = await peerIdOf(SATO);
    const common = await testDb.pool.query<{ id: string }>(
      `SELECT a.interface_id::text AS id FROM peer_interfaces a
         JOIN peer_interfaces b ON a.interface_id = b.interface_id
        WHERE a.peer_id = $1 AND b.peer_id = $2 ORDER BY 1`,
      [yamadaId, satoId],
    );
    expect(common.rows.length, '山田 太郎と佐藤 花子の共通のインターフェース').toBeGreaterThanOrEqual(1);
    for (const row of common.rows) {
      const res = await search(`interfaceId=${row.id}`);
      const sato = res.peers.find((p) => p.id === satoId);
      expect(sato, `interfaceId=${row.id} で佐藤 花子が出ません`).toBeDefined();
      expect(sato!.hop).toBe(2);
      expect(sato!.pendingRequest).toBeNull();
    }
  });

  it('S2-1: (3) 条件なし → peerTotal が 49 − 1次の人数で peers の件数と同じ。1次は入らない。groups は3個（防災テックの会を含まない）、まちの実証実験ラボだけ pendingInvitation（原田 颯太 → 山田 太郎）、pendingRequest はどれも null（S2-1-15）', async () => {
    const first = await firstDegreeIds();
    const res = await search();
    expect(res.peerTotal).toBe(49 - first.size);
    expect(res.peers).toHaveLength(res.peerTotal);
    for (const p of res.peers) {
      expect(first.has(p.id), `${p.name} は1次`).toBe(false);
      expect(p.id).not.toBe(yamadaId);
    }
    expect(res.groups).toHaveLength(3);
    expect(res.groupTotal).toBe(3);
    expect(res.groups.map((x) => x.name)).not.toContain(BOSAI_GROUP);
    for (const x of res.groups) {
      expect(x.pendingRequest, x.name).toBeNull();
      if (x.name === LAB_GROUP) {
        expect(x.pendingInvitation?.from.name).toBe(HARADA);
        expect(x.pendingInvitation?.to.name).toBe(YAMADA);
      } else {
        expect(x.pendingInvitation, x.name).toBeNull();
      }
    }
    expect(res.groups.map((x) => x.name)).toContain(LAB_GROUP);
  });

  it('S2-1: (4) subnet=IT → IT の1次の人が1人以上いて peers に入らない。peers は IT の人から自分と1次を除いた全員。groups はちょうど「子どもの居場所づくり」・groupTotal 1（S2-1-15）', async () => {
    const list = await getOk<{ peers: PeerSummary[] }>('/api/v1/peers');
    const itPeople = list.peers.filter((p) => p.subnet === 'IT');
    const firstInIt: PeerSummary[] = [];
    for (const p of itPeople) {
      const detail = await getOk<{ relationToMe: { hop: number | null } }>(`/api/v1/peers/${p.id}`);
      if (detail.relationToMe.hop === 1) firstInIt.push(p);
    }
    expect(firstInIt.length, 'IT に山田 太郎の1次の人がいません（デモ 2 の前提）').toBeGreaterThanOrEqual(1);
    // デモ 2 の見せ方の記録（鈴木 一郎が1次か。テストを実行した報告に書く）
    const suzukiFirst = firstInIt.some((p) => p.name === SUZUKI);
    console.info(`[S2-1-15] 鈴木 一郎は山田 太郎の1次: ${suzukiFirst ? 'はい' : 'いいえ'}`);
    const res = await search('subnet=IT');
    const expectedIds = itPeople
      .filter((p) => p.id !== yamadaId && !firstInIt.some((f) => f.id === p.id))
      .map((p) => p.id)
      .sort();
    expect(res.peers.map((p) => p.id).sort()).toEqual(expectedIds);
    expect(res.peerTotal).toBe(expectedIds.length);
    expect(res.groups.map((x) => x.name)).toEqual([KIDS_GROUP]);
    expect(res.groupTotal).toBe(1);
  });

  it('S2-1: (5) subnet=日本の自治体 → groups がちょうど「まちの実証実験ラボ」（S2-1-15）', async () => {
    const res = await search(`subnet=${encodeURIComponent('日本の自治体')}`);
    expect(res.groups.map((x) => x.name)).toEqual([LAB_GROUP]);
    expect(res.groupTotal).toBe(1);
  });
});
