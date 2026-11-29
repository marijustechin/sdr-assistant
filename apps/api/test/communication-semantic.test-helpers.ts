import { Buffer } from 'node:buffer';

import type { DeepSeekResponse } from '../src/modules/research/types.js';
import { CommunicationHistoryIndexService } from '../src/modules/communication-history/communication-history.index.service.js';
import { CommunicationHistoryService } from '../src/modules/communication-history/communication-history.service.js';
import type { SemanticChat } from '../src/modules/communication-history/communication-history.semantic.classifier.js';
import {
  CommunicationHistorySemanticService,
  type SemanticContentCipher,
} from '../src/modules/communication-history/communication-history.semantic.service.js';
import type { CommunicationSemanticStore } from '../src/modules/communication-history/communication-history.semantic.store.js';
import type {
  CachedSemanticAssessment,
  SemanticAssessment,
  SemanticResearchContext,
  SemanticSourceMessage,
} from '../src/modules/communication-history/communication-history.semantic.types.js';
import {
  InMemoryCommunicationHistoryStore,
  testAccount,
  testCompany,
  testMessage,
  testResearch,
} from './communication-history.test-helpers.js';

export class FakeSemanticCipher implements SemanticContentCipher {
  encrypt(text: string): Uint8Array {
    return Buffer.from(text, 'utf8');
  }

  decrypt(payload: Uint8Array): string {
    return Buffer.from(payload).toString('utf8');
  }
}

export class InMemorySemanticStore implements CommunicationSemanticStore {
  public context: SemanticResearchContext | null;
  public readonly messages = new Map<string, SemanticSourceMessage>();
  public readonly assessments = new Map<string, CachedSemanticAssessment>();

  constructor(context: SemanticResearchContext | null) {
    this.context = context;
  }

  setContext(context: SemanticResearchContext | null): void {
    this.context = context;
  }

  seedMessage(message: SemanticSourceMessage): void {
    this.messages.set(message.id, message);
  }

  seedAssessment(assessment: SemanticAssessment): void {
    this.assessments.set(
      `${assessment.researchId}\u0000${assessment.companyDomain}`,
      {
        researchId: assessment.researchId,
        companyDomain: assessment.companyDomain,
        decision: assessment.decision,
        skipRecommendation: assessment.skipRecommendation,
        requiresOtherSafeguards: assessment.requiresOtherSafeguards,
        semanticEvaluated: assessment.semanticEvaluated,
        optOut: assessment.optOut.detected,
        evidence: assessment.evidence,
        history: assessment.history,
        diagnostics: assessment.diagnostics,
        inputFingerprint: assessment.inputFingerprint,
        model: assessment.model.model,
        promptVersion: assessment.model.promptVersion,
        contractVersion: assessment.model.contractVersion,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    );
  }

  async loadResearchContext(
    researchId: string,
  ): Promise<SemanticResearchContext | null> {
    return this.context?.researchId === researchId ? this.context : null;
  }

  async loadMessages(
    messageIds: readonly string[],
  ): Promise<SemanticSourceMessage[]> {
    return messageIds
      .map((id) => this.messages.get(id))
      .filter((message): message is SemanticSourceMessage => message !== undefined);
  }

  async findAssessment(
    researchId: string,
    companyDomain: string,
  ): Promise<CachedSemanticAssessment | null> {
    return (
      this.assessments.get(`${researchId}\u0000${companyDomain}`) ?? null
    );
  }

  async saveAssessment(assessment: SemanticAssessment): Promise<void> {
    this.seedAssessment(assessment);
  }
}

export class FakeSemanticChat {
  public readonly calls: object[] = [];
  private readonly responder: (payload: object) => unknown;
  public readonly chat: SemanticChat;

