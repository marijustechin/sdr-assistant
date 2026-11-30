-- SDR-012.1: durable first-contact execution core. Additive only: six new
-- enums, three new tables, one global send-lease table and six
-- nullable/defaulted columns on research_recipients. No existing column, row or
-- table is altered, deleted or rewritten. This migration is not applied by the
-- implementation proof and requires separate human authorization to deploy.

-- CreateEnum
CREATE TYPE "FirstContactStatus" AS ENUM (
    'SCHEDULED',
    'PREFLIGHT',
    'RUNNING',
    'PAUSED',
    'COMPLETED',
    'CANCELLED',
    'FAILED'
);
CREATE TYPE "FirstContactStartMode" AS ENUM ('NOW', 'SCHEDULED');
CREATE TYPE "FirstContactSendOutcome" AS ENUM ('SENDING', 'SENT', 'FAILED', 'UNCERTAIN');
CREATE TYPE "FirstContactDecision" AS ENUM (
    'NO_EVIDENCE',
    'SAME_SUBJECT',
    'SIMILAR_SUBJECT',
    'DIFFERENT_SUBJECT',
    'UNCERTAIN',
    'INVALID',
    'INBOUND_ONLY',
    'SUPPRESSED'
);
CREATE TYPE "RecipientSkipReason" AS ENUM (
    'SUPPRESSED',
    'OPTED_OUT',
    'PRIOR_INBOUND',
    'PREVIOUSLY_CONTACTED',
    'PREVIOUS_CONTACT_UNVERIFIABLE',
    'ADDRESS_INVALID',
    'DUPLICATE',
    'ACCOUNT_UNAVAILABLE',
    'POLICY_BLOCKED',
    'UNRESOLVED_ATTEMPT'
);
CREATE TYPE "CommunicationSuppressionScope" AS ENUM ('EMAIL', 'DOMAIN');
CREATE TYPE "CommunicationSuppressionReason" AS ENUM ('OPT_OUT', 'MANUAL', 'HARD_BOUNCE');

-- ExtendEnum
ALTER TYPE "RecipientQueueStatus" ADD VALUE 'ELIGIBLE';
ALTER TYPE "RecipientQueueStatus" ADD VALUE 'SENDING';
ALTER TYPE "RecipientQueueStatus" ADD VALUE 'SENT';
ALTER TYPE "RecipientQueueStatus" ADD VALUE 'SKIPPED';
ALTER TYPE "RecipientQueueStatus" ADD VALUE 'FAILED';
ALTER TYPE "RecipientQueueStatus" ADD VALUE 'UNCERTAIN';

-- AlterTable
ALTER TABLE "research_recipients"
    ADD COLUMN "decision" "FirstContactDecision",
    ADD COLUMN "skipReason" "RecipientSkipReason",
    ADD COLUMN "evidenceSignature" TEXT,
    ADD COLUMN "evidenceMessageIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN "lastAttemptAt" TIMESTAMP(3),
    ADD COLUMN "attemptCount" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "research_first_contact_executions" (
    "id" TEXT NOT NULL,
    "researchId" TEXT NOT NULL,
    "emailAccountId" TEXT NOT NULL,
    "status" "FirstContactStatus" NOT NULL DEFAULT 'SCHEDULED',
    "startMode" "FirstContactStartMode" NOT NULL,
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "intervalMinutes" INTEGER NOT NULL,
    "policyVersion" TEXT NOT NULL DEFAULT 'first-contact-v1',
    "queueSourceRunId" TEXT,
    "coverageSnapshot" JSONB,
    "coverageAcknowledgedAt" TIMESTAMP(3),
    "inputFingerprint" TEXT,
    "preflightCompletedAt" TIMESTAMP(3),
    "historyRefreshedAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "lastProgressAt" TIMESTAMP(3),
    "nextSendAt" TIMESTAMP(3),
    "stoppedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "failureCode" TEXT,
    "leaseToken" TEXT,
    "leaseUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "research_first_contact_executions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "research_first_contact_sends" (
    "id" TEXT NOT NULL,
    "executionId" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "emailAccountId" TEXT NOT NULL,
    "recipientAddress" TEXT NOT NULL,
    "recipientDomain" TEXT NOT NULL,
    "rfcMessageId" TEXT NOT NULL,
    "outcome" "FirstContactSendOutcome" NOT NULL DEFAULT 'SENDING',
    "failureCode" TEXT,
    "failureMessage" TEXT,
    "attemptedAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "research_first_contact_sends_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "communication_suppressions" (
    "id" TEXT NOT NULL,
    "scope" "CommunicationSuppressionScope" NOT NULL,
    "value" TEXT NOT NULL,
    "reason" "CommunicationSuppressionReason" NOT NULL,
    "note" TEXT,
    "sourceMessageId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "communication_suppressions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "first_contact_send_lock" (
    "id" TEXT NOT NULL,
    "ownerToken" TEXT,
    "acquiredAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "first_contact_send_lock_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "research_first_contact_executions_researchId_key"
    ON "research_first_contact_executions"("researchId");
CREATE INDEX "research_first_contact_executions_status_scheduledAt_idx"
    ON "research_first_contact_executions"("status", "scheduledAt");
CREATE INDEX "research_first_contact_executions_status_nextSendAt_idx"
    ON "research_first_contact_executions"("status", "nextSendAt");
CREATE INDEX "research_first_contact_sends_recipientId_createdAt_idx"
    ON "research_first_contact_sends"("recipientId", "createdAt");
CREATE INDEX "research_first_contact_sends_recipientAddress_idx"
    ON "research_first_contact_sends"("recipientAddress");
CREATE INDEX "research_first_contact_sends_recipientDomain_idx"
    ON "research_first_contact_sends"("recipientDomain");
CREATE INDEX "research_first_contact_sends_outcome_attemptedAt_idx"
    ON "research_first_contact_sends"("outcome", "attemptedAt");
CREATE UNIQUE INDEX "communication_suppressions_scope_value_key"
    ON "communication_suppressions"("scope", "value");
CREATE INDEX "communication_suppressions_value_idx"
    ON "communication_suppressions"("value");

-- AddForeignKey
ALTER TABLE "research_first_contact_executions"
    ADD CONSTRAINT "research_first_contact_executions_researchId_fkey"
    FOREIGN KEY ("researchId") REFERENCES "researches"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "research_first_contact_executions"
    ADD CONSTRAINT "research_first_contact_executions_emailAccountId_fkey"
    FOREIGN KEY ("emailAccountId") REFERENCES "email_accounts"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "research_first_contact_sends"
    ADD CONSTRAINT "research_first_contact_sends_executionId_fkey"
    FOREIGN KEY ("executionId") REFERENCES "research_first_contact_executions"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "research_first_contact_sends"
    ADD CONSTRAINT "research_first_contact_sends_recipientId_fkey"
    FOREIGN KEY ("recipientId") REFERENCES "research_recipients"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
