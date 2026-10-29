// POST /peer-groups（ピアグループを作る）のテスト。受入条件 PG-2-01〜PG-2-07・PG-2-09
// 仕様: spec/openapi.yaml 0.3.0 `POST /peer-groups`、ADR 0009、ADR 0005（本文の上限 413 はログインの確認より先）
// scb_test にテスト用のグラフ G を入れて行う（docs/sprints/sprint-2.md「API テスト用の小さなグラフ（G と G+）」）
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDb } from '../test/db';
import { type GraphG, countRows, insertGraphG, insertInterfaces } from '../test/graph-g';
import { call, callBytes, collectLogs, expectClose, expectError, guardedDb, login, makeApp } from '../test/app-helpers';

type PeerSummary = { id: string; name: string; affiliation: string; subnet: string };
type PeerGroupDetail = {
  id: string;
  name: string;
  purpose: string;
  interfaces: { category: string; name: string }[];
  createdBy: PeerSummary;
  createdAt: string;
  memberCount: number;
  members: PeerSummary[];
  relationToMe: { isMember: boolean; similarity: number };
};

const PATH = '/api/v1/peer-groups';
const UUID_LOWER = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ISO_Z = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/;
const MISSING_ID = '00000000-0000-4000-8000-000000000000';
/** 本文の上限（UTF-8 のバイト数） */
const LIMIT = 4096;
/** 作成で行が増えうるテーブル（PG-2-04・PG-2-05・PG-2-07） */
const GROUP_TABLES = ['peer_groups', 'peer_group_members', 'peer_group_interfaces', 'notifications'];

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
  await testDb?.pool.query('DROP TRIGGER IF EXISTS scb_test_fail_notifications ON notifications');
  await testDb?.pool.query('DROP FUNCTION IF EXISTS scb_test_fail_insert()');
  await testDb?.reset();
  await testDb?.pool.end();
});

function app() {
  return makeApp({ db: testDb.db });
}

async function asA() {
  const a = app();
  const cookie = await login(a, g.id.A);
  return { a, cookie };
}

