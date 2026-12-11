import 'reflect-metadata';

import { BadRequestException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  writeJsonFile: vi.fn(async () => undefined),
  resolveFileName: vi.fn((name: string) => `/tmp/${name}.json`),
  executeResearch: vi.fn(),
}));

vi.mock('../src/modules/research/lib.js', () => ({
  writeJsonFile: mocks.writeJsonFile,
  resolveFileName: mocks.resolveFileName,
  timestampForFileName: () => '12-09-12-00-00',
}));

vi.mock(
  '../src/modules/research/stages/01-llm-research/research.execute.js',
  () => ({ executeResearch: mocks.executeResearch }),
);

import { ResearchService } from '../src/modules/research/research.service.js';

type ResearchUpdateArgs = {
  where: { id: string };
  data: Record<string, unknown>;
};

function fakePrisma() {
  return {
    product: {
      findUnique: vi.fn(),
    },
    research: {
      create: vi.fn(),
      update: vi.fn(async (_args: ResearchUpdateArgs) => ({})),
      updateMany: vi.fn(async () => ({ count: 0 })),
      findUnique: vi.fn(),
      findMany: vi.fn(async () => []),
    },
  };
}

function sseResponse(events: readonly unknown[]): Response {
  const body = events
    .map((event) => `data: ${JSON.stringify(event)}\n\n`)
    .join('');

  return new Response(body, {
    status: 200,
    headers: { 'content-type': 'text/event-stream' },
  });
}

const COMPLETED_RESPONSE = {
  id: 'resp_test',
  status: 'completed',
  model: 'gpt-6.2-sol',
  created_at: 1_700_000_000,
  completed_at: 1_700_000_002,
  output: [
    {
      type: 'message',
      content: [
        {
          type: 'output_text',
          text: [
            '## EXACT_PRODUCT',
            '',
            '| Company | Website | Country | Evidence URLs |',
            '|---|---|---|---|',
            '| Test UAB | `test.lt` | Lithuania | [Source](https://test.lt/product) |',
          ].join('\n'),
        },
      ],
    },
  ],
  usage: { input_tokens: 10, output_tokens: 5 },
  tool_usage: { web_search: { num_requests: 1 } },
};

const COMPLETED_EVENTS = [
  { type: 'response.created', response: { id: 'resp_test' } },
  { type: 'response.web_search_call.completed' },
  { type: 'response.completed', response: COMPLETED_RESPONSE },
];

const DTO = {
  name: 'Thermo Abachi Cladding',
  description: 'Thermally modified cladding.',
  country: 'Lithuania',
  commercialContext: 'Sell to distributors.',
  productId: 'p-1',
};

const stageAutomation = {
  afterResearchCompleted: vi.fn(async () => undefined),
};

function createService(prisma: ReturnType<typeof fakePrisma>) {
  return new ResearchService(prisma as never, stageAutomation as never);
}

beforeEach(() => {
  mocks.writeJsonFile.mockClear();
  mocks.resolveFileName.mockClear();
  mocks.executeResearch.mockReset();
  stageAutomation.afterResearchCompleted.mockClear();
});

