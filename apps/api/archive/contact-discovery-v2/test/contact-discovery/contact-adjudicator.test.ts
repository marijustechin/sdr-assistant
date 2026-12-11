import { describe, expect, it } from 'vitest';

import {
  LlmContactAdjudicator,
  type AdjudicationInput,
} from '../../src/modules/lead-qualification/contact-discovery/contact-adjudicator.js';
import { RunBudget } from '../../src/modules/lead-qualification/lead-qualification.engine.js';
import { DEFAULT_LEAD_QUALIFICATION_LIMITS } from '../../src/modules/lead-qualification/lead-qualification.constants.js';
import type { DeepSeekResponse } from '../../src/modules/platform/llm/llm.types.js';

function input(overrides: Partial<AdjudicationInput> = {}): AdjudicationInput {
  return {
    companyName: 'Acme Example',
    companyDomain: '',
    companyCountry: null,
    targetCountry: 'Latvia',
    siteIdentity: 'third-party-profile',
    blocks: [
      {
        id: 'c1',
        value: 'acme@gmail.com',
        attribution: 'company',
        confidence: 'medium',
        sourceUrl: 'https://catalog.example/acme',
        quote: 'Acme Example email acme@gmail.com',
        context: 'Acme Example card: email acme@gmail.com',
        evidenceClass: 'catalog-company-card',
      },
    ],
    ...overrides,
  };
}

function response(content: unknown): DeepSeekResponse {
  return {
    id: 'response-1',
    model: 'deepseek-flash',
    created: 0,
    choices: [
      {
        index: 0,
        message: { role: 'assistant', content: JSON.stringify(content) },
        finish_reason: 'stop',
      },
    ],
    usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 },
  } as DeepSeekResponse;
}

function adjudicator(content: unknown): LlmContactAdjudicator {
  return new LlmContactAdjudicator(async () => response(content));
}

describe('SDR-017 LLM contact adjudication', () => {
  it('promotes a catalogue-card contact to HIGH only with a valid quote', async () => {
    const result = await adjudicator({
      contacts: [
        {
          id: 'c1',
          attribution: 'company',
          confidence: 'high',
          role: 'general',
          evidenceQuote: 'Acme Example email acme@gmail.com',
          evidenceUrl: 'https://catalog.example/acme',
          reason: 'Company-specific card.',
        },
      ],
    }).adjudicate(
      input(),
      new RunBudget(DEFAULT_LEAD_QUALIFICATION_LIMITS),
    );

    expect(result).toHaveLength(1);
    expect(result[0]?.promotedToHigh).toBe(true);
    expect(result[0]?.confidence).toBe('high');
  });

  it('downgrades a HIGH declaration without a supporting quote', async () => {
    const result = await adjudicator({
      contacts: [
        {
          id: 'c1',
          attribution: 'company',
          confidence: 'high',
          role: 'general',
          evidenceQuote: null,
          evidenceUrl: null,
          reason: 'Trust me.',
        },
      ],
    }).adjudicate(
      input(),
      new RunBudget(DEFAULT_LEAD_QUALIFICATION_LIMITS),
    );

    expect(result[0]?.confidence).toBe('medium');
    expect(result[0]?.promotedToHigh).toBe(false);
  });

  it('rejects a quote that does not exist in the supplied block', async () => {
    const result = await adjudicator({
      contacts: [
        {
          id: 'c1',
          attribution: 'company',
          confidence: 'high',
          role: 'general',
          evidenceQuote: 'A sentence that was never on the page.',
          evidenceUrl: null,
          reason: 'Invented evidence.',
        },
      ],
    }).adjudicate(
      input(),
      new RunBudget(DEFAULT_LEAD_QUALIFICATION_LIMITS),
    );

    expect(result).toEqual([]);
  });

  it('ignores an unknown contact id instead of creating a contact', async () => {
    const result = await adjudicator({
      contacts: [
        {
          id: 'invented',
          attribution: 'company',
          confidence: 'high',
          role: 'general',
          evidenceQuote: null,
          evidenceUrl: null,
          reason: 'Unknown id.',
        },
      ],
    }).adjudicate(
      input(),
      new RunBudget(DEFAULT_LEAD_QUALIFICATION_LIMITS),
    );

    expect(result).toEqual([]);
  });

  it('cannot return a new address through the response schema', async () => {
    const result = await adjudicator({
      contacts: [
        {
          id: 'c1',
          attribution: 'company',
          confidence: 'medium',
          role: 'general',
          value: 'invented@attacker.example',
          evidenceQuote: 'Acme Example card',
          evidenceUrl: null,
          reason: 'No address field is accepted.',
        },
      ],
    }).adjudicate(
      input(),
      new RunBudget(DEFAULT_LEAD_QUALIFICATION_LIMITS),
    );

    expect(result[0]).not.toHaveProperty('value');
    expect(JSON.stringify(result)).not.toContain('invented@attacker.example');
  });
});
