// 相手を探す（GET /search）のテスト。受入条件 S2-1-01〜S2-1-14、S2-1-16〜S2-1-19（S2-1-15 はシードの search-seed.test.ts）
// 仕様: spec/openapi.yaml 0.5.0 `GET /search`・`SearchResult`・`SearchPeerCandidate`・`SearchGroupCandidate`・`PendingGroupRequestToMe`、
// ADR 0011、docs/design/network.md §12、data-model §2.17
// グラフは G4・G4g（docs/sprints/sprint-4.md「API テスト用の小さなグラフ（G4）」。test/graph-g4.ts）
import type { components } from '@scb/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from '../test/db';
import { type GName, connect, insertGroup, insertInterfaces, insertPeer } from '../test/graph-g';
import { type GraphG4, G4_NAME, G4G_NAME, Y_ID, insertGraphG4, insertGraphG4g } from '../test/graph-g4';
import { call, expectClose, expectError, guardedDb, login, makeApp } from '../test/app-helpers';
import {
  type Ctx,
  type GroupName,
  getAs,
  getJson,
  inviteOk,
  makeCtx,
  requestGroupOk,
  requestPeerOk,
  respondInvitationOk,
  respondPeerOk,
  stateSnapshotS3,
  voteGroupOk,
} from '../test/sprint3';

// 応答の型は仕様から生成した型を使う（手で書かない。仕様と食い違えば型チェックで分かる。テスト設計レビュー C1 提案）
type Schemas = components['schemas'];
type PendingInvitation = Schemas['PendingInvitation'];
type PeerCandidate = Schemas['SearchPeerCandidate'];
type GroupCandidate = Schemas['SearchGroupCandidate'];
type SearchResult = Schemas['SearchResult'];

/** from から to への返事待ちのピアどうしの申請の id（G4 の A→D・X→A など） */
async function pendingPeerRequestId(fromId: string, toId: string): Promise<string> {
  const found = await testDb.pool.query<{ id: string }>(
    "SELECT id::text AS id FROM connection_requests WHERE from_peer_id = $1 AND to_peer_id = $2 AND status = 'pending'",
    [fromId, toId],
  );
  return found.rows[0]!.id;
}

let testDb: Awaited<ReturnType<typeof createTestDb>>;
let g: GraphG4;
let ctx: Ctx;

beforeAll(async () => {
  testDb = await createTestDb();
});

beforeEach(async () => {
  await testDb.reset();
  g = await insertGraphG4(testDb.pool);
  ctx = makeCtx(app, g);
});

afterAll(async () => {
  await testDb?.reset();
  await testDb?.pool.end();
});

function app() {
  return makeApp({ db: testDb.db });
}

/** キーワードのクエリ（encodeURIComponent で送る） */
function q(word: string): string {
  return `q=${encodeURIComponent(word)}`;
}

function ifq(...ids: string[]): string {
  return ids.map((id) => `interfaceId=${id}`).join('&');
}

/** クエリ文字列（先頭の ? は付けない）で探す。200 を確かめて本文を返す */
async function search(who: GName, query = ''): Promise<SearchResult> {
  return getJson<SearchResult>(ctx, who, `/api/v1/search${query === '' ? '' : `?${query}`}`);
}

/** id → G4 の記号（A〜F・X・Y）。知らない id はそのまま */
function peerLetter(id: string): string {
  if (id === Y_ID) return 'Y';
  const hit = (Object.keys(g.id) as GName[]).find((n) => g.id[n] === id);
  return hit ?? id;
}

function peerLetters(res: SearchResult): string[] {
  return res.peers.map((p) => peerLetter(p.id));
}

const ALL_FROM_A = ['D', 'X', 'E', 'F', 'Y'];

