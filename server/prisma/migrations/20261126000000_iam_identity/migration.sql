-- Identidad propia (ADR 0002, manual-tecnico-login-menu cap. 3 + ampliaciones 19 y 20), esquema final consolidado.
-- Aditiva: solo crea tablas. Reversa en down.sql (no la ejecuta Prisma).

CREATE TABLE "iam_avatar_categories" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "kind" VARCHAR(6) NOT NULL,
    "slug" VARCHAR(40) NOT NULL,
    "name_i18n" JSONB NOT NULL,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "iam_avatar_categories_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "iam_avatar_categories_kind_check" CHECK ("kind" IN ('avatar', 'emoji')),
    CONSTRAINT "iam_avatar_categories_slug_check" CHECK ("slug" ~ '^[a-z0-9-]+$'),
    CONSTRAINT "iam_avatar_categories_kind_slug_key" UNIQUE ("kind", "slug")
);

CREATE TABLE "iam_avatar_assets" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "kind" VARCHAR(6) NOT NULL,
    "category_id" UUID NOT NULL,
    "slug" VARCHAR(60) NOT NULL,
    "name_i18n" JSONB NOT NULL,
    "storage_file_id" UUID NOT NULL,
    "storage_path" VARCHAR(300) NOT NULL,
    "mime" VARCHAR(60) NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "bytes" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "license" VARCHAR(60) NOT NULL,
    "author" VARCHAR(200),
    "source_url" VARCHAR(500),
    "attribution_required" BOOLEAN NOT NULL DEFAULT false,
    "retrieved_at" DATE,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT "iam_avatar_assets_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "iam_avatar_assets_kind_check" CHECK ("kind" IN ('avatar', 'emoji')),
    CONSTRAINT "iam_avatar_assets_slug_check" CHECK ("slug" ~ '^[a-z0-9-]+$'),
    CONSTRAINT "iam_avatar_assets_bytes_check" CHECK ("bytes" > 0),
    CONSTRAINT "iam_avatar_assets_storage_file_id_key" UNIQUE ("storage_file_id"),
    CONSTRAINT "iam_avatar_assets_category_slug_key" UNIQUE ("category_id", "slug"),
    CONSTRAINT "iam_avatar_assets_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "iam_avatar_categories" ("id") ON DELETE CASCADE
);
CREATE INDEX "iam_avatar_assets_catalog_idx" ON "iam_avatar_assets" ("kind", "category_id", "sort") WHERE "enabled";

CREATE TABLE "iam_users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email" VARCHAR(254) NOT NULL,
    "email_normalized" VARCHAR(254) NOT NULL,
    "password_hash" TEXT,
    "display_name" VARCHAR(100) NOT NULL DEFAULT '',
    "is_owner" BOOLEAN NOT NULL DEFAULT false,
    "status" VARCHAR(20) NOT NULL DEFAULT 'active',
    "email_verified_at" TIMESTAMPTZ,
    "terms_accepted_at" TIMESTAMPTZ,
    "terms_version" VARCHAR(20),
    "last_login_at" TIMESTAMPTZ,
    "trial_key" VARCHAR(254),
    "avatar_asset_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
    "deleted_at" TIMESTAMPTZ,
    CONSTRAINT "iam_users_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "iam_users_status_check" CHECK ("status" IN ('pending', 'active', 'suspended')),
    CONSTRAINT "iam_users_email_normalized_key" UNIQUE ("email_normalized"),
    CONSTRAINT "iam_users_avatar_asset_id_fkey" FOREIGN KEY ("avatar_asset_id") REFERENCES "iam_avatar_assets" ("id") ON DELETE SET NULL
);
CREATE INDEX "iam_users_trial_key_idx" ON "iam_users" ("trial_key");
CREATE INDEX "iam_users_avatar_asset_idx" ON "iam_users" ("avatar_asset_id") WHERE "avatar_asset_id" IS NOT NULL;

CREATE TABLE "iam_accounts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(120) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'active',
    "created_by" UUID NOT NULL,
    "trial_ends_at" TIMESTAMPTZ,
    "deletion_scheduled_at" TIMESTAMPTZ,
    "protected" BOOLEAN NOT NULL DEFAULT false,
    "last_activity_at" TIMESTAMPTZ,
    "trashed_at" TIMESTAMPTZ,
    "trash_reason" VARCHAR(20),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT "iam_accounts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "iam_accounts_status_check" CHECK ("status" IN ('active', 'suspended', 'trashed')),
    CONSTRAINT "iam_accounts_trash_reason_check" CHECK ("trash_reason" IS NULL OR "trash_reason" IN ('retention', 'user_deleted')),
    CONSTRAINT "iam_accounts_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "iam_users" ("id")
);
CREATE INDEX "iam_accounts_created_by_idx" ON "iam_accounts" ("created_by");
CREATE INDEX "iam_accounts_user_deleted_idx" ON "iam_accounts" ("trashed_at") WHERE "status" = 'trashed' AND "trash_reason" = 'user_deleted';

