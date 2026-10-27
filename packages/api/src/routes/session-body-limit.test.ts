// POST /session の本文の大きさの上限（1024 バイト・413 REQUEST_REJECTED）のテスト。受入条件 S1-1-18・T1-1-06（サイクル2で新設）
// ADR 0005「Sprint 1 サイクル2 追記 › 本文の大きさの上限」: UTF-8 のバイト数で数え、上限までしか読まず、
// 大きさの確認はメディアタイプ・JSON の確認より先。本文の長さのヘッダーがある時も無い時も同じ結果にする
// サイクル3で追加: S1-1-18 (8)（DB が使えなくても上限超えは 413）、S1-1-05 (7)（本文を読む途中の失敗は 400）と
// その T1-1-06（ログなし）。ADR 0005「Sprint 1 サイクル3 追記 › 本文を読む途中の失敗は 400」
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { brokenAfterFirstChunk } from '../test/broken-body';
import { createTestDb } from '../test/db';
import { type GraphG, insertGraphG } from '../test/graph-g';
import {
  call,
  collectLogs,
  expectError,
  expectNoSetCookie,
  guardedDb,
  makeApp,
  sessionSetCookies,
} from '../test/app-helpers';

let testDb: Awaited<ReturnType<typeof createTestDb>>;
let g: GraphG;

beforeAll(async () => {
  testDb = await createTestDb();
});

beforeEach(async () => {
  await testDb.reset();
  g = await insertGraphG(testDb.pool);
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await testDb?.reset();
  await testDb?.pool.end();
});

/** 上限（UTF-8 のバイト数） */
const LIMIT = 1024;

function app() {
  return makeApp({ db: testDb.db });
}

function bytesOf(text: string): number {
  return Buffer.byteLength(text, 'utf8');
}

/** JSON の後ろに半角の空白を足して、UTF-8 でちょうど n バイトにする（JSON として正しいまま） */
function padTo(json: string, n: number): string {
  const rest = n - bytesOf(json);
  if (rest < 0) throw new Error(`本文が既に ${n} バイトを超えています`);
  const body = json + ' '.repeat(rest);
  expect(bytesOf(body)).toBe(n);
  return body;
}

/** `{"peerId":"<A の id>"}` を n バイトにしたもの */
function loginBody(n: number): string {
  return padTo(JSON.stringify({ peerId: g.id.A }), n);
}

/** 本文の長さのヘッダーを付けずに送る（テストの要求の作り方の既定。Request は文字列の本文に長さのヘッダーを足さない） */
async function postRaw(body: string, contentType = 'application/json'): Promise<Response> {
  // 送り方は前提の確認のテスト（ヘッダーが付かないこと）と同じ call を使う。call を変えたら前提のテストが知らせる
  return call(app(), '/api/v1/session', { method: 'POST', rawBody: body, contentType });
}

/** 本文の長さのヘッダーを正しい値で明示して送る（ブラウザ・curl と同じ形） */
async function postWithLength(body: string, contentType = 'application/json'): Promise<Response> {
  const req = new Request('http://localhost/api/v1/session', {
    method: 'POST',
    headers: { 'Content-Type': contentType, 'Content-Length': String(bytesOf(body)) },
    body,
  });
  // 前提: 要求に長さのヘッダーが本当に付いている
  expect(req.headers.get('content-length')).toBe(String(bytesOf(body)));
  return app().request(req);
}

