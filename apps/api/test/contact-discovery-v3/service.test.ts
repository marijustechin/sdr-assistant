import { describe, expect, it } from 'vitest';

import {
  CONTACT_DISCOVERY_V3_VERSION,
  contactDiscoveryLimits,
  contactDiscoveryV3StartKey,
} from '../../src/modules/contact-discovery/contact-discovery.constants.js';
import type {
  ContactDiscoveryStore,
  CreateRunInput,
  PagedResults,
  ResultFilter,
  RunCounts,
} from '../../src/modules/contact-discovery/contact-discovery.repository.js';
import { ContactDiscoveryService } from '../../src/modules/contact-discovery/contact-discovery.service.js';
import type {
  CompanyRunResult,
  ContactDiscoveryResultRecord,
  ContactDiscoveryRunRecord,
  ContactDiscoveryUsage,
  ResearchRecord,
  SaveResultInput,
  SourceCompany,
} from '../../src/modules/contact-discovery/contact-discovery.types.js';
import { emptyUsage } from '../../src/modules/contact-discovery/contact-discovery.types.js';

class InMemoryStore implements ContactDiscoveryStore {
  runs = new Map<string, ContactDiscoveryRunRecord>();
  results = new Map<string, ContactDiscoveryResultRecord>();
  research: ResearchRecord | null;
  nextRun = 1;

  constructor(research: ResearchRecord | null) {
    this.research = research;
  }

  async findResearch(): Promise<ResearchRecord | null> {
    return this.research;
  }

  async findRun(id: string): Promise<ContactDiscoveryRunRecord | null> {
    return this.runs.get(id) ?? null;
  }

