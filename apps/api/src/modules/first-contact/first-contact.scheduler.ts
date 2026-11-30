import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';

import {
  FIRST_CONTACT_OPTIONS,
  type FirstContactOptions,
} from './first-contact.options.js';
import { FirstContactService } from './first-contact.service.js';

/**
 * Lightweight in-process scheduler, disabled by default.
 *
 * The module is not registered in the application at SDR-012.1 and the option is
 * false, so application startup cannot activate a live first-contact run. When a
 * later authorized stage enables it, this is the only timer: it calls the
 * durable tick, which never relies on in-memory state for correctness.
 */
@Injectable()
export class FirstContactScheduler implements OnModuleInit, OnModuleDestroy {
  private timer: NodeJS.Timeout | null = null;
  private ticking = false;

  constructor(
    private readonly service: FirstContactService,
    @Inject(FIRST_CONTACT_OPTIONS)
    private readonly options: FirstContactOptions,
  ) {}

  onModuleInit(): void {
    if (!this.options.schedulerEnabled) return;

    void this.runOnce();
    this.timer = setInterval(() => {
      void this.runOnce();
    }, this.options.tickMs);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** Public for focused tests; the timer and startup path call the same method. */
  async runOnce(): Promise<void> {
    if (this.ticking) return;

    this.ticking = true;

    try {
      await this.service.tick();
    } catch {
      // The service records safe diagnostics; a background tick never crashes the app.
    } finally {
      this.ticking = false;
    }
  }
}
