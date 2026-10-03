-- Firma v2: registro de nonces de las llamadas que llegan del host (anti-repetición).
CREATE TABLE IF NOT EXISTS "request_nonces" (
    "app_key" TEXT NOT NULL,
    "nonce" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "request_nonces_pkey" PRIMARY KEY ("app_key", "nonce")
);

CREATE INDEX IF NOT EXISTS "request_nonces_expires_at_idx" ON "request_nonces"("expires_at");