  async findLatestRun(
    researchId: string,
  ): Promise<ContactDiscoveryRunRecord | null> {
    return (
      [...this.runs.values()]
        .filter((run) => run.researchId === researchId)
        .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())[0] ??
      null
    );
  }

  async findPublishedRun(
    researchId: string,
  ): Promise<ContactDiscoveryRunRecord | null> {
    return (
      [...this.runs.values()]
        .filter(
          (run) => run.researchId === researchId && run.publishedAt !== null,
        )
        .sort(
          (left, right) =>
            (right.publishedAt?.getTime() ?? 0) -
            (left.publishedAt?.getTime() ?? 0),
        )[0] ?? null
    );
  }

  async findRunByStartKey(
    researchId: string,
    startKey: string,
  ): Promise<ContactDiscoveryRunRecord | null> {
    return (
      [...this.runs.values()].find(
        (run) => run.researchId === researchId && run.startKey === startKey,
      ) ?? null
    );
  }

  async findActiveRun(
    researchId: string,
  ): Promise<ContactDiscoveryRunRecord | null> {
    return (
      [...this.runs.values()].find(
        (run) =>
          run.researchId === researchId &&
          (run.status === 'QUEUED' || run.status === 'RUNNING'),
      ) ?? null
    );
  }

  async createRun(input: CreateRunInput): Promise<ContactDiscoveryRunRecord> {
    const now = new Date();
    const run: ContactDiscoveryRunRecord = {
      id: `run-${this.nextRun++}`,
      researchId: input.researchId,
      status: 'QUEUED',
      trigger: input.trigger,
      targetCountry: input.targetCountry,
      qualificationVersion: input.qualificationVersion,
      policyVersion: input.policyVersion,
      promptVersion: input.promptVersion,
      inputFingerprint: input.inputFingerprint,
      sourceResultSchemaVersion: input.sourceResultSchemaVersion,
      companyCount: input.companyCount,
      processedCount: 0,
      acceptedCount: 0,
      excludedCount: 0,
      technicalFailureCount: 0,
      usage: {},
      startKey: input.startKey,
      startedAt: null,
      completedAt: null,
      publishedAt: null,
      supersededAt: null,
      error: null,
      createdAt: now,
      updatedAt: now,
    };
    this.runs.set(run.id, run);
    return run;
  }

  async claimRun(id: string, _token: string, _leaseMs: number): Promise<boolean> {
    const run = this.runs.get(id);
    if (run === undefined) return false;
    this.runs.set(id, {
      ...run,
      status: 'RUNNING',
      startedAt: run.startedAt ?? new Date(),
    });
    return true;
  }

  async heartbeat(): Promise<boolean> {
    return true;
  }

  async updateProgress(
    id: string,
    _token: string,
    counts: RunCounts,
    usage: ContactDiscoveryUsage,
  ): Promise<boolean> {
    const run = this.runs.get(id);
    if (run === undefined) return false;
    this.runs.set(id, { ...run, ...counts, usage: { ...usage } });
    return true;
  }

  async saveResult(
    input: SaveResultInput,
    _token: string,
  ): Promise<ContactDiscoveryResultRecord> {
    const now = new Date();
    const record: ContactDiscoveryResultRecord = {
      ...input,
      id: `result-${input.sourceCompanyIndex}`,
      createdAt: now,
      updatedAt: now,
    };
    this.results.set(`${input.runId}:${input.sourceCompanyIndex}`, record);
    return record;
  }

  async findResultsForRun(
    runId: string,
  ): Promise<ContactDiscoveryResultRecord[]> {
    return [...this.results.values()]
      .filter((result) => result.runId === runId)
      .sort((left, right) => left.sourceCompanyIndex - right.sourceCompanyIndex);
  }

  async listResults(
    runId: string,
    filter: ResultFilter,
  ): Promise<PagedResults> {
    const items = [...this.results.values()].filter(
      (result) =>
        result.runId === runId &&
        result.decision === filter.decision &&
        (filter.reason === undefined ||
          result.primaryExclusionReason === filter.reason),
    );
    return { items, nextCursor: null };
  }

  async getResult(
    runId: string,
    resultId: string,
  ): Promise<ContactDiscoveryResultRecord | null> {
    return (
      [...this.results.values()].find(
        (result) => result.runId === runId && result.id === resultId,
      ) ?? null
    );
  }

  async completeAndPublish(
    id: string,
    _token: string,
    counts: RunCounts,
    usage: ContactDiscoveryUsage,
  ): Promise<boolean> {
    const run = this.runs.get(id);
    if (run === undefined) return false;
    const now = new Date();
    this.runs.set(id, {
      ...run,
      ...counts,
      usage: { ...usage },
      status: 'COMPLETED',
      completedAt: now,
      publishedAt: now,
    });
    return true;
  }

  async failRun(id: string, _token: string): Promise<void> {
    const run = this.runs.get(id);
    if (run !== undefined) {
      this.runs.set(id, { ...run, status: 'FAILED', error: 'failed' });
    }
  }

  async markInterrupted(id: string, _token: string): Promise<void> {
    const run = this.runs.get(id);
    if (run !== undefined) {
      this.runs.set(id, { ...run, status: 'INTERRUPTED' });
    }
  }
}

function company(index: number): SourceCompany {
  return {
    sourceIndex: index,
    key: `company:${index}:alpha.example`,
    name: `Alpha ${index}`,
    website: `https://alpha${index}.example`,
    domain: `alpha${index}.example`,
    country: 'Latvia',
    researchClassification: 'EXACT_PRODUCT',
    evidenceUrls: [`https://alpha${index}.example/`],
    researchNote: `Alpha ${index} — Latvia`,
    profileHash: `hash-${index}`,
  };
}

function research(): ResearchRecord {
  return {
    id: 'research-1',
    status: 'COMPLETED',
    country: 'Latvia',
    result: {
      schemaVersion: 2,
      summary: 'Alpha 0 — Latvia\nAlpha 1 — Latvia',
      companies: [
        {
          name: 'Alpha 0',
          website: 'alpha0.example',
          country: 'Latvia',
          proposedRelevance: 'EXACT_PRODUCT',
          evidenceUrls: ['https://alpha0.example/'],
        },
        {
          name: 'Alpha 1',
          website: 'alpha1.example',
          country: 'Latvia',
          proposedRelevance: 'UNKNOWN',
          evidenceUrls: ['https://alpha1.example/'],
        },
      ],
    },
    productName: 'Thermo Abachi Cladding',
    productDescription: 'Sauna cladding',
    commercialContext: 'Wooden cladding',
    productCommercialContext: 'Wooden cladding',
    emailAccountAddress: null,
    emailAccountSenderName: null,
    emailAccountSignatureCompany: null,
  };
}

