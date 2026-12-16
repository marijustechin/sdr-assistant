import { ConflictException } from '@nestjs/common';

import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  ContactDiscoveryResultRecord,
  ContactDiscoveryRunRecord,
  ContactDiscoveryUsage,
  ResearchRecord,
  SaveResultInput,
} from './contact-discovery.types.js';
import { emptyUsage } from './contact-discovery.types.js';

export const CONTACT_DISCOVERY_STORE = Symbol('CONTACT_DISCOVERY_STORE');

export class LostLeaseError extends Error {
  constructor() {
    super('The Contact Discovery run lease was lost.');
    this.name = 'LostLeaseError';
  }
}

export type RunCounts = {
  processedCount: number;
  acceptedCount: number;
  excludedCount: number;
  technicalFailureCount: number;
};

export type ResultFilter = {
  decision: 'ACCEPTED' | 'EXCLUDED';
  reason?: string;
  technicalFailure?: boolean;
  q?: string;
  cursor?: string;
  limit: number;
};

export type PagedResults = {
  items: ContactDiscoveryResultRecord[];
  nextCursor: string | null;
};

export type CreateRunInput = {
  researchId: string;
  trigger: 'AUTO' | 'MANUAL';
  targetCountry: string;
  qualificationVersion: string;
  policyVersion: string;
  promptVersion: string | null;
  inputFingerprint: string;
  sourceResultSchemaVersion: number | null;
  companyCount: number;
  startKey: string | null;
};

export interface ContactDiscoveryStore {
  findResearch(id: string): Promise<ResearchRecord | null>;
  findRun(id: string): Promise<ContactDiscoveryRunRecord | null>;
  findLatestRun(researchId: string): Promise<ContactDiscoveryRunRecord | null>;
  findPublishedRun(
    researchId: string,
  ): Promise<ContactDiscoveryRunRecord | null>;
  findRunByStartKey(
    researchId: string,
    startKey: string,
  ): Promise<ContactDiscoveryRunRecord | null>;
  findActiveRun(
    researchId: string,
  ): Promise<ContactDiscoveryRunRecord | null>;
  findFirstContactExecution(
    researchId: string,
  ): Promise<{ readonly id: string; readonly status: string } | null>;
  createRun(input: CreateRunInput): Promise<ContactDiscoveryRunRecord>;
  createRerunRun(input: CreateRunInput): Promise<ContactDiscoveryRunRecord>;
  claimRun(id: string, token: string, leaseMs: number): Promise<boolean>;
  heartbeat(id: string, token: string, leaseMs: number): Promise<boolean>;
  updateProgress(
    id: string,
    token: string,
    counts: RunCounts,
    usage: ContactDiscoveryUsage,
  ): Promise<boolean>;
  saveResult(
    input: SaveResultInput,
    token: string,
  ): Promise<ContactDiscoveryResultRecord>;
  findResultsForRun(
    runId: string,
  ): Promise<ContactDiscoveryResultRecord[]>;
  listResults(
    runId: string,
    filter: ResultFilter,
  ): Promise<PagedResults>;
  getResult(
    runId: string,
    resultId: string,
  ): Promise<ContactDiscoveryResultRecord | null>;
  completeAndPublish(
    id: string,
    token: string,
    counts: RunCounts,
    usage: ContactDiscoveryUsage,
  ): Promise<boolean>;
  failRun(id: string, token: string, error: string): Promise<void>;
  markInterrupted(id: string, token: string, error: string): Promise<void>;
}

export function asJson(value: object): Prisma.InputJsonValue {
  return value as unknown as Prisma.InputJsonValue;
}

function toUsage(value: Prisma.JsonValue): ContactDiscoveryUsage {
  const source =
    typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const number = (key: keyof ContactDiscoveryUsage): number => {
    const candidate = source[key];
    return typeof candidate === 'number' && Number.isFinite(candidate)
      ? candidate
      : 0;
  };
  return {
    ...emptyUsage(),
    fetches: number('fetches'),
    searches: number('searches'),
    llmCalls: number('llmCalls'),
    promptTokens: number('promptTokens'),
    completionTokens: number('completionTokens'),
    contactsExtracted: number('contactsExtracted'),
    contactsConfirmed: number('contactsConfirmed'),
    contactsUnconfirmed: number('contactsUnconfirmed'),
    technicalFailures: number('technicalFailures'),
    firecrawlRequests: number('firecrawlRequests'),
    firecrawlRateLimitResponses: number('firecrawlRateLimitResponses'),
    firecrawlRetries: number('firecrawlRetries'),
    firecrawlWaitMs: number('firecrawlWaitMs'),
    firecrawlRecoveredRequests: number('firecrawlRecoveredRequests'),
    firecrawlRateLimitFailures: number('firecrawlRateLimitFailures'),
    firecrawlAuthenticationFailures: number(
      'firecrawlAuthenticationFailures',
    ),
    firecrawlCreditFailures: number('firecrawlCreditFailures'),
    firecrawlTimeoutFailures: number('firecrawlTimeoutFailures'),
    firecrawlNetworkFailures: number('firecrawlNetworkFailures'),
    firecrawlPermanentFailures: number('firecrawlPermanentFailures'),
    firecrawlValidationFailures: number('firecrawlValidationFailures'),
    firecrawlCooldownUntil: number('firecrawlCooldownUntil'),
  };
}

