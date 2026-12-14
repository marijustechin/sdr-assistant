import type { CommunicationHistoryContract } from '../communication-history/communication-history.types.js';

import { isDemoRecipientApproved } from './first-contact.demo.js';
import {
  comparePriorProducts,
  companyForDomain,
  eligibilityForInboundOnly,
  eligibilityFromSemanticAssessment,
  SAME_PRODUCT_OUTCOME,
  type EligibilityOutcome,
} from './first-contact.eligibility.js';
import { FIRST_CONTACT_FAILURE } from './first-contact.options.js';
import {
  ADDRESS_INVALID_OUTCOME,
  addressDomain,
  NO_EVIDENCE_OUTCOME,
  OPTED_OUT_OUTCOME,
  persistOptOutSuppressions,
  POLICY_BLOCKED_OUTCOME,
  recipientAddresses,
  recipientDomain,
  recipientPolicyEvidence,
  SUPPRESSED_OUTCOME,
  UNVERIFIABLE_OUTCOME,
  type FirstContactDeps,
} from './first-contact.runtime.js';
import type {
  RecipientEvidence,
  RecipientRecord,
} from './first-contact.types.js';

export type RecipientEvaluationDeps = Pick<
  FirstContactDeps,
  'store' | 'history' | 'semantic' | 'policy' | 'logger'
>;

export type RecipientEligibilityEvaluation = {
  readonly outcome: EligibilityOutcome;
  readonly evidence: RecipientEvidence | null;
  readonly failureCode: string | null;
};

/**
 * The recipient decision used by first-contact preflight.
 *
 * This is the single eligibility path: the execution preflight persists its
 * outcome, while the read-only "Check recipients" action stores only a
 * snapshot. The caller decides whether an evidence-derived opt-out may be
 * persisted and whether the queue may be changed.
 */
export async function evaluateRecipientEligibility(input: {
  readonly deps: RecipientEvaluationDeps;
  readonly researchId: string;
  readonly researchProductId: string;
  readonly targetCountry: string;
  readonly contract: CommunicationHistoryContract;
  readonly recipient: RecipientRecord;
  readonly persistOptOut: boolean;
}): Promise<RecipientEligibilityEvaluation> {
  const addresses = recipientAddresses(input.recipient);
  const domain = recipientDomain(input.recipient);
  let evidence: RecipientEvidence | null = null;
  let outcome: EligibilityOutcome;
  let failureCode: string | null = null;

  const suppression = await input.deps.store.findSuppression({
    addresses,
    domain,
  });

  if (suppression !== null) {
    outcome = SUPPRESSED_OUTCOME;
  } else if (
    isDemoRecipientApproved(input.researchId, input.recipient.primaryEmail)
  ) {
    outcome = NO_EVIDENCE_OUTCOME;
  } else {
    const priorProducts = await input.deps.history.getPriorProducts({
      addresses,
      domain,
    });
    const priorProduct = comparePriorProducts(
      priorProducts,
      input.researchProductId,
    );

    if (priorProduct === 'SAME') {
      outcome = SAME_PRODUCT_OUTCOME;
    } else {
      const company = companyForDomain(input.contract, domain);

      if (
        company !== undefined &&
        (company.previousOutbound.identified ||
          company.associatedInbound.identified)
      ) {
        const assessment = await input.deps.semantic.assess({
          researchId: input.researchId,
          companyDomain: domain,
          contract: input.contract,
        });

        if (assessment.optOut) {
          if (input.persistOptOut) {
            await persistOptOutSuppressions(
              input.deps,
              assessment,
              input.recipient.primaryEmail,
            );
          }
          outcome = OPTED_OUT_OUTCOME;
        } else if (company.previousOutbound.identified) {
          outcome = eligibilityFromSemanticAssessment(
            assessment,
            priorProduct,
          );
        } else {
          outcome = eligibilityForInboundOnly(assessment);
        }
      } else {
        evidence = await input.deps.history.getRecipientEvidence({
          addresses,
          domain,
        });
        outcome =
          priorProduct === 'DIFFERENT'
            ? {
                status: 'ELIGIBLE',
                decision: 'DIFFERENT_PRODUCT',
                skipReason: null,
              }
            : evidence.outboundCount > 0 || evidence.inboundCount > 0
              ? UNVERIFIABLE_OUTCOME
              : NO_EVIDENCE_OUTCOME;
      }
    }
  }

  if (outcome.status === 'ELIGIBLE') {
    const sendPolicy = input.deps.policy.assertSendAllowed({
      researchId: input.researchId,
      targetCountry: input.targetCountry,
      recipient: recipientPolicyEvidence(input.recipient),
    });

    if (!sendPolicy.allowed) {
      if (sendPolicy.code === 'POLICY_NOT_CONFIGURED') {
        failureCode = FIRST_CONTACT_FAILURE.POLICY_NOT_CONFIGURED;
        outcome = POLICY_BLOCKED_OUTCOME;
      } else {
        outcome =
          sendPolicy.code === 'ADDRESS_INVALID'
            ? ADDRESS_INVALID_OUTCOME
            : POLICY_BLOCKED_OUTCOME;
      }
    } else if (sendPolicy.recipientEmail !== undefined) {
      const selectedSuppression = await input.deps.store.findSuppression({
        addresses: [sendPolicy.recipientEmail],
        domain,
      });

      if (selectedSuppression !== null) {
        outcome = SUPPRESSED_OUTCOME;
      } else {
        const selectedEvidence =
          await input.deps.history.getRecipientEvidence({
            addresses: [sendPolicy.recipientEmail],
            domain: addressDomain(sendPolicy.recipientEmail),
          });

        if (
          selectedEvidence.outboundCount > 0 ||
          selectedEvidence.inboundCount > 0
        ) {
          outcome = UNVERIFIABLE_OUTCOME;
        }
      }
    }
  }

  if (outcome.status === 'ELIGIBLE' && evidence === null) {
    evidence = await input.deps.history.getRecipientEvidence({
      addresses,
      domain,
    });
  }

  return { outcome, evidence, failureCode };
}
