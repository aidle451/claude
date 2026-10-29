// ピアどうしのつながりの申請・承認・辞退・取り消しのテスト。受入条件 S3-1-01〜S3-1-11、S3-2-01〜S3-2-07、S3-3-01〜S3-3-02
// 仕様: spec/openapi.yaml 0.4.0 `/connection-requests`・`/connection-requests/{id}/accept|decline|cancel`、
// ADR 0010、data-model §2.4（確かめる順・自動成立）・§2.11（お知らせ）・§2.16（2人のピアの行のロック）
// G の申請（X→A pending・E→A declined・A→D pending）は DB に直接入れたもので、お知らせは無い
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDb } from '../test/db';
import { type GraphG, countRows, insertGraphG, insertGroup } from '../test/graph-g';
import { call, callBytes, collectLogs, expectError, guardedDb, makeApp, utf8With } from '../test/app-helpers';
import {
  type ConnectionRequest,
  type Ctx,
  ISO_Z,
  MISSING_ID,
  STATE_TABLES_S3,
  STILL_WAITING,
  UUID_LOWER,
  cookieOf,
  countOf,
  dropFailInsert,
  failInsert,
  getJson,
  holdRows,
  makeCtx,
  meOf,
  noticesFor,
  noticesOf,
  requestPeer,
  requestPeerOk,
  respondPeer,
  respondPeerOk,
  rowLocked,
  stateSnapshotS3,
  within,
} from '../test/sprint3';

const PATH = '/api/v1/connection-requests';
/** 申請の本文の上限（UTF-8 のバイト数） */
const LIMIT = 4096;

type PeerDetail = {
  degree: number;
  relationToMe: {
    hop: number | null;
    pendingRequest: { id: string; direction: string; message: string; createdAt: string } | null;
  };
};

let testDb: Awaited<ReturnType<typeof createTestDb>>;
let g: GraphG;
let ctx: Ctx;

beforeAll(async () => {
  testDb = await createTestDb();
});

beforeEach(async () => {
  await testDb.reset();
  g = await insertGraphG(testDb.pool);
  ctx = makeCtx(app, g);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await dropFailInsert(testDb.pool, 'notifications');
  await dropFailInsert(testDb.pool, 'connections');
});

afterAll(async () => {
  await testDb?.reset();
  await testDb?.pool.end();
});

function app() {
  return makeApp({ db: testDb.db });
}

async function rows() {
  return countRows(testDb.pool, [...STATE_TABLES_S3]);
}

async function connected(x: string, y: string): Promise<number> {
  const [lo, hi] = [x, y].sort();
  return countOf(testDb.pool, 'SELECT count(*)::int AS n FROM connections WHERE peer_a = $1 AND peer_b = $2', [lo, hi]);
}

async function pendingBetween(x: string, y: string): Promise<number> {
  return countOf(
    testDb.pool,
    "SELECT count(*)::int AS n FROM connection_requests WHERE status = 'pending' AND ((from_peer_id = $1 AND to_peer_id = $2) OR (from_peer_id = $2 AND to_peer_id = $1))",
    [x, y],
  );
}

async function statusOf(requestId: string): Promise<string> {
  const res = await testDb.pool.query<{ status: string }>('SELECT status FROM connection_requests WHERE id = $1', [
    requestId,
  ]);
  return res.rows[0]!.status;
}

/** 正しい本文に空白を足して、ちょうど n バイトにする */
function padTo(json: string, n: number): string {
  const b = json + ' '.repeat(n - Buffer.byteLength(json, 'utf8'));
  expect(Buffer.byteLength(b, 'utf8')).toBe(n);
  return b;
}

/** 64KB の本文（本文を読まない確かめ。PG-4-09 と同じ） */
const BIG = `{"pad":"${'x'.repeat(64 * 1024)}"}`;

