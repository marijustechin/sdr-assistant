import { Module } from '@nestjs/common';

import { MailboxSyncModule } from '../mailbox-sync/mailbox-sync.module.js';
import { CommunicationOverviewController } from './communication-overview.controller.js';
import { CommunicationOverviewService } from './communication-overview.service.js';
import { ResearchAttachmentsService } from './research-attachments.service.js';
import { ResearchCommunicationController } from './research-communication.controller.js';
import { ResearchCommunicationService } from './research-communication.service.js';

@Module({
  imports: [MailboxSyncModule],
  controllers: [ResearchCommunicationController, CommunicationOverviewController],
  providers: [
    ResearchCommunicationService,
    ResearchAttachmentsService,
    CommunicationOverviewService,
  ],
  exports: [ResearchCommunicationService],
})
export class ResearchCommunicationModule {}
