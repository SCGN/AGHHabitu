DELETE FROM "iam_user_identities" WHERE "provider" = 'gradualhq';
ALTER TABLE "iam_user_identities" DROP CONSTRAINT "iam_user_identities_provider_check";
ALTER TABLE "iam_user_identities" ADD CONSTRAINT "iam_user_identities_provider_check" CHECK ("provider" IN ('google'));
