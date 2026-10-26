// テスト用の小さなグラフ G（docs/sprints/sprint-1.md「API テスト用の小さなグラフ（G）」）
// 開発 DB のシードに依存せず、scb_test にこのグラフだけを入れて API を確かめる
//
// | ピア | タグ       | つながり | A からの hop | degree |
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

const TAGS = [
  { name: 't1', category: 'thought' },
  { name: 't2', category: 'thought' },
  { name: 't3', category: 'skill' },
  { name: 't4', category: 'activity' },
] as const;

const PEER_TAGS: Record<GName, string[]> = {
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

export type GraphG = {
  /** 名前 → 小文字の uuid */
  id: Record<GName, string>;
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

  const tagId = new Map<string, string>();
  for (const t of TAGS) {
    const res = await pool.query<{ id: string }>(
      'INSERT INTO tags (category, name) VALUES ($1, $2) RETURNING id::text AS id',
      [t.category, t.name],
    );
    tagId.set(t.name, res.rows[0]!.id);
  }
  for (const name of G_NAMES) {
    for (const t of PEER_TAGS[name]) {
      await pool.query('INSERT INTO peer_tags (peer_id, tag_id) VALUES ($1, $2)', [id[name], tagId.get(t)]);
    }
  }

  for (const [x, y] of CONNECTIONS) {
    await connect(pool, id[x], id[y]);
  }

  // 申請はつながりの計算に使わない（network.md 冒頭）。A とつながっている B・C は使わない
  await pool.query(
    "INSERT INTO connection_requests (from_peer_id, to_peer_id, status) VALUES ($1, $2, 'pending')",
    [id.X, id.A],
  );
  await pool.query(
    "INSERT INTO connection_requests (from_peer_id, to_peer_id, status, responded_at) VALUES ($1, $2, 'declined', now())",
    [id.E, id.A],
  );
  await pool.query(
    "INSERT INTO connection_requests (from_peer_id, to_peer_id, status) VALUES ($1, $2, 'pending')",
    [id.A, id.D],
  );

  return { id, summary };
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
