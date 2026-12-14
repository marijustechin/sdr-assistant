import { randomUUID } from 'node:crypto';

import { canonicalizeMessageId } from '../mailbox-sync/mailbox-message.identity.js';

import { computeInputFingerprint } from './first-contact.fingerprint.js';
import { isDemoRecipientApproved } from './first-contact.demo.js';
import { FIRST_CONTACT_FAILURE } from './first-contact.options.js';
import { isPolicyConfiguredFor } from './first-contact.policy.adapter.js';
import {
  needsHistoryRecheck,
  nextSendAtFrom,
} from './first-contact.schedule.js';
import {
  applyEligibilityDecision,
  addressDomain,
  composeOutreachMessage,
  reassessRecipient,
  recipientAddresses,
  recipientDomain,
  recipientPolicyEvidence,
  type FirstContactDeps,
} from './first-contact.runtime.js';
import type {
  DeliveryResult,
  ExecutionRecord,
  FirstContactDecision,
  OutboundMessageInput,
  RecipientRecord,
  RecipientSkipReason,
} from './first-contact.types.js';

export type FirstContactSendResult = {
  readonly sent: boolean;
};

async function transitionToFailed(
  deps: FirstContactDeps,
  execution: ExecutionRecord,
  now: Date,
  code: string,
): Promise<void> {
  await deps.store.transitionExecution(execution.id, ['RUNNING'], 'FAILED', {
    failureCode: code,
    stoppedAt: now,
    nextSendAt: null,
    leaseToken: null,
    leaseUntil: null,
  });
}

async function completeExecution(
  deps: FirstContactDeps,
  execution: ExecutionRecord,
  now: Date,
): Promise<void> {
  await deps.store.transitionExecution(execution.id, ['RUNNING'], 'COMPLETED', {
    completedAt: now,
    nextSendAt: null,
    failureCode: null,
    leaseToken: null,
    leaseUntil: null,
  });
}

async function skipRecipient(
  deps: FirstContactDeps,
  recipient: RecipientRecord,
  decision: FirstContactDecision,
  skipReason: RecipientSkipReason,
): Promise<void> {
  await deps.store.transitionRecipient(
    recipient.id,
    ['ELIGIBLE', 'PREPARED'],
    'SKIPPED',
    {
      decision,
      skipReason,
      evidenceSignature: null,
      evidenceMessageIds: [],
    },
  );
}

/**
 * Re-synchronizes the mailboxes and rebuilds the history before continuing a
 * long or interrupted run. A failure is recorded and the next send is delayed;
 * nothing is sent on unverified fresh history.
 */
async function refreshHistory(
  deps: FirstContactDeps,
  execution: ExecutionRecord,
  leaseToken: string,
  now: Date,
): Promise<boolean> {
  const backoff = async (): Promise<void> => {
    await deps.store.updateExecutionProgress({
      executionId: execution.id,
      executionLeaseToken: leaseToken,
      lastProgressAt: now,
      nextSendAt: new Date(
        now.getTime() + deps.options.historyRefreshBackoffMs,
      ),
      failureCode: FIRST_CONTACT_FAILURE.HISTORY_REFRESH_FAILED,
    });
  };

  const coverage = await deps.mailbox.syncMailboxes().catch(() => null);

  if (coverage === null) {
    await backoff();
    return false;
  }

  if (!coverage.complete) {
    await backoff();
    return false;
  }

  try {
    await deps.history.rebuildIndex();
  } catch {
    await backoff();
    return false;
  }

  await deps.store.updateExecutionProgress({
    executionId: execution.id,
    executionLeaseToken: leaseToken,
    lastProgressAt: now,
    historyRefreshedAt: now,
    failureCode: null,
  });

  return true;
}

/**
 * One tick of one running execution.
 *
 * It performs at most one SMTP exchange. Before the exchange it re-reads the
 * authoritative message evidence, reassesses changed evidence, enforces
 * suppression, unresolved-attempt and policy gates, and acquires the
 * database-backed global send lease. The delivery attempt (with a pre-generated
 * Message-ID) is persisted as `SENDING` before the exchange; a crash therefore
 * becomes `UNCERTAIN`, never an automatic retry.
 */
