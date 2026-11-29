import { Controller, Get, HttpCode, Param, Post } from '@nestjs/common';

import { MailboxSyncService } from './mailbox-sync.service.js';
import { MailboxSyncStatusService } from './mailbox-sync.status.service.js';

/**
 * Mailbox synchronization status and manual trigger for one email account.
 *
 * `POST check-mail` starts an asynchronous run and returns 202; it never waits
 * for the mailbox import. Status is counts, cursors, schedule and safe failure
 * metadata only; no subject, participant or body is exposed.
 */
@Controller('email-accounts')
export class MailboxSyncController {
  constructor(
    private readonly syncService: MailboxSyncService,
    private readonly statusService: MailboxSyncStatusService,
  ) {}

  @Get(':id/mailbox-sync')
  getStatus(@Param('id') id: string) {
    return this.statusService.getStatus(id);
  }

  @Post(':id/check-mail')
  @HttpCode(202)
  checkMail(@Param('id') id: string) {
    return this.syncService.requestManualSync(id);
  }
}