describe('POST /session の本文の上限（S1-1-18）', () => {
  it('S1-1: 前提の確認 — (1)〜(5) が使う送り方（postRaw → call → app.request）でアプリに届く要求には本文の長さのヘッダーが付かない（「ヘッダーなし」の通り道を通ること）（S1-1-18）', async () => {
    // テスト設計レビュー C2 の提案: 別に作った Request ではなく、実際に (1)〜(5) が通る call の要求を見る。
    // app.request は内部で app.fetch に Request を渡すので、fetch を包んでアプリに届いた要求のヘッダーを控える
    const a = app();
    const seen: (string | null)[] = [];
    const original = a.fetch;
    a.fetch = ((req: Request, ...rest: unknown[]) => {
      seen.push(req.headers.get('content-length'));
      return (original as (...args: unknown[]) => Response | Promise<Response>)(req, ...rest);
    }) as typeof a.fetch;
    const res = await call(a, '/api/v1/session', {
      method: 'POST',
      rawBody: loginBody(LIMIT),
      contentType: 'application/json',
    });
    expect(res.status).toBe(200);
    // 包んだ fetch を本当に通ったこと（通っていなければ、ヘッダーの確認が空振りになる）
    expect(seen).toHaveLength(1);
    expect(seen[0]).toBeNull();
  });

  it('S1-1: (1) ちょうど 1024 バイトの本文は200と Set-Cookie（上限ちょうどは受け付ける）（S1-1-18）', async () => {
    const res = await postRaw(loginBody(LIMIT));
    expect(res.status).toBe(200);
    expect(sessionSetCookies(res)).toHaveLength(1);
  });

  it('S1-1: (2) 1025 バイトの本文は413 REQUEST_REJECTED（本文ちょうど）で Set-Cookie なし（S1-1-18）', async () => {
    const res = await postRaw(loginBody(LIMIT + 1));
    await expectError(res, 413, 'REQUEST_REJECTED');
    expectNoSetCookie(res);
  });

  it('S1-1: (3) Content-Type が text/plain で 2048 バイトなら413（400 ではない。大きさの確認がメディアタイプの確認より先）（S1-1-18）', async () => {
    const res = await postRaw(loginBody(2048), 'text/plain');
    await expectError(res, 413, 'REQUEST_REJECTED');
    expectNoSetCookie(res);
  });

  it('S1-1: (4) application/json で 1MB の本文は413で、500 にならない（S1-1-18）', async () => {
    const res = await postRaw(loginBody(1024 * 1024));
    await expectError(res, 413, 'REQUEST_REJECTED');
    expectNoSetCookie(res);
  });

  it('S1-1: (5) 文字数は 1024 以下でも UTF-8 で 1025 バイトなら413（文字数ではなくバイト数で数える）（S1-1-18）', async () => {
    // 「あ」は UTF-8 で 3 バイト。300 文字で 900 バイト分を足し、残りを空白で 1025 バイトにする
    const json = JSON.stringify({ peerId: g.id.A, memo: 'あ'.repeat(300) });
    const body = padTo(json, LIMIT + 1);
    expect(body.length, '文字数が 1024 を超えている（バイト数で数えることを確かめられない）').toBeLessThanOrEqual(
      LIMIT,
    );
    const res = await postRaw(body);
    await expectError(res, 413, 'REQUEST_REJECTED');
    expectNoSetCookie(res);
  });

  it('S1-1: (5) の対照 — 同じ作り方でちょうど 1024 バイトなら200（多バイトの文字を含む本文も上限ちょうどは受け付ける）（S1-1-18）', async () => {
    const json = JSON.stringify({ peerId: g.id.A, memo: 'あ'.repeat(300) });
    const res = await postRaw(padTo(json, LIMIT));
    expect(res.status).toBe(200);
    expect(sessionSetCookies(res)).toHaveLength(1);
  });

  it('S1-1: (6) 本文の長さのヘッダーを明示した 1024 バイトは200と Set-Cookie（S1-1-18）', async () => {
    const res = await postWithLength(loginBody(LIMIT));
    expect(res.status).toBe(200);
    expect(sessionSetCookies(res)).toHaveLength(1);
  });

  it('S1-1: (6) 本文の長さのヘッダーを明示した 1025 バイトは413（本文ちょうど）で Set-Cookie なし（S1-1-18）', async () => {
    const res = await postWithLength(loginBody(LIMIT + 1));
    await expectError(res, 413, 'REQUEST_REJECTED');
    expectNoSetCookie(res);
  });

  it('S1-1: S1-1-18 (7) 長さのヘッダーなしで終わりなく出し続ける本文は2秒以内に413、取り出された量は 4096 バイト以下（上限までしか読まない）（S1-1-18）', async () => {
    let pulled = 0;
    let stopped = false;
    const chunk = new TextEncoder().encode(' '.repeat(256));
    const stream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        // 1回ごとに時計の処理へ順番を譲る（すぐ値を返し続けると、全部読む実装では 2秒の時計が動かなくなるため）
        await new Promise((resolve) => setTimeout(resolve, 0));
        // 2秒を過ぎた、または 1MB を出した時点で終わらせる（全部読む実装でもテストが止まり続けない・メモリを使い切らないように）
        if (stopped || pulled >= 1024 * 1024) {
          controller.close();
          return;
        }
        pulled += chunk.byteLength;
        controller.enqueue(chunk);
      },
    });
    const init = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: stream,
      duplex: 'half',
    } as RequestInit;

    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<'timeout'>((resolve) => {
      timer = setTimeout(() => resolve('timeout'), 2000);
    });
    const result = await Promise.race([app().request('/api/v1/session', init), timeout]);
    clearTimeout(timer);
    stopped = true;

    expect(result, '2秒以内に応答が返らない（本文を最後まで読もうとしている）').not.toBe('timeout');
    const res = result as Response;
    await expectError(res, 413, 'REQUEST_REJECTED');
    expectNoSetCookie(res);
    expect(pulled, '上限を大きく超えて本文を読んでいる').toBeLessThanOrEqual(4096);
  });
});

