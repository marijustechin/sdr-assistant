import { Buffer } from 'node:buffer';
import { describe, expect, it } from 'vitest';

import { imapFingerprint } from '../src/modules/mailbox-sync/mailbox-account.js';
import { MailboxContentCipher } from '../src/modules/platform/crypto/mailbox-content-cipher.js';
import { discoverMailboxFolders } from '../src/modules/mailbox-sync/mailbox-folder-discovery.js';
import { parseReferencesHeader } from '../src/modules/mailbox-sync/imap-mailbox.reader.js';
import {
  collectAttachmentMetadata,
  htmlToText,
  normalizeParticipants,
  normalizeSubject,
  selectTextPart,
  truncateTextToUtf8Bytes,
} from '../src/modules/mailbox-sync/mailbox-message.body.js';
import {
  buildIdentityKey,
  buildThreadKey,
  canonicalizeMessageId,
  canonicalizeReferences,
} from '../src/modules/mailbox-sync/mailbox-message.identity.js';
import { TEST_CIPHER_KEY } from './mailbox-sync.test-helpers.js';

describe('message identity and threading', () => {
  it('canonicalizes Message-IDs and drops brackets', () => {
    expect(canonicalizeMessageId(' <ABC@example.test> ')).toBe(
      'ABC@example.test',
    );
    expect(canonicalizeMessageId('plain@example.test')).toBe(
      'plain@example.test',
    );
    expect(canonicalizeMessageId('')).toBeNull();
    expect(canonicalizeMessageId(null)).toBeNull();
  });

  it('deduplicates references and caps them', () => {
    expect(
      canonicalizeReferences(
        ['<a@x>', 'a@x', '<b@x>', '<c@x>'],
        2,
      ),
    ).toEqual(['a@x', 'b@x']);
  });

  it('uses Message-ID as the strong identity and a stable synthetic fallback', () => {
    const base = {
      messageId: '<a@example.test>',
      fromAddress: 'sales@example.test',
      toAddresses: ['buyer@example.test'],
      subject: 'Offer',
      sentAt: new Date('2026-01-01T00:00:00.000Z'),
      sizeBytes: 100,
      fallbackLocation: 'INBOX:1:1',
    };

    expect(buildIdentityKey(base)).toBe('mid:a@example.test');
    expect(
      buildIdentityKey({ ...base, messageId: '<a@example.test>', subject: 'Other' }),
    ).toBe('mid:a@example.test');

    const noId = { ...base, messageId: null };
    const first = buildIdentityKey(noId);
    const second = buildIdentityKey({ ...noId, fallbackLocation: 'SENT:2:2' });
    expect(first.startsWith('gen:')).toBe(true);
    expect(second).toBe(first);

    const empty = {
      ...base,
      messageId: null,
      fromAddress: '',
      toAddresses: [],
      subject: '',
      sentAt: null,
      sizeBytes: null,
    };
    expect(
      buildIdentityKey({ ...empty, fallbackLocation: 'INBOX:1:1' }),
    ).not.toBe(
      buildIdentityKey({ ...empty, fallbackLocation: 'INBOX:1:2' }),
    );
  });

  it('threads by root reference, then In-Reply-To, then own identity', () => {
    expect(
      buildThreadKey('mid:own', 'own@example.test', 'mid:reply', [
        'root@example.test',
        'reply@example.test',
      ]),
    ).toBe('root@example.test');
    expect(
      buildThreadKey('mid:own', 'own@example.test', 'reply@example.test', []),
    ).toBe('reply@example.test');
    expect(
      buildThreadKey('mid:own', 'own@example.test', null, []),
    ).toBe('own@example.test');
    expect(buildThreadKey('gen:synthetic', null, null, [])).toBe(
      'gen:synthetic',
    );
  });
});

describe('body part selection', () => {
  it('prefers text/plain in a multipart/alternative message', () => {
    const part = selectTextPart({
      type: 'multipart/alternative',
      childNodes: [
        { part: '1', type: 'text/html' },
        { part: '2', type: 'text/plain' },
      ],
    });

    expect(part).toEqual({
      part: '2',
      format: 'TEXT_PLAIN',
      sizeBytes: null,
    });
  });

  it('falls back to text/html and skips attachments', () => {
    expect(
      selectTextPart({
        type: 'multipart/mixed',
        childNodes: [
          {
            part: '1',
            type: 'text/plain',
            disposition: 'attachment',
            filename: 'notes.txt',
          },
          { part: '2', type: 'text/html' },
        ],
      }),
    ).toEqual({ part: '2', format: 'TEXT_HTML', sizeBytes: null });
  });

  it('returns null for an encrypted payload and for a message without text', () => {
    expect(
      selectTextPart({
        type: 'multipart/encrypted',
        childNodes: [{ part: '1', type: 'text/plain' }],
      }),
    ).toBeNull();
    expect(
      selectTextPart({
        type: 'application/pdf',
        disposition: 'attachment',
        filename: 'offer.pdf',
      }),
    ).toBeNull();
  });

  it('collects attachment metadata without content and caps the list', () => {
    const attachments = collectAttachmentMetadata(
      {
        type: 'multipart/mixed',
        childNodes: [
          { part: '1', type: 'text/plain' },
          {
            part: '2',
            type: 'application/pdf',
            disposition: 'attachment',
            filename: '../offer.pdf',
            size: 1234,
          },
          {
            part: '3',
            type: 'image/png',
            filename: 'logo.png',
            size: 99,
          },
          {
            part: '4',
            type: 'text/csv',
            disposition: 'attachment',
            filename: 'contacts.csv',
          },
        ],
      },
      2,
    );

    expect(attachments).toEqual([
      {
        filename: 'offer.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 1234,
      },
      { filename: 'logo.png', mimeType: 'image/png', sizeBytes: 99 },
    ]);
  });
});

