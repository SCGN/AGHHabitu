-- Foto de perfil del usuario (URL que emite el host: la subida a SCGNStorage o la de Google). Se rellena al abrir la app desde GradualHQ y con user.updated.
ALTER TABLE "iam_users" ADD COLUMN "avatar_url" VARCHAR(500);
