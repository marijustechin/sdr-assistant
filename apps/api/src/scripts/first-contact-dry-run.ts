import { PrismaService } from '../modules/prisma/prisma.service.js';
import { PrismaFirstContactStore } from '../modules/first-contact/prisma-first-contact.store.js';
import { PrismaCommunicationHistoryStore } from '../modules/communication-history/prisma-communication-history.store.js';
import { PrismaCommunicationSemanticStore } from '../modules/communication-history/prisma-communication-semantic.store.js';
import { CommunicationHistoryIndexService } from '../modules/communication-history/communication-history.index.service.js';
import { CommunicationHistoryService } from '../modules/communication-history/communication-history.service.js';
import {
  CommunicationHistorySemanticService,
} from '../modules/communication-history/communication-history.semantic.service.js';
import type { SemanticChat } from '../modules/communication-history/communication-history.semantic.classifier.js';
import {
  SEMANTIC_MODEL,
  SEMANTIC_PROMPT_VERSION,
} from '../modules/communication-history/communication-history.semantic.types.js';
import { MailboxContentCipher } from '../modules/platform/crypto/mailbox-content-cipher.js';
import { FirstContactSemanticAdapter } from '../modules/first-contact/first-contact.semantic.adapter.js';
import { FirstContactHistoryAdapter } from '../modules/first-contact/first-contact.history.adapter.js';
import {
  UNIVERSAL_SENDING_POLICY_VERSION,
  UniversalSendingPolicyGate,
  type UniversalSendingTier,
} from '../modules/first-contact/universal-sending.policy.js';
import {
  companyForDomain,
  eligibilityForInboundOnly,
  eligibilityFromSemanticAssessment,
} from '../modules/first-contact/first-contact.eligibility.js';
import {
  addressDomain,
  recipientAddresses,
  recipientDomain,
  recipientPolicyEvidence,
} from '../modules/first-contact/first-contact.runtime.js';
import type {
  RecipientRecord,
} from '../modules/first-contact/first-contact.types.js';

const LITHUANIA_RESEARCH_ID = 'cmww8smxb0000z4swhooukamv';
const LATVIA_RESEARCH_ID = 'cmx3683wv0000jsswd13kt82f';

const DEFAULT_RESEARCH_IDS = [
  LITHUANIA_RESEARCH_ID,
  LATVIA_RESEARCH_ID,
] as const;

/**
 * The only expected recipient totals for this acceptance dry run. They make a
 * silently empty or unexpectedly grown queue fail the run instead of producing
 * a misleading "PASS".
 */
const EXPECTED_TOTALS: Readonly<Record<string, number>> = {
  [LITHUANIA_RESEARCH_ID]: 71,
  [LATVIA_RESEARCH_ID]: 38,
};

const EXPECTED_POLICY_ELIGIBLE: Readonly<Record<string, number>> = {
  [LITHUANIA_RESEARCH_ID]: 71,
  [LATVIA_RESEARCH_ID]: 38,
};

const EXPECTED_FINAL_ELIGIBLE: Readonly<Record<string, number>> = {
  [LITHUANIA_RESEARCH_ID]: 49,
  [LATVIA_RESEARCH_ID]: 22,
};

type Disposition = {
  readonly status: 'ELIGIBLE' | 'SKIPPED';
  readonly reason: string;
  readonly detail: string | null;
};

type RowReport = {
  readonly recipient: RecipientRecord;
  readonly policyAllowed: boolean;
  readonly policyCode: string;
  readonly tier: UniversalSendingTier;
  readonly effectiveEmail: string | null;
  readonly correction: boolean;
  readonly suppressed: boolean;
  readonly prior: boolean;
  readonly disposition: Disposition;
};

type ResearchSummary = {
  readonly researchId: string;
  readonly country: string;
  readonly total: number;
  readonly queuePrepared: boolean;
  readonly policyEligible: number;
  readonly finalEligible: number;
  readonly semanticPending: number;
  readonly consolvaSuppressed: boolean | null;
};

type CountSnapshot = {
  readonly executions: bigint;
  readonly sends: bigint;
  readonly suppressions: bigint;
};

const disabledChat: SemanticChat = async () => {
  throw new Error('LLM_DISABLED_FOR_DRY_RUN');
};

function normalizeForReport(value: string): string {
  return value.trim().toLowerCase();
}