describe('ピアの候補・並び（S2-1-01・S2-1-02）', () => {
  it('S2-1: A で条件なし → ちょうど4項目、peers [D, X, E, F, Y]・peerTotal 5、groups 空・groupTotal 0。各要素はちょうど7項目で、similarity・hop・pendingRequest が GET /peers/{id} の relationToMe と同じ（S2-1-01）', async () => {
    const res = await getAs(ctx, 'A', '/api/v1/search');
    expect(res.status).toBe(200);
    const body = (await res.json()) as SearchResult;
    expect(Object.keys(body).sort()).toEqual(['groupTotal', 'groups', 'peerTotal', 'peers']);
    expect(peerLetters(body)).toEqual(ALL_FROM_A);
    expect(body.peerTotal).toBe(5);
    expect(body.groups).toEqual([]);
    expect(body.groupTotal).toBe(0);
    for (const p of body.peers) {
      expect(Object.keys(p).sort()).toEqual([
        'affiliation',
        'hop',
        'id',
        'name',
        'pendingRequest',
        'similarity',
        'subnet',
      ]);
    }
    const byLetter = Object.fromEntries(body.peers.map((p) => [peerLetter(p.id), p])) as Record<string, PeerCandidate>;
    // PeerSummary の4項目
    for (const n of ['D', 'X', 'E', 'F'] as GName[]) {
      const { id, name, affiliation, subnet } = byLetter[n]!;
      expect({ id, name, affiliation, subnet }).toEqual(g.summary[n]);
    }
    expect(byLetter.Y).toMatchObject(g.y);
    // 似ている度（誤差 1e-9）
    expectClose(byLetter.D!.similarity, 1);
    expectClose(byLetter.X!.similarity, 1 / 3);
    for (const n of ['E', 'F', 'Y']) expectClose(byLetter[n]!.similarity, 0);
    // ホップ数
    expect(byLetter.D!.hop).toBe(2);
    expect(byLetter.E!.hop).toBe(3);
    for (const n of ['X', 'F', 'Y']) expect(byLetter[n]!.hop).toBeNull();
    // 返事待ちの申請（辞退済みの E→A は数えない）
    const adId = await pendingPeerRequestId(g.id.A, g.id.D);
    expect(byLetter.D!.pendingRequest).toMatchObject({ id: adId, direction: 'outgoing' });
    expect(Object.keys(byLetter.D!.pendingRequest!).sort()).toEqual(['createdAt', 'direction', 'id', 'message']);
    expect(byLetter.X!.pendingRequest).toMatchObject({ direction: 'incoming' });
    for (const n of ['E', 'F', 'Y']) expect(byLetter[n]!.pendingRequest).toBeNull();
    // GET /peers/{id} の relationToMe と同じ値
    for (const p of body.peers) {
      const detail = await getJson<{
        relationToMe: { similarity: number; hop: number | null; pendingRequest: unknown };
      }>(ctx, 'A', `/api/v1/peers/${p.id}`);
      expect(p.similarity, peerLetter(p.id)).toBe(detail.relationToMe.similarity);
      expect(p.hop, peerLetter(p.id)).toBe(detail.relationToMe.hop);
      expect(p.pendingRequest, peerLetter(p.id)).toEqual(detail.relationToMe.pendingRequest);
    }
  });

  it('S2-1: F で条件なし → [D, B, C, A, X, Y]（似ている度は全員 0。ホップ数 2 → 3 → null、同じホップ数は name の順）。E（1次）・F（自分）を含まない（S2-1-02）', async () => {
    const res = await search('F');
    expect(peerLetters(res)).toEqual(['D', 'B', 'C', 'A', 'X', 'Y']);
    expect(res.peerTotal).toBe(6);
    for (const p of res.peers) expectClose(p.similarity, 0);
  });

  it('S2-1: 同じ name・同じ subnet・インターフェースとつながりなしの2人（入れた順と id の文字列順が逆）→ A で条件なし → その2人が id の文字列順で並ぶ（S2-1-02）', async () => {
    const big = 'fe000000-0000-4000-8000-0000000000fe';
    const small = '0e000000-0000-4000-8000-0000000000ef';
    await insertPeer(testDb.pool, { id: big, name: 'ピアZ', subnet: 's1' });
    await insertPeer(testDb.pool, { id: small, name: 'ピアZ', subnet: 's1' });
    const res = await search('A');
    expect(peerLetters(res)).toEqual([...ALL_FROM_A, small, big]);
    expect(res.peerTotal).toBe(7);
  });

  it('S2-1: 同点の2人の name が U+FF61 と U+2000B（UTF-16 の < とコードポイント順で並びが逆）→ コードポイント順で U+FF61 が先（S2-1-02。コードレビュー api C1 提案3）', async () => {
    const halfStop = '\uFF61';
    const surrogateChar = String.fromCodePoint(0x2000b);
    // id は期待と逆の順（id で並べたのでは通らないようにする）
    const first = 'fe000000-0000-4000-8000-0000000000fe';
    const second = '0e000000-0000-4000-8000-0000000000ef';
    await insertPeer(testDb.pool, { id: second, name: surrogateChar, subnet: 's1' });
    await insertPeer(testDb.pool, { id: first, name: halfStop, subnet: 's1' });
    const res = await search('A');
    expect(peerLetters(res)).toEqual([...ALL_FROM_A, first, second]);
    expect(res.peers.slice(-2).map((p) => p.name)).toEqual([halfStop, surrogateChar]);
  });
});

describe('キーワード（S2-1-03〜S2-1-05）', () => {
  it('S2-1: 見る項目 — 防災 → [E, F]（自己紹介）、データ → [E]（インターフェースの名前）、熊本 → [F]（地域）、D の name → [D]、B の name → 空（1次）、A の name → 空（自分）（S2-1-03）', async () => {
    expect(peerLetters(await search('A', q('防災')))).toEqual(['E', 'F']);
    expect(peerLetters(await search('A', q('データ')))).toEqual(['E']);
    expect(peerLetters(await search('A', q('熊本')))).toEqual(['F']);
    expect(peerLetters(await search('A', q(G4_NAME.D)))).toEqual(['D']);
    const b = await search('A', q(G4_NAME.B));
    expect(b.peers).toEqual([]);
    expect(b.peerTotal).toBe(0);
    const self = await search('A', q(G4_NAME.A));
    expect(self.peers).toEqual([]);
    expect(self.peerTotal).toBe(0);
  });

  it('S2-1: 比べ方 — bosai・BOSAI・全角 ｂｏｓａｉ → [D]（NFKC と英字の大文字小文字）。半角カナ ﾃﾞｰﾀ → [E]（S2-1-04）', async () => {
    for (const word of ['bosai', 'BOSAI', 'ｂｏｓａｉ']) {
      expect(peerLetters(await search('A', q(word))), word).toEqual(['D']);
    }
    expect(peerLetters(await search('A', q('ﾃﾞｰﾀ')))).toEqual(['E']);
  });

  it('S2-1: 語の区切り — 「防災 訓練」「訓練 防災」全角空白・半角空白3つ・前後に空白 → [E]。「熊本 防災」→ [F]（語ごとに別の項目でよい）。「熊本市達成率」→ 空（項目をつながない）（S2-1-04）', async () => {
    for (const word of ['防災 訓練', '訓練 防災', '防災　訓練', '防災   訓練', '  防災 訓練  ']) {
      expect(peerLetters(await search('A', q(word))), JSON.stringify(word)).toEqual(['E']);
    }
    expect(peerLetters(await search('A', q('熊本 防災')))).toEqual(['F']);
    const joined = await search('A', q('熊本市達成率'));
    expect(joined.peers).toEqual([]);
    expect(joined.peerTotal).toBe(0);
  });

  it('S2-1: q= と q=%20%20（空白だけ）→ 条件なしと同じ5人。クエリの + は空白として読む（q=防災+訓練 → [E]）（S2-1-04）', async () => {
    expect(peerLetters(await search('A', 'q='))).toEqual(ALL_FROM_A);
    expect(peerLetters(await search('A', 'q=%20%20'))).toEqual(ALL_FROM_A);
    expect(peerLetters(await search('A', `q=${encodeURIComponent('防災')}+${encodeURIComponent('訓練')}`))).toEqual([
      'E',
    ]);
  });

  it('S2-1: 記号はそのままの文字 — % → [F]、_ → 空・peerTotal 0、\\ → 空。どれも 200（S2-1-05）', async () => {
    expect(peerLetters(await search('A', 'q=%25'))).toEqual(['F']);
    const under = await search('A', 'q=_');
    expect(under.peers).toEqual([]);
    expect(under.peerTotal).toBe(0);
    const back = await search('A', 'q=%5C');
    expect(back.peers).toEqual([]);
    expect(back.peerTotal).toBe(0);
  });
});