describe('DB が使えない時も上限超えは 413（S1-1-18 (8)。サイクル3で追加）', () => {
  // 大きさの確認は DB を使う処理より先（ADR 0005「413 の判定は…より先」）。Sprint 3 で全業務 API に共通の前処理
  // （マイグレーション未完了なら 503）をルートの前に置いた時の退行を見つけるためのテスト（総合レビュー C2 の提案）。
  // 本文の長さのヘッダーなし（(2) と同じ送り方）とヘッダー付き（(6) と同じ送り方）の両方で確かめる
  const senders: { label: string; send: (a: ReturnType<typeof makeApp>, body: string) => Promise<Response> }[] = [
    {
      label: '長さのヘッダーなし',
      send: (a, body) => call(a, '/api/v1/session', { method: 'POST', rawBody: body, contentType: 'application/json' }),
    },
    {
      label: '長さのヘッダー付き',
      send: async (a, body) =>
        a.request(
          new Request('http://localhost/api/v1/session', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Content-Length': String(bytesOf(body)) },
            body,
          }),
        ),
    },
  ];

  for (const { label, send } of senders) {
    it(`S1-1: (8) マイグレーション未完了（isMigrated が false）でも 1025 バイトは503ではなく413（本文ちょうど）、Set-Cookie なし、DB に問い合わせない（${label}）（S1-1-18）`, async () => {
      const guarded = guardedDb(testDb.pool, Number.POSITIVE_INFINITY);
      const a = makeApp({ db: guarded.db, isMigrated: () => false });
      const res = await send(a, loginBody(LIMIT + 1));
      await expectError(res, 413, 'REQUEST_REJECTED');
      expectNoSetCookie(res);
      expect(guarded.calls()).toBe(0);
    });

    it(`S1-1: (8) DB の問い合わせが接続エラーの状態でも 1025 バイトは503ではなく413（本文ちょうど）、Set-Cookie なし、DB に問い合わせない（${label}）（S1-1-18）`, async () => {
      const guarded = guardedDb(testDb.pool, 0);
      const a = makeApp({ db: guarded.db });
      const res = await send(a, loginBody(LIMIT + 1));
      await expectError(res, 413, 'REQUEST_REJECTED');
      expectNoSetCookie(res);
      expect(guarded.calls()).toBe(0);
    });
  }

  it('S1-1: (8) の前提の確認 — 同じ差し替えで上限以下の正しい本文は503 DB_UNAVAILABLE（差し替えが効いている。413 が差し替えの空振りで出ていないこと）（S1-1-18）', async () => {
    const migrating = makeApp({ db: testDb.db, isMigrated: () => false });
    const r1 = await call(migrating, '/api/v1/session', {
      method: 'POST',
      rawBody: loginBody(LIMIT),
      contentType: 'application/json',
    });
    await expectError(r1, 503, 'DB_UNAVAILABLE');
    expectNoSetCookie(r1);
    const refused = makeApp({ db: guardedDb(testDb.pool, 0).db });
    const r2 = await call(refused, '/api/v1/session', {
      method: 'POST',
      rawBody: loginBody(LIMIT),
      contentType: 'application/json',
    });
    await expectError(r2, 503, 'DB_UNAVAILABLE');
    expectNoSetCookie(r2);
  });
});

