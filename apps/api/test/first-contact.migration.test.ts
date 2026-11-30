import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { defaultFirstContactOptions } from '../src/modules/first-contact/first-contact.options.js';
import { UnconfiguredFirstContactPolicyGate } from '../src/modules/first-contact/first-contact.policy.adapter.js';

function read(relativePath: string): string {
  return readFileSync(
    fileURLToPath(new URL(relativePath, import.meta.url)),
    'utf8',
  );
}

function exists(relativePath: string): boolean {
  return existsSync(fileURLToPath(new URL(relativePath, import.meta.url)));
}

const MIGRATION =
  '../prisma/migrations/20261129070000_add_first_contact_execution/migration.sql';

describe('first-contact migration and activation guards', () => {
  it('authors one additive migration for the execution, attempt, suppression and lock tables', () => {
    expect(exists(MIGRATION)).toBe(true);

    const sql = read(MIGRATION);

    for (const table of [
      'research_first_contact_executions',
      'research_first_contact_sends',
      'communication_suppressions',
      'first_contact_send_lock',
    ]) {
      expect(sql).toContain(`CREATE TABLE "${table}"`);
    }

    for (const value of [
      'ELIGIBLE',
      'SENDING',
      'SENT',
      'SKIPPED',
      'FAILED',
      'UNCERTAIN',
    ]) {
      expect(sql).toContain(
        `ALTER TYPE "RecipientQueueStatus" ADD VALUE '${value}'`,
      );
    }

    expect(sql).toContain('ADD COLUMN "skipReason" "RecipientSkipReason"');
    expect(sql).toContain('ADD COLUMN "evidenceSignature" TEXT');
    expect(sql).toContain('ADD COLUMN "evidenceMessageIds" TEXT[]');
    expect(sql).toContain('ADD COLUMN "lastAttemptAt" TIMESTAMP(3)');
    expect(sql).toContain('ADD COLUMN "attemptCount" INTEGER');
    expect(sql).toContain(
      'CREATE UNIQUE INDEX "research_first_contact_executions_researchId_key"',
    );
    expect(sql).toContain(
      'CREATE UNIQUE INDEX "communication_suppressions_scope_value_key"',
    );
    // The existing Message-ID identity boundary is what reconciles a later Sent
    // import with the locally persisted SMTP_SEND row.
    expect(read('../prisma/schema.prisma')).toContain(
      '@@unique([emailAccountId, identityKey])',
    );
  });

  it('contains no destructive statement', () => {
    const sql = read(MIGRATION).toUpperCase();

    for (const forbidden of [
      'DROP TABLE',
      'DROP COLUMN',
      'DROP TYPE',
      'TRUNCATE',
      'DELETE FROM',
      'ALTER COLUMN',
    ]) {
      expect(sql).not.toContain(forbidden);
    }
  });

  it('matches the Prisma schema models, enums and recipient fields', () => {
    const schema = read('../prisma/schema.prisma');

    for (const model of [
      'model ResearchFirstContactExecution',
      'model ResearchFirstContactSend',
      'model CommunicationSuppression',
      'model FirstContactSendLock',
    ]) {
      expect(schema).toContain(model);
    }

    for (const enumName of [
      'enum FirstContactStatus',
      'enum FirstContactStartMode',
      'enum FirstContactSendOutcome',
      'enum FirstContactDecision',
      'enum RecipientSkipReason',
      'enum CommunicationSuppressionScope',
      'enum CommunicationSuppressionReason',
    ]) {
      expect(schema).toContain(enumName);
    }

    expect(schema).toMatch(/model ResearchRecipient \{[\s\S]*decision/);
    expect(schema).toMatch(/model ResearchRecipient \{[\s\S]*evidenceSignature/);
    expect(schema).toMatch(/model ResearchRecipient \{[\s\S]*attemptCount/);
    expect(schema).toMatch(
      /firstContactSends\s+ResearchFirstContactSend\[\]/,
    );
  });

  it('wires the API while preserving disabled scheduling and the fail-closed policy', () => {
    const appModule = read('../src/app.module.ts');
    const moduleSource = read(
      '../src/modules/first-contact/first-contact.module.ts',
    );

    expect(appModule).toContain('FirstContactModule');
    expect(moduleSource).toContain('controllers:');
    expect(moduleSource).toContain('FirstContactController');
    expect(moduleSource).toContain('FirstContactSuppressionController');
    expect(moduleSource).not.toContain('LithuaniaB2BPolicyV2Gate');
    expect(
      exists('../src/modules/first-contact/first-contact.controller.ts'),
    ).toBe(true);
    expect(
      exists(
        '../src/modules/first-contact/first-contact.suppression.controller.ts',
      ),
    ).toBe(true);
    expect(defaultFirstContactOptions().schedulerEnabled).toBe(false);

    const policy = new UnconfiguredFirstContactPolicyGate();
    expect(policy.isConfigured()).toBe(false);
    expect(policy.version()).toBe('first-contact-v1');
    expect(policy.messageFooter()).toBeNull();
    expect(
      policy.assertLaunchAllowed({
        researchId: 'research-1',
        targetCountry: 'Lithuania',
        coverageAcknowledged: true,
      }),
    ).toMatchObject({ allowed: false, code: 'POLICY_NOT_CONFIGURED' });
    expect(
      policy.assertSendAllowed({
        researchId: 'research-1',
        targetCountry: 'Lithuania',
        recipient: {
          recipientId: 'recipient-1',
          domain: 'alpha.test',
          primaryEmail: 'sales@alpha.test',
          selectionReason: 'SALES_DEPARTMENT',
          companyName: null,
          legalName: null,
          country: null,
          qualificationDecision: null,
        },
      }),
    ).toMatchObject({ allowed: false, code: 'POLICY_NOT_CONFIGURED' });
  });
});
