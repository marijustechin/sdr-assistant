import { Controller, Get, HttpCode, Post } from '@nestjs/common';

import { MailboxSyncService } from '../mailbox-sync/mailbox-sync.service.js';
import { CommunicationOverviewService } from './communication-overview.service.js';

/**
 * Cross-research Communication summary and the "check all mailboxes" action.
 *
 * The summary is read-only. The action starts the existing per-account manual
 * mailbox synchronization for every enabled account; reply interpretation runs
 * inside that existing sync, never in a second scheduler.
 */
@Controller('communication')
export class CommunicationOverviewController {
  constructor(
    private readonly overview: CommunicationOverviewService,
    private readonly mailboxSync: MailboxSyncService,
  ) {}

  @Get('overview')
  getOverview() {
    return this.overview.getOverview();
  }

  @Post('check-mailboxes')
  @HttpCode(202)
  checkAllMailboxes() {
    return this.mailboxSync.requestManualSyncAll();
  }
}
