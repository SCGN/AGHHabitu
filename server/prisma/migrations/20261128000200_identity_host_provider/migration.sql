-- Proveedor de identidad `gradualhq`: la cuenta procede del traspaso de sesión desde GradualHQ (el host manda).
ALTER TABLE "iam_user_identities" DROP CONSTRAINT "iam_user_identities_provider_check";
ALTER TABLE "iam_user_identities" ADD CONSTRAINT "iam_user_identities_provider_check" CHECK ("provider" IN ('google', 'gradualhq'));
