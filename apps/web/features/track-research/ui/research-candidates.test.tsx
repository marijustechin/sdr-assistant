// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { ResearchResponse } from '@/entities/research';
import { parseResearchResult } from '@/entities/research/client';

import { ResearchCandidates } from './research-candidates';

afterEach(() => {
  cleanup();
});

function research(result: unknown): ResearchResponse {
  return {
    id: 'research-1',
    productId: 'product-1',
    country: 'Lithuania',
    commercialContext: 'Cladding category.',
    status: 'COMPLETED',
    stage: null,
    result,
    error: null,
    lastHeartbeatAt: null,
    openaiResponseId: 'resp_1',
    searchCount: 47,
    createdAt: '2026-12-03T15:41:30.000Z',
    updatedAt: '2026-12-03T16:01:34.000Z',
  };
}

function v2Result() {
  return {
    schemaVersion: 2,
    completedThrough: '01-llm-research',
    summary: 'Model summary.',
    companies: [
      {
        section: 'EXACT_PRODUCT',
        name: 'Alpha UAB',
        website: 'alpha.lt',
        country: 'Lithuania',
        proposedRelevance: 'EXACT_PRODUCT',
        evidenceUrls: ['https://alpha.lt/product'],
      },
      {
        section: 'PRODUCT_CATEGORY',
        name: 'Beta UAB',
        website: null,
        country: 'Lithuania',
        proposedRelevance: 'POTENTIAL_BUYER',
        evidenceUrls: [],
      },
    ],
    parse: { tableRows: 2, candidateRows: 2, unreadableRows: 0 },
    stats: {
      durationMs: 1_204_000,
      searchCount: 47,
      model: 'gpt-6.2-sol',
      providerStatus: 'completed',
      usage: {},
      toolUsage: {},
      responseCreatedAt: '2026-12-03T15:41:30.000Z',
      responseCompletedAt: '2026-12-03T16:01:34.000Z',
    },
    warnings: ['One parser note.'],
  };
}

describe('ResearchCandidates', () => {
  it('renders the saved companies, proposed classification and evidence links', () => {
    const parsed = parseResearchResult(research(v2Result()));

    render(<ResearchCandidates result={parsed} />);

    expect(screen.getByText('Alpha UAB')).toBeDefined();
    expect(screen.getByText('Beta UAB')).toBeDefined();
    expect(screen.getByText('One parser note.')).toBeDefined();
    expect(screen.getByText(/not been independently verified/i)).toBeDefined();

    const evidence = screen
      .getAllByRole('link', { name: 'alpha.lt' })
      .find((link) => link.getAttribute('href') === 'https://alpha.lt/product');

    expect(evidence).toBeDefined();

    // The second row's classification is preserved verbatim, not reclassified.
    expect(screen.getByText('POTENTIAL_BUYER')).toBeDefined();
    expect(screen.getByText('No evidence URL')).toBeDefined();
  });

  it('explains an empty structured result without claiming zero companies exist', () => {
    const parsed = parseResearchResult(
      research({
        schemaVersion: 2,
        completedThrough: '01-llm-research',
        summary: 'The model found no candidate rows.',
        companies: [],
        parse: { tableRows: 0, candidateRows: 0, unreadableRows: 0 },
        stats: {},
        warnings: ['No candidate table was found in the model output.'],
      }),
    );

    render(<ResearchCandidates result={parsed} />);

    expect(
      screen.getByText(/no structured candidate rows could be read/i),
    ).toBeDefined();
    expect(
      screen.getByText('No candidate table was found in the model output.'),
    ).toBeDefined();
  });
});
