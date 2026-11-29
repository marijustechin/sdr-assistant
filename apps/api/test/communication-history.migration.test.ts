import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migrationUrl = new URL(
  '../prisma/migrations/20261128213000_add_communication_history_index/migration.sql',
  import.meta.url,
);
const schemaUrl = new URL('../prisma/schema.prisma', import.meta.url);

const migration = readFileSync(migrationUrl, 'utf8');
const schema = readFileSync(schemaUrl, 'utf8');

describe('SDR-011.6 additive communication-history migration', () => {
  it('creates one normalized thread counterpart table and its lookup indexes', () => {
    expect(migration).toContain('CREATE TABLE "communication_thread_counterparties"');
    expect(migration).toContain(
      'CREATE UNIQUE INDEX "communication_thread_counterparties_emailAccountId_threadKey_address_key"',
    );
    expect(migration).toContain(
      'CREATE INDEX "communication_thread_counterparties_domain_idx"',
    );
    expect(migration).toContain(
      'CREATE INDEX "communication_thread_counterparties_address_idx"',
    );
    expect(migration).toContain(
      'CREATE INDEX "communication_thread_counterparties_emailAccountId_threadKey_idx"',
    );
    expect(migration).toContain(
      'FOREIGN KEY ("emailAccountId") REFERENCES "email_accounts"("id")',
    );
  });

  it('is additive only and does not introduce a research association', () => {
    expect(migration).not.toMatch(/\bDROP\s+(TABLE|TYPE|INDEX|COLUMN)\b/i);
    expect(migration).not.toMatch(/\bDELETE\s+FROM\b/i);
    expect(migration).not.toMatch(/\bTRUNCATE\b/i);
    expect(migration).not.toContain('researchId');
    expect(migration).not.toContain('research_recipients');
  });

  it('keeps the Prisma schema in sync with the migration', () => {
    expect(schema).toContain('model CommunicationThreadCounterparty {');
    expect(schema).toContain(
      '@@map("communication_thread_counterparties")',
    );
    expect(schema).toContain(
      '@@unique([emailAccountId, threadKey, address])',
    );
    expect(schema).toContain('@@index([domain])');
    expect(schema).toContain('@@index([address])');
    expect(schema).toContain('outboundCount   Int      @default(0)');
    expect(schema).toContain('inboundCount    Int      @default(0)');
    expect(schema).toContain(
      'communicationThreadCounterparties CommunicationThreadCounterparty[]',
    );
  });
});
