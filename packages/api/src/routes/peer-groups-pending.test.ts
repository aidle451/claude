// グループの詳細の返事待ちの誘い（FB2-2）と、ピアの詳細の入っているグループ（FB2-5）のテスト。受入条件 FB2-2-01・FB2-2-02・FB2-5-01
// 仕様: spec/openapi.yaml 0.4.0 `PeerGroupDetail.pendingInvitations`・`connectionRequests`・`PeerGroupRelationToMe.connected`、`PeerDetail.groups`
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from '../test/db';
import { type GPName, type GraphG, insertGraphG, insertGraphGPlus } from '../test/graph-g';
import { makeApp } from '../test/app-helpers';
import {
  type Ctx,
  type PeerSummary,
  createGroupOk,
  getJson,
  inviteOk,
  makeCtx,
  respondInvitationOk,
} from '../test/sprint3';

type Detail = Record<string, unknown> & {
  pendingInvitations: { id: string; from: PeerSummary; to: PeerSummary; createdAt: string }[];
  relationToMe: Record<string, unknown>;
};

let testDb: Awaited<ReturnType<typeof createTestDb>>;
let g: GraphG;
let gp: Record<GPName, string>;
let ctx: Ctx;

beforeAll(async () => {
  testDb = await createTestDb();
});

beforeEach(async () => {
  await testDb.reset();
  g = await insertGraphG(testDb.pool);
  gp = await insertGraphGPlus(testDb.pool, g);
  ctx = makeCtx(app, g);
});

afterAll(async () => {
  await testDb?.reset();
  await testDb?.pool.end();
});

function app() {
  return makeApp({ db: testDb.db });
}

describe('返事待ちの誘い（FB2-2-01・FB2-2-02）', () => {
  it('FB2-2: A が N1 で B・C・D を誘い B が承認・C が辞退 → A で pendingInvitations がちょうど [D への誘い]（4項目・from A・to D）。B で見ても同じ、E では空配列（FB2-2-01）', async () => {
    const n1 = await createGroupOk(ctx, 'A', 'N1');
    const invB = await inviteOk(ctx, 'A', n1, 'B');
    const invC = await inviteOk(ctx, 'A', n1, 'C');
    const invD = await inviteOk(ctx, 'A', n1, 'D');
    await respondInvitationOk(ctx, 'B', invB.id, 'accept');
    await respondInvitationOk(ctx, 'C', invC.id, 'decline');
    const da = await getJson<Detail>(ctx, 'A', `/api/v1/peer-groups/${n1}`);
    expect(da.pendingInvitations).toEqual([
      { id: invD.id, from: g.summary.A, to: g.summary.D, createdAt: invD.createdAt },
    ]);
    expect(Object.keys(da.pendingInvitations[0]!).sort()).toEqual(['createdAt', 'from', 'id', 'to']);
    expect((await getJson<Detail>(ctx, 'B', `/api/v1/peer-groups/${n1}`)).pendingInvitations).toEqual(
      da.pendingInvitations,
    );
    expect((await getJson<Detail>(ctx, 'E', `/api/v1/peer-groups/${n1}`)).pendingInvitations).toEqual([]);
  });

  it('FB2-2: created_at を固定した返事待ちの誘い3件（2件は同じ時刻で id の順を逆に入れる）→ 古い順、同じ時刻は id の文字列順（FB2-2-01）', async () => {
    const ids = {
      late: 'f0000000-0000-4000-8000-0000000000f1',
      big: 'e0000000-0000-4000-8000-0000000000e1',
      small: 'a0000000-0000-4000-8000-0000000000a1',
    };
    const rowsToInsert: [string, string, string][] = [
      [ids.late, g.id.E, '2026-05-01T00:00:00.000Z'],
      [ids.big, g.id.F, '2026-04-01T00:00:00.000Z'],
      [ids.small, g.id.X, '2026-04-01T00:00:00.000Z'],
    ];
    for (const [id, to, at] of rowsToInsert) {
      await testDb.pool.query(
        'INSERT INTO group_invitations (id, group_id, from_peer_id, to_peer_id, created_at) VALUES ($1, $2, $3, $4, $5)',
        [id, gp.P, g.id.A, to, at],
      );
    }
    const d = await getJson<Detail>(ctx, 'A', `/api/v1/peer-groups/${gp.P}`);
    expect(d.pendingInvitations.map((x) => x.id)).toEqual([ids.small, ids.big, ids.late]);
  });

  it('FB2-2: メンバーでない C で P → ちょうど11項目、relationToMe がちょうど isMember・similarity・connected の3項目（FB2-2-02）', async () => {
    const d = await getJson<Detail>(ctx, 'C', `/api/v1/peer-groups/${gp.P}`);
    expect(Object.keys(d).sort()).toEqual(
      [
        'connectionRequests',
        'createdAt',
        'createdBy',
        'id',
        'interfaces',
        'memberCount',
        'members',
        'name',
        'pendingInvitations',
        'purpose',
        'relationToMe',
      ].sort(),
    );
    expect(Object.keys(d.relationToMe).sort()).toEqual(['connected', 'isMember', 'similarity']);
    expect(d.relationToMe.connected).toBe(false);
    expect(d.connectionRequests).toEqual([]);
    expect(d.pendingInvitations).toEqual([]);
  });
});

describe('ピアの詳細の入っているグループ（FB2-5-01）', () => {
  type PeerDetail = Record<string, unknown> & { groups: { id: string; name: string; memberCount: number }[] };

  it('FB2-5: A でログイン → B の groups がちょうど [P]（3項目・memberCount 2）、D → [Q]、X → [R]、C → []。応答はちょうど10項目（FB2-5-01）', async () => {
    const b = await getJson<PeerDetail>(ctx, 'A', `/api/v1/peers/${g.id.B}`);
    expect(b.groups).toEqual([{ id: gp.P, name: 'P', memberCount: 2 }]);
    expect(Object.keys(b.groups[0]!).sort()).toEqual(['id', 'memberCount', 'name']);
    expect(Object.keys(b).sort()).toEqual(
      ['affiliation', 'area', 'bio', 'degree', 'groups', 'id', 'interfaces', 'name', 'relationToMe', 'subnet'].sort(),
    );
    expect((await getJson<PeerDetail>(ctx, 'A', `/api/v1/peers/${g.id.D}`)).groups).toEqual([
      { id: gp.Q, name: 'Q', memberCount: 3 },
    ]);
    expect((await getJson<PeerDetail>(ctx, 'A', `/api/v1/peers/${g.id.X}`)).groups).toEqual([
      { id: gp.R, name: 'R', memberCount: 1 },
    ]);
    expect((await getJson<PeerDetail>(ctx, 'A', `/api/v1/peers/${g.id.C}`)).groups).toEqual([]);
  });

  it('FB2-5: D を P にも入れる → D の groups が [P, Q]（name の順。id の順とは逆）。C と Q の接続を入れても C の groups は []（FB2-5-01）', async () => {
    await testDb.pool.query('INSERT INTO peer_group_members (group_id, peer_id) VALUES ($1, $2)', [gp.P, g.id.D]);
    expect((await getJson<PeerDetail>(ctx, 'A', `/api/v1/peers/${g.id.D}`)).groups.map((x) => x.name)).toEqual([
      'P',
      'Q',
    ]);
    await testDb.pool.query('INSERT INTO peer_group_connections (peer_id, group_id) VALUES ($1, $2)', [g.id.C, gp.Q]);
    expect((await getJson<PeerDetail>(ctx, 'A', `/api/v1/peers/${g.id.C}`)).groups).toEqual([]);
  });
});
