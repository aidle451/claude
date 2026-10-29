-- Sprint 3 のマイグレーション（ADR 0009「Sprint 3 設計 追記」・ADR 0010、data-model §3.3）。
-- drizzle-kit generate で作り、既存データの直し（下の「手で書いた」と書いた3か所）だけを手で足した。
-- 1. 接続・接続の申請・賛否の4テーブルを作る（§2.12〜§2.15）
-- 2. お知らせの表の列・制約を見直す（§2.11）
-- 3. 同じ名前のピアグループの2つ目以降に「（2）」…を付けてから、名前の一意のインデックスを作る（§3.3 の4・5）
-- 4. 返事待ちのピアどうしの申請にお知らせを入れ、返事待ちの誘いの既読のお知らせを未読に戻す（§3.3 の3）
CREATE TABLE "group_connection_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"from_peer_id" uuid,
	"from_group_id" uuid,
	"to_peer_id" uuid,
	"to_group_id" uuid,
	"requested_by" uuid NOT NULL,
	"message" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"stage" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"responded_at" timestamp with time zone,
	CONSTRAINT "group_connection_requests_from_end_check" CHECK (num_nonnulls("group_connection_requests"."from_peer_id", "group_connection_requests"."from_group_id") = 1),
	CONSTRAINT "group_connection_requests_to_end_check" CHECK (num_nonnulls("group_connection_requests"."to_peer_id", "group_connection_requests"."to_group_id") = 1),
	CONSTRAINT "group_connection_requests_has_group_check" CHECK ("group_connection_requests"."from_group_id" IS NOT NULL OR "group_connection_requests"."to_group_id" IS NOT NULL),
	CONSTRAINT "group_connection_requests_not_self" CHECK ("group_connection_requests"."from_group_id" IS DISTINCT FROM "group_connection_requests"."to_group_id"),
	CONSTRAINT "group_connection_requests_requested_by_check" CHECK ("group_connection_requests"."from_peer_id" IS NULL OR "group_connection_requests"."requested_by" = "group_connection_requests"."from_peer_id"),
	CONSTRAINT "group_connection_requests_status_check" CHECK ("group_connection_requests"."status" IN ('pending', 'accepted', 'declined', 'cancelled')),
	CONSTRAINT "group_connection_requests_stage_check" CHECK ("group_connection_requests"."stage" IN ('from', 'to')),
	CONSTRAINT "group_connection_requests_stage_from_check" CHECK ("group_connection_requests"."stage" = 'to' OR "group_connection_requests"."from_group_id" IS NOT NULL),
	CONSTRAINT "group_connection_requests_responded_at_check" CHECK (("group_connection_requests"."status" = 'pending') = ("group_connection_requests"."responded_at" IS NULL)),
	CONSTRAINT "group_connection_requests_accepted_check" CHECK ("group_connection_requests"."status" <> 'accepted' OR "group_connection_requests"."stage" = 'to')
);
--> statement-breakpoint
CREATE TABLE "group_connection_votes" (
	"request_id" uuid NOT NULL,
	"side" text NOT NULL,
	"peer_id" uuid NOT NULL,
	"vote" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "group_connection_votes_request_id_side_peer_id_pk" PRIMARY KEY("request_id","side","peer_id"),
	CONSTRAINT "group_connection_votes_side_check" CHECK ("group_connection_votes"."side" IN ('from', 'to')),
	CONSTRAINT "group_connection_votes_vote_check" CHECK ("group_connection_votes"."vote" IN ('approve', 'reject'))
);
--> statement-breakpoint
CREATE TABLE "group_group_connections" (
	"group_a" uuid NOT NULL,
	"group_b" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "group_group_connections_group_a_group_b_pk" PRIMARY KEY("group_a","group_b"),
	CONSTRAINT "group_group_connections_order_check" CHECK ("group_group_connections"."group_a" < "group_group_connections"."group_b")
);
--> statement-breakpoint
CREATE TABLE "peer_group_connections" (
	"peer_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "peer_group_connections_peer_id_group_id_pk" PRIMARY KEY("peer_id","group_id")
);
--> statement-breakpoint
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_invitation_uq";--> statement-breakpoint
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_kind_check";--> statement-breakpoint
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_invitation_check";--> statement-breakpoint
ALTER TABLE "notifications" ALTER COLUMN "group_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "connection_request_id" uuid;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "group_request_id" uuid;--> statement-breakpoint
ALTER TABLE "group_connection_requests" ADD CONSTRAINT "group_connection_requests_from_peer_id_peers_id_fk" FOREIGN KEY ("from_peer_id") REFERENCES "public"."peers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_connection_requests" ADD CONSTRAINT "group_connection_requests_from_group_id_peer_groups_id_fk" FOREIGN KEY ("from_group_id") REFERENCES "public"."peer_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_connection_requests" ADD CONSTRAINT "group_connection_requests_to_peer_id_peers_id_fk" FOREIGN KEY ("to_peer_id") REFERENCES "public"."peers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_connection_requests" ADD CONSTRAINT "group_connection_requests_to_group_id_peer_groups_id_fk" FOREIGN KEY ("to_group_id") REFERENCES "public"."peer_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_connection_requests" ADD CONSTRAINT "group_connection_requests_requested_by_peers_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."peers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_connection_votes" ADD CONSTRAINT "group_connection_votes_request_id_group_connection_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."group_connection_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_connection_votes" ADD CONSTRAINT "group_connection_votes_peer_id_peers_id_fk" FOREIGN KEY ("peer_id") REFERENCES "public"."peers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_group_connections" ADD CONSTRAINT "group_group_connections_group_a_peer_groups_id_fk" FOREIGN KEY ("group_a") REFERENCES "public"."peer_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_group_connections" ADD CONSTRAINT "group_group_connections_group_b_peer_groups_id_fk" FOREIGN KEY ("group_b") REFERENCES "public"."peer_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "peer_group_connections" ADD CONSTRAINT "peer_group_connections_peer_id_peers_id_fk" FOREIGN KEY ("peer_id") REFERENCES "public"."peers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "peer_group_connections" ADD CONSTRAINT "peer_group_connections_group_id_peer_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."peer_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "group_connection_requests_pending_uq" ON "group_connection_requests" USING btree (LEAST(COALESCE("from_peer_id", "from_group_id"), COALESCE("to_peer_id", "to_group_id")),GREATEST(COALESCE("from_peer_id", "from_group_id"), COALESCE("to_peer_id", "to_group_id"))) WHERE "group_connection_requests"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "group_connection_requests_from_group_idx" ON "group_connection_requests" USING btree ("from_group_id") WHERE "group_connection_requests"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "group_connection_requests_to_group_idx" ON "group_connection_requests" USING btree ("to_group_id") WHERE "group_connection_requests"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "group_group_connections_group_b_idx" ON "group_group_connections" USING btree ("group_b");--> statement-breakpoint
CREATE INDEX "peer_group_connections_group_id_idx" ON "peer_group_connections" USING btree ("group_id");--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_connection_request_id_connection_requests_id_fk" FOREIGN KEY ("connection_request_id") REFERENCES "public"."connection_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_group_request_id_group_connection_requests_id_fk" FOREIGN KEY ("group_request_id") REFERENCES "public"."group_connection_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- 手で書いた（§3.3 の4）: 同じ名前（インデックスと同じ比べ方）の組ごとに、作った日時の古い順（同じなら id の文字列順）で
-- 2つ目以降の名前の末尾に「（番号）」を付ける。40文字を超える時は元の名前の末尾を削る（left・char_length は文字の単位）。
-- id・メンバー・お知らせは変えない。付けた名前がほかの名前と同じになった時は、次のインデックスの作成が失敗して止まる（§3.3 の4）
WITH "ranked" AS (
	SELECT "id", "name",
		row_number() OVER (
			PARTITION BY lower(regexp_replace(normalize("name", NFKC), ' {2,}', ' ', 'g'))
			ORDER BY "created_at", "id"::text COLLATE "C"
		) AS "n"
	FROM "peer_groups"
)
UPDATE "peer_groups" AS "g"
SET "name" = left("r"."name", 40 - char_length('（' || "r"."n" || '）')) || '（' || "r"."n" || '）'
FROM "ranked" AS "r"
WHERE "g"."id" = "r"."id" AND "r"."n" > 1;--> statement-breakpoint
CREATE UNIQUE INDEX "peer_groups_name_key_uq" ON "peer_groups" USING btree (lower(regexp_replace(normalize("name", NFKC), ' {2,}', ' ', 'g')));--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_connection_request_uq" UNIQUE("connection_request_id","kind");--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_group_request_uq" UNIQUE("group_request_id","recipient_peer_id","kind");--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_invitation_uq" UNIQUE("invitation_id","kind");--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_group_check" CHECK (("notifications"."kind" IN ('group_created', 'group_invitation', 'group_invitation_accepted', 'group_invitation_declined')) = ("notifications"."group_id" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_connection_request_check" CHECK (("notifications"."kind" IN ('connection_request', 'connection_request_accepted', 'connection_request_declined')) = ("notifications"."connection_request_id" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_group_request_check" CHECK (("notifications"."kind" IN ('group_request_proposed', 'group_request_received', 'group_request_accepted', 'group_request_declined')) = ("notifications"."group_request_id" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_kind_check" CHECK ("notifications"."kind" IN ('group_created', 'group_invitation', 'group_invitation_accepted', 'group_invitation_declined', 'connection_request', 'connection_request_accepted', 'connection_request_declined', 'group_request_proposed', 'group_request_received', 'group_request_accepted', 'group_request_declined'));--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_invitation_check" CHECK (("notifications"."kind" IN ('group_invitation', 'group_invitation_accepted', 'group_invitation_declined')) = ("notifications"."invitation_id" IS NOT NULL));--> statement-breakpoint
-- 手で書いた（§3.3 の3）: Sprint 2 までの返事待ちのピアどうしの申請ごとに、届いた申請のお知らせを1行（未読。日時は申請と同じ）
INSERT INTO "notifications" ("recipient_peer_id", "kind", "actor_peer_id", "connection_request_id", "created_at")
SELECT "r"."to_peer_id", 'connection_request', "r"."from_peer_id", "r"."id", "r"."created_at"
FROM "connection_requests" AS "r"
WHERE "r"."status" = 'pending';--> statement-breakpoint
-- 手で書いた（§3.3 の3）: 返事待ちの誘いのお知らせが既読なら未読に戻す（「返事が要る ⇒ 未読」を既存のデータでも成り立たせる）
UPDATE "notifications" AS "n"
SET "read_at" = NULL
FROM "group_invitations" AS "i"
WHERE "n"."invitation_id" = "i"."id" AND "n"."kind" = 'group_invitation' AND "i"."status" = 'pending' AND "n"."read_at" IS NOT NULL;
