// 問い合わせで共通に使う SQL の部品
import { sql, type SQL } from 'drizzle-orm';
import { LOWER_UUID } from '../uuid';

/**
 * uuid の配列を1つの引数として渡す。drizzle の sql テンプレートは配列を「$1, $2, …」に展開するため、
 * PostgreSQL の配列の文字列（{a,b}）にして uuid[] に変換する。
 * 中身は DB から読んだ・検証済みの小文字の uuid だけ。`,` や `}` を含む値で配列の要素を増やせないよう、
 * 呼び出し側の約束に頼らずここで形を確かめ、外れたらプログラムの誤りとして例外にする（コードレビュー C1）
 */
export function uuidArray(ids: readonly string[]): SQL {
  if (!ids.every((id) => LOWER_UUID.test(id))) {
    throw new Error('uuidArray に小文字の uuid でない値が渡されました');
  }
  return sql`${`{${ids.join(',')}}`}::uuid[]`;
}

/** ピア x と直接つながっている人の id（connections を両向きにたどる。両向きともインデックスで引ける） */
export function neighborsOf(x: SQL): SQL {
  return sql`(SELECT c.peer_b FROM connections c WHERE c.peer_a = ${x} UNION ALL SELECT c.peer_a FROM connections c WHERE c.peer_b = ${x})`;
}

/** ピア id の直接のつながりの数（degree。全体での数。network.md §3） */
export function degreeOf(id: SQL): SQL {
  return sql`((SELECT count(*) FROM connections c WHERE c.peer_a = ${id}) + (SELECT count(*) FROM connections c WHERE c.peer_b = ${id}))::int`;
}

/**
 * 起点から maxHop までの最短ホップ数を求める再帰 CTE（network.md §2）。reach(id, hop) を定義する。
 * UNION で同じ (ピア, hop) の行を作らず、最後にピアごとの最小値を取る。起点が存在しなければ reach は空になる
 */
export function reachCte(start: string, maxHop: number): SQL {
  return sql`WITH RECURSIVE walk(id, hop) AS (
      SELECT p.id, 0 FROM peers p WHERE p.id = ${start}
      UNION
      SELECT n.id, w.hop + 1 FROM walk w
      CROSS JOIN LATERAL (
        SELECT c.peer_b AS id FROM connections c WHERE c.peer_a = w.id
        UNION ALL
        SELECT c.peer_a FROM connections c WHERE c.peer_b = w.id
      ) n
      WHERE w.hop < ${maxHop}
    ),
    reach AS (SELECT id, min(hop)::int AS hop FROM walk GROUP BY id)`;
}
