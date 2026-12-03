import { Module } from '@nestjs/common';

import { MAIL_DESTINATION_RESOLVER } from '../email-accounts/email-connection.tokens.js';
import { SystemMailDestinationResolver } from '../platform/mail/mail-destination.js';
import { CommunicationHistoryModule } from '../communication-history/communication-history.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { MailboxContentCipher } from '../platform/crypto/mailbox-content-cipher.js';
import { MailboxSyncController } from './mailbox-sync.controller.js';
import { defaultMailboxSyncOptions } from './mailbox-sync.constants.js';
import { ImapMailboxReaderFactory } from './imap-mailbox.reader.js';
import { MailboxSyncScheduler } from './mailbox-sync.scheduler.js';
import { MailboxSyncService } from './mailbox-sync.service.js';
import { MailboxSyncStatusService } from './mailbox-sync.status.service.js';
import {
  MAILBOX_BODY_CIPHER,
  MAILBOX_PERSISTENCE,
  MAILBOX_READER_FACTORY,
  MAILBOX_SYNC_OPTIONS,
} from './mailbox-sync.tokens.js';
import type { MailboxSyncOptions } from './mailbox-sync.types.js';
import { PrismaMailboxPersistence } from './prisma-mailbox.persistence.js';

/**
 * Mailbox acquisition, status and the lightweight automatic scheduler.
 *
 * There is no mailbox browsing surface. The status endpoint exposes counts,
 * cursors, schedule and safe failure codes only.
 */
@Module({
  imports: [SettingsModule, CommunicationHistoryModule],
  controllers: [MailboxSyncController],
  providers: [
    MailboxSyncService,
    MailboxSyncStatusService,
    MailboxSyncScheduler,
    PrismaMailboxPersistence,
    {
      provide: MAILBOX_PERSISTENCE,
      useExisting: PrismaMailboxPersistence,
    },
    {
      provide: MAILBOX_SYNC_OPTIONS,
      useFactory: () => defaultMailboxSyncOptions(),
    },
    {
      provide: MAIL_DESTINATION_RESOLVER,
      useFactory: () => new SystemMailDestinationResolver(),
    },
    {
      provide: MAILBOX_READER_FACTORY,
      useFactory: (
        destinationResolver: SystemMailDestinationResolver,
        options: MailboxSyncOptions,
      ) =>
        new ImapMailboxReaderFactory(
          destinationResolver,
          options.maxBodyBytes,
        ),
      inject: [MAIL_DESTINATION_RESOLVER, MAILBOX_SYNC_OPTIONS],
    },
    {
      provide: MAILBOX_BODY_CIPHER,
      useFactory: () => new MailboxContentCipher(),
    },
  ],
  exports: [MailboxSyncService],
})
export class MailboxSyncModule {}
