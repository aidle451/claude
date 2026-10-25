// DB スキーマ（物理モデル）。正本は docs/design/data-model.md §2 で、食い違ったらそちらに合わせる
// 列挙値は PostgreSQL の enum 型ではなく text + CHECK にする（値追加のマイグレーションを軽くするため）
import { sql } from 'drizzle-orm';
import { check, index, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

export const TAG_CATEGORIES = ['thought', 'skill', 'activity'] as const;
export type TagCategory = (typeof TAG_CATEGORIES)[number];

export const REQUEST_STATUSES = ['pending', 'accepted', 'declined', 'cancelled'] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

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

export const tags = pgTable(
  'tags',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    category: text('category', { enum: TAG_CATEGORIES }).notNull(),
    name: text('name').notNull(),
  },
  (t) => [
    check('tags_category_check', sql`${t.category} IN ('thought', 'skill', 'activity')`),
    check('tags_name_not_empty', sql`${t.name} <> ''`),
    unique('tags_category_name_unique').on(t.category, t.name),
  ],
);

export const peerTags = pgTable(
  'peer_tags',
  {
    peerId: uuid('peer_id')
      .notNull()
      .references(() => peers.id, { onDelete: 'cascade' }),
    tagId: uuid('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.peerId, t.tagId] }), index('peer_tags_tag_id_idx').on(t.tagId)],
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
    check(
      'connection_requests_status_check',
      sql`${t.status} IN ('pending', 'accepted', 'declined', 'cancelled')`,
    ),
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
