import { z } from 'zod';

import { normalizeDomain } from '../communication-history/communication-history.addresses.js';

import type { FirstContactPolicyGate } from './first-contact.ports.js';
import type {
  PolicyDecision,
  RecipientPolicyEvidence,
} from './first-contact.types.js';

export const LITHUANIA_B2B_POLICY_VERSION = 'lt-b2b-v1';
export const LITHUANIA_B2B_POLICY_ENV =
  'FIRST_CONTACT_LITHUANIA_B2B_POLICY';

const TRUTHY_COUNTRIES = new Set(['lithuania', 'lietuva', 'lt', 'ltu']);
const ALLOWED_SELECTION_REASONS = new Set([
  'SALES_DEPARTMENT',
  'GENERAL_MAILBOX',
]);

const PUBLIC_MAILBOX_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'yahoo.com',
  'ymail.com',
  'icloud.com',
  'me.com',
  'proton.me',
  'protonmail.com',
  'gmx.com',
  'gmx.net',
  'mail.com',
  'aol.com',
]);

/**
 * Accepted commercial legal forms in a Lithuanian legal name. This is
 * deliberately conservative: a brand-only name or a natural-person business
 * (for example IĮ) is not treated as a legal entity for this policy. Unknown
 * forms are skipped rather than guessed.
 */
const LEGAL_FORM_PATTERNS: readonly RegExp[] = [
  /(?:^|[^\p{L}])(?:uab|ab|mb|žūb|kb|ūb)(?=[^\p{L}]|$)/iu,
  /uždaroji\s+akcinė\s+bendrovė/iu,
  /akcinė\s+bendrovė/iu,
  /mažoji\s+bendrija/iu,
  /žemės\s+ūkio\s+bendrovė/iu,
  /kooperatinė\s+bendrovė/iu,
  /ūkinė\s+bendrovė/iu,
];

const singleLine = z
  .string()
  .trim()
  .min(1, 'A value is required.')
  .refine((value) => !/[\r\n]/.test(value), 'Line breaks are not allowed.');

const policyConfigSchema = z
  .object({
    approval: z
      .object({
        approvedAt: z
          .string()
          .trim()
          .refine(
            (value) => !Number.isNaN(Date.parse(value)),
            'Approval date must be an ISO date.',
          ),
        approvedBy: singleLine,
        reference: singleLine,
      })
      .strict(),
    controller: z
      .object({
        legalName: singleLine,
        registrationCode: singleLine,
        address: singleLine,
        privacyNoticeUrl: z
          .url()
          .refine(
            (value) => new URL(value).protocol === 'https:',
            'The privacy notice URL must use HTTPS.',
          ),
        privacyContactEmail: z.email(),
      })
      .strict(),
    legalBasis: z
      .object({
        type: z.literal('LEGITIMATE_INTERESTS'),
        assessmentReference: singleLine,
      })
      .strict(),
    language: z.literal('lt-LT'),
  })
  .strict();

export type LithuaniaB2BPolicyConfig = z.infer<typeof policyConfigSchema>;

/** Parses the owner-supplied policy document; any invalid value is refused. */
export function parseLithuaniaB2BPolicyConfig(
  raw: unknown,
): LithuaniaB2BPolicyConfig | null {
  const parsed = policyConfigSchema.safeParse(raw);

  return parsed.success ? parsed.data : null;
}

/**
 * Reads the owner-supplied policy from one JSON environment variable. Missing,
 * empty, malformed or incomplete configuration yields `null`, so the production
 * default remains the fail-closed unconfigured gate.
 */
