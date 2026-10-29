// DB スキーマ（物理モデル）。正本は docs/design/data-model.md §2 で、食い違ったらそちらに合わせる
// 列挙値は PostgreSQL の enum 型ではなく text + CHECK にする（値追加のマイグレーションを軽くするため）
import { sql, type SQL } from 'drizzle-orm';
import { check, index, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

export const INTERFACE_CATEGORIES = ['thought', 'skill', 'activity'] as const;
export type InterfaceCategory = (typeof INTERFACE_CATEGORIES)[number];

export const REQUEST_STATUSES = ['pending', 'accepted', 'declined', 'cancelled'] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

/** ピアグループへの誘いの状態（取り消しは Sprint 2 では作らない。data-model §2.10） */
export const INVITATION_STATUSES = ['pending', 'accepted', 'declined'] as const;
export type InvitationStatus = (typeof INVITATION_STATUSES)[number];

/** お知らせの種類（data-model §2.11 の11種。Sprint 3 で9種を足した） */
export const NOTIFICATION_KINDS = [
  'group_created',
  'group_invitation',
  'group_invitation_accepted',
  'group_invitation_declined',
  'connection_request',
  'connection_request_accepted',
  'connection_request_declined',
  'group_request_proposed',
  'group_request_received',
  'group_request_accepted',
  'group_request_declined',
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

/** 種類ごとに値を持つ参照の列（data-model §2.11 の表。CHECK の式はここから組み立て、表と食い違わないようにする） */
export const INVITATION_NOTIFICATION_KINDS = [
  'group_invitation',
  'group_invitation_accepted',
  'group_invitation_declined',
] as const;
export const GROUP_NOTIFICATION_KINDS = ['group_created', ...INVITATION_NOTIFICATION_KINDS] as const;
export const CONNECTION_REQUEST_NOTIFICATION_KINDS = [
  'connection_request',
  'connection_request_accepted',
  'connection_request_declined',
] as const;
export const GROUP_REQUEST_NOTIFICATION_KINDS = [
  'group_request_proposed',
  'group_request_received',
  'group_request_accepted',
  'group_request_declined',
] as const;

/** 接続の申請の段階（＝賛否の側）と賛否の値（data-model §2.14・§2.15） */
export const GROUP_REQUEST_STAGES = ['from', 'to'] as const;
export type GroupRequestStage = (typeof GROUP_REQUEST_STAGES)[number];
export const VOTE_VALUES = ['approve', 'reject'] as const;
export type VoteValue = (typeof VOTE_VALUES)[number];

/** 値の一覧を CHECK の IN の中身（'a', 'b'）にする。渡すのはこのファイルの定数だけ（入力由来の値は渡さない） */
function inList(values: readonly string[]): SQL {
  return sql.raw(values.map((v) => `'${v}'`).join(', '));
}

/**
 * ピアグループの名前の比べ方（data-model §2.7。NFKC → 続いた半角空白を1つに → 小文字）。
 * 一意のインデックスと作成の前の確かめ（409）で同じ式を使い、比べ方を1か所にそろえる
 */
export function groupNameKey(name: SQL): SQL {
  return sql`lower(regexp_replace(normalize(${name}, NFKC), ' {2,}', ' ', 'g'))`;
}

export const peers = pgTable(
  'peers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    affiliation: text('affiliation').notNull().default(''),
    area: text('area').notNull().default(''),
    bio: text('bio').notNull().default(''),
    subnet: text('subnet').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('peers_name_not_empty', sql`${t.name} <> ''`),
    check('peers_subnet_not_empty', sql`${t.subnet} <> ''`),
    index('peers_subnet_idx').on(t.subnet),
  ],
);

// インターフェース（Sprint 1 までの旧名から改名。ADR 0008、data-model §2.2）。ピアもピアグループもこの表から持つ
export const interfaces = pgTable(
  'interfaces',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    category: text('category', { enum: INTERFACE_CATEGORIES }).notNull(),
    name: text('name').notNull(),
  },
  (t) => [
    check('interfaces_category_check', sql`${t.category} IN ('thought', 'skill', 'activity')`),
    check('interfaces_name_not_empty', sql`${t.name} <> ''`),
    unique('interfaces_category_name_unique').on(t.category, t.name),
  ],
);

// ピアのインターフェース（data-model §2.3）
export const peerInterfaces = pgTable(
  'peer_interfaces',
  {
    peerId: uuid('peer_id')
      .notNull()
      .references(() => peers.id, { onDelete: 'cascade' }),
    interfaceId: uuid('interface_id')
      .notNull()
      .references(() => interfaces.id, { onDelete: 'cascade' }),
  },
  (t) => [
    primaryKey({ columns: [t.peerId, t.interfaceId] }),
    index('peer_interfaces_interface_id_idx').on(t.interfaceId),
  ],
);

