// 本文の文字コード（UTF-8 として正しくない本文は 400）のテスト。受入条件 PG-2-11（Sprint 2 サイクル2 で追加）
// 仕様: spec/openapi.yaml 0.3.1 の全パス共通の決まり（本文は UTF-8 として読み、正しくない並びは 400。判定は本文の読み取りの失敗と同じ位置で、
// ログインの確認より前。charset は見ない。先頭の BOM は無視。正しく書かれた U+FFFD は断らない）、
// ADR 0005「Sprint 2 サイクル2 追記」（判定の順序: 413 → 400（読み取りの失敗・UTF-8）→ 401 → メディアタイプ・JSON・入力の検証の 400 → …）
//
// 本文はバイト列のまま送る（文字列で組み立てると正しい UTF-8 になってしまうため。設計 C2 §5 の申し送り）
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from '../test/db';
import { type GraphG, countRows, insertGraphG } from '../test/graph-g';
import {
  call,
  callBytes,
  expectError,
  expectNoSetCookie,
  guardedDb,
  login,
  makeApp,
  sessionSetCookies,
  utf8With,
} from '../test/app-helpers';

const PATH = '/api/v1/peer-groups';
const JSON_TYPE = 'application/json';
/** 作成で行が増えうるテーブル（PG-2-04 と同じ） */
const GROUP_TABLES = ['peer_groups', 'peer_group_members', 'peer_group_interfaces', 'notifications'];
/** 正しくない並びを差し込む印（ASCII。本文の中に1か所だけ） */
const MARK = '@@';
const LIMIT = 4096;

/** UTF-8 として正しくないバイトの並び（受入条件 PG-2-11 (1)〜(4)） */
const BAD = {
  ff: [0xff], // (1) UTF-8 で使わないバイト
  truncated: [0xe3, 0x81], // (2) 「あ」(E3 81 82) の先頭2バイトだけ
  surrogate: [0xed, 0xa0, 0x80], // (3) U+D800 を UTF-8 の形で書いた3バイト
  overlong: [0xc0, 0xaf], // (4) 「/」を必要より長く書いた2バイト
} as const;

/** 「新しい会」を Shift_JIS で書いたバイト列（(5)。先頭が 0x90 0x56） */
const SJIS_NAME = [0x90, 0x56, 0x82, 0xb5, 0x82, 0xa2, 0x89, 0xef];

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

function app() {
  return makeApp({ db: testDb.db });
}

function rows(tables: readonly string[] = GROUP_TABLES) {
  return countRows(testDb.pool, tables);
}

/** name の中ほどに印を入れた作成の本文（JSON の文字列） */
function groupJsonWithMark(): string {
  return JSON.stringify({ name: `前${MARK}後`, purpose: '目的です', interfaceIds: [g.iface.t1] });
}

/** name の中ほどに bytes を差し込んだ作成の本文 */
function groupBytes(bytes: readonly number[]): Uint8Array {
  return utf8With(groupJsonWithMark(), MARK, bytes);
}

describe('POST /peer-groups: UTF-8 として正しくない本文は 400（PG-2-11 (1)〜(5)）', () => {
  const cases: [string, readonly number[]][] = [
    ['(1) name の中ほどに 0xFF', BAD.ff],
    ['(2) name の中ほどに途中で切れた並び 0xE3 0x81', BAD.truncated],
    ['(3) name の中ほどにサロゲートを UTF-8 の形で書いた 0xED 0xA0 0x80', BAD.surrogate],
    ['(4) name の中ほどに必要より長い書き方 0xC0 0xAF', BAD.overlong],
  ];
  for (const [label, bytes] of cases) {
    it(`PG-2: ${label} → 400、本文ちょうど VALIDATION_ERROR、グループ・メンバー・インターフェース・お知らせの行が増えない（PG-2-11）`, async () => {
      const cookie = await login(app(), g.id.A);
      const before = await rows();
      const res = await callBytes(app(), PATH, { cookie, bytes: groupBytes(bytes), contentType: JSON_TYPE });
      await expectError(res, 400, 'VALIDATION_ERROR');
      expect(await rows()).toEqual(before);
    });
  }

  it('PG-2: (5) name を Shift_JIS で書いた「新しい会」→ 400。Content-Type に charset=shift_jis を付けても 400（charset で読み分けない）。行が増えない（PG-2-11）', async () => {
    const cookie = await login(app(), g.id.A);
    const before = await rows();
    const json = JSON.stringify({ name: MARK, purpose: '目的です', interfaceIds: [g.iface.t1] });
    const bytes = utf8With(json, MARK, SJIS_NAME);
    expect([...bytes.slice(bytes.indexOf(0x90), bytes.indexOf(0x90) + 2)]).toEqual([0x90, 0x56]);
    for (const contentType of [JSON_TYPE, 'application/json; charset=shift_jis']) {
      await expectError(await callBytes(app(), PATH, { cookie, bytes, contentType }), 400, 'VALIDATION_ERROR');
    }
    expect(await rows()).toEqual(before);
  });

  it('PG-2: 前提の確認 — 印の所を正しい文字（a）にした同じ本文は 201（400 の理由が差し込んだ並びだけであること）（PG-2-11）', async () => {
    const cookie = await login(app(), g.id.A);
    const res = await callBytes(app(), PATH, { cookie, bytes: groupBytes([0x61]), contentType: JSON_TYPE });
    expect(res.status).toBe(201);
    expect(((await res.json()) as { name: string }).name).toBe('前a後');
  });
});

