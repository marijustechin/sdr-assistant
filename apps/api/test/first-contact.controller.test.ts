import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it, vi } from 'vitest';

import { CreateSuppressionDto } from '../src/modules/first-contact/dto/create-suppression.dto.js';
import { StartFirstContactDto } from '../src/modules/first-contact/dto/start-first-contact.dto.js';
import { FirstContactController } from '../src/modules/first-contact/first-contact.controller.js';
import type { FirstContactRecipientCheckService } from '../src/modules/first-contact/first-contact.recipient-check.service.js';
import { UnconfiguredFirstContactPolicyGate } from '../src/modules/first-contact/first-contact.policy.adapter.js';
import type { FirstContactService } from '../src/modules/first-contact/first-contact.service.js';
import { FirstContactSuppressionController } from '../src/modules/first-contact/first-contact.suppression.controller.js';
import type {
  FirstContactStateView,
  SuppressionRecord,
} from '../src/modules/first-contact/first-contact.types.js';

const STATE: FirstContactStateView = {
  execution: null,
  counts: {
    PREPARED: 3,
    ELIGIBLE: 0,
    SENDING: 0,
    SENT: 0,
    SKIPPED: 0,
    FAILED: 0,
    UNCERTAIN: 0,
  },
  readiness: {
    researchCompleted: true,
    publishedRunId: 'run-1',
    recipientsPrepared: true,
    recipientCount: 3,
    account: {
      id: 'account-1',
      name: 'Outreach mailbox',
      emailAddress: 'sales@example.test',
      enabled: true,
      smtpVerificationStatus: 'VERIFIED',
    },
    initialEmailConfigured: true,
    attachmentCount: 0,
    policyConfigured: false,
    blockingReasons: ['POLICY_NOT_CONFIGURED'],
  },
  suppressionCount: 0,
  coverage: null,
};

const SUPPRESSION: SuppressionRecord = {
  id: 'suppression-1',
  scope: 'DOMAIN',
  value: 'alpha.test',
  reason: 'MANUAL',
  note: null,
  sourceMessageId: null,
  createdAt: new Date('2026-11-29T08:00:00.000Z'),
};

function stubService() {
  return {
    getState: vi.fn(async () => STATE),
    start: vi.fn(async () => STATE),
    pause: vi.fn(async () => STATE),
    resume: vi.fn(async () => STATE),
    cancel: vi.fn(async () => STATE),
    listSuppressions: vi.fn(async () => [SUPPRESSION]),
    addSuppression: vi.fn(async () => SUPPRESSION),
    removeSuppression: vi.fn(async () => undefined),
  };
}

function stubCheckService() {
  const state = { check: null };
  return {
    get: vi.fn(async () => state),
    start: vi.fn(async () => state),
  };
}

async function dtoErrors<T extends object>(
  type: new () => T,
  payload: Record<string, unknown>,
) {
  const instance = plainToInstance(type, payload);

  return validate(instance);
}