describe('インターフェース・サブネット・組み合わせ（S2-1-06〜S2-1-08）', () => {
  it('S2-1: t1 → [D, X]、t1+t5 → [D, X, E]（どれか1つ以上）、t2 → [D]、t4 → 空（C は1次）、t1 を大文字にした id → [D, X]（S2-1-06）', async () => {
    expect(peerLetters(await search('A', ifq(g.iface.t1)))).toEqual(['D', 'X']);
    expect(peerLetters(await search('A', ifq(g.iface.t1, g.t5)))).toEqual(['D', 'X', 'E']);
    expect(peerLetters(await search('A', ifq(g.iface.t2)))).toEqual(['D']);
    const t4 = await search('A', ifq(g.iface.t4));
    expect(t4.peers).toEqual([]);
    expect(t4.peerTotal).toBe(0);
    const upper = g.iface.t1.toUpperCase();
    expect(upper).not.toBe(g.iface.t1);
    expect(peerLetters(await search('A', ifq(upper)))).toEqual(['D', 'X']);
  });

  it('S2-1: subnet=s1 → [D, X, E, F, Y]、s2 → 空（A・B・C だけ）、どのピアも持たない zz → 200 で空・peerTotal 0（S2-1-07）', async () => {
    expect(peerLetters(await search('A', 'subnet=s1'))).toEqual(ALL_FROM_A);
    const s2 = await search('A', 'subnet=s2');
    expect(s2.peers).toEqual([]);
    expect(s2.peerTotal).toBe(0);
    const zz = await search('A', 'subnet=zz');
    expect(zz.peers).toEqual([]);
    expect(zz.peerTotal).toBe(0);
  });

  it('S2-1: サブネットはちょうど同じ値で比べる — 前に空白の s1・後に空白の s1・S1・全角の ｓ１ → peers・groups とも空。その値を所属に持つ人を足すと、その人だけが出る（S2-1-07。コードレビュー api C1 提案2）', async () => {
    await insertGraphG4g(testDb.pool, g);
    const variants = [' s1', 's1 ', 'S1', '\uFF53\uFF11'];
    for (const v of variants) {
      const res = await search('A', `subnet=${encodeURIComponent(v)}`);
      expect(res.peers, JSON.stringify(v)).toEqual([]);
      expect(res.peerTotal).toBe(0);
      expect(res.groups, JSON.stringify(v)).toEqual([]);
      expect(res.groupTotal).toBe(0);
    }
    const added = new Map<string, string>();
    for (const [i, v] of variants.entries()) {
      added.set(v, await insertPeer(testDb.pool, { name: `所属違い${i}`, subnet: v }));
    }
    for (const v of variants) {
      expect(peerLetters(await search('A', `subnet=${encodeURIComponent(v)}`)), JSON.stringify(v)).toEqual([
        added.get(v),
      ]);
    }
    // s1 には足した人が入らない
    expect(peerLetters(await search('A', 'subnet=s1'))).toEqual(ALL_FROM_A);
  });

  it('S2-1: subnet がちょうど50文字・絵文字50個 → 200 で、その所属の人が出る（S2-1-07・S2-1-12。コードレビュー api C1 提案2）', async () => {
    const emoji = '\u{1F600}';
    const ascii50 = await insertPeer(testDb.pool, { name: '所属50文字', subnet: 's'.repeat(50) });
    const emoji50 = await insertPeer(testDb.pool, { name: '所属絵文字50個', subnet: emoji.repeat(50) });
    expect(peerLetters(await search('A', `subnet=${'s'.repeat(50)}`))).toEqual([ascii50]);
    expect(peerLetters(await search('A', `subnet=${encodeURIComponent(emoji.repeat(50))}`))).toEqual([emoji50]);
  });

  it('S2-1: 種類の間は「かつ」— 防災 & s1 & t5 → [E]、防災 & t1 → 空、防災 & s2 → 空（S2-1-08）', async () => {
    expect(peerLetters(await search('A', `${q('防災')}&subnet=s1&${ifq(g.t5)}`))).toEqual(['E']);
    expect((await search('A', `${q('防災')}&${ifq(g.iface.t1)}`)).peers).toEqual([]);
    expect((await search('A', `${q('防災')}&subnet=s2`)).peers).toEqual([]);
  });
});

/**
 * ピアの並び（似ている度の高い順 → ホップ数（null は最後）→ name → id）。比べ方はコードポイント順（DB の COLLATE "C" とそろえる）。
 * UTF-16 の < はサロゲートの名前で並びが違うため使わない（コードレビュー api C1 提案3）。実装の compareCodePoints は使わず、ここで独立に書く
 */
function cmpText(x: string, y: string): number {
  const xs = Array.from(x, (c) => c.codePointAt(0)!);
  const ys = Array.from(y, (c) => c.codePointAt(0)!);
  for (let i = 0; i < Math.min(xs.length, ys.length); i += 1) {
    if (xs[i] !== ys[i]) return xs[i]! - ys[i]!;
  }
  return xs.length - ys.length;
}

