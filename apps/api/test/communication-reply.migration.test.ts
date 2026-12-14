import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migrationUrl = new URL(
  '../prisma/migrations/20261212214500_add_communication_replies/migration.sql',
  import.meta.url,
);
const schemaUrl = new URL('../prisma/schema.prisma', import.meta.url);

const migration = readFileSync(migrationUrl, 'utf8');
const schema = readFileSync(schemaUrl, 'utf8');

describe('SDR-019 additive reply migration', () => {
  it('adds product decisions and the reply table with its constraints', () => {
    expect(migration).toContain(
      'ALTER TYPE "FirstContactDecision" ADD VALUE IF NOT EXISTS \'SAME_PRODUCT\'',
    );
    expect(migration).toContain(
      'ALTER TYPE "FirstContactDecision" ADD VALUE IF NOT EXISTS \'DIFFERENT_PRODUCT\'',
    );
    expect(migration).toContain(
      'CREATE TYPE "CommunicationReplyCategory" AS ENUM',
    );
    expect(migration).toContain(
      'CREATE TYPE "CommunicationReplyStatus" AS ENUM',
    );
    expect(migration).toContain('CREATE TABLE "communication_replies"');
    expect(migration).toContain(
      'CREATE UNIQUE INDEX "communication_replies_messageId_key"',
    );
    expect(migration).toContain(
      'CREATE INDEX "communication_replies_researchId_category_idx"',
    );
    expect(migration).toContain(
      'CREATE INDEX "communication_replies_status_lastAttemptAt_idx"',
    );
    expect(migration).toContain(
      'FOREIGN KEY ("messageId") REFERENCES "communication_messages"("id")',
    );
    expect(migration).toContain(
      'FOREIGN KEY ("researchId") REFERENCES "researches"("id")',
    );
    expect(migration).toContain(
      'FOREIGN KEY ("sendId") REFERENCES "research_first_contact_sends"("id")',
    );
  });

  it('is additive only', () => {
    expect(migration).not.toMatch(/\bDROP\s+(TABLE|TYPE|INDEX|COLUMN)\b/i);
    expect(migration).not.toMatch(/\bDELETE\s+FROM\b/i);
    expect(migration).not.toMatch(/\bTRUNCATE\b/i);
    expect(migration).not.toMatch(/\bALTER\s+TABLE\b.*\bDROP\b/i);
  });

  it('keeps the Prisma model in sync', () => {
    expect(schema).toContain('model CommunicationReply {');
    expect(schema).toContain('@@map("communication_replies")');
    expect(schema).toMatch(/messageId\s+String\s+@unique/);
    expect(schema).toContain('communicationReplies CommunicationReply[]');
    expect(schema).toContain('reply CommunicationReply?');
    expect(schema).toContain('replies CommunicationReply[]');
    expect(schema).toContain('enum CommunicationReplyCategory {');
    expect(schema).toContain('enum CommunicationReplyStatus {');
    expect(schema).toContain('SAME_PRODUCT');
    expect(schema).toContain('DIFFERENT_PRODUCT');
  });
});