function runner(
  resultFor: (company: SourceCompany) => CompanyRunResult,
): (input: { company: SourceCompany }) => Promise<CompanyRunResult> {
  return async (input) => resultFor(input.company);
}

function success(company: SourceCompany, confirmed: boolean): CompanyRunResult {
  return {
    company,
    commercialFit: 'fit',
    commercialReason: 'Sauna cladding supplier.',
    contacts: confirmed
      ? [
          {
            email: `info@${company.domain}`,
            kind: 'general',
            person: null,
            role: null,
            sourceUrl: company.evidenceUrls[0] ?? 'https://alpha.example/',
            quote: `info@${company.domain}`,
            sourceType: 'first-party',
            belongsToCompany: 'yes',
            confirmed: true,
          },
        ]
      : [],
    technicalFailure: false,
    error: null,
    pages: [],
    homepage: null,
    exaQueries: [],
    evidenceSources: [],
    usage: emptyUsage(),
  };
}

function service(
  store: InMemoryStore,
  run: (input: { company: SourceCompany }) => Promise<CompanyRunResult>,
): ContactDiscoveryService {
  return new ContactDiscoveryService(
    store,
    run,
    contactDiscoveryLimits({
      CONTACT_DISCOVERY_LEASE_MS: '1000',
      CONTACT_DISCOVERY_HEARTBEAT_MS: '1000',
    } as NodeJS.ProcessEnv),
  );
}

