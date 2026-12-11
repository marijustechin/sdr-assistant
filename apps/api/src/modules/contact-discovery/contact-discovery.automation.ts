import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service.js';
import {
  CONTACT_DISCOVERY_V3_VERSION,
  STAGE05_PENDING_STAGE,
} from './contact-discovery.constants.js';
import { ContactDiscoveryService } from './contact-discovery.service.js';

export { STAGE05_PENDING_STAGE };

export const CONTACT_DISCOVERY_RUNTIME = Symbol('CONTACT_DISCOVERY_RUNTIME');

const LAUNCH_RETRY_DELAYS_MS = [250, 1_000];
const MAX_LAUNCH_ATTEMPTS = LAUNCH_RETRY_DELAYS_MS.length + 1;
const RECOVERY_SWEEP_MS = 60_000;

/**
 * The only Research V2 integration point: after the result is persisted, start
 * one V3 Contact Discovery run. A persisted marker is the durable obligation,
 * so a transient launch failure recovers without a restart.
 */
@Injectable()
export class ContactDiscoveryAutomationService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(ContactDiscoveryAutomationService.name);
  private readonly retryTimers = new Map<string, NodeJS.Timeout>();
  private sweepTimer: NodeJS.Timeout | null = null;
  private sweeping = false;

  constructor(
    @Inject(CONTACT_DISCOVERY_RUNTIME)
    private readonly runtime: ContactDiscoveryService,
    @Optional()
    private readonly prisma?: PrismaService,
  ) {}

  async afterResearchCompleted(researchId: string): Promise<void> {
    await this.launch(researchId, 0);
  }

  async onModuleInit(): Promise<void> {
    if (this.prisma === undefined) return;

    try {
      await this.recoverPendingResearches();
      await this.recoverActiveRuns();
    } catch (error) {
      this.logger.error(
        `Automatic Contact Discovery recovery failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }

    this.sweepTimer = setInterval(() => {
      void this.recoverPendingResearches();
    }, RECOVERY_SWEEP_MS);
    this.sweepTimer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.sweepTimer !== null) {
      clearInterval(this.sweepTimer);
      this.sweepTimer = null;
    }
  }

  /** Public for focused tests; startup and the sweep use the same method. */
  async recoverPendingResearches(): Promise<void> {
    if (this.prisma === undefined || this.sweeping) return;

    this.sweeping = true;

    try {
      const pending = await this.prisma.research.findMany({
        where: {
          status: 'COMPLETED',
          stage: STAGE05_PENDING_STAGE,
        },
        select: { id: true, result: true },
      });

      for (const research of pending) {
        const result = research.result;
        if (
          typeof result !== 'object' ||
          result === null ||
          Array.isArray(result) ||
          (result as { schemaVersion?: unknown }).schemaVersion !== 2
        ) {
          continue;
        }
        await this.launch(research.id, 0);
      }
    } catch (error) {
      this.logger.error(
        `Automatic Contact Discovery pending recovery failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    } finally {
      this.sweeping = false;
    }
  }

  private async recoverActiveRuns(): Promise<void> {
    if (this.prisma === undefined) return;

    const now = new Date();
    const runs = await this.prisma.leadQualificationRun.findMany({
      where: {
        trigger: 'AUTO',
        qualificationVersion: CONTACT_DISCOVERY_V3_VERSION,
        status: { in: ['QUEUED', 'RUNNING', 'INTERRUPTED'] },
      },
      select: {
        id: true,
        status: true,
        executionLeaseUntil: true,
      },
    });

    for (const run of runs) {
      if (run.status === 'RUNNING' && run.executionLeaseUntil !== null) {
        const remaining = run.executionLeaseUntil.getTime() - now.getTime();
        if (remaining > 0) {
          const timer = setTimeout(
            () => this.startExecution(run.id),
            remaining + 1_000,
          );
          timer.unref?.();
          continue;
        }
      }
      this.startExecution(run.id);
    }
  }

  private async launch(researchId: string, attempt: number): Promise<void> {
    this.clearRetryTimer(researchId);

    try {
      const run = await this.runtime.start(researchId, {
        trigger: 'AUTO',
        autoStart: false,
      });

      await this.prisma?.research.updateMany({
        where: {
          id: researchId,
          status: 'COMPLETED',
          stage: STAGE05_PENDING_STAGE,
        },
        data: { stage: null },
      });

      if (run.status === 'QUEUED' || run.status === 'INTERRUPTED') {
        this.startExecution(run.id);
      }
    } catch (error) {
      if (attempt < MAX_LAUNCH_ATTEMPTS - 1) {
        const delay = LAUNCH_RETRY_DELAYS_MS[attempt] ?? 0;
        const timer = setTimeout(() => {
          this.retryTimers.delete(researchId);
          void this.launch(researchId, attempt + 1);
        }, delay);
        timer.unref?.();
        this.retryTimers.set(researchId, timer);
        return;
      }

      this.logger.error(
        `Automatic Contact Discovery start failed for research ${researchId} after ${
          MAX_LAUNCH_ATTEMPTS
        } attempts: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private clearRetryTimer(researchId: string): void {
    const timer = this.retryTimers.get(researchId);
    if (timer !== undefined) {
      clearTimeout(timer);
      this.retryTimers.delete(researchId);
    }
  }

  private startExecution(runId: string): void {
    void this.runtime.execute(runId).catch((error: unknown) => {
      this.logger.warn(
        `Contact Discovery execution did not complete for run ${runId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    });
  }
}
