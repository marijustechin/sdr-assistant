-- SDR-011.6: derived, research-independent communication counterpart index.
-- Additive only: one new table, its unique constraint, indexes and foreign key.
-- No existing column, row or table is altered. Messages remain authoritative;
-- this projection can be rebuilt from them. The implementation proof does not
-- apply this migration; live deployment requires separate human authorization.

-- CreateTable
CREATE TABLE "communication_thread_counterparties" (
    "id" TEXT NOT NULL,
    "emailAccountId" TEXT NOT NULL,
    "threadKey" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "outboundCount" INTEGER NOT NULL DEFAULT 0,
    "inboundCount" INTEGER NOT NULL DEFAULT 0,
    "firstSeenAt" TIMESTAMP(3) NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "communication_thread_counterparties_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "communication_thread_counterparties_emailAccountId_threadKey_address_key"
    ON "communication_thread_counterparties"("emailAccountId", "threadKey", "address");

-- CreateIndex
CREATE INDEX "communication_thread_counterparties_domain_idx"
    ON "communication_thread_counterparties"("domain");

-- CreateIndex
CREATE INDEX "communication_thread_counterparties_address_idx"
    ON "communication_thread_counterparties"("address");

-- CreateIndex
CREATE INDEX "communication_thread_counterparties_emailAccountId_threadKey_idx"
    ON "communication_thread_counterparties"("emailAccountId", "threadKey");

-- AddForeignKey
ALTER TABLE "communication_thread_counterparties"
    ADD CONSTRAINT "communication_thread_counterparties_emailAccountId_fkey"
    FOREIGN KEY ("emailAccountId") REFERENCES "email_accounts"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
