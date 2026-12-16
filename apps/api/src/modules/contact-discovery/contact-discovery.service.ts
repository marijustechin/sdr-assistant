import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';

import {
  CONTACT_DISCOVERY_V3_POLICY_VERSION,
  CONTACT_DISCOVERY_V3_PROMPT_VERSION,
  CONTACT_DISCOVERY_V3_VERSION,
  contactDiscoveryLimits,
  contactDiscoveryV3RerunStartKey,
  contactDiscoveryV3StartKey,
  isContactDiscoveryV3RerunStartKey,
  type ContactDiscoveryLimits,
} from './contact-discovery.constants.js';
import {
  CONTACT_DISCOVERY_STORE,
  LostLeaseError,
  type ContactDiscoveryStore,
  type ResultFilter,
  type RunCounts,
} from './contact-discovery.repository.js';
import {
  deriveContactDiscoveryStatus,
  isContactDiscoveryValidatedVersion,
  toSaveResultInput,
} from './contact-discovery.result.js';
import {
  ContactDiscoveryInputError,
  parseResearchSource,
} from './contact-discovery.source.js';
import type {
  CompanyRunResult,
  ContactDiscoveryResultRecord,
  ContactDiscoveryRunRecord,
  ContactDiscoveryUsage,
  ResearchRecord,
  SaveResultInput,
  SourceCompany,
} from './contact-discovery.types.js';
import { addUsage, emptyUsage } from './contact-discovery.types.js';
import type { FirecrawlCoordinator } from '../platform/scrape/firecrawl-rate-limit.js';

export const CONTACT_DISCOVERY_COMPANY_RUNNER = Symbol(
  'CONTACT_DISCOVERY_COMPANY_RUNNER',
);

export type CompanyRunner = (input: {
  readonly company: SourceCompany;
  readonly source: ReturnType<typeof parseResearchSource>;
  readonly limits: ContactDiscoveryLimits;
}) => Promise<CompanyRunResult>;

export type StartOptions = {
  readonly idempotencyKey?: string;
  readonly trigger?: 'AUTO' | 'MANUAL';
  readonly autoStart?: boolean;
};

export type RerunOptions = {
  readonly idempotencyKey?: string;
  readonly autoStart?: boolean;
};

export type RerunStateView = {
  readonly eligible: boolean;
  readonly candidateCount: number;
  readonly blockingReasons: string[];
  readonly activeRunId: string | null;
  readonly publishedRunId: string | null;
};

export type ListOptions = {
  readonly decision?: 'ACCEPTED' | 'EXCLUDED';
  readonly reason?: string;
  readonly technicalFailure?: boolean;
  readonly q?: string;
  readonly cursor?: string;
  readonly limit?: number;
};

export type RunView = {
  id: string;
  researchId: string;
  status: string;
  trigger: string;
  targetCountry: string;
  qualificationVersion: string;
  policyVersion: string;
  promptVersion: string | null;
  inputFingerprint: string;
  companyCount: number;
  processedCount: number;
  acceptedCount: number;
  excludedCount: number;
  technicalFailureCount: number;
  usage: Record<string, number>;
  startedAt: string | null;
  completedAt: string | null;
  publishedAt: string | null;
  supersededAt: string | null;
  error: string | null;
  incomplete: boolean;
};

export type ResultView = {
  id: string;
  runId: string;
  source: {
    researchId: string;
    sourceCompanyIndex: number;
    sourceCompanyKey: string;
    domain: string;
    profileHash: string;
    name: string | null;
    legalName: string | null;
    country: string | null;
  };
  decision: 'ACCEPTED' | 'EXCLUDED';
  primaryExclusionReason: string | null;
  exclusionReasons: string[];
  technicalFailure: boolean;
  checks: unknown;
  contacts: ContactDiscoveryResultRecord['contacts'];
  evidenceSources: ContactDiscoveryResultRecord['evidenceSources'];
  metadata: ContactDiscoveryResultRecord['metadata'];
  commercialStatus: ReturnType<
    typeof deriveContactDiscoveryStatus
  >['commercialStatus'];
  contactStatus: ReturnType<typeof deriveContactDiscoveryStatus>['contactStatus'];
  operationalStatus: ReturnType<
    typeof deriveContactDiscoveryStatus
  >['operationalStatus'];
  communicationReady: boolean;
  communicationBlockers: string[];
  createdAt: string;
  updatedAt: string;
};

