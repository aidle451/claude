// 決まった後のグループの申請のお知らせの賛否の数のテスト。受入条件 FB3-3-01
// 仕様: spec/openapi.yaml 0.5.0 `GroupConnectionVotes` の説明（形は変えない。approvals・rejections は決まった時のまま、
// memberCount・majority は読んだ時点の人数）、ADR 0011 決定 11、docs/design/network.md §11.4 の末尾
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from '../test/db';
import { type GraphG, insertGraphG } from '../test/graph-g';
import { makeApp } from '../test/app-helpers';
import {
  type Ctx,
  type GroupName,
  addMember,
  insertGraphG3,
  makeCtx,
  noticesFor,
  requestGroupOk,
  voteGroupOk,
} from '../test/sprint3';

let testDb: Awaited<ReturnType<typeof createTestDb>>;
let g: GraphG;
let grp: Record<GroupName, string>;
let ctx: Ctx;

beforeAll(async () => {
  testDb = await createTestDb();
});

beforeEach(async () => {
  await testDb.reset();
  g = await insertGraphG(testDb.pool);
  grp = await insertGraphG3(testDb.pool, g);
  ctx = makeCtx(app, g);
});

afterAll(async () => {
  await testDb?.reset();
  await testDb?.pool.end();
});

function app() {
  return makeApp({ db: testDb.db });
}

describe('決まった後の votes（FB3-3-01）', () => {
  it('FB3-3: A → W、B・C・D が賛成して成立 → X の group_request_accepted の votes がちょうど {to, 4, 3, 3, 0, null, false}。B が W に A を誘い A が承認（5人）→ approvals 3・rejections 0 のまま、memberCount 5・majority 3（FB3-3-01）', async () => {
    const req = await requestGroupOk(ctx, 'A', { toGroupId: grp.W });
    for (const who of ['B', 'C', 'D'] as const) await voteGroupOk(ctx, who, req.id, 'approve');
    const [before] = await noticesFor(ctx, 'X', 'group_request_accepted', req.id);
    expect(before, 'X に成立のお知らせがありません').toBeDefined();
    expect(before!.groupRequest!.votes).toEqual({
      side: 'to',
      memberCount: 4,
      majority: 3,
      approvals: 3,
      rejections: 0,
      myVote: null,
      canVote: false,
    });
    await addMember(ctx, 'B', grp.W, 'A');
    const [after] = await noticesFor(ctx, 'X', 'group_request_accepted', req.id);
    expect(after!.id).toBe(before!.id);
    expect(after!.groupRequest!.votes).toMatchObject({
      side: 'to',
      approvals: 3,
      rejections: 0,
      memberCount: 5,
      majority: 3,
    });
  });

  it('FB3-3: B が W として P へ申請（段階 from）、C・D・X が反対 → 不成立。B の group_request_declined の votes が {side from, approvals 1, rejections 3, memberCount 4}（FB3-3-01）', async () => {
    const req = await requestGroupOk(ctx, 'B', { fromGroupId: grp.W, toGroupId: grp.P });
    expect(req.stage).toBe('from');
    for (const who of ['C', 'D', 'X'] as const) await voteGroupOk(ctx, who, req.id, 'reject');
    const [n] = await noticesFor(ctx, 'B', 'group_request_declined', req.id);
    expect(n, 'B に不成立のお知らせがありません').toBeDefined();
    expect(n!.groupRequest!.status).toBe('declined');
    expect(n!.groupRequest!.votes).toMatchObject({ side: 'from', approvals: 1, rejections: 3, memberCount: 4 });
  });
});
