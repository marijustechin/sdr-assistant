import { computeInputFingerprint } from './first-contact.fingerprint.js';
import { FIRST_CONTACT_FAILURE } from './first-contact.options.js';
import { isPolicyConfiguredFor } from './first-contact.policy.adapter.js';
import { evaluateRecipientEligibility } from './first-contact.recipient-evaluation.js';
import {
  applyEligibilityDecision,
  buildCoverageSnapshot,
  type FirstContactDeps,
} from './first-contact.runtime.js';
import type {
  CoverageSnapshot,
  ExecutionRecord,
} from './first-contact.types.js';

/**
 * One durable preflight.
 *
 * It refreshes every enabled mailbox, rebuilds the authoritative history index,
 * captures the coverage the owner acknowledged, evaluates every recipient
 * against one preloaded contract and persists the decisions. Any failed
 * synchronization, missing Sent folder, incomplete initial scan, unconfigured
 * policy or invalid configuration fails the execution closed; nothing is
 * bypassed.
 */
export async function runFirstContactPreflight(
  deps: FirstContactDeps,
  execution: ExecutionRecord,
  now: Date,
): Promise<void> {
  const entered = await deps.store.transitionExecution(
    execution.id,
    ['SCHEDULED', 'PREFLIGHT'],
    'PREFLIGHT',
    {
      startedAt: execution.startedAt ?? now,
      lastProgressAt: now,
      failureCode: null,
    },
  );

  if (!entered) return;

  const fail = async (
    code: string,
    snapshot?: CoverageSnapshot,
  ): Promise<void> => {
    await deps.store.transitionExecution(execution.id, ['PREFLIGHT'], 'FAILED', {
      failureCode: code,
      stoppedAt: now,
      nextSendAt: null,
      leaseToken: null,
      leaseUntil: null,
      ...(snapshot === undefined ? {} : { coverageSnapshot: snapshot }),
    });
  };

  const context = await deps.store.loadLaunchContext(execution.researchId);

  if (context.research.status !== 'COMPLETED') {
    return fail(FIRST_CONTACT_FAILURE.RESEARCH_NOT_COMPLETED);
  }

  if (
    context.settings === null ||
    context.settings.emailAccountId === null ||
    context.settings.subject === null ||
    context.settings.subject.trim() === '' ||
    context.settings.body === null ||
    context.settings.body.trim() === ''
  ) {
    return fail(FIRST_CONTACT_FAILURE.COMMUNICATION_NOT_CONFIGURED);
  }

  if (context.account === null || !context.account.enabled) {
    return fail(FIRST_CONTACT_FAILURE.EMAIL_ACCOUNT_UNAVAILABLE);
  }

  if (context.account.id !== execution.emailAccountId) {
    return fail(FIRST_CONTACT_FAILURE.CONFIGURATION_CHANGED);
  }

  if (context.account.smtpVerificationStatus !== 'VERIFIED') {
    return fail(FIRST_CONTACT_FAILURE.SMTP_NOT_VERIFIED);
  }

  if (execution.coverageAcknowledgedAt === null) {
    return fail(FIRST_CONTACT_FAILURE.COVERAGE_NOT_ACKNOWLEDGED);
  }

  if (
    context.settings.queueSourceRunId === null ||
    context.queueRecipientCount === 0 ||
    context.queueRecipientCount !== context.recipientCount
  ) {
    return fail(FIRST_CONTACT_FAILURE.QUEUE_NOT_PREPARED);
  }

  const account = context.account;
  const settings = context.settings;

  if (!isPolicyConfiguredFor(deps.policy, execution.researchId)) {
    return fail(FIRST_CONTACT_FAILURE.POLICY_NOT_CONFIGURED);
  }

  const launchPolicy = deps.policy.assertLaunchAllowed({
    researchId: execution.researchId,
    targetCountry: context.research.country,
    coverageAcknowledged: true,
  });

  if (!launchPolicy.allowed) {
    return fail(
      launchPolicy.code === 'POLICY_NOT_CONFIGURED'
        ? FIRST_CONTACT_FAILURE.POLICY_NOT_CONFIGURED
        : FIRST_CONTACT_FAILURE.POLICY_BLOCKED,
    );
  }

  const coverage = await deps.mailbox.syncMailboxes().catch(() => null);

  if (coverage === null) {
    return fail(FIRST_CONTACT_FAILURE.MAILBOX_SYNC_FAILED);
  }

  const coverageWithoutContract = buildCoverageSnapshot({
    coverage,
    acknowledgedAt: execution.coverageAcknowledgedAt,
    now,
  });

  if (!coverage.complete) {
    return fail(
      coverage.failureCode === 'NO_ENABLED_ACCOUNT'
        ? FIRST_CONTACT_FAILURE.EMAIL_ACCOUNT_UNAVAILABLE
        : FIRST_CONTACT_FAILURE.HISTORY_INCOMPLETE,
      coverageWithoutContract,
    );
  }

  try {
    await deps.history.rebuildIndex();
  } catch {
    return fail(
      FIRST_CONTACT_FAILURE.HISTORY_REBUILD_FAILED,
      coverageWithoutContract,
    );
  }

  const contract = await deps.history
    .getContract(execution.researchId)
    .catch(() => null);

  if (contract === null) {
    return fail(FIRST_CONTACT_FAILURE.HISTORY_INCOMPLETE, coverageWithoutContract);
  }

  const snapshot = buildCoverageSnapshot({
    coverage,
    acknowledgedAt: execution.coverageAcknowledgedAt,
    now,
    contract,
  });
  const inputFingerprint = computeInputFingerprint({
    policyVersion: execution.policyVersion,
    account,
    settings,
    attachments: context.attachments,
  });

  try {
    const recipients = await deps.store.loadRecipients(execution.researchId);

    for (const recipient of recipients) {
      if (
        recipient.status === 'SENT' ||
        recipient.status === 'UNCERTAIN' ||
        recipient.status === 'SENDING'
      ) {
        continue;
      }

      const evaluation = await evaluateRecipientEligibility({
        deps,
        researchId: execution.researchId,
        researchProductId: context.research.productId,
        targetCountry: context.research.country,
        contract,
        recipient,
        persistOptOut: true,
      });

      if (evaluation.failureCode !== null) {
        return fail(evaluation.failureCode, snapshot);
      }

      await applyEligibilityDecision(
        deps,
        recipient,
        evaluation.outcome,
        evaluation.outcome.status === 'ELIGIBLE' ? evaluation.evidence : null,
      );
    }
  } catch {
    return fail(FIRST_CONTACT_FAILURE.HISTORY_REBUILD_FAILED, snapshot);
  }

  const counts = await deps.store.countRecipients(execution.researchId);
  const nextStatus = counts.ELIGIBLE > 0 ? 'RUNNING' : 'COMPLETED';

  await deps.store.transitionExecution(execution.id, ['PREFLIGHT'], nextStatus, {
    coverageSnapshot: snapshot,
    inputFingerprint,
    preflightCompletedAt: now,
    historyRefreshedAt: now,
    lastProgressAt: now,
    nextSendAt: nextStatus === 'RUNNING' ? now : null,
    completedAt: nextStatus === 'COMPLETED' ? now : null,
    failureCode: null,
  });
}