describe('件数の上限（S2-1-09）', () => {
  it('S2-1: A とつながらないピア55人を足す → peers がちょうど50人・peerTotal 60。テストの中で全員を並べた先頭の50人と同じ順（S2-1-09）', async () => {
    const subsets: string[][] = [
      [],
      [g.iface.t1],
      [g.iface.t2],
      [g.iface.t3],
      [g.iface.t1, g.iface.t2],
      [g.iface.t2, g.iface.t3],
      [g.iface.t1, g.iface.t2, g.iface.t3],
    ];
    type Row = { id: string; name: string; similarity: number; hop: number | null };
    const rows: Row[] = [
      { id: g.id.D, name: G4_NAME.D, similarity: 1, hop: 2 },
      { id: g.id.X, name: G4_NAME.X, similarity: 1 / 3, hop: null },
      { id: g.id.E, name: G4_NAME.E, similarity: 0, hop: 3 },
      { id: g.id.F, name: G4_NAME.F, similarity: 0, hop: null },
      { id: g.y.id, name: G4_NAME.Y, similarity: 0, hop: null },
    ];
    for (let i = 0; i < 55; i += 1) {
      // name は重なりを作って散らす（同じ name は id の順になる）
      const name = `追加${String((i * 7) % 20).padStart(2, '0')}`;
      const id = await insertPeer(testDb.pool, { name, subnet: i % 2 === 0 ? 's1' : 's3' });
      const set = subsets[i % subsets.length]!;
      for (const t of set) {
        await testDb.pool.query('INSERT INTO peer_interfaces (peer_id, interface_id) VALUES ($1, $2)', [id, t]);
      }
      // A のインターフェースは t1・t2・t3 なので、その部分集合の Jaccard は 件数 ÷ 3
      rows.push({ id, name, similarity: set.length / 3, hop: null });
    }
    // 1人だけ D とつなぎ、ホップ数 3 の人を混ぜる
    await connect(testDb.pool, rows[5]!.id, g.id.D);
    rows[5]!.hop = 3;
    const hopKey = (h: number | null) => (h === null ? 99 : h);
    const expected = [...rows].sort(
      (x, y) =>
        y.similarity - x.similarity || hopKey(x.hop) - hopKey(y.hop) || cmpText(x.name, y.name) || cmpText(x.id, y.id),
    );
    const res = await search('A');
    expect(res.peerTotal).toBe(60);
    expect(res.peers).toHaveLength(50);
    expect(res.peers.map((p) => p.id)).toEqual(expected.slice(0, 50).map((r) => r.id));
  });
});

