// テスト用の小さなグラフ G（docs/sprints/sprint-1.md「API テスト用の小さなグラフ（G）」）
// 開発 DB のシードに依存せず、scb_test にこのグラフだけを入れて API を確かめる
//
// | ピア | インターフェース | つながり | A からの hop | degree |
// | A    | t1,t2,t3   | B, C     | 0            | 2      |
// | B    | t1,t2      | A, C, D  | 1            | 3      |
// | C    | t4         | A, B, D  | 1            | 3      |
// | D    | t1,t2,t3   | B, C, E  | 2            | 3      |
// | E    | （なし）   | D, F     | 3            | 2      |
// | F    | （なし）   | E        | 4（null）    | 1      |
// | X    | t1         | （なし） | 届かない     | 0      |
//
// 名前は文字コード順で A < B < C < D < E < F < X。subnet は D・E・F・X が s1、A・B・C が s2
// id は固定で、文字列順は name と逆（X < F < E < D < C < B < A。G_IDS）
// 申請: X→A pending、E→A declined（responded_at あり）、A→D pending
import type pg from 'pg';

export const G_NAMES = ['A', 'B', 'C', 'D', 'E', 'F', 'X'] as const;
export type GName = (typeof G_NAMES)[number];

/** G の subnet。D・E・F・X が小さい方、A・B・C が大きい方 */
const SUBNET: Record<GName, string> = { A: 's2', B: 's2', C: 's2', D: 's1', E: 's1', F: 's1', X: 's1' };

/**
 * G の固定の id（小文字の uuid）。
 * - id の文字列順を name の文字コード順と逆にする（A が最も大きく、X が最も小さい）。
 *   name で並べる所を id で並べる誤り（またはその逆）を、毎回確実に見分けるため
 * - どの id にも a〜f の文字を含める（toUpperCase() で値が変わり、大文字の id のテストが素通りにならないように）
 */
export const G_IDS: Record<GName, string> = {
  A: 'faaaaaaa-0000-4000-8000-00000000000a',
  B: 'ebbbbbbb-0000-4000-8000-00000000000b',
  C: 'dccccccc-0000-4000-8000-00000000000c',
  D: 'cddddddd-0000-4000-8000-00000000000d',
  E: 'beeeeeee-0000-4000-8000-00000000000e',
  F: 'afffffff-0000-4000-8000-00000000000f',
  X: '9aaaaaaa-0000-4000-8000-000000000009',
};

const INTERFACES = [
  { name: 't1', category: 'thought' },
  { name: 't2', category: 'thought' },
  { name: 't3', category: 'skill' },
  { name: 't4', category: 'activity' },
] as const;

const PEER_INTERFACES: Record<GName, string[]> = {
  A: ['t1', 't2', 't3'],
  B: ['t1', 't2'],
  C: ['t4'],
  D: ['t1', 't2', 't3'],
  E: [],
  F: [],
  X: ['t1'],
};

const CONNECTIONS: [GName, GName][] = [
  ['A', 'B'],
  ['A', 'C'],
  ['B', 'C'],
  ['B', 'D'],
  ['C', 'D'],
  ['D', 'E'],
  ['E', 'F'],
];

export type PeerSummaryRow = { id: string; name: string; affiliation: string; subnet: string };

export type IName = 't1' | 't2' | 't3' | 't4';

export type GraphG = {
  /** 名前 → 小文字の uuid */
  id: Record<GName, string>;
  /** インターフェース t1〜t4 の名前 → 小文字の uuid（Sprint 2。ADR 0008 で改名） */
  iface: Record<IName, string>;
  /** 名前 → PeerSummary（id・name・affiliation・subnet の4項目） */
  summary: Record<GName, PeerSummaryRow>;
};

/** G のピアの所属（PeerSummary の確認用） */
export function affiliationOf(name: GName): string {
  return `所属${name}`;
}

/** ピアを1人入れて小文字の id を返す。id を渡さなければ DB の既定値（乱数の uuid） */
export async function insertPeer(
  pool: pg.Pool,
  p: { id?: string; name: string; subnet: string; affiliation?: string; area?: string; bio?: string },
): Promise<string> {
  const values = [p.name, p.affiliation ?? '', p.area ?? '', p.bio ?? '', p.subnet];
  const res =
    p.id === undefined
      ? await pool.query<{ id: string }>(
          'INSERT INTO peers (name, affiliation, area, bio, subnet) VALUES ($1, $2, $3, $4, $5) RETURNING id::text AS id',
          values,
        )
      : await pool.query<{ id: string }>(
          'INSERT INTO peers (id, name, affiliation, area, bio, subnet) VALUES ($6, $1, $2, $3, $4, $5) RETURNING id::text AS id',
          [...values, p.id],
        );
  return res.rows[0]!.id.toLowerCase();
}

