import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';

import {
  CONTACT_DISCOVERY_V3_POLICY_VERSION,
  CONTACT_DISCOVERY_V3_PROMPT_VERSION,
  CONTACT_DISCOVERY_V3_VERSION,
  contactDiscoveryLimits,
  contactDiscoveryV3StartKey,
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
  SaveResultInput,
  SourceCompany,
} from './contact-discovery.types.js';
import { addUsage, emptyUsage } from './contact-discovery.types.js';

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
      run.error === null ? null : 'The Contact Discovery run did not complete.',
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
  private readonly limits: ContactDiscoveryLimits;

  constructor(
    @Inject(CONTACT_DISCOVERY_STORE)
    private readonly store: ContactDiscoveryStore,
    @Inject(CONTACT_DISCOVERY_COMPANY_RUNNER)
    private readonly runner: CompanyRunner,
    limits: ContactDiscoveryLimits = contactDiscoveryLimits(),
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
    if (run.status === 'COMPLETED') {
      throw new ConflictException('A completed run cannot be resumed.');
    }
    void this.execute(runId).catch(() => undefined);
    return runView(run);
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

  async execute(runId: string): Promise<RunView> {
    const run = await this.store.findRun(runId);
    if (run === null) throw new NotFoundException('Run not found.');
    if (run.status === 'COMPLETED') return runView(run);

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

    const runStartedAt = new Date();
    let leaseHeld = true;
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

      const pending = source.companies.filter((company) => {
        const current = byIndex.get(company.sourceIndex);
        return current === undefined || current.technicalFailure;
      });

      const usage = existing.reduce<ContactDiscoveryUsage>(
        (total, result) => {
          addUsage(total, {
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
          });
          return total;
        },
        emptyUsage(),
      );

      await mapWithConcurrency(
        pending,
        this.limits.concurrency,
        async (company) => {
          if (!leaseHeld) throw new LostLeaseError();
          if (Date.now() - runStartedAt.getTime() > this.limits.runDurationMs) {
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

          addUsage(usage, companyResult.usage);
          const input: SaveResultInput = toSaveResultInput({
            runId: run.id,
            source,
            result: companyResult,
            startedAt,
            completedAt,
          });
          const saved = await this.store.saveResult(input, token);
          byIndex.set(saved.sourceCompanyIndex, saved);

          const updated = await this.store.updateProgress(
            run.id,
            token,
            counts(byIndex.values()),
            usage,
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

      const completed = await this.store.completeAndPublish(
        run.id,
        token,
        counts(all),
        usage,
      );
      if (!completed) throw new LostLeaseError();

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
    }
  }
}