describe('Contact Discovery V3 run service', () => {
  it('creates one canonical V3 run per research', async () => {
    const store = new InMemoryStore(research());
    const svc = service(store, runner((company) => success(company, true)));

    const first = await svc.start('research-1', { autoStart: false });
    const second = await svc.start('research-1', { autoStart: false });

    expect(first.qualificationVersion).toBe(CONTACT_DISCOVERY_V3_VERSION);
    expect(first.id).toBe(second.id);
    expect(store.runs.size).toBe(1);
    expect([...store.runs.values()][0]?.startKey).toBe(
      contactDiscoveryV3StartKey('research-1'),
    );
    expect([...store.runs.values()][0]?.companyCount).toBe(2);
  });

  it('rejects a competing idempotency key', async () => {
    const store = new InMemoryStore(research());
    const svc = service(store, runner((company) => success(company, true)));

    await expect(
      svc.start('research-1', { autoStart: false, idempotencyKey: 'other' }),
    ).rejects.toThrow(/canonical start key/i);
  });

  it('processes every company, publishes the run and exposes send-ready results', async () => {
    const store = new InMemoryStore(research());
    const svc = service(
      store,
      runner((company) =>
        company.sourceIndex === 0
          ? success(company, true)
          : { ...success(company, false), commercialFit: 'uncertain' },
      ),
    );

    const started = await svc.start('research-1', { autoStart: false });
    const completed = await svc.execute(started.id);

    expect(completed.status).toBe('COMPLETED');
    expect(completed.publishedAt).not.toBeNull();
    expect(completed.processedCount).toBe(2);
    expect(completed.acceptedCount).toBe(1);
    expect(completed.excludedCount).toBe(1);
    expect(completed.technicalFailureCount).toBe(0);

    const page = await svc.listResults(started.id);
    expect(page.items).toHaveLength(1);
    expect(page.items[0]?.source.name).toBe('Alpha 0');
    expect(page.items[0]?.communicationReady).toBe(true);
    expect(page.items[0]?.contactStatus).toBe('VERIFIED_CONTACT');

    const excluded = await svc.listResults(started.id, { decision: 'EXCLUDED' });
    expect(excluded.items).toHaveLength(1);
    expect(excluded.items[0]?.primaryExclusionReason).toBe(
      'INSUFFICIENT_EVIDENCE',
    );
    expect(excluded.items[0]?.communicationReady).toBe(false);
  });

  it('completes the run when one company fails technically', async () => {
    const store = new InMemoryStore(research());
    const svc = service(
      store,
      runner((company) => {
        if (company.sourceIndex === 0) {
          throw new Error('provider unavailable');
        }
        return { ...success(company, false), commercialFit: 'uncertain' };
      }),
    );

    const started = await svc.start('research-1', { autoStart: false });
    const completed = await svc.execute(started.id);

    expect(completed.status).toBe('COMPLETED');
    expect(completed.technicalFailureCount).toBe(1);
    expect(completed.acceptedCount).toBe(1);

    const accepted = await svc.listResults(started.id);
    expect(accepted.items[0]?.source.name).toBe('Alpha 0');
    expect(accepted.items[0]?.technicalFailure).toBe(true);
    expect(accepted.items[0]?.commercialStatus).toBe('QUALIFIED');
    expect(accepted.items[0]?.operationalStatus).toBe('TECHNICAL_FAILURE');
  });

  it('keeps a historical SDR-016/SDR-017 run readable but never sendable', async () => {
    const store = new InMemoryStore(research());
    const at = new Date('2026-12-10T10:00:00.000Z');
    const oldRun: ContactDiscoveryRunRecord = {
      id: 'run-v2-old',
      researchId: 'research-1',
      status: 'COMPLETED',
      trigger: 'MANUAL',
      targetCountry: 'Latvia',
      qualificationVersion: 'contact-discovery-v2.1',
      policyVersion: 'contact-discovery-v2.1-policy-v1',
      promptVersion: 'contact-adjudication-v1',
      inputFingerprint: 'old-fingerprint',
      sourceResultSchemaVersion: 2,
      companyCount: 1,
      processedCount: 1,
      acceptedCount: 1,
      excludedCount: 0,
      technicalFailureCount: 0,
      usage: {},
      startKey: 'stage05:contact-discovery-v2.1:research-1',
      startedAt: at,
      completedAt: at,
      publishedAt: at,
      supersededAt: null,
      error: null,
      createdAt: at,
      updatedAt: at,
    };
    store.runs.set(oldRun.id, oldRun);
    store.results.set('run-v2-old:0', {
      id: 'result-v2-old',
      runId: oldRun.id,
      sourceCompanyIndex: 0,
      sourceCompanyKey: 'company:0:alpha.example',
      domain: 'alpha.example',
      companyName: 'Alpha 0',
      legalName: null,
      country: 'Latvia',
      profileHash: 'hash-0',
      decision: 'ACCEPTED',
      primaryExclusionReason: null,
      exclusionReasons: [],
      technicalFailure: false,
      checks: {},
      contacts: {
        emails: [
          {
            value: 'info@alpha.example',
            ownership: 'usable',
            sources: [
              {
                origin: 'firecrawl',
                method: 'page',
                sourceUrl: 'https://alpha.example/kontakti',
                quote: 'info@alpha.example',
              },
            ],
            employeeName: null,
            employeePosition: null,
            employeeAssociation: null,
            kind: 'general',
            sourceType: 'first-party',
            belongsToCompany: 'yes',
            confirmed: true,
            quote: 'info@alpha.example',
          },
        ],
        phones: [],
      },
      evidenceSources: [],
      metadata: {
        contactDiscovery: {
          validation: { contractVersion: 2 },
          emails: [{ value: 'info@alpha.example', ownership: 'usable' }],
        },
      } as unknown as ContactDiscoveryResultRecord['metadata'],
      createdAt: at,
      updatedAt: at,
    });

    const svc = service(store, runner((company) => success(company, true)));

    const latest = await svc.getLatest('research-1');
    const published = await svc.getPublished('research-1');
    const page = await svc.listResults(oldRun.id);

    expect(latest.qualificationVersion).toBe('contact-discovery-v2.1');
    expect(published.id).toBe(oldRun.id);
    expect(page.items).toHaveLength(1);
    expect(page.items[0]?.source.name).toBe('Alpha 0');
    expect(page.items[0]?.communicationReady).toBe(false);
    expect(page.items[0]?.communicationBlockers).toContain(
      'SOURCE_VERSION_NOT_VALIDATED',
    );
  });
});

