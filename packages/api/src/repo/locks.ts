// 接続・申請の操作の行ロック（data-model §2.16、ADR 0010「ロック」）
// 両端の行（ピアなら peers、ピアグループなら peer_groups）を、表をまたいで id の文字列の小さい方から FOR NO KEY UPDATE で取る。
// 同じ2者の間の操作は順に処理され、どの操作も同じ順で取るのでデッドロックにならない。
// FOR UPDATE にしないのは、外部キーの確かめが参照先の行に取る FOR KEY SHARE と衝突させないため
// （お知らせを全員に入れている途中のピアグループの作成などと、互いに待ち合わないように）
import { sql } from 'drizzle-orm';
import type { Executor } from './executor';

export type EndRow = { table: 'peers' | 'peer_groups'; id: string };

async function lockOne(q: Executor, end: EndRow): Promise<boolean> {
  const res =
    end.table === 'peers'
      ? await q.execute(sql`SELECT 1 FROM peers p WHERE p.id = ${end.id} FOR NO KEY UPDATE`)
      : await q.execute(sql`SELECT 1 FROM peer_groups g WHERE g.id = ${end.id} FOR NO KEY UPDATE`);
  return res.rows.length > 0;
}

/**
 * 両端の行を id の文字列の小さい方からロックし、存在した行の id の集合を返す（無い行はロックできないので含まれない）。
 * 同じ id を2回渡しても1回だけ取る（同じグループどうしの申請など）
 */
export async function lockEnds(q: Executor, ends: readonly EndRow[]): Promise<Set<string>> {
  const unique = [...new Map(ends.map((e) => [e.id, e])).values()].sort((x, y) =>
    x.id < y.id ? -1 : x.id > y.id ? 1 : 0,
  );
  const found = new Set<string>();
  for (const end of unique) {
    if (await lockOne(q, end)) {
      found.add(end.id);
    }
  }
  return found;
}