CREATE TABLE "iam_account_members" (
    "account_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" VARCHAR(10) NOT NULL,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "invited_by" UUID,
    "joined_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
    "removed_at" TIMESTAMPTZ,
    CONSTRAINT "iam_account_members_pkey" PRIMARY KEY ("account_id", "user_id"),
    CONSTRAINT "iam_account_members_role_check" CHECK ("role" IN ('admin', 'user', 'viewer')),
    CONSTRAINT "iam_account_members_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "iam_accounts" ("id") ON DELETE CASCADE,
    CONSTRAINT "iam_account_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "iam_users" ("id") ON DELETE CASCADE,
    CONSTRAINT "iam_account_members_invited_by_fkey" FOREIGN KEY ("invited_by") REFERENCES "iam_users" ("id") ON DELETE SET NULL
);
CREATE INDEX "iam_account_members_user_idx" ON "iam_account_members" ("user_id");
CREATE UNIQUE INDEX "iam_account_members_one_primary" ON "iam_account_members" ("account_id") WHERE "is_primary";
CREATE UNIQUE INDEX "iam_account_members_one_primary_per_user" ON "iam_account_members" ("user_id") WHERE "is_primary" AND "removed_at" IS NULL;

CREATE TABLE "iam_user_identities" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "provider" VARCHAR(20) NOT NULL,
    "provider_subject" VARCHAR(255) NOT NULL,
    "email_at_link" VARCHAR(254) NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT "iam_user_identities_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "iam_user_identities_provider_check" CHECK ("provider" IN ('google')),
    CONSTRAINT "iam_user_identities_provider_subject_key" UNIQUE ("provider", "provider_subject"),
    CONSTRAINT "iam_user_identities_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "iam_users" ("id") ON DELETE CASCADE
);
CREATE INDEX "iam_user_identities_user_idx" ON "iam_user_identities" ("user_id");

CREATE TABLE "iam_sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "family_id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "remember" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
    "last_used_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
    "idle_expires_at" TIMESTAMPTZ NOT NULL,
    "absolute_expires_at" TIMESTAMPTZ,
    "revoked_at" TIMESTAMPTZ,
    "revoked_reason" VARCHAR(40),
    "rotated_at" TIMESTAMPTZ,
    "replaced_by" UUID,
    "active_account_id" UUID,
    "reauth_at" TIMESTAMPTZ,
    "ip_hash" VARCHAR(64),
    "user_agent" VARCHAR(255),
    CONSTRAINT "iam_sessions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "iam_sessions_token_hash_key" UNIQUE ("token_hash"),
    CONSTRAINT "iam_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "iam_users" ("id") ON DELETE CASCADE,
    CONSTRAINT "iam_sessions_active_account_id_fkey" FOREIGN KEY ("active_account_id") REFERENCES "iam_accounts" ("id") ON DELETE SET NULL
);
CREATE INDEX "iam_sessions_user_idx" ON "iam_sessions" ("user_id");
CREATE INDEX "iam_sessions_family_idx" ON "iam_sessions" ("family_id");
CREATE INDEX "iam_sessions_idle_idx" ON "iam_sessions" ("idle_expires_at") WHERE "revoked_at" IS NULL;

CREATE TABLE "iam_tokens" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "purpose" VARCHAR(20) NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "consumed_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT "iam_tokens_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "iam_tokens_purpose_check" CHECK ("purpose" IN ('verify_email', 'reset_password')),
    CONSTRAINT "iam_tokens_token_hash_key" UNIQUE ("token_hash"),
    CONSTRAINT "iam_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "iam_users" ("id") ON DELETE CASCADE
);
CREATE INDEX "iam_tokens_user_purpose_idx" ON "iam_tokens" ("user_id", "purpose");

