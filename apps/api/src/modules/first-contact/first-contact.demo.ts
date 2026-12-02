import {
  normalizePublishedEmail,
} from '../research-communication/research-recipient-selection.js';

import type {
  FirstContactPolicyGate,
} from './first-contact.ports.js';
import type {
  PolicyDecision,
  RecipientPolicyEvidence,
} from './first-contact.types.js';

export const FIRST_CONTACT_DEMO_RESEARCH_ENV =
  'FIRST_CONTACT_DEMO_RESEARCH_ID';
export const FIRST_CONTACT_DEMO_RECIPIENTS_ENV =
  'FIRST_CONTACT_DEMO_RECIPIENTS';

export type FirstContactDemoConfig = {
  readonly researchId: string;
  readonly recipients: readonly string[];
  readonly recipientSet: ReadonlySet<string>;
};

const DEMO_FOOTER = `---
DEMONSTRATION / TEST EMAIL
This message was sent by the SDR-Assistant controlled demonstration.
It is not a commercial offer or a production campaign.`;

function splitRecipients(value: string | undefined): string[] {
  if (value === undefined) return [];

  return [
    ...new Set(
      value
        .split(',')
        .map((entry) => normalizePublishedEmail(entry))
        .filter((entry): entry is string => entry !== null),
    ),
  ];
}

/**
 * Loads the isolated demonstration configuration. Absence returns null and
 * leaves the production scheduler/policy path untouched. A malformed
 * configuration also returns null: the demo then fails closed, and the
 * commercial policy remains independently governed by its own variable.
 */
export function loadFirstContactDemoConfig(
  env: NodeJS.ProcessEnv = process.env,
): FirstContactDemoConfig | null {
  const researchId = env[FIRST_CONTACT_DEMO_RESEARCH_ENV]?.trim() ?? '';

  if (researchId === '') return null;

  const recipients = splitRecipients(env[FIRST_CONTACT_DEMO_RECIPIENTS_ENV]);

  if (recipients.length === 0) return null;

  return {
    researchId,
    recipients,
    recipientSet: new Set(recipients),
  };
}

/**
 * True only for the configured demonstration research and an explicitly
 * allowlisted recipient. Used for the demo-only previous-contact exemption; it
 * has no effect on commercial research.
 */
export function isDemoRecipientApproved(
  researchId: string,
  recipient: string,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const config = loadFirstContactDemoConfig(env);

  if (config === null || researchId !== config.researchId) return false;

  const normalized = normalizePublishedEmail(recipient);

  return normalized !== null && config.recipientSet.has(normalized);
}

/**
 * Transport-level allowlist, evaluated by the delivery adapter immediately
 * before any SMTP connection. A non-demo research is unchanged; a demo research
 * is deliverable only to its configured owner-controlled addresses.
 */
export function isDemoRecipientAllowedForDelivery(
  researchId: string,
  recipient: string,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const config = loadFirstContactDemoConfig(env);

  if (config === null || researchId !== config.researchId) return true;

  return isDemoRecipientApproved(researchId, recipient, env);
}

/**
 * Demonstration-only policy. It never broadens the production commercial policy:
 * every research other than the configured demonstration research is delegated
 * to the existing production gate, which remains fail-closed unless separately
 * approved. The demonstration itself is limited to the allowlisted recipients.
 */
export class FirstContactDemoPolicyGate implements FirstContactPolicyGate {
  constructor(
    private readonly config: FirstContactDemoConfig,
    private readonly production: FirstContactPolicyGate,
  ) {}

  isConfigured(): boolean {
    return true;
  }

  isConfiguredFor(researchId: string): boolean {
    if (researchId === this.config.researchId) return true;

    // The demonstration wrapper is present in the environment; unrelated
    // research must still see the production commercial policy's own state.
    return (
      this.production.isConfiguredFor?.(researchId) ??
      this.production.isConfigured()
    );
  }

  version(): string {
    return 'demo-v1';
  }

  versionFor(researchId: string): string {
    if (researchId === this.config.researchId) return 'demo-v1';

    return this.production.versionFor?.(researchId) ?? this.production.version();
  }

  messageFooter(): string | null {
    return DEMO_FOOTER;
  }

  messageFooterFor(input: {
    readonly researchId: string;
    readonly targetCountry: string;
  }): string | null {
    if (input.researchId === this.config.researchId) {
      return DEMO_FOOTER;
    }

    return (
      this.production.messageFooterFor?.(input) ??
      this.production.messageFooter()
    );
  }

  assertLaunchAllowed(input: {
    readonly researchId: string;
    readonly targetCountry: string;
    readonly coverageAcknowledged: boolean;
  }): PolicyDecision {
    if (input.researchId !== this.config.researchId) {
      return this.production.assertLaunchAllowed(input);
    }

    if (!input.coverageAcknowledged) {
      return {
        allowed: false,
        code: 'COVERAGE_NOT_ACKNOWLEDGED',
        message: 'The demonstration requires explicit coverage acknowledgement.',
      };
    }

    if (this.config.recipients.length === 0) {
      return {
        allowed: false,
        code: 'DEMO_ALLOWLIST_EMPTY',
        message: 'The demonstration recipient allowlist is empty.',
      };
    }

    return { allowed: true };
  }

  assertSendAllowed(input: {
    readonly researchId: string;
    readonly targetCountry: string;
    readonly recipient: RecipientPolicyEvidence;
  }): PolicyDecision {
    if (input.researchId !== this.config.researchId) {
      return this.production.assertSendAllowed(input);
    }

    if (input.recipient.qualificationDecision !== 'ACCEPTED') {
      return {
        allowed: false,
        code: 'QUALIFICATION_NOT_ACCEPTED',
        message: 'The demonstration recipient is not an accepted synthetic record.',
      };
    }

    const address = normalizePublishedEmail(input.recipient.primaryEmail);

    if (address === null || !this.config.recipientSet.has(address)) {
      return {
        allowed: false,
        code: 'DEMO_RECIPIENT_NOT_ALLOWED',
        message: 'The demonstration recipient is not on the owner allowlist.',
      };
    }

    return { allowed: true };
  }
}