describe('申請を作る（S3-1-01〜S3-1-03）', () => {
  it('S3-1: A が F へメッセージ付きで申請 → 201、ちょうど7項目（from A・to F・status pending・respondedAt null）（S3-1-01）', async () => {
    const res = await requestPeer(ctx, 'A', g.id.F, 'よろしくお願いします');
    expect(res.status).toBe(201);
    expect(res.headers.get('content-type') ?? '').toMatch(/^application\/json/);
    const body = (await res.json()) as ConnectionRequest;
    expect(Object.keys(body).sort()).toEqual(
      ['createdAt', 'from', 'id', 'message', 'respondedAt', 'status', 'to'].sort(),
    );
    expect(body.id).toMatch(UUID_LOWER);
    expect(body.from).toEqual(g.summary.A);
    expect(body.to).toEqual(g.summary.F);
    expect(body.message).toBe('よろしくお願いします');
    expect(body.status).toBe('pending');
    expect(body.createdAt).toMatch(ISO_Z);
    expect(body.respondedAt).toBeNull();
  });

  it('S3-1: 申請の後、F のお知らせに connection_request が1件（ちょうど7項目・actor A・request {id, pending, message}・read false・actionRequired true）、unreadCount 1、GET /me の pendingInboxCount 1（S3-1-01）', async () => {
    const req = await requestPeerOk(ctx, 'A', 'F', 'よろしくお願いします');
    const list = await noticesOf(ctx, 'F');
    expect(list.notifications).toHaveLength(1);
    const n = list.notifications[0]!;
    expect(Object.keys(n).sort()).toEqual(
      ['actionRequired', 'actor', 'createdAt', 'id', 'kind', 'read', 'request'].sort(),
    );
    expect(n.kind).toBe('connection_request');
    expect(n.actor).toEqual(g.summary.A);
    expect(n.request).toEqual({ id: req.id, status: 'pending', message: 'よろしくお願いします' });
    expect(Object.keys(n.request!).sort()).toEqual(['id', 'message', 'status']);
    expect(n.read).toBe(false);
    expect(n.actionRequired).toBe(true);
    expect(list.unreadCount).toBe(1);
    const me = await meOf(ctx, 'F');
    expect(me.pendingInboxCount).toBe(1);
    expect(me.unreadNotificationCount).toBe(1);
    // 申請した A には増えない
    expect((await noticesOf(ctx, 'A')).notifications).toEqual([]);
  });

  it('S3-1: メッセージ (1) 省く → 201 で空文字 (2) 前後の空白・改行を除く (3) ちょうど200文字（絵文字を含む）→ 201（S3-1-02）', async () => {
    const r1 = await requestPeerOk(ctx, 'E', 'C');
    expect(r1.message).toBe('');
    const r2 = await requestPeerOk(ctx, 'F', 'B', ' 一行目\n二行目 ');
    expect(r2.message).toBe('一行目\n二行目');
    // 前後の改行・全角空白も除く（String.prototype.trim と同じ。テスト設計レビュー C1 提案10）
    const r2b = await requestPeerOk(ctx, 'D', 'F', '\n\u3000 一行目\n二行目 \u3000\n');
    expect(r2b.message).toBe('一行目\n二行目');
    // 空白・改行だけは空文字として保存する（openapi `CreateConnectionRequestRequest.message`）
    const r2c = await requestPeerOk(ctx, 'A', 'E', '\n\u3000\n');
    expect(r2c.message).toBe('');
    const m200 = 'あ'.repeat(199) + '😀';
    expect([...m200]).toHaveLength(200);
    const r3 = await requestPeerOk(ctx, 'F', 'C', m200);
    expect(r3.message).toBe(m200);
    const saved = await testDb.pool.query<{ message: string }>(
      'SELECT message FROM connection_requests WHERE id = ANY($1::uuid[]) ORDER BY message',
      [[r1.id, r2.id]],
    );
    expect(saved.rows.map((r) => r.message)).toEqual(['', '一行目\n二行目']);
  });

  it('S3-1: 400 VALIDATION_ERROR で行が増えない — 201文字・タブ・復帰・文字コード0・U+2028・対になっていないサロゲート・ゼロ幅空白だけ・数値・null、toPeerId が無い・abc（S3-1-02）', async () => {
    const cookie = await cookieOf(ctx, 'A');
    const raw = (escaped: string) => `{"toPeerId":"${g.id.F}","message":"前${escaped}後"}`;
    const cases: { label: string; rawBody: string }[] = [
      { label: '201文字', rawBody: JSON.stringify({ toPeerId: g.id.F, message: 'あ'.repeat(201) }) },
      { label: 'タブ', rawBody: raw('\\t') },
      { label: '復帰', rawBody: raw('\\r') },
      { label: '文字コード0', rawBody: raw('\\u0000') },
      { label: 'U+2028', rawBody: raw('\\u2028') },
      { label: '対になっていないサロゲート', rawBody: raw('\\ud800') },
      { label: 'ゼロ幅空白だけ', rawBody: JSON.stringify({ toPeerId: g.id.F, message: '​' }) },
      { label: '数値', rawBody: JSON.stringify({ toPeerId: g.id.F, message: 1 }) },
      { label: 'null', rawBody: JSON.stringify({ toPeerId: g.id.F, message: null }) },
      { label: 'toPeerId が無い', rawBody: JSON.stringify({ message: 'よろしく' }) },
      { label: 'toPeerId が abc', rawBody: JSON.stringify({ toPeerId: 'abc' }) },
    ];
    const before = await rows();
    const failed: string[] = [];
    for (const c of cases) {
      const res = await call(app(), PATH, {
        method: 'POST',
        cookie,
        rawBody: c.rawBody,
        contentType: 'application/json',
      });
      const text = await res.text();
      if (
        res.status !== 400 ||
        text !== JSON.stringify({ code: 'VALIDATION_ERROR', message: '入力が正しくありません' })
      )
        failed.push(`${c.label} → ${res.status} ${text}`);
    }
    expect(failed).toEqual([]);
    expect(await rows()).toEqual(before);
  });

  it('S3-1: (1) 自分へ → REQUEST_SELF (2) つながっている B へ → ALREADY_CONNECTED (3) 返事待ちの A→D がある時に A→D → REQUEST_ALREADY_PENDING。どれも本文ちょうどの 409 で行が増えない（S3-1-03）', async () => {
    const before = await stateSnapshotS3(testDb.pool);
    await expectError(await requestPeer(ctx, 'A', g.id.A), 409, 'REQUEST_SELF');
    await expectError(await requestPeer(ctx, 'A', g.id.B), 409, 'ALREADY_CONNECTED');
    await expectError(await requestPeer(ctx, 'A', g.id.D), 409, 'REQUEST_ALREADY_PENDING');
    expect(await stateSnapshotS3(testDb.pool)).toEqual(before);
  });
});

describe('相互の申請の自動成立（S3-1-04）', () => {
  it('S3-1: X→F（pending）の後に F→X → 201 accepted・respondedAt あり。2つの申請が accepted で respondedAt が同じ、connections に1行（S3-1-04）', async () => {
    const xf = await requestPeerOk(ctx, 'X', 'F');
    expect(xf.status).toBe('pending');
    const fx = await requestPeerOk(ctx, 'F', 'X');
    expect(fx.status).toBe('accepted');
    expect(fx.respondedAt).toMatch(ISO_Z);
    const both = await testDb.pool.query<{ id: string; status: string; responded_at: Date | null }>(
      'SELECT id::text AS id, status, responded_at FROM connection_requests WHERE id = ANY($1::uuid[])',
      [[xf.id, fx.id]],
    );
    expect(both.rows.map((r) => r.status)).toEqual(['accepted', 'accepted']);
    expect(both.rows[0]!.responded_at!.getTime()).toBe(both.rows[1]!.responded_at!.getTime());
    const [lo, hi] = [g.id.X, g.id.F].sort();
    const conn = await testDb.pool.query(
      'SELECT peer_a::text, peer_b::text FROM connections WHERE peer_a = $1 AND peer_b = $2',
      [lo, hi],
    );
    expect(conn.rows).toEqual([{ peer_a: lo, peer_b: hi }]);
    expect((await getJson<PeerDetail>(ctx, 'A', `/api/v1/peers/${g.id.X}`)).degree).toBe(1);
    expect((await getJson<PeerDetail>(ctx, 'A', `/api/v1/peers/${g.id.F}`)).degree).toBe(2);
  });

  it('S3-1: 自動成立のお知らせ — X に connection_request_accepted（actor F・request.id が X→F）が1件。F の X→F の connection_request は既読・actionRequired false・accepted。F→X の申請にはお知らせが無い（S3-1-04）', async () => {
    const xf = await requestPeerOk(ctx, 'X', 'F');
    const fx = await requestPeerOk(ctx, 'F', 'X');
    const acc = await noticesFor(ctx, 'X', 'connection_request_accepted');
    expect(acc).toHaveLength(1);
    expect(acc[0]!.actor).toEqual(g.summary.F);
    expect(acc[0]!.request!.id).toBe(xf.id);
    expect(acc[0]!.read).toBe(false);
    expect(acc[0]!.actionRequired).toBe(false);
    const inbox = await noticesFor(ctx, 'F', 'connection_request', xf.id);
    expect(inbox).toHaveLength(1);
    expect(inbox[0]!.read).toBe(true);
    expect(inbox[0]!.actionRequired).toBe(false);
    expect(inbox[0]!.request!.status).toBe('accepted');
    expect(
      await countOf(testDb.pool, 'SELECT count(*)::int AS n FROM notifications WHERE connection_request_id = $1', [
        fx.id,
      ]),
    ).toBe(0);
  });
});

