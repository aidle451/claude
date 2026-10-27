-- Sprint 2 のマイグレーション（ADR 0008・0009、data-model §3.1）。drizzle-kit generate --custom で作り、SQL は手で書いた。
-- 1. 旧名の2テーブルを RENAME で改める（DROP と CREATE にしない。開発 DB のデータとピアの id を残すため）
-- 2. 制約・インデックスの名前を、Drizzle の既定の名前（新しいテーブル名・列名から作る名前）に合わせる
-- 3. ピアグループ・誘い・お知らせの5テーブルを作る（下の CREATE 以降は、同じ schema.ts から空の状態で生成した SQL と同じ）
ALTER TABLE "tags" RENAME TO "interfaces";--> statement-breakpoint
ALTER TABLE "interfaces" RENAME CONSTRAINT "tags_pkey" TO "interfaces_pkey";--> statement-breakpoint
ALTER TABLE "interfaces" RENAME CONSTRAINT "tags_category_name_unique" TO "interfaces_category_name_unique";--> statement-breakpoint
ALTER TABLE "interfaces" RENAME CONSTRAINT "tags_category_check" TO "interfaces_category_check";--> statement-breakpoint
ALTER TABLE "interfaces" RENAME CONSTRAINT "tags_name_not_empty" TO "interfaces_name_not_empty";--> statement-breakpoint
ALTER TABLE "peer_tags" RENAME TO "peer_interfaces";--> statement-breakpoint
ALTER TABLE "peer_interfaces" RENAME COLUMN "tag_id" TO "interface_id";--> statement-breakpoint
ALTER TABLE "peer_interfaces" RENAME CONSTRAINT "peer_tags_peer_id_tag_id_pk" TO "peer_interfaces_peer_id_interface_id_pk";--> statement-breakpoint
ALTER TABLE "peer_interfaces" RENAME CONSTRAINT "peer_tags_peer_id_peers_id_fk" TO "peer_interfaces_peer_id_peers_id_fk";--> statement-breakpoint
ALTER TABLE "peer_interfaces" RENAME CONSTRAINT "peer_tags_tag_id_tags_id_fk" TO "peer_interfaces_interface_id_interfaces_id_fk";--> statement-breakpoint
ALTER INDEX "peer_tags_tag_id_idx" RENAME TO "peer_interfaces_interface_id_idx";--> statement-breakpoint
CREATE TABLE "group_invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"group_id" uuid NOT NULL,
	"from_peer_id" uuid NOT NULL,
	"to_peer_id" uuid NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"responded_at" timestamp with time zone,
	CONSTRAINT "group_invitations_status_check" CHECK ("group_invitations"."status" IN ('pending', 'accepted', 'declined')),
	CONSTRAINT "group_invitations_not_self" CHECK ("group_invitations"."from_peer_id" <> "group_invitations"."to_peer_id"),
	CONSTRAINT "group_invitations_responded_at_check" CHECK (("group_invitations"."status" = 'pending') = ("group_invitations"."responded_at" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"recipient_peer_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"group_id" uuid NOT NULL,
	"actor_peer_id" uuid NOT NULL,
	"invitation_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_at" timestamp with time zone,
	CONSTRAINT "notifications_invitation_uq" UNIQUE("invitation_id"),
	CONSTRAINT "notifications_kind_check" CHECK ("notifications"."kind" IN ('group_created', 'group_invitation')),
	CONSTRAINT "notifications_invitation_check" CHECK (("notifications"."kind" = 'group_invitation') = ("notifications"."invitation_id" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "peer_group_interfaces" (
	"group_id" uuid NOT NULL,
	"interface_id" uuid NOT NULL,
	CONSTRAINT "peer_group_interfaces_group_id_interface_id_pk" PRIMARY KEY("group_id","interface_id")
);
--> statement-breakpoint
CREATE TABLE "peer_group_members" (
	"group_id" uuid NOT NULL,
	"peer_id" uuid NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "peer_group_members_group_id_peer_id_pk" PRIMARY KEY("group_id","peer_id")
);
--> statement-breakpoint
CREATE TABLE "peer_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"purpose" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "peer_groups_name_not_empty" CHECK ("peer_groups"."name" <> ''),
	CONSTRAINT "peer_groups_purpose_not_empty" CHECK ("peer_groups"."purpose" <> '')
);
--> statement-breakpoint
ALTER TABLE "group_invitations" ADD CONSTRAINT "group_invitations_group_id_peer_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."peer_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_invitations" ADD CONSTRAINT "group_invitations_from_peer_id_peers_id_fk" FOREIGN KEY ("from_peer_id") REFERENCES "public"."peers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_invitations" ADD CONSTRAINT "group_invitations_to_peer_id_peers_id_fk" FOREIGN KEY ("to_peer_id") REFERENCES "public"."peers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_recipient_peer_id_peers_id_fk" FOREIGN KEY ("recipient_peer_id") REFERENCES "public"."peers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_group_id_peer_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."peer_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_actor_peer_id_peers_id_fk" FOREIGN KEY ("actor_peer_id") REFERENCES "public"."peers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_invitation_id_group_invitations_id_fk" FOREIGN KEY ("invitation_id") REFERENCES "public"."group_invitations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "peer_group_interfaces" ADD CONSTRAINT "peer_group_interfaces_group_id_peer_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."peer_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "peer_group_interfaces" ADD CONSTRAINT "peer_group_interfaces_interface_id_interfaces_id_fk" FOREIGN KEY ("interface_id") REFERENCES "public"."interfaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "peer_group_members" ADD CONSTRAINT "peer_group_members_group_id_peer_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."peer_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "peer_group_members" ADD CONSTRAINT "peer_group_members_peer_id_peers_id_fk" FOREIGN KEY ("peer_id") REFERENCES "public"."peers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "peer_groups" ADD CONSTRAINT "peer_groups_created_by_peers_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."peers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "group_invitations_pending_uq" ON "group_invitations" USING btree ("group_id","to_peer_id") WHERE "group_invitations"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "group_invitations_to_status_idx" ON "group_invitations" USING btree ("to_peer_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_group_created_uq" ON "notifications" USING btree ("recipient_peer_id","group_id") WHERE "notifications"."kind" = 'group_created';--> statement-breakpoint
CREATE INDEX "notifications_recipient_created_idx" ON "notifications" USING btree ("recipient_peer_id","created_at");--> statement-breakpoint
CREATE INDEX "notifications_recipient_unread_idx" ON "notifications" USING btree ("recipient_peer_id") WHERE "notifications"."read_at" IS NULL;--> statement-breakpoint
CREATE INDEX "peer_group_interfaces_interface_id_idx" ON "peer_group_interfaces" USING btree ("interface_id");--> statement-breakpoint
CREATE INDEX "peer_group_members_peer_id_idx" ON "peer_group_members" USING btree ("peer_id");
