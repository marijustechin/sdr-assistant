import {
  classifyMailbox,
} from '../research-communication/research-recipient-selection.js';

import { selectEffectiveEmail } from './first-contact.email.js';
import {
  LithuaniaB2BPolicyGate,
  isLithuania,
  type LithuaniaB2BPolicyConfig,
} from './lithuania-b2b.policy.js';
import type { FirstContactPolicyGate } from './first-contact.ports.js';
import type {
  PolicyDecision,
  ProfileAssociation,
  RecipientPolicyEvidence,
} from './first-contact.types.js';

export const LITHUANIA_B2B_V2_POLICY_VERSION = 'lt-b2b-v2';

export type LithuaniaV2EvidenceTier =
  | 'EXPLICIT_LT'
  | 'CORROBORATED_LT'
  | 'INSUFFICIENT_EVIDENCE'
  | 'FOREIGN_OR_CONTRADICTORY';

export type LithuaniaV2Evaluation = {
  readonly allowed: boolean;
  readonly tier: LithuaniaV2EvidenceTier;
  readonly code: string;
  readonly message: string;
  readonly selectedEmail: string | null;
  readonly selectedEmailReason: string | null;
  readonly profileAssociation: ProfileAssociation;
};

const LT_LEGAL_FORM_PATTERNS: readonly RegExp[] = [
  /(?:^|[^\p{L}])(?:uab|ab|mb|žūb|kb|ūb|iį)(?=[^\p{L}]|$)/iu,
  /uždaroji\s+akcinė\s+bendrovė/iu,
  /akcinė\s+bendrovė/iu,
  /mažoji\s+bendrija/iu,
  /žemės\s+ūkio\s+bendrovė/iu,
  /kooperatinė\s+bendrovė/iu,
  /ūkinė\s+bendrovė/iu,
  /individuali\s+įmonė/iu,
];

const FOREIGN_LEGAL_FORM_PATTERNS: readonly RegExp[] = [
  /(?:^|[^\p{L}])(?:sia|oü|gmbh|ag|as|sp\.?\s*z\s*o\.?o\.?|s\.?r\.?o\.?|limited|ltd)(?=[^\p{L}]|$)/iu,
];

