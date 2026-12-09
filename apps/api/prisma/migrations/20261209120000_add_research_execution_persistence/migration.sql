-- Additive research-run persistence fields. Existing rows keep their data and
-- receive the defaults below; no table or row is deleted or rewritten.
ALTER TABLE "researches" ADD COLUMN "commercialContext" TEXT NOT NULL DEFAULT '';
ALTER TABLE "researches" ADD COLUMN "rawResponse" JSONB;
ALTER TABLE "researches" ADD COLUMN "openaiResponseId" TEXT;
ALTER TABLE "researches" ADD COLUMN "searchCount" INTEGER NOT NULL DEFAULT 0;
