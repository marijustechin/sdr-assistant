import { normalizeDomain } from '../communication-history/communication-history.addresses.js';
import type {
  CommunicationHistoryContract,
  PreviousContactCompany,
} from '../communication-history/communication-history.types.js';

import type {
  FirstContactDecision,
  RecipientSkipReason,
  SemanticAssessmentView,
} from './first-contact.types.js';

export type EligibilityOutcome = {
  readonly status: 'ELIGIBLE' | 'SKIPPED';
  readonly decision: FirstContactDecision;
  readonly skipReason: RecipientSkipReason | null;
};

function eligible(decision: FirstContactDecision): EligibilityOutcome {
  return { status: 'ELIGIBLE', decision, skipReason: null };
}

function skipped(
  decision: FirstContactDecision,
  skipReason: RecipientSkipReason,
): EligibilityOutcome {
  return { status: 'SKIPPED', decision, skipReason };
}

/**
 * Maps one semantic previous-contact assessment to the accepted first-contact
 * policy. `DIFFERENT_SUBJECT` and `NO_EVIDENCE` are only *potentially* eligible:
 * the send path still requires the independent policy gate, suppression and
 * fresh authoritative evidence.
 */
export function eligibilityFromSemanticAssessment(
  assessment: SemanticAssessmentView,
): EligibilityOutcome {
  if (assessment.optOut) {
    return skipped('SUPPRESSED', 'OPTED_OUT');
  }

  if (!assessment.optOutCheckComplete) {
    return skipped('INVALID', 'PREVIOUS_CONTACT_UNVERIFIABLE');
  }

  switch (assessment.decision) {
    case 'SAME_SUBJECT':
    case 'SIMILAR_SUBJECT':
      return skipped(assessment.decision, 'PREVIOUSLY_CONTACTED');
    case 'UNCERTAIN':
      return skipped('UNCERTAIN', 'PREVIOUSLY_CONTACTED');
    case 'INVALID':
      return skipped('INVALID', 'PREVIOUS_CONTACT_UNVERIFIABLE');
    case 'DIFFERENT_SUBJECT':
      return eligible('DIFFERENT_SUBJECT');
    case 'NO_EVIDENCE':
      // This mapper is only used when prior outbound was identified. A
      // `NO_EVIDENCE` result in that state means the assessment could not be
      // reconciled with the history, so it fails closed.
      return skipped('INVALID', 'PREVIOUS_CONTACT_UNVERIFIABLE');
    default:
      return skipped('INVALID', 'PREVIOUS_CONTACT_UNVERIFIABLE');
  }
}

/**
 * A company we have never written to, but which wrote to us, is not a cold
 * prospect: V1 routes it to later reply handling instead of sending.
 */
export function eligibilityForInboundOnly(
  assessment: SemanticAssessmentView,
): EligibilityOutcome {
  if (assessment.optOut) {
    return skipped('SUPPRESSED', 'OPTED_OUT');
  }

  if (!assessment.optOutCheckComplete) {
    return skipped('INVALID', 'PREVIOUS_CONTACT_UNVERIFIABLE');
  }

  return skipped('INBOUND_ONLY', 'PRIOR_INBOUND');
}

export function eligibilityForSuppression(): EligibilityOutcome {
  return skipped('SUPPRESSED', 'SUPPRESSED');
}

export function hasPreviousCommunication(
  company: PreviousContactCompany | undefined,
): boolean {
  return (
    company !== undefined &&
    (company.previousOutbound.identified || company.associatedInbound.identified)
  );
}

export function hasPreviousOutbound(
  company: PreviousContactCompany | undefined,
): boolean {
  return company !== undefined && company.previousOutbound.identified;
}

/** Case-insensitive normalized company lookup inside the preloaded contract. */
export function companyForDomain(
  contract: CommunicationHistoryContract,
  domain: string,
): PreviousContactCompany | undefined {
  const normalized = normalizeDomain(domain) ?? domain.trim().toLowerCase();

  return contract.companies.find(
    (company) =>
      (normalizeDomain(company.company.domain) ??
        company.company.domain.trim().toLowerCase()) === normalized,
  );
}