function toRunRecord(row: {
  id: string;
  researchId: string;
  status: string;
  trigger: string;
  targetCountry: string;
  qualificationVersion: string;
  policyVersion: string;
  promptVersion: string | null;
  inputFingerprint: string;
  sourceResultSchemaVersion: number | null;
  companyCount: number;
  processedCount: number;
  acceptedCount: number;
  excludedCount: number;
  technicalFailureCount: number;
  usage: Prisma.JsonValue;
  startKey: string | null;
  startedAt: Date | null;
  executionLeaseUntil: Date | null;
  completedAt: Date | null;
  publishedAt: Date | null;
  supersededAt: Date | null;
  error: string | null;
  createdAt: Date;
  updatedAt: Date;
}): ContactDiscoveryRunRecord {
  return {
    id: row.id,
    researchId: row.researchId,
    status: row.status,
    trigger: row.trigger,
    targetCountry: row.targetCountry,
    qualificationVersion: row.qualificationVersion,
    policyVersion: row.policyVersion,
    promptVersion: row.promptVersion,
    inputFingerprint: row.inputFingerprint,
    sourceResultSchemaVersion: row.sourceResultSchemaVersion,
    companyCount: row.companyCount,
    processedCount: row.processedCount,
    acceptedCount: row.acceptedCount,
    excludedCount: row.excludedCount,
    technicalFailureCount: row.technicalFailureCount,
    usage: toUsage(row.usage) as unknown as Record<string, number>,
    startKey: row.startKey,
    startedAt: row.startedAt,
    executionLeaseUntil: row.executionLeaseUntil,
    completedAt: row.completedAt,
    publishedAt: row.publishedAt,
    supersededAt: row.supersededAt,
    error: row.error,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toResultRecord(row: {
  id: string;
  runId: string;
  sourceCompanyIndex: number;
  sourceCompanyKey: string;
  domain: string;
  companyName: string | null;
  legalName: string | null;
  country: string | null;
  profileHash: string;
  decision: string;
  primaryExclusionReason: string | null;
  exclusionReasons: string[];
  technicalFailure: boolean;
  checks: Prisma.JsonValue;
  contacts: Prisma.JsonValue;
  evidenceSources: Prisma.JsonValue;
  metadata: Prisma.JsonValue;
  createdAt: Date;
  updatedAt: Date;
}): ContactDiscoveryResultRecord {
  return {
    id: row.id,
    runId: row.runId,
    sourceCompanyIndex: row.sourceCompanyIndex,
    sourceCompanyKey: row.sourceCompanyKey,
    domain: row.domain,
    companyName: row.companyName,
    legalName: row.legalName,
    country: row.country,
    profileHash: row.profileHash,
    decision: row.decision as 'ACCEPTED' | 'EXCLUDED',
    primaryExclusionReason: row.primaryExclusionReason,
    exclusionReasons: row.exclusionReasons,
    technicalFailure: row.technicalFailure,
    checks: row.checks,
    contacts: row.contacts as unknown as ContactDiscoveryResultRecord['contacts'],
    evidenceSources:
      row.evidenceSources as unknown as ContactDiscoveryResultRecord['evidenceSources'],
    metadata:
      row.metadata as unknown as ContactDiscoveryResultRecord['metadata'],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function resultData(input: SaveResultInput) {
  return {
    runId: input.runId,
    sourceCompanyIndex: input.sourceCompanyIndex,
    sourceCompanyKey: input.sourceCompanyKey,
    domain: input.domain,
    companyName: input.companyName,
    legalName: input.legalName,
    country: input.country,
    profileHash: input.profileHash,
    decision: input.decision,
    primaryExclusionReason: input.primaryExclusionReason,
    exclusionReasons: [...input.exclusionReasons],
    technicalFailure: input.technicalFailure,
    checks: input.checks,
    contacts: asJson(input.contacts),
    evidenceSources: asJson(input.evidenceSources),
    metadata: asJson(input.metadata),
  };
}

async function lockExecution(
  tx: Prisma.TransactionClient,
  runId: string,
  token: string,
): Promise<boolean> {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM lead_qualification_runs
    WHERE id = ${runId}
      AND status::text = 'RUNNING'
      AND "executionToken" = ${token}
      AND "executionLeaseUntil" > NOW()
    FOR UPDATE
  `;
  return rows.length === 1;
}

export class PrismaContactDiscoveryStore implements ContactDiscoveryStore {
  constructor(private readonly prisma: PrismaService) {}

  async findResearch(id: string): Promise<ResearchRecord | null> {
    const row = await this.prisma.research.findUnique({
      where: { id },
      select: {
        id: true,
        status: true,
        country: true,
        result: true,
        commercialContext: true,
        product: {
          select: {
            name: true,
            description: true,
            commercialContext: true,
          },
        },
        communicationSettings: {
          select: {
            emailAccount: {
              select: {
                emailAddress: true,
                senderName: true,
                signatureCompany: true,
              },
            },
          },
        },
      },
    });

    if (row === null) return null;

    return {
      id: row.id,
      status: row.status,
      country: row.country,
      result: row.result,
      productName: row.product.name,
      productDescription: row.product.description,
      commercialContext: row.commercialContext,
      productCommercialContext: row.product.commercialContext,
      emailAccountAddress: row.communicationSettings?.emailAccount?.emailAddress ?? null,
      emailAccountSenderName: row.communicationSettings?.emailAccount?.senderName ?? null,
      emailAccountSignatureCompany:
        row.communicationSettings?.emailAccount?.signatureCompany ?? null,
    };
  }

  async findRun(id: string): Promise<ContactDiscoveryRunRecord | null> {
    const row = await this.prisma.leadQualificationRun.findUnique({
      where: { id },
    });
    return row === null ? null : toRunRecord(row);
  }

  async findLatestRun(
    researchId: string,
  ): Promise<ContactDiscoveryRunRecord | null> {
    const row = await this.prisma.leadQualificationRun.findFirst({
      where: { researchId },
      orderBy: { createdAt: 'desc' },
    });
    return row === null ? null : toRunRecord(row);
  }

  async findPublishedRun(
    researchId: string,
  ): Promise<ContactDiscoveryRunRecord | null> {
    const row = await this.prisma.leadQualificationRun.findFirst({
      where: { researchId, publishedAt: { not: null } },
      orderBy: { publishedAt: 'desc' },
    });
    return row === null ? null : toRunRecord(row);
  }

  async findRunByStartKey(
    researchId: string,
    startKey: string,
  ): Promise<ContactDiscoveryRunRecord | null> {
    const row = await this.prisma.leadQualificationRun.findUnique({
      where: { researchId_startKey: { researchId, startKey } },
    });
    return row === null ? null : toRunRecord(row);
  }

  async findActiveRun(
    researchId: string,
  ): Promise<ContactDiscoveryRunRecord | null> {
    const row = await this.prisma.leadQualificationRun.findFirst({
      where: {
        researchId,
        status: { in: ['QUEUED', 'RUNNING'] },
      },
      orderBy: { createdAt: 'desc' },
    });
    return row === null ? null : toRunRecord(row);
  }

  async findFirstContactExecution(
    researchId: string,
  ): Promise<{ readonly id: string; readonly status: string } | null> {
    return this.prisma.researchFirstContactExecution.findUnique({
      where: { researchId },
      select: { id: true, status: true },
    });
  }

  async createRun(
    input: CreateRunInput,
  ): Promise<ContactDiscoveryRunRecord> {
    const row = await this.prisma.leadQualificationRun.create({
      data: {
        researchId: input.researchId,
        trigger: input.trigger,
        targetCountry: input.targetCountry,
        qualificationVersion: input.qualificationVersion,
        policyVersion: input.policyVersion,
        promptVersion: input.promptVersion,
        inputFingerprint: input.inputFingerprint,
        sourceResultSchemaVersion: input.sourceResultSchemaVersion,
        companyCount: input.companyCount,
        startKey: input.startKey,
      },
    });
    return toRunRecord(row);
  }

  /**
   * Creates one rerun under the same database fence as first-contact start.
   *
   * The research row is locked for the transaction, so a concurrent rerun and
   * first-contact activation are serialized. The active-run, first-contact and
   * previous-publication checks are repeated inside the lock; the start key
   * remains the idempotency boundary for network retries.
   */
  async createRerunRun(
    input: CreateRunInput,
  ): Promise<ContactDiscoveryRunRecord> {
    return this.prisma.$transaction(async (tx) => {
      const startKey = input.startKey;
      if (startKey === null) {
        throw new ConflictException('A rerun requires an idempotency key.');
      }

      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM researches WHERE id = ${input.researchId} FOR UPDATE
      `;

      const existing = await tx.leadQualificationRun.findUnique({
        where: {
          researchId_startKey: {
            researchId: input.researchId,
            startKey,
          },
        },
      });
      if (existing !== null) return toRunRecord(existing);

      const active = await tx.leadQualificationRun.findFirst({
        where: {
          researchId: input.researchId,
          status: { in: ['QUEUED', 'RUNNING'] },
        },
        select: { id: true },
      });
      if (active !== null) {
        throw new ConflictException(
          'An active Contact Discovery run already exists for this research.',
        );
      }

      const execution = await tx.researchFirstContactExecution.findUnique({
        where: { researchId: input.researchId },
        select: { id: true },
      });
      if (execution !== null) {
        throw new ConflictException(
          'Contact Discovery cannot be rerun after first-contact communication has started.',
        );
      }

      const published = await tx.leadQualificationRun.findFirst({
        where: {
          researchId: input.researchId,
          publishedAt: { not: null },
        },
        select: { id: true },
      });
      if (published === null) {
        throw new ConflictException(
          'A published Contact Discovery run is required before rerunning.',
        );
      }

      const row = await tx.leadQualificationRun.create({
        data: {
          researchId: input.researchId,
          trigger: input.trigger,
          targetCountry: input.targetCountry,
          qualificationVersion: input.qualificationVersion,
          policyVersion: input.policyVersion,
          promptVersion: input.promptVersion,
          inputFingerprint: input.inputFingerprint,
          sourceResultSchemaVersion: input.sourceResultSchemaVersion,
          companyCount: input.companyCount,
          startKey,
        },
      });
      return toRunRecord(row);
    });
  }

  async claimRun(
    id: string,
    token: string,
    leaseMs: number,
  ): Promise<boolean> {
    const now = new Date();
    // First-contact activation locks the same research row. Rechecking inside
    // this transaction is the fence that prevents both operations succeeding.
    return this.prisma.$transaction(async (transaction) => {
      const run = await transaction.leadQualificationRun.findUnique({
        where: { id },
        select: { researchId: true },
      });
      if (run === null) return false;

      await transaction.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM researches WHERE id = ${run.researchId} FOR UPDATE
      `;

      const firstContact =
        await transaction.researchFirstContactExecution.findUnique({
          where: { researchId: run.researchId },
          select: { id: true },
        });
      if (firstContact !== null) {
        throw new ConflictException(
          'Contact Discovery cannot be resumed after first-contact communication has started.',
        );
      }

      const activeOther = await transaction.leadQualificationRun.findFirst({
        where: {
          researchId: run.researchId,
          id: { not: id },
          status: { in: ['QUEUED', 'RUNNING'] },
        },
        select: { id: true },
      });
      if (activeOther !== null) {
        throw new ConflictException(
          'Another Contact Discovery run is active for this research.',
        );
      }

      const result = await transaction.leadQualificationRun.updateMany({
        where: {
          id,
          OR: [
            { status: { in: ['QUEUED', 'INTERRUPTED', 'FAILED'] } },
            { status: 'RUNNING', executionLeaseUntil: { lt: now } },
          ],
        },
        data: {
          status: 'RUNNING',
          executionToken: token,
          executionLeaseUntil: new Date(now.getTime() + leaseMs),
          lastHeartbeatAt: now,
          startedAt: now,
          completedAt: null,
          error: null,
        },
      });
      return result.count === 1;
    });
  }

  async heartbeat(
    id: string,
    token: string,
    leaseMs: number,
  ): Promise<boolean> {
    const now = new Date();
    const result = await this.prisma.leadQualificationRun.updateMany({
      where: {
        id,
        status: 'RUNNING',
        executionToken: token,
        executionLeaseUntil: { gt: now },
      },
      data: {
        lastHeartbeatAt: now,
        executionLeaseUntil: new Date(now.getTime() + leaseMs),
      },
    });
    return result.count === 1;
  }

  async updateProgress(
    id: string,
    token: string,
    counts: RunCounts,
    usage: ContactDiscoveryUsage,
  ): Promise<boolean> {
    const result = await this.prisma.leadQualificationRun.updateMany({
      where: {
        id,
        status: 'RUNNING',
        executionToken: token,
        executionLeaseUntil: { gt: new Date() },
      },
      data: { ...counts, usage: asJson(usage) },
    });
    return result.count === 1;
  }

  async saveResult(
    input: SaveResultInput,
    token: string,
  ): Promise<ContactDiscoveryResultRecord> {
    const data = resultData(input);
    return this.prisma.$transaction(async (tx) => {
      if (!(await lockExecution(tx, input.runId, token))) {
        throw new LostLeaseError();
      }
      const row = await tx.leadQualificationResult.upsert({
        where: {
          runId_sourceCompanyIndex: {
            runId: input.runId,
            sourceCompanyIndex: input.sourceCompanyIndex,
          },
        },
        create: data,
        update: data,
      });
      return toResultRecord(row);
    });
  }

  async findResultsForRun(
    runId: string,
  ): Promise<ContactDiscoveryResultRecord[]> {
    const rows = await this.prisma.leadQualificationResult.findMany({
      where: { runId },
      orderBy: { sourceCompanyIndex: 'asc' },
    });
    return rows.map(toResultRecord);
  }

  async listResults(
    runId: string,
    filter: ResultFilter,
  ): Promise<PagedResults> {
    const where: Prisma.LeadQualificationResultWhereInput = {
      runId,
      decision: filter.decision,
    };
    if (filter.reason !== undefined) {
      where.primaryExclusionReason = filter.reason;
    }
    if (filter.technicalFailure !== undefined) {
      where.technicalFailure = filter.technicalFailure;
    }
    if (filter.q !== undefined && filter.q.trim().length > 0) {
      where.OR = [
        { companyName: { contains: filter.q, mode: 'insensitive' } },
        { domain: { contains: filter.q, mode: 'insensitive' } },
      ];
    }

    const rows = await this.prisma.leadQualificationResult.findMany({
      where,
      orderBy: { id: 'asc' },
      take: filter.limit + 1,
      ...(filter.cursor === undefined
        ? {}
        : { cursor: { id: filter.cursor }, skip: 1 }),
    });
    const hasMore = rows.length > filter.limit;
    const items = rows.slice(0, filter.limit).map(toResultRecord);
    return {
      items,
      nextCursor: hasMore ? items[items.length - 1]?.id ?? null : null,
    };
  }

  async getResult(
    runId: string,
    resultId: string,
  ): Promise<ContactDiscoveryResultRecord | null> {
    const row = await this.prisma.leadQualificationResult.findFirst({
      where: { id: resultId, runId },
    });
    return row === null ? null : toResultRecord(row);
  }

  async completeAndPublish(
    id: string,
    token: string,
    counts: RunCounts,
    usage: ContactDiscoveryUsage,
  ): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      if (counts.technicalFailureCount > 0) {
        throw new ConflictException(
          'A Contact Discovery run with unresolved technical failures cannot be published.',
        );
      }
      if (!(await lockExecution(tx, id, token))) return false;
      const run = await tx.leadQualificationRun.findUnique({ where: { id } });
      if (run === null) return false;

      const now = new Date();
      await tx.leadQualificationRun.updateMany({
        where: {
          researchId: run.researchId,
          publishedAt: { not: null },
          id: { not: id },
        },
        data: { publishedAt: null, supersededAt: now },
      });
      await tx.leadQualificationRun.update({
        where: { id },
        data: {
          ...counts,
          usage: asJson(usage),
          status: 'COMPLETED',
          completedAt: now,
          publishedAt: now,
          executionToken: null,
          executionLeaseUntil: null,
          error: null,
        },
      });
      return true;
    });
  }

  async failRun(id: string, token: string, error: string): Promise<void> {
    await this.prisma.leadQualificationRun.updateMany({
      where: { id, status: 'RUNNING', executionToken: token },
      data: {
        status: 'FAILED',
        error,
        executionToken: null,
        executionLeaseUntil: null,
        completedAt: new Date(),
      },
    });
  }

  async markInterrupted(
    id: string,
    token: string,
    error: string,
  ): Promise<void> {
    await this.prisma.leadQualificationRun.updateMany({
      where: { id, status: 'RUNNING', executionToken: token },
      data: {
        status: 'INTERRUPTED',
        error,
        executionToken: null,
        executionLeaseUntil: null,
      },
    });
  }
}
