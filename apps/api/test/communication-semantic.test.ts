import { describe, expect, it } from 'vitest';

import { NotFoundException } from '@nestjs/common';
import {
  buildSemanticFixture,
  sourceMessage,
  type SemanticTestFixture,
} from './communication-semantic.test-helpers.js';
import { testMessage } from './communication-history.test-helpers.js';

type Payload = {
  priorMessages: { messageRef: string; subject: string; body: string }[];
};

function responseFor(
  payload: Payload,
  classifications: readonly string[],
): object {
  return {
    messageAssessments: payload.priorMessages.map((message, index) => ({
      messageRef: message.messageRef,
      classification: classifications[index],
      evidenceQuote:
        classifications[index] === 'UNCERTAIN'
          ? null
          : message.body.slice(0, 80),
      reason: 'Synthetic test classification.',
    })),
  };
}

function defaultAssess(fixture: SemanticTestFixture) {
  return fixture.service.assessPreviousContact({
    researchId: 'research-1',
    companyDomain: 'alpha.test',
  });
}

describe('semantic previous-contact service', () => {
  it('does not call the provider until assessment is requested', async () => {
    const fixture = await buildSemanticFixture();
    expect(fixture.chat.calls).toHaveLength(0);
    await defaultAssess(fixture);
    expect(fixture.chat.calls).toHaveLength(1);
  });

  it('derives SAME and produces a skip recommendation with versioned evidence', async () => {
    const fixture = await buildSemanticFixture();
    const result = await defaultAssess(fixture);

    expect(result.decision).toBe('SAME_SUBJECT');
    expect(result.skipRecommendation).toBe(true);
    expect(result.requiresOtherSafeguards).toBe(false);
    expect(result.semanticEvaluated).toBe(true);
    expect(result.cached).toBe(false);
    expect(result.optOut.detected).toBe(false);
    expect(result.history.complete).toBe(true);
    expect(result.evidence).toHaveLength(1);
    expect(result.model).toMatchObject({
      provider: 'deepseek',
      model: 'deepseek-flash',
      promptVersion: 'previous-contact-semantic-v1',
      contractVersion: 'message-assessments-v1',
    });
    expect(result.inputFingerprint).toMatch(/^[a-f0-9]{64}$/);
  });

  it('derives SAME when one message is UNCERTAIN and another is SAME', async () => {
    const fixture = await buildSemanticFixture({
      outbound: [
        {
          id: 'out-1',
          direction: 'OUTBOUND',
          subject: 'General offer',
          body: 'Please send your catalogue.',
          threadKey: 'thread-1',
          to: ['sales@alpha.test'],
        },
        {
          id: 'out-2',
          direction: 'OUTBOUND',
          subject: 'Thermo Abachi cladding',
          body: 'We offer thermally modified abachi cladding for sauna walls.',
          threadKey: 'thread-2',
          to: ['sales@alpha.test'],
        },
      ],
      expectedResponder: (payload) =>
        responseFor(payload as Payload, ['UNCERTAIN', 'SAME_SUBJECT']),
    });

    const result = await defaultAssess(fixture);
    expect(result.decision).toBe('SAME_SUBJECT');
    expect(result.skipRecommendation).toBe(true);
    expect(result.evidence.map((item) => item.classification)).toEqual([
      'UNCERTAIN',
      'SAME_SUBJECT',
    ]);
  });

  it('does not treat DIFFERENT as unconditional authorization', async () => {
    const fixture = await buildSemanticFixture({
      expectedResponder: (payload) =>
        responseFor(payload as Payload, ['DIFFERENT_SUBJECT']),
    });
    const result = await defaultAssess(fixture);

    expect(result.decision).toBe('DIFFERENT_SUBJECT');
    expect(result.skipRecommendation).toBe(false);
    expect(result.requiresOtherSafeguards).toBe(true);
  });

  it('skips SIMILAR and UNCERTAIN results', async () => {
    const similar = await buildSemanticFixture({
      expectedResponder: (payload) =>
        responseFor(payload as Payload, ['SIMILAR_SUBJECT']),
    });
    const similarResult = await defaultAssess(similar);
    expect(similarResult.decision).toBe('SIMILAR_SUBJECT');
    expect(similarResult.skipRecommendation).toBe(true);
    expect(similarResult.requiresOtherSafeguards).toBe(false);

    const uncertain = await buildSemanticFixture({
      expectedResponder: (payload) =>
        responseFor(payload as Payload, ['UNCERTAIN']),
    });
    const uncertainResult = await defaultAssess(uncertain);
    expect(uncertainResult.decision).toBe('UNCERTAIN');
    expect(uncertainResult.skipRecommendation).toBe(true);
    expect(uncertainResult.requiresOtherSafeguards).toBe(false);
  });

  it('returns NO_EVIDENCE without a provider call and without authorization', async () => {
    const fixture = await buildSemanticFixture({
      includeSecondCompany: true,
      outbound: [],
    });
    const result = await fixture.service.assessPreviousContact({
      researchId: 'research-1',
      companyDomain: 'beta.test',
    });

    expect(result.decision).toBe('NO_EVIDENCE');
    expect(result.skipRecommendation).toBe(false);
    expect(result.requiresOtherSafeguards).toBe(true);
    expect(result.semanticEvaluated).toBe(false);
    expect(fixture.chat.calls).toHaveLength(0);
    expect(fixture.semanticStore.assessments.size).toBe(0);
  });

  it('opts out deterministically and never calls the classifier', async () => {
    const fixture = await buildSemanticFixture({
      inbound: [
        {
          id: 'in-1',
          direction: 'INBOUND',
          subject: 'Re: Thermo Abachi',
          body: 'Please unsubscribe me from future messages.',
          threadKey: 'thread-1',
          from: 'sales@alpha.test',
        },
      ],
      expectedResponder: (payload) =>
        responseFor(payload as Payload, ['DIFFERENT_SUBJECT']),
    });

    const result = await defaultAssess(fixture);
    expect(result.decision).toBe('UNCERTAIN');
    expect(result.skipRecommendation).toBe(true);
    expect(result.optOut).toMatchObject({
      detected: true,
      checkComplete: true,
    });
    expect(result.optOut.messageIds).toContain('in-1');
    expect(result.semanticEvaluated).toBe(false);
    expect(fixture.chat.calls).toHaveLength(0);
  });

  it('fails closed when an inbound opt-out body cannot be checked', async () => {
    const fixture = await buildSemanticFixture({
      inbound: [
        {
          id: 'in-1',
          direction: 'INBOUND',
          subject: 'Re: Thermo Abachi',
          body: 'Please unsubscribe me.',
          bodyStatus: 'UNAVAILABLE',
          threadKey: 'thread-1',
          from: 'sales@alpha.test',
        },
      ],
    });

    const result = await defaultAssess(fixture);
    expect(result.decision).toBe('INVALID');
    expect(result.skipRecommendation).toBe(true);
    expect(result.optOut.checkComplete).toBe(false);
    expect(result.diagnostics[0]?.code).toBe('OPT_OUT_CHECK_INCOMPLETE');
    expect(fixture.chat.calls).toHaveLength(0);
  });

  it('fails closed when a relevant outbound body is unavailable or truncated', async () => {
    const unavailable = await buildSemanticFixture({
      outbound: [
        {
          id: 'out-1',
          direction: 'OUTBOUND',
          subject: 'Thermo Abachi',
          body: 'We offer thermally modified abachi cladding.',
          bodyStatus: 'UNAVAILABLE',
        },
      ],
    });
    const first = await defaultAssess(unavailable);
    expect(first.decision).toBe('INVALID');
    expect(first.skipRecommendation).toBe(true);
    expect(unavailable.chat.calls).toHaveLength(0);

    const truncated = await buildSemanticFixture({
      outbound: [
        {
          id: 'out-1',
          direction: 'OUTBOUND',
          subject: 'Thermo Abachi',
          body: 'Thermo Abachi cladding '.repeat(400),
        },
      ],
    });
    const second = await defaultAssess(truncated);
    expect(second.decision).toBe('INVALID');
    expect(second.skipRecommendation).toBe(true);
    expect(second.history.truncated).toBe(true);
    expect(truncated.chat.calls).toHaveLength(0);
  });

  it('fails closed on provider, schema and evidence-contract failures', async () => {
    const provider = await buildSemanticFixture({
      expectedResponder: () => {
        throw new Error('synthetic provider failure');
      },
    });
    const providerResult = await defaultAssess(provider);
    expect(providerResult.decision).toBe('INVALID');
    expect(providerResult.skipRecommendation).toBe(true);
    expect(providerResult.diagnostics[0]?.code).toBe('PROVIDER_ERROR');

    const schema = await buildSemanticFixture({
      expectedResponder: () => ({ messageAssessments: [] }),
    });
    expect((await defaultAssess(schema)).decision).toBe('INVALID');

    const subjectOnly = await buildSemanticFixture({
      expectedResponder: (payload) => {
        const data = payload as Payload;
        return {
          messageAssessments: [
            {
              messageRef: data.priorMessages[0]?.messageRef,
              classification: 'SAME_SUBJECT',
              evidenceQuote: data.priorMessages[0]?.subject,
              reason: 'Subject-only.',
            },
          ],
        };
      },
    });
    const subjectOnlyResult = await defaultAssess(subjectOnly);
    expect(subjectOnlyResult.decision).toBe('INVALID');
    expect(subjectOnlyResult.diagnostics[0]?.code).toBe('EVIDENCE_NOT_IN_BODY');
  });

  it('reuses a cached result when inputs are unchanged', async () => {
    const fixture = await buildSemanticFixture();
    const first = await defaultAssess(fixture);
    const second = await defaultAssess(fixture);

    expect(first.cached).toBe(false);
    expect(second.cached).toBe(true);
    expect(second.decision).toBe('SAME_SUBJECT');
    expect(second.inputFingerprint).toBe(first.inputFingerprint);
    expect(fixture.chat.calls).toHaveLength(1);
    expect(fixture.semanticStore.assessments.size).toBe(1);
  });

  it('invalidates the cache when a relevant message changes', async () => {
    const fixture = await buildSemanticFixture();
    await defaultAssess(fixture);
    expect(fixture.chat.calls).toHaveLength(1);

    fixture.historyStore.seedMessage(
      testMessage({
        id: 'out-2',
        threadKey: 'thread-2',
        direction: 'OUTBOUND',
        from: fixture.account.emailAddress,
        to: ['sales@alpha.test'],
      }),
    );
    fixture.semanticStore.seedMessage(
      sourceMessage(
        {
          id: 'out-2',
          direction: 'OUTBOUND',
          subject: 'Thermo Abachi follow-up',
          body: 'We also offer abachi cladding for wall projects.',
          threadKey: 'thread-2',
          to: ['sales@alpha.test'],
        },
        fixture.cipher,
        fixture.account.emailAddress,
      ),
    );
    await fixture.indexService.rebuildAll();

    const result = await defaultAssess(fixture);
    expect(result.cached).toBe(false);
    expect(fixture.chat.calls).toHaveLength(2);
    expect(result.history.messageCount).toBe(2);
  });

  it('invalidates the cache when the current offer changes', async () => {
    const fixture = await buildSemanticFixture();
    await defaultAssess(fixture);
    expect(fixture.chat.calls).toHaveLength(1);

    fixture.semanticStore.setContext({
      ...fixture.context,
      currentOfferBody:
        'We now offer a different cladding range with new profiles and pricing.',
    });

    const result = await defaultAssess(fixture);
    expect(result.cached).toBe(false);
    expect(fixture.chat.calls).toHaveLength(2);
  });

  it('does not reuse an INVALID result', async () => {
    const fixture = await buildSemanticFixture({
      expectedResponder: () => {
        throw new Error('synthetic provider failure');
      },
    });
    await defaultAssess(fixture);
    await defaultAssess(fixture);
    expect(fixture.chat.calls).toHaveLength(2);
    expect(fixture.semanticStore.assessments.size).toBe(0);
  });

  it('caches DIFFERENT but an existing opt-out overrides it', async () => {
    const fixture = await buildSemanticFixture({
      expectedResponder: (payload) =>
        responseFor(payload as Payload, ['DIFFERENT_SUBJECT']),
    });
    const first = await defaultAssess(fixture);
    expect(first.decision).toBe('DIFFERENT_SUBJECT');
    expect(first.skipRecommendation).toBe(false);

    fixture.historyStore.seedMessage(
      testMessage({
        id: 'in-1',
        threadKey: 'thread-1',
        direction: 'INBOUND',
        from: 'sales@alpha.test',
        to: [fixture.account.emailAddress],
      }),
    );
    fixture.semanticStore.seedMessage(
      sourceMessage(
        {
          id: 'in-1',
          direction: 'INBOUND',
          subject: 'Re: Thermo Abachi',
          body: 'Please remove me from your mailing list.',
          threadKey: 'thread-1',
          from: 'sales@alpha.test',
        },
        fixture.cipher,
        'sales@alpha.test',
      ),
    );
    await fixture.indexService.rebuildAll();

    const second = await defaultAssess(fixture);
    expect(second.decision).toBe('UNCERTAIN');
    expect(second.skipRecommendation).toBe(true);
    expect(second.optOut.detected).toBe(true);
    expect(fixture.chat.calls).toHaveLength(1);
  });

  it('sanitizes known identities, contact details and signatures before the provider call', async () => {
    const body = [
      'Sveiki,',
      '',
      'Tiekiame Thermo Abachi dailylentes pirtims ir apdailai.',
      '',
      'Pagarbiai,',
      'UAB „Alpha“',
      'sales@alpha.test',
      '+370 600 00000',
      'www.alpha.lt',
      'Owner Company',
      '',
      '-------- Originalus laiškas --------',
      'Tema: Thermo Abachi',
      'Siuntėjas: sales@alpha.test',
    ].join('\n');
    const fixture = await buildSemanticFixture({
      outbound: [
        {
          id: 'out-1',
          direction: 'OUTBOUND',
          subject: 'Alpha Thermo Abachi offer',
          body,
          threadKey: 'thread-1',
          to: ['sales@alpha.test'],
        },
      ],
    });

    const result = await defaultAssess(fixture);
    expect(result.decision).toBe('SAME_SUBJECT');
    const serialized = JSON.stringify(fixture.chat.calls[0]);
    expect(serialized).toContain('Thermo Abachi');
    expect(serialized).not.toContain('Alpha');
    expect(serialized).not.toContain('sales@alpha.test');
    expect(serialized).not.toContain('+370');
    expect(serialized).not.toContain('www.alpha');
    expect(serialized).not.toContain('UAB');
    expect(serialized).not.toContain('Owner Company');
  });

  it('rejects PII in model evidence or reasons', async () => {
    const fixture = await buildSemanticFixture({
      expectedResponder: (payload) => {
        const data = payload as Payload;
        return {
          messageAssessments: [
            {
              messageRef: data.priorMessages[0]?.messageRef,
              classification: 'SAME_SUBJECT',
              evidenceQuote: 'sales@alpha.test',
              reason: 'Contact sales@alpha.test.',
            },
          ],
        };
      },
    });

    const result = await defaultAssess(fixture);
    expect(result.decision).toBe('INVALID');
    expect(result.skipRecommendation).toBe(true);
    expect(result.diagnostics[0]?.code).toBe('PRIVACY_FAILURE');
  });

  it('invalidates the cache when the current product context changes', async () => {
    const fixture = await buildSemanticFixture();
    await defaultAssess(fixture);
    expect(fixture.chat.calls).toHaveLength(1);

    fixture.semanticStore.setContext({
      ...fixture.context,
      productName: 'Different Thermally Modified Cladding',
      productDescription: 'A different product description.',
    });

    const result = await defaultAssess(fixture);
    expect(result.cached).toBe(false);
    expect(fixture.chat.calls).toHaveLength(2);
  });

  it('rejects an unknown company', async () => {
    const fixture = await buildSemanticFixture();
    await expect(
      fixture.service.assessPreviousContact({
        researchId: 'research-1',
        companyDomain: 'missing.test',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