describe('ピアグループの候補（S2-1-10・S2-1-16〜S2-1-19）', () => {
  let grp: Record<GroupName, string>;

  beforeEach(async () => {
    grp = await insertGraphG4g(testDb.pool, g);
  });

  function groupLetter(id: string): string {
    const hit = (Object.keys(grp) as GroupName[]).find((n) => grp[n] === id);
    return hit ?? id;
  }

  function groupLetters(res: SearchResult): string[] {
    return res.groups.map((x) => groupLetter(x.id));
  }

  function groupOf(res: SearchResult, name: GroupName): GroupCandidate {
    const hit = res.groups.find((x) => x.id === grp[name]);
    expect(hit, `${name} が groups にありません`).toBeDefined();
    return hit!;
  }

  it('S2-1: A で条件なし → peers は [D, X, E, F, Y]（所属は除く理由にならない）、groups [R, W, Q]・groupTotal 3、P（メンバー）を含まない。各要素はちょうど7項目、memberCount・similarity は GET /peer-groups/{id} と同じ、印はどれも null（S2-1-10）', async () => {
    const res = await search('A');
    expect(peerLetters(res)).toEqual(ALL_FROM_A);
    expect(res.peerTotal).toBe(5);
    expect(groupLetters(res)).toEqual(['R', 'W', 'Q']);
    expect(res.groupTotal).toBe(3);
    for (const x of res.groups) {
      expect(Object.keys(x).sort()).toEqual([
        'id',
        'memberCount',
        'name',
        'pendingInvitation',
        'pendingRequest',
        'purpose',
        'similarity',
      ]);
      expect(x.pendingRequest).toBeNull();
      expect(x.pendingInvitation).toBeNull();
      const detail = await getJson<{
        memberCount: number;
        name: string;
        purpose: string;
        relationToMe: { similarity: number };
      }>(ctx, 'A', `/api/v1/peer-groups/${x.id}`);
      expect(x.memberCount).toBe(detail.memberCount);
      expect(x.similarity).toBe(detail.relationToMe.similarity);
      expect(x.name).toBe(detail.name);
      expect(x.purpose).toBe(detail.purpose);
    }
    expect(groupOf(res, 'R').memberCount).toBe(1);
    expect(groupOf(res, 'W').memberCount).toBe(4);
    expect(groupOf(res, 'Q').memberCount).toBe(3);
    expectClose(groupOf(res, 'R').similarity, 1 / 3);
    expectClose(groupOf(res, 'W').similarity, 1 / 4);
    expectClose(groupOf(res, 'Q').similarity, 0);
    expect(groupOf(res, 'R').name).toBe(G4G_NAME.R);
    // peers にグループの id、groups にピアの id が入らない
    const groupIds = new Set(Object.values(grp));
    const peerIds = new Set([...Object.values(g.id), g.y.id]);
    for (const p of res.peers) expect(groupIds.has(p.id)).toBe(false);
    for (const x of res.groups) expect(peerIds.has(x.id)).toBe(false);
  });

  it('S2-1: キーワード — 防災 → groups [W]・peers [E, F]、防災 訓練（半角・全角空白）→ [W]、熊本 → [R]、Q の name → [Q]、t4 の name → [W, Q] で peers 空、D・B・P の name → 空（メンバー・作った人の名前は見ない。P は自分がメンバー）（S2-1-16）', async () => {
    const bosai = await search('A', q('防災'));
    expect(groupLetters(bosai)).toEqual(['W']);
    expect(peerLetters(bosai)).toEqual(['E', 'F']);
    expect(groupLetters(await search('A', q('防災 訓練')))).toEqual(['W']);
    expect(groupLetters(await search('A', q('防災　訓練')))).toEqual(['W']);
    expect(groupLetters(await search('A', q('熊本')))).toEqual(['R']);
    expect(groupLetters(await search('A', q(G4G_NAME.Q)))).toEqual(['Q']);
    const t4 = await search('A', q('t4'));
    expect(groupLetters(t4)).toEqual(['W', 'Q']);
    expect(t4.peers).toEqual([]);
    for (const word of [G4_NAME.D, G4_NAME.B, G4G_NAME.P]) {
      const res = await search('A', q(word));
      expect(res.groups, word).toEqual([]);
      expect(res.groupTotal, word).toBe(0);
    }
  });

  it('S2-1: インターフェース — t1 → [W]、t2 → [R]、t1+t2 → [R, W]、t5 → 空（メンバーの E の t5 は見ない）。防災 & t4 → [W]、防災 & t2 → 空（S2-1-16）', async () => {
    expect(groupLetters(await search('A', ifq(g.iface.t1)))).toEqual(['W']);
    expect(groupLetters(await search('A', ifq(g.iface.t2)))).toEqual(['R']);
    expect(groupLetters(await search('A', ifq(g.iface.t1, g.iface.t2)))).toEqual(['R', 'W']);
    expect((await search('A', ifq(g.t5))).groups).toEqual([]);
    expect(groupLetters(await search('A', `${q('防災')}&${ifq(g.iface.t4)}`))).toEqual(['W']);
    expect((await search('A', `${q('防災')}&${ifq(g.iface.t2)}`)).groups).toEqual([]);
  });

  it('S2-1: サブネット（メンバーで見る）— s1 → [R, W, Q]・3、s2 → [W]・1 で peers 空、zz → 空・0、熊本 & s1 → peers [F]・groups [R]、熊本 & s2 → 空、防災 & s2 → groups [W]・peers 空、t2 & s2 → 空（S2-1-16）', async () => {
    const s1 = await search('A', 'subnet=s1');
    expect(groupLetters(s1)).toEqual(['R', 'W', 'Q']);
    expect(s1.groupTotal).toBe(3);
    expect(peerLetters(s1)).toEqual(ALL_FROM_A);
    const s2 = await search('A', 'subnet=s2');
    expect(groupLetters(s2)).toEqual(['W']);
    expect(s2.groupTotal).toBe(1);
    expect(s2.peers).toEqual([]);
    expect(groupOf(s2, 'W').memberCount).toBe(4);
    const zz = await search('A', 'subnet=zz');
    expect(zz.groups).toEqual([]);
    expect(zz.groupTotal).toBe(0);
    const kumamotoS1 = await search('A', `${q('熊本')}&subnet=s1`);
    expect(peerLetters(kumamotoS1)).toEqual(['F']);
    expect(groupLetters(kumamotoS1)).toEqual(['R']);
    expect((await search('A', `${q('熊本')}&subnet=s2`)).groups).toEqual([]);
    const bosaiS2 = await search('A', `${q('防災')}&subnet=s2`);
    expect(groupLetters(bosaiS2)).toEqual(['W']);
    expect(bosaiS2.peers).toEqual([]);
    expect((await search('A', `${ifq(g.iface.t2)}&subnet=s2`)).groups).toEqual([]);
  });

  it('S2-1: メンバーが変わった時 — X が R に C（s2）を誘う → 返事の前の s2 は [W] → C が承認 → [R, W]・2、R の memberCount 2 → F で s2 → [W, P, R]・3（S2-1-16）', async () => {
    const inv = await inviteOk(ctx, 'X', grp.R, 'C');
    expect(groupLetters(await search('A', 'subnet=s2'))).toEqual(['W']);
    await respondInvitationOk(ctx, 'C', inv.id, 'accept');
    const after = await search('A', 'subnet=s2');
    expect(groupLetters(after)).toEqual(['R', 'W']);
    expect(after.groupTotal).toBe(2);
    expect(groupOf(after, 'R').memberCount).toBe(2);
    const f = await search('F', 'subnet=s2');
    expect(groupLetters(f)).toEqual(['W', 'P', 'R']);
    expect(f.groupTotal).toBe(3);
  });

  it('S2-1: G4g のまま F で s2 → [W, P]・groupTotal 2（R に s2 のメンバーはいない）。memberCount はグループ全体の人数（W は 4）（S2-1-16）', async () => {
    const f = await search('F', 'subnet=s2');
    expect(groupLetters(f)).toEqual(['W', 'P']);
    expect(f.groupTotal).toBe(2);
    expect(groupOf(f, 'W').memberCount).toBe(4);
    expect(groupOf(f, 'P').memberCount).toBe(2);
  });

  it('S2-1: 同点の並べ方 — F で条件なし → [W, P, R]（似ている度は全部 0。人数 4 → 2 → 1）、Q を含まない。防災 → [W, P]（S2-1-17）', async () => {
    const f = await search('F');
    expect(groupLetters(f)).toEqual(['W', 'P', 'R']);
    for (const x of f.groups) expectClose(x.similarity, 0);
    expect(groupLetters(await search('F', q('防災')))).toEqual(['W', 'P']);
  });

  it('S2-1: グループ S（メンバー Y だけ・t5・name は R と W の間・id は R より小さい）を足す → F で [W, P, R, S]、A で [R, W, Q, S]（S2-1-17）', async () => {
    const sId = '01000000-0000-4000-8000-00000000000e';
    expect(sId < grp.R).toBe(true);
    await insertGroup(testDb.pool, {
      id: sId,
      name: 'グループS',
      purpose: 'ゆっくり進める',
      createdBy: g.y.id,
      members: [g.y.id],
      interfaceIds: [g.t5],
    });
    const f = await search('F');
    expect(f.groups.map((x) => (x.id === sId ? 'S' : groupLetter(x.id)))).toEqual(['W', 'P', 'R', 'S']);
    const a = await search('A');
    expect(a.groups.map((x) => (x.id === sId ? 'S' : groupLetter(x.id)))).toEqual(['R', 'W', 'Q', 'S']);
  });

  it('S2-1: (1) A が R に申請 → R の pendingRequest がちょうど5項目 {outgoing, stage to} → X が承認 → R が出ない・connected true（S2-1-18）', async () => {
    const req = await requestGroupOk(ctx, 'A', { toGroupId: grp.R, message: 'よろしく' });
    const before = await search('A');
    expect(peerLetters(before)).toEqual(ALL_FROM_A);
    expect(groupOf(before, 'R').pendingRequest).toEqual({
      id: req.id,
      direction: 'outgoing',
      stage: 'to',
      message: 'よろしく',
      createdAt: req.createdAt,
    });
    await voteGroupOk(ctx, 'X', req.id, 'approve');
    const after = await search('A');
    expect(groupLetters(after)).toEqual(['W', 'Q']);
    expect(after.groupTotal).toBe(2);
    expect(peerLetters(after)).toEqual(ALL_FROM_A);
    const detail = await getJson<{ relationToMe: { connected: boolean } }>(ctx, 'A', `/api/v1/peer-groups/${grp.R}`);
    expect(detail.relationToMe.connected).toBe(true);
  });

  it('S2-1: (2) B が W として A に申請 → W は incoming・from → C 賛成でも from → D 賛成で incoming・to → A が反対 → null で候補のまま（S2-1-18）', async () => {
    const req = await requestGroupOk(ctx, 'B', { fromGroupId: grp.W, toPeerId: g.id.A });
    const s1 = groupOf(await search('A'), 'W').pendingRequest;
    expect(s1).toMatchObject({ id: req.id, direction: 'incoming', stage: 'from' });
    await voteGroupOk(ctx, 'C', req.id, 'approve');
    expect(groupOf(await search('A'), 'W').pendingRequest).toMatchObject({ direction: 'incoming', stage: 'from' });
    await voteGroupOk(ctx, 'D', req.id, 'approve');
    expect(groupOf(await search('A'), 'W').pendingRequest).toMatchObject({ direction: 'incoming', stage: 'to' });
    await voteGroupOk(ctx, 'A', req.id, 'reject');
    const after = await search('A');
    expect(groupOf(after, 'W').pendingRequest).toBeNull();
    expect(groupLetters(after)).toEqual(['R', 'W', 'Q']);
    expect(peerLetters(after)).toEqual(ALL_FROM_A);
  });

  it('S2-1: (3) A が P として Q に申請し B が賛成（グループどうし）→ Q の pendingRequest は null のまま・候補のまま。(4) C が R に申請 → R の pendingRequest は null（S2-1-18）', async () => {
    const pq = await requestGroupOk(ctx, 'A', { fromGroupId: grp.P, toGroupId: grp.Q });
    await voteGroupOk(ctx, 'B', pq.id, 'approve');
    await requestGroupOk(ctx, 'C', { toGroupId: grp.R });
    const res = await search('A');
    expect(groupLetters(res)).toEqual(['R', 'W', 'Q']);
    expect(groupOf(res, 'Q').pendingRequest).toBeNull();
    expect(groupOf(res, 'R').pendingRequest).toBeNull();
    expect(peerLetters(res)).toEqual(ALL_FROM_A);
  });

  it('S2-1: (5) D が Q に A を誘う → Q の pendingInvitation が D で見た詳細の pendingInvitations の A あての要素と同じ → A が辞退 → null で候補のまま（S2-1-18）', async () => {
    const inv = await inviteOk(ctx, 'D', grp.Q, 'A');
    const detail = await getJson<{ pendingInvitations: PendingInvitation[] }>(ctx, 'D', `/api/v1/peer-groups/${grp.Q}`);
    const toA = detail.pendingInvitations.find((x) => x.to.id === g.id.A);
    expect(toA).toBeDefined();
    const res = await search('A');
    expect(groupOf(res, 'Q').pendingInvitation).toEqual(toA);
    expect(groupOf(res, 'Q').pendingInvitation).toMatchObject({ id: inv.id, from: g.summary.D, to: g.summary.A });
    expect(groupOf(res, 'Q').pendingRequest).toBeNull();
    await respondInvitationOk(ctx, 'A', inv.id, 'decline');
    const after = await search('A');
    expect(groupOf(after, 'Q').pendingInvitation).toBeNull();
    expect(groupLetters(after)).toEqual(['R', 'W', 'Q']);
    expect(peerLetters(after)).toEqual(ALL_FROM_A);
  });

  it('S2-1: (6) X が R に A を誘い A が承認 → R が出ない（メンバーになった）（S2-1-18）', async () => {
    await respondInvitationOk(ctx, 'A', (await inviteOk(ctx, 'X', grp.R, 'A')).id, 'accept');
    const res = await search('A');
    expect(groupLetters(res)).toEqual(['W', 'Q']);
    expect(res.groupTotal).toBe(2);
    expect(peerLetters(res)).toEqual(ALL_FROM_A);
  });

  it('S2-1: (7) D が Q に A を誘った後、A が Q に申請 → Q の pendingRequest（outgoing）と pendingInvitation が両方 null でない（S2-1-18）', async () => {
    const inv = await inviteOk(ctx, 'D', grp.Q, 'A');
    const req = await requestGroupOk(ctx, 'A', { toGroupId: grp.Q });
    const qq = groupOf(await search('A'), 'Q');
    expect(qq.pendingRequest).toMatchObject({ id: req.id, direction: 'outgoing', stage: 'to' });
    expect(qq.pendingInvitation).toMatchObject({ id: inv.id });
  });

  it('S2-1: メンバーが Y だけのグループ55個を足す → groups がちょうど50個・groupTotal 58。テストの中で全部を並べた先頭の50個と同じ順。peers は変わらない（S2-1-19）', async () => {
    const subsets: string[][] = [
      [g.iface.t1],
      [g.iface.t2],
      [g.iface.t3],
      [g.iface.t1, g.iface.t2],
      [g.iface.t2, g.iface.t3],
      [g.iface.t1, g.iface.t3],
      [g.iface.t1, g.iface.t2, g.iface.t3],
    ];
    type Row = { id: string; name: string; similarity: number; memberCount: number };
    const rows: Row[] = [
      { id: grp.R, name: G4G_NAME.R, similarity: 1 / 3, memberCount: 1 },
      { id: grp.W, name: G4G_NAME.W, similarity: 1 / 4, memberCount: 4 },
      { id: grp.Q, name: G4G_NAME.Q, similarity: 0, memberCount: 3 },
    ];
    for (let i = 0; i < 55; i += 1) {
      const name = `追加の会${String((i * 37) % 55).padStart(2, '0')}`;
      const set = subsets[i % subsets.length]!;
      const id = await insertGroup(testDb.pool, {
        name,
        purpose: '追加の目的',
        createdBy: g.y.id,
        members: [g.y.id],
        interfaceIds: set,
      });
      rows.push({ id, name, similarity: set.length / 3, memberCount: 1 });
    }
    const expected = [...rows].sort(
      (x, y) =>
        y.similarity - x.similarity || y.memberCount - x.memberCount || cmpText(x.name, y.name) || cmpText(x.id, y.id),
    );
    const res = await search('A');
    expect(res.groupTotal).toBe(58);
    expect(res.groups).toHaveLength(50);
    expect(res.groups.map((x) => x.id)).toEqual(expected.slice(0, 50).map((r) => r.id));
    expect(peerLetters(res)).toEqual(ALL_FROM_A);
    expect(res.peerTotal).toBe(5);
  });
});

