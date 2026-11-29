import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migrationUrl = new URL(
  '../prisma/migrations/20261128224500_add_communication_semantic_assessments/migration.sql',
  import.meta.url,
);
const schemaUrl = new URL('../prisma/schema.prisma', import.meta.url);

const migration = readFileSync(migrationUrl, 'utf8');
const schema = readFileSync(schemaUrl, 'utf8');

describe('SDR-011.10 additive semantic-assessment migration', () => {
  it('creates the assessment enum/table, unique key and lookup index', () => {
    expect(migration).toContain(
      'CREATE TYPE "SemanticPreviousContactDecision" AS ENUM',
    );
    expect(migration).toContain(
      'CREATE TABLE "communication_semantic_assessments"',
    );
    expect(migration).toContain(
      'CREATE UNIQUE INDEX "communication_semantic_assessments_researchId_companyDomain_key"',
    );
    expect(migration).toContain(
      'CREATE INDEX "communication_semantic_assessments_inputFingerprint_idx"',
    );
    expect(migration).toContain(
      'FOREIGN KEY ("researchId") REFERENCES "researches"("id")',
    );
  });

  it('is additive and stores no message body, address or attachment column', () => {
    expect(migration).not.toMatch(/\bDROP\s+(TABLE|TYPE|INDEX|COLUMN)\b/i);
    expect(migration).not.toMatch(/\bDELETE\s+FROM\b/i);
    expect(migration).not.toMatch(/\bTRUNCATE\b/i);
    expect(migration).not.toMatch(/"bodyCiphertext"|"body"|"address"/);
    expect(migration).not.toContain('communication_messages');
  });

  it('keeps the Prisma model in sync', () => {
    expect(schema).toContain('model CommunicationSemanticAssessment {');
    expect(schema).toContain(
      '@@map("communication_semantic_assessments")',
    );
    expect(schema).toContain(
      '@@unique([researchId, companyDomain])',
    );
    expect(schema).toContain('decision               SemanticPreviousContactDecision');
    expect(schema).toContain('skipRecommendation     Boolean');
    expect(schema).toContain('inputFingerprint       String');
    expect(schema).toContain(
      'semanticAssessments CommunicationSemanticAssessment[]',
    );
    expect(schema).toContain('enum SemanticPreviousContactDecision {');
  });
});