describe('確かめる順序と本文の形（S3-1-05〜S3-1-07）', () => {
  it('S3-1: (1) 無いピアへ → 404 PEER_NOT_FOUND (2) toPeerId が abc → 400 (3) Cookie なし・abc → 401（S3-1-05）', async () => {
    await expectError(await requestPeer(ctx, 'A', MISSING_ID), 404, 'PEER_NOT_FOUND');
    await expectError(await requestPeer(ctx, 'A', 'abc'), 400, 'VALIDATION_ERROR');
    await expectError(await call(app(), PATH, { method: 'POST', json: { toPeerId: 'abc' } }), 401, 'UNAUTHENTICATED');
  });

  it('S3-1: (4) 壊れた JSON・text/plain・Content-Type なし → 400、未知のプロパティは無視して 201、大文字の uuid → 201 で to.id は小文字（S3-1-05）', async () => {
    const cookie = await cookieOf(ctx, 'A');
    const before = await rows();
    await expectError(
      await call(app(), PATH, { method: 'POST', cookie, rawBody: '{"toPeerId":', contentType: 'application/json' }),
      400,
      'VALIDATION_ERROR',
    );
    const ok = JSON.stringify({ toPeerId: g.id.F });
    await expectError(
      await call(app(), PATH, { method: 'POST', cookie, rawBody: ok, contentType: 'text/plain' }),
      400,
      'VALIDATION_ERROR',
    );
    await expectError(
      await callBytes(app(), PATH, { cookie, bytes: new TextEncoder().encode(ok), contentType: null }),
      400,
      'VALIDATION_ERROR',
    );
    expect(await rows()).toEqual(before);
    const extra = await call(app(), PATH, { method: 'POST', cookie, json: { toPeerId: g.id.F, extra: 1 } });
    expect(extra.status).toBe(201);
    const upper = await requestPeer(ctx, 'B', g.id.E.toUpperCase());
    expect(upper.status).toBe(201);
    expect(((await upper.json()) as ConnectionRequest).to.id).toBe(g.id.E);
  });

  it('S3-1: 本文ちょうど 4096 バイト → 201、4097 → 413 REQUEST_REJECTED、Cookie なしで 4097 → 413（S3-1-06）', async () => {
    const cookie = await cookieOf(ctx, 'A');
    const ok = await call(app(), PATH, {
      method: 'POST',
      cookie,
      rawBody: padTo(JSON.stringify({ toPeerId: g.id.F }), LIMIT),
      contentType: 'application/json',
    });
    expect(ok.status).toBe(201);
    const before = await rows();
    const over = padTo(JSON.stringify({ toPeerId: g.id.E }), LIMIT + 1);
    await expectError(
      await call(app(), PATH, { method: 'POST', cookie, rawBody: over, contentType: 'application/json' }),
      413,
      'REQUEST_REJECTED',
    );
    await expectError(
      await call(app(), PATH, { method: 'POST', rawBody: over, contentType: 'application/json' }),
      413,
      'REQUEST_REJECTED',
    );
    expect(await rows()).toEqual(before);
  });

  it('S3-1: DB 接続エラーの状態・正しい Cookie で 4097 → 413（DB に問い合わせない）、マイグレーション未完了の状態で 4097 → 413（S3-1-06）', async () => {
    const cookie = await cookieOf(ctx, 'A');
    const over = padTo(JSON.stringify({ toPeerId: g.id.E }), LIMIT + 1);
    const guarded = guardedDb(testDb.pool, 0);
    await expectError(
      await call(makeApp({ db: guarded.db }), PATH, {
        method: 'POST',
        cookie,
        rawBody: over,
        contentType: 'application/json',
      }),
      413,
      'REQUEST_REJECTED',
    );
    expect(guarded.calls()).toBe(0);
    await expectError(
      await call(makeApp({ db: testDb.db, isMigrated: () => false }), PATH, {
        method: 'POST',
        cookie,
        rawBody: over,
        contentType: 'application/json',
      }),
      413,
      'REQUEST_REJECTED',
    );
  });

  it('S3-1: UTF-8 として正しくない並び（0xFF）を message の中ほどに含む → 400（Cookie なしでも 400）、行が増えない（S3-1-06）', async () => {
    const cookie = await cookieOf(ctx, 'A');
    const bytes = utf8With(JSON.stringify({ toPeerId: g.id.F, message: '前@@後' }), '@@', [0xff]);
    const before = await rows();
    await expectError(
      await callBytes(app(), PATH, { cookie, bytes, contentType: 'application/json' }),
      400,
      'VALIDATION_ERROR',
    );
    await expectError(
      await callBytes(app(), PATH, { bytes, contentType: 'application/json' }),
      400,
      'VALIDATION_ERROR',
    );
    expect(await rows()).toEqual(before);
  });

  it('S3-1: Cookie なし・正しい本文 → 401。正しい Cookie・DB 接続エラーの状態 → 503 DB_UNAVAILABLE（S3-1-07）', async () => {
    await expectError(await call(app(), PATH, { method: 'POST', json: { toPeerId: g.id.F } }), 401, 'UNAUTHENTICATED');
    const cookie = await cookieOf(ctx, 'A');
    const before = await rows();
    for (const allow of [0, 1]) {
      await expectError(
        await call(makeApp({ db: guardedDb(testDb.pool, allow).db }), PATH, {
          method: 'POST',
          cookie,
          json: { toPeerId: g.id.F },
        }),
        503,
        'DB_UNAVAILABLE',
      );
    }
    expect(await rows()).toEqual(before);
  });
});

