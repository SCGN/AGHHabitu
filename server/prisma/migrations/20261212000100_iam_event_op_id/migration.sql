-- Clave de idempotencia (op_id) de la cola duradera de auditoría: un reintento tras un COMMIT dudoso no duplica el evento.
ALTER TABLE "iam_events" ADD COLUMN "op_id" UUID;
CREATE UNIQUE INDEX "iam_events_op_id_key" ON "iam_events"("op_id");
