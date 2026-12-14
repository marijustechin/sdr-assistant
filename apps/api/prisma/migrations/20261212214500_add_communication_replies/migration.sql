-- SDR-019: product-aware repeat-contact decisions and linked reply
-- interpretation. Additive only: two enum values, two new enums, one new
-- table. No existing column, row or table is altered or rewritten.
--
-- This migration is authored and validated by the implementation proof but is
-- not applied to the live database; deployment requires separate human
-- authorization.

-- ExtendEnum
ALTER TYPE "FirstContactDecision" ADD VALUE IF NOT EXISTS 'SAME_PRODUCT';
ALTER TYPE "FirstContactDecision" ADD VALUE IF NOT EXISTS 'DIFFERENT_PRODUCT';

-- CreateEnum
CREATE TYPE "CommunicationReplyCategory" AS ENUM (
    'INTERESTED',
    'QUESTION',
    'NEGATIVE',
    'AUTO_REPLY',
    'OPT_OUT',
    'OTHER'
);
CREATE TYPE "CommunicationReplyStatus" AS ENUM ('PENDING', 'ASSESSED', 'FAILED');

-- CreateTable
CREATE TABLE "communication_replies" (
    "id" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "researchId" TEXT NOT NULL,
    "sendId" TEXT NOT NULL,
    "category" "CommunicationReplyCategory",
    "summary" TEXT,
    "optOut" BOOLEAN NOT NULL DEFAULT false,
    "status" "CommunicationReplyStatus" NOT NULL DEFAULT 'PENDING',
    "failureCode" TEXT,
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "lastAttemptAt" TIMESTAMP(3),
    "model" TEXT,
    "promptVersion" TEXT,
    "contractVersion" TEXT,
    "inputFingerprint" TEXT NOT NULL,
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "communication_replies_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "communication_replies_messageId_key"
    ON "communication_replies"("messageId");
CREATE INDEX "communication_replies_researchId_category_idx"
    ON "communication_replies"("researchId", "category");
CREATE INDEX "communication_replies_status_lastAttemptAt_idx"
    ON "communication_replies"("status", "lastAttemptAt");
CREATE INDEX "communication_replies_sendId_idx"
    ON "communication_replies"("sendId");

-- AddForeignKey
ALTER TABLE "communication_replies"
    ADD CONSTRAINT "communication_replies_messageId_fkey"
    FOREIGN KEY ("messageId") REFERENCES "communication_messages"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "communication_replies"
    ADD CONSTRAINT "communication_replies_researchId_fkey"
    FOREIGN KEY ("researchId") REFERENCES "researches"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "communication_replies"
    ADD CONSTRAINT "communication_replies_sendId_fkey"
    FOREIGN KEY ("sendId") REFERENCES "research_first_contact_sends"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