describe('申請し直し・詳細の pendingRequest・1つのトランザクション（S3-1-08・S3-1-10・S3-1-11）', () => {
  it('S3-1: G の E→A は declined → E が A へ申請 → 201 pending。A→F を取り消した後、A がもう一度 F へ → 201（S3-1-08）', async () => {
    expect((await requestPeerOk(ctx, 'E', 'A')).status).toBe('pending');
    const first = await requestPeerOk(ctx, 'A', 'F');
    await respondPeerOk(ctx, 'A', first.id, 'cancel');
    const again = await requestPeerOk(ctx, 'A', 'F');
    expect(again.id).not.toBe(first.id);
    expect(again.status).toBe('pending');
  });

  it('S3-1: A が F へ申請した後、A で GET /peers/F の relationToMe がちょうど4項目で pendingRequest が {id, outgoing, message, createdAt}。F から A は incoming（S3-1-10）', async () => {
    const req = await requestPeerOk(ctx, 'A', 'F', 'よろしく');
    const fromA = await getJson<PeerDetail>(ctx, 'A', `/api/v1/peers/${g.id.F}`);
    expect(Object.keys(fromA.relationToMe).sort()).toEqual(
      ['hop', 'mutualConnections', 'pendingRequest', 'similarity'].sort(),
    );
    expect(fromA.relationToMe.pendingRequest).toEqual({
      id: req.id,
      direction: 'outgoing',
      message: 'よろしく',
      createdAt: req.createdAt,
    });
    const fromF = await getJson<PeerDetail>(ctx, 'F', `/api/v1/peers/${g.id.A}`);
    expect(fromF.relationToMe.pendingRequest).toEqual({
      id: req.id,
      direction: 'incoming',
      message: 'よろしく',
      createdAt: req.createdAt,
    });
  });

  it('S3-1: 自分を見ると null、申請の無い C を見ると null。G の A→D（DB に直接入れた pending）は A から D を見ると outgoing、D から A を見ると incoming（S3-1-10）', async () => {
    expect((await getJson<PeerDetail>(ctx, 'A', `/api/v1/peers/${g.id.A}`)).relationToMe.pendingRequest).toBeNull();
    expect((await getJson<PeerDetail>(ctx, 'A', `/api/v1/peers/${g.id.C}`)).relationToMe.pendingRequest).toBeNull();
    const ad = await getJson<PeerDetail>(ctx, 'A', `/api/v1/peers/${g.id.D}`);
    expect(ad.relationToMe.pendingRequest!.direction).toBe('outgoing');
    expect(ad.relationToMe.pendingRequest!.message).toBe('');
    const da = await getJson<PeerDetail>(ctx, 'D', `/api/v1/peers/${g.id.A}`);
    expect(da.relationToMe.pendingRequest!.direction).toBe('incoming');
    // 辞退済み（E→A）は返事待ちではないので null
    expect((await getJson<PeerDetail>(ctx, 'A', `/api/v1/peers/${g.id.E}`)).relationToMe.pendingRequest).toBeNull();
  });

  it('S3-1: connection_request のお知らせの insert を失敗させる → A→F は 500 INTERNAL_ERROR、connection_requests に行が残らない（S3-1-11）', async () => {
    collectLogs();
    const before = await rows();
    await failInsert(testDb.pool, 'notifications', 'connection_request');
    try {
      await expectError(await requestPeer(ctx, 'A', g.id.F), 500, 'INTERNAL_ERROR');
    } finally {
      await dropFailInsert(testDb.pool, 'notifications');
    }
    expect(await rows()).toEqual(before);
    expect(await pendingBetween(g.id.A, g.id.F)).toBe(0);
  });
});

describe('同時の申請（S3-1-09。Promise.all で送り、10回くり返す）', () => {
  const ROUNDS = 10;

  it('S3-1: (1) A→F と F→A を同時に → どちらも 201 で、片方が pending・もう片方が accepted。2つとも accepted、connections に A-F が1行、pending 0件。500 は出ない（S3-1-09）', async () => {
    collectLogs();
    for (let r = 0; r < ROUNDS; r += 1) {
      await testDb.reset();
      g = await insertGraphG(testDb.pool);
      ctx = makeCtx(app, g);
      await cookieOf(ctx, 'A');
      await cookieOf(ctx, 'F');
      const [ra, rf] = await Promise.all([requestPeer(ctx, 'A', g.id.F), requestPeer(ctx, 'F', g.id.A)]);
      expect([ra.status, rf.status], `回 ${r}`).toEqual([201, 201]);
      const sa = ((await ra.json()) as ConnectionRequest).status;
      const sf = ((await rf.json()) as ConnectionRequest).status;
      expect([sa, sf].sort(), `回 ${r}`).toEqual(['accepted', 'pending']);
      const all = await testDb.pool.query<{ status: string }>(
        'SELECT status FROM connection_requests WHERE (from_peer_id = $1 AND to_peer_id = $2) OR (from_peer_id = $2 AND to_peer_id = $1)',
        [g.id.A, g.id.F],
      );
      expect(
        all.rows.map((x) => x.status),
        `回 ${r}`,
      ).toEqual(['accepted', 'accepted']);
      expect(await connected(g.id.A, g.id.F), `回 ${r}`).toBe(1);
      expect(await pendingBetween(g.id.A, g.id.F), `回 ${r}`).toBe(0);
    }
  });

  it('S3-1: (2) A→F を2つ同時に → 1つが 201、もう1つが 409 REQUEST_ALREADY_PENDING。pending 1件・F 宛のお知らせ1件（S3-1-09）', async () => {
    collectLogs();
    for (let r = 0; r < ROUNDS; r += 1) {
      await testDb.reset();
      g = await insertGraphG(testDb.pool);
      ctx = makeCtx(app, g);
      await cookieOf(ctx, 'A');
      const [r1, r2] = await Promise.all([requestPeer(ctx, 'A', g.id.F), requestPeer(ctx, 'A', g.id.F)]);
      expect([r1.status, r2.status].sort(), `回 ${r}`).toEqual([201, 409]);
      await expectError(r1.status === 409 ? r1 : r2, 409, 'REQUEST_ALREADY_PENDING');
      expect(await pendingBetween(g.id.A, g.id.F), `回 ${r}`).toBe(1);
      expect(
        await countOf(
          testDb.pool,
          "SELECT count(*)::int AS n FROM notifications WHERE recipient_peer_id = $1 AND kind = 'connection_request'",
          [g.id.F],
        ),
        `回 ${r}`,
      ).toBe(1);
    }
  });
});