describe('判定の位置: ログインの確認・DB より前（PG-2-11 (6)(7)）', () => {
  it('PG-2: (6) Cookie なしで (1) の本文 → 400（401 ではない）、行が増えない（PG-2-11）', async () => {
    const before = await rows();
    const res = await callBytes(app(), PATH, { bytes: groupBytes(BAD.ff), contentType: JSON_TYPE });
    await expectError(res, 400, 'VALIDATION_ERROR');
    expect(await rows()).toEqual(before);
  });

  it('PG-2: (7) DB 接続エラーの状態・正しい Cookie で (1) の本文 → 400（503 ではない）。DB に問い合わせない（PG-2-11）', async () => {
    const cookie = await login(app(), g.id.A);
    const before = await rows();
    const guarded = guardedDb(testDb.pool, 0);
    const res = await callBytes(makeApp({ db: guarded.db }), PATH, {
      cookie,
      bytes: groupBytes(BAD.ff),
      contentType: JSON_TYPE,
    });
    await expectError(res, 400, 'VALIDATION_ERROR');
    expect(guarded.calls(), '400 の前に DB に問い合わせている').toBe(0);
    expect(await rows()).toEqual(before);
  });

  it('PG-2: (7) 起動時のマイグレーションが終わっていない状態・正しい Cookie で (1) の本文 → 400（503 ではない）（PG-2-11）', async () => {
    const cookie = await login(app(), g.id.A);
    const before = await rows();
    const res = await callBytes(makeApp({ db: testDb.db, isMigrated: () => false }), PATH, {
      cookie,
      bytes: groupBytes(BAD.ff),
      contentType: JSON_TYPE,
    });
    await expectError(res, 400, 'VALIDATION_ERROR');
    expect(await rows()).toEqual(before);
  });

  it('PG-2: (8) (1) の本文に空白を足して 4097 バイト → 413 REQUEST_REJECTED（大きさの確認が先）、行が増えない（PG-2-11）', async () => {
    const cookie = await login(app(), g.id.A);
    const before = await rows();
    const head = groupBytes(BAD.ff);
    const padded = new Uint8Array(LIMIT + 1).fill(0x20);
    padded.set(head, 0);
    expect(padded.byteLength).toBe(LIMIT + 1);
    await expectError(
      await callBytes(app(), PATH, { cookie, bytes: padded, contentType: JSON_TYPE }),
      413,
      'REQUEST_REJECTED',
    );
    // Cookie なしでも 413（401・400 より先）
    await expectError(await callBytes(app(), PATH, { bytes: padded, contentType: JSON_TYPE }), 413, 'REQUEST_REJECTED');
    expect(await rows()).toEqual(before);
  });
});

describe('受け付ける本文（PG-2-11 (9)(10)(14)）', () => {
  it('PG-2: (9) name の中ほどに正しく UTF-8 で書いた置き換え文字 U+FFFD（0xEF 0xBF 0xBD）→ 201 で、name にその文字が残る（PG-2-11）', async () => {
    const cookie = await login(app(), g.id.A);
    const res = await callBytes(app(), PATH, {
      cookie,
      bytes: groupBytes([0xef, 0xbf, 0xbd]),
      contentType: JSON_TYPE,
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { id: string; name: string };
    expect(body.name).toBe('前�後');
    const saved = await testDb.pool.query<{ name: string }>('SELECT name FROM peer_groups WHERE id = $1', [body.id]);
    expect(saved.rows[0]!.name).toBe('前�後');
  });

  it('PG-2: (10) 先頭に BOM（0xEF 0xBB 0xBF）を付けた正しい本文 → 201（PG-2-11）', async () => {
    const cookie = await login(app(), g.id.A);
    const json = JSON.stringify({ name: '新しい会', purpose: '目的です', interfaceIds: [g.iface.t1] });
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(json)]);
    const res = await callBytes(app(), PATH, { cookie, bytes, contentType: JSON_TYPE });
    expect(res.status).toBe(201);
    expect(((await res.json()) as { name: string }).name).toBe('新しい会');
  });

  it('PG-2: (14) 正しい UTF-8 の本文（BOM なし）に Content-Type: application/json; charset=shift_jis → 201 で、name が送った文字のまま（charset の値で断ったり読み分けたりしない）（PG-2-11）', async () => {
    const cookie = await login(app(), g.id.A);
    const json = JSON.stringify({ name: '新しい会', purpose: '目的です', interfaceIds: [g.iface.t1] });
    const res = await callBytes(app(), PATH, {
      cookie,
      bytes: new TextEncoder().encode(json),
      contentType: 'application/json; charset=shift_jis',
    });
    expect(res.status).toBe(201);
    expect(((await res.json()) as { name: string }).name).toBe('新しい会');
  });
});

