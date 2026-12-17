CREATE TYPE "public"."approval_status" AS ENUM('not_requested', 'pending', 'approved', 'changes_requested');--> statement-breakpoint
ALTER TYPE "public"."post_status" ADD VALUE 'awaiting_approval';--> statement-breakpoint
CREATE TABLE "client" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"name" text NOT NULL,
	"brand_kit" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"require_approval" boolean DEFAULT true NOT NULL,
	"review_link_version" integer DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "workspace_invite" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"email" text NOT NULL,
	"role" "workspace_role" DEFAULT 'member' NOT NULL,
	"invited_by_id" text,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "clip" ADD COLUMN "client_id" text;--> statement-breakpoint
ALTER TABLE "clip" ADD COLUMN "approval_status" "approval_status" DEFAULT 'not_requested' NOT NULL;--> statement-breakpoint
ALTER TABLE "clip" ADD COLUMN "approval_note" text;--> statement-breakpoint
ALTER TABLE "clip" ADD COLUMN "approval_by" text;--> statement-breakpoint
ALTER TABLE "clip" ADD COLUMN "approval_updated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "social_account" ADD COLUMN "client_id" text;--> statement-breakpoint
ALTER TABLE "video" ADD COLUMN "client_id" text;--> statement-breakpoint
ALTER TABLE "workspace" ADD COLUMN "brand_name" text;--> statement-breakpoint
ALTER TABLE "workspace" ADD COLUMN "brand_logo_key" text;--> statement-breakpoint
ALTER TABLE "workspace" ADD COLUMN "brand_accent_color" text;--> statement-breakpoint
ALTER TABLE "workspace" ADD COLUMN "hide_powered_by" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "workspace" ADD COLUMN "custom_domain" text;--> statement-breakpoint
ALTER TABLE "workspace" ADD COLUMN "custom_domain_verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "client" ADD CONSTRAINT "client_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_invite" ADD CONSTRAINT "workspace_invite_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_invite" ADD CONSTRAINT "workspace_invite_invited_by_id_user_id_fk" FOREIGN KEY ("invited_by_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "client_workspace_idx" ON "client" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "workspace_invite_workspace_idx" ON "workspace_invite" USING btree ("workspace_id");--> statement-breakpoint
ALTER TABLE "clip" ADD CONSTRAINT "clip_client_id_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."client"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_account" ADD CONSTRAINT "social_account_client_id_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."client"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video" ADD CONSTRAINT "video_client_id_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."client"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "clip_client_approval_idx" ON "clip" USING btree ("client_id","approval_status");--> statement-breakpoint
CREATE INDEX "video_client_idx" ON "video" USING btree ("client_id");--> statement-breakpoint
ALTER TABLE "workspace" ADD CONSTRAINT "workspace_custom_domain_unique" UNIQUE("custom_domain");