class RunWideFailure extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'RunWideFailure';
    this.code = code;
  }
}

function toIso(value: Date | null): string | null {
  return value === null ? null : value.toISOString();
}

function runView(run: ContactDiscoveryRunRecord): RunView {
  const incomplete =
    run.status === 'FAILED' && run.error === 'TECHNICAL_FAILURES_REMAIN';

  return {
    id: run.id,
    researchId: run.researchId,
    status: run.status,
    trigger: run.trigger,
    targetCountry: run.targetCountry,
    qualificationVersion: run.qualificationVersion,
    policyVersion: run.policyVersion,
    promptVersion: run.promptVersion,
    inputFingerprint: run.inputFingerprint,
    companyCount: run.companyCount,
    processedCount: run.processedCount,
    acceptedCount: run.acceptedCount,
    excludedCount: run.excludedCount,
    technicalFailureCount: run.technicalFailureCount,
    usage: run.usage,
    startedAt: toIso(run.startedAt),
    completedAt: toIso(run.completedAt),
    publishedAt: toIso(run.publishedAt),
    supersededAt: toIso(run.supersededAt),
    error:
      run.error === null
        ? null
        : incomplete
          ? 'Contact Discovery is incomplete: unresolved technical failures remain.'
          : 'The Contact Discovery run did not complete.',
    incomplete,
  };
}

function resultView(
  result: ContactDiscoveryResultRecord,
  researchId: string,
  validatedVersion: boolean,
): ResultView {
  return {
    id: result.id,
    runId: result.runId,
    source: {
      researchId,
      sourceCompanyIndex: result.sourceCompanyIndex,
      sourceCompanyKey: result.sourceCompanyKey,
      domain: result.domain,
      profileHash: result.profileHash,
      name: result.companyName,
      legalName: result.legalName,
      country: result.country,
    },
    decision: result.decision,
    primaryExclusionReason: result.primaryExclusionReason,
    exclusionReasons: [...result.exclusionReasons],
    technicalFailure: result.technicalFailure,
    checks: result.checks,
    contacts: result.contacts,
    evidenceSources: result.evidenceSources,
    metadata: result.metadata,
    ...deriveContactDiscoveryStatus(result, validatedVersion),
    createdAt: result.createdAt.toISOString(),
    updatedAt: result.updatedAt.toISOString(),
  };
}

function counts(
  results: Iterable<ContactDiscoveryResultRecord>,
): RunCounts {
  let processedCount = 0;
  let acceptedCount = 0;
  let excludedCount = 0;
  let technicalFailureCount = 0;

  for (const result of results) {
    processedCount += 1;
    if (result.decision === 'ACCEPTED') acceptedCount += 1;
    else excludedCount += 1;
    if (result.technicalFailure) technicalFailureCount += 1;
  }

  return { processedCount, acceptedCount, excludedCount, technicalFailureCount };
}