function countDisposition(rows: readonly RowReport[]): Map<string, number> {
  const counts = new Map<string, number>();

  for (const row of rows) {
    const key =
      row.disposition.status === 'ELIGIBLE'
        ? 'FINAL_ELIGIBLE'
        : row.disposition.reason;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  return counts;
}

function formatCounts(counts: ReadonlyMap<string, number>): string {
  return [...counts.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, count]) => `${key}:${count}`)
    .join(',');
}

function countValues(values: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>();

  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }

  return counts;
}

async function readCounts(prisma: PrismaService): Promise<CountSnapshot> {
  const [row] = await prisma.$queryRaw<CountSnapshot[]>`
    SELECT
      (SELECT count(*) FROM research_first_contact_executions) AS executions,
      (SELECT count(*) FROM research_first_contact_sends) AS sends,
      (SELECT count(*) FROM communication_suppressions) AS suppressions
  `;

  if (row === undefined) {
    throw new Error('Could not read the durable first-contact counts.');
  }

  return row;
}

async function runResearch(input: {
  readonly researchId: string;
  readonly store: PrismaFirstContactStore;
  readonly history: FirstContactHistoryAdapter;
  readonly semantic: FirstContactSemanticAdapter;
  readonly policy: UniversalSendingPolicyGate;
  readonly prisma: PrismaService;
  readonly coverageComplete: boolean;
  readonly coverageAccounts: number;
  readonly coverageSentFolders: number;
}): Promise<ResearchSummary> {
  const context = await input.store.loadLaunchContext(input.researchId);
  const recipients = await input.store.loadRecipients(input.researchId);
  const contract = await input.history.getContract(input.researchId);
  const targetCountry = context.research.country;
  const researchResult = await input.prisma.research.findUnique({
    where: { id: input.researchId },
    select: { result: true },
  });
  const resultCompanies =
    typeof researchResult?.result === 'object' &&
    researchResult.result !== null &&
    !Array.isArray(researchResult.result) &&
    Array.isArray(researchResult.result.companies)
      ? researchResult.result.companies.length
      : 0;
  const queuePrepared =
    context.settings?.queueSourceRunId !== null &&
    context.settings?.queueSourceRunId !== undefined &&
    context.queueRecipientCount > 0 &&
    context.queueRecipientCount === context.recipientCount;

  const semanticCacheDomains = new Set(
    (
      await input.prisma.communicationSemanticAssessment.findMany({
        where: { researchId: input.researchId },
        select: { companyDomain: true, decision: true, optOut: true },
      })
    ).map((row) => normalizeForReport(row.companyDomain)),
  );

  const rows: RowReport[] = [];

  for (const recipient of recipients) {
    const evidence = recipientPolicyEvidence(recipient);
    const evaluation = input.policy.evaluate(targetCountry, evidence);
    const effectiveEmail = evaluation.selectedEmail;
    const addresses = [
      ...new Set([
        ...recipientAddresses(recipient),
        ...(effectiveEmail === null ? [] : [effectiveEmail]),
      ]),
    ];
    const domain = recipientDomain(recipient);
    const suppression = await input.store.findSuppression({ addresses, domain });
    const blocking = await input.store.findBlockingAttempt({
      addresses,
      domain,
      excludeRecipientId: recipient.id,
    });

    const company =
      companyForDomain(contract, domain) ??
      (effectiveEmail === null
        ? undefined
        : companyForDomain(contract, addressDomain(effectiveEmail)));
    const prior =
      company !== undefined &&
      (company.previousOutbound.identified ||
        company.associatedInbound.identified);

    let disposition: Disposition;

    if (!input.coverageComplete) {
      disposition = {
        status: 'SKIPPED',
        reason: 'HISTORY_COVERAGE_INCOMPLETE',
        detail: null,
      };
    } else if (suppression !== null) {
      disposition = {
        status: 'SKIPPED',
        reason: 'SUPPRESSED',
        detail: `${suppression.scope}:${suppression.value}`,
      };
    } else if (blocking !== null) {
      disposition = {
        status: 'SKIPPED',
        reason: 'UNRESOLVED_ATTEMPT',
        detail: blocking.rfcMessageId,
      };
    } else if (!evaluation.allowed) {
      disposition = {
        status: 'SKIPPED',
        reason: `POLICY_BLOCKED:${evaluation.code}`,
        detail: evaluation.message,
      };
    } else if (!prior) {
      const historyEvidence = await input.history.getRecipientEvidence({
        addresses,
        domain,
      });
      disposition =
        historyEvidence.outboundCount > 0 || historyEvidence.inboundCount > 0
          ? {
              status: 'SKIPPED',
              reason: 'PREVIOUS_CONTACT_UNVERIFIABLE',
              detail: null,
            }
          : { status: 'ELIGIBLE', reason: 'FINAL_ELIGIBLE', detail: null };
    } else {
      const companyDomain = company?.company.domain ?? domain;

      if (!semanticCacheDomains.has(normalizeForReport(companyDomain))) {
        disposition = {
          status: 'SKIPPED',
          reason: 'SEMANTIC_PENDING',
          detail: `${companyDomain} requires a cached semantic assessment`,
        };
      } else {
        try {
          const assessment = await input.semantic.assess({
            researchId: input.researchId,
            companyDomain,
            contract,
          });
          const outcome = company?.previousOutbound.identified
            ? eligibilityFromSemanticAssessment(assessment)
            : eligibilityForInboundOnly(assessment);

          disposition =
            outcome.status === 'ELIGIBLE'
              ? { status: 'ELIGIBLE', reason: 'FINAL_ELIGIBLE', detail: null }
              : {
                  status: 'SKIPPED',
                  reason: outcome.skipReason ?? 'PREVIOUS_CONTACT_UNVERIFIABLE',
                  detail: assessment.decision,
                };
        } catch {
          disposition = {
            status: 'SKIPPED',
            reason: 'SEMANTIC_PENDING',
            detail: `${companyDomain} requires a live LLM call`,
          };
        }
      }
    }

    rows.push({
      recipient,
      policyAllowed: evaluation.allowed,
      policyCode: evaluation.code,
      tier: evaluation.tier,
      effectiveEmail,
      correction:
        evaluation.allowed &&
        effectiveEmail !== null &&
        effectiveEmail !== recipient.queuePrimaryEmail,
      suppressed: suppression !== null,
      prior,
      disposition,
    });
  }

  const policyEligible = rows.filter((row) => row.policyAllowed);
  const finalEligible = rows.filter(
    (row) => row.disposition.status === 'ELIGIBLE',
  );
  const suppressed = rows.filter((row) => row.suppressed);
  const prior = rows.filter((row) => row.prior);
  const corrections = policyEligible.filter((row) => row.correction);
  const semanticPending = rows.filter(
    (row) => row.disposition.reason === 'SEMANTIC_PENDING',
  );
  const consolva = rows.find(
    (row) => normalizeForReport(row.recipient.domain) === 'consolva.lt',
  );
  const counts =
    rows.length === 0
      ? new Map<string, number>([['NO_PREPARED_RECIPIENTS', 1]])
      : countDisposition(rows);
  const activationBlockers: string[] = [];

  if (!queuePrepared) activationBlockers.push('QUEUE_NOT_PREPARED');
  if (!input.coverageComplete) activationBlockers.push('HISTORY_COVERAGE_INCOMPLETE');
  if (semanticPending.length > 0) activationBlockers.push('SEMANTIC_DECISIONS_PENDING');

  console.log(`DRY_RUN_RESEARCH=${input.researchId}`);
  console.log(`DRY_RUN_COUNTRY=${targetCountry}`);
  console.log(`DRY_RUN_QUEUE=${queuePrepared ? 'PREPARED' : 'NOT_PREPARED'}`);
  console.log(
    `DRY_RUN_QUEUE_SOURCE_RUN=${context.settings?.queueSourceRunId ?? 'NONE'}`,
  );
  console.log(`DRY_RUN_STAGE04_COMPANIES=${resultCompanies}`);
  console.log(`DRY_RUN_COVERAGE=${input.coverageComplete ? 'complete' : 'incomplete'}`);
  console.log(`DRY_RUN_COVERAGE_ACCOUNTS=${input.coverageAccounts}`);
  console.log(`DRY_RUN_COVERAGE_SENT_FOLDERS=${input.coverageSentFolders}`);
  console.log(`DRY_RUN_TOTAL=${rows.length}`);
  console.log(`DRY_RUN_POLICY_ELIGIBLE=${policyEligible.length}`);
  console.log(`DRY_RUN_POLICY_BLOCKED=${rows.length - policyEligible.length}`);
  console.log(
    `DRY_RUN_POLICY_BLOCK_CODES=${formatCounts(
      countValues(
        rows.filter((row) => !row.policyAllowed).map((row) => row.policyCode),
      ),
    )}`,
  );
  const blockedByCode = new Map<string, string[]>();
  for (const row of rows.filter((entry) => !entry.policyAllowed)) {
    const domains = blockedByCode.get(row.policyCode) ?? [];
    domains.push(row.recipient.domain);
    blockedByCode.set(row.policyCode, domains);
  }
  console.log(
    `DRY_RUN_POLICY_BLOCKED_DOMAINS=${[...blockedByCode.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(
        ([code, domains]) =>
          `${code}:${[...new Set(domains)].sort().join('+')}`,
      )
      .join('|')}`,
  );
  console.log(`DRY_RUN_PREVIOUSLY_CONTACTED=${prior.length}`);
  console.log(
    `DRY_RUN_PREVIOUSLY_CONTACTED_DOMAINS=${prior
      .map((row) => row.recipient.domain)
      .sort()
      .join(',')}`,
  );
  console.log(`DRY_RUN_SUPPRESSED=${suppressed.length}`);
  console.log(
    `DRY_RUN_SUPPRESSED_DOMAINS=${suppressed
      .map((row) => row.recipient.domain)
      .sort()
      .join(',')}`,
  );
  console.log(`DRY_RUN_FINAL_ELIGIBLE=${finalEligible.length}`);
  console.log(
    `DRY_RUN_FINAL_DOMAINS=${finalEligible
      .map((row) => row.recipient.domain)
      .sort()
      .join(',')}`,
  );
  console.log(`DRY_RUN_SKIP=${formatCounts(counts)}`);
  console.log(
    `DRY_RUN_TIERS=${formatCounts(
      countValues(rows.map((row) => row.tier)),
    )}`,
  );
  console.log(`DRY_RUN_EFFECTIVE_CORRECTIONS=${corrections.length}`);
  for (const row of corrections) {
    console.log(
      `DRY_RUN_CORRECTION=${row.recipient.domain}|${row.recipient.queuePrimaryEmail}|${row.effectiveEmail}|${row.disposition.reason}`,
    );
  }
  console.log(`DRY_RUN_SEMANTIC_PENDING=${semanticPending.length}`);
  console.log(
    `DRY_RUN_SEMANTIC_PENDING_DOMAINS=${semanticPending
      .map((row) => row.recipient.domain)
      .sort()
      .join(',')}`,
  );
  console.log(
    `DRY_RUN_SEMANTIC_CACHE_DOMAINS=${[...semanticCacheDomains].sort().join(',')}`,
  );
  console.log(
    `DRY_RUN_LLM_SCOPE=model:${SEMANTIC_MODEL},prompt:${SEMANTIC_PROMPT_VERSION},calls:${semanticPending.length},cost:not_executed_requires_provider_pricing`,
  );
  console.log(
    `DRY_RUN_CONSOLVA=${
      consolva === undefined
        ? 'NOT_APPLICABLE'
        : consolva.suppressed
          ? 'SUPPRESSED'
          : 'NOT_SUPPRESSED'
    }`,
  );
  console.log('DRY_RUN_POLICY_CONFIGURED=true');
  console.log(
    `DRY_RUN_ACTIVATION_BLOCKERS=${
      activationBlockers.length === 0 ? 'NONE' : activationBlockers.join(',')
    }`,
  );

  const expected = EXPECTED_TOTALS[input.researchId];
  const expectedPolicy = EXPECTED_POLICY_ELIGIBLE[input.researchId];
  const expectedFinal = EXPECTED_FINAL_ELIGIBLE[input.researchId];

  if (expected !== undefined && rows.length !== expected) {
    console.log(
      `DRY_RUN_RESULT=FAILED_UNEXPECTED_RECIPIENT_COUNT_EXPECTED_${expected}`,
    );
    process.exitCode = 1;
  } else if (
    expectedPolicy !== undefined &&
    policyEligible.length !== expectedPolicy
  ) {
    console.log(
      `DRY_RUN_RESULT=FAILED_UNEXPECTED_POLICY_ELIGIBLE_EXPECTED_${expectedPolicy}`,
    );
    process.exitCode = 1;
  } else if (
    expectedFinal !== undefined &&
    finalEligible.length !== expectedFinal
  ) {
    console.log(
      `DRY_RUN_RESULT=FAILED_UNEXPECTED_FINAL_ELIGIBLE_EXPECTED_${expectedFinal}`,
    );
    process.exitCode = 1;
  } else if (consolva !== undefined && !consolva.suppressed) {
    console.log('DRY_RUN_RESULT=FAILED_CONSOLVA_NOT_SUPPRESSED');
    process.exitCode = 1;
  } else {
    console.log('DRY_RUN_RESULT=PASS');
  }

  return {
    researchId: input.researchId,
    country: targetCountry,
    total: rows.length,
    queuePrepared,
    policyEligible: policyEligible.length,
    finalEligible: finalEligible.length,
    semanticPending: semanticPending.length,
    consolvaSuppressed:
      consolva === undefined ? null : consolva.suppressed,
  };
}

