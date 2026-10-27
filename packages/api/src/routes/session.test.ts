// ログイン（GET /peers・POST /session・DELETE /session・GET /me）のテスト。受入条件 S1-1-01〜S1-1-16
// scb_test にテスト用のグラフ G を入れて行う（docs/sprints/sprint-1.md）。ADR 0007（署名付き Cookie）
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seed } from '../db/seed';
import { createTestDb } from '../test/db';
import { type GraphG, insertGraphG, insertPeer } from '../test/graph-g';
import {
  SESSION_MAX_AGE,
  SIGN_A,
  SIGN_B,
  T0_MS,
  call,
  cookieAttributes,
  cookieValue,
  createClock,
  detectEncoder,
  expectClearsSession,
  expectError,
  expectNoSetCookie,
  forgeSigned,
  guardedDb,
  joinSessionValue,
  login,
  makeApp,
  sessionCookieOf,
  sessionSetCookies,
  setCookies,
  splitSessionValue,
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

afterAll(async () => {
  await testDb?.reset();
  await testDb?.pool.end();
});

const UUID_LOWER = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** G に無い uuid */
const MISSING_ID = '00000000-0000-4000-8000-000000000000';

function app(clock = createClock()) {
  return makeApp({ db: testDb.db, clock });
}

/**
 * Me の期待値。Sprint 2 で unreadNotificationCount が加わった（openapi 0.3.0。G にはお知らせが無いので 0）。
 * 受入条件 sprint-2.md「Sprint 0・1 の受入条件の読み替え」（S1-1-02・S1-1-03・S1-1-17）
 */
function meOf(name: keyof GraphG['id'], pendingInboxCount: number) {
  return { peer: g.summary[name], pendingInboxCount, unreadNotificationCount: 0 };
}

describe('GET /api/v1/peers', () => {
  it('S1-1: Cookie なしで200、G の7人が subnet → name → id の順で、各要素はちょうど4項目・id は小文字の uuid（S1-1-01）', async () => {
    const res = await call(app(), '/api/v1/peers');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type') ?? '').toMatch(/^application\/json/);
    const body = (await res.json()) as { peers: Record<string, unknown>[] };
    expect(Object.keys(body)).toEqual(['peers']);
    expect(body.peers.map((p) => p.name)).toEqual(['D', 'E', 'F', 'X', 'A', 'B', 'C']);
    for (const p of body.peers) {
      expect(Object.keys(p).sort()).toEqual(['affiliation', 'id', 'name', 'subnet']);
      expect(p.id).toMatch(UUID_LOWER);
    }
    expect(body.peers).toEqual(['D', 'E', 'F', 'X', 'A', 'B', 'C'].map((n) => g.summary[n as 'A']));
  });

  it('S1-1: 同じ subnet・同じ name の2人は id の文字列順に並ぶ（S1-1-01）', async () => {
    const p1 = await insertPeer(testDb.pool, { name: '同名', subnet: 's1' });
    const p2 = await insertPeer(testDb.pool, { name: '同名', subnet: 's1' });
    const res = await call(app(), '/api/v1/peers');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { peers: { id: string; name: string }[] };
    const same = body.peers.filter((p) => p.name === '同名').map((p) => p.id);
    expect(same).toEqual([p1, p2].sort());
    // 同名の2人は s1 の中で name の順の位置（'X' < '同名'）にある
    expect(body.peers.map((p) => p.name)).toEqual(['D', 'E', 'F', 'X', '同名', '同名', 'A', 'B', 'C']);
  });

  it('S1-1: name は文字コード順（言語の並び順ではない）。同じ subnet の a と B は B → a の順（S1-1-01）', async () => {
    // 文字コード順は 'B'(0x42) < 'a'(0x61)。言語の並び順（localeCompare・Intl.Collator・言語の照合順序）では a < B になる
    await insertPeer(testDb.pool, { name: 'a', subnet: 's3' });
    await insertPeer(testDb.pool, { name: 'B', subnet: 's3' });
    const res = await call(app(), '/api/v1/peers');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { peers: { name: string; subnet: string }[] };
    expect(body.peers.filter((p) => p.subnet === 's3').map((p) => p.name)).toEqual(['B', 'a']);
  });
});

describe('POST /api/v1/session', () => {
  it('S1-1: A でログインすると200、本文がちょうど Me、Set-Cookie は1つで属性が ADR 0007 のとおり（S1-1-02）', async () => {
    const res = await call(app(), '/api/v1/session', { method: 'POST', json: { peerId: g.id.A } });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type') ?? '').toMatch(/^application\/json/);
    expect(await res.text()).toBe(JSON.stringify(meOf('A', 1)));

    expect(setCookies(res)).toHaveLength(1);
    const sc = setCookies(res)[0]!;
    expect(sc).toMatch(/^scb_session=/);
    expect(cookieValue(sc)).not.toBe('');
    const attrs = cookieAttributes(sc);
    expect(attrs.has('httponly')).toBe(true);
    expect(attrs.get('samesite')?.toLowerCase()).toBe('lax');
    expect(attrs.get('path')).toBe('/api/v1');
    expect(attrs.get('max-age')).toBe(String(SESSION_MAX_AGE));
    expect(attrs.has('secure')).toBe(false);
    expect(attrs.has('domain')).toBe(false);
  });

  // S1-1-05 の (1)〜(6)。(7)（本文を読む途中の失敗。サイクル3で追加）は ReadableStream を使うため session-body-limit.test.ts にある
  it('S1-1: 本文が不正（6通り）ならすべて400 VALIDATION_ERROR で、Set-Cookie を返さない（壊れた JSON も500にならない）（S1-1-05）', async () => {
    const a = app();
    const cases: { label: string; rawBody?: string; contentType?: string | null }[] = [
      { label: '(1) {}', rawBody: '{}', contentType: 'application/json' },
      { label: '(2) peerId が uuid でない', rawBody: '{"peerId":"abc"}', contentType: 'application/json' },
      { label: '(3) peerId が数値', rawBody: '{"peerId":123}', contentType: 'application/json' },
      { label: '(4) 壊れた JSON', rawBody: '{"peerId":', contentType: 'application/json' },
      { label: '(5) 本文なし', contentType: 'application/json' },
      {
        label: '(6) Content-Type が text/plain',
        rawBody: JSON.stringify({ peerId: g.id.A }),
        contentType: 'text/plain',
      },
    ];
    for (const c of cases) {
      const res = await call(a, '/api/v1/session', { method: 'POST', rawBody: c.rawBody, contentType: c.contentType });
      expect(res.status, c.label).toBe(400);
      await expectError(res, 400, 'VALIDATION_ERROR');
      expectNoSetCookie(res);
    }
  });

  it('S1-1: G に無い uuid なら404 PEER_NOT_FOUND で、Set-Cookie を返さない（S1-1-06）', async () => {
    const res = await call(app(), '/api/v1/session', { method: 'POST', json: { peerId: MISSING_ID } });
    await expectError(res, 404, 'PEER_NOT_FOUND');
    expectNoSetCookie(res);
  });

  it('S1-1: id は大文字でも受け付け、応答の peer.id は小文字。未知のプロパティは無視する（S1-1-07）', async () => {
    const res = await call(app(), '/api/v1/session', {
      method: 'POST',
      json: { peerId: g.id.A.toUpperCase(), extra: 1 },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { peer: { id: string } };
    expect(body.peer.id).toBe(g.id.A);
    expect(sessionSetCookies(res)).toHaveLength(1);
  });

  it('S1-1: Content-Type が application/json; charset=utf-8（パラメータ付き）でも200と Set-Cookie（S1-1-07）', async () => {
    const res = await call(app(), '/api/v1/session', {
      method: 'POST',
      rawBody: JSON.stringify({ peerId: g.id.A }),
      contentType: 'application/json; charset=utf-8',
    });
    expect(res.status).toBe(200);
    expect(sessionSetCookies(res)).toHaveLength(1);
  });

  it('S1-1: A でログイン中に Cookie を付けたまま B でログインすると200（B の Me）、新しい Cookie の /me は B（S1-1-09）', async () => {
    const a = app();
    const cookieA = await login(a, g.id.A);
    const res = await call(a, '/api/v1/session', { method: 'POST', cookie: cookieA, json: { peerId: g.id.B } });
    expect(res.status).toBe(200);
    expect(await res.clone().text()).toBe(JSON.stringify(meOf('B', 0)));
    const cookieB = sessionCookieOf(res);
    const me = await call(a, '/api/v1/me', { cookie: cookieB });
    expect(me.status).toBe(200);
    expect(await me.text()).toBe(JSON.stringify(meOf('B', 0)));
  });

  it('S1-1: 壊れた Cookie を付けていても POST /session は新しい Cookie で上書きする（ADR 0007）（S1-1-09）', async () => {
    const res = await call(app(), '/api/v1/session', {
      method: 'POST',
      cookie: 'scb_session=broken',
      json: { peerId: g.id.B },
    });
    expect(res.status).toBe(200);
    expect(sessionSetCookies(res)).toHaveLength(1);
  });
});

describe('GET /api/v1/me', () => {
  it('S1-1: ログインの Cookie を付けると200で、本文が POST /session の応答と同じ（S1-1-03）', async () => {
    const a = app();
    const loginRes = await call(a, '/api/v1/session', { method: 'POST', json: { peerId: g.id.A } });
    const loginBody = await loginRes.clone().text();
    const res = await call(a, '/api/v1/me', { cookie: sessionCookieOf(loginRes) });
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(loginBody);
  });

  it('S1-1: Cookie なしなら401 UNAUTHENTICATED（本文ちょうど）で Set-Cookie なし（S1-1-04）', async () => {
    const res = await call(app(), '/api/v1/me');
    await expectError(res, 401, 'UNAUTHENTICATED');
    expectNoSetCookie(res);
  });

  it('S1-1: Cookie なしの /me は DB に問い合わせない（DB が使えなくても401）（S1-1-04・S1-1-14 (4)）', async () => {
    const guarded = guardedDb(testDb.pool, 0);
    const res = await call(makeApp({ db: guarded.db }), '/api/v1/me');
    await expectError(res, 401, 'UNAUTHENTICATED');
    expectNoSetCookie(res);
    expect(guarded.calls()).toBe(0);
  });

  it('S1-1: 中身の有効期限は Cookie の Max-Age と同じ（発行時刻 + 604800 秒）（S1-1-11 の前提・ADR 0007）', async () => {
    const cookie = await login(app(createClock(T0_MS)), g.id.A);
    const { id, exp } = splitSessionValue(cookie);
    expect(id).toBe(g.id.A);
    expect(exp).toBe(String(T0_MS / 1000 + SESSION_MAX_AGE));
  });
});

describe('Cookie の改ざん・期限切れ（S1-1-10・S1-1-11）', () => {
  /** (1)〜(8) の正しくない Cookie を作る */
  async function badCookies(): Promise<{ label: string; cookie: string }[]> {
    const a = app();
    const good = await login(a, g.id.A);
    const { id, exp, sig } = splitSessionValue(good);
    const enc = detectEncoder(good, SIGN_A);
    // 署名の途中の1文字を別の文字に替える（末尾は符号化の余りのビットで同じ値になりうるため避ける）
    const pos = Math.floor(sig.length / 2);
    const swapped = sig[pos] === 'A' ? 'B' : 'A';
    const sigChanged = sig.slice(0, pos) + swapped + sig.slice(pos + 1);
    const otherKeyCookie = await login(makeApp({ db: testDb.db, sign: SIGN_B }), g.id.A);
    return [
      { label: '(1) id だけを B に書き換え', cookie: joinSessionValue([g.id.B, exp, sig]) },
      { label: '(2) 署名の1文字を変える', cookie: joinSessionValue([id, exp, sigChanged]) },
      { label: '(3) 区切りを1つ取り除く', cookie: `scb_session=${encodeURIComponent(`${id}${exp}.${sig}`)}` },
      { label: '(4) 空の値', cookie: 'scb_session=' },
      { label: '(5) 別の鍵で作った Cookie', cookie: otherKeyCookie },
      { label: '(6) 有効期限だけを遠い未来に書き換え', cookie: joinSessionValue([id, '99999999999', sig]) },
      { label: '(7) id を abc に書き換え', cookie: joinSessionValue(['abc', exp, sig]) },
      { label: '(8a) 正しく署名した、id が uuid でない値', cookie: forgeSigned(enc, SIGN_A, 'abc', exp) },
      { label: '(8b) 正しく署名した、有効期限が 1.5', cookie: forgeSigned(enc, SIGN_A, id, '1.5') },
      { label: '(8c) 正しく署名した、有効期限が abc', cookie: forgeSigned(enc, SIGN_A, id, 'abc') },
      // 区切りの数は合っていて、部分が空のもの（ADR 0007 の形の検証。空の id を DB に渡して500にしない）
      { label: '(3b) id が空', cookie: joinSessionValue(['', exp, sig]) },
      { label: '(3c) 有効期限が空', cookie: joinSessionValue([id, '', sig]) },
      { label: '(3d) 署名が空', cookie: joinSessionValue([id, exp, '']) },
      { label: '(8d) 正しく署名した、id が空', cookie: forgeSigned(enc, SIGN_A, '', exp) },
      { label: '(8e) 正しく署名した、有効期限が空', cookie: forgeSigned(enc, SIGN_A, id, '') },
      // 発行は小文字だけ。大文字を含む id は「小文字の uuid の形でない」ので 401（ADR 0007。サイクル2で固定）
      { label: '(8f) 正しく署名した、id が大文字の uuid', cookie: forgeSigned(enc, SIGN_A, g.id.A.toUpperCase(), exp) },
    ];
  }

  it('S1-1: 正しくない Cookie (1)〜(8) はすべて401 UNAUTHENTICATED（500 にならない）で、Set-Cookie で消す（S1-1-10）', async () => {
    const a = app();
    for (const { label, cookie } of await badCookies()) {
      const res = await call(a, '/api/v1/me', { cookie });
      expect(res.status, label).toBe(401);
      await expectError(res, 401, 'UNAUTHENTICATED');
      expectClearsSession(res);
    }
  });

  it('S1-1: DB が接続エラーの状態でも、正しくない Cookie (1)〜(8) は DB に問い合わせずに401（503 にしない）（S1-1-10 (9)）', async () => {
    const cookies = await badCookies();
    const guarded = guardedDb(testDb.pool, 0);
    const a = makeApp({ db: guarded.db });
    for (const { label, cookie } of cookies) {
      const res = await call(a, '/api/v1/me', { cookie });
      expect(res.status, label).toBe(401);
      await expectError(res, 401, 'UNAUTHENTICATED');
      expectClearsSession(res);
    }
    expect(guarded.calls(), '正しくない Cookie で DB に問い合わせた').toBe(0);
  });

  it('S1-1: 正しく署名した、id が大文字の uuid の Cookie は401で Cookie を消す（DB の A は存在していても通さない。ADR 0007）（S1-1-10 (8)）', async () => {
    const a = app();
    const good = await login(a, g.id.A);
    const { exp } = splitSessionValue(good);
    const enc = detectEncoder(good, SIGN_A);
    // 前提: 大文字にすると値が変わる（G の id は a〜f を含む）
    expect(g.id.A.toUpperCase()).not.toBe(g.id.A);
    const res = await call(a, '/api/v1/me', { cookie: forgeSigned(enc, SIGN_A, g.id.A.toUpperCase(), exp) });
    await expectError(res, 401, 'UNAUTHENTICATED');
    expectClearsSession(res);
  });

  it('S1-1: 時刻 T にログイン → T+604799 秒では200、T+604800 秒（ちょうど期限）では401で Cookie を消す（S1-1-11）', async () => {
    const clock = createClock(T0_MS);
    const a = app(clock);
    const cookie = await login(a, g.id.A);

    clock.set(T0_MS + (SESSION_MAX_AGE - 1) * 1000);
    const before = await call(a, '/api/v1/me', { cookie });
    expect(before.status).toBe(200);

    clock.set(T0_MS + SESSION_MAX_AGE * 1000);
    const at = await call(a, '/api/v1/me', { cookie });
    await expectError(at, 401, 'UNAUTHENTICATED');
    expectClearsSession(at);
  });
});

describe('DELETE /api/v1/session', () => {
  it('S1-1: ログイン済みで204、本文なし、scb_session を値なし・Max-Age=0・Path=/api/v1 で上書きする（S1-1-08）', async () => {
    const a = app();
    const cookie = await login(a, g.id.A);
    const res = await call(a, '/api/v1/session', { method: 'DELETE', cookie });
    expect(res.status).toBe(204);
    expect(await res.text()).toBe('');
    expectClearsSession(res);
  });

  it('S1-1: Cookie なし・不正な Cookie でも同じく204と同じ Set-Cookie（S1-1-08）', async () => {
    const a = app();
    for (const cookie of [undefined, 'scb_session=broken', 'scb_session=']) {
      const res = await call(a, '/api/v1/session', { method: 'DELETE', cookie });
      expect(res.status, String(cookie)).toBe(204);
      expect(await res.text()).toBe('');
      expectClearsSession(res);
    }
  });
});

describe('ピアの削除・シードの入れ直し（S1-1-12・S1-1-13）', () => {
  it('S1-1: ログイン後に DB から A を削除すると、同じ Cookie の /me は401で Cookie を消す（S1-1-12）', async () => {
    const a = app();
    const cookie = await login(a, g.id.A);
    await testDb.pool.query('DELETE FROM peers WHERE id = $1', [g.id.A]);
    const res = await call(a, '/api/v1/me', { cookie });
    await expectError(res, 401, 'UNAUTHENTICATED');
    expectClearsSession(res);
  });

  it('S1-1: seed → 山田 太郎でログイン → もう一度 seed → 同じ Cookie の /me は200で 山田 太郎（S1-1-13）', async () => {
    await seed(testDb.db);
    const a = app();
    const peers = (await (await call(a, '/api/v1/peers')).json()) as { peers: { id: string; name: string }[] };
    const yamada = peers.peers.find((p) => p.name === '山田 太郎');
    expect(yamada, 'シードに 山田 太郎 がいない').toBeDefined();
    const cookie = await login(a, yamada!.id);
    await seed(testDb.db);
    const res = await call(a, '/api/v1/me', { cookie });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { peer: { id: string; name: string } };
    expect(body.peer.name).toBe('山田 太郎');
    expect(body.peer.id).toBe(yamada!.id);
  });
});

describe('DB に問い合わせできない時（S1-1-14・S1-1-15）', () => {
  it('S1-1: 接続エラーの状態で GET /peers・POST /session・正しい Cookie の GET /me はすべて503 DB_UNAVAILABLE、/me は Cookie を消さない（S1-1-14 (1)〜(3)）', async () => {
    const cookie = await login(app(), g.id.A);
    const guarded = guardedDb(testDb.pool, 0);
    const a = makeApp({ db: guarded.db });

    const peers = await call(a, '/api/v1/peers');
    await expectError(peers, 503, 'DB_UNAVAILABLE');

    const session = await call(a, '/api/v1/session', { method: 'POST', json: { peerId: g.id.A } });
    await expectError(session, 503, 'DB_UNAVAILABLE');
    expectNoSetCookie(session);

    const me = await call(a, '/api/v1/me', { cookie });
    await expectError(me, 503, 'DB_UNAVAILABLE');
    expectNoSetCookie(me);
  });

  it('S1-1: 接続エラーの状態で Cookie なしの GET /me は401（S1-1-14 (4)）', async () => {
    const guarded = guardedDb(testDb.pool, 0);
    const res = await call(makeApp({ db: guarded.db }), '/api/v1/me');
    await expectError(res, 401, 'UNAUTHENTICATED');
  });

  it('S1-1: 接続エラーの状態でも DELETE /session は Cookie の有無にかかわらず204と同じ Set-Cookie で、DB を使わない（S1-1-14 (5)）', async () => {
    const cookie = await login(app(), g.id.A);
    const guarded = guardedDb(testDb.pool, 0);
    const a = makeApp({ db: guarded.db });
    for (const c of [cookie, undefined]) {
      const res = await call(a, '/api/v1/session', { method: 'DELETE', cookie: c });
      expect(res.status).toBe(204);
      expectClearsSession(res);
    }
    expect(guarded.calls()).toBe(0);
  });

  it('S1-1: 起動時のマイグレーションが未完了（isMigrated が false）なら GET /peers は問い合わせずに503 DB_UNAVAILABLE（S1-1-15）', async () => {
    const guarded = guardedDb(testDb.pool, Number.POSITIVE_INFINITY);
    const a = makeApp({ db: guarded.db, isMigrated: () => false });
    const res = await call(a, '/api/v1/peers');
    await expectError(res, 503, 'DB_UNAVAILABLE');
    expect(guarded.calls()).toBe(0);
  });
});

describe('pendingInboxCount（S1-1-16）', () => {
  it('S1-1: A は1（X→A の pending のみ。E→A の declined と A→D は数えない）、D は1、B・X・E は0（S1-1-16）', async () => {
    const a = app();
    const expected: [keyof GraphG['id'], number][] = [
      ['A', 1],
      ['D', 1],
      ['B', 0],
      ['X', 0],
      ['E', 0],
    ];
    for (const [name, count] of expected) {
      const cookie = await login(a, g.id[name]);
      const res = await call(a, '/api/v1/me', { cookie });
      expect(res.status, name).toBe(200);
      const body = (await res.json()) as { pendingInboxCount: number };
      expect(body.pendingInboxCount, name).toBe(count);
    }
  });
});