/** 無向のつながりを peer_a < peer_b の正規形で入れる（data-model §2.5） */
export async function connect(pool: pg.Pool, x: string, y: string): Promise<void> {
  const [a, b] = [x, y].sort();
  await pool.query('INSERT INTO connections (peer_a, peer_b) VALUES ($1, $2)', [a, b]);
}

/** scb_test に G を入れる。呼ぶ前に業務テーブルを空にしておくこと */
export async function insertGraphG(pool: pg.Pool): Promise<GraphG> {
  const id = {} as Record<GName, string>;
  const summary = {} as Record<GName, PeerSummaryRow>;
  for (const name of G_NAMES) {
    id[name] = await insertPeer(pool, {
      id: G_IDS[name],
      name,
      subnet: SUBNET[name],
      affiliation: affiliationOf(name),
      area: `地域${name}`,
      bio: `自己紹介${name}`,
    });
    summary[name] = { id: id[name], name, affiliation: affiliationOf(name), subnet: SUBNET[name] };
  }

  const iface = {} as Record<IName, string>;
  for (const t of INTERFACES) {
    const res = await pool.query<{ id: string }>(
      'INSERT INTO interfaces (category, name) VALUES ($1, $2) RETURNING id::text AS id',
      [t.category, t.name],
    );
    iface[t.name] = res.rows[0]!.id.toLowerCase();
  }
  for (const name of G_NAMES) {
    for (const t of PEER_INTERFACES[name]) {
      await pool.query('INSERT INTO peer_interfaces (peer_id, interface_id) VALUES ($1, $2)', [
        id[name],
        iface[t as IName],
      ]);
    }
  }

  for (const [x, y] of CONNECTIONS) {
    await connect(pool, id[x], id[y]);
  }

  // 申請はつながりの計算に使わない（network.md 冒頭）。A とつながっている B・C は使わない
  await pool.query("INSERT INTO connection_requests (from_peer_id, to_peer_id, status) VALUES ($1, $2, 'pending')", [
    id.X,
    id.A,
  ]);
  await pool.query(
    "INSERT INTO connection_requests (from_peer_id, to_peer_id, status, responded_at) VALUES ($1, $2, 'declined', now())",
    [id.E, id.A],
  );
  await pool.query("INSERT INTO connection_requests (from_peer_id, to_peer_id, status) VALUES ($1, $2, 'pending')", [
    id.A,
    id.D,
  ]);

  return { id, iface, summary };
}

/** G の似ている度（期待値。docs/sprints/sprint-1.md） */
export const G_SIMILARITY = {
  AB: 2 / 3,
  AC: 0,
  BC: 0,
  BD: 2 / 3,
  CD: 0,
  DE: 0,
  EF: 0,
  AD: 1,
  AE: 0,
  AX: 1 / 3,
} as const;

// ---- G+（Sprint 2。docs/sprints/sprint-2.md「API テスト用の小さなグラフ（G と G+）」）----
//
// | グループ | id（固定）                              | 作った人 | メンバー（加わった順） | インターフェース |
// | P        | c3000000-0000-4000-8000-00000000000c    | A        | A, B                   | t1, t3           |
// | Q        | b2000000-0000-4000-8000-00000000000b    | D        | D, F, E                | t4               |
// | R        | a1000000-0000-4000-8000-00000000000a    | X        | X                      | t2               |
//
// name の文字コード順は P < Q < R、id の文字列順は R < Q < P（逆）。並べ方の取り違えを必ず見つけるため。
// id は a〜f を含み、大文字にすると文字が変わる（PG-5-04 の大文字の id の確かめのため）。
// Q のメンバーは name の順（D, E, F）と違う順（D, F, E）に加わる。joined_at はこの順に1分ずつ後。
// API を通さず DB に直接入れる。お知らせ・誘いは入れない（必要なテストは API で作る）

export const GP_NAMES = ['P', 'Q', 'R'] as const;
export type GPName = (typeof GP_NAMES)[number];

export const GP_IDS: Record<GPName, string> = {
  P: 'c3000000-0000-4000-8000-00000000000c',
  Q: 'b2000000-0000-4000-8000-00000000000b',
  R: 'a1000000-0000-4000-8000-00000000000a',
};

const GP_DEF: Record<GPName, { creator: GName; members: GName[]; interfaces: IName[] }> = {
  P: { creator: 'A', members: ['A', 'B'], interfaces: ['t1', 't3'] },
  Q: { creator: 'D', members: ['D', 'F', 'E'], interfaces: ['t4'] },
  R: { creator: 'X', members: ['X'], interfaces: ['t2'] },
};

