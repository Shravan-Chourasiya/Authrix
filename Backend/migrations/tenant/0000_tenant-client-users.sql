CREATE TYPE "public"."client_auth_provider" AS ENUM('email', 'google', 'github', 'facebook', 'apple');--> statement-breakpoint
CREATE TYPE "public"."client_user_role" AS ENUM('admin', 'moderator', 'user');--> statement-breakpoint
CREATE TYPE "public"."client_user_status" AS ENUM('active', 'inactive', 'suspended', 'pending', 'deleted', 'blacklisted');--> statement-breakpoint
CREATE TABLE "client_users" (
	"id" varchar(24) PRIMARY KEY NOT NULL,
	"client_id" varchar(255) NOT NULL,
	"email" varchar(255) NOT NULL,
	"username" varchar(50),
	"password_hash" varchar(255),
	"last_password" varchar(255),
	"last_password_changed_at" timestamp with time zone,
	"auth_provider" "client_auth_provider" DEFAULT 'email' NOT NULL,
	"auth_provider_id" varchar(255),
	"email_verified" boolean DEFAULT false NOT NULL,
	"verified_at" timestamp with time zone,
	"first_name" varchar(100),
	"last_name" varchar(100),
	"avatar_url" text,
	"bio" varchar(500),
	"date_of_birth" timestamp with time zone,
	"phone_number" varchar(20),
	"role" "client_user_role" DEFAULT 'user' NOT NULL,
	"status" "client_user_status" DEFAULT 'pending' NOT NULL,
	"two_factor_enabled" boolean DEFAULT false NOT NULL,
	"two_factor_secret" varchar(255),
	"last_login_at" timestamp with time zone,
	"last_login_ip" varchar(64),
	"last_active_at" timestamp with time zone,
	"failed_login_attempts" integer DEFAULT 0 NOT NULL,
	"account_locked_until" timestamp with time zone,
	"last_failed_login_at" timestamp with time zone,
	"is_deleted" boolean DEFAULT false NOT NULL,
	"deleted_at" timestamp with time zone,
	"scheduled_deletion_at" timestamp with time zone,
	"black_list_reason" varchar(500),
	"black_listed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "client_users_client_email_idx" ON "client_users" USING btree ("client_id","email");--> statement-breakpoint
CREATE INDEX "client_users_client_status_id_idx" ON "client_users" USING btree ("client_id","status","id");