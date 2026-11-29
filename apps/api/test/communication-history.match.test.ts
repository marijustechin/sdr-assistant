import { describe, expect, it } from 'vitest';

import { CommunicationHistoryIndexService } from '../src/modules/communication-history/communication-history.index.service.js';
import { CommunicationHistoryService } from '../src/modules/communication-history/communication-history.service.js';
import type { CommunicationHistoryMessage } from '../src/modules/communication-history/communication-history.types.js';
import {
  InMemoryCommunicationHistoryStore,
  testAccount,
  testCompany,
  testMessage,
  testResearch,
} from './communication-history.test-helpers.js';

async function fixture(input: {
  companies: Parameters<typeof testResearch>[1];
  messages: Parameters<InMemoryCommunicationHistoryStore['seedMessage']>[0][];
  researchId?: string;
}) {
  const store = new InMemoryCommunicationHistoryStore();
  const account = testAccount();
  store.seedAccount(account);
  for (const message of input.messages) store.seedMessage(message);

  const researchId = input.researchId ?? 'research-1';
  store.seedResearch(testResearch(researchId, input.companies));

  const index = new CommunicationHistoryIndexService(store);
  const service = new CommunicationHistoryService(store, index);

  return { store, account, index, service, researchId };
}

describe('deterministic previous-contact matching', () => {
  it('uses exact primary/alternative, non-public domain and exact public-provider matches', async () => {
    const alpha = testCompany(0, {
      domain: 'alpha.test',
      primaryEmail: 'Sales@Alpha.Test',
      alternativeEmails: ['hello@alpha-alt.test'],
    });
    const beta = testCompany(1, {
      domain: 'beta.test',
      primaryEmail: 'info@beta.test',
    });
    const publicCompany = testCompany(2, {
      domain: 'public-company.test',
      primaryEmail: 'public-company@gmail.com',
    });
    const gmailCompany = testCompany(3, {
      domain: 'gmailco.test',
      primaryEmail: 'gmailco@gmail.com',
    });
    const account = testAccount();

    const { service, researchId } = await fixture({
      companies: [alpha, beta, publicCompany, gmailCompany],
      messages: [
        testMessage({
          id: 'out-primary',
          threadKey: 't-primary',
          direction: 'OUTBOUND',
          from: account.emailAddress,
          to: ['sales@alpha.test'],
        }),
        testMessage({
          id: 'out-alt',
          threadKey: 't-alt',
          direction: 'OUTBOUND',
          from: account.emailAddress,
          to: ['hello@alpha-alt.test'],
        }),
        testMessage({
          id: 'out-domain',
          threadKey: 't-domain',
          direction: 'OUTBOUND',
          from: account.emailAddress,
          to: ['unknown@alpha.test'],
        }),
        testMessage({
          id: 'out-public-unknown',
          threadKey: 't-public-unknown',
          direction: 'OUTBOUND',
          from: account.emailAddress,
          to: ['random@gmail.com'],
        }),
        testMessage({
          id: 'out-public-exact',
          threadKey: 't-public-exact',
          direction: 'OUTBOUND',
          from: account.emailAddress,
          to: ['public-company@gmail.com'],
        }),
        testMessage({
          id: 'in-domain',
          threadKey: 't-domain',
          direction: 'INBOUND',
          from: 'unknown@alpha.test',
        }),
        testMessage({
          id: 'in-public-unknown',
          threadKey: 't-public-unknown',
          direction: 'INBOUND',
          from: 'random@gmail.com',
        }),
        testMessage({
          id: 'in-public-exact',
          threadKey: 't-public-exact',
          direction: 'INBOUND',
          from: 'public-company@gmail.com',
        }),
      ],
    });

    const contract = await service.getPreviousContactForResearch(researchId);

    expect(contract.identifiedOutboundCompanyCount).toBe(2);
    expect(contract.associatedInboundCompanyCount).toBe(2);
    expect(contract.unambiguousAssociatedInboundCompanyCount).toBe(2);
    expect(contract.noIdentifiedContactCompanyCount).toBe(2);

    const alphaCompany = contract.companies.find(
      (company) => company.company.domain === 'alpha.test',
    );
    expect(alphaCompany?.previousOutbound.messages).toHaveLength(3);
    expect(alphaCompany?.associatedInbound.messages).toHaveLength(1);
    expect(
      alphaCompany?.previousOutbound.messages.map((message) => message.evidence),
    ).toEqual(
      expect.arrayContaining([
        'OUTBOUND_EXACT_PRIMARY',
        'OUTBOUND_EXACT_ALTERNATIVE',
        'OUTBOUND_COMPANY_DOMAIN',
      ]),
    );
    expect(
      alphaCompany?.associatedInbound.messages[0]?.evidence,
    ).toBe('INBOUND_COMPANY_DOMAIN');

    const publicResult = contract.companies.find(
      (company) => company.company.domain === 'public-company.test',
    );
    expect(publicResult?.previousOutbound.messages[0]?.evidence).toBe(
      'OUTBOUND_EXACT_PRIMARY',
    );
    expect(publicResult?.associatedInbound.messages[0]?.evidence).toBe(
      'INBOUND_EXACT_PRIMARY',
    );

    const gmailResult = contract.companies.find(
      (company) => company.company.domain === 'gmailco.test',
    );
    expect(gmailResult?.noIdentifiedContact).toBe(true);
    expect(gmailResult?.previousOutbound.identified).toBe(false);

    expect(contract.coverage).toMatchObject({
      messageCount: 8,
      rawInboundCount: 3,
      associatedRawInboundCount: 2,
      unresolvedRawInboundCount: 1,
      commercialResponseClassification: 'NOT_CLASSIFIED',
      commercialResponseCount: null,
      absenceIsNotProof: true,
    });
    expect(contract.absenceIsNotProof).toBe(true);
    expect(contract.ambiguousAssociationCount).toBe(0);
  });

  it('uses a single-company thread only as fallback and never asserts employment', async () => {
    const gamma = testCompany(0, {
      domain: 'gamma.test',
      primaryEmail: 'sales@gamma.test',
    });
    const delta = testCompany(1, {
      domain: 'delta.test',
      primaryEmail: 'sales@delta.test',
    });
    const account = testAccount();

    const { service, researchId } = await fixture({
      companies: [gamma, delta],
      messages: [
        testMessage({
          id: 'out-gamma',
          threadKey: 't-gamma',
          direction: 'OUTBOUND',
          from: account.emailAddress,
          to: ['sales@gamma.test'],
        }),
        testMessage({
          id: 'in-gamma-other-address',
          threadKey: 't-gamma',
          direction: 'INBOUND',
          from: 'person@gamma-personal.test',
        }),
      ],
    });

    const contract = await service.getPreviousContactForResearch(researchId);
    const result = contract.companies.find(
      (company) => company.company.domain === 'gamma.test',
    );

    expect(result?.previousOutbound.identified).toBe(true);
    expect(result?.associatedInbound.identified).toBe(true);
    expect(result?.associatedInbound.messages[0]).toMatchObject({
      evidence: 'THREAD_FALLBACK',
      via: 'THREAD',
      affiliationInferred: false,
      threadAmbiguous: false,
    });
    expect(result?.associatedInbound.classification).toBe(
      'ASSOCIATED_RAW_INBOUND',
    );
    expect(result?.associatedInbound.affiliationInferred).toBe(false);
    expect(result?.ambiguous).toBe(false);
    expect(contract.associatedInboundCompanyCount).toBe(1);
    expect(contract.unambiguousAssociatedInboundCompanyCount).toBe(1);
    expect(contract.ambiguousAssociationCount).toBe(0);
  });

  it('preserves a multi-company thread as ambiguous while direct senders still resolve', async () => {
    const alpha = testCompany(0, {
      domain: 'alpha.test',
      primaryEmail: 'sales@alpha.test',
    });
    const beta = testCompany(1, {
      domain: 'beta.test',
      primaryEmail: 'sales@beta.test',
    });
    const account = testAccount();

    const { service, researchId } = await fixture({
      companies: [alpha, beta],
      messages: [
        testMessage({
          id: 'out-alpha',
          threadKey: 't-shared',
          direction: 'OUTBOUND',
          from: account.emailAddress,
          to: ['sales@alpha.test'],
        }),
        testMessage({
          id: 'out-beta',
          threadKey: 't-shared',
          direction: 'OUTBOUND',
          from: account.emailAddress,
          to: ['sales@beta.test'],
        }),
        testMessage({
          id: 'in-alpha',
          threadKey: 't-shared',
          direction: 'INBOUND',
          from: 'sales@alpha.test',
        }),
        testMessage({
          id: 'in-beta',
          threadKey: 't-shared',
          direction: 'INBOUND',
          from: 'sales@beta.test',
        }),
        testMessage({
          id: 'in-unknown',
          threadKey: 't-shared',
          direction: 'INBOUND',
          from: 'unknown@elsewhere.test',
        }),
      ],
    });

    const contract = await service.getPreviousContactForResearch(researchId);
    const alphaCompany = contract.companies.find(
      (company) => company.company.domain === 'alpha.test',
    );
    const betaCompany = contract.companies.find(
      (company) => company.company.domain === 'beta.test',
    );

    expect(alphaCompany?.associatedInbound.messages[0]).toMatchObject({
      messageId: 'in-alpha',
      via: 'DIRECT',
      threadAmbiguous: true,
      affiliationInferred: false,
    });
    expect(betaCompany?.associatedInbound.messages[0]).toMatchObject({
      messageId: 'in-beta',
      via: 'DIRECT',
      threadAmbiguous: true,
    });
    expect(contract.ambiguousAssociations).toHaveLength(1);
    expect(contract.ambiguousAssociations[0]?.kind).toBe(
      'MULTI_COMPANY_THREAD',
    );
    expect(contract.ambiguousAssociations[0]?.companies).toEqual([
      'alpha.test',
      'beta.test',
    ]);
    expect(contract.ambiguousMessageCount).toBe(3);
    expect(contract.ambiguousThreadCount).toBe(1);
    expect(contract.ambiguousCompanyCount).toBe(2);
    expect(contract.associatedInboundCompanyCount).toBe(2);
    expect(contract.unambiguousAssociatedInboundCompanyCount).toBe(0);
    expect(alphaCompany?.ambiguous).toBe(true);
    expect(betaCompany?.ambiguous).toBe(true);
    expect(alphaCompany?.previousOutbound.threads[0]?.ambiguous).toBe(true);

    expect(contract.coverage).toMatchObject({
      rawInboundCount: 3,
      associatedRawInboundCount: 2,
      unresolvedRawInboundCount: 1,
      ambiguousInboundCount: 3,
    });
  });

  it('prefers a direct sender over a different thread company and records the conflict', async () => {
    const alpha = testCompany(0, {
      domain: 'alpha.test',
      primaryEmail: 'sales@alpha.test',
    });
    const beta = testCompany(1, {
      domain: 'beta.test',
      primaryEmail: 'sales@beta.test',
    });
    const account = testAccount();

    const { service, researchId } = await fixture({
      companies: [alpha, beta],
      messages: [
        testMessage({
          id: 'out-alpha',
          threadKey: 't-conflict',
          direction: 'OUTBOUND',
          from: account.emailAddress,
          to: ['sales@alpha.test'],
        }),
        testMessage({
          id: 'in-beta',
          threadKey: 't-conflict',
          direction: 'INBOUND',
          from: 'sales@beta.test',
        }),
      ],
    });

    const contract = await service.getPreviousContactForResearch(researchId);
    const alphaCompany = contract.companies.find(
      (company) => company.company.domain === 'alpha.test',
    );
    const betaCompany = contract.companies.find(
      (company) => company.company.domain === 'beta.test',
    );

    expect(alphaCompany?.associatedInbound.identified).toBe(false);
    expect(betaCompany?.associatedInbound.identified).toBe(true);
    expect(
      betaCompany?.associatedInbound.messages[0]?.evidence,
    ).toBe('INBOUND_EXACT_PRIMARY');
    expect(contract.ambiguousAssociations.some(
      (association) => association.kind === 'DIRECT_THREAD_CONFLICT',
    )).toBe(true);
    expect(contract.ambiguousCompanyCount).toBe(2);
    expect(contract.associatedInboundCompanyCount).toBe(1);
    expect(contract.unambiguousAssociatedInboundCompanyCount).toBe(0);
  });

  it('reuses the same index across researches and rebuilds a missing account slice', async () => {
    const alpha = testCompany(0, {
      domain: 'alpha.test',
      primaryEmail: 'sales@alpha.test',
    });
    const beta = testCompany(1, {
      domain: 'beta.test',
      primaryEmail: 'sales@beta.test',
    });
    const account = testAccount();
    const store = new InMemoryCommunicationHistoryStore();
    store.seedAccount(account);
    store.seedMessage(
      testMessage({
        id: 'out-alpha',
        threadKey: 't-alpha',
        direction: 'OUTBOUND',
        from: account.emailAddress,
        to: ['sales@alpha.test'],
      }),
    );
    store.seedMessage(
      testMessage({
        id: 'in-alpha',
        threadKey: 't-alpha',
        direction: 'INBOUND',
        from: 'reply@alpha.test',
      }),
    );
    store.seedResearch(testResearch('research-a', [alpha, beta]));
    store.seedResearch(testResearch('research-b', [alpha]));

    const index = new CommunicationHistoryIndexService(store);
    const service = new CommunicationHistoryService(store, index);

    // Deliberately no rebuild: the query must fill an empty account index.
    const researchA = await service.getPreviousContactForResearch('research-a');
    const researchB = await service.getPreviousContactForResearch('research-b');
    expect(researchA.identifiedOutboundCompanyCount).toBe(1);
    expect(researchA.noIdentifiedContactCompanyCount).toBe(1);
    expect(researchB.identifiedOutboundCompanyCount).toBe(1);
    expect(researchB.noIdentifiedContactCompanyCount).toBe(0);
    expect(store.rows).toHaveLength(2);
    expect(store.rows.every((row) => row.emailAccountId === 'account-1')).toBe(
      true,
    );
  });

  it('reproduces the 21/5/50 aggregate shape with synthetic companies', async () => {
    const companies = Array.from({ length: 71 }, (_, index) => testCompany(index));
    const account = testAccount();
    const messages: CommunicationHistoryMessage[] = [];

    for (let index = 0; index < 21; index += 1) {
      messages.push(
        testMessage({
          id: `out-${index}`,
          threadKey: `out-thread-${index}`,
          direction: 'OUTBOUND',
          from: account.emailAddress,
          to: [`sales@company-${index}.test`],
        }),
      );
    }

    for (let index = 0; index < 5; index += 1) {
      messages.push(
        testMessage({
          id: `in-${index}`,
          threadKey: `in-thread-${index}`,
          direction: 'INBOUND',
          from: `sales@company-${index}.test`,
        }),
      );
    }

    const { service, researchId } = await fixture({
      companies,
      messages,
    });
    const contract = await service.getPreviousContactForResearch(researchId);

    expect(contract.identifiedOutboundCompanyCount).toBe(21);
    expect(contract.associatedInboundCompanyCount).toBe(5);
    expect(contract.unambiguousAssociatedInboundCompanyCount).toBe(5);
    expect(contract.noIdentifiedContactCompanyCount).toBe(50);
    expect(contract.coverage.rawInboundCount).toBe(5);
    expect(contract.coverage.associatedRawInboundCount).toBe(5);
    expect(contract.coverage.unresolvedRawInboundCount).toBe(0);
    expect(contract.coverage.commercialResponseCount).toBeNull();
    expect(contract.coverage.commercialResponseClassification).toBe(
      'NOT_CLASSIFIED',
    );
    expect(contract.absenceIsNotProof).toBe(true);
  });

  it('rejects an unknown research rather than returning a false-empty result', async () => {
    const store = new InMemoryCommunicationHistoryStore();
    const index = new CommunicationHistoryIndexService(store);
    const service = new CommunicationHistoryService(store, index);

    await expect(
      service.getPreviousContactForResearch('missing-research'),
    ).rejects.toThrow('Research missing-research not found');
  });
});
