import { describe, expect, it } from 'vitest';

import {
  contactDiscoveryLimits,
  isCommunicationValidatedVersion,
} from '../../src/modules/contact-discovery/contact-discovery.constants.js';

describe('Contact Discovery V3 configuration', () => {
  it('keeps every call cap configurable', () => {
    const limits = contactDiscoveryLimits({
      CONTACT_DISCOVERY_MAX_SCRAPES_PER_COMPANY: '7',
      CONTACT_DISCOVERY_MAX_EXA_PER_COMPANY: '3',
      CONTACT_DISCOVERY_MAX_LLM_PER_COMPANY: '4',
      CONTACT_DISCOVERY_CONCURRENCY: '2',
      CONTACT_DISCOVERY_RUN_DURATION_MS: '60000',
    } as NodeJS.ProcessEnv);

    expect(limits.maxScrapesPerCompany).toBe(7);
    expect(limits.maxExaPerCompany).toBe(3);
    expect(limits.maxLlmPerCompany).toBe(4);
    expect(limits.concurrency).toBe(2);
    expect(limits.runDurationMs).toBe(60_000);
  });

  it('falls back to the experiment defaults for invalid values', () => {
    const limits = contactDiscoveryLimits({
      CONTACT_DISCOVERY_MAX_SCRAPES_PER_COMPANY: '0',
      CONTACT_DISCOVERY_MAX_EXA_PER_COMPANY: 'not-a-number',
      CONTACT_DISCOVERY_MAX_LLM_PER_COMPANY: '-1',
    } as NodeJS.ProcessEnv);

    expect(limits.maxScrapesPerCompany).toBe(5);
    expect(limits.maxExaPerCompany).toBe(2);
    expect(limits.maxLlmPerCompany).toBe(2);
  });

  it('validates only the corrected V3 wire version for communication', () => {
    expect(isCommunicationValidatedVersion('contact-discovery-v3.1')).toBe(true);
    expect(isCommunicationValidatedVersion('contact-discovery-v3')).toBe(false);
    expect(isCommunicationValidatedVersion('contact-discovery-v2.1')).toBe(
      false,
    );
    expect(isCommunicationValidatedVersion('contact-discovery-v2')).toBe(false);
    expect(isCommunicationValidatedVersion(null)).toBe(false);
  });
});
