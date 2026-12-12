DROP INDEX IF EXISTS "iam_events_op_id_key";
ALTER TABLE "iam_events" DROP COLUMN IF EXISTS "op_id";
