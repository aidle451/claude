// web のテストが使う「シードを写した応答」（packages/web/src/test/seed-network-response.ts）が、今のシードから API が返す応答と
// 同じであることの確かめ（Sprint 6。S2-3 の前提のデータ「シード」の id の項。テスト設計レビュー C1 提案）。
// web の単体（S2-3-01・S2-3-04・S2-3-10・S2-3-16〜S2-3-18・S2-3-88・T6-2）と画面のテストは、この写しで配置・名前の数を計算する。
// 後のスプリントで seed-data.ts の人・インターフェース・つながりを直した時に、写しが古いまま通り続けないよう、ここで食い違いを見つける。
// 食い違ったら、写しを作り直し、graph-style.md §18.9 の数と S2-3-16・S2-3-18 を計算し直す（写しの冒頭の注記のとおり）。
// scb_test に seed を入れて、山田 太郎 でログインして GET /peers/{id}/network?depth=3 と GET /peers を呼ぶ
import type { components } from '@scb/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seed } from '../db/seed';
import { createTestDb } from '../test/db';
import { call, login, makeApp } from '../test/app-helpers';
import { SEED_NETWORK, SEED_SUBNET, SEED_YAMADA_ID } from '../../../web/src/test/seed-network-response';

type Network = components['schemas']['Network'];
type PeerSummary = components['schemas']['PeerSummary'];

let testDb: Awaited<ReturnType<typeof createTestDb>>;
let cookie: string;

beforeAll(async () => {
  testDb = await createTestDb();
});

beforeEach(async () => {
  await testDb.reset();
  await seed(testDb.db);
  cookie = await login(app(), SEED_YAMADA_ID);
});

afterAll(async () => {
  await testDb?.reset();
  await testDb?.pool.end();
});

function app() {
  return makeApp({ db: testDb.db });
}

async function getOk<T>(path: string): Promise<T> {
  const res = await call(app(), path, { cookie });
  expect(res.status, `GET ${path}`).toBe(200);
  return (await res.json()) as T;
}

describe('web のテストが使うシードの写し（sprint-6.md の前提のデータ「シード」）', () => {
  it('S2-3: シードの 山田 太郎 の id は写しの id と同じ（db:seed の固定の id）', async () => {
    const res = await testDb.pool.query<{ id: string }>('SELECT id::text AS id FROM peers WHERE name = $1', [
      '山田 太郎',
    ]);
    expect(res.rows.map((r) => r.id.toLowerCase())).toEqual([SEED_YAMADA_ID]);
  });

  it('S2-3: 今のシードの GET /peers/{山田 太郎}/network?depth=3 の応答が、写し（SEED_NETWORK）と同じ（人・グループの id・名前・hop・多さ・インターフェース・すべての線と strength）', async () => {
    const net = await getOk<Network>(`/api/v1/peers/${SEED_YAMADA_ID}/network?depth=3`);
    expect(net).toEqual(SEED_NETWORK);
  });

  it('S2-3: 今のシードの GET /peers の subnet が、写しのサブネットの対応（SEED_SUBNET。S2-3-16 で使う）と同じ', async () => {
    const body = await getOk<{ peers: PeerSummary[] }>('/api/v1/peers');
    const now: Record<string, string> = {};
    for (const p of body.peers) if (p.id in SEED_SUBNET) now[p.id] = p.subnet ?? '';
    expect(now).toEqual(SEED_SUBNET);
    // 写しの図にいる人は、全員サブネットの対応がある
    expect(SEED_NETWORK.nodes.filter((n) => !(n.id in SEED_SUBNET)).map((n) => n.name)).toEqual([]);
  });
});
