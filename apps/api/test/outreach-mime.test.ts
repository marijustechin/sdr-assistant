import { describe, expect, it } from 'vitest';

import { compileOutreachMime } from '../src/modules/outreach-email/outreach-mime.js';
import type { ComposedOutreachEmail } from '../src/modules/outreach-email/outreach-email.types.js';
import {
  NodemailerSmtpMailSender,
  type SmtpSendTransportFactory,
} from '../src/modules/outreach-email/smtp-mail-sender.js';

const message: ComposedOutreachEmail = {
  from: { name: 'Sender Name', address: 'sales@example.test' },
  to: 'buyer@example.test',
  subject: 'Cladding offer',
  text: 'Plain body',
  html: '<div>HTML body</div>',
  messageId: '<fixed-id@example.test>',
  attachments: [
    {
      filename: 'price-list.txt',
      contentType: 'text/plain',
      content: new Uint8Array(Buffer.from('attachment-body')),
    },
  ],
};

describe('outreach MIME compiler', () => {
  it('compiles one original MIME message with fixed headers, body and attachment', async () => {
    const sentAt = new Date('2026-12-01T10:00:00.000Z');
    const raw = await compileOutreachMime(message, sentAt);
    const text = Buffer.from(raw).toString('utf8');

    expect(raw.length).toBeGreaterThan(0);
    expect(text).toContain('From: Sender Name <sales@example.test>');
    expect(text).toContain('To: buyer@example.test');
    expect(text).toContain('Subject: Cladding offer');
    expect(text).toContain('Message-ID: <fixed-id@example.test>');
    expect(text).toMatch(/^Date: .+2026/m);
    expect(text).toContain('Plain body');
    expect(text).toContain('HTML body');
    expect(text).toContain('price-list.txt');
    expect(text).toContain('YXR0YWNobWVudC1ib2R5');
  });

  it('sends those exact bytes through SMTP and returns them for the Sent copy', async () => {
    let sentMail: { raw?: Uint8Array; envelope?: unknown } | null = null;
    const createTransport: SmtpSendTransportFactory = () => ({
      sendMail: async (mail) => {
        sentMail = mail as never;
        return { accepted: ['buyer@example.test'], rejected: [] } as never;
      },
      close: () => {},
    });
    const sender = new NodemailerSmtpMailSender(createTransport);

    const result = await sender.send(message, {
      host: 'smtp.example.test',
      address: '203.0.113.10',
      port: 465,
      security: 'TLS',
      username: 'smtp-user',
      password: 'smtp-secret',
    });

    expect(result.status).toBe('SENT');
    expect(sentMail).not.toBeNull();
    expect(Buffer.from(sentMail!.raw ?? [])).toEqual(
      Buffer.from(result.status === 'SENT' ? result.rawMessage : []),
    );
    expect(sentMail!.envelope).toEqual({
      from: 'sales@example.test',
      to: 'buyer@example.test',
    });
  });
});
