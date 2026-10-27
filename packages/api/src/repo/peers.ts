// ピアの読み出し（一覧・要約・プロフィール・未処理の申請数・未読のお知らせの数）
// 並び順は DB の照合順序に依存させないよう COLLATE "C"（UTF-8 のバイト順＝コードポイント順）で決める（network.md §8）
import type { PeerSummary } from '@scb/shared';
import { sql } from 'drizzle-orm';
import type { DbAccess } from './guard';
import { degreeOf } from './sql-helpers';

/** プロフィールと degree（GET /peers/{id} のうち relationToMe とインターフェース以外） */
export type PeerProfile = PeerSummary & { area: string; bio: string; degree: number };

export async function listPeers(access: DbAccess): Promise<PeerSummary[]> {
  const res = await access.use().execute<PeerSummary>(sql`
    SELECT p.id::text AS id, p.name, p.affiliation, p.subnet
    FROM peers p
    ORDER BY p.subnet COLLATE "C", p.name COLLATE "C", p.id::text COLLATE "C"`);
  return res.rows;
}

/** ピアの要約。いなければ undefined（ログインの確認とログインで使う。問い合わせは1回） */
export async function findPeerSummary(access: DbAccess, id: string): Promise<PeerSummary | undefined> {
  const res = await access.use().execute<PeerSummary>(sql`
    SELECT p.id::text AS id, p.name, p.affiliation, p.subnet FROM peers p WHERE p.id = ${id}`);
  return res.rows[0];
}

/** 自分宛で pending の申請の件数（自分が送った申請、pending 以外は数えない） */
export async function pendingInboxCount(access: DbAccess, id: string): Promise<number> {
  const res = await access.use().execute<{ count: number }>(sql`
    SELECT count(*)::int AS count FROM connection_requests r
    WHERE r.to_peer_id = ${id} AND r.status = 'pending'`);
  return res.rows[0]?.count ?? 0;
}

export async function findPeerProfile(access: DbAccess, id: string): Promise<PeerProfile | undefined> {
  const res = await access.use().execute<PeerProfile>(sql`
    SELECT p.id::text AS id, p.name, p.affiliation, p.area, p.bio, p.subnet, ${degreeOf(sql`p.id`)} AS degree
    FROM peers p WHERE p.id = ${id}`);
  return res.rows[0];
}

/** 自分宛の未読のお知らせの件数（GET /me・POST /session の unreadNotificationCount。GET /notifications の unreadCount と同じ数え方） */
export async function unreadNotificationCount(access: DbAccess, id: string): Promise<number> {
  const res = await access.use().execute<{ count: number }>(sql`
    SELECT count(*)::int AS count FROM notifications n
    WHERE n.recipient_peer_id = ${id} AND n.read_at IS NULL`);
  return res.rows[0]?.count ?? 0;
}