describe('first-contact API controllers', () => {
  it('returns the execution state view', async () => {
    const service = stubService();
    const controller = new FirstContactController(
      service as unknown as FirstContactService,
      stubCheckService() as unknown as FirstContactRecipientCheckService,
    );

    await expect(controller.getState('research-1')).resolves.toBe(STATE);
    expect(service.getState).toHaveBeenCalledWith('research-1');
  });

  it('maps start-now and scheduled-start payloads to the service', async () => {
    const service = stubService();
    const controller = new FirstContactController(
      service as unknown as FirstContactService,
      stubCheckService() as unknown as FirstContactRecipientCheckService,
    );

    await controller.start('research-1', {
      mode: 'NOW',
      intervalMinutes: 5,
      acknowledgeCoverage: true,
    });
    expect(service.start).toHaveBeenCalledWith({
      researchId: 'research-1',
      mode: 'NOW',
      scheduledAt: null,
      intervalMinutes: 5,
      acknowledgeCoverage: true,
    });

    await controller.start('research-1', {
      mode: 'SCHEDULED',
      scheduledAt: '2026-11-29T10:30:00.000Z',
      intervalMinutes: 15,
      acknowledgeCoverage: true,
    });
    expect(service.start).toHaveBeenLastCalledWith({
      researchId: 'research-1',
      mode: 'SCHEDULED',
      scheduledAt: new Date('2026-11-29T10:30:00.000Z'),
      intervalMinutes: 15,
      acknowledgeCoverage: true,
    });
  });

  it('delegates pause, resume and cancel', async () => {
    const service = stubService();
    const controller = new FirstContactController(
      service as unknown as FirstContactService,
      stubCheckService() as unknown as FirstContactRecipientCheckService,
    );

    await controller.pause('research-1');
    await controller.resume('research-1');
    await controller.cancel('research-1');

    expect(service.pause).toHaveBeenCalledWith('research-1');
    expect(service.resume).toHaveBeenCalledWith('research-1');
    expect(service.cancel).toHaveBeenCalledWith('research-1');
  });

  it('delegates the read-only recipient check', async () => {
    const service = stubService();
    const check = stubCheckService();
    const controller = new FirstContactController(
      service as unknown as FirstContactService,
      check as unknown as FirstContactRecipientCheckService,
    );

    await expect(controller.getRecipientCheck('research-1')).resolves.toEqual({
      check: null,
    });
    await expect(controller.checkRecipients('research-1')).resolves.toEqual({
      check: null,
    });
    expect(check.get).toHaveBeenCalledWith('research-1');
    expect(check.start).toHaveBeenCalledWith('research-1');
  });

  it('manages the global suppression list', async () => {
    const service = stubService();
    const controller = new FirstContactSuppressionController(
      service as unknown as FirstContactService,
    );

    await expect(controller.list()).resolves.toEqual([SUPPRESSION]);
    await expect(
      controller.add({
        scope: 'DOMAIN',
        value: ' Alpha.TEST ',
        note: 'Manual',
      }),
    ).resolves.toBe(SUPPRESSION);
    expect(service.addSuppression).toHaveBeenCalledWith({
      scope: 'DOMAIN',
      value: ' Alpha.TEST ',
      note: 'Manual',
    });
    await expect(controller.remove('suppression-1')).resolves.toEqual({
      removed: true,
    });
    expect(service.removeSuppression).toHaveBeenCalledWith('suppression-1');
  });

  it('validates the start payload', async () => {
    const valid = await dtoErrors(StartFirstContactDto, {
      mode: 'NOW',
      intervalMinutes: 5,
      acknowledgeCoverage: true,
    });
    expect(valid).toHaveLength(0);

    for (const intervalMinutes of [0, 121, 2.5]) {
      const errors = await dtoErrors(StartFirstContactDto, {
        mode: 'NOW',
        intervalMinutes,
        acknowledgeCoverage: true,
      });
      expect(errors.some((error) => error.property === 'intervalMinutes')).toBe(
        true,
      );
    }

    const invalidMode = await dtoErrors(StartFirstContactDto, {
      mode: 'LATER',
      intervalMinutes: 5,
      acknowledgeCoverage: true,
    });
    expect(invalidMode.some((error) => error.property === 'mode')).toBe(true);

    const missingAcknowledgement = await dtoErrors(StartFirstContactDto, {
      mode: 'NOW',
      intervalMinutes: 5,
    });
    expect(
      missingAcknowledgement.some(
        (error) => error.property === 'acknowledgeCoverage',
      ),
    ).toBe(true);

    const invalidInstant = await dtoErrors(StartFirstContactDto, {
      mode: 'SCHEDULED',
      scheduledAt: 'tomorrow morning',
      intervalMinutes: 5,
      acknowledgeCoverage: true,
    });
    expect(
      invalidInstant.some((error) => error.property === 'scheduledAt'),
    ).toBe(true);
  });

  it('validates the suppression payload', async () => {
    const valid = await dtoErrors(CreateSuppressionDto, {
      scope: 'EMAIL',
      value: 'owner@example.test',
    });
    expect(valid).toHaveLength(0);

    const invalidScope = await dtoErrors(CreateSuppressionDto, {
      scope: 'PERSON',
      value: 'owner@example.test',
    });
    expect(invalidScope.some((error) => error.property === 'scope')).toBe(true);

    const emptyValue = await dtoErrors(CreateSuppressionDto, {
      scope: 'EMAIL',
      value: '',
    });
    expect(emptyValue.some((error) => error.property === 'value')).toBe(true);
  });

  it('keeps the default sending policy fail-closed', () => {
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
