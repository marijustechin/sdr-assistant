-- SDR-011.10: cached, versioned semantic previous-contact assessments.
-- Additive only: one enum, one table, its unique/index constraints and a
-- research foreign key. No existing column, row or table is altered. No message
-- body, address, attachment or raw provider output is stored. The migration is
-- not applied by the implementation proof; live deployment requires separate
-- human authorization.

-- CreateEnum
CREATE TYPE "SemanticPreviousContactDecision" AS ENUM (
    'NO_EVIDENCE',
    'SAME_SUBJECT',
    'SIMILAR_SUBJECT',
    'DIFFERENT_SUBJECT',
    'UNCERTAIN',
    'INVALID'
);

-- CreateTable
CREATE TABLE "communication_semantic_assessments" (
    "id" TEXT NOT NULL,
    "researchId" TEXT NOT NULL,
    "companyDomain" TEXT NOT NULL,
    "inputFingerprint" TEXT NOT NULL,
    "decision" "SemanticPreviousContactDecision" NOT NULL,
    "skipRecommendation" BOOLEAN NOT NULL,
    "requiresOtherSafeguards" BOOLEAN NOT NULL,
    "semanticEvaluated" BOOLEAN NOT NULL DEFAULT true,
    "optOut" BOOLEAN NOT NULL DEFAULT false,
    "model" TEXT NOT NULL,
    "promptVersion" TEXT NOT NULL,
    "contractVersion" TEXT NOT NULL,
    "evidence" JSONB NOT NULL DEFAULT '[]',
    "historyCoverage" JSONB NOT NULL DEFAULT '{}',
    "diagnostics" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "communication_semantic_assessments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "communication_semantic_assessments_researchId_companyDomain_key"
    ON "communication_semantic_assessments"("researchId", "companyDomain");

-- CreateIndex
CREATE INDEX "communication_semantic_assessments_inputFingerprint_idx"
    ON "communication_semantic_assessments"("inputFingerprint");

-- AddForeignKey
ALTER TABLE "communication_semantic_assessments"
    ADD CONSTRAINT "communication_semantic_assessments_researchId_fkey"
    FOREIGN KEY ("researchId") REFERENCES "researches"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
