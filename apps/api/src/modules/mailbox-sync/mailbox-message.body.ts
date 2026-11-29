import { Buffer } from 'node:buffer';

import type {
  MailboxAttachmentMetadata,
  MailboxBodyNode,
  MailboxParticipant,
  MailboxTextPart,
} from './mailbox-sync.types.js';

function isMultipart(node: MailboxBodyNode): boolean {
  return Array.isArray(node.childNodes) && node.childNodes.length > 0;
}

function findTextPart(
  node: MailboxBodyNode | null,
  type: 'text/plain' | 'text/html',
): MailboxTextPart | null {
  if (node === null) return null;

  const nodeType = node.type.toLowerCase();

  // An encrypted payload is not a readable body; never store ciphertext as text.
  if (nodeType === 'multipart/encrypted') return null;

  if (isMultipart(node)) {
    for (const child of node.childNodes ?? []) {
      const found = findTextPart(child, type);
      if (found !== null) return found;
    }
    return null;
  }

  if ((node.disposition ?? '').toLowerCase() === 'attachment') return null;
  if (nodeType !== type) return null;

  return {
    part: node.part ?? '1',
    format: type === 'text/plain' ? 'TEXT_PLAIN' : 'TEXT_HTML',
    sizeBytes: typeof node.size === 'number' ? node.size : null,
  };
}

/**
 * Chooses the readable body part: the first non-attachment text/plain part,
 * otherwise the first non-attachment text/html part. Attachments and embedded
 * messages are never selected.
 */
export function selectTextPart(
  node: MailboxBodyNode | null,
): MailboxTextPart | null {
  return findTextPart(node, 'text/plain') ?? findTextPart(node, 'text/html');
}

function sanitizeFilename(raw: string | undefined): string | null {
  if (typeof raw !== 'string') return null;

  const value = raw
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .split(/[\\/]/)
    .pop()
    ?.trim();

  if (value === undefined || value === '') return null;

  return value.slice(0, 255);
}

/**
 * Collects attachment metadata from BODYSTRUCTURE only. The attachment content
 * is never fetched; `mimeType`, size and the display filename are all the
 * history needs.
 */
export function collectAttachmentMetadata(
  node: MailboxBodyNode | null,
  maxAttachments: number,
): MailboxAttachmentMetadata[] {
  const attachments: MailboxAttachmentMetadata[] = [];

  function walk(current: MailboxBodyNode | null): void {
    if (current === null || attachments.length >= maxAttachments) return;

    if (isMultipart(current)) {
      for (const child of current.childNodes ?? []) {
        walk(child);
        if (attachments.length >= maxAttachments) return;
      }
      return;
    }

    const disposition = (current.disposition ?? '').toLowerCase();
    const filename = sanitizeFilename(current.filename);

    if (disposition === 'attachment' || filename !== null) {
      attachments.push({
        filename,
        mimeType: current.type.toLowerCase().slice(0, 128),
        sizeBytes: typeof current.size === 'number' ? current.size : null,
      });
    }
  }

  walk(node);

  return attachments;
}

function decodeNumericEntity(value: string): string {
  const codePoint = Number(value);
  if (!Number.isInteger(codePoint) || codePoint < 0 || codePoint > 0x10ffff) {
    return ' ';
  }

  try {
    return String.fromCodePoint(codePoint);
  } catch {
    return ' ';
  }
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;/g, "'")
    .replace(/&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex: string) =>
      decodeNumericEntity(String(Number.parseInt(hex, 16))),
    )
    .replace(/&#([0-9]+);/g, (_match, decimal: string) =>
      decodeNumericEntity(decimal),
    );
}

/**
 * Deterministic HTML-to-text for HTML-only messages. This is not a full HTML
 * parser: it removes script/style content, turns block boundaries into line
 * breaks, strips tags, decodes common entities and normalizes whitespace.
 */
export function htmlToText(html: string, maxChars = 1_000_000): string {
  const input = html.length > maxChars ? html.slice(0, maxChars) : html;

  const withoutComments = input.replace(/<!--[\s\S]*?-->/g, ' ');
  const withoutScripts = withoutComments
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ');
  const withBreaks = withoutScripts.replace(
    /<(?:br|hr|\/p|\/div|\/li|\/tr|\/h[1-6])\b[^>]*>/gi,
    '\n',
  );
  const withoutTags = withBreaks.replace(/<[^>]+>/g, ' ');
  const decoded = decodeHtmlEntities(withoutTags);

  return decoded
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/** Truncates to a UTF-8 byte ceiling without splitting a code point. */
export function truncateTextToUtf8Bytes(
  text: string,
  maxBytes: number,
): { text: string; truncated: boolean } {
  if (Buffer.byteLength(text, 'utf8') <= maxBytes) {
    return { text, truncated: false };
  }

  let bytes = 0;
  let end = 0;

  for (const character of text) {
    const characterBytes = Buffer.byteLength(character, 'utf8');
    if (bytes + characterBytes > maxBytes) break;
    bytes += characterBytes;
    end += character.length;
  }

  return { text: text.slice(0, end), truncated: true };
}

/** Normalizes a participant list; addresses are lowercased and de-duplicated. */
export function normalizeParticipants(
  raw: readonly MailboxParticipant[],
  maxParticipants: number,
): MailboxParticipant[] {
  const seen = new Set<string>();
  const participants: MailboxParticipant[] = [];

  for (const participant of raw) {
    const address = participant.address.trim().toLowerCase();
    if (address === '' || seen.has(address)) continue;

    seen.add(address);
    participants.push({
      name:
        typeof participant.name === 'string' && participant.name.trim() !== ''
          ? participant.name.trim()
          : null,
      address,
    });

    if (participants.length >= maxParticipants) break;
  }

  return participants;
}

/** Subjects are single-line display data; cap them defensively. */
export function normalizeSubject(subject: string | null, maxChars: number): string {
  return (subject ?? '')
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, maxChars);
}
