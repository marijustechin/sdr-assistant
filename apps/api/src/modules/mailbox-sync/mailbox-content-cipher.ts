import { Buffer } from 'node:buffer';

import {
  decryptCredential,
  encryptCredential,
  readEncryptionKey,
} from '../email-accounts/credential-encryption.js';

/**
 * Body encryption for the communication history. It reuses the existing
 * AES-256-GCM envelope and key that protect email-account credentials; the
 * ciphertext is stored as UTF-8 bytes and has the same `v1.<iv>.<tag>.<data>`
 * shape. No plaintext body is ever written.
 */
export interface MailboxBodyCipher {
  encrypt(text: string): Uint8Array;
  decrypt(payload: Uint8Array): string;
}

export class MailboxContentCipher implements MailboxBodyCipher {
  constructor(private readonly key?: Buffer) {}

  private resolveKey(): Buffer {
    return this.key ?? readEncryptionKey();
  }

  encrypt(text: string): Uint8Array {
    return Buffer.from(encryptCredential(text, this.resolveKey()), 'utf8');
  }

  decrypt(payload: Uint8Array): string {
    return decryptCredential(
      Buffer.from(payload).toString('utf8'),
      this.resolveKey(),
    );
  }
}