function normalize(value: string | null): string {
  return (value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function isNonEmpty(value: string | null): value is string {
  return value !== null && value.trim() !== '';
}

function hasAcceptedLtLegalForm(legalName: string): boolean {
  return LT_LEGAL_FORM_PATTERNS.some((pattern) => pattern.test(legalName));
}

function hasForeignLegalForm(legalName: string): boolean {
  return FOREIGN_LEGAL_FORM_PATTERNS.some((pattern) => pattern.test(legalName));
}

function validLithuanianCode(code: string | null): boolean {
  return code !== null && /^\d{9}$/.test(code.trim());
}

function validLithuanianVat(vat: string | null): boolean {
  return vat !== null && /^LT\d{9,12}$/i.test(vat.trim());
}

function tierResult(
  tier: LithuaniaV2EvidenceTier,
  code: string,
  message: string,
  selectedEmail: string | null,
  association: ProfileAssociation,
  selectedEmailReason: string | null = null,
): LithuaniaV2Evaluation {
  return {
    allowed: tier === 'EXPLICIT_LT' || tier === 'CORROBORATED_LT',
    tier,
    code,
    message,
    selectedEmail,
    selectedEmailReason,
    profileAssociation: association,
  };
}

/**
 * Version 2 policy evidence evaluation.
 *
 * This revision consumes the persisted Stage 04 profile, normalizes encoded
 * addresses, recognizes role mailboxes from the normalized local part and uses
 * company-owned/profile-sourced email evidence instead of a bare domain match.
 * It distinguishes explicit Lithuanian evidence from a corroborated
 * missing-country case, insufficient evidence and foreign/contradictory
 * evidence. It is intentionally not wired into the application.
 */
export class LithuaniaB2BPolicyV2Gate implements FirstContactPolicyGate {
  private readonly footerGate: LithuaniaB2BPolicyGate;

  constructor(private readonly config: LithuaniaB2BPolicyConfig | null) {
    this.footerGate = new LithuaniaB2BPolicyGate(config);
  }

  isConfigured(): boolean {
    return this.config !== null;
  }

  version(): string {
    return LITHUANIA_B2B_V2_POLICY_VERSION;
  }

  messageFooter(): string | null {
    return this.footerGate.messageFooter();
  }

  assertLaunchAllowed(input: {
    readonly researchId: string;
    readonly targetCountry: string;
    readonly coverageAcknowledged: boolean;
  }): PolicyDecision {
    return this.footerGate.assertLaunchAllowed(input);
  }

  assertSendAllowed(input: {
    readonly researchId: string;
    readonly targetCountry: string;
    readonly recipient: RecipientPolicyEvidence;
  }): PolicyDecision {
    const evaluation = this.evaluate(input.targetCountry, input.recipient);

    if (!evaluation.allowed) {
      return {
        allowed: false,
        code: evaluation.code,
        message: evaluation.message,
      };
    }

    return evaluation.selectedEmail !== null &&
      evaluation.selectedEmail !== input.recipient.queuePrimaryEmail
      ? { allowed: true, recipientEmail: evaluation.selectedEmail }
      : { allowed: true };
  }

  evaluate(
    targetCountry: string,
    recipient: RecipientPolicyEvidence,
  ): LithuaniaV2Evaluation {
    if (this.config === null) {
      return tierResult(
        'INSUFFICIENT_EVIDENCE',
        'POLICY_NOT_CONFIGURED',
        'No approved Lithuania B2B policy is configured.',
        null,
        recipient.profileAssociation,
      );
    }

    if (!isLithuania(targetCountry)) {
      return tierResult(
        'FOREIGN_OR_CONTRADICTORY',
        'JURISDICTION_UNSUPPORTED',
        'The configured policy supports Lithuania only.',
        null,
        recipient.profileAssociation,
      );
    }

    if (recipient.qualificationDecision !== 'ACCEPTED') {
      return tierResult(
        'INSUFFICIENT_EVIDENCE',
        'QUALIFICATION_NOT_ACCEPTED',
        'The recipient is not an accepted lead-qualification result.',
        null,
        recipient.profileAssociation,
      );
    }

    if (recipient.profileAssociation === 'MISSING' || recipient.profile === null) {
      return tierResult(
        'INSUFFICIENT_EVIDENCE',
        'PROFILE_EVIDENCE_MISSING',
        'The persisted Stage 04 company profile is unavailable.',
        null,
        recipient.profileAssociation,
      );
    }

    if (recipient.profileAssociation !== 'MATCHED') {
      return tierResult(
        'FOREIGN_OR_CONTRADICTORY',
        'PROFILE_ASSOCIATION_MISMATCH',
        'The Stage 04 profile does not match the Stage 05 result and queue recipient.',
        null,
        recipient.profileAssociation,
      );
    }

    const profile = recipient.profile;
    const profileLegal = profile.legalName?.trim() ?? '';
    const qualificationLegal = recipient.legalName?.trim() ?? '';
    const legalName = profileLegal !== '' ? profileLegal : qualificationLegal;

    if (
      profileLegal !== '' &&
      qualificationLegal !== '' &&
      normalize(profileLegal) !== normalize(qualificationLegal)
    ) {
      return tierResult(
        'FOREIGN_OR_CONTRADICTORY',
        'LEGAL_NAME_CONTRADICTION',
        'The Stage 04 and Stage 05 legal names disagree.',
        null,
        recipient.profileAssociation,
      );
    }

    if (legalName === '' || !hasAcceptedLtLegalForm(legalName)) {
      return tierResult(
        hasForeignLegalForm(legalName)
          ? 'FOREIGN_OR_CONTRADICTORY'
          : 'INSUFFICIENT_EVIDENCE',
        hasForeignLegalForm(legalName)
          ? 'FOREIGN_LEGAL_FORM'
          : 'LEGAL_ENTITY_EVIDENCE_MISSING',
        hasForeignLegalForm(legalName)
          ? 'The legal form is not a supported Lithuanian form.'
          : 'No supported Lithuanian legal-entity evidence is persisted.',
        null,
        recipient.profileAssociation,
      );
    }

    const qualificationCountry = recipient.country;
    const profileCountry = profile.country;
    const qualificationForeign =
      qualificationCountry !== null &&
      qualificationCountry.trim() !== '' &&
      !isLithuania(qualificationCountry);
    const profileForeign =
      profileCountry !== null &&
      profileCountry.trim() !== '' &&
      !isLithuania(profileCountry);

    if (qualificationForeign || profileForeign) {
      return tierResult(
        'FOREIGN_OR_CONTRADICTORY',
        'FOREIGN_OR_CONTRADICTORY_COUNTRY',
        'The persisted profile or qualification country is not Lithuania.',
        null,
        recipient.profileAssociation,
      );
    }

    const effective = selectEffectiveEmail({
      domain: recipient.domain,
      queuePrimaryEmail: recipient.queuePrimaryEmail,
      profile,
    });

    if (effective === null) {
      return tierResult(
        'INSUFFICIENT_EVIDENCE',
        'COMPANY_EMAIL_OWNERSHIP_UNVERIFIED',
        'No company-owned or profile-sourced email address is available.',
        null,
        recipient.profileAssociation,
      );
    }

    const selectedEmail = effective.email;
    const selectedEmailReason = effective.source;
    const selection = classifyMailbox(selectedEmail);

    if (selection !== 'SALES_DEPARTMENT' && selection !== 'GENERAL_MAILBOX') {
      return tierResult(
        'INSUFFICIENT_EVIDENCE',
        'RECIPIENT_CATEGORY_UNSUPPORTED',
        'The selected email is an individual contact, not a role-based company mailbox.',
        selectedEmail,
        recipient.profileAssociation,
        selectedEmailReason,
      );
    }

    const explicit =
      isLithuania(qualificationCountry) || isLithuania(profileCountry);

    if (explicit) {
      return tierResult(
        'EXPLICIT_LT',
        'ALLOWED_EXPLICIT_LT',
        'Explicit Lithuanian legal-entity evidence is persisted.',
        selectedEmail,
        recipient.profileAssociation,
        selectedEmailReason,
      );
    }

    const corroborated =
      validLithuanianCode(profile.code) &&
      validLithuanianVat(profile.vat) &&
      isNonEmpty(profile.address) &&
      isNonEmpty(profile.city) &&
      (recipient.domain.trim().toLowerCase().endsWith('.lt') ||
        profile.domain.trim().toLowerCase().endsWith('.lt'));

    if (!corroborated) {
      return tierResult(
        'INSUFFICIENT_EVIDENCE',
        'MISSING_COUNTRY_EVIDENCE',
        'The country is missing and the profile lacks the required corroborating registration, address and domain evidence.',
        selectedEmail,
        recipient.profileAssociation,
        selectedEmailReason,
      );
    }

    return tierResult(
      'CORROBORATED_LT',
      'ALLOWED_CORROBORATED_LT',
      'The Lithuanian legal entity is corroborated by registration, address and domain evidence.',
      selectedEmail,
      recipient.profileAssociation,
      selectedEmailReason,
    );
  }
}