describe('ほかの本文を受け取るパス（PG-2-11 (11)〜(13)）', () => {
  /** 正しい本文に未知のプロパティ memo を足し、その値の中ほどに bytes を入れる */
  function withMemo(base: Record<string, unknown>, bytes: readonly number[]): Uint8Array {
    return utf8With(JSON.stringify({ ...base, memo: `前${MARK}後` }), MARK, bytes);
  }

  it('PG-2: (11) POST /peer-groups/<N1>/invitations（A が作った N1、相手は B）で memo に 0xFF → 400 で誘い・お知らせの行が増えない。0xFF を a にした同じ本文は 201（PG-2-11）', async () => {
    const cookie = await login(app(), g.id.A);
    const created = await call(app(), PATH, {
      method: 'POST',
      cookie,
      json: { name: 'N1', purpose: '目的', interfaceIds: [g.iface.t1] },
    });
    expect(created.status).toBe(201);
    const n1 = ((await created.json()) as { id: string }).id;
    const path = `/api/v1/peer-groups/${n1}/invitations`;
    const tables = ['group_invitations', 'notifications'];
    const before = await rows(tables);
    await expectError(
      await callBytes(app(), path, { cookie, bytes: withMemo({ peerId: g.id.B }, BAD.ff), contentType: JSON_TYPE }),
      400,
      'VALIDATION_ERROR',
    );
    expect(await rows(tables)).toEqual(before);
    const ok = await callBytes(app(), path, {
      cookie,
      bytes: withMemo({ peerId: g.id.B }, [0x61]),
      contentType: JSON_TYPE,
    });
    expect(ok.status).toBe(201);
  });

  it('PG-2: (12) POST /notifications/read で memo に 0xFF → 400。0xFF を a にした同じ本文は 200（PG-2-11）', async () => {
    // B が作ったグループの作成のお知らせを A が既読にする
    const bCookie = await login(app(), g.id.B);
    expect(
      (
        await call(app(), PATH, {
          method: 'POST',
          cookie: bCookie,
          json: { name: 'N2', purpose: '目的', interfaceIds: [g.iface.t1] },
        })
      ).status,
    ).toBe(201);
    const cookie = await login(app(), g.id.A);
    const list = (await (await call(app(), '/api/v1/notifications', { cookie })).json()) as {
      notifications: { id: string }[];
    };
    expect(list.notifications).toHaveLength(1);
    const ids = [list.notifications[0]!.id];
    await expectError(
      await callBytes(app(), '/api/v1/notifications/read', {
        cookie,
        bytes: withMemo({ ids }, BAD.ff),
        contentType: JSON_TYPE,
      }),
      400,
      'VALIDATION_ERROR',
    );
    const ok = await callBytes(app(), '/api/v1/notifications/read', {
      cookie,
      bytes: withMemo({ ids }, [0x61]),
      contentType: JSON_TYPE,
    });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ unreadCount: 0 });
  });

  it('PG-2: (13) Cookie なしで POST /session（peerId は A）の memo に 0xFF → 400 で Set-Cookie なし。0xFF を a にした同じ本文は 200 で Set-Cookie あり（PG-2-11）', async () => {
    const bad = await callBytes(app(), '/api/v1/session', {
      bytes: withMemo({ peerId: g.id.A }, BAD.ff),
      contentType: JSON_TYPE,
    });
    await expectError(bad, 400, 'VALIDATION_ERROR');
    expectNoSetCookie(bad);
    const ok = await callBytes(app(), '/api/v1/session', {
      bytes: withMemo({ peerId: g.id.A }, [0x61]),
      contentType: JSON_TYPE,
    });
    expect(ok.status).toBe(200);
    expect(sessionSetCookies(ok)).toHaveLength(1);
  });
});
