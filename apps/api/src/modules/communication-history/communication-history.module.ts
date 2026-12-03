import { Module } from '@nestjs/common';

import { MailboxContentCipher } from '../platform/crypto/mailbox-content-cipher.js';
import { llmChat } from '../platform/llm/llm-chat.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { CommunicationHistoryIndexService } from './communication-history.index.service.js';
import { CommunicationHistoryService } from './communication-history.service.js';
import { CommunicationHistorySemanticService } from './communication-history.semantic.service.js';
import {
  SEMANTIC_CHAT,
  SEMANTIC_CONTENT_CIPHER,
} from './communication-history.semantic.service.js';
import { SEMANTIC_STORE } from './communication-history.semantic.store.js';
import { COMMUNICATION_HISTORY_STORE } from './communication-history.store.js';
import { PrismaCommunicationHistoryStore } from './prisma-communication-history.store.js';
import { PrismaCommunicationSemanticStore } from './prisma-communication-semantic.store.js';
import { COMMUNICATION_HISTORY_INDEX } from './communication-history.index.service.js';

/**
 * Derived, research-independent communication history and the explicit
 * semantic previous-contact service.
 *
 * No controller is registered and no scheduler/sync hook invokes the semantic
 * service. SDR-012 must call it explicitly after its own freshness/safeguards
 * checks; live semantic processing requires separate activation.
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
    COMMUNICATION_HISTORY_INDEX,
  ],
})
export class CommunicationHistoryModule {}
