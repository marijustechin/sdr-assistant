import { describe, expect, it } from 'vitest';

import {
  collectKnownIdentities,
  detectOptOut,
  hasResidualPii,
  isCompleteBody,
  sanitizeReplyText,
  sanitizeSemanticText,
} from '../src/modules/communication-history/communication-history.sanitize.js';
import type {
  SemanticResearchContext,
  SemanticSourceMessage,
} from '../src/modules/communication-history/communication-history.semantic.types.js';

const context: SemanticResearchContext = {
  researchId: 'research-1',
  productName: 'Thermo Abachi Cladding',
  productDescription:
    'Thermally modified abachi cladding for sauna interiors.',
  market: 'Lithuania',
  currentOfferSubject: 'Thermo Abachi offer',
  currentOfferBody: 'We supply Thermo Abachi cladding.',
  companies: [
    {
      domain: 'alpha.test',
      companyName: 'Alpha Ltd',
      primaryEmail: 'sales@alpha.test',
      alternativeEmails: ['hello@alpha.test'],
    },
  ],
  accounts: [
    {
      name: 'Owner Company',
      senderName: 'Owner',
      emailAddress: 'owner@example.test',
    },
  ],
};

function sourceMessage(body: string): SemanticSourceMessage {
  return {
    id: 'm1',
    direction: 'OUTBOUND',
    subject: 'Thermo Abachi offer',
    bodyStatus: 'PARSED',
    bodyTruncated: false,
    bodyCiphertext: new Uint8Array(),
    fromName: 'Owner',
    fromAddress: 'owner@example.test',
    to: [{ name: 'Sales', address: 'sales@alpha.test' }],
    cc: [],
    sentAt: null,
    receivedAt: null,
  };
}

const known = collectKnownIdentities(context, [sourceMessage('')]);

describe('semantic privacy cleaning', () => {
  it('removes known identities, contact details, legal entities and signatures', () => {
    const text = [
      'Sveiki,',
      '',
      'Tiekiame Thermo Abachi dailylentes pirtims ir apdailai.',
      '',
      'Pagarbiai,',
      'UAB „Alpha Ltd“',
      'sales@alpha.test',
      '+370 600 00000',
      'www.alpha.lt',
      'Owner Company',
      '',
      '-------- Originalus laiškas --------',
      'Tema: Thermo Abachi',
      'Siuntėjas: sales@alpha.test',
      'Sveiki, anksčiau rašėte dėl pasiūlymo.',
    ].join('\n');

    const result = sanitizeSemanticText(text, known);

    expect(result.text).toContain('Thermo Abachi');
    expect(result.text).not.toContain('Alpha');
    expect(result.text).not.toContain('Owner Company');
    expect(result.text).not.toContain('sales@');
    expect(result.text).not.toContain('+370');
    expect(result.text).not.toContain('www.');
    expect(result.text).not.toContain('UAB');
    expect(result.text).not.toContain('Originalus');
    expect(result.piiFound).toBe(false);
    expect(hasResidualPii(result.text, known)).toBe(false);
  });

  it('handles multilingual signatures and company identity variants', () => {
    for (const marker of [
      'Ar cieņu',
      'Mit freundlichen Grüßen',
      'Pozdrawiam',
      'Lugupidamisega',
      'Best regards',
    ]) {
      const text = `Thermo Abachi cladding offer.\n\n${marker},\nAlphaLtd\nsales@alpha.test`;
      const result = sanitizeSemanticText(text, known);
      expect(result.text, marker).toContain('Thermo Abachi');
      expect(result.text, marker).not.toMatch(/AlphaLtd|sales@alpha\.test/);
      expect(result.piiFound, marker).toBe(false);
    }
  });

  it('flags truncation rather than silently truncating semantic evidence', () => {
    const result = sanitizeSemanticText(
      'Thermo Abachi cladding '.repeat(20),
      known,
      50,
    );
    expect(result.truncated).toBe(true);
    expect(result.text.length).toBeLessThanOrEqual(50);
  });

  it('detects opt-out phrases across supported languages', () => {
    const messages = [
      { id: 'in-1', body: 'Please unsubscribe me.' },
      { id: 'in-2', body: 'Prašome nebesiųskite man daugiau laiškų.' },
      { id: 'in-3', body: 'Lūdzu, nepieprasiet vairāk e-pastu.' },
      { id: 'in-4', body: 'Bitte keine E-Mails mehr senden.' },
      { id: 'in-5', body: 'Proszę nie wysyłaj więcej wiadomości.' },
    ];
    const result = detectOptOut(messages);
    expect(result.detected).toBe(true);
    expect(result.checkComplete).toBe(true);
    expect(result.messageIds).toEqual(
      expect.arrayContaining(['in-1', 'in-2', 'in-3', 'in-4', 'in-5']),
    );
  });

  it('requires a parsed, untruncated encrypted body for semantic use', () => {
    const message = sourceMessage('Thermo Abachi');
    expect(isCompleteBody(message)).toBe(true);
    expect(
      isCompleteBody({ ...message, bodyStatus: 'UNAVAILABLE' }),
    ).toBe(false);
    expect(
      isCompleteBody({ ...message, bodyTruncated: true }),
    ).toBe(false);
    expect(
      isCompleteBody({ ...message, bodyCiphertext: null }),
    ).toBe(false);
  });

  it('keeps a reply opt-out but removes the quoted original message', () => {
    const text = [
      'Thanks, please unsubscribe me from this list.',
      '',
      'On 12 Dec 2026, sales@alpha.test wrote:',
      '> This is the original offer.',
      '> unsubscribe',
    ].join('\n');

    const result = sanitizeReplyText(text, known);

    expect(result.text).toContain('unsubscribe');
    expect(result.text).not.toContain('original offer');
    expect(result.text).not.toContain('sales@');
  });

  it('does not treat a short thanks-based reply as a signature', () => {
    const text = [
      'Thanks, we are interested in the pricing.',
      '',
      'Best regards,',
      'Alpha Ltd',
      'sales@alpha.test',
    ].join('\n');

    const result = sanitizeReplyText(text, known);

    expect(result.text).toContain('interested in the pricing');
    expect(result.text).not.toContain('sales@');
  });
});