describe('2人のピアの行のロック（S3-1-09・S3-2-04 の決定的な確かめ。data-model §2.16。ロックを外すと落ちる）', () => {
  it('S3-1: A と F の行がロックされている間の A→F は待つ。ロック中に F→A の返事待ちが入って確定すると、A→F は自動成立（201 accepted）になる（ロックが無いと部分ユニークで 409 になる）（S3-1-09）', async () => {
    collectLogs();
    await cookieOf(ctx, 'A');
    const lock = await holdRows(testDb.pool, [
      { table: 'peers', id: [g.id.A, g.id.F].sort()[0]! },
      { table: 'peers', id: [g.id.A, g.id.F].sort()[1]! },
    ]);
    let res: Response;
    try {
      const pending = requestPeer(ctx, 'A', g.id.F);
      expect(await within(pending)).toBe(STILL_WAITING);
      const ins = await lock.client.query<{ id: string }>(
        "INSERT INTO connection_requests (from_peer_id, to_peer_id, status) VALUES ($1, $2, 'pending') RETURNING id::text AS id",
        [g.id.F, g.id.A],
      );
      await lock.client.query(
        "INSERT INTO notifications (recipient_peer_id, kind, actor_peer_id, connection_request_id) VALUES ($1, 'connection_request', $2, $3)",
        [g.id.A, g.id.F, ins.rows[0]!.id],
      );
      await lock.finish(true);
      res = await pending;
    } finally {
      await lock.finish(false);
    }
    expect(res.status).toBe(201);
    expect(((await res.json()) as ConnectionRequest).status).toBe('accepted');
    expect(await connected(g.id.A, g.id.F)).toBe(1);
  });

  it('S3-1: ロックの順は id の小さい方から — 大きい方（A）の行だけをロックしている間に A→F を送ると、小さい方（F）の行は申請の処理がロックしている（S3-1-09）', async () => {
    collectLogs();
    await cookieOf(ctx, 'A');
    const [small, big] = [g.id.A, g.id.F].sort();
    const lock = await holdRows(testDb.pool, [{ table: 'peers', id: big! }]);
    let res: Response;
    try {
      const pending = requestPeer(ctx, 'A', g.id.F);
      expect(await within(pending)).toBe(STILL_WAITING);
      expect(await rowLocked(testDb.pool, { table: 'peers', id: small! })).toBe(true);
      await lock.finish(true);
      res = await pending;
    } finally {
      await lock.finish(false);
    }
    expect(res.status).toBe(201);
  });

  it('S3-1: ロックは FOR NO KEY UPDATE（FOR UPDATE ではない）— A と F の行を別の接続が FOR KEY SHARE（外部キーの確かめと同じ軽い共有ロック）で持っている間も、A→F は待たずに 201（data-model §2.16。テスト設計レビュー C1 提案13）（S3-1-09）', async () => {
    collectLogs();
    await cookieOf(ctx, 'A');
    const lock = await holdRows(
      testDb.pool,
      [g.id.A, g.id.F].sort().map((id) => ({ table: 'peers' as const, id })),
      'FOR KEY SHARE',
    );
    let res: Response | typeof STILL_WAITING;
    let pending: Promise<Response> | undefined;
    try {
      pending = requestPeer(ctx, 'A', g.id.F);
      res = await within(pending);
    } finally {
      await lock.finish(false);
    }
    // 待った（FOR UPDATE で共有ロックと衝突した）時も、後片付けとして申請の終わりを待つ
    if (res === STILL_WAITING) await pending;
    expect(res).not.toBe(STILL_WAITING);
    expect((res as Response).status).toBe(201);
  });

  for (const action of ['accept', 'decline'] as const) {
    it(`S3-2: ${action} は2人の行のロックを待つ。ロック中に申請が取り消されて確定すると 409 REQUEST_NOT_PENDING（つながりは増えない）（S3-2-04）`, async () => {
      collectLogs();
      const req = await requestPeerOk(ctx, 'A', 'F');
      await cookieOf(ctx, 'F');
      const lock = await holdRows(
        testDb.pool,
        [g.id.A, g.id.F].sort().map((id) => ({ table: 'peers' as const, id })),
      );
      let res: Response;
      try {
        const pending = respondPeer(ctx, 'F', req.id, action);
        expect(await within(pending)).toBe(STILL_WAITING);
        await lock.client.query(
          "UPDATE connection_requests SET status = 'cancelled', responded_at = now() WHERE id = $1",
          [req.id],
        );
        await lock.finish(true);
        res = await pending;
      } finally {
        await lock.finish(false);
      }
      await expectError(res, 409, 'REQUEST_NOT_PENDING');
      expect(await connected(g.id.A, g.id.F)).toBe(0);
      expect(await statusOf(req.id)).toBe('cancelled');
    });
  }
});