function usageFromResults(
  results: Iterable<ContactDiscoveryResultRecord>,
): ContactDiscoveryUsage {
  const usage = emptyUsage();

  for (const result of results) {
    const provider = result.metadata.providerDiagnostics;
    addUsage(usage, {
      fetches: result.metadata.fetches ?? 0,
      searches: result.metadata.searches ?? 0,
      llmCalls: result.metadata.llmCalls ?? 0,
      promptTokens: result.metadata.promptTokens ?? 0,
      completionTokens: result.metadata.completionTokens ?? 0,
      contactsExtracted: result.contacts.emails.length,
      contactsConfirmed: result.contacts.emails.filter(
        (email) => email.confirmed,
      ).length,
      contactsUnconfirmed: result.contacts.emails.filter(
        (email) => !email.confirmed,
      ).length,
      technicalFailures: result.technicalFailure ? 1 : 0,
      firecrawlRequests: provider?.firecrawlRequests ?? 0,
      firecrawlRateLimitResponses:
        provider?.firecrawlRateLimitResponses ?? 0,
      firecrawlRetries: provider?.firecrawlRetries ?? 0,
      firecrawlWaitMs: provider?.firecrawlWaitMs ?? 0,
      firecrawlRecoveredRequests:
        provider?.firecrawlRecoveredRequests ?? 0,
      firecrawlRateLimitFailures:
        provider?.firecrawlRateLimitFailures ?? 0,
      firecrawlAuthenticationFailures:
        provider?.firecrawlAuthenticationFailures ?? 0,
      firecrawlCreditFailures: provider?.firecrawlCreditFailures ?? 0,
      firecrawlTimeoutFailures: provider?.firecrawlTimeoutFailures ?? 0,
      firecrawlNetworkFailures: provider?.firecrawlNetworkFailures ?? 0,
      firecrawlPermanentFailures:
        provider?.firecrawlPermanentFailures ?? 0,
      firecrawlValidationFailures:
        provider?.firecrawlValidationFailures ?? 0,
      firecrawlCooldownUntil: 0,
    });
  }

  return usage;
}

function isUniqueConflict(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

function failedCompanyResult(
  company: SourceCompany,
  error: unknown,
): CompanyRunResult {
  const message = error instanceof Error ? error.message : String(error);
  return {
    company,
    commercialFit: 'uncertain',
    commercialReason: null,
    contacts: [],
    technicalFailure: true,
    error: message,
    pages: [],
    homepage: null,
    exaQueries: [],
    evidenceSources: [],
    usage: { ...emptyUsage(), technicalFailures: 1 },
  };
}

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) return [];
  const results = new Array<R>(items.length);
  let next = 0;
  let failure: unknown = null;

  const runWorker = async (): Promise<void> => {
    for (;;) {
      if (failure !== null) return;
      const index = next;
      next += 1;
      if (index >= items.length) return;
      try {
        results[index] = await worker(items[index]);
      } catch (error) {
        failure = error;
        return;
      }
    }
  };

  await Promise.all(
    Array.from(
      { length: Math.max(1, Math.min(concurrency, items.length)) },
      () => runWorker(),
    ),
  );

  if (failure !== null) throw failure;
  return results;
}

@Injectable()
export class ContactDiscoveryService {
  private readonly logger = new Logger(ContactDiscoveryService.name);
  private readonly limits: ContactDiscoveryLimits;

  constructor(
    @Inject(CONTACT_DISCOVERY_STORE)
    private readonly store: ContactDiscoveryStore,
    @Inject(CONTACT_DISCOVERY_COMPANY_RUNNER)
    private readonly runner: CompanyRunner,
    limits: ContactDiscoveryLimits = contactDiscoveryLimits(),
    private readonly onRerunPublished?: (researchId: string) => Promise<void>,
    private readonly firecrawlCoordinator?: FirecrawlCoordinator,
  ) {
    this.limits = limits;
  }

