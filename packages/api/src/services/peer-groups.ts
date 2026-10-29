// ピアグループの作成と詳細（POST /peer-groups・GET /peer-groups/{id}。ADR 0009、docs/design/network.md §10.3）
import { ERROR_CODE, type PeerGroupDetail } from '@scb/shared';
import { sql } from 'drizzle-orm';
import { groupNameKey } from '../db/schema';
import type { CreatePeerGroupInput } from '../domain/peer-group-input';
import { similarity } from '../domain/similarity';
import { isUniqueViolation } from '../error-chain';
import { AppError } from '../errors';
import type { Executor } from '../repo/executor';
import { pendingGroupRequestsOf } from '../repo/group-requests';
import type { DbAccess } from '../repo/guard';
import { countExistingInterfaces, groupByOwner, interfacesOfGroups, interfacesOfPeers } from '../repo/interfaces';
import { findPeerGroup, isPeerGroupConnected, membersOf, pendingInvitationsOf } from '../repo/peer-groups';
import { uuidArray } from '../repo/sql-helpers';

/** 名前の一意のインデックス（data-model §2.7）。同時の作成で後から insert した側の最後の守り */
const NAME_UNIQUE = 'peer_groups_name_key_uq';

/**
 * 詳細を読む。いなければ undefined。
 * memberCount は読んだ members の件数から作る（別に数えると、間に承認が確定した時に食い違うため。network.md §10.3）。
 * 返事待ちの誘いはメンバーにだけ見せる（FB2-2）。接続の申請は誰が見ても同じ（votes だけが見る人で変わる。network.md §11.4）
 */
async function readDetail(q: Executor, meId: string, groupId: string): Promise<PeerGroupDetail | undefined> {
  const group = await findPeerGroup(q, groupId);
  if (group === undefined) {
    return undefined;
  }
  const members = await membersOf(q, groupId);
  const groupInterfaces = groupByOwner(await interfacesOfGroups(q, [groupId])).get(groupId);
  const mine = groupByOwner(await interfacesOfPeers(q, [meId])).get(meId);
  const isMember = members.some((m) => m.id === meId);
  return {
    id: group.id,
    name: group.name,
    purpose: group.purpose,
    interfaces: groupInterfaces.interfaces,
    createdBy: group.createdBy,
    createdAt: group.createdAt,
    memberCount: members.length,
    members,
    pendingInvitations: isMember ? await pendingInvitationsOf(q, groupId) : [],
    connectionRequests: await pendingGroupRequestsOf(q, meId, groupId),
    relationToMe: {
      isMember,
      // メンバーかどうかに関係なく計算する（§10.3）
      similarity: similarity(mine.ids, groupInterfaces.ids),
      connected: await isPeerGroupConnected(q, meId, groupId),
    },
  };
}

export async function buildPeerGroupDetail(access: DbAccess, meId: string, groupId: string): Promise<PeerGroupDetail> {
  const detail = await readDetail(access.use(), meId, groupId);
  if (detail === undefined) {
    throw new AppError(404, ERROR_CODE.PEER_GROUP_NOT_FOUND);
  }
  return detail;
}

/**
 * ピアグループを作る。1つのトランザクションで、グループ・インターフェース・作った人のメンバー登録・
 * 作った人を除く全ピアへの「新しいピアグループ」のお知らせを作り、途中で失敗したら何も残さない（PG-2-07）。
 * 同じ名前（比べ方は data-model §2.7）のグループがあれば 409（FB2-1。入力の検証の後に確かめる）
 */
export async function createPeerGroup(
  access: DbAccess,
  meId: string,
  input: CreatePeerGroupInput,
): Promise<PeerGroupDetail> {
  try {
    return await insertPeerGroup(access, meId, input);
  } catch (err) {
    // 確かめの後に、別の要求が同じ名前で先に作った場合（ほぼ同時の作成）
    if (isUniqueViolation(err, NAME_UNIQUE)) {
      throw new AppError(409, ERROR_CODE.PEER_GROUP_NAME_TAKEN);
    }
    throw err;
  }
}

async function insertPeerGroup(access: DbAccess, meId: string, input: CreatePeerGroupInput): Promise<PeerGroupDetail> {
  return access.use().transaction(async (tx) => {
    // インターフェースは既存のものから選ぶ（新しく作れない。ADR 0009 のユーザー決定）。無い id を含めば 400
    if ((await countExistingInterfaces(tx, input.interfaceIds)) !== input.interfaceIds.length) {
      throw new AppError(400, ERROR_CODE.VALIDATION_ERROR);
    }
    // 比べ方は一意のインデックスと同じ式（アプリ側に別の比べ方を持たない）
    const taken = await tx.execute(sql`
      SELECT 1 FROM peer_groups g WHERE ${groupNameKey(sql`g.name`)} = ${groupNameKey(sql`${input.name}`)}`);
    if (taken.rows.length > 0) {
      throw new AppError(409, ERROR_CODE.PEER_GROUP_NAME_TAKEN);
    }
    const inserted = await tx.execute<{ id: string }>(sql`
      INSERT INTO peer_groups (name, purpose, created_by) VALUES (${input.name}, ${input.purpose}, ${meId})
      RETURNING id::text AS id`);
    const groupId = inserted.rows[0]!.id;
    // 作った人の加わった日時・お知らせの日時は、グループの作成日時と同じ値にする（data-model §2.9）
    await tx.execute(sql`
      INSERT INTO peer_group_members (group_id, peer_id, joined_at)
      SELECT g.id, g.created_by, g.created_at FROM peer_groups g WHERE g.id = ${groupId}`);
    await tx.execute(sql`
      INSERT INTO peer_group_interfaces (group_id, interface_id)
      SELECT ${groupId}::uuid, unnest(${uuidArray(input.interfaceIds)})`);
    // 「利用者全員へ」は、その時点の全ピア（作った人を除く）に1行ずつ（data-model §2.11）
    await tx.execute(sql`
      INSERT INTO notifications (recipient_peer_id, kind, group_id, actor_peer_id, created_at)
      SELECT p.id, 'group_created', g.id, g.created_by, g.created_at
      FROM peer_groups g CROSS JOIN peers p
      WHERE g.id = ${groupId} AND p.id <> g.created_by`);
    // 応答は同じトランザクションで読み、GET /peer-groups/{id} と同じ形にする
    const detail = await readDetail(tx, meId, groupId);
    if (detail === undefined) {
      throw new Error('作ったピアグループを読み出せませんでした');
    }
    return detail;
  });
}