export const connectionRequests = pgTable(
  'connection_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    fromPeerId: uuid('from_peer_id')
      .notNull()
      .references(() => peers.id, { onDelete: 'cascade' }),
    toPeerId: uuid('to_peer_id')
      .notNull()
      .references(() => peers.id, { onDelete: 'cascade' }),
    message: text('message').notNull().default(''),
    status: text('status', { enum: REQUEST_STATUSES }).notNull().default('pending'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    respondedAt: timestamp('responded_at', { withTimezone: true }),
  },
  (t) => [
    check('connection_requests_status_check', sql`${t.status} IN ('pending', 'accepted', 'declined', 'cancelled')`),
    check('connection_requests_not_self', sql`${t.fromPeerId} <> ${t.toPeerId}`),
    // pending の間だけ応答日時が無い（状態と応答日時の整合）
    check('connection_requests_responded_at_check', sql`(${t.status} = 'pending') = (${t.respondedAt} IS NULL)`),
    // 2人の間の pending は向きを問わず最大1件（data-model §2.4）
    uniqueIndex('connection_requests_pending_uq')
      .on(sql`LEAST(${t.fromPeerId}, ${t.toPeerId})`, sql`GREATEST(${t.fromPeerId}, ${t.toPeerId})`)
      .where(sql`${t.status} = 'pending'`),
    index('connection_requests_to_status_idx').on(t.toPeerId, t.status),
    index('connection_requests_from_status_idx').on(t.fromPeerId, t.status),
  ],
);

export const connections = pgTable(
  'connections',
  {
    // 無向のつながり。常に peer_a < peer_b で保存する（自己ループも同時に禁止される）
    peerA: uuid('peer_a')
      .notNull()
      .references(() => peers.id, { onDelete: 'cascade' }),
    peerB: uuid('peer_b')
      .notNull()
      .references(() => peers.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.peerA, t.peerB] }),
    check('connections_order_check', sql`${t.peerA} < ${t.peerB}`),
    index('connections_peer_b_idx').on(t.peerB),
  ],
);

// ---- Sprint 2: ピアグループ・誘い・お知らせ（ADR 0009、data-model §2.7〜§2.11）----

// ピアグループ。作った人は必ずメンバーで、メンバー1人以上・インターフェース1件以上（作成のトランザクションで守る）
export const peerGroups = pgTable(
  'peer_groups',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    purpose: text('purpose').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => peers.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('peer_groups_name_not_empty', sql`${t.name} <> ''`),
    check('peer_groups_purpose_not_empty', sql`${t.purpose} <> ''`),
    // 同じ名前（比べ方は groupNameKey）のグループは作れない（Sprint 3。FB2-1、data-model §2.7）
    uniqueIndex('peer_groups_name_key_uq').on(groupNameKey(sql`${t.name}`)),
  ],
);

// ピアグループのインターフェース（メンバーの寄せ集めではなく、グループが独自に持つ）
export const peerGroupInterfaces = pgTable(
  'peer_group_interfaces',
  {
    groupId: uuid('group_id')
      .notNull()
      .references(() => peerGroups.id, { onDelete: 'cascade' }),
    interfaceId: uuid('interface_id')
      .notNull()
      .references(() => interfaces.id, { onDelete: 'cascade' }),
  },
  (t) => [
    primaryKey({ columns: [t.groupId, t.interfaceId] }),
    index('peer_group_interfaces_interface_id_idx').on(t.interfaceId),
  ],
);

// ピアグループのメンバー
export const peerGroupMembers = pgTable(
  'peer_group_members',
  {
    groupId: uuid('group_id')
      .notNull()
      .references(() => peerGroups.id, { onDelete: 'cascade' }),
    peerId: uuid('peer_id')
      .notNull()
      .references(() => peers.id, { onDelete: 'cascade' }),
    joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.groupId, t.peerId] }), index('peer_group_members_peer_id_idx').on(t.peerId)],
);