describe('つながり・申請が変わった後（S2-1-11）', () => {
  it('S2-1: A が X→A を承認 → X が出ない。A が A→D を取り消す → D の pendingRequest が null。A が F に申請 → F が outgoing（S2-1-11）', async () => {
    const xaId = await pendingPeerRequestId(g.id.X, g.id.A);
    await respondPeerOk(ctx, 'A', xaId, 'accept');
    expect(peerLetters(await search('A'))).toEqual(['D', 'E', 'F', 'Y']);
    const adId = await pendingPeerRequestId(g.id.A, g.id.D);
    await respondPeerOk(ctx, 'A', adId, 'cancel');
    const afterCancel = await search('A');
    const d = afterCancel.peers.find((p) => p.id === g.id.D);
    expect(d).toBeDefined();
    expect(d!.pendingRequest).toBeNull();
    const req = await requestPeerOk(ctx, 'A', 'F');
    const f = (await search('A')).peers.find((p) => p.id === g.id.F);
    expect(f!.pendingRequest).toMatchObject({ id: req.id, direction: 'outgoing' });
  });

  it('S2-1: G4g で W と A の接続を成立させる（B が W として申請、C・D が賛成、A が承認）→ peers は変わらない、groups から W が消える（S2-1-11）', async () => {
    const grp = await insertGraphG4g(testDb.pool, g);
    const req = await requestGroupOk(ctx, 'B', { fromGroupId: grp.W, toPeerId: g.id.A });
    await voteGroupOk(ctx, 'C', req.id, 'approve');
    await voteGroupOk(ctx, 'D', req.id, 'approve');
    const done = await voteGroupOk(ctx, 'A', req.id, 'approve');
    expect(done.status).toBe('accepted');
    const res = await search('A');
    expect(peerLetters(res)).toEqual(ALL_FROM_A);
    expect(res.groups.map((x) => x.id)).toEqual([grp.R, grp.Q]);
    expect(res.groupTotal).toBe(2);
  });
});

