import { createHash } from 'node:crypto';

import type {
  AttachmentSnapshot,
  EmailAccountSnapshot,
  ResearchCommunicationSettingsSnapshot,
} from './first-contact.types.js';

/**
 * Binds one execution to the material inputs it was started with.
 *
 * The fingerprint is re-computed immediately before every send. A changed
 * account configuration, credential, enabled/verification state, sender
 * signature, initial email or attachment set fails the execution closed instead
 * of sending with inputs the owner never acknowledged. The credential ciphertext
 * is hashed rather than embedded.
 */
export function computeInputFingerprint(input: {
  readonly policyVersion: string;
  readonly account: EmailAccountSnapshot;
  readonly settings: ResearchCommunicationSettingsSnapshot;
  readonly attachments: readonly AttachmentSnapshot[];
}): string {
  const account = input.account;
  const attachments = input.attachments
    .map((attachment) => ({
      id: attachment.id,
      filename: attachment.filename,
      mimeType: attachment.mimeType,
      sizeBytes: attachment.sizeBytes,
      sha256: attachment.sha256,
    }))
    .sort((left, right) => left.id.localeCompare(right.id));

  const payload = {
    version: 'first-contact-input-v1',
    policyVersion: input.policyVersion,
    account: {
      id: account.id,
      emailAddress: account.emailAddress,
      senderName: account.senderName,
      enabled: account.enabled,
      smtpHost: account.smtpHost,
      smtpPort: account.smtpPort,
      smtpSecurity: account.smtpSecurity,
      smtpUsername: account.smtpUsername,
      smtpPasswordHash: createHash('sha256')
        .update(account.smtpPasswordEncrypted)
        .digest('hex'),
      smtpVerificationStatus: account.smtpVerificationStatus,
      signatureName: account.signatureName,
      signatureCompany: account.signatureCompany,
      signaturePhone: account.signaturePhone,
      signatureWebsite: account.signatureWebsite,
      signatureWhatsapp: account.signatureWhatsapp,
      signatureText: account.signatureText,
    },
    settings: {
      subject: input.settings.subject,
      body: input.settings.body,
    },
    attachments,
  };

  return createHash('sha256')
    .update(JSON.stringify(payload))
    .digest('hex');
}
