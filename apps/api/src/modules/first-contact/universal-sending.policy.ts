import { selectEffectiveEmail } from './first-contact.email.js';
import type { FirstContactPolicyGate } from './first-contact.ports.js';
import type {
  PolicyDecision,
  ProfileAssociation,
  RecipientPolicyEvidence,
} from './first-contact.types.js';

export const UNIVERSAL_SENDING_POLICY_VERSION = 'universal-b2b-v1';

export type UniversalSendingTier = 'PREPARED' | 'INSUFFICIENT_EVIDENCE';

export type UniversalSendingEvaluation = {
  readonly allowed: boolean;
  readonly tier: UniversalSendingTier;
  readonly code: string;
  readonly message: string;
  readonly selectedEmail: string | null;
  readonly selectedEmailReason: string | null;
  readonly profileAssociation: ProfileAssociation;
  readonly locale: 'LT' | 'LV' | 'GENERIC';
};

/**
 * Verified controller information already prepared for this installation.
 * There is no runtime approval/LIA document: the operator remains responsible
 * for the lawfulness of each campaign and its data processing.
 */
const CONTROLLER = {
  legalName: 'UAB „Alfasis“',
  registrationCode: '301730172',
  address: 'Dzųkų g. 19-28, Varėna, Lithuania',
  privacyNoticeUrl: 'https://premiumtimberhub.eu/privacy-policy',
  privacyContactEmail: 'sales@premiumtimberhub.eu',
} as const;

const LT_COUNTRIES = new Set([
  'lithuania',
  'lietuva',
  'lietuvos respublika',
  'republic of lithuania',
  'lt',
  'ltu',
]);
const LV_COUNTRIES = new Set([
  'latvia',
  'latvija',
  'latvijas republika',
  'republic of latvia',
  'lv',
  'lva',
]);

function localeForCountry(country: string): 'LT' | 'LV' | 'GENERIC' {
  const normalized = country.trim().toLowerCase();

  if (LT_COUNTRIES.has(normalized)) return 'LT';
  if (LV_COUNTRIES.has(normalized)) return 'LV';

  return 'GENERIC';
}

function lithuanianFooter(): string {
  return [
    `Šis komercinis pranešimas siunčiamas ${CONTROLLER.legalName}, ${CONTROLLER.address}, įmonės kodas ${CONTROLLER.registrationCode}.`,
    `Privatumo informacija: ${CONTROLLER.privacyNoticeUrl} | ${CONTROLLER.privacyContactEmail}`,
    'Teisinis pagrindas: teisėtas interesas (BDAR 6 straipsnio 1 dalies f punktas).',
    'Jei nenorite gauti daugiau komercinių pranešimų, atsakykite į šį laišką žodžiu „atsisakau“ arba „nesiųskite man daugiau“. Atsisakymas nemokamas ir įsigalioja nedelsiant.',
  ].join('\n');
}

function latvianFooter(): string {
  return [
    `Šis komerciālais paziņojums tiek nosūtīts ${CONTROLLER.legalName} vārdā, ${CONTROLLER.address}, reģistrācijas numurs ${CONTROLLER.registrationCode}.`,
    `Privātuma informācija: ${CONTROLLER.privacyNoticeUrl} | ${CONTROLLER.privacyContactEmail}`,
    'Juridiskais pamats: leģitīmās intereses (Vispārīgās datu aizsardzības regulas 6. panta 1. punkta f) apakšpunkts).',
    'Ja nevēlaties saņemt turpmākus komerciālos paziņojumus, atbildiet uz šo e-pastu, norādot “atteikties no turpmākiem paziņojumiem” vai “nesūtiet man vairāk”. Atteikšanās ir bez maksas un stājas spēkā nekavējoties.',
  ].join('\n');
}

function englishFooter(): string {
  return [
    `This commercial message is sent by ${CONTROLLER.legalName}, ${CONTROLLER.address}, registration number ${CONTROLLER.registrationCode}.`,
    `Privacy information: ${CONTROLLER.privacyNoticeUrl} | ${CONTROLLER.privacyContactEmail}`,
    'Legal basis: legitimate interests (GDPR Article 6(1)(f)).',
    'If you do not want further commercial messages, reply “unsubscribe” or “do not contact me again”. Opting out is free of charge and effective immediately.',
  ].join('\n');
}

/**
 * Universal sending gate.
 *
 * Stage 05 Contact Discovery is the authoritative recipient source. This gate
 * does not require any policy/approval document and does not filter recipients
 * by jurisdiction, legal form, registration, VAT, country, address ownership or
 * mailbox category. It only validates/normalizes the prepared address and
 * selects the localized sender/transparency/opt-out footer.
 */
export class UniversalSendingPolicyGate implements FirstContactPolicyGate {
  isConfigured(): boolean {
    return true;
  }

  version(): string {
    return UNIVERSAL_SENDING_POLICY_VERSION;
  }

  messageFooter(): string | null {
    return null;
  }

  messageFooterFor(input: {
    readonly researchId: string;
    readonly targetCountry: string;
  }): string | null {
    switch (localeForCountry(input.targetCountry)) {
      case 'LT':
        return lithuanianFooter();
      case 'LV':
        return latvianFooter();
      default:
        return englishFooter();
    }
  }

  assertLaunchAllowed(input: {
    readonly researchId: string;
    readonly targetCountry: string;
    readonly coverageAcknowledged: boolean;
  }): PolicyDecision {
    if (!input.coverageAcknowledged) {
      return {
        allowed: false,
        code: 'COVERAGE_NOT_ACKNOWLEDGED',
        message: 'The mailbox-history coverage must be acknowledged before launch.',
      };
    }

    return { allowed: true };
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
  ): UniversalSendingEvaluation {
    const locale = localeForCountry(targetCountry);
    const effective = selectEffectiveEmail({
      domain: recipient.domain,
      queuePrimaryEmail: recipient.queuePrimaryEmail,
      profile: recipient.profile,
    });

    if (effective === null) {
      return {
        allowed: false,
        tier: 'INSUFFICIENT_EVIDENCE',
        code: 'ADDRESS_INVALID',
        message:
          'The prepared recipient address is not a valid deliverable email address.',
        selectedEmail: null,
        selectedEmailReason: null,
        profileAssociation: recipient.profileAssociation,
        locale,
      };
    }

    return {
      allowed: true,
      tier: 'PREPARED',
      code: 'ALLOWED_PREPARED',
      message:
        'The prepared Stage 05 recipient enters the automatic first-contact evaluation.',
      selectedEmail: effective.email,
      selectedEmailReason: effective.source,
      profileAssociation: recipient.profileAssociation,
      locale,
    };
  }
}
