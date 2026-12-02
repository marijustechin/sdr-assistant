import { Inject, Injectable, Logger, Optional } from '@nestjs/common';

import {
  CONNECTION_VERIFICATION_TIMEOUTS,
  isAllowedMailPort,
} from '../email-accounts/email-connection.constants.js';
import { MAIL_DESTINATION_RESOLVER } from '../email-accounts/email-connection.tokens.js';
import {
  decryptCredential,
  readEncryptionKey,
} from '../email-accounts/credential-encryption.js';
import {
  MailDestinationError,
  type MailDestinationResolver,
  type ResolvedMailDestination,
} from '../email-accounts/mail-destination.js';
import { canonicalizeMessageId } from '../mailbox-sync/mailbox-message.identity.js';
import { SMTP_MAIL_SENDER } from '../outreach-email/outreach-email.tokens.js';
import {
  testEmailFailureMessage,
  type TestEmailFailureCode,
} from '../outreach-email/outreach-email.types.js';
import type { SmtpMailSender } from '../outreach-email/smtp-mail-sender.js';

import type { FirstContactDeliveryPort } from './first-contact.ports.js';
import type { FirstContactSentCopyPort } from './first-contact.ports.js';
import { FIRST_CONTACT_SENT_COPY } from './first-contact.options.js';
import { isDemoRecipientAllowedForDelivery } from './first-contact.demo.js';
import type {
  DeliveryResult,
  EmailAccountSnapshot,
} from './first-contact.types.js';
import type { ComposedOutreachEmail } from '../outreach-email/outreach-email.types.js';

function failed(code: TestEmailFailureCode): DeliveryResult {
  return {
    outcome: 'FAILED',
    failureCode: code,
    failureMessage: testEmailFailureMessage(code),
  };
}

/**
 * Adapter over the hardened SMTP transport used by the accepted test-email
 * feature. It reuses the public-IP destination validation, the TLS server name,
 * forced authentication, the port allow-list and the definitive-versus-uncertain
 * classification. One call performs exactly one SMTP exchange; retries belong
 * to no layer.
 */
@Injectable()
export class FirstContactDeliveryAdapter implements FirstContactDeliveryPort {
  private readonly logger = new Logger(FirstContactDeliveryAdapter.name);

  constructor(
    @Inject(MAIL_DESTINATION_RESOLVER)
    private readonly destinationResolver: MailDestinationResolver,
    @Inject(SMTP_MAIL_SENDER)
    private readonly mailSender: SmtpMailSender,
    @Optional()
    @Inject(FIRST_CONTACT_SENT_COPY)
    private readonly sentCopy: FirstContactSentCopyPort | null = null,
  ) {}

  async send(input: {
    readonly researchId: string;
    readonly account: EmailAccountSnapshot;
    readonly message: ComposedOutreachEmail;
  }): Promise<DeliveryResult> {
    const account = input.account;

    // Final transport-level demonstration guard: it runs before any SMTP
    // connection and applies only to the configured demonstration research.
    // Non-demo research and the production policy are unchanged.
    if (
      !isDemoRecipientAllowedForDelivery(input.researchId, input.message.to)
    ) {
      return failed('DEMO_RECIPIENT_NOT_ALLOWED');
    }

    if (!isAllowedMailPort('SMTP', account.smtpPort)) {
      return failed('INVALID_CONFIGURATION');
    }

    let destination: ResolvedMailDestination;

    try {
      destination = await this.destinationResolver.resolve(
        account.smtpHost,
        CONNECTION_VERIFICATION_TIMEOUTS.dnsLookupMs,
      );
    } catch (error) {
      const code =
        error instanceof MailDestinationError
          ? error.failureCode
          : 'CONNECTION_FAILED';

      return failed(code);
    }

    let password: string;

    try {
      password = decryptCredential(
        account.smtpPasswordEncrypted,
        readEncryptionKey(),
      );
    } catch {
      return failed('CREDENTIAL_UNAVAILABLE');
    }

    const outcome = await this.mailSender.send(input.message, {
      host: account.smtpHost,
      address: destination.address,
      port: account.smtpPort,
      security: account.smtpSecurity,
      username: account.smtpUsername,
      password,
    });

    if (outcome.status === 'SENT') {
      const canonical = canonicalizeMessageId(input.message.messageId);

      if (canonical !== null && this.sentCopy !== null) {
        try {
          const saved = await this.sentCopy.append({
            emailAccountId: account.id,
            rfcMessageId: canonical,
            rawMessage: outcome.rawMessage,
            sentAt: outcome.sentAt,
          });

          if (saved.status === 'FAILED') {
            this.logger.warn(
              `Saving a first-contact message to the Sent folder failed (${saved.failureCode}); the successful SMTP outcome is preserved.`,
            );
          }
        } catch {
          this.logger.warn(
            'Saving a first-contact message to the Sent folder failed; the successful SMTP outcome is preserved.',
          );
        }
      }

      return { outcome: 'SENT', failureCode: null, failureMessage: null };
    }

    return {
      outcome: outcome.uncertain ? 'UNCERTAIN' : 'FAILED',
      failureCode: outcome.failureCode,
      failureMessage: outcome.message,
    };
  }
}
