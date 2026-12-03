import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import { MailboxContentCipher } from '../platform/crypto/mailbox-content-cipher.js';

import type {
  FirstContactBodyCipher,
  FirstContactMessageIds,
} from './first-contact.ports.js';

/**
 * Generates the canonical Message-ID before the SMTP exchange.
 *
 * The identifier is persisted on the delivery attempt first, so a crash after
 * the server accepted the message leaves a durable record that can be matched
 * against a later Sent import and can never be silently re-sent.
 */
@Injectable()
export class RandomMessageIdFactory implements FirstContactMessageIds {
  create(senderAddress: string): string {
    const at = senderAddress.lastIndexOf('@');
    const domain =
      at > 0 && at < senderAddress.length - 1
        ? senderAddress.slice(at + 1).trim().toLowerCase()
        : 'localhost';

    return `${randomUUID()}@${domain}`;
  }
}

/** Reuses the existing AES-256-GCM envelope for the locally stored body. */
@Injectable()
export class FirstContactBodyCipherAdapter implements FirstContactBodyCipher {
  private readonly cipher = new MailboxContentCipher();

  encrypt(text: string): Uint8Array {
    return this.cipher.encrypt(text);
  }
}
