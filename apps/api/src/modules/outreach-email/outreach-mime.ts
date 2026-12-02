import { Buffer } from 'node:buffer';

import MailComposer from 'nodemailer/lib/mail-composer/index.js';

import type { ComposedOutreachEmail } from './outreach-email.types.js';

/**
 * Compiles the exact RFC 5322 message once, before SMTP. The same bytes are
 * handed to the SMTP DATA phase and, after acceptance, appended to Sent, so the
 * saved copy keeps the original Message-ID, Date and MIME structure.
 */
export async function compileOutreachMime(
  message: ComposedOutreachEmail,
  sentAt: Date,
): Promise<Buffer> {
  const composer = new MailComposer({
    from: {
      name: message.from.name,
      address: message.from.address,
    },
    to: message.to,
    subject: message.subject,
    text: message.text,
    html: message.html,
    ...(message.messageId === undefined
      ? {}
      : { messageId: message.messageId }),
    date: sentAt,
    attachments: message.attachments.map((attachment) => ({
      filename: attachment.filename,
      content: Buffer.from(attachment.content),
      contentType: attachment.contentType,
    })),
  });

  const compiled = composer.compile();
  const chunks: Buffer[] = [];

  for await (const chunk of compiled.createReadStream()) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }

  return Buffer.concat(chunks);
}