  async start(
    researchId: string,
    options: StartOptions = {},
  ): Promise<RunView> {
    const research = await this.store.findResearch(researchId);
    if (research === null) throw new NotFoundException('Research not found.');

    let source: ReturnType<typeof parseResearchSource>;
    try {
      source = parseResearchSource(research, this.limits.maxCompaniesPerRun);
    } catch (error) {
      if (error instanceof ContactDiscoveryInputError) {
        throw new UnprocessableEntityException({
          code: error.code,
          message: error.message,
        });
      }
      throw error;
    }

    const canonicalKey = contactDiscoveryV3StartKey(researchId);
    const requestedKey = options.idempotencyKey?.trim() || null;
    if (requestedKey !== null && requestedKey !== canonicalKey) {
      throw new ConflictException(
        'Contact Discovery V3 uses one canonical start key; a different idempotency key is not accepted.',
      );
    }

    const previous = await this.store.findRunByStartKey(
      researchId,
      canonicalKey,
    );
    if (previous !== null) return runView(previous);

    const active = await this.store.findActiveRun(researchId);
    if (active !== null) {
      throw new ConflictException(
        'An active Contact Discovery run already exists for this research.',
      );
    }

    let run: ContactDiscoveryRunRecord;
    try {
      run = await this.store.createRun({
        researchId,
        trigger: options.trigger ?? 'MANUAL',
        targetCountry: source.targetCountry,
        qualificationVersion: CONTACT_DISCOVERY_V3_VERSION,
        policyVersion: CONTACT_DISCOVERY_V3_POLICY_VERSION,
        promptVersion: CONTACT_DISCOVERY_V3_PROMPT_VERSION,
        inputFingerprint: source.inputFingerprint,
        sourceResultSchemaVersion: source.resultSchemaVersion,
        companyCount: source.companies.length,
        startKey: canonicalKey,
      });
    } catch (error) {
      if (!isUniqueConflict(error)) throw error;
      const existing = await this.store.findRunByStartKey(
        researchId,
        canonicalKey,
      );
      if (existing !== null) return runView(existing);
      throw new ConflictException('A conflicting run already exists.');
    }

    if (options.autoStart !== false) {
      void this.execute(run.id).catch(() => undefined);
    }

    return runView(run);
  }

  async getRerunState(researchId: string): Promise<RerunStateView> {
    const research = await this.store.findResearch(researchId);
    if (research === null) throw new NotFoundException('Research not found.');

    return this.buildRerunState(research);
  }

  async rerun(
    researchId: string,
    options: RerunOptions = {},
  ): Promise<RunView> {
    const research = await this.store.findResearch(researchId);
    if (research === null) throw new NotFoundException('Research not found.');

    if (research.status !== 'COMPLETED') {
      throw new ConflictException(
        'Contact Discovery can be rerun only after the research has completed.',
      );
    }

    let source: ReturnType<typeof parseResearchSource>;
    try {
      source = parseResearchSource(research, this.limits.maxCompaniesPerRun);
    } catch (error) {
      if (error instanceof ContactDiscoveryInputError) {
        throw new UnprocessableEntityException({
          code: error.code,
          message: error.message,
        });
      }
      throw error;
    }

    const idempotencyKey =
      options.idempotencyKey?.trim() || randomUUID();
    if (idempotencyKey.length > 200) {
      throw new BadRequestException(
        'The rerun idempotency key must be at most 200 characters.',
      );
    }

    const startKey = contactDiscoveryV3RerunStartKey(
      researchId,
      idempotencyKey,
    );
    const existing = await this.store.findRunByStartKey(researchId, startKey);
    if (existing !== null) {
      if (
        options.autoStart !== false &&
        existing.status === 'QUEUED'
      ) {
        void this.execute(existing.id).catch(() => undefined);
      }
      return runView(existing);
    }

    const state = await this.buildRerunState(research, source);
    if (!state.eligible) {
      throw new ConflictException(
        this.rerunBlockMessage(state.blockingReasons[0] ?? null),
      );
    }

    // The store repeats the eligibility checks inside a transaction that locks
    // the research row. This is the race fence against first-contact start and
    // another concurrent rerun.
    const run = await this.store.createRerunRun({
      researchId,
      trigger: 'MANUAL',
      targetCountry: source.targetCountry,
      qualificationVersion: CONTACT_DISCOVERY_V3_VERSION,
      policyVersion: CONTACT_DISCOVERY_V3_POLICY_VERSION,
      promptVersion: CONTACT_DISCOVERY_V3_PROMPT_VERSION,
      inputFingerprint: source.inputFingerprint,
      sourceResultSchemaVersion: source.resultSchemaVersion,
      companyCount: source.companies.length,
      startKey,
    });

    if (
      options.autoStart !== false &&
      (run.status === 'QUEUED' || run.status === 'INTERRUPTED')
    ) {
      void this.execute(run.id).catch(() => undefined);
    }

    return runView(run);
  }

