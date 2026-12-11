import { Module } from '@nestjs/common';

import { PrismaModule } from '../../prisma/prisma.module.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { DEFAULT_LEAD_QUALIFICATION_LIMITS } from '../lead-qualification.constants.js';
import { PrismaQualificationStore } from '../lead-qualification.repository.js';
import { llmChat } from '../../platform/llm/llm-chat.js';
import { searchExa } from '../../platform/search/exa-search.js';
import { SafeHttpClient } from '../lead-qualification.http.js';
import {
  ContactDiscoveryAutomationService,
  CONTACT_DISCOVERY_RUNTIME,
} from './contact-discovery.automation.js';
import { createLiveContactDiscoveryPipeline } from './contact-discovery.live.js';
import {
  ContactDiscoveryQualifier,
  type ContactDiscoveryQualifierOptions,
} from './contact-discovery.qualifier.js';
import { ContactDiscoveryRuntime } from './contact-discovery.runtime.js';
import {
  LlmUnknownVerifier,
  SafeEvidencePageFetcher,
} from './contact-discovery.unknown.js';
import { LlmContactAdjudicator } from './contact-adjudicator.js';
import { ExaWebsiteResolver } from './contact-discovery.website.js';
import type { ContactDiscoveryPipeline } from './contact-discovery-pipeline.js';

export const CONTACT_DISCOVERY_PIPELINE = Symbol('CONTACT_DISCOVERY_PIPELINE');
export const CONTACT_DISCOVERY_QUALIFIER = Symbol('CONTACT_DISCOVERY_QUALIFIER');

const LIMITS = DEFAULT_LEAD_QUALIFICATION_LIMITS;

function discoveryHttpClient(): SafeHttpClient {
  return new SafeHttpClient({
    timeoutMs: LIMITS.websiteTimeoutMs,
    maxRedirects: LIMITS.websiteMaxRedirects,
    maxBodyBytes: LIMITS.websiteMaxBodyBytes,
  });
}

@Module({
  imports: [PrismaModule],
  providers: [
    {
      provide: CONTACT_DISCOVERY_PIPELINE,
      useFactory: (): ContactDiscoveryPipeline =>
        createLiveContactDiscoveryPipeline(),
    },
    {
      provide: CONTACT_DISCOVERY_QUALIFIER,
      useFactory: (pipeline: ContactDiscoveryPipeline) => {
        const options: ContactDiscoveryQualifierOptions = {
          unknownVerifier: new LlmUnknownVerifier(
            llmChat,
            LIMITS.llmInputChars,
          ),
          websiteResolver: new ExaWebsiteResolver(
            async (query, results, country) => {
              const response = await searchExa(query, results, country);
              return response.results.map((result) => ({ url: result.url }));
            },
            discoveryHttpClient(),
          ),
          pageFetcher: new SafeEvidencePageFetcher(discoveryHttpClient()),
          contactAdjudicator: new LlmContactAdjudicator(
            llmChat,
            LIMITS.adjudicationMaxCallsPerRun,
          ),
        };

        return new ContactDiscoveryQualifier(pipeline, options);
      },
      inject: [CONTACT_DISCOVERY_PIPELINE],
    },
    {
      provide: CONTACT_DISCOVERY_RUNTIME,
      useFactory: (
        prisma: PrismaService,
        qualifier: ContactDiscoveryQualifier,
      ): ContactDiscoveryRuntime =>
        new ContactDiscoveryRuntime(
          new PrismaQualificationStore(prisma),
          qualifier,
        ),
      inject: [PrismaService, CONTACT_DISCOVERY_QUALIFIER],
    },
    ContactDiscoveryAutomationService,
  ],
  exports: [
    CONTACT_DISCOVERY_QUALIFIER,
    CONTACT_DISCOVERY_RUNTIME,
    ContactDiscoveryAutomationService,
  ],
})
export class ContactDiscoveryModule {}
