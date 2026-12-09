import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it, vi } from 'vitest';

import { CreateProductDto } from '../src/modules/products/dto/create-product.dto.js';
import { UpdateProductDto } from '../src/modules/products/dto/update-product.dto.js';
import { ProductsService } from '../src/modules/products/products.service.js';

function fakePrisma() {
  return {
    product: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
        id: 'p-created',
        createdAt: '2026-12-06T00:00:00.000Z',
        updatedAt: '2026-12-06T00:00:00.000Z',
        ...data,
      })),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => ({
        id: where.id,
        name: 'Existing product',
        description: 'Existing description',
        commercialContext: 'Existing context',
        possibleSearchTerms: [],
        createdAt: '2026-12-06T00:00:00.000Z',
        updatedAt: '2026-12-06T00:00:00.000Z',
      })),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Record<string, unknown>;
        }) => ({
          id: where.id,
          name: 'Existing product',
          description: 'Existing description',
          commercialContext: 'Existing context',
          possibleSearchTerms: [],
          createdAt: '2026-12-06T00:00:00.000Z',
          updatedAt: '2026-12-06T00:00:00.000Z',
          ...data,
        }),
      ),
    },
  };
}

describe('Product commercialContext DTO', () => {
  it('trims and accepts a commercial context', async () => {
    const dto = plainToInstance(CreateProductDto, {
      name: 'Thermo Abachi Cladding',
      description: 'Sauna cladding.',
      commercialContext: '  Sell to distributors.  ',
    });

    await expect(validate(dto)).resolves.toHaveLength(0);
    expect(dto.commercialContext).toBe('Sell to distributors.');
  });

  it('allows an existing product without a commercial context', async () => {
    const dto = plainToInstance(UpdateProductDto, {
      name: 'Existing product',
      description: 'Existing description',
    });

    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it('rejects a commercial context longer than 4000 characters', async () => {
    const dto = plainToInstance(CreateProductDto, {
      name: 'Thermo Abachi Cladding',
      commercialContext: 'x'.repeat(4001),
    });

    const errors = await validate(dto);

    expect(errors.some((error) => error.property === 'commercialContext')).toBe(
      true,
    );
  });
});

describe('ProductsService commercialContext', () => {
  it('persists commercialContext on create', async () => {
    const prisma = fakePrisma();
    const service = new ProductsService(prisma as never);
    const dto = plainToInstance(CreateProductDto, {
      name: 'Thermo Abachi Cladding',
      description: 'Sauna cladding.',
      commercialContext: 'Sell to distributors.',
    });

    const created = await service.create(dto);

    expect(prisma.product.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        commercialContext: 'Sell to distributors.',
      }),
    });
    expect(created.commercialContext).toBe('Sell to distributors.');
  });

  it('persists commercialContext on update without touching other fields', async () => {
    const prisma = fakePrisma();
    const service = new ProductsService(prisma as never);
    const dto = plainToInstance(UpdateProductDto, {
      commercialContext: 'Updated context.',
    });

    const updated = await service.update('p-existing', dto);

    expect(prisma.product.update).toHaveBeenCalledWith({
      where: { id: 'p-existing' },
      data: expect.objectContaining({
        commercialContext: 'Updated context.',
        name: undefined,
        description: undefined,
      }),
    });
    expect(updated.commercialContext).toBe('Updated context.');
  });
});