/**
 * S1-1-05 (7) の要求を送る（Content-Type: application/json、長さのヘッダーなし）。
 * 本文は最初のかたまり first（既定は `{"peerId":"` の11バイト）を出した後、次の読み取りで失敗する（src/test/broken-body.ts）
 */
async function postBroken(a: ReturnType<typeof makeApp>, first = '{"peerId":"') {
  const { stream, counter } = brokenAfterFirstChunk(first);
  const req = new Request('http://localhost/api/v1/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: stream,
    duplex: 'half',
  } as RequestInit);
  // 前提: 長さのヘッダーが付いていない
  expect(req.headers.get('content-length')).toBeNull();
  const res = await a.request(req);
  return { res, counter };
}

describe('本文を読む途中の失敗は 400（S1-1-05 (7)。サイクル3で追加）', () => {
  it('S1-1: S1-1-05 (7) 最初のかたまり（`{"peerId":"` の11バイト）の後に読み取りが失敗する本文は400 VALIDATION_ERROR（本文ちょうど。500 にならない）、Set-Cookie なし（S1-1-05）', async () => {
    const { res, counter } = await postBroken(app());
    // 前提: 最初のかたまりを読んだ後の読み取りまで進んでいる（読む前に断る実装の空振りではない）
    expect(counter.pulls, '本文の読み取りが失敗の時点まで進んでいない').toBeGreaterThanOrEqual(2);
    expect(res.status, '本文を読む途中の失敗が 400 になっていない').not.toBe(500);
    await expectError(res, 400, 'VALIDATION_ERROR');
    expectNoSetCookie(res);
  });

  it('S1-1: S1-1-05 (7) の補強 — 最初のかたまりが正しいログインの本文全体でも、次の読み取りで失敗したら400 VALIDATION_ERROR（本文ちょうど）、Set-Cookie なし（途中で切れた要求でログインが成立しない）（S1-1-05）', async () => {
    // テスト設計レビュー C3 の提案: 読み取りの失敗を握りつぶして読めた所までの本文を返す実装は、
    // `{"peerId":"` だけの本文では JSON の検証で 400 になり見つけられない。読めた所までが正しい本文なら 200 になるので、ここで止める
    const { res, counter } = await postBroken(app(), JSON.stringify({ peerId: g.id.A }));
    expect(counter.pulls, '本文の読み取りが失敗の時点まで進んでいない').toBeGreaterThanOrEqual(2);
    expect(res.status, '途中で切れた要求でログインが成立した（読み取りの失敗を握りつぶしている）').not.toBe(200);
    await expectError(res, 400, 'VALIDATION_ERROR');
    expectNoSetCookie(res);
  });
});

describe('POST /session の上限超え・マイグレーション未完了・本文を読む途中の失敗のログ（T1-1-06）', () => {
  it('T1-1: S1-1-05 (7) の 400（本文を読む途中の失敗）はログ（console と標準エラー）を出さない（T1-1-06。サイクル3で追加）', async () => {
    const logged = collectLogs();
    const { res } = await postBroken(app());
    expect(res.status).toBe(400);
    expect(logged).toEqual([]);
  });

  it('T1-1: S1-1-18 (2) の 413（本文の長さのヘッダーなし）はログ（console と標準エラー）を出さない（T1-1-06）', async () => {
    const logged = collectLogs();
    const res = await postRaw(loginBody(LIMIT + 1));
    expect(res.status).toBe(413);
    expect(logged).toEqual([]);
  });

  it('T1-1: S1-1-18 (6) の 413（本文の長さのヘッダー付き）はログ（console と標準エラー）を出さない（T1-1-06）', async () => {
    const logged = collectLogs();
    const res = await postWithLength(loginBody(LIMIT + 1));
    expect(res.status).toBe(413);
    expect(logged).toEqual([]);
  });

  it('T1-1: S1-1-15 のマイグレーション未完了の 503 DB_UNAVAILABLE（業務上のエラーの例外）はログを出さない（T1-1-06）', async () => {
    const logged = collectLogs();
    const a = makeApp({ db: testDb.db, isMigrated: () => false });
    const res = await call(a, '/api/v1/peers');
    await expectError(res, 503, 'DB_UNAVAILABLE');
    expect(logged).toEqual([]);
  });
});
