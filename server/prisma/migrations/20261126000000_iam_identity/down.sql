-- Reversa de migration.sql (Prisma no la ejecuta). Sin CASCADE: orden de dependencias explícito. Solo borra tablas iam_*.
DROP TABLE "iam_mfa_recovery_codes";
DROP TABLE "iam_user_mfa";
DROP TABLE "iam_account_notices";
DROP TABLE "iam_settings";
DROP TABLE "iam_user_preferences";
DROP TABLE "iam_owner_invitations";
DROP TABLE "iam_account_invitations";
DROP TABLE "iam_rate_limits";
DROP TABLE "iam_events";
DROP TABLE "iam_tokens";
DROP TABLE "iam_sessions";
DROP TABLE "iam_user_identities";
DROP TABLE "iam_account_members";
DROP TABLE "iam_accounts";
DROP TABLE "iam_users";
DROP TABLE "iam_avatar_assets";
DROP TABLE "iam_avatar_categories";