// ピアグループへの誘い
export const groupInvitations = pgTable(
  'group_invitations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    groupId: uuid('group_id')
      .notNull()
      .references(() => peerGroups.id, { onDelete: 'cascade' }),
    fromPeerId: uuid('from_peer_id')
      .notNull()
      .references(() => peers.id, { onDelete: 'cascade' }),
    toPeerId: uuid('to_peer_id')
      .notNull()
      .references(() => peers.id, { onDelete: 'cascade' }),
    status: text('status', { enum: INVITATION_STATUSES }).notNull().default('pending'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    respondedAt: timestamp('responded_at', { withTimezone: true }),
  },
  (t) => [
    check('group_invitations_status_check', sql`${t.status} IN ('pending', 'accepted', 'declined')`),
    check('group_invitations_not_self', sql`${t.fromPeerId} <> ${t.toPeerId}`),
    check('group_invitations_responded_at_check', sql`(${t.status} = 'pending') = (${t.respondedAt} IS NULL)`),
    // 1つのグループから1人への返事待ちは、誘った人を問わず最大1件（違反の 23505 は API で 409 にする）
    uniqueIndex('group_invitations_pending_uq')
      .on(t.groupId, t.toPeerId)
      .where(sql`${t.status} = 'pending'`),
    index('group_invitations_to_status_idx').on(t.toPeerId, t.status),
  ],
);

// お知らせ（data-model §2.11）。種類ごとに値を持つ参照の列が決まっている（下の CHECK）。
// group_invitation* の行の group_id・actor_peer_id は誘いの行と同じ値（アプリが守る）
export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    recipientPeerId: uuid('recipient_peer_id')
      .notNull()
      .references(() => peers.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: NOTIFICATION_KINDS }).notNull(),
    // Sprint 3 で NULL 可に（ピアどうしの申請・接続の申請のお知らせはグループを持たない）
    groupId: uuid('group_id').references(() => peerGroups.id, { onDelete: 'cascade' }),
    actorPeerId: uuid('actor_peer_id')
      .notNull()
      .references(() => peers.id, { onDelete: 'cascade' }),
    invitationId: uuid('invitation_id').references(() => groupInvitations.id, { onDelete: 'cascade' }),
    connectionRequestId: uuid('connection_request_id').references(() => connectionRequests.id, {
      onDelete: 'cascade',
    }),
    groupRequestId: uuid('group_request_id').references(() => groupConnectionRequests.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    readAt: timestamp('read_at', { withTimezone: true }),
  },
  (t) => [
    check('notifications_kind_check', sql`${t.kind} IN (${inList(NOTIFICATION_KINDS)})`),
    check(
      'notifications_invitation_check',
      sql`(${t.kind} IN (${inList(INVITATION_NOTIFICATION_KINDS)})) = (${t.invitationId} IS NOT NULL)`,
    ),
    check(
      'notifications_group_check',
      sql`(${t.kind} IN (${inList(GROUP_NOTIFICATION_KINDS)})) = (${t.groupId} IS NOT NULL)`,
    ),
    check(
      'notifications_connection_request_check',
      sql`(${t.kind} IN (${inList(CONNECTION_REQUEST_NOTIFICATION_KINDS)})) = (${t.connectionRequestId} IS NOT NULL)`,
    ),
    check(
      'notifications_group_request_check',
      sql`(${t.kind} IN (${inList(GROUP_REQUEST_NOTIFICATION_KINDS)})) = (${t.groupRequestId} IS NOT NULL)`,
    ),
    // 1人に同じグループの作成のお知らせは1件
    uniqueIndex('notifications_group_created_uq')
      .on(t.recipientPeerId, t.groupId)
      .where(sql`${t.kind} = 'group_created'`),
    // 1つの誘い・申請に、受け取った人への1件と結果の1件（NULL は重複とみなさない）
    unique('notifications_invitation_uq').on(t.invitationId, t.kind),
    unique('notifications_connection_request_uq').on(t.connectionRequestId, t.kind),
    // 1つの接続の申請について、1人に同じ種類は1件（両方のグループのメンバーには両側の種類が届きうる）
    unique('notifications_group_request_uq').on(t.groupRequestId, t.recipientPeerId, t.kind),
    index('notifications_recipient_created_idx').on(t.recipientPeerId, t.createdAt),
    index('notifications_recipient_unread_idx')
      .on(t.recipientPeerId)
      .where(sql`${t.readAt} IS NULL`),
  ],
);

// ---- Sprint 3: ピアグループの接続・接続の申請・賛否（ADR 0010、data-model §2.12〜§2.15）----

// ピアとピアグループの接続（無向。どちらから申請したかは持たない）。メンバーであることとは別
export const peerGroupConnections = pgTable(
  'peer_group_connections',
  {
    peerId: uuid('peer_id')
      .notNull()
      .references(() => peers.id, { onDelete: 'cascade' }),
    groupId: uuid('group_id')
      .notNull()
      .references(() => peerGroups.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.peerId, t.groupId] }), index('peer_group_connections_group_id_idx').on(t.groupId)],
);

// ピアグループどうしの接続（無向。常に group_a < group_b で保存する）
export const groupGroupConnections = pgTable(
  'group_group_connections',
  {
    groupA: uuid('group_a')
      .notNull()
      .references(() => peerGroups.id, { onDelete: 'cascade' }),
    groupB: uuid('group_b')
      .notNull()
      .references(() => peerGroups.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.groupA, t.groupB] }),
    check('group_group_connections_order_check', sql`${t.groupA} < ${t.groupB}`),
    index('group_group_connections_group_b_idx').on(t.groupB),
  ],
);

