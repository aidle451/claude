// ダミーデータの投入（data-model §4.4）
// 業務14テーブルを空にしてから入れ直すので、何度実行しても同じ状態になる。
// 接続・接続の申請・賛否（Sprint 3 の4テーブル）は入れない（デモはその場で申請する。data-model §4.2）
import { randomUUID } from 'node:crypto';
import type { Db } from './client';
import {
  connectionRequests,
  connections,
  groupInvitations,
  interfaces,
  notifications,
  peerGroupInterfaces,
  peerGroupMembers,
  peerGroups,
  peerInterfaces,
  peers,
} from './schema';
import { buildSeedData, type SeedData } from './seed-data';
import { truncateBusinessTables } from './truncate';

export type SeedSummary = {
  peers: number;
  interfaces: number;
  peerInterfaces: number;
  connections: number;
  pendingRequests: number;
  peerGroups: number;
  peerGroupMembers: number;
  groupInvitations: number;
  notifications: number;
};

const HOUR_MS = 60 * 60 * 1000;
/** 返事待ちの申請どうしの日時の間隔（誘いの1時間前より後に収まる） */
const REQUEST_STEP_MS = 10 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** 名前から id を引く。シードの参照切れはデータの誤りなので、すぐ分かるよう例外にする */
function lookup(map: Map<string, string>, name: string, what: string): string {
  const id = map.get(name);
  if (id === undefined) {
    throw new Error(`シードデータの${what}「${name}」が見つかりません`);
  }
  return id;
}

/** 名前で参照しているシードデータを、各テーブルに入れる行に変える（DB を使わない） */
function buildRows(data: SeedData, seededAt: number) {
  const peerIdByName = new Map(data.peers.map((p) => [p.name, p.id]));
  const interfaceIdByName = new Map(data.interfaces.map((t) => [t.name, t.id]));
  const groupByName = new Map(data.peerGroups.map((g) => [g.name, g]));
  const peerId = (name: string) => lookup(peerIdByName, name, 'ピア');
  const interfaceId = (name: string) => lookup(interfaceIdByName, name, 'インターフェース');

  const peerInterfaceRows = data.peers.flatMap((p) =>
    p.interfaces.map((name) => ({ peerId: p.id, interfaceId: interfaceId(name) })),
  );
  // 無向のつながりは peer_a < peer_b に並べ替えて保存する（id は小文字の正規形なので文字列比較で DB と同じ順になる）
  const connectionRows = data.connections.map(([x, y]) => {
    const [peerA, peerB] = [peerId(x), peerId(y)].sort();
    return { peerA: peerA!, peerB: peerB! };
  });
  // 申請の id・日時はここで決める（届いた申請のお知らせから同じ id・日時を参照するため。data-model §4.5）。
  // 日時は全グループの作成と誘いより後で、互いに異なる（お知らせの並び順を決まった順にするため）
  const requestRows = data.pendingRequests.map((r, i) => ({
    id: randomUUID(),
    fromPeerId: peerId(r.from),
    toPeerId: peerId(r.to),
    message: r.message,
    status: 'pending' as const,
    createdAt: new Date(seededAt - (data.pendingRequests.length - i) * REQUEST_STEP_MS),
  }));

  // 作った人はメンバーの先頭に置く約束（加わった日時を作成日時にそろえるため。data-model §2.9）。
  // 並びを変えた・書き漏らした時に、決まりに反するシードが黙って入らないよう、ここで止める
  for (const g of data.peerGroups) {
    if (g.members[0] !== g.createdBy) {
      throw new Error(
        `シードデータのピアグループ「${g.name}」の members の先頭が、作った人（${g.createdBy}）ではありません`,
      );
    }
  }

  // 日時（data-model §4.4）: グループは表の順に 4日前・3日前・2日前・1日前。お知らせの並びを決まった順にするため
  const count = data.peerGroups.length;
  const groupRows = data.peerGroups.map((g, i) => ({
    id: g.id,
    name: g.name,
    purpose: g.purpose,
    createdBy: peerId(g.createdBy),
    createdAt: new Date(seededAt - (count - i) * DAY_MS),
  }));
  const createdAtOf = new Map(groupRows.map((g) => [g.id, g.createdAt.getTime()]));
  const groupId = (name: string) => {
    const g = groupByName.get(name);
    if (g === undefined) {
      throw new Error(`シードデータのピアグループ「${name}」が見つかりません`);
    }
    return g.id;
  };
  const groupInterfaceRows = data.peerGroups.flatMap((g) =>
    g.interfaces.map((name) => ({ groupId: g.id, interfaceId: interfaceId(name) })),
  );
  // 作った人（先頭）はグループの作成と同じ時刻、ほかは表の順に1時間ずつ後に加わる
  const memberRows = data.peerGroups.flatMap((g) =>
    g.members.map((name, i) => ({
      groupId: g.id,
      peerId: peerId(name),
      joinedAt: new Date(createdAtOf.get(g.id)! + i * HOUR_MS),
    })),
  );
  // 作成のお知らせ: 作った人を除く全ピアへ。デモで新しいグループのお知らせが目立つよう、シードの分は既読にする
  const createdNoticeRows = data.peerGroups.flatMap((g) => {
    const createdAt = createdAtOf.get(g.id)!;
    const creator = peerId(g.createdBy);
    return data.peers
      .filter((p) => p.id !== creator)
      .map((p) => ({
        recipientPeerId: p.id,
        kind: 'group_created' as const,
        groupId: g.id,
        actorPeerId: creator,
        createdAt: new Date(createdAt),
        readAt: new Date(createdAt + HOUR_MS),
      }));
  });
  // 誘いは全グループの作成より後（シードを入れた時刻の1時間前）。辞退済みはその30分後に返事をした扱い
  const invitedAt = new Date(seededAt - HOUR_MS);
  const respondedAt = new Date(seededAt - HOUR_MS / 2);
  // 誘いの id はここで決める（お知らせから同じ id を参照するため。値は乱数でよい。data-model §4.4）
  const invitations = data.groupInvitations.map((i) => ({
    id: randomUUID(),
    status: i.status,
    groupId: groupId(i.group),
    fromPeerId: peerId(i.from),
    toPeerId: peerId(i.to),
  }));
  return {
    peerInterfaceRows,
    connectionRows,
    requestRows,
    groupRows,
    groupInterfaceRows,
    memberRows,
    createdNoticeRows,
    invitations,
    invitedAt,
    respondedAt,
  };
}