describe('承認・辞退（S3-2-01・S3-2-02・S3-2-07）', () => {
  it('S3-2: F が accept（本文なし）→ 200 accepted・respondedAt あり。connections に A-F の1行（小さい id が peer_a）。A から F は hop 1・pendingRequest null、degree F 2・A 3（S3-2-01）', async () => {
    const req = await requestPeerOk(ctx, 'A', 'F');
    const body = await respondPeerOk(ctx, 'F', req.id, 'accept');
    expect(body.id).toBe(req.id);
    expect(body.status).toBe('accepted');
    expect(body.respondedAt).toMatch(ISO_Z);
    expect(body.from).toEqual(g.summary.A);
    expect(body.to).toEqual(g.summary.F);
    const [lo, hi] = [g.id.A, g.id.F].sort();
    const conn = await testDb.pool.query(
      'SELECT peer_a::text, peer_b::text FROM connections WHERE peer_a = $1 AND peer_b = $2',
      [lo, hi],
    );
    expect(conn.rows).toEqual([{ peer_a: lo, peer_b: hi }]);
    const f = await getJson<PeerDetail>(ctx, 'A', `/api/v1/peers/${g.id.F}`);
    expect(f.relationToMe.hop).toBe(1);
    expect(f.relationToMe.pendingRequest).toBeNull();
    expect(f.degree).toBe(2);
    expect((await getJson<PeerDetail>(ctx, 'A', `/api/v1/peers/${g.id.A}`)).degree).toBe(3);
  });

  it('S3-2: 承認の後のお知らせ — F の申請のお知らせは既読・actionRequired false・accepted、F の unreadCount 0・pendingInboxCount 0。A に connection_request_accepted（actor F・request.id）が1件、未読（S3-2-01）', async () => {
    const req = await requestPeerOk(ctx, 'A', 'F');
    await respondPeerOk(ctx, 'F', req.id, 'accept');
    const listF = await noticesOf(ctx, 'F');
    const inbox = listF.notifications.find((n) => n.request?.id === req.id && n.kind === 'connection_request')!;
    expect(inbox.read).toBe(true);
    expect(inbox.actionRequired).toBe(false);
    expect(inbox.request!.status).toBe('accepted');
    expect(listF.unreadCount).toBe(0);
    expect((await meOf(ctx, 'F')).pendingInboxCount).toBe(0);
    const acc = await noticesFor(ctx, 'A', 'connection_request_accepted');
    expect(acc).toHaveLength(1);
    expect(Object.keys(acc[0]!).sort()).toEqual(
      ['actionRequired', 'actor', 'createdAt', 'id', 'kind', 'read', 'request'].sort(),
    );
    expect(acc[0]!.actor).toEqual(g.summary.F);
    expect(acc[0]!.request!.id).toBe(req.id);
    expect(acc[0]!.read).toBe(false);
    expect(acc[0]!.actionRequired).toBe(false);
  });

  it('S3-2: F が decline → 200 declined、つながりは増えない、F のお知らせは既読。A に connection_request_declined（actor F）が1件。A がもう一度 F へ → 201（S3-2-02）', async () => {
    const req = await requestPeerOk(ctx, 'A', 'F');
    const body = await respondPeerOk(ctx, 'F', req.id, 'decline');
    expect(body.status).toBe('declined');
    expect(body.respondedAt).toMatch(ISO_Z);
    expect(await connected(g.id.A, g.id.F)).toBe(0);
    const inbox = await noticesFor(ctx, 'F', 'connection_request', req.id);
    expect(inbox[0]!.read).toBe(true);
    expect(inbox[0]!.actionRequired).toBe(false);
    const dec = await noticesFor(ctx, 'A', 'connection_request_declined');
    expect(dec).toHaveLength(1);
    expect(dec[0]!.actor).toEqual(g.summary.F);
    expect(dec[0]!.request!.id).toBe(req.id);
    expect((await requestPeer(ctx, 'A', g.id.F)).status).toBe(201);
  });

  it('S3-2: 承認の後の図 — A 中心 depth=1 の nodes に F（hop 1）と edges に A-F。F 中心 depth=1 の nodes に A（S3-2-07）', async () => {
    const req = await requestPeerOk(ctx, 'A', 'F');
    await respondPeerOk(ctx, 'F', req.id, 'accept');
    type Net = { nodes: { id: string; hop: number }[]; edges: { source: string; target: string }[] };
    const na = await getJson<Net>(ctx, 'A', `/api/v1/peers/${g.id.A}/network?depth=1`);
    expect(na.nodes.find((n) => n.id === g.id.F)?.hop).toBe(1);
    const [lo, hi] = [g.id.A, g.id.F].sort();
    expect(na.edges.some((e) => e.source === lo && e.target === hi)).toBe(true);
    const nf = await getJson<Net>(ctx, 'F', `/api/v1/peers/${g.id.F}/network?depth=1`);
    expect(nf.nodes.map((n) => n.id)).toContain(g.id.A);
  });
});

