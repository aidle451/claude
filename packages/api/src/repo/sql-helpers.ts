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

/**
 * ピア id の多さ（degree。全体での数。network.md §3）: ピアどうしのつながりの数と、ピアグループとの接続の数の合計（Sprint 3。ADR 0010）。
 * ピアグループのメンバーであることは数えない
 */
export function degreeOf(id: SQL): SQL {
  return sql`((SELECT count(*) FROM connections c WHERE c.peer_a = ${id}) + (SELECT count(*) FROM connections c WHERE c.peer_b = ${id})
    + (SELECT count(*) FROM peer_group_connections pgc WHERE pgc.peer_id = ${id}))::int`;
}

/**
 * ピアグループ id の多さ（network.md §3 の末尾）: ピアとの接続の数と、ほかのピアグループとの接続の数の合計（全体での数）。
 * メンバーの人数は数えない
 */
export function groupDegreeOf(id: SQL): SQL {
  return sql`((SELECT count(*) FROM peer_group_connections pgc WHERE pgc.group_id = ${id})
    + (SELECT count(*) FROM group_group_connections ggc WHERE ggc.group_a = ${id})
    + (SELECT count(*) FROM group_group_connections ggc WHERE ggc.group_b = ${id}))::int`;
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

/**
 * timestamptz を ISO 8601 の UTC（`Date.prototype.toISOString()` と同じ、ミリ秒まで・Z で終わる形）の文字列にする。
 * drizzle の node-postgres は execute の日時を Date ではなく PostgreSQL の表記の文字列で返すため、形を SQL でそろえる
 */
export function isoUtc(column: SQL): SQL {
  return sql`to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
}

/** ピアの要約を作る時に使う peers の別名。問い合わせに書いた固定の別名だけを型で受ける（入力由来の値を渡せないように） */
export type PeerAlias = 'pf' | 'pt' | 'c' | 'a' | 'p' | 'rb';

/**
 * ピアの要約（openapi の PeerSummary: id・name・affiliation・subnet）の JSON を作る列。
 * 項目が増えた時に API ごとに形が食い違わないよう、要約を作る問い合わせはすべてここを使う（コードレビュー C1 提案）。
 * 別名は sql.identifier で引用符付きの識別子として渡し、文字列を SQL に埋め込まない
 */
export function peerSummaryJson(alias: PeerAlias): SQL {
  const p = sql.identifier(alias);
  return sql`json_build_object('id', ${p}.id::text, 'name', ${p}.name, 'affiliation', ${p}.affiliation, 'subnet', ${p}.subnet)`;
}

/**
 * 返事待ちの申請を自分（me）から見た向きで読む列（openapi の PendingRequestToMe・PendingGroupRequestToMe に共通の
 * id・direction・message・createdAt）。向き（me が申請した人なら outgoing）を作る式を1か所にするため（T7-8-03）、
 * ピアどうしの申請（詳細・探す）とグループの接続の申請（探す）の読み出しはすべてここを使う。
 * 申請の表は別名 r で FROM に置くこと（どちらの申請の表も from_peer_id・id・message・created_at を持つ）
 */
export function pendingRequestColumns(me: string): SQL {
  return sql`r.id::text AS id, CASE WHEN r.from_peer_id = ${me} THEN 'outgoing' ELSE 'incoming' END AS direction,
      r.message, ${isoUtc(sql`r.created_at`)} AS "createdAt"`;
}
