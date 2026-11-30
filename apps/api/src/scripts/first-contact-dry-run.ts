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
import { MailboxContentCipher } from '../modules/mailbox-sync/mailbox-content-cipher.js';
import { FirstContactSemanticAdapter } from '../modules/first-contact/first-contact.semantic.adapter.js';
import { FirstContactHistoryAdapter } from '../modules/first-contact/first-contact.history.adapter.js';
import {
  LithuaniaB2BPolicyV2Gate,
  type LithuaniaV2EvidenceTier,
} from '../modules/first-contact/lithuania-b2b.policy.v2.js';
import type { LithuaniaB2BPolicyConfig } from '../modules/first-contact/lithuania-b2b.policy.js';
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

const DEFAULT_RESEARCH_ID = 'cmww8smxb0000z4swhooukamv';

const TEMPORARY_CONFIG: LithuaniaB2BPolicyConfig = {
  approval: {
    approvedAt: '2026-11-30T00:00:00.000Z',
    approvedBy: 'DRY RUN ONLY — not a live approval',
    reference: 'SDR-012.7 temporary isolated evaluation',
  },
  controller: {
    legalName: 'Dry-run Synthetic UAB',
    registrationCode: '123456789',
    address: 'Dry-run address, Vilnius, Lithuania',
    privacyNoticeUrl: 'https://example.test/privacy',
    privacyContactEmail: 'privacy@example.test',
  },
  legalBasis: {
    type: 'LEGITIMATE_INTERESTS',
    assessmentReference: 'SDR-012.7 temporary LIA — not approved',
  },
  language: 'lt-LT',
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
  readonly tier: LithuaniaV2EvidenceTier;
  readonly effectiveEmail: string | null;
  readonly correction: boolean;
  readonly suppressed: boolean;
  readonly prior: boolean;
  readonly disposition: Disposition;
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

async function main(): Promise<void> {
  const researchId = process.argv[2] ?? DEFAULT_RESEARCH_ID;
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
    const policy = new LithuaniaB2BPolicyV2Gate(TEMPORARY_CONFIG);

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

    const before = await prisma.$queryRaw<
      { executions: bigint; sends: bigint }[]
    >`
      SELECT
        (SELECT count(*) FROM research_first_contact_executions) AS executions,
        (SELECT count(*) FROM research_first_contact_sends) AS sends
    `;
    const context = await store.loadLaunchContext(researchId);
    const recipients = await store.loadRecipients(researchId);
    const contract = await firstContactHistory.getContract(researchId);
    const targetCountry = context.research.country;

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

    const rows: RowReport[] = [];
    const semanticCacheDomains = new Set(
      (
        await prisma.communicationSemanticAssessment.findMany({
          where: { researchId },
          select: { companyDomain: true, decision: true, optOut: true },
        })
      ).map((row) => normalizeForReport(row.companyDomain)),
    );

    for (const recipient of recipients) {
      const evidence = recipientPolicyEvidence(recipient);
      const evaluation = policy.evaluate(targetCountry, evidence);
      const effectiveEmail = evaluation.selectedEmail;
      const addresses = [
        ...new Set([
          ...recipientAddresses(recipient),
          ...(effectiveEmail === null ? [] : [effectiveEmail]),
        ]),
      ];
      const domain = recipientDomain(recipient);
      const suppression = await store.findSuppression({ addresses, domain });
      const blocking = await store.findBlockingAttempt({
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

      if (!coverageComplete) {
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
        const historyEvidence = await firstContactHistory.getRecipientEvidence({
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
            const assessment = await semantic.assess({
              researchId,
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

    const after = await prisma.$queryRaw<
      { executions: bigint; sends: bigint }[]
    >`
      SELECT
        (SELECT count(*) FROM research_first_contact_executions) AS executions,
        (SELECT count(*) FROM research_first_contact_sends) AS sends
    `;
    const writes =
      before[0]?.executions !== after[0]?.executions ||
      before[0]?.sends !== after[0]?.sends;

    const counts = countDisposition(rows);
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

    console.log('DRY_RUN_POLICY=lt-b2b-v2');
    console.log('DRY_RUN_CONFIG=TEMPORARY_ISOLATED_NOT_LIVE_APPROVAL');
    console.log(`DRY_RUN_RESEARCH=${researchId}`);
    console.log(`DRY_RUN_TOTAL=${rows.length}`);
    console.log(`DRY_RUN_COVERAGE=${coverageComplete ? 'complete' : 'incomplete'}`);
    console.log(`DRY_RUN_COVERAGE_ACCOUNTS=${accounts.length}`);
    console.log(`DRY_RUN_COVERAGE_SENT_FOLDERS=${sentFolders.length}`);
    console.log(`DRY_RUN_POLICY_ELIGIBLE=${policyEligible.length}`);
    console.log(`DRY_RUN_POLICY_BLOCKED=${rows.length - policyEligible.length}`);
    console.log(
      `DRY_RUN_POLICY_BLOCK_CODES=${formatCounts(
        countValues(
          rows.filter((row) => !row.policyAllowed).map((row) => row.policyCode),
        ),
      )}`,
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
      `DRY_RUN_CONSOLVA=${consolva?.suppressed === true ? 'SUPPRESSED' : 'NOT_SUPPRESSED'}`,
    );
    console.log(
      `DRY_RUN_NO_WRITES=${writes ? 'FAILED' : 'CONFIRMED'}`,
    );

    if (rows.length !== 71) {
      console.log('DRY_RUN_RESULT=FAILED_UNEXPECTED_RECIPIENT_COUNT');
      process.exitCode = 1;
      return;
    }

    if (consolva?.suppressed !== true) {
      console.log('DRY_RUN_RESULT=FAILED_CONSOLVA_NOT_SUPPRESSED');
      process.exitCode = 1;
      return;
    }

    if (writes) {
      console.log('DRY_RUN_RESULT=FAILED_DURABLE_WRITE_DETECTED');
      process.exitCode = 1;
      return;
    }

    console.log('DRY_RUN_RESULT=PASS');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'unknown error';
  console.error(`DRY_RUN_RESULT=FAILED ${message}`);
  process.exitCode = 1;
});