export async function seed(db: Db): Promise<SeedSummary> {
  const data = buildSeedData();
  const rows = buildRows(data, Date.now());

  // 途中で失敗したときに半端なデータを残さないよう、空にするところから1つのトランザクションで行う（T2-1-03）
  const notificationCount = await db.transaction(async (tx) => {
    await truncateBusinessTables(tx);
    await tx.insert(interfaces).values(data.interfaces);
    await tx.insert(peers).values(
      data.peers.map(({ id, name, affiliation, area, bio, subnet }) => ({
        id,
        name,
        affiliation,
        area,
        bio,
        subnet,
      })),
    );
    await tx.insert(peerInterfaces).values(rows.peerInterfaceRows);
    await tx.insert(connections).values(rows.connectionRows);
    await tx.insert(connectionRequests).values(rows.requestRows);
    await tx.insert(peerGroups).values(rows.groupRows);
    await tx.insert(peerGroupInterfaces).values(rows.groupInterfaceRows);
    await tx.insert(peerGroupMembers).values(rows.memberRows);

    const invitationRows = rows.invitations.map((i) => ({
      ...i,
      createdAt: rows.invitedAt,
      respondedAt: i.status === 'pending' ? null : rows.respondedAt,
    }));
    await tx.insert(groupInvitations).values(invitationRows);
    // お知らせの group・actor は誘いと同じ値から作る（data-model §2.11 の不変条件）
    const invitationNoticeRows = invitationRows.map((i) => ({
      recipientPeerId: i.toPeerId,
      kind: 'group_invitation' as const,
      groupId: i.groupId,
      actorPeerId: i.fromPeerId,
      invitationId: i.id,
      createdAt: rows.invitedAt,
      // 返事待ちは未読（デモの主役の未読1件）、返事済みは既読
      readAt: i.status === 'pending' ? null : rows.respondedAt,
    }));
    // 辞退済みの誘いは、誘った本人へ結果のお知らせ（既読。FB2-3-04）。日時は辞退した時刻
    const invitationResultRows = invitationRows
      .filter((i) => i.status !== 'pending')
      .map((i) => ({
        recipientPeerId: i.fromPeerId,
        kind: 'group_invitation_declined' as const,
        groupId: i.groupId,
        actorPeerId: i.toPeerId,
        invitationId: i.id,
        createdAt: rows.respondedAt,
        readAt: rows.respondedAt,
      }));
    // 返事待ちの申請は、受け手へ届いた申請のお知らせ（未読。返事をするまで既読にならない。data-model §4.3）
    const requestNoticeRows = rows.requestRows.map((r) => ({
      recipientPeerId: r.toPeerId,
      kind: 'connection_request' as const,
      actorPeerId: r.fromPeerId,
      connectionRequestId: r.id,
      createdAt: r.createdAt,
    }));
    const noticeRows = [
      ...rows.createdNoticeRows,
      ...invitationNoticeRows,
      ...invitationResultRows,
      ...requestNoticeRows,
    ];
    await tx.insert(notifications).values(noticeRows);
    return noticeRows.length;
  });

  return {
    peers: data.peers.length,
    interfaces: data.interfaces.length,
    peerInterfaces: rows.peerInterfaceRows.length,
    connections: rows.connectionRows.length,
    pendingRequests: rows.requestRows.length,
    peerGroups: rows.groupRows.length,
    peerGroupMembers: rows.memberRows.length,
    groupInvitations: rows.invitations.length,
    notifications: notificationCount,
  };
}
