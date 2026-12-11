import { describe, expect, it } from 'vitest';

import { RunBudget } from '../../src/modules/lead-qualification/lead-qualification.engine.js';
import { DEFAULT_LEAD_QUALIFICATION_LIMITS } from '../../src/modules/lead-qualification/lead-qualification.constants.js';
import {
  LlmUnknownVerifier,
  UNKNOWN_VERIFICATION_PROMPT,
  type UnknownChat,
  type UnknownVerificationInput,
} from '../../src/modules/lead-qualification/contact-discovery/contact-discovery.unknown.js';
import type { SourceCompany } from '../../src/modules/lead-qualification/lead-qualification.types.js';

const PAGE = 'Alpha SIA sells wooden cladding to buyers in Latvia and delivers locally.';

function input(): UnknownVerificationInput {
  const company: SourceCompany = {
    sourceIndex: 0,
    key: 'alpha.lv',
    domain: 'alpha.lv',
    registrableDomain: 'alpha.lv',
    name: 'Alpha SIA',
    legalName: null,
    code: null,
    vat: null,
    address: null,
    city: null,
    country: 'Latvia',
    emails: [],
    phones: [],
    sources: ['https://alpha.lv/kontakti'],
    offers: [],
    profileHash: 'hash',
    proposedRelevance: 'UNKNOWN',
    websiteUrl: null,
  };

  return {
    productName: 'Thermo Abachi Cladding',
    productDescription: 'Thermally modified Abachi cladding.',
    commercialContext: 'Wooden cladding for sauna interiors.',
    targetCountry: 'Latvia',
    company,
    pages: [{ url: 'https://alpha.lv/kontakti', text: PAGE }],
  };
}

function answer(overrides: Record<string, unknown> = {}) {
  return JSON.stringify({
    relevance: 'relevant',
    market: 'target',
    evidence: [
      {
        quote: 'Alpha SIA sells wooden cladding',
        sourceUrl: 'https://alpha.lv/kontakti',
        supports: 'relevance',
      },
      {
        quote: 'buyers in Latvia',
        sourceUrl: 'https://alpha.lv/kontakti',
        supports: 'market',
      },
    ],
    notes: 'Local offer documented.',
    ...overrides,
  });
}

function chat(content: string | (() => string)): UnknownChat {
  return async () => ({
    choices: [
      {
        message: {
          content: typeof content === 'function' ? content() : content,
        },
        finish_reason: 'stop',
      },
    ],
    usage: { prompt_tokens: 120, completion_tokens: 30 },
  });
}

function budget(): RunBudget {
  return new RunBudget(DEFAULT_LEAD_QUALIFICATION_LIMITS);
}

describe('SDR-016 UNKNOWN verification', () => {
  it('accepts a relevant target-market answer with verbatim evidence', async () => {
    const verifier = new LlmUnknownVerifier(chat(answer()));
    const usage = budget();

    const result = await verifier.verify(input(), usage);

    expect(result.verdict).toBe('accepted');
    expect(result.evidence).toHaveLength(2);
    expect(usage.usage.llmCalls).toBe(1);
    expect(usage.usage.promptTokens).toBe(120);
  });

  it('returns insufficient evidence for a quote that is not on the page', async () => {
    const verifier = new LlmUnknownVerifier(
      chat(
        answer({
          evidence: [
            {
              quote: 'This sentence does not exist',
              sourceUrl: 'https://alpha.lv/kontakti',
              supports: 'relevance',
            },
          ],
        }),
      ),
    );
    const usage = budget();

    const result = await verifier.verify(input(), usage);

    expect(result.verdict).toBe('insufficient');
    expect(usage.usage.llmCalls).toBe(1);
    expect(usage.usage.retries).toBe(0);
  });

  it('maps market other to the other verdict', async () => {
    const verifier = new LlmUnknownVerifier(
      chat(
        answer({
          market: 'other',
          evidence: [
            {
              quote: 'buyers in Latvia',
              sourceUrl: 'https://alpha.lv/kontakti',
              supports: 'relevance',
            },
            {
              quote: 'delivers locally',
              sourceUrl: 'https://alpha.lv/kontakti',
              supports: 'market',
            },
          ],
        }),
      ),
    );

    const result = await verifier.verify(input(), budget());

    expect(result.verdict).toBe('other');
  });

  it('retries one technical failure before answering', async () => {
    let calls = 0;
    const verifier = new LlmUnknownVerifier(async () => {
      calls += 1;
      if (calls === 1) throw new Error('socket hang up');
      return {
        choices: [
          { message: { content: answer() }, finish_reason: 'stop' },
        ],
        usage: { prompt_tokens: 100, completion_tokens: 20 },
      };
    });
    const usage = budget();

    const result = await verifier.verify(input(), usage);

    expect(result.verdict).toBe('accepted');
    expect(result.retries).toBe(1);
    expect(usage.usage.llmCalls).toBe(2);
  });

  it('reports a technical verdict after two failed attempts', async () => {
    const verifier = new LlmUnknownVerifier(async () => {
      throw new Error('socket hang up');
    });
    const usage = budget();

    const result = await verifier.verify(input(), usage);

    expect(result.verdict).toBe('technical');
    expect(usage.usage.llmCalls).toBe(2);
    expect(usage.usage.retries).toBe(1);
  });

  it('states the two questions and the no-invention rules in the prompt', () => {
    expect(UNKNOWN_VERIFICATION_PROMPT).toContain('relevance');
    expect(UNKNOWN_VERIFICATION_PROMPT).toContain('market');
    expect(UNKNOWN_VERIFICATION_PROMPT).toContain('Never invent');
    expect(UNKNOWN_VERIFICATION_PROMPT).toContain('targetCountry');
  });
});