// ピアグループが関わる接続の申請。両端はピアかグループのちょうど一方ずつで、少なくとも一方はグループ
export const groupConnectionRequests = pgTable(
  'group_connection_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    fromPeerId: uuid('from_peer_id').references(() => peers.id, { onDelete: 'cascade' }),
    fromGroupId: uuid('from_group_id').references(() => peerGroups.id, { onDelete: 'cascade' }),
    toPeerId: uuid('to_peer_id').references(() => peers.id, { onDelete: 'cascade' }),
    toGroupId: uuid('to_group_id').references(() => peerGroups.id, { onDelete: 'cascade' }),
    requestedBy: uuid('requested_by')
      .notNull()
      .references(() => peers.id, { onDelete: 'cascade' }),
    message: text('message').notNull().default(''),
    status: text('status', { enum: REQUEST_STATUSES }).notNull().default('pending'),
    stage: text('stage', { enum: GROUP_REQUEST_STAGES }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    respondedAt: timestamp('responded_at', { withTimezone: true }),
  },
  (t) => [
    check('group_connection_requests_from_end_check', sql`num_nonnulls(${t.fromPeerId}, ${t.fromGroupId}) = 1`),
    check('group_connection_requests_to_end_check', sql`num_nonnulls(${t.toPeerId}, ${t.toGroupId}) = 1`),
    // ピアどうしは connection_requests で扱う
    check('group_connection_requests_has_group_check', sql`${t.fromGroupId} IS NOT NULL OR ${t.toGroupId} IS NOT NULL`),
    check('group_connection_requests_not_self', sql`${t.fromGroupId} IS DISTINCT FROM ${t.toGroupId}`),
    check(
      'group_connection_requests_requested_by_check',
      sql`${t.fromPeerId} IS NULL OR ${t.requestedBy} = ${t.fromPeerId}`,
    ),
    check('group_connection_requests_status_check', sql`${t.status} IN (${inList(REQUEST_STATUSES)})`),
    check('group_connection_requests_stage_check', sql`${t.stage} IN (${inList(GROUP_REQUEST_STAGES)})`),
    // 段階 from は申請する側がグループの時だけ
    check('group_connection_requests_stage_from_check', sql`${t.stage} = 'to' OR ${t.fromGroupId} IS NOT NULL`),
    check('group_connection_requests_responded_at_check', sql`(${t.status} = 'pending') = (${t.respondedAt} IS NULL)`),
    // 成立は相手側の段階でしか起きない
    check('group_connection_requests_accepted_check', sql`${t.status} <> 'accepted' OR ${t.stage} = 'to'`),
    // 同じ2者の間の返事待ちは向きを問わず1件（ピアとピアグループの uuid は重ならないとみなす。data-model §2.14）
    uniqueIndex('group_connection_requests_pending_uq')
      .on(
        sql`LEAST(COALESCE(${t.fromPeerId}, ${t.fromGroupId}), COALESCE(${t.toPeerId}, ${t.toGroupId}))`,
        sql`GREATEST(COALESCE(${t.fromPeerId}, ${t.fromGroupId}), COALESCE(${t.toPeerId}, ${t.toGroupId}))`,
      )
      .where(sql`${t.status} = 'pending'`),
    index('group_connection_requests_from_group_idx')
      .on(t.fromGroupId)
      .where(sql`${t.status} = 'pending'`),
    index('group_connection_requests_to_group_idx')
      .on(t.toGroupId)
      .where(sql`${t.status} = 'pending'`),
  ],
);

// 接続の申請への賛否。1人が同じ側で賛否をするのは1回（変えられない）。両方のグループに入っている人は側ごとに1行
export const groupConnectionVotes = pgTable(
  'group_connection_votes',
  {
    requestId: uuid('request_id')
      .notNull()
      .references(() => groupConnectionRequests.id, { onDelete: 'cascade' }),
    side: text('side', { enum: GROUP_REQUEST_STAGES }).notNull(),
    peerId: uuid('peer_id')
      .notNull()
      .references(() => peers.id, { onDelete: 'cascade' }),
    vote: text('vote', { enum: VOTE_VALUES }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.requestId, t.side, t.peerId] }),
    check('group_connection_votes_side_check', sql`${t.side} IN (${inList(GROUP_REQUEST_STAGES)})`),
    check('group_connection_votes_vote_check', sql`${t.vote} IN (${inList(VOTE_VALUES)})`),
  ],
);
