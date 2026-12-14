import { describe, expect, it } from 'vitest';

import {
  classifyReply,
  type ReplyClassifyInput,
} from '../src/modules/communication-history/communication-reply.classifier.js';
import type { SemanticChat } from '../src/modules/communication-history/communication-history.semantic.classifier.js';

const input: ReplyClassifyInput = {
  companyName: 'Alpha',
  productName: 'Thermowood cladding',
  outboundSubject: 'Thermowood cladding for your projects',
  replySubject: 'Re: Thermowood cladding for your projects',
  body: 'Hello, please send us a price list for the thermowood cladding. We are interested.',
  knownIdentities: ['Alpha'],
};

function chatReturning(content: string): SemanticChat {
  return async () =>
    ({
      choices: [{ message: { content } }],
    }) as never;
}

describe('reply classifier contract', () => {
  it('accepts a grounded interested reply', async () => {
    const result = await classifyReply(
      chatReturning(
        JSON.stringify({
          category: 'INTERESTED',
          summary: 'The company asked for a price list and expressed interest.',
          optOutRequested: false,
          optOutScope: 'EMAIL',
          evidenceQuote: 'please send us a price list',
        }),
      ),
      input,
    );

    expect(result).toEqual({
      ok: true,
      category: 'INTERESTED',
      summary: 'The company asked for a price list and expressed interest.',
      optOut: false,
      optOutScope: 'EMAIL',
    });
  });

  it('accepts an explicit opt-out with the exact address scope', async () => {
    const result = await classifyReply(
      chatReturning(
        JSON.stringify({
          category: 'OPT_OUT',
          summary: 'The recipient asked not to receive further emails.',
          optOutRequested: true,
          optOutScope: 'EMAIL',
          evidenceQuote: 'please send us a price list',
        }),
      ),
      input,
    );

    expect(result).toMatchObject({
      ok: true,
      category: 'OPT_OUT',
      optOut: true,
      optOutScope: 'EMAIL',
    });
  });

  it('rejects an opt-out flag that disagrees with the category', async () => {
    const result = await classifyReply(
      chatReturning(
        JSON.stringify({
          category: 'NEGATIVE',
          summary: 'The company is not interested.',
          optOutRequested: true,
          optOutScope: 'EMAIL',
          evidenceQuote: 'please send us a price list',
        }),
      ),
      input,
    );

    expect(result).toEqual({ ok: false, failureCode: 'OPT_OUT_MISMATCH' });
  });

  it('rejects a summary carrying an email address', async () => {
    const result = await classifyReply(
      chatReturning(
        JSON.stringify({
          category: 'INTERESTED',
          summary: 'Contact sales@alpha.test for the offer.',
          optOutRequested: false,
          optOutScope: 'EMAIL',
          evidenceQuote: 'please send us a price list',
        }),
      ),
      input,
    );

    expect(result).toEqual({ ok: false, failureCode: 'PRIVACY_FAILURE' });
  });

  it('rejects an evidence quote that is not in the reply body', async () => {
    const result = await classifyReply(
      chatReturning(
        JSON.stringify({
          category: 'INTERESTED',
          summary: 'The company asked for a price list.',
          optOutRequested: false,
          optOutScope: 'EMAIL',
          evidenceQuote: 'we will sign the contract tomorrow',
        }),
      ),
      input,
    );

    expect(result).toEqual({
      ok: false,
      failureCode: 'EVIDENCE_NOT_IN_BODY',
    });
  });

  it('returns a safe failure when the provider throws', async () => {
    const result = await classifyReply(async () => {
      throw new Error('provider down');
    }, input);

    expect(result).toEqual({ ok: false, failureCode: 'PROVIDER_ERROR' });
  });
});
