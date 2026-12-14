import { describe, expect, it } from 'vitest';

import type { CommunicationHistorySemanticService } from '../src/modules/communication-history/communication-history.semantic.service.js';
import { CommunicationReplyService } from '../src/modules/communication-history/communication-reply.service.js';
import type { CommunicationReplyStore } from '../src/modules/communication-history/communication-reply.store.js';
import type {
  CommunicationReplyCategory,
  CommunicationReplyView,
  PendingReply,
  ReplyAssessment,
} from '../src/modules/communication-history/communication-reply.types.js';

const EMPTY_VIEW: CommunicationReplyView = {
  summary: {
    total: 0,
    repliedCompanies: 0,
    interested: 0,
    questions: 0,
    negative: 0,
    autoReplies: 0,
    optOuts: 0,
    other: 0,
    pending: 0,
    failed: 0,
  },
  items: [],
};

class FakeReplyStore implements CommunicationReplyStore {
  linked = 0;
  linkError: Error | null = null;
  pending: PendingReply[] = [];
  assessed: Array<{
    id: string;
    category: CommunicationReplyCategory;
    summary: string;
    optOut: boolean;
  }> = [];
  failed: Array<{ id: string; failureCode: string }> = [];
  optOuts: Array<{
    scope: 'EMAIL' | 'DOMAIN';
    value: string;
    sourceMessageId: string;
  }> = [];
  optOutError: Error | null = null;

  async linkNewReplies(): Promise<number> {
    if (this.linkError !== null) throw this.linkError;
    return this.linked;
  }

  async listProcessable(): Promise<PendingReply[]> {
    return this.pending;
  }

  async markAssessed(input: {
    id: string;
    category: CommunicationReplyCategory;
    summary: string;
    optOut: boolean;
  }): Promise<void> {
    this.assessed.push({
      id: input.id,
      category: input.category,
      summary: input.summary,
      optOut: input.optOut,
    });
  }

  async markFailed(input: {
    id: string;
    failureCode: string;
  }): Promise<void> {
    this.failed.push(input);
  }

  async recordOptOut(input: {
    scope: 'EMAIL' | 'DOMAIN';
    value: string;
    sourceMessageId: string;
  }): Promise<boolean> {
    if (this.optOutError !== null) throw this.optOutError;
    this.optOuts.push({
      scope: input.scope,
      value: input.value,
      sourceMessageId: input.sourceMessageId,
    });
    return true;
  }

  async listForResearch(): Promise<CommunicationReplyView> {
    return EMPTY_VIEW;
  }
}

class FakeSemantic {
  result: ReplyAssessment | null = null;

  async assessReply(): Promise<ReplyAssessment> {
    if (this.result === null) throw new Error('missing synthetic reply result');
    return this.result;
  }
}

function serviceWith(store: FakeReplyStore, semantic: FakeSemantic) {
  return new CommunicationReplyService(
    store,
    semantic as unknown as CommunicationHistorySemanticService,
  );
}

const pendingReply: PendingReply = {
  id: 'reply-1',
  messageId: 'message-1',
  researchId: 'research-1',
  sendId: 'send-1',
  companyName: 'Alpha',
  productName: 'Product',
  outboundSubject: 'Initial email',
  replySubject: 'Re: Initial email',
  attemptCount: 0,
  status: 'PENDING',
};

const success = (
  overrides: Partial<ReplyAssessment & { ok: true }> = {},
): ReplyAssessment => ({
  ok: true,
  category: 'INTERESTED',
  summary: 'The company asked for a price offer.',
  optOut: false,
  optOutScope: 'EMAIL',
  fromAddress: 'sales@alpha.test',
  model: 'deepseek-flash',
  promptVersion: 'communication-reply-prompt-v1',
  contractVersion: 'communication-reply-assessment-v1',
  deterministicOptOut: false,
  optOutReasonCodes: [],
  ...overrides,
});

