import { ConflictException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';

import {
  duplicateKeys,
  findDuplicateGroups,
} from '../../src/modules/lead-qualification/lead-qualification.decision.js';
import { stage05V2_1StartKey } from '../../src/modules/lead-qualification/lead-qualification.constants.js';
import type { SourceCompany } from '../../src/modules/lead-qualification/lead-qualification.types.js';
import {
  FakeQualifier,
  FakeStore,
  makeService,
  researchRecord,
  sourceCompany,
} from './helpers.js';

function candidate(overrides: Record<string, unknown> = {}) {
  return {
    name: 'Alpha UAB',
    website: 'alpha.lv',
    country: 'Latvia',
    proposedRelevance: 'EXACT_PRODUCT',
    evidenceUrls: ['https://alpha.lv/kontakti'],
    ...overrides,
  };
}

function v2Result(companies: Array<Record<string, unknown>>) {
  return {
    schemaVersion: 2,
    completedThrough: '01-llm-research',
    summary: 'model text',
    companies,
  };
}

function v2Store(companies: Array<Record<string, unknown>> = [candidate()]) {
  return new FakeStore(
    researchRecord([], {
      country: 'Latvia',
      result: v2Result(companies),
    }),
  );
}

function createdRun(store: FakeStore) {
  const runs = [...store.runs.values()];
  expect(runs).toHaveLength(1);
  return runs[0]!.record;
}

describe('SDR-016 V2 launch idempotency and routing', () => {
  it('uses one canonical start key for an automatic and a manual launch', async () => {
    const store = v2Store();
    const service = makeService(store, new FakeQualifier());

    const automatic = await service.start('research-1', {
      trigger: 'AUTO',
      autoStart: false,
    });
    const manual = await service.start('research-1', { autoStart: false });

    expect(manual.id).toBe(automatic.id);
    expect(store.runs.size).toBe(1);
    expect(createdRun(store).startKey).toBe(stage05V2_1StartKey('research-1'));
    expect(createdRun(store).qualificationVersion).toBe('contact-discovery-v2.1');
    expect(createdRun(store).sourceResultSchemaVersion).toBe(2);
  });

  it('returns the same run when the canonical key is supplied explicitly', async () => {
    const store = v2Store();
    const service = makeService(store, new FakeQualifier());

    const first = await service.start('research-1', {
      idempotencyKey: stage05V2_1StartKey('research-1'),
      autoStart: false,
    });
    const second = await service.start('research-1', {
      idempotencyKey: stage05V2_1StartKey('research-1'),
      autoStart: false,
    });

    expect(second.id).toBe(first.id);
    expect(store.runs.size).toBe(1);
  });

  it('does not reuse or overwrite the SDR-016 v2 run', async () => {
    const store = v2Store();
    const old = await store.createRun({
      researchId: 'research-1',
      trigger: 'MANUAL',
      targetCountry: 'Latvia',
      qualificationVersion: 'contact-discovery-v2',
      policyVersion: 'contact-discovery-v2-policy-v1',
      promptVersion: 'unknown-verification-v1',
      inputFingerprint: 'old-fingerprint',
      sourceResultSchemaVersion: 2,
      companyCount: 1,
      startKey: 'stage05:contact-discovery-v2:research-1',
    });
    const service = makeService(store, new FakeQualifier());
    const internalOld = store.runs.get(old.id)!;
    internalOld.record.status = 'COMPLETED';
    internalOld.record.publishedAt = new Date();

    const run = await service.start('research-1', { autoStart: false });

    expect(run.id).not.toBe(old.id);
    expect(store.runs.size).toBe(2);
    expect(store.runs.get(old.id)?.record.qualificationVersion).toBe(
      'contact-discovery-v2',
    );
    expect(store.runs.get(run.id)?.record.qualificationVersion).toBe(
      'contact-discovery-v2.1',
    );
  });

  it('rejects a conflicting idempotency key for a V2 research', async () => {
    const store = v2Store();
    const service = makeService(store, new FakeQualifier());

    await expect(
      service.start('research-1', {
        idempotencyKey: 'a-different-key',
        autoStart: false,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(store.runs.size).toBe(0);
  });

  it('does not create a second run after the canonical run completed', async () => {
    const store = v2Store();
    const service = makeService(store, new FakeQualifier());
    const created = await service.start('research-1', { autoStart: false });
    const completed = await service.execute(created.id);
    expect(completed.status).toBe('COMPLETED');

    const again = await service.start('research-1', { autoStart: false });

    expect(again.id).toBe(created.id);
    expect(store.runs.size).toBe(1);
  });

  it('keeps the legacy manual idempotency behaviour for unversioned results', async () => {
    const store = new FakeStore(researchRecord([sourceCompany()]));
    const service = makeService(store, new FakeQualifier());

    const first = await service.start('research-1', {
      idempotencyKey: 'manual-key',
      autoStart: false,
    });
    const second = await service.start('research-1', {
      idempotencyKey: 'manual-key',
      autoStart: false,
    });

    expect(second.id).toBe(first.id);
    expect(createdRun(store).startKey).toBe('manual-key');
    expect(createdRun(store).sourceResultSchemaVersion).toBe(1);
  });

  it('routes a V2 study to the V2 qualifier and a V1 study to the legacy engine', async () => {
    const v2Qualifier = new FakeQualifier();
    const legacyQualifier = new FakeQualifier();

    const v2 = v2Store();
    const v2Service = makeService(v2, v2Qualifier, legacyQualifier);
    const v2Run = await v2Service.start('research-1', { autoStart: false });
    await v2Service.execute(v2Run.id);

    const v1 = new FakeStore(researchRecord([sourceCompany()]));
    const v1Service = makeService(v1, v2Qualifier, legacyQualifier);
    const v1Run = await v1Service.start('research-1', { autoStart: false });
    await v1Service.execute(v1Run.id);

    expect(v2Qualifier.calls).toBe(1);
    expect(legacyQualifier.calls).toBe(1);
  });

  it('returns the same run when a manual launch is followed by the automatic launch', async () => {
    const store = v2Store();
    const service = makeService(store, new FakeQualifier());

    const manual = await service.start('research-1', { autoStart: false });
    const automatic = await service.start('research-1', {
      trigger: 'AUTO',
      autoStart: false,
    });

    expect(automatic.id).toBe(manual.id);
    expect(store.runs.size).toBe(1);
  });

  it('falls back to the existing run when the unique start key wins the race', async () => {
    class RaceStore extends FakeStore {
      private race = false;
      private hideOnce = false;

      startRace(): void {
        this.race = true;
        this.hideOnce = true;
      }

      override async findRunByStartKey(
        researchId: string,
        startKey: string,
      ): ReturnType<FakeStore['findRunByStartKey']> {
        if (this.hideOnce) {
          this.hideOnce = false;
          return null;
        }
        return super.findRunByStartKey(researchId, startKey);
      }

      override async createRun(
        input: Parameters<FakeStore['createRun']>[0],
      ): ReturnType<FakeStore['createRun']> {
        if (this.race) {
          throw Object.assign(new Error('Unique constraint failed'), {
            code: 'P2002',
          });
        }
        return super.createRun(input);
      }
    }

    const store = new RaceStore(
      researchRecord([], { country: 'Latvia', result: v2Result([candidate()]) }),
    );
    const existing = await store.createRun({
      researchId: 'research-1',
      trigger: 'AUTO',
      targetCountry: 'Latvia',
      qualificationVersion: 'contact-discovery-v2.1',
      policyVersion: 'contact-discovery-v2.1-policy-v1',
      promptVersion: 'unknown-verification-v1',
      inputFingerprint: 'fingerprint',
      sourceResultSchemaVersion: 2,
      companyCount: 1,
      startKey: stage05V2_1StartKey('research-1'),
    });
    existing.status = 'COMPLETED';
    store.startRace();

    const service = makeService(store, new FakeQualifier());
    const result = await service.start('research-1', { autoStart: false });

    expect(result.id).toBe(existing.id);
    expect(store.runs.size).toBe(1);
  });

  it('does not treat domain-less candidates as duplicates of each other', async () => {
    const store = v2Store([
      candidate({ name: 'No Site One', website: null, proposedRelevance: 'UNKNOWN' }),
      candidate({ name: 'No Site Two', website: null, proposedRelevance: 'UNKNOWN' }),
    ]);
    const service = makeService(store, new FakeQualifier());
    const created = await service.start('research-1', { autoStart: false });
    await service.execute(created.id);

    const results = [...(store.results.get(created.id)?.values() ?? [])];
    expect(results).toHaveLength(2);
    expect(results.map((row) => row.decision)).toEqual(['ACCEPTED', 'ACCEPTED']);
    expect(results.map((row) => row.primaryExclusionReason)).toEqual([null, null]);
  });

  it('keeps the duplicate-key guard for companies without a domain', () => {
    const emptyDomain = (overrides: Partial<SourceCompany>): SourceCompany => ({
      ...sourceCompany(overrides),
      domain: '',
      registrableDomain: null,
      vat: null,
      code: null,
      country: null,
    });

    expect(duplicateKeys(emptyDomain({ sourceIndex: 0 }))).toEqual([]);
    expect(
      findDuplicateGroups([
        emptyDomain({ sourceIndex: 0 }),
        emptyDomain({ sourceIndex: 1 }),
      ]),
    ).toEqual([]);
  });
});
