import { Module } from '@nestjs/common';

import { CommunicationHistoryModule } from '../communication-history/communication-history.module.js';
import { MAIL_DESTINATION_RESOLVER } from '../email-accounts/email-connection.tokens.js';
import { SystemMailDestinationResolver } from '../platform/mail/mail-destination.js';
import { MailboxSyncModule } from '../mailbox-sync/mailbox-sync.module.js';
import { OutreachEmailModule } from '../outreach-email/outreach-email.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';

import { FirstContactController } from './first-contact.controller.js';
import {
  FirstContactBodyCipherAdapter,
  RandomMessageIdFactory,
} from './first-contact.defaults.js';
import { FirstContactDeliveryAdapter } from './first-contact.delivery.adapter.js';
import { FirstContactHistoryAdapter } from './first-contact.history.adapter.js';
import { FirstContactMailboxAdapter } from './first-contact.mailbox.adapter.js';
import {
  FIRST_CONTACT_BODY_CIPHER,
  FIRST_CONTACT_DELIVERY,
  FIRST_CONTACT_HISTORY,
  FIRST_CONTACT_MAILBOX,
  FIRST_CONTACT_MESSAGE_IDS,
  FIRST_CONTACT_OPTIONS,
  FIRST_CONTACT_POLICY,
  FIRST_CONTACT_SEMANTIC,
  FIRST_CONTACT_SENT_COPY,
  FIRST_CONTACT_STORE,
  defaultFirstContactOptions,
  isFirstContactSchedulerEnabled,
} from './first-contact.options.js';
import {
  FirstContactDemoPolicyGate,
  loadFirstContactDemoConfig,
} from './first-contact.demo.js';
import { UniversalSendingPolicyGate } from './universal-sending.policy.js';
import { PrismaFirstContactStore } from './prisma-first-contact.store.js';
import { FirstContactScheduler } from './first-contact.scheduler.js';
import { ImapFirstContactSentCopy } from './first-contact.sent-copy.js';
import { FirstContactSemanticAdapter } from './first-contact.semantic.adapter.js';
import { FirstContactService } from './first-contact.service.js';
import { FirstContactSuppressionController } from './first-contact.suppression.controller.js';
import { FirstContactRecipientCheckService } from './first-contact.recipient-check.service.js';

/**
 * Backend core and API of autonomous first contact.
 *
 * The scheduler provider exists but is opt-in: `schedulerEnabled` defaults to
 * false and is enabled only by `FIRST_CONTACT_SCHEDULER_ENABLED=true`. The
 * default policy gate denies launch and send, so the API cannot initiate real
 * commercial communication either.
 */
@Module({
  imports: [
    PrismaModule,
    MailboxSyncModule,
    CommunicationHistoryModule,
    OutreachEmailModule,
  ],
  controllers: [FirstContactController, FirstContactSuppressionController],
  providers: [
    FirstContactService,
    FirstContactRecipientCheckService,
    FirstContactScheduler,
    PrismaFirstContactStore,
    {
      provide: FIRST_CONTACT_STORE,
      useExisting: PrismaFirstContactStore,
    },
    {
      provide: FIRST_CONTACT_MAILBOX,
      useClass: FirstContactMailboxAdapter,
    },
    {
      provide: FIRST_CONTACT_HISTORY,
      useClass: FirstContactHistoryAdapter,
    },
    {
      provide: FIRST_CONTACT_SEMANTIC,
      useClass: FirstContactSemanticAdapter,
    },
    {
      provide: FIRST_CONTACT_DELIVERY,
      useClass: FirstContactDeliveryAdapter,
    },
    {
      provide: FIRST_CONTACT_SENT_COPY,
      useClass: ImapFirstContactSentCopy,
    },
    {
      provide: MAIL_DESTINATION_RESOLVER,
      useFactory: () => new SystemMailDestinationResolver(),
    },
    {
      provide: FIRST_CONTACT_POLICY,
      useFactory: () => {
        const production = new UniversalSendingPolicyGate();
        const demo = loadFirstContactDemoConfig();

        return demo === null
          ? production
          : new FirstContactDemoPolicyGate(demo, production);
      },
    },
    {
      provide: FIRST_CONTACT_MESSAGE_IDS,
      useClass: RandomMessageIdFactory,
    },
    {
      provide: FIRST_CONTACT_BODY_CIPHER,
      useClass: FirstContactBodyCipherAdapter,
    },
    {
      provide: FIRST_CONTACT_OPTIONS,
      useFactory: () => ({
        ...defaultFirstContactOptions(),
        schedulerEnabled: isFirstContactSchedulerEnabled(),
      }),
    },
  ],
  exports: [FirstContactService],
})
export class FirstContactModule {}
