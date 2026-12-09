import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  postJson: vi.fn(),
  redirect: vi.fn(() => {
    throw new Error('NEXT_REDIRECT');
  }),
}));

vi.mock('@/shared/api/http', () => ({ postJson: mocks.postJson }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('@/shared/config/env', () => ({ apiUrl: 'http://api.test' }));
vi.mock('@/entities/research', () => ({ startResearchResponseSchema: {} }));

import { startResearch } from './actions';

const INITIAL_STATE = { status: 'idle' as const };

function formData(overrides: Record<string, string> = {}) {
  const data = new FormData();

  data.set('name', 'Thermo Abachi Cladding');
  data.set(
    'description',
    'Thermally modified Abachi cladding for sauna interiors.',
  );
  data.set('productId', 'p-abachi');
  data.set('country', 'LT');
  data.set(
    'commercialContext',
    'Sell to distributors and sauna manufacturers in Lithuania.',
  );

  for (const [key, value] of Object.entries(overrides)) {
    data.set(key, value);
  }

  return data;
}

describe('startResearch commercial category', () => {
  beforeEach(() => {
    mocks.postJson.mockReset();
    mocks.redirect.mockClear();
  });

  it('sends commercialContext to the existing research endpoint', async () => {
    mocks.postJson.mockResolvedValue({
      ok: true,
      data: { jobId: 'job-1', status: 'QUEUED' },
    });

    await expect(startResearch(INITIAL_STATE, formData())).rejects.toThrow(
      'NEXT_REDIRECT',
    );

    expect(mocks.postJson).toHaveBeenCalledWith(
      'http://api.test/research',
      expect.objectContaining({
        country: 'Lithuania',
        commercialContext:
          'Sell to distributors and sauna manufacturers in Lithuania.',
      }),
      expect.anything(),
    );
    expect(mocks.redirect).toHaveBeenCalledWith('/researches/job-1');
  });

  it('rejects a whitespace-only commercial category without calling the API', async () => {
    const result = await startResearch(
      INITIAL_STATE,
      formData({ commercialContext: '   ' }),
    );

    expect(result).toEqual({
      status: 'error',
      message: 'Describe the commercial product category.',
    });
    expect(mocks.postJson).not.toHaveBeenCalled();
  });
});