describe('返事の拒否（S3-2-03）', () => {
  it('S3-2: (1) 申請した A が accept → 403 (2) 関係のない C が decline → 403。状態が変わらない（S3-2-03）', async () => {
    const req = await requestPeerOk(ctx, 'A', 'F');
    const before = await stateSnapshotS3(testDb.pool);
    await expectError(await respondPeer(ctx, 'A', req.id, 'accept'), 403, 'FORBIDDEN');
    await expectError(await respondPeer(ctx, 'C', req.id, 'decline'), 403, 'FORBIDDEN');
    expect(await stateSnapshotS3(testDb.pool)).toEqual(before);
  });

  it('S3-2: (3) 承認済みに F が accept・decline → 409 REQUEST_NOT_PENDING (5) 承認済みに C が accept → 403。(4) 取り消し済みに accept → 409。状態が変わらない（S3-2-03）', async () => {
    const req = await requestPeerOk(ctx, 'A', 'F');
    await respondPeerOk(ctx, 'F', req.id, 'accept');
    const cancelled = await requestPeerOk(ctx, 'B', 'E');
    await respondPeerOk(ctx, 'B', cancelled.id, 'cancel');
    const before = await stateSnapshotS3(testDb.pool);
    await expectError(await respondPeer(ctx, 'F', req.id, 'accept'), 409, 'REQUEST_NOT_PENDING');
    await expectError(await respondPeer(ctx, 'F', req.id, 'decline'), 409, 'REQUEST_NOT_PENDING');
    await expectError(await respondPeer(ctx, 'C', req.id, 'accept'), 403, 'FORBIDDEN');
    await expectError(await respondPeer(ctx, 'E', cancelled.id, 'accept'), 409, 'REQUEST_NOT_PENDING');
    expect(await stateSnapshotS3(testDb.pool)).toEqual(before);
  });

  it('S3-2: (6) 存在しない uuid・グループの接続の申請の id → 404 REQUEST_NOT_FOUND (7) abc → 400 (8) Cookie なし → 401（accept・decline とも）（S3-2-03）', async () => {
    const req = await requestPeerOk(ctx, 'A', 'F');
    const gid = await insertGroup(testDb.pool, {
      name: '接続の申請の会',
      createdBy: g.id.B,
      members: [g.id.B],
      interfaceIds: [g.iface.t1],
    });
    const gr = await testDb.pool.query<{ id: string }>(
      "INSERT INTO group_connection_requests (from_peer_id, to_group_id, requested_by, stage) VALUES ($1, $2, $1, 'to') RETURNING id::text AS id",
      [g.id.F, gid],
    );
    const before = await stateSnapshotS3(testDb.pool);
    for (const action of ['accept', 'decline'] as const) {
      await expectError(await respondPeer(ctx, 'F', MISSING_ID, action), 404, 'REQUEST_NOT_FOUND');
      await expectError(await respondPeer(ctx, 'F', gr.rows[0]!.id, action), 404, 'REQUEST_NOT_FOUND');
      await expectError(await respondPeer(ctx, 'F', 'abc', action), 400, 'VALIDATION_ERROR');
      await expectError(await call(app(), `${PATH}/${req.id}/${action}`, { method: 'POST' }), 401, 'UNAUTHENTICATED');
    }
    expect(await stateSnapshotS3(testDb.pool)).toEqual(before);
  });

  it('S3-2: (9) 正しい Cookie で DB 接続エラーの状態 → accept・decline は 503 DB_UNAVAILABLE で状態が変わらない。申請の id を大文字にしても accept できる（S3-2-03）', async () => {
    const req = await requestPeerOk(ctx, 'A', 'F');
    const cookie = await cookieOf(ctx, 'F');
    const before = await stateSnapshotS3(testDb.pool);
    for (const allow of [0, 1]) {
      for (const action of ['accept', 'decline']) {
        await expectError(
          await call(makeApp({ db: guardedDb(testDb.pool, allow).db }), `${PATH}/${req.id}/${action}`, {
            method: 'POST',
            cookie,
          }),
          503,
          'DB_UNAVAILABLE',
        );
      }
    }
    expect(await stateSnapshotS3(testDb.pool)).toEqual(before);
    const upper = await respondPeer(ctx, 'F', req.id.toUpperCase(), 'accept');
    expect(upper.status).toBe(200);
    expect(((await upper.json()) as ConnectionRequest).id).toBe(req.id);
  });
});

describe('同時の返事（S3-2-04。10回くり返す）', () => {
  const ROUNDS = 10;

  it('S3-2: (1) F の accept と decline を同時 → 1つが 200、もう1つが 409 REQUEST_NOT_PENDING。つながりの有無が成功した方と合う（S3-2-04）', async () => {
    collectLogs();
    for (let r = 0; r < ROUNDS; r += 1) {
      await testDb.reset();
      g = await insertGraphG(testDb.pool);
      ctx = makeCtx(app, g);
      const req = await requestPeerOk(ctx, 'A', 'F');
      await cookieOf(ctx, 'F');
      const [acc, dec] = await Promise.all([
        respondPeer(ctx, 'F', req.id, 'accept'),
        respondPeer(ctx, 'F', req.id, 'decline'),
      ]);
      expect([acc.status, dec.status].sort(), `回 ${r}`).toEqual([200, 409]);
      await expectError(acc.status === 409 ? acc : dec, 409, 'REQUEST_NOT_PENDING');
      const accepted = acc.status === 200;
      expect(await statusOf(req.id), `回 ${r}`).toBe(accepted ? 'accepted' : 'declined');
      expect(await connected(g.id.A, g.id.F), `回 ${r}`).toBe(accepted ? 1 : 0);
    }
  });

  it('S3-2: (2) F の accept と A の cancel を同時 → 1つが 200、もう1つが 409。accepted ならつながり1行、cancelled なら0行（S3-2-04）', async () => {
    collectLogs();
    for (let r = 0; r < ROUNDS; r += 1) {
      await testDb.reset();
      g = await insertGraphG(testDb.pool);
      ctx = makeCtx(app, g);
      const req = await requestPeerOk(ctx, 'A', 'F');
      await cookieOf(ctx, 'F');
      const [acc, can] = await Promise.all([
        respondPeer(ctx, 'F', req.id, 'accept'),
        respondPeer(ctx, 'A', req.id, 'cancel'),
      ]);
      expect([acc.status, can.status].sort(), `回 ${r}`).toEqual([200, 409]);
      await expectError(acc.status === 409 ? acc : can, 409, 'REQUEST_NOT_PENDING');
      const status = await statusOf(req.id);
      expect(status, `回 ${r}`).toBe(acc.status === 200 ? 'accepted' : 'cancelled');
      expect(await connected(g.id.A, g.id.F), `回 ${r}`).toBe(status === 'accepted' ? 1 : 0);
    }
  });
});