describe('text extraction and normalization', () => {
  it('converts HTML to readable text without scripts or styles', () => {
    const text = htmlToText(
      '<html><head><style>.x{color:red}</style></head><body>' +
        '<p>Hello&nbsp;<b>world</b>&amp; team</p><script>alert(1)</script>' +
        '<div>Second line&#33;</div></body></html>',
    );

    expect(text).toContain('Hello world & team');
    expect(text).toContain('Second line!');
    expect(text).not.toContain('color:red');
    expect(text).not.toContain('alert');
  });

  it('truncates without splitting a multi-byte character', () => {
    const result = truncateTextToUtf8Bytes('aaa€bbb', 5);

    expect(result.truncated).toBe(true);
    expect(result.text).toBe('aaa');
    expect(Buffer.byteLength(result.text, 'utf8')).toBeLessThanOrEqual(5);
  });

  it('normalizes participants and subjects', () => {
    expect(
      normalizeParticipants(
        [
          { name: ' Sales ', address: 'SALES@Example.Test' },
          { name: null, address: 'sales@example.test' },
          { name: 'Buyer', address: ' buyer@example.test ' },
        ],
        10,
      ),
    ).toEqual([
      { name: 'Sales', address: 'sales@example.test' },
      { name: 'Buyer', address: 'buyer@example.test' },
    ]);

    expect(normalizeSubject('  Re: offer\r\nnext  ', 200)).toBe(
      'Re: offer next',
    );
  });
});

describe('folder discovery and references', () => {
  const descriptor = (
    overrides: Partial<{
      path: string;
      name: string;
      specialUse: string | null;
      specialUseSource: string | null;
      selectable: boolean;
    }> = {},
  ) => ({
    path: 'INBOX',
    name: 'INBOX',
    specialUse: null,
    specialUseSource: null,
    selectable: true,
    ...overrides,
  });

  it('finds INBOX by path and Sent by special-use only', () => {
    const discovery = discoverMailboxFolders([
      descriptor({ path: 'INBOX', name: 'INBOX' }),
      descriptor({
        path: 'Sent Items',
        name: 'Sent Items',
        specialUse: '\\Sent',
        specialUseSource: 'extension',
      }),
      descriptor({
        path: 'Drafts',
        name: 'Drafts',
        specialUse: '\\Drafts',
        specialUseSource: 'extension',
      }),
      descriptor({
        path: 'Secret',
        name: 'Secret',
        selectable: false,
      }),
    ]);

    expect(discovery.inbox?.path).toBe('INBOX');
    expect(discovery.sent?.path).toBe('Sent Items');
  });

  it('returns no Sent folder rather than guessing from a name', () => {
    const discovery = discoverMailboxFolders([
      descriptor({ path: 'INBOX', name: 'INBOX' }),
      descriptor({ path: 'Sent by hand', name: 'Sent by hand' }),
    ]);

    expect(discovery.sent).toBeNull();
  });

  it('parses a folded References header', () => {
    const references = parseReferencesHeader(
      Buffer.from(
        'References: <root@example.test>\r\n <reply@example.test>\r\n',
        'utf8',
      ),
    );

    expect(references).toEqual([
      'root@example.test',
      'reply@example.test',
    ]);
  });
});

describe('account fingerprint and body cipher', () => {
  const account = {
    imapHost: 'IMAP.Example.Test',
    imapPort: 993,
    imapSecurity: 'TLS' as const,
    imapUsername: 'user',
  };

  it('changes only when the configured mailbox changes', () => {
    const base = imapFingerprint(account);

    expect(
      imapFingerprint({ ...account, imapHost: 'imap.example.test' }),
    ).toBe(base);
    expect(imapFingerprint({ ...account, imapPort: 143 })).not.toBe(base);
    expect(imapFingerprint({ ...account, imapUsername: 'other' })).not.toBe(
      base,
    );
    expect(
      imapFingerprint({ ...account, imapSecurity: 'STARTTLS' }),
    ).not.toBe(base);
  });

  it('encrypts and decrypts the body with the existing envelope', () => {
    const cipher = new MailboxContentCipher(TEST_CIPHER_KEY);
    const ciphertext = cipher.encrypt('Synthetic offer body');

    expect(Buffer.from(ciphertext).toString('utf8')).not.toContain(
      'Synthetic offer body',
    );
    expect(cipher.decrypt(ciphertext)).toBe('Synthetic offer body');
  });
});