  constructor(responder?: (payload: object) => unknown) {
    this.responder =
      responder ?? ((payload) => sameResponse(payload as SemanticPayload));
    this.chat = async (_config, _systemPrompt, userContent) => {
      this.calls.push(userContent);
      const content = this.responder(userContent);
      return {
        choices: [
          {
            message: { content: JSON.stringify(content) },
            finish_reason: 'stop',
          },
        ],
        usage: { prompt_tokens: 100, completion_tokens: 50 },
      } as DeepSeekResponse;
    };
  }
}

type SemanticPayload = {
  priorMessages?: {
    messageRef: string;
    subject: string;
    body: string;
  }[];
};

export function sameResponse(payload: SemanticPayload): {
  messageAssessments: {
    messageRef: string;
    classification: string;
    evidenceQuote: string | null;
    reason: string;
  }[];
} {
  return {
    messageAssessments: (payload.priorMessages ?? []).map((message) => ({
      messageRef: message.messageRef,
      classification: 'SAME_SUBJECT',
      evidenceQuote:
        message.body.split(/[.!?]\s/).sort((left, right) => right.length - left.length)[0]?.slice(0, 80) ??
        null,
      reason: 'Same commercial product.',
    })),
  };
}

export type SemanticTestFixture = {
  readonly historyStore: InMemoryCommunicationHistoryStore;
  readonly indexService: CommunicationHistoryIndexService;
  readonly historyService: CommunicationHistoryService;
  readonly semanticStore: InMemorySemanticStore;
  readonly chat: FakeSemanticChat;
  readonly cipher: FakeSemanticCipher;
  readonly service: CommunicationHistorySemanticService;
  readonly account: ReturnType<typeof testAccount>;
  readonly company: ReturnType<typeof testCompany>;
  readonly context: SemanticResearchContext;
};

export type SeedMessageInput = {
  readonly id: string;
  readonly direction: 'INBOUND' | 'OUTBOUND';
  readonly subject: string;
  readonly body: string;
  readonly threadKey?: string;
  readonly from?: string;
  readonly to?: readonly string[];
  readonly bodyStatus?: string;
  readonly bodyTruncated?: boolean;
};

export async function buildSemanticFixture(
  options: {
    readonly expectedResponder?: (payload: object) => unknown;
    readonly outbound?: readonly SeedMessageInput[];
    readonly inbound?: readonly SeedMessageInput[];
    readonly includeSecondCompany?: boolean;
    readonly offerBody?: string;
  } = {},
): Promise<SemanticTestFixture> {
  const historyStore = new InMemoryCommunicationHistoryStore();
  const account = testAccount('account-1', 'owner@example.test');
  const company = testCompany(0, {
    domain: 'alpha.test',
    companyName: 'Alpha',
    primaryEmail: 'sales@alpha.test',
  });
  const second = testCompany(1, {
    domain: 'beta.test',
    companyName: 'Beta',
    primaryEmail: 'sales@beta.test',
  });
  const companies = options.includeSecondCompany === true ? [company, second] : [company];

  historyStore.seedAccount(account);
  historyStore.seedResearch(testResearch('research-1', companies));

  const context: SemanticResearchContext = {
    researchId: 'research-1',
    productName: 'Thermo Abachi Cladding',
    productDescription:
      'Thermally modified abachi cladding for sauna interiors and premium wall applications.',
    market: 'Lithuania',
    currentOfferSubject: 'Thermo Abachi cladding offer',
    currentOfferBody:
      options.offerBody ??
      'We supply thermally modified abachi tongue-and-groove cladding for sauna and wall applications.',
    companies: companies.map((item) => ({
      domain: item.domain,
      companyName: item.companyName,
      primaryEmail: item.primaryEmail,
      alternativeEmails: item.alternativeEmails,
    })),
    accounts: [
      {
        name: 'Owner Company',
        senderName: 'Owner',
        emailAddress: account.emailAddress,
      },
    ],
  };
  const semanticStore = new InMemorySemanticStore(context);
  const cipher = new FakeSemanticCipher();

  const outbound =
    options.outbound ??
    [
      {
        id: 'out-1',
        direction: 'OUTBOUND' as const,
        subject: 'Thermo Abachi cladding',
        body: 'We offer thermally modified abachi cladding for sauna and wall applications.',
        threadKey: 'thread-1',
        from: account.emailAddress,
        to: [company.primaryEmail],
      },
    ];

  for (const message of outbound) {
    historyStore.seedMessage(
      testMessage({
        id: message.id,
        accountId: account.id,
        threadKey: message.threadKey ?? `thread-${message.id}`,
        direction: 'OUTBOUND',
        from: message.from ?? account.emailAddress,
        to: message.to ?? [company.primaryEmail],
      }),
    );
    semanticStore.seedMessage(sourceMessage(message, cipher, account.emailAddress));
  }

  for (const message of options.inbound ?? []) {
    historyStore.seedMessage(
      testMessage({
        id: message.id,
        accountId: account.id,
        threadKey: message.threadKey ?? `thread-${message.id}`,
        direction: 'INBOUND',
        from: message.from ?? company.primaryEmail,
        to: [account.emailAddress],
      }),
    );
    semanticStore.seedMessage(sourceMessage(message, cipher, company.primaryEmail));
  }

  const indexService = new CommunicationHistoryIndexService(historyStore);
  await indexService.rebuildAll();
  const historyService = new CommunicationHistoryService(
    historyStore,
    indexService,
  );
  const chat = new FakeSemanticChat(options.expectedResponder);
  const service = new CommunicationHistorySemanticService(
    historyService,
    semanticStore,
    chat.chat,
    cipher,
  );

  return {
    historyStore,
    indexService,
    historyService,
    semanticStore,
    chat,
    cipher,
    service,
    account,
    company,
    context,
  };
}

export function sourceMessage(
  input: SeedMessageInput,
  cipher: FakeSemanticCipher,
  fromAddress: string,
): SemanticSourceMessage {
  return {
    id: input.id,
    direction: input.direction,
    subject: input.subject,
    bodyStatus: input.bodyStatus ?? 'PARSED',
    bodyTruncated: input.bodyTruncated ?? false,
    bodyCiphertext: Buffer.from(cipher.encrypt(input.body), 'utf8'),
    fromName: 'Synthetic Sender',
    fromAddress: input.from ?? fromAddress,
    to: (input.to ?? []).map((address) => ({ name: null, address })),
    cc: [],
    sentAt:
      input.direction === 'OUTBOUND'
        ? new Date('2026-11-01T10:00:00.000Z')
        : null,
    receivedAt:
      input.direction === 'INBOUND'
        ? new Date('2026-11-01T11:00:00.000Z')
        : null,
  };
}