describe('承認の1つのトランザクションと本文（S3-2-05・S3-2-06）', () => {
  it('S3-2: connections への insert を失敗させる → accept は 500、申請は pending、F のお知らせは未読、A に結果のお知らせが無い（S3-2-05）', async () => {
    collectLogs();
    const req = await requestPeerOk(ctx, 'A', 'F');
    await cookieOf(ctx, 'F');
    await failInsert(testDb.pool, 'connections');
    try {
      await expectError(await respondPeer(ctx, 'F', req.id, 'accept'), 500, 'INTERNAL_ERROR');
    } finally {
      await dropFailInsert(testDb.pool, 'connections');
    }
    expect(await statusOf(req.id)).toBe('pending');
    const inbox = await noticesFor(ctx, 'F', 'connection_request', req.id);
    expect(inbox[0]!.read).toBe(false);
    expect(inbox[0]!.actionRequired).toBe(true);
    expect((await noticesOf(ctx, 'A')).notifications).toEqual([]);
  });

  it('S3-2: accept・decline・cancel に 64KB の本文を付けても本文を読まずに通常どおり（413 にならない）（S3-2-06）', async () => {
    const r1 = await requestPeerOk(ctx, 'A', 'F');
    const r2 = await requestPeerOk(ctx, 'B', 'E');
    const r3 = await requestPeerOk(ctx, 'C', 'E');
    const send = async (who: 'F' | 'E' | 'C', id: string, action: string) =>
      call(app(), `${PATH}/${id}/${action}`, {
        method: 'POST',
        cookie: await cookieOf(ctx, who),
        rawBody: BIG,
        contentType: 'application/json',
      });
    expect((await send('F', r1.id, 'accept')).status).toBe(200);
    expect((await send('E', r2.id, 'decline')).status).toBe(200);
    expect((await send('C', r3.id, 'cancel')).status).toBe(200);
    await expectError(await send('F', r1.id, 'decline'), 409, 'REQUEST_NOT_PENDING');
  });
});

describe('取り消し（S3-3-01・S3-3-02）', () => {
  it('S3-3: A が cancel（本文なし）→ 200 cancelled・respondedAt あり。F の申請のお知らせが既読・actionRequired false・cancelled で unreadCount が1減る。取り消しのお知らせは誰にも増えない。A から F の pendingRequest null。もう一度申請できる（S3-3-01）', async () => {
    const req = await requestPeerOk(ctx, 'A', 'F');
    expect((await noticesOf(ctx, 'F')).unreadCount).toBe(1);
    const countBefore = await countOf(testDb.pool, 'SELECT count(*)::int AS n FROM notifications');
    const body = await respondPeerOk(ctx, 'A', req.id, 'cancel');
    expect(body.status).toBe('cancelled');
    expect(body.respondedAt).toMatch(ISO_Z);
    const listF = await noticesOf(ctx, 'F');
    const inbox = listF.notifications.find((n) => n.request?.id === req.id)!;
    expect(inbox.read).toBe(true);
    expect(inbox.actionRequired).toBe(false);
    expect(inbox.request!.status).toBe('cancelled');
    expect(listF.unreadCount).toBe(0);
    expect(await countOf(testDb.pool, 'SELECT count(*)::int AS n FROM notifications')).toBe(countBefore);
    expect((await getJson<PeerDetail>(ctx, 'A', `/api/v1/peers/${g.id.F}`)).relationToMe.pendingRequest).toBeNull();
    expect((await requestPeer(ctx, 'A', g.id.F)).status).toBe(201);
  });

  it('S3-3: (1) 受け取った F が cancel → 403 (2) 関係のない C → 403 (3) 取り消し済み・承認済み・辞退済みに A が cancel → 409 REQUEST_NOT_PENDING。状態が変わらない（S3-3-02）', async () => {
    const pending = await requestPeerOk(ctx, 'A', 'F');
    const cancelled = await requestPeerOk(ctx, 'A', 'E');
    await respondPeerOk(ctx, 'A', cancelled.id, 'cancel');
    const accepted = await requestPeerOk(ctx, 'B', 'E');
    await respondPeerOk(ctx, 'E', accepted.id, 'accept');
    const declined = await requestPeerOk(ctx, 'B', 'F');
    await respondPeerOk(ctx, 'F', declined.id, 'decline');
    const before = await stateSnapshotS3(testDb.pool);
    await expectError(await respondPeer(ctx, 'F', pending.id, 'cancel'), 403, 'FORBIDDEN');
    await expectError(await respondPeer(ctx, 'C', pending.id, 'cancel'), 403, 'FORBIDDEN');
    await expectError(await respondPeer(ctx, 'A', cancelled.id, 'cancel'), 409, 'REQUEST_NOT_PENDING');
    await expectError(await respondPeer(ctx, 'B', accepted.id, 'cancel'), 409, 'REQUEST_NOT_PENDING');
    await expectError(await respondPeer(ctx, 'B', declined.id, 'cancel'), 409, 'REQUEST_NOT_PENDING');
    expect(await stateSnapshotS3(testDb.pool)).toEqual(before);
  });

  it('S3-3: (4) 存在しない uuid → 404 REQUEST_NOT_FOUND (5) abc → 400 (6) Cookie なし → 401 (7) DB 接続エラーの状態 → 503（S3-3-02）', async () => {
    const req = await requestPeerOk(ctx, 'A', 'F');
    const cookie = await cookieOf(ctx, 'A');
    const before = await stateSnapshotS3(testDb.pool);
    await expectError(await respondPeer(ctx, 'A', MISSING_ID, 'cancel'), 404, 'REQUEST_NOT_FOUND');
    await expectError(await respondPeer(ctx, 'A', 'abc', 'cancel'), 400, 'VALIDATION_ERROR');
    await expectError(await call(app(), `${PATH}/${req.id}/cancel`, { method: 'POST' }), 401, 'UNAUTHENTICATED');
    for (const allow of [0, 1]) {
      await expectError(
        await call(makeApp({ db: guardedDb(testDb.pool, allow).db }), `${PATH}/${req.id}/cancel`, {
          method: 'POST',
          cookie,
        }),
        503,
        'DB_UNAVAILABLE',
      );
    }
    expect(await stateSnapshotS3(testDb.pool)).toEqual(before);
  });
});