  async getRun(runId: string): Promise<RunView> {
    const run = await this.store.findRun(runId);
    if (run === null) throw new NotFoundException('Run not found.');
    return runView(run);
  }

  async getLatest(researchId: string): Promise<RunView> {
    const run = await this.store.findLatestRun(researchId);
    if (run === null) {
      throw new NotFoundException('No Contact Discovery run exists.');
    }
    return runView(run);
  }

  async getPublished(researchId: string): Promise<RunView> {
    const run = await this.store.findPublishedRun(researchId);
    if (run === null) {
      throw new NotFoundException('No published Contact Discovery run exists.');
    }
    return runView(run);
  }

  async resume(runId: string): Promise<RunView> {
    const run = await this.store.findRun(runId);
    if (run === null) throw new NotFoundException('Run not found.');
    // Any first-contact execution freezes the recipient queue, so a recovered
    // publication could never reconcile a usable queue. Keep resume symmetric
    // with the existing rerun FIRST_CONTACT_EXISTS guard.
    const firstContact = await this.store.findFirstContactExecution(
      run.researchId,
    );
    if (firstContact !== null) {
      throw new ConflictException(
        'Contact Discovery cannot be resumed after first-contact communication has started.',
      );
    }
    if (run.status === 'COMPLETED') {
      throw new ConflictException('A completed run cannot be resumed.');
    }
    if (
      run.status === 'RUNNING' &&
      run.executionLeaseUntil !== null &&
      run.executionLeaseUntil.getTime() > Date.now()
    ) {
      throw new ConflictException(
        'The Contact Discovery run is already active.',
      );
    }
    const active = await this.store.findActiveRun(run.researchId);
    if (active !== null && active.id !== run.id) {
      throw new ConflictException(
        'Another Contact Discovery run is active for this research.',
      );
    }

    const token = randomUUID();
    const claimed = await this.store.claimRun(
      run.id,
      token,
      this.limits.leaseMs,
    );
    if (!claimed) {
      throw new ConflictException(
        'The Contact Discovery run is active under another owner or cannot be claimed.',
      );
    }

    void this.execute(runId, { run, token }).catch(() => undefined);
    const current = await this.store.findRun(runId);
    return runView(current ?? run);
  }

  async listResults(
    runId: string,
    options: ListOptions = {},
  ): Promise<{ items: ResultView[]; nextCursor: string | null }> {
    const run = await this.store.findRun(runId);
    if (run === null) throw new NotFoundException('Run not found.');

    const filter: ResultFilter = {
      decision: options.decision ?? 'ACCEPTED',
      reason: options.reason,
      technicalFailure: options.technicalFailure,
      q: options.q,
      cursor: options.cursor,
      limit: Math.max(1, Math.min(100, options.limit ?? 50)),
    };
    const page = await this.store.listResults(runId, filter);
    const validated = isContactDiscoveryValidatedVersion(
      run.qualificationVersion,
    );

    return {
      items: page.items.map((result) =>
        resultView(result, run.researchId, validated),
      ),
      nextCursor: page.nextCursor,
    };
  }

  async getResult(runId: string, resultId: string): Promise<ResultView> {
    const run = await this.store.findRun(runId);
    if (run === null) throw new NotFoundException('Run not found.');
    const result = await this.store.getResult(runId, resultId);
    if (result === null) {
      throw new NotFoundException('Contact Discovery result not found.');
    }
    return resultView(
      result,
      run.researchId,
      isContactDiscoveryValidatedVersion(run.qualificationVersion),
    );
  }