describe('ResearchService.start', () => {
  it('creates the run, returns the job contract and persists the completed result', async () => {
    const prisma = fakePrisma();
    prisma.product.findUnique.mockResolvedValue({ id: 'p-1' });
    prisma.research.create.mockResolvedValue({
      id: 'job-1',
      status: 'QUEUED',
    });
    mocks.executeResearch.mockResolvedValue(sseResponse(COMPLETED_EVENTS));

    const service = createService(prisma);
    const started = await service.start(DTO);

    expect(started).toEqual({ jobId: 'job-1', status: 'QUEUED' });
    expect(prisma.research.create).toHaveBeenCalledWith({
      data: {
        productId: 'p-1',
        country: 'Lithuania',
        commercialContext: 'Sell to distributors.',
        status: 'QUEUED',
      },
      select: { id: true, status: true },
    });

    await vi.waitFor(() => {
      const final = prisma.research.update.mock.calls.find(
        ([args]) => args.data.status === 'COMPLETED',
      );

      expect(final).toBeDefined();
      expect(mocks.executeResearch).toHaveBeenCalledTimes(1);
    });

    expect(prisma.research.update).toHaveBeenCalledWith({
      where: { id: 'job-1' },
      data: expect.objectContaining({ openaiResponseId: 'resp_test' }),
    });
    expect(prisma.research.update).toHaveBeenCalledWith({
      where: { id: 'job-1' },
      data: expect.objectContaining({ searchCount: 1 }),
    });

    const final = prisma.research.update.mock.calls.find(
      ([args]) => args.data.status === 'COMPLETED',
    )?.[0];

    expect(final).toBeDefined();
    expect(final?.data.rawResponse).toEqual(COMPLETED_RESPONSE);
    expect(final?.data.searchCount).toBe(1);
    expect(final?.data.stage).toBe('05-contact-discovery-pending');
    expect(stageAutomation.afterResearchCompleted).toHaveBeenCalledWith(
      'job-1',
    );
    expect(final?.data.result).toMatchObject({
      schemaVersion: 2,
      completedThrough: '01-llm-research',
      companies: [
        {
          name: 'Test UAB',
          website: 'test.lt',
          country: 'Lithuania',
          proposedRelevance: 'EXACT_PRODUCT',
          evidenceUrls: ['https://test.lt/product'],
        },
      ],
      stats: { searchCount: 1, model: 'gpt-6.2-sol' },
    });

    expect(mocks.writeJsonFile).toHaveBeenCalledWith(
      '/tmp/01-research-request-12-09-12-00-00.json',
      expect.any(Object),
    );
    expect(mocks.writeJsonFile).toHaveBeenCalledWith(
      '/tmp/02-research-id-12-09-12-00-00.json',
      { responseId: 'resp_test' },
    );

    await vi.waitFor(() => {
      expect(mocks.writeJsonFile).toHaveBeenCalledWith(
        '/tmp/03-research-response-12-09-12-00-00.json',
        expect.objectContaining({ responseId: 'resp_test', searchCount: 1 }),
      );
    });
  });

  it('still stores the original response when the parser cannot read the output', async () => {
    const malformed = {
      id: 'resp_bad',
      status: 'completed',
      output: 'not-an-array',
    };
    const prisma = fakePrisma();
    prisma.product.findUnique.mockResolvedValue({ id: 'p-1' });
    prisma.research.create.mockResolvedValue({
      id: 'job-1',
      status: 'QUEUED',
    });
    mocks.executeResearch.mockResolvedValue(
      sseResponse([
        { type: 'response.created', response: { id: 'resp_bad' } },
        { type: 'response.completed', response: malformed },
      ]),
    );

    const service = createService(prisma);
    await service.start(DTO);

    await vi.waitFor(() => {
      expect(
        prisma.research.update.mock.calls.some(
          ([args]) => args.data.status === 'COMPLETED',
        ),
      ).toBe(true);
    });

    const final = prisma.research.update.mock.calls.find(
      ([args]) => args.data.status === 'COMPLETED',
    )?.[0];

    const builtResult = final?.data.result as
      | { warnings?: string[] }
      | undefined;

    expect(final?.data.rawResponse).toEqual(malformed);
    expect(builtResult).toMatchObject({
      schemaVersion: 2,
      companies: [],
      summary: '',
    });
    expect(builtResult?.warnings).toContain('No model text was returned.');
  });

  it('marks the run FAILED with the provider error and never claims completion', async () => {
    const prisma = fakePrisma();
    prisma.product.findUnique.mockResolvedValue({ id: 'p-1' });
    prisma.research.create.mockResolvedValue({
      id: 'job-1',
      status: 'QUEUED',
    });
    prisma.research.updateMany.mockResolvedValue({ count: 1 });
    mocks.executeResearch.mockRejectedValue(
      new Error('OpenAI API error: 401 invalid key'),
    );

    const service = createService(prisma);
    await service.start(DTO);

    await vi.waitFor(() => {
      expect(prisma.research.updateMany).toHaveBeenCalledWith({
        where: { id: 'job-1', status: { not: 'COMPLETED' } },
        data: expect.objectContaining({
          status: 'FAILED',
          error: expect.stringContaining('401'),
        }),
      });
    });

    expect(
      prisma.research.update.mock.calls.some(
        ([args]) => args.data.status === 'COMPLETED',
      ),
    ).toBe(false);
  });

  it('rejects an unknown country before creating a row', async () => {
    const prisma = fakePrisma();
    const service = createService(prisma);

    await expect(
      service.start({ ...DTO, country: 'Nowhere' }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.research.create).not.toHaveBeenCalled();
  });

  it('rejects a missing product before creating a row', async () => {
    const prisma = fakePrisma();
    prisma.product.findUnique.mockResolvedValue(null);
    const service = createService(prisma);

    await expect(service.start(DTO)).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.research.create).not.toHaveBeenCalled();
  });
});

describe('ResearchService reads', () => {
  it('uses a public projection that excludes rawResponse and execution fields', async () => {
    const prisma = fakePrisma();
    prisma.research.findUnique.mockResolvedValue({
      id: 'job-1',
      status: 'COMPLETED',
    });
    prisma.research.findMany.mockResolvedValue([]);

    const service = createService(prisma);
    await service.getById('job-1');
    await service.getAll();

    const detailArgs = prisma.research.findUnique.mock.calls[0]?.[0] as {
      select: Record<string, unknown>;
    };
    const listArgs = prisma.research.findMany.mock.calls[0]?.[0] as {
      select: Record<string, unknown>;
      orderBy: unknown;
    };

    expect(detailArgs.select).not.toHaveProperty('rawResponse');
    expect(detailArgs.select).not.toHaveProperty('executionToken');
    expect(detailArgs.select).not.toHaveProperty('executionLeaseUntil');
    expect(listArgs.select).not.toHaveProperty('rawResponse');
    expect(listArgs.orderBy).toEqual({ createdAt: 'desc' });
  });

  it('returns 404 for an unknown research', async () => {
    const prisma = fakePrisma();
    prisma.research.findUnique.mockResolvedValue(null);
    const service = createService(prisma);

    await expect(service.getById('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});

describe('ResearchService restart recovery', () => {
  it('marks locally active runs INTERRUPTED without claiming the provider stopped', async () => {
    const prisma = fakePrisma();
    prisma.research.updateMany.mockResolvedValue({ count: 2 });
    const service = createService(prisma);

    await service.onModuleInit();

    expect(prisma.research.updateMany).toHaveBeenCalledWith({
      where: { status: { in: ['QUEUED', 'RUNNING'] } },
      data: {
        status: 'INTERRUPTED',
        error:
          'The local API process restarted before the result was captured. The provider-side research may still be running.',
        lastHeartbeatAt: expect.any(Date),
      },
    });
  });
});
