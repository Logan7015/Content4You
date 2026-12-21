CREATE TYPE "public"."ad_format" AS ENUM('square', 'portrait', 'story');--> statement-breakpoint
CREATE TYPE "public"."ad_status" AS ENUM('pending', 'rendering', 'ready', 'failed');--> statement-breakpoint
CREATE TABLE "ad" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"client_id" text,
	"created_by_id" text,
	"batch_id" text NOT NULL,
	"concept_index" integer DEFAULT 0 NOT NULL,
	"format" "ad_format" NOT NULL,
	"status" "ad_status" DEFAULT 'pending' NOT NULL,
	"brief" text,
	"headline" text,
	"body" text,
	"call_to_action" text,
	"caption" text,
	"image_prompt" text,
	"output_key" text,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "client" ADD COLUMN "business_profile" jsonb;--> statement-breakpoint
ALTER TABLE "workspace" ADD COLUMN "business_profile" jsonb;--> statement-breakpoint
ALTER TABLE "ad" ADD CONSTRAINT "ad_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad" ADD CONSTRAINT "ad_client_id_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."client"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad" ADD CONSTRAINT "ad_created_by_id_user_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ad_workspace_idx" ON "ad" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "ad_batch_idx" ON "ad" USING btree ("batch_id");