export async function runFirstContactSend(
  deps: FirstContactDeps,
  execution: ExecutionRecord,
  leaseToken: string,
  now: Date,
): Promise<FirstContactSendResult> {
  const context = await deps.store.loadLaunchContext(execution.researchId);
  const current = context.execution;

  if (current === null || current.status !== 'RUNNING') {
    return { sent: false };
  }

  if (context.account === null || !context.account.enabled) {
    await transitionToFailed(
      deps,
      current,
      now,
      FIRST_CONTACT_FAILURE.EMAIL_ACCOUNT_UNAVAILABLE,
    );
    return { sent: false };
  }

  if (context.account.smtpVerificationStatus !== 'VERIFIED') {
    await transitionToFailed(
      deps,
      current,
      now,
      FIRST_CONTACT_FAILURE.SMTP_NOT_VERIFIED,
    );
    return { sent: false };
  }

  if (
    context.settings === null ||
    context.settings.emailAccountId === null ||
    context.settings.subject === null ||
    context.settings.subject.trim() === '' ||
    context.settings.body === null ||
    context.settings.body.trim() === ''
  ) {
    await transitionToFailed(
      deps,
      current,
      now,
      FIRST_CONTACT_FAILURE.COMMUNICATION_NOT_CONFIGURED,
    );
    return { sent: false };
  }

  if (current.inputFingerprint === null) {
    await transitionToFailed(
      deps,
      current,
      now,
      FIRST_CONTACT_FAILURE.CONFIGURATION_CHANGED,
    );
    return { sent: false };
  }

  const accountAtStart = context.account;
  const settingsAtStart = context.settings;
  const expectedFingerprint = current.inputFingerprint;
  const fingerprintFor = (
    account: NonNullable<typeof context.account>,
    settings: NonNullable<typeof context.settings>,
    attachments: typeof context.attachments,
  ): string =>
    computeInputFingerprint({
      policyVersion: current.policyVersion,
      account,
      settings,
      attachments,
    });

  if (
    fingerprintFor(accountAtStart, settingsAtStart, context.attachments) !==
    expectedFingerprint
  ) {
    await transitionToFailed(
      deps,
      current,
      now,
      FIRST_CONTACT_FAILURE.CONFIGURATION_CHANGED,
    );
    return { sent: false };
  }

  let historyRefreshedAt = current.historyRefreshedAt;

  if (!isPolicyConfiguredFor(deps.policy, current.researchId)) {
    await transitionToFailed(
      deps,
      current,
      now,
      FIRST_CONTACT_FAILURE.POLICY_NOT_CONFIGURED,
    );
    return { sent: false };
  }

  // Check newly received objections before this exchange. `syncAccount` reuses
  // the persisted mailbox cursors: it is incremental, not a full all-account
  // import. If freshness cannot be established, no message is sent.
  const freshness = await deps.mailbox
    .syncAccount(accountAtStart.id)
    .catch(() => null);

  if (freshness === null || !freshness.complete) {
    await deps.store.updateExecutionProgress({
      executionId: current.id,
      executionLeaseToken: leaseToken,
      lastProgressAt: now,
      nextSendAt: new Date(
        now.getTime() + deps.options.historyRefreshBackoffMs,
      ),
      failureCode: FIRST_CONTACT_FAILURE.HISTORY_REFRESH_FAILED,
    });

    return { sent: false };
  }

  if (needsHistoryRecheck(current, now, deps.options.historyRecheckMs)) {
    const refreshed = await refreshHistory(deps, current, leaseToken, now);

    if (!refreshed) return { sent: false };

    historyRefreshedAt = now;
  }

  for (
    let iteration = 0;
    iteration < deps.options.maxRecipientsPerTick;
    iteration += 1
  ) {
    const recipient = await deps.store.nextEligibleRecipient(
      execution.researchId,
    );

    if (recipient === null) {
      await completeExecution(deps, current, now);
      return { sent: false };
    }

    const addresses = recipientAddresses(recipient);
    const domain = recipientDomain(recipient);

    const suppression = await deps.store.findSuppression({
      addresses,
      domain,
    });

    if (suppression !== null) {
      await skipRecipient(deps, recipient, 'SUPPRESSED', 'SUPPRESSED');
      continue;
    }

    const blocking = await deps.store.findBlockingAttempt({
      addresses,
      domain,
      excludeRecipientId: recipient.id,
    });

    if (blocking !== null) {
      await skipRecipient(
        deps,
        recipient,
        'INVALID',
        'UNRESOLVED_ATTEMPT',
      );
      continue;
    }

    const demoApproved = isDemoRecipientApproved(
      execution.researchId,
      recipient.primaryEmail,
    );
    let effectiveRecipient = recipient;

    if (!demoApproved) {
      const evidence = await deps.history.getRecipientEvidence({
        addresses,
        domain,
        // Start the bounded scan before the preflight wrote its decisions, so a
        // message imported while the batch was being evaluated is still seen.
        since:
          historyRefreshedAt ??
          current.startedAt ??
          current.preflightCompletedAt ??
          undefined,
      });

      if (evidence.inboundBodyIncomplete) {
        await skipRecipient(
          deps,
          recipient,
          'INVALID',
          'PREVIOUS_CONTACT_UNVERIFIABLE',
        );
        continue;
      }

      if (
        recipient.decision !== 'DIFFERENT_SUBJECT' &&
        recipient.decision !== 'NO_EVIDENCE'
      ) {
        await skipRecipient(
          deps,
          recipient,
          'INVALID',
          'PREVIOUS_CONTACT_UNVERIFIABLE',
        );
        continue;
      }

      if (
        recipient.evidenceSignature === null ||
        recipient.evidenceSignature !== evidence.signature
      ) {
        const reassessed = await reassessRecipient(deps, {
          researchId: execution.researchId,
          recipient,
          productId: context.research.productId,
        });

        if (reassessed.outcome.status !== 'ELIGIBLE') {
          await applyEligibilityDecision(
            deps,
            recipient,
            reassessed.outcome,
            null,
          );
          continue;
        }

        const updated = await deps.store.transitionRecipient(
          recipient.id,
          ['ELIGIBLE'],
          'ELIGIBLE',
          {
            decision: reassessed.outcome.decision,
            skipReason: null,
            evidenceSignature: reassessed.evidence.signature,
            evidenceMessageIds: reassessed.evidence.messageIds,
          },
        );

        if (!updated) continue;

        effectiveRecipient = {
          ...recipient,
          decision: reassessed.outcome.decision,
          skipReason: null,
          evidenceSignature: reassessed.evidence.signature,
          evidenceMessageIds: reassessed.evidence.messageIds,
        };
      }
    }

    const sendPolicy = deps.policy.assertSendAllowed({
      researchId: execution.researchId,
      targetCountry: context.research.country,
      recipient: recipientPolicyEvidence(effectiveRecipient),
    });

    if (!sendPolicy.allowed) {
      if (sendPolicy.code === 'POLICY_NOT_CONFIGURED') {
        await transitionToFailed(
          deps,
          current,
          now,
          FIRST_CONTACT_FAILURE.POLICY_NOT_CONFIGURED,
        );
        return { sent: false };
      }

      await skipRecipient(
        deps,
        effectiveRecipient,
        'INVALID',
        sendPolicy.code === 'ADDRESS_INVALID'
          ? 'ADDRESS_INVALID'
          : 'POLICY_BLOCKED',
      );
      continue;
    }

    let sendRecipient = effectiveRecipient;

    if (sendPolicy.recipientEmail !== undefined) {
      const selected = sendPolicy.recipientEmail;

      const selectedSuppression = await deps.store.findSuppression({
        addresses: [selected],
        domain,
      });

      if (selectedSuppression !== null) {
        await skipRecipient(
          deps,
          effectiveRecipient,
          'SUPPRESSED',
          'SUPPRESSED',
        );
        continue;
      }

      const selectedBlocking = await deps.store.findBlockingAttempt({
        addresses: [selected],
        domain,
        excludeRecipientId: effectiveRecipient.id,
      });

      if (selectedBlocking !== null) {
        await skipRecipient(
          deps,
          effectiveRecipient,
          'INVALID',
          'UNRESOLVED_ATTEMPT',
        );
        continue;
      }

      const selectedEvidence = await deps.history.getRecipientEvidence({
        addresses: [selected],
        domain: addressDomain(selected),
      });

      if (
        selectedEvidence.outboundCount > 0 ||
        selectedEvidence.inboundCount > 0
      ) {
        await skipRecipient(
          deps,
          effectiveRecipient,
          'INVALID',
          'PREVIOUS_CONTACT_UNVERIFIABLE',
        );
        continue;
      }

      sendRecipient = { ...effectiveRecipient, primaryEmail: selected };
    }

    const ownerToken = randomUUID();
    const lockAcquired = await deps.store.acquireGlobalSendLock(
      ownerToken,
      now,
      new Date(now.getTime() + deps.options.globalSendLeaseMs),
    );

    if (!lockAcquired) return { sent: false };

    try {
      const latest = await deps.store.loadLaunchContext(execution.researchId);

      if (
        latest.execution === null ||
        latest.execution.id !== current.id ||
        latest.execution.status !== 'RUNNING'
      ) {
        return { sent: false };
      }

      if (latest.account === null || !latest.account.enabled) {
        await transitionToFailed(
          deps,
          current,
          now,
          FIRST_CONTACT_FAILURE.EMAIL_ACCOUNT_UNAVAILABLE,
        );
        return { sent: false };
      }

      if (
        latest.account.smtpVerificationStatus !== 'VERIFIED' ||
        latest.settings === null ||
        fingerprintFor(
          latest.account,
          latest.settings,
          latest.attachments,
        ) !== expectedFingerprint
      ) {
        await transitionToFailed(
          deps,
          current,
          now,
          FIRST_CONTACT_FAILURE.CONFIGURATION_CHANGED,
        );
        return { sent: false };
      }

      const sendAccount = latest.account;
      const sendSettings = latest.settings;
      const generated = deps.messageIds.create(sendAccount.emailAddress);
      const canonical = canonicalizeMessageId(generated);

      if (canonical === null) {
        await transitionToFailed(
          deps,
          current,
          now,
          FIRST_CONTACT_FAILURE.CONFIGURATION_CHANGED,
        );
        return { sent: false };
      }

      const attemptedAt = deps.options.now();
      const attempt = await deps.store.beginSendAttempt({
        executionId: current.id,
        recipientId: effectiveRecipient.id,
        emailAccountId: sendAccount.id,
        recipientAddress: sendRecipient.primaryEmail,
        recipientDomain: domain,
        rfcMessageId: canonical,
        attemptedAt,
      });

      if (attempt === null) continue;

      const attachmentContents =
        await deps.store.loadAttachmentContents(execution.researchId);
      const attachments = attachmentContents.map((attachment) => ({
        filename: attachment.filename,
        contentType: attachment.mimeType,
        content: attachment.content,
      }));

      const message = composeOutreachMessage({
        builder: deps.builder,
        account: sendAccount,
        settings: {
          ...sendSettings,
          subject: sendSettings.subject ?? '',
          body: sendSettings.body ?? '',
        },
        recipient: sendRecipient,
        attachments,
        messageId: canonical,
        footer:
          deps.policy.messageFooterFor?.({
            researchId: context.research.id,
            targetCountry: context.research.country,
          }) ?? deps.policy.messageFooter(),
      });

      let result: DeliveryResult;

      try {
        result = await deps.delivery.send({
          researchId: current.researchId,
          account: sendAccount,
          message,
        });
      } catch {
        result = {
          outcome: 'UNCERTAIN',
          failureCode: 'SMTP_ACCEPTANCE_UNCERTAIN',
          failureMessage:
            'The mail transport failed without a definitive answer; delivery is unknown and the attempt will not be retried automatically.',
        };
      }

      const completedAt = deps.options.now();
      const nextSendAt = nextSendAtFrom(
        completedAt,
        current.intervalMinutes,
      );

      const outbound: OutboundMessageInput | undefined =
        result.outcome === 'SENT'
          ? {
              emailAccountId: sendAccount.id,
              rfcMessageId: canonical,
              identityKey: `mid:${canonical}`,
              threadKey: canonical,
              subject: sendSettings.subject ?? '',
              fromName: sendAccount.senderName,
              fromAddress: sendAccount.emailAddress,
              toAddress: sendRecipient.primaryEmail,
              attachmentCount: attachments.length,
              attachments: attachments.map((attachment) => ({
                filename: attachment.filename,
                mimeType: attachment.contentType,
                sizeBytes: attachment.content.length,
              })),
              bodyCiphertext: deps.cipher.encrypt(message.text),
              bodyChars: message.text.length,
              sentAt: completedAt,
            }
          : undefined;

      try {
        await deps.store.finishSendAttempt({
          attemptId: attempt.id,
          recipientId: effectiveRecipient.id,
          executionId: current.id,
          executionLeaseToken: leaseToken,
          outcome: result.outcome,
          failureCode: result.failureCode,
          failureMessage: result.failureMessage,
          completedAt,
          nextSendAt,
          lastProgressAt: completedAt,
          outbound,
        });
      } catch {
        deps.logger.error(
          `First-contact outcome for research ${execution.researchId} could not be persisted; the attempt stays unresolved and will be recovered as uncertain.`,
        );
      }

      if (result.outcome === 'SENT') {
        try {
          await deps.history.indexThread(latest.account.id, canonical);
        } catch {
          deps.logger.warn(
            `Communication-history index refresh failed after a first-contact send for research ${execution.researchId}.`,
          );
        }
      }

      // Completing only on the next scheduled tick leaves a finished batch in
      // RUNNING with a stale nextSendAt, Pause/Cancel controls and polling.
      // After the final recipient reaches a terminal state, complete now.
      try {
        const remaining = await deps.store.countRecipients(
          execution.researchId,
        );
        if (remaining.ELIGIBLE === 0) {
          await completeExecution(deps, current, deps.options.now());
        }
      } catch {
        deps.logger.warn(
          `First-contact completion check failed for research ${execution.researchId}; the next tick will retry completion.`,
        );
      }

      return { sent: true };
    } finally {
      await deps.store.releaseGlobalSendLock(ownerToken);
    }
  }

  const counts = await deps.store.countRecipients(execution.researchId);

  if (counts.ELIGIBLE === 0) {
    await completeExecution(deps, current, now);
    return { sent: false };
  }

  await deps.store.updateExecutionProgress({
    executionId: current.id,
    executionLeaseToken: leaseToken,
    lastProgressAt: now,
    nextSendAt: new Date(now.getTime() + deps.options.idleRetryMs),
  });

  return { sent: false };
}
