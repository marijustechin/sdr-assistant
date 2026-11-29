import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migrationUrl = new URL(
  '../prisma/migrations/20261128193000_add_mailbox_sync/migration.sql',
  import.meta.url,
);
const schemaUrl = new URL('../prisma/schema.prisma', import.meta.url);

const migration = readFileSync(migrationUrl, 'utf8');
const schema = readFileSync(schemaUrl, 'utf8');

describe('SDR-011.2 additive migration', () => {
  it('creates the three persistence tables and their identity indexes', () => {
    expect(migration).toContain('CREATE TABLE "mailbox_sync_accounts"');
    expect(migration).toContain('CREATE TABLE "mailbox_sync_folders"');
    expect(migration).toContain('CREATE TABLE "communication_messages"');

    expect(migration).toContain(
      'CREATE UNIQUE INDEX "mailbox_sync_accounts_emailAccountId_key"',
    );
    expect(migration).toContain(
      'CREATE UNIQUE INDEX "mailbox_sync_folders_emailAccountId_role_key"',
    );
    expect(migration).toContain(
      'CREATE UNIQUE INDEX "communication_messages_emailAccountId_identityKey_key"',
    );
  });

  it('stores UID state as BIGINT and the encrypted body as BYTEA', () => {
    expect(migration).toContain('"uidValidity" BIGINT');
    expect(migration).toContain('"lastUid" BIGINT NOT NULL DEFAULT 0');
    expect(migration).toContain('"uidNext" BIGINT');
    expect(migration).toContain('"uid" BIGINT');
    expect(migration).toContain('"bodyCiphertext" BYTEA');
    expect(migration).toContain('"bodyChars" INTEGER');
    expect(migration).toContain('"attachments" JSONB NOT NULL DEFAULT \'[]\'');
  });

  it('is additive only', () => {
    expect(migration).not.toMatch(/\bDROP\s+(TABLE|TYPE|INDEX|COLUMN)\b/i);
    expect(migration).not.toMatch(/\bDELETE\s+FROM\b/i);
    expect(migration).not.toMatch(/\bTRUNCATE\b/i);
    expect(migration).not.toMatch(/\bALTER\s+TABLE\b[\s\S]*?\bDROP\b/i);
  });

  it('keeps the Prisma schema in sync with the migration', () => {
    expect(schema).toContain('model MailboxSyncAccount {');
    expect(schema).toContain('model MailboxSyncFolder {');
    expect(schema).toContain('model CommunicationMessage {');
    expect(schema).toContain('@@map("mailbox_sync_accounts")');
    expect(schema).toContain('@@map("mailbox_sync_folders")');
    expect(schema).toContain('@@map("communication_messages")');
    expect(schema).toContain('@@unique([emailAccountId, identityKey])');
    expect(schema).toContain('bodyCiphertext  Bytes?');
    expect(schema).toContain('CommunicationMessageSource');
    expect(schema).toContain('SMTP_SEND');
  });
});
