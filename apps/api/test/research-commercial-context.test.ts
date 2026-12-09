import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it, vi } from 'vitest';

import { CreateResearchDto } from '../src/modules/research/dto/create-research.dto.js';
import { ResearchController } from '../src/modules/research/research.controller.js';

const BASE = {
  name: 'Thermo Abachi Cladding',
  description: 'Thermally modified Abachi cladding.',
  country: 'Lithuania',
  productId: 'p-abachi',
  commercialContext: 'Sell to distributors and sauna manufacturers.',
};

function dtoWith(overrides: Record<string, unknown> = {}) {
  return plainToInstance(CreateResearchDto, { ...BASE, ...overrides });
}

describe('CreateResearchDto.commercialContext', () => {
  it('accepts and trims a non-empty value', async () => {
    const dto = dtoWith({ commercialContext: '  Sell to distributors.  ' });

    await expect(validate(dto)).resolves.toHaveLength(0);
    expect(dto.commercialContext).toBe('Sell to distributors.');
  });

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['whitespace only', '   '],
  ])('rejects a %s value', async (_label, value) => {
    const input: Record<string, unknown> = { ...BASE };

    if (value === undefined) {
      delete input.commercialContext;
    } else {
      input.commercialContext = value;
    }

    const errors = await validate(plainToInstance(CreateResearchDto, input));

    expect(errors.some((error) => error.property === 'commercialContext')).toBe(
      true,
    );
  });
});

describe('ResearchController commercial context forwarding', () => {
  it('passes dto.commercialContext to ResearchService.start', async () => {
    const start = vi.fn<(dto: CreateResearchDto) => Promise<void>>();
    start.mockResolvedValue(undefined);
    const controller = new ResearchController({ start } as never);
    const dto = dtoWith();

    await controller.start(dto);

    expect(start).toHaveBeenCalledWith(dto);
    expect(start.mock.calls[0]?.[0]?.commercialContext).toBe(
      BASE.commercialContext,
    );
  });
});