async function main(): Promise<void> {
  const requested = process.argv.slice(2);
  const researchIds = [
    ...new Set(requested.length === 0 ? DEFAULT_RESEARCH_IDS : requested),
  ];
  const prisma = new PrismaService();

  await prisma.$connect();

  try {
    const store = new PrismaFirstContactStore(prisma);
    const historyStore = new PrismaCommunicationHistoryStore(prisma);
    const index = new CommunicationHistoryIndexService(historyStore);
    const history = new CommunicationHistoryService(historyStore, index);
    const semanticStore = new PrismaCommunicationSemanticStore(prisma);
    const semanticService = new CommunicationHistorySemanticService(
      history,
      semanticStore,
      disabledChat,
      new MailboxContentCipher(),
    );
    const semantic = new FirstContactSemanticAdapter(semanticService);
    const firstContactHistory = new FirstContactHistoryAdapter(
      prisma,
      history,
      index,
    );
    const policy = new UniversalSendingPolicyGate();

    const messageAccountIds = await historyStore.listMessageAccountIds();
    const indexedAccountIds = new Set(
      await historyStore.listIndexedAccountIds(),
    );
    const missingIndexedAccounts = messageAccountIds.filter(
      (accountId) => !indexedAccountIds.has(accountId),
    );

    if (missingIndexedAccounts.length > 0) {
      console.log(
        `DRY_RUN_HISTORY_INDEX_INCOMPLETE=accounts:${missingIndexedAccounts.length}`,
      );
      console.log('DRY_RUN_RESULT=BLOCKED');
      process.exitCode = 1;
      return;
    }

    const before = await readCounts(prisma);
    const accounts = await prisma.emailAccount.findMany({
      where: { enabled: true },
      select: { id: true, emailAddress: true },
    });
    const accountIds = accounts.map((account) => account.id);
    const syncStates =
      accountIds.length === 0
        ? []
        : await prisma.mailboxSyncAccount.findMany({
            where: { emailAccountId: { in: accountIds } },
            select: {
              emailAccountId: true,
              status: true,
              sentFolderFound: true,
            },
          });
    const sentFolders =
      accountIds.length === 0
        ? []
        : await prisma.mailboxSyncFolder.findMany({
            where: { emailAccountId: { in: accountIds }, role: 'SENT' },
            select: {
              emailAccountId: true,
              initialSyncCompleted: true,
            },
          });
    const stateByAccount = new Map(
      syncStates.map((state) => [state.emailAccountId, state]),
    );
    const sentByAccount = new Map(
      sentFolders.map((folder) => [folder.emailAccountId, folder]),
    );
    const coverageComplete =
      accounts.length > 0 &&
      accounts.every((account) => {
        const state = stateByAccount.get(account.id);
        const sent = sentByAccount.get(account.id);

        return (
          state !== undefined &&
          state.status !== 'FAILED' &&
          state.sentFolderFound &&
          sent?.initialSyncCompleted === true
        );
      });
    console.log(`DRY_RUN_POLICY=${UNIVERSAL_SENDING_POLICY_VERSION}`);
    console.log('DRY_RUN_CONFIG=BUILTIN_UNIVERSAL_CONTROLLER');

    for (const researchId of researchIds) {
      await runResearch({
        researchId,
        store,
        history: firstContactHistory,
        semantic,
        policy,
        prisma,
        coverageComplete,
        coverageAccounts: accounts.length,
        coverageSentFolders: sentFolders.length,
      });
    }

    const after = await readCounts(prisma);
    const writes =
      before.executions !== after.executions ||
      before.sends !== after.sends ||
      before.suppressions !== after.suppressions;

    console.log(
      `DRY_RUN_DURABLE_COUNTS=${before.executions}/${before.sends}/${before.suppressions}->${after.executions}/${after.sends}/${after.suppressions}`,
    );
    console.log(`DRY_RUN_NO_WRITES=${writes ? 'FAILED' : 'CONFIRMED'}`);

    if (writes) {
      console.log('DRY_RUN_RESULT=FAILED_DURABLE_WRITE_DETECTED');
      process.exitCode = 1;
      return;
    }

    console.log(
      `DRY_RUN_RESULT=${(process.exitCode ?? 0) === 0 ? 'PASS' : 'FAILED'}`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'unknown error';
  console.error(`DRY_RUN_RESULT=FAILED ${message}`);
  process.exitCode = 1;
});
