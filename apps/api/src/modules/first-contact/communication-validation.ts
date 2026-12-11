import { normalizePublishedEmail } from './first-contact.recipient-selection.js';
import {
  isOwnerCompany,
  type OwnerIdentity,
} from './first-contact.owner.js';

/**
 * SDR-018 communication gate.
 *
 * Only Contact Discovery V3 is send-eligible. Historical V1/V2 rows stay
 * readable but can never pass this gate, even when their metadata still
 * contains usable addresses. The validated version and contract version are a
 * wire contract produced by the Contact Discovery module; they are stated on
 * the consumer side so First Contact does not depend on another module's
 * internals.
 */
const CONTACT_DISCOVERY_CONTRACT_VERSION = 4;
const COMMUNICATION_VALIDATED_VERSIONS: readonly string[] = [
  'contact-discovery-v3.1',
];

export function isCommunicationValidatedVersion(
  version: string | null,
): boolean {
  return (
    version !== null && COMMUNICATION_VALIDATED_VERSIONS.includes(version)
  );
}

/**
 * A published qualification run is send-eligible only when its version is in the
 * validated set, every selected result carries the SDR-017 attribution contract,
 * and every prepared primary/alternative is one of that result's HIGH company
 * contacts. No schema change is needed: the evidence is in the result metadata.
 */
export type QueueValidation = {
  readonly validated: boolean;
  readonly reason: string | null;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function isValidatedContactMetadata(metadata: unknown): boolean {
  const contact = asRecord(asRecord(metadata)?.contactDiscovery);
  const validation = asRecord(contact?.validation);
  const version = validation?.contractVersion;

  return (
    typeof version === 'number' &&
    version >= CONTACT_DISCOVERY_CONTRACT_VERSION
  );
}

export function validatedUsableEmails(metadata: unknown): Set<string> {
  const contact = asRecord(asRecord(metadata)?.contactDiscovery);
  const emails = Array.isArray(contact?.emails) ? contact.emails : [];
  const usable = new Set<string>();

  for (const entry of emails) {
    const record = asRecord(entry);
    if (record === null) continue;
    if (record.ownership !== 'usable') continue;
    if (record.confirmed !== true) continue;
    if (record.suitable === false) continue;

    const sources = Array.isArray(record.sources) ? record.sources : [];
    const grounded = sources.some((source) => {
      const item = asRecord(source);
      return (
        item !== null &&
        typeof item.sourceUrl === 'string' &&
        item.sourceUrl.length > 0 &&
        typeof item.quote === 'string' &&
        item.quote.length > 0
      );
    });
    if (!grounded) continue;

    const value =
      typeof record.value === 'string'
        ? normalizePublishedEmail(record.value)
        : null;

    if (value !== null) usable.add(value);
  }

  return usable;
}

export function validateQueueAgainstRun(input: {
  readonly runVersion: string | null;
  readonly latestPublishedRunId: string | null;
  readonly queueSourceRunId: string | null;
  readonly owner?: OwnerIdentity;
  readonly recipients: ReadonlyArray<{
    readonly sourceResultId: string;
    readonly primaryEmail: string;
    readonly alternativeEmails: readonly string[];
  }>;
  readonly results: ReadonlyArray<{
    readonly id: string;
    readonly decision: string;
    readonly metadata: unknown;
  }>;
}): QueueValidation {
  if (input.queueSourceRunId === null) {
    return { validated: false, reason: 'QUEUE_NOT_PREPARED' };
  }
  if (
    input.latestPublishedRunId === null ||
    input.queueSourceRunId !== input.latestPublishedRunId
  ) {
    return { validated: false, reason: 'QUEUE_STALE' };
  }
  if (!isCommunicationValidatedVersion(input.runVersion)) {
    return { validated: false, reason: 'QUEUE_SOURCE_UNVALIDATED' };
  }
  if (input.recipients.length === 0) {
    return { validated: false, reason: 'QUEUE_EMPTY' };
  }

  const byId = new Map(input.results.map((result) => [result.id, result]));

  for (const recipient of input.recipients) {
    const result = byId.get(recipient.sourceResultId);

    if (
      result === undefined ||
      result.decision !== 'ACCEPTED' ||
      !isValidatedContactMetadata(result.metadata)
    ) {
      return { validated: false, reason: 'QUEUE_RECIPIENT_UNVALIDATED' };
    }

    if (input.owner !== undefined && input.owner !== null) {
      const contact = asRecord(asRecord(result.metadata)?.contactDiscovery);
      const emails = Array.isArray(contact?.emails)
        ? contact.emails
            .map((entry) => asRecord(entry)?.value)
            .filter((value): value is string => typeof value === 'string')
        : [];
      if (
        isOwnerCompany(
          {
            domain:
              typeof contact?.domain === 'string' ? contact.domain : null,
            companyName:
              typeof contact?.companyName === 'string'
                ? contact.companyName
                : null,
            emails,
          },
          input.owner,
        )
      ) {
        return { validated: false, reason: 'QUEUE_RECIPIENT_OWN_COMPANY' };
      }
    }

    const usable = validatedUsableEmails(result.metadata);
    const primary = normalizePublishedEmail(recipient.primaryEmail);

    if (primary === null || !usable.has(primary)) {
      return { validated: false, reason: 'QUEUE_RECIPIENT_UNVALIDATED' };
    }

    for (const alternative of recipient.alternativeEmails) {
      const value = normalizePublishedEmail(alternative);

      if (value === null || !usable.has(value)) {
        return { validated: false, reason: 'QUEUE_RECIPIENT_UNVALIDATED' };
      }
    }
  }

  return { validated: true, reason: null };
}
