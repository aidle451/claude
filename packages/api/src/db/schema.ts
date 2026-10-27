// DB スキーマ（物理モデル）。正本は docs/design/data-model.md §2 で、食い違ったらそちらに合わせる
// 列挙値は PostgreSQL の enum 型ではなく text + CHECK にする（値追加のマイグレーションを軽くするため）
import { sql } from 'drizzle-orm';
import { check, index, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

export const INTERFACE_CATEGORIES = ['thought', 'skill', 'activity'] as const;
export type InterfaceCategory = (typeof INTERFACE_CATEGORIES)[number];

export const REQUEST_STATUSES = ['pending', 'accepted', 'declined', 'cancelled'] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

/** ピアグループへの誘いの状態（取り消しは Sprint 2 では作らない。data-model §2.10） */
export const INVITATION_STATUSES = ['pending', 'accepted', 'declined'] as const;
export type InvitationStatus = (typeof INVITATION_STATUSES)[number];

/** お知らせの種類（Sprint 3 で申請の種類を足す。data-model §2.11） */
export const NOTIFICATION_KINDS = ['group_created', 'group_invitation'] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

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

// お知らせ。group_invitation の行の group_id・actor_peer_id は誘いの group_id・from_peer_id と同じ（アプリが守る）
export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    recipientPeerId: uuid('recipient_peer_id')
      .notNull()
      .references(() => peers.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: NOTIFICATION_KINDS }).notNull(),
    groupId: uuid('group_id')
      .notNull()
      .references(() => peerGroups.id, { onDelete: 'cascade' }),
    actorPeerId: uuid('actor_peer_id')
      .notNull()
      .references(() => peers.id, { onDelete: 'cascade' }),
    invitationId: uuid('invitation_id').references(() => groupInvitations.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    readAt: timestamp('read_at', { withTimezone: true }),
  },
  (t) => [
    check('notifications_kind_check', sql`${t.kind} IN ('group_created', 'group_invitation')`),
    check('notifications_invitation_check', sql`(${t.kind} = 'group_invitation') = (${t.invitationId} IS NOT NULL)`),
    // 1人に同じグループの作成のお知らせは1件
    uniqueIndex('notifications_group_created_uq')
      .on(t.recipientPeerId, t.groupId)
      .where(sql`${t.kind} = 'group_created'`),
    // 1つの誘いのお知らせは1件（NULL は重複とみなさない）
    unique('notifications_invitation_uq').on(t.invitationId),
    index('notifications_recipient_created_idx').on(t.recipientPeerId, t.createdAt),
    index('notifications_recipient_unread_idx')
      .on(t.recipientPeerId)
      .where(sql`${t.readAt} IS NULL`),
  ],
);
