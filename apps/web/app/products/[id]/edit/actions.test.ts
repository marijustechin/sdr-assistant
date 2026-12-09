import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  updateProductRequest: vi.fn(),
  redirect: vi.fn(() => {
    throw new Error('NEXT_REDIRECT');
  }),
  revalidatePath: vi.fn(),
}));

vi.mock('@/lib/products', () => ({
  updateProduct: mocks.updateProductRequest,
}));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));

import { updateProduct } from './actions';

function formData(commercialContext: string) {
  const data = new FormData();

  data.set('name', 'Thermo Abachi Cladding');
  data.set('description', 'Sauna cladding.');
  data.set('commercialContext', commercialContext);

  return data;
}

describe('updateProduct commercial category', () => {
  beforeEach(() => {
    mocks.updateProductRequest.mockReset();
    mocks.redirect.mockClear();
    mocks.revalidatePath.mockClear();
  });

  it('sends the edited commercial category to the product API', async () => {
    mocks.updateProductRequest.mockResolvedValue({
      ok: true,
      data: {
        id: 'p-1',
        name: 'Thermo Abachi Cladding',
        description: 'Sauna cladding.',
        commercialContext: 'Updated context.',
        createdAt: '2026-12-06T00:00:00.000Z',
        updatedAt: '2026-12-06T00:00:00.000Z',
      },
    });

    await expect(
      updateProduct('p-1', {}, formData('  Updated context.  ')),
    ).rejects.toThrow('NEXT_REDIRECT');

    expect(mocks.updateProductRequest).toHaveBeenCalledWith('p-1', {
      name: 'Thermo Abachi Cladding',
      description: 'Sauna cladding.',
      commercialContext: 'Updated context.',
    });
    expect(mocks.redirect).toHaveBeenCalledWith('/products/p-1');
  });
});