  async execute(
    runId: string,
    preclaimed?: { readonly run: ContactDiscoveryRunRecord; readonly token: string },
  ): Promise<RunView> {
    const run = preclaimed?.run ?? (await this.store.findRun(runId));
    if (run === null) throw new NotFoundException('Run not found.');
    if (run.status === 'COMPLETED') return runView(run);

    const token = preclaimed?.token ?? randomUUID();
    if (preclaimed === undefined) {
      const claimed = await this.store.claimRun(
        run.id,
        token,
        this.limits.leaseMs,
      );
      if (!claimed) {
        throw new ConflictException(
          'The Contact Discovery run is active under another owner or cannot be claimed.',
        );
      }
    }

    const runStartedAt = new Date();
    let leaseHeld = true;
    let unsubscribeCooldown: (() => void) | undefined;
    const heartbeat = setInterval(() => {
      void this.store
        .heartbeat(run.id, token, this.limits.leaseMs)
        .then((held) => {
          if (!held) leaseHeld = false;
        })
        .catch(() => {
          leaseHeld = false;
        });
    }, this.limits.heartbeatMs);
    heartbeat.unref();

    try {
      const research = await this.store.findResearch(run.researchId);
      if (research === null) {
        throw new UnprocessableEntityException('Research no longer exists.');
      }

      const source = parseResearchSource(
        research,
        this.limits.maxCompaniesPerRun,
      );
      if (source.inputFingerprint !== run.inputFingerprint) {
        throw new RunWideFailure(
          'INPUT_CHANGED',
          'The research input changed after the run was created.',
        );
      }

      const existing = await this.store.findResultsForRun(run.id);
      const byIndex = new Map<number, ContactDiscoveryResultRecord>();
      for (const result of existing) {
        byIndex.set(result.sourceCompanyIndex, result);
      }
      let providerCooldownUntil = 0;
      let currentCounts: RunCounts = counts(byIndex.values());
      let currentUsage: ContactDiscoveryUsage = {
        ...usageFromResults(byIndex.values()),
        firecrawlCooldownUntil: providerCooldownUntil,
      };

      unsubscribeCooldown = this.firecrawlCoordinator?.subscribeCooldown(
        (cooldownUntil) => {
          providerCooldownUntil = Math.max(
            providerCooldownUntil,
            cooldownUntil,
          );
          currentUsage = {
            ...currentUsage,
            firecrawlCooldownUntil: providerCooldownUntil,
          };
          void this.store
            .updateProgress(
              run.id,
              token,
              currentCounts,
              currentUsage,
            )
            .then((updated) => {
              if (!updated) leaseHeld = false;
            })
            .catch(() => {
              leaseHeld = false;
            });
        },
      );

      const pending = source.companies.filter((company) => {
        const current = byIndex.get(company.sourceIndex);
        return current === undefined || current.technicalFailure;
      });

      await mapWithConcurrency(
        pending,
        this.limits.concurrency,
        async (company) => {
          if (!leaseHeld) throw new LostLeaseError();
          const elapsedMs = Date.now() - runStartedAt.getTime();
          const providerWaitMs = currentUsage.firecrawlWaitMs;
          if (elapsedMs - providerWaitMs > this.limits.runDurationMs) {
            throw new RunWideFailure(
              'RUN_DURATION_EXCEEDED',
              'The Contact Discovery run exceeded its duration limit.',
            );
          }

          const startedAt = new Date();
          let companyResult: CompanyRunResult;
          try {
            companyResult = await this.runner({
              company,
              source,
              limits: this.limits,
            });
          } catch (error) {
            companyResult = failedCompanyResult(company, error);
          }
          const completedAt = new Date();

          const input: SaveResultInput = toSaveResultInput({
            runId: run.id,
            source,
            result: companyResult,
            startedAt,
            completedAt,
          });
          const saved = await this.store.saveResult(input, token);
          byIndex.set(saved.sourceCompanyIndex, saved);

          currentCounts = counts(byIndex.values());
          currentUsage = {
            ...usageFromResults(byIndex.values()),
            firecrawlCooldownUntil: providerCooldownUntil,
          };
          const updated = await this.store.updateProgress(
            run.id,
            token,
            currentCounts,
            currentUsage,
          );
          if (!updated) throw new LostLeaseError();
        },
      );

      const all = [...byIndex.values()];
      if (all.length !== source.companies.length) {
        throw new RunWideFailure(
          'INCOMPLETE_RESULTS',
          'The run did not persist every company.',
        );
      }

      const finalCounts = counts(all);
      const finalUsage: ContactDiscoveryUsage = {
        ...usageFromResults(all),
        firecrawlCooldownUntil: 0,
      };
      currentCounts = finalCounts;
      currentUsage = finalUsage;
      const progressSaved = await this.store.updateProgress(
        run.id,
        token,
        finalCounts,
        finalUsage,
      );
      if (!progressSaved) throw new LostLeaseError();

      if (finalCounts.technicalFailureCount > 0) {
        await this.store.failRun(
          run.id,
          token,
          'TECHNICAL_FAILURES_REMAIN',
        );
        const current = await this.store.findRun(run.id);
        return runView(current ?? run);
      }

      const completed = await this.store.completeAndPublish(
        run.id,
        token,
        finalCounts,
        finalUsage,
      );
      if (!completed) throw new LostLeaseError();

      if (
        isContactDiscoveryV3RerunStartKey(run.startKey) &&
        this.onRerunPublished !== undefined
      ) {
        try {
          await this.onRerunPublished(run.researchId);
        } catch {
          this.logger.warn(
            `Recipient queue reconciliation after Contact Discovery rerun failed for research ${run.researchId}. The published run remains available and the queue will be reconciled on the next read.`,
          );
        }
      }

      const current = await this.store.findRun(run.id);
      return runView(current ?? run);
    } catch (error) {
      if (error instanceof LostLeaseError) {
        await this.store.markInterrupted(
          run.id,
          token,
          'Execution lease was lost.',
        );
        throw new ConflictException(
          'The Contact Discovery run lease was lost and the run was interrupted.',
        );
      }

      await this.store.failRun(
        run.id,
        token,
        error instanceof Error ? error.name : 'Contact Discovery run failed.',
      );
      throw error;
    } finally {
      clearInterval(heartbeat);
      unsubscribeCooldown?.();
    }
  }

