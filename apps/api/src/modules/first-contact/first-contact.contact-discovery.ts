export type ContactDiscoveryActivationBlocker =
  | 'CONTACT_DISCOVERY_ACTIVE'
  | 'CONTACT_DISCOVERY_INCOMPLETE'
  | 'PUBLISHED_CONTACT_DISCOVERY_INCOMPLETE';

export type ContactDiscoveryActivationState = {
  /** A queued or running Contact Discovery run, including an active resume. */
  readonly activeRunId: string | null;
  /** The newest Contact Discovery run regardless of publication state. */
  readonly latestRunId: string | null;
  /** The newest published Contact Discovery run. */
  readonly latestPublishedRunId: string | null;
  /** Unresolved company-level failures on the current publication. */
  readonly publishedTechnicalFailureCount: number;
};

/**
 * Historical failed attempts are harmless once a newer complete publication
 * exists: only the newest run and the current publication can block launch.
 */
export function contactDiscoveryActivationBlockers(
  state: ContactDiscoveryActivationState,
): ContactDiscoveryActivationBlocker[] {
  const blockers: ContactDiscoveryActivationBlocker[] = [];

  if (state.activeRunId !== null) {
    blockers.push('CONTACT_DISCOVERY_ACTIVE');
  } else if (
    state.latestRunId !== null &&
    state.latestRunId !== state.latestPublishedRunId
  ) {
    blockers.push('CONTACT_DISCOVERY_INCOMPLETE');
  }

  if (state.publishedTechnicalFailureCount > 0) {
    blockers.push('PUBLISHED_CONTACT_DISCOVERY_INCOMPLETE');
  }

  return blockers;
}

export function contactDiscoveryActivationMessage(
  blocker: ContactDiscoveryActivationBlocker,
): string {
  switch (blocker) {
    case 'CONTACT_DISCOVERY_ACTIVE':
      return 'Contact Discovery is running for this research; wait for it to complete before starting first contact.';
    case 'CONTACT_DISCOVERY_INCOMPLETE':
      return 'A newer Contact Discovery run is incomplete. Resume it or run Contact Discovery again before starting first contact.';
    case 'PUBLISHED_CONTACT_DISCOVERY_INCOMPLETE':
      return 'The current published Contact Discovery run contains unresolved technical failures. Run Contact Discovery again before starting first contact.';
  }
}