export function loadLithuaniaB2BPolicyConfig(
  env: NodeJS.ProcessEnv = process.env,
): LithuaniaB2BPolicyConfig | null {
  const raw = env[LITHUANIA_B2B_POLICY_ENV]?.trim();

  if (raw === undefined || raw === '') return null;

  try {
    return parseLithuaniaB2BPolicyConfig(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function isLithuania(country: string | null): boolean {
  return (
    country !== null &&
    TRUTHY_COUNTRIES.has(country.trim().toLowerCase())
  );
}

function hasAcceptedLegalForm(legalName: string): boolean {
  return LEGAL_FORM_PATTERNS.some((pattern) => pattern.test(legalName));
}

function isCompanyOwnedEmail(email: string, domain: string): boolean {
  const at = email.lastIndexOf('@');

  if (at <= 0) return false;

  const emailDomain = email.slice(at + 1).trim().toLowerCase();
  const companyDomain =
    normalizeDomain(domain) ?? domain.trim().toLowerCase();

  if (emailDomain === '' || PUBLIC_MAILBOX_DOMAINS.has(emailDomain)) {
    return false;
  }

  return (
    emailDomain === companyDomain || emailDomain.endsWith(`.${companyDomain}`)
  );
}

function deny(code: string, message: string): PolicyDecision {
  return { allowed: false, code, message };
}

const ALLOWED: PolicyDecision = { allowed: true };

/**
 * Versioned Lithuania B2B policy.
 *
 * ERĮ Article 81(1) (amendment effective 2026-04-22) removes the prior-consent
 * requirement for legal persons but requires a clear, free and easily exercised
 * opt-out; Article 81(3) requires sender identification and a valid address for
 * opt-out requests. GDPR 6(1)(f), 14 and 21 still apply to business-contact
 * personal data, so the owner must supply the approved legitimate-interest
 * assessment reference, controller details and privacy notice.
 *
 * The gate only allows a recipient when the prepared queue and its accepted
 * lead-qualification result establish a Lithuanian legal entity, a role-based
 * company mailbox on the company's own domain, and an accepted qualification.
 * It never treats an email address, domain or research country alone as proof.
 */
export class LithuaniaB2BPolicyGate implements FirstContactPolicyGate {
  constructor(private readonly config: LithuaniaB2BPolicyConfig | null) {}

  isConfigured(): boolean {
    return this.config !== null;
  }

  version(): string {
    return LITHUANIA_B2B_POLICY_VERSION;
  }

  assertLaunchAllowed(input: {
    readonly researchId: string;
    readonly targetCountry: string;
    readonly coverageAcknowledged: boolean;
  }): PolicyDecision {
    if (this.config === null) {
      return deny(
        'POLICY_NOT_CONFIGURED',
        'No approved Lithuania B2B policy is configured.',
      );
    }

    if (!input.coverageAcknowledged) {
      return deny(
        'COVERAGE_NOT_ACKNOWLEDGED',
        'The mailbox-history coverage must be acknowledged before launch.',
      );
    }

    if (!isLithuania(input.targetCountry)) {
      return deny(
        'JURISDICTION_UNSUPPORTED',
        'The configured policy supports Lithuania only; this research targets another jurisdiction.',
      );
    }

    return ALLOWED;
  }

  assertSendAllowed(input: {
    readonly researchId: string;
    readonly targetCountry: string;
    readonly recipient: RecipientPolicyEvidence;
  }): PolicyDecision {
    if (this.config === null) {
      return deny(
        'POLICY_NOT_CONFIGURED',
        'No approved Lithuania B2B policy is configured.',
      );
    }

    if (!isLithuania(input.targetCountry)) {
      return deny(
        'JURISDICTION_UNSUPPORTED',
        'The configured policy supports Lithuania only; this research targets another jurisdiction.',
      );
    }

    const { recipient } = input;

    if (recipient.qualificationDecision !== 'ACCEPTED') {
      return deny(
        'QUALIFICATION_NOT_ACCEPTED',
        'The recipient is not an accepted lead-qualification result.',
      );
    }

    if (!isLithuania(recipient.country)) {
      return deny(
        'RECIPIENT_COUNTRY_UNSUPPORTED',
        'The recipient profile does not establish a Lithuanian legal entity.',
      );
    }

    const legalName = recipient.legalName?.trim() ?? '';

    if (legalName === '' || !hasAcceptedLegalForm(legalName)) {
      return deny(
        'LEGAL_ENTITY_EVIDENCE_MISSING',
        'The recipient profile does not establish a supported Lithuanian legal-entity form.',
      );
    }

    if (!ALLOWED_SELECTION_REASONS.has(recipient.selectionReason)) {
      return deny(
        'RECIPIENT_CATEGORY_UNSUPPORTED',
        'The recipient category is an individual contact, not a role-based company mailbox.',
      );
    }

    if (!isCompanyOwnedEmail(recipient.primaryEmail, recipient.domain)) {
      return deny(
        'COMPANY_EMAIL_OWNERSHIP_UNVERIFIED',
        'The primary email is not on the recipient company’s own domain.',
      );
    }

    return ALLOWED;
  }

  /**
   * Sender identification, transparency and the Lithuanian reply-based opt-out
   * instruction. The builder appends this to both the text and HTML parts.
   */
  messageFooter(): string | null {
    if (this.config === null) return null;

    const { controller } = this.config;

    return [
      `Šis komercinis pranešimas siunčiamas ${controller.legalName}, ${controller.address}, įmonės kodas ${controller.registrationCode}.`,
      `Privatumo informacija: ${controller.privacyNoticeUrl} | ${controller.privacyContactEmail}`,
      'Teisinis pagrindas: teisėtas interesas (BDAR 6 straipsnio 1 dalies f punktas).',
      'Jei nenorite gauti daugiau komercinių pranešimų, atsakykite į šį laišką žodžiu „atsisakau“ arba „nesiųskite man daugiau“. Atsisakymas nemokamas ir įsigalioja nedelsiant.',
    ].join('\n');
  }
}