CREATE TABLE "iam_events" (
    "id" BIGSERIAL NOT NULL,
    "user_id" UUID,
    "event_type" VARCHAR(40) NOT NULL,
    "ip_hash" VARCHAR(64),
    "user_agent" VARCHAR(255),
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT "iam_events_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "iam_events_user_created_idx" ON "iam_events" ("user_id", "created_at");
CREATE INDEX "iam_events_created_idx" ON "iam_events" ("created_at");
CREATE INDEX "iam_events_type_created_idx" ON "iam_events" ("event_type", "created_at");

CREATE TABLE "iam_rate_limits" (
    "key" VARCHAR(255) NOT NULL,
    "points" INTEGER NOT NULL DEFAULT 0,
    "expire" BIGINT,
    CONSTRAINT "iam_rate_limits_pkey" PRIMARY KEY ("key")
);

CREATE TABLE "iam_account_invitations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "account_id" UUID NOT NULL,
    "invited_by" UUID NOT NULL,
    "email_normalized" VARCHAR(254) NOT NULL,
    "role" VARCHAR(10) NOT NULL DEFAULT 'viewer',
    "token_hash" CHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "consumed_at" TIMESTAMPTZ,
    "revoked_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT "iam_account_invitations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "iam_account_invitations_role_check" CHECK ("role" = 'viewer'),
    CONSTRAINT "iam_account_invitations_token_hash_key" UNIQUE ("token_hash"),
    CONSTRAINT "iam_account_invitations_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "iam_accounts" ("id") ON DELETE CASCADE,
    CONSTRAINT "iam_account_invitations_invited_by_fkey" FOREIGN KEY ("invited_by") REFERENCES "iam_users" ("id") ON DELETE CASCADE
);
CREATE INDEX "iam_account_invitations_account_idx" ON "iam_account_invitations" ("account_id");
CREATE UNIQUE INDEX "iam_account_invitations_pending_key" ON "iam_account_invitations" ("account_id", "email_normalized") WHERE "consumed_at" IS NULL AND "revoked_at" IS NULL;

CREATE TABLE "iam_owner_invitations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email_normalized" VARCHAR(254) NOT NULL,
    "invited_by" UUID,
    "token_hash" CHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "consumed_at" TIMESTAMPTZ,
    "revoked_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT "iam_owner_invitations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "iam_owner_invitations_token_hash_key" UNIQUE ("token_hash"),
    CONSTRAINT "iam_owner_invitations_invited_by_fkey" FOREIGN KEY ("invited_by") REFERENCES "iam_users" ("id") ON DELETE SET NULL
);
CREATE UNIQUE INDEX "iam_owner_invitations_pending_key" ON "iam_owner_invitations" ("email_normalized") WHERE "consumed_at" IS NULL AND "revoked_at" IS NULL;

CREATE TABLE "iam_user_preferences" (
    "user_id" UUID NOT NULL,
    "locale" VARCHAR(5),
    "theme" VARCHAR(24),
    "ui_scale" VARCHAR(10),
    "nav_position" VARCHAR(5),
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT "iam_user_preferences_pkey" PRIMARY KEY ("user_id"),
    CONSTRAINT "iam_user_preferences_locale_check" CHECK ("locale" IN ('es', 'en', 'fr', 'ca', 'gl', 'eu')),
    CONSTRAINT "iam_user_preferences_theme_check" CHECK ("theme" IN ('system', 'light', 'dark', 'dracula', 'nord', 'catppuccin-mocha', 'catppuccin-latte', 'tokyo-night', 'gruvbox-dark', 'gruvbox-light', 'one-dark', 'solarized-dark', 'solarized-light')),
    CONSTRAINT "iam_user_preferences_ui_scale_check" CHECK ("ui_scale" IN ('compact', 'normal', 'large', 'xlarge')),
    CONSTRAINT "iam_user_preferences_nav_position_check" CHECK ("nav_position" IN ('left', 'right')),
    CONSTRAINT "iam_user_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "iam_users" ("id") ON DELETE CASCADE
);

CREATE TABLE "iam_settings" (
    "key" VARCHAR(64) NOT NULL,
    "value" JSONB NOT NULL,
    "updated_by" UUID,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT "iam_settings_pkey" PRIMARY KEY ("key"),
    CONSTRAINT "iam_settings_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "iam_users" ("id") ON DELETE SET NULL
);

CREATE TABLE "iam_account_notices" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "account_id" UUID NOT NULL,
    "kind" VARCHAR(30) NOT NULL,
    "scheduled_for" DATE NOT NULL,
    "sent_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
    "recipients" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "iam_account_notices_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "iam_account_notices_unique" UNIQUE ("account_id", "kind", "scheduled_for"),
    CONSTRAINT "iam_account_notices_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "iam_accounts" ("id") ON DELETE CASCADE
);

CREATE TABLE "iam_user_mfa" (
    "user_id" UUID NOT NULL,
    "secret_enc" TEXT NOT NULL,
    "enabled_at" TIMESTAMPTZ,
    "last_used_step" BIGINT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT "iam_user_mfa_pkey" PRIMARY KEY ("user_id"),
    CONSTRAINT "iam_user_mfa_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "iam_users" ("id") ON DELETE CASCADE
);

CREATE TABLE "iam_mfa_recovery_codes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "code_hash" CHAR(64) NOT NULL,
    "used_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT "iam_mfa_recovery_codes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "iam_mfa_recovery_codes_user_hash_key" UNIQUE ("user_id", "code_hash"),
    CONSTRAINT "iam_mfa_recovery_codes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "iam_users" ("id") ON DELETE CASCADE
);
