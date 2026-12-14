-- CreateEnum
CREATE TYPE "RecipientCheckStatus" AS ENUM ('RUNNING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "RecipientCheckCategory" AS ENUM ('ELIGIBLE', 'PREVIOUSLY_CONTACTED', 'OTHER_EXCLUDED', 'NOT_CHECKED');

-- CreateTable
CREATE TABLE "research_recipient_checks" (
    "id" TEXT NOT NULL,
    "researchId" TEXT NOT NULL,
    "status" "RecipientCheckStatus" NOT NULL DEFAULT 'RUNNING',
    "startedAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),
    "lastProgressAt" TIMESTAMP(3) NOT NULL,
    "processedCount" INTEGER NOT NULL DEFAULT 0,
    "totalCount" INTEGER NOT NULL DEFAULT 0,
    "inputFingerprint" TEXT,
    "failureCode" TEXT,
    "summary" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "research_recipient_checks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "research_recipient_check_items" (
    "id" TEXT NOT NULL,
    "checkId" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "category" "RecipientCheckCategory" NOT NULL,
    "decision" "FirstContactDecision",
    "skipReason" "RecipientSkipReason",
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "research_recipient_check_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "research_recipient_checks_researchId_key" ON "research_recipient_checks"("researchId");

-- CreateIndex
CREATE INDEX "research_recipient_check_items_recipientId_idx" ON "research_recipient_check_items"("recipientId");

-- CreateIndex
CREATE UNIQUE INDEX "research_recipient_check_items_checkId_recipientId_key" ON "research_recipient_check_items"("checkId", "recipientId");

-- AddForeignKey
ALTER TABLE "research_recipient_checks" ADD CONSTRAINT "research_recipient_checks_researchId_fkey" FOREIGN KEY ("researchId") REFERENCES "researches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "research_recipient_check_items" ADD CONSTRAINT "research_recipient_check_items_checkId_fkey" FOREIGN KEY ("checkId") REFERENCES "research_recipient_checks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "research_recipient_check_items" ADD CONSTRAINT "research_recipient_check_items_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "research_recipients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RenameIndex
ALTER INDEX "communication_thread_counterparties_emailAccountId_threadKey_ad" RENAME TO "communication_thread_counterparties_emailAccountId_threadKe_key";

-- RenameIndex
ALTER INDEX "communication_thread_counterparties_emailAccountId_threadKey_id" RENAME TO "communication_thread_counterparties_emailAccountId_threadKe_idx";