function validBody(extra: Record<string, unknown> = {}) {
  return { name: '新しい会', purpose: '目的です', interfaceIds: [g.iface.t4, g.iface.t1], ...extra };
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

async function post(a: ReturnType<typeof app>, cookie: string | undefined, json: unknown): Promise<Response> {
  return call(a, PATH, { method: 'POST', cookie, json });
}

async function rows() {
  return countRows(testDb.pool, GROUP_TABLES);
}

describe('POST /api/v1/peer-groups 正常系（PG-2-01・PG-2-02・PG-2-09）', () => {
  it('PG-2: 201 で、ちょうど11項目（Sprint 3 で読み替え）。interfaces は t1 → t4（種別 → name の順）、createdBy は A、createdAt は Z で終わる ISO 8601 で要求の前後の間、memberCount 1、members [A]、relationToMe {isMember: true, similarity: 1/4}。続けて GET すると本文が同じ（PG-2-01）', async () => {
    const { a, cookie } = await asA();
    const before = Date.now();
    const res = await post(a, cookie, validBody());
    const after = Date.now();
    expect(res.status).toBe(201);
    expect(res.headers.get('content-type') ?? '').toMatch(/^application\/json/);
    const text = await res.text();
    const body = JSON.parse(text) as PeerGroupDetail;
    expect(Object.keys(body).sort()).toEqual(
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
    expect(body.id).toMatch(UUID_LOWER);
    expect(body.name).toBe('新しい会');
    expect(body.purpose).toBe('目的です');
    expect(body.interfaces).toEqual([
      { category: 'thought', name: 't1' },
      { category: 'activity', name: 't4' },
    ]);
    expect(body.createdBy).toEqual(g.summary.A);
    expect(body.createdAt).toMatch(ISO_Z);
    const t = Date.parse(body.createdAt);
    expect(t).toBeGreaterThanOrEqual(before - 1);
    expect(t).toBeLessThanOrEqual(after + 1);
    expect(body.memberCount).toBe(1);
    expect(body.members).toEqual([g.summary.A]);
    expect(Object.keys(body.relationToMe).sort()).toEqual(['connected', 'isMember', 'similarity']);
    expect((body.relationToMe as unknown as { connected: boolean }).connected).toBe(false);
    expect(body.relationToMe.isMember).toBe(true);
    expectClose(body.relationToMe.similarity, 1 / 4);

    const got = await call(a, `${PATH}/${body.id}`, { cookie });
    expect(got.status).toBe(200);
    expect(await got.json()).toEqual(body);
  });

  it('PG-2: 作った人が最初のメンバーで、DB に グループ1行・メンバー1行（作った人）・インターフェース2行ができる（PG-2-01）', async () => {
    const { a, cookie } = await asA();
    const res = await post(a, cookie, validBody());
    expect(res.status).toBe(201);
    const { id } = (await res.json()) as PeerGroupDetail;
    const members = await testDb.pool.query<{ peer_id: string }>(
      'SELECT peer_id::text AS peer_id FROM peer_group_members WHERE group_id = $1',
      [id],
    );
    expect(members.rows.map((r) => r.peer_id)).toEqual([g.id.A]);
    const ifaces = await testDb.pool.query<{ interface_id: string }>(
      'SELECT interface_id::text AS interface_id FROM peer_group_interfaces WHERE group_id = $1 ORDER BY interface_id',
      [id],
    );
    expect(ifaces.rows.map((r) => r.interface_id)).toEqual([g.iface.t1, g.iface.t4].sort());
    const created = await testDb.pool.query<{ created_by: string }>(
      'SELECT created_by::text AS created_by FROM peer_groups WHERE id = $1',
      [id],
    );
    expect(created.rows).toEqual([{ created_by: g.id.A }]);
  });

  it('PG-2: name の前後の全角・半角空白、purpose の前後の半角空白を除き、purpose の中の改行は残す。DB の行も同じ値（PG-2-02）', async () => {
    const { a, cookie } = await asA();
    const res = await post(a, cookie, validBody({ name: '\u3000新しい会 ', purpose: ' 一行目\n二行目 ' }));
    expect(res.status).toBe(201);
    const body = (await res.json()) as PeerGroupDetail;
    expect(body.name).toBe('新しい会');
    expect(body.purpose).toBe('一行目\n二行目');
    const row = await testDb.pool.query<{ name: string; purpose: string }>(
      'SELECT name, purpose FROM peer_groups WHERE id = $1',
      [body.id],
    );
    expect(row.rows).toEqual([{ name: '新しい会', purpose: '一行目\n二行目' }]);
  });

  // Sprint 3 で置き換え（FB2-1-01）: 2回目は 409 PEER_GROUP_NAME_TAKEN。詳しくは peer-groups-name.test.ts
  it('PG-2: 同じ name・purpose・interfaceIds で2回作ると、1回目は 201、2回目は 409 PEER_GROUP_NAME_TAKEN（Sprint 3 の FB2-1-01 で置き換え）（PG-2-09）', async () => {
    const { a, cookie } = await asA();
    const r1 = await post(a, cookie, validBody());
    expect(r1.status).toBe(201);
    await expectError(await post(a, cookie, validBody()), 409, 'PEER_GROUP_NAME_TAKEN');
  });
});

describe('POST /api/v1/peer-groups 境界と許す入力（PG-2-03）', () => {
  /** t5〜t11 を足す（全部で11件になる） */
  async function addT5toT11(): Promise<string[]> {
    return insertInterfaces(testDb.pool, ['t5', 't6', 't7', 't8', 't9', 't10', 't11']);
  }

  it('PG-2: (1) name がちょうど40文字（絵文字1つ・漢字を含み、コードポイントで40。UTF-16 では41）、purpose がちょうど200文字、interfaceIds がちょうど10件 → 201（PG-2-03）', async () => {
    const extra = await addT5toT11();
    const name = `😀${'漢'.repeat(39)}`;
    expect([...name]).toHaveLength(40);
    expect(name.length).toBe(41);
    const purpose = 'あ'.repeat(199) + '😀';
    expect([...purpose]).toHaveLength(200);
    const ids = [g.iface.t1, g.iface.t2, g.iface.t3, ...extra].slice(0, 10);
    expect(new Set(ids).size).toBe(10);
    const { a, cookie } = await asA();
    const res = await post(a, cookie, { name, purpose, interfaceIds: ids });
    expect(res.status).toBe(201);
    const body = (await res.json()) as PeerGroupDetail;
    expect(body.name).toBe(name);
    expect(body.purpose).toBe(purpose);
    expect(body.interfaces).toHaveLength(10);
  });

  it('PG-2: (2) interfaceIds を大文字の uuid で送る → 201 で interfaces に反映される（PG-2-03）', async () => {
    const { a, cookie } = await asA();
    const res = await post(
      a,
      cookie,
      validBody({ interfaceIds: [g.iface.t3.toUpperCase(), g.iface.t2.toUpperCase()] }),
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as PeerGroupDetail;
    expect(body.interfaces).toEqual([
      { category: 'thought', name: 't2' },
      { category: 'skill', name: 't3' },
    ]);
  });

  it('PG-2: (3) 本文に未知のプロパティ（"extra":1）を足しても 201（PG-2-03）', async () => {
    const { a, cookie } = await asA();
    const res = await post(a, cookie, validBody({ extra: 1 }));
    expect(res.status).toBe(201);
  });

  it('PG-2: (4) name の中ほどにゼロ幅接合子でつないだ絵文字、purpose の中ほどにゼロ幅空白 → 201 で送った値のまま保存される（PG-2-03）', async () => {
    const family = '👨\u200D👩\u200D👧';
    const name = `家族${family}の会`;
    const purpose = `目的\u200Bです`;
    const { a, cookie } = await asA();
    const res = await post(a, cookie, validBody({ name, purpose }));
    expect(res.status).toBe(201);
    const body = (await res.json()) as PeerGroupDetail;
    expect(body.name).toBe(name);
    expect(body.purpose).toBe(purpose);
    const row = await testDb.pool.query<{ name: string; purpose: string }>(
      'SELECT name, purpose FROM peer_groups WHERE id = $1',
      [body.id],
    );
    expect(row.rows).toEqual([{ name, purpose }]);
  });

  it('PG-2: (5) name の末尾・purpose の先頭に改行とタブを付ける → 201 で、前後の空白として除かれた値（PG-2-03）', async () => {
    const { a, cookie } = await asA();
    const res = await post(a, cookie, validBody({ name: '新しい会\n\t', purpose: '\n\t目的です' }));
    expect(res.status).toBe(201);
    const body = (await res.json()) as PeerGroupDetail;
    expect(body.name).toBe('新しい会');
    expect(body.purpose).toBe('目的です');
  });
});

describe('POST /api/v1/peer-groups 400（PG-2-04）', () => {
  type Case = { label: string; json?: unknown; rawBody?: string; contentType?: string | null };

  /** JSON の文字列に、JSON のエスケープのまま埋め込む（文字コード0・単独のサロゲートを送るため） */
  function rawWith(field: 'name' | 'purpose', escaped: string): string {
    const base = { name: '新しい会', purpose: '目的です', interfaceIds: [g.iface.t1] };
    const marker = '@@@';
    const json = JSON.stringify({ ...base, [field]: `前${marker}後` });
    return json.replace(marker, escaped);
  }

  function cases(t5to11: string[]): Case[] {
    const ok = validBody();
    const without = (key: string) => Object.fromEntries(Object.entries(ok).filter(([k]) => k !== key));
    const name = (v: unknown) => ({ label: `name=${JSON.stringify(v)}`, json: { ...ok, name: v } });
    const purpose = (v: unknown) => ({ label: `purpose=${JSON.stringify(v)}`, json: { ...ok, purpose: v } });
    const ids = (label: string, v: unknown) => ({ label: `interfaceIds ${label}`, json: { ...ok, interfaceIds: v } });
    const eleven = [g.iface.t1, g.iface.t2, g.iface.t3, g.iface.t4, ...t5to11];
    return [
      // (1) name
      { label: 'name が無い', json: without('name') },
      name(null),
      name(123),
      name(''),
      name('   '),
      name('\u3000\u3000'),
      name('あ'.repeat(41)),
      name('前\n後'),
      name('前\r後'),
      name('前\t後'),
      { label: 'name に文字コード0', rawBody: rawWith('name', '\\u0000') },
      name('前\u001F後'),
      name('前\u007F後'),
      name('前\u0085後'),
      name('前\u2028後'),
      name('前\u2029後'),
      { label: 'name に対になっていないサロゲート', rawBody: rawWith('name', '\\uD800') },
      // (2) purpose
      { label: 'purpose が無い', json: without('purpose') },
      purpose(''),
      purpose('   '),
      purpose('\n\n'),
      purpose('あ'.repeat(201)),
      purpose('前\r後'),
      purpose('前\r\n後'),
      purpose('前\t後'),
      { label: 'purpose に文字コード0', rawBody: rawWith('purpose', '\\u0000') },
      purpose('前\u2028後'),
      { label: 'purpose に対になっていないサロゲート', rawBody: rawWith('purpose', '\\uD800') },
      // (3) 見た目が空
      name('\u200B'),
      name(' \u200B\u3000'),
      purpose('\u200B\n'),
      // (4) interfaceIds
      { label: 'interfaceIds が無い', json: without('interfaceIds') },
      ids('空配列', []),
      ids('同じ id を2回', [g.iface.t1, g.iface.t1]),
      ids('大文字と小文字の違いだけの2回', [g.iface.t1, g.iface.t1.toUpperCase()]),
      ids('uuid の形でない値', [g.iface.t1, 'abc']),
      ids('G に無い uuid', [g.iface.t1, MISSING_ID]),
      ids('配列でない', g.iface.t1),
      // (5) 存在する互いに異なる11件
      ids('11件', eleven),
      // (6) 本文
      { label: '本文が配列 []', rawBody: '[]', contentType: 'application/json' },
      { label: '壊れた JSON', rawBody: '{"name":', contentType: 'application/json' },
      { label: 'Content-Type が text/plain', rawBody: JSON.stringify(ok), contentType: 'text/plain' },
    ];
  }

  it('PG-2: (1)〜(6) のすべてで 400、本文ちょうど VALIDATION_ERROR、500 にならず、グループ・メンバー・インターフェース・お知らせの行が増えない（PG-2-04）', async () => {
    const t5to11 = await insertInterfaces(testDb.pool, ['t5', 't6', 't7', 't8', 't9', 't10', 't11']);
    const { a, cookie } = await asA();
    const before = await rows();
    const failed: string[] = [];
    for (const c of cases(t5to11)) {
      const res =
        c.json !== undefined
          ? await post(a, cookie, c.json)
          : await call(a, PATH, {
              method: 'POST',
              cookie,
              rawBody: c.rawBody,
              contentType: c.contentType === undefined ? 'application/json' : c.contentType,
            });
      const text = await res.text();
      if (
        res.status !== 400 ||
        text !== JSON.stringify({ code: 'VALIDATION_ERROR', message: '入力が正しくありません' })
      ) {
        failed.push(`${c.label} → ${res.status} ${text}`);
      }
    }
    expect(failed).toEqual([]);
    expect(await rows()).toEqual(before);
  });

  it('PG-2: 前提の確認 — 400 の確かめに使う正しい本文そのものは 201 になる（400 の理由が本文の他の部分にないこと）（PG-2-04）', async () => {
    const { a, cookie } = await asA();
    expect((await post(a, cookie, validBody())).status).toBe(201);
    const raw = JSON.stringify({ name: '前後', purpose: '前後', interfaceIds: [g.iface.t1] });
    expect(
      (await call(a, PATH, { method: 'POST', cookie, rawBody: raw, contentType: 'application/json' })).status,
    ).toBe(201);
  });
});

describe('POST /api/v1/peer-groups 本文のメディアタイプ（PG-2-04 (6) の補足。サイクル2）', () => {
  it('PG-2: 正しい本文で Content-Type なし → 400 VALIDATION_ERROR、行が増えない（openapi 0.3.1「application/json に限る」。文字列の本文は text/plain が自動で付くので、バイト列で送る）（PG-2-04）', async () => {
    const { a, cookie } = await asA();
    const before = await rows();
    const res = await callBytes(a, PATH, {
      cookie,
      bytes: new TextEncoder().encode(JSON.stringify(validBody())),
      contentType: null,
    });
    await expectError(res, 400, 'VALIDATION_ERROR');
    expect(await rows()).toEqual(before);
  });
});

describe('POST /api/v1/peer-groups 本文の上限 4096 バイト（PG-2-05。ADR 0005）', () => {
  function body(n: number): string {
    return padTo(JSON.stringify(validBody()), n);
  }

  it('PG-2: (1) 正しい本文に空白を足してちょうど 4096 バイト → 201（PG-2-05）', async () => {
    const { a, cookie } = await asA();
    const res = await call(a, PATH, { method: 'POST', cookie, rawBody: body(LIMIT), contentType: 'application/json' });
    expect(res.status).toBe(201);
  });

  it('PG-2: (2) 4097 バイト → 413、本文ちょうど REQUEST_REJECTED、行が増えない（PG-2-05）', async () => {
    const { a, cookie } = await asA();
    const before = await rows();
    const res = await call(a, PATH, {
      method: 'POST',
      cookie,
      rawBody: body(LIMIT + 1),
      contentType: 'application/json',
    });
    await expectError(res, 413, 'REQUEST_REJECTED');
    expect(await rows()).toEqual(before);
  });

  it('PG-2: (3) Cookie なしで 4097 バイト → 413（401 ではない）（PG-2-05）', async () => {
    const before = await rows();
    const res = await call(app(), PATH, { method: 'POST', rawBody: body(LIMIT + 1), contentType: 'application/json' });
    await expectError(res, 413, 'REQUEST_REJECTED');
    expect(await rows()).toEqual(before);
  });

  it('PG-2: (4) DB 接続エラーの状態・正しい Cookie で 4097 バイト → 413（503 ではない）（PG-2-05）', async () => {
    const cookie = await login(app(), g.id.A);
    const guarded = guardedDb(testDb.pool, 0);
    const res = await call(makeApp({ db: guarded.db }), PATH, {
      method: 'POST',
      cookie,
      rawBody: body(LIMIT + 1),
      contentType: 'application/json',
    });
    await expectError(res, 413, 'REQUEST_REJECTED');
    expect(guarded.calls(), '413 の前に DB に問い合わせている').toBe(0);
  });

  it('PG-2: (5) マイグレーション未完了の状態で 4097 バイト → 413（PG-2-05）', async () => {
    const cookie = await login(app(), g.id.A);
    const a = makeApp({ db: testDb.db, isMigrated: () => false });
    const res = await call(a, PATH, {
      method: 'POST',
      cookie,
      rawBody: body(LIMIT + 1),
      contentType: 'application/json',
    });
    await expectError(res, 413, 'REQUEST_REJECTED');
  });

  it('PG-2: (6) 本文の長さのヘッダーを正しい値で付けた 4097 バイト → 413、行が増えない（PG-2-05）', async () => {
    const cookie = await login(app(), g.id.A);
    const raw = body(LIMIT + 1);
    const before = await rows();
    const req = new Request(`http://localhost${PATH}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': String(bytesOf(raw)), Cookie: cookie },
      body: raw,
    });
    expect(req.headers.get('content-length')).toBe(String(LIMIT + 1));
    const res = await app().request(req);
    await expectError(res, 413, 'REQUEST_REJECTED');
    expect(await rows()).toEqual(before);
  });

  it('PG-2: 本文の長さのヘッダーを正しい値で付けたちょうど 4096 バイト → 201（ヘッダーの有無で境目が変わらない）（PG-2-05）', async () => {
    const cookie = await login(app(), g.id.A);
    const raw = body(LIMIT);
    const req = new Request(`http://localhost${PATH}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': String(bytesOf(raw)), Cookie: cookie },
      body: raw,
    });
    expect((await app().request(req)).status).toBe(201);
  });
});

describe('POST /api/v1/peer-groups 401・503（PG-2-06）', () => {
  it('PG-2: Cookie なし・正しい本文 → 401 UNAUTHENTICATED（PG-2-06）', async () => {
    await expectError(await post(app(), undefined, validBody()), 401, 'UNAUTHENTICATED');
  });

  it('PG-2: 正しい Cookie で、ログインの確認の後の問い合わせが接続エラー・正しい本文 → 503 DB_UNAVAILABLE、行が増えない（PG-2-06）', async () => {
    const cookie = await login(app(), g.id.A);
    const before = await rows();
    const guarded = guardedDb(testDb.pool, 1);
    await expectError(await post(makeApp({ db: guarded.db }), cookie, validBody()), 503, 'DB_UNAVAILABLE');
    expect(await rows()).toEqual(before);
  });

  it('PG-2: 正しい Cookie で、DB に全く問い合わせできない状態・正しい本文 → 503 DB_UNAVAILABLE（PG-2-06）', async () => {
    const cookie = await login(app(), g.id.A);
    const guarded = guardedDb(testDb.pool, 0);
    await expectError(await post(makeApp({ db: guarded.db }), cookie, validBody()), 503, 'DB_UNAVAILABLE');
  });
});

describe('POST /api/v1/peer-groups 1つのトランザクション（PG-2-07）', () => {
  it('PG-2: お知らせの insert を一時的なトリガーで失敗させる → 500 INTERNAL_ERROR（本文ちょうど）、グループ・メンバー・インターフェース・お知らせのどれにも行が残らない（PG-2-07）', async () => {
    collectLogs();
    const { a, cookie } = await asA();
    // 前の実行が途中で止まって残ったトリガーがあっても作り直せるように、先に消す
    await testDb.pool.query('DROP TRIGGER IF EXISTS scb_test_fail_notifications ON notifications');
    await testDb.pool.query(
      `CREATE OR REPLACE FUNCTION scb_test_fail_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'テストのための失敗'; END $$`,
    );
    await testDb.pool.query(
      'CREATE TRIGGER scb_test_fail_notifications BEFORE INSERT ON notifications FOR EACH STATEMENT EXECUTE FUNCTION scb_test_fail_insert()',
    );
    let res: Response;
    try {
      res = await post(a, cookie, validBody());
    } finally {
      await testDb.pool.query('DROP TRIGGER IF EXISTS scb_test_fail_notifications ON notifications');
      await testDb.pool.query('DROP FUNCTION IF EXISTS scb_test_fail_insert()');
    }
    await expectError(res, 500, 'INTERNAL_ERROR');
    expect(await rows()).toEqual({ peer_groups: 0, peer_group_members: 0, peer_group_interfaces: 0, notifications: 0 });
  });
});
