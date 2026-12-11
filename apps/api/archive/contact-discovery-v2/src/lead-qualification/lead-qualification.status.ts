import type { ResultRecord } from './lead-qualification.repository.js';
import type {
  CommercialStatus,
  ContactStatus,
  OperationalStatus,
} from './lead-qualification.types.js';

export type QualificationStatusView = {
  commercialStatus: CommercialStatus;
  contactStatus: ContactStatus;
  operationalStatus: OperationalStatus;
  communicationReady: boolean;
  communicationBlockers: string[];
};

function contactPayload(
  metadata: ResultRecord['metadata'],
): Record<string, unknown> | null {
  const contact = metadata.contactDiscovery;
  return typeof contact === 'object' && contact !== null
    ? (contact as Record<string, unknown>)
    : null;
}

function usableEmailCount(metadata: ResultRecord['metadata']): number {
  const contact = contactPayload(metadata);
  const emails = Array.isArray(contact?.emails) ? contact.emails : [];

  return emails.filter(
    (email) =>
      typeof email === 'object' &&
      email !== null &&
      (email as { ownership?: unknown }).ownership === 'usable',
  ).length;
}

function blockers(metadata: ResultRecord['metadata']): string[] {
  const contact = contactPayload(metadata);
  const values = Array.isArray(contact?.communicationBlockers)
    ? contact.communicationBlockers
    : [];

  return values.filter((value): value is string => typeof value === 'string');
}

/**
 * Derives the three independent axes for a persisted result.
 *
 * The SDR-017 versions separate commercial qualification from communication
 * readiness. Older runs keep their historical meaning: an EXCLUDED result is a
 * commercial rejection, not a contact blocker.
 */
export function deriveQualificationStatus(
  result: ResultRecord,
  validatedVersion: boolean,
): QualificationStatusView {
  const usable = usableEmailCount(result.metadata);
  const technical = result.technicalFailure;
  const reason = result.primaryExclusionReason;

  if (!validatedVersion) {
    const commercial: CommercialStatus =
      result.decision === 'ACCEPTED' ? 'QUALIFIED' : 'NOT_QUALIFIED';

    return {
      commercialStatus: commercial,
      contactStatus:
        commercial === 'QUALIFIED' && usable > 0
          ? 'VERIFIED_CONTACT'
          : 'NOT_EVALUATED',
      operationalStatus: technical ? 'TECHNICAL_FAILURE' : 'COMPLETED',
      communicationReady: commercial === 'QUALIFIED' && usable > 0,
      communicationBlockers: blockers(result.metadata),
    };
  }

  const commercial: CommercialStatus =
    result.decision === 'ACCEPTED'
      ? 'QUALIFIED'
      : reason === 'INSUFFICIENT_EVIDENCE' || reason === 'PROCESSING_FAILED'
        ? 'UNVERIFIED'
        : 'NOT_QUALIFIED';

  const contact: ContactStatus =
    commercial !== 'QUALIFIED'
      ? 'NOT_EVALUATED'
      : usable > 0
        ? 'VERIFIED_CONTACT'
        : technical
          ? 'NOT_EVALUATED'
          : 'NO_VERIFIED_CONTACT';

  const operational: OperationalStatus = technical
    ? 'TECHNICAL_FAILURE'
    : reason === 'INSUFFICIENT_EVIDENCE'
      ? 'SKIPPED'
      : 'COMPLETED';

  const communicationBlockers =
    blockers(result.metadata).length > 0
      ? blockers(result.metadata)
      : contact === 'VERIFIED_CONTACT'
        ? []
        : [technical ? 'CONTACT_DISCOVERY_FAILED' : 'NO_USABLE_EMAIL'];

  return {
    commercialStatus: commercial,
    contactStatus: contact,
    operationalStatus: operational,
    communicationReady: contact === 'VERIFIED_CONTACT',
    communicationBlockers,
  };
}
