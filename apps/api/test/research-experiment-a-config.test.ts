import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import type { CreateResearchDto } from '../src/modules/research/dto/create-research.dto.js';
import { buildResearchPrompt } from '../src/modules/research/stages/01-llm-research/research.prompt.js';
import { buildResearchRequest } from '../src/modules/research/stages/01-llm-research/research.request.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const CANONICAL_REQUEST = resolve(
  HERE,
  '../../..',
  'experiments/research-v2/experiment-a-openai-api-sol/artifacts/request.json',
);

const CONTROL_DTO: CreateResearchDto = {
  name: 'Thermo Abachi Cladding',
  description:
    'Thermally modified Abachi cladding designed primarily for sauna interiors and premium wall or ceiling applications.',
  country: 'Lithuania',
  commercialContext:
    'The commercial category includes wooden cladding boards intended for sauna interiors, interior walls and ceilings.',
  productId: 'control-product',
};

describe('Experiment A / SOL restore', () => {
  it.skipIf(!existsSync(CANONICAL_REQUEST))(
    'reproduces the canonical request body without the removed guard parameters',
    async () => {
      const artifact = JSON.parse(await readFile(CANONICAL_REQUEST, 'utf8')) as {
        request_body: Record<string, unknown>;
      };

      const prompt = buildResearchPrompt(CONTROL_DTO);
      const request = buildResearchRequest(prompt, 'LT');

      // The owner removed these guards from the active request. The historical
      // artifact still contains them, so the canonical comparison excludes them
      // and asserts that they are not sent again.
      const {
        max_tool_calls: _maxToolCalls,
        max_output_tokens: _maxOutputTokens,
        ...expected
      } = artifact.request_body;

      expect(request).toEqual(expected);
      expect(JSON.stringify(request)).toBe(JSON.stringify(expected));
      expect(request).not.toHaveProperty('max_tool_calls');
      expect(request).not.toHaveProperty('max_output_tokens');
    },
  );

  it('injects product and category values instead of hardcoding them', () => {
    const prompt = buildResearchPrompt({
      ...CONTROL_DTO,
      name: 'Dynamic product',
      description: 'Dynamic description.',
      country: 'Test market',
      commercialContext: 'Dynamic commercial category.',
    });

    expect(prompt).toContain('Product name: Dynamic product');
    expect(prompt).toContain('Product description: Dynamic description.');
    expect(prompt).toContain('Target country: Test market');
    expect(prompt).toContain('Dynamic commercial category.');
    expect(prompt).not.toContain(
      'wooden cladding boards intended for sauna interiors, interior walls and ceilings.',
    );
  });
});
