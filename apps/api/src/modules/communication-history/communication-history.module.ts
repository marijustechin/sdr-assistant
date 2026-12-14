import { Module } from '@nestjs/common';

import { MailboxContentCipher } from '../platform/crypto/mailbox-content-cipher.js';
import { llmChat } from '../platform/llm/llm-chat.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { CommunicationHistoryIndexService } from './communication-history.index.service.js';
import { CommunicationHistoryService } from './communication-history.service.js';
import { CommunicationHistorySemanticService } from './communication-history.semantic.service.js';
import {
  CommunicationReplyService,
  COMMUNICATION_REPLY_PROCESSOR,
} from './communication-reply.service.js';
import { COMMUNICATION_REPLY_STORE } from './communication-reply.store.js';
import {
  SEMANTIC_CHAT,
  SEMANTIC_CONTENT_CIPHER,
} from './communication-history.semantic.service.js';
import { SEMANTIC_STORE } from './communication-history.semantic.store.js';
import { COMMUNICATION_HISTORY_STORE } from './communication-history.store.js';
import { PrismaCommunicationHistoryStore } from './prisma-communication-history.store.js';
import { PrismaCommunicationReplyStore } from './prisma-communication-reply.store.js';
import { PrismaCommunicationSemanticStore } from './prisma-communication-semantic.store.js';
import { COMMUNICATION_HISTORY_INDEX } from './communication-history.index.service.js';

/**
 * Derived, research-independent communication history, the explicit
 * previous-contact semantic service and the automatic linked-reply processor.
 *
 * Mailbox synchronization calls the reply processor after every successful run.
 * No controller and no additional scheduler are registered here.
 */
@Module({
  imports: [PrismaModule],
  providers: [
    PrismaCommunicationHistoryStore,
    {
      provide: COMMUNICATION_HISTORY_STORE,
      useExisting: PrismaCommunicationHistoryStore,
    },
    CommunicationHistoryIndexService,
    {
      provide: COMMUNICATION_HISTORY_INDEX,
      useExisting: CommunicationHistoryIndexService,
    },
    CommunicationHistoryService,
    PrismaCommunicationReplyStore,
    {
      provide: COMMUNICATION_REPLY_STORE,
      useExisting: PrismaCommunicationReplyStore,
    },
    CommunicationReplyService,
    {
      provide: COMMUNICATION_REPLY_PROCESSOR,
      useExisting: CommunicationReplyService,
    },
    PrismaCommunicationSemanticStore,
    {
      provide: SEMANTIC_STORE,
      useExisting: PrismaCommunicationSemanticStore,
    },
    {
      provide: SEMANTIC_CHAT,
      useValue: llmChat,
    },
    {
      provide: SEMANTIC_CONTENT_CIPHER,
      useFactory: () => new MailboxContentCipher(),
    },
    CommunicationHistorySemanticService,
  ],
  exports: [
    CommunicationHistoryService,
    CommunicationHistoryIndexService,
    CommunicationHistorySemanticService,
    CommunicationReplyService,
    COMMUNICATION_REPLY_PROCESSOR,
    COMMUNICATION_HISTORY_INDEX,
  ],
})
export class CommunicationHistoryModule {}
