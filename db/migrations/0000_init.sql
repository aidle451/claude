CREATE TABLE "connection_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"from_peer_id" uuid NOT NULL,
	"to_peer_id" uuid NOT NULL,
	"message" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"responded_at" timestamp with time zone,
	CONSTRAINT "connection_requests_status_check" CHECK ("connection_requests"."status" IN ('pending', 'accepted', 'declined', 'cancelled')),
	CONSTRAINT "connection_requests_not_self" CHECK ("connection_requests"."from_peer_id" <> "connection_requests"."to_peer_id"),
	CONSTRAINT "connection_requests_responded_at_check" CHECK (("connection_requests"."status" = 'pending') = ("connection_requests"."responded_at" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "connections" (
	"peer_a" uuid NOT NULL,
	"peer_b" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "connections_peer_a_peer_b_pk" PRIMARY KEY("peer_a","peer_b"),
	CONSTRAINT "connections_order_check" CHECK ("connections"."peer_a" < "connections"."peer_b")
);
--> statement-breakpoint
CREATE TABLE "peer_tags" (
	"peer_id" uuid NOT NULL,
	"tag_id" uuid NOT NULL,
	CONSTRAINT "peer_tags_peer_id_tag_id_pk" PRIMARY KEY("peer_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "peers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"affiliation" text DEFAULT '' NOT NULL,
	"area" text DEFAULT '' NOT NULL,
	"bio" text DEFAULT '' NOT NULL,
	"subnet" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "peers_name_not_empty" CHECK ("peers"."name" <> ''),
	CONSTRAINT "peers_subnet_not_empty" CHECK ("peers"."subnet" <> '')
);
--> statement-breakpoint
CREATE TABLE "tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"category" text NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "tags_category_name_unique" UNIQUE("category","name"),
	CONSTRAINT "tags_category_check" CHECK ("tags"."category" IN ('thought', 'skill', 'activity')),
	CONSTRAINT "tags_name_not_empty" CHECK ("tags"."name" <> '')
);
--> statement-breakpoint
ALTER TABLE "connection_requests" ADD CONSTRAINT "connection_requests_from_peer_id_peers_id_fk" FOREIGN KEY ("from_peer_id") REFERENCES "public"."peers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connection_requests" ADD CONSTRAINT "connection_requests_to_peer_id_peers_id_fk" FOREIGN KEY ("to_peer_id") REFERENCES "public"."peers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connections" ADD CONSTRAINT "connections_peer_a_peers_id_fk" FOREIGN KEY ("peer_a") REFERENCES "public"."peers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connections" ADD CONSTRAINT "connections_peer_b_peers_id_fk" FOREIGN KEY ("peer_b") REFERENCES "public"."peers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "peer_tags" ADD CONSTRAINT "peer_tags_peer_id_peers_id_fk" FOREIGN KEY ("peer_id") REFERENCES "public"."peers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "peer_tags" ADD CONSTRAINT "peer_tags_tag_id_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "connection_requests_pending_uq" ON "connection_requests" USING btree (LEAST("from_peer_id", "to_peer_id"),GREATEST("from_peer_id", "to_peer_id")) WHERE "connection_requests"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "connection_requests_to_status_idx" ON "connection_requests" USING btree ("to_peer_id","status");--> statement-breakpoint
CREATE INDEX "connection_requests_from_status_idx" ON "connection_requests" USING btree ("from_peer_id","status");--> statement-breakpoint
CREATE INDEX "connections_peer_b_idx" ON "connections" USING btree ("peer_b");--> statement-breakpoint
CREATE INDEX "peer_tags_tag_id_idx" ON "peer_tags" USING btree ("tag_id");--> statement-breakpoint
CREATE INDEX "peers_subnet_idx" ON "peers" USING btree ("subnet");