describe('入力の検証（S2-1-12）', () => {
  let extra: string[];

  beforeEach(async () => {
    // interfaceId を10個・11個そろえるため、t1〜t5 に6つ足す（どれも存在する id）
    extra = await insertInterfaces(testDb.pool, ['u1', 'u2', 'u3', 'u4', 'u5', 'u6']);
  });

  function existing(n: number): string[] {
    return [g.iface.t1, g.iface.t2, g.iface.t3, g.iface.t4, g.t5, ...extra].slice(0, n);
  }

  const emoji = '\u{1F600}';
  const E_BOU = encodeURIComponent('防');
  const E_SAI = encodeURIComponent('災');

  it('S2-1: どれも 400 VALIDATION_ERROR（本文ちょうど2項目）— q の長さ・制御文字・壊れたエンコーディング・2回、interfaceId の形・個数・重複・存在、subnet の空・制御文字・長さ・2回（S2-1-12）', async () => {
    const cookie = await login(app(), g.id.A);
    const bad: [string, string][] = [
      ['q が51文字', q('あ'.repeat(51))],
      ['q が前後の空白を除いて51文字', q(` ${'あ'.repeat(51)} `)],
      ['q が絵文字51個', q(emoji.repeat(51))],
      ['q に改行', 'q=a%0Ab'],
      ['q にタブ', 'q=a%09b'],
      ['q に U+2028', q('a b')],
      ['q が途中で切れた UTF-8', 'q=%E3%81'],
      ['q が壊れたパーセントエンコーディング', 'q=%ZZ'],
      ['q の語の間に改行（防%0A災）', `q=${E_BOU}%0A${E_SAI}`],
      ['q の語の間にタブ（防%09災）', `q=${E_BOU}%09${E_SAI}`],
      ['q の語の間に U+2028（防%E2%80%A8災）', `q=${E_BOU}%E2%80%A8${E_SAI}`],
      ['q の先頭に NUL（trim で除かれない制御文字）', `q=%00${E_BOU}${E_SAI}`],
      ['名前の部分が壊れている %ZZ=1', '%ZZ=1'],
      ['名前の部分が途中で切れた UTF-8 %E3%81=1', '%E3%81=1'],
      ['= の無い部分が壊れている %ZZ', '%ZZ'],
      ['知らない名前の値が壊れている page=%ZZ', 'page=%ZZ'],
      ['正しいクエリに続く知らない名前の値が壊れている', `${q('防災')}&page=%ZZ`],
      ['q を2回', `${q('防災')}&${q('訓練')}`],
      ['interfaceId=abc', 'interfaceId=abc'],
      ['interfaceId が空文字', 'interfaceId='],
      ['interfaceId が11個', ifq(...existing(11))],
      ['同じ interfaceId を2回', ifq(g.iface.t1, g.iface.t1)],
      ['大文字と小文字の違いだけの interfaceId', ifq(g.iface.t1, g.iface.t1.toUpperCase())],
      ['存在しない uuid の interfaceId', ifq('00000000-0000-4000-8000-000000000000')],
      ['subnet が空文字', 'subnet='],
      ['subnet に改行', 'subnet=s%0A1'],
      ['subnet にタブ', 'subnet=s%091'],
      ['subnet が51文字', `subnet=${'s'.repeat(51)}`],
      ['subnet が絵文字51個', `subnet=${encodeURIComponent(emoji.repeat(51))}`],
      ['subnet が前の空白1つ＋50文字（空白も数える）', `subnet=%20${'s'.repeat(50)}`],
      ['subnet を2回', 'subnet=s1&subnet=s2'],
    ];
    // 1つ目の誤りで止めず、どの組が違うかを全部出す（1つでも違えばこのテストは失敗）
    for (const [label, query] of bad) {
      const res = await call(app(), `/api/v1/search?${query}`, { cookie });
      expect.soft(res.status, label).toBe(400);
      if (res.status === 400) await expectError(res, 400, 'VALIDATION_ERROR');
    }
  });

  it('S2-1: 次は 200 — q がちょうど50文字、前後に空白のある50文字、絵文字50個、interfaceId がちょうど10個、subnet がちょうど50文字・絵文字50個・前の空白1つ＋49文字（S2-1-12）', async () => {
    const cookie = await login(app(), g.id.A);
    const ok: [string, string][] = [
      ['q がちょうど50文字', q('あ'.repeat(50))],
      ['前後に空白のある50文字', q(`  ${'あ'.repeat(50)}${String.fromCodePoint(0x3000)}`)],
      ['絵文字50個', q(emoji.repeat(50))],
      ['interfaceId がちょうど10個', ifq(...existing(10))],
      ['subnet がちょうど50文字', `subnet=${'s'.repeat(50)}`],
      ['subnet が絵文字50個', `subnet=${encodeURIComponent(emoji.repeat(50))}`],
      ['subnet が前の空白1つ＋49文字', `subnet=%20${'s'.repeat(49)}`],
    ];
    for (const [label, query] of ok) {
      const res = await call(app(), `/api/v1/search?${query}`, { cookie });
      expect(res.status, label).toBe(200);
    }
  });
});