/** G+ のグループの作った日時（P → Q → R の順に1時間ずつ後）。メンバーの joined_at はここから1分ずつ後 */
const GP_CREATED_AT: Record<GPName, string> = {
  P: '2026-01-01T00:00:00.000Z',
  Q: '2026-01-01T01:00:00.000Z',
  R: '2026-01-01T02:00:00.000Z',
};

/** G+ の似ている度（グループのインターフェースとピアのインターフェース。sprint-2.md の G+ の表の下） */
export const GP_SIMILARITY = {
  PA: 2 / 3,
  PB: 1 / 3,
  PC: 0,
  PD: 2 / 3,
  QD: 0,
  QE: 0,
  QF: 0,
  RX: 0,
} as const;

/** G のピアの PeerSummary の形（id・name・affiliation・subnet）の期待値 */
export function summariesOf(g: GraphG, names: readonly GName[]): PeerSummaryRow[] {
  return names.map((n) => g.summary[n]);
}

/** ピアグループを1つ DB に直接入れる（作った人がメンバー。joined_at は members の順に1分ずつ後） */
export async function insertGroup(
  pool: pg.Pool,
  p: {
    id?: string;
    name: string;
    purpose?: string;
    createdBy: string;
    createdAt?: string;
    /** 加わった順。先頭が作った人 */
    members: string[];
    /** 各メンバーの joined_at（省略時は createdAt から1分ずつ後） */
    joinedAt?: string[];
    interfaceIds: string[];
  },
): Promise<string> {
  const createdAt = p.createdAt ?? '2026-01-01T00:00:00.000Z';
  const values = [p.name, p.purpose ?? `${p.name}の目的`, p.createdBy, createdAt];
  const res =
    p.id === undefined
      ? await pool.query<{ id: string }>(
          'INSERT INTO peer_groups (name, purpose, created_by, created_at) VALUES ($1, $2, $3, $4) RETURNING id::text AS id',
          values,
        )
      : await pool.query<{ id: string }>(
          'INSERT INTO peer_groups (id, name, purpose, created_by, created_at) VALUES ($5, $1, $2, $3, $4) RETURNING id::text AS id',
          [...values, p.id],
        );
  const groupId = res.rows[0]!.id.toLowerCase();
  const base = Date.parse(createdAt);
  for (const [i, peerId] of p.members.entries()) {
    const joined = p.joinedAt?.[i] ?? new Date(base + i * 60_000).toISOString();
    await pool.query('INSERT INTO peer_group_members (group_id, peer_id, joined_at) VALUES ($1, $2, $3)', [
      groupId,
      peerId,
      joined,
    ]);
  }
  for (const iid of p.interfaceIds) {
    await pool.query('INSERT INTO peer_group_interfaces (group_id, interface_id) VALUES ($1, $2)', [groupId, iid]);
  }
  return groupId;
}

/** G に P・Q・R を足して G+ にする。呼ぶ前に insertGraphG を済ませること */
export async function insertGraphGPlus(pool: pg.Pool, g: GraphG): Promise<Record<GPName, string>> {
  const out = {} as Record<GPName, string>;
  for (const name of GP_NAMES) {
    const def = GP_DEF[name];
    out[name] = await insertGroup(pool, {
      id: GP_IDS[name],
      name,
      purpose: `${name}の目的`,
      createdBy: g.id[def.creator],
      createdAt: GP_CREATED_AT[name],
      members: def.members.map((m) => g.id[m]),
      interfaceIds: def.interfaces.map((t) => g.iface[t]),
    });
  }
  return out;
}

/** インターフェースを足す（t5〜t11 など。PG-2-03・PG-2-04 (5)）。小文字の uuid を名前の順に返す */
export async function insertInterfaces(
  pool: pg.Pool,
  names: readonly string[],
  category: 'thought' | 'skill' | 'activity' = 'activity',
): Promise<string[]> {
  const ids: string[] = [];
  for (const name of names) {
    const res = await pool.query<{ id: string }>(
      'INSERT INTO interfaces (category, name) VALUES ($1, $2) RETURNING id::text AS id',
      [category, name],
    );
    ids.push(res.rows[0]!.id.toLowerCase());
  }
  return ids;
}

/** 業務テーブルの行数（Sprint 2 の新しいテーブル。「行が増えない」の確かめに使う） */
export async function countRows(
  pool: pg.Pool,
  tables: readonly string[] = [
    'peer_groups',
    'peer_group_members',
    'peer_group_interfaces',
    'group_invitations',
    'notifications',
  ],
): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const t of tables) {
    const res = await pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${t}`);
    out[t] = res.rows[0]!.n;
  }
  return out;
}