describe('automatic reply processing', () => {
  it('stores a successful category and summary without an opt-out', async () => {
    const store = new FakeReplyStore();
    const semantic = new FakeSemantic();
    store.pending = [pendingReply];
    semantic.result = success();

    await serviceWith(store, semantic).processAccount('account-1');

    expect(store.assessed).toEqual([
      {
        id: 'reply-1',
        category: 'INTERESTED',
        summary: 'The company asked for a price offer.',
        optOut: false,
      },
    ]);
    expect(store.optOuts).toHaveLength(0);
    expect(store.failed).toHaveLength(0);
  });

  it('registers an exact-address opt-out before marking the reply assessed', async () => {
    const store = new FakeReplyStore();
    const semantic = new FakeSemantic();
    store.pending = [pendingReply];
    semantic.result = success({
      category: 'OPT_OUT',
      optOut: true,
      summary: 'The recipient asked not to receive further emails.',
    });

    await serviceWith(store, semantic).processAccount('account-1');

    expect(store.optOuts).toEqual([
      {
        scope: 'EMAIL',
        value: 'sales@alpha.test',
        sourceMessageId: 'message-1',
      },
    ]);
    expect(store.assessed[0]).toMatchObject({
      category: 'OPT_OUT',
      optOut: true,
    });
  });

  it('registers a domain opt-out only when the interpretation returns it', async () => {
    const store = new FakeReplyStore();
    const semantic = new FakeSemantic();
    store.pending = [pendingReply];
    semantic.result = success({
      category: 'OPT_OUT',
      optOut: true,
      optOutScope: 'DOMAIN',
      summary: 'The company asked for all addresses to stop.',
    });

    await serviceWith(store, semantic).processAccount('account-1');

    expect(store.optOuts[0]?.scope).toBe('DOMAIN');
  });

  it('keeps a deterministic opt-out even when the provider fails', async () => {
    const store = new FakeReplyStore();
    const semantic = new FakeSemantic();
    store.pending = [pendingReply];
    semantic.result = {
      ok: false,
      failureCode: 'PROVIDER_ERROR',
      deterministicOptOut: true,
      optOutReasonCodes: ['OPT_OUT_LV'],
      fromAddress: 'sales@alpha.test',
    };

    await serviceWith(store, semantic).processAccount('account-1');

    expect(store.optOuts).toHaveLength(1);
    expect(store.assessed[0]).toMatchObject({
      category: 'OPT_OUT',
      optOut: true,
      summary: 'The recipient asked not to receive further emails.',
    });
    expect(store.failed).toHaveLength(0);
  });

  it('overrides a non-opt-out model category when deterministic opt-out exists', async () => {
    const store = new FakeReplyStore();
    const semantic = new FakeSemantic();
    store.pending = [pendingReply];
    semantic.result = success({
      category: 'NEGATIVE',
      summary: 'The company is not interested.',
      deterministicOptOut: true,
      optOut: true,
      optOutReasonCodes: ['OPT_OUT_LV'],
    });

    await serviceWith(store, semantic).processAccount('account-1');

    expect(store.assessed[0]).toMatchObject({
      category: 'OPT_OUT',
      summary: 'The recipient asked not to receive further emails.',
    });
  });

  it('marks a non-opt-out failure for bounded retry', async () => {
    const store = new FakeReplyStore();
    const semantic = new FakeSemantic();
    store.pending = [pendingReply];
    semantic.result = {
      ok: false,
      failureCode: 'INVALID_SCHEMA',
      deterministicOptOut: false,
      optOutReasonCodes: [],
      fromAddress: 'sales@alpha.test',
    };

    await serviceWith(store, semantic).processAccount('account-1');

    expect(store.failed).toMatchObject([
      { id: 'reply-1', failureCode: 'INVALID_SCHEMA' },
    ]);
    expect(store.assessed).toHaveLength(0);
  });

  it('does not process anything when linking the account fails', async () => {
    const store = new FakeReplyStore();
    const semantic = new FakeSemantic();
    store.linkError = new Error('database unavailable');
    store.pending = [pendingReply];

    await serviceWith(store, semantic).processAccount('account-1');

    expect(store.assessed).toHaveLength(0);
    expect(store.failed).toHaveLength(0);
  });
});