describe('前後のタブ・改行と、名前のパーセントエンコーディング（S2-1-12）', () => {
  it('S2-1: 前後のタブ・改行は除かれて 200 — q=%09防災・q=防災%0A → q=防災 と同じ [E, F]、q=%09（除くと空）→ 条件なしと同じ（S2-1-12）', async () => {
    const bosai = await search('A', q('防災'));
    expect(peerLetters(bosai)).toEqual(['E', 'F']);
    const lead = await search('A', `q=%09${encodeURIComponent('防災')}`);
    expect(peerLetters(lead)).toEqual(['E', 'F']);
    expect(lead).toEqual(bosai);
    const trail = await search('A', `q=${encodeURIComponent('防災')}%0A`);
    expect(peerLetters(trail)).toEqual(['E', 'F']);
    expect(trail).toEqual(bosai);
    const tabOnly = await search('A', 'q=%09');
    expect(peerLetters(tabOnly)).toEqual(ALL_FROM_A);
    expect(tabOnly).toEqual(await search('A'));
  });

  it('S2-1: 名前をパーセントエンコーディングで書いても読む — %71=防災（q）→ [E, F]。%71 と q を並べると q を2回と同じく 400（S2-1-12）', async () => {
    const res = await search('A', `%71=${encodeURIComponent('防災')}`);
    expect(peerLetters(res)).toEqual(['E', 'F']);
    expect(res).toEqual(await search('A', q('防災')));
    const cookie = await login(app(), g.id.A);
    const twice = await call(app(), `/api/v1/search?%71=${encodeURIComponent('防災')}&${q('訓練')}`, { cookie });
    await expectError(twice, 400, 'VALIDATION_ERROR');
  });
});

describe('ログイン・DB・メソッド（S2-1-13）', () => {
  it('S2-1: Cookie なし → 401 UNAUTHENTICATED（interfaceId=abc を付けても 401。入力の検証より先）（S2-1-13）', async () => {
    await expectError(await call(app(), '/api/v1/search'), 401, 'UNAUTHENTICATED');
    await expectError(await call(app(), '/api/v1/search?interfaceId=abc'), 401, 'UNAUTHENTICATED');
  });

  it('S2-1: 正しい Cookie で DB 接続エラーの状態 → 503 DB_UNAVAILABLE（S2-1-13）', async () => {
    const cookie = await login(app(), g.id.A);
    for (const allow of [0, 1]) {
      const guarded = guardedDb(testDb.pool, allow);
      await expectError(await call(makeApp({ db: guarded.db }), '/api/v1/search', { cookie }), 503, 'DB_UNAVAILABLE');
    }
  });

  it('S2-1: POST /api/v1/search → 404 NOT_FOUND（定義していないメソッド。Cookie の有無にかかわらず）（S2-1-13）', async () => {
    await expectError(await call(app(), '/api/v1/search', { method: 'POST' }), 404, 'NOT_FOUND');
    const cookie = await login(app(), g.id.A);
    await expectError(await call(app(), '/api/v1/search', { method: 'POST', cookie }), 404, 'NOT_FOUND');
  });
});

describe('知らないクエリ・書き込まない（S2-1-14）', () => {
  it('S2-1: tags=t1&page=2&depth=9 → 条件なしと同じ。探しても表の行・状態が変わらない（S2-1-14）', async () => {
    await insertGraphG4g(testDb.pool, g);
    const before = await stateSnapshotS3(testDb.pool);
    const plain = await search('A');
    const unknown = await search('A', 'tags=t1&page=2&depth=9');
    expect(unknown).toEqual(plain);
    await search('A', `${q('防災')}&subnet=s1`);
    await search('F', ifq(g.iface.t1));
    expect(await stateSnapshotS3(testDb.pool)).toEqual(before);
  });

  it('S2-1: 正しく戻せる知らない名前・値は無視 — %74ags=t1&page=%32&depth（名前・値をエンコード、= の無い部分）→ 条件なしと同じ（S2-1-14）', async () => {
    const plain = await search('A');
    expect(await search('A', '%74ags=t1&page=%32&depth')).toEqual(plain);
  });
});