  private async buildRerunState(
    research: ResearchRecord,
    parsedSource?: ReturnType<typeof parseResearchSource>,
  ): Promise<RerunStateView> {
    const blockingReasons: string[] = [];
    let candidateCount = 0;

    if (research.status !== 'COMPLETED') {
      blockingReasons.push('RESEARCH_NOT_COMPLETED');
    }

    try {
      const source =
        parsedSource ??
        parseResearchSource(research, this.limits.maxCompaniesPerRun);
      candidateCount = source.companies.length;
    } catch (error) {
      if (!(error instanceof ContactDiscoveryInputError)) throw error;
      blockingReasons.push('RESEARCH_CANDIDATES_INVALID');
    }

    const [published, active, firstContact] = await Promise.all([
      this.store.findPublishedRun(research.id),
      this.store.findActiveRun(research.id),
      this.store.findFirstContactExecution(research.id),
    ]);

    if (published === null) blockingReasons.push('PUBLISHED_RUN_MISSING');
    if (active !== null) blockingReasons.push('CONTACT_DISCOVERY_ACTIVE');
    if (firstContact !== null) blockingReasons.push('FIRST_CONTACT_EXISTS');

    return {
      eligible: blockingReasons.length === 0,
      candidateCount,
      blockingReasons,
      activeRunId: active?.id ?? null,
      publishedRunId: published?.id ?? null,
    };
  }

  private rerunBlockMessage(reason: string | null): string {
    switch (reason) {
      case 'RESEARCH_NOT_COMPLETED':
        return 'Contact Discovery can be rerun only after the research has completed.';
      case 'RESEARCH_CANDIDATES_INVALID':
        return 'The research does not contain valid Contact Discovery candidates.';
      case 'PUBLISHED_RUN_MISSING':
        return 'A published Contact Discovery run is required before rerunning.';
      case 'CONTACT_DISCOVERY_ACTIVE':
        return 'An active Contact Discovery run already exists for this research.';
      case 'FIRST_CONTACT_EXISTS':
        return 'Contact Discovery cannot be rerun after first-contact communication has started.';
      default:
        return 'Contact Discovery cannot be rerun for this research.';
    }
  }
}
