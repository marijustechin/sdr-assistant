import { Buffer } from 'node:buffer';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { EMAIL_ACCOUNT_ENCRYPTION_KEY_ENV, encryptCredential } from '../src/modules/platform/crypto/credential-encryption.js';
import { FirstContactDeliveryAdapter } from '../src/modules/first-contact/first-contact.delivery.adapter.js';
import type { FirstContactSentCopyPort } from '../src/modules/first-contact/first-contact.ports.js';
import type { MailDestinationResolver } from '../src/modules/platform/mail/mail-destination.js';
import type { ComposedOutreachEmail } from '../src/modules/outreach-email/outreach-email.types.js';

const key = Buffer.alloc(32, 7);
const previousKey = process.env[EMAIL_ACCOUNT_ENCRYPTION_KEY_ENV];
const sentAt = new Date('2026-12-01T10:00:00.000Z');
const rawMessage = new Uint8Array(Buffer.from('original-mime'));
const message: ComposedOutreachEmail = {
  from: { name: 'Sender', address: 'sales@example.test' },
  to: 'buyer@example.test',
  subject: 'Offer',
  text: 'Body',
  html: '<div>Body</div>',
  messageId: '<fixed-id@example.test>',
  attachments: [],
};
const account = {
  id: 'account-1',
  emailAddress: 'sales@example.test',
  senderName: 'Sender',
  enabled: true,
  smtpHost: 'smtp.example.test',
  smtpPort: 465,
  smtpSecurity: 'TLS' as const,
  smtpUsername: 'smtp-user',
  smtpPasswordEncrypted: encryptCredential('smtp-secret', key),
  smtpVerificationStatus: 'VERIFIED' as const,
};
const resolver: MailDestinationResolver = {
  resolve: async (host) => ({
    host,
    address: '203.0.113.10',
    family: 4,
  }),
};

beforeAll(() => {
  process.env[EMAIL_ACCOUNT_ENCRYPTION_KEY_ENV] = key.toString('base64');
});

afterAll(() => {
  if (previousKey === undefined) {
    delete process.env[EMAIL_ACCOUNT_ENCRYPTION_KEY_ENV];
  } else {
    process.env[EMAIL_ACCOUNT_ENCRYPTION_KEY_ENV] = previousKey;
  }
});

function adapterWithSentCopy(
  sentCopy: FirstContactSentCopyPort,
): FirstContactDeliveryAdapter {
  return new FirstContactDeliveryAdapter(
    resolver,
    {
      send: async () => ({
        status: 'SENT',
        rawMessage,
        sentAt,
      }),
    },
    sentCopy,
  );
}

describe('first-contact Sent copy', () => {
  it('appends the exact accepted MIME to the assigned account Sent folder', async () => {
    const calls: Parameters<FirstContactSentCopyPort['append']>[0][] = [];
    const adapter = adapterWithSentCopy({
      append: async (input) => {
        calls.push(input);
        return { status: 'SAVED' };
      },
    });

    const result = await adapter.send({
      researchId: 'commercial-research',
      account: account as never,
      message,
    });

    expect(result.outcome).toBe('SENT');
    expect(calls).toEqual([
      {
        emailAccountId: 'account-1',
        rfcMessageId: 'fixed-id@example.test',
        rawMessage,
        sentAt,
      },
    ]);
  });

  it('keeps the SMTP outcome when the Sent append fails', async () => {
    const adapter = adapterWithSentCopy({
      append: async () => ({
        status: 'FAILED',
        failureCode: 'IMAP_APPEND_FAILED',
      }),
    });

    const result = await adapter.send({
      researchId: 'commercial-research',
      account: account as never,
      message,
    });

    expect(result).toEqual({
      outcome: 'SENT',
      failureCode: null,
      failureMessage: null,
    });
  });
});
