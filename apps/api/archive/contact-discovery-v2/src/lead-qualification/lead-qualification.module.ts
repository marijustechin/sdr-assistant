import { Module } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

import { llmChat } from '../platform/llm/llm-chat.js';
import { DEFAULT_LEAD_QUALIFICATION_LIMITS } from './lead-qualification.constants.js';
import { LeadQualificationController } from './lead-qualification.controller.js';
import {
  ContactDiscoveryService,
  ExaSearchProvider,
  FirecrawlScraper,
  SafePageFetcher,
} from './lead-qualification.discovery.js';
import {
  LEAD_QUALIFICATION_ENGINE,
  LeadQualificationEngine,
  type CompanyQualifier,
} from './lead-qualification.engine.js';
import { SafeHttpClient } from './lead-qualification.http.js';
import {
  LEAD_QUALIFICATION_STORE,
  PrismaQualificationStore,
  type QualificationStore,
} from './lead-qualification.repository.js';
import { LeadQualificationService } from './lead-qualification.service.js';
import {
  LlmSemanticAssessor,
  type SemanticAssessor,
} from './lead-qualification.semantic.js';
import { WebsiteValidator } from './lead-qualification.website.js';
import type { LeadQualificationLimits } from './lead-qualification.types.js';
import {
  ContactDiscoveryModule,
  CONTACT_DISCOVERY_QUALIFIER,
} from './contact-discovery/contact-discovery.module.js';

export const LEAD_QUALIFICATION_LIMITS = Symbol('LEAD_QUALIFICATION_LIMITS');
export const LEAD_QUALIFICATION_WEBSITE = Symbol('LEAD_QUALIFICATION_WEBSITE');
export const LEAD_QUALIFICATION_DISCOVERY = Symbol(
  'LEAD_QUALIFICATION_DISCOVERY',
);
export const LEAD_QUALIFICATION_SEMANTIC = Symbol(
  'LEAD_QUALIFICATION_SEMANTIC',
);
export const LEAD_QUALIFICATION_HTTP = Symbol('LEAD_QUALIFICATION_HTTP');
export const LEGACY_QUALIFICATION_ENGINE = Symbol('LEGACY_QUALIFICATION_ENGINE');

@Module({
  imports: [ContactDiscoveryModule],
  controllers: [LeadQualificationController],
  providers: [
    {
      provide: LEAD_QUALIFICATION_LIMITS,
      useValue: DEFAULT_LEAD_QUALIFICATION_LIMITS,
    },
    {
      provide: LEAD_QUALIFICATION_HTTP,
      useFactory: (limits: LeadQualificationLimits): SafeHttpClient =>
        new SafeHttpClient({
          timeoutMs: limits.websiteTimeoutMs,
          maxRedirects: limits.websiteMaxRedirects,
          maxBodyBytes: limits.websiteMaxBodyBytes,
        }),
      inject: [LEAD_QUALIFICATION_LIMITS],
    },
    {
      provide: LEAD_QUALIFICATION_WEBSITE,
      useFactory: (
        client: SafeHttpClient,
        limits: LeadQualificationLimits,
      ): WebsiteValidator => new WebsiteValidator(client, limits),
      inject: [LEAD_QUALIFICATION_HTTP, LEAD_QUALIFICATION_LIMITS],
    },
    {
      provide: SafePageFetcher,
      useFactory: (client: SafeHttpClient): SafePageFetcher =>
        new SafePageFetcher(client),
      inject: [LEAD_QUALIFICATION_HTTP],
    },
    ExaSearchProvider,
    FirecrawlScraper,
    {
      provide: LEAD_QUALIFICATION_DISCOVERY,
      useFactory: (
        fetcher: SafePageFetcher,
        search: ExaSearchProvider,
        limits: LeadQualificationLimits,
      ): ContactDiscoveryService =>
        new ContactDiscoveryService(fetcher, search, null, limits),
      inject: [SafePageFetcher, ExaSearchProvider, LEAD_QUALIFICATION_LIMITS],
    },
    {
      provide: LEAD_QUALIFICATION_SEMANTIC,
      useFactory: (limits: LeadQualificationLimits): SemanticAssessor =>
        new LlmSemanticAssessor(llmChat, limits.llmInputChars),
      inject: [LEAD_QUALIFICATION_LIMITS],
    },
    {
      // SDR-016: V2 studies use the Research V2 contact-discovery qualifier.
      provide: LEAD_QUALIFICATION_ENGINE,
      useFactory: (qualifier: CompanyQualifier): CompanyQualifier => qualifier,
      inject: [CONTACT_DISCOVERY_QUALIFIER],
    },
    {
      // Legacy unversioned results keep their previous six-gate behaviour.
      provide: LEGACY_QUALIFICATION_ENGINE,
      useFactory: (
        website: WebsiteValidator,
        discovery: ContactDiscoveryService,
        semantic: SemanticAssessor,
        limits: LeadQualificationLimits,
      ): CompanyQualifier =>
        new LeadQualificationEngine(website, discovery, semantic, limits),
      inject: [
        LEAD_QUALIFICATION_WEBSITE,
        LEAD_QUALIFICATION_DISCOVERY,
        LEAD_QUALIFICATION_SEMANTIC,
        LEAD_QUALIFICATION_LIMITS,
      ],
    },
    {
      provide: LEAD_QUALIFICATION_STORE,
      useFactory: (prisma: PrismaService): PrismaQualificationStore =>
        new PrismaQualificationStore(prisma),
      inject: [PrismaService],
    },
    {
      provide: LeadQualificationService,
      useFactory: (
        store: QualificationStore,
        qualifier: CompanyQualifier,
        legacyQualifier: CompanyQualifier,
      ): LeadQualificationService =>
        new LeadQualificationService(store, qualifier, legacyQualifier),
      inject: [
        LEAD_QUALIFICATION_STORE,
        LEAD_QUALIFICATION_ENGINE,
        LEGACY_QUALIFICATION_ENGINE,
      ],
    },
  ],
})
export class LeadQualificationModule {}
