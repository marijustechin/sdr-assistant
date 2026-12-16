import { Module } from '@nestjs/common';

import { PrismaModule } from '../prisma/prisma.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { llmChat } from '../platform/llm/llm-chat.js';
import { scrapePage } from '../platform/scrape/firecrawl.js';
import {
  firecrawlCoordinator,
  type FirecrawlDiagnostics,
} from '../platform/scrape/firecrawl-rate-limit.js';
import { searchExa } from '../platform/search/exa-search.js';
import { ResearchCommunicationModule } from '../research-communication/research-communication.module.js';
import { ResearchCommunicationService } from '../research-communication/research-communication.service.js';
import {
  ContactDiscoveryAutomationService,
  CONTACT_DISCOVERY_RUNTIME,
} from './contact-discovery.automation.js';
import { contactDiscoveryLimits } from './contact-discovery.constants.js';
import { ContactDiscoveryController } from './contact-discovery.controller.js';
import {
  CONTACT_DISCOVERY_STORE,
  PrismaContactDiscoveryStore,
  type ContactDiscoveryStore,
} from './contact-discovery.repository.js';
import { discoverCompany } from './contact-discovery.runner.js';
import {
  ContactDiscoveryService,
  CONTACT_DISCOVERY_COMPANY_RUNNER,
  type CompanyRunner,
} from './contact-discovery.service.js';

const LIMITS = contactDiscoveryLimits();

@Module({
  imports: [PrismaModule, ResearchCommunicationModule],
  controllers: [ContactDiscoveryController],
  providers: [
    {
      provide: CONTACT_DISCOVERY_STORE,
      useFactory: (prisma: PrismaService) =>
        new PrismaContactDiscoveryStore(prisma),
      inject: [PrismaService],
    },
    {
      provide: CONTACT_DISCOVERY_COMPANY_RUNNER,
      useFactory: (): CompanyRunner => {
        return (input) =>
          discoverCompany({
            ...input,
            deps: {
              scrapePage: async (
                url: string,
                diagnostics?: FirecrawlDiagnostics,
              ) => {
                const page = await scrapePage(url, diagnostics);
                return {
                  url: page.url,
                  title: page.title,
                  markdown: page.markdown,
                  links: page.links,
                };
              },
              searchExa: async (query, results, country) => {
                const response = await searchExa(query, results, country);
                return response.results.map((result) => ({
                  url: result.url,
                  title: result.title,
                }));
              },
              llmChat: (config, system, user) =>
                llmChat(config, system, user),
            },
          });
      },
    },
    {
      provide: ContactDiscoveryService,
      useFactory: (
        store: ContactDiscoveryStore,
        runner: CompanyRunner,
        reconciliation: ResearchCommunicationService,
      ) =>
        new ContactDiscoveryService(
          store,
          runner,
          LIMITS,
          async (researchId) => {
            await reconciliation.prepareRecipientQueue(researchId);
          },
          firecrawlCoordinator,
        ),
      inject: [
        CONTACT_DISCOVERY_STORE,
        CONTACT_DISCOVERY_COMPANY_RUNNER,
        ResearchCommunicationService,
      ],
    },
    {
      provide: CONTACT_DISCOVERY_RUNTIME,
      useExisting: ContactDiscoveryService,
    },
    ContactDiscoveryAutomationService,
  ],
  exports: [ContactDiscoveryService, ContactDiscoveryAutomationService],
})
export class ContactDiscoveryModule {}
