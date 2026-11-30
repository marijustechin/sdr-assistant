import { ConflictException } from '@nestjs/common';

import type { FirstContactStatus } from './first-contact.types.js';
import type { PrismaService } from '../prisma/prisma.service.js';

/**
 * Composition is frozen from Start/Schedule, enforced by the backend.
 *
 * The recipient queue and the campaign composition (initial email, account
 * assignment, attachments) must not change while an execution may still send.
 * The check is a database read, not a disabled UI control.
 */
const COMPOSITION_LOCKED: readonly FirstContactStatus[] = [
  'SCHEDULED',
  'PREFLIGHT',
  'RUNNING',
  'PAUSED',
];

export async function assertCompositionUnlocked(
  prisma: PrismaService,
  researchId: string,
): Promise<void> {
  const execution = await prisma.researchFirstContactExecution.findUnique({
    where: { researchId },
    select: { status: true },
  });

  if (
    execution !== null &&
    COMPOSITION_LOCKED.includes(execution.status)
  ) {
    throw new ConflictException(
      'The initial email, email-account assignment and attachments are locked while a first-contact execution is scheduled or active. Pause or cancel the execution before changing them.',
    );
  }
}
