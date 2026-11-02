-- Propiedad por usuario del diario, los hábitos y los logros manuales.
-- Filas existentes: se asignan al creador del área a la que pertenecen (Area.created_by_id). Las que no tienen área o cuyo
-- creador es desconocido quedan con user_id NULL: no se pierden, pero solo las ven los administradores de la organización.
-- Los logros con tarjeta (automáticos de Kanban) se quedan sin dueño y siguen visibles para la organización.
ALTER TABLE "journal_entries" ADD COLUMN IF NOT EXISTS "user_id" TEXT;
ALTER TABLE "habits" ADD COLUMN IF NOT EXISTS "user_id" TEXT;
ALTER TABLE "wins" ADD COLUMN IF NOT EXISTS "user_id" TEXT;

UPDATE "journal_entries" j SET "user_id" = a."created_by_id"
  FROM "areas" a WHERE j."area_id" = a."id" AND j."user_id" IS NULL AND a."created_by_id" IS NOT NULL;
UPDATE "habits" h SET "user_id" = a."created_by_id"
  FROM "areas" a WHERE h."area_id" = a."id" AND h."user_id" IS NULL AND a."created_by_id" IS NOT NULL;
UPDATE "wins" w SET "user_id" = a."created_by_id"
  FROM "areas" a WHERE w."area_id" = a."id" AND w."card_id" IS NULL AND w."user_id" IS NULL AND a."created_by_id" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "journal_entries_org_id_user_id_idx" ON "journal_entries"("org_id", "user_id");
CREATE INDEX IF NOT EXISTS "habits_org_id_user_id_idx" ON "habits"("org_id", "user_id");
CREATE INDEX IF NOT EXISTS "wins_org_id_user_id_idx" ON "wins"("org_id", "user_